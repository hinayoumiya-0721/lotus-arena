"""牢大（內建角色，識別字 lao_da）：分件放樣 + 內嵌貼圖 + 解析式權重 -> 骨架 -> IK 動畫 -> GLB
紫金籃球員：光頭、24 號球衣（胸前 24、背後「牢大 24」）、右臂壓縮袖、左腕護腕、護膝、高筒球鞋；
籃球綁在獨立的 ball 骨（運球時離手），冰紅茶綁在左手，平常由遊戲隱藏。
用法:
  blender -b -P blender/lao_da.py -- export
  blender -b -P blender/lao_da.py -- preview <目錄> [片段,片段…]
"""
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import rigkit as rk
from animekit import nose
from rigkit import R, Rig, frame_from, keys, lerp, smoothstep, srgb

ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'assets', 'lao_da.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 配色（sRGB 0-255）
SKIN = (142, 92, 62)
SKIN_D = (112, 70, 46)
SKIN_L = (164, 110, 76)
PURPLE = (92, 46, 146)
PURPLE_D = (62, 30, 104)
KNIT = (58, 36, 92)
GOLD = (250, 184, 48)
WHITE = (244, 242, 236)
BALL = (226, 108, 38)
SEAM = (44, 24, 20)
TEA = (206, 116, 34)
TEA_CAP = (222, 48, 40)
PURE = (255, 255, 255)

# ------------------------------------------------------------ 關節位置（左側 +X，公尺；面向 -Y，Z 向上）；全部再乘 K 放大
DZ, K = 0.020, 1.06
ARM_A = math.radians(42)
AD = np.array([math.sin(ARM_A), 0.0, -math.cos(ARM_A)])
AN = np.array([-math.cos(ARM_A), 0.0, -math.sin(ARM_A)])
AT = np.array([0.0, -1.0, 0.0])
S = np.array([0.178, 0.012, 1.358])
L1, L2 = 0.282, 0.262
E = S + AD * L1
W = E + AD * L2
HIP = np.array([0.090, 0.008, 0.875])
KNEE = np.array([0.108, -0.004, 0.478])
ANK = np.array([0.122, 0.022, 0.105])
SPLAY = math.radians(10)
KN_A, KN_B, J_A, J_B = 0.098, 0.093, 0.150, 0.138
TH1, TH2 = np.array([0.029, 0.035, 0.008]), np.array([0.058, 0.062, 0.016])


def hand_pt(u, v, w):
    return W + AD * u + AT * v + AN * w


def lin(c):
    return srgb(*np.clip(c, 0, 255))[:3]


def warp(V):
    V = np.array(V, float)
    V[..., 2] += DZ * np.clip((V[..., 2] - 0.105) / (0.86 - 0.105), 0, 1)
    return V * K


def swap(n):
    return n[:-2] + {'_L': '_R', '_R': '_L'}[n[-2:]] if n[-2:] in ('_L', '_R') else n


# ------------------------------------------------------------ 幾何工具
def orient(V, F):
    c = V.mean(0)
    vol = 0.0
    for f in F:
        a = V[f[0]] - c
        for i in range(1, len(f) - 1):
            vol += a @ np.cross(V[f[i]] - c, V[f[i + 1]] - c)
    return [tuple(f[::-1]) for f in F] if vol < 0 else [tuple(f) for f in F]


def sring(c, ax, ay, rx, ry, n, p=2.0, ph=0.0, ry2=None):
    a = ph + 2 * np.pi * np.arange(n) / n
    ca, sa = np.cos(a), np.sin(a)
    x = np.sign(ca) * np.abs(ca) ** (2 / p) * rx
    y = np.sign(sa) * np.abs(sa) ** (2 / p)
    y = np.where(y >= 0, y * ry, y * (ry if ry2 is None else ry2))
    return np.asarray(c, float) + x[:, None] * np.asarray(ax, float) + y[:, None] * np.asarray(ay, float)


def loft(rings, cap0=True, cap1=True, closed=True):
    n = len(rings[0])
    V = np.concatenate([np.asarray(r, float) for r in rings])
    F = []
    for i in range(len(rings) - 1):
        for j in range(n if closed else n - 1):
            k = (j + 1) % n
            F.append((i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j))
    if cap0:
        F.append(tuple(range(n))[::-1])
    if cap1:
        F.append(tuple((len(rings) - 1) * n + j for j in range(n)))
    return V, F


def cyl(c, axis, prof, n=12, up=(0, 0, 1)):
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    s = np.cross(axis, up)
    if np.linalg.norm(s) < 1e-4:
        s = np.cross(axis, (0, 1, 0))
    s /= np.linalg.norm(s)
    u = np.cross(s, axis)
    return loft([sring(np.asarray(c) + axis * d, s, u, r, r, n, ph=np.pi / n) for d, r in prof])


def cone(base, axis, height, r0, r1=0.002, n=8):
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    up = (0, 0, 1) if abs(axis[2]) < 0.9 else (1, 0, 0)
    s = np.cross(axis, up)
    s /= np.linalg.norm(s)
    u = np.cross(s, axis)
    b = np.asarray(base, float)
    return loft([
        sring(b, s, u, r0, r0, n),
        sring(b + axis * (height * 0.55), s, u, r0 * 0.52 + r1 * 0.48, r0 * 0.52 + r1 * 0.48, n),
        sring(b + axis * height, s, u, r1, r1, n),
    ])


def box(c, size, bevel=0.0, rot=None):
    hx, hy, hz = np.asarray(size) / 2
    if bevel <= 0:
        V = np.array([(x * hx, y * hy, z * hz) for z in (-1, 1) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        F = [(3, 2, 1, 0), (4, 5, 6, 7)] + [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)]
    else:
        b = min(bevel, hx * 0.45, hy * 0.45)

        def oct_(ix, iy, z):
            return [(ix, -iy + b, z), (ix, iy - b, z), (ix - b, iy, z), (-ix + b, iy, z),
                    (-ix, iy - b, z), (-ix, -iy + b, z), (-ix + b, -iy, z), (ix - b, -iy, z)]
        V, F = loft([oct_(hx - b * .7, hy - b * .7, -hz), oct_(hx, hy, -hz + b), oct_(hx, hy, hz - b), oct_(hx - b * .7, hy - b * .7, hz)])
    if rot is not None:
        V = V @ np.array(rot.to_3x3()).T
    return V + np.asarray(c, float), F


def face_to(V, F, want):
    want = np.asarray(want, float)
    out = []
    for f in F:
        n = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])
        out.append(tuple(f) if n @ want >= 0 else tuple(f[::-1]))
    return V, out


def bvh_of(VF):
    V, F = VF
    return BVHTree.FromPolygons([Vector(v) for v in V], orient(np.asarray(V, float), F))


def cast(tree, o, d):
    d = Vector(d).normalized()
    h = tree.ray_cast(Vector(o), d)
    if h[0] is None:
        h = tree.find_nearest(Vector(o) + d * 0.9)
        return h[0], h[1]
    return h[0], h[1]


def ribbon(tree, pts, d, width, off=0.0025, step=0.014, tent=True):
    pts = [Vector(p) for p in pts]
    Q, T = [], []
    tot = max(1e-6, sum((b - a).length for a, b in zip(pts, pts[1:])))
    acc = 0.0
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        n = max(1, math.ceil((b - a).length / step))
        for j in range(n + (i == len(pts) - 2)):
            Q.append(a.lerp(b, j / n))
            T.append((acc + (b - a).length * j / n) / tot)
        acc += (b - a).length
    dn = Vector(d).normalized()
    V, F = [], []
    for i, q in enumerate(Q):
        t0 = (q - Q[i - 1]).normalized() if i else None
        t1 = (Q[i + 1] - q).normalized() if i < len(Q) - 1 else None
        t0, t1 = t0 or t1, t1 or t0
        s0, s1 = t0.cross(dn).normalized(), t1.cross(dn).normalized()
        s = (s0 + s1).normalized()
        s = s / max(0.5, s.dot(s0))
        w = width(T[i]) if callable(width) else width
        for side in (-1, 0, 1) if tent else (-1, 1):
            p = q + s * (side * w)
            h, n = cast(tree, p - dn * 0.6, dn)
            n = n if n.dot(dn) < 0 else -n
            V.append(np.array(h + n * (off if side == 0 or not tent else -0.0005)))
    m = 3 if tent else 2
    for i in range(len(Q) - 1):
        for j in range(m - 1):
            F.append((i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1))
    return face_to(np.array(V), F, -dn)


def decal(tree, V2, F, d, off, sx=0.016, sz=0.024, right=(1, 0, 0), org=(0, 0, 0)):
    bm = bmesh.new()
    vs = [bm.verts.new((v[0], v[1], 0)) for v in V2]
    for f in F:
        bm.faces.new([vs[i] for i in f])
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for k in range(2):
        lo_x = min(v.co.x for v in bm.verts)
        hi_x = max(v.co.x for v in bm.verts)
        lo_y = min(v.co.y for v in bm.verts)
        hi_y = max(v.co.y for v in bm.verts)
        for ax, lo, hi, st in ((0, lo_x, hi_x, sx), (1, lo_y, hi_y, sz)):
            t = lo + st
            while t < hi - 1e-4:
                bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                                       plane_co=(t, 0, 0) if ax == 0 else (0, t, 0),
                                       plane_no=(1, 0, 0) if ax == 0 else (0, 1, 0))
                t += st
    dn = Vector(d).normalized()
    r = Vector(right).normalized()
    u = r.cross(dn).normalized()
    if u.z < 0:
        u = -u
    out = []
    for v in bm.verts:
        o = Vector(org) + r * v.co.x + u * v.co.y
        h, n = cast(tree, o - dn * 0.6, dn)
        out.append(np.array(h + (n if n.dot(dn) < 0 else -n) * off))
    F2 = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return face_to(np.array(out), F2, -dn)


def tri_sym(V, F):
    out = []
    for f in F:
        if len(f) == 4:
            a, b, c, d = f
            out += [(a, b, c), (a, c, d)]
        else:
            out.append(tuple(f))
    return V, out


# ------------------------------------------------------------ 網格累積器（含 UV 貼圖）
TEXN = 512
SWATCH = (485 / TEXN, 485 / TEXN)


class Build:
    def __init__(self, name):
        self.name = name
        self.v, self.f, self.c, self.sm, self.w, self.k, self.uv = [], [], [], [], [], [], []

    def add(self, VF, color, weight, mirror=False, smooth=True, fix=True, vcol=None, ao=1.0, uv=None, uvm=None):
        V, F = np.asarray(VF[0], float), VF[1]
        if fix:
            F = orient(V, F)
        if vcol is not None:
            vc = [lin(c) for c in vcol]
            fc = [[vc[i] for i in f] for f in F]
        else:
            fc = [[lin(color(i, V[list(f)].mean(0)) if callable(color) else color)] * len(f) for i, f in enumerate(F)]
        w = weight(V) if callable(weight) else {weight: np.ones(len(V))}
        w = {k: np.broadcast_to(a, (len(V),)) for k, a in w.items()}
        tc = lambda fn: [fn(f) if fn else [SWATCH] * len(f) for f in F]
        if mirror != 'only':
            self._push(V, F, fc, w, smooth, ao, tc(uv))
        if mirror:
            self._push(V * (-1, 1, 1), [f[::-1] for f in F], [c[::-1] for c in fc], {swap(k): a for k, a in w.items()}, smooth, ao, [t[::-1] for t in tc(uvm or uv)])

    def _push(self, V, F, fc, w, smooth, ao, uv):
        b = sum(len(a) for a in self.v)
        self.v.append(V)
        self.k.append(np.full(len(V), ao))
        self.f += [tuple(i + b for i in f) for f in F]
        self.c += fc
        self.uv += uv
        self.sm += [smooth] * len(F)
        self.w.append((b, len(V), w))

    def finish(self, mat, sharp=38, tall=True):
        V = np.concatenate(self.v)
        ob = rk.mesh_object(self.name, warp(V) if tall else V, self.f, mat)
        me = ob.data
        assert len(me.polygons) == len(self.f), self.name + ' 有退化面'
        me.set_sharp_from_angle(angle=math.radians(sharp))
        me.polygons.foreach_set('use_smooth', self.sm)
        if any(t != SWATCH for f in self.uv for t in f):
            me.uv_layers.new(name='UV').data.foreach_set('uv', np.array([t for f in self.uv for t in f], np.float32).ravel())
        W_ = {}
        for b, n, w in self.w:
            for k, a in w.items():
                W_.setdefault(k, np.zeros(len(V)))[b:b + n] = a
        rk.set_weights(ob, W_)
        return ob

    def paint(self, ob, ao):
        li = np.empty(len(ob.data.loops), dtype=np.int32)
        ob.data.loops.foreach_get('vertex_index', li)
        c = np.array([x for f in self.c for x in f])
        ao = 1 - (1 - ao) * np.concatenate(self.k)
        k = ao[li][:, None]
        c = c * (np.array([0.52, 0.48, 0.50]) * (1 - k) + k)
        at = ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        at.data.foreach_set('color', np.concatenate([c, np.ones((len(c), 1))], 1).astype(np.float32).ravel())
        ob.data.color_attributes.active_color = at
        ob.data.color_attributes.render_color_index = 0


# ------------------------------------------------------------ 權重函式
def mix(a, b, k):
    out = {}
    for n, x in a.items():
        out[n] = out.get(n, 0) + x * (1 - k)
    for n, x in b.items():
        out[n] = out.get(n, 0) + x * k
    return out


def w_torso(V):
    x, z = V[:, 0], V[:, 2]
    a = smoothstep(0.93, 1.09, z)
    b = smoothstep(1.12, 1.29, z)
    w = {'hips': 1 - a, 'spine': a * (1 - b), 'chest': a * b}
    cl = 0.68 * smoothstep(0.08, 0.165, np.abs(x)) * smoothstep(1.27, 1.39, z)
    th = 0.30 * (1 - smoothstep(0.83, 0.96, z)) * smoothstep(0.0, 0.10, np.abs(x))
    for sd, m in (('_L', x > 0), ('_R', x <= 0)):
        w = mix(w, {'clavicle' + sd: 1.0}, cl * m)
        w = mix(w, {'thigh' + sd: 1.0}, th * m)
    return w


def w_arm(V):
    s = (V - S) @ AD
    k = 1 - smoothstep(-0.07, 0.02, s)
    e = smoothstep(L1 - 0.055, L1 + 0.055, s)
    h = smoothstep(L1 + L2 - 0.034, L1 + L2 + 0.016, s)
    return {'clavicle_L': k * 0.6, 'upperarm_L': (1 - k * 0.6) * (1 - e), 'forearm_L': e * (1 - h), 'hand_L': e * h}


def w_finger(a, kn, jt):
    def f(V):
        u = (V - W) @ AD
        k1 = smoothstep(kn - 0.010, kn + 0.010, u)
        k2 = smoothstep(jt - 0.010, jt + 0.010, u)
        return {'hand_L': 1 - k1, a + '1_L': k1 * (1 - k2), a + '2_L': k1 * k2}
    return f


def w_leg(V):
    z = V[:, 2]
    t = 1 - smoothstep(0.84, 0.93, z)
    k = 1 - smoothstep(0.415, 0.545, z)
    f = 1 - smoothstep(0.10, 0.145, z)
    return {'hips': 1 - t, 'thigh_L': t * (1 - k), 'shin_L': t * k * (1 - f), 'foot_L': t * k * f}


def w_pelvis(V):
    x, z = V[:, 0], V[:, 2]
    k = 0.58 * (1 - smoothstep(0.77, 0.90, z)) * smoothstep(0.0, 0.10, np.abs(x))
    return {'hips': 1 - k, 'thigh_L': k * (x > 0), 'thigh_R': k * (x <= 0)}


def w_neck(V):
    z = V[:, 2]
    a = smoothstep(1.44, 1.48, z)
    b = smoothstep(1.495, 1.545, z)
    return {'chest': 1 - a, 'neck': a * (1 - b), 'head': a * b}


# ============================================================ 內嵌貼圖（512x512，零外部檔）
FONTS = {}


def text2d(body, font, width, height, spacing=1.02):
    path = 'C:/Windows/Fonts/' + font
    if font not in FONTS:
        FONTS[font] = bpy.data.fonts.load(path)
    cu = bpy.data.curves.new('_t', 'FONT')
    cu.body = body
    cu.font = FONTS[font]
    cu.resolution_u = 2
    cu.space_character = spacing
    ob = bpy.data.objects.new('_t', cu)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    V = np.array([v.co[:2] for v in me.vertices])
    F = [tuple(p.vertices) for p in me.polygons]
    bpy.data.objects.remove(ob)
    lo, hi = V.min(0), V.max(0)
    V = (V - (lo + hi) / 2) / np.maximum(hi - lo, 1e-6) * (width, height)
    return V, F


SS = 2
CANVAS = np.ones((TEXN * SS, TEXN * SS, 3), np.float32)  # 純白底（SWATCH 點也保持純白）


class Chart:
    def __init__(self, px, dom):
        self.px = px
        self.dom = dom

    def to(self, x, y):
        a, b, w, h = self.px
        x0, x1, y0, y1 = self.dom
        return a + (x - x0) / (x1 - x0) * w, b + (y - y0) / (y1 - y0) * h

    def uv(self, x, y):
        a, b, w, h = self.px
        u, v = self.to(x, y)
        return min(max(u, a + 0.8), a + w - 0.8) / TEXN, min(max(v, b + 0.8), b + h - 0.8) / TEXN

    def fill(self, pts, col):
        P = np.array([self.to(*p) for p in pts]) * SS
        a, b, w, h = np.array(self.px) * SS
        x0, x1 = max(a, int(P[:, 0].min())), min(a + w, int(P[:, 0].max()) + 2)
        y0, y1 = max(b, int(P[:, 1].min())), min(b + h, int(P[:, 1].max()) + 2)
        if x1 <= x0 or y1 <= y0:
            return
        X, Y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        m = np.zeros(X.shape, bool)
        for (ax, ay), (bx, by) in zip(P, np.roll(P, -1, 0)):
            c = (ay > Y) != (by > Y)
            m ^= c & (X < (bx - ax) * (Y - ay) / np.where(c, by - ay, 1.0) + ax)
        CANVAS[y0:y1, x0:x1][m] = np.array(col, np.float32) / 255.0

    def rect(self, x0, x1, y0, y1, col):
        self.fill([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], col)

    def text(self, s, w, h, x, y, col, font='msjhbd.ttc', spacing=1.06):
        V, F = text2d(s, font, w, h, spacing)
        for f in F:
            self.fill([(V[i][0] + x, V[i][1] + y) for i in f], col)


# 貼圖配置：球衣正面、背面、褲管
CF = Chart((4, 240, 196, 260), (-0.21, 0.21, 0.87, 1.44))
CB = Chart((208, 240, 196, 260), (-0.21, 0.21, 0.87, 1.44))
CS = Chart((4, 8, 224, 224), (0.0, 1.0, 0.56, 0.86))


def outlined(ch, s, w, h, x, y, col, rim, font, t=0.006):
    """粗描邊的字：先用外框色往八個方向各畫一次"""
    for a in range(12):
        ch.text(s, w, h, x + t * math.cos(a * math.pi / 6), y + t * math.sin(a * math.pi / 6), rim, font)
    ch.text(s, w, h, x, y, col, font)


for ch, front in ((CF, True), (CB, False)):
    ch.rect(-0.21, 0.21, 0.87, 1.44, PURPLE)
    for sg in (-1, 1):
        ch.fill([(sg * 0.21, 0.87), (sg * 0.122, 0.87), (sg * 0.130, 1.10), (sg * 0.148, 1.27), (sg * 0.21, 1.27)], WHITE)
        ch.fill([(sg * 0.21, 0.87), (sg * 0.130, 0.87), (sg * 0.138, 1.10), (sg * 0.156, 1.27), (sg * 0.21, 1.27)], GOLD)
        # 袖洞：外白、中金、內為皮膚
        for k, c in ((0.0, WHITE), (0.008, GOLD), (0.018, SKIN)):
            ch.fill([(sg * 0.22, 1.235 + k), (sg * (0.164 + k), 1.250 + k), (sg * (0.128 + k), 1.320), (sg * (0.112 + k), 1.45), (sg * 0.22, 1.45)], c)
    low = 1.352 if front else 1.402
    for k, c in ((0.0, WHITE), (0.009, GOLD), (0.019, SKIN)):
        if front:
            ch.fill([(-0.074 + k, 1.45), (-0.050 + k * 0.8, 1.395), (0, low - 0.012 + k * 1.3), (0.050 - k * 0.8, 1.395), (0.074 - k, 1.45)], c)
        else:
            ch.fill([(-0.074 + k, 1.45), (-0.046 + k, low + k), (0.046 - k, low + k), (0.074 - k, 1.45)], c)
outlined(CF, '24', 0.150, 0.122, 0.0, 1.170, WHITE, GOLD, 'ariblk.ttf')
outlined(CB, '牢大', 0.150, 0.068, 0.0, 1.322, GOLD, PURPLE_D, 'msjhbd.ttc', 0.004)
outlined(CB, '24', 0.186, 0.140, 0.0, 1.180, WHITE, GOLD, 'ariblk.ttf')
# 褲管（橫軸 0..1 繞一圈，0.5 為正外側）
CS.rect(0, 1, 0.56, 0.86, PURPLE)
CS.fill([(0.405, 0.86), (0.595, 0.86), (0.625, 0.56), (0.375, 0.56)], WHITE)
CS.fill([(0.425, 0.86), (0.575, 0.86), (0.605, 0.56), (0.395, 0.56)], GOLD)
CS.rect(0, 1, 0.56, 0.572, WHITE)
CS.rect(0, 1, 0.572, 0.584, GOLD)

JIMG = bpy.data.images.new('LaodaAtlas', TEXN, TEXN, alpha=False)
_px = CANVAS.reshape(TEXN, SS, TEXN, SS, 3).mean((1, 3))
JIMG.pixels.foreach_set(np.concatenate([_px, np.ones((TEXN, TEXN, 1), np.float32)], 2).ravel().astype(np.float32))
JIMG.update()
JIMG.pack()

# ============================================================ L_Body：球衣、球褲、腿、球鞋
body = Build('L_Body')
TORSO = [
    (0.875, 0.140, 0.100, 0.104, 2.4), (0.915, 0.142, 0.102, 0.106, 2.4), (0.985, 0.138, 0.100, 0.104, 2.35),
    (1.060, 0.138, 0.102, 0.104, 2.35), (1.140, 0.154, 0.114, 0.112, 2.4), (1.220, 0.174, 0.124, 0.120, 2.5),
    (1.300, 0.186, 0.124, 0.124, 2.5), (1.365, 0.176, 0.108, 0.116, 2.4), (1.408, 0.140, 0.086, 0.096, 2.2),
    (1.436, 0.092, 0.066, 0.076, 2.1),
]
NT = 32
tr = [sring((0, 0.008, z), (1, 0, 0), (0, -1, 0), hw, yf, NT, p, -math.pi / 2, yb) for z, hw, yf, yb, p in TORSO]
TV, TF = tri_sym(*loft(tr))


def torso_uv(f):
    if len(f) > 4 or max(f) >= NT * len(TORSO):
        return [SWATCH] * len(f)
    ch = CF if TV[list(f)].mean(0)[1] < 0.008 else CB
    sg = 1 if ch is CF else -1
    return [ch.uv(sg * np.clip(TV[i, 0], -0.20, 0.20), np.clip(TV[i, 2], 0.875, 1.435)) for i in f]


body.add((TV, TF), PURE, w_torso, uv=torso_uv)
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 0.98, 16) for y, z, r in
               ((0.010, 1.395, 0.074), (0.010, 1.430, 0.066), (0.008, 1.470, 0.060), (0.006, 1.515, 0.058), (0.004, 1.550, 0.058))]), SKIN, w_neck)
# 球褲：寬鬆、褲口在膝蓋上方
PELV = [(0.780, 0.150, 0.112, 0.118, 2.5), (0.830, 0.154, 0.112, 0.120, 2.5), (0.882, 0.145, 0.106, 0.110, 2.45), (0.900, 0.143, 0.104, 0.108, 2.4)]
body.add(loft([sring((0, 0.008, z), (1, 0, 0), (0, -1, 0), hw, yf, 20, p, 0, yb) for z, hw, yf, yb, p in PELV]), PURPLE, w_pelvis)
SHORT = [(0.850, 0.082, 0.100), (0.780, 0.090, 0.106), (0.700, 0.096, 0.110), (0.620, 0.101, 0.114), (0.565, 0.104, 0.116), (0.560, 0.094, 0.106)]
NS = 20
hipx = lambda z: HIP[0] + (KNEE[0] - HIP[0]) * (0.875 - z) / 0.397
SHV, SHF = loft([sring((hipx(z) + 0.004, 0.006, z), (-1, 0, 0), (0, -1, 0), rx, ry, NS, 2.3) for z, rx, ry in SHORT], False, True)


def short_uv(f):
    if len(f) > 4 or max(f) >= NS * 5:
        return [SWATCH] * len(f)
    js = [i % NS for i in f]
    if max(js) - min(js) > NS // 2:
        js = [j or NS for j in js]
    return [CS.uv(j / NS, SHORT[i // NS][0]) for i, j in zip(f, js)]


body.add((SHV, SHF), lambda i, c: PURE if i < NS * 4 else PURPLE_D, w_leg, mirror=True, uv=short_uv)
V24, F24 = text2d('24', 'ariblk.ttf', 0.062, 0.050)
ST = bvh_of((SHV, SHF))
for off, col, gr in ((0.0028, GOLD, 0.003), (0.0046, WHITE, 0.0)):
    for a in range(8 if gr else 1):
        q = V24 + (gr * math.cos(a * math.pi / 4), gr * math.sin(a * math.pi / 4))
        body.add(decal(ST, [(x, z) for x, z in q], F24, (0, 1, 0), off, 0.03, 0.03, org=(hipx(0.625) + 0.012, 0, 0.625)), col, w_leg, fix=False, ao=0.2)
        if gr and a > 5:
            break
legx = lambda z: KNEE[0] + (ANK[0] - KNEE[0]) * (0.478 - z) / 0.373 if z < 0.478 else hipx(z)
LEG = [(0.640, 0.066, 0.074), (0.560, 0.060, 0.068), (0.480, 0.054, 0.060), (0.400, 0.052, 0.060), (0.330, 0.055, 0.064), (0.250, 0.044, 0.050), (0.170, 0.033, 0.037), (0.110, 0.031, 0.035)]
body.add(loft([sring((legx(z), 0.004 + 0.014 * (z < 0.42), z), (1, 0, 0), (0, -1, 0), rx, ry, 14, 2.1) for z, rx, ry in LEG]), SKIN, w_leg, mirror=True)
PAD = [(0.585, 0.063, 0.071), (0.575, 0.067, 0.075), (0.500, 0.063, 0.071), (0.460, 0.061, 0.070), (0.395, 0.059, 0.068), (0.388, 0.054, 0.062)]
body.add(loft([sring((legx(z), 0.002 + 0.012 * (z < 0.42), z), (1, 0, 0), (0, -1, 0), rx, ry, 14, 2.1) for z, rx, ry in PAD]), KNIT, w_leg, mirror=True)
body.add(loft([sring((KNEE[0], y, 0.482), (1, 0, 0), (0, 0, 1), rx, rz, 10, 2.6) for y, rx, rz in ((-0.052, 0.046, 0.058), (-0.074, 0.042, 0.052), (-0.080, 0.026, 0.034))]), PURPLE_D, w_leg, mirror=True, smooth=False)
body.add(loft([sring((legx(z), ANK[1] - 0.004, z), (1, 0, 0), (0, -1, 0), rx, rx * 1.1, 12) for z, rx in ((0.272, 0.044), (0.264, 0.0535), (0.190, 0.0440), (0.120, 0.042))]), WHITE, w_leg, mirror=True)
# 高筒球鞋
ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())
foot = lambda V: (np.asarray(V) @ ZS.T) + (ANK[0], ANK[1], 0)


def shoe(VF, col, **k):
    body.add((foot(VF[0]), VF[1]), col, 'foot_L', mirror=True, **k)


SHOE_S = [(0.090, 0.030, 0.030, 0.090), (0.062, 0.046, 0.024, 0.126), (0.000, 0.048, 0.024, 0.128),
          (-0.060, 0.052, 0.024, 0.112), (-0.110, 0.056, 0.024, 0.090), (-0.165, 0.054, 0.024, 0.074), (-0.212, 0.036, 0.028, 0.056)]
shoe(loft([sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, 14, 2.4) for y, hw, z0, z1 in SHOE_S]), lambda i, c: GOLD if i % 14 in (0, 13) and 28 < i < 80 else PURPLE)
shoe(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), hw, hd, 14, 2.2) for y, z, hw, hd in ((0.010, 0.090, 0.049, 0.074), (0.014, 0.135, 0.047, 0.062), (0.018, 0.176, 0.048, 0.056), (0.018, 0.184, 0.042, 0.050))]),
     lambda i, c: GOLD if i >= 28 else PURPLE_D)
for y, z in ((-0.050, 0.120), (-0.080, 0.109), (-0.110, 0.097)):
    shoe(box((0, y, z), (0.066, 0.011, 0.007), 0.003, R(x=22)), GOLD, smooth=False)
SOLE = [(0.098, 0.030), (0.078, 0.049), (0.000, 0.050), (-0.070, 0.056), (-0.140, 0.060), (-0.195, 0.050), (-0.226, 0.024)]
for z0, z1, g, col in ((0.0, 0.016, 0.0, GOLD), (0.016, 0.040, 0.003, WHITE)):
    out = [(hw + g, y + g * (1 if y > 0 else -1)) for y, hw in SOLE]
    loop = [(x, y) for x, y in out] + [(-x, y) for x, y in out[::-1]]
    shoe(loft([np.array([(x, y, z) for x, y in loop]) for z in (z0, z1)]), col, smooth=False)

# ============================================================ L_Head：光頭、笑容
head = Build('L_Head')
HEAD = [
    (1.496, 0.028, 0.066, -0.020, 2.1), (1.512, 0.050, 0.088, 0.004, 2.2), (1.540, 0.068, 0.097, 0.040, 2.35),
    (1.575, 0.079, 0.100, 0.074, 2.35), (1.610, 0.084, 0.100, 0.094, 2.3), (1.645, 0.086, 0.101, 0.103, 2.25),
    (1.680, 0.086, 0.100, 0.106, 2.2), (1.710, 0.080, 0.092, 0.099, 2.15), (1.733, 0.066, 0.075, 0.082, 2.1),
    (1.750, 0.044, 0.050, 0.056, 2.0), (1.758, 0.018, 0.022, 0.024, 2.0),
]
HV, HF = loft([sring((0, 0.004, z), (1, 0, 0), (0, -1, 0), hw, yf + 0.004, 28, p, 0, yb - 0.004) for z, hw, yf, yb, p in HEAD])


def face_tone(V):
    out = []
    for x, y, z in V:
        c = np.array(SKIN, float)
        beard = smoothstep(1.575, 1.535, z) * (y < 0.03) if z < 1.575 else 0.0
        scalp = smoothstep(1.690, 1.720, z) if z > 1.690 else 0.0
        c = c * (1 - 0.13 * beard) + (np.array(SKIN_L) - c) * 0.35 * scalp
        cheek = math.exp(-(((abs(x) - 0.050) / 0.018) ** 2 + ((z - 1.592) / 0.015) ** 2)) * (y < 0)
        out.append(c + (np.array(SKIN_L) - c) * 0.6 * cheek)
    return out


head.add((HV, HF), None, 'head', vcol=face_tone(HV), ao=0.35)
FT = bvh_of((HV, HF))
nv, nf, nc = nose(FT, cast, face_to, SKIN, 1.18, 0.95)
head.add((nv, nf), None, 'head', vcol=nc, fix=False, ao=0.2)


def fdecal(pts, off, col, mirror=True):
    head.add(decal(FT, pts, [tuple(range(len(pts)))], (0, 1, 0), off, 0.012, 0.012), col, 'head', mirror=mirror, fix=False, ao=0.1)


def fline(pts, w, off, col, mirror=True):
    head.add(ribbon(FT, pts, (0, 1, 0), w, off, 0.007, False), col, 'head', mirror=mirror, fix=False, ao=0.1)


EX, EZ = 0.0350, 1.640
fdecal([(EX + x, EZ + z) for x, z in ((-0.0165, -0.002), (-0.008, 0.0050), (0.003, 0.0064), (0.0155, 0.0010), (0.009, -0.0045), (-0.004, -0.0055))], 0.0014, (240, 234, 226))
fdecal([(EX + 0.0064 * math.cos(a), EZ + 0.0002 + max(-0.0050, min(0.0056, 0.0064 * math.sin(a)))) for a in np.linspace(0, 2 * math.pi, 12)[:-1]], 0.0020, (46, 26, 18))
fdecal([(EX - 0.0020 + 0.0017 * math.cos(a), EZ + 0.0022 + 0.0017 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 7)[:-1]], 0.0026, PURE)
fline([(EX - 0.0175, 0, EZ - 0.0015), (EX - 0.008, 0, EZ + 0.0060), (EX + 0.004, 0, EZ + 0.0072), (EX + 0.0175, 0, EZ + 0.0005)], 0.0017, 0.0026, (40, 24, 18))
fline([(EX - 0.012, 0, EZ - 0.0115), (EX + 0.004, 0, EZ - 0.0125), (EX + 0.016, 0, EZ - 0.0085)], 0.0011, 0.0016, SKIN_D)
fline([(EX - 0.0215, 0, EZ + 0.0185), (EX - 0.004, 0, EZ + 0.0235), (EX + 0.012, 0, EZ + 0.0225), (EX + 0.025, 0, EZ + 0.0145)], lambda t: 0.0040 - 0.0022 * t, 0.0024, (42, 26, 20))
# 露齒笑
MZ = 1.5500
mouth = [(-0.0290, 0.0060), (-0.0190, 0.0012), (0.0, -0.0006), (0.0190, 0.0012), (0.0290, 0.0060)]
low = [(0.0225, -0.0030), (0.0110, -0.0092), (0.0, -0.0108), (-0.0110, -0.0092), (-0.0225, -0.0030)]
fdecal([(x, MZ + z) for x, z in mouth + low], 0.0022, (72, 26, 24), False)
fdecal([(x * 0.90, MZ + z - 0.0012) for x, z in mouth] + [(x * 0.84, MZ + z * 0.62) for x, z in low], 0.0030, (250, 248, 242), False)
fline([(x * 1.02, 0, MZ + z + 0.0020) for x, z in mouth], 0.0026, 0.0034, (112, 58, 46), False)
fline([(x * 1.02, 0, MZ + z - 0.0022) for x, z in low], 0.0034, 0.0034, (128, 70, 56), False)
fline([(0.0165, 0, 1.588), (0.0300, 0, 1.573), (0.0370, 0, 1.553)], 0.0011, 0.0014, SKIN_D)
for sc, col, dx in ((1.0, SKIN, 0.0), (0.58, SKIN_D, 0.005)):
    head.add(loft([sring((0.083 + dx + u, 0.014 + u * 0.5, 1.628 + z), (0, 1, 0), (0, 0.12, 1), 0.016 * sc * r, 0.029 * sc * r, 10) for u, z, r in ((0.0, 0, 0.8), (0.008, 0, 1.0), (0.014, 0, 0.86))]), col, 'head', mirror=True)

# ============================================================ L_Arms：手臂、右臂壓縮袖、左腕護腕、手
arms_b = Build('L_Arms')


def arm_ring(s, r, n=14, flat=1.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n)


ARM = [(-0.075, 0.030), (-0.055, 0.048), (-0.020, 0.061), (0.030, 0.063), (0.090, 0.055), (0.150, 0.053), (0.215, 0.046), (0.275, 0.039), (0.325, 0.043), (0.385, 0.041), (0.460, 0.032), (0.520, 0.0265), (0.556, 0.0265)]
arms_b.add(loft([arm_ring(s, r) for s, r in ARM]), SKIN, w_arm, mirror=True)
SLV = [(0.118, 0.052), (0.122, 0.0585), (0.150, 0.0575), (0.215, 0.0500), (0.275, 0.0430), (0.325, 0.0468), (0.385, 0.0448), (0.460, 0.0358), (0.505, 0.0310), (0.508, 0.026)]
arms_b.add(loft([arm_ring(s, r) for s, r in SLV]), lambda i, c: GOLD if i < 14 else PURPLE, w_arm, mirror='only')
arms_b.add(loft([arm_ring(s, r) for s, r in ((0.462, 0.030), (0.466, 0.0385), (0.516, 0.0360), (0.520, 0.028))]), lambda i, c: PURPLE, w_arm)
arms_b.add(loft([arm_ring(s, r) for s, r in ((0.482, 0.030), (0.484, 0.0392), (0.496, 0.0388), (0.498, 0.030))]), GOLD, w_arm)


def pring(u, v0, v1, th, w0=0.0, n=10, p=2.6):
    return sring(hand_pt(u, (v0 + v1) / 2, w0), AT, AN, (v1 - v0) / 2, th / 2, n, p)


PALM = [(-0.014, -0.025, 0.025, 0.043, 0), (0.016, -0.034, 0.034, 0.042, 0.001), (0.048, -0.044, 0.044, 0.040, 0.001),
        (0.082, -0.047, 0.047, 0.035, -0.001), (0.104, -0.043, 0.043, 0.022, -0.003)]
arms_b.add(loft([pring(*r) for r in PALM]), SKIN, w_arm, mirror=True)


def finger(v, vt, r, kn, jt, tip, wf, w0=-0.004):
    rows = [(kn - 0.018, r), (kn, r * 1.08), (jt, r * 1.02), (tip - 0.012, r * 0.88), (tip, r * 0.35)]
    arms_b.add(loft([sring(hand_pt(u, v + (vt - v) * max(0.0, (u - kn) / (tip - kn)), w0), AT, AN, q, q, 6) for u, q in rows]), SKIN, wf, mirror=True)


finger(0.035, 0.040, 0.0118, KN_A, J_A, 0.212, w_finger('fingerA', KN_A, J_A))
finger(0.012, 0.013, 0.0122, KN_A, J_A, 0.224, w_finger('fingerA', KN_A, J_A))
finger(-0.012, -0.014, 0.0116, KN_B, J_B, 0.206, w_finger('fingerB', KN_B, J_B))
finger(-0.035, -0.041, 0.0104, KN_B, J_B, 0.184, w_finger('fingerB', KN_B, J_B))


def thumb():
    a, b = hand_pt(*TH1), hand_pt(*TH2)
    ln = np.linalg.norm(b - a)
    d = (b - a) / ln
    s = np.cross(d, AN)
    s /= np.linalg.norm(s)
    n = np.cross(s, d)

    def wt(P):
        u = (P - a) @ d
        k1, k2 = smoothstep(-0.010, 0.010, u), smoothstep(ln - 0.010, ln + 0.010, u)
        return {'hand_L': 1 - k1, 'thumb1_L': k1 * (1 - k2), 'thumb2_L': k1 * k2}
    arms_b.add(loft([sring(a + d * u, s, n, r, r, 7) for u, r in ((-0.012, 0.014), (0.010, 0.0155), (ln, 0.013), (ln + 0.030, 0.010), (ln + 0.042, 0.0035))]), SKIN, wt, mirror=True)


thumb()

# ============================================================ L_Ball：籃球（獨立骨）；L_Tea：冰紅茶（左手）
BC, BR = np.array([-0.40, -0.10, 0.80]), 0.114
ball = Build('L_Ball')
rows = [math.radians(-90 + 180 * i / 14) for i in range(1, 14)]
ball.add(loft([sring(BC + (0, 0, BR * math.sin(a)), (1, 0, 0), (0, 1, 0), BR * math.cos(a), BR * math.cos(a), 22) for a in rows]), BALL, 'ball', ao=0.0)


def seam(fn, n=30):
    P = [BC + np.array(fn(2 * math.pi * i / n)) * BR * 1.007 for i in range(n)]
    rs = []
    for i, q in enumerate(P):
        d = P[(i + 1) % n] - P[i - 1]
        d /= np.linalg.norm(d)
        o = (q - BC) / np.linalg.norm(q - BC)
        s = np.cross(d, o)
        rs.append(sring(q, s, o, 0.0036, 0.0026, 5))
    V, F = loft(rs + [rs[0]], False, False)
    ball.add((V, F), SEAM, 'ball', ao=0.0, fix=False)


seam(lambda a: (math.cos(a), math.sin(a), 0))
seam(lambda a: (0, math.cos(a), math.sin(a)))
for sg in (-1, 1):
    # 兩側的弧線：中段往中線靠攏
    def curve(a, sg=sg):
        x = sg * (0.76 - 0.18 * math.cos(2 * a))
        r = math.sqrt(1 - x * x)
        return x, r * math.cos(a), r * math.sin(a)
    seam(curve)

tea = Build('L_Tea')
TC = hand_pt(0.078, 0.0, 0.052)
PROF = [(-0.105, 0.028), (-0.098, 0.034), (-0.040, 0.034), (-0.036, 0.0365), (0.036, 0.0365), (0.040, 0.034), (0.072, 0.032), (0.098, 0.016), (0.116, 0.015)]
tea.add(cyl(TC, AT, PROF, 14), lambda i, c: (252, 206, 46) if 42 <= i < 56 else TEA, 'hand_L', ao=0.1)
tea.add(cyl(TC, AT, [(0.112, 0.0185), (0.136, 0.0185)], 12), TEA_CAP, 'hand_L', smooth=False, ao=0.1)
for sg in (-1, 1):      # 瓶身「冰紅茶」
    TVt, TFt = text2d('冰紅茶', 'msjhbd.ttc', 0.058, 0.026)
    TT = bvh_of(cyl(TC, AT, [(-0.036, 0.0367), (0.036, 0.0367)], 24))
    side = np.cross(AT, AN)
    tea.add(decal(TT, TVt, TFt, AN * sg, 0.0008, 0.02, 0.02, right=AT * sg, org=TC), (196, 30, 34), 'hand_L', fix=False, ao=0.0)

# ============================================================ 建立物件與材質
mat_tex = rk.material('LaodaCloth', rough=0.70, vcol=True, image=JIMG)
mat_skin = rk.material('LaodaSkin', rough=0.55, vcol=True)
mat_ball = rk.material('LaodaBall', rough=0.62, vcol=True, emission=srgb(255, 120, 34))
mat_tea = rk.material('LaodaTea', rough=0.22, vcol=True, emission=srgb(255, 170, 40))
OBS = {}
for b, ang, m in ((body, 40, mat_tex), (head, 56, mat_skin), (arms_b, 48, mat_skin), (ball, 60, mat_ball), (tea, 40, mat_tea)):
    ob = b.finish(m, ang)
    b.paint(ob, 0.90)
    OBS[b.name] = ob
for mn, val in (('LaodaBall', 0.22), ('LaodaTea', 0.12)):
    next(n for n in bpy.data.materials[mn].node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Emission Strength'].default_value = val


# ============================================================ 骨架
def Z_(v):
    return tuple(warp(np.asarray(v, float)))


EYE = Vector(Z_((0, -0.118, 1.640)))
bones = [
    ('root', (0, 0, 0), (0, 0, 0.3), None),
    ('hips', Z_((0, 0.01, 0.88)), Z_((0, 0.01, 1.02)), 'root'),
    ('spine', Z_((0, 0.01, 1.02)), Z_((0, 0.01, 1.18)), 'hips'),
    ('chest', Z_((0, 0.01, 1.18)), Z_((0, 0.01, 1.44)), 'spine'),
    ('neck', Z_((0, 0.01, 1.44)), Z_((0, 0.01, 1.51)), 'chest'),
    ('head', Z_((0, 0.01, 1.51)), Z_((0, 0.01, 1.76)), 'neck'),
    ('eye', tuple(EYE), tuple(EYE + Vector((0, -0.08, 0))), 'head'),
    ('ball', Z_(BC), Z_(BC + (0, 0, 0.12)), 'root'),
]
for sd, sg in (('_L', 1), ('_R', -1)):
    m = lambda v: Z_((v[0] * sg, v[1], v[2]))
    bones += [
        ('clavicle' + sd, m((0.055, 0.010, 1.365)), m(S), 'chest'),
        ('upperarm' + sd, m(S), m(E), 'clavicle' + sd),
        ('forearm' + sd, m(E), m(W), 'upperarm' + sd),
        ('hand' + sd, m(W), m(hand_pt(0.11, 0, 0)), 'forearm' + sd),
        ('thigh' + sd, m(HIP), m(KNEE), 'hips'),
        ('shin' + sd, m(KNEE), m(ANK), 'thigh' + sd),
        ('foot' + sd, m(ANK), m((ANK[0], ANK[1] - 0.18, 0.04)), 'shin' + sd),
        ('fingerA1' + sd, m(hand_pt(KN_A, 0.022, -0.004)), m(hand_pt(J_A, 0.020, -0.004)), 'hand' + sd),
        ('fingerA2' + sd, m(hand_pt(J_A, 0.020, -0.004)), m(hand_pt(0.206, 0.014, -0.004)), 'fingerA1' + sd),
        ('fingerB1' + sd, m(hand_pt(KN_B, -0.022, -0.004)), m(hand_pt(J_B, -0.022, -0.004)), 'hand' + sd),
        ('fingerB2' + sd, m(hand_pt(J_B, -0.022, -0.004)), m(hand_pt(0.184, -0.024, -0.004)), 'fingerB1' + sd),
        ('thumb1' + sd, m(hand_pt(*TH1)), m(hand_pt(*TH2)), 'hand' + sd),
        ('thumb2' + sd, m(hand_pt(*TH2)), m(hand_pt(*TH2) + (hand_pt(*TH2) - hand_pt(*TH1)) * 0.9), 'thumb1' + sd),
    ]
rig = Rig('LaodaRig', bones)
MESH = list(OBS.values())
rig.bind(*MESH)

# ============================================================ 姿勢工具（以下座標都是放大後的公尺；右手在 -X，前方是 -Y）
B0, BRAD = Vector(Z_(BC)), BR * K
V3 = lambda *a: Vector(a)
PALM_OFF = 0.028 + BRAD      # 手腕骨軸到球心：掌厚加球半徑


def torso(p, move=(0, 0, 0), hips=(0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), head_=(0, 0, 0)):
    p.rot('hips', *hips, move=move)
    p.rot('spine', *spine)
    p.rot('chest', *chest)
    p.rot('neck', *(a * 0.35 for a in head_))
    p.rot('head', *(a * 0.65 for a in head_))


def grip(p, sd, fist=0.2, spread=0.0):
    sg = 1 if sd == '_L' else -1
    c = 74 * fist
    for b in ('fingerA', 'fingerB'):
        p.rot(b + '1' + sd, y=c * sg, x=(spread if b == 'fingerA' else -spread))
        p.rot(b + '2' + sd, y=c * 0.9 * sg)
    p.rot('thumb1' + sd, x=-20 * fist, y=30 * fist * sg)


def arm(p, sd, wrist, f, palm, pole=(0.5, 0.8, -0.5), fist=0.2, rel=True):
    """手腕到 wrist；f 為手指方向、palm 為掌心方向、pole 為手肘方向（x 以外側為正）。rel：座標跟著胸口轉"""
    sg = 1 if sd == '_L' else -1
    D = p.D('chest') if rel else Matrix.Identity(4)
    D3 = D.to_3x3()
    m = lambda v: V3(v[0] * sg, v[1], v[2])
    end = (D3 @ frame_from(m(f), m(palm))) @ frame_from(m(AD), m(AN)).transposed()
    p.ik('upperarm' + sd, 'forearm' + sd, 'hand' + sd, D @ m(wrist), D3 @ m(pole), (0, 1, 0.01), end)
    grip(p, sd, fist)


def legs(p, L=(0.13, 0.02, 0.111), Rr=(0.13, 0.02, 0.111), pitch=(0, 0), out=0.22, rel=False):
    """腳踝到指定位置（x 以外側為正）；pitch 正值腳尖朝下"""
    for sd, sg, t, a in (('_L', 1, L, pitch[0]), ('_R', -1, Rr, pitch[1])):
        D = p.D('hips') if rel else Matrix.Identity(4)
        D3 = D.to_3x3()
        p.ik('thigh' + sd, 'shin' + sd, 'foot' + sd, D @ V3(t[0] * sg, t[1], t[2]), D3 @ V3(out * sg, -1, 0), (0, -1, 0.01), D3 @ R(z=6 * sg, x=a).to_3x3())


def ball_at(p, pos, rx=0.0, ry=0.0, rz=0.0):
    p.rot('ball', rx, ry, rz, move=Vector(pos) - B0)


def ball_in(p, sd='_R', u=0.075, rx=0.0, rz=0.0):
    """球貼在掌心"""
    sg = 1 if sd == '_L' else -1
    h = Vector(Z_(W * (sg, 1, 1)))
    ball_at(p, p.D('hand' + sd) @ (h + V3(AD[0] * sg, 0, AD[2]) * u * K + V3(AN[0] * sg, 0, AN[2]) * PALM_OFF), rx, 0, rz)


HIPHAND = dict(wrist=(0.235, -0.015, 1.02), f=(-0.75, -0.35, -0.45), palm=(-0.45, 0.35, -0.80), pole=(1, 0.35, 0.1), fist=0.35)
TAU = 2 * math.pi


def dribble(p, u, x=0.40, y=-0.26, top=0.80, spin=0.0, h0=0.0):
    """u 0..1 一次運球：0 在最高點貼手，0.5 觸地"""
    k = 1 - abs(2 * u - 1)                                                # 0 在手、1 觸地
    z = BRAD + (top - BRAD) * (1 - k ** 1.7)
    ball_at(p, (-x, y, z), rx=-spin)
    hz = max(z + PALM_OFF, top - 0.02) + h0
    arm(p, '_R', (x - 0.02, y + 0.075, hz), (0.05, -1, -0.12 - 0.35 * k), (0, 0.10 + 0.2 * k, -1), (0.6, 0.9, 0.1), 0.12, rel=False)


# ---- 第三人稱
def idle(t):
    p, br = rig.pose(), math.sin(t * TAU)
    torso(p, (0.01, 0, -0.055 + 0.006 * br), (6, 0, 0), (4, 0, 0), (3 + br, 0, -8), (-10, 0, 10))
    legs(p, (0.17, -0.10, 0.111), (0.16, 0.13, 0.115), (0, 2))
    arm(p, '_L', (0.30, -0.20, 1.10), (0.1, -0.9, 0.1), (-0.8, -0.1, -0.5), (0.8, 0.7, -0.4), 0.3)
    dribble(p, (t * 2) % 1, spin=t * 720)
    return p


def select(t):
    p, br = rig.pose(), math.sin(t * TAU)
    torso(p, (0.025, 0, -0.012 + 0.004 * br), (0, 0, 0), (-1, 0, 0), (-2 + br, 0, 5), (2, 0, -6))
    legs(p, (0.17, 0.0, 0.111), (0.13, -0.05, 0.111))
    arm(p, '_L', **HIPHAND)
    arm(p, '_R', (0.36, -0.24, 1.46 + 0.012 * br), (0.03, -0.05, 1), (0.05, -1, 0.05), (0.7, 0.6, -0.8), 0.0)
    p.rot('fingerB1_R', y=-55)
    p.rot('fingerB2_R', y=-60)
    p.rot('thumb1_R', x=-10, y=-24)
    tip = p.D('hand_R') @ Vector(Z_(hand_pt(0.224, 0.012, -0.004) * (-1, 1, 1)))
    ball_at(p, tip + V3(0, 0, BRAD - 0.004), rz=t * 1440)
    return p


def win(t):
    p, br = rig.pose(), math.sin(t * TAU)
    k = keys(t, (0, 0), (0.18, 1), (0.62, 1), (0.82, 0), (1, 0))      # 喝冰紅茶
    torso(p, (0, 0, -0.012 + 0.004 * br), (0, 0, 0), (-2, 0, 0), (-2 - 4 * k, 0, -5), (2 - 14 * k, 0, 3))
    legs(p, (0.17, 0.0, 0.111), (0.15, -0.04, 0.111))
    arm(p, '_L', lerp(V3(0.30, -0.30, 1.30), V3(0.115, -0.235, 1.585), k), lerp(V3(-0.6, -0.8, 0.1), V3(-0.72, 0.10, 0.45), k), lerp(V3(-0.75, 0.55, 0), V3(-0.30, 0.90, -0.1), k), (1, 0.1, -0.35), 0.72)
    arm(p, '_R', (0.31, -0.12, 1.06), (0.05, -0.85, -0.3), (-1, 0, 0.1), (0.7, 0.8, 0.1), 0.15)
    ball_in(p)
    return p


def run(t):
    p = rig.pose()
    a = t * TAU
    sw = math.sin(a)
    torso(p, (0, 0, -0.075 + 0.035 * abs(math.cos(a))), (13, 0, 6 * sw), (5, 0, 0), (4, 0, -14 * sw), (-18, 0, 8 * sw))

    def step(ph):
        s, c = math.sin(ph), math.cos(ph)
        return (0.095, 0.02 - 0.40 * s, 0.125 + 0.30 * max(0, c) ** 1.2 + 0.05 * max(0, -s))
    sL, sR = step(a), step(a + math.pi)
    legs(p, sL, sR, (28 * max(0, -sw) + 20 * max(0, math.cos(a)), 28 * max(0, sw) + 20 * max(0, -math.cos(a))), 0.1)
    arm(p, '_L', (0.27, -0.10 - 0.24 * -sw, 1.17 + 0.10 * abs(sw)), (-0.1, -0.8, 0.45), (-1, 0, 0), (0.5, 1, -0.2), 0.55)
    dribble(p, t, 0.36, -0.42, 0.86, t * 720)
    return p


def jump(t):
    p, b = rig.pose(), math.sin(t * TAU)
    torso(p, (0, 0, 0.02), (4, 0, 0), (2, 0, 0), (2 + b, 0, 6), (-8, 0, -4))
    legs(p, (0.12, -0.16, 0.42), (0.11, 0.24, 0.26), (22, 40))
    arm(p, '_R', (0.20, -0.33, 1.33), (-0.25, -0.75, 0.6), (-0.9, 0, 0.1), (1, 0.4, -0.6), 0.15)
    arm(p, '_L', (0.05, -0.36, 1.37), (-0.15, -0.75, 0.6), (-0.9, 0, 0.1), (1, 0.4, -0.6), 0.15)
    ball_in(p)
    return p


def hit(t):
    k = keys(t, (0, 0), (0.25, 1), (1, 0))
    p = rig.pose()
    torso(p, (0, 0.06 * k, -0.05 - 0.03 * k), (-8 * k, 0, 0), (-8 * k, 0, 0), (-12 * k, 0, 12 * k), (-10 * k, 0, -8 * k))
    legs(p, (0.17, -0.10, 0.111), (0.16, 0.15, 0.118), (0, 6))
    arm(p, '_L', (0.34, -0.22, 1.18 + 0.12 * k), (0.3, -0.6, 0.6), (-0.7, -0.5, 0), (0.9, 0.6, -0.3), 0.3)
    arm(p, '_R', (0.28, -0.24, 1.14), (0, -0.9, 0), (-1, 0, 0.1), (0.8, 0.7, -0.2), 0.15)
    ball_in(p)
    return p


LIFT = {}


def lose(t):
    k = keys(t, (0, 0), (0.30, 0.30), (0.70, 1), (1, 1))
    p = rig.pose()
    p.rot('hips', x=-84 * k, move=(0, 0.16 * k, -0.80 * k + LIFT.get(round(t * 1000), 0.0)))
    p.rot('chest', x=-4 * k)
    p.rot('head', x=10 * k, z=20 * k)
    arm(p, '_L', lerp(V3(0.30, -0.10, 1.05), V3(0.62, 0.02, 1.36), k), (0.6, 0, -0.3), (0, -1, 0), (0.2, 0.2, -1), 0.25)
    arm(p, '_R', lerp(V3(0.30, -0.10, 1.05), V3(0.60, 0.03, 1.20), k), (0.6, 0, -0.5), (0, -1, 0), (0.2, 0.2, -1), 0.25)
    legs(p, lerp(V3(0.13, 0.02, 0.111), V3(0.20, 0.03, 0.12), k), lerp(V3(0.13, 0.02, 0.111), V3(0.15, -0.20, 0.24), k), (20 * k, 10 * k), rel=True)
    roll = keys(t, (0, 0), (1, 1))
    ball_at(p, (-0.42 - 0.35 * roll, -0.18 - 0.25 * roll, BRAD + max(0, 0.75 * (1 - 2.6 * t))), rz=0, ry=-200 * roll)
    return p


def shot(t, air):
    """0.34 出手（對應 windup 0.14 秒）"""
    up = keys(t, (0, 0), (0.34, 1), (0.72, 1), (1, 0))
    snap = keys(t, (0, 0), (0.24, 0), (0.40, 1), (0.75, 1), (1, 0))
    p = rig.pose()
    if air:      # 後仰：上身往後倒、一腳前踢
        torso(p, (0, 0.05 * up, 0.03), (-15 * up, 0, 0), (-6 * up, 0, 0), (-5 * up, 0, 9 * up), (14 * up, 0, -7 * up))
        legs(p, (0.11, -0.06 - 0.38 * up, 0.24 + 0.10 * up), (0.10, 0.02 + 0.03 * up, 0.13), (10, 34))
    else:
        torso(p, (0, 0, -0.07 + 0.09 * up), (3, 0, 0), (0, 0, 0), (-4 * up, 0, 7 * up), (0, 0, -6 * up))
        legs(p, (0.14, -0.04, 0.111 + 0.02 * up), (0.13, -0.07, 0.111 + 0.02 * up), (12 * up, 12 * up))
    arm(p, '_R', lerp(V3(0.18, -0.30, 1.28), V3(0.17, -0.30, 1.90), up), lerp(V3(-0.1, -0.25, 1), V3(-0.05, -0.85, -0.35), snap), lerp(V3(-0.2, -0.9, 0.25), V3(0, -0.35, -0.9), snap), (0.45, -0.6, -0.5), 0.10)
    arm(p, '_L', lerp(V3(0.02, -0.33, 1.30), V3(0.12, -0.27, 1.76), up), (0.1, -0.2, 1), (-1, -0.1, 0), (1, -0.3, -0.5), 0.12)
    ball_in(p)
    return p


def elbow(t):
    """右肘朝前重擊，球夾在左側"""
    k = keys(t, (0, 0), (0.22, 1), (0.75, 1), (1, 0.55))
    p = rig.pose()
    torso(p, (0, -0.05 * k, -0.14 * k - 0.03), (16 * k, 0, 24 * k), (4 * k, 0, 10 * k), (4 * k, 0, 24 * k), (-14 * k, 0, -52 * k))
    legs(p, (0.12, 0.42 * k + 0.05, 0.16), (0.12, -0.42 * k, 0.111), (38 * k, 0), 0.1)
    # 胸口座標：前臂收回胸前，手肘頂向正前方
    D = p.D('chest')
    p.set_global_rot('upperarm_R', V3(-AD[0], 0, AD[2]).rotation_difference(V3(-0.10, -1, 0.10 + 0.35 * (1 - k))).to_matrix())
    p.set_global_rot('forearm_R', V3(-AD[0], 0, AD[2]).rotation_difference(V3(0.80, 0.42, 0.10)).to_matrix())
    grip(p, '_R', 1.0)
    arm(p, '_L', (0.27, 0.02, 1.04), (0.1, -0.85, -0.3), (-1, 0, 0.1), (0.6, 0.9, 0), 0.15)
    ball_at(p, D @ V3(0.245, -0.10, 1.02) + V3(0.02, 0, 0))
    return p


def tea_a(t):
    k = keys(t, (0, 0), (0.24, 1), (0.74, 1), (1, 0))
    p = rig.pose()
    torso(p, (0, 0, -0.03), (2, 0, 0), (0, 0, 0), (-7 * k, 0, -4), (-15 * k, 0, 2))
    legs(p, (0.17, -0.10, 0.111), (0.16, 0.13, 0.115), (0, 2))
    arm(p, '_L', lerp(V3(0.30, -0.28, 1.15), V3(0.115, -0.235, 1.585), k), lerp(V3(-0.6, -0.8, 0.1), V3(-0.72, 0.10, 0.45), k), lerp(V3(-0.75, 0.55, 0), V3(-0.30, 0.90, -0.1), k), (1, 0.1, -0.35), 0.72)
    arm(p, '_R', (0.31, -0.20, 1.08), (0.05, -0.85, -0.3), (-1, 0, 0.1), (0.7, 0.8, 0.1), 0.15)
    ball_in(p)
    return p


def soar(t):
    """0..0.2 竄升，之後在空中盤旋一圈"""
    k = keys(t, (0, 0), (0.18, 1), (1, 1))
    p = rig.pose()
    b = math.sin(t * TAU * 2)
    torso(p, (0, 0, 0.03), (6 * k, 0, -360 * keys(t, (0.12, 0), (0.95, 1))), (-6 * k, 0, 0), (-8 * k, 0, 10 * k), (6 * k, 0, 0))
    legs(p, (0.20, -0.34, 0.44 + 0.02 * b), (0.16, 0.36, 0.38 - 0.02 * b), (24, 52), 0.35, rel=True)
    arm(p, '_R', lerp(V3(0.24, -0.30, 1.30), V3(0.30, -0.02, 2.00), k), lerp(V3(0, -0.8, 0.6), V3(0.15, 0.30, 0.95), k), lerp(V3(-1, 0, 0), V3(-0.25, -0.75, 0.55), k), (1, 0.4, 0), 0.10)
    arm(p, '_L', (0.58, -0.20, 1.44 + 0.03 * b), (0.9, -0.3, 0.1), (0, -0.2, -1), (0.3, 0.8, -0.6), 0.1)
    ball_in(p)
    return p


def plunge(t):
    b = math.sin(t * TAU)
    p = rig.pose()
    torso(p, (0, 0, 0), (34, 0, 0), (8, 0, 0), (10 + b, 0, 14), (-28, 0, -8))
    legs(p, (0.17, 0.40, 0.52), (0.15, 0.24, 0.60), (58, 58), 0.3)
    arm(p, '_R', (0.20, -0.52, 1.52), (0, -0.92, -0.3), (0.05, -0.3, -0.95), (1, 0.1, 0.4), 0.08)
    arm(p, '_L', (0.56, 0.12, 1.56 + 0.02 * b), (0.8, 0.5, 0.2), (0, -0.3, -1), (0.2, 0.8, -0.6), 0.1)
    ball_in(p)
    return p


def crash(t):
    k = keys(t, (0, 1), (0.35, 1), (1, 0.12))
    p = rig.pose()
    torso(p, (0, 0.06 * k, -0.44 * k), (34 * k, 0, 0), (12 * k, 0, 0), (12 * k, 0, 14 * k), (-34 * k, 0, -10 * k))
    legs(p, (0.24, -0.16, 0.111), (0.18, 0.30 * k, 0.111 + 0.05 * k), (0, 34 * k), 0.4)
    gx = lerp(V3(0.30, -0.36, 0.82), V3(0.20, -0.58, BRAD * 2 + 0.05), k)
    arm(p, '_R', gx, (0.05, -1, -0.15), (0, 0, -1), (1, 0.4, 0.4), 0.08, rel=False)
    arm(p, '_L', (0.54, 0.02, 1.34), (0.9, 0, 0.2), (0, -0.3, -1), (0.2, 0.8, -0.6), 0.1)
    ball_in(p)
    return p


# ---- 第一人稱（眼睛約在 z 1.76；畫面右下是持球的手）
def fp_arms(p, r, l=None, spin=0.0, rf=(-0.10, -1, 0.05), rp=(0.0, 0.05, 1), fist=0.10):
    arm(p, '_R', r, rf, rp, (0.8, 0.3, -0.9), fist)
    if l is None:
        arm(p, '_L', (0.36, -0.10, 1.10), (0, -1, 0), (-1, 0, 0), (0.6, 0.8, -0.4), 0.3)
    else:
        arm(p, '_L', *l)
    ball_in(p, rz=spin)


def fp_idle(t):
    p, b = rig.pose(), math.sin(t * TAU)
    fp_arms(p, (0.27, -0.47, 1.355 + 0.006 * b), None, t * 1080)
    return p


def fp_run(t):
    """拍一下球：球離手往下再彈回來"""
    p = rig.pose()
    k = 1 - abs(2 * t - 1)
    arm(p, '_R', (0.29, -0.52, 1.52 - 0.05 * k), (-0.05, -1, -0.10 - 0.3 * k), (0, 0.1, -1), (0.8, 0.3, -0.6), 0.10)
    arm(p, '_L', (0.36, -0.10, 1.10), (0, -1, 0), (-1, 0, 0), (0.6, 0.8, -0.4), 0.3)
    ball_at(p, (-0.29, -0.62, 1.52 - PALM_OFF - 0.95 * k ** 1.5), rx=-t * 720)
    return p


def fp_shot(t, air):
    up = keys(t, (0, 0), (0.34, 1), (0.70, 1), (1, 0))
    snap = keys(t, (0, 0), (0.24, 0), (0.42, 1), (0.72, 1), (1, 0))
    p = rig.pose()
    y = 0.05 if air else 0.0
    fp_arms(p, lerp(V3(0.27, -0.47, 1.355), V3(0.12, -0.46 + y, 1.80 + y), up),
            (lerp(V3(0.30, -0.24, 1.18), V3(0.13, -0.44 + y, 1.68), up), (0.1, -0.35, 1), (-1, -0.2, 0), (1, 0, -0.6), 0.12),
            0, lerp(V3(-0.1, -0.7, 0.7), V3(0, -0.95, -0.25), snap), lerp(V3(0, -0.6, 0.6), V3(0, -0.25, -0.95), snap))
    return p


def fp_elbow(t):
    k = keys(t, (0, 0), (0.22, 1), (0.75, 1), (1, 0.3))
    p = rig.pose()
    p.rot('hips', move=(0.06 * k, -0.17 * k, 0.10 * k))
    ds = V3(-AD[0], 0, AD[2])
    p.set_global_rot('upperarm_R', ds.rotation_difference(lerp(V3(-0.4, -0.5, -0.8), V3(0.16, -1, 0.16), k)).to_matrix())
    p.set_global_rot('forearm_R', ds.rotation_difference(lerp(V3(0.1, -1, 0.3), V3(0.90, 0.02, 0.26), k)).to_matrix())
    grip(p, '_R', 1.0)
    arm(p, '_L', (0.33, -0.10, 1.10), (0, -1, 0), (-1, 0, 0), (0.6, 0.8, -0.4), 0.3)
    ball_at(p, (0.32, -0.12, 0.95))
    return p


def fp_tea(t):
    k = keys(t, (0, 0), (0.26, 1), (0.72, 1), (1, 0))
    p = rig.pose()
    fp_arms(p, (0.27, -0.47, 1.355), (lerp(V3(0.34, -0.30, 1.16), V3(0.17, -0.44, 1.60), k), lerp(V3(-0.5, -0.8, 0.1), V3(-0.62, -0.66, 0.30), k), lerp(V3(-0.7, 0.6, 0), V3(-0.68, 0.60, -0.1), k), (1, 0.2, -0.5), 0.72), t * 270)
    return p


def fp_soar(t):
    k = keys(t, (0, 0), (0.18, 1), (1, 1))
    p, b = rig.pose(), math.sin(t * TAU * 2)
    fp_arms(p, lerp(V3(0.27, -0.47, 1.355), V3(0.27, -0.44, 1.60 + 0.01 * b), k), (V3(0.36, -0.42, 1.40), (0.4, -0.9, 0.2), (0, -0.2, -1), (0.8, 0.5, -0.5), 0.05), t * 900)
    return p


def fp_plunge(t):
    p = rig.pose()
    fp_arms(p, (0.13, -0.52, 1.72 + 0.006 * math.sin(t * TAU)), (V3(0.38, -0.36, 1.48), (0.4, -0.9, 0.2), (0, -0.2, -1), (0.8, 0.5, -0.5), 0.05), 0, (0, -0.95, 0.25), (0, -0.3, -0.95))
    return p


def fp_crash(t):
    k = keys(t, (0, 1), (0.4, 1), (1, 0))
    p = rig.pose()
    fp_arms(p, lerp(V3(0.27, -0.47, 1.355), V3(0.12, -0.52, 1.56), k), None, 0, lerp(V3(-0.1, -1, 0.05), V3(0, -0.9, -0.4), k), lerp(V3(0, 0.05, 1), V3(0.05, 0.4, -0.9), k) if k > 0.5 else (0, 0.05, 1))
    return p


CLIPS = [
    ('idle', 1.2, idle, 1, True), ('select', 2.4, select, 1, True), ('win', 2.8, win, 2, True), ('run', 0.6, run, 1, True), ('jump', 0.6, jump, 3, True),
    ('hit', 0.4, hit, 1, False), ('lose', 1.2, lose, 1, False),
    ('fade', 0.42, lambda t: shot(t, False), 1, False), ('fadeair', 0.48, lambda t: shot(t, True), 1, False),
    ('elbow', 0.34, elbow, 1, False), ('tea', 0.7, tea_a, 1, False), ('soar', 1.12, soar, 1, False), ('plunge', 0.4, plunge, 2, True), ('crash', 0.5, crash, 1, False),
    ('fp_idle', 1.2, fp_idle, 1, True), ('fp_run', 0.6, fp_run, 1, True), ('fp_fade', 0.42, lambda t: fp_shot(t, False), 1, False), ('fp_fadeair', 0.48, lambda t: fp_shot(t, True), 1, False),
    ('fp_elbow', 0.34, fp_elbow, 1, False), ('fp_tea', 0.7, fp_tea, 1, False), ('fp_soar', 1.12, fp_soar, 1, False), ('fp_plunge', 0.4, fp_plunge, 2, True), ('fp_crash', 0.5, fp_crash, 1, False),
]


def world_verts(obs):
    dg = bpy.context.evaluated_depsgraph_get()
    return np.concatenate([rk.co_array(o.evaluated_get(dg)) for o in obs])


n_l = round(1.2 * rk.FPS)
for _ in range(2):      # 倒地時身體貼著地面
    for fr in range(n_l + 1):
        rig.apply(lose(fr / n_l))
        bpy.context.view_layer.update()
        key = round(fr / n_l * 1000)
        LIFT[key] = LIFT.get(key, 0.0) - world_verts([OBS['L_Body'], OBS['L_Head'], OBS['L_Arms']])[:, 2].min()
for n, s_, fn, st, lp in CLIPS:
    rig.clip(n, s_, fn, st, lp)
rig.ob.animation_data.action = bpy.data.actions['idle']
bpy.context.scene.frame_set(0)


# ============================================================ 瘦身匯出 GLB
def compact(path):
    raw = open(path, 'rb').read()
    jl = struct.unpack_from('<I', raw, 12)[0]
    js = json.loads(raw[20:20 + jl])
    blob = raw[28 + jl:]
    acc, bvs = js['accessors'], js['bufferViews']
    NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
    SZ = {5121: 1, 5123: 2, 5125: 4, 5126: 4}

    def data(i):
        a = acc[i]
        o = bvs[a['bufferView']].get('byteOffset', 0) + a.get('byteOffset', 0)
        return blob[o:o + a['count'] * NC[a['type']] * SZ[a['componentType']]]

    REST = {'translation': (0, 0, 0), 'rotation': (0, 0, 0, 1), 'scale': (1, 1, 1)}
    move = set()
    for an in js['animations']:
        for ch in an['channels']:
            nd, pt = ch['target']['node'], ch['target']['path']
            v = np.frombuffer(data(an['samplers'][ch['sampler']]['output']), '<f4').reshape(-1, len(REST[pt]))
            r_ = np.array(js['nodes'][nd].get(pt, REST[pt]))
            d = np.abs(v - r_).max()
            if pt == 'rotation':
                d = min(d, np.abs(v + r_).max())
            if d > 1e-5:
                move.add((nd, pt))
    for an in js['animations']:
        sm = []
        an['channels'] = [c for c in an['channels'] if (c['target']['node'], c['target']['path']) in move]
        for c in an['channels']:
            sm.append(an['samplers'][c['sampler']])
            c['sampler'] = len(sm) - 1
        an['samplers'] = sm

    wts = {p['attributes']['WEIGHTS_0'] for m in js['meshes'] for p in m['primitives']}
    refs = [(p['attributes'], k) for m in js['meshes'] for p in m['primitives'] for k in p['attributes']] + [(p, 'indices') for m in js['meshes'] for p in m['primitives']]
    refs += [(s_, k) for an in js['animations'] for s_ in an['samplers'] for k in ('input', 'output')] + [(s_, 'inverseBindMatrices') for s_ in js['skins']]
    out, views, new, na = bytearray(), [], {}, []

    def view(b, tgt=None):
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(b), **({'target': tgt} if tgt else {})})
        out.extend(b + bytes(-len(b) % 4))
        return len(views) - 1

    for d, k in refs:
        i = d[k]
        if i not in new:
            a, b = dict(acc[i]), data(i)
            if i in wts and a['componentType'] == 5126:
                w = np.frombuffer(b, '<f4').reshape(-1, 4)
                q = np.floor(w * 255 + 0.5).astype(int)
                q[:, 0] += 255 - q.sum(1)
                a['componentType'], a['normalized'], b = 5121, True, np.clip(q, 0, 255).astype(np.uint8).tobytes()
            a['bufferView'], a['byteOffset'] = view(b, bvs[a['bufferView']].get('target')), 0
            na.append(a)
            new[i] = len(na) - 1
        d[k] = new[i]
    for im in js.get('images', []):
        v = bvs[im['bufferView']]
        im['bufferView'] = view(blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
    js['accessors'], js['bufferViews'], js['buffers'] = na, views, [{'byteLength': len(out)}]
    nj = json.dumps(js, separators=(',', ':'), ensure_ascii=False).encode()
    nj += b' ' * (-len(nj) % 4)
    res = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(nj) + 8 + len(out)) + struct.pack('<I', len(nj)) + b'JSON' + nj + struct.pack('<I', len(out)) + b'BIN\x00' + bytes(out)
    open(path, 'wb').write(res)
    print(f'COMPACT {len(raw):,} -> {len(res):,} bytes')


if MODE == 'export':
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format='GLB', export_yup=True,
        export_apply=False, export_animations=True, export_nla_strips=False,
        export_optimize_animation_size=True, export_texcoords=True, export_normals=True,
        export_materials='EXPORT', export_image_format='AUTO',
    )
    compact(OUT)
    tris = sum(sum(max(0, len(p.vertices) - 2) for p in o.data.polygons) for o in MESH)
    print(f'EXPORTED {OUT} ({os.path.getsize(OUT):,} bytes, {tris:,} tris)')
elif MODE == 'preview':
    out_dir = ARGS[1]
    os.makedirs(out_dir, exist_ok=True)
    cam_o, extra = rk.studio(res=(420, 560))
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'PNG'
    want = ARGS[2].split(',') if len(ARGS) > 2 else ['front', 'back', 'side', 'face', 'idle', 'run', 'jump', 'fade', 'fadeair', 'elbow', 'tea', 'soar', 'plunge', 'crash', 'lose', 'win', 'fp_idle', 'fp_run', 'fp_fade', 'fp_elbow', 'fp_tea', 'fp_soar', 'fp_plunge', 'fp_crash']
    AT_T = {'run': 0.25, 'fade': 0.4, 'fadeair': 0.4, 'elbow': 0.5, 'tea': 0.5, 'soar': 0.15, 'crash': 0.1, 'lose': 1, 'win': 0.4, 'fp_run': 0.15, 'fp_fade': 0.36, 'fp_elbow': 0.4, 'fp_tea': 0.5, 'fp_soar': 0.5}

    def shot_(fname, pos, tgt, act, k, lens=42):
        rig.show(act, k * bpy.data.actions[act].frame_range[1])
        fp, sel = act.startswith('fp_'), act in ('tea', 'win', 'fp_tea')
        OBS['L_Body'].hide_render = OBS['L_Head'].hide_render = fp
        OBS['L_Tea'].hide_render = not sel
        cam_o.location = Vector(pos)
        cam_o.rotation_euler = (Vector(tgt) - cam_o.location).to_track_quat('-Z', 'Y').to_euler()
        cam_o.data.lens = lens
        sc.render.filepath = os.path.join(out_dir, fname + '.png')
        bpy.ops.render.render(write_still=True)

    paths = []
    for w in want:
        if w == 'face':
            shot_(w, (-0.35, -1.0, 1.78), (0, 0, 1.70), 'select', 0, 60)
        elif w in ('front', 'back', 'side'):
            shot_(w, {'front': (0, -3.6, 1.2), 'back': (0, 3.6, 1.3), 'side': (-3.6, 0, 1.2)}[w], (0, 0, 1.08), 'select', 0)
        elif w.startswith('fp_'):
            cam_o.data.sensor_fit = 'VERTICAL'
            cam_o.data.sensor_height = 24
            sc.render.resolution_x, sc.render.resolution_y = 996, 560
            shot_(w, EYE, EYE + Vector((0, -1, 0)), w, AT_T.get(w, 0), 12 / math.tan(math.radians(34)))
            cam_o.data.sensor_fit = 'AUTO'
            sc.render.resolution_x = 420
        else:
            shot_(w, (-2.3, -3.0, 1.45), (0, 0, 1.05), w, AT_T.get(w, 0))
        paths.append(os.path.join(out_dir, w + '.png'))
    rk.contact_sheet(paths, os.path.join(out_dir, 'sheet.png'), 8)
    print('PREVIEWS DONE')
