/** Where the dragon is: game px (y down), z towards the player, model scale, yaw (0 = faces the player), pitch (< 0 = climbs). With a `roll` the pitch and roll are the dragon's own (it may fly sideways). */
export type Pose = [x: number, y: number, z: number, scale: number, yaw: number, pitch: number, roll?: number];

/** The same path on a tall screen: points above the game box go further up, out of sight. `above` = game px shown over the box. */
export const outOfSight = (path: readonly Pose[], above: number): Pose[] => path.map(([x, y, ...rest]) => [x, y < 0 ? y - above * 1.4 : y, ...rest] as Pose);

/** Smooth path through the poses (Catmull-Rom, clamped ends), `p` = 0..1. */
export function flightPose(keys: readonly Pose[], p: number): Pose {
  const n = keys.length - 1;
  const at = Math.min(Math.max(p, 0), 1) * n;
  const i = Math.min(Math.floor(at), n - 1);
  const t = at - i;
  const [a, b, c, d] = [keys[Math.max(i - 1, 0)], keys[i], keys[i + 1], keys[Math.min(i + 2, n)]];
  return [0, 1, 2, 3, 4, 5].map((k) => {
    const [q, r, s, u] = [a[k]!, b[k]!, c[k]!, d[k]!];
    return 0.5 * (2 * r + (s - q) * t + (2 * q - 5 * r + 4 * s - u) * t * t + (3 * r - q - 3 * s + u) * t ** 3);
  }) as Pose;
}

export interface Orbit { x: number; y: number; rx: number; ry: number; rz: number; scale: number; above: number; bank: number }

/**
 * Tilted circle around a text: the far side runs high behind it, the near side
 * low in front of it. `turn` 0 = farthest point, 0.25 = right, 0.5 = nearest;
 * `high` 0..1 lifts it off the screen. The dragon looks where it flies and banks into the turn.
 */
export function orbitPose(o: Orbit, turn: number, high = 0): Pose {
  const a = turn * Math.PI * 2;
  const [dx, dy, dz] = [Math.cos(a) * o.rx, Math.sin(a) * o.ry, Math.sin(a) * o.rz]; // velocity, y down
  return [
    o.x + Math.sin(a) * o.rx, o.y - Math.cos(a) * o.ry - high * o.above, -Math.cos(a) * o.rz, o.scale,
    Math.atan2(dx, dz), Math.atan2(dy, Math.hypot(dx, dz)), o.bank,
  ];
}
