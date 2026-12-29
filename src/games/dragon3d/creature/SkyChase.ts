import { Group, Vector3 } from 'three';
import { config, scene3d } from '../config';
import { view } from '../gl/view';
import type { DragonDirector } from './DragonDirector';
import { flightPose, nearYaw, skyPose, type Pass, type Pose } from './flight';
import type { Hatchling } from './Hatchling';

const C = scene3d.sky, E = scene3d.hatch.escape;
const between = ([a, b]: number[]) => a + Math.random() * (b - a);
/** Screen px from out of the picture on one side to out of it on the other. */
const ACROSS = config.canvas.width + 2 * C.margin;

type Mood = 'flees' | 'waits' | 'hunted' | 'leaves';
interface Cub { baby: Hatchling; lead: number; mood: Mood; keys: Pose[]; age: number; ms: number }

/**
 * The free spins long the dragon chases its hatchlings past the castle and the
 * moon, breathing fire at the last one, while the player robs the nest: far
 * away, black shapes against the sky (`silhouette`). They race from one edge of
 * the screen to the other (`skyPose`), each baby ahead by its `lead`, stay out
 * of sight for a moment and come back the other way, higher or lower, nearer or farther.
 */
export class SkyChase {
  readonly group = new Group();
  private cubs: Cub[] = [];
  private pass: Pass = { dir: -1, y: 0, climb: 0, z: 0, deep: 0 };
  private speed = 0;
  /** How far the dragon is on its way across, px. */
  private way = 0;
  private pause = 0;
  private fireAt = 0;
  private hunting = false;
  private ticket = -1;
  private time = 0;
  private aim = new Vector3();

  constructor(private director: DragonDirector) {}

  /**
   * A hatched baby (number `i` of its brood) starts up and bolts to the left, out of the
   * picture. It is back with the next pass of the hunt, if there is room for it in the sky.
   */
  flee(baby: Hatchling, i: number, pace: number): void {
    const from = baby.pose;
    const [x, y, z, s] = from;
    this.group.attach(baby.body);
    const taken = this.cubs.map(c => c.lead);
    const lead = Array.from({ length: C.cubs }, (_, n) => C.lead[0] + n * C.lead[1]).find(l => !taken.includes(l));
    this.cubs.push({
      baby, lead: lead ?? 0, mood: lead === undefined ? 'leaves' : 'flees', ms: (E.ms + i * E.stagger) * pace, age: 0,
      keys: [from, [x + 14, y - E.hop, z, s, -0.6, -0.3], [x - 90, y - E.hop, z + 20, s, -1.4, 0], [E.x, y - E.hop * 2, z, s, -Math.PI / 2, -0.15]],
    });
  }

  /** The dragon has left the picture: from now on it hunts by itself. */
  hunt(): void {
    this.ticket = this.director.take();
    this.hunting = true;
    this.pass.dir = -1; // the first one runs to the right: they fled to the left
    this.cross();
  }

  /** The next pass, back the other way; babies that have fled meanwhile join in. */
  private cross(): void {
    for (const c of this.cubs) if (c.mood === 'waits') c.mood = 'hunted';
    this.pass = { dir: this.pass.dir > 0 ? -1 : 1, y: between(C.y), climb: between(C.climb), z: between(C.z), deep: between(C.deep) };
    this.speed = between(C.speed);
    this.way = -Math.max(0, ...this.hunted.map(c => c.lead)); // the first baby is at the edge
    this.pause = between(C.pauseMs);
    this.fireAt = ACROSS * between(C.fireAt);
  }

  private get hunted(): Cub[] { return this.cubs.filter(c => c.mood === 'hunted'); }

  /** The dragon turns back (the next flight takes it), the babies get away the way they fly. */
  end(ms: number): void {
    this.hunting = false;
    const side = this.pass.dir;
    for (const c of this.hunted) {
      const [x, y, z, s, yaw, pitch] = this.place(c);
      const away: Pose = [C.away * side, y, z, s, nearYaw((side * Math.PI) / 2, yaw), 0];
      Object.assign(c, { mood: 'leaves', age: 0, ms, keys: [[x, y, z, s, yaw, pitch], away] });
    }
    for (const c of this.cubs) if (c.mood === 'waits') Object.assign(c, { mood: 'leaves', age: c.ms });
  }

  private place(c: Cub): Pose {
    const [x, y, z, , yaw, pitch] = skyPose(C, this.pass, this.way + c.lead, view.top);
    return [x, y + Math.sin(this.time / 260 + c.lead) * C.flutter, z, C.cubScale, yaw, pitch, Math.sin(this.time / 340 + c.lead) * C.bank];
  }

  update(dt: number): void {
    const ms = (dt * 1000) / 60;
    this.time += ms;
    if (this.hunting && this.director.holds(this.ticket)) this.chase(ms);
    for (const c of this.cubs) {
      c.age += ms;
      if (c.mood === 'flees' && c.age >= c.ms) c.mood = 'waits';
      c.baby.body.visible = c.mood !== 'waits';
      if (c.mood === 'waits') continue;
      c.baby.fly(c.mood === 'hunted' ? this.place(c) : flightPose(c.keys, c.age / c.ms));
      c.baby.update(dt);
    }
    const gone = this.cubs.filter(c => c.mood === 'leaves' && c.age >= c.ms);
    gone.forEach(c => c.baby.dispose());
    if (gone.length) this.cubs = this.cubs.filter(c => !gone.includes(c));
  }

  private chase(ms: number): void {
    if (this.way < ACROSS) this.way += (this.speed * ms) / 1000;
    else if ((this.pause -= ms) <= 0) this.cross();
    const pose = skyPose(C, this.pass, this.way, view.top);
    pose[6] = Math.sin(this.time / 420) * C.bank;
    this.director.steer(pose);
    if (this.way < this.fireAt) return;
    this.fireAt = Infinity;
    const prey = this.hunted;
    if (!prey.length || this.director.breathing) return;
    // at the last baby, and as far ahead of it as they all fly while the flame burns: it must not fall behind
    const ahead = Math.min(...prey.map(c => c.lead)) + this.speed * C.fireLife;
    this.director.blow(() => {
      const [x, y, z] = skyPose(C, this.pass, this.way + ahead, view.top);
      return this.aim.set(x, -y, z);
    }, C.fireMs, C.fireSize, C.fireSpread, C.fireLife);
  }
}
