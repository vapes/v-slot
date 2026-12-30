import { gameEvents, type SpinResult } from '@/engine/headless';
import { MATH, MODE, scene3d } from './config';
import { cellCenter } from './creature/DragonDirector';
import type { NestHeat } from './math/nestHeat';
import type { HeatBar } from './ui/HeatBar';
import type { NestMeter } from './ui/NestMeter';

const KEY = `vslot.dragon3d.nest.${MODE}`;

/**
 * Shows the heat of the nest (math/nestHeat.ts) and remembers it between
 * visits: eggs that did not open the nest fly into the bar as fire comets.
 * Demo only: with real money the server owns this state.
 */
export class NestWarmth {
  private bet = 0;

  constructor(private heat: NestHeat, private bar: HeatBar, private meter: NestMeter) {
    try {
      heat.restore(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
    } catch { /* no storage, or not ours: start fresh */ }
    heat.onChange = (eggs) => {
      try { localStorage.setItem(KEY, JSON.stringify(eggs)); } catch { /* private mode: lasts for this visit */ }
    };
    // the free-spin plate takes the place of the bar
    gameEvents.on('featureStart', () => { bar.visible = false; });
    gameEvents.on('featureEnd', () => { bar.visible = true; this.refresh(); });
  }

  /** The nest of this total bet. */
  show(bet: number): void {
    this.bet = bet;
    this.refresh();
  }

  /** The reels stand: the eggs of a spin without a trigger warm the nest (nobody waits for it). */
  collect({ grid, feature }: SpinResult): void {
    if (feature) return;
    const { scatter } = MATH.respin;
    const eggs = grid.flatMap((col, reel) => col.flatMap((s, row) => (s === scatter ? [cellCenter(reel, row, 30)] : [])));
    if (!eggs.length) return;
    // what the bar shows on landing: the next spin may have been drawn by then
    const now = this.heat.at(this.bet);
    void Promise.all(eggs.map(from => this.meter.fly(from, scene3d.heatBar.flyMs, this.bar.tip(now)))).then(() => this.bar.set(now));
  }

  private refresh(): void { this.bar.set(this.heat.at(this.bet), true); }
}
