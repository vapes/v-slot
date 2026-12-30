"""Keratin of the horns after Igor Bondarenko's sheath shader, baked into the maps: dark at the root, worn ivory at the tip."""
import numpy as np

import shape
from clay import Tube
from paint import HORN, mix, nearest, ramp, step

ROOT, IVORY = np.array([0.073, 0.029, 0.018]), np.array([0.49, 0.294, 0.142])  # linear light


def places(part, size):
    """Which pixels of the maps belong to the part, and the place of the sculpture each of them shows."""
    p, t = np.array(part['p']).reshape(-1, 3), np.array(part['t']).reshape(-1, 3)
    uv = np.array(part['uv']).reshape(-1, 3, 2) * size
    rows, cols, points = [], [], []
    for corner, where in zip(uv, p[t]):
        low, high = np.floor(corner.min(0) - 1).astype(int), np.ceil(corner.max(0) + 1).astype(int)
        x, y = np.meshgrid(np.arange(max(0, low[0]), min(size, high[0])), np.arange(max(0, low[1]), min(size, high[1])))
        a, e, f = corner[0], corner[1] - corner[0], corner[2] - corner[0]
        det = e[0] * f[1] - e[1] * f[0]
        if abs(det) < 1e-9:
            continue
        dx, dy = x + 0.5 - a[0], y + 0.5 - a[1]
        u, v = (dx * f[1] - dy * f[0]) / det, (dy * e[0] - dx * e[1]) / det
        on = (u > -0.35) & (v > -0.35) & (u + v < 1.35)  # a little over the edge: the margin of the island
        rows.append(y[on]), cols.append(x[on])
        points.append(where[0] + u[on][:, None] * (where[1] - where[0]) + v[on][:, None] * (where[2] - where[0]))
    return np.concatenate(rows), np.concatenate(cols), np.concatenate(points)


def sheath(part, color, rough):
    """`color` (0..1, 3 channels) and `rough` (0..1) of the head, changed in place."""
    row, col, p = places(part, len(color))
    p[:, 0] = np.abs(p[:, 0])
    d, t, n = nearest([Tube(**h, steps=36) for h in shape.HORNS], p)
    on = step(0.04, 0.18, t) * (1 - step(0.08, 0.22, d))
    keep = on > 0
    row, col, t, n, on = row[keep], col[keep], t[keep], n[keep], on[keep]
    old = color[row, col]
    grain = np.clip((old / np.maximum(ramp(HORN, t), 0.02)).mean(1), 0.4, 1.3)  # rings, fibres and shadow of the paint
    ring = (t * np.array([h['rings'] for h in shape.HORNS])[n]) % 1
    wear = step(0.12, 0.92, t + 0.1 * (grain - 0.9))
    bone = mix(np.broadcast_to(ROOT, (len(t), 3)), IVORY, wear) * (grain ** 1.6 * (0.72 + 0.4 * ring))[:, None]
    color[row, col] = mix(old, np.clip(bone, 0, 1) ** (1 / 2.2), on)
    rough[row, col] += (0.62 - 0.24 * wear - rough[row, col]) * on
