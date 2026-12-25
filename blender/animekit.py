"""動漫臉與髮束的共用做法（從防禦龍的頭部整理出來）：多層大眼、帶髮絲溝的髮殼與髮束。
各角色腳本把自己的幾何工具交進來；座標用「頭部局部高度」加 dz，局部高度的下巴在 1.316、頭頂在 1.530。
"""
import math

import numpy as np

from rigkit import smoothstep

HEAD = [(1.316, 0.020, 0.070, -0.026, 2.0), (1.330, 0.046, 0.091, 0.006, 2.15), (1.354, 0.070, 0.099, 0.048, 2.25), (1.392, 0.087, 0.101, 0.086, 2.3),
        (1.432, 0.0915, 0.1005, 0.100, 2.3), (1.466, 0.090, 0.098, 0.102, 2.25), (1.494, 0.080, 0.086, 0.092, 2.2), (1.518, 0.056, 0.064, 0.068, 2.1),
        (1.530, 0.026, 0.032, 0.034, 2.0)]
EX, EZ = 0.0390, 1.398                                                      # 眼睛位置（局部高度）
CAP = [(1.388, 0.098, 0.030, 0.122), (1.438, 0.104, 0.092, 0.126), (1.478, 0.103, 0.104, 0.120), (1.502, 0.097, 0.100, 0.112),
       (1.523, 0.084, 0.088, 0.096), (1.540, 0.060, 0.063, 0.070), (1.551, 0.030, 0.032, 0.036), (1.554, 0.004, 0.004, 0.004)]
PROF = (0.55, 0.95, 1.10, 1.12, 1.06, 1.0, 0.9, 0.70, 0.42, 0.04)
BANG = (0.45, 0.85, 1.0, 1.0, 0.92, 0.78, 0.58, 0.34, 0.03)


def spline(P, u):
    """Catmull-Rom；u 0..1"""
    P = np.asarray(P, float)
    x = min(max(u, 0), 1) * (len(P) - 1)
    i = min(int(x), len(P) - 2)
    t = x - i
    a, b, c, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)


def tones(a, b, k):
    """逐頂點漸層：k 為 0..1 陣列"""
    k = np.clip(np.asarray(k, float), 0, 1)[:, None]
    return np.asarray(a, float) * (1 - k) + np.asarray(b, float) * k


def hring(z, hw, yf, yb, p, n=22):
    a = 2 * np.pi * np.arange(n) / n
    ca, sa = np.cos(a), np.sin(a)
    x = np.sign(ca) * np.abs(ca) ** (2 / p) * hw
    yc = max(0.0, -yb)
    f = np.abs(sa) ** (2 / p)
    return np.stack([x, np.where(sa >= 0, -yc - f * (yf - yc), -yc + f * (yb + yc)), np.full(n, z)], 1)


def circ(cx, cz, rx, rz, n, top=9.0, bot=-9.0):
    return [(cx + rx * math.cos(a), cz + min(top, max(bot, rz * math.sin(a)))) for a in np.linspace(0, 2 * math.pi, n + 1)[:-1]]


class Kit:
    def __init__(self, build, loft, sring, decal, ribbon, bvh_of, dz, skin, hair_l, hair_d, hair_t):
        self.b, self.loft, self.sring, self.decal, self.ribbon, self.bvh_of = build, loft, sring, decal, ribbon, bvh_of
        self.dz, self.skin, self.hl, self.hd, self.ht = dz, skin, hair_l, hair_d, hair_t
        self.hat = None                                                     # 戴帽時的帽簷高度：以上的頭髮收進帽子裡

    # ---- 臉
    def face(self, cheek=(244, 170, 168), blush=0.38):
        V, F = self.loft([hring(z + self.dz, *r) for z, *r in HEAD])
        vc = []
        for x, y, z in V:
            ch = blush * math.exp(-(((abs(x) - 0.052) / 0.020) ** 2 + ((z - self.dz - 1.371) / 0.016) ** 2)) * (y < 0)
            vc.append(np.array(self.skin) * (1 - ch) + np.array(cheek) * ch)
        self.b.add((V, F), None, 'head', vcol=vc, ao=0.30)
        self.tree = self.bvh_of((V, F))
        return self.tree

    def fd(self, pts, off, col, mirror=False):
        self.b.add(self.decal(self.tree, pts, [tuple(range(len(pts)))], (0, 1, 0), off, 0.018, 0.018), col, 'head', mirror=mirror, fix=False, ao=0.12)

    def rb(self, pts, w, col, off=0.0030, m=True):
        self.b.add(self.ribbon(self.tree, pts, (0, 1, 0), w, off, 0.007, False), col, 'head', mirror=m, fix=False, ao=0.1)

    def eyes(self, rim, iris, glow, glint, pupil, line, brow, lip, sharp=0.0):
        """虹膜由外圈深色往下漸亮；sharp > 0 眼尾上揚"""
        ex, ez = EX, EZ + self.dz
        fd, rb = self.fd, self.rb
        fd(circ(ex, ez, 0.0230, 0.0215, 16, 0.0150), 0.0012, (250, 248, 251), True)
        fd([(ex - 0.0215, ez + 0.0075), (ex + 0.0215, ez + 0.0075), (ex + 0.0190, ez + 0.0145), (ex - 0.0170, ez + 0.0150)], 0.0016, tuple(0.72 * np.array((250, 248, 251)) + 0.28 * np.array(line)), True)
        fd(circ(ex, ez - 0.001, 0.0155, 0.0200, 16, 0.0150), 0.0020, rim, True)
        fd(circ(ex, ez - 0.0020, 0.0136, 0.0178, 16, 0.0130), 0.0025, iris, True)
        fd(circ(ex, ez - 0.0090, 0.0108, 0.0088, 12), 0.0029, glow, True)
        fd(circ(ex, ez - 0.0125, 0.0070, 0.0045, 8), 0.0033, glint, True)
        fd(circ(ex, ez + 0.0010, 0.0052, 0.0088, 10), 0.0036, pupil, True)
        for sx in (1, -1):
            fd(circ(sx * ex - 0.0055, ez + 0.0070, 0.0046, 0.0052, 8), 0.0042, (255, 255, 255))
            fd(circ(sx * ex + 0.0060, ez - 0.0085, 0.0022, 0.0024, 6), 0.0042, (255, 255, 255))
        s = sharp
        rb([(ex - 0.0245, 0, ez + 0.0030), (ex - 0.0170, 0, ez + 0.0125), (ex - 0.0040, 0, ez + 0.0172), (ex + 0.0100, 0, ez + 0.0165), (ex + 0.0200, 0, ez + 0.0110 + s * 0.4), (ex + 0.0290, 0, ez + 0.0060 + s)],
           lambda t: 0.0022 + 0.0046 * math.sin(math.pi * min(1, 0.10 + t * 0.78)), line, 0.0040)
        rb([(ex + 0.0195, 0, ez + 0.0085), (ex + 0.0265, 0, ez + 0.0015)], lambda t: 0.0036 - 0.0028 * t, line, 0.0040)
        skin_line = tuple(0.62 * np.array(self.skin) + 0.38 * np.array((170, 90, 90)))
        rb([(ex - 0.0160, 0, ez + 0.0215), (ex + 0.0020, 0, ez + 0.0245), (ex + 0.0190, 0, ez + 0.0195)], lambda t: 0.0008 + 0.0011 * math.sin(math.pi * t), skin_line, 0.0022)
        rb([(ex - 0.0100, 0, ez - 0.0220), (ex + 0.0070, 0, ez - 0.0215), (ex + 0.0190, 0, ez - 0.0125)], lambda t: 0.0008 + 0.0014 * t, tuple(0.45 * np.array(line) + 0.55 * np.array(skin_line)))
        rb([(ex - 0.0210, 0, ez + 0.0325 - s), (ex, 0, ez + 0.0375), (ex + 0.0240, 0, ez + 0.0310 + s)], lambda t: 0.0040 - 0.0026 * t, brow)
        mz = 1.349 + self.dz
        rb([(-0.0125, 0, mz + 0.0015), (-0.0050, 0, mz - 0.0008), (0.0, 0, mz), (0.0050, 0, mz - 0.0008), (0.0125, 0, mz + 0.0022)], lambda t: 0.0010 + 0.0014 * math.sin(math.pi * t), lip, m=False)
        rb([(-0.0060, 0, mz - 0.0065), (0.0060, 0, mz - 0.0065)], lambda t: 0.0004 + 0.0014 * math.sin(math.pi * t), tuple(0.75 * np.array(self.skin) + 0.25 * np.array(lip)), 0.0016, m=False)
        nz = 1.374 + self.dz
        fd([(0.0, nz + 0.002), (0.0028, nz - 0.003), (-0.0028, nz - 0.003)], 0.0030, tuple(0.85 * np.array(self.skin) + 0.15 * np.array((170, 90, 80))))

    # ---- 頭髮
    def tuck(self, P):
        if self.hat is None:
            return P
        P = np.array(P, float)
        P[:, :2] *= (1 - 0.24 * smoothstep(self.hat - 0.022, self.hat + 0.008, P[:, 2]))[:, None]
        P[:, 2] = np.minimum(P[:, 2], self.hat + 0.045)
        return P

    def cap(self, n=40):
        """髮殼：從髮旋放射的髮絲溝"""
        gv = 0.5 + 0.5 * np.cos(np.arange(n) * np.pi) * (0.6 + 0.4 * np.sin(np.arange(n) * 1.7))
        cr, cc = [], []
        for i, (z, hw, yf, yb) in enumerate(CAP):
            q = self.sring((0, 0.008, z + self.dz), (1, 0, 0), (0, -1, 0), hw, yf, n, 2.2, 0, yb)
            c = np.array((0, 0.008, z + self.dz))
            cr.append(self.tuck(c + (q - c) * (1 - 0.030 * gv * (i < 6))[:, None]) + (0, 0, 1e-4 * i))
            cc.append(tones(self.hl, self.hd, 0.10 + 0.75 * gv * (0.3 + 0.7 * (i < 6)) + (0.25, 0.18, -0.12, -0.15, 0.05, 0.12, 0.15, 0.2)[i]))
        self.b.add(self.loft(cr, False, True), None, 'head', vcol=np.concatenate(cc), ao=0.30)

    def lock(self, pts, r, k, wf='head', flat=0.5, n=8, m=14, up=(0, 1, 0.05), prof=PROF, tip=0.75):
        """一束頭髮：截面帶髮絲溝，顏色沿長度漸變到髮尾色"""
        us = np.linspace(0, 1, m)
        P = [spline(pts, u) for u in us]
        rings, col = [], []
        for i, q in enumerate(P):
            d = P[min(i + 1, m - 1)] - P[max(i - 1, 0)]
            d = d / np.linalg.norm(d)
            s = np.cross(d, up)
            s /= np.linalg.norm(s)
            u_ = np.cross(s, d)
            a = 2 * np.pi * np.arange(n) / n
            g = 1 - 0.20 * (np.arange(n) % 2)
            rad = r * np.interp(us[i], np.linspace(0, 1, len(prof)), prof)
            rings.append(self.tuck(q + (s * (np.cos(a) * g)[:, None] + u_ * (np.sin(a) * g * flat)[:, None]) * rad) - (0, 0, 1e-4 * i))
            c = tones(self.hl, self.hd, k + 0.62 * (np.arange(n) % 2) - 0.10 * math.sin(us[i] * 9 + k * 7))
            t = tip * smoothstep(0.55, 1.0, us[i])
            col.append(c * (1 - t) + np.array(self.ht) * t)
        self.b.add(self.loft(rings), None, wf, vcol=np.concatenate(col), ao=0.30)

    def bang(self, x, z1, lean, r, k):
        """瀏海：從髮旋貼著額頭彎下來；z1 為髮尾的局部高度"""
        f = lambda x_, off: -off * math.sqrt(max(0.05, 1 - (x_ / 0.120) ** 2))
        d = self.dz
        self.lock([(x * 0.42, -0.034, 1.544 + d), (x * 0.74, f(x * 0.74, 0.088) + 0.004, 1.526 + d), (x * 0.96, f(x * 0.96, 0.110), 1.488 + d), (x + lean * 0.35, f(x, 0.119), 1.448 + d), (x + lean, f(x + lean, 0.114), z1 + d)],
                  r, k, 'head', 0.42, 6, 9, (0, -1, 0.25), BANG, 0.30)


def nose(tree, cast, face_to, skin, wide=1.0, high=1.0, dark=0.10):
    """寫實臉的鼻子：鼻樑到鼻頭連續隆起，鼻翼另外鼓出來。座標為男性角色共用的頭部局部座標（鼻頭在 1.597）。
    回傳 (V, F, 頂點色)"""
    #      z      半寬    隆起    鼻翼
    rows = [(1.652, 0.0060, 0.0015, 0), (1.638, 0.0072, 0.0050, 0), (1.622, 0.0088, 0.0100, 0), (1.608, 0.0112, 0.0155, 0.0010), (1.597, 0.0150, 0.0205, 0.0040),
            (1.589, 0.0168, 0.0205, 0.0062), (1.583, 0.0150, 0.0135, 0.0045), (1.579, 0.0115, 0.0010, 0)]
    ts = np.linspace(-1, 1, 11)
    skin, V, col = np.array(skin, float), [], []
    for z, w, h, al in rows:
        for t in ts:
            x = t * w * wide
            hit = cast(tree, (x, -0.4, z), (0, 1, 0))[0]
            y = -0.104 if hit is None else hit[1]
            V.append((x, y - h * high * (1 - t * t) ** 1.15 - al * math.exp(-((abs(t) - 0.70) / 0.20) ** 2) + 0.0012 * (abs(t) == 1), z))
            low = smoothstep(1.592, 1.582, z) if z < 1.592 else 0.0
            tip = math.exp(-(((z - 1.597) / 0.010) ** 2 + (t / 0.45) ** 2))
            col.append(skin * (1 - dark * low) * (1 - 0.05 * (abs(t) > 0.6) * (z < 1.61)) + np.array((6, 0, -4)) * tip)
    n = len(ts)
    F = [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j) for i in range(len(rows) - 1) for j in range(n - 1)]
    V = np.array(V)
    return V, face_to(V, F, (0, -1, 0))[1], col
