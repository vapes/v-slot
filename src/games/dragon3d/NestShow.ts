import { Vector3, type Group } from 'three';
import { formatMoney, t } from '@/engine/headless';
import { config, scene3d } from './config';
import type { DragonDirector } from './creature/DragonDirector';
import { nearYaw, outOfSight, type Pose } from './creature/flight';
import type { SkyChase } from './creature/SkyChase';
import type { FireBreath } from './creature/FireBreath';
import { Timeline } from './gl/Timeline';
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
 * In: the dragon spits fire at its hatchlings, they flee through the gates and
 * it breaks them right behind; babies and dragon come out in the sky behind the
 * reels (SkyChase goes on there for all free spins). The nest lies open: "YOU
 * WON N FREE SPINS", then its treasures fly out onto the reels.
 * Out: the dragon comes back, knocks the treasures into the nest again and
 * sits down on its gold; "TOTAL WIN"; dawn, the gates close and it climbs
 * back onto the frame.
 */
export class NestShow {
  readonly shatter = new Shatter();
  private time = new Timeline();
  private tremble = 0;

  constructor(private p: NestShowParts) {}

  async intro(spins: number, grid: string[][], brood: Brood, fast: boolean): Promise<void> {
    const { reels, frame, world, director, fire, text, sky } = this.p;
    const k = this.pace(fast);
    const [scare, raid] = [S.scareMs * k, S.raidMs * k];
    world.setNight(true);
    sky.begin(scare + raid);
    this.escape(brood, k);
    const last = new Vector3();
    director.blow(() => brood.babies[0].whereIs(last), scare + raid * 0.3, 100);
    await this.time.run(scare);
    const keys = scene3d.flights.raid as Pose[];
    const end = sky.slot(raid);
    end[4] = nearYaw(end[4], keys[keys.length - 1][4]);
    const flight = director.follow([director.pose, ...keys, end], raid, this.time, { burning: true }).then(() => sky.hunt());
    await this.time.run(raid * S.raidHit);
    this.shatter.explode(reels.field);
    this.smash();
    await this.time.run(S.wordsMs * k);
    frame.nest.mood = 'words';
    const word = t('feature.spins', { n: spins });
    await Promise.all([flight, text.show([
      { kind: 'title', text: t('feature.intro'), y: -152 }, { kind: 'text', text: t('feature.won'), y: -92 },
      { kind: 'huge', text: String(spins), y: 14 }, { kind: 'title', text: word, y: 132 },
    ], config.featureTiming.introMs * k, line => fire.burst(new Vector3(CENTER.x, CENTER.y + [152, 92, -14, -132][line], 60), line === 2 ? 34 : 10, 110, line === 2 ? 190 : 150))]);
    await this.rob(grid, k);
  }

  /** The babies: startled to the right, then one after the other through the gates and up into the sky. */
  private escape(brood: Brood, k: number): void {
    const n = brood.babies.length;
    brood.babies.forEach((b, i) => {
      const from = b.pose;
      const [x, y, z, s] = from;
      const off = (i - (n - 1) / 2) * 46;
      this.p.sky.join(b, [
        from, [x + 40, y - 46, z + 20, s, 1.3, -0.2], [x * 0.5 + 170 + off, (y + 380) / 2, z - 30, s, 2.2, 0.2],
        [CENTER.x + off, 470 + (i % 2) * 40, 30, s, 3.14, 0.1], [CENTER.x + off * 0.8, 400, -330, s, 3.1, -0.4], [225 + off * 0.6, 150, -640, s, 2.3, -0.4],
      ], S.cubsMs * k);
    });
    brood.flee(S.scareMs * 1.6 * k);
  }

  /** The treasures fly out of the hoard onto the reels. */
  private async rob(grid: string[][], k: number): Promise<void> {
    const { reels, frame, fire } = this.p;
    this.shatter.reset();
    reels.snapTo(grid);
    reels.update(0); // everything in its cell: that is where the treasures fly to
    frame.nest.mood = 'open';
    const ms = N.loot.ms * k;
    this.shatter.loot(reels.field, ms, at => fire.burst(at.clone().setZ(24), 3, 34, 46));
    await this.time.run(ms, (p) => { if (p > 0.5) frame.separators = true; });
    this.shatter.reset();
    reels.solid = N.glass;
    frame.nest.mood = 'play';
  }

  async outro(total: number, baseGrid: string[][], fast: boolean): Promise<void> {
    const { reels, frame, world, director, fire, text, sky } = this.p;
    const k = this.pace(fast);
    const ms = S.backMs * k;
    sky.end(ms * 0.45);
    const back = director.follow([director.pose, ...outOfSight(scene3d.flights.comeback as Pose[], view.top)], ms, this.time, { sits: true });
    await this.time.run(ms * S.backHit);
    reels.douse();
    this.shatter.sack(reels.field, N.loot.ms * 0.6 * k);
    this.smash();
    frame.nest.mood = 'open';
    await Promise.all([back, this.time.run(N.loot.ms * 0.6 * k)]);
    frame.nest.mood = 'words';
    reels.clearSticky();
    const money = (p: number) => formatMoney(config, Math.round(total * p));
    await text.show([{ kind: 'title', text: t('feature.total'), y: -48 }, { kind: 'money', text: money(0), y: 46 }],
      config.featureTiming.outroMs * k + S.countMs * k, line => fire.burst(new Vector3(CENTER.x, CENTER.y + 48 - line * 94, 60), 20, 120, 190),
      { ms: S.countMs * k, text: money });
    world.setNight(false);
    // the gates come down
    this.shatter.reset();
    reels.solid = 1;
    reels.clearWins(); // lights on again after the hatching
    frame.mend();
    reels.enter(baseGrid, -1, S.enterMs * k);
    await Promise.all([
      director.follow([director.pose, ...scene3d.flights.climb as Pose[]], S.climbMs * k, this.time, { home: true }),
      this.time.run(S.enterMs * k, (p) => { if (p > 0.6) frame.separators = true; }),
    ]);
  }

  private pace(fast: boolean): number { return fast ? Math.max(config.featureTiming.fastFactor, S.minFast) : 1; }

  private smash(): void {
    const { frame, fire } = this.p;
    frame.smash();
    frame.separators = false;
    this.tremble = 1.6;
    fire.burst(CENTER, 70, 190, 300);
  }

  update(dt: number): void {
    this.time.update(dt);
    this.shatter.update(dt);
    this.tremble *= 0.9 ** dt;
    const a = this.tremble > 0.02 ? this.tremble * 7 : 0;
    this.p.field.position.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, 0);
  }
}

