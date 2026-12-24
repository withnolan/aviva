// wall.js: s04's wall in the sun: limewashed plaster, "4.99 g" painted on it, the shadow of an olive swaying over it, and in
// front of it the cord and its wooden pegs. The plaster, the leaves' shadow and the peg are rendered (work/render/wall.py);
// the live sheets throw their own shadows on it. The sun goes from noon to dusk along the line (`day`).
//
//   const wall = createWall(); scene.add(wall.object, wall.line.group); await wall.load(renderer);
//   wall.set({ pan: [x, y], half: [x, y], text: [halfWidth, opacity], gap, time, day, fade, burn, ground });   // metres on the wall; 0..1
//
// Its frame: the point of the wall in front of the camera, x right, y up; pan is how far the camera has moved along it.
import * as THREE from 'three';
import { picture, surface, shadowedMaterial } from './photo.js';

const flat = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };   // until the picture is here
const PARS = /* glsl */`
uniform sampler2D tPlaster, tLeaves, tText; uniform vec2 uPan, uHalf, uLit; uniform vec3 uText, uSun, uShade, uGroundS; uniform float uTime;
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
  T = mix(T, vec3(0.965, 0.95, 0.925) * mix(1.0, T.g / 0.537, 0.9), 0.96 * ink);
  float leaf = min(olive(w - vec2(0.58, 0.36), 0.0), olive(vec2(mod(w.x - 0.2, 1.7) - 0.85, w.y + 0.36), floor((w.x - 0.2) / 1.7) * 2.4 + 1.0));
  leaf = mix(leaf, 1.0, 0.75 * smoothstep(-0.35, -0.75, n.x) * smoothstep(0.1, 0.5, n.y));                    // calmer behind the headings
  vec3 sh = mix(uShade, vec3(0.64, 0.65, 0.70), 0.7 * ink);                                                  // white paint takes less of the sky's blue
  float s = mix(getShadowMask() * leaf, 1.0, 0.5 * smoothstep(0.74, 0.92, n.y));                              // lighter behind the menu
  vec3 c = sqrt(mix(T * T * sh * sh, T * T * uSun * uSun, s));
  c = 1.0 - (1.0 - c * (1.0 - 0.09 * dot(n, n))) * (1.0 - uLit.y);                                           // burn: eyes that come out of the dark
  c = mix(uGroundS, c, uLit.x);`;
// the light at noon and at dusk, over the plaster as it was photographed in the sun
const NOON = [new THREE.Color(1.03, 1.02, 1.0), new THREE.Color(0.58, 0.61, 0.80)], DUSK = [new THREE.Color(1.05, 0.87, 0.72), new THREE.Color(0.52, 0.48, 0.68)];

// lights.js noon and dusk: where the sun stands
const SUN = [new THREE.Vector3(-0.55, 0.52, 0.65), new THREE.Vector3(0.84, 0.30, 0.45)], _d = new THREE.Vector3();

export function createWall() {
  const canvas = document.createElement('canvas'), text = new THREE.CanvasTexture(canvas); text.anisotropy = 8;
  const U = { tPlaster: { value: flat(215, 137, 106) }, tLeaves: { value: flat(255, 255, 255) }, tText: { value: text }, uPV: { value: new THREE.Matrix4() }, uPan: { value: new THREE.Vector2() }, uHalf: { value: new THREE.Vector2(1, 1) },
    uText: { value: new THREE.Vector3() }, uSun: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uGroundS: { value: new THREE.Color() }, uLit: { value: new THREE.Vector2() }, uTime: { value: 0 } };
  const mat = shadowedMaterial('wall', U, PARS, BODY); mat.depthWrite = false;              // a background: nothing in front of it is ever cut by it
  const object = surface(mat, [[[-2.2, 1.2, 0], [2.2, 1.2, 0]], [[-2.2, -1.2, 0], [2.2, -1.2, 0]]]); object.name = 'wall'; object.visible = false;
  object.geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); object.receiveShadow = true; object.renderOrder = -10;

  const group = new THREE.Group(); group.name = 'line'; group.visible = false;
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.0009, 0.0009, 1, 8, 1), new THREE.MeshStandardMaterial({ color: '#c9b48c', roughness: 0.9 }));
  const wood = new THREE.MeshBasicMaterial({ map: flat(222, 184, 134), alphaTest: 0.5, toneMapped: false, side: THREE.DoubleSide }), clips = [];
  for (let i = 0; i < 8; i++) { const c = new THREE.Mesh(new THREE.PlaneGeometry(0.0134, 0.0536), wood); c.visible = false; clips.push(c); }
  for (const o of [cord, ...clips]) { o.castShadow = true; group.add(o); }
  // stems nearer than the camera: never seen, only their shadows, which fall on the sheets as well
  const stem = new THREE.MeshBasicMaterial({ alphaMap: flat(0, 0, 0), alphaTest: 0.5, colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  const stems = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9).translate(0, -0.45, 0), stem); m.castShadow = true; m.frustumCulled = false; object.add(m); return m; });

  let aspect = 3;
  const api = {
    object, line: { group, cord, clips },
    /** the numerals; again once the font is in */
    draw() {
      const x = canvas.getContext('2d'), fs = 420, font = `300 ${fs}px "Hanken Grotesk", "Helvetica Neue", Arial, sans-serif`, s = '4.99 g'; x.font = font;
      const m = x.measureText(s), up = m.actualBoundingBoxAscent, l = m.actualBoundingBoxLeft; canvas.width = Math.ceil(l + m.actualBoundingBoxRight) + 8; canvas.height = Math.ceil(up + m.actualBoundingBoxDescent) + 8;
      x.font = font; if ('letterSpacing' in x) x.letterSpacing = `${-0.035 * fs}px`; x.fillText(s, l + 4, up + 4); text.dispose(); text.needsUpdate = true; aspect = canvas.width / canvas.height;
    },
    async load(renderer) {
      const T = await Promise.all(['wall-plaster', 'wall-leaves', 'wall-peg', 'wall-sprig'].map(picture));
      T[0].wrapS = T[0].wrapT = THREE.RepeatWrapping; T[2].colorSpace = THREE.SRGBColorSpace;
      for (const t of T) { renderer.initTexture(t); await new Promise((res) => requestAnimationFrame(res)); }
      U.tPlaster.value = T[0]; U.tLeaves.value = T[1]; wood.map = T[2]; stem.alphaMap = T[3];
    },
    set({ pan, half, text: [hw, op], gap, time, day, fade, burn, ground }) {
      U.uPan.value.set(...pan); U.uHalf.value.set(...half); U.uText.value.set(hw, hw / aspect, op); U.uTime.value = time; U.uLit.value.set(fade, burn); U.uGroundS.value.copy(ground).convertLinearToSRGB();
      U.uSun.value.lerpColors(NOON[0], DUSK[0], day); U.uShade.value.lerpColors(NOON[1], DUSK[1], day); wood.color.copy(U.uSun.value).multiplyScalar(0.92);
      // each stem hangs 0.7 m up the sunbeam from the place on the line where its shadow falls
      _d.lerpVectors(SUN[0], SUN[1], day).normalize(); const up = 0.7 / _d.z;
      stems.forEach((m, i) => {
        const x = ((((0.35 + 1.35 * i - pan[0]) % 4.05) + 4.05 + 1.2) % 4.05) - 1.2;
        m.position.set(x, 0.40, gap).addScaledVector(_d, up); m.rotation.z = 0.02 * Math.sin(time * 0.9 + i) + 0.012 * Math.sin(time * 2.1 + 2 * i);
      });
    },
  };
  api.draw();
  return api;
}
