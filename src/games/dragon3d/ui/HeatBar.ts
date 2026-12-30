import { AdditiveBlending, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { t } from '@/engine/headless';
import { config, MATH, scene3d } from '../config';
import { symbolTexture } from '../assets';
import { Label, Plate, type LabelStyle } from '../gl/Label';
import { ORDER } from './order';

/** Same place on the frame as the free-spin plate (NestMeter): only one of them shows. */
const M = scene3d.nestMeter;
const H = scene3d.heatBar;
const PAD = 14;
const TEXT: LabelStyle = { size: 17, fill: ['#FFF3C4', '#FFC94A'], stroke: '#2A0A00', strokeWidth: 4 };
const COUNT: LabelStyle = { ...TEXT, size: 22, fill: ['#FFFFFF', '#FFD34A'], align: 'left', maxWidth: H.countW };
const FULL = MATH.respin.heat.full;
/** Longest fire, px. */
const ROOM = M.w - 8;

/**
 * Heat of the nest in the base game, readable without the rules: an egg with
 * "33/40" (what is collected) at the left end, the prize "FREE SPINS" at the
 * right end, fire growing from one to the other; the paws lie between them. A
 * full bar glows and its prize beats: the next spin starts the free spins.
 */
export class HeatBar {
  readonly group = new Group();
  private egg = new Mesh(new PlaneGeometry(H.egg[0], H.egg[1]), new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  private count = new Label(COUNT, ORDER.meter + 2).at(M.x + H.egg[0] + 4, M.y);
  private prize = new Label({ ...TEXT, maxWidth: H.prizeW }, ORDER.meter + 2);
  private fill = new Plate(ORDER.meter + 1, { inner: false, rimWidth: 0.01, fill: ['#FFB52E', '#E8480A', '#7A1202'] });
  private glow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private eggs = 0;
  private goal = -1;
  private time = 0;
  private pop = 1;

  constructor() {
    const board = new Plate(ORDER.meter, { inner: false }).size(M.w, M.h).at(M.x + M.w / 2, M.y);
    this.glow = new Mesh(new PlaneGeometry(M.w, M.h), new MeshBasicMaterial({ color: 0xff7a18, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.glow.position.set(M.x + M.w / 2, -M.y, 0);
    this.glow.renderOrder = ORDER.meter + 1;
    this.egg.material.map = symbolTexture(MATH.respin.scatter);
    this.egg.position.set(M.x + H.egg[0] / 2, -M.y, 0);
    this.egg.renderOrder = ORDER.meter + 3;
    this.prize.set(t('feature.respins'));
    this.prize.at(M.x + M.w - PAD - this.prize.width / 2, M.y);
    this.group.add(board, this.fill, this.glow, this.egg, this.count, this.prize);
    for (const p of [board, this.fill, this.count, this.prize]) p.material.depthTest = true;
    // in front of the frame relief, at the same place on the screen
    const k = 1 - M.z / scene3d.cameraDistance;
    this.group.scale.set(k, k, 1);
    this.group.position.set((config.canvas.width / 2) * (1 - k), (-config.canvas.height / 2) * (1 - k), M.z);
  }

  /** Where an egg lands: on the one it is counted with. */
  get target(): number { return M.x + H.egg[0] / 2; }

  set visible(on: boolean) { this.group.visible = on; }

  /** `now`: no filling motion (first screen, another bet). */
  set(eggs: number, now = false): void {
    const before = this.goal;
    this.goal = eggs;
    if (now) this.eggs = eggs;
    if (eggs === before) return;
    this.count.set(`${eggs}/${FULL}`);
    if (!now) this.pop = 0;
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
    if (this.pop < 1) this.pop = Math.min(1, this.pop + dt / 24);
    this.egg.scale.setScalar(1 + Math.sin(this.pop * Math.PI) * 0.5);
    const beat = this.goal >= FULL ? Math.sin(this.time * H.beat) : null;
    this.glow.material.opacity = beat === null ? 0 : H.glow * (0.6 + 0.4 * beat);
    this.prize.scale.setScalar(beat === null ? 1 : 1.04 + 0.06 * beat);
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
