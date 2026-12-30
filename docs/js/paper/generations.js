// generations.js: the s08 generations stage (brief 5.12, 11.1 row s08, T33): seven sheets on clear acrylic stands,
// 260 mm apart in a shallow curve, GEN 1 (virgin fibre: bright, crisp) to GEN 7 (recycled six times: greyer, a cloudier
// formation in the back-light, less translucent, wavier, softer edges), each over a soft pool of light; and brass scales
// (a photograph, work/render/balance.py) weighing a folded sheet (4.99 g) against a sealed glass jar labelled 4.64 g CO2e,
// the beam tipping a hair toward the sheet.
//
//   const gens = system.createGenerations();     // { object, gens, balance, update(dt), dispose() }
//   scene.add(gens.object);                       // origin: the floor at the row's centre; +z toward the camera
//   gens.gens[i] = { n, sheet, label, setLit(k) } // label: a Vector3 under the sheet (for the DOM "GEN n"); setLit: 0..1 pool
//   gens.show({ up, away }, dt);                  // up 0..7: one after another they stand up from the boards, lit; away 0..1: the two that do not come back leave upwards
//   gens.knock(i);                                // it falls over, and comes back
//   await gens.load(renderer);                    // the pictures of the scales
//   gens.balance.tilt(k); .pack(k)                // -1: the sheet's pan dips; +1: the jar's; 0: rest (a hair toward the sheet) | 0..1: the folded sheet comes down on to its pan
//   gens.balance.object, .pans.sheet, .pans.jar   // (move the balance with .object; pans for hit-testing hover)
//   gens.update(dt);                              // every frame: the beam's ease and the pans hanging from it
//
// Ageing per generation g = 0..6: gain 1.06 -> 0.74, formation mottle 0.12 -> 0.8, translucency 0.32 -> 0.1, cockle x1 -> x4,
// a softer, brighter cut edge. Cost: 7 light sheets (14 x 20 segments, the paper shader: 7 draws + shadows), stands 1,
// pools 7, scales 5. The rig's back-light needs a wide cone to reach the whole row evenly (angle ~1.2 rad).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { picture } from '../photo.js';

const clean = (g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; };

/** what each sheet was in its earlier life: recycling never quite gets the ink out */
const PAST = ['', 'MENU', 'EXAM', 'LOST CAT', 'TAX RETURN', 'LOVE LETTER', 'NEWS'];
function ghost(word, g) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 362; const x = c.getContext('2d'); x.translate(128, 181); x.rotate([0, 0.05, -0.04, 0.03, 0.02, -0.06, 0.04][g]); x.translate(-128, -181);
  x.fillStyle = x.strokeStyle = '#3a3c46'; x.textAlign = 'center'; x.font = `700 ${Math.min(58, 380 / word.length)}px "Hanken Grotesk", Arial, sans-serif`; x.fillText(word, 128, 84); x.lineWidth = 3;
  const boxed = word === 'LOST CAT', cols = word === 'NEWS' ? 3 : 1; if (boxed) x.strokeRect(62, 108, 132, 104); if (cols > 1) { x.fillRect(26, 98, 204, 4); x.fillRect(26, 40, 204, 2); }
  for (let y = boxed ? 236 : 122; y < 330; y += 15) for (let k = 0; k < cols; k++) { const w = (204 - 12 * (cols - 1)) / cols, s = 0.62 + 0.38 * Math.abs(Math.sin(y * 7.3 + k * 2.1 + g)); x.fillRect(26 + k * (w + 12), y, w * s, 5); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// balance.py: the eye that saw the scales (metres, from the foot of their column), the pivot, where the pans hang on the beam and where their dishes are, as it
// saw them in the plane of the column; and each part's rectangle of the picture (left, right, bottom, top; 0..1)
const SCALES = { eye: [-0.8642, 0.36, 2.3], pivot: 0.276, sheet: { end: [-0.1661, 0.2770], dish: [-0.1661, 0.1486] }, jar: { end: [0.1703, 0.2749], dish: [0.1703, 0.1433] },
  parts: { stand: [0.820, 0.940, 0.316, 0.468], beam: [0.796, 0.960, 0.416, 0.488], pan: [0.776, 0.840, 0.396, 0.472], jar: [0.916, 0.984, 0.396, 0.472] } };

/** brass scales: a photograph in four parts (work/render/balance.py); live are the beam's swing, the pans that hang from it, and the sheet that comes down on to one */
class Balance {
  constructor() {
    this.object = new THREE.Group(); this.object.name = 'generations.balance';
    const [ex, ey, ez] = SCALES.eye, none = new THREE.DataTexture(new Uint8Array(4), 1, 1); none.needsUpdate = true;
    this.parts = {}; const part = (name, order, [ox, oy]) => {                                 // about the point it turns on or hangs from
      const [l, r, b, t] = SCALES.parts[name].map((v, i) => (v - 0.5) * ez + (i < 2 ? ex - ox : ey - oy)), g = new THREE.PlaneGeometry(r - l, t - b).translate((l + r) / 2, (b + t) / 2, 0);
      const m = this.parts[name] = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: none, transparent: true, depthWrite: false, toneMapped: false })); m.renderOrder = order; return m;
    };
    const stand = part('stand', 5, [0, 0]); this.beam = new THREE.Group(); this.beam.position.y = SCALES.pivot; this.beam.add(part('beam', 6, [0, SCALES.pivot]));
    this.pans = { sheet: new THREE.Group(), jar: new THREE.Group() }; this.pans.sheet.add(part('pan', 7, SCALES.sheet.dish)); this.pans.jar.add(part('jar', 7, SCALES.jar.dish));
    // one A4 sheet folded into a small packet, on its pan; on the other: the sealed jar of its footprint
    const packet = this.packet = new THREE.Mesh(mergeGeometries([0, 1, 2, 3].map((i) => clean(new THREE.BoxGeometry(0.078, 0.0007, 0.0552).rotateZ(0.02 * i).rotateY(0.012 * i).translate(0.0006 * i, 0.0032 + 0.0021 * i, 0)))), new THREE.MeshStandardMaterial({ color: '#f3f1eb', roughness: 0.85, transparent: true }));
    packet.renderOrder = 8; this.pans.sheet.add(packet);
    this.object.add(stand, this.beam, this.pans.sheet, this.pans.jar);
    this.rest = 0.03; this.angle = this.rest; this.vel = 0; this.dip = 0;     // a hair toward the sheet (4.99 g > 4.64 g)
    this.pack(1); this._place();
  }
  async load(renderer) {
    const names = Object.keys(this.parts), T = await Promise.all(names.map((n) => picture('scales-' + n)));
    for (let i = 0; i < T.length; i++) { T[i].colorSpace = THREE.SRGBColorSpace; renderer.initTexture(T[i]); await new Promise((res) => requestAnimationFrame(res)); this.parts[names[i]].material.map = T[i]; }
  }
  /** the folded sheet on its way down to the empty pan (0) until it lies on it (1); until then the jar has its side down */
  pack(k) {
    this.k = k; const up = 1 - k, p = this.packet; p.visible = k > 0.001;
    p.position.set(0.030 * Math.sin(9 * k) * up, 0.0085 + 0.42 * up ** 1.3, 0.012 * Math.sin(7 * k) * up); p.rotation.set(0.5 * Math.sin(8 * k) * up, 0.18 + 2.4 * up, 0.6 * Math.cos(9 * k) * up); return this;
  }
  /** -1: the sheet's pan dips; +1: the jar's pan dips; 0: rest (a hair toward the sheet) */
  tilt(k = 0) { this.dip = THREE.MathUtils.clamp(k, -1, 1) * 0.055; return this; }
  /** still swinging? */
  get busy() { return Math.abs(this.vel) > 0.002 || Math.abs(this.want - this.angle) > 0.002; }
  get want() { return (this.k > 0.985 ? this.rest : -0.20) - this.dip; }
  _place() {
    const c = Math.cos(this.angle), s = Math.sin(this.angle); this.beam.rotation.z = this.angle;
    for (const k of ['sheet', 'jar']) { const { end: [x, y], dish } = SCALES[k], h = y - SCALES.pivot; this.pans[k].position.set(dish[0] + x * c - h * s - x, dish[1] + x * s + h * c - h, 0); }      // a pan goes where its end of the beam goes, and stays level
  }
  update(dt) { dt = Math.min(dt, 1 / 30); this.vel += ((this.want - this.angle) * 42 - 3.4 * this.vel) * dt; this.angle += this.vel * dt; this._place(); }
}

export class Generations {
  constructor(sys, { spacing = 0.26, curve = 0.12, balanceAt = [1.0, 0, 0.2] } = {}) {
    this.sys = sys; this.object = new THREE.Group(); this.object.name = 'paper.generations';
    this.gens = [];
    const stands = [], shades = [], radial = (...stops) => {
      const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      stops.forEach((s, i) => g.addColorStop([0, 0.4, 1][i], s)); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
    }, poolTex = radial('rgba(255,240,215,0.8)', 'rgba(255,232,200,0.35)', 'rgba(255,225,190,0)');
    for (let g = 0; g < 7; g++) {
      const x = (g - 3) * spacing, z = -curve * ((g - 3) / 3) ** 2, k = g / 6;
      const sheet = sys.createSheet({ name: 'gen' + (g + 1), seed: 300 + g, segments: [14, 20] });      // all but flat
      sheet.object.position.set(x, 0.1485 + 0.013, z); sheet.object.rotation.y = -x * 0.12;
      sheet.set({ gain: 1.06 - 0.32 * k, translucency: 0.32 - 0.22 * k, cockle: 0.00045 * (1 + 3 * k), shadowRecv: 0.6, bend: [1.8, 3, -2.4, 3.4, -3, 3.8, -3.4][g], overlay: g ? { texture: ghost(PAST[g], g), opacity: 0.05 + 0.026 * g } : null });
      sheet.uniforms.uFormP.value.z = 0.12 + 0.68 * k;                       // a cloudier formation: shorter, coarser fibres
      sheet.uniforms.uEdgeP.value.set(1.4 + 2.2 * k, 0.18 + 0.2 * k, 0.1 + 0.18 * k, 0.85);   // softer, fluffier cut edges
      this.object.add(sheet.object);
      stands.push(clean(new THREE.BoxGeometry(0.09, 0.013, 0.036).translate(x, 0.0065, z))); shades.push(new THREE.PlaneGeometry(0.34, 0.12).rotateX(-Math.PI / 2).translate(x, 0.0008, z + 0.004));
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.3 }));
      pool.position.set(x, 0.0012, z + 0.05); pool.renderOrder = 4; this.object.add(pool);
      this.gens.push({ n: g + 1, sheet, label: new THREE.Vector3(x, -0.01, z + 0.04), pool, on: 1, out: 0, z, lie: 0, vel: 0, setLit(v) { pool.material.opacity = (0.3 + 0.35 * THREE.MathUtils.clamp(v, 0, 1)) * this.on * (1 - this.out); } });
    }
    this.stands = new THREE.Mesh(mergeGeometries(stands), new THREE.MeshPhysicalMaterial({ color: '#dfe9ef', transparent: true, opacity: 0.4, roughness: 0.05, clearcoat: 1 }));
    this.stands.name = 'generations.stands'; this.object.add(this.stands);
    const shade = new THREE.Mesh(mergeGeometries(shades), new THREE.MeshBasicMaterial({ map: radial('rgba(6,4,18,0.9)', 'rgba(6,4,18,0.42)', 'rgba(6,4,18,0)'), transparent: true, depthWrite: false, toneMapped: false })); shade.renderOrder = 3; this.object.add(shade);      // each stands in its own shadow
    this.balance = new Balance(); this.balance.object.position.set(...balanceAt); this.object.add(this.balance.object);
  }
  knock(i) { const g = this.gens[i]; if (Math.abs(g.lie) < 0.3 && !g.out) g.vel = 21; }
  /** still on their way up or down? */
  get busy() { return this.gens.some((g) => Math.abs(g.vel) > 0.01); }
  show({ up = 7, away = 0 }, dt = 0) {
    this.gens.forEach((g, i) => {
      const on = i ? THREE.MathUtils.smoothstep(up - i, 0, 1) : 1; if (on !== g.on) { g.on = on; g.sheet.set({ gain: (1.06 - 0.32 * i / 6) * (0.22 + 0.80 * on) }); g.sheet.uniforms.uTint.value.setRGB(0.26 + 0.78 * on, 0.34 + 0.66 * on, 1.25 - 0.31 * on); }      // waiting in the blue of the stage, then in a warm lamp
      // on its back behind its stand until its turn comes; then a spring stands it up (dt 0: at once)
      const to = i && up - i < 0.3 ? 1.5 : 0;
      if (dt) for (let h = Math.min(dt, 0.1); h > 1e-6; h -= 1 / 120) { const s = Math.min(1 / 120, h); g.vel += ((to - g.lie) * 110 - 11 * g.vel) * s; g.lie += g.vel * s; if (g.lie > 1.5) { g.lie = 1.5; g.vel = 0; } } else { g.lie = to; g.vel = 0; }
      if (Math.abs(g.lie - to) < 1e-3 && Math.abs(g.vel) < 0.01) { g.lie = to; g.vel = 0; }
      g.sheet.object.rotation.x = -g.lie; g.sheet.object.position.z = g.z - 0.1485 * Math.sin(g.lie);
      g.out = i === 1 || i === 5 ? away : 0; g.sheet.object.position.y = 0.1485 * Math.cos(g.lie) + 0.013 + 1.3 * g.out * g.out; g.sheet.object.rotation.z = 0.10 * Math.sin(9 * g.out) * (i - 3.5) / 2;
    });
  }
  /** the photographed scales */
  load(renderer) { return this.balance.load(renderer); }
  update(dt = 1 / 60) { this.balance.update(dt); return this; }
  dispose() {
    for (const g of this.gens) { g.sheet.dispose(); g.pool.geometry.dispose(); g.pool.material.dispose(); }
    this.balance.object.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    this.stands.geometry.dispose(); this.stands.material.dispose(); this.object.removeFromParent();
  }
}
