// choreo.js: brief Part 2B as code. Each section claims a pose for the camera, the lights and the sheet(s) from
// its own progress p (viewport heights into the section); state.js blends the claims; springs damp them; apply()
// turns them into the scene. Screen-space poses (x %, y %, size = projected long side in % of the viewport height,
// rx/ry/rz in degrees) are resolved against the live camera, so the sheet stays exactly where the brief puts it.
import * as THREE from 'three';
import { kf, seg, clamp, lerp, smooth, smoothstep, ease } from './util.js';
import { E } from './events.js';
import { DEG, A4, STAGE, DMAX, heroFraming } from './scene.js';
import { dartTurn } from './paper/folds.js';
import { planeAt, leaf } from './flight.js';
import { PORTRAIT } from './portrait.js';
import { SHOT } from './bench.js';
import { EVENING } from './evening.js';
import { inkShot } from './ink.js';
import { place as printerAt } from './paper/printer.js';
import { FEATURES } from './config.js';

const FLOOR_ANCHOR = new THREE.Vector3(0, 0, 0);
export const SIZE_SCALE = { A5: Math.SQRT1_2, A4: 1, A3: Math.SQRT2 };
const STUDIO = new THREE.Color('#ECEBE7'), INK = new THREE.Color('#1F1B6E');
const LOOPED = new Set(['s04', 's08', 's14']);    // sections with time-based motion (sway, breathing, the sun's rays)
// s14 (T38): the flock's path at launch, as [x %, y %, metres from the camera]: from beside the visitor, after your plane, into the
// sun. scale: the group's (with world.js's size 1.2: ~120 mm darts); avoidR: the cursor's keep-out radius in world metres
const FLOCK = { from: [-14, 84, 1.3], to: [58.6, 41, 5.4], scale: 0.32, avoidR: 0.16 };
// s13b (T37): the cleanup sits at the world origin on the studio floor (its group's frame is the world's: the module's
// push() takes world points). The room it stands in brings its own shot (evening.js), the bin
// right of centre and the copy on the left; drip: seconds between two items landing
const CLEAN = { at: new THREE.Vector3(-0.12, 0.1, 0.22), drip: 0.32, extent: 1.5 };      // at, extent: the key's shadow window, over the bin and its long shadow
// s13 (T36): the printout lies on the studio floor in front of the stage (the cleanup's camera never sees it; the hero
// waits above the frame). The shot looks down at it at 35 deg (never straight down, #1) and holds its centre on the
// page band (ui.js measures it: E.layout.s13), so the pages scroll with the page; sy is clamped once the band has left
// the screen. vd: the .obj viewer's distance from the camera (camera-relative, drawn over everything in its DOM slot),
// its model at `fill` of the slot; extent: the key's shadow window over the grid
const PRINT = { at: new THREE.Vector3(0, 0, 1.0), dist: 1.62, pitch: -35, syMin: -36, syMax: 130, extent: 1.15, vd: 0.5, fill: 0.62, size: 0.12 };

// s02: the micrometer stands under the lone sheet's place on the stage (52 vh% tall at the screen's centre), LIFT below its bottom edge
const LIFT = 0.05;
export const BENCH_AT = new THREE.Vector3(0, STAGE.anchor.y - A4.h / 2 - LIFT, STAGE.dist - A4.h / (0.52 * 2 * Math.tan(15 * DEG)));

// s04: the wall stands this far behind the line (m): the folded outputs clear it, their shadows stay close
const WALL_GAP = 0.1;
// s05 (T32): the ISO 216 wall, where T31 drew it in the 1440 x 900 frame (x, top, width in % of the viewport; ar = its
// height / width), as a plane d m from the camera: behind the sheet and its pieces (~1.2 m), so they cover its lines
const FRAME = 1.6;   // the frame's shape: in a wider, shorter window the giant numerals and the wall follow the height instead
const WALL = { x: 927 / 14.4, top: 92 / 9, w: 417 / 14.4, ar: 586 / 417, d: 2.0 };
/** horizontal pitch of the drying-line outputs, in % of the viewport width (brief 2B, design system §10) */
export function outputSpacing(w) { return w <= 600 ? 74 : w <= 1024 ? 40 : 26; }

export function createChoreo({ stage, paper, state, springs, props, sheets }) {
  const { camera, rig, size } = stage;
  const { A, B, F, O, hero = null, bench = null, rim = null, desk = null, portrait = null, lineup = null, gens = null, flock = null, ring = null, gallery = null, wood = null, hall = null, curtain = null, eve = null, ink = null, shred = null } = sheets;
  let cleanup = null;                              // s13b (T37): built on approach by world.js (setCleanup)
  let relief = null;                               // s06b (T30): set by world.js (setRelief)
  let confetti = null, wallMesh = null;            // s05 (T32): built on approach by world.js (setS05)
  let reviews = null;                              // s09 (T19): built on approach by world.js (setReviews)
  let printer = null, printN = 0;                  // s06 (T27): built on approach by world.js (setPrinter)
  let printout = null, objv = null;                // s13 (T36): built on approach by world.js (setPrintout)
  const ctx = {
    M: false, reduce: false, time: 0, hero: null, loop: false,
    tear: { p1: 0, s1: 0, p2: 0, s2: 0, live: false, fall: 0 }, rel: { plane: 0, fly: 0, fade: 1 }, glide: { on: false, k: 0 },
    out: { off: 0, lineY: 118, spacing: 26, drop: 0, on: false }, s07: 0, sizeChoice: 'A4', heroOn: false,
    ground: null,                                  // THREE.Color set every frame by the world from grounds.js
    flock: { on: false, launched: false, flying: false, rate: 1, aim: new THREE.Vector3() },   // s14 (T38)
    // s13b (T37): live once the cleanup exists; n = the count so far (1 + the sheets whose debris has landed); i = the
    // next debris item; t = time to the next drop; busy = seconds of physics still to run; q* = the last pointer
    // s09 (T19): the review set; cur = the quote the scroll is on, hover = the standee under the pointer, show = in focus
    revs: { on: false, enter: 0, exit: 0, cur: -1, hover: -1, show: -2, busy: 0, moved: false, qx: -1, qy: -1, look: false },
    // s10: the ring; its lamps (a, b: lit, claim; kA, kB: eased), the scoreboard's and the card's windows and the label points (px, apply)
    arena: { on: false, votes: 0, fade: 0, out: 0, a: false, b: false, kA: 0, kB: 0, kH: 0.5, lit: false, win: { x: 0, y: 0, w: 0, h: 0 }, card: { x: 0, y: 0, w: 0, h: 0 }, lab: { A: { x: 0, y: 0 }, B: { x: 0, y: 0 } }, qx: -1, qy: -1 },
    // s06 (T27/T28): the printer (f = the entry at the print head, from ui.js; say: words for its display)
    // and the torch (k eased 0..1, at = the cursor on the sheet, rest metres)
    print: { on: false, live: false, f: 0, say: null },
    torch: { want: false, k: 0, at: [0, 0], used: false },
    clean: { on: false, live: false, drip: false, n: 1, i: 0, t: 0, busy: 0, plane: false, moved: false, qx: -1, qy: -1, hit: null, last: null, aim: '' },      // last: the sheet just thrown; aim: what became of it (a line of copy)
    // s05 (T32): the wall (want/k: shown, eased) and the refusal's confetti (on: s05 or s06 on screen)
    wall: { want: 0, k: 0, busy: false }, conf: { on: false, held: false, busy: false },
    // s06b (T30): the relief (on: claimed; live: set on the sheet; cur: the fold pointed at; fold: the one lifted; btn: a number's preview)
    relief: { on: false, live: false, p: 0, cur: 0, fold: 0, btn: 0, busy: false, key: '', qx: -1, qy: -1 },
    // s13 (T36): the printout; w = its shot's weight (sprung), sy = the band's centre on screen (%), busy = a corner or
    // the viewer still easing
    pr: { on: false, live: false, w: 0, sy: 50, busy: false, qx: -1, qy: -1 },
  };


  /* ------------------------------------------------------------------ the hero letters (brief 10.3, decision #31) */
  // letters.js draws them (five module Sheets and the "4", in its own frame at the world origin); this file only drives
  // them, from the scroll and the cursor (the lean, the I's glint). heroClaim() writes ctx.heroL[i] (the state for
  // hero.set(i, ...)) and ctx.heroCam (restCamera, the rig blends to it); at the end the sheet A takes over from the I at
  // the same pose (ctx.heroPose) and becomes the product.
  const HERO = {
    leanDeg: 3,
    xn: [-0.53, -0.21, 0, 0.21, 0.53],                                   // the letters' screen x at rest (NDC)
    // the product was in the name all along: the I, a sheet seen edge-on, rises out of the row, turns and opens (p); the others stay
    // standing as they were photographed
    rise: 0.2, up: [0.02, 0.42], turn: [0.28, 0.66], open: [0.68, 1.02], own: 1.04,
  };
  const LONE = gallery ? { y: 58.5, size: 43 } : { y: 52, size: 46 };     // on the photograph the headline is white: the sheet stays clear of it
  const TILT = { rx: 5, ry: -12, rz: 1.5 };                              // the lone sheet's pose at H9 and the s02 lead-in: seen a little from the side
  const REST = hero ? hero.restLayout() : null, STAGE_H = hero ? hero.restStage() : null;
  const CONTACT0 = paper.contact ? paper.contact.uniforms.uCS.value.z : 0, EXTENT0 = paper.lights.raw ? paper.lights.raw.shadowExtent : 0.6;
  ctx.heroL = [0, 1, 2, 3, 4].map(() => ({ visible: false, fold: 1, pose: 1, x: 0, z: 0, lift: 0, yaw: 0, flutter: 0 }));
  // the hero's rendered room (gallery.js): on, and what gallery.set() takes this frame
  ctx.gal = { on: false, sun: 0, gone: 0, plate: [1, 1, 1, 1, 1], four: 1, fade: 1, window: { k: 0, dx: 0, dz: 0 } };
  /** p: s01's progress; q: s02's. Every letter wears its rendered surface; the I takes its picture off with the first scroll, and its
   *  own shadow leaves the photograph with it (gone). In s02 the sun goes down and the room sinks into the charcoal */
  function roomClaim(S, p, q = 0) {
    const R = ctx.reduce, G = ctx.gal, live = R ? (p > 0.1 ? 0 : 1) : 1 - seg(p, 0.02, 0.18);
    G.on = q < 0.62;
    G.fade = seg(q, 0.25, 0.6); G.sun = 1 - seg(q, 0, 0.4); G.gone = 1 - live; G.plate[2] = live;
    // the window's light on the live sheets; on the lone one, which floats above the pool, the beam rises with it and drifts
    const up = R ? (p > 0.1 ? 1 : 0) : 0.7 * seg(p, 0.02, 0.5) + 0.3 * seg(p, 1, 1.5);
    G.window.k = 1; G.window.dx = lerp(0, 0.62 + 0.10 * (p - 1.5), up); G.window.dz = lerp(0, 0.60, up);
    S.light('gallery', G.sun); S.light('galleryShade', 1 - G.sun);
    S.set('A.trans', lerp(0.42, 0.24, seg(q, 0.2, 0.6)));
  }
  ctx.heroCam = null; ctx.heroLetters = false; ctx.heroP = 0;
  const _hcT = new THREE.Vector3();
  ctx.heroPose = { pos: new THREE.Vector3(REST ? REST.xs[2] : 0, A4.h / 2 + HERO.rise, REST ? REST.zs[2] : 0), quat: new THREE.Quaternion() };
  function heroClaim(p) {
    const R = ctx.reduce, at = (k, e = ease.inOut) => (R ? (p > 0.1 ? 1 : 0) : e(seg(p, k[0], k[1], ease.linear)));
    ctx.heroLetters = true; ctx.heroP = p;
    {
      // folded, it hangs from its crease; facing the visitor, the front half stays put and the back half swings up behind it
      const o = ctx.heroL[2], turn = at(HERO.turn), pose = 1 - at([HERO.turn[1], HERO.turn[1] + 0.04]);
      Object.assign(o, { visible: p < HERO.own && !(R && p > 0.1), fold: 1 - at(HERO.open), pose, lift: HERO.rise * at(HERO.up) + (A4.h / 2) * (1 - pose),
        yaw: lerp(REST.yaws[2], -Math.PI / 2, turn), lean: 1 - turn, x: REST.xs[2], z: REST.zs[2] });
    }
    for (const i of [0, 1, 3, 4]) Object.assign(ctx.heroL[i], { visible: true, fold: 1, pose: 1, lift: 0, yaw: REST.yaws[i], lean: 1, x: REST.xs[i], z: REST.zs[i] });
  }

  /* ------------------------------------------------------------------ the s02 micrometer (bench.js) */
  // key, fade: its light and its fade in from the ground; open: mm between the jaws; px, py, lamp: the cursor, a little behind (apply)
  ctx.bench = { on: false, key: 0, fade: 0, open: 3.1, stackOn: false, px: 0, py: 0, lamp: 0 };
  ctx.rimOn = 0;
  ctx.eve = { on: false, fade: 0, px: 0, py: 0 };                            // s13b's evening room (evening.js); px, py: the cursor, a little behind
  ctx.hall = { on: false, fade: 0, wash: 0, x: 0, k: 0 };                   // s08 and s09's stage (theatre.js): wash = the whole row lit (s08); x, k = the follow spot, eased
  ctx.cur = { on: false, open: 0, up: 0, spot: 0 };                          // the curtain in front of it (curtain.js): drawn aside, out of the ground, the lamp on it
  ctx.wood = { on: false, fade: 0, dawn: 0, px: 0, py: 0 };                  // s14's birch wood (wood.js)
  ctx.tint = null;                                                        // the wall's paint: the page's ground, a moment behind it
  const _bp = new THREE.Vector3(), _be = new THREE.Vector3();
  ctx.desk = { on: false, fade: 0, lamp: 0, aim: 0 };                     // s03's desk (desk.js): in from the ground, its lamp, how far the key holds still over it
  // s12 (T24): the family portrait: on, its screen y (%), the chosen model (damped 0..2), the riffle (damped 0..1),
  // the callouts' screen points, and whether it still needs frames (the spot sliding, the riffle settling)
  // s12: the lineup's stack: the model it shows, its displayed count, the deal in progress (from -> to over t 0..1), the
  // Notebook Pro's binding (0..1), and whether it still needs frames
  // s08 (T34): the generations stage: on, its screen y (%), the cursor parallax (damped), each generation's light, the
  // balance's tilt, the labels' screen points, and whether it still needs frames
  ctx.gens = { on: false, was: false, y: 134, size: 130, px: 0, py: 0, px0: 0, py0: 0, lit: [0, 0, 0, 0, 0, 0, 0], tilt: 0, busy: false, up: 7, away: 0, load: 1, near: 0,
    dom: Array.from({ length: 7 }, () => ({ x: 0, y: 0 })), bal: { x: 0, y: 0 }, pans: { sheet: { x: 0, y: 0 }, jar: { x: 0, y: 0 } } };
  const _gp = new THREE.Vector3(), _gq = new THREE.Quaternion(), _gv = new THREE.Vector3(), _gw = new THREE.Vector3(), _gsc = {};
  ctx.lineup = { on: false, model: 'base', count: 1, from: 1, to: 1, t: 1, dur: 0.9, bind: 0, wrap: 0, busy: false };
  const _lq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), _lv = new THREE.Vector3();
  ctx.port = { on: false, y: 107, size: 100, sel: 0, rk: 0, t: 0, busy: false, px: 0, py: 0, dom: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }], hint: { x: 0, y: 0 }, ream: { x: 0, y: 0 } };
  const _pp = new THREE.Vector3(), _pq = new THREE.Quaternion(), _pv = new THREE.Vector3(), _psc = {};
  const _pf = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  ctx.shred = { on: false, drop: 0, pan: 0, hold: false, flow: false, words: 0, busy: false };      // s07b's shredder: down from above, how low it hangs, a page waiting, feeding, the words behind the strips
  ctx.ink = { on: false, S: null, lx: 0, ly: 0 };                           // s07's drop of ink (ink.js): the shot this frame, and the cursor, a little behind (apply)
  const _bq = new THREE.Quaternion();

  /* ------------------------------------------------------------------ claims, one per section (brief 2B) */
  const C = {
    s01(S, p) {
      const R = ctx.reduce;
      const h9 = R ? (p > 0.1 ? 1 : 0) : seg(p, HERO.own, 1.5);           // H9: the product stands free, the camera levels
      S.set('cam.floor', 0); S.set('cam.pitch', 0); S.set('cam.push', 0); S.set('cam.panY', 0);
      if (hero) {
        const C0 = hero.restCamera(size.aspect);
        // the I rises over the others: the camera eases back and up with it, the floor they lie on stays in view below
        const k7 = R ? 0 : ease.inOut(seg(p, 0.02, 0.56, ease.linear));
        if (k7 > 0) {
          const Fw = Math.max(C0.dist * 2 * Math.tan(C0.fov * DEG / 2), (HERO.rise + A4.h) / 0.55), dw = Fw / (2 * Math.tan(C0.fov * DEG / 2));
          _hcT.set(C0.target.x, lerp(C0.target.y, (0.885 - 0.5) * Fw, k7), C0.target.z);
          ctx.heroCam = { target: _hcT, dist: lerp(C0.dist, dw, k7), pitch: C0.pitch, fov: C0.fov };
        } else ctx.heroCam = C0;
        S.set('cam.hero', 1 - h9);
        heroClaim(p);
        // T6: the letters lean toward the cursor at rest (<= 3 deg, eased by the springs); the I glints as it passes
        const P = E.pointer, live = P.on && !R && p < 0.1 && E.intro.done;
        S.set('hero.lx', live ? P.nx : 0); S.set('hero.lon', live ? 1 : 0);
        S.set('hero.glint', live && Math.abs(P.nx) < 0.06 ? 1 : 0);
      }
      S.many('A.', { on: hero ? (p >= HERO.own || (R && p > 0.1) ? 1 : 0) : 1, op: 1, world: 1 - h9, x: 50, ...LONE, ...TILT });
      S.set('world.print', 0); S.set('world.shadow', 1);
      // backs and inner faces turned away from the key read as grey card: while the I turns, a soft, even fill (card5) joins the letters' key
      const fillB = R ? 0 : 0.4 * seg(p, 0.05, 0.3) * (1 - seg(p, 1.25, 1.5));
      const one = R ? (p > 0.1 ? 1 : 0) : seg(p, 0.45, 1.15);             // the letters open into flat sheets: their light turns to the lone sheet's
      if (gallery) roomClaim(S, p);
      else { S.light('letters', (1 - fillB) * (1 - one)); S.light('sheet', (1 - fillB) * one); S.light('card5', fillB); }
      S.setEnum('A.gen', 'h' + (E.regen.gen || 0));
    },
    s02(S, p) {
      // from the hero's end frame (10.3 H9): upright at (50, 58), then (50, 50), 52 vh%, a level camera. It turns edge-on while the
      // camera goes in to the micrometer below it and the lights come up; it sinks between the jaws, they close on 0.100 mm;
      // then all of it in reverse, and the second half of the turn
      const R = ctx.reduce, b = ctx.bench, P = E.pointer, flat = 1 - seg(p, 0.8, 1.5);
      const ry = kf(p, [[0.8, TILT.ry], [1.5, 90, ease.inOut], [2.65, 90], [3.4, 180, ease.inOut]]);
      const lift = LIFT * (1 - seg(p, 1.4, 1.72) + seg(p, 2.5, 2.8));
      S.set('cam.floor', 0); S.set('cam.pitch', 0); S.set('cam.push', 0);
      S.many('A.', { on: 1, op: 1, x: 50, y: kf(p, [[0, LONE.y], [0.7, 50, ease.inOut]]), size: kf(p, [[0, LONE.size], [0.7, 52, ease.inOut]]), rx: TILT.rx * flat, ry, rz: TILT.rz * flat,
        world: seg(p, 0.7, 0.8) * (1 - seg(p, 3.25, 3.35)), wx: BENCH_AT.x, wy: BENCH_AT.y + A4.h / 2 + lift, wz: BENCH_AT.z, wrx: -TILT.rx * flat, wry: ry, wrz: TILT.rz * flat });
      const go = R ? (p > 0.8 && p < 3 ? 1 : 0) : ease.inOut(seg(p, 0.78, 1.45, ease.linear)) * (1 - ease.inOut(seg(p, 2.65, 3.25, ease.linear)));
      S.many('shot.', { w: go, x: BENCH_AT.x + SHOT.at[0], y: BENCH_AT.y + SHOT.at[1], z: BENCH_AT.z + SHOT.at[2], sx: 50, sy: SHOT.sy, dist: SHOT.dist, pitch: SHOT.pitch + 1.2 * b.py, yaw: 2.6 * b.px });
      S.set('world.print', 0); S.set('world.shadow', 0);
      const k = seg(p, 0.7, 1.3);
      if (gallery && p < 0.62) roomClaim(S, 2, p);
      else { S.light(gallery ? 'galleryShade' : 'sheet', 1 - k); S.light('bench', k); }
      b.on = p > 0.6 && p < 3.12; b.fade = seg(p, 0.75, 1) * (1 - seg(p, 2.9, 3.12)); b.key = seg(p, 1.1, 1.6) * (1 - seg(p, 2.7, 3));
      b.open = lerp(3.1, 0.1, ease.inOut(seg(p, 1.75, 2.1, ease.linear)) * (1 - seg(p, 2.38, 2.5)));
      b.stackOn = p >= 1.7 && p < 2.6;
      if (b.on && !R && Math.abs((P.on ? P.nx : 0) - b.px) + Math.abs((P.on ? P.ny : 0) - b.py) + Math.abs((P.on ? 1 : 0) - b.lamp) > 0.004) ctx.loop = true;   // the lamp is still on its way to the cursor
      ctx.rimOn = p > 1.3 && p < 2.7 ? 1 : 0;
      S.setEnum('A.gen', 'h' + (E.regen.gen || 0));
    },
    s03(S, p) {
      const M = ctx.M, inn = seg(p, 0, 0.8), out = seg(p, 6.6, 7);     // 7 vh: the dark-mode coda 5.4-6.6 (Part 11)
      S.set('cam.pitch', -12 * inn * (1 - out));
      const R = E.regen;
      // The sheet comes down on the desk as its lamp goes on and lies there through the coda (it glows under the blacklight).
      // 5-5.4 vh the set pulls back, right of the coda's text column; 6.6-7 vh the sheet lifts off
      // and exits upwards while the room goes dark. Bd.* is where the desk has it lying (no entry/exit moves).
      const bx = M ? 50 : kf(p, [[5, 50], [5.4, 58]]), by = M ? 47 : kf(p, [[5, 59], [5.4, 58]]), bs = M ? 32 : kf(p, [[0.95, 40], [2.3, 64], [5, 64], [5.4, 41]]);      // the pencil is there: in on the sheet, so there is something to write on
      S.set('Bd.x', bx); S.set('Bd.y', by); S.set('Bd.size', bs);
      S.set('A.rest', 1 - inn * (1 - out));      // flat on the desk: its rest bow would sink the long edges into it (ry 180)
      const x = kf(p, [[6.6, bx], [7, 50]]);
      const y = kf(p, [[0, 50], [0.8, by], [6.6, by], [7, M ? -28 : -25]]);
      const sz = kf(p, [[0, 52], [0.8, bs], [6.6, bs], [7, M ? 24 : 30]]);
      S.many('A.', { on: R.hidden ? 0 : 1, op: R.fade, x: x - 60 * R.roll, y: y - 70 * (1 - R.drop) + 8 * R.roll, size: sz,
        rx: kf(p, [[0, 0], [0.8, 35], [6.6, 35], [7, 0]]) + 60 * R.roll, ry: 180, rz: 160 * R.roll, crumple: R.crumple,
        flutter: ctx.reduce ? 0 : 0.006 * (R.drop < 1 ? 1 : 0), paint: 1, curl: ctx.reduce ? 0 : E.think.curl });
      S.setEnum('A.paintFace', -1); S.setEnum('A.curlCorner', 'tr');
      const D = ctx.desk; D.on = true; D.fade = seg(p, 0.05, 0.5) * (1 - seg(p, 6.78, 6.98)); D.lamp = seg(p, 0.4, 0.85); D.aim = seg(p, 0.1, 0.7) * (1 - out);
      S.light('s03', 1);
      S.setEnum('A.gen', 'h' + (R.gen || 0));
    },
    s04(S, p) {
      const M = ctx.M;
      S.set('A.on', 0);
      // the numerals are painted on the wall across the frame; the camera pans down the wall to the line, then along it
      const pan = seg(p, 2.5, 3.2), off = 7 * seg(p, 3.2, 7.6, ease.linear);
      // the sun goes down along the line; then the plaster turns into s05's blueprint with the ground
      S.many('W.', { on: seg(p, 0, 0.12), d: LINE_D + WALL_GAP + 0.18 * seg(p, 7.6, 8), sun: off / 7 + seg(p, 7.3, 8), relief: 1 - 0.75 * seg(p, 7.3, 8), leaf: 1 - seg(p, 7.1, 7.7), grid: seg(p, 7.4, 8), text: p < 3.6 ? 1 : 0, burn: 0.8 * (1 - seg(p, 0, 0.5)) });
      S.set('N.y', 50 - 100 * pan);
      // the falling sheet (it becomes output 1 when the first peg catches it), always clear of the wall behind it
      S.many('F.', {
        on: 1, size: LINE_H,
        x: kf(p, [[0, M ? 58 : 70], [0.8, M ? 70 : 80], [1.6, M ? 42 : 53], [2.5, 46], [3.2, 50]]),   // on the right: clear of the heading
        y: ctx.reduce ? kf(p, [[0, 37], [3.2, 37]]) : kf(p, [[0, -30], [0.8, 40], [1.6, 52], [2.5, 70], [3.05, 45], [3.2, 44]]),
        dz: kf(p, [[0, 0.16], [0.8, 0.18], [1.6, 0.12], [2.3, 0.08], [3.05, 0.06], [3.2, 0]]),      // the line rises behind it, up to its top edge
        rx: ctx.reduce ? 0 : kf(p, [[0, -25], [0.8, 18], [1.6, -20], [2.5, 12], [3.2, 0]]),
        ry: ctx.reduce ? 0 : kf(p, [[0, -30], [0.8, 24], [1.6, -26], [2.5, 10], [3.2, 0]]),
        rz: ctx.reduce ? 0 : kf(p, [[0, 14], [0.8, -12], [1.6, 10], [2.5, -6], [3.2, 0]]),
      });
      if (ctx.reduce) S.set('F.on', p > 2.4 ? 1 : 0);
      S.set('O.catch', ctx.reduce ? 1 : seg(p, 2.95, 3.2));
      S.many('O.', { on: p > 2.35 ? 1 : 0, line: seg(p, 2.4, 2.8), lineY: 18 + 100 * (1 - pan) - 56 * seg(p, 7.6, 8),   // out of the frame by the hand-over
        offset: off, drop: seg(p, 7.6, 8) });
      const k = seg(p, 7.3, 8); S.light('noon', (1 - off / 7) * (1 - k)); S.light('dusk', off / 7 * (1 - k)); S.light('s05', k);
      S.setEnum('A.gen', 's04');
    },
    s05(S, p) {
      const M = ctx.M, T = E.tear;
      // the dropped output becomes the hero sheet; it settles, folds in half, unfolds; then the tears
      const fresh = p >= 4.4, d = seg(p, 4.4, 5, (x) => 1 - (1 - x) ** 1.5), L = leaf(ctx.reduce ? 1 : d, 1.25), air = 1 - (ctx.reduce ? 1 : d);      // the next one comes down as paper does
      S.many('A.', { on: 1, op: 1, x: !fresh ? 50 : (M ? 50 : 70) + 9 * L.side * air,
        y: !fresh ? kf(p, [[0, 60], [0.4, 49], [1.6, 49], [1.9, 52]]) : lerp(-34, M ? 17 : 45, d) - 5 * L.rise * air,
        size: !fresh ? kf(p, [[0, 40], [0.4, M ? 40 : 46]]) : (M ? 19 : 38), ry: !fresh ? 0 : -18 + 26 * L.side * air, rx: !fresh ? 0 : 42 * L.tilt * air, rz: !fresh ? 0 : 14 * L.tilt * air,
        halving: kf(p, [[0.6, 0], [1.05, 1, ease.inOut], [1.2, 1], [1.6, 0, ease.inOut]]),
        creaseMid: !fresh && p > 1.25 ? 1 : 0 });
      S.set('O.on', 0); S.set('F.on', 0);
      S.setEnum('A.gen', !fresh ? 't' : 'f' + (E.arena.genA || 0));
      const p1 = Math.max(T.p1, seg(p, 1.95, 2.4, ease.linear));
      const s1 = Math.max(T.split1, seg(p, 2.4, 2.75));
      const p2 = s1 > 0.98 ? Math.max(T.p2, seg(p, 2.95, 3.4, ease.linear)) : 0;
      const s2 = p2 >= 1 ? Math.max(T.split2, seg(p, 3.4, 3.75)) : 0;
      const live = !fresh && p > 1.6;
      Object.assign(ctx.tear, { p1: live ? p1 : 0, s1: live ? s1 : 0, p2: live ? p2 : 0, s2: live ? s2 : 0, live, fall: seg(p, 4.05, 4.4) });
      S.many('T.', { on: live && p1 > 0 ? 1 : 0, p1: live ? p1 : 0, p2: live ? p2 : 0, split1: live ? s1 : 0, split2: live ? s2 : 0, fall: seg(p, 4.05, 4.4) });
      S.setEnum('T.line', !live ? 0 : p1 < 1 ? 1 : (p2 < 1 && s1 > 0.98) ? 2 : (s2 > 0.98 ? 3 : 0));
      S.setEnum('D.mode', p < 0.15 || p > 1.6 ? 'none' : (p > 0.75 && p < 1.3 ? 'fold' : 'a4'));
      ctx.wall.want = p >= 0.12 && p < 4.35 && S.w > 0.5 ? 1 : 0; ctx.conf.on = true;
      const next = seg(p, 4.2, 4.9); S.many('W.', { on: 1, d: LINE_D + 0.06 + 0.22 * (1 - seg(p, 0, 0.4)) + 0.22 * next, relief: 0.25 + 0.3 * next, grid: 1 - next, sun: 2 + next, blind: seg(p, 4.6, 5) * (ctx.M ? 0 : 1) });
      S.light('s05', 1 - next); S.light('blinds', next);
    },
    s06(S, p) {
      const M = ctx.M, c = E.cues, end = seg(p, 3.3, 4);
      // T28: from v2.0 (Watermarks, the fifth entry) the cursor is a lamp behind the sheet; the old global watermark blend
      // stays only for visitors without a pointer and in reduced motion (mouse effects off, brief 12)
      const Pr = ctx.print, Tq = ctx.torch, lamp = !!FEATURES.torch && !ctx.reduce && E.pointer.on;
      Pr.on = !M && !ctx.reduce && !!printer && p < 3.95; ctx.conf.on = true;
      Pr.f = E.print ? E.print.f : 0;
      // it rises into frame from below once the heading has moved up (its strip would run through it) and sinks away as
      // the section ends (no pop-in); the first entries are already on the strip when it arrives
      Pr.rise = 1 - seg(p, 0.15, 0.75, ease.inOut) + seg(p, 3.3, 3.95, ease.in);
      Tq.want = lamp && (E.print ? E.print.f : 0) >= 3.5 && end < 0.5;
      if (Tq.want || Tq.k > 0.002) ctx.loop = true;
      const wm = lamp ? 0 : (c.wm || 0);
      S.many('A.', { on: 1, op: 1,
        x: lerp(M ? 50 : 70 + 3 * (c.drift || 0), 50, end), y: lerp(M ? 17 : 45, 50, end), size: lerp(M ? 19 : 38, 46, end),   // clear of the desk; T30: s06b's 46 vh%
        ry: kf(p, [[0, -18], [3.3, 18, ease.linear], [4, 0]]), rx: 0, rz: 0,
        bend: 1.5 * (1 - end), map: c.map || 0, wm });
      const dbl = c.double || 0;
      S.many('B.', { on: dbl > 0.02 ? 1 : 0, op: 1, x: (M ? 50 : 70) + 15 * dbl + (M ? 0 : 3 * (c.drift || 0)), y: M ? 17 : 45,
        size: M ? 19 : 38, ry: kf(p, [[0, -18], [3.3, 18, ease.linear]]), dz: -0.03, rx: 0, rz: 0, bend: 1.5 });
      S.setEnum('D.mode', (c.dims || 0) > 0.5 && end < 0.5 ? 'a4' : 'none');
      const eve = 1 - seg(p, 3.1, 3.8); S.many('W.', { on: 1, d: lerp(1.5, LINE_D + 0.035, end), relief: 0.55, sun: 2 + eve, blind: M ? 0 : eve });
      S.light('blinds', eve * (1 - wm)); S.light('s06b', (1 - eve) * (1 - wm)); if (wm) S.light('s06v2', wm);
      S.setEnum('A.gen', 'f' + (E.arena.genA || 0)); S.setEnum('B.gen', 'b');
    },
    s06b(S, p) {
      // T30: the crease pattern. The sheet face-on at (50, 50), 46 vh%, flat (no bend, plane, halving, folds or curl: the
      // relief composes on a flat sheet); 0.1 -> 1.1 vh its fold lines draw and pre-crease it; 1.1 -> 1.5 they relax and
      // the s07 dolly starts (46 -> 60 vh%, where s07 picks it up)
      const R = ctx.reduce, Rf = ctx.relief, Pq = E.pointer;
      S.many('A.', { on: 1, op: 1, x: 50, y: 50, size: lerp(46, 60, R ? 0 : seg(p, 1.1, 1.5, ease.in)), rx: 0, ry: 0, rz: 0, bend: 0 });
      S.setEnum('A.gen', 'f' + (E.arena.genA || 0));
      S.light('s06b', 1); S.many('W.', { on: 1, d: LINE_D + 0.035, relief: 0.55 });
      Rf.on = true; Rf.p = p;
      const moved = Pq.on && (Pq.x !== Rf.qx || Pq.y !== Rf.qy); Rf.qx = Pq.x; Rf.qy = Pq.y;
      if (relief && (moved || Rf.busy)) ctx.loop = true;
    },
    s07(S, p) {
      const R = ctx.reduce;
      const dolly = R ? (p > 0.6 ? 1 : 0) : seg(p, 0, 1.2, ease.inOut), back = R ? (p > 4.6 ? 1 : 0) : seg(p, 4.62, 5.15, ease.out), far = ctx.M || !shred;
      // 2-4.8 vh: the drop has a camera of its own (ink.js), which leaves from the sheet's view and ends inside the drop; the calm
      // version shows two stills, the splash in the air and the soaked paper
      const K = ctx.ink; K.S = R ? { ...inkShot(p < 3.3 ? 2.84 : 4.1), alpha: 1 } : inkShot(p);
      K.on = !!ink && ink.ready && (R ? p > 2.4 && p < 4.6 : K.S.on);
      if (K.on && !R && p > 2.06) ctx.loop = true;
      ctx.s07 = p < 0.6 ? 0 : p < 2.4 ? 1 : p < 3.3 ? 2 : p < 4.6 ? 3 : 4;      // the reduced-motion cross-dissolve steps
      if (p < 1) S.many('W.', { on: 1, d: LINE_D + 0.035, relief: 0.55 });      // the wall stays behind the sheet until it fills the window
      if (p < 4.6) S.many('A.', { on: K.on && K.S.alpha > 0.999 ? 0 : 1, op: 1, x: 50 - (E.loupe.x - 0.5) * 8 * seg(p, 1.2, 1.4), y: 50, size: lerp(60, 420, dolly), rx: 0, ry: 0, rz: 0, macro: seg(p, 0.6, 1.2), dot: 0, trans: 0.24 });
      else S.many('A.', { on: back > 0 ? 1 : 0, op: 1, x: 50, y: lerp(128, ctx.M ? 26 : far ? 32 : 50, back), size: ctx.M ? 22 : far ? 30 : 62, rx: lerp(40, 5, back), ry: far ? 0 : lerp(-44, 1, back), rz: lerp(-14, 1.5, back), macro: 0, dot: 1, bend: 4, trans: 0.3 });      // and out of the ink rises a white sheet, in a light low on the left
      S.set('cam.fov', R ? (p < 0.6 || p > 4.6 ? 30 : 22) : kf(p, [[0, 30], [1.2, 22], [2.1, 22], [2.3, 30]]));
      S.set('bg.ink', p >= 4.4 ? 1 : 0); S.set('bg.grad', seg(p, 4.6, 5)); S.setEnum('ground', p >= 4.4 ? 'ink' : 'paper');
      const toInk = seg(p, 4.3, 4.7);
      S.light('s07', 1 - toInk); S.light('s06b', 0.62 * toInk); S.light('s08', 0.38 * toInk);
      S.setEnum('A.gen', 'f' + (E.arena.genA || 0));
    },
    s07b(S, p) {
      // the sheet goes up and comes back down with the headline on it, to wait at the shredder's slot (hold); then it goes in, all the others after it,
      // and the view sinks with them (pan) to where the strips fall; at the end the last ones are gone and the words stand free
      const live = !!shred && !ctx.M, up = seg(p, 0.26, 0.62, ease.linear), Sh = ctx.shred;
      S.many('A.', { on: live && up > 0.99 ? 0 : 1, op: 1, x: 50, y: live ? lerp(50, -48, ease.in(up)) : 32, size: live ? 62 : 30, rx: 5, ry: live ? lerp(1, 13, seg(p, 0, 0.62)) : 0, rz: 1.5, macro: 0, dot: 1, bend: 4, trans: 0.3 });
      p -= 0.3;                                                          // the shredder's own time
      Sh.on = live && p > 0.04 && p < 3.0; Sh.drop = seg(p, 0.12, 0.45, ease.out) * (1 - seg(p, 2.65, 2.98, ease.in)); Sh.words = p > 0.9 ? 1 - seg(p, 2.65, 2.9) : 0; Sh.free = ctx.reduce || p > 2.42;
      Sh.hold = p > 0.3 && p < 2.42 && !ctx.reduce; Sh.flow = Sh.on && !ctx.reduce && p > 0.92 && p < 2.42; Sh.pan = ctx.reduce ? 0 : -0.205 * (1 - seg(p, 0.86, 1.4, ease.inOut));
      if (Sh.on && !ctx.reduce && (Sh.flow || Sh.busy)) ctx.loop = true;
      S.set('cam.fov', 30); S.set('bg.ink', 1); S.set('bg.grad', 1 - seg(p, 2.6, 3.0)); S.setEnum('ground', 'ink');
      S.light('s06b', 0.62); S.light('s08', 0.38); S.setEnum('A.gen', 'f' + (E.arena.genA || 0));
    },
    s08(S, p) {
      const M = ctx.M;
      if (!M && gens) {
        // T34: the curtain comes up out of the dark, closed, and is drawn aside: the generations stand on the stage; it holds
        // while the callouts step (0.6-2 vh); the sheet comes back in s09, from below with the cast
        const G = ctx.gens, up = seg(p, 0, 0.55);
        S.many('A.', { on: !shred && up < 0.99 ? 1 : 0, op: 1, x: 50, y: lerp(32, -34, ease.in(up)), size: 30, ry: 0, rx: 0, rz: 0, dot: 1, trans: 0.36 });
        G.on = p > (curtain && !ctx.reduce ? 0.12 : 0.02) && p < 2.98;
        // the row stands on the boards, 0.36 m below the eye (theatre.py), as close as the window is wide
        G.size = Math.min(158, 76 * size.aspect); const foot = 50 + 0.36 / (2.1 / (G.size / 100)) * 100;
        G.y = p > 2 ? foot - 100 * (p - 2) : curtain ? foot : lerp(134, foot, ease.out(seg(p, 0.05, 0.65)));
        // the figures act: the seven are lit one by one; a quarter of them leaves; then a closer look at the scales, where a sheet comes down
        const R = ctx.reduce; Object.assign(G, { up: R ? 7 : 7 * seg(p, 0.6, 1.08, ease.linear), away: seg(p, 1.17, 1.42, ease.linear), load: R ? 1 : seg(p, 1.7, 1.83, ease.linear), near: R ? 0 : smooth(seg(p, 1.6, 1.75, ease.linear)) * (1 - smooth(seg(p, 1.91, 2, ease.linear))) });
        if (curtain) Object.assign(ctx.cur, { on: true, open: ctx.reduce ? 1 : seg(p, 0.2, 0.86, ease.linear), up: seg(p, 0, ctx.reduce ? 0.45 : 0.16), spot: ctx.reduce ? 0 : seg(p, 0.04, 0.2) * (1 - seg(p, 0.34, 0.62)) });
        Object.assign(ctx.hall, { on: true, fade: seg(p, 0, curtain && !ctx.reduce ? 0.16 : 0.45), wash: seg(p, 0.3, 0.8) * (1 - seg(p, 2.5, 3)) });
        if (G.on && (G.busy || E.pointer.x !== G.px0 || E.pointer.y !== G.py0)) ctx.loop = true;
        G.px0 = E.pointer.x; G.py0 = E.pointer.y;
        S.set('bg.ink', 1); S.setEnum('ground', 'ink');
        S.light('s08', 1);
        S.setEnum('A.gen', 'f' + (E.arena.genA || 0));
        return;
      }
      // phones: the copy and cards scroll through the middle of the screen, so the sheet steps out of their way
      const y = M ? kf(p, [[0, 26], [0.5, 24], [0.95, -30], [2.4, -30], [3, 52]]) : kf(p, [[0, 32], [2.4, 30], [3, 50]]);
      S.many('A.', { on: 1, op: 1, x: 50, y, size: M ? kf(p, [[0, 22], [2.4, 18]]) : kf(p, [[0, 30], [2.4, 30], [3, 34]]),
        ry: -20 + 40 * seg(p, 0, 3, ease.linear), rx: 0, rz: 0, dot: 1, trans: 0.36,
        bend: ctx.reduce ? 1.5 : 1.5 + 0.5 * Math.sin(ctx.time * Math.PI / 3) });
      S.set('bg.ink', 1); S.setEnum('ground', 'ink');
      S.light('s08', 1);
      S.setEnum('A.gen', 'f' + (E.arena.genA || 0));
    },
    s09(S, p) {
      const M = ctx.M, mv = seg(p, 3.6, 4), sz = 30, stand = 50 + sz * (0.36 / A4.h - 0.5);      // it stands on the stage's floor, 0.36 m under the eye, a little curved, as a sheet does that stands by itself
      const yM = kf(p, [[0, 52], [0.35, 52], [0.8, -30], [3.4, -30], [4, 46]]);
      const eA = !M && ring ? ring.pose('A', _eA, view()) : null;    // it lands on its stool in the ring (s10)
      S.many('A.', { on: 1, op: 1, x: lerp(50, eA ? eA.x : M ? 28 : 35, mv), y: M ? yM : lerp(lerp(134, stand, smooth(seg(p, 0, 0.6))), eA ? eA.y : 50, mv),   // up with the cast
        size: M ? kf(p, [[0, 18], [3.4, 18], [4, 24]]) : lerp(sz, eA ? eA.size : 40, mv),
        ry: lerp(15 * Math.sin(p * 1.7), eA ? eA.ry : 0, mv), bend: M ? 0 : 5.5 * (1 - mv), rx: eA ? eA.rx * mv : 0, rz: eA ? eA.rz * mv : 0, dot: 1, dogEar: (E.cues.dogEar || 0) * (1 - mv),
        creaseDog: E.cues.dogEarSeen && p > 3.7 ? 1 : 0 });
      S.setEnum('A.curlCorner', 'tr');
      // T19: the office after hours. The six standees rise into the room below the sheet (0-0.6 vh) and leave at the
      // end; one quote at a time from 0.55 vh, one per 0.55 vh (brief: without a pointer they play in order); the
      // pointer's standee takes the focus (apply)
      const Rv = ctx.revs;
      Rv.on = !M && !!reviews && p < (curtain && !ctx.reduce ? 3.79 : 3.98);                     // until the curtain has closed on them
      Rv.enter = smooth(seg(p, 0, 0.6)); Rv.exit = smooth(curtain ? seg(p, 3.8, 3.95) : seg(p, 3.5, 3.95));
      Rv.cur = p < 0.55 ? -1 : Math.min(5, Math.floor((p - 0.55) / 0.55));
      Rv.show = Rv.on && Rv.hover >= 0 ? Rv.hover : Rv.cur;
      Rv.moved = E.pointer.on && (E.pointer.x !== Rv.qx || E.pointer.y !== Rv.qy); Rv.qx = E.pointer.x; Rv.qy = E.pointer.y;
      if (Rv.on && (Rv.moved || Rv.busy > 0)) ctx.loop = true;
      Object.assign(ctx.hall, { on: true, fade: 1 - seg(p, curtain ? 3.82 : 3.6, 3.98), wash: 0 });
      if (curtain && !M) Object.assign(ctx.cur, { on: p < 3.99, open: ctx.reduce ? 1 : 1 - seg(p, 3.3, 3.76, ease.linear), up: 1 - seg(p, 3.82, 3.98), spot: ctx.reduce ? 0 : seg(p, 3.56, 3.72) });      // and closes on them all
      S.set('bg.grad', 1);
      S.set('bg.ink', 1); S.setEnum('ground', 'ink');
      S.light('s09', 1);
      S.setEnum('A.gen', 'f' + (E.arena.genA || 0));
    },
    s10(S, p) {
      const M = ctx.M, V = E.arena, exit = seg(p, 1.9, 2.3), out = seg(p, 1.6, 1.95, ease.in);
      // brief: (35 | 65, 50), 40 vh%; on a short screen the pair shrinks and drops just enough to clear the header
      // (its bottom edge, measured by ui.js) and keep above the RESPONSE labels at 72 %
      const top = (E.layout.s10Top || 0) + 2;
      const sz = M ? 24 : clamp(70 - top, 28, 40), sy = M ? 46 : Math.max(50, top + sz / 2);
      const Ar = ctx.arena;
      Ar.on = !M && !!ring && p < 2.98; Ar.fade = seg(p, 0, 0.22); Ar.out = exit; Ar.a = p > 0.12; Ar.b = p > 0.42;      // each corner's lamp comes on with its sheet
      if (Ar.on && !ctx.reduce) ctx.loop = true;                      // the cranes breathe and follow the cursor
      const win = V.winner || 'A', inB = seg(p, 0.02, 0.42, ease.out);
      const pose = (who) => {
        const isLoser = V.loser === who, isA = who === 'A', o = isA ? _eA : _eB;
        if (!M && ring) {
          ring.pose(who, o, view());
          if (who === win) o.y = lerp(o.y, -32, exit); else { const f = ring.pose(who + 'out', _eO, view()); for (const k of ['x', 'y', 'size', 'rx', 'ry', 'rz']) o[k] = lerp(o[k], f[k], out); }      // one goes up, the other is counted out
        } else Object.assign(o, { x: isA ? (M ? 28 : 35) : (M ? 72 : 65), y: sy, size: sz, rx: 0, ry: 0, rz: 0 }, who === win ? { y: lerp(sy, -32, exit) } : { x: lerp(isA ? 35 : 65, 135, exit) });
        let { x, y, rx, rz } = o;
        if (!isA && inB < 1) { x = lerp(116, x, inB); y -= 26 * Math.sin(Math.PI * inB); rz -= 24 * (1 - inB); }                // B comes in over the ropes
        if (isLoser) { y += 70 * V.roll - 75 * (1 - V.drop); x += 6 * V.roll; }
        return { x, y, size: o.size, rx: rx + 10 * V.bow + (isLoser ? 50 * V.roll : 0), ry: o.ry, rz: rz + (isLoser ? 120 * V.roll : 0), crumple: isLoser ? V.crumple : 0, op: isLoser ? V.fade : 1 };
      };
      const a = pose('A'), b = pose('B');
      S.many('A.', { on: V.loser === 'A' && V.hidden ? 0 : 1, ...a, bend: 4.2, dot: 1, creaseDog: E.cues.dogEarSeen ? 1 : 0 });
      S.many('B.', { on: (V.loser === 'B' && V.hidden) || p < 0.02 ? 0 : 1, ...b, bend: 4.2 });
      S.setEnum('A.gen', 'f' + (V.genA || 0)); S.setEnum('B.gen', 'b' + (V.genB || 0));
      S.set('bg.ink', p < 2.96 ? 1 : 0);
      S.set('bg.grad', p < 2.9 ? 1 : 0);
      S.setEnum('ground', p < 2.9 ? 'ink' : 'paper');
      S.light('s10', 1);
    },
    s11(S, p) {
      const M = ctx.M, out = seg(p, 6.1, 6.8);   // the lineup's sheet comes down while the cards lift away
      S.many('A.', { on: 1, op: 1, x: lerp(50, M ? 50 : 62, out), y: lerp(M ? 9 : -20, M ? 64 : 52, out), size: lerp(M ? 12 : 22, M ? 26 : 44, out),
        ry: ctx.reduce ? 0 : 25 * Math.sin(p * 0.9) * (1 - out), rx: lerp(8, -8, out), rz: 0, dot: 1, creaseDog: E.cues.dogEarSeen ? 1 : 0 });
      S.setEnum('A.gen', 'f' + (E.arena.genA || 0));
      S.light('s11', 1);
    },
    s12(S, p) {
      const M = ctx.M;
      // the lineup is all A4 (3.13): the dimension lines always read 210 x 297 (fresh-eyes #6); the models add
      // sheets, not size (the stacks and the passive preview at 0.8 / 1.4 / 2.0 vh are T24)
      const choice = 'A4';
      // T24: the lineup's sheet leaves upwards (2.3-2.8 vh) as the family portrait rises in with the comparison table
      // alone, large (2.3-2.95); it holds, and leaves upwards as the table comes up from below (3.35-3.9), all of it in the picture
      const away = seg(p, 2.3, 2.8);
      // the lineup's stack grows behind the sheet (apply): as it does, the sheet turns 12 deg so its bound side reads, and
      // for the ream the camera eases back 8 % and tilts down 6 deg so the top and the side of the 5 cm block both read
      const Lu = ctx.lineup, grow = clamp((Lu.count - 1) / 79), ream = clamp((Lu.count - 80) / 420);
      Lu.on = !M && away < 0.995;
      if (Lu.busy) ctx.loop = true;
      S.many('A.', { on: away < 0.995 ? 1 : 0, op: 1, x: M ? 50 : 62, y: lerp(M ? 64 : 52, -36, ease.in(away)), size: lerp(lerp(M ? 26 : 54, M ? 40.5 : 48, ream), 36, away),
        rx: -8 - 6 * ream, ry: M ? 12 * grow : lerp(-15, 12, grow), rz: 0, bend: 2.4 * (1 - grow), rest: 1 - ream, scale: SIZE_SCALE[choice], dot: 1, creaseDog: E.cues.dogEarSeen ? 1 : 0 });
      ctx.sizeChoice = choice;
      S.setEnum('D.mode', away < 0.1 ? 'size' : 'none');
      const P = ctx.port, Pq = E.pointer;
      P.on = !M && p > 2.28 && p < 3.95; P.size = Math.min(152, 78 * size.aspect);
      P.y = 53 + 92 * (1 - seg(p, 2.3, 2.95)) - 108 * seg(p, 3.35, 3.9, ease.in);
      if (P.on && (P.busy || Pq.x !== P.px || Pq.y !== P.py)) ctx.loop = true;   // the riffle and the light need frames
      P.px = Pq.x; P.py = Pq.y;
      S.setEnum('A.gen', 'f' + (E.arena.genA || 0));
      S.light('s12', 1); S.many('W.', { on: 1, d: 1.10 + 0.08 * ream, sun: 4 });
    },
    s13(S, p, s) {
      S.many('A.', { on: 0, y: -40 });
      // the rest of the article is on a page of its own, which covers the window; when its foot comes into view the evening room is behind
      // it (a cut, out of sight). Until then the printout, in the print room's neutral key (studio white: a warm key turns the pages cream, #24)
      const left = s.raw - (s.h - 1);
      if (left > 0) { S.setEnum('cut', 'room'); cleanClaim(S, 1, left > 0.45); S.light('evening', 1); }
      else { if (printout && !ctx.reduce) printClaim(S); S.light('s12', 1); }
      S.setEnum('A.gen', 's13');
    },
    s13b(S, p) {
      // the debris lands from the start, and the sheet still in use sinks towards the bin like a leaf; a draught takes it away again
      // before it gets there (glide). 0.85 -> 1.08 vh the camera lifts back to the stage, where it comes down between the trees
      const lift = seg(p, 0.85, 1.08), k = seg(p, -0.15, 0.95, ease.linear), G = ctx.glide;
      cleanClaim(S, 1 - smooth(lift), true); if (lift < 1) S.setEnum('cut', 'room');
      G.on = !!cleanup && !ctx.reduce && k > 0 && k < 1; G.k = k;
      if (G.on) { ctx.loop = true; S.many('A.', { on: 1, op: 1, bend: 4.5 + 2.5 * Math.sin(k * 15 + E.time * 1.1), trans: 0.3, paint: 1, dot: 1, rest: 1 }); S.setEnum('A.gen', 's13b'); }
      else { S.many('A.', { on: 0, x: 50, y: -45, size: 46, plane: 0 }); S.setEnum('A.gen', 's14'); }
      S.setEnum('A.paintFace', -1);
      const gone = seg(lift, 0.6, 1); S.light('evening', 1 - gone); if (gone > 0) S.light('predawn', gone);
      if (p > 1.05) Object.assign(ctx.wood, { on: true, fade: seg(p, 1.05, 1.4), dawn: 0 });          // s14's wood comes up out of the dusk (its own time runs from 1.25)
    },
    s14(S, p) {
      const M = ctx.M, Rl = E.release, R = ctx.reduce;
      // it comes down between the trees (0 -> 0.6). Scroll-scrubbed release (brief 10.3 E4): the fold 1.5 -> 2.1, its nose tipping away
      // from the visitor, then the flight (flight.js) 2.1 -> 3.3; the footer rises from 3.4 (the section's length less a screen)
      const plane = Math.max(Rl.plane, R ? (p > 2.3 ? 7 : p > 2 ? 3.5 : 0) : 7 * seg(p, 1.5, 2.1, ease.linear));
      const fly = R ? 0 : Math.max(Rl.fly, seg(p, 2.1, 3.3, (x) => x ** 1.25)), down = R ? 1 : seg(p, -0.1, 0.62, (x) => 1 - (1 - x) ** 1.5), L = leaf(down, 1.25), air = 1 - down;
      const fade = R ? Math.min(Rl.fade, 1 - seg(p, 2.5, 2.8)) : 1, tip = smooth(clamp((plane - 5) / 2));
      Object.assign(ctx.rel, { plane, fly, fade });
      S.many('A.', { on: fly < 0.995 && fade > 0.01 ? 1 : 0, op: fade * (1 - seg(fly, 0.93, 0.99)),      // the sun swallows it
        x: 50 + 17 * L.side * air, y: lerp(-32, M ? 47 : 48, down) - 8 * L.rise * air, size: (M ? 32 : 46) * (1 + 0.2 * clamp(plane / 3)),
        rx: 60 * tip + 44 * air ** 0.6 * L.rise, ry: 180 - dartTurn(plane) + 24 * L.side * air, rz: 34 * air ** 0.6 * L.tilt,      // rx: the nose, away from the visitor and up; ry: closing
        plane, bend: ((R ? 2 : 2 + 0.7 * Math.sin(ctx.time * 0.9)) + 3 * air) * (1 - clamp(plane * 8)), trans: lerp(0.24, 0.62, clamp(plane / 5)), paint: 1, dot: 1, creaseDog: E.cues.dogEarSeen ? 1 : 0 });
      S.setEnum('A.paintFace', -1);
      S.set('P.fly', fly);
      flockClaim();
      const day = Math.max(0.58 * seg(p, 0.1, 1.6) + 0.42 * seg(p, 1.9, 2.8), Rl.fly); Object.assign(ctx.wood, { on: true, fade: seg(p, -0.2, 0.15), dawn: day });   // the sun comes up with the scroll, all of it once the headline has gone
      S.light('predawn', 1 - day); S.light('dawn', day);
      S.setEnum('A.gen', 's14');
    },
    s15(S) { S.set('A.on', 0); Object.assign(ctx.wood, { on: true, fade: 1, dawn: 1 }); S.light('dawn', 1); S.setEnum('A.gen', 's15'); flockClaim(); },
  };

  /* ------------------------------------------------------------------ per-frame: claim → resolve */
  const _eA = {}, _eB = {}, _eO = {}, _view = { tan: 0, aspect: 0 };
  /** the stage camera as the ring needs it (ring.js) */
  function view() { _view.tan = Math.tan(camera.fov * DEG / 2); _view.aspect = size.aspect; return _view; }

  /* s13/s13b (T37): the cleanup's shot at weight w; drip: the debris may start landing */
  function cleanClaim(S, w, drip) {
    if (!cleanup) return;                           // no cleanup (FEATURES.cleanup off, or not built yet): the stage camera
    S.many('shot.', { w, ...EVENING, yaw: 3 * ctx.eve.px, pitch: EVENING.pitch + 1.2 * ctx.eve.py }); Object.assign(ctx.eve, { on: true, fade: w });
    const C = ctx.clean, Pq = E.pointer, on = !!cleanup && w > 0.02;
    C.on = C.on || on;                              // s13 and s13b may both claim it in their blend window
    if (!on) return;
    if (drip) C.drip = true;
    C.moved = Pq.on && (Pq.x !== C.qx || Pq.y !== C.qy); C.qx = Pq.x; C.qy = Pq.y;
    const pending = C.drip && (C.i < E.session.debris.length || (!C.plane && E.release.done));
    if (pending || C.busy > 0 || C.moved) ctx.loop = true;
  }

  /* s13 (T36): the printout shot. The band's centre on screen comes from the page's own scroll each frame (no lag
     behind the DOM); frames run while the pointer moves, a corner eases or the viewer turns (busy: set in apply) */
  function printClaim(S) {
    S.set('pr.w', 1);
    const P = ctx.pr, L = E.layout.s13, Pq = E.pointer;
    P.on = true;
    P.sy = L ? clamp(((L.y - window.scrollY) / size.h) * 100, PRINT.syMin, PRINT.syMax) : 50;
    const moved = Pq.on && (Pq.x !== P.qx || Pq.y !== P.qy); P.qx = Pq.x; P.qy = Pq.y;
    if (moved || P.busy) ctx.loop = true;
  }

  /* s14 (T38): after your plane leaves, the flock crosses the far sky (none in reduced motion: brief 12) */
  function flockClaim() {
    const Fk = ctx.flock;
    Fk.on = !!flock && !ctx.reduce && E.release.done;
    if (Fk.on && (Fk.flying || !Fk.launched)) ctx.loop = true;
  }

  function claim(secs, frame) {
    ctx.M = size.w <= 600 || size.aspect <= 0.8;      // the stacked layout: the same test as the CSS media query
    ctx.heroLetters = false; ctx.glide.on = false; ctx.rel.fly = 0; ctx.bench.on = false; ctx.rimOn = 0; ctx.desk.on = false; ctx.port.on = false; ctx.lineup.on = false; ctx.gens.on = false; ctx.flock.on = false; ctx.clean.on = false; ctx.ink.on = false; ctx.shred.on = false; ctx.gal.on = false; ctx.pr.on = false; ctx.revs.on = false; ctx.arena.on = false; ctx.print.on = false; ctx.torch.want = false;
    ctx.reduce = frame.reduce;
    ctx.time = E.time;
    ctx.loop = false;
    ctx.wall.want = 0; ctx.conf.on = false; ctx.relief.on = false; ctx.wood.on = false; ctx.hall.on = false; ctx.cur.on = false; ctx.eve.on = false;
    state.reset();
    let total = 0;
    for (const s of secs) {
      if (s.w <= 0) continue;
      state.w = s.w; total += s.w;
      if (LOOPED.has(s.key) && !ctx.reduce) ctx.loop = true;
      const fn = C[s.key];
      if (fn) fn(state, s.p, s);
    }
    if (ctx.pr.live && ctx.pr.busy && !ctx.reduce) ctx.loop = true;   // T36: a corner or the viewer still easing (set in apply)
    if (ctx.wall.busy || ctx.conf.busy) ctx.loop = true;           // T32: the wall's fade, the confetti in the air
    state.resolve(total);
  }

  /* ------------------------------------------------------------------ apply the damped state to the scene */
  const _pos = new THREE.Vector3(), _q = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _wp = new THREE.Vector3();
  const _e = new THREE.Euler(), _m = new THREE.Matrix4(), _mi = new THREE.Matrix4(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
  const g = (n) => springs.get(n);
  const _fa = new THREE.Vector3(), _fb = new THREE.Vector3(), _fc = new THREE.Vector3(), _fp = new THREE.Vector3(), _fm = new THREE.Matrix4(), _fq = new THREE.Quaternion();
  const _shot = new THREE.Vector3(), _ca = new THREE.Vector3(), _cd = new THREE.Vector3();
  const _rv = new THREE.Vector3(), _rl = new THREE.Vector3(), _rd = new THREE.Vector3(), _rn = new THREE.Vector2(), _ray = new THREE.Raycaster();
  const _tv = new THREE.Vector3(), _tw = new THREE.Vector3(), _tq = new THREE.Quaternion(), _te = new THREE.Euler();   // s06 printer / torch
  /** the world point at (x %, y %) of the screen, d m along the camera's axis (no DMAX clamp) */
  function camPointAt(x, y, d, out) {
    const t = Math.tan(camera.fov * DEG / 2);
    return out.set(((x - 50) / 50) * t * size.aspect * d, ((50 - y) / 50) * t * d, -d).applyMatrix4(camera.matrixWorld);
  }

  function placeScreen(obj, pre, scale = 1) {
    const k = stage.screenPlace(g(pre + 'x'), g(pre + 'y'), g(pre + 'size'), A4.h, g(pre + 'dz'), _pos);
    stage.screenQuat(g(pre + 'rx'), g(pre + 'ry'), g(pre + 'rz'), _q);
    obj.position.copy(_pos); obj.quaternion.copy(_q); obj.scale.setScalar(scale * k);
  }
  const NOSE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2));      // the folded sheet's own frame in the flight frame (plane.js)
  /** s13b, in the room: down from the right in wide swings to just over the bin's rim, and up and away to the left */
  function glideAt(k, pos, q) {
    const a = seg(k, 0, 0.7, ease.linear), b = seg(k, 0.66, 1, ease.in), L = leaf(a, 1.25), air = 1 - a, t = E.time;
    pos.set(0.19 + 0.56 * air ** 1.2 * L.side - 0.8 * b + 0.010 * Math.sin(t * 1.7), lerp(0.52, 0.40, a) + 0.12 * air ** 2 * L.rise + 0.8 * b + 0.007 * Math.sin(t * 2.3), lerp(0.36, 0.03, a) + 0.4 * b);
    q.setFromAxisAngle(_v.set(0, 0, 1), (34 * air ** 0.6 * L.tilt + 4 * Math.sin(t * 1.3) + 40 * b) * DEG);
    q.multiply(_tq.setFromAxisAngle(_v.set(1, 0, 0), (-58 + 40 * air ** 0.5 * (1 - L.rise) + 30 * b) * DEG)).multiply(_tq.setFromAxisAngle(_v.set(0, 1, 0), (180 + 24 * air * L.side - 50 * b) * DEG));
  }
  function placeHero() {
    const o = A.object;
    let k = stage.screenPlace(g('A.x'), g('A.y'), g('A.size'), A4.h, g('A.dz'), _pos);
    stage.screenQuat(g('A.rx'), g('A.ry'), g('A.rz'), _q);
    const w = clamp(g('A.world'));
    if (w > 0.0005) {
      if (ctx.heroLetters) { _wp.copy(ctx.heroPose.pos); _wq.copy(ctx.heroPose.quat); }
      else { _wp.set(g('A.wx'), g('A.wy'), g('A.wz')); _e.set(g('A.wrx') * DEG, g('A.wry') * DEG, g('A.wrz') * DEG, 'XYZ'); _wq.setFromEuler(_e); }
      _pos.lerp(_wp, w); _q.slerp(_wq, w); k = lerp(k, 1, w);
    }
    // in the air: over the bin (s13b), and as the plane (s14)
    if (ctx.glide.on) { glideAt(ctx.glide.k, _pos, _q); k = 1; }
    else if (ctx.rel.fly > 0) {
      planeAt(ctx.rel.fly, _wp, _wq); const near = Math.min(1, DMAX / -_wp.z), w = smooth(clamp(ctx.rel.fly / 0.1));
      _pos.lerp(_wp.multiplyScalar(near).applyMatrix4(camera.matrixWorld), w); _q.slerp(_wq.premultiply(camera.quaternion).multiply(NOSE), w); k = lerp(k, near, w);
    }
    o.position.copy(_pos); o.quaternion.copy(_q); o.scale.setScalar(g('A.scale') * k);
    o.updateMatrixWorld(true);
  }

  // change-detected sheet.set(): only pass keys whose values moved
  function push(sheet, next) {
    const prev = sheet.__last || (sheet.__last = {});
    const diff = {};
    let any = false;
    for (const k in next) {
      const v = next[k], pv = prev[k];
      const same = typeof v === 'number' ? (pv !== undefined && Math.abs(v - pv) < 1e-4) : JSON.stringify(v) === JSON.stringify(pv);
      if (!same) { diff[k] = v; prev[k] = v; any = true; }
    }
    if (any) sheet.set(diff);
  }

  // tear pieces: world poses from screen space, written into the hero sheet's local frame
  const piecePose = (x, y, sizePct, L, rz, out) => {
    out.k = stage.screenPlace(x, y, sizePct, L, 0, out.p);
    stage.screenQuat(0, 0, rz, out.q);
    return out;
  };
  const PA = { p: new THREE.Vector3(), q: new THREE.Quaternion(), k: 1 }, PB = { p: new THREE.Vector3(), q: new THREE.Quaternion(), k: 1 };
  const PC = { p: new THREE.Vector3(), q: new THREE.Quaternion(), k: 1 };
  function setPieceWorld(piece, p, q) {
    _m.compose(p, q, _s);
    _mi.copy(A.object.matrixWorld).invert();
    _m.premultiply(_mi);
    _m.decompose(piece.object.position, piece.object.quaternion, _v);
  }
  function applyTear() {
    const on = g('T.on') > 0.5;
    const p1 = g('T.p1'), p2 = g('T.p2'), s1 = g('T.split1'), s2 = g('T.split2'), fall = g('T.fall');
    if (!on) { push(A, { tear: null }); return; }
    push(A, { tear: { p1: Math.min(1, p1), p2: Math.min(1, p2) } });
    const M = ctx.M, W = A4.w, H = A4.h;
    const halfSize = M ? 26 : 33, qSize = M ? 19 : 23;
    const hx = M ? [30, 70] : [36, 64];
    const fallY = 95 * fall * fall, fallR = 70 * fall;
    if (p2 <= 0) {
      for (const [key, i] of [['T', 0], ['B', 1]]) {
        const pc = A.piece(key); if (!pc) continue;
        // rest pose (inside the A4) → side-by-side portrait halves
        const rest = PA; rest.p.set(0, i === 0 ? H / 4 + 0.0015 * p1 : -H / 4 - 0.0015 * p1, 0).applyMatrix4(A.object.matrixWorld);
        rest.q.copy(A.object.quaternion);
        piecePose(hx[i], 52 + fallY, halfSize, W, 90 + (i ? -1 : 1) * fallR * 0.3, PB);
        rest.p.lerp(PB.p, smooth(s1)); rest.q.slerp(PB.q, smooth(s1));
        setPieceWorld(pc, rest.p, rest.q);
      }
    } else {
      // quarters: start where their parent half is, then settle into the 2 × 2 grid (portrait again)
      const grid = { TL: [M ? 30 : 38, M ? 38 : 32], TR: [M ? 70 : 62, M ? 38 : 32], BL: [M ? 30 : 38, M ? 64 : 70], BR: [M ? 70 : 62, M ? 64 : 70] };
      const parent = { TL: 0, TR: 0, BL: 1, BR: 1 };
      const offs = { TL: -W / 4, TR: W / 4, BL: -W / 4, BR: W / 4 };
      for (const key of ['TL', 'TR', 'BL', 'BR']) {
        const pc = A.piece(key); if (!pc) continue;
        const i = parent[key];
        piecePose(hx[i], 52, halfSize, W, 90, PB);                         // the parent half's pose
        _v.set(offs[key] * (1 + 0.02 * p2), 0, 0).applyQuaternion(PB.q);   // the quarter's centre inside it
        PC.p.copy(PB.p).add(_v); PC.q.copy(PB.q);
        const [gx, gy] = grid[key];
        piecePose(gx, gy + fallY, qSize, H / 2, (key.endsWith('L') ? 1 : -1) * fallR * 0.25, PA);
        PC.p.lerp(PA.p, smooth(s2)); PC.q.slerp(PA.q, smooth(s2)); pc.object.visible = !(confetti && confetti.t > 0);
        setPieceWorld(pc, PC.p, PC.q);
      }
    }
  }

  // outputs on the drying line: a flat sheet hangs LINE_H (vh%) tall (the captions' top in sections.css .output follows it);
  // k: a form that folds down small hangs larger, from the same peg. boat: which form (paper/boat.js); framed: in the gilded frame
  const LINE_H = 46, LINE_D = A4.h / (LINE_H / 100 * 2 * Math.tan(15 * DEG));                              // and how far away that is (m)
  const OUT_FORMS = [
    {}, { boat: 2, swing: 10 }, { boat: 3 }, { boat: 1, k: 1.6 }, { boat: 4 }, { boat: 6, k: 1.2, wave: 5 }, { boat: 5, k: 1.35 }, { still: true, k: 0.82 },
  ];
  const FRAME_H = 0.356;                                                                                    // the gilded frame (work/render/wall.py), m
  /** hangs a sheet (its scale and turn are set) by the middle of its top edge from the point at (x, y) */
  function hang(o, x, y, dz = 0.002) {
    stage.screenPlace(x, y, LINE_H, A4.h, dz, _pos);
    o.position.copy(_pos).sub(_v.set(0, A4.h / 2 * o.scale.y, 0).applyQuaternion(o.quaternion));
  }
  function applyOutputs() {
    const on = g('O.on') > 0.5;
    const spacing = outputSpacing(size.w), off = g('O.offset'), lineY = g('O.lineY'), drop = g('O.drop');
    Object.assign(ctx.out, { off, lineY, spacing, drop, on: on || g('F.on') > 0.5 });
    const line = props.line;
    line.group.visible = on || g('F.on') > 0.5; line.frame.visible = false;
    // the falling sheet F = output 1
    if (g('F.on') > 0.5) {
      F.object.visible = true;
      const k = smooth(clamp(g('O.catch')));
      const hx = 50 + (0 - off) * spacing;
      const fx = g('F.x'), fy = g('F.y'), fs = g('F.size');
      const grown = 1 + 0.08 * Math.max(0, 1 - Math.abs(off)) * k;                                             // the one in the middle grows from its peg down
      const sway = ctx.reduce ? 0 : 3 * Math.sin(E.time * 1.3) * k;
      stage.screenQuat(lerp(g('F.rx'), 0, k), lerp(g('F.ry'), sway + E.hover.x * 6 * k * Math.max(0, 1 - Math.abs(off)), k), lerp(g('F.rz'), 0, k), _q);
      const sc = stage.screenPlace(fx, fy, fs, A4.h, g('F.dz'), _wp);
      F.object.quaternion.copy(_q); F.object.scale.setScalar(lerp(sc, grown, k));
      hang(F.object, hx, lineY + 1.4, 0.002 + g('F.dz')); F.object.position.lerpVectors(_wp, _pos.copy(F.object.position), k);
      push(F, { flutter: ctx.reduce ? 0 : lerp(0.008, 0.004, k), translucency: 0.3, bend: lerp(6.5, 3.6, k) });      // curled in the air, a little less from its peg
    } else F.object.visible = false;
    for (let i = 1; i < 8; i++) {
      const s = O[i - 1], f = OUT_FORMS[i];
      if (!on) { s.object.visible = false; continue; }
      const x = 50 + (i - off) * spacing;
      const near = Math.max(0, 1 - Math.abs(i - off));
      const big = (f.k || 1) * (1 + 0.08 * near);                        // larger, not nearer: it hangs from the same line
      const vis = x > -40 && x < 140;
      s.object.visible = vis;
      if (!vis) continue;
      const sway = f.still || ctx.reduce ? 0 : 4 * Math.sin(E.time * 1.1 + i * 1.7);
      stage.screenQuat(0, f.still ? 0 : (f.swing ? (ctx.reduce ? 0 : f.swing * Math.sin(E.time * 0.8 + i)) : sway) + E.hover.x * 8 * near, f.still ? 0 : (f.wave && !ctx.reduce ? f.wave * Math.sin(E.time * 2.1) : 0) + E.hover.y * 2 * near, _q);
      s.object.quaternion.copy(_q); s.object.scale.setScalar(big);
      if (i < 7) hang(s.object, x, lineY + 1.4);
      else {                                                             // in its frame; then the line leaves with the frame, and the sheet stays behind
        const hung = 19.4 + LINE_H * big * FRAME_H / A4.h / 2;
        s.object.scale.setScalar(stage.screenPlace(x, lerp(hung, 60, smooth(drop)), lerp(LINE_H, 40, drop), A4.h, 0, s.object.position) * lerp(big, 1, drop));
        line.frame.visible = lineY + 1.4 + LINE_H * big * FRAME_H / A4.h > 0;
        stage.screenPlace(x, lineY + 1.4 + LINE_H * big * FRAME_H / A4.h / 2, LINE_H, A4.h, 0.010, _pos);
        line.frame.position.copy(_pos); line.frame.quaternion.copy(camera.quaternion); line.frame.scale.setScalar(big);
      }
      push(s, { boat: f.boat || 0, flutter: f.still || ctx.reduce ? 0 : 0.004 });
    }
    // the cord + clips at the outputs' depth
    if (line.group.visible) {
      const t = Math.tan(camera.fov * DEG / 2), d = A4.h / (LINE_H / 100 * 2 * t);
      stage.screenPlace(50, lineY, LINE_H, A4.h, 0, _pos);
      line.cord.position.copy(_pos); line.cord.quaternion.copy(camera.quaternion);
      line.cord.rotateZ(Math.PI / 2);
      line.cord.scale.set(1, 2 * d * t * size.aspect * 1.3, 1);
      line.cord.visible = g('O.line') > 0.02;
      for (let i = 0; i < 8; i++) {
        const c = line.clips[i];
        const x = 50 + (i - off) * spacing;
        const snap = i ? 1 : seg(g('O.catch'), 0.6, 0.95);                // the first peg comes down once the sheet is there
        c.visible = line.cord.visible && on && x > -20 && x < 120 && snap > 0;
        if (!c.visible) continue;
        stage.screenPlace(x, lineY - 0.77 - 7 * (1 - snap), LINE_H, A4.h, 0.016, _pos);      // in front of whatever it holds
        c.position.copy(_pos); c.quaternion.copy(camera.quaternion);
      }
    }
  }

  const bg = new THREE.Color(), _sc = {};
  const MID_CREASE = [{ n: [0, 1], d: 0, strength: 1 }];
  const DOG_CREASE = { n: [0.7071, 0.7071], d: 0.7071 * (A4.w / 2 + A4.h / 2 - 0.03), strength: 0.8 };
  function apply(dt = 1 / 60) {
    const M = ctx.M;
    /* camera */
    const fl = clamp(g('cam.floor'));
    const HF = heroFraming(size.aspect, 30);
    ctx.hero = HF;
    rig.anchor.lerpVectors(STAGE.anchor, FLOOR_ANCHOR, fl);
    rig.sx = 50 + g('cam.panX');
    rig.sy = lerp(50, HF.sy, fl) + g('cam.panY');
    rig.dist = lerp(STAGE.dist, HF.dist, fl) * (1 - g('cam.push'));
    rig.pitch = g('cam.pitch'); rig.fov = g('cam.fov');
    const hw = ctx.heroCam ? clamp(g('cam.hero')) : 0;               // s01: the letters' rest camera (letters.js)
    if (hw > 0.0005) {
      const H = ctx.heroCam;
      rig.anchor.lerp(H.target, hw); rig.sx = lerp(rig.sx, 50, hw); rig.sy = lerp(rig.sy, 50, hw);
      rig.dist = lerp(rig.dist, H.dist, hw); rig.pitch = lerp(rig.pitch, H.pitch, hw); rig.fov = lerp(rig.fov, H.fov, hw);
    }
    const sw = clamp(g('shot.w'));                                     // T37: a world-space shot (s13b, the cleanup)
    rig.yaw = 0;
    const pw = printout ? clamp(g('pr.w')) : 0;                         // T36: the s13 printout shot
    ctx.pr.w = pw;
    if (pw > 0.0005) {
      rig.anchor.lerp(PRINT.at, pw); rig.sx = lerp(rig.sx, 50, pw); rig.sy = lerp(rig.sy, ctx.pr.sy, pw);
      rig.dist = lerp(rig.dist, PRINT.dist, pw); rig.pitch = lerp(rig.pitch, PRINT.pitch, pw); rig.fov = lerp(rig.fov, 30, pw);
    }
    if (sw > 0.0005) {
      rig.anchor.lerp(_shot.set(g('shot.x'), g('shot.y'), g('shot.z')), sw);
      rig.sx = lerp(rig.sx, g('shot.sx'), sw); rig.sy = lerp(rig.sy, g('shot.sy'), sw);
      rig.dist = lerp(rig.dist, g('shot.dist'), sw); rig.pitch = lerp(rig.pitch, g('shot.pitch'), sw); rig.yaw = g('shot.yaw') * sw;
    }
    stage.applyRig();
    ctx.lens = stage.lens(1 + 1.35 * (ctx.gens.on ? ctx.gens.near : 0), 0.975, 0.64);        // s08: in on the scales, right of the row

    /* ground colour (the studio, the ink world) */
    // the page ground (grounds.js: the section map, cross-faded with the scroll), else the studio / ink fallback
    if (ctx.ground) bg.copy(ctx.ground); else bg.copy(STUDIO).lerp(INK, clamp(g('bg.ink')));
    paper.setGround(bg);

    /* the hero sheet */
    const aOn = g('A.on') > 0.5 && g('A.op') > 0.003;
    ctx.heroOn = aOn;
    A.object.visible = aOn;
    if (aOn) {
      placeHero();
      const creases = [];
      if (g('A.creaseMid') > 0.5) creases.push(MID_CREASE[0]);
      if (g('A.creaseDog') > 0.5) creases.push(DOG_CREASE);
      push(A, {
        opacity: g('A.op'), bend: g('A.bend'), flutter: g('A.flutter'), peel: g('A.peel'), dogEar: g('A.dogEar'), halving: g('A.halving'),
        plane: g('A.plane'), crumple: g('A.crumple'), showThrough: g('A.show'), translucency: g('A.trans'), watermark: g('A.wm'),
        map: g('A.map'), inkDot: g('A.dot'), macro: g('A.macro'), shadowRecv: g('A.macro') > 0.99 ? 0 : 1, paint: g('A.paint') > 0.5, paintFace: state.enum('A.paintFace'),
        curl: g('A.curl') > 0.001 ? { corner: state.enum('A.curlCorner'), t: g('A.curl'), r: 0.015, deg: 25, size: 0.06 } : null,
        creases: creases.length ? creases : null, rest: g('A.rest'),
        flex: ctx.rel.fly > 0 ? 1 + 0.6 * Math.sin(E.time * 9) + 0.9 * Math.sin(ctx.rel.fly * 21) : 1,      // the wings give in the air
        cockle: 0.00045 * (0.3 + 0.7 * g('A.rest')),        // taped flat (s03): its waviness stays under the tape (0.18 mm)
      });
      applyTear();
    }

    /* the hero letters (s01): state -> letters.js; the cursor lean and the I's glint (T6) */
    if (hero) {
      hero.object.visible = ctx.heroLetters;
      if (ctx.heroLetters) {
        const lx = g('hero.lx'), lon = g('hero.lon'), glint = g('hero.glint');
        for (let i = 0; i < 5; i++) {
          const o = ctx.heroL[i];
          const lean = HERO.leanDeg * DEG * lon * o.lean * clamp((lx - HERO.xn[i]) * 1.6, -1, 1);
          hero.set(i, { visible: o.visible, fold: o.fold, pose: o.pose, airQuat: ctx.heroPose.quat, x: o.x, z: o.z, lift: o.lift, flutter: o.flutter, yaw: o.yaw + (i === 2 ? 0.5 * lean : lean),
            sheet: i === 2 ? { gain: 1 + 0.32 * glint } : undefined });
        }
      }
    }

    /* the second instance */
    const bOn = g('B.on') > 0.5;
    B.object.visible = bOn;
    if (bOn) { placeScreen(B.object, 'B.'); push(B, { crumple: g('B.crumple'), bend: g('B.bend'), opacity: g('B.op') }); }

    /* outputs, numerals */
    applyOutputs();
    const W = props.wall, on = clamp(g('W.on')), T = ctx.tint || (ctx.tint = new THREE.Color().copy(bg));
    if (dt > 0.2 || !W.object.visible) T.copy(bg); else T.lerp(bg, 1 - Math.exp(-9 * dt));
    if (W.object.visible = on > 0.003) {
      const t = Math.tan(camera.fov * DEG / 2), hy = t * g('W.d'), hx = hy * size.aspect;
      camPointAt(50, 50, g('W.d'), W.object.position); W.object.quaternion.copy(camera.quaternion);
      // panned down by the numerals' climb, and along by as much as the outputs have passed
      W.set({ tint: T, pan: [g('O.offset') * outputSpacing(size.w) / 100 * 2 * LINE_D * t * size.aspect, (g('N.y') - 50) / 50 * hy], half: [hx, hy], text: [hx * (M ? 0.9 : 0.9375 * Math.min(1, FRAME / size.aspect) ** 1.3), g('W.text')], gap: WALL_GAP,
        time: ctx.reduce ? 0 : E.time, sun: clamp(g('W.sun'), 0, 4), relief: g('W.relief'), leaf: g('W.leaf'), grid: g('W.grid'), blind: g('W.blind'), fade: on, burn: g('W.burn'), ground: bg });
    }

    if (eve) {
      const V = ctx.eve, P = E.pointer, live = P.on && !ctx.reduce, k = 1 - Math.exp(-3 * Math.min(dt, 0.1)); V.px += ((live ? P.nx : 0) - V.px) * k; V.py += ((live ? P.ny : 0) - V.py) * k;
      eve.object.visible = V.on && eve.ready && V.fade > 0.003; eve.set({ fade: V.fade, ground: bg, bodies: cleanup ? cleanup.bodies : [] });
    }

    /* s14: the wood fills the frame behind the sheet; the cursor parts its layers a little */
    if (wood) {
      const D = ctx.wood, P = E.pointer, k = 1 - Math.exp(-3 * Math.min(dt, 0.1));
      wood.object.visible = D.on && wood.ready; D.day = wood.object.visible && D.dawn > 0.8;   // day: the closing lines turn dark (ui.js)
      if (wood.object.visible) {
        D.px += ((P.on && !ctx.reduce ? P.nx : 0) - D.px) * k; D.py += ((P.on && !ctx.reduce ? P.ny : 0) - D.py) * k;
        wood.set({ aspect: size.aspect, tan: Math.tan(camera.fov * DEG / 2), dawn: D.dawn, time: ctx.reduce ? 0 : E.time, px: D.px, py: -0.6 * D.py, fade: D.fade, ground: bg });
      }
    }

    /* s07: the drop of ink. The cursor walks round the splash; then it pulls the ink in the paper toward it and stirs the drop */
    if (ink) {
      const K = ctx.ink, P = E.pointer, live = P.on && !ctx.reduce, k = 1 - Math.exp(-3 * Math.min(dt, 0.1));
      K.lx += ((live ? P.nx : 0) - K.lx) * k; K.ly += ((live ? P.ny : 0) - K.ly) * k;
      if (ink.object.visible = K.on) {
        ink.set(K.S, { aspect: size.aspect, time: ctx.reduce ? 0 : E.time, ground: bg, lean: [K.lx, K.ly], pan: (E.loupe.x - 0.5) * 0.08 * 70.7 * size.aspect, calm: ctx.reduce });
        if (K.S.t > 0.6 && !ctx.reduce) ink.stir(dt, live ? ink.under(P.nx, -P.ny) : null); else ink.dry();
      }
    }

    /* s07b: the shredder; the cursor is a hand in the fall */
    if (shred) {
      const Sh = ctx.shred, P = E.pointer;
      if (shred.object.visible = Sh.on && shred.ready) {
        shred.step(dt, { hold: Sh.hold, flow: Sh.flow, at: P.on && !ctx.reduce ? [P.nx, -P.ny] : null }); Sh.busy = shred.busy;
        shred.set({ camera, aspect: size.aspect, drop: Sh.drop, pan: Sh.pan, fade: Sh.words, free: Sh.free });
      }
    }

    /* floor print and contact blob (the placeholder's; the module draws its own contact shadows) */
    const pr = g('world.print');
    paper.setFloorPrint({ center: HF.center, width: HF.printW, opacity: pr, visible: pr > 0.002 });
    if (paper.contactBlob) {
      const y = A.object.position.y;
      paper.contactBlob(A.object.position.x, A.object.position.z, y, aOn ? g('world.shadow') * (g('A.world') > 0.5 ? 1 : 0) : 0);
    }

    /* lights */
    paper.lights.set(springs.lightList());
    /* s02: the micrometer; the cursor is a lamp over it and leans the camera, both a little behind the hand */
    const bo = ctx.bench;
    if (bench) {
      const P = E.pointer, live = bo.on && P.on && !ctx.reduce, k = 1 - Math.exp(-5 * Math.min(dt, 0.1));
      bo.px += ((live ? P.nx : 0) - bo.px) * k; bo.py += ((live ? P.ny : 0) - bo.py) * k; bo.lamp += ((live ? 1 : 0) - bo.lamp) * k;
      bench.object.visible = bo.on && bench.ready;
      if (bench.object.visible) {
        const w = size.w * size.dpr, h = size.h * size.dpr;
        bench.set({ key: bo.key * smoothstep(0.7, 0.98, g('shot.w')), fade: bo.fade, open: bo.open, ground: bg, lamp: [(0.5 + 0.5 * bo.px) * w, (0.5 - 0.5 * bo.py) * h, 0.24 * h, bo.lamp] });
      }
    }
    /* s03: the desk is the plane the sheet lies on (rx 35, without the sheet's ry 180 turn), on the Bd.* springs, which track the
       same targets as the sheet's. How close the sheet is to it decides its contact shadow */
    if (desk) {
      const D = ctx.desk;
      if (desk.object.visible = D.on && desk.ready) {
        const o = desk.object;
        o.scale.setScalar(stage.screenPlace(g('Bd.x'), g('Bd.y'), g('Bd.size'), A4.h, 0, _bp)); stage.screenQuat(35, 0, 0, _bq);
        o.position.copy(_bp); o.quaternion.copy(_bq); o.updateMatrixWorld(true);
        const at = o.worldToLocal(_v.copy(A.object.position)), lies = aOn ? (1 - smoothstep(0.001, 0.014, at.length())) * (1 - clamp(6 * g('A.crumple'))) * g('A.op') : 0;
        desk.set({ lamp: D.lamp, uv: E.uv.k, fade: D.fade, sheet: lies, ground: bg });
      }
    }
    /* s12 (T24): the family portrait, camera-relative like the desk: seen from 30 deg above, its 1.44 m span at about
       two thirds of the width; the chosen model stands in a little more light; the ream riffles under the cursor */
    if (portrait) {
      const P = ctx.port, o = portrait.object;
      o.visible = P.on && portrait.ready;
      if (P.on) {
        const pk = stage.screenPlace(50, P.y, P.size, PORTRAIT.span, 0, _pp);  // pk < 1: the distance was clamped, so it scales
        stage.screenQuat(-28, 0, 0, _pq);                                   // the tops turned toward the camera: seen from 28 deg above
        o.position.copy(_pp); o.quaternion.copy(_pq); o.scale.setScalar(pk); o.updateMatrixWorld(true);
        const want = { base: 0, pro: 1, max: 2 }[E.size.model] ?? 0;
        P.sel = ctx.reduce ? want : P.sel + (want - P.sel) * (1 - Math.exp(-5 * Math.min(dt, 0.1)));
        // the cursor on the ream's front face, or within a few px of its top edge
        let target = 0;
        if (E.pointer.on && !ctx.reduce) {
          portrait.reamFront(_pf);
          const q = _pf.map((w) => { stage.toScreen(w, _psc); return [_psc.x, _psc.y]; });
          const mx = E.pointer.x, my = E.pointer.y;
          const inX = mx > Math.min(q[0][0], q[3][0]) - 6 && mx < Math.max(q[1][0], q[2][0]) + 6;
          const yTop = q[0][1] + ((q[1][1] - q[0][1]) * (mx - q[0][0])) / Math.max(1, q[1][0] - q[0][0]);
          const yBot = q[3][1] + ((q[2][1] - q[3][1]) * (mx - q[3][0])) / Math.max(1, q[2][0] - q[3][0]);
          if (inX && my > yTop - 16 && my < yBot + 6) target = 1;
        }
        const lam = target > P.rk ? 9 : 3;
        P.rk += (target - P.rk) * (1 - Math.exp(-lam * Math.min(dt, 0.1)));
        P.t += dt;
        portrait.set({ sel: P.sel, riffle: P.rk, time: P.t });
        P.busy = Math.abs(want - P.sel) > 0.002 || P.rk > 0.003 || target > 0;
        for (let i = 0; i < 3; i++) { stage.toScreen(portrait.foot(i, _pv), _psc); P.dom[i].x = _psc.x; P.dom[i].y = _psc.y; }
        stage.toScreen(portrait.crown(2, _pv), _psc); P.hint.x = _psc.x; P.hint.y = _psc.y;
        portrait.reamFront(_pf); _pv.copy(_pf[0]).add(_pf[1]).add(_pf[2]).add(_pf[3]).multiplyScalar(0.25);
        stage.toScreen(_pv, _psc); P.ream.x = _psc.x; P.ream.y = _psc.y;          // the ream's front face (tests, hints)
      } else P.busy = false;
    }
    /* s12: the lineup's deal. A new model (a click, or the passive preview) deals sheets in under the hero sheet, or plays
       the deal backwards; the stack sits behind the sheet, its +y running back, its long side along the sheet's */
    if (lineup) {
      const Lu = ctx.lineup, show = Lu.on && aOn;
      const N = { base: 1, pro: 80, max: 500 }, want = N[E.size.model] ? E.size.model : 'base';
      if (want !== Lu.model) {
        Lu.from = Math.round(Lu.count); Lu.to = N[want]; Lu.model = want; Lu.t = 0;
        Lu.dur = Lu.to > Lu.from ? (Lu.to - Lu.from > 100 ? 1.25 : 0.9) : 0.8;
      }
      if (!show || ctx.reduce) Lu.t = 1;                                // off screen or reduced motion: just the count
      if (Lu.t < 1) Lu.t = Math.min(1, Lu.t + Math.min(dt, 0.1) / Lu.dur);
      Lu.count = Lu.from + (Lu.to - Lu.from) * smooth(clamp((Lu.t - 0.03) / 0.92));
      const bt = Lu.model === 'pro' && Lu.t >= 1 ? 1 : 0;             // the binding draws on once the notebook has settled
      Lu.bind = ctx.reduce ? bt : Lu.bind + (bt - Lu.bind) * (1 - Math.exp(-(bt ? 2.6 : 6) * Math.min(dt, 0.1)));
      const wt = Lu.model === 'max' && Lu.t >= 1 ? 1 : 0;             // the ream goes into its wrapper, and out of it before the sheets leave
      Lu.wrap = ctx.reduce ? wt : Lu.wrap + (wt - Lu.wrap) * (1 - Math.exp(-(wt ? 4 : 14) * Math.min(dt, 0.1)));
      Lu.busy = show && (Lu.t < 1 || Math.abs(bt - Lu.bind) > 0.003 || Math.abs(wt - Lu.wrap) > 0.003);
      const vis = show && (Lu.count > 1.02 || Lu.t < 1);
      lineup.object.visible = vis;
      if (vis) {
        lineup.set({ from: Lu.from, to: Lu.to, t: Lu.t, bind: Lu.bind, wrap: Lu.wrap });
        const o = lineup.object, q = A.object.quaternion, sc = A.object.scale.x;
        o.quaternion.copy(q).multiply(_lq); o.scale.setScalar(sc);
        o.position.copy(A.object.position).add(_lv.set(0, 0, -0.00008 * sc).applyQuaternion(q));
      }
    }
    if (rim) {
      const on = ctx.rimOn * (E.pointer.on ? 1 : 0.35);
      rim.intensity = 0.9 * on;
      if (on > 0) rim.position.copy(BENCH_AT).add(_be.set(-0.035, clamp(0.5 - 0.5 * E.pointer.ny) * A4.h, 0.135));   // up the edge with the cursor's height
    }
    if (hero && ctx.heroLetters) {                                     // the letters' light and contact window (restStage)
      paper.lights.aim(aOn ? _v.copy(A.object.position).lerp(STAGE_H.aim, g('cam.hero')) : STAGE_H.aim);   // H9: the key follows the sheet up from the row
      if (paper.contact) paper.contact.uniforms.uCS.value.z = STAGE_H.contactHalf;
      if (paper.lights.raw) paper.lights.raw.shadowExtent = STAGE_H.shadowExtent;
    } else {
      paper.lights.aim(_v.copy(aOn ? A.object.position : _v.set(0, STAGE.anchor.y, 0)).lerp(_bp, desk && desk.object.visible ? ctx.desk.aim : 0));   // s03: the lamp stands still over the desk
      if (paper.contact) paper.contact.uniforms.uCS.value.z = CONTACT0;
      if (paper.lights.raw) paper.lights.raw.shadowExtent = props.wall.object.visible ? 1.9 : EXTENT0;      // everything on screen throws its shadow on the wall
    }
    if (printout && ctx.pr.w > 0.0005) {                                // T36: the key over the printout, its shadow window on the grid
      const L = paper.lights.raw;
      paper.lights.aim(_v.copy(L && L.focus ? L.focus : PRINT.at).lerp(PRINT.at, ctx.pr.w));
      if (L) L.shadowExtent = lerp(L.shadowExtent, PRINT.extent, ctx.pr.w);
    }
    /* s08 (T34): the generations stage, camera-relative (seen from 9 deg above, a little parallax with the cursor), framed
       close: the row and the balance fill about 80 % of the width. Hover lights a generation (or its label does) and
       tips the balance toward the pan under the cursor; the back-light's cone opens to reach the whole row */
    if (gens) {
      const G = ctx.gens, o = gens.object, back = paper.lights.raw && paper.lights.raw.back;
      o.visible = G.on;
      if (G.on) {
        const Pt = E.pointer, kd = Math.min(dt, 0.1), k3 = 1 - Math.exp(-3 * kd);
        G.px += ((Pt.on && !ctx.reduce ? Pt.nx : 0) - G.px) * k3; G.py += ((Pt.on && !ctx.reduce ? Pt.ny : 0) - G.py) * k3;
        const gk = stage.screenPlace(43, G.y, G.size, 2.1, 0, _gp);         // left of centre: the balance stands at the right of the row
        stage.screenQuat(0, 4 * G.px, 0, _gq);
        o.position.copy(_gp); o.quaternion.copy(_gq); o.scale.setScalar(gk); o.updateMatrixWorld(true);
        let hov = E.genHover ?? -1, tilt = 0;
        if (Pt.on) {
          if (hov < 0) gens.gens.forEach((g, i) => {
            const so = g.sheet.object; stage.toScreen(so.localToWorld(_gv.set(0, 0, 0)), _gsc); const cx = _gsc.x, cy = _gsc.y;
            stage.toScreen(so.localToWorld(_gv.set(0.105, 0.1485, 0)), _gsc); const hw = Math.abs(_gsc.x - cx) + 6, hh = Math.abs(_gsc.y - cy) + 6;
            if (Math.abs(Pt.x - cx) < hw && Math.abs(Pt.y - cy) < hh) hov = i;
          });
          for (const [key, sgn] of [['sheet', -1], ['jar', 1]]) {
            gens.balance.pans[key].getWorldPosition(_gw); stage.toScreen(_gw, _gsc);
            if (Math.hypot(Pt.x - _gsc.x, Pt.y - (_gsc.y - 12)) < 46) tilt = sgn;
          }
        }
        const k8 = 1 - Math.exp(-8 * kd);
        let moving = false; gens.show(G);
        gens.gens.forEach((g, i) => { const t = i === hov ? 1 : 0, v = G.lit[i] + (t - G.lit[i]) * k8; if (Math.abs(v - G.lit[i]) > 0.002) moving = true; G.lit[i] = v; g.setLit(v); });
        G.tilt = tilt; gens.balance.pack(G.load).tilt(ctx.reduce ? 0 : tilt); gens.update(dt);
        G.busy = moving || gens.balance.busy;
        gens.gens.forEach((g, i) => { stage.toScreen(o.localToWorld(_gv.copy(g.label)), _gsc); G.dom[i].x = _gsc.x; G.dom[i].y = _gsc.y; });
        stage.toScreen(gens.balance.object.getWorldPosition(_gw), _gsc); G.bal.x = _gsc.x; G.bal.y = _gsc.y;
        for (const key of ['sheet', 'jar']) { gens.balance.pans[key].getWorldPosition(_gw); stage.toScreen(_gw, _gsc); G.pans[key].x = _gsc.x; G.pans[key].y = _gsc.y; }
        if (back) back.angle = 1.2;
        paper.lights.aim(o.localToWorld(_gv.set(0, 0.15, 0)));
      } else if (G.was && back) back.angle = 0.75;
      G.was = G.on;
    }
    /* s06 (T27): the printer on its desk, a picture in front of the camera (paper/printer.js); Pr.rise (0..1) slides it in from below the frame.
       The feed follows the DOM entry crossing the viewport's centre (ui.js), so the line at the head is the entry the sheet's cues are
       playing, fed 3 cm past the head (the strip's tail) so it shows above the cover */
    if (printer) {
      const Pr = ctx.print, o = printer.object;
      if (o.visible = Pr.on && (Pr.rise ?? 0) < 0.999) {
        const [x, y, d] = printerAt(size.aspect); o.quaternion.copy(camera.quaternion); camPointAt(x, y + 62 * (Pr.rise ?? 0), d, o.position);
        printer.set({ sun: g('W.blind') }); printer.feed((printer.lead + clamp(Pr.f, 0, Math.max(0, printN - 1)) * printer.spacing + 0.03) / printer.length);
      }
    }
    /* s06 (T28): the torch. The cursor's ray on the sheet (its first piece's mesh, in its rest frame) lights it from behind
       inside 7 cm; k eases in and out over ~300 ms */
    {
      const Tq = ctx.torch, kd = Math.min(dt, 0.1);
      let hitOn = false;
      if (Tq.want && aOn && A.raw && A.raw.pieces && A.raw.pieces[0]) {
        const mesh = A.raw.pieces[0].mesh;
        _rn.set((E.pointer.x / size.w) * 2 - 1, -(E.pointer.y / size.h) * 2 + 1); _ray.setFromCamera(_rn, camera);
        const h = _ray.intersectObject(mesh, false)[0];
        if (h) { mesh.worldToLocal(_tw.copy(h.point)); Tq.at[0] = _tw.x; Tq.at[1] = _tw.y; hitOn = true; Tq.used = true; }
      }
      Tq.k += ((hitOn ? 1 : 0) - Tq.k) * (1 - Math.exp(-kd / 0.1));
      if (Tq.k < 0.002 && !hitOn) Tq.k = 0;
      if (aOn && (Tq.k > 0 || Tq.was)) {
        /* the look: with the room light at full strength the sheet's front sits on the tone curve's shoulder and the
           light through it (and the watermark's brighter lines) has nowhere to go. So as the lamp comes on the room
           light on the sheet dims to 58 % (gain) and the lamp's colour is raised by the same factor, which keeps the
           glow where we want it: a warm pool with the crop-mark watermark reading as bright lines. A 10 cm lamp.
           Documented knobs only (sheet.js: gain, torch.r, uniforms.uTorchC); the designer's lamp colour is kept */
        const U = A.raw && A.raw.uniforms, gk = 1 - 0.42 * Tq.k;
        if (U && U.uTorchC) { if (!Tq.c0) Tq.c0 = U.uTorchC.value.clone(); U.uTorchC.value.copy(Tq.c0).multiplyScalar(0.62 / gk); }
        push(A, { torch: Tq.k > 0 ? { at: Tq.at, r: 0.1, k: Tq.k } : null, gain: Tq.k > 0 ? gk : 1 });
      }
      Tq.was = Tq.k > 0;
    }
    /* s09 (T19): the ink gradient behind the standees; the studio's sweep steps aside while a set is up (its floor would cut through) */
    const ib = props.inkBack, gk = clamp(g('bg.grad'));
    if (ib) { ib.visible = gk > 0.002; ib.material.uniforms.uK.value = gk; ib.material.uniforms.uGround.value.copy(bg); ib.material.uniforms.uAspect.value = size.aspect; }
    const Rv = ctx.revs, Ar = ctx.arena;
    if (reviews) {
      const o = reviews.object;
      o.visible = Rv.on && Rv.enter > 0.01 && Rv.exit < 0.99;
      if (o.visible) {
        // the floor 0.36 m under the floating sheet's centre (the reference set), rising in and sinking out with the scroll
        stage.screenPlace(50, 50, 34, A4.h, 0, _rv);
        o.position.set(_rv.x, _rv.y - 0.36 - 0.5 * (1 - Rv.enter) - 0.5 * Rv.exit, _rv.z - 0.08); o.quaternion.identity(); o.scale.setScalar(clamp(size.aspect / 2.05, 0.7, 1)); o.updateMatrixWorld(true);      // the whole cast fits between the curtains
        let hov = -1;
        if (E.pointer.on) {
          _rn.set((E.pointer.x / size.w) * 2 - 1, -(E.pointer.y / size.h) * 2 + 1); _ray.setFromCamera(_rn, camera);
          hov = reviews.hit(_ray);
          if (Rv.moved && !ctx.reduce) {                                // they face the cursor, which is in the air a good metre in front of them
            const d = _ray.ray.direction, o0 = _ray.ray.origin; _rl.copy(o0).addScaledVector(d, (o.position.z + 0.7 - o0.z) / d.z); o.worldToLocal(_rl);
            reviews.lookAt(_rl.x, 0, _rl.z); Rv.look = true; Rv.busy = Math.max(Rv.busy, 1.5);
          }
        } else if (Rv.look) { reviews.lookAt(null); Rv.look = false; Rv.busy = Math.max(Rv.busy, 1.5); }
        if (hov !== Rv.hover) { Rv.hover = hov; Rv.busy = Math.max(Rv.busy, 1.5); }
        const show = hov >= 0 ? hov : Rv.cur;
        if (show !== Rv.focused) { Rv.focused = show; reviews.focus(show); Rv.busy = Math.max(Rv.busy, 2); }
        for (let t = Math.min(dt, 0.25); t > 1e-4; t -= 1 / 60) reviews.update(Math.min(t, 1 / 60));   // its springs need small steps
        Rv.busy = Math.max(0, Rv.busy - dt);
      } else Rv.hover = -1;
    }
    if (ring) {
      const o = ring.object, V = E.arena, Pt = E.pointer, kd = Math.min(dt, 0.1), won = V.voted && V.voted !== 'tie' && V.loser;
      if (o.visible = Ar.on && ring.ready) {
        // the lamps: up as each sheet arrives, brighter on the corner being pointed at, and after a win down on the loser's
        const lamp = (on, k, was) => was + ((on ? (won ? (V.loser === k ? 0.2 : 1.3) : V.hot === k ? 1.35 : 1) * (1 - 0.6 * Ar.out) : 0) - was) * (ctx.reduce ? 1 : 1 - Math.exp(-(on ? 9 : 5) * kd));
        Ar.kA = lamp(Ar.a, 'A', Ar.kA); Ar.kB = lamp(Ar.b, 'B', Ar.kB); Ar.kH += ((Ar.a ? (won ? 0.72 : 1) : 0.45) * (1 - 0.5 * Ar.out) - Ar.kH) * (1 - Math.exp(-5 * kd));
        ring.set({ view: view(), camera, time: ctx.reduce ? 0 : E.time, house: Ar.kH, a: Ar.kA, b: Ar.kB, fade: Ar.fade, ground: bg, calm: ctx.reduce });
        push(A, { gain: lerp(0.3, 1, Math.min(1, Ar.kA)) }); push(B, { gain: lerp(0.3, 1, Math.min(1, Ar.kB)) }); Ar.lit = true;
        paper.lights.aim(o.localToWorld(_rl.set(0, 0.24, -1.65)));      // between the corners: a fair fight
        if (!ctx.reduce) {
          if ((V.votes || 0) !== Ar.votes) { Ar.votes = V.votes || 0; ring.crowd.applaud(); ring.flash(14); }
          if (Pt.on && (Pt.x !== Ar.qx || Pt.y !== Ar.qy)) {          // the heads follow the cursor over the ring's middle; whoever it touches jumps
            _rn.set(Pt.nx, -Pt.ny); _ray.setFromCamera(_rn, camera); _rl.copy(_ray.ray.origin); o.worldToLocal(_rl); _rd.copy(_ray.ray.origin).add(_ray.ray.direction); o.worldToLocal(_rd); _rd.sub(_rl);
            const t = (-1.35 - _rl.z) / _rd.z; if (t > 0) { _rl.addScaledVector(_rd, t); ring.crowd.lookAt(_rl.x, _rl.y, _rl.z); }
            if (Ar.fade > 0.5) ring.brush(Pt.nx, -Pt.ny, view());
          }
          Ar.qx = Pt.x; Ar.qy = Pt.y; ring.update(kd);
        }
        // the scoreboard's and the card's windows and the labels' points, for the DOM (px)
        for (const [w, out] of [[ring.boardWindow, Ar.win], [ring.cardWindow, Ar.card]]) {
          stage.toScreen(o.localToWorld(_rl.copy(w.center).add(_rd.set(-w.width / 2, w.height / 2, 0))), _sc); const x0 = _sc.x, y0 = _sc.y;
          stage.toScreen(o.localToWorld(_rl.copy(w.center).add(_rd.set(w.width / 2, -w.height / 2, 0))), _sc);
          out.x = (x0 + _sc.x) / 2; out.y = (y0 + _sc.y) / 2; out.w = _sc.x - x0; out.h = _sc.y - y0;
        }
        for (const [k, e] of [['A', _eA], ['B', _eB]]) { ring.pose(k, e, view()); Ar.lab[k].x = (e.x / 100) * size.w; Ar.lab[k].y = ((e.y - e.size / 2) / 100) * size.h; }
      } else if (Ar.lit) { push(A, { gain: 1 }); push(B, { gain: 1 }); Ar.lit = false; }
    }
    if (gallery) {
      const G = ctx.gal;
      if (G.on && G.fade < 0.999) { G.ground = bg; gallery.object.visible = true; gallery.set(G); } else if (gallery.object.visible) gallery.off();
    }
    /* s08, s09: the stage; its spot follows the reviewer who is speaking */
    if (hall) {
      const H = ctx.hall, t = Math.tan(camera.fov * DEG / 2);
      if (hall.object.visible = H.on && hall.ready) {
        const who = reviews && reviews.object.visible ? reviews.standees[Rv.focused] : null, k = 1 - Math.exp(-5 * Math.min(dt, 0.1));
        if (who) { stage.toScreen(who.object.getWorldPosition(_rv), _sc); const x = (_sc.x / size.w * 2 - 1) * t * size.aspect; H.x = H.k < 0.02 ? x : H.x + (x - H.x) * k; }
        H.k += ((who ? 1 : 0) - H.k) * k;
        if (H.k > 0.02 && H.k < 0.98) ctx.revs.busy = Math.max(ctx.revs.busy, 0.2);
        const w = H.wash; hall.set({ aspect: size.aspect, tan: t, x: H.x * (1 - w), width: lerp(0.085, 0.62, w), spot: Math.max(H.k, 0.55 * w), px: E.pointer.on ? E.pointer.nx : 0, fade: H.fade, ground: bg, lens: ctx.lens });
      }
    }
    if (curtain) {
      const Cu = ctx.cur, P = E.pointer, t = Math.tan(camera.fov * DEG / 2), live = P.on && !ctx.reduce;
      if (curtain.object.visible = Cu.on && Cu.up > 0.002) {
        curtain.step(dt, { open: Cu.open, at: live ? [(P.nx * ctx.lens[0] + ctx.lens[1]) * t * size.aspect, (-P.ny * ctx.lens[0] + ctx.lens[2]) * t] : null });
        curtain.set({ open: Cu.open, up: Cu.up, spot: Cu.spot, aspect: size.aspect, tan: t, time: ctx.reduce ? 0 : E.time, ground: bg, lens: ctx.lens });
        if (!ctx.reduce && (curtain.busy || Cu.open < 0.98)) ctx.loop = true;
      }
    }
    // a photograph or the wall fills the frame and has its own shadows: the studio's sweep and its contact shadows rest
    const set = [gallery, bench, desk, props.wall, wood, hall, eve, ink, ring, shred].some((o) => o && o.object.visible);
    if (paper.contact) paper.contact.enabled = !set;
    if (paper.raw && paper.raw.backdrop) paper.raw.backdrop.visible = !(set || (reviews && reviews.object.visible));

    /* s13 (T36): the printout. The pages lie on the floor at PRINT.at; the page under the cursor lifts the corner nearest
       to it (the pointer's ray meets the floor). The .obj viewer is camera-relative, held in its DOM slot (ui.js measures
       it: E.layout.s13m) and drawn over everything (world.js turns its depth test off) */
    if (printout) {
      const P = ctx.pr, o = printout.object, kd = Math.min(dt, 0.1), away = clamp(g('shot.w')) > 0.6;
      let busy = false;
      o.position.copy(PRINT.at);
      o.visible = P.w > 0.01 && P.sy > PRINT.syMin + 0.5 && !away;
      if (o.visible) {
        let hx = null, hz = 0;
        if (E.pointer.on && !ctx.reduce) {
          _ca.set((E.pointer.x / size.w) * 2 - 1, -(E.pointer.y / size.h) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
          if (_ca.y < -0.02) { const t = -camera.position.y / _ca.y; hx = camera.position.x + _ca.x * t - PRINT.at.x; hz = camera.position.z + _ca.z * t - PRINT.at.z; }
        }
        printout.hover(hx, hz);
        printout.update(kd);
        if (printout.busy) busy = true;
      }
      const M = E.layout.s13m;
      if (objv) {
        const my = M ? ((M.y - window.scrollY) / size.h) * 100 : -999;
        objv.object.visible = !!M && M.s > 0 && my > -40 && my < 140 && !away;   // camera-relative: whenever its slot is on screen
        if (objv.object.visible) {
          camera.updateMatrixWorld();
          camPoint((M.x / size.w) * 100, my, PRINT.vd, _v); objv.object.position.copy(_v);
          objv.object.quaternion.copy(camera.quaternion);
          objv.object.scale.setScalar((((M.s * PRINT.fill) / size.h) * 2 * PRINT.vd * Math.tan(camera.fov * DEG / 2)) / PRINT.size);
          objv.update(kd);
          if (!ctx.reduce && objv.busy) busy = true;
        }
      }
      P.busy = busy;
    }

    /* s06b (T30): the crease relief. The lines draw with the scroll (one each 0.14 vh) and pre-crease the sheet, then
       relax; the fold under the pointer (or a number's) previews: 30 deg, springing back. Cleared on leaving s06b */
    if (relief) {
      const Rf = ctx.relief, R = ctx.reduce;
      if (Rf.on && A.object.visible) {
        const p = Rf.p, k = R ? 1 : 1 - 0.8 * clamp((p - 1.1) / 0.4);
        const draw = R ? [1, 1, 1, 1, 1, 1, 1] : [1, 2, 3, 4, 5, 6, 7].map((n) => clamp((p - 0.1 - (n - 1) * 0.14) / 0.14));
        const key = k.toFixed(3) + draw.map((d) => d.toFixed(3)).join();
        if (key !== Rf.key) { Rf.key = key; relief.set({ draw, k }); }
        let n = Rf.btn;
        if (!n && E.pointer.on && p < 1.2) {
          _ray.setFromCamera(_rn.set((E.pointer.x / size.w) * 2 - 1, -(E.pointer.y / size.h) * 2 + 1), camera);
          const h = relief.pick(_ray); n = h ? h.n : 0;
        }
        const f = R ? 0 : n;                                           // reduced motion: its line lights up, nothing folds
        if (f !== Rf.fold) { if (Rf.fold) relief.preview(Rf.fold, 0, { instant: R }); if (f) relief.preview(f, 1); Rf.fold = f; }
        Rf.cur = n;
        relief.update(Math.min(dt, 0.1));
        Rf.live = true;
      } else if (Rf.live) { relief.clear(); Rf.live = false; Rf.cur = Rf.fold = 0; Rf.key = ''; }
      Rf.busy = Rf.live && relief.moving;
    }

    /* s05 (T32): the ISO 216 wall, camera-relative at T31's place in the frame, behind the torn pieces; and the confetti the quarters come apart into */
    if (wallMesh) {
      const Wl = ctx.wall, want = Wl.want ? 1 : 0;
      Wl.k = ctx.reduce ? want : Wl.k + (want - Wl.k) * (1 - Math.exp(-Math.min(dt, 0.1) * 5));
      if (Math.abs(want - Wl.k) < 0.003) Wl.k = want;
      Wl.busy = Wl.k !== want;
      wallMesh.visible = Wl.k > 0.003;
      if (wallMesh.visible) {
        camera.updateMatrixWorld();
        const ww = WALL.w * Math.min(1, FRAME / size.aspect);
        const wm = 2 * WALL.d * Math.tan(camera.fov * DEG / 2) * size.aspect * (ww / 100);      // its width, m
        camPoint(WALL.x + WALL.w - ww / 2, WALL.top + (ww * size.aspect * WALL.ar) / 2, WALL.d, _v);
        wallMesh.position.copy(_v); wallMesh.quaternion.copy(camera.quaternion); wallMesh.scale.set(wm, wm * WALL.ar, 1);
        wallMesh.material.opacity = Wl.k;
      }
    }
    if (confetti) {
      const Cf = ctx.conf, qs = E.tear.refuse && confetti.t === 0 || !E.tear.refuse ? ['TL', 'TR', 'BL', 'BR'].map((k) => A.piece(k)).filter(Boolean) : [];
      if (qs.length === 4) { confetti.hold(qs.map((q) => q.object)); Cf.held = true; }
      if (Cf.held) confetti.update(Cf.on ? Math.min(dt, 1 / 20) : 9, E.tear.refuse > 0 && !ctx.reduce);      // off the page (a jump from the menu): at once
      Cf.busy = confetti.busy;
    }

    /* s13b (T37): the cleanup. The session's debris lands in (or beside) the bin one item at a time, the count ticking
       per sheet (ui.js reads ctx.clean.n); the released plane, if any, lands beside it last (it is the sheet still in
       use, so it is not counted). Reduced motion: everything is already in the bin. The cursor pushes the debris: its
       ray meets the floor, and the push is as strong as the pointer is fast. The warm key aims at the bin */
    if (cleanup) {
      const C = ctx.clean, o = cleanup.object, sw = clamp(g('shot.w')), kd = Math.min(dt, 0.1), D = E.session.debris;
      o.visible = C.on && sw > 0.04;
      if (o.visible) {
        if (C.drip) {
          const drop = (it) => { const b = cleanup.drop(it.kind, it.to ? aimAt(it.to) : {}); if (it.to) C.last = b; C.n = Math.max(C.n, it.sheet + 1); C.busy = 4.5; };
          if (ctx.reduce) {
            let any = false;
            while (C.i < D.length) { drop(D[C.i++]); any = true; }
            if (!C.plane && E.release.done) { C.plane = true; cleanup.drop('plane'); any = true; }
            if (any) { for (let k = 0; k < 300; k++) cleanup.update(1 / 60); C.busy = 0; }
          } else {
            C.t -= kd;
            if (C.i < D.length && (C.t <= 0 || D[C.i].to)) { drop(D[C.i++]); C.t = CLEAN.drip; }
            else if (C.t <= 0 && !C.plane && E.release.done) { C.plane = true; cleanup.drop('plane'); C.busy = 3.5; C.t = CLEAN.drip; }
          }
        }
        if (C.moved && !ctx.reduce) {
          // the pointer's ray on the floor (at a crumple's rest height); the push follows the pointer's speed
          _ca.set((E.pointer.x / size.w) * 2 - 1, -(E.pointer.y / size.h) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
          if (_ca.y < -0.05) {
            const t = (0.034 - camera.position.y) / _ca.y;
            _cd.copy(camera.position).addScaledVector(_ca, t);
            if (C.hit) {
              const v = C.hit.distanceTo(_cd) / Math.max(kd, 1 / 120);
              if (v > 0.05) { cleanup.push(_cd.x, _cd.y, _cd.z, 0.11, Math.min(1.1, 0.25 * v)); C.busy = Math.max(C.busy, 2.5); }
              C.hit.copy(_cd);
            } else C.hit = _cd.clone();
          }
        } else if (!E.pointer.on) C.hit = null;
        if (C.busy > 0 || C.moved) { cleanup.update(kd); C.busy = Math.max(0, C.busy - kd); }
        if (C.last) { C.last.thrown += kd; if (C.last.thrown > 0.9) { C.aim = C.last.inside ? 's13b.in' : 's13b.miss'; C.last = null; } }
        // the key on the bin (blended in with the shot), its shadow window over the debris field
        paper.lights.aim(_v.copy(paper.lights.raw && paper.lights.raw.focus ? paper.lights.raw.focus : CLEAN.at).lerp(CLEAN.at, sw));
        if (paper.lights.raw) paper.lights.raw.shadowExtent = lerp(EXTENT0, CLEAN.extent, sw);
      }
    }
    /* s14 (T38): the flock follows your plane into the sun. The key follows its centre (damped), and the planes steer around
       the cursor, projected onto the plane through the flock's centre that faces the camera. Hidden once they are all gone */
    if (flock) {
      const Fk = ctx.flock, o = flock.object;
      if (Fk.on && !Fk.launched) {
        Fk.launched = true; Fk.flying = true;
        // launch() and avoid() take the group's local coordinates
        o.position.copy(camera.position); o.scale.setScalar(FLOCK.scale); o.quaternion.copy(camera.quaternion); o.updateMatrixWorld(true);
        const local = (at, out) => o.worldToLocal(camPoint(...at, out)).toArray();
        flock.launch(local(FLOCK.from, _fa), local(FLOCK.to, _fb));
        Fk.aim.copy(paper.lights.raw && paper.lights.raw.focus ? paper.lights.raw.focus : _v.set(0, STAGE.anchor.y, 0));
      }
      o.visible = Fk.on && Fk.flying;
      if (o.visible) {
        const Pt = E.pointer, kd = Math.min(dt, 0.1), k = FLOCK.scale;
        flockCentre(_fc);                                                 // world
        if (Pt.on) {
          const dc = Math.max(0.5, _fa.copy(_fc).sub(camera.position).dot(camera.getWorldDirection(_fb)));
          o.worldToLocal(camPoint((Pt.x / size.w) * 100, (Pt.y / size.h) * 100, dc, _fa));
          flock.avoid(_fa.x, _fa.y, _fa.z, FLOCK.avoidR / k);
        } else flock.avoid(0, 0, 0, 0);
        flock.update(kd * Fk.rate);                                       // rate: 1 (a test script may slow it)
        Fk.aim.lerp(_fc, 1 - Math.exp(-2.5 * kd));
        paper.lights.aim(Fk.aim);
        if (flock.done) { Fk.flying = false; o.visible = false; }
      }
    }
    paper.setUV(E.uv.k);                                             // s03 dark mode (T10): after setGround and lights.set
  }

  /** s13b: a sheet thrown from beside the visitor at a point of the window (-1..1, down the screen; or the bin): through the bin's opening when that
   *  is on the bin, as far off its middle as the click was, else to the wall or the floor behind it */
  function aimAt(at) {
    const B = cleanup.bin, o = camera.position, r = () => (Math.random() - 0.5) * 0.05, to = new THREE.Vector3(B.c.x + r(), B.H + 0.03, B.c.z + r()), from = new THREE.Vector3(0.06, -0.26, -0.24).applyMatrix4(camera.matrixWorld);
    if (at !== 'bin') {
      _ca.set(at[0], -at[1], 0.5).unproject(camera).sub(o).normalize(); const hit = (t) => _cd.copy(o).addScaledVector(_ca, t), p = hit((B.c.z - o.z) / _ca.z);
      if (Math.abs(p.x - B.c.x) < B.R1 + 0.04 && p.y < B.H + 0.14 && p.y > -0.06) to.x += (p.x - B.c.x) * 0.9;
      else { to.copy(hit((cleanup.wall + 0.05 - o.z) / _ca.z)); if (to.y < 0.04) to.copy(hit((0.04 - o.y) / _ca.y)); }
    }
    return { from, to };
  }
  /** the world point shown at (x %, y %) at distance d along the camera's axis (screenPlace without the DMAX clamp) */
  function camPoint(x, y, d, out) {
    const t = Math.tan(camera.fov * DEG / 2);
    return out.set(((x - 50) / 50) * t * size.aspect * d, ((50 - y) / 50) * t * d, -d).applyMatrix4(camera.matrixWorld);
  }
  /** the flock's centre in world space: the mean of its instances' positions (group-local), through the group */
  function flockCentre(out) {
    const m = flock.mesh, n = m ? m.count : 0;
    if (!n) return out.copy(flock.object.position);
    out.set(0, 0, 0);
    for (let i = 0; i < n; i++) { m.getMatrixAt(i, _fm); out.add(_fp.setFromMatrixPosition(_fm)); }
    return out.divideScalar(n).applyMatrix4(flock.object.matrixWorld);
  }

  /** before the precompile: every output takes its form once, so a mesh the module builds on demand (the boat) exists
   *  when the loader compiles the materials, instead of compiling mid-scroll in s04 */
  function prime() {
    for (let i = 1; i < 8; i++) push(O[i - 1], { boat: OUT_FORMS[i].boat || 0 });
  }

  /** world.js hands over the cleanup once its crumple has loaded and its materials are compiled (T37) */
  function setCleanup(c) { cleanup = c; ctx.clean.live = !!c; }
  /** world.js hands over the printout and the .obj viewer once their pages are loaded and compiled (T36) */
  function setPrintout(pr, ov) { printout = pr; objv = ov || null; ctx.pr.live = !!pr; }
  /** world.js hands over the crease relief once its shader variant is compiled (T30) */
  function setRelief(r) { relief = r || null; }
  /** world.js hands over the s05 wall and confetti once built and compiled (T32) */
  function setS05(o) { confetti = (o && o.confetti) || null; wallMesh = (o && o.wall) || null; }
  /** world.js hands over the review set once its illustrations have loaded (T19) */
  function setReviews(r) { reviews = r; }
  /** world.js hands over the printer once its content is set and compiled (T27) */
  function setPrinter(pr, n) { printer = pr; printN = n; ctx.print.live = !!pr; ctx.print.say = (line, note) => pr.say(line, note); }

  return { setRelief, setS05, claim, apply, prime, ctx, setCleanup, setReviews, setPrinter, setPrintout };
}
