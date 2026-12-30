// vault.js: s07b, what it knew is confidential: the wall behind the shredder, safe-deposit boxes from edge to edge (work/render/vault.py has the same numbers), photographed
// twice: by a lamp high over the middle, and by a torch, which shows only where the cursor points. One box stands open.
//
//   const vault = createVault(); scene.add(vault.object); await vault.load(renderer);
//   vault.set({ aspect, rise, body, at, torch, fade, ground });      // rise: how far the wall has moved up (tangents); body: [the machine's middle (tangents), how much its fall hides]; at: the cursor (-1..1, y up)
import * as THREE from 'three';
import { picture } from './photo.js';

const FRAME = { x: 0.66, y: 0.34 }, H = 0.268;                                 // vault.py: its frame as tangents; half the window (the camera's 30 degrees)

export function createVault() {
  const U = { tRoom: { value: null }, tTorch: { value: null }, uWin: { value: new THREE.Vector4(1, 0.5, 0, 0) }, uTorch: { value: new THREE.Vector3() }, uBody: { value: new THREE.Vector2() }, uFade: { value: 0 }, uGroundS: { value: new THREE.Color() } };
  const object = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: U,
    vertexShader: 'varying vec2 n; void main() { n = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
    fragmentShader: /* glsl */`
uniform sampler2D tRoom, tTorch; uniform vec4 uWin; uniform vec3 uTorch, uGroundS; uniform vec2 uBody; uniform float uFade; varying vec2 n;
float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z) - 0.5; }
void main() {
  vec2 t = n * uWin.xy + uWin.zw, w = t - uWin.zw, st = t / vec2(${(2 * FRAME.x).toFixed(2)}, ${(2 * FRAME.y).toFixed(2)}) + 0.5; vec3 a = texture2D(tRoom, st).rgb, b = texture2D(tTorch, st).rgb;
  // the machine and what falls out of it stand in the lamp's light
  float x = abs(w.x), box = smoothstep(0.30, 0.13, x) * smoothstep(-0.13, 0.02, w.y - uBody.x + 0.06) * smoothstep(0.10, -0.02, w.y - uBody.x), fall = uBody.y * smoothstep(0.26, 0.08, x) * smoothstep(0.02, -0.08, w.y - uBody.x);
  vec2 d = (n - uTorch.xy) * vec2(uWin.x / uWin.y, 1.0); float r = dot(d, d), m = uTorch.z * (exp(-r * 9.0) + 0.16 * exp(-r * 1.6));
  // darker towards the edges, and where the words are
  float edge = 1.0 - 0.62 * smoothstep(0.20, 0.62, length(w * vec2(1.0, 1.25))) - 0.30 * smoothstep(-0.20, -0.36, w.x) * smoothstep(0.17, 0.06, abs(w.y - 0.02));
  vec3 c = sqrt(a * a * edge * (1.0 - 0.62 * max(box, fall)) + b * b * m);
  gl_FragColor = vec4(mix(uGroundS, c, uFade) + grain(gl_FragCoord.xy) / 170.0, 1.0);
}` }));
  object.name = 'vault'; object.frustumCulled = false; object.renderOrder = -10; object.visible = false;
  return {
    object, ready: false,
    async load(renderer) { const T = await Promise.all(['vault', 'vault-torch'].map(picture)); for (const t of T) { renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); } [U.tRoom.value, U.tTorch.value] = T; this.ready = true; },
    set({ aspect, rise, body, at, torch, fade, ground }) {
      const h = Math.min(H, (FRAME.x - 0.008) / aspect); U.uWin.value.set(h * aspect, h, 0.006 * at[0] * torch, -rise); U.uTorch.value.set(at[0], at[1], torch); U.uBody.value.set(body[0], body[1]); U.uFade.value = fade; U.uGroundS.value.copy(ground).convertLinearToSRGB();
    },
  };
}
