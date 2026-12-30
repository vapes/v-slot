import { Matrix3, Matrix4, Vector3, Vector4, type Bone, type MeshStandardMaterial, type SkinnedMesh } from 'three';
import { scene3d } from '../config';
import { eyeball, eyeLids, eyeParts } from './eyeShader';
import type { DragonLife } from './DragonLife';

const E = scene3d.dragon.life.eyes;

/** Space of the sculpted skull (`FRAMES.head` of tools/sculpt/shape.py) → the head bone: outwards, forward, up, origin. */
const sculptToHead = new Matrix4().set(
  -1.13998, -0.0069, 0.00093, -0.01617,
  -0.00695, 1.11513, -0.2367, 2.72831,
  -0.00052, 0.2367, 1.11516, -0.99252,
  0, 0, 0, 1,
);
const headToSculpt = sculptToHead.clone().invert();
/** Centre of the eyeball: outwards, forward, up. */
const SOCKET = [1.66, 2.62, 2.14];

/** Eyes that look at a point, blink and have a pupil: drawn by the skin itself, no meshes of their own. */
export class DragonEyes {
  private eyes = [new Vector4(), new Vector4()];
  private toWorld = new Matrix3();
  private world = new Matrix4();
  private flame = { value: 0 };
  private local = new Vector3();

  constructor(body: SkinnedMesh, private head: Bone) {
    const skin = body.material as MeshStandardMaterial;
    const before = skin.onBeforeCompile;
    // the model is quantized: its inverse bind matrix undoes the packing
    const inverse = body.skeleton.boneInverses[body.skeleton.bones.indexOf(head)];
    const toSculpt = headToSculpt.clone().multiply(inverse).multiply(body.bindMatrix);
    const packed = new Matrix3().setFromMatrix4(toSculpt).invert();
    skin.onBeforeCompile = (shader, renderer) => {
      before.call(skin, shader, renderer);
      Object.assign(shader.uniforms, {
        uSculpt: { value: toSculpt }, uPacked: { value: packed }, uEyes: { value: this.eyes }, uFlame: this.flame,
        uEyeToWorld: { value: this.toWorld }, uSun: { value: new Vector3().fromArray(E.sun).normalize() },
      });
      shader.vertexShader = `uniform mat4 uSculpt; uniform mat3 uPacked;\n${eyeParts}${shader.vertexShader}`
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${eyeLids}`);
      shader.fragmentShader = `uniform mat3 uEyeToWorld; uniform vec3 uSun; uniform float uFlame;\n${eyeParts}${shader.fragmentShader}`
        .replace('#include <opaque_fragment>', `${eyeball}\n#include <opaque_fragment>`);
    };
  }

  /** After the pose of the head is final. */
  update(target: Vector3, life: DragonLife, flame: number): void {
    const { x, y, z } = this.head.worldToLocal(this.local.copy(target)).applyMatrix4(headToSculpt);
    const steady = 1 - Math.min(1, flame);
    this.eyes.forEach((eye, i) => {
      const dx = x - (i ? -SOCKET[0] : SOCKET[0]), dy = y - SOCKET[1], dz = z - SOCKET[2];
      const far = Math.max(4, Math.hypot(dx, dy, dz));
      eye.set(Math.tanh((dx / far) * E.across) + life.dart.x * steady, Math.tanh((dz / far) * E.up) + life.dart.y * steady, life.lid, life.pupil);
    });
    this.toWorld.setFromMatrix4(this.world.multiplyMatrices(this.head.matrixWorld, sculptToHead));
    this.flame.value = flame;
  }
}
