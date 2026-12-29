import { InstancedMesh, MeshStandardMaterial, Object3D } from 'three';
import { config, scene3d } from '../config';
import { uiTexture } from '../assets';
import { view } from '../gl/view';
import { coinGeometry } from '../world/coin';

const { width: W, height: H } = config.canvas;
const GRAVITY = 0.42;

interface Coin { alive: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; sx: number; sy: number; s: number }

/** Win coins: real 3D coins, one instanced draw call. Fountain from the win box, rain from the top (game px, y down), always behind the words. */
export class Coins {
  readonly mesh: InstancedMesh;
  private pool: Coin[];
  private o = new Object3D();
  private next = 0;
  private busy = false;

  constructor(order: number) {
    const n = scene3d.winCoins;
    // "transparent" only to be sorted between the shade and the title
    const rim = new MeshStandardMaterial({ color: 0xffb437, metalness: 1, roughness: 0.24, transparent: true });
    const map = uiTexture('coin');
    const side = new MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.7, metalness: 0.4, roughness: 0.35, transparent: true, toneMapped: false });
    this.mesh = new InstancedMesh(coinGeometry(11), [rim, side, side], n);
    this.mesh.renderOrder = order;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.pool = Array.from({ length: n }, () => ({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, sx: 0, sy: 0, s: 1 }));
  }

  private spawn(x: number, y: number, vx: number, vy: number, vz: number): void {
    const c = this.pool[this.next];
    this.next = (this.next + 1) % this.pool.length;
    const r = () => Math.random() - 0.5;
    Object.assign(c, { alive: true, x, y, z: -14, vx, vy, vz, rx: r() * 6, ry: r() * 6, sx: r() * 0.5, sy: r() * 0.4, s: 0.7 + Math.random() * 0.7 });
    this.busy = this.mesh.visible = true;
  }

  fountain(x: number, y: number, count: number, power: number): void {
    for (let i = 0; i < count; i++) {
      this.spawn(x + (Math.random() - 0.5) * 120, y, (Math.random() - 0.5) * 11 * power, -(9 + Math.random() * 9) * power, -Math.random() * 6);
    }
  }

  rain(count: number): void {
    for (let i = 0; i < count; i++) this.spawn(Math.random() * W, -30 - view.top, (Math.random() - 0.5) * 1.5, 2 + Math.random() * 4, -Math.random() * 3);
  }

  clear(): void {
    this.pool.forEach((c) => { c.alive = false; });
    this.mesh.visible = this.busy = false;
  }

  update(dt: number): void {
    if (!this.busy) return;
    this.busy = false;
    const { o, mesh } = this;
    this.pool.forEach((c, i) => {
      if (c.alive) {
        c.vy += GRAVITY * dt;
        c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
        c.rx += c.sx * dt; c.ry += c.sy * dt;
        c.alive = c.y < H + view.bottom + 60;
      }
      this.busy ||= c.alive;
      o.position.set(c.x, -c.y, c.z);
      o.rotation.set(c.rx, c.ry, 0);
      o.scale.setScalar(c.alive ? c.s : 0);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = this.busy;
  }
}
