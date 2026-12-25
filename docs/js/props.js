// props.js: s09 and s10's ground: the ink room.
import * as THREE from 'three';

/** s09 (T19): the ink room's background, a full-screen gradient (ink at the centre, deep ink, then near-black at the
 *  edges) drawn first, over the cleared ground, depth untouched. uK 0 = exactly the flat ground (uGround), 1 = the room. */
export function createInkBackdrop() {
  const material = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uK: { value: 0 }, uGround: { value: new THREE.Color('#1F1B6E') }, uAspect: { value: 1.6 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform float uK, uAspect; uniform vec3 uGround;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 p = (vUv - vec2(0.5, 0.4)) * vec2(uAspect, 1.0); float r = length(p);
        vec3 ink = vec3(0.0137, 0.0116, 0.157), deep = vec3(0.006, 0.0048, 0.0595), black = vec3(0.0018, 0.0015, 0.01);
        vec3 c = mix(ink, deep, smoothstep(0.12, 0.8, r)); c = mix(c, black, smoothstep(0.7, 1.35, r));
        c *= 0.98 + 0.04 * h(floor(gl_FragCoord.xy));
        gl_FragColor = vec4(mix(uGround, c, uK), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false; mesh.renderOrder = -11; mesh.name = 'prop.inkBackdrop';   // first: a set's own backdrop (-10) covers it mesh.visible = false;
  return mesh;
}
