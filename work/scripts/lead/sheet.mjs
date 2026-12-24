// Contact sheet: node work/scripts/lead/sheet.mjs out.jpg img1 img2 … (COLS=2)
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const [out, ...imgs] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const p = await b.newPage({ viewport: { width: 1500, height: 100 } });
await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${process.env.COLS || 2},1fr);gap:6px">` + imgs.map((f) => `<img style="width:100%" src="data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,${readFileSync(f).toString('base64')}">`).join(''));
await p.screenshot({ path: out, type: 'jpeg', quality: 85, fullPage: true }); await b.close();
