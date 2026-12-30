// s06b-tunnel.mjs: the wind tunnel: the fan turns, the cursor holds a thread of smoke, which goes round the sheet and never through it; pointing at a fold lifts it;
// the smoke is gone before the camera flies into the paper; in the calm version everything rests. node work/scripts/web/s06b-tunnel.mjs (docs/ served on 8080)
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [], ok = (n, v, note = '') => { console.log(v ? 'ok  ' : 'FAIL', n, note); if (!v) process.exitCode = 1; }, W = 1000, H = 476;
const go = (p, key, q) => p.evaluate(([key, q]) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(key), q), { immediate: true }); }, [key, q]);
const open = async (opt = {}) => {
  const p = await b.newPage({ viewport: { width: W, height: H }, ...opt }); p.on('pageerror', (e) => errors.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await p.goto('http://localhost:8080/?nointro&debug&tier=2'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 }); await go(p, 's06b', 0.9);
  await p.waitForFunction(() => { const w = window.__aviva.world, t = w && w.debug().tunnel; return t && t.ready && t.object.visible; }, null, { timeout: 40000 }); return p;
};
// the fan's angle, the cursor's thread as [x, y (half windows), in front of the sheet?, how much], the sheet's half size
const look = (p) => p.evaluate(() => { const o = window.__aviva.world.debug().tunnel.object.children, u = o[0].material.uniforms, g = o[2].geometry.attributes, P = g.position.array, K = g.aK.array, a = innerWidth / innerHeight, t = []; for (let i = 0; i < P.length / 3; i++) t.push([P[i * 3] * a, P[i * 3 + 1], P[i * 3 + 2] < 1, K[i * 4 + 1]]); return { fan: u.uFan.value.x, t, w: u.uSheet.value.x, h: u.uSheet.value.y, smoke: o[2].visible, fold: window.__aviva.world.ctx.relief.fold }; });
await Promise.all([(async () => {
  const p = await open(), at = [460, 190]; await p.mouse.move(...at); const a = await look(p); await p.waitForFunction((t) => window.__aviva.world.debug().tunnel.object.children[0].material.uniforms.uT.value > t + 5, await p.evaluate(() => window.__aviva.world.debug().tunnel.object.children[0].material.uniforms.uT.value), { timeout: 60000 }); const c = await look(p);
  ok('the fan turns', c.fan > a.fan + 0.5, (c.fan - a.fan).toFixed(2)); const want = [(at[0] / W * 2 - 1) * W / H, 1 - at[1] / H * 2]; ok('the smoke starts at the cursor', Math.hypot(c.t[0][0] - want[0], c.t[0][1] - want[1]) < 0.03);
  const seen = c.t.filter((q) => q[3] > 0.02), round = seen.findIndex((q, i) => i && !q[2] && seen[i - 1][2]); ok('it gets behind the sheet', round > 0, `${seen.length} puffs`); if (round > 0) { const q = seen[round]; ok('and goes round it, not through it', Math.abs(q[0]) > c.w * 0.97 || Math.abs(q[1]) > c.h * 0.97, `${q[0].toFixed(2)}, ${q[1].toFixed(2)} of ${c.w.toFixed(2)}, ${c.h.toFixed(2)}`); }
  await p.mouse.move(W / 2, H / 2 + c.h * H / 2 * 0.5, { steps: 6 }); await p.waitForTimeout(1500); ok('pointing at the middle lifts fold 5', (await look(p)).fold === 5, String((await look(p)).fold));
  await go(p, 's07', 0.2); await p.waitForTimeout(1200); ok('no smoke on the way into the paper', !(await look(p)).smoke);
})(), (async () => {
  const p = await open({ reducedMotion: 'reduce' }); await p.waitForTimeout(2500); const a = await look(p); await p.waitForTimeout(3000); const c = await look(p); ok('calm: everything rests', a.fan === c.fan && a.t.every((q, i) => q[0] === c.t[i][0]) && a.t.some((q) => q[3] > 0.05));
})()]);
ok('no errors', errors.length === 0, errors.join(' | ')); await b.close();
