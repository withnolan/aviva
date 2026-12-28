// pages.js: the loading screen (s00), drawn by a worker of its own, so it keeps turning however busy the page is. A ream of paper fills
// the window, in the light of a real one with leaves outside. How far the load has come is printed on the top sheet; when there is
// news, that sheet is turned over and the next one carries the new number. The last one uncovers the site.
//
// in   { canvas, w, h, dpr, lines, label, turn, force }   once; lines: what each sheet has to say, the last one for 100
//      { f } 0..1   { finish: true } everything is here   { hurry: true }   { flip: true } turn one now   { at: [x, y] } 0..1   { size: [w, h, dpr] }
// out  'on' the first picture is up   'no' no WebGL2 in here   'last' the last sheet starts to turn   'end' it has gone
//
// A turning sheet: u runs from its lifted corner (bottom right) into the page; at u = c it leaves the ream, bends round a cylinder (R) up to
// an angle, and goes on in a much wider bend (R2). Everything else (the light on it, its shadow) follows from that curve.
'use strict';
const VERT = `#version 300 es
in vec2 aP; uniform vec2 uHalf, uEye; uniform vec4 uCurl; uniform vec3 uTail; uniform float uAsp; out vec2 vP; out vec3 vW;
const float D = 1.9, N = 0.05, F = 4.0;                       // the eye's distance; the page is one high
void main() {
  vec2 p = aP * uHalf, d = uCurl.xy; float s = uCurl.z - dot(p - vec2(uHalf.x, -uHalf.y), d), R = uCurl.w, a = uTail.x, R2 = uTail.y; vec3 w = vec3(p, uTail.z);
  if (s > 0.0) {
    float s1 = min(s, R * a), t = s1 / R, b = a + max(0.0, s - R * a) / R2;
    vec2 q = R * vec2(sin(t), 1.0 - cos(t)); if (s > R * a) q += R2 * vec2(sin(b) - sin(a), cos(a) - cos(b));
    w.xy += d * (s - q.x); w.z += q.y;
  }
  vP = p; vW = w; w.xy += uEye * w.z; float h = D - w.z;
  gl_Position = vec4(w.x * 2.0 / uAsp * D, w.y * 2.0 * D, (h * (F + N) - 2.0 * F * N) / (F - N), h);
}`;
const FRAG = `#version 300 es
precision highp float; precision highp int;
in vec2 vP; in vec3 vW; out vec4 o;
uniform vec2 uHalf, uPx; uniform vec4 uCurl, uAbove, uGlyph[3]; uniform vec3 uTail; uniform vec2 uShade; uniform float uTime, uOn, uInk, uBare, uStrip, uDigits; uniform sampler2D tDigits, tSmall, tLeaves;
const vec3 L = vec3(-0.548, 0.518, 0.657), SUN = vec3(1.10, 0.83, 0.40), SKY = vec3(0.318, 0.366, 0.482), INK = vec3(0.0145, 0.0115, 0.088);
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.0), f.x), f.y); }
float band(float x, float a, float b, float s) { return smoothstep(a - s, a + s, x) * (1.0 - smoothstep(b - s, b + s, x)); }
/** the window's light where its rays would meet the table: three panes across, two up, and the leaves in front of them */
float window(vec2 q) {
  vec2 r = vec2(q.x * 0.955 + q.y * 0.42, q.y * 0.97 - q.x * 0.17); r.x += 0.10 * r.y;
  float w = band(r.x, -1.02, -0.43, 0.035) + band(r.x, -0.385, 0.20, 0.03) + band(r.x, 0.245, 0.86, 0.035); w *= band(r.y, -0.60, 0.13, 0.03) + band(r.y, 0.165, 0.62, 0.035);
  vec2 g = r * 0.60 + vec2(0.55, 0.60) + 0.007 * vec2(sin(uTime * 0.8 + q.y * 3.0), sin(uTime * 0.63 + q.x * 2.0)) + 0.012 * vec2(sin(uTime * 0.31), 0.0);
  float l = textureLod(tLeaves, vec2(g.x, 1.0 - g.y), 2.0).r * textureLod(tLeaves, vec2(1.12 - g.x * 0.8, 1.05 - g.y * 0.8) + 0.004 * sin(uTime * 0.9 + 2.0), 3.0).r;
  return w * mix(1.0, l, 0.86);
}
/** the print: the number, and the small type in two strips at the head and the foot */
float ink(vec2 p, float lod) {
  float k = 0.0;
  for (int i = 0; i < 3; i++) { vec4 g = uGlyph[i]; vec2 c = vec2((p.x - g.x) / g.y, (p.y + 0.5 * uDigits) / uDigits); if (g.y > 0.0 && c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0) k = max(k, textureLod(tDigits, vec2(g.z + c.x * g.w, 1.0 - c.y), lod).r); }
  float e = 0.5 - abs(p.y); if (e < uStrip && abs(p.x) < 0.5 * uHalf.x / uHalf.y) k = max(k, textureLod(tSmall, vec2(p.x * uHalf.y / uHalf.x + 0.5, p.y > 0.0 ? 0.5 * e / uStrip : 1.0 - 0.5 * e / uStrip), lod * 0.5).r);
  return k;
}
void main() {
  // the shadow of the sheet above, which is being turned (uAbove: its direction and c; uShade: how far it reaches, how soft)
  float e = uAbove.z - dot(vP - vec2(uHalf.x, -uHalf.y), uAbove.xy), dark = 0.0, near = 0.0;
  if (uAbove.z > 0.0 && e > 0.0) { dark = 1.0 - smoothstep(uShade.x - uShade.y, uShade.x + uShade.y, e); near = exp(-e / 0.05) * smoothstep(0.0, 0.12, uAbove.z); }
  if (uBare > 0.5) { o = vec4(0.0, 0.0, 0.0, clamp(dark * 0.62 + near * 0.3, 0.0, 0.85)); return; }                       // the last one is off the ream: only the shadow, on the site
  vec2 d = uCurl.xy; float s = uCurl.z - dot(vP - vec2(uHalf.x, -uHalf.y), d), R = uCurl.w, a = s <= 0.0 ? 0.0 : s < R * uTail.x ? s / R : uTail.x + (s - R * uTail.x) / uTail.y;
  vec3 n = vec3(d * sin(a), cos(a)), V = normalize(vec3(0.0, 0.0, 1.9) - vW); bool front = dot(n, V) > 0.0; vec3 m = front ? n : -n;
  float px = length(uPx), k = uInk * ink(vP, log2(max(1.0, length(fwidth(vP)) / px))), sun = window(vW.xy - L.xy / L.z * vW.z) * (1.0 - dark) * uOn;
  float fine = noise(vP * 640.0) - 0.5, soft = noise(vP * 74.0) + noise(vP * 171.0) - 1.0; vec3 paper = vec3(1.0 + 0.045 * fine + 0.028 * soft);
  float nl = dot(m, L) + 0.05 * fine; vec3 sky = SKY * (0.80 + 0.20 * m.z) * (1.0 - 0.55 * near) * (1.0 - 0.10 * dark), light;
  if (front) {
    // pressed in: its edges catch the light and lose it
    vec2 h = uPx * 2.2; vec2 g = uInk * vec2(ink(vP + vec2(h.x, 0.0), 1.6) - ink(vP - vec2(h.x, 0.0), 1.6), ink(vP + vec2(0.0, h.y), 1.6) - ink(vP - vec2(0.0, h.y), 1.6));
    nl += 0.42 * dot(g, L.xy); light = sky + SUN * sun * max(nl, 0.0);
    float low = noise(vP * 330.0) + 0.5 * noise(vP * 690.0);                      // ink takes a little unevenly, and misses the odd low spot in the paper
    k *= smoothstep(0.03, 0.19, low) * (0.94 + 0.04 * low);
    paper = mix(paper, INK, 0.97 * k);
    light += sun * 0.10 * pow(max(dot(normalize(L + V), m), 0.0), 40.0) * (0.35 + k);
  } else {
    // its back: the light that falls on the printed side comes through, but not through the ink
    light = sky * 0.94 + SUN * sun * (max(nl, 0.0) + 0.40 * max(-nl, 0.0) * vec3(1.0, 0.86, 0.66) * (1.0 - 0.72 * k)); paper *= 1.0 - 0.07 * k;
  }
  vec3 c = paper * light * (1.0 - 0.10 * dot(vP, vP)); c = mix(c, 1.0 - 0.3 * exp((0.7 - c) / 0.3), step(0.7, c));                          // a soft shoulder
  c = mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)) + (h1(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;

let gl, cv, W = 1, H = 1, dpr = 1, asp = 1, P, U = {}, count = 0, lines = [''], label = '', turnOver = '', font = 'sans-serif';
let f = 0, finish = false, hurry = 1, flip = false, last = 0, at = [0.5, 0.5], eye = [0, 0], T0 = 0, prev = 0, lit = 0, inked = 0, leaves = false, over = false;
let sheets = [], digits = null, digitTex = null, leafTex = null, adv = [], cell = 0;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, lerp = (a, b, t) => a + (b - a) * t;

function program() {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }
  gl.bindAttribLocation(p, 0, 'aP'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const k = gl.getActiveUniform(p, i).name; U[k.replace('[0]', '')] = gl.getUniformLocation(p, k); }
  return p;
}
/** a page's grid: fine enough for the tightest bend */
function grid(nx = 120, ny = 60) {
  const v = [], i = []; for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) v.push(2 * x / nx - 1, 2 * y / ny - 1);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x, b = a + 1, c = a + nx + 1; i.push(a, b, c, b, c + 1, c); }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(i), gl.STATIC_DRAW); return i.length;
}
function texture(src, unit, old, wrap = gl.CLAMP_TO_EDGE) {
  const t = old || gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return t;
}
/** the ten figures, large, side by side: a page's number is put together from them */
const TALL = 0.60, PAD = 0.12;                                              // the figures' height on the page; the margin round each in the atlas
function figures() {
  const h = Math.min(760, Math.round(H * TALL)), size = h / 0.72, c = new OffscreenCanvas(8, 8), x = c.getContext('2d', { willReadFrequently: true }), pad = Math.round(h * PAD);
  x.font = `300 ${size}px ${font}`; adv = Array.from({ length: 10 }, (_, i) => x.measureText(String(i)).width / h);
  cell = Math.max(...adv) + 2 * PAD; const cw = Math.ceil(cell * h); c.width = cw * 10; c.height = h + 2 * pad;
  x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff'; x.font = `300 ${size}px ${font}`; x.textBaseline = 'alphabetic';
  for (let i = 0; i < 10; i++) x.fillText(String(i), i * cw + pad, pad + h);
  digitTex = texture(c, 0, digitTex); digits = c;
}
const STRIP = 0.15;                                                          // how far the small type's strips reach in from the head and the foot
let small = null;
function print(s) {
  const u = H * STRIP, k = H / 730, x = (small || (small = new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true }))), c = x.canvas;
  if (c.width !== W || c.height !== Math.round(2 * u)) { c.width = W; c.height = Math.round(2 * u); }
  x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
  const say = (t, px, weight, right, y, track = 0) => { x.font = `${weight} ${px * k}px ${font}`; if ('letterSpacing' in x) x.letterSpacing = track * px * k + 'px'; x.textAlign = right ? 'right' : 'left'; x.fillText(t, right ? W - 40 * k : 40 * k, y); };
  say('AVIVA', 24, 400, false, 52 * k); say(`${label}   ${(s.n * 0.2495).toFixed(2)} g`, 16, 500, true, 50 * k, 0.09);
  say(s.line, 36, 300, false, 2 * u - 40 * k, -0.01); say(turnOver, 16, 500, true, 2 * u - 42 * k, 0.09);
  s.tex = texture(c, 1, s.tex);
  // the number, centred
  const t = String(s.n), w = [...t].reduce((a, d) => a + adv[+d], 0); let l = -w / 2;
  s.glyphs = [0, 1, 2].flatMap((i) => { if (i >= t.length) return [0, 0, 0, 0]; const d = +t[i], g = [(l - PAD) * TALL, cell * TALL, d / 10, 0.1]; l += adv[d]; return g; });
}
const angle = [0.42, 0.52, 0.36, 0.60, 0.47, 0.55, 0.39];
function sheet(n) { const i = count++, a = angle[i % 7], s = { n, line: n >= 100 ? lines[lines.length - 1] : lines[Math.min(i, lines.length - 2)], d: [-Math.cos(a), Math.sin(a)], i, born: prev, t0: 0, T: 1.25, tex: null, glyphs: null }; print(s); return s; }

/** where a sheet is in its turn: the curl's c, R, angle and how far its shadow reaches */
function pose(s, now, first) {
  const reach = asp * 1.015 * -s.d[0] + 1.015 * s.d[1], rest = first ? 0.10 * smooth((now - s.born - 0.35) / 0.7) * (1 + 0.16 * Math.sin(now * 1.7) + 1.4 * clamp(1 - Math.hypot((1 - at[0]) * asp, 1 - at[1]) / 0.7)) : 0;
  if (!s.t0) { s.c = rest; s.R = 0.34; s.a = 0.55; s.lift = rest; }
  else { const t = (now - s.t0) / s.T, e = t * t * (1.7 - 0.7 * t); s.c = s.lift + (reach + 0.55) * e; s.R = lerp(0.34, 0.17, smooth(t * 2)); s.a = lerp(0.55, 2.5, smooth(t * 1.7)); s.gone = t >= 1; }
  // the light's own way past the curve: the farthest it is kept from the sheet below
  const k = (-0.548 * s.d[0] + 0.518 * s.d[1]) / 0.657; let far = 0, high = 0;
  for (let i = 1; i <= 40; i++) { const q = s.c * i / 40, s1 = s.R * s.a, b = q <= s1 ? q / s.R : s.a; let X = s.R * Math.sin(b), Z = s.R * (1 - Math.cos(b)); if (q > s1) { const g = s.a + (q - s1) / 2.4; X += 2.4 * (Math.sin(g) - Math.sin(s.a)); Z += 2.4 * (Math.cos(s.a) - Math.cos(g)); } if (X + k * Z > far) { far = X + k * Z; high = Z; } }
  s.far = far; s.soft = 0.012 + 0.16 * high;
}
function schedule(now) {
  const top = sheets[sheets.length - 1]; if (top.t0 || top.bare || !inked) return;
  const wait = now - Math.max(last, T0 + 0.15), quick = finish ? 1 / hurry : 1;
  if (top.n >= 100) { if (finish && wait > 0.62 * quick) { turn(top, now, 1.3 * quick); sheets.push({ bare: true }); postMessage('last'); } return; }
  const want = finish ? 100 : Math.min(99, Math.floor(f * 100)), step = want - top.n;
  if (!(flip || (wait > (finish ? 0.36 : 0.62) * quick && step > 3) || wait > 1.5)) return;
  flip = false; turn(top, now, (finish ? 1.05 : 1.25) * quick);
  sheets.push(sheet(finish && step <= 45 ? 100 : Math.min(99, top.n + (step > 3 ? Math.min(step, finish ? 34 : 23) : 1))));      // no news: still one more sheet
}
function turn(s, now, T) { s.t0 = now; s.T = T; last = now; }

function frame() {
  if (over) return;
  const now = performance.now() / 1000, dt = Math.min(0.1, now - prev); prev = now;
  schedule(now); sheets.forEach((s, i) => { if (!s.bare) pose(s, now, i === sheets.length - 1 || s.t0 > 0); });
  while (sheets.length > 1 && sheets[0].gone) { const s = sheets.shift(); if (s.tex) gl.deleteTexture(s.tex); }
  lit = Math.min(1, lit + dt / 0.9); if (digits) inked = Math.min(1, inked + dt / 0.45); for (const i of [0, 1]) eye[i] += (((i ? 0.5 - at[1] : at[0] - 0.5)) * 0.16 - eye[i]) * (1 - Math.exp(-5 * dt));
  gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniform1f(U.uTime, now % 1000); gl.uniform1f(U.uOn, smooth(lit)); gl.uniform1f(U.uAsp, asp); gl.uniform2f(U.uHalf, asp / 2 * 1.015, 0.5 * 1.015); gl.uniform2f(U.uPx, 1 / H, 1 / H); gl.uniform2f(U.uEye, eye[0], eye[1]); gl.uniform1f(U.uInk, smooth(inked)); gl.uniform1f(U.uStrip, STRIP); gl.uniform1f(U.uDigits, TALL * (1 + 2 * PAD));
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, digitTex); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, leafTex);
  for (let i = 0; i < sheets.length; i++) {
    const s = sheets[i], a = sheets[i - 1]; gl.uniform4f(U.uAbove, a ? a.d[0] : 0, a ? a.d[1] : 0, a ? a.c : 0, 0); gl.uniform2f(U.uShade, a ? a.far : 0, a ? a.soft : 1); gl.uniform1f(U.uBare, s.bare ? 1 : 0);
    gl.uniform4f(U.uCurl, s.bare ? -1 : s.d[0], s.bare ? 0 : s.d[1], s.bare ? 0 : s.c, s.R || 1); gl.uniform3f(U.uTail, s.a || 1, 2.4, -0.002 * i);
    if (!s.bare) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.uniform4fv(U.uGlyph, s.glyphs); }
    gl.drawElements(gl.TRIANGLES, P.n, gl.UNSIGNED_SHORT, 0);
  }
  if (sheets.length === 1 && sheets[0].bare) { over = true; postMessage('end'); return; }
  if (!P.said) { P.said = true; postMessage('on'); }
  requestAnimationFrame(frame);
}

function resize(w, h, d) { dpr = Math.min(d, 1.5); W = Math.max(2, Math.round(w * dpr)); H = Math.max(2, Math.round(h * dpr)); asp = W / H; cv.width = W; cv.height = H; }
async function start(m) {
  cv = m.canvas; lines = m.lines; label = m.label; turnOver = m.turn;
  gl = cv.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' }); if (!gl) return postMessage('no');
  const dbg = gl.getExtension('WEBGL_debug_renderer_info'); if (!m.force && dbg && /swiftshader|llvmpipe|software/i.test(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))) return postMessage('no');      // no graphics card: the page needs the processor
  resize(m.w, m.h, m.dpr); const p = program(); gl.useProgram(p); P = { n: grid(), said: false };
  gl.uniform1i(U.tDigits, 0); gl.uniform1i(U.tSmall, 1); gl.uniform1i(U.tLeaves, 2); gl.enable(gl.DEPTH_TEST);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); const white = new Uint8Array([255]), one = (unit) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, white); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); return t; };
  digitTex = one(0); leafTex = one(2); T0 = prev = performance.now() / 1000; const s = { n: 0, d: [-Math.cos(0.42), Math.sin(0.42)], line: lines[0], i: 0, born: prev, t0: 0, T: 1, tex: one(1), glyphs: new Array(12).fill(0) }; count = 1; sheets = [s];
  requestAnimationFrame(frame);                      // the light comes on at once, the print with its typeface
  fetch(m.leaves).then((r) => r.blob()).then((b) => createImageBitmap(b)).then((b) => { leafTex = texture(b, 2, leafTex, gl.CLAMP_TO_EDGE); }).catch(() => {});
  const face = new FontFace('Pages', `url(${m.font})`, { weight: '100 900' }); await Promise.race([face.load().then((x) => { self.fonts.add(x); font = 'Pages, Arial, sans-serif'; }).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  T0 = last = performance.now() / 1000; s.born = T0; figures(); print(s);
}
onmessage = ({ data: m }) => {
  if (m.canvas) start(m).catch((e) => { console.warn('[aviva] pages:', e && e.message); postMessage('no'); });
  if (m.f !== undefined) f = Math.max(f, m.f);
  if (m.finish) finish = true;
  if (m.hurry) { hurry = 2.4; for (const s of sheets) if (s.t0 && !s.quick) { const n = performance.now() / 1000, t = (n - s.t0) / s.T; s.quick = true; s.T /= 2.4; s.t0 = n - t * s.T; } }
  if (m.flip) flip = true;
  if (m.at) at = m.at;
  if (m.size && gl) { resize(...m.size); figures(); for (const s of sheets) if (!s.bare) print(s); }
};
