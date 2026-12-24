// s13b-cleanup.mjs (T37): the cleanup at 1440×900 with a session of 2 crumples + 1 torn sheet (4 quarters), injected
// through ui.consume (the same call the s03/s05/s10 gestures make); the camera lowering at the end of s13, the drip,
// the cursor's push, the lift to s14; then an empty session (n = 1). ?nointro.
// node work/scripts/web/s13b-cleanup.mjs [outDir]
import { launch } from './launch.mjs';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] || 'work/screenshots/build/t37';
mkdirSync(out, { recursive: true });
const browser = await launch();
const errors = [];
async function open() {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text().slice(0, 200)); });
  await page.goto('http://localhost:8080/?nointro', { waitUntil: 'load', timeout: 120000 });
  for (let i = 0; i < 400; i++) { if (await page.evaluate(() => !!(window.__aviva && window.__aviva.ready)).catch(() => false)) break; await page.waitForTimeout(100); }
  return page;
}
const go = (page, key, p) => page.evaluate(([k, p]) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(k), p), { immediate: true }); }, [key, p]);
const state = (page) => page.evaluate(() => {
  const C = window.__aviva.world.ctx.clean, b = [...document.querySelectorAll('#s13b-session [data-variant]')].filter((e) => !e.hidden).map((e) => e.dataset.variant);
  let obj = null; window.__aviva.world.stage.scene.traverse((o) => { if (o.name === 'paper.cleanup') obj = o; });
  return { on: C.on, live: C.live, n: C.n, i: C.i, busy: +C.busy.toFixed(2), vis: obj ? obj.visible : 'none', h3: document.getElementById('s13b-h3').textContent,
    body: b, sr: document.getElementById('s13b-sr').textContent, debris: window.__aviva.E.session.debris.length };
});
const SHOTS = new Set(['s13b-settled', 's13b-p1.3']);   // lean: only these are saved; the rest log their state
const shot = async (page, name) => { if (SHOTS.has(name)) await page.screenshot({ path: `${out}/${name}.jpg`, quality: 80 }); console.log(name, JSON.stringify(await state(page))); };

// 1) a session with debris
let page = await open();
await page.evaluate(() => { const ui = window.__aviva.ui; ui.consume(null, ['crumple']); ui.consume(null, ['quarter', 'quarter', 'quarter', 'quarter']); ui.consume(null, ['crumple']); });
await go(page, 's13', 1.0); await page.waitForTimeout(2500);           // the cleanup is built on approach
await go(page, 's13', 1.85); await page.waitForTimeout(2000); await shot(page, 's13-p1.85');
await go(page, 's13b', 0.12); await page.waitForTimeout(700); await shot(page, 's13b-drip1');
await page.waitForTimeout(900); await shot(page, 's13b-drip2');
await page.waitForTimeout(3000); await shot(page, 's13b-settled');
// the push: sweep the cursor across the floor in front of the bin
await page.mouse.move(700, 700);
for (let i = 0; i <= 10; i++) await page.mouse.move(700 + i * 40, 690 - i * 6, { steps: 2 });
await page.waitForTimeout(400); await shot(page, 's13b-push');
await page.waitForTimeout(2500); await shot(page, 's13b-pushed');
await go(page, 's13b', 0.6); await page.waitForTimeout(1500); await shot(page, 's13b-p0.6');
await go(page, 's13b', 1.3); await page.waitForTimeout(1500); await shot(page, 's13b-p1.3');
await go(page, 's13b', 1.45); await page.waitForTimeout(1500); await shot(page, 's13b-p1.45');
await go(page, 's14', 0.15); await page.waitForTimeout(1500); await shot(page, 's14-p0.15');
await page.close();

// 2) an empty session
page = await open();
await go(page, 's13', 1.0); await page.waitForTimeout(2500);
await go(page, 's13b', 0.4); await page.waitForTimeout(2500); await shot(page, 's13b-empty');
await page.close();
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
