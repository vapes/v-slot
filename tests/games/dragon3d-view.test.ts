import { describe, expect, it, vi } from 'vitest';

const screen = { location: { search: '' }, innerWidth: 360, innerHeight: 780 };
vi.stubGlobal('window', screen);
const { view } = await import('../../src/games/dragon3d/gl/view');

const show = (w: number, h: number) => {
  Object.assign(screen, { innerWidth: w, innerHeight: h });
  return view.fit();
};

describe('dragon3d view', () => {
  it('fills a 19.5:9 phone from edge to edge', () => {
    expect(show(360, 780)).toBeCloseTo(1170);
    expect(view.top + 900 + view.bottom).toBeCloseTo(1170);
    expect(view.top).toBeGreaterThan(0);
    expect(view.bottom).toBeGreaterThan(0);
  });

  it('never cuts the game box and never outgrows the picture', () => {
    expect(show(1000, 700)).toBe(900);
    expect([view.top, view.bottom]).toEqual([0, 0]);
    expect(show(300, 900)).toBe(1260);
  });
});
