import { AdditiveBlending, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { scene3d } from '../config';
import { NOISE, noiseUniform } from '../gl/noise';

/**
 * Burning rectangle outline (anticipating column, sticky wild): flames lick up from the border.
 * Depth-tested `flameLift` px closer to the player: over the tiles and the frame, under the dragon's head (`dragon.headLift`).
 */
export class FlameBorder extends Mesh<PlaneGeometry, ShaderMaterial> {
  private goal = 0;
  private alpha = 0;

  /** `reach`: how far flames spread from the border, px. */
  constructor(w: number, h: number, reach: number, order: number, heat = 1) {
    super(new PlaneGeometry(w + reach * 2, h + reach * 2), new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uTime: { value: Math.random() * 20 }, uAlpha: { value: 0 }, ...noiseUniform() },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() {
          vP = position.xy;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * vec4(mv.xyz * (1.0 + ${scene3d.reels.flameLift.toFixed(1)} / mv.z), 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform float uTime, uAlpha;
        ${NOISE}
        void main() {
          vec2 half_ = vec2(${(w / 2).toFixed(1)}, ${(h / 2).toFixed(1)});
          float n = fbm(vP * 0.045 + vec2(0.0, -uTime * 2.4));
          float n2 = fbm(vP * 0.11 + vec2(7.0, -uTime * 3.9));
          vec2 p = vP + vec2((n - 0.5) * 12.0, -(n * 0.65 + n2 * 0.35) * ${(reach * 0.9).toFixed(1)});
          vec2 q = abs(p) - half_;
          float d = abs(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0));
          float e = max(1.0 - d / ${reach.toFixed(1)}, 0.0);
          float heat = clamp(e * e * (0.45 + 1.1 * n2) + pow(max(1.0 - d / 3.5, 0.0), 2.0) * 0.8, 0.0, 1.0);
          gl_FragColor = vec4(fireRamp(heat) * smoothstep(0.02, 0.4, heat) * uAlpha * ${heat.toFixed(2)}, 1.0);
        }`,
    }));
    this.renderOrder = order;
    this.visible = false;
  }

  set on(v: boolean) { this.goal = v ? 1 : 0; }

  update(dt: number): void {
    this.alpha += Math.sign(this.goal - this.alpha) * Math.min(Math.abs(this.goal - this.alpha), dt / 12);
    this.visible = this.alpha > 0;
    this.material.uniforms.uTime.value += dt / 60;
    this.material.uniforms.uAlpha.value = this.alpha;
  }
}
