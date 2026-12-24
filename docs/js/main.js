// main.js: boot. Copy and credit → the loader (s00) → scroll + grounds → the 3D world (or the static page) → UI and
// interactions → one gsap ticker for everything → the reveal and the hero intro.
//
// The page can never stay stuck on the loader: every step has a timeout, a watchdog reveals the page after 16 s
// whatever happens, and any failure of the 3D layer falls back to the static page (brief 3.20).
import { loadCopy, copy } from './copy.js';
import { FLAGS, loadFailed } from './config.js';
import { E, INTRO, tween, timeline } from './events.js';
import { createScroll, gsap, ScrollTrigger } from './scroll.js';
import { createGrounds } from './grounds.js';
import { createUI, applyCredit } from './ui.js';
import { createInteractions } from './interactions.js';
import { setupImages, enterFallback, contextLine } from './fallback.js';
import { createLoaderDrawing, useLetterLayout } from './loader-drawing.js';

const root = document.documentElement;
const $ = (s) => document.querySelector(s);
const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
let reduce = reduceMQ.matches || FLAGS.reduce;
const loaderStep = { retract: false, gone: false };   // T5: hand-off steps already run from the clock
if (reduce) root.classList.add('reduce-motion');
const aviva = (window.__aviva = { ready: false, E });
const t0 = performance.now();
const log = (...a) => { if (FLAGS.debug) console.log(`[aviva ${Math.round(performance.now() - t0)} ms]`, ...a); };

const timeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

/** WebGL2 available? Also says whether it is a software rasteriser (SwiftShader, llvmpipe): the slowest "GPU" */
function webgl2() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return null;
    let renderer = '';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    return { renderer, software: /swiftshader|llvmpipe|softpipe|software/i.test(renderer) };
  } catch { return null; }
}
function deviceTier(gl) {
  const q = new URLSearchParams(location.search).get('tier');
  if (q !== null && /^[012]$/.test(q)) return +q;
  if (gl && gl.software) return 0;                 // software WebGL: treat it as the lowest tier (no shadow map, no MSAA)
  const coarse = matchMedia('(pointer: coarse)').matches;
  const mobile = coarse || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
  const lowMem = (navigator.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4;
  return mobile ? (lowMem ? 0 : 1) : 2;
}

/* ------------------------------------------------------------------ the registration-mark cursor (s00, T6) */
// While the loader drawing is up the pointer is a registration mark (a crosshair through a circle), drawn in the
// drawing's blueprint ink. Mouse only; it simply follows (no easing), so it is calm in reduced motion too.
const regCursor = (() => {
  const el = document.getElementById('reg-cursor');
  let on = !!el, raf = 0, x = 0, y = 0;
  if (!el) return { off() {} };
  root.classList.add('is-reg');
  const draw = () => { raf = 0; el.style.setProperty('--cx', x + 'px'); el.style.setProperty('--cy', y + 'px'); };
  function move(e) {
    if (!on || e.pointerType !== 'mouse') return;
    x = e.clientX; y = e.clientY; el.classList.add('is-on');
    if (!raf) raf = requestAnimationFrame(draw);
  }
  addEventListener('pointermove', move, { passive: true });
  return { off() { if (!on) return; on = false; root.classList.remove('is-reg'); el.classList.remove('is-on'); removeEventListener('pointermove', move); } };
})();

/* ------------------------------------------------------------------ the loader (s00) */
function createLoader() {
  const el = $('#s00-loader'), frame = $('#loader-frame'), mm = $('#loader-mm'), label = $('#loader-label'), sr = $('#loader-sr');
  const minMs = FLAGS.nointro ? 300 : reduce ? 900 : 2200;
  const drawing = el ? createLoaderDrawing(el, { copy: (id, f) => copy(id) || f, reduce }) : null;
  const start = performance.now();
  let target = 0.08, shown = 0, raf = 0, done = false, resolveDone, last = performance.now();
  const finished = new Promise((r) => { resolveDone = r; });
  if (sr) sr.textContent = copy('s00.sr.loading');
  const set = (f) => {
    const n = Math.round(f * 297);
    if (mm) mm.textContent = String(n).padStart(3, '0');
    if (frame) frame.style.setProperty('--climb', f.toFixed(4));
    if (drawing) drawing.progress(f);
  };
  // time-based (never frame-based): the counter climbs at most 0.9 of the line per second toward what has loaded
  function tick() {
    const now = performance.now(), dt = Math.min(0.5, (now - last) / 1000); last = now;
    const timeShare = Math.min(1, (now - start) / minMs);
    const goal = Math.min(target, timeShare);
    if (reduce) shown = goal >= 1 ? 1 : goal >= 0.5 ? 0.5 : 0;                 // 000 → 148 → 297
    else shown = Math.min(goal, shown + Math.max((goal - shown) * (1 - Math.exp(-6 * dt)), 0.9 * dt * (goal > shown ? 0.25 : 0)));
    set(shown);
    if (shown >= 0.999 && target >= 1) { set(1); done = true; resolveDone(); return; }
    raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);
  return {
    drawing,
    progress(f) { target = Math.max(target, Math.min(1, f)); },
    finish() { target = 1; return finished; },
    /** the hand-off to the intro (brief 10.1 #74): 'loaded' (H1: the done label; the studio fades up under the
     *  drawing), 'retract' (after the "4": crop marks and dimensions leave), 'gone' */
    handOff(step) {
      if (!el) return;
      if (step === 'loaded') {
        cancelAnimationFrame(raf); set(1); E.loader.sheet = 1;
        if (label) label.textContent = copy('s00.done');
        if (sr) sr.textContent = copy('s00.sr.loaded');
        el.classList.add('is-clear');
      } else if (step === 'retract') el.classList.add('is-done');
      else if (step === 'gone') { el.classList.add('is-gone'); regCursor.off(); if (drawing) drawing.destroy(); }
    },
    kill() { cancelAnimationFrame(raf); if (!done) { done = true; resolveDone(); } el && el.classList.add('is-done', 'is-clear', 'is-gone'); E.loader.sheet = 1; regCursor.off(); },
  };
}

/* ------------------------------------------------------------------ the hero intro (brief 10.3 H1–H4) */
// One timeline on E.intro.clock (events.js INTRO); choreo.js s01 poses the letters and the camera from it, and runs
// H5–H9 on scroll. Any wheel, key or touch input (or a scroll by other means) fast-forwards what is left to the rest
// frame in 0.4 s; scroll is never locked, and the intro never replays.
function playIntro(ui, loader) {
  const I = E.intro, l1 = $('.hero__l1');
  if (I.started) return { ff() {} };
  I.started = true;
  const beats = {
    l1() {
      if (l1 && !l1.classList.contains('is-in')) { l1.classList.add('is-in'); l1.classList.remove('is-pressed'); void l1.offsetWidth; l1.classList.add('is-pressed'); }
      ui.intro('l1');
    },
    foot() { ui.intro('foot'); },
    hint() { I.hint = true; },
  };
  if (reduce) {             // no fold-in, no push-in: the letters fade in standing (400 ms), the drawing fades (300 ms)
    loader.handOff('loaded'); I.clock = INTRO.end;
    tween(I, { fade: 1, duration: 0.4, ease: 'power1.out', onComplete() { loader.handOff('retract'); setTimeout(() => loader.handOff('gone'), 300); } });
    beats.l1(); beats.foot(); beats.hint(); I.done = true;
    return { ff() {} };
  }
  I.fade = 1;
  const evs = ['wheel', 'keydown', 'touchstart'], opt = { passive: true };
  const detach = () => { for (const e of evs) removeEventListener(e, ff, opt); };
  const tl = timeline({ onComplete() { I.done = true; detach(); log('intro done'); } });
  tl.to(I, { clock: INTRO.end, duration: INTRO.end, ease: 'none' }, 0)
    .call(() => loader.handOff('loaded'), null, 0)
    .call(() => loader.handOff('retract'), null, INTRO.retract)
    .call(() => loader.handOff('gone'), null, INTRO.gone)
    .call(beats.l1, null, INTRO.l1)
    .call(beats.foot, null, INTRO.foot)
    .call(beats.hint, null, INTRO.hint);
  function ff() {
    if (I.done || I.ff) return;
    I.ff = true; detach(); log('intro fast-forward at', I.clock.toFixed(2));
    tl.tweenTo(tl.duration(), { duration: INTRO.ff, ease: 'power1.inOut' });
  }
  for (const e of evs) addEventListener(e, ff, opt);
  return { ff };
}

/* ------------------------------------------------------------------ boot */
async function boot() {
  root.classList.add('is-loading');
  loadCopy();
  applyCredit();
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);
  const loader = createLoader();
  aviva.loader = loader;

  const scroll = createScroll({ reduce });
  aviva.scroll = scroll;
  scroll.stop();
  const grounds = createGrounds(scroll);
  grounds.measure();
  scroll.onRefresh.push(() => grounds.measure());
  loader.progress(0.2);
  log('scroll ready');

  // the 3D world, or the static page
  let world = null;
  const ctxLine = contextLine();
  const glInfo = FLAGS.nogl ? null : webgl2();
  if (glInfo) {
    aviva.gl = { ...glInfo, tier: deviceTier(glInfo) };
    root.classList.add('tier-' + aviva.gl.tier);
    log('webgl:', glInfo.renderer, 'tier', aviva.gl.tier);
    try {
      const { createWorld } = await timeout(import('./world.js').catch(loadFailed), 15000, 'loading three.js');
      loader.progress(0.35);
      world = await timeout(createWorld({
        canvas: $('#gl-canvas'), tier: aviva.gl.tier, reduce,
        onProgress: (f) => loader.progress(f),
        onLost: () => ctxLine.lost(),
        onRestored: (ok) => { ctxLine.restored(ok); if (!ok) enterFallback(); },
      }), 25000, 'building the 3D scene');
      log('world ready:', world.kind);
      try { delete sessionStorage.avivaReload; } catch { /* no storage */ }
      // T5: the drawing takes the letters' own layout numbers (letters.js), now that the module has loaded
      import('./paper/letters.js').then((m) => { if (m.LETTER_LAYOUT && m.letterRestLayout && loader.drawing) { useLetterLayout(m.LETTER_LAYOUT, () => m.letterRestLayout()); loader.drawing.rebuild(); } }).catch(() => {});
    } catch (e) {
      console.warn('[aviva] 3D unavailable, showing the static page:', e && e.message);
      world = null;
    }
  }
  if (!world) enterFallback();
  aviva.world = world;
  // T36: the s13 printout band and the .obj viewer slot exist only with the 3D scene (else the article reads as before)
  if (world && world.printoutOn && world.printoutOn()) root.classList.add('has-printout');
  setupImages({ gl: !!world });

  const ui = createUI({ scroll, grounds, world, reduce });
  const ix = createInteractions({ scroll, ui, world, reduce });
  Object.assign(aviva, { scroll, grounds, world, ui, ix, gsap, ScrollTrigger });

  // one clock for everything (tech research §4.3): lenis.raf is the ticker's first callback (scroll.js), this the second
  let intro = null, s07seen = false;
  const prof = FLAGS.debug ? { n: 0, t: [0, 0, 0, 0, 0] } : null;
  function frame(time, deltaMs) {
    const dt = Math.min(0.5, Math.max(0, deltaMs / 1000));
    E.time += dt;
    const t0 = prof ? performance.now() : 0;
    scroll.update();
    const g = grounds.frame(scroll.Y);
    const t1 = prof ? performance.now() : 0;
    ix.frame(dt);
    const t2 = prof ? performance.now() : 0;
    ui.frame();
    const t3 = prof ? performance.now() : 0;
    if (intro && scroll.Y > 0.005) { intro.ff(); intro = null; }      // a scroll without wheel/key/touch (scrollbar)
    if (loader.drawing && !E.intro.done) {        // T5: the outlines fade as their sheets land; the "4" draws on
      const h = world && world.debug && world.debug().hero;
      loader.drawing.clock(E.intro.started ? E.intro.clock : 0, h ? (i) => h.landsAt(i) : null);
      // the hand-off steps also follow the clock itself, so a sought or frozen clock leaves the same frame as a played one
      if (E.intro.started && E.intro.clock >= INTRO.retract && !loaderStep.retract) { loaderStep.retract = true; loader.handOff('retract'); }
      if (E.intro.started && E.intro.clock >= INTRO.gone && !loaderStep.gone) { loaderStep.gone = true; loader.handOff('gone'); }
    }
    if (world) {
      const s07 = scroll.byKey('s07');
      if (s07 && s07.w > 0.5 && s07.p > 4.15 && !s07seen) { s07seen = true; world.showDotLabel(2600); }
      if (s07 && s07.p < 3.9) s07seen = false;
      world.frame(dt, scroll, g);
    }
    if (prof) {
      const t4 = performance.now(), T = prof.t;
      T[0] += t1 - t0; T[1] += t2 - t1; T[2] += t3 - t2; T[3] += t4 - t3; prof.n++;
      if (prof.n % 30 === 0) { console.log(`[aviva] frame ms (avg of 30): scroll+grounds ${(T[0] / 30).toFixed(1)} · interactions ${(T[1] / 30).toFixed(1)} · ui ${(T[2] / 30).toFixed(1)} · world ${(T[3] / 30).toFixed(1)}`); T.fill(0); }
    }
  }
  gsap.ticker.add(frame);

  // layout: fonts, resize (width or a large height change: never the mobile toolbar), the tab hidden
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { ui.resplit(true); ScrollTrigger.refresh(); }).catch(() => {});
  let lastW = innerWidth, lastH = innerHeight, rt = 0;
  addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      const w = innerWidth, h = innerHeight, coarse = matchMedia('(pointer: coarse)').matches;
      if (w === lastW && coarse && Math.abs(h - lastH) < 120) return;
      lastW = w; lastH = h;
      root.style.setProperty('--vh100', h + 'px');
      if (world) world.resize(w, h);
      ScrollTrigger.refresh();
    }, 120);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) gsap.ticker.sleep(); else gsap.ticker.wake(); });
  const mm = gsap.matchMedia();
  mm.add('(prefers-reduced-motion: reduce)', () => {
    setReduce(true);
    return () => setReduce(false);
  });
  function setReduce(on) {
    if (on === reduce) return;
    reduce = on || FLAGS.reduce;
    root.classList.toggle('reduce-motion', reduce);
    if (world) { world.setReduced(reduce); root.classList.toggle('has-printout', world.printoutOn()); }   // s13: the article alone
    ui.setReduced(reduce); ix.setReduced(reduce);
    scroll.lenis.options.lerp = reduce ? 1 : 0.1;
    scroll.lenis.options.smoothWheel = !reduce;
    ScrollTrigger.refresh();
  }

  let revealed = false;
  function reveal() {
    if (revealed) return;
    revealed = true;
    root.classList.remove('is-loading');
    scroll.start();
    ScrollTrigger.refresh();
    intro = playIntro(ui, loader);
    aviva.ready = true;
    log('revealed');
  }
  aviva.reveal = reveal;

  // draw the intro's key moments behind the loader (falling, the "4" fading in, landed), so their shadows, textures and
  // materials are ready: the intro then draws nothing for the first time. A pause between frames keeps the drawing moving
  // (on a very slow machine the watchdog may already have started the intro: from then on the clock is the intro's)
  if (world) {
    scroll.update(); const g = grounds.frame(0), I = E.intro;
    for (const c of reduce ? [0, 0] : [1, 2.3, INTRO.end - 0.1, 0, 0]) { if (I.started) break; I.clock = c; world.markDirty(); world.frame(1 / 60, scroll, g); await new Promise((res) => setTimeout(res, 30)); }
  }
  log('warm-up frames done');
  if (world && world.warm) world.warm().then((ok) => log('site warmed, crumple', !!ok)).finally(() => world.governOn());   // in the background; it pauses for the intro
  if (world && FLAGS.perf) import('./perf.js').then((m) => m.runPerf(aviva)).catch((e) => console.warn('[aviva] perf:', e && e.message));
  loader.progress(1);
  await timeout(loader.finish(), 8000, 'loader').catch(() => {});
  reveal();                                 // H1: the intro takes over the loader (playIntro → loader.handOff)
}

// the watchdog: whatever happens, the page is readable and scrollable within 16 s
const watchdog = setTimeout(() => {
  if (aviva.ready) return;
  console.warn('[aviva] loader watchdog: revealing the page');
  emergency();
}, 16000);

/** reveal the page whatever state the boot is in. failed: the boot threw, so show the static page too */
function emergency(failed = false) {
  try { aviva.loader && aviva.loader.kill(); } catch { /* */ }
  const l = $('#s00-loader'); if (l) l.classList.add('is-done', 'is-clear', 'is-gone');
  root.classList.remove('is-loading');
  try { if (aviva.scroll) aviva.scroll.start(); } catch { /* */ }
  root.classList.remove('lenis-stopped');
  if (failed && !aviva.world) enterFallback();
  if (aviva.reveal) aviva.reveal();                          // the normal reveal (with the hero intro) if the UI exists
  else for (const el of document.querySelectorAll('[data-intro], .hero__l1, .hero__l2')) el.classList.add('is-in');
  E.loader.sheet = 1;
  aviva.ready = true;
}

boot().then(() => clearTimeout(watchdog)).catch((e) => {
  console.error('[aviva] boot failed:', e);
  clearTimeout(watchdog);
  emergency(true);
});
