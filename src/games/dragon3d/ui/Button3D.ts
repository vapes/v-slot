import { Group, Mesh, MeshBasicMaterial, type MeshStandardMaterial, PlaneGeometry } from 'three';
import { artTexture, uiTexture, type UiSprite } from '../assets';
import { SKIN_SCALE, scene3d } from '../config';
import { paintedGold } from '../gl/materials';

export type IconName = Extract<UiSprite, 'info' | 'auto' | 'turbo' | 'cart' | 'minus' | 'plus' | 'home' | 'sound' | 'muted' | 'fullscreen' | 'windowed' | 'spin' | 'stop'>;
export type ButtonKind = 'round' | 'step' | 'hero';

const B = scene3d.buttons;
/** Over the HUD plates (10), under the texts (40). */
const ORDER = 20;
const unit = new PlaneGeometry(1, 1);

/** Painted sprite, `size` px wide. */
export function sprite(name: UiSprite, order: number, w: number, h = w): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const m = new Mesh(unit, new MeshBasicMaterial({ map: uiTexture(name), transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  m.scale.set(w, h, 1);
  m.renderOrder = order;
  return m;
}

/** The painted SPIN: winged gold ring around a dark disc (its centre is the centre of the ring). */
function paintedDisc(): Mesh<PlaneGeometry, MeshStandardMaterial> {
  const map = artTexture('spin');
  const { width: w, height: h } = map.image as HTMLImageElement;
  const m = new Mesh(new PlaneGeometry(w * SKIN_SCALE, h * SKIN_SCALE), paintedGold(map, 1));
  m.renderOrder = 1;
  return m;
}

/** Button of painted layers: base, the same base lit from inside (fades in when active or pressed), icon. Shrinks when pressed. */
export class Button3D {
  readonly group = new Group();
  enabled = true;
  private icons = new Map<IconName, Mesh<PlaneGeometry, MeshBasicMaterial>>();
  private base: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null;
  private hot: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null;
  private ring: Mesh<PlaneGeometry, MeshStandardMaterial> | null = null;
  private pressGoal = 0;
  private press = 0;
  private lit = 0;
  private litGoal = 0;
  private shade = 1;
  private spinSpeed = 0;
  private icon: IconName | null = null;

  constructor(readonly x: number, public y: number, readonly r: number, icons: IconName[], kind: ButtonKind = 'round') {
    this.group.position.set(x, -y, 0);
    if (kind === 'hero') this.group.add(this.ring = paintedDisc());
    else {
      this.group.add(this.base = sprite(kind === 'step' ? 'step' : 'base', ORDER, r * 2));
      if (kind === 'round') this.group.add(this.hot = sprite('base_on', ORDER + 1, r * 2));
    }
    for (const name of icons) {
      const mesh = sprite(name, ORDER + 2, r * 2 * B.icon[kind]);
      mesh.visible = false;
      this.icons.set(name, mesh);
      this.group.add(mesh);
    }
    if (icons.length) this.show(icons[0]);
  }

  moveTo(y: number): void { this.y = y; this.group.position.y = -y; }

  hit(px: number, py: number): boolean { return (px - this.x) ** 2 + (py - this.y) ** 2 <= (this.r * 1.08) ** 2; }

  show(icon: IconName): void {
    this.icon = icon;
    this.icons.forEach((m, n) => { m.visible = n === icon; });
  }

  set pressed(v: boolean) { this.pressGoal = v ? 1 : 0; }
  set active(v: boolean) { this.litGoal = v ? 1 : 0; }
  /** Icon rotation, turns per second (clockwise). */
  set spin(v: number) { this.spinSpeed = v; }

  update(dt: number): void {
    const ease = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, dt * k);
    this.press = ease(this.press, this.pressGoal, 0.4);
    this.lit = ease(this.lit, this.litGoal, 0.12);
    this.shade = ease(this.shade, this.enabled ? 1 : B.off, 0.2);
    this.group.scale.setScalar(1 - this.press * 0.08);
    this.ring?.material.emissive.setScalar(0.72 + this.lit * 0.35 + this.press * 0.3);
    this.base?.material.color.setScalar(this.shade);
    if (this.hot) {
      this.hot.material.opacity = Math.min(1, this.lit + this.press * 0.5);
      this.hot.visible = this.hot.material.opacity > 0.01;
    }
    const icon = this.icon && this.icons.get(this.icon);
    if (!icon) return;
    if (this.spinSpeed) icon.rotation.z -= (this.spinSpeed * dt * Math.PI * 2) / 60;
    else icon.rotation.z = ease(icon.rotation.z % (Math.PI * 2), 0, 0.2);
    icon.material.color.setScalar(this.shade);
  }
}
