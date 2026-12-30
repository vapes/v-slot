import { MeshoptSimplifier } from 'meshoptimizer';
import { PATCH_AT } from './parts.mjs';
import { SIZE } from './skin.mjs';

/** Triangles of a hatchling: it is a few centimetres of screen, three of them fly at once. */
const TRIS = 7000;

/** Triangles of the big dragon: the sculpted head is finer than a phone can show. */
const BIG = 50000;

/** Drops triangles nobody sees (flat scales, the inside of the mouth) from the finished dragon; its vertices stay as they are. */
export async function trim(doc) {
  await MeshoptSimplifier.ready;
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const array = (name) => prim.getAttribute(name).getArray();
  const index = new Uint32Array(prim.getIndices().getArray()), n = array('NORMAL'), uv = array('TEXCOORD_0');
  const [x0, y0, w, h] = PATCH_AT.scute; // the throat plates overlap closely: any change shows
  const keep = new Uint8Array(n.length / 3);
  const look = new Float32Array((n.length / 3) * 5);
  for (let i = 0; i < n.length / 3; i++) look.set([n[i * 3], n[i * 3 + 1], n[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * 5);
  for (let i = 0; i < keep.length; i++) {
    const x = uv[i * 2] * SIZE.w / 2, y = uv[i * 2 + 1] * SIZE.h / 2;
    keep[i] = x >= x0 && x <= x0 + w && y >= y0 && y <= y0 + h ? 1 : 0;
  }
  const [light, error] = MeshoptSimplifier.simplifyWithAttributes(index, array('POSITION'), 3, look, 5, [0.2, 0.2, 0.2, 1, 1], keep, BIG * 3, 0.01);
  prim.getIndices().setArray(light);
  console.log(`dragon: ${index.length / 3} → ${light.length / 3} triangles, error ${error.toFixed(4)}`);
}

/** A light copy of the finished dragon for the babies: node `baby`, same skin, same textures. */
export async function lightBaby(doc) {
  await MeshoptSimplifier.ready;
  const root = doc.getRoot();
  const mesh = root.listMeshes()[0], prim = mesh.listPrimitives()[0];
  const index = new Uint32Array(prim.getIndices().getArray());
  const array = (name) => prim.getAttribute(name).getArray();
  const at = array('POSITION');
  const [light, error] = MeshoptSimplifier.simplifyWithAttributes(index, at, 3, array('TEXCOORD_0'), 2, [0.5, 0.5], null, TRIS * 3, 0.05);
  const remap = new Map();
  for (const i of light) if (!remap.has(i)) remap.set(i, remap.size);
  const buffer = root.listBuffers()[0];
  const copy = doc.createPrimitive().setMaterial(prim.getMaterial());
  for (const name of prim.listSemantics()) {
    const from = prim.getAttribute(name), n = from.getElementSize(), all = from.getArray();
    const out = new all.constructor(remap.size * n);
    for (const [old, now] of remap) for (let k = 0; k < n; k++) out[now * n + k] = all[old * n + k];
    copy.setAttribute(name, doc.createAccessor().setType(from.getType()).setBuffer(buffer).setArray(out));
  }
  copy.setIndices(doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(new Uint16Array(light.map(i => remap.get(i)))));
  const node = root.listNodes().find(n => n.getMesh() === mesh);
  const parent = root.listNodes().find(n => n.listChildren().includes(node));
  parent.addChild(doc.createNode('baby').setMesh(doc.createMesh('baby').addPrimitive(copy)).setSkin(node.getSkin())
    .setTranslation(node.getTranslation()).setRotation(node.getRotation()).setScale(node.getScale()));
  console.log(`baby: ${index.length / 3} → ${light.length / 3} triangles, error ${error.toFixed(4)}`);
}
