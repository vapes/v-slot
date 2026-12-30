import { Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';
import { wallTexture } from '../assets';
import { config, scene3d } from '../config';
import { OPENING, WINDOW, xAt, yAt } from './window';

const { wallZ: Z, selfLight } = scene3d.reels;
const COLS = config.grid.cols;

/** Screen x of the left border of a column; the outer ones end under the frame. */
const border = (i: number): number => (i === 0 ? OPENING.x : i === COLS ? OPENING.x + OPENING.w : config.reelOffsetX + i * config.reelWidth - config.symbol.gap / 2);

/**
 * The dark stone behind the symbols: one picture that never moves with them
 * and reaches under the frame on all sides. One panel per reel, so that it can
 * come back reel by reel and slide with the closing doors.
 */
export class StoneWall {
  readonly panels = Array.from({ length: COLS }, (_, i) => panel(border(i), border(i + 1)));

  /** 1 = lit, less = dimmed behind winners. */
  set light(v: number) {
    for (const { material } of this.panels) {
      material.color.setScalar(v);
      material.emissiveIntensity = selfLight * v;
    }
  }

  /** How solid one panel (or all of them) is, 0..1. */
  solid(v: number, reel?: number): void {
    this.panels.forEach((p, i) => {
      if (reel !== undefined && i !== reel) return;
      p.visible = v > 0;
      p.material.opacity = v;
      p.material.transparent = v < 1;
    });
  }

  /** One can look through it somewhere. */
  get open(): boolean { return this.panels.some(p => !p.visible || p.material.transparent); }
}

function panel(from: number, to: number): Mesh<PlaneGeometry, MeshLambertMaterial> {
  const [x0, x1, y0, y1] = [xAt(from, Z), xAt(to, Z), yAt(OPENING.y, Z), yAt(OPENING.y + OPENING.h, Z)];
  const g = new PlaneGeometry(x1 - x0, y0 - y1);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, ((uv.getX(i) ? to : from) - OPENING.x) / OPENING.w);
  const map = wallTexture();
  const m = new Mesh(g, new MeshLambertMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: selfLight, toneMapped: false, clippingPlanes: WINDOW }));
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, Z);
  m.renderOrder = -3;
  return m;
}
