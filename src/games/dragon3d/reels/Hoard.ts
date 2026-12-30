import { DataTexture, Group, InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry, Vector3 } from 'three';
import { config, scene3d } from '../config';
import { clamp01, easeInOut } from '../gl/Timeline';
import { Tile } from './Tile';
import { restingPlace, type Resting } from './hoardLayout';

const H = scene3d.nest.hoard, M = scene3d.nest.move;
const { cols, rows } = config.grid;

interface Piece {
  tile: Tile; rest: Resting; delay: number; landed: boolean;
  home: { at: Vector3; tilt: number };
}

/** Soft dark spot on the ground. */
function blob(): DataTexture {
  const n = 32, px = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const r = Math.hypot((i % n) - 15.5, Math.floor(i / n) - 15.5) / 15.5;
    px[i * 4 + 3] = 255 * easeInOut(clamp01(1 - r));
  }
  const map = new DataTexture(px, n, n);
  map.needsUpdate = true;
  return map;
}

/**
 * The treasures of the nest. They lie on the ground behind the broken gates,
 * small ones far away and big ones in front, until they are pulled onto the
 * reels (`rise`); the returning dragon knocks them back to their places
 * (`sack`). One tile of its own for every cell: the tiles of the reels are
 * still flying about when the hoard comes into sight.
 */
export class Hoard {
  readonly group = new Group();
  private pieces: Piece[];
  private shadows = new InstancedMesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false, toneMapped: false, opacity: H.shadow }), cols * rows);
  private mode: 'lie' | 'rise' | 'sack' = 'lie';
  private age = 0;
  private span = 1;
  private bright = 1;
  private time = 0;
  private onLand: (at: Vector3) => void = () => undefined;
  private o = new Object3D();
  /** 1 = lit, less = dimmed behind the words. */
  light = 1;

  constructor() {
    this.pieces = Array.from({ length: cols * rows }, (_, i) => {
      const reel = Math.floor(i / rows), row = i % rows;
      const tile = new Tile(config.symbolIds[0]);
      tile.loose = true;
      tile.setWindow(false);
      return { tile, rest: restingPlace(reel, row), delay: 0, landed: false, home: { at: new Vector3(), tilt: 0 } };
    });
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = -2; // on the ground, under every treasure
    this.group.add(this.shadows, ...this.pieces.map(p => p.tile));
    this.group.visible = false;
  }

  /** On the ground, in sight. */
  lie(grid: string[][]): void {
    this.pieces.forEach((p, i) => p.tile.setSymbol(grid[Math.floor(i / rows)][i % rows]));
    this.start('lie', 1);
    this.bright = this.light = 1;
  }

  /** Up onto the reels, onto the cells of `tiles`: reel by reel, the nearest treasure first. */
  rise(tiles: Tile[], ms: number, onLand: (at: Vector3) => void): void {
    this.settle(tiles);
    this.onLand = onLand;
    this.pieces.forEach((p, i) => { p.delay = ((Math.floor(i / rows) * rows + (rows - 1 - (i % rows))) / (this.pieces.length - 1)) * (1 - M.each); });
    this.start('rise', ms);
  }

  /** What stood on the reels (`tiles`; the last one of a cell counts: a sticky wild) falls back to the ground, the middle first. */
  sack(tiles: Tile[], ms: number): void {
    this.settle(tiles);
    const far = (v: Vector3) => Math.hypot(v.x - config.canvas.width / 2, v.y + config.reelOffsetY! + config.reelAreaHeight / 2);
    for (const p of this.pieces) p.delay = Math.min(1, far(p.home.at) / config.reelAreaHeight) * (1 - M.each);
    this.start('sack', ms);
    this.bright = this.light = 1;
  }

  hide(): void { this.group.visible = false; }

  private start(mode: 'lie' | 'rise' | 'sack', ms: number): void {
    this.mode = mode;
    this.span = ms;
    this.age = 0;
    this.pieces.forEach((p) => { p.landed = false; });
    this.group.visible = true;
    this.update(0);
  }

  /** Learns the cells, and for the way back the symbols, from the tiles of the reels. */
  private settle(tiles: Tile[]): void {
    for (const tile of tiles) {
      const reel = Math.round((tile.position.x - config.reelOffsetX - config.symbol.width / 2) / config.reelWidth);
      const p = this.pieces[reel * rows + Math.round(tile.stripY / config.cellHeight)];
      if (!p) continue;
      p.home = { at: tile.position.clone(), tilt: tile.rotation.x };
      p.tile.setSymbol(tile.symbolId);
    }
  }

  update(dt: number): void {
    if (!this.group.visible) return;
    const ms = (dt * 1000) / 60;
    this.age += ms;
    this.time += ms;
    this.bright += (this.light - this.bright) * Math.min(1, dt * 0.12);
    this.pieces.forEach((p, i) => {
      const t = this.mode === 'lie' ? 0 : clamp01((this.age / this.span - p.delay) / M.each);
      const k = this.mode === 'sack' ? 1 - t * t : easeInOut(t); // 0 = on the ground, 1 = in its cell
      this.pose(p, k, i);
      if (this.mode !== 'rise' || t < 0.92 || p.landed) return;
      p.landed = true;
      this.onLand(p.home.at);
    });
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  private pose({ tile, rest, home }: Piece, k: number, i: number): void {
    const arc = Math.sin(k * Math.PI);
    tile.position.lerpVectors(rest.at, home.at, k);
    tile.position.y += arc * M.arc;
    tile.position.z += arc * M.forward;
    tile.rotation.set(rest.lean * (1 - k) + home.tilt * k, arc * rest.roll * M.spin, rest.roll * (1 - k));
    tile.scale.setScalar(rest.size + (1 - rest.size) * k);
    // now and then a treasure on the ground flares up
    const glint = ((this.time / H.glintMs + i * 0.618) % 1) * 5;
    tile.look((rest.light + (1 - rest.light) * k) * this.bright, k === 0 && glint < 1 ? Math.sin(glint * Math.PI) * H.glint : 0);
    const w = config.symbol.width * rest.size * 1.25 * (1 - k);
    this.o.position.set(rest.at.x, rest.at.y - config.symbol.height * rest.size * 0.4, rest.at.z - 2);
    this.o.scale.set(Math.max(w, 0.01), Math.max(w * 0.34, 0.01), 1);
    this.o.updateMatrix();
    this.shadows.setMatrixAt(i, this.o.matrix);
  }
}
