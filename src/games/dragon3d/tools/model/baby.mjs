import { MeshoptSimplifier } from 'meshoptimizer';

/** Triangles of a hatchling: it is a few centimetres of screen, three of them fly at once. */
const TRIS = 7000;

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
