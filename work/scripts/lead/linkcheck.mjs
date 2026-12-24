// Every link, image and file the page (and 404, lab, research) points at: does it exist?  node work/scripts/lead/linkcheck.mjs [base] [EXT=1: outside links too]
import { execFile } from 'node:child_process';
const base = process.argv[2] || 'http://localhost:8080/', seen = new Map(), bad = [], ext = new Set(), q = [base, base + '404.html'];
while (q.length) {
  const u = q.shift(); if (seen.has(u)) continue; seen.set(u, 1);
  const r = await fetch(u); if (!r.ok && !u.endsWith('404.html')) { bad.push(`${r.status} ${u}`); await r.arrayBuffer(); continue; }
  if (!/html|css/.test(r.headers.get('content-type') || '')) { await r.arrayBuffer(); continue; }
  const t = (await r.text()).replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, '').replaceAll('content="https://withnolan.github.io/aviva/', `src="${base}`);   // the share picture too
  const ids = new Set([...t.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const m of t.matchAll(/(?:href|src|data-src|poster)="([^"]+)"|url\(["']?([^"')]+)["']?\)/g)) {
    const h = (m[1] || m[2]).replace(/&amp;/g, '&'); if (/assets\/fallback\/f\d/.test(h)) continue;   // stills that are switched off (config.js fallbackStills)
    if (/^(data|mailto|blob):|^\$|^%23|^var/.test(h)) continue;
    if (h.startsWith('#')) { if (h.length > 1 && r.headers.get('content-type').includes('html') && !ids.has(h.slice(1)) && !t.includes(`id='${h.slice(1)}'`)) bad.push(`no #id ${h} on ${u}`); continue; }
    const v = new URL(h, u); v.hash = ''; if (v.href.startsWith(base)) q.push(v.href); else if (/^http/.test(v.href)) ext.add(v.href);
  }
}
console.log(seen.size, 'local files checked'); 
if (process.env.EXT) await Promise.all([...ext].map((u) => new Promise((done) => execFile('curl', ['-sL', '-m', '15', '-o', '/dev/null', '-w', '%{http_code}', u], (e, out) => { if (out !== '200') bad.push(`outside ${out} ${u}`); done(); }))));   // curl: it knows the proxy
console.log(ext.size, 'outside links'); console.log(bad.length ? bad.join('\n') : 'all good'); process.exit(bad.length ? 1 : 0);
