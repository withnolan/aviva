// confetti.js: s05's last refusal, "Below A6, it's confetti." The four quarters come apart where they are: each is thirty-two A11
// pieces, 1 : sqrt 2 like everything else on this page, and they let go of one another from the middle outward, lift a little and
// flutter down. Every scrap's path is a closed form of time, so scrolling back puts the quarters together again.
//
//   const c = new Confetti(sheet);          // the hero (paper/sheet.js): its material's uniforms, its size. scene.add(c.object)
//   c.hold(quarters);                       // TL, TR, BL, BR (the pieces' objects), while they are whole: where every scrap starts
//   c.update(dt, on);                       // on: they fall; off: back together, three times as fast. c.t > 0: the quarters are scraps
import * as THREE from 'three';
import { createPaperMaterial, createPaperDepthMaterial } from './paper/material.js';

const COLS = 4, ROWS = 8, N = 4 * COLS * ROWS;
const DRAG = 3, FALL = 0.36, LIFE = 4.6;                       // 1/s; a scrap's terminal speed, m/s; when the last one has left the frame, s
const U = [-0.5, 0, 0.5, -0.5, 0, 0.5], V = [0.5, 0.5, 0.5, -0.5, -0.5, -0.5];      // a scrap: two quads, so it can bow

export class Confetti {
  constructor(sheet) {
    const { w, h } = sheet.size, rest = [], index = [], S = [];
    let a = 11; const R = () => { a = (a * 16807) % 2147483647; return (a - 1) / 2147483646; };
    this.w = w / 2 / COLS; this.h = h / 2 / ROWS;
    for (let i = 0; i < N; i++) {
      const q = i >> 5, x = ((i % COLS) + 0.5) * this.w - w / 4, y = h / 4 - (((i & 31) >> 2) + 0.5) * this.h, n = i * 6;
      for (let k = 0; k < 6; k++) rest.push((q & 1 ? w : -w) / 4 + x + U[k] * this.w, (q & 2 ? -h : h) / 4 + y + V[k] * this.h);
      index.push(n, n + 3, n + 1, n + 1, n + 3, n + 4, n + 1, n + 4, n + 2, n + 2, n + 4, n + 5);
      S.push({ q, x, y, out: 0.05 + 0.3 * R(), up: 0.1 + 0.55 * R(), near: 0.1 + 0.5 * R(), late: 0.16 * R(), rock: 0.012 + 0.03 * R(), beat: 3 + 3 * R(), ph: 6.283 * R(),
        spin: (R() < 0.5 ? -1 : 1) * (2 + 5 * R()), ax: new THREE.Vector3(R() - 0.5, R() - 0.5, 0.4 * (R() - 0.5)).normalize(), bow: (R() - 0.5) * 0.5 });
    }
    const g = new THREE.BufferGeometry(); this.scraps = S; this.t = 0; this.busy = false;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 18), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * 18), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRest', new THREE.Float32BufferAttribute(rest, 2)); g.setIndex(index);
    const m = this.object = new THREE.Mesh(g, createPaperMaterial(sheet.uniforms, { variant: 'static' }));
    m.customDepthMaterial = createPaperDepthMaterial(sheet.uniforms, 'static');
    m.name = 'confetti'; m.visible = false; m.frustumCulled = false; m.castShadow = m.receiveShadow = true;
    this.from = [0, 1, 2, 3].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1) })); this.mid = new THREE.Vector3();
  }
  hold(quarters) {
    this.mid.set(0, 0, 0);
    quarters.forEach((o, i) => { const f = this.from[i]; o.updateWorldMatrix(true, false); o.matrixWorld.decompose(f.p, f.q, f.s); this.mid.addScaledVector(f.p, 0.25); });
  }
  update(dt, on) {
    const was = this.t, t = this.t = on ? Math.min(LIFE, was + dt) : Math.max(0, was - 3 * dt);
    this.busy = this.object.visible = on ? t < LIFE : was > 0;                             // the frame they are home: still the scraps, then the quarters
    if (!this.busy) return;
    const P = this.object.geometry.attributes.position, Q = this.object.geometry.attributes.normal;
    this.scraps.forEach((s, i) => {
      const f = this.from[s.q], k = f.s.x;
      _r.set(1, 0, 0).applyQuaternion(f.q); _u.set(0, 1, 0).applyQuaternion(f.q); _n.set(0, 0, 1).applyQuaternion(f.q);
      _p.copy(f.p).addScaledVector(_r, s.x * k).addScaledVector(_u, s.y * k);
      const dx = _p.dot(_r) - this.mid.dot(_r), dy = _p.dot(_u) - this.mid.dot(_u), d = Math.hypot(dx, dy) || 1;
      const T = Math.max(0, t - 2.2 * d - s.late), e = (1 - Math.exp(-DRAG * T)) / DRAG, set = 1 - Math.exp(-3 * T);
      _p.addScaledVector(_r, s.out * e * dx / d + s.rock * set * (Math.sin(s.beat * T + s.ph) - Math.sin(s.ph)));
      _p.addScaledVector(_u, s.up * e + s.out * e * dy / d - FALL * (T - e)).addScaledVector(_n, s.near * e);
      _q.setFromAxisAngle(s.ax, s.spin * (T - set / 3)).premultiply(f.q);
      for (let v = 0; v < 6; v++) {
        const b = s.bow * set, j = i * 6 + v;
        _v.set(U[v] * this.w, V[v] * this.h, b * U[v] * U[v] * this.w * 2).multiplyScalar(k).applyQuaternion(_q).add(_p); P.setXYZ(j, _v.x, _v.y, _v.z);
        _v.set(-4 * b * U[v], 0, 1).normalize().applyQuaternion(_q); Q.setXYZ(j, _v.x, _v.y, _v.z);
      }
    });
    P.needsUpdate = Q.needsUpdate = true;
  }
}
const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3(), _p = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion();
