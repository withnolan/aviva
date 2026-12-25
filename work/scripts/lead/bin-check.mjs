// The s13b bin: twelve items fall and the pointer shoves them about; none may end up in the wire, under the floor or in another one.
//   node work/scripts/lead/bin-check.mjs
import assert from 'node:assert';
globalThis.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };      // the bin's two canvas textures
const THREE = await import('three');
const { Cleanup } = await import('../../../docs/js/paper/cleanup.js');
const sheet = () => { const pieces = [0, 1, 2, 3].map(() => ({ object: new THREE.Group() })); return { object: new THREE.Group(), pieces, set() {}, update() {}, dispose() {} }; };
let worst = { wall: 0, rim: 0, floor: 0, pair: 0 };
for (let seed = 1; seed <= 25; seed++) {
  const c = new Cleanup({ createSheet: sheet }, { seed: seed * 977 }), B = c.bin;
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
    c.update(1 / 60); bad(i === 599 ? 'end' : '');
  }
}
console.log('deepest overlap (mm):', Object.fromEntries(Object.entries(worst).map(([k, v]) => [k, +(v * 1000).toFixed(2)])));
assert(worst.wall < 0.0015 && worst.rim < 0.004 && worst.floor < 0.002 && worst.pair < 0.012, 'something is stuck in something');
console.log('ok');
