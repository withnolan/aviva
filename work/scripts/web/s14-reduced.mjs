// s14-reduced.mjs (T38): reduced motion at the end of the page: the release fades, no flock, the GA line shows.
import { launch } from './launch.mjs';
const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })).newPage();
const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
await page.goto('http://localhost:8080/?nointro', { waitUntil: 'load', timeout: 120000 });
for (let i = 0; i < 400; i++) { if (await page.evaluate(() => !!(window.__aviva && window.__aviva.ready)).catch(() => false)) break; await page.waitForTimeout(100); }
for (const p of [2.3, 2.5]) {
  await page.evaluate((p) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey('s14'), p), { immediate: true }); }, p);
  await page.waitForTimeout(2500);
}
await page.screenshot({ path: 'work/screenshots/build/t38/reduced-end.jpg', quality: 80 });
console.log(JSON.stringify(await page.evaluate(() => { const F = window.__aviva.world.ctx.flock, ga = document.getElementById('s14-ga');
  return { flock: { on: F.on, launched: F.launched }, ga: !ga.hidden, status: document.getElementById('s14-status').textContent, head: getComputedStyle(document.querySelector('.s14__head')).opacity }; })));
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
