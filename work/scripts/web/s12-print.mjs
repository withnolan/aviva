// s12 PRINT: the button is on screen, a click feeds the sheet out, opens the browser's print dialog once, and the page prints as ONE sheet.
import { chromium } from 'playwright';
import assert from 'node:assert';
const out = process.argv[2] || 'work/screenshots/s12-print';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
for (const [w, h] of [[1536, 730], [1440, 900], [1280, 640]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { window.__prints = 0; window.print = () => { window.__prints++; }; });
  await p.goto('http://localhost:8080/?nointro&debug' + (process.env.TIER ? '&tier=' + process.env.TIER : '')); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 });
  await p.evaluate(() => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey('s12'), 0.7), { immediate: true }); }); await p.waitForTimeout(3000);
  const r = await p.locator('#s12-print').boundingBox(); console.log(w, h, 'button bottom', Math.round(r.y + r.height), 'of', h);
  assert(r.y + r.height < h - 8, 'the button is off screen');
  if (h !== 640) {
    if (h === 900) await p.evaluate(() => { document.querySelector('#s12-model input[value=max]').click(); });
    await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    await p.waitForTimeout(500); await p.screenshot({ path: `${out}-${w}-feed.jpg`, quality: 85, type: 'jpeg' });
    await p.waitForFunction(() => window.__prints > 0, null, { timeout: 15000 }); await p.waitForTimeout(800);
    assert.equal(await p.evaluate(() => window.__prints), 1); console.log('  ', await p.textContent('#s12-print-tip'));
    const pdf = await p.pdf({ preferCSSPageSize: true }), pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length; console.log('   pages', pages); assert.equal(pages, 1);
  }
  await p.screenshot({ path: `${out}-${w}.jpg`, quality: 85, type: 'jpeg' }); await p.close();
}
assert.deepEqual(errs, []); console.log('ok'); await b.close();
