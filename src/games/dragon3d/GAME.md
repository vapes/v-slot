# Dragon Hoard 3D (`dragon3d`)

The three.js version of `dragon` (the Pixi original, which stays a separate game). The math started as a copy of `dragon`'s and is this game's own: changing one does not change the other.

4 reels × 5 rows, 20 lines, portrait mobile, game box 540×900 (tall phones show more sky and ground, up to 540×1260), PLN with 2 decimals. **Rendered with three.js** (no Pixi): a rigged fire-breathing dragon, the painted scenery and gold frame of the original as lit 3D relief, drum reels and 3D buttons on the engine's renderer-free core.

## How it is built
`index.ts` exports a `StandaloneGame` (`launch()`); `DragonGame.ts` is the composition root (the 3D counterpart of the engine `SlotGame`). It reuses `@/engine/headless`: Wallet, `buildSpinPipeline`, SpinLoop, WinCycle, GameInput, AnticipationDirector, HtmlPaytable, i18n, events, QA hooks. The visuals implement the engine ports (`core/ports.ts`). Never import `'@/engine'` or `pixi.js` here: that would load Pixi.

| Path | Role |
|---|---|
| `config.json` → `scene3d` | All 3D tuning: cameras, dragon pose / gaze / jaw, fire, idle behaviour, reels, particles, quality |
| `config.json` → `skin.ui` | HUD anchors in px of the original mockup (971 wide), read through `uiAnchor()` |
| `gl/` | `Stage` (renderer, four layers, adaptive resolution), `Label` / `Plate` (canvas-texture text and panels), `materials` (golds + environment map), `shapes` (icons), `noise` (GLSL), `Taps` (pointer → zones) |
| `world/` | Background: `scenery` = the painted castle / mountains / lava as a 3D relief (depth map → real distances, so camera drift gives parallax) with a shader for running lava, clouds, glints, fire light and night; `embers`; `World` = camera drift, night mode |
| `creature/` | `Dragon` (clips + procedural neck aim, jaw, mouth), `aim` (pure, tested), `PawGrip` (front paws on the frame), `FireBreath` (GPU particles + point light), `DragonDirector` (what the dragon does on which game event) |
| `reels/` | `StoneWall` (the stone `_wall.jpg` behind the symbols: one picture that stands still while they spin and reaches under the frame, `scene3d.frame.opening`), `window` (clipping exactly at the frame, in perspective), `Tile` (the cut-out symbol, with a stone slab only as debris or a sticky wild; matte so that the painted shine keeps its colours; winners stay in place with a gold ring and pulsing light; landing = small swell + glint), `Reel3D` (strip motion), `Reels3D` (`ReelsPort`, sticky wilds), `TeaseFX` / `FlameBorder`, `ReelFrame` |
| `ui/` | `Controls` + `Button3D`, `WinBox3D` + `Coins`, `BuyDialog`, `FieldText` (big words in the empty reel field), `Overlays` (line info, turbo words), `NestMeter` (plate on the frame, in the main layer: the dragon's head hangs over its empty middle; `scene3d.nestMeter`), `order` (draw order) |
| `NestPlayer.ts` | Plays the Dragon's Nest round |
| `NestWarmth.ts` | Heat of the nest in the base game: eggs fly into `ui/HeatBar`, state saved |
| `BreathShow.ts` | Dragon's breath in the base game: letters burn into wilds |
| `HatchShow.ts` | The triggering eggs hatch and show their free spins (`creature/Hatchling`, `creature/eggShell`) |
| `NestShow.ts` | The raid on the nest and the way back (`creature/flight.ts` paths, `reels/Shatter` debris + flying treasures, `gl/Timeline` game clock) |
| `creature/SkyChase.ts` | The dragon hunts its hatchlings from edge to edge across the sky during all free spins, far away, as black shapes (`creature/silhouette.ts`) |
| `math/`, `strips.json`, `tools/build-reels.mjs`, `tools/simulate.ts` | Math (pure) |
| `tools/relief.py` | Blender: bakes scales and fold shadows for the dragon's skin → `art/dragon-relief.webp` |
| `tools/sculpt/` | Blender: sculpts head, jaw, front paw and wing bones → `art/sculpt/` |
| `tools/prepare-model.mjs` | `npm run dragon3d:model`: `art/dragon-model.glb` → `public/games/dragon3d/dragon.glb` (four legs, five fingers, 2D-style head and neck, repaint, glow map, meshopt, WebP) |
| `tools/art/` | `npm run dragon3d:art`: `art/source.png` of `dragon` → `public/games/dragon3d/art/`: `scene.jpg` + `depth.png` (`scene.py`, from the painted sheet `art/atlas/background.jpg`: a 9:20 scene as two overlapping halves side by side), `frame.webp` + `spin.webp` (`cutouts.py`) |
| `tools/art/atlas.py` | Part of `npm run dragon3d:art`: the painted sheets `art/atlas/{symbols,letters,controls}.png` (transparent, one sprite per grid cell; the wild is the emerald ring of `wild.png`, not the dragon's head on the symbol sheet) → `symbols/<id>.webp`, `symbols/_wall.jpg`, `ui/*.webp` (button bases, icons, coin, dialog buttons). Repaint a sprite: replace it in its sheet, same cell, run the script; a new egg shape needs new `EGG` / `ART` numbers in `creature/eggShell.ts` |

**Tall screens:** `gl/view.ts` gives the canvas the shape of the window (9:15 … 9:21, `scene3d.view`): `top` = share of the extra height that goes above the game box, `buttons` = how far the button row follows the bottom edge down. Both cameras only see more (`setViewOffset`), so every place in game px stays the same; things that leave or enter over the upper / lower edge must add `view.top` / `view.bottom`.

**Scenery tuning:** `scene3d.scenery.top` / `height` = where the picture lies around the game box (game px); the shader's rows (sky, lava, gold) are shares of the picture. `scene3d.scenery.near` = distance of the nearest ground (must match `NEAR` in `scene.py`), `sway` = camera drift in x / y / z; `scene3d.frame` = top of the frame art (mockup px), its z and own light.

**Layers** (each with a fresh depth buffer): world (own camera) → main (dragon, frame, reels, fire) → hud → dim → over (windows, win show). The shared perspective camera is calibrated so that plane z = 0 equals game pixels: a mesh at `(x, -y, 0)` sits at game px `(x, y)`, z > 0 comes towards the player.

## The dragon
Model: "Red Dragon" by absol, **CC BY 4.0 — the credit in the paytable footer and `public/games/dragon3d/CREDITS.txt` must stay.** Clips `idle`, `roar`, `fly` (`fly` = every scripted flight). Each frame the clip poses the body, then `aimChain` bends neck and head to the look target and the jaw opens; fire starts at the mouth. The body stands behind the frame, but head and neck are depth-tested `dragon.headLift` px closer to the player (`creature/headLift.ts`), so the muzzle always hangs over the reels, winners and the flames of sticky wilds (`reels.flameLift`), never inside them; flights switch it off.

**Four legs.** The original is a wyvern that walks on its wings. `tools/model/` rebuilds it on every `npm run dragon3d:model`: `four-legs.mjs` keeps the arm as a front leg (own clips in idle / roar, tucked in flight: `TUCK`) and gives a copy of it with the membrane to the wings, on a copy of the shoulder bones (`fly.*`) higher on the back (`WING_AT`); `calm.mjs` damps the rocking of the trunk in idle and roar (a dragon hanging by its paws moves neck and head); `wing-pose.mjs` holds both wings open in idle, beats them in the roar and keeps the authored beat in `fly`. An optional argument of the script = another output file, for trying things out.

**Head and front paws of the 2D dragon** (`src/games/dragon/art/source.png` is the reference), sculpted by script in Blender: `tools/sculpt/`. `clay.py` = distance fields that melt into each other, `shape.py` = the forms (skull and jaw profiles, `HORNS`, `BROW`, `SPIKES`, `TEETH`, eye, nostril; x = outwards, u = to the nose, v = up), `paint.py` = scales and colours, `paw.py` and `wing.py` = all of that for the left front paw and wing bones (the right ones are mirror images), `build.py <head | jaw | paw | arm | strut>` = dense sculpt → light mesh with baked colour, glow, normal and roughness maps (`art/sculpt/`, setup in its header, ≈1 min each, can run side by side; `VOXEL=0.07` = quick try). `tools/model/head.mjs` cuts the original head off, thickens the neck (`GIRTH`), adds the glowing throat plates (`THROAT`) and puts skull and jaw on the bones `head1` and `ago1` (`FRAMES` = place, angle, size). After a change: `build.py`, then `npm run dragon3d:model`.

**Head and hide after Igor Bondarenko's dragon** (fork `zestranec/v-slot`). `art/sculpt/{head,jaw}.*` are his sculpt and paint (recurved teeth, eyelids, brow folds; `sculpt/shape.py` + `paint.py` are his too), the throat plates of `parts.mjs` as well. His run-time scale and horn shaders are baked into the atlas instead, so they cost a phone nothing: `tools/model/garnet.mjs` (colours of the hide; `garnet()` repaints paw and wing bones, whose maps are still in fire colours; `finish()` = black seams, polished garnet plates, bronze wear) and `tools/sculpt/horns.py` (dark roots, ivory tips). At rest the jaw is nearly shut (`scene3d.dragon.jawRest`); breath, roar and flight open it. `trim()` in `model/baby.mjs` thins the finished dragon to 50k triangles (his head alone has 37k).

**Signs of life** (`scene3d.dragon.life`). `DragonLife` (pure, tested): blinks (now and then twice), eyes that dart, a pupil that narrows for fire and widens at a touch, the breathing chest (the paws keep their grip), and the start when somebody taps its head. `DragonEyes` + `eyeShader` (after Igor's) draw iris, slit pupil, wet glint and moving lids inside the skin's own draw call. The eyes reach a target first (`eyes.ms`), the neck follows; between spins it often looks straight at the player (`atPlayer`).

**Paws.** `fingers.mjs` gives every paw a thumb and a little finger on bones of their own (no clip moves them). The front paw is sculpted in the pose in which it holds the frame; `tools/model/paws.mjs` undoes that pose (first moment of `idle` + `grip.curl`), so change the curl and run `npm run dragon3d:model` again.

**Wings.** The slender arm with its thorn scales and hooked claw and the ringed finger bones are sculpted (`tools/sculpt/wing.py`); `tools/model/wings.mjs` puts them in place of the wyvern's arms (`CLAW.size` = how much of the sculpted wrist claw is left), with the skin weights of the old skin around them, and draws the membrane up to them. `tools/model/membrane.mjs` paints the four sails of a wing (veins from the wrist to the ragged edge, folds, light coming through) and moves them to a bigger piece of the atlas. In the game `creature/sails.ts` cuts them out of the skin into a mesh of their own and blends them: moon and castle shine through the thin skin, veins and bones stay solid (`dragon.sails`: `thin` / `vein` = opacity, `tint` × `shine` = the red of the skin, `frontZ` = nearer than this the wings are drawn after the reels). Far away they are part of the black silhouette. The babies are small and fly over the dark reels: their wings are more solid (`hatch.baby.sails`).

**Models for a viewer.** `DRAGON_RAW=1 node …/prepare-model.mjs out.glb` writes an uncompressed model for a viewer.

**Skin.** `tools/relief.py` runs in Blender (Python module `bpy`, setup in its header) and bakes `art/dragon-relief.webp`: big and small scales as cells in the space around the body (no seams, no stretching) and the shadow of the folds. `tools/model/skin.mjs` turns them into colour, normal and roughness maps (atlas 2048×3072: sculpted parts and membrane lie in the rows below 2048). Bake again only when the shape or the atlas of the model changes. `creature/skinLight.ts` adds the cold outline from the moon (`dragon.rim` in the config) and the golden light from below (`dragon.under`, brighter with the fire; the red channel of the roughness map keeps it off the membranes).

**It hangs on the frame** by its front paws, like the painted dragon of the 2D game: `dragon.pitch` rears the body up behind the reels and `creature/PawGrip.ts` (two-bone IK after the clip; the arm may stretch up to `grip.stretch`; bones are put back to the clip's pose first, as the mixer skips unchanged tracks) keeps both paws at `dragon.grip.paws` (game px + px towards the player) whatever the body does, claws over the top edge. It lets go for every flight and grabs the frame again on landing (`grip.ease`). The paws stay between the two texts of the plate on the frame (`nestMeter.spinsW` / `totalW`, `heatBar.egg` + `countW` / `prizeW`): move them together. The wings stay open (`tools/model/wing-pose.mjs`, `HOLD`): one moment of the flight clip, turned at the shoulder only, so the membranes never crumple; the right one lies low and leaves the castle and the moon in sight.

| Event | Dragon |
|---|---|
| idle | looks around, glances at taps, breathes a long flame every 9–15 s, sometimes roars |
| `spinStart` / `symbolLanding` | watches the reels / the landed egg, then every hatching egg |
| `anticipationStart` | breathes on the teasing column until it lands; the column catches fire only when the flames reach it (`fire.reach` = share of a particle's life the flight takes) |
| `winTier` (BIG+) … `winCountEnd` | sits on the frame and breathes fire as long as the amount counts up |
| `featureStart` / `featureEnd` | roars, then `NestShow` flies it / goes back to its idle life |
| dragon's breath | sweeps its fire over the reels, letters turn into wilds |
| new WILD in the nest | nothing: the cell catches fire by itself, in the free spins the dragon breathes only at its brood |

## Performance
Instanced coins / fire, GPU-only particle motion, an invisible depth card stops the background shaders behind the reels (off while they are broken, `World.hole`), resolution ≤ 2× and lowered in steps when frames take longer than `scene3d.slowFrameMs` (`?force=quality` in dev keeps it).

- **Noise is a picture.** `fbm()` of `gl/noise.ts` looks into one 512 px texture painted at the start (fire, lava, clouds, burning borders); do not go back to octaves in the shader.
- **Overdraw:** the frame is drawn without its empty middle (`frame.hole`), symbols read their picture once and have no bump map, the body of the dragon is one-sided (sculpted parts must look outwards: `parts.mjs`), the fire is hidden without living particles.
- **Babies** are a light copy of the dragon (node `baby` of the glb, `tools/model/baby.mjs`, 17 k triangles instead of 48 k).
- **Memory:** the atlas of the dragon is painted at 2048 px and shipped at 1024 px (`skin.mjs`): 4 × less than before, no difference on a phone screen.
- **No shader is built during the game:** `Stage.start` compiles all layers, also what is hidden. A new effect must be in the scene at the start; `HatchShow.sample` stands in for the babies.
- **Weak devices** (`scene3d.weak`: `deviceMemory` in GB) start at a lower resolution. Nothing is drawn under the open paytable.

## Loading
The engine loading screen (`index.html` + `engine/ui/loadingScreen.ts`) shows the egg (`manifest.loadingArt`) filling with colour; `assets.ts` reports the progress, shares of the bar in `scene3d.loadWeights`.

## Math — two profiles
**The demo is honest: it plays with the real odds** (same strips, same RTP as `?mode=real`). Only `?mode=show` (`detectShowcase()`, for presentations) uses the generous **show** profile. Authored inputs live in `config.json` (real at top level, overrides in `show`); generated strips in `strips.json` (`npm run dragon3d:reels`, never edit by hand). `{{rtp}}` in the paytable shows the active profile.

**Every paytable combination must be able to land** (CLAUDE.md Hard Rule 9): letters × 3 / × 4 on the base strips, treasures × 3 / × 4 on the nest strips, in both profiles (the paytable says where each group lives). `dragon3d:reels` refuses to write strips that break it; `tests/games/dragon3d.test.ts` checks it with `missingCombosOnStrips`.

| | real (= demo) | show |
|---|---|---|
| Line wins without wilds, RTP | ≈24.0% | ≈37% |
| Dragon's breath: how often / mean / RTP | 1 in 124 / 17× / ≈13.8% | 1 in 26 / 17× / ≈65% |
| … of them great (8 letters) | 1 in ≈1100 spins | 1 in ≈500 |
| Base-game RTP | ≈38% | ≈102% |
| Wins without the nest: how often / mean / below the bet | ≈18% / ≈2.3× / **never** | ≈30% / ≈4× / never |
| Base wins of 10× / 25× / 50× and more | 1 in 160 / 860 / 3950 | — |
| Eggs per base reel | 2·2·2·1 of ~90 | 4·4·3·3 of 91 |
| Nest: average wait / longest seen in 4.5M spins | 1 in 80 / 180 spins | 1 in 25 |
| Nests opened by the full heat | ≈55% | ≈12% |
| Wilds per nest reel / free spins per nest / sticky wilds that land | 3 of 200 / ≈14.3 / ≈4.2 | 3 of 200 / ≈15 / ≈4.5 |
| Nests without a single wild | ≈0.5% | ≈0.1% |
| Nest win (× bet): least / median / mean | 15 / 28 / 48.1 | 15 / 30 / 57 |
| Nests with a MAX banner (≥175× bet) | ≈3.1% | ≈5% |
| Nest RTP | ≈59.8% | ≈231% |
| **Total RTP** (`rtp` / `show.rtp`) | **≈98.0%** | **≈333%** |
| 200 bets, 500 spins: broke / in plus / was 50% up / saw the nest | 10% / 32% / 28% / 100% | — |

- **Shape of the balance.** Between big wins a balance falls in a straight line, `1 − base RTP` per spin. So the return sits in events a player really meets: a nest every ≈80 spins (never later than ≈180) and a strong breath every ≈124, not in wins of 1000× that hardly anyone ever sees (no ×10 wilds). Check a change with balance curves of a few unselected seeds, not only with the RTP.
- **Heat of the nest** (`respin.heat`, `math/nestHeat.ts`): every egg of a base spin that does not start the nest adds 1. At `full` = 40 eggs the next spin always lands 3+ eggs. The nest cools to 0 when it opens. Each total bet has a nest of its own (eggs of a low bet never pay at a high one) and starts at `start` = 20 eggs; that head start is not part of the RTP above. A bought nest leaves the heat alone. The engine passes the bet as `SpinOptions.bet`. Playback: `ui/HeatBar` (egg + "33/40" on the left, the prize "FREE SPINS" on the right) and `NestWarmth` (eggs fly onto that egg, the info line under the reels says "7 more Eggs to the free spins" at the start, after a bet change and after eggs without a win;  state kept in localStorage: **demo only, with real money the server must own it**).
- **Where the symbols live.** Base reels: letters A K Q J (`respin.letters`), chest and gold in tall stacks (`reelStacks`, base only), eggs. Nest reels: chest, gold, crystal, goblet, wilds and rare eggs, no letters. No wild on the base strips: there it only comes from the dragon.
- **No win below the bet in the base game**: every base symbol pays at least 20 × line bet = 1× bet for three (tested). Reels 1 and 2 hold opposite letters (`reelComposition`): wins stay rare enough to be worth something.
- **Wild multipliers** (`wildMultipliers`: multiplier → weight; 1 = plain): drawn once when a wild lights up, in the breath and in the nest alike, and kept in the cell id (`wild:3`, engine `cellValue`). All multipliers in one winning line are **multiplied together** (`evaluateLines`). Wilds also pay on their own (paytable `wild`). The art is composed at runtime: `assets.ts` → `symbolTexture('wild:3')`, numbers in `scene3d.multiplier`.
- **`maxWin`** = 5000× bet per spin, nest included: the round ends as soon as it is reached (the last step pays only what is left).
- **Dragon's breath** (`breath`, `math/dragonBreath.ts`; playback `BreathShow`, numbers in `scene3d.breath`): on `chance` of the base spins that do not start the nest the dragon burns letters (count → weight in `wilds`) into wilds; cells and multipliers are drawn until the screen pays at least `minWin` = 8× bet. From `great` letters on it is a GREAT BREATH (`breath.great` title). Eggs and treasures never burn. `SpinResult.transform` = cells + new grid; `grid` stays the landed one, wins are those of the new grid. A pipeline stage after `resolveTurboMode` plays it; the letters burn until the next spin. Event `transform`. QA: `?force=breath` (`&seed=<n>` repeats one).
- **Dragon's Nest** (`respin`, `math/DragonMath.ts`): 3+ eggs anywhere (`respin.trigger`). Every triggering egg hatches `respin.hatch.min`…`max` = **1–5 free spins, each number equally likely** (`FeatureRound.triggerSpins`); their sum = `initialRespins`. The eggs do not stay. The nest starts without a wild (`initialSticky` is empty); wilds land often instead: 3 on every nest strip of 200, one about every third spin. Every egg that lands during the free spins hatches the same way, one is enough (`FeatureStep.retrigger`). Every WILD sticks to the end with its multiplier; it adds no free spins. The round ends when the spins run out, all 20 cells hold wilds or `maxWin` is reached. **It always pays at least `minWin` = 15× bet**: `playNest` deals another round for the same eggs until one does.
- The rules in the paytables name these numbers (15×, 8×, 5000×, 50×, the multipliers, the burnt letters, the heat): `tests/games/dragon3d.test.ts` compares them with the config.
- Playback (`NestPlayer`, same script as the engine `RespinPlayer`): trigger pulse → `HatchShow` → `NestShow.intro` → respins, shown to the player as **free spins** (every new WILD is set on fire and stays; every egg hatches in its cell, `HatchShow.playInNest`, and its number flies as a comet into the counter) → `NestShow.outro`.
- **Hatching** (`HatchShow`, `creature/Hatchling`, `creature/eggShell`; numbers in `scene3d.hatch`): the triggering eggs become 3D (the painted egg projected onto a real shell), shake, crack along a zigzag and burst one after the other; a baby dragon (a small copy of the big model, bigger head) climbs out and only then the egg's `+N` appears. The numbers fade when the babies flee; the sum is not shown here, it comes as "YOU WON N" after the raid. Eggs in the free spins: the babies flee to the right as well and join the chase in the sky later (`hatch.escape`, at most `sky.cubs` there). Drawn `lift` px closer to the player so the big dragon's head never covers an egg. Turbo / quick: `fast`.
- **Raid on the nest** (`NestShow`; numbers in `scene3d.show`, `shatter`, `nest`, `sky`, paths in `scene3d.flights`, one pose = `[x, y, z, scale, yaw, pitch]`, spread evenly over the flight). The base reels are the gates of the nest:
  - In: night falls, the dragon spits fire at its babies, they flee to the right out of the picture (`SkyChase.flee`, `hatch.escape`), it hides behind the reels (`flights.hide`), then breaks the gates from behind with one blow, comes straight at the player and turns away to the right, after them (`flights.burst`, `burstHit` = moment of the hit within the flight) → tiles fly, only the frame is left and the ordinary scenery shows through the hole (`StoneWall.solid(0)`, `World.hole`); on its ground lies the hoard: the 20 treasures of the first free-spin screen, small and dim far away, big in front (`reels/Hoard`, places in `reels/hoardLayout`, numbers in `nest.hoard`: one entry of `rows` per row, `y` = share of the opening, `size` 1 = as on the reels, `step` = px between treasures); behind the words it is dimmed (`behindWords`) → "CONGRATULATIONS! / YOU WON / N / FREE SPINS" in the empty frame (`feature.intro`, `feature.won`, `feature.spins` with plural forms) → after a last look (`admireMs`) the treasures are pulled from the ground onto the reels, growing to full size (`Hoard.rise`, `nest.move`) and are the first free-spin screen. At the end the dark stone of the base reels is back behind them (`StoneWall.solid`): the free spins run on the same background as the base game.
  - Meanwhile (`SkyChase`, `scene3d.sky`): far away dragon and babies race from one edge of the screen to the other in front of the moon and the castle, stay out of sight for a moment (`pauseMs`) and come back the other way; height, distance and speed differ from pass to pass. Black shapes only (`sky.silhouette`: fades in with the distance to the camera, so nobody has to switch it); once per pass the dragon breathes fire at the last baby (`fireAt` = share of the way). `y`, `climb`, `speed`, `lead`, `margin` are screen px at any depth (`skyPose`).
  - Out: the dragon comes back (`flights.comeback`, `backHit`), knocks the treasures out of the frame back to their places on the ground (`Hoard.sack`) and flies in; from `doorsAt` (share of the flight) the base reels with the triggering screen slide in behind it from both sides like the doors of a lift (`NestShow.shut`, `Reels3D.doors`, `doorsMs`) → the field dims (`dim`), "TOTAL WIN" + counting amount over it (`feature.total`) → dawn, the dragon climbs back onto the frame (`flights.climb`).
  - The words stay `featureTiming.introMs` / `outroMs`; a tap shows the final amount, the next one closes. Turbo / quick shorten everything (`fastFactor`, not below `show.minFast`).
- **BIG … MAX wins** (`DragonDirector.celebrate`, numbers in `scene3d.victory`): the dragon stays on its perch and breathes one long flame, swinging from side to side over the words, from the first tier until the amount is reached or skipped (`winCountEnd`). The dimming fades out above the reels (`clear` px), so the dragon stays bright. Quick / turbo spins have no counting: there a BIG+ win gets a short sweep of fire over the reels.
- **Feature buy** (`buyFeature.cost`, showcase: `show.buyFeature`): **50× bet** in both profiles (also written in the paytables). `DragonMath.spin({ buyFeature: true })` redraws base spins until 3+ eggs land: trigger spin (≈0.2× bet) + the same nest as a natural one (≈48.1×) → **buy RTP ≈96.5%** real, ≈115% show (`npm run dragon3d:sim` prints the "Feature buy" line).
- `build-reels.mjs` enforces: no wilds on base strips, no letters on nest strips. Strips are drawn constructively (seeded, no identical neighbours).
- Retune: edit compositions → `npm run dragon3d:reels` (`-- --strips-only` skips the slow exact base report while only the nest changes) → `npm run dragon3d:sim -- real` and `-- show` ("Exact trigger" line + exact base RTP; "Feature win dist" / "Feature banners" show how often features hit BIG…MAX) → update `rtp` / `show.rtp`, the buy price and this table. `tests/games/dragon3d.test.ts` fails if MAX banners stop being rare.
- QA: `npm run dev`, `?game=dragon&force=feature` — every spin triggers the nest (dev builds only).

## Story
The dragon hangs over the gates of its nest: the base reels. Three eggs hatch, every baby dragon brings one to five free spins; the dragon spits fire at them, they flee to the right, it dives behind the gates, bursts out through them right at the player and turns after its brood. While the black shapes race past the moon and the castle, the player robs the open nest: chests, goblets, crystals and gold lie on the ground behind the broken gates and are pulled onto the reels. Burning WILDs land and stay (sticky), every further egg keeps the night going for one to five more spins. Then the dragon comes back, knocks the treasures away, flies into its nest, and the gates slide shut behind it. `World.setNight` turns the scene to cold moonlight while the nest is open.

## Controls
Buttons are painted layers (`ui/Button3D`: base, lit base, icon; sizes in `scene3d.buttons`) and carry icons only, no captions (the buy button = a shopping cart). SPIN (hold = turbo loop), − / + (bet), **i** (paytable, bottom-left), AUTO (autoplay toggle), TURBO (quick reels toggle), **BUY** (feature buy, bottom-right: confirmation window → Dragon's Nest), fullscreen, sound on/off (top-right), home (top-left).

## Content CDN
- Paytable: `public/cdn/paytables/dragon/<lang>.html` (en, ru) — HTML template, payouts via `{{pay:ID:N}}`, art via `{{asset:symbols/ID.webp}}`.
- Translations: `public/cdn/i18n/<lang>/dragon.json` (`game.title`, `symbol.<id>`); lobby title/subtitle in `common.json` (`game.dragon.*`).
- HUD captions are live text (`gl/Label`) from i18n keys `label.*` at the `skin.ui.*Label` anchors.

## Landing animations
The egg grows a little and a glint runs across it as it lands (no turn); a new sticky wild does the same: `config.json → symbols[].landing` / `turboLanding` (`sweeps` = glints, `scale`, `flash`, `ms`; `hue` / `color` are not used in 3D).

## Anticipation
`config.json → anticipation` (engine feature, see CLAUDE.md). Fires on 2 eggs already landed, or on letters one short of a HUGE+ win, from reel 3; `extraMs` / `speedBoost` / `veil` apply, the column burns (`FlameBorder`) and the dragon breathes on it. ≈4.8% of real spins (≈26% of those reach the nest). QA: `npm run dev`, `?game=dragon&force=anticipation`.

## Tests
`tests/games/dragon3d.test.ts` (both profiles, seeded): which symbols live on which strips; every combination can land; 3+ eggs worth 1–5 spins with equal frequency, no start wilds, wilds land often, sticky wilds keep their multiplier, minimum and maximum win, totalWin = Σ step wins, a bought spin always triggers, same seed → same round; the heat (every egg counts, full = sure nest, per bet, saved); dragon's breath (letters only, at least `minWin` back, every multiplier turns up, as often as configured); **base game feel** (hit rate, mean win, no win below the bet); **distribution guard**: MAX-banner features < 5% (real) / < 13% (show), median feature < 36× / < 50× bet; the numbers in the rules match the config.
`tests/games/dragon3d-aim.test.ts`: the neck chain really points the head at its target.
