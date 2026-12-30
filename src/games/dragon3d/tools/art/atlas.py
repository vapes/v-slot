"""Cuts the painted sheets (transparent PNG, one sprite per grid cell) into game sprites.

  art/atlas/symbols.png, letters.png  → public/games/dragon3d/symbols/<id>.webp   (3x the reel cell, transparent)
  art/atlas/wild.png                  → symbols/wild.webp: the ring (in place of the dragon's head on the symbol sheet)
  art/atlas/controls.png              → public/games/dragon3d/ui/<name>.webp      (button bases, icons, coin, wide buttons)
  (drawn here)                        → symbols/_wall.jpg  the dark stone wall behind the symbols

Sprites are found as connected shapes, so one that crosses its cell border a little is still cut whole.
Run by `npm run dragon3d:art`. Requires opencv-python-headless + numpy + scipy.
"""
from pathlib import Path
import cv2
import numpy as np
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[5]
SRC = ROOT / 'src/games/dragon3d/art/atlas'
OUT = ROOT / 'public/games/dragon3d'
CELL = (357, 264)      # 119 x 88 game px, 3x
WALL = (1086, 1015)    # opening of the frame (config.json, scene3d.frame.opening), 2.2x
TREASURE_FIT = (0.96, 0.94)   # share of the cell a treasure may fill
LETTER_SCALE = 0.53    # one scale for all letters keeps their strokes equal
ICON_BOX = 256


def load(name):
    im = cv2.imread(str(SRC / f'{name}.png'), cv2.IMREAD_UNCHANGED).astype(np.float32)
    im[..., 3] = np.clip((im[..., 3] - 8) / 240, 0, 1) * 255   # faint haze → 0, body → solid
    return im


def cut(im, rect):
    """The shapes whose centre lies in `rect` (x, y, w, h), cropped to their outline."""
    x, y, w, h = rect
    n, label, stats, centre = cv2.connectedComponentsWithStats((im[..., 3] > 40).astype(np.uint8))
    own = [i for i in range(1, n) if stats[i, 4] > 50 and x <= centre[i][0] < x + w and y <= centre[i][1] < y + h]
    mask = cv2.dilate(np.isin(label, own).astype(np.uint8), np.ones((5, 5)))
    x0, y0 = min(stats[i, 0] for i in own), min(stats[i, 1] for i in own)
    x1, y1 = max(stats[i, 0] + stats[i, 2] for i in own), max(stats[i, 1] + stats[i, 3] for i in own)
    s = im[y0:y1, x0:x1].copy()
    s[..., 3] *= mask[y0:y1, x0:x1]
    return s


def scale(s, w, h):
    """Resize with premultiplied alpha: no fringe from the hidden colours."""
    a = s[..., 3:] / 255
    p = cv2.resize(np.dstack([s[..., :3] * a, a]), (round(w), round(h)), interpolation=cv2.INTER_AREA if w < s.shape[1] else cv2.INTER_CUBIC)
    a = np.clip(p[..., 3:], 0, 1)
    body = np.where(a > 0.02, p[..., :3] / np.maximum(a, 0.02), 0)
    # colour carried on under the transparent part, for texture filtering
    known = (a > 0.3).astype(np.float32)
    k = (0, 0)
    near = cv2.GaussianBlur(body * known, k, 4) / np.maximum(cv2.GaussianBlur(known, k, 4)[..., None], 1e-3)
    return np.dstack([np.where(a > 0.3, body, near), a * 255])


def centred(s, size):
    w, h = size
    out = np.zeros((h, w, 4), np.float32)
    y, x = (h - s.shape[0]) // 2, (w - s.shape[1]) // 2
    out[y:y + s.shape[0], x:x + s.shape[1]] = s
    return out


def save(path, im):
    path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(path), np.clip(im, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY if path.suffix == '.jpg' else cv2.IMWRITE_WEBP_QUALITY, 90])


def symbols():
    sheet = load('symbols')
    for i, name in enumerate(['egg', 'wild', 'chest', 'gold', 'crystal', 'goblet']):
        s = cut(sheet, (i % 3 * 512, i // 3 * 512, 512, 512))
        if name == 'wild':  # repainted: an emerald ring, a sheet of its own
            ring = load('wild')
            s = cut(ring, (0, 0, ring.shape[1], ring.shape[0]))
        k = min(CELL[0] * TREASURE_FIT[0] / s.shape[1], CELL[1] * TREASURE_FIT[1] / s.shape[0])
        save(OUT / f'symbols/{name}.webp', centred(scale(s, s.shape[1] * k, s.shape[0] * k), CELL))
    sheet = load('letters')
    for i, name in enumerate(['A', 'K', 'Q', 'J']):
        s = cut(sheet, (i % 3 * 512, i // 3 * 512, 512, 512))
        save(OUT / f'symbols/{name}.webp', centred(scale(s, s.shape[1] * LETTER_SCALE, s.shape[0] * LETTER_SCALE), CELL))


def wall():
    """Quiet cracked stone, almost black purple, for the whole opening of the frame; it sinks into shadow at the frame."""
    w, h = WALL
    rng = np.random.default_rng(7)
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    warp = [cv2.GaussianBlur(rng.standard_normal((h, w)).astype(np.float32), (0, 0), 9) * 60 for _ in range(2)]
    pts = np.stack([rng.uniform(-40, w + 40, 620), rng.uniform(-40, h + 40, 620)], 1)
    d = cKDTree(pts).query(np.stack([xx + warp[0], yy + warp[1]], -1), k=2)[0].astype(np.float32)
    gap = d[..., 1] - d[..., 0]
    grain = cv2.GaussianBlur(rng.standard_normal((h, w)).astype(np.float32), (0, 0), 1.2)
    blotch = cv2.GaussianBlur(rng.standard_normal((h, w)).astype(np.float32), (0, 0), 60) * 60
    border = np.minimum(np.minimum(xx, w - xx), np.minimum(yy, h - yy))
    light = (1.05 + 0.10 * blotch + 0.10 * grain - 0.42 * np.exp(-gap / 2.2) + 0.10 * np.exp(-np.abs(gap - 5) / 3)) * (1 - 0.6 * np.exp(-border / 34))
    save(OUT / 'symbols/_wall.jpg', light[..., None] * np.array([44, 17, 33], np.float32))


def controls():
    sheet = load('controls')
    names = ['base', 'base_on', 'step', 'info', 'auto', 'turbo', 'cart', 'minus', 'plus', 'home', 'sound', 'muted', 'fullscreen', None, None, 'spin', 'stop', 'coin']
    made = {}
    for i, name in enumerate(names):
        if not name:
            continue
        s = cut(sheet, (i % 6 * 256, i // 6 * 256, 256, 256))
        if name in ('base', 'base_on', 'step', 'coin'):
            s = scale(s, 240, 240)   # true circles that fill the picture
            made[name] = s
        else:
            made[name] = centred(scale(s, s.shape[1], s.shape[0]), (ICON_BOX, ICON_BOX))
    # leaving fullscreen: the four corners of the other icon, turned inside out
    f = cut(sheet, (0, 512, 256, 256))
    h, w = f.shape[0] // 2, f.shape[1] // 2
    trim = lambda q: q[np.ix_(q[..., 3].max(1) > 40, q[..., 3].max(0) > 40)]
    tl, tr, bl, br = trim(f[:h, :w]), trim(f[:h, w:]), trim(f[h:, :w]), trim(f[h:, w:])
    e = np.zeros_like(f)
    e[:br.shape[0], :br.shape[1]] = br
    e[:bl.shape[0], -bl.shape[1]:] = bl
    e[-tr.shape[0]:, :tr.shape[1]] = tr
    e[-tl.shape[0]:, -tl.shape[1]:] = tl
    made['windowed'] = centred(scale(e, e.shape[1], e.shape[0]), (ICON_BOX, ICON_BOX))
    for i, name in enumerate(['confirm', 'cancel']):
        s = cut(sheet, (i * 768, 768, 768, 256))
        made[name] = scale(s, 480, 156)
    for name, s in made.items():
        save(OUT / f'ui/{name}.webp', s)
    # the whole buy button, for the paytable
    b, c = made['base'], scale(made['cart'], 158, 158)
    a = c[..., 3:] / 255
    b[41:199, 41:199, :3] = c[..., :3] * a + b[41:199, 41:199, :3] * (1 - a)
    save(OUT / 'ui/buy.webp', b)


symbols()
wall()
controls()
