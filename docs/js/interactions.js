// interactions.js: every control on the page (brief 2A, 3.17, 3.18). Paper-only gimmicks write into E (events.js),
// which the choreography folds into its claims, so scrolling back and forth always stays consistent.
//   s03 · draw (pointer; touch DRAW/DONE; keyboard "Type a line"), ERASE, REGENERATE, the status line
//   s04 · hover sway        s05 · tear: drag along the perforation, HOLD TO TEAR (pointer, Space/Enter)
//   s07 · bar magnifier (drag, arrow keys)     s10 · Arena votes      s12 · paper size radios
//   s13 · copy BibTeX       s14 · draw again, RELEASE IT
// world is null on the static page: only the Arena, the size picker and the BibTeX copy work there.
import { E, tween, timeline } from './events.js';
import { copy, sanitise } from './copy.js';
import { FEATURES } from './config.js';
import { clamp, damp, seg } from './util.js';
import { setVar } from './ui.js';
import { magnetize } from './magnetic.js';
import { createSplitFlap } from './splitflap.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
/** set `hidden` only when it changes (an unchanged write still creates a mutation and a style recalc) */
const setHidden = (el, v) => { if (el && el.hidden !== v) el.hidden = v; };

export function createInteractions({ scroll, ui, world = null, reduce = false }) {
  const root = document.documentElement;
  const S = scroll;
  const s03 = S.byKey('s03'), s04 = S.byKey('s04'), s05 = S.byKey('s05'), s07 = S.byKey('s07'), s10 = S.byKey('s10'), s14 = S.byKey('s14');
  const fineMQ = matchMedia('(pointer: fine)');
  let fine = fineMQ.matches;
  fineMQ.addEventListener && fineMQ.addEventListener('change', (e) => { fine = e.matches; });
  const paint = () => (world ? world.paint : null);

  /* ================================================================== drawing (s03, s14) */
  const pencil = $('#pencil'), hintS03 = $('.draw-hint[data-hint="s03"]'), hintS14 = $('.draw-hint[data-hint="s14"]');
  const st03 = $('#s03-status'), echo03 = $('#s03-echo'), sr03 = $('#s03-sr'), sr14 = $('#s14-sr'), st14 = $('#s14-status');
  const D = { zone: null, over: false, stroking: false, toggle: false, eraser: false, everDrew: false, tipShown: false,
    x: -999, y: -999, lastMove: 0, hoverTimer: 0, timers: [], row: 0, enteredS03: false, leftS03: false };

  function zoneNow() {
    if (!world || !world.heroOn()) return null;
    if (s03 && s03.w > 0.5 && ((s03.p >= 0.8 && s03.p < 5) || (s03.p >= 5.4 && s03.p < 6.6)) && !E.regen.busy) return 's03';   // the pencil draws in dark mode too
    if (s14 && s14.w > 0.5 && s14.p >= 0.6 && s14.p < 1.45 && !E.release.started) return 's14';
    return null;
  }
  const clearTimers = () => { for (const t of D.timers) clearTimeout(t); D.timers.length = 0; };
  function thinkSequence() {
    clearTimers();
    D.timers.push(setTimeout(() => ui.say(st03, copy('s03.status.memory')), 400));
    D.timers.push(setTimeout(() => {
      ui.say(st03, copy('s03.status.thinking'));
      if (!reduce) timeline().to(E.think, { curl: 1, duration: 0.45, ease: 'power2.out' }).to(E.think, { curl: 0, duration: 0.5, ease: 'power2.inOut', delay: 0.15 });
    }, 1400));
    D.timers.push(setTimeout(() => ui.say(st03, copy('s03.status.thought')), 2800));
    D.timers.push(setTimeout(() => ui.say(st03, copy('s03.status.answer'), { mark: true }), 3800));
  }
  function setPencil(on) {
    if (!pencil) return;
    pencil.classList.toggle('is-on', on);
    root.classList.toggle('is-pencil-over', on);
    if (on && !D.tipShown && fine) {
      D.tipShown = true; pencil.classList.add('show-tip');
      setTimeout(() => pencil.classList.remove('show-tip'), 2600);
    }
  }
  function movePencil(x, y) { if (pencil) pencil.style.transform = `translate3d(${x}px, ${y}px, 0)`; }

  function beginStroke(e, hit) {
    const p = paint(); if (!p) return;
    D.stroking = true; D.everDrew = true;
    p.setEraser(D.eraser);
    p.begin(hit.u, hit.v);
    world.markDirty();
    if (D.zone === 's03') { clearTimers(); ui.say(st03, copy('s03.status.receiving')); E.think.curl = 0; }
  }
  function strokeTo(e) {
    const p = paint(); if (!p) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    const list = evs && evs.length ? evs : [e];
    for (const ev of list) {
      const hit = world.pickHero(ev.clientX, ev.clientY);
      if (!hit) { p.end(); continue; }
      const pressure = ev.pointerType === 'pen' && ev.pressure > 0 ? ev.pressure : undefined;
      p.to(hit.u, hit.v, pressure);
    }
    world.markDirty();
  }
  function endStroke() {
    const p = paint(); if (!p || !D.stroking) return;
    D.stroking = false; p.end(); world.markDirty();
    if (D.zone === 's03' || (s03 && s03.w > 0.5)) {
      if (D.eraser) { clearTimers(); ui.say(st03, copy('s03.status.erase')); } else thinkSequence();
    }
  }

  window.addEventListener('pointermove', (e) => {
    D.x = e.clientX; D.y = e.clientY;
    // s04: the outputs lean toward the cursor
    if (e.pointerType !== 'touch') { E.hover.tx = (e.clientX / innerWidth - 0.5) * 2; E.hover.ty = (e.clientY / innerHeight - 0.5) * 2; }
    if (!world) return;
    if (D.stroking) { strokeTo(e); movePencil(e.clientX, e.clientY); return; }
    const z = zoneNow();
    if (!z || (e.pointerType === 'touch' && !D.toggle)) { if (D.over) { D.over = false; setPencil(false); } return; }
    const hit = world.pickHero(e.clientX, e.clientY);
    const over = !!hit && e.pointerType !== 'touch';
    if (over !== D.over) { D.over = over; setPencil(over); }
    if (over) {
      movePencil(e.clientX, e.clientY);
      D.lastMove = performance.now();
      clearTimeout(D.hoverTimer);
      if (z === 's03' && !(paint() && paint().hasInk)) D.hoverTimer = setTimeout(() => { if (D.over && !D.stroking) ui.say(st03, copy('s03.status.waiting')); }, 4000);
    }
  }, { passive: true });

  window.addEventListener('pointerdown', (e) => {
    if (!world || e.button > 0) return;
    const z = zoneNow(); if (!z) return;
    if (e.pointerType === 'touch' && !D.toggle) return;            // a swipe never draws by accident
    if (e.target.closest && e.target.closest('button, a, input, label, .tools, form')) return;
    const hit = world.pickHero(e.clientX, e.clientY); if (!hit) return;
    e.preventDefault();
    D.zone = z;
    beginStroke(e, hit);
  }, { passive: false });
  window.addEventListener('pointerup', endStroke);
  window.addEventListener('pointercancel', endStroke);
  window.addEventListener('blur', endStroke);

  // touch: DRAW / DONE (scrolling pauses while drawing)
  function setToggle(btn, on) {
    D.toggle = on;
    for (const b of $$('#s03-draw, #s14-draw')) {
      const active = on && b === btn;
      b.setAttribute('aria-pressed', String(active));
      if (!b.__label) { b.__label = b.textContent.trim(); b.__aria = b.getAttribute('aria-label'); }
      b.textContent = active ? (b.dataset.labelOn || 'DONE') : b.__label;
      b.setAttribute('aria-label', active ? (b.dataset.ariaOn || b.__aria) : b.__aria);
    }
    root.classList.toggle('is-drawing', on);
    if (on) S.stop(); else S.start();
  }
  for (const b of $$('#s03-draw, #s14-draw')) b.addEventListener('click', () => setToggle(b, !(D.toggle && b.getAttribute('aria-pressed') === 'true')));

  // ERASE: the pencil turned round
  const erase = $('#s03-erase'), note03 = $('#s03-note');
  if (erase) erase.addEventListener('click', () => {
    D.eraser = !D.eraser;
    erase.setAttribute('aria-pressed', String(D.eraser));
    pencil && pencil.classList.toggle('is-eraser', D.eraser);
    paint() && paint().setEraser(D.eraser);
    if (D.eraser && note03 && !D.noteShown) {
      D.noteShown = true; note03.hidden = false;
      setTimeout(() => { note03.hidden = true; }, 4000);
    }
  });

  // keyboard: "Type a line": the pencil writes it on the sheet by hand (decision #52), below the lines already there
  async function typeLine(form, zone) {
    const input = $('input', form);
    const text = sanitise(input.value, 80);
    if (!world || !paint()) return;
    if (!text) { if (zone === 's03') ui.say(st03, copy('s03.status.none')); input.focus(); return; }
    const p = paint();
    if (zone === 's03') {
      if (echo03) { echo03.hidden = !text; echo03.textContent = text ? copy('s03.kb.echo', { text }) : ''; }
      clearTimers(); ui.say(st03, copy('s03.status.receiving'));
    }
    input.value = '';
    const path = p.textLine ? await p.constructor.textPath(text).catch(() => null) : null;   // no font, or none of its characters: the scribble
    const rows = path ? path.rows : 1, row = D.row + rows > (path ? 9 : 5) ? 0 : D.row;
    D.row = row + rows;
    const prog = { t: 0 }; let last = 0;
    const face = world.paintFace(), o = { row, mirror: face < 0 };
    const write = (a, b) => (path ? p.textLine(path, a, b, o) : p.bakedLine(a, b, o));
    D.everDrew = true;
    p.setEraser(false);
    tween(prog, {
      t: 1, duration: reduce ? 0.01 : 1.2 + text.length * 0.045, ease: 'none',
      onUpdate() { write(last, prog.t); last = prog.t; world.markDirty(); },
      onComplete() {
        write(last, 1); p.end(); p.setEraser(D.eraser); world.markDirty();
        const sr = zone === 's03' ? sr03 : sr14;
        if (sr) { sr.textContent = ''; setTimeout(() => { sr.textContent = copy('s03.kb.sr'); }, 50); }
        if (zone === 's03') thinkSequence();
      },
    });
  }
  const kb03 = $('#s03-kb'), kb14 = $('#s14-kb');
  kb03 && kb03.addEventListener('submit', (e) => { e.preventDefault(); typeLine(kb03, 's03'); });
  kb14 && kb14.addEventListener('submit', (e) => { e.preventDefault(); typeLine(kb14, 's14'); });

  // REGENERATE: crumple, roll out, a fresh sheet drops in. Same answer.
  const regen = $('#s03-regen');
  if (regen) regen.addEventListener('click', () => {
    const R = E.regen;
    if (R.busy || !world) return;
    R.busy = true; clearTimers();
    ui.say(st03, copy('s03.status.regen.1'));
    ui.consume(world.heroAnchor(), ['crumple']);
    const swap = () => { R.gen = (R.gen || 0) + 1; paint() && paint().clear(); D.row = 0; if (echo03) echo03.hidden = true; world.markDirty(); };
    if (reduce) {
      timeline({ onComplete() { R.busy = false; ui.say(st03, copy('s03.status.regen.2')); } })
        .to(R, { fade: 0, duration: 0.3, ease: 'power1.out' }).call(swap).to(R, { fade: 1, duration: 0.3, ease: 'power1.in' });
      return;
    }
    timeline({ onComplete() { R.busy = false; ui.say(st03, copy('s03.status.regen.2')); } })
      .to(R, { crumple: 0.9, duration: 0.6, ease: 'power2.in' })
      .to(R, { roll: 1, duration: 0.5, ease: 'power1.in' })
      .call(() => { R.hidden = 1; })
      .to({}, { duration: 0.12 })
      .call(() => { swap(); R.crumple = 0; R.roll = 0; R.drop = 0; R.hidden = 0; })
      .to(R, { drop: 1, duration: 0.9, ease: 'power2.out' });
  });

  /* ================================================================== s05: tear */
  const tear = $('#tear'), tearLine = $('#tear-line'), hold = $('#s05-hold'), sr05 = $('#s05-sr');
  const instr1 = tearLine && $('.tear__instr:not(.tear__instr--again)', tearLine), instr2 = tearLine && $('.tear__instr--again', tearLine);
  const r1 = $('#s05-r1'), r2 = $('#s05-r2'), refuse = $('#s05-refuse');
  const T = { holding: false, dragging: false, stage: 1, announced: 0, refused: false, line: null };
  E.tear.refuse = 0;
  // T32: the perforation stretch. The dotted line is an SVG path that bows toward the pointer: a soft bump under it,
  // strongest ~45 px off the line, none on it or far away; what is torn needs no line
  const perfSvg = FEATURES.confetti && tearLine ? $('.tear__svg', tearLine) : null;
  const perfDots = perfSvg && $('.tear__dots', perfSvg);
  const PS = { b: 0, u: 0, d: '', t: performance.now() };
  if (perfDots && tear) tear.classList.add('has-stretch');
  function perfStretch(L, torn) {
    if (!perfDots) return;
    const now = performance.now(), dt = Math.min(0.1, (now - PS.t) / 1000), P = E.pointer; PS.t = now;
    let bt = 0, ut = PS.u;
    if (P.on && !reduce) {
      const dx = P.x - L.x, dy = P.y - L.y, c = Math.cos(L.rot), s = Math.sin(L.rot), u = dx * c + dy * s, v = -dx * s + dy * c;
      if (u > -60 && u < L.len + 60 && Math.abs(v) < 180) { bt = v * 0.7 * Math.exp(-Math.abs(v) / 45); ut = clamp(u, 0, L.len); }
    }
    const k = 1 - Math.exp(-dt * 14);
    PS.u = Math.abs(PS.b) < 0.05 ? ut : PS.u + (ut - PS.u) * k;
    PS.b += (bt - PS.b) * k; if (Math.abs(PS.b) < 0.02 && bt === 0) PS.b = 0;
    const N = 40, w = Math.max(40, L.len * 0.18), x0 = L.len * torn; let d = '';
    for (let i = 0; i <= N; i++) { const x = x0 + ((L.len - x0) * i) / N; d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + (22 + PS.b * Math.exp(-(((x - PS.u) / w) ** 2))).toFixed(2); }
    if (d !== PS.d) { PS.d = d; perfDots.setAttribute('d', d); perfDots.setAttribute('stroke-dashoffset', x0.toFixed(1)); }      // the dots stay where they are
  }
  // T32: the wall's active size (world.js injects the drawing): its stroke draws on when the size changes
  const wallHost = FEATURES.confetti ? $('#s05-wall') : null; let wallSize = null;
  function setWallSize(sz) {
    if (!wallHost || sz === wallSize) return;
    const a = wallHost.querySelector('#wall-active'), l = wallHost.querySelector('#wall-active-label');
    if (!a) return;
    wallSize = sz;
    if (sz) { a.setAttribute('href', '#wall-' + sz); if (l) l.setAttribute('href', '#wall-label-' + sz); }
    wallHost.classList.remove('is-draw');
    if (sz) { void wallHost.getBoundingClientRect(); wallHost.classList.add('is-draw'); }
  }
  function tearStage() {
    const t = world ? world.ctx.tear : null;
    if (!t || !t.live) return 0;
    if (t.p1 < 1) return 1;
    if (t.s1 < 0.98) return 0;           // the halves are moving: no line
    if (t.p2 < 1) return 2;
    if (t.s2 < 0.98) return 0;
    return 3;
  }
  function advance(stage, amount) {
    if (stage === 1 && E.tear.p1 < 1) {
      E.tear.p1 = clamp(Math.max(E.tear.p1, amount));
      if (E.tear.p1 >= 1) tween(E.tear, { split1: 1, duration: reduce ? 0.3 : 0.85, ease: 'power2.inOut' });
    } else if (stage === 2 && E.tear.p2 < 1) {
      E.tear.p2 = clamp(Math.max(E.tear.p2, amount));
      if (E.tear.p2 >= 1) tween(E.tear, { split2: 1, duration: reduce ? 0.3 : 0.85, ease: 'power2.inOut' });
    } else if (stage === 3 && !T.refused) {
      T.refused = true; E.tear.refuse = 1;
      if (FEATURES.confetti && !reduce && world && sr05) sr05.textContent = copy('s05.g.confetti.sr');   // T32: with the puff
      tear && tear.classList.add(reduce ? 'is-grey' : 'is-refusing');
      setTimeout(() => tear && tear.classList.add('is-grey'), reduce ? 0 : 900);
    }
    world && world.markDirty();
    const v = Math.round(100 * (stage === 1 ? E.tear.p1 : E.tear.p2));
    const step = Math.floor(v / 25) * 25;
    if (stage < 3 && step > T.announced && step > 0) { T.announced = step; if (sr05) sr05.textContent = copy('s05.g.sr.progress', { n: step }); if (step >= 100) T.announced = 0; }
  }
  const stageValue = (stage) => (stage === 1 ? E.tear.p1 : stage === 2 ? E.tear.p2 : 0);
  if (tearLine) {
    tearLine.addEventListener('pointerdown', (e) => {
      const stage = tearStage(); if (!stage || !T.line) return;
      e.preventDefault(); T.dragging = true; tearLine.classList.add('is-dragging');
      try { tearLine.setPointerCapture(e.pointerId); } catch { /* */ }
      if (stage === 3) advance(3, 0);
    });
    tearLine.addEventListener('pointermove', (e) => {
      if (!T.dragging || !T.line) return;
      const stage = tearStage(); if (!stage || stage === 3) return;
      const L = T.line, dx = e.clientX - L.x, dy = e.clientY - L.y;
      const t = (dx * Math.cos(L.rot) + dy * Math.sin(L.rot)) / Math.max(1, L.len);
      if (t > stageValue(stage) && t < stageValue(stage) + 0.35) advance(stage, t);
    });
    const stop = () => { T.dragging = false; tearLine.classList.remove('is-dragging'); };
    tearLine.addEventListener('pointerup', stop); tearLine.addEventListener('pointercancel', stop);
  }
  if (hold) {
    const start = (e) => {
      if (e) e.preventDefault();
      const st = tearStage(); if (!st) return;
      if (st === 3) { advance(3, 0); return; }
      T.holding = true; T.holdStage = st; T.holdT0 = performance.now(); T.holdV0 = stageValue(st);   // wall-clock: 1.5 s per tear at any frame rate
      hold.classList.add('is-holding');
    };
    const stop = () => { T.holding = false; hold.classList.remove('is-holding'); };
    hold.addEventListener('pointerdown', start);
    hold.addEventListener('pointerup', stop); hold.addEventListener('pointerleave', stop); hold.addEventListener('pointercancel', stop);
    hold.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) start(e); });
    hold.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') stop(); });
    hold.addEventListener('click', (e) => e.preventDefault());
    hold.addEventListener('blur', stop);
  }

  /* ================================================================== s07: the magnifying glass */
  // it glides after the pointer (a finger drags it), inside a field that starts right of the heading; x, y: 0..1 across that field
  const loupe = $('#loupe'), bar = $('#loupe-bar'), fine07 = $('#s07-fine'), Lp = { tx: 0.45, ty: 0.5, y: 0.5, r: 0, x0: 0, x1: 1, y0: 0, y1: 1 };
  E.loupe.x = Lp.tx;
  function setLoupe(x, y = Lp.ty) {
    Lp.tx = clamp(x); Lp.ty = clamp(y);
    const mm = Math.round(Lp.tx * 210);
    if (bar) { bar.setAttribute('aria-valuenow', String(mm)); bar.setAttribute('aria-valuetext', copy('s07.loupe.valuetext', { n: mm })); }
    world && world.markDirty();
  }
  function frameLoupe(dt) {
    const on = loupe && s07 && s07.w > 0;
    if (on) {
      const W = innerWidth, H = innerHeight, small = W < 768, r = Lp.r = bar.offsetWidth / 2, k = reduce ? 1 : 1 - Math.exp(-9 * dt);
      Lp.x0 = small ? r + 12 : W * 0.37 + r; Lp.x1 = W - r - (small ? 12 : 90); Lp.y0 = (small ? H * 0.42 : 110) + r; Lp.y1 = H - r - 70;
      const dx = Lp.tx - E.loupe.x, dy = Lp.ty - Lp.y, moving = Math.abs(dx) + Math.abs(dy) > 5e-4;
      E.loupe.x += moving ? dx * k : dx; Lp.y += moving ? dy * k : dy;
      if (moving && world) world.markDirty();
      const p = s07.p, off = reduce ? 0 : 1 - seg(p, 1.1, 1.34) + seg(p, 1.84, 2.02);                // a hand brings it from the right, and takes it away again
      Lp.on = off < 1 && loupe.classList.contains('is-in');
      const x = Lp.x0 + E.loupe.x * (Lp.x1 - Lp.x0) + off * (W + r * 1.4 - Lp.x0 - E.loupe.x * (Lp.x1 - Lp.x0)), y = Lp.y0 + Lp.y * (Lp.y1 - Lp.y0) + off * r * 0.5;
      const fx = Lp.x0 + 0.95 * (Lp.x1 - Lp.x0), fy = Lp.y0 + 0.10 * (Lp.y1 - Lp.y0);               // where the fine print is: in reach of the lens, beside it where it comes to rest
      setVar(loupe, '--lx', x.toFixed(1)); setVar(loupe, '--ly', y.toFixed(1)); setVar(loupe, '--fx', fx.toFixed(1)); setVar(loupe, '--fy', fy.toFixed(1));
      if (fine07) { const k = 5; setVar(fine07, '--mx', ((x - fx) * k + fine07.offsetWidth / 2).toFixed(1)); setVar(fine07, '--my', ((y - fy) * k + fine07.offsetHeight / 2).toFixed(1)); }
      E.loupe.print = { x: fx, y: fy };
    }
    const had = E.loupe.box;
    E.loupe.box = on && Lp.on ? bar.getBoundingClientRect() : null;   // loupe.js draws the magnified paper here
    if (had && !E.loupe.box && world) world.markDirty();      // one more frame, without it
  }
  if (bar) {
    const at = (e) => setLoupe((e.clientX - Lp.x0) / Math.max(1, Lp.x1 - Lp.x0), (e.clientY - Lp.y0) / Math.max(1, Lp.y1 - Lp.y0));
    let drag = false;
    addEventListener('pointermove', (e) => { if (E.loupe.box && (drag || e.pointerType === 'mouse')) at(e); }, { passive: true });
    bar.addEventListener('pointerdown', (e) => { drag = true; try { bar.setPointerCapture(e.pointerId); } catch { /* */ } at(e); });
    for (const t of ['pointerup', 'pointercancel']) bar.addEventListener(t, () => { drag = false; });
    bar.addEventListener('keydown', (e) => {
      const step = (e.shiftKey ? 50 : 10) / 210;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { setLoupe(Lp.tx + step); e.preventDefault(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { setLoupe(Lp.tx - step); e.preventDefault(); }
      else if (e.key === 'Home') { setLoupe(0); e.preventDefault(); }
      else if (e.key === 'End') { setLoupe(1); e.preventDefault(); }
    });
  }

  /* ================================================================== s10: the Arena */
  const votes = $$('#s10-votes [data-vote]'), lb = $('#s10-lb'), crowdSr = $('#s10-crowd-sr');
  const res = { win: $('.s10__out[data-res="win"]'), tie: $('.s10__out[data-res="tie"]'), none: $('.s10__out[data-res="none"]') };
  const showRes = (k) => { for (const n in res) if (res[n]) res[n].hidden = n !== k; };
  const board = lb ? createSplitFlap(lb, { reduce: () => reduce }) : null;
  const showBoard = () => { if (!lb) return; const first = lb.hidden; lb.hidden = false; board && (first ? setTimeout(() => board.show(), 120) : board.show()); };
  for (const b of votes) for (const [ev, on] of [['pointerenter', 1], ['focus', 1], ['pointerleave', 0], ['blur', 0]]) b.addEventListener(ev, () => { E.arena.hot = on ? b.dataset.vote.toUpperCase() : null; world && world.markDirty(); });      // that corner's lamp comes up
  for (const b of votes) b.addEventListener('click', () => {
    const V = E.arena;
    if (V.busy) return;
    const v = b.dataset.vote;
    V.voted = v;
    V.votes = (V.votes || 0) + 1;                                  // T16: the crane audience applauds every vote
    if (crowdSr && world && !reduce) { clearTimeout(crowdSr.__t); crowdSr.__t = setTimeout(() => { crowdSr.textContent = ''; crowdSr.textContent = copy('s10.crowd.sr'); }, 1400); }
    for (const o of votes) o.setAttribute('aria-pressed', String(o === b));
    showRes(v === 'tie' ? 'tie' : 'win');
    showBoard();
    if (!world) return;                                            // the static page: results only
    if (v === 'tie') {
      V.busy = true; V.loser = null;
      if (reduce) { V.busy = false; return; }
      timeline({ onComplete() { V.busy = false; } }).to(V, { bow: 1, duration: 0.4, ease: 'power2.out' }).to(V, { bow: 0, duration: 0.4, ease: 'power2.inOut' });
      return;
    }
    V.busy = true; V.loser = v === 'a' ? 'B' : 'A'; V.winner = v === 'a' ? 'A' : 'B';
    ui.consume(world.sheetAnchor(V.loser, 0.9), ['crumple']);   // low beside the sheet: the leaderboard sits high on the right
    const genKey = V.loser === 'A' ? 'genA' : 'genB';
    const swap = () => { V[genKey] = (V[genKey] || 0) + 1; world.markDirty(); };
    if (reduce) {
      timeline({ onComplete() { V.busy = false; } }).to(V, { fade: 0, duration: 0.3 }).call(swap).to(V, { fade: 1, duration: 0.3 });
      return;
    }
    timeline({ onComplete() { V.busy = false; } })
      .to(V, { crumple: 0.9, duration: 0.6, ease: 'power2.in' })
      .to(V, { roll: 1, duration: 0.5, ease: 'power1.in' })
      .call(() => { V.hidden = 1; })
      .to({}, { duration: 0.1 })
      .call(() => { swap(); V.crumple = 0; V.roll = 0; V.drop = 0; V.hidden = 0; })
      .to(V, { drop: 1, duration: 0.8, ease: 'power2.out' });
  });

  /* ================================================================== s12: the lineup (Model) */
  const sr12 = $('#s12-sr'), copies12 = $('#s12-copies'), pages12 = $('#s12-pages');
  const MODELS = { base: { n: 1, name: 'AVIVA', ground: 'lemon' }, pro: { n: 80, name: 'AVIVA Notebook Pro', ground: 'coral' }, max: { n: 500, name: 'AVIVA Ream Pro Max', ground: 'sky' } };
  const radios12 = $$('#s12-model input[type="radio"]'), s12 = S.byKey('s12');
  /** show a model everywhere (dialog, tier text, table, the 3D stack via E.size.model); announce only a visitor's choice */
  function showModel(value, announce) {
    const m = MODELS[value]; if (!m || value === E.size.model) return;
    E.size.model = value;
    if (s12) { s12.ground0 = m.ground; s12.el.dataset.ground = m.ground; }      // each model has its own studio paper (grounds.js, wall.js)
    for (const r of radios12) r.checked = r.value === value;
    for (const t of $$('#s12-tier [data-tier]')) t.hidden = t.dataset.tier !== value;
    for (const th of $$('#s12-cmp thead th[data-tier]')) th.classList.toggle('is-sel', th.dataset.tier === value);
    if (copies12) copies12.textContent = String(m.n);
    if (pages12) pages12.textContent = `${m.n} of ${m.n} (blank)`;
    if (announce && sr12) sr12.textContent = m.n === 1 ? copy('s12.sr.change.one') : copy('s12.sr.change', { model: m.name, n: m.n });
    world && world.markDirty();
  }
  for (const r of radios12) r.addEventListener('change', () => { if (r.checked) { E.size.user = true; showModel(r.value, true); } });
  // the passive preview: until the visitor picks one, the scroll goes along the line-up; once they click, it never overrides their choice
  E.size.preview = () => {
    if (E.size.user || !s12 || s12.w < 0.5) return;
    const p = s12.p;
    if (p < 2.3) showModel(p < 0.6 ? 'base' : p < 1.5 ? 'pro' : 'max', false);
  };

  // PRINT: a blank sheet feeds out of the dialog, then the browser's own print dialog opens with one blank A4 page (print.css)
  const print12 = $('#s12-print'), sheet12 = $('#s12-sheet'), tip12 = $('#s12-print-tip');
  if (print12) print12.addEventListener('click', () => {
    if (print12.busy) return;
    print12.busy = true; E.size.user = true;             // the preview must not change the model meanwhile
    sheet12.classList.remove('is-out'); void sheet12.offsetWidth; sheet12.classList.add('is-out');   // from the start again
    setTimeout(() => {
      window.print();                                    // blocks until the visitor prints or cancels
      const n = MODELS[E.size.model].n;
      tip12.textContent = sr12.textContent = n === 1 ? copy('s12.dlg.printed.one') : copy('s12.dlg.printed', { n });
      tip12.classList.add('is-in'); print12.busy = false;
    }, reduce ? 50 : 1300);
  });

  /* s03 coda (T10): the DARK MODE switch. Scroll turns it on at 5.4 vh; the visitor can flip it either way; it goes off
     as the coda ends (6.6 vh). The blacklight crossfades over 0.6 s (world: system.setUV) */
  const dm = $('#s03-dm'), dmV = $('#s03-dm-v'), dmSr = $('#s03-dm-sr');
  let dmTween = null, dmPage = false;
  function setDark(on, announce = true) {
    if (on === E.uv.on) return;
    E.uv.on = on;
    if (dm) dm.setAttribute('aria-checked', String(on));
    if (dmV) dmV.textContent = copy(on ? 's03.dm.on' : 's03.dm.off') || (on ? 'ON' : 'OFF');
    if (announce && dmSr) dmSr.textContent = copy(on ? 's03.dm.sr' : 's03.dm.sr.off');
    if (dmTween) dmTween.kill();
    // on-demand rendering: mark every step dirty, so the last value (k = 0: the tube off) is drawn too
    const redraw = () => { if (world) world.markDirty(); };
    dmTween = tween(E.uv, { k: on ? 1 : 0, duration: reduce ? 0.2 : 0.6, ease: 'power2.inOut', onUpdate: redraw, onComplete: redraw });
    world && world.markDirty();
  }
  if (dm) dm.addEventListener('click', () => { E.uv.user = !E.uv.on; setDark(E.uv.user); });
  E.uvFrame = () => {                                    // called each frame (frame() below)
    const inCoda = s03 && s03.w > 0.5 && s03.p >= 5.4, page = !!S.turn && S.turn.a === 's03';      // then the page with it is turned: what lies under it is not in this light, and when it comes back it still is
    if (!inCoda) E.uv.user = null;
    setDark(inCoda ? (E.uv.user ?? true) : false, inCoda && !dmPage);
    if (page !== dmPage && (page || inCoda)) { if (dmTween) dmTween.kill(); E.uv.k = page ? 0 : 1; }
    dmPage = page;
  };
  magnetize(document);                                    // [data-magnetic]: the s10 votes, the s12 options
  // the mouse anywhere (the hero letters lean toward it, T6)
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const P = E.pointer; P.x = e.clientX; P.y = e.clientY; P.nx = (e.clientX / innerWidth) * 2 - 1; P.ny = (e.clientY / innerHeight) * 2 - 1; P.on = true; }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { E.pointer.on = false; });

  /* ================================================================== s06b: the crease pattern (T30) */
  // T29's notation, registered over the sheet each frame (its projected corners); each fold's line draws with the scroll
  // as the relief creases it; the fold being previewed turns blueprint. The numbers are buttons: hover or keyboard focus
  // previews; Enter previews and lets go 0.6 s after its release
  const sheet6b = world ? $('#s06b-sheet') : null, svg6b = sheet6b && $('#s06b-svg', sheet6b);
  const C6b = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }], N6b = { key: '', draw: [], cur: -1, folds: [], nums: [] };
  if (sheet6b && svg6b) {
    fetch('assets/illustrations/fold-notation.svg').then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))).then((t) => {
      svg6b.innerHTML = t;
      for (let n = 1; n <= 7; n++) { N6b.folds[n] = svg6b.querySelector('#fold-' + n); N6b.nums[n] = svg6b.querySelector('#fold-num-' + n); }
      sheet6b.classList.add('is-live');
    }).catch(() => { /* no notation: the relief alone */ });
    let rel = 0;
    for (const b of sheet6b.querySelectorAll('.s06b__num')) {
      const n = +b.dataset.fold, go = (v) => world.reliefBtn && world.reliefBtn(v);
      b.addEventListener('pointerenter', () => go(n));
      b.addEventListener('pointerleave', () => { if (!b.matches(':focus-visible')) go(0); });
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) go(n); });
      b.addEventListener('blur', () => { clearTimeout(rel); go(0); });
      b.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); clearTimeout(rel); go(n); } });
      b.addEventListener('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') { clearTimeout(rel); rel = setTimeout(() => go(0), 600); } });
    }
  }
  function frame6b() {
    if (!sheet6b || !sheet6b.classList.contains('is-live')) return;
    const s = scroll.byKey && scroll.byKey('s06b');
    const on = !!s && s.w > 0.02 && world.heroCorners(C6b, false);
    let key = 'off';
    if (on) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const q of C6b) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
      const p = s.p, o = clamp((p - 0.05) / 0.12) * (1 - 0.8 * clamp((p - 1.1) / 0.4)) * clamp(s.w * 2);   // drawn, then 20 %
      key = [x0, y0, x1 - x0, y1 - y0].map((v) => v.toFixed(1)).join() + '|' + o.toFixed(3);
      if (key !== N6b.key) {
        setVar(sheet6b, '--sx', x0.toFixed(1) + 'px'); setVar(sheet6b, '--sy', y0.toFixed(1) + 'px');
        setVar(sheet6b, '--sw', (x1 - x0).toFixed(1) + 'px'); setVar(sheet6b, '--sh', (y1 - y0).toFixed(1) + 'px'); setVar(sheet6b, '--o', o.toFixed(3));
      }
      for (let n = 1; n <= 7; n++) {
        const d = reduce ? 1 : clamp((p - 0.1 - (n - 1) * 0.14) / 0.14), el = N6b.folds[n];
        if (el && d !== N6b.draw[n]) { N6b.draw[n] = d; el.style.setProperty('--draw', d.toFixed(3)); }
      }
    } else if (N6b.key !== 'off') setVar(sheet6b, '--o', 0);
    N6b.key = key;
    const cur = on && world.reliefCur ? world.reliefCur() : 0;
    if (cur !== N6b.cur) {
      for (let n = 1; n <= 7; n++) { const a = n === cur; if (N6b.folds[n]) N6b.folds[n].classList.toggle('is-active', a); if (N6b.nums[n]) N6b.nums[n].classList.toggle('is-active', a); }
      N6b.cur = cur;
    }
  }

  /* ================================================================== s13: the .obj, as it is in the file: a wireframe that turns by itself until someone drags it (or uses the arrow keys) */
  const objSlot = $('#s13-model'), obj = { yaw: -0.55, pitch: 0.42, toYaw: -0.55, toPitch: 0.42, auto: true, V: null, lines: [], dots: [] };
  const s13 = S.byKey('s13');
  function drawObj() {
    const cy = Math.cos(obj.yaw), sy = Math.sin(obj.yaw), cp = Math.cos(obj.pitch), sp = Math.sin(obj.pitch);
    const P = obj.V.map(([x, y, z]) => { const X = x * cy + z * sy, Z = z * cy - x * sy, Y = y * cp - Z * sp, k = 100 / (3.4 - (y * sp + Z * cp)); return [X * k, -Y * k]; });
    obj.lines.forEach(([el, a, b]) => { el.setAttribute('x1', P[a][0]); el.setAttribute('y1', P[a][1]); el.setAttribute('x2', P[b][0]); el.setAttribute('y2', P[b][1]); });
    obj.dots.forEach((el, i) => { el.setAttribute('cx', P[i][0]); el.setAttribute('cy', P[i][1]); });
  }
  if (objSlot) {
    fetch(new URL('../research/aviva-a4.obj', import.meta.url)).then((r) => r.text()).then((text) => {
      const v = [], seen = new Set(), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), add = (n) => svg.appendChild(document.createElementNS(svg.namespaceURI, n)); svg.setAttribute('viewBox', '-50 -50 100 100'); svg.setAttribute('aria-hidden', 'true');
      for (const l of text.split('\n')) {
        const q = l.trim().split(/\s+/); if (q[0] === 'v') v.push(q.slice(1, 4).map(Number));
        else if (q[0] === 'f') q.slice(1).map((c) => parseInt(c, 10) - 1).forEach((a, i, f) => { const b = f[(i + 1) % f.length], key = Math.min(a, b) + ':' + Math.max(a, b); if (!seen.has(key)) { seen.add(key); obj.lines.push([add('line'), a, b]); } });
      }
      const lo = [0, 1, 2].map((i) => Math.min(...v.map((q) => q[i]))), hi = [0, 1, 2].map((i) => Math.max(...v.map((q) => q[i]))), k = 2 / Math.max(...hi.map((h, i) => h - lo[i]));
      obj.V = v.map((q) => q.map((c, i) => (c - (lo[i] + hi[i]) / 2) * k)); obj.dots = v.map(() => { const c = add('circle'); c.setAttribute('r', 1.5); return c; }); objSlot.replaceChildren(svg); drawObj();
    }).catch(() => {});
    let od = null; const turn = (dx, dy) => { obj.auto = false; obj.toYaw += dx * 0.01; obj.toPitch = clamp(obj.toPitch + dy * 0.01, -1.3, 1.3); };
    objSlot.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      od = { x: e.clientX, y: e.clientY }; objSlot.classList.add('is-drag');
      try { objSlot.setPointerCapture(e.pointerId); } catch { /* */ }
      e.preventDefault();
    });
    objSlot.addEventListener('pointermove', (e) => { if (!od) return; turn(e.clientX - od.x, e.clientY - od.y); od.x = e.clientX; od.y = e.clientY; });
    const odEnd = () => { od = null; objSlot.classList.remove('is-drag'); };
    objSlot.addEventListener('pointerup', odEnd); objSlot.addEventListener('pointercancel', odEnd); objSlot.addEventListener('lostpointercapture', odEnd);
    objSlot.addEventListener('keydown', (e) => {
      const k = { ArrowLeft: [-30, 0], ArrowRight: [30, 0], ArrowUp: [0, -30], ArrowDown: [0, 30] }[e.key];
      if (k) { turn(...k); e.preventDefault(); }
    });
  }
  /** once a frame, while its page is on screen */
  function frameObj(dt) {
    if (!obj.V || !s13 || s13.raw < -1.1 || s13.raw > 1) return;
    if (obj.auto && !reduce) obj.toYaw += dt * 0.25;
    const k = 1 - Math.exp(-dt * 8), dy = obj.toYaw - obj.yaw, dp = obj.toPitch - obj.pitch; if (Math.abs(dy) + Math.abs(dp) < 1e-4) return;
    obj.yaw += dy * k; obj.pitch += dp * k; drawObj();
  }

  /* s13b: a click in the room throws a crumpled sheet at what it points to; from the keyboard, at the bin */
  const room13b = $('#s13b-session'), bin13b = $('#s13b-throw');
  if (room13b) room13b.addEventListener('click', (e) => {
    const C = world && world.ctx && world.ctx.clean; if (!C || !C.live || E.session.debris.length > C.i + 3) return;
    ui.consume(null, ['crumple'], bin13b && bin13b.contains(e.target) ? 'bin' : [(e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1]);
  });

  /* ================================================================== s13: copy BibTeX */
  const copyBtn = $('#s13-copy'), bib = $('#s13-bib');
  if (copyBtn && bib) copyBtn.addEventListener('click', async () => {
    const text = bib.textContent;
    let ok = false;
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; } } catch { /* fall back */ }
    if (!ok) {
      try { const r = document.createRange(); r.selectNodeContents(bib); const s = getSelection(); s.removeAllRanges(); s.addRange(r); ok = document.execCommand('copy'); s.removeAllRanges(); } catch { ok = false; }
    }
    const lab = $('.btn__txt', copyBtn);
    if (lab) {
      if (!copyBtn.__label) copyBtn.__label = lab.textContent;
      lab.textContent = copyBtn.dataset.labelDone || copy('s13.bib.copied');
      clearTimeout(copyBtn.__t); copyBtn.__t = setTimeout(() => { lab.textContent = copyBtn.__label; }, 2000);
    }
  });

  /* ================================================================== s14: release it */
  const relBtn = $('#s14-release-btn'), credit = $('#s14-credit'), tools14 = $('.s14__tools'), ga14 = $('#s14-ga'), head14 = $('.s14__head');
  function released() {
    if (E.release.done) return;
    E.release.done = true; E.release.plane = 7; E.release.fly = 1; E.release.fade = 0;
    credit && credit.classList.add('is-on');
    tools14 && tools14.classList.add('is-gone');
    ui.say(st14, copy('s14.released'));
    if (sr14) sr14.textContent = copy('s14.released');
  }
  if (relBtn) relBtn.addEventListener('click', () => {
    const R = E.release;
    if (R.started) return;
    R.started = true;
    tools14 && tools14.classList.add('is-gone');
    if (D.toggle) setToggle(null, false);
    if (!world) { released(); return; }
    if (reduce) {
      timeline({ onComplete: released }).call(() => world.veil()).to(R, { plane: 3.5, duration: 0.01 }).to({}, { duration: 0.3 })
        .call(() => world.veil()).to(R, { plane: 7, duration: 0.01 }).to({}, { duration: 0.3 }).to(R, { fade: 0, duration: 0.5 });
      return;
    }
    timeline({ onComplete: released })
      .to(R, { plane: 7, duration: 2.2, ease: 'power1.inOut' })
      .to(R, { fly: 1, duration: 6, ease: (x) => x ** 1.25 });
  });

  /* ================================================================== per frame */
  let prevS03 = 0;
  function frame(dt) {
    if (E.uvFrame) E.uvFrame();
    if (E.size.preview) E.size.preview();
    // s04 hover: damped lean
    E.hover.x = damp(E.hover.x, E.hover.tx || 0, 5, dt); E.hover.y = damp(E.hover.y, E.hover.ty || 0, 5, dt);
    frameObj(dt);
    if (!world) return;
    // drawing zones, hints
    const z = zoneNow();
    if (!z && D.over) { D.over = false; setPencil(false); }
    if (hintS03) hintS03.classList.toggle('is-on', z === 's03' && (fine ? D.over : true) && !(paint() && paint().hasInk));
    if (hintS14) hintS14.classList.toggle('is-on', z === 's14' && (fine ? D.over : true));
    // s03 status: ready on entering, none on leaving without a prompt
    if (s03) {
      const p = s03.w > 0.5 ? s03.p : (s03.raw < 0 ? 0 : 6);
      if (p >= 0.6 && prevS03 < 0.6 && !(paint() && paint().hasInk)) ui.say(st03, copy('s03.status.ready'));
      if (p > 5 && prevS03 <= 5 && !D.everDrew) ui.say(st03, copy('s03.status.none'));
      prevS03 = p;
    }
    frame6b();                                                      // T30
    // s05: the hold, the perforation, the results
    if (s05) {
      const t = world.ctx.tear, stage = tearStage();
      if (T.holding && stage && stage < 3) {
        if (stage !== T.holdStage) { T.holdStage = stage; T.holdT0 = performance.now(); T.holdV0 = stageValue(stage); }
        advance(stage, T.holdV0 + (performance.now() - T.holdT0) / 1500);
      }
      const showLine = stage > 0 && s05.p >= 1.75 && s05.p < 4.4;
      if (tear) tear.classList.toggle('is-off', !showLine);
      if (showLine && tearLine) {
        T.line = world.tearLine(stage);
        if (T.line) {
          setVar(tearLine, '--x', T.line.x.toFixed(1)); setVar(tearLine, '--y', T.line.y.toFixed(1));
          setVar(tearLine, '--len', T.line.len.toFixed(1)); setVar(tearLine, '--rot', T.line.rot.toFixed(4));
          const torn = stage === 1 ? t.p1 : stage === 2 ? t.p2 : 0; setVar(tearLine, '--torn', torn.toFixed(3)); perfStretch(T.line, torn);
        }
        const begun = (stage === 1 ? t.p1 : t.p2) > 0.02;                // the paper itself shows the way now
        setHidden(instr1, stage !== 1 || begun);
        setHidden(instr2, stage !== 2 || begun);
      }
      setVar(hold, '--hold', (stage === 1 ? t.p1 : stage === 2 ? t.p2 : stage === 3 ? 1 : 0).toFixed(3));
      const inBeat = s05.w > 0.5 && s05.p >= 1.6 && s05.p < 4.4;
      setHidden(r1, !(inBeat && t.s1 > 0.9 && t.s2 <= 0.9));
      // T32: a passive visitor sees the third line refuse too (and the confetti); the wall's active size follows the sheet:
      // A4, A5 while folded and after the first tear, A6 after the second, A4 again when the fresh sheet arrives
      if (FEATURES.confetti && stage === 3 && !T.refused && s05.w > 0.5 && s05.p >= 4.05 && s05.p < 4.4) advance(3, 0);
      // scrolled back: the confetti returns to its quarters, and further up the sheet is whole and can be torn again
      if (s05.w > 0.5 && T.refused && stage !== 3 && s05.p < 4.4) { T.refused = false; E.tear.refuse = 0; if (tear) tear.classList.remove('is-refusing', 'is-grey'); }
      if (s05.w > 0.5 && s05.p < 1.5 && E.tear.p1) Object.assign(E.tear, { p1: 0, p2: 0, split1: 0, split2: 0 });
      setWallSize(!(s05.w > 0.5) ? '' : s05.p >= 4.4 ? 'a4' : t.s2 > 0.9 ? 'a6' : (t.s1 > 0.9 || (s05.p > 0.85 && s05.p < 1.4)) ? 'a5' : 'a4');
      setHidden(r2, !(inBeat && t.s2 > 0.9 && !T.refused));
      setHidden(refuse, !(inBeat && T.refused));
      if (s05.p >= (reduce ? 4.4 : 5) && s05.w > 0.5 && (t.p1 > 0 || E.tear.p1 > 0 || !reduce) && !E.tear.counted) {
        E.tear.counted = true;
        ui.consume(world.heroAnchor(), T.refused && FEATURES.confetti && !reduce ? ['scraps'] : t.s2 > 0.9 ? ['quarter', 'quarter', 'quarter', 'quarter'] : ['quarter', 'quarter']);   // T37: its pieces
      }
    }
    frameLoupe(dt);
    // s10: no vote is also a preference
    if (s10 && s10.w > 0.5 && s10.p > 1.4 && !E.arena.voted && res.none && res.none.hidden) { showRes('none'); showBoard(); }
    // s14: the release (button or scroll), the variants
    if (s14 && s14.w > 0) {
      const r = world.ctx.rel;
      if (head14 && !reduce) head14.classList.toggle('is-gone', r.fly > 0.02);                 // the sky is the plane's
      if (!E.release.done && ((reduce && r.fade < 0.05) || (!reduce && r.fly > 0.95))) { E.release.started = true; released(); }
      // T38: "Now generally available." under the status as the flock crosses (reduced motion: no flock, the line alone)
      const Fk = world.ctx.flock;
      if (E.release.done && ga14 && ga14.hidden && (reduce || (Fk && Fk.launched))) {
        setHidden(ga14, false);
        if (!reduce && sr14) setTimeout(() => { sr14.textContent = copy('s14.flock.sr'); }, 1600);
      }
      const drawn = !!(paint() && paint().hasInk);
      if (drawn !== D.drawnVariant) {
        D.drawnVariant = drawn;
        for (const el of $$('#s14-release [data-variant]')) setHidden(el, el.dataset.variant !== (drawn ? 'drawn' : 'empty'));
      }
    }
  }

  return { frame, get drawing() { return D.stroking; }, setLoupe, setReduced(on) { reduce = on; } };
}
