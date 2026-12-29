// s09-cast.mjs [out dir] [WxH …]: the six paper reviewers. Fails if a figure is missing, if the pointer over one does not make it speak (lamp, quote, a hop that
// ends on the floor), if they do not turn towards the pointer, or if one stands behind the curtains or in front of the quote. Needs the site on port 8080.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [out = 'work/screenshots/s09', ...given] = process.argv.slice(2), sizes = given.length ? given : ['1536x730', '1280x640', '1440x900'];
mkdirSync(out, { recursive: true }); let bad = 0;
await Promise.all(sizes.map(async (wh) => {
  const [width, height] = wh.split('x').map(Number), b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width, height } }), say = []; p.on('pageerror', (e) => say.push(e.message));
  await p.goto('http://localhost:8080/?nointro&debug&tier=0'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 90000 });
  await p.evaluate(() => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey('s09'), 0.9), { immediate: true }); });
  await p.waitForFunction(() => { const o = window.__aviva.world.stage.scene.getObjectByName('paper.reviews'); return o && o.visible && window.__aviva.world.ctx.revs.focused === 0; }, null, { timeout: 60000 });
  const r = await p.evaluate(() => {
    const W = window.__aviva.world, cam = W.stage.camera, set = W.stage.scene.getObjectByName('paper.reviews'), figs = []; set.traverse((o) => { if (o.userData.index !== undefined) figs[o.userData.index] = o; });
    return figs.map((f) => { f.updateWorldMatrix(true, false); const a = f.geometry.attributes.position, v = f.position.clone(), r = { l: 1e9, r: -1e9, t: 1e9, b: -1e9, n: f.geometry.index.count / 3 }; for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(f.matrixWorld).project(cam); const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight; r.l = Math.min(r.l, x); r.r = Math.max(r.r, x); r.t = Math.min(r.t, y); r.b = Math.max(r.b, y); } return r; });
  });
  if (r.length !== 6 || r.some((f) => f.n < 500)) say.push('a figure is missing');
  const quote = await p.evaluate(() => Math.max(...[...document.querySelectorAll('.reviews .review')].map((e) => e.getBoundingClientRect().bottom)));
  r.forEach((f, i) => { if (f.l < width * 0.05 || f.r > width * 0.95) say.push(`${i} stands behind the curtain (${Math.round(f.l)} to ${Math.round(f.r)})`); if (f.t < quote - 6) say.push(`${i} reaches into the quote (${Math.round(f.t)} < ${Math.round(quote)})`); });
  for (const i of [4, 1]) {
    await p.mouse.move((r[i].l + r[i].r) / 2, r[i].t * 0.4 + r[i].b * 0.6); await p.waitForFunction((i) => window.__aviva.world.ctx.revs.focused === i, i, { timeout: 8000 }).catch(() => say.push(`${i} does not hear the pointer`)); await p.waitForTimeout(2500);
    const s = await p.evaluate((i) => { const set = window.__aviva.world.stage.scene.getObjectByName('paper.reviews'); let f; set.traverse((o) => { if (o.userData.index === i) f = o; }); return { lit: f.material.uniforms.uLit.value, y: f.parent.position.y, cur: [...document.querySelectorAll('.reviews .review')].findIndex((e) => e.classList.contains('is-cur')), first: (() => { let g; set.traverse((o) => { if (o.userData.index === 0) g = o; }); return g.parent.rotation.y; })() }; }, i);
    if (s.lit < 0.9) say.push(`${i}: its lamp stays down (${s.lit.toFixed(2)})`); if (Math.abs(s.y) > 1e-4) say.push(`${i} is still in the air`); if (s.cur !== i) say.push(`${i}: the quote shown is ${s.cur}`); r[i].turn = s.first;
    await p.screenshot({ path: `${out}/cast-${wh}-${i}.jpg`, type: 'jpeg', quality: 86 });
  }
  if (!(r[4].turn > r[1].turn + 0.05)) say.push(`the printer does not follow the pointer (${r[4].turn.toFixed(2)}, ${r[1].turn.toFixed(2)})`);
  console.log(wh, say.length ? say.join('; ') : 'ok'); bad += say.length; await b.close();
}));
process.exit(bad ? 1 : 0);
