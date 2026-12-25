// s10-ring.mjs [out dir] [WxH …]: s10's ring at several window sizes. Fails if a crane touched by the cursor does not jump, if one never comes
// down again, if the vote does not turn the loser's lamp down, or if any words on the set overlap. Needs the site on port 8080.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [out = 'work/screenshots/s10', ...given] = process.argv.slice(2), sizes = given.length ? given : ['1536x730', '1280x640', '1440x900'];
mkdirSync(out, { recursive: true }); let bad = 0;
await Promise.all(sizes.map(async (wh) => {
  const [width, height] = wh.split('x').map(Number), b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width, height } }), say = [], errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://localhost:8080/?nointro&debug&tier=0'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready && window.__aviva.world.debug().ring.ready, null, { timeout: 90000 });
  await p.evaluate(() => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey('s10'), 1.05), { immediate: true }); });
  const down = () => p.waitForFunction(() => window.__aviva.world.debug().ring.crowd.birds.every((o) => o.h === 0), null, { timeout: 25000 }).then(() => true, () => false);
  if (!await down()) say.push('the cranes never landed');
  const at = await p.evaluate(() => { const A = window.__aviva, r = A.world.debug().ring, c = r.crowd, f = c.startle.bind(c); window.__up = []; c.startle = (i, v) => { window.__up.push(i); f(i, v); };
    const v = c.birds[2].at.clone(); v.y += 0.035; r.object.localToWorld(v); v.project(A.world.stage.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
  await p.mouse.move(at[0] + 60, at[1] - 60); await p.waitForTimeout(400); await p.mouse.move(...at);
  await p.waitForFunction(() => window.__up.includes(2), null, { timeout: 5000 }).catch(() => say.push('the touched crane did not jump'));
  if (!await down()) say.push('the touched crane never came down');
  await p.click('#s10-votes [data-vote="a"]'); await p.waitForFunction(() => { const A = window.__aviva.world.ctx.arena; return A.kB < 0.3 && A.kA > 1.1; }, null, { timeout: 15000 }).catch(() => say.push('the lamps ignored the vote'));
  await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/ring-${wh}.jpg`, type: 'jpeg', quality: 85 });
  say.push(...await p.evaluate(() => {
    const box = (s) => {                                    // of the letters themselves, not of the block they stand in
      const w = document.createTreeWalker(document.querySelector(s), NodeFilter.SHOW_TEXT), g = document.createRange(), r = { left: 1e9, top: 1e9, right: -1e9, bottom: -1e9 };
      while (w.nextNode()) { g.selectNodeContents(w.currentNode); for (const q of g.getClientRects()) if (q.width) { r.left = Math.min(r.left, q.left); r.top = Math.min(r.top, q.top); r.right = Math.max(r.right, q.right); r.bottom = Math.max(r.bottom, q.bottom); } }
      return Object.assign(r, { width: r.right - r.left, height: r.bottom - r.top });
    }, hit = [], R = [...document.querySelector('.board__housing').children].map((e) => e.getBoundingClientRect());      // the flaps' letters are ::before: their rows count as blocks
    const rows = { left: R[0].left, right: R[0].right, top: R[0].top, bottom: R[R.length - 1].bottom, width: R[0].width, height: R[R.length - 1].bottom - R[0].top };
    const o = Object.fromEntries(Object.entries({ heading: '.s10__head .h2', subtitle: '.s10__head .body', A: '.s10__label--a', B: '.s10__label--b', board: '.board__housing', note: '.board__note', result: '.s10__out:not([hidden])', vote: '#s10-votes' }).map(([k, s]) => [k, k === 'board' ? rows : box(s)])), k = Object.keys(o);
    k.forEach((a, i) => k.slice(i + 1).forEach((c) => { const P = o[a], Q = o[c]; if (P.left < Q.right && Q.left < P.right && P.top < Q.bottom && Q.top < P.bottom) hit.push(`${a} runs into ${c}`); }));
    const w = window.__aviva.world.ctx.arena; if (o.result.width > w.card.w || o.result.height > w.card.h) hit.push('the result does not fit its card'); if (o.board.width > w.win.w || o.board.height > w.win.h) hit.push('the scoreboard does not fit its window'); return hit;
  }), ...errors);
  console.log(wh, say.length ? say.join('; ') : 'ok'); bad += say.length; await b.close();
}));
process.exit(bad ? 1 : 0);
