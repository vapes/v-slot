/**
 * Monte-Carlo report for Dragon Hoard 3D incl. the Dragon's Nest respins.
 * Runs the real game math (math/DragonMath.ts) in Node.
 *
 *   npm run dragon3d:sim                       (real profile, 5M spins + 200k forced features)
 *   npm run dragon3d:sim -- show 2000000 100000 (showcase profile, custom sample sizes)
 *
 * The nest keeps its heat from spin to spin, so its RTP is measured on the long
 * run itself; the forced batch is the bought nest (the same math, for the price).
 */
// Node global (no @types/node in this browser project)
declare const process: { argv: string[] };

import raw from '../config.json';
import strips from '../strips.json';
import { computeAnticipation, resolveConfig, type RawSlotConfig } from '@/engine/math';
import { DragonMath } from '../math/DragonMath';
import { buildProfile, type MathMode } from '../math/respinConfig';

const MODE: MathMode = process.argv[2] === 'show' ? 'show' : 'real';
const nums = process.argv.slice(2).filter(a => /^\d+$/.test(a)).map(Number);
const SPINS = nums[0] ?? 5_000_000;
const FEATURES = nums[1] ?? 200_000;

const cfg = resolveConfig(raw as RawSlotConfig);
const profile = buildProfile(raw, strips, MODE);
const LINES = cfg.paylines.length;

const math = new DragonMath(cfg, profile);
let base = 0, hits = 0, triggers = 0, maxWin = 0, teases = 0, teasesWon = 0;
let breaths = 0, below = 0, great = 0;
/** Spins without the nest that pay this much or more, × bet. */
const BIG_BASE = [10, 25, 50];
const bigBase = BIG_BASE.map(() => 0);
/** One player: SESSION.bank bets, SESSION.spins spins. */
const SESSION = { bank: 200, spins: 500 };
const session = { n: 0, bust: 0, up: 0, nest: 0, peak: 0 };
let bank = SESSION.bank, top = bank, played = 0, sawNest = false;
const nests: { win: number; wilds: number; gap: number; full: boolean }[] = []; // natural ones, × total bet
let gap = 0;
const breathWins: number[] = []; // × total bet
for (let i = 0; i < SPINS; i++) {
  const full = math.heat.isFull(0);
  const r = math.spin();
  gap++;
  base += r.totalWin;
  const total = r.totalWin + (r.feature?.totalWin ?? 0);
  if (total > 0) hits++;
  if (!r.feature && total > 0 && total < LINES) below++;
  if (!r.feature) BIG_BASE.forEach((x, k) => { if (total >= x * LINES) bigBase[k]++; });
  if (r.transform && r.transform.cells.length >= profile.breath.great) great++;
  bank += total / LINES - 1;
  top = Math.max(top, bank);
  sawNest ||= !!r.feature;
  if (++played === SESSION.spins || bank < 1) {
    session.n++;
    if (bank < 1) session.bust++;
    if (bank > SESSION.bank) session.up++;
    if (sawNest) session.nest++;
    if (top >= SESSION.bank * 1.5) session.peak++;
    bank = top = SESSION.bank; played = 0; sawNest = false;
  }
  if (r.transform) { breaths++; breathWins.push(r.totalWin / LINES); }
  if (r.feature) {
    triggers++;
    nests.push({ win: r.feature.totalWin / LINES, wilds: r.feature.steps.reduce((n, x) => n + x.newSticky.length, 0), gap, full });
    gap = 0;
  }
  if (computeAnticipation(cfg, r.grid).some(Boolean)) {
    teases++;
    if (r.feature) teasesWon++;
  }
  if (total > maxWin) maxWin = total;
}

const forced = new DragonMath(cfg, profile, Math.random, true);
let fWin = 0, fCollect = 0, fLines = 0, respins = 0, eggs = 0, hatched = 0, fMax = 0;
let buyBase = 0;
for (let i = 0; i < FEATURES; i++) {
  const r = forced.spin({ buyFeature: true });
  const f = r.feature!;
  buyBase += r.totalWin;
  fWin += f.totalWin;
  fCollect += f.collect;
  fLines += f.totalWin - f.collect - f.fullBonus;
  respins += f.steps.length;
  hatched += f.steps.reduce((n, s) => n + (s.retrigger?.length ?? 0), 0);
  eggs += f.steps.reduce((n, s) => n + s.newSticky.length, 0);
  fMax = Math.max(fMax, f.totalWin);
}

/** Exact P(trigger): convolution of per-reel scatter-count distributions over all stops. */
function exactTriggerRate(): number {
  const rows = cfg.grid.rows;
  let dist = [1];
  for (const strip of profile.reels) {
    const d = new Array(rows + 1).fill(0);
    for (let i = 0; i < strip.length; i++) {
      let n = 0;
      for (let r = 0; r < rows; r++) if (strip[(i + r) % strip.length] === profile.respin.scatter) n++;
      d[n] += 1 / strip.length;
    }
    const next = new Array(dist.length + rows).fill(0);
    dist.forEach((p, a) => d.forEach((q, b) => { next[a + b] += p * q; }));
    dist = next;
  }
  return dist.slice(profile.respin.trigger).reduce((a, b) => a + b, 0);
}

const pct = (x: number) => `${(x * 100).toFixed(3)}%`;
const trigRate = triggers / SPINS;
const meanFeature = fWin / FEATURES / LINES; // × total bet
const baseRtp = base / SPINS / LINES;
const nestMean = nests.reduce((s, n) => s + n.win, 0) / Math.max(1, nests.length);
const featureRtp = trigRate * nestMean;
console.log(`Profile          : ${MODE}   spins: ${SPINS.toLocaleString()}   forced features: ${FEATURES.toLocaleString()}`);
console.log(`Base-game RTP    : ${pct(baseRtp)}`);
console.log(`Feature trigger  : 1 in ${(1 / trigRate).toFixed(1)}  (${pct(trigRate)})`);
console.log(`Nest             : mean ${nestMean.toFixed(1)} × bet, ${pct(nests.filter(n => n.full).length / nests.length)} of them opened by the full heat, longest wait ${nests.reduce((m, n) => Math.max(m, n.gap), 0)} spins`);
console.log(`Wilds per nest   : mean ${(nests.reduce((n, x) => n + x.wilds, 0) / Math.max(1, nests.length)).toFixed(2)}, none at all in ${pct(nests.filter(n => n.wilds === 0).length / nests.length)}`);
console.log(`Bought nest      : mean ${meanFeature.toFixed(2)} × bet  (sticky ${(fCollect / FEATURES / LINES).toFixed(2)}, lines ${(fLines / FEATURES / LINES).toFixed(2)})`);
console.log(`Feature RTP      : ${pct(featureRtp)}`);
console.log(`TOTAL RTP        : ${pct(baseRtp + featureRtp)}`);
const exact = exactTriggerRate();
console.log(`Exact trigger    : 1 in ${(1 / exact).toFixed(2)} by chance alone (without the full heat)`);
console.log(`Hit frequency    : ${pct(hits / SPINS)}   mean win ${((base / LINES) / (hits - triggers)).toFixed(2)} × bet (without the nest)   below the bet: ${pct(below / hits)} of wins`);
console.log(`Big base wins    : ${BIG_BASE.map((x, k) => `${x}×+ 1 in ${(SPINS / Math.max(1, bigBase[k])).toFixed(0)}`).join(', ')}`);
console.log(`Session          : ${SESSION.bank} bets, ${SESSION.spins} spins → bust ${pct(session.bust / session.n)}  in plus ${pct(session.up / session.n)}  was 50% up ${pct(session.peak / session.n)}  saw the nest ${pct(session.nest / session.n)}`);
breathWins.sort((a, b) => a - b);
const breathMean = breathWins.reduce((a, b) => a + b, 0) / Math.max(1, breaths);
const bq = (p: number) => (breathWins[Math.floor(p * (breathWins.length - 1))] ?? 0).toFixed(1);
console.log(`Dragon's breath  : 1 in ${(SPINS / breaths).toFixed(1)}   mean ${breathMean.toFixed(2)} × bet → RTP ${pct((breaths / SPINS) * breathMean)} (part of the base game)   median ${bq(0.5)}  p90 ${bq(0.9)}  p99 ${bq(0.99)}  max ${bq(1)}   great 1 in ${(SPINS / Math.max(1, great)).toFixed(0)} spins`);
console.log(`Anticipation     : ${pct(teases / SPINS)} of spins, ${pct(teasesWon / Math.max(1, teases))} of them end in the feature`);
console.log(`Respins / feature: ${(respins / FEATURES).toFixed(2)}   sticky / feature: ${(eggs / FEATURES).toFixed(2)}   eggs / feature: ${(hatched / FEATURES).toFixed(2)}`);
const buyCost = (MODE === 'show' ? raw.show.buyFeature : raw.buyFeature).cost;
const buyMean = (buyBase + fWin) / FEATURES / LINES;
console.log(`Feature buy      : mean ${buyMean.toFixed(2)} × bet (trigger spin ${(buyBase / FEATURES / LINES).toFixed(2)} + nest ${meanFeature.toFixed(2)}) → at ${buyCost} × bet: RTP ${pct(buyMean / buyCost)}  (cost for 96%: ${(buyMean / 0.96).toFixed(1)} × bet)`);
const natural = nests.map(n => n.win);
natural.sort((a, b) => a - b);
const q = (p: number) => natural[Math.floor(p * (natural.length - 1))].toFixed(1);
const share = (x: number) => pct(natural.filter(w => w >= x).length / natural.length);
const cel = raw.celebration;
console.log(`Feature win dist : p25 ${q(0.25)}  median ${q(0.5)}  p75 ${q(0.75)}  p95 ${q(0.95)}  p99 ${q(0.99)} × bet   500×+ ${share(500)}  1000×+ ${share(1000)}  2500×+ ${share(2500)}`);
console.log(`Feature banners  : BIG+ ${share(cel.big)}  HUGE+ ${share(cel.huge)}  EPIC+ ${share(cel.epic)}  MAX ${share(cel.max)} of features`);
console.log(`Max win seen     : spin ${(maxWin / LINES).toFixed(1)} × bet, feature ${(fMax / LINES).toFixed(1)} × bet`);
