# CLAUDE.md

Guidance for Claude Code and other agents working in this repository.

V-Slot is a multi-game slot platform: a shared **engine** (reels, spin pipeline, line math, celebrations, HTML paytable overlay, i18n) plus self-contained **games** in `src/games/<id>/`, and a **lobby** that launches them. PixiJS v8 (WebGL renderer; dragon3d uses three.js), TypeScript 5.3 strict, Vite 5. Path alias `@/*` → `src/*`. Portrait mobile only.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server, http://localhost:3000/v-slot/ (lobby), `?game=<id>` opens a game |
| `npm run check` | **Run before every commit.** `tsc --noEmit` (src + tests) + `scripts/check.mjs` (file size, import boundaries, game layout, registry, config sanity, CDN content, no hardcoded UI text, no `Math.random` in math) |
| `npm test` | Unit tests (vitest, `tests/`): line evaluation, anticipation, RNG, money, i18n, paytable template, pipeline, events, wallet, dragon + classic math invariants. **Run before every commit.** |
| `npm run qa [-- <id>]` | Browser smoke test (Playwright): lobby + every game in en/ru — spin, paytable, forced anticipation, forced feature; waits on real game events; screenshots → `qa-shots/`; fails on console errors. Run after UI/engine changes (~2–3 min). |
| `npm run dev` + `?lang=ru` | Any page in another language (default: browser language, fallback `en`) |
| `npm run build` | tsc + Vite bundle → `dist/` (GitHub Pages deploys `main`) |
| `npm run new-game -- <id> [--from classic] [--title "T"]` | Scaffold + register a new game by cloning one |
| `npm run thumbnails [-- <id>]` | Lobby card images → `public/games/<id>/thumb.jpg` (needs dev server + Playwright) |
| `npm run classic:screens` | Regenerate classic `screens.bin` after classic math changes |
| `npm run classic:rtp` | Exact RTP of classic real + demo profiles from `screens.bin`; checks every paytable combination can land |
| `npm run classic:slice` | Re-slice classic art from `src/games/classic/art/source.jpg` (Pillow + numpy) |
| `npm run dragon:reels` | Rebuild dragon base + nest strips for both profiles into `strips.json`; exact base-game RTP per profile |
| `npm run dragon:sim [-- real\|demo spins features]` | Monte-Carlo of the full dragon math incl. Dragon's Nest respins (real TS math via tsx) + exact trigger rate |
| `npm run crystal:sim [-- spins features]` | Monte-Carlo of crystal (base tumbles + orbs + free spins, feature-buy price) |
| `npm run crystal:art` | Redraw crystal art procedurally (symbols, background, buttons; Pillow + numpy) |
| `npm run dragon:slice` | Re-slice dragon art from `src/games/dragon/art/source.png` (Pillow + numpy) |
| `npm run dragon:video` | Dragon animated background: `art/bg-video.mp4` → muted `bg.mp4` + `bg.webm`, overlay cut from `bg.jpg`, tight spin sprite (needs ffmpeg) |
| `npm run dragon3d:reels` / `dragon3d:sim` | Same tools as `dragon:*` for dragon3d's own copy of the math |
| `npm run dragon3d:art` | Join the painted background sheet + depth map; reel frame and SPIN ring out of `src/games/dragon/art/source.png`; symbols, buttons and icons out of the painted sheets in `src/games/dragon3d/art/atlas/`; the treasure nest behind the reels (`nest_*`) (opencv-python-headless, scipy, numba) |
| `npm run dragon3d:model` | Rebuild `dragon.glb` (repaint, glow map, compression) from `src/games/dragon3d/art/dragon-model.glb`; tool packages are listed in the script |

Verification: `npm run check` + `npm test` always; `npm run qa` for anything visual. URL switches (see `engine/core/devFlags.ts`): `?force=feature,anticipation` and `?debug=pipeline` in dev builds, `?seed=<n>` for a reproducible math RNG (dev + demo), `?lang=`, `?mode=real`, `?mode=show`. In dev builds `window.__vslot` (`engine/core/qaHooks.ts`) exposes `spin()`, `openPaytable()`, `state()` and the event log for Playwright / agents.

## Hard Rules

1. **Paytables and translations come from the content CDN, not the bundle.** Paytable = HTML template `paytables/<gameId>/<lang>.html`, shown by the engine `HtmlPaytable` in a sandboxed iframe over the canvas (no scripts). User-facing text = `t('key')` with keys in `i18n/<lang>/{common,<gameId>}.json`; never hardcode UI strings in code (`npm run check` rejects `new Text('literal')`; engine fallbacks live in `ENGINE_STRINGS`). The buttons that open the paytable stay Pixi; all other game UI is Pixi too (three.js in dragon3d). Text baked into skin art must be erased by the game's slicer (`LABEL_BOXES`, inpainted) and drawn back as translated Text: panel captions via `skin.label()`, button captions via `skin.labelButton()` / `SpriteButton.setLabel()` (auto-shrinks with `fitText`). Only logos/brand names stay baked.
2. **Files ≤ 300 lines.** Split into focused modules by responsibility instead of compressing code (enforced by `npm run check`).
3. **Import boundaries** (enforced):
   - `src/engine/**` never imports from games or lobby.
   - `src/games/<id>/**` imports only `pixi.js`, `'@/engine'` (the barrel), `'@/engine/math'` (pure, Node-safe subset for math + tools), `'@/engine/headless'` (no Pixi, for games with their own renderer) and files inside its own folder — never other deep paths. Need something new from the engine? Export it in `src/engine/index.ts` (or `math.ts` if it is pure, `headless.ts` if it needs no Pixi).
   - Nothing reachable from `engine/headless.ts` may import `pixi.js` at runtime (`import type` is fine).
   - `manifest.ts` stays light: `import type` + dynamic `import('./index')` only (keeps games code-split).
4. **Config-driven.** Game design numbers live in `src/games/<id>/config.json`; no magic numbers for math/timing in code.
5. **Money is integer minor units** everywhere (`currency.decimals` says how many). Format only via `formatMoney(cfg, value)`.
6. Changing math inputs requires regenerating derived data (`classic:screens`, `dragon:reels` → `strips.json`, never edited by hand) and updating `rtp` in the config and `GAME.md`.
7. **Play modes:** the platform runs in `demo` unless `?mode=real`. A game may ship a separate demo math profile (`config.json → demo`: dragon RTP ≈411%, classic ≈400%); the paytable shows the active profile's RTP. Real-mode math must stay ≈96% (dragon3d: ≈98%). dragon3d has an honest demo (real odds); its generous profile needs `?mode=show` (`detectShowcase()`).
8. **Randomness & numbers:** game outcomes use `random()` from `@/engine/math` (seedable), never `Math.random` (visual effects may). Engine fallback timings / feel values live only in `engine/config/defaults.ts` and are resolved into `cfg.timing`, `cfg.featureTiming`, `cfg.tease`.
9. **Every paytable combination must be able to land — in every play profile.** Whatever the math draws from (precomputed screens / "seeds", reel strips, nest / bonus strips, demo and real alike), each paytable entry — every symbol × 3, × 4, × 5 (as many counts as the paytable lists) — must occur with probability > 0. A paytable that advertises a win the game can never produce is cheating. Generators enforce it and refuse to write data that breaks it (`classic:screens` → `screens.bin`, `dragon:reels` → `strips.json`); tests re-check every profile with the engine helpers `missingCombosInGrids` (screen pools) / `missingCombosOnStrips` (strips) from `@/engine/math` (`engine/math/combos.ts`). New games must add the same test; a profile may reweight outcomes, but never down to zero for a paytable combination.
10. **Observe, don't couple:** audio, analytics, tutorials and tests subscribe to `gameEvents` (`engine/core/GameEvents.ts`) instead of hooking into engine classes.

## Layout

```
src/
├── index.ts                 Router: ?game=<id> → SlotGame, else Lobby (switching = page reload)
├── engine/                  Game-agnostic core. Public API = engine/index.ts (+ engine/math.ts: pure, no Pixi)
│   ├── contracts.ts         ★ GameDefinition, GameView, Hud, SpinControl, SymbolRenderer, MathModel, GameManifest
│   ├── config/SlotConfig.ts ★ RawSlotConfig (JSON schema as a TS type) + resolveConfig (geometry + defaults)
│   ├── config/defaults.ts   ★ every engine fallback timing / feel value (TIMING_, FEATURE_TIMING_, ANTICIPATION_DEFAULTS)
│   ├── headless.ts          Pixi-free public API: core, pipeline, math, i18n, paytable (router + StandaloneGame)
│   ├── core/ports.ts        What the core needs from the visuals (ReelsPort, WinBoxPort, …): implemented in Pixi here, in three.js by dragon3d
│   ├── core/SlotGame.ts     Composition root: builds and wires every part below to the game's view + math
│   ├── core/SpinLoop.ts     Single spin, hold-to-turbo loop, autoplay; autoplay / quick-spin toggles
│   ├── core/Wallet.ts       Balance + bet selection (minor units)
│   ├── core/WinCycle.ts     Line-by-line win display after a spin (texts → ui/LineInfo under the reels)
│   ├── core/GameEvents.ts   ★ typed event bus `gameEvents` (spinStart, reelLand, symbolLanding, reelsStopped, win, feature*, anticipation*, balance…)
│   ├── core/devFlags.ts     URL switches: ?force=, ?debug=, ?seed=
│   ├── core/qaHooks.ts      window.__vslot in dev builds (QA / agents)
│   ├── core/GameInput.ts    Spin pointer (hit test in game px) + spacebar; tracks buttonHeld
│   ├── core/fitCanvas.ts    Letterboxed canvas scaling (height may be a function: dragon3d adapts to tall phones), goToLobby()
│   ├── core/createApp.ts    Pixi v8 Application tuned for mobile (WebGL, DPR ≤ 2, 60 fps cap, no move events)
│   ├── core/wakeLock.ts     Screen Wake Lock while a game is open (re-acquired on tab return / first tap)
│   ├── core/playMode.ts     detectPlayMode(): `demo` (default, no money backend) or `real` (`?mode=real`)
│   ├── pipeline/            SpinPipeline (pre → server → post middleware) + buildSpinPipeline (all stages)
│   ├── reels/               Reel (state machine, symbol recycling, boost) or DropReel (config.drop: falling pebbles, tumbles) behind ReelView, ReelController (spin control, layers, tumble),
│   │                        WinPresenter (promote / dim / pulse winners)
│   │                        + AnticipationDirector (extends/boosts teasing reels, drives the FX)
│   ├── fx/                  CoinShower (pooled win coins + glints), AnticipationFX (per-game style): flame = flameShader (GLSL Mesh) + Sparks;
│   │                        marquee = MarqueeColumn (chasing casino bulbs); dim veil
│   ├── symbols/             SlotSymbol (pulse + gold frame around a game SymbolView) + pool,
│   │                        LandingFX (symbol landing animation: pop, light sweeps, flash, hue shimmer)
│   ├── math/                evaluateLines (wild-aware), payAnywhere, tumble (runTumbles), cells (valued ids "mult:25"), Paytable helpers, ReelStripMath, computeAnticipation, rng (seedable), types,
│   │                        combos (paytable completeness: missingCombosInGrids / missingCombosOnStrips)
│   ├── drop/                TumblePlayer (cascades + multiplier fly-in), FreeSpinsPlayer (drop-mode free spins)
│   ├── feature/             RespinPlayer (plays a FeatureRound), StickyLayer (sticky cells over reels), FeatureMeter,
│   │                        RespinFlyFX (added respins fly from a cell into the counter)
│   ├── content/cdn.ts       Content CDN base (VITE_CONTENT_CDN or ./cdn/), i18n + paytable URLs
│   ├── i18n/I18n.ts         i18n / t(): CDN translations, lang → en → fallback, detectLanguage()
│   ├── ui/                  WinCelebration, WinBox (+ WinTitle, winTicks plan), LineInfo (info line under the reels), HtmlPaytable + paytableTemplate ({{…}} placeholders), HomeButton, BuyFeatureDialog,
│   │                        SpriteButton / SpriteSpinButton, skin (createSkin: anchors, scale, translated captions),
│   │                        VideoBackdrop (muted autoplay video background + overlay; still picture if it cannot play)
│   │                        loadingScreen (DOM, markup in index.html: progress, game picture, retry on failure; `manifest.loadingArt`)
│   ├── audio/soundSettings.ts  Global sound on/off (localStorage); future audio must respect `muted` / `onChange`
│   └── utils/               Money (formatMoney, assetUrl), Random (blur symbol picker)
├── games/
│   ├── registry.ts          Lobby list (scaffold inserts at @new-game markers)
│   ├── classic/             5×3 777 Casino Classic, sliced fruit-machine skin, precomputed screens.bin math
│   ├── dragon/              4×5 Dragon Hoard, sliced sprite skin, reel-strip math
│   ├── dragon3d/            Dragon Hoard 3D: same math and symbols as dragon, three.js (rigged dragon, 3D world), StandaloneGame
│   └── crystal/             6×5 Crystal Falls: drop mode (tumbles), pay anywhere, multiplier orbs, free spins; procedural art
│       ├── GAME.md          ★ read first when touching a game
│       ├── config.json      engine config + game-specific keys
│       ├── config.ts        typed import (`const raw: RawSlotConfig = json` validates it) + game helpers
│       ├── index.ts         default export GameDefinition
│       ├── manifest.ts      lobby entry (id, title, subtitle, thumbnail, accent, lazy load)
│       ├── math/ views/     MathModel / GameView / SymbolRenderer implementations
│       ├── tools/           offline generators (math tables, art slicing)
│       └── art/             source art (not shipped)
└── lobby/                   Lobby + GameCard (Pixi)
public/games/<id>/           Runtime assets per game (thumb.jpg, screens.bin, sprites…)
public/cdn/                  Local mirror of the content CDN (deploy it to the CDN as-is):
                             i18n/<lang>/common.json, i18n/<lang>/<gameId>.json, paytables/<gameId>/<lang>.html
scripts/                     check.mjs, new-game.mjs, make-thumbnails.cjs, qa.cjs, skin_tools.py (shared slicer helpers)
tests/                       vitest unit tests (helpers.ts builds a tiny test config)
```

## Engine ↔ game contract (src/engine/contracts.ts)

A game's `index.ts` default-exports:

```ts
const game: GameDefinition = {
  config,                                  // resolveConfig(raw)
  loadAssets?: (onProgress) => Promise<void>, // textures etc., before SlotGame is built
  createMath: () => MathModel,             // spin(): SpinResult; optional async load(); optional initialGrid() = first screen
  createSymbolRenderer: () => SymbolRenderer, // createView(id) → { display, setSymbol(id) }
  createView: (actions: GameActions) => GameView,
};
```

**Own renderer:** a game may instead export a `StandaloneGame` (`{ config, launch(onProgress) }`): it builds its own scene on `'@/engine/headless'` and implements the ports of `core/ports.ts`; the router just calls `launch()` and Pixi is never loaded. Example: `games/dragon3d` (three.js, see its `GAME.md`). All other rules (events, i18n, config, math) stay the same.

`GameView` supplies `spinButton` (SpinControl with `hitTest`), `hud` (Hud: balance / bet values), `winBox` (WinBoxLayout: where the engine win box goes), `mountBelowReels` / `mountAboveReels`, `setBetControls`, optional `setAutoplay` / `setQuickSpin` / `update`. Views call back through `GameActions` (`changeBet`, `openPaytable`, `togglePaytable`, `toggleAutoplay`, `toggleQuickSpin`, `buyFeature`). The engine adds reels, celebration, the HTML paytable overlay, the home button (top-left) and the sound toggle (top-right) itself — games only set their positions in config and must keep those corners free. **Button sides (every game):** the info (paytable) button is always on the LEFT, the feature-buy button always on the RIGHT.

## Recipes

**New game:** `npm run new-game -- <id> --from classic` → edit `config.json` (id/title set for you) → replace `views/` and `math/` as needed (reuse `ReelStripMath` for strip math) → `npm run check` → `npm run dev`, open `?game=<id>` → `npm run thumbnails -- <id>` → fill `GAME.md`.

**Change a game:** read its `GAME.md`; stay inside its folder + `public/games/<id>/`.

**Skin from a mockup image:** put it in `art/`, copy a `tools/slice-skin.py` (it imports `scripts/skin_tools.py`: `erase_box`, `inpaint`), measure the reel grid and button centres in source pixels, store anchors in `config.json → skin.ui`, erase baked texts, then in `config.ts` `export const skin = createSkin(config.canvas.width, raw.skin)` and build buttons with the engine `SpriteButton` / `SpriteSpinButton` at `skin.scale`; captions via `skin.label()` / `skin.labelButton()` (see dragon/classic `GAME.md`).

**Paytable / translations:** edit `public/cdn/paytables/<id>/<lang>.html` and `public/cdn/i18n/<lang>/*.json` (later: the real CDN). Template placeholders: `{{title}} {{rtp}} {{lines}} {{bet}} {{lineBet}} {{pay:ID:N}} {{mult:ID:N}} {{symbol:ID}} {{asset:PATH}} {{t:KEY}} {{paylines}} {{buyCost}}` (see `engine/ui/paytableTemplate.ts`). New language = new `i18n/<lang>/` folder + `<lang>.html` per game; missing files fall back to English. `npm run check` validates English presence, key parity and template symbols. Production CDN: build with `VITE_CONTENT_CDN=https://…/` (CDN must allow CORS).

**Change the engine:** keep it game-agnostic; extend `contracts.ts` / `RawSlotConfig` with optional members so existing games keep compiling; verify every game in the browser.

**Bonus features (sticky respins):** the game's MathModel decides the whole round and returns it as `SpinResult.feature` (`FeatureRound`: trigger, initialSticky, steps with grid / newSticky / respinsLeft / line wins, collect, fullBonus, totalWin; values are × line bet). The engine plays it back in the pipeline stage `playFeature` (`RespinPlayer`): trigger pulse → intro window (`feature.title` header, `feature.intro` "CONGRATULATIONS!", `feature.won` "YOU WON {n} RESPINS") → optional initial sticky cells (values drawn by the game's `SymbolView.setValue`; value 0 = no label) → respins with a meter above the reels (respins added by a new sticky cell fly from it into the counter — `RespinFlyFX` comet + sparks — and the number ticks up on landing, `featureTiming.flyMs`) → cells with a value pay one by one → optional full-grid prize → "TOTAL WIN" window (`feature.total`) → base grid restored. Windows (`ui/FeatureBanner`) close by timer or a tap. Views may implement `GameView.setFeatureMode(on)` for mood changes. Timings: `config.feature`. Texts: `feature.*` i18n keys (engine fallbacks in `ENGINE_STRINGS`); a numeric `{n}` param picks plural forms `<key>.one|few|many|other` when present. Keep feature math pure and simulate it (`tools/simulate.ts`). Dev only: `?force=feature` (dragon) makes every spin trigger.

**Symbols that change after the landing (e.g. burnt into wilds):** the math returns `SpinResult.transform` (`{ cells, symbol, grid }`; `grid` of the result stays the landed screen, `wins` / `totalWin` are those of the changed one). The game plays it in its own stage: `buildSpinPipeline(...).insertAfter('resolveTurboMode', …)`, then emits `transform`. Example: dragon's breath in `games/dragon3d` (`?force=breath`).

**State between spins (collecting):** `SpinOptions.bet` gives the MathModel the total bet, so it can keep a state per bet; the game shows and saves it. Example: heat of the nest in `games/dragon3d` (`math/nestHeat.ts`, `NestWarmth.ts`). With real money such a state belongs to the server.

**Wild multipliers:** a wild cell may carry one (`withValue('wild', 3)` → `"wild:3"`); `evaluateLines` multiplies all of them in a winning line together. Wilds pay on their own only if the paytable has an entry for the wild. Example: `games/dragon3d`.

**Drop mode (tumble / cascade, pay anywhere):** `config.drop` (timings over `DROP_DEFAULTS`) makes every column a `DropReel`: on a spin the whole screen clears first — a wave that starts at the bottom-left cell and runs right and up (`clearColDelay` / `clearRowDelay`) — stays empty for `clearMs`, then fills reel by reel (`spin.reelStartInterval`), each column dropping in under gravity as one stack; the bounce ripples up from the bottom row (`landStagger`). In a tumble the winning cells burst and everything above a gap falls as one block with the new cells right on top. Turbo / quick spins: the whole screen falls out at once and the new one drops in at once (no wave, no reel order). Anticipation keeps a column empty longer; STOP drops every column in at once. `config.payMode: "anywhere"` = N+ of a symbol anywhere pays (paytable keys = minimum counts, `paylines: []`, bet unit = total bet). The math decides everything (`runTumbles(grid, evaluate, refill)` + `evaluateAnywhere` from `@/engine/math`) and returns `SpinResult.grid` (what drops in), `tumbles[]` (wins, removed cells, grid after each cascade), optional `multiplier` (orb cells on the final grid, applied value) and optional `freeSpins` (`FreeSpinsRound`: every free spin is a full drop-mode `SpinResult`). The engine plays it: pipeline stage `playTumbles` (`drop/TumblePlayer`: winners pulse, info line `win.cluster`, running amount in the win box, cells burst, the rest tumbles; orbs fly into the win box, `win.multiplier`) and `playFeature` → `drop/FreeSpinsPlayer` (`freespins.*` keys, meter, retrigger window). A cell id may carry a value: `withValue('mult', 25)` → `"mult:25"`; config lookups use the bare symbol and `SymbolView.setValue` gets the caption (`cell.value`). Events: `tumble`, `multiplier`. Paytable completeness for independent-cell math: `missingCombosAnywhere(cfg, weightTables)`. See `games/crystal`.

**Feature buy:** `config.buyFeature = { cost }` (× total bet; dragon picks the active profile's in `config.ts`). Views wire a button to `GameActions.buyFeature()` and enable it from `BetControlsState.canBuy`; the engine shows `ui/BuyFeatureDialog` (feature name, `buy.title`, price, `buy.confirm` / `buy.cancel`), then runs one spin with `ctx.buy` / `ctx.stake` = price (validate + deduct use the stake) and calls `math.spin({ buyFeature: true })` — the MathModel must return a result whose feature triggers. `spinStart` carries `buy` / `stake`; `{{buyCost}}` shows the price in paytables; `__vslot.buyFeature()` buys without the dialog (QA). Price it from the simulator (dragon: `npm run dragon:sim` prints "Feature buy … cost for 96%").

**Landing animations:** a symbol in `config.symbols[]` may declare `landing` (normal stop) and/or `turboLanding` (turbo / quick spins): `{ ms, sweeps, scale, hue, flash, color }`, missing fields from `LANDING_DEFAULTS` (`engine/config/defaults.ts`). When a reel stops, every visible cell whose symbol has the animation for that kind of stop plays it (`SlotSymbol.playLanding` → `LandingFX`: pop, diagonal light bands, flash, `hue` degrees of colour rotation = iridescent shimmer) and `gameEvents` emits `symbolLanding` (hook sounds there). No entry → no animation (a symbol with only `landing` stays still in turbo). Resolved via `cfg.landing(id, turbo)`.

**Win box (every game, engine-owned):** the engine `ui/WinBox` is the one place for the status line and the win amount (line info is the separate info line below). A game only places it: `GameView.winBox: WinBoxLayout = { x, y, w, h, styles? }` (game px, usually exactly over a baked middle HUD panel; `styles` = status / caption / amount `TextStyle`s + `panel` colours / radius, see `ui/winBoxStyle.ts`); `Hud` is just `updateBalanceDisplay`. Outside turbo / quick spins a win counts up in the box (`tickMs`); a BIG+ win (`config.celebration`) climbs to the BIG threshold, rides onto the reels over a dimmed screen and keeps counting tier by tier (`planWinTicks`, pure + tested): the title switches BIG → HUGE → EPIC → MAX with a pop, and coins (`fx/CoinShower`) grow per tier (`coinRate` / `rainRate` / `burst`); then it holds (`holdMs`) and returns. The pipeline awaits it; SPIN / spacebar / a tap jumps to the final amount, the next one closes. Turbo / quick keep the instant amount + old celebration. Settings: `config.winBox` over `WINBOX_DEFAULTS`. Events: `winTier`, `winCountEnd`. QA: `__vslot.showWin(x)` previews x × bet (no money).

**Info line (every game, engine-owned):** `ui/LineInfo` — the pill under the reels with "LINE 3: 3× ACE — 6.00" while `WinCycle` walks through the winning lines (hidden otherwise). Not part of the win box. Position: `config.lineInfo` (`y` = centre in game px, or `gap` below the reels; `LINE_INFO_DEFAULTS`). Text: `win.line` i18n key.

**Anticipation (reel tease):** `config.anticipation` (startReel, minCategory, scatter / scatters[] / scatterTrigger, extraMs, speedBoost, colors, style `flame`|`marquee`, veil, sparks). `computeAnticipation(cfg, grid)` (pure) marks reel i when the reels left of it are one symbol short of the feature (trigger − 1 scatters) or of a `minCategory`+ line win (default HUGE ≈ MEGA). Decided from the final grid, so near misses tease too. Never in turbo / TURBO toggle; dropped if SPIN is held when the tease would start; slam-stop cancels it. The teasing reel gets extra distance + a speed boost, later reels wait; FX style per game: `flame` (GLSL flame border + rising sparks, default) or `marquee` (thin frame with chasing bulbs — light, for classic machines); plus a dim veil (`veil`). Dev only: `?force=anticipation`. `npm run dragon:sim` reports how often it fires.

**Tests:** pure logic gets a vitest test in `tests/` (engine → `tests/engine`, game math → `tests/games/<id>.test.ts`, seed with `createRng`). New game math must at least test its invariants (symbols per reel set, totals add up, reproducible with a seed) and that every paytable combination can land in every profile (Hard Rule 9).

**Video background:** `new VideoBackdrop({ sources: [mp4, webm], still, overlay?, width, height })` from `@/engine`, mounted in `GameView.mountBelowReels`, then `start()`: plays muted + inline + looped without a tap; the still picture stays if the browser refuses (autoplay policy, low-power mode, codec, error). `overlay` = the parts of the still the video scene lacks (frame, plates…), shown only while the video plays; `tint` tints every layer. See dragon `GAME.md`.

**Sound / analytics:** subscribe to `gameEvents` and respect `soundSettings.muted`; nothing in the engine needs to change.

**New pipeline logic:** inject a `PipelineStage` via `pipeline.insertBefore/After()` in `engine/pipeline/buildSpinPipeline.ts`.

## Spin flow

`SpinPipeline.execute(ctx)`; `SpinContext = { balance, lineBet, totalBet, turbo, quick, buy, stake, result, winAmount, cancelled, meta }` (money in minor units).

1. **pre** — validate balance (≥ stake) → stop previous wins → deduct stake (bet, or the feature price) → stop-mode/disable bets → status "Good luck!"
2. **server** — `math.spin({ buyFeature: ctx.buy })` → `ctx.result`
3. **post** — reel animation (quick/turbo = fast; otherwise with anticipation from `computeAnticipation`) → resolve turbo flag → play feature (if `result.feature`) → wins = (base + feature totalWin) × lineBet → credit → win box (count-up / instant amount, or "Place your bets" when nothing won) → win highlight + win cycle → BIG+ show (thresholds `config.celebration`): the awaited win box ride outside turbo / quick, the static / flying `WinCelebration` words in turbo / quick → turbo delay → refresh balance → re-enable controls

## Rendering order

```
Stage
├── GameView.mountBelowReels   (e.g. dragon background sprite)
├── ReelController.container   at (reelOffsetX, reelOffsetY)
│   ├── optional reelStyle.background panel
│   ├── optional reelStyle.separators grid (UNDER the symbols, centred in the symbol.gap between tiles)
│   ├── reelLayer (masked) → Reel[i].symbolContainer
│   ├── overlay (feature sticky cells)
│   ├── AnticipationFX (veil, flame meshes, sparks)
│   └── winLayer (unmasked; winning symbols promoted here)
├── GameView.mountAboveReels   (buttons, HUD)
├── LineInfo                   (engine; win-line text under the reels, config.lineInfo)
├── WinBox                    (engine, placed by GameView.winBox: socket + shade + coins + title + box, rides onto the reels on BIG+ wins)
├── HomeButton                 (config.homeButton — top-left corner in every game)
├── SoundButton                (config.soundButton — top-right corner; toggles soundSettings.muted)
├── FeatureBanner / FeatureMeter (feature intro/outro, respins + running total)
├── WinCelebration
└── (DOM) HtmlPaytable         iframe overlay placed over the canvas rect, hidden by default
```

## Key patterns

- **Symbol recycling:** symbols leaving the bottom jump to the top with a new id: blur zone = random ids at `blurAlpha`, target zone = result ids at full alpha (placed in reverse so they land in the right rows after `snapToTarget()`).
- **Win z-order:** winning symbols move from their reel container to `winLayer` (above the mask) and back before the next spin.
- **Win cycle:** all wins for `winAllDelay`, then each line every `winLineInterval` with a fresh pulse.
- **First screen & blur symbols:** only symbols the base game can really show. `MathModel.initialGrid()` gives the screen before the first spin (dragon: a base-strip stop without win / trigger; classic: a losing screen from `screens.bin`). Blur symbols during spins follow `config.symbols[].weight`; weight 0 = never (dragon's wild exists only in the nest — the feature sets its own blur pool via `FeatureRound.reelSymbols`).
- **Slam stop (every game):** STOP (or SPIN held in turbo) lands ALL reels together, like a turbo stop: reels still waiting for their staggered start start at once, a reel in its bounce-up starts scrolling at once, and every reel scrolls its targets in over the same number of frames (one screen at turbo speed, `ReelController.forceStop` → `Reel.forceStop(frames)`). Without STOP the reels stop one by one as usual. Landing events / animations fire even if a long frame starts and lands a reel in one update.
- **Turbo:** holding SPIN keeps `buttonHeld`; spins loop with abbreviated win display. TURBO toggle (`ctx.quick`) = fast reels, normal wins. AUTO = autoplay loop; SPIN or AUTO stops it. Turbo / quick spins and STOP land with a shortened bounce (`fastLandFactor`). AUTO + TURBO (`SpinLoop.rolling`) = spins back to back: pauses `quickPauseMs` / `quickWinPauseMs` (a BIG+ win keeps `autoplayWinPauseMs`), static win frames, the button stays STOP and STOP ends autoplay.
- **Status line (all games):** engine-driven in the win box (`WinBox.setStatus`) — `status.idle` ("Place your bets") while idle (after load, after a losing spin, after a turbo loop), `status.spin` ("Good luck!") from the SPIN press until the result. Texts are i18n keys in `common.json`; views only render them.
- **Two-colour text:** use two `Text` objects positioned from measured widths (keeps each string a cached texture).
- `BlurFilter` darkens even at blur=0 — use alpha for spin blur.

## PixiJS v8 + mobile performance rules

- **App:** always `createApp(w, h, bg, maxFps?)` (`engine/core/createApp.ts`): WebGL (`preference: 'webgl'`; the flame shader is GLSL), resolution = DPR capped at 2, MSAA only on low-DPI screens, no pointer-move / wheel hit testing, ticker capped at 60 fps (lobby 30). The renderer initialises asynchronously — build display objects in constructors, touch `app` only in `init()` / `mount()`.
- **v8 API:** `new Text({ text, style })`; styles use `stroke: { color, width }`, `dropShadow: shadow(distance, alpha, blur)` and gradients via `vGradient([...colors], stops?)` (engine barrel, `ui/textStyle.ts`; a `TextStyle` cannot be spread — use `style.clone()`). Graphics: `g.rect(...).fill({ color, alpha }).stroke({ width, color, alpha })`, `roundRect`, `circle`, `poly`, `moveTo/lineTo` + one `stroke()`. Blend modes are strings (`'add'`). `Graphics` / `Sprite` are leaves — put children in a `Container`. Ticker callbacks get the `Ticker`: pass `ticker.deltaTime` (1 = one 60 fps frame) to `update(dt)`. Custom meshes: `new Geometry({ attributes: { aPosition, aUV }, indexBuffer })` + `Shader.from({ gl: { vertex, fragment }, resources: { group: { uName: { value, type } } } })`, vertex uses `uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix` (see `fx/flameShader.ts`).
- **No per-frame geometry:** draw `Graphics` once and animate `alpha` / `scale` / `tint` (button glow, sticky glow, anticipation veil). Rebuild only when the shape really changes.
- **Particles = pooled `Sprite`s on one shared texture** (`fx/Sparks.ts → sparkTexture()`, `feature/RespinFlyFX.ts`): hide (`visible = false`) and reuse, never `new Graphics()` per particle, never add/remove children per frame — one batch, no garbage.
- **Text changes are expensive** (canvas raster + texture upload): never set `.text` every frame; throttle tickers (`JackpotTicker`: `skin.jackpot.refreshMs`) and skip unchanged strings.
- **Masks and filters only while needed** (`LandingFX` attaches its mask and hue `ColorMatrixFilter` for the animation, resolution 1, then removes them).
