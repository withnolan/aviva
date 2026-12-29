// events.js: the time-driven layer on top of the scroll-driven state. Interactions start these tweens; the
// choreography reads E every frame and folds the values into its claims (so scrolling back still works).
import { gsap } from 'gsap';

export const E = {
  intro: { started: false, done: false, hint: false },   // the page has been revealed; the opening's texts are in; the scroll hint may show (main.js playIntro)
  think: { curl: 0 },                                 // s03 "thinking" corner curl
  regen: { crumple: 0, roll: 0, drop: 1, hidden: 0, fade: 1, busy: false },
  tear: { p1: 0, p2: 0, split1: 0, split2: 0, refuse: 0, busy: false },
  loupe: { x: 0.5, box: null, print: null },           // s07 magnifier: position across the sheet, 0..1; the lens and the fine print on the screen, px
  arena: { loser: null, crumple: 0, roll: 0, drop: 1, hidden: 0, bow: 0, fade: 1, winner: 'A', voted: null, busy: false },
  size: { choice: 'A4', model: 'base' },               // s12: the sheet is always A4; model 'base' | 'pro' | 'max'
  release: { plane: 0, fly: 0, fade: 1, started: false, done: false },
  // T37: the session's debris for s13b, in order: { kind: 'crumple' | 'quarter', sheet } (sheet = 1-based count of the
  // sheets used up: a torn sheet is one sheet in two or four pieces). ui.consume() appends; choreo drops them in the bin
  session: { debris: [] },
  hover: { x: 0, y: 0, on: 0 },
  pointer: { nx: 0, ny: 0, x: 0, y: 0, on: false },
  uv: { k: 0, on: false, user: null },               // s03 dark mode: k is the blacklight crossfade (0..1), user the switch     // the mouse anywhere on the page (interactions.js)                       // s04: pointer position (−1..1) for the outputs' sway
  cues: {},                                           // s06 / s09 scroll cues (written by ui.js)
  layout: { s10Top: 0 },                              // DOM edges the 3D layout keeps clear of (ui.js measures, % of the viewport)
  dissolve: { k: 0 },                                 // reduced motion: veil amount
  time: 0,                                            // seconds since boot (loops: breathing, sway)
};

let running = 0;
/** True while any of our tweens runs (the renderer keeps drawing). */
export const isAnimating = () => running > 0;

/** gsap.to wrapper that keeps the "animating" count (on-demand rendering). */
export function tween(target, vars) {
  const { onStart, onComplete, onInterrupt } = vars;
  return gsap.to(target, {
    ...vars,
    onStart() { running++; onStart && onStart.call(this); },
    onComplete() { running = Math.max(0, running - 1); onComplete && onComplete.call(this); },
    onInterrupt() { running = Math.max(0, running - 1); onInterrupt && onInterrupt.call(this); },
  });
}
export function timeline(vars = {}) {
  const tl = gsap.timeline({
    ...vars,
    onStart() { running++; vars.onStart && vars.onStart(); },
    onComplete() { running = Math.max(0, running - 1); vars.onComplete && vars.onComplete(); },
    onInterrupt() { running = Math.max(0, running - 1); },
  });
  return tl;
}
