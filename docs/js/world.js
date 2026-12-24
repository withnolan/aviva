// world.js: everything that needs three.js. Loaded only when WebGL2 works (the static page never downloads it).
//
//   const world = await createWorld({ canvas, tier, reduce, onProgress, onLost, onRestored });
//   world.frame(dt, scroll, ground)   → claim → springs → (render on demand) apply → paper.update → render
//
// One fixed canvas, one scene, one persistent sheet (A) plus the few stand-ins the brief needs: the twin B (s06, the
// Arena), the falling output F and outputs 2–8 on the drying line (s04). Rendering happens only when something moves:
// the scroll, a spring, a tween (events.js), a time loop (s04 sway, s08 breathing), the pencil, or a resize.
import * as THREE from 'three';
import { createStage, A4 } from './scene.js';
import { createPaper } from './sheet-adapter.js';
import { SceneState, Springs } from './state.js';
import { createChoreo } from './choreo.js';
import { createTypePlane, createDryingLine, createDrop, createBleed, createPipette, createInkFloor, createInkBackdrop } from './props.js';
import { createPortrait, createLineup } from './portrait.js';
import { E, isAnimating } from './events.js';
import { FEATURES, FLAGS } from './config.js';

const PROFILE = FLAGS.debug;

export async function createWorld({ canvas, tier = 2, reduce = false, onProgress = () => {}, onLost = () => {}, onRestored = () => {} }) {
  let W = null;              // the rebuildable part (paper system, sheets, props, choreography)
  let lost = false, dirty = 4, lastGround = '', lastS07 = -1, reduced = reduce, warmed = false;
  const stage = createStage(canvas, {
    tier,
    onLost: () => { lost = true; onLost(); },
    onRestored: () => {
      rebuild().then(() => { lost = false; dirty = 4; onRestored(true); if (warmed) { warmed = false; warm(); } })
        .catch((e) => { console.warn('[aviva] restore failed:', e && e.message); onRestored(false); });
    },
  });
  stage.resize(window.innerWidth, window.innerHeight);
  stage.applyRig();
  onProgress(0.42);

  const breathe = () => new Promise((res) => setTimeout(res, 0));   // between build steps: the loader's drawing keeps moving
  async function build() {
    const paper = await createPaper(stage.renderer, { tier });
    onProgress(0.62);
    paper.install(stage.scene);
    const A = paper.createSheet({ name: 'hero', hero: true });
    const B = paper.createSheet({ name: 'twin', low: true });
    const F = paper.createSheet({ name: 'out1', low: true });
    const O = Array.from({ length: 7 }, (_, i) => paper.createSheet({ name: 'out' + (i + 2), low: true }));
    for (const s of [A, B, F, ...O]) { stage.scene.add(s.object); s.object.visible = false; }
    // the hero (brief 10.3): five folded sheets + the "4" (letters.js). At H9 the sheet A takes over from the I at the
    // same pose and the same paper (formation patch and cockle phase copied), so the hand-off cannot be seen
    let hero = null;
    try { hero = paper.createLetters(); } catch (e) { console.warn('[aviva] letters:', e && e.message); }
    if (hero) {
      stage.scene.add(hero.object); hero.object.visible = false;
      const I = hero.items[2].sheet.uniforms, U = A.raw && A.raw.uniforms;
      if (U && I) { U.uFormP.value.copy(I.uFormP.value); U.uCockle.value.z = I.uCockle.value.z; }
    }
    // s02 (T8): the metrology bench, and the point light the cursor slides along the 0.1 mm edge (always in the
    // scene at intensity 0 elsewhere: the light count is part of every material's program, so it never recompiles)
    await breathe();
    let bench = null;
    try { bench = paper.createBench({ stackCount: 10 }); } catch (e) { console.warn('[aviva] bench:', e && e.message); }
    if (bench) { stage.scene.add(bench.object); bench.object.visible = false; }
    await breathe();
    let board = null;                                      // s03 (T9): the drafting board under the writing slope
    try { board = paper.createDraftingBoard(); } catch (e) { console.warn('[aviva] board:', e && e.message); }
    if (board) { stage.scene.add(board.object); board.object.visible = false; if (board.setRule) board.setRule(-0.215); }   // the rule parks low, clear of the status line
    await breathe();
    let portrait = null;                                   // s12 (T24): the family portrait, three plinths and stacks
    try { portrait = createPortrait({ sys: paper.raw }); } catch (e) { console.warn('[aviva] portrait:', e && e.message); }
    if (portrait) stage.scene.add(portrait.object);
    let lineup = null;                                     // s12: the lineup's growing stack behind the hero sheet
    try { lineup = createLineup({ sys: paper.raw }); } catch (e) { console.warn('[aviva] lineup:', e && e.message); }
    if (lineup) stage.scene.add(lineup.object);
    await breathe();
    let gens = null;                                       // s08 (T34): the generations stage, on a lit ink floor
    try { gens = paper.raw && paper.raw.createGenerations ? paper.raw.createGenerations({ spacing: 0.26, curve: 0.12, balanceAt: [1.02, 0, 0.18] }) : null; } catch (e) { console.warn('[aviva] generations:', e && e.message); }
    if (gens) { gens.object.add(createInkFloor()); gens.object.visible = false; stage.scene.add(gens.object); }
    // s14 (T38): the flock that follows the released plane across the far sky (one instanced mesh, boids on the CPU).
    // choreo.js scales its group by 0.32 (FLOCK.scale): size and speed here are in that group's units
    let flock = null;
    try { flock = paper.raw && paper.raw.createFlock ? paper.raw.createFlock({ count: 24, size: 1.2, speed: 2.3 }) : null; } catch (e) { console.warn('[aviva] flock:', e && e.message); }
    if (flock) { flock.object.visible = false; stage.scene.add(flock.object); }
    // s10 (T15/T16): the arena and its audience of cranes (no downloads: built here, compiled behind the loader)
    await breathe();
    let arena = null;
    try {
      if (paper.raw && paper.raw.createArena) {
        arena = paper.raw.createArena({ demoSheets: false });
        if (paper.raw.createCraneCrowd) { arena.crowdSet = paper.raw.createCraneCrowd(arena.crowd, { count: 300 }); arena.object.add(arena.crowdSet.object); }
        arena.object.visible = false; stage.scene.add(arena.object);
      }
    } catch (e) { console.warn('[aviva] arena:', e && e.message); arena = null; }
    const inkBack = createInkBackdrop();                    // s09 (T19): the ink room's gradient
    stage.scene.add(inkBack);
    const rim = new THREE.PointLight('#eef3ff', 0, 0.3, 2); rim.name = 's02.rim'; stage.scene.add(rim);
    const numerals = createTypePlane('4.99 g');
    const line = createDryingLine(8), drop = createDrop(), pipette = createPipette();   // s07 (T14): the glass dropper
    const bleed = paper.raw && paper.raw.createBleed ? paper.raw.createBleed() : createBleed();   // the module's ink front at screen scale
    stage.scene.add(numerals.mesh, line.group, drop, pipette.group);
    const paint = await paper.createPaint();
    A.attachPaint(paint);
    if (FEATURES.floorPrint) await paper.loadFloorPrint('assets/logo/wordmark-floor.png');
    onProgress(0.78);
    if (document.fonts && document.fonts.load) {
      document.fonts.load('300 100px "Hanken Grotesk"').then(() => { numerals.draw(); dirty = 2; }).catch(() => {});
    }
    const state = new SceneState();
    const springs = new Springs(state);
    springs.direct = reduced;
    const props = { numerals, line, drop, bleed, pipette, inkBack };
    const choreo = createChoreo({ stage, paper, state, springs, props, sheets: { A, B, F, O, hero, bench, rim, board, portrait, lineup, gens, flock, arena } });
    choreo.ctx.ground = new THREE.Color('#ECEBE7');
    return { paper, A, B, F, O, hero, bench, boardObj: board && board.object, props, paint, state, springs, choreo };
  }

  let dofRT = null, dof = null;
  const _dsz = new THREE.Vector2(), _fv = new THREE.Vector3();
  const pinned = []; let pinCount = -1;          // lights kept in the scene's light set (see pinLights)
  async function rebuild() {
    // after a context loss every GL object of the old world died with the context: drop them, never dispose them
    // (deleting them in the new context only produces "object does not belong to this context" warnings)
    if (W) stage.scene.clear();
    pinned.length = 0; pinCount = -1;
    cleanupP = null; reviewsP = null; printerP = null; s05P = null; reliefP = null; reliefRef = null; printoutP = null; printoutRef = null;
    W = await build();
    await prepare();
  }

  /** behind the loader: only what the opening shows. Everything else waits for warm(), after the intro: linking the whole
   *  site's shaders up front kept the GPU busy through the loading screen and the opening animation */
  async function prepare() {
    try { W.choreo.prime(); } catch (e) { console.warn('[aviva] prime:', e && e.message); }
    for (const o of [W.paper.raw && W.paper.raw.backdrop, W.hero && W.hero.object, W.A.object]) if (o) await precompile(o);
    const four = W.hero && W.hero.four;                  // the "4" fades in: its transparent variant too
    if (four) { const m = four.mesh.material; m.transparent = true; const p = precompile(four.mesh); m.transparent = false; await p; }
    dirty = 4;
  }

  W = await build();
  await prepare();
  onProgress(0.94);

  /** s13b (T37): the cleanup (the bin and the session's debris) is built when the visitor nears s13, not at boot: its
   *  constructor fetches the baked crumple (usually already there from warm()), and its bin's materials are compiled
   *  before its first frame. The choreography gets it once it is ready. */
  let s05P = null, reliefP = null, reliefRef = null;
  let cleanupP = null, reviewsP = null, printerP = null, printoutP = null, printoutRef = null;
  /** s13 (T36): the printout (eight sheets carrying the paper's page renders, ~0.6 MB of WebP) and the .obj viewer, built
   *  from mid-s12. Decision #49: no lights of their own; both variants of the pages' material (flat and with the corner
   *  curl) are compiled for the scene's constant light set, and the page textures uploaded one per frame, before their
   *  first frame. The viewer (unlit basic materials) is drawn over everything in its DOM slot: no depth test */
  function ensurePrintout() {
    if (printoutP || !FEATURES.printout || reduced || !W || !W.paper.raw || !W.paper.raw.createPrintout) return printoutP;
    const w = W, raw = w.paper.raw;
    printoutP = (async () => {
      const pr = raw.createPrintout();
      const ov = raw.createObjViewer ? raw.createObjViewer({ size: 0.12 }) : null;
      pr.object.visible = false; stage.scene.add(pr.object);
      if (ov) { ov.object.visible = false; stage.scene.add(ov.object); }
      await Promise.all([pr.ready, ov ? ov.ready : null]);
      const okV = !!(ov && ov.lines);
      if (okV) ov.object.traverse((o) => { o.renderOrder = 20; o.frustumCulled = false; if (o.material) { o.material.depthTest = false; o.material.depthWrite = false; } });
      const p0 = pr.pages[0];
      try { p0.sheet.set({ curl: { corner: 'br', t: 0.5, r: 0.02, angle: 0.44, size: 0.075 } }); } catch { /* flat only */ }
      await precompile(pr.object);                      // the curled variant (page 1) and the flat one (pages 2-8)
      try { p0.sheet.set({ curl: null }); } catch { /* */ }
      if (okV) await precompile(ov.object);
      const r = stage.renderer, tick = () => new Promise((res) => requestAnimationFrame(() => res()));
      for (const p of pr.pages) if (p.texture) { try { r.initTexture(p.texture); } catch { /* uploads on first use */ } await tick(); }
      if (W === w) { w.choreo.setPrintout(pr, okV ? ov : null); printoutRef = { pr, ov: okV ? ov : null }; dirty = Math.max(dirty, 1); }
      return pr;
    })().catch((e) => { console.warn('[aviva] printout:', e && e.message); return null; });
    return printoutP;
  }
  /** s06 (T27): the dot-matrix printer and its fanfold strip (an 802 x 4096 canvas), built when the visitor nears s05.
   *  It prints the changelog as the DOM has it (version, date, title per entry); reduced motion keeps the DOM list. */
  function ensurePrinter() {
    if (printerP || !FEATURES.printer || reduced || !W || !W.paper.raw || !W.paper.raw.createPrinter) return printerP;
    const w = W;
    printerP = (async () => {
      try { await document.fonts.load('bold 9px "DM Mono"'); } catch { /* the mono fallback */ }
      const pr = w.paper.raw.createPrinter();
      const entries = [...document.querySelectorAll('#changelog .log__e')].map((el) => {
        const t = (q) => { const n = el.querySelector(q); return n ? n.textContent.trim() : ''; };
        return { text: [t('.log__v'), t('.log__d')].filter(Boolean).join('  '), title: t('.log__t') };
      });
      pr.setContent({ entries, spacing: 0.07 });
      pr.object.visible = false; stage.scene.add(pr.object);
      await precompile(pr.object);
      if (W === w) { w.choreo.setPrinter(pr, entries.length); dirty = Math.max(dirty, 1); }
      return pr;
    })().catch((e) => { console.warn('[aviva] printer:', e && e.message); return null; });
    return printerP;
  }
  /** s05 (T32): the ISO 216 wall (T31's drawing, rasterised once into a texture on a plane behind the torn pieces; the
   *  DOM keeps a copy of the SVG that draws only the active size over it) and the refusal's confetti (none in reduced
   *  motion). Built from late s04; both compiled for the constant light set before their first frame (decision #49) */
  /** s06b (T30): the crease relief on the hero sheet (paper/relief.js). It is a variant of the hero's own material, not a
   *  new object, so it is compiled from warm() (idle after the reveal, while the hero hides behind the s01 letters) with
   *  a near-zero, invisible relief on, then cleared; s06b's approach is the backstop (reduced motion skips warm) */
  function ensureRelief() {
    if (reliefP || !FEATURES.relief || !W || !W.A || !W.A.raw || !W.paper.raw || !W.paper.raw.createCreaseRelief) return reliefP;
    const w = W;
    reliefP = (async () => {
      const rl = w.paper.raw.createCreaseRelief(w.A.raw);
      try { rl.set({ draw: [0.001, 0, 0, 0, 0, 0, 0], k: 0.001 }); rl.apply(); await precompile(w.A.object); } finally { rl.clear(); }
      if (W === w) { w.choreo.setRelief(rl); reliefRef = rl; dirty = Math.max(dirty, 1); }
      return rl;
    })().catch((e) => { console.warn('[aviva] relief:', e && e.message); return null; });
    return reliefP;
  }
  function ensureS05() {
    if (s05P || !FEATURES.confetti || !W) return s05P;
    const w = W;
    s05P = (async () => {
      const r = stage.renderer, out = { confetti: null, wall: null };
      if (!reduced) {
        const { Confetti } = await import('./confetti.js');
        out.confetti = new Confetti({ count: 90 }); stage.scene.add(out.confetti.object);
        await precompile(out.confetti.object);
      }
      try {
        const txt = await (await fetch(new URL('../assets/illustrations/iso216-wall.svg', import.meta.url))).text();
        const url = URL.createObjectURL(new Blob([txt.replace('</style>', '#wall-active,#wall-active-label{display:none}</style>')], { type: 'image/svg+xml' }));
        const img = new Image(); img.src = url; await img.decode();
        const c = document.createElement('canvas'); c.width = 834; c.height = 1172;     // 2x the drawing's 417 x 586 px
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));
        m.name = 's05.wall'; m.visible = false; m.frustumCulled = false; stage.scene.add(m);
        await precompile(m); try { r.initTexture(tex); } catch { /* uploads on first use */ }
        out.wall = m;
        const host = document.getElementById('s05-wall');
        if (host) { host.innerHTML = txt; host.classList.add('is-live'); }
      } catch (e) { console.warn('[aviva] s05 wall:', e && e.message); }
      if (W === w) { w.choreo.setS05(out); dirty = Math.max(dirty, 1); }
      return out;
    })().catch((e) => { console.warn('[aviva] s05:', e && e.message); return null; });
    return s05P;
  }
  /** compile an object's materials before its first frame (in parallel where the browser can; else three warns) */
  async function precompile(obj, rt = null) {
    try {
      const r = stage.renderer;
      lightsOn(); r.setRenderTarget(rt);             // compile for the light set and the target the frames will use
      if (r.compileAsync && r.extensions.has('KHR_parallel_shader_compile')) { const p = r.compileAsync(obj, stage.camera, stage.scene); lightsRestore(); r.setRenderTarget(null); await p; }
      else { r.compile(obj, stage.camera, stage.scene); lightsRestore(); r.setRenderTarget(null); await new Promise((res) => setTimeout(res, 30)); }
    } catch { /* compiles on first use */ }
  }
  /** s09 (T19): the six standees (~0.7 MB of illustrations) are built when the visitor nears s08, not at boot */
  function ensureReviews() {
    if (reviewsP || !W || !W.paper.raw || !W.paper.raw.createReviewSet) return reviewsP;
    const w = W;
    reviewsP = (async () => {
      const r = w.paper.raw.createReviewSet();
      r.object.visible = false; stage.scene.add(r.object);
      await r.ready; await precompile(r.object);
      if (W === w) { w.choreo.setReviews(r); dirty = Math.max(dirty, 1); }
      return r;
    })().catch((e) => { console.warn('[aviva] reviews:', e && e.message); return null; });
    return reviewsP;
  }
  function ensureCleanup() {
    if (cleanupP || !FEATURES.cleanup || !W || !W.paper.raw || !W.paper.raw.createCleanup) return cleanupP;
    const w = W;
    cleanupP = (async () => {
      const c = w.paper.raw.createCleanup();
      c.object.visible = false;
      stage.scene.add(c.object);
      await c.ready;
      try {                                            // compileAsync only where it can run in parallel (else three warns)
        const r = stage.renderer;
        lightsOn();
        if (r.compileAsync && r.extensions.has('KHR_parallel_shader_compile')) { const p = r.compileAsync(c.object, stage.camera, stage.scene); lightsRestore(); await p; }
        else { r.compile(c.object, stage.camera, stage.scene); lightsRestore(); }
      } catch { /* compiles on first use */ }
      if (W === w) { w.choreo.setCleanup(c); dirty = Math.max(dirty, 1); }
      return c;
    })().catch((e) => { console.warn('[aviva] cleanup:', e && e.message); return null; });
    return cleanupP;
  }

  /** in the loader's spare time, then once the intro is over (never during it): the rest of the site's shaders, three at a
   *  time and roughly in scroll order, so the page keeps its frame rate; then the baked crumple (Regenerate, the Arena), fetched and compiled ahead of the first
   *  gesture. Reduced motion never crumples (a fade-swap instead), so it skips the download. */
  async function warm() {
    if (warmed || !W) return false;
    warmed = true;
    let ok = false;
    const w = W, r = stage.renderer, p = w.props, seen = new Set(), gone = () => W !== w || lost;
    const landed = async () => { while (!E.intro.done && !gone()) await new Promise((res) => setTimeout(res, 100)); };
    const each = async (root, rt) => {
      const q = []; root && root.traverse((o) => { const k = o.material && o.material.uuid + (rt ? 'rt' : ''); if (k && !seen.has(k)) { seen.add(k); q.push(o); } });
      await Promise.all([0, 1, 2].map(async () => { for (let m; !gone() && (m = q.shift());) { if (E.intro.started) await landed(); await precompile(m, rt); } }));
    };
    await each(w.bench && w.bench.object);
    // the s02 rack focus draws the scene into a render target, where three uses other shader variants (no tone mapping)
    if (!reduced) for (const o of [w.paper.raw && w.paper.raw.backdrop, w.bench && w.bench.object, w.A.object]) await each(o, ensureDofRT(r));
    await each(w.boardObj);
    await landed();
    try { w.paper.ensureMacro(); } catch { /* optional: the fibre layers The Bleed needs */ }
    await each(p.numerals.mesh); await each(p.line.group);
    await each(stage.scene);
    if (gone()) return false;
    try { lightsOn(); const t = w.paper.prepare(r, w.A.object, stage.camera, stage.scene); lightsRestore(); await t; } catch (e) { console.warn('[aviva] precompile:', e && e.message); }
    if (reduced || !FEATURES.paperCrumple || gone()) return false;
    try { ok = await W.paper.warmCrumple(stage.renderer, stage.scene, stage.camera, [W.A, W.B]); }
    catch (e) { console.warn('[aviva] crumple warm-up:', e && e.message); }
    await ensureRelief();                              // T30: the relief's variant, while the hero is hidden
    dirty = Math.max(dirty, 1);
    return ok;
  }

  /* ------------------------------------------------------------------ rendering */
  /* the s02 rack focus (T8): one cheap depth-of-field pass, only while choreo asks for it (ctx.dof.k > 0) */
  function ensureDofRT(r) {
    r.getDrawingBufferSize(_dsz);
    if (!dofRT || dofRT.width !== _dsz.x || dofRT.height !== _dsz.y) {
      if (dofRT) dofRT.dispose();
      dofRT = new THREE.WebGLRenderTarget(_dsz.x, _dsz.y, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(_dsz.x, _dsz.y) });
    }
    return dofRT;
  }
  function dofPass(r, k, focusWorld) {
    ensureDofRT(r);
    if (!dof) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { tColor: { value: null }, tDepth: { value: null }, uNear: { value: 0.01 }, uFar: { value: 100 }, uFocus: { value: 1 }, uK: { value: 0 }, uTexel: { value: new THREE.Vector2() } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `varying vec2 vUv; uniform sampler2D tColor, tDepth; uniform float uNear, uFar, uFocus, uK; uniform vec2 uTexel;
          float vz(vec2 uv){ float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
          void main(){
            float coc = smoothstep(0.04, 0.5, abs(vz(vUv) - uFocus) / uFocus) * uK;
            vec4 acc = texture2D(tColor, vUv); float w = 1.0;
            for (int i = 1; i < 18; i++) { float a = float(i) * 2.39996, rr = sqrt(float(i) / 17.0);
              vec2 uv = vUv + vec2(cos(a), sin(a)) * rr * coc * 6.0 * uTexel;
              float cs = smoothstep(0.04, 0.5, abs(vz(uv) - uFocus) / uFocus);         // an in-focus neighbour never bleeds in
              float ww = cs * cs; acc += texture2D(tColor, uv) * ww; w += ww; }
            gl_FragColor = acc / w;
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        depthTest: false, depthWrite: false, toneMapped: true,
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
      const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false;
      dof = { mat, scene: new THREE.Scene().add(mesh), cam: new THREE.Camera() };
    }
    r.setRenderTarget(dofRT); r.clear(); r.render(stage.scene, stage.camera); r.setRenderTarget(null);
    const c = stage.camera, U = dof.mat.uniforms;
    U.tColor.value = dofRT.texture; U.tDepth.value = dofRT.depthTexture; U.uNear.value = c.near; U.uFar.value = c.far;
    U.uFocus.value = Math.max(0.02, _fv.copy(focusWorld).applyMatrix4(c.matrixWorldInverse).z * -1);
    U.uK.value = k; U.uTexel.value.set(1 / _dsz.x, 1 / _dsz.y);
    r.render(dof.scene, dof.cam);
  }
  /** performance governor: while frames render back to back, a running average of the frame interval; if it stays
   *  under ~40 fps the render resolution steps down (2 → 1.75 → … → 1), never back up (no flicker). */
  const gov = { n: 0, sum: 0, last: 0, hold: 20 };
  if (PROFILE) window.__gov = gov;
  function govern(dt) {
    const now = performance.now(), back2back = now - gov.last < 1100; gov.last = now;
    if (gov.hold > 0) { gov.hold--; if (PROFILE) gov.held = (gov.held || 0) + 1; return; }             // let first-use shader compiles settle
    if (!back2back || dt <= 0 || dt > 1) { if (PROFILE) gov.skip = (gov.skip || 0) + 1; return; }        // idle gaps, tab switches and one-off hitches don't count
    gov.sum += dt; gov.n++;
    if (gov.n < 20) return;
    const avg = gov.sum / gov.n; gov.sum = 0; gov.n = 0;
    if (PROFILE) console.log('[aviva] gov avg ms', Math.round(avg * 1000), 'skipped', gov.skip || 0);
    if (avg > 1 / 50 && stage.lowerDpr(avg > 1 / 15 ? 0.5 : 0.25)) { dirty = Math.max(dirty, 1); gov.hold = 10; if (PROFILE) console.log('[aviva] slow GPU: dpr now', stage.size.dpr); }
  }

  /* speed: three.js builds each material's shader for one exact set of lights (how many of each kind, which cast
     shadows). A light inside a hidden section, or a light switched off, drops out of that set, and then every material
     on screen recompiles: the 1–3 s freezes at section changes. So the set never changes: section lights live at the
     scene root and follow their section, at zero strength while it is hidden, and no light is ever switched off. */
  function pinLights() {
    const sc = stage.scene;
    if (sc.children.length === pinCount) return;
    const found = [];
    sc.traverse((o) => { if (o.isLight && o.parent && o.parent !== sc) found.push(o); });
    for (const L of found) { const home = L.parent; home.remove(L); sc.add(L); L.matrixAutoUpdate = false; pinned.push({ L, home, k: 0 }); }
    pinCount = sc.children.length;
  }
  function shown(o) { let p = o; for (; p && p !== stage.scene; p = p.parent) if (!p.visible) return false; return p === stage.scene; }
  function lightsOn() {
    pinLights();
    const sc = stage.scene;
    sc.updateMatrixWorld();
    for (const L of sc.children) if (L.isLight) L.visible = true;
    for (const P of pinned) {
      const L = P.L;
      L.updateMatrix(); L.matrix.premultiply(P.home.matrixWorld); L.matrixWorldNeedsUpdate = true;
      P.k = L.intensity; if (!shown(P.home)) L.intensity = 0;
    }
  }
  function lightsRestore() { for (const P of pinned) P.L.intensity = P.k; }

  /** s07: inside the magnifier's frame the same paper again, 5 times closer: a second look through the same camera at the
   *  small patch under the frame's centre. The scissor keeps it to the frame, so it costs that many pixels */
  function loupePass(r, b) {
    const { w, h } = stage.size, c = stage.camera, k = 5, bw = b.width / k, bh = b.height / k, macro = W.A.raw && W.A.raw.uniforms && W.A.raw.uniforms.uMacroP.value, y0 = macro && macro.y, sh = r.shadowMap.autoUpdate;
    c.setViewOffset(w, h, b.left + (b.width - bw) / 2, b.top + (b.height - bh) / 2, bw, bh);
    r.setViewport(b.left, h - b.bottom, b.width, b.height); r.setScissor(b.left, h - b.bottom, b.width, b.height); r.setScissorTest(true);
    if (macro) macro.y = y0 * 2.4;                      // up close the fibres stand out more
    r.shadowMap.autoUpdate = false; r.clearDepth(); r.render(stage.scene, c); r.shadowMap.autoUpdate = sh;
    if (macro) macro.y = y0;
    r.setScissorTest(false); r.setViewport(0, 0, w, h); c.clearViewOffset();
  }
  function render() {
    const r = stage.renderer;
    lightsOn();
    r.setRenderTarget(null);
    r.clear();
    const D = W.choreo.ctx.dof;
    if (D && D.k > 0.01) dofPass(r, D.k, D.focus); else r.render(stage.scene, stage.camera);
    if (E.loupe.box) loupePass(r, E.loupe.box);
    const bl = W.props.bleed;
    if (bl.active) { const ac = r.autoClear; r.autoClear = false; r.render(bl.scene, bl.camera); r.autoClear = ac; }   // over the scene
    lightsRestore();
  }
  const veilEl = canvas.parentElement && canvas.parentElement.classList.contains('gl') ? canvas.parentElement : null;
  function veil() {
    if (!veilEl) return;
    veilEl.style.setProperty('--veil', document.documentElement.style.backgroundColor || 'var(--color-studio)');
    veilEl.classList.add('is-veiled');
    clearTimeout(veil.t); veil.t = setTimeout(() => veilEl.classList.remove('is-veiled'), 420);
  }

  const _gc = new THREE.Color();
  /** dt seconds; scroll = scroll.js state; ground = grounds.js output (canvas colour, sRGB 0–1) */
  function frame(dt, scroll, ground) {
    if (!W) return false;
    const { choreo, springs } = W;
    if (ground) {
      const c = ground.canvas, key = c[0].toFixed(4) + c[1].toFixed(4) + c[2].toFixed(4);
      if (key !== lastGround) { lastGround = key; _gc.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); choreo.ctx.ground.copy(_gc); dirty = Math.max(dirty, 1); }
    }
    if (!cleanupP && scroll.byKey) { const s13 = scroll.byKey('s13'); if (s13 && s13.raw > -1.5) ensureCleanup(); }
    if (!reviewsP && scroll.byKey) { const s08 = scroll.byKey('s08'); if (s08 && s08.raw > -1.5) ensureReviews(); }
    if (!printerP && scroll.byKey) { const s05 = scroll.byKey('s05'); if (s05 && s05.raw > -1.5) ensurePrinter(); }
    if (!reliefP && scroll.byKey) { const s6b = scroll.byKey('s06b'); if (s6b && s6b.raw > -2.5) { ensureRelief(); W.paper.ensureMacro(); } }   // the fibres too: s07 is next, and a menu jump can beat warm()
    if (!s05P && scroll.byKey) { const s05 = scroll.byKey('s05'); if (s05 && s05.raw > -2.5) ensureS05(); }
    if (!printoutP && scroll.byKey) { const s13 = scroll.byKey('s13'); if (s13 && s13.raw > -2.5) ensurePrintout(); }
    choreo.claim(scroll.secs, { reduce: reduced });
    const moving = springs.step(dt);
    if (reduced && choreo.ctx.s07 !== lastS07) { if (lastS07 >= 0) veil(); lastS07 = choreo.ctx.s07; }
    const need = dirty > 0 || moving || isAnimating() || choreo.ctx.loop || scroll.changed;
    if (!need || lost) return false;
    const ta = performance.now();
    choreo.apply(dt);
    const tb = performance.now();
    W.paper.update(stage.scene, stage.camera, dt);
    const tc = performance.now();
    render();
    const td = performance.now();
    govern(dt);
    if (PROFILE && td - ta > 150) console.log(`[aviva] slow frame: apply ${Math.round(tb - ta)} · paper.update ${Math.round(tc - tb)} · render ${Math.round(td - tc)} ms · programs ${stage.renderer.info.programs ? stage.renderer.info.programs.length : '?'}`);
    if (dirty > 0) dirty--;
    return true;
  }

  /* ------------------------------------------------------------------ helpers for the DOM layer */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), _v = new THREE.Vector3(), _o = {};
  const proj = (v) => { stage.toScreen(v, _o); return { x: _o.x, y: _o.y, z: _o.z }; };
  const local = (obj, x, y) => obj.localToWorld(_v.set(x, y, 0));

  function pickHero(cx, cy) {
    if (!W || !W.choreo.ctx.heroOn) return null;
    ndc.set((cx / stage.size.w) * 2 - 1, -(cy / stage.size.h) * 2 + 1);
    ray.setFromCamera(ndc, stage.camera);
    return W.paper.pick(W.A, ray);
  }
  /** a point just right of the sheet as it appears on screen (whatever its rotation: the s03 sheet shows its back),
   *  `at` of the way down from its top edge (0..1): where the ream label pops up */
  const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  function anchorOf(sheet, at = 0.25) {
    const o = sheet.object;
    if (!o.visible) return null;
    o.updateMatrixWorld(true);
    let x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [cx, cy] of CORNERS) {
      const p = proj(local(o, cx * A4.w / 2, cy * A4.h / 2));
      x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    return isFinite(x1) ? { x: x1 + 18, y: y0 + (y1 - y0) * at } : null;
  }
  function tearLine(stageNo) {
    const A = W.A;
    if (!A.object.visible) return null;
    A.object.updateMatrixWorld(true);
    let a, b;
    if (stageNo === 1) {
      a = proj(local(A.object, -A4.w / 2, 0)); b = proj(local(A.object, A4.w / 2, 0));
    } else if (stageNo === 2) {
      // the line runs along x = 0 of each half (rest space). While the second tear runs, the halves are already
      // quarters (TL/TR, BL/BR): every piece's mesh is in the sheet's rest frame, so any piece of a half carries it
      const T = A.piece('T') || A.piece('TL'), Bp = A.piece('B') || A.piece('BL');
      if (!T || !Bp) return null;
      const m1 = T.mesh || T.object, m2 = Bp.mesh || Bp.object;
      m1.updateMatrixWorld(true); m2.updateMatrixWorld(true);
      const pts = [proj(m1.localToWorld(_v.set(0, 0.0005, 0))), proj(m1.localToWorld(_v.set(0, A4.h / 2, 0))),
        proj(m2.localToWorld(_v.set(0, -A4.h / 2, 0))), proj(m2.localToWorld(_v.set(0, -0.0005, 0)))];
      pts.sort((p, q) => p.x - q.x);
      a = pts[0]; b = pts[3];
    } else {
      const ks = ['TL', 'TR', 'BL', 'BR'].map((k) => A.piece(k)).filter(Boolean);
      if (ks.length < 4) return null;
      const c = ks.map((pc) => { const m = pc.mesh || pc.object; m.updateMatrixWorld(true); return proj(pc.object.localToWorld(_v.set(0, 0, 0))); });
      const xs = c.map((p) => p.x), ys = c.map((p) => p.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y = (Math.min(...ys) + Math.max(...ys)) / 2, pad = (x1 - x0) * 0.45;
      a = { x: x0 - pad, y }; b = { x: x1 + pad, y };
    }
    if (!isFinite(a.x) || !isFinite(b.x)) return null;
    const dx = b.x - a.x, dy = b.y - a.y;
    return { x: a.x, y: a.y, len: Math.hypot(dx, dy), rot: Math.atan2(dy, dx) };
  }
  function heroCorners(P, folded) {
    const A = W.A;
    if (!W.choreo.ctx.heroOn || !A.object.visible || W.state.get('T.on') > 0.5) return false;
    A.object.updateMatrixWorld(true);
    const top = folded ? 0 : A4.h / 2, hw = A4.w / 2, hh = A4.h / 2;
    const pts = [[-hw, top], [hw, top], [hw, -hh], [-hw, -hh]];
    for (let i = 0; i < 4; i++) { const p = proj(local(A.object, pts[i][0], pts[i][1])); P[i].x = p.x; P[i].y = p.y; if (p.z >= 1) return false; }
    return true;
  }
  /** the five letters' feet on screen (their front outlines at the floor): the fold labels hang under them (T6) */
  function heroFeet(out) {
    const h = W && W.hero;
    if (!h || !W.choreo.ctx.heroLetters) return false;
    const R = h.__rest || (h.__rest = h.restLayout());
    for (let i = 0; i < 5; i++) { const p = proj(_v.set(R.front[i], 0, R.frontZ)); out[i].x = p.x; out[i].y = p.y; }
    return true;
  }
  /** s02 (T8): screen points for the readout caption (beside the LCD) and the stack label, plus the reading */
  function benchOverlay(out) {
    const B = W && W.bench, b = W && W.choreo.ctx.bench;
    if (!B || !b || !b.on || !B.object.visible) return false;
    B.object.updateMatrixWorld(true);
    const r = proj(B.object.localToWorld(_v.copy(B.focus.readout))); out.rx = r.x; out.ry = r.y;
    const s = proj(B.object.localToWorld(_v.copy(B.stack.object.position).setY(B.stack.object.position.y + 0.002))); out.sx = s.x; out.sy = s.y;
    out.text = b.text; out.lcd = b.lcd; out.stackOn = b.stackOn;
    return true;
  }
  function dotLabel() {
    const s = W.choreo.ctx;
    const on = s.heroOn && W.springs.get('A.dot') > 0.6 && W.springs.get('A.size') < 60 && dotLabel.until > performance.now();
    if (!on) return { on: false, x: 0, y: 0 };
    const p = proj(local(W.A.object, 0.072, -0.118));
    return { on: true, x: p.x, y: p.y };
  }
  dotLabel.until = 0;

  return {
    stage, frame, render, veil, warm,
    get paint() { return W.paint; },
    get ctx() { return W.choreo.ctx; },
    get paper() { return W.paper; },
    get kind() { return W.paper.kind; },
    heroOn: () => !!(W && W.choreo.ctx.heroOn),
    pickHero, tearLine, heroCorners, heroFeet, benchOverlay,
    heroAnchor: (at) => anchorOf(W.A, at),
    sheetAnchor: (k, at) => anchorOf(k === 'B' ? W.B : W.A, at),
    dimsMode: () => (W.choreo.ctx.heroOn ? W.state.enum('D.mode') : 'none'),
    dotLabel, showDotLabel(ms = 2600) { dotLabel.until = performance.now() + ms; },
    sizeChoice: () => W.choreo.ctx.sizeChoice,
    outputs: () => W.choreo.ctx.out,
    paintFace: () => W.state.enum('A.paintFace'),
    markDirty() { dirty = Math.max(dirty, 2); },
    /** T30: a fold number previews its fold (n 1..7; 0 lets it go); reliefCur: the fold being previewed (0: none) */
    reliefBtn(n) { if (W) { W.choreo.ctx.relief.btn = n | 0; dirty = Math.max(dirty, 2); } },
    reliefCur: () => (W && W.choreo.ctx.relief.live ? W.choreo.ctx.relief.cur : 0),
    /** T36: whether s13 gets its printout band and viewer slot (main.js sets html.has-printout before the UI measures) */
    printoutOn: () => !!(FEATURES.printout && !reduced && W && W.paper.raw && W.paper.raw.createPrintout),
    /** T36: drag (px) or arrow-key steps (+-30) turn the .obj viewer; false until it is built */
    objDrag(dx, dy) { const v = printoutRef && printoutRef.ov; if (!v) return false; v.drag(dx, dy); dirty = Math.max(dirty, 2); return true; },
    setReduced(on) { reduced = on; if (W) W.springs.direct = on; dirty = 2; },
    resize(w, h) { stage.resize(w, h); dirty = 3; },
    get lost() { return lost; },
    debug: () => W,
  };
}
