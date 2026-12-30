import {
  BoxGeometry, ExtrudeGeometry, Mesh, MeshLambertMaterial, type MeshLambertMaterialParameters, Object3D, Path, PlaneGeometry,
} from 'three';
import type { LandingConfig } from '@/engine/headless';
import { config, scene3d } from '../config';
import { glowGold } from '../gl/materials';
import { rect, roundRectPath } from '../gl/shapes';
import { symbolTexture, wallTexture } from '../assets';
import { OPENING, WINDOW } from './window';

const { width: SW, height: SH } = config.symbol;
const TOP = config.reelOffsetY!;
const { tileDepth: DEPTH, drumRadius: R } = scene3d.reels;

/** Broken out of the wall (reels/StoneWall) at one cell: the front shows its piece of the picture, the sides are dark. */
function slab(reel: number, row: number): BoxGeometry {
  const g = new BoxGeometry(SW, SH, DEPTH);
  const uv = g.attributes.uv, n = g.attributes.normal;
  const x = config.reelOffsetX + reel * config.reelWidth - OPENING.x, y = TOP + row * config.cellHeight - OPENING.y;
  for (let i = 0; i < uv.count; i++) {
    if (n.getZ(i) < 0.5) uv.setXY(i, 0.002, 0.5);
    else uv.setXY(i, (x + uv.getX(i) * SW) / OPENING.w, 1 - (y + (1 - uv.getY(i)) * SH) / OPENING.h);
  }
  g.clearGroups();
  g.translate(0, 0, DEPTH / 2);
  return g;
}
const slabs = Array.from({ length: config.grid.cols }, (_, reel) => Array.from({ length: config.grid.rows }, (_r, row) => slab(reel, row)));

const ring = (() => {
  const s = rect(-SW / 2 - 4, -SH / 2 - 4, SW + 8, SH + 8, 9);
  s.holes.push(roundRectPath(new Path(), -SW / 2 + 2, -SH / 2 + 2, SW - 4, SH - 4, 6));
  const g = new ExtrudeGeometry(s, { depth: 5, bevelEnabled: true, bevelThickness: 2, bevelSize: 1.6, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, DEPTH - 3);
  return g;
})();

const face = new PlaneGeometry(SW, SH).translate(0, 0, DEPTH + 1.5);

const FRAME_MS = 1000 / 60;

/** Matte: the shine is painted, real reflections would only grey it. */
const SURFACE = { emissive: 0xffffff, toneMapped: false, clippingPlanes: WINDOW };

/** Symbol material with a diagonal glint: `shine` 0..1 runs it across the symbol, outside of that it is off. */
class TileMaterial extends MeshLambertMaterial {
  readonly shine = { value: -1 };

  constructor(params: MeshLambertMaterialParameters) {
    super(params);
    this.onBeforeCompile = (shader) => {
      shader.uniforms.uShine = this.shine;
      shader.fragmentShader = `uniform float uShine;\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `
        #ifdef USE_MAP
          totalEmissiveRadiance *= sampledDiffuseColor.rgb; // the symbol lights itself: one look into its picture is enough
          float glint = (vMapUv.x + (1.0 - vMapUv.y) * 0.5) / 1.5 - (uShine * 1.6 - 0.3);
          totalEmissiveRadiance += vec3(1.0, 0.93, 0.76) * step(0.0, uShine) * (0.5 * exp(-glint * glint * 130.0) + 0.35 * exp(-pow(glint + 0.14, 2.0) * 900.0));
        #endif`);
    };
  }
}

/** One symbol of a reel; the stone behind it is the wall, which stands still (reels/StoneWall). Only a piece that breaks out of the wall or a sticky wild has stone of its own. A winner stays in its place: it wears a gold ring and its light pulses. */
export class Tile extends Object3D {
  /** Position along the reel strip, px from the top of the window to the top of the cell. */
  stripY = 0;
  symbolId = '';
  /** Torn off its reel: Shatter moves it, place() only keeps the light. */
  loose = false;
  private stone = new MeshLambertMaterial({ ...SURFACE, map: wallTexture(), emissiveMap: wallTexture() });
  private mat = new TileMaterial({ ...SURFACE, transparent: true, depthWrite: false });
  private body = new Mesh(slabs[0][0], this.stone);
  private art = new Mesh(face, this.mat);
  private ring = new Mesh(ring, glowGold);
  private bright = 1;
  private win: { age: number; cycle: number } | null = null;
  private land: { age: number; spec: LandingConfig } | null = null;

  constructor(id: string) {
    super();
    this.ring.visible = this.body.visible = false;
    this.body.renderOrder = -1;
    this.add(this.body, this.art, this.ring);
    this.setSymbol(id);
  }

  setSymbol(id: string): void {
    if (id === this.symbolId) return;
    this.symbolId = id;
    const first = !this.mat.map;
    this.mat.map = symbolTexture(id);
    if (first) this.mat.needsUpdate = true;
    this.art.visible = true;
  }

  /** The symbol has left its cell (a hatched egg): only the wall is left, until the next setSymbol. */
  hollow(): void {
    this.symbolId = '';
    this.art.visible = false;
  }

  /** 1 = lit, less = dimmed loser / spin blur. */
  set light(v: number) { this.bright = v; }

  /** Its own piece of the wall, cut out at this cell. */
  carve(reel: number, row: number): void {
    this.body.geometry = slabs[reel][row];
    this.body.visible = true;
  }

  /** Without stone: only the symbol. */
  bare(): void { this.body.visible = false; }

  setWindow(on: boolean): void {
    const planes = on ? WINDOW : null;
    if (this.mat.clippingPlanes === planes) return;
    for (const m of [this.mat, this.stone]) {
      m.clippingPlanes = planes;
      m.needsUpdate = true;
    }
  }

  startWin(cycleMs: number): void {
    this.win = { age: 0, cycle: cycleMs };
    this.ring.visible = true;
  }

  /** Turbo: ring only, no pulse. */
  frameOnly(): void { this.ring.visible = true; }

  stopWin(): void {
    this.win = null;
    this.ring.visible = false;
  }

  startLanding(spec: LandingConfig): void { this.land = { age: 0, spec }; }
  cancelLanding(): void { this.land = null; }

  /** Light of a loose tile (place() sets that of the others), `flash` = how much more it glows. */
  look(light: number, flash: number): void {
    this.mat.shine.value = -1;
    this.mat.color.setScalar(light);
    this.mat.emissiveIntensity = scene3d.reels.selfLight * light * (1 + flash);
  }

  /** Place the tile on the drum: `offset` = bounce of the whole reel, px. */
  place(offset: number, dt: number): void {
    if (this.loose) {
      this.setWindow(false);
      return;
    }
    const u = config.reelAreaHeight / 2 - (this.stripY + offset + SH / 2);
    const a = u / R;
    const z = R * (Math.cos(a) - 1);
    let scale = 1, flash = 0, shine = -1;
    if (this.win) {
      this.win.age += dt * FRAME_MS;
      const p = this.win.age / this.win.cycle;
      flash = 0.12 + 0.12 * Math.sin(p * Math.PI * 4);
    }
    if (this.land) {
      this.land.age += dt * FRAME_MS;
      const { spec } = this.land;
      const p = Math.min(this.land.age / spec.ms, 1);
      const bell = Math.sin(p * Math.PI);
      shine = (p * spec.sweeps) % 1;
      scale += bell * (spec.scale - 1);
      flash += bell * spec.flash;
      if (p >= 1) this.land = null;
    }
    this.setWindow(!this.land);
    this.mat.shine.value = shine;
    this.position.set(this.position.x, -(TOP + config.reelAreaHeight / 2) + R * Math.sin(a), z - DEPTH);
    this.rotation.set(-a, 0, 0);
    this.scale.setScalar(1);
    this.art.scale.set(scale, scale, 1); // only the symbol grows, its cell stays
    this.mat.color.setScalar(this.bright);
    this.stone.color.setScalar(this.bright);
    this.stone.emissiveIntensity = scene3d.reels.selfLight * this.bright;
    this.mat.emissiveIntensity = scene3d.reels.selfLight * this.bright * (1 + flash);
  }
}
