// grounds.js: the page ground (decision #24). Every section has a ground key (data-ground: paper | charcoal | grey |
// grey-light | ink, default paper). The colours are read from the live CSS role variables (tokens.css), so the design system
// stays the single source of truth for the DOM, the nav AND the WebGL studio (backdrop + clear colour).
//
// Hand-overs between sections are scroll-synced cross-fades over the viewport-height in which the next section
// scrolls in. Exceptions (brief 2B / 5.3): s07 turns ink under The Bleed (absorbed, never faded), the s11 white
// page slides up over the ink with a hard paper edge, and the footer is a solid charcoal block (hard edge).
//
// Output per frame: the canvas colour (sRGB 0–1) and the blended role colours, written as inline custom properties
// on <html>, so the nav, the ruler, the hint, the overlays and every section without its own data-ground cross-fade
// with the ground. Sections with a data-ground attribute keep their own roles (they are only on screen once their
// ground has fully arrived).
import { smoothstep } from './util.js';
import { TURNS } from './config.js';

const ROLES = ['--ground', '--surface', '--surface-sunken', '--text', '--text-muted', '--text-disabled', '--accent',
  '--color-rule', '--color-rule-strong', '--color-focus', '--button-bg', '--button-fg', '--button-bg-hover',
  '--selection-bg', '--selection-fg', '--press-hi', '--press-lo', '--dims', '--mark', '--mark-alt'];

/** parse a computed colour: rgb() / rgba() / color(srgb …) → [r, g, b, a] in 0..1 (sRGB) */
export function parseColor(s) {
  s = String(s || '').trim();
  let m = s.match(/^rgba?\(([^)]+)\)$/i);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    return [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? p[3] : 1];
  }
  m = s.match(/^color\(srgb\s+([^)]+)\)$/i);
  if (m) {
    const p = m[1].split(/[\s/]+/).filter(Boolean).map(parseFloat);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  }
  m = s.match(/^#([0-9a-f]{6})$/i);
  if (m) { const n = parseInt(m[1], 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, 1]; }
  return null;
}
const css = (c) => `rgba(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}, ${+c[3].toFixed(3)})`;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function createGrounds(scroll) {
  const root = document.documentElement;
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;pointer-events:none;visibility:hidden';
  document.body.appendChild(host);
  const sets = new Map();          // ground key → { roles: { name: [r,g,b,a] }, canvas: [r,g,b,a], dark }

  /** resolve the role colours of grounds through probes (handles var(), rgba() and color-mix()). All probes are
   *  written first and read after, so a batch costs one style recalculation. */
  function readMany(keys) {
    const jobs = [];
    for (const key of keys) {
      if (sets.has(key)) continue;
      const box = document.createElement('div');
      box.setAttribute('data-ground', key);
      const probes = [...ROLES, '--color-studio'].map((name) => { const i = document.createElement('i'); i.style.color = `var(${name})`; box.appendChild(i); return i; });
      host.appendChild(box);
      jobs.push({ key, box, probes });
    }
    for (const j of jobs) j.colors = j.probes.map((p) => getComputedStyle(p).color);
    for (const j of jobs) { host.removeChild(j.box); build(j.key, j.colors); }
  }
  function read(key) {
    if (!sets.has(key)) readMany([key]);
    return sets.get(key);
  }
  function build(key, colors) {
    const roles = {};
    ROLES.forEach((name, i) => { roles[name] = parseColor(colors[i]) || [0, 0, 0, 1]; });
    const studio = parseColor(colors[ROLES.length]) || [0.925, 0.922, 0.906, 1];
    // the 3D studio: white sections sit in the studio white (a touch darker than the paper, so the sheet is
    // always the brightest white on screen); every other ground is its own colour
    const canvas = key === 'paper' ? studio : roles['--ground'];
    const set = { key, roles, canvas, dark: lum(canvas) < 0.35 };
    sets.set(key, set);
    return set;
  }

  let secs = scroll.secs;
  let measured = false;
  function measure() {
    secs = scroll.secs;
    if (measured) return;                     // the role colours only change with the stylesheet, not with layout
    measured = true;
    readMany(['paper', 'ink', 'dusk', ...new Set(secs.map((s) => s.ground0))]);
    for (const s of secs) s.gset = read(s.ground0);
  }

  /** the ground key a section shows at progress p (only s07 changes inside itself: the splash stands in the dark, and then everything is ink) */
  const keyAt = (s, p) => (s.key !== 's07' ? s.ground0 : p >= 4.4 ? 'ink' : p > 2.2 && p < 3.36 ? 'dusk' : s.ground0);
  const rolesKeyAt = (s, p) => (s.key === 's07' && p >= 4.35 ? 'ink' : keyAt(s, p));   // text inverts as the ink passes it

  const out = { canvas: [1, 1, 1, 1], dark: false, ink: false, key: 'paper', a: 'paper', b: 'paper', t: 0 };
  let lastRoles = '', first = true;

  /** Y: scroll position in viewport heights */
  function frame(Y) {
    const T = scroll.turn, turns = scroll.turns ? TURNS : [];
    if (!secs.length) return out;
    if (first) { first = false; root.removeAttribute('data-ground'); }      // set in the page's head for the first paint only
    let k = secs.length - 1;
    for (let i = 0; i < secs.length; i++) if (Y < secs[i].bot) { k = i; break; }
    const s = secs[k], n = secs[k + 1];
    const p = s.raw;
    let ca = keyAt(s, p), ra = rolesKeyAt(s, p), cb = ca, rb = ra, tc = 0, tr = 0;
    const own = turns.find((t) => t.at === s.key && t.from > 0);                     // it ends with a page being turned: from then on the next one's ground
    if (own) { if (s.u >= own.to) ca = ra = cb = rb = scroll.byKey(own.b).ground0; } else if (n && !(scroll.turns && n.cutIn)) {
      const nb = n.ground0;
      if (n.key === 's11') {                                 // the white page slides up over the ink (hard edge)
        const sw = Y >= n.top - 0.06 ? 1 : 0; cb = nb; rb = nb; tc = sw; tr = sw;
      } else if (n.key === 's12' || n.key === 's13' || n.key === 's13b') {      // and off again, as do the line-up's page and the paper's last one: what is behind them changes unseen, the menu as their foot passes
        cb = nb; rb = nb; tc = Y >= n.top - 1 ? 1 : 0; tr = Y >= n.top - 0.06 ? 1 : 0;
      } else if (n.key === 's02' || n.key === 's07') {
        // the hero holds its white studio under the h1 until its pin releases (s02 fades the charcoal in, below), and the tunnel stays until the paper has covered it
      } else if (n.key === 's15') {
        // the footer paints its own charcoal: the studio behind it stays as it is
      } else if (nb !== ca) {
        const t = smoothstep(n.top - ({ s04: 0.26, s14: 0.4 }[n.key] || 1), n.top, Y);      // the desk keeps its night, and the bin its evening, until they leave
        cb = nb; rb = nb; tc = t; tr = t;
      }
    }
    const late = { s02: [0, 0.6], s07: [0.4, 0.75] }[s.key];
    if (late && k > 0 && p < late[1]) {          // after the hero's 2 vh hold (s01 is a held pin)
      const pv = secs[k - 1]; ca = keyAt(pv, pv.len); ra = rolesKeyAt(pv, pv.len); cb = s.ground0; rb = s.ground0;
      tc = tr = smoothstep(late[0], late[1], p);
    }
    if (s.key === 's13') ca = 'dusk'; else if (n && n.key === 's13') cb = 'dusk';          // s13 is two white pages; between them a desk at night (library.js)
    if (T) { ca = cb = scroll.byKey(T.b).ground0; tc = 0; ra = scroll.byKey(T.a).ground0; rb = ca; tr = scroll.turnT < 0.74 ? 0 : 1; }      // a page is turning: the next scene is under it, the menu still over it
    const A = read(ca), B = read(cb), RA = read(ra), RB = read(rb);
    out.canvas = tc <= 0 ? A.canvas : tc >= 1 ? B.canvas : mix(A.canvas, B.canvas, tc);
    out.key = tc < 0.5 ? ca : cb;
    out.dark = lum(out.canvas) < 0.35;
    out.ink = out.key === 'ink';
    out.a = ra; out.b = rb; out.t = tr;
    // roles on <html>: only touched when they change (a fade is a few dozen style updates, then nothing)
    const tq = Math.round(tr * 48) / 48;
    const rk = ra + '|' + rb + '|' + tq;
    if (rk !== lastRoles) {
      lastRoles = rk;
      if ((tq <= 0 && ra === 'paper') || (tq >= 1 && rb === 'paper')) {
        for (const name of ROLES) root.style.removeProperty(name);
      } else {
        for (const name of ROLES) {
          const c = tq <= 0 ? RA.roles[name] : tq >= 1 ? RB.roles[name] : mix(RA.roles[name], RB.roles[name], tq);
          root.style.setProperty(name, css(c));
        }
      }
      const darkText = lum((tq >= 0.5 ? RB : RA).roles['--ground']) < 0.35;
      root.classList.toggle('is-dark', darkText);
      root.classList.toggle('is-ink', (tq >= 0.5 ? rb : ra) === 'ink');
    }
    const bg = css(out.canvas), back = tc === tr && !T && ca === ra && cb === rb ? bg : css((tr < 1 ? RA : RB).canvas);
    if (bg !== out._bg) root.style.backgroundColor = out._bg = bg;
    if (back !== out._back) root.style.setProperty('--canvas', out._back = back);                // backings match what is behind them: a page that slides off keeps its own
    return out;
  }

  /** the ground key under a given screen line (0 = top of the viewport, 1 = bottom), for the ruler marker */
  function keyUnder(Y, line) {
    const y = Y + line;
    for (const s of secs) if (y >= s.top && y < s.bot) return s.key === 's15' ? s.ground0 : null;
    return null;
  }

  return { measure, frame, read, keyUnder, out };
}
