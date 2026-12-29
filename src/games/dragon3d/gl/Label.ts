import { CanvasTexture, LinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { config } from '../config';
import { view } from './view';

export const FONT = '"Roboto Condensed", "Arial Narrow", Arial, Helvetica, sans-serif';
export const FONT_TITLE = '"Arial Black", Arial, sans-serif';

export interface LabelStyle {
  size: number;
  font?: string;
  /** One colour, or a vertical gradient. */
  fill: string | string[];
  stroke?: string;
  strokeWidth?: number;
  shadow?: number;
  spacing?: number;
  /** Text shrinks to fit this width (game px). */
  maxWidth?: number;
  align?: 'left' | 'center' | 'right';
  /** Biggest scale the label is shown at (raster sharpness). */
  zoom?: number;
}

/** Plane with a canvas texture, always drawn after the solid meshes of its layer. */
export class CanvasPlane extends Mesh<PlaneGeometry, MeshBasicMaterial> {
  protected readonly canvas = document.createElement('canvas');
  protected readonly ctx = this.canvas.getContext('2d')!;
  protected readonly res: number;

  constructor(order: number, zoom = 1) {
    super(new PlaneGeometry(1, 1), new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.renderOrder = order;
    const css = Math.min(window.innerWidth / config.canvas.width, window.innerHeight / view.height);
    this.res = Math.min(Math.max(css, 1) * Math.min(window.devicePixelRatio || 1, 2), 3) * zoom;
  }

  /** Canvas of at least w × h game px, cleared; it only grows, so ticking numbers never reallocate the texture. */
  protected begin(w: number, h: number): CanvasRenderingContext2D {
    const { canvas, ctx, res, material } = this;
    const pw = Math.ceil((w * res) / 32) * 32, ph = Math.ceil((h * res) / 8) * 8;
    if (!material.map || pw > canvas.width || ph > canvas.height) {
      canvas.width = Math.max(pw, canvas.width);
      canvas.height = Math.max(ph, canvas.height);
      if (material.map) material.map.dispose();
      else {
        const map = new CanvasTexture(canvas);
        map.colorSpace = SRGBColorSpace;
        map.minFilter = LinearFilter;
        map.generateMipmaps = false;
        material.map = map;
        material.needsUpdate = true;
      }
      this.geometry.dispose();
      this.geometry = new PlaneGeometry(canvas.width / res, canvas.height / res);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(res, 0, 0, res, canvas.width / 2, canvas.height / 2);
    return ctx;
  }

  protected end(): void { this.material.map!.needsUpdate = true; }

  dispose(): void {
    this.removeFromParent();
    this.geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
  }

  get alpha(): number { return this.material.opacity; }
  set alpha(v: number) { this.material.opacity = v; }
}

/** One line of text (rasterised only when the string changes). */
export class Label extends CanvasPlane {
  /** Drawn width in game px. */
  width = 0;
  private shown: string | null = null;
  private anchorX = 0;

  constructor(private style: LabelStyle, order: number, text = '') {
    super(order, style.zoom ?? 1);
    if (text) this.set(text);
    else this.visible = false;
  }

  at(x: number, y: number, z = 0): this {
    this.anchorX = x;
    this.position.set(x, -y, z);
    this.shift();
    return this;
  }

  set(text: string): void {
    if (text === this.shown) return;
    this.shown = text;
    this.visible = text.length > 0;
    if (!text) return;
    const s = this.style;
    const sw = s.strokeWidth ?? 0;
    const measure = this.ctx;
    const font = (size: number) => `bold ${size}px ${s.font ?? FONT}`;
    measure.setTransform(1, 0, 0, 1, 0, 0);
    const spaced = measure as CanvasRenderingContext2D & { letterSpacing?: string };
    spaced.letterSpacing = `${s.spacing ?? 0}px`;
    measure.font = font(s.size);
    let w = measure.measureText(text).width + sw;
    const k = s.maxWidth && w > s.maxWidth ? s.maxWidth / w : 1;
    w *= k;
    const pad = sw + (s.shadow ?? 0) * 2 + 4;
    const size = s.size * k;
    const c = this.begin(w + pad * 2, s.size * 1.35 + pad * 2);
    spaced.letterSpacing = `${(s.spacing ?? 0) * k}px`;
    c.font = font(size);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    if (s.shadow) {
      c.shadowColor = 'rgba(0,0,0,.85)';
      c.shadowBlur = s.shadow * this.res;
      c.shadowOffsetY = s.shadow * this.res * 0.6;
    }
    if (Array.isArray(s.fill)) {
      const g = c.createLinearGradient(0, -size * 0.42, 0, size * 0.42);
      s.fill.forEach((col, i, all) => g.addColorStop(i / (all.length - 1), col));
      c.fillStyle = g;
    } else c.fillStyle = s.fill;
    const dy = size * 0.05;
    if (sw) {
      c.strokeStyle = s.stroke ?? '#000';
      c.lineWidth = sw * k;
      c.strokeText(text, 0, dy);
      c.shadowColor = 'transparent';
    }
    c.fillText(text, 0, dy);
    c.shadowColor = 'transparent';
    this.end();
    this.width = w;
    this.shift();
  }

  private shift(): void {
    const a = this.style.align;
    this.position.x = this.anchorX + (a === 'left' ? this.width / 2 : a === 'right' ? -this.width / 2 : 0);
  }
}

export interface PlateStyle { radius?: number; fill?: string[]; rim?: string[]; rimWidth?: number; inner?: boolean }

/** Rounded panel: dark lacquer, gold rim, soft top light. */
export class Plate extends CanvasPlane {
  constructor(order: number, private style: PlateStyle = {}) { super(order, 1); }

  size(w: number, h: number): this {
    const s = this.style;
    const r = s.radius ?? h / 2;
    const rim = s.rimWidth ?? 2;
    const c = this.begin(w + 12, h + 12);
    const box = (inset: number) => {
      c.beginPath();
      c.roundRect(-w / 2 + inset, -h / 2 + inset, w - inset * 2, h - inset * 2, Math.max(r - inset, 0));
    };
    const grad = (cols: string[]) => {
      const g = c.createLinearGradient(0, -h / 2, 0, h / 2);
      cols.forEach((col, i) => g.addColorStop(i / Math.max(cols.length - 1, 1), col));
      return g;
    };
    c.shadowColor = 'rgba(0,0,0,.7)';
    c.shadowBlur = 5 * this.res;
    box(0);
    c.fillStyle = grad(s.fill ?? ['rgba(58,26,40,.96)', 'rgba(20,8,16,.96)', 'rgba(9,3,8,.96)']);
    c.fill();
    c.shadowColor = 'transparent';
    box(rim / 2);
    c.lineWidth = rim;
    c.strokeStyle = grad(s.rim ?? ['#FFF0B8', '#D9982F', '#6B3A0C', '#E8B04A']);
    c.stroke();
    if (s.inner !== false) {
      box(rim + 2.5);
      c.lineWidth = 1;
      c.strokeStyle = 'rgba(255,214,120,.28)';
      c.stroke();
    }
    this.end();
    return this;
  }

  at(x: number, y: number, z = 0): this {
    this.position.set(x, -y, z);
    return this;
  }
}
