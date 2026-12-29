// s06-printer.mjs (T27 + T28): 1440×900, ?nointro. Four shots: the s06 opening (heading, printer rising), mid-print (v1.4
// at the head), the torch (v2.0 at the head, the cursor on the watermark), the printout done (the last entry at the head).
// Then the reduced-motion page: the DOM list must show and the printer must stay off.
// Usage: node work/scripts/web/s06-printer.mjs [outDir] [torchX torchY]
import { launch } from './launch.mjs';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] || 'work/screenshots/build/t27-t28';
const TX = +(process.argv[3] || 1010), TY = +(process.argv[4] || 500);   // the watermark (0, -0.04 m) on the s06 sheet
mkdirSync(out, { recursive: true });
const browser = await launch();
const errors = [];
async function open(opts = {}, q = '?nointro') {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, ...opts })).newPage();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GL Driver Message|GPU stall/.test(t)) errors.push(m.type() + ': ' + t.slice(0, 200)); });
  await page.goto('http://localhost:8080/' + q, { waitUntil: 'load', timeout: 120000 });
  for (let i = 0; i < 400; i++) { if (await page.evaluate(() => !!(window.__aviva && window.__aviva.ready)).catch(() => false)) break; await page.waitForTimeout(100); }
  return page;
}
const go = (pg, key, p) => pg.evaluate(([key, p]) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(key), p), { immediate: true }); }, [key, p]);

const page = await open();
await go(page, 's05', 3); await page.waitForTimeout(3500);                // the printer is built on approach
const toEntry = (i, frac = 0) => page.evaluate(([i, frac]) => {           // entry i (+ frac toward the next) at the viewport's centre
  const els = document.querySelectorAll('#changelog .log__e'), r = (k) => { const b = els[k].getBoundingClientRect(); return b.top + scrollY + b.height / 2; };
  const y = r(i) + (els[i + 1] ? (r(i + 1) - r(i)) * frac : 0);
  window.__aviva.scroll.scrollTo(y - innerHeight / 2, { immediate: true });
}, [i, frac]);
const state = () => page.evaluate(() => {
  const C = window.__aviva.world.ctx, s = window.__aviva.scroll.byKey('s06');
  return { p: +(s.p ?? NaN).toFixed(2), f: +window.__aviva.E.print.f.toFixed(2), print: { on: C.print.on, live: C.print.live, rise: +(C.print.rise ?? 0).toFixed(2) },
    torch: { want: C.torch.want, k: +C.torch.k.toFixed(2), at: C.torch.at.map((v) => +v.toFixed(3)) },
    display: document.getElementById('s06-release-notes').__said, lamp: document.getElementById('s06-lamp').classList.contains('is-in') };
});
const shot = async (name) => { await page.screenshot({ path: `${out}/${name}.jpg`, quality: 80 }); const s = await state(); console.log(name, JSON.stringify(s)); if (s.print.live && s.print.rise < 0.5 && s.display !== Math.round(s.f)) errors.push(name + ': the display shows entry ' + s.display); };

await go(page, 's06', 0.1); await page.waitForTimeout(2500); await shot('s06-1-open');
await toEntry(3); await page.waitForTimeout(3000); await shot('s06-2-print');
await page.mouse.move(TX - 30, TY - 20); await toEntry(4, 0.3); await page.waitForTimeout(1500);
await page.mouse.move(TX, TY, { steps: 4 }); await page.waitForTimeout(2000); await shot('s06-3-torch');
await page.mouse.move(1420, 880);
const n = await page.evaluate(() => document.querySelectorAll('#changelog .log__e').length);
await toEntry(n - 1); await page.waitForTimeout(3000); await shot('s06-4-done');

// reduced motion: the DOM list, no printer, no lamp
const rp = await open({ reducedMotion: 'reduce' });
await go(rp, 's06', 1.2); await rp.waitForTimeout(2500);
console.log('reduced', JSON.stringify(await rp.evaluate(() => {
  const C = window.__aviva.world && window.__aviva.world.ctx, log = document.querySelector('#changelog');
  return { hasPrinter: document.getElementById('s06-release-notes').classList.contains('has-printer'), logOpacity: getComputedStyle(log).opacity,
    printLive: !!(C && C.print && C.print.live), lamp: document.getElementById('s06-lamp').classList.contains('is-in'), entries: log.querySelectorAll('.log__e').length };
})));
await rp.screenshot({ path: `${out}/s06-5-reduced.jpg`, quality: 70 });
// no WebGL (?nogl): the DOM list, and no lamp hint even with the pointer over where the sheet would be
const np = await open({}, '?nogl&nointro');
await np.evaluate(() => document.querySelectorAll('#changelog .log__e')[4].scrollIntoView({ block: 'center' })); await np.waitForTimeout(1200);
await np.mouse.move(TX - 20, TY - 20); await np.mouse.move(TX, TY, { steps: 4 }); await np.waitForTimeout(1200);
console.log('nogl', JSON.stringify(await np.evaluate(() => ({ cls: document.documentElement.className, hasPrinter: document.getElementById('s06-release-notes').classList.contains('has-printer'),
  logOpacity: getComputedStyle(document.querySelector('#changelog')).opacity, lamp: document.getElementById('s06-lamp').classList.contains('is-in') }))));
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
