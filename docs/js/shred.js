// shred.js: s07b, machine unlearning: a page that says "It can also forget." goes into a shredder (work/render/shredder.py), and after it
// all the others; they come out as an endless fall of paper strips, each with its slice of the letters. The cursor is a hand in the stream:
// the strips run over it, part, swing back; behind them stands what is left: "Forget what?"
//
//   const shred = createShred(); scene.add(shred.object); await shred.load(renderer);
//   shred.set({ camera, aspect, drop, pan, fade, free });    // drop 0..1: the machine down from above; pan: how far the set hangs lower (m); fade: the words, which wait until the strips cover them (free: they don't)
//   shred.step(dt, { hold, flow, at });               // hold: a page comes down to the slot and waits; flow: it goes in, and they keep coming; at: the cursor (-1..1, y up) or null
//
// Eight pages at a time, 35 strips each, two lengths of strip per place (one coming out, one falling). A strip is a chain of 8 points
// (Verlet, about 4500 points, well under a millisecond); the vertex shader draws a paper ribbon through them, twisting as it falls.
// Camera space in metres, the machine D in front of the eye.
import * as THREE from 'three';
import { picture } from './photo.js';

export const D = 0.90, SLOT = 0.0688, TOP = 0.1405, PLATE = { x: 0.170, b: 0.054, t: 0.246 };      // shredder.py: the front's lower edge as seen, where the paper goes in, the picture's frame
const W = 0.006, LANES = 35, LAYERS = 8, K = 8, L = 0.297, SEG = L / (K - 1), PAGE = L + 0.012, FEED = 0.52, N = LANES * LAYERS * 2;
const G = 2.7, DRAG = 2.3, HAND = 0.046, REACH = 0.105, LOW = -0.36;           // m/s², 1/s; the hand's radius and how far its wind goes (m); out of the picture

const STRIP_VERT = /* glsl */`
attribute vec2 aP; attribute vec4 aR;                  // along 0..1, side -1..1 | the strip's row, its twist, phase, tone
uniform highp sampler2D tN; varying vec3 vN; varying vec4 vB; varying vec2 vT;
vec3 at(int i) { return texelFetch(tN, ivec2(clamp(i, 0, ${K - 1}), int(aR.x + 0.5)), 0).xyz; }
void main() {
  float f = aP.x * ${(K - 1).toFixed(1)}; int i = int(min(floor(f), ${(K - 2).toFixed(1)})); f -= float(i);
  vec3 b = at(i), c = at(i + 1), a = i == 0 ? 2.0 * b - c : at(i - 1), d = i == ${K - 2} ? 2.0 * c - b : at(i + 2);
  vec3 p = 0.5 * (2.0 * b + (c - a) * f + (2.0 * a - 5.0 * b + 4.0 * c - d) * f * f + (3.0 * b - a - 3.0 * c + d) * f * f * f);
  vec3 t = normalize(0.5 * (c - a + 2.0 * (2.0 * a - 5.0 * b + 4.0 * c - d) * f + 3.0 * (3.0 * b - a - 3.0 * c + d) * f * f) + vec3(0.0, 1e-5, 0.0));
  float out_ = max(0.0, ${SLOT.toFixed(4)} - p.y), k = smoothstep(0.0, 0.07, out_), s = aP.x * ${L.toFixed(3)};
  vec3 x = normalize(vec3(1.0, 0.0, 0.0) - t * t.x + vec3(0.0, 0.0, 0.002)), z = cross(x, t);
  float curl = s * 58.0 + aR.z, tw = aR.y * out_ * 10.0 + k * 0.75 * sin(curl);            // the cutters leave a wave in the paper, which travels down with it
  p += (z * cos(curl * 0.7) + x * sin(curl * 0.7 + 1.0)) * 0.0021 * k;
  vT = vec2((mod(floor(aR.x / 2.0), ${LANES.toFixed(1)}) + 0.5 + 0.485 * aP.y) / ${LANES.toFixed(1)}, aP.x);      // its place on the page it was cut from
  vec3 w = cos(tw) * x + sin(tw) * z; vN = cross(w, t); vB = vec4(p.y, out_, p.z, aR.w);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p + w * aP.y * ${(W * 0.485).toFixed(5)}, 1.0);
}`;
const INK = 'vec3(0.105, 0.090, 0.330)';
const STRIP_FRAG = /* glsl */`
uniform sampler2D tPage; varying vec3 vN; varying vec4 vB; varying vec2 vT;
void main() {
  if (vB.x > ${SLOT.toFixed(4)}) discard;                // still in the machine
  vec3 n = normalize(vN); float ink = texture2D(tPage, vT).r * (n.z < 0.0 ? 0.10 : 1.0); if (n.z < 0.0) n = -n;
  float key = max(dot(n, vec3(0.48, 0.55, 0.68)), 0.0), thru = max(dot(-n, vec3(-0.55, 0.30, -0.78)), 0.0);
  vec3 c = mix(vec3(0.985, 0.970, 0.935), ${INK}, 0.94 * ink) * (vec3(0.30, 0.31, 0.44) + vec3(0.74, 0.70, 0.62) * pow(key, 0.9)) + vec3(0.10, 0.09, 0.16) * thru;
  c *= vB.w * mix(0.40, 1.0, smoothstep(-0.013, 0.010, vB.z)) * mix(0.30, 1.0, smoothstep(0.0, 0.045, vB.y));      // the ones behind stand in the others' shadow, all of them in the machine's
  gl_FragColor = vec4(c, 1.0);
}`;
const FLAT = 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

export function createShred() {
  const pos = new Float32Array(N * K * 3), prev = new Float32Array(N * K * 3), data = new Float32Array(N * K * 4), live = new Uint8Array(LAYERS * 2), away = new Uint8Array(N);
  const nodes = new THREE.DataTexture(data, K, N, THREE.RGBAFormat, THREE.FloatType); nodes.minFilter = nodes.magFilter = THREE.NearestFilter;
  // where each strip comes out: the lane across the page, the page's place in the pack
  const laneX = (i) => (Math.floor(i / 2) % LANES - (LANES - 1) / 2) * W, layer = (i) => Math.floor(i / 2 / LANES), laneZ = (i) => (layer(i) - (LAYERS - 1) / 2) * 0.0022;
  const X0 = Float32Array.from({ length: N }, (_, i) => laneX(i)), Z0 = Float32Array.from({ length: N }, (_, i) => laneZ(i)), LA = Uint8Array.from({ length: N }, (_, i) => layer(i));
  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const R = new Float32Array(N * 4), PH = Float32Array.from({ length: N }, () => rnd() * 6.283);
  for (let i = 0; i < N; i++) R.set([i, (rnd() - 0.5) * 2 * (0.4 + rnd()), rnd() * 6.283, 0.93 + 0.07 * rnd()], i * 4);

  const PAGE_T = { value: null };                                              // what is printed on every page
  const S = 22, P = [], ix = []; for (let j = 0; j <= S; j++) { P.push(j / S, -1, j / S, 1); if (j) ix.push(2 * j - 2, 2 * j - 1, 2 * j, 2 * j - 1, 2 * j + 1, 2 * j); }
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('aP', new THREE.Float32BufferAttribute(P, 2)); geo.setIndex(ix); geo.setAttribute('aR', new THREE.InstancedBufferAttribute(R, 4)); geo.instanceCount = N;
  const strips = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { tN: { value: nodes }, tPage: PAGE_T }, vertexShader: STRIP_VERT, fragmentShader: STRIP_FRAG, side: THREE.DoubleSide, transparent: true, toneMapped: false })); strips.frustumCulled = false;      // 'transparent' only for its place in the queue: after the words behind it

  const quad = (x, b, t, z, uniforms, frag, order) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * x, t - b).translate(0, (t + b) / 2, z), new THREE.ShaderMaterial({ uniforms, vertexShader: FLAT, fragmentShader: frag, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    m.frustumCulled = false; m.renderOrder = order; return m;
  };
  // the pages on their way in: the front one's lower and upper edge pass, the next one shows in the gap
  const web = { uE: { value: new THREE.Vector4(1, 1, 0, 0) }, tPage: PAGE_T };      // lower end, upper end, the front page's upper edge
  const pages = quad(LANES * W / 2, TOP - 0.004, 0.62, 0, web, /* glsl */`
uniform vec4 uE; uniform sampler2D tPage; varying vec2 v;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.0), f.x), f.y); }
void main() {
  float y = mix(${(TOP - 0.004).toFixed(4)}, 0.62, v.y); if (y < uE.x || y > uE.y) discard;
  float e = mod(y - uE.z, ${PAGE.toFixed(4)}), gap = step(e, 0.012), side = abs(v.x - 0.5) * 2.0;
  vec2 t = vec2(v.x, (e - 0.012) / ${L.toFixed(3)}), m = vec2(v.x * 210.0, t.y * 297.0);                                     // on the page; in mm
  // a light low on the left rakes over it: it bows a little, and its grain and the pressed letters show
  float press = texture2D(tPage, t + vec2(0.0035, -0.0025), 1.0).r - texture2D(tPage, t - vec2(0.0035, -0.0025), 1.0).r, ink = texture2D(tPage, t).r;
  float bow = 0.60 * cos(3.0 * v.x + 0.35 + 0.5 * t.y), grain = noise(m * 5.0) - 0.5 + 0.7 * (noise(m * 1.3) - 0.5);
  vec3 page = mix(vec3(0.985, 0.970, 0.935), ${INK}, ink * (0.93 - 0.10 * noise(m * 3.0))) * (vec3(0.42, 0.43, 0.56) + vec3(0.62, 0.57, 0.47) * clamp(0.62 + 0.42 * bow + 0.10 * grain - 0.34 * press, 0.0, 1.2));
  vec3 c = mix(page, vec3(0.42, 0.42, 0.52), gap) * (1.0 - 0.30 * gap * smoothstep(0.012, 0.0, e));
  c *= mix(0.50, 1.0, smoothstep(${TOP.toFixed(4)}, ${(TOP + 0.034).toFixed(4)}, y)) * (1.0 - 0.10 * side * side * side) * (0.90 + 0.10 * smoothstep(0.0, 0.004, abs(e - 0.012)));
  gl_FragColor = vec4(c, 1.0);
}`, -7);
  const T = { tMap: { value: null } }, plate = quad(PLATE.x, PLATE.b, 0.62, 0, T, `uniform sampler2D tMap; varying vec2 v; void main() { gl_FragColor = texture2D(tMap, vec2(v.x, min(v.y * ${((0.62 - PLATE.b) / (PLATE.t - PLATE.b)).toFixed(4)}, 0.985))); }`, -6);      // above the picture its tubes go on
  // what stands behind the strips
  const M = { tMap: { value: null }, uK: { value: 0 } }, words = quad(0.204, -0.156, -0.020, -0.03, M, 'uniform sampler2D tMap; uniform float uK; varying vec2 v; void main() { gl_FragColor = vec4(vec3(0.86, 0.87, 1.0), texture2D(tMap, v).a * uK); }', -8);
  const machine = new THREE.Group(); machine.add(pages, plate);
  const object = new THREE.Group(); object.name = 'shred'; object.visible = false; const set = new THREE.Group(); set.position.z = -D; set.add(words, machine, strips); object.add(set);

  let fed = 0, clock = 0, start = 0, wait = 1, since = 0, mx = 9, my = 9, mvx = 0, mvy = 0, seen = false, tan = 0.268, asp = 2;
  const hide = (i) => { away[i] = 1; for (let k = 0; k < K; k++) data[(i * K + k) * 4 + 1] = -9; };
  for (let i = 0; i < N; i++) hide(i);
  const page = new Int32Array(LAYERS).fill(-1), out = new Float32Array(LAYERS), fresh = new Uint8Array(LAYERS), OFF = Float32Array.from({ length: LAYERS }, (_, l) => ((l * 5) % LAYERS) / LAYERS * PAGE);

  function sub(h, flow) {
    fed += FEED * h; clock += h;
    if (!start) { if (flow && wait < 0.004) { start = 1e-6; fed = 2 * PAGE - (TOP - SLOT) - OFF[LAYERS - 1]; page.fill(-1); } }      // the waiting page goes in: the front one of the pack
    else if (flow) start = Math.min(start + FEED * h, 9); else if (!live.some(Boolean)) { start = 0; wait = 0.6; }                    // all gone: the next one waits above
    const open = flow && start > 0.06;                                           // the first page has reached the cutters
    for (let l = 0; l < LAYERS; l++) {
      const f = fed + OFF[l], c = Math.floor(f / PAGE); out[l] = f - c * PAGE; fresh[l] = c !== page[l] ? 1 : 0;
      if (fresh[l]) { page[l] = c; const q = c & 1; live[l * 2 + q] = open ? 1 : 0; }
    }
    const h2 = h * h, damp = 1 - DRAG * h;
    for (let i = 0; i < N; i++) {
      const l = LA[i], q = i & 1, inside = (page[l] & 1) === q, anew = inside && fresh[l];
      if (!live[l * 2 + q]) { if (!away[i]) hide(i); continue; }
      if (away[i] && !inside) continue;                                          // fallen out of the picture; it waits for its next page
      const f = inside ? out[l] : 9, o = i * K * 3, x0 = X0[i], z0 = Z0[i], ph = PH[i]; let free = K, lost = true;
      for (let k = 0; k < K; k++) {
        const a = o + k * 3, yIn = SLOT + k * SEG - f;
        if (yIn > SLOT || anew) { pos[a] = x0; pos[a + 1] = yIn; pos[a + 2] = z0; prev[a] = x0; prev[a + 1] = yIn + FEED * h; prev[a + 2] = z0; if (free === K) free = k; lost = false; continue; }
        const x = pos[a], y = pos[a + 1], z = pos[a + 2], low = SLOT - y;
        let vx = (x - prev[a]) * damp, vy = (y - prev[a + 1]) * damp, vz = (z - prev[a + 2]) * damp;
        let ax = 1.5 * Math.sin(17 * y + 2.3 * clock + ph) * low * 3 + x0 * low * 16, ay = -G, az = 1.1 * Math.cos(13 * y - 1.7 * clock + ph * 2) * low * 3 + z0 * low * 60;      // the air under the machine opens the fall
        const dx = x - mx, dy = y - my, r = Math.hypot(dx, dy);
        if (r < REACH) {                                                         // the hand's wind, and its drag on what it touches
          const w = 1 - r / REACH, u = 1 / (r + 1e-4); ax += dx * u * w * w * 26 + (mvx - vx / h) * w * 7; ay += dy * u * w * w * 12 + (mvy - vy / h) * w * 3; az += (z0 >= 0 ? 1 : -1) * w * 3;
        }
        prev[a] = x; prev[a + 1] = y; prev[a + 2] = z;
        let nx = x + vx + ax * h2, ny = y + vy + ay * h2; const nz = z + vz + az * h2, ex = nx - mx, ey = ny - my, e = Math.hypot(ex, ey);
        if (e < HAND) { const m = HAND / (e + 1e-5); nx = mx + ex * m; ny = my + ey * m; prev[a] += (nx - x - vx) * 0.6; }
        pos[a] = nx; pos[a + 1] = ny; pos[a + 2] = nz; if (ny > LOW) lost = false;
      }
      if (lost) { hide(i); continue; }
      away[i] = 0;
      for (let it = 0; it < 3; it++) for (let k = Math.min(free, K - 1) - 1; k >= 0; k--) {        // from the slot down: length, then a little stiffness
        const a = o + k * 3, b = a + 3, held = k + 1 >= free; let dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2]; const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, g = (d - SEG) / d;
        dx *= g; dy *= g; dz *= g; if (held) { pos[a] += dx; pos[a + 1] += dy; pos[a + 2] += dz; } else { pos[a] += dx * 0.5; pos[a + 1] += dy * 0.5; pos[a + 2] += dz * 0.5; pos[b] -= dx * 0.5; pos[b + 1] -= dy * 0.5; pos[b + 2] -= dz * 0.5; }
        if (k + 2 < K && k + 2 <= free) {
          const c = b + 3, ux = pos[c] - pos[a], uy = pos[c + 1] - pos[a + 1], uz = pos[c + 2] - pos[a + 2], e = Math.sqrt(ux * ux + uy * uy + uz * uz) + 1e-9;
          if (e < SEG * 1.86) { const j = (SEG * 1.86 - e) / e * 0.22; pos[a] -= ux * j; pos[a + 1] -= uy * j; pos[a + 2] -= uz * j; if (k + 2 < free) { pos[c] += ux * j; pos[c + 1] += uy * j; pos[c + 2] += uz * j; } }
        }
      }
    }
  }
  const api = {
    object, ready: false, strips: { pos, away, K, N },
    async load(renderer) {
      const t = await picture('shredder'); renderer.initTexture(t); T.tMap.value = t;
      const c = document.createElement('canvas'); c.width = 1500; c.height = 500; const x = c.getContext('2d'); try { await document.fonts.load('300 150px "Hanken Grotesk"'); } catch { /* the fallback face */ }
      x.font = '300 196px "Hanken Grotesk", Arial, sans-serif'; x.textAlign = 'center'; x.fillStyle = '#fff'; x.fillText('Forget', 750, 200); x.fillText('what?', 750, 420);
      const p = document.createElement('canvas'); p.width = 840; p.height = 1188; const y = p.getContext('2d'); y.fillStyle = '#000'; y.fillRect(0, 0, 840, 1188); y.fillStyle = '#fff';
      y.font = '300 232px "Hanken Grotesk", Arial, sans-serif'; ['It can', 'also', 'forget.'].forEach((s, i) => y.fillText(s, 62, 640 + 212 * i)); y.font = '500 27px "Hanken Grotesk", Arial, sans-serif'; if ('letterSpacing' in y) y.letterSpacing = '3px'; y.fillText('PRIVACY', 72, 96); y.textAlign = 'right'; y.fillText('PAGE 1 OF 1', 772, 96);
      const g = new THREE.CanvasTexture(p); g.colorSpace = THREE.NoColorSpace; g.anisotropy = 8; renderer.initTexture(g); PAGE_T.value = g;
      const m = new THREE.CanvasTexture(c); m.colorSpace = THREE.NoColorSpace; m.anisotropy = 4; renderer.initTexture(m); M.tMap.value = m; api.ready = true;
    },
    set({ camera, aspect, drop, pan = 0, fade, free = false }) {
      object.position.copy(camera.position); object.quaternion.copy(camera.quaternion); tan = Math.tan(camera.fov * Math.PI / 360); asp = aspect;
      set.position.y = pan; machine.position.y = (1 - drop) * 0.28; if (!fade) since = 0; M.uK.value = fade * (free ? 1 : Math.max(0, Math.min(1, (since - 1) / 0.6)));
      let end = -9; for (let l = 0; l < LAYERS; l++) if (live[l * 2 + (page[l] & 1)]) end = Math.max(end, SLOT + L - out[l]);
      if (!start) web.uE.value.set(TOP + wait, 9, TOP - 0.012 + wait, 0);           // it waits at the slot, or above the picture
      else web.uE.value.set(Math.max(0, TOP - start), api.flowing ? 9 : end, SLOT + L - out[LAYERS - 1], 0);
    },
    step(dt, { hold = false, flow, at }) {
      const x = at ? at[0] * tan * asp * D : 9, y = at ? at[1] * tan * D - set.position.y : 9; dt = Math.min(dt, 0.06);
      if (!start) { const to = hold || flow ? 0 : 0.6; wait += (to - wait) * (1 - Math.exp(-7 * dt)); if (Math.abs(to - wait) < 0.0008) wait = to; }
      api.flowing = flow && start > 0; if (api.flowing) since += dt;
      if (at && seen && dt > 0) { mvx = Math.max(-2.5, Math.min(2.5, (x - mx) / dt)); mvy = Math.max(-2.5, Math.min(2.5, (y - my) / dt)); } else mvx = mvy = 0;
      const n = Math.max(1, Math.ceil(dt * 90)), sx = seen && at ? mx : x, sy = seen && at ? my : y; seen = !!at;
      for (let i = 1; i <= n; i++) { mx = sx + (x - sx) * i / n; my = sy + (y - sy) * i / n; sub(dt / n, flow); }        // a fast hand still meets every strip on its way
      for (let i = 0; i < N; i++) if (!away[i]) for (let k = 0, a = i * K * 3, b = i * K * 4; k < K; k++, a += 3, b += 4) { data[b] = pos[a]; data[b + 1] = pos[a + 1]; data[b + 2] = pos[a + 2]; }
      nodes.needsUpdate = true;
    },
    /** is anything still coming down? */
    get busy() { return api.flowing || (wait > 0 && wait < 0.6) || away.some((a) => !a); },
  };
  return api;
}
