// The paper plane (paper/plane.js) at every stage of its folding: the paper never stretches (it rounds the middle crease, which holds eight layers), and no layer goes through another.
//   node work/scripts/lead/plane-check.mjs
import assert from 'node:assert';
const THREE = await import('three');
const { planeGeometry, foldPlane, flightGeometry } = await import('../../../docs/js/paper/plane.js');
const g = planeGeometry(), P = g.attributes.position, R = g.attributes.aRest, I = g.index.array, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), mm = (v) => +(v * 1000).toFixed(2);
let stretch = 0, sheet = 0;
for (let i = 0; i < I.length; i += 3) { const [u, v, w] = I.slice(i, i + 3); sheet += 0.5 * ((R.getX(v) - R.getX(u)) * (R.getY(w) - R.getY(u)) - (R.getX(w) - R.getX(u)) * (R.getY(v) - R.getY(u))); }
assert(Math.abs(sheet - 0.21 * 0.297) < 1e-8, 'the facets do not make up the sheet, or one faces the wrong way: ' + sheet);
for (const face of [1, -1]) for (let t = 0; t <= 7; t += 0.25) {
  foldPlane(g, t, { face, flex: 0 });
  for (let i = 0; i < I.length; i += 3) for (const [u, v] of [[0, 1], [1, 2], [2, 0]]) {
    a.fromBufferAttribute(P, I[i + u]); b.fromBufferAttribute(P, I[i + v]);
    stretch = Math.max(stretch, Math.abs(a.distanceTo(b) - Math.hypot(R.getX(I[i + u]) - R.getX(I[i + v]), R.getY(I[i + u]) - R.getY(I[i + v]))));
  }
}
// folded: a needle through the wing and one through the keel meet the layers one after another, never two in the same place
foldPlane(g, 7, { flex: 0 }); g.computeBoundingBox(); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster();
let least = 1;
const needle = (from, dir) => { ray.set(new THREE.Vector3(...from), new THREE.Vector3(...dir)); const h = ray.intersectObject(m).map((x) => x.distance); for (let i = 1; i < h.length; i++) least = Math.min(least, h[i] - h[i - 1]); return h.length; };
const wing = needle([-0.2, 0.071, 0.009], [1, 0, 0]), keel = needle([-0.006, 0.071, 0.2], [0, 0, -1]);
const f = flightGeometry(); f.computeBoundingBox(); const s = f.boundingBox.getSize(new THREE.Vector3());
console.log({ stretch: mm(stretch), least: mm(least), wing, keel, span: mm(s.x), height: mm(s.y), length: mm(s.z), triangles: I.length / 3 });
f.computeVertexNormals(); const nose = f.boundingBox.max.z; let tip = 0; for (let i = 0; i < f.attributes.position.count; i++) if (f.attributes.position.getZ(i) > nose - 0.002) tip = Math.max(tip, Math.abs(f.attributes.position.getX(i)));
let low = [1, 0]; for (let i = 0; i < f.attributes.position.count; i++) if (f.attributes.position.getY(i) < low[0]) low = [f.attributes.position.getY(i), f.attributes.position.getX(i)];
assert(stretch < 0.003 && least > 0.0001 && wing === 4 && keel === 8, 'the plane is folded through itself');
assert(tip < 0.004 && Math.abs(low[1]) < 0.004, 'it does not fly nose first, keel down: ' + [tip, low]);
console.log('ok');
