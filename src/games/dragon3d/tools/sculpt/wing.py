"""Bones of the left wing after the 2D art. `arm` lies as in the model (x = outwards, u = forward, v = up):
slender, ringed plates inside, a row of thorn scales along the front edge, one hooked claw at the wrist.
`strut` = a piece of a finger bone, straight along u, radius 1; model/wings.mjs repeats it along every finger."""
import numpy as np

from clay import Ball, Clay, Tube
from paint import mix, nearest, ramp, rgb, scales, step

SHOULDER, ELBOW, WRIST = np.array([3.6, -8.6, 14.8]), np.array([14.6, -9.6, 14.1]), np.array([29, -5.4, 14.8])
UPPER = Tube([[*SHOULDER, 1.75], [9, -9, 14.5, 1.3], [*ELBOW, 1.15]])
FORE = Tube([[*ELBOW, 1.15], [18.5, -8.6, 14.25, 1.08], [24, -6.9, 14.55, 0.88], [*WRIST, 0.95]])
KNOB = Ball([29.1, -5.3, 14.8], [1.55, 1.35, 1.15])
THUMB = Tube([[28.9, -4.9, 14.8, 0.95], [28.95, -3.5, 14.8, 0.98], [28.8, -2.5, 14.8, 0.95]], rings=3, depth=0.22)
CLAW = Tube([[28.85, -3, 14.8, 0.8], [28.5, -0.9, 14.8, 0.72], [26.9, 0.9, 14.8, 0.44], [24.6, 1.1, 14.8, 0.03]])
HORN = Tube([[14.3, -8.9, 14.2, 0.62], [13.6, -7.5, 14.3, 0.42], [12.2, -6.3, 14.4, 0.03]])  # elbow


def edge():
    """Thorn scales: they lie on the front edge one over the other and point to the shoulder."""
    out = []
    for tube, count in ((UPPER, 7), (FORE, 15)):
        for t in np.linspace(0.12, 0.92, count):
            i = t * (len(tube.p) - 1)
            p = np.array([np.interp(i, range(len(tube.p)), tube.p[:, k]) for k in range(3)])
            r = np.interp(i, range(len(tube.r)), tube.r)
            for side in (-1, 1):
                a = p + [0.5, r * 0.72, side * r * 0.42]
                out.append(Tube([[*a, r * 0.42], [*(a + [-0.75, r * 0.42, side * 0.08]), r * 0.3], [*(a + [-1.7, r * 0.72, side * 0.1]), 0.03]], steps=6))
    return out


def plates():
    """Broad plates over the back and the inside of the arm."""
    out = []
    for side in (-1, 1):
        for tube in (UPPER, FORE):
            p, r = tube.p, tube.r
            out.append(Tube(np.c_[p[::3] + np.c_[0 * r[::3], -0.2 * r[::3], side * r[::3] * 0.45], r[::3] * 0.68], rings=8 if tube is FORE else 5, depth=0.34, steps=30))
    return out


EDGE, PLATES = edge(), plates()


def arm(voxel):
    c = Clay([1.4, -11.6, 12.6], [34, 2.2, 17], voxel)
    c.add(UPPER, 0)
    c.add(FORE, 0.4)
    c.add(KNOB, 0.5)
    for p in PLATES:
        c.add(p, 0.12)
    c.add(THUMB, 0.3)
    for t in EDGE + [HORN]:
        c.add(t, 0.1)
    c.add(CLAW, 0.03)
    return c


SKIN = [rgb(150, 14, 34), rgb(206, 18, 26), rgb(236, 44, 20), rgb(255, 96, 28)]
BONE = [rgb(170, 40, 22), rgb(236, 124, 40), rgb(255, 196, 96), rgb(255, 238, 178)]


def finish(p, c, height, bone, shine):
    glow = c * (0.07 * (1 - bone) + 0.2 * bone)[:, None]
    rough = np.where(bone > 0.5, 0.26, 0.64 - 0.24 * shine)
    return np.clip(c, 0, 1), np.clip(glow, 0, 1), rough, 0.06 * (height - 0.5) * (1 - bone) * (1 - shine)


def paint_arm(p):
    height, luck, _ = scales(p, np.full(len(p), 0.42), seed=8)
    c = ramp(SKIN, 0.2 + 0.5 * luck) * (0.42 + 0.72 * height[:, None])
    plate, along, n = nearest(PLATES, p)
    on = 1 - step(0.02, 0.1, plate)
    ring = (along * np.where(n % 2 == 1, 8, 5)) % 1
    c = mix(c, ramp(SKIN, 0.95 - ring * 0.8) * (0.42 + 0.62 * np.sin(np.pi * np.clip(ring * 0.9 + 0.1, 0, 1)))[:, None], on)
    thorn, tip, _ = nearest(EDGE, p)
    is_thorn = 1 - step(0.03, 0.1, thorn)
    c = mix(c, ramp([rgb(150, 10, 26), rgb(236, 40, 24), rgb(255, 150, 84), rgb(255, 214, 160)], tip), is_thorn)
    claw, long, _ = nearest([CLAW, HORN], p)
    thumb = THUMB.along(*p.T)[0]
    bone = (1 - step(0.02, 0.06, claw)) * step(0.02, 0.06, thumb)
    c = mix(c, ramp(BONE, long * 1.15 - 0.1), bone)
    return finish(p, c, height, bone, np.maximum(on, is_thorn) * (1 - bone))


LONG = 16
STRUT = Tube([[0, -0.35, 0, 1], [0, LONG + 0.35, 0, 1]], rings=8 * (LONG + 0.7) / LONG, depth=0.26, steps=60)
THORNS = [Tube([[0.75, u, 0, 0.4], [1.3, u - 0.5, 0, 0.26], [1.75, u - 1.5, 0, 0.03]], steps=6) for u in (4.4, 12.4)]


def strut(voxel):
    c = Clay([-1.6, -1.9, -1.6], [2.3, LONG + 1.9, 1.6], voxel)
    c.add(STRUT, 0)
    for t in THORNS:
        c.add(t, 0.1)
    return c


def paint_strut(p):
    x, u, v = p.T
    ring = ((u + 0.35) / 2) % 1
    grain = 0.92 + 0.08 * np.sin(np.arctan2(v, x) * 9 + u * 2)
    c = ramp(SKIN, 0.9 - ring * 0.85) * (0.4 + 0.66 * np.sin(np.pi * np.clip(ring * 0.9 + 0.1, 0, 1)) * grain)[:, None]
    thorn, tip, _ = nearest(THORNS, p)
    bone = (1 - step(0.03, 0.1, thorn)) * step(0.2, 0.5, tip)
    c = mix(c, ramp(BONE, tip), bone)
    return finish(p, c, np.full(len(p), 0.5), bone, np.full(len(p), 0.8) * (1 - bone))
