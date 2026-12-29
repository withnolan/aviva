// turn.js: from one set to the next, the page is turned. The last picture of a scene stays on a sheet of paper as large as the window,
// which is taken by its lower right corner and carried off over the next scene; the scroll holds it. The curve and the light are the
// loading screen's (pages.js). On its back there is a line of small print.
//
//   const T = createTurn();
//   T.take(renderer);                     // what was drawn last becomes the printed side
//   T.draw(renderer, t, aspect, line);    // over the frame just drawn: how far it has turned, 0..1; line: its small print
import * as THREE from 'three';
import { smooth, clamp, lerp } from './util.js';

const A = 0.34, D = [-Math.cos(A), Math.sin(A)], TAIL = 2.4;                            // the way it is pulled; how wide the bend is past the tight one
const PARS = /* glsl */`uniform vec2 uHalf; uniform vec4 uCurl; uniform vec3 uTail; varying vec2 vP; varying vec3 vW;`;
const VERT = /* glsl */`${PARS}
void main() {                                                                            // pages.js VERT: u runs from the lifted corner into the page; the page is one high
  vec2 p = position.xy * uHalf, d = uCurl.xy; float s = uCurl.z - dot(p - vec2(uHalf.x, -uHalf.y), d), R = uCurl.w, a = uTail.x, R2 = uTail.y; vec3 w = vec3(p, 0.0);
  if (s > 0.0) {
    float s1 = min(s, R * a), t = s1 / R, b = a + max(0.0, s - R * a) / R2;
    vec2 q = R * vec2(sin(t), 1.0 - cos(t)); if (s > R * a) q += R2 * vec2(sin(b) - sin(a), cos(a) - cos(b));
    w.xy += d * (s - q.x); w.z += q.y;
  }
  vP = p; vW = w; float h = 1.9 - w.z;
  gl_Position = vec4(w.x / uHalf.x * 1.9, w.y * 3.8, (h * 4.05 - 0.4) / 3.95, h);
}`;
const FRAG = /* glsl */`${PARS}
uniform sampler2D tFace, tLine; uniform float uLine;
const vec3 L = vec3(-0.548, 0.518, 0.657);
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
void main() {
  vec2 d = uCurl.xy, uv = vP / uHalf * 0.5 + 0.5; float s = uCurl.z - dot(vP - vec2(uHalf.x, -uHalf.y), d), R = uCurl.w, a = s <= 0.0 ? 0.0 : s < R * uTail.x ? s / R : uTail.x + (s - R * uTail.x) / uTail.y;
  vec3 n = vec3(d * sin(a), cos(a)), V = normalize(vec3(0.0, 0.0, 1.9) - vW), c; float nl = dot(n, L);
  if (dot(n, V) > 0.0) {
    c = texture2D(tFace, uv).rgb;                                                        // the picture: as it was while it lies flat, then as the light takes it
    float k = (0.46 + 0.54 * max(nl, 0.0) / L.z) , gloss = pow(max(dot(normalize(L + V), n), 0.0), 22.0) - pow(max(dot(normalize(L + V), vec3(0.0, 0.0, 1.0)), 0.0), 22.0);
    c = c * mix(1.0, k, smoothstep(0.0, 0.05, s)) + 0.07 * max(gloss, 0.0) * smoothstep(0.0, 0.05, s);
  } else {
    // its back: bare paper; the light comes through, and a breath of the picture with it
    float fine = noise(vP * 640.0) - 0.5, soft = noise(vP * 74.0) + noise(vP * 171.0) - 1.0; vec3 thru = textureLod(tFace, uv, 5.0).rgb;
    float light = 0.54 + 1.05 * max(-nl, 0.0) + 0.10 * max(nl, 0.0);
    c = pow(vec3(1.0, 0.975, 0.925) * light * (1.0 + 0.05 * fine + 0.03 * soft), vec3(0.4545)) * mix(vec3(1.0), 0.55 + 0.45 * thru, 0.20);
    vec2 q = vec2(0.5 - vP.x / 1.2, 0.5 + (vP.y + 0.08) / 0.15); float ink = q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 ? texture2D(tLine, q).r * uLine : 0.0;
    c = mix(c, vec3(0.16, 0.15, 0.20), 0.86 * ink);
  }
  gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;
/** its shadow on what lies underneath */
const SHADOW = /* glsl */`${PARS} uniform vec2 uShade;
void main() {
  float e = uCurl.z - dot(vP - vec2(uHalf.x, -uHalf.y), uCurl.xy); if (e <= 0.0) discard;
  float dark = 1.0 - smoothstep(uShade.x - uShade.y, uShade.x + uShade.y, e), near = exp(-e / 0.05) * smoothstep(0.0, 0.12, uCurl.z);
  gl_FragColor = vec4(0.0, 0.0, 0.0, clamp(dark * 0.55 + near * 0.3, 0.0, 0.8));
}`;

export function createTurn() {
  const U = { uHalf: { value: new THREE.Vector2(1, 0.5) }, uCurl: { value: new THREE.Vector4(D[0], D[1], 0, 1) }, uTail: { value: new THREE.Vector3(1, TAIL, 0) }, uShade: { value: new THREE.Vector2() }, tFace: { value: null }, tLine: { value: null }, uLine: { value: 0 } };
  const cv = document.createElement('canvas'), x = cv.getContext('2d'), line = new THREE.CanvasTexture(cv); cv.width = 1536; cv.height = 192; line.anisotropy = 4; U.tLine.value = line; let said = null;
  const keep = { toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };      // the canvas itself stays opaque
  const page = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 120, 60), new THREE.ShaderMaterial({ side: THREE.DoubleSide, toneMapped: false, transparent: true, blending: THREE.NoBlending, uniforms: U, vertexShader: VERT, fragmentShader: FRAG }));      // 'transparent': drawn after its shadow
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...keep, depthTest: false, depthWrite: false, uniforms: U, vertexShader: `${PARS} void main() { vP = position.xy * uHalf; vW = vec3(vP, 0.0); gl_Position = vec4(position.xy, 0.0, 1.0); }`, fragmentShader: SHADOW }));
  const scene = new THREE.Scene(), camera = new THREE.Camera(); page.frustumCulled = shade.frustumCulled = false; page.renderOrder = 1; scene.add(shade, page);
  let face = null; const _s = new THREE.Vector2();

  return {
    scene, camera,
    get size() { return face ? [face.image.width, face.image.height] : [0, 0]; },
    take(renderer) {
      renderer.getDrawingBufferSize(_s);
      if (!face || face.image.width !== _s.x || face.image.height !== _s.y) {
        if (face) face.dispose(); face = new THREE.FramebufferTexture(_s.x, _s.y); face.minFilter = THREE.LinearMipmapLinearFilter; face.magFilter = THREE.LinearFilter; face.generateMipmaps = true; U.tFace.value = face;
      }
      renderer.copyFramebufferToTexture(face);
      const gl = renderer.getContext(), P = renderer.properties.get(face); gl.bindTexture(gl.TEXTURE_2D, P.__webglTexture); gl.generateMipmap(gl.TEXTURE_2D); renderer.state.reset();      // for the picture that shows through
    },
    draw(renderer, t, aspect, text) {
      if (text !== said) {
        said = text; x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = '400 40px "Hanken Grotesk", "Helvetica Neue", Arial, sans-serif'; if ('letterSpacing' in x) x.letterSpacing = '5px'; x.fillText(text, cv.width / 2, cv.height / 2); line.needsUpdate = true;
      }
      const reach = aspect * -D[0] + D[1], c = (reach + 0.55) * t * t * (1.7 - 0.7 * t), R = lerp(0.34, 0.17, smooth(clamp(t * 2))), a = lerp(0.55, 2.5, smooth(clamp(t * 1.7)));
      U.uHalf.value.set(aspect / 2, 0.5); U.uCurl.value.set(D[0], D[1], c, R); U.uTail.value.x = a; U.uLine.value = smooth(clamp((t - 0.1) / 0.1));
      const k = (-0.548 * D[0] + 0.518 * D[1]) / 0.657; let far = 0, high = 0;              // the light's own way past the curve (pages.js pose)
      for (let i = 1; i <= 40; i++) {
        const q = c * i / 40, s1 = R * a, b = q <= s1 ? q / R : a; let X = R * Math.sin(b), Z = R * (1 - Math.cos(b));
        if (q > s1) { const g = a + (q - s1) / TAIL; X += TAIL * (Math.sin(g) - Math.sin(a)); Z += TAIL * (Math.cos(a) - Math.cos(g)); }
        if (X + k * Z > far) { far = X + k * Z; high = Z; }
      }
      U.uShade.value.set(far, 0.012 + 0.16 * high);
      renderer.clearDepth(); renderer.render(scene, camera);
    },
  };
}
