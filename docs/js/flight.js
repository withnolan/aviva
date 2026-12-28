// flight.js: how paper moves through the air. Two paths, both closed forms of the scroll, so they run backwards as well:
//
//   planeAt(u, tan, aspect, pos, quat)     // s14: the plane once it is let go, u 0..1: into the wood, round to the left, back past the
//                                          // visitor with the sun in its wings, and out into the sun. Camera space (m); quat turns the
//                                          // flight frame (nose +z, up +y)
//   leaf(k, swings)                        // a sheet let go in still air, k 0..1: it slides from side to side (-1..1), slows and rises a
//                                          // little at each turn (0..1), and dips the edge it slides towards (tilt -1..1, + to the left)
import * as THREE from 'three';
import { SUN } from './wood.js';

// [u, x, y, depth] (m); past the last bend it flies at the sun
const PATH = [[0, 0, -0.02, 1.2], [0.15, -0.04, 0.05, 1.7], [0.30, -0.42, 0.16, 2.25], [0.42, -0.92, 0.17, 2.15], [0.54, -0.90, 0.04, 1.4], [0.665, -0.16, -0.045, 0.74], [0.77, 0.42, 0.03, 1.15],
  [0.86, 0.66, 0.17, 2.5], [0.93, 0.80, 0.36, 4.6], [1, 9 * SUN[0], 9 * SUN[1], 9]];
const slope = PATH.map((p, i) => { const a = PATH[Math.max(0, i - 1)], b = PATH[Math.min(PATH.length - 1, i + 1)]; return [1, 2, 3].map((k) => (b[k] - a[k]) / (b[0] - a[0])); });
/** the smooth curve through them (cubic Hermite) */
function at(u, out) {
  let i = 0; while (i < PATH.length - 2 && u > PATH[i + 1][0]) i++;
  const a = PATH[i], b = PATH[i + 1], h = b[0] - a[0], t = (u - a[0]) / h, t2 = t * t, t3 = t2 * t;
  const v = (k) => (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * h * slope[i][k - 1] + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * h * slope[i + 1][k - 1];
  return out.set(v(1), v(2), -v(3));
}
const A = new THREE.Vector3(), B = new THREE.Vector3(), F = new THREE.Vector3(), U = new THREE.Vector3(), X = new THREE.Vector3(), M = new THREE.Matrix4();
export function planeAt(u, pos, quat) {
  const h = 0.035; at(u, pos); at(u - h, A); at(u + h, B);
  F.subVectors(B, A).normalize(); U.addVectors(A, B).addScaledVector(pos, -2).divideScalar(h * h);      // its course, and which way that turns
  U.addScaledVector(F, -U.dot(F)).multiplyScalar(0.022); if (U.length() > 1.5) U.setLength(1.5); U.y += 1;                 // it leans into the turn
  X.crossVectors(U, F).normalize(); U.crossVectors(F, X); quat.setFromRotationMatrix(M.makeBasis(X, U, F));
}

export function leaf(k, swings) {
  const a = k * swings * 2 * Math.PI; return { side: Math.cos(a), rise: Math.cos(a) ** 2, tilt: Math.sin(a) };
}
