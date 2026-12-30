// s07b-vault.mjs: the strong room: the cursor is a torch on its wall, the theatre's curtain closes on it, and the next section starts behind that curtain, closed; in the
// calm version there is no torch and no curtain. node work/scripts/web/s07b-vault.mjs (docs/ served on 8080)
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [], ok = (n, v, note = '') => { console.log(v ? 'ok  ' : 'FAIL', n, note); if (!v) process.exitCode = 1; }, W = 1100, H = 524;
const go = (p, key, q, ms = 1500) => p.evaluate(([key, q]) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(key), q), { immediate: true }); }, [key, q]).then(() => p.waitForTimeout(ms));
const open = async (opt = {}) => {
  const p = await b.newPage({ viewport: { width: W, height: H }, ...opt }); p.on('pageerror', (e) => errors.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await p.goto('http://localhost:8080/?nointro&debug&tier=2'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 }); await go(p, 's07b', 1);
  await p.waitForFunction(() => { const w = window.__aviva.world, v = w && w.debug().vault; return v && v.ready && v.object.visible; }, null, { timeout: 40000 }); return p;
};
// how bright a small piece of the picture is
const bright = async (p, x, y) => { const s = (await p.screenshot({ type: 'png', clip: { x: x - 45, y: y - 30, width: 90, height: 60 } })).toString('base64'); return p.evaluate(async (s) => { const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), k = new OffscreenCanvas(90, 60).getContext('2d'); k.drawImage(i, 0, 0); const d = k.getImageData(0, 0, 90, 60).data; let m = 0; for (let j = 0; j < d.length; j += 4) m += d[j] + d[j + 1] + d[j + 2]; return m / (d.length * 0.75); }, s); };
const cur = (p) => p.evaluate(() => { const c = window.__aviva.world.ctx.cur; return { on: c.on, open: c.open, up: c.up, off: c.off }; });
await Promise.all([(async () => {
  const p = await open(), x = 760, y = 420; await p.mouse.move(200, 60); await p.waitForTimeout(2500); const a = await bright(p, x, y); await p.mouse.move(x, y, { steps: 4 }); await p.waitForTimeout(2500); const c = await bright(p, x, y); ok('the cursor is a torch', c > a * 1.25, `${a.toFixed(0)} -> ${c.toFixed(0)}`);
  await go(p, 's07b', 2.6); ok('no curtain while the words are read', !(await cur(p)).on || (await cur(p)).off > 2.9); await go(p, 's07b', 3.28); const k = await cur(p); ok('the curtain closes on it', k.on && k.open < 0.02 && k.up === 1, JSON.stringify(k)); await go(p, 's08', 0.02); const q = await cur(p); ok('and is still closed when the next scene starts', q.on && q.open === 0 && q.up === 1, JSON.stringify(q));
})(), (async () => { const p = await open({ reducedMotion: 'reduce' }); await go(p, 's07b', 3.2); ok('calm: no curtain here', !(await cur(p)).on); })()]);
ok('no errors', errors.length === 0, errors.join(' | ')); await b.close();
