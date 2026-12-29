import { AmbientLight, DirectionalLight, Group } from 'three';
import {
  buildSpinPipeline, forced, formatMoney, GameInput, HtmlPaytable, installQaHooks, keepScreenAwake, SpinLoop, t, Wallet, WinCycle,
  type SpinPipeline,
} from '@/engine/headless';
import { config, MATH } from './config';
import { artTexture, dragonModel } from './assets';
import { DragonMath } from './math/DragonMath';
import { buildEnvironment } from './gl/materials';
import type { Stage } from './gl/Stage';
import { Taps } from './gl/Taps';
import { World } from './world/World';
import { Dragon } from './creature/Dragon';
import { SkyChase } from './creature/SkyChase';
import { VictoryFlight } from './creature/VictoryFlight';
import { DragonDirector } from './creature/DragonDirector';
import { FireBreath } from './creature/FireBreath';
import { ReelFrame } from './reels/ReelFrame';
import { Reels3D } from './reels/Reels3D';
import { Controls } from './ui/Controls';
import { Celebration3D, LineInfo3D } from './ui/Overlays';
import { HeatBar } from './ui/HeatBar';
import { NestMeter } from './ui/NestMeter';
import { WinBox3D } from './ui/WinBox3D';
import { BuyDialog } from './ui/BuyDialog';
import { FieldText } from './ui/FieldText';
import { NestPlayer } from './NestPlayer';
import { HatchShow } from './HatchShow';
import { BreathShow } from './BreathShow';
import { NestShow } from './NestShow';
import { NestWarmth } from './NestWarmth';

/**
 * Composition root of the three.js game: the engine's renderer-free core
 * (Wallet, spin pipeline, SpinLoop, WinCycle, GameInput, HtmlPaytable) wired to
 * the 3D scene. The counterpart of the engine's Pixi SlotGame.
 */
export class DragonGame {
  // ?force=feature (dev only) makes every spin trigger the Dragon's Nest
  private math = new DragonMath(config, MATH, undefined, forced('feature'), forced('breath'));
  private wallet = new Wallet(config);
  private taps: Taps;
  private world: World;
  private reels = new Reels3D();
  private fire = new FireBreath();
  private director: DragonDirector;
  private victory: VictoryFlight;
  private controls: Controls;
  private winBox: WinBox3D;
  private lineInfo = new LineInfo3D();
  private celebration = new Celebration3D();
  private meter = new NestMeter();
  private heatBar = new HeatBar();
  private warmth = new NestWarmth(this.math.heat, this.heatBar, this.meter);
  private frame = new ReelFrame();
  private field = new Group();
  private text: FieldText;
  private show: NestShow;
  private hatch: HatchShow;
  private sky: SkyChase;
  private breath: BreathShow;
  private buyDialog: BuyDialog;
  private paytable: HtmlPaytable;
  private winCycle: WinCycle;
  private loop: SpinLoop;
  private input: GameInput;
  private pipeline: SpinPipeline;

  constructor(private stage: Stage) {
    this.taps = new Taps(stage.canvas);
    this.world = new World(stage);
    this.director = new DragonDirector(new Dragon(dragonModel(), this.fire), this.fire);
    this.director.onTeaseHit = reel => this.reels.ignite(reel);
    this.sky = new SkyChase(this.director);
    this.victory = new VictoryFlight(this.director, this.fire, stage);
    this.winBox = new WinBox3D(this.taps);
    this.text = new FieldText(this.taps);
    this.show = new NestShow({
      reels: this.reels, frame: this.frame, world: this.world, director: this.director, fire: this.fire, text: this.text, field: this.field, sky: this.sky,
    });
    this.hatch = new HatchShow({ reels: this.reels, sky: this.sky, director: this.director, fire: this.fire });
    this.breath = new BreathShow({ reels: this.reels, director: this.director, fire: this.fire, winBox: this.winBox });
    this.buyDialog = new BuyDialog(this.taps);
    this.paytable = new HtmlPaytable(config, stage.canvas);
    this.controls = new Controls({
      changeBet: (d, wrap) => this.changeBet(d, wrap ?? false),
      openPaytable: () => void this.paytable.show(this.wallet.totalBet),
      togglePaytable: () => this.paytable.toggle(this.wallet.totalBet),
      toggleAutoplay: () => this.loop.setAutoplay(!this.loop.autoplay),
      toggleQuickSpin: () => this.loop.toggleQuickSpin(),
      buyFeature: () => void this.buyFeature(),
    }, this.taps);

    const { reels, winBox, controls } = this;
    this.winCycle = new WinCycle(config, reels, this.lineInfo);
    this.input = new GameInput(stage.canvas, config.canvas.width, controls.spinButton, {
      // SPIN during a BIG+ win show skips it instead
      onSpin: () => { if (!winBox.skip()) this.loop.onSpinPressed(); },
      onStop: () => { if (!winBox.skip()) this.loop.onStopPressed(); },
      canInteract: () => !this.paytable.isOpen && !this.buyDialog.isOpen,
    });
    this.loop = new SpinLoop(config, this.wallet, controls, winBox, reels, () => this.pipeline,
      () => this.input.buttonHeld, on => this.updateBetControls(on));
    this.pipeline = this.buildPipeline();
    this.taps.onAnyPress.push((x, y) => this.director.notice(x, y));
    this.buildScene();
  }

  private buildPipeline(): SpinPipeline {
    const { reels, winBox, controls, wallet } = this;
    const nest = new NestPlayer({ reels, meter: this.meter, show: this.show, hatch: this.hatch, director: this.director, fire: this.fire });
    const pipeline = buildSpinPipeline({
      cfg: config, slotMath: this.math, reelController: reels, winCelebration: this.celebration, winBox, hud: controls.hud,
      isButtonHeld: () => this.input.buttonHeld,
      setBalance: (b) => { wallet.balance = b; },
      isRolling: () => this.loop.rolling,
      showStopButton: () => controls.spinButton.setStopMode(true),
      hideStopButton: () => controls.spinButton.setStopMode(false),
      disableBetButtons: () => this.updateBetControls(false),
      enableControls: () => {
        controls.spinButton.enabled = true;
        this.updateBetControls(!this.loop.active);
      },
      stopWinCycle: () => this.winCycle.stop(),
      startWinCycle: result => this.winCycle.start(result, wallet.lineBet),
      playFeature: (result, ctx) => nest.play(result.feature!, result.grid, ctx.lineBet, ctx.turbo || ctx.quick),
      // drop-mode stages: this game never produces them
      playTumbles: () => Promise.resolve(),
      playFreeSpins: () => Promise.resolve(),
    });
    pipeline.insertAfter('resolveTurboMode', {
      name: 'warmNest',
      execute: (ctx) => { if (ctx.result) this.warmth.collect(ctx.result); },
    });
    return pipeline.insertAfter('warmNest', {
      name: 'dragonBreath',
      execute: async (ctx) => {
        if (ctx.result?.transform) await this.breath.play(ctx.result.transform, ctx.turbo || ctx.quick);
      },
    });
  }

  private buildScene(): void {
    const { main, hud, dim, over, renderer } = this.stage;
    const { width: W, height: H } = config.canvas;
    main.environment = hud.environment = over.environment = buildEnvironment(renderer);
    const light = (color: number, power: number, x: number, y: number, z: number) => {
      const l = new DirectionalLight(color, power);
      l.position.set(x, -y, z);
      l.target.position.set(W / 2, -H / 2, 0);
      return [l, l.target];
    };
    this.field.add(this.frame.group, this.reels.group);
    main.add(
      new AmbientLight(0x8877aa, 0.55),
      ...light(0xffe2c0, 1.9, 60, 40, 900), // key: warm, from the player's left shoulder
      ...light(0x7f9dff, 2.2, 620, -500, -350), // rim: the moon behind the dragon
      ...light(0xff5a18, 1.5, 270, 1500, 200), // bounce: lava below
      this.fire.light, this.field, this.show.shatter.splinters, this.director.body, this.heatBar.group, this.meter.group, this.hatch.group, this.sky.group, this.fire.mesh, this.world.embers,
    );
    hud.add(new AmbientLight(0xffffff, 0.5), ...light(0xfff0d8, 2.4, 100, 200, 900), this.controls.group);
    dim.add(this.winBox.shade);
    over.add(
      new AmbientLight(0xffffff, 1), ...light(0xffffff, 2.5, 100, 0, 900), this.lineInfo.group, this.winBox.group,
      this.text.group, this.buyDialog.group, this.celebration.group,
    );
  }

  start(): void {
    const { controls, winBox } = this;
    const parts = [this.reels, controls, winBox, this.text, this.frame, this.heatBar, this.meter, this.celebration];
    this.victory.warmUp();
    for (const art of ['nestBack', 'nestHeap', 'nestRim'] as const) this.stage.renderer.initTexture(artTexture(art)); // no hitch when the gates burst
    this.stage.start((dt) => {
      this.fire.update(dt);
      this.victory.update(dt, winBox.onStage || this.celebration.onStage);
      this.sky.update(dt);
      this.director.update(dt);
      this.show.update(dt);
      this.hatch.update(dt);
      this.breath.update(dt);
      this.world.update(dt, this.fire.glow);
      parts.forEach(p => p.update(dt));
    });
    keepScreenAwake(); // a running game must not let the device sleep
    installQaHooks({
      spin: () => this.loop.onSpinPressed(),
      openPaytable: () => void this.paytable.show(this.wallet.totalBet),
      closePaytable: () => this.paytable.hide(),
      buyFeature: () => void this.buyFeature(true),
      showWin: x => winBox.countUp(Math.round(x * this.wallet.totalBet), this.wallet.totalBet),
      state: () => ({ balance: this.wallet.balance, totalBet: this.wallet.totalBet, spinning: this.loop.active }),
    });
    controls.hud.updateBalanceDisplay(this.wallet.balance, this.wallet.totalBet);
    this.warmth.show(this.wallet.totalBet);
    this.reels.snapTo(this.math.initialGrid());
    winBox.setStatus(t('status.idle'));
    controls.spinButton.enabled = true;
    this.updateBetControls(true);
  }

  private changeBet(delta: -1 | 1, wrap: boolean): void {
    if (this.loop.active || !this.wallet.changeBet(delta, wrap)) return;
    this.controls.hud.updateBalanceDisplay(this.wallet.balance, this.wallet.totalBet);
    this.warmth.show(this.wallet.totalBet);
    this.updateBetControls(true);
  }

  /** Feature buy: confirm the price (`skipConfirm` for QA), then one bought spin. */
  private async buyFeature(skipConfirm = false): Promise<void> {
    const price = this.loop.buyPrice;
    if (price === null || this.loop.active || this.loop.autoplay || this.buyDialog.isOpen) return;
    if (this.wallet.balance < price) {
      this.winBox.setStatus(t('status.noBalance'));
      return;
    }
    if (skipConfirm || await this.buyDialog.ask(formatMoney(config, price))) this.loop.buyFeature();
  }

  private updateBetControls(enabled: boolean): void {
    const price = this.loop.buyPrice;
    this.controls.setBetControls({
      enabled,
      canDecrease: this.wallet.canDecrease,
      canIncrease: this.wallet.canIncrease,
      canBuy: enabled && price !== null && this.wallet.balance >= price,
    });
  }
}
