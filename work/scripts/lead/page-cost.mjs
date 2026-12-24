// What the page costs the browser during a scroll, WITHOUT the 3D drawing (render is stubbed): script, style, layout, paint per section.
//   node work/scripts/lead/page-cost.mjs [base] [from] [to]   (from/to: share of the page, 0-1)
import { chromium } from 'playwright';
const [base = 'http://localhost:8080', from = 0, to = 1] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1536, height: 730 } });
await p.goto(`${base}/?nointro&debug&tier=2`); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 }); await p.waitForTimeout(3000);
if (!process.env.GL) await p.evaluate(() => { window.__aviva.world.stage.renderer.render = () => {}; });
const c = await p.context().newCDPSession(p); await c.send('Performance.enable');
const M = async () => Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
await p.evaluate(() => { window.__n = 0; const t = () => { window.__n++; requestAnimationFrame(t); }; t(); });
const secs = await p.evaluate(() => window.__aviva.scroll.secs.map((s) => [s.key, s.top, s.bot]));
console.log('sec     frames  ms/frame: script  style  layout  all | layouts/f restyles/f');
for (const [k, top, bot] of secs.slice(Math.floor(from * secs.length), Math.ceil(to * secs.length))) {
  await p.evaluate((y) => window.__aviva.scroll.scrollTo(y * innerHeight, { immediate: true }), top); await p.waitForTimeout(300);
  const a = await M(), n0 = await p.evaluate(() => window.__n);
  await p.evaluate(([y]) => new Promise((r) => { const s = scrollY, e = y * innerHeight, t0 = performance.now(); const f = (t) => { const k = Math.min(1, (t - t0) / 2000); window.scrollTo(0, s + (e - s) * k); k < 1 ? requestAnimationFrame(f) : r(); }; requestAnimationFrame(f); }), [bot]);
  const z = await M(), n = (await p.evaluate(() => window.__n)) - n0, d = (m) => (z[m] - a[m]) * 1000 / n;
  console.log(k.padEnd(7), String(n).padStart(6), '           ', d('ScriptDuration').toFixed(1).padStart(6), d('RecalcStyleDuration').toFixed(1).padStart(6), d('LayoutDuration').toFixed(1).padStart(7), d('TaskDuration').toFixed(1).padStart(5), '|', ((z.LayoutCount - a.LayoutCount) / n).toFixed(1), ((z.RecalcStyleCount - a.RecalcStyleCount) / n).toFixed(1));
}
await b.close();
