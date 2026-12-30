import { type BufferGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { artTexture } from '../assets';
import { config, scene3d, SKIN_SCALE } from '../config';
import { gold, paintedGold } from '../gl/materials';
import { OPENING, xAt, yAt } from './window';

const X = config.reelOffsetX;
const { z: Z, y: TOP, light, hole } = scene3d.frame;
/** The separators lie on the wall: symbols and the rings around winners pass over them. */
const BARS_Z = scene3d.reels.wallZ + 2;

/** The painted dragon frame as relief (it catches the light of the fire) over its own shadow, and the drum separators. The wall behind the symbols is reels/StoneWall. */
export class ReelFrame {
  readonly group = new Group();
  private bars = buildFrame(this.group);

  /** Drum separators: gone with the broken gates, back together with the reels. */
  set separators(on: boolean) { this.bars.visible = on; }
}

function buildFrame(g: Group): Mesh {
  const map = artTexture('frame');
  const img = map.image as HTMLImageElement;
  const w = img.width * SKIN_SCALE, h = img.height * SKIN_SCALE;
  const plane = hollowPlane(img.width, img.height).scale(SKIN_SCALE, SKIN_SCALE, 1);
  const cx = w / 2, cy = -(TOP * SKIN_SCALE + h / 2);
  const place = (m: Mesh, z: number, dx = 0, dy = 0) => {
    // keep the size and place it has on the z = 0 plane
    const k = 1 - z / scene3d.cameraDistance;
    m.scale.setScalar(k);
    m.position.set(config.canvas.width / 2 + (cx - config.canvas.width / 2) * k + dx, -config.canvas.height / 2 + (cy + config.canvas.height / 2) * k + dy, z);
    return m;
  };
  const art = place(new Mesh(plane, paintedGold(map, light)), Z);
  const shadow = place(new Mesh(plane, new MeshBasicMaterial({ map, color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false })), Z - 2, 2, -5);
  shadow.renderOrder = 1;
  art.renderOrder = 2;

  const bars: BufferGeometry[] = [];
  const top = yAt(OPENING.y, BARS_Z), bottom = yAt(OPENING.y + OPENING.h, BARS_Z);
  for (let i = 1; i < config.grid.cols; i++) {
    bars.push(new CylinderGeometry(1.25, 1.25, top - bottom, 8).translate(xAt(X + i * config.reelWidth - config.symbol.gap / 2, BARS_Z), (top + bottom) / 2, BARS_Z));
  }
  const separators = new Mesh(mergeGeometries(bars), gold);
  g.add(separators, shadow, art);
  return separators;
}

/** The picture without its empty middle (`frame.hole`, px of the picture: x0, y0, x1, y1): blending three quarters of nothing costs as much as gold. */
function hollowPlane(w: number, h: number): PlaneGeometry {
  const g = new PlaneGeometry(w, h, 3, 3);
  const { position: p, uv } = g.attributes;
  const xs = [0, hole[0], hole[2], w], ys = [0, hole[1], hole[3], h];
  for (let i = 0; i < p.count; i++) {
    const x = xs[i % 4], y = ys[Math.floor(i / 4)];
    p.setXY(i, x - w / 2, h / 2 - y);
    uv.setXY(i, x / w, 1 - y / h);
  }
  const index = Array.from(g.index!.array);
  index.splice(4 * 6, 6); // the middle one of nine
  g.setIndex(index);
  return g;
}
