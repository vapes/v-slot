import { beforeAll, describe, expect, it } from 'vitest';
import rulesEn from '../../public/cdn/paytables/dragon3d/en.html?raw';
import rulesRu from '../../public/cdn/paytables/dragon3d/ru.html?raw';
import raw from '../../src/games/dragon3d/config.json';
import strips from '../../src/games/dragon3d/strips.json';
import { cellSymbol, cellValue, createRng, evaluateLines, missingCombosOnStrips, resolveConfig, type RawSlotConfig } from '../../src/engine/math';
import { DragonMath } from '../../src/games/dragon3d/math/DragonMath';
import { buildProfile, type MathMode } from '../../src/games/dragon3d/math/respinConfig';

const cfg = resolveConfig(raw as unknown as RawSlotConfig);
const LINES = cfg.paylines.length;

describe.each<MathMode>(['real', 'show'])('Dragon 3D math (%s profile)', (mode) => {
  const profile = buildProfile(raw, strips, mode);
  const { scatter, hatch, letters, sticky, trigger } = profile.respin;
  const treasures = Object.keys(cfg.paytable).filter(s => !letters.includes(s) && s !== sticky);
  /** Pay symbols of the base reels: the letters and the treasures that live on both. */
  const basePays = [...letters, 'chest', 'gold'];

  it('base reels hold letters, the two best treasures and eggs, free-spin reels treasures, wilds and eggs (no letters)', () => {
    const on = (reels: string[][]) => [...new Set(reels.flat())].sort();
    expect(on(profile.reels)).toEqual([...basePays, scatter].sort());
    expect(on(profile.nest)).toEqual([...treasures, sticky, scatter].sort());
  });

  it('first screen: a real base stop without a win, a trigger or a wild', () => {
    const math = new DragonMath(cfg, profile, createRng(9));
    const onStrips = new Set(profile.reels.flat());
    for (let i = 0; i < 200; i++) {
      const grid = math.initialGrid();
      grid.flat().forEach(s => expect(onStrips.has(s)).toBe(true));
      expect(evaluateLines(cfg, grid)).toHaveLength(0);
      expect(grid.flat().filter(s => s === scatter).length).toBeLessThan(trigger);
      expect(grid.flat()).not.toContain(sticky);
    }
  });

  it('every paytable combination can land: 3×, 4× of each base symbol on the base reels, of each treasure and the wild in the nest', () => {
    const missing = (reels: string[][], own: string[]) => missingCombosOnStrips(cfg, reels).filter(c => own.includes(c.split('×')[0]));
    expect(letters.length + treasures.length + 1).toBe(Object.keys(cfg.paytable).length);
    expect(missing(profile.reels, basePays)).toEqual([]);
    expect(missing(profile.nest, [...treasures, sticky])).toEqual([]);
  });

  describe('forced features', () => {
    const rounds = Array.from({ length: 400 }, (_, i) =>
      new DragonMath(cfg, profile, createRng(1000 + i), true).spin());

    beforeAll(() => expect(rounds.every(r => r.feature)).toBe(true));

    it('needs 3+ eggs; each one hatches 1–5 respins, every number equally often', () => {
      expect(hatch).toEqual({ min: 1, max: 5 });
      const seen: Record<number, number> = {};
      for (const r of rounds) {
        const f = r.feature!;
        expect(f.trigger.length).toBeGreaterThanOrEqual(trigger);
        f.trigger.forEach(([reel, row]) => expect(r.grid[reel][row]).toBe(scatter));
        expect(f.triggerSpins).toHaveLength(f.trigger.length);
        f.triggerSpins!.forEach((n) => { seen[n] = (seen[n] ?? 0) + 1; });
        expect(f.initialRespins).toBe(f.triggerSpins!.reduce((a, b) => a + b, 0));
      }
      expect(Object.keys(seen).map(Number)).toEqual([1, 2, 3, 4, 5]);
      const mean = Object.values(seen).reduce((a, b) => a + b, 0) / 5;
      Object.values(seen).forEach(n => expect(Math.abs(n / mean - 1)).toBeLessThan(0.25));
    });

    it('starts without a wild: all of them land on the reels, and they land often', () => {
      const landed = rounds.map(r => r.feature!.steps.reduce((n, s) => n + s.newSticky.length, 0));
      expect(rounds.every(r => r.feature!.initialSticky.length === 0)).toBe(true);
      expect(landed.reduce((a, b) => a + b, 0) / landed.length).toBeGreaterThan(3.5);
      expect(landed.filter(n => n === 0).length / landed.length).toBeLessThan(0.02);
    });

    it('always pays the promised minimum and never more than the maximum win', () => {
      for (const r of rounds) {
        expect(r.feature!.totalWin).toBeGreaterThanOrEqual(profile.respin.minWin * LINES);
        expect(r.totalWin + r.feature!.totalWin).toBeLessThanOrEqual(profile.maxWin * LINES);
      }
    });

    it('never shows a letter during respins and keeps sticky wilds in place', () => {
      for (const r of rounds) {
        const f = r.feature!;
        const stuck = new Map(f.initialSticky.map(c => [`${c.reel},${c.row}`, c.symbol]));
        for (const step of f.steps) {
          expect(step.grid.flat().filter(s => letters.includes(s))).toEqual([]);
          stuck.forEach((id, k) => { const [re, ro] = k.split(',').map(Number); expect(step.grid[re][ro]).toBe(id); });
          step.newSticky.forEach(c => { expect(cellSymbol(c.symbol)).toBe(sticky); stuck.set(`${c.reel},${c.row}`, c.symbol); });
        }
      }
    });

    it('every egg in the nest hatches 1–5 more respins; wilds add none', () => {
      const seen = new Set<number>();
      for (const r of rounds) {
        let left = r.feature!.initialRespins;
        for (const step of r.feature!.steps) {
          const eggs = step.grid.flatMap((col, reel) => col.flatMap((s, row) => (s === scatter ? [`${reel},${row}`] : [])));
          expect(step.retrigger!.map(e => `${e.reel},${e.row}`)).toEqual(eggs);
          step.retrigger!.forEach(e => seen.add(e.spins));
          const fullNest = step.grid.flat().every(s => cellSymbol(s) === sticky);
          expect(step.respinsLeft).toBe(fullNest ? 0 : left - 1 + step.retrigger!.reduce((n, e) => n + e.spins, 0));
          left = step.respinsLeft;
        }
        expect(left).toBe(0);
      }
      expect([...seen].sort()).toEqual([1, 2, 3, 4, 5]);
    });

    it('pays line wins only: wilds carry no value, totalWin = Σ step line wins', () => {
      for (const r of rounds) {
        const f = r.feature!;
        const cells = f.steps.flatMap(s => s.newSticky);
        expect(cells.every(c => c.value === 0 && !c.tag)).toBe(true);
        expect(f.collect).toBe(0);
        expect(f.fullBonus).toBe(0);
        expect(f.totalWin).toBe(f.steps.reduce((s, st) => s + st.lineWin, 0));
      }
    });
  });

  it("dragon's breath: letters become wilds, eggs and treasures never burn, the spin always pays the promised minimum, and it never meets the nest", () => {
    const math = new DragonMath(cfg, profile, createRng(31), false, true);
    const counts = new Set<number>(), values = new Set<number>();
    for (let i = 0; i < 1500; i++) {
      const r = math.spin();
      expect(!!r.transform).toBe(!r.feature);
      if (!r.transform) continue;
      const { cells, grid, symbol } = r.transform;
      counts.add(cells.length);
      expect(symbol).toBe(sticky);
      expect(new Set(cells.map(String)).size).toBe(cells.length);
      cells.forEach(([reel, row]) => { expect(letters).toContain(r.grid[reel][row]); expect(cellSymbol(grid[reel][row])).toBe(sticky); values.add(cellValue(grid[reel][row]) ?? 1); });
      // nothing else changes
      grid.forEach((col, reel) => col.forEach((s, row) => { if (cellSymbol(s) !== sticky) expect(s).toBe(r.grid[reel][row]); }));
      expect(grid.flat().filter(s => cellSymbol(s) === sticky)).toHaveLength(cells.length);
      expect(r.wins).toEqual(evaluateLines(cfg, grid));
      expect(r.totalWin).toBeGreaterThanOrEqual(profile.breath.minWin * LINES);
    }
    for (const n of Object.keys(profile.breath.wilds).map(Number)) expect(counts).toContain(n);
    expect([...values].sort((a, b) => a - b)).toEqual(Object.keys(profile.wildMultipliers).map(Number));
  });

  it("the dragon breathes as often as the config says", () => {
    const math = new DragonMath(cfg, profile, createRng(8));
    let seen = 0, base = 0;
    for (let i = 0; i < 40_000; i++) { const r = math.spin(); if (!r.feature) base++; if (r.transform) seen++; }
    expect(Math.abs(seen / base / profile.breath.chance - 1)).toBeLessThan(0.15);
  });

  it('is reproducible with the same seed', () => {
    const a = new DragonMath(cfg, profile, createRng(5), true).spin();
    const b = new DragonMath(cfg, profile, createRng(5), true).spin();
    expect(b).toEqual(a);
  });
});

describe('Dragon 3D feature buy', () => {
  it.each<MathMode>(['real', 'show'])('always triggers the nest when bought (%s)', (mode) => {
    const math = new DragonMath(cfg, buildProfile(raw, strips, mode), createRng(77));
    for (let i = 0; i < 50; i++) expect(math.spin({ buyFeature: true }).feature).toBeDefined();
    // a normal spin is not forced
    const plain = Array.from({ length: 200 }, () => math.spin());
    expect(plain.some(r => !r.feature)).toBe(true);
  });
});

describe('Dragon 3D heat of the nest', () => {
  const profile = buildProfile(raw, strips, 'real');
  const { heat, scatter, trigger } = profile.respin;
  const eggsOn = (grid: string[][]) => grid.flat().filter(s => s === scatter).length;

  it('every egg without a trigger counts, a full nest opens on the next spin, then it is cold', () => {
    const math = new DragonMath(cfg, profile, createRng(12));
    let full = 0, chance = 0, wait = 0, longest = 0;
    for (let i = 0; i < 40_000; i++) {
      const before = math.heat.at(100), sure = math.heat.isFull(100);
      const r = math.spin({ bet: 100 });
      wait++;
      if (sure) expect(r.feature).toBeDefined();
      if (r.feature) {
        expect(eggsOn(r.grid)).toBeGreaterThanOrEqual(trigger);
        expect(math.heat.at(100)).toBe(0);
        if (sure) full++; else chance++;
        longest = Math.max(longest, wait);
        wait = 0;
      } else expect(math.heat.at(100)).toBe(Math.min(before + eggsOn(r.grid), heat.full));
    }
    expect(full).toBeGreaterThan(0);
    expect(chance).toBeGreaterThan(0);
    expect(longest).toBeLessThan(250);
  });

  it('every bet has its own nest, and a bought one neither uses nor changes it', () => {
    const math = new DragonMath(cfg, profile, createRng(3));
    math.heat.add(100, heat.full);
    expect(math.heat.isFull(100)).toBe(true);
    expect(math.heat.at(200)).toBe(heat.start);
    expect(math.spin({ bet: 100, buyFeature: true }).feature).toBeDefined();
    expect(math.heat.isFull(100)).toBe(true);
    expect(math.spin({ bet: 100 }).feature).toBeDefined();
  });

  it('is saved and restored; broken data is ignored', () => {
    const math = new DragonMath(cfg, profile, createRng(3));
    let saved: unknown;
    math.heat.onChange = (eggs) => { saved = eggs; };
    math.heat.add(100, 7);
    const again = new DragonMath(cfg, profile, createRng(4));
    again.heat.restore(JSON.parse(JSON.stringify(saved)));
    expect(again.heat.at(100)).toBe(heat.start + 7);
    for (const bad of [null, 5, 'x', { 100: 'a', 200: -3, 300: 1.5 }]) again.heat.restore(bad);
    expect(again.heat.at(100)).toBe(heat.start + 7);
    expect(again.heat.at(200)).toBe(heat.start);
    again.heat.restore({ 200: 999 });
    expect(again.heat.at(200)).toBe(heat.full);
  });
});

/** The base game must stay worth playing: wins are felt, not crumbs below the bet (seeded, real odds). */
describe('Dragon 3D base game feel', () => {
  it('about every sixth spin wins, 2× the bet or more on average, and no win is below the bet', () => {
    const math = new DragonMath(cfg, buildProfile(raw, strips, 'real'), createRng(404));
    const wins: number[] = [];
    const spins = 60_000;
    for (let i = 0; i < spins; i++) { const w = math.spin().totalWin / LINES; if (w > 0) wins.push(w); }
    expect(wins.length / spins).toBeGreaterThan(0.16);
    expect(wins.reduce((a, b) => a + b, 0) / wins.length).toBeGreaterThan(2);
    expect(wins.every(w => w >= 1)).toBe(true);
  });
});

/**
 * Player-facing shape of the feature, not just its invariants: a MAX banner
 * (≥ celebration.max × bet) must stay the exception, and a typical feature
 * must stay well below it. Guards against math changes that make "almost every
 * feature a MAX win" (seeded, 3000 forced features per profile).
 */
describe.each<[MathMode, number, number]>([
  // mode, max share of MAX-banner features, max median (× bet)
  ['real', 0.05, 36],
  ['show', 0.13, 50],
])('Dragon 3D feature win distribution (%s)', (mode, maxShare, maxMedian) => {
  it('keeps MAX wins rare and the median feature modest', () => {
    const math = new DragonMath(cfg, buildProfile(raw, strips, mode), createRng(2024), true);
    const wins = Array.from({ length: 3000 }, () => math.spin().feature!.totalWin / LINES).sort((a, b) => a - b);
    const maxShareSeen = wins.filter(w => w >= raw.celebration.max).length / wins.length;
    expect(maxShareSeen).toBeLessThan(maxShare);
    expect(wins[Math.floor(wins.length / 2)]).toBeLessThan(maxMedian);
    expect(wins[Math.floor(wins.length * 0.95)]).toBeGreaterThan(raw.celebration.epic); // big wins still exist
  });
});

describe('Dragon 3D paytable promises', () => {
  it.each([['ru', rulesRu], ['en', rulesEn]])('the numbers written in the %s rules are those of the math', (_lang, html) => {
    const multipliers = Object.keys(raw.wildMultipliers).filter(n => n !== '1');
    for (const n of [raw.maxWin, raw.respin.minWin, raw.buyFeature.cost, raw.breath.minWin]) expect(html).toContain(`${n}×`);
    for (const n of multipliers) expect(html).toContain(`×${n}`);
    for (const n of Object.keys(raw.breath.wilds)) expect(html).toMatch(new RegExp(`<b>[^<]*\\b${n}\\b[^<]*</b>`));
    const { full, start } = raw.respin.heat;
    expect(html).toContain(`<b>${full}</b>`);
    expect(html).toMatch(new RegExp(`\\b${start} (Яиц|Eggs)`));
    expect(raw.show.buyFeature.cost).toBe(raw.buyFeature.cost);
  });
});
