// photo.js: rendered photographs inside the live scene (work/render/*.py, Blender Cycles). A picture is projected back from
// the eye that took it onto simple surfaces standing where its subjects stood: from that eye it is the photograph, and the
// camera can move around it. Used by gallery.js (s01), bench.js (s02) and desk.js (s03).
import * as THREE from 'three';
import { paperShadowChunk } from './paper/material.js';
import { fileTexture } from './paper/textures.js';

const DEG = Math.PI / 180;
const GRAIN = 'float photoGrain(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n';   // hides the bands in dark gradients

/** the matrix of the camera that took a picture: eye (m), pitch (deg), its frame as tangents (left/right x, bottom, top) */
export function plateView({ eye, pitch = 0, x, bottom, top }) {
  const n = 0.05, P = new THREE.Matrix4().makePerspective(-x * n, x * n, top * n, bottom * n, n, 50);
  return P.multiply(new THREE.Matrix4().makeRotationX(pitch * DEG).setPosition(...eye).invert());
}

/** the pool of window light on a set's floor, for the live sheets (glsl.js paperCookie): { sun: towards it, pool: { o, u, w: its corner and sides on
 *  the floor (x, z), nu, nw: the panes, bar: the bars' width } } */
export function poolUniforms(P) {
  const [ux, uz] = P.pool.u, [wx, wz] = P.pool.w, det = ux * wz - wx * uz;
  return {
    O: new THREE.Vector4(P.pool.o[0], P.pool.o[1], 0.02, 0),
    M: new THREE.Vector4(wz / det, -wx / det, -uz / det, ux / det),
    N: new THREE.Vector4(P.pool.nu, P.pool.nw, P.sun.x / P.sun.y, P.sun.z / P.sun.y),
    B: new THREE.Vector2(P.pool.bar / Math.hypot(ux, uz) / 2, P.pool.bar / Math.hypot(wx, wz) / 2),
  };
}
/** that light on every live sheet (the paper's shared uniforms), k 0..1 */
export function windowLight(sh, pool, k) { sh.uCookO.value.copy(pool.O).w = k; sh.uCookM.value.copy(pool.M); sh.uCookN.value.copy(pool.N); sh.uCookB.value.copy(pool.B); }

/** a picture from assets/sets/; its display values go straight to the canvas */
export const picture = (name) => fileTexture('assets/sets/' + name + '.webp').then((t) => {
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4;
  return t;
});

/** a surface with vertices in the set's own frame: strips of quads given as rows of [left, right] corners */
export function surface(mat, ...strips) {
  const v = [], ix = [];
  for (const rows of strips) rows.forEach((r, i) => { const k = v.length / 3; v.push(...r[0], ...r[1]); if (i) ix.push(k - 2, k - 1, k + 1, k - 2, k + 1, k); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
}

/** an opaque photograph on which the live sheets cast their shadows (the key light's shadow map, getShadowMask()): `body`
 *  computes `c`, display values, from its own uniforms; vW = the point in the world, vS = in the set's frame; vert: more for
 *  the vertex shader (declarations, code) */
export function shadowedMaterial(name, uniforms, pars, body, world = false, vert = ['', '']) {
  const mat = new THREE.ShadowMaterial({ transparent: false, toneMapped: false, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, { uShadowK: { value: 1 } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform mat4 uPV; varying vec4 vPl; varying vec3 vW, vS;${vert[0]}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>\nvS = position; vW = (modelMatrix * vec4(position, 1.0)).xyz; vPl = uPV * vec4(${world ? 'vW' : 'vS'}, 1.0);${vert[1]}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uShadowK; varying vec4 vPl; varying vec3 vW, vS;\n${GRAIN}${pars}`)
      .replace('#include <shadowmap_pars_fragment>', paperShadowChunk())
      .replace(/gl_FragColor = vec4\( color[^;]*;/, body + '\n  gl_FragColor = vec4(c + (photoGrain(gl_FragCoord.xy) - 0.5) / 160.0, 1.0);')
      .replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '');
  };
  mat.customProgramCacheKey = () => 'aviva-photo-' + name;
  return mat;
}

/** a cut-out taken twice: in the set's own light (key, with the alpha) and by a lamp alone, which shows only near the
 *  visitor's cursor. `shared`: uPV, uLit (key 0..1, fade in from the ground 0..1), uLamp (x, y px, 1 / r², strength), uGroundS.
 *  crop: the picture's rectangle in the plate (x, y from the bottom, w, h). glsl: more to do to `col` (at = the point, m) */
export function photoMaterial(shared, { crop = [0, 0, 1, 1], cutout = false, pars = '', glsl = '', uniforms = {} } = {}) {
  return new THREE.ShaderMaterial({
    transparent: cutout, depthWrite: !cutout, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { ...shared, tKey: { value: null }, tLamp: { value: null }, uCrop: { value: new THREE.Vector4(...crop) }, ...uniforms },
    vertexShader: 'uniform mat4 uPV; varying vec4 vPl; varying vec3 at; void main() { at = position; vPl = uPV * vec4(position, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
uniform sampler2D tKey, tLamp; uniform vec4 uCrop, uLamp; uniform vec2 uLit; uniform vec3 uGroundS; varying vec4 vPl; varying vec3 at;
${GRAIN}${pars}
void main() {
  vec2 st = vPl.xy / vPl.w * 0.5 + 0.5, uv = (st - uCrop.xy) / uCrop.zw, d = gl_FragCoord.xy - uLamp.xy;
  vec4 a = texture2D(tKey, uv); vec3 b = texture2D(tLamp, uv).rgb;
  float key = smoothstep(0.0, 1.0, uLit.x * 1.6 - 0.6 * st.x);                       // the light comes up from the left
  vec3 col = sqrt(mix(uGroundS * uGroundS, a.rgb * a.rgb, key) + b * b * uLamp.w * exp(-dot(d, d) * uLamp.z));
  ${glsl}
  vec2 e = smoothstep(vec2(0.0), vec2(0.06), st) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - st);   // past the plate's edge: the ground
  col = mix(uGroundS, col, uLit.y * e.x * e.y);
  gl_FragColor = vec4(col + (photoGrain(gl_FragCoord.xy) - 0.5) / 160.0, ${cutout ? 'a.a * uLit.y' : '1.0'});
}`,
  });
}
