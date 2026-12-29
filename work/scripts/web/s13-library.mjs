// s13-library.mjs: the research: the reading glass goes from line to line by itself, follows the cursor, and rests in the calm version; the model turns when dragged
// and with the arrow keys. node work/scripts/web/s13-library.mjs (docs/ served on 8080)
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [], ok = (n, v, note = '') => { console.log(v ? 'ok  ' : 'FAIL', n, note); if (!v) process.exitCode = 1; }, W = 1366, H = 650;
const open = async (opt = {}) => {
  const p = await b.newPage({ viewport: { width: W, height: H }, ...opt }); p.on('pageerror', (e) => errors.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await p.goto('http://localhost:8080/?nointro&debug&tier=2'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 });
  await p.evaluate(() => { const r = document.getElementById('s13-desk').getBoundingClientRect(); window.__aviva.scroll.scrollTo(r.top + scrollY + 0.1 * innerHeight, { immediate: true }); });
  await p.waitForFunction(() => { const w = window.__aviva.world, L = w && w.debug().library; return L && L.ready && L.object.visible; }, null, { timeout: 40000 });
  return p;
};
// the middle of the glass on screen, px
const glass = (p) => p.evaluate(() => { const u = window.__aviva.world.debug().library.object.material.uniforms, w = u.uWin.value, l = u.uLens.value; return [((l.x - w.x) / w.z + 1) / 2 * innerWidth, (1 - (l.y - w.y) / w.w) / 2 * innerHeight]; });
const far = (a, c) => Math.hypot(a[0] - c[0], a[1] - c[1]);
await Promise.all([(async () => {
  const p = await open(), a = await glass(p); await p.waitForTimeout(7500); const c = await glass(p); ok('by itself the glass goes to another line', far(a, c) > 60, `${a.map(Math.round)} -> ${c.map(Math.round)}`);
  for (const q of [[300, 200], [900, 420]]) { await p.mouse.move(...q); await p.waitForTimeout(2200); const g = await glass(p); ok('it follows the cursor', far(g, q) < 12, `${q} -> ${g.map(Math.round)}`); }
  await p.evaluate(() => document.getElementById('s13-model').scrollIntoView({ block: 'center' })); await p.waitForTimeout(1500);
  const line = () => p.evaluate(() => ['x1', 'y1'].map((k) => +document.querySelector('#s13-model line').getAttribute(k))), r = await p.locator('#s13-model').boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2;
  const l0 = await line(); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 60, y + 30, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(1500); const l1 = await line(); ok('the model turns when dragged', far(l0, l1) > 4);
  await p.focus('#s13-model'); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(1500); ok('and with the arrow keys', far(l1, await line()) > 2);
})(), (async () => {
  const p = await open({ reducedMotion: 'reduce' }), a = await glass(p); await p.waitForTimeout(7000); ok('calm: it rests', far(a, await glass(p)) < 1); await p.mouse.move(500, 300); await p.waitForTimeout(2500); ok('calm: and still follows', far(await glass(p), [500, 300]) < 12);
})()]);
ok('no errors', errors.length === 0, errors.join(' | ')); await b.close();
