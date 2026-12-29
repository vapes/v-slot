import { BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { formatMoney, gameEvents, planWinTicks, t, WIN_TIERS, type TickSegment, type WinBoxPort } from '@/engine/headless';
import { config, scene3d, uiAnchor } from '../config';
import { FONT_TITLE, Label, Plate } from '../gl/Label';
import type { Taps } from '../gl/Taps';
import { Coins } from './Coins';
import { ORDER } from './order';

const { width: W, height: H } = config.canvas;
const S = config.winBox;
const FRAME_MS = 1000 / 60;
/** Taps closer than this count as one (canvas tap + spin input may both report it). */
const SKIP_DEBOUNCE_MS = 300;
const POP_MS = 370;
const smooth = (x: number) => x * x * (3 - 2 * x);
const GOLD_TEXT = ['#FFF8D0', '#FFD34A', '#FF8A00', '#C2410C'];

/** Full-screen dimmer of the top layer. */
export function buildShade(order: number): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const m = new Mesh(new PlaneGeometry(W * 1.1, scene3d.view.maxHeight * 1.2), new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
  m.position.set(W / 2, -H / 2, 0);
  m.renderOrder = order;
  m.visible = false;
  return m;
}

/** The shade fades out from `y` (game px) upwards within `px`. */
function clearAbove(shade: Mesh<PlaneGeometry, MeshBasicMaterial>, y: number, px: number): void {
  const half = shade.geometry.parameters.height / 2, top = -H / 2 + half; // world y of the upper edge
  const g = new PlaneGeometry(shade.geometry.parameters.width, half * 2, 1, 3);
  const rows = [top, px - y, -y, top - half * 2];
  const { position } = g.attributes;
  const color = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    const row = Math.floor(i / 2);
    position.setY(i, rows[row] + H / 2);
    color.set([1, 1, 1, row < 2 ? 0 : 1], i * 4);
  }
  g.setAttribute('color', new BufferAttribute(color, 4));
  shade.geometry.dispose();
  shade.geometry = g;
  shade.material.vertexColors = true;
}

/**
 * Status line + win amount (same rules as the engine WinBox): small wins count
 * up in place; BIG+ wins ride onto the reels and count tier by tier
 * (BIG → HUGE → EPIC → MAX) under a rain of 3D coins.
 */
export class WinBox3D implements WinBoxPort {
  readonly group = new Group();
  private shade = buildShade(ORDER.shade);
  private coins = new Coins(ORDER.coins);
  private box = new Group();
  private title = new Group();
  private tiers = WIN_TIERS.map(tier => new Label({
    size: 74, font: FONT_TITLE, fill: GOLD_TEXT, stroke: '#3A0A00', strokeWidth: 10, shadow: 7, maxWidth: W - 50, zoom: 1.2,
  }, ORDER.title, t(`celebration.${tier}`)));
  private status: Label;
  private caption: Label;
  private amount: Label;
  private readonly home = uiAnchor('winBox');
  private readonly stage = { x: config.reelOffsetX + config.reelAreaWidth / 2, y: config.reelOffsetY! + config.reelAreaHeight * 0.62 };

  private plan: TickSegment[] = [];
  private seg = 0;
  private segT = 0;
  private from = 0;
  private value = 0;
  private target = 0;
  private tier = -1;
  private big = false;
  private hold = 0;
  private away = 0;
  private awayGoal = 0;
  private refresh = 0;
  private pop = POP_MS;
  private owed = { fountain: 0, rain: 0 };
  private lastSkip = 0;
  private done: (() => void) | null = null;

  constructor(taps: Taps) {
    const { w, h } = this.home;
    this.status = new Label({ size: 17, fill: '#FFE7A3', stroke: '#2A0A00', strokeWidth: 4, spacing: 0.5, maxWidth: w - 24 }, ORDER.box + 1);
    this.caption = new Label({ size: 13, fill: ['#FFE9A6', '#F2B84B'], shadow: 1.5, maxWidth: w - 28 }, ORDER.box + 1).at(0, -h * 0.22);
    this.amount = new Label({ size: 22, fill: ['#FFF6C8', '#FFC93C', '#FF9A1F'], shadow: 2, maxWidth: w - 28, zoom: S.bigScale }, ORDER.box + 1);
    this.box.add(new Plate(ORDER.box).size(w, h), this.status, this.caption, this.amount);
    const win = new Label({ size: 42, font: FONT_TITLE, fill: ['#FFFFFF', '#FFE08A'], stroke: '#3A0A00', strokeWidth: 7, shadow: 5 }, ORDER.title, t('celebration.win')).at(0, 62);
    this.title.add(...this.tiers, win);
    clearAbove(this.shade, config.reelOffsetY!, scene3d.victory.clear); // the dragon and its fire stay bright
    this.title.position.set(this.stage.x, -(this.stage.y - (h * S.bigScale) / 2 - 104), 0);
    this.group.add(this.shade, this.coins.mesh, this.title, this.box);
    taps.add({ layer: 50, hit: () => this.away > 0, onTap: () => { this.skip(); } });
    this.pose();
  }

  setStatus(text: string): void {
    this.finish();
    this.status.set(text);
    this.showWinLayout(false);
  }

  showWin(amount: number): void {
    this.finish();
    this.value = this.target = amount;
    this.showWinLayout(true);
    this.drawAmount();
  }

  countUp(amount: number, totalBet: number): Promise<void> {
    this.finish();
    this.plan = planWinTicks(amount, totalBet, config.celebration, S);
    this.seg = this.segT = this.from = this.value = 0;
    this.target = amount;
    this.tier = -1;
    this.big = this.plan.some(p => p.tier !== null);
    this.showWinLayout(true);
    this.drawAmount();
    return new Promise((resolve) => { this.done = resolve; });
  }

  skip(): boolean {
    if (!this.big) return false;
    const now = performance.now();
    if (now - this.lastSkip < SKIP_DEBOUNCE_MS) return true;
    this.lastSkip = now;
    if (this.seg < this.plan.length) {
      const last = this.plan[this.plan.length - 1].tier;
      this.seg = this.plan.length;
      this.value = this.target;
      this.drawAmount();
      if (last) this.enterTier(WIN_TIERS.indexOf(last));
      this.hold = S.holdMs;
      gameEvents.emit('winCountEnd', { amount: this.target });
    } else if (this.hold > 0) {
      this.hold = 0;
      this.awayGoal = 0;
    }
    return true;
  }

  finish(): void {
    if (this.seg < this.plan.length) this.value = this.target;
    this.hold = this.away = this.awayGoal = 0;
    this.tier = -1;
    this.coins.clear();
    if (this.amount.visible) this.drawAmount();
    this.close();
    this.pose();
  }

  update(dt: number): void {
    const ms = dt * FRAME_MS;
    if (this.seg < this.plan.length) this.count(ms);
    else if (this.hold > 0) {
      this.hold -= ms;
      if (this.hold <= 0) this.awayGoal = 0;
    }
    if (this.away !== this.awayGoal) {
      const step = ms / S.rideMs;
      this.away = this.awayGoal > this.away ? Math.min(this.away + step, 1) : Math.max(this.away - step, 0);
      this.pose();
      if (this.away === 0 && this.big && this.seg >= this.plan.length) this.close();
    }
    if (this.awayGoal > 0 && this.tier >= 0) this.shower(dt);
    if (this.pop < POP_MS) {
      this.pop = Math.min(this.pop + ms, POP_MS);
      const p = this.pop / POP_MS;
      const label = this.tiers[this.tier];
      label?.scale.setScalar(1 + 0.6 * (1 - p) ** 2 * Math.cos(p * Math.PI * 2.5));
    }
    this.coins.update(dt);
  }

  private count(ms: number): void {
    const seg = this.plan[this.seg];
    if (seg.tier !== null) this.enterTier(WIN_TIERS.indexOf(seg.tier));
    this.segT += ms;
    const p = Math.min(this.segT / seg.ms, 1);
    const last = this.seg === this.plan.length - 1;
    this.value = this.from + (seg.to - this.from) * (last ? 1 - (1 - p) ** 2 : p);
    this.refresh += ms;
    if (p < 1) {
      if (this.refresh >= S.refreshMs) this.drawAmount();
      return;
    }
    this.from = this.value = seg.to;
    this.segT = 0;
    if (++this.seg < this.plan.length) return;
    this.drawAmount();
    gameEvents.emit('winCountEnd', { amount: this.target });
    if (this.big) this.hold = S.holdMs;
    else this.close();
  }

  private enterTier(i: number): void {
    if (i <= this.tier) return;
    this.tier = i;
    this.awayGoal = 1;
    this.pop = 0;
    this.tiers.forEach((l, k) => { l.visible = k === i; });
    this.coins.fountain(this.stage.x, this.stage.y, S.burst[i], 1.15);
    gameEvents.emit('winTier', { category: WIN_TIERS[i] });
  }

  private shower(dt: number): void {
    const o = this.owed;
    o.fountain += (S.coinRate[this.tier] * dt) / 60;
    o.rain += (S.rainRate[this.tier] * dt) / 60;
    this.coins.fountain(this.stage.x, this.stage.y - this.home.h, Math.floor(o.fountain), 0.9 + this.tier * 0.1);
    this.coins.rain(Math.floor(o.rain));
    o.fountain %= 1;
    o.rain %= 1;
  }

  private close(): void {
    this.big = false;
    this.plan = [];
    this.seg = 0;
    const d = this.done;
    this.done = null;
    d?.();
  }

  /** `away`: 0 = in the HUD, 1 = on the reels. */
  private pose(): void {
    const k = smooth(this.away);
    const { home, stage } = this;
    this.box.position.set(home.x + (stage.x - home.x) * k, -(home.y + (stage.y - home.y) * k), 0);
    this.box.scale.setScalar(1 + (S.bigScale - 1) * k);
    this.shade.visible = this.title.visible = this.away > 0;
    this.shade.material.opacity = S.shade * k;
    for (const o of this.title.children) (o as Label).alpha = k;
    this.caption.alpha = 1 - k;
    this.amount.position.y = -home.h * 0.17 * (1 - k);
  }

  private showWinLayout(win: boolean): void {
    if (win) this.caption.set(t('label.win'));
    this.status.visible = !win;
    this.caption.visible = this.amount.visible = win;
  }

  private drawAmount(): void {
    this.refresh = 0;
    this.amount.set(formatMoney(config, Math.round(this.value)));
  }
}
