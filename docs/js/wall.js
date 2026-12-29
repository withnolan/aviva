// wall.js: the wall behind the sheet in s04, s05, s06, s06b and s12, painted in the page's ground colour, with the live sheets' own
// shadows on it. s04: limewashed plaster in the sun, "4.99 g" and, further down, "Selected outputs." painted on it, the shadow of an olive swaying over it, and in front of
// it the cord and its wooden pegs, from noon to dusk; then, as the ground turns blue, a folded blueprint (s05), an office with the
// blinds down (s06), and a sheet of coloured studio paper (s12). The plaster, the leaves' shadow, the stem and the peg are rendered
// (work/render/wall.py).
//
//   const wall = createWall(); scene.add(wall.object, wall.line.group); await wall.load(renderer);
//   wall.set({ tint, pan: [x, y], half: [x, y], text: [halfWidth, opacity], title: [x, y, halfWidth] or null, gap, time, sun, relief, leaf, grid, blind, fade, burn, ground });
//       // pan, half, gap (the sheet to the wall): metres; sun 0 noon, 1 dusk, 2 a plain day, 3 the office, 4 the studio; the rest 0..1
//
// Its frame: the point of the wall in front of the camera, x right, y up; pan is how far the camera has moved along it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { picture, surface, shadowedMaterial } from './photo.js';

const flat = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };   // until the picture is here
const PARS = /* glsl */`
uniform sampler2D tPlaster, tLeaves, tText, tTitle; uniform vec4 uTitle; uniform vec2 uPan, uHalf, uLit; uniform vec3 uText, uSun, uShade, uGroundS, uTint, uSet; uniform float uTime;      // uSet: relief, leaves, grid
/** the olive's shadow: 1 = sun. p: metres from where the branch hangs in; it sways about that point and shivers */
float olive(vec2 p, float ph) {
  float a = 0.014 * sin(uTime * 0.8 + ph) + 0.008 * sin(uTime * 1.9 + 2.0 * ph), c = cos(a), s = sin(a);
  p = mat2(c, s, -s, c) * p; p += 0.0035 * vec2(sin(p.y * 11.0 + uTime * 1.6 + ph), sin(p.x * 13.0 + uTime * 1.2));
  vec2 q = vec2(p.x / 1.2 + 0.5, 1.0 + p.y / 1.2);
  return q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 ? 1.0 : mix(texture2D(tLeaves, q).r, 1.0, smoothstep(0.84, 1.0, q.y));
}`;
const BODY = /* glsl */`
  vec2 w = vS.xy + uPan, n = vS.xy / uHalf;
  // the same square metre twice, a third of a metre apart, through a slow mask: the repeat cannot be seen
  float m = smoothstep(-0.5, 0.5, sin(w.x * 2.1 + 1.3) * sin(w.y * 2.7 + 0.4) + 0.5 * sin(w.x * 4.3 - w.y * 3.1));
  vec3 T = mix(texture2D(tPlaster, w).rgb, texture2D(tPlaster, w + vec2(0.37, 0.61)).rgb, m);
  vec2 q = w / uText.xy * 0.5 + 0.5;                                       // the numerals: white paint, over the plaster's relief
  float ink = q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 ? texture2D(tText, q).a * uText.z : 0.0;
  if (uTitle.z > 0.0) { q = (w - uTitle.xy) / uTitle.zw * 0.5 + 0.5; if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) ink = texture2D(tTitle, q).a; }
  T = uTint * mix(vec3(1.0), T / vec3(0.843, 0.537, 0.416), uSet.x);                            // the plaster's relief under this paint
  if (uSet.z > 0.0) {                                                                       // a blueprint: ruled in white, 10 and 50 mm, and folded
    vec2 px = fwidth(w), g1 = abs(fract(w / 0.01 - 0.5) - 0.5) * 0.01, g2 = abs(fract(w / 0.05 - 0.5) - 0.5) * 0.05;
    float l1 = 1.0 - min(min(g1.x / px.x, g1.y / px.y), 1.0), l2 = 1.0 - min(min(g2.x / px.x, g2.y / px.y), 1.0);
    T = mix(T, vec3(0.86, 0.92, 1.0), uSet.z * max(0.10 * l1, 0.24 * l2));
    vec3 f = vec3(w.x + 0.36, w.x - 0.36, w.y - 0.02); f = 0.16 * exp(-abs(f) / 0.0022) * sign(f) - 0.05 * exp(-abs(f) / 0.05) * sign(f); T *= 1.0 + uSet.z * (f.x + f.y - f.z);
  }
  T = mix(T, vec3(0.965, 0.95, 0.925) * mix(1.0, T.g / max(uTint.g, 0.02), 0.9), 0.96 * ink);
  float leaf = min(olive(w - vec2(0.58, 0.36), 0.0), olive(vec2(mod(w.x - 0.2, 1.7) - 0.85, w.y + 0.36), floor((w.x - 0.2) / 1.7) * 2.4 + 1.0));
  leaf = mix(1.0, leaf, uSet.y);
  leaf = mix(leaf, 1.0, 0.75 * smoothstep(-0.35, -0.75, n.x) * smoothstep(0.1, 0.5, n.y));                    // calmer behind the headings
  vec3 sh = mix(uShade, vec3(0.64, 0.65, 0.70), 0.7 * ink);                                                  // white paint takes less of the sky's blue
  float s = mix(getShadowMask() * leaf, 1.0, 0.5 * uSet.y * smoothstep(0.74, 0.92, n.y));                              // lighter behind the menu
  vec3 c = sqrt(mix(T * T * sh * sh, T * T * uSun * uSun, s));
  c = 1.0 - (1.0 - c * (1.0 - 0.09 * dot(n, n))) * (1.0 - uLit.y);                                           // burn: eyes that come out of the dark
  c = mix(uGroundS, c, uLit.x);`;
// the light (in the sun, in the shade) at noon, at dusk, on a plain day, through the office blinds and in the photographer's studio, over the plaster as it was photographed in the sun
const LIGHT = [[1.03, 1.02, 1.0, 0.58, 0.61, 0.80], [1.05, 0.87, 0.72, 0.52, 0.48, 0.68], [1.04, 1.04, 1.04, 0.66, 0.70, 0.82], [1.12, 1.06, 0.93, 0.74, 0.80, 0.84], [1.05, 1.04, 1.02, 0.80, 0.70, 0.64]].map((c) => [new THREE.Color(...c.slice(0, 3)), new THREE.Color(...c.slice(3))]);
// lights.js noon and dusk: where the sun stands
const SUN = [new THREE.Vector3(-0.55, 0.52, 0.65), new THREE.Vector3(0.84, 0.30, 0.45)], _d = new THREE.Vector3();

export function createWall() {
  const sign = () => { const c = document.createElement('canvas'), t = new THREE.CanvasTexture(c); t.anisotropy = 8; return [c, t]; }, [canvas, text] = sign(), [canvas2, title] = sign();
  const U = { tPlaster: { value: flat(215, 137, 106) }, tLeaves: { value: flat(255, 255, 255) }, tText: { value: text }, tTitle: { value: title }, uTitle: { value: new THREE.Vector4() }, uPV: { value: new THREE.Matrix4() }, uPan: { value: new THREE.Vector2() }, uHalf: { value: new THREE.Vector2(1, 1) },
    uText: { value: new THREE.Vector3() }, uSun: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uTint: { value: new THREE.Color() }, uSet: { value: new THREE.Vector3(1, 1, 0) }, uGroundS: { value: new THREE.Color() }, uLit: { value: new THREE.Vector2() }, uTime: { value: 0 } };
  const mat = shadowedMaterial('wall', U, PARS, BODY); mat.depthWrite = false;              // a background: nothing in front of it is ever cut by it
  const object = surface(mat, [[[-2.2, 1.2, 0], [2.2, 1.2, 0]], [[-2.2, -1.2, 0], [2.2, -1.2, 0]]]); object.name = 'wall'; object.visible = false;
  object.geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); object.receiveShadow = true; object.renderOrder = -10;

  const group = new THREE.Group(); group.name = 'line'; group.visible = false;
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.0009, 0.0009, 1, 8, 1), new THREE.MeshStandardMaterial({ color: '#c9b48c', roughness: 0.9 }));
  const wood = new THREE.MeshBasicMaterial({ map: flat(222, 184, 134), alphaTest: 0.5, toneMapped: false, side: THREE.DoubleSide }), clips = [];
  for (let i = 0; i < 8; i++) { const c = new THREE.Mesh(new THREE.PlaneGeometry(0.0134, 0.0536), wood); c.visible = false; clips.push(c); }
  const gilt = wood.clone(), frame = new THREE.Mesh(new THREE.PlaneGeometry(0.268, 0.356), gilt); frame.visible = false;      // round the last sheet
  for (const o of [cord, ...clips, frame]) { o.castShadow = true; group.add(o); }
  // stems nearer than the camera: never seen, only their shadows, which fall on the sheets as well
  const stem = new THREE.MeshBasicMaterial({ alphaMap: flat(0, 0, 0), alphaTest: 0.5, colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  const stems = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9).translate(0, -0.45, 0), stem); m.castShadow = true; m.frustumCulled = false; object.add(m); return m; });
  // the blinds of s06, up by the window: slats and their frame, seen only as shadows too
  const slat = (w, h, x, y) => new THREE.PlaneGeometry(w, h).translate(x, y, 0), bars = [slat(3, 1.6, 0, 1.19), slat(3, 1.6, 0, -1.19), slat(1.2, 3, 1.24, 0), slat(1.2, 3, -1.24, 0), slat(0.022, 0.8, 0, 0)];
  for (let i = 0; i < 17; i++) bars.push(slat(1.3, 0.0235, 0, -0.376 + 0.047 * i));
  const blinds = new THREE.Mesh(mergeGeometries(bars), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); blinds.castShadow = true; blinds.frustumCulled = false; object.add(blinds);

  let aspect = 3, aspect2 = 2;
  const api = {
    object, line: { group, cord, clips, frame },
    /** the numerals, and the gallery's title in two lines; again once the font is in */
    draw() {
      const x = canvas.getContext('2d'), fs = 420, font = `300 ${fs}px "Hanken Grotesk", "Helvetica Neue", Arial, sans-serif`, s = '4.99 g'; x.font = font;
      const m = x.measureText(s), up = m.actualBoundingBoxAscent, l = m.actualBoundingBoxLeft; canvas.width = Math.ceil(l + m.actualBoundingBoxRight) + 8; canvas.height = Math.ceil(up + m.actualBoundingBoxDescent) + 8;
      x.font = font; if ('letterSpacing' in x) x.letterSpacing = `${-0.035 * fs}px`; x.fillText(s, l + 4, up + 4); text.dispose(); text.needsUpdate = true; aspect = canvas.width / canvas.height;
      const y = canvas2.getContext('2d'), f2 = 190, h2 = document.querySelector('.s04__gal h3'), lines = (h2 ? h2.textContent : '').trim().split(' '); canvas2.width = 720; canvas2.height = Math.ceil(f2 * (0.98 * lines.length + 0.12));
      y.font = `300 ${f2}px "Hanken Grotesk", "Helvetica Neue", Arial, sans-serif`; if ('letterSpacing' in y) y.letterSpacing = `${-0.03 * f2}px`; lines.forEach((l, i) => y.fillText(l, 2, f2 * (0.80 + 0.98 * i))); title.dispose(); title.needsUpdate = true; aspect2 = canvas2.width / canvas2.height;
    },
    async load(renderer) {
      const T = await Promise.all(['wall-plaster', 'wall-leaves', 'wall-peg', 'wall-sprig', 'wall-frame'].map(picture));
      T[0].wrapS = T[0].wrapT = THREE.RepeatWrapping; T[2].colorSpace = T[4].colorSpace = THREE.SRGBColorSpace;
      for (const t of T) { renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); }
      U.tPlaster.value = T[0]; U.tLeaves.value = T[1]; wood.map = T[2]; stem.alphaMap = T[3]; gilt.map = T[4];
    },
    set({ tint, pan, half, text: [hw, op], title: T, gap, time, sun, relief, leaf, grid, blind, fade, burn, ground }) {
      U.uTint.value.copy(tint).convertLinearToSRGB(); U.uSet.value.set(relief, leaf, grid);
      U.uPan.value.set(...pan); U.uHalf.value.set(...half); U.uText.value.set(hw, hw / aspect, op); if (T) U.uTitle.value.set(T[0], T[1], T[2], T[2] / aspect2); else U.uTitle.value.z = 0; U.uTime.value = time; U.uLit.value.set(fade, burn); U.uGroundS.value.copy(ground).convertLinearToSRGB();
      const i = Math.min(3, Math.floor(sun)), a = LIGHT[i], b = LIGHT[i + 1];
      U.uSun.value.lerpColors(a[0], b[0], sun - i); U.uShade.value.lerpColors(a[1], b[1], sun - i); wood.color.copy(U.uSun.value).multiplyScalar(0.92); gilt.color.copy(wood.color);
      // each stem hangs 0.7 m up the sunbeam from the place on the line where its shadow falls
      _d.lerpVectors(SUN[0], SUN[1], Math.min(1, sun)).normalize(); const up = 0.7 / _d.z;
      stems.forEach((m, i) => {
        const x = ((((0.35 + 1.35 * i - pan[0]) % 4.05) + 4.05 + 1.2) % 4.05) - 1.2;
        m.visible = leaf > 0.5; m.position.set(x, 0.40, gap).addScaledVector(_d, up); m.rotation.z = 0.02 * Math.sin(time * 0.9 + i) + 0.012 * Math.sin(time * 2.1 + 2 * i);
      });
      // the blinds come down as s06 opens (lights.js blinds: where that sun stands), a little askew
      blinds.visible = blind > 0.003; _d.set(-0.60, 0.40, 0.69).normalize();
      blinds.position.set(0.16, 0.02 + 1.7 * (1 - blind), 0).addScaledVector(_d, 0.8 / _d.z); blinds.rotation.z = -0.10;
    },
  };
  api.draw();
  return api;
}
