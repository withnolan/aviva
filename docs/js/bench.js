// bench.js: s02's micrometer, photographed (work/render/bench.py): the room with its granite and ten sheets, the micrometer,
// and the parts that move, each a cut-out on its own surface (photo.js), while the live sheet stands in the jaws. Drawn live
// over the pictures: the digits of the readout and the graduations that turn with the thimble.
//
//   const bench = createBench(); scene.add(bench.object); await bench.load(renderer);
//   bench.set({ key, fade, open, lamp: [x px, y px from the bottom, radius px, strength], ground });    // open: mm between the jaws
//
// Its frame: the origin is the bottom edge of the sheet in the jaws, x right, y up, z to the viewer; SHOT is the close-up.
import * as THREE from 'three';
import { plateView, picture, surface, photoMaterial } from './photo.js';

const DEG = Math.PI / 180;
const AX = 0.022, MZ = 0.085, TOP = -0.042;           // bench.py: the measuring axis, the micrometer's plane, the granite (m)
const CLOSED = 0.1, DATUM = 28 * DEG;                 // mm between the jaws in the pictures; where the scale's line runs, up from the front
export const SHOT = { at: [0, AX, MZ], dist: 0.31, pitch: -10, sy: 44 };
const _s = Math.sin(SHOT.pitch * DEG), _c = Math.cos(SHOT.pitch * DEG), _o = (0.5 - SHOT.sy / 100) * 2 * Math.tan(15 * DEG) * SHOT.dist;
const EYE = [0, AX - _s * SHOT.dist - _c * _o, MZ + _c * SHOT.dist - _s * _o];
const PLATE = { eye: EYE, pitch: SHOT.pitch, x: 0.68, bottom: -0.31, top: 0.33 };
const CROP = { mic: [0.36, 0.10, 0.36, 0.52], head: [0.49, 0.44, 0.31, 0.18] };

/** where a point of the micrometer (mm from the contact point) appears on its card */
function onCard(x, y, z) {
  const q = [x / 1000, AX + y / 1000, MZ + z / 1000], k = (MZ - EYE[2]) / (q[2] - EYE[2]);
  return q.map((v, i) => EYE[i] + (v - EYE[i]) * k);
}
const canvasTexture = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return [c, t]; };

// the readout: seven segments, a little slanted
const DIGIT = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
const LINE = { a: [0, 0, 1, 0], b: [1, 0, 1, 1], c: [1, 1, 1, 2], d: [0, 2, 1, 2], e: [0, 1, 0, 2], f: [0, 0, 0, 1], g: [0, 1, 1, 1] };
function drawReadout(c, text) {
  const x = c.getContext('2d'), w = 34, h = 32, y0 = 21;
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.setTransform(1, 0, -0.08, 1, 8, 0);
  x.lineWidth = 8; x.strokeStyle = x.fillStyle = '#0d110c';
  let ox = c.width - 62 - (w + 20) * text.replace('.', '').length;
  for (const ch of text) {
    if (ch === '.') { x.globalAlpha = 0.92; x.fillRect(ox - 14, y0 + 2 * h - 4, 8, 8); continue; }
    for (const k in LINE) {
      const [a, b, d, e] = LINE[k], i = a === d ? 0 : 6, j = a === d ? 6 : 0;
      x.globalAlpha = DIGIT[+ch].includes(k) ? 0.92 : 0.05;
      x.beginPath(); x.moveTo(ox + a * w + i, y0 + b * h + j); x.lineTo(ox + d * w - i, y0 + e * h - j); x.stroke();
    }
    ox += w + 20;
  }
  x.globalAlpha = 0.9; x.font = '600 20px "Hanken Grotesk", sans-serif'; x.fillText('mm', ox - 4, y0 + 2 * h + 4);
}
/** the thimble's 50 graduations, unrolled: across = round the thimble, down = along the axis from its edge */
function drawScale(c) {
  const x = c.getContext('2d'), u = c.width / 50; x.fillStyle = '#fff'; x.font = '500 46px "Hanken Grotesk", sans-serif'; x.textAlign = 'left'; x.textBaseline = 'middle';
  for (let i = 0; i < 50; i++) {
    x.fillRect(i * u - 3 + (i ? 0 : 3), 0, 6, c.height * (i % 5 ? 0.3 : 0.44));
    if (i % 5 === 0) for (const o of i ? [0] : [0, 50]) { x.save(); x.translate((i + o) * u, c.height * 0.52); x.rotate(Math.PI / 2); x.fillText(i, 0, 0); x.restore(); }
  }
}

export function createBench() {
  const object = new THREE.Group(); object.name = 'bench'; object.visible = false;
  const U = { uPV: { value: plateView(PLATE) }, uLit: { value: new THREE.Vector2() }, uLamp: { value: new THREE.Vector4() }, uGroundS: { value: new THREE.Color() } };
  const room = surface(photoMaterial(U), [[[-6, TOP, 0.35], [6, TOP, 0.35]], [[-6, TOP, -1.7], [6, TOP, -1.7]], [[-6, 3, -1.7], [6, 3, -1.7]]]);
  // the micrometer stands on an upright card, its cradle on a step in front of it (so it stays put on the granite)
  const L = -0.038, R = 0.076, Y = TOP + 0.0215, Z = MZ + 0.025;
  const mic = surface(photoMaterial(U, { crop: CROP.mic, cutout: true }), [[[L, AX + 0.021, MZ], [R, AX + 0.021, MZ]], [[L, Y, MZ], [R, Y, MZ]], [[L, Y, Z], [R, Y, Z]], [[L, TOP, Z], [R, TOP, Z]]]);
  const [scaleC, scaleT] = canvasTexture(2000, 140); drawScale(scaleC); scaleT.wrapS = THREE.RepeatWrapping;
  const headU = { uOpen: { value: 0 }, uTurn: { value: 0 }, tScale: { value: scaleT }, uEye: { value: new THREE.Vector3(...EYE) } };
  const head = surface(photoMaterial(U, { crop: CROP.head, cutout: true, uniforms: headU,
    pars: 'uniform float uOpen, uTurn; uniform sampler2D tScale; uniform vec3 uEye;',
    glsl: /* glsl */`
  if (at.x < 0.045 && at.x + uOpen > 0.0258) discard;                                // the spindle goes into the frame
  // the graduations: where the eye's ray meets the thimble's bevel (mm; radius ~10.1)
  vec3 org = (uEye - vec3(0.0, ${AX}, ${MZ})) * 1000.0, r = (at - uEye) * 1000.0;
  float qa = dot(r.yz, r.yz), qb = dot(org.yz, r.yz), q = qb * qb - qa * (dot(org.yz, org.yz) - 102.0);
  vec3 h = org + r * ((-qb - sqrt(max(q, 0.0))) / qa); float along = (h.x - 62.3) / 7.0;
  float ink = texture2D(tScale, vec2(atan(h.y, h.z) / 6.28319 + uTurn, 1.0 - along)).a;
  if (q > 0.0 && along > 0.0 && along < 1.0) col *= 1.0 - 0.86 * ink;` }),
  [[[-0.004, AX + 0.016, MZ], [0.13, AX + 0.016, MZ]], [[-0.004, AX - 0.016, MZ], [0.13, AX - 0.016, MZ]]]);
  const [lcdC, lcdT] = canvasTexture(336, 104); lcdT.colorSpace = THREE.SRGBColorSpace;
  const digits = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: lcdT, transparent: true, depthWrite: false, toneMapped: false }));
  [[27.2, -15.6], [60.8, -15.6], [27.2, -26.0], [60.8, -26.0]].forEach(([x, y], i) => digits.geometry.attributes.position.setXYZ(i, ...onCard(x, y, 11.25)));
  digits.frustumCulled = false;
  mic.renderOrder = 1; digits.renderOrder = 2; head.renderOrder = 3; object.add(room, mic, digits, head);

  let shown = '';
  const api = {
    object, ready: false,
    label: new THREE.Vector3(-0.275, TOP + 0.001, -0.17),       // the ten sheets, at their far edge
    /** its six pictures, uploaded one a frame */
    async load(renderer) {
      const T = await Promise.all(['room', 'mic', 'head'].flatMap((n) => [picture('bench-' + n), picture('bench-' + n + '-lamp')]));
      for (const t of T) { renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); }
      [room, mic, head].forEach((m, i) => { m.material.uniforms.tKey.value = T[2 * i]; m.material.uniforms.tLamp.value = T[2 * i + 1]; });
      api.ready = true;
    },
    set({ key, fade, open, lamp, ground }) {
      U.uLit.value.set(key, fade); U.uLamp.value.set(lamp[0], lamp[1], 1 / (lamp[2] * lamp[2]), lamp[3]); U.uGroundS.value.copy(ground).convertLinearToSRGB();
      head.position.x = headU.uOpen.value = (open - CLOSED) / 1000;
      headU.uTurn.value = open / 0.5 - DATUM / (2 * Math.PI);                       // half a millimetre a turn
      digits.material.opacity = key * fade;
      const t = open.toFixed(3); if (t !== shown) { shown = t; drawReadout(lcdC, t); lcdT.needsUpdate = true; }
    },
  };
  return api;
}
