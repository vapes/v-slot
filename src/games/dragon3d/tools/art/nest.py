"""What lies behind the gates (the reels): the canyon with the heaps of gold from the painted background,
with the treasures of the reels standing on the gold and on the slab in the middle.
→ public/games/dragon3d/art/nest.jpg, 2 px per game px of the reel window.
Prints `scene3d.nest.spots` (middle of every treasure, shares of the picture): copy them into config.json.
Run by `npm run dragon3d:art` after scene.py and atlas.py (pip: pillow numpy)."""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[5] / 'public/games/dragon3d'
W, H = 1000, 940  # the window with a little margin
CROP = (0, 1385, 1080, 2400)  # of scene.jpg
# name, middle x, bottom y, width, light, mirrored: from the back to the front
TREASURES = [
    ('gold', 0.375, 0.685, 92, 0.86, False), ('crystal', 0.665, 0.69, 104, 0.84, True),
    ('crystal', 0.075, 0.665, 150, 0.8, False), ('chest', 0.925, 0.69, 178, 0.84, True),
    ('chest', 0.515, 0.735, 262, 1.0, False),
    ('chest', 0.125, 0.80, 200, 0.92, False), ('goblet', 0.80, 0.79, 104, 0.92, False), ('goblet', 0.27, 0.80, 100, 0.92, False),
    ('gold', 0.90, 0.865, 170, 0.97, True), ('goblet', 0.64, 0.80, 92, 0.94, False),
    ('gold', 0.10, 0.965, 200, 1.0, False), ('crystal', 0.885, 0.985, 170, 1.0, False), ('goblet', 0.265, 0.965, 128, 1.0, False),
    ('gold', 0.70, 0.985, 150, 1.0, False),
]
items = {n: Image.open(ROOT / f'symbols/{n}.webp').convert('RGBA') for n in ('chest', 'gold', 'crystal', 'goblet')}
items = {n: im.crop(im.getbbox()) for n, im in items.items()}


def light(im, k):
    """Farther = darker and redder, like the painting."""
    a = np.asarray(im).astype(np.float32)
    a[..., :3] *= [k, k * (0.55 + 0.45 * k), k * (0.45 + 0.55 * k)]
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


picture = Image.open(ROOT / 'art/scene.jpg').convert('RGB').crop(CROP).resize((W, H), Image.LANCZOS).convert('RGBA')
spots = {}
for name, u, v, w, k, mirrored in TREASURES:
    im = items[name]
    h = int(w * im.height / im.width)
    im = light(im.resize((w, h), Image.LANCZOS), k)
    if mirrored:
        im = im.transpose(Image.FLIP_LEFT_RIGHT)
    x, y = int(u * W - w / 2), int(v * H - h)
    # it stands on the ground: a dark pool under it
    shadow = Image.new('RGBA', (W, H))
    ImageDraw.Draw(shadow).ellipse((x - w * 0.02, y + h * 0.90, x + w * 1.02, y + h * 1.03), fill=(14, 4, 6, 170))
    picture.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(w * 0.035)))
    layer = Image.new('RGBA', (W, H))
    layer.paste(im, (x, y))
    picture.alpha_composite(layer)
    spots.setdefault(name, []).append([round(u, 2), round(v - h / H / 2, 2)])
picture.convert('RGB').save(ROOT / 'art/nest.jpg', quality=86)
print(json.dumps(spots))
