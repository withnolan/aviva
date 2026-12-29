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
import { createChoreo, BENCH_AT } from './choreo.js';
import { createBench } from './bench.js';
import { createDesk } from './desk.js';
import { createWall } from './wall.js';
import { createWood } from './wood.js';
import { createEvening } from './evening.js';
import { createTheatre } from './theatre.js';
import { createCurtain } from './curtain.js';
import { createInkBackdrop } from './props.js';
import { createInk } from './ink.js';
import { createRing } from './ring.js';
import { createShred } from './shred.js';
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
    const roomP = import('./gallery.js');                   // the hero's rendered room: its pictures load while the paper is built
    const paper = await createPaper(stage.renderer, { tier });
    onProgress(0.62);
    paper.install(stage.scene);
    const A = paper.createSheet({ name: 'hero', hero: true });
    const B = paper.createSheet({ name: 'twin', low: true });
    const F = paper.createSheet({ name: 'out1', low: true });
    // out3's curled corner saw-tooths on the light mesh
    const O = Array.from({ length: 7 }, (_, i) => paper.createSheet({ name: 'out' + (i + 2), low: true, fine: i === 1 }));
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
    let gallery = null;
    try { if (paper.raw && hero) { gallery = await (await roomP).createGallery({ paper: paper.raw, hero, lone: [hero.items[2].sheet, A.raw] }); stage.scene.add(gallery.object); if (hero.four) hero.object.remove(hero.four.mesh); document.documentElement.classList.add('has-gallery'); } }
    catch (e) { console.warn('[aviva] gallery:', e && e.message); }      // without its pictures the hero stands in the plain studio
    const bench = createBench(); bench.object.position.copy(BENCH_AT); stage.scene.add(bench.object);     // s02: its pictures load in warm()
    await breathe();
    const desk = createDesk(); stage.scene.add(desk.object);                                              // s03: so do its
    let portrait = null;                                   // s12 (T24): the family portrait, three plinths and stacks
    try { portrait = createPortrait({ sys: paper.raw }); } catch (e) { console.warn('[aviva] portrait:', e && e.message); }
    if (portrait) stage.scene.add(portrait.object);
    let lineup = null;                                     // s12: the lineup's growing stack behind the hero sheet
    try { lineup = createLineup({ sys: paper.raw }); } catch (e) { console.warn('[aviva] lineup:', e && e.message); }
    if (lineup) stage.scene.add(lineup.object);
    await breathe();
    let gens = null;                                       // s08 (T34): the generations stage, on a lit ink floor
    try { gens = paper.raw && paper.raw.createGenerations ? paper.raw.createGenerations({ spacing: 0.26, curve: 0.12, balanceAt: [1.06, 0, 0.18] }) : null; } catch (e) { console.warn('[aviva] generations:', e && e.message); }
    if (gens) { gens.object.visible = false; stage.scene.add(gens.object); }
    // s14 (T38): the flock that follows the released plane across the far sky (one instanced mesh, boids on the CPU).
    // choreo.js scales its group by 0.32 (FLOCK.scale): size and speed here are in that group's units
    let flock = null;
    try { flock = paper.raw && paper.raw.createFlock ? paper.raw.createFlock({ count: 24, size: 1.2, speed: 2.3, pitch: 0.55 }) : null; } catch (e) { console.warn('[aviva] flock:', e && e.message); }
    if (flock) { flock.object.visible = false; stage.scene.add(flock.object); }
    // s10: the ring, and the cranes on its ropes
    await breathe();
    const ring = paper.raw ? createRing(paper.raw) : null;
    if (ring) stage.scene.add(ring.object);
    const inkBack = createInkBackdrop();                    // s09 (T19): the ink room's gradient
    stage.scene.add(inkBack);
    // s02: the point light the cursor slides along the 0.1 mm edge (always in the scene at intensity 0 elsewhere: the light
    // count is part of every material's program, so it never recompiles)
    const rim = new THREE.PointLight('#eef3ff', 0, 0.3, 2); rim.name = 's02.rim'; stage.scene.add(rim);
    const wall = createWall();                                                                           // s04: and its
    const wood = createWood(), hall = createTheatre(), curtain = createCurtain(), eve = createEvening(); stage.scene.add(wood.object, hall.object, curtain.object, eve.object);   // s14: the birch wood; s08, s09: the stage and its curtain; s13b: the evening room
    const ink = createInk({ fibre: paper.raw ? paper.raw.shared.uMacro : { value: null }, tooth: paper.raw ? paper.raw.shared.uTooth : { value: null } });               // s07: the drop of ink
    const shred = createShred();                                      // s07b: the shredder and its fall of strips
    stage.scene.add(wall.object, wall.line.group, ink.object, shred.object);
    const paint = await paper.createPaint();
    A.attachPaint(paint);
    if (FEATURES.floorPrint) await paper.loadFloorPrint('assets/logo/wordmark-floor.png');
    onProgress(0.78);
    if (document.fonts && document.fonts.load) {
      document.fonts.load('300 100px "Hanken Grotesk"').then(() => { wall.draw(); dirty = 2; }).catch(() => {});
    }
    const state = new SceneState();
    const springs = new Springs(state);
    springs.direct = reduced;
    const props = { wall, line: wall.line, inkBack };
    const choreo = createChoreo({ stage, paper, state, springs, props, sheets: { A, B, F, O, hero, bench, rim, desk, portrait, lineup, gens, flock, ring, gallery, wood, hall, curtain, eve, ink, shred } });
    choreo.ctx.ground = new THREE.Color('#ECEBE7');
    return { paper, A, B, F, O, hero, gallery, bench, desk, wood, hall, curtain, eve, ink, ring, shred, portrait, props, paint, state, springs, choreo };
  }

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
    for (const o of [W.paper.raw && W.paper.raw.backdrop, W.gallery && W.gallery.object, W.hero && W.hero.object, W.A.object]) if (o) await precompile(o);
    if (W.gallery) for (const t of W.gallery.textures) { stage.renderer.initTexture(t); await breathe(); }
    const four = !W.gallery && W.hero && W.hero.four;                  // the "4" fades in: its transparent variant too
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
      const r = stage.renderer;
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
      try { stage.renderer.initTexture(pr.texture); } catch { /* uploads on first use */ }
      if (W === w) { w.choreo.setPrinter(pr, entries.length); dirty = Math.max(dirty, 1); }
      return pr;
    })().catch((e) => { console.warn('[aviva] printer:', e && e.message); return null; });
    return printerP;
  }
  /** s05 (T32): the ISO 216 wall (T31's drawing, rasterised once into a texture on a plane behind the torn pieces; the
   *  DOM keeps a copy of the SVG that draws only the active size over it) and the confetti the quarters come apart into (none in reduced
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
      if (!reduced && w.A.raw) {
        const { Confetti } = await import('./confetti.js');
        out.confetti = new Confetti(w.A.raw); stage.scene.add(out.confetti.object);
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
  /** the photographed sets and where they are first seen. warm() brings them in scroll order; one that is wanted sooner (a jump from the menu)
   *  comes at once */
  const SETS = { bench: 's02', desk: 's03', wall: 's04', ink: 's07', shred: 's07b', hall: 's08', ring: 's10', portrait: 's12', eve: 's13b', wood: 's14' }, setOf = (n) => (n === 'wall' ? W.props.wall : W[n]);
  function load(n) {
    const s = W && !lost && setOf(n); if (!s) return null;
    return s.loading || (s.loading = s.load(stage.renderer).then(() => { dirty = Math.max(dirty, 1); }, (e) => console.warn('[aviva] set:', n, e && e.message)));
  }
  const tick = () => new Promise((res) => requestAnimationFrame(() => res()));
  let scrolledAt = 0;
  /** the next pause in the scrolling (at the latest after 4 s) */
  async function calm() { const t = performance.now(); while (performance.now() - scrolledAt < 200 && performance.now() - t < 4000) await new Promise((res) => setTimeout(res, 40)); }
  /** an object's pictures go to the graphics card one a frame, before they are first seen */
  async function upload(obj) {
    const T = new Set(); obj.traverse((o) => { for (const k of ['map', 'alphaMap']) if (o.material && o.material[k] && o.material[k].image) T.add(o.material[k]); });
    for (const t of T) { try { stage.renderer.initTexture(t); } catch { /* uploads on first use */ } await tick(); }
  }
  /** compile an object's materials before its first frame (in parallel where the browser can; else three warns) */
  async function precompile(obj) {
    try {
      const r = stage.renderer;
      lightsOn();                                   // compile for the light set the frames will use
      if (r.compileAsync && r.extensions.has('KHR_parallel_shader_compile')) { const p = r.compileAsync(obj, stage.camera, stage.scene); lightsRestore(); await p; }
      else { r.compile(obj, stage.camera, stage.scene); lightsRestore(); await new Promise((res) => setTimeout(res, 30)); }
    } catch { /* compiles on first use */ }
  }
  /** s09 (T19): the six standees (~0.7 MB of illustrations) are built when the visitor nears s08, not at boot */
  function ensureReviews() {
    if (reviewsP || !W || !W.paper.raw || !W.paper.raw.createReviewSet) return reviewsP;
    const w = W;
    reviewsP = (async () => {
      const r = w.paper.raw.createReviewSet();
      r.object.visible = false; stage.scene.add(r.object);
      await r.ready; await precompile(r.object); await upload(r.object);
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
      await precompile(c.object); await upload(c.object);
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
    const each = async (root) => {
      const q = []; root && root.traverse((o) => { const k = o.material && o.material.uuid; if (k && !seen.has(k)) { seen.add(k); q.push(o); } });
      await Promise.all([0, 1, 2].map(async () => { for (let m; !gone() && (m = q.shift());) { if (E.intro.started) await landed(); await precompile(m); } }));
    };
    await each(w.bench.object); await each(w.desk.object);
    await landed();
    // the photographed sets, in scroll order (without its pictures a section plays on the plain dark ground), and with them what used to be
    // built as the visitor came near it. That holds the page up for a moment, so it waits for a pause in the scrolling
    const built = async (f) => { await calm(); if (!gone()) await f(); };
    for (const n of ['bench', 'desk', 'wall']) await load(n);
    await each(p.wall.object); await each(p.line.group);
    await built(ensureS05); await built(ensurePrinter);
    try { await calm(); w.paper.ensureMacro(); } catch { /* optional: s07's fibres */ }
    for (const n of ['ink', 'shred', 'hall']) await load(n);
    await built(ensureReviews); await load('ring'); await load('portrait'); await built(ensurePrintout); await load('eve'); await built(ensureCleanup); await load('wood');
    try { await r.compileAsync(lensScene, stage.camera); } catch { /* built on first use */ }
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
  /** performance governor: the typical (median) frame interval over 30 frames rendered back to back, once the intro and the
   *  warm-up are over; under 50 fps the render resolution steps down (1.5 → 1.25 → 1), never back up (no flicker). The median,
   *  because each step rebuilds the drawing buffers: with an average, one 90 ms hitch counted as a slow computer. */
  const gov = { t: [], last: 0, hold: 20, ready: false };
  if (PROFILE) window.__gov = gov;
  function govern(dt) {
    const now = performance.now(), back2back = now - gov.last < 1100; gov.last = now;
    if (!gov.ready) return;
    if (gov.hold > 0) { gov.hold--; if (PROFILE) gov.held = (gov.held || 0) + 1; return; }             // let first-use shader compiles settle
    if (!back2back || dt <= 0 || dt > 1) { if (PROFILE) gov.skip = (gov.skip || 0) + 1; return; }        // idle gaps, tab switches and one-off hitches don't count
    if (gov.t.push(dt) < 30) return;
    const avg = gov.t.sort((a, b) => a - b)[15]; gov.t = [];
    if (PROFILE) console.log('[aviva] gov median ms', Math.round(avg * 1000), 'skipped', gov.skip || 0);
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

  /** s07: in the magnifying glass the same paper again, 5 times closer: a second look through the same camera at the small
   *  patch under its centre. The scissor keeps it to the glass's square, so it costs that many pixels; the mask fills the
   *  square's corners with the nearest depth, so the paper is drawn in the circle only */
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ colorWrite: false, depthFunc: THREE.AlwaysDepth,
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, -1.0, 1.0); }',
    fragmentShader: 'varying vec2 vP; void main() { if (dot(vP, vP) < 1.0) discard; gl_FragColor = vec4(1.0); }' }));
  lens.frustumCulled = false; const lensScene = new THREE.Scene(); lensScene.add(lens);
  function loupePass(r, b) {
    const { w, h } = stage.size, c = stage.camera, k = 5, bw = b.width / k, bh = b.height / k, macro = W.A.raw && W.A.raw.uniforms && W.A.raw.uniforms.uMacroP.value, y0 = macro && macro.y, sh = r.shadowMap.autoUpdate, bg = stage.scene.background;
    stage.scene.background = null;                      // a background colour clears the depth again, and the mask with it
    c.setViewOffset(w, h, b.left + (b.width - bw) / 2, b.top + (b.height - bh) / 2, bw, bh);
    r.setViewport(b.left, h - b.bottom, b.width, b.height); r.setScissor(b.left, h - b.bottom, b.width, b.height); r.setScissorTest(true);
    if (macro) macro.y = y0 * 2.4;                      // up close the fibres stand out more
    r.shadowMap.autoUpdate = false; r.clearDepth(); r.render(lensScene, c); r.render(stage.scene, c); r.shadowMap.autoUpdate = sh; stage.scene.background = bg;
    if (macro) macro.y = y0;
    r.setScissorTest(false); r.setViewport(0, 0, w, h); c.clearViewOffset();
  }
  function render() {
    const r = stage.renderer;
    lightsOn();
    r.setRenderTarget(null);
    r.clear();
    r.render(stage.scene, stage.camera);
    if (E.loupe.box) loupePass(r, E.loupe.box);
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
    if (scroll.changed) scrolledAt = performance.now();
    if (warmed && scroll.byKey) for (const n in SETS) if (setOf(n) && !setOf(n).loading) { const s = scroll.byKey(SETS[n]); if (s && s.raw > -1.5 && s.raw < s.len + 1) load(n); }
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
  /** s02: the screen point of the ten sheets, while their label shows */
  function benchOverlay(out) {
    if (!W || !W.bench.object.visible || !W.choreo.ctx.bench.stackOn) return false;
    const p = proj(W.bench.object.localToWorld(_v.copy(W.bench.label))); out.x = p.x; out.y = p.y;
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
    stage, frame, render, veil, warm, governOn: () => { gov.ready = true; },
    get paint() { return W.paint; },
    get ctx() { return W.choreo.ctx; },
    get paper() { return W.paper; },
    get kind() { return W.paper.kind; },
    heroOn: () => !!(W && W.choreo.ctx.heroOn),
    pickHero, tearLine, heroCorners, benchOverlay,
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
