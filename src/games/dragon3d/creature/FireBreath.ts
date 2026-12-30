import {
  AddEquation, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor,
  OneMinusSrcAlphaFactor, PlaneGeometry, PointLight, ShaderMaterial, Vector3,
} from 'three';
import { scene3d } from '../config';
import { NOISE, noiseUniform } from '../gl/noise';

/** How a jet looks: density, thickness and flight time. */
export interface JetShape { rate: number; size: number; life: number; spread: number }

/**
 * Fire particles, simulated on the GPU: the CPU only writes a particle once,
 * when it is born (ring buffer of instanced quads). Premultiplied blending:
 * young particles add light, old ones turn into dark smoke, in one draw call.
 */
export class FireBreath {
  readonly mesh: Mesh;
  /** Travels with the jet and lights the frame, the symbols and the dragon. */
  readonly light = new PointLight(0xff7a20, 0, 900, 1.1);
  /** 0..1, for the flicker of everything around. */
  glow = 0;
  private readonly count = scene3d.fire.particles;
  private readonly attrs: InstancedBufferAttribute[];
  private next = 0;
  private carry = 0;
  private time = 0;
  /** When the last particle burns out: without any, nothing is drawn. */
  private until = 0;
  private power = 0;
  private uniforms = { uTime: { value: 0 }, ...noiseUniform() };
  private lightAt = new Vector3();

  constructor() {
    const quad = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    this.attrs = [3, 3, 4].map(n => new InstancedBufferAttribute(new Float32Array(this.count * n), n).setUsage(DynamicDrawUsage) as InstancedBufferAttribute);
    ['aOrigin', 'aTravel', 'aLife'].forEach((name, i) => g.setAttribute(name, this.attrs[i]));
    for (let i = 0; i < this.count; i++) this.attrs[2].setXYZW(i, -99, 1, 1, 0); // long dead
    g.instanceCount = this.count;
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec3 aOrigin, aTravel; attribute vec4 aLife; // birth, life, size, seed
        uniform float uTime; varying vec2 vUv; varying float vT, vSeed;
        void main() {
          float t = (uTime - aLife.x) / aLife.y;
          vT = t; vSeed = aLife.w;
          if (t < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float go = 1.0 - pow(1.0 - t, 1.9);
          vec3 p = aOrigin + aTravel * go;
          float curl = aLife.w * 6.28 + t * 5.0;
          p += vec3(cos(curl), sin(curl * 1.3), sin(curl)) * aLife.z * 0.16 * go;
          p.y += aLife.z * 0.55 * t * t;
          float s = aLife.z * (0.16 + 1.05 * pow(t, 0.75));
          float a = aLife.w * 40.0 + t * (aLife.w - 0.5) * 3.0;
          vUv = position.xy * 2.0;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * s;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; varying vec2 vUv; varying float vT, vSeed;
        ${NOISE}
        void main() {
          float r = length(vUv);
          if (r > 1.0) discard;
          float n = fbm(vUv * (1.3 + vT) + vec2(vSeed * 37.0, vSeed * 11.0 - vT * 1.6));
          float body = smoothstep(0.05, 0.62, 1.0 - r - (1.0 - n) * (0.35 + 0.45 * vT));
          float cool = 1.0 - vT;
          float heat = clamp(body * (0.35 + 0.95 * cool) * (0.55 + 0.8 * n), 0.0, 1.0);
          vec3 fire = fireRamp(heat) * body * pow(cool, 1.15) * 0.8;
          float smoke = body * smoothstep(0.45, 0.8, vT) * smoothstep(1.0, 0.78, vT) * 0.24;
          gl_FragColor = vec4(fire + vec3(0.05, 0.03, 0.04) * smoke, smoke + body * cool * 0.3);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
  }

  /** One frame of a jet from the mouth to `target`. */
  jet(from: Vector3, target: Vector3, power: number, dt: number, s: JetShape): void {
    const dir = target.clone().sub(from);
    const dist = dir.length();
    this.carry += s.rate * power * (dt / 60);
    for (; this.carry >= 1; this.carry--) {
      const wide = dist * s.spread;
      const travel = dir.clone().multiplyScalar(0.8 + Math.random() * 0.35);
      travel.x += (Math.random() - 0.5) * wide;
      travel.y += (Math.random() - 0.5) * wide;
      travel.z += (Math.random() - 0.5) * wide * 0.5;
      this.spawn(from, travel, s.life * (0.7 + Math.random() * 0.6), s.size * (0.65 + Math.random() * 0.7), Math.random() * (dt / 60));
    }
    this.power = Math.max(this.power, power);
    this.lightAt.copy(from).addScaledVector(dir, 0.55);
    this.lightAt.z += 90;
  }

  /** Ball of fire at a point (a cell catches fire). */
  burst(at: Vector3, count: number, size: number, reach: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() ** 0.5 * reach;
      this.spawn(at, new Vector3(Math.cos(a) * r, Math.sin(a) * r, Math.random() * reach * 0.6), 0.45 + Math.random() * 0.5, size * (0.6 + Math.random() * 0.8), 0);
    }
    this.power = Math.max(this.power, 0.7);
    this.lightAt.copy(at);
    this.lightAt.z += 90;
  }

  private spawn(o: Vector3, v: Vector3, life: number, size: number, age: number): void {
    const [origin, travel, data] = this.attrs;
    const i = this.next;
    this.next = (i + 1) % this.count;
    origin.setXYZ(i, o.x, o.y, o.z);
    travel.setXYZ(i, v.x, v.y, v.z);
    data.setXYZW(i, this.time - age, life, size, Math.random());
    this.until = Math.max(this.until, this.time + life);
    for (const a of this.attrs) {
      a.addUpdateRange(i * a.itemSize, a.itemSize);
      a.needsUpdate = true;
    }
  }

  /** Call once per frame before anything emits. */
  update(dt: number): void {
    this.time += dt / 60;
    this.uniforms.uTime.value = this.time;
    this.mesh.visible = this.time < this.until;
    const flicker = 0.82 + 0.18 * Math.sin(this.time * 31) * Math.sin(this.time * 17.3);
    this.glow += (this.power - this.glow) * Math.min(1, dt * (this.power > this.glow ? 0.3 : 0.07));
    this.power *= 0.8 ** dt;
    this.light.position.lerp(this.lightAt, Math.min(1, dt * 0.3));
    this.light.intensity = this.glow * flicker * scene3d.fire.light;
  }
}
