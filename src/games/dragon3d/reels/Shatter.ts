import { Euler, InstancedMesh, MeshStandardMaterial, Object3D, TetrahedronGeometry, Vector3 } from 'three';
import { cellSymbol } from '@/engine/headless';
import { config, scene3d } from '../config';
import { clamp01, easeOut } from '../gl/Timeline';
import type { Tile } from './Tile';

const S = scene3d.shatter;
const N = scene3d.nest, L = N.loot;
/** Where the treasures lie in the hoard, shares of the window (measured in nest_heap.webp). */
const SPOTS: Record<string, number[][]> = N.spots;
const EX = config.canvas.width / 2, EY = -config.canvas.height / 2;
const CX = config.reelOffsetX + config.reelAreaWidth / 2;
const CY = -(config.reelOffsetY! + config.reelAreaHeight / 2);
const rnd = (k: number) => (Math.random() - 0.5) * 2 * k;

interface Piece { home: Vector3; pos: Vector3; vel: Vector3; rot: Euler; spin: Vector3; size: number; delay: number }

const piece = (x: number, y: number, z: number): Piece => ({
  home: new Vector3(x, y, z), pos: new Vector3(x, y, z), vel: new Vector3(), rot: new Euler(), spin: new Vector3(), size: 1, delay: 0,
});

/** Breaks the reel field: tiles fly at the player (`explode`), with stone splinters; brings the treasures out of the nest (`loot`) and back into it (`sack`). */
export class Shatter {
  readonly splinters: InstancedMesh;
  private tiles: { tile: Tile; p: Piece }[] = [];
  private stones: Piece[] = [];
  private mode: 'none' | 'explode' | 'loot' | 'sack' = 'none';
  private age = 0;
  private span = 1;
  private landed = new Set<Tile>();
  private onLand: (at: Vector3) => void = () => undefined;
  private o = new Object3D();

  constructor() {
    this.splinters = new InstancedMesh(new TetrahedronGeometry(9), new MeshStandardMaterial({ color: 0x3a2a30, roughness: 0.9, flatShading: true, emissive: 0xff4a08, emissiveIntensity: 0.05 }), S.splinters);
    this.splinters.frustumCulled = false;
    this.splinters.visible = false;
  }

  explode(tiles: Tile[]): void {
    this.take(tiles, 'explode');
    for (const { p } of this.tiles) this.blast(p, 1);
    this.stones = Array.from({ length: S.splinters }, () => {
      const p = piece(CX + rnd(config.reelAreaWidth / 2), CY + rnd(config.reelAreaHeight / 2), rnd(20));
      p.size = 0.4 + Math.random() * 1.5;
      this.blast(p, 1.5);
      return p;
    });
    this.splinters.visible = true;
  }

  /** The treasures fly out of the hoard into their cells, reel by reel, the bottom one first; `onLand` for each. */
  loot(tiles: Tile[], ms: number, onLand: (at: Vector3) => void): void {
    this.gather(tiles, 'loot', ms);
    this.onLand = onLand;
    const rows = config.grid.rows, all = Math.max(1, tiles.length - 1);
    this.tiles.forEach(({ tile, p }, i) => {
      const reel = Math.floor(i / rows), row = i % rows;
      p.delay = ((reel * rows + (rows - 1 - row)) / all) * (1 - L.each);
      tile.solid = 0;
    });
  }

  /** The dragon knocks everything back into the hoard within `ms`, the middle first. */
  sack(tiles: Tile[], ms: number): void {
    this.gather(tiles, 'sack', ms);
    for (const { p } of this.tiles) p.delay = Math.min(1, Math.hypot(p.home.x - CX, p.home.y - CY) / config.reelAreaHeight) * (1 - L.each);
  }

  private gather(tiles: Tile[], mode: 'loot' | 'sack', ms: number): void {
    this.take(tiles, mode);
    this.span = (ms * 60) / 1000;
    for (const { tile, p } of this.tiles) {
      const spots = SPOTS[cellSymbol(tile.symbolId)] ?? SPOTS.gold;
      const [u, v] = spots[Math.floor(Math.random() * spots.length)];
      const k = 1 + N.depth.heap / scene3d.cameraDistance;
      const x = config.reelOffsetX + u * config.reelAreaWidth, y = config.reelOffsetY! + v * config.reelAreaHeight;
      p.vel.set(EX + (x - EX) * k, EY - (y + EY) * k, 20 - N.depth.heap); // its place in the hoard
      p.spin.set(rnd(L.spin), rnd(L.spin), rnd(L.spin));
      p.size = 0;
    }
  }

  /** Hands the tiles back to their reels. */
  reset(): void {
    for (const { tile, p } of this.tiles) {
      tile.loose = false;
      tile.solid = 1;
      tile.visible = true;
      tile.position.x = p.home.x; // the reel sets everything else
    }
    this.tiles = [];
    this.stones = [];
    this.mode = 'none';
    this.splinters.visible = false;
  }

  private take(tiles: Tile[], mode: 'explode' | 'loot' | 'sack'): void {
    this.reset();
    this.mode = mode;
    this.age = 0;
    this.landed.clear();
    this.tiles = tiles.map((tile) => {
      tile.loose = true;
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
    if (this.mode === 'none') return;
    this.age += dt;
    for (const { tile, p } of this.tiles) {
      if (this.mode === 'explode') this.fall(p, dt);
      else this.carry(tile, p);
      tile.visible = p.size > 0.02 && p.pos.z < scene3d.cameraDistance - 120;
      tile.position.copy(p.pos);
      tile.rotation.copy(p.rot);
      tile.scale.setScalar(Math.max(p.size, 0.01));
    }
    if (this.mode === 'explode') this.stones.forEach((p, i) => {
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

  /** Between the hoard (`vel`) and the cell (`home`), in an arc towards the player. */
  private carry(tile: Tile, p: Piece): void {
    const t = clamp01((this.age / this.span - p.delay) / L.each);
    const out = this.mode === 'loot';
    const k = out ? easeOut(t) : 1 - t * t;
    const arc = Math.sin(k * Math.PI);
    p.pos.lerpVectors(p.vel, p.home, k);
    p.pos.y += arc * L.arc;
    p.pos.z += arc * L.forward * (out ? 1 : 0.35);
    p.rot.set(p.spin.x * (1 - k) * 3, p.spin.y * (1 - k) * 3, p.spin.z * (1 - k) * 2);
    p.size = t <= 0 && out ? 0 : L.small + (1 - L.small) * k;
    if (!out && t >= 1) p.size = 0;
    tile.solid = out ? clamp01((t - 0.8) / 0.2) * N.glass : N.glass * clamp01(1 - t * 5);
    if (!out || t < 0.9 || this.landed.has(tile)) return;
    this.landed.add(tile);
    this.onLand(p.home);
  }
}
