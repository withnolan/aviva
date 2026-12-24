// config.js: the few values that must live in exactly one place.
//
// CREDIT: the person credited in the final CTA and the footer (decision #21: the GitHub account is now withnolan).
// Changing the name or the URLs here updates the site at boot (ui.applyCredit fills every [data-credit] element).
// index.html carries the same values as plain text for the no-JS page.
export const CREDIT = {
  name: 'withnolan',
  profile: 'https://github.com/withnolan',
  repo: 'https://github.com/withnolan/aviva',
};

// The section plan (brief Part 2): id, length in viewport heights, pinned or not, ground.
// The DOM is the source of the lengths (style="--len:…"); this table is used to sanity-check it at boot.
export const SECTIONS = [
  { id: 's01-hero', key: 's01', len: 2, pin: true },      // holds all 2 vh (sec--hold): the h1 stays to 2.0 vh
  { id: 's02-thin', key: 's02', len: 3.4, pin: true },
  { id: 's03-intelligence', key: 's03', len: 7, pin: true },
  { id: 's04-outputs', key: 's04', len: 8, pin: true },
  { id: 's05-architecture', key: 's05', len: 5, pin: true },
  { id: 's06-release-notes', key: 's06', len: 4, pin: false },
  { id: 's06b-roadmap', key: 's06b', len: 1.5, pin: true },   // T30: the crease pattern (sec--hold: pinned all 1.5 vh)
  { id: 's07-surface', key: 's07', len: 4.5, pin: true },
  { id: 's08-afterlife', key: 's08', len: 3, pin: true, ink: true },        // T34: the generations stage (pinned)
  { id: 's09-reviews', key: 's09', len: 4, pin: false, ink: true },
  { id: 's10-arena', key: 's10', len: 3, pin: true, ink: true },
  { id: 's11-claims', key: 's11', len: 7, pin: true },
  { id: 's12-sizes', key: 's12', len: 4.2, pin: true },
  { id: 's13-paper', key: 's13', len: 2, pin: false },
  { id: 's13b-session', key: 's13b', len: 0.9, pin: false },   // T37: the cleanup (brief Part 11)
  { id: 's14-release', key: 's14', len: 3, pin: true },   // T38: 2.5 + 0.5 so the scroll-scrubbed release (1.8 → 2.5) ends above the footer (10.1 #75)
  { id: 's15-footer', key: 's15', len: 0.5, pin: false },
];

// Nav groups (brief 3.0): SHEET covers s01–s04, SPECS s05–s11, SIZES s12, PAPER s13–s15.
export const NAV_GROUP = { s01: 0, s02: 0, s03: 0, s04: 0, s05: 1, s06: 1, s06b: 1, s07: 1, s08: 1, s09: 1, s10: 1, s11: 1, s12: 2, s13: 3, s13b: 3, s14: 3, s15: 3 };

// Query flags (for testing): ?nogl forces the static page, ?paper=placeholder uses the stand-in sheet instead of the
// visual-designer's module, ?debug exposes window.__aviva and logs timings, ?nointro shortens the loader.
const q = new URLSearchParams(location.search);
export const FLAGS = {
  nogl: q.has('nogl'),
  paper: q.get('paper') || 'real',
  debug: q.has('debug'),
  nointro: q.has('nointro') || q.has('perf'),
  perf: q.has('perf'),                // the speed test: scrolls by itself, then shows a table (perf.js)
  reduce: q.has('reduce'),            // force the reduced-motion version (testing; the media query does it for real)
};

// Files that other agents have not delivered yet. Flip a switch to true when the file lands, so the site never
// requests a missing file (a 404 is a console error in tools/shoot.mjs). Everything degrades gracefully meanwhile.
export const FEATURES = {
  paperPaint: true,        // docs/js/paper/paint.js (the GPU pencil). Off: the canvas pencil, shown as an overlay.
  paperCrumple: true,      // docs/assets/paper/crumple.bin.gz (the baked crumple, decision #32). Off: a fold-based stand-in.
  fallbackStills: false,   // docs/assets/fallback/f1–f6.webp (brief 5.10). Until then: CSS-drawn sheet slots.
  claimRenders: 9,         // how many of docs/assets/claims/c1–c9.webp have landed (T20–T22): set 9 when c7–c9 do. The rest stay blank, undeveloped prints.
  floorPrint: false,       // the old hero's floor wordmark decal: removed with the folded-letter hero (brief 10.3)
  printer: true,           // T27 s06: the dot-matrix printer printing the changelog (checked by work/scripts/web/s06-printer.mjs). Off: the DOM list.
  torch: true,             // T28 s06: the cursor lamp behind the sheet (same check). Off: the old watermark cue.
  cleanup: true,           // T37 s13b: the 3D bin and debris (paper/cleanup.js). Off: the copy alone, with the final count.
  relief: true,            // T30 s06b: the crease relief on the hero sheet (paper/relief.js), its fold preview. Off: the
                           // notation draws over a flat sheet.
  confetti: true,          // T32 s05: the refusal's confetti puff (confetti.js), the ISO 216 wall with its active size
                           // (T31's SVG: a 3D plane behind the pieces + the DOM highlight), the perforation stretch.
                           // Off: s05 as before.
  printout: true,          // T36 s13: the paper's eight pages on the floor (corner curl under the cursor) and the .obj viewer
                           // (paper/printout.js). Off: the DOM article alone (the band and the viewer slot are not shown).
};

export const REAM_SIZE = 500;

/** for import(...).catch(): a module did not load. Reload the page once (index.html, avivaReload), else let the caller fall back */
export const loadFailed = (e) => { if (window.avivaReload && window.avivaReload()) return new Promise(() => {}); throw e; };
