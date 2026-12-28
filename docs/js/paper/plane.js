// plane.js: the paper plane as the sheet it really is. The seven creases of folds.dartPlane() all start at the nose and cut the sheet
// into sixteen facets; each has its own vertices, folded on the CPU, so every crease is sharp and no two layers cross (a grid folded in
// the vertex shader saw-tooths along the slanted creases). The wings curl a little, as paper that has been folded does.
//
//   const g = planeGeometry();             // the finished plane (t = 7) in the sheet's own frame, with the drawing's aRest
//   foldPlane(g, t, { face, flex });       // t 0..7 as in folds.dartPlane; flex: how far the wings are bent up (0 flat, 1 as folded)
//   flightGeometry({ rows, cols });        // the finished plane in the air: nose +z, up +y, span x, about its own middle
//
// How many layers of paper lie where (the light through it, material.js) follows from the same creases: planePlies().
import * as THREE from 'three';
import { A4, dartPlane, foldPoint } from './folds.js';

const D8 = Math.PI / 8, WING = Math.atan2(0.045, A4.h), CORNER = Math.atan2(A4.w / 2, A4.h);
// the creases as angles at the nose, from the middle of the sheet out to its top edge; the wing's crease goes through every layer
const CUTS = [0, WING, D8, 2 * D8 - WING, 2 * D8, 2 * D8 + WING, 3 * D8, 4 * D8 - WING, 4 * D8];

/** cols, rows: the cells of a facet, across and from the nose out */
export function planeGeometry({ cols = 4, rows = 8, t = 7, face = 1, flex = 1 } = {}) {
  const rest = [], index = [], hh = A4.h / 2, hw = A4.w / 2;
  for (const s of [1, -1]) for (let f = 0; f < 8; f++) {
    const a0 = CUTS[f], a1 = CUTS[f + 1], at = Array.from({ length: cols + 1 }, (_, i) => a0 + (a1 - a0) * (i / cols));
    if (a0 < CORNER && a1 > CORNER) at.splice(at.findIndex((a) => a > CORNER), 0, CORNER);                    // the sheet's own corner
    const o = rest.length / 2;
    for (const a of at) for (let j = 0; j <= rows; j++) {
      const far = Math.min(hw / Math.max(1e-6, Math.sin(a)), a < Math.PI / 2 - 1e-6 ? A4.h / Math.cos(a) : 1e9), r = far * (j / rows);
      rest.push(s * r * Math.sin(a), hh - r * Math.cos(a));
    }
    for (let i = 0; i < at.length - 1; i++) for (let j = 0; j < rows; j++) {
      const a = o + i * (rows + 1) + j, b = a + 1, c = a + rows + 1, d = c + 1;
      const q = j ? [a, b, d, a, d, c] : [a, b, d]; for (let k = 0; k < q.length; k += 3) index.push(q[k], q[k + (s > 0 ? 1 : 2)], q[k + (s > 0 ? 2 : 1)]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rest.length / 2 * 3), 3));
  g.setAttribute('aRest', new THREE.Float32BufferAttribute(rest, 2)); g.setIndex(index);
  return foldPlane(g, t, { face, flex });
}

const _o = [0, 0, 0], _r = [0, 0, 0];
export function foldPlane(g, t, { face = 1, flex = 1 } = {}) {
  const R = g.attributes.aRest, P = g.attributes.position, folds = dartPlane(t, { face }), hh = A4.h / 2, k = flex * THREE.MathUtils.smoothstep(t, 4, 7);
  for (let i = 0; i < R.count; i++) {
    const x = R.getX(i), y = R.getY(i), r = Math.hypot(x, hh - y), a = Math.atan2(Math.abs(x), hh - y), n = Math.floor(a / D8 - 1e-6);
    const w = Math.max(0, r * Math.sin((n % 2 ? (n + 1) * D8 - a : a - n * D8) - WING));                       // from the wing's crease out, where it comes to lie
    _r[0] = x; _r[1] = y; _r[2] = (n % 2 ? -1 : 1) * face * k * 1.3 * w * w;                                   // every layer bends the same way
    foldPoint(_r, folds, _o); P.setXYZ(i, _o[0], _o[1], _o[2]);
  }
  P.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

/** the finished plane as it flies */
export function flightGeometry(opt) {
  const g = planeGeometry(opt); g.rotateY(-Math.PI / 2); g.rotateX(Math.PI / 2); g.center(); return g;
}

/** the layers of paper over a point of the sheet (rest metres) once the plane is folded; closed: the two halves of the keel lie together */
export const PLIES_GLSL = /* glsl */`
float planePlies(vec2 p, float w, float closed) {
  vec2 q = vec2(abs(p.x), ${(A4.h / 2).toFixed(5)} - p.y); float r = length(q), a = atan(q.x, q.y);
  float f = abs(mod(a + ${D8.toFixed(6)}, ${(2 * D8).toFixed(6)}) - ${D8.toFixed(6)}), H = ${(A4.w / 2).toFixed(5)}; vec3 e = vec3(r * cos(f), r * sin(${(2 * D8).toFixed(6)} - f), r * cos(${(2 * D8).toFixed(6)} - f));
  float n = 1.0 + dot(vec3(1.0), 1.0 - smoothstep(vec3(H - w), vec3(H + w), e));
  return n * (1.0 + closed * (1.0 - smoothstep(-w, w, r * sin(f - ${WING.toFixed(6)}))));
}`;
