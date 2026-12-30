import {
  AnimationMixer, Group, LoopOnce, type AnimationAction, type AnimationClip, type Bone, type Mesh, type MeshStandardMaterial, type Object3D, type SkinnedMesh,
  Vector3,
} from 'three';
import { config, scene3d } from '../config';
import { aimChain } from './aim';
import { DragonEyes } from './DragonEyes';
import { DragonLife, follow } from './DragonLife';
import type { Pose } from './flight';
import { isSails, orderSails, translucent } from './sails';
import { silhouette } from './silhouette';
import { skinLight } from './skinLight';
import { liftHead, towardsPlayer } from './headLift';
import { PawGrip } from './PawGrip';
import type { FireBreath, JetShape } from './FireBreath';

type Clip = 'idle' | 'roar' | 'fly';

interface Breath { target: () => Vector3; ms: number; age: number; power: number; shape: JetShape; onHit?: () => void }

const X = new Vector3(1, 0, 0);

/**
 * The rigged dragon hanging on the reel frame by its front paws (`PawGrip`). Authored clips (idle / roar / fly)
 * drive the body; on top of them the neck and head aim at `look`, the jaw
 * opens for fire and the breath leaves the real mouth position.
 */
export class Dragon {
  readonly group = new Group();
  private mixer: AnimationMixer;
  private actions = {} as Record<Clip, AnimationAction>;
  private current: Clip = 'idle';
  private chain: { bone: Bone; share: number }[];
  private jaw: Bone;
  /** How far the jaw is shut at rest, 0..1. */
  private calm = 0;
  private head: Bone;
  private skin: MeshStandardMaterial;
  /** The wing membranes, see-through. */
  private sails: SkinnedMesh;
  /** Golden light from below; brighter while it breathes fire. */
  private under: { value: number }[];
  /** Where the head points, and the eyes, which are there first. */
  private look = new Vector3();
  private eyeLook = new Vector3();
  private eyes: DragonEyes;
  private life = new DragonLife();
  private lookGoal = new Vector3();
  private aim = 0;
  private aimGoal = scene3d.dragon.gaze;
  private mouthOpen = 0;
  private breath: Breath | null = null;
  private mouthAt = new Vector3();
  private time = 0;
  private drop = 0;
  /** Free flight: overrides the perch behind the frame. */
  private pose: Pose | null = null;
  /** Head and neck are drawn over the reels while the dragon sits on its perch, px. */
  private lift: { value: number };
  private grip: PawGrip;

  constructor(gltf: { scene: Object3D; animations: AnimationClip[] }, private fire: FireBreath) {
    const d = scene3d.dragon;
    const bone = (prefix: string): Bone => {
      let found: Object3D | undefined;
      gltf.scene.traverse((o) => { if (!found && o.name.startsWith(prefix)) found = o; });
      if (!found) throw new Error(`dragon.glb: no bone ${prefix}`);
      return found as Bone;
    };
    this.head = bone('head1');
    this.jaw = bone('ago1');
    this.chain = [{ bone: bone('neck1'), share: 0.22 }, { bone: bone('neck2'), share: 0.35 }, { bone: this.head, share: 0.85 }];
    let body: SkinnedMesh | undefined, sails: SkinnedMesh | undefined;
    gltf.scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      if (isSails(m)) sails = m as SkinnedMesh;
      else body = m as SkinnedMesh;
    });
    this.skin = body!.material as MeshStandardMaterial;
    this.sails = sails!;
    this.lift = liftHead(body!, new Map(this.chain.map(({ bone: b }, i) => [b, [0.3, 0.7, 1][i]])));
    translucent(this.thin);
    this.under = [this.skin, this.thin].map((skin, i) => {
      silhouette(skin, i ? 'dragon-sails' : 'dragon');
      skin.envMapIntensity = 0.55;
      return skinLight(skin);
    });
    this.eyes = new DragonEyes(body!, this.head);
    this.group.add(gltf.scene);
    this.grip = new PawGrip(gltf.scene);
    this.group.scale.setScalar(d.scale);
    this.group.position.set(d.x, -d.y, d.z);
    this.group.rotation.set(d.pitch, d.yaw, 0, 'YXZ');

    this.mixer = new AnimationMixer(gltf.scene);
    for (const name of ['idle', 'roar', 'fly'] as const) {
      this.actions[name] = this.mixer.clipAction(gltf.animations.find(a => a.name === name)!);
    }
    this.actions.roar.setLoop(LoopOnce, 1).clampWhenFinished = true;
    this.actions.idle.play();
    this.mixer.addEventListener('finished', () => this.play('idle'));
    this.lookGoal.set(d.x + 220, -420, 500);
    this.look.copy(this.lookGoal);
    this.eyeLook.copy(this.lookGoal);
  }

  private get thin(): MeshStandardMaterial { return this.sails.material as MeshStandardMaterial; }

  play(name: Clip, fade = 0.35): void {
    if (this.current === name && name !== 'roar') return;
    const next = this.actions[name].reset();
    next.timeScale = name === 'roar' ? scene3d.dragon.roarSpeed : 1;
    if (name === 'roar') next.time = scene3d.dragon.roarFrom;
    next.crossFadeFrom(this.actions[this.current], fade, false).play();
    this.current = name;
  }

  /** Where the dragon sits between flights (or is right now, with the drop of a roar). */
  get perch(): Pose {
    const d = scene3d.dragon;
    const { breath, flinch } = d.life, { life } = this;
    return [d.x, d.y + this.drop - life.chest * breath.liftPx - life.flinch * flinch.px, d.z - this.drop * 1.5 - life.flinch * flinch.px * 2, d.scale, d.yaw, d.pitch];
  }

  /** Where it is right now, flying or not. */
  get at(): Pose { return this.pose ?? this.perch; }
  get flying(): boolean { return !!this.pose; }

  /** Takes the dragon off its perch; `null` = back on it. */
  fly(pose: Pose | null): void { this.pose = pose; }

  lookAt(p: Vector3): void {
    this.lookGoal.copy(p);
  }

  /** A tap at a place of the screen (game px): on its head it starts back and blinks. */
  touch(x: number, y: number): boolean {
    const at = this.head.getWorldPosition(new Vector3()).lerp(this.mouth(), 0.5);
    const { width, height } = config.canvas, near = scene3d.cameraDistance / (scene3d.cameraDistance - at.z);
    const dx = width / 2 + (at.x - width / 2) * near - x, dy = height / 2 + (-at.y - height / 2) * near - y;
    const hit = !this.pose && Math.hypot(dx, dy) < scene3d.dragon.life.flinch.headPx;
    if (hit) this.life.poke();
    return hit;
  }

  /** Breathes fire at a (moving) target; a new breath replaces the running one. `onHit`: the first flames have arrived. */
  breathe(target: () => Vector3, ms: number, power = 1, shape: Partial<JetShape> = {}, onHit?: () => void): void {
    const f = scene3d.fire;
    this.breath = { target, ms, age: 0, power, shape: { rate: f.rate, size: f.size, life: f.life, spread: f.spread, ...shape }, onHit };
  }

  stopBreath(): void {
    if (this.breath) this.breath.ms = Math.min(this.breath.ms, this.breath.age);
  }

  get breathing(): boolean { return !!this.breath; }

  update(dt: number): void {
    this.time += dt / 60;
    this.mixer.update(dt / 60);
    const b = this.breath;
    const d = scene3d.dragon;
    if (b) {
      b.age += (dt * 1000) / 60;
      this.lookGoal.copy(b.target());
      if (b.age > b.ms + d.jawMs) this.breath = null;
    }
    const blowing = !!b && b.age > d.jawMs && b.age < b.ms + d.jawMs;
    this.life.update((dt * 1000) / 60, !this.pose && this.current === 'idle', !!b);
    this.eyeLook.lerp(this.lookGoal, follow((dt * 1000) / 60, d.life.eyes.ms));
    this.look.lerp(this.lookGoal, Math.min(1, dt * (b ? 0.16 : 0.045)));
    // the roar clip throws the head back by itself: let it, unless there is fire to aim
    this.aimGoal = b ? 1 : this.current === 'idle' && !this.pose ? d.gaze : 0;
    this.aim += (this.aimGoal - this.aim) * Math.min(1, dt * 0.1);
    this.sway();
    // the roar rears up: step back and down so the head stays on screen
    const rear = this.current === 'roar' ? d.roarDrop : 0;
    this.drop += (rear - this.drop) * Math.min(1, dt * 0.06);
    const [x, y, z, scale, yaw, pitch, roll] = this.at;
    this.group.position.set(x, -y, z);
    this.group.rotation.set(pitch, yaw, roll ?? 0, 'YXZ');
    this.group.scale.setScalar(scale);
    orderSails(this.sails, z);
    this.lift.value += ((this.pose ? 0 : d.headLift) - this.lift.value) * Math.min(1, dt * 0.2);
    this.grip.update(dt, !this.pose);
    aimChain(this.chain, this.look, this.aim);

    const open = b && b.age < b.ms + d.jawMs ? 1 : this.current === 'roar' ? 0 : this.pose ? 0.75 : 0.12 + 0.1 * Math.sin(this.time * 1.7);
    this.mouthOpen += (open - this.mouthOpen) * Math.min(1, dt * 0.22);
    // at rest the mouth is shut but for a breath (the idle clip gapes); fire, roar and flight open it
    const calm = !b && !this.pose && this.current === 'idle' ? d.jawRest.calm : 0;
    this.calm += (calm - this.calm) * Math.min(1, dt * 0.12);
    this.jaw.rotation.x += (d.jawRest.angle - this.jaw.rotation.x) * this.calm;
    this.jaw.rotateOnAxis(X, -this.mouthOpen * d.jawAngle);
    this.group.updateMatrixWorld(true);
    this.eyes.update(this.eyeLook, this.life, this.fire.glow);

    if (b?.onHit && b.age > d.jawMs + b.shape.life * 1000 * scene3d.fire.reach) {
      b.onHit();
      b.onHit = undefined;
    }
    if (b && blowing) this.fire.jet(this.mouth(), this.look, b.power, dt, b.shape);
    this.skin.emissiveIntensity = this.thin.emissiveIntensity = d.glow * (0.8 + 0.2 * Math.sin(this.time * 2.3)) + this.fire.glow * 0.8;
    for (const u of this.under) u.value = d.under.power + this.fire.glow * d.under.breath;
  }

  /** Small procedural drift, so the idle loop never looks looped. */
  private sway(): void {
    const t = this.time;
    this.look.x += Math.sin(t * 0.7) * 0.7;
    this.look.y += Math.sin(t * 0.93) * 0.5;
  }

  /** Where the open mouth is seen (with the lift): the fire starts there. */
  mouth(): Vector3 {
    const [x, y, z] = scene3d.dragon.mouth;
    return towardsPlayer(this.head.localToWorld(this.mouthAt.set(x, y, z)), this.lift.value);
  }
}
