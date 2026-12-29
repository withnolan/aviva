// theatre.js: the stage of s08 and s09 (work/render/theatre.py): a velvet curtain and old boards, photographed before the show and once
// more fully lit; the second picture shows only where the follow spot points, so the light moves over real folds and planks.
//
//   const hall = createTheatre(); scene.add(hall.object); await hall.load(renderer);
//   hall.set({ aspect, tan, x, width, spot, px, fade, ground });     // x, width: tangents from the middle; spot, fade 0..1
import * as THREE from 'three';
import { picture } from './photo.js';

const FRAME = { x: 0.62, y: 0.29 }, HEM = -0.109;             // theatre.py: the picture's frame, and where the curtain meets the boards (tangents)

export function createTheatre() {
  const U = { tDim: { value: null }, tLit: { value: null }, uView: { value: new THREE.Vector3() }, uLens: { value: new THREE.Vector3(1, 0, 0) }, uSpot: { value: new THREE.Vector3() }, uFade: { value: 0 }, uGroundS: { value: new THREE.Color() } };
  const object = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false, uniforms: U,
    vertexShader: 'uniform vec3 uView, uLens; varying vec2 t; void main() { t = (position.xy * uLens.x + uLens.yz) * uView.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
    fragmentShader: /* glsl */`
uniform sampler2D tDim, tLit; uniform vec3 uView, uSpot, uGroundS; uniform float uFade; varying vec2 t;
float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z) - 0.5; }
void main() {
  vec2 st = vec2(t.x + uView.z, t.y) / vec2(${(2 * FRAME.x).toFixed(2)}, ${(2 * FRAME.y).toFixed(2)}) + 0.5;
  vec3 a = texture2D(tDim, st).rgb, b = texture2D(tLit, st).rgb;
  // a pool on the boards, and the light it throws up the folds behind
  float dx = (t.x - uSpot.x) / uSpot.y, dy = t.y - ${HEM.toFixed(3)};
  float m = dy < 0.0 ? exp(-dx * dx - pow(dy + 0.050, 2.0) / 0.0022) : exp(-dx * dx * 0.55 - 1.14 - dy * 2.2);
  vec3 c = sqrt(a * a * (1.0 - 0.35 * uSpot.z) + b * b * m * uSpot.z * 1.5);
  gl_FragColor = vec4(mix(uGroundS, c, uFade) + grain(gl_FragCoord.xy) / 150.0, 1.0);
}`,
  }));
  object.name = 'theatre'; object.visible = false; object.frustumCulled = false; object.renderOrder = -10;
  const api = {
    object, ready: false,
    async load(renderer) {
      const T = await Promise.all(['theatre-dim', 'theatre-lit'].map(picture));
      for (const t of T) { renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); }
      [U.tDim.value, U.tLit.value] = T; api.ready = true;
    },
    set({ aspect, tan, x, width, spot, px, fade, ground, lens = [1, 0, 0] }) { U.uLens.value.fromArray(lens); U.uView.value.set(tan * aspect, tan, 0.004 * px); U.uSpot.value.set(x, width, spot); U.uFade.value = fade; U.uGroundS.value.copy(ground).convertLinearToSRGB(); },
  };
  return api;
}
