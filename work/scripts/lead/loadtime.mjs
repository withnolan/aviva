// Times the page load: when the loader is gone, plus [aviva] timing logs (?debug).
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://localhost:8080/?debug';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: Number(process.env.DSF || 1) });
const t0 = Date.now(); const log = []; const tReady0 = 0;
p.on('console', m => { const t = m.text(); if (/aviva|slow|ms/i.test(t)) log.push(((Date.now() - t0) / 1000).toFixed(1) + 's ' + t.slice(0, 200)); });
await p.goto(url, { waitUntil: 'load' }); const tLoad = Date.now() - t0;
if (process.env.SCROLL) await p.waitForTimeout(16000); else await p.waitForFunction(() => !document.querySelector('.loader') || getComputedStyle(document.querySelector('.loader')).opacity === '0', null, { timeout: 90000 }).catch(() => log.push('loader wait timed out'));
const tReady = Date.now() - t0;
if (process.env.SCROLL) { await p.mouse.move(700, 450); for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, 120); await p.waitForTimeout(100); } log.push('gov ' + JSON.stringify(await p.evaluate(() => window.__gov)) + ' dpr ' + await p.evaluate(() => document.querySelector('canvas').width / innerWidth)); }
const res = await p.evaluate(() => performance.getEntriesByType('resource').map(r => [r.name.replace(location.origin, ''), Math.round(r.transferSize / 1024), Math.round(r.responseEnd)]).sort((a, b) => b[2] - a[2]).slice(0, 12));
console.log('load event', tLoad, 'ms; ready', tReady, 'ms'); console.log(log.filter(l => !l.includes('frame ms')).join('\n')); console.log('latest resources [path, KB, end ms]:'); res.forEach(r => console.log(' ', r.join('  ')));
await b.close();
