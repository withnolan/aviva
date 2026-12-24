// How much of the paper is burnt to white: TIER=2 node work/scripts/lead/burn.mjs <baseUrl> <outDir> y1 y2 …
// Per spot: the share of the 3D picture at >= 250 in all channels, and the mean of its paper-white pixels (>= 225). DOM hidden.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [base, out, ...ys] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } }), q = await b.newPage();
await p.goto(`${base}/?nointro&tier=2`); await p.waitForTimeout(11000); await p.mouse.move(40, 880);
for (const y of ys) {
  await p.mouse.wheel(0, +y - await p.evaluate(() => scrollY)); await p.waitForTimeout(+(process.env.WAIT || 3500));
  const s = await p.screenshot({ path: `${out}/${y}.jpg`, type: 'jpeg', quality: 92 });
  const r = await q.evaluate(async (d) => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + d; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), x = c.getContext('2d'); x.drawImage(i, 0, 0); const a = x.getImageData(0, 0, i.width, i.height).data; let n = 0, w = 0; for (let k = 0; k < a.length; k += 4) { const m = Math.min(a[k], a[k + 1], a[k + 2]); if (m >= 250) n++; if (m >= 225) w++; } return [n / a.length * 400, w / a.length * 400]; }, s.toString('base64'));
  console.log(`${y}: burnt ${r[0].toFixed(1)} % of the screen, paper-white ${r[1].toFixed(1)} %`);
}
await b.close();
