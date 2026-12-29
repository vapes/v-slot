import { Group, Vector3 } from 'three';
import { config, scene3d } from './config';
import { cellCenter, type DragonDirector } from './creature/DragonDirector';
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

  constructor(private p: { reels: Reels3D; director: DragonDirector; fire: FireBreath }) {}

  /** The triggering eggs: hatch and are chased away; the sum is shown by NestShow.intro ("YOU WON N"). */
  async play(cells: [number, number][], spins: number[], fast: boolean): Promise<void> {
    const k = fast ? H.fast : 1;
    const eggs = await this.hatchAll(cells, spins, k);
    await this.chase(eggs, k);
    this.clear(eggs);
  }

  /** Eggs on the free-spin reels: hatch, then every number flies into the spin counter (`fly`). */
  async playInNest(found: { reel: number; row: number; spins: number }[], fast: boolean, fly: (from: Vector3) => Promise<void>): Promise<void> {
    const k = fast ? H.fast : 1;
    const eggs = await this.hatchAll(found.map(e => [e.reel, e.row]), found.map(e => e.spins), k);
    await Promise.all([
      ...eggs.map(e => fly(e.label.position.clone().setZ(e.at.z))),
      this.chase(eggs, k),
    ]);
    this.clear(eggs);
    void this.p.director.fly('return', H.chase.backMs * k, this.time); // back on the perch while the reels spin again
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
    eggs.forEach(({ baby, holder, label }) => { baby.dispose(); holder.removeFromParent(); label.dispose(); });
    this.babies = [];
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

  /**
   * The big dragon drives the babies out: fire from its perch startles them one
   * after the other, from the left; they flee to the right, it takes off and
   * chases them out of the screen, breathing fire at the last one.
   */
  private async chase(eggs: Egg[], k: number): Promise<void> {
    const { director, fire } = this.p;
    const c = H.chase;
    const row = [...eggs].sort((a, b) => a.cell.x - b.cell.x);
    const late = (i: number) => (row.length > 1 ? (i / (row.length - 1)) * c.stagger : 0);
    const last = row[0].baby;
    const aim = new Vector3(), [bx, by, bz] = c.behind;
    director.blow(() => last.whereIs(aim).add(new Vector3(-bx, by, bz)), (c.scareMs + c.ms * c.flee[1]) * k, c.fireSize, c.fireSpread);
    await this.time.run(c.scareMs * k);
    const lit = new Set<Egg>();
    await Promise.all([
      director.fly('chase', c.ms * k, this.time),
      this.time.run(c.ms * k, p => row.forEach((e, i) => {
        const from = c.flee[0] + late(i);
        const q = clamp01((p - from) / (c.flee[1] - c.flee[0]));
        e.baby.flee(q, c.exitX - e.cell.x);
        if (q > 0 && !lit.has(e)) { lit.add(e); fire.burst(e.at.clone(), 12, 60, 60); }
        e.label.scale.setScalar(1 + 0.4 * q);
        e.label.alpha = 1 - clamp01(q * 2.5);
      })),
    ]);
  }

  update(dt: number): void {
    this.time.update(dt);
    this.babies.forEach(b => b.update(dt));
  }
}
