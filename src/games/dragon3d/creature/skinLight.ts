import { Color, Vector3, type MeshStandardMaterial } from 'three';
import { scene3d } from '../config';

const place = ([x, y, z]: number[]): Vector3 => new Vector3(x, y, z).normalize();

/**
 * The two lights of the painted dragon: cold moonlight along the outline that
 * faces it, and the gold of lava and coins on everything that looks down.
 * Returns the power of the light from below.
 */
export function skinLight(skin: MeshStandardMaterial): { value: number } {
  const { rim, under } = scene3d.dragon;
  const power = { value: under.power };
  const before = skin.onBeforeCompile;
  skin.onBeforeCompile = (shader, renderer) => {
    before.call(skin, shader, renderer);
    Object.assign(shader.uniforms, {
      rimColor: { value: new Color(rim.color).multiplyScalar(rim.power) }, rimFrom: { value: place(rim.from) }, rimSharp: { value: rim.sharp },
      underColor: { value: new Color(under.color) }, underFrom: { value: place(under.from) }, underPower: power,
    });
    shader.fragmentShader = `uniform vec3 rimColor, rimFrom, underColor, underFrom; uniform float rimSharp, underPower;\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      `float rimEdge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), rimSharp);
      float unlit = 1.0 - smoothstep(0.02, 0.2, max(totalEmissiveRadiance.r, totalEmissiveRadiance.g)); // the mouth glows by itself
      outgoingLight += rimColor * rimEdge * smoothstep(-0.1, 0.8, dot(normal, rimFrom)) * unlit * (0.2 + 0.8 * texelRoughness.r);
      // red of the roughness map: 0 = wing membrane, which must stay dark
      float fromBelow = smoothstep(-0.15, 0.95, dot(normal, underFrom));
      outgoingLight += underColor * (diffuseColor.rgb + 0.04) * underPower * fromBelow * fromBelow * texelRoughness.r;
      #include <opaque_fragment>`,
    );
  };
  return power;
}
