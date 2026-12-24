// s05-confetti.mjs (T32): the ISO 216 wall (3D plane + the DOM active size), the perforation stretch, the refusal's
// confetti at 1440x900; then reduced motion (the passive refusal, no confetti) and ?nogl. Three screenshots.
// node work/scripts/web/s05-confetti.mjs [outDir]
import { launch } from './launch.mjs';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] || 'work/screenshots/build/t32';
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
  const w = window.__aviva.world; let conf = null, wall = null;
  if (w) w.stage.scene.traverse((o) => { if (o.name === 'confetti') conf = o; if (o.name === 's05.wall') wall = o; });
  const h = document.getElementById('s05-wall'), a = h && h.querySelector('#wall-active');
  return { wallLive: h ? h.classList.contains('is-live') : null, active: a ? a.getAttribute('href') : null, draw: h ? h.classList.contains('is-draw') : null,
    wall3d: wall ? { vis: wall.visible, op: +wall.material.opacity.toFixed(2) } : 'none', conf: conf ? { vis: conf.visible } : 'none',
    cf: w ? w.ctx.conf : null, refuse: window.__aviva.E.tear.refuse, refusedShown: !document.getElementById('s05-refuse').hidden,
    sr: (document.getElementById('s05-sr') || {}).textContent, dPath: ((document.querySelector('.tear__dots') || { getAttribute: () => '' }).getAttribute('d') || '').length,
    stretch: document.getElementById('tear') ? document.getElementById('tear').classList.contains('has-stretch') : null, programs: w ? w.stage.renderer.info.programs.length : 0 };
});
const shot = async (page, name) => { await page.screenshot({ path: `${out}/${name}.jpg`, quality: 82 }); console.log(name, JSON.stringify(await state(page))); };

let page = await open();
await go(page, 's04', 6.2); await page.waitForTimeout(500);
const t0 = Date.now();
for (let i = 0; i < 100; i++) { if (await page.evaluate(() => { const h = document.getElementById('s05-wall'); return h && h.classList.contains('is-live'); })) break; await page.waitForTimeout(100); }
console.log('built in ~' + (Date.now() - t0) + ' ms', JSON.stringify(await state(page)));
await go(page, 's05', 0.5); await page.waitForTimeout(2500); await page.mouse.move(1430, 880);
await shot(page, 's05-wall');
// the stretch: the first line, the pointer 35 px off its middle
await go(page, 's05', 2.02); await page.waitForTimeout(1800);
const L1 = await page.evaluate(() => window.__aviva.world.tearLine(1));
const mx = L1.x + Math.cos(L1.rot) * L1.len * 0.55, my = L1.y + Math.sin(L1.rot) * L1.len * 0.55;
await page.mouse.move(mx + 40, my - 90); await page.mouse.move(mx - Math.sin(L1.rot) * 35, my + Math.cos(L1.rot) * 35, { steps: 6 });
await page.waitForTimeout(500); await shot(page, 's05-stretch');
// the third line: click it, the confetti in the air
await go(page, 's05', 3.86); await page.waitForTimeout(2000);
const L3 = await page.evaluate(() => window.__aviva.world.tearLine(3));
console.log('line 3', JSON.stringify(L3));
await page.mouse.click(L3.x + Math.cos(L3.rot) * L3.len * 0.5, L3.y + Math.sin(L3.rot) * L3.len * 0.5);
await page.waitForTimeout(450); await shot(page, 's05-confetti');
await page.waitForTimeout(4200); console.log('after', JSON.stringify(await state(page)));
await go(page, 's05', 4.9); await page.waitForTimeout(1500); console.log('fresh A4', JSON.stringify(await state(page)));
await go(page, 's06', 0.6); await page.waitForTimeout(1500); console.log('s06', JSON.stringify(await state(page)));
await page.close();
page = await open('?nointro', { reducedMotion: 'reduce' });
await go(page, 's04', 6.2); await page.waitForTimeout(1500);
await go(page, 's05', 3.86); await page.waitForTimeout(1200); await go(page, 's05', 4.12); await page.waitForTimeout(1200);
console.log('reduced', JSON.stringify(await state(page)));
await page.close();
page = await open('?nogl');
console.log('nogl', JSON.stringify(await state(page)));
await page.close();
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
