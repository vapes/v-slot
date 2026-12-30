import { Group } from 'three';
import {
  AnticipationDirector, createSymbolPicker, gameEvents, type ReelsPort, type SpinResult, type StickyCell, type WinResult,
} from '@/engine/headless';
import { config, scene3d } from '../config';
import { FlameBorder } from './FlameBorder';
import { Reel3D } from './Reel3D';
import { StoneWall } from './StoneWall';
import { TeaseFX } from './TeaseFX';
import { Tile } from './Tile';

const { reelStartInterval, scrollScreens, spinSpeed, turboSpeedMultiplier } = config.spin;
const COLS = config.grid.cols;

/** The four drums: spins, anticipation, win highlighting and the sticky wilds of the nest. */
export class Reels3D implements ReelsPort {
  readonly group = new Group();
  readonly wall = new StoneWall();
  private reels: Reel3D[] = [];
  private tease = new TeaseFX();
  private director: AnticipationDirector;
  private pending = new Map<number, { timer: ReturnType<typeof setTimeout>; start: () => void }>();
  private spinning = false;
  private ajar = false;
  private stopped = 0;
  private turbo = false;
  private onAllStopped: (() => void) | null = null;
  private blurPool: string[] | null = null;
  private sticky: { tile: Tile; flame: FlameBorder }[] = [];

  constructor() {
    const base = createSymbolPicker(config);
    const pick = () => (this.blurPool ? this.blurPool[Math.floor(Math.random() * this.blurPool.length)] : base());
    for (let i = 0; i < COLS; i++) {
      const reel = new Reel3D(i, pick);
      this.reels.push(reel);
      reel.group.add(this.wall.panels[i]);
      this.group.add(reel.group);
    }
    this.director = new AnticipationDirector(config, this.reels, this.tease);
    this.group.add(this.tease.group);
  }

  get isSpinning(): boolean { return this.spinning; }

  startSpin(result: SpinResult, onComplete: () => void, anticipate: boolean[] | null = null, suppressed?: () => boolean): void {
    if (!this.begin(onComplete, false)) return;
    const extra = this.director.plan(anticipate, suppressed);
    this.reels.forEach((reel, i) => {
      const start = (now = false) => {
        this.pending.delete(i);
        this.director.markStarted(i);
        reel.startSpin(result.grid[i], (scrollScreens[i] ?? i + 1) + extra[i], () => this.reelDone(), now);
      };
      if (i === 0 || reelStartInterval <= 0) start();
      else this.pending.set(i, { timer: setTimeout(() => start(), i * reelStartInterval), start: () => start(true) });
    });
  }

  startTurboSpin(result: SpinResult, onComplete: () => void): void {
    if (!this.begin(onComplete, true)) return;
    this.director.plan(null);
    this.reels.forEach((reel, i) => reel.startSpin(result.grid[i], 1, () => this.reelDone(), true));
  }

  /** The dragon's fire has reached the teasing reel. */
  ignite(reel: number): void { this.tease.ignite(reel); }

  forceStop(): void {
    if (!this.spinning) return;
    this.director.cancel();
    for (const { timer, start } of [...this.pending.values()]) {
      clearTimeout(timer);
      start();
    }
    const frames = config.reelAreaHeight / (spinSpeed * turboSpeedMultiplier);
    for (const reel of this.reels) reel.forceStop(frames);
  }

  private begin(onComplete: () => void, turbo: boolean): boolean {
    if (this.spinning) return false;
    this.spinning = true;
    this.turbo = turbo;
    this.stopped = 0;
    this.pending.clear();
    this.onAllStopped = onComplete;
    this.clearWins();
    return true;
  }

  private reelDone(): void {
    if (++this.stopped < COLS) return;
    this.spinning = false;
    this.onAllStopped?.();
  }

  update(dt: number): void {
    this.reels.forEach((reel, i) => {
      const before = reel.isSpinning;
      reel.update(dt);
      if (!before || reel.isSpinning) return;
      gameEvents.emit('reelLand', { reel: i });
      reel.visible.forEach((tile, row) => this.land(i, row, tile));
    });
    this.sticky.forEach(({ tile, flame }) => { tile.place(0, dt); flame.update(dt); });
    this.director.update(dt);
  }

  private land(reel: number, row: number, tile: Tile): void {
    const spec = config.landing(tile.symbolId, this.turbo);
    if (!spec) return;
    tile.startLanding(spec);
    gameEvents.emit('symbolLanding', { reel, row, symbol: tile.symbolId, turbo: this.turbo });
  }

  setBlurPool(symbols: string[] | null): void { this.blurPool = symbols?.length ? symbols : null; }

  snapTo(grid: string[][]): void {
    this.clearWins();
    grid.forEach((col, i) => this.reels[i].snapToTarget(col));
  }

  /** Every tile on the field, sticky wilds included. */
  get field(): Tile[] { return [...this.reels.flatMap(r => r.visible), ...this.sticky.map(s => s.tile)]; }

  /** Sticky wilds lose their flames (the tiles themselves are about to fly). */
  douse(): void { this.sticky.forEach((s) => { s.flame.on = false; }); }

  /** The two halves of the field as the leaves of a lift door: 0 = wide open (behind the frame), 1 = shut. */
  set doors(p: number) {
    const way = config.canvas.width / 2 * (1 - p);
    this.ajar = p < 1;
    this.reels.forEach((r, i) => { r.aside = i < COLS / 2 ? -way : way; });
  }

  /** The scenery is seen past the wall. */
  get open(): boolean { return this.ajar || this.wall.open; }

  /** Light of the whole field (until clearWins). */
  set light(v: number) {
    this.wall.light = v;
    this.eachCell((t) => { t.light = v; });
  }

  // ── wins ──
  showWins(result: SpinResult, cycleMs = 1500): void { this.highlight(result.wins, t => t.startWin(cycleMs)); }
  showWinsTurbo(result: SpinResult): void { this.highlight(result.wins, t => t.frameOnly()); }
  showWinLine(win: WinResult, cycleMs = 1500): void { this.highlight([win], t => t.startWin(cycleMs)); }

  clearWins(): void {
    this.eachCell(t => t.stopWin());
    this.light = 1;
    this.sticky.forEach(s => s.tile.stopWin());
  }

  /** Dims the field (until clearWins) and takes the symbols of some cells off it. */
  shade(taken: [number, number][], light: number): void {
    this.light = light;
    this.eachCell((t, reel, row) => {
      if (taken.some(([c, r]) => c === reel && r === row)) t.hollow();
    });
  }

  private highlight(wins: WinResult[], decorate: (t: Tile) => void): void {
    if (!wins.length) return;
    const won = new Set(wins.flatMap(w => w.positions.map(([r, row]) => `${r},${row}`)));
    this.wall.light = scene3d.reels.loserLight;
    this.eachCell((tile, r, row) => {
      const hit = won.has(`${r},${row}`);
      tile.light = hit ? 1 : scene3d.reels.loserLight;
      if (hit) decorate(tile);
      else tile.stopWin();
    });
    for (const { tile } of this.sticky) {
      if (won.has(tile.name)) decorate(tile);
      else tile.stopWin();
    }
  }

  private eachCell(fn: (t: Tile, reel: number, row: number) => void): void {
    this.reels.forEach((reel, r) => reel.visible.forEach((tile, row) => fn(tile, r, row)));
  }

  // ── sticky wilds (Dragon's Nest) ──
  addSticky(c: StickyCell): void {
    const tile = new Tile(c.symbol);
    tile.carve(c.reel, c.row); // symbols scroll by behind it
    tile.name = `${c.reel},${c.row}`;
    tile.stripY = c.row * config.cellHeight;
    tile.position.x = config.reelOffsetX + c.reel * config.reelWidth + config.symbol.width / 2;
    const body = new Group();
    body.position.z = scene3d.reels.stickyLift;
    body.add(tile);
    const flame = new FlameBorder(config.symbol.width - 6, config.symbol.height - 6, 13, 31, 0.6);
    flame.position.set(tile.position.x, -(config.reelOffsetY! + (c.row + 0.5) * config.cellHeight), 16);
    flame.on = true;
    tile.startLanding({ ms: 700, sweeps: 1, scale: 1.15, hue: 0, flash: 0.4, color: '' });
    this.group.add(body, flame);
    this.sticky.push({ tile, flame });
  }

  /** A letter flares up and is a wild from now on (it burns until clearSticky). */
  burnInto(reel: number, row: number, symbol: string): void {
    this.reels[reel].visible[row].setSymbol(symbol);
    this.addSticky({ reel, row, symbol, value: 0 });
  }

  clearSticky(): void {
    for (const { tile, flame } of this.sticky) {
      tile.parent?.removeFromParent();
      flame.removeFromParent();
      flame.geometry.dispose();
      flame.material.dispose();
    }
    this.sticky = [];
  }
}
