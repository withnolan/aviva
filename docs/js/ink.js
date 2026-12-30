// ink.js: s07's drop of ink, a scene of its own. The light goes down to one tall window; the camera falls with the drop and lands beside it, almost
// on the paper; the splash (splash.js) stands over it while it goes round; then up and away, by day, to the ink soaking along the fibres, and at
// the end the drop itself, so close that there is nothing else.
//
//   const ink = createInk({ fibre, tooth });  scene.add(ink.object);  await ink.load(renderer);
//   ink.set(shot, { aspect, time, ground, lean });  // every frame it shows; shot: inkShot(p), a pure function of the scroll
//   ink.stir(dt, point | null);                     // the pull of the cursor on the ink in the paper, and its waves on the drop
//
// Millimetres on the paper: x right, y away, z up; the drop lands at 0. When the ink arrives where comes from a map
// (work/render/ink_front.py: shortest paths through a mat of fibres), so the scroll runs it both ways. The fibres are the paper's own
// macro tile and tooth (uniforms `fibre`, `tooth`), the same the sheet shows before the camera leaves it.
import * as THREE from 'three';
import { picture } from './photo.js';
import { clamp, seg, lerp, ease, kf } from './util.js';
import { createSplash, INK, LANDS, R0, base } from './splash.js';

// ink_front.py: the map's frame (mm) and range
const MAP = { w: 240, h: 135, y0: -60, lo: -22, hi: 36 }, MID = MAP.y0 + MAP.h / 2;
const POND = { nx: 150, ny: 84, w: 240, h: 135 };                 // the waves' grid: over the map's frame for the cursor's pull, NEAR times closer for the waves on the drop
const CLOSE = 4.2, NEAR = 24;                                      // the last view: this much of the drop from top to bottom (mm)

/** everything the scroll decides, at progress p of s07 */
export function inkShot(p) {
  const t = clamp((p - 2.56) / 0.74), up = seg(p, 2.02, 2.36), back = seg(p, 3.26, 3.85), dive = seg(p, 4.2, 4.64, ease.inOut), sink = clamp((p - 2.56) / 0.035);
  const z = p < 2.56 ? R0 + 58 * (1 - seg(p, 2.2, 2.56, ease.linear) ** 2) + 130 * (1 - seg(p, 2.06, 2.3, ease.out)) : R0 - 2.4 * R0 * sink, hit = Math.exp(-(((p - 2.563) / 0.007) ** 2)), day = (k, a, b) => lerp(k, a, back) * (1 - dive) + b * dive;
  return {
    on: p > 1.98 && p < 4.86, alpha: seg(p, 1.98, 2.06) * (1 - seg(p, 4.76, 4.84)),
    // the camera: how far it leans from straight down (deg; past 90 it looks up), how high its picture is where it looks (mm), its lens, and where it looks: beside the drop as it falls, then half way up the crown
    tilt: lerp(kf(p, [[2.02, 0], [2.36, 84], [2.56, 88], [2.74, 97], [2.98, 93], [3.26, 74]]), 24, back), view: Math.exp(lerp(lerp(Math.log(kf(p, [[2.02, 70.7], [2.34, 17], [2.44, 18], [2.56, 27], [2.76, 31], [3.0, 35], [3.26, 40]])), Math.log(92), back), Math.log(CLOSE), dive)),
    fov: lerp(kf(p, [[2.02, 22], [2.36, 34], [2.56, 42], [2.74, 54], [3.26, 40]]), 30, back), aim: day(0, 1, 0), high: day(p < 2.56 ? seg(p, 2.02, 2.3, ease.out) * Math.max(Math.min(z, 60) - 1.5, 4.5) : kf(p, [[2.56, 4.5], [2.76, 9.6], [2.98, 8.4], [3.26, 4]]), 0, 0),
    light: up, mood: seg(p, 2.04, 2.34) * (1 - seg(p, 3.2, 3.5)), flash: hit, walk: up * (1 - back), round: kf(p, [[2.02, 0], [2.34, 34], [2.56, 62], [2.82, 30], [3.04, -14], [3.26, -34]]),      // the window (34) behind the drop, then behind the splash (deg)
    jolt: p > 2.56 ? Math.sin((p - 2.56) * 640) * Math.exp((2.56 - p) * 32) : 0,
    // the drop: falls from above the frame, touches at 2.56 and goes on down into its own splash
    z, fat: 1 + 0.12 * sink, flat: p < 2.56 ? 1 + 0.09 * Math.sin(p * 60) * (1 - seg(p, 2.2, 2.5)) : 1 - 0.1 * sink, drop: p > 2.06 && p < 2.595,
    t, landed: t > 0 ? Math.max(7, (t - LANDS(0)) / (LANDS(1) - LANDS(0))) + 300 * seg(p, 3.3, 3.4) : -9,          // how far out the beads are down (mm)
    puddle: t > 0 ? lerp(base(t) + 0.2, 6.2, seg(t, 0.55, 1)) : 0, film: lerp(0.45, 2.7, seg(t, 0.3, 1)),     // the ink standing on the paper: how wide, how deep
    front: 0.2 + 2 * t + 31 * seg(p, 3.2, 4.15, ease.inOut),                                // the ink in the paper has run this far (mm)
    dive, flat2: seg(p, 4.5, 4.76),
  };
}

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D tFront, tFibre, tTooth, tPond, tShade;
uniform vec4 uCam, uLook, uDrop, uInk;                 // eye y, z, half fov tan, aspect | tilt sin, cos, aim, light | drop z, rx (0: gone), film, puddle | front, dive, landed, time
uniform vec4 uOut, uWalk; uniform vec3 uGround, uFrame; // alpha, flat, pan x (mm), calm | the camera's walk cos, sin, splash time, how far off it is in focus (mm)
varying vec2 v;
${INK}
/** a texture over the map's frame, smooth to the second derivative (a cubic B-spline from four taps) */
vec4 fine(sampler2D t, vec2 q, vec2 s) {
  vec2 u = (q - vec2(0.0, ${(MAP.y0 + MAP.h / 2).toFixed(1)})) / vec2(${MAP.w.toFixed(1)}, ${MAP.h.toFixed(1)}) * s + 0.5 * s - 0.5, f = fract(u); u -= f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f), w1 = 4.0 + 3.0 * f * f * (f - 2.0), w3 = f * f * f, w2 = 6.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (u - 0.5 + w1 / g0) / s, h1 = (u + 1.5 + w3 / g1) / s;
  return (g0.y * (g0.x * texture2D(t, h0) + g1.x * texture2D(t, vec2(h1.x, h0.y))) + g1.y * (g0.x * texture2D(t, vec2(h0.x, h1.y)) + g1.x * texture2D(t, h1))) / 36.0;
}
/** the splash's shadow, smooth in the same way at any blur: seen this close, plain filtering shows the map's own squares */
vec2 shade1(vec2 u, float lod) {
  float s = 512.0 / exp2(lod); u = u * s - 0.5; vec2 f = fract(u); u -= f; vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f), w1 = 4.0 + 3.0 * f * f * (f - 2.0), w3 = f * f * f, w2 = 6.0 - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3, a = (u - 0.5 + w1 / g0) / s, b = (u + 1.5 + w3 / g1) / s;
  return (g0.y * (g0.x * textureLod(tShade, a, lod).rg + g1.x * textureLod(tShade, vec2(b.x, a.y), lod).rg) + g1.y * (g0.x * textureLod(tShade, vec2(a.x, b.y), lod).rg + g1.x * textureLod(tShade, b, lod).rg)) / 36.0;
}
vec2 shade(vec2 u, float lod) { return mix(shade1(u, floor(lod)), shade1(u, floor(lod) + 1.0), fract(lod)); }      // each mip by its own squares: between two of them the edges grow teeth
vec4 pond(vec2 q) { return fine(tPond, q, vec2(${POND.nx.toFixed(1)}, ${POND.ny.toFixed(1)})); }           // x the wave's height, z the cursor's pull
const float LO = ${MAP.lo.toFixed(1)}, SPAN = ${(MAP.hi - MAP.lo).toFixed(1)};
vec3 wet(vec3 n, vec3 rd, vec3 behind, float deep, float row) {    // ink with a surface: what shows through it, and the room on it
  float f = 0.035 + 0.965 * pow(clamp(1.0 + dot(rd, n), 0.0, 1.0), 5.0);
  return vec3(0.007, 0.008, 0.043) + behind * exp(-SOAK * deep) * (1.0 - f) + mirror(reflect(rd, n), row, 0.012) * f;
}
void main() {
  vec3 ro = vec3(uOut.z, uCam.x + uLook.z, uCam.y), rd = normalize(vec3(v.x * uCam.z * uCam.w, uLook.x + v.y * uCam.z * uLook.y, -uLook.y + v.y * uCam.z * uLook.x));
  mat2 walk = mat2(uWalk.x, uWalk.y, -uWalk.y, uWalk.x); ro.xy = walk * ro.xy; rd.xy = walk * rd.xy;
  float mood = uMood.x, t = -ro.z / min(rd.z, -0.012), far = uWalk.w, soft = min(abs(t - far) / far, 6.0);            // soft: how far out of focus
  vec2 q = ro.xy + rd.xy * t; float d0 = length(q);
  // ---- over the paper stands the window, and far off the paper goes under in the dark
  vec3 c = vec3(0.0), dark = c; float gone = 0.0; vec2 dx = dFdx(q), dy = dFdy(q);
  if (mood > 0.0) { dark = night(rd, 0.045, 0.85); gone = mood * max(smoothstep(-0.014, -0.004, rd.z), 1.0 - exp(-max(t - far, 0.0) / 190.0)); }
  if (gone < 0.995) {
  // ---- the paper: its fibres at two scales, raked by the window's light; the touch runs through it as through a drum
  float px0 = log2(max(max(length(dx), length(dy)), 1e-4) * (1.0 + (26.0 + 22.0 * mood) * soft * uLook.w)), sz = log2(float(textureSize(tFibre, 0).x) / 6.0);            // the pixel and the blur (mm), as a mip level
  const mat2 M2 = mat2(0.30, 0.17, -0.17, 0.30);
  vec4 a = textureLod(tFibre, q / 6.0, px0 + sz), b = textureLod(tFibre, M2 * q / 6.0 + 0.37, px0 + sz - 1.54);
  vec2 grain = textureLod(tTooth, q / 30.0, px0 + log2(float(textureSize(tTooth, 0).x) / 30.0)).rg * 2.0 - 1.0;
  vec3 n = vec3((a.rg * 2.0 - 1.0) * mix(1.1, 1.5, uLook.w) + (b.rg * 2.0 - 1.0) * 0.9 * uLook.w + grain * mix(1.5, 0.8, uLook.w), 1.0 + 0.7 * mood + 1.6 * uInk.y);
  float run0 = d0 - 78.0 * pow(uWalk.z, 0.62); n.xy += q / max(d0, 0.1) * run0 * 0.16 * exp(-run0 * run0 / 26.0 - 6.0 * uWalk.z) * step(0.001, uWalk.z) * step(uWalk.z, 0.999); n = normalize(n);
  float cave = 0.80 + 0.40 * mix(0.5, a.b, 0.8), sh = 1.0;
  if (uDrop.y > 0.0) cave *= 1.0 - 0.55 * exp(-max(d0 - uDrop.y * 0.7, 0.0) / 1.6) * smoothstep(9.0, 0.0, uDrop.x - uDrop.y);
  // the splash's shadow: ink stands in the light, and where it is thin the light comes through it blue; a drop gathers it into a point
  vec2 su = (q - uFrame.xy) / uFrame.z; vec3 through = vec3(1.0);
  if (max(abs(su.x), abs(su.y)) < 0.98 && uWalk.z < 1.0) { vec2 S = shade(su * 0.5 + 0.5, clamp((d0 - uDrop.w) * 0.15 + 0.6, 1.0, 4.2)); through = exp(-SOAK * 4.0 * S.r) + vec3(0.10, 0.24, 1.5) * S.g * 9.0 * mood; }
  // the window's light on it: a tall patch crossed by its bars, all well out of focus, the drop in the middle of a pane
  vec2 gq = vec2(dot(q, S2.xy), dot(q, K2.xy)) + vec2(17.0, 24.0), gb = abs(fract(gq / vec2(36.0, 58.0) + 0.5) - 0.5) * vec2(36.0, 58.0), ge = smoothstep(vec2(9.0), vec2(-9.0), abs(gq) - vec2(90.0, 92.0));
  float beam = mix(1.0, ge.x * ge.y, mood) * mix(0.80, smoothstep(0.4, 5.5, gb.x) * smoothstep(0.4, 5.5, gb.y), exp(-max(t - far, 0.0) / 90.0));      // far off its bars run together
  sh *= mix(1.0, 0.10 + 1.02 * beam, uLook.w) * mix(1.0, exp(-d0 * d0 / 5200.0) * (1.0 + 2.5 * uMood.y), mood); float pool = 1.0;
  vec3 lit = (vec3(1.0, 0.945, 0.86) * mix(1.75, 2.1, mood) * max(dot(n, KEY), 0.0) * sh * through + mix(mix(vec3(0.235, 0.245, 0.262), vec3(0.150, 0.178, 0.235), uLook.w), vec3(0.016, 0.024, 0.058), mood) * cave) * (0.9 + 0.12 * (a.a - 0.5));
  // ---- the ink in it: it thins toward the front, gathers at the rim, and runs ahead along single fibres
  c = lit; float late = smoothstep(0.0, 6.0, uInk.x);
  if (d0 < uInk.x + 27.0 + 17.0 * late) {                             // beyond, no ink can have come yet
    float px = max(t * uCam.z * 2.0 / 900.0, 0.02), w = 0.10 + px + 5.0 * soft * uLook.w + 0.22 * late;
    float late2 = late * (1.0 - uInk.y); vec4 P = pond(q); float D = fine(tFront, q, vec2(1024.0, 576.0)).r, T = length(q) + LO + SPAN * D;
    float run = min(uInk.x + P.z * late2 - T, uInk.z - length(q)) + ((a.a - 0.5) * 2.6 + (a.b - 0.5) * 1.3 + (b.a - 0.5) * 1.6) * (0.4 + 0.6 * late);
    float m = smoothstep(-w, w, run), cloud = texture2D(tFront, q.yx * 0.011 + 0.3, 2.5).r - 0.5,
      thick = (0.58 + 0.55 * exp(-max(run - 0.6, 0.0) / 1.4) + 0.8 * (a.a - 0.5) + 0.6 * (b.a - 0.5) + 1.3 * cloud + 0.6 * exp(-dot(q, q) / 260.0)) * mix(0.16, 1.0, smoothstep(-0.1, 2.2, run));
    c = lit * (1.0 - 0.13 * smoothstep(-4.5, -0.3, run) * (1.0 - m)) * exp(-SOAK * max(thick, 0.05) * m);
    c += vec3(1.0, 0.92, 0.80) * 0.30 * m * sh * pow(max(dot(n, normalize(KEY - rd)), 0.0), 26.0);              // still damp
  }
  // ---- the ink on it: the drop, standing on the paper; its edge bulges, its surface carries the waves
  float rim = uDrop.w - d0 * (1.0 + 0.05 * sin(3.0 * atan(q.y, q.x) + 1.0) + 0.02 * sin(7.0 * atan(q.y, q.x))), L = smoothstep(0.0, 0.22, rim);
  if (L > 0.0) {
    vec2 k0 = q * ${NEAR.toFixed(1)} + vec2(0.0, ${MID.toFixed(1)}), Q = q * 21.9, e = vec2(1.1, 0.0), g = vec2(pond(k0 + e).x - pond(k0 - e).x, pond(k0 + e.yx).x - pond(k0 - e.yx).x) * uInk.y;
    float s = uInk.w; vec2 swell = vec2(0.0); for (int i = 0; i < 6; i++) { float k = float(i), an = k * 2.4 + 0.6, fr = 0.055 * pow(1.55, k); vec2 dr = vec2(cos(an), sin(an)); swell += dr * cos(dot(Q, dr) * fr + s * (0.5 + 0.23 * k) + k * 1.7) * pow(0.78, k); }
    float ring = 0.30 * exp(-3.0 * uWalk.z) * sin(d0 * 2.4 - uWalk.z * 40.0) * step(uWalk.z, 0.999) + 0.05 * sin(d0 * 3.1 - s * 2.2) * exp(-d0 * 0.4) * (1.0 - uInk.y) * uOut.w;       // the touch still runs across it
    vec3 nl = normalize(vec3(q / max(d0, 0.3) * (exp(-rim / 0.55) * 0.95 + ring) - g * 2.4 - swell * 0.021 * uOut.w * uInk.y, 1.0));
    c = mix(c, wet(nl, rd, lit, (1.0 - exp(-rim / 0.7)) * uDrop.z + 0.22, 1.0) + vec3(0.003, 0.005, 0.045) * smoothstep(0.3, 2.5, rim) * uInk.y, L);      // the light goes a little way in
  }
  }
  c = mix(c, dark, gone);
  c *= 1.0 - mix(0.34, 0.62, mood) * uLook.w * dot(v, v) * 0.5;
  c = develop(c);
  c = mix(c, uGround, uOut.y);
  vec3 r3 = fract(vec3(gl_FragCoord.xyx) * .1031); r3 += dot(r3, r3.yzx + 33.33);
  gl_FragColor = vec4(c + (fract((r3.x + r3.y) * r3.z) - 0.5) / 160.0, uOut.x);
}`;

export function createInk({ fibre, tooth }) {
  const { nx, ny } = POND, h = new Float32Array(nx * ny), vel = new Float32Array(nx * ny), pull = new Float32Array(nx * ny), half = THREE.DataUtils.toHalfFloat;
  const data = new Uint16Array(nx * ny * 4), pondT = new THREE.DataTexture(data, nx, ny, THREE.RGBAFormat, THREE.HalfFloatType);
  pondT.minFilter = pondT.magFilter = THREE.LinearFilter; pondT.needsUpdate = true;
  const splash = createSplash(), V4 = () => ({ value: new THREE.Vector4() });
  const U = {
    tFront: { value: null }, tFibre: fibre, tTooth: tooth, tPond: { value: pondT }, tShade: { value: splash.shadow }, uCam: V4(), uLook: V4(), uDrop: V4(), uInk: V4(), uOut: V4(), uWalk: V4(), uMood: splash.mood,
    uGround: { value: new THREE.Color() }, uFrame: { value: new THREE.Vector3(...splash.frame) },
  };
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 v; void main() { v = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG });
  const object = new THREE.Group(), paper = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); object.name = 'ink'; paper.frustumCulled = false; paper.renderOrder = 40; object.visible = false;
  object.add(paper, ...splash.meshes); let last = null, busy = 0, due = 0;
  paper.onBeforeRender = (renderer) => { if (last && last.flying) { splash.shade(renderer); renderer.clearDepth(); } };      // a depth of its own: nothing of the page's scene is in this picture
  const eye = new THREE.Vector3(), f = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), vp = new THREE.Matrix4(), view = new THREE.Matrix4();
  const api = {
    object, ready: false,
    async load(renderer) {
      const t = await picture('ink-front'); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; renderer.initTexture(t); U.tFront.value = t;
      try { await splash.warm(renderer); } catch { /* built on first use */ }
      api.ready = true;
    },
    /** lean: the cursor, -1..1 each way, a little behind it: it walks the camera round the splash */
    set(S, { aspect, time = 0, ground, lean = [0, 0], pan = 0, calm = 0 }) {
      const DEG = Math.PI / 180, tilt = (S.tilt + (1.4 + 3.2 * S.walk) * lean[1] * S.light + 0.5 * S.jolt) * DEG, th = Math.tan(S.fov * DEG / 2), d = S.view / 2 / th, walk = S.walk * (S.round + 24 * lean[0] + (calm ? 0 : 1.6 * Math.sin(time * 0.5))) * DEG, cw = Math.cos(walk), sw = Math.sin(walk);
      const s = Math.sin(tilt), c = Math.cos(tilt), px = lerp(pan, 2.2 * lean[0] * (1 - S.walk) * (S.view / 92), S.light) + 0.35 * S.jolt, high = Math.max(S.high, 1.6 - d * c), flying = S.drop || S.t > 0 && S.t < 1;      // it never goes under the paper
      U.uCam.value.set(-d * s, high + d * c, th, aspect); U.uLook.value.set(s, c, S.aim, S.light); U.uWalk.value.set(cw, sw, S.t, d); U.uMood.value.set(S.mood, S.flash, 0, 0);
      U.uDrop.value.set(S.z, S.drop ? R0 * S.fat : 0, S.film, S.puddle); U.uInk.value.set(S.front, S.dive, S.landed, time);
      U.uOut.value.set(S.alpha, S.flat2, px, calm ? 0 : 1); U.uGround.value.copy(ground).convertLinearToSRGB();
      for (const m of splash.meshes) m.visible = false;
      if (flying) {
        eye.set(px, S.aim - d * s, high + d * c).applyAxisAngle(Z, walk); f.set(0, s, -c).applyAxisAngle(Z, walk); up.set(0, c, s).applyAxisAngle(Z, walk); right.crossVectors(f, up);
        view.set(right.x, right.y, right.z, -right.dot(eye), up.x, up.y, up.z, -up.dot(eye), -f.x, -f.y, -f.z, f.dot(eye), 0, 0, 0, 1);
        vp.makePerspective(-th * aspect, th * aspect, th, -th, 1, 1000).multiply(view);
        splash.set(S.t, { vp, eye, turn: walk, lens: [d, 0.05 * S.light, aspect, th], drop: S.drop ? [S.z, R0 * S.fat, R0 * S.flat] : null });
      }
      last = { S, tilt, th, d, aspect, walk, px, high, flying };
    },
    /** the point of the paper under the cursor (mm) */
    under(x, y) {
      if (!last) return null;
      const { S, tilt, th, d, aspect, walk, px, high } = last, s = Math.sin(tilt), c = Math.cos(tilt), dz = -c + y * th * s; if (dz > -0.05) return null;
      const t = (high + d * c) / -dz, a = px + x * th * aspect * t, b = S.aim - d * s + (s + y * th * c) * t; return [a * Math.cos(walk) - b * Math.sin(walk), a * Math.sin(walk) + b * Math.cos(walk)];
    },
    /** the waves (a small grid, a few thousand sums) and the cursor's pull on the ink in the paper, which it keeps */
    stir(dt, at) {
      const cx = POND.w / nx;
      if (at) {
        const cell = (k) => [at[0] * k / cx + nx / 2 - 0.5, (at[1] * k - (k > 1 ? 0 : MID)) / cx + ny / 2 - 0.5];
        const near = ([gx, gy], fn) => { for (let j = Math.max(1, Math.floor(gy - 9)); j < Math.min(ny - 1, gy + 10); j++) for (let i = Math.max(1, Math.floor(gx - 9)); i < Math.min(nx - 1, gx + 10); i++) fn(j * nx + i, (i - gx) ** 2 + (j - gy) ** 2); };
        const g = cell(NEAR), mv = api._at ? Math.hypot(g[0] - api._at[0], g[1] - api._at[1]) : 0; if (mv > 0.02) busy = 4;
        near(g, (k, r2) => { h[k] -= Math.min(mv, 3) * 0.085 * Math.exp(-r2 / 9); });
        near(cell(1), (k, r2) => { const to = 17 * Math.exp(-r2 / 22); if (to > pull[k]) pull[k] += (to - pull[k]) * (1 - Math.exp(-2.4 * dt)); });
        api._at = g;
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
