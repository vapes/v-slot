import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from 'three';

/** The pattern repeats after PERIOD units; SIZE texels hold it. */
const PERIOD = 16, SIZE = 512, OCTAVES = 4;

const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Four octaves of value noise, seamless. */
function paint(): Uint8Array {
  const out = new Float32Array(SIZE * SIZE);
  for (let o = 0; o < OCTAVES; o++) {
    const cells = PERIOD << o, step = cells / SIZE, power = 0.5 ** (o + 1);
    const grid = Float32Array.from({ length: cells * cells }, (_, i) => hash((i % cells) + o * 57, Math.floor(i / cells) + o * 113));
    for (let y = 0; y < SIZE; y++) {
      const gy = Math.floor(y * step), fy = y * step - gy, v = fy * fy * (3 - 2 * fy);
      const top = gy * cells, low = ((gy + 1) % cells) * cells;
      for (let x = 0; x < SIZE; x++) {
        const gx = Math.floor(x * step), fx = x * step - gx, u = fx * fx * (3 - 2 * fx), next = (gx + 1) % cells;
        const a = grid[top + gx] + (grid[top + next] - grid[top + gx]) * u;
        const b = grid[low + gx] + (grid[low + next] - grid[low + gx]) * u;
        out[y * SIZE + x] += power * (a + (b - a) * v);
      }
    }
  }
  return Uint8Array.from(out, k => k * 255);
}

let texture: DataTexture | undefined;

/** Uniform of every shader that uses NOISE. */
export function noiseUniform(): { uNoise: { value: DataTexture } } {
  if (!texture) {
    texture = new DataTexture(paint(), SIZE, SIZE, RedFormat);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
  }
  return { uNoise: { value: texture } };
}

/**
 * Shared GLSL noise. `fbm` is one look into a picture painted at the start: four octaves worked out in
 * every pixel of fire, lava and clouds were the most expensive thing on a phone. Needs `noiseUniform()`.
 */
export const NOISE = /* glsl */ `
uniform sampler2D uNoise;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float fbm(vec2 p) { return texture2D(uNoise, p / ${PERIOD.toFixed(1)}).r; }
vec3 fireRamp(float h) {
  return mix(mix(vec3(0.45, 0.03, 0.0), vec3(1.0, 0.27, 0.02), smoothstep(0.0, 0.4, h)),
    mix(vec3(1.0, 0.68, 0.14), vec3(1.0, 0.95, 0.72), smoothstep(0.7, 1.0, h)), smoothstep(0.32, 0.75, h));
}
`;
