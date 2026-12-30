import { describe, expect, it, vi } from 'vitest';
import raw from '../../src/games/dragon3d/config.json';

vi.stubGlobal('window', { location: { search: '' } }); // the config of the game looks at the URL
const { restingPlace } = await import('../../src/games/dragon3d/reels/hoardLayout');
const { OPENING } = await import('../../src/games/dragon3d/reels/window');

const { cols, rows } = raw.grid;
const EX = raw.canvas.width / 2, EY = raw.canvas.height / 2, EZ = raw.scene3d.cameraDistance;

describe('Dragon 3D hoard', () => {
  it('lies inside the broken frame, behind the reels, bigger towards the player', () => {
    expect(raw.scene3d.nest.hoard.rows).toHaveLength(rows);
    for (let reel = 0; reel < cols; reel++) {
      for (let row = 0; row < rows; row++) {
        const { at, size } = restingPlace(reel, row);
        const k = EZ / (EZ - at.z);
        const [x, y] = [EX + (at.x - EX) * k, EY + (-at.y - EY) * k];
        const [w, h] = [(raw.symbol.width / 2) * size * k, (raw.symbol.height / 2) * size * k];
        expect(at.z).toBeLessThan(raw.scene3d.reels.wallZ);
        expect(x - w).toBeGreaterThan(OPENING.x - 8); // under the bars of the frame at most
        expect(x + w).toBeLessThan(OPENING.x + OPENING.w + 8);
        expect(y - h).toBeGreaterThan(OPENING.y);
        expect(y + h).toBeLessThan(OPENING.y + OPENING.h + 8);
        if (row) expect(size).toBeGreaterThan(restingPlace(reel, row - 1).size);
      }
    }
  });
});
