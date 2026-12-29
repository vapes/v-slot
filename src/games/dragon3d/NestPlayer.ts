import {
  formatMoney, gameEvents, type FeatureRound, type SpinResult, type StickyCell, type WinResult,
} from '@/engine/headless';
import { config } from './config';
import type { DragonDirector } from './creature/DragonDirector';
import { cellCenter } from './creature/DragonDirector';
import type { FireBreath } from './creature/FireBreath';
import type { Reels3D } from './reels/Reels3D';
import type { NestMeter } from './ui/NestMeter';
import type { HatchShow } from './HatchShow';
import type { NestShow } from './NestShow';

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export interface NestStage { reels: Reels3D; meter: NestMeter; show: NestShow; hatch: HatchShow; director: DragonDirector; fire: FireBreath }

/** What the free-spin reels show when they ride in: treasures without a win (reels 1 and 2 share no symbol, no wilds or eggs). */
export function nestGrid(f: FeatureRound): string[][] {
  const pool = [...new Set(f.reelSymbols ?? [])].filter(s => s in config.paytable && s !== config.wild);
  return Array.from({ length: config.grid.cols }, (_, reel) => {
    const own = pool.filter((_s, i) => reel > 1 || i % 2 === reel);
    const from = Math.floor(Math.random() * own.length);
    return Array.from({ length: config.grid.rows }, (_r, row) => own[(from + row) % own.length]);
  });
}

/**
 * Plays the Dragon's Nest round decided by DragonMath (same script as the
 * engine RespinPlayer): the eggs pulse → hatch, each with its number
 * of free spins (HatchShow) → NestShow.intro (the dragon chases the babies
 * through the gates, the treasures of the nest fly onto the reels) → the dragon burns the first wild(s) into the nest → free spins; every new WILD is set on fire by the dragon and sticks,
 * every egg hatches and its number flies into the counter → NestShow.outro (the dragon throws them back, "TOTAL WIN", dawn, base grid).
 */
export class NestPlayer {
  constructor(private s: NestStage) {}

  async play(f: FeatureRound, baseGrid: string[][], lineBet: number, fast: boolean): Promise<void> {
    const { reels, meter, show, hatch } = this.s;
    const ft = config.featureTiming;
    const ms = (normal: number) => (fast ? normal * ft.fastFactor : normal);
    const money = (v: number) => formatMoney(config, v * lineBet);

    gameEvents.emit('featureStart', { feature: f });
    const trigger: WinResult = { paylineIndex: -1, symbol: '', count: f.trigger.length, multiplier: 0, positions: f.trigger };
    reels.showWins({ grid: baseGrid, wins: [trigger], totalWin: 0 }, 700);
    await wait(ms(ft.triggerMs));
    reels.clearWins();
    reels.setBlurPool(f.reelSymbols ?? null);
    const brood = await hatch.play(f.trigger, f.triggerSpins ?? [], fast);
    await show.intro(f.initialRespins, nestGrid(f), brood, fast);

    let respins = f.initialRespins;
    let running = 0;
    meter.show(respins, money(0));
    for (const c of f.initialSticky) await this.ignite(c, ms(ft.newStickyMs));
    for (const [index, step] of f.steps.entries()) {
      meter.setRespins(respins - 1);
      await this.spin(step.grid, fast);
      for (const c of step.newSticky) await this.ignite(c, ms(ft.newStickyMs));
      running += step.lineWin;
      meter.setTotal(money(running));
      if (step.retrigger?.length) {
        await hatch.playInNest(step.retrigger, fast, from => meter.fly(from, ms(ft.flyMs)));
        meter.pop();
      }
      respins = step.respinsLeft;
      meter.setRespins(respins);
      if (step.wins.length) {
        reels.showWins({ grid: step.grid, wins: step.wins, totalWin: step.lineWin }, 900);
        await wait(ms(ft.stepWinMs));
        reels.clearWins();
      }
      gameEvents.emit('featureStep', { index, newSticky: step.newSticky.length, respinsLeft: respins });
      await wait(ms(ft.stepPauseMs));
    }

    meter.hide();
    reels.setBlurPool(null);
    await show.outro(f.totalWin * lineBet, baseGrid, fast);
    gameEvents.emit('featureEnd', { totalWin: f.totalWin * lineBet });
  }

  /** The dragon sets a cell on fire: a wild that stays, with or without a multiplier. */
  private async ignite(c: StickyCell, ms: number): Promise<void> {
    const { reels, director, fire } = this.s;
    director.burn(c.reel, c.row, ms);
    fire.burst(cellCenter(c.reel, c.row, 24), 16, 74, 62);
    reels.addSticky(c);
    await wait(ms);
  }

  private spin(grid: string[][], fast: boolean): Promise<void> {
    return new Promise((resolve) => {
      const result: SpinResult = { grid, wins: [], totalWin: 0 };
      if (fast) this.s.reels.startTurboSpin(result, resolve);
      else this.s.reels.startSpin(result, resolve);
    });
  }
}
