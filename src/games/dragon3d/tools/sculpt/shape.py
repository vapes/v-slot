"""The dragon's head after the 2D game's painting (src/games/dragon/art/source.png)."""
import numpy as np
from clay import Ball, Clay, Loft, Tube

# half width, top, bottom along the head; the lip line is v = 0
SKULL = [[-2.6, 2.5, 3.9, -1.5], [-1, 2.6, 4.2, -1.3], [0.4, 2.45, 4.2, -0.5], [2, 2.05, 3.7, 0], [3.5, 1.6, 3.0, 0], [5, 1.4, 2.6, 0],
         [6.3, 1.45, 2.45, 0], [7.2, 1.4, 2.25, -0.05], [8.0, 1.15, 1.7, -0.3], [8.6, 0.8, 1.05, -0.4], [8.9, 0.15, 0.3, -0.25]]
JAWS = [[-2.4, 2.2, 0.6, -1.9], [-1, 2.45, 0.6, -2], [0.3, 2.35, 0.25, -1.8], [1.8, 2.0, 0, -1.5], [3.4, 1.6, 0, -1.2], [5, 1.35, 0, -1.05],
        [6.3, 1.25, 0.05, -1.0], [7.1, 1.0, 0.1, -0.85], [7.6, 0.6, 0.05, -0.6], [7.8, 0.12, -0.1, -0.35]]

HORNS = [
    dict(points=[[1.15, -0.7, 3.4, 1.05], [1.9, -3, 4.8, 1.0], [2.7, -5.4, 5.7, 0.82], [3.3, -7.6, 6.9, 0.5], [3.4, -8.9, 9, 0.03]], rings=10, depth=0.16),
    dict(points=[[2.0, -0.9, 2.3, 0.72], [3.0, -2.6, 2.9, 0.68], [4.0, -4.3, 3.7, 0.45], [4.4, -5.5, 5.2, 0.03]], rings=7, depth=0.16),
    dict(points=[[0.7, 0.7, 3.7, 0.5], [0.95, -0.3, 5.3, 0.42], [1.15, -0.9, 7.3, 0.03]], rings=6, depth=0.14),
]
BROW = dict(points=[[1.0, 3.9, 2.6, 0.24], [1.65, 3.1, 2.98, 0.44], [2.1, 1.9, 3.38, 0.51], [2.4, 0.4, 3.75, 0.46], [2.75, -1, 4.3, 0.28], [3.0, -2, 4.9, 0.03]], rings=6, depth=0.35)
CHEEK = [[1.75, 3.6, 0.95, 0.25], [2.25, 1.8, 1.0, 0.42], [2.55, 0.2, 0.75, 0.5], [2.6, -1, 0.5, 0.4]]


def spike(at, way, length, r, bend=0.18):
    """From inside the skin outwards, leaning back like a flame."""
    p, d = np.array(at, float), np.array(way, float)
    d /= np.linalg.norm(d)
    back = np.array([0, -bend, 0.35 * bend]) * length
    return Tube([[*(p - d * 0.3), r * 1.1], [*(p + d * length * 0.4 + back * 0.1), r * 0.66], [*(p + d * length + back), 0.02]], steps=8)


SPIKES = [
    # fan behind the cheek
    spike([2.45, -0.9, 1.5], [1, -1.5, 0.45], 2.3, 0.42), spike([2.5, -0.8, 0.6], [1, -1.7, 0.05], 2.7, 0.46), spike([2.4, -1, -0.3], [1, -1.6, -0.35], 2.2, 0.42),
    spike([2.5, 0.4, 0.45], [0.8, -1.5, -0.25], 1.3, 0.3),
    # on the brow and the forehead
    spike([1.75, 2.9, 3.1], [0.35, -0.5, 1], 1.3, 0.28), spike([2.1, 1.5, 3.6], [0.4, -0.7, 1], 1.7, 0.33), spike([2.4, 0.1, 4], [0.5, -0.9, 1], 2.0, 0.36),
    spike([0.55, 2.3, 3.5], [0.15, -0.6, 1], 1.3, 0.28), spike([1.25, 1.1, 3.9], [0.2, -0.7, 1], 1.8, 0.33), spike([0.35, 3.6, 2.9], [0.1, -0.5, 1], 0.9, 0.24),
    spike([1.6, -0.3, 4.1], [0.35, -0.7, 1], 1.9, 0.36), spike([0.32, 8.0, 1.6], [0.1, 0.2, 1], 0.55, 0.22),
]
FLAMES = [
    # along the lower jaw
    spike([2.25, -0.9, -0.9], [1, -1.6, -0.3], 2.3, 0.42), spike([2.15, 0.2, -1.2], [1, -1.4, -0.5], 1.9, 0.38), spike([1.85, 1.5, -1.15], [1, -1.3, -0.7], 1.5, 0.32),
    spike([1.55, 2.8, -0.95], [1, -1.2, -0.7], 1.2, 0.27), spike([1.3, 4.1, -0.85], [0.9, -1.1, -0.8], 0.95, 0.23), spike([1.1, 5.4, -0.8], [0.8, -1, -0.9], 0.75, 0.19),
    spike([1.6, 0.4, -1.7], [0.5, -1.3, -0.9], 1.4, 0.32), spike([1.2, 2.1, -1.4], [0.4, -1.2, -0.9], 1.1, 0.27), spike([0.35, 6.6, -0.9], [0.2, -0.6, -1], 0.7, 0.2),
]


def fangs(edge, down, first, last, count, big):
    """Recurved teeth with stout roots and slightly staggered, inward-facing tips."""
    out = []
    for i, u in enumerate(np.linspace(first, last, count)):
        u += 0.046 * np.sin(i * 5.3 + down)
        canine = max(np.exp(-((u - b) / 0.29) ** 2) for b in big)
        w = float(edge.at(u)[0]) - (0.17 if down > 0 else 0.26)
        size = 0.48 + 0.77 * canine + 0.10 * np.sin(u * 9) + 0.044 * np.cos(i * 4)
        r = 0.112 + 0.095 * size
        sweep = size * (0.20 + 0.075 * np.cos(i * 3.7))
        out.append(Tube([[w, u, 0.16 * down, r * 1.13],
                         [w + 0.05, u + 0.04, -down * size * 0.32, r * 0.91],
                         [w + 0.045, u - sweep * 0.17, -down * size * 0.78, r * 0.57],
                         [w - 0.055, u - sweep, -down * size * 1.13, 0.018]], steps=10))
    return out


skull, jaws = Loft(SKULL, narrow=0.3), Loft(JAWS)
EYE = Ball([1.66, 2.62, 2.14], [0.62, 0.62, 0.62])
TEETH = fangs(skull, 1, 1.0, 8.15, 15, [4.3, 7.1]) + [Tube([[0.3, 8.35, 0, 0.13], [0.3, 8.4, -0.7, 0.015]], steps=4)]
LOWER = fangs(jaws, -1, 1.2, 7.15, 13, [5.7, 6.9])
TONGUE = Tube([[0.25, 0.2, -0.45, 0.6], [0.25, 2.5, 0.02, 0.5], [0.22, 4.6, 0.12, 0.4], [0.12, 6.2, 0.22, 0.1]])
PALATE = Loft([[r[0], max(0.02, r[1] - 0.36), 0.62 * min(1, r[1]), -1.5] for r in SKULL[2:-1]], narrow=0.3, power=3)
TROUGH = Loft([[r[0], max(0.02, r[1] - 0.36), 1.5, -0.62 * min(1, r[1])] for r in JAWS[2:-1]], power=3)
NOSTRIL = Ball([1.5, 7.15, 1.28], [0.5, 0.5, 0.27], turn=-0.75)


# place of the parts on the skeleton (model units: z forward, y up): origin (z, y), angle of u, size
FRAMES = {'head': ((9.3, 5.9), -0.2, 1.14), 'jaw': ((9.4, 5.6), -0.46, 1.12)}


def head(voxel):
    c = Clay([-0.3, -9.3, -2.2], [5.6, 9.2, 9.4], voxel)
    c.add(skull, 0)
    c.add(Ball([0, 5.8, 2.1], [0.75, 2.4, 0.75]), 0.5)  # bridge of the nose
    c.add(Tube(CHEEK), 0.5)
    c.add(Ball([0, -1.3, -1.2], [2.0, 1.7, 1.25]), 0.5)  # throat behind the jaw
    lip = [[float(skull.at(u)[0]) - 0.02, u, 0.12, 0.2] for u in (0.3, 1.6, 3, 4.5, 6, 7.2, 8)] + [[0.55, 8.6, 0, 0.2], [0, 8.72, -0.02, 0.2]]
    c.cut(PALATE, 0.12)
    c.add(Tube(lip, steps=30), 0.25)
    c.add(Ball([1.05, 7.0, 1.35], [0.66, 0.95, 0.72], turn=-0.5), 0.45)  # wing of the nose
    c.add(Tube([[1.28, 6.55, 1.5, 0.12], [1.5, 6.85, 1.85, 0.2], [1.42, 7.5, 1.55, 0.2], [1.38, 7.75, 1.0, 0.14]]), 0.18)
    c.cut(NOSTRIL, 0.12)
    c.cut(Ball([2.35, 2.85, 2.1], [0.78, 1.05, 0.68], turn=-0.25), 0.3)  # eye socket
    c.add(EYE, 0.02)
    for way in (1, -1):  # eyelids
        c.add(Tube([[1.72, 3.45, 2.0, 0.09], [2.08, 3.05, 2.12 + 0.36 * way, 0.13], [2.24, 2.45, 2.17 + 0.42 * way, 0.15], [2.12, 1.65, 2.2, 0.12]]), 0.12)
    # Inner canthus joins the lids where the eye turns under the nasal bridge.
    c.add(Tube([[1.65, 3.28, 2.45, .11], [1.71, 3.31, 2.09, .116],
                [1.77, 3.17, 1.78, .09]], steps=10), .085)
    # Fold under the eye, the outer brow and a second ridge over the cheek.
    c.add(Tube([[1.67, 3.56, 1.87, 0.065], [2.26, 2.49, 1.55, 0.11],
                [2.36, 1.59, 1.73, 0.13], [2.49, 0.62, 2.28, 0.06]]), 0.1)
    c.add(Tube(**BROW), 0.21)
    c.add(Tube([[1.39, 4.52, 1.05, 0.04], [1.91, 3.64, 1.35, 0.13],
                [2.28, 2.0, 1.27, 0.16], [2.62, 0.85, 1.52, 0.12]]), 0.16)
    for h in HORNS:
        c.add(Tube(**h, steps=36), 0.22)
        x, u, v, r = h['points'][0]
        a, b = np.array(h['points'][0]), np.array(h['points'][1])
        c.add(Tube([[*(a + (b - a) * 0.0)[:3], r * 1.25], [*(a + (b - a) * 0.3)[:3], r * 1.12]], steps=4), 0.2)  # skin around its root
    for s in SPIKES:
        c.add(s, 0.28)
    for t in TEETH:
        c.add(t, 0.06)
    return c


def jaw(voxel):
    c = Clay([-0.3, -4.2, -4], [5.2, 8.2, 2.2], voxel)
    c.add(jaws, 0)
    c.cut(TROUGH, 0.12)
    c.add(Tube([[float(jaws.at(u)[0]) - 0.04, u, -0.04, 0.17] for u in (0.4, 2, 3.5, 5, 6.3, 7)] + [[0.45, 7.5, 0, 0.17], [0, 7.65, 0, 0.17]], steps=30), 0.2)
    c.add(TONGUE, 0.08)
    c.cut(Tube([[0., 1.6, 0.35, 0.05], [0., 3.4, 0.47, 0.105], [0., 5.7, 0.30, 0.045]]), 0.08)
    for s in FLAMES:
        c.add(s, 0.28)
    for t in LOWER:
        c.add(t, 0.06)
    return c
