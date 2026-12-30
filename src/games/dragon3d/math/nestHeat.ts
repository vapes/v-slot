/** Shape of config.json → respin.heat: eggs that do not open the nest warm it up. */
export interface HeatConfig {
  /** This many eggs: the next spin opens the nest for sure. */
  full: number;
  /** A bet played for the first time starts with a nest this warm. */
  start: number;
}

/**
 * Heat of the nest: every egg of a base spin without a trigger adds one; a
 * full nest opens on the next spin. Opening it (not buying it) cools it down
 * to 0. Every total bet has a nest of its own, so eggs collected at a low bet
 * never open one at a high bet.
 */
export class NestHeat {
  /** Called after every change (the game saves the state). */
  onChange: (eggs: Record<string, number>) => void = () => undefined;
  private eggs: Record<string, number> = {};

  constructor(private cfg: HeatConfig) {}

  /** Saved state of an earlier visit; anything that is not a sane number is dropped. */
  restore(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    for (const [bet, n] of Object.entries(saved)) {
      if (Number.isInteger(n) && n >= 0) this.eggs[bet] = Math.min(n, this.cfg.full);
    }
  }

  at(bet: number): number { return this.eggs[bet] ?? this.cfg.start; }
  isFull(bet: number): boolean { return this.at(bet) >= this.cfg.full; }

  add(bet: number, eggs: number): void { this.set(bet, Math.min(this.at(bet) + eggs, this.cfg.full)); }
  cool(bet: number): void { this.set(bet, 0); }

  private set(bet: number, eggs: number): void {
    if (this.eggs[bet] === eggs) return;
    this.eggs[bet] = eggs;
    this.onChange({ ...this.eggs });
  }
}
