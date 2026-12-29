import { type BufferGeometry, CapsuleGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { artTexture } from '../assets';
import { config, scene3d, SKIN_SCALE } from '../config';
import { gold, paintedGold } from '../gl/materials';
import { Nest } from './Nest';

const X = config.reelOffsetX, Y = config.reelOffsetY!, W = config.reelAreaWidth - config.symbol.gap, H = config.reelAreaHeight - config.symbol.gap;
const { z: Z, y: TOP, light } = scene3d.frame;
/** The dark wall behind the reels. */
const WELL_Z = -58;

/** The painted dragon frame as relief (it catches the light of the fire) over its own shadow, drum separators and the dark well behind the reels, or the nest once the gates are broken. */
export class ReelFrame {
  readonly group = new Group();
  readonly nest = new Nest();
  private wall: Mesh[];
  private hole = 0;
  private holeGoal = 0;

  constructor() {
    const { back, bars } = buildFrame(this.group);
    this.wall = [back, bars];
    this.group.add(this.nest.group);
  }

  /** The gates burst: wall and drum separators are gone, the nest lies open. */
  smash(): void {
    if (!this.hole) this.nest.blaze();
    this.hole = this.holeGoal = 1;
  }

  /** The nest goes dark; then the wall is back. */
  mend(): void { this.holeGoal = 0; }

  /** Drum separators come back together with the reels. */
  set separators(on: boolean) { this.wall[1].visible = on; }

  update(dt: number): void {
    this.hole = this.holeGoal ? 1 : Math.max(0, this.hole - dt / 40);
    this.wall[0].visible = !this.hole;
    this.nest.update(dt, this.hole);
  }
}

function buildFrame(g: Group): { back: Mesh; bars: Mesh } {
  const back = new Mesh(new PlaneGeometry(W + 10, H + 10), new MeshStandardMaterial({ color: 0x0b0409, roughness: 0.9 }));
  back.position.set(X + W / 2, -(Y + H / 2), WELL_Z);

  const map = artTexture('frame');
  const img = map.image as HTMLImageElement;
  const w = img.width * SKIN_SCALE, h = img.height * SKIN_SCALE;
  const plane = new PlaneGeometry(w, h);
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
  for (let i = 1; i < config.grid.cols; i++) {
    bars.push(new CapsuleGeometry(1.2, H - 8, 4, 8).translate(X + i * config.reelWidth - config.symbol.gap / 2, -(Y + H / 2), 1));
  }
  const separators = new Mesh(mergeGeometries(bars), gold);
  g.add(back, separators, shadow, art);
  return { back, bars: separators };
}
