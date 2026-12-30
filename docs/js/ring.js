// ring.js: s10, the ring (work/render/ring.py): two blue corners with a stool each, a hall full of paper cranes, a scoreboard in a frame
// of bulbs. The photograph has every light on; a small second picture knows each light's share of it, so either corner's lamp turns up
// and down. Live in it: the cranes on the ropes (paper/crowd.js), the chase of the bulbs, the beams and the cameras in the stands.
//
//   const ring = createRing(system); scene.add(ring.object); await ring.load(renderer);
//   ring.pose('A', out, view);                            // that sheet on its stool, as the stage's screen pose; view: { tan, aspect }
//   ring.set({ view, camera, time, house, a, b, sit, fade, ground, calm });      // sit: [A, B] on its stool, 0..1
//   ring.brush(nx, ny, view);                             // the cursor (-1..1, y up): whoever it touches jumps
//   ring.flash(n);                                        // n cameras go off in the stands
import * as THREE from 'three';
import { picture } from './photo.js';

const DEG = Math.PI / 180, A4H = 0.297;
// ring.py's numbers (metres, the canvas at y = 0, the eye above x = z = 0): the frame as tangents, the eye, the corners, the ropes
const FX = 0.62, FY = 0.29, EYE = 0.60, TILT = 10, CORNER = [0.44, 0.10, -1.65], LEAN = 9, TURN = 14, RX = 0.56, ZB = -1.80, ROPES = [0.13, 0.245, 0.36];
const BOARD = { w: 0.60, h: 0.165, y: 0.625, z: -1.95 }, CARD = { w: 0.36, h: 0.155, y: 0.418, z: -1.90 };
const Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), TILT * DEG), T = new THREE.Vector3(0, -EYE, 0).applyQuaternion(Q);      // the set, seen from the eye

/** who sits on the ropes: [side (-1, 1; 0: the back), rope, along (z, or x at the back), size, how far it looks aside (rad)]; none beside the sheets in the corners, where a neck would go through the paper */
const PERCHES = [
  [-1, 2, -1.50, 0.098, -0.4], [-1, 2, -1.345, 0.094, 0.3], [-1, 2, -1.215, 0.104, -0.7], [-1, 2, -1.075, 0.100, 0.2], [-1, 2, -0.935, 0.102, -0.3],
  [-1, 1, -1.49, 0.088, -0.6], [-1, 1, -1.29, 0.096, 0.4], [-1, 0, -1.43, 0.090, 0.1], [-1, 1, -1.13, 0.098, -0.2],
  [1, 2, -1.47, 0.100, 0.6], [1, 2, -1.30, 0.096, -0.2], [1, 2, -1.18, 0.092, 0.5], [1, 2, -1.03, 0.104, -0.4], [1, 2, -0.92, 0.098, 0.3],
  [1, 1, -1.50, 0.088, 0.3], [1, 1, -1.375, 0.096, -0.6], [1, 1, -1.10, 0.100, 0.2], [1, 0, -1.27, 0.092, -0.2],
  [0, 2, -0.305, 0.086, 0.8], [0, 2, -0.222, 0.080, -0.5], [0, 2, 0.232, 0.084, 0.6], [0, 2, 0.318, 0.088, -0.9], [0, 1, -0.115, 0.086, -0.8], [0, 1, 0.045, 0.080, 0.7], [0, 1, 0.215, 0.086, 0.9], [0, 0, -0.225, 0.084, 0.6],
].map(([side, rope, a, size, aside]) => ({ at: side ? [side * RX, ROPES[rope] + 0.0085, a] : [a, ROPES[rope] + 0.0085 - 0.006 * (1 - (a / RX) ** 2), ZB], yaw: (side ? -side * Math.PI / 2 : 0) + aside, size,
  tone: side ? 0.42 + 0.58 * THREE.MathUtils.smoothstep(-a, 0.9, 1.55) : 0.9 }));
const FLASHES = 6, FOOT = new THREE.Vector3(...CORNER).applyQuaternion(Q).add(T);      // where a sheet stands on its stool, seen from the eye

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D tRing, tMix; uniform vec4 uView; uniform vec3 uK, uGroundS, uFlash[${FLASHES}]; uniform vec2 uSit; varying vec2 t;      // uView: frame tangents, time, fade; uK: house, a, b
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float haze(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
void main() {
  vec2 st = t / vec2(${(2 * FX).toFixed(2)}, ${(2 * FY).toFixed(2)}) + 0.5, v = t / uView.xy; float time = uView.z;
  vec3 c = texture2D(tRing, st).rgb, m = texture2D(tMix, st).rgb; c *= c * dot(m * m, uK);
  // the bulbs round the scoreboard run: this pixel on the board's plane, the nearest bulb, its place in the row
  vec3 r = vec3(t.x, t.y * ${Math.cos(TILT * DEG).toFixed(5)} - ${Math.sin(TILT * DEG).toFixed(5)}, -t.y * ${Math.sin(TILT * DEG).toFixed(5)} - ${Math.cos(TILT * DEG).toFixed(5)}); r *= ${(BOARD.z + 0.015).toFixed(3)} / r.z;
  vec2 b = vec2(r.x, r.y + ${(EYE - BOARD.y).toFixed(3)}), h = vec2(${(BOARD.w / 2 + 0.011).toFixed(3)}, ${(BOARD.h / 2 + 0.011).toFixed(4)}), d = h / vec2(11.0, 3.0), k = floor(b / d + 0.5), e = abs(k) - vec2(11.0, 3.0);
  if (max(e.x, e.y) == 0.0) {
    float n = e.y == 0.0 ? k.x * sign(k.y) : -k.y * sign(k.x) + 14.0; float on = step(0.2, fract((n - floor(time * 5.0)) / 3.0));
    c *= mix(1.0, mix(0.30, 1.15, on), smoothstep(0.0095, 0.006, length(b - k * d)));
  }
  // the two lamps' beams in the haze
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1.0 : 1.0, w = 0.010 + 0.100 * (0.30 - t.y), x = (t.x - s * (0.256 + 0.02 * t.y)) / w;
    vec2 q = t - vec2(s * ${(-FOOT.x / FOOT.z).toFixed(4)}, ${(FOOT.y / -FOOT.z).toFixed(4)}); q *= q; c *= 1.0 - (i == 0 ? uSit.x : uSit.y) * (0.55 * exp(-q.x / 0.0016 - q.y / 0.000018) + 0.35 * exp(-q.x / 0.0024 - q.y / 0.00020));      // the shade under the sheet on its stool
    c += vec3(1.0, 0.82, 0.58) * (i == 0 ? uK.y : uK.z) * exp(-x * x * 1.4) * smoothstep(-0.14, 0.40, t.y) * 0.15 * (0.55 + 0.9 * haze(vec2(t.x * 26.0, t.y * 9.0 + time * 0.22)));
  }
  for (int i = 0; i < ${FLASHES}; i++) { vec2 q = t - uFlash[i].xy; float l = length(q); c += vec3(0.86, 0.92, 1.0) * uFlash[i].z * (exp(-l * l / 0.000014) * 2.2 + 0.16 * exp(-l / 0.012) + 0.5 * exp(-abs(q.y) / 0.0009 - abs(q.x) / 0.016)); }
  c *= (1.0 - 0.5 * smoothstep(0.0, 0.27, t.y) * smoothstep(0.17, 0.42, abs(t.x))) * (1.0 - 0.5 * smoothstep(-0.12, -0.55, v.x) * smoothstep(0.10, 0.52, v.y));      // the top rows sit in the dark, and more so behind the heading
  gl_FragColor = vec4(mix(uGroundS, sqrt(c), uView.w) + (hash(gl_FragCoord.xy) - 0.5) / 150.0, 1.0);
}`;

export function createRing(sys) {
  const U = { tRing: { value: null }, tMix: { value: null }, uView: { value: new THREE.Vector4() }, uK: { value: new THREE.Vector3() }, uSit: { value: new THREE.Vector2() }, uGroundS: { value: new THREE.Color() }, uFlash: { value: Array.from({ length: FLASHES }, () => new THREE.Vector3()) } };
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: U, fragmentShader: FRAG,
    vertexShader: 'uniform vec4 uView; varying vec2 t; void main() { t = position.xy * uView.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }' }));
  plate.name = 'ring.plate'; plate.frustumCulled = false; plate.renderOrder = -10;
  const crowd = sys.createCraneCrowd(PERCHES), object = new THREE.Group(); object.name = 'ring'; object.visible = false; object.add(plate, crowd.object);
  const seen = PERCHES.map((p) => { const c = new THREE.Vector3(p.at[0], p.at[1] + 0.035, p.at[2]).applyQuaternion(Q).add(T); return [c.x / -c.z, c.y / -c.z, 0.052 / -c.z]; });      // each crane's middle and reach, as tangents
  const turn = (y, x) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x * DEG, y * DEG, 0, 'YXZ')), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
  const spot = {};
  for (const [key, s] of [['A', -1], ['B', 1]]) {
    spot[key] = { at: new THREE.Vector3(s * CORNER[0], CORNER[1], CORNER[2]), q: turn(-s * TURN, -LEAN) };                         // the foot of the sheet on its stool
    spot[key + 'out'] = { at: new THREE.Vector3(s * 0.35, 0.004, -1.265), q: turn(-s * 26, -90) };                               // counted out: flat on the canvas
  }
  let quiet = 1.5, seated = false;
  const api = {
    object, crowd, ready: false, boardWindow: { center: new THREE.Vector3(0, BOARD.y, BOARD.z + 0.004), width: BOARD.w, height: BOARD.h }, cardWindow: { center: new THREE.Vector3(0, CARD.y, CARD.z + 0.002), width: CARD.w, height: CARD.h },
    async load(renderer) {
      const T2 = await Promise.all(['ring', 'ring-mix'].map(picture));
      for (const t of T2) { renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); }
      [U.tRing.value, U.tMix.value] = T2; api.ready = true;
    },
    pose(key, out, { tan, aspect }) {
      const S = spot[key]; _p.set(0, A4H / 2, 0).applyQuaternion(S.q).add(S.at).applyQuaternion(Q).add(T); _e.setFromQuaternion(_q.copy(Q).multiply(S.q), 'XYZ'); const d = -_p.z;
      out.x = 50 + 50 * _p.x / d / (tan * aspect); out.y = 50 - 50 * _p.y / d / tan; out.size = 50 * A4H / (tan * d); out.d = d; out.rx = -_e.x / DEG; out.ry = _e.y / DEG; out.rz = _e.z / DEG; return out;
    },
    set({ view, camera, time, house, a, b, sit, fade, ground, calm }) {
      U.uSit.value.fromArray(sit);
      object.position.copy(T).applyMatrix4(camera.matrixWorld); object.quaternion.copy(camera.quaternion).multiply(Q); object.updateMatrixWorld(true);
      U.uView.value.set(view.tan * view.aspect, view.tan, time, fade); U.uK.value.set(house, a, b); U.uGroundS.value.copy(ground).convertLinearToSRGB(); 
      const here = fade > 0.35; if (here && !seated && !calm) crowd.land(); seated = crowd.object.visible = here;
    },
    brush(nx, ny, { tan, aspect }) { seen.forEach(([x, y, r], i) => { if (Math.hypot(nx * tan * aspect - x, ny * tan - y) < r) crowd.startle(i, 0.62 + 0.3 * ((i * 0.618) % 1)); }); },
    /** cameras in the stands: one now and then, many after a vote */
    flash(n) { quiet = Math.min(quiet, 0); api.due = Math.max(api.due || 0, n); },
    update(dt) {
      crowd.update(dt);
      for (const f of U.uFlash.value) f.z = f.z > 0.01 ? f.z * Math.exp(-dt * 16) : 0;
      if ((quiet -= dt) < 0) {
        const f = U.uFlash.value.find((o) => !o.z), s = Math.random() < 0.5 ? -1 : 1;
        if (f) { f.set(s * (0.17 + Math.random() * 0.40), 0.06 + Math.random() * 0.20, 0.6 + Math.random() * 0.4); if (api.due > 0) api.due--; }
        quiet = api.due > 0 ? 0.03 + Math.random() * 0.09 : 1.1 + Math.random() * 2.4;
      }
    },
  };
  return api;
}
