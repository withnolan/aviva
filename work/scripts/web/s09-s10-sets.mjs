// s09-s10-sets.mjs (T19 + T16): one 1440×900 shot of each set. s09 at 2.35 vh (the shredder's quote, the dog-ear) with
// the cursor on the floor; s10 at 1.2 vh after a vote for A (the applause, the board in its window). ?nointro.
import { launch } from './launch.mjs';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] || 'work/screenshots/build/t19-t16';
mkdirSync(out, { recursive: true });
const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text().slice(0, 200)); });
await page.goto('http://localhost:8080/?nointro', { waitUntil: 'load', timeout: 120000 });
for (let i = 0; i < 400; i++) { if (await page.evaluate(() => !!(window.__aviva && window.__aviva.ready)).catch(() => false)) break; await page.waitForTimeout(100); }
const go = (k, p) => page.evaluate(([k, p]) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(k), p), { immediate: true }); }, [k, p]);
await go('s08', 1.0); await page.waitForTimeout(3000);                 // the review set is built on approach
await page.mouse.move(1010, 800);
await go('s09', 2.35); await page.waitForTimeout(3000);
await page.mouse.move(1020, 805, { steps: 3 }); await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/s09.jpg`, quality: 80 });
console.log('s09', JSON.stringify(await page.evaluate(() => { const R = window.__aviva.world.ctx.revs; return { on: R.on, cur: R.cur, show: R.show, hover: R.hover, cue: window.__aviva.E.cues.dogEar,
  q: [...document.querySelectorAll('.reviews .review')].findIndex((e) => e.classList.contains('is-cur')) }; })));
await go('s10', 1.2); await page.waitForTimeout(2500);
await page.click('#s10-votes [data-vote="a"]'); await page.mouse.move(400, 500, { steps: 4 }); await page.waitForTimeout(2600);
await page.screenshot({ path: `${out}/s10.jpg`, quality: 80 });
console.log('s10', JSON.stringify(await page.evaluate(() => { const A = window.__aviva.world.ctx.arena; return { on: A.on, votes: A.votes, win: A.win, lab: A.lab, kA: +A.kA.toFixed(2), kB: +A.kB.toFixed(2) }; })));
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
