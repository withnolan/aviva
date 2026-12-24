// ui.js: the DOM layer that follows the scroll: timed reveals ([data-at]/[data-until] inside pinned stages,
// [data-reveal] in flowing sections), the signature "Impression" headline reveal (lines split by measurement), the
// nav's active section, the mm ruler, the scroll hint, the ream counter, status lines, the section-driven DOM
// (drying-line captions, the claims track, the s12 table, the s06/s09 cues, the s14 variants) and the dimension
// overlay registered to the projected sheet. Works with or without WebGL (world may be null).
import { CREDIT, NAV_GROUP, REAM_SIZE, FEATURES } from './config.js';
import { copy } from './copy.js';
import { E } from './events.js';
import { clamp, seg, smoothstep, ease } from './util.js';
import { createS07Ink } from './s07-ink.js';
import { createClaims } from './claims.js';
import { createDeckle } from './deckle.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
/** write a custom property only when its value changes (an unchanged write still invalidates style) */
export function setVar(el, name, value) {
  if (!el) return;
  const c = el.__vars || (el.__vars = {});
  if (c[name] === value) return;
  c[name] = value; el.style.setProperty(name, value);
}

/* ------------------------------------------------------------------ credit (decision #21: one place) */
export function applyCredit() {
  for (const el of $$('[data-credit="name"]')) el.textContent = CREDIT.name;
  for (const el of $$('[data-credit="gh"]')) {
    el.href = CREDIT.profile;
    el.setAttribute('aria-label', `${CREDIT.name} on GitHub (opens in a new tab)`);
  }
  for (const el of $$('[data-credit="gh-label"]')) el.textContent = CREDIT.profile.replace(/^https?:\/\//, '').toUpperCase();
  for (const el of $$('[data-credit="repo"]')) el.href = CREDIT.repo;
}

/* ------------------------------------------------------------------ the Impression reveal: measured lines */
// Batched for the whole page: (1) every heading gets its words wrapped, (2) one layout reads every word's line,
// (3) every heading is rebuilt as one block span per line. One forced layout instead of one per word.
function wrapWords(el) {
  if (!el.__orig) el.__orig = el.innerHTML;
  el.innerHTML = el.__orig;
  const words = [];
  const walk = (node) => {
    for (const ch of [...node.childNodes]) {
      if (ch.nodeType === 3) {
        const frag = document.createDocumentFragment();
        for (const part of ch.textContent.split(/([^\S\u00a0]+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); continue; }
          const w = document.createElement('span'); w.className = 'press__w'; w.textContent = part;
          frag.appendChild(w); words.push(w);
        }
        ch.replaceWith(frag);
      } else if (ch.nodeType === 1 && ch.tagName !== 'BR') walk(ch);
    }
  };
  walk(el);
  return words;
}
export function splitAll(els) {
  const jobs = [];
  for (const el of els) { try { jobs.push({ el, words: wrapWords(el) }); } catch { /* keep the original */ } }
  for (const j of jobs) j.tops = j.words.map((w) => w.offsetTop);          // one layout for all of them
  for (const j of jobs) {
    if (!j.words.length) continue;
    const lines = []; let top = null, line = null;
    j.words.forEach((w, i) => { const t = j.tops[i]; if (top === null || Math.abs(t - top) > 2) { line = []; lines.push(line); top = t; } line.push(w.textContent); });
    j.el.innerHTML = lines.map((l, i) => `<span class="press__line" style="--i:${i}">${l.join(' ')}</span>`).join('');
  }
}

export function createUI({ scroll, grounds, world = null, reduce = false }) {
  const root = document.documentElement;
  const S = scroll;

  /* ---------------------------------------------------------------- timed reveals */
  const timed = [];
  for (const s of S.secs) {
    for (const el of $$('[data-at]', s.el)) {
      timed.push({ el, s, at: parseFloat(el.dataset.at) || 0, until: el.dataset.until ? parseFloat(el.dataset.until) : Infinity, on: null });
    }
  }
  const splits = $$('[data-split]');
  let splitW = -1;
  /** re-measure the headline lines: when the width changes, or forced (the web font arrived) */
  function resplit(force = false) {
    if (!force && innerWidth === splitW) return;
    splitW = innerWidth;
    splitAll(splits);
    for (const t of timed) if (t.on) press(t.el, true);
  }
  const press = (el, on) => {
    const targets = el.matches('[data-split]') ? [el] : $$('[data-split]', el);
    for (const t of targets) {
      if (on) { t.classList.remove('is-pressed'); void t.offsetWidth; t.classList.add('is-pressed'); } else t.classList.remove('is-pressed');
    }
    // marks (the pencil underline, a highlighter) draw on once their block has arrived
    for (const m of $$('.u-pencil, .hl', el)) m.classList.toggle('is-drawn', on);
  };
  // flowing sections: reveal on entering the viewport
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    for (const e of entries) {
      const on = e.isIntersecting;
      if (on === e.target.__on) continue;
      e.target.__on = on;
      e.target.classList.toggle('is-in', on);
      press(e.target, on);
    }
  }, { rootMargin: '-6% 0px -8% 0px', threshold: 0.01 }) : null;
  for (const el of $$('[data-reveal]')) io ? io.observe(el) : el.classList.add('is-in');

  /* ---------------------------------------------------------------- nav */
  const navEl = $('.nav'), navLinks = $$('.nav__links a[data-nav]');
  let navGroup = -1;
  function setNav(g) {
    if (g === navGroup) return;
    navGroup = g;
    navLinks.forEach((a, i) => { if (i === g) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
  }
  function jump(target) {
    if (!target) return;
    const s = S.secs.find((x) => x.el === target);
    S.scrollTo(s && s.pin && s.top > 0 ? S.yOf(s, 0.4) : target);      // a pinned section opens on its hand-over: land where its heading is in
    const focusAfter = () => {
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      try { target.focus({ preventScroll: true }); } catch { /* old browsers */ }
    };
    setTimeout(focusAfter, reduce ? 0 : 900);
  }
  for (const a of [...navLinks, $('.nav__logo'), $('.foot__top')].filter(Boolean)) {
    a.addEventListener('click', (e) => {
      const id = (a.getAttribute('href') || '').slice(1);
      const el = id === 'top' ? document.getElementById('content') : document.getElementById(id);
      if (!el) return;
      e.preventDefault();
      if (id === 'top') { S.scrollTo(0); setTimeout(() => { try { el.focus({ preventScroll: true }); } catch { /* */ } }, reduce ? 0 : 900); } else jump(el);
    });
  }

  /* ---------------------------------------------------------------- focus: never leave a hidden control focused */
  document.addEventListener('focusin', (e) => {
    const t = e.target.closest && e.target.closest('[data-at]');
    if (!t || t.classList.contains('is-in')) return;
    const secEl = t.closest('[data-sec]');
    const s = secEl && S.secs.find((x) => x.el === secEl);
    if (!s) return;
    const at = parseFloat(t.dataset.at) || 0, until = t.dataset.until ? parseFloat(t.dataset.until) : s.len;
    const p = Math.min(at + 0.15, (at + Math.min(until, s.len)) / 2);
    S.scrollTo(S.yOf(s, p), { immediate: true });
  });

  /* ---------------------------------------------------------------- ruler */
  const ruler = $('#ruler'), marker = $('#ruler-marker'), readout = $('#ruler-readout');
  const rlabs = [];
  if (ruler) {
    const ticks = $('.ruler__track', ruler);
    for (const n of [50, 100, 150, 200, 250]) {
      const l = document.createElement('span'); l.className = 'ruler__lab'; l.textContent = String(n);
      l.style.top = (n / 297 * 100) + '%'; ticks.appendChild(l); rlabs.push([l, n]);
    }
  }
  let rulerH = 0, reachedEnd = false, rulerText = '';
  function setReadout(t) { if (t !== rulerText && readout) { rulerText = t; readout.textContent = t; } }

  /* ---------------------------------------------------------------- hint */
  const hint = $('#hint');
  let hintState = '';
  function setHint(st) { if (st === hintState || !hint) return; hintState = st; hint.classList.toggle('is-off', st === 'off'); hint.classList.toggle('is-dim', st === 'dim'); }

  /* ---------------------------------------------------------------- ream counter */
  const ream = $('#ream-status'), footReam = $('#s15-ream');
  let destroyed = 0, reamTimer = 0;
  /** a sheet used up (crumpled, torn, regenerated); kinds: its debris for the s13b bin (T37) */
  function consume(at, kinds = ['crumple']) {
    destroyed++;
    for (const kind of kinds) E.session.debris.push({ kind, sheet: destroyed });
    const n = Math.max(0, REAM_SIZE - destroyed);
    if (ream) {
      ream.textContent = copy('ream.status', { n });
      const x = at && isFinite(at.x) ? at.x : innerWidth * 0.62, y = at && isFinite(at.y) ? at.y : innerHeight * 0.5;
      ream.style.setProperty('--rx', Math.round(Math.min(innerWidth - 220, Math.max(12, x))) + 'px');
      ream.style.setProperty('--ry', Math.round(Math.min(innerHeight - 60, Math.max(70, y))) + 'px');
      ream.classList.add('is-on');
      clearTimeout(reamTimer); reamTimer = setTimeout(() => ream.classList.remove('is-on'), 3000);
    }
    updateFoot();
  }
  function updateFoot() { if (footReam) footReam.textContent = copy('s15.ream', { n: destroyed + 1 }); }
  updateFoot();

  /* ---------------------------------------------------------------- status lines */
  function say(el, text, { mark = false } = {}) {
    if (!el || el.__text === text) return;
    el.__text = text;
    el.classList.add('is-swap');
    clearTimeout(el.__swap);
    el.__swap = setTimeout(() => {
      el.textContent = '';
      if (text) {
        if (mark) {
          const m = document.createElement('mark'); m.className = 'hl'; m.textContent = text; el.appendChild(m);
          requestAnimationFrame(() => requestAnimationFrame(() => m.classList.add('is-drawn')));
        } else el.textContent = text;
      }
      el.classList.remove('is-swap');
    }, 160);
  }

  /* ---------------------------------------------------------------- geometry measured on refresh */
  const outputs = $$('#outputs .output');
  const claims = $('#claims'), plate = $('.s11__plate');
  const claimsCtl = createClaims({ scroll: S, reduce: () => reduce });     // T23: the darkroom develop, 2.5D, captions, focus
  createDeckle(document.getElementById('s15-footer'), { reduce });   // T39: the page ends on a paper edge
  const s12col = $('#s12-col'), s12cmp = $('#s12-cmp'), pdims = [...document.querySelectorAll('#s12-dims .pdim')], riffleHint = $('#s12-riffle');
  const cues = $$('#changelog [data-cue]').map((el) => ({ el, cue: el.dataset.cue, y: 0 }));
  // T27/T28: the entries' centres (the one at the viewport's centre is the one at the print head), the head's label, the
  // lamp hint; with the printer live, the strip carries the list (the DOM list stays for screen readers)
  const entries06 = $$('#changelog .log__e'), entryY = entries06.map(() => 0), sec06 = $('#s06-release-notes');
  const head06 = $('#s06-print'), headV06 = $('#s06-print-v'), headN06 = $('#s06-print-n'), lamp06 = $('#s06-lamp');
  E.print = { f: 0 };
  const dogCue = $('.review[data-cue="dogear"]');
  const issue = $('#s06-issue');
  let claimsMax = 0, dogY = 0;
  const head10 = $('.s10__head');
  /* s02 (T8): the micrometer's reading beside its LCD, and the stack's label on its leader */
  const benchRead = $('#bench-read'), benchStack = $('#bench-stack'), BO = {}, s02sec = S.byKey('s02');
  function benchOv() {
    if (!benchRead || !world || !world.benchOverlay) return;
    const ok = world.benchOverlay(BO), p = s02sec ? s02sec.p : 0, w = s02sec ? s02sec.w : 0;
    const onR = false, onS = ok && w > 0.5 && BO.stackOn;
    if (onR) { setVar(benchRead, '--x', (BO.rx + 30).toFixed(1)); setVar(benchRead, '--y', BO.ry.toFixed(1)); if (benchRead.__t !== BO.text) { benchRead.__t = BO.text; benchRead.textContent = BO.text; } }
    if (onS) { setVar(benchStack, '--x', BO.sx.toFixed(1)); setVar(benchStack, '--y', (BO.sy - 70).toFixed(1)); }
    if (onR !== benchRead.__on) { benchRead.__on = onR; benchRead.classList.toggle('is-in', onR); }
    if (onS !== benchStack.__on) { benchStack.__on = onS; benchStack.classList.toggle('is-in', onS); }
  }
  function measure() {
    rulerH = ruler ? ruler.clientHeight : 0;
    claimsMax = claims ? claimsCtl.measure() || Math.max(0, claims.scrollWidth - innerWidth) : 0;   // T23: last print centred
    const sy = window.scrollY;
    for (const c of cues) { const r = c.el.getBoundingClientRect(); c.y = r.top + sy + r.height / 2; }
    entries06.forEach((el, i) => { const r = el.getBoundingClientRect(); entryY[i] = r.top + sy + r.height / 2; });
    if (dogCue) { const r = dogCue.getBoundingClientRect(); dogY = r.top + sy + r.height / 2; }
    // the Arena's sheets stay below its header (choreo s10): the header's bottom edge, in % of its stage's height
    // s13 (T36): the printout band's centre and the .obj viewer's slot (document px): the 3D shot holds them on screen
    const s13p = document.getElementById('s13-print'), s13m = document.getElementById('s13-model');
    if (s13p && s13p.offsetHeight) { const r = s13p.getBoundingClientRect(); E.layout.s13 = { y: r.top + sy + r.height / 2, h: r.height }; } else E.layout.s13 = null;
    if (s13m && s13m.offsetWidth) { const r = s13m.getBoundingClientRect(); E.layout.s13m = { x: r.left + r.width / 2, y: r.top + sy + r.height / 2, s: r.width }; } else E.layout.s13m = null;
    if (head10 && head10.offsetHeight) { const H = (head10.offsetParent || document.documentElement).clientHeight || innerHeight; E.layout.s10Top = ((head10.offsetTop + head10.offsetHeight) / H) * 100; }
    resplit();
  }
  S.onRefresh.push(measure);
  measure();

  /* ---------------------------------------------------------------- the dimension overlay (needs the 3D sheet) */
  const dims = $('#dims'), svg = $('#dims-svg');
  const labs = {};
  for (const el of $$('.dims__lab', dims || document)) labs[el.dataset.dim] = el;
  const P = [{}, {}, {}, {}], Q = {};
  let dimsMode = 'none';
  const NS = 'http://www.w3.org/2000/svg';
  const pathMain = svg ? document.createElementNS(NS, 'path') : null, pathExt = svg ? document.createElementNS(NS, 'path') : null;
  if (svg) { pathExt.setAttribute('class', 'is-faint'); svg.append(pathExt, pathMain); }
  const DIMS = { A5: ['148 mm', '210 mm'], A4: ['210 mm', '297 mm'], A3: ['297 mm', '420 mm'] };
  function placeLab(el, x, y, on, rot = 0) {
    if (!el) return;
    if (on) el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)${rot ? ` rotate(${rot}deg)` : ''}`;
    el.classList.toggle('is-on', !!on);
  }
  /** one dimension: a line offset outward from edge a→b, ticks at both ends, faint extension lines */
  function dimLine(a, b, c, off, parts, ext) {
    let nx = -(b.y - a.y), ny = b.x - a.x; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
    const mx = (a.x + b.x) / 2 - c.x, my = (a.y + b.y) / 2 - c.y;
    if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny; }
    const ax = a.x + nx * off, ay = a.y + ny * off, bx = b.x + nx * off, by = b.y + ny * off;
    parts.push(`M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}`);
    const tx = nx * 6, ty = ny * 6;
    parts.push(`M${(ax - tx).toFixed(1)} ${(ay - ty).toFixed(1)}L${(ax + tx).toFixed(1)} ${(ay + ty).toFixed(1)}`);
    parts.push(`M${(bx - tx).toFixed(1)} ${(by - ty).toFixed(1)}L${(bx + tx).toFixed(1)} ${(by + ty).toFixed(1)}`);
    ext.push(`M${(a.x + nx * 4).toFixed(1)} ${(a.y + ny * 4).toFixed(1)}L${(ax + nx * 4).toFixed(1)} ${(ay + ny * 4).toFixed(1)}`);
    ext.push(`M${(b.x + nx * 4).toFixed(1)} ${(b.y + ny * 4).toFixed(1)}L${(bx + nx * 4).toFixed(1)} ${(by + ny * 4).toFixed(1)}`);
    return { x: (ax + bx) / 2 + nx * 14, y: (ay + by) / 2 + ny * 14, ang: Math.atan2(by - ay, bx - ax) * 180 / Math.PI };
  }
  function updateDims() {
    if (!world || !svg) return;
    const mode = world.dimsMode();
    const dot = world.dotLabel();
    if (mode === 'none' && dimsMode === 'none' && !dot.on && !(labs.dot && labs.dot.classList.contains('is-on'))) return;
    dimsMode = mode;
    const parts = [], ext = [];
    let w = null, h = null, ratio = null, fold = null, foldLab = null;
    if (mode !== 'none' && world.heroCorners(P, mode === 'fold')) {
      const c = { x: (P[0].x + P[2].x) / 2, y: (P[0].y + P[2].y) / 2 };
      const big = Math.abs(P[1].x - P[0].x) > 60;
      if (big) {
        w = dimLine(P[0], P[1], c, 26, parts, ext);              // top edge: the width
        h = dimLine(P[1], P[2], c, 26, parts, ext);              // right edge: the height
        const bot = { x: (P[2].x + P[3].x) / 2, y: Math.max(P[2].y, P[3].y) };
        if (mode === 'a4') ratio = { x: bot.x, y: bot.y + 30 };
        if (mode === 'fold') { fold = h; foldLab = { x: bot.x, y: bot.y + 30 }; h = null; }
      }
    }
    pathMain.setAttribute('d', parts.join(''));
    pathExt.setAttribute('d', ext.join(''));
    const size = world.sizeChoice ? world.sizeChoice() : 'A4';
    const dset = mode === 'size' ? DIMS[size] || DIMS.A4 : DIMS.A4;
    if (labs.w && labs.w.__t !== dset[0]) { labs.w.textContent = dset[0]; labs.w.__t = dset[0]; }
    if (labs.h && labs.h.__t !== dset[1]) { labs.h.textContent = dset[1]; labs.h.__t = dset[1]; }
    placeLab(labs.w, w && w.x, w && w.y, !!w);
    placeLab(labs.h, h && h.x, h && h.y, !!h, 90);
    placeLab(labs.ratio, ratio && ratio.x, ratio && ratio.y, !!ratio);
    placeLab(labs.fold, fold && fold.x, fold && fold.y, !!fold, 90);
    placeLab(labs.foldlabel, foldLab && foldLab.x, foldLab && foldLab.y, !!foldLab);
    placeLab(labs.dot, dot.x + 26, dot.y + 2, dot.on);
  }

  /* ---------------------------------------------------------------- per frame */
  const groundOut = { dark: false };
  let introDone = false;
  const s01 = S.byKey('s01'), heroFoot = $('.hero__foot'), heroL2 = $('.hero__l2'), heroSteps = {};
  const s07ink = createS07Ink({ scroll: S, world, reduce: () => reduce });   // T14: scale bar, timer, text that inverts under the ink
  const folds = $$('#hero-folds .fold-l'), FEET = [{}, {}, {}, {}, {}];
  function frame() {
    const Y = S.Y, cur = S.current;
    // reveals inside pinned stages
    for (const t of timed) {
      if (t.el.hasAttribute('data-intro') && !introDone) continue;
      const s = t.s, praw = s.pin ? s.raw : s.raw * (s.len / s.h);
      const on = praw >= t.at && praw < t.until && s.raw > -0.98 && s.raw < s.h + 0.02;
      if (on !== t.on) { t.on = on; t.el.classList.toggle('is-in', on); press(t.el, on); }
    }
    // nav
    setNav(NAV_GROUP[cur.key] ?? 0);
    // ruler (it joins in with the first scroll: the opening is a picture)
    ruler && ruler.classList.toggle('is-away', cur.key === 's01' && cur.p < 0.12);
    const pr = S.progress;
    setVar(marker, '--ruler-y', (pr * rulerH).toFixed(1));
    for (const [l, n] of rlabs) l.classList.toggle('is-under', Math.abs(n - pr * 297) < 8.5);
    if (pr > 0.997) { reachedEnd = true; setReadout(copy('ruler.end')); ruler && ruler.classList.toggle('is-message', true); }
    else if (reachedEnd && pr < 0.003) { setReadout(copy('ruler.top')); ruler && ruler.classList.toggle('is-message', true); }
    else { setReadout(copy('ruler.readout', { n: Math.round(pr * 297) })); ruler && ruler.classList.toggle('is-message', false); }
    if (marker && grounds) {
      const k = grounds.keyUnder(Y, (pr * rulerH + ruler.offsetTop) / S.vh);
      if (k !== marker.__g) { marker.__g = k; if (k) marker.setAttribute('data-ground', k); else marker.removeAttribute('data-ground'); }
    }
    ruler && ruler.classList.toggle('is-quiet', cur.key === 's11');      // the cards pass under it
    // hint: hidden in s13–s15, dimmed while moving fast or during a hand-over
    const late = cur.key === 's13' || cur.key === 's13b' || cur.key === 's14' || cur.key === 's15' || cur.key === 's10' || (cur.key === 's11' && cur.raw < 0) || (cur.key === 's12' && cur.p > 2.2) || !E.intro.hint || (cur.key === 's01' && cur.p > 0.12) || (cur.key === 's06' && !!E.print.live);   // T27: the printer fills the foot of s06
    const moving = Math.abs(S.velocity) > 7 || (cur.pin && cur.raw > cur.len - 0.92) || (!cur.pin && cur.raw > cur.h - 0.9);
    // page content that scrolls under the nav: the s11 cards lifting away, the s12 table
    navEl && navEl.classList.toggle('is-backed', (s11.raw > 6 && s11.raw < 7.1) || (s12.raw > 3 && s12.raw < s12.len + 0.1));
    setHint(late || root.classList.contains('is-loading') ? 'off' : moving ? 'dim' : 'on');
    hero();
    sections();
    updateDims();
    benchOv();
    s07ink.frame();
    return groundOut;
  }

  /* ---------------------------------------------------------------- s01 (brief 10.1 #73) */
  // side and spec leave at 0–0.2 vh (the hint too, above); the h1 stays all 2 vh; l2 lands at 1.5 vh (H9) and waits
  function hero() {
    if (!s01) return;
    const p = s01.p;
    if (heroFoot && (heroSteps.foot || heroSteps.all)) { const on = p < 0.12; if (on !== heroFoot.__on) { heroFoot.__on = on; heroFoot.classList.toggle('is-in', on); } }
    // T6: the fold labels under the letters, each from its landing (H2) until H5
    if (folds.length && world && world.heroFeet) {
      const ok = world.heroFeet(FEET), c = E.intro.clock, hd = world.debug && world.debug().hero;
      for (let i = 0; i < folds.length; i++) {
        // T5 hand-over: the loader drawing's label fades out over landsAt(i) .. +0.2 s of intro clock; this one fades in
        // over the next 0.2 s on the same clock, so the grey and blue VALLEY never show at once (no overlap, ff-safe)
        const t = (hd && hd.landsAt ? hd.landsAt(i) : 1.52 + 0.12 * i) + 0.2;
        const on = ok && E.intro.started && c >= t && p < 0.15;
        if (on) { setVar(folds[i], '--x', FEET[i].x.toFixed(1)); setVar(folds[i], '--y', FEET[i].y.toFixed(1)); }
        if (on !== folds[i].__on) { folds[i].__on = on; folds[i].classList.toggle('is-in', on); }
        const k = on && !E.intro.done ? Math.min(1, (c - t) / 0.2) : -1;   // clock-driven fade during the intro only
        const st = k >= 0 && k < 1 ? k.toFixed(3) : '';
        if (st !== (folds[i].__op || '')) { folds[i].__op = st; folds[i].style.opacity = st; folds[i].style.transition = st ? 'none' : ''; }
      }
    }
    if (heroL2) {
      const on = E.intro.started && p >= 1.1;
      if (on !== heroL2.__on) { heroL2.__on = on; heroL2.classList.toggle('is-in', on); if (on) { heroL2.classList.remove('is-pressed'); void heroL2.offsetWidth; heroL2.classList.add('is-pressed'); } }
    }
  }

  /* ---------------------------------------------------------------- the section-driven DOM */
  const s04 = S.byKey('s04'), s06 = S.byKey('s06'), s09 = S.byKey('s09'), s11 = S.byKey('s11'), s12 = S.byKey('s12');
  // s08 (T34): the generations' labels follow their sheets; hovering or focusing one lights it (choreo reads E.genHover)
  const s08 = S.byKey('s08'), genLabels = [...document.querySelectorAll('#s08-gens .gen-l')];
  genLabels.forEach((b, i) => {
    const on = () => { E.genHover = i; world && world.markDirty(); }, off = () => { if (E.genHover === i) E.genHover = -1; world && world.markDirty(); };
    b.addEventListener('pointerenter', on); b.addEventListener('pointerleave', off); b.addEventListener('focus', on); b.addEventListener('blur', off);
  });
  const near = (s) => s && s.raw > -1.05 && s.raw < s.h + 0.05;
  const s14 = S.byKey('s14'), stage14 = $('#s14-stage');
  const revItems = [...document.querySelectorAll('.reviews .review')];   // T19
  let revShown = -2;
  const hint09 = $('#s09-hint');
  const s10 = S.byKey('s10'), lb10 = $('#s10-lb'), labs10 = [$('.s10__label--a'), $('.s10__label--b')].filter(Boolean);   // T16
  // T37: s13b, the session count. The h3 ticks as the debris lands (choreo's ctx.clean.n; the final value at once on
  // the static page and in reduced motion); the body line follows the final count; the total is announced once
  const s13b = S.byKey('s13b'), count13b = $('#s13b-h3'), sr13b = $('#s13b-sr');
  const body13b = [...document.querySelectorAll('#s13b-session [data-variant]')];
  let shown13b = -1, many13b = null, said13b = '';
  function session13b() {
    const final = destroyed + 1, C = world && world.ctx && world.ctx.clean;
    const n = C && C.live ? Math.min(final, C.n) : final;
    if (n !== shown13b && count13b) { shown13b = n; count13b.textContent = copy('s13b.h3', { n }); }
    const many = final > 1;
    if (many !== many13b) { many13b = many; for (const el of body13b) el.hidden = (el.dataset.variant === 'many') !== many; }
    // once the count has landed (or there is nothing to land), say it once
    const settled = !C || !C.live || C.n >= final;
    const msg = copy('s13b.h3', { n: final }) + ' ' + copy(many ? 's13b.sr' : 's13b.sr.one');
    if (settled && s13b.w > 0.5 && s13b.p > 0.15 && msg !== said13b && sr13b) { said13b = msg; sr13b.textContent = msg; }
  }
  function sections() {
    const vw = innerWidth, vh = S.vh;
    if (near(s04)) {
      const o = world ? world.outputs() : null;
      const p = s04.p, w = vw;
      const off = o ? o.off : 7 * seg(p, 3.2, 7.6, ease.linear);
      const lineY = o ? o.lineY : 18 - 56 * seg(p, 7.6, 8);
      const spacing = o ? o.spacing : (w <= 600 ? 74 : w <= 1024 ? 40 : 26);
      outputs.forEach((el, i) => {
        const x = (i - off) * spacing;
        const op = (1 - smoothstep(38, 52, Math.abs(x))) * (i === 7 ? 1 - seg(p, 7.55, 7.75) : 1);
        setVar(el, '--ox', (x / 100 * vw).toFixed(1));
        setVar(el, '--oy', ((lineY - 18) / 100 * vh).toFixed(1) + 'px');
        setVar(el, '--oo', op.toFixed(3));
      });
    }
    for (const [s, el] of [[s06, head06], [s06, lamp06], [s09, hint09]]) if (!near(s) && el && el.__on) { el.__on = false; el.classList.remove('is-in'); }   // left by a jump
    if (near(s06)) {
      const yc = window.scrollY + vh / 2;
      // T27: the fractional entry at the viewport's centre drives the feed; its version and note label the head
      let f = 0;
      for (let i = 0; i < entryY.length - 1; i++) { if (yc >= entryY[i]) f = i + Math.min(1, (yc - entryY[i]) / Math.max(1, entryY[i + 1] - entryY[i])); }
      E.print.f = f;
      const Pr = world && world.ctx && world.ctx.print, live = !!(Pr && Pr.live) && !reduce && !world.ctx.M;   // from the approach on: the list never shows, then vanishes
      E.print.live = live;
      if (live !== sec06.__live) { sec06.__live = live; sec06.classList.toggle('has-printer', live); }
      if (head06) {
        const i = Math.round(f), on = live && s06.p > 0.25 && s06.p < 3.6;
        if (on && i !== head06.__i && entries06[i]) {
          head06.__i = i;
          const v = entries06[i].querySelector('.log__v'), n = entries06[i].querySelector('.log__n');
          headV06.textContent = copy('s06.head', { version: (v && v.textContent.trim()) || entries06[i].querySelector('.log__d').textContent.trim() });
          headN06.textContent = n ? n.textContent.trim() : '';
        }
        if (on) { setVar(head06, '--x', Pr.head.x.toFixed(1)); setVar(head06, '--y', Pr.head.y.toFixed(1)); }
        if (on !== head06.__on) { head06.__on = on; head06.classList.toggle('is-in', on); }
      }
      // T28: the lamp hint beside the sheet, from v2.0 while the visitor has not tried it
      if (lamp06) {
        const T = world && world.ctx && world.ctx.torch, on = !!T && !!FEATURES.torch && !reduce && E.pointer.on && f >= 3.5 && f < 8.5 && s06.p < 3.3 && !(T && T.used && T.k < 0.05 && f > 5.5);
        if (on !== lamp06.__on) { lamp06.__on = on; lamp06.classList.toggle('is-in', on); }
      }
      let map = 0, wm = 0, drift = 0, dimsOn = 0, dbl = 0;
      for (const c of cues) {
        const d = (c.y - yc) / vh, bump = 1 - smoothstep(0.1, 0.42, Math.abs(d));
        if (c.cue === 'map') map = Math.max(map, bump);
        else if (c.cue === 'watermark') wm = Math.max(wm, bump);
        else if (c.cue === 'drift') drift = Math.max(drift, smoothstep(0.35, -0.25, d));
        else if (c.cue === 'dims') dimsOn = Math.max(dimsOn, d < 0.05 ? 1 : 0);
        else if (c.cue === 'double') dbl = Math.max(dbl, bump);
      }
      Object.assign(E.cues, { map, wm, drift, dims: dimsOn, double: reduce ? 0 : dbl });
      if (issue && dbl > 0.3 && !issue.classList.contains('is-drawn')) issue.classList.add('is-drawn');
    }
    if (near(s09)) {
      // T19: one quote at a time: the reviewer in focus (choreo: the pointer's standee, else the scroll's quote, one per
      // 0.55 vh from 0.55 vh); the static page follows the scroll alone. The shredder's quote (the fourth) dog-ears the sheet
      const Rv = world && world.ctx && world.ctx.revs, p = s09.p;
      const cur = p < 0.45 || p > 3.75 ? -1 : Rv && Rv.on ? Rv.show : (p < 0.55 ? -1 : Math.min(5, Math.floor((p - 0.55) / 0.55)));   // once the heading has gone; before the arena
      if (hint09) {                                              // until the visitor has pointed at one
        if (Rv && Rv.hover >= 0) E.cues.pointed = true;
        const on = !!(Rv && Rv.on) && E.pointer.on && !E.cues.pointed && p > 0.6 && p < 3.4;
        if (on !== hint09.__on) { hint09.__on = on; hint09.classList.toggle('is-in', on); }
      }
      if (cur !== revShown) { revShown = cur; revItems.forEach((el, i) => el.classList.toggle('is-cur', i === cur)); }
      if (dogCue) {
        const v = seg(p, 2.2, 2.5);
        E.cues.dogEar = reduce ? (v > 0.5 ? 1 : 0) : v;
        if (v > 0.9) E.cues.dogEarSeen = true;
      }
    }
    // T16: the arena's leaderboard fills the board's window; the response labels stand over their sheets
    if (near(s10) && lb10) {
      const Ar = world && world.ctx && world.ctx.arena, on = !!(Ar && Ar.on);
      if (on !== lb10.__arena) { lb10.__arena = on; lb10.classList.toggle('is-arena', on); for (const l of labs10) l.classList.toggle('is-arena', on); }
      if (on) {
        setVar(lb10, '--bx', Ar.win.x.toFixed(1) + 'px'); setVar(lb10, '--by', Ar.win.y.toFixed(1) + 'px');
        labs10.forEach((l, i) => { const P = Ar.lab[i ? 'B' : 'A']; setVar(l, '--lx', P.x.toFixed(1) + 'px'); setVar(l, '--ly', P.y.toFixed(1) + 'px'); });
      }
    }
    if (near(s08) && genLabels.length && world && world.ctx && world.ctx.gens) {
      const G = world.ctx.gens, gone = Math.max(0, s08.raw - (s08.len - 1)) * vh;   // the stage's own way up (the points are on screen)
      genLabels.forEach((b, i) => {
        if (G.on) { setVar(b, '--x', G.dom[i].x.toFixed(1)); setVar(b, '--y', (G.dom[i].y + gone).toFixed(1)); }
        const lit = G.lit[i] > 0.5; if (lit !== b.__lit) { b.__lit = lit; b.classList.toggle('is-lit', lit); }
      });
    }
    if (near(s11) && claims) {
      const track = seg(s11.p, 0.8, 6.4, ease.linear) * claimsMax;
      setVar(claims, '--track', track.toFixed(1));
      claimsCtl.frame(track);
      setVar(plate, '--plate', (1 - seg(s11.p, 0.06, 0.45)).toFixed(3));
    }
    // T38: the s14 stage scrolls out over its last viewport while the footer rises; the credit and the status lines
    // counter-scroll so they stay centred in the sky that is left above the footer
    if (near(s14) && stage14) setVar(stage14, '--lift', (Math.max(0, s14.raw - (s14.len - 1)) * vh).toFixed(1));
    if (near(s13b)) session13b();
    if (near(s12)) {
      const p = s12.p;
      setVar(s12col, '--colY', (-seg(p, 2.3, 2.9) * vh * 0.22).toFixed(1));
      setVar(s12col, '--colO', (1 - seg(p, 2.3, 2.75)).toFixed(3));
      setVar(s12cmp, '--cmpY', (-seg(p, 2.3, 3.0) * vh * 0.52).toFixed(1));   // T24: it stops below the family portrait
      // T24: the thickness callouts follow their stacks; the chosen model's reads darker; the riffle hint by the ream
      const P = world && world.ctx && world.ctx.port, on = !!(P && P.on && p > 2.62 && p < 3.5), gone = Math.max(0, p - 3) * vh;
      const selI = { base: 0, pro: 1, max: 2 }[E.size.model] ?? 0;
      pdims.forEach((el, i) => {
        if (on) { setVar(el, '--x', P.dom[i].x.toFixed(1)); setVar(el, '--y', (P.dom[i].y + gone).toFixed(1)); }
        if (on !== el.__on) { el.__on = on; el.classList.toggle('is-in', on); }
        const sel = i === selI; if (sel !== el.__sel) { el.__sel = sel; el.classList.toggle('is-sel', sel); }
      });
      if (riffleHint) {
        const hon = on && !reduce && E.pointer.on && !E.cues.riffled;
        if (hon) { setVar(riffleHint, '--x', P.hint.x.toFixed(1)); setVar(riffleHint, '--y', (P.hint.y + gone).toFixed(1)); }
        if (hon !== riffleHint.__on) { riffleHint.__on = hon; riffleHint.classList.toggle('is-in', hon); }
        if (P && P.rk > 0.6) E.cues.riffled = true;          // once riffled, the hint has done its job
      }
    }
  }

  return {
    frame, consume, say, measure, resplit,
    /** the intro's DOM beats: 'l1' (eyebrow), 'foot' (side + spec); no step: everything at once */
    intro(step) { if (!step || step === 'foot') introDone = true; heroSteps[step || 'all'] = true; for (const el of $$(step ? `[data-intro="${step}"]` : '[data-intro]')) el.classList.add('is-in'); },
    get destroyed() { return destroyed; },
    setReduced(on) { reduce = on; },
  };
}
