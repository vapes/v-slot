import { type BufferGeometry, CapsuleGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { artTexture } from '../assets';
import { config, scene3d, SKIN_SCALE } from '../config';
import { gold, paintedGold } from '../gl/materials';

const X = config.reelOffsetX, Y = config.reelOffsetY!, W = config.reelAreaWidth - config.symbol.gap, H = config.reelAreaHeight - config.symbol.gap;
const { z: Z, y: TOP, light } = scene3d.frame;
/** The dark wall behind the reels. */
const WELL_Z = -58;

/** How fast the wall is back after `mend`, frames. */
const MEND = 24;

/** The painted dragon frame as relief (it catches the light of the fire) over its own shadow, drum separators and the dark well behind the reels. Once the gates are broken it is a frame with a hole: the scenery shows through. */
export class ReelFrame {
  readonly group = new Group();
  private back: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private bars: Mesh;
  /** How solid the wall behind the reels is, 0..1. */
  private wall = 1;
  private broken = false;

  constructor() {
    const { back, bars } = buildFrame(this.group);
    this.back = back;
    this.bars = bars;
  }

  /** The gates burst: wall and drum separators are gone. */
  smash(): void {
    this.broken = true;
    this.wall = 0;
    this.separators = false;
  }

  /** The wall is back (the reels cover the hole by now). */
  mend(): void { this.broken = false; }

  /** One can look through it. */
  get open(): boolean { return this.wall < 1; }

  /** Drum separators come back together with the reels. */
  set separators(on: boolean) { this.bars.visible = on; }

  update(dt: number): void {
    if (!this.broken) this.wall = Math.min(1, this.wall + dt / MEND);
    this.back.visible = this.wall > 0;
    this.back.material.opacity = this.wall;
    this.back.material.transparent = this.open;
  }
}

function buildFrame(g: Group): { back: Mesh<PlaneGeometry, MeshStandardMaterial>; bars: Mesh } {
  const back = new Mesh(new PlaneGeometry(W + 10, H + 10), new MeshStandardMaterial({ color: 0x0b0409, roughness: 0.9 }));
  back.position.set(X + W / 2, -(Y + H / 2), WELL_Z);
  back.renderOrder = -3;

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
