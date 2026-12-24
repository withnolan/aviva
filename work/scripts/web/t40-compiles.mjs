// t40-compiles.mjs (T40): which shader programs are first compiled INSIDE a rendered frame while scrolling (each one is a
// freeze on a real GPU), as opposed to ahead of time by compile()/compileAsync(). Prints the section, the program's name and
// what sets it apart, and how long that frame's render took here.
//   node work/scripts/web/t40-compiles.mjs [query] [fromSec]      e.g. '?debug&tier=2' s12
import { launch } from './launch.mjs';
const [q = '?debug&tier=2', from = ''] = process.argv.slice(2);
const b = await launch(), p = await b.newPage({ viewport: { width: 640, height: 400 } });
await p.goto('http://localhost:8080/' + q);
for (let i = 0; i < 600; i++) { if (await p.evaluate(() => !!(window.__aviva && window.__aviva.world)).catch(() => false)) break; await p.waitForTimeout(100); }
await p.evaluate(() => {
  const r = window.__aviva.world.stage.renderer, orig = r.render, log = (window.__cmp = []); let depth = 0;
  r.render = function (...a) {
    const P = r.info.programs, had = new Set(P), t0 = performance.now(); depth++;
    try { return orig.apply(this, a); } finally {
      depth--;
      const add = P.filter((x) => !had.has(x));
      if (add.length) {
        const S = window.__aviva.scroll, s = S.current;
        for (const x of add) log.push(`${s.key} p ${s.p.toFixed(2)}  ${x.name || x.type}  rt ${r.getRenderTarget() ? 1 : 0}  frame ${Math.round(performance.now() - t0)} ms  key ${x.cacheKey.length > 260 ? '…' + x.cacheKey.slice(-200).replace(/\s+/g, ' ') : x.cacheKey.replace(/\s+/g, ' ')}`);
      }
    }
  };
});
await p.waitForTimeout(25000); await p.mouse.move(300, 200);
if (from) { await p.evaluate((k) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(k), 0) - innerHeight * 2.6, { immediate: true }); }, from); await p.waitForTimeout(9000); }
const n0 = await p.evaluate(() => window.__cmp.splice(0).length); console.log('compiled in a frame before the scroll:', n0);
for (let i = 0; i < 900; i++) {
  await p.mouse.wheel(0, 160); await p.waitForTimeout(60);
  const [out, end] = await p.evaluate(() => [window.__cmp.splice(0), scrollY + innerHeight >= document.documentElement.scrollHeight - 5]);
  for (const l of out) console.log(l); if (end) break;
}
await p.waitForTimeout(3000); for (const l of await p.evaluate(() => window.__cmp.splice(0))) console.log(l);
console.log('end:', await p.evaluate(() => window.__aviva.world.stage.renderer.info.programs.length), 'programs'); await b.close();
