"""蓮華古城競技場：讀取 src/layout.json，程式化建出石造神廟遺跡 -> 頂點色烘焙 AO -> GLB
用法:
  blender -b -P blender/arena.py                         建模並輸出 assets/arena.blend、assets/arena.glb
  blender -b -P blender/arena.py -- preview <目錄> <視角...>   開啟 .blend 算圖
  blender -b -P blender/arena.py -- check                 檢查可見模型與碰撞資料的誤差

建模時一律使用 three.js 座標 (x, y 向上, z)，最後才轉成 Blender 座標 (x, -z, y)。
"""
import json
import math
import os
import struct
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import rigkit as rk

ROOT = os.path.dirname(HERE)
BLEND = os.path.join(ROOT, 'assets', 'arena.blend')
GLB = os.path.join(ROOT, 'assets', 'arena.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
MODE = ARGS[0] if ARGS else 'build'
LAYOUT = json.load(open(os.path.join(ROOT, 'src', 'layout.json'), encoding='utf-8'))
BOXES, CYLS, DOORS = LAYOUT['boxes'], LAYOUT['cylinders'], LAYOUT['doors']
rng = np.random.default_rng(20261223)
T0 = time.time()
UP = np.array([0., 1., 0.])


def log(*a):
    print('[arena %.1fs]' % (time.time() - T0), *a, flush=True)


# ============================================================ 顏色
def C(r, g, b):
    return np.array(rk.srgb(r, g, b)[:3])


def mix(a, b, t):
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


PAL = {
    'sand': ([C(134, 146, 132), C(122, 137, 125), C(148, 156, 138), C(110, 126, 116), C(140, 146, 128)], [.3, .27, .17, .16, .10]),   # 主牆：灰綠巨石
    'tan': ([C(186, 152, 108), C(172, 138, 96), C(198, 166, 122), C(160, 128, 88)], [.34, .28, .2, .18]),                               # 點綴：暖金砂岩
    'crate': ([C(156, 112, 82), C(144, 102, 74), C(168, 122, 90)], [.4, .35, .25]),                                                     # 紅褐雕花石箱
    'floor': ([C(156, 146, 118), C(146, 138, 112), C(168, 154, 124), C(132, 128, 108), C(166, 142, 106)], [.30, .26, .16, .14, .14]),
    'cap': ([C(156, 164, 144), C(146, 156, 137), C(166, 170, 148)], [.42, .36, .22]),
    'plinth': ([C(92, 106, 97), C(84, 98, 90), C(102, 114, 102)], [.4, .35, .25]),
    'terra': ([C(172, 138, 96), C(158, 124, 86), C(184, 150, 108)], [.4, .35, .25]),
    'pink': ([C(176, 144, 104), C(164, 134, 98), C(150, 138, 110)], [.4, .35, .25]),
    'teal': ([C(58, 108, 96), C(48, 96, 86), C(72, 120, 108)], [.4, .35, .25]),
    'kerb': ([C(150, 148, 126), C(138, 140, 120), C(162, 150, 118)], [.42, .36, .22]),
    'rock': ([C(84, 96, 86), C(72, 86, 78), C(98, 108, 94)], [.4, .35, .25]),
}
DARK = C(32, 42, 40)
DIRT = C(142, 116, 76)
MOSS = C(78, 108, 48)
GOLD = C(60, 178, 152)                              # 銅綠青銅
GLASS = C(116, 224, 232)                            # 發光淺藍玻璃
LEAFS = [C(48, 92, 38), C(68, 116, 46), C(36, 76, 38), C(96, 132, 52)]
ROOT, ROOT_D = C(136, 124, 64), C(88, 82, 46)
PETAL_LIGHT = C(150, 156, 136)
CARVE = (C(72, 86, 78), C(132, 142, 124))           # 淺浮雕與牆面同色
CARVE2 = (C(138, 100, 64), C(196, 158, 110))
INLAY = (C(118, 118, 102), C(152, 146, 120))        # 地面：磨損的灰石與砂岩浮雕
INLAY2 = (C(146, 124, 88), C(176, 152, 114))
INLAY_BG, INLAY_TEAL, INLAY_GOLD = C(96, 100, 86), C(72, 126, 114), C(162, 136, 98)


def tone(p='sand', v=.06):
    cols, w = PAL[p]
    c = cols[rng.choice(len(cols), p=w)] * (1 + rng.normal(0, v))
    return np.clip(c * (1 + rng.normal(0, .02, 3)), 0, 1)


# ============================================================ 數值雜訊
def vnoise(p, seed=0):
    """三線性值雜訊，輸出約 -1..1"""
    p = np.asarray(p, float)
    i = np.floor(p).astype(np.int64)
    f = p - i
    f = f * f * (3 - 2 * f)

    def h(a, b, c):
        n = (a * 374761393 + b * 668265263 + c * 2147483647 + seed * 974634777) & 0xffffffff
        n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
        n = (n ^ (n >> 16)) & 0xffffffff
        return n / 0xffffffff * 2 - 1
    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                r = r + w * h(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz)
    return r


def fbm(p, seed=0):
    return vnoise(p, seed) * .6 + vnoise(np.asarray(p) * 2.1, seed + 7) * .3 + vnoise(np.asarray(p) * 4.3, seed + 13) * .15


# ============================================================ 幾何容器
class Geo:
    """收集頂點、面（四邊形，三角形末位 -1）、線性頂點色、髒污權重、是否為封閉實體"""

    def __init__(self):
        self.V, self.F, self.K, self.D, self.S = [], [], [], [], []
        self.n = 0

    def add(self, v, f, c, solid=False, dirt=1.0, out=None):
        v = np.asarray(v, float)
        f = np.asarray(f, int)
        if f.shape[1] == 3:
            f = np.hstack([f, np.full((len(f), 1), -1)])
        if out is not None:                       # 依指定朝外方向修正面的繞向
            nn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
            tri = f[:, 3] < 0
            q = ~tri
            nn[q] += np.cross(v[f[q, 2]] - v[f[q, 0]], v[f[q, 3]] - v[f[q, 0]])
            bad = (nn * out).sum(1) < 0
            g = f.copy()
            g[bad & tri] = f[bad & tri][:, [0, 2, 1, 3]]
            g[bad & q] = f[bad & q][:, [0, 3, 2, 1]]
            f = g
        c = np.asarray(c, float)
        if c.ndim == 1:
            c = np.tile(c, (len(v), 1))
        self.V.append(v)
        self.F.append(np.where(f >= 0, f + self.n, -1))
        self.K.append(c)
        self.D.append(np.full(len(v), float(dirt)))
        self.S.append(np.full(len(f), bool(solid)))
        self.n += len(v)

    def arrays(self):
        return (np.concatenate(self.V), np.concatenate(self.F), np.concatenate(self.K),
                np.concatenate(self.D), np.concatenate(self.S))

    def tris(self):
        F = np.concatenate(self.F)
        return int((F[:, 3] >= 0).sum() + len(F))


class Fr:
    """平面座標框：a 沿 u、b 沿 v、h 沿法線 n = u×v"""

    def __init__(self, o, u, v):
        self.o, self.u, self.v = (np.asarray(k, float) for k in (o, u, v))
        self.n = np.cross(self.u, self.v)

    def __call__(self, a, b, h):
        a, b, h = np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float), np.asarray(h, float))
        return self.o + a[..., None] * self.u + b[..., None] * self.v + h[..., None] * self.n

    def turn(self, ang, a=0, b=0):
        """以 (a,b) 為新原點並旋轉：新的 v 軸指向 ang（0 = 原 v 方向，順時針為正）"""
        s, c = math.sin(ang), math.cos(ang)
        return Fr(self(a, b, 0), self.u * c - self.v * s, self.u * s + self.v * c)


def floor_frame(x, y, z):
    return Fr((x, y, z), (1, 0, 0), (0, 0, -1))


def wall_frame(p, n):
    n = np.asarray(n, float)
    return Fr(p, np.cross(UP, n), UP)


# ============================================================ 基本形：倒角石塊
def _block_template():
    cs = [np.array((x, y, z)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    idx = {tuple(c): i for i, c in enumerate(cs)}
    corner, axis, quads, tris, part = [], [], [], [], []

    def face(vs, kind):
        p = np.array([cs[c] * np.where(np.arange(3) == a, 1, .8) for c, a in vs])
        nn = np.cross(p[1] - p[0], p[2] - p[0])
        if nn @ p.mean(0) < 0:
            vs = vs[::-1]
        b = len(corner)
        for c, a in vs:
            corner.append(c), axis.append(a), part.append(kind)
        (quads if len(vs) == 4 else tris).append([b + k for k in range(len(vs))])
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        for s in (-1, 1):
            vs = []
            for sb, sc in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                k = [0, 0, 0]
                k[a], k[b], k[c] = s, sb, sc
                vs.append((idx[tuple(k)], a))
            face(vs, 0)
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        for sa in (-1, 1):
            for sb in (-1, 1):
                k0, k1 = [0, 0, 0], [0, 0, 0]
                k0[a], k0[b], k0[c] = sa, sb, -1
                k1[a], k1[b], k1[c] = sa, sb, 1
                i0, i1 = idx[tuple(k0)], idx[tuple(k1)]
                face([(i0, a), (i1, a), (i1, b), (i0, b)], 1)
    for i in range(8):
        face([(i, 0), (i, 1), (i, 2)], 2)
    f = np.array([q for q in quads] + [t + [-1] for t in tris])
    return np.array(cs, float), np.array(corner), np.array(axis), np.array(part), f


BC, BI, BA, BP, BF = _block_template()
BS = BC[BI]
BM = 1.0 - np.eye(3)[BA]
EDGE_GAIN = np.array([1.0, 1.13, 1.17])          # 倒角稍亮，像磨損的石邊


def block(g, lo, hi, col, b=.03, chip=0.0, wob=.004, rot=0.0, mapf=None, solid=True, dirt=1.0, tilt=None, cracks=None):
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    h, ctr = (hi - lo) / 2, (hi + lo) / 2
    bev = b * rng.uniform(.8, 1.25, 8)
    if chip:                                     # 隨機缺角
        k = (rng.random(8) < chip) & (BC[:, 1] > 0)   # 只缺上緣角，避免石縫透光
        bev = np.where(k, b * rng.uniform(2.2, 4.0, 8), bev)
    bev = np.minimum(np.minimum(bev, .105), .42 * h.min())
    p = BS * (h - bev[BI][:, None] * BM)
    if wob:
        p = p + rng.uniform(-wob, wob, (8, 3))[BI]
    if rot:
        s, c = math.sin(rot), math.cos(rot)
        p = np.stack([p[:, 0] * c + p[:, 2] * s, p[:, 1], -p[:, 0] * s + p[:, 2] * c], 1)
    if tilt is not None:
        p = p + np.stack([0 * p[:, 0], p[:, 0] * tilt[0] + p[:, 2] * tilt[1], 0 * p[:, 0]], 1)
    p = p + ctr
    if mapf is not None:
        p = mapf(p)
    k = np.asarray(col) * EDGE_GAIN[BP][:, None] * rng.uniform(.965, 1.035, len(p))[:, None]
    g.add(p, BF, np.clip(k, 0, 1), solid=solid, dirt=dirt)
    if cracks is not None:                       # 指定軸向的正反面各自可能出現裂痕
        for s in (0, 1):
            if rng.random() < .22:
                q = p[BF[cracks * 2 + s]]
                nn = np.zeros(3)
                nn[cracks] = 2 * s - 1
                L = min(np.ptp(q[:, 1]), np.ptp(q[:, 2 - cracks]))
                crack(g, wall_frame(q.mean(0), nn), rng.uniform(-.15, .15), -L * .5, rng.uniform(-.6, .6), L * rng.uniform(.6, 1.0), h=.004, w=.02)


def core(g, lo, hi, inset=.05, bottom=0.0):
    """牆內暗色填充體：避免縫隙透光，並讓內側隱藏面可被剔除"""
    lo, hi = np.asarray(lo, float) + inset, np.asarray(hi, float) - inset
    lo[1] = lo[1] - inset - bottom
    box(g, lo, hi, DARK)


BOXF = np.array([[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]])


def box(g, lo, hi, col, solid=True, skip=(), rot=0.0, taper=1.0, dirt=1.0):
    """無倒角方塊（遠景與內部填充用）；taper 為頂面縮放"""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    h, ctr = (hi - lo) / 2, (hi + lo) / 2
    p = BC * h
    p[:, [0, 2]] *= np.where(p[:, 1:2] > 0, taper, 1)
    if rot:
        s, c = math.sin(rot), math.cos(rot)
        p = np.stack([p[:, 0] * c + p[:, 2] * s, p[:, 1], -p[:, 0] * s + p[:, 2] * c], 1)
    p = p + ctr
    f = np.array([q for i, q in enumerate(BOXF) if i not in skip])
    v = p[f.ravel()]
    nf = np.arange(len(v)).reshape(-1, 4)
    fc = (v.reshape(-1, 4, 3).mean(1) - ctr)
    g.add(v, nf, col, solid=solid, dirt=dirt, out=fc if not len(skip) or True else None)


# ============================================================ 基本形：車削、管、浮雕
def lathe(g, cx, cz, prof, n=16, rot=0.0, solid=False, dirt=1.0, cap=None, vary=.04, rx=1.0):
    """prof: [(r, y, 顏色)]，由下往上，外側朝外"""
    ph = rot + np.arange(n) * 2 * math.pi / n
    ph1 = ph + 2 * math.pi / n
    fv = 1 + rng.normal(0, vary, n)
    for (r0, y0, c0), (r1, y1, c1) in zip(prof, prof[1:]):
        if abs(r0 - r1) < 1e-6 and abs(y0 - y1) < 1e-6:
            continue
        v = np.stack([np.stack([cx + r * np.cos(p) * rx, np.full(n, y), cz + r * np.sin(p)], 1)
                      for r, y, p in ((r0, y0, ph), (r1, y1, ph), (r1, y1, ph1), (r0, y0, ph1))], 1)
        k = np.stack([np.outer(fv, c) for c in (c0, c1, c1, c0)], 1)
        g.add(v.reshape(-1, 3), np.arange(4 * n).reshape(-1, 4), np.clip(k.reshape(-1, 3), 0, 1), solid=solid, dirt=dirt)
    if cap is not None:
        r, y, _ = prof[-1]
        rim = np.stack([cx + r * np.cos(ph) * rx, np.full(n, y), cz + r * np.sin(ph)], 1)
        v = np.vstack([rim, [[cx, y + cap, cz]]])
        f = [[i, (i + 1) % n, n] for i in range(n)]
        g.add(v, f, prof[-1][2], solid=solid, dirt=dirt, out=UP)


def tube(g, pts, rad, col, n=5, dirt=1.0, col1=None):
    pts = np.asarray(pts, float)
    m = len(pts)
    rad = np.broadcast_to(np.asarray(rad, float), (m,))
    t = np.gradient(pts, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    ref = np.where(np.abs(t[:, 1:2]) > .9, np.array([[1., 0, 0]]), np.array([[0., 1, 0]]))
    a = np.cross(t, ref)
    a /= np.linalg.norm(a, axis=1, keepdims=True) + 1e-9
    b = np.cross(t, a)
    ph = np.arange(n) * 2 * math.pi / n
    v = (pts[:, None] + rad[:, None, None] * (np.cos(ph)[None, :, None] * a[:, None] + np.sin(ph)[None, :, None] * b[:, None]))
    f = [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(m - 1) for j in range(n)]
    mid = (v[:-1] + v[1:]).mean(1)
    fc = np.repeat((pts[:-1] + pts[1:]) / 2, n, 0)
    vv = v.reshape(-1, 3)
    out = vv[np.array(f)].mean(1) - fc
    k = np.repeat(np.linspace(0, 1, m), n)[:, None]
    g.add(vv, f, mix(np.asarray(col), np.asarray(col if col1 is None else col1), k), dirt=dirt, out=out)


SHAPES = {3: ([0, .42, .76, 1], [.6, 1.0, .68, 0], [.6, 1, .85, .45]),
          2: ([0, .46, 1], [.62, 1.0, 0], [.65, 1, .3]),
          4: ([0, .22, .46, .76, 1], [.5, .88, 1.0, .60, 0], [.55, .95, 1, .8, .45])}


def petal(g, mp, L, W, h, c0, c1, edge=None, seg=3, b0=0.0, skirt=True, hb=0.0, back=False, dirt=.6, out=None, narrow=None, flat=False):
    """蓮花瓣浮雕。mp(a, b, h)：a 橫向、b 縱向、h 高出表面"""
    t, w, r = (np.array(k, float) for k in SHAPES[seg])
    if narrow is not None:
        w[0] = narrow
    w = w * W / 2
    hr = hb + (h - hb) * r
    he = hb + (h - hb) * r * (0 if flat else .5)     # flat：邊緣貼底，省去側裙
    skirt = skirt and not flat
    b = b0 + t * L
    m = seg + 1
    cen, lft, rgt = mp(0 * b, b, hr), mp(-w[:-1], b[:-1], he[:-1]), mp(w[:-1], b[:-1], he[:-1])
    v = [cen, lft, rgt]
    c0, c1 = np.asarray(c0), np.asarray(c1)
    edge = np.clip(mix(c1, 1, .25), 0, 1) if edge is None else edge
    kc = mix(c0, c1, t[:, None])
    ke = mix(kc[:-1], edge, .55)
    k = [kc, ke, ke]
    T, Li, Ri = seg, m, m + seg
    f = []
    for i in range(seg - 1):
        f += [[i, i + 1, Li + i + 1, Li + i], [i, Ri + i, Ri + i + 1, i + 1]]
    f += [[seg - 1, T, Li + seg - 1, -1], [seg - 1, Ri + seg - 1, T, -1]]
    nf = len(f)
    if skirt:
        sk = .35 * he[:-1] + .002
        tipv = mp(0, b[-1] + .3 * hr[-1], hb * 0)
        v += [mp(-w[:-1] - sk, b[:-1], 0 * sk), mp(w[:-1] + sk, b[:-1], 0 * sk), tipv.reshape(1, 3)]
        k += [ke * .62, ke * .62, kc[-1:] * .62]
        Ls = m + 2 * seg
        Rs, Ts = Ls + seg, Ls + 2 * seg
        for i in range(seg - 1):
            f += [[Li + i, Li + i + 1, Ls + i + 1, Ls + i], [Ri + i, Rs + i, Rs + i + 1, Ri + i + 1]]
        f += [[Li + seg - 1, T, Ts, Ls + seg - 1], [Ri + seg - 1, Rs + seg - 1, Ts, T]]
    v = np.vstack(v)
    f = np.array(f)
    if out is None:
        e = np.array([0., 0.])
        nrm = (mp(0, b0 + L * .5, h + .01) - mp(0, b0 + L * .5, h)).reshape(3) * 100
        out = nrm
    g.add(v, f, np.clip(np.vstack(k), 0, 1), dirt=dirt, out=out)
    if back:
        n0 = m + 2 * seg
        g.add(v[:n0], np.array(f[:nf]), np.clip(np.vstack(k)[:n0] * .85, 0, 1), dirt=dirt, out=-np.asarray(out))


def ring(g, fr, r0, r1, h, n, col, b=.012, a0=0.0, a1=2 * math.pi, base=0.0, inner=True, outer=True, dirt=.6, col_in=None, ends=False):
    """平面凸起圓環（或弧段）"""
    ph = np.linspace(a0, a1, n + 1)
    s, c = np.sin(ph), np.cos(ph)

    def rim(r, hh):
        return fr(r * s, r * c, np.full(n + 1, hh))
    rows = []
    if inner:
        rows.append((rim(r0, base), rim(r0 + b, h), np.asarray(col) * .8, col))
    rows.append((rim(r0 + (b if inner else 0), h), rim(r1 - (b if outer else 0), h), col if col_in is None else col_in, col))
    if outer:
        rows.append((rim(r1 - b, h), rim(r1, base), col, np.asarray(col) * .8))
    for p, q, kp, kq in rows:
        v = np.vstack([p, q])
        f = [[i, i + 1, n + 2 + i, n + 1 + i] for i in range(n)]
        g.add(v, f, np.vstack([np.tile(kp, (n + 1, 1)), np.tile(kq, (n + 1, 1))]), dirt=dirt, out=fr.n)
    if ends:
        for i, sg in ((0, -1), (n, 1)):
            t = fr(c[i], -s[i], 0) - fr.o
            v = np.vstack([rim(r0, base)[i], rim(r0 + b, h)[i], rim(r1 - b, h)[i], rim(r1, base)[i]])
            g.add(v, [[0, 1, 2, 3]], np.asarray(col) * .85, dirt=dirt, out=t * sg)


def disc(g, fr, r, h, n, col, base=None, b=.012, col_c=None, dirt=.6, dome=0.0):
    ph = np.arange(n) * 2 * math.pi / n
    top = fr(r * np.sin(ph) * 1, r * np.cos(ph), np.full(n, h)) if base is None else fr((r - b) * np.sin(ph), (r - b) * np.cos(ph), np.full(n, h))
    v = np.vstack([top, fr(0, 0, h + dome).reshape(1, 3)])
    k = np.vstack([np.tile(col, (n, 1)), [col if col_c is None else col_c]])
    g.add(v, [[i, (i + 1) % n, n] for i in range(n)], k, dirt=dirt, out=fr.n)
    if base is not None:
        low = fr(r * np.sin(ph), r * np.cos(ph), np.full(n, base))
        g.add(np.vstack([top, low]), [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)],
              np.vstack([np.tile(col, (n, 1)), np.tile(np.asarray(col) * .75, (n, 1))]), dirt=dirt, out=fr.n + 0)


def stud(g, fr, a, b, r, h, col, n=6, base=0.0, dirt=.3):
    ph = np.arange(n) * 2 * math.pi / n
    v = np.vstack([fr(a + r * np.sin(ph), b + r * np.cos(ph), np.full(n, base)), fr(a, b, h).reshape(1, 3)])
    g.add(v, [[i, (i + 1) % n, n] for i in range(n)], np.vstack([np.tile(np.asarray(col) * .8, (n, 1)), [np.clip(np.asarray(col) * 1.15, 0, 1)]]), dirt=dirt, out=fr.n)


def petal_ring(g, fr, n, r0, r1, W, h, c0, c1, phase=0.0, seg=3, hb=0.0, edge=None, arc=None, skirt=True, flat=False):
    for i in range(n):
        a = phase + 2 * math.pi * i / n
        if arc and not arc[0] <= (a % (2 * math.pi)) <= arc[1]:
            continue
        v = 1 + rng.normal(0, .035)
        petal(g, fr.turn(a), r1 - r0, W, h, np.asarray(c0) * v, np.asarray(c1) * v, b0=r0, seg=seg, hb=hb, edge=edge, skirt=skirt, flat=flat)


def medallion(g, fr, R, h=.05, scheme=0, small=None):
    """牆面蓮花浮雕；小尺寸用簡化版"""
    small = R < .5 if small is None else small
    tan = scheme % 3 == 2
    bg = C(118, 86, 56) if tan else C(82, 95, 86)
    p0, p1 = CARVE2 if tan else CARVE
    if small:
        disc(g, fr, R * .95, .012, 10, bg, dirt=.4)
        ring(g, fr, R * .84, R, h * .8, 10, tone('cap'), b=.02, inner=False)
        petal_ring(g, fr, 8, R * .12, R * .82, R * .56, h, p0, p1, hb=.014, seg=2, flat=True)
        stud(g, fr, 0, 0, R * .2, h * 1.1, GOLD * .85, n=6, base=h * .4)
        return
    disc(g, fr, R * .93, .012, 16, bg, dirt=.4)
    ring(g, fr, R * .86, R, h * .85, 16, tone('tan' if tan else 'cap'), b=.02, inner=False)
    petal_ring(g, fr, 12, R * .36, R * .85, R * .40, h * .8, p0, p1, hb=.014, flat=True)
    petal_ring(g, fr, 8, R * .13, R * .54, R * .36, h * 1.1, mix(p0, p1, .3), p1 * 1.08, phase=.2, hb=h * .5, seg=2, flat=True)
    disc(g, fr, R * .17, h * 1.15, 8, GOLD * .85, base=h * .4, b=.02, dome=h * .2)


def fan_relief(g, fr, W, H, h=.045, pal='crate'):
    """扇形蓮瓣浮雕（參考據點石箱）：由底部中央向上展開"""
    c = tone(pal)
    n, R = 7, min(H * .92, W * .5)
    for k in (0, 1):                               # 外圈在下、內圈在上
        for i in range(n - k):
            t = (i + .5 * k) / (n - 1) * 2 - 1
            ang = t * 1.36
            L = R * (.98 - .10 * abs(t)) * (1 - .36 * k)
            petal(g, fr.turn(ang, 0, .02), L, R * .44, h * (.75 + .25 * k), c * .66, np.clip(c * 1.22, 0, 1), seg=3, b0=.04, hb=.012 + .012 * k, flat=True, narrow=.25, out=fr.n)
    stud(g, fr, 0, .05, R * .16, h * 1.1, c * 1.1, n=6, base=.02)


def strip(g, fr, P, Q, h, base, col, b=.02, dirt=.4):
    """沿折線的凸起框條：P 外緣、Q 內緣（同點數）"""
    P, Q = np.asarray(P, float), np.asarray(Q, float)
    d = Q - P
    d = d / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-9) * b
    m = len(P)
    rows = [(fr(P[:, 0], P[:, 1], base), .7), (fr((P + d)[:, 0], (P + d)[:, 1], h), 1.1), (fr((Q - d)[:, 0], (Q - d)[:, 1], h), 1.0), (fr(Q[:, 0], Q[:, 1], base), .6)]
    for (u, ku), (v, kv) in zip(rows, rows[1:]):
        g.add(np.vstack([u, v]), [[i, i + 1, m + i + 1, m + i] for i in range(m - 1)], np.clip(np.vstack([np.tile(np.asarray(col) * ku, (m, 1)), np.tile(np.asarray(col) * kv, (m, 1))]), 0, 1), dirt=dirt, out=fr.n)


def ogee(w, y0, y1, tip, n=5):
    """尖拱輪廓：左下 -> 尖頂 -> 右下"""
    t = np.linspace(0, 1, n + 1)[1:]
    x = w * (1 - t ** 1.6)
    y = y1 + (tip - y1) * (.62 * np.sin(t * math.pi / 2) + .38 * t ** 3)
    left = np.vstack([[[-w, y0], [-w, y1]], np.stack([-x, y], 1)])
    return np.vstack([left, (left * [-1, 1])[::-1][1:]])


def petal_band(g, fr, a0, a1, b0, H, pitch, h, c0, c1, down=False, seg=2, flat=True, hb=.012):
    """水平排列的蓮瓣飾帶"""
    n = max(1, round((a1 - a0) / pitch))
    p = (a1 - a0) / n
    for i in range(n):
        f = Fr(fr(a0 + (i + .5) * p, b0 + (H if down else 0), 0), fr.u * (-1 if down else 1), fr.v * (-1 if down else 1))
        v = 1 + rng.normal(0, .04)
        petal(g, f, H, p * .98, h, np.asarray(c0) * v, np.asarray(c1) * v, seg=seg, narrow=.92, flat=flat, hb=hb)


def crack(g, fr, a, b, ang, L, h=.003, w=.016):
    n = int(rng.integers(3, 6))
    t = np.linspace(0, 1, n + 1)
    off = np.cumsum(rng.uniform(-1, 1, n + 1)) * L * .07
    hw = w / 2 * np.sin(np.pi * np.clip(t * .92 + .05, 0, 1)) ** .7
    d, s = np.array([math.sin(ang), math.cos(ang)]), np.array([math.cos(ang), -math.sin(ang)])
    c = np.array([a, b]) + (t * L)[:, None] * d + off[:, None] * s
    l, r = c - hw[:, None] * s, c + hw[:, None] * s
    v = np.vstack([fr(l[:, 0], l[:, 1], h), fr(r[:, 0], r[:, 1], h)])
    g.add(v, [[i, i + 1, n + 2 + i, n + 1 + i] for i in range(n)], DARK * .7, dirt=0, out=fr.n)


# ============================================================ 植物
class Green:
    """葉片、草、苔蘚（雙面材質）"""

    def __init__(self):
        self.g = Geo()

    def leaves(self, p, d, n, s, col, wide=.42):
        p, d, n = (np.atleast_2d(np.asarray(k, float)) for k in (p, d, n))
        s = np.broadcast_to(np.asarray(s, float), (len(p),))[:, None]
        d = d / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-9)
        sd = np.cross(d, n)
        sd /= np.linalg.norm(sd, axis=1, keepdims=True) + 1e-9
        up = np.cross(sd, d)
        v = np.stack([p, p + d * s * .42 + sd * s * wide + up * s * .10, p + d * s - up * s * .06, p + d * s * .42 - sd * s * wide + up * s * .10], 1)
        col = np.atleast_2d(col)
        k = np.stack([col * .62, col * 1.0, np.clip(col * 1.28, 0, 1), col * .95], 1)
        m = len(p)
        f = np.concatenate([np.arange(m)[:, None] * 4 + [0, 1, 2], np.arange(m)[:, None] * 4 + [0, 2, 3]])
        self.g.add(v.reshape(-1, 3), f, k.reshape(-1, 3), dirt=0)

    def pick(self, n, base=None):
        w = np.array([.34, .28, .24, .14]) if base is None else base
        c = np.array(LEAFS)[rng.choice(4, n, p=w)]
        return c * rng.uniform(.82, 1.2, (n, 1))

    def strand(self, pts, n, size=.17, step=.15, stem=True):
        """沿折線長葉；n 為表面法線"""
        pts = np.asarray(pts, float)
        n = np.asarray(n, float)
        seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
        s = np.concatenate([[0], np.cumsum(seg)])
        if stem and s[-1] > .75:
            t = np.gradient(pts, axis=0)
            side = np.cross(t, n)
            side /= np.linalg.norm(side, axis=1, keepdims=True) + 1e-9
            w = np.linspace(.011, .004, len(pts))[:, None]
            v = np.vstack([pts - side * w, pts + side * w])
            m = len(pts)
            self.g.add(v, [[i, i + 1, m + i + 1, m + i] for i in range(m - 1)], C(86, 74, 44), dirt=0)
        k = np.arange(step * .5, s[-1], step) + rng.uniform(-.02, .02, len(np.arange(step * .5, s[-1], step)))
        k = np.clip(k, 0, s[-1])
        p = np.stack([np.interp(k, s, pts[:, i]) for i in range(3)], 1)
        i = np.clip(np.searchsorted(s, k) - 1, 0, len(seg) - 1)
        t = np.diff(pts, axis=0)[i] / seg[i][:, None]
        nn = np.broadcast_to(n, pts.shape)[i] if n.ndim > 1 else np.tile(n, (len(k), 1))
        side = np.cross(t, nn)
        sg = np.where(np.arange(len(k)) % 2, 1., -1.)[:, None]
        d = t * rng.uniform(.25, .9, (len(k), 1)) + side * sg * rng.uniform(.6, 1.1, (len(k), 1)) + np.array([0, -.35, 0])
        d += nn * rng.uniform(-.05, .22, (len(k), 1))
        sz = size * rng.uniform(.7, 1.25, len(k)) * (1 - .45 * k / s[-1])
        self.leaves(p + nn * .008, d, nn, sz, self.pick(len(k)))

    def hang(self, p, n, L, size=.17, step=.15, over=.18, gap=.045):
        """由頂面邊緣垂下的藤：p 為邊緣點，n 為牆面外法線"""
        p, n = np.asarray(p, float), np.asarray(n, float)
        u = np.cross(UP, n)
        pts = []
        if over:
            pts += [p - n * over + UP * .015, p - n * .01 + UP * .025]
        pts.append(p + n * (gap + .012) - UP * .03)
        m = max(2, int(L / .55))
        a = np.cumsum(rng.normal(0, .035, m))
        for i in range(m):
            pts.append(p + n * gap + u * a[i] - UP * (L * (i + 1) / m))
        ns = [UP] * (2 if over else 0) + [n] * (m + 1)
        self.strand(pts, np.array(ns, float), size, step)

    def curtain(self, p0, p1, n, L0, L1, count, **kw):
        for t in np.sort(rng.random(count)):
            self.hang(mix(np.asarray(p0, float), np.asarray(p1, float), t), n, rng.uniform(L0, L1), **kw)

    def tuft(self, p, s=.2, n=6, dry=.3):
        p = np.asarray(p, float)
        n = max(3, n - 1)
        a = rng.uniform(0, 2 * math.pi, n)
        d = np.stack([np.cos(a), 0 * a, np.sin(a)], 1)
        w = np.stack([-np.sin(a), 0 * a, np.cos(a)], 1) * (s * .10)
        L = s * rng.uniform(.6, 1.25, n)[:, None]
        base = p + d * s * .10
        tip = base + d * L * rng.uniform(.25, .7, (n, 1)) + UP * L
        c = np.where(rng.random((n, 1)) < dry, C(176, 164, 84), C(112, 142, 58)) * rng.uniform(.8, 1.15, (n, 1))
        v = np.stack([base - w, base + w, tip], 1).reshape(-1, 3)
        k = np.stack([c * .5, c * .5, np.clip(c * 1.25, 0, 1)], 1).reshape(-1, 3)
        self.g.add(v, np.arange(3 * n).reshape(-1, 3), k, dirt=0)

    def lawn(self, p, s=.24, n=9, dry=.12, spread=.10):
        """草叢：每片葉子兩段彎曲，一叢高低錯落"""
        p = np.asarray(p, float)
        a = rng.uniform(0, 2 * math.pi, n)
        d = np.stack([np.cos(a), 0 * a, np.sin(a)], 1)
        w = np.stack([-np.sin(a), 0 * a, np.cos(a)], 1) * rng.uniform(.006, .011, (n, 1))
        L = s * rng.uniform(.45, 1.2, (n, 1))
        base = p + d * spread * np.sqrt(rng.random((n, 1)))
        lean = rng.uniform(.10, .42, (n, 1))
        mid, tip = base + d * L * lean * .3 + UP * L * .62, base + d * L * lean + UP * L
        c = np.where(rng.random((n, 1)) < dry, C(184, 170, 92), mix(C(92, 130, 52), C(134, 158, 70), rng.random((n, 1)))) * rng.uniform(.85, 1.12, (n, 1))
        v = np.stack([base - w, base + w, mid + w * .8, mid - w * .8, tip], 1).reshape(-1, 3)
        k = np.stack([c * .45, c * .45, c * .95, c * .95, np.clip(c * 1.3, 0, 1)], 1).reshape(-1, 3)
        q = np.arange(n)[:, None] * 5
        self.g.add(v, np.vstack([q + [0, 1, 2, 3], q + [3, 2, 4, -1]]), k, dirt=0)

    def moss(self, p, r=.12, h=.022, n=6, nrm=UP):
        a = np.sort(rng.uniform(0, 2 * math.pi, n)) * .3 + np.arange(n) * 2 * math.pi / n * .7 + rng.uniform(0, 6)
        rr = r * rng.uniform(.65, 1.2, n)
        fr = floor_frame(*p) if nrm is UP else wall_frame(p, nrm)
        v = np.vstack([fr(rr * np.cos(a), rr * np.sin(a), np.full(n, .001)), fr(0, 0, h).reshape(1, 3)])
        o = np.argsort(np.arctan2(np.sin(a), np.cos(a)))
        c = mix(C(104, 124, 50), C(138, 150, 66), rng.random())
        f = [[o[i], o[(i + 1) % n], n] for i in range(n)]
        self.g.add(v, f, np.vstack([np.tile(c * .75, (n, 1)), [c * 1.1]]), dirt=0, out=fr.n)

    def drape(self, p0, p1, n, drop, dens=22):
        """牆頂厚藤叢：葉片由頂面翻過牆緣成片垂下"""
        p0, p1, n = (np.asarray(k, float) for k in (p0, p1, n))
        L = np.linalg.norm(p1 - p0)
        m = max(4, int(L * dens))
        t, k = rng.random(m), rng.random(m) ** 1.3
        env = np.interp(t, [0, .2, .45, .7, 1], rng.uniform(.35, 1, 5)) * drop
        q = p0 + (p1 - p0) * t[:, None]
        y = np.where(rng.random(m) < .3, -1, k)              # -1：留在頂面
        top = y < 0
        pos = q - UP * (np.where(top, 0, y) * env)[:, None] + n * np.where(top, -rng.uniform(0, .35, m), .025 + .03 * rng.random(m))[:, None] + UP * np.where(top, .03, 0)[:, None]
        u = np.cross(UP, n)
        d = np.where(top[:, None], n * .8 + UP * .25, -UP + n * .18) + u * rng.uniform(-.7, .7, (m, 1))
        nn = np.where(top[:, None], UP + n * .2, n + UP * .25)
        self.leaves(pos, d, nn, rng.uniform(.20, .36, m), self.pick(m) * np.where(top, 1.12, 1 - .25 * k)[:, None])
        for _ in range(rng.poisson(L * .5)):
            self.blossom(p0 + (p1 - p0) * rng.random() + n * .09 - UP * rng.uniform(0, drop * .4), n, rng.uniform(.07, .11))

    def blossom(self, p, n, r=.07, white=False):
        """紅粉色藤花；white 為石縫小白花"""
        fr = wall_frame(p, n) if abs(np.dot(n, UP)) < .9 else floor_frame(*p)
        a0 = rng.uniform(0, 6)
        for i in range(5):
            f = fr.turn(a0 + i * 2 * math.pi / 5)
            v = np.vstack([f(0, 0, .01), f(-.42 * r, r * .62, .02), f(0, r, .012), f(.42 * r, r * .62, .02)])
            self.g.add(v, [[0, 3, 2, 1]], np.vstack([C(240, 214, 120), *([C(236, 236, 224)] * 3 if white else [C(196, 58, 70), C(228, 104, 104), C(196, 58, 70)])]), dirt=0)


# ============================================================ 砌石
def courses(h, n):
    return [h / n] * n


def split(L, lo, hi):
    """把長度切成不等長石塊"""
    n = max(1, round(L / rng.uniform(lo, hi)))
    w = rng.uniform(.75, 1.25, n)
    return np.concatenate([[0], np.cumsum(w / w.sum() * L)])


STYLE = {  # 突出量, 調色盤, 缺角機率
    'plinth': (.035, 'plinth', .08), 'body': (0., 'sand', .10), 'band': (-.02, 'plinth', .0),
    'frieze': (-.02, 'plinth', .0), 'cap': (.05, 'cap', .28), 'pink': (0., 'pink', .06),
}


AGED = [C(108, 122, 110), C(98, 112, 102), C(128, 137, 116)]


def body_tone(st):
    if st == 'body':
        r = rng.random()
        if r < .16:                              # 風化發灰、帶苔的老石
            return AGED[rng.integers(0, 3)] * rng.uniform(.88, 1.1)
        return tone('pink' if r < .19 else 'plinth' if r < .30 else 'sand', .08)
    return tone(STYLE[st][1])


def thin_wall(g, b, rows, blen=(1.2, 2.0), bev=.03, pal=None):
    """厚度一塊石的牆。rows: [(高, 樣式)] 由下往上"""
    lo = np.array([b['x'] - b['sx'] / 2, b['y'] - b['sy'] / 2, b['z'] - b['sz'] / 2])
    hi = lo + [b['sx'], b['sy'], b['sz']]
    ax = 0 if b['sx'] >= b['sz'] else 2
    tx = 2 - ax
    k = b['sy'] / sum(r[0] for r in rows)
    y = lo[1]
    core(g, lo, hi, bottom=.0)
    for i, (h, st) in enumerate(rows):
        h *= k
        pr, _, chip = STYLE[st]
        cuts = split(hi[ax] - lo[ax], *blen) + lo[ax]
        for a, c in zip(cuts, cuts[1:]):
            p, q = np.zeros(3), np.zeros(3)
            j = rng.uniform(-.010, .010) if st == 'body' else rng.uniform(-.004, .004)
            p[ax], q[ax] = a - .001, c + .001
            if a == cuts[0]:
                p[ax] -= pr + j
            if c == cuts[-1]:
                q[ax] += pr + j
            p[tx], q[tx] = lo[tx] - pr - j, hi[tx] + pr + rng.uniform(-.01, .01)
            top = i == len(rows) - 1
            p[1], q[1] = y - .001, y + h + (.001 if not top else rng.uniform(-.018, 0))
            if y == 0:
                p[1] -= .04
            block(g, p, q, tone(pal) * (.86 if st == 'plinth' else 1.0) if pal else body_tone(st), b=bev if st != 'band' else .018, chip=chip if top else 0, cracks=tx if st == 'body' else None)
        y += h
    return lo, hi


def big_block(g, b, rows, blen=(1.15, 1.8), depth=.5, bev=.032, top_y0=None):
    """平台：四周砌石 + 頂面鋪石"""
    lo = np.array([b['x'] - b['sx'] / 2, b['y'] - b['sy'] / 2, b['z'] - b['sz'] / 2])
    hi = lo + [b['sx'], b['sy'], b['sz']]
    core(g, lo, hi, inset=.05)
    k = b['sy'] / sum(r[0] for r in rows)
    y = lo[1]
    for i, (h, st) in enumerate(rows):
        h *= k
        pr, _, chip = STYLE[st]
        top = i == len(rows) - 1
        if top:
            pr = .03
        for ax in (0, 2):
            tx = 2 - ax
            own = (i % 2 == 0) == (ax == 0)
            a0, a1 = (lo[ax], hi[ax]) if own else (lo[ax] + depth, hi[ax] - depth)
            for s in (0, 1):
                cuts = split(a1 - a0, *blen) + a0
                for a, c in zip(cuts, cuts[1:]):
                    p, q = np.zeros(3), np.zeros(3)
                    j = rng.uniform(-.010, .010) if st == 'body' else rng.uniform(-.004, .004)
                    p[ax], q[ax] = a - .001, c + .001
                    if own and a == cuts[0]:
                        p[ax] -= pr + j
                    if own and c == cuts[-1]:
                        q[ax] += pr + j
                    if s == 0:
                        p[tx], q[tx] = lo[tx] - pr - j, lo[tx] + depth
                    else:
                        p[tx], q[tx] = hi[tx] - depth, hi[tx] + pr + j
                    p[1], q[1] = y - .001, y + h + (.001 if not top else rng.uniform(-.008, 0))
                    if y == 0:
                        p[1] -= .04
                    block(g, p, q, body_tone(st), b=bev, chip=chip * .5 if top else 0)
        y += h
    return lo, hi


# ============================================================ 地面鋪石
OBST = [(b['x'] - b['sx'] / 2, b['x'] + b['sx'] / 2, b['z'] - b['sz'] / 2, b['z'] + b['sz'] / 2) for b in BOXES
        if b['kind'] != 'floor' and b['y'] - b['sy'] / 2 < .01]
OBST += [(c['x'] - c['r'], c['x'] + c['r'], c['z'] - c['r'], c['z'] + c['r']) for c in CYLS if c['y0'] == 0]
OBST = np.array(OBST)


def obst_dist(x0, x1, z0, z1, ob=None):
    ob = OBST if ob is None else ob
    dx = np.maximum(0, np.maximum(ob[:, 0] - x1, x0 - ob[:, 1]))
    dz = np.maximum(0, np.maximum(ob[:, 2] - z1, z0 - ob[:, 3]))
    return np.hypot(dx, dz).min()


def covered(x0, x1, z0, z1):
    return bool(((OBST[:, 0] <= x0 + .02) & (OBST[:, 1] >= x1 - .02) & (OBST[:, 2] <= z0 + .02) & (OBST[:, 3] >= z1 - .02)).any())


def on_floor(x, z, m=.1):
    if abs(x) > 22 - m or abs(z) > 15 - m:
        return False
    return not (abs(z) > 13 - m and abs(x) < 2.5 + m)


def rect_tile(g, x0, x1, z0, z1, y, col, cell=None, b=.022, d=.014, amp=.006):
    """倒角石板；cell 為 AO 取樣用的細分尺寸"""
    ga = .006
    x0, x1, z0, z1 = x0 + ga, x1 - ga, z0 + ga, z1 - ga
    nx = 1 if not cell else max(1, round((x1 - x0) / cell))
    nz = 1 if not cell else max(1, round((z1 - z0) / cell))
    xs, zs = np.linspace(x0 + b, x1 - b, nx + 1), np.linspace(z0 + b, z1 - b, nz + 1)
    tx, tz = rng.uniform(-amp, amp, 2)
    yy = lambda x, z: y - (abs(tx) + abs(tz)) / 2 + tx * ((x - x0) / (x1 - x0) - .5) + tz * ((z - z0) / (z1 - z0) - .5)
    X, Z = np.meshgrid(xs, zs, indexing='ij')
    v = np.stack([X, yy(X, Z), Z], -1).reshape(-1, 3)
    id_ = lambda i, j: i * (nz + 1) + j
    f = [[id_(i, j), id_(i, j + 1), id_(i + 1, j + 1), id_(i + 1, j)] for i in range(nx) for j in range(nz)]
    k = col * rng.uniform(.97, 1.03, (len(v), 1))
    g.add(v, f, k, out=UP)
    xs, zs = xs[[0, -1]], zs[[0, -1]]             # 斜邊不細分（下方有填縫層，不會透光）
    for ed in (np.stack([xs, 0 * xs + zs[0]], 1), np.stack([xs, 0 * xs + zs[-1]], 1), np.stack([0 * zs + xs[0], zs], 1), np.stack([0 * zs + xs[-1], zs], 1)):
        lo = ed.copy()
        lo[:, 0] = np.where(ed[:, 0] == xs[0], x0, np.where(ed[:, 0] == xs[-1], x1, ed[:, 0]))
        lo[:, 1] = np.where(ed[:, 1] == zs[0], z0, np.where(ed[:, 1] == zs[-1], z1, ed[:, 1]))
        m = len(ed)
        v = np.vstack([np.stack([ed[:, 0], yy(ed[:, 0], ed[:, 1]), ed[:, 1]], 1), np.stack([lo[:, 0], np.full(m, y - d - .004), lo[:, 1]], 1)])
        g.add(v, [[i, i + 1, m + i + 1, m + i] for i in range(m - 1)], np.vstack([np.tile(col * 1.1, (m, 1)), np.tile(col * .72, (m, 1))]), out=UP)


def poly_tile(g, pts, y, col, b=.02, d=.014):
    """凸多邊形碎石板"""
    p = np.asarray(pts, float)
    c = p.mean(0)
    n = len(p)
    if n < 3:
        return
    e = np.roll(p, -1, 0) - p
    L = np.linalg.norm(e, axis=1)
    if L.min() < .06:
        keep = L >= .06
        return poly_tile(g, p[keep], y, col, b, d) if keep.sum() >= 3 else None
    nr = np.stack([e[:, 1], -e[:, 0]], 1) / L[:, None]
    nr *= np.sign(((c - p) * nr).sum(1))[:, None]

    def inset(k):
        q = []
        for i in range(n):
            a, na, bb, nb = p[i - 1], nr[i - 1], p[i], nr[i]
            M = np.array([na, nb])
            q.append(np.linalg.solve(M, [na @ a + k, nb @ bb + k]) if abs(np.linalg.det(M)) > .1 else bb + nb * k)
        return np.array(q)
    o, t = inset(.007), inset(.007 + b)
    ty = y + rng.uniform(-.007, 0, n)
    v = np.vstack([np.stack([t[:, 0], ty, t[:, 1]], 1), [[t[:, 0].mean(), ty.mean(), t[:, 1].mean()]]])
    g.add(v, [[i, (i + 1) % n, n] for i in range(n)], col * rng.uniform(.96, 1.04, (n + 1, 1)), out=UP)
    v = np.vstack([v[:n], np.stack([o[:, 0], np.full(n, y - d - .004), o[:, 1]], 1)])
    g.add(v, [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)], np.vstack([np.tile(col * 1.1, (n, 1)), np.tile(col * .7, (n, 1))]), out=UP)


def cut_poly(p, a, n):
    """以通過 a、法線 n 的直線把凸多邊形切成兩半"""
    p = np.asarray(p, float)
    s = (p - a) @ n
    A, B = [], []
    for i in range(len(p)):
        j = (i + 1) % len(p)
        (A if s[i] >= 0 else B).append(p[i])
        if s[i] * s[j] < 0:
            x = p[i] + (p[j] - p[i]) * s[i] / (s[i] - s[j])
            A.append(x), B.append(x)
    return A, B


def floor_tone(x, z):
    """依區域變化的地磚色：主幹道較亮砂岩、外側混入黃土與青苔"""
    r = rng.random()
    c = tone('floor', .035)
    if r < .07:
        c = mix(tone('tan'), c, .5)
    elif r < .10:
        c = mix(tone('teal'), c, .68)
    n = float(vnoise([[x * .13, 0, z * .13]], 5)[0])
    earth = float(np.clip(vnoise([[x * .20, 3, z * .20]], 9)[0] * .95, 0, .62))
    if abs(z) > 8.5 or (abs(x) > 14.5 and abs(z) > 2.5):
        earth = max(earth, float(np.clip(.38 + .4 * n, 0, .75)))
    c = mix(c * (1 + .10 * n), DIRT, earth)
    if abs(z) > 11.2:
        c = mix(c, MOSS * .95, float(np.clip(.18 + .25 * n, 0, .38)))
    if abs(z) < 2.4:
        c = mix(c, tone('tan'), .28)           # 中軸參道：暖金砂岩
    return c


COURT = [(-14.0, 0.0, 3.75), (14.0, 0.0, 3.75)]


def build_floor(g, gr):
    # 石板下的填縫層
    for b in BOXES:
        if b['kind'] == 'floor':
            lo = np.array([b['x'] - b['sx'] / 2 + .12, -1.45, b['z'] - b['sz'] / 2 + (.12 if b['sz'] > 5 or b['z'] < 0 else -.16)])
            hi = np.array([b['x'] + b['sx'] / 2 - .12, -.017, b['z'] + b['sz'] / 2 - (.12 if b['sz'] > 5 or b['z'] > 0 else -.16)])
            box(g, lo, hi, C(96, 82, 54), dirt=.3)
    rows = []
    for za, zb in ((-14.4, -12.4), (-12.4, 12.4), (12.4, 14.4)):
        zc = split(zb - za, 1.65, 2.25) + za
        for z0, z1 in zip(zc, zc[1:]):
            for xa, xb in (((-21.4, 21.4),) if abs(za + zb) < 1 else ((-21.4, -3.1), (3.1, 21.4))):
                rows.append((z0, z1, xa, xb))
    for z0, z1, xa, xb in rows:
        xc = split(xb - xa, 1.75, 2.45) + xa
        for x0, x1 in zip(xc, xc[1:]):
            if covered(x0, x1, z0, z1):
                continue
            cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
            if any(max(math.hypot(x - mx, z - mz) for x in (x0, x1) for z in (z0, z1)) < R - .05 for mx, mz, R in COURT):
                continue
            d = obst_dist(x0, x1, z0, z1)
            col = floor_tone(cx, cz)
            y = -rng.uniform(0, .004)
            if d > .3 and rng.random() < .13:
                an = rng.uniform(0, math.pi)
                nr = np.array([math.cos(an), math.sin(an)])
                a = np.array([cx, cz]) + rng.uniform(-.2, .2, 2)
                parts = cut_poly([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], a, nr)
                if rng.random() < .55:
                    an += rng.uniform(.8, 2.2)
                    q = parts[0]
                    parts = [*cut_poly(q, np.mean(q, 0), np.array([math.cos(an), math.sin(an)])), parts[1]]
                for q in parts:
                    if len(q) >= 3:
                        poly_tile(g, q, y, col * rng.uniform(.93, 1.05))
                if rng.random() < .7:
                    gr.tuft((a[0], -.01, a[1]), rng.uniform(.09, .17), 5)
                    gr.moss((a[0] + rng.uniform(-.1, .1), -.004, a[1]), rng.uniform(.08, .16), .016)
            else:
                rect_tile(g, x0, x1, z0, z1, y, col, cell=.62 if d < .3 else None)
                if rng.random() < .15:
                    crack(g, floor_frame(cx, 0, cz), rng.uniform(-.3, .1), rng.uniform(-.4, 0), rng.uniform(0, 6.28), rng.uniform(.5, .9), h=.001)


EDGES = [  # 地板外緣：(起點, 終點, 外法線)
    ((-22, -15), (-2.5, -15), (0, -1)), ((-2.5, -15), (-2.5, -13), (1, 0)), ((-2.5, -13), (2.5, -13), (0, -1)),
    ((2.5, -13), (2.5, -15), (-1, 0)), ((2.5, -15), (22, -15), (0, -1)), ((22, -15), (22, 15), (1, 0)),
    ((22, 15), (2.5, 15), (0, 1)), ((2.5, 15), (2.5, 13), (-1, 0)), ((2.5, 13), (-2.5, 13), (0, 1)),
    ((-2.5, 13), (-2.5, 15), (1, 0)), ((-2.5, 15), (-22, 15), (0, 1)), ((-22, 15), (-22, -15), (-1, 0))]


def build_rim(g, gr):
    """外緣收邊石、側面砌石與蓮瓣飾帶"""
    W = .6
    for (ax, az), (bx, bz), n in EDGES:
        p0, p1 = np.array([ax, 0, az], float), np.array([bx, 0, bz], float)
        L = np.linalg.norm(p1 - p0)
        t = (p1 - p0) / L
        nn = np.array([n[0], 0, n[1]], float)
        along_x = abs(t[0]) > .5
        notch = L < 3 and not along_x
        inner = along_x and abs(az) == 13
        for ci, (y0, y1, dep, pr, st) in enumerate(((-.42, 0, W, 0, 'cap'), (-1.52, -.42, .5, -.045, 'plinth'))):
            a0, a1 = (0, L) if along_x else ((W, L - W) if not notch else ((W, L) if abs(az) == 15 else (0, L - W)))
            if notch:
                a1 = a1 + (W if abs(bz) == 13 else 0)
                a0 = a0 - (W if abs(az) == 13 else 0)
            cuts = split(a1 - a0, *((1.4, 2.1) if ci == 0 else (2.8, 4.2))) + a0
            for a, c in zip(cuts, cuts[1:]):
                q0 = p0 + t * (a - .001) + nn * (pr + rng.uniform(-.012, .004))
                q1 = p0 + t * (c + .001) - nn * dep
                lo, hi = np.minimum(q0, q1), np.maximum(q0, q1)
                lo[1], hi[1] = y0 - .001, y1 + (.001 if ci else -rng.uniform(0, .006))
                col = tone('kerb') if ci == 0 else body_tone(st)
                if ci == 0 and rng.random() < .22:
                    col = mix(tone('terra'), tone('kerb'), .35)
                block(g, lo, hi, col, b=.032, chip=.2 if ci == 0 else 0)


def build_mandalas(g, metal):
    """庭院中央與高台四周的蓮花曼荼羅嵌石"""
    for mx, mz, R in COURT:
        fr = floor_frame(mx, 0, mz)
        disc(g, fr, R, .0025, 32, INLAY_BG, col_c=INLAY_TEAL * .8, dirt=.8)
        for i in range(24):
            a = 2 * math.pi * i / 24
            ring(g, fr, R - .42, R, .011, 2, tone('kerb') if i % 2 else mix(tone('terra'), tone('floor'), .45), b=.018, a0=a + .008, a1=a + 2 * math.pi / 24 - .008, base=.002, dirt=1)
        ring(g, fr, R - .56, R - .47, .009, 32, INLAY_TEAL, base=.002, dirt=.8, inner=False, outer=False)
        petal_ring(g, fr, 16, 1.55, R - .58, .66, .0125, *INLAY, hb=.004, seg=4, flat=True)
        petal_ring(g, fr, 16, 1.30, 2.45, .46, .0135, *INLAY2, phase=math.pi / 16, hb=.007, flat=True)
        ring(g, fr, 1.22, 1.36, .0145, 24, INLAY_GOLD, b=.012, base=.003, dirt=.3)
        disc(g, fr, 1.24, .006, 24, INLAY_BG * .85, dirt=.9)
        ring(g, fr, 1.14, 1.20, .0075, 24, INLAY_TEAL, inner=False, outer=False, dirt=.7)
        petal_ring(g, fr, 8, .30, 1.18, .60, .0140, *INLAY, hb=.0075, flat=True)
        petal_ring(g, fr, 8, .22, .80, .34, .0150, *INLAY2, phase=math.pi / 8, hb=.009, seg=2, flat=True)
        disc(g, fr, .27, .0150, 12, INLAY_GOLD, base=.004, b=.03, dirt=.3)
    # 高台四周花瓣環
    fr = floor_frame(0, 0, 0)

    def free(a, r, m):
        x, z = math.sin(a) * r, -math.cos(a) * r
        return min(math.hypot(x, z - 7), math.hypot(x, z + 7)) > 2.06 + m and not (abs(z) < 1.5 and abs(x) < 5.7)
    n = 64
    for i in range(n):
        a = 2 * math.pi * (i + .5) / n
        w = math.pi / n
        if not all(free(a + k * w, r, .0) for k in (-1, 1) for r in (4.42, 5.3, 6.1)):
            continue
        ring(g, fr, 4.42, 5.74, .0025, 1, INLAY_BG, a0=a - w, a1=a + w, inner=False, outer=False, dirt=1)
        ring(g, fr, 5.76, 6.12, .010, 1, tone('kerb') if i % 2 else mix(tone('teal'), tone('floor'), .4), b=.018, a0=a - w + .004, a1=a + w - .004, base=-.004, dirt=1)
    for i in range(64):
        a = 2 * math.pi * (i + .5) / 64
        if not (free(a, 5.7, .12) and free(a, 4.6, .12)):
            continue
        if i % 2:
            petal(g, fr.turn(a), 1.22, .70, .0125, *INLAY, b0=4.46, hb=.004, seg=4, flat=True)
        else:
            petal(g, fr.turn(a), .74, .40, .0135, *INLAY2, b0=4.44, hb=.007, seg=3, flat=True)


# ============================================================ 石階、平台、牆
def build_stairs(g):
    for b in BOXES:
        if b['kind'] != 'stair':
            continue
        x0, x1 = b['x'] - b['sx'] / 2, b['x'] + b['sx'] / 2
        z0, z1 = b['z'] - b['sz'] / 2, b['z'] + b['sz'] / 2
        core(g, (x0, 0, z0), (x1, b['sy'], z1), inset=.05)
        s = b['step']
        for j in (s,):
            cuts = split(z1 - z0, 1.2, 1.7) + z0
            top = True
            for a, c in zip(cuts, cuts[1:]):
                e = .022 if top else rng.uniform(-.004, .004)
                lo = [x0 - .001, 0, a - .001]
                hi = [x1 + .001, .3 * (j + 1) + (.001 if not top else -rng.uniform(0, .007)), c + .001]
                if b['x'] < 0:
                    lo[0] -= e if (x0 < -5.7 or x0 > -13.99) and b['z'] == 0 else 0
                    hi[0] += e if b['z'] != 0 else 0
                else:
                    hi[0] += e if b['z'] == 0 else 0
                    lo[0] -= e if b['z'] != 0 else 0
                if a == cuts[0]:
                    lo[2] -= e
                if c == cuts[-1]:
                    hi[2] += e
                lo[1] -= .04
                block(g, lo, hi, tone('tan') if top else tone('terra'), b=.03, chip=.16 if top else .05)


def side_frames(lo, hi):
    """方塊四個側面：(框, 長度)；原點在該面左下角"""
    x0, y0, z0 = lo
    x1, y1, z1 = hi
    return {'+z': (wall_frame((x0, y0, z1), (0, 0, 1)), x1 - x0), '-z': (wall_frame((x1, y0, z0), (0, 0, -1)), x1 - x0),
            '+x': (wall_frame((x1, y0, z1), (1, 0, 0)), z1 - z0), '-x': (wall_frame((x0, y0, z0), (-1, 0, 0)), z1 - z0)}


def top_paving(g, x0, x1, z0, z1, y, ob):
    for za, zb in zip(*(lambda c: (c, c[1:]))(split(z1 - z0, 1.0, 1.35) + z0)):
        for xa, xb in zip(*(lambda c: (c, c[1:]))(split(x1 - x0, 1.0, 1.5) + x0)):
            if ((ob[:, 0] <= xa) & (ob[:, 1] >= xb) & (ob[:, 2] <= za) & (ob[:, 3] >= zb)).any():
                continue
            d = obst_dist(xa, xb, za, zb, ob)
            rect_tile(g, xa, xb, za, zb, y - rng.uniform(0, .004), mix(tone('floor'), tone('kerb'), .4), cell=.62 if d < .3 else None)


def build_platforms(g, gr, glass):
    for b in BOXES:
        if b['kind'] != 'platform':
            continue
        mid = b['x'] == 0
        if mid:
            rows = [(.32, 'plinth'), (.82, 'body'), (.36, 'frieze'), (.30, 'cap')]
        else:
            rows = [(.30, 'plinth'), (.92, 'body'), (.28, 'cap')]
        lo, hi = big_block(g, b, rows)
        # 頂面填縫 + 鋪石
        ob = [(c['x'] - c['r'], c['x'] + c['r'], c['z'] - c['r'], c['z'] + c['r']) for c in CYLS if abs(c['y0'] - hi[1]) < .01]
        ob += [(k['x'] - k['sx'] / 2, k['x'] + k['sx'] / 2, k['z'] - k['sz'] / 2, k['z'] + k['sz'] / 2) for k in BOXES if k['kind'] == 'low' and abs(k['y'] - k['sy'] / 2 - hi[1]) < .01]
        ob = np.array(ob)
        box(g, (lo[0] + .4, hi[1] - .3, lo[2] + .4), (hi[0] - .4, hi[1] - .016, hi[2] - .4), C(102, 86, 56), dirt=.3)
        top_paving(g, lo[0] + .5, hi[0] - .5, lo[2] + .5, hi[2] - .5, hi[1], ob)
        for key, (fr, L) in side_frames(lo, hi).items():
            if mid:
                f2 = Fr(fr.o - fr.n * .018, fr.u, fr.v)
                if key in ('+x', '-x'):
                    for a, c in ((.06, 1.55), (L - 1.55, L - .06)):
                        petal_band(g, f2, a, c, 1.155, .33, .42, .05, *CARVE)
                else:
                    for a, c in ((.06, 2.45), (L - 2.45, L - .06)):
                        petal_band(g, f2, a, c, 1.155, .33, .42, .05, *CARVE)
            else:
                n = int(L // 1.9)
                for i in range(0, n, 2):
                    a = (i + .5) * L / n
                    p = fr(a, .74, 0)
                    if obst_dist(p[0] - .4, p[0] + .4, p[2] - .4, p[2] + .4, np.array([o for o in OBST if (o[1] - o[0]) < 1])) < .05:
                        continue
                    medallion(g, Fr(p, fr.u, fr.v), .34, .035, 0) if i == 0 else None
    # 高台頂面：B 據點風格暖金砂岩同心圓 + 發光淺藍玻璃光帶
    fr = floor_frame(0, 1.8, 0)
    disc(g, fr, 2.52, .003, 36, mix(tone('tan'), tone('floor'), .45), col_c=INLAY_BG * .9, dirt=.6)
    ring(g, fr, 2.34, 2.52, .012, 36, tone('cap'), b=.016, base=0, dirt=.6)
    ring(glass, fr, 2.20, 2.32, .009, 36, C(110, 232, 238), b=.008, base=0, dirt=0)
    ring(g, fr, .95, 2.18, .005, 32, mix(tone('tan'), tone('floor'), .3), inner=False, outer=False, col_in=INLAY_BG * .85, dirt=.7)
    petal_ring(g, fr, 16, .98, 2.02, .52, .013, *INLAY2, hb=.0045, seg=4, flat=True)
    petal_ring(g, fr, 16, .98, 1.54, .26, .014, *INLAY, hb=.0065, phase=math.pi / 16, seg=2, flat=True)
    ring(glass, fr, 2.06, 2.16, .009, 32, C(100, 224, 232), b=.008, base=0, dirt=0)


def wall_roots(g, lo, hi, n, face=None):
    """平滑金橄欖色老樹根：由牆頂沿轉角/牆面垂下，凸出 <= 5.5 公分以貼合碰撞盒"""
    sides = [f for f in side_frames(lo, hi).values() if f[1] > 1.5]
    if not sides:
        return
    H = hi[1] - lo[1]
    for _ in range(n):
        fr, L = sides[rng.integers(len(sides))]
        a = rng.uniform(.45, L - .45) if rng.random() < .5 else (rng.uniform(.28, .65) if rng.random() < .5 else rng.uniform(L - .65, L - .28))
        lean = rng.choice([-1, 1]) * rng.uniform(.25, .65)
        for j in range(3):
            m = 9
            t = np.linspace(0, 1, m)
            r = np.linspace(rng.uniform(.050, .058), .026, m) * (1 - .14 * j)
            x = a + (j - 1) * (.09 + .42 * t ** 1.4) + lean * t + .09 * np.sin(t * 7.5 + j * 2.1)
            y = np.clip(H * (1 - t) + .01, .01, H + .02)
            # 圓管外側緊貼牆面外 +0.050m，圓潤且不產生破面或大幅超出碰撞盒
            out = np.full(m, .050)
            col0 = ROOT * rng.uniform(.86, 1.1)
            col1 = ROOT_D * rng.uniform(.9, 1.08)
            tube(g, fr(np.clip(x, .16, L - .16), y, out - r * .52), r, col0, n=8, col1=col1, dirt=.65)


def build_walls(g, glass, gr):
    for i, b in enumerate(BOXES):
        k = b['kind']
        if k == 'wall':
            tan = b['sy'] < 2.7                      # 短側牆用暖砂岩拱窗，其餘為灰綠巨石牆
            lo, hi = thin_wall(g, b, [(.38, 'plinth'), (.88, 'body'), (.88, 'body'), (.16, 'band'), (.44, 'cap')],
                               blen=(1.4, 2.2), bev=.032, pal='tan' if tan else None)
            H = hi[1] - lo[1]
            for key, (fr, L) in side_frames(lo, hi).items():
                if L < 2.2:
                    continue
                if tan:
                    # 砂岩通道盲拱與淺藍玻璃氣窗（參考 C 要道／C 土墩）
                    P, Q = ogee(min(.78, L * .32), .48, H * .50, H - .58), ogee(min(.62, L * .25), .56, H * .48, H - .74)
                    fc = Fr(fr(L * .5, 0, .004), fr.u, fr.v)
                    cq = np.vstack([Q, [[0, H * .36]]])
                    n2 = len(Q)
                    g.add(fc(cq[:, 0], cq[:, 1], np.full(n2 + 1, .012)), [[j, (j + 1) % n2, n2] for j in range(n2)],
                          np.vstack([np.tile(C(112, 86, 58), (n2, 1)), [C(138, 108, 72)]]), dirt=.6, out=fr.n)
                    strip(g, fc, P, Q, .034, .004, tone('tan'), b=.02)
                    # 拱形淺藍玻璃氣窗 + 石質橫楣，貼合尖拱輪廓
                    gw, gy0 = min(.58, L * .23), H * .46
                    gtop = H - .78
                    gv = fc(np.array([-gw, gw, gw * .76, 0.0, -gw * .76]), np.array([gy0, gy0, gy0 + .22, gtop, gy0 + .22]), np.full(5, .022))
                    glass.add(gv, [[0, 1, 2], [0, 2, 3], [0, 3, 4]], C(110, 224, 232), dirt=0, out=fr.n)
                    strip(g, fc, [[-gw - .04, gy0 - .05], [gw + .04, gy0 - .05]], [[-gw - .04, gy0 + .03], [gw + .04, gy0 + .03]], .036, .004, tone('tan'), b=.014)
                else:
                    # 灰綠神廟牆：沉穩同色壁龕框與低對比蓮花浮雕
                    pw, ph0, ph1 = min(.88, L * .28), .52, H - .58
                    fc = Fr(fr(L * .5, 0, .004), fr.u, fr.v)
                    strip(g, fc, [[-pw, ph0], [-pw, ph1], [pw, ph1], [pw, ph0]],
                          [[-pw + .12, ph0 + .12], [-pw + .12, ph1 - .12], [pw - .12, ph1 - .12], [pw - .12, ph0 + .12]], .030, .004, tone('cap') * .9, b=.018)
                    if L >= 3.2:
                        medallion(g, Fr(fr(L * .5, H * .48, .004), fr.u, fr.v), .54, .034, 0)
                        for sx in (-1, 1):
                            ax = L * .5 + sx * min(1.38, L * .36)
                            gv = fr(np.array([ax - .06, ax + .06, ax + .06, ax - .06]), np.array([.58, .58, H - .78, H - .78]), np.full(4, .022))
                            glass.add(gv, [[0, 1, 2, 3]], C(96, 214, 224), dirt=0, out=fr.n)
            wall_roots(g, lo, hi, 1 if tan else 2)
        elif k == 'low':
            crate = b['sy'] > 1
            lo, hi = thin_wall(g, b, [(.18, 'plinth'), (.62, 'body'), (.20, 'cap')], blen=(1.15, 1.35), bev=.026, pal='crate' if crate else 'tan')
            if crate:
                for key, (fr, L) in side_frames(lo, hi).items():
                    if L < 1:
                        continue
                    n = 3 if L > 2.8 else 1
                    for j in range(n):
                        cx = (j + .5) * L / n
                        pw = min(.52, L / (n * 2.2))
                        fc = Fr(fr(cx, 0, .003), fr.u, fr.v)
                        strip(g, fc, [[-pw, .19], [-pw, .82], [pw, .82], [pw, .19]],
                              [[-pw + .07, .26], [-pw + .07, .75], [pw - .07, .75], [pw - .07, .26]], .028, .003, tone('terra'), b=.014)
                        fan_relief(g, Fr(fr(cx, .25, .003), fr.u, fr.v), pw * 1.75, .52, h=.032, pal='crate')
        elif k == 'parapet':
            thin_wall(g, b, [(.22, 'plinth'), (.34, 'body'), (.24, 'cap')], blen=(1.4, 2.2), bev=.028)


def build_rubble(g, gr):
    """C 礫石區風格：深灰綠青苔圓巨石與散落砂岩塊，緊貼碰撞盒尺寸"""
    for b in BOXES:
        if b['kind'] != 'rubble':
            continue
        x0, x1, z0, z1, H = b['x'] - b['sx'] / 2, b['x'] + b['sx'] / 2, b['z'] - b['sz'] / 2, b['z'] + b['sz'] / 2, b['sy']
        w, cx, cz = x1 - x0, b['x'], b['z']
        core(g, (x0 + .05, 0, z0 + .05), (x1 - .05, H - .04, z1 - .05), inset=.04)
        # 緊密覆蓋完整足跡的巨石層（維持碰撞誤差 < 0.06m）
        zm = z0 + w * rng.uniform(.44, .56)
        xm = x0 + w * rng.uniform(.44, .56)
        block(g, (x0, -.04, z0), (x1, H * .52, zm), tone('rock'), b=.048)
        block(g, (x0, -.04, zm), (xm, H * .52, z1), tone('plinth'), b=.048)
        block(g, (xm, -.04, zm), (x1, H * .52, z1), tone('rock'), b=.048)
        block(g, (x0, H * .48, z0), (xm, H, z1), tone('rock'), b=.048, chip=.18)
        block(g, (xm, H * .48, z0), (x1, H - .012, zm + .06), tone('sand'), b=.048, chip=.18)
        block(g, (xm, H * .48, zm + .06), (x1, H - .02, z1), tone('plinth'), b=.048, chip=.18)
        for _ in range(9):
            a = rng.uniform(0, 6.28)
            r = w * .5 + rng.uniform(.08, .48)
            pebble(g, cx + math.cos(a) * r * 1.12, cz + math.sin(a) * r * 1.12)


def pebble(g, x, z, s=None, y=0):
    s = rng.uniform(.02, .055) if s is None else s
    if y == 0 and (not on_floor(x, z) or obst_dist(x, x, z, z) < .02):
        return
    n = 4
    a = rng.uniform(0, 6) + np.arange(n) * 2 * math.pi / n
    r = s * rng.uniform(.9, 1.5, n)
    v = np.vstack([np.stack([x + r * np.cos(a), np.full(n, y - .002), z + r * np.sin(a)], 1),
                   np.stack([x + r * .6 * np.cos(a), y + s * rng.uniform(.6, 1.0, n), z + r * .6 * np.sin(a)], 1)])
    f = [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    c = tone('floor')
    g.add(v, f, c * .9, dirt=1, out=v[np.array(f)].mean(1) - [x, y, z])
    g.add(v[n:], [[0, i, i + 1] for i in range(1, n - 1)], c * 1.05, dirt=1, out=UP)


# ============================================================ 圓門牆
def build_doorwall(g, metal, glass, gr, d):
    cz, cy, X = d['z'], d['y'], .5
    RI, RO = 2.545, 3.16
    # 5 層厚重灰綠巨石（取代細碎小磚）
    ys = [0, .46, 1.48, 2.50, 3.52, 4.50]
    for i, (y0, y1) in enumerate(zip(ys, ys[1:])):
        dy = [abs(y0 - cy), abs(y1 - cy)]
        dmin = 0 if y0 < cy < y1 else min(dy)
        e0, e1 = math.sqrt(2.58 ** 2 - dmin ** 2), math.sqrt(max(0, 3.09 ** 2 - max(dy) ** 2))
        e = (e0 + max(e0, e1)) / 2
        st = 'plinth' if i == 0 else 'body'
        pr = STYLE[st][0]
        for s in (-1, 1):
            zz = sorted((cz + s * e, cz + s * 3.8))
            core(g, (-X, y0, zz[0]), (X, y1, zz[1]), inset=.05, bottom=0)
            cuts = split(zz[1] - zz[0], 1.25, 1.9) + zz[0]
            for a, c in zip(cuts, cuts[1:]):
                j0, j1 = rng.uniform(-.008, .008, 2) if i else (0, 0)
                lo = [-X - pr - j0, y0 - (.04 if i == 0 else .001), a - .001]
                hi = [X + pr + j1, y1 + .001, c + .001]
                if a == cuts[0] and s < 0:
                    lo[2] -= pr + j0
                if c == cuts[-1] and s > 0:
                    hi[2] += pr + j0
                block(g, lo, hi, body_tone(st), b=.034)
    # 門楣兩層：暖砂岩腰帶 + 厚實灰綠挑簷
    for y0, y1, st, pr, pal in ((4.5, 4.86, 'body', .02, 'tan'), (4.86, 5.2, 'cap', .13, None)):
        core(g, (-X, y0, cz - 3.8), (X, y1, cz + 3.8), inset=.05)
        cuts = split(7.6, 1.3, 1.9) + cz - 3.8
        for a, c in zip(cuts, cuts[1:]):
            j = rng.uniform(-.006, .006)
            lo, hi = [-X - pr - j, y0 - .001, a - .001], [X + pr + j, y1 + (.001 if st == 'body' else -rng.uniform(0, .016)), c + .001]
            if a == cuts[0]:
                lo[2] -= pr
            if c == cuts[-1]:
                hi[2] += pr
            block(g, lo, hi, tone(pal) if pal else body_tone(st), chip=.2 if st == 'cap' else 0, b=.036)
    # 圓形石框：深灰綠／青灰雙層階梯拱石（對照影片 A/C 旋轉門）
    n = 16
    A = np.radians(np.linspace(-51, 231, n + 1))

    def polar(p):
        return np.stack([p[:, 2], cy + p[:, 1] * np.sin(p[:, 0]), cz + p[:, 1] * np.cos(p[:, 0])], 1)
    for i in range(n):
        a0, a1 = A[i], A[i + 1]
        col = tone('plinth') if i % 2 else tone('teal') * .78
        lo, hi = np.array([a0, RI, -.540]), np.array([a1, RO, .540])
        h, ctr = (hi - lo) / 2, (hi + lo) / 2
        bev = .028 * rng.uniform(.88, 1.15, 8)
        bb = bev[BI][:, None] * BM * np.array([1 / 2.8, 1, 1])
        p = polar(BS * (h - bb) + ctr)
        g.add(p, BF, np.clip(np.asarray(col) * EDGE_GAIN[BP][:, None] * rng.uniform(.97, 1.03, (len(p), 1)), 0, 1), solid=True)
        # 內緣階梯弧條
        lo2, hi2 = np.array([a0, RI, -.560]), np.array([a1, RI + .20, .560])
        h2, ctr2 = (hi2 - lo2) / 2, (hi2 + lo2) / 2
        bb2 = (.018 * BM * np.array([1 / 2.8, 1, 1]))
        p2 = polar(BS * (h2 - bb2) + ctr2)
        g.add(p2, BF, np.clip(C(66, 92, 84) * EDGE_GAIN[BP][:, None], 0, 1), solid=True)
        am = (a0 + a1) / 2
        if cy + 2.62 * math.sin(am) < .2 or i % 4 != 2:
            continue
        for q in (-1, 1):                            # 細緻銅綠菱形鉚飾
            v = np.array([0, math.sin(am), math.cos(am)])
            f = Fr(np.array([q * .542, cy, cz]), np.cross(v, [q, 0, 0]), v)
            stud(metal, f, 0, 2.92, .075, .028, GOLD, n=4)
    # 門側壁柱：直立發光淺藍玻璃窄縫（參考 B 據點）
    for s in (-1, 1):
        nn = np.array([s, 0, 0], float)
        for sz in (-1, 1):
            gz = cz + sz * 3.36
            gv = np.array([[s * .522, .65, gz - .08], [s * .522, .65, gz + .08], [s * .522, 4.10, gz + .08], [s * .522, 4.10, gz - .08]])
            glass.add(gv, [[0, 1, 2, 3]], C(110, 224, 232), dirt=0, out=nn)
            # 玻璃窄縫左右框條
            for dzz in (-.11, .11):
                block(g, sorted((s * .50, s * .535))[0:1] + [.60, gz + dzz - .025],
                      sorted((s * .50, s * .535))[1:2] + [4.16, gz + dzz + .025], tone('plinth'), b=.008, solid=False)
        # 拱頂簡潔蓮瓣飾
        f = wall_frame((s * .53, cy + RO - .26, cz), nn)
        petal(g, f, .48, .54, .038, *CARVE, seg=3, flat=True, hb=.010)
    # 門楣頂部：蓮華古城平頂階梯神廟挑簷 + 淺藍玻璃天窗帶
    lotus_cornice(g, metal, glass, cz, 5.2)


def lotus_cornice(g, metal, glass, cz, y):
    """平頂階梯神廟挑簷（參考 A 根部／C 土墩），附暖砂岩飾帶與淺藍玻璃採光條"""
    # 主段：寬厚灰綠石身 + 暖砂岩腰線 + 淺藍玻璃天窗帶 + 平頂挑簷
    block(g, (-.58, y - .01, cz - 3.72), (.58, y + .42, cz + 3.72), tone('sand'), b=.035, chip=.12)
    block(g, (-.66, y + .40, cz - 3.80), (.66, y + .62, cz + 3.80), tone('tan'), b=.03)
    # 中央淺藍玻璃採光天窗帶（略向外推以避免與石塊互穿）
    for sx in (-1, 1):
        nn = np.array([sx, 0, 0], float)
        gv = np.array([[sx * .628, y + .10, cz - 1.55], [sx * .628, y + .10, cz + 1.55],
                       [sx * .628, y + .34, cz + 1.55], [sx * .628, y + .34, cz - 1.55]])
        glass.add(gv, [[0, 1, 2, 3]], C(116, 228, 236), dirt=0, out=nn)
    # 兩側短銅綠豎條裝飾
    for sz in (-1.62, -.54, .54, 1.62):
        block(metal, (-.648, y + .06, cz + sz - .04), (.648, y + .38, cz + sz + .04), GOLD * .9, b=.008, solid=False)
    # 上層平簷與兩側矮墩
    block(g, (-.74, y + .62, cz - 3.88), (.74, y + .88, cz + 3.88), tone('cap'), b=.04, chip=.18)
    for sz in (-1, 1):
        zc = cz + sz * 2.95
        block(g, (-.62, y + .88, zc - .82), (.62, y + 1.32, zc + .82), tone('plinth'), b=.035, chip=.15)
        block(g, (-.72, y + 1.30, zc - .92), (.72, y + 1.52, zc + .92), tone('cap'), b=.04, chip=.2)
    block(g, (-.58, y + .88, cz - 1.85), (.58, y + 1.18, cz + 1.85), tone('sand'), b=.035)
    block(g, (-.68, y + 1.16, cz - 1.95), (.68, y + 1.36, cz + 1.95), tone('cap'), b=.04, chip=.15)


def build_turntable(g, metal, glass, d):
    fr = floor_frame(0, 0, d['z'])
    disc(g, fr, 2.08, .002, 32, C(78, 92, 86), col_c=C(62, 76, 72), dirt=.7)
    for i in range(24):
        a = 2 * math.pi * i / 24
        ring(g, fr, 1.10, 1.68, .007, 1, mix(tone('tan'), tone('floor'), .45), b=.014, a0=a + .012, a1=a + 2 * math.pi / 24 - .012, base=.001)
    petal_ring(g, fr, 12, .30, 1.06, .48, .0085, *INLAY, hb=.0035, flat=True)
    ring(metal, fr, 1.70, 1.78, .0095, 32, GOLD * .9, b=.01, base=.001, dirt=.2)
    ring(glass, fr, 1.78, 1.96, .008, 36, C(116, 234, 240), b=.008, base=.001, dirt=0)
    ring(metal, fr, 1.96, 2.06, .0095, 32, GOLD * .9, b=.01, base=-.004, dirt=.2)
    disc(metal, fr, .27, .0095, 12, GOLD, base=.001, b=.02, dirt=.25)


# ============================================================ 柱與祭壇
def cyl_map(cx, cz, ang, y0, rf):
    """柱面映射：b 為高度，rf(b) 為該高度半徑"""
    def mp(a, b, h):
        a, b, h = np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float), np.asarray(h, float))
        r = np.asarray(rf(b), float)
        p = ang + a / np.maximum(r, .05)
        return np.stack([cx + (r + h) * np.cos(p), y0 + b, cz + (r + h) * np.sin(p)], -1)
    return mp


def build_pillars(g, metal, gr):
    N = 22
    for ci, c in enumerate(CYLS):
        if not c['kind'].startswith('pillar'):
            continue
        cx, cz, H = c['x'], c['z'], c['y1']
        broken = c['kind'] == 'pillar_broken'
        ph = rng.uniform(0, 1)
        P, S, K, T = tone('plinth'), tone('sand'), tone('cap'), tone('tan')
        ring_out = lambda a, d=0.0: np.array([math.cos(a), d, math.sin(a)])
        # 柱礎半徑維持 <= 0.625 以貼合 r=0.60 碰撞
        lathe(g, cx, cz, [(.625, -.03, P), (.625, .14, P), (.585, .18, P), (.568, .20, P * .95), (.572, .56, P * .95), (.618, .60, K), (.618, .68, K), (.578, .715, S)], n=N, rot=ph, vary=.014)
        for i in range(12):
            an = ph + i * 2 * math.pi / 12
            petal(g, cyl_map(cx, cz, an, .20, lambda b: 0 * b + .570), .35, .28, .036, *CARVE, out=ring_out(an), hb=.008, flat=True)
        ys = [.715, 1.48, 2.08, 2.5] if broken else [.715, 1.52, 2.32]
        for j, (y0, y1) in enumerate(zip(ys, ys[1:])):
            s = tone('sand') if rng.random() < .78 else AGED[j % 3]
            r = .582 - .005 * j
            ph2 = ph + rng.uniform(-.04, .04)
            lathe(g, cx, cz, [(r - .016, y0, s * .82), (r, y0 + .022, s), (r, y1, s * rng.uniform(.96, 1.03))], n=N, rot=ph2, vary=.014)
            for _ in range(rng.integers(0, 2)):
                n = ring_out(ph2 + (rng.integers(0, N) + .5) * 2 * math.pi / N)
                crack(g, wall_frame(np.array([cx, (y0 + y1) / 2, cz]) + n * (r * math.cos(math.pi / N) + .004), n), 0, -.3, rng.uniform(-.12, .12), .5, h=.002, w=.018)
        if broken:
            a = ph + np.arange(N) * 2 * math.pi / N
            yy = 2.53 + .05 * np.sin(a + 2) + np.repeat(rng.uniform(-.05, .05, N // 2), 2)
            r = .565
            rim = np.stack([cx + r * np.cos(a), yy, cz + r * np.sin(a)], 1)
            low = np.stack([cx + r * np.cos(a), np.full(N, 2.44), cz + r * np.sin(a)], 1)
            cc = tone('sand')
            v = np.vstack([low, rim])
            g.add(v, [[i, (i + 1) % N, N + (i + 1) % N, N + i] for i in range(N)], cc, out=(v[:N] + np.roll(v[:N], -1, 0)) / 2 - [cx, 2.44, cz])
            rin = np.stack([cx + r * .5 * np.cos(a), 2.56 + rng.uniform(-.04, .04, N), cz + r * .5 * np.sin(a)], 1)
            v = np.vstack([rim, rin, [[cx, 2.58, cz]]])
            g.add(v, [[i, (i + 1) % N, N + (i + 1) % N, N + i] for i in range(N)] + [[N + i, N + (i + 1) % N, 2 * N, -1] for i in range(N)], cc * 1.1, out=UP)
            continue
        # 中段：素雅暖砂岩腰帶 + 細銅綠線（無黑白鋸齒）
        lathe(g, cx, cz, [(.565, 2.32, K * .92), (.618, 2.36, K), (.618, 2.44, K), (.582, 2.47, T * .95), (.582, 2.78, T * .95), (.618, 2.81, K), (.618, 2.89, K), (.565, 2.92, S)], n=N, rot=ph, vary=.014)
        lathe(metal, cx, cz, [(.590, 2.59, GOLD * .9), (.590, 2.66, GOLD * .9)], n=N, rot=ph)
        for j, (y0, y1) in enumerate(((2.92, 3.76), (3.76, 4.6))):
            s = tone('sand') if rng.random() < .78 else AGED[j % 3]
            r = .570 - .010 * j
            lathe(g, cx, cz, [(r - .016, y0, s * .82), (r, y0 + .022, s), (r - .004, y1, s)], n=N, rot=ph + rng.uniform(-.04, .04), vary=.014)
        # 蓮花鐘形柱頭（高於碰撞檢測上限 3.5m）
        prof = lambda b: .52 + .38 * np.clip(np.asarray(b, float) / .8, 0, 1) ** 2.0
        lathe(g, cx, cz, [(.52, 4.6, K * .88), (.615, 4.64, K), (.615, 4.70, K), (.52, 4.74, P)] + [(float(prof(b)), 4.74 + b, mix(P, C(68, 86, 76), b)) for b in (.3, .55, .8)], n=N, rot=ph, vary=.014)
        for lay, (m, L, W, h, off, p0, p1) in enumerate(((12, .82, .44, .065, 0, *CARVE), (12, .52, .30, .095, .5, *CARVE2))):
            for i in range(m):
                an = ph + (i + off) * 2 * math.pi / m
                petal(g, cyl_map(cx, cz, an, 4.75, prof), L, W, h, p0, p1, seg=3 if not lay else 2, out=ring_out(an, -.3), flat=bool(lay))
        # 平頂階梯冠板
        q = .96
        block(g, (cx - q, 5.54, cz - q), (cx + q, 5.78, cz + q), tone('cap'), b=.045, chip=.25)
        block(g, (cx - q + .12, 5.78, cz - q + .12), (cx + q - .12, 6.02, cz + q - .12), tone('sand'), b=.04, chip=.3)
        if ci % 3 != 2:
            L0, L1 = rng.uniform(.5, .85), rng.uniform(1.05, 1.45)
            sg = -1 if cz > 0 else 1
            z0, z1 = sorted((cz - sg * L0, cz + sg * L1))
            block(g, (cx - .38, 6.02, z0), (cx + .38, 6.44, z1), tone('sand'), b=.05, chip=.4)
            block(g, (cx - .46, 6.44, z0 + .1), (cx + .46, 6.62, z1 - rng.uniform(.3, .65)), tone('cap'), b=.045, chip=.4)
        for s in (-1, 1):
            for nn in ((s, 0, 0), (0, 0, s)):
                stud(metal, wall_frame((cx + nn[0] * q, 5.66, cz + nn[2] * q), nn), 0, 0, .068, .038, GOLD, n=6)


def build_altar(g, metal, glass):
    c = next(k for k in CYLS if k['kind'] == 'altar')
    cx, cz, y0, H, R = c['x'], c['z'], c['y0'], c['y1'], c['r']
    P, K, T = tone('plinth'), tone('cap'), tone('tan')
    N = 20
    rf = lambda b: .895 + .045 * np.clip(np.asarray(b, float) / .5, 0, 1)
    lathe(g, cx, cz, [(R + .035, y0 - .02, P), (R + .035, y0 + .09, P), (R + .015, y0 + .12, K), (R - .025, y0 + .14, K), (.895, y0 + .15, T), (.905, y0 + .32, T), (.935, y0 + .62, T), (R + .025, y0 + .64, K), (R + .038, y0 + .67, K), (R + .038, H - .032, K), (R + .012, H - .004, K)], n=N)
    for i in range(16):
        an = i * 2 * math.pi / 16
        o = np.array([math.cos(an), 0, math.sin(an)])
        petal(g, cyl_map(cx, cz, an, y0 + .15, rf), .46, .35, .048, *CARVE, seg=3, out=o, flat=True)
        petal(g, cyl_map(cx, cz, an + math.pi / 16, y0 + .15, rf), .28, .24, .056, *CARVE2, seg=2, out=o, flat=True)
    fr = floor_frame(cx, H - .004, cz)
    disc(g, fr, R + .012, 0, N, C(78, 94, 86), col_c=C(62, 78, 72), dirt=.45)
    ring(metal, fr, .85, .93, .022, 32, GOLD, b=.014, base=0, dirt=.25)
    petal_ring(g, fr, 16, .42, .83, .26, .028, *CARVE, hb=.004, flat=True)
    petal_ring(g, fr, 8, .19, .56, .30, .038, *CARVE2, hb=.014, phase=.2, flat=True)
    disc(glass, fr, .20, .042, 16, C(116, 234, 240), base=.01, b=.02, dome=.016, dirt=0)


# ============================================================ 浮島底岩
def island(g, cx, cz, hx, hz, levels, seg=56, seed=0, pal='rock', haze=None, power=4, rough=.10):
    """由上往下逐層收縮的岩體；levels: [(y, 縮放, 顏色倍率)]"""
    ph = np.arange(seg) * 2 * math.pi / seg
    c, s = np.cos(ph), np.sin(ph)
    k = (np.abs(c) ** power + np.abs(s) ** power) ** (-1 / power)
    rows = []
    for i, (y, sc, dk) in enumerate(levels):
        nz = fbm(np.stack([c * 2.2 + seed, np.full(seg, y * .13), s * 2.2], 1), seed) + .5 * vnoise(np.stack([c * 6, np.full(seg, y * .5), s * 6], 1), seed + 3)
        r = sc * k * (1 + (rough * nz if i else rough * .25 * (nz - .8)))
        yy = y + (rough * 6 * vnoise(np.stack([c * 4, np.full(seg, i * 1.7), s * 4], 1), seed + 5) if i else 0)
        rows.append(np.stack([cx + c * hx * r, np.broadcast_to(yy, (seg,)), cz + s * hz * r], 1))
    for i, (a, b) in enumerate(zip(rows, rows[1:])):
        v = np.stack([a, np.roll(a, -1, 0), np.roll(b, -1, 0), b], 1).reshape(-1, 3)
        col = np.array([tone(pal, .07) for _ in range(seg)]) * levels[i][2]
        cc = np.repeat(col, 4, 0)
        if haze is not None:
            gn = np.clip(fbm(v * .11, seed + 9) * 1.4 + .35, 0, .75)[:, None]
            cc = mix(mix(cc, C(74, 112, 62), gn), haze[0], haze[1])
        f = np.arange(4 * seg).reshape(-1, 4)
        g.add(v, f, cc, dirt=.5, out=v[f].mean(1) - [cx, levels[i][0] + 2, cz])
    tip = rows[-1].mean(0) - [0, .2, 0]
    v = np.vstack([rows[-1], [tip]])
    g.add(v, [[(i + 1) % seg, i, seg] for i in range(seg)], (tone(pal) if haze is None else mix(tone(pal), haze[0], haze[1])) * levels[-1][2], dirt=.5, out=-UP)
    return rows


def build_cliff(g, gr):
    lv = [(-1.40, 1.0, 1.0), (-2.8, .99, .96), (-4.2, .94, .88), (-6.8, .88, .84), (-10.0, .78, .76),
          (-14.0, .64, .70), (-18.5, .48, .66), (-23.0, .30, .62), (-27.0, .14, .58)]
    island(g, 0, 0, 21.6, 14.6, lv, seg=44, seed=3)
    # 場地邊緣下方：內縮斜收的古老神廟支撐城牆與扶壁
    for s in (-1, 1):
        for x in (-16, -9.5, 9.5, 16):
            box(g, (x - 1.3, -5.2, s * 13.7 - .5), (x + 1.3, -1.35, s * 13.7 + .5), tone('plinth'), taper=.78, solid=False, dirt=.8)
            block(g, (x - 1.5, -1.9, s * 13.75 - .6), (x + 1.5, -1.35, s * 13.75 + .6), tone('cap'), b=.04, solid=False, dirt=.7)
        for z in (-9.5, 0, 9.5):
            box(g, (s * 20.6 - .5, -5.2, z - 1.3), (s * 20.6 + .5, -1.35, z + 1.3), tone('plinth'), taper=.78, solid=False, dirt=.8)
            block(g, (s * 20.65 - .6, -1.9, z - 1.5), (s * 20.65 + .6, -1.35, z + 1.5), tone('cap'), b=.04, solid=False, dirt=.7)
    # 少量延伸岩柱（取代細小倒錐浮石）
    for x, z, r, y1 in ((-14.5, 5.5, 3.8, -19), (-11.5, -6.5, 4.4, -22), (9.5, 7, 4.2, -20), (14.5, -4.5, 4.5, -23)):
        d = -4 - y1
        island(g, x, z, r, r * rng.uniform(.85, 1.05), [(-4, 1.0, .82), (-4 - d * .35, .86, .78), (-4 - d * .65, .60, .70), (y1, .16, .62)], seg=10, seed=int(x * 7 + 99), power=2.2, rough=.2)
    # 垂掛金橄欖色老樹根
    for _ in range(22):
        (ax, az), (bx, bz), n = EDGES[rng.choice([0, 2, 4, 5, 6, 8, 10, 11], p=[.16, .06, .16, .16, .16, .06, .16, .08])]
        t = rng.uniform(.06, .94)
        p = np.array([ax + (bx - ax) * t, -1.45, az + (bz - az) * t], float)
        nn = np.array([n[0], 0, n[1]], float)
        u = np.cross(UP, nn)
        L = rng.uniform(2.6, 6.2)
        m = 7
        q = [p - nn * .35]
        for i in range(1, m):
            q.append(q[-1] + UP * (-L / m) - nn * rng.uniform(-.04, .20) + u * rng.normal(0, .14))
        tube(g, q, np.linspace(.28, .05, m) * rng.uniform(.6, 1.25), ROOT, n=6, col1=ROOT_D)


# ============================================================ 綠化
def great_roots(g, gr):
    """巨大老樹根：翻過牆頂垂到地面再沿地面爬開（對照 9oqc1d.png）。地面段很矮，走過去不影響"""
    walls = [b for b in BOXES if b['kind'] == 'wall' and b['sy'] >= 2 and max(b['sx'], b['sz']) > 1.6]
    for b in walls:
        along = np.array([1., 0, 0]) if b['sx'] >= b['sz'] else np.array([0, 0, 1.])
        nrm = np.array([along[2], 0, along[0]])
        L, T = max(b['sx'], b['sz']), min(b['sx'], b['sz'])
        c, top = np.array([b['x'], 0, b['z']], float), b['y'] + b['sy'] / 2
        lo_y = b['y'] - b['sy'] / 2
        if lo_y > .1:
            continue
        for sg in (-1, 1):
            a = rng.uniform(-.28, .28) * L
            for j in range(3):
                off, r = a + (j - 1) * .26, rng.uniform(.10, .17) * (1.15 if j == 1 else .85)
                dx = rng.uniform(-.5, .5)
                face = T / 2 - r * .35
                p = [c + along * (off * .5) - nrm * sg * T * .3 + UP * (top + r * .3), c + along * off * .8 + nrm * sg * T * .2 + UP * (top + r * .55),
                     c + along * off + nrm * sg * (face + r * .3) + UP * (top - r * .4)]
                for t in (.25, .5, .75, .93):
                    p.append(c + along * (off + dx * t + .09 * math.sin(t * 9 + j * 2)) + nrm * sg * face + UP * (top * (1 - t)))
                reach = rng.uniform(.9, 2.2)
                for t in (.3, .65, 1.0):
                    q = c + along * (off + dx + (j - 1) * .7 * t + .15 * math.sin(t * 6 + j)) + nrm * sg * (T / 2 + reach * t) + UP * (.03 - .06 * t)
                    if not on_floor(q[0], q[2], .25) or (obst_dist(q[0], q[0], q[2], q[2], OBST[~((OBST[:, 0] <= b['x']) & (OBST[:, 1] >= b['x']) & (OBST[:, 2] <= b['z']) & (OBST[:, 3] >= b['z']))]) < .15):
                        break
                    p.append(q)
                rr = np.linspace(r, r * .42, len(p))
                tube(g, p, rr, ROOT * rng.uniform(.9, 1.15), n=7, col1=ROOT_D * rng.uniform(1.0, 1.25), dirt=.35)


def build_greens(g, gr, stone):
    # 圓門牆：簷口上方厚實翡翠叢林灌木 + 兩側垂藤（避開石門轉動範圍）
    for d in DOORS:
        for s in (-1, 1):
            n = np.array([s, 0, 0], float)
            for sz in (-1, 1):
                z0, z1 = d['z'] + sz * 2.65, d['z'] + sz * 3.85
                gr.curtain((s * .68, 6.08, z0), (s * .68, 6.08, z1), n, .7, 3.8, 9, gap=.03, size=.25, step=.17)
            for z0, z1 in ((-3.9, -2.1), (-1.2, .6), (1.9, 3.9)):
                gr.drape((s * .72, 6.08, d['z'] + z0), (s * .72, 6.08, d['z'] + z1), n, .95 if abs(z0 + z1) > 2 else .55, dens=26)
            gr.curtain((s * .66, 6.08, d['z'] - 2.3), (s * .66, 6.08, d['z'] + 2.3), n, .20, .75, 10, gap=.03, size=.22)
        for sz in (-1, 1):
            n = np.array([0, 0, sz], float)
            if abs(d['z'] + sz * 3.8) > 5:
                gr.curtain((-.5, 6.08, d['z'] + sz * 3.92), (.5, 6.08, d['z'] + sz * 3.92), n, .7, 3.8, 6, gap=.03, size=.24, step=.17)
        for zoff in (-3.2, -2.5, -.9, .9, 2.5, 3.2):
            by = 6.66 if abs(zoff) > 2.2 else 6.56
            for _ in range(3):
                ox, oz = rng.uniform(-.35, .35), rng.uniform(-.3, .3)
                blob(gr.g, (ox, by + rng.uniform(-.04, .18), d['z'] + zoff + oz), rng.uniform(.26, .42), LEAFS[rng.integers(4)], sub=0, flat=.62)
        for _ in range(11):
            gr.tuft((rng.uniform(-.55, .55), 6.06, d['z'] + rng.uniform(-3.7, 3.7)), rng.uniform(.22, .40), 6)
    for b in BOXES:
        k = b['kind']
        if k not in ('wall', 'low', 'parapet', 'platform', 'rubble'):
            continue
        lo = np.array([b['x'] - b['sx'] / 2, b['y'] - b['sy'] / 2, b['z'] - b['sz'] / 2])
        hi = lo + [b['sx'], b['sy'], b['sz']]
        top = hi[1]
        for key, (fr, L) in side_frames(lo, hi).items():
            n = fr.n
            dens = {'wall': 1.5, 'low': .5, 'parapet': .35, 'platform': .6, 'rubble': .45}[k]
            m = rng.poisson(dens * L / 1.6)
            if k == 'platform' and b['x'] == 0:
                m = min(m, 2)
            for _ in range(m):
                a = rng.uniform(.1, L - .1)
                w = rng.uniform(.7, 1.7)
                p = fr(np.clip(a, .05, L - .05), 0, 0)
                q = p + n * .3
                if k == 'platform' and (abs(q[2]) < 1.9 and abs(q[0]) < 6 or obst_dist(q[0], q[0], q[2], q[2]) == 0):
                    continue
                abyss = not on_floor(q[0], q[2], 0)
                h = (top - lo[1]) + (2.2 if abyss else 0)
                a0, a1 = max(.04, a - w / 2), min(L - .04, a + w / 2)
                P0, P1 = fr(a0, 0, 0), fr(a1, 0, 0)
                P0[1] = P1[1] = top
                if k in ('wall', 'platform') or abyss:
                    gr.drape(P0, P1, n, h * rng.uniform(.25, .5))
                gr.curtain(P0 + n * .03, P1 + n * .03, n, h * .18, h * (.62 if not abyss else .95), int(rng.integers(3, 6)), size=.18 if k != 'wall' else .21, step=.16, gap=.02)
                if rng.random() < .7:
                    for _ in range(4):
                        gr.blossom(fr(rng.uniform(a0, a1), top - lo[1] - rng.uniform(.0, .6), .10), n, rng.uniform(.07, .12))
            # 牆腳草與苔
            if lo[1] < .01:
                for _ in range(rng.poisson(L * .5)):
                    p = fr(rng.uniform(0, L), 0, rng.uniform(.05, .11))
                    if on_floor(p[0], p[2]) and obst_dist(p[0], p[0], p[2], p[2]) > .02:
                        gr.tuft((p[0], -.005, p[2]), rng.uniform(.10, .26), 6)
                        if rng.random() < .6:
                            gr.moss((p[0], -.002, p[2]), rng.uniform(.08, .2))
                for _ in range(rng.poisson(L * .35)):
                    p = fr(rng.uniform(0, L), 0, rng.uniform(.06, .4))
                    pebble(stone, p[0], p[2])
        if k in ('wall', 'rubble', 'parapet', 'low'):
            for _ in range(rng.poisson(max(b['sx'], b['sz']) * .65)):
                p = (rng.uniform(lo[0] + .05, hi[0] - .05), top - .012, rng.uniform(lo[2] + .05, hi[2] - .05))
                gr.tuft(p, rng.uniform(.09, .22), 5)
                gr.moss((p[0], top - .004, p[2]), rng.uniform(.08, .18), .02)
            if k == 'wall' and b['sy'] >= 2.7:
                for _ in range(max(3, int(max(b['sx'], b['sz']) * 1.4))):
                    bp = (rng.uniform(lo[0] + .18, hi[0] - .18), top + rng.uniform(.08, .22), rng.uniform(lo[2] + .12, hi[2] - .12))
                    blob(gr.g, bp, rng.uniform(.22, .36), LEAFS[rng.integers(4)], sub=0, flat=.58)
    # 柱：柱頭垂藤與盤繞
    for i, c in enumerate(CYLS):
        if not c['kind'].startswith('pillar'):
            continue
        br = c['kind'] == 'pillar_broken'
        if not br:
            for s in range(2):
                a = rng.integers(0, 4)
                n = np.array([(1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1)][a], float)
                u = np.cross(UP, n)
                ctr = np.array([c['x'], 5.76, c['z']]) + n * .98
                k0 = rng.uniform(-.8, .3)
                gr.curtain(ctr + u * k0, ctr + u * (k0 + .5), n, .4, 1.9, 3, gap=.02, size=.20, step=.17)
        if i % 2 == 0 or br:
            a0, y0, y1 = rng.uniform(0, 6), 2.5 if br else 4.4, .1
            t = np.linspace(0, 1, 16)
            an = a0 + t * rng.uniform(2.5, 4.5) * rng.choice([-1, 1])
            r = .665
            pts = np.stack([c['x'] + r * np.cos(an), y0 + (y1 - y0) * t, c['z'] + r * np.sin(an)], 1)
            ns = np.stack([np.cos(an), 0 * an, np.sin(an)], 1)
            gr.strand(pts, ns, size=.19, step=.17)
        for _ in range(7):
            a = rng.uniform(0, 6.28)
            p = (c['x'] + math.cos(a) * .71, -.005, c['z'] + math.sin(a) * .71)
            gr.tuft(p, rng.uniform(.1, .22), 5)
        if br:
            for _ in range(5):
                gr.tuft((c['x'] + rng.uniform(-.35, .35), 2.52, c['z'] + rng.uniform(-.35, .35)), rng.uniform(.12, .24), 6)
    # 地板外緣垂藤
    for (ax, az), (bx, bz), n in EDGES:
        L = math.hypot(bx - ax, bz - az)
        nn = np.array([n[0], 0, n[1]], float)
        p0, p1 = np.array([ax, 0, az], float), np.array([bx, 0, bz], float)
        for _ in range(rng.poisson(L * .15)):
            t = rng.uniform(.04, .96)
            w = rng.uniform(.3, .9) / L
            gr.curtain(mix(p0, p1, max(.01, t - w / 2)), mix(p0, p1, min(.99, t + w / 2)), nn, .5, 2.6, int(rng.integers(3, 6)), size=.20, step=.18, over=.12)
        for _ in range(rng.poisson(L * .20)):
            p = mix(p0, p1, rng.uniform(.03, .97)) - nn * rng.uniform(.05, .7)
            if obst_dist(p[0], p[0], p[2], p[2]) > .05:
                gr.tuft((p[0], -.01, p[2]), rng.uniform(.1, .22), 6)
                gr.moss((p[0], -.004, p[2]), rng.uniform(.08, .2), .018)
    # 巨石旁與外緣的小白花叢
    spots = [(b['x'] + rng.uniform(-.9, .9), b['z'] + sg * (b['sz'] / 2 + .14)) for b in BOXES if b['kind'] == 'rubble' for sg in (-1, 1)]
    spots += [(sx * rng.uniform(4, 21), sz * rng.uniform(13.6, 14.3)) for sx in (-1, 1) for sz in (-1, 1) for _ in range(3)]
    for x, z in spots:
        if not on_floor(x, z) or obst_dist(x, x, z, z) < .05:
            continue
        gr.moss((x, -.002, z), .3, .03)
        for _ in range(4):
            q = (x + rng.uniform(-.2, .2), 0, z + rng.uniform(-.12, .12))
            gr.tuft(q, rng.uniform(.12, .2), 5, dry=.1)
            gr.blossom((q[0], rng.uniform(.08, .15), q[2]), UP, .045, white=True)
    # 草地上的草叢
    n = 0
    while n < 620:
        x, z = rng.uniform(-21.6, 21.6), rng.uniform(-14.6, 14.6)
        n += 1
        if on_floor(x, z, .2) and obst_dist(x, x, z, z) > .06 and rng.random() < grass_mask([[x, 0, z]])[0]:
            gr.lawn((x, -.012, z), rng.uniform(.15, .30), int(rng.integers(9, 15)))
            for _ in range(rng.integers(0, 3)):                  # 旁邊再長一小叢，看起來成片
                q = (x + rng.uniform(-.5, .5), z + rng.uniform(-.5, .5))
                if on_floor(*q, .2) and obst_dist(q[0], q[0], q[1], q[1]) > .06 and grass_mask([[q[0], 0, q[1]]])[0] > .35:
                    gr.lawn((q[0], -.012, q[1]), rng.uniform(.10, .20), 6)
            if rng.random() < .12:
                gr.blossom((x, rng.uniform(.12, .2), z), UP, .05, white=rng.random() < .6)
    great_roots(g, gr)
    # 地面散草、碎石
    for _ in range(170):
        x, z = rng.uniform(-21.5, 21.5), rng.uniform(-14.5, 14.5)
        if on_floor(x, z, .2) and obst_dist(x, x, z, z) > .1 and all(math.hypot(x - mx, z - mz) > R for mx, mz, R in COURT) and abs(z) > 2 and not (abs(x) < 2.1 and 4.8 < abs(z) < 9.2):
            gr.tuft((x, -.012, z), rng.uniform(.10, .22), 5, dry=.3) if rng.random() < .6 else pebble(stone, x, z)


def build_tree(g, gr, d):
    """長在石門牆頂上的老榕樹：金橄欖樹根沿牆面順滑垂下（凸出 <= 5.5 公分）"""
    cz = d['z'] - 2.35 * (1 if d['z'] > 0 else -1)
    bark, dark = ROOT, ROOT_D
    q = np.array([[0, 6.0, cz], [.04, 6.65, cz + .05], [-.06, 7.25, cz - .08], [.08, 7.85, cz + .02]])
    tube(g, q, [.34, .24, .19, .15], bark, n=7, col1=dark)
    tips = []
    for a, L, r in ((.4, 1.4, .11), (2.2, 1.3, .10), (3.8, 1.45, .11), (5.3, 1.15, .09)):
        p0 = q[3] - [0, .14, 0]
        e = p0 + np.array([math.cos(a) * L * .85, L * .68, math.sin(a) * L * .85])
        tube(g, [p0, mix(p0, e, .5) + [0, -.08, 0], e], [r, r * .72, r * .36], dark, n=5)
        tips.append(e)
    tips += [q[3] + [0, 1.2, 0], q[3] + [.35, .8, .55], q[3] + [-.45, .85, -.45]]
    for i, e in enumerate(tips):
        blob(gr.g, e + rng.uniform(-.1, .1, 3), rng.uniform(.68, .96), LEAFS[i % 4], sub=1, flat=.72)
    for s in (-1, 1):
        for i in range(4):
            z = cz + rng.uniform(-.45, .45)
            side = 1 if (cz - d['z']) > 0 else -1
            zt = d['z'] + side * rng.uniform(3.15, 3.68)
            p = [[s * .12, 6.08, cz], [s * .48, 6.08, mix(cz, z, .6)], [s * .68, 5.8, z], [s * .52, 4.9, mix(z, zt, .55)]]
            y = 4.4
            while y > rng.uniform(.4, 1.8):
                p.append([s * .51, y, mix(z, zt, min(1, (4.9 - y) / 1.7)) + rng.normal(0, .04)])
                y -= .55
            tube(g, p, np.linspace(.052, .032, len(p)), bark, n=7, col1=dark)


ICO_T = (1 + 5 ** .5) / 2
ICO_V = np.array([(-1, ICO_T, 0), (1, ICO_T, 0), (-1, -ICO_T, 0), (1, -ICO_T, 0), (0, -1, ICO_T), (0, 1, ICO_T), (0, -1, -ICO_T), (0, 1, -ICO_T), (ICO_T, 0, -1), (ICO_T, 0, 1), (-ICO_T, 0, -1), (-ICO_T, 0, 1)], float)
ICO_V /= np.linalg.norm(ICO_V[0])
ICO_F = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])


def ico(sub):
    v, f = ICO_V, ICO_F
    for _ in range(sub):
        a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
        ab, bc, ca = (a + b) / 2, (b + c) / 2, (c + a) / 2
        v = np.vstack([np.vstack(t) for t in ((a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca))])
        n = len(f)
        f = np.concatenate([np.arange(n)[:, None] + np.array([0, n, 2 * n]) + 3 * n * i for i in range(4)])
        v /= np.linalg.norm(v, axis=1, keepdims=True)
        v, inv = np.unique(np.round(v, 6), axis=0, return_inverse=True)
        f = inv.reshape(-1)[f]
    return v, f


def blob(g, c, r, col, sub=1, haze=None, flat=.78):
    v, f = ico(sub)
    n = vnoise(v * 2.3 + np.asarray(c) * 3.1, 11)
    p = np.asarray(c) + v * r * (1 + .22 * n)[:, None] * [1, flat, 1]
    k = np.asarray(col) * (.72 + .42 * (v[:, 1:2] * .5 + .5)) * (1 + .1 * n[:, None])
    if haze is not None:
        k = mix(k, haze[0], haze[1])
    g.add(p, f, np.clip(k, 0, 1), dirt=0, out=p[f].mean(1) - c)


# ============================================================ 石門（對照 ref/lotus/mllifh, cjw24c, 1x9ymm）
def build_door(g, metal, glow, glass):
    """在圓心為原點的局部座標（three 軸向）建出圓盤旋轉石門"""
    R, HT = 2.5, .25
    base = .19
    n = 36
    ang = np.linspace(0, 2 * math.pi, n, endpoint=False)
    s, c = np.sin(ang), np.cos(ang)
    rim = lambda r, x: np.stack([np.full(n, x), r * c, r * s], 1)
    TL, TD = C(62, 102, 90), C(36, 68, 60)
    f = np.array([[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)])
    # 平滑重型圓盤外緣 + 中央淺藍發光垂直導光帶（1x9ymm.png）
    for x0, x1, tgt, col in ((-HT + .03, -.075, g, TL * .76), (-.075, .075, glass, C(150, 232, 240)), (.075, HT - .03, g, TL * .76)):
        v = np.vstack([rim(np.full(n, R), x0), rim(np.full(n, R), x1)])
        tgt.add(v, f, col, dirt=.4 if tgt is g else 0, out=v[f].mean(1) * [0, 1, 1])
    for sx in (-1, 1):
        nn = np.array([sx, 0, 0], float)
        # 倒角外框環
        v = np.vstack([rim(np.full(n, R), sx * (HT - .03)), rim(np.full(n, R - .04), sx * HT)])
        g.add(v, f, np.vstack([np.tile(TL * .95, (n, 1)), np.tile(np.clip(TL * 1.18, 0, 1), (n, 1))]), dirt=.5, out=nn + v[f].mean(1) * [0, .3, .3])
        v = np.vstack([rim(np.full(n, R - .04), sx * HT), rim(np.full(n, 2.14), sx * HT)])
        g.add(v, f, np.vstack([np.tile(TL * 1.05, (n, 1)), np.tile(TL * .88, (n, 1))]), dirt=.5, out=nn)
        fr = Fr(nn * base, np.cross(UP, nn), UP)
        m = 32
        # 沉穩素面深青綠石盤（移除雜亂三角鋸齒花瓣）
        disc(g, fr, 2.16, 0, m, TD * 1.18, col_c=TD * .92, dirt=.45)
        ring(g, fr, 2.02, 2.16, .048, m, TL * .92, b=.018, dirt=.35, outer=False)
        ring(metal, fr, 1.98, 2.04, .052, m, GOLD * .78, b=.012, dirt=.3, outer=False)
        # 飽滿俐落的尖拱壁龕（ogee arch）
        P, Q = ogee(1.34, -1.68, .28, 1.98, n=7), ogee(1.06, -1.46, .24, 1.62, n=7)
        cq = np.vstack([Q, [[0, -.06]]])
        n2 = len(Q)
        g.add(fr(cq[:, 0], cq[:, 1], np.full(n2 + 1, .058)), [[i, (i + 1) % n2, n2] for i in range(n2)],
              np.vstack([np.tile(TD * .92, (n2, 1)), [TD * 1.28]]), dirt=.35, out=nn)
        strip(g, fr, P, Q, .112, 0, TL * 1.02, b=.036)
        # 內緣一體感階梯線
        P2, Q2 = ogee(1.44, -1.72, .29, 2.08, n=7), ogee(1.34, -1.68, .28, 1.98, n=7)
        strip(g, fr, P2, Q2, .072, 0, TD * 1.38, b=.022)
        strip(g, fr, [[-1.46, -1.74], [1.46, -1.74]], [[-1.46, -1.46], [1.46, -1.46]], .118, 0, TL * .92, b=.03)
        # 中央發光橘黃圓鈕 + 連續青綠銅環與無縫融合的四向鑽石尖角（mllifh.png）
        ring(metal, fr, .39, .64, .115, 24, GOLD * 1.02, b=.028, base=.055, dirt=.08)
        for i in range(4):
            ft = fr.turn(i * math.pi / 2)
            v = ft(np.array([0, .22, 0, -.22, 0]), np.array([.49, .68, 1.02, .68, .72]), np.array([.058, .068, .058, .068, .115]))
            metal.add(v, [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]],
                      np.vstack([np.tile(GOLD * .90, (4, 1)), [np.clip(GOLD * 1.24, 0, 1)]]), dirt=.08, out=nn)
        disc(glow, fr, .40, .105, 24, C(255, 148, 22), base=.058, b=.03, col_c=C(255, 226, 118), dirt=0, dome=.026)


def clip_floor(geo, y0):
    """切掉 y0 以下的部分"""
    if not geo.V:
        return Geo()
    V, F, K, D, S = geo.arrays()
    out = Geo()
    nv, nf, nk, nd = [], [], [], []
    for f in F:
        idx = f[f >= 0]
        p, k = V[idx], K[idx]
        s = p[:, 1] - y0
        if (s >= -1e-9).all():
            q, c = list(p), list(k)
        elif (s <= 0).all():
            continue
        else:
            q, c = [], []
            for i in range(len(p)):
                j = (i + 1) % len(p)
                if s[i] >= 0:
                    q.append(p[i]), c.append(k[i])
                if s[i] * s[j] < 0:
                    t = s[i] / (s[i] - s[j])
                    q.append(p[i] + (p[j] - p[i]) * t), c.append(k[i] + (k[j] - k[i]) * t)
        b = len(nv)
        nv += q
        nk += c
        nd += [D[idx[0]]] * len(q)
        if len(q) <= 4:
            nf.append([b + i for i in range(len(q))] + [-1] * (4 - len(q)))
        else:
            nf += [[b, b + i, b + i + 1, -1] for i in range(1, len(q) - 1)]
    if not nv:
        return out
    out.add(np.array(nv), np.array(nf), np.array(nk))
    out.D[0] = np.array(nd)
    return out


# ============================================================ 遠景
def haze_of(p):
    d = math.hypot(p[0], p[2])
    return C(201, 220, 220), float(np.clip(.05 + (d - 42) / 120, .05, .60))


def hz(c, h):
    return mix(np.asarray(c), h[0], h[1])


def gopuram(g, x, y, z, w, dpt, tiers, th, h, rot=0.0):
    """遠景用階梯塔門"""
    for i in range(tiers):
        t = i / tiers
        ww, dd = w * (1 - .72 * t), dpt * (1 - .66 * t)
        k = th * (1 - .35 * t)
        box(g, (x - ww / 2, y - .2, z - dd / 2), (x + ww / 2, y + k * .74, z + dd / 2), hz(tone('sand'), h), rot=rot, solid=False, skip=(0, ))
        box(g, (x - ww * .56, y + k * .70, z - dd * .57), (x + ww * .56, y + k, z + dd * .57), hz(tone('cap' if i % 2 else 'pink'), h), rot=rot, solid=False)
        box(g, (x - ww * .13, y, z - dd * .54), (x + ww * .13, y + k * .62, z + dd * .54), hz(C(66, 78, 72), h), rot=rot, solid=False)
        y += k
    lathe(g, x, z, [(w * .13, y, hz(C(150, 118, 80), h)), (w * .17, y + th * .25, hz(C(166, 136, 96), h)), (w * .10, y + th * .5, hz(C(150, 118, 80), h)), (.02, y + th * 1.1, hz(GOLD, h))], n=8)


def curved_tower(g, x, y, z, r, H, h, n=8, broken=False):
    pr = []
    m = 6
    for i in range(m + 1):
        t = i / m
        rr = r * (1 - t ** 2.2 * .78)
        c = hz(tone('sand' if i % 2 else 'pink'), h)
        if broken and t > .62:
            break
        pr += [(rr, y + H * t, c), (rr * 1.06, y + H * (t + .02), c), (rr * 1.06, y + H * (t + .05), c), (rr * .96, y + H * (t + .06), c)]
    lathe(g, x, z, pr, n=n, cap=.3)
    if not broken:
        yy = pr[-1][1]
        lathe(g, x, z, [(r * .22, yy, hz(C(150, 118, 80), h)), (r * .42, yy + H * .05, hz(C(166, 136, 96), h)), (r * .2, yy + H * .10, hz(C(150, 118, 80), h)), (.02, yy + H * .22, hz(GOLD, h))], n=n)


def giant_lotus(g, x, y, z, R, h):
    lathe(g, x, z, [(R * .75, y, hz(tone('plinth'), h)), (R * .75, y + R * .16, hz(tone('cap'), h)), (R * .5, y + R * .2, hz(tone('sand'), h)), (R * .36, y + R * .5, hz(tone('sand'), h)), (R * .5, y + R * .62, hz(tone('teal'), h))], n=12, cap=.1)
    y0 = y + R * .55
    for n, lean, L, W, off, c0, c1 in ((10, 1.12, 1.0, .62, 0, C(92, 106, 96), C(150, 156, 138)), (10, .72, 1.0, .56, .5, C(100, 112, 100), C(160, 164, 142)), (7, .34, .92, .5, 0, C(120, 124, 104), C(172, 168, 140))):
        for i in range(n):
            a = (i + off) * 2 * math.pi / n
            o = np.array([math.cos(a), 0, math.sin(a)])
            u = np.array([-math.sin(a), 0, math.cos(a)])

            def mp(aa, b, hh, o=o, u=u, lean=lean):
                aa, b, hh = np.broadcast_arrays(np.asarray(aa, float), np.asarray(b, float), np.asarray(hh, float))
                t = b / (R * L)
                th = lean * (.55 + .9 * t) if lean > .5 else lean * (1.5 - 1.3 * t)
                rr = R * .22 + b * np.sin(th) * .95 - hh * np.cos(th)
                yy = y0 + b * np.cos(th * .85) - hh * -np.sin(th) + (aa / R) ** 2 * R * .5
                return np.array([x, 0, z]) + rr[..., None] * o + aa[..., None] * u + yy[..., None] * UP
            petal(g, mp, R * L, R * W, -.06 * R, hz(c0, h), hz(c1, h), seg=4, skirt=False, back=True, dirt=0, out=o * .6 + UP * .6)
    lathe(g, x, z, [(R * .24, y0, hz(GOLD, h)), (R * .26, y0 + R * .42, hz(GOLD, h)), (R * .18, y0 + R * .47, hz(GOLD, h))], n=8, cap=.05)


def far_tree(g, x, y, z, s, h):
    tube(g, [[x, y - .3, z], [x + s * .06, y + s * .5, z], [x - s * .03, y + s * 1.0, z + s * .05]], [s * .11, s * .07, s * .05], hz(C(124, 96, 70), h), n=5)
    for i, (dx, dy, dz, r) in enumerate(((0, 1.25, 0, .5), (.38, 1.02, .1, .36), (-.3, 1.0, .28, .34))):
        blob(g, (x + dx * s, y + dy * s, z + dz * s), r * s, LEAFS[(i + int(abs(x))) % 4], sub=1, haze=h)


def far_arch(g, x, y, z, w, H, rot, h, keep=1.0):
    s, c = math.sin(rot), math.cos(rot)
    P = lambda a, b: (x + a * c, y + b, z - a * s)
    t = w * .13
    for sg in (-1, 1):
        for j in range(4):
            if sg > 0 and keep < .7 and j > 2:
                continue
            p = P(sg * w / 2, H * j / 4)
            e = t * (1.2 if j == 0 else 1)
            box(g, (p[0] - e, p[1] - .1, p[2] - e), (p[0] + e, p[1] + H / 4, p[2] + e), hz(tone('sand'), h), rot=rot, solid=False)
    n = 9
    for i in range(n):
        if (i + .5) / n > keep:
            break
        a0, a1 = math.pi * (1 - i / n), math.pi * (1 - (i + 1) / n)
        v = []
        for d in (-t, t):
            for a in (a0, a1):
                for r in (w / 2 - t, w / 2 + t):
                    q = P(math.cos(a) * r, H + math.sin(a) * r)
                    v.append([q[0] + s * d, q[1], q[2] + c * d])
        v = np.array(v)
        g.add(v[BOXF.ravel()], np.arange(24).reshape(-1, 4), hz(tone('cap' if i % 2 else 'pink'), h), out=v[BOXF].mean(1) - v.mean(0))


def waterfall(gr, x, y, z, w, H, rot, h):
    s, c = math.sin(rot), math.cos(rot)         # rot：水流朝外方向
    m = 7
    t = np.linspace(0, 1, m)
    k = mix(C(226, 240, 242), h[0], .25)
    for off, ww, sh in ((0, 1.0, 1.0), (.25, .42, 1.12)):
        out = np.array([0, .5, .9, 1.2, 1.4, 1.5, 1.6]) * .8 + off
        yy = y + .15 - np.array([0, .03, .14, .32, .55, .78, 1.0]) * H
        l = np.stack([x + s * out - c * w * ww * (.5 + .12 * t), yy, z + c * out + s * w * ww * (.5 + .12 * t)], 1)
        r = np.stack([x + s * out + c * w * ww * (.5 + .12 * t), yy, z + c * out - s * w * ww * (.5 + .12 * t)], 1)
        kk = mix(k * sh, h[0], t[:, None] ** 1.5 * .8)
        gr.add(np.vstack([l, r]), [[i, i + 1, m + i + 1, m + i] for i in range(m - 1)], np.clip(np.vstack([kk, kk]), 0, 1), dirt=0)


def far_island(g, x, y, z, rx, rz, D, seed, seg=14):
    h = haze_of((x, y, z))
    lv = [(y, 1.0, 1.05), (y - D * .10, 1.03, .95), (y - D * .22, .84, .85), (y - D * .45, .60, .86), (y - D * .72, .30, .78), (y - D, .06, .75)]
    rows = island(g, x, z, rx, rz, lv, seg=seg, seed=seed, haze=h, power=2.4, rough=.22)
    v = np.vstack([rows[0], [[x, y + .25, z]]])
    n = len(rows[0])
    gc = hz(C(148, 156, 88), h)
    g.add(v, [[i, (i + 1) % n, n] for i in range(n)], np.vstack([np.tile(gc * .92, (n, 1)), [hz(C(178, 170, 112), h)]]), dirt=0, out=UP)
    return h


def mountain_cliff(g, x, y, z, rx, rz, h_base, seed, seg=18):
    """從谷底 (h_base) 拔起的翠綠山崖（取代倒錐浮石）"""
    h = haze_of((x, y, z))
    seg = int(seg * 3.6)
    lv = [(y, 1.0, 1.06), (y - 1.2, 1.05, 1.0), (y - 3, 1.03, .90), (y - 5, 1.15, 1.0), (y - 8, 1.18, .84), (y - 12, 1.36, .94), (y - 18, 1.46, .76), (h_base, 1.85, .66)]
    rows = island(g, x, z, rx, rz, lv, seg=seg, seed=seed, pal='rock', haze=h, power=2.3, rough=.22)
    v = np.vstack([rows[0], [[x, y + .3, z]]])
    n = len(rows[0])
    for i in range(0, n, 3):
        q = np.asarray(rows[0][i], float)
        blob(g, q + [0, .3, 0], rng.uniform(1.1, 2.3), LEAFS[rng.integers(4)], sub=1, haze=h, flat=.6)
    gc = hz(C(72, 112, 56), h)
    g.add(v, [[i, (i + 1) % n, n] for i in range(n)], np.vstack([np.tile(gc * .9, (n, 1)), [hz(C(96, 134, 64), h)]]), dirt=0, out=UP)
    return h


def lotus_dome(g, x, y, z, R, h):
    """A 根部遠方標誌性的赤陶珊瑚色巨型蓮花穹頂（ref/lotus/9oqc1d.png）"""
    # 灰綠階梯基座
    box(g, (x - R * 1.35, y - 2, z - R * 1.1), (x + R * 1.35, y + R * .35, z + R * 1.1), hz(tone('plinth'), h), solid=False)
    box(g, (x - R * 1.42, y + R * .32, z - R * 1.18), (x + R * 1.42, y + R * .48, z + R * 1.18), hz(tone('cap'), h), solid=False)
    y0 = y + R * .44
    # 赤陶粉橘蓮瓣層疊穹頂（寬厚飽滿的蓮瓣剪影）
    CORAL0, CORAL1 = C(224, 136, 118), C(250, 196, 176)
    for n, lean, L, W, off, c0, c1 in ((12, .66, .95, .80, 0, CORAL0, CORAL1), (10, .42, 1.0, .72, .5, CORAL0 * 1.05, CORAL1), (8, .18, 1.0, .60, 0, C(240, 176, 150), C(250, 214, 190))):
        for i in range(n):
            a = (i + off) * 2 * math.pi / n
            o = np.array([math.cos(a), 0, math.sin(a)])
            u = np.array([-math.sin(a), 0, math.cos(a)])

            def mp(aa, b, hh, o=o, u=u, lean=lean):
                aa, b, hh = np.broadcast_arrays(np.asarray(aa, float), np.asarray(b, float), np.asarray(hh, float))
                t = b / (R * L)
                th = lean * (.55 + .85 * t) if lean > .5 else lean * (1.45 - 1.2 * t)
                rr = R * .26 + b * np.sin(th) * .96 - hh * np.cos(th)
                yy = y0 + b * np.cos(th * .88) + hh * np.sin(th) + (aa / R) ** 2 * R * .4
                return np.array([x, 0, z]) + rr[..., None] * o + aa[..., None] * u + yy[..., None] * UP
            petal(g, mp, R * L, R * W, -.05 * R, hz(c0, h), hz(c1, h), seg=4, skirt=False, back=True, dirt=0, out=o * .6 + UP * .6)
    lathe(g, x, z, [(R * .24, y0, hz(GOLD, h)), (R * .28, y0 + R * .56, hz(GOLD, h)), (.04, y0 + R * .72, hz(GOLD, h))], n=8, cap=.05)


def glass_hall(g, sglass, x, y, z, w, dpt, H, rot, h):
    """遠景神廟走廊：灰綠石壁 + 暖砂岩拱門 + 發光淺藍玻璃天窗屋頂"""
    s, c = math.sin(rot), math.cos(rot)
    box(g, (x - w / 2, y - 1, z - dpt / 2), (x + w / 2, y + H, z + dpt / 2), hz(tone('sand'), h), rot=rot, solid=False)
    box(g, (x - w * .56, y + H, z - dpt * .56), (x + w * .56, y + H + 1.0, z + dpt * .56), hz(tone('cap'), h), rot=rot, solid=False)
    # 屋頂淺藍玻璃採光天窗
    box(sglass, (x - w * .34, y + H + .95, z - dpt * .38), (x + w * .34, y + H + 1.65, z + dpt * .38), hz(C(116, 224, 232), (h[0], h[1] * .5)), rot=rot, solid=False, dirt=0)
    # 正面暖砂岩門廊框
    ox, oz = s * (dpt * .52), c * (dpt * .52)
    box(g, (x + ox - w * .32, y, z + oz - .8), (x + ox + w * .32, y + H * .85, z + oz + .8), hz(tone('tan'), h), rot=rot, solid=False)


def build_scenery(g, gr, sglass):
    # 1 北側：蓮華古城巨型赤陶珊瑚色蓮花穹頂（對照 9oqc1d.png）
    h = mountain_cliff(g, -6, 0, -64, 26, 18, -36, 45, 18)
    lotus_dome(g, -6, 0, -64, 9.0, h)
    glass_hall(g, sglass, 14, -1, -58, 12, 8, 6.5, .28, h)
    far_arch(g, -22, 0, -56, 7.5, 5.5, -.35, h, keep=1.0)
    for q in ((-20, -60, 4.8), (-14, -54, 4.2), (6, -54, 4.6), (18, -64, 5.0), (-2, -52, 3.8), (12, -52, 3.6)):
        far_tree(g, q[0], 0, q[1], q[2], h)
    waterfall(gr, -18, 0, -47, 3.2, 35, 0.0, h)
    # 2 東側：叢林山崖神廟建築群 + 瀑布 + 玻璃天窗廳
    h = mountain_cliff(g, 64, 4, -22, 22, 22, -36, 21, 18)
    glass_hall(g, sglass, 60, 4, -26, 14, 10, 7.5, .5, h)
    gopuram(g, 70, 4, -18, 10, 8, 5, 2.8, h, rot=.5)
    far_arch(g, 54, 4, -12, 7.0, 5.2, 1.1, h, keep=1.0)
    for q in ((52, -28, 4.4), (66, -34, 5.2), (74, -24, 4.2), (58, -14, 3.8), (62, -6, 4.0)):
        far_tree(g, q[0], 4, q[1], q[2], h)
    waterfall(gr, 45, 4, -20, 3.6, 39, math.atan2(-1, .25), h)
    # 3 西側：高聳山崖與砂岩拱門神廟
    h = mountain_cliff(g, -66, 7, 16, 22, 20, -36, 33, 18)
    glass_hall(g, sglass, -64, 7, 18, 13, 9, 7.0, -.4, h)
    curved_tower(g, -70, 7, 10, 3.8, 15, h, n=10)
    curved_tower(g, -60, 7, 26, 2.8, 10, h, broken=True)
    for q in ((-54, 14, 4.4), (-70, 26, 5.0), (-58, 6, 4.0), (-68, 2, 4.2)):
        far_tree(g, q[0], 7, q[1], q[2], h)
    waterfall(gr, -47, 7, 19, 3.4, 42, math.atan2(1, .2), h)
    # 4 南側：砂岩斷拱長橋與山林
    h = mountain_cliff(g, 8, 2, 62, 28, 16, -36, 57, 18)
    for i, (dx, kp) in enumerate(((-12, 1.0), (-3.5, 1.0), (5.0, .62))):
        far_arch(g, 8 + dx, 2, 58 + i * .5, 8.0, 6.2, .08, h, keep=kp)
    glass_hall(g, sglass, 22, 2, 62, 10, 8, 5.8, .2, h)
    for q in ((-10, 60, 4.6), (2, 64, 4.8), (16, 58, 4.0), (26, 66, 4.4)):
        far_tree(g, q[0], 2, q[1], q[2], h)
    waterfall(gr, 10, 2, 47, 3.0, 37, math.pi, h)
    # 5、6 四隅遠方翠綠山峰（填滿地平線，不再懸空倒掛）
    for cx, cy, cz, rx, rz, sd in ((-52, 2, -48, 20, 18, 61), (52, -1, 46, 20, 18, 67), (78, 12, 34, 24, 20, 71), (-82, 10, -36, 24, 20, 79)):
        hh = mountain_cliff(g, cx, cy, cz, rx, rz, -36, sd, 14)
        for dx, dz, s in ((-6, -5, 4.2), (6, 4, 4.8), (0, 7, 3.8)):
            far_tree(g, cx + dx, cy, cz + dz, s, hh)


# ============================================================ 後處理：剔除隱藏面、AO、風化
def face_tris(F):
    q = F[F[:, 3] >= 0]
    t = F[F[:, 3] < 0]
    return [tuple(k) for k in q.tolist()] + [tuple(k[:3]) for k in t.tolist()]


def face_normals(V, F):
    q = np.where(F[:, 3:4] < 0, F[:, [2]], F[:, [3]])[:, 0]
    n = np.cross(V[F[:, 2]] - V[F[:, 0]], V[q] - V[F[:, 1]])
    t = F[:, 3] < 0
    n[t] = np.cross(V[F[t, 1]] - V[F[t, 0]], V[F[t, 2]] - V[F[t, 0]])
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)


def make_bvh(V, F):
    return BVHTree.FromPolygons(V.tolist(), face_tris(F), all_triangles=False)


def inside(bvh, p, d):
    """沿 d 走訪：先穿出背面者表示起點在封閉實體內"""
    o = Vector(p)
    d = Vector(d)
    bal = 0
    for _ in range(80):
        loc, nn, _, _ = bvh.ray_cast(o, d)
        if loc is None:
            return False
        bal += 1 if nn.dot(d) > 0 else -1
        if bal > 0:
            return True
        o = loc + d * 1e-4
    return False


def cull(geo):
    V, F, K, D, S = geo.arrays()
    bvh = make_bvh(V, F[S])
    N = face_normals(V, F)
    keep = np.ones(len(F), bool)
    tri = F[:, 3] < 0
    P = V[np.where(F < 0, F[:, [0]], F)]
    cen = np.where(tri[:, None], P[:, :3].mean(1), P.mean(1))
    jit = np.array([.013, .021, -.017])
    for i in np.nonzero(S)[0]:
        n = N[i]
        d = n + jit
        c = cen[i] + n * .004
        if not inside(bvh, c, d):
            continue
        ok = True
        for k in range(3 if tri[i] else 4):
            if not inside(bvh, cen[i] + (P[i, k] - cen[i]) * .86 + n * .004, d):
                ok = False
                break
        keep[i] = not ok
    small = tri & S
    ar = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) / 2
    n_drop = 0
    for i in np.nonzero(small & keep & (ar < .0014))[0]:
        a, b, c = np.abs(N[i])
        o = cen[i] + N[i] * .008                 # 稍微往外後，附近兩個以上方向有鄰石 -> 在縫裡
        hit = 0
        for ax in range(3):
            d = np.zeros(3)
            d[ax] = math.copysign(1, N[i][ax])
            hit += bvh.ray_cast(o, d, .09)[0] is not None
        if hit >= 2:
            keep[i] = False
            n_drop += 1
    log('省略縫隙小三角', n_drop)
    F = F[keep]
    used = np.zeros(len(V), bool)
    used[F[F >= 0]] = True
    m = np.cumsum(used) - 1
    out = Geo()
    out.add(V[used], np.where(F >= 0, m[F], -1), K[used])
    out.D[0], out.S[0] = D[used], S[keep]
    log('隱藏面剔除', int((~keep).sum()), '/', len(keep))
    return out


def vertex_frames(V, F):
    """頂點法線與所屬面中心"""
    N = face_normals(V, F)
    tri = F[:, 3] < 0
    G = np.where(F < 0, F[:, [0]], F)
    cen = np.where(tri[:, None], V[G[:, :3]].mean(1), V[G].mean(1))
    vn, vc, cnt = np.zeros_like(V), np.zeros_like(V), np.zeros(len(V))
    for k in range(4):
        ok = F[:, k] >= 0
        np.add.at(vn, F[ok, k], N[ok])
        np.add.at(vc, F[ok, k], cen[ok])
        np.add.at(cnt, F[ok, k], 1)
    vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12
    vc /= np.maximum(cnt, 1)[:, None]
    return vn, vc


def bake_ao(V, F, bvh, rays=26, dist=2.4, off=.012, two_sided=False):
    n, c = vertex_frames(V, F)
    m = len(V)
    a = np.where(np.abs(n[:, 1:2]) > .9, np.array([[1., 0, 0]]), np.array([[0., 1, 0]]))
    t = np.cross(n, a)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-12
    b = np.cross(n, t)
    P = V + np.clip(c - V, -.06, .06) * .3 + n * off
    i = np.arange(rays)
    r = np.sqrt((i + .5) / rays)
    ph = i * 2.399963 + rng.uniform(0, 2 * math.pi, (m, 1))
    x, y, z = r * np.cos(ph), r * np.sin(ph), np.sqrt(1 - r * r)
    occ = np.zeros(m)
    cast = bvh.ray_cast
    for s in range(0, m, 8000):
        e = min(m, s + 8000)
        W = (x[s:e, :, None] * t[s:e, None] + y[s:e, :, None] * b[s:e, None] + z[None, :, None] * n[s:e, None])
        W, Q = W.tolist(), P[s:e].tolist()
        for j in range(e - s):
            q, w, tot = Q[j], W[j], 0.0
            for d in w:
                h = cast(q, d, dist)[3]
                if h is not None:
                    tot += 1 - (h / dist) ** 1.0 * .85
            occ[s + j] = tot / rays
    return 1 - occ, n


def grass_mask(V):
    """地面草地分布：0..1；避開兩座蓮花地雕與祭壇兩側的轉盤"""
    V = np.asarray(V, float)
    m = rk.smoothstep(.02, .30, fbm(V * np.array([.17, 0, .17]), 77) - .02)
    for mx, mz, r in COURT:
        m = m * rk.smoothstep(r - .1, r + 1.0, np.hypot(V[:, 0] - mx, V[:, 2] - mz))
    for d in DOORS:
        m = m * rk.smoothstep(2.6, 3.6, np.hypot(V[:, 0] - d['x'], V[:, 2] - d['z']))
    return m


def weather(V, N, K, D, ao, sky=True):
    """AO 上色、泥土、苔蘚、雨痕"""
    K = K * (1 + .09 * fbm(V * .33, 1) + .05 * vnoise(V * 1.9, 2))[:, None]
    side = np.abs(N[:, 1]) < .5
    y = V[:, 1]
    # 雨痕：垂直方向拉長的雜訊
    st = np.clip(vnoise(np.stack([V[:, 0] * 3.1, y * .35, V[:, 2] * 3.1], 1), 21) - .25, 0, 1) * side * D
    K = mix(K, K * np.array([.62, .58, .56]), (st * .55)[:, None])
    # 近地泥土
    gd = np.where(y > -.05, np.clip(1 - y / .55, 0, 1), 0) * side * D
    K = mix(K, DIRT, (gd * np.clip(.42 + .4 * fbm(V * 1.3, 31), 0, .8))[:, None])
    # 苔蘚：潮濕陰暗處與朝上面
    m = fbm(V * np.array([.55, .8, .55]), 41) + .55 * (1 - ao) + .18 * (N[:, 1] > .6) + .30 * gd - .27
    m = rk.smoothstep(0, .55, m) * D
    K = mix(K, MOSS * (1 + .25 * vnoise(V * 5, 51))[:, None], np.clip(m * .70, 0, .70)[:, None])
    gm = grass_mask(V) * (np.abs(y) < .06) * (N[:, 1] > .5)
    gc = mix(C(82, 122, 56), C(118, 142, 66), np.clip(vnoise(V * 1.7, 63) * .5 + .5, 0, 1)[:, None])
    K = mix(K, gc, (gm * .82)[:, None])
    k = np.clip((ao - .06) / .90, 0, 1) ** 1.1
    tint = mix(np.array([.30, .37, .37]), np.array([1.06, 1.03, .98]), k[:, None])
    return np.clip(K * tint, 0, 1)


def to_blender(V):
    return np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1)


def finish(name, geo, K, ao, mat, smooth=False):
    """三角化（沿 AO 較均勻的對角線切）並建立物件"""
    V, F, _, _, _ = geo.arrays()
    q = F[F[:, 3] >= 0]
    t = F[F[:, 3] < 0][:, :3]
    lum = K.sum(1)
    d1 = np.abs(lum[q[:, 0]] - lum[q[:, 2]])
    d2 = np.abs(lum[q[:, 1]] - lum[q[:, 3]])
    s = d1 <= d2
    T = np.concatenate([q[s][:, [0, 1, 2]], q[s][:, [0, 2, 3]], q[~s][:, [1, 2, 3]], q[~s][:, [1, 3, 0]], t])
    # 去除退化三角形
    ar = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1)
    T = T[ar > 1e-8]
    ob = rk.mesh_object(name, to_blender(V), T, mat, smooth=smooth)
    if len(ob.data.vertices) != len(V):
        raise RuntimeError('頂點數不符 ' + name)
    rk.set_colors(ob, np.hstack([K, np.ones((len(K), 1))]))
    return ob


# ============================================================ 建置
def build():
    rk.clean()
    M_STONE = rk.material('Stone', rough=.88, vcol=True)
    M_GREEN = rk.material('Foliage', rough=.75, vcol=True, double=True)
    M_METAL = rk.material('Bronze', rough=.42, metal=.28, vcol=True)
    M_GLASS = rk.material('LotusGlass', rough=.22, metal=.05, vcol=True, emission=(.16, .62, .68, 1))
    next(n for n in M_GLASS.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Emission Strength'].default_value = 0.55
    M_GLOW = rk.material('DoorButton', rough=.42, vcol=True, emission=(1.0, .50, .06, 1))
    next(n for n in M_GLOW.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Emission Strength'].default_value = 1.25
    floor, stone, metal, glass, gr = Geo(), Geo(), Geo(), Geo(), Green()
    build_floor(floor, gr)
    build_rim(stone, gr)
    build_mandalas(floor, metal)
    for d in DOORS:
        build_turntable(floor, metal, glass, d)
    build_stairs(stone)
    build_platforms(stone, gr, glass)
    build_walls(stone, glass, gr)
    build_rubble(stone, gr)
    arch = Geo()
    for d in DOORS:
        build_doorwall(arch, metal, glass, gr, d)
    build_pillars(arch, metal, gr)
    build_altar(arch, metal, glass)
    build_tree(arch, gr, DOORS[1])
    cliff = Geo()
    build_cliff(cliff, gr)
    build_greens(floor, gr, floor)
    log('幾何', {k: v.tris() for k, v in dict(floor=floor, stone=stone, arch=arch, cliff=cliff, metal=metal, glass=glass, green=gr.g).items()})

    # 合併後一起剔除隱藏面
    parts = [floor, stone, arch, cliff]
    allg = Geo()
    tags = []
    for i, p in enumerate(parts):
        V, F, K, D, S = p.arrays()
        allg.add(V, F, K)
        allg.D[-1], allg.S[-1] = D, S
        tags.append(np.full(len(V), i))
    V, F, K, D, S = allg.arrays()
    tag = np.concatenate(tags)
    allg2 = Geo()
    allg2.add(V, F, np.hstack([K, tag[:, None]]))
    allg2.D[0], allg2.S[0] = D, S
    cg = cull(allg2)
    V, F, K, D, S = cg.arrays()
    tag, K = K[:, 3].round().astype(int), K[:, :3]
    bvh = make_bvh(V, F)
    ao, N = bake_ao(V, F, bvh)
    log('AO', len(V), '頂點，平均', round(float(ao.mean()), 3))
    K = weather(V, N, K, D, ao)
    arena = bpy.data.objects.new('Arena', None)
    bpy.context.collection.objects.link(arena)
    kids = []
    names = ['Arena_Floor', 'Arena_Walls', 'Arena_Temple', 'Arena_Cliff']
    for i, nm in enumerate(names):
        sel = tag == i
        m = np.cumsum(sel) - 1
        fs = sel[F[:, 0]]
        sub = Geo()
        sub.add(V[sel], np.where(F[fs] >= 0, m[F[fs]], -1), K[sel])
        kids.append(finish(nm, sub, K[sel], None, M_STONE))
    # 金屬、發光淺藍玻璃與植物
    Vm, Fm, Km, Dm, _ = metal.arrays()
    aom, Nm = bake_ao(Vm, Fm, bvh, rays=16)
    kids.append(finish('Arena_Metal', metal, weather(Vm, Nm, Km, Dm, aom), None, M_METAL))
    if glass.V:
        kids.append(finish('Arena_Glass', glass, glass.arrays()[2], None, M_GLASS))
    Vg, Fg, Kg, Dg, _ = gr.g.arrays()
    aog, Ng = bake_ao(Vg + 0, Fg, bvh, rays=12, dist=1.4, off=.03)
    aog = np.clip(.35 + aog * .75, 0, 1)[:, None]
    Kg = np.clip(Kg * mix(np.array([.45, .5, .5]), np.ones(3), aog), 0, 1)
    kids.append(finish('Arena_Green', gr.g, Kg, None, M_GREEN, smooth=True))
    for o in kids:
        o.parent = arena
    log('場景完成')

    # 石門
    ds, dm, dg, dgl = Geo(), Geo(), Geo(), Geo()
    build_door(ds, dm, dg, dgl)
    ds, dm, dgl = clip_floor(ds, -1.88), clip_floor(dm, -1.88), clip_floor(dgl, -1.88)
    zc = math.sqrt(2.5 ** 2 - 1.88 ** 2) - .02
    ds.add([[-.25, -1.88, -zc], [.25, -1.88, -zc], [.25, -1.88, zc], [-.25, -1.88, zc]], [[0, 1, 2, 3]], C(48, 78, 72), out=-UP)
    V1, F1, K1, D1, _ = ds.arrays()
    V2, F2, K2, D2, _ = dm.arrays()
    bv = make_bvh(np.vstack([V1, V2]), np.vstack([F1, np.where(F2 >= 0, F2 + len(V1), -1)]))
    a1, n1 = bake_ao(V1, F1, bv, rays=40, dist=.5, off=.006)
    a2, n2 = bake_ao(V2, F2, bv, rays=30, dist=.5, off=.006)
    lift = np.array([0, 40., 0])                  # 門不沾近地泥土
    o1 = finish('d1', ds, weather(V1 + lift, n1, K1, D1, a1), None, M_STONE)
    o2 = finish('d2', dm, weather(V2 + lift, n2, K2, D2, a2), None, M_METAL)
    o3 = finish('d3', dg, dg.arrays()[2], None, M_GLOW)
    parts_d = [o1, o2, o3]
    if dgl.V:
        parts_d.append(finish('d4', dgl, dgl.arrays()[2], None, M_GLASS))
    door0 = rk.join(parts_d, 'Door_0')
    doors = [door0]
    d1 = door0.copy()                             # 共用網格資料
    d1.name = 'Door_1'
    bpy.context.collection.objects.link(d1)
    doors.append(d1)
    for o, d in zip(doors, DOORS):
        o.location = (d['x'], -d['z'], d['y'])

    # 遠景
    sg, sgr, sgl = Geo(), Geo(), Geo()
    build_scenery(sg, sgr, sgl)
    Vs, Fs, Ks, Ds, _ = sg.arrays()
    a, n = bake_ao(Vs, Fs, make_bvh(Vs, Fs), rays=12, dist=7, off=.08)
    s1 = finish('Scenery_Rocks', sg, np.clip(Ks * mix(np.array([.58, .62, .64]), np.ones(3), np.clip(a, 0, 1)[:, None]), 0, 1), None, M_STONE)
    s2 = finish('Scenery_Water', sgr, sgr.arrays()[2], None, M_GREEN, smooth=True)
    sc = bpy.data.objects.new('Scenery', None)
    bpy.context.collection.objects.link(sc)
    s1.parent = s2.parent = sc
    sc_list = [s1, s2]
    if sgl.V:
        s3 = finish('Scenery_Glass', sgl, sgl.arrays()[2], None, M_GLASS)
        s3.parent = sc
        sc_list.append(s3)
    log('遠景完成')

    for o in kids + [door0] + sc_list:
        print('  %-14s %6d tris %6d verts' % (o.name, rk.tri_count(o), len(o.data.vertices)))
    print('  Arena 合計', sum(rk.tri_count(o) for o in kids), ' Scenery 合計', sum(rk.tri_count(o) for o in sc_list))
    bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
    kw = dict(filepath=GLB, export_format='GLB', use_selection=False, export_yup=True, export_texcoords=False, export_normals=False,
              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_cameras=False, export_lights=False,
              export_animations=False, export_skins=False, export_morph=False, export_extras=False)
    ok = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in ok})
    log('輸出', os.path.getsize(GLB) // 1024, 'KB ->', pack_glb(GLB) // 1024, 'KB')


def pack_glb(path):
    """改寫 GLB：合併同位置同色的頂點、COLOR_0 轉 8 位元、索引盡量用 uint16"""
    raw = open(path, 'rb').read()
    jl = struct.unpack('<I', raw[12:16])[0]
    js = json.loads(raw[20:20 + jl])
    blob_ = raw[20 + jl + 8:]
    DT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
    NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

    def read(i):
        a = js['accessors'][i]
        bv = js['bufferViews'][a['bufferView']]
        o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        n = NC[a['type']]
        d = np.frombuffer(blob_, DT[a['componentType']], a['count'] * n, o).reshape(-1, n)
        return d.astype(float) / {5121: 255, 5123: 65535}[a['componentType']] if a.get('normalized') else d
    acc, views, out = [], [], bytearray()

    def write(arr, ctype, typ, target, **extra):
        while len(out) % 4:
            out.append(0)
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': arr.nbytes, 'target': target})
        out.extend(arr.tobytes())
        acc.append({'bufferView': len(views) - 1, 'componentType': ctype, 'count': len(arr), 'type': typ, **extra})
        return len(acc) - 1
    for m in js['meshes']:
        for pr in m['primitives']:
            pos = read(pr['attributes']['POSITION']).astype('<f4')
            col = read(pr['attributes']['COLOR_0'])
            col = np.hstack([col[:, :3], np.ones((len(col), 1))])
            c8 = np.clip(np.round(col * 255), 0, 255).astype('u1')
            idx = read(pr['indices']).ravel().astype(np.int64)
            key = np.ascontiguousarray(np.hstack([np.round(pos, 4).astype('<f4'), c8.copy().view('<f4')])).view('V16').ravel()
            _, first, inv = np.unique(key, return_index=True, return_inverse=True)
            order = np.argsort(first)                    # 保持原本的空間順序
            rank = np.empty_like(order)
            rank[order] = np.arange(len(order))
            pos, c8, idx = pos[first[order]], c8[first[order]], rank[inv.ravel()][idx]
            big = len(pos) > 65535
            pr['attributes'] = {'POSITION': write(pos, 5126, 'VEC3', 34962, min=pos.min(0).tolist(), max=pos.max(0).tolist()),
                                'COLOR_0': write(c8, 5121, 'VEC4', 34962, normalized=True)}
            pr['indices'] = write(idx.astype('<u4' if big else '<u2').reshape(-1, 1), 5125 if big else 5123, 'SCALAR', 34963)
    while len(out) % 4:
        out.append(0)
    js['accessors'], js['bufferViews'], js['buffers'] = acc, views, [{'byteLength': len(out)}]
    j = json.dumps(js, separators=(',', ':'), ensure_ascii=False).encode()
    j += b' ' * (-len(j) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(j) + len(out), len(j), 0x4E4F534A) + j + struct.pack('<II', len(out), 0x004E4942) + bytes(out))
    return os.path.getsize(path)


# ============================================================ 預覽
VIEWS = {  # 相機位置、注視點（three 座標）、焦距、解析度
    'spawnA': ((-18.5, 1.6, 0), (0, 1.5, 0), 20, (1280, 720)),
    'spawnB': ((18.5, 1.6, 0), (0, 1.5, 0), 20, (1280, 720)),
    'center': ((-2.3, 3.4, 2.4), (12, .2, -3.5), 20, (1280, 720)),
    'door0': ((-7.5, 1.6, 8.4), (0, 2.1, 7), 22, (1280, 720)),
    'door1': ((8, 1.6, -7.6), (0, 2.4, -7), 22, (1280, 720)),
    'terrace': ((-16.5, 3.1, -10), (4, .6, 3), 20, (1280, 720)),
    'lane': ((-9, 1.6, -12.4), (6, .2, -13.2), 20, (1280, 720)),
    'edge': ((-1.2, 1.6, -12.3), (.8, -7, -16.5), 20, (1280, 720)),
    'over': ((-26, 34, 32), (0, 0, 1), 32, (1500, 950)),
    'outside': ((44, 9, 40), (0, -3.5, 0), 26, (1500, 850)),
    'mandala': ((-14, 7, 5.5), (-14, 0, 0), 24, (1200, 800)),
    'pillar': ((-9, 2.0, 0.6), (-5.4, 3.6, 4), 22, (1000, 1000)),
    'corner': ((-9.5, 1.7, 13.4), (-16, 1.2, 9.4), 20, (1280, 720)),
    'doorclose': ((-3.6, 1.7, 7.4), (0, 1.9, 7), 22, (1100, 900)),
    'altar': ((-2.4, 3.6, -2.6), (.2, 2.2, .2), 24, (1100, 800)),
    'skyE': ((10, 3, 0), (60, 4, -6), 20, (1500, 700)),
    'skyN': ((0, 3, -9), (-14, -2, -60), 20, (1500, 700)),
    'skyW': ((-12, 3, 0), (-60, 6, 6), 20, (1500, 700)),
    'skyS': ((0, 3, 11), (8, 1, 60), 20, (1500, 700)),
    'cover': ((-13.2, 1.7, -8.2), (-8, 1.3, -5.6), 22, (1280, 720)),
}


def preview(outdir, names):
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    os.makedirs(outdir, exist_ok=True)
    cam, made = rk.studio(bg=(.62, .74, .95), floor=False)
    for o in made:
        if o.name.startswith('_Sun'):
            bpy.data.objects.remove(o)
    sun = bpy.data.lights.new('S', 'SUN')
    sun.energy, sun.angle, sun.color = 3.6, .012, (1, .84, .62)
    so = bpy.data.objects.new('S', sun)
    d = Vector((-.55, -.62, .70)).normalized()    # 指向太陽（Blender 座標），仰角約 40 度
    so.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    bpy.context.collection.objects.link(so)
    sc = bpy.context.scene
    w = sc.world.node_tree
    bg = next(n for n in w.nodes if n.type == 'BACKGROUND')
    # 天空漸層（只影響背景觀感）
    tc, sep, ramp = w.nodes.new('ShaderNodeTexCoord'), w.nodes.new('ShaderNodeSeparateXYZ'), w.nodes.new('ShaderNodeValToRGB')
    w.links.new(tc.outputs['Generated'], sep.inputs[0])
    w.links.new(sep.outputs['Z'], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (.74, .84, .88, 1)
    e[1].position, e[1].color = .55, (.18, .44, .76, 1)
    k = e.new(.10)
    k.color = (.76, .85, .88, 1)
    w.links.new(ramp.outputs['Color'], bg.inputs[0])
    bg.inputs[1].default_value = .72
    try:
        sc.eevee.taa_render_samples = 24
        sc.eevee.use_raytracing = False
    except Exception:
        pass
    if os.environ.get('CLOSED') is None:
        pass
    for n in names:
        p, t, lens, res = VIEWS[n]
        p, t = (Vector((k[0], -k[2], k[1])) for k in (p, t))
        cam.location = p
        cam.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()
        cam.data.type, cam.data.lens = 'PERSP', lens
        cam.data.clip_end, cam.data.clip_start = 500, .05
        sc.render.resolution_x, sc.render.resolution_y = res
        sc.render.filepath = os.path.join(outdir, n + '.png')
        bpy.ops.render.render(write_still=True)
        log('算圖', n)


# ============================================================ 碰撞檢查
def check():
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    vs, fs, n = [], [], 0
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.name.startswith('Arena_') and o.name != 'Arena_Green':
            v = rk.co_array(o)
            f = np.empty(len(o.data.loops), dtype=int)
            o.data.loops.foreach_get('vertex_index', f)
            vs.append(np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1))
            fs.append(f.reshape(-1, 3) + n)
            n += len(v)
    vis = BVHTree.FromPolygons(np.vstack(vs).tolist(), np.vstack(fs).tolist(), all_triangles=True)
    g = Geo()
    for b in BOXES:
        box(g, (b['x'] - b['sx'] / 2, b['y'] - b['sy'] / 2, b['z'] - b['sz'] / 2), (b['x'] + b['sx'] / 2, b['y'] + b['sy'] / 2, b['z'] + b['sz'] / 2), (1, 1, 1))
    for c in CYLS:
        lathe(g, c['x'], c['z'], [(c['r'], c['y0'], (1, 1, 1)), (c['r'], c['y1'], (1, 1, 1))], n=64, cap=0)
    V, F, *_ = g.arrays()
    col = make_bvh(V, F)

    def area(x, y, z):
        """圓形門洞附近另計（方塊階梯本來就只是近似）"""
        for d in DOORS:
            if abs(x) < 1.2 and math.hypot(y - d['y'], z - d['z']) < 3.2:
                return 'door-opening'
        return 'general'
    # 1. 站立面：由上往下比較高度（牆緣 8 公分內的落差交給第 2 項）
    dn, res = (0, -1, 0), []
    for x in np.arange(-21.95, 22, .1):
        for z in np.arange(-14.95, 15, .1):
            u = col.ray_cast((x, 3.45, z), (0, 1, 0))
            a = col.ray_cast((x, 3.45, z), dn)
            if a[0] is None or (u[0] and u[1].y > 0):
                continue
            h = a[0].y
            if any(abs((col.ray_cast((x + dx, 3.45, z + dz), dn)[0] or Vector((0, -99, 0))).y - h) > .02 for dx, dz in ((.08, 0), (-.08, 0), (0, .08), (0, -.08), (.06, .06), (-.06, .06), (.06, -.06), (-.06, -.06))):
                continue
            v = vis.ray_cast((x, 3.45, z), dn)
            res.append((abs((v[0].y if v[0] else -99) - h), area(x, h, z), x, h, z))
    for k in ('general', 'door-opening'):
        r = sorted([q for q in res if q[1] == k], reverse=True)
        d = np.array([q[0] for q in r])
        print('[站立面]', k, len(r), '點  最大 %.3f  99.9%% %.3f  超過 5cm: %d' % (d.max(), np.quantile(d, .999), (d > .05).sum()), [tuple(round(float(t), 2) for t in q[2:]) for q in r[:4]])

    # 2. 雙向最近表面距離
    def solid(p, e=0.0):
        """點是否在任一碰撞體內（e>0 表示需深入 e）"""
        x, y, z = p
        for b in BOXES:
            if abs(x - b['x']) < b['sx'] / 2 - e and abs(y - b['y']) < b['sy'] / 2 - e and abs(z - b['z']) < b['sz'] / 2 - e:
                return True
        return any(c['y0'] + e < y < c['y1'] - e and math.hypot(x - c['x'], z - c['z']) < c['r'] - e for c in CYLS)
    out = {}

    def note(way, kind, p, d):
        out.setdefault((way, kind if area(*p) == 'general' or kind != 'x' else 'door-opening'), []).append((d, *p))
    st = .12
    for b in BOXES:
        h = np.array([b['sx'], b['sy'], b['sz']]) / 2
        c = np.array([b['x'], b['y'], b['z']])
        for ax in range(3):
            o = [k for k in range(3) if k != ax]
            g0, g1 = (np.linspace(-h[k] + .01, h[k] - .01, max(2, int(2 * h[k] / st))) for k in o)
            for s in (-1, 1):
                if ax == 1 and s < 0:
                    continue
                for u in g0:
                    for w in g1:
                        p = np.zeros(3)
                        p[ax], p[o[0]], p[o[1]] = s * h[ax], u, w
                        q = p + c
                        nn = np.zeros(3)
                        nn[ax] = s
                        if q[1] > 3.5 or solid(q + nn * .004, 0) or q[1] < -.4:
                            continue
                        note('碰撞體->模型', b['kind'], q, vis.find_nearest(q.tolist())[3])
    for c in CYLS:
        for y in np.arange(c['y0'] + .02, min(c['y1'], 3.5), st):
            for a in np.arange(0, 6.28, .2):
                q = np.array([c['x'] + c['r'] * math.cos(a), y, c['z'] + c['r'] * math.sin(a)])
                note('碰撞體->模型', c['kind'], q, vis.find_nearest(q.tolist())[3])
    VV, FF = np.vstack(vs), np.vstack(fs)
    P = VV[FF]
    for w in ((1, 0, 0), (0, 1, 0), (0, 0, 1), (1 / 3, 1 / 3, 1 / 3), (.5, .5, 0), (0, .5, .5), (.5, 0, .5)):
        Q = np.tensordot(np.array(w), P, (0, 1))
        Q = Q[(Q[:, 1] > .002) & (Q[:, 1] < 3.5)]
        for q in Q:
            if solid(q):
                continue
            d = col.find_nearest(q.tolist())[3]
            k = 'door-opening' if area(*q) != 'general' else '一般'
            out.setdefault(('模型->碰撞體', k), []).append((d, *q))
    for k, r in sorted(out.items()):
        r.sort(reverse=True)
        d = np.array([q[0] for q in r])
        print('[%s] %-14s %6d 點  最大 %.3f  99%% %.3f  超過 6cm: %d' % (*k, len(r), d.max(), np.quantile(d, .99), (d > .06).sum()), [tuple(round(float(t), 2) for t in q[1:]) for q in r[:4]])


if __name__ == '__main__':
    if MODE == 'preview':
        preview(ARGS[1], ARGS[2:] or list(VIEWS))
    elif MODE == 'check':
        check()
    else:
        build()
