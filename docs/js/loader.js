// loader.js: starts the loading screen before anything else has arrived (a plain script, right after its markup). A worker draws it
// (pages.js: a ream of paper, turned over sheet by sheet); where that is not possible, in the calm version and in tests, the room behind it
// and its sunrise (ui.css .loader) are the loading screen. main.js createLoader() drives both.
(function () {
  var el = document.getElementById('s00-loader'), cv = el.querySelector('canvas'), q = location.search, w = null, next = null, off = new AbortController();
  if (document.documentElement.classList.contains('reduce-motion') || /[?&](nogl|nointro|perf|reduce)\b/.test(q) || !window.Worker || !cv.transferControlToOffscreen) return;
  try { w = new Worker('js/pages.js'); } catch (e) { return; }
  var P = window.avivaPages = {
    on: true,
    post: function (m, t) { if (P.on) w.postMessage(m, t || []); },
    /** everything has loaded: fn runs as the last sheet starts to turn, or at once if there are no pages (any more) */
    finish: function (fn) { next = fn; if (!P.on) return go(); el.classList.remove('is-paper'); P.post({ finish: true }); setTimeout(go, 5000); },
    stop: function () { if (!P.on) return; P.on = false; off.abort(); w.terminate(); el.classList.remove('is-paper', 'has-pages', 'is-on'); go(); },
  };
  function go() { var f = next; next = null; if (f) f(); }
  w.onmessage = function (e) { if (e.data === 'on') el.classList.add('is-on'); else if (e.data === 'last') go(); else P.stop(); };      // 'no', 'end'
  w.onerror = function () { P.stop(); };
  setTimeout(P.stop, 60000);
  el.classList.add('is-paper', 'has-pages');
  var o = cv.transferControlToOffscreen(), at = function (f) { return new URL(f, document.baseURI).href; };
  P.post({ canvas: o, w: innerWidth, h: innerHeight, dpr: devicePixelRatio || 1, lines: el.dataset.lines.split('|'), label: el.dataset.label, turn: el.dataset.turn, force: /[?&]tier=2/.test(q),
    font: at('assets/fonts/hanken-grotesk-var-latin.woff2'), leaves: at('assets/sets/wall-leaves.webp') }, [o]);
  addEventListener('pointermove', function (e) { P.post({ at: [e.clientX / innerWidth, e.clientY / innerHeight] }); }, { passive: true, signal: off.signal });
  addEventListener('pointerdown', function () { P.post({ flip: true }); }, { passive: true, signal: off.signal });      // turn one yourself
  addEventListener('resize', function () { P.post({ size: [innerWidth, innerHeight, devicePixelRatio || 1] }); }, { signal: off.signal });
})();
