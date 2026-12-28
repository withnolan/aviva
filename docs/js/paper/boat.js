// boat.js: what the sheets on the drying line have become (s04), each a small hand-made mesh in the same paper material (variant
// 'static': rest-space uv for the tooth and formation, both faces lit, light through the paper). Sheet.set({ boat: n }) swaps
// FORMS[n] in for the flat sheet (sheet.js): 1 the classic boat, 2 a plane, 3 a sheet crumpled up and smoothed out again,
// 4 the torn-off top of one, 5 five paper people, 6 a fan. Every form hangs from its top at the sheet's top centre, where the
// line's peg holds it. The boat's last step ("open the base") is not a hinge fold, so it is modelled as flat facets, not folded.
//
// Frame (metres): length along x (bow -x, stern +x), up +y, beam along z. The sail's peak is at (0, PEAK, 0); the
// sheet places the mesh so the peak hangs at the sheet's top centre.
import * as THREE from 'three';
import { buildDart } from './flock.js';

export const BOAT = { length: 0.142, peak: 0.075, beam: 0.044 };

/** the boat as a non-indexed geometry (one normal per facet: the creases stay sharp) with an aRest attribute */
export function boatGeometry() {
  const L = BOAT.length / 2;
  // hull stations (port side, z >= 0); starboard mirrors them
  const tipB = [-L, 0.040, 0], tipS = [L, 0.040, 0];                 // bow and stern points, raised
  const gB = [-0.033, 0.026, 0.021], gS = [0.033, 0.026, 0.021];     // the gunwale, where the pocket opens
  const gM = [0, 0.024, 0.022];
  const bB = [-0.047, 0.0, 0.007], bS = [0.047, 0.0, 0.007], bM = [0, -0.002, 0.008];   // the bottom edge of the side
  const sB = [-0.036, 0.022, 0.0012], sS = [0.036, 0.022, 0.0012], peak = [0, BOAT.peak, 0];   // the sail (two layers)
  const tris = [];
  const mir = (p) => [p[0], p[1], -p[2]];
  const side = (flip) => {
    const m = flip ? mir : (p) => p;
    const T = (a, b, c) => tris.push(flip ? [m(a), m(c), m(b)] : [m(a), m(b), m(c)]);
    T(tipB, bB, gB); T(gB, bB, bM); T(gB, bM, gM); T(gM, bM, gS); T(gS, bM, bS); T(gS, bS, tipS);   // the hull side
    T(gB, gM, sB); T(gM, sS, sB); T(gM, gS, sS);                                                      // the pocket's inner wall
    T(tipB, gB, sB); T(sS, gS, tipS);                                                                 // the folded-in ends
    T(sB, sS, peak);                                                                                   // one layer of the sail
  };
  side(false); side(true);
  // the bottom: a narrow flat strip between the two sides, closed at the ends
  const bB2 = mir(bB), bS2 = mir(bS), bM2 = mir(bM);
  tris.push([bB, bB2, bM2], [bB, bM2, bM], [bM, bM2, bS2], [bM, bS2, bS], [tipB, bB2, bB], [tipS, bS, bS2]);
  const pos = new Float32Array(tris.length * 9), rest = new Float32Array(tris.length * 6);
  tris.forEach((t, i) => t.forEach((p, k) => {
    pos.set(p, i * 9 + k * 3);
    // a plausible unfolding for the paper texture: x and y scaled into the A4 rest frame, z adds a little shear
    rest[i * 6 + k * 2] = p[0] * 1.35 + p[2] * 0.6; rest[i * 6 + k * 2 + 1] = (p[1] - 0.035) * 1.9 + p[2] * 0.4;
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aRest', new THREE.BufferAttribute(rest, 2));
  g.computeVertexNormals();                                          // non-indexed: one normal per facet
  g.computeBoundingSphere();
  return g;
}

/** the finished paper plane for the same card line (boat: 2): the flock's crisp dart, hanging by its tail at y = 0, nose down,
 *  turned so a wing, the crease and the keel all show (the slab's own folds saw-tooth along the long diagonals) */
export function dartGeometry() {
  const g = buildDart(), p = g.attributes.position, rest = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { rest[i * 2] = p.getX(i) * 1.6; rest[i * 2 + 1] = p.getZ(i) * 0.95; }
  g.setAttribute('aRest', new THREE.BufferAttribute(rest, 2)); g.deleteAttribute('color');
  g.rotateX(Math.PI / 2); g.rotateY(DART_YAW); g.computeBoundingBox();
  let l = 1, r = -1; for (let i = 0; i < p.count; i++) if (p.getY(i) > g.boundingBox.max.y - 0.012) { l = Math.min(l, p.getX(i)); r = Math.max(r, p.getX(i)); }
  g.translate(-(l + r) / 2, -g.boundingBox.max.y, 0);                                                       // held in the middle of its tail
  g.computeBoundingSphere();
  return g;
}
const DART_YAW = 2.4;

/** a mesh from points [x, y, z] and triangles: flat facets, or a smooth skin */
function form(pts, tris, facets = true) {
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  g.setAttribute('aRest', new THREE.Float32BufferAttribute(pts.flatMap((p) => [p[0], p[1] + 0.1485]), 2));
  g.setIndex(tris.flat()); if (facets) g = g.toNonIndexed();
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
/** the two triangles of every cell of a grid of points, nx + 1 to a row; flip(): which diagonal */
const cells = (nx, ny, flip = () => false) => Array.from({ length: nx * ny }, (_, k) => {
  const a = Math.floor(k / nx) * (nx + 1) + k % nx, b = a + 1, c = a + nx + 1, d = c + 1;
  return flip() ? [a, c, b, b, c, d] : [a, c, d, a, d, b];
});

/** crumpled into a ball and smoothed out again: a dozen sets of parallel creases, each kinked where it crosses the ones before it */
export function crumpledGeometry() {
  const r = random(3), nx = 84, ny = 118, pts = [];
  const folds = Array.from({ length: 12 }, () => { const a = r() * Math.PI, L = 0.04 + 0.12 * r(); return [Math.cos(a), Math.sin(a), L, r() * L, (r() < 0.5 ? -1 : 1) * (0.06 + 0.11 * r()), 1.3 * (r() - 0.5)]; });
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const x = 0.206 * (i / nx - 0.5), y = -0.292 * j / ny; let u = x, v = y, z = 0;
    for (const [c, s, L, at, slope, kink] of folds) { const d = (c * u + s * v + at) / L, t = Math.abs(d - Math.floor(d) - 0.5) * L; z += slope * t; u -= s * kink * t; v += c * kink * t; }
    pts.push([x + 0.05 * (u - x) * Math.abs(x) / 0.1, y + 0.05 * (v - y) * (j / ny), z]);
  }
  const held = pts[nx / 2][2]; for (const p of pts) p[2] -= held;                                             // the peg's bite is on the line
  return form(pts, cells(nx, ny));
}

/** the top of a sheet, torn off across it */
export function stubGeometry() {
  const r = random(5), nx = 140, ny = 6, pts = [], rag = Array.from({ length: nx + 1 }, () => (r() - 0.5) * 0.0024);
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const x = 0.21 * (i / nx - 0.5), v = j / ny, long = 0.05 + 0.005 * Math.sin(x * 27 + 0.6) + 0.0022 * Math.sin(x * 118) + (j === ny ? rag[i] : 0);
    pts.push([x, -v * long, 0.013 * v * v + 0.5 * x * x * v]);
  }
  return form(pts, cells(nx, ny), false);
}

/** five paper people hand in hand, folded where they hold each other */
export function peopleGeometry() {
  // half a person, mm: from the crown down the right side; the other half mirrors it
  const half = [...Array.from({ length: 12 }, (_, i) => { const a = i / 11 * 2.72; return [10.5 * Math.sin(a), -10.5 + 10.5 * Math.cos(a)]; }), [4.2, -23.5], [9.5, -26.5], [25, -33], [25, -41], [11, -38], [8, -53], [18, -85], [10.5, -87.5], [10, -112], [13, -116], [12.5, -118], [3.4, -118], [2.4, -88.5]];
  const outline = [...half, ...half.slice(1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => new THREE.Vector2(x / 1000, y / 1000));
  const faces = THREE.ShapeUtils.triangulateShape(outline, []), pts = [], tris = [], c = Math.cos(0.42), s = Math.sin(0.42);
  for (let i = -2; i <= 2; i++) {
    const n = pts.length; for (const f of faces) tris.push([n + f[0], n + f[2], n + f[1]]);
    for (const v of outline) { const x = i * 0.05 * c + v.x * c; pts.push([x, v.y - 1.5 * x * x, (i % 2 ? -1 : 1) * v.x * s]); }      // the chain sags from the one in the middle
  }
  return form(pts, tris);
}

/** the short way pleated, 22 folds of 13.5 mm, held at one end: at every radius the pleats are as deep as the paper's width asks for */
export function fanGeometry() {
  const n = 22, m = 16, r0 = 0.03, open = 1.16, fold = 0.297 / n, pts = [], tris = [];
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const r = r0 + 0.21 * (j / m) ** 1.5, a = open * (i / n - 0.5), deep = Math.sqrt(Math.max(0, fold * fold - (r * open / n) ** 2));
    pts.push([r * Math.sin(a), r0 - r * Math.cos(a), (i % 2 ? 0.5 : -0.5) * deep]);
  }
  tris.push(...cells(n, m));
  return form(pts, tris);
}
const random = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** by number, how each is made */
export const FORMS = [null, () => boatGeometry().translate(0, -BOAT.peak, 0), dartGeometry, crumpledGeometry, stubGeometry, peopleGeometry, fanGeometry];
