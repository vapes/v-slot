import { BufferGeometry, Float32BufferAttribute, Mesh, MirroredRepeatWrapping, NoColorSpace, ShaderMaterial, type Texture, Vector3 } from 'three';
import { scene3d } from '../config';
import { NOISE, noiseUniform } from '../gl/noise';
import type { WorldUniforms } from './uniforms';

const COLS = 60, ROWS = 112;
/** How far the relief continues beyond the screen (mirrored), so camera moves never show an edge. */
const MARGIN = 0.12;

/** Reads the depth map (value = near / distance) into a sampler of distances. */
function depthSampler(tex: Texture): (u: number, v: number) => number {
  const img = tex.image as HTMLImageElement;
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  const at = (x: number, y: number) => data[(Math.min(y, c.height - 1) * c.width + Math.min(x, c.width - 1)) * 4] / 255;
  const mirror = (k: number) => { const m = Math.abs(k) % 2; return m > 1 ? 2 - m : m; };
  return (u, v) => {
    const x = mirror(u) * (c.width - 1), y = mirror(v) * (c.height - 1);
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx, low = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
    return scene3d.scenery.near / Math.max(top * (1 - fy) + low * fy, 0.02);
  };
}

/**
 * The painted scenery as real relief: every point of the picture is pushed
 * along its view ray to the distance of the depth map. From the camera's home
 * it is exactly the original picture; when the camera moves, the castle slides
 * over the moon and the rocks over the mountains. The shader adds life:
 * running lava, flickering windows, clouds, glints on the coins, fire light.
 */
export function buildScenery(u: WorldUniforms, art: Texture, depth: Texture, ray: (u: number, v: number) => Vector3): Mesh {
  const distance = depthSampler(depth);
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= ROWS; j++) {
    for (let i = 0; i <= COLS; i++) {
      const s = -MARGIN + (i / COLS) * (1 + MARGIN * 2), t = -MARGIN + (j / ROWS) * (1 + MARGIN * 2);
      const p = ray(s, t).multiplyScalar(distance(s, t));
      pos.push(p.x, p.y, p.z);
      uv.push(s, t);
      const a = j * (COLS + 1) + i;
      if (i < COLS && j < ROWS) index.push(a, a + COLS + 1, a + 1, a + 1, a + COLS + 1, a + COLS + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);

  art.wrapS = art.wrapT = MirroredRepeatWrapping;
  art.colorSpace = NoColorSpace; // the shader works in display colours, like the picture itself
  art.flipY = false;
  art.needsUpdate = true;
  const mesh = new Mesh(g, new ShaderMaterial({
    uniforms: { ...u, ...noiseUniform(), uArt: { value: art }, uPixel: { value: 1 / (art.image as HTMLImageElement).height } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D uArt;
      uniform float uTime, uNight, uFlash, uPixel;
      ${NOISE}
      /** 1 on lava, fire and lit windows. */
      float heatOf(vec3 c) { return smoothstep(0.18, 0.55, c.r - c.b) * smoothstep(0.42, 0.85, c.r); }
      void main() {
        vec3 base = texture2D(uArt, vUv).rgb;
        float coins = smoothstep(0.80, 0.84, vUv.y);
        float heat = heatOf(base) * (1.0 - coins);
        // lava runs: the hot parts of the picture are dragged by a flowing noise
        vec2 q = vec2(vUv.x * 14.0, vUv.y * 35.0);
        float flow = fbm(q + vec2(0.0, -uTime * 0.55)), swirl = fbm(q * 1.7 + vec2(uTime * 0.2, 5.0));
        vec3 col = mix(base, texture2D(uArt, vUv + (vec2(swirl, flow) - 0.5) * vec2(0.010, 0.012)).rgb, heat);
        col *= 1.0 + heat * (flow - 0.42) * 1.5;
        float glow = smoothstep(0.40, 0.6, vUv.y) * (1.0 - coins);
        col += vec3(0.30, 0.07, 0.01) * glow * smoothstep(0.35, 0.8, fbm(vUv * vec2(5.0, 12.0) + vec2(uTime * 0.07, -uTime * 0.16)));

        // thin clouds drift in front of the moon
        float sky = smoothstep(0.24, 0.12, vUv.y);
        float cloud = smoothstep(0.45, 0.85, fbm(vUv * vec2(4.0, 13.0) + vec2(uTime * 0.03, 0.0) + fbm(vUv * 9.0) * 0.7));
        col = mix(col, vec3(0.32, 0.38, 0.72) * (0.55 + 0.6 * base.b), cloud * sky * 0.45);

        // coins twinkle
        if (coins > 0.0) {
          vec2 cell = floor(vUv * vec2(90.0, 200.0));
          float tw = pow(max(sin(uTime * (1.2 + 2.0 * hash(cell)) + hash(cell + 5.0) * 40.0), 0.0), 24.0) * step(0.8, hash(cell + 9.0));
          col += vec3(1.0, 0.85, 0.5) * tw * coins * smoothstep(0.55, 0.95, base.r) * smoothstep(0.7, 0.0, length(fract(vUv * vec2(90.0, 200.0)) - 0.5)) * 0.9;
        }

        // light of the dragon's fire: edges facing the player's side catch it
        if (uFlash > 0.004) {
          float lum = dot(base, vec3(0.3, 0.5, 0.2));
          float edge = lum - dot(texture2D(uArt, vUv + vec2(-1.5, -2.0) * uPixel).rgb, vec3(0.3, 0.5, 0.2));
          col += vec3(1.0, 0.45, 0.12) * uFlash * (lum * 0.55 + max(edge, 0.0) * 2.2) * smoothstep(0.0, 0.25, vUv.y);
        }

        // Dragon's Nest: cold night, only the embers stay warm
        vec3 cold = vec3(0.20, 0.34, 0.80) * dot(col, vec3(0.35, 0.45, 0.2)) * 1.15;
        col = mix(col, mix(cold, col * 0.75, heat * 0.75), uNight * 0.85);
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}
