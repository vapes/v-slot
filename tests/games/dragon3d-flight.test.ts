import { describe, expect, it } from 'vitest';
import raw from '../../src/games/dragon3d/config.json';
import { flightPose, nearYaw, orbitPose, outOfSight, skyPose, type Pose } from '../../src/games/dragon3d/creature/flight';
import { Timeline } from '../../src/games/dragon3d/gl/Timeline';

describe('Dragon 3D flights', () => {
  it.each(Object.entries(raw.scene3d.flights))('%s: complete poses, starts and ends on its keys', (_name, path) => {
    for (const key of path) expect(key).toHaveLength(6);
    const keys = [...path, [1, 2, 3, 4, 5, 6]] as Pose[];
    flightPose(keys, 0).forEach((v, i) => expect(v).toBeCloseTo(keys[0][i]!));
    flightPose(keys, 1).forEach((v, i) => expect(v).toBeCloseTo(keys[keys.length - 1][i]!));
    flightPose(keys, 1 / (keys.length - 1)).forEach((v, i) => expect(v).toBeCloseTo(keys[1][i]!));
    for (let p = 0; p <= 1; p += 0.05) expect(flightPose(keys, p)[3]).toBeGreaterThan(0); // never turned inside out
  });
});

describe('Dragon 3D victory circle', () => {
  const o = raw.scene3d.victory;

  it('runs behind the words up high and in front of them down low', () => {
    const [, farY, farZ] = orbitPose(o, 0);
    const [, nearY, nearZ] = orbitPose(o, 0.5);
    expect(farZ).toBeLessThan(0);
    expect(nearZ).toBeGreaterThan(0);
    expect(farY).toBeLessThan(nearY); // y points down
  });

  it('looks where it flies', () => {
    for (let turn = 0; turn < 1; turn += 0.1) {
      const [x, , z, , yaw] = orbitPose(o, turn);
      const [x2, , z2] = orbitPose(o, turn + 0.001);
      const way = Math.hypot(x2 - x, z2 - z);
      expect(Math.sin(yaw)).toBeCloseTo((x2 - x) / way, 1);
      expect(Math.cos(yaw)).toBeCloseTo((z2 - z) / way, 1);
    }
  });

  it('is above the screen before and after the circles', () => {
    for (let turn = 0; turn < 1; turn += 0.1) expect(orbitPose(o, turn, 1)[1]).toBeLessThan(-100);
  });
});

describe('Timeline', () => {
  it('runs from 0 to exactly 1 on the game clock, then resolves', async () => {
    const time = new Timeline();
    const seen: number[] = [];
    let done = false;
    const run = time.run(100, p => seen.push(p)).then(() => { done = true; });
    time.update(3);
    await Promise.resolve();
    expect(done).toBe(false);
    time.update(60); // a long frame does not overshoot
    await run;
    expect(seen).toEqual([0, 0.5, 1]);
  });

  it('keeps actions started by a finishing one', async () => {
    const time = new Timeline();
    const chain = time.run(10).then(() => time.run(10));
    time.update(1);
    await new Promise(r => setTimeout(r));
    time.update(1);
    await chain;
  });
});

describe('tall screens', () => {
  it('only points above the game box move further up', () => {
    const path: Pose[] = [[200, 130, -160, 9, 0, 0], [270, -250, 1150, 14, 0, -1]];
    expect(outOfSight(path, 0)).toEqual(path);
    const tall = outOfSight(path, 150);
    expect(tall[0]).toEqual(path[0]);
    expect(tall[1][1]).toBeLessThan(-250 - 150);
  });
});

describe('Dragon 3D sky chase', () => {
  const o = raw.scene3d.sky;
  const [ex, ey, ez] = o.eye;
  const onScreen = ([x, y, z]: Pose) => [ex + (x - ex) * ez / (ez - z), ey + (y - ey) * ez / (ez - z)];

  it('stays on the screen above the reels, all the way round', () => {
    for (let turn = 0; turn < 1; turn += 0.05) {
      const [x, y] = onScreen(skyPose(o, turn));
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(raw.canvas.width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(raw.reelOffsetY);
    }
  });

  it('flies right on the near side and left on the far side, higher on tall screens', () => {
    expect(Math.sin(skyPose(o, 0)[4])).toBeCloseTo(1, 1);
    expect(Math.sin(skyPose(o, 0.5)[4])).toBeCloseTo(-1, 1);
    expect(skyPose(o, 0.3, 100)[1]).toBeLessThan(skyPose(o, 0.3)[1]);
  });

  it('turns the short way', () => {
    expect(nearYaw(-3, 3)).toBeCloseTo(Math.PI * 2 - 3);
    expect(nearYaw(1, 0.5)).toBe(1);
    for (const ref of [-9, -2, 0, 4, 12]) expect(Math.abs(nearYaw(1.3, ref) - ref)).toBeLessThanOrEqual(Math.PI + 1e-9);
  });
});
