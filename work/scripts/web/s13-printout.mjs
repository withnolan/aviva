// s13-printout.mjs (T36): the s13 printout at 1440x900: the lazy build from mid-s12, the grid held on its page band,
// a page corner lifting under the cursor, the .obj viewer (drag + arrow keys), the hand-over to s13b; then the
// reduced-motion and no-WebGL pages (state only). ?nointro. Three screenshots.
// node work/scripts/web/s13-printout.mjs [outDir]
import { launch } from './launch.mjs';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] || 'work/screenshots/build/t36';
mkdirSync(out, { recursive: true });
const browser = await launch();
const errors = [];
async function open(q = '?nointro', ctxOpts = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, ...ctxOpts })).newPage();
  page.on('pageerror', (e) => errors.push(q + ' pageerror: ' + String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(q + ' ' + m.type() + ': ' + m.text().slice(0, 200)); });
  page.on('requestfailed', (r) => errors.push(q + ' failed: ' + r.url()));
  await page.goto('http://localhost:8080/' + q, { waitUntil: 'load', timeout: 120000 });
  for (let i = 0; i < 400; i++) { if (await page.evaluate(() => !!(window.__aviva && window.__aviva.ready)).catch(() => false)) break; await page.waitForTimeout(100); }
  return page;
}
const go = (page, key, p) => page.evaluate(([k, p]) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(k), p), { immediate: true }); }, [key, p]);
const goPx = (page, y) => page.evaluate((y) => window.__aviva.scroll.scrollTo(y, { immediate: true }), y);
const state = (page) => page.evaluate(() => {
  const w = window.__aviva.world, P = w && w.ctx.pr, L = window.__aviva.E && window.__aviva.E.layout;
  let pr = null, ov = null; if (w) w.stage.scene.traverse((o) => { if (o.name === 'paper.printout') pr = o; if (o.name === 'paper.objviewer') ov = o; });
  const sec = document.getElementById('s13-paper');
  return { cls: document.documentElement.classList.contains('has-printout'), pr: P ? { live: P.live, w: +P.w.toFixed(3), sy: +P.sy.toFixed(1), busy: P.busy } : null,
    vis: pr ? pr.visible : 'none', ov: ov ? { vis: ov.visible, s: +ov.scale.x.toFixed(3) } : 'none', secVh: +(sec.offsetHeight / innerHeight).toFixed(3),
    band: L && L.s13 ? Math.round(L.s13.y) : null, slot: L && L.s13m ? [Math.round(L.s13m.x), Math.round(L.s13m.y), L.s13m.s] : null,
    yaw: (() => { let y = null; if (ov) ov.traverse((o) => { if (o.type === 'Group' && o !== ov && y === null) y = +o.rotation.y.toFixed(3); }); return y; })(), programs: w ? w.stage.renderer.info.programs.length : 0 };
});
const shot = async (page, name) => { await page.screenshot({ path: `${out}/${name}.jpg`, quality: 82 }); console.log(name, JSON.stringify(await state(page))); };

let page = await open();
console.log('boot', JSON.stringify(await state(page)));
await go(page, 's12', 2.2); await page.waitForTimeout(400);
const t0 = Date.now();
for (let i = 0; i < 120; i++) { if (await page.evaluate(() => window.__aviva.world.ctx.pr.live)) break; await page.waitForTimeout(100); }
console.log('built in ~' + (Date.now() - t0) + ' ms', JSON.stringify(await state(page)));
const keys0 = await page.evaluate(() => window.__aviva.world.stage.renderer.info.programs.map((p) => p.cacheKey));
// 0) the top of s13: the head, the title, the download row and the viewer (the band still below the screen)
const slot = await page.evaluate(() => window.__aviva.E.layout.s13m);
await goPx(page, slot.y - 900 * 0.55); await page.waitForTimeout(2600);
console.log('new programs on the first s13 frames:', await page.evaluate((k0) => { const s = new Set(k0), c = {}; for (const p of window.__aviva.world.stage.renderer.info.programs) if (!s.has(p.cacheKey)) c[p.name] = (c[p.name] || 0) + 1; return JSON.stringify(c); }, keys0));
await shot(page, 's13-top');
// 1) the band centred a little above the middle
const bandY = await page.evaluate(() => window.__aviva.E.layout.s13.y);
await goPx(page, slot.y - 900 * 0.24); await page.waitForTimeout(2600);
await page.mouse.move(1430, 30);
await page.waitForTimeout(600); await shot(page, 's13-grid');
// 2) the cursor on the near-right quadrant of page 6 (lower row, second from the left): its near-right corner lifts
const pt = await page.evaluate(() => {
  let pr = null; window.__aviva.world.stage.scene.traverse((o) => { if (o.name === 'paper.printout') pr = o; });
  const c = pr.children[5]; const v = c.getWorldPosition(c.position.clone()); v.x += 0.08; v.z += 0.115; v.y = 0;
  const o = {}; window.__aviva.world.stage.toScreen(v, o); return o;
});
await page.mouse.move(pt.x - 60, pt.y - 40); await page.mouse.move(pt.x, pt.y, { steps: 6 });
await page.waitForTimeout(1400); await shot(page, 's13-curl');
// 3) the viewer: dragged, then turned with the keys (state only)
await goPx(page, slot.y - 900 * 0.5); await page.waitForTimeout(2200);
const y0 = (await state(page)).yaw;
await page.mouse.move(slot.x - 40, 450); await page.mouse.down(); await page.mouse.move(slot.x + 50, 430, { steps: 8 }); await page.mouse.up();
await page.waitForTimeout(900);
const y1 = (await state(page)).yaw;
await page.focus('#s13-model'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(700);
const y2 = (await state(page)).yaw;
console.log('viewer yaw: start', y0, 'after drag', y1, 'after ArrowRight', y2);
console.log('viewer', JSON.stringify(await state(page)));
// the hand-over to s13b and back
await go(page, 's13', 1.85); await page.waitForTimeout(1500); console.log('s13 1.85', JSON.stringify(await state(page)));
await go(page, 's13b', 0.5); await page.waitForTimeout(1500); console.log('s13b 0.5', JSON.stringify(await state(page)));
await goPx(page, bandY - 900 * 0.47); await page.waitForTimeout(2000); console.log('back', JSON.stringify(await state(page)));
await page.close();

// reduced motion and no WebGL: the article as before (no band, no viewer slot)
page = await open('?nointro', { reducedMotion: 'reduce' });
await go(page, 's13', 0.3); await page.waitForTimeout(1500); console.log('reduced', JSON.stringify(await state(page)));
await page.close();
page = await open('?nogl');
await go(page, 's13', 0.3).catch(() => {}); await page.waitForTimeout(800);
console.log('nogl', JSON.stringify(await page.evaluate(() => ({ cls: document.documentElement.className.includes('has-printout'), band: getComputedStyle(document.getElementById('s13-print')).display, model: getComputedStyle(document.querySelector('.paper__model')).display, bib: !!document.getElementById('s13-bib') }))));
await page.close();
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
