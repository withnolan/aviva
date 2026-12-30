// s08-gens.mjs: the generations stand up one after another; point at one and it falls over and comes back; a pan of the scales goes down under the cursor; in the calm
// version they stand from the start. node work/scripts/web/s08-gens.mjs (docs/ served on 8080)
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [], ok = (n, v, note = '') => { console.log(v ? 'ok  ' : 'FAIL', n, note); if (!v) process.exitCode = 1; };
const go = (p, q) => p.evaluate((q) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey('s08'), q), { immediate: true }); }, q);
const open = async (opt = {}) => {
  const p = await b.newPage({ viewport: { width: 1100, height: 524 }, ...opt }); p.on('pageerror', (e) => errors.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await p.goto('http://localhost:8080/?nointro&debug&tier=2'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 }); await go(p, 0.5); await p.waitForTimeout(2500); return p;
};
const lie = (p) => p.evaluate(() => window.__aviva.world.debug().gens.gens.map((g) => +g.lie.toFixed(2))), up = (a) => a.filter((v) => v < 0.1).length;
await Promise.all([(async () => {
  const p = await open(); ok('one sheet stands on the stage', up(await lie(p)) === 1, (await lie(p)).join(' '));
  await go(p, 0.86); await p.waitForTimeout(4000); ok('then four', up(await lie(p)) === 4, (await lie(p)).join(' ')); await go(p, 1.12); await p.waitForTimeout(4000); ok('then all seven', up(await lie(p)) === 7);
  const at = await p.evaluate(() => { const g = window.__aviva.world.ctx.gens; return g.dom[3]; }); await p.mouse.move(at.x, at.y - 60, { steps: 3 });
  const most = await p.evaluate(async () => { const g = window.__aviva.world.debug().gens.gens[3]; let m = 0; const t = performance.now(); while (performance.now() - t < 4000) { m = Math.max(m, g.lie); await new Promise((r) => requestAnimationFrame(r)); } return m; }); ok('point at one: it falls over', most > 0.4, most.toFixed(2));
  await p.waitForTimeout(2500); ok('and comes back', up(await lie(p)) === 7, (await lie(p)).join(' '));
  await go(p, 1.8); await p.waitForTimeout(2500); const j = await p.evaluate(() => window.__aviva.world.ctx.gens.pans.jar); await p.mouse.move(j.x, j.y - 14, { steps: 4 }); await p.waitForTimeout(1500); ok('the pan goes down under the cursor', (await p.evaluate(() => window.__aviva.world.ctx.gens.tilt)) === 1);
})(), (async () => { const p = await open({ reducedMotion: 'reduce' }); ok('calm: they all stand', up(await lie(p)) === 7, (await lie(p)).join(' ')); })()]);
ok('no errors', errors.length === 0, errors.join(' | ')); await b.close();
