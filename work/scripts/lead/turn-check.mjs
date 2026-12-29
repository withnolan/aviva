// turn-check.mjs: the pages that turn between two scenes (docs/js/turn.js, config.js TURNS). Lying flat, a page must look like the scene it was: for a visitor
// who scrolls down to it, for one who comes back from below, and after the window has changed size. node work/scripts/lead/turn-check.mjs [turn…] (docs/ served on 8080)
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1100, height: 540 } }), q = await b.newPage(), errors = [];
p.on('pageerror', (e) => errors.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error' || /INVALID|glCopy/.test(m.text())) errors.push(m.text().slice(0, 200)); });
await p.goto('http://localhost:8080/?nointro&debug&tier=2'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 });
await p.waitForFunction(() => window.__aviva.world.debug().wood.ready, null, { timeout: 45000 }); await p.addStyleTag({ content: '.ruler, .nav, .hint, .stage > *, .wrap > *, [class*="status"] { visibility: hidden !important; }' });
const go = (at, u, ms = 1600) => p.evaluate(([at, u]) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(at), u), { immediate: true }); }, [at, u]).then(() => p.waitForTimeout(ms));
const shot = async () => (await p.screenshot({ type: 'jpeg', quality: 92 })).toString('base64');
const far = (a, c) => q.evaluate(async ([a, c]) => { const f = async (s) => { const i = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + s)).blob()), k = new OffscreenCanvas(220, 108).getContext('2d'); k.drawImage(i, 0, 0, 220, 108); return k.getImageData(0, 0, 220, 108).data; }, [A, C] = await Promise.all([f(a), f(c)]); let d = 0; for (let i = 0; i < A.length; i++) d += Math.abs(A[i] - C[i]); return d / (A.length * 0.75); }, [a, c]);
const turns = (process.argv.slice(2).length ? process.argv.slice(2) : ['s04:0:0.8:s03', 's05:4.4:5:s05', 's13b:0.75:1.5:s13b']).map((t) => { const [at, from, to, a] = t.split(':'); return { at, from: +from, to: +to, a }; });
const ok = (n, d, max) => { console.log(d < max ? 'ok  ' : 'FAIL', n, d.toFixed(2)); if (d >= max) process.exitCode = 1; };
for (const { at, from, to, a } of turns) {
  await go(at, from - 0.006, 2600); await p.waitForFunction(() => !window.__aviva.world.ctx.conf.busy); await p.waitForTimeout(400); const was = await shot(); await go(at, from + 0.004, 900); ok(`${at}: down to it`, await far(was, await shot()), 3);
  await go(at, (from + to) / 2, 900); ok(`${at}: half way it is another picture`, 40 - Math.min(39, await far(was, await shot())), 35);
  await go(at, to + 0.6, 1600); await go(at, from + 0.004, 1200); ok(`${at}: back from below`, await far(was, await shot()), 5);
  await go(at, from - 0.006, 1200); ok(`${at}: and the scene itself again`, await far(was, await shot()), 5);
}
console.log('errors', errors); if (errors.length) process.exitCode = 1; await b.close();
