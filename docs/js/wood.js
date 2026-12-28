// wood.js: s14's birch wood at sunrise (work/render/forest.py): three layers of one picture, which the cursor parts a little (the far
// wood with the ground and the sky, the trees in the middle, and the nearest ones, which stand in front of the sheet). The sun comes
// up with the scroll: its light spreads out from between the trunks, and its rays (rays.py) fan out and shimmer.
//
//   const wood = createWood(); scene.add(wood.object); await wood.load(renderer);
//   wood.object: put it at the camera, with its quaternion.  wood.set({ aspect, tan, dawn, time, px, py, fade, ground });     // dawn, fade 0..1
import * as THREE from 'three';
import { picture } from './photo.js';

// forest.py: the picture's frame as tangents (x either way, bottom, top) and where the sun stands in it
const FRAME = { x: 0.62, bottom: -0.30, top: 0.30 }, AT = [0.591, 0.618];
/** the way to the sun from the camera: x and y at depth 1 */
export const SUN = [FRAME.x * (2 * AT[0] - 1), FRAME.bottom + (FRAME.top - FRAME.bottom) * AT[1]];
const VERT = 'uniform vec4 uView; varying vec2 st; varying vec2 vN; void main() { vN = position.xy; st = (position.xy * uView.xy - vec2(' + -FRAME.x.toFixed(3) + ', ' + FRAME.bottom.toFixed(3) + ')) / vec2(' + (2 * FRAME.x).toFixed(3) + ', ' + (FRAME.top - FRAME.bottom).toFixed(3) + '); gl_Position = vec4(position.xy, uZ, 1.0); }';
const DAWN = /* glsl */`
uniform vec2 uCur; uniform vec4 uLit; uniform vec3 uGroundS; varying vec2 st; varying vec2 vN;      // uLit: dawn, time, fade, -
const vec2 SUN = vec2(${AT}), ASP = vec2(${((2 * FRAME.x) / (FRAME.top - FRAME.bottom)).toFixed(3)}, 1.0);
/** before the sun: the same wood, blue and dim; the light reaches the places near it first */
vec3 dawn(vec3 c, float extra) {
  float k = smoothstep(0.0, 1.0, uLit.x * 2.1 - extra - 0.9 * length((st - SUN) * ASP));
  vec3 n = vec3(dot(c, vec3(0.35, 0.45, 0.2))) * vec3(0.42, 0.58, 1.0);
  return mix(mix(n, c * vec3(0.45, 0.6, 0.95), 0.45) * 0.62, c, k);
}
float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z) - 0.5; }
`;

export function createWood() {
  const U = { uView: { value: new THREE.Vector4(1, 1, 0, 0) }, uCur: { value: new THREE.Vector2() }, uLit: { value: new THREE.Vector4() }, uGroundS: { value: new THREE.Color() } };
  const T = { tFar: { value: null }, tMid: { value: null }, tRays: { value: null } }, N = { tNear: { value: null } };
  const quad = (z, uniforms, opt, frag) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...opt, uniforms: { ...U, ...uniforms }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VERT.replace('uZ', z), fragmentShader: DAWN + frag }));
    m.frustumCulled = false; return m;
  };
  const back = quad('0.9999', T, {}, /* glsl */`
uniform sampler2D tFar, tMid, tRays;
void main() {
  vec3 c = dawn(texture2D(tFar, st + uCur * 0.0015).rgb, 0.0);
  vec4 m = texture2D(tMid, st + uCur * 0.0065); c = mix(c, dawn(m.rgb, 0.15), m.a);
  vec2 d = (st + uCur * 0.0015 - SUN) * ASP; float r = length(d), a = atan(d.y, d.x) / 6.28319;
  // two copies of the fan, turning against each other by a hair: the rays come and go as the leaves move
  float fan = texture2D(tRays, vec2(a + 0.0035 * sin(uLit.y * 0.23), 0.5)).r * (0.62 + 0.38 * texture2D(tRays, vec2(-a * 0.5 + 0.004 * uLit.y, 0.5)).r);
  float up = smoothstep(0.15, 1.0, uLit.x);
  c += vec3(1.0, 0.70, 0.40) * fan * up * 0.46 * (1.0 - exp(-r * 9.0)) * exp(-r * 1.9);
  c += vec3(1.0, 0.72, 0.42) * up * 0.10 * exp(-r * 5.0);
  gl_FragColor = vec4(mix(uGroundS, c, uLit.z) + grain(gl_FragCoord.xy) / 150.0, 1.0);
}`);
  const near = quad('-1.0', N, { transparent: true }, 'uniform sampler2D tNear; void main() { vec4 c = texture2D(tNear, st + uCur * 0.02); gl_FragColor = vec4(dawn(c.rgb, 0.3), c.a * uLit.z); }');
  back.renderOrder = -10; near.renderOrder = 30;                                   // in front of the plane as it leaves
  const object = new THREE.Group(); object.name = 'wood'; object.visible = false; object.add(back, near);
  const api = {
    object, ready: false,
    async load(renderer) {
      const P = await Promise.all(['far', 'mid', 'near', 'rays'].map((n) => picture('wood-' + n)));
      P[3].wrapS = THREE.RepeatWrapping;
      for (const t of P) { renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); }
      [T.tFar.value, T.tMid.value, N.tNear.value, T.tRays.value] = P; api.ready = true;
    },
    set({ aspect, tan, dawn, time, px, py, fade, ground }) {
      U.uView.value.set(tan * aspect, tan, 0, 0); U.uLit.value.set(dawn, time, fade, 0); U.uCur.value.set(px, py); U.uGroundS.value.copy(ground).convertLinearToSRGB();
    },
  };
  return api;
}
