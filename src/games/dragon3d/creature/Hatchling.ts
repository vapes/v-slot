import {
  type AnimationAction, AnimationMixer, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, SphereGeometry, Vector3,
} from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { babyModel, symbolTexture } from '../assets';
import { scene3d } from '../config';
import { clamp01, easeOutBack } from '../gl/Timeline';
import type { Pose } from './flight';
import { EGG, eggShell } from './eggShell';
import { isSails, orderSails, translucent } from './sails';
import { silhouette } from './silhouette';

const H = scene3d.hatch;
const WING_BEAT = 1.7;
const AT = new Vector3();
let shell: ReturnType<typeof eggShell> | undefined;

/** One 3D egg with a baby dragon inside: a small copy of the big one with a baby's big head. */
export class Hatchling extends Group {
  private cup: Mesh;
  private shards: { mesh: Mesh; way: Vector3; spin: Vector3 }[];
  private shellMat: MeshStandardMaterial;
  private core = new Mesh(new SphereGeometry(1, 20, 14), new MeshBasicMaterial({ color: 0xffa030, toneMapped: false, transparent: true }));
  /** The baby itself: leaves the egg and flies on its own (SkyChase). */
  readonly body = new Group();
  private skins: MeshStandardMaterial[] = [];
  private sails: Object3D | undefined;
  private head: Object3D | undefined;
  private mixer: AnimationMixer;
  private wings: AnimationAction;

  constructor(private yaw: number) {
    super();
    shell ??= eggShell();
    const map = symbolTexture('egg');
    this.shellMat = new MeshStandardMaterial({
      map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.55, bumpMap: map, bumpScale: 2,
      roughness: 0.4, envMapIntensity: 0.3, side: DoubleSide, toneMapped: false,
    });
    this.cup = new Mesh(shell.cup, this.shellMat);
    this.shards = shell.shards.map((g, i, all) => {
      const phi = ((i + 0.5) / all.length) * Math.PI * 2;
      return {
        mesh: new Mesh(g, this.shellMat),
        way: new Vector3(Math.sin(phi) * 1.1, 1 + Math.random() * 0.5, Math.cos(phi) * 0.8 + 0.5),
        spin: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9),
      };
    });
    this.core.scale.set(EGG.rx * 0.86, EGG.ry * 0.86, EGG.rx * 0.86);

    const { scene, animations } = babyModel();
    const model = clone(scene);
    model.traverse((o) => {
      if (o.name.startsWith('head1')) this.head = o;
      const m = o as Mesh;
      if (!m.isMesh) return;
      const skin = (m.material as MeshStandardMaterial).clone(); // without the big dragon's head lift
      m.material = skin;
      this.skins.push(skin);
      if (isSails(m)) { this.sails = m; translucent(skin, H.baby.sails); }
      silhouette(skin, isSails(m) ? 'baby-sails' : 'baby');
    });
    this.body.add(model);
    this.body.visible = false;
    this.mixer = new AnimationMixer(model);
    const clip = this.mixer.clipAction(animations.find(a => a.name === 'fly')!);
    clip.time = Math.random();
    clip.timeScale = WING_BEAT;
    this.wings = clip;
    clip.play();
    this.add(this.core, this.cup, ...this.shards.map(s => s.mesh), this.body);
  }

  /** The egg shakes harder and harder, light breaks out of the crack; p 0..1. */
  crack(p: number): void {
    const jolt = Math.sin(p * Math.PI * H.jolts) ** 2 * p;
    this.rotation.z = Math.sin(p * 74) * 0.2 * jolt;
    this.position.y = jolt * 5;
    const open = clamp01((p - 0.35) / 0.65);
    this.shards.forEach(({ mesh, way }) => mesh.position.set(way.x * open * 1.5, open * 4.5, way.z * open * 1.5));
    this.shellMat.emissiveIntensity = 0.55 + open * 0.5 + jolt * 0.35;
  }

  /** Shards fly, the baby climbs out with open wings; p 0..1. */
  hatch(p: number): void {
    this.rotation.z = this.position.y = 0;
    const t = p * H.hatchMs / 1000;
    for (const { mesh, way, spin } of this.shards) {
      mesh.position.set(way.x * 150 * t, 4.5 + way.y * 210 * t - 330 * t * t, way.z * 130 * t);
      mesh.rotation.set(spin.x * t, spin.y * t, spin.z * t);
      mesh.scale.setScalar(Math.max(0.001, 1 - p ** 3));
    }
    this.core.material.opacity = 1 - clamp01(p * 2.5);
    this.core.visible = p < 0.4; // invisible but still in the depth buffer it would punch a hole into the fire
    this.shellMat.emissiveIntensity = 1.4 - 0.85 * p;
    const out = easeOutBack(clamp01(p * 1.5), 1.6);
    const b = H.baby;
    this.body.visible = true;
    this.body.position.set(b.x, b.fromY + (b.y - b.fromY) * out, b.z);
    this.body.rotation.set(0.15, this.yaw + (1 - clamp01(p * 1.3)) * 2.4, 0);
    this.body.scale.setScalar(b.scale * (0.25 + 0.75 * out));
  }

  /** The empty cup burns away after the baby has left; p 0..1. */
  fade(p: number): void { this.cup.scale.setScalar(Math.max(0.001, 1 - clamp01(p))); }

  /** Free flight, on its own (`body` has left the egg). */
  fly([x, y, z, scale, yaw, pitch, roll]: Pose): void {
    this.wings.timeScale = WING_BEAT * H.wings;
    this.body.position.set(x, -y, z);
    this.body.rotation.set(pitch, yaw, roll ?? 0, 'YXZ');
    this.body.scale.setScalar(scale);
  }

  /** Where the baby is (world). */
  whereIs(out: Vector3): Vector3 { return this.body.getWorldPosition(out); }

  /** Still in its egg. */
  get home(): boolean { return this.body.parent === this; }

  /** Its pose, to start a flight from. */
  get pose(): Pose {
    const { x, y, z } = this.whereIs(new Vector3());
    return [x, -y, z, this.body.getWorldScale(new Vector3()).x, this.body.rotation.y, this.body.rotation.x];
  }

  update(dt: number): void {
    if (!this.body.visible) return;
    this.mixer.update(dt / 60);
    if (this.sails) orderSails(this.sails, this.whereIs(AT).z);
    this.head?.scale.setScalar(H.baby.head);
  }

  dispose(): void {
    this.removeFromParent();
    this.body.removeFromParent();
    this.shellMat.dispose();
    for (const s of this.skins) s.dispose();
    this.core.geometry.dispose();
    this.core.material.dispose();
    this.mixer.stopAllAction();
  }
}
