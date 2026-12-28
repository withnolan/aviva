// splash.js: what one drop of ink throws up when it lands (s07, ink.js): a crown with its fingers, the beads that leave them, the jet
// that rises where the crown has been. All of it is a function of one number, the splash's own time (0 the touch, 1 everything is back
// on the paper), so the scroll runs it both ways and can stop it in the air. The shapes are made in the vertex shaders, in ink.js's
// millimetres (x right, y away, z up), seen through its camera and lit by its room.
//
//   const S = createSplash();  group.add(...S.meshes);
//   S.set(t, { vp, eye, turn, alpha, drop });      // every frame it shows: view-projection, eye (mm), how far the camera has walked round (rad)
//   S.shade(renderer);                             // its shadow on the paper, for S.shadow (a texture) in S.frame = [x, y, half]
import * as THREE from 'three';
import { clamp, seg, smooth, rng } from './util.js';

/** the beads that land and leave a spot (work/render/ink_front.py has the same list): direction (deg), distance (mm), radius (mm) */
export const DROPLETS = [[18, 13.5, 0.85], [52, 9.2, 0.55], [83, 17, 0.7], [118, 11, 0.9], [149, 20.5, 0.5], [176, 10.4, 0.6], [207, 15.2, 0.95], [238, 9.8, 0.5], [263, 13, 0.75], [291, 19, 0.6], [322, 11.6, 1], [347, 23.5, 0.45]];
export const LANDS = (dist) => 0.60 + 0.0155 * dist;                  // when a bead that far out is down
export const R0 = 2.7;                                                // the drop's radius (mm)
export const base = (t) => 2.4 + 7.8 * t ** 0.45;                      // the crown's foot (mm)
const G = 260, FRAME = [15, -8.5, 34];                                // gravity in the splash's time (mm); the shadow's square on the paper

/** ink's surface and the room round it, for ink.js and the meshes here */
export const INK = /* glsl */`
const vec3 KEY = vec3(-0.78, 0.44, 0.445), W = vec3(-0.215, 0.588, 0.780), WU = vec3(0.964, 0.266, 0.065), WV = vec3(-0.169, 0.766, -0.624);
const vec3 SOAK = vec3(4.6, 3.9, 1.35);                // what a full layer of ink takes out of red, green, blue

/** what a mirror over the paper sees: a dim room, its window (row 0: whole, in the drops; 1: tall soft lights, on the pool), a soft light on the right */
vec3 room(vec3 r, float row) {
  vec3 c = mix(vec3(0.030, 0.034, 0.052), vec3(0.085, 0.10, 0.15), smoothstep(0.0, 1.0, r.z));
  float k = dot(r, W);
  if (k > 0.0) {
    vec2 g = vec2(dot(r, WU), dot(r, WV)) / k, u = g / vec2(0.36, 0.30), e = smoothstep(1.0, 0.94, abs(u));
    vec2 b = abs(fract(u * vec2(2.0, 1.0) * 0.5 + 0.5) - 0.5) * vec2(2.0, 2.0);
    float whole = e.x * e.y * smoothstep(0.03, 0.06, b.x) * smoothstep(0.03, 0.06, b.y) * (11.0 + 4.0 * u.y);
    float x = (fract(g.x / 0.23 + 0.62) - 0.5) * 0.23, tall = exp(-x * x / 0.00017) * smoothstep(0.66, 0.36, abs(g.x - 0.12)) * smoothstep(0.34, 0.08, abs(g.y + 0.04));
    vec3 soft = vec3(0.16, 0.27, 1.05) * 2.2 * exp(-dot(g * g, vec2(4.0, 9.0)));                          // the wall they light: a wide, cool glow
    c += mix(vec3(1.0, 0.90, 0.77) * whole, soft + mix(vec3(0.62, 0.78, 1.35), vec3(1.0, 0.95, 0.88), tall) * tall * 30.0, row);
  }
  c += vec3(0.75, 0.85, 1.0) * 0.9 * smoothstep(0.86, 0.99, dot(r, normalize(vec3(0.85, 0.1, 0.5))));
  return c;
}
/** what lies on ink with a surface: the room above it, the paper below it */
vec3 mirror(vec3 r, float row) { return r.z > 0.0 ? room(r, row) : mix(room(vec3(r.xy, 0.0), row), vec3(0.44, 0.45, 0.49), smoothstep(0.0, 0.25, -r.z)); }
vec3 develop(vec3 c) { return pow(c / (1.0 + 0.12 * c), vec3(1.0 / 2.2)); }
`;

// every mesh ends here: P its place (mm), N its normal, D what light has to cross in it (mm): x a wall, y a solid's radius
const TAIL = (body) => /* glsl */`
uniform mat4 uVP; varying vec3 vP, vN; varying vec2 vD;
const vec3 KEY_ = vec3(-0.78, 0.44, 0.445);
${body}
void main() {
  vec3 P, N; vec2 D; shape(P, N, D); vP = P; vN = N; vD = D;
#ifdef SHADOW
  gl_Position = vec4((P.xy - KEY_.xy / KEY_.z * max(P.z, 0.0) - vec2(${FRAME[0].toFixed(1)}, ${FRAME[1].toFixed(1)})) / ${FRAME[2].toFixed(1)}, 0.0, 1.0);
#else
  gl_Position = uVP * vec4(P, 1.0);
#endif
}`;
const FRAG = /* glsl */`
precision highp float; varying vec3 vP, vN; varying vec2 vD; uniform vec3 uEye; uniform float uAlpha;
${INK}
void main() {
  if (vP.z < 0.0) discard;
  vec3 n = normalize(vN);
#ifdef SHADOW
  float k = max(abs(dot(n, KEY)), 0.2); gl_FragColor = vec4(vec3(0.5 * vD.x / k + vD.y * k) * 0.25, 1.0);        // half of what the light crosses: every wall is met twice
#else
  vec3 rd = normalize(vP - uEye); float nv = -dot(rd, n); if (nv < 0.0) { n = -n; nv = -nv; }
  vec3 T = exp(-SOAK * (vD.x / max(nv, 0.12) + vD.y * (0.25 + 1.6 * nv)));                                     // what comes through
  float f = 0.035 + 0.965 * pow(1.0 - nv, 5.0);
  vec3 c = vec3(0.007, 0.008, 0.043) * (1.0 - T.r) + vec3(0.46, 0.50, 0.62) * (T - T.r) * (1.0 - f) + mirror(reflect(rd, n), 0.0) * f;
  float a = (1.0 - T.r * (1.0 - f)) * mix(1.0, smoothstep(0.05, 1.3, vP.z), step(1.6, vD.y) * step(length(vP.xy), 5.0));      // the jet's foot is the puddle's own surface
  gl_FragColor = vec4(develop(c), a) * uAlpha;
#endif
}`;

const CROWN = /* glsl */`
uniform sampler2D tRim; uniform vec4 uC, uC2;            // foot, height, finger length, lean | wall, bead, turn, sway
vec3 at(float a, float k, float side, out float w) {
  vec4 f = texture2D(tRim, vec2(a / 6.2831853, 0.5));
  float H = uC.y * (1.0 + 0.30 * f.g) + uC.z * f.r, b = min(uC2.y * (0.60 + 0.70 * f.r + 0.25 * f.b), 0.42 * H + 0.001), top = H - b, h, q = clamp((k - 0.8) / 0.2, 0.0, 1.0) * 1.5708;
  if (k < 0.8) { h = top * k / 0.8; w = mix(uC2.x * (1.0 + 0.5 * f.b) + 0.75 * exp(-h / 0.9), b, smoothstep(max(top - 2.6 * b, 0.0), top + 0.001, h)) * (1.0 - 0.30 * f.r * smoothstep(5.5 * b, 2.5 * b, abs(top - 3.4 * b - h) + 2.5 * b)); }
  else { h = top + b * sin(q); w = b * cos(q); }
  float r = uC.x + uC.w * h + 0.016 * h * h, s = uC.w + 0.032 * h; vec2 n = normalize(vec2(1.0, -s)), c = vec2(r, h) + side * w * n;
  a += (f.a - 0.5) * 0.016 * uC2.w * max(h - uC.y, 0.0);                                                               // the fingers bend a little, each its own way
  return vec3(cos(a) * c.x, sin(a) * c.x, c.y);
}
void shape(out vec3 P, out vec3 N, out vec2 D) {
  float a = position.x + uC2.z + 1.5707963, k = position.y, s = position.z, w, w2; P = at(a, k, s, w);
  float k0 = max(k - 0.02, 0.0), k1 = min(k + 0.02, 1.0);
  N = normalize(cross(at(a + 0.006, k, s, w2) - at(a - 0.006, k, s, w2), at(a, k1, s, w2) - at(a, k0, s, w2)) * s); D = vec2(4.6 * w, 0.0);
}`;
const JET = /* glsl */`
uniform vec4 uJ;                                          // height, neck, head, sway
vec3 at(float a, float k) {
  float R = min(uJ.z, 0.46 * uJ.x), n = min(uJ.y, 0.8 * R), q0 = asin(n / R), top = uJ.x - R + R * cos(q0) * -1.0, h, r;         // the head is a ball on a neck
  if (k < 0.72) { h = top * pow(k / 0.72, 1.3); float u = h / max(top, 0.001); r = n * (1.0 + 0.55 * (1.0 - u) * (1.0 - u) + 0.20 * sin(h * 1.25 + 0.6) * u * (1.0 - u) * 3.0) + 2.3 * exp(-h / 0.8) * (1.0 - u); }
  else { float q = mix(q0, 3.14159, (k - 0.72) / 0.28); h = uJ.x - R - R * cos(q); r = R * sin(q); }
  vec2 off = uJ.w * h * h * vec2(0.005, 0.003); return vec3(cos(a) * r + off.x, sin(a) * r + off.y, h);
}
void shape(out vec3 P, out vec3 N, out vec2 D) {
  float a = position.x, k = position.y; P = at(a, k);
  N = normalize(cross(at(a + 0.01, k) - at(a - 0.01, k), at(a, min(k + 0.012, 1.0)) - at(a, max(k - 0.012, 0.0))) + vec3(0.0, 0.0, k > 0.985 ? 1.0 : 0.0)); D = vec2(0.0, 2.4 * uJ.y);
}`;
const BEADS = /* glsl */`
attribute vec4 aC, aD;                                    // place, radius | the way it flies, how long it is drawn along that way
void shape(out vec3 P, out vec3 N, out vec2 D) {
  vec3 d = aD.xyz; float s = aD.w, t = 1.0 / sqrt(max(s, 0.01)), l = dot(position, d);
  P = aC.xyz + aC.w * (position * t + d * l * (s - t)); N = normalize(position / t + d * l * (1.0 / s - 1.0 / t)); D = vec2(0.0, aC.w);
}`;

/** a grid of (x, y, side), as a mesh; both: the two sides of a wall */
function strip(nx, ny, x0, x1, both, order = (x) => x) {
  const pos = [], index = [], sides = both ? [1, -1] : [1];
  for (const s of sides) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pos.push(x0 + (x1 - x0) * i / nx, j / ny, s);
  const cols = Array.from({ length: nx }, (_, i) => i).sort((a, b) => order(a) - order(b));
  for (const i of cols) sides.forEach((s, k) => {
    const o = k * (nx + 1) * (ny + 1); for (let j = 0; j < ny; j++) { const a = o + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; index.push(...(s > 0 ? [a, b, d, a, d, c] : [a, d, b, a, c, d])); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); return g;
}
/** the crown at time t: foot, height, finger length, lean, wall, bead (mm) */
const crownAt = (t) => {
  const up = t > 0 && t < 0.74 ? Math.sin(Math.PI * (t / 0.74) ** 0.6) : 0;
  return { foot: base(t), high: 8.6 * up, finger: 7 * seg(t, 0.03, 0.36) * (1 - seg(t, 0.52, 0.74)), lean: 0.22 + 0.5 * t, wall: 0.075 * (1 - 0.4 * t), bead: 0.24 + 0.34 * seg(t, 0.02, 0.34) };
};

export function createSplash() {
  const R = rng(4), U = { uVP: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uAlpha: { value: 1 } };
  // the rim, once round: how much of a finger stands here, its height's unevenness, its thickness's, which way the finger bends
  const fingers = [...DROPLETS.map(([a], i) => ({ a: a * Math.PI / 180, f: 0.55 + 0.45 * R(), w: 0.046 + 0.016 * R(), bend: R(), bead: i }))];
  for (const a of [35, 68, 100, 134, 163, 192, 222, 250, 277, 306, 335, 2]) fingers.push({ a: (a + 6 * (R() - 0.5)) * Math.PI / 180, f: 0.14 + 0.38 * R(), w: 0.036 + 0.014 * R(), bend: R(), bead: -1 });
  const turn = (x) => Math.atan2(Math.sin(x), Math.cos(x)), M = 1024, rim = new Float32Array(M * 4), wave = Array.from({ length: 7 }, (_, k) => [k + 2, 6.283 * R(), 6.283 * R(), 1 / (1 + 0.5 * k)]);
  const rimAt = (a) => {
    let f = 0, bend = 0.5, g = 0, b = 0;
    for (const q of fingers) { const d = turn(a - q.a), e = Math.exp(-((d / q.w) ** 4)) * q.f, s = 0.24 * q.f * Math.exp(-((d / 0.13) ** 2)); f = Math.max(f, e * 0.8 + s); if (e > 0.02) bend = q.bend; }
    for (const [n, p1, p2, k] of wave) { g += k * Math.sin(n * a + p1); b += k * Math.sin((n + 3) * a + p2); }
    return [f, g / 2.6, b / 2.6, bend];
  };
  for (let i = 0; i < M; i++) rim.set(rimAt(i / M * 2 * Math.PI), i * 4);
  const tRim = new THREE.DataTexture(rim, M, 1, THREE.RGBAFormat, THREE.FloatType); tRim.wrapS = THREE.RepeatWrapping; tRim.minFilter = tRim.magFilter = THREE.LinearFilter; tRim.needsUpdate = true;
  Object.assign(U, { tRim: { value: tRim }, uC: { value: new THREE.Vector4() }, uC2: { value: new THREE.Vector4() }, uJ: { value: new THREE.Vector4() } });

  // the beads: the drop itself, one from every long finger (they leave the spots), a smaller one after it, the jet's, and the spray of the touch
  const tip = (q, t) => { const c = crownAt(t), [f, g] = rimAt(q.a), h = c.high * (1 + 0.3 * g) + c.finger * f, r = c.foot + c.lean * h + 0.016 * h * h; return [r, h - 0.4]; }, fly = [];
  const throwIt = (a, from, to, r, r0, z0, dist) => { const T = to - from, vz = (0.5 * G * T * T - z0) / T; fly.push({ a, from, to, r, r0, z0, vr: (dist - r0) / T, vz, ph: 6.283 * R() }); };
  for (const q of fingers) if (q.bead >= 0) {
    const [, dist, r] = DROPLETS[q.bead], from = 0.31 + 0.12 * R(), [r1, z1] = tip(q, from); throwIt(q.a, from, LANDS(dist), r, r1, z1, dist);
    const f2 = from - 0.07 - 0.05 * R(), [r2, z2] = tip(q, f2); throwIt(q.a + 0.05 * (R() - 0.5), f2, f2 + 0.46 + 0.1 * R(), r * (0.34 + 0.2 * R()), r2, z2, dist * (1.5 + 0.7 * R()));
  }
  for (let i = 0; i < 80; i++) { const from = 0.004 + 0.13 * R() ** 1.5, T = 0.16 + 0.34 * R(), r0 = base(from) + 0.3; throwIt(6.283 * R(), from, from + T, 0.10 + 0.24 * R() ** 2.2, r0, 0.5, r0 + T * (26 + 74 * R())); }
  throwIt(0.9, 0.64, 1.0, 1.02, 0.35, 12.4, 0.9);
  const n = fly.length + 1, ball = new THREE.IcosahedronGeometry(1, 3), g3 = new THREE.InstancedBufferGeometry(); g3.setAttribute('position', ball.attributes.position);
  const aC = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage), aD = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); g3.setAttribute('aC', aC); g3.setAttribute('aD', aD);

  const H = Math.PI / 2, solid = { transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.FrontSide };
  const make = (geometry, body, order) => { const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: U, vertexShader: TAIL(body), fragmentShader: FRAG, ...solid })); m.frustumCulled = false; m.renderOrder = order; return m; };
  // drawn from the far side to the near one: the crown's walls let what is behind them through
  const far = make(strip(300, 30, -H, H, true, (i) => Math.abs(i - 150)), CROWN, 41), beads = make(g3, BEADS, 42), jet = make(strip(40, 60, 0, 2 * Math.PI, false), JET, 42);
  const near = make(strip(300, 30, H, 3 * H, true, (i) => -Math.abs(i - 150)), CROWN, 43), meshes = [far, jet, beads, near];
  far.onBeforeRender = (renderer) => renderer.clearDepth();                       // a depth of its own: nothing of the page's scene is in this picture

  const rt = new THREE.WebGLRenderTarget(768, 768, { depthBuffer: false, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), dark = new THREE.Scene(), cam = new THREE.Camera();
  for (const m of meshes) { const s = new THREE.Mesh(m.geometry, new THREE.ShaderMaterial({ uniforms: U, defines: { SHADOW: '' }, vertexShader: m.material.vertexShader, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide, toneMapped: false })); s.frustumCulled = false; m.userData.dark = s; dark.add(s); }
  const col = new THREE.Color(), show = (m, on) => { m.visible = m.userData.dark.visible = on; };

  return {
    meshes, shadow: rt.texture, frame: FRAME, dark, cam,
    /** drop: [z, half its width, half its height] or null */
    set(t, { vp, eye, turn: walk, alpha, drop, sway = 1 }) {
      const c = crownAt(t); U.uVP.value.copy(vp); U.uEye.value.copy(eye); U.uAlpha.value = alpha;
      U.uC.value.set(c.foot, c.high, c.finger, c.lean); U.uC2.value.set(c.wall, c.bead, walk, sway);
      show(far, c.high > 0.25); show(near, c.high > 0.25);
      const j = t > 0.44 && t < 1 ? Math.sin(Math.PI * clamp((t - 0.44) / 0.56) ** 0.72) : 0; U.uJ.value.set(13.5 * j, 0.78, 1.05 - 0.4 * smooth(clamp((t - 0.62) / 0.05)), 1); show(jet, j > 0.03);
      let i = 0; const put = (x, y, z, r, dx = 0, dy = 0, dz = 1, s = 1) => { aC.setXYZW(i, x, y, z, r); aD.setXYZW(i++, dx, dy, dz, s); };
      if (drop) put(0, 0, drop[0], (drop[1] ** 2 * drop[2]) ** (1 / 3), 0, 0, 1, (drop[2] / drop[1]) ** (2 / 3));
      for (const b of fly) {
        const T = t - b.from; if (T < 0 || t > b.to) continue;
        const r = b.r0 + b.vr * T, z = b.z0 + b.vz * T - 0.5 * G * T * T, vz = b.vz - G * T, v = Math.hypot(b.vr, vz) || 1, ca = Math.cos(b.a), sa = Math.sin(b.a);
        const s = 1 + 0.9 * Math.exp(-T * 16) + 0.10 * Math.sin(T * 46 + b.ph) * Math.exp(-T * 4);               // drawn out as it lets go, then it trembles
        put(ca * r, sa * r, z, b.r * Math.min(1, T * 26 + 0.4), ca * b.vr / v, sa * b.vr / v, vz / v, s);
      }
      g3.instanceCount = i; aC.needsUpdate = aD.needsUpdate = true; show(beads, i > 0);
    },
    shade(renderer) {
      const was = renderer.getRenderTarget(), a = renderer.getClearAlpha(); renderer.getClearColor(col);
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(true, false, false); renderer.render(dark, cam);
      renderer.setRenderTarget(was); renderer.setClearColor(col, a);
    },
  };
}
