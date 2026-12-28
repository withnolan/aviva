// What one frame costs along the page. Software rendering, so compare rows and columns, never read as real ms.
//   node work/scripts/lead/cost.mjs [s02:1.9,s06:2 …]   env: W H TIER FAST=1 (skip the two variants)
// js: our code + GL calls; full: until the picture is finished; then the same without the contact shadow / the shadow map;
// calls, tris: every pass of the frame together.
import { chromium } from 'playwright';
const spots = (process.argv[2] || 's01:0,s01:1.9,s02:1.2,s02:1.9,s03:2,s04:0.8,s04:4.6,s05:1,s06:2,s06b:0.8,s07:1.7,s07b:1.2,s08:1.5,s09:1.5,s10:1,s12:1,s13:0.4,s13b:0.7,s14:1').split(',').map((s) => s.split(':'));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +(process.env.W || 960), height: +(process.env.H || 600) } });
await p.goto(`http://localhost:8080/?nointro&debug&tier=${process.env.TIER || 2}`); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 }); await p.waitForTimeout(6000);
console.log('spot        js  full | -contact -shadow | calls   ktris');
for (const [k, q] of spots) {
  await p.evaluate(([k, q]) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(k), +q), { immediate: true }); }, [k, q]); await p.waitForTimeout(2500);
  const r = await p.evaluate(async (FAST) => {
    const A = window.__aviva, W = A.world, R = W.stage.renderer, gl = R.getContext(), px = new Uint8Array(4), C = W.debug().paper.contact || W.debug().paper.raw.contact, sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const run = (n) => { const o = { js: [], full: [] }; for (let i = 0; i < n; i++) { W.markDirty(); sync(); R.info.autoReset = false; R.info.reset(); const t = performance.now(); A.scroll.update(); W.frame(1 / 60, A.scroll, A.grounds.frame(A.scroll.Y)); const j = performance.now(); sync(); o.js.push(j - t); o.full.push(performance.now() - t); o.calls = R.info.render.calls; o.tris = R.info.render.triangles; } R.info.autoReset = true; const m = (a) => a.sort((x, y) => x - y)[a.length >> 1]; return { js: m(o.js), full: m(o.full), calls: o.calls, tris: o.tris }; };
    const a = run(4); let c = 0, s = 0; if (!FAST) R.shadowMap.autoUpdate = false, s = run(3).full, R.shadowMap.autoUpdate = true; if (!FAST && C) { C.enabled = false; c = run(3).full; C.enabled = true; } return { ...a, c, s };
  }, !!process.env.FAST);
  console.log(`${(k + ':' + q).padEnd(9)} ${r.js.toFixed(0).padStart(4)} ${r.full.toFixed(0).padStart(5)} | ${r.c.toFixed(0).padStart(7)} ${r.s.toFixed(0).padStart(7)} | ${String(r.calls).padStart(5)} ${(r.tris / 1000).toFixed(0).padStart(7)}`);
}
await b.close();
