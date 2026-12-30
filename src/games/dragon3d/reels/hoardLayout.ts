import { Vector3 } from 'three';
import { config, scene3d } from '../config';
import { OPENING, xAt, yAt } from './window';

const H = scene3d.nest.hoard;

/** How a treasure lies: place, size (1 = as on the reels), light, and its lean back / to the side. */
export interface Resting { at: Vector3; size: number; light: number; lean: number; roll: number }

/** The same "random" numbers −1..1 every time: the heap looks natural, but was looked at. */
const scatter = (i: number, k: number): number => {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

/** Place of the treasure of a cell on the ground behind the gates: the top row lies far away, the bottom one in front. */
export function restingPlace(reel: number, row: number): Resting {
  const { y, size, step, light } = H.rows[row];
  const i = reel * config.grid.rows + row;
  const z = H.z[0] + ((H.z[1] - H.z[0]) * row) / (H.rows.length - 1) + scatter(i, 5);
  const middle = (config.grid.cols - 1) / 2;
  const sx = OPENING.x + OPENING.w / 2 + (reel - middle + H.shift * (row % 2 ? 1 : -1)) * step + scatter(i, 1) * H.jitter * size;
  const sy = OPENING.y + OPENING.h * y + scatter(i, 2) * H.jitter * 0.6 * size;
  return {
    at: new Vector3(xAt(sx, z), yAt(sy, z), z), size: size * (1 + 0.12 * scatter(i, 3)), light, lean: H.lean, roll: H.roll * scatter(i, 4),
  };
}
