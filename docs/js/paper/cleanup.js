// cleanup.js: the s13b cleanup (brief 11.1 row s13b, T37): the visitor's debris (crumpled balls, torn quarters, the boat,
// the plane) falls into, or beside, a wire-mesh office bin on the studio floor, under a small custom rigid-body solver
// (sphere colliders, gravity, the floor, the bin's tapered wall inside and out, body contacts, damping, sleep), and the
// cursor nudges it with a push field. Every item is a real sheet of the paper system (baked crumple, tear pieces, the
// boat mesh, the folded plane), so it matches the rest of the site.
//
//   const cleanup = system.createCleanup();      // { object, drop(kind), push(x, y, z, r, s), update(dt), count, ready }
//   scene.add(cleanup.object);                   // origin: the floor; the bin at binAt
//   await cleanup.ready;                         // the baked crumple has loaded
//   cleanup.drop('crumple' | 'quarter' | 'boat' | 'plane', { into })   // into: true / false / undefined (60 % go in)
//   cleanup.drop('scraps');                      // a sheet that has become confetti (s05): 128 scraps, most into the bin
//   cleanup.push(x, y, z, r, strength);          // the pointer's push for this update (world space; r m; strength m/s)
//   cleanup.update(dt);  cleanup.count           // every frame; the number of items so far
//
// Cost: one paper sheet per item (a torn sheet serves four quarters; light meshes), the bin 3 draws; the solver is
// O(n^2) over a few dozen bodies with sleeping, well under 0.1 ms.
import * as THREE from 'three';
import { buildDart } from './flock.js';
import { buildEnvironment, makeEveningEnvironment } from './studio.js';
import { createPaperMaterial, createPaperDepthMaterial } from './material.js';

const KINDS = {
  crumple: { r: 0.0415, wall: 0.0415, rest: 0.040, roll: true },  // the ball's outer radius (the bake: 0.0419); wall: the item's reach for the bin's wall
  quarter: { r: 0.046, wall: 0.093, rest: 0.0015, flat: true },                                  // wall: half its diagonal, so no corner leaves the bin
  boat: { r: 0.058, wall: 0.075, rest: 0.0375 },
  plane: { r: 0.07, wall: 0.155, rest: 0.03, outside: true },   // 306 mm: longer than the bin is wide, so it lands beside it
};
const BOAT_C = new THREE.Vector3(0, 0.111, 0);   // the boat's body centre in its sheet's frame
let _dart = null, _dartMat = null;                // the plane: the flock's crisp 16-triangle dart (shared)
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

/** the basket's weave: two families of helices, one lying on the other, as real wires (a drawn mesh breaks up into dots at this size) */
function weave(bin, R, { n = 28, turn = 1.62, r = 0.00105, seg = 24, side = 5 } = {}) {
  const pos = [], nor = [], index = [], c = new THREE.Vector3(), t = new THREE.Vector3(), e = new THREE.Vector3(), b = new THREE.Vector3(), at = (a, y, o) => o.set(Math.cos(a) * R(y), y, Math.sin(a) * R(y));
  for (const f of [1, -1]) for (let i = 0; i < n; i++) {
    const o = pos.length / 3;
    for (let j = 0; j <= seg; j++) {
      const k = j / seg, a = (i / n) * 2 * Math.PI + f * turn * k; at(a, bin.H * k, c); at(a + f * turn * 0.01, bin.H * (k + 0.01), t).sub(c).normalize();
      e.set(Math.cos(a), 0, Math.sin(a)); c.addScaledVector(e, f * r * 0.9); b.crossVectors(t, e).normalize(); e.crossVectors(b, t);
      for (let s = 0; s < side; s++) { const w = (s / side) * 2 * Math.PI, x = Math.cos(w), z = Math.sin(w), nx = e.x * x + b.x * z, ny = e.y * x + b.y * z, nz = e.z * x + b.z * z; pos.push(c.x + nx * r, c.y + ny * r, c.z + nz * r); nor.push(nx, ny, nz); }
    }
    for (let j = 0; j < seg; j++) for (let s = 0; s < side; s++) { const p = o + j * side + s, q = o + j * side + (s + 1) % side; index.push(p, p + side, q, q, p + side, q + side); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(index); return g;
}
function labelTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 192; const x = c.getContext('2d');
  x.fillStyle = '#e8f06a'; x.fillRect(0, 0, 512, 192); x.strokeStyle = 'rgba(42,41,38,0.6)'; x.lineWidth = 5; x.strokeRect(18, 18, 476, 156);
  x.fillStyle = '#2a2926'; x.font = '600 78px "Hanken Grotesk", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('P A P E R', 256, 100);
  for (const u of [40, 472]) { x.fillStyle = 'rgba(42,41,38,0.35)'; x.beginPath(); x.arc(u + 1.5, 98, 8, 0, 7); x.fill(); x.fillStyle = '#d9ae6b'; x.beginPath(); x.arc(u, 96, 7, 0, 7); x.fill(); }      // two rivets
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** the torn sheet of s05, now 128 pieces of A11: they flutter down one after another, most of them onto a heap in the bin, some beside it.
 *  Every path is a closed form that ends exactly in its scrap's resting place; the ones on the floor slide away from the cursor */
class Scraps {
  constructor(uniforms, bin, R) {
    const n = 128, w = 0.02625, h = 0.01856, U = [-0.5, 0, 0.5, -0.5, 0, 0.5], V = [0.5, 0.5, 0.5, -0.5, -0.5, -0.5], rest = [], index = [], S = [], e = new THREE.Euler();
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 6; k++) rest.push(((i % 8) - 3.5 + U[k]) * w, ((i >> 3) - 7.5 + V[k]) * h);
      const o = i * 6; index.push(o, o + 3, o + 1, o + 1, o + 3, o + 4, o + 1, o + 4, o + 2, o + 2, o + 4, o + 5);
      const into = R() < 0.74, r = into ? (bin.R0 - 0.017) * Math.sqrt(R()) : bin.R1 + 0.045 + 0.26 * R() ** 1.7, a = into ? R() * 6.283 : Math.PI * (0.02 + 0.96 * R()), lie = into ? 0.55 : 0.10;
      const to = new THREE.Vector3(Math.cos(a) * r, into ? 0.009 + (0.012 + 0.034 * (i / n)) * (1 - 0.5 * (r / bin.R0) ** 2) : 0.0012 + i * 2e-5, Math.sin(a) * r);
      const T = (0.62 + 0.4 * R() - to.y) / 0.60 + 0.25;                                      // how long it falls: 0.6 m/s once it has caught the air
      S.push({ into, to, T, late: 0.012 * i + 0.35 * R(), sway: 0.014 + 0.026 * R(), beat: 3.4 + 2.6 * R(), ph: R() * 6.283, spin: (R() < 0.5 ? -1 : 1) * (1.4 + 3.2 * R()), roll: new THREE.Vector3(R() - 0.5, 0.2 * (R() - 0.5), R() - 0.5).normalize(),
        q: new THREE.Quaternion().setFromEuler(e.set(-Math.PI / 2 + lie * (R() - 0.5) * 2, R() * 6.283, lie * (R() - 0.5) * 2, 'YXZ')), bow: (0.25 + 0.5 * R()) * (R() < 0.5 ? -1 : 1), x: 0, z: 0, vx: 0, vz: 0 });
    }
    const g = new THREE.BufferGeometry(); this.S = S; this.bin = bin; this.w = w; this.h = h; this.U = U; this.V = V; this.t = 0; this.end = Math.max(...S.map((s) => s.late + s.T)); this.slide = false;
    for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 18), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRest', new THREE.Float32BufferAttribute(rest, 2)); g.setIndex(index);
    const m = this.object = new THREE.Mesh(g, createPaperMaterial(uniforms, { variant: 'static' })); m.customDepthMaterial = createPaperDepthMaterial(uniforms, 'static');
    m.name = 'debris.scraps'; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.position.copy(bin.c); this.update(0);
  }
  /** at: the cursor on the floor (the bin's frame) and how hard it pushes */
  push(x, z, r, k) {
    for (const s of this.S) if (!s.into && this.t > s.late + s.T) { const dx = s.to.x + s.x - x, dz = s.to.z + s.z - z, d = Math.hypot(dx, dz) || 1e-5; if (d < r) { const f = k * (1 - d / r) * (0.6 + 0.8 * ((s.ph * 7) % 1)); s.vx += dx / d * f; s.vz += dz / d * f; this.slide = true; } }
  }
  update(dt) {
    if (this.t > this.end && !this.slide && dt > 0) return;
    this.t += dt; const P = this.object.geometry.attributes.position, N = this.object.geometry.attributes.normal; let moving = 0;
    this.S.forEach((s, i) => {
      if (s.vx || s.vz) {
        s.x += s.vx * dt; s.z += s.vz * dt; const k = Math.exp(-5 * dt); s.vx *= k; s.vz *= k; if (Math.abs(s.vx) + Math.abs(s.vz) < 0.004) s.vx = s.vz = 0; else moving++;
        const x = s.to.x + s.x, z = s.to.z + s.z, d = Math.hypot(x, z), lim = this.bin.R0 + 0.022; if (d < lim) { s.x += x / d * (lim - d); s.z += z / d * (lim - d); }
      }
      const left = Math.max(0, s.T - Math.max(0, this.t - s.late)), air = Math.min(1, left / 0.35), wait = this.t < s.late;                 // seconds before it lies
      const y = s.to.y + 0.60 * Math.max(0, left - 0.10 * (1 - Math.exp(-left / 0.10))), sway = s.sway * Math.min(1, left * 2.2) * (s.into ? Math.min(1, 1.3 - 0.5 * left) : 1), away = 1 + (s.into ? -0.10 : 0.05) * Math.min(1, left);
      _p.set((s.to.x + s.x) * away + sway * Math.sin(s.beat * left + s.ph), y, (s.to.z + s.z) * away + sway * Math.cos(s.beat * 0.8 * left + s.ph));
      if (s.into) { const d = Math.hypot(_p.x, _p.z), B = this.bin, lim = B.R0 + (B.R1 - B.R0) * Math.min(1, y / B.H) - 0.0165; if (d > lim) { _p.x *= lim / d; _p.z *= lim / d; } }      // never through the wire
      _q.setFromAxisAngle(s.roll, s.spin * left * air).premultiply(_r.setFromAxisAngle(UP, s.vx * 3)).multiply(s.q); const b = s.bow * (0.35 + 0.65 * air), hide = wait && y > 0.5 ? 0 : 1;
      for (let v = 0; v < 6; v++) {
        const u = this.U[v]; _v.set(u * this.w, this.V[v] * this.h, b * (u * u - 0.12) * this.w * 1.6).multiplyScalar(hide).applyQuaternion(_q).add(_p); P.setXYZ(i * 6 + v, _v.x, _v.y, _v.z);
        _v.set(-3.2 * b * u, 0, 1).normalize().applyQuaternion(_q); N.setXYZ(i * 6 + v, _v.x, _v.y, _v.z);
      }
    });
    this.slide = moving > 0; P.needsUpdate = N.needsUpdate = true;
  }
}
const _p = new THREE.Vector3(), _r = new THREE.Quaternion();

export class Cleanup {
  constructor(sys, { binAt = [0.2, 0, -0.06], radius = 0.14, height = 0.29, seed = 13 } = {}) {
    this.sys = sys; this.object = new THREE.Group(); this.object.name = 'paper.cleanup';
    let a = seed; this._rnd = () => { a = (a * 16807) % 2147483647; return (a - 1) / 2147483646; };
    this.bin = { c: new THREE.Vector3(...binAt), R0: radius * 0.86, R1: radius, H: height };
    // the bin: a tapered basket of brass wire, rolled rims, a solid foot that holds the paper, and a yellow PAPER plate
    const B = this.bin, env = sys.renderer ? buildEnvironment(sys.renderer, null, makeEveningEnvironment()).texture : null;
    const metal = (color, roughness, side = THREE.FrontSide) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, side, envMap: env, envMapIntensity: 1 }), brass = metal('#e0ab62', 0.26), inner = metal('#7a5a34', 0.55, THREE.DoubleSide);
    const ring = (r, y, w) => new THREE.TorusGeometry(r, w, 10, 96).rotateX(Math.PI / 2).translate(0, y, 0), R = (y) => this._R(y);
    const parts = [[weave(B, R), brass], [ring(B.R1, B.H, 0.0042), brass], [ring(R(B.H - 0.016) + 0.0016, B.H - 0.016, 0.0017), brass], [ring(R(0.03) + 0.0016, 0.03, 0.0021), brass], [ring(B.R0, 0.004, 0.0046), brass],
      [new THREE.CylinderGeometry(R(0.03) + 0.0014, B.R0 + 0.0014, 0.027, 96, 1, true).translate(0, 0.0165, 0), metal('#dca75f', 0.32, THREE.DoubleSide)],
      [new THREE.CircleGeometry(B.R0, 64).rotateX(-Math.PI / 2).translate(0, 0.005, 0), inner],
      [new THREE.CylinderGeometry(B.R1 * 0.93 + 0.0050, B.R1 * 0.93 + 0.0050, 0.045, 24, 1, true, -0.38, 0.76).translate(0, B.H * 0.62, 0), new THREE.MeshStandardMaterial({ map: labelTexture(), roughness: 0.55, side: THREE.DoubleSide })]];
    for (const [g, mat] of parts) { const m = new THREE.Mesh(g, mat); m.position.add(B.c); m.castShadow = m.receiveShadow = true; this.object.add(m); }
    this.bodies = []; this.heaps = []; this._spare = []; this._push = null;
    this.ready = sys.loadCrumple ? sys.loadCrumple() : Promise.resolve();
  }
  get count() { return this.bodies.length; }
  _R(y) { const B = this.bin, t = THREE.MathUtils.clamp(y / B.H, 0, 1); return B.R0 + (B.R1 - B.R0) * t; }
  /** add one item, dropped from above into (or beside) the bin */
  drop(kind = 'crumple', { into } = {}) {
    if (kind === 'scraps') {
      const s = this._scrapSheet || (this._scrapSheet = this.sys.createSheet({ name: 'scraps', segments: [2, 2], contact: false })); s.object.visible = false;
      const h = new Scraps(s.uniforms, this.bin, this._rnd); this.heaps.push(h); this.object.add(h.object); return h;
    }
    const K = KINDS[kind]; if (!K) return null;
    const R = this._rnd, B = this.bin; if (into === undefined) into = R() < 0.6; if (K.outside) into = false;
    let vis;
    if (kind === 'quarter') {
      if (!this._spare.length) {
        const s = this.sys.createSheet({ name: 'debrisTorn', segments: [64, 91] }); s.set({ tear: { p1: 1, p2: [1, 1], gap: 0.0015 } });
        s.update(null); this.object.add(s.object); this._spare = [...s.pieces]; for (const p of this._spare) p.object.visible = false;
      }
      const piece = this._spare.pop(); piece.object.visible = true; vis = { piece };
    } else if (kind === 'plane') {
      _dart = _dart || buildDart(); _dartMat = _dartMat || new THREE.MeshStandardMaterial({ color: '#f4f2ed', vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, flatShading: true });
      const m = new THREE.Mesh(_dart, _dartMat); m.castShadow = m.receiveShadow = true; m.name = 'debris.plane'; this.object.add(m); vis = { mesh: m };
    } else {
      const s = this.sys.createSheet({ name: 'debris' + kind, segments: [64, 91] });
      s.set(kind === 'crumple' ? { crumple: 1 } : { boat: 1 }); this.object.add(s.object); vis = { sheet: s };
    }
    const ang = into ? R() * Math.PI * 2 : Math.PI * (0.08 + R() * 0.84), d = into ? R() * Math.max(0, B.R0 - K.wall) * 0.8 : B.R1 + K.wall + 0.02 + R() * 0.18;   // misses land on the front (+z) side, toward the viewer
    const yaw = R() * Math.PI * 2, b = {
      kind, K, vis, inside: into, ground: false, asleep: false, still: 0,
      p: new THREE.Vector3(B.c.x + Math.cos(ang) * d, B.H + 0.42 + R() * 0.25, B.c.z + Math.sin(ang) * d),      // from above the frame
      v: new THREE.Vector3((R() - 0.5) * 0.3, -0.2, (R() - 0.5) * 0.3), w: new THREE.Vector3((R() - 0.5) * 8, (R() - 0.5) * 8, (R() - 0.5) * 8),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6.28, R() * 6.28, R() * 6.28)),
      rest: kind === 'quarter' ? new THREE.Quaternion().setFromEuler(new THREE.Euler(R() < 0.5 ? -Math.PI / 2 : Math.PI / 2, yaw, 0, 'YXZ'))
        : kind === 'boat' ? new THREE.Quaternion().setFromAxisAngle(UP, yaw)
        : kind === 'plane' ? new THREE.Quaternion().setFromAxisAngle(UP, yaw).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.42))   // on its keel, one wing down
        : null,
    };
    this.bodies.push(b); this._write(b); return b;
  }
  /** the pointer's push for this update: bodies within r (m) of (x, y, z) are shoved away, strongest at the centre */
  push(x, y, z, r = 0.15, strength = 0.8) { this._push = { p: new THREE.Vector3(x, y, z), r, s: strength }; return this; }
  update(dt = 1 / 60) {
    dt = Math.min(dt, 0.1);
    if (this._push) for (const b of this.bodies) {
      _v.subVectors(b.p, this._push.p); _v.y = Math.max(0, _v.y) * 0.3; const d = _v.length();
      if (d < this._push.r && d > 1e-4) { b.v.addScaledVector(_v.normalize(), this._push.s * (1 - d / this._push.r)); b.v.y += 0.4 * this._push.s * (1 - d / this._push.r); b.asleep = false; b.still = 0; }
    }
    if (this._push) for (const q of this.heaps) q.push(this._push.p.x - this.bin.c.x, this._push.p.z - this.bin.c.z, this._push.r, this._push.s);
    for (const q of this.heaps) q.update(dt);
    this._push = null;
    const n = Math.ceil(dt / (1 / 240)), h = dt / n;
    for (let k = 0; k < n; k++) this._step(h);
    for (const b of this.bodies) this._write(b);
    return this;
  }
  /** the bin's wire and the floor: nothing goes through them. The rim is a ring the item bounces off; below it, the item stays on its side of the wall */
  _solid(b, h) {
    const B = this.bin, dx = b.p.x - B.c.x, dz = b.p.z - B.c.z, dist = Math.hypot(dx, dz) || 1e-6, yb = b.p.y - B.c.y, nx = dx / dist, nz = dz / dist;
    if (yb >= B.H) {
      b.inside = dist < B.R1;
      const er = dist - B.R1, ey = yb - B.H, e = Math.hypot(er, ey) || 1e-6, pen = b.K.r + 0.004 - e;
      if (pen > 0) {
        const ur = er / e, uy = ey / e, vn = (b.v.x * nx + b.v.z * nz) * ur + b.v.y * uy;
        b.p.x += nx * ur * pen; b.p.z += nz * ur * pen; b.p.y += uy * pen;
        if (vn < 0) { const j = -1.35 * vn; b.v.x += nx * ur * j; b.v.z += nz * ur * j; b.v.y += uy * j; }
      }
    } else {
      const lim = this._R(yb) + (b.inside ? -b.K.wall : b.K.wall);
      if (b.inside ? dist > lim : dist < lim) {
        const s = lim - dist, vr = b.v.x * nx + b.v.z * nz; b.p.x += nx * s; b.p.z += nz * s;
        if (b.inside ? vr > 0 : vr < 0) { b.v.x -= 1.3 * vr * nx; b.v.z -= 1.3 * vr * nz; }
      }
    }
    const fy = (b.inside ? B.c.y + 0.006 : 0) + b.K.rest;          // the floor, or the bin's base
    if (b.p.y < fy) { b.p.y = fy; if (b.v.y < 0) b.v.y *= -0.18; b.v.x *= 1 - 6 * h; b.v.z *= 1 - 6 * h; b.ground = true; }
  }
  _step(h) {
    const bs = this.bodies;
    for (const b of bs) {
      if (b.asleep) continue;
      b.v.y -= 9.81 * h; b.v.multiplyScalar(Math.exp(-0.35 * h)); b.p.addScaledVector(b.v, h); b.ground = false;
      this._solid(b, h);
    }
    // body contacts (sphere colliders)
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], c = bs[j]; if (a.asleep && c.asleep) continue;
      _v.subVectors(a.p, c.p); const d = _v.length(), m = (a.K.r + c.K.r) * 0.94;
      if (d >= m || d < 1e-6) continue;
      _v.divideScalar(d); const pen = m - d, wa = c.asleep ? 1 : a.asleep ? 0 : 0.5, wc = 1 - wa;
      a.p.addScaledVector(_v, pen * wa); c.p.addScaledVector(_v, -pen * wc);
      const rel = _w.subVectors(a.v, c.v).dot(_v);
      if (rel < 0) { const imp = -1.15 * rel; a.v.addScaledVector(_v, imp * wa); c.v.addScaledVector(_v, -imp * wc); if (Math.abs(rel) > 0.25) { a.asleep = c.asleep = false; } }
      if (_v.y > 0.5) a.ground = true; if (_v.y < -0.5) c.ground = true;
    }
    for (const b of bs) {
      if (b.asleep) continue;
      this._solid(b, h);                                   // the others may have pushed it into the wire or the floor
      // orientation: crumples roll on what they rest on; the others tumble in the air and settle into their rest pose
      if (b.K.roll) {
        if (b.ground) b.w.crossVectors(UP, b.v).divideScalar(b.K.r); else b.w.multiplyScalar(Math.exp(-0.5 * h));
      } else if (b.ground && b.rest) {
        b.q.slerp(b.rest, 1 - Math.exp(-h * 9)); b.w.multiplyScalar(Math.exp(-12 * h));
      }
      const wl = b.w.length(); if (wl > 1e-5) { _q.setFromAxisAngle(_w.copy(b.w).divideScalar(wl), wl * h); b.q.premultiply(_q); }
      // sleep once it has been still on something for a moment
      if (b.ground && b.v.lengthSq() < 0.0009) { b.still += h; if (b.still > 0.6) { b.asleep = true; b.v.set(0, 0, 0); b.w.set(0, 0, 0); if (b.rest) b.q.copy(b.rest); } } else b.still = 0;
    }
  }
  _write(b) {
    if (b.vis.piece) { const P = b.vis.piece; P.object.quaternion.copy(b.q); P.object.position.copy(b.p); return; }   // a piece's object sits at its own centre
    const o = b.vis.mesh || b.vis.sheet.object; o.quaternion.copy(b.q);
    const off = b.kind === 'boat' ? BOAT_C : null;
    if (off) o.position.copy(b.p).sub(_v.copy(off).applyQuaternion(b.q)); else o.position.copy(b.p);
  }
  dispose() {
    for (const b of this.bodies) if (b.vis.sheet) b.vis.sheet.dispose();
    if (this._scrapSheet) this._scrapSheet.dispose();
    this.object.traverse((o) => { if (o.isMesh && o.parent === this.object && !o.name.startsWith('paper.') && o.name !== 'debris.plane') { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); if (o.material.alphaMap) o.material.alphaMap.dispose(); o.material.dispose(); } });
    this.object.removeFromParent();
  }
}
