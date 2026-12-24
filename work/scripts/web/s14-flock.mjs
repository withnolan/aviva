// s14-flock.mjs (T38): the scroll-scrubbed release above the footer, the flock after it (slowed for the shots: rate
// 0.15), with and without the cursor in its path, and the button path (release at p 1.2: the head clears, the flock
// crosses under the nav), then the end frame. 1440×900, ?nointro.   node work/scripts/web/s14-flock.mjs [outDir]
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
  // the flock on screen: projected instance positions
  let fl = null; w.stage.scene.traverse((o) => { if (o.name === 'paper.flock') fl = o; });
  let band = null;
  if (fl && fl.visible) {
    const m = fl.children[0], V = fl.position.constructor, M = fl.matrixWorld.constructor, mm = new M(), v = new V(), xs = [], ys = [];
    for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, mm); v.setFromMatrixPosition(mm).applyMatrix4(fl.matrixWorld).project(w.stage.camera); xs.push((v.x * 0.5 + 0.5) * innerWidth); ys.push((-v.y * 0.5 + 0.5) * innerHeight); }
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
    band = { x: [Math.round(xs[0]), Math.round(xs[xs.length - 1])], y: [Math.round(ys[0]), Math.round(ys[ys.length - 1])], mid: Math.round(xs[xs.length >> 1]) };
  }
  return { p: +s14.p.toFixed(3), foot: Math.round(foot), fly: +w.ctx.rel.fly.toFixed(3), F: { on: F.on, launched: F.launched, flying: F.flying }, band,
    credit: Math.round(cr.top + cr.height / 2), status: Math.round(st.top), ga: ga.hidden ? 'hidden' : Math.round(ga.getBoundingClientRect().top),
    head: getComputedStyle(document.querySelector('.s14__head')).opacity };
});
const slow = (page, r) => page.evaluate((r) => { window.__aviva.world.ctx.flock.rate = r; }, r);
/** shots as the flock's middle plane passes these x (px) */
async function follow(page, tag, xs, mouse) {
  for (const X of xs) {
    for (let i = 0; i < 200; i++) { const s = await state(page); if (!s.F.flying || (s.band && s.band.mid >= X)) break; if (mouse) await page.mouse.move(mouse.x + (i % 2), mouse.y); await page.waitForTimeout(150); }
    await page.screenshot({ path: `${out}/${tag}-x${X}.jpg`, quality: 80 });
    console.log(tag, X, JSON.stringify(await state(page)));
  }
}

// 1) the scroll path: the fold and the glide while the footer rises, then the flock (no cursor)
let page = await open();
await slow(page, 0.15);
for (const p of [2.1, 2.3, 2.42, 2.5]) {
  await go(page, p); await page.waitForTimeout(2200);
  await page.screenshot({ path: `${out}/scroll-p${p}.jpg`, quality: 80 });
  console.log('scroll', p, JSON.stringify(await state(page)));
}
await follow(page, 'flock', [360, 720, 1080]);
await page.close();

// the cursor parked in its path (the band's middle, 3/4 across)
page = await open();
await slow(page, 0.15);
await page.mouse.move(1000, 160);
await go(page, 2.5); await page.waitForTimeout(1500);
await follow(page, 'avoid', [700, 1000], { x: 1000, y: 160 });
await page.close();

// 2) the button path: release at p 1.2 (no footer), the flock under the nav once the head has cleared, then the end
page = await open();
await go(page, 1.2); await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/button-before.jpg`, quality: 80 });
await slow(page, 0.15);
await page.click('#s14-release-btn');
await follow(page, 'button', [200, 720]);
await go(page, 2.5); await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/button-end.jpg`, quality: 80 });
console.log('button end', JSON.stringify(await state(page)));
await page.close();
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
