import { config } from '../config';
import { view } from './view';

export interface TapZone {
  /** Higher layers get the tap first. */
  layer: number;
  /** Game px. */
  hit(x: number, y: number): boolean;
  onTap(x: number, y: number): void;
  onPress?(down: boolean): void;
}

export const inCircle = (cx: number, cy: number, r: number) => (x: number, y: number) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

/** Pointer → game px → topmost zone (press feedback on down, action on release inside the zone). */
export class Taps {
  private zones: TapZone[] = [];
  private pressed: TapZone | null = null;
  readonly onAnyPress: ((x: number, y: number) => void)[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    canvas.addEventListener('pointerdown', (e) => {
      const [x, y] = this.toGame(e);
      this.pressed = this.find(x, y);
      this.pressed?.onPress?.(true);
      this.onAnyPress.forEach(cb => cb(x, y));
    });
    window.addEventListener('pointerup', (e) => {
      const z = this.pressed;
      this.pressed = null;
      if (!z) return;
      z.onPress?.(false);
      const [x, y] = this.toGame(e);
      if (z.hit(x, y)) z.onTap(x, y);
    });
    window.addEventListener('pointercancel', () => {
      this.pressed?.onPress?.(false);
      this.pressed = null;
    });
  }

  add(zone: TapZone): void {
    this.zones.push(zone);
    this.zones.sort((a, b) => b.layer - a.layer);
  }

  private find(x: number, y: number): TapZone | null {
    return this.zones.find(z => z.hit(x, y)) ?? null;
  }

  private toGame(e: PointerEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const k = r.width / config.canvas.width;
    return [(e.clientX - r.left) / k, (e.clientY - r.top) / k - view.top];
  }
}
