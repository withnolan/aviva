// evening.js: s13b's set, the room of the opening at the end of the day (work/render/hero.py --cam=bin). Two pictures: with the
// last sun on the floor and without it, which shows wherever the bin or something falling into it stands in that light.
//
//   const eve = createEvening(); scene.add(eve.object); await eve.load(renderer);  eve.set({ fade, ground });
//
// It stands in the world: its floor is the studio's, where the cleanup stands (paper/cleanup.js).
import * as THREE from 'three';
import { plateView, picture, surface, shadowedMaterial } from './photo.js';

// hero.py: the camera that took the pictures (as a shot for choreo.js, and as an eye), its frame, and the wall
export const EVENING = { x: -0.06, y: 0.17, z: 0, dist: 1.6, pitch: -14, yaw: 0, sx: 50, sy: 50 };
const VIEW = { eye: [-0.06, 0.55708, 1.55247], pitch: -14, x: 0.66, bottom: -0.38, top: 0.275 }, WALL = -0.95;
const PARS = 'uniform sampler2D tSun, tShade; uniform float uFade; uniform vec3 uGroundS;';
const BODY = /* glsl */`
  vec2 uv = vPl.xy / vPl.w * 0.5 + 0.5;
  vec3 A = texture2D(tShade, uv).rgb, L = texture2D(tSun, uv).rgb;
  vec2 e = smoothstep(vec2(0.0), vec2(0.04), uv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - uv);      // past the picture's edge: the shade goes on
  vec3 c = mix(uGroundS, sqrt(mix(A * A, L * L, e.x * e.y * getShadowMask())), uFade);`;

export function createEvening() {
  const U = { uPV: { value: plateView(VIEW) }, tSun: { value: null }, tShade: { value: null }, uFade: { value: 0 }, uGroundS: { value: new THREE.Color() } };
  const mat = shadowedMaterial('evening', U, PARS, BODY); mat.depthWrite = false;
  const room = surface(mat, [[[-4, 0, 1.4], [4, 0, 1.4]], [[-4, 0, WALL], [4, 0, WALL]]], [[[-4, 0, WALL], [4, 0, WALL]], [[-4, 4, WALL], [4, 4, WALL]]]);
  room.geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  room.receiveShadow = true; room.renderOrder = -10;
  const object = new THREE.Group(); object.name = 'evening'; object.visible = false; object.add(room);
  const api = {
    object, ready: false,
    async load(renderer) {
      const T = await Promise.all(['evening-sun', 'evening-shade'].map(picture));
      for (const t of T) { renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); }
      [U.tSun.value, U.tShade.value] = T; api.ready = true;
    },
    set({ fade, ground }) { U.uFade.value = fade; U.uGroundS.value.copy(ground).convertLinearToSRGB(); },
  };
  return api;
}
