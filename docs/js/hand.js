// hand.js: whoever holds the weights in one hand (s04). Nobody is ever seen: only the shadow on the wall, a hand that takes the falling sheet by
// its upper edge and carries it to the line. A skeleton of joints with a body round it (tapered bones, a ball at each joint, a shirt cuff),
// one mesh that draws nothing and casts its shadow in the set's own sun, like the olive's stems (wall.js).
//
//   const H = createHand(); scene.add(H.object);
//   H.set({ at, turn, scale, open, wave, time });     // at: the pinch, world; turn: about it (rad); scale; open 1 .. pinched 0; wave: goodbye, 0..1
import * as THREE from 'three';

// millimetres from the pinch, x right, y up, z towards the visitor: each joint pinched, and (where it moves) open; then its radius
const J = {
  i0: [[0, 3, -4], [-20, 26, -4], 7], i1: [[15, 24, -4], [2, 42, -4], 7.6], i2: [[43, 43, -2], [36, 54, -2], 8.6], i3: [[84, 39, 0], null, 10.5],
  t0: [[3, -1, 5], [-8, -20, 5], 8.4], t1: [[33, -2, 5], [24, -10, 5], 9.8], t2: [[64, 2, 4], [60, -2, 4], 11], t3: [[106, 9, 2], null, 15],
  m0: [[34, 100, -2], [28, 106, -2], 6.8], m1: [[52, 97, -2], [47, 101, -2], 7.6], m2: [[76, 81, 0], null, 8.8], m3: [[95, 50, 0], null, 10.8],
  r0: [[66, 131, -2], [61, 136, -2], 6.4], r1: [[80, 119, -2], [77, 122, -2], 7.2], r2: [[97, 96, 0], null, 8.4], r3: [[107, 58, 0], null, 10.4],
  l0: [[107, 135, -2], [104, 139, -2], 5.4], l1: [[113, 119, -2], [112, 121, -2], 6.0], l2: [[121, 98, 0], null, 7.0], l3: [[120, 63, 0], null, 9.4],
  w: [[166, 26, 0], null, 24], c0: [[196, 41, 0], null, 33], c1: [[232, 58, 0], null, 36], e: [[1000, 384, 0], null, 52],
}, ELBOW = [420, 146];
const BONES = [['i0', 'i1'], ['i1', 'i2'], ['i2', 'i3'], ['t0', 't1'], ['t1', 't2'], ['t2', 't3'], ['m0', 'm1'], ['m1', 'm2'], ['m2', 'm3'], ['r0', 'r1'], ['r1', 'r2'], ['r2', 'r3'], ['l0', 'l1'], ['l1', 'l2'], ['l2', 'l3'],
  ['i3', 'w', 13, 24], ['m3', 'w', 13, 24], ['r3', 'w', 13, 24], ['l3', 'w', 12, 24], ['t3', 'w', 15, 23], ['i3', 't3', 10, 13], ['t2', 'i3', 7, 9], ['w', 'c0', 24, 27], ['c0', 'c1'], ['c1', 'e', 33, 52]];      // from, to, their radii where the body is not the joint's
const SIDES = 10;

export function createHand() {
  const ball = new THREE.IcosahedronGeometry(1, 1), bp = ball.attributes.position, names = Object.keys(J).filter((k) => k !== 'c0' && k !== 'c1' && k !== 'e'), n = BONES.length * SIDES * 2 + names.length * bp.count;
  const pos = new Float32Array(n * 3), idx = [];
  BONES.forEach((_, b) => { for (let s = 0; s < SIDES; s++) { const a = b * SIDES * 2 + s, c = b * SIDES * 2 + (s + 1) % SIDES; idx.push(a, c, a + SIDES, c, c + SIDES, a + SIDES); } });
  names.forEach((_, j) => { const o = BONES.length * SIDES * 2 + j * bp.count; for (let i = 0; i < bp.count; i++) idx.push(o + i); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
  const object = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); object.name = 'hand'; object.castShadow = true; object.frustumCulled = false; object.visible = false;
  const at = Object.fromEntries(Object.keys(J).map((k) => [k, new THREE.Vector3()])), d = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  return {
    object,
    set({ at: P, turn = 0, scale = 1, open = 0, wave = 0, time = 0 }) {
      const w = wave * 0.085 * Math.sin(time * 7.4), mm = scale * 0.001, [ex, ey] = ELBOW, c0 = Math.cos(turn), s0 = Math.sin(turn), c1 = Math.cos(turn + w), s1 = Math.sin(turn + w);      // it waves from the elbow
      object.position.copy(P); object.position.x += mm * (c0 * ex - s0 * ey - c1 * ex + s1 * ey); object.position.y += mm * (s0 * ex + c0 * ey - s1 * ex - c1 * ey); object.rotation.z = turn + w; object.scale.setScalar(mm);
      let k = 0; const put = (x, y, z) => { pos[k++] = x; pos[k++] = y; pos[k++] = z; };
      for (const j in J) { const [a, b] = J[j], q = at[j].fromArray(a); if (b) q.lerp(d.fromArray(b), open); if (j[1] < '2' && 'mrl'.includes(j[0])) { const w = 'mrl'.indexOf(j[0]); q.x += 1.6 * Math.sin(time * 0.9 + w * 0.8); q.y += 2.2 * Math.sin(time * 0.7 + w * 0.9); } }      // the free fingers are never quite still
      for (const [a, b, ra = J[a][2], rb = J[b][2]] of BONES) {
        d.subVectors(at[b], at[a]).normalize(); u.crossVectors(d, Z).normalize(); v.crossVectors(d, u);
        for (const [q, r] of [[at[a], ra], [at[b], rb]]) for (let s = 0; s < SIDES; s++) { const t = 2 * Math.PI * s / SIDES, c = Math.cos(t) * r, e = Math.sin(t) * r; put(q.x + u.x * c + v.x * e, q.y + u.y * c + v.y * e, q.z + u.z * c + v.z * e); }
      }
      for (const j of names) { const q = at[j], r = J[j][2]; for (let i = 0; i < bp.count; i++) put(q.x + bp.getX(i) * r, q.y + bp.getY(i) * r, q.z + bp.getZ(i) * r); }
      g.attributes.position.needsUpdate = true;
    },
  };
}
