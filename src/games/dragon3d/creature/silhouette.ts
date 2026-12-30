import { Color, type MeshStandardMaterial } from 'three';
import { scene3d } from '../config';

/**
 * Against the night sky everything that flies far away is only a dark shape:
 * the skin fades to `color` between the distances `from` and `to` of the
 * camera. `key` keeps the programs of differently patched skins apart.
 */
export function silhouette(skin: MeshStandardMaterial, key: string): void {
  const { color, from, to } = scene3d.sky.silhouette;
  const before = skin.onBeforeCompile;
  skin.onBeforeCompile = (shader, renderer) => {
    before.call(skin, shader, renderer);
    shader.uniforms.farColor = { value: new Color(color) };
    shader.fragmentShader = `uniform vec3 farColor;\n${shader.fragmentShader}`.replace(
      '#include <tonemapping_fragment>',
      `#include <tonemapping_fragment>
      gl_FragColor.rgb = mix(gl_FragColor.rgb, farColor, smoothstep(${from.toFixed(1)}, ${to.toFixed(1)}, vViewPosition.z));
      gl_FragColor.a = mix(gl_FragColor.a, 1.0, smoothstep(${from.toFixed(1)}, ${to.toFixed(1)}, vViewPosition.z)); // the wings too`,
    );
  };
  skin.customProgramCacheKey = () => `silhouette-${key}`;
}
