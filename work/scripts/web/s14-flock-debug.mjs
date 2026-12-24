// s14-flock-debug.mjs: the flock's launch points and progress (T38 debugging)
import { launch } from './launch.mjs';
const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
await page.goto('http://localhost:8080/?nointro', { waitUntil: 'load', timeout: 120000 });
for (let i = 0; i < 400; i++) { if (await page.evaluate(() => !!(window.__aviva && window.__aviva.ready)).catch(() => false)) break; await page.waitForTimeout(100); }
await page.evaluate(() => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey('s14'), 2.5), { immediate: true }); });
for (let k = 0; k < 8; k++) {
  await page.waitForTimeout(250);
  const r = await page.evaluate(() => {
    const w = window.__aviva.world, sc = w.debug ? null : null;
    const scene = w.stage ? w.stage.scene : null;
    let fl = null; scene && scene.traverse((o) => { if (o.name === 'paper.flock') fl = o; });
    const m = fl && fl.children[0], c = w.stage.camera;
    const pos = []; if (m) { const M = new m.matrix.constructor(); for (let i = 0; i < 3; i++) { m.getMatrixAt(i, M); pos.push([M.elements[12], M.elements[13], M.elements[14]].map((v) => +v.toFixed(2))); } }
    return { F: { ...w.ctx.flock, aim: w.ctx.flock.aim.toArray().map((v) => +v.toFixed(2)) }, cam: c.position.toArray().map((v) => +v.toFixed(2)), fov: c.fov, vis: fl && fl.visible, pos, time: +window.__aviva.E.time.toFixed(2) };
  });
  console.log(JSON.stringify(r));
}
await browser.close();
