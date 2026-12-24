// Scrolls the whole page and lists main-thread freezes (long tasks) with where they happen and what the page logged.
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://localhost:8080/?debug&tier=2';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +(process.env.W || 1440), height: +(process.env.H || 900) } });
await p.addInitScript(() => { window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration), Math.round(scrollY / innerHeight * 10) / 10]); }).observe({ type: 'longtask', buffered: true }); });
const t0 = Date.now(); const log = [];
p.on('console', m => { const t = m.text(); if (/slow|program|ready|reveal|built|compil|warm|aviva d/i.test(t) && !/frame ms/.test(t)) log.push(((Date.now() - t0) / 1000).toFixed(1) + 's ' + t.slice(0, 160)); });
await p.goto(url); await p.waitForTimeout(16000); await p.mouse.move(300, 200);
const H = await p.evaluate(() => document.documentElement.scrollHeight / innerHeight);
for (let i = 0; i < 900; i++) { await p.mouse.wheel(0, +(process.env.STEP || 300)); await p.waitForTimeout(30); if (await p.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 5)) break; }
await p.waitForTimeout(2000);
const MIN = +(process.env.MIN || 250); const lt = await p.evaluate((m) => window.__lt.filter(x => x[1] >= m), MIN);
console.log('page height', H.toFixed(1), 'screens'); console.log('long tasks >=250ms [start ms, duration ms, at screen]:'); lt.forEach(x => console.log(' ', x.join('  ')));
console.log(log.join('\n')); await b.close();
