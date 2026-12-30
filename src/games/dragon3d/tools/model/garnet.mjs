import { mix, ramp, smooth } from './paint.mjs';

/** Colours of the hide after Igor Bondarenko's dragon: dark garnet plates with worn, warm tops, horn-brown keratin. */
export const BACK = [[44, 12, 20], [96, 21, 19], [142, 36, 21]];
export const HORN = [[38, 16, 13], [92, 52, 32], [150, 98, 60], [214, 174, 122]];
export const CLAW = [[40, 19, 16], [98, 57, 38], [186, 136, 92], [240, 218, 180]];
const PLATE = [[20, 7, 9], [92, 16, 15], [146, 28, 20], [186, 58, 32]];

/** Scales deepen the colour between them; their raised tops are worn. `s` = height 0..1, `k` = how scaly. */
export function shade(c, s, k = 1) {
  const deep = c.map((v, i) => v * (1 - k + k * ([0.3, 0.26, 0.4][i] + [1.02, 1.04, 0.95][i] * s)));
  return mix(deep, [214, 138, 82], smooth(0.72, 1, s) * 0.2 * k);
}

/** A sculpted part painted in fire colours (paw, wing bones) → garnet hide, its claws and thorns → keratin (the smooth paint, or the pale one). */
export function garnet([r, g, b], rough = 1) {
  const light = Math.max(r, g, b) / 255;
  const bone = Math.max(smooth(0.46, 0.66, g / Math.max(1, r)), 1 - smooth(0.27, 0.34, rough));
  const hide = ramp(PLATE, Math.min(1, light * (0.62 + 0.5 * (g / Math.max(1, r)))));
  return mix(hide, ramp(CLAW, 0.2 + 0.8 * smooth(0.12, 0.62, (g / 255) * 0.7 + (b / 255) * 0.5)), bone);
}

const linear = (v) => (Math.max(0, v) / 255) ** 2.2, screen = (v) => 255 * Math.max(0, v) ** (1 / 2.2);

/**
 * The finish of Igor's scale shader, baked: seams between the plates go nearly black and cold, polished
 * plates keep their red, their tops wear to bronze. Teeth, horns, gums and the mouth (little red chroma or a glow) stay.
 */
export function finish(c, rough, fire) {
  const [r, g, b] = c.map(linear);
  const hide = smooth(0.32, 0.83, 1 - (2.7 * g) / Math.max(0.002, r)) * smooth(0.26, 0.4, rough) * (1 - smooth(8, 60, Math.max(...fire)));
  const plate = 1 - smooth(0.34, 0.68, rough);
  const worn = plate * plate * 0.2 + 0.012;
  const dark = [r * 0.46 + 0.003, g * 0.78 + 0.002, b * 0.87 + 0.0016].map((v, i) => v * mix([0.45, 0.6, 0.8], [1.36, 1.39, 1.38], plate)[i] + worn * [0.145, 0.076, 0.031][i]);
  return mix(c, dark.map(screen), hide);
}
