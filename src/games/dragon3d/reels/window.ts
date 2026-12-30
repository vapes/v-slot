import { Plane, Vector3 } from 'three';
import { config, scene3d } from '../config';

/** The hole of the painted frame up to the middle of its bars, game px on the screen: nothing in it can leave a gap to the frame. */
export const OPENING = scene3d.frame.opening;

const EYE = new Vector3(config.canvas.width / 2, -config.canvas.height / 2, scene3d.cameraDistance);

/** World x of what is seen at screen `x` when it stands `z` deep. */
export const xAt = (x: number, z: number): number => EYE.x + (x - EYE.x) * (1 - z / EYE.z);
/** World y of what is seen at screen `y` (px, down) when it stands `z` deep. */
export const yAt = (y: number, z: number): number => EYE.y + (-y - EYE.y) * (1 - z / EYE.z);

/** Plane through the eye and one edge of the opening: it cuts exactly at the frame, however deep things are. */
function edge(nx: number, ny: number, x: number, y: number): Plane {
  const along = ny ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const normal = new Vector3(x, -y, 0).sub(EYE).cross(along).normalize();
  if (normal.x * nx + normal.y * ny < 0) normal.negate();
  return new Plane().setFromNormalAndCoplanarPoint(normal, EYE);
}

/** What moves behind the frame is cut off by these. */
export const WINDOW = [
  edge(0, -1, OPENING.x, OPENING.y), edge(0, 1, OPENING.x, OPENING.y + OPENING.h),
  edge(1, 0, OPENING.x, OPENING.y), edge(-1, 0, OPENING.x + OPENING.w, OPENING.y),
];
