"""Left front paw, sculpted as it holds the reel frame. Places in the space of the hand bone: x = outwards, u = to the fingers, v = back of the hand."""
import numpy as np

from clay import Ball, Clay, Tube
from paint import mix, nearest, ramp, rgb, scales, step

# root on the palm, knuckle, end of the finger, tip of the claw, thickness; the bones it moves with
FINGERS = [
    dict(bones=('001', '002'), at=[[1.3, 0.3, 0.1], [2.35, 2.35, 0.75], [2.75, 3.75, -0.45], [2.75, 4.6, -3.3]], r=0.8),
    dict(bones=('003', '004'), at=[[-0.1, 0.6, 0.2], [-0.15, 2.95, 0.95], [-0.2, 4.45, -0.35], [-0.25, 5.4, -3.4]], r=0.86),
    dict(bones=('005', '006'), at=[[-1.4, 0.3, 0.1], [-2.55, 2.2, 0.75], [-3.0, 3.55, -0.45], [-3.05, 4.4, -3.2]], r=0.78),
    dict(bones=('007', '008'), at=[[1.4, -0.5, -0.1], [3.05, 0.55, 0.35], [4.0, 1.3, -0.65], [4.15, 1.9, -2.9]], r=0.66),
    dict(bones=('009', '010'), at=[[-1.6, -0.4, -0.1], [-3.3, 0.6, 0.3], [-4.2, 1.25, -0.65], [-4.35, 1.8, -2.7]], r=0.6),
]


def mid(a, b, k):
    return [p + (q - p) * k for p, q in zip(a, b)]


BONES, CLAWS, CUFFS, PLATES = [], [], [], []
for f in FINGERS:
    root, knuckle, end, tip = f['at']
    r = f['r']
    BONES.append(Tube([[*root, r * 1.12], [*mid(root, knuckle, 0.55), r * 0.95], [*knuckle, r * 1.08], [*mid(knuckle, end, 0.6), r * 0.9], [*end, r * 0.82]], steps=20))
    bow = mid(end, tip, 0.45)
    bow[1] += 0.42 * r  # claws curve
    CLAWS.append(Tube([[*mid(knuckle, end, 0.85), r * 0.66], [*bow, r * 0.52], [*tip, 0.03]], steps=14))
    CUFFS.append(Tube([[*mid(knuckle, end, 0.8), r * 0.95], [*mid(end, tip, 0.06), r * 0.9]], steps=3))
    top = lambda p, k: [p[0], p[1] + 0.1 * k, p[2] + r * 0.42 * k]
    PLATES.append(Tube([[*top(mid(root, knuckle, 0.35), 1), r * 0.62], [*top(knuckle, 1.1), r * 0.86], [*top(mid(knuckle, end, 0.5), 0.9), r * 0.78], [*top(end, 0.6), r * 0.6]], rings=7, depth=0.3, steps=24))
TENDONS = [Tube([[f['at'][0][0] * 0.35, -1.2, 0.55, 0.34], [*mid(f['at'][0], f['at'][1], 0.1)[:2], 0.75, 0.36]], steps=5) for f in FINGERS]


def sculpt(voxel):
    c = Clay([-5.6, -2.8, -4], [5.6, 6.2, 2.6], voxel)
    c.add(Ball([0, -0.3, -0.15], [2.1, 1.65, 0.95]), 0)
    c.add(Ball([0, -1.3, 0], [1.45, 1.4, 1.15]), 0.6)  # wrist
    for t in TENDONS:
        c.add(t, 0.4)
    for b in BONES:
        c.add(b, 0.32)
    for p in PLATES:
        c.add(p, 0.1)
    for k, claw in zip(CUFFS, CLAWS):
        c.add(k, 0.15)
        c.add(claw, 0.03)
    return c


def bones(p):
    """Skin weights: names and shares, three per point (hand, finger root, finger end)."""
    d, t, n = nearest(BONES, p)
    claw, _, m = nearest(CLAWS, p)
    n = np.where(claw < d, m, n)
    t = np.where(claw < d, 1, t)
    end = step(0.42, 0.62, t)
    root = step(0.02, 0.3, t) * (1 - end)
    return [f['bones'] for f in FINGERS], n, np.stack([1 - end - root, root, end], -1)


SKIN = [rgb(255, 128, 26), rgb(255, 66, 18), rgb(232, 26, 20), rgb(196, 14, 28)]  # from below up
PLATE = [rgb(196, 16, 22), rgb(240, 44, 20), rgb(255, 104, 28)]
CLAW = [rgb(196, 70, 20), rgb(255, 156, 48), rgb(255, 212, 104), rgb(255, 244, 196)]


def paint(p):
    x, u, v = p.T
    claw, long, _ = nearest(CLAWS, p)
    plate, along, _ = nearest(PLATES, p)
    cuff, _, _ = nearest(CUFFS, p)
    is_claw = (1 - step(0.015, 0.05, claw)) * step(0.02, 0.05, cuff)
    is_plate = (1 - step(0.02, 0.1, plate)) * (1 - is_claw)
    size = 0.4 - 0.1 * step(1, 3, u)
    height, luck, _ = scales(p, size, seed=5)
    under = np.clip((v + 0.9) / 2.2, 0, 1)
    c = ramp(SKIN, under) * (0.84 + 0.32 * luck[:, None])
    c = c * (np.array([0.46, 0.32, 0.36]) + np.array([0.74, 0.8, 0.76]) * height[:, None])
    c = mix(c, rgb(255, 180, 120), step(0.75, 1, height) * 0.2)
    ring = (along * 7) % 1
    c = mix(c, ramp(PLATE, 1 - ring) * (0.5 + 0.6 * np.sin(np.pi * np.clip(ring * 0.9 + 0.1, 0, 1)))[:, None], is_plate)
    grain = 0.9 + 0.1 * np.sin(x * 23 + np.sin(u * 3)) * np.sin(x * 9 + v)
    c = mix(c, ramp(CLAW, np.clip(long * 1.25 - 0.15, 0, 1)) * grain[:, None], is_claw)
    glow = c * (0.3 * (1 - under) * (1 - is_claw) + 0.22 * is_claw)[:, None]
    rough = np.where(is_claw > 0.5, 0.24, 0.66 - 0.28 * np.maximum(height * (1 - is_plate), is_plate * 0.7))
    push = 0.07 * (height - 0.5) * (1 - is_claw) * (1 - is_plate)
    return np.clip(c, 0, 1), np.clip(glow, 0, 1), rough, push
