const F = await import(process.argv[2]);
const lines = F.dartCreases();
console.log('svg:', lines.map((L) => L.svg.join(' ')).join(' | '));
const fmt = (v) => v.map((x) => (x * 1000).toFixed(2)).join(', ');
const facetN = (folds, x, y) => { const e = 0.002, P = F.foldPoint([x, y], folds), X = F.foldPoint([x + e, y], folds), Y = F.foldPoint([x, y + e], folds);
  const a = [X[0] - P[0], X[1] - P[1], X[2] - P[2]], b = [Y[0] - P[0], Y[1] - P[1], Y[2] - P[2]];
  const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n); return n.map((v) => v / l); };
const ang = (u, v) => Math.acos(Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])) * 180 / Math.PI;
for (const pv of [null, 3, 5, 6]) {
  const preview = [0, 0, 0, 0, 0, 0, 0]; if (pv) preview[pv - 1] = 1;
  const folds = F.creaseRelief({ k: 1, draw: 1, preview });
  console.log(`\npreview ${pv ?? '-'}: ${folds.length} folds`);
  for (const L of lines) {
    // dihedral across each crease at its midpoint, and the gap between points 0.2 mm either side
    const mx = (L.a[0] + L.b[0]) / 2, my = (L.a[1] + L.b[1]) / 2, sl = Math.hypot(...L.side), sx = L.side[0] / sl, sy = L.side[1] / sl;
    const o = 0.004, nIn = facetN(folds, mx - sx * o, my - sy * o), nOut = facetN(folds, mx + sx * o, my + sy * o);
    const p1 = F.foldPoint([mx - sx * 0.0002, my - sy * 0.0002], folds), p2 = F.foldPoint([mx + sx * 0.0002, my + sy * 0.0002], folds);
    const gap = Math.hypot(p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]) * 1000;
    // valley: the flap's normal tilts toward the line's inner side; report the signed sense via the z of the flap point
    console.log(`  crease ${L.n} ${L.kind.padEnd(8)} dihedral ${ang(nIn, nOut).toFixed(2)} deg, gap ${gap.toFixed(3)} mm`);
  }
  console.log('  corners TL', fmt(F.foldPoint([-0.105, 0.1485], folds)), ' TR', fmt(F.foldPoint([0.105, 0.1485], folds)), ' BL', fmt(F.foldPoint([-0.105, -0.1485], folds)), ' BR', fmt(F.foldPoint([0.105, -0.1485], folds)), ' centre', fmt(F.foldPoint([0, 0], folds)));
}
