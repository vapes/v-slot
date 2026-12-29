import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial } from 'three';
import { artTexture } from '../assets';
import { config, scene3d } from '../config';
import { NOISE } from '../gl/noise';

const N = scene3d.nest;
const { width: CW, height: CH } = config.canvas;
const X = config.reelOffsetX + config.reelAreaWidth / 2 - 1, Y = config.reelOffsetY! + config.reelAreaHeight / 2 - 1;
const W = config.reelAreaWidth + 8, H = config.reelAreaHeight + 8;
const LAYERS = [['nestBack', 'back'], ['nestHeap', 'heap'], ['nestRim', 'rim']] as const;
/** Just in front of the dark wall behind the reels. */
const EDGE_Z = -54;

/** The dragon's nest behind the gates (the reels): lair, hoard and near rim at real distances, seen through the burning edge of the hole. */
export class Nest {
  readonly group = new Group();
  private layers: { mesh: Mesh; mat: MeshBasicMaterial; x: number; sway: number }[] = [];
  private edge = { uTime: { value: 0 }, uOpen: { value: 0 } };
  private light = 0;
  private goal = N.light.open;
  private flash = 0;

  constructor() {
    LAYERS.forEach(([art, name], i) => {
      const mat = new MeshBasicMaterial({ map: artTexture(art), transparent: i > 0, depthWrite: i === 0, toneMapped: false });
      const mesh = at(new Mesh(new PlaneGeometry(W + 16, H + 16), mat), -N.depth[name]);
      mesh.renderOrder = i - 6;
      this.layers.push({ mesh, mat, x: mesh.position.x, sway: N.sway[name] });
      this.group.add(mesh);
    });
    const edge = at(new Mesh(new PlaneGeometry(W, H), new ShaderMaterial({
      uniforms: this.edge, transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime, uOpen;
        ${NOISE}
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float jag = max(abs(p.x), abs(p.y)) + (fbm(p * 6.0 + 3.0) - 0.5) * 0.3;
          float fire = fbm(p * 5.0 + vec2(0.0, -uTime * 0.8));
          float rim = smoothstep(0.86, 0.95, jag) * smoothstep(1.03, 0.94, jag);
          vec3 col = mix(vec3(0.03, 0.012, 0.022), fireRamp(clamp(fire * 1.3, 0.0, 1.0)), rim);
          gl_FragColor = vec4(col, max(smoothstep(0.93, 0.97, jag), rim * (0.3 + fire)) * uOpen);
        }`,
    })), EDGE_Z);
    edge.renderOrder = -2;
    this.group.add(edge);
    this.group.visible = false;
  }

  /** How bright the hoard shines: wide open / behind the words / behind the free-spin reels. */
  set mood(m: keyof typeof N.light) { this.goal = N.light[m]; }

  /** The gates have just burst. */
  blaze(): void { this.flash = 1.4; this.light = this.goal = N.light.open; }

  /** `open` 1 → 0: the gates close, the gold goes dark. */
  update(dt: number, open: number): void {
    this.group.visible = open > 0;
    if (!open) return;
    this.edge.uTime.value += dt / 60;
    this.edge.uOpen.value = open;
    this.flash *= 0.94 ** dt;
    this.light += (this.goal - this.light) * Math.min(1, dt * 0.06);
    const t = this.edge.uTime.value;
    const glow = (this.light * (1 + 0.05 * Math.sin(t * 5.1) * Math.sin(t * 2.3)) + this.flash) * open;
    for (const { mesh, mat, x, sway } of this.layers) {
      mat.color.setRGB(glow, glow * 0.98, glow * 0.94);
      mesh.position.x = x + Math.sin(t * 0.45) * sway;
    }
  }
}

/** Moves a card into the depth without changing the place and size it has on the screen: the window of the reels. */
function at(m: Mesh, z: number): Mesh {
  const k = 1 - z / scene3d.cameraDistance;
  m.position.set(CW / 2 + (X - CW / 2) * k, -CH / 2 - (Y - CH / 2) * k, z);
  m.scale.setScalar(k);
  return m;
}
