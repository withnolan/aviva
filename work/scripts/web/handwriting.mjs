// The typed line on the sheet (decision #52): wraps, accents, unknown characters, an empty line, a full sheet; shots of s03 and s14.
//   node work/scripts/web/handwriting.mjs [outDir]
import assert from 'node:assert';
import { mkdirSync } from 'node:fs';
import { launch } from './launch.mjs';
const out = process.argv[2] || 'work/screenshots/build/handwriting'; mkdirSync(out, { recursive: true });
const b = await launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errors = [];
p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await p.goto('http://localhost:8080/?nointro&debug&tier=2'); await p.waitForFunction(() => window.__aviva && window.__aviva.ready, null, { timeout: 60000 });
const paths = await p.evaluate(async () => { const { PaintLayer: P } = await import('./js/paper/paint.js'), o = {};
  for (const t of ['Hi', '¿Qué mañana, Ñandú?', 'x'.repeat(80), '你好', 'ok 🙂 fine…']) { const q = await P.textPath(t); o[t] = q && { rows: q.rows, n: q.strokes.length, right: Math.max(...q.strokes.flat().map((s) => s[0])), bad: q.strokes.flat(2).some(Number.isNaN) }; } return o; });
console.log(paths);
assert(paths['Hi'].rows === 1 && paths['¿Qué mañana, Ñandú?'].n > 15 && paths['x'.repeat(80)].rows > 1 && paths['你好'] === null && paths['ok 🙂 fine…'].n > 5);
for (const q of Object.values(paths)) if (q) assert(!q.bad && q.right < 180, 'runs off the line');
const at = (k, v) => p.evaluate(([k, v]) => { const S = window.__aviva.scroll; S.scrollTo(S.yOf(S.byKey(k), v), { immediate: true }); }, [k, v]);
const type = async (id, t, wait) => { await p.fill(id, t); await p.press(id, 'Enter'); await p.waitForTimeout(wait); };
await at('s03', 2.5); await p.waitForTimeout(3500);
await type('#s03-kb-input', '', 500); assert(/No prompt yet/.test(await p.textContent('#s03-status')));
await type('#s03-kb-input', 'What is the meaning of life?', 7000); await type('#s03-kb-input', '¿Y mañana qué?', 9000); await p.screenshot({ path: out + '/s03.jpg', type: 'jpeg', quality: 90 });
await at('s14', 1.2); await p.waitForTimeout(5000); await type('#s14-kb-input', 'Bye!', 6000); await p.screenshot({ path: out + '/s14.jpg', type: 'jpeg', quality: 90 });
assert.deepEqual(errors, []); console.log('ok'); await b.close();
