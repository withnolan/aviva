// s07b's fall of paper strips, without graphics: strips keep their length, leave the slot straight down, never lie in a hand that is held still, part so
// that the words behind them can be read, and run out when the feed stops.   node work/scripts/lead/shred-check.mjs
import assert from 'node:assert';
const { createShred, D, SLOT } = await import('../../../docs/js/shred.js');
const s = createShred(), { pos, away, K, N } = s.strips, V3 = { x: 0, y: 0, z: 0 };
s.set({ camera: { fov: 30, position: V3, quaternion: { x: 0, y: 0, z: 0, w: 1 } }, aspect: 2.1, drop: 1, fade: 1 });
const tan = Math.tan(Math.PI / 12), hand = (x, y) => [x / (tan * 2.1 * D), y / (tan * D)], SEG = 0.297 / (K - 1), W = 0.006, worst = { stretch: 0, slot: 0, hand: 0 };
const each = (f) => { for (let i = 0; i < N; i++) if (!away[i]) for (let k = 0; k < K; k++) f(i, k, (i * K + k) * 3); };
const words = () => { let n = 0; each((i, k, a) => { if (Math.abs(pos[a]) < 0.05 && pos[a + 1] > -0.13 && pos[a + 1] < -0.03) n++; }); return n; };
function run(seconds, flow, at, still) {
  let clear = 0, n = 0;
  for (let t = 0; t < seconds * 60; t++) {
    const p = at ? at(t / 60) : null; s.step(1 / 60, { flow, at: p && hand(...p) });
    each((i, k, a) => {
      assert(Number.isFinite(pos[a] + pos[a + 1] + pos[a + 2]), 'a strip blew up');
      if (k < K - 1) worst.stretch = Math.max(worst.stretch, Math.abs(Math.hypot(pos[a] - pos[a + 3], pos[a + 1] - pos[a + 4], pos[a + 2] - pos[a + 5]) / SEG - 1));
      if (!p && pos[a + 1] > SLOT - 0.03) worst.slot = Math.max(worst.slot, Math.abs(pos[a] - (Math.floor(i / 2) % 35 - 17) * W));
      if (p && still && t > 60) worst.hand = Math.max(worst.hand, 0.046 - Math.hypot(pos[a] - p[0], pos[a + 1] - p[1]));
    });
    if (t > seconds * 30) { clear += words(); n++; }
  }
  return clear / n;
}
const closed = run(4, true), open = run(4, true, () => [0, -0.02], true); run(3, true, (t) => [0.12 * Math.sin(7 * t), -0.05 + 0.08 * Math.cos(5 * t)]); run(1, true); run(3, false);
console.log('stretch', (worst.stretch * 100).toFixed(1) + ' %, sideways at the slot', (worst.slot * 1000).toFixed(1) + ' mm, into the hand', (worst.hand * 1000).toFixed(1) + ' mm; points before the words', closed.toFixed(0), '->', open.toFixed(0));
assert(worst.stretch < 0.3 && worst.slot < 0.015 && worst.hand < 0.012, 'the strips misbehave'); assert(closed > 100 && open < closed * 0.25, 'the strips do not part'); assert(!s.busy, 'strips left hanging after the feed stopped');
console.log('ok');
