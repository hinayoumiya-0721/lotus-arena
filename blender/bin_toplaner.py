"""Bin（世一上，內建角色，識別字 bin_toplaner）：Low-Poly 分件放樣 + 內嵌貼圖 + 解析式權重 -> 骨架 -> 動畫 -> GLB
對照三視圖設定：黑直瀏海電競選手＋耳麥、BLG 白黑青藍隊服（胸前「世一上」、袖側「BIN / 413」、背面「世一上 / BIN」）、
右手黃銅發光路燈（Jax）、左手青藍巨型大剪刀（Gwen）、背部尖刺剛背龜甲（「剛背」）、背後金色「太陽升起」光環。
用法:
  blender -b -P blender/bin_toplaner.py -- export
  blender -b -P blender/bin_toplaner.py -- preview <目錄> [集合]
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
from rigkit import R, Rig, frame_from, keys, lerp, smoothstep, srgb

ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'assets', 'bin_toplaner.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 配色（sRGB 0-255，對照三視圖）
SKIN = (242, 206, 178)
SKIN_D = (212, 168, 138)
HAIR = (24, 22, 26)
HAIR_L = (44, 42, 50)
WHITE = (238, 242, 246)
WHITE_D = (210, 218, 226)
BLACK = (24, 26, 32)
BLACK_L = (44, 48, 58)
CYAN = (56, 198, 232)
CYAN_D = (24, 128, 164)
CYAN_L = (158, 238, 255)
SHOE_W = (232, 238, 244)
SOLE = (188, 198, 208)
HEADSET = (26, 28, 34)
HEADSET_T = (54, 60, 72)

BRASS = (196, 152, 72)
BRASS_D = (124, 92, 42)
BRASS_L = (244, 214, 128)
WOOD = (98, 68, 44)
WOOD_D = (68, 44, 28)
LAMP_GLOW = (255, 224, 120)

SCIS_STEEL = (92, 124, 168)
SCIS_DARK = (48, 66, 98)
SCIS_BLADE = (118, 214, 252)
SCIS_EDGE = (210, 248, 255)

SHELL_DARK = (64, 58, 52)
SHELL_MID = (92, 84, 72)
SHELL_RIM = (156, 126, 76)
SPIKE_COL = (206, 162, 78)
SPIKE_TIP = (244, 218, 146)

SUN_GOLD = (255, 208, 72)
SUN_HI = (255, 242, 178)
PURE = (255, 255, 255)

# ------------------------------------------------------------ 關節位置（左側 +X，公尺；面向 -Y，Z 向上）
DZ = 0.020
ARM_A = math.radians(42)
AD = np.array([math.sin(ARM_A), 0.0, -math.cos(ARM_A)])
AN = np.array([-math.cos(ARM_A), 0.0, -math.sin(ARM_A)])
AT = np.array([0.0, -1.0, 0.0])
S = np.array([0.168, 0.012, 1.358])
L1, L2 = 0.272, 0.250
E = S + AD * L1
W = E + AD * L2
HIP = np.array([0.090, 0.008, 0.875])
KNEE = np.array([0.114, -0.004, 0.478])
ANK = np.array([0.136, 0.022, 0.105])
SPLAY = math.radians(10)
EYE = Vector((0, -0.125, 1.640))
KN_A, KN_B, J_A, J_B = 0.098, 0.093, 0.150, 0.138
TH1, TH2 = np.array([0.029, 0.035, 0.008]), np.array([0.058, 0.062, 0.016])
SUN_POS = np.array([0.0, 0.255, 1.615])


def hand_pt(u, v, w):
    return W + AD * u + AT * v + AN * w


def lin(c):
    return srgb(*np.clip(c, 0, 255))[:3]


def warp(V):
    V = np.array(V, float)
    V[..., 2] += DZ * np.clip((V[..., 2] - 0.105) / (0.86 - 0.105), 0, 1)
    return V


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


# ============================================================ 內嵌 Canvas 貼圖（512x512，零外部檔）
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


# 貼圖配置：正面外套 / 背面外套 / 左袖(BIN) / 右袖(413) / 剛背龜甲字板
CF = Chart((4, 240, 196, 260), (-0.21, 0.21, 0.87, 1.44))
CB = Chart((208, 240, 196, 260), (-0.21, 0.21, 0.87, 1.44))
CL = Chart((4, 8, 168, 224), (-0.21, 0.21, -0.51, 0.08))
CR = Chart((180, 8, 168, 224), (-0.21, 0.21, -0.51, 0.08))
CS = Chart((356, 8, 148, 148), (-1.0, 1.0, -1.0, 1.0))

# 正面 BLG 電競外套：白底＋黑/青藍側翼與中央拉鍊＋「世一上」
CF.rect(-0.21, 0.21, 0.87, 1.44, WHITE)
for sg in (-1, 1):
    CF.fill([(sg * 0.21, 0.87), (sg * 0.145, 0.87), (sg * 0.130, 1.12), (sg * 0.165, 1.38), (sg * 0.21, 1.44)], BLACK)
    CF.fill([(sg * 0.145, 0.90), (sg * 0.125, 0.90), (sg * 0.112, 1.12), (sg * 0.148, 1.36), (sg * 0.168, 1.36), (sg * 0.132, 1.12)], CYAN)
CF.rect(-0.008, 0.008, 0.87, 1.44, BLACK)
CF.rect(-0.21, 0.21, 0.87, 0.915, BLACK)
CF.rect(-0.21, 0.21, 0.915, 0.925, CYAN)
# 胸前小徽章與粗體「世一上」
CF.rect(0.068, 0.118, 1.298, 1.326, CYAN)
CF.rect(-0.118, -0.068, 1.298, 1.326, BLACK)
CF.rect(-0.118, -0.068, 1.292, 1.298, CYAN)
CF.text('世一上', 0.210, 0.082, 0.0, 1.210, BLACK, font='msjhbd.ttc', spacing=1.08)

# 背面外套：白底＋黑/青藍邊條＋「世一上 / BIN」
CB.rect(-0.21, 0.21, 0.87, 1.44, WHITE)
for sg in (-1, 1):
    CB.fill([(sg * 0.21, 0.87), (sg * 0.145, 0.87), (sg * 0.130, 1.12), (sg * 0.165, 1.38), (sg * 0.21, 1.44)], BLACK)
    CB.fill([(sg * 0.145, 0.90), (sg * 0.125, 0.90), (sg * 0.112, 1.12), (sg * 0.148, 1.36), (sg * 0.168, 1.36), (sg * 0.132, 1.12)], CYAN)
CB.rect(-0.21, 0.21, 0.87, 0.915, BLACK)
CB.rect(-0.21, 0.21, 0.915, 0.925, CYAN)
CB.rect(-0.21, 0.21, 1.385, 1.44, BLACK)
CB.text('世一上', 0.140, 0.044, 0.0, 1.348, BLACK, font='msjhbd.ttc', spacing=1.08)
CB.text('BIN', 0.160, 0.056, 0.0, 1.286, BLACK, font='ariblk.ttf', spacing=1.08)

# 左右長袖外套：黑肩條＋青藍邊＋「BIN」與「413」＋袖口束邊
for ch, label, fnt in ((CL, 'BIN', 'ariblk.ttf'), (CR, '413', 'ariblk.ttf')):
    ch.rect(-0.21, 0.21, -0.51, 0.08, WHITE)
    ch.rect(-0.21, 0.21, 0.015, 0.08, BLACK)
    ch.rect(-0.21, 0.21, -0.002, 0.015, CYAN)
    ch.rect(-0.21, 0.21, -0.51, -0.465, BLACK)
    ch.rect(-0.21, 0.21, -0.465, -0.448, CYAN)
    ch.text(label, 0.155, 0.095, 0.0, -0.145, BLACK, font=fnt, spacing=1.06)

# 剛背龜甲中央字板：深古銅底＋金色外框＋直排「剛背」
CS.rect(-1.0, 1.0, -1.0, 1.0, SHELL_DARK)
CS.rect(-0.88, 0.88, -0.90, 0.90, (124, 96, 54))
CS.rect(-0.78, 0.78, -0.80, 0.80, SHELL_DARK)
CS.text('剛', 0.72, 0.62, 0.0, 0.36, SPIKE_TIP, font='msjhbd.ttc', spacing=1.0)
CS.text('背', 0.72, 0.62, 0.0, -0.36, SPIKE_TIP, font='msjhbd.ttc', spacing=1.0)

JIMG = bpy.data.images.new('BinAtlas', TEXN, TEXN, alpha=False)
_px = CANVAS.reshape(TEXN, SS, TEXN, SS, 3).mean((1, 3))
JIMG.pixels.foreach_set(np.concatenate([_px, np.ones((TEXN, TEXN, 1), np.float32)], 2).ravel().astype(np.float32))
JIMG.update()
JIMG.pack()


# ============================================================ B_Body（白黑青藍 BLG 隊服＋運動褲＋球鞋）
body = Build('B_Body')
TORSO = [
    (0.875, 0.146, 0.104, 0.108, 2.5), (0.915, 0.150, 0.108, 0.110, 2.5), (0.985, 0.146, 0.106, 0.108, 2.4),
    (1.060, 0.142, 0.106, 0.108, 2.4), (1.140, 0.158, 0.116, 0.114, 2.5), (1.220, 0.174, 0.122, 0.120, 2.6),
    (1.300, 0.184, 0.122, 0.122, 2.6), (1.365, 0.176, 0.112, 0.116, 2.6), (1.410, 0.146, 0.092, 0.098, 2.4),
    (1.438, 0.096, 0.070, 0.078, 2.2),
]
NT = 28
tr = [sring((0, 0.008, z), (1, 0, 0), (0, -1, 0), hw, yf, NT, p, -math.pi / 2, yb) for z, hw, yf, yb, p in TORSO]
TV, TF = tri_sym(*loft(tr))


def torso_uv(f):
    if len(f) > 4 or max(f) >= NT * len(TORSO):
        return [SWATCH] * len(f)
    p = TV[list(f)].mean(0)
    ch = CF if p[1] < 0.008 else CB
    sg = 1 if ch is CF else -1
    return [ch.uv(sg * np.clip(TV[i, 0], -0.20, 0.20), np.clip(TV[i, 2], 0.875, 1.435)) for i in f]


body.add((TV, TF), PURE, w_torso, uv=torso_uv)
# 運動外套立領＋白色內搭
body.add(loft([
    sring((0, 0.006, 1.412), (1, 0, 0), (0, -1, 0), 0.098, 0.088, 16),
    sring((0, 0.008, 1.452), (1, 0, 0), (0, -1, 0), 0.086, 0.078, 16),
    sring((0, 0.010, 1.466), (1, 0, 0), (0, -1, 0), 0.076, 0.068, 16),
]), BLACK, w_neck)
body.add(loft([
    sring((0, 0.006, 1.418), (1, 0, 0), (0, -1, 0), 0.060, 0.056, 14),
    sring((0, 0.008, 1.498), (1, 0, 0), (0, -1, 0), 0.054, 0.054, 14),
    sring((0, 0.008, 1.545), (1, 0, 0), (0, -1, 0), 0.054, 0.054, 14),
]), SKIN, w_neck)

# 白色運動長褲＋黑青藍側條
PELV = [(0.775, 0.148, 0.104, 0.112, 2.6), (0.830, 0.152, 0.108, 0.116, 2.6), (0.885, 0.146, 0.104, 0.110, 2.5)]
body.add(loft([sring((0, 0.008, z), (1, 0, 0), (0, -1, 0), hw, yf, 18, p, 0, yb) for z, hw, yf, yb, p in PELV]), WHITE, w_pelvis)
LEG = [(0.835, 0.082, 0.092), (0.720, 0.080, 0.088), (0.600, 0.076, 0.084), (0.485, 0.069, 0.076), (0.370, 0.066, 0.072), (0.250, 0.058, 0.062), (0.165, 0.051, 0.054)]


def leg_col(i, c):
    if abs(c[0]) > 0.125 and 0.48 < c[2] < 0.78:
        return CYAN if 0.56 < c[2] < 0.72 else BLACK
    return WHITE


body.add(loft([sring((HIP[0] + (ANK[0] - HIP[0]) * ((0.835 - z) / 0.67), 0.006, z), (1, 0, 0), (0, -1, 0), rx, ry, 14, 2.3) for z, rx, ry in LEG]), leg_col, w_leg, mirror=True)
body.add(loft([sring((ANK[0], ANK[1] - 0.002, z), (1, 0, 0), (0, -1, 0), 0.032, 0.036, 10) for z in (0.175, 0.130, 0.085)]), SKIN, w_leg, mirror=True)

# 球鞋（白＋青藍條紋）
ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())
foot = lambda V: (V @ ZS.T) + (ANK[0], ANK[1], 0)
SHOE_S = [(0.088, 0.026, 0.032, 0.082), (0.045, 0.045, 0.024, 0.120), (-0.010, 0.048, 0.024, 0.126),
          (-0.075, 0.052, 0.024, 0.106), (-0.145, 0.054, 0.024, 0.080), (-0.205, 0.038, 0.028, 0.058)]
body.add((foot(loft([sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, 12, 2.4) for y, hw, z0, z1 in SHOE_S])[0]),
          loft([sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, 12, 2.4) for y, hw, z0, z1 in SHOE_S])[1]),
         lambda i, c: CYAN if (i % 12) in (0, 1, 11) and 10 < i < 58 else SHOE_W, 'foot_L', mirror=True)
V_s, F_s = box((0, -0.058, 0.014), (0.102, 0.295, 0.028), 0.016)
body.add((foot(V_s), F_s), SOLE, 'foot_L', mirror=True)


# ============================================================ B_Head（黑直瀏海＋冷靜神情＋黑色電競耳麥）
head = Build('B_Head')
HEAD = [
    (1.500, 0.026, 0.064, -0.020, 2.1), (1.522, 0.052, 0.084, 0.008, 2.2), (1.555, 0.072, 0.095, 0.046, 2.3),
    (1.595, 0.085, 0.099, 0.082, 2.3), (1.635, 0.089, 0.099, 0.096, 2.3), (1.675, 0.086, 0.096, 0.098, 2.25),
    (1.710, 0.076, 0.084, 0.088, 2.2), (1.735, 0.052, 0.060, 0.064, 2.1), (1.748, 0.024, 0.030, 0.032, 2.0),
]
HV, HF = loft([sring((0, (yb - yf) / 2, z), (1, 0, 0), (0, -1, 0), hw, (yf + yb) / 2, 20, p) for z, hw, yf, yb, p in HEAD])
head.add((HV, HF), SKIN, 'head', ao=0.35)
FT = bvh_of((HV, HF))


def fdecal(pts, off, col, mirror=True):
    head.add(decal(FT, pts, [tuple(range(len(pts)))], (0, 1, 0), off, 0.018, 0.018), col, 'head', mirror=mirror, fix=False, ao=0.1)


EX, EZ = 0.0345, 1.622
fdecal([(EX + x, EZ + z) for x, z in ((-0.016, -0.003), (-0.008, 0.004), (0.004, 0.005), (0.015, 0.002), (0.012, -0.005), (-0.004, -0.005))], 0.0016, (246, 244, 242))
fdecal([(EX + 0.006 * math.cos(a), EZ - 0.0005 + min(0.0048, 0.006 * math.sin(a))) for a in np.linspace(0, 2 * math.pi, 10)[:-1]], 0.0022, (36, 30, 28))
fdecal([(EX - 0.0016 + 0.0015 * math.cos(a), EZ + 0.0016 + 0.0015 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 6)[:-1]], 0.0028, PURE)
head.add(ribbon(FT, [(EX - 0.017, 0, EZ - 0.001), (EX - 0.008, 0, EZ + 0.005), (EX + 0.005, 0, EZ + 0.006), (EX + 0.016, 0, EZ + 0.002)],
                (0, 1, 0), 0.0026, 0.0028, 0.010, False), HAIR, 'head', mirror=True, fix=False)
head.add(ribbon(FT, [(EX - 0.019, 0, 1.646), (EX, 0, 1.651), (EX + 0.020, 0, 1.647)], (0, 1, 0), 0.0042, 0.0026, 0.010, False), HAIR, 'head', mirror=True, fix=False)
# 冷靜篤定嘴型與挺鼻
head.add(ribbon(FT, [(-0.018, 0, 1.545), (0.0, 0, 1.544), (0.018, 0, 1.547)], (0, 1, 0), 0.0020, 0.0025, 0.010, False), (150, 92, 82), 'head', fix=False)
fdecal([(-0.004, 1.588), (0.004, 1.588), (0.008, 1.576), (-0.008, 1.576)], 0.0042, SKIN_D, mirror=False)

# 耳朵
head.add(cyl((0.088, 0.006, 1.616), (1, 0, 0), [(0, 0.018), (0.012, 0.022), (0.018, 0.014)], 8), SKIN, 'head', mirror=True)

# 黑色直短髮髮殼＋微齊瀏海
CAP = [(1.575, 0.092, 0.010, 0.106), (1.628, 0.099, 0.048, 0.112), (1.678, 0.100, 0.098, 0.110),
       (1.716, 0.092, 0.100, 0.102), (1.746, 0.072, 0.082, 0.084), (1.766, 0.040, 0.048, 0.050), (1.774, 0.010, 0.012, 0.014)]
head.add(loft([sring((0, 0.010, z), (1, 0, 0), (0, -1, 0), hw, yf, 22, 2.25, 0, yb) for z, hw, yf, yb in CAP], False, True),
         lambda i, c: HAIR_L if c[2] > 1.71 else HAIR, 'head', ao=0.35)
# 前額微齊瀏海（7 束俐落直髮）
for x, z_end, w_b in ((-0.068, 1.648, 0.020), (-0.044, 1.642, 0.022), (-0.022, 1.646, 0.020), (0.0, 1.650, 0.019),
                      (0.022, 1.644, 0.021), (0.046, 1.641, 0.022), (0.068, 1.649, 0.020)):
    yc = -0.102 * math.sqrt(max(0.15, 1 - (x / 0.108) ** 2))
    V_b, F_b = loft([
        sring((x * 0.85, yc + 0.022, 1.718), (1, 0, 0), (0, 1, 0), w_b * 0.9, 0.012, 6),
        sring((x, yc - 0.004, 1.682), (1, 0, 0), (0, 1, 0), w_b, 0.010, 6),
        sring((x, yc + 0.002, z_end), (1, 0, 0), (0, 1, 0), w_b * 0.38, 0.005, 6),
    ])
    head.add((V_b, F_b), HAIR, 'head', ao=0.25)

# 黑色電競耳麥（頭帶＋雙側青藍環耳罩＋左側麥克風桿）
hb_pts = []
for k in range(13):
    a = math.radians(-8 + 196 * k / 12)
    hb_pts.append(np.array([math.cos(a) * 0.106, 0.008, 1.630 + math.sin(a) * 0.152]))
rings_hb = []
for i, q in enumerate(hb_pts):
    d = hb_pts[min(i + 1, 12)] - hb_pts[max(i - 1, 0)]
    d /= np.linalg.norm(d)
    s = np.cross(d, (0, 1, 0))
    s /= np.linalg.norm(s)
    rings_hb.append(sring(q, s, (0, 1, 0), 0.010, 0.022, 8, 2.4))
head.add(loft(rings_hb), HEADSET, 'head', ao=0.2)
head.add(cyl((0.098, 0.008, 1.622), (1, 0, 0), [(0, 0.044), (0.012, 0.048), (0.032, 0.044), (0.038, 0.034)], 14),
         lambda i, c: CYAN if 28 <= i < 42 and abs(c[0]) > 0.125 else HEADSET, 'head', mirror=True)
# 麥克風桿（右側臉頰，角色左邊 +X）
mic_pts = [np.array([0.118, -0.008, 1.592]), np.array([0.114, -0.072, 1.564]), np.array([0.056, -0.116, 1.546])]
head.add(loft([sring(q, (0, 0, 1), (1, 0, 0), 0.0045, 0.0045, 6) for q in mic_pts]), HEADSET_T, 'head')
head.add(cyl((0.046, -0.118, 1.545), (-0.9, -0.35, 0), [(0, 0.009), (0.016, 0.009)], 8), BLACK, 'head')


# ============================================================ B_Arms（袖子帶 BIN / 413＋雙手）
arms_b = Build('B_Arms')


def arm_ring(s, r, n=14, flat=1.0, p=2.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n, p)


SLV = [(-0.055, 0.022), (-0.040, 0.045), (-0.018, 0.064), (0.020, 0.072), (0.075, 0.070), (0.145, 0.066),
       (0.220, 0.061), (0.295, 0.057), (0.370, 0.052), (0.435, 0.045), (0.485, 0.040), (0.495, 0.032)]
sv = [arm_ring(s, r, 16) for s, r in SLV]
SV, SF = tri_sym(*loft(sv))


def sleeve_uv(ch, sg):
    def f_(f):
        if len(f) > 4 or max(f) >= 16 * (len(SLV) - 1):
            return [SWATCH] * len(f)
        js = [(i % 16 - 4) % 16 for i in f]
        if max(js) - min(js) > 8:
            js = [j or 16 for j in js]
        return [ch.uv(sg * (j - 8) / 16 * 0.42, -SLV[i // 16][0]) for i, j in zip(f, js)]
    return f_


arms_b.add((SV, SF), PURE, w_arm, mirror=True, uv=sleeve_uv(CL, -1), uvm=sleeve_uv(CR, 1))
ARM = [(0.455, 0.034), (0.485, 0.029), (0.522, 0.026)]
arms_b.add(loft([arm_ring(s, r, 12) for s, r in ARM]), SKIN, w_arm, mirror=True)


def pring(u, v0, v1, th, w0=0.0, n=10, p=2.6):
    return sring(hand_pt(u, (v0 + v1) / 2, w0), AT, AN, (v1 - v0) / 2, th / 2, n, p)


PALM = [(-0.014, -0.025, 0.025, 0.043, 0), (0.016, -0.032, 0.032, 0.042, 0.001), (0.048, -0.041, 0.041, 0.040, 0.001),
        (0.082, -0.044, 0.044, 0.035, -0.001), (0.104, -0.040, 0.040, 0.022, -0.003)]
arms_b.add(loft([pring(*r) for r in PALM]), SKIN, w_arm, mirror=True)


def finger(v, vt, r, kn, jt, tip, wf, w0=-0.004):
    rows = [(kn - 0.018, r), (kn, r * 1.08), (jt, r * 1.02), (tip - 0.012, r * 0.88), (tip, r * 0.35)]
    rs = [sring(hand_pt(u, v + (vt - v) * max(0.0, (u - kn) / (tip - kn)), w0), AT, AN, q, q, 6) for u, q in rows]
    arms_b.add(loft(rs), SKIN, wf, mirror=True)


finger(0.033, 0.025, 0.0114, KN_A, J_A, 0.200, w_finger('fingerA', KN_A, J_A))
finger(0.011, 0.003, 0.0118, KN_A, J_A, 0.210, w_finger('fingerA', KN_A, J_A))
finger(-0.012, -0.014, 0.0112, KN_B, J_B, 0.192, w_finger('fingerB', KN_B, J_B))
finger(-0.033, -0.035, 0.0100, KN_B, J_B, 0.172, w_finger('fingerB', KN_B, J_B))


def thumb():
    a, b = hand_pt(*TH1), hand_pt(*TH2)
    d = (b - a) / np.linalg.norm(b - a)
    ln = np.linalg.norm(b - a)
    s = np.cross(d, AN)
    s /= np.linalg.norm(s)
    n = np.cross(s, d)
    rows = [(-0.012, 0.014), (0.010, 0.0155), (ln, 0.013), (ln + 0.028, 0.010), (ln + 0.038, 0.0035)]

    def wt(P):
        u = (P - a) @ d
        k1 = smoothstep(-0.010, 0.010, u)
        k2 = smoothstep(ln - 0.010, ln + 0.010, u)
        return {'hand_L': 1 - k1, 'thumb1_L': k1 * (1 - k2), 'thumb2_L': k1 * k2}
    arms_b.add(loft([sring(a + d * u, s, n, r, r, 7) for u, r in rows]), SKIN, wt, mirror=True)


thumb()


# ============================================================ 右手武器：發光復古黃銅路燈（B_Lamp + B_LampGlow，hand_R）
WR = W * (-1, 1, 1)
HR_GRIP = np.array([WR[0] - 0.035, WR[1] - 0.045, WR[2] + 0.045])
LA_AXIS = np.array([-0.06, -0.14, 0.99])
LA_AXIS /= np.linalg.norm(LA_AXIS)
lamp_b = Build('B_Lamp')
lamp_g = Build('B_LampGlow')

# 路燈長木柄＋黃銅環箍＋底端尖錐（全部綁定 lamp 骨，方便反擊風暴頭頂水平直升機式旋轉）
lamp_b.add(cyl(HR_GRIP - LA_AXIS * 0.62, LA_AXIS, [
    (0.0, 0.008), (0.06, 0.034), (0.10, 0.024), (0.58, 0.022), (0.66, 0.030), (0.72, 0.024), (1.06, 0.026), (1.14, 0.056), (1.18, 0.064)
], 10), lambda i, c: BRASS if c[2] > HR_GRIP[2] + 0.42 or c[2] < HR_GRIP[2] - 0.50 else WOOD, 'lamp', smooth=False)
# 燈籠底座、頂蓋、尖頂
LC0 = HR_GRIP + LA_AXIS * 0.56
lamp_b.add(cyl(LC0, LA_AXIS, [(0.0, 0.062), (0.03, 0.072), (0.06, 0.064)], 6), BRASS, 'lamp', smooth=False)
lamp_b.add(cyl(LC0 + LA_AXIS * 0.28, LA_AXIS, [(0.0, 0.116), (0.03, 0.122), (0.08, 0.078), (0.15, 0.028), (0.21, 0.008)], 6),
           lambda i, c: BRASS_L if i >= 12 else BRASS, 'lamp', smooth=False)
# 燈籠四角黃銅肋條
s_l = np.cross(LA_AXIS, (0, 1, 0))
s_l /= np.linalg.norm(s_l)
u_l = np.cross(s_l, LA_AXIS)
for k in range(6):
    a = k * math.pi / 3
    d_r = s_l * math.cos(a) + u_l * math.sin(a)
    p0 = LC0 + LA_AXIS * 0.05 + d_r * 0.064
    p1 = LC0 + LA_AXIS * 0.29 + d_r * 0.104
    lamp_b.add(cyl(p0, p1 - p0, [(0.0, 0.011), (np.linalg.norm(p1 - p0), 0.012)], 5), BRASS_D, 'lamp', smooth=False)
# 發光燈芯玻璃體
lamp_g.add(cyl(LC0 + LA_AXIS * 0.06, LA_AXIS, [(0.0, 0.054), (0.11, 0.082), (0.22, 0.088)], 6), LAMP_GLOW, 'lamp', smooth=False)
TIP_R = LC0 + LA_AXIS * 0.36


# ============================================================ 左手武器：青藍巨型大剪刀（B_Scissors，hand_L）
SC_GRIP = np.array([W[0] + 0.045, W[1] - 0.055, W[2] + 0.035])
SC_FWD = np.array([0.14, -0.82, 0.55])
SC_FWD /= np.linalg.norm(SC_FWD)
SC_SIDE = np.cross(SC_FWD, (0, 0, 1))
SC_SIDE /= np.linalg.norm(SC_SIDE)
SC_UP = np.cross(SC_SIDE, SC_FWD)
scis_b = Build('B_Scissors')


def sc_pt(f, s, u):
    return SC_GRIP + SC_FWD * f + SC_SIDE * s + SC_UP * u


SC_PIVOT = sc_pt(0.06, 0.0, 0.0)


def sc_blade(side_sgn, open_ang):
    ang = math.radians(open_ang * side_sgn)
    cf, sf = math.cos(ang), math.sin(ang)
    bd = SC_FWD * cf + SC_UP * sf
    bu = -SC_FWD * sf + SC_UP * cf
    bone = 'scis_A' if side_sgn > 0 else 'scis_B'
    rows = [(-0.08, 0.026, 0.012), (0.04, 0.048, 0.012), (0.26, 0.058, 0.010), (0.50, 0.044, 0.008), (0.74, 0.022, 0.005), (0.90, 0.004, 0.003)]
    rs = []
    for t, w_, th in rows:
        c = sc_pt(0.06, side_sgn * 0.016, 0.0) + bd * t
        rs.append(sring(c, bu, SC_SIDE, w_, th, 6, 1.4))
    scis_b.add(loft(rs), lambda i, c: SCIS_EDGE if i >= 18 else SCIS_BLADE, bone, smooth=False)
    # 剪刀圓環握柄
    hc = sc_pt(-0.14, side_sgn * 0.014, side_sgn * 0.085)
    ring_pts = []
    for k in range(13):
        a = k * 2 * math.pi / 12
        ring_pts.append(hc + (SC_FWD * math.cos(a) + SC_UP * math.sin(a)) * 0.072)
    scis_b.add(loft([sring(q, SC_SIDE, (q - hc) / (np.linalg.norm(q - hc) + 1e-6), 0.016, 0.018, 6) for q in ring_pts]), SCIS_STEEL, bone)


sc_blade(1, 13.5)
sc_blade(-1, 13.5)
# 剪刀中心轉軸徽章
scis_b.add(cyl(sc_pt(0.06, -0.036, 0.0), SC_SIDE, [(0.0, 0.052), (0.036, 0.060), (0.072, 0.052)], 10), SCIS_DARK, 'hand_L', smooth=False)
scis_b.add(cyl(sc_pt(0.06, -0.044, 0.0), SC_SIDE, [(0.0, 0.026), (0.088, 0.026)], 8), CYAN_L, 'hand_L', smooth=False)
TIP_L = sc_pt(0.88, 0.0, 0.0)


# ============================================================ 背部：尖刺剛背裝甲（B_Shell，chest）
shell_b = Build('B_Shell')
SC_C = np.array([0.0, 0.165, 1.185])
# 八角厚重龜甲殼體
shell_rings = [
    sring(SC_C + (0, -0.030, 0), (1, 0, 0), (0, 0, 1), 0.235, 0.285, 8, 2.2, math.pi / 8),
    sring(SC_C + (0, 0.038, 0), (1, 0, 0), (0, 0, 1), 0.258, 0.305, 8, 2.2, math.pi / 8),
    sring(SC_C + (0, 0.105, 0), (1, 0, 0), (0, 0, 1), 0.210, 0.250, 8, 2.2, math.pi / 8),
    sring(SC_C + (0, 0.138, 0), (1, 0, 0), (0, 0, 1), 0.118, 0.148, 8, 2.2, math.pi / 8),
]
SHV, SHF = loft(shell_rings)
shell_b.add((SHV, SHF), lambda i, c: SHELL_RIM if i < 8 else (CYAN_D if i in (9, 13, 17, 21) else SHELL_MID if i < 16 else SHELL_DARK), 'chest', smooth=False)

# 中央「剛背」貼圖牌（朝 +Y 背面，法線向外）
pv = np.array([
    [-0.095, SC_C[1] + 0.145, SC_C[2] - 0.122],
    [0.095, SC_C[1] + 0.145, SC_C[2] - 0.122],
    [0.095, SC_C[1] + 0.145, SC_C[2] + 0.122],
    [-0.095, SC_C[1] + 0.145, SC_C[2] + 0.122],
])
puv = [CS.uv(1.0, -1.0), CS.uv(-1.0, -1.0), CS.uv(-1.0, 1.0), CS.uv(1.0, 1.0)]
shell_b.add((pv, [(0, 3, 2, 1)]), PURE, 'chest', smooth=False, fix=False, uv=lambda f: [puv[i] for i in f])

# 金色剛背尖刺（外圈 8 根＋左右肩脊 2 根）
for k in range(8):
    a = k * math.pi / 4 + math.pi / 8
    dx, dz = math.cos(a), math.sin(a)
    base = SC_C + np.array([dx * 0.215, 0.055, dz * 0.258])
    axis = np.array([dx * 0.72, 0.65, dz * 0.72])
    shell_b.add(cone(base, axis, 0.135, 0.036, 0.004, 6), lambda i, c: SPIKE_TIP if i >= 6 else SPIKE_COL, 'chest', smooth=False)
for sx in (-1, 1):
    for dz_o in (-0.095, 0.095):
        base = SC_C + np.array([sx * 0.125, 0.118, dz_o])
        axis = np.array([sx * 0.42, 0.88, dz_o * 1.4])
        shell_b.add(cone(base, axis, 0.105, 0.028, 0.004, 6), lambda i, c: SPIKE_TIP if i >= 6 else SPIKE_COL, 'chest', smooth=False)
# 雙肩黑色背帶（從龜甲貼合肩線上緣繞向前肩，避免穿模）
for sx in (-1, 1):
    pts_st = [
        np.array([sx * 0.120, 0.145, 1.385]),
        np.array([sx * 0.122, 0.082, 1.430]),
        np.array([sx * 0.120, -0.008, 1.432]),
        np.array([sx * 0.116, -0.088, 1.390]),
        np.array([sx * 0.116, -0.122, 1.300]),
    ]
    shell_b.add(loft([sring(q, (1, 0, 0), (0, 0, 1), 0.018, 0.010, 6) for q in pts_st]), BLACK, 'chest')


# ============================================================ 背後懸浮：「太陽升起」金色圓盤光環（B_Sun，sun 骨）
sun_b = Build('B_Sun')
# 外圈金環（面朝 -Y / +Y）
ring_in, ring_out = 0.205, 0.258
sn = 24
s_pts = []
for k in range(sn):
    a = k * 2 * math.pi / sn
    s_pts.append((math.cos(a), math.sin(a)))
r_f = np.array([[SUN_POS[0] + cx * ring_in, SUN_POS[1] - 0.012, SUN_POS[2] + cz * ring_in] for cx, cz in s_pts]
               + [[SUN_POS[0] + cx * ring_out, SUN_POS[1] - 0.012, SUN_POS[2] + cz * ring_out] for cx, cz in s_pts]
               + [[SUN_POS[0] + cx * ring_in, SUN_POS[1] + 0.012, SUN_POS[2] + cz * ring_in] for cx, cz in s_pts]
               + [[SUN_POS[0] + cx * ring_out, SUN_POS[1] + 0.012, SUN_POS[2] + cz * ring_out] for cx, cz in s_pts])
r_faces = []
for k in range(sn):
    kn = (k + 1) % sn
    r_faces.append((k, kn, sn + kn, sn + k))
    r_faces.append((2 * sn + k, 3 * sn + k, 3 * sn + kn, 2 * sn + kn))
    r_faces.append((sn + k, sn + kn, 3 * sn + kn, 3 * sn + k))
    r_faces.append((k, 2 * sn + k, 2 * sn + kn, kn))
sun_b.add((r_f, r_faces), SUN_GOLD, 'sun', smooth=False)
# 12 道鋒利金色光芒尖刺
for k in range(12):
    a = k * math.pi / 6
    dx, dz = math.cos(a), math.sin(a)
    lng = 0.145 if k % 2 == 0 else 0.095
    base = SUN_POS + np.array([dx * 0.245, 0.0, dz * 0.245])
    sun_b.add(cone(base, (dx, 0, dz), lng, 0.036, 0.004, 4), SUN_HI if k % 2 == 0 else SUN_GOLD, 'sun', smooth=False)


# ============================================================ 建立物件與材質
mat_tex = rk.material('BinCloth', rough=0.68, vcol=True, image=JIMG)
mat_skin = rk.material('BinMat', rough=0.64, vcol=True)
mat_brass = rk.material('BinBrass', rough=0.34, metal=0.68, vcol=True)
mat_scis = rk.material('BinScissors', rough=0.22, metal=0.45, vcol=True, emission=srgb(*CYAN_L), double=True)
mat_glow = rk.material('BinLampGlow', color=srgb(*LAMP_GLOW), rough=0.2, emission=srgb(*LAMP_GLOW))
mat_sun = rk.material('BinSun', color=srgb(*SUN_GOLD), rough=0.2, metal=0.3, emission=srgb(*SUN_GOLD), double=True)

OBS = {}
for b, ang, m, tall in (
    (body, 40, mat_tex, True),
    (head, 56, mat_skin, True),
    (arms_b, 48, mat_tex, True),
    (lamp_b, 35, mat_brass, True),
    (lamp_g, 35, mat_glow, True),
    (scis_b, 35, mat_scis, True),
    (shell_b, 40, mat_tex, True),
    (sun_b, 35, mat_sun, True),
):
    ob = b.finish(m, ang, tall)
    b.paint(ob, 0.85 if b in (body, arms_b, shell_b) else 0.90)
    OBS[b.name] = ob

# 微調發光強度讓燈籠與太陽光環溫暖亮眼但不刺眼
for mn, val in (('BinLampGlow', 2.4), ('BinSun', 1.65), ('BinScissors', 0.45)):
    bsdf = next(n for n in bpy.data.materials[mn].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Emission Strength'].default_value = val

# ============================================================ 骨架
def Z_(v):
    if np.isscalar(v):
        return float(warp(np.array([0.0, 0.0, float(v)]))[2])
    return tuple(warp(np.asarray(v, float)))


bones = [
    ('root', (0, 0, 0), (0, 0, 0.3), None),
    ('hips', (0, 0.01, Z_(0.88)), (0, 0.01, Z_(1.02)), 'root'),
    ('spine', (0, 0.01, Z_(1.02)), (0, 0.01, Z_(1.18)), 'hips'),
    ('chest', (0, 0.01, Z_(1.18)), (0, 0.01, Z_(1.44)), 'spine'),
    ('neck', (0, 0.01, Z_(1.44)), (0, 0.01, Z_(1.51)), 'chest'),
    ('head', (0, 0.01, Z_(1.51)), (0, 0.01, Z_(1.76)), 'neck'),
    ('eye', tuple(EYE), tuple(EYE + Vector((0, -0.08, 0))), 'head'),
    ('sun', Z_(SUN_POS), Z_(SUN_POS + (0, 0.14, 0)), 'chest'),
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
bones += [
    ('lamp', Z_(HR_GRIP), Z_(HR_GRIP + LA_AXIS * 0.45), 'hand_R'),
    ('scis_A', Z_(SC_PIVOT), Z_(SC_PIVOT + SC_FWD * 0.45), 'hand_L'),
    ('scis_B', Z_(SC_PIVOT), Z_(SC_PIVOT + SC_FWD * 0.45), 'hand_L'),
    ('tip_R', Z_(TIP_R), Z_(TIP_R + (0, -0.08, 0)), 'lamp'),
    ('tip_L', Z_(TIP_L), Z_(TIP_L + (0, -0.08, 0)), 'scis_A'),
]

rig = Rig('BinRig', bones)
MESH = list(OBS.values())
rig.bind(*MESH)

# ============================================================ 姿勢與動畫工具
def arm_rot(p, sd, x=0, y=0, z=0, ex=0, ey=0, ez=0, hx=0, hy=0, hz=0, fist=0.75):
    sg = 1 if sd == '_L' else -1
    p.rot('upperarm' + sd, m=R(x=x, y=y * sg, z=z * sg))
    p.rot('forearm' + sd, m=R(x=ex, y=ey * sg, z=ez * sg))
    p.rot('hand' + sd, m=R(x=hx, y=hy * sg, z=hz * sg))
    c = 68 * fist
    for b in ('fingerA1', 'fingerB1'):
        p.rot(b + sd, m=R(y=c * sg))
    for b in ('fingerA2', 'fingerB2'):
        p.rot(b + sd, m=R(y=c * 0.75 * sg))
    p.rot('thumb1' + sd, m=R(x=-24 * fist, y=28 * fist * sg))


def snip_blades(p, deg):
    # Gwen Q 剪刀雙刃開合：deg > 0 張開，deg = -13 喀嚓咬合
    ax = Vector(SC_SIDE)
    p.rot('scis_A', m=Matrix.Rotation(math.radians(deg), 4, ax))
    p.rot('scis_B', m=Matrix.Rotation(math.radians(-deg), 4, ax))


def idle(t):
    p = rig.pose()
    br = math.sin(t * 2 * math.pi)
    p.rot('hips', move=(0, 0, -0.012 + br * 0.008))
    p.rot('chest', m=R(x=3 + br * 1.5, z=-4))
    p.rot('head', m=R(x=-2 - br * 1.0, z=4))
    p.rot('sun', m=R(y=t * 360))
    arm_rot(p, '_R', x=14, y=8, z=-10, ex=36 + br * 2, hy=10)
    arm_rot(p, '_L', x=18, y=10, z=-12, ex=42 - br * 2, hy=-8)
    snip_blades(p, 2.0 * br)
    for sd, sgn in (('_L', 1), ('_R', -1)):
        p.rot('thigh' + sd, m=R(x=4, z=sgn * 4))
        p.rot('shin' + sd, m=R(x=-8))
        p.rot('foot' + sd, m=R(x=4))
    return p


def select(t):
    p = rig.pose()
    br = math.sin(t * 2 * math.pi)
    p.rot('hips', move=(0, 0, -0.015 + br * 0.010))
    p.rot('chest', m=R(x=2, z=-8 + br * 2))
    p.rot('head', m=R(x=-3, z=8))
    p.rot('sun', m=R(y=t * 360))
    # 右手穩舉路燈、左手自信架起大剪刀
    arm_rot(p, '_R', x=26, y=16, z=-16, ex=54 + br * 2, hy=12)
    arm_rot(p, '_L', x=22, y=14, z=-14, ex=46 - br * 2, hy=-10)
    snip_blades(p, 2.5 * br)
    p.rot('thigh_L', m=R(x=6, z=6))
    p.rot('thigh_R', m=R(x=-6, z=-6))
    p.rot('shin_L', m=R(x=-10))
    p.rot('shin_R', m=R(x=-6))
    return p


def win(t):
    p = rig.pose()
    br = math.sin(t * 2 * math.pi)
    p.rot('hips', move=(0, 0, -0.010 + br * 0.014))
    p.rot('chest', m=R(x=-4, z=math.sin(t * 2 * math.pi) * 6))
    p.rot('head', m=R(x=-5, z=-4))
    p.rot('sun', m=R(y=t * 720))
    arm_rot(p, '_R', x=48 + br * 6, y=24, z=-26, ex=48)
    arm_rot(p, '_L', x=34, y=22, z=-22, ex=52)
    return p


def run(t):
    p = rig.pose()
    a = t * 2 * math.pi
    sw = math.sin(a)
    bo = abs(math.cos(a))
    p.rot('hips', move=(0, 0, -0.045 + bo * 0.048))
    p.rot('chest', m=R(x=12, z=-sw * 12))
    p.rot('head', m=R(x=-10, z=sw * 6))
    p.rot('sun', m=R(y=t * 360))
    arm_rot(p, '_R', x=20 - sw * 28, y=12, z=-12, ex=48 + sw * 10)
    arm_rot(p, '_L', x=20 + sw * 28, y=12, z=-12, ex=48 - sw * 10)
    snip_blades(p, 2.0 * sw)
    for sd, s in (('_L', sw), ('_R', -sw)):
        p.rot('thigh' + sd, m=R(x=s * 38))
        p.rot('shin' + sd, m=R(x=-max(0, -s * 54) - 10))
        p.rot('foot' + sd, m=R(x=s * 16))
    return p


def jump(t):
    p = rig.pose()
    p.rot('hips', move=(0, 0, 0.04))
    p.rot('chest', m=R(x=8))
    p.rot('sun', m=R(y=t * 360))
    arm_rot(p, '_R', x=30, y=18, z=-18, ex=45)
    arm_rot(p, '_L', x=14, y=22, z=-20, ex=40)
    p.rot('thigh_L', m=R(x=28))
    p.rot('shin_L', m=R(x=-42))
    p.rot('thigh_R', m=R(x=-12))
    p.rot('shin_R', m=R(x=-24))
    return p


def hit(t):
    k = keys(t, (0, 0), (0.25, 1), (1, 0))
    p = rig.pose()
    p.rot('hips', move=(0, k * 0.04, -k * 0.02))
    p.rot('chest', m=R(x=-14 * k, z=10 * k))
    p.rot('head', m=R(x=-10 * k))
    arm_rot(p, '_R', x=10, y=12, ex=36)
    arm_rot(p, '_L', x=10, y=12, ex=36)
    return p


LIFT = {}


def lose(t):
    k = keys(t, (0, 0), (0.30, 0.35), (0.68, 1), (1, 1))
    p = rig.pose()
    p.rot('hips', m=R(x=-78 * k), move=(0, 0.14 * k, -0.78 * k + LIFT.get(round(t * 1000), 0.0)))
    p.rot('chest', m=R(x=-12 * k))
    p.rot('head', m=R(x=18 * k, z=14 * k))
    arm_rot(p, '_R', x=12 - 22 * k, y=38 * k, ex=25)
    arm_rot(p, '_L', x=12 - 18 * k, y=32 * k, ex=30)
    return p


def lamp(t):
    # 右手路燈橫掃（起手 -> 猛揮 -> 收勢）
    k = keys(t, (0, 0), (0.22, -1.0), (0.52, 1.0), (1.0, 0))
    p = rig.pose()
    p.rot('hips', move=(0, -0.04 * max(0, k), -0.03 * abs(k)))
    p.rot('chest', m=R(x=8 + 10 * max(0, k), z=26 * k))
    p.rot('head', m=R(z=-18 * k))
    p.rot('sun', m=R(y=t * 360))
    arm_rot(p, '_R', x=34 + 34 * max(0, k) - 18 * max(0, -k), y=24 - 50 * k, z=-18 + 38 * k, ex=28)
    arm_rot(p, '_L', x=12, y=14, ex=46)
    return p


def _aim_bone(p, b, rest_dir, want_dir, ref_up=(0, 0, 1)):
    # 把骨頭從 rest_dir 轉到 want_dir（最短弧，避免 Euler 軸向混淆）
    a = Vector(rest_dir).normalized()
    w = Vector(want_dir).normalized()
    q = a.rotation_difference(w)
    p.set_global_rot(b, q.to_matrix())


def snip(t):
    # Gwen Q 風格：左手把巨型大剪刀平舉對準正前方（-Y），快速連剪 3 下（張開→喀嚓咬合→張開→喀嚓→大張→重剪！）
    deg = keys(t, (0, 2), (0.10, 18), (0.20, -13), (0.32, 22), (0.44, -13), (0.62, 30), (0.76, -14), (0.86, -12), (1.0, 0))
    push = keys(t, (0, 0), (0.10, -0.35), (0.20, 0.55), (0.32, -0.30), (0.44, 0.65), (0.62, -0.55), (0.76, 1.05), (0.90, 0.25), (1.0, 0))
    p = rig.pose()
    p.rot('hips', move=(0, -0.065 * max(0, push), -0.03 * abs(push)))
    p.rot('chest', m=R(x=8 + 8 * max(0, push) - 4 * max(0, -push), z=-6 - 6 * push))
    p.rot('head', m=R(x=-5, z=6 + 6 * push))
    p.rot('sun', m=R(y=t * 360))
    # 左臂指向正前（略往內收），手掌與大剪刀鎖定正前方水平前刺，雙刃隨 3 次節奏張合
    _aim_bone(p, 'upperarm_L', AD, (-0.18, -0.96, -0.18 + 0.10 * push))
    _aim_bone(p, 'forearm_L', AD, (-0.14, -0.98, 0.08 + 0.06 * push))
    q_aim = Vector(SC_FWD).rotation_difference(Vector((0.0, -1.0, 0.04))).to_matrix()
    p.set_global_rot('hand_L', q_aim)
    snip_blades(p, deg)
    for b_ in ('fingerA1', 'fingerB1'):
        p.rot(b_ + '_L', m=R(y=52))
    p.rot('thumb1_L', m=R(x=-18, y=22))
    arm_rot(p, '_R', x=10 - 12 * max(0, push), y=18, z=-16, ex=52)
    p.rot('thigh_L', m=R(x=18 + 10 * max(0, push), z=6))
    p.rot('shin_L', m=R(x=-26))
    p.rot('thigh_R', m=R(x=-14, z=-6))
    p.rot('shin_R', m=R(x=-18))
    return p


def bonk(t):
    # Jax R 第三下「咚！」：高舉路燈蓄力 → 猛力垂直下砸
    u = keys(t, (0, 0), (0.30, 1.0), (0.50, -0.95), (1.0, 0))
    p = rig.pose()
    p.rot('hips', move=(0, -0.06 * max(0, -u), -0.08 * max(0, -u)))
    p.rot('chest', m=R(x=-18 * u, z=14))
    p.rot('sun', m=R(y=t * 360))
    _aim_bone(p, 'upperarm_R', AD * (-1, 1, 1), (-0.12, -0.35 + 0.55 * u, 0.25 + 0.72 * u))
    _aim_bone(p, 'forearm_R', AD * (-1, 1, 1), (-0.06, -0.55 + 0.65 * u, 0.15 + 0.75 * u))
    p.rot('lamp', m=R(x=-38 * max(0, u) + 46 * max(0, -u)))
    arm_rot(p, '_L', x=20, y=18, ex=48)
    return p


def spin(t):
    # Jax E 反擊風暴：右臂筆直高舉過頭，黃銅路燈水平橫置於頭頂正上方高速直升機旋轉！
    p = rig.pose()
    p.rot('hips', move=(0, -0.02, -0.045))
    p.rot('chest', m=R(x=8, z=math.sin(t * 2 * math.pi) * 10))
    p.rot('head', m=R(x=-6))
    p.rot('sun', m=R(y=t * 720))
    _aim_bone(p, 'upperarm_R', AD * (-1, 1, 1), (-0.12, -0.06, 0.99))
    _aim_bone(p, 'forearm_R', AD * (-1, 1, 1), (0.16, -0.10, 0.98))
    p.set_global_rot('lamp', (Matrix.Rotation(math.radians(t * 720), 4, 'Z') @ Matrix.Rotation(math.radians(88), 4, 'X')).to_3x3())
    arm_rot(p, '_L', x=24, y=22, z=-18, ex=48)
    snip_blades(p, 4)
    p.rot('thigh_L', m=R(x=16, z=8))
    p.rot('shin_L', m=R(x=-24))
    p.rot('thigh_R', m=R(x=-12, z=-8))
    p.rot('shin_R', m=R(x=-20))
    return p


def leap(t):
    # 反擊跳斬前撲
    k = keys(t, (0, 0), (0.45, 1.0), (1.0, 0.2))
    p = rig.pose()
    p.rot('hips', move=(0, -0.10 * k, 0.08 * math.sin(t * math.pi)))
    p.rot('chest', m=R(x=24 * k, z=12 * k))
    p.rot('sun', m=R(y=t * 720))
    arm_rot(p, '_R', x=120 - 80 * t, y=14, z=-12, ex=20)
    arm_rot(p, '_L', x=30, y=22, ex=40)
    return p


def sun_anim(t):
    # E 鍵大招：太陽升起・雙武張開高速旋風斬
    p = rig.pose()
    p.rot('hips', m=R(z=t * 1080), move=(0, 0, -0.04))
    p.rot('chest', m=R(x=12))
    p.rot('sun', m=R(y=t * 1080))
    arm_rot(p, '_R', x=78, y=68, z=-68, ex=8)
    arm_rot(p, '_L', x=78, y=68, z=-68, ex=8)
    p.rot('thigh_L', m=R(x=14, z=14))
    p.rot('thigh_R', m=R(x=-14, z=-14))
    return p


# ── 第一人稱視角（右邊黃銅路燈、左邊青藍大剪刀）
def fp_base(p):
    p.rot('hips', m=R(x=0))
    p.rot('chest', m=R(x=0))
    arm_rot(p, '_R', x=52, y=12, z=-14, ex=42, hy=-16, hx=-14)
    arm_rot(p, '_L', x=50, y=10, z=-12, ex=40, hy=18, hx=-12)


def fp_idle(t):
    p = rig.pose()
    fp_base(p)
    b = math.sin(t * 2 * math.pi) * 2
    p.rot('upperarm_R', m=R(x=52 + b, y=12, z=-14))
    p.rot('upperarm_L', m=R(x=50 - b, y=10, z=-12))
    return p


def fp_run(t):
    p = rig.pose()
    fp_base(p)
    sw = math.sin(t * 2 * math.pi) * 7
    p.rot('upperarm_R', m=R(x=52 + sw, y=12, z=-14))
    p.rot('upperarm_L', m=R(x=50 - sw, y=10, z=-12))
    return p


def fp_lamp(t):
    k = keys(t, (0, 0), (0.22, -1), (0.55, 1), (1, 0))
    p = rig.pose()
    fp_base(p)
    arm_rot(p, '_R', x=56 + 26 * max(0, k), y=18 - 44 * k, z=-12 + 34 * k, ex=28, hy=-18)
    return p


def fp_snip(t):
    # 第一人稱 Gwen Q：青藍大剪刀正對準星前方，雙刃張開咬合 3 次！
    deg = keys(t, (0, 2), (0.10, 18), (0.20, -13), (0.32, 22), (0.44, -13), (0.62, 30), (0.76, -14), (0.86, -12), (1.0, 0))
    push = keys(t, (0, 0), (0.10, -0.35), (0.20, 0.55), (0.32, -0.30), (0.44, 0.65), (0.62, -0.55), (0.76, 1.05), (0.90, 0.25), (1.0, 0))
    p = rig.pose()
    fp_base(p)
    _aim_bone(p, 'upperarm_L', AD, (-0.16, -0.96, -0.02 + 0.10 * push))
    _aim_bone(p, 'forearm_L', AD, (-0.12, -0.98, 0.12 + 0.06 * push))
    q_aim = Vector(SC_FWD).rotation_difference(Vector((-0.06, -1.0, 0.06))).to_matrix()
    p.set_global_rot('hand_L', q_aim)
    snip_blades(p, deg)
    arm_rot(p, '_R', x=44 - 8 * max(0, push), y=14, z=-14, ex=46)
    return p


def fp_bonk(t):
    u = keys(t, (0, 0), (0.30, 1), (0.50, -1), (1, 0))
    p = rig.pose()
    fp_base(p)
    _aim_bone(p, 'upperarm_R', AD * (-1, 1, 1), (-0.14, -0.55 + 0.4 * u, 0.35 + 0.55 * u))
    _aim_bone(p, 'forearm_R', AD * (-1, 1, 1), (-0.08, -0.65 + 0.5 * u, 0.25 + 0.6 * u))
    p.rot('lamp', m=R(x=-34 * max(0, u) + 42 * max(0, -u)))
    return p


def fp_spin(t):
    p = rig.pose()
    fp_base(p)
    # 第一人稱 Jax E：黃銅路燈舉高於鏡頭正上緣，水平直升機旋轉橫掃畫面頂端
    _aim_bone(p, 'upperarm_R', AD * (-1, 1, 1), (-0.16, -0.42, 0.89))
    _aim_bone(p, 'forearm_R', AD * (-1, 1, 1), (0.14, -0.48, 0.86))
    p.set_global_rot('lamp', (Matrix.Rotation(math.radians(t * 720), 4, 'Z') @ Matrix.Rotation(math.radians(84), 4, 'X')).to_3x3())
    arm_rot(p, '_L', x=42, y=16, z=-16, ex=46)
    return p


def fp_leap(t):
    k = keys(t, (0, 0), (0.5, 1), (1, 0))
    p = rig.pose()
    fp_base(p)
    arm_rot(p, '_R', x=98 - 58 * t, y=10, z=-10, ex=20)
    arm_rot(p, '_L', x=56 + 10 * k, y=18, z=-16, ex=36)
    return p


def fp_sun(t):
    p = rig.pose()
    fp_base(p)
    sw = math.sin(t * 6 * math.pi)
    arm_rot(p, '_R', x=68, y=28 - 42 * sw, z=-22 + 32 * sw, ex=20)
    arm_rot(p, '_L', x=68, y=28 + 42 * sw, z=-22 - 32 * sw, ex=20)
    return p


CLIPS = [
    ('idle', 2.4, idle, 4, True),
    ('select', 2.4, select, 4, True),
    ('win', 2.4, win, 4, True),
    ('run', 0.6, run, 1, True),
    ('jump', 0.6, jump, 3, True),
    ('hit', 0.4, hit, 1, False),
    ('lose', 1.2, lose, 1, False),
    ('lamp', 0.42, lamp, 1, False),
    ('snip', 0.48, snip, 1, False),
    ('bonk', 0.50, bonk, 1, False),
    ('spin', 0.48, spin, 1, True),
    ('leap', 0.28, leap, 1, False),
    ('sun', 0.72, sun_anim, 1, False),
    ('fp_idle', 2.4, fp_idle, 4, True),
    ('fp_run', 0.6, fp_run, 1, True),
    ('fp_lamp', 0.42, fp_lamp, 1, False),
    ('fp_snip', 0.48, fp_snip, 1, False),
    ('fp_bonk', 0.50, fp_bonk, 1, False),
    ('fp_spin', 0.48, fp_spin, 1, True),
    ('fp_leap', 0.28, fp_leap, 1, False),
    ('fp_sun', 0.72, fp_sun, 1, False),
]


def world_verts(obs):
    dg = bpy.context.evaluated_depsgraph_get()
    return np.concatenate([rk.co_array(o.evaluated_get(dg)) for o in obs])


n_l = round(1.2 * rk.FPS)
for _ in range(2):
    for fr in range(n_l + 1):
        t = fr / n_l
        rig.apply(lose(t))
        bpy.context.view_layer.update()
        lo = world_verts([OBS['B_Body'], OBS['B_Head'], OBS['B_Arms']])[:, 2].min()
        key = round(t * 1000)
        LIFT[key] = LIFT.get(key, 0.0) - lo

for n, s_, fn, st, lp in CLIPS:
    rig.clip(n, s_, fn, st, lp)
    print('CLIP', n)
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
    cam_o, extra = rk.studio(res=(480, 640))
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'PNG'

    def shot(fname, pos, tgt, act='idle', fr=0, lens=42):
        rig.show(act, fr)
        cam_o.location = Vector(pos)
        d = Vector(tgt) - cam_o.location
        cam_o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        cam_o.data.lens = lens
        sc.render.filepath = os.path.join(out_dir, fname)
        bpy.ops.render.render(write_still=True)

    shot('front.png', (0.0, -3.4, 1.15), (0.0, 0.0, 1.05), 'select', 0)
    shot('back.png', (0.0, 3.2, 1.25), (0.0, 0.0, 1.15), 'select', 0)
    shot('side.png', (-3.1, -0.4, 1.15), (0.0, 0.0, 1.05), 'select', 0)
    shot('sun.png', (1.9, -2.5, 1.35), (0.0, 0.0, 1.05), 'sun', 8)
    shot('spin_tp.png', (1.6, -2.9, 1.65), (0.0, 0.0, 1.25), 'spin', 3)
    shot('snip_open.png', (1.8, -2.7, 1.25), (0.0, -0.35, 1.08), 'snip', 9)
    shot('snip_shut.png', (1.8, -2.7, 1.25), (0.0, -0.35, 1.08), 'snip', 11)
    print('PREVIEWS DONE ->', out_dir)
