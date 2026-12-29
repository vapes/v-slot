"""Clay for the sculptor: a distance field on a grid. Shapes melt into each other (`k` = how softly).

Places are (x, u, v): x = outwards from the middle, u = towards the nose, v = up.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline


class Clay:
    def __init__(self, low, high, voxel):
        self.low, self.voxel = np.array(low, float), voxel
        self.axes = [np.arange(a, b, voxel, dtype=np.float32) for a, b in zip(low, high)]
        self.d = np.full([len(a) for a in self.axes], 9, np.float32)

    def window(self, low, high):
        cut = [slice(max(0, int((a - o) / self.voxel)), max(1, int((b - o) / self.voxel) + 2)) for a, b, o in zip(low, high, self.low)]
        grid = np.meshgrid(*[a[c] for a, c in zip(self.axes, cut)], indexing='ij', sparse=True)
        return tuple(cut), grid

    def add(self, shape, k=0.1):
        cut, grid = self.window(shape.low - k - 0.2, shape.high + k + 0.2)
        a, b = self.d[cut], shape(*grid)
        h = np.clip(k - np.abs(a - b), 0, None) / k if k else 0
        self.d[cut] = np.minimum(a, b) - h * h * k * 0.25

    def cut(self, shape, k=0.1):
        cut, grid = self.window(shape.low - k, shape.high + k)
        a, b = self.d[cut], -shape(*grid)
        h = np.clip(k - np.abs(a - b), 0, None) / k
        self.d[cut] = np.maximum(a, b) + h * h * k * 0.25


class Tube:
    """Round body along a curve through [x, u, v, radius]; `rings` ridges run around it."""

    def __init__(self, points, rings=0, depth=0.0, steps=22):
        p = np.array(points, float)
        t = np.linspace(0, 1, len(p))
        s = np.linspace(0, 1, steps + 1)
        self.p = (CubicSpline(t, p[:, :3]) if len(p) > 2 else lambda q: p[0, :3] + (p[1, :3] - p[0, :3]) * q[:, None])(s)
        self.r = PchipInterpolator(t, p[:, 3])(s)
        self.rings, self.depth = rings, depth
        self.low, self.high = (self.p - self.r[:, None]).min(0), (self.p + self.r[:, None]).max(0)

    def along(self, x, u, v):
        """Distance and the place 0..1 along the curve."""
        best, at = None, None
        n = len(self.p) - 1
        for i in range(n):
            a, e = self.p[i], self.p[i + 1] - self.p[i]
            h = np.clip(((x - a[0]) * e[0] + (u - a[1]) * e[1] + (v - a[2]) * e[2]) / (e @ e), 0, 1)
            r = self.r[i] + (self.r[i + 1] - self.r[i]) * h
            d = np.sqrt((x - a[0] - e[0] * h) ** 2 + (u - a[1] - e[1] * h) ** 2 + (v - a[2] - e[2] * h) ** 2) - r
            if best is None:
                best, at = d, (i + h) / n
            else:
                near = d < best
                best, at = np.where(near, d, best), np.where(near, (i + h) / n, at)
        return best, at

    def __call__(self, x, u, v):
        d, t = self.along(x, u, v)
        if self.rings:
            d = d + self.depth * np.interp(t, np.linspace(0, 1, len(self.r)), self.r) * ((t * self.rings) % 1) ** 1.6
        return d.astype(np.float32)


class Ball:
    """Ellipsoid; `turn` = angle in the (u, v) plane, `lean` = in (x, u)."""

    def __init__(self, at, r, turn=0.0, lean=0.0):
        self.at, self.r, self.turn, self.lean = np.array(at, float), np.array(r, float), turn, lean
        big = self.r.max() if turn or lean else self.r
        self.low, self.high = self.at - big, self.at + big

    def __call__(self, x, u, v):
        x, u, v = x - self.at[0], u - self.at[1], v - self.at[2]
        c, s = np.cos(self.turn), np.sin(self.turn)
        u, v = u * c + v * s, v * c - u * s
        c, s = np.cos(self.lean), np.sin(self.lean)
        x, u = x * c + u * s, u * c - x * s
        k = np.sqrt((x / self.r[0]) ** 2 + (u / self.r[1]) ** 2 + (v / self.r[2]) ** 2)
        return ((k - 1) * self.r.min()).astype(np.float32)


class Loft:
    """A body given by its half width, top and bottom at places along u. `narrow` = how much the top is slimmer."""

    def __init__(self, table, narrow=0.0, power=2.4, grow=0.0):
        t = np.array(table, float)
        self.u, self.w, self.t, self.b = t[:, 0], t[:, 1] + grow, t[:, 2] + grow, t[:, 3] - grow
        self.narrow, self.power = narrow, power
        self.low = np.array([-self.w.max(), self.u[0], self.b.min()])
        self.high = np.array([self.w.max(), self.u[-1], self.t.max()])

    def at(self, u):
        return [PchipInterpolator(self.u, c, extrapolate=False)(np.clip(u, self.u[0], self.u[-1])) for c in (self.w, self.t, self.b)]

    def __call__(self, x, u, v):
        w, t, b = [c.astype(np.float32) for c in self.at(u)]
        m, h = (t + b) / 2, (t - b) / 2
        side = np.clip((v - b) / (t - b), 0, 1)
        w = w * (1 - self.narrow * side)
        k = (np.abs(x / w) ** self.power + np.abs((v - m) / h) ** self.power) ** (1 / self.power)
        d = (k - 1) * np.minimum(w, h)
        return np.maximum(d, np.maximum(self.u[0] - u, u - self.u[-1])).astype(np.float32)
