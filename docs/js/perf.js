// ?perf: the site scrolls itself and shows how fast this computer draws it. Loaded only with that flag.
// frame = time between pictures (16.7 ms = 60 a second), worst = the longest one, js = our code, gpu = the graphics card.
const med = (a) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN), f1 = (n) => (isFinite(n) ? n.toFixed(1) : '–').padStart(6);

export async function runPerf({ world, scroll, gl: info }) {
  const el = document.body.appendChild(document.createElement('pre'));
  el.style.cssText = 'position:fixed;left:12px;top:12px;z-index:9999;margin:0;padding:14px 18px;background:#fff;color:#111;font:12px/1.35 Consolas,monospace;border:1px solid #111';
  const R = world.stage.renderer, gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), C = world.debug().paper.raw.contact;
  let rec = null; const pending = [], frame = world.frame;
  world.frame = (...a) => {                             // every picture: our time, and the graphics card's own clock
    world.markDirty();
    const q = ext && rec ? gl.createQuery() : null, to = rec, t = performance.now();
    if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    const r = frame(...a);
    if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push([q, to]); }
    if (to) to.js.push(performance.now() - t);
    while (pending.length && gl.getQueryParameter(pending[0][0], gl.QUERY_RESULT_AVAILABLE)) { const [p, o] = pending.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) o.gpu.push(gl.getQueryParameter(p, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(p); }
    return r;
  };
  const go = (y) => scroll.scrollTo(y * innerHeight, { immediate: true }), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const measure = (ms, y0, y1) => new Promise((done) => {
    const o = rec = { dt: [], js: [], gpu: [] }; let t0 = 0, last = 0;
    requestAnimationFrame(function tick(t) {
      if (!t0) t0 = t; else o.dt.push(t - last);
      last = t; const k = Math.min(1, (t - t0) / ms);
      if (y1 !== undefined) go(y0 + (y1 - y0) * k);
      if (k < 1) requestAnimationFrame(tick); else { rec = null; setTimeout(() => done(o), 250); }
    });
  });
  const row = (name, o) => `${name.padEnd(12)}${f1(med(o.dt))}${f1(Math.max(...o.dt))}${f1(med(o.js))}${f1(med(o.gpu))}\n`, head = 'ms           frame worst    js   gpu\n';
  let out = `AVIVA speed test\n${info.renderer}\ntier ${info.tier} · window ${innerWidth}x${innerHeight} · screen ${devicePixelRatio} · drawn at ${R.getPixelRatio()}\n\n${head}`;
  const say = (s) => { el.textContent = out + s; };
  say('\nWarming up. Please don\'t touch anything.'); await wait(9000);
  for (const s of scroll.secs) { say(`\nMeasuring ${s.key}…`); go(s.top); await wait(150); out += row(s.key, await measure(1800, s.top, s.bot)); }
  out += '\nstanding still, one part switched off\n';
  const dpr = R.getPixelRatio(), size = (d) => { R.setPixelRatio(d); R.setSize(innerWidth, innerHeight, false); }, render = R.render;
  const off = { 'all on': [() => {}, () => {}], 'no soft shd': [() => { C.enabled = false; }, () => { C.enabled = true; }], 'no hard shd': [() => { R.shadowMap.autoUpdate = false; }, () => { R.shadowMap.autoUpdate = true; }],
    'half pixels': [() => size(dpr * 0.7), () => size(dpr)], 'no 3D': [() => { R.render = () => {}; }, () => { R.render = render; }], 'no text': [() => document.querySelector('main').style.setProperty('display', 'none'), () => document.querySelector('main').style.removeProperty('display')] };
  for (const [k, p] of [['s01', 1.9], ['s03', 2]]) for (const [name, [a, z]] of Object.entries(off)) { const y = scroll.yOf(scroll.byKey(k), p) / innerHeight; go(y); await wait(120); say(`\nMeasuring ${k} ${name}…`); a(); const o = await measure(900); z(); out += row(`${k} ${name}`.slice(0, 15).padEnd(15), o); }
  out += `\ndrawn at ${R.getPixelRatio()} at the end`; say('\nDONE. Please send a screenshot of this box.');
  el.dataset.done = '1';
}
