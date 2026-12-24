// confetti.js (T32): the s05 refusal's puff. "Below A6, it's confetti." Paper scraps, every one still a 1 : sqrt 2
// rectangle (A9, A10 and one size smaller), puffed out of the refused third tear line and fluttering down. One
// InstancedMesh (one draw call), lit by the scene's own constant light set (decision #49: no light here, nothing
// switched on or off; world.js compiles it at build), simulated on the CPU and hidden once the last scrap has fallen
// out of the frame.
//
//   const c = new Confetti({ count });           // c.object: add it to the scene (hidden until a burst), precompile it
//   c.burst(centre, right, up, toward, half);     // world: the line's centre, the camera's axes; half: the line's half-length (m)
//   c.update(dt);                                 // every frame while c.busy
import * as THREE from 'three';

// short side (m) and share: "A11", A10, A9 (the long side is the short one x sqrt 2)
const SIZES = [[0.018, 0.6], [0.026, 0.32], [0.037, 0.08]];
// effective gravity and drag (a scrap's terminal speed G / K ~ 0.34 m/s: paper, not grit), the swing, the longest life
const G = 1.1, K = 3.2, SWING = 1.0, LIFE = 4.5, DROP = 0.6;

export class Confetti {
  constructor({ count = 120, seed = 11 } = {}) {
    let a = seed; this.rand = () => { a = (a * 16807) % 2147483647; return (a - 1) / 2147483646; };
    const R = this.rand;
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#808080', side: THREE.DoubleSide }), count);
    m.name = 'confetti'; m.visible = false; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color();                                   // paper white, a little uneven (before the precompile)
    for (let i = 0; i < count; i++) { const g = 0.93 + 0.07 * R(); m.setColorAt(i, c.setRGB(g, g, g * 0.995)); }
    this.object = m; this.n = count; this.busy = false; this.t = 0; this.bottom = -9;
    this.p = new Float32Array(count * 3); this.v = new Float32Array(count * 3); this.sz = new Float32Array(count * 2);
    this.sp = new Float32Array(count); this.ph = new Float32Array(count);
    this.q = Array.from({ length: count }, () => new THREE.Quaternion());
    this.ax = Array.from({ length: count }, () => new THREE.Vector3());
    this.right = new THREE.Vector3(1, 0, 0);
    this._m = new THREE.Matrix4(); this._s = new THREE.Vector3(); this._v = new THREE.Vector3(); this._dq = new THREE.Quaternion(); this._e = new THREE.Euler();
  }
  /** puff every scrap out of the line through `centre` along `right` (+-half), up and a little toward the camera */
  burst(centre, right, up, toward, half = 0.18) {
    const R = this.rand, p = this.p, v = this.v;
    this.right.copy(right); this.t = 0; this.busy = true; this.object.visible = true; this.bottom = centre.y - DROP;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3, s = (R() * 2 - 1) * half * 0.85;
      const P = this._v.copy(centre).addScaledVector(right, s).addScaledVector(up, (R() - 0.5) * 0.03).addScaledVector(toward, 0.015 + R() * 0.04);
      p[j] = P.x; p[j + 1] = P.y; p[j + 2] = P.z;
      // mostly up, spreading away from the line's centre, a little toward the camera
      const V = this._v.copy(up).multiplyScalar(0.25 + R() * 0.65).addScaledVector(right, (s / half) * (0.06 + R() * 0.16) + (R() - 0.5) * 0.12).addScaledVector(toward, R() * 0.12);
      v[j] = V.x; v[j + 1] = V.y; v[j + 2] = V.z;
      let r = R(), k = 0; while (k < SIZES.length - 1 && r > SIZES[k][1]) { r -= SIZES[k][1]; k++; }
      const w = SIZES[k][0] * (0.85 + 0.3 * R()); this.sz[i * 2] = w; this.sz[i * 2 + 1] = w * Math.SQRT2;
      this.q[i].setFromEuler(this._e.set(R() * 6.283, R() * 6.283, R() * 6.283));
      this.ax[i].set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(); this.sp[i] = 2.5 + R() * 6; this.ph[i] = R() * 6.283;
    }
    return this.update(0);
  }
  update(dt) {
    if (!this.busy) return this;
    this.t += dt;
    const m = this.object, p = this.p, v = this.v, e = Math.exp(-K * dt), rt = this.right;
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      if (p[j + 1] < this.bottom) { m.setMatrixAt(i, this._m.makeScale(0, 0, 0)); continue; }
      alive++;
      // gravity and air drag, and a side swing as the scrap rocks (its own rhythm)
      const sw = Math.sin(this.t * (3 + this.sp[i] * 0.35) + this.ph[i]) * SWING * dt;
      v[j] = (v[j] + rt.x * sw) * e; v[j + 1] = (v[j + 1] - G * dt + rt.y * sw) * e; v[j + 2] = (v[j + 2] + rt.z * sw) * e;
      p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
      this.q[i].multiply(this._dq.setFromAxisAngle(this.ax[i], this.sp[i] * dt));
      m.setMatrixAt(i, this._m.compose(this._v.set(p[j], p[j + 1], p[j + 2]), this.q[i], this._s.set(this.sz[i * 2], this.sz[i * 2 + 1], 1)));
    }
    m.instanceMatrix.needsUpdate = true;
    if (!alive || this.t > LIFE) { this.busy = false; m.visible = false; }
    return this;
  }
}
