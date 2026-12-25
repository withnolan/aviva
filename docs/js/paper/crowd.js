// crowd.js: the paper cranes perched on the ropes of s10's ring (docs/js/ring.js). One InstancedMesh; the breath, the applause and the
// heads that turn toward the cursor run in the vertex shader, and whoever the cursor brushes hops up, flaps and lands again.
//
//   const crowd = system.createCraneCrowd([{ at: [x, y, z], yaw, size, tone }]);  scene.add(crowd.object);
//   crowd.applaud();            // a ripple of wing flaps, from x = 0 outward, and most of them hop
//   crowd.lookAt(x, y, z);      // the point the heads turn toward (the object's space)
//   crowd.startle(i, v);        // crane i jumps at v m/s; those next to it follow, less
//   crowd.land();               // they come down onto their ropes from above, one after another
//   crowd.update(dt);           // every frame
//
// 24 triangles a crane, 1 draw call, no lights of its own: a warm wrap fill and a grazing rim in its fragment shader.
import * as THREE from 'three';

// the folded crane, ~1.3 units long, facing +z, resting on its belly point at the origin.
// aPart: 0 body, 1 left wing (+x), 2 right wing, 3 neck + head, 4 tail; a per-facet tone (vertex colour) so every fold reads
function craneGeometry() {
  const pos = [], parts = [], col = [];
  const T = (a, b, c, p, tone) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { parts.push(p); col.push(tone, tone, tone * 0.985); } };
  // a folded blade (neck, head, tail): a base edge a-b in the mirror plane, a tip, its two sides puffed out by w
  const blade = (a, b, tip, w, p, t) => {
    const my = (a[1] + b[1]) / 2, mz = (a[2] + b[2]) / 2, mp = [w, my, mz], mn = [-w, my, mz];
    T(a, mp, tip, p, t[0]); T(mp, b, tip, p, t[1]); T(b, mn, tip, p, t[2]); T(mn, a, tip, p, t[3]);
  };
  // the body: a puffed diamond, upper facets lit, the belly darker
  const Tp = [0, 0.25, -0.01], Fp = [0, 0.15, 0.17], Bp = [0, 0.15, -0.18], Sl = [0.095, 0.11, -0.005], Sr = [-0.095, 0.11, -0.005], Bt = [0, 0, -0.005];
  T(Fp, Tp, Sl, 0, 0.96); T(Tp, Bp, Sl, 0, 0.9); T(Tp, Fp, Sr, 0, 0.92); T(Bp, Tp, Sr, 0, 0.86);
  T(Fp, Sl, Bt, 0, 0.78); T(Sl, Bp, Bt, 0, 0.72); T(Sr, Fp, Bt, 0, 0.75); T(Bp, Sr, Bt, 0, 0.68);
  // the wings: rooted along the body's top ridge, raised ~44 deg, two facets either side of the crease to the tip
  const rF = [0, 0.172, 0.13], rB = [0, 0.168, -0.15];
  for (const sx of [1, -1]) {
    const W = [0.45 * sx, 0.63, -0.08], p = sx > 0 ? 1 : 2;
    T(rF, W, Tp, p, sx > 0 ? 1.0 : 0.93); T(Tp, W, rB, p, sx > 0 ? 0.87 : 0.81);
  }
  // the neck reaching out from the body's front, the head reverse-folded off its tip, hooked down ~55 deg
  const nT = [0, 0.66, 0.59];
  blade([0, 0.18, 0.09], [0, 0.1, 0.16], nT, 0.024, 3, [0.98, 0.84, 0.76, 0.9]);
  blade(nT, [0, 0.537, 0.495], [0, 0.43, 0.66], 0.018, 3, [0.96, 0.8, 0.74, 0.88]);
  // the tail reaching out from the body's back to a point
  blade([0, 0.09, -0.17], [0, 0.18, -0.09], [0, 0.6, -0.65], 0.024, 4, [0.8, 0.96, 0.88, 0.74]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(parts, 1));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

const VERT_PARS = /* glsl */`
attribute float aPart, aFlap; attribute vec4 aCrane;     // x: ripple delay (s), y: look amount, z: phase, w: lag 0..1
uniform float uTime; uniform float uClap; uniform vec3 uLook; uniform vec3 uLookLag;
mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c,0,-s, 0,1,0, s,0,c); }
mat3 rotZ(float a){ float c = cos(a), s = sin(a); return mat3(c,s,0, -s,c,0, 0,0,1); }
`;
const VERT_BODY = /* glsl */`
  // the applause: a burst of 4 flaps that reaches this crane after its delay, decaying
  float tc = uTime - uClap - aCrane.x;
  float clap = tc > 0.0 ? exp(-tc * 1.6) * (0.5 + 0.5 * sin(tc * 22.0 - 1.57)) : 0.0;
  float idle = 0.06 * sin(uTime * 1.3 + aCrane.z);
  clap += aFlap * (0.35 + 0.65 * sin(uTime * 34.0 + aCrane.z));
  mat3 R = mat3(1.0);
  if (aPart > 0.5 && aPart < 1.5) R = rotZ(-(idle + 0.9 * clap));                       // left wing about the ridge
  else if (aPart > 1.5 && aPart < 2.5) R = rotZ(idle + 0.9 * clap);                     // right wing
  else if (aPart > 2.5 && aPart < 3.5) {
    // the head turns toward the cursor: the target in this crane's frame, mixed with a lagging copy
    vec3 tgt = mix(uLook, uLookLag, aCrane.w);
    vec3 lp = (inverse(mat3(instanceMatrix)) * (tgt - instanceMatrix[3].xyz));
    float yaw = clamp(atan(lp.x, lp.z), -0.9, 0.9) * aCrane.y;
    vec3 base = vec3(0.0, 0.14, 0.125);
    transformed = rotY(yaw) * (transformed - base) + base;
  }
  transformed = R * (transformed - vec3(0.0, 0.2, 0.0)) + vec3(0.0, 0.2, 0.0);
`;
const FRAG_PARS = /* glsl */`uniform vec3 uFillDir; uniform vec3 uFill; uniform vec3 uRim;`;
const FRAG_LIGHT = /* glsl */`
  {  // the crowd's own light: a warm wrap fill from the stage and a grazing rim that keeps neighbours apart
    vec3 fd = normalize((viewMatrix * vec4(uFillDir, 0.0)).xyz);
    float wrap = clamp((dot(normal, fd) + 0.4) / 1.4, 0.0, 1.0);
    float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
    totalEmissiveRadiance += diffuseColor.rgb * (uFill * wrap + uRim * rim);
  }`;

const G = 3.4, SINK = 1.15;                               // m/s², m/s: paper comes down slower than a bird would

export class CraneCrowd {
  constructor(sys, perches, { seed = 7 } = {}) {
    const n = this.count = perches.length; let a = seed; const rnd = this._rnd = () => { a = (a * 16807) % 2147483647; return (a - 1) / 2147483646; };
    const geo = craneGeometry(), mat = new THREE.MeshPhysicalMaterial({ color: '#f8f7f3', vertexColors: true, roughness: 0.8, sheen: 0.5, sheenColor: new THREE.Color('#fff3e0'), side: THREE.DoubleSide, flatShading: true, envMapIntensity: 0.6 });
    const U = this.uniforms = {
      uTime: { value: 0 }, uClap: { value: -100 }, uLook: { value: new THREE.Vector3(0, 0.3, -1.2) }, uLookLag: { value: new THREE.Vector3(0, 0.3, -1.2) },
      uFillDir: { value: new THREE.Vector3(0, 0.8, 0.6).normalize() }, uFill: { value: new THREE.Color('#fff1de').multiplyScalar(0.4) }, uRim: { value: new THREE.Color('#ffd2a0').multiplyScalar(0.4) },
    };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BODY);   // flat shading: normals from the moved facets
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG_LIGHT);
    };
    mat.customProgramCacheKey = () => 'aviva-cranes-v3';
    const mesh = this.object = new THREE.InstancedMesh(geo, mat, n); mesh.name = 'crowd.cranes'; mesh.frustumCulled = false;
    const ac = new Float32Array(n * 4), tone = new THREE.Color();
    this.birds = perches.map((p, i) => {
      ac.set([Math.abs(p.at[0]) * 0.9 + rnd() * 0.12, 0.6 + rnd() * 0.4, rnd() * 6.28, rnd()], i * 4); mesh.setColorAt(i, tone.setScalar(p.tone ?? 1));
      return { at: new THREE.Vector3(...p.at), yaw: p.yaw, turn: 0, roll: (rnd() - 0.5) * 0.12, size: p.size, h: 0, v: 0, wait: -1, next: 0 };
    });
    geo.setAttribute('aCrane', new THREE.InstancedBufferAttribute(ac, 4));
    this.flap = new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aFlap', this.flap);
    this.birds.forEach((b, i) => this._place(b, i));
    this._look = new THREE.Vector3().copy(U.uLook.value); this._shuffle = 2;
  }
  _place(b, i) {
    const M = CraneCrowd.M ||= { m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(0, 0, 0, 'YXZ'), p: new THREE.Vector3(), s: new THREE.Vector3() };
    M.q.setFromEuler(M.e.set(-0.35 * Math.min(1, b.h / 0.1), b.yaw + b.turn, b.roll)); this.object.setMatrixAt(i, M.m.compose(M.p.copy(b.at).setY(b.at.y + b.h), M.q, M.s.setScalar(b.size))); this.object.instanceMatrix.needsUpdate = true;
  }
  /** a ripple of wing flaps from the middle outward (~1.3 s), and most of them hop */
  applaud() { this.uniforms.uClap.value = this.uniforms.uTime.value; for (const b of this.birds) if (this._rnd() < 0.7 && !b.h) { b.wait = Math.abs(b.at.x) * 0.9 + this._rnd() * 0.5; b.next = 0.35 + this._rnd() * 0.45; } return this; }
  /** where the heads turn (the object's space) */
  lookAt(x, y, z) { this._look.set(x, y, z); return this; }
  land() { this.birds.forEach((b) => { b.h = 0.75 + this._rnd() * 0.75; b.v = -this._rnd() * 0.4; b.wait = -1; }); this.flap.array.fill(1); }
  startle(i, v = 0.8) {
    const b = this.birds[i]; if (b.h > 0 || b.v) return;
    b.v = v; b.wait = -1; b.turn += (this._rnd() - 0.5) * 0.9 - b.turn * 0.6;
    if (v > 0.5) for (const o of this.birds) if (o !== b && !o.h && o.wait < 0 && o.at.distanceTo(b.at) < 0.19) { o.wait = 0.05 + this._rnd() * 0.12; o.next = v * 0.5; }
  }
  update(dt = 1 / 60) {
    const U = this.uniforms; U.uTime.value += dt;
    U.uLook.value.lerp(this._look, 1 - Math.exp(-dt * 6));           // eased
    U.uLookLag.value.lerp(U.uLook.value, 1 - Math.exp(-dt * 2));     // the slow ones
    if ((this._shuffle -= dt) < 0) { this._shuffle = 1.2 + this._rnd() * 2.6; this.startle(Math.floor(this._rnd() * this.count), 0.28); }      // now and then one shifts its feet
    this.birds.forEach((b, i) => {
      if (b.wait >= 0 && (b.wait -= dt) < 0) this.startle(i, b.next);
      if (b.v || b.h > 0) { b.v = Math.max(-SINK, b.v - G * dt); b.h += b.v * dt; if (b.h <= 0) { b.h = 0; b.v = 0; } this._place(b, i); }
      const f = this.flap.array, to = b.h > 0.004 ? 1 : 0; if (Math.abs(f[i] - to) > 0.002) { f[i] += (to - f[i]) * (1 - Math.exp(-dt * (to ? 26 : 7))); this.flap.needsUpdate = true; }
    });
    return this;
  }
  dispose() { this.object.geometry.dispose(); this.object.material.dispose(); this.object.removeFromParent(); }
}
