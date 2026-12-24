// Same scroll spots on any build: node work/scripts/lead/spots.mjs <baseUrl> <outDir> y1 y2 … [TIER=2]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [base, out, ...ys] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto(`${base}/?nointro${process.env.TIER ? '&tier=' + process.env.TIER : ''}`); await p.waitForTimeout(12000); await p.mouse.move(1300, 700);
for (const y of ys) { const d = +y - await p.evaluate(() => scrollY); await p.mouse.wheel(0, d); await p.waitForTimeout(+(process.env.WAIT || 6000)); console.log(y, '->', await p.evaluate(() => Math.round(scrollY))); await p.screenshot({ path: `${out}/${y}.jpg`, type: 'jpeg', quality: 85 }); }
await b.close();
