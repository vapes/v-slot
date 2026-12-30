import { type AnimationClip, CanvasTexture, type Object3D, type SkinnedMesh, SRGBColorSpace, type Texture, TextureLoader } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { assetUrl, cellSymbol, cellValue, trackProgress } from '@/engine/headless';
import { config, scene3d } from './config';
import { cutSails } from './creature/sails';

export interface DragonModel { scene: Object3D; animations: AnimationClip[] }

const symbols = new Map<string, Texture>();
/** Painted parts of the original skin (tools/art). */
const ART = { scene: 'scene.jpg', depth: 'depth.png', frame: 'frame.webp', spin: 'spin.webp' };
/** Painted controls (tools/art/atlas.py). */
const UI = [
  'base', 'base_on', 'step', 'info', 'auto', 'turbo', 'cart', 'minus', 'plus', 'home', 'sound', 'muted', 'fullscreen', 'windowed',
  'spin', 'stop', 'coin', 'confirm', 'cancel',
] as const;
export type UiSprite = typeof UI[number];
const ui = new Map<UiSprite, Texture>();
let wall: Texture | null = null;
const art = new Map<keyof typeof ART, Texture>();
let model: DragonModel | null = null;
/** The same dragon with far fewer triangles (node `baby`, tools/model/baby.mjs). */
let baby: DragonModel | null = null;

/** Symbols and controls (tools/art/atlas.py), scenery and the rigged dragon (tools/prepare-model.mjs). */
export async function loadAssets(anisotropy: number, onProgress: (value: number) => void): Promise<void> {
  const { dragon, scene, sprites } = scene3d.loadWeights;
  const track = trackProgress({ dragon, scene, sprites }, onProgress);
  const spriteCount = config.symbolIds.length + UI.length;
  let spritesDone = 0;
  const textures = new TextureLoader();
  const load = async (file: string) => {
    const tex = await textures.loadAsync(assetUrl(config.id, file));
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = anisotropy;
    track('sprites', ++spritesDone / spriteCount);
    return tex;
  };
  const loadArt = async (name: keyof typeof ART) => {
    const tex = await textures.loadAsync(assetUrl(config.id, `art/${ART[name]}`));
    tex.colorSpace = SRGBColorSpace;
    art.set(name, tex);
    if (name === 'scene') track('scene');
  };
  const [gltf] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(assetUrl(config.id, 'dragon.glb'), e => { if (e.lengthComputable) track('dragon', e.loaded / e.total); })
      .then((g) => { track('dragon'); return g; }),
    ...config.symbolIds.map(async (id) => { symbols.set(id, await load(`symbols/${id}.webp`)); }),
    ...UI.map(async (name) => { ui.set(name, await load(`ui/${name}.webp`)); }),
    load('symbols/_wall.jpg').then((t) => { wall = t; }),
    ...(Object.keys(ART) as (keyof typeof ART)[]).map(loadArt),
  ]);
  const { scene: big, animations } = gltf;
  const small = clone(big);
  for (const [root, isBaby] of [[big, false], [small, true]] as const) {
    const meshes: Object3D[] = [];
    root.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) meshes.push(o); });
    meshes.filter(m => (m.name === 'baby') !== isBaby).forEach(m => m.removeFromParent());
    cutSails(root);
  }
  model = { scene: big, animations };
  baby = { scene: small, animations };
}

/** Art of a cell; a cell with a value ("wild:3") gets its multiplier in place of the painted word (kept for the next time). */
export function symbolTexture(id: string): Texture {
  const tex = symbols.get(id);
  if (tex) return tex;
  const plain = symbols.get(cellSymbol(id));
  const by = cellValue(id);
  if (!plain || by === null) throw new Error(`no art for symbol "${id}"`);
  const marked = withMultiplier(plain, by);
  symbols.set(id, marked);
  return marked;
}

function withMultiplier(plain: Texture, by: number): Texture {
  const image = plain.image as HTMLImageElement;
  const canvas = document.createElement('canvas');
  const { width: w, height: h } = image;
  Object.assign(canvas, { width: w, height: h });
  const c = canvas.getContext('2d')!;
  c.drawImage(image, 0, 0);
  const { size, y, outline, word } = scene3d.multiplier;
  // the painted word fades out between word[0] and word[1] (shares of the height)
  const fade = c.createLinearGradient(0, h * word[0], 0, h * word[1]);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, '#000');
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = fade;
  c.fillRect(0, h * word[0], w, h);
  c.globalCompositeOperation = 'source-over';
  const px = h * size;
  const gold = c.createLinearGradient(0, h * y - px / 2, 0, h * y + px / 2);
  ['#FFFDE8', '#FFE14A', '#FF7A10'].forEach((col, i) => gold.addColorStop(i / 2, col));
  c.font = `900 ${px}px "Arial Black", Arial, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = px * outline;
  c.strokeStyle = '#3A0800';
  c.shadowColor = 'rgba(0,0,0,.8)';
  c.shadowBlur = px * 0.12;
  c.strokeText(`×${by}`, w / 2, h * y);
  c.shadowColor = 'transparent';
  c.fillStyle = gold;
  c.fillText(`×${by}`, w / 2, h * y);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = plain.anisotropy;
  return tex;
}

/** The stone wall behind the symbols, one picture for the whole opening of the frame. */
export function wallTexture(): Texture {
  if (!wall) throw new Error('no art for the wall behind the reels');
  return wall;
}

export function uiTexture(name: UiSprite): Texture {
  const tex = ui.get(name);
  if (!tex) throw new Error(`no ui art "${name}"`);
  return tex;
}

export function artTexture(name: keyof typeof ART): Texture {
  const tex = art.get(name);
  if (!tex) throw new Error(`no art "${name}"`);
  return tex;
}

export function dragonModel(): DragonModel {
  if (!model) throw new Error('dragon.glb is not loaded');
  return model;
}

export function babyModel(): DragonModel {
  if (!baby) throw new Error('dragon.glb is not loaded');
  return baby;
}
