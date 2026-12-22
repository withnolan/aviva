// t40-collide.mjs (T40): the collision check. At each <section>:<p> it shoots the page as it is and again with every glyph
// transparent, then lists: text whose real backdrop is not plain (an object's edge under it) or gives it little contrast,
// text over other text, and text cut by the viewport or by a clipping parent. Also writes contact sheets of 12 shots.
//   node work/scripts/web/t40-collide.mjs <outDir> s05:0.4,s05:1.3,-s05:4.2   ("-" = pass through, no shot)
//   env: Q='?nointro&debug&tier=2'  REDUCED=1 (from load)  TOGGLE=1 (switched on before the first shot)  MOUSE=x,y
import { launch } from './launch.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [out = 'work/screenshots/build/t40', list = 's05:0.4'] = process.argv.slice(2);
const Q = process.env.Q ?? '?nointro&debug&tier=2', [mx, my] = (process.env.MOUSE || '40,880').split(',').map(Number);
mkdirSync(out, { recursive: true });
const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: process.env.REDUCED ? 'reduce' : 'no-preference' })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 200)));
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall/.test(m.text())) errors.push(m.type() + ': ' + m.text().slice(0, 200)); });
await page.goto('http://localhost:8080/' + Q, { waitUntil: 'load', timeout: 120000 });
for (let i = 0; i < 600; i++) { if (await page.evaluate(() => !!(window.__aviva && window.__aviva.ready)).catch(() => false)) break; await page.waitForTimeout(100); }
await page.waitForTimeout(1500);
await page.addStyleTag({ content: '.t40-bare *{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;transition:none!important}.t40-bare svg text{fill:transparent!important}' });
await page.mouse.move(mx + 5, my - 5); await page.mouse.move(mx, my);
const settle = () => page.evaluate(() => new Promise((res) => { const t0 = performance.now(); let n = 0; const f = () => { n++; const t = performance.now() - t0; if ((t > 2200 && n > 9) || t > 14000) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
const go = async (k, p) => { await page.evaluate(([k, p]) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(k), p), { immediate: true }); }, [k, p]); await settle(); };
const lines = () => page.evaluate(() => {
  const W = innerWidth, H = innerHeight, res = [], els = []; let id = 0;
  const op = (el) => { let o = 1; for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || (e === el && c.visibility === 'hidden')) return 0; o *= +c.opacity; } return o; };
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = tw.nextNode());) {
    const t = n.textContent.trim(), el = n.parentElement;
    if (!t || !el || el.closest('.sr-only, template, script, style, .skip-link, .print-only')) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    const rects = [...r.getClientRects()].filter((b) => b.width > 3 && b.height > 3 && b.bottom > 0 && b.top < H && b.right > 0 && b.left < W);
    if (!rects.length) continue;
    const o = op(el); if (o < 0.25) continue;
    let cut = '';
    for (let e = el; e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e); if (c.overflowX === 'visible' && c.overflowY === 'visible') continue; const b = e.getBoundingClientRect(); for (const q of rects) if (q.left < b.left - 2 || q.right > b.right + 2 || q.top < b.top - 2 || q.bottom > b.bottom + 2) cut = '.' + (e.className || e.id || e.tagName); if (cut) break; }
    const flow = !!el.closest('.sec--flow') && !el.closest('.s06__print, .s06__lamp');
    for (const q of rects) if (q.left < -1 || q.right > W + 1 || (!flow && (q.top < -1 || q.bottom > H + 1))) cut = cut || 'viewport';
    els.push(el);
    for (const q of rects) res.push({ id, t: t.slice(0, 46), c: getComputedStyle(el).color, o, cls: (el.className && String(el.className)) || el.tagName, x: q.left, y: q.top, w: q.width, h: q.height, cut });
    id++;
  }
  const over = [];
  for (let i = 0; i < res.length; i++) for (let j = i + 1; j < res.length; j++) {
    const a = res[i], b = res[j]; if (a.id === b.id) continue;
    const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ix < 3 || iy < 4 || ix * iy < 0.08 * Math.min(a.w * a.h, b.w * b.h) || els[a.id].contains(els[b.id]) || els[b.id].contains(els[a.id])) continue;
    over.push(`"${a.t}" x "${b.t}" (${Math.round(ix)}x${Math.round(iy)} px at ${Math.round(Math.max(a.x, b.x))},${Math.round(Math.max(a.y, b.y))})`);
  }
  return { res, over };
});
const measure = (b64, res) => page.evaluate(async ([b64, res]) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const c = document.createElement('canvas'); c.width = innerWidth; c.height = innerHeight; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, L = (r, gg, b) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b);
  g.fillStyle = '#000'; const px = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const hits = [];
  for (const q of res) {
    const x = Math.max(0, Math.round(q.x)), y = Math.max(0, Math.round(q.y)), w = Math.min(innerWidth - x, Math.round(q.w)), h = Math.min(innerHeight - y, Math.round(q.h)); if (w < 4 || h < 4) continue;
    const d = g.getImageData(x, y, w, h).data, a = [];
    for (let i = 0; i < d.length; i += 4) a.push([d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114, d[i], d[i + 1], d[i + 2]]);
    a.sort((m, n) => m[0] - n[0]);
    const at = (k) => a[Math.min(a.length - 1, Math.floor(k * a.length))], lo = at(0.04), hi = at(0.96);
    px.clearRect(0, 0, 1, 1); px.fillStyle = q.c; px.fillRect(0, 0, 1, 1); const tc = px.getImageData(0, 0, 1, 1).data, al = (tc[3] / 255) * q.o;
    const cr = (bg) => { const m = [0, 1, 2].map((k) => tc[k] * al + bg[k + 1] * (1 - al)), A = L(...m), B = L(bg[1], bg[2], bg[3]); return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05); };
    const spread = Math.round(hi[0] - lo[0]), con = Math.min(cr(lo), cr(hi));
    if (spread > 34 || con < 3) hits.push(`spread ${spread} contrast ${con.toFixed(1)} "${q.t}" (${q.cls.slice(0, 40)}) ${x},${y} ${w}x${h}`);
  }
  return hits;
}, [b64, res]);
const shots = [];
for (const item of list.split(',')) {
  const pass = item[0] === '-', [k, ps] = item.replace(/^-/, '').split(':'), p = +ps;
  await go(k, p); if (pass) continue;
  if (process.env.TOGGLE && !shots.length) { await page.emulateMedia({ reducedMotion: 'reduce' }); await settle(); await go(k, p); }
  const shot = await page.screenshot({ type: 'jpeg', quality: 82 }); writeFileSync(`${out}/${k}-${p}.jpg`, shot); shots.push([`${k} ${p}`, shot.toString('base64')]);
  const L = await lines();
  await page.evaluate(() => document.documentElement.classList.add('t40-bare')); await page.waitForTimeout(60);
  const bare = await page.screenshot({ type: 'png' }); await page.evaluate(() => document.documentElement.classList.remove('t40-bare'));
  const hits = await measure(bare.toString('base64'), L.res), cut = [...new Set(L.res.filter((q) => q.cut).map((q) => `cut by ${q.cut.slice(0, 40)}: "${q.t}" ${Math.round(q.x)},${Math.round(q.y)} ${Math.round(q.w)}x${Math.round(q.h)}`))];
  console.log(`== ${k}:${p}  ${L.res.length} lines${hits.length + cut.length + L.over.length ? '' : '  clean'}`);
  for (const h of L.over) console.log('   OVER ', h); for (const h of hits) console.log('   3D   ', h); for (const h of cut) console.log('   CUT  ', h);
}
const sheet = await (await browser.newContext({ viewport: { width: 1920, height: 1600 } })).newPage();
for (let i = 0; i < shots.length; i += 12) {
  const part = shots.slice(i, i + 12);
  await sheet.setViewportSize({ width: 1920, height: 400 * Math.ceil(part.length / 3) });
  await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(3,640px);background:#000">${part.map(([n, b]) => `<div style="position:relative;height:400px"><img src="data:image/jpeg;base64,${b}" style="width:640px;height:400px;display:block"><b style="position:absolute;left:6px;top:3px;font:15px sans-serif;background:#e11;color:#fff;padding:0 5px">${n}</b></div>`).join('')}</body>`);
  await sheet.screenshot({ path: `${out}/sheet-${1 + i / 12}.jpg`, type: 'jpeg', quality: 84 });
}
console.log('errors:', errors.length ? [...new Set(errors)] : 'none');
await browser.close();
