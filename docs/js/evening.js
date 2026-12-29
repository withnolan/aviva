// evening.js: s13b's set, photographed: a brass waste paper basket on the parquet, in the last sun through a tall window (work/render/bin.py has
// the same numbers). Four pictures: the room with the basket's shadow in it, in the sun and without it (which shows wherever something live
// stands in that light), and the basket's far and near half, which close round whatever has been thrown in (paper/cleanup.js).
//
//   const eve = createEvening({ paper, lone }); scene.add(eve.object); await eve.load(renderer);  eve.set({ fade, ground, bodies });
//
// It stands in the world, its floor at y = 0. The live paper gets the same light: the window's panes and the shade of the rods (glsl.js paperCookie).
import * as THREE from 'three';
import { plateView, picture, surface, shadowedMaterial, poolUniforms, windowLight } from './photo.js';

// bin.py: the camera that took the pictures (as a shot for choreo.js, and as an eye), its frame, the wall, the light, and the basket
export const EVENING = { x: -0.06, y: 0.20, z: 0, dist: 1.24, pitch: -14, yaw: 0, sx: 50, sy: 50 };
const VIEW = { eye: [-0.06, 0.49998, 1.20317], pitch: -14, x: 0.66, bottom: -0.36, top: 0.30 }, WALL = -0.95, CROP = new THREE.Vector4(0.56, 0.27, 0.20, 0.44);
const POOL = poolUniforms({ sun: { x: 0.8408, y: 0.3003, z: -0.4504 }, pool: { o: [1.55, -1.06], u: [-4.2, 2.25], w: [0, 0.92], nu: 6, nw: 3, bar: 0.03 } }); POOL.B.x *= 2.2;
const BASKET = { at: new THREE.Vector3(0.2, 0, -0.06), r0: 0.1204, r1: 0.14, h: 0.29, front: -0.203 }, BALLS = 24;
const PARS = `uniform sampler2D tSun, tShade; uniform float uFade; uniform vec3 uGroundS; uniform vec4 uBall[${BALLS}];`;
const BODY = /* glsl */`
  vec2 uv = vPl.xy / vPl.w * 0.5 + 0.5; float open = 1.0;
  for (int i = 0; i < ${BALLS}; i++) { if (uBall[i].w == 0.0) break; vec3 d = uBall[i].xyz - vW; float l = dot(d, d) + 1e-6; open *= 1.0 - 0.85 * clamp(max(d.y, 0.0) / sqrt(l) * uBall[i].w * uBall[i].w / l, 0.0, 1.0); }      // the sky each thing on the floor hides
  vec3 A = texture2D(tShade, uv).rgb, L = texture2D(tSun, uv).rgb; A *= A; L *= L;
  vec2 e = smoothstep(vec2(0.0), vec2(0.04), uv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - uv);      // past the picture's edge: the shade goes on
  vec3 c = mix(uGroundS, sqrt(A * open + max(L - A, 0.0) * e.x * e.y * getShadowMask()), uFade);`;

export function createEvening({ paper, lone }) {
  const U = { uPV: { value: plateView(VIEW) }, tSun: { value: null }, tShade: { value: null }, uFade: { value: 0 }, uGroundS: { value: new THREE.Color() }, uBall: { value: Array.from({ length: BALLS }, () => new THREE.Vector4()) } };
  const mat = shadowedMaterial('evening', U, PARS, BODY); mat.depthWrite = false;
  const room = surface(mat, [[[-4, 0, 1.4], [4, 0, 1.4]], [[-4, 0, WALL], [4, 0, WALL]]], [[[-4, 0, WALL], [4, 0, WALL]], [[-4, 4, WALL], [4, 4, WALL]]]);
  room.geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  room.receiveShadow = true; room.renderOrder = -10;
  const object = new THREE.Group(); object.name = 'evening'; object.visible = false; object.add(room);
  // the basket's halves, each on its own half of the wall: the far one under everything live, the near one over what is behind it
  const { at, r0, r1, h, front } = BASKET, k = (r1 - r0) / h, y0 = -0.006, y1 = h + 0.014, R = (y) => r0 + k * y + 0.006;
  const half = (near) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(R(y1), R(y0), y1 - y0, 48, 1, true, front + (near ? -Math.PI / 2 : Math.PI / 2), Math.PI), new THREE.ShaderMaterial({
      uniforms: { uPV: U.uPV, uFade: U.uFade, t: { value: null }, uCrop: { value: CROP } }, side: THREE.DoubleSide, transparent: near, depthTest: near, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,      // the canvas itself stays opaque
      vertexShader: 'uniform mat4 uPV; varying vec4 vPl; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vPl = uPV * w; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform sampler2D t; uniform vec4 uCrop; uniform float uFade; varying vec4 vPl; void main() { vec4 c = texture2D(t, (vPl.xy / vPl.w * 0.5 + 0.5 - uCrop.xy) / uCrop.zw); gl_FragColor = vec4(c.rgb, c.a * uFade); }',
    }));
    m.position.copy(at); m.position.y = (y0 + y1) / 2; m.frustumCulled = false; m.renderOrder = near ? 1 : -9; object.add(m); return m;
  };
  const far = half(false), near = half(true), sh = paper && paper.shared; let lit = false;
  const api = {
    object, ready: false,
    async load(renderer) {
      const T = await Promise.all(['evening-sun', 'evening-shade', 'bin-far', 'bin-near'].map(picture));
      for (const t of T) { renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); }
      [U.tSun.value, U.tShade.value, far.material.uniforms.t.value, near.material.uniforms.t.value] = T; api.ready = true;
    },
    /** bodies: what lies about ({ p, K: { r } }), for the shade each casts on the floor under it; lit: this set's window falls on the live paper */
    set({ fade, ground, bodies = [] }) {
      const on = object.visible && !!sh;
      if (on || lit) { windowLight(sh, POOL, on ? 1 : 0); lone.uniforms.uCookO.value.copy(sh.uCookO.value); sh.uBin.value.set(at.x, at.y, at.z, on ? 1 : 0); lit = on; }
      if (!on) return;
      U.uFade.value = fade; U.uGroundS.value.copy(ground).convertLinearToSRGB();
      U.uBall.value.forEach((b, i) => { const o = bodies[i]; if (o) b.set(o.p.x, o.p.y, o.p.z, o.K.shade); else b.w = 0; });
    },
  };
  return api;
}
