import { afterEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('window', { location: { search: '' } });
const { scene3d } = await import('../../src/games/dragon3d/config');
const { DragonLife, blinkAt } = await import('../../src/games/dragon3d/creature/DragonLife');
const L = scene3d.dragon.life;

const run = (life: InstanceType<typeof DragonLife>, ms: number, step: number, perched = true, fire = false, each = () => {}) => {
  for (let t = 0; t < ms; t += step) { life.update(step, perched, fire); each(); }
};

describe('dragon3d: signs of life', () => {
  afterEach(() => vi.restoreAllMocks());

  it('a blink shuts the eye fully, holds and opens it again', () => {
    const [shut, hold, open] = L.blink.ms;
    expect(blinkAt(-1)).toBe(0);
    expect(blinkAt(shut)).toBe(1);
    expect(blinkAt(shut + hold)).toBe(1);
    expect(blinkAt(shut + hold + open)).toBe(0);
  });

  it.each([60, 30])('blinks by itself at %i fps, the eyes are open most of the time', (fps) => {
    const life = new DragonLife();
    let shut = 0, open = 0;
    run(life, 30000, 1000 / fps, true, false, () => { if (life.lid > 0.9) shut++; if (life.lid < 0.1) open++; });
    expect(shut).toBeGreaterThan(3);
    expect(open / (30 * fps)).toBeGreaterThan(0.85);
  });

  it('breathes on its perch only', () => {
    const life = new DragonLife();
    let top = 0;
    run(life, 10000, 16, true, false, () => { top = Math.max(top, life.chest); });
    expect(top).toBeGreaterThan(0.95);
    run(life, 2000, 16, false);
    expect(life.chest).toBeLessThan(0.01);
  });

  it('starts back when poked, once, however often it is tapped', () => {
    const life = new DragonLife();
    run(life, 1000, 16);
    life.poke();
    run(life, 112, 16);
    expect(life.flinch).toBeGreaterThan(0.8);
    expect(life.lid).toBeGreaterThan(0.9);
    for (let i = 0; i < 40; i++) { life.poke(); life.update(5, true, false); }
    expect(life.flinch).toBeLessThan(0.7);
    run(life, 600, 16);
    expect(life.flinch).toBeLessThan(0.01);
  });

  it('the pupil narrows before the fire', () => {
    const life = new DragonLife();
    run(life, 1000, 16, true, true);
    expect(life.pupil).toBeLessThan(0.05);
    expect(life.lid).toBeGreaterThanOrEqual(L.blink.squint);
  });
});
