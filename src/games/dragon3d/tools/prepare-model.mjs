/**
 * art/dragon-model.glb (Sketchfab "Red Dragon" by absol, CC BY 4.0) →
 * public/games/dragon3d/dragon.glb (≈3 MB): `npm run dragon3d:model`.
 *  - front legs apart from the wings, five fingers (model/), head, front paws and wing bones sculpted in Blender (sculpt/);
 *  - spec/gloss material → plain PBR (base colour, normal, roughness, emissive);
 *  - repaint after the 2D art, emissive map for mouth, throat, eyes and membranes (model/skin.mjs);
 *  - keeps only the clips the game plays; resample + quantize + meshopt, WebP textures.
 * Offline tool, its packages are not project dependencies:
 *   npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer sharp
 */
import { statSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP, KHRMaterialsPBRSpecularGlossiness } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { lightBaby, trim } from './model/baby.mjs';
import { fiveFingers } from './model/fingers.mjs';
import { fourLegs } from './model/four-legs.mjs';
import { sculptedHead } from './model/head.mjs';
import { moveSails } from './model/membrane.mjs';
import { readMesh, writeMesh } from './model/mesh.mjs';
import { sculptedPaws } from './model/paws.mjs';
import { paintSkin, SIZE } from './model/skin.mjs';
import { sculptedWings } from './model/wings.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '../art/dragon-model.glb');
const OUT = process.argv[2] ?? resolve(HERE, '../../../../public/games/dragon3d/dragon.glb');
/** Scales and shadows baked in Blender (relief.py). */
const RELIEF = resolve(HERE, '../art/dragon-relief.webp');
/** Head, jaw, front paw and wing bones sculpted in Blender (sculpt/build.py): meshes and maps. */
const PARTS = resolve(HERE, '../art/sculpt');
const CLIPS = ['idle', 'roar', 'fly'];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(SRC);
const root = doc.getRoot();

for (const clip of root.listAnimations()) if (!CLIPS.includes(clip.getName())) clip.dispose();

const mesh = readMesh(doc);
sculptedHead(doc, mesh, PARTS);
fourLegs(doc, mesh);
fiveFingers(doc, mesh);
sculptedPaws(doc, mesh, PARTS);
sculptedWings(doc, mesh, PARTS, moveSails(mesh, doc.getRoot().listSkins()[0].listJoints().map(j => j.getName())));
for (const v of mesh.verts) v.uv = [v.uv[0], (v.uv[1] * SIZE.w) / SIZE.h]; // the atlas grew downwards
writeMesh(doc, mesh);
await trim(doc);
await lightBaby(doc);

doc.createExtension(EXTTextureWebP).setRequired(true);
for (const m of root.listMaterials()) {
  const sg = m.getExtension('KHR_materials_pbrSpecularGlossiness');
  const normal = m.getNormalTexture();
  const { color, glow, gloss, normal: bump } = await paintSkin(sg.getDiffuseTexture().getImage(), normal.getImage(), RELIEF, PARTS);
  m.setBaseColorTexture(doc.createTexture('color').setImage(color).setMimeType('image/webp'))
    .setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(1)
    .setMetallicRoughnessTexture(doc.createTexture('gloss').setImage(gloss).setMimeType('image/webp'))
    .setEmissiveTexture(doc.createTexture('glow').setImage(glow).setMimeType('image/webp')).setEmissiveFactor([1, 1, 1])
    .setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(true);
  normal.setImage(bump).setMimeType('image/webp');
}
doc.createExtension(KHRMaterialsPBRSpecularGlossiness).dispose();

await MeshoptEncoder.ready;
if (process.env.DRAGON_RAW) await doc.transform(prune()); // plain vertices, for looking at the sculpt
else await doc.transform(resample(), prune(), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(OUT, doc);
console.log(`${OUT}: ${(statSync(OUT).size / 1024).toFixed(0)} KB, clips ${CLIPS.join(', ')}`);
