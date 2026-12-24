// ink-pages.mjs (T36b): bake the s13 printout's ink. Reads docs/assets/paper/pages/page-N.webp (pages.sh's renders of the
// PDF) from the running site, turns each into ink with the exact math printout.js used to run at build time (alpha =
// darkness against the white paper, colour kept; neutral type x1.5 denser), and writes docs/assets/paper/pages/ink-N.webp
// (lossy colour + alpha) for printout.js to load as is. Rerun after pages.sh.
// Usage: node work/scripts/paper-proto/ink-pages.mjs [quality 0..1, default 0.9] [base, default http://localhost:8080]
import { launch } from '../web/launch.mjs';
import { writeFileSync, statSync } from 'node:fs';
const Q = +(process.argv[2] || 0.9), base = process.argv[3] || 'http://localhost:8080', dir = '/home/user/aviva/docs/assets/paper/pages/';
const browser = await launch(), page = await (await browser.newContext()).newPage();
await page.goto(base + '/assets/paper/pages/page-1.webp');                       // same origin: the canvases stay readable
let tot = 0, tot0 = 0;
for (let n = 1; n <= 8; n++) {
  const r = await page.evaluate(async ([src, Q]) => {
    const im = new Image(); im.src = src; await im.decode();
    const c = document.createElement('canvas'); c.width = 620; c.height = 877; const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const mn = Math.min(p[i], p[i + 1], p[i + 2]), mx = Math.max(p[i], p[i + 1], p[i + 2]), a0 = (255 - mn) / 255;
      const grey = 1 - Math.min(1, Math.max(0, ((mx - mn) / 255 - 0.06) / 0.14));
      for (let ch = 0; ch < 3; ch++) p[i + ch] = a0 > 0.001 ? Math.min(255, Math.max(0, Math.round((p[i + ch] - (1 - a0) * 255) / a0))) : 0;
      p[i + 3] = Math.round(Math.min(1, a0 * (1 + 0.5 * grey)) * 255);
    }
    const ref = new Uint8ClampedArray(p); x.putImageData(d, 0, 0);
    const url = c.toDataURL('image/webp', Q);
    // round trip: the alpha error, and the colour error where the ink is dense
    const im2 = new Image(); im2.src = url; await im2.decode();
    const c2 = document.createElement('canvas'); c2.width = 620; c2.height = 877; const x2 = c2.getContext('2d', { willReadFrequently: true }); x2.drawImage(im2, 0, 0);
    const q = x2.getImageData(0, 0, 620, 877).data; let ea = 0, ec = 0, nc = 0;
    for (let i = 0; i < q.length; i += 4) { ea += Math.abs(q[i + 3] - ref[i + 3]); if (ref[i + 3] > 128) { nc++; for (let ch = 0; ch < 3; ch++) ec += Math.abs(q[i + ch] - ref[i + ch]) / 3; } }
    return { url, ea: +(ea / (q.length / 4)).toFixed(2), ec: +(ec / Math.max(1, nc)).toFixed(2) };
  }, [base + '/assets/paper/pages/page-' + n + '.webp', Q]);
  const buf = Buffer.from(r.url.split(',')[1], 'base64'); writeFileSync(dir + 'ink-' + n + '.webp', buf);
  tot += buf.length; tot0 += statSync(dir + 'page-' + n + '.webp').size;
  console.log(`ink-${n}.webp ${(buf.length / 1024).toFixed(0)} KB  alpha err ${r.ea}  ink colour err ${r.ec}`);
}
console.log(`total ${(tot / 1024).toFixed(0)} KB (the page renders: ${(tot0 / 1024).toFixed(0)} KB)`);
await browser.close();
