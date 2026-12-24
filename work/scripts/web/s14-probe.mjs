// s14-probe.mjs: the s14 / footer geometry at 1440×900 (how far s14's p can go, where the footer's top edge sits).
import { launch } from './launch.mjs';
const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
await page.goto('http://localhost:8080/?nointro', { waitUntil: 'load', timeout: 120000 });
for (let i = 0; i < 400; i++) { if (await page.evaluate(() => !!(window.__aviva && window.__aviva.ready)).catch(() => false)) break; await page.waitForTimeout(100); }
const info = await page.evaluate(() => {
  const S = window.__aviva.scroll, s14 = S.byKey('s14'), s15 = S.byKey('s15');
  return { vh: S.vh, max: S.max / S.vh, s14: { top: s14.top, h: s14.h, len: s14.len }, s15: { top: s15.top, h: s15.h }, pMax14: S.max / S.vh - s14.top };
});
console.log(JSON.stringify(info));
for (const p of [1.5, 1.8, 2.0, 2.2, 2.5]) {
  await page.evaluate((p) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey('s14'), p), { immediate: true }); }, p);
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => { const f = document.getElementById('s15-footer').getBoundingClientRect(); const S = window.__aviva.scroll; return { y: scrollY / S.vh, p14: S.byKey('s14').p, footTop: f.top }; });
  console.log(p, JSON.stringify(r));
}
await browser.close();
