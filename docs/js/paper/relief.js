// relief.js: the s06b crease relief (T30), the helper a scene drives. The hero sheet carries the dart plane's seven
// creases as real relief (folds.creaseRelief: each line, once drawn, pre-creases the flat sheet by 4-6 deg, valley or
// mountain, so the plane's fold pattern reads under a raking light), and pointing at a fold previews it: the sheet
// folds 30 deg along that crease and springs back (~0.6 s) when let go.
//
//   const relief = paper.createCreaseRelief(sheet);         // a paper.createSheet() sheet (the adapter's sheet.raw)
//   relief.set({ draw: [1, 1, 0.4, 0, 0, 0, 0] });         // per fold 0..1 (or one number for all), e.g. from the scroll
//   relief.set({ k: 0.2 });                                  // relax: 1 = 4-6 deg, 0.2 ~ 1 deg (brief: 1.1 -> 1.5 vh)
//   relief.preview(3, 1); ... relief.preview(3, 0);          // fold numbers 1..7, as fold-notation.svg's data-fold
//   relief.pick(raycaster)  -> { n, x, y } | null            // the fold under the pointer (n 0 = none), rest coords (m)
//   relief.hit(x, y)        -> n | 0                         // the same from rest coords
//   relief.update(dt);                                       // every frame: the springs; pushes sheet.set({ relief })
//   relief.lines                                             // [{ n, kind, toward, a, b, side, svg: [x1, y1, x2, y2] mm }]
//   relief.clear();                                          // flat again
//
// Wiring (s06b, choreo.js; T30). p = s06b's progress in vh (0 at its start), the sheet flat and face-on at (50, 50):
//   once, before s06b (world.js, with the other late builds):  relief = paper.raw.createCreaseRelief(A.raw)
//   every frame while s06b is on:
//     relief.set({ draw: [1, 2, 3, 4, 5, 6, 7].map((n) => clamp((p - 0.1 - (n - 1) * 0.14) / 0.14)),   // a line each 0.14 vh
//                  k: 1 - 0.8 * clamp((p - 1.1) / 0.4) });                                             // 1.1 -> 1.5 vh: relax to ~1 deg
//     relief.update(dt);   keep rendering while relief.moving
//     lights: the 's06b' preset (a raking key from the left, 70 deg from the normal, dimmed so the facets sit below the
//     tone curve's shoulder: they differ by 5-25 levels at k 1; brighter presets flatten the relief to white)
//   pointer: const h = relief.pick(raycaster), n = h ? h.n : 0; when n changes: relief.preview(old, 0); relief.preview(n, 1)
//   fold buttons 1-7: focus or Enter -> relief.preview(n, 1); blur, or 0.6 s after Enter -> relief.preview(n, 0)
//   reduced motion: draw all (1) and k 1 from the start; previews with { instant: true }
//   leaving s06b (to s07, or back up to s06): relief.clear()
//   relief.lines[i].svg = fold n's line in the notation SVG's mm (y down, the nose at 105, 0), to align the pencil lines.
// The relief is its own sheet state key (`relief`), so a scene that sets `folds` or `creases` every frame does not
// clear it; but it composes on a flat sheet: keep plane / halving / folds / curl off while it is on.
// Cost: up to 12 folds in the vertex shader (8 relief + up to 4 preview entries) and 7 crease lines per fragment;
// the CPU work (each hinge mapped through the folds before it) runs only while something moves.
import * as THREE from 'three';
import * as F from './folds.js';

const OMEGA = 9, ZETA = 0.82;          // the preview spring: settles in ~0.55 s with a hair of overshoot (paper is springy)
const _inv = new THREE.Matrix4(), _o = new THREE.Vector3(), _d = new THREE.Vector3();

export class CreaseRelief {
  constructor(sheet, { wing = 0.045, angles = F.RELIEF_DEG, previewDeg = 30, drawnOnly = true } = {}) {
    this.sheet = sheet; this.size = sheet.size || F.A4;
    this.lines = F.dartCreases({ size: this.size, wing });
    this.angles = angles.slice(); this.previewDeg = previewDeg; this.drawnOnly = drawnOnly;
    this.k = 1; this.draw = new Array(7).fill(0);
    this.p = new Array(7).fill(0); this.v = new Array(7).fill(0); this.goal = new Array(7).fill(0);
    this._dirty = true;
  }
  /** k: 0..1 relief amount (1 = 4-6 deg per crease); draw: 0..1, one number or seven (index = fold number - 1) */
  set({ k, draw } = {}) {
    if (k !== undefined && k !== this.k) { this.k = k; this._dirty = true; }
    if (draw !== undefined) {
      for (let i = 0; i < 7; i++) {
        const d = typeof draw === 'number' ? draw : (draw[i] ?? 0);
        if (d !== this.draw[i]) { this.draw[i] = d; this._dirty = true; }
      }
    }
    return this;
  }
  /** fold n (1..7) toward its preview (t 0..1, 1 = 30 deg); t 0 lets it spring back. instant: no spring (reduced motion) */
  preview(n, t = 1, { instant = false } = {}) {
    const i = n - 1; if (!(i >= 0 && i < 7)) return this;
    this.goal[i] = Math.min(1, Math.max(0, t));
    if (instant) { this.p[i] = this.goal[i]; this.v[i] = 0; this._dirty = true; }
    return this;
  }
  /** true while a preview is still moving */
  get moving() { return this.goal.some((g, i) => Math.abs(g - this.p[i]) > 1e-4 || Math.abs(this.v[i]) > 1e-4); }
  update(dt = 1 / 60) {
    dt = Math.min(Math.max(dt, 0), 0.1);
    for (let i = 0; i < 7; i++) {
      if (Math.abs(this.goal[i] - this.p[i]) < 1e-4 && Math.abs(this.v[i]) < 1e-4) {
        if (this.p[i] !== this.goal[i] || this.v[i] !== 0) { this.p[i] = this.goal[i]; this.v[i] = 0; this._dirty = true; }
        continue;
      }
      for (let h = dt; h > 1e-6; h -= 1 / 120) {      // semi-implicit Euler, 120 Hz substeps
        const s = Math.min(1 / 120, h), a = OMEGA * OMEGA * (this.goal[i] - this.p[i]) - 2 * ZETA * OMEGA * this.v[i];
        this.v[i] += a * s; this.p[i] += this.v[i] * s;
      }
      this._dirty = true;
    }
    if (this._dirty) this.apply();
    return this;
  }
  /** the sheet state this helper writes (null when nothing is drawn), for scenes that build the sheet's state themselves */
  state() {
    if (!this.draw.some((d) => d > 1e-4)) return null;
    return { k: this.k, draw: this.draw.slice(), preview: this.p.slice(), angles: this.angles, previewDeg: this.previewDeg };
  }
  apply() { this.sheet.set({ relief: this.state() }); this._dirty = false; return this; }
  clear() {
    this.draw.fill(0); this.p.fill(0); this.v.fill(0); this.goal.fill(0);
    this.sheet.set({ relief: null }); this._dirty = false; return this;
  }
  /** the fold (1..7) whose line passes within tol (m) of the rest point [x, y], or 0 (drawn lines only, by default) */
  hit(x, y, tol = 0.006) {
    let best = 0, bd = tol;
    for (const L of this.lines) {
      if (this.drawnOnly && this.draw[L.n - 1] < 0.5) continue;
      const dx = L.b[0] - L.a[0], dy = L.b[1] - L.a[1];
      const u = Math.min(1, Math.max(0, ((x - L.a[0]) * dx + (y - L.a[1]) * dy) / (dx * dx + dy * dy)));
      const d = Math.hypot(x - L.a[0] - u * dx, y - L.a[1] - u * dy);
      if (d < bd) { bd = d; best = L.n; }
    }
    return best;
  }
  /**
   * The pointer ray (a THREE.Raycaster set from the camera) on the sheet: { n, x, y } with n the fold under it (0 = none)
   * and x, y rest coords (m), or null off the sheet. It intersects the sheet's rest plane: the relief's few degrees move
   * the paper by millimetres, and a previewed fold turns about its own line, which stays put.
   */
  pick(raycaster, tol) {
    const mesh = this.sheet.pieces && this.sheet.pieces[0] ? this.sheet.pieces[0].mesh : this.sheet.object;
    mesh.updateWorldMatrix(true, false);
    _inv.copy(mesh.matrixWorld).invert();
    _o.copy(raycaster.ray.origin).applyMatrix4(_inv);
    _d.copy(raycaster.ray.direction).transformDirection(_inv);
    if (Math.abs(_d.z) < 1e-6) return null;
    const t = -_o.z / _d.z; if (t < 0) return null;
    const x = _o.x + _d.x * t, y = _o.y + _d.y * t;
    if (Math.abs(x) > this.size.w / 2 || Math.abs(y) > this.size.h / 2) return null;
    return { n: this.hit(x, y, tol), x, y };
  }
  dispose() { this.clear(); }
}
