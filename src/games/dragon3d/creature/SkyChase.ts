import { Group, Vector3 } from 'three';
import { scene3d } from '../config';
import { clamp01, easeInOut } from '../gl/Timeline';
import { view } from '../gl/view';
import type { DragonDirector } from './DragonDirector';
import { flightPose, nearYaw, skyPose, type Pose } from './flight';
import type { Hatchling } from './Hatchling';

const C = scene3d.sky;
const between = ([a, b]: number[]) => a + Math.random() * (b - a);

interface Cub { baby: Hatchling; lead: number; keys: Pose[]; age: number; ms: number; leaves: boolean }

/**
 * The free spins long the dragon chases its hatchlings around the castle and
 * the moon, breathing fire at the last one, while the player robs the nest.
 * Everybody flies on one circle (`skyPose`), each baby ahead by its `lead`.
 */
export class SkyChase {
  readonly group = new Group();
  private cubs: Cub[] = [];
  private turn = 0;
  private hunting = false;
  private ticket = -1;
  private since = 0;
  private fireIn = 0;
  private aim = new Vector3();

  constructor(private director: DragonDirector) {}

  /** The circle starts to turn; the dragon joins it with `hunt` in `ms`, on the near side. The babies `join`. */
  begin(ms: number): void { this.turn = -ms / C.turnMs; }

  /** Place on the circle in `ms` from now. */
  slot(ms: number, lead = 0): Pose { return skyPose(C, this.turn + ms / C.turnMs + lead, view.top); }

  /** A baby flies along `keys` (from where it is) up to its place in front of the others; if the sky is full it flies away. */
  join(baby: Hatchling, keys: Pose[], ms: number): void {
    this.group.attach(baby.body);
    const taken = this.cubs.filter(c => !c.leaves).map(c => c.lead);
    const lead = Array.from({ length: C.cubs }, (_, i) => C.lead[0] + i * C.lead[1]).find(l => !taken.includes(l));
    const end = lead === undefined ? AWAY : this.slot(ms, lead);
    const last = keys[keys.length - 1];
    this.cubs.push({
      baby, lead: lead ?? 0, ms, age: 0, leaves: lead === undefined,
      keys: [...keys, [end[0], end[1], end[2], C.cubScale, nearYaw(end[4], last[4]), end[5]]],
    });
  }

  /** The dragon is on the circle: from now on it hunts by itself. */
  hunt(): void {
    this.ticket = this.director.take();
    this.hunting = true;
    this.since = 0;
    this.fireIn = 300;
  }

  /** The dragon turns back (the next flight takes it), the babies get away. */
  end(ms: number): void {
    this.hunting = false;
    for (const c of this.cubs) {
      const [x, y, z, s, yaw, pitch] = this.pose(c);
      Object.assign(c, { leaves: true, age: 0, ms, keys: [[x, y, z, s, yaw, pitch], [AWAY[0], AWAY[1], AWAY[2], s, nearYaw(AWAY[4], yaw), 0]] });
    }
  }

  private pose(c: Cub): Pose {
    if (c.age < c.ms || c.leaves) return flightPose(c.keys, c.age / c.ms);
    const [x, y, z, , yaw, pitch] = this.slot(0, c.lead);
    const free = clamp01((c.age - c.ms) / 900);
    return [x, y + Math.sin(c.age / 260 + c.lead * 40) * C.flutter * free, z, C.cubScale, yaw, pitch, Math.sin(c.age / 340) * 0.25 * free];
  }

  update(dt: number): void {
    const ms = (dt * 1000) / 60;
    this.turn += ms / C.turnMs;
    for (const c of this.cubs) {
      c.age += ms;
      c.baby.fly(this.pose(c));
      c.baby.update(dt);
    }
    const gone = this.cubs.filter(c => c.leaves && c.age >= c.ms);
    gone.forEach(c => c.baby.dispose());
    if (gone.length) this.cubs = this.cubs.filter(c => !gone.includes(c));
    if (!this.hunting || !this.director.holds(this.ticket)) return;
    this.since += ms;
    const pose = this.slot(0);
    pose[6] = -C.bank * easeInOut(clamp01(this.since / 900));
    this.director.steer(pose);
    this.fireIn -= ms;
    if (this.fireIn > 0 || !this.cubs.length || this.director.breathing) return;
    this.fireIn = between(C.fireEveryMs);
    const last = this.cubs.reduce((a, b) => (b.lead < a.lead ? b : a));
    this.director.blow(() => last.baby.whereIs(this.aim), C.fireMs, C.fireSize, C.fireSpread);
  }
}

/** Over the right edge, far away. */
const AWAY: Pose = [1250, 60, -900, 1, Math.PI / 2, -0.1];
