import { Group, Vector3 } from 'three';
import { config, scene3d } from './config';
import { cellCenter, type DragonDirector } from './creature/DragonDirector';
import type { SkyChase } from './creature/SkyChase';
import type { FireBreath } from './creature/FireBreath';
import { EGG } from './creature/eggShell';
import { Hatchling } from './creature/Hatchling';
import { towardsPlayer } from './creature/headLift';
import { Timeline, clamp01, easeOutBack } from './gl/Timeline';
import { FONT_TITLE, Label } from './gl/Label';
import type { Reels3D } from './reels/Reels3D';

const H = scene3d.hatch;
const number = (size: number) => new Label({
  size, font: FONT_TITLE, fill: ['#FFFBE0', '#FFD84A', '#FF8A14'], stroke: '#4A1200', strokeWidth: size * 0.16, shadow: 4, zoom: 1.4,
}, 70);

/** The hatched babies, still at their eggs; `flee`: they are off, shells and numbers fade. */
export interface Brood { babies: Hatchling[]; flee: (ms: number) => void }

interface Egg { baby: Hatchling; holder: Group; at: Vector3; cell: Vector3; label: Label; spins: number }

/**
 * Eggs hatch one after the other: each one shakes, cracks and lets a baby dragon
 * out, and only then shows how many free spins it is worth (drawn by the math:
 * FeatureRound.triggerSpins, FeatureStep.retrigger).
 */
export class HatchShow {
  readonly group = new Group();
  private time = new Timeline();
  private babies: Hatchling[] = [];
  /** Never shown, never disposed: keeps the shaders of the babies, built with all the others at the start and not when the first egg cracks. */
  private sample = new Hatchling(0);

  constructor(private p: { reels: Reels3D; sky: SkyChase; director: DragonDirector; fire: FireBreath }) {
    this.sample.visible = false;
    this.group.add(this.sample);
  }

  /** All shaders are built, the sample has done its work. */
  ready(): void { this.sample.removeFromParent(); }

  /** The triggering eggs hatch; their babies are handed over to NestShow.intro, which also shows the sum ("YOU WON N"). */
  async play(cells: [number, number][], spins: number[], fast: boolean): Promise<Brood> {
    const eggs = await this.hatchAll(cells, spins, fast ? H.fast : 1);
    return {
      babies: eggs.map(e => e.baby),
      flee: ms => void this.time.run(ms, (p) => {
        for (const { baby, label } of eggs) {
          baby.fade(p * 1.6);
          label.scale.setScalar(1 + 0.4 * p);
          label.alpha = 1 - clamp01(p * 1.6);
        }
      }).then(() => this.clear(eggs)),
    };
  }

  /** Eggs on the free-spin reels: hatch, every number flies into the spin counter (`fly`), the babies flee to the right. */
  async playInNest(found: { reel: number; row: number; spins: number }[], fast: boolean, fly: (from: Vector3) => Promise<void>): Promise<void> {
    const k = fast ? H.fast : 1;
    const eggs = await this.hatchAll(found.map(e => [e.reel, e.row]), found.map(e => e.spins), k);
    eggs.forEach(({ baby }, i) => this.p.sky.flee(baby, i, k));
    await Promise.all([
      ...eggs.map(e => fly(e.label.position.clone().setZ(e.at.z))),
      this.time.run(500 * k, p => eggs.forEach((e) => { e.baby.fade(p); e.label.alpha = 1 - p; })),
    ]);
    this.clear(eggs);
    this.p.reels.clearWins(); // the field lights up again
  }

  private async hatchAll(cells: [number, number][], spins: number[], k: number): Promise<Egg[]> {
    this.p.reels.shade(cells, H.fieldLight);
    // hung closer to the player than the big dragon's head, same place and size on the screen
    const eggs = cells.map(([reel, row], i) => {
      const at = towardsPlayer(cellCenter(reel, row).add(new Vector3(0, EGG.y, 0)), H.lift);
      const baby = new Hatchling(reel < config.grid.cols / 2 ? 0.55 : -0.55);
      const holder = new Group();
      holder.position.copy(at);
      holder.scale.setScalar(1 - H.lift / scene3d.cameraDistance);
      holder.add(baby);
      this.group.add(holder);
      this.babies.push(baby);
      return { baby, holder, at, cell: cellCenter(reel, row), label: number(H.number), spins: spins[i] };
    });
    await Promise.all(eggs.map((e, i) => this.hatch(e, i, k)));
    await this.time.run(H.holdMs * k);
    return eggs;
  }

  private clear(eggs: Egg[]): void {
    eggs.forEach(({ holder, label }) => { holder.removeFromParent(); label.dispose(); });
    this.babies = this.babies.filter(b => !eggs.some(e => e.baby === b)); // SkyChase flies and disposes them
  }

  private async hatch(e: Egg, index: number, k: number): Promise<void> {
    const { fire, director } = this.p;
    const { baby, at, cell, label } = e;
    await this.time.run(index * H.staggerMs * k);
    director.watch(cell);
    await this.time.run(H.crackMs * k, p => baby.crack(p));
    fire.burst(at.clone().setZ(at.z + 20), 14, 60, 62);
    label.set(`+${e.spins}`);
    label.at(cell.x + H.numberAt[0], -cell.y - H.numberAt[1]);
    this.group.add(label);
    await this.time.run(H.hatchMs * k, (p) => {
      baby.hatch(p);
      label.visible = p > 0.3;
      label.scale.setScalar(Math.max(0.01, easeOutBack(Math.min(1, Math.max(0, p - 0.3) / 0.4), 2.2)));
    });
  }

  update(dt: number): void {
    this.time.update(dt);
    this.babies.forEach((b) => { if (b.home) b.update(dt); });
  }
}
