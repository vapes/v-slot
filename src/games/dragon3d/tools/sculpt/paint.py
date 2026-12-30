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


SKIN = [rgb(165, 65, 34), rgb(191, 55, 24), rgb(146, 33, 25), rgb(128, 27, 24), rgb(81, 19, 28)]
UNDER = [rgb(133, 34, 24), rgb(176, 54, 28), rgb(164, 79, 45)]
HORN = [rgb(65, 27, 21), rgb(147, 90, 54), rgb(95, 53, 38), rgb(51, 35, 38), rgb(33, 26, 30)]
SPIKE = [rgb(106, 35, 21), rgb(167, 78, 42), rgb(180, 122, 74), rgb(90, 62, 49)]
ENAMEL = [rgb(100, 39, 26), rgb(216, 170, 114), rgb(243, 222, 187), rgb(251, 236, 212)]
TONGUE = [rgb(51, 7, 12), rgb(111, 19, 26), rgb(147, 38, 40), rgb(181, 56, 49)]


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
    """Scale shields tilt towards the nape, overlapping along a swept cheek line."""
    x, u, v = p.T
    rng = np.random.default_rng(seed)
    q = np.stack([x, 0.76 * u, v + 0.19 * u + 0.09 * np.sin(x * 3.5 + u * 1.4)], axis=1)
    q += 0.026 * np.sin(q[:, [1, 2, 0]] * 9.8 + q * 2.8)
    q += 0.008 * np.sin(q[:, [2, 0, 1]] * 23. + q * 7.2)
    some = rng.permutation(len(p))[:55000]
    tree, free, seeds = cKDTree(q[some]), np.ones(len(some), bool), []
    for i, index in enumerate(some):
        if free[i]:
            seeds.append(index)
            free[tree.query_ball_point(q[index], size[index] * rng.uniform(.68, 1.01))] = False
    seeds = np.array(seeds)
    d, i = cKDTree(q[seeds]).query(q, k=2)
    cell = i[:, 0]
    offset = (q - q[seeds[cell]]) / size[:, None]
    edge = (d[:, 1] - d[:, 0]) / size
    overlap = np.clip(.52 - offset[:, 1], 0, 1)
    dome = np.clip(1 - (d[:, 0] / size) ** 2 * 1.25, 0, 1)
    keel = np.exp(-13 * (offset[:, 2] ** 2 + offset[:, 0] ** 2))
    bevel = step(-.012, .235, edge)
    ridge = (.34 * dome + .33 * overlap + .17 * keel + .12) * bevel
    wear = np.exp(-((edge - .19) / .094) ** 2) * overlap
    return ridge, rng.random(len(seeds))[cell], wear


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
    size = 0.305 + 0.11 * step(3.5, 5, u) * step(1.4, 2.4, v) + 0.14 * step(1.6, -1.5, u) - 0.08 * lip
    if top:
        e = np.linalg.norm((p - shape.EYE.at) / [1, 1.3, 1], axis=1)
        size = size - 0.123 * np.exp(-((e - 0.9) / 0.5) ** 2)
    height, luck, wear = scales(p, size)
    # Pitting across several scales, plus finer striations on each plate.
    ripple = np.sin(17 * u + 11 * x) * np.sin(19 * v - 4.1 * x + np.sin(u * 7))
    grain = np.sin(u * 67 + v * 31 + 1.9 * ripple) * np.cos(x * 52 - v * 41)
    patch = np.cos(2.6 * u - 1.4 * x + v) * np.sin(3.1 * v + 1.2 * u)
    groove = 1 - step(.02, .38, height)
    if top:
        c = ramp(SKIN, np.clip((v + 0.2) / 4.2 + 0.12 * step(2, -2, u) - 0.05 * step(5, 8, u), 0, 1))
    else:
        c = ramp(UNDER, np.clip(-v / 2.0, 0, 1))
    c *= (.81 + .31 * luck + .10 * patch + .035 * grain + .055 * ripple)[:, None]
    c *= (.68 + .43 * height + .07 * wear)[:, None]
    c = mix(c, rgb(225, 148, 79), (.13 + .17 * luck) * wear)
    c = mix(c, rgb(65, 19, 21), lip * .56)
    rough = np.clip(.53 + .22 * groove - .18 * height + .12 * (luck - .5) + .05 * grain, .30, .84)
    push = (.092 * (height - .39) + .009 * wear + .004 * grain + .005 * ripple) * skin * (1 - .63 * lip)
    glow = np.zeros_like(c)

    rings = np.array([h['rings'] for h in shape.HORNS])[which] if top else 1
    ring = (along * rings + .032 * ripple) % 1
    grain_horn = np.sin(56 * x + 17 * v + 5.3 * u + 1.2 * ripple)
    keratin = .8 + .21 * ring + .048 * grain_horn + .055 * ripple
    c = mix(c, ramp(HORN, along) * keratin[:, None], is_horn)
    c = mix(c, ramp(SPIKE, np.clip((tip - .2) / .8, 0, 1)) * keratin[:, None], is_spike)
    rough = np.where(is_horn + is_spike > .5, .47 + .09 * grain_horn - .11 * along, rough)
    push += (.009 * grain_horn + .006 * np.sin(along * rings * 38)) * is_horn

    # Dark gums, wet tongue, warmth deep in the throat and pale enamel.
    tissue = ramp(TONGUE, step(.0, 1.4, x) * (.58 + .14 * ripple))
    if not top:
        tongue = 1 - step(-.02, .1, shape.TONGUE(x, u, v))
        tissue = mix(tissue, ramp(TONGUE, .3 + .55 * step(0, .35, x)), tongue)
    hot = step(6.7, 0, u) * step(1.4, .2, x)
    c = mix(c, tissue, mouth)
    glow = mix(glow, rgb(225, 58, 12) * (.13 + .8 * hot[:, None]), mouth)
    rough = rough * (1 - mouth) + (.24 + .04 * grain) * mouth
    enamel = ramp(ENAMEL, step(.05, .69, long))
    c = mix(c, enamel * (1 + .036 * np.sin(57 * u + x * 25))[:, None], is_tooth)
    rough = rough * (1 - is_tooth) + (.22 + .18 * (1 - long)) * is_tooth
    glow *= (1 - is_tooth[:, None])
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
        # Only the exposed cap is amber. Otherwise a head-on view sees
        # two more bright wedges inside the tear ducts, even with closed lids.
        cap = step(-.04, .20, look[:, 0]) * step(.54, .35, np.abs(look[:, 2]))
        c = mix(c, mix(rgb(42, 12, 12), iris, cap), ball)
        glow = mix(glow, iris * cap[:, None], ball)
        rough = np.where(ball > .5, .47 - .35 * cap, rough)
        push *= (1 - hole) * (1 - ball)
    return np.clip(c, 0, 1), np.clip(glow, 0, 1), rough, push
