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
 * picture, it dives behind the reels and rushes after them to the right,
 * breaking the gates from behind; the hunt goes on far away in the sky
 * (SkyChase, for all free spins). Only the frame is left, the
 * scenery shows through it: "YOU WON N FREE SPINS", then the treasures fly out
 * of the heaps of gold on the ground onto the reels.
 * Out: the dragon comes back, knocks the treasures back onto the heaps and
 * flies in; the base reels shut behind it at once like the doors of a lift;
 * "TOTAL WIN" over them; dawn, and it climbs back onto the frame.
 */
export class NestShow {
  readonly shatter = new Shatter();
  private time = new Timeline();
  private tremble = 0;

  constructor(private p: NestShowParts) {}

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
    this.smash();
    await this.time.run(S.wordsMs * k);
    const word = t('feature.spins', { n: spins });
    await Promise.all([flight, text.show([
      { kind: 'title', text: t('feature.intro'), y: -152 }, { kind: 'text', text: t('feature.won'), y: -92 },
      { kind: 'huge', text: String(spins), y: 14 }, { kind: 'title', text: word, y: 132 },
    ], config.featureTiming.introMs * k, line => fire.burst(new Vector3(CENTER.x, CENTER.y + [152, 92, -14, -132][line], 60), line === 2 ? 34 : 10, 110, line === 2 ? 190 : 150))]);
    await this.rob(grid, k);
  }

  /** The treasures fly out of the heaps of gold onto the reels. */
  private async rob(grid: string[][], k: number): Promise<void> {
    const { reels, frame, fire } = this.p;
    this.shatter.reset();
    reels.snapTo(grid);
    reels.update(0); // everything in its cell: that is where the treasures fly to
    const ms = N.loot.ms * k;
    this.shatter.loot(reels.field, ms, at => fire.burst(at.clone().setZ(24), 3, 34, 46));
    const { cols } = config.grid;
    await this.time.run(ms, (p) => {
      if (p > 0.5) frame.separators = true;
      // the same dark stone as in the base game comes back behind every reel that is complete
      for (let i = 0; i < cols; i++) reels.wall.solid(clamp01((p - N.loot.each - ((1 - N.loot.each) * (i + 0.6)) / cols) * 8), i);
    });
    reels.wall.solid(1);
    this.shatter.reset();
  }

  async outro(total: number, baseGrid: string[][], fast: boolean): Promise<void> {
    const { reels, world, director, fire, text, sky } = this.p;
    const k = this.pace(fast);
    const ms = S.backMs * k;
    sky.end(ms * 0.45);
    const back = director.follow([director.pose, ...outOfSight(scene3d.flights.comeback as Pose[], view.top)], ms, this.time, { sits: true });
    await this.time.run(ms * S.backHit);
    reels.douse();
    this.shatter.sack(reels.field, ms * (S.doorsAt - S.backHit));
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
    this.p.world.hole = this.p.reels.open;
    this.tremble *= 0.9 ** dt;
    const a = this.tremble > 0.02 ? this.tremble * 7 : 0;
    this.p.field.position.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, 0);
  }
}

