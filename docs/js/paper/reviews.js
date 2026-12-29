// reviews.js: the s09 cast (brief 5.12): six reviewers folded, rolled and glued from paper, in a shallow arc on the stage, the centre left free for
// the sheet. They were modelled and lit in Blender (work/render/cast.py) and their light is baked on, once with their own lamp and once without, so
// they can turn towards the cursor and hop when it is their turn. In front of each stands a tent card, rated by its corners (the shredder's is dog-eared).
//
//   const reviews = system.createReviewSet(); scene.add(reviews.object); await reviews.load(renderer);
//   reviews.object                               // origin: the floor under the sheet; +z toward the camera
//   reviews.lookAt(x, y, z);                     // they turn on springs to face this point (set space); lookAt(null) = rest
//   reviews.focus(i);                            // one quote at a time: reviewer i's lamp up, the others down; -1 = all evenly lit
//   reviews.hit(raycaster);                      // -> the reviewer under the pointer, or -1
//   reviews.update(dt);                          // every frame: the springs
//   reviews.standees[i] = { name, object, light } // object: its group (turns about its base)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { picture } from '../photo.js';

// where each one stands (m), in the order of the quotes and of cast.py
export const REVIEWERS = [
  { name: 'THE PRINTER', x: -0.79 }, { name: 'BISCUIT', x: -0.535 }, { name: 'A NOVELIST', x: -0.285 },
  { name: 'THE SHREDDER', x: 0.275, dogEar: true }, { name: 'AN HB PENCIL', x: 0.505 }, { name: 'THE RECYCLING BIN', x: 0.745 },
];
const DEPTH = -0.5, CURVE = 0.15, SPREAD = 0.75, WARM = new THREE.Color(1.0, 0.9, 0.74);

// the downlight's soft cone: brightest on its axis and near the lamp, fading toward its rim and the floor
const CONE_VERT = 'varying vec3 vL; varying vec3 vN; varying vec3 vV; void main(){ vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }';
const CONE_FRAG = `uniform vec3 uColor; uniform float uK; uniform float uH; varying vec3 vL; varying vec3 vN; varying vec3 vV;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){ float along = clamp((uH * 0.5 - vL.y) / uH, 0.0, 1.0);
  float rim = pow(abs(dot(normalize(vN), normalize(vV))), 1.8);
  float a = rim * (0.25 + 0.75 * (1.0 - along)) * smoothstep(0.0, 0.18, along) * uK;
  a *= 0.94 + 0.12 * h(floor(gl_FragCoord.xy));
  gl_FragColor = vec4(uColor * a, 1.0); }`;
const SKIN_VERT = 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const SKIN_FRAG = 'uniform sampler2D tLit, tDim; uniform float uLit; varying vec2 v; void main(){ vec3 a = texture2D(tLit, v).rgb, b = texture2D(tDim, v).rgb; gl_FragColor = vec4(sqrt(mix(b * b, a * a, uLit)), 1.0); }';

function radial(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, s] of stops) g.addColorStop(o, s); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}

function tentTexture(name, dogEar) {
  // the tent card's face: the reviewer's name in small capitals, a hairline, four crop-mark corners (a dog-ear costs one)
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#f3f1eb'; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(42,41,38,0.7)'; x.lineWidth = 3; const m = 22, k = 30;
  for (const [cx, cy, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
    if (dogEar && sx < 0 && sy > 0) continue;   // the folded corner has no mark
    x.beginPath(); x.moveTo(cx, cy + sy * k); x.lineTo(cx, cy); x.lineTo(cx + sx * k, cy); x.stroke();
  }
  x.fillStyle = '#2a2926'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const say = name.split('').join(String.fromCharCode(8202)), at = (px) => { x.font = `500 ${px}px "Hanken Grotesk", "DM Mono", Arial, sans-serif`; return x.measureText(say).width; };
  at(Math.min(84, 84 * (W - 2 * m - 36) / at(84))); x.fillText(say, W / 2, H / 2 + 4);                          // as large as the card is wide
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class ReviewSet {
  constructor() {
    this.object = new THREE.Group(); this.object.name = 'paper.reviews';
    this._look = null; this.U = { tLit: { value: null }, tDim: { value: null } };
    const pool = radial([[0, 'rgba(255,236,205,0.85)'], [0.35, 'rgba(255,226,190,0.42)'], [0.75, 'rgba(255,215,175,0.08)'], [1, 'rgba(255,210,170,0)']]), shade = radial([[0, 'rgba(8,4,20,0.85)'], [0.45, 'rgba(8,4,20,0.55)'], [1, 'rgba(8,4,20,0)']]);
    const flat = (map, w, d, order, extra) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, ...extra })); m.renderOrder = order; return m; };
    this.standees = REVIEWERS.map((R, i) => {
      const x = R.x, z = DEPTH + CURVE * (x / SPREAD) ** 2, yaw0 = Math.atan2(-x, 1.6 - z), lit = { value: 0.6 };          // face the room's front, a little inward
      const front = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: { ...this.U, uLit: lit }, vertexShader: SKIN_VERT, fragmentShader: SKIN_FRAG, side: THREE.DoubleSide, toneMapped: false }));
      front.userData.index = i; const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw0; g.add(front);
      const under = flat(shade, 0.40, 0.30, 3); under.position.set(x, 0.0010, z - 0.01);
      // the downlight: a cone from the ceiling to the floor, a warm pool on the floor
      const H = 1.5, cone = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.2, H, 40, 1, true), new THREE.ShaderMaterial({
        uniforms: { uColor: { value: WARM.clone() }, uK: { value: 0.3 }, uH: { value: H } }, vertexShader: CONE_VERT, fragmentShader: CONE_FRAG,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      cone.position.set(x, H / 2, z + 0.02); cone.renderOrder = 5;
      const poolM = flat(pool, 0.5, 0.42, 4, { blending: THREE.AdditiveBlending, opacity: 0.3 }); poolM.position.set(x, 0.0012, z + 0.06);
      // the tent card on the floor in front: two leaning faces (an A-frame), the name on the front
      const tw = 0.124, th = 0.062, lean = 0.32;
      const e = th * Math.sin(lean), face = () => new THREE.PlaneGeometry(tw, th).translate(0, th / 2, 0).rotateX(-lean).translate(0, 0, e);
      const tentGeo = mergeGeometries([face(), face().rotateY(Math.PI)]);   // an A-frame: front and back faces meet at the top
      const tent = new THREE.Mesh(tentGeo, new THREE.MeshStandardMaterial({ map: tentTexture(R.name, R.dogEar), roughness: 0.85, side: THREE.DoubleSide }));
      tent.material.onBeforeCompile = (sh) => { sh.uniforms.uLit = lit; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLit;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.93, 0.82) * (0.10 + uLit * 0.30);'); };
      tent.material.customProgramCacheKey = () => 'aviva-tent';
      tent.position.set(x * 0.90, 0, z + 0.27); tent.rotation.y = yaw0;
      if (R.dogEar) {   // the dog-eared corner: a small triangle folded over the face's top right
        const d = 0.022, tri = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(tw / 2, th, 0.0006), new THREE.Vector3(tw / 2 - d, th, 0.0006), new THREE.Vector3(tw / 2, th - d, 0.0006)]);
        tri.computeVertexNormals(); const ear = new THREE.Mesh(tri.rotateX(-lean).translate(0, 0, e), new THREE.MeshStandardMaterial({ color: '#e4e1d9', roughness: 0.9, side: THREE.DoubleSide }));
        tent.add(ear);
      }
      this.object.add(g, under, cone, poolM, tent);
      return { name: R.name, object: g, front, yaw0, yaw: yaw0, vel: 0, k: 9 + i * 1.7, lit, light: 0.6, target: 0.6, y: 0, vy: 0, cone, pool: poolM };
    });
    const foot = flat(shade, 0.34, 0.17, 3); foot.position.set(0, 0.0010, -0.137); this.object.add(foot);      // the sheet stands there (choreo.js s09)
    this._apply();
  }
  async load(renderer) {
    const [lit, dim, buf] = await Promise.all([picture('cast-lit'), picture('cast-dim'), fetch('assets/sets/cast.bin').then((r) => r.arrayBuffer())]);
    // cast.bin: 6 x [points, corners] (uint32); then per figure x, y, z (int16, 1/20 mm), the place in the picture (uint16), the triangles (uint16)
    const n = new Uint32Array(buf, 0, 12); let at = 48;
    this.standees.forEach((s, i) => {
      const [v, t] = [n[i * 2], n[i * 2 + 1]], g = s.front.geometry;
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(buf.slice(at, at + v * 6)), (q) => q / 20000), 3)); at += v * 6;
      g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf.slice(at, at + v * 4)), 2, true)); at += v * 4;
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf.slice(at, at + t * 2)), 1)); at += t * 2; g.computeBoundingSphere();
    });
    for (const t of [lit, dim]) { renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); }
    this.U.tLit.value = lit; this.U.tDim.value = dim;
  }
  _apply() {
    for (const s of this.standees) {
      s.lit.value = 0.02 + 0.98 * s.light;
      s.cone.material.uniforms.uK.value = 0.38 * s.light * s.light; s.cone.visible = s.light > 0.05;   // dimmed cones all but vanish
      s.pool.material.opacity = 0.24 * s.light;
    }
  }
  /** they turn to face this point (springs, no farther than 43 degrees from the front); null: rest */
  lookAt(x, y, z) { this._look = x === null || x === undefined ? null : new THREE.Vector3(x, y, z); return this; }
  /** one quote at a time: reviewer i lit (and off the floor for a moment), the others dimmed; -1 lights all evenly */
  focus(i = -1) { this.standees.forEach((s, j) => { s.target = i < 0 ? 0.6 : j === i ? 1 : 0.12; if (j === i) s.vy = 0.42; }); return this; }
  /** the reviewer under the ray, or -1 */
  hit(raycaster) { const h = raycaster.intersectObjects(this.standees.map((s) => s.front), false)[0]; return h ? h.object.userData.index : -1; }
  update(dt = 1 / 60) {
    for (const s of this.standees) {
      const p = s.object.position; let want = s.yaw0;
      if (this._look) want = THREE.MathUtils.clamp(Math.atan2(this._look.x - p.x, this._look.z - p.z), -0.75, 0.75);
      const a = s.k * s.k * (want - s.yaw) - 2 * s.k * 0.7 * s.vel; s.vel += a * dt; s.yaw += s.vel * dt; s.object.rotation.y = s.yaw;
      if (s.vy || s.y) { s.vy -= 4.6 * dt; s.y += s.vy * dt; if (s.y < 0) { s.y = 0; s.vy = s.vy < -0.12 ? -0.32 * s.vy : 0; } }      // a hop, and a small one after it
      p.y = s.y; s.object.rotation.z = -0.35 * s.y * Math.sign(p.x); s.object.scale.y = 1 + 0.10 * s.vy * (s.y ? 1 : 0);
      s.light += (s.target - s.light) * (1 - Math.exp(-dt * 5));
    }
    this._apply();
    return this;
  }
  dispose() { this.object.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); this.object.removeFromParent(); }
}
