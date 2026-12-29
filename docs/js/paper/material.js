// material.js: the aviva paper material (MeshPhysicalMaterial patched with onBeforeCompile) and its helpers:
// the shadow-depth material, the contact-shadow caster and the GPU-pick material. All of them run the same
// deformation, so shadows, contact shadows and pointer hits follow the bent / folded sheet.
//
// Variants:  'slab'    the deformable sheet (geometry.js), all deformations in the vertex shader
//            'crumple' the baked crumple mesh (three morph targets; aRest attribute; AO in vertex colours)
//            'static'  rigid paper objects (the boat): position + normal + aRest
//
// Every sheet owns one uniforms object (makeSheetUniforms). Textures and colours shared by all sheets are the same
// { value } objects from the system, so one change updates every sheet. Materials of the same variant share one
// compiled program (customProgramCacheKey), each with its own uniforms.
import * as THREE from 'three';
import { DEFORM_PARS, DEFORM_VERTEX, VERTEX_VARYINGS, TEAR_PARS, PAPER_FRAG_PARS, MAX_FOLDS } from './glsl.js';
import { PLIES_GLSL } from './plane.js';

const v4 = (x = 0, y = 0, z = 0, w = 0) => new THREE.Vector4(x, y, z, w);   // NB: new Vector4() defaults to w = 1

/* ------------------------------------------------------------------------------------------------ smooth PCF for paper
 * three 0.186's PCF takes 5 taps rotated by interleaved-gradient noise per pixel: on a raking-lit white sheet that
 * shows as a regular dither. The paper gets 16 hardware-PCF taps on a fixed Vogel disk (smooth, no noise). Acne is
 * handled in the shadow map itself (slope-scaled polygon offset that grows with the kernel, see lights.js).
 */
export function paperShadowChunk() {
  const src = THREE.ShaderChunk.shadowmap_pars_fragment;
  const a = src.indexOf('float getShadow( sampler2DShadow shadowMap');
  if (a < 0) return src;
  const end = src.indexOf('return mix( 1.0, shadow, shadowIntensity );', a);
  if (end < 0) return src;
  const close = src.indexOf('}', end);
  const fn = `float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
    float shadow = 1.0;
    shadowCoord.xyz /= shadowCoord.w;
    shadowCoord.z += shadowBias;
    bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
    if ( uShadowK > 0.0 && inFrustum && shadowCoord.z <= 1.0 ) {
      float radius = shadowRadius / shadowMapSize.x;
      float acc = 0.0;
      for ( int i = 0; i < PAPER_SHADOW_TAPS; i ++ ) {
        float r = sqrt( ( float( i ) + 0.5 ) / float( PAPER_SHADOW_TAPS ) ), th = float( i ) * 2.399963229728653;
        acc += texture( shadowMap, vec3( shadowCoord.xy + vec2( cos( th ), sin( th ) ) * r * radius, shadowCoord.z ) );
      }
      shadow = acc / float( PAPER_SHADOW_TAPS );
    }
    return mix( 1.0, shadow, shadowIntensity * uShadowK ) * PAPER_COOKIE;
  `;
  return src.slice(0, a) + '#ifndef PAPER_SHADOW_TAPS\n#define PAPER_SHADOW_TAPS 16\n#endif\n#ifndef PAPER_COOKIE\n#define PAPER_COOKIE 1.0\n#endif\n' + fn + src.slice(close);
}
let SHADOW_CHUNK = null;
const arr4 = (n) => Array.from({ length: n }, () => v4());
export const MAX_CREASES = 8;   // the s06b relief draws 7 (T30); the loops stop at uCreaseN

/** Per-sheet uniforms. `shared` = the system's shared uniform objects (textures, colours). */
export function makeSheetUniforms(shared, size = { w: 0.21, h: 0.297 }) {
  return {
    ...shared,
    uSheet: { value: new THREE.Vector2(size.w, size.h) },
    uHalfThick: { value: 0.00005 }, uDeformEps: { value: 0.0008 },
    uFoldCount: { value: 0 }, uFoldQ: { value: arr4(MAX_FOLDS) }, uFoldA: { value: arr4(MAX_FOLDS) }, uFoldM: { value: arr4(MAX_FOLDS) }, uFoldR: { value: arr4(MAX_FOLDS) },
    uBend: { value: v4() }, uPleat: { value: v4(0.015, 0, 0, 0.05) }, uFlutter: { value: v4(0, 9, 0, 0) }, uCockle: { value: v4(0.00045, 16, 3.7, 0) }, uTape: { value: v4() },
    uFormP: { value: v4(0, 0, 0.12, 0.37) },
    uEdgeP: { value: v4(1.4, 0.18, 0.1, 0.85) },
    uTransP: { value: v4(0.22, 0.35, 0.3, 0) },
    uWatermarkRect: { value: v4(0, -0.04, 0.095, 0.095) },   // square: the logomark canvas is square (1 : sqrt2 trim box 42 x 59 mm, ~66 x 83 mm with its marks; T28b: was 0.075)
    uTorch: { value: v4(0, 0, 0.07, 0) }, uTorchC: { value: new THREE.Color(1.0, 0.84, 0.62).multiplyScalar(0.62) },
    uPaint: { value: shared.uBlank.value }, uPaintP: { value: v4(0, 1, 0.12, 0.92) },
    uOverlay: { value: shared.uBlank.value }, uOverlayP: { value: v4(0, 1, 0, 0) },
    uInkDot: { value: v4(0.072, -0.118, 0.0015, 0) },
    uShow: { value: v4(0, 0, 0.006, 1.9) },
    uCrease: { value: arr4(MAX_CREASES) }, uCreaseN: { value: 0 }, uPlies: { value: new THREE.Vector2() },
    uTear0: { value: v4() }, uTear1: { value: v4() }, uTearFx0: { value: v4(1, 0, 0.0016, 55) }, uTearFx1: { value: v4(1, 0, 0.0016, 55) },
    uPlate: { value: shared.uBlank.value }, uPlateM: { value: new THREE.Matrix4() }, uPlateR: { value: v4(0, 0, 1, 1) }, uPlateK: { value: 0 },
    uGain: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) }, uShadowK: { value: 1 }, uContactK: { value: 1 }, uFacet: { value: 0.5 }, uShift: { value: new THREE.Vector3() }, uRest: { value: v4() },
  };
}

/* ------------------------------------------------------------------------------------------------ fragment snippets */
const FRAG_PARS_EXTRA = /* glsl */`
uniform float uFacet;                                     // crumple: 0 smooth .. 1 faceted shading
uniform sampler2D uOverlay; uniform vec4 uOverlayP;      // decal in sheet uv (graphite map lines etc.): x opacity, y face
uniform vec4 uCrease[${MAX_CREASES}];                     // remembered creases: xy rest normal, z offset (m), w strength (+ groove, - ridge)
uniform int uCreaseN;
#ifdef PAPER_STATIC
uniform vec2 uPlies;                                      // the paper plane: how far its corners are folded in, how far the keel is closed
${PLIES_GLSL}
#endif
`;

// runs right after clipping: face, metres-per-pixel, tear discard
const FRAG_CLIP = /* glsl */`
#if defined(PAPER_CRUMPLE) || defined(PAPER_STATIC)
  float paperFace = gl_FrontFacing ? 1.0 : -1.0;
#else
  float paperFace = vShell > 0.5 ? 1.0 : (vShell < -0.5 ? -1.0 : 0.0);
#endif
float paperPx = max(length(fwidth(vRest)) * 0.7071, 1e-7);      // metres (rest) per pixel
float tearBand = 0.0;
if (uTear0.w != 0.0 || uTear1.w != 0.0) { if (tearKeep(vRest, paperPx, tearBand) < 0.0) discard; }
`;

// albedo: formation mottling, tooth cavity, walls, torn fibres, pencil, ink dot, show-through, the ink front
const FRAG_COLOR = /* glsl */`
vec2 paperUv = vRest / uSheet + 0.5;
vec4 paperForm = texture2D(uFormation, paperUv + uFormP.xy + (paperFace < 0.0 ? vec2(uFormP.w, uFormP.w * 1.618) : vec2(0.0)));
vec2 paperToothUv = vRest / uToothP.x + (paperFace < 0.0 ? uToothP.zw : vec2(0.0));
// two samples at incommensurate scales: the 30 mm tile never visibly repeats across the sheet
vec4 paperTooth = texture2D(uTooth, paperToothUv) * 0.62 + texture2D(uTooth, paperToothUv * 0.7692 + vec2(0.43, 0.19)) * 0.38;
vec4 paperMacroS = vec4(0.5, 0.5, 0.5, 0.5); float paperMacroFade = 0.0;
if (uMacroP.z > 0.0) {
  vec2 muv = vRest / uMacroP.x + (paperFace < 0.0 ? vec2(0.31, 0.57) : vec2(0.0));
  vec2 dm = fwidth(muv) * uMacroP.w;
  paperMacroFade = uMacroP.z * (1.0 - smoothstep(0.8, 3.2, max(dm.x, dm.y)));
  if (paperMacroFade > 0.001) paperMacroS = texture2D(uMacro, muv);
}
vec3 alb = uPaperColor * (1.0 + (paperForm.r - 0.5) * uFormP.z + (paperForm.a - 0.5) * uFormP.z * 0.7);   // formation mottle + fine fill
alb *= 1.0 + (paperTooth.b - 0.5) * 0.05;                                   // micro-shadowing in the tooth valleys
// at macro scale the sheet is white cellulose: a cooler white, shallow cavities, each fibre a touch brighter on its crown
alb = mix(alb, vec3(0.9, 0.915, 0.94) * (1.0 + (paperForm.r - 0.5) * uFormP.z), 0.6 * paperMacroFade);
alb *= 1.0 + ((paperMacroS.b - 0.5) * 0.1 + (paperMacroS.a - 0.5) * 0.08) * paperMacroFade;   // fibre cavities / fibre-to-fibre tone
if (paperFace == 0.0) alb = min(alb * (1.0 + uEdgeP.z), vec3(1.0));          // the cut edge: raw fibres, a touch brighter
#if !defined(PAPER_CRUMPLE) && !defined(PAPER_STATIC)
else {                                                                      // a crisp, slightly brighter rim on the face (~1 px)
  vec2 ad = 0.5 * uSheet - abs(vRest);
  float rim = 1.0 - smoothstep(0.4 * paperPx, 1.3 * paperPx, min(ad.x, ad.y));
  alb = min(alb * (1.0 + uEdgeP.z * 0.5 * rim), vec3(1.0));
}
#endif
alb = mix(alb, min(alb * 1.06 + 0.04, vec3(0.985)), tearBand * uEdgeP.w);    // torn edge: raw, whiter fibres (delaminated, thinner)
// remembered creases: a faint line where the sheet was folded and unfolded
for (int i = 0; i < ${MAX_CREASES}; i++) {
  if (i >= uCreaseN) break;
  if (uCrease[i].w == 0.0) continue;
  float cd = abs(dot(vRest, uCrease[i].xy) - uCrease[i].z);
  alb *= 1.0 - 0.07 * abs(uCrease[i].w) * exp(-pow(cd / max(0.00022, paperPx * 0.8), 2.0));
}
// pencil (graphite density r, impression a: the eraser leaves a ghost)
float paperGraphite = 0.0;
if (uPaintP.x > 0.5 && (uPaintP.y == 0.0 || paperFace * uPaintP.y > 0.5)) {
  vec4 pc = texture2D(uPaint, paperUv);
  paperGraphite = clamp(max(pc.r, uPaintP.z * pc.a), 0.0, 1.0);
  alb = mix(alb, uGraphite, paperGraphite * uPaintP.w);
}
if (uOverlayP.x > 0.0 && (uOverlayP.y == 0.0 || paperFace * uOverlayP.y > 0.5)) {
  vec4 oc = texture2D(uOverlay, paperUv);
  float oa = uOverlayP.z > 0.0 ? pow(oc.a, 1.0 / (1.0 + uOverlayP.z)) : oc.a;   // ink: denser coverage after filtering
  alb = mix(alb, oc.rgb, oa * uOverlayP.x);
}
// the 3 mm ink dot: soaked through (lighter on the verso)
float paperRim; float paperDot = inkDotCover(vRest, paperRim) * (paperFace < 0.0 ? 0.72 : 1.0);
alb = mix(alb, mix(uInkColor, uInkDeep, paperRim * 0.55), paperDot);
// show-through: the floor print seen softly through the sheet when it rests on it (gap-driven, brief 5.2)
if (uShow.x > 0.0) {
  float gap = vPaperWorld.y - uShow.y;
  float contact = 1.0 - smoothstep(0.0, uShow.z, gap);
  if (contact > 0.0) {
    vec2 wuv = (vPaperWorld.xz - uFloorRect.xy) / uFloorRect.zw;
    float lod = clamp(log2(1.0 + max(gap, 0.0) / 0.0004), 0.0, 6.0) + uShow.w;   // seen through fibres: always a little soft
    float ink = textureLod(uFloorPrint, wuv, lod).a;
    float k = uShow.x * 1.75 * mix(0.72, 1.28, paperForm.r) * contact;        // seen through fibres: cloudy, never printed-on
    alb = mix(alb, uShowTint, clamp(ink * k, 0.0, 1.0));
  }
}
diffuseColor.rgb = alb;
`;

const FRAG_ROUGH = /* glsl */`
float roughnessFactor = roughness * (0.94 + 0.12 * paperForm.g);
roughnessFactor = mix(roughnessFactor, 0.62, paperDot * 0.7);
`;

// normal detail: tooth (30 mm tile), macro fibres, the bevelled cut edge, remembered creases
const FRAG_NORMAL = /* glsl */`
#ifdef PAPER_CRUMPLE
// crumpled paper is flat facets between sharp ridges: lean the smooth (interpolated) normal toward the true face normal
{
  vec3 fN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  fN *= dot(fN, normal) < 0.0 ? -1.0 : 1.0;
  normal = normalize(mix(normal, fN, uFacet));
}
#endif
if (paperFace != 0.0) {
  mat3 ptbn = paperTBN(-vViewPosition, normal, vRest);
  vec2 tn = (paperTooth.rg * 2.0 - 1.0) * uToothP.y;
  if (paperMacroFade > 0.001) tn = mix(tn, tn * 0.5, paperMacroFade) + (paperMacroS.rg * 2.0 - 1.0) * uMacroP.y * paperMacroFade;   // the fibres take over from the tooth
  #if !defined(PAPER_CRUMPLE) && !defined(PAPER_STATIC)
  vec2 ad = 0.5 * uSheet - abs(vRest);
  float bw = max(uEdgeP.x * paperPx, 0.00008);
  tn += vec2(sign(vRest.x) * (1.0 - smoothstep(0.0, bw, ad.x)), sign(vRest.y) * (1.0 - smoothstep(0.0, bw, ad.y))) * uEdgeP.y;
  #endif
  for (int i = 0; i < ${MAX_CREASES}; i++) {
    if (i >= uCreaseN) break;
    if (uCrease[i].w == 0.0) continue;
    float cs = dot(vRest, uCrease[i].xy) - uCrease[i].z, w = max(0.00035, paperPx * 1.2);   // w > 0 a groove (valley), < 0 a ridge
    tn += uCrease[i].xy * (-cs / w) * exp(-pow(cs / w, 2.0)) * 0.9 * uCrease[i].w;
  }
  normal = normalize(ptbn * vec3(tn, 1.0));
}
#if !defined(PAPER_CRUMPLE) && !defined(PAPER_STATIC)
else {
  // the 0.1 mm cut edge: light that enters the lit face scatters out of the cut, so the edge shades like the face the
  // key light falls on (tilted a little outward): a crisp, bright hairline from any side, and at edge-on (s02)
  vec3 fn = normalize(vPaperFaceN);
  vec3 kv = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);
  float ks = dot(fn, kv); fn *= ks < 0.0 ? -1.0 : 1.0;
  normal = normalize(normal * 0.45 + fn * 0.9);
}
#endif
`;

const FRAG_PHYS = /* glsl */`
material.roughness = mix(material.roughness, 0.4, paperGraphite * 0.85);
material.specularColor = mix(material.specularColor, vec3(0.11), paperGraphite);
material.specularColorBlended = mix(material.specularColorBlended, vec3(0.11), paperGraphite);
`;

// light through the paper: warm, cloudy (formation-modulated), not shadowed by the sheet itself
const FRAG_TRANS = /* glsl */`
// the torch (s06, T28): a small warm lamp held right behind the sheet at the cursor (uTorch: xy rest m, z radius m,
// w amount). Under it the sheet reads back-lit, as paper does held up to a bulb: the formation's flocs show as soft
// darker, warmer clouds, the watermark (thinner paper) as brighter lines, and the eye adapts to the glow (the room-lit
// front dims a little inside the spot, so the light coming through has room to show). Outside the circle: no change.
float torchM = 0.0, torchCore = 0.0;
if (uTorch.w > 0.0) {
  float td = distance(vRest, uTorch.xy) / max(uTorch.z, 1e-4);
  torchM = uTorch.w * pow(1.0 + 3.0 * td * td, -1.5) * (1.0 - smoothstep(0.5, 1.0, td));   // a bulb's falloff, 0 at r
  torchCore = uTorch.w * exp(-20.0 * td * td);                                            // and its hot spot (1/e at 0.22 r)
}
if (uTransP.x > 0.0 || torchM > 0.0) {
  float wm = 0.0; bool wmIn = false;
  vec2 wuv = (vRest - uWatermarkRect.xy) / uWatermarkRect.zw + 0.5;
  if (max(uTransP.w, torchM) > 0.0) {
    wmIn = wuv.x > 0.0 && wuv.y > 0.0 && wuv.x < 1.0 && wuv.y < 1.0;
    if (wmIn) wm = texture2D(uWatermark, wuv).a;
  }
  float block = 1.0 - 0.9 * clamp(max(paperDot, paperGraphite * 0.6), 0.0, 1.0);
  if (uTransP.x > 0.0) {
    float thick = mix(0.82, 1.18, paperForm.b) * (1.0 - 0.5 * uTransP.w * wm);
    #ifdef PAPER_STATIC
    if (uPlies.x > 0.0) thick *= mix(1.0, planePlies(vRest, paperPx, uPlies.y), uPlies.x);      // n layers let through 1 / n of the light
    #endif
    vec3 Nb = -normal, tr = vec3(0.0);
    #if NUM_DIR_LIGHTS > 0
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
      vec3 L = directionalLights[i].direction; float b = saturate(dot(Nb, L));
      tr += directionalLights[i].color * b * (1.0 + uTransP.y * pow(saturate(dot(geometryViewDir, -L)), 8.0) * 3.0);
    }
    #endif
    #if NUM_SPOT_LIGHTS > 0
    for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
      IncidentLight il; getSpotLightInfo(spotLights[i], geometryPosition, il);
      float b = saturate(dot(Nb, il.direction)); if (i == 0) b *= paperCookie(vPaperWorld);     // the key through the window bars
      tr += il.color * b * (1.0 + uTransP.y * pow(saturate(dot(geometryViewDir, -il.direction)), 8.0) * 3.0);
    }
    #endif
    #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
    tr += getIBLIrradiance(Nb) * uTransP.z;
    #endif
    reflectedLight.indirectDiffuse += tr * (uTransP.x / thick) * uTransTint * material.diffuseColor * block * RECIPROCAL_PI;
  }
  if (torchM > 0.0) {
    float adapt = 1.0 - 0.55 * torchM;   // T28b: 0.42 -> 0.55, so the warm pool sits lower and the watermark's lines stand out
    reflectedLight.directDiffuse *= adapt; reflectedLight.indirectDiffuse *= adapt;
    reflectedLight.directSpecular *= adapt; reflectedLight.indirectSpecular *= adapt;
    // optical thickness under the lamp (1 = mean): the flocs (softened), a gentle larger cloud, and the watermark:
    // thinner along its wire lines, a little thicker just beside them (the fibres the wire pushed aside)
    float floc = texture2D(uFormation, paperUv + uFormP.xy, 1.5).b;
    float cloud = texture2D(uFormation, paperUv * 0.37 + uFormP.xy + vec2(0.29, 0.61), 1.0).b;
    float wmRim = wmIn ? max(0.0, texture2D(uWatermark, wuv, 2.2).a - wm) : 0.0;
    float tt = (1.0 + 0.8 * (floc - 0.5) + 0.6 * (cloud - 0.5)) * (1.0 - 0.55 * wm + 0.5 * wmRim);
    vec3 through = exp(-2.2 * (tt - 1.0) * vec3(0.8, 1.0, 1.35));   // Beer-Lambert: thicker paper is darker and warmer
    reflectedLight.indirectDiffuse += uTorchC * through * ((torchM + 0.75 * torchCore) * block) * uTransTint * material.diffuseColor;
  }
}
`;

// macro: light scattered inside the translucent fibres fills their shadows (a soft, shadowless term, macro only)
const FRAG_MACRO_FILL = /* glsl */`
// s13b: what the sunny floor (the window's pool on it) throws back up
if (uBin.w > 0.0) {
  vec2 q = vPaperWorld.xz - uCookO.xy, ab = vec2(dot(uCookM.xy, q), dot(uCookM.zw, q)), s = vec2(0.05, 0.27), e = smoothstep(-s, s, ab) * smoothstep(-s, s, 1.0 - ab);
  reflectedLight.indirectDiffuse += material.diffuseColor * vec3(1.0, 0.62, 0.38) * (0.42 * e.x * e.y * (0.62 - 0.38 * inverseTransformDirection(normal, viewMatrix).y) * exp(-1.6 * vPaperWorld.y));
}
if (paperMacroFade > 0.001) reflectedLight.indirectDiffuse += material.diffuseColor * (0.22 * paperMacroFade) * vec3(0.96, 0.98, 1.0);
`;
const FRAG_AO = /* glsl */`
#ifdef PAPER_CRUMPLE
  float paperAO = gl_FrontFacing ? vColor.r : vColor.g;
  paperAO = clamp(paperAO, 0.0, 1.0);
  reflectedLight.indirectDiffuse *= paperAO * paperAO;
  reflectedLight.directDiffuse *= mix(1.0, paperAO, 0.55);
  reflectedLight.indirectSpecular *= paperAO;
#endif
`;

// s03 dark mode (T10): under UV the sheet's optical brighteners glow one cool blue-white, scaled by its albedo, so
// graphite (and ink) stay dark; a fine dither grain (#48), never a colour ramp
const FRAG_UV = /* glsl */`
if (uUV.x > 0.0) {
  float uvA = clamp(dot(diffuseColor.rgb, vec3(0.3333)), 0.0, 1.0);
  float uvG = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
  vec3 uvGlow = uUV.yzw * uvA * uvA * uvA * (0.93 + 0.14 * uvG);
  outgoingLight = mix(outgoingLight, uvGlow, uUV.x);
}
`;
/* ------------------------------------------------------------------------------------------------ vertex snippets */
const VERT_SLAB = /* glsl */`
${DEFORM_VERTEX}
vPaperFaceN = normalize(normalMatrix * paperN);
vec3 objectNormal = paperNormal;
#ifdef USE_TANGENT
  vec3 objectTangent = vec3(1.0, 0.0, 0.0);
#endif
`;
const VERT_CRUMPLE_PARS = /* glsl */`
attribute vec2 aRest;
varying vec2 vRest; varying float vShell; varying vec3 vPaperWorld; varying vec3 vPaperFaceN;
uniform vec2 uSheet;
`;

function patchVertex(shader, variant) {
  let vs = shader.vertexShader;
  if (variant === 'slab') {
    vs = vs.replace('#include <common>', '#include <common>\n' + VERTEX_VARYINGS + 'varying vec3 vPaperFaceN;\n' + DEFORM_PARS)
      .replace('#include <beginnormal_vertex>', VERT_SLAB)
      .replace('#include <begin_vertex>', 'vec3 transformed = paperPos;\nvPlate = uPlateM * vec4(transformed, 1.0);')
      .replace('#include <common>', '#include <common>\nuniform mat4 uPlateM; varying vec4 vPlate;');
  } else {
    vs = vs.replace('#include <common>', '#include <common>\n' + VERT_CRUMPLE_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = aRest; vShell = 1.0; vPaperFaceN = vec3(0.0, 0.0, 1.0); vPlate = vec4(0.0, 0.0, 0.0, 1.0);')
      .replace('#include <common>', '#include <common>\nvarying vec4 vPlate;');
  }
  vs = vs.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n#ifdef USE_INSTANCING\nvPaperWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvPaperWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
  shader.vertexShader = vs;
}

function patchFragment(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + PAPER_FRAG_PARS + FRAG_PARS_EXTRA)
    .replace('#include <shadowmap_pars_fragment>', SHADOW_CHUNK || (SHADOW_CHUNK = paperShadowChunk()))
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + FRAG_CLIP)
    .replace('#include <color_fragment>', FRAG_COLOR)
    .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
    .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + FRAG_PHYS)
    .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG_TRANS + FRAG_MACRO_FILL)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + FRAG_AO)
    .replace('#include <opaque_fragment>', 'outgoingLight *= uGain * uTint;\n' + FRAG_UV + '#include <opaque_fragment>')
    .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (uPlateK > 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, texture2D(uPlate, (vPlate.xy / vPlate.w * 0.5 + 0.5 - uPlateR.xy) / uPlateR.zw).rgb, uPlateK);');
}

/**
 * The paper material.
 * @param {object} uniforms makeSheetUniforms(...) result (per sheet)
 * @param {object} opt { variant: 'slab'|'crumple'|'static', color, roughness, sheen }
 */
export function createPaperMaterial(uniforms, { variant = 'slab', roughness = 0.9, sheen = 0.8, sheenRoughness = 0.62, specularIntensity = 0.3, instanced = false, shadowTaps = 16 } = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness, metalness: 0, ior: 1.45, specularIntensity,
    sheen, sheenColor: new THREE.Color(0.22, 0.215, 0.2), sheenRoughness,
    side: variant === 'slab' ? THREE.FrontSide : THREE.DoubleSide,
    vertexColors: variant === 'crumple',
  });
  if (variant === 'crumple') mat.defines = { PAPER_CRUMPLE: '' };
  if (variant === 'static') mat.defines = { PAPER_STATIC: '' };
  if (instanced) mat.defines = { ...(mat.defines || {}), PAPER_INSTANCED: '' };
  mat.defines = { ...(mat.defines || {}), PAPER_COOKIE: 'paperCookie( vPaperWorld )' };
  // the PCF kernel: 16 taps by default; a hero object whose soft self-shadows fill the screen (the letters) takes more
  const taps = Math.max(4, Math.min(64, Math.round(shadowTaps)));
  if (taps !== 16) mat.defines = { ...(mat.defines || {}), PAPER_SHADOW_TAPS: String(taps) };
  mat.userData.uniforms = uniforms; mat.userData.variant = variant;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    patchVertex(shader, variant);
    patchFragment(shader);
    mat.userData.shader = shader;
  };
  mat.customProgramCacheKey = () => 'aviva-paper-' + variant + (instanced ? '-inst' : '') + (taps !== 16 ? '-t' + taps : '') + '-v8';
  return mat;
}

/* ------------------------------------------------------------------------------------------------ shadow depth */
const DEPTH_FRAG_DISCARD = /* glsl */`
  float pxm_ = max(length(fwidth(vRest)) * 0.7071, 1e-7); float band_ = 0.0;
  if ((uTear0.w != 0.0 || uTear1.w != 0.0) && tearKeep(vRest, pxm_, band_) < 0.0) discard;
`;
export function createPaperDepthMaterial(uniforms, variant = 'slab', { instanced = false } = {}) {
  // slope-scaled offset: no self-shadow acne on a sheet lit at a raking angle
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking, side: variant === 'slab' ? THREE.FrontSide : THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2.0, polygonOffsetUnits: 3.0 });
  if (instanced) m.defines = { PAPER_INSTANCED: '' };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    if (variant === 'slab') {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERTEX_VARYINGS + DEFORM_PARS)
        .replace('#include <begin_vertex>', DEFORM_VERTEX + '\nvec3 transformed = paperPos;')
        .replace('#include <beginnormal_vertex>', '');
    } else {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT_CRUMPLE_PARS)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = aRest;');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRest;\n' + TEAR_PARS)
      .replace('void main() {', 'void main() {\n' + DEPTH_FRAG_DISCARD);
  };
  m.customProgramCacheKey = () => 'aviva-paper-depth-' + variant + (instanced ? '-inst' : '') + '-v3';
  return m;
}

/* ------------------------------------------------------------------------------------------------ contact-shadow caster */
// Projects the sheet straight onto the receiver's shadow map (the floor, or the wall behind a floating sheet: contact.js),
// sheared along the key light so a floating sheet's shadow slides away from the light. Writes R = contact term (only very near the floor), G = soft term (fades with height).
// MAX blending: overlapping layers never darken beyond one sheet.
const CASTER_VERT_COMMON = /* glsl */`
uniform vec4 uCS;        // xy: centre (world xz), z: half extent (m), w: floor height (world y)
uniform mat4 uCSMat;     // world -> the receiver: xy in its plane (m), z the height above it
uniform vec4 uCSR;       // x: half extent of the receiver's window (m), y: 1 = the wall
uniform vec4 uCSShear;   // xy: shear (dx/dh, dz/dh) toward away-from-light, z: contact falloff (m), w: mid falloff (m)
uniform vec4 uCSRange;   // x: max height, y: soft falloff, z: soft rise, w: mid rise (m)
varying float vH;
vec4 casterClip(vec3 wp) {
  vec3 r = (uCSMat * vec4(wp, 1.0)).xyz;
  float h = max(r.z, 0.0); vH = h;
  vec2 c = (r.xy + uCSShear.xy * h) / uCSR.x;
  return vec4(c.x, -c.y, 0.0, 1.0);
}
`;
const CASTER_FRAG = /* glsl */`
precision highp float;
uniform vec4 uCSShear; uniform vec4 uCSRange; varying float vH; varying vec2 vRest;
uniform float uContactK;   // per sheet: the contact and mid lobes (the hero letters' landing bloom); the soft lobe stays
${TEAR_PARS}
void main() {
  float pxm_ = max(length(fwidth(vRest)) * 0.7071, 1e-7); float band_ = 0.0;
  if ((uTear0.w != 0.0 || uTear1.w != 0.0) && tearKeep(vRest, pxm_, band_) < 0.0) discard;
  float fade = 1.0 - smoothstep(uCSRange.x * 0.6, uCSRange.x, vH);
  float c = exp(-vH / uCSShear.z);                                         // contact: only within a few mm
  float m = exp(-vH / uCSShear.w) * (1.0 - exp(-vH / uCSRange.w));        // mid: a sheet a few mm .. cm up
  float s = exp(-vH / uCSRange.y) * (1.0 - exp(-vH / uCSRange.z)) * fade; // soft: a sheet in the air
  gl_FragColor = vec4(c * uContactK, m * uContactK, s, 1.0);
}`;

export function createCasterMaterial(uniforms, csUniforms, variant = 'slab', { instanced = false } = {}) {
  const vs = variant === 'slab'
    ? /* glsl */`${instanced ? '#define PAPER_INSTANCED\n' : ''}${VERTEX_VARYINGS}${DEFORM_PARS}${CASTER_VERT_COMMON}
void main() {
  ${DEFORM_VERTEX}
  #ifdef USE_INSTANCING
  gl_Position = casterClip((modelMatrix * instanceMatrix * vec4(paperPos, 1.0)).xyz);
  #else
  gl_Position = casterClip((modelMatrix * vec4(paperPos, 1.0)).xyz);
  #endif
}`
    : /* glsl */`#include <common>
#include <morphtarget_pars_vertex>
attribute vec2 aRest; varying vec2 vRest;
${CASTER_VERT_COMMON}
void main() {
  #include <begin_vertex>
  #include <morphtarget_vertex>
  vRest = aRest;
  gl_Position = casterClip((modelMatrix * vec4(transformed, 1.0)).xyz);
}`;
  const m = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, ...csUniforms }, vertexShader: vs, fragmentShader: CASTER_FRAG,
    depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.MaxEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  });
  m.extensions = { derivatives: true };
  return m;
}

/** contact-shadow caster for a rigid mesh (no deformation, no tear): the stack's block, props */
export function createStaticCasterMaterial(csUniforms) {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...csUniforms },
    vertexShader: /* glsl */`${CASTER_VERT_COMMON}
void main() {
  #ifdef USE_INSTANCING
  gl_Position = casterClip((modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz);
  #else
  gl_Position = casterClip((modelMatrix * vec4(position, 1.0)).xyz);
  #endif
}`,
    fragmentShader: /* glsl */`
precision highp float;
uniform vec4 uCSShear; uniform vec4 uCSRange; varying float vH;
void main() {
  float fade = 1.0 - smoothstep(uCSRange.x * 0.6, uCSRange.x, vH);
  float c = exp(-vH / uCSShear.z), m = exp(-vH / uCSShear.w) * (1.0 - exp(-vH / uCSRange.w)), s = exp(-vH / uCSRange.y) * (1.0 - exp(-vH / uCSRange.z)) * fade;
  gl_FragColor = vec4(c, m, s, 1.0);
}`,
    depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.MaxEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  });
  return m;
}

/* ------------------------------------------------------------------------------------------------ GPU picking */
// Writes the rest-space uv as 12-bit pairs in RGBA8: R = u >> 4, G = v >> 4, B = (u & 15) << 4 | (v & 15); A = 255 front / 128 back.
const PICK_FRAG = /* glsl */`
precision highp float;
varying vec2 vRest; varying float vSide; uniform vec2 uSheet;
${TEAR_PARS}
void main() {
  float pxm_ = max(length(fwidth(vRest)) * 0.7071, 1e-7); float band_ = 0.0;
  if ((uTear0.w != 0.0 || uTear1.w != 0.0) && tearKeep(vRest, pxm_, band_) < 0.0) discard;
  float side = vSide;
  #ifdef PAPER_CRUMPLE
  side = gl_FrontFacing ? 1.0 : -1.0;
  #endif
  if (side == 0.0) discard;
  vec2 q = floor(clamp(vRest / uSheet + 0.5, 0.0, 1.0) * 4095.0 + 0.5);
  float uh = floor(q.x / 16.0), vh = floor(q.y / 16.0), ul = q.x - uh * 16.0, vl = q.y - vh * 16.0;
  gl_FragColor = vec4(uh, vh, ul * 16.0 + vl, side > 0.0 ? 255.0 : 128.0) / 255.0;
}`;
export function createPickMaterial(uniforms, variant = 'slab') {
  const vs = variant === 'slab'
    ? /* glsl */`${VERTEX_VARYINGS}${DEFORM_PARS}
varying float vSide;
void main() {
  ${DEFORM_VERTEX}
  vSide = aShell.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(paperPos, 1.0);
}`
    : /* glsl */`#include <common>
#include <morphtarget_pars_vertex>
attribute vec2 aRest; varying vec2 vRest; varying float vSide;
void main() {
  #include <begin_vertex>
  #include <morphtarget_vertex>
  vRest = aRest; vSide = 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
}`;
  const m = new THREE.ShaderMaterial({ uniforms, vertexShader: vs, fragmentShader: PICK_FRAG, side: variant === 'slab' ? THREE.FrontSide : THREE.DoubleSide });
  if (variant !== 'slab') m.defines = { PAPER_CRUMPLE: '' };
  return m;
}
