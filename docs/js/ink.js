// ink.js: s07's drop of ink, a scene of its own drawn in one pass: a camera over the paper, the drop and what it throws, the ink
// soaking away along the fibres and at last a pool of it, which the visitor's cursor stirs.
//
//   const ink = createInk({ fibre });  scene.add(ink.object);  await ink.load(renderer);
//   ink.set(shot, { aspect, time, ground });        // every frame it shows; shot: inkShot(p), a pure function of the scroll
//   ink.stir(dt, pointer | null);                   // the pool's waves and the pull of the cursor (px, py in -1..1)
//
// Millimetres on the paper: x right, y away, z up; the drop lands at 0. When the ink arrives where comes from a map
// (work/render/ink_front.py: shortest paths through a mat of fibres), so the scroll runs it both ways. The fibres are the paper's own
// macro tile and tooth (uniforms `fibre`, `tooth`), the same the sheet shows before the camera leaves it.
import * as THREE from 'three';
import { picture } from './photo.js';
import { clamp, seg, lerp, ease, kf } from './util.js';

// ink_front.py: the map's frame (mm) and range, and the droplets of the splash: direction (deg), distance (mm), radius (mm)
const MAP = { w: 240, h: 135, y0: -60, lo: -22, hi: 36 };
const DROPLETS = [[18, 13.5, 0.85], [52, 9.2, 0.55], [83, 17, 0.7], [118, 11, 0.9], [149, 20.5, 0.5], [176, 10.4, 0.6], [207, 15.2, 0.95], [238, 9.8, 0.5], [263, 13, 0.75], [291, 19, 0.6], [322, 11.6, 1], [347, 23.5, 0.45]];
const N = DROPLETS.length, SPEED = 26, R0 = 2.7;                 // the splash runs out at SPEED mm per unit of its time; the drop's radius (mm)
const POND = { nx: 150, ny: 84, w: 240, h: 135 };                 // the waves' grid over the map's frame

/** everything the scroll decides, at progress p of s07 */
export function inkShot(p) {
  const t = clamp((p - 2.56) / 0.34), land = seg(p, 2.56, 2.68, ease.out), up = seg(p, 2.02, 2.4), back = seg(p, 2.8, 3.45);
  return {
    on: p > 1.98 && p < 4.86, alpha: seg(p, 1.98, 2.06) * (1 - seg(p, 4.72, 4.84)),
    tilt: lerp(0, 54, up) - 30 * back, view: lerp(lerp(70.7, 46, up), 92, back), aim: lerp(lerp(0, 7, up), 1, back), fov: lerp(22, 32, up), light: up,
    // the drop: falls from above the frame, touches at 2.56, sinks into its own puddle
    z: p < 2.56 ? R0 + 46 * (1 - seg(p, 2.1, 2.56, ease.linear) ** 2) : lerp(R0, -1.4, land), fat: lerp(1, 1.75, land), flat: lerp(1 + 0.1 * Math.sin(p * 60) * (1 - seg(p, 2.2, 2.56)), 0.42, land),
    t, splash: p > 2.56 ? 1.5 + SPEED * 1.15 * t + 300 * seg(p, 2.86, 3) : -9,       // how far out anything has landed (mm)
    puddle: 5.4 * land * (1 - seg(p, 2.72, 3)),                                         // what stands on the paper before it soaks in
    front: 0.2 + 1.9 * t + 118 * seg(p, 2.78, 3.75, ease.inOut),                       // the ink in the paper has run this far (mm)
    pool: -14 + 205 * seg(p, 3.25, 4.02, ease.inOut),                                  // the ink welling up through it at last, this far
    flat2: seg(p, 4.4, 4.72),
  };
}

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D tFront, tFibre, tTooth, tPond;
uniform vec4 uCam, uLook, uDrop, uInk, uBit[${N}];     // eye y, z, half fov tan, aspect | tilt sin, cos, aim, light | z, rx (0: gone), rz, puddle | front, pool, splash, time
uniform vec4 uOut; uniform vec3 uGround;               // alpha, flat, pan x (mm), calm
varying vec2 v;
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
/** a texture over the map's frame, smooth to the second derivative (a cubic B-spline from four taps) */
vec4 fine(sampler2D t, vec2 q, vec2 s) {
  vec2 u = (q - vec2(0.0, ${(MAP.y0 + MAP.h / 2).toFixed(1)})) / vec2(${MAP.w.toFixed(1)}, ${MAP.h.toFixed(1)}) * s + 0.5 * s - 0.5, f = fract(u); u -= f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f), w1 = 4.0 + 3.0 * f * f * (f - 2.0), w3 = f * f * f, w2 = 6.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (u - 0.5 + w1 / g0) / s, h1 = (u + 1.5 + w3 / g1) / s;
  return (g0.y * (g0.x * texture2D(t, h0) + g1.x * texture2D(t, vec2(h1.x, h0.y))) + g1.y * (g0.x * texture2D(t, vec2(h0.x, h1.y)) + g1.x * texture2D(t, h1))) / 36.0;
}
vec4 pond(vec2 q) { return fine(tPond, q, vec2(${POND.nx.toFixed(1)}, ${POND.ny.toFixed(1)})); }           // x the wave's height, z the cursor's pull
const float LO = ${MAP.lo.toFixed(1)}, SPAN = ${(MAP.hi - MAP.lo).toFixed(1)};
float shade(vec2 q, vec3 c, float r) {                 // a ball's soft shadow on the paper
  vec3 d = c - vec3(q, 0.0); float s = dot(d, KEY); if (s < 0.0) return 1.0;
  float w = 0.06 * s + 0.12; return smoothstep(r * 0.94 - w, r * 0.94 + w, length(d - KEY * s));
}
vec2 ball(vec3 o, vec3 d, vec3 c, vec3 r) {             // an ellipsoid: distance along the ray, or -1
  o = (o - c) / r; d /= r; float a = dot(d, d), b = dot(o, d), k = b * b - a * (dot(o, o) - 1.0);
  return k < 0.0 ? vec2(-1.0) : vec2((-b - sqrt(k)) / a, 1.0);
}
vec3 wet(vec3 n, vec3 rd, vec3 behind, float deep, float row) {    // ink with a surface: what shows through it, and the room on it
  float f = 0.035 + 0.965 * pow(clamp(1.0 + dot(rd, n), 0.0, 1.0), 5.0); vec3 r = reflect(rd, n);
  vec3 up = r.z > 0.0 ? room(r, row) : mix(room(vec3(r.xy, 0.0), row), vec3(0.62, 0.60, 0.57), smoothstep(0.0, 0.25, -r.z));
  return vec3(0.007, 0.008, 0.043) + behind * exp(-SOAK * deep) + up * f;
}
void main() {
  vec3 ro = vec3(uOut.z, uCam.x + uLook.z, uCam.y), rd = normalize(vec3(v.x * uCam.z * uCam.w, uLook.x + v.y * uCam.z * uLook.y, -uLook.y + v.y * uCam.z * uLook.x));
  float t = -ro.z / rd.z, far = length(ro - vec3(0.0, uLook.z, 0.0)), soft = abs(t - far) / far;            // how far out of focus
  vec2 q = ro.xy + rd.xy * t;
  // ---- the paper: its fibres at two scales, raked by the window's light
  float blur = log2(1.0 + 26.0 * soft * uLook.w);
  vec4 a = texture2D(tFibre, q / 6.0, blur), b = texture2D(tFibre, mat2(0.30, 0.17, -0.17, 0.30) * q / 6.0 + 0.37, blur);
  vec2 grain = texture2D(tTooth, q / 30.0, blur).rg * 2.0 - 1.0;
  vec3 n = normalize(vec3((a.rg * 2.0 - 1.0) * mix(1.1, 1.5, uLook.w) + (b.rg * 2.0 - 1.0) * 0.9 * uLook.w + grain * mix(1.5, 0.8, uLook.w), 1.0));
  float cave = 0.80 + 0.40 * mix(0.5, a.b, 0.8), sh = 1.0;
  if (uDrop.y > 0.0) { sh *= shade(q, vec3(0.0, 0.0, uDrop.x), uDrop.y); cave *= 1.0 - 0.55 * exp(-max(length(q) - uDrop.y * 0.7, 0.0) / 1.6) * smoothstep(9.0, 0.0, uDrop.x - uDrop.z); }
  for (int i = 0; i < ${N}; i++) if (uBit[i].w > 0.0) sh *= shade(q, uBit[i].xyz, uBit[i].w);
  // the window's light on it: a tall patch crossed by its bars, all well out of focus
  vec2 gq = mat2(0.94, 0.34, -0.42, 0.90) * (q - vec2(14.0, 25.0)), gb = abs(fract(gq / vec2(38.0, 52.0) + 0.5) - 0.5) * vec2(38.0, 52.0), ge = smoothstep(vec2(9.0), vec2(-9.0), abs(gq) - vec2(57.0, 52.0));
  float beam = ge.x * ge.y * smoothstep(0.4, 5.5, gb.x) * smoothstep(0.4, 5.5, gb.y);
  sh *= mix(1.0, 0.10 + 1.02 * beam, uLook.w); float pool = 1.0;
  vec3 lit = (vec3(1.0, 0.945, 0.86) * 1.75 * max(dot(n, KEY), 0.0) * sh + mix(vec3(0.235, 0.245, 0.262), vec3(0.150, 0.178, 0.235), uLook.w) * cave) * (0.9 + 0.12 * (a.a - 0.5));
  // ---- the ink in it: it thins toward the front, gathers at the rim, and runs ahead along single fibres
  float px = max(t * uCam.z * 2.0 / 900.0, 0.02), w = 0.10 + px + 5.0 * soft * uLook.w, late = smoothstep(0.0, 6.0, uInk.x);
  vec4 P = pond(q); float D = fine(tFront, q, vec2(1024.0, 576.0)).r, T = length(q) + LO + SPAN * D;
  float run = min(uInk.x + P.z * late - T, uInk.z - length(q)) + ((a.a - 0.5) * 2.6 + (a.b - 0.5) * 1.3 + (b.a - 0.5) * 1.6) * (0.4 + 0.6 * late);
  float m = smoothstep(-w, w, run), cloud = texture2D(tFront, q.yx * 0.011 + 0.3, 2.5).r - 0.5,
    thick = (0.58 + 0.55 * exp(-max(run - 0.6, 0.0) / 1.4) + 0.8 * (a.a - 0.5) + 0.6 * (b.a - 0.5) + 1.3 * cloud + 0.6 * exp(-dot(q, q) / 260.0)) * mix(0.16, 1.0, smoothstep(-0.1, 2.2, run));
  vec3 c = lit * (1.0 - 0.13 * smoothstep(-4.5, -0.3, run) * (1.0 - m)) * exp(-SOAK * max(thick, 0.05) * m);
  c += vec3(1.0, 0.92, 0.80) * 0.30 * m * sh * pow(max(dot(n, normalize(KEY - rd)), 0.0), 26.0);              // still damp
  // ---- the ink on it: the puddle, then the pool; its edge bulges, its surface carries the waves
  float calm = LO + SPAN * texture2D(tFront, vec2(q.x / ${MAP.w.toFixed(1)} + 0.5, (q.y - ${MAP.y0.toFixed(1)}) / ${MAP.h.toFixed(1)}), 5.0).r;
  float rim = max(uInk.y + 0.5 * P.z * late - length(q) - calm, uDrop.w - length(q) * (1.0 + 0.10 * sin(3.0 * atan(q.y, q.x) + 1.0))), L = smoothstep(0.0, 0.45, rim);
  if (L > 0.0) {
    vec2 e = vec2(1.1, 0.0), g = vec2(pond(q + e).x - pond(q - e).x, pond(q + e.yx).x - pond(q - e.yx).x);
    float s = uInk.w; vec2 swell = vec2(0.0); for (int i = 0; i < 6; i++) { float k = float(i), an = k * 2.4 + 0.6, fr = 0.055 * pow(1.55, k); vec2 dr = vec2(cos(an), sin(an)); swell += dr * cos(dot(q, dr) * fr + s * (0.5 + 0.23 * k) + k * 1.7) * pow(0.78, k); }
    vec3 nl = normalize(vec3(q / max(length(q), 0.5) * exp(-rim / 1.3) * 0.95 - g * 2.4 - swell * 0.021 * uOut.w * smoothstep(1.0, 9.0, rim), 1.0));
    c = mix(c, wet(nl, rd, lit, (1.0 - exp(-rim / 1.6)) * 2.4 + 0.25, smoothstep(6.0, 16.0, uInk.y)) + vec3(0.003, 0.005, 0.045) * sh * smoothstep(0.5, 5.0, rim), L);      // the light goes a little way in
  }
  c *= 1.0 - 0.66 * smoothstep(6.0, 60.0, uInk.y) * max(smoothstep(0.50, 0.74, v.y) * smoothstep(0.62, 0.3, abs(v.x)), smoothstep(-0.18, -0.52, v.x) * smoothstep(0.0, -0.4, v.y));      // the lights keep off the words
  // ---- the drop and what it throws
  float near = t; vec3 hc = vec3(0.0), hr = vec3(0.0);
  if (uDrop.y > 0.0) { vec3 r = vec3(uDrop.y, uDrop.y, uDrop.z); vec2 h = ball(ro, rd, vec3(0.0, 0.0, uDrop.x), r); if (h.y > 0.0 && h.x < near) { near = h.x; hc = vec3(0.0, 0.0, uDrop.x); hr = r; } }
  for (int i = 0; i < ${N}; i++) if (uBit[i].w > 0.0) { vec2 h = ball(ro, rd, uBit[i].xyz, vec3(uBit[i].w)); if (h.y > 0.0 && h.x < near) { near = h.x; hc = uBit[i].xyz; hr = vec3(uBit[i].w); } }
  if (hr.x > 0.0) {
    vec3 at = ro + rd * near, nn = normalize((at - hc) / (hr * hr)); float nv = max(-dot(nn, rd), 0.0);
    vec3 d = wet(nn, rd, vec3(0.80, 0.78, 0.74), 0.22 + 1.5 * hr.x * nv, 0.0);
    c = mix(c, d, smoothstep(0.0, 0.22, nv));
  }
  c *= 1.0 - 0.34 * uLook.w * dot(v, v) * 0.5;
  c = pow(c / (1.0 + 0.12 * c), vec3(1.0 / 2.2));
  c = mix(c, uGround, uOut.y);
  vec3 r3 = fract(vec3(gl_FragCoord.xyx) * .1031); r3 += dot(r3, r3.yzx + 33.33);
  gl_FragColor = vec4(c + (fract((r3.x + r3.y) * r3.z) - 0.5) / 160.0, uOut.x);
}`;

export function createInk({ fibre, tooth }) {
  const { nx, ny } = POND, h = new Float32Array(nx * ny), vel = new Float32Array(nx * ny), pull = new Float32Array(nx * ny), half = THREE.DataUtils.toHalfFloat;
  const data = new Uint16Array(nx * ny * 4), pondT = new THREE.DataTexture(data, nx, ny, THREE.RGBAFormat, THREE.HalfFloatType);
  pondT.minFilter = pondT.magFilter = THREE.LinearFilter; pondT.needsUpdate = true;
  const U = {
    tFront: { value: null }, tFibre: fibre, tTooth: tooth, tPond: { value: pondT }, uCam: { value: new THREE.Vector4() }, uLook: { value: new THREE.Vector4() }, uDrop: { value: new THREE.Vector4() },
    uInk: { value: new THREE.Vector4() }, uBit: { value: DROPLETS.map(() => new THREE.Vector4()) }, uOut: { value: new THREE.Vector4() }, uGround: { value: new THREE.Color() },
  };
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 v; void main() { v = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG });
  const object = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); object.name = 'ink'; object.frustumCulled = false; object.renderOrder = 40; object.visible = false;
  let last = null, busy = 0, due = 0;
  const api = {
    object, ready: false,
    async load(renderer) { const t = await picture('ink-front'); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; renderer.initTexture(t); U.tFront.value = t; api.ready = true; },
    /** lean: the cursor, -1..1 each way, a little behind it */
    set(S, { aspect, time = 0, ground, lean = [0, 0], pan = 0, calm = 0 }) {
      const tilt = (S.tilt + 1.4 * lean[1] * S.light) * Math.PI / 180, th = Math.tan(S.fov * Math.PI / 360), d = S.view / 2 / th;
      U.uCam.value.set(-d * Math.sin(tilt), d * Math.cos(tilt), th, aspect); U.uLook.value.set(Math.sin(tilt), Math.cos(tilt), S.aim, S.light);
      U.uDrop.value.set(S.z, S.z > -1.3 && S.z < R0 + 45.9 ? R0 * S.fat : 0, R0 * S.flat, S.puddle); U.uInk.value.set(S.front, S.pool, S.splash, time);
      U.uOut.value.set(S.alpha, S.flat2, lerp(pan, 2.2 * lean[0], S.light), calm ? 0 : 1); U.uGround.value.copy(ground).convertLinearToSRGB();
      DROPLETS.forEach(([a, dist, r], i) => {
        const ti = dist / SPEED, s = (S.t * 1.15 - 0.04) / ti, k = 2.4 + (dist - 2.4) * s, c = a * Math.PI / 180;
        U.uBit.value[i].set(Math.cos(c) * k, Math.sin(c) * k, 0.2 + 4 * s * (1 - s) * (3.5 + 5.5 * ((i * 0.618) % 1)), s > 0 && s < 1 ? r * (0.75 + 0.25 * s) : 0);
      });
      last = { S, tilt, th, d, aspect };
    },
    /** the point of the paper under the cursor (mm) */
    under(px, py) {
      if (!last) return null;
      const { S, tilt, th, d, aspect } = last, s = Math.sin(tilt), c = Math.cos(tilt), dz = -c + py * th * s; if (dz > -0.05) return null;
      const t = (d * c) / -dz; return [px * th * aspect * t, S.aim - d * s + (s + py * th * c) * t];
    },
    /** the waves (a small grid, a few thousand sums) and the cursor's pull on the ink in the paper, which it keeps */
    stir(dt, at, wetness) {
      const cx = POND.w / nx, mid = MAP.y0 + MAP.h / 2;
      if (at) {
        const gx = at[0] / cx + nx / 2 - 0.5, gy = (at[1] - mid) / cx + ny / 2 - 0.5, mv = api._at ? Math.hypot(gx - api._at[0], gy - api._at[1]) : 0;
        if (mv > 0.02) busy = 4;
        for (let j = Math.max(1, Math.floor(gy - 9)); j < Math.min(ny - 1, gy + 10); j++) for (let i = Math.max(1, Math.floor(gx - 9)); i < Math.min(nx - 1, gx + 10); i++) {
          const r2 = (i - gx) ** 2 + (j - gy) ** 2, k = j * nx + i;
          h[k] -= Math.min(mv, 3) * 0.085 * Math.exp(-r2 / 9) * wetness;
          pull[k] += (17 * Math.exp(-r2 / 22) - pull[k]) * Math.max(0, Math.sign(17 * Math.exp(-r2 / 22) - pull[k])) * (1 - Math.exp(-2.4 * dt));
        }
        api._at = [gx, gy];
      } else api._at = null;
      busy = Math.max(0, busy - dt);
      due = Math.min(5, due + dt * 120); const n = Math.floor(due); due -= n;
      for (let s = 0; s < n; s++) {
        for (let j = 1; j < ny - 1; j++) for (let i = 1, k = j * nx + 1; i < nx - 1; i++, k++) vel[k] = (vel[k] + ((h[k - 1] + h[k + 1] + h[k - nx] + h[k + nx]) * 0.25 - h[k]) * 0.62) * 0.985;
        for (let k = 0; k < h.length; k++) h[k] += vel[k];
      }
      for (let k = 0, o = 0; k < h.length; k++, o += 4) { data[o] = half(h[k]); data[o + 2] = half(pull[k]); }
      pondT.needsUpdate = true;
    },
    /** before the drop: a dry sheet */
    dry() { if (busy !== -1) { h.fill(0); vel.fill(0); pull.fill(0); data.fill(0); pondT.needsUpdate = true; api._at = null; busy = -1; } },
  };
  return api;
}
