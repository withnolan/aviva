// s06-printer.mjs (T27 + T28): 1440×900, ?nointro. Shot 1: the printer with entry 4 (v1.4) at the head. Shot 2: entry 5
// (v2.0, Watermarks) at the head with the cursor over the sheet: the torch and its hint.
import { launch } from './launch.mjs';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] || 'work/screenshots/build/t27-t28';
mkdirSync(out, { recursive: true });
const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text().slice(0, 200)); });
await page.goto('http://localhost:8080/?nointro', { waitUntil: 'load', timeout: 120000 });
for (let i = 0; i < 400; i++) { if (await page.evaluate(() => !!(window.__aviva && window.__aviva.ready)).catch(() => false)) break; await page.waitForTimeout(100); }
await page.evaluate(() => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey('s05'), 3), { immediate: true }); });
await page.waitForTimeout(3500);                                         // the printer is built on approach
const toEntry = (i, frac = 0) => page.evaluate(([i, frac]) => {           // entry i (+ frac toward the next) at the viewport's centre
  const els = document.querySelectorAll('#changelog .log__e'), r = (k) => { const b = els[k].getBoundingClientRect(); return b.top + scrollY + b.height / 2; };
  const y = r(i) + (els[i + 1] ? (r(i + 1) - r(i)) * frac : 0);
  window.__aviva.scroll.scrollTo(y - innerHeight / 2, { immediate: true });
}, [i, frac]);
const state = () => page.evaluate(() => { const C = window.__aviva.world.ctx; return { f: +window.__aviva.E.print.f.toFixed(2), print: { on: C.print.on, live: C.print.live, head: C.print.head }, torch: { want: C.torch.want, k: +C.torch.k.toFixed(2), at: C.torch.at.map((v) => +v.toFixed(3)) },
  label: document.getElementById('s06-print-v').textContent, lamp: document.getElementById('s06-lamp').classList.contains('is-in') }; });
await toEntry(3); await page.waitForTimeout(3000);
await page.screenshot({ path: `${out}/s06-printer.jpg`, quality: 80 });
console.log('printer', JSON.stringify(await state()));
await page.mouse.move(980, 430); await toEntry(4, 0.3); await page.waitForTimeout(1500);
await page.mouse.move(1000, 440, { steps: 4 }); await page.waitForTimeout(2000);
await page.screenshot({ path: `${out}/s06-torch.jpg`, quality: 80 });
console.log('torch', JSON.stringify(await state()));
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
