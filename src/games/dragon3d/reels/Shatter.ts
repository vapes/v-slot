import { Euler, InstancedMesh, MeshStandardMaterial, Object3D, TetrahedronGeometry, Vector3 } from 'three';
import { config, scene3d } from '../config';
import type { Tile } from './Tile';

const S = scene3d.shatter;
const CX = config.reelOffsetX + config.reelAreaWidth / 2;
const CY = -(config.reelOffsetY! + config.reelAreaHeight / 2);
const rnd = (k: number) => (Math.random() - 0.5) * 2 * k;

interface Piece { home: Vector3; pos: Vector3; vel: Vector3; rot: Euler; spin: Vector3; size: number }

const piece = (x: number, y: number, z: number): Piece => ({
  home: new Vector3(x, y, z), pos: new Vector3(x, y, z), vel: new Vector3(), rot: new Euler(), spin: new Vector3(), size: 1,
});

/** Breaks the reel field: tiles fly at the player with stone splinters (`explode`), or just takes them away (`clear`). */
export class Shatter {
  readonly splinters: InstancedMesh;
  private tiles: { tile: Tile; p: Piece }[] = [];
  private stones: Piece[] = [];
  private mode: 'none' | 'explode' | 'clear' = 'none';
  private o = new Object3D();

  constructor() {
    this.splinters = new InstancedMesh(new TetrahedronGeometry(9), new MeshStandardMaterial({ color: 0x3a2a30, roughness: 0.9, flatShading: true, emissive: 0xff4a08, emissiveIntensity: 0.05 }), S.splinters);
    this.splinters.frustumCulled = false;
    this.splinters.visible = false;
  }

  explode(tiles: Tile[]): void {
    this.take(tiles, 'explode');
    tiles.forEach((t, i) => t.carve(Math.floor(i / config.grid.rows), i % config.grid.rows));
    for (const { p } of this.tiles) this.blast(p, 1);
    this.stones = Array.from({ length: S.splinters }, () => {
      const p = piece(CX + rnd(config.reelAreaWidth / 2), CY + rnd(config.reelAreaHeight / 2), rnd(20));
      p.size = 0.4 + Math.random() * 1.5;
      this.blast(p, 1.5);
      return p;
    });
    this.splinters.visible = true;
  }

  /** Takes the tiles out of sight, until `reset`. */
  clear(tiles: Tile[]): void {
    this.take(tiles, 'clear');
    for (const { tile } of this.tiles) tile.visible = false;
  }

  /** Hands the tiles back to their reels. */
  reset(): void {
    for (const { tile, p } of this.tiles) {
      tile.loose = false;
      tile.bare();
      tile.visible = true;
      tile.position.x = p.home.x; // the reel sets everything else
    }
    this.tiles = [];
    this.stones = [];
    this.mode = 'none';
    this.splinters.visible = false;
  }

  private take(tiles: Tile[], mode: 'explode' | 'clear'): void {
    this.reset();
    this.mode = mode;
    this.tiles = tiles.map((tile) => {
      tile.loose = true;
      tile.bare();
      const p = piece(tile.position.x, tile.position.y, tile.position.z);
      p.rot.copy(tile.rotation);
      return { tile, p };
    });
  }

  private blast(p: Piece, k: number): void {
    const dx = (p.pos.x - CX) / 220, dy = (p.pos.y - CY) / 220;
    const near = 1.35 - Math.min(1, Math.hypot(dx, dy)) * 0.6;
    p.vel.set(dx * S.spread * near + rnd(3), dy * S.spread * near + S.lift + rnd(3), (S.forward * near + rnd(5)) * (0.6 + Math.random() * 0.6)).multiplyScalar(k * 0.5 + 0.5);
    p.spin.set(rnd(S.spin), rnd(S.spin), rnd(S.spin * 0.7));
  }

  update(dt: number): void {
    if (this.mode !== 'explode') return;
    for (const { tile, p } of this.tiles) {
      this.fall(p, dt);
      tile.visible = p.pos.z < scene3d.cameraDistance - 120;
      tile.position.copy(p.pos);
      tile.rotation.copy(p.rot);
    }
    this.stones.forEach((p, i) => {
      this.fall(p, dt);
      this.o.position.copy(p.pos);
      this.o.rotation.copy(p.rot);
      this.o.scale.setScalar(p.pos.z < scene3d.cameraDistance - 120 ? p.size : 0);
      this.o.updateMatrix();
      this.splinters.setMatrixAt(i, this.o.matrix);
    });
    this.splinters.instanceMatrix.needsUpdate = true;
  }

  private fall(p: Piece, dt: number): void {
    p.vel.y -= S.gravity * dt;
    p.pos.addScaledVector(p.vel, dt);
    p.rot.x += p.spin.x * dt;
    p.rot.y += p.spin.y * dt;
    p.rot.z += p.spin.z * dt;
  }
}
