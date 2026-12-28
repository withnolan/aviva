// gallery.js: the hero's room, rendered with real light (work/render/hero.py, Blender Cycles) and projected back from the
// eye that rendered it onto a floor and a wall in the scene, so the site's camera moves inside a photograph.
//
// Three pictures of the same room: `empty` in the sun, `shade` without the sun, `full` with the letters' shadows and
// reflections (the letters themselves unseen). Nothing is lit here: where a live sheet stands in the sun (the key light's
// shadow map) the shade picture shows instead of the sunny one. A fourth picture, `letters`, holds the lit surfaces of the
// folded sheets and the brass 4; the live sheets wear it once they have landed (material.js uPlate).
//
//   const G = await createGallery({ paper, hero });   scene.add(G.object)
//   G.set({ sun, full, wipe, plate: [0..1 x 5], four, fade, ground });     // every frame it shows
import * as THREE from 'three';
import { plateView, picture, shadowedMaterial } from './photo.js';

// the numbers of hero.py: the plate camera's eye, pitch and frustum (tangents), the wall, the sun, the pool of light
export const ROOM = {
  eye: [0, 0.16687, 0.97723], pitch: -6, x: 0.74, bottom: -0.285, top: 0.60, wallZ: -0.95,
  sun: new THREE.Vector3(-0.62, 0.46, -0.62).normalize(),
  pool: { o: [-0.66, 0.30], u: [1.42, 0.06], w: [-0.16, -0.86], nu: 4, nw: 2, bar: 0.026 },
  crop: [0.17, 0.20, 0.66, 0.24],            // the letters' picture: its rectangle in the plate (x, y from the bottom, w, h)
};

/** the pool of window light, for the live sheets: uniforms shared by every paper material (glsl.js paperCookie) */
export function poolUniforms(P = ROOM) {
  const [ux, uz] = P.pool.u, [wx, wz] = P.pool.w, det = ux * wz - wx * uz;
  return {
    O: new THREE.Vector4(P.pool.o[0], P.pool.o[1], 0.02, 0),
    M: new THREE.Vector4(wz / det, -wx / det, -uz / det, ux / det),
    N: new THREE.Vector4(P.pool.nu, P.pool.nw, P.sun.x / P.sun.y, P.sun.z / P.sun.y),
    B: new THREE.Vector2(P.pool.bar / Math.hypot(ux, uz) / 2, P.pool.bar / Math.hypot(wx, wz) / 2),
  };
}

const PARS = /* glsl */`
uniform sampler2D tEmpty, tShade, tFull;
uniform vec4 uRoom;       // sun 0..1, full 0..1, wipe (m, along the row), fade to the ground 0..1
uniform vec4 uGone;       // the letter that has left: its foot x, z, half its length along the row, how far gone 0..1
uniform vec3 uGroundS;    // the ground colour (display values)
`;
const BODY = /* glsl */`
  vec2 uv = vPl.xy / vPl.w * 0.5 + 0.5;
  vec3 A = texture2D(tShade, uv).rgb, L = texture2D(tEmpty, uv).rgb, F = texture2D(tFull, uv).rgb;
  // the sun comes in from the left, like a blind going up
  float k = 1.0 - smoothstep(-0.7, 0.0, vW.x - mix(-1.6, 3.2, uRoom.x));
  vec2 inb = smoothstep(vec2(0.0), vec2(0.05, 0.03), uv) * smoothstep(vec2(0.0), vec2(0.05, 0.03), 1.0 - uv);   // past the picture's edge: shade
  vec3 c = sqrt(mix(A * A, L * L, k * inb.x * inb.y * getShadowMask()));
  // the letters' own shadows and reflections, wiped in along the row as they land
  // (the one that has left takes its shadow and its reflection along: the strips of floor they lay on)
  vec2 g = vW.xz - uGone.xy; float sh = g.x - g.y * ${(ROOM.sun.x / ROOM.sun.z).toFixed(3)};
  float gone = vW.y > 0.001 ? 0.0 : uGone.w * max(smoothstep(0.045, 0.012, abs(sh)) * smoothstep(0.55, 0.25, g.y) * step(-0.12, g.y), smoothstep(0.030, 0.010, abs(g.x)) * smoothstep(-0.12, -0.08, g.y));
  c = mix(c, F, uRoom.y * smoothstep(-0.12, 0.0, uRoom.z - (vW.x - 0.7 * max(vW.z - 0.08, 0.0))) * (1.0 - gone) * inb.x * inb.y);
  c = mix(c, uGroundS, uRoom.w);`;

export async function createGallery({ paper, hero, lone = [] }) {
  const [empty, shade, full, letters] = await Promise.all(['hero-empty', 'hero-shade', 'hero-full', 'hero-letters'].map(picture));
  const PV = plateView(ROOM);

  const U = {
    tEmpty: { value: empty }, tShade: { value: shade }, tFull: { value: full }, uPV: { value: PV },
    uRoom: { value: new THREE.Vector4(1, 1, 9, 0) }, uGone: { value: new THREE.Vector4() }, uGroundS: { value: new THREE.Color(0, 0, 0) },
  };
  const mat = shadowedMaterial('room', U, PARS, BODY, true);

  const object = new THREE.Group(); object.name = 'gallery'; object.visible = false;
  const quad = (verts) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(verts.flat(), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.frustumCulled = false; object.add(m); return m;
  };
  const X = 6, Z = ROOM.wallZ;
  quad([[-X, 0, 3], [X, 0, 3], [X, 0, Z], [-X, 0, Z]]);
  quad([[-X, 0, Z], [X, 0, Z], [X, 5, Z], [-X, 5, Z]]);

  // the brass 4: its picture on an upright pane where the numeral's front stands
  const four = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.165), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { t: { value: letters }, uPV: { value: PV }, uCrop: { value: new THREE.Vector4(...ROOM.crop) }, uK: { value: 0 } },
    vertexShader: 'uniform mat4 uPV; varying vec4 vPl; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vPl = uPV * w; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform sampler2D t; uniform vec4 uCrop; uniform float uK; varying vec4 vPl; void main() { vec2 uv = (vPl.xy / vPl.w * 0.5 + 0.5 - uCrop.xy) / uCrop.zw; vec4 c = texture2D(t, uv); gl_FragColor = vec4(c.rgb, c.a * uK); }',
  }));
  if (hero) { const R = hero.restLayout(); four.position.set(R.four.x + 0.012, 0.0775, R.four.z); U.uGone.value.set(R.xs[2], R.zs[2], 0, 0); }
  four.renderOrder = 2; object.add(four);

  // each letter remembers where it stood when its picture was taken: the picture then sticks to the paper as it leans
  const sheets = hero ? hero.items.map((it) => it.sheet) : [], blank = [];
  if (hero) {
    hero.rest(); hero.object.updateMatrixWorld(true);
    for (const s of sheets) {
      s.set({ translucency: 0.42 });                          // the evening sun comes through them
      const u = s.uniforms; blank.push(u.uPlate.value);
      u.uPlate.value = letters; u.uPlateR.value.set(...ROOM.crop);
      u.uPlateM.value.multiplyMatrices(PV, s.mesh.matrixWorld);
    }
  }
  const cookie = poolUniforms(), sh = paper.shared;
  const own = { value: cookie.O.clone() };                   // the sheets that rise out of the pool carry their own patch of light
  for (const s of lone) s.uniforms.uCookO = own;
  sh.uCookO.value.copy(cookie.O); sh.uCookM.value.copy(cookie.M); sh.uCookN.value.copy(cookie.N); sh.uCookB.value.copy(cookie.B);

  return {
    object, four, textures: [empty, shade, full, letters],
    /** sun 0..1 up; full, wipe: the letters' baked shadows; plate[i]: letter i wears its picture; four 0..1; fade 0..1 to `ground`;
     *  window: { k 0..1 the pool falls on the live sheets, dx, dz (m): on the `lone` ones, moved from where it falls on the floor } */
    set({ sun = 1, full: f = 0, gone = 0, wipe = 9, plate = [], four: k4 = 0, fade = 0, ground = null, window: w = null }) {
      U.uRoom.value.set(sun, f, wipe, fade); U.uGone.value.w = gone;
      if (ground) U.uGroundS.value.copy(ground).convertLinearToSRGB();
      four.material.uniforms.uK.value = k4 * (1 - fade); four.visible = k4 > 0.003;
      sheets.forEach((s, i) => { s.uniforms.uPlateK.value = plate[i] || 0; });
      sh.uCookO.value.w = w ? w.k : 0; own.value.set(cookie.O.x + (w ? w.dx || 0 : 0), cookie.O.y + (w ? w.dz || 0 : 0), cookie.O.z, w ? w.k : 0);
    },
    off() { object.visible = false; sh.uCookO.value.w = own.value.w = 0; for (const s of sheets) s.uniforms.uPlateK.value = 0; },
  };
}
