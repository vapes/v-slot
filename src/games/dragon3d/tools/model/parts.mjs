import { CatmullRomCurve3, Vector3 } from 'three';

/** Texture rectangle of a part: x, y, w, h in px of the 1024 px wide atlas (`skin.mjs` paints them). */
export const PATCH_AT = { scute: [4, 600, 256, 56] }; // where the old face was
export const at = ([x, y, w, h], u, v) => [(x + 2 + u * (w - 4)) / 1024, (y + 2 + v * (h - 4)) / 1024];

/** Where a ray from inside the body leaves it: place, and the bones of the skin there. */
export function surface({ verts }, tris, from, dir) {
  const d = dir.clone().normalize();
  const [a, e1, e2, p, s, q] = Array.from({ length: 6 }, () => new Vector3());
  let best = null;
  for (const t of tris) {
    a.fromArray(verts[t[0]].p); e1.fromArray(verts[t[1]].p).sub(a); e2.fromArray(verts[t[2]].p).sub(a);
    const det = e1.dot(p.crossVectors(d, e2));
    if (Math.abs(det) < 1e-9) continue;
    s.copy(from).sub(a);
    const u = s.dot(p) / det, v = d.dot(q.crossVectors(s, e1)) / det, k = e2.dot(q) / det;
    if (u < -1e-4 || v < -1e-4 || u + v > 1.0001 || k <= 0 || (best && k <= best.k)) continue;
    best = { k, t, bary: [1 - u - v, u, v] };
  }
  if (!best) return null;
  // Match the neck's deformation at the hit. Taking the nearest vertex
  // instead pulls corners of adjacent plates apart as the head turns.
  const weights = new Map();
  best.t.forEach((index, i) => {
    const { j, w } = verts[index];
    j.forEach((id, c) => {
      const weight = best.bary[i] * w[c];
      if (weight > 0) weights.set(id, (weights.get(id) ?? 0) + weight);
    });
  });
  const strongest = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = strongest.reduce((s, pair) => s + pair[1], 0);
  while (strongest.length < 4) strongest.push([0, 0]);
  return {
    p: from.clone().addScaledVector(d, best.k),
    j: strongest.map(pair => pair[0]), w: strongest.map(pair => pair[1] / sum),
  };
}

/** Overlapping plates along the underside of the neck; `point` = how far their middles reach ahead (V shape). `line`: axis points from the chin to the chest. */
export function scutes(mesh, body, { line, plates, arc, lift, point = 0, sides = 10 }) {
  const { verts, tris } = mesh;
  const axis = new CatmullRomCurve3(line.map(p => new Vector3(...p)));
  const row = (t0, raise) => {
    return Array.from({ length: sides + 1 }, (_, s) => {
      const k = s / sides, a = (k * 2 - 1) * arc, t = Math.min(1, t0 + (point * (1 - Math.abs(k * 2 - 1))) / plates);
      const from = axis.getPoint(t), along = axis.getTangent(t);
      const right = new Vector3(1, 0, 0), down = right.clone().cross(along).normalize();
      if (down.y > 0) down.negate();
      const dir = down.clone().multiplyScalar(Math.cos(a)).addScaledVector(right, Math.sin(a));
      const hit = surface(mesh, body, from, dir);
      if (!hit) return null;
      const edge = Math.sin(k * Math.PI) ** 0.5; // the plates sink into the scales at their sides
      return { ...hit, p: hit.p.addScaledVector(dir, raise * edge - 0.12 * (1 - edge)), n: dir, k };
    });
  };
  for (let i = 0; i < plates; i++) {
    const rows = [row(i / plates, lift * .55), row((i + 0.22) / plates, lift), row((i + .74) / plates, lift * .77), row((i + 1.2) / plates, -.04)];
    if (rows.flat().includes(null)) { console.log('no skin for throat plate', i, rows.map(r => r.filter(h => !h).length)); continue; }
    const first = verts.length;
    rows.forEach((r, v) => r.forEach(h => verts.push({ p: h.p.toArray(), n: h.n.toArray(), uv: at(PATCH_AT.scute, h.k, v / (rows.length - 1)), j: [...h.j], w: [...h.w] })));
    for (let v = 0; v < rows.length - 1; v++) {
      for (let s = 0; s < sides; s++) {
        const a = first + v * (sides + 1) + s, b = a + sides + 1;
        tris.push([a, b, a + 1], [a + 1, b, b + 1]);
      }
    }
  }
}

/**
 * A part sculpted in Blender (tools/sculpt/). `vertex(i)` → place, normal and bones of its
 * vertex on this side of the body; side −1 = the mirror image. `at` = x, y, size in the atlas.
 */
export function addPart({ verts, tris }, { t, uv }, [u0, v0, size], side, vertex, flip = false) {
  const seen = new Map();
  const corner = (m) => {
    const key = `${t[m]},${uv[m * 2]},${uv[m * 2 + 1]}`;
    const v = vertex(t[m]);
    if (!seen.has(key)) seen.set(key, verts.push({ ...v, n: v.n.map(x => -x), uv: [(u0 + uv[m * 2] * size) / 1024, (v0 + uv[m * 2 + 1] * size) / 1024] }) - 1);
    return seen.get(key);
  };
  for (let m = 0; m < t.length; m += 3) {
    const f = [corner(m), corner(m + 1), corner(m + 2)];
    tris.push(side < 0 !== flip ? f : f.reverse()); // outside = front: the game draws only that side
  }
}
