import { readFileSync } from 'fs';
import { CatmullRomCurve3, Line3, Vector3 } from 'three';
import { addPart } from './parts.mjs';
import { PART_AT } from './skin.mjs';

/** Middle of the arm and of the finger bones of the left wing (model units); r = thickness of a finger at its root and tip. */
const ARM = [[3.6, 14.8, -8.6], [14.6, 14.1, -9.6], [29, 14.8, -5.4]];
const FINGERS = [
  { line: [[14.6, 14.05, -9.8], [15.3, 14, -17.4], [15.4, 14.02, -25.5], [15.3, 14.1, -33.6]], r: [0.52, 0.12] },
  { line: [[29, 14.8, -5.6], [28.9, 14.6, -14.3], [28.75, 14.7, -21.7], [27.9, 14.7, -29.7], [26, 14.75, -38.9], [23.2, 14.85, -48.6]], r: [0.68, 0.14] },
  { line: [[29.4, 14.8, -5.8], [32.8, 14.7, -11], [36.3, 14.8, -17.4], [39.3, 14.9, -24.8], [43.3, 14.7, -35], [47.1, 14.8, -50.6]], r: [0.7, 0.14] },
  { line: [[29.8, 14.8, -5], [35.6, 14.7, -8.7], [42, 14.7, -13.2], [48, 14.8, -17.9], [55.4, 14.8, -25.8], [61.6, 15, -34], [67, 15.2, -41]], r: [0.78, 0.16] },
];
/** How far from the middle of a bone the membrane may end: it is drawn up to it, for the new bones are thinner. */
const REACH = { arm: 3.4, finger: 1.5 };
/** The hooked claw at the wrist, as sculpted (outwards, forward, up): drawn in to `size` towards its root. */
const CLAW = { root: [28.9, -3.6, 14.8], from: -4.4, to: -3, beyond: 22, size: 0.68 };
const LONG = 16; // length of the strut piece at radius 1

/** Slender wing bones sculpted in Blender (tools/sculpt/wing.py) in place of the wyvern's arms. */
export function sculptedWings(doc, mesh, dir, sails) {
  const names = doc.getRoot().listSkins()[0].listJoints().map(j => j.getName());
  const main = (v) => names[v.j[v.w.indexOf(Math.max(...v.w))]];
  const { verts } = mesh;
  const old = mesh.tris.filter(t => t.every(i => main(verts[i]).startsWith('fly.')) && !t.every(i => sails.has(i)));
  mesh.tris = mesh.tris.filter(t => !old.includes(t));
  const [arm, strut] = ['arm', 'strut'].map(n => JSON.parse(readFileSync(`${dir}/${n}.json`, 'utf8')));

  for (const [tag, side] of [['L', 1], ['R', -1]]) {
    const place = ([x, y, z]) => new Vector3(x * side, y, z);
    const mine = [...new Set(old.flat())].map(i => verts[i]).filter(v => main(v).includes(`.${tag}`) && !/^fly\.(finger|arm3)/.test(main(v)));
    const isArm = (v) => /^fly\.(arm|shoulder)/.test(main(v));
    const skinned = { arm: weights(mine.filter(isArm), names, tag), finger: weights(mine.filter(v => !isArm(v)), names, tag) };

    drawIn(mesh, sails, side, place);
    addPart(mesh, arm, PART_AT.arm, side, (i) => {
      const [x, z, y] = smallerClaw(arm.p.slice(i * 3, i * 3 + 3)), [nx, nz, ny] = arm.n.slice(i * 3, i * 3 + 3);
      const p = place([x, y, z]);
      return { p: p.toArray(), n: [nx * side, ny, nz], ...skinned.arm(p) };
    }, true);
    for (const { line, r: [r0, r1] } of FINGERS) {
      const curve = new CatmullRomCurve3(line.map(q => new Vector3(...q))), length = curve.getLength();
      const thick = (s) => r0 + (r1 - r0) * s;
      for (let from = 0; from < 0.99;) {
        const to = Math.min(1, from + (LONG * thick(from)) / length), start = from, last = to === 1;
        addPart(mesh, strut, PART_AT.strut, side, (i) => {
          const [x, u, v] = strut.p.slice(i * 3, i * 3 + 3), n = strut.n.slice(i * 3, i * 3 + 3);
          const s = Math.max(0, Math.min(1, start + (u / LONG) * (to - start)));
          const along = curve.getTangentAt(s), up = new Vector3(0, 1, 0), lead = along.clone().cross(up).normalize();
          up.crossVectors(lead, along);
          const k = thick(s) * (last ? Math.sqrt(Math.max(0, Math.min(1, (LONG + 0.4 - u) / 6))) : 1); // the last piece ends in a point
          const p = curve.getPointAt(s).addScaledVector(lead, x * k).addScaledVector(up, v * k);
          const m = new Vector3().addScaledVector(lead, n[0]).addScaledVector(along, n[1]).addScaledVector(up, n[2]);
          p.x *= side; m.x *= side;
          return { p: p.toArray(), n: m.toArray(), ...skinned.finger(p) };
        });
        from = to;
      }
    }
  }
}

function smallerClaw(p) {
  const { root, from, to, beyond, size } = CLAW;
  const t = p[0] < beyond ? 0 : Math.max(0, Math.min(1, (p[1] - from) / (to - from)));
  const k = 1 + (size - 1) * t * t * (3 - 2 * t);
  return p.map((x, i) => root[i] + (x - root[i]) * k);
}

/** Skin weights at a place, from the old vertices around it; the shrunken hand (`fly.arm3`) carries nothing. */
function weights(from, names, tag) {
  const fore = names.findIndex(n => n.startsWith(`fly.arm2.${tag}`));
  return (p) => {
    const near = from.map(v => ({ v, d: (v.p[0] - p.x) ** 2 + (v.p[1] - p.y) ** 2 + (v.p[2] - p.z) ** 2 })).sort((a, b) => a.d - b.d).slice(0, 6);
    const sum = new Map();
    for (const { v, d } of near) {
      v.j.forEach((j, k) => { const at = names[j].startsWith('fly.arm3') ? fore : j; sum.set(at, (sum.get(at) ?? 0) + v.w[k] / (d + 0.2)); });
    }
    const best = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), all = best.reduce((s, [, w]) => s + w, 0);
    while (best.length < 4) best.push([0, 0]);
    return { j: best.map(([j]) => j), w: best.map(([, w]) => w / all) };
  };
}

/** The membrane ended at the sides of the thick old bones: its rim moves to the middle of the new ones. */
function drawIn({ verts }, sails, side, place) {
  const pieces = (line, reach) => line.slice(1).map((q, i) => ({ line: new Line3(place(line[i]), place(q)), reach }));
  const bones = [...pieces(ARM, REACH.arm), ...FINGERS.flatMap(f => pieces(f.line, REACH.finger))];
  for (const i of sails) {
    const v = verts[i], p = new Vector3(...v.p);
    if (p.x * side < 3) continue;
    const near = bones.map(({ line, reach }) => {
      const q = line.closestPointToPoint(p, true, new Vector3());
      return { q, far: q.distanceTo(p) / reach };
    }).reduce((a, b) => (b.far < a.far ? b : a));
    if (near.far < 1) v.p = near.q.toArray();
  }
}
