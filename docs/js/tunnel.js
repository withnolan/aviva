// tunnel.js: s06b, the test of v6.0 ("planned: flight"): the inside of an old wooden wind tunnel, a photograph (work/render/tunnel.py has the same
// numbers). Live in it: the fan turns, the morning comes through its blades, and there is smoke. Every thread of smoke is a string of puffs that the
// air carries along, and the air has to get round the sheet. The cursor holds one of them; with nobody there it wanders about by itself.
//
//   const tun = createTunnel(); scene.add(tun.object); await tun.load(renderer);
//   tun.set({ aspect, px, zoom, sheet: [w, h], depth, fade, ground, high, smoke });      // sheet: half its size, in half windows; depth: how far it is from the camera (m); smoke 0..1
//   tun.step(dt, at, { lift, calm });                                       // at: the cursor in the window (-1..1, y up) or null; lift 0..1: a fold in the wind
import * as THREE from 'three';
import { picture } from './photo.js';
import { clamp, smoothstep } from './util.js';

const FRAME = { x: 1.10, y: 0.55 }, FAN = 0.33, H = 0.5;                       // tunnel.py: its frame and the fan's square, as tangents; the window's half height
const Z0 = 1.15, ZS = 2.2, WIND = 1.5;                                         // metres downstream: where the smoke comes in, the sheet; metres a second
const N = 68, STEP = 1 / 17;                                                   // puffs in a thread; one every 1/17 s
const COMB = [-0.66, -0.495, -0.33, -0.165, 0, 0.165, 0.33, 0.495, 0.66];
// the cursor's; the others come from two combs just outside the window (clear of the words on the left), and from above and below
const NOZZLES = [[0, 0], ...COMB.filter((y) => Math.abs(y) > 0.3).map((y) => [-1.28, y]), ...COMB.map((y) => [1.28, y]), [-0.62, 0.68], [0.62, 0.68], [-0.60, -0.68], [0.60, -0.68]];

const ROOM = /* glsl */`
uniform sampler2D tRoom, tFan; uniform vec4 uWin; uniform vec3 uGroundS; uniform vec2 uFan, uSheet; uniform float uFade; varying vec2 n;      // uWin: half the window as tangents, zoom, drift; uFan: its angle, how far it turns in a frame
float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z) - 0.5; }
float wire(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
void main() {
  vec2 t = n * uWin.xy / uWin.z + vec2(uWin.w, 0.0); float r = length(t), px = fwidth(n.y);
  vec3 c = texture2D(tRoom, t / vec2(${(2 * FRAME.x).toFixed(2)}, ${(2 * FRAME.y).toFixed(2)}) + 0.5).rgb;
  // the morning between the blades: where it is now, on the boards near the fan and in the dusty air towards us
  float f = abs(fract((atan(t.y, t.x) - uFan.x) * 0.9549297 + 0.5) - 0.5), far = clamp((r - 0.306) / 0.95, 0.0, 1.0), w = mix(0.05, 0.16, far), open = smoothstep(0.17 - w, 0.17 + w, f), out_ = smoothstep(0.300, 0.330, r);
  c *= mix(1.0, mix(0.74, 1.20, open), out_ * exp(-far * 2.6)); c += vec3(0.60, 0.79, 0.86) * 0.38 * open * out_ * exp(-far * 3.6) * (1.0 - 0.6 * c);
  if (r < ${FAN.toFixed(2)}) {
    vec4 s = vec4(0.0);
    for (int i = 0; i < 4; i++) { float a = uFan.x + uFan.y * (float(i) - 1.5) / 4.0, k = cos(a), l = sin(a); vec4 q = texture2D(tFan, mat2(k, -l, l, k) * t / ${(2 * FAN).toFixed(2)} + 0.5); s += vec4(q.rgb * q.a, q.a); }
    c = mix(c, s.rgb / max(s.a, 1e-3), s.a * 0.25);
  }
  // four wires hold the sheet, each by a brass eye
  vec2 p = vec2(abs(n.x) * uWin.x / uWin.y, n.y), q = vec2(uSheet.x, uSheet.y * sign(p.y)); float d = wire(p, q, vec2(1.62, 1.16 * sign(p.y))) / px, e = length(p - q) / px;
  c = mix(c, mix(vec3(0.07, 0.08, 0.09), vec3(0.64, 0.56, 0.46), smoothstep(0.62, 0.80, length(p))), smoothstep(1.7, 0.6, d)); c = mix(c, vec3(0.80, 0.60, 0.32) * (0.65 + 0.35 * smoothstep(3.0, 6.0, e)), smoothstep(7.5, 6.0, e));
  gl_FragColor = vec4(mix(uGroundS, c, uFade) + grain(gl_FragCoord.xy) / 170.0, 1.0);
}`;

const SMOKE = /* glsl */`
uniform float uSmoke, uT; varying vec4 k; varying float vS;                       // when it was let out, across, how much, its light
void main() {
  // a crisp thread while the air is calm; later it comes apart into a few soft ones
  float s = 0.0, age = uT - k.x, old = smoothstep(0.7, 2.6, age);
  for (int i = 0; i < 3; i++) { float f = float(i), o = sin(k.x * (2.1 + 0.9 * f) + f * 2.1 + k.w) * 0.56 * old, w = mix(0.24, 0.46 - 0.05 * f, old), e = (k.y - o) / w; s += exp(-e * e) * mix(0.45, 0.42 - 0.08 * f, old); }
  s = (s + 0.16 * exp(-k.y * k.y * 3.5)) * (1.0 - k.y * k.y * k.y * k.y);
  gl_FragColor = vec4(vec3(0.90, 0.955, 0.96) * vS, min(1.0, s) * k.z * uSmoke);
}`;

// the cursor's thread is made of soft puffs: it is often seen end on, where a ribbon would show its edges
const PUFF = /* glsl */`
uniform float uSmoke; varying vec3 k;                                            // how much, its light, a number of its own
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = p - i; f *= f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard;
  float n = 0.65 * vn(p * 2.3 + k.z * 7.0) + 0.35 * vn(p * 5.1 - k.z * 3.0);
  gl_FragColor = vec4(vec3(0.90, 0.955, 0.96) * k.y, (exp(-r * 3.2) - 0.0408) * mix(1.0, 1.9 * n, smoothstep(0.0, 0.5, r + 0.3)) * k.x * uSmoke);
}`;

const V = new Float64Array(3);
/** the wind at a point: w, h: the sheet's half size there (m); rough: how unsettled it is */
function air(x, y, z, t, w, h, rough) {
  let vx = 0, vy = 0, vz = WIND;
  const X = x / w, Y = y / h, Q = (z - ZS) / 0.24, X3 = X * X * X, Y3 = Y * Y * Y, r4 = Math.sqrt(Math.sqrt(X3 * X + Y3 * Y)), R = Math.hypot(r4, Q);
  if (R < 2.2) {                                                               // round a flat body in its way: what would go into it slides along it instead
    const c = 1 / (R * r4 * r4 + 1e-3); let nx = X3 * c / w, ny = Y3 * c / h, nz = Q / R / 0.24; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const s = 1 - smoothstep(1, 2.2, R), into = vz * nz;
    if (into < 0) { vx -= into * s * nx; vy -= into * s * ny; vz -= into * s * nz; const o = 0.6 * WIND * s * s * -nz / (r4 + 0.12); vx += o * X; vy += o * Y; } else vz *= 1 - 0.5 * s;
    if (R < 1) { const o = 5 * (1 - R); vx += nx * o; vy += ny * o; vz += nz * o; }
  }
  const wake = z > ZS ? smoothstep(0, 1.2, Q) * Math.exp((ZS - z) / 2.6) * (1 - smoothstep(1.05, 1.9, r4)) : 0, a = 0.05 + 0.5 * wake + rough;
  vx += a * (Math.sin(y * 5.1 + z * 3.3 - t * 2.1) + 0.6 * Math.sin(y * 11.3 - z * 7.9 + t * 3.7)) - 0.35 * wake * x;
  vy += a * (Math.sin(x * 4.7 + z * 3.9 + t * 1.7 + 1.3) + 0.6 * Math.sin(x * 12.1 + z * 6.7 - t * 4.1)) - 0.35 * wake * y;
  const k = smoothstep(4.0, 6.8, z); V[0] = vx - 0.8 * k * y - 0.05 * x; V[1] = vy + 0.8 * k * x - 0.05 * y; V[2] = vz + 0.8 * k;      // and it winds itself up as it goes into the fan
}

export function createTunnel() {
  const U = { tRoom: { value: null }, tFan: { value: null }, uWin: { value: new THREE.Vector4(1, 0.5, 1, 0) }, uFan: { value: new THREE.Vector2(0.3, 0) }, uSheet: { value: new THREE.Vector2(0.325, 0.46) }, uFade: { value: 0 }, uGroundS: { value: new THREE.Color() }, uT: { value: 0 }, uD: { value: 1 }, uPx: { value: 400 }, uSmoke: { value: 0 } };
  const object = new THREE.Group(); object.name = 'tunnel'; object.visible = false;
  const room = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: U, fragmentShader: ROOM, vertexShader: 'varying vec2 n; void main() { n = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }' }));
  room.frustumCulled = false; room.renderOrder = -10; object.add(room);

  const L = NOZZLES.length, puffs = new Float32Array(L * N * 3), born = new Float32Array(L * N), head = NOZZLES.map(([x, y]) => [x, y, Z0]);
  const pos = new Float32Array(L * N * 6), key = new Float32Array(L * N * 8), shade = new Float32Array(L * N * 2), g = new THREE.BufferGeometry(), ix = [];
  for (let j = 0; j < L; j++) for (let i = 0; i < N - 1; i++) { const a = (j * N + i) * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  for (const [n, a, s] of [['position', pos, 3], ['aK', key, 4], ['aS', shade, 1]]) { const b = new THREE.BufferAttribute(a, s); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); }
  g.setIndex(ix);
  const thread = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, uniforms: U, fragmentShader: SMOKE,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,      // the canvas itself stays opaque
    vertexShader: 'attribute vec4 aK; attribute float aS; uniform float uD; varying vec4 k; varying float vS; void main() { k = aK; vS = aS; vec4 q = projectionMatrix * vec4(0.0, 0.0, -uD * position.z, 1.0); gl_Position = vec4(position.xy, q.z / q.w, 1.0); }' }));      // position.z: in front of the sheet or behind it
  thread.frustumCulled = false; thread.renderOrder = 5; object.add(thread);
  const P4 = (N - 1) * 4, dotP = new Float32Array(P4 * 3), dotK = new Float32Array(P4 * 4), dg = new THREE.BufferGeometry();
  for (const [n, a, s] of [['position', dotP, 3], ['aK', dotK, 4]]) { const b = new THREE.BufferAttribute(a, s); b.setUsage(THREE.DynamicDrawUsage); dg.setAttribute(n, b); }
  const dots = new THREE.Points(dg, thread.material.clone()); dots.material.uniforms = U; dots.material.fragmentShader = PUFF;
  dots.material.vertexShader = 'attribute vec4 aK; uniform float uD, uPx; varying vec3 k; void main() { k = aK.yzw; vec4 q = projectionMatrix * vec4(0.0, 0.0, -uD * position.z, 1.0); gl_Position = vec4(position.xy, q.z / q.w, 1.0); gl_PointSize = aK.x * uPx; }';
  dots.frustumCulled = false; dots.renderOrder = 6; object.add(dots);

  let T = 0, due = 0, aspect = 2, w = 0.36, h = 0.51, turn = 0, rolled = false; const at = [0.9, 0.3], vel = [0, 0];
  for (let j = 0; j < L; j++) for (let i = 0; i < N; i++) puffs.set(head[j], (j * N + i) * 3);
  born.fill(-99);                                                               // nothing in the air yet
  function drift(dt, rough) {
    T += dt; due += dt;
    for (let j = 0; j < L; j++) for (let i = 1; i < N; i++) { const q = (j * N + i) * 3; air(puffs[q], puffs[q + 1], puffs[q + 2], T, w, h, rough); puffs[q] += V[0] * dt; puffs[q + 1] += V[1] * dt; puffs[q + 2] += V[2] * dt; }
    const shift = due >= STEP; if (shift) due -= STEP;
    for (let j = 0; j < L; j++) {
      const q = j * N;
      if (shift) {
        puffs.copyWithin((q + 1) * 3, q * 3, (q + N - 1) * 3); born.copyWithin(q + 1, q, q + N - 1);
        for (let i = 2; i < N - 1; i++) for (let c = 0; c < 3; c++) { const m = (q + i) * 3 + c; puffs[m] += 0.14 * (puffs[m - 3] + puffs[m + 3] - 2 * puffs[m]); }      // smoke holds together
      }
      puffs.set(head[j], q * 3); born[q] = T;
    }
  }
  const wide = (age, z) => (0.017 + 0.105 * (1 - Math.exp(-age * 0.42))) / (z * H), inside = (x, y, z) => z < ZS && Math.abs(x) < w && Math.abs(y) < h;
  function draw() {
    for (let i = 0; i < P4; i++) {                                              // the cursor's: four puffs from one to the next
      const a = i >> 2, f = (i & 3) / 4, q = a * 3, m = (c) => puffs[q + c] + (puffs[q + 3 + c] - puffs[q + c]) * f, x = m(0), y = m(1), z = Math.max(m(2), 0.3), age = T - (born[a] + (born[a + 1] - born[a]) * f), l = Math.hypot(puffs[q + 3] - puffs[q], puffs[q + 4] - puffs[q + 1]);
      dotP[i * 3] = x / (z * H) / aspect; dotP[i * 3 + 1] = y / (z * H); dotP[i * 3 + 2] = z < ZS ? 0.90 : 1.10; const o = inside(x, y, z);
      dotK[i * 4] = 3.4 * wide(age, z); dotK[i * 4 + 1] = (o ? 0.32 : 0.60) * Math.min(1, age * 6 + 0.2) * Math.exp(-age * 0.42) * (1 - smoothstep(5.6, 7, z)) * Math.exp(-l * l * 14); dotK[i * 4 + 2] = o ? 0.72 : 0.86 + 0.14 * smoothstep(1.6, 4.5, z); dotK[i * 4 + 3] = (born[a] * 13.7 + f) % 57;
    }
    dg.attributes.position.needsUpdate = dg.attributes.aK.needsUpdate = true;
    for (let j = 1; j < L; j++) {
      let nx = 0, ny = 1;
      for (let i = 0; i < N; i++) {
        const q = (j * N + i) * 3, a = Math.max(j * N, j * N + i - 1) * 3, b = Math.min(j * N + N - 1, j * N + i + 1) * 3, z = Math.max(puffs[q + 2], 0.3), age = T - born[j * N + i], x = puffs[q] / (z * H), y = puffs[q + 1] / (z * H);
        const za = Math.max(puffs[a + 2], 0.3) * H, zb = Math.max(puffs[b + 2], 0.3) * H, dx = puffs[b] / zb - puffs[a] / za, dy = puffs[b + 1] / zb - puffs[a + 1] / za, l = Math.hypot(dx, dy);
        if (l > 2e-4) { nx += (-dy / l - nx) * 0.6; ny += (dx / l - ny) * 0.6; }
        const wd = wide(age, z), front = z < ZS, over = inside(puffs[q], puffs[q + 1], z);
        const much = 0.62 * smoothstep(0.04, 0.30, l / wd) * Math.min(1, age * 7) * Math.exp(-age * 0.13) * (1 - smoothstep(5.6, 7, z)) * Math.exp(-l * l * 26) * (i < N - 6 ? 1 : (N - 1 - i) / 6);
        const lit = over ? 0.62 : 0.74 + 0.26 * smoothstep(1.6, 4.5, z), v = (j * N + i) * 2;
        for (let s = 0; s < 2; s++) {
          const e = s ? 1 : -1, o = (v + s) * 3, k = (v + s) * 4; pos[o] = (x + nx * wd * e) / aspect; pos[o + 1] = y + ny * wd * e; pos[o + 2] = front ? 0.90 : 1.10;
          key[k] = born[j * N + i]; key[k + 1] = e; key[k + 2] = much; key[k + 3] = j * 1.7; shade[v + s] = lit;
        }
      }
    }
    for (const n of ['position', 'aK', 'aS']) g.attributes[n].needsUpdate = true;
    U.uT.value = T;
  }
  return {
    object, ready: false,
    async load(renderer) { const t = await Promise.all(['tunnel', 'tunnel-fan'].map(picture)); for (const q of t) { renderer.initTexture(q); await new Promise((res) => requestAnimationFrame(res)); } [U.tRoom.value, U.tFan.value] = t; this.ready = true; },
    step(dt, P, { lift = 0, calm = false } = {}) {
      dt = Math.min(dt, 0.05);
      if (calm) { if (!rolled) { rolled = true; for (let i = 0; i < 260; i++) drift(1 / 60, 0); draw(); } return; }
      rolled = false; turn += dt * 0.72; U.uFan.value.set(turn, 0.72 / 60 * 1.6);
      const to = P || [0.62 * Math.sin(T * 0.43 + 1.2), 0.62 * Math.sin(T * 0.61 + 0.4)], f = P ? 16 : 2.2;      // to the cursor at once, by itself slowly
      for (let m = Math.ceil(dt * 60 - 0.01), d = dt / m; m > 0; m--) {
        for (let i = 0; i < 2; i++) { vel[i] += (f * f * (to[i] - at[i]) - 2 * f * vel[i]) * d; at[i] += vel[i] * d; }
        head[0][0] = at[0] * aspect * Z0 * H; head[0][1] = at[1] * Z0 * H; drift(d, 0.22 * lift);
      }
      draw();
    },
    set({ aspect: a, px = 0, zoom = 1, sheet, depth, fade, ground, high, smoke = 1 }) {      // high: half the window, in the canvas's own pixels
      U.uPx.value = high;
      aspect = a; const y = Math.min(H, (FRAME.x - 0.01) / a); U.uWin.value.set(y * a, y, zoom, 0.008 * px); U.uSheet.value.set(sheet[0], sheet[1]); w = sheet[0] * H * ZS * 1.08; h = sheet[1] * H * ZS * 1.05;
      U.uD.value = depth; U.uFade.value = clamp(fade); U.uSmoke.value = fade * smoke; thread.visible = dots.visible = fade * smoke > 0.003; U.uGroundS.value.copy(ground).convertLinearToSRGB();
    },
  };
}
