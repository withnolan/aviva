// What blocks the main thread from page start to the end of the intro: long tasks, then the functions that cost most (CDP
// profile, inclusive by our own functions and self by native GL calls). TIER=2 node work/scripts/lead/bootprof.mjs [url]
import { chromium } from 'playwright';
const url = process.argv[2] || `http://localhost:8080/?debug${process.env.TIER ? '&tier=' + process.env.TIER : ''}`;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +(process.env.W || 1440), height: +(process.env.H || 900) } });
await p.addInitScript(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); });
const log = []; let done; const fin = new Promise((r) => { done = r; });
p.on('console', (m) => { const t = m.text(); if (/\[aviva/.test(t) && !/frame ms/.test(t)) log.push(t.slice(0, 150)); if (/intro done/.test(t)) done(); });
const c = await p.context().newCDPSession(p); await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 1000 }); await c.send('Profiler.start');
await p.goto(url); await Promise.race([fin, p.waitForTimeout(60000)]); await p.waitForTimeout(+(process.env.AFTER || 0));
const { profile } = await c.send('Profiler.stop');
console.log(log.join('\n')); console.log('long tasks [start, ms]:', JSON.stringify(await p.evaluate(() => window.__lt.filter((x) => x[1] >= 80))));
const N = new Map(profile.nodes.map((n) => [n.id, n])), self = new Map(); profile.samples.forEach((id, i) => self.set(id, (self.get(id) || 0) + profile.timeDeltas[i] / 1000));
for (const n of profile.nodes) for (const k of n.children || []) N.get(k).parent = n.id;
const name = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').slice(-2).join('/')}:${n.callFrame.lineNumber + 1}`, S = {}, I = {};
for (const [id, ms] of self) { S[name(N.get(id))] = (S[name(N.get(id))] || 0) + ms; const seen = new Set(); for (let n = N.get(id); n; n = N.get(n.parent)) { const k = name(n); if (!seen.has(k)) { seen.add(k); I[k] = (I[k] || 0) + ms; } } }
const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${Math.round(v)}\t${k}`).join('\n');
console.log('SELF ms\n' + top(S, 25)); console.log('INCLUSIVE ms (ours)\n' + top(Object.fromEntries(Object.entries(I).filter(([k]) => !/three/.test(k))), 45)); await b.close();
