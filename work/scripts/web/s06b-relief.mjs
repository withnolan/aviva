// s06b-relief.mjs (T30): the crease pattern at 1440x900: the lines drawing with the relief, a pointer preview on fold 3,
// keyboard preview on fold 5, the clear on leaving; reduced motion; ?nogl. Two screenshots.
// node work/scripts/web/s06b-relief.mjs [outDir]
import { launch } from './launch.mjs';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] || 'work/screenshots/build/t30';
mkdirSync(out, { recursive: true });
const browser = await launch();
const errors = [];
async function open(q = '?nointro', o = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, ...o })).newPage();
  page.on('pageerror', (e) => errors.push(q + ' pageerror: ' + String(e).slice(0, 200)));
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall/.test(m.text())) errors.push(q + ' ' + m.type() + ': ' + m.text().slice(0, 200)); });
  page.on('requestfailed', (r) => errors.push(q + ' failed: ' + r.url()));
  await page.goto('http://localhost:8080/' + q, { waitUntil: 'load', timeout: 120000 });
  for (let i = 0; i < 400; i++) { if (await page.evaluate(() => !!(window.__aviva && window.__aviva.ready)).catch(() => false)) break; await page.waitForTimeout(100); }
  return page;
}
const go = (page, key, p) => page.evaluate(([k, p]) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(k), p), { immediate: true }); }, [key, p]);
const state = (page) => page.evaluate(() => {
  const w = window.__aviva.world, R = w ? w.ctx.relief : null, sh = document.getElementById('s06b-sheet'), cs = sh ? getComputedStyle(sh) : null;
  const act = sh ? [...sh.querySelectorAll('.fold.is-active')].map((e) => e.id) : [];
  return { live: sh ? sh.classList.contains('is-live') : null, R: R ? { on: R.on, live: R.live, cur: R.cur, btn: R.btn, busy: R.busy } : null,
    box: cs ? [cs.getPropertyValue('--sx'), cs.getPropertyValue('--sy'), cs.getPropertyValue('--sw'), cs.getPropertyValue('--sh'), cs.getPropertyValue('--o')].map((v) => v.trim()).join(' ') : null,
    draw: sh ? [...sh.querySelectorAll('.fold')].map((e) => e.style.getPropertyValue('--draw') || '-').join(',') : null, act,
    programs: w ? w.stage.renderer.info.programs.length : 0, sec: (window.__aviva.scroll.byKey('s06b') || {}).p };
});
const shot = async (page, name) => { await page.screenshot({ path: `${out}/${name}.jpg`, quality: 82 }); console.log(name, JSON.stringify(await state(page))); };
let page = await open();
await page.waitForTimeout(3000);                                   // warm() (idle after the reveal) compiles the relief
await go(page, 's06', 2.4); await page.waitForTimeout(1500);
console.log('before', JSON.stringify(await state(page)));
await go(page, 's06b', 0.78); await page.waitForTimeout(2200); await page.mouse.move(1430, 880); await page.waitForTimeout(600);
await shot(page, 's06b-draw');
await go(page, 's06b', 1.02); await page.waitForTimeout(1800);
const b = await page.evaluate(() => { const cs = getComputedStyle(document.getElementById('s06b-sheet')); return ['--sx', '--sy', '--sw', '--sh'].map((k) => parseFloat(cs.getPropertyValue(k))); });
await page.mouse.move(b[0] + b[2] * 0.9, b[1] + b[3] * 0.2); await page.mouse.move(b[0] + b[2] * 0.75, b[1] + b[3] * (126.7 / 297), { steps: 5 });
await page.waitForTimeout(1300); await shot(page, 's06b-preview');
await page.mouse.move(1430, 880); await page.waitForTimeout(1200); console.log('released', JSON.stringify(await state(page)));
await page.focus('.s06b__num[data-fold="4"]'); await page.keyboard.press('Tab'); await page.waitForTimeout(300);
console.log('tab to 5', JSON.stringify(await state(page)));
await page.keyboard.press('Enter'); await page.waitForTimeout(1000); console.log('enter + 1 s', JSON.stringify(await state(page)));
await go(page, 's07', 0.6); await page.waitForTimeout(1500); console.log('s07', JSON.stringify(await state(page)));
await page.close();
page = await open('?nointro', { reducedMotion: 'reduce' });
await go(page, 's06b', 0.3); await page.waitForTimeout(2000); console.log('reduced', JSON.stringify(await state(page)));
await page.close();
page = await open('?nogl'); console.log('nogl', JSON.stringify(await state(page))); await page.close();
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
