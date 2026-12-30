import { AdditiveBlending, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { t } from '@/engine/headless';
import { config, MATH, scene3d } from '../config';
import { Label, Plate, type LabelStyle } from '../gl/Label';
import { ORDER } from './order';

/** Same place on the frame as the free-spin plate (NestMeter): only one of them shows. */
const M = scene3d.nestMeter;
const H = scene3d.heatBar;
const PAD = 14;
const TEXT: LabelStyle = { size: 16, fill: ['#FFF3C4', '#FFC94A'], stroke: '#2A0A00', strokeWidth: 3, align: 'left', maxWidth: H.labelW };
const FULL = MATH.respin.heat.full;
/** Longest fire, px. */
const ROOM = M.w - 8;

/**
 * Heat of the nest in the base game: "NEST 37/40" over a bar that fills with
 * fire. A full nest glows: the next spin opens it.
 */
export class HeatBar {
  readonly group = new Group();
  private label = new Label(TEXT, ORDER.meter + 2).at(M.x + PAD, M.y);
  private fill = new Plate(ORDER.meter + 1, { inner: false, rimWidth: 0.01, fill: ['#FFB52E', '#E8480A', '#7A1202'] });
  private glow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private eggs = 0;
  private goal = -1;
  private time = 0;

  constructor() {
    const board = new Plate(ORDER.meter, { inner: false }).size(M.w, M.h).at(M.x + M.w / 2, M.y);
    this.glow = new Mesh(new PlaneGeometry(M.w, M.h), new MeshBasicMaterial({ color: 0xff7a18, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.glow.position.set(M.x + M.w / 2, -M.y, 0);
    this.glow.renderOrder = ORDER.meter + 1;
    this.group.add(board, this.fill, this.glow, this.label);
    for (const p of [board, this.fill, this.label]) p.material.depthTest = true;
    // in front of the frame relief, at the same place on the screen
    const k = 1 - M.z / scene3d.cameraDistance;
    this.group.scale.set(k, k, 1);
    this.group.position.set((config.canvas.width / 2) * (1 - k), (-config.canvas.height / 2) * (1 - k), M.z);
  }

  /** Where an egg lands: the tip of the fire. */
  tip(eggs: number): number { return M.x + 4 + (ROOM * eggs) / FULL; }

  set visible(on: boolean) { this.group.visible = on; }

  /** `now`: no filling motion (first screen, another bet). */
  set(eggs: number, now = false): void {
    const before = this.goal;
    this.goal = eggs;
    if (now) this.eggs = eggs;
    if (eggs === before) return;
    this.label.set(eggs >= FULL ? t('nest.full') : t('nest.heat', { n: eggs, full: FULL }));
    this.draw();
  }

  update(dt: number): void {
    if (!this.group.visible) return;
    this.time += dt / 60;
    if (this.eggs !== this.goal) {
      const step = (FULL * dt) / H.fillFrames;
      this.eggs = this.eggs < this.goal ? Math.min(this.eggs + step, this.goal) : Math.max(this.eggs - step, this.goal);
      this.draw();
    }
    this.glow.material.opacity = this.goal >= FULL ? H.glow * (0.6 + 0.4 * Math.sin(this.time * H.beat)) : 0;
  }

  /** The fire is as long as the nest is warm; it never gets shorter than its round ends. */
  private draw(): void {
    const h = M.h - 8;
    this.fill.visible = this.eggs > 0;
    if (!this.fill.visible) return;
    const w = h + (ROOM - h) * Math.min(this.eggs / FULL, 1);
    this.fill.size(w, h).at(M.x + 4 + w / 2, M.y);
  }
}
