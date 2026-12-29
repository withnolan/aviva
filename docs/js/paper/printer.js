// printer.js: s06's dot-matrix printer on its desk, late in the afternoon with the blinds down. A photograph in two layers (work/render/
// printer.py has the same numbers): what stands behind the paper, and what stands in front of it. Between them, live: the printout, up out of
// the slot, over an arc and down behind, and the print head on its rails; over them the words on the display. All of it lies in one plane, as
// the camera that took the picture saw it, so nothing shifts against the photograph in a window of another shape.
//
//   const printer = system.createPrinter(); scene.add(printer.object); await printer.load(renderer);
//   printer.object                                // its origin: the print line; turned like the camera, and place() says where it goes
//   printer.setContent({ entries: [{ text: 'v0.1  179-141 BCE', title: 'Initial release.' }, ...], spacing: 0.07 });   // title: larger, under the text; it is the line at the head
//   printer.feed(p);                              // 0..1: how much of the content has come out (the last line at the head at 1)
//   printer.say(line, note);                      // on the display
//   printer.set({ sun });                         // 1 the sun comes through the blinds, 0 it has gone
//
// The print is true 1-bit dot matrix: each line is rasterised to pins and stamped as round dots. The strip's texture is the whole print at
// 3.4 px/mm (802 x ~6700), drawn once by setContent(); feed() only slides it.
import * as THREE from 'three';
import { picture, shadowedMaterial } from '../photo.js';

const W = 0.236, P = 0.297, MARGIN = 0.013, HOLE_PITCH = 0.0127;   // continuous A4: 210 mm + two 13 mm tractor strips
const PXMM = 3.4, CW = Math.round(W * 1000 * PXMM), LEADER = 0.9;   // LEADER (m): the blank paper already over the arc when the print starts
const PITCH = 0.62;                                                 // pin pitch (mm) for the printed glyphs
const DEG = Math.PI / 180, T15 = Math.tan(15 * DEG);

// printer.py: where the print line goes (% of the window, metres from the eye), the picture's edges (tangents), the printer's turn, the display, the head's cut-out
const AT = { x: 30.5, y: 62, d: 0.97 }, ASPECT = 1536 / 730;
/** where the print line goes in a window of this shape: % of it, and metres from the eye. In a taller one the set stands farther away, its desk still on the lower edge */
export const place = (aspect) => { const s = Math.min(1, aspect / ASPECT); return [AT.x, 100 - (100 - AT.y) * s, AT.d / s]; };
const FRAME = [-0.66, 0.77, -T15, 0.05], HEAD = new THREE.Vector3(0, 0.12, -0.035), TILT = new THREE.Quaternion().setFromEuler(new THREE.Euler(10 * DEG, -8 * DEG, 0, 'XYZ')), SCREEN = { x: -0.047, y: 0.0462, w: 0.285, h: 0.053, z: 0.1531 };
const CARRIAGE = [-0.29645, -0.16610, -0.10292, -0.05287];
const EYE = [(AT.x - 50) / 50 * T15 * ASPECT * AT.d, (50 - AT.y) / 50 * T15 * AT.d], _p = new THREE.Vector3();
/** a point of the printer (metres; the origin on the desk under its middle), as that camera saw it, in the picture's plane */
const seen = (x, y, z) => { _p.set(x, y, z).sub(HEAD).applyQuaternion(TILT); const k = AT.d / (AT.d - _p.z); return [(_p.x + EYE[0]) * k - EYE[0], (_p.y + EYE[1]) * k - EYE[1], 0]; };
/** a rectangle of the picture (tangents: left, right, bottom, top) */
const part = ([l, r, b, t]) => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([[l, b], [r, b], [r, t], [l, t]].flatMap(([x, y]) => [x * AT.d - EYE[0], y * AT.d - EYE[1], 0]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g;
};
const LAYER = { depthTest: false, depthWrite: false, toneMapped: false };
const photo = (uniforms, glsl) => new THREE.ShaderMaterial({ ...LAYER, uniforms, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,      // the canvas itself stays opaque
  vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tSun, tShade, tHead; uniform float uSun; varying vec2 v; void main() { ${glsl} }` });

// the paper, lit like the wall behind it (wall.js, the office): SUN through the blinds, SHADE elsewhere; L: where the sun stands
const PAPER = /* glsl */`uniform sampler2D tPrint; uniform vec2 uFeed; uniform float uSun; varying vec2 vSt; varying vec3 vNo; const vec3 L = vec3(-0.555, 0.441, 0.706), SUN = vec3(1.04, 0.985, 0.945), SHADE = vec3(0.70, 0.735, 0.775);`;
const PAPER_BODY = /* glsl */`
  vec4 T = texture2D(tPrint, vec2(vSt.x, uFeed.x + vSt.y * uFeed.y)); if (T.a < 0.5) discard;
  vec3 n = normalize(vNo); float inner = step(n.z, 0.0); n *= 1.0 - 2.0 * inner;                             // inner: its far end, seen from inside the arc
  float s = min(max(dot(n, L), 0.0) / 0.761, 1.12) * getShadowMask() * uSun * (1.0 - 0.7 * inner);
  vec3 sh = SHADE * (0.95 + 0.10 * n.y - 0.16 * inner), c = sqrt(T.rgb * T.rgb * mix(sh * sh, SUN * SUN, s));
  c *= mix(0.62, 1.0, smoothstep(-0.02, 0.055, vSt.y));                                                    // down in the slot it is dark`;

export class Printer {
  constructor(sys, { entries = null, spacing = 0.07 } = {}) {
    this.object = new THREE.Group(); this.object.name = 'paper.printer';
    // ---- the photograph
    const U = this.U = { tSun: { value: null }, tShade: { value: null }, tHead: { value: null }, tPrint: { value: null }, uSun: { value: 1 }, uFeed: { value: new THREE.Vector2() }, uPV: { value: new THREE.Matrix4() } };
    const add = (g, mat, order) => { const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = order; this.object.add(m); return m; }, frame = part(FRAME);
    const both = 'vec4 a = texture2D(tSun, v), b = texture2D(tShade, v); a.rgb = sqrt(mix(b.rgb * b.rgb, a.rgb * a.rgb, uSun));';
    add(frame, photo(U, both + 'a.a *= mix(uSun, 1.0, smoothstep(0.62, 0.9, a.a)); gl_FragColor = a;'), -8);      // its shadow on the wall goes with the sun
    add(frame, photo(U, both + 'gl_FragColor = vec4(a.rgb, b.a);'), -5);
    this.carriage = add(part(CARRIAGE), photo(U, 'vec4 a = texture2D(tHead, v); gl_FragColor = vec4(a.rgb * mix(0.72, 1.0, uSun), a.a);'), -6);
    // ---- the strip's path (x = 0): up out of the slot leaning back 8 deg, over a 70 mm arc, down behind
    const y0 = 0.095, z0 = -0.035, lean = 8 * DEG, L1 = 0.272, R = 0.07, arc = R * (Math.PI - lean), top = L1 + R * (Math.PI / 2 - lean), y1 = y0 + L1 * Math.cos(lean), z1 = z0 - L1 * Math.sin(lean);
    const path = (d) => {                                          // y, z, and the paper's direction there
      if (d <= 0) return [y0 + d, z0, 0];
      if (d <= L1) return [y0 + d * Math.cos(lean), z0 - d * Math.sin(lean), lean];
      if (d <= L1 + arc) { const a = lean + (d - L1) / R; return [y1 + R * (Math.sin(a) - Math.sin(lean)), z1 + R * (Math.cos(a) - Math.cos(lean)), a]; }
      return [y1 - R * Math.sin(lean) - (d - L1 - arc), z1 - R * (1 + Math.cos(lean)), Math.PI];
    };
    const rows = 260, d0 = -0.03, d1 = L1 + arc + 0.42, pos = [], nor = [], uv = [], front = [], rear = [], n = new THREE.Vector3();
    for (let i = 0; i <= rows; i++) {
      const d = d0 + (d1 - d0) * i / rows, [y, z, a] = path(d); n.set(0, Math.sin(a), Math.cos(a)).applyQuaternion(TILT);
      pos.push(...seen(-W / 2, y, z), ...seen(W / 2, y, z)); nor.push(...n, ...n); uv.push(0, d, 1, d);
      if (i < rows) { const k = i * 2; (d < top ? front : rear).push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const mat = shadowedMaterial('printout', U, PAPER, PAPER_BODY, false, ['varying vec2 vSt; varying vec3 vNo;', 'vSt = uv; vNo = normalize(mat3(modelMatrix) * normal);']); Object.assign(mat, LAYER);
    for (const [ix, order] of [[rear, -9], [front, -7]]) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
      add(g, mat, order).receiveShadow = true;
    }
    this._canvas = document.createElement('canvas'); this._canvas.width = CW;
    this.texture = new THREE.CanvasTexture(this._canvas); this.texture.colorSpace = THREE.NoColorSpace; this.texture.anisotropy = 8; U.tPrint.value = this.texture;
    // ---- the display: pale letters that glow, over the photographed glass
    const c = this._screen = document.createElement('canvas'); c.width = 1140; c.height = 212;
    const t = this._words = new THREE.CanvasTexture(c), sg = new THREE.PlaneGeometry(SCREEN.w, SCREEN.h, 8, 1), sp = sg.attributes.position; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    for (let i = 0; i < sp.count; i++) sp.setXYZ(i, ...seen(SCREEN.x + sp.getX(i), SCREEN.y + sp.getY(i), SCREEN.z));
    add(sg, new THREE.MeshBasicMaterial({ ...LAYER, map: t, blending: THREE.AdditiveBlending }), -4);
    this.setContent({ entries: entries || [], spacing });
  }
  async load(renderer) {
    const T = await Promise.all(['printer', 'printer-shade', 'printer-head'].map(picture)); [this.U.tSun.value, this.U.tShade.value, this.U.tHead.value] = T;
    for (const t of [...T, this.texture, this._words]) { renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); }
  }
  set({ sun }) { this.U.uSun.value = sun; }
  /** the content: one dot-matrix line per entry, `spacing` m apart, from the strip's start */
  setContent({ entries = [], spacing = 0.07, lead = 0.06 } = {}) {
    this.entries = entries; this.spacing = spacing; this.lead = lead; this.length = lead + Math.max(0, entries.length - 1) * spacing + 0.03;
    this._draw(); this.feed(this._p ?? 0);
    return this;
  }
  /** 0..1: how much of the content has fed out (at 1 the last line sits at the print head) */
  feed(p = 0) {
    this._p = p; const F = p * this.length;   // F: paper (m) past the head, measured from the content's start
    // the strip row at path distance d shows paper u = F - d; the canvas runs from the oldest paper (top row, highest on
    // the strip) down: row y = (u - uMin) * px/m, so texture v (flipY: 1 at the top) = 1 - (F - d - uMin) * k
    const k = PXMM * 1000 / this._canvas.height; this.U.uFeed.value.set(1 - (F + LEADER) * k, k);
    const x = 0.09 * (1 - 4 * Math.abs(((F / this.spacing * 2) % 1) - 0.5)), a = seen(x, HEAD.y, HEAD.z);      // two passes, there and back, per entry
    this.carriage.position.set(a[0], a[1], 0);
    return this;
  }
  say(line, note) {
    const x = this._screen.getContext('2d'), w = this._screen.width - 72, wrap = () => note.split(' ').reduce((L, s) => { const l = L[L.length - 1] + (L[L.length - 1] && ' ') + s; if (x.measureText(l).width > w && L[L.length - 1]) L.push(s); else L[L.length - 1] = l; return L; }, ['']);
    let size = 38, L; do { x.font = `400 ${--size}px "DM Mono", monospace`; L = wrap(); } while (L.length > 3 && size > 20);
    x.fillStyle = '#000'; x.fillRect(0, 0, this._screen.width, this._screen.height); x.textBaseline = 'middle'; x.shadowColor = '#5b66ff'; x.shadowBlur = 9;
    const lh = size * 1.32, y = (this._screen.height - 40 - L.length * lh) / 2 + 13;
    x.fillStyle = '#e3e7ff'; L.forEach((l, i) => x.fillText(l, 36, y + 40 + (i + 0.5) * lh - 13)); x.font = '500 25px "DM Mono", monospace'; if ('letterSpacing' in x) x.letterSpacing = '2px'; x.fillStyle = '#9fabff'; x.fillText(line, 36, y);
    if ('letterSpacing' in x) x.letterSpacing = '0px'; this._words.needsUpdate = true;
  }
  _draw() {
    // the whole print at once, so scrolling only slides the texture: redrawing and uploading it on the way was a visible stutter
    const top = this.length + 0.04, bottom = -LEADER, k = PXMM * 1000, WIN = this._canvas.height = Math.ceil((top - bottom) * k), x = this._canvas.getContext('2d');
    this.texture.dispose();                                            // its size may have changed
    const Y = (u) => (u - bottom) * k;   // older paper (smaller u) nearer the canvas top = higher on the strip: upright glyphs
    x.clearRect(0, 0, CW, WIN); x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, CW, WIN);   // the sheet's white (TOKENS.sheet #F3F4F1), a hair warmer
    // music-ruled listing paper: a pale band behind every entry
    x.fillStyle = '#d6e3ef'; for (let i = Math.floor((bottom - this.lead) / this.spacing); i * this.spacing + this.lead < top + this.spacing; i++) x.fillRect(MARGIN * k, Y(this.lead + (i - 0.27) * this.spacing), (W - 2 * MARGIN) * k, this.spacing * 0.5 * k);
    // tractor holes (cut out), the margin perforations, a cross perforation every page
    x.globalCompositeOperation = 'destination-out';
    for (let u = Math.ceil(bottom / HOLE_PITCH) * HOLE_PITCH; u < top; u += HOLE_PITCH) for (const cx of [MARGIN / 2, W - MARGIN / 2]) { x.beginPath(); x.arc(cx * k, Y(u), 0.002 * k, 0, Math.PI * 2); x.fill(); }
    x.globalCompositeOperation = 'source-over';
    x.strokeStyle = 'rgba(120,118,112,0.55)'; x.lineWidth = 1; x.setLineDash([0.0012 * k, 0.0009 * k]);
    x.beginPath(); for (const cx of [MARGIN, W - MARGIN]) { x.moveTo(cx * k, 0); x.lineTo(cx * k, WIN); } x.stroke();
    x.beginPath(); for (let u = Math.ceil(bottom / P) * P; u < top; u += P) { x.moveTo(0, Y(u)); x.lineTo(CW, Y(u)); } x.stroke(); x.setLineDash([]);
    this.entries.forEach((en, i) => {
      const u = this.lead + i * this.spacing;
      this._pins(x, en.text || '', (MARGIN + 0.012) * k, Y(u) - (en.title ? 0.0112 * k : 0), 12);
      if (en.title) this._pins(x, en.title, (MARGIN + 0.012) * k, Y(u), 13);
    });
    this.texture.needsUpdate = true;
  }
  _pins(x, text, px, py, size) {
    // rasterise the line at 12 px (13 for a title: a 9-pin head prints either in two passes), threshold it to 1 bit, and stamp each pin as a round dot, twice, half a pin
    // apart (the head's emphasized mode: a fresh ribbon, double strikes), so the strokes stay dark at the camera's distance
    const c = this._rc || (this._rc = document.createElement('canvas')); c.width = 640; const hh = c.height = Math.round(size * 1.34);
    const r = c.getContext('2d', { willReadFrequently: true }); r.clearRect(0, 0, 640, hh); r.fillStyle = '#000'; r.font = 'bold ' + size + 'px "DM Mono", ui-monospace, monospace'; r.textBaseline = 'top'; r.fillText(text, 0, 1);
    const d = r.getImageData(0, 0, 640, hh).data, s = PITCH * PXMM;
    x.fillStyle = 'rgb(26,25,24)';
    for (let j = 0; j < hh; j++) for (let i = 0; i < 640; i++) if (d[(j * 640 + i) * 4 + 3] > 110) {
      const ink = 0.86 + 0.14 * Math.random(); x.globalAlpha = ink;
      x.beginPath(); x.arc(px + i * s, py - hh / 2 * s + j * s, s * 0.54, 0, Math.PI * 2); x.arc(px + (i + 0.45) * s, py - hh / 2 * s + j * s, s * 0.54, 0, Math.PI * 2); x.fill();
    }
    x.globalAlpha = 1;
  }
  dispose() { this.object.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); this.object.removeFromParent(); }
}
