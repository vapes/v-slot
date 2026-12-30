import {
  evaluateLines, random, ReelStripMath, toSpinResult,
  type FeatureRound, type FeatureStep, type MathModel, type SlotConfig, type SpinOptions, type SpinResult, type StickyCell,
} from '@/engine/math';
import { drawBreath } from './dragonBreath';
import { NestHeat } from './nestHeat';
import type { MathProfile } from './respinConfig';
import { hotWild } from './wilds';

type Rng = () => number;

/**
 * Dragon Hoard 3D math: base reel strips + dragon's breath + "Dragon's Nest".
 * Pure (no renderer/DOM) so tools/simulate.ts can run it in Node.
 *
 * Base reels: letters, the two best treasures in tall stacks, eggs. On some
 * spins that do not start the nest the dragon burns letters into wilds
 * (dragonBreath.ts). 3+ eggs anywhere start the nest: every egg hatches
 * hatch.min…max free spins, drawn evenly; the eggs do not stay.
 *
 * Eggs of the other base spins warm the nest up (nestHeat.ts): a full nest
 * opens on the next spin.
 *
 * Nest: treasures, wilds and eggs. It starts without a wild; every wild that
 * lands sticks to the end. A wild may carry a multiplier (drawn once,
 * when it lights up); in a line win all of them are multiplied together. Eggs
 * hatch more spins. The round ends when the spins run out, every cell holds a
 * wild, or the spin has paid `maxWin`; a round below `minWin` is never dealt.
 * The whole round is decided here, the game only replays it.
 */
export class DragonMath implements MathModel {
  readonly heat: NestHeat;
  private base: ReelStripMath;

  constructor(private cfg: SlotConfig, private p: MathProfile,
              private rng: Rng = random, private forceFeature = false, private forceBreath = false) {
    this.base = new ReelStripMath(cfg, p.reels, rng);
    this.heat = new NestHeat(p.respin.heat);
  }

  /**
   * `buyFeature`: base spins are redrawn until they trigger the nest (3+ eggs), and so is the spin after the nest got full.
   * A bought nest neither uses nor changes the heat.
   */
  spin(opts?: SpinOptions): SpinResult {
    const { trigger: need } = this.p.respin;
    const bet = opts?.bet ?? 0;
    const buy = !!opts?.buyFeature;
    const force = this.forceFeature || buy || this.heat.isFull(bet);
    let result = this.base.spin();
    for (let i = 0; force && this.scatters(result.grid).length < need && i < 1_000_000; i++) {
      result = this.base.spin();
    }
    const trigger = this.scatters(result.grid);
    if (trigger.length >= need) {
      result.feature = this.playNest(trigger, this.times(this.p.maxWin) - result.totalWin);
      if (!buy) this.heat.cool(bet);
      return result;
    }
    this.heat.add(bet, trigger.length);
    if (this.forceBreath || this.rng() < this.p.breath.chance) {
      const { grid } = result;
      const transform = drawBreath(this.cfg, this.p, grid, this.rng);
      const burnt = toSpinResult(this.cfg, transform.grid);
      return { ...burnt, totalWin: Math.min(burnt.totalWin, this.times(this.p.maxWin)), grid, transform };
    }
    return result;
  }

  /** First screen: a real base-strip stop with no line win and no nest trigger. */
  initialGrid(): string[][] {
    let grid = this.base.spin().grid;
    for (let i = 0; i < 1000; i++) {
      if (evaluateLines(this.cfg, grid).length === 0 && this.scatters(grid).length < this.p.respin.trigger) break;
      grid = this.base.spin().grid;
    }
    return grid;
  }

  /** × total bet → × line bet. */
  private times(bets: number): number { return bets * this.cfg.paylines.length; }

  private scatters(grid: string[][]): [number, number][] {
    const out: [number, number][] = [];
    grid.forEach((col, reel) => col.forEach((s, row) => { if (s === this.p.respin.scatter) out.push([reel, row]); }));
    return out;
  }

  /** Free spins inside one egg. */
  private hatch(): number {
    const { min, max } = this.p.respin.hatch;
    return min + Math.floor(this.rng() * (max - min + 1));
  }

  /** A sticky wild: no cash value of its own, its multiplier is part of the symbol id. */
  private stick(reel: number, row: number): StickyCell {
    return { reel, row, symbol: hotWild(this.p.respin.sticky, this.p.wildMultipliers, this.rng), value: 0 };
  }

  private playNest(trigger: [number, number][], cap: number): FeatureRound {
    const triggerSpins = trigger.map(() => this.hatch());
    const floor = this.times(this.p.respin.minWin);
    for (;;) {
      const round = this.drawRound(trigger, triggerSpins, cap);
      if (round.totalWin >= floor) return round;
    }
  }

  private drawRound(trigger: [number, number][], triggerSpins: number[], cap: number): FeatureRound {
    const { cols, rows } = this.cfg.grid;
    const wild = this.p.respin.sticky;
    const initialRespins = triggerSpins.reduce((a, b) => a + b, 0);
    const sticky = new Map<string, StickyCell>();

    const steps: FeatureStep[] = [];
    let left = initialRespins;
    let totalWin = 0;
    while (left > 0) {
      const newSticky: StickyCell[] = [];
      const grid = this.p.nest.map((strip, reel) => {
        const stop = Math.floor(this.rng() * strip.length);
        return Array.from({ length: rows }, (_, row) => {
          const stuck = sticky.get(`${reel},${row}`);
          if (stuck) return stuck.symbol;
          const s = strip[(stop + row) % strip.length];
          if (s !== wild) return s;
          const cell = this.stick(reel, row);
          newSticky.push(cell);
          return cell.symbol;
        });
      });
      newSticky.forEach(c => sticky.set(`${c.reel},${c.row}`, c));
      const retrigger = this.scatters(grid).map(([reel, row]) => ({ reel, row, spins: this.hatch() }));

      const wins = evaluateLines(this.cfg, grid);
      const lineWin = Math.min(wins.reduce((s, w) => s + w.multiplier, 0), cap - totalWin);
      totalWin += lineWin;
      const over = totalWin >= cap || sticky.size === cols * rows;
      left = over ? 0 : left - 1 + retrigger.reduce((n, e) => n + e.spins, 0);
      steps.push({ grid, wins, lineWin, newSticky, retrigger, respinsLeft: left });
    }

    return {
      kind: 'respins', trigger, triggerSpins, initialSticky: [], initialRespins, steps,
      reelSymbols: this.p.nest.flat(), // spinning reels show wilds and eggs as often as the strips hold them
      collect: 0, fullBonus: 0, totalWin,
    };
  }
}
