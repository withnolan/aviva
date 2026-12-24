// When each shader program is linked from page start to the end of the intro (+ AFTER ms), who asked for it, how big it is.
// TIER=2 node work/scripts/lead/links.mjs [url]
import { chromium } from 'playwright';
const url = process.argv[2] || `http://localhost:8080/?debug${process.env.TIER ? '&tier=' + process.env.TIER : ''}`;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +(process.env.W || 720), height: +(process.env.H || 450) } });
await p.addInitScript((PAR) => {
  const G = WebGL2RenderingContext.prototype, src = new WeakMap(), fs = new WeakMap(); window.__ln = [];
  const ss = G.shaderSource; G.shaderSource = function (s, t) { src.set(s, t); return ss.call(this, s, t); };
  const at = G.attachShader; G.attachShader = function (q, s) { fs.set(q, src.get(s) || ''); return at.call(this, q, s); };   // the last one: the fragment shader
  if (PAR) {                                       // act like Chrome on a real GPU: programs link in the background, ~120 ms each
    const ge = G.getExtension, gp = G.getProgramParameter, es = G.getSupportedExtensions, t0 = new WeakMap(); window.__t0 = t0;
    G.getExtension = function (n) { return n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91B1 } : ge.call(this, n); };
    G.getSupportedExtensions = function () { return [...es.call(this), 'KHR_parallel_shader_compile']; };
    G.getProgramParameter = function (q, n) { return n === 0x91B1 ? performance.now() - (t0.get(q) || 0) > 120 : gp.call(this, q, n); };
  }
  const lp = G.linkProgram; Error.stackTraceLimit = 40;
  G.linkProgram = function (q) {
    if (window.__t0) window.__t0.set(q, performance.now()); const f = fs.get(q), st = new Error().stack.split('\n').filter((l) => /\/js\//.test(l) && !/vendor/.test(l)).map((l) => (l.match(/at (?:async )?(?:new )?([\w.]+)/) || [])[1] + '@' + (l.match(/([\w-]+\.js:\d+)/) || [])[1]).slice(0, 3);
    window.__ln.push([Math.round(performance.now()), (f.match(/#define SHADER_NAME (\S+)/) || [])[1] || (f.match(/#define SHADER_TYPE (\S+)/) || [])[1] || '?', Math.round(f.length / 1000), st.join(' < ')]); return lp.call(this, q);
  };
}, !!process.env.PAR);
let done; const fin = new Promise((r) => { done = r; }), log = [];
p.on('console', (m) => { const t = m.text(); if (/ready|warm|revealed|intro done|precompile|error/i.test(t)) log.push(t.slice(0, 80)); if (/intro done/.test(t)) done(); });
await p.goto(url); await Promise.race([fin, p.waitForTimeout(45000)]); await p.waitForTimeout(+(process.env.AFTER || 6000));
console.log(log.join('\n')); for (const l of await p.evaluate(() => window.__ln)) console.log(l.join('  ')); await b.close();
