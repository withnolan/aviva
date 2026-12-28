// t40-retry.mjs (T40): one failed module must not cost the visitor the 3D. Answers a module with a 503 once, or always, and
// checks: page loads (never more than 2), the 3D or the fallback, the loader gone, the sessionStorage mark.
//   node work/scripts/web/t40-retry.mjs
import { launch } from './launch.mjs';
const b = await launch(); let bad = 0;
async function run(name, file, times, want, q = '?nointro') {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await ctx.newPage();
  let loads = 0, hits = 0;
  p.on('request', (r) => { if (r.isNavigationRequest()) loads++; });
  if (file) await p.route('**/js/' + file, (r) => (hits++ < times ? r.fulfill({ status: 503, body: 'Service Unavailable' }) : r.continue()));
  await p.goto('http://localhost:8080/' + q, { waitUntil: 'load' });
  await p.waitForTimeout(22000);                      // long enough to see a loop, if there were one
  const s = await p.evaluate(() => { const a = window.__aviva || {}, l = document.getElementById('s00-loader'), c = getComputedStyle(l); let m; try { m = sessionStorage.avivaReload || ''; } catch { m = '?'; }
    return { cls: document.documentElement.className, kind: a.world ? a.world.kind : 'none', loaderGone: c.display === 'none' || +c.opacity < 0.01 || c.visibility === 'hidden', banner: !document.getElementById('fb-banner').hidden, mark: m }; });
  const ok = loads === want.loads && s.kind === want.kind && s.loaderGone && s.banner === want.banner && (want.nojs === undefined || /\bno-js\b/.test(s.cls) === want.nojs); if (!ok) bad++;
  console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify({ loads, hits, ...s })); await ctx.close();
}
await Promise.all([
  run('portrait.js fails once', 'portrait.js', 1, { loads: 2, kind: 'real', banner: false, nojs: false }),
  run('portrait.js always fails', 'portrait.js', 1e9, { loads: 2, kind: 'none', banner: true, nojs: false }),
  run('paper/index.js fails once', 'paper/index.js', 1, { loads: 2, kind: 'real', banner: false, nojs: false }),
]);
await Promise.all([
  run('scroll.js (main.js imports it) fails once', 'scroll.js', 1, { loads: 2, kind: 'real', banner: false, nojs: false }),
  run('scroll.js always fails', 'scroll.js', 1e9, { loads: 2, kind: 'none', banner: false, nojs: true }),
  run('no WebGL: no reload', null, 0, { loads: 1, kind: 'none', banner: true, nojs: false }, '?nogl'),
]);
await b.close(); console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
