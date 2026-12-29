"""The dragon's nest behind the reels: three layers with depth, composed of the game's own painted art
(lava canyon of scene.jpg, treasure symbols, coin) and branches drawn here.
→ public/games/dragon3d/art/{nest_back.jpg,nest_heap.webp,nest_rim.webp}, 2 px per game px of the reel window.
Run by `npm run dragon3d:art` after scene.py and atlas.py (pip: pillow numpy)."""
from pathlib import Path
from math import cos, pi, sin
import random
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parents[5] / 'public/games/dragon3d'
OUT = ROOT / 'art'
W, H = 1000, 940  # the window with a little margin for the parallax
rnd = random.Random(11)
sprite = lambda p: Image.open(ROOT / p).convert('RGBA')
COIN = sprite('ui/coin.webp')
_c = np.asarray(COIN).astype(np.float32) * [1.1, 0.86, 0.72, 1]
COIN = Image.fromarray(_c.clip(0, 255).astype(np.uint8))  # as warm as the painted treasures
ITEMS = {n: sprite(f'symbols/{n}.webp') for n in ('chest', 'gold', 'crystal', 'goblet')}
ITEMS = {n: s.crop(s.getbbox()) for n, s in ITEMS.items()}


def shade(im, k, warm=1.0):
    a = np.asarray(im).astype(np.float32)
    a[..., :3] *= np.array([k, k * (0.6 + 0.4 * warm), k * (0.35 + 0.65 * warm)])
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


def put(layer, im, x, y):
    """Bottom centre of the picture at x, y."""
    layer.alpha_composite(im, (max(0, int(x - im.width / 2)), max(0, int(y - im.height)))) if 0 < x < W else None


def coin(size, light):
    flat = rnd.uniform(0.32, 0.78)
    im = COIN.resize((size, max(6, int(size * flat))), Image.LANCZOS)
    thick = int(size * 0.13 * (1.2 - flat)) + 2
    out = Image.new('RGBA', (size, im.height + thick))
    side = shade(im, 0.5, 0.7)
    for i in range(thick, 0, -1):
        out.alpha_composite(side, (0, i))
    out.alpha_composite(im)
    return shade(out.rotate(rnd.uniform(-28, 28), expand=True, resample=Image.BICUBIC), light)


def shadowed(im, blur=9, power=0.75):
    big = Image.new('RGBA', (im.width + 60, im.height + 30))
    dark = Image.new('RGBA', im.size, (18, 4, 2, 255))
    dark.putalpha(im.getchannel('A').point(lambda v: int(v * power)))
    big.alpha_composite(dark, (30, 24))
    big = big.filter(ImageFilter.GaussianBlur(blur))
    big.alpha_composite(im, (30, 15))
    return big


def heap(layer, top, bottom, sizes, count, treasures):
    """Coins and treasures from the back to the front; `top(u)` = upper edge of the mound."""
    ground = [(u / 50 * W, top(u / 50) + 26) for u in range(51)]
    ImageDraw.Draw(layer).polygon([*ground, (W, H), (0, H)], fill=(58, 24, 6, 255))
    things = [(rnd.random(), rnd.random() ** 0.8, None) for _ in range(count)] + treasures
    for u, d, what in sorted(things, key=lambda t: top(t[0]) + t[1] * (bottom - top(t[0]))):
        y = top(u) + d * (bottom - top(u))
        near = y / H
        light = 0.55 + 0.6 * near
        if what is None:
            put(layer, coin(int(sizes[0] + (sizes[1] - sizes[0]) * near * rnd.uniform(0.8, 1.15)), light * rnd.uniform(0.8, 1.12)), u * W, y + 20)
            continue
        name, w = what
        im = ITEMS[name]
        im = im.resize((w, int(w * im.height / im.width)), Image.LANCZOS).rotate(rnd.uniform(-13, 13), expand=True, resample=Image.BICUBIC)
        put(layer, shadowed(shade(im, min(1.08, light + 0.12))), u * W, y + 40)


def branch(draw, x, y, length, angle, width, light):
    """A bent twig with a lit upper edge and thorns."""
    bend, n = rnd.uniform(-0.9, 0.9), 14
    pts, a = [], angle
    for i in range(n + 1):
        pts.append((x, y))
        a += bend / n + rnd.uniform(-0.05, 0.05)
        x += cos(a) * length / n
        y += sin(a) * length / n
    tone = lambda r, g, b, k=1.0: tuple(int(min(255, v * light * k)) for v in (r, g, b)) + (255,)
    for dx, dy, k, colour in ((6, 10, 1.25, (20, 7, 8)), (0, 0, 1.0, (84, 42, 26)), (-2, -5, 0.5, (190, 104, 44)), (-2, -7, 0.16, (255, 196, 104))):
        for i in range(n):
            w = max(1, int(width * k * (1 - 0.75 * abs(i / n - 0.35))))
            (ax, ay), (bx, by) = pts[i], pts[i + 1]
            draw.line((ax + dx, ay + dy, bx + dx, by + dy), fill=tone(*colour), width=w)
            draw.ellipse((bx + dx - w / 2, by + dy - w / 2, bx + dx + w / 2, by + dy + w / 2), fill=tone(*colour))
    for i in range(2, n, 4):
        (ax, ay), s = pts[i], width * rnd.uniform(1.3, 2.1)
        t = angle - pi / 2 + rnd.uniform(-0.6, 0.6)
        draw.polygon([(ax - width * 0.35, ay), (ax + width * 0.35, ay), (ax + cos(t) * s, ay + sin(t) * s)], fill=tone(150, 80, 36))


def wreath(layer, cx, cy, rx, ry, a0, a1, count, width, light):
    """Branches woven along an arc of the nest."""
    big = Image.new('RGBA', (W * 2, H * 2))  # drawn double, for smooth edges
    d = ImageDraw.Draw(big)
    for i in range(count):
        a = a0 + (a1 - a0) * rnd.random()
        k = i / count
        r = 1 + rnd.uniform(-0.09, 0.09)
        along = a + pi / 2 + rnd.uniform(-0.55, 0.55) + (pi if rnd.random() < 0.5 else 0)
        branch(d, 2 * (cx + cos(a) * rx * r), 2 * (cy + sin(a) * ry * r), rnd.uniform(300, 660), along, rnd.uniform(1.4, 2.5) * width, light * (0.55 + 0.5 * k))
    layer.alpha_composite(big.resize((W, H), Image.LANCZOS))


# ── the back: the lava canyon of the background, dim and golden, lit by the hoard ──
scene = Image.open(OUT / 'scene.jpg').crop((60, 1440, 1020, 2010)).resize((1580, 940), Image.LANCZOS).crop((290, 0, 1290, H))
back = np.asarray(ImageEnhance.Color(scene.filter(ImageFilter.GaussianBlur(2.2))).enhance(0.9)).astype(np.float32)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
glow = np.exp(-(((xx - W / 2) / 430) ** 2 + ((yy - H * 0.56) / 300) ** 2))[..., None]
back = back * (0.3 + 0.45 * glow) + glow * np.array([150, 84, 22])
Image.fromarray(back.clip(0, 255).astype(np.uint8)).save(OUT / 'nest_back.jpg', quality=84)

# ── the hoard ──
layer = Image.new('RGBA', (W, H))
wreath(layer, W / 2, H * 0.60, W * 0.47, H * 0.2, pi * 1.02, pi * 1.98, 46, 17, 0.62)
mound = lambda u: H * (0.47 + 0.55 * (u - 0.5) ** 2)
heap(layer, mound, H * 1.02, (44, 92), 620, [
    (0.50, 0.04, ('chest', 270)), (0.23, 0.10, ('crystal', 200)), (0.77, 0.09, ('gold', 230)), (0.36, 0.16, ('goblet', 135)), (0.65, 0.18, ('crystal', 150)),
    (0.10, 0.30, ('goblet', 150)), (0.90, 0.30, ('chest', 230)), (0.30, 0.42, ('gold', 240)), (0.56, 0.40, ('goblet', 165)), (0.74, 0.50, ('crystal', 220)), (0.12, 0.6, ('chest', 260)),
])
layer.save(OUT / 'nest_heap.webp', quality=82)

# ── the near rim of the nest with what spills over it ──
layer = Image.new('RGBA', (W, H))
wreath(layer, W / 2, H * 0.62, W * 0.53, H * 0.33, pi * -0.08, pi * 1.08, 120, 23, 1.0)
rim = lambda u: H * (0.985 - 0.36 * abs(2 * u - 1) ** 2.4)
heap(layer, rim, H * 1.06, (70, 112), 70, [(0.17, 0.35, ('gold', 250)), (0.84, 0.4, ('crystal', 230))])
layer.save(OUT / 'nest_rim.webp', quality=82)
