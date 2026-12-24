// The picture shown when the link is shared: the opening, 1200x630, without the menu, the ruler and the small lines.
//   npm run serve, then: node work/scripts/lead/og.mjs [out.jpg]
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto('http://localhost:8080/?nointro&debug&tier=2'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 }); await p.waitForTimeout(4000);
await p.addStyleTag({ content: '.nav, .ruler, .hint, .hero__meta, .hero .eyebrow, .hero [class*="spec"], .hero [class*="tag"] { visibility: hidden !important; }' });
await p.waitForTimeout(800);
await p.screenshot({ path: process.argv[2] || 'docs/assets/og-image.jpg', type: 'jpeg', quality: 86 });
await b.close();
