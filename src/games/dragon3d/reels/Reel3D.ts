import { Group } from 'three';
import { config } from '../config';
import { easeOutBack } from '../gl/Timeline';
import { Tile } from './Tile';

type State = 'idle' | 'bounceUp' | 'spinUp' | 'spinning' | 'bounceDown' | 'settling' | 'entering';

const ROWS = config.grid.rows;
const CELL = config.cellHeight;
const S = config.spin;

/**
 * One drum. The strip motion is the engine reel's (bounce up → accelerate →
 * scroll a distance → bounce down → settle, tiles recycled from the bottom to
 * the top), with the same config.spin feel; Tile.place() bends it onto the drum.
 */
export class Reel3D {
  readonly group = new Group();
  private tiles: Tile[] = [];
  private state: State = 'idle';
  private offset = 0;
  private speed = 0;
  private maxSpeed = 0;
  private frame = 0;
  private scrolled = 0;
  private blurDistance = 0;
  private totalDistance = 0;
  private placed = 0;
  private targets: string[] | null = null;
  private onStop: (() => void) | null = null;
  /** Share of the bounce + settle length (fast spins and STOP: cfg.timing.fastLandFactor). */
  private land = 1;
  private entry = { from: 0, frames: 1, delay: 0 };

  constructor(index: number, private pickBlur: () => string) {
    for (let i = 0; i < ROWS + 2; i++) {
      const tile = new Tile(pickBlur());
      tile.stripY = (i - 1) * CELL;
      tile.position.x = config.reelOffsetX + index * config.reelWidth + config.symbol.width / 2;
      this.group.add(tile);
      this.tiles.push(tile);
    }
  }

  /** Visible cells, top → bottom. */
  get visible(): Tile[] { return this.tiles.slice(1, 1 + ROWS); }

  /** See Tile.solid; the cells above and below the window too. */
  set solid(v: number) { for (const t of this.tiles) t.solid = v; }

  /** True until the drum has landed on its targets. */
  get isSpinning(): boolean { return this.state === 'bounceUp' || this.state === 'spinUp' || this.state === 'spinning'; }

  startSpin(targets: string[], screens: number, onStop: () => void, fast = false): void {
    this.targets = targets;
    this.onStop = onStop;
    this.state = fast ? 'spinning' : 'bounceUp';
    this.maxSpeed = S.spinSpeed * (fast ? S.turboSpeedMultiplier : 1);
    this.land = fast ? config.timing.fastLandFactor : 1;
    this.speed = fast ? this.maxSpeed : 0;
    this.scrolled = this.placed = this.frame = 0;
    this.blurDistance = screens * ROWS * CELL;
    this.totalDistance = this.blurDistance + ROWS * CELL;
    for (const t of this.tiles) { t.stopWin(); t.cancelLanding(); }
  }

  /** The whole drum rides in from below (`side` 1) or from above (-1). */
  enter(ids: string[], side: 1 | -1, frames: number, delay: number): void {
    this.snapToTarget(ids);
    this.entry = { from: side * (ROWS + 1.2) * CELL, frames, delay };
    this.state = 'entering';
    this.frame = 0;
    this.offset = this.entry.from;
  }

  /** Anticipation: raise the top speed. */
  boost(multiplier: number): void { this.maxSpeed = S.spinSpeed * multiplier; }

  /** Slam stop: land in exactly `frames` frames (same for every reel). */
  forceStop(frames: number): void {
    if (!this.isSpinning) return;
    this.land = config.timing.fastLandFactor;
    if (this.state === 'bounceUp') this.startBlur();
    if (this.scrolled < this.blurDistance) {
      this.blurDistance = this.scrolled;
      this.totalDistance = this.blurDistance + ROWS * CELL;
    }
    this.speed = this.maxSpeed = Math.max((this.totalDistance - this.scrolled) / frames, 1);
    this.state = 'spinning';
  }

  update(dt: number): void {
    this.step(dt);
    for (const t of this.tiles) t.place(this.offset, dt);
  }

  private startBlur(): void {
    this.offset = 0;
    for (const t of this.tiles) t.light = S.blurAlpha;
  }

  private step(dt: number): void {
    this.frame += dt;
    if (this.state === 'entering') {
      const { from, frames, delay } = this.entry;
      const p = Math.min(Math.max(this.frame - delay, 0) / frames, 1);
      this.offset = from * (1 - easeOutBack(p, 0.7));
      if (p >= 1) this.state = 'idle';
    } else if (this.state === 'bounceUp') {
      const p = Math.min(this.frame / S.bounceUp.duration, 1);
      this.offset = -(1 - (1 - Math.min(p * 2, 1)) ** 3) * Math.sin(p * Math.PI) * S.bounceUp.amount * CELL;
      if (p < 1) return;
      this.startBlur();
      this.state = 'spinUp';
    } else if (this.state === 'spinUp' || this.state === 'spinning') {
      this.speed = Math.min(this.maxSpeed, this.speed + S.acceleration * dt);
      if (this.speed === this.maxSpeed) this.state = 'spinning';
      this.scroll(this.speed * dt);
      if (this.scrolled < this.totalDistance) return;
      this.snapToTarget();
      this.state = 'bounceDown';
      this.frame = 0;
    } else if (this.state === 'bounceDown') {
      const p = Math.min(this.frame / (S.bounceDown.duration * this.land), 1);
      this.offset = Math.sin(p * Math.PI) * (1 - p) ** 2 * S.bounceDown.amount * CELL;
      if (p < 1) return;
      this.offset = 0;
      this.state = 'settling';
      this.frame = 0;
    } else if (this.state === 'settling' && this.frame >= S.settle.duration * this.land) {
      this.state = 'idle';
      const cb = this.onStop;
      this.onStop = null;
      cb?.();
    }
  }

  private scroll(delta: number): void {
    this.scrolled += delta;
    for (const t of this.tiles) t.stripY += delta;
    for (const t of this.tiles) {
      if (t.stripY <= (ROWS + 1) * CELL) continue;
      t.stripY = Math.min(...this.tiles.map(o => o.stripY)) - CELL;
      if (this.scrolled >= this.blurDistance && this.placed < ROWS && this.targets) {
        t.setSymbol(this.targets[ROWS - 1 - this.placed++]); // the first one in ends at the bottom
        t.light = 1;
      } else {
        t.setSymbol(this.pickBlur());
        t.light = S.blurAlpha;
      }
    }
  }

  /** Show the targets (or `ids`) at once. */
  snapToTarget(ids?: string[]): void {
    if (ids) this.targets = ids;
    const targets = this.targets;
    if (!targets) return;
    this.tiles.sort((a, b) => a.stripY - b.stripY);
    this.tiles.forEach((t, i) => {
      t.stripY = (i - 1) * CELL;
      t.light = 1;
      t.setSymbol(i >= 1 && i <= ROWS ? targets[i - 1] : this.pickBlur());
    });
    this.offset = 0;
  }
}
