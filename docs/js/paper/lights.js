// lights.js: the light rig and its presets (brief Part 5.4 / 5.5), with weighted blending.
//
// Rig = key (SpotLight, the only shadow caster) + fill (DirectionalLight) + back (SpotLight behind the subject:
// light through the paper) + rim (DirectionalLight), plus environment intensity, exposure, the backdrop's light pool
// and the contact-shadow strength. Directions are given in VIEW space by default (x right, y up, z toward the camera),
// so "key from the top left" stays top left whatever the camera does; `space: 'world'` is also accepted.
// Intensities are in 'albedo units': 1.0 = a white surface facing the light renders at its albedo (three's Lambert term
// is albedo / PI, so the lights get PI x). Spots are also scaled by distance^2, so moving a light never changes the
// exposure at the target, only the gradient across the sheet (closer = stronger falloff).
import * as THREE from 'three';

const C = (hex) => new THREE.Color(hex);
const D = (x, y, z) => new THREE.Vector3(x, y, z).normalize();

/* ------------------------------------------------------------------------------------------------ presets */
// key.dist is in metres from the target; angle (rad) is the spot cone; softness = PCF radius; shadow 0..1.
const base = {
  space: 'view',
  key: { dir: D(-0.7, 0.55, 0.45), dist: 0.95, color: '#fffefb', intensity: 1.5, angle: 0.62, penumbra: 1, shadow: 1, softness: 5 },
  fill: { dir: D(0.85, 0.15, 0.5), color: '#eef3ff', intensity: 0.18 },
  back: { dir: D(0.15, 0.35, -1), dist: 1.6, color: '#fff2df', intensity: 0, angle: 0.75, penumbra: 1 },
  rim: { dir: D(-0.9, 0.2, -0.4), color: '#ffffff', intensity: 0 },
  env: 0.48, exposure: 0.92,                   // whites sit below the tone curve's shoulder: gradient + mottle survive
  backdrop: { gain: 1, pool: 0.07, poolAdd: 0, poolColor: '#fff8f0', poolOffset: [-0.25, 0.25, -0.6], poolRadius: 1.4 },
  contact: { contact: 0.34, mid: 0.2, soft: 0.16, reach: 0.35, wall: 0 },   // wall: a floating sheet's shadow on a wall just behind it (contact.js place)
};

const merge = (a, b) => {
  const o = Array.isArray(a) ? [...a] : { ...a };
  for (const k in b) o[k] = (b[k] && typeof b[k] === 'object' && !(b[k] instanceof THREE.Vector3) && !Array.isArray(b[k])) ? merge(a[k] || {}, b[k]) : b[k];
  return o;
};
const P = (over) => merge(base, over);

export const LIGHT_PRESETS = {
  studio: P({}),
  // s00 neutral, technical: flat studio
  s00: P({ key: { intensity: 1.24, dir: D(-0.3, 0.5, 0.8), dist: 2.4 }, fill: { intensity: 0.29 }, env: 0.59 }),
  // s01 morning in a white room: warm key top-left raking 60 deg, cool fill right, soft contact shadow (camera pitched -68 deg)
  s01: P({ key: { dir: D(-0.62, 0.74, 0.25), dist: 1.0, color: '#fffaf2', intensity: 1.52, softness: 7 }, fill: { dir: D(0.9, 0.2, 0.4), color: '#e8f0ff', intensity: 0.22 }, env: 0.47 }),
  // s02 precise, ON CHARCOAL (decision #24): the white sheet glows on the dark; a soft front key keeps the face white,
  // a cool rim from behind-left catches the 0.1 mm edge as a bright hairline when the sheet turns edge-on, and a faint
  // added pool on the wall behind separates the sheet from the dark (the far field stays exactly the ground colour)
  s02: P({ key: { dir: D(-0.62, 0.5, 0.6), dist: 0.7, intensity: 1.12, color: '#fbfaf8', angle: 0.7, softness: 7 }, rim: { dir: D(-0.86, 0.22, -0.46), intensity: 0.95, color: '#f1f5ff' },
    back: { dir: D(0.25, 0.4, -1), intensity: 0.5, color: '#fff3e2' }, fill: { dir: D(0.9, 0.1, 0.4), intensity: 0.07, color: '#dfe7ff' }, env: 0.2,
    backdrop: { gain: 1, pool: 0, poolAdd: 0.016, poolColor: '#cfd6e6', poolOffset: [0, 0.05, -1.2], poolRadius: 0.95 }, contact: { contact: 0.2, mid: 0.12, soft: 0.06 } }),
  // s03 a desk at night, ON CHARCOAL: a warm desk-lamp key (~4000 K), close and soft-edged so its falloff runs across the
  // sheet, a warm pool of lamp light on the dark desk below, almost no fill, a faint cool rim to hold the far edge
  s03: P({ key: { dir: D(-0.42, 0.72, 0.55), dist: 0.62, color: '#fffaf4', intensity: 1.45, angle: 0.72, penumbra: 1, softness: 7 }, fill: { dir: D(0.85, 0.2, 0.5), intensity: 0.04, color: '#c9d6ff' },
    rim: { dir: D(0.8, 0.3, -0.5), intensity: 0.22, color: '#dfe8ff' }, env: 0.09,
    backdrop: { pool: 0.55, poolAdd: 0.05, poolColor: '#ffd6a6', poolOffset: [-0.12, -0.42, -0.15], poolRadius: 0.5 }, contact: { contact: 0.25, mid: 0.2, soft: 0.55, reach: 0.6 } }),
  // the white-ground versions of s02 / s03 (before decision #24)
  s02White: P({ key: { dir: D(-0.95, 0.25, -0.15), dist: 1.4, intensity: 1.35, color: '#fffaf2' }, rim: { dir: D(-1, 0.1, -0.3), intensity: 0.52 }, fill: { intensity: 0.13 }, env: 0.41, backdrop: { gain: 0.96 } }),
  s03White: P({ key: { dir: D(-0.45, 0.7, 0.55), dist: 0.75, color: '#fff2e2', intensity: 1.47, angle: 0.9, softness: 8 }, fill: { intensity: 0.09 }, env: 0.37, backdrop: { pool: 0.09, poolColor: '#fff3e6' } }),
  // s05 the measuring room: neutral ~5600 K, crisp shadows, pure white
  s05: P({ key: { dir: D(-0.72, 0.52, 0.45), dist: 3.2, color: '#fbfcff', intensity: 1.45, softness: 2.5 }, fill: { color: '#f4f7ff', intensity: 0.18 }, env: 0.46, exposure: 0.86 }),
  // s06 archival: soft, slightly cool; back-light only for v2.0 (use s06v2)
  s06: P({ key: { dir: D(-0.58, 0.55, 0.6), dist: 1.1, color: '#fcfcfd', intensity: 1.14, softness: 8 }, fill: { color: '#f6f8ff', intensity: 0.1 }, env: 0.36 }),
  s06v2: P({ key: { dir: D(-0.55, 0.55, 0.62), dist: 1.8, color: '#f4f6ff', intensity: 0.39 }, back: { dir: D(0.1, 0.25, -1), intensity: 1.78, color: '#fff1dc' }, fill: { intensity: 0.09 }, env: 0.25 }),
  // the sheet face-on; a strong raking key from the left, 70 deg from the normal, so the crease
  // relief reads (facets turned toward it brighten, away from it darken), a soft cool fill so the far side stays paper
  s06b: P({ key: { dir: D(-0.92, 0.17, 0.34), dist: 1.2, color: '#fff6ea', intensity: 2.5, softness: 5, shadow: 0.62 }, fill: { dir: D(0.85, 0.1, 0.5), color: '#eef2ff', intensity: 0.08 }, env: 0.14 }),
  // s06b, the wind tunnel: the same, by a yellow lamp, and the morning through the paper from behind
  tunnel: P({ key: { dir: D(-0.92, 0.17, 0.34), dist: 0.62, color: '#fffaf0', intensity: 2.05, softness: 5, shadow: 0.62 }, back: { dir: D(0.05, 0.1, -1), intensity: 0.5, color: '#cfe8f0' }, fill: { dir: D(0.85, 0.1, 0.5), color: '#c4dde6', intensity: 0.12 }, env: 0.09 }),
  // s07 the microscope: grazing key ~80 deg from the normal, from the left
  // (a grazing key lights a face weakly: it is stronger, and the env and a cool fill keep the macro white, not grey)
  s07: P({ key: { dir: D(-0.96, 0.12, 0.25), dist: 0.9, color: '#fffaf4', intensity: 3.0, angle: 0.8, softness: 3 }, fill: { dir: D(0.6, 0.3, 0.75), color: '#eef3ff', intensity: 0.12 }, env: 0.3, exposure: 0.88 }),
  // s08 glow on ink: back-light dominant, soft front fill
  s08: P({ key: { intensity: 0.31, color: '#f2f4ff' }, back: { dir: D(0.05, 0.3, -1), intensity: 1.88, color: '#e9efff' }, fill: { intensity: 0.12 }, env: 0.29, contact: { contact: 0, mid: 0, soft: 0 } }),
  // s09 evening on ink: soft overhead key + low back-light
  s09: P({ key: { dir: D(-0.74, 0.52, 0.42), dist: 1.6, intensity: 1.08, color: '#fff1de', softness: 7 }, fill: { dir: D(0.8, 0.2, 0.5), color: '#9fa8ff', intensity: 0.22 }, env: 0.24 }),
  // s10 the ring's lamps: warm, from over the visitor's left shoulder
  s10: P({ key: { dir: D(-0.30, 0.86, 0.42), dist: 0.85, intensity: 1.5, angle: 1.15, softness: 8, color: '#ffe6c4' }, fill: { intensity: 0.10 }, env: 0.15 }),
  // s11 catalogue / s12 the print room: neutral, crisp
  s11: P({ exposure: 0.86 }),
  s12: P({ key: { dir: D(-0.52, 0.62, 0.60), dist: 3, angle: 0.5, color: '#fffcf6', intensity: 1.42, softness: 3 }, fill: { intensity: 0.14 }, env: 0.36, exposure: 0.88 }),
  // s06, the office with the blinds down (wall.js): the evening sun, low from the left
  blinds: P({ key: { dir: D(-0.60, 0.40, 0.69), dist: 4.5, angle: 0.5, color: '#ffe0b4', intensity: 1.75, softness: 4 }, fill: { dir: D(0.6, 0.1, 0.8), color: '#c4d6d2', intensity: 0.2 }, env: 0.36, contact: { contact: 0, mid: 0, soft: 0, wall: 0 } }),
  // s14, the birch wood (wood.js): before sunrise, a cool even light from the sky in front; then the sun, low behind the trees on the
  // right, comes through the paper from the back and catches its edges
  predawn: P({ key: { dir: D(-0.35, 0.65, 0.67), dist: 1.6, color: '#a9c0ee', intensity: 0.62, softness: 9 }, fill: { dir: D(0.7, 0.1, 0.7), color: '#8fa8dd', intensity: 0.12 }, env: 0.22, contact: { contact: 0, mid: 0, soft: 0, wall: 0 } }),
  dawn: P({ key: { dir: D(-0.35, 0.65, 0.67), dist: 1.6, color: '#cfdaf5', intensity: 0.78, softness: 9 }, back: { dir: D(0.32, 0.12, -1), intensity: 1.75, color: '#ffc98f' }, rim: { dir: D(0.75, 0.25, -0.62), intensity: 0.9, color: '#ffc68c' }, fill: { dir: D(0.7, 0.1, 0.7), color: '#ffdcb8', intensity: 0.16 }, env: 0.3,
    contact: { contact: 0, mid: 0, soft: 0, wall: 0 } }),

  // s04's wall in the sun (wall.js): noon, high from the left; dusk, low and golden from the right, light coming through the sheets
  noon: P({ key: { dir: D(-0.55, 0.52, 0.65), dist: 4.5, angle: 0.5, color: '#fff4e4', intensity: 1.22, softness: 4 }, fill: { dir: D(0.35, -0.35, 0.87), color: '#f2b99e', intensity: 0.13 }, env: 0.17,
    contact: { contact: 0, mid: 0, soft: 0, wall: 0 } }),
  dusk: P({ key: { dir: D(0.84, 0.30, 0.45), dist: 4.5, angle: 0.5, color: '#ffca96', intensity: 1.52, softness: 6 }, fill: { dir: D(-0.3, -0.2, 0.93), color: '#cdb0cf', intensity: 0.14 }, env: 0.17,
    contact: { contact: 0, mid: 0, soft: 0, wall: 0 } }),
  card5: P({ key: { dir: D(-0.55, 0.5, 0.67), dist: 3.0, color: '#ffffff', intensity: 0.72, shadow: 0 }, fill: { dir: D(0, -0.2, 1), intensity: 0.16, color: '#ffffff' }, env: 0.42 }), // even, shadowless "office" light, just under white
  card6: P({ key: { dir: D(-0.1, 0.96, 0.28), dist: 1.4, color: '#fff8f0', intensity: 1.58, softness: 2 }, fill: { intensity: 0.12 }, env: 0.37 }),                                  // warm top light, pleats cast fine stripes

  // charcoal: the sheet glowing on the dark (s15 footer, any dark beat): soft key, rim, a little light through the paper
  charcoal: P({ key: { dir: D(-0.6, 0.52, 0.6), dist: 0.75, intensity: 1.12, color: '#fbfaf8', angle: 0.7, softness: 7 }, rim: { dir: D(-0.8, 0.3, -0.5), intensity: 0.7, color: '#eef3ff' },
    back: { dir: D(0.1, 0.35, -1), intensity: 0.7, color: '#fff0dc' }, fill: { intensity: 0.06, color: '#dfe7ff' }, env: 0.2,
    backdrop: { pool: 0, poolAdd: 0.014, poolColor: '#d3d9e6', poolOffset: [0, 0.05, -1.2], poolRadius: 0.9 }, contact: { contact: 0.2, mid: 0.12, soft: 0.06 } }),
  // cool grey grounds (s04 gallery, s06, s12): the studio key with a cooler fill; shadows multiply, so they read on grey
  grey: P({ key: { dir: D(-0.55, 0.6, 0.58), dist: 1.3, intensity: 1.5, color: '#fffaf4', softness: 5 }, fill: { color: '#e9efff', intensity: 0.16 }, env: 0.44,
    backdrop: { pool: 0.12, poolColor: '#ffffff', poolOffset: [-0.2, 0.25, -0.7], poolRadius: 1.2 }, contact: { contact: 0.4, mid: 0.26, soft: 0.17 } }),

  // the folded-letter hero (brief 10.3): five standing sheets in the white studio. A warm key from the top left and in
  // front (azimuth ~46 deg off the camera axis, elevation ~34 deg), so each sheet's shadow falls behind the row rather
  // than across its neighbour; a cool fill from the right; soft floor shadows that ground every letter. Letters.rest()
  // turns every A and V to be seen from 12 deg left of its end, so each shows a key-lit panel and a shaded inside.
  letters: P({ key: { dir: D(-0.6, 0.55, 0.58), dist: 1.6, color: '#fff7ef', intensity: 1.5, angle: 0.75, softness: 9 }, fill: { dir: D(0.9, 0.25, 0.35), color: '#eaf0ff', intensity: 0.3 },
    rim: { dir: D(0.3, 0.5, -0.8), intensity: 0.2, color: '#ffffff' }, env: 0.48, exposure: 1.0, backdrop: { pool: 0.06 }, contact: { contact: 0.45, mid: 0.36, soft: 0.26 } }),

  // s13b: that room at the end of the day (evening.js), the last sun low from the right and a little behind (bin.py SUN); view space at its camera's -14 deg
  evening: P({ key: { dir: D(0.841, 0.400, -0.364), dist: 4, color: '#ffc48c', intensity: 2.7, angle: 0.3, penumbra: 0.3, softness: 3 }, fill: { dir: D(-0.35, 0.1, 0.93), color: '#7f95c6', intensity: 0.22 },
    back: { intensity: 0 }, rim: { intensity: 0 }, env: 0.16, exposure: 1.0, contact: { contact: 0, mid: 0, soft: 0, wall: 0 } }),
  // the hero's room (gallery.js, a rendered picture): a low evening sun from behind on the left, through a window, and cool sky
  // light from the front. These light the live sheets as the picture is lit; `galleryShade` is the same room before the sun.
  // Directions are in view space at the rest camera's pitch (-6 deg)
  gallery: P({ key: { dir: D(-0.626, 0.528, -0.574), dist: 4, color: '#ffe9cd', intensity: 2.7, angle: 0.3, penumbra: 0.3, softness: 7 }, fill: { dir: D(0.35, 0.1, 0.93), color: '#c9c6c8', intensity: 0.2 },
    back: { intensity: 0 }, rim: { intensity: 0 }, env: 0.5, exposure: 1.0, contact: { contact: 0, mid: 0, soft: 0, wall: 0 } }),
  galleryShade: P({ key: { dir: D(-0.72, 0.48, 0.50), dist: 1.1, color: '#b9cdf2', intensity: 0.62, angle: 0.7, penumbra: 1, softness: 9 }, fill: { dir: D(0.35, 0.5, 0.79), color: '#93abd8', intensity: 0.07 },
    back: { intensity: 0 }, rim: { intensity: 0 }, env: 0.12, exposure: 1.0, contact: { contact: 0, mid: 0, soft: 0, wall: 0 } }),

  // the lone sheet, face-on in the white studio (s01's last beat, "Ours stopped there.", and the s02 lead-in): a soft key
  // raking in from the top left, close enough to fall off across the sheet, the room half a stop down behind it, and the
  // sheet's shadow on the wall. The centre meters at ~0.9 of white, so the curl, the edge and the tooth keep their tones
  sheet: P({ key: { dir: D(-0.78, 0.46, 0.42), dist: 1.2, color: '#fffefb', intensity: 1.34, angle: 0.75, softness: 9 }, fill: { dir: D(0.9, 0.15, 0.45), color: '#e4ecff', intensity: 0.06 },
    env: 0.28, exposure: 0.94, backdrop: { gain: 0.92, pool: -0.05, poolOffset: [0.1, -0.05, -2.3], poolRadius: 0.8 }, contact: { contact: 0.45, mid: 0.36, soft: 0.26, wall: 0.4 } }),

  // s02 metrology bench (brief 5.12): a cool overhead key (~5600 K), a left rim on the sheet's edge, charcoal ground
  bench: P({ key: { dir: D(-0.2, 0.92, 0.33), dist: 1.4, color: '#f3f6ff', intensity: 1.35, angle: 0.8, softness: 6 }, rim: { dir: D(-0.95, 0.15, -0.25), intensity: 1.1, color: '#eef3ff' },
    back: { intensity: 0 }, fill: { dir: D(0.9, 0.2, 0.4), intensity: 0.08, color: '#dfe7ff' }, env: 0.22, exposure: 0.95,
    backdrop: { gain: 1, pool: 0, poolAdd: 0.012, poolColor: '#cfd6e6', poolOffset: [0, 0.4, -1.5], poolRadius: 1.2 }, contact: { contact: 0, mid: 0, soft: 0 } }),

  // s04 the weights case (5.12): a soft top light, a warm card for the brass highlights, pale warm grey ground
  weights: P({ key: { dir: D(-0.25, 0.9, 0.35), dist: 0.7, color: '#fffaf2', intensity: 1.25, angle: 0.8, softness: 6 }, fill: { dir: D(0.8, 0.3, 0.5), intensity: 0.18, color: '#ffe8c8' },
    rim: { dir: D(0.55, 0.45, -0.7), intensity: 0.7, color: '#fff0d8' }, env: 0.6, exposure: 0.95 }),

  // look-dev utilities
  backlit: P({ key: { intensity: 0 }, back: { dir: D(0.05, 0.25, -1), intensity: 2.09 }, fill: { intensity: 0 }, env: 0.12, contact: { contact: 0, mid: 0, soft: 0 } }),
  raking: P({ key: { dir: D(-0.97, 0.12, 0.2), dist: 1.0, intensity: 1.8, softness: 3 }, fill: { intensity: 0.04 }, env: 0.18 }),
};

// aliases: the section presets by ground (decision #24)
LIGHT_PRESETS.s02Charcoal = LIGHT_PRESETS.s02;
LIGHT_PRESETS.s03Charcoal = LIGHT_PRESETS.s03;
LIGHT_PRESETS.s15 = LIGHT_PRESETS.charcoal;

/* ------------------------------------------------------------------------------------------------ blending */
const NUM = (x) => typeof x === 'number';
function blendObj(list, key) {          // list: [[obj, w], ...]
  const first = list.find(([o]) => o && o[key] !== undefined); if (!first) return undefined;
  const v0 = first[0][key];
  if (NUM(v0)) { let s = 0, ws = 0; for (const [o, w] of list) if (o && NUM(o[key])) { s += o[key] * w; ws += w; } return ws ? s / ws : v0; }
  if (typeof v0 === 'string') {           // colour
    const c = new THREE.Color(0, 0, 0); let ws = 0;
    for (const [o, w] of list) if (o && o[key] !== undefined) { const t = C(o[key]); c.r += t.r * w; c.g += t.g * w; c.b += t.b * w; ws += w; }
    return ws ? c.multiplyScalar(1 / ws) : C(v0);
  }
  if (v0 instanceof THREE.Vector3) { const v = new THREE.Vector3(); for (const [o, w] of list) if (o && o[key]) v.addScaledVector(o[key], w); return v.lengthSq() > 1e-8 ? v.normalize() : v0.clone(); }
  if (Array.isArray(v0)) { const r = v0.map(() => 0); let ws = 0; for (const [o, w] of list) if (o && o[key]) { o[key].forEach((x, i) => (r[i] += x * w)); ws += w; } return r.map((x) => x / (ws || 1)); }
  if (typeof v0 === 'object') { const out = {}; const keys = new Set(); for (const [o] of list) if (o && o[key]) Object.keys(o[key]).forEach((k) => keys.add(k)); const sub = list.map(([o, w]) => [o && o[key], w]); for (const k of keys) out[k] = blendObj(sub, k); return out; }
  return v0;
}
/** Weighted blend of presets: blendPresets([['s01', 0.3], ['s02', 0.7]]) (names or objects). */
export function blendPresets(list) {
  const L = list.map(([p, w]) => [typeof p === 'string' ? LIGHT_PRESETS[p] : p, Math.max(0, w)]).filter(([p, w]) => p && w > 0);
  if (!L.length) return LIGHT_PRESETS.studio;
  const out = {}; for (const k of ['key', 'fill', 'back', 'rim', 'env', 'exposure', 'backdrop', 'contact']) out[k] = blendObj(L, k);
  out.space = L[0][0].space; return out;
}

/* ------------------------------------------------------------------------------------------------ the rig */
export class LightRig {
  constructor({ shadowSize = 2048 } = {}) {
    this.group = new THREE.Group(); this.group.name = 'paper.lights';
    this.target = new THREE.Object3D(); this.group.add(this.target);
    this.key = new THREE.SpotLight(0xffffff, 1, 0, 0.6, 1, 2);
    this.key.castShadow = shadowSize > 0; this.shadowEnabled = shadowSize > 0; this.shadowExtent = 0.6;
    if (shadowSize > 0) {
      this.key.shadow.mapSize.set(shadowSize, shadowSize);
      this.key.shadow.bias = -0.00002; this.key.shadow.normalBias = 0.0005; this.key.shadow.radius = 4;
      this.key.shadow.camera.near = 0.2; this.key.shadow.camera.far = 6;
    }
    this.key.target = this.target;
    this.back = new THREE.SpotLight(0xffffff, 0, 0, 0.75, 1, 2); this.back.target = this.target;
    this.fill = new THREE.DirectionalLight(0xffffff, 0.3); this.fill.target = this.target;
    this.rim = new THREE.DirectionalLight(0xffffff, 0); this.rim.target = this.target;
    this.group.add(this.key, this.back, this.fill, this.rim);
    this.state = LIGHT_PRESETS.studio;
    this.focus = new THREE.Vector3();
    this._q = new THREE.Quaternion(); this._v = new THREE.Vector3();
  }
  /** preset name, preset object, or a list for blending [[name|obj, weight], ...] */
  set(p) { this.state = Array.isArray(p) ? blendPresets(p) : (typeof p === 'string' ? (LIGHT_PRESETS[p] || LIGHT_PRESETS.studio) : p); return this; }
  /** world position the lights aim at (usually the hero sheet's centre) */
  aim(v) { this.focus.copy(v); return this; }

  /** apply to the three lights, the renderer, the scene and the system (call every frame before rendering) */
  apply({ camera, renderer, scene, backdrop, contact }) {
    const S = this.state, q = this._q;
    if (S.space === 'world' || !camera) q.identity(); else camera.getWorldQuaternion(q);
    const toWorld = (d) => this._v.copy(d.isVector3 ? d : D(...d)).applyQuaternion(q);
    this.target.position.copy(this.focus); this.target.updateMatrixWorld();
    const spot = (L, s, dflt) => {
      const dist = s.dist ?? dflt;
      L.position.copy(this.focus).addScaledVector(toWorld(s.dir), dist);
      L.color.copy(s.color.isColor ? s.color : C(s.color));
      L.intensity = (s.intensity || 0) * Math.PI * dist * dist * (1 - 0.94 * (this.uv || 0));
      L.angle = s.angle ?? 0.6; L.penumbra = s.penumbra ?? 1; L.decay = 2; L.distance = 0;
      L.visible = L.intensity > 0;
    };
    spot(this.key, S.key, 1.5); spot(this.back, S.back, 1.6);
    if (this.key.shadow.mapSize.x > 0 && this.shadowEnabled) {
      const sh = this.key.shadow, d = S.key.dist ?? 1.5;
      // focus the shadow frustum on the subject (default: a 0.6 m window), whatever the spot's cone
      const half = Math.atan((this.shadowExtent * 0.5) / d);
      sh.focus = THREE.MathUtils.clamp(half / Math.max(0.05, this.key.angle), 0.05, 1);
      const texelMM = (2 * d * Math.tan(this.key.angle * sh.focus) * 1000) / sh.mapSize.x;
      sh.radius = THREE.MathUtils.clamp((S.key.softness ?? 4) / texelMM, 1, 32);   // softness = penumbra in mm
      this.shadowOffset = sh.radius + 2.5;                                            // slope-scaled offset >= the kernel: no acne
      sh.intensity = S.key.shadow ?? 1;
      sh.camera.near = Math.max(0.05, d * 0.4); sh.camera.far = d * 2.5 + 0.5;
      sh.normalBias = Math.max(0.0003, texelMM * 0.0008);
      this.key.castShadow = this.shadowEnabled;   // never toggled (a toggle recompiles every material); shadow: 0 = intensity 0
    }
    const dir = (L, s) => {
      L.position.copy(this.focus).addScaledVector(toWorld(s.dir), 3);
      L.color.copy(s.color.isColor ? s.color : C(s.color)); L.intensity = (s.intensity || 0) * Math.PI * (1 - 0.94 * (this.uv || 0)); L.visible = L.intensity > 0;
    };
    dir(this.fill, S.fill); dir(this.rim, S.rim);
    if (scene) scene.environmentIntensity = S.env * (1 - 0.85 * (this.uv || 0));
    if (renderer) renderer.toneMappingExposure = S.exposure;
    if (backdrop) {
      const U = backdrop.userData.uniforms, b = S.backdrop || {};
      U.uGain.value = b.gain ?? 1;
      const off = b.poolOffset || [0, 0, 0];
      const o = this._v.set(off[0], off[1], off[2]); if (S.space !== 'world' && camera) o.applyQuaternion(q);
      U.uPool.value[0].set(this.focus.x + o.x, this.focus.y + o.y, this.focus.z + o.z, b.poolRadius ?? 1.4);
      const pc = b.poolColor ? (b.poolColor.isColor ? b.poolColor : C(b.poolColor)) : C('#ffffff');
      const lit = 1 - (this.uv || 0);                      // dark mode (s03): the lamp's warm pool goes out with the room
      U.uPoolC.value[0].set(pc.r, pc.g, pc.b, (b.pool ?? 0) * lit);
      if (U.uPoolAdd) U.uPoolAdd.value.x = (b.poolAdd ?? 0) * lit;
    }
    if (contact && S.contact) { contact.setStrength(S.contact.contact, S.contact.soft, S.contact.mid); contact.setReach(S.contact.reach ?? 0.35); contact.wall = S.contact.wall ?? 0; }
    return this;
  }
  /** world-space direction FROM the target TOWARD the key light (used to shear the contact shadow) */
  keyDirection(out = new THREE.Vector3()) { return out.copy(this.key.position).sub(this.focus).normalize(); }
}
