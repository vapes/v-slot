import { Vector2 } from 'three';
import { scene3d } from '../config';
import { clamp01, easeInOut } from '../gl/Timeline';

const L = scene3d.dragon.life;
const smooth = (x: number): number => easeInOut(clamp01(x));
const between = ([a, b]: number[]): number => a + Math.random() * (b - a);

/** Share of the way to the goal in `ms`, the same at any frame rate. */
export const follow = (ms: number, tau: number): number => -Math.expm1(-ms / tau);

/** Lid (0 = open, 1 = shut) `ms` after the start of a blink: a quick stroke, a moment shut, a slow release. */
export function blinkAt(ms: number): number {
  const [shut, hold, open] = L.blink.ms;
  return smooth(ms / shut) * (1 - smooth((ms - shut - hold) / open));
}

/**
 * Small signs of life of the perched dragon: it blinks (sometimes twice), its eyes dart, the pupil answers
 * fire and touch, the chest breathes, and it starts back when somebody taps its nose. Only looks: no game randomness.
 */
export class DragonLife {
  private blink = -L.blink.firstMs;
  private twice = false;
  private breath = 0;
  private period = between(L.breath.ms);
  private dartIn = 0;
  private startle = Infinity;
  private calm = 0;
  lid = 0;
  /** Width of the pupil, 0..1. */
  pupil = L.pupil.rest;
  /** Eyes jump about the point they look at. */
  readonly dart = new Vector2();
  /** Chest: 0 = out, 1 = full. */
  chest = 0;
  flinch = 0;

  /** Tapped on the head. */
  poke(): void {
    if (this.startle < L.flinch.ms) return;
    this.startle = this.blink = 0;
    this.twice = false;
  }

  update(ms: number, perched: boolean, fire: boolean): void {
    const [shut, hold, open] = L.blink.ms;
    this.blink += ms;
    if (this.blink > shut + hold + open) {
      this.twice = !this.twice && Math.random() < L.blink.twice;
      this.blink = this.twice ? -open : -between(L.blink.everyMs);
    }
    this.lid = Math.max(blinkAt(this.blink), fire ? L.blink.squint : 0);

    this.startle += ms;
    const jolt = this.startle / L.flinch.ms;
    this.calm += ((perched && !fire ? 1 : 0) - this.calm) * follow(ms, L.breath.settleMs);
    this.flinch = this.calm * smooth(jolt * 4) * (1 - smooth((jolt - 0.25) / 0.75));
    const pupil = fire ? L.pupil.fire : jolt < 3 ? L.pupil.touch : L.pupil.rest;
    this.pupil += (pupil - this.pupil) * follow(ms, L.pupil.ms);

    this.dartIn -= ms;
    if (this.dartIn <= 0) {
      this.dartIn = between(L.dart.everyMs);
      this.dart.set(Math.random() * 2 - 1, Math.random() - 0.5).multiplyScalar(L.dart.size);
    }

    // breathing in is quicker than out, with a short rest before the next breath
    this.breath += ms / this.period;
    if (this.breath >= 1) {
      this.breath -= 1;
      this.period = between(L.breath.ms);
    }
    const { inhale } = L.breath;
    this.chest = this.calm * smooth(this.breath / inhale) * (1 - smooth(((this.breath - inhale) / (1 - inhale)) * 1.18));
  }
}
