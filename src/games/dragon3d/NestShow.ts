import { Vector3, type Group } from 'three';
import { formatMoney, t } from '@/engine/headless';
import { config, scene3d } from './config';
import type { DragonDirector } from './creature/DragonDirector';
import { outOfSight, type Pose } from './creature/flight';
import type { SkyChase } from './creature/SkyChase';
import type { FireBreath } from './creature/FireBreath';
import { clamp01, easeInOut, Timeline } from './gl/Timeline';
import { view } from './gl/view';
import type { Brood } from './HatchShow';
import { Hoard } from './reels/Hoard';
import type { ReelFrame } from './reels/ReelFrame';
import type { Reels3D } from './reels/Reels3D';
import { Shatter } from './reels/Shatter';
import type { FieldText } from './ui/FieldText';
import type { World } from './world/World';

const S = scene3d.show, N = scene3d.nest;
const CENTER = new Vector3(config.reelOffsetX + config.reelAreaWidth / 2, -(config.reelOffsetY! + config.reelAreaHeight / 2), 40);

export interface NestShowParts {
  reels: Reels3D; frame: ReelFrame; world: World; director: DragonDirector; fire: FireBreath; text: FieldText; sky: SkyChase;
  /** Frame + reels: shakes as one body. */
  field: Group;
}

/**
 * The base reels are the gates of the Dragon's Nest.
 * In: the dragon spits fire at its hatchlings, they flee to the right out of the
 * picture, it dives behind the reels, breaks the gates from behind, comes
 * straight at the player and turns away to the right, after them; the hunt goes
 * on far away in the sky (SkyChase, for all free spins). Only the frame is left,
 * the hoard lies on the ground behind it: "YOU WON N FREE SPINS", then its
 * treasures are pulled onto the reels.
 * Out: the dragon comes back, knocks the treasures back onto the ground and
 * flies in; the base reels shut behind it at once like the doors of a lift;
 * "TOTAL WIN" over them; dawn, and it climbs back onto the frame.
 */
export class NestShow {
  readonly shatter = new Shatter();
  private hoard = new Hoard();
  private time = new Timeline();
  private tremble = 0;

  constructor(private p: NestShowParts) { p.field.add(this.hoard.group); }

  async intro(spins: number, grid: string[][], brood: Brood, fast: boolean): Promise<void> {
    const { reels, frame, world, director, fire, text, sky } = this.p;
    const k = this.pace(fast);
    const [scare, hide, burst] = [S.scareMs * k, S.hideMs * k, S.burstMs * k];
    world.setNight(true);
    brood.babies.forEach((b, i) => sky.flee(b, i, k));
    brood.flee(S.scareMs * 1.6 * k);
    const last = new Vector3();
    director.blow(() => brood.babies[0].whereIs(last), scare + hide * 0.4, 100);
    await this.time.run(scare);
    await director.follow([director.pose, ...scene3d.flights.hide as Pose[]], hide, this.time, { burning: true });
    const flight = director.follow([director.pose, ...outOfSight(scene3d.flights.burst as Pose[], view.top)], burst, this.time).then(() => sky.hunt());
    await this.time.run(burst * S.burstHit);
    this.shatter.explode(reels.field);
    this.hoard.lie(grid);
    this.smash();
    await this.time.run(S.wordsMs * k);
    this.hoard.light = N.hoard.behindWords;
    const word = t('feature.spins', { n: spins });
    await Promise.all([flight, text.show([
      { kind: 'title', text: t('feature.intro'), y: -152 }, { kind: 'text', text: t('feature.won'), y: -92 },
      { kind: 'huge', text: String(spins), y: 14 }, { kind: 'title', text: word, y: 132 },
    ], config.featureTiming.introMs * k, line => fire.burst(new Vector3(CENTER.x, CENTER.y + [152, 92, -14, -132][line], 60), line === 2 ? 34 : 10, 110, line === 2 ? 190 : 150))]);
    this.hoard.light = 1;
    await this.time.run(N.hoard.admireMs * k);
    await this.rob(grid, k);
  }

  /** The treasures of the hoard are pulled onto the reels. */
  private async rob(grid: string[][], k: number): Promise<void> {
    const { reels, frame, fire } = this.p;
    this.shatter.reset();
    reels.snapTo(grid);
    reels.update(0); // everything in its cell: that is where the treasures fly to
    const cells = reels.field, ms = N.move.ms * k;
    this.shatter.clear(cells);
    this.hoard.rise(cells, ms, at => fire.burst(at.clone().setZ(24), 3, 34, 46));
    await this.time.run(ms, (p) => {
      if (p > 0.5) frame.separators = true;
      reels.wall.solid(clamp01((p - 0.75) * 5)); // the dark stone of the base game comes back behind them
    });
    this.shatter.reset();
    this.hoard.hide();
  }

  async outro(total: number, baseGrid: string[][], fast: boolean): Promise<void> {
    const { reels, world, director, fire, text, sky } = this.p;
    const k = this.pace(fast);
    const ms = S.backMs * k;
    sky.end(ms * 0.45);
    const back = director.follow([director.pose, ...outOfSight(scene3d.flights.comeback as Pose[], view.top)], ms, this.time, { sits: true });
    await this.time.run(ms * S.backHit);
    reels.douse();
    const cells = reels.field;
    this.shatter.clear(cells);
    this.hoard.sack(cells, ms * (S.doorsAt - S.backHit));
    this.smash();
    await this.time.run(ms * (S.doorsAt - S.backHit));
    await Promise.all([back, this.shut(baseGrid, S.doorsMs * k)]);
    await this.time.run(S.dimMs * k, (p) => { reels.light = 1 + (S.dim - 1) * p; });
    const money = (p: number) => formatMoney(config, Math.round(total * p));
    await text.show([{ kind: 'title', text: t('feature.total'), y: -48 }, { kind: 'money', text: money(0), y: 46 }],
      config.featureTiming.outroMs * k + S.countMs * k, line => fire.burst(new Vector3(CENTER.x, CENTER.y + 48 - line * 94, 60), 20, 120, 190),
      { ms: S.countMs * k, text: money });
    world.setNight(false);
    await Promise.all([
      director.follow([director.pose, ...scene3d.flights.climb as Pose[]], S.climbMs * k, this.time, { home: true }),
      this.time.run(S.dimMs * k, (p) => { reels.light = S.dim + (1 - S.dim) * p; }),
    ]);
  }

  /** The dragon is in: the base reels slide in behind it from both sides, like the doors of a lift. */
  private async shut(grid: string[][], ms: number): Promise<void> {
    const { reels, frame, fire } = this.p;
    this.shatter.reset();
    reels.clearSticky();
    reels.snapTo(grid);
    reels.doors = 0;
    reels.wall.solid(1);
    await this.time.run(ms, (p) => { reels.doors = easeInOut(p); });
    this.hoard.hide();
    frame.separators = true;
    this.tremble = 0.5;
    for (const y of [-150, -50, 50, 150]) fire.burst(new Vector3(CENTER.x, CENTER.y + y, 24), 5, 60, 40);
  }

  private pace(fast: boolean): number { return fast ? Math.max(config.featureTiming.fastFactor, S.minFast) : 1; }

  private smash(): void {
    const { reels, frame, fire } = this.p;
    reels.wall.solid(0);
    frame.separators = false;
    this.tremble = 1.6;
    fire.burst(CENTER, 70, 190, 300);
  }

  update(dt: number): void {
    this.time.update(dt);
    this.shatter.update(dt);
    this.hoard.update(dt);
    this.p.world.hole = this.p.reels.open;
    this.tremble *= 0.9 ** dt;
    const a = this.tremble > 0.02 ? this.tremble * 7 : 0;
    this.p.field.position.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, 0);
  }
}

