import { BufferAttribute, Color, DoubleSide, FrontSide, type MeshStandardMaterial, type Object3D, SkinnedMesh } from 'three';
import { scene3d } from '../config';

const { sails } = scene3d.dragon;

/**
 * Cuts the wing membranes out of the skin into a mesh of their own (same
 * skeleton, same vertices): light comes through them, so they are blended,
 * while the body stays opaque. `atlas` = u from, v from, v to of their piece
 * of the texture (tools/model/membrane.mjs, `WING_AT`).
 */
export function cutSails(scene: Object3D): void {
  let body: SkinnedMesh | undefined;
  scene.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) body = o as SkinnedMesh; });
  if (!body) throw new Error('dragon.glb: no skinned mesh');
  const { geometry } = body;
  const uv = geometry.attributes.uv, index = geometry.index!;
  const [u0, v0, v1] = sails.atlas;
  const onSail = (i: number) => uv.getX(i) > u0 && uv.getY(i) > v0 && uv.getY(i) < v1;
  const skin: number[] = [], thin: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    (t.every(onSail) ? thin : skin).push(...t);
  }
  const Indices = index.array.constructor as Uint32ArrayConstructor;
  const cut = geometry.clone();
  geometry.setIndex(new BufferAttribute(new Indices(skin), 1));
  cut.setIndex(new BufferAttribute(new Indices(thin), 1));
  const material = (body.material as MeshStandardMaterial).clone();
  material.side = DoubleSide; // said here: the big dragon and the babies share the material this one is cloned from
  material.transparent = true;
  material.forceSinglePass = true; // a sheet: no second pass for its back
  (body.material as MeshStandardMaterial).side = FrontSide; // a closed body: its inside is never seen
  const mesh = new SkinnedMesh(cut, material);
  mesh.name = 'sails';
  mesh.frustumCulled = false;
  mesh.position.copy(body.position);
  mesh.quaternion.copy(body.quaternion);
  mesh.scale.copy(body.scale);
  mesh.bind(body.skeleton, body.bindMatrix);
  body.parent!.add(mesh);
}

export const isSails = (o: Object3D): boolean => o.name === 'sails';

/** Thin skin (bright in the glow map) lets the world through, veins and finger bones hardly; `thin` / `vein` = how solid they are. */
export function translucent(material: MeshStandardMaterial, { thin, vein }: { thin: number; vein: number } = sails): void {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.sailAlpha = { value: [thin, vein] };
    shader.uniforms.tint = { value: new Color(sails.tint).multiplyScalar(sails.shine) };
    shader.fragmentShader = `uniform float sailAlpha[2]; uniform vec3 tint;\n${shader.fragmentShader}`.replace('#include <opaque_fragment>', `
      float thinSkin = smoothstep(${sails.glow[0].toFixed(3)}, ${sails.glow[1].toFixed(3)}, texture2D(emissiveMap, vEmissiveMapUv).r);
      diffuseColor.a = mix(sailAlpha[1], sailAlpha[0], thinSkin);
      outgoingLight += tint * (0.35 + 0.65 * thinSkin) * (0.4 + 3.0 * diffuseColor.r); // stained by the skin, veins darker
      #include <opaque_fragment>`);
  };
}

/** Blended things need an order: in front of the reels the wings are drawn after them, behind them before (`z` of the dragon). */
export function orderSails(mesh: Object3D, z: number): void {
  mesh.renderOrder = z > sails.frontZ ? 10 : -2;
}
