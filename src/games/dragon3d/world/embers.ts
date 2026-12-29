import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import { config, scene3d } from '../config';
import type { WorldUniforms } from './uniforms';

/** Sparks rising over the whole screen (game px space); all motion runs on the GPU. */
export function buildEmbers(u: WorldUniforms, count: number, z: number): Points {
  const { width: W } = config.canvas;
  const { top, height: H } = scene3d.scenery;
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aSeed', new BufferAttribute(seed, 4));
  const points = new Points(g, new ShaderMaterial({
    uniforms: { ...u, uPx: { value: 1 } }, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform float uTime, uPx; varying float vA; varying float vHeat;
      void main() {
        float t = fract(aSeed.z + uTime * (0.03 + 0.07 * aSeed.w));
        float x = aSeed.x * ${W}.0 + sin(uTime * (0.5 + aSeed.w) + aSeed.y * 40.0) * 22.0 * t + t * 30.0;
        vec3 p = vec3(x, -${H - top}.0 + t * ${H}.0 * (0.75 + 0.35 * aSeed.y), ${z.toFixed(1)} + aSeed.w * 160.0);
        vA = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.45, t) * (0.6 + 0.4 * sin(uTime * 9.0 + aSeed.x * 90.0));
        vHeat = 1.0 - t;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (2.2 + 4.5 * aSeed.y * aSeed.y) * uPx;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA, vHeat;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(mix(vec3(1.0, 0.25, 0.04), vec3(1.0, 0.75, 0.3), vHeat) * vA * pow(max(1.0 - d, 0.0), 1.7) * 1.6, 1.0);
      }`,
  }));
  points.frustumCulled = false;
  return points;
}
