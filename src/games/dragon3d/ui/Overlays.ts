import { Group } from 'three';
import { t, type CelebrationPort, type LineInfoPort, type WinCategory } from '@/engine/headless';
import { config } from '../config';
import { FONT_TITLE, Label, Plate, type LabelStyle } from '../gl/Label';
import { ORDER } from './order';

const CX = config.reelOffsetX + config.reelAreaWidth / 2;
const CY = config.reelOffsetY! + config.reelAreaHeight / 2;

/** "LINE 3: 4× KING — 1.20" pill under the reels. */
export class LineInfo3D implements LineInfoPort {
  readonly group = new Group();
  private plate = new Plate(ORDER.line, { inner: false, rimWidth: 1.5 });
  private text = new Label({ size: 14, fill: '#FFE7A3', stroke: '#1A0A00', strokeWidth: 3, maxWidth: config.reelAreaWidth - 28 }, ORDER.line + 1);
  private shown = '';

  constructor() {
    this.group.position.set(CX, -(config.lineInfo.y ?? CY + config.reelAreaHeight / 2 + 17), 12);
    this.group.add(this.plate, this.text);
    this.group.visible = false;
  }

  show(text: string): void {
    this.group.visible = true;
    if (text === this.shown) return;
    this.shown = text;
    this.text.set(text);
    this.plate.size(this.text.width + 28, 23);
  }

  hide(): void { this.group.visible = false; }
}

const WORD: LabelStyle = {
  size: 88, font: FONT_TITLE, fill: ['#FFF8D0', '#FFD34A', '#FF8A00', '#C2410C'], stroke: '#3A0A00', strokeWidth: 10, shadow: 8, maxWidth: config.canvas.width - 30,
};
const ENTER = 24, HOLD = 50, EXIT = 15;

/** Turbo / quick BIG+ banner: two words fly in from the depth, meet over the reels and shoot past the player. */
export class Celebration3D implements CelebrationPort {
  readonly group = new Group();
  private words = new Map<WinCategory, Label>();
  private win = new Label(WORD, ORDER.words, t('celebration.win')).at(CX, CY + 51);
  private current: Label | null = null;
  private age = 0;
  private staticMs: number | null = null;

  constructor() {
    for (const c of ['big', 'huge', 'epic', 'max'] as const) {
      const l = new Label(WORD, ORDER.words, t(`celebration.${c}`)).at(CX, CY - 51);
      this.words.set(c, l);
      this.group.add(l);
    }
    this.group.add(this.win);
    this.group.visible = false;
  }

  playStatic(category: WinCategory, ms: number): void { this.begin(category, ms); }
  play(category: WinCategory): void { this.begin(category, null); }
  stop(): void { this.group.visible = false; this.current = null; }

  private begin(category: WinCategory, ms: number | null): void {
    this.words.forEach((l, c) => { l.visible = c === category; });
    this.current = this.words.get(category)!;
    this.age = 0;
    this.staticMs = ms;
    this.group.visible = true;
    this.pose(ms === null ? -1 : 0);
  }

  update(dt: number): void {
    if (!this.current) return;
    this.age += dt;
    if (this.staticMs !== null) {
      if ((this.age * 1000) / 60 > this.staticMs) this.stop();
      return;
    }
    if (this.age < ENTER) this.pose(-((1 - this.age / ENTER) ** 3));
    else if (this.age < ENTER + HOLD) this.pose(0);
    else if (this.age < ENTER + HOLD + EXIT) this.pose(((this.age - ENTER - HOLD) / EXIT) ** 3);
    else this.stop();
  }

  /** −1 = far away on the sides, 0 = in place, 1 = past the camera. */
  private pose(k: number): void {
    [this.current!, this.win].forEach((l, i) => {
      const side = i ? 1 : -1;
      l.position.x = CX + side * k * (k < 0 ? -520 : 420);
      l.position.z = k < 0 ? k * 900 : k * 1100;
      l.rotation.y = side * k * 1.1;
      l.alpha = 1 - Math.max(0, k) * 0.8;
    });
  }
}
