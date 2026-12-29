import { readFileSync } from 'fs';
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';
import { islands } from './mesh.mjs';
import { addPart } from './parts.mjs';
import { clipReader } from './pose.mjs';
import { PART_AT } from './skin.mjs';

const GAME = JSON.parse(readFileSync(new URL('../../config.json', import.meta.url), 'utf8'));
const [ROOT_CURL, END_CURL] = GAME.scene3d.dragon.grip.curl;
const SIZE = 0.98;
const X = new Vector3(1, 0, 0);

/**
 * Front paws sculpted in Blender (tools/sculpt/paw.py) in the very pose in which
 * they hold the frame: the first moment of `idle` with the grip's curl. That pose
 * is undone here, so the bones bring it back in the game.
 */
export function sculptedPaws(doc, mesh, dir) {
  const part = JSON.parse(readFileSync(`${dir}/paw.json`, 'utf8'));
  const skin = doc.getRoot().listSkins()[0], joints = skin.listJoints();
  const names = joints.map(j => j.getName());
  const idle = clipReader(doc.getRoot().listAnimations().find(a => a.getName() === 'idle'));
  const bind = (j) => new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(j, []));
  const main = (v) => names[v.j[v.w.indexOf(Math.max(...v.w))]];
  const old = (i, re) => re.test(main(mesh.verts[i]));
  mesh.tris = mesh.tris.filter(t => !t.every(i => old(i, /^(arm3|finger)\./)) && !t.some(i => old(i, /^finger\./)));
  mesh.tris = islands(mesh).filter(part => part.length > 12 || !part.flat().some(i => old(i, /^arm3/))).flat(); // scraps

  for (const [tag, side] of [['L', 1], ['R', -1]]) {
    const joint = (name) => names.findIndex(n => n.startsWith(`${name}.${tag}`));
    const curled = (j, curl) => {
      const { t, r, s } = idle.at(joints[j], 0);
      return new Matrix4().compose(new Vector3(...t), new Quaternion(...r).multiply(new Quaternion().setFromAxisAngle(X, -curl)), new Vector3(...s));
    };
    const hand = { j: joint('arm3'), m: bind(joint('arm3')) };
    const fingers = part.fingers.map(([a, b]) => {
      const [i, k] = [joint(`finger.${a}`), joint(`finger.${b}`)], root = curled(i, ROOT_CURL);
      return [hand, { j: i, m: root.clone().multiply(bind(i)) }, { j: k, m: root.clone().multiply(curled(k, END_CURL)).multiply(bind(k)) }];
    });
    addPart(mesh, part, PART_AT.paw, side, (i) => {
      const chain = fingers[part.finger[i]], w = part.share.slice(i * 3, i * 3 + 3);
      const m = new Matrix4();
      m.elements = m.elements.map((_, k) => chain.reduce((s, b, n) => s + b.m.elements[k] * w[n], 0));
      m.elements[15] = 1;
      m.invert();
      const at = (a, k) => new Vector3(a[i * 3] * side * k, a[i * 3 + 1] * k, a[i * 3 + 2] * k);
      return {
        p: at(part.p, SIZE).applyMatrix4(m).toArray(), n: at(part.n, 1).applyMatrix3(new Matrix3().setFromMatrix4(m)).normalize().toArray(),
        j: [...chain.map(b => b.j), 0], w: [...w, 0],
      };
    });
  }
}
