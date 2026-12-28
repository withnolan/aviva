// desk.js: s03's desk at night, photographed from the writer's chair (work/render/desk.py) and laid under the live sheet as its own
// plane. Three pictures: with the lamp, without it (it shows wherever a live thing, the pencil, a sheet landing or a crumpled one
// rolling off, stands in the lamp's light) and under the blacklight, which also brings out what is written on the desk.
//
//   const desk = createDesk(); scene.add(desk.object); await desk.load(renderer);
//   desk.set({ lamp, uv, fade, sheet, ground });      // 0..1 each; sheet: how flat the live one lies on it (its contact shadow)
//
// Its frame is the lying sheet's: the origin its centre, x right, y up the page, z up from the desk.
import * as THREE from 'three';
import { plateView, picture, surface, shadowedMaterial } from './photo.js';

// desk.py: the eyes of the two shots (the sheet at (50, 59) and, in the coda, (58, 58) % of the screen) and their frame
const FRAME = { pitch: 35, x: 0.62, bottom: -0.29, top: 0.29 }, EYE = [0, -0.73996, 1.17328], EYE_UV = [-0.11011, -0.72785, 1.14051];
const PARS = 'uniform sampler2D tLamp, tShade, tUV; uniform mat4 uPVu; uniform vec4 uLit; uniform vec3 uGroundS;';   // uLit: lamp, uv, fade in, contact
const BODY = /* glsl */`
  vec4 pu = uPVu * vec4(vS, 1.0);
  vec2 uv = vPl.xy / vPl.w * 0.5 + 0.5, uw = pu.xy / pu.w * 0.5 + 0.5;
  vec3 A = texture2D(tShade, uv).rgb, L = texture2D(tLamp, uv).rgb;
  vec3 c = sqrt(mix(A * A, L * L, uLit.x * getShadowMask()));
  vec2 q = abs(vS.xy) - vec2(0.105, 0.1485); float d = max(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), 0.0);
  c *= 1.0 - uLit.w * (0.42 * exp(-d / 0.0022) + 0.16 * exp(-d / 0.012));        // the edge of the sheet that lies on it
  c = mix(c, texture2D(tUV, uw).rgb, uLit.y);
  c = mix(uGroundS, c, uLit.z);`;

export function createDesk() {
  const U = { uPV: { value: plateView({ ...FRAME, eye: EYE }) }, uPVu: { value: plateView({ ...FRAME, eye: EYE_UV }) }, tLamp: { value: null }, tShade: { value: null }, tUV: { value: null },
    uLit: { value: new THREE.Vector4() }, uGroundS: { value: new THREE.Color() } };
  const mat = shadowedMaterial('desk', U, PARS, BODY); mat.depthWrite = false;           // a background: a sheet leaving it never sinks into it
  const Z = -0.0006, top = surface(mat, [[[-3, 2.2, Z], [3, 2.2, Z]], [[-3, -0.72, Z], [3, -0.72, Z]]]);
  top.geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); top.receiveShadow = true; top.renderOrder = -10;
  const object = new THREE.Group(); object.name = 'desk'; object.visible = false; object.add(top);
  const api = {
    object, ready: false,
    async load(renderer) {
      const T = await Promise.all(['desk-lamp', 'desk-shade', 'desk-uv'].map(picture));
      for (const t of T) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); }      // always seen at about their own size: smaller copies would only soften them
      [U.tLamp.value, U.tShade.value, U.tUV.value] = T; api.ready = true;
    },
    set({ lamp, uv, fade, sheet, ground }) { U.uLit.value.set(lamp, uv, fade, sheet * (1 - uv)); U.uGroundS.value.copy(ground).convertLinearToSRGB(); },
  };
  return api;
}
