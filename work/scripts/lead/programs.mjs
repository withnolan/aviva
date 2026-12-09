// Scrolls the whole page slowly and prints where new GPU programs (shaders) get compiled, by screen and section.
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://localhost:8080/?debug';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 640, height: 400 } });
await p.goto(url); await p.waitForTimeout(25000); await p.mouse.move(300, 200);
const read = () => p.evaluate(() => { const a = window.__aviva; const r = a && a.world && a.world.stage && a.world.stage.renderer; const sec = [...document.querySelectorAll('section[id]')].find(s => { const b = s.getBoundingClientRect(); return b.top <= innerHeight / 2 && b.bottom > innerHeight / 2; }); return [r && r.info.programs ? r.info.programs.length : -1, Math.round(scrollY / innerHeight * 10) / 10, sec ? sec.id : '', scrollY + innerHeight >= document.documentElement.scrollHeight - 5]; });
let [last] = await read(); console.log('after load + intro:', last, 'programs');
for (let i = 0; i < 1500; i++) {
  await p.mouse.wheel(0, 200); await p.waitForTimeout(40);
  if (i % 3) continue;
  const [n, at, sec, end] = await read();
  if (n !== last) { console.log(`screen ${at}  ${sec}: ${last} -> ${n} (+${n - last})`); last = n; }
  if (end) break;
}
await p.waitForTimeout(3000); const [n] = await read(); console.log('end:', n, 'programs'); await b.close();
