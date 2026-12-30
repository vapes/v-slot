import { readFileSync } from 'fs';
import { Matrix4, Vector3 } from 'three';
import { islands } from './mesh.mjs';
import { addPart, scutes } from './parts.mjs';
import { PART_AT } from './skin.mjs';

/** The old head goes from here on (model units: x = outwards, y up, z forward); the new one covers the cut. */
const CUT = 8.4;
/** Girth of the neck by bone. */
const GIRTH = { neck1: 1.18, neck2: 1.42, nodo: 1.35, head1: 1.1 }; // nodo = the throat
const THROAT = { plates: 16, arc: 1.12, lift: 0.27, point: 0.76, sides: 16 };

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Puts the head sculpted in Blender (tools/sculpt/) on the skeleton instead of the old one, and shapes the neck for it. */
export function sculptedHead(doc, mesh, dir) {
  const skin = doc.getRoot().listSkins()[0];
  const names = skin.listJoints().map(j => j.getName());
  const joint = (name) => names.findIndex(n => n.startsWith(name));
  const place = (name) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(joint(name), [])).invert());
  const { verts } = mesh;
  const share = (v, re) => v.j.reduce((s, j, k) => s + (re.test(names[j]) ? v.w[k] : 0), 0);
  const horn = (tris) => { const u = tris.flat().map(i => verts[i].uv); return u.every(([x, y]) => y > 0.785 && ((x > 0.262 && x < 0.4) || (x > 0.155 && x < 0.262 && y > 0.83))); };
  mesh.tris = islands(mesh).filter(t => !horn(t)).flat();
  const old = (v) => share(v, /^(head|ago|eye)/) > 0.5;
  mesh.tris = mesh.tris.filter(t => !(t.every(i => old(verts[i])) && t.some(i => verts[i].p[2] > CUT)));
  mesh.tris = islands(mesh).filter(part => part.length > 40 || !part.flat().every(i => old(verts[i]))).flat(); // scraps of its spikes

  const [chest, nape, skull] = ['neck1', 'neck2', 'head1'].map(place);
  const axis = (z) => { // centre line of the neck at a depth
    const [a, b] = z < nape.z ? [chest, nape] : [nape, skull];
    return a.clone().lerp(b, Math.max(0, Math.min(1.3, (z - a.z) / (b.z - a.z))));
  };
  for (const v of verts) {
    const [x, y, z] = v.p;
    const girth = Object.entries(GIRTH).reduce((s, [n, k]) => s + (k - 1) * share(v, new RegExp(`^${n}`)), 0);
    const neck = girth * (1 - smooth(8.5, 11, z));
    if (neck > 0) {
      const c = axis(z);
      v.p[0] = x * (1 + neck);
      v.p[1] = c.y + (y - c.y) * (1 + neck);
    }
  }
  const line = [[0, skull.y - 0.6, skull.z - 0.4], ...[nape, chest, place('spine3')].map(({ y, z }) => [0, y, z])];
  scutes(mesh, mesh.tris.slice(), { line, ...THROAT });

  for (const [name, bone] of [['head', 'head1'], ['jaw', 'ago1']]) {
    const part = JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8'));
    for (const side of [1, -1]) addPart(mesh, part, PART_AT[name], side, vertexOf(part, side, joint(bone)), true);
  }
}

/** Only one half was sculpted; its (outwards, forward, up) become the model's (x, z, y). */
function vertexOf({ frame: [[z0, y0], angle, k], p, n }, side, bone) {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const turn = ([x, u, v], dy, dz) => [x * side, dy + u * s + v * c, dz + u * c - v * s];
  return (i) => {
    const place = p.slice(i * 3, i * 3 + 3), normal = n.slice(i * 3, i * 3 + 3);
    if (Math.abs(place[0]) < 1e-3) normal[0] = 0; // no crease in the middle
    return { p: turn(place.map(x => x * k), y0, z0), n: turn(normal, 0, 0), j: [bone, 0, 0, 0], w: [1, 0, 0, 0] };
  };
}
