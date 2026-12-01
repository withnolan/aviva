const base = process.argv[2];
const THREE = await import(base + '/node_modules/three/build/three.module.js');
const { CreaseRelief } = await import(base + '/docs/js/paper/relief.js');
const F = await import(base + '/docs/js/paper/folds.js');
const mesh = new THREE.Object3D(); mesh.position.set(0, 0.5, 0); mesh.rotation.y = 0.3;
const sets = [];
const sheet = { size: { w: 0.21, h: 0.297 }, pieces: [{ mesh }], object: mesh, set(s) { sets.push(s); return this; } };
const r = new CreaseRelief(sheet);
r.set({ draw: [1, 1, 1, 1, 1, 1, 1], k: 1 }).apply();
console.log('state folds:', F.creaseRelief(sheet.set && sets.at(-1).relief).length, 'crease lines:', F.reliefCreaseLines(sets.at(-1).relief).map((c) => c.strength.toFixed(2)).join(' '));
// hit: points 3 mm off each line's midpoint, and a point far from every line
for (const L of r.lines) { const mx = (L.a[0] + L.b[0]) / 2, my = (L.a[1] + L.b[1]) / 2, s = Math.hypot(...L.side);
  process.stdout.write(`hit ${L.n}:${r.hit(mx + L.side[0] / s * 0.003, my + L.side[1] / s * 0.003)} `); }
console.log(' far:', r.hit(-0.09, -0.14));
// pick: a camera ray through the rest point of line 3's midpoint, sheet turned 0.3 rad and lifted 0.5 m
const L3 = r.lines[2], mid = [(L3.a[0] + L3.b[0]) / 2, (L3.a[1] + L3.b[1]) / 2];
mesh.updateMatrixWorld(true);
const target = mesh.localToWorld(new THREE.Vector3(mid[0], mid[1], 0)), cam = new THREE.Vector3(0.2, 0.6, 1.3);
const rc = new THREE.Raycaster(cam, target.clone().sub(cam).normalize());
const pk = r.pick(rc); console.log('pick:', pk.n, pk.x.toFixed(4), pk.y.toFixed(4), 'expected', mid.map((v) => v.toFixed(4)).join(' '));
// springs: in, then back
r.preview(3, 1); let t = 0; const log = [];
for (let i = 0; i < 90; i++) { r.update(1 / 60); t += 1 / 60; if (i % 9 === 8) log.push(`${t.toFixed(2)}s:${r.p[2].toFixed(3)}`); }
console.log('in  ', log.join(' '));
r.preview(3, 0); log.length = 0; t = 0; let peak = 0;
for (let i = 0; i < 60; i++) { r.update(1 / 60); t += 1 / 60; peak = Math.min(peak, r.p[2]); if (i % 6 === 5) log.push(`${t.toFixed(2)}s:${r.p[2].toFixed(3)}`); }
console.log('back', log.join(' '), 'overshoot', peak.toFixed(3), 'moving', r.moving);
r.clear(); console.log('cleared ->', JSON.stringify(sets.at(-1)));
