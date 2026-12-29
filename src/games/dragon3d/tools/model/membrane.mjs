import { clamp, mix, ramp, smooth } from './paint.mjs';

/** Piece of the original atlas with the wing membrane (x, y, w, h); it is painted anew, bigger, at `WING_AT`. */
export const WING_FROM = [455, 430, 385, 230];
export const WING_AT = [512, 1280, 512, 256];

/** The four sails between the finger bones: left and right edge, from the wrist to the ragged end. */
const SAILS = [
  { left: [[596, 657], [467, 470]], right: [[599, 657], [560, 442]] },
  { left: [[650, 657], [583, 442]], right: [[654, 657], [677, 450]] },
  { left: [[688, 655], [699, 477]], right: [[745, 640], [750, 535]] },
  { left: [[765, 615], [764, 500]], right: [[798, 615], [833, 565]] },
];
const THIN = [[58, 4, 18], [104, 8, 16], [156, 20, 12], [204, 44, 12], [240, 92, 18]];

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
const cloud = (x, y) => noise(x, y) * 0.6 + noise(x * 2.1 + 9, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3 + 5) * 0.13;
const beside = ([a, b], x, y) => ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Place on a sail: number, s across 0..1, t from the wrist to the end 0..1. */
function sailAt(x, y) {
  let best = null;
  SAILS.forEach(({ left, right }, n) => {
    const l = beside(left, x, y), r = -beside(right, x, y), out = Math.max(0, -l, -r);
    if (best && out >= best.out) return;
    const s = Math.max(0, Math.min(1, l / Math.max(1e-3, l + r)));
    const top = left[1][1] + (right[1][1] - left[1][1]) * s, low = left[0][1];
    best = { n, out, s, t: Math.max(0, Math.min(1, (low - y) / (low - top))) };
  });
  return best;
}

/** Thin skin over veins: how much light comes through, and its height. */
function skin(x, y) {
  const { n, s, t } = sailAt(x, y);
  const bend = (cloud(t * 5 + n * 7, s * 2) - 0.5) * 0.14 * t;
  const edge = smooth(0, 0.42, Math.min(s, 1 - s)); // thick at the finger bones
  const main = [0.17, 0.36, 0.55, 0.77].reduce((m, at, k) => {
    const d = Math.abs(s + bend * (k % 2 ? 1 : -1) - at) * (0.25 + t) * 85;
    return Math.max(m, 1 - smooth(0, 2.6 - t * 1.2, d));
  }, 0);
  const web = cloud(x / 17 + t * 3, y / 30);
  const small = (1 - smooth(0, 0.04, Math.abs(web - 0.5))) * 0.55;
  const vein = Math.max(main, small * smooth(0.1, 0.35, t) * edge);
  const thin = edge * smooth(0.02, 0.4, t) * (1 - 0.45 * smooth(0.8, 1, t)) * (0.65 + 0.7 * cloud(x / 34, y / 40));
  const fold = Math.sin(s * Math.PI * 7 + bend * 20) * 0.5 + 0.5;
  return { vein, thin, fold, height: fold * 0.8 + vein * 0.35 };
}
export const wingHeight = (x, y) => skin(x, y).height;

/** → colour, glow, roughness at a place of the original atlas. */
export function membrane(x, y) {
  const { vein, thin, fold } = skin(x, y);
  const lit = Math.min(1, thin * (0.72 + 0.36 * fold));
  const c = mix(ramp(THIN, lit * 0.95), [52, 2, 14], vein * 0.8);
  return { c: c.map(v => clamp(v * 0.62)), fire: c.map((v, i) => v * lit * (1 - vein * 0.7) * [0.5, 0.42, 0.2][i]), rough: 0.58 - 0.12 * vein };
}

/** Wing triangles move to the new piece of the atlas; returns their vertices. The shins lie in the same piece of the old one (`names` = bones): they stay. */
export function moveSails({ verts, tris }, names) {
  const onLeg = (v) => /^(waist|leg|foot)/.test(names[v.j[v.w.indexOf(Math.max(...v.w))]]);
  const [x0, y0, w, h] = WING_FROM, [X0, Y0, W, H] = WING_AT;
  const inside = ({ uv: [u, v] }) => u * 1024 > x0 && u * 1024 < x0 + w && v * 1024 > y0 && v * 1024 < y0 + h;
  const seen = new Set();
  for (const t of tris) if (t.every(i => inside(verts[i])) && !t.some(i => onLeg(verts[i]))) t.forEach(i => seen.add(i));
  for (const i of seen) verts[i].uv = [(X0 + ((verts[i].uv[0] * 1024 - x0) / w) * W) / 1024, (Y0 + ((verts[i].uv[1] * 1024 - y0) / h) * H) / 1024];
  return seen;
}
