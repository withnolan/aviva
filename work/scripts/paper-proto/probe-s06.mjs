// numeric s06 probe (no images): strip paper / ink vs the sheet, pile visibility, watermark contrast under the torch.
// usage: node probe-s06.mjs <base> <wmSize> <wmWeight> [lift ...]
import { launch } from '/home/user/aviva/work/scripts/web/launch.mjs';
const [base = 'http://localhost:8080', wmS = '0.075', wmW = '0.05', ...lifts] = process.argv.slice(2);
const TX = 1010, TY = 500, browser = await launch(), warns = [];
const bc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await bc.newPage(), dec = await bc.newPage();
page.on('console', (m) => { if (/warn|error/.test(m.type()) && !/GL Driver|GPU stall/.test(m.text())) warns.push(m.type() + ': ' + m.text().slice(0, 110)); });
page.on('pageerror', (e) => warns.push('pageerror: ' + String(e).slice(0, 160)));
await page.goto(base + '/?nointro', { waitUntil: 'load', timeout: 120000 });
for (let i = 0; i < 400; i++) { if (await page.evaluate(() => !!(window.__aviva && window.__aviva.ready)).catch(() => false)) break; await page.waitForTimeout(100); }
const go = (key, p) => page.evaluate(([key, p]) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(key), p), { immediate: true }); }, [key, p]);
await go('s05', 3); await page.waitForTimeout(3500); await go('s06', 0.1); await page.waitForTimeout(2000);
const Y = await page.evaluate(() => { const els = document.querySelectorAll('#changelog .log__e'), r = (k) => { const b = els[k].getBoundingClientRect(); return b.top + scrollY + b.height / 2; };
  return r(4) + (r(5) - r(4)) * 0.3 - innerHeight / 2; });
const scrollTo = (y) => page.evaluate((y) => window.__aviva.scroll.scrollTo(y, { immediate: true }), y);
await page.mouse.move(1420, 880); await scrollTo(Y); await page.waitForTimeout(2500);
const nudge = async () => { await scrollTo(Y + 1); await page.waitForTimeout(350); await scrollTo(Y); await page.waitForTimeout(900); };
async function sample(specs) {
  const png = (await page.screenshot({ type: 'png' })).toString('base64');
  return dec.evaluate(async ([png, specs]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
    const D = x.getImageData(0, 0, c.width, c.height).data, W = c.width;
    const px = (i, j) => { const o = (Math.round(j) * W + Math.round(i)) * 4; return [D[o], D[o + 1], D[o + 2]]; };
    const lum = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2], hex = (p) => '#' + p.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    const out = {};
    for (const s of specs) {
      if (s.type === 'prof') {
        const inner = s.inner.map(([i, j]) => px(i, j)).sort((a, b) => lum(b) - lum(a)), outer = s.outer.map(([i, j]) => px(i, j));
        const bg = [0, 1, 2].map((k) => outer.reduce((a, p) => a + p[k], 0) / outer.length);
        out[s.name] = [hex(inner[0]), hex(bg), +(lum(inner[0]) - lum(bg)).toFixed(1)]; continue;
      }
      const ps = []; for (let j = s.y; j < s.y + s.h; j++) for (let i = s.x; i < s.x + s.w; i++) ps.push(px(i, j));
      if (s.type === 'box') out[s.name] = hex([0, 1, 2].map((k) => ps.reduce((a, p) => a + p[k], 0) / ps.length));
      else if (s.type === 'dark') { ps.sort((a, b) => lum(a) - lum(b)); out[s.name] = hex(ps[Math.floor(ps.length * 0.03)]); }
      else out[s.name] = ps.filter((p) => p[0] > 150 && p[1] < 90 && p[2] < 90).length;
    }
    return out;
  }, [png, specs]);
}
const SPECS = [{ name: 'strip1', type: 'box', x: 300, y: 180, w: 240, h: 40 }, { name: 'strip2', type: 'box', x: 300, y: 380, w: 240, h: 40 },
  { name: 'ink', type: 'dark', x: 165, y: 485, w: 430, h: 22 }, { name: 'sheet', type: 'box', x: 1080, y: 290, w: 30, h: 30 }, { name: 'sheetMid', type: 'box', x: 980, y: 420, w: 30, h: 30 },
  { name: 'ground', type: 'box', x: 1250, y: 200, w: 30, h: 30 }, { name: 'redAll', type: 'red', x: 0, y: 0, w: 1440, h: 900 }];
const P = await page.evaluate(() => { const sc = window.__aviva.world.stage.scene, o = sc.getObjectByName('paper.printer'); return o ? { kids: o.children.length, ei: o.getObjectByName('printer.strip').material.emissiveIntensity } : null; });
console.log('printer', JSON.stringify(P));
console.log('no-torch', JSON.stringify(await sample(SPECS)));
for (const k of lifts) {
  await page.evaluate((k) => { const o = window.__aviva.world.stage.scene.getObjectByName('paper.printer'); o.getObjectByName('printer.strip').material.emissiveIntensity = k; o.children.find((c) => c.isInstancedMesh).material.emissiveIntensity = k; }, +k);
  await nudge(); console.log('lift', k, JSON.stringify(await sample(SPECS.slice(0, 4))));
}
// the pile, painted red: how many of its pixels are on screen?
await page.evaluate(() => { const o = window.__aviva.world.stage.scene.getObjectByName('paper.printer'), m = o.children.find((c) => c.isInstancedMesh).material; m.__c = m.color.clone(); m.__e = m.emissive.clone(); m.__k = m.emissiveIntensity; m.color.set(0); m.emissive.set(0xff0000); m.emissiveIntensity = 0.8; });
await nudge(); console.log('pile', JSON.stringify(await sample(SPECS.slice(6))));
await page.evaluate(() => { const o = window.__aviva.world.stage.scene.getObjectByName('paper.printer'), m = o.children.find((c) => c.isInstancedMesh).material; m.color.copy(m.__c); m.emissive.copy(m.__e); m.emissiveIntensity = m.__k; });
if (!process.env.SCANONLY) {
// the torch: calibrate screen px -> rest m with the cursor, then profile the watermark's eight marks
const at = async (x, y) => { await page.mouse.move(x, y, { steps: 3 }); await page.waitForTimeout(700); return page.evaluate(() => window.__aviva.world.ctx.torch.at.slice()); };
const a0 = await at(TX, TY), a1 = await at(TX + 60, TY), a2 = await at(TX, TY + 60);
const J = [[(a1[0] - a0[0]) / 60, (a2[0] - a0[0]) / 60], [(a1[1] - a0[1]) / 60, (a2[1] - a0[1]) / 60]], det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
const toS = (rx, ry) => { const dx = rx - a0[0], dy = ry - a0[1]; return [TX + (J[1][1] * dx - J[0][1] * dy) / det, TY + (-J[1][0] * dx + J[0][0] * dy) / det]; };
await page.mouse.move(TX, TY, { steps: 3 }); await page.waitForTimeout(2500);
const s = +wmS, rw = 0.62 * s / Math.SQRT2, rh = 0.62 * s, G = 0.07 * rw, L = 0.22 * rw, w = +wmW * rw, cy = -0.04, specs = [];
const mk = (name, mx, my, horiz) => { const inner = [], outer = [];
  for (let t = -4; t <= 4; t += 0.25) for (const a of [-0.3, 0, 0.3]) { const along = a * L, off = t * w; const [i, j] = horiz ? toS(mx + along, my + off) : toS(mx + off, my + along);
    if (Math.abs(t) <= 0.6) inner.push([i, j]); else if (Math.abs(t) >= 2.5) outer.push([i, j]); }
  specs.push({ name, type: 'prof', inner, outer }); };
for (const sx of [-1, 1]) for (const sy of [-1, 1]) { mk(`h${sx}${sy}`, sx * (rw / 2 + G + L / 2), cy + sy * rh / 2, true); mk(`v${sx}${sy}`, sx * rw / 2, cy + sy * (rh / 2 + G + L / 2), false); }
const [gx, gy] = toS(0, cy);
specs.push({ name: 'glowC', type: 'box', x: Math.round(gx) - 4, y: Math.round(gy) - 4, w: 8, h: 8 }, { name: 'sheetOut', type: 'box', x: 1080, y: 290, w: 30, h: 30 });
const R = await sample(specs), d = Object.keys(R).filter((k) => /^[hv]/.test(k)).map((k) => R[k][2]);
console.log('torch', JSON.stringify({ a0: a0.map((v) => +v.toFixed(4)), pxPerM: +(1 / Math.hypot(J[0][0], J[1][0])).toFixed(0), k: await page.evaluate(() => +window.__aviva.world.ctx.torch.k.toFixed(2)) }));
console.log('marks', JSON.stringify(R));
console.log('mark dLum mean', (d.reduce((a, b) => a + b, 0) / d.length).toFixed(1), 'min', Math.min(...d).toFixed(1));
}
if (process.env.PILESCAN) {
  await page.mouse.move(1420, 880);
  await page.evaluate(() => { const o = window.__aviva.world.stage.scene.getObjectByName('paper.printer'), m = o.children.find((c) => c.isInstancedMesh).material; m.color.set(0); m.emissive.set(0xff0000); m.emissiveIntensity = 0.8; });
  const ys = await page.evaluate(() => [...document.querySelectorAll('#changelog .log__e')].map((el) => { const b = el.getBoundingClientRect(); return b.top + scrollY + b.height / 2 - innerHeight / 2; }));
  const res = {};
  for (const [label, act] of [['open', () => go('s06', 0.1)], ['e0', () => scrollTo(ys[0])], ['e3', () => scrollTo(ys[3])], ['e4.3', () => scrollTo(ys[4] + (ys[5] - ys[4]) * 0.3)], ['eMid', () => scrollTo(ys[ys.length >> 1])], ['eLast-1', () => scrollTo(ys[ys.length - 2])], ['eLast', () => scrollTo(ys[ys.length - 1])], ['p3.6', () => go('s06', 3.6)], ['p3.85', () => go('s06', 3.85)]]) {
    await act(); await page.waitForTimeout(2200); const r = await sample([{ name: 'red', type: 'red', x: 0, y: 0, w: 1440, h: 900 }]);
    res[label] = r.red + '/' + (await page.evaluate(() => { const o = window.__aviva.world.stage.scene.getObjectByName('paper.printer'); return o.visible + ':' + o.children.find((c) => c.isInstancedMesh).count; }));
  }
  console.log('pilescan red px/visible:count', JSON.stringify(res));
}
console.log('warnings', warns.length ? JSON.stringify(warns) : 'none');
await browser.close();
