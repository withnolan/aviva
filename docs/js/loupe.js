// loupe.js: s07, what the magnifying glass shows. The page carries the glass itself (a photograph, work/render/loupe.py) and its control
// (interactions.js); the canvas under it draws the paper in the lens: real fibres, a picture that repeats without a seam, and on one spot
// of the sheet the fine print, which lies there in the page too, five times smaller.
import * as THREE from 'three';
import { picture } from './photo.js';

const POWER = 5, TILE = 2.13;                      // how much the lens enlarges; a tile of fibres (3.2 mm), in lens widths

/** the lines of an element, as the page breaks them, drawn for the lens */
function printTexture(el) {
  const k = 3, w = el.offsetWidth, h = el.offsetHeight, c = document.createElement('canvas'), x = c.getContext('2d'), st = getComputedStyle(el), lines = el.innerText.trim().split(/\s*\n\s*/);
  c.width = w * k; c.height = h * k; x.scale(k, k); x.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  lines.forEach((t, i) => x.fillText(t, w / 2, h * (i + 0.5) / lines.length));
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

export function createLoupe() {
  const U = { tFib: { value: null }, tPrint: { value: null }, uBox: { value: new THREE.Vector4() }, uAt: { value: new THREE.Vector2() }, uPrint: { value: new THREE.Vector4(9, 9, 1, 1) } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'uniform vec4 uBox; varying vec2 v; void main() { v = position.xy; gl_Position = vec4(uBox.xy + position.xy * uBox.zw, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
uniform sampler2D tFib, tPrint; uniform vec2 uAt; uniform vec4 uPrint; varying vec2 v;
vec3 fibre(vec2 q, float soft) { return texture2D(tFib, uAt + q * ${(0.5 / TILE).toFixed(4)}, soft).rgb; }
void main() {
  float r = length(v); if (r > 1.0) discard;
  float r2 = r * r, soft = 2.6 * smoothstep(0.62, 1.0, r);                       // toward its edge a lens bends more, loses focus and splits the colours
  vec2 q = v * (1.0 - 0.170 * r2);
  vec3 c = vec3(fibre(v * (1.0 - 0.166 * r2), soft).r, fibre(q, soft).g, fibre(v * (1.0 - 0.174 * r2), soft).b);
  vec2 p = (q - uPrint.xy) / uPrint.zw * 0.5 + 0.5;
  if (max(abs(p.x - 0.5), abs(p.y - 0.5)) < 0.5) {                               // toner melts onto the top of the fibres and misses the gaps between them
    float ink = smoothstep(0.30, 0.55, texture2D(tPrint, p, 1.0 + soft).a + (c.g - 0.72) * 0.34);
    c = mix(c, vec3(0.080, 0.080, 0.115) + 0.14 * c * c, ink * 0.97);
  }
  c *= 1.13 + 0.10 * dot(v, vec2(0.55, -0.60)) - 0.46 * smoothstep(0.70, 1.02, r); // the light it gathers, and the dark ring where it bends away
  gl_FragColor = vec4(c, 1.0);
}` });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); mesh.frustumCulled = false; mesh.renderOrder = 60; mesh.visible = false; mesh.name = 's07.loupe';
  const el = document.getElementById('s07-fine');
  return {
    object: mesh,
    async load(renderer) {
      const t = await picture('fibres'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; renderer.initTexture(t); U.tFib.value = t;
      if (el) { await document.fonts.ready; U.tPrint.value = printTexture(el); renderer.initTexture(U.tPrint.value); }
    },
    /** box: the lens on the screen (px), or null; print: the middle of the fine print (px); size: the canvas (px) */
    set(box, print, { w, h }) {
      mesh.visible = !!(box && U.tFib.value); if (!mesh.visible) return;
      const r = box.width / 2, x = box.left + r, y = box.top + r;
      U.uBox.value.set(x / w * 2 - 1, 1 - y / h * 2, box.width / w, box.width / h);
      U.uAt.value.set(x, -y).multiplyScalar(POWER / (box.width * TILE));
      if (print && el) U.uPrint.value.set((print.x - x) * POWER / r, (y - print.y) * POWER / r, el.offsetWidth / 2 / r, el.offsetHeight / 2 / r);
    },
  };
}
