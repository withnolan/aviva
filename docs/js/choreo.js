// choreo.js: brief Part 2B as code. Each section claims a pose for the camera, the lights and the sheet(s) from
// its own progress p (viewport heights into the section); state.js blends the claims; springs damp them; apply()
// turns them into the scene. Screen-space poses (x %, y %, size = projected long side in % of the viewport height,
// rx/ry/rz in degrees) are resolved against the live camera, so the sheet stays exactly where the brief puts it.
import * as THREE from 'three';
import { kf, seg, clamp, lerp, smooth, smoothstep, ease } from './util.js';
import { E, INTRO } from './events.js';
import { DEG, A4, STAGE, DMAX, heroFraming } from './scene.js';
import { PORTRAIT } from './portrait.js';
import { SHOT } from './bench.js';
import { EVENING } from './evening.js';
import { FEATURES } from './config.js';

const FLOOR_ANCHOR = new THREE.Vector3(0, 0, 0);
export const SIZE_SCALE = { A5: Math.SQRT1_2, A4: 1, A3: Math.SQRT2 };
const STUDIO = new THREE.Color('#ECEBE7'), INK = new THREE.Color('#1F1B6E');
const LOOPED = new Set(['s04', 's08', 's14']);    // sections with time-based motion (sway, breathing, the sun's rays)
// s14 (T38): the flock's path in screen terms at launch (x % from x0 to x1, level at y %: yA with the stage pinned, the
// sky above the credit; yB at the end of the page, the sky above the credit once the footer covers the lower half),
// its depth (m from the camera, in front of the studio's sweep) and its scale: the module flies real-size darts with
// boid distances in metres, so the whole group is scaled (with world.js's size 1.2: ~120 mm darts, 60-90 px at
// 1440 x 900, the flock ~170 px tall). roll: the formation is banked 35 deg about its course (the screen's x), tops
// toward the camera, so the darts read as lit triangles rather than edge-on slivers. avoidR: the cursor's keep-out
// radius in world metres
const FLOCK = { x0: -16, x1: 118, yA: 27, yB: 17.5, depth: 2.9, scale: 0.32, roll: 35, avoidR: 0.16 };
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
  const { A, B, F, O, hero = null, bench = null, rim = null, desk = null, portrait = null, lineup = null, gens = null, flock = null, arena = null, gallery = null, wood = null, hall = null, eve = null } = sheets;
  let cleanup = null;                              // s13b (T37): built on approach by world.js (setCleanup)
  let relief = null;                               // s06b (T30): set by world.js (setRelief)
  let confetti = null, wallMesh = null;            // s05 (T32): built on approach by world.js (setS05)
  let reviews = null;                              // s09 (T19): built on approach by world.js (setReviews)
  let printer = null, printN = 0;                  // s06 (T27): built on approach by world.js (setPrinter)
  let printout = null, objv = null;                // s13 (T36): built on approach by world.js (setPrintout)
  const crowd = arena && arena.crowdSet;           // s10 (T16): the cranes, in the arena's frame  // the product, second instance, falling output 1, outputs 2–8, the letters (letters.js)
  const ctx = {
    M: false, reduce: false, time: 0, hero: null, loop: false,
    tear: { p1: 0, s1: 0, p2: 0, s2: 0, live: false, fall: 0 }, rel: { plane: 0, fly: 0, fade: 1 },
    out: { off: 0, lineY: 118, spacing: 26, drop: 0, on: false }, s07: 0, sizeChoice: 'A4', heroOn: false,
    ground: null,                                  // THREE.Color set every frame by the world from grounds.js
    flock: { on: false, launched: false, flying: false, lift: 0, rate: 1, aim: new THREE.Vector3() },   // s14 (T38)
    // s13b (T37): live once the cleanup exists; n = the count so far (1 + the sheets whose debris has landed); i = the
    // next debris item; t = time to the next drop; busy = seconds of physics still to run; q* = the last pointer
    // s09 (T19): the review set; cur = the quote the scroll is on, hover = the standee under the pointer, show = in focus
    revs: { on: false, enter: 0, exit: 0, cur: -1, hover: -1, show: -2, busy: 0, moved: false, qx: -1, qy: -1, look: false },
    // s10 (T16): the arena; easel poses on screen (claim), the board window and the label points (px, apply), spots
    arena: { on: false, votes: 0, kA: 1, kB: 1, win: { x: 0, y: 0, w: 0, h: 0 }, lab: { A: { x: 0, y: 0 }, B: { x: 0, y: 0 } }, qx: -1, qy: -1 },
    // s06 (T27/T28): the printer (f = the entry at the print head, from ui.js; head/edge = the DOM label's anchor, px)
    // and the torch (k eased 0..1, at = the cursor on the sheet, rest metres)
    print: { on: false, live: false, f: 0, head: { x: 0, y: 0 } },
    torch: { want: false, k: 0, at: [0, 0], used: false },
    clean: { on: false, live: false, drip: false, n: 1, i: 0, t: 0, busy: 0, plane: false, moved: false, qx: -1, qy: -1, hit: null },
    // s05 (T32): the wall (want/k: shown, eased) and the refusal's confetti (on: s05 or s06 on screen)
    wall: { want: 0, k: 0, busy: false }, conf: { on: false, fired: false, busy: false },
    // s06b (T30): the relief (on: claimed; live: set on the sheet; cur: the fold pointed at; fold: the one lifted; btn: a number's preview)
    relief: { on: false, live: false, p: 0, cur: 0, fold: 0, btn: 0, busy: false, key: '', qx: -1, qy: -1 },
    // s13 (T36): the printout; w = its shot's weight (sprung), sy = the band's centre on screen (%), busy = a corner or
    // the viewer still easing
    pr: { on: false, live: false, w: 0, sy: 50, busy: false, qx: -1, qy: -1 },
  };


  /* ------------------------------------------------------------------ the hero letters (brief 10.3, decision #31) */
  // letters.js draws them (five module Sheets and the "4", in its own frame at the world origin); this file only drives
  // them: H2-H4 from E.intro.clock, H5-H8 from the scroll, the cursor lean and the I's glint (T6). heroClaim() writes
  // ctx.heroL[i] (the state for hero.set(i, ...)), ctx.heroFour and ctx.heroCam (restCamera, the rig blends to it); at
  // H9 the sheet A takes over from the I at the same pose (ctx.heroPose) and becomes the product.
  const HERO = {
    start: 0.4, gap: 0.12, fall: 1.1, drop: 0.5, leanDeg: 3,
    xn: [-0.53, -0.21, 0, 0.21, 0.53],                                   // the letters' screen x at rest (NDC)
    turn: [[0.10, 0.40], [0.25, 0.55], [0.40, 0.70], [0.25, 0.55], [0.10, 0.40]],
    open: [[0.40, 0.80], [0.55, 0.95], [0.70, 1.10], [0.55, 0.95], [0.40, 0.80]],
    merge: [[0.80, 1.25], [0.95, 1.35], null, [0.95, 1.35], [0.80, 1.25]],
    back: [0.004, 0.002, 0, 0.002, 0.004],
  };
  const LONE = gallery ? { y: 58.5, size: 43 } : { y: 52, size: 46 };     // on the photograph the headline is white: the sheet stays clear of it
  const TILT = { rx: 5, ry: -12, rz: 1.5 };                              // the lone sheet's pose at H9 and the s02 lead-in: seen a little from the side
  const REST = hero ? hero.restLayout() : null, STAGE_H = hero ? hero.restStage() : null;
  const CONTACT0 = paper.contact ? paper.contact.uniforms.uCS.value.z : 0, EXTENT0 = paper.lights.raw ? paper.lights.raw.shadowExtent : 0.6;
  ctx.heroL = [0, 1, 2, 3, 4].map(() => ({ visible: false, fold: 1, pose: 1, x: 0, z: 0, lift: 0, yaw: 0, flutter: 0 }));
  ctx.heroFour = { opacity: 0, visible: false };
  // the hero's rendered room (gallery.js): on, and what gallery.set() takes this frame
  ctx.gal = { on: false, sun: 0, full: 0, wipe: 9, plate: [0, 0, 0, 0, 0], four: 0, fade: 1, window: { k: 0, dx: 0, dz: 0 } };
  /** c: the intro clock; p: s01's progress; q: s02's. The room fades up in the shade, the sun comes in while the sheets fall, and
   *  each letter puts on its rendered surface once it has settled; the first scroll takes the pictures off again and the live
   *  sheets, in the same light, carry on. In s02 the sun goes down and the room sinks into the charcoal */
  function roomClaim(S, c, p, q = 0) {
    const R = ctx.reduce, G = ctx.gal, live = R ? (p > 0.1 ? 0 : 1) : 1 - seg(p, 0.02, 0.18);
    G.on = q < 0.62;
    G.fade = Math.max(1 - seg(c, 0, 0.5), seg(q, 0.25, 0.6));
    G.sun = (R ? 1 : seg(c, 0.35, 2.1, ease.inOut)) * (1 - seg(q, 0, 0.4));
    G.full = live; G.wipe = R ? 9 : lerp(-0.6, 0.9, seg(c, 1.6, 2.8, ease.linear));
    for (let i = 0; i < 5; i++) G.plate[i] = live * (R ? 1 : seg(c, 1.8 + 0.12 * i, 2.5 + 0.12 * i));
    G.four = (R ? 1 : seg(c, 2.4, 3.0)) * (1 - seg(p, 0, 0.15));
    // the window's light on the live sheets; for the lone sheet, which floats above the pool, the beam rises with it and drifts
    const up = R ? (p > 0.1 ? 1 : 0) : seg(p, 0.9, 1.5);
    G.window.k = 1; G.window.dx = lerp(0, 0.62 + 0.10 * (p - 1.5), up); G.window.dz = lerp(0, 0.60, up);
    S.light('gallery', G.sun); S.light('galleryShade', 1 - G.sun);
    S.set('A.trans', lerp(0.42, 0.24, seg(q, 0.2, 0.6)));
  }
  ctx.heroCam = null; ctx.heroLetters = false; ctx.heroP = 0; ctx.heroIntro = 0; ctx.heroDone = false;
  const _hcT = new THREE.Vector3();
  ctx.heroPose = { pos: new THREE.Vector3(REST ? REST.xs[2] : 0, A4.h / 2, REST ? REST.zs[2] : 0), quat: new THREE.Quaternion() };
  function heroClaim(c, p) {
    const R = ctx.reduce;
    ctx.heroLetters = true; ctx.heroP = p;
    for (let i = 0; i < 5; i++) {
      const o = ctx.heroL[i];
      const open = R ? (p > 0.1 ? 1 : 0) : seg(p, HERO.open[i][0], HERO.open[i][1]);     // H7
      const turn = R ? 0 : seg(p, HERO.turn[i][0], HERO.turn[i][1]);                     // H6
      const mw = HERO.merge[i], m = mw ? (R ? (p > 0.1 ? 1 : 0) : smooth(seg(p, mw[0], mw[1], ease.linear))) : 0;   // H8
      o.visible = m < 0.999 && !(i === 2 && p >= 1.1);                 // the I hands over to A at H9
      o.fold = 1 - open;
      o.pose = 1 - open;                                                 // pose 0 = upright, recto to the camera (airQuat)
      o.lift = (A4.h / 2) * open;                                        // unfolded, it stands on its edge
      o.flutter = 0;
      o.yaw = lerp(REST.yaws[i], i < 2 || i === 2 ? Math.PI / 2 : -Math.PI / 2, turn);
      o.lean = 1 - turn;
      o.x = lerp(REST.xs[i], REST.xs[2], m); o.z = lerp(REST.zs[i], REST.zs[2] - HERO.back[i], m);
    }
    // H3: the "4"; it leaves by 0.15 vh (H5)
    ctx.heroFour.opacity = (R ? 1 : seg(c, 2.1, 2.5)) * (1 - seg(p, 0, 0.15));
    ctx.heroFour.visible = ctx.heroFour.opacity > 0.002;
  }

  /* ------------------------------------------------------------------ the s02 micrometer (bench.js) */
  // key, fade: its light and its fade in from the ground; open: mm between the jaws; px, py, lamp: the cursor, a little behind (apply)
  ctx.bench = { on: false, key: 0, fade: 0, open: 3.1, stackOn: false, px: 0, py: 0, lamp: 0 };
  ctx.rimOn = 0;
  ctx.eve = { on: false, fade: 0 };                                          // s13b's evening room (evening.js)
  ctx.hall = { on: false, fade: 0, wash: 0, x: 0, k: 0 };                   // s08 and s09's stage (theatre.js): wash = the whole row lit (s08); x, k = the follow spot, eased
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
  ctx.gens = { on: false, was: false, y: 134, size: 130, px: 0, py: 0, px0: 0, py0: 0, lit: [0, 0, 0, 0, 0, 0, 0], tilt: 0, settle: 0, busy: false,
    dom: Array.from({ length: 7 }, () => ({ x: 0, y: 0 })), bal: { x: 0, y: 0 }, pans: { sheet: { x: 0, y: 0 }, jar: { x: 0, y: 0 } } };
  const _gp = new THREE.Vector3(), _gq = new THREE.Quaternion(), _gv = new THREE.Vector3(), _gw = new THREE.Vector3(), _gsc = {};
  ctx.lineup = { on: false, model: 'base', count: 1, from: 1, to: 1, t: 1, dur: 0.9, bind: 0, wrap: 0, busy: false };
  const _lq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), _lv = new THREE.Vector3();
  ctx.port = { on: false, y: 107, sel: 0, rk: 0, t: 0, busy: false, px: 0, py: 0, dom: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }], hint: { x: 0, y: 0 }, ream: { x: 0, y: 0 } };
  const _pp = new THREE.Vector3(), _pq = new THREE.Quaternion(), _pv = new THREE.Vector3(), _psc = {};
  const _pf = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  ctx.pip = { on: false, y: -32, form: 0, ink: 1 }; ctx.inkTime = 0; ctx.bleedFlat = false; ctx.bleedTone = 1; ctx.inkTok = null;
  // s07 (T14): the ink front's centre (sheet rest m) drifting toward the pointer; t and Rmax after the compensation;
  // what the DOM needs (ui: scale bar, timer, the text that inverts as the ink passes under it)
  ctx.ink = { x: 0, y: 0, tx: 0, ty: 0, t: 0, rmax: 34.5, moving: false, px: 0, py: 0 };
  ctx.inkDom = { on: false, pxPerMm: 1, sx: 0, sy: 0, sr: 0, cov: 0, cx: 0.5, cy: 0.5, seed: 3.1, scale: 1, aspect: 1.6 };
  const _bq = new THREE.Quaternion();

  /* ------------------------------------------------------------------ claims, one per section (brief 2B) */
  const C = {
    s01(S, p) {
      // brief 10.3. H1-H4 run on E.intro.clock (main.js playIntro), H5-H9 on scroll inside the 2 vh hold.
      const I = E.intro, R = ctx.reduce, c = R ? INTRO.end : I.clock;
      if (I.started && !I.done) ctx.loop = true;
      const h9 = R ? (p > 0.1 ? 1 : 0) : seg(p, 1.1, 1.5);                // H9: the product stands free, the camera levels
      S.set('cam.floor', 0); S.set('cam.pitch', 0); S.set('cam.push', 0); S.set('cam.panY', 0);
      if (hero) {
        const C0 = hero.introCamera(c, size.aspect);
        // H7-H8: an upright, unfolded sheet is 297 mm tall, twice a letter. The camera eases back while they open, so
        // the baseline stays at 66 % and the top edge never rises above 25 % (under the h1)
        const k7 = R ? 0 : ease.inOut(seg(p, 0.3, 0.9, ease.linear));
        if (k7 > 0) {
          const Fw = Math.max(C0.dist * 2 * Math.tan(C0.fov * DEG / 2), A4.h / (0.66 - 0.25)), dw = Fw / (2 * Math.tan(C0.fov * DEG / 2));
          _hcT.set(C0.target.x, lerp(C0.target.y, (0.66 - 0.5) * Fw, k7), C0.target.z);
          ctx.heroCam = { target: _hcT, dist: lerp(C0.dist, dw, k7), pitch: C0.pitch, fov: C0.fov };
        } else ctx.heroCam = C0;
        ctx.heroIntro = c;
        S.set('cam.hero', 1 - h9);
        heroClaim(c, p);
        // T6: the letters lean toward the cursor at rest (<= 3 deg, eased by the springs); the I glints as it passes
        const P = E.pointer, live = P.on && !R && p < 0.1 && I.done;
        S.set('hero.lx', live ? P.nx : 0); S.set('hero.lon', live ? 1 : 0);
        S.set('hero.glint', live && Math.abs(P.nx) < 0.06 ? 1 : 0);
      }
      S.many('A.', { on: hero ? (p >= 1.1 || (R && p > 0.1) ? 1 : 0) : 1, op: 1, world: 1 - h9, x: 50, ...LONE, ...TILT });
      S.set('world.print', 0); S.set('world.shadow', 1);
      const k1 = R ? 1 : seg(c, 0, 0.4);                                   // H1: the studio fades up under the drawing
      // backs and inner faces turned away from the key read as grey card: while the sheets fall and turn (H2, H6-H8) a
      // soft, even fill (card5) joins the letters' key; at rest and for the product (H9) it is the letters' key alone
      const fillB = R ? 0 : 0.4 * Math.max(seg(c, 0.3, 0.6) * (1 - seg(c, 2.2, 2.9)), seg(p, 0.05, 0.3) * (1 - seg(p, 1.25, 1.5)));
      const one = R ? (p > 0.1 ? 1 : 0) : seg(p, 0.45, 1.15);             // the letters open into flat sheets: their light turns to the lone sheet's
      if (gallery) roomClaim(S, c, p);
      else { S.light('s00', 1 - k1); S.light('letters', k1 * (1 - fillB) * (1 - one)); S.light('sheet', k1 * (1 - fillB) * one); S.light('card5', k1 * fillB); }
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
      if (gallery && p < 0.62) roomClaim(S, INTRO.end, 2, p);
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
      // 5-5.4 vh the set reframes right of the coda's text column with a slight push-in; 6.6-7 vh the sheet lifts off
      // and exits upwards while the room goes dark. Bd.* is where the desk has it lying (no entry/exit moves).
      const bx = M ? 50 : kf(p, [[5, 50], [5.4, 58]]), by = M ? 47 : kf(p, [[5, 59], [5.4, 58]]), bs = M ? 32 : kf(p, [[5, 40], [5.4, 41]]);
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
        y: ctx.reduce ? kf(p, [[0, 37], [3.2, 37]]) : kf(p, [[0, -30], [0.8, 40], [1.6, 52], [2.5, 74], [3.2, 37]]),
        dz: kf(p, [[0, 0.16], [0.8, 0.18], [1.6, 0.12], [2.3, 0.09], [2.8, 0]]),
        rx: ctx.reduce ? 0 : kf(p, [[0, -25], [0.8, 18], [1.6, -20], [2.5, 12], [3.2, 0]]),
        ry: ctx.reduce ? 0 : kf(p, [[0, -30], [0.8, 24], [1.6, -26], [2.5, 10], [3.2, 0]]),
        rz: ctx.reduce ? 0 : kf(p, [[0, 14], [0.8, -12], [1.6, 10], [2.5, -6], [3.2, 0]]),
      });
      if (ctx.reduce) S.set('F.on', p > 2.4 ? 1 : 0);
      S.set('O.catch', ctx.reduce ? 1 : seg(p, 2.8, 3.2));
      S.many('O.', { on: p > 2.35 ? 1 : 0, line: seg(p, 2.4, 2.8), lineY: 18 + 100 * (1 - pan) - 56 * seg(p, 7.6, 8),   // out of the frame by the hand-over
        offset: off, drop: seg(p, 7.6, 8) });
      const k = seg(p, 7.3, 8); S.light('noon', (1 - off / 7) * (1 - k)); S.light('dusk', off / 7 * (1 - k)); S.light('s05', k);
      S.setEnum('A.gen', 's04');
    },
    s05(S, p) {
      const M = ctx.M, T = E.tear;
      // the dropped output becomes the hero sheet; it settles, folds in half, unfolds; then the tears
      const fresh = p >= 4.75;
      S.many('A.', { on: 1, op: 1, x: !fresh ? 50 : (M ? 50 : 70),
        y: !fresh ? kf(p, [[0, 60], [0.4, 49], [1.6, 49], [1.9, 52]]) : kf(p, [[4.75, -32], [5, 50, ease.out]]),
        size: !fresh ? kf(p, [[0, 40], [0.4, M ? 40 : 46]]) : (M ? 34 : 40), ry: !fresh ? 0 : -18, rx: 0, rz: 0,
        halving: kf(p, [[0.6, 0], [1.05, 1, ease.inOut], [1.2, 1], [1.6, 0, ease.inOut]]),
        creaseMid: !fresh && p > 1.25 ? 1 : 0 });
      S.set('O.on', 0); S.set('F.on', 0);
      S.setEnum('A.gen', !fresh ? 't' : 'f' + (E.arena.genA || 0));
      const p1 = Math.max(T.p1, seg(p, 1.95, 2.4, ease.linear));
      const s1 = Math.max(T.split1, seg(p, 2.4, 2.75));
      const p2 = s1 > 0.98 ? Math.max(T.p2, seg(p, 2.95, 3.4, ease.linear)) : 0;
      const s2 = p2 >= 1 ? Math.max(T.split2, seg(p, 3.4, 3.75)) : 0;
      const live = !fresh && p > 1.6;
      Object.assign(ctx.tear, { p1: live ? p1 : 0, s1: live ? s1 : 0, p2: live ? p2 : 0, s2: live ? s2 : 0, live, fall: seg(p, 4.4, 4.75) });
      S.many('T.', { on: live && p1 > 0 ? 1 : 0, p1: live ? p1 : 0, p2: live ? p2 : 0, split1: live ? s1 : 0, split2: live ? s2 : 0, fall: seg(p, 4.4, 4.75) });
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
        x: lerp(M ? 50 : 70 + 3 * (c.drift || 0), 50, end), y: lerp(M ? 17 : 50, 50, end), size: lerp(M ? 19 : 40, 46, end),   // T30: s06b's 46 vh%
        ry: kf(p, [[0, -18], [3.3, 18, ease.linear], [4, 0]]), rx: 0, rz: 0,
        bend: 1.5 * (1 - end), map: c.map || 0, wm });
      const dbl = c.double || 0;
      S.many('B.', { on: dbl > 0.02 ? 1 : 0, op: 1, x: (M ? 50 : 70) + 15 * dbl + (M ? 0 : 3 * (c.drift || 0)), y: M ? 17 : 50,
        size: M ? 19 : 40, ry: kf(p, [[0, -18], [3.3, 18, ease.linear]]), dz: -0.03, rx: 0, rz: 0, bend: 1.5 });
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
      const dolly = R ? (p > 0.6 ? 1 : 0) : seg(p, 0, 1.2, ease.inOut);
      const back = R ? (p > 3.9 ? 1 : 0) : seg(p, 4.0, 4.5, ease.out);
      const macroSize = 420;
      ctx.s07 = p < 0.6 ? 0 : p < 2.4 ? 1 : p < 3.9 ? 2 : 3;      // the reduced-motion cross-dissolve steps
      S.many('A.', { on: 1, op: 1,
        x: 50 - (E.loupe.x - 0.5) * 8 * seg(p, 1.2, 1.4) * (1 - back), y: lerp(50, ctx.M ? 26 : 32, back),
        size: back > 0 ? lerp(macroSize, ctx.M ? 22 : 30, back) : lerp(60, macroSize, dolly), rx: 0, ry: 0, rz: 0,
        macro: seg(p, 0.6, 1.2) * (1 - seg(p, 4.0, 4.2)), dot: seg(p, 4.1, 4.3), trans: lerp(0.24, 0.36, back) });
      S.set('cam.fov', R ? (p < 0.6 || p > 3.9 ? 30 : 22) : kf(p, [[0, 30], [1.2, 22], [2.8, 22], [3.4, 26], [4.0, 26], [4.5, 30]]));
      const front = R ? (p > 2.4 ? 1 : 0) : seg(p, 2.4, 3.4, ease.linear);
      // T14: a glass pipette comes down from the top (2.0-2.15 vh), a drop swells at its tip (2.15-2.2) and falls to the
      // sheet (2.2-2.4), and the pipette lifts away (2.3-2.55); the ink column in it drops a little as the drop leaves
      const P = ctx.pip;
      P.on = !R && p > 1.98 && p < 2.56;
      P.y = kf(p, [[2.0, -32], [2.15, 31, ease.out], [2.3, 31], [2.56, -48, ease.in]]);
      P.form = seg(p, 2.15, 2.2); P.ink = 1 - 0.18 * seg(p, 2.17, 2.23);
      S.set('ink.dropOn', p > 2.15 && p < 2.62 && !R ? 1 : 0);
      S.set('ink.drop', seg(p, 2.2, 2.4, ease.in));
      ctx.inkTime = p < 2.4 ? 0 : 12 * seg(p, 2.4, 3.4, ease.linear) + 8 * seg(p, 3.4, 3.95, ease.linear);   // the timer (s)
      // on-demand rendering: keep drawing while the ink is still following a pointer that moved (inkFollow, apply)
      const Ik = ctx.ink, Pq = E.pointer;
      if (!R && front > 0 && p < 3.95 && (Ik.moving || Pq.x !== Ik.px || Pq.y !== Ik.py)) ctx.loop = true;
      Ik.px = Pq.x; Ik.py = Pq.y;
      // the sheet's own front ends under the full-screen ink (3.95): the sheet that surfaces at the pull-back is white
      S.set('ink.front', R ? (p < 4.0 ? front : 1 - seg(p, 4.1, 4.4)) : p < 3.95 ? front : 0);
      S.set('ink.grade', seg(p, 2.4, 2.55) * (1 - (R ? seg(p, 4.0, 4.1) : seg(p, 3.94, 3.95))));
      // the screen-space front: 0.4 at the hand-over (3.4) to every pixel by 3.93; then, as the camera pulls back, the
      // ink lifts off evenly (a flat fade over 4.1-4.32, once the shrinking sheet no longer fills the frame), so the white
      // sheet surfaces in the ink world without a flash
      ctx.bleedFlat = !R && p >= 3.94;
      const bleed = R || p < 3.4 ? 0 : p < 3.94 ? 0.4 + 0.6 * seg(p, 3.4, 3.93, ease.linear) : 1 - seg(p, 4.1, 4.32, ease.inOut);
      S.set('ink.bleed', bleed);
      ctx.bleedTone = seg(p, 3.4, 3.7);                 // its colour: from the sheet's lit ink at the hand-over to the token
      S.set('bg.ink', p >= 3.95 || (R && p >= 3.4) ? 1 : 0);
      S.setEnum('ground', p >= 3.9 || (R && p >= 3.4) ? 'ink' : 'paper');
      const toInk = seg(p, 3.9, 4.2);
      S.light('s07', 1 - toInk); S.light('s08', toInk);
      S.setEnum('A.gen', 'f' + (E.arena.genA || 0));
    },
    s08(S, p) {
      const M = ctx.M;
      if (!M && gens) {
        // T34: the camera tilts down from the floating sheet to the generations stage (0-0.55 vh); the stage holds while
        // the callouts step (0.6-2 vh); the sheet comes back in s09, from below with the cast
        const G = ctx.gens, up = seg(p, 0, 0.55);
        S.many('A.', { on: up < 0.99 ? 1 : 0, op: 1, x: 50, y: lerp(32, -34, ease.in(up)), size: 30, ry: 0, rx: 0, rz: 0, dot: 1, trans: 0.36 });
        G.on = p > 0.02 && p < 2.98;
        // the row stands on the boards, 0.36 m below the eye (theatre.py), as close as the window is wide
        G.size = Math.min(158, 76 * size.aspect); const foot = 50 + 0.36 / (2.1 / (G.size / 100)) * 100;
        G.y = p <= 2 ? lerp(134, foot, ease.out(seg(p, 0.05, 0.65))) : foot - 100 * (p - 2);
        Object.assign(ctx.hall, { on: true, fade: seg(p, 0, 0.45), wash: seg(p, 0.3, 0.8) * (1 - seg(p, 2.5, 3)) });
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
      const M = ctx.M, mv = seg(p, 3.6, 4), top = Math.max(33, (E.layout.s09Top || 0) + 2), sz = clamp(72 - top, 26, 34);
      const yM = kf(p, [[0, 52], [0.35, 52], [0.8, -30], [3.4, -30], [4, 46]]);
      const eA = !M && arena ? easelPose('A', _eA) : null;           // T16: it lands on lectern A's easel for s10
      S.many('A.', { on: 1, op: 1, x: lerp(50, eA ? eA.x : M ? 28 : 35, mv), y: M ? yM : lerp(lerp(134, top + sz / 2, smooth(seg(p, 0, 0.6))), eA ? eA.y : 50, mv),   // up with the cast, below the quotes
        size: M ? kf(p, [[0, 18], [3.4, 18], [4, 24]]) : lerp(sz, eA ? eA.size : 40, mv),
        ry: 15 * Math.sin(p * 1.7) * (1 - mv), rx: 0, rz: 0, dot: 1, dogEar: (E.cues.dogEar || 0) * (1 - mv),
        creaseDog: E.cues.dogEarSeen && p > 3.7 ? 1 : 0 });
      S.setEnum('A.curlCorner', 'tr');
      // T19: the office after hours. The six standees rise into the room below the sheet (0-0.6 vh) and leave at the
      // end; one quote at a time from 0.55 vh, one per 0.55 vh (brief: without a pointer they play in order); the
      // pointer's standee takes the focus (apply)
      const Rv = ctx.revs;
      Rv.on = !M && !!reviews && p < 3.98;
      Rv.enter = smooth(seg(p, 0, 0.6)); Rv.exit = smooth(seg(p, 3.5, 3.95));
      Rv.cur = p < 0.55 ? -1 : Math.min(5, Math.floor((p - 0.55) / 0.55));
      Rv.show = Rv.on && Rv.hover >= 0 ? Rv.hover : Rv.cur;
      Rv.moved = E.pointer.on && (E.pointer.x !== Rv.qx || E.pointer.y !== Rv.qy); Rv.qx = E.pointer.x; Rv.qy = E.pointer.y;
      if (Rv.on && (Rv.moved || Rv.busy > 0)) ctx.loop = true;
      Object.assign(ctx.hall, { on: true, fade: 1 - seg(p, 3.6, 3.98), wash: 0 });
      S.set('bg.grad', 1);
      S.set('bg.ink', 1); S.setEnum('ground', 'ink');
      S.light('s09', 1);
      S.setEnum('A.gen', 'f' + (E.arena.genA || 0));
    },
    s10(S, p) {
      const M = ctx.M, V = E.arena, exit = seg(p, 2.2, 2.9);
      // brief: (35 | 65, 50), 40 vh%; on a short screen the pair shrinks and drops just enough to clear the header
      // (its bottom edge, measured by ui.js) and keep above the RESPONSE labels at 72 %
      const top = (E.layout.s10Top || 0) + 2;
      let ax = M ? 28 : 35, bx = M ? 72 : 65, sz = M ? 24 : clamp(70 - top, 28, 40), sy = M ? 46 : Math.max(50, top + sz / 2), ay = sy, by = sy;
      let lean = 0, ryA = 0, ryB = 0;
      // T16: with the arena, each sheet stands on its lectern's easel (leaning back 12 deg, turned toward centre)
      const Ar = ctx.arena;
      Ar.on = !M && !!arena && p < 2.9;
      if (!M && arena) {
        const eA = easelPose('A', _eA), eB = easelPose('B', _eB);
        ax = eA.x; ay = eA.y; bx = eB.x; by = eB.y; sz = eA.size; lean = 12 - AV.tilt; ryA = eA.ry; ryB = eB.ry;
        if (Ar.on && !ctx.reduce) ctx.loop = true;                    // the cranes breathe and follow the cursor
      }
      const win = V.winner || 'A';
      const pose = (who) => {
        const isLoser = V.loser === who, base = who === 'A' ? ax : bx;
        let x = who === 'B' ? lerp(125, bx, seg(p, 0, 0.5)) : base, y = who === 'A' ? ay : by;
        if (isLoser) { y += 70 * V.roll - 75 * (1 - V.drop); x += 6 * V.roll; }
        if (who === win) y = lerp(y, -32, exit); else x = lerp(x, 135, exit);
        return { x, y, size: sz, rx: lean + 10 * V.bow + (isLoser ? 50 * V.roll : 0), ry: who === 'A' ? ryA : ryB, rz: isLoser ? 120 * V.roll : 0,
          crumple: isLoser ? V.crumple : 0, op: isLoser ? V.fade : 1 };
      };
      const a = pose('A'), b = pose('B');
      S.many('A.', { on: V.loser === 'A' && V.hidden ? 0 : 1, ...a, dot: 1, creaseDog: E.cues.dogEarSeen ? 1 : 0 });
      S.many('B.', { on: (V.loser === 'B' && V.hidden) || p < 0.02 ? 0 : 1, ...b });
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
      // (2.3-3.0, the same ease as the table); from 3.0 the stage scrolls away and the portrait goes with it
      const away = seg(p, 2.3, 2.8);
      // the lineup's stack grows behind the sheet (apply): as it does, the sheet turns 12 deg so its bound side reads, and
      // for the ream the camera eases back 8 % and tilts down 6 deg so the top and the side of the 5 cm block both read
      const Lu = ctx.lineup, grow = clamp((Lu.count - 1) / 79), ream = clamp((Lu.count - 80) / 420);
      Lu.on = !M && away < 0.995;
      if (Lu.busy) ctx.loop = true;
      S.many('A.', { on: away < 0.995 ? 1 : 0, op: 1, x: M ? 50 : 62, y: lerp(M ? 64 : 52, -36, ease.in(away)), size: lerp(lerp(M ? 26 : 44, 40.5, ream), 36, away),
        rx: -8 - 6 * ream, ry: 12 * grow, rz: 0, rest: 1 - ream, scale: SIZE_SCALE[choice], dot: 1, creaseDog: E.cues.dogEarSeen ? 1 : 0 });
      ctx.sizeChoice = choice;
      S.setEnum('D.mode', away < 0.1 ? 'size' : 'none');
      const P = ctx.port, Pq = E.pointer;
      P.on = !M && p > 2.28 && p < 3.75;
      P.y = p <= 3 ? 27 + 80 * (1 - seg(p, 2.3, 3.0)) : 27 - 100 * (p - 3);
      if (P.on && (P.busy || Pq.x !== P.px || Pq.y !== P.py)) ctx.loop = true;   // the riffle and the spot need frames
      P.px = Pq.x; P.py = Pq.y;
      S.setEnum('A.gen', 'f' + (E.arena.genA || 0));
      S.light('s12', 1); S.many('W.', { on: 1, d: 1.345 + 0.06 * ream, sun: 4 });
    },
    s13(S, p) {
      S.many('A.', { on: 0, y: -40 });
      // 1.7 -> 2 vh: the camera lowers toward the floor for s13b (brief 2B), into the cleanup's shot
      const k = seg(p, 1.7, 2.0);
      if (printout && !ctx.reduce) printClaim(S);                    // T36: the printout shot, its centre on the page band
      if (k > 0) cleanClaim(S, smooth(k), false);
      // the printout keeps the print room's neutral key (studio white: a warm key turns the pages cream, #24), then the evening sun
      const sun = seg(k, 0, 0.4); S.light('s12', 1 - sun); if (sun > 0) S.light('evening', sun);      // before the room shows: its shadows never swing
      S.setEnum('A.gen', 's13');
    },
    s13b(S, p) {
      // the debris lands from the start; 0.5 -> 0.85 vh the camera lifts back to the stage, where the s14 sheet is already
      // rising from below, under the heading: no empty screen between the two
      const lift = seg(p, 0.5, 0.85);
      cleanClaim(S, 1 - smooth(lift), true);
      S.many('A.', { on: lift > 0.75 ? 1 : 0, op: 1, x: 50, y: lerp(126, 104, lift), size: ctx.M ? 32 : 42, rx: 0, ry: 180, rz: 0, plane: 0, paint: 1, dot: 1 });
      S.setEnum('A.paintFace', -1);
      const gone = seg(lift, 0.6, 1); S.light('evening', 1 - gone); if (gone > 0) S.light('predawn', gone);
      S.setEnum('A.gen', 's14');
    },
    s14(S, p) {
      const M = ctx.M, Rl = E.release, R = ctx.reduce;
      // scroll-scrubbed release (brief 10.3 E4): the fold 1.8 -> 2.12, the glide 2.12 -> 2.46; the page ends at 2.5 with the
      // footer over the lower half (it rises from 2.0). It noses over as it folds and glides away between the trees, into the sun
      const plane = Math.max(Rl.plane, R ? (p > 2.0 ? 7 : p > 1.85 ? 3.5 : 0) : 7 * seg(p, 1.8, 2.12, ease.linear));
      const fly = R ? 0 : Math.max(Rl.fly, seg(p, 2.12, 2.46, ease.in));
      const fade = R ? Math.min(Rl.fade, 1 - seg(p, 2.2, 2.45)) : 1;
      Object.assign(ctx.rel, { plane, fly, fade });
      S.many('A.', { on: fly < 0.995 && fade > 0.01 ? 1 : 0, op: fade,
        x: 50 - 5 * Math.sin(Math.PI * fly) + 8.6 * fly * fly, y: kf(p, [[0, 108], [0.5, M ? 47 : 48, ease.out]]) + 9 * Math.sin(Math.PI * Math.min(1, 1.5 * fly)) - 7 * fly, size: (M ? 32 : 46) * (1 - fly) ** 2.4 + 0.8,
        rx: 74 * smooth(clamp((plane - 3) / 4)), ry: 180 + 90 * smooth(clamp((plane - 3) / 4)) + 16 * Math.sin(2 * Math.PI * fly) * (1 - fly), rz: 0,      // folded, it lies on its side: a quarter turn levels the wings
        plane, bend: (R ? 2 : 2 + 0.7 * Math.sin(ctx.time * 0.9)) * (1 - clamp(plane)), paint: 1, dot: 1, creaseDog: E.cues.dogEarSeen ? 1 : 0 });
      S.setEnum('A.paintFace', -1);
      S.set('P.fly', fly);
      ctx.flock.lift = clamp((p - 2) / 0.5);           // how far the footer has come up (the stage scrolls out from 2.0)
      flockClaim();
      const day = 0.58 * seg(p, 0.1, 1.6) + 0.42 * seg(p, 1.9, 2.45); Object.assign(ctx.wood, { on: true, fade: seg(p, 0, 0.35), dawn: day });   // the sun comes up with the scroll, all of it once the headline has gone
      S.light('predawn', 1 - day); S.light('dawn', day);
      S.setEnum('A.gen', 's14');
    },
    s15(S) { S.set('A.on', 0); Object.assign(ctx.wood, { on: true, fade: 1, dawn: 1 }); S.light('dawn', 1); S.setEnum('A.gen', 's15'); flockClaim(); },
  };

  /* ------------------------------------------------------------------ per-frame: claim → resolve */
  /* s10 (T16): the arena held camera-relative as in the paper lab's reference view (camera 3.1 m from (0, 0.6, 0),
     7 deg above): AV.t is the arena's origin in camera space at scale 1, AV.q its tilt toward the camera. The sheets'
     screen poses come from the easels (claim); apply scales the arena by the same factor screenPlace gives the sheets
     (DMAX / their depth), so each stands exactly on its easel */
  const AV = { t: new THREE.Vector3(0, -0.596, -3.173), tilt: 7, q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 7 * DEG) };
  const _eA = {}, _eB = {}, _ae = new THREE.Vector3();
  function easelPose(key, out) {
    const Es = arena.easels[key], t = Math.tan(camera.fov * DEG / 2);
    _ae.set(0, A4.h / 2, 0).applyQuaternion(Es.quaternion).add(Es.position).applyQuaternion(AV.q).add(AV.t);   // the sheet's centre, camera space
    const d = -_ae.z;
    out.x = 50 + 50 * (_ae.x / d) / (t * size.aspect); out.y = 50 - 50 * (_ae.y / d) / t; out.size = (A4.h / (2 * t * d)) * 100; out.d = d;
    out.ry = key === 'A' ? 6.9 : -6.9;                                 // turned toward centre (arena.js: 0.12 rad)
    return out;
  }

  /* s13/s13b (T37): the cleanup's shot at weight w; drip: the debris may start landing */
  function cleanClaim(S, w, drip) {
    if (!cleanup) return;                           // no cleanup (FEATURES.cleanup off, or not built yet): the stage camera
    S.many('shot.', { w, ...EVENING }); Object.assign(ctx.eve, { on: true, fade: w });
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
    ctx.heroLetters = false; ctx.bench.on = false; ctx.rimOn = 0; ctx.desk.on = false; ctx.port.on = false; ctx.lineup.on = false; ctx.gens.on = false; ctx.flock.on = false; ctx.clean.on = false; ctx.pip.on = false; ctx.gal.on = false; ctx.pr.on = false; ctx.revs.on = false; ctx.arena.on = false; ctx.print.on = false; ctx.torch.want = false;
    ctx.reduce = frame.reduce;
    ctx.time = E.time;
    ctx.loop = false;
    ctx.wall.want = 0; ctx.conf.on = false; ctx.relief.on = false; ctx.wood.on = false; ctx.hall.on = false; ctx.eve.on = false;
    state.reset();
    let total = 0;
    for (const s of secs) {
      if (s.w <= 0) continue;
      state.w = s.w; total += s.w;
      if (LOOPED.has(s.key) && !ctx.reduce) ctx.loop = true;
      const fn = C[s.key];
      if (fn) fn(state, s.p);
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
        PC.p.lerp(PA.p, smooth(s2)); PC.q.slerp(PA.q, smooth(s2));
        setPieceWorld(pc, PC.p, PC.q);
      }
    }
  }

  // outputs on the drying line: a flat sheet hangs LINE_H (vh%) tall (the captions' top in sections.css .output follows it);
  // k: a form that folds down small hangs larger, from the same clip
  const LINE_H = 46, LINE_D = A4.h / (LINE_H / 100 * 2 * Math.tan(15 * DEG));                              // and how far away that is (m)
  const OUT_FORMS = [
    {}, { boat: 2, swing: 10 }, { curl: { corner: 'br', t: 1, r: 0.02, deg: 60, size: 0.07 } }, { boat: 1, k: 1.6 },
    {}, { fan: 1 }, {}, { still: true },
  ];
  function applyOutputs() {
    const on = g('O.on') > 0.5;
    const spacing = outputSpacing(size.w), off = g('O.offset'), lineY = g('O.lineY'), drop = g('O.drop');
    Object.assign(ctx.out, { off, lineY, spacing, drop, on: on || g('F.on') > 0.5 });
    const line = props.line;
    line.group.visible = on || g('F.on') > 0.5;
    // the falling sheet F = output 1
    if (g('F.on') > 0.5) {
      F.object.visible = true;
      const k = smooth(clamp(g('O.catch')));
      const hx = 50 + (0 - off) * spacing;
      const fx = g('F.x'), fy = g('F.y'), fs = g('F.size');
      const grown = 1 + 0.08 * Math.max(0, 1 - Math.abs(off)) * k, hy = lineY + 1.4 + LINE_H * grown / 2;      // the one in the middle grows from its peg down
      const sc = stage.screenPlace(lerp(fx, hx, k), lerp(fy, hy, k), lerp(fs, LINE_H, k), A4.h, lerp(g('F.dz'), 0, k), _pos) * grown;
      const sway = ctx.reduce ? 0 : 3 * Math.sin(E.time * 1.3) * k;
      stage.screenQuat(lerp(g('F.rx'), 0, k), lerp(g('F.ry'), sway + E.hover.x * 6 * k * Math.max(0, 1 - Math.abs(off)), k), lerp(g('F.rz'), 0, k), _q);
      F.object.position.copy(_pos); F.object.quaternion.copy(_q); F.object.scale.setScalar(sc);
      push(F, { flutter: ctx.reduce ? 0 : lerp(0.008, 0.004, k), translucency: 0.3 });
    } else F.object.visible = false;
    for (let i = 1; i < 8; i++) {
      const s = O[i - 1], f = OUT_FORMS[i];
      if (!on) { s.object.visible = false; continue; }
      const x = 50 + (i - off) * spacing;
      const near = Math.max(0, 1 - Math.abs(i - off));
      const big = (f.k || 1) * (1 + 0.08 * near);                        // larger, not nearer: it hangs from the same line
      let y = lineY + 1.4 + LINE_H * big / 2, sz = LINE_H;
      const rz = f.rz || 0;
      if (i === 7 && drop > 0) { y = lerp(19.4 + LINE_H / 2, 60, smooth(drop)); sz = lerp(sz, 40, drop); }   // from where it hung, as the line leaves
      const vis = x > -40 && x < 140;
      s.object.visible = vis;
      if (!vis) continue;
      const sway = f.still || ctx.reduce ? 0 : 4 * Math.sin(E.time * 1.1 + i * 1.7);
      const sc = stage.screenPlace(x, y, sz, A4.h, 0, _pos) * big;
      stage.screenQuat(0, (f.swing ? (ctx.reduce ? 0 : f.swing * Math.sin(E.time * 0.8 + i)) : sway) + E.hover.x * 8 * near, rz + (f.still ? 0 : E.hover.y * 2 * near), _q);
      s.object.position.copy(_pos); s.object.quaternion.copy(_q); s.object.scale.setScalar(sc);
      push(s, { boat: f.boat || 0, fan: f.fan || 0, curl: f.curl || null, flutter: f.still || ctx.reduce ? 0 : 0.004 });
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
        const hidden = (i === 7 && drop > 0.02) || x < -20 || x > 120 || !on;
        c.visible = !hidden && line.cord.visible;
        if (!c.visible) continue;
        stage.screenPlace(x, lineY - 0.77, LINE_H, A4.h, 0.003, _pos);
        c.position.copy(_pos); c.quaternion.copy(camera.quaternion);
      }
    }
  }

  const bg = new THREE.Color(), _sc = {};
  const MID_CREASE = [{ n: [0, 1], d: 0, strength: 1 }];
  const DOG_CREASE = { n: [0.7071, 0.7071], d: 0.7071 * (A4.w / 2 + A4.h / 2 - 0.03), strength: 0.8 };
  /* s07 (T14): the ink follows the pointer (capillary pull, brief 11.1): the front's centre drifts toward the cursor, up
     to 40 % of its radius, and the front grows by the same amount, so the side away from the cursor never recedes. The
     radius at t = 1 matches the screen-space front's at the hand-over (bleed.js, uCov 0.4: 0.49 screen heights, which is
     34.5 mm at the macro's 420 vh%), so the blot does not jump at 3.4 vh. */
  const INK_R = 34.5, _iray = new THREE.Raycaster(), _indc = new THREE.Vector2(), _ipl = new THREE.Plane(), _ihit = new THREE.Vector3(), _inrm = new THREE.Vector3();
  function inkFollow(dt, front) {
    const I = ctx.ink;
    if (front <= 0.0005) { I.x = I.y = I.tx = I.ty = 0; I.t = 0; I.rmax = INK_R; return; }
    const R = INK_R * (0.04 + 0.96 * Math.sqrt(Math.min(1, front))) / 1000;          // m
    const P = E.pointer, o = A.object;
    if (P.on && !ctx.reduce) {                                                     // the cursor on the sheet (rest m)
      _indc.set((P.x / size.w) * 2 - 1, -(P.y / size.h) * 2 + 1);
      _iray.setFromCamera(_indc, camera);
      _ipl.setFromNormalAndCoplanarPoint(_inrm.set(0, 0, 1).applyQuaternion(o.quaternion), o.position);
      if (_iray.ray.intersectPlane(_ipl, _ihit)) { o.worldToLocal(_ihit); I.tx = _ihit.x; I.ty = _ihit.y; }
    }
    const m = 0.4 * R, lt = Math.hypot(I.tx, I.ty), kt = lt > m ? m / lt : 1;
    const k = 1 - Math.exp(-2.2 * Math.min(dt, 0.1));                              // ~0.5 s to follow
    const ex = I.tx * kt - I.x, ey = I.ty * kt - I.y;
    I.moving = Math.abs(ex) + Math.abs(ey) > 0.00002;                               // still on its way (keeps frames coming)
    I.x += ex * k; I.y += ey * k;
    const l = Math.hypot(I.x, I.y); if (l > m) { I.x *= m / l; I.y *= m / l; }     // scrolling back shrinks the room
    const Rw = (R + Math.min(l, m)) * 1000, st = (Rw / INK_R - 0.04) / 0.96;        // the grown radius (mm) -> t, then Rmax
    if (st <= 1) { I.t = st * st; I.rmax = INK_R; } else { I.t = 1; I.rmax = Rw; }
  }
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
      const front = g('ink.front');
      inkFollow(dt, front);
      const creases = [];
      if (g('A.creaseMid') > 0.5) creases.push(MID_CREASE[0]);
      if (g('A.creaseDog') > 0.5) creases.push(DOG_CREASE);
      push(A, {
        opacity: g('A.op'), bend: g('A.bend'), flutter: g('A.flutter'), peel: g('A.peel'), dogEar: g('A.dogEar'), halving: g('A.halving'),
        plane: g('A.plane'), crumple: g('A.crumple'), showThrough: g('A.show'), translucency: g('A.trans'), watermark: g('A.wm'),
        map: g('A.map'), inkDot: g('A.dot'), macro: g('A.macro'), paint: g('A.paint') > 0.5, paintFace: state.enum('A.paintFace'),
        curl: g('A.curl') > 0.001 ? { corner: state.enum('A.curlCorner'), t: g('A.curl'), r: 0.015, deg: 25, size: 0.06 } : null,
        bleed: front > 0.0005 ? { t: ctx.ink.t, at: [ctx.ink.x, ctx.ink.y], radiusMM: ctx.ink.rmax, amount: 1, grade: g('ink.grade') } : null,
        creases: creases.length ? creases : null, rest: g('A.rest'),
        cockle: 0.00045 * (0.3 + 0.7 * g('A.rest')),        // taped flat (s03): its waviness stays under the tape (0.18 mm)
      });
      applyTear();
    }

    /* the hero letters (s01): state -> letters.js; the cursor lean and the I's glint (T6) */
    if (hero) {
      hero.object.visible = ctx.heroLetters;
      if (ctx.heroLetters) {
        const lx = g('hero.lx'), lon = g('hero.lon'), glint = g('hero.glint');
        // H2-H4 (T3): letters.js poses every letter and the "4" from the intro clock (a pure function, so the input
        // fast-forward scrubs it); once it reports the rest frame, the scroll beats and the lean take over
        if (!ctx.heroDone) { const r = hero.intro(ctx.heroIntro); if (r.done) ctx.heroDone = true; }
        if (ctx.heroDone) for (let i = 0; i < 5; i++) {
          const o = ctx.heroL[i];
          const lean = HERO.leanDeg * DEG * lon * o.lean * clamp((lx - HERO.xn[i]) * 1.6, -1, 1);
          hero.set(i, { visible: o.visible, fold: o.fold, pose: o.pose, x: o.x, z: o.z, lift: o.lift, flutter: o.flutter, yaw: o.yaw + (i === 2 ? 0.5 * lean : lean),
            sheet: i === 2 ? { gain: 1 + 0.32 * glint } : undefined });
        }
        if (ctx.heroDone) hero.setFour(ctx.heroFour);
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

    if (eve) { eve.object.visible = ctx.eve.on && eve.ready && ctx.eve.fade > 0.003; eve.set({ fade: ctx.eve.fade, ground: bg }); }      // s13b

    /* s14: the wood fills the frame behind the sheet; the cursor parts its layers a little */
    if (wood) {
      const D = ctx.wood, P = E.pointer, k = 1 - Math.exp(-3 * Math.min(dt, 0.1));
      wood.object.visible = D.on && wood.ready; D.day = wood.object.visible && D.dawn > 0.8;   // day: the closing lines turn dark (ui.js)
      if (wood.object.visible) {
        D.px += ((P.on && !ctx.reduce ? P.nx : 0) - D.px) * k; D.py += ((P.on && !ctx.reduce ? P.ny : 0) - D.py) * k;
        wood.set({ aspect: size.aspect, tan: Math.tan(camera.fov * DEG / 2), dawn: D.dawn, time: ctx.reduce ? 0 : E.time, px: D.px, py: -0.6 * D.py, fade: D.fade, ground: bg });
      }
    }

    /* the ink drop */
    const drop = props.drop, pip = props.pipette, P = ctx.pip;
    if (drop.visible || P.on || g('ink.dropOn') > 0.5) stage.toScreen(A.object.position, _sc);   // the sheet's centre (px)
    const cxPct = (_sc.x / size.w) * 100, cyPct = (_sc.y / size.h) * 100, mmPct = g('A.size') / 297;   // % of the height per mm
    drop.visible = g('ink.dropOn') > 0.5;
    if (drop.visible) {
      // T14: it swells at the pipette's tip, then falls to the sheet's centre (where the front starts); no splash
      const k = g('ink.drop'), f = P.form, hang = P.y + (0.8 + 2.2 * f) * mmPct;
      stage.screenPlace(cxPct, lerp(hang, cyPct, k), g('A.size'), A4.h, 0.002, _pos);
      drop.position.copy(_pos);
      const sw = 0.35 + 0.65 * f;
      drop.scale.set(sw * (1 + 0.6 * smoothstep(0.9, 1, k)), k > 0.97 ? 0.35 : sw * 1.35, sw * (1 + 0.6 * smoothstep(0.9, 1, k)));
      drop.quaternion.copy(camera.quaternion);
    }
    if (pip) {
      pip.group.visible = P.on;
      if (P.on) {
        const kk = stage.screenPlace(cxPct, P.y, g('A.size'), A4.h, 0.004, _pos);
        pip.group.position.copy(_pos); pip.group.quaternion.copy(camera.quaternion); pip.group.rotateZ(-0.04);
        pip.group.scale.setScalar(kk); pip.setInk(P.ink);
      }
    }

    /* the Bleed (screen space) */
    const bl = props.bleed.material.uniforms;
    bl.uCov.value = g('ink.bleed'); bl.uAspect.value = size.aspect; bl.uFlat.value = ctx.reduce || ctx.bleedFlat ? 1 : 0;
    if (bl.uColor && bl.uDeep) {                     // T14: the hand-over starts in the sheet's lit ink, then deepens to the token
      const T = ctx.inkTok || (ctx.inkTok = { c: bl.uColor.value.clone(), d: bl.uDeep.value.clone() }), k = ctx.bleedTone;
      bl.uColor.value.set(lerp(0.196, T.c.x, k), lerp(0.18, T.c.y, k), lerp(0.412, T.c.z, k));
      bl.uDeep.value.set(lerp(0.18, T.d.x, k), lerp(0.18, T.d.y, k), lerp(0.322, T.d.z, k));
    }
    const I = ctx.ink, D = ctx.inkDom;
    D.on = aOn && g('ink.front') > 0.0005;
    if (D.on || (bl.uCenter && bl.uCov.value > 0.0005 && aOn)) {   // the front grows from where the drop landed, drifted toward the cursor
      stage.toScreen(A.object.localToWorld(_v.set(I.x, I.y, 0)), _sc);
      if (bl.uCenter) bl.uCenter.value.set(_sc.x / size.w, 1 - _sc.y / size.h);
      D.pxPerMm = (g('A.size') / 100) * size.h / 297; D.sx = _sc.x; D.sy = _sc.y;
      D.sr = I.rmax * (0.04 + 0.96 * Math.sqrt(I.t)) * D.pxPerMm;
    }
    D.cov = bl.uCov.value; D.aspect = size.aspect;
    if (bl.uCenter) { D.cx = bl.uCenter.value.x; D.cy = bl.uCenter.value.y; }
    if (bl.uSeed) D.seed = bl.uSeed.value;
    if (bl.uScale) D.scale = bl.uScale.value;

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
       two thirds of the width; the spot slides to the chosen model; the ream riffles under the cursor */
    if (portrait) {
      const P = ctx.port, o = portrait.object;
      o.visible = P.on;
      if (P.on) {
        const pk = stage.screenPlace(50, P.y, 100, PORTRAIT.span, 0, _pp);  // pk < 1: the distance was clamped, so it scales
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
        portrait.set({ sel: P.sel, light: 1, riffle: P.rk, time: P.t });
        P.busy = Math.abs(want - P.sel) > 0.002 || P.rk > 0.003 || target > 0;
        for (let i = 0; i < 3; i++) { stage.toScreen(portrait.foot(i, _pv), _psc); P.dom[i].x = _psc.x; P.dom[i].y = _psc.y; }
        stage.toScreen(portrait.crown(2, _pv), _psc); P.hint.x = _psc.x; P.hint.y = _psc.y;
        portrait.reamFront(_pf); _pv.copy(_pf[0]).add(_pf[1]).add(_pf[2]).add(_pf[3]).multiplyScalar(0.25);
        stage.toScreen(_pv, _psc); P.ream.x = _psc.x; P.ream.y = _psc.y;          // the ream's front face (tests, hints)
      } else { P.busy = false; portrait.spot.intensity = 0; if (portrait.fill) portrait.fill.intensity = 0; }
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
        let moving = false;
        gens.gens.forEach((g, i) => { const t = i === hov ? 1 : 0, v = G.lit[i] + (t - G.lit[i]) * k8; if (Math.abs(v - G.lit[i]) > 0.002) moving = true; G.lit[i] = v; g.setLit(v); });
        if (tilt !== G.tilt) { G.tilt = tilt; G.settle = 1.6; }
        G.settle = Math.max(0, G.settle - kd);
        gens.balance.tilt(ctx.reduce ? 0 : tilt); gens.update(dt);
        G.busy = moving || G.settle > 0;
        gens.gens.forEach((g, i) => { stage.toScreen(o.localToWorld(_gv.copy(g.label)), _gsc); G.dom[i].x = _gsc.x; G.dom[i].y = _gsc.y; });
        stage.toScreen(gens.balance.object.getWorldPosition(_gw), _gsc); G.bal.x = _gsc.x; G.bal.y = _gsc.y;
        for (const key of ['sheet', 'jar']) { gens.balance.pans[key].getWorldPosition(_gw); stage.toScreen(_gw, _gsc); G.pans[key].x = _gsc.x; G.pans[key].y = _gsc.y; }
        if (back) back.angle = 1.2;
        paper.lights.aim(o.localToWorld(_gv.set(0, 0.15, 0)));
      } else if (G.was && back) back.angle = 0.75;
      G.was = G.on;
    }
    /* s06 (T27): the printer, camera-relative so its print reads: the print head at (29.5 %, 66 %) of the screen, 0.97 m
       away (the case shows its cover, front and knob, clear of the sheet), tipped 10 deg toward the camera (the strip,
       leaning back 8 deg, faces it square) and turned 8 deg; Pr.rise (0..1) slides it in from below the frame. The feed
       follows the DOM entry crossing the viewport's centre (ui.js), so the line at the head is the entry the sheet's cues
       are playing, fed 3 cm past the head (the strip's tail) so it shows above the cover; the DOM label sits on the cover */
    if (printer) {
      const Pr = ctx.print, o = printer.object;
      o.visible = Pr.on && (Pr.rise ?? 0) < 0.999;
      if (o.visible) {
        o.quaternion.copy(camera.quaternion).multiply(_tq.setFromEuler(_te.set(10 * DEG, -8 * DEG, 0, 'YXZ')));
        camPointAt(29.5, 66 + 62 * (Pr.rise ?? 0), 0.97, _tv);
        o.position.copy(_tv).sub(_tw.copy(printer.head.position).applyQuaternion(o.quaternion)); o.updateMatrixWorld(true);
        const f = clamp(Pr.f, 0, Math.max(0, printN - 1));
        printer.feed((printer.lead + f * printer.spacing + 0.03) / printer.length);
        stage.toScreen(o.localToWorld(_tw.copy(printer.head.position).add(_tv.set(0, -0.012, 0.03))), _sc); Pr.head.x = _sc.x; Pr.head.y = _sc.y;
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
    /* s09 (T19) / s10 (T16): the rooms bring their own grounds: the ink gradient (s09; under the arena's own backdrop in
       s10), and the studio's sweep steps aside while a set is up (its floor would cut through them) */
    const ib = props.inkBack, gk = clamp(g('bg.grad'));
    if (ib) { ib.visible = gk > 0.002; ib.material.uniforms.uK.value = gk; ib.material.uniforms.uGround.value.copy(bg); ib.material.uniforms.uAspect.value = size.aspect; }
    const Rv = ctx.revs, Ar = ctx.arena;
    if (reviews) {
      const o = reviews.object;
      o.visible = Rv.on && Rv.enter > 0.01 && Rv.exit < 0.99;
      if (o.visible) {
        // the floor 0.36 m under the floating sheet's centre (the reference set), rising in and sinking out with the scroll
        stage.screenPlace(50, 50, 34, A4.h, 0, _rv);
        o.position.set(_rv.x, _rv.y - 0.36 - 0.5 * (1 - Rv.enter) - 0.5 * Rv.exit, _rv.z - 0.08); o.quaternion.identity(); o.updateMatrixWorld(true);
        let hov = -1;
        if (E.pointer.on) {
          _rn.set((E.pointer.x / size.w) * 2 - 1, -(E.pointer.y / size.h) * 2 + 1); _ray.setFromCamera(_rn, camera);
          hov = reviews.hit(_ray);
          if (Rv.moved && !ctx.reduce) {                                // the standees face the cursor on the floor
            const d = _ray.ray.direction, o0 = _ray.ray.origin;
            if (d.y < -1e-4) { _rl.copy(o0).addScaledVector(d, (o.position.y - o0.y) / d.y); o.worldToLocal(_rl); reviews.lookAt(_rl.x, 0, _rl.z); Rv.look = true; Rv.busy = Math.max(Rv.busy, 1.5); }
          }
        } else if (Rv.look) { reviews.lookAt(null); Rv.look = false; Rv.busy = Math.max(Rv.busy, 1.5); }
        if (hov !== Rv.hover) { Rv.hover = hov; Rv.busy = Math.max(Rv.busy, 1.5); }
        const show = hov >= 0 ? hov : Rv.cur;
        if (show !== Rv.focused) { Rv.focused = show; reviews.focus(show); Rv.busy = Math.max(Rv.busy, 2); }
        for (let t = Math.min(dt, 0.25); t > 1e-4; t -= 1 / 60) reviews.update(Math.min(t, 1 / 60));   // its springs need small steps
        Rv.busy = Math.max(0, Rv.busy - dt);
      } else Rv.hover = -1;
    }
    if (arena) {
      const o = arena.object;
      o.visible = Ar.on;
      if (Ar.on) {
        const k = Math.min(1, DMAX / Math.max(0.1, easelPose('A', _eA).d));
        o.position.copy(AV.t).multiplyScalar(k).applyMatrix4(camera.matrixWorld);
        o.quaternion.copy(camera.quaternion).multiply(AV.q); o.scale.setScalar(k); o.updateMatrixWorld(true);
        // the spots: both up for a fair fight; after a win the loser's dims
        const V = E.arena, kd = Math.min(dt, 0.1), won = V.voted && V.voted !== 'tie' && V.loser;
        Ar.kA += ((won && V.loser === 'A' ? 0.25 : 1) - Ar.kA) * (1 - Math.exp(-4 * kd));
        Ar.kB += ((won && V.loser === 'B' ? 0.25 : 1) - Ar.kB) * (1 - Math.exp(-4 * kd));
        arena.setSpot('A', Ar.kA); arena.setSpot('B', Ar.kB);
        if (crowd) {
          if ((V.votes || 0) !== Ar.votes) { Ar.votes = V.votes || 0; if (!ctx.reduce) crowd.applaud(); }
          const Pt = E.pointer;
          if (Pt.on && !ctx.reduce && (Pt.x !== Ar.qx || Pt.y !== Ar.qy)) {   // the heads follow the cursor on the stage (0.4 m up)
            _rn.set((Pt.x / size.w) * 2 - 1, -(Pt.y / size.h) * 2 + 1); _ray.setFromCamera(_rn, camera);
            _rl.copy(_ray.ray.origin); o.worldToLocal(_rl); _rd.copy(_ray.ray.origin).add(_ray.ray.direction); o.worldToLocal(_rd); _rd.sub(_rl);
            if (Math.abs(_rd.y) > 1e-5) { const t = (0.4 - _rl.y) / _rd.y; if (t > 0) { _rl.addScaledVector(_rd, t); crowd.lookAt(_rl.x, 0.4, _rl.z); } }
          }
          Ar.qx = Pt.x; Ar.qy = Pt.y;
          crowd.update(kd);
        }
        // the board's window and the labels' points, for the DOM (px)
        const bw = arena.boardWindow;
        stage.toScreen(o.localToWorld(_rl.copy(bw.center).add(_rd.set(-bw.width / 2, bw.height / 2, 0))), _sc); const x0 = _sc.x, y0 = _sc.y;
        stage.toScreen(o.localToWorld(_rl.copy(bw.center).add(_rd.set(bw.width / 2, -bw.height / 2, 0))), _sc);
        Ar.win.x = (x0 + _sc.x) / 2; Ar.win.y = (y0 + _sc.y) / 2; Ar.win.w = _sc.x - x0; Ar.win.h = _sc.y - y0;
        for (const [key, e] of [['A', _eA], ['B', easelPose('B', _eB)]]) { Ar.lab[key].x = (e.x / 100) * size.w; Ar.lab[key].y = ((e.y - e.size / 2) / 100) * size.h; }
      }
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
        const w = H.wash; hall.set({ aspect: size.aspect, tan: t, x: H.x * (1 - w), width: lerp(0.085, 0.62, w), spot: Math.max(H.k, 0.55 * w), px: E.pointer.on ? E.pointer.nx : 0, fade: H.fade, ground: bg });
      }
    }
    // a photograph or the wall fills the frame and has its own shadows: the studio's sweep and its contact shadows rest
    const set = [gallery, bench, desk, props.wall, wood, hall, eve].some((o) => o && o.object.visible);
    if (paper.contact) paper.contact.enabled = !set;
    if (paper.raw && paper.raw.backdrop) paper.raw.backdrop.visible = !(set || (reviews && reviews.object.visible) || (arena && arena.object.visible));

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

    /* s05 (T32): the ISO 216 wall, camera-relative at T31's place in the frame, behind the torn pieces; and the refusal's confetti, puffed out of the third line (between the quarters) */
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
      const Cf = ctx.conf;
      if (!Cf.fired && E.tear.refuse && !ctx.reduce && A.object.visible) {
        const ks = ['TL', 'TR', 'BL', 'BR'].map((k) => A.piece(k)).filter(Boolean);
        if (ks.length === 4) {
          Cf.fired = true;
          camera.updateMatrixWorld();
          const right = _fa.setFromMatrixColumn(camera.matrixWorld, 0).normalize(), up = _fb.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
          _fc.set(0, 0, 0);
          for (const pc of ks) { pc.object.updateMatrixWorld(true); _fc.add(pc.object.localToWorld(_fp.set(0, 0, 0))); }
          _fc.multiplyScalar(0.25);
          let half = 0.12;
          for (const pc of ks) half = Math.max(half, Math.abs(pc.object.localToWorld(_fp.set(0, 0, 0)).sub(_fc).dot(right)) + 0.06);
          confetti.burst(_fc, right, up, _v.setFromMatrixColumn(camera.matrixWorld, 2).normalize(), half);
        }
      }
      if (confetti.busy && !Cf.on) { confetti.busy = false; confetti.object.visible = false; }   // left mid-puff (a jump from the menu)
      if (confetti.busy) confetti.update(Math.min(dt, 1 / 20));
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
          const drop = (it) => { cleanup.drop(it.kind); C.n = Math.max(C.n, it.sheet + 1); C.busy = 3.5; };
          if (ctx.reduce) {
            let any = false;
            while (C.i < D.length) { drop(D[C.i++]); any = true; }
            if (!C.plane && E.release.done) { C.plane = true; cleanup.drop('plane'); any = true; }
            if (any) { for (let k = 0; k < 300; k++) cleanup.update(1 / 60); C.busy = 0; }
          } else {
            C.t -= kd;
            if (C.t <= 0 && C.i < D.length) { drop(D[C.i++]); C.t = CLEAN.drip; }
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
        // the key on the bin (blended in with the shot), its shadow window over the debris field
        paper.lights.aim(_v.copy(paper.lights.raw && paper.lights.raw.focus ? paper.lights.raw.focus : CLEAN.at).lerp(CLEAN.at, sw));
        if (paper.lights.raw) paper.lights.raw.shadowExtent = lerp(EXTENT0, CLEAN.extent, sw);
      }
    }
    /* s14 (T38): the flock. It leaves from beyond the left edge and crosses the far sky toward the upper right (where
       the plane went), at ~2.9 m: in front of the studio's sweep, above the footer's edge at the end of the page. The
       golden key follows its centre (damped), and the planes steer around the cursor, projected onto the plane through
       the flock's centre that faces the camera. Hidden once every plane has passed the far side */
    if (flock) {
      const Fk = ctx.flock, o = flock.object;
      if (Fk.on && !Fk.launched) {
        Fk.launched = true; Fk.flying = true;
        // the group sits on the path's centre, scaled; launch() and avoid() take its local coordinates
        const y = lerp(FLOCK.yA, FLOCK.yB, Fk.lift || 0), d = FLOCK.depth, k = FLOCK.scale;
        camPoint(50, y, d, _fc); o.position.copy(_fc); o.scale.setScalar(k);
        o.quaternion.copy(camera.quaternion).multiply(_fq.setFromAxisAngle(_fp.set(1, 0, 0), FLOCK.roll * DEG)); o.updateMatrixWorld(true);
        const local = (x, out) => o.worldToLocal(camPoint(x, y, d, out)).toArray();
        flock.launch(local(FLOCK.x0, _fa), local(FLOCK.x1, _fb));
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
    for (let i = 1; i < 8; i++) { const f = OUT_FORMS[i]; push(O[i - 1], { boat: f.boat || 0, fan: f.fan || 0, curl: f.curl || null }); }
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
  function setPrinter(pr, n) { printer = pr; printN = n; ctx.print.live = !!pr; }

  return { setRelief, setS05, claim, apply, prime, ctx, setCleanup, setReviews, setPrinter, setPrintout };
}
