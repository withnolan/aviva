// The s13b bin: twelve items and a sheet's 128 scraps fall and the pointer shoves them about; none may end up in the wire, under the floor or in another one.
//   node work/scripts/lead/bin-check.mjs
import assert from 'node:assert';
globalThis.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };      // the bin's two canvas textures
const THREE = await import('three');
const { Cleanup } = await import('../../../docs/js/paper/cleanup.js');
const sheet = () => { const pieces = [0, 1, 2, 3].map(() => ({ object: new THREE.Group() })); return { object: new THREE.Group(), pieces, set() {}, update() {}, dispose() {} }; };
let worst = { wall: 0, rim: 0, floor: 0, pair: 0, scrap: 0 };
for (let seed = 1; seed <= 25; seed++) {
  const c = new Cleanup({ createSheet: sheet, shared: { uBlank: {} } }, { seed: seed * 977 }), B = c.bin, h = c.drop('scraps'), P = h.object.geometry.attributes.position;
  const scraps = () => h.S.forEach((s, i) => { for (let v = i * 6; v < i * 6 + 6; v++) { const d = Math.hypot(P.getX(v), P.getZ(v)), y = P.getY(v); worst.scrap = Math.max(worst.scrap, -y); if (y < B.H - 0.02 && y > 0.03) worst.scrap = Math.max(worst.scrap, s.into ? d - c._R(y) : c._R(y) - d); } });
  const bad = (when) => {
    for (const b of c.bodies) {
      const d = Math.hypot(b.p.x - B.c.x, b.p.z - B.c.z), y = b.p.y, R = c._R(y);
      if (y < B.H) worst.wall = Math.max(worst.wall, b.inside ? d + b.K.wall - R : R + b.K.wall - d);
      else worst.rim = Math.max(worst.rim, b.K.r + 0.004 - Math.hypot(d - B.R1, y - B.H));
      worst.floor = Math.max(worst.floor, b.K.rest - y);
    }
    if (when === 'end') for (const a of c.bodies) for (const b of c.bodies) if (a !== b && a.K.roll && b.K.roll) worst.pair = Math.max(worst.pair, (a.K.r + b.K.r) * 0.94 - a.p.distanceTo(b.p));
  };
  for (let i = 0; i < 600; i++) {
    if (i % 20 === 0 && i < 240) c.drop(['crumple', 'crumple', 'quarter', 'boat'][(i / 20) % 4]);
    if (i > 260 && i < 420) c.push(B.c.x + 0.3 * Math.cos(i / 9), 0.04, B.c.z + 0.3 * Math.sin(i / 7), 0.11, 1.1);
    c.update(1 / 60); bad(i === 599 ? 'end' : ''); if (i % 5 === 0) scraps();
  }
  assert(h.S.filter((s) => s.into).length > 70 && h.t > h.end, 'the scraps have not all come down');
}
// a thrown sheet gets where it was thrown: from beside the visitor at the opening, up to 25 mm off its middle; and off the wall, not through it
let inside = 0;
for (let i = 0; i < 40; i++) {
  const c = new Cleanup({ createSheet: sheet, shared: { uBlank: {} } }, { seed: 31 + i * 977 }), B = c.bin, a = i * 2.4, to = new THREE.Vector3(B.c.x + 0.025 * Math.cos(a), B.H + 0.03, B.c.z + 0.025 * Math.sin(a)), b = c.drop('crumple', { from: new THREE.Vector3(0, 0.19, 0.93), to }); let near = 9;
  for (let k = 0; k < 1600; k++) { c.update(1 / 240); near = Math.min(near, b.p.distanceTo(to)); }
  assert(near < 0.02, 'the arc misses its end by ' + near); if (b.inside && b.p.y < B.H) inside++;
  const w = c.drop('crumple', { from: new THREE.Vector3(0, 0.19, 0.93), to: new THREE.Vector3(-0.4, 0.3, -0.9) }); for (let k = 0; k < 300; k++) { c.update(1 / 60); assert(w.p.z > c.wall + 0.04, 'through the wall'); }
}
console.log('thrown at the bin:', inside, 'of 40 went in'); assert(inside > 34);
console.log('deepest overlap (mm):', Object.fromEntries(Object.entries(worst).map(([k, v]) => [k, +(v * 1000).toFixed(2)])));
assert(worst.wall < 0.0015 && worst.rim < 0.004 && worst.floor < 0.002 && worst.pair < 0.012 && worst.scrap < 0.001, 'something is stuck in something');
console.log('ok');
