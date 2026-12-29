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

/** Same direction as `yaw`, at most half a turn away from `ref`: a flight between the two takes the short way. */
export const nearYaw = (yaw: number, ref: number): number => yaw - Math.round((yaw - ref) / (Math.PI * 2)) * Math.PI * 2;

export interface Sky { eye: number[]; rise: number; wave: number; margin: number; scale: number }
/** One flight across the sky: to the right (1) or to the left (−1), `y` and `climb` in screen px, `z` = distance, `deep` = how much of it changes on the way. */
export interface Pass { dir: number; y: number; climb: number; z: number; deep: number }

/**
 * Across the sky behind the reels, `way` screen px from the edge where it came
 * in (whatever the distance). Starts and ends `margin` px outside of the picture.
 * `above` = game px shown over the box (`rise` = share of it used).
 */
export function skyPose(o: Sky, pass: Pass, way: number, above = 0): Pose {
  const [ex, ey, ez] = o.eye;
  const at = (px: number) => {
    const k = px / (ex * 2) - 0.5;
    const z = pass.z + pass.deep * k, far = 1 - z / ez;
    const sx = ex + pass.dir * (px - o.margin - ex), sy = pass.y - above * o.rise - pass.climb * k + Math.sin(k * 7) * o.wave;
    return [ex + (sx - ex) * far, ey + (sy - ey) * far, z];
  };
  const [x, y, z] = at(way);
  const [x2, y2, z2] = at(way + 2);
  const [dx, dy, dz] = [x2 - x, y2 - y, z2 - z];
  return [x, y, z, o.scale, Math.atan2(dx, dz), Math.atan2(dy, Math.hypot(dx, dz)) * 0.7];
}
