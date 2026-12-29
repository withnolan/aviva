// sheet.js: one sheet of aviva A4 (or any A-size), driven by a small state object.
//
//   const sheet = system.createSheet({ segments: [128, 182] });
//   scene.add(sheet.object);                       // position / rotate / scale sheet.object freely (metres)
//   sheet.set({ bend: 2, flutter: 0.008, plane: 3.5, showThrough: 0.14, inkDot: 1 });   // only the keys you pass change
//   // each frame: system.update(scene, camera) calls sheet.update(camera)
//
// State keys (all optional; ranges and costs in README.md):
//   bend (1/m) | { k, axis, twist }   bendAxis (rad, default PI/2 = bend line vertical)   twist (rad/m)
//   flutter (m) flutterFreq (1/m) flutterTime (s; auto-advances when flutterAuto)       cockle (m)
//   folds [fold2D...]   plane 0..7 (flex: how far its wings bend up, 1)   halving 0..2   sixfold 0..6   dogEar 0..1 (+dogEarCorner)   peel 0..1
//   curl { corner:'tr'|..., or edge:'bottom'|..., t|at, r, angle, size, taper, toward }
//   rest 0..1 (1 free; 0 = taped at its corners to a mount on its +z side, s03: no rest shape, and a curl keeps the
//   taped corners down: it becomes a gentle lift, off the mount, of the untaped middle of its edge)
//   fan 0..1 | { period, gamma, open, pivot }        crumple 0..1 (baked; swaps in the crumple mesh)
//   thickness (m, 0.0001 real)   translucency 0..1   watermark 0..1   showThrough 0..1
//   inkDot 0..1 (+ inkDotAt [x,y] m, inkDotRadius m)
//   torch { at:[x,y] (m, rest), r (m, 0.07), k (0..1) } | null: the s06 cursor lamp behind the sheet. Inside r the sheet
//   reads back-lit (a warm glow with a hot spot, the formation's clouds, the crop-mark watermark at (0, -0.04) m);
//   outside it nothing changes. Colour: sheet.uniforms.uTorchC. Cost: 2 texture reads inside the circle, 4 over the watermark.
//   macro 0..1   paint true|false (+ paintFace 1|-1|0)   overlay { texture, opacity, face, ink (0..1: thin type denser at a distance) }
//   relief { k, draw, preview, angles, previewDeg } | null: the s06b crease relief (folds.creaseRelief; drive it with
//   paper.createCreaseRelief(sheet)): the dart's 7 creases as folds of a few degrees + their crease lines, and previews
//   creases [{ n:[nx,ny], d, strength (+ valley groove, - mountain ridge) }] (<= 8 with the relief's, remembered folds)   gain   shadowRecv (0..1, received key shadow)   contactK (0..1, its contact + mid shadow lobes)   visible
//   tear { p1: 0..1, p2: 0..1 | [top, bottom], gap (m), jag (m) }   -> pieces: sheet.piece('T'|'B'|'TL'|'TR'|'BL'|'BR')
import * as THREE from 'three';
import { createSheetGeometry, releaseSheetGeometry } from './geometry.js';
import { makeSheetUniforms, createPaperMaterial, createPaperDepthMaterial, createCasterMaterial, createPickMaterial, MAX_CREASES } from './material.js';
import { MAX_FOLDS } from './glsl.js';
import * as F from './folds.js';
import { FORMS } from './boat.js';
import { planeGeometry, foldPlane } from './plane.js';

const PLANE_SWAP = 0.2;      // the first corner has turned a few degrees: from here on the sheet is the plane's sixteen facets (plane.js)

const DEFAULT_STATE = () => ({
  bend: 0, bendAxis: Math.PI / 2, twist: 0, flutter: 0, flutterFreq: 9, flutterTime: 0, flutterAuto: false, cockle: 0.00045,
  rest: 1, restCorner: 0,
  folds: null, plane: 0, flex: 1, halving: 0, sixfold: 0, dogEar: 0, dogEarCorner: 'tr', peel: 0, curl: null, fan: 0, crumple: 0,
  boat: 0, thickness: 0.0001, translucency: 0.24, watermark: 0, showThrough: 0, inkDot: 0, inkDotAt: [0.072, -0.118], inkDotRadius: 0.0015,
  macro: 0, paint: false, paintFace: 1, overlay: null, creases: null, relief: null, gain: 1, shadowRecv: 1, contactK: 1, visible: true, tear: null,
  torch: null,
});

let SEED = 1;

export class Sheet {
  constructor(sys, { width = 0.21, height = 0.297, segments = null, name = 'sheet', castShadow = true, contact = true, seed = SEED++, shadowTaps = 16 } = {}) {
    this.shadowTaps = shadowTaps;                     // PCF taps of this sheet's material (16)
    this.sys = sys; this.name = name; this.size = { w: width, h: height };
    const seg = segments || sys.segmentsFor(width);
    this.segments = seg;
    this.geometry = createSheetGeometry(seg[0], seg[1], this.size);
    this.uniforms = makeSheetUniforms(sys.shared, this.size);
    this.uniforms.uDeformEps.value = 0.5 * width / seg[0];
    // every sheet gets its own patch of formation (no two sheets look identical)
    const rnd = mulberry(seed * 9301 + 49297);
    this.uniforms.uFormP.value.x = rnd(); this.uniforms.uFormP.value.y = rnd();
    this.uniforms.uCockle.value.z = rnd() * 50;
    this.restTwist = rnd() < 0.5 ? -1 : 1;
    this.object = new THREE.Group(); this.object.name = 'paper.' + name;
    this.castShadow = castShadow; this.contact = contact;
    this.state = DEFAULT_STATE();
    this.pieces = [];
    this._pieceMode = 0;     // 0 whole, 1 halves (T/B), 2 quarters
    this._torn = createSheetGeometry(Math.min(24, seg[0]), Math.min(34, seg[1]), this.size);      // torn pieces: each is the whole sheet, cut by its shader, and hardly bent
    this._makePieces(0);
    this._folds = [];
    this._dirtyFolds = true;
    this.pixelSize = 0.0005; this.halfThick = 0.00005;
    this.crumpleMesh = null; this._crumpleLoading = null; this.crumpleSeed = 5;
    this.paint = null;
  }

  /* ------------------------------------------------------------------ pieces (tearing) */
  _newPiece(key, uniforms, center) {
    const object = new THREE.Group(); object.name = `paper.${this.name}.${key}`;
    object.position.set(center[0], center[1], 0);
    const mesh = new THREE.Mesh(this._pieceMode ? this._torn : this.geometry, createPaperMaterial(uniforms, { variant: 'slab', shadowTaps: this.shadowTaps }));
    mesh.position.set(-center[0], -center[1], 0);
    mesh.frustumCulled = false; mesh.castShadow = this.castShadow; mesh.receiveShadow = true;
    mesh.customDepthMaterial = createPaperDepthMaterial(uniforms, 'slab');
    object.add(mesh);
    let caster = null;
    if (this.contact && this.sys.contact) {
      caster = new THREE.Mesh(mesh.geometry, createCasterMaterial(uniforms, this.sys.contact.uniforms, 'slab'));
      caster.frustumCulled = false; caster.layers.set(this.sys.contact.layer); mesh.add(caster);
    }
    return { key, object, mesh, caster, uniforms, center, pick: null };
  }
  _makePieces(mode) {
    for (const p of this.pieces) { this.object.remove(p.object); p.mesh.material.dispose(); p.mesh.customDepthMaterial.dispose(); if (p.caster) p.caster.material.dispose(); if (p.pick) p.pick.material.dispose(); }
    this.pieces = []; this._pieceMode = mode;
    const W = this.size.w, H = this.size.h;
    const own = () => ({ ...this.uniforms, uTear0: { value: new THREE.Vector4() }, uTear1: { value: new THREE.Vector4() }, uTearFx0: { value: new THREE.Vector4(1, 0, 0.0016, 55) }, uTearFx1: { value: new THREE.Vector4(1, 0, 0.0016, 55) } });
    if (mode === 0) this.pieces.push(this._newPiece('A', this.uniforms, [0, 0]));
    if (mode === 1) { this.pieces.push(this._newPiece('T', own(), [0, H / 4])); this.pieces.push(this._newPiece('B', own(), [0, -H / 4])); }
    if (mode === 2) for (const [k, c] of [['TL', [-W / 4, H / 4]], ['TR', [W / 4, H / 4]], ['BL', [-W / 4, -H / 4]], ['BR', [W / 4, -H / 4]]]) this.pieces.push(this._newPiece(k, own(), c));
    for (const p of this.pieces) this.object.add(p.object);
  }
  /** a piece by key: 'A' (whole), 'T' / 'B' (after tear 1), 'TL' 'TR' 'BL' 'BR' (after tear 2) */
  piece(key) { return this.pieces.find((p) => p.key === key) || null; }
  get mesh() { return this.pieces[0].mesh; }

  /* ------------------------------------------------------------------ state */
  set(s = {}) {
    const S = this.state;
    for (const k in s) {
      if (k === 'bend' && typeof s.bend === 'object' && s.bend) { S.bend = s.bend.k ?? 0; if (s.bend.axis !== undefined) S.bendAxis = s.bend.axis; if (s.bend.twist !== undefined) S.twist = s.bend.twist; continue; }
      S[k] = s[k];
    }
    if (['folds', 'plane', 'paintFace', 'halving', 'sixfold', 'dogEar', 'dogEarCorner', 'peel', 'curl', 'crumple', 'boat', 'rest', 'relief'].some((k) => k in s)) this._dirtyFolds = true;
    this._apply(s);
    return this;
  }
  reset() { this.state = DEFAULT_STATE(); this._dirtyFolds = true; this._apply(this.state); if (this._pieceMode) this._makePieces(0); return this; }

  _apply(s) {
    const S = this.state, U = this.uniforms;
    U.uBend.value.set(S.bend, S.bendAxis, S.twist, 0);
    U.uFlutter.value.x = S.flutter; U.uFlutter.value.y = S.flutterFreq; U.uFlutter.value.z = S.flutterTime;
    U.uCockle.value.x = S.cockle;
    if ('fan' in s) {
      const f = typeof S.fan === 'number' ? (S.fan > 0 ? F.fan(S.fan) : null) : S.fan;
      if (f) U.uPleat.value.set(f.period ?? 0.015, f.gamma ?? 0.6, f.open ?? 0, f.pivot ?? 0.05); else U.uPleat.value.y = 0;
    }
    U.uTransP.value.x = S.translucency; U.uTransP.value.w = S.watermark;
    const T = S.torch; U.uTorch.value.set(T ? T.at[0] : 0, T ? T.at[1] : 0, T ? T.r ?? 0.07 : 0.07, T ? T.k ?? 1 : 0);
    U.uShow.value.x = S.showThrough;
    U.uInkDot.value.set(S.inkDotAt[0], S.inkDotAt[1], S.inkDotRadius, S.inkDot);
    U.uMacroP.value.z = S.macro;
    U.uPaintP.value.x = S.paint && this.paint ? 1 : 0; U.uPaintP.value.y = S.paintFace;
    if (this.paint) U.uPaint.value = this.paint.texture;
    if (S.overlay && S.overlay.texture) { U.uOverlay.value = S.overlay.texture; U.uOverlayP.value.set(S.overlay.opacity ?? 1, S.overlay.face ?? 1, S.overlay.ink ?? 0, 0); } else U.uOverlayP.value.x = 0;
    if ('relief' in s) this._reliefCreases = S.relief ? F.reliefCreaseLines(S.relief, { size: this.size }) : null;
    const uc = S.creases || [], rc = this._reliefCreases || [];
    let nCrease = 0;
    for (let i = 0; i < MAX_CREASES; i++) {
      const c = i < uc.length ? uc[i] : rc[i - uc.length];
      if (c) { const n = new THREE.Vector2(...c.n).normalize(); U.uCrease.value[i].set(n.x, n.y, c.d ?? 0, c.strength ?? 1); nCrease = i + 1; } else U.uCrease.value[i].w = 0;
    }
    U.uCreaseN.value = nCrease;
    U.uGain.value = S.gain; U.uShadowK.value = S.shadowRecv ?? 1; U.uContactK.value = S.contactK ?? 1;
    if ('boat' in s || 'visible' in s) this._applyBoat();
    if (['plane', 'flex', 'paintFace', 'visible'].some((k) => k in s)) this._applyPlane();
    if ('tear' in s) this._applyTear(S.tear);
    this._applyCrumple();                               // and the slab shows only if nothing else stands in for it
  }

  _applyTear(T) {
    const want = !T ? 0 : ((typeof T.p2 === 'number' ? T.p2 > 0 : Array.isArray(T.p2) && (T.p2[0] > 0 || T.p2[1] > 0)) ? 2 : (T.p1 > 0 ? 1 : 0));
    if (want !== this._pieceMode) this._makePieces(want);
    if (!want) return;
    const W = this.size.w, H = this.size.h, gap = T.gap ?? 0.0012, jag = T.jag ?? 0.0016, jf = T.jagFreq ?? 55;
    const p1 = THREE.MathUtils.clamp(T.p1 ?? 1, 0, 1);
    const p2 = Array.isArray(T.p2) ? T.p2 : [T.p2 ?? 0, T.p2 ?? 0];
    // line 1: y = 0, the tear runs left -> right (along = x from -W/2); line 2: x = 0, bottom -> top of each half (along = -y ... see below)
    const front1 = -W / 2 + p1 * (W + 0.02) - 0.004;
    for (const p of this.pieces) {
      const U = p.uniforms;
      const top = p.key[0] === 'T';
      U.uTear0.value.set(0, 1, 0, top ? 1 : -1);
      U.uTearFx0.value.set(front1, gap * (p1 >= 1 ? 1 : 0.6), jag, jf);
      if (this._pieceMode === 2) {
        const right = p.key[1] === 'R';
        // line 2 is x = 0. Its 'along' coordinate is dot(r, (-n.y, n.x)) = dot(r, (0, 1)) = y: within each half the tear runs
        // from the outer edge toward the old midline (top half: from y = +H/2 down... we run it from the half's far edge)
        const prog = top ? p2[0] : p2[1];
        // along = y; the top half spans y in [0, H/2], the bottom half [-H/2, 0]: the tear starts at the half's outer edge
        const start = top ? H / 2 : -H / 2, end = 0, front = start + (end - start) * THREE.MathUtils.clamp(prog, 0, 1) * 1.04;
        // tearKeep tears where along < front; for the top half we want along > front torn, so flip the line normal
        if (top) { U.uTear1.value.set(-1, 0, 0, right ? -1 : 1); U.uTearFx1.value.set(-front, gap, jag, jf); }
        else { U.uTear1.value.set(1, 0, 0, right ? 1 : -1); U.uTearFx1.value.set(front, gap, jag, jf); }
      } else U.uTear1.value.set(0, 0, 0, 0);
    }
  }

  // crumple: 0 < t < CRUMPLE_SWAP the slab folds itself (folds.crumpleFolds); from CRUMPLE_SWAP the baked crush
  // (crumple.bin, which starts from exactly that packet) takes over and ends as the ball at t = 1.
  async _applyCrumple() {
    const t = this.state.crumple, SW = F.CRUMPLE_SWAP;
    if (t > 0 && !this.crumpleMesh && !this._crumpleLoading && !this._crumpleFailed) {
      this._crumpleLoading = this.sys.loadCrumple().then((data) => { if (data) this._buildCrumple(data); else this._crumpleFailed = true; this._crumpleLoading = null; this._dirtyFolds = true; this._applyCrumple(); })
        .catch((e) => { console.warn('[paper] crumple', e); this._crumpleFailed = true; this._crumpleLoading = null; });
    }
    const baked = !!this.crumpleMesh && t >= SW;
    if (this.crumpleMesh) {
      this.crumpleMesh.visible = baked && this.state.visible;
      if (baked) this.sys.crumple.setProgress(this.crumpleMesh, (t - SW) / (1 - SW));
    }
    for (const p of this.pieces) p.object.visible = this.state.visible && !baked && !(this.state.boat >= 0.5) && !(this.state.plane >= PLANE_SWAP);
  }
  _buildCrumple(data) {
    const m = this.sys.crumple.createMesh(data, this.uniforms, this.contact ? this.sys.contact : null);
    m.castShadow = this.castShadow; m.receiveShadow = true;
    this.crumpleMesh = m; this.object.add(m);
  }
  // the boat: below 0.5 the slab folds the hat (folds.boatHat); from 1 the finished form of that number (boat.js FORMS) hangs
  // at the sheet's top centre, where the drying line's peg holds it
  _applyBoat() {
    const S = this.state, on = S.boat >= 0.5 && S.visible;
    if (on && !this.boatMesh) {
      this.boatMesh = this._formMesh(FORMS[S.boat](), 'boat'); this.boatMesh.position.y = this.size.h / 2;
      if (S.boat === 2) this.uniforms.uPlies.value.set(1, 1);                            // the plane
    }
    if (this.boatMesh) this.boatMesh.visible = on;
  }
  _formMesh(geometry, name) {
    const m = new THREE.Mesh(geometry, createPaperMaterial(this.uniforms, { variant: 'static' }));
    m.customDepthMaterial = createPaperDepthMaterial(this.uniforms, 'static');
    m.castShadow = this.castShadow; m.receiveShadow = true; m.frustumCulled = false; m.name = 'paper.' + this.name + '.' + name;
    if (this.contact && this.sys.contact) { const c = new THREE.Mesh(m.geometry, createCasterMaterial(this.uniforms, this.sys.contact.uniforms, 'static')); c.layers.set(this.sys.contact.layer); c.frustumCulled = false; m.add(c); }
    this.object.add(m); return m;
  }
  _applyPlane() {
    const S = this.state, on = S.plane >= PLANE_SWAP && S.visible;
    if (on) {
      if (!this.planeMesh) this.planeMesh = this._formMesh(planeGeometry(), 'plane');
      foldPlane(this.planeMesh.geometry, S.plane, { face: S.paintFace < 0 ? -1 : 1, flex: S.flex });
      this.uniforms.uPlies.value.set(THREE.MathUtils.smoothstep(S.plane, 1, 4), THREE.MathUtils.smoothstep(S.plane, 5, 7));
    }
    if (this.planeMesh) this.planeMesh.visible = on;
  }
  /** the radius of the finished ball (m), for rolling */
  get crumpleRadius() { return this.sys.crumple ? this.sys.crumple.radius : 0.035; }

  /* ------------------------------------------------------------------ folds */
  _collectFolds() {
    const S = this.state, out = [], size = this.size;
    if (S.plane > 0) out.push(...F.dartPlane(S.plane, { size, face: S.paintFace < 0 ? -1 : 1 }));
    if (S.halving > 0) out.push(...F.halving(S.halving, { size }));
    if (S.sixfold > 0) out.push(...F.sixfold(S.sixfold, { size }).folds);
    if (S.folds) out.push(...S.folds);
    if (S.relief) out.push(...F.creaseRelief(S.relief, { size }));   // s06b: composes on a flat sheet
    if (S.dogEar > 0) out.push(...F.dogEar(S.dogEar, { corner: S.dogEarCorner, sheet: size }));
    const free = Math.min(1, Math.max(0, S.rest ?? 1));        // taped (rest 0): the curl moves to the edge's middle (update)
    if (S.curl && free > 0) {
      const c = S.curl;
      if (c.edge) out.push(...F.edgeCurl({ edge: c.edge, at: (c.at ?? c.t ?? 0.2) * free, r: c.r ?? 0.02, angle: c.angle ?? Math.PI * 0.6, toward: c.toward ?? 1, sheet: size }));
      else out.push(...F.cornerCurl((c.t ?? 1) * free, { corner: c.corner || 'tr', size: c.size ?? 0.06, r: c.r ?? 0.015, angle: c.angle ?? 0.44, taper: c.taper ?? 0, toward: c.toward ?? 1, sheet: size }));
    }
    if (S.peel > 0) out.push(...F.peel(S.peel, { sheet: size }));
    if (S.boat > 0 && S.boat < 0.5) out.push(...F.boatHat(S.boat * 2, { sheet: size }));
    // crumple phase 1 (below CRUMPLE_SWAP, or until the baked crush has loaded): the sheet folds itself into a packet
    if (S.crumple > 0 && (S.crumple < F.CRUMPLE_SWAP || !this.crumpleMesh)) out.push(...F.crumpleFolds(Math.min(1, S.crumple / F.CRUMPLE_SWAP), { sheet: size, seed: this.crumpleSeed }));
    this._folds = out.slice(0, MAX_FOLDS);
    this._dirtyFolds = false;
  }
  _uploadFolds() {
    const U = this.uniforms, f = this._folds, minR = this.halfThick * 1.45;
    U.uFoldCount.value = f.length;
    for (let i = 0; i < MAX_FOLDS; i++) {
      const x = f[i];
      if (!x) { U.uFoldA.value[i].w = 0; continue; }
      U.uFoldQ.value[i].copy(x.q); if (x.minRadius !== false) U.uFoldQ.value[i].w = Math.max(x.q.w, minR);
      U.uFoldA.value[i].copy(x.a); U.uFoldA.value[i].w = x.a.w * (x.t ?? 1);
      U.uFoldM.value[i].copy(x.m); U.uFoldR.value[i].copy(x.r);
    }
  }

  /* ------------------------------------------------------------------ per frame */
  update(camera, dt = 0) {
    const S = this.state, U = this.uniforms;
    if (S.flutterAuto) { S.flutterTime += dt; U.uFlutter.value.z = S.flutterTime; }
    if (camera) {
      const wp = this.object.getWorldPosition(_wp);
      const dist = Math.max(0.005, wp.distanceTo(camera.getWorldPosition(_cp)));
      const H = this.sys.bufferHeight();
      const s = this.object.getWorldScale(_ws).x || 1;
      this.pixelSize = (camera.isPerspectiveCamera ? 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom : (camera.top - camera.bottom) / camera.zoom) / H / s;
    }
    this.halfThick = 0.5 * Math.max(S.thickness, 1.2 * this.pixelSize);
    U.uHalfThick.value = this.halfThick;
    // crumple phase 1: slide the folding sheet onto the ball's centre, so the baked crush (re-centred on it) takes over
    // seamlessly and the ball ends on the sheet's origin (roll it by rotating sheet.object)
    const C = this.sys.crumple && this.sys.crumple.center;
    if (C && S.crumple > 0 && S.crumple < F.CRUMPLE_SWAP) { const k = THREE.MathUtils.smoothstep(S.crumple / F.CRUMPLE_SWAP, 0, 1); U.uShift.value.set(-C[0] * k, -C[1] * k, -C[2] * k); }
    else if (U.uShift.value.lengthSq() > 0) U.uShift.value.set(0, 0, 0);
    if (this._dirtyFolds) this._collectFolds();
    this._uploadFolds();
    // the rest shape (bow, twist, a lifting corner) fades out while any fold is active, so stacked layers never cross
    let foldT = 0; for (const f of this._folds) foldT = Math.max(foldT, Math.min(1, Math.abs(f.t ?? 1)));
    // ... and as the sheet turns edge-on to the camera, so the 0.1 mm beat (s02) stays one clean hairline
    let edgeOn = 1;
    if (camera) {
      _n.set(0, 0, 1).applyQuaternion(this.object.getWorldQuaternion(_wq));
      _vd.copy(camera.getWorldPosition(_cp)).sub(this.object.getWorldPosition(_wp)).normalize();
      edgeOn = THREE.MathUtils.smoothstep(Math.abs(_n.dot(_vd)), 0.12, 0.4);
    }
    const r = (S.rest ?? 1) * (1 - foldT) * (S.crumple > 0 ? 0 : 1) * (S.boat > 0 ? 0 : 1) * edgeOn;
    // a sheet in the air (contact.js: its shadow is on the wall) bows toward the viewer and lifts a corner; a lying one stays low
    const ct = this.sys.contact, air = ct ? ct.wallK * Math.min(1, ct.wall / 0.4) : 0, mix = THREE.MathUtils.lerp;
    U.uRest.value.set(mix(0.0045, -0.008, air) * r, 0.0008 * r * (this.restTwist > 0 ? 1 : 0), mix(0.0055, 0.03, air) * r, S.restCorner ?? 0);
    // taped at its corners: the curl's lift goes to the untaped middle of its edge (a corner curl: its short edge), off the mount
    const taped = 1 - Math.min(1, Math.max(0, S.rest ?? 1)), c = S.curl;
    if (c && taped > 0) {
      const edge = c.edge || ((c.corner || 'tr')[0] === 'b' ? 'bottom' : 'top'), ct = Math.min(1, Math.abs(c.edge ? (c.at ?? c.t ?? 0.2) / 0.2 : c.t ?? 1));
      U.uTape.value.set(-0.005 * ct * taped, edge === 'left' || edge === 'right' ? 1 : 0, edge === 'bottom' || edge === 'left' ? -1 : 1, 0);
    } else if (U.uTape.value.x !== 0) U.uTape.value.x = 0;
  }

  /** slope-scaled offset of this sheet's shadow-map depth (set by the system from the key's PCF radius) */
  shadowOffset(f) {
    for (const o of [...this.pieces.map((p) => p.mesh), this.crumpleMesh, this.boatMesh, this.planeMesh]) { const m = o && o.customDepthMaterial; if (m && m.polygonOffsetFactor !== f) { m.polygonOffsetFactor = f; m.polygonOffsetUnits = 4; } }
  }

  /* ------------------------------------------------------------------ helpers */
  /** attach a PaintLayer (system.createPaint) so the pencil shows on this sheet */
  attachPaint(paint) { this.paint = paint; this.uniforms.uPaint.value = paint.texture; this.set({ paint: true }); return this; }
  /** world position of a rest-space point (m) on the FLAT sheet (for DOM labels: KEPT., dimension lines) */
  restToWorld(x, y, out = new THREE.Vector3()) { return this.pieces[0].mesh.localToWorld(out.set(x, y, 0)); }
  dispose() {
    this._makePieces(0); const p = this.pieces[0];
    p.mesh.material.dispose(); p.mesh.customDepthMaterial.dispose(); if (p.caster) p.caster.material.dispose();
    if (this.crumpleMesh) { this.crumpleMesh.material.dispose(); }
    for (const m of [this.boatMesh, this.planeMesh]) if (m) { m.geometry.dispose(); m.material.dispose(); m.customDepthMaterial.dispose(); }
    releaseSheetGeometry(this.geometry); releaseSheetGeometry(this._torn); this.object.removeFromParent();
    this.sys._forget(this);
  }
}
const _wp = new THREE.Vector3(), _cp = new THREE.Vector3(), _ws = new THREE.Vector3(), _n = new THREE.Vector3(), _vd = new THREE.Vector3(), _wq = new THREE.Quaternion();
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
