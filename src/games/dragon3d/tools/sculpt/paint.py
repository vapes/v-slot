"""Scales and colours of the head, per vertex of the dense sculpt (sRGB 0..1)."""
import numpy as np
from scipy.spatial import cKDTree

import shape
from clay import Tube


def rgb(*c):
    return np.array(c, float) / 255


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ramp(stops, t):
    p = np.linspace(0, 1, len(stops))
    return np.stack([np.interp(t, p, [s[i] for s in stops]) for i in range(3)], -1)


def mix(a, b, k):
    return a + (b - a) * (k[:, None] if np.ndim(k) else k)


SKIN = [rgb(255, 140, 34), rgb(255, 74, 18), rgb(236, 30, 18), rgb(206, 14, 24), rgb(158, 10, 52)]  # from the lips up
UNDER = [rgb(255, 128, 22), rgb(255, 84, 16), rgb(214, 40, 16)]  # lower jaw, from the lips down
HORN = [rgb(196, 84, 36), rgb(240, 138, 62), rgb(228, 116, 66), rgb(160, 66, 66), rgb(70, 24, 40)]
SPIKE = [rgb(220, 26, 20), rgb(255, 84, 22), rgb(255, 160, 50), rgb(255, 220, 140)]
FIRE = [rgb(150, 26, 4), rgb(240, 96, 10), rgb(255, 180, 50), rgb(255, 240, 170)]


TONGUE = [rgb(110, 6, 4), rgb(190, 24, 8), rgb(240, 64, 14), rgb(255, 104, 26)]


def nearest(tubes, p):
    """Distance to the nearest of the tubes, place along it, its number."""
    d, t, n = np.full(len(p), 9.0), np.zeros(len(p)), np.zeros(len(p), int)
    for i, tube in enumerate(tubes):
        near = np.all((p > tube.low - 0.4) & (p < tube.high + 0.4), 1)
        if near.any():
            dist, at = tube.along(*p[near].T)
            old = d[near]
            t[near], n[near] = np.where(dist < old, at, t[near]), np.where(dist < old, i, n[near])
            d[near] = np.minimum(old, dist)
    return d, t, n


def scales(p, size, seed=3):
    """Pebbles of the given size spread over the surface: height 0..1 and a random number for each."""
    rng = np.random.default_rng(seed)
    some = rng.permutation(len(p))[:60000]
    tree, free, seeds = cKDTree(p[some]), np.ones(len(some), bool), []
    for i, near in enumerate(tree.query_ball_point(p[some], size[some] * 0.86)):
        if free[i]:
            seeds.append(some[i])
            free[near] = False
    seeds = np.array(seeds)
    d, i = cKDTree(p[seeds]).query(p, k=6)
    order = np.argsort(d, 1)
    d, i = np.take_along_axis(d, order, 1), np.take_along_axis(i, order, 1)
    edge = (d[:, 1] - d[:, 0]) / size
    dome = 1 - (d[:, 0] / size) ** 2 * 1.2
    rise = np.clip(0.5 - (p[:, 1] - p[seeds[i[:, 0]], 1]) / size * 0.7, 0, 1)  # the rear edge stands up
    return step(0, 0.22, edge) * np.clip(0.6 * dome + 0.4 * rise, 0, 1), rng.random(len(seeds))[i[:, 0]]


def paint(part, p):
    """→ colour, glow, roughness, and how far each point is pushed out."""
    x, u, v = p.T
    top = part == 'head'
    horn, along, which = nearest([Tube(**h, steps=36) for h in shape.HORNS] if top else [], p)
    spike, tip, _ = nearest(shape.SPIKES if top else shape.FLAMES, p)
    tooth, long, _ = nearest(shape.TEETH if top else shape.LOWER, p)
    inside = (shape.PALATE if top else shape.TROUGH)(x, u, v)
    is_horn = 1 - step(0.02, 0.14, horn)
    is_spike = (1 - step(0.03, 0.12, spike)) * step(0.22, 0.42, tip) * (1 - is_horn)
    is_tooth = (1 - step(0.02, 0.07, tooth)) * step(0.05, 0.25, long)
    mouth = 1 - step(0.02, 0.14, inside)
    if not top:
        mouth = np.maximum(mouth, 1 - step(0.02, 0.1, shape.TONGUE(x, u, v)))
    skin = (1 - is_horn) * (1 - is_spike) * (1 - is_tooth) * (1 - mouth)

    lip = np.exp(-((v - (0.12 if top else -0.05)) / 0.2) ** 2) * (u > 0)
    size = 0.36 + 0.14 * step(3.5, 5, u) * step(1.4, 2.4, v) + 0.06 * step(0, -1.5, u) - 0.08 * lip
    if top:
        e = np.linalg.norm((p - shape.EYE.at) / [1, 1.3, 1], axis=1)
        size = size - 0.16 * np.exp(-((e - 0.9) / 0.5) ** 2)
    height, luck = scales(p, size)

    if top:
        c = ramp(SKIN, np.clip((v + 0.1) / 4.2 + 0.1 * step(2, -2, u) - 0.05 * step(5, 8, u), 0, 1))
    else:
        c = ramp(UNDER, np.clip(-v / 2.0, 0, 1))
    c = c * (0.82 + 0.36 * luck[:, None])
    c = c * (np.array([0.46, 0.32, 0.36]) + np.array([0.74, 0.8, 0.76]) * height[:, None])
    c = mix(c, rgb(255, 190, 130), step(0.75, 1, height) * 0.22)
    glow = c * (lip * 0.35 + (0 if top else 0.22 * step(-1.4, 0, v)))[:, None]
    rough = 0.68 - 0.3 * height

    rings = np.array([h['rings'] for h in shape.HORNS])[which] if top else 1
    ring = (along * rings) % 1
    c = mix(c, ramp(HORN, along) * (0.62 + 0.55 * ring[:, None]), is_horn)
    c = mix(c, ramp(SPIKE, np.clip((tip - 0.2) / 0.8, 0, 1)), is_spike)
    rough = np.where(is_horn + is_spike > 0.5, 0.42, rough)
    hot = ramp(FIRE, np.clip(0.12 + 0.5 * step(-0.5, 5, u) - 0.25 * step(0.1, 0.5, x) * top, 0, 1))
    if not top:  # the tongue: a dark groove in the middle
        tongue = 1 - step(0.02, 0.1, shape.TONGUE(x, u, v))
        hot = mix(hot, ramp(TONGUE, np.clip(0.2 + 0.8 * step(0, 0.35, x), 0, 1)), tongue)
    c, glow = mix(c, hot * 0.36, mouth), mix(glow, hot, mouth)
    c, glow = mix(c, ramp([rgb(220, 120, 40), rgb(255, 214, 140), rgb(255, 244, 214)], long), is_tooth), mix(glow, rgb(120, 62, 14), is_tooth)
    if top:
        hole = 1 - step(-0.02, 0.1, shape.NOSTRIL(x, u, v))
        c, glow = mix(c, rgb(34, 4, 4), hole), mix(glow, rgb(70, 12, 0), hole)
        rim = np.exp(-((shape.NOSTRIL(x, u, v) - 0.16) / 0.06) ** 2) * skin
        c = mix(c, rgb(240, 120, 40), rim * 0.45)
        ball = 1 - step(0.015, 0.05, shape.EYE(x, u, v))
        ball = ball * (np.linalg.norm(p - shape.EYE.at, axis=1) < 0.66)
        look = p - shape.EYE.at  # iris around the middle of the visible part, a slit across it
        far = np.hypot((look[:, 1] - 0.24) / 0.44, (look[:, 2] - 0.02) / 0.44)
        slit = 1 - step(0.05, 0.1, np.abs(look[:, 1] - 0.24) + 0.12 * np.abs(look[:, 2] - 0.02))
        iris = ramp([rgb(255, 250, 200), rgb(255, 206, 70), rgb(255, 120, 16), rgb(140, 24, 4)], np.clip(far, 0, 1))
        iris = mix(iris, rgb(20, 2, 0), slit)
        c, glow, rough = mix(c, iris, ball), mix(glow, iris * 1.0, ball), np.where(ball > 0.5, 0.12, rough)
        skin = skin * (1 - hole) * (1 - ball)
    push = 0.075 * (height - 0.5) * skin * (1 - 0.5 * lip)
    push += 0.006 * np.sin(along * rings * 38) * is_horn
    return np.clip(c, 0, 1), np.clip(glow, 0, 1), rough, push
