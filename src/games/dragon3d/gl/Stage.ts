import { ACESFilmicToneMapping, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { fitCanvas, forced } from '@/engine/headless';
import { config, scene3d } from '../config';
import { view } from './view';

const { width: W, height: H } = config.canvas;
const FRAME_MS = 1000 / 60;
/** Longest step one update may simulate (tab switches, slow devices), in 60 fps frames. */
const MAX_DT = 6;

/**
 * three.js renderer of the game. Every layer is drawn over the previous one
 * with a fresh depth buffer:
 *   world (own camera) → main (reels, frame, dragon, fire) → hud → over (windows, win show)
 * The shared camera is calibrated so that the plane z = 0 is exactly the
 * 540×900 game pixels, y pointing down as `-y`: a mesh at (x, -y, 0) sits at
 * game px (x, y); z > 0 comes towards the player. Taller screens see more above
 * and below that box (`view`), nothing in it moves.
 */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly camera: PerspectiveCamera;
  readonly worldCamera: PerspectiveCamera;
  readonly world = new Scene();
  readonly main = new Scene();
  readonly hud = new Scene();
  readonly over = new Scene();
  private quality: number;
  private slow = 0;
  private last = 0;

  constructor() {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.autoClear = false;
    this.renderer.localClippingEnabled = true;
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV; // asking for errors waits for the compiler
    const d = scene3d.cameraDistance;
    this.camera = new PerspectiveCamera((2 * Math.atan(H / 2 / d) * 180) / Math.PI, W / H, 100, d * 5);
    this.camera.position.set(W / 2, -H / 2, d);
    this.worldCamera = new PerspectiveCamera(scene3d.worldFov, W / H, 1, 900);
    const { deviceMemory = 8 } = navigator as Navigator & { deviceMemory?: number }; // GB, Chrome only
    this.quality = Math.min(window.devicePixelRatio || 1, deviceMemory <= scene3d.weak.memory ? scene3d.weak.resolution : scene3d.maxResolution);
    document.body.appendChild(this.canvas);
    fitCanvas({ canvas: this.canvas }, W, () => view.fit());
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  get canvas(): HTMLCanvasElement { return this.renderer.domElement; }

  /** `covered`: the game goes on, but nobody sees it (paytable), so nothing is drawn. */
  start(update: (dt: number) => void, covered: () => boolean): void {
    // shaders of things that are still hidden (splinters, babies, coins): no hitch in the middle of a show
    for (const layer of [this.main, this.hud, this.over]) this.renderer.compile(layer, this.camera);
    this.renderer.setAnimationLoop((now: number) => {
      const ms = now - this.last;
      if (ms < FRAME_MS * 0.9) return; // 120 Hz screens: 60 fps is enough
      this.last = now;
      update(Math.min(ms / FRAME_MS, MAX_DT));
      if (covered()) return;
      this.adapt(ms); // before the drawing: a new size empties the canvas, the player would see a blank frame
      this.render();
    });
  }

  private render(): void {
    const r = this.renderer;
    r.clear();
    r.render(this.world, this.worldCamera);
    for (const layer of [this.main, this.hud, this.over]) {
      if (layer === this.over && !layer.children.some(c => c.visible)) continue;
      r.clearDepth();
      r.render(layer, this.camera);
    }
  }

  /** Slow phone: lower the resolution step by step instead of dropping frames. */
  private adapt(ms: number): void {
    if (forced('quality') || document.hidden) return;
    this.slow = ms > scene3d.slowFrameMs ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow < 45 || this.quality <= 1) return;
    this.slow = 0;
    this.quality = Math.max(1, this.quality - 0.5);
    this.resize();
  }

  private resize(): void {
    const css = Math.min(window.innerWidth / W, window.innerHeight / view.height);
    const k = Math.min(css * this.quality, scene3d.maxResolution);
    this.renderer.setSize(Math.round(W * k), Math.round(view.height * k), false);
    for (const cam of [this.camera, this.worldCamera]) cam.setViewOffset(W, H, 0, -view.top, W, view.height);
  }
}
