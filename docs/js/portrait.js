// portrait.js: s12's family portrait: three blocks of black marble with the three models on them at their true thickness (AVIVA, 1 sheet;
// Notebook Pro, 80, 8 mm; Ream Pro Max, 500, 5 cm), a photograph (work/render/plinths.py) with its shadows on alpha, so it stands on
// any of the page's colours; the chosen one stands in a little more light. The ream's top sheets are live: they riffle when the cursor
// runs along its front edge. Below it the lineup: the stack that grows behind the hero sheet.
//
//   const P = createPortrait({ sys });   scene.add(P.object); await P.load(renderer);
//   choreo places P.object (camera-relative) and calls P.set({ sel, riffle, time })
// Local frame: y up, the blocks' tops at y = 0, the middle one at x = 0, the fronts facing +z.
import * as THREE from 'three';
import { copy } from './copy.js';
import { picture } from './photo.js';

const PL = { w: 0.4, h: 0.12, d: 0.4, gap: 0.12 };
const SHEET = { w: 0.21, h: 0.297, t: 0.0001 };
export const PORTRAIT = { span: 3 * PL.w + 2 * PL.gap };
const X = (i) => (i - 1) * (PL.w + PL.gap), HIGH = [0.0001, 0.008, 0.05];
// plinths.py: the eye that took the picture, and its frame as tangents
const VIEW = { eye: [0, 0.8552, 1.5477], pitch: -28, x: 0.60, bottom: -0.24, top: 0.14 };

/** The ream's paper band: a sleeve with clean-cut edges round a stack (y 0..h, the page's foot at +z), `len` m of its long side,
 *  open toward the page's head. Never torn: tearing out of a wrapper is ORYZO's image. */
function createWrap({ h, len }) {
  const e = 0.0022, K = 4000, c = document.createElement('canvas'), x = c.getContext('2d');
  const W = c.width = Math.round((SHEET.w + 2 * e) * K), L = c.height = Math.round(len * K);
  x.fillStyle = '#1F1B6E'; x.fillRect(0, 0, W, L); x.fillStyle = '#f1f0ec'; x.fillRect(0, 26, W, 8);   // the ink, and one pale line along the open edge
  const [name, model, n, unit, spec, small] = copy('s12.wrap').split('|'), font = (w, px) => { x.font = `${w} ${px}px "Hanken Grotesk", "Helvetica Neue", Arial, sans-serif`; };
  const y0 = 70, m = 60;
  x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
  font(400, 58); x.fillText(name, m, y0 + 96); font(500, 24); if ('letterSpacing' in x) x.letterSpacing = '4px'; x.textAlign = 'right'; x.fillText(model, W - m, y0 + 94);
  if ('letterSpacing' in x) x.letterSpacing = '0px'; x.textAlign = 'left'; x.fillRect(m, y0 + 126, W - 2 * m, 2);
  font(300, 330); x.fillText(n, m - 16, y0 + 420); font(400, 58); x.fillText(unit, m + 590, y0 + 420);
  x.fillRect(m, L - 158, W - 2 * m, 2); font(400, 27); x.fillText(spec, m, L - 106); x.fillText(small, m, L - 62);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const pos = [], nrm = [], uv = [], idx = [], X0 = -SHEET.w / 2 - e, X1 = -X0, T = h + e;
  const z1 = SHEET.h / 2 + e, z0 = z1 - len;
  const quad = (P, N, U) => { const o = pos.length / 3; P.forEach((p, i) => { pos.push(...p); nrm.push(...N); uv.push(...U[i]); }); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  quad([[X0, T, z1], [X1, T, z1], [X1, T, z0], [X0, T, z0]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);                    // the label
  quad([[X0, 0, z0], [X0, 0, z1], [X0, T, z1], [X0, T, z0]], [-1, 0, 0], [[0.004, 1], [0.004, 0], [0.004, 0], [0.004, 1]]);   // the two sides
  quad([[X1, 0, z1], [X1, 0, z0], [X1, T, z0], [X1, T, z1]], [1, 0, 0], [[0.996, 0], [0.996, 1], [0.996, 1], [0.996, 0]]);
  quad([[X0, 0, z1], [X1, 0, z1], [X1, T, z1], [X0, T, z1]], [0, 0, 1], [[0.02, 0.001], [0.03, 0.001], [0.03, 0.001], [0.02, 0.001]]);   // the closed end
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.55, transparent: true }));
  mesh.name = 'ream.wrap'; mesh.receiveShadow = true;
  return mesh;
}

export function createPortrait({ sys }) {
  if (!sys || !sys.createSheet) return null;
  const object = new THREE.Group(); object.name = 'portrait'; object.visible = false;
  // the picture, on a plane through the middle block, square to the eye that took it. Not 'transparent': the live sheets lie on top of it
  const U = { tMap: { value: null }, uSel: { value: 0 } }, eye = new THREE.Vector3(...VIEW.eye), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), VIEW.pitch * Math.PI / 180), d = -eye.dot(new THREE.Vector3(0, 0, -1).applyQuaternion(q));
  const pos = [[-1, 0], [1, 0], [1, 1], [-1, 1]].flatMap(([x, y]) => new THREE.Vector3(x * VIEW.x * d, (y ? VIEW.top : VIEW.bottom) * d, -d).applyQuaternion(q).add(eye).toArray());
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const photo = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,      // the canvas itself stays opaque
    vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D tMap; uniform float uSel; varying vec2 v; void main() { vec4 c = texture2D(tMap, v); float i = smoothstep(0.355, 0.40, v.x) + smoothstep(0.60, 0.645, v.x); gl_FragColor = vec4(c.rgb * mix(1.0, 0.92, min(1.0, abs(i - uSel))), c.a); }' }));
  photo.frustumCulled = false; photo.renderOrder = -4;
  // the sleeve hides the back of the live sheets
  const band = new THREE.Mesh(new THREE.BoxGeometry(SHEET.w + 0.04, 0.08, 0.165), new THREE.MeshBasicMaterial({ colorWrite: false }));
  band.position.set(X(2), 0.04, -SHEET.h / 2 + 0.0509); band.renderOrder = -3; band.visible = false;
  const riffle = [0, 1, 2].map((j) => {
    const sh = sys.createSheet({ name: 'portrait.riffle' + j, width: SHEET.w, height: SHEET.h, seed: 60 + j });
    sh.object.rotation.x = -Math.PI / 2; sh.object.position.set(X(2), HIGH[2] + SHEET.t * (j + 0.5), 0); sh.set({ rest: 0, cockle: 0.0002 }); sh.object.visible = false;
    object.add(sh.object); return sh;
  });
  object.add(photo, band);
  const world = (x, y, z, out) => object.localToWorld(out.set(x, y, z)), z = SHEET.h / 2, l = X(2) - SHEET.w / 2, r = X(2) + SHEET.w / 2;
  const api = {
    object, riffle, ready: false,
    async load(renderer) { const t = await picture('plinths'); renderer.initTexture(t); U.tMap.value = t; api.ready = true; },
    /** sel: the chosen model as a float 0..2 (damped by the caller); riffle: 0..1; time (s) */
    set({ sel = 0, riffle: k = 0, time = 0 } = {}) {
      U.uSel.value = sel; const on = k > 0.003; band.visible = on;
      riffle.forEach((sh, j) => {
        sh.object.visible = on; if (!on) return;
        const a = k * (0.95 - 0.27 * j) + 0.05 * k * Math.sin(time * 9 + j * 1.7), free = Math.min(1, k * 4);        // the top sheet lifts most; riffled, they are free (rest 1)
        sh.set({ rest: free, curl: a > 0.003 ? { edge: 'bottom', at: 0.13 + 0.03 * j, r: 0.012, angle: a, toward: 1 } : null });
      });
    },
    /** world positions: block i's bottom front centre (its caption hangs below it), stack i's top back centre */
    foot: (i, out = new THREE.Vector3()) => world(X(i), -PL.h, PL.d / 2, out),
    crown: (i, out = new THREE.Vector3()) => world(X(i), HIGH[i], -z, out),
    /** the ream's front face, as world points: top left, top right, bottom right, bottom left */
    reamFront(P) { world(l, HIGH[2], z, P[0]); world(r, HIGH[2], z, P[1]); world(r, 0, z, P[2]); world(l, 0, z, P[3]); return P; },
  };
  return api;
}

/**
 * The lineup's growing stack (brief 2B s12, 0-2.4 vh; decision #28): behind the hero sheet, which stays its live top
 * sheet. Choosing Notebook Pro deals 79 sheets in (≈ 0.9 s) and a hairline graphite binding draws on along the left
 * edge; Ream Pro Max deals 420 more (≈ 1.25 s, faster) and the binding fades; AVIVA plays the deal backwards, so the
 * sheets fly back out the way they came. choreo places it each frame (its +y runs back from the hero sheet).
 */
export function createLineup({ sys }) {
  if (!sys || !sys.createStack) return null;
  const stack = sys.createStack({ max: 500, fly: 24, seed: 5, name: 'lineup' });
  stack.topSheet.set({ visible: false });                  // the hero sheet is the top of this stack
  const bind = new THREE.Mesh(new THREE.BoxGeometry(0.0007, 1, SHEET.h), new THREE.MeshStandardMaterial({ color: '#46443f', roughness: 0.7, transparent: true, opacity: 0 }));
  bind.position.x = -SHEET.w / 2 - 0.0002;
  // the ream's wrapper: this stack runs back from its front sheet, so the sleeve is turned over
  const H = 499 * SHEET.t, wrap = createWrap({ h: H, len: 0.19 }); wrap.rotation.x = Math.PI; wrap.position.y = H;
  stack.object.add(bind, wrap); stack.object.visible = false;
  return {
    stack, object: stack.object,
    /** fan progress from `from` to `to` sheets (a deal down plays the deal up backwards); bind 0..1 draws the binding on;
     *  wrap 0..1 slides the ream into its wrapper from below */
    set({ from, to, t, bind: b = 0, wrap: w = 0 }) {
      wrap.visible = w > 0.004; wrap.position.z = -0.12 * (1 - w) ** 2; wrap.material.opacity = Math.min(1, w * 2.5);
      if (to >= from) stack.set({ fan: t, from, to }); else stack.set({ fan: 1 - t, from: to, to: from });
      const h = Math.max(0, stack.height - SHEET.t);         // the block under the (hidden) top sheet
      bind.visible = b > 0.002 && h > 0.0005;
      bind.scale.set(1, Math.max(h, 1e-5), Math.max(0.001, b)); bind.position.set(-SHEET.w / 2 - 0.0002, h / 2, (SHEET.h / 2) * (1 - b));
      bind.material.opacity = Math.min(1, b * 1.4);
      return stack.height;
    },
  };
}
