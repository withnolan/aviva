// The loading screen (js/loader.js, js/pages.js): the pages turn, the last one uncovers the site and the worker is gone; a wheel turn hurries it;
// without the worker, or in the calm version, the sunrise is the loading screen.   $S/ws.sh node work/scripts/lead/pages-check.mjs
import assert from 'node:assert';
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
async function run(name, { q = '?tier=2', opt = {}, block = false, wheel = false }, want) {
  const p = await (await b.newContext({ viewport: { width: 900, height: 480 }, ...opt })).newPage(), e = []; p.on('pageerror', (x) => e.push(x.message));
  if (block) await p.route('**/js/pages.js', (r) => r.fulfill({ status: 404, body: '' }));
  await p.addInitScript(() => { window.seen = []; const s = () => { const l = document.getElementById('s00-loader'); if (l && l.className !== seen.at(-1)) seen.push(l.className); }; new MutationObserver(s).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); });
  await p.goto('http://localhost:8080/' + q); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 }); const t = Date.now();
  if (wheel) { await p.mouse.move(400, 200); await p.mouse.wheel(0, 200); }
  await p.waitForFunction(() => document.getElementById('s00-loader').classList.contains('is-gone'), null, { timeout: 30000 }); const ms = Date.now() - t; await p.waitForTimeout(300);
  const s = await p.evaluate(() => ({ seen, pages: !!window.avivaPages, on: !!(window.avivaPages && window.avivaPages.on), l1: document.querySelector('.hero__l1').classList.contains('is-in') }));
  const had = s.seen.some((c) => /has-pages/.test(c)), drawn = s.seen.some((c) => /is-on/.test(c)); console.log(name, { ms, had, drawn, on: s.on, l1: s.l1, errors: e });
  assert(!e.length && !s.on && s.l1 && had === want.had && drawn === want.drawn, name); await p.close(); return ms;
}
// one after another: with several pages sharing a processor the site is ready before the first sheet is drawn
const full = await run('pages', {}, { had: true, drawn: true }), quick = await run('a wheel turn', { wheel: true }, { had: true, drawn: true });
await run('no worker', { block: true, q: '?tier=1' }, { had: true, drawn: false }); await run('calm', { opt: { reducedMotion: 'reduce' }, q: '?tier=1' }, { had: false, drawn: false });
console.log('ok', { full, quick }); await b.close();
