// s14-flock.mjs (T38): the scroll-scrubbed release above the footer, the flock after it (with and without the cursor in
// its path), and the button path (release at p 1.2, flock under the head), then the end frame. 1440×900, ?nointro.
// node work/scripts/web/s14-flock.mjs [outDir]
import { launch } from './launch.mjs';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] || 'work/screenshots/build/t38';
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
const go = (page, p) => page.evaluate((p) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey('s14'), p), { immediate: true }); }, p);
const state = (page) => page.evaluate(() => {
  const w = window.__aviva.world, F = w.ctx.flock, S = window.__aviva.scroll, s14 = S.byKey('s14');
  const foot = document.getElementById('s15-footer').getBoundingClientRect().top;
  const cr = document.getElementById('s14-credit').getBoundingClientRect(), st = document.getElementById('s14-status').getBoundingClientRect();
  const ga = document.getElementById('s14-ga');
  return { p: +s14.p.toFixed(3), foot: Math.round(foot), rel: { ...w.ctx.rel }, F: { on: F.on, launched: F.launched, flying: F.flying },
    credit: Math.round(cr.top + cr.height / 2), status: Math.round(st.top), ga: ga.hidden ? 'hidden' : Math.round(ga.getBoundingClientRect().top),
    statusText: document.getElementById('s14-status').textContent };
});

// 1) the scroll path: the fold and the glide while the footer rises
let page = await open();
for (const p of [1.9, 2.1, 2.25, 2.38, 2.5]) {
  await go(page, p); await page.waitForTimeout(p === 2.5 ? 1200 : 2500);
  await page.screenshot({ path: `${out}/scroll-p${p}.jpg`, quality: 80 });
  console.log('scroll', p, JSON.stringify(await state(page)));
}
// the flock crossing (no cursor), then with the cursor parked in its path
for (const t of [1, 2, 3]) { await page.waitForTimeout(1000); await page.screenshot({ path: `${out}/flock-t${t}.jpg`, quality: 80 }); console.log('flock t', t, JSON.stringify(await state(page))); }
await page.close();

page = await open();
await go(page, 2.5); await page.waitForTimeout(1500);
await page.mouse.move(600, 160);
for (const t of [1, 2, 3]) { await page.mouse.move(560 + t * 40, 160, { steps: 2 }); await page.waitForTimeout(1000); await page.screenshot({ path: `${out}/avoid-t${t}.jpg`, quality: 80 }); }
console.log('avoid', JSON.stringify(await state(page)));
await page.close();

// 2) the button path: release at p 1.2 (no footer), the flock under the head, then the end frame
page = await open();
await go(page, 1.2); await page.waitForTimeout(2500);
await page.click('#s14-release-btn');
for (const t of [1.5, 3.2, 4.5, 6]) {
  await page.waitForTimeout(t === 1.5 ? 1500 : (t === 3.2 ? 1700 : t === 4.5 ? 1300 : 1500));
  await page.screenshot({ path: `${out}/button-t${t}.jpg`, quality: 80 });
  console.log('button', t, JSON.stringify(await state(page)));
}
await go(page, 2.5); await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/button-end.jpg`, quality: 80 });
console.log('button end', JSON.stringify(await state(page)));
await page.close();
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
