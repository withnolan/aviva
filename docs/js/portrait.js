// portrait.js: s12's line-up: AVIVA, Notebook Pro and Ream Pro Max on plinths of black stone, a photograph (work/render/plinths.py) with its
// shadows on alpha, so it stands on any of the page's colours. Live in it: the single sheet (the hero sheet, which choreo.js stands on its
// plinth), the notebook's leaves, which turn on their wire under the cursor, and the front of the ream, which riffles.
//
//   const P = createPortrait(); scene.add(P.object); await P.load(renderer);
//   P.place(camera);                                   // the set, seen from where its photographer stood
//   P.look(sel, whole, up, aspect); stage.lens(...P.lens);   // the frame: model sel (0..2) close, or the whole family (whole 1); up: gone, 0..1
//   P.stand(pos, quat) → scale                         // where the single sheet stands
//   P.touch(x, y, moved, on); P.update(dt); P.set({ sel, ground })   // the cursor (0..1 of the window) and how far it moved (px)
//   P.at(name, i, out)                                 // points in the window (0..1): 'foot', 'side', 'crown' of model i
// Local frame: metres, y up, the plinths' tops at y = 0, the notebook's at x = 0, the fronts facing +z.
import * as THREE from 'three';
import { picture } from './photo.js';

const DEG = Math.PI / 180, SW = 0.21, SH = 0.297, SCALE = 0.5, T0 = Math.tan(15 * DEG);              // T0: the stage camera's half height
// plinths.py: the eye, its pitch, the frame as tangents, the part of it the wire is in; where each model stands
const EYE = new THREE.Vector3(0, 0.4113, 2.4786), PITCH = -7.5, PLATE = { x: 0.34, bottom: -0.158, top: 0.112 }, WIRE = [0.488, 0.44, 0.512, 0.92];
const SHEET = { x: -0.47, z: 0.012, ry: 13 }, BOOK = { x: 0, z: -0.052, r0: 0.003, foot: 0.002, wire: 0.008 }, REAM = { x: 0.474, z: -0.004, ry: -31, t: 0.05, sleeve: 0.186 };
export const STAND_BEND = -5.2;
// the frames: half the window's height, its middle (y), and each model's place across it (0..1)
const CLOSE = { h: 0.0891, y: 0.0225, x: [0.555, 0.575, 0.555] }, WHOLE = { h: 0.1425, y: -0.0055, w: 0.284 };
const LEAVES = 14, FLAPS = 9, OPEN = 30;
// a leaf at the top of either side of the open notebook: the angle it leaves the wire at, and that of its free edge (0: right, 90: at you)
const SIDE = [[62.2, 42.4], [123.8, 143.6]];

const FLAP = /* glsl */`
uniform vec3 uO, uS, uN, uW; uniform vec4 uSize; varying vec3 vP; varying vec2 vs; varying vec4 vL;      // a sheet held along one edge (uO + uW h): it leaves it at angle L.x from uS towards uN and turns by L.y on its way out
vec3 flap(vec4 L, float s, float h) {
  float c = L.y * s; vec2 q = abs(L.y) < 0.001 ? s * vec2(cos(L.x + 0.5 * c), sin(L.x + 0.5 * c)) : vec2(sin(L.x + c) - sin(L.x), cos(L.x) - cos(L.x + c)) / L.y;
  q = q * uSize.y + uSize.x * vec2(cos(L.x), sin(L.x)); return uO + uS * q.x + uN * (q.y + L.w) + uW * h * uSize.z;
}`;
const HASH = 'float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }';
const LIGHT = /* glsl */`
uniform vec3 uO, uS, uN, uW; uniform vec4 uSize; varying vec3 vP; varying vec2 vs; varying vec4 vL;
const vec3 SUN = vec3(-0.5013, 0.6216, 0.6016), EYE = vec3(${EYE.toArray().join(', ')}); const float A = 2.2653;                      // the sun; its bearing in the notebook's plan
/** how much of the sun gets past the leaf at angle o to the point (r, h) of one at angle m: round its free edge, or over its top */
float past(float r, float h, float m, float o) {
  float d1 = A - m, d2 = A - o; if (o == 0.0 || d1 * d2 <= 0.0 || abs(d2) > abs(d1)) return 1.0;
  float k = 1.0 / max(sin(abs(d2)), 0.002), r1 = r * sin(abs(d1)) * k, d = r * sin(abs(o - m)) * k, R = uSize.x + 0.985 * uSize.y;
  return max(smoothstep(R, R * 1.02 + d * 0.05, r1), smoothstep(-0.004, 0.004 + 0.05 * d, 0.79 * d - (0.5 - h) * uSize.z));
}
${HASH}`;

export function createPortrait() {
  const object = new THREE.Group(); object.name = 'portrait'; object.visible = false; object.scale.setScalar(SCALE);
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), PITCH * DEG), untilt = tilt.clone().invert(), W2 = 2 * PLATE.x, H2 = PLATE.top - PLATE.bottom;
  const ray = (u, v) => new THREE.Vector3(u, v, -1).applyQuaternion(tilt);                                      // where the picture's point (tangents) lies, from the eye
  const seen = (x, y, z) => { const d = new THREE.Vector3(x, y, z).sub(EYE).applyQuaternion(untilt); return [d.x / -d.z, d.y / -d.z]; };
  const quad = (corners, uv) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap((c) => c.toArray()), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  const over = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };      // the canvas itself stays opaque

  // the picture on the studio's coloured paper: all of the window (uWin: the frame now, tangents: middle, half its size). tSheet: what the single sheet's shadow leaves of the light
  const U = { tMap: { value: null }, tSheet: { value: null }, uSel: { value: 0 }, uWin: { value: new THREE.Vector4(0, 0, 1, 1) }, uGround: { value: new THREE.Color() } };
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: U,
    vertexShader: 'varying vec2 n; void main() { n = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
    fragmentShader: `uniform sampler2D tMap, tSheet; uniform float uSel; uniform vec4 uWin; uniform vec3 uGround; varying vec2 n; ${HASH}
void main() { vec2 v = (uWin.xy + n * uWin.zw - vec2(${(-PLATE.x).toFixed(3)}, ${PLATE.bottom.toFixed(3)})) / vec2(${W2.toFixed(3)}, ${H2.toFixed(3)});
  vec4 c = texture2D(tMap, v); float i = smoothstep(0.31, 0.34, v.x) + smoothstep(0.70, 0.73, v.x), m = min(2.0 * texture2D(tSheet, v).r, 1.06);
  vec3 g = min(uGround * vec3(1.05, 1.04, 1.02) * (1.0 - 0.09 * dot(n, n)), 1.0) * (1.0 - c.a) * min(m, 1.0) + c.rgb * c.a * m * mix(1.0, 0.92, min(1.0, abs(i - uSel)));
  gl_FragColor = vec4(g + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1.0); }` }));
  photo.renderOrder = -4;

  // the notebook's turning leaves, and their shadows on the two sides they turn between
  const flat = new THREE.PlaneGeometry(1, 1, 20, 1), many = (n) => { const g = new THREE.InstancedBufferGeometry(); g.index = flat.index; g.setAttribute('position', flat.attributes.position); g.instanceCount = n; return g; };
  const frame = (o, s, n, w, size) => ({ uO: { value: o }, uS: { value: s }, uN: { value: n }, uW: { value: w }, uSize: { value: new THREE.Vector4(...size) } }), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  const book = frame(new THREE.Vector3(BOOK.x, BOOK.foot + SH / 2, BOOK.z), X, Z, Y, [BOOK.r0, SW, SH, 0]), uLeaf = { value: Array.from({ length: LEAVES }, () => new THREE.Vector4()) }, rad = ([a, b]) => [a * DEG, (b - a) * DEG];
  const leaves = new THREE.Mesh(many(LEAVES), new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, toneMapped: false, uniforms: { ...book, uLeaf },
    vertexShader: `uniform vec4 uLeaf[${LEAVES}];${FLAP}
void main() { vL = uLeaf[gl_InstanceID]; vs = position.xy + vec2(0.5, 0.0); vP = flap(vec4(vL.xy, 0.0, 0.0), vs.x, vs.y); gl_Position = vL.w > 0.0 ? projectionMatrix * modelViewMatrix * vec4(vP, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `${LIGHT}
void main() {
  float r = uSize.x + vs.x * uSize.y; vec2 h = abs(vec2(r - ${BOOK.wire}, fract((vs.y + 0.5) * 35.0 + 0.5) - 0.5)); if (h.x < 0.0021 && h.y < 0.24) discard;      // the holes it hangs by
  float a = vL.x + vL.y * vs.x; vec3 n = uN * cos(a) - uS * sin(a); if (dot(n, EYE - vP) < 0.0) n = -n;
  float nl = dot(n, SUN), sun = past(r, vs.y, vL.x + 0.5 * vL.y, vL.z) * (nl > 0.0 ? nl : -0.36 * nl), gutter = smoothstep(-0.05, 0.22, vs.x);
  float l = (0.33 + 0.10 * n.z + 0.20 * max(n.x, 0.0) + 0.06 * max(-n.x, 0.0) + 0.03 * vs.y) * mix(0.62, 1.0, gutter) + 0.64 * sun;                       // the sky, what the other pages send back, the sun on it or through it
  gl_FragColor = vec4(pow(l, 0.4545) * mix(vec3(1.0, 0.972, 0.930), vec3(1.0, 0.994, 0.975), smoothstep(0.45, 0.85, l)) + (hash(floor(vs * vec2(900.0, 1270.0))) - 0.5) * 0.012, vL.w);
}` }));
  const pages = new THREE.Mesh(many(2), new THREE.ShaderMaterial({ ...over, side: THREE.DoubleSide, uniforms: { ...book, uLeaf, uSide: { value: SIDE.map((s) => new THREE.Vector4(...rad(s), 0, 0)) } },
    vertexShader: `uniform vec4 uSide[2];${FLAP}\nvoid main() { vL = uSide[gl_InstanceID]; vs = position.xy + vec2(0.5, 0.0); vP = flap(vL, vs.x, vs.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0); }`,
    fragmentShader: `uniform vec4 uLeaf[${LEAVES}];${LIGHT}
void main() {
  float r = uSize.x + vs.x * uSize.y, m = vL.x + 0.5 * vL.y, k = 0.0;
  for (int i = 0; i < ${LEAVES}; i++) { vec4 f = uLeaf[i]; if (f.w <= 0.0) continue; float o = f.x + 0.5 * f.y; k = max(k, f.w * max(0.30 * (1.0 - past(r, vs.y, m, o)), 0.16 * exp(-abs(o - m) * 4.0) * smoothstep(0.0, 0.10, abs(o - m)))); }
  gl_FragColor = vec4(vec3(0.14, 0.11, 0.07) * k, k);                                          // paper in the shade is warm
}` }));
  // the wire goes over them, in the plane of its foremost edge
  const zw = BOOK.z + BOOK.wire + 0.001, corners = [[WIRE[0], WIRE[1]], [WIRE[2], WIRE[1]], [WIRE[2], WIRE[3]], [WIRE[0], WIRE[3]]].map(([u, v]) => { const d = ray((u - 0.5) * W2, PLATE.bottom + v * H2); return d.multiplyScalar((zw - EYE.z) / d.z).add(EYE); });
  const wire = new THREE.Mesh(quad(corners, [0, 0, 1, 0, 1, 1, 0, 1]), new THREE.ShaderMaterial({ ...over, uniforms: { tMap: U.tMap, tWire: { value: null } },
    vertexShader: 'varying vec4 q; void main() { q = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vec3 d = position - vec3(' + EYE.toArray().join(', ') + `); float c = ${Math.cos(PITCH * DEG).toFixed(6)}, s = ${Math.sin(PITCH * DEG).toFixed(6)}; q.xyz = vec3(d.x, c * d.y + s * d.z, s * d.y - c * d.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D tMap, tWire; varying vec4 q;
void main() { vec2 t = vec2(q.x / q.z / ${W2.toFixed(3)} + 0.5, (q.y / q.z - ${PLATE.bottom.toFixed(3)}) / ${H2.toFixed(3)}); float a = texture2D(tWire, (t - vec2(${WIRE[0]}, ${WIRE[1]})) / vec2(${(WIRE[2] - WIRE[0]).toFixed(3)}, ${(WIRE[3] - WIRE[1]).toFixed(3)})).r; gl_FragColor = vec4(texture2D(tMap, t).rgb * a, a); }` }));

  // the front of the ream: a few sheets held in the sleeve, bent towards you by a thumb and let go one after the other
  const ra = REAM.ry * DEG, nr = new THREE.Vector3(Math.sin(ra), 0, Math.cos(ra)), wr = new THREE.Vector3(Math.cos(ra), 0, -Math.sin(ra)), uFlap = { value: Array.from({ length: FLAPS }, () => new THREE.Vector4()) };
  const flaps = new THREE.Mesh(many(FLAPS), new THREE.ShaderMaterial({ side: THREE.DoubleSide, toneMapped: false, uniforms: { ...frame(new THREE.Vector3(REAM.x, REAM.sleeve, REAM.z).addScaledVector(nr, REAM.t / 2 + 0.0004), Y, nr, wr, [0, SH - REAM.sleeve, SW, 0]), uFlap },
    vertexShader: `uniform vec4 uFlap[${FLAPS}];${FLAP}\nvoid main() { vL = uFlap[gl_InstanceID]; vs = position.xy + vec2(0.5, 0.0); vP = flap(vL, vs.x, vs.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0); }`,
    fragmentShader: `${LIGHT}
void main() {
  float a = vL.x + vL.y * vs.x; vec3 n = uN * cos(a) - uS * sin(a); bool back = dot(n, EYE - vP) < 0.0; if (back) n = -n;
  float nl = dot(n, SUN), l = 0.30 + 0.10 * n.z + 0.10 * n.y + 0.56 * (nl > 0.0 ? nl : -0.40 * nl); l *= 1.0 - 0.30 * vL.z * (1.0 - 0.7 * vs.x);
  gl_FragColor = vec4(pow(l, 0.4545) * vec3(1.0, 0.994, 0.975) + (hash(floor(vec2(vs.x * 480.0, vs.y * 900.0))) - 0.5) * 0.012, 1.0);
}` }));
  photo.name = 'lineup.photo'; leaves.name = 'lineup.leaves'; pages.renderOrder = -3; leaves.renderOrder = 1; wire.renderOrder = 2; flaps.renderOrder = -2;
  object.add(photo, pages, leaves, wire, flaps); object.traverse((o) => { o.frustumCulled = false; });

  /* ---------------------------------------------------------------- what moves */
  const air = Array.from({ length: LEAVES }, () => ({ t: 1, dir: 1, dur: 1 })), riffle = Array.from({ length: FLAPS }, () => ({ a: 0, v: 0, to: 0 })), mean = (v) => v.x + 0.5 * v.y, SUNWARD = 2.2653;
  let owed = 0, wait = 0, thumb = -1;                                                      // leaves still to turn (+: to the left), until the next one goes; where the thumb is on the ream (-1: not there)
  const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }, lerp = (a, b, t) => a + (b - a) * t;
  const cam = { x: 0, y: 0, h: 0.1425, aspect: 2 };                                        // the frame now (tangents)
  const PLACES = { foot: [[SHEET.x, -0.17, 0.15], [BOOK.x, -0.17, 0.15], [0.47, -0.17, 0.15]], side: [[SHEET.x + 0.115, SH * 0.72, 0], [BOOK.x + 0.206, SH * 0.72, 0], [REAM.x + 0.118, SH * 0.72, 0]], crown: [[SHEET.x, SH, 0], [BOOK.x, SH, 0], [REAM.x - 0.01, SH, 0]] };
  for (const k in PLACES) PLACES[k] = PLACES[k].map((p) => seen(...p));
  const MID = [[SHEET.x, 0.1, 0], [BOOK.x, 0.1, 0], [REAM.x, 0.1, 0]].map((p) => seen(...p)[0]), standQ = new THREE.Quaternion().setFromAxisAngle(Y, SHEET.ry * DEG);

  const api = {
    object, ready: false, busy: false, lens: [1, 0.5, 0.5],
    /** which sheet the notebook is open at (1..80), and whether anyone has turned one */
    leaf: OPEN + 1, turned: false,
    async load(renderer) {
      const T = await Promise.all(['lineup', 'lineup-sheet', 'lineup-coil'].map(picture)); for (const t of T) { renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); }
      [U.tMap.value, U.tSheet.value, wire.material.uniforms.tWire.value] = T; api.ready = true;
    },
    place(camera) { object.quaternion.copy(camera.quaternion).multiply(untilt); object.position.copy(EYE).multiplyScalar(-SCALE).applyQuaternion(object.quaternion).add(camera.position); object.updateMatrixWorld(true); },
    look(sel, whole, up, aspect) {
      const i = Math.min(1, Math.floor(sel)), f = sel - i, hw = Math.max(WHOLE.h, WHOLE.w / aspect), h = lerp(CLOSE.h, hw, whole), at = (j) => MID[j] - (CLOSE.x[j] - 0.5) * 2 * CLOSE.h * aspect;
      cam.aspect = aspect; cam.h = h; cam.x = lerp(lerp(at(i), at(i + 1), f), 0, whole); cam.y = lerp(CLOSE.y, WHOLE.y, whole) - up * 2 * h;
      U.uWin.value.set(cam.x, cam.y, h * aspect, h); const k = h / T0; api.lens = [1 / k, (0.5 + cam.x / (2 * T0 * aspect) - k / 2) / (1 - k), (0.5 - cam.y / (2 * T0) - k / 2) / (1 - k)];
    },
    stand(pos, quat) { quat.copy(object.quaternion).multiply(standQ); object.localToWorld(pos.set(SHEET.x, SH / 2 + 0.0002, SHEET.z)); return SCALE; },
    at(name, i, out) { const [u, v] = PLACES[name][i]; out.x = 0.5 + (u - cam.x) / (2 * cam.h * cam.aspect); out.y = 0.5 - (v - cam.y) / (2 * cam.h); return out; },
    flip(n) { owed = Math.max(-26, Math.min(26, owed + n)); },
    touch(x, y, moved, on) {
      const u = cam.x + (x - 0.5) * 2 * cam.h * cam.aspect, v = cam.y + (0.5 - y) * 2 * cam.h;
      const inBook = on && Math.abs(u) < 0.092 && v > -0.05 && v < 0.095; if (inBook && Math.abs(moved) > 0.2) { api.flip(-moved / 26); api.turned = true; }
      const q = (u - MID[2] + 0.046) / 0.080; thumb = on && q > -0.12 && q < 1.12 && v > 0.034 && v < 0.098 ? Math.min(1, Math.max(0, q)) : -1; if (thumb >= 0) api.riffled = true;
      return inBook;
    },
    update(dt) {
      wait -= dt; let n = 0;
      if (Math.abs(owed) >= 1 && wait <= 0) {
        const dir = Math.sign(owed), s = air.find((o) => o.t >= 1), next = api.leaf + dir;
        if (next < 1 || next > 80) owed = 0;                                             // that was all of them
        else if (s) { Object.assign(s, { t: 0, dir, dur: Math.abs(owed) > 3 ? 0.62 : 0.95 }); owed -= dir; api.leaf = next; wait = Math.abs(owed) > 3 ? 0.045 : 0.11; }
      }
      air.forEach((o, i) => {
        const L = uLeaf.value[i]; if (o.t >= 1) { L.w = 0; return; }
        o.t = Math.min(1, o.t + dt / o.dur); n++; const [a, b] = o.dir > 0 ? SIDE : [SIDE[1], SIDE[0]], e = smooth(o.t * 1.12), f = smooth(o.t * 1.12 - 0.12), root = lerp(a[0], b[0], e), tip = lerp(a[1], b[1], f) - o.dir * 9 * Math.sin(Math.PI * o.t);      // the free edge comes after, held back by the air
        L.set(root * DEG, (tip - root) * DEG, 0, o.t >= 1 ? 0 : smooth(o.t / 0.09) * smooth((1 - o.t) / 0.09));
      });
      for (const L of uLeaf.value) {                                                      // the leaf that stands between each and the sun
        if (L.w <= 0) continue; const m = mean(L), s = m < SUNWARD ? 1 : -1; let best = 9;
        for (const K of uLeaf.value) { const d = (mean(K) - m) * s; if (K !== L && K.w > 0 && d > 0.001 && d < best && (SUNWARD - mean(K)) * s > 0) { best = d; L.z = mean(K); } }
      }
      riffle.forEach((o, i) => {
        o.to = thumb < 0 || i / FLAPS < thumb - 0.04 ? 0 : 1.12 - 0.075 * i; const w = o.to > o.a ? 13 : 24, z = o.to > o.a ? 1 : 0.55;
        for (let k = 0; k < 2; k++) { o.v += (w * w * (o.to - o.a) - 2 * z * w * o.v) * dt / 2; o.a += o.v * dt / 2; }
        if (Math.abs(o.to - o.a) + Math.abs(o.v) > 0.004) n++; uFlap.value[i].set(Math.max(0, 0.18 * o.a), Math.max(-0.05, o.a), i / FLAPS, 0.00035 * (FLAPS - i));
      });
      flaps.visible = riffle.some((o) => Math.abs(o.a) > 0.004); leaves.visible = pages.visible = wire.visible = uLeaf.value.some((L) => L.w > 0);
      api.busy = n > 0 || Math.abs(owed) >= 1;
    },
    set({ sel, ground }) { U.uSel.value = sel; U.uGround.value.copy(ground).convertLinearToSRGB(); },
  };
  return api;
}
