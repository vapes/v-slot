import { config, scene3d } from '../config';

const { width: W, height: H } = config.canvas;
const V = scene3d.view;

/**
 * What the screen shows above and below the 540×900 game box (game px). Tall
 * phones get more sky and more ground instead of empty bars; places in the
 * game box stay the same on every screen.
 */
export const view = {
  top: 0,
  bottom: 0,
  get height(): number { return this.top + H + this.bottom; },
  /** Takes the shape of the window; returns the height to show. */
  fit(): number {
    const wanted = (W * window.innerHeight) / Math.max(1, window.innerWidth);
    const extra = Math.min(Math.max(wanted, H), V.maxHeight) - H;
    this.top = extra * V.top;
    this.bottom = extra - this.top;
    changed.forEach(cb => cb());
    return H + extra;
  },
  onChange(cb: () => void): void {
    changed.push(cb);
    cb();
  },
};
const changed: (() => void)[] = [];
