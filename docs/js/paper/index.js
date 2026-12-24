// index.js: createPaperSystem(renderer, options), the one entry point of the aviva paper module.
//
//   import { createPaperSystem } from './js/paper/index.js';
//   const paper = await createPaperSystem(renderer, { tier: 2 });
//   paper.install(scene);                       // backdrop, lights, environment, background colour
//   const sheet = paper.createSheet();          // { object, set(state), update(), piece(), attachPaint(), dispose() }
//   scene.add(sheet.object);
//   // every frame, after your scroll / spring updates:
//   paper.lights.set('s01').aim(sheet.object.position);
//   paper.update(scene, camera, dt);            // lights, per-sheet thickness, contact shadows, paint flush
//   renderer.render(scene, camera);
//
// See README.md for the full API, units (metres; A4 = 0.21 x 0.297) and the cost of each feature.
import * as THREE from 'three';
import { makeFibreTile, makeMacroTile, makeFibreGeoTile, makeFormationMap, makeTextTexture, makeLogomarkTexture, makeCanvasTexture } from './textures.js';
import { buildEnvironment, createBackdrop } from './studio.js';
import { LightRig, LIGHT_PRESETS, blendPresets } from './lights.js';
import { ContactShadows } from './contact.js';
import { Sheet } from './sheet.js';
import { Stack } from './stack.js';
import { createBleed } from './bleed.js';
import { Letters, LETTER_LAYOUT } from './letters.js';
import { Bench } from './bench.js';
import { DraftingBoard } from './board.js';
import { WeightsCase } from './weights.js';
import { DryingLine } from './line.js';
import { Arena } from './arena.js';
import { CraneCrowd } from './crowd.js';
import { ReviewSet } from './reviews.js';
import { Printer } from './printer.js';
import { Flock } from './flock.js';
import { Generations } from './generations.js';
import { Cleanup } from './cleanup.js';
import { Printout, ObjViewer } from './printout.js';
import { CreaseRelief } from './relief.js';
import { sheetSegments } from './geometry.js';
import * as folds from './folds.js';

export { LIGHT_PRESETS, blendPresets, folds, Sheet, Stack };
export { createPencil } from './pencil.js';
export { createBleed } from './bleed.js';
export { Letters, LETTER_LAYOUT } from './letters.js';
export { Bench, BENCH, BENCH_TOP_Y } from './bench.js';
export { DraftingBoard, BOARD } from './board.js';
export { WeightsCase, WEIGHTS } from './weights.js';
export { DryingLine } from './line.js';
export { Arena, ARENA } from './arena.js';
export { CraneCrowd } from './crowd.js';
export { ReviewSet, REVIEWERS } from './reviews.js';
export { Printer } from './printer.js';
export { Flock } from './flock.js';
export { Generations } from './generations.js';
export { Cleanup } from './cleanup.js';
export { Printout, ObjViewer } from './printout.js';

// Colours (sRGB hex). paper / studio / graphite / ink / inkDeep match docs/css/tokens.css. The decision #24 families
// (charcoal, the cool greys, HB-pencil yellow, blueprint blue) are provisional here until tokens.css carries them:
// pass the final values with createPaperSystem(renderer, { colors }) or setColors() / setGround().
export const TOKENS = {
  paper: '#F7F5F0', studio: '#ECEBE7', graphite: '#2A2926', ink: '#1F1B6E', inkDeep: '#120F45',   // ink: decisions #42/#43 (darker)
  sheet: '#F4F5F5',                 // the 3D sheet's albedo: neutral office white; #F3F4F1 read cream, #F3F5F8 lavender on the warm grounds
  charcoal: '#1F2328', grey: '#CDD1D6', greyLight: '#E3E5E8',
  pencil: '#F2B820', pencilDeep: '#C98A0B', blueprint: '#2F6DB5',
};
/** Named grounds for setGround(): the page ground under each section (decision #24). */
const UV_ROOM = new THREE.Color('#0b0814');   // near-black violet (linear-converted by Color)
export const GROUNDS = { white: TOKENS.studio, studio: TOKENS.studio, paper: TOKENS.paper, grey: TOKENS.grey, greyLight: TOKENS.greyLight, charcoal: TOKENS.charcoal, ink: TOKENS.ink };

export const PAPER_TONEMAP_GLSL = /* glsl */`
vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float peak = max( color.r, max( color.g, color.b ) );
  const float K = 0.82;
  if ( peak <= K ) return color;
  float d = 1.0 - K;
  float newPeak = K + d * ( 1.0 - exp( - ( peak - K ) / d ) );
  color *= newPeak / peak;
  float g = 1.0 - 1.0 / ( 0.6 * ( peak - newPeak ) + 1.0 );
  return mix( color, vec3( newPeak ), g );
}`;
let _tmInstalled = false;
export function installPaperToneMapping() {
  if (_tmInstalled) return; _tmInstalled = true;
  const c = THREE.ShaderChunk.tonemapping_pars_fragment;
  THREE.ShaderChunk.tonemapping_pars_fragment = c.replace(/vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/, PAPER_TONEMAP_GLSL);
}

/** Cheap device tiering (no benchmark download): 0 low phone, 1 phone / tablet, 2 desktop. */
export function detectTier() {
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const mobile = coarse || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
  const lowMem = (navigator.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4;
  return mobile ? (lowMem ? 0 : 1) : 2;
}
export const TIERS = [
  { name: 'low', segW: 70, tooth: 512, macro: 512, formation: [256, 362], shadow: 0, contact: 256, paint: 1024, dpr: 1.0 },
  { name: 'mobile', segW: 84, tooth: 1024, macro: 1024, formation: [512, 724], shadow: 1024, contact: 512, paint: 1024, dpr: 1.5 },
  { name: 'desktop', segW: 72, tooth: 1024, macro: 1024, formation: [512, 724], shadow: 1024, contact: 512, paint: 1536, dpr: 1.5 },
];

export async function createPaperSystem(renderer, opts = {}) {
  const tierIndex = opts.tier ?? detectTier();
  const tier = { ...TIERS[tierIndex], ...(opts.tierOverrides || {}) };
  const colors = { ...TOKENS, ...(opts.colors || {}) };
  const floorY = opts.floorY ?? 0;
  const t0 = performance.now();

  // tone mapping: 'paper' (default) is linear to a 0.82 knee, then a smooth hue-preserving shoulder. Whites keep their
  // detail (tooth, formation, show-through) instead of being flattened in PBR Neutral's shoulder (which also subtracts a
  // 0.04 toe). It is installed as THREE.CustomToneMapping; pass { toneMapping: 'neutral' } to keep three's Neutral.
  if ((opts.toneMapping ?? 'paper') === 'paper') { installPaperToneMapping(); renderer.toneMapping = THREE.CustomToneMapping; }
  else renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = tier.shadow > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  /* ---------- textures (all procedural, generated on the GPU) */
  const tex = {};
  tex.tooth = makeFibreTile(renderer, { size: tier.tooth });
  tex.formation = makeFormationMap(renderer, { width: tier.formation[0], height: tier.formation[1] });
  tex.macro = null; tex.fibreGeo = null;          // lazy: ensureMacro()
  tex.watermark = makeLogomarkTexture({ size: 512, weight: 0.07, blur: 0.014 });   // ~2.9 mm wire lines (T28b: weight 0.05 -> 0.07, rect 75 -> 95 mm)
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true;
  tex.floorPrint = makeTextTexture({ text: 'AVIVA', font: `300 400px ${opts.font || '"Hanken Grotesk", "Helvetica Neue", Helvetica, Arial, sans-serif'}`, tracking: -0.035, height: 512, pad: 0.1 }).texture;

  const lin = (hex) => new THREE.Color(hex);
  const shared = {
    uBlank: { value: blank },
    uKeyDir: { value: new THREE.Vector3(-0.5, 0.7, 0.5).normalize() },
    uPaperColor: { value: lin(colors.sheet).multiplyScalar(opts.albedo ?? 0.97) },
    uGraphite: { value: lin(colors.graphite).multiplyScalar(0.62) },
    uInkColor: { value: lin(colors.ink) }, uInkDeep: { value: lin(colors.inkDeep) },
    uTransTint: { value: new THREE.Color(1.0, 0.9, 0.76) },
    uTooth: { value: tex.tooth }, uToothP: { value: new THREE.Vector4(0.03, opts.toothStrength ?? 0.65, 0.37, 0.61) },
    uMacro: { value: blank }, uMacroP: { value: new THREE.Vector4(0.006, 1.05, 0, 1024) },
    uFormation: { value: tex.formation },
    uWatermark: { value: tex.watermark },
    uFloorPrint: { value: tex.floorPrint }, uFloorRect: { value: new THREE.Vector4(-0.5, 0.2, 1, -0.4) },
    uShowTint: { value: lin(colors.graphite).lerp(new THREE.Color(0.55, 0.57, 0.6), 0.55) },
    uFibreGeo: { value: blank }, uFibreGeoP: { value: new THREE.Vector4(6, 1, 1, 0) },
    uCookO: { value: new THREE.Vector4() }, uCookM: { value: new THREE.Vector4(1, 0, 0, 1) }, uCookN: { value: new THREE.Vector4(1, 1, 0, 0) }, uCookB: { value: new THREE.Vector2() },   // the hero's window light (gallery.js)
    uUV: { value: new THREE.Vector4(0, 0.95, 1.35, 2.6) },   // the glow: a saturated blue-white, brighter than lit paper
  };

  /* ---------- environment, backdrop, lights, contact shadows */
  const envRT = buildEnvironment(renderer);
  const backdrop = createBackdrop({ studio: colors.studio, graphite: colors.graphite, floorY, shared });
  const lights = new LightRig({ shadowSize: tier.shadow });
  const contact = new ContactShadows(renderer, { res: tier.contact, floorY });
  contact.bind(backdrop);

  const sheets = new Set();
  const size = new THREE.Vector2();
  let crumpleSys = null, crumplePromise = null;

  const sys = {
    THREE, tier, tierIndex, colors, renderer, shared, textures: tex, backdrop, lights, contact, floorY,
    environment: envRT.texture, sheets, genMs: 0,
    bufferHeight() { renderer.getDrawingBufferSize(size); return size.y || 1; },
    segmentsFor(width = 0.21) { return sheetSegments(tier.segW * width / 0.21); },

    /** add the studio to a scene (backdrop, lights, environment, clear colour) */
    install(scene) {
      scene.environment = envRT.texture; scene.environmentIntensity = 0.5;
      scene.background = new THREE.Color(colors.studio);
      scene.add(backdrop, lights.group);
      this.scene = scene; return this;
    },
    /** new sheet; options { width, height, segments:[w,h], castShadow, contact, name } */
    createSheet(o = {}) { const s = new Sheet(sys, o); sheets.add(s); return s; },
    /** a stack that grows (s12 tiers): { max, fly, width, height, sheetThickness, seed }. See stack.js */
    createStack(o = {}) { return new Stack(sys, o); },
    /** the hero: AVIVA in five folded sheets + the graphite "4" (letters.js; brief 10.3) */
    createLetters(o = {}) { return new Letters(sys, o); },
    /** the s02 metrology bench (bench.js; brief 5.12, T7): granite plate, micrometer, 10-sheet stack */
    createBench(o = {}) { return new Bench(sys, o); },
    /** the s03 drafting board (board.js; brief 5.12, T9): board, parallel rule, tape, lamp; its frame = the sheet's mount */
    /** the s04 calibration-weights case (weights.js; T12): eight weights = 4.99 g, walnut case, tweezers */
    /** the s04 drying line (line.js; T13): clips, swinging outputs, the cursor's breeze */
    /** the s10 arena (arena.js; T15): stage, lecterns A / B with easels, spotlight cones, the board housing */
    /** the s10 audience (crowd.js; T16): 300 instanced cranes, applaud(), lookAt(), update(dt) */
    createCraneCrowd(crowd, o = {}) { return new CraneCrowd(sys, crowd, o); },
    /** the s09 office after hours (reviews.js; T19): six card standees with feet, downlights, tent cards; lookAt(), focus(i), hit() */
    createReviewSet(o = {}) { return new ReviewSet(sys, o); },
    /** the s06 dot-matrix printer (printer.js; T27): fanfold strip, zig-zag pile; feed(p), setContent({ entries, spacing }) */
    createPrinter(o = {}) { return new Printer(sys, o); },
    /** the s14 flock (flock.js; T38): 24 instanced dart planes as boids; launch(from, to), avoid(x, y, z, r), update(dt) */
    createFlock(o = {}) { return new Flock(sys, o); },
    /** the s08 generations stage (generations.js; T33): GEN 1-7 sheets ageing, the balance (tilt(k)) and the jar */
    createGenerations(o = {}) { return new Generations(sys, o); },
    /** the s13b cleanup (cleanup.js; T37): debris into a wire bin; drop(kind), push(x, y, z, r, s), update(dt), count */
    createCleanup(o = {}) { return new Cleanup(sys, o); },
    /** the s13 printout (printout.js; T36): the paper's eight pages on the floor; hover(x, z) curls a corner; update(dt) */
    createPrintout(o = {}) { return new Printout(sys, o); },
    /** the s13 .obj viewer (printout.js; T36): aviva-a4.obj as a wireframe; drag(dx, dy), turn(yaw, pitch), update(dt) */
    createObjViewer(o = {}) { return new ObjViewer(sys, o); },
    /** the s06b crease relief (relief.js; T30): the dart's 7 creases as relief on a sheet; set({ draw, k }), preview(n, t), pick(ray), update(dt) */
    createCreaseRelief(sheet, o = {}) { return new CreaseRelief(sheet, o); },
    createArena(o = {}) { return new Arena(sys, o); },
    createLine(o = {}) { return new DryingLine(sys, o); },
    createWeightsCase(o = {}) { return new WeightsCase(sys, o); },
    createDraftingBoard(o = {}) { const b = new DraftingBoard(sys, o); this.boards.add(b); if (this.uv) b.setUV(this.uv); return b; },
    /** The Bleed's full-screen carry (bleed.js): a drop-in for the site's props.createBleed(), in the module's ink colours */
    createBleed(o = {}) { return createBleed({ ink: colors.ink, inkDeep: colors.inkDeep, ...o }); },
    stacks: new Set(),
    _forget(s) { sheets.delete(s); },

    /** colours: { paper, studio, graphite, ink, inkDeep } (hex). The backdrop stays exactly the studio token. */
    setColors(c = {}) {
      Object.assign(colors, c);
      if (c.sheet) shared.uPaperColor.value.set(c.sheet).multiplyScalar(opts.albedo ?? 0.97);
      if (c.graphite) { shared.uGraphite.value.set(c.graphite).multiplyScalar(0.62); backdrop.userData.uniforms.uPrintColor.value.set(c.graphite); }
      if (c.ink) shared.uInkColor.value.set(c.ink);
      if (c.inkDeep) shared.uInkDeep.value.set(c.inkDeep);
      if (c.studio) { backdrop.userData.uniforms.uStudio.value.set(c.studio); if (this.scene && this.scene.background && this.scene.background.isColor) this.scene.background.set(c.studio); }
    },
    /**
     * The ground under the current section (decision #24: white, cool grey, charcoal, ink): the backdrop's floor and wall,
     * and the clear colour, become exactly `color` (a hex string, a GROUNDS name or a THREE.Color), so the far field
     * matches the CSS ground. Light pools add light on dark grounds (presets: backdrop.poolAdd), contact shadows multiply
     * (they read on white and grey, and fade naturally on charcoal). Cheap: call it every frame while cross-fading.
     */
    setGround(color) {
      const c = color && color.isColor ? color : _gc.set(GROUNDS[color] || color || colors.studio);
      backdrop.userData.uniforms.uStudio.value.copy(c);
      if (this.scene && this.scene.background && this.scene.background.isColor) this.scene.background.copy(c);
      this.groundLuminance = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;   // linear
      this._ground = (this._ground || new THREE.Color()).copy(c); if (this.uv > 0) this.setUV(this.uv);
      return this;
    },
    groundLuminance: 0.83,
    uv: 0, boards: new Set(),
    /**
     * s03 dark mode (T10): 0 = the room as lit, 1 = blacklight. The ground and background go violet-black, the rig's
     * lights and the environment dim, every sheet fluoresces one cool blue-white (graphite stays dark), and every
     * drafting board's materials go dim violet. Crossfade it with the switch; call it after setGround / lights.set.
     */
    setUV(k = 0) {
      k = Math.min(1, Math.max(0, k)); this.uv = k; shared.uUV.value.x = k; lights.uv = k;
      const g = _gc.copy(this._ground || backdrop.userData.uniforms.uStudio.value).lerp(UV_ROOM, k);
      backdrop.userData.uniforms.uStudio.value.copy(g);
      if (this.scene && this.scene.background && this.scene.background.isColor) this.scene.background.copy(g);
      for (const b of this.boards) b.setUV(k);
      return this;
    },
    /** the floor print (the giant wordmark): texture (alpha = ink) placed on the floor, centre (x, z) and width in metres */
    setFloorPrint({ texture = null, center = [0, 0], width = 1.0, opacity = 1, visible = true } = {}) {
      if (texture) shared.uFloorPrint.value = texture;
      const t = shared.uFloorPrint.value, img = t.image, aspect = img ? img.width / img.height : 2.5;
      const w = width, h = w / aspect;
      shared.uFloorRect.value.set(center[0] - w / 2, center[1] + h / 2, w, -h);
      const U = backdrop.userData.uniforms; U.uPrintP.value.set(opacity, visible ? 1 : 0, 0, 0);
      return { width: w, depth: h };
    },
    /** load docs/assets/logo/wordmark-floor.png if it exists (alpha = ink); falls back to the generated placeholder */
    async loadFloorPrint(url) {
      try {
        const r = await fetch(url, { method: 'GET' }); if (!r.ok) return false;
        const bmp = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY' });   // v = 0 at the bottom, like a canvas texture
        const t = new THREE.Texture(bmp); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.flipY = false; t.needsUpdate = true;
        shared.uFloorPrint.value = t; return true;
      } catch { return false; }
    },
    /** regenerate the procedural tiles with other parameters (look-dev): { tooth: {...}, formation: {...} } */
    regenTextures({ tooth = null, formation = null } = {}) {
      if (tooth) {
        const old = tex.tooth; tex.tooth = makeFibreTile(renderer, { size: tier.tooth, ...tooth }); shared.uTooth.value = tex.tooth;
        for (const p of this.paints) p.uniforms.uTooth.value = tex.tooth;
        old.dispose();
      }
      if (formation) { const old = tex.formation; tex.formation = makeFormationMap(renderer, { width: tier.formation[0], height: tier.formation[1], ...formation }); shared.uFormation.value = tex.formation; old.dispose(); }
    },
    /** macro fibres + the fibre-geometry map for the ink front (lazy: ~2 x one full-screen pass at load) */
    ensureMacro() {
      if (!tex.macro) {
        tex.macro = makeMacroTile(renderer, { size: tier.macro });
        shared.uMacro.value = tex.macro; shared.uMacroP.value.w = tier.macro;
      }
      return tex.macro;
    },
    ensureFibreGeo() {
      if (!tex.fibreGeo) { tex.fibreGeo = makeFibreGeoTile(renderer, { size: tier.macro }); shared.uFibreGeo.value = tex.fibreGeo; shared.uFibreGeoP.value.w = 1; }
      return tex.fibreGeo;
    },
    /** the baked crumple (docs/assets/paper/crumple.bin), loaded on first use */
    loadCrumple(url = opts.crumpleUrl) {
      if (crumplePromise) return crumplePromise;
      crumplePromise = import('./crumple.js').then(async (m) => { crumpleSys = await m.loadCrumple(sys, url); sys.crumple = crumpleSys; return crumpleSys ? crumpleSys.data : null; })
        .catch((e) => { console.warn('[paper] no baked crumple:', e.message); return null; });
      return crumplePromise;
    },
    crumple: null,

    /** per frame: lights -> contact shadow -> sheets. dt in seconds. */
    update(scene, camera, dt = 1 / 60) {
      lights.apply({ camera, renderer, scene, backdrop, contact });
      lights.keyDirection(shared.uKeyDir.value);
      for (const s of sheets) { s.shadowOffset(lights.shadowOffset || 3); s.update(camera, dt); }
      for (const st of this.stacks) st.update(camera, dt);
      if (contact.enabled) {
        contact.follow(lights.focus.x, lights.focus.z);
        contact.place(camera, sheets);
        contact.setLight(lights.keyDirection(_kd), 1);
        contact.update(scene);
        contact.syncBackdrop();
      }
      if (this.paints) for (const p of this.paints) p.flush();
    },
    paints: new Set(),
    async createPaint(o = {}) { const { PaintLayer } = await import('./paint.js'); const p = new PaintLayer(renderer, { width: tier.paint, tooth: tex.tooth, ...o }); this.paints.add(p); return p; },
    dispose() {
      for (const s of [...sheets]) s.dispose();
      Object.values(tex).forEach((t) => t && t.dispose && t.dispose());
      envRT.dispose(); contact.dispose(); backdrop.geometry.dispose(); backdrop.material.dispose();
    },
  };
  const _kd = new THREE.Vector3(), _gc = new THREE.Color();
  sys.setFloorPrint({ center: [0, 0], width: 1.0, visible: false });
  sys.genMs = performance.now() - t0;
  return sys;
}
