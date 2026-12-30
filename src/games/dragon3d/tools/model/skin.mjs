import sharp from 'sharp';
import { membrane, WING_AT, WING_FROM, wingHeight } from './membrane.mjs';
import { both, clamp, dent, mix, pixel, ramp, raw, smooth } from './paint.mjs';
import { PATCH_AT } from './parts.mjs';

/** Rows below 1024 hold the sculpted parts and the wing membrane (`membrane.mjs`); px of the 1024 px wide atlas. */
export const SIZE = { w: 2048, h: 3072 };
export const PART_AT = { head: [0, 1024, 512], jaw: [512, 1024, 256], paw: [768, 1024, 256], arm: [0, 660, 256], strut: [258, 660, 104] }; // x, y, size
const onJaw = (x, y) => x > 340 && x < 480 && y > 300 && y < 556;
/** Neck and body: the 2D dragon has small round scales there; rows run along x, the back is at the bottom. */
const onNeck = (x, y) => x < 392 && y > 392 && y < 592;
const onBody = (x, y) => x < 470 && y < 392 && !(x > 340 && y > 296);
const inPaws = (x, y) => (x > 470 && x < 810 && y > 180 && y < 440) || (x > 775 && y < 105) || (x > 820 && y > 780 && y < 925);

const HORN = [[46, 16, 12], [112, 48, 26], [176, 98, 48], [232, 172, 98]];
const CLAW = [[84, 38, 18], [176, 104, 44], [236, 184, 96], [255, 232, 170]];
const FIRE = [[150, 26, 4], [240, 96, 10], [255, 190, 50], [255, 244, 170]];
const BACK = [[92, 14, 74], [158, 14, 34], [204, 34, 14]];

/** Scales deepen the colour between them and catch light on top. */
const shade = (c, s, k = 1) => c.map((v, i) => v * (1 - k + k * ([0.5, 0.34, 0.4][i] + [0.85, 0.95, 0.9][i] * s)));

/** teal model → the 2D game's dragon: colour, glow, normal and roughness map of the bigger atlas. */
export async function paintSkin(diffusePng, normalPng, reliefPath, partsDir) {
  const [src, nrm, relief] = await Promise.all([raw(diffusePng, 4), raw(normalPng, 3), raw(reliefPath, 1)]);
  const { w, h } = SIZE, K = w / 1024;
  const color = Buffer.alloc(w * h * 4), glow = Buffer.alloc(w * h * 3), bump = Buffer.alloc(w * h * 3), gloss = Buffer.alloc(w * h * 3);
  const put = (x, y, c, a, g, n, rough, solid = 255) => {
    const i = y * w + x;
    color.set([...c.map(clamp), a], i * 4); glow.set(g.map(clamp), i * 3); bump.set(n.map(clamp), i * 3); gloss.set([solid, clamp(rough * 255), 0], i * 3);
  };
  const layer = (n) => (x, y) => relief.data[((n * w + Math.min(w - 1, Math.max(0, y))) * w + Math.min(w - 1, Math.max(0, x))) * relief.c] / 255;
  const [big, small, light] = [0, 1, 2].map(layer); // see relief.py
  const flat = [128, 128, 255];

  /** One place of the original atlas (x, y in its px; X, Y in ours). */
  const body = (x, y, X, Y) => {
    const old = pixel(src, x * src.w / 1024, y * src.h / 1024);
    let [r, g, b] = old;
    const lum = 0.3 * r + 0.59 * g + 0.11 * b, lit = lum / 255;
    const teal = smooth(4, 30, b - r), spine = smooth(10, 70, g - r) * (1 - teal);
    r += (lum * 1.15 + 16 - r) * teal; g += (lum * 0.22 - g) * teal; b += (lum * 0.3 - b) * teal;
    let c = [r, g, b];
    const own = pixel(nrm, x * nrm.w / 1024, y * nrm.h / 1024);
    const yellow = Math.max(spine, smooth(40, 90, old[1] - old[2]));
    const shadow = 0.4 + 0.6 * light(X, Y) ** 1.3;
    let scaly = 1 - yellow, size = small;
    if (onNeck(x, y) || onBody(x, y)) {
      size = big;
      const back = onNeck(x, y) ? smooth(430, 560, y) : smooth(120, 260, y);
      c = mix(ramp(BACK, 1 - back).map(v => v * (0.95 + 0.4 * Math.min(1, lit * 2))), c, 0.1);
    } else if (inPaws(x, y)) {
      const claw = 1 - smooth(14, 40, Math.max(...old) - Math.min(...old));
      c = mix(c.map(v => v * 1.25), ramp(CLAW, 0.12 + lit * 1.7), claw);
      scaly *= (1 - claw) * 0.7;
    } else if (onJaw(x, y)) c = mix(c, ramp([[96, 14, 8], [214, 70, 14], [255, 176, 60]], lit * 3.4), 0.75).map(v => v * 1.25);
    else { // grey patches of the limbs: dark crimson
      const grey = 1 - smooth(14, 44, Math.max(...c) - Math.min(...c));
      c = mix(c, ramp(BACK, 0.3).map(v => v * (0.25 + lit * 1.7)), grey * (1 - yellow)).map((v, i) => v * [1.3, 1.05, 1][i] + [18, 0, 2][i]);
      scaly *= 0.8;
      size = big;
    }
    c = mix(c, ramp(HORN, 0.05 + lit * 0.95), yellow);
    const s = size(X, Y);
    c = mix(shade(c, s, scaly), [255, 150, 110], smooth(0.8, 1, s) * 0.16 * scaly);
    c = c.map((v, i) => v * mix([shadow, shadow, shadow], [1, 1, 1], [0.12, 0, 0.06][i])[0]); // folds stay warm
    const n = both(size === big ? flat : own, dent(size, X, Y, (size === big ? 4.2 : 2.6) * scaly));
    return [c, 255, [0, 0, 0], n, 0.72 - 0.34 * s * scaly];
  };
  for (let Y = 0; Y < 1024 * K; Y++) for (let X = 0; X < w; X++) put(X, Y, ...body((X + 0.5) / K, (Y + 0.5) / K, X, Y));

  for (const at of Object.values(PATCH_AT)) {
    const [x0, y0, pw, ph] = at.map(v => v * K);
    for (let y = y0; y < y0 + ph; y++) {
      for (let x = x0; x < x0 + pw; x++) {
        const u = (x - x0) / pw, v = (y - y0) / ph;
        // a plate of the throat: gold in the middle, a dark seam at its edge
        const side = Math.abs(u * 2 - 1), ridge = 1 - smooth(0, 0.1, side) * 0.12;
        const f = ramp(FIRE, 0.98 - side * 0.72 - v * 0.28).map(k => k * ridge * (0.35 + 0.65 * smooth(0, 0.14, v)));
        const dome = (X, Y) => smooth(0, 0.22, (Y - y0) / ph) * (1 - 0.5 * ((Y - y0) / ph)) - Math.abs(((X - x0) / pw) * 2 - 1) * 0.6;
        put(x, y, f.map((k, i) => k * [0.8, 0.62, 0.4][i]), 255, f.map(k => k * 0.95 * (1 - side * 0.55)), dent(dome, x, y, 6), 0.4);
      }
    }
  }
  for (const [name, [x0, y0, size]] of Object.entries(PART_AT)) {
    const [col, fire, nor, rough] = await Promise.all(['color', 'glow', 'normal', 'rough'].map(k => raw(`${partsDir}/${name}-${k}.webp`, k === 'rough' ? 1 : 3)));
    for (let y = 0; y < size * K; y++) {
      for (let x = 0; x < size * K; x++) put(x0 * K + x, y0 * K + y, pixel(col, x, y), 255, pixel(fire, x, y), pixel(nor, x, y), pixel(rough, x, y)[0] / 255);
    }
  }
  const [X0, Y0, W, H] = WING_AT.map(v => v * K), [x0, y0, pw, ph] = WING_FROM;
  const from = (X, Y) => [x0 + ((X - X0 + 0.5) / W) * pw, y0 + ((Y - Y0 + 0.5) / H) * ph];
  for (let Y = Y0; Y < Y0 + H; Y++) {
    for (let X = X0; X < X0 + W; X++) {
      const [x, y] = from(X, Y), { c, fire, rough } = membrane(x, y);
      const hole = Math.max(...pixel(src, x, y)) < 16; // near-black paint outside the ragged edge
      put(X, Y, c, hole ? 0 : 255, fire, dent((a, b) => wingHeight(...from(a, b)), X, Y, 3), rough, 0);
    }
  }
  const out = (buf, channels) => sharp(buf, { raw: { width: w, height: h, channels } });
  return {
    // painted at 2048, shipped at 1024: on a phone the head is ≈250 px wide, and every doubling costs 4 × the memory
    color: await out(color, 4).resize(1024).webp({ quality: 86 }).toBuffer(),
    glow: await out(glow, 3).resize(512).webp({ quality: 80 }).toBuffer(),
    normal: await out(bump, 3).resize(1024).webp({ quality: 84 }).toBuffer(),
    gloss: await out(gloss, 3).resize(512).webp({ quality: 75 }).toBuffer(),
  };
}
