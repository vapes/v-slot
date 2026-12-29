import {
  type AnimationAction, AnimationMixer, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, SphereGeometry, Vector3,
} from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { dragonModel, symbolTexture } from '../assets';
import { scene3d } from '../config';
import { clamp01, easeOutBack } from '../gl/Timeline';
import { EGG, eggShell } from './eggShell';

const H = scene3d.hatch;
const WING_BEAT = 1.7;
let shell: ReturnType<typeof eggShell> | undefined;

/** One 3D egg with a baby dragon inside: a small copy of the big one with a baby's big head. */
export class Hatchling extends Group {
  private cup: Mesh;
  private shards: { mesh: Mesh; way: Vector3; spin: Vector3 }[];
  private shellMat: MeshStandardMaterial;
  private core = new Mesh(new SphereGeometry(1, 20, 14), new MeshBasicMaterial({ color: 0xffa030, toneMapped: false, transparent: true }));
  private baby = new Group();
  private skin: MeshStandardMaterial;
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

    const { scene, animations } = dragonModel();
    const body = clone(scene);
    let skin: MeshStandardMaterial | undefined;
    body.traverse((o) => {
      if (o.name.startsWith('head1')) this.head = o;
      const m = o as Mesh;
      if (m.isMesh) m.material = skin = (m.material as MeshStandardMaterial).clone(); // without the big dragon's head lift
    });
    this.skin = skin!;
    this.baby.add(body);
    this.baby.visible = false;
    this.mixer = new AnimationMixer(body);
    const clip = this.mixer.clipAction(animations.find(a => a.name === 'fly')!);
    clip.time = Math.random();
    clip.timeScale = WING_BEAT;
    this.wings = clip;
    clip.play();
    this.add(this.core, this.cup, ...this.shards.map(s => s.mesh), this.baby);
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
    this.baby.visible = true;
    this.baby.position.set(b.x, b.fromY + (b.y - b.fromY) * out, b.z);
    this.baby.rotation.set(0.15, this.yaw + (1 - clamp01(p * 1.3)) * 2.4, 0);
    this.baby.scale.setScalar(b.scale * (0.25 + 0.75 * out));
  }

  /** Runs from the fire: a startled hop, a turn, then off to the right by `way` px; the cup stays behind and burns away. p 0..1. */
  flee(p: number, way: number): void {
    const b = H.baby, c = H.chase;
    const turn = clamp01(p / 0.22), run = clamp01((p - 0.1) / 0.9) ** 1.7;
    this.wings.timeScale = WING_BEAT * (1 + (c.wings - 1) * turn);
    this.baby.position.set(b.x + way * run, b.y + c.hop * Math.sin(turn * Math.PI / 2) + Math.sin(p * 21 + this.yaw * 4) * 16 * turn * (1 - p), b.z);
    this.baby.rotation.set(0.15 * (1 - turn), this.yaw + (Math.PI / 2 - this.yaw) * turn, 0);
    this.cup.scale.setScalar(Math.max(0.001, 1 - clamp01((p - 0.15) * 2)));
  }

  /** Where the baby is (world). */
  whereIs(out: Vector3): Vector3 { return this.baby.getWorldPosition(out); }

  update(dt: number): void {
    if (!this.baby.visible) return;
    this.mixer.update(dt / 60);
    this.head?.scale.setScalar(H.baby.head);
  }

  dispose(): void {
    this.removeFromParent();
    this.shellMat.dispose();
    this.skin.dispose();
    this.core.geometry.dispose();
    this.core.material.dispose();
    this.mixer.stopAllAction();
  }
}
