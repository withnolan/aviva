// curtain.js: the house curtain in front of s08 and s09's stage (theatre.js): two halves of blue velvet with gold braid and fringe under
// a pelmet, closed in a pool of light when the scene comes up, drawn up and away to both sides, tied back there while the show is on,
// and closed again at the end. One full-screen pass over the stage; the folds are a height over the picture, worked out per pixel.
//
//   const C = createCurtain();  scene.add(C.object);
//   C.set({ open, up, spot, aspect, tan, time, ground });      // every frame it shows: open 0..1, up 0..1 out of the ground, spot 0..1
//   C.step(dt, { open, at });                                  // the cloth's swing: at = the cursor (tangents from the middle), or null
//   C.busy                                                     // it is still swinging
import * as THREE from 'three';
import { clamp } from './util.js';

const N = 96, HALF = 0.64, HEM = -0.214, TOP = 0.268;          // the chain's columns and the half width they cover; the hem on the boards, in front of everyone's feet, and the picture's top (tangents)

const FRAG = /* glsl */`
precision highp float;
uniform vec4 uC, uPtr; uniform float uW; uniform vec3 uGroundS; uniform sampler2D tSway;      // open, up, spot, time | the cursor x, y, how near the cloth | where the picture ends
varying vec2 t;
const float HEM = ${HEM.toFixed(3)}, TOP = ${TOP.toFixed(3)}, TIE = 0.40;
float hash(float n) { return fract(sin(n * 91.345) * 47453.545); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float n = i.x + i.y * 57.0; return mix(mix(hash(n), hash(n + 1.0), f.x), mix(hash(n + 57.0), hash(n + 58.0), f.x), f.y); }
/** how far this height (0 the hem, 1 the top) has been drawn aside: the cord pulls at the tie, the top follows late */
float drawn(float v) { float k = v > TIE ? (v - TIE) / (1.0 - TIE) : (TIE - v) / TIE, late = k * k * (v > TIE ? 0.42 : 0.12), o = clamp((uC.x * 1.42 - late), 0.0, 1.0); return o * o * (3.0 - 2.0 * o); }
/** the inner edge of the right half */
float edge(float v) {
  float open = v > TIE ? uW - 0.066 - 0.150 * pow((v - TIE) / (1.0 - TIE), 2.0) : uW - 0.066 - 0.026 * pow((TIE - v) / TIE, 2.0);
  return mix(-0.004, open, drawn(v));
}
float hem(float x, float o) { return HEM + 0.055 * sin(3.1416 * clamp(o * 1.15, 0.0, 1.0)) * exp(-abs(x) * 2.0) + 0.0016 * sin(x * 190.0); }
/** the cloth at p (x mirrored for the left half): its height toward the visitor, and where on the cloth this is */
float cloth(vec2 p, float side, out float u, out float v) {
  v = clamp((p.y - HEM) / (TOP - HEM), 0.0, 1.0);
  float e = edge(v), o = drawn(v), low = 1.0 - v, sway = texture2D(tSway, vec2(p.x * side / ${(2 * HALF).toFixed(2)} + 0.5, 0.5)).r * side;
  p.x -= sway * mix(pow(low, 1.4), smoothstep(TIE, 0.0, v), o);
  u = (uW + 0.386 - p.x) / (uW + 0.386 - e);                                              // 0 at the wall, 1 at the edge
  float s = u * 12.6 + side * 1.7, y = low * 3.0;
  s += (0.06 * sin(y * 1.7 + s * 0.8 + side) + 0.025 * sin(y * 4.3 + s * 1.7)) * low + 0.045 * low * sin(uC.w * 0.7 + s * 0.9 + y);
  float f = sin(s * 6.2832 + 0.9 * sin(s * 0.95 + 2.0)), pinch = mix(1.0, 0.62, v);
  float a = (0.66 + 0.34 * low) * (0.76 + 0.24 * sin(s * 1.7 + 4.0)), z = a * f * pow(f * f + 0.012, -0.14) + (0.22 * sin(s * 17.7 + 0.6 * sin(2.0 * y) + 1.3) + 0.085 * sin(s * 41.0 + 1.1 * sin(s * 2.3) + y)) * (0.35 + 0.65 * low);
  float tie = exp(-pow((v - TIE) / 0.06, 2.0)) * o;
  z = z * pinch * (1.0 - 0.55 * tie) - 0.7 * tie;
  vec2 d = vec2(p.x * side, p.y) - uPtr.xy; z -= 0.55 * uPtr.z * exp(-dot(d, d) / 0.0050);           // the hand on it
  return z * 0.0195 * mix(1.0, 0.72, o);
}
/** a gold cord or thread: n its normal, s along the twist */
vec3 gold(vec3 n, float s, vec3 light) {
  float tw = 0.62 + 0.38 * sin(s), k = pow(clamp(dot(normalize(n + vec3(0.0, 0.55 * cos(s), 0.0)), normalize(vec3(-0.25, 0.55, 0.8))), 0.0, 1.0), 7.0);
  return (vec3(0.42, 0.22, 0.055) * tw + vec3(1.35, 0.86, 0.36) * k * tw) * light;
}
/** the light that falls on the cloth here: the house's blue from above, the footlights from below, the lamp in the middle */
void lights(vec2 p, vec3 n, float z, out vec3 velvet, out vec3 all) {
  float foot = exp(-(p.y - HEM) * 8.5) * (0.78 + 0.22 * cos(p.x * 34.0)), ld = length((p - vec2(0.0, 0.030)) / vec2(0.235, 0.205)), lamp = uC.z * (0.86 * smoothstep(1.0, 0.86, ld) * (1.0 - 0.35 * ld) + 0.16 * exp(-ld * ld * 0.9)) , ao = smoothstep(-0.020, 0.014, z);
  vec3 L1 = normalize(vec3(-0.15, 0.80, 0.55)), L2 = normalize(vec3(0.0, -0.66, 0.75)), L3 = normalize(vec3(-0.34 - p.x * 0.8, 0.38, 0.86));
  float rim = pow(1.0 - n.z, 1.7);
  vec3 a = vec3(0.26, 0.38, 1.0) * 0.80 * (0.45 + 0.55 * smoothstep(HEM, TOP, p.y)), b = vec3(1.0, 0.56, 0.30) * 0.95 * foot, c = vec3(1.0, 0.95, 0.88) * 3.6 * lamp;
  float d1 = max(dot(n, L1), 0.0), d2 = max(dot(n, L2), 0.0), d3 = max(dot(n, L3), 0.0);
  all = (a * (0.35 + d1) + b * (0.2 + d2) + c * (0.12 + d3)) * mix(0.35, 1.0, ao);
  // velvet: dark where it faces you, alight where it turns away
  velvet = (vec3(0.013, 0.022, 0.150) * all + vec3(0.040, 0.088, 0.66) * rim * (a * (0.4 + d1) + c * (0.10 + d3)) + vec3(0.16, 0.10, 0.34) * rim * b * (0.3 + d2)) * mix(0.10, 1.0, ao * ao);
}
/** strands of a fringe: x along the braid, y down from it (0..1); .x how much is there, .y how it catches the light */
vec2 fringe(float x, float y) {
  float i = floor(x), f = abs(fract(x) - 0.5) * 2.0, l = 0.86 + 0.14 * hash(i), w = 0.95 - 0.25 * y; return vec2(smoothstep(w, w - 0.35, f) * smoothstep(l, l - 0.06, y), (1.0 - f * f) * (0.55 + 0.45 * hash(i + 7.0)) * (0.75 + 0.25 * sin(y * 40.0 + i)));
}
void main() {
  vec3 col = vec3(0.0); float a = 0.0, px = fwidth(t.y), over = 0.0;
  float side = t.x < 0.0 ? -1.0 : 1.0; vec2 p = vec2(abs(t.x), t.y);
  // ---- the two halves; the right one lies over the left where they meet
  for (int k = 0; k < 2; k++) {
    if (k == 1) { if (a > 0.999 || abs(t.x) > 0.03) break; side = -side; p.x = -p.x; }
    float u, v, u2, v2, e = edge(clamp((p.y - HEM) / (TOP - HEM), 0.0, 1.0));
    if (p.x < e - 0.012) { over = max(over, exp((p.x - e) / 0.016) * step(HEM, p.y)); continue; }                                                   // the open stage
    float z = cloth(p, side, u, v), x = p.x - e + z * 0.18, low = hem(p.x, drawn(0.0)), here = smoothstep(-px, px, x) * smoothstep(-px, px, p.y - low);
    if (here > 0.001) {
      float h = 0.0009; vec3 n = normalize(vec3((z - cloth(p + vec2(h, 0.0), side, u2, v2)) * side, z - cloth(p + vec2(0.0, h), side, u2, v2), h));
      vec3 velvet, all; lights(vec2(p.x * side, p.y), n, z, velvet, all);
      velvet *= 0.86 + 0.28 * noise(vec2(u * 900.0, p.y * 420.0)) * noise(vec2(u * 60.0, p.y * 24.0)) + 0.10 * noise(vec2(u * 34.0, p.y * 9.0));      // the pile, brushed this way and that
      vec3 c = velvet;
      // the braid down the edge and along the hem, and the fringe below it
      float bx = abs(x - 0.0085) / 0.0042, by = abs(p.y - low - 0.0265) / 0.0036;
      if (bx < 1.0) c = mix(c, gold(normalize(n + vec3((x - 0.0085) / 0.0042 * side, 0.0, 0.4)), p.y * 1500.0 + (x * 900.0), all * 1.25), smoothstep(1.0, 0.72, bx));
      if (by < 1.0) c = mix(c, gold(normalize(n + vec3(0.0, (p.y - low - 0.0265) / 0.0036, 0.4)), u * 1700.0 + p.y * 900.0, all * 1.25), smoothstep(1.0, 0.72, by));
      if (p.y - low < 0.0232) { vec2 q = fringe(u * 300.0, 1.0 - (p.y - low) / 0.0232); c = mix(c * 0.35, vec3(1.05, 0.63, 0.22) * q.y * (all * 0.95 + 0.02), q.x); here *= max(q.x, step(0.0232 * 0.16, p.y - low)); }
      // the cord that ties it back, with its tassel
      float tied = smoothstep(0.80, 0.97, uC.x), cy = p.y - (HEM + TIE * (TOP - HEM)) + 0.10 * (p.x - e) * (1.0 - (p.x - e) * 4.0), cord = abs(cy) / 0.0052;
      if (tied > 0.0 && cord < 1.0) c = mix(c, gold(normalize(vec3(0.0, cy / 0.0052, 0.6)), p.x * 900.0 + cy * 500.0, all * 1.6 + 0.02), smoothstep(1.0, 0.75, cord) * tied);
      vec2 b = vec2(p.x - e - 0.021, cy + 0.0); float wide = b.y > -0.018 ? 0.0052 * smoothstep(0.004, -0.010, b.y) + 0.0015 : 0.0052 + 0.10 * (-0.018 - b.y);
      if (tied > 0.0 && b.y < 0.0 && b.y > -0.062 && abs(b.x) < wide) { float g = b.x / wide; vec3 q = b.y > -0.018 ? gold(normalize(vec3(g * side, 0.2, 0.7)), b.y * 1400.0, all * 1.6) : vec3(1.05, 0.63, 0.22) * (all + 0.02) * (0.35 + 0.65 * (1.0 - g * g)) * (0.6 + 0.4 * sin(g * 30.0 + b.y * 40.0)); c = mix(c, q, tied * smoothstep(1.0, 0.8, abs(g))); }
      col += c * here * (1.0 - a); a += here * (1.0 - a);
    } else over = max(over, exp(-max(-x, 0.0) / 0.016) * step(low, p.y));          // its shadow on what stands behind
  }
  // ---- on the boards: the curtain's own shadow, under the hem
  float gap = hem(p.x, drawn(0.0)) - HEM, under = exp(-abs(t.y - HEM + 0.004) / (0.011 + 0.9 * max(gap, 0.0))) * 0.011 / (0.011 + 1.4 * max(gap, 0.0)) * smoothstep(-0.02, 0.03, abs(t.x) - edge(0.0));
  // ---- the pelmet: swags of the same velvet with their own fringe
  float w = 0.2114, i = floor(t.x / w + 0.5), g = (t.x / w + 0.5 - i) * 2.0 - 1.0, sag = 1.0 - g * g, y0 = TOP + 0.004, low = y0 - 0.029 - 0.020 * sag, fy = (y0 - t.y) / (y0 - low);
  if (t.y > low - 0.014) {
    float s = fy * 5.2 + 0.25 * noise(vec2(i * 3.0 + g * 2.0, fy * 3.0)), z = sin(s * 6.2832) * 0.5 + 0.18 * sin(s * 15.0 + g * 3.0), dz = cos(s * 6.2832);
    vec3 n = normalize(vec3(-0.55 * g * dz, -0.95 * dz, 0.9)), velvet, all; lights(t, n, z * 0.022, velvet, all); vec3 c = velvet * (0.75 + 0.5 * noise(vec2(g * 90.0, fy * 260.0)) * noise(vec2(g * 14.0, fy * 9.0))); float here = smoothstep(-px, px, t.y - low);
    float by = abs(t.y - low - 0.0030) / 0.0030; if (by < 1.0) c = mix(c, gold(normalize(vec3(0.0, (t.y - low - 0.0030) / 0.0030, 0.6)), t.x * 1700.0 + t.y * 900.0, all * 1.3), smoothstep(1.0, 0.72, by));
    if (t.y < low) { vec2 q = fringe(t.x * 430.0, (low - t.y) / 0.0135); c = vec3(1.05, 0.63, 0.22) * q.y * (all * 0.95 + 0.02); here = q.x; }
    float knot = length((vec2(t.x - (i - 0.5 * sign(-g)) * w * 1.0 , t.y - y0 + 0.026)) / vec2(0.0085, 0.0085)); if (knot < 1.0) { c = mix(c, gold(normalize(vec3((t.x - (i + 0.5 * sign(g)) * w) / 0.0085, (t.y - y0 + 0.026) / 0.0085, 0.6)), atan(t.y - y0 + 0.026, t.x - (i + 0.5 * sign(g)) * w) * 12.0, all * 1.5), smoothstep(1.0, 0.85, knot)); here = 1.0; }
    col = mix(col, c, here); a = max(a, here); over = max(over, 0.0);
  } else over = max(over, 0.85 * exp((t.y - low + 0.014) / 0.020));
  col = pow(col / (1.0 + 0.22 * col), vec3(1.0 / 2.2));
  float shade = (1.0 - a) * max(over * 0.62, under * 0.75) ;
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  col = mix(uGroundS * a, col + a * n / 110.0, uC.y);
  gl_FragColor = vec4(col, a + shade * uC.y) * smoothstep(0.0, 0.35, uC.y);
}`;

export function createCurtain() {
  const sway = new Float32Array(N), vel = new Float32Array(N), data = new Float32Array(N * 4), tex = new THREE.DataTexture(data, N, 1, THREE.RGBAFormat, THREE.FloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const U = { uC: { value: new THREE.Vector4() }, uPtr: { value: new THREE.Vector4() }, uGroundS: { value: new THREE.Color() }, uW: { value: 0.56 }, tSway: { value: tex }, uView: { value: new THREE.Vector2() }, uLens: { value: new THREE.Vector3(1, 0, 0) } };
  const object = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: U,
    vertexShader: 'uniform vec2 uView; uniform vec3 uLens; varying vec2 t; void main() { t = (position.xy * uLens.x + uLens.yz) * uView; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG,
  }));
  object.name = 'curtain'; object.visible = false; object.frustumCulled = false; object.renderOrder = 60;
  let was = 0, last = null, hand = 0;
  const api = {
    object, busy: false,
    set({ open, up, spot, aspect, tan, time, ground, lens = [1, 0, 0] }) { U.uLens.value.fromArray(lens); U.uC.value.set(open, up, spot, time); U.uView.value.set(tan * aspect, tan); U.uW.value = clamp(tan * aspect, 0.36, 0.60); U.uGroundS.value.copy(ground).convertLinearToSRGB(); },
    step(dt, { open, at }) {
      dt = Math.min(dt, 1 / 20); const pull = open - was; was = open;
      const v = at && last && dt > 0 ? clamp((at[0] - last[0]) / dt, -1.6, 1.6) : 0; last = at;
      hand += ((at ? 1 : 0) - hand) * (1 - Math.exp(-8 * dt)); if (at) U.uPtr.value.set(at[0], at[1], hand, 0); else U.uPtr.value.z = hand;
      let e = 0; const m = 4, h = dt / m;
      for (let s = 0; s < m; s++) {
        for (let i = 0; i < N; i++) {
          const x = (i / (N - 1) - 0.5) * 2 * HALF, l = sway[Math.max(0, i - 1)], r = sway[Math.min(N - 1, i + 1)], d = at ? (x - at[0]) / 0.055 : 9, touch = Math.exp(-d * d);
          vel[i] += ((l + r - 2 * sway[i]) * 520 - sway[i] * 26 - vel[i] * 2.4 + (v * 0.55 - vel[i]) * touch * 16) * h;
          vel[i] -= Math.sign(x) * pull * 0.30 / m * Math.exp(-Math.abs(x) * 2.2);                 // the cloth hangs back as the cord pulls
        }
        for (let i = 0; i < N; i++) sway[i] = clamp(sway[i] + vel[i] * h, -0.07, 0.07);
      }
      for (let i = 0; i < N; i++) { data[i * 4] = sway[i]; e = Math.max(e, Math.abs(sway[i]) + 0.3 * Math.abs(vel[i])); }
      tex.needsUpdate = true; api.busy = e > 0.0012 || Math.abs(hand - (at ? 1 : 0)) > 0.02;
    },
  };
  return api;
}
