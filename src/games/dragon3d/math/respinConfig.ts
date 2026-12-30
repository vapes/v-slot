import type { HeatConfig } from './nestHeat';

/** Shape of config.json → "respin" (Dragon's Nest feature).  */
export interface RespinConfig {
  /** The egg: starts the nest from the base reels, adds spins on the nest reels. */
  scatter: string;
  /** Every triggering egg, and every egg landing in the nest, hatches min…max free spins, each number equally likely. */
  hatch: { min: number; max: number };
  /** Letters: base reels only, the dragon's breath burns them. */
  letters: string[];
  /** Symbol that sticks during the respins and substitutes on lines (the wild); no cash value of its own. */
  sticky: string;
  /** Scatters needed anywhere on screen. */
  trigger: number;
  /** Eggs warm the nest up from spin to spin. */
  heat: HeatConfig;
  /** A nest never pays less than this, × total bet. */
  minWin: number;
  /** Symbol counts per nest reel (input of tools/build-reels.mjs). */
  composition: Record<string, number | undefined>[];
}

/** Shape of config.json → "breath": the dragon burns letters of the base reels into wilds. */
export interface BreathConfig {
  /** Share of the base spins without a nest trigger. */
  chance: number;
  /** How many letters burn → weight. */
  wilds: Record<string, number | undefined>;
  /** From this many burnt letters on it is a GREAT breath (its own title). */
  great: number;
  /** The burnt screen pays at least this, × total bet. */
  minWin: number;
}

/** Everything DragonMath needs for one play mode (real / show). */
export interface MathProfile {
  /** Base reel strips (strips.json → <mode>.reels). */
  reels: string[][];
  /** Nest reel strips used during respins (strips.json → <mode>.nest). */
  nest: string[][];
  respin: RespinConfig;
  breath: BreathConfig;
  /** Multiplier of a wild → weight (1 = a plain wild); base breath and nest alike. */
  wildMultipliers: Record<string, number | undefined>;
  /** Most a spin can pay, nest included, × total bet. */
  maxWin: number;
}

export type MathMode = 'real' | 'show';

interface RawMath {
  respin: RespinConfig;
  breath: BreathConfig;
  wildMultipliers: MathProfile['wildMultipliers'];
  maxWin: number;
  show?: { respin?: Partial<RespinConfig>; breath?: Partial<BreathConfig> };
}

/** Merge the real profile with the overrides of the showcase from config.json → show. */
export function buildProfile(raw: RawMath, strips: Record<MathMode, { reels: string[][]; nest: string[][] }>, mode: MathMode): MathProfile {
  const { wildMultipliers, maxWin } = raw;
  const respin = mode === 'show' ? { ...raw.respin, ...raw.show?.respin } : raw.respin;
  const breath = mode === 'show' ? { ...raw.breath, ...raw.show?.breath } : raw.breath;
  return { reels: strips[mode].reels, nest: strips[mode].nest, respin, breath, wildMultipliers, maxWin };
}
