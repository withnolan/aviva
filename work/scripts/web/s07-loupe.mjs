// s07 magnifying glass: follows the mouse, stays off the heading and on screen, moves with the arrow keys, draws only a circle.
import { chromium } from 'playwright';
import assert from 'node:assert';
const out = process.argv[2] || 'work/screenshots/s07-loupe', [w, h] = (process.env.SIZE || '1536x730').split('x').map(Number);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: w, height: h } }), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => /shader|program|THREE/i.test(m.text()) && m.type() === 'error' && errs.push(m.text().slice(0, 300)));
await p.goto('http://localhost:8080/?nointro&debug&tier=2' + (process.env.Q || '')); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 });
await p.evaluate(() => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey('s07'), 1.6), { immediate: true }); }); await p.waitForTimeout(5000);
const box = () => p.locator('#loupe-bar').boundingBox(), head = await p.locator('.s07__head').boundingBox(), shot = (n) => p.screenshot({ path: `${out}-${n}.jpg`, type: 'jpeg', quality: 88 });
await shot('rest');
for (const [n, x, y] of [['cursor', w * 0.7, h * 0.45], ['over-heading', 40, h * 0.5], ['corner', w - 5, h - 5]]) {
  await p.mouse.move(x, y); await p.waitForTimeout(4500); const r = await box(); console.log(n, Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2), 'cursor', Math.round(x), Math.round(y));
  assert(r.x > head.x + head.width - 4 && r.x + r.width < w && r.y > 0 && r.y + r.height < h, n + ': over the heading or off screen');
  if (n === 'cursor') { assert(Math.abs(r.x + r.width / 2 - x) < 12, 'not on the cursor'); await shot(n); }
}
const x0 = (await box()).x; await p.focus('#loupe-bar'); for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(3500); assert((await box()).x < x0 - 20, 'the arrow keys do nothing');
console.log(await p.getAttribute('#loupe-bar', 'aria-valuetext')); assert.deepEqual(errs, []); console.log('ok'); await b.close();
