import type { Scene } from 'three';
import { Vector3 } from 'three';
import { gameEvents } from '@/engine/headless';
import { scene3d } from '../config';
import { Timeline, clamp01, easeInOut } from '../gl/Timeline';
import type { Stage } from '../gl/Stage';
import { view } from '../gl/view';
import type { DragonDirector } from './DragonDirector';
import type { FireBreath } from './FireBreath';
import { flightPose, orbitPose, outOfSight, type Pose } from './flight';

const V = scene3d.victory;
/** Fire of the main layer / of the win show (behind its words). */
const FIRE_ORDER = { main: 60, show: 17 };

/**
 * BIG … MAX win: the dragon leaves the frame and circles around the words —
 * behind them on the far side, in front of them on the near side — breathing
 * fire at every new tier, then flies home. For the circles it moves to the
 * top layer, where the words are depth-tested against it.
 */
export class VictoryFlight {
  private state: 'home' | 'takeoff' | 'circle' | 'return' = 'home';
  private ticket = -1;
  private age = 0;
  private turn = 0;
  /** 1 = above the screen, 0 = on the circle. */
  private high = 1;
  private start: Pose[] = [];
  private fireDue = false;
  private time = new Timeline();
  private ahead = new Vector3();

  constructor(private director: DragonDirector, private fire: FireBreath, private stage: Stage) {
    gameEvents.on('winTier', () => { this.fireDue = true; });
  }

  /** Compiles the dragon for the lights of the top layer, so that the first show does not hitch. */
  warmUp(): void {
    this.layer(this.stage.over);
    this.stage.renderer.compile(this.stage.over, this.stage.camera);
    this.layer(this.stage.main);
  }

  /** `on`: the words are on the screen. */
  update(dt: number, on: boolean): void {
    const ms = (dt * 1000) / 60;
    this.time.update(dt);
    if (this.state !== 'home' && !this.director.holds(this.ticket)) this.land(); // the nest took the dragon over
    if (on && (this.state === 'home' || this.state === 'return')) this.takeOff();
    if (this.state === 'takeoff') this.climb(ms);
    else if (this.state === 'circle') this.circle(ms, on);
  }

  private takeOff(): void {
    if (this.director.busy) return;
    this.ticket = this.director.take();
    this.state = 'takeoff';
    this.age = 0;
    this.start = [this.director.pose, ...outOfSight(scene3d.flights.takeoff as Pose[], view.top)];
  }

  private climb(ms: number): void {
    this.age += ms;
    const p = clamp01(this.age / V.takeoffMs);
    this.director.steer(flightPose(this.start, p ** 1.3));
    if (p < 1) return;
    this.state = 'circle';
    this.turn = V.from;
    this.high = 1;
    this.layer(this.stage.over);
  }

  private circle(ms: number, on: boolean): void {
    this.turn += ms / V.turnMs;
    this.high = clamp01(this.high + (on ? -ms / V.enterMs : ms / V.leaveMs));
    const at = (turn: number) => orbitPose(V, turn, easeInOut(this.high));
    const pose = at(this.turn);
    this.director.steer(pose);
    const [x, y, z] = at(this.turn + 0.12);
    this.ahead.set(x + (x - pose[0]) * 2, -y - (y - pose[1]) * 2 + 60, z + (z - pose[2]) * 2);
    if (this.fireDue && this.high < 0.3) {
      this.fireDue = false;
      this.director.blow(() => this.ahead, V.fireMs, V.fireSize);
    }
    if (on || this.high < 1) return;
    this.layer(this.stage.main);
    this.state = 'return';
    void this.director.fly('return', V.returnMs, this.time).then(() => {
      if (this.state === 'return') this.state = 'home';
    });
    this.ticket = this.director.current;
  }

  private land(): void {
    this.state = 'home';
    this.fireDue = false;
    this.layer(this.stage.main);
  }

  private layer(scene: Scene): void {
    scene.add(this.director.body, this.fire.mesh);
    this.fire.mesh.renderOrder = scene === this.stage.main ? FIRE_ORDER.main : FIRE_ORDER.show;
  }
}
