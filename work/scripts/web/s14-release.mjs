// s14: node work/scripts/web/s14-release.mjs <dir> : presses RELEASE IT and photographs the fold and the flight in time
import { chromium } from 'playwright';
const S = process.argv[2], e = [];
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1100, height: 560 } }); p.on('pageerror', x => e.push(x.message));
await p.goto('http://localhost:8080/?nointro&debug&tier=2'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 90000 }); await p.waitForTimeout(8000);
await p.evaluate(() => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey('s14'), 1.0), { immediate: true }); }); await p.waitForTimeout(2500);
await p.evaluate(() => { const A = window.__aviva; A.gsap.globalTimeline.timeScale(0.35); document.querySelector('#s14-release-btn').click(); });
for (let i = 0; i < 16; i++) { await p.waitForTimeout(700); await p.screenshot({ path: `${S}/rel-${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 80 }); }
console.log('errors', e); await b.close();
