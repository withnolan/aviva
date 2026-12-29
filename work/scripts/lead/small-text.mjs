// small-text.mjs: every piece of text on the page that is under 12 px, or under 4.5:1 (3:1 from 24 px) against what is really behind it: the picture is taken once with
// the text and once without, and the text's own colour is measured against the pixels under it. node work/scripts/lead/small-text.mjs [from] [to] (viewports; docs/ on 8080)
import { chromium } from 'playwright';
const [from = 0, to = 200] = process.argv.slice(2).map(Number), W = +(process.env.W || 1536), H = +(process.env.H || 730);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const say = (o) => console.log(`${o.y.toFixed(1).padStart(5)}  ${o.px.toFixed(1).padStart(5)} px  ${o.c.toFixed(1).padStart(4)}:1  [${o.box}]  ${String(o.cls).slice(0, 30).padEnd(30)} ${o.s}`);
const p = await b.newPage({ viewport: { width: W, height: H } }), q = await b.newPage(), seen = new Map();
await p.goto('http://localhost:8080/?nointro&debug&tier=0'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 });
await p.addStyleTag({ content: '.__bare * { color: transparent !important; text-shadow: none !important; } .__bare svg text { fill: transparent !important; } .__still, .__still * { transition: none !important; animation: none !important; }' });
const max = await p.evaluate(() => window.__aviva.scroll.max / innerHeight);
for (let y = from + +(process.env.OFF || 0); y < Math.min(to, max); y += +(process.env.STEP || 1)) {
  await p.evaluate((y) => window.__aviva.scroll.scrollTo(y * innerHeight, { immediate: true }), y); await p.waitForTimeout(700);
  const T = await p.evaluate(() => {
    document.documentElement.classList.add('__still'); window.__aviva.gsap.ticker.sleep();                         // nothing moves while it is measured
    const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), r = document.createRange();
    for (let n; (n = w.nextNode());) {
      const s = n.textContent.trim(), e = n.parentElement; if (!s || !e || e.closest('script,style,template,noscript,.sr-only')) continue;
      r.selectNodeContents(n); const c = r.getBoundingClientRect(); if (c.width < 3 || c.height < 3 || c.bottom < 4 || c.top > innerHeight - 4 || c.right < 4 || c.left > innerWidth - 4) continue;
      const g = getComputedStyle(e); if (g.visibility === 'hidden' || g.display === 'none') continue;
      let op = 1; for (let k = e; k; k = k.parentElement) op *= +getComputedStyle(k).opacity; if (op < 0.85) continue;
      const m = (g.color.match(/[\d.]+/g) || []).map(Number); if (m[3] === 0 || g.webkitTextFillColor === 'rgba(0, 0, 0, 0)') continue; const hit = document.elementFromPoint(Math.min(innerWidth - 2, Math.max(1, c.left + c.width / 2)), Math.min(innerHeight - 2, Math.max(1, c.top + c.height / 2)));
      out.push({ s: s.slice(0, 44), px: parseFloat(g.fontSize) * (c.height > 0 && e.offsetHeight ? e.getBoundingClientRect().height / e.offsetHeight : 1), col: m.slice(0, 3), a: (m[3] ?? 1) * op, box: [c.left, c.top, c.width, c.height].map(Math.round), cls: (e.className && e.className.baseVal === undefined ? e.className : 'svg') || e.tagName, covered: !!hit && getComputedStyle(hit).pointerEvents !== 'none' && !e.contains(hit) && !hit.contains(e) });
    }
    return out;
  });
  await p.evaluate(() => document.documentElement.classList.add('__bare')); await p.waitForTimeout(60); const img = (await p.screenshot({ type: 'png' })).toString('base64'); await p.evaluate(() => { document.documentElement.classList.remove('__bare', '__still'); window.__aviva.gsap.ticker.wake(); });
  const R = await q.evaluate(async ({ img, T }) => {
    const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + img)).blob()), x = new OffscreenCanvas(i.width, i.height).getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0);
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, L = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
    return T.map((t) => { const [l, y, w, h] = t.box, X = Math.max(0, l), Y = Math.max(0, y), d = x.getImageData(X, Y, Math.max(1, Math.min(i.width - X, w)), Math.max(1, Math.min(i.height - Y, h))).data, c = []; for (let k = 0; k < d.length; k += 4 * 7) { const bg = [d[k], d[k + 1], d[k + 2]], f = t.col.map((v, j) => v * t.a + bg[j] * (1 - t.a)), A = L(f), B = L(bg); c.push((Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05)); } c.sort((a, b) => a - b); return c[Math.floor(c.length * 0.12)]; });      // nearly the worst spot under it
  }, { img, T });
  T.forEach((t, i) => { if (t.covered) return; const c = R[i], bad = t.px < 11.9 || c < (t.px >= 24 ? 3 : 4.5); if (!bad) return; const k = t.cls + '|' + t.s, o = seen.get(k); if (o) return; seen.set(k, t); const o2 = { ...t, c, y }; say(o2); });
}
console.log(`${seen.size} pieces of text to look at (${from} to ${Math.min(to, max).toFixed(1)})`); await b.close();
