// pace.mjs <dir> <from> <to> [step 0.1] : the page in even scroll steps (screens), one small picture each, and where each one is.
// env W, H: a larger window (the layout is made for 1280 and up; 768 is enough to measure). Then pace.py measures how much of the picture changes from step to step: the page's pace. Serve docs/ first; run parts side by side.
import { chromium } from 'playwright';
import { appendFileSync } from 'node:fs';
const [dir, from, to, step = 0.1] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +(process.env.W || 768), height: +(process.env.H || 365) } });
await p.goto('http://localhost:8080/?nointro&debug&tier=1'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 90000 });
const go = (y) => p.evaluate((y) => { const S = window.__aviva.scroll; S.scrollTo(y * S.vh, { immediate: true }); return new Promise((r) => { let n = 0; const f = () => (++n < 4 ? requestAnimationFrame(f) : r([S.current.key, S.current.raw])); f(); }); }, y);
await go(+from); await p.waitForTimeout(9000);
for (let y = +from, i = 0; y < +to - 1e-6; y += +step, i++) {
  const [k, raw] = await go(y); await p.waitForTimeout(90);
  const f = `p-${y.toFixed(2).padStart(5, '0')}.jpg`; await p.screenshot({ path: `${dir}/${f}`, type: 'jpeg', quality: 70 }); appendFileSync(`${dir}/rows.txt`, `${y.toFixed(2)} ${k} ${raw.toFixed(3)} ${f}\n`);
}
await b.close();
