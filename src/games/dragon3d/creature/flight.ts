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

/** Same direction as `yaw`, at most half a turn away from `ref`: a flight between the two takes the short way. */
export const nearYaw = (yaw: number, ref: number): number => yaw - Math.round((yaw - ref) / (Math.PI * 2)) * Math.PI * 2;

export interface Sky { x: number; y: number; rx: number; ry: number; wave: number; z: number; rz: number; rise: number; scale: number; eye: number[] }

/**
 * Wide circle in the sky behind the reels. `x`, `y`, `rx`, `ry` are px on the
 * screen, whatever the distance: `turn` 0 = the near side, flying right, 0.5 = far
 * away in front of the castle, flying left. `above` = game px shown over the box (`rise` = share of it used).
 */
export function skyPose(o: Sky, turn: number, above = 0): Pose {
  const [ex, ey, ez] = o.eye;
  const at = (t: number) => {
    const a = t * Math.PI * 2;
    const z = o.z + Math.cos(a) * o.rz;
    const k = 1 - z / ez;
    const sx = o.x + Math.sin(a) * o.rx, sy = o.y - above * o.rise + Math.cos(a) * o.ry + Math.sin(a * 2) * o.wave;
    return [ex + (sx - ex) * k, ey + (sy - ey) * k, z];
  };
  const [x, y, z] = at(turn);
  const [x2, y2, z2] = at(turn + 0.002);
  const [dx, dy, dz] = [x2 - x, y2 - y, z2 - z];
  return [x, y, z, o.scale, Math.atan2(dx, dz), Math.atan2(dy, Math.hypot(dx, dz)) * 0.7];
}
