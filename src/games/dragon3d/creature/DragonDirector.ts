import { type Group, Vector3 } from 'three';
import { config, scene3d } from '../config';
import { gameEvents } from '@/engine/headless';
import type { Timeline } from '../gl/Timeline';
import type { Dragon } from './Dragon';
import { flightPose, nearYaw, type Pose } from './flight';
import type { FireBreath } from './FireBreath';

const { reelOffsetX: RX, reelWidth: RW, cellHeight: CH, reelAreaWidth: AW, reelAreaHeight: AH } = config;
const RY = config.reelOffsetY!;

export const cellCenter = (reel: number, row: number, z = 0) =>
  new Vector3(RX + reel * RW + config.symbol.width / 2, -(RY + row * CH + config.symbol.height / 2), z);

/** Straight into the player's eyes. */
function atPlayer(): Vector3 {
  const [x, y, z] = scene3d.dragon.life.atPlayer.look;
  return new Vector3(x, -y, z);
}

const between = ([a, b]: number[]) => a + Math.random() * (b - a);

/**
 * What the dragon does and when. Listens to gameEvents only (Hard Rule 10):
 * watches the spin, spits fire on a teasing reel (the flights into and out of the nest
 * are NestShow's), breathes fire from its perch while a BIG+ win counts up, and lives its own life while idle.
 */
export class DragonDirector {
  private idleIn = scene3d.idle.firstMs;
  private gazeIn = 0;
  private shows = 0;
  private spinning = false;
  private fast = false;
  private feature = false;
  private celebrating = false;
  private time = 0;

  /** The fire has reached the teasing reel (it starts to burn only now). */
  onTeaseHit: (reel: number) => void = () => undefined;

  /** The dragon model, for the scene. */
  get body(): Group { return this.dragon.group; }

  constructor(private dragon: Dragon, private fire: FireBreath) {
    const on = gameEvents.on.bind(gameEvents);
    on('spinStart', ({ turbo, quick }) => {
      this.spinning = true;
      this.celebrating = false;
      this.fast = turbo || quick;
      dragon.lookAt(new Vector3(RX + AW / 2, -(RY + AH * 0.6), 160));
      this.rest();
    });
    on('reelsStopped', () => { this.spinning = false; this.rest(); });
    on('symbolLanding', ({ reel, row }) => {
      dragon.lookAt(cellCenter(reel, row, 40));
    });
    on('anticipationStart', ({ reel }) => {
      const x = RX + reel * RW + RW / 2;
      dragon.breathe(() => new Vector3(x, -(RY + AH * (0.42 + 0.3 * Math.sin(this.time * 2.4))), 34), config.tease!.extraMs * 1.4, 0.75, { size: 92, spread: 0.12 },
        () => this.onTeaseHit(reel));
    });
    on('anticipationEnd', () => dragon.stopBreath());
    on('win', ({ category }) => {
      if (category && this.fast) this.sweep(900, 1);
      this.rest();
    });
    on('winTier', () => this.celebrate());
    on('winCountEnd', () => { this.celebrating = false; dragon.stopBreath(); this.rest(); });
    on('featureStart', () => { this.feature = true; dragon.stopBreath(); dragon.play('roar'); }); // NestShow takes over
    on('featureEnd', () => { this.feature = false; this.rest(); });
  }

  // ── who steers: a new flight takes the dragon over from the running one ──
  private flight = 0;
  get pose(): Pose { return this.dragon.at; }
  holds(ticket: number): boolean { return this.flight === ticket; }
  take(burning = false): number {
    if (!burning) this.dragon.stopBreath();
    this.dragon.play('fly', 0.25);
    return ++this.flight;
  }
  steer(pose: Pose): void { this.dragon.fly(pose); }

  /** Fire on the wing. */
  blow(target: () => Vector3, ms: number, size: number, spread = 0.16, life = scene3d.fire.life): void { this.dragon.breathe(target, ms, 1, { size, spread, life }); }

  /** Along the poses. `home`: the last stretch leads to the perch; `sits`: it settles down where the path ends; `burning`: it goes on breathing fire. */
  async follow(path: Pose[], ms: number, time: Timeline, o: { home?: boolean; sits?: boolean; burning?: boolean; ease?: (p: number) => number } = {}): Promise<void> {
    const { dragon } = this;
    path[0][4] = nearYaw(path[0][4], path[1][4]);
    const last = path[path.length - 1];
    const [x, y, z, scale, yaw, pitch] = dragon.perch;
    const keys = o.home ? [...path, [x, y, z, scale, nearYaw(yaw, last[4]), pitch] as Pose] : path;
    const ticket = this.take(o.burning);
    let landing = false;
    await time.run(ms, (p) => {
      if (!this.holds(ticket)) return;
      dragon.fly(flightPose(keys, o.ease ? o.ease(p) : p));
      if ((o.home || o.sits) && !landing && p > 0.72) { landing = true; dragon.play('idle', 0.6); }
    });
    if (o.home && this.holds(ticket)) dragon.fly(null);
  }

  get breathing(): boolean { return this.dragon.breathing; }

  /** A BIG+ win counts up: one long flame over the words, swinging from side to side, until the amount is reached (`winCountEnd`). */
  private celebrate(): void {
    if (this.celebrating || this.feature) return;
    this.celebrating = true;
    const { target: [x, y, z], swing: [sx, sy], beat, size, spread } = scene3d.victory;
    const from = this.time;
    this.dragon.breathe(() => {
      const a = (this.time - from) * beat;
      return new Vector3(x + Math.sin(a) * sx, -(y + Math.sin(a * 2) * sy), z);
    }, Infinity, 1, { size, spread });
  }

  /** Fire runs over the reels from side to side. */
  sweep(ms: number, power: number): void {
    const from = this.time;
    this.dragon.breathe(() => {
      const k = Math.min(1, ((this.time - from) * 1000) / (ms + scene3d.dragon.jawMs));
      return new Vector3(RX + AW * (0.92 - 0.84 * k), -(RY + AH * (0.3 + 0.45 * Math.sin(k * Math.PI))), 60);
    }, ms, power, { spread: 0.3 });
  }

  /** Keeps an eye on something (a hatching egg). */
  watch(at: Vector3): void { this.dragon.lookAt(at); }

  /** The player tapped somewhere: the dragon glances there. */
  notice(x: number, y: number): void {
    if (this.dragon.breathing) return;
    if (this.dragon.touch(x, y)) this.dragon.lookAt(atPlayer()); // who was that?
    else this.dragon.lookAt(new Vector3(x, -y, 260));
    this.gazeIn = 1600;
  }

  private rest(): void { this.idleIn = between(scene3d.idle.fireEveryMs); }

  update(dt: number): void {
    const ms = (dt * 1000) / 60;
    this.time += ms / 1000;
    this.dragon.update(dt);
    if (this.spinning || this.feature || this.dragon.breathing || this.dragon.flying) return;
    this.gazeIn -= ms;
    if (this.gazeIn <= 0) {
      this.gazeIn = between(scene3d.idle.gazeEveryMs);
      if (Math.random() < scene3d.dragon.life.atPlayer.chance) this.dragon.lookAt(atPlayer());
      else this.dragon.lookAt(new Vector3(between([60, 520]), -between([120, 620]), between([250, 700])));
    }
    this.idleIn -= ms;
    if (this.idleIn > 0) return;
    this.rest();
    // show off: a full roar, or a long flame across the sky
    if (this.shows++ && Math.random() < scene3d.idle.roarChance) {
      this.dragon.play('roar');
      return;
    }
    const t0 = this.time;
    const s = scene3d.idle.target;
    this.dragon.breathe(() => new Vector3(s.x, -(s.y + Math.sin((this.time - t0) * 2.2) * 26), s.z), scene3d.idle.fireMs, 1);
  }
}
