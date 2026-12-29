// s12-lineup.mjs: the line-up: the scroll goes along the models, a click goes to one and stays, the cursor turns the notebook's leaves (never past 1 or 80),
// riffles the ream, and the family stands in the window. node work/scripts/web/s12-lineup.mjs (docs/ served on 8080)
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1366, height: 650 } }), errors = [], ok = (n, v, note = '') => { console.log(v ? 'ok  ' : 'FAIL', n, note); if (!v) process.exitCode = 1; };
p.on('pageerror', (e) => errors.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
await p.goto('http://localhost:8080/?nointro&debug&tier=2'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 });
const go = (q) => p.evaluate((q) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey('s12'), q), { immediate: true }); }, q), at = () => p.evaluate(() => { const P = window.__aviva.world.ctx.port; return { model: window.__aviva.E.size.model, sel: P.sel, leaf: P.leaf, riffled: P.riffled, side: P.side.map((s) => s.x), dom: P.dom.map((s) => [s.x, s.y]) }; });
const there = (n) => p.waitForFunction((n) => Math.abs(window.__aviva.world.ctx.port.sel - n) < 0.02, n, { timeout: 15000 });
await go(0.2); await p.waitForFunction(() => window.__aviva.world.debug().portrait.ready, null, { timeout: 40000 }); await there(0); ok('the scroll starts on AVIVA', (await at()).model === 'base');
await go(1); await there(1); ok('then the notebook', (await at()).model === 'pro'); const x = (await at()).side[1];
const sweep = async (from, to, n) => { for (let k = 0; k < n; k++) { await p.mouse.move(from, 300); await p.mouse.move((from + to) / 2, 300); await p.mouse.move(to, 300); await p.mouse.move(to, 5); await p.mouse.move(from, 5); } };
const l0 = (await at()).leaf; await p.mouse.move(x - 40, 300); for (let i = 1; i <= 6; i++) await p.mouse.move(x - 40 - i * 40, 300); await p.waitForTimeout(4000); const l1 = (await at()).leaf; ok('the cursor turns leaves', l1 > l0 + 4, `${l0} -> ${l1}`);
await sweep(x - 40, x - 400, 8); await p.waitForTimeout(9000); const l2 = (await at()).leaf; ok('never past the last one', l2 <= 80 && l2 > l1, String(l2));
await go(2); await there(2); ok('then the ream', (await at()).model === 'max'); await p.mouse.move((await at()).side[2] - 120, 120); await p.waitForTimeout(800); ok('which riffles', (await at()).riffled);
await p.evaluate(() => document.querySelector('#s12-model input[value="base"]').click()); await there(0); await go(1); await p.waitForTimeout(1200); ok('a choice stays chosen', (await at()).model === 'base');
await go(3.1); await p.waitForTimeout(2500); const f = (await at()).dom; ok('the family stands in the window', f.every(([a, c]) => a > 60 && a < 1306 && c > 400 && c < 650), f.map((q) => q.map(Math.round)).join(' · '));
ok('no errors', errors.length === 0, errors.join(' | ')); await b.close();
