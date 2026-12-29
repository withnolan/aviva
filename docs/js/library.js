// library.js: s13, the research: the paper's pages on a library desk at night, a photograph (work/render/library.py), seen through the gap between
// two white pages of the site. A reading glass lies on it, a dome of polished glass that enlarges what is under it: it follows the cursor;
// left alone, it goes from one line worth reading to the next.
//
//   const L = createLibrary(); scene.add(L.object); await L.load(renderer);
//   L.step(dt, at);                 // at: the cursor in the window (0..1, y down), or null: nobody is pointing
//   L.set({ aspect, drift: [x, y], ground, fade }); L.busy
import * as THREE from 'three';
import { picture } from './photo.js';
import { clamp } from './util.js';

const FRAME = { x: 0.29, y: 0.124 }, H = 0.1195, W = 0.283;                            // library.py: its frame as tangents; the window's half height, and the half width it must hold
const R = 0.046;                                                                       // the glass
// lines worth reading (tangents from the middle): which of the two is the output; the reviewer; the answer; a feature; write to us; a bit long
const STOPS = [[-0.1272, -0.0255], [0.0704, 0.0102], [0.0621, -0.0126], [0.2009, 0.0255], [-0.1670, -0.0805], [-0.0800, -0.0479]], STAY = 4.6;

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D tDesk; uniform vec4 uWin; uniform vec3 uLens, uGroundS; uniform float uFade; varying vec2 n;      // the frame now: middle, half its size; the glass: where, how much it is there
const float R = ${R.toFixed(4)};
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 desk(vec2 t) { return texture2D(tDesk, t / vec2(${(2 * FRAME.x).toFixed(3)}, ${(2 * FRAME.y).toFixed(3)}) + 0.5).rgb; }
void main() {
  vec2 t = uWin.xy + n * uWin.zw, d = t - uLens.xy; float r = length(d) / R, px = fwidth(r); vec3 c = desk(t);
  // its shadow on the paper, away from the lamp, and in the shadow the light it has gathered
  vec2 q = (d - vec2(0.010, -0.0085)) / R; float s = length(q); c *= 1.0 - uLens.z * (0.50 * smoothstep(1.16, 0.72, s) + 0.30 * smoothstep(1.10, 0.98, r));
  vec2 e = (d - vec2(0.0400, -0.0335)) / R; c += uLens.z * c * vec3(1.0, 0.86, 0.62) * 0.55 * exp(-dot(e, e) * 12.0);
  if (r < 1.0 + px) {
    // a dome lying flat on the print: twice as large, nearly to the rim, where it all bends away; the colours part a little there
    float k = 0.50 + 0.10 * r * r + 0.62 * pow(r, 7.0), a = 0.010 * r * r * r; vec3 g; vec2 o = uLens.xy;
    vec2 w = vec2(0.00016, 0.0); vec3 m = desk(o + d * k), blur = 0.25 * (desk(o + d * k + w) + desk(o + d * k - w) + desk(o + d * k + w.yx) + desk(o + d * k - w.yx));
    g = vec3(desk(o + d * (k + a)).r, m.g, desk(o + d * (k - a)).b) + 0.85 * (m - blur) * (1.0 - r * r);          // and the print a little crisper
    vec3 N = vec3(d / R, sqrt(max(0.0, 1.0 - r * r)));
    g = g * g * mix(1.06, 1.0, r) + 0.02;                                                                       // more contrast than the desk: this is for reading
    g = g * mix(1.0, 0.52, smoothstep(0.62, 0.99, r)) + vec3(0.02, 0.05, 0.04) * smoothstep(0.7, 1.0, r);        // it gathers light in the middle and loses it at the rim
    vec2 h = N.xy - vec2(-0.50, 0.55), f = N.xy - vec2(0.60, -0.62);                                             // the lamp in it, and again on the far side, from inside
    g += vec3(1.0, 0.90, 0.74) * (0.92 * smoothstep(0.155, 0.110, length(h * vec2(1.0, 1.35))) + 0.42 * exp(-dot(f, f) * 26.0)) + vec3(0.55, 0.66, 0.62) * 0.35 * smoothstep(0.90, 0.985, r) * (0.4 + 0.6 * N.y);
    g = mix(g, vec3(0.05, 0.09, 0.075), 0.75 * smoothstep(0.968, 0.992, r));
    c = mix(c, g, uLens.z * smoothstep(1.0 + px, 1.0 - px, r));
  }
  gl_FragColor = vec4(mix(uGroundS, c, uFade) + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1.0);
}`;

export function createLibrary() {
  const U = { tDesk: { value: null }, uWin: { value: new THREE.Vector4(0, 0, 1, 1) }, uLens: { value: new THREE.Vector3(...STOPS[0], 1) }, uGroundS: { value: new THREE.Color() }, uFade: { value: 1 } };
  const object = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: U, fragmentShader: FRAG,
    vertexShader: 'varying vec2 n; void main() { n = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }' }));
  object.name = 'library'; object.frustumCulled = false; object.renderOrder = -10; object.visible = false;
  const at = [...STOPS[0]], vel = [0, 0]; let stop = 0, wait = 0, h = H, aspect = 2;
  const api = {
    object, ready: false, busy: false,
    async load(renderer) { const t = await picture('library'); t.anisotropy = 8; renderer.initTexture(t); U.tDesk.value = t; api.ready = true; },
    step(dt, P) {
      dt = Math.min(dt, 0.05); const w = U.uWin.value; let to = STOPS[stop];
      if (P) { to = [w.x + (2 * P[0] - 1) * w.z, w.y + (1 - 2 * P[1]) * w.w]; wait = -2.5; } else if ((wait += dt) > STAY) { wait = 0; stop = (stop + 1) % STOPS.length; }
      let far = 0; const f = P ? 13 : 2.6;                                               // at the cursor at once, by itself slowly
      for (let i = 0; i < 2; i++) { const lim = (i ? h : h * aspect) - R * 0.5, g = clamp(to[i], -lim, lim); for (let k = 0; k < 4; k++) { vel[i] += (f * f * (g - at[i]) - 2 * f * vel[i]) * dt / 4; at[i] += vel[i] * dt / 4; } far = Math.max(far, Math.abs(g - at[i]), 0.1 * Math.abs(vel[i])); }
      U.uLens.value.set(at[0], at[1], 1); api.busy = far > 0.00004 || !P;
    },
    set({ aspect: a, drift = [0, 0], ground, fade = 1 }) { aspect = a; h = Math.min(H, W / a); U.uWin.value.set(0.006 * drift[0], 0.004 * drift[1], h * a, h); U.uGroundS.value.copy(ground).convertLinearToSRGB(); U.uFade.value = fade; },
  };
  return api;
}
