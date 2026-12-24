// printer.js: the s06 machine room's dot-matrix printer (brief 5.12, 11.1 row s06, T27, decision #48): a 1980s printer in
// beige plastic (vented cover, a print head that travels on its rails, tractors, a knurled knob, a control panel), and the
// fanfold strip (tractor holes along both edges, a perforation every 297 mm) feeding out of the top slot, over backwards
// and down into a zig-zag pile behind it. The print is true 1-bit dot-matrix: each line is rasterised to pins and
// stamped as round dots; images (the margin doodles) get an ordered Bayer dither at the same pin pitch.
//
//   const printer = system.createPrinter();       // { object, feed(p), setContent({ entries, spacing }), setLift(k), head, dispose() }
//   scene.add(printer.object);                    // origin: the floor under the printer's centre; +z = its front
//   printer.setContent({ entries: [{ text: 'v0.1  179-141 BCE', title: 'Initial release.', image: svgImg }, ...], spacing: 0.07 });
//                                                 // title: optional, larger, under the text; it is the line at the head
//   printer.feed(p);                              // 0..1: how much of the content has come out (the last line at the head at 1)
//   printer.head                                  // { position (printer space) } of the print line, for the DOM "NOW PRINTING" label
//
// Cost: the case 6 draws, the print head 3, the strip 1, the pile 1 (instanced). The strip texture is a ~1 m window of paper at
// 3.4 px/mm (802 x 4096), redrawn only when the feed moves 0.2 m past its last draw; between redraws the texture slides.
// The paper (strip and pile) carries a shadowless lift, emissive = its own texture x LIFT (the sheet's macro-fill idea): in
// s06's soft, cool key the strip faces the camera at a grazing angle to the light and read mid-grey (#a8a7a3) beside the
// lit sheet; lifted it reads as the same white paper, and the ink (1/24 of the paper's albedo) stays dark. setLift(k) tunes it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const W = 0.236, P = 0.297, MARGIN = 0.013, HOLE_PITCH = 0.0127;   // continuous A4: 210 mm + two 13 mm tractor strips
const PXMM = 3.4, CW = Math.round(W * 1000 * PXMM), WIN = 4096, WIN_M = WIN / (PXMM * 1000), STEP = 0.2;
const PITCH = 0.62;                                                 // pin pitch (mm) for the printed glyphs
const LIFT = 0.28;                                                  // the paper's shadowless lift (emissive x its texture)
const PILE_Y = -0.36;                                               // the pile's floor: 36 cm under the printer's base (T27b)

function roundedBox(w, h, d, r) {
  const s = new THREE.Shape(), x0 = -w / 2, y0 = -h / 2, c = r;
  s.moveTo(x0 + c, y0); s.lineTo(-x0 - c, y0); s.quadraticCurveTo(-x0, y0, -x0, y0 + c); s.lineTo(-x0, -y0 - c); s.quadraticCurveTo(-x0, -y0, -x0 - c, -y0);
  s.lineTo(x0 + c, -y0); s.quadraticCurveTo(x0, -y0, x0, -y0 - c); s.lineTo(x0, y0 + c); s.quadraticCurveTo(x0, y0, x0 + c, y0);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r * 0.6, bevelEnabled: true, bevelThickness: r * 0.6, bevelSize: r * 0.5, bevelSegments: 3, curveSegments: 4 });
  return g.translate(0, 0, -(d - 2 * r * 0.6) / 2);
}
const clean = (g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; };

export class Printer {
  constructor(sys, { entries = null, spacing = 0.07 } = {}) {
    this.sys = sys; this.object = new THREE.Group(); this.object.name = 'paper.printer';
    // ---- the case: 420 x 100 x 300 mm of 1980s beige, on a dark skirt; a front cover, an open well with the print head on
    // its rail, the paper slot at z = -0.035 and the rear paper shelf. A little emissive lift: s06's soft key grazes it
    const abs = (color, k = 0.3) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.58, clearcoat: 0.15, clearcoatRoughness: 0.6, emissive: color, emissiveIntensity: k });
    const std = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), rail = (rad, len, x, y, z) => new THREE.CylinderGeometry(rad, rad, len, 24).rotateZ(Math.PI / 2).translate(x, y, z);
    const row = (n, f) => Array.from({ length: n }, (_, k) => f(k)), merge = (list, mat) => new THREE.Mesh(mergeGeometries(list.map(clean)), mat);
    const beige = merge([roundedBox(0.42, 0.092, 0.3, 0.012).translate(0, 0.056, 0), box(0.026, 0.003, 0.05, -0.132, 0.1325, -0.035), box(0.026, 0.003, 0.05, 0.132, 0.1325, -0.035),
      ...row(3, (k) => box(0.015, 0.007, 0.004, 0.132 + k * 0.021, 0.041, 0.1545))], abs('#d8d1c1'));
    const cover = merge([roundedBox(0.4, 0.026, 0.1, 0.007).translate(0, 0.113, 0.088), roundedBox(0.4, 0.012, 0.09, 0.005).translate(0, 0.104, -0.1)], abs('#cbc3b2'));
    const dark = merge([box(0.424, 0.014, 0.302, 0, 0.007, 0), box(0.398, 0.004, 0.066, 0, 0.1035, 0.002),                          // the skirt, the well's floor
      box(0.03, 0.026, 0.07, -0.132, 0.118, -0.035), box(0.03, 0.026, 0.07, 0.132, 0.118, -0.035),                                  // the tractors
      rail(0.022, 0.02, 0.223, 0.07, -0.03), ...row(20, (k) => { const a = k / 20 * Math.PI * 2; return new THREE.BoxGeometry(0.019, 0.003, 0.004).rotateX(-a).translate(0.223, 0.07 + Math.sin(a) * 0.022, -0.03 + Math.cos(a) * 0.022); }),   // the knurled platen knob
      ...row(16, (k) => box(0.0032, 0.0012, 0.05, 0.075 + k * 0.007, 0.1296, 0.09)), ...row(12, (k) => box(0.0032, 0.03, 0.002, -0.185 + k * 0.007, 0.045, 0.1522)),   // the vents: cover, front
      box(0.118, 0.034, 0.003, 0.142, 0.047, 0.152), box(0.4, 0.0012, 0.002, 0, 0.074, 0.1522)], std('#3b3934', 0.6));                // the control panel, the case's seam
    const steel = merge([rail(0.0028, 0.396, 0, 0.1115, 0.012), rail(0.0028, 0.396, 0, 0.1115, -0.008)], std('#d5d8dc', 0.25, 0.85));
    // the print head on its rails: a finned block and the ribbon cartridge; feed() sends it left and right
    this.carriage = new THREE.Group();
    this.carriage.add(merge([box(0.046, 0.016, 0.034, 0, 0.114, 0.002), box(0.012, 0.012, 0.012, 0, 0.118, -0.02)], dark.material),
      merge([...row(7, (k) => box(0.0016, 0.012, 0.022, -0.0125 + k * 0.0042, 0.1275, 0.0)), box(0.03, 0.002, 0.024, 0, 0.1225, 0)], steel.material),
      merge([roundedBox(0.026, 0.012, 0.03, 0.003).translate(-0.031, 0.125, 0.004), roundedBox(0.026, 0.012, 0.03, 0.003).translate(0.031, 0.125, 0.004)], std('#2a2590', 0.4)));
    const led = new THREE.Mesh(mergeGeometries(row(3, (k) => new THREE.SphereGeometry(0.0024, 12, 8).translate(0.1395 + k * 0.021, 0.056, 0.1538)).slice(0, 2)), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.0, 0.45).multiplyScalar(1.6), toneMapped: false }));
    const plateTex = this._plateTexture(), plate = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.0169).translate(-0.045, 0.047, 0.1532), new THREE.MeshStandardMaterial({ map: plateTex, emissive: 0xffffff, emissiveMap: plateTex, emissiveIntensity: 0.3, roughness: 0.6 }));
    this.object.add(beige, cover, dark, steel, this.carriage, led, plate);
    this.object.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });     // it casts none: s06's key would lay the printer's shadow across the sheet floating beside it
    // ---- the strip's path (printer space, x = 0): up out of the slot leaning back 8 deg, over a 70 mm arc, down behind
    const head = new THREE.Vector3(0, 0.095, -0.035), lean = THREE.MathUtils.degToRad(8), L1 = 0.3, R = 0.07, pileZ = -0.035 - L1 * Math.sin(lean) - R * (1 + Math.cos(lean)) - 0.0;
    this.head = { position: head.clone().setY(0.12) };
    const pathAt = (d) => {
      if (d <= L1) return new THREE.Vector3(0, head.y + d * Math.cos(lean), head.z - d * Math.sin(lean));
      const p1y = head.y + L1 * Math.cos(lean), p1z = head.z - L1 * Math.sin(lean), arc = R * (Math.PI - lean);
      if (d <= L1 + arc) { const ph = lean + (d - L1) / R; return new THREE.Vector3(0, p1y + R * (Math.sin(ph) - Math.sin(lean)), p1z + R * (Math.cos(ph) - Math.cos(lean))); }
      const p2y = p1y - R * Math.sin(lean), p2z = p1z + R * (-1 - Math.cos(lean));
      return new THREE.Vector3(0, p2y - (d - L1 - arc), p2z);
    };
    const pileTop = PILE_Y + 0.012, dLand = L1 + R * (Math.PI - lean) + (head.y + L1 * Math.cos(lean) - R * Math.sin(lean) - pileTop);
    this._dLand = dLand;
    // ---- the strip mesh: fixed rows along the path, their v = path distance; the feed slides the texture
    const rows = 340, pos = [], uv = [], idx = [], d0 = -0.03;
    for (let i = 0; i <= rows; i++) {
      const d = d0 + (dLand - d0) * (i / rows), p = d < 0 ? new THREE.Vector3(0, head.y + d, head.z) : pathAt(d);
      pos.push(-W / 2, p.y, p.z, W / 2, p.y, p.z); uv.push(0, d, 1, d);
      if (i < rows) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sg.setIndex(idx); sg.computeVertexNormals();
    this._canvas = document.createElement('canvas'); this._canvas.width = CW; this._canvas.height = WIN;
    this.texture = new THREE.CanvasTexture(this._canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 8;
    this.texture.matrixAutoUpdate = false;    // v (metres along the path) -> canvas rows, set in feed()
    const paperMat = new THREE.MeshStandardMaterial({ map: this.texture, emissive: 0xffffff, emissiveMap: this.texture, emissiveIntensity: LIFT, alphaTest: 0.5, roughness: 0.92, side: THREE.DoubleSide });
    this.strip = new THREE.Mesh(sg, paperMat); this.strip.receiveShadow = true; this.strip.name = 'printer.strip';
    // ---- the zig-zag pile behind and below: the printout falls behind the desk (PILE_Y), so the camera's view over the
    // printer's back never catches its far edge (T27b: a sliver showed above the case). Folded pages (instanced), each a
    // little askew; the count grows with the feed
    const pageTex = this._pageTexture();
    const page = new THREE.BoxGeometry(W, 0.0011, P), pileMat = new THREE.MeshStandardMaterial({ map: pageTex, emissive: 0xffffff, emissiveMap: pageTex, emissiveIntensity: LIFT, roughness: 0.92 });
    this.pile = new THREE.InstancedMesh(page, pileMat, 40); this.pile.count = 0; this.pile.receiveShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); let a = 5; const rnd = () => { a = (a * 16807) % 2147483647; return (a - 1) / 2147483646; };
    for (let i = 0; i < 40; i++) { e.set((rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.02); q.setFromEuler(e); m.compose(new THREE.Vector3((rnd() - 0.5) * 0.004, PILE_Y + 0.0008 + i * 0.0017, pileZ - P / 2 + 0.01 + (i % 2 ? 0.004 : -0.004)), q, new THREE.Vector3(1, 1, 1)); this.pile.setMatrixAt(i, m); }
    this.object.add(this.strip, this.pile);
    this._F = null; this._origin = null;
    this.setContent({ entries: entries || [], spacing });
    this.feed(0);
  }
  /** the content: one dot-matrix line per entry (optionally with a margin image), `spacing` m apart, from the strip's start */
  setContent({ entries = [], spacing = 0.07, lead = 0.06 } = {}) {
    this.entries = entries; this.spacing = spacing; this.lead = lead; this.length = lead + Math.max(0, entries.length - 1) * spacing + 0.03;
    this._origin = null; if (this._F !== null) this.feed(this._p ?? 0);
    return this;
  }
  /** 0..1: how much of the content has fed out (at 1 the last line sits at the print head) */
  feed(p = 0) {
    this._p = p; const F = p * this.length;   // F: paper (m) past the head, measured from the content's start
    this._F = F;
    if (this._origin === null || F - this._origin > STEP || F < this._origin) this._draw(F);
    // the strip row at path distance d shows paper u = F - d; the canvas runs from the oldest paper (top row, highest on
    // the strip) down: row y = (u - uMin) * px/m, so texture v (flipY: 1 at the top) = 1 - (F - d - uMin) * k
    const k = PXMM * 1000 / WIN, uMin = this._top - WIN_M;
    this.texture.matrix.set(1, 0, 0, 0, k, 1 - (F - uMin) * k, 0, 0, 1);
    // the pile: pages that have passed the landing point
    const passed = F + 0.6 - this._dLand;   // 0.6 m of blank leader is already threaded when the section starts
    this.carriage.position.x = 0.09 * (1 - 4 * Math.abs(((F / this.spacing * 2) % 1) - 0.5));   // two passes, there and back, per entry
    this.pile.count = Math.max(1, Math.min(40, Math.floor(passed / P) + 2));
    return this;
  }
  /** the paper's shadowless lift (emissive = its own texture x k; default LIFT): 0 = lit by the scene only */
  setLift(k = LIFT) { this.strip.material.emissiveIntensity = k; this.pile.material.emissiveIntensity = k; return this; }
  _draw(F) {
    // the canvas window: paper u in [top - WIN_M, top], the canvas top row = the larger u (nearer the head)
    this._origin = F; this._top = F + STEP + 0.04;   // the visible strip spans u in [F - 0.88, F + 0.03] until the next redraw
    const x = this._canvas.getContext('2d'), k = PXMM * 1000, top = this._top, bottom = top - WIN_M;
    const Y = (u) => (u - bottom) * k;   // older paper (smaller u) nearer the canvas top = higher on the strip: upright glyphs
    x.clearRect(0, 0, CW, WIN); x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, CW, WIN);   // the sheet's white (TOKENS.sheet #F3F4F1), a hair warmer
    // music-ruled listing paper: a pale band behind every entry
    x.fillStyle = '#dde7f1'; for (let i = Math.floor((bottom - this.lead) / this.spacing); i * this.spacing + this.lead < top + this.spacing; i++) x.fillRect(MARGIN * k, Y(this.lead + (i - 0.27) * this.spacing), (W - 2 * MARGIN) * k, this.spacing * 0.5 * k);
    // tractor holes (cut out), the margin perforations, a cross perforation every page
    x.globalCompositeOperation = 'destination-out';
    for (let u = Math.ceil(bottom / HOLE_PITCH) * HOLE_PITCH; u < top; u += HOLE_PITCH) for (const cx of [MARGIN / 2, W - MARGIN / 2]) { x.beginPath(); x.arc(cx * k, Y(u), 0.002 * k, 0, Math.PI * 2); x.fill(); }
    x.globalCompositeOperation = 'source-over';
    x.strokeStyle = 'rgba(120,118,112,0.55)'; x.lineWidth = 1; x.setLineDash([0.0012 * k, 0.0009 * k]);
    x.beginPath(); for (const cx of [MARGIN, W - MARGIN]) { x.moveTo(cx * k, 0); x.lineTo(cx * k, WIN); } x.stroke();
    x.beginPath(); for (let u = Math.ceil(bottom / P) * P; u < top; u += P) { x.moveTo(0, Y(u)); x.lineTo(CW, Y(u)); } x.stroke(); x.setLineDash([]);
    // the printed lines: u_i = lead + i * spacing (only those already past the head are inked: u <= F + a hair)
    this.entries.forEach((en, i) => {
      const u = this.lead + i * this.spacing; if (u < bottom - 0.03 || u > top + 0.03) return;
      this._pins(x, en.text || '', (MARGIN + 0.012) * k, Y(u) - (en.title ? 0.0105 * k : 0));
      if (en.title) this._pins(x, en.title, (MARGIN + 0.012) * k, Y(u), 13);
      if (en.image && en.image.width) this._dither(x, en.image, (W - MARGIN - 0.055) * k, Y(u) - 0.026 * k, 0.045 * k, 0.04 * k);
    });
    this.texture.needsUpdate = true;
  }
  _pins(x, text, px, py, size = 9) {
    // rasterise the line at 9 px (a 9-pin head; 13 for a title, printed in two passes), threshold it to 1 bit, and stamp each pin as a round dot, twice, half a pin
    // apart (the head's emphasized mode: a fresh ribbon, double strikes), so the strokes stay dark at the camera's distance
    const c = this._rc || (this._rc = document.createElement('canvas')); c.width = 640; const hh = c.height = Math.round(size * 1.34);
    const r = c.getContext('2d', { willReadFrequently: true }); r.clearRect(0, 0, 640, hh); r.fillStyle = '#000'; r.font = 'bold ' + size + 'px "DM Mono", ui-monospace, monospace'; r.textBaseline = 'top'; r.fillText(text, 0, 1);
    const d = r.getImageData(0, 0, 640, hh).data, s = PITCH / 1000 * PXMM * 1000;
    x.fillStyle = 'rgb(26,25,24)';
    for (let j = 0; j < hh; j++) for (let i = 0; i < 640; i++) if (d[(j * 640 + i) * 4 + 3] > 110) {
      const ink = 0.86 + 0.14 * Math.random(); x.globalAlpha = ink;
      x.beginPath(); x.arc(px + i * s, py - hh / 2 * s + j * s, s * 0.54, 0, Math.PI * 2); x.arc(px + (i + 0.45) * s, py - hh / 2 * s + j * s, s * 0.54, 0, Math.PI * 2); x.fill();
    }
    x.globalAlpha = 1;
  }
  _dither(x, img, px, py, w, h) {
    // an ordered (Bayer 4x4) 1-bit dither of the image at the pin pitch
    const s = PITCH / 1000 * PXMM * 1000, cols = Math.round(w / s), rowsN = Math.round(h / s);
    const c = document.createElement('canvas'); c.width = cols; c.height = rowsN; const r = c.getContext('2d', { willReadFrequently: true }); r.fillStyle = '#fff'; r.fillRect(0, 0, cols, rowsN); r.drawImage(img, 0, 0, cols, rowsN);
    const d = r.getImageData(0, 0, cols, rowsN).data, B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    x.fillStyle = 'rgba(34,33,31,0.85)';
    for (let j = 0; j < rowsN; j++) for (let i = 0; i < cols; i++) {
      const o = (j * cols + i) * 4, lum = (d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11) / 255;
      if (lum < (B[(j % 4) * 4 + (i % 4)] + 0.5) / 16) { x.beginPath(); x.arc(px + i * s, py + j * s, s * 0.5, 0, Math.PI * 2); x.fill(); }
    }
  }
  _plateTexture() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d');
    x.fillStyle = '#d8d1c1'; x.fillRect(0, 0, 512, 96); x.fillStyle = '#2f2d29'; x.textBaseline = 'middle';
    x.font = '400 62px "Hanken Grotesk", sans-serif'; x.fillText('AVIVA', 8, 50); x.font = '400 30px "DM Mono", monospace'; x.fillText('9-PIN / 80 COL', 226, 54);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  _pageTexture() {
    // the pile's pages: paper with the tractor holes and margin perforations (no print; you see their edges)
    const c = document.createElement('canvas'); c.width = 236; c.height = 297; const x = c.getContext('2d');
    x.fillStyle = '#f1f1ed'; x.fillRect(0, 0, 236, 297); x.fillStyle = '#9a978f';
    for (let y = 6; y < 297; y += 12.7) for (const cx of [6.5, 229.5]) { x.beginPath(); x.arc(cx, y, 2, 0, Math.PI * 2); x.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  dispose() { this.object.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); this.object.removeFromParent(); }
}
