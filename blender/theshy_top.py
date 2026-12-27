"""TheShy／馬頭（內建角色，識別字 theshy_top）：分件放樣 + 內嵌貼圖 + 解析式權重 -> 骨架 -> IK 動畫 -> GLB
黑白隊服外套（胸前與背後 TheShy／馬頭）、細框眼鏡、深棕黑短髮；青白靈魂長矛與赤紅惡魔大劍綁在右手骨，
惡魔巨翼綁在胸口骨；哪一把武器、翅膀要不要出現由遊戲決定。
用法:
  blender -b -P blender/theshy_top.py -- export
  blender -b -P blender/theshy_top.py -- preview <目錄> [片段,片段…]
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

import animekit as ak
import rigkit as rk
from rigkit import R, Rig, frame_from, keys, lerp, smoothstep, srgb

ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'assets', 'theshy_top.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 配色（sRGB 0-255）
SKIN = (240, 200, 172)
SKIN_D = (206, 156, 128)
HAIR_D = (22, 16, 16)
HAIR_L = (74, 54, 48)
FADE = HAIR_D
METAL = (70, 66, 68)
WHITE = (238, 238, 236)
GREY = (186, 188, 192)
BLACK = (34, 34, 40)
PANTS = (42, 42, 48)
TEE = (58, 60, 68)
GOLD = (222, 184, 112)
CY, CY_L, CY_D = (104, 226, 240), (226, 252, 255), (40, 160, 190)
RED, RED_L, DARK = (176, 22, 34), (236, 112, 104), (36, 14, 20)
PURE = (255, 255, 255)

# ------------------------------------------------------------ 關節位置（左側 +X，公尺；面向 -Y，Z 向上）
DZ, K = 0.030, 1.0
ARM_A = math.radians(42)
AD = np.array([math.sin(ARM_A), 0.0, -math.cos(ARM_A)])
AN = np.array([-math.cos(ARM_A), 0.0, -math.sin(ARM_A)])
AT = np.array([0.0, -1.0, 0.0])
S = np.array([0.166, 0.012, 1.358])
L1, L2 = 0.274, 0.254
E = S + AD * L1
W = E + AD * L2
HIP = np.array([0.088, 0.008, 0.875])
KNEE = np.array([0.104, -0.004, 0.478])
ANK = np.array([0.116, 0.022, 0.105])
SPLAY = math.radians(10)
KN_A, KN_B, J_A, J_B = 0.092, 0.088, 0.140, 0.130
TH1, TH2 = np.array([0.027, 0.032, 0.008]), np.array([0.054, 0.057, 0.015])
FRONT = (0, 1, 0)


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


def tube(pts, radii, n=6, up=(0, 0, 1), flat=1.0, p=2.0, ph=0.0, cap=True):
    """沿路徑掃掠；flat 為 up 方向的比例"""
    pts = [np.asarray(q, float) for q in pts]
    rings = []
    for i, q in enumerate(pts):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        s = np.cross(d, up)
        s /= np.linalg.norm(s)
        u = np.cross(s, d)
        r = radii[i] if hasattr(radii, '__len__') else radii
        rings.append(sring(q, s, u, r, r * flat, n, p, ph))
    return loft(rings, cap, cap)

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


# 貼圖配置：外套正面、背面、袖子
CF = Chart((4, 240, 196, 260), (-0.21, 0.21, 0.87, 1.44))
CB = Chart((208, 240, 196, 260), (-0.21, 0.21, 0.87, 1.44))
CA = Chart((4, 8, 168, 224), (0.0, 1.0, -0.50, 0.08))
CF.rect(-0.21, 0.21, 0.87, 1.44, WHITE)
for sg in (-1, 1):
    CF.fill([(sg * 0.21, 1.45), (0, 1.45), (0, 1.40), (sg * 0.075, 1.385), (sg * 0.150, 1.335), (sg * 0.21, 1.30)], BLACK)      # 黑肩
    CF.fill([(sg * 0.21, 1.262), (sg * 0.045, 1.150), (sg * 0.045, 1.086), (sg * 0.21, 1.196)], BLACK)      # 胸前 V 形黑條
    CF.fill([(sg * 0.21, 1.272), (sg * 0.045, 1.160), (sg * 0.045, 1.155), (sg * 0.21, 1.267)], GOLD)
    CF.fill([(sg * 0.21, 1.10), (sg * 0.176, 1.06), (sg * 0.168, 0.93), (sg * 0.21, 0.93)], BLACK)
    CF.fill([(sg * 0.120, 1.050), (sg * 0.107, 1.054), (sg * 0.128, 0.950), (sg * 0.141, 0.950)], BLACK)      # 斜口袋
    CF.fill([(sg * 0.116, 1.045), (sg * 0.112, 1.045), (sg * 0.133, 0.956), (sg * 0.137, 0.956)], GREY)
CF.rect(-0.21, 0.21, 0.87, 0.925, BLACK)
CF.fill([(-0.066, 1.45), (0.066, 1.45), (0.050, 1.20), (0.036, 0.87), (-0.036, 0.87), (-0.050, 1.20)], TEE)
CF.text('TheShy', 0.108, 0.038, 0.116, 1.285, BLACK, 'arialbd.ttf', 1.02)      # 胸前左右各一
CF.text('馬頭', 0.084, 0.041, -0.116, 1.285, BLACK, 'msjhbd.ttc', 1.10)
CB.rect(-0.21, 0.21, 0.87, 1.44, BLACK)
for sg in (-1, 1):
    CB.fill([(sg * 0.21, 1.42), (sg * 0.105, 1.425), (sg * 0.150, 1.330), (sg * 0.21, 1.300)], WHITE)
    CB.fill([(sg * 0.21, 1.215), (sg * 0.128, 1.090), (sg * 0.120, 0.925), (sg * 0.21, 0.925)], WHITE)
    CB.fill([(sg * 0.21, 1.222), (sg * 0.125, 1.092), (sg * 0.117, 0.925), (sg * 0.121, 0.925), (sg * 0.129, 1.090), (sg * 0.21, 1.214)], GOLD)
CB.rect(-0.21, 0.21, 0.87, 0.925, BLACK)
CB.text('TheShy', 0.196, 0.066, 0.0, 1.285, GOLD, 'arialbd.ttf', 1.02)
CB.text('馬頭', 0.074, 0.036, 0.0, 1.218, GOLD, 'msjhbd.ttc', 1.10)
# 袖子：橫軸 0..1 繞一圈，0.5 為正外側
CA.rect(0, 1, -0.50, 0.08, BLACK)
CA.fill([(0.44, 0.06), (0.60, 0.06), (0.56, -0.12), (0.60, -0.43), (0.50, -0.43), (0.46, -0.12)], WHITE)
CA.fill([(0.425, 0.06), (0.44, 0.06), (0.46, -0.12), (0.50, -0.43), (0.485, -0.43), (0.445, -0.12)], GOLD)
CA.rect(0.30, 0.72, -0.150, -0.118, WHITE)
CA.rect(0.30, 0.72, -0.168, -0.160, GREY)

JIMG = bpy.data.images.new('TheshyAtlas', TEXN, TEXN, alpha=False)
_px = CANVAS.reshape(TEXN, SS, TEXN, SS, 3).mean((1, 3))
JIMG.pixels.foreach_set(np.concatenate([_px, np.ones((TEXN, TEXN, 1), np.float32)], 2).ravel().astype(np.float32))
JIMG.update()
JIMG.pack()

# ============================================================ T_Body：外套、內搭、束口長褲、運動鞋
body = Build('T_Body')
TORSO = [
    (0.868, 0.134, 0.098, 0.104, 2.4), (0.874, 0.144, 0.108, 0.112, 2.4), (0.918, 0.146, 0.110, 0.114, 2.4), (0.930, 0.156, 0.120, 0.122, 2.4),
    (0.990, 0.158, 0.122, 0.122, 2.4), (1.070, 0.154, 0.118, 0.118, 2.4), (1.150, 0.158, 0.118, 0.118, 2.45), (1.230, 0.170, 0.122, 0.120, 2.5),
    (1.300, 0.178, 0.118, 0.120, 2.5), (1.360, 0.170, 0.104, 0.114, 2.4), (1.402, 0.138, 0.086, 0.098, 2.2), (1.430, 0.096, 0.070, 0.080, 2.1),
]
NT = 32
TV, TF = tri_sym(*loft([sring((0, 0.008, z), (1, 0, 0), (0, -1, 0), hw, yf, NT, p, -math.pi / 2, yb) for z, hw, yf, yb, p in TORSO]))


def torso_uv(f):
    if len(f) > 4 or max(f) >= NT * len(TORSO):
        return [SWATCH] * len(f)
    ch = CF if TV[list(f)].mean(0)[1] < 0.008 else CB
    sg = 1 if ch is CF else -1
    return [ch.uv(sg * np.clip(TV[i, 0], -0.20, 0.20), np.clip(TV[i, 2], 0.875, 1.435)) for i in f]


body.add((TV, TF), PURE, w_torso, uv=torso_uv)
TT = bvh_of((TV, TF))
EDGE = [(0.064, 0, 1.415), (0.058, 0, 1.33), (0.050, 0, 1.20), (0.043, 0, 1.04), (0.037, 0, 0.885)]
body.add(ribbon(TT, EDGE, FRONT, 0.0085, 0.011, 0.03), BLACK, w_torso, mirror=True, fix=False, ao=0.4)      # 敞開的外套門襟
body.add(ribbon(TT, [(x + 0.0095, 0, z) for x, _, z in EDGE], FRONT, 0.0018, 0.009, 0.03, False), GOLD, w_torso, mirror=True, fix=False, ao=0.4)
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 0.98, 16) for y, z, r in
               ((0.010, 1.395, 0.070), (0.008, 1.430, 0.058), (0.006, 1.470, 0.053), (0.004, 1.515, 0.052), (0.002, 1.550, 0.052))]), SKIN, w_neck)
body.add(loft([sring((0, 0.006, z), (1, 0, 0), (0, -1, 0), r, r * q, 18) for z, r, q in ((1.385, 0.092, 0.86), (1.425, 0.070, 0.98), (1.436, 0.062, 1.0), (1.434, 0.054, 1.0))]), TEE, w_neck)


def collar():
    """立領：前面敞開，往前方漸低"""
    rs = []
    for a in np.linspace(math.radians(34), math.radians(326), 21):
        k = (1 + math.cos(a)) / 2                                          # 1 在正面
        o = np.array([math.sin(a), -math.cos(a) * 1.04, 0])
        lo, hi = 1.408 - 0.012 * k, 1.496 - 0.018 * k
        c = np.array([0, 0.010, 0])
        rs.append(np.array([c + o * 0.094 + (0, 0, lo), c + o * (0.083 + 0.010 * k) + (0, 0, hi - 0.004), c + o * (0.079 + 0.010 * k) + (0, 0, hi), c + o * (0.073 + 0.010 * k) + (0, 0, hi - 0.006), c + o * 0.078 + (0, 0, lo)]))
    return loft(rs)


body.add(collar(), BLACK, w_neck)
PELV = [(0.780, 0.146, 0.106, 0.116, 2.5), (0.830, 0.148, 0.108, 0.118, 2.5), (0.880, 0.138, 0.100, 0.108, 2.45)]
body.add(loft([sring((0, 0.008, z), (1, 0, 0), (0, -1, 0), hw, yf, 20, p, 0, yb) for z, hw, yf, yb, p in PELV]), PANTS, w_pelvis)
legx = lambda z: KNEE[0] + (ANK[0] - KNEE[0]) * (0.478 - z) / 0.373 if z < 0.478 else HIP[0] + (KNEE[0] - HIP[0]) * (0.875 - z) / 0.397
LEG = [(0.850, 0.076, 0.094), (0.760, 0.079, 0.092), (0.660, 0.076, 0.086), (0.560, 0.070, 0.079), (0.480, 0.066, 0.074), (0.400, 0.065, 0.073), (0.310, 0.062, 0.070), (0.230, 0.057, 0.063), (0.172, 0.056, 0.061), (0.158, 0.044, 0.048), (0.128, 0.042, 0.046), (0.120, 0.034, 0.038)]
LGV = loft([sring((legx(z), 0.005 + 0.012 * (z < 0.42), z), (1, 0, 0), (0, -1, 0), rx, ry, 16, 2.25) for z, rx, ry in LEG])
body.add(LGV, lambda i, c: BLACK if i >= 16 * 8 else PANTS, w_leg, mirror=True)
LT = bvh_of(LGV)
for off, wd in ((-0.012, 0.0028), (0.014, 0.0018)):
    body.add(ribbon(LT, [(0.3, off, 0.80), (0.3, off, 0.56), (0.3, off * 2.4, 0.49), (0.3, off * 2.4 + 0.006, 0.34), (0.3, off + 0.010, 0.18)], (-1, 0, 0), wd, 0.0022, 0.03, False), GREY, w_leg, mirror=True, fix=False, ao=0.4)
body.add(loft([sring((ANK[0], ANK[1] - 0.004, z), (1, 0, 0), (0, -1, 0), 0.033, 0.037, 12) for z in (0.150, 0.080)]), WHITE, w_leg, mirror=True)
ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())
foot = lambda V: (np.asarray(V) @ ZS.T) + (ANK[0], ANK[1], 0)


def shoe(VF, col, **k):
    body.add((foot(VF[0]), VF[1]), col, 'foot_L', mirror=True, **k)


SHOE_S = [(0.092, 0.028, 0.030, 0.094), (0.070, 0.043, 0.024, 0.118), (0.020, 0.046, 0.024, 0.110), (-0.030, 0.048, 0.024, 0.104),
          (-0.080, 0.051, 0.024, 0.088), (-0.130, 0.052, 0.024, 0.074), (-0.178, 0.047, 0.024, 0.064), (-0.210, 0.030, 0.028, 0.050)]
SHV = loft([sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, 14, 2.4) for y, hw, z0, z1 in SHOE_S])
shoe(SHV, lambda i, c: GREY if i < 14 or i > 14 * 6 else WHITE)
SHT = bvh_of(SHV)
for sx in (1, -1):
    for y0, y1 in ((0.035, -0.010), (-0.005, -0.050), (0.000, 0.040)):
        shoe(ribbon(SHT, [(sx * 0.3, y0, 0.036), (sx * 0.3, (y0 + y1) / 2, 0.064), (sx * 0.3, y1, 0.092)], (-sx, 0, 0), 0.0045, 0.0022, 0.02, False), BLACK, fix=False, ao=0.3)
shoe(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), hw, hd, 12, 2.2) for y, z, hw, hd in ((0.030, 0.092, 0.042, 0.052), (0.030, 0.124, 0.042, 0.047), (0.030, 0.122, 0.034, 0.039))]), BLACK)
for y, z in ((-0.036, 0.104), (-0.060, 0.096), (-0.084, 0.088), (-0.108, 0.080)):
    shoe(box((0, y, z), (0.054, 0.010, 0.006), 0.003, R(x=18)), GREY, smooth=False)
SOLE = [(0.100, 0.028), (0.078, 0.047), (0.000, 0.048), (-0.070, 0.054), (-0.140, 0.057), (-0.195, 0.046), (-0.224, 0.022)]
for z0, z1, g, col in ((0.0, 0.012, 0.0, BLACK), (0.012, 0.038, 0.003, WHITE)):
    o_ = [(hw + g, y + g * (1 if y > 0 else -1)) for y, hw in SOLE]
    loop = [(x, y) for x, y in o_] + [(-x, y) for x, y in o_[::-1]]
    shoe(loft([np.array([(x, y, z) for x, y in loop]) for z in (z0, z1)]), col, smooth=False)


# ============================================================ T_Head
class HeadBuild(Build):
    def _push(self, V, *a):
        super()._push(head_xf(V), *a)


head = HeadBuild('T_Head')
CHIN = 1.492                                                  # 頭部以局部高度建模，再縮放搬到定位
H_SC = np.array([0.945, 0.970, 0.965])


def head_xf(V):
    V = np.array(V, float)
    V[..., 2] = np.where(V[..., 2] < 1.60, 1.60 - (1.60 - V[..., 2]) * 0.95, V[..., 2])      # 下半臉略短
    return (V - (0, 0, CHIN)) * H_SC + (0, 0, 1.500)


N_H = 26
#        z      半寬    前      後     指數
HEAD = [(1.490, 0.022, 0.088, -0.050, 2.0), (1.495, 0.038, 0.1015, -0.032, 2.1), (1.508, 0.0530, 0.1070, -0.010, 2.2), (1.522, 0.0640, 0.1075, 0.016, 2.25),
        (1.538, 0.0725, 0.1065, 0.044, 2.3), (1.555, 0.0790, 0.1070, 0.066, 2.3), (1.580, 0.0850, 0.1055, 0.088, 2.3), (1.608, 0.0885, 0.1035, 0.100, 2.3),
        (1.636, 0.0905, 0.1005, 0.106, 2.35), (1.660, 0.0920, 0.1035, 0.109, 2.35), (1.684, 0.0890, 0.0985, 0.107, 2.3), (1.704, 0.081, 0.088, 0.099, 2.3),
        (1.722, 0.063, 0.068, 0.078, 2.2), (1.733, 0.036, 0.040, 0.046, 2.0)]


def hring(z, hw, yf, yb, p, n=N_H):
    """a=0 為左側，90 度為正面"""
    a = 2 * np.pi * np.arange(n) / n
    ca, sa = np.cos(a), np.sin(a)
    x = np.sign(ca) * np.abs(ca) ** (2 / p) * hw
    yc = max(0.0, -yb)                              # 下巴處後緣仍在前方
    f = np.abs(sa) ** (2 / p)
    y = np.where(sa >= 0, -yc - f * (yf - yc), -yc + f * (yb + yc))
    return np.stack([x, y, np.full(n, z)], 1)


HV, HF = loft([hring(*r) for r in HEAD])


def face_tone(V):
    """鬢角與下顎稍暗、雙頰微紅"""
    out = []
    for x, y, z in V:
        c = np.array(SKIN, float)
        ch = math.exp(-(((abs(x) - 0.050) / 0.020) ** 2 + ((z - 1.585) / 0.018) ** 2)) * (y < 0)
        c = c * (1 - 0.28 * ch) + np.array((232, 140, 118)) * 0.28 * ch
        k = 1 - smoothstep(1.495, 1.535, z)
        out.append(c * (1 - 0.12 * k))
    return np.array(out)


head.add((HV, HF), None, 'head', vcol=face_tone(HV), ao=0.75)
FT = bvh_of((HV, HF))
# 鼻子
nV, nF, nC = ak.nose(FT, cast, face_to, SKIN)
head.add((nV, nF), None, 'head', fix=False, vcol=nC, ao=0.35)


def fdecal(pts, off, col, mirror=False, b=head):
    b.add(decal(FT, pts, [tuple(range(len(pts)))], FRONT, off, 0.02, 0.02), col, 'head', mirror=mirror, fix=False, ao=0.3)


def circ(cx, cz, rx, rz, n, top=9.0):
    return [(cx + rx * math.cos(a), cz + min(top, rz * math.sin(a))) for a in np.linspace(0, 2 * math.pi, n + 1)[:-1]]


EX, EZ = 0.0375, 1.6335
fdecal([(EX + x, EZ + z) for x, z in ((-0.0170, -0.0034), (-0.010, 0.0020), (0.000, 0.0040), (0.010, 0.0040), (0.0185, 0.0014), (0.011, -0.0034), (0.000, -0.0046), (-0.011, -0.0046))], 0.0010, (240, 236, 232), True)
fdecal(circ(EX + 0.0004, EZ - 0.0002, 0.0062, 0.0062, 14, 0.0036), 0.0016, (40, 26, 22), True)
fdecal(circ(EX + 0.0004, EZ - 0.0004, 0.0030, 0.0030, 10), 0.0020, (12, 9, 10), True)
for sx in (1, -1):
    fdecal(circ(sx * EX - 0.0016, EZ + 0.0014, 0.0014, 0.0014, 6), 0.0026, (255, 255, 255))
head.add(ribbon(FT, [(EX - 0.0190, 0, EZ - 0.0042), (EX - 0.011, 0, EZ + 0.0024), (EX + 0.000, 0, EZ + 0.0047), (EX + 0.011, 0, EZ + 0.0046), (EX + 0.0210, 0, EZ + 0.0012)], FRONT, lambda t: 0.0016 + 0.0018 * math.sin(math.pi * min(1, t * 0.9)), 0.0022, 0.010, False),
         (30, 23, 23), 'head', mirror=True, fix=False, ao=0.3)
head.add(ribbon(FT, [(EX - 0.013, 0, EZ + 0.0080), (EX + 0.000, 0, EZ + 0.0102), (EX + 0.014, 0, EZ + 0.0086)], FRONT, 0.0011, 0.0018, 0.010, False), (206, 160, 138), 'head', mirror=True, fix=False, ao=0.3)     # 眼窩摺線
head.add(ribbon(FT, [(EX - 0.0180, 0, 1.6585), (EX - 0.004, 0, 1.6625), (EX + 0.010, 0, 1.6630), (EX + 0.026, 0, 1.6575)], FRONT, lambda t: 0.0074 - 0.0044 * t ** 2, 0.0022, 0.012, False), (32, 26, 27), 'head', mirror=True, fix=False, ao=0.3)
# 嘴唇：上唇有唇峰、下唇較厚
UL = [(-0.0220, 1.5492), (-0.0120, 1.5506), (-0.0045, 1.5532), (0.0, 1.5520), (0.0045, 1.5532), (0.0120, 1.5506), (0.0220, 1.5492), (0.010, 1.5458), (0.0, 1.5464), (-0.010, 1.5458)]
LL = [(-0.0220, 1.5492), (-0.010, 1.5458), (0.0, 1.5464), (0.010, 1.5458), (0.0220, 1.5492), (0.0140, 1.5402), (0.0060, 1.5374), (-0.0060, 1.5374), (-0.0140, 1.5402)]
fdecal(UL, 0.0016, (206, 124, 114))
fdecal(LL, 0.0024, (224, 146, 134))
head.add(ribbon(FT, [(-0.0250, 0, 1.5502), (-0.010, 0, 1.5458), (0, 0, 1.5464), (0.010, 0, 1.5458), (0.0250, 0, 1.5502)], FRONT, 0.0015, 0.0030, 0.010, False), (134, 70, 66), 'head', fix=False, ao=0.3)

# 細圓金屬框眼鏡
GX, GZ, GY = 0.0388, 1.6310, -0.1235


def rim(n=28, r=0.0282, t=0.00115):
    rs = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c = np.array([GX + r * math.cos(a), GY + 3.2 * max(0, GX + r * math.cos(a) - 0.02) ** 2, GZ + r * 0.96 * math.sin(a)])
        o = np.array([math.cos(a), 0, math.sin(a)])
        rs += [c + o * t, c + (0, -t, 0), c - o * t, c + (0, t, 0)]
    F = [(i * 4 + j, i * 4 + (j + 1) % 4, ((i + 1) % n) * 4 + (j + 1) % 4, ((i + 1) % n) * 4 + j) for i in range(n) for j in range(4)]
    return np.array(rs), F


head.add(rim(), METAL, 'head', mirror=True, ao=0.1)
head.add(tube([(-0.0112, GY, 1.6370), (-0.004, GY - 0.003, 1.6405), (0.004, GY - 0.003, 1.6405), (0.0112, GY, 1.6370)], 0.0013, 4), METAL, 'head', ao=0.1)
head.add(tube([(0.0664, GY + 0.0070, 1.6370), (0.0820, -0.098, 1.6390), (0.0965, -0.055, 1.6400), (0.0995, 0.004, 1.6390), (0.0975, 0.022, 1.6300)], 0.0015, 4, flat=1.6), METAL, 'head', mirror=True, ao=0.1)

# 耳朵
EC = np.array([0.0885, 0.014, 1.614])
e_out = np.array([0.94, 0.30, 0.0])
e_out /= np.linalg.norm(e_out)
e_y = np.array([-0.30, 0.94, 0.0])
e_y /= np.linalg.norm(e_y)
e_z = np.array([0.0, 0.14, 0.99])


def ear_ring(o, ry, rz, dz=0.0):
    a = 2 * np.pi * np.arange(12) / 12
    k = 1 - 0.25 * np.clip(-np.sin(a), 0, 1)
    return EC + e_out * o + (np.cos(a) * ry * k)[:, None] * e_y + ((np.sin(a) * rz) + dz)[:, None] * e_z


head.add(loft([ear_ring(-0.010, 0.011, 0.020), ear_ring(0.007, 0.0155, 0.027), ear_ring(0.0120, 0.0145, 0.0255), ear_ring(0.0110, 0.0100, 0.0190), ear_ring(0.0055, 0.006, 0.012)]),
         lambda i, c: SKIN if i // 12 < 2 else (SKIN_D if i // 12 == 2 else (184, 120, 98)), 'head', mirror=True, ao=0.6)

# ------------------------------------------------------------ 頭髮：黑褐色順毛瀏海
N_R = 32
HL = np.array([(0, 1.682), (22, 1.680), (38, 1.676), (50, 1.668), (62, 1.650), (74, 1.622), (84, 1.612), (91, 1.622), (104, 1.628), (117, 1.608), (130, 1.578), (150, 1.560), (180, 1.553)])
HAIR_P = np.array([(1.545, 0.072, 0.100, 0.078), (1.575, 0.089, 0.106, 0.106), (1.61, 0.0995, 0.111, 0.122), (1.65, 0.1050, 0.114, 0.131), (1.682, 0.1075, 0.117, 0.135),
                   (1.704, 0.1065, 0.118, 0.133), (1.724, 0.1000, 0.112, 0.125), (1.742, 0.0870, 0.099, 0.108), (1.757, 0.0680, 0.078, 0.085), (1.768, 0.0420, 0.048, 0.053)])


def hair_pt(z, a, grow=0.0):
    t = np.clip((z - 1.676) / 0.106, 0, 0.995)                       # 頭頂用圓弧收起來
    k_ = (1 - t ** 2.15) ** (1 / 2.15)
    hw, yf, yb = [np.interp(min(z, 1.676), HAIR_P[:, 0], HAIR_P[:, k]) * k_ + grow for k in (1, 2, 3)]
    p = 2.45 - 0.35 * t
    c, s = math.sin(a), math.cos(a)                                  # a=0 正面
    return np.array([np.sign(c) * abs(c) ** (2 / p) * hw, -(abs(s) ** (2 / p)) * yf if s > 0 else abs(s) ** (2 / p) * yb, z])


def mixc(k):
    return np.array(HAIR_D) * (1 - k) + np.array(HAIR_L) * k


cols_a = [2 * math.pi * j / N_R for j in range(N_R)]
adeg = lambda a: abs((math.degrees(a) + 180) % 360 - 180)
hl = [np.interp(adeg(a), HL[:, 0], HL[:, 1]) for a in cols_a]
rows_h, vc_h = [], []
for i, u in enumerate((-1, 0, 0.28, 0.58, 1.0)):
    r = []
    for j, a in enumerate(cols_a):
        z = lerp(hl[j], 1.708, max(0, u))
        r.append(hair_pt(z, a, -0.012 if u < 0 else (0.0 if u == 0 else 0.0006 * (-1) ** j)))
        k = 0.85 * (1 - smoothstep(0.0, 0.070, z - hl[j])) * smoothstep(46, 62, adeg(a))           # 推短的漸層
        vc_h.append(mixc(0.15 + (0.12 if j % 2 else 0)) * (1 - k) + np.array(FADE) * k)
    rows_h.append(np.array(r))
for z, k in ((1.724, 0.3), (1.738, 0.32), (1.751, 0.3), (1.763, 0.28), (1.772, 0.25), (1.779, 0.2)):
    rows_h.append(np.array([hair_pt(z, a) for a in cols_a]))
    vc_h += [mixc(k)] * N_R
HRV, HRF = loft(rows_h, cap0=False, cap1=False)
top_i = len(HRV)
HRV = np.concatenate([HRV, [(0.0, 0.0, 1.782)]])
vc_h.append(mixc(0.25))
b0 = (len(rows_h) - 1) * N_R
HRF = HRF + [(b0 + j, b0 + (j + 1) % N_R, top_i) for j in range(N_R)]
head.add((HRV, HRF), None, 'head', vcol=vc_h, ao=0.6)
HTREE = BVHTree.FromPolygons([Vector(v) for v in np.concatenate([HV, HRV])], [tuple(f) for f in HF] + [tuple(i + len(HV) for i in f) for f in HRF])
LOCKS = []


def wrap(deg, z, off, tree=None):
    """由外往頭軸投影到頭／髮表面。0 度 = 正面，正 = 角色左側"""
    a = math.radians(deg)
    o = np.array([math.sin(a), -math.cos(a), 0.0])
    h = (tree or HTREE).ray_cast(Vector(o * 0.3 + (0, 0, z)), Vector(-o))[0]
    return np.array(h) + o * off


HC = np.array([0.0, 0.0, 1.650])


def onhair(x, y, e=0.0):
    """由外往頭心投影：以 (x, y) 與頂部高度定方向"""
    q = np.array([x, y, 1.650 + math.sqrt(max(0.0004, 0.0165 - x * x - y * y))])
    d = (HC - q) / np.linalg.norm(HC - q)
    h = HTREE.ray_cast(Vector(q - d * 0.2), Vector(d))[0]
    return np.array(h) - d * e


def lock(pts, radii, tone=0.3, flat=0.40):
    """貼著頭的扁平髮束（直接給 3D 點）"""
    rs, vc = [], []
    for i, q in enumerate(pts):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        o = q - HC
        s = np.cross(d, o)
        s /= np.linalg.norm(s)
        u = np.cross(s, d)
        rs.append(sring(q, s, u, radii[i], radii[i] * flat, 6, ph=math.pi / 6))
        vc += [mixc(tone * (0.7 + 0.4 * i / len(pts)))] * 6
    V, F = loft(rs)
    LOCKS.append((V, F))
    head.add((V, F), None, 'head', vcol=vc, ao=0.6)


# 頂旋往外的髮束：後腦、兩側、瀏海（瀏海最後蓋上，髮尾壓到眉上）
CR = np.array([0.008, 0.030])


def strand(deg, z_end, w, tone, off=0.004, lean=0.0, tip=0.0025):
    a = math.radians(deg)
    d = np.array([math.sin(a), -math.cos(a)])
    p1, p2 = CR + d * 0.030, CR + d * 0.066
    zs = np.linspace(1.716, z_end, 4)
    pts = [onhair(CR[0] + d[0] * 0.008, CR[1] + d[1] * 0.008, 0.001), onhair(*p1, 0.004), onhair(*p2, 0.005)]
    pts += [wrap(deg + lean * k / 3, z, o) for k, (z, o) in enumerate(zip(zs, (off + 0.002, off + 0.004, off + 0.004, tip)))]
    lock([np.array(q) for q in pts], (w * 0.45, w * 0.85, w, w * 1.05, w, w * 0.8, w * 0.22), tone, 0.34)


def bang(deg, z_end, w, tone, off, lean, tip=0.0010, lift=0.0):
    """瀏海：離開頭皮後順著弧線落到眉前，不貼著髮際線折進去"""
    pts, zs = [onhair(CR[0], CR[1] - 0.008, 0.001)], (1.772, 1.752, 1.728, 1.704, 1.684, 1.668, z_end)
    for i, z in enumerate(zs):
        k = max(0, i - 2) / (len(zs) - 3)
        a = math.radians(deg * (0.62 + 0.38 * min(1, i / 3)) + lean * k)
        h = hair_pt(min(z, 1.779), a)
        if z < 1.704:                                              # 髮際以下：由髮面弧到臉前
            top = hair_pt(1.700, a)
            fc = wrap(math.degrees(a), z_end, 0.0065 + off, FT)
            u = (1.704 - z) / (1.704 - z_end)
            h = np.array([*(top[:2] * (1 - u ** 1.5) + fc[:2] * u ** 1.5), z])
        d = np.array([h[0], h[1], 0.0])
        d /= max(1e-6, np.linalg.norm(d))
        pts.append(h + d * (0.0012 + off + lift * math.sin(math.pi * min(1, i / 5))))
    lock([np.array(q) for q in pts], (w * 0.30, w * 0.55, w * 0.8, w, w * 1.02, w * 0.95, w * 0.72, tip), tone, 0.26)


rs_ = np.random.RandomState(23)
for i, dg in enumerate(range(96, 265, 14)):                       # 後腦：長短交錯的髮束
    strand(dg, 1.562 + 0.012 * (i % 2) + (0.030 if abs(dg - 180) > 60 else 0), 0.0165, (0.30, 0.80, 0.18, 0.55)[i % 4], 0.004, 4 * (-1) ** i, 0.0015)
for sg in (1, -1):                                                 # 兩側：蓋到耳朵上緣
    for dg, z, w, tn in ((86, 1.612, 0.0170, 0.30), (75, 1.600, 0.0165, 0.55), (65, 1.612, 0.0155, 0.25), (56, 1.622, 0.0150, 0.60)):
        strand(sg * dg, z, w, tn, 0.003, sg * 3, 0.0015)
# 瀏海：兩層細碎髮尾，底層寬、上層細，從頂旋順下來蓋過眉毛
for i, (dg, z, ln) in enumerate(((-48, 1.636, -4), (48, 1.634, 4), (-38, 1.646, -3), (38, 1.644, 4), (-28, 1.651, -4), (28, 1.648, 5), (-18, 1.655, 3), (18, 1.652, 5), (-9, 1.650, 4), (1, 1.656, 4), (10, 1.654, 4))):
    bang(dg, z - 0.002, 0.0125, (0.42, 0.22, 0.55, 0.30)[i % 4], 0.0, ln)
for i, dg in enumerate((-43, -33, -23, -13, -4, 6, 14, 23, 33, 43)):
    bang(dg, 1.641 + 0.011 * rs_.rand() - 0.008 * (abs(dg) > 30), 0.0072, (0.95, 0.50, 0.75)[i % 3], 0.0028, (5, -3, 6, 3)[i % 4], 0.0007, 0.0015)
# 頭頂翹起來的幾根細髮
for x, y, dx, dy in ((0.018, -0.010, 0.030, -0.022), (-0.020, 0.004, -0.032, -0.010), (0.004, 0.044, 0.012, 0.034)):
    p0 = onhair(x, y, 0.001)
    lock([p0, p0 + (dx * 0.5, dy * 0.5, 0.0075), p0 + (dx, dy, 0.0050)], (0.0045, 0.0034, 0.0007), 0.75, 0.45)


# ============================================================ T_Arms：外套袖子、手
arms_b = Build('T_Arms')


def arm_ring(s, r, n=16, flat=1.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n)


SLV = [(-0.070, 0.030), (-0.050, 0.050), (-0.018, 0.064), (0.030, 0.067), (0.090, 0.064), (0.150, 0.061), (0.215, 0.057), (0.262, 0.054), (0.300, 0.054), (0.360, 0.052), (0.420, 0.049), (0.452, 0.048), (0.462, 0.038), (0.500, 0.036), (0.504, 0.029)]
SV, SF = tri_sym(*loft([arm_ring(s, r) for s, r in SLV]))


def sleeve_uv(f):
    if len(f) > 4 or max(f) >= 16 * len(SLV):
        return [SWATCH] * len(f)
    js = [(i % 16 - 4) % 16 for i in f]
    if max(js) - min(js) > 8:
        js = [j or 16 for j in js]
    return [CA.uv(j / 16, np.clip(-SLV[i // 16][0], -0.498, 0.075)) for i, j in zip(f, js)]


arms_b.add((SV, SF), PURE, w_arm, mirror=True, uv=sleeve_uv)
arms_b.add(loft([arm_ring(s, r, 12) for s, r in ((0.470, 0.027), (0.505, 0.0255), (0.535, 0.0245))]), SKIN, w_arm, mirror=True)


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

# ============================================================ 武器：握點在右手掌心，沿拇指側（靜止時朝前）
GU, GW = 0.080, 0.030
GP = hand_pt(GU, 0, GW)


def wp(t, a, b):
    """武器局部座標（t 沿長軸、a 刃的方向、b 厚度）-> 世界（左手側，之後鏡射到右手）"""
    return GP + AT * t + AD * a + AN * b


def add_r(bld, VF, col, bone, **k):
    V = np.asarray(VF[0]) * (-1, 1, 1)
    bld.add((V, VF[1]), col, bone, **k)


# 靈魂長矛：總長約 1.75
spear = Build('T_Spear')


def blade4(rows):
    """菱形截面：(t, 寬, 厚)"""
    return loft([np.array([wp(t, w, 0), wp(t, 0, h), wp(t, -w, 0), wp(t, 0, -h)]) for t, w, h in rows])


def glow_v(VF, lo, hi):
    V = VF[0]
    c = V.mean(0)
    d = np.linalg.norm(np.cross(V - GP, AT), axis=1)
    k = np.clip((d - lo) / (hi - lo), 0, 1)
    return ak.tones(CY, CY_L, k)


for rows in ([(-0.74, 0.0115, 0.0115), (-0.40, 0.0130, 0.0130), (0.0, 0.0140, 0.0140), (0.44, 0.0125, 0.0125)],
             [(-0.96, 0.001, 0.001), (-0.87, 0.030, 0.012), (-0.82, 0.014, 0.012), (-0.79, 0.036, 0.013), (-0.72, 0.012, 0.012)],
             [(0.40, 0.012, 0.012), (0.45, 0.040, 0.016), (0.475, 0.022, 0.014), (0.50, 0.056, 0.017), (0.53, 0.028, 0.015), (0.57, 0.072, 0.019), (0.64, 0.056, 0.018), (0.78, 0.026, 0.012), (0.90, 0.001, 0.001)]):
    b4 = blade4(rows)
    add_r(spear, b4, None, 'spear', vcol=glow_v(b4, 0.010, 0.060), smooth=False, ao=0.0)
for t in (-0.30, 0.30):
    add_r(spear, loft([sring(wp(t + d, 0, 0), AD, AN, r, r, 6) for d, r in ((-0.03, 0.014), (-0.012, 0.022), (0.012, 0.022), (0.03, 0.014))]), CY_L, 'spear', smooth=False, ao=0.0)

# 惡魔大劍：鋸齒刃、尖角護手
sword = Build('T_Sword')
core = Build('T_Core')
#       t     上緣    下緣    厚
BLADE = [(0.120, 0.058, -0.058, 0.026), (0.185, 0.066, -0.070, 0.030), (0.240, 0.098, -0.078, 0.030), (0.250, 0.070, -0.092, 0.030), (0.330, 0.074, -0.066, 0.029),
         (0.400, 0.106, -0.070, 0.029), (0.412, 0.076, -0.072, 0.029), (0.470, 0.074, -0.104, 0.028), (0.484, 0.074, -0.072, 0.028), (0.580, 0.076, -0.074, 0.027),
         (0.640, 0.110, -0.076, 0.026), (0.654, 0.080, -0.078, 0.026), (0.730, 0.080, -0.112, 0.025), (0.745, 0.080, -0.082, 0.025), (0.880, 0.092, -0.092, 0.023),
         (0.960, 0.134, -0.134, 0.021), (0.975, 0.122, -0.122, 0.020), (1.100, 0.072, -0.072, 0.013), (1.230, 0.002, -0.002, 0.002)]
rs = [np.array([wp(t, u, 0), wp(t, u * 0.62, h), wp(t, d * 0.62, h), wp(t, d, 0), wp(t, d * 0.62, -h), wp(t, u * 0.62, -h)]) for t, u, d, h in BLADE]
bc = []
for i, (t, *_r) in enumerate(BLADE):
    edge = np.array(RED_L) * 0.55 + np.array(RED) * 0.45
    mid = np.array(DARK) * (1 - 0.25 * (i % 3)) + np.array(RED) * 0.25 * (i % 3)
    bc += [edge, mid, mid, edge, mid, mid]
add_r(sword, loft(rs), None, 'sword', vcol=bc, smooth=False, ao=0.1)
for sg in (1, -1):      # 發光裂紋
    path = [(0.13, 0.010, 0.016), (0.24, -0.014, 0.014), (0.34, 0.016, 0.012), (0.47, -0.012, 0.013), (0.60, 0.018, 0.011), (0.74, -0.014, 0.012), (0.90, 0.010, 0.014), (1.02, 0.0, 0.008), (1.12, 0.0, 0.001)]
    V = np.array([wp(t, a + s * w, sg * (np.interp(t, [b[0] for b in BLADE], [b[3] for b in BLADE]) + 0.0016)) for t, a, w in path for s in (-1, 1)]) * (-1, 1, 1)
    F = [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(len(path) - 1)]
    core.add(face_to(V, F, np.array(AN) * (-1, 1, 1) * sg), (255, 84, 60), 'sword', smooth=False, fix=False, ao=0.0)
add_r(core, loft([np.array([wp(t, w, 0), wp(t, 0, h), wp(t, -w, 0), wp(t, 0, -h)]) for t, w, h in ((0.055, 0.004, 0.030), (0.105, 0.030, 0.040), (0.155, 0.004, 0.030))]), (255, 84, 60), 'sword', smooth=False, ao=0.0)
hk = np.array(DARK) * 1.25
for sg in (1, -1):      # 護手：往刃的方向彎的角與往後的短刺
    for P, r0 in (([(0.09, 0.02), (0.085, 0.10), (0.12, 0.165), (0.20, 0.205), (0.29, 0.200)], 0.030), ([(0.08, 0.04), (0.045, 0.10), (0.00, 0.135), (-0.06, 0.150)], 0.022)):
        pts = [ak.spline([wp(t, sg * a, 0) for t, a in P], u) for u in np.linspace(0, 1, 8)]
        add_r(sword, tube(pts, [r0 * (1 - 0.93 * u ** 1.3) for u in np.linspace(0, 1, 8)], 6, AN, 0.7), lambda i, c: RED if i >= 30 else hk, 'sword', smooth=False, ao=0.1)
add_r(sword, loft([sring(wp(t, 0, 0), AD, AN, r, r * 0.86, 8) for t, r in ((-0.300, 0.016), (-0.292, 0.020), (0.070, 0.021), (0.095, 0.034), (0.125, 0.034))]), (46, 22, 26), 'sword', ao=0.2)
for t in np.arange(-0.27, 0.06, 0.036):
    add_r(sword, loft([sring(wp(t + d, 0, d * 0.4), AD, AN, r, r * 0.86, 8) for d, r in ((-0.009, 0.020), (0.0, 0.0245), (0.009, 0.020))]), (120, 24, 34), 'sword', ao=0.2)
add_r(sword, blade4([(-0.400, 0.002, 0.002), (-0.345, 0.030, 0.022), (-0.300, 0.012, 0.012)]), RED, 'sword', smooth=False, ao=0.1)

# ============================================================ T_Wings：惡魔巨翼（胸口骨）
wings_b = Build('T_Wings')
WR0, WRI = np.array([0.060, 0.128, 1.330]), np.array([0.500, 0.250, 1.740])
TIPS = [np.array(q) for q in ((1.180, 0.360, 1.640), (1.060, 0.350, 1.180), (0.700, 0.300, 0.960))]
LOW = np.array([0.075, 0.140, 1.040])


def w_wing(V):
    d = V - WR0
    ax = (WRI - WR0) / np.linalg.norm(WRI - WR0)
    k = smoothstep(0.42, 0.66, d @ ax)
    return {'wing1_L': 1 - k, 'wing2_L': k}


def panel(a0, a1, b0, b1, sag, pull):
    """四邊曲面：a0->a1 為翅骨側、b0->b1 為後緣（往內凹）"""
    nu, nv = 7, 6
    V, col = [], []
    for i in range(nu):
        u = i / (nu - 1)
        top = a0 * (1 - u) + a1 * u
        mid = (b0 + b1) / 2 + (WRI - (b0 + b1) / 2) * pull
        bot = b0 * (1 - u) ** 2 + 2 * mid * u * (1 - u) + b1 * u * u
        for j in range(nv):
            v = j / (nv - 1)
            q = top * (1 - v) + bot * v
            q = q + np.array([0, sag * math.sin(math.pi * u) * math.sin(math.pi * v * 0.8), 0])
            V.append(q)
            col.append(ak.tones((92, 8, 18), (214, 34, 40), [v * 0.9 + 0.1 * ((i + j) % 2)])[0])
    F = []
    for i in range(nu - 1):
        for j in range(nv - 1):
            a, b, c, d = i * nv + j, (i + 1) * nv + j, (i + 1) * nv + j + 1, i * nv + j + 1
            F += [(a, b, c), (a, c, d)]
    V = np.array(V)
    F = [f for f in F if np.linalg.norm(np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])) > 1e-6]
    wings_b.add(face_to(V, F, (0, 1, 0)), None, w_wing, mirror=True, smooth=False, fix=False, vcol=col, ao=0.0)


eps = lambda t: WRI + (t - WRI) * 0.02
panel(eps(TIPS[0]), eps(TIPS[1]), TIPS[0], TIPS[1], 0.05, 0.34)
panel(eps(TIPS[1]), eps(TIPS[2]), TIPS[1], TIPS[2], 0.05, 0.34)
panel(WRI, WR0, TIPS[2], LOW, 0.07, 0.30)
bone_c = lambda i, c: (52, 14, 20)
wings_b.add(tube([ak.spline([WR0, (0.250, 0.200, 1.480), (0.390, 0.230, 1.660), WRI], u) for u in np.linspace(0, 1, 7)], [0.034, 0.030, 0.027, 0.025, 0.024, 0.027, 0.030], 6, (0, 1, 0)), bone_c, w_wing, mirror=True, smooth=False, ao=0.1)
for q in TIPS:
    m_ = (WRI + q) / 2 + np.array([0.05, 0.02, 0.05])
    wings_b.add(tube([ak.spline([WRI, m_, q + (q - m_) * 0.06], u) for u in np.linspace(0, 1, 7)], [0.021 * (1 - 0.9 * u) for u in np.linspace(0, 1, 7)], 5, (0, 1, 0)), bone_c, w_wing, mirror=True, smooth=False, ao=0.1)
wings_b.add(cone(WRI, (0.10, -0.05, 1), 0.16, 0.026), (150, 30, 36), w_wing, mirror=True, smooth=False, ao=0.1)

# ============================================================ 建立物件與材質
mat_tex = rk.material('TheshyCloth', rough=0.72, vcol=True, image=JIMG)
mat_skin = rk.material('TheshySkin', rough=0.62, vcol=True)
mat_spear = rk.material('TheshySpear', rough=0.18, vcol=True, emission=srgb(70, 214, 236))
mat_sword = rk.material('TheshySword', rough=0.36, metal=0.25, vcol=True)
mat_core = rk.material('TheshyCore', rough=0.3, vcol=True, emission=srgb(255, 58, 40), double=True)
mat_wing = rk.material('TheshyWing', rough=0.55, vcol=True, emission=srgb(170, 16, 26), double=True)
OBS = {}
for b, ang, m in ((body, 42, mat_tex), (head, 44, mat_skin), (arms_b, 48, mat_tex), (spear, 30, mat_spear), (sword, 30, mat_sword), (core, 30, mat_core), (wings_b, 30, mat_wing)):
    ob = b.finish(m, ang)
    b.paint(ob, 0.90)
    OBS[b.name] = ob
for mn, val in (('TheshySpear', 0.75), ('TheshyCore', 2.2), ('TheshyWing', 0.35)):
    next(n for n in bpy.data.materials[mn].node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Emission Strength'].default_value = val


# ============================================================ 骨架
def Z_(v):
    return tuple(warp(np.asarray(v, float)))


EYE = Vector(Z_((0, -0.118, 1.632)))
GR = GP * (-1, 1, 1)
bones = [
    ('root', (0, 0, 0), (0, 0, 0.3), None),
    ('hips', Z_((0, 0.01, 0.88)), Z_((0, 0.01, 1.02)), 'root'),
    ('spine', Z_((0, 0.01, 1.02)), Z_((0, 0.01, 1.18)), 'hips'),
    ('chest', Z_((0, 0.01, 1.18)), Z_((0, 0.01, 1.44)), 'spine'),
    ('neck', Z_((0, 0.01, 1.44)), Z_((0, 0.01, 1.51)), 'chest'),
    ('head', Z_((0, 0.01, 1.51)), Z_((0, 0.01, 1.76)), 'neck'),
    ('eye', tuple(EYE), tuple(EYE + Vector((0, -0.08, 0))), 'head'),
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
        ('fingerA2' + sd, m(hand_pt(J_A, 0.020, -0.004)), m(hand_pt(0.196, 0.014, -0.004)), 'fingerA1' + sd),
        ('fingerB1' + sd, m(hand_pt(KN_B, -0.022, -0.004)), m(hand_pt(J_B, -0.022, -0.004)), 'hand' + sd),
        ('fingerB2' + sd, m(hand_pt(J_B, -0.022, -0.004)), m(hand_pt(0.174, -0.024, -0.004)), 'fingerB1' + sd),
        ('thumb1' + sd, m(hand_pt(*TH1)), m(hand_pt(*TH2)), 'hand' + sd),
        ('thumb2' + sd, m(hand_pt(*TH2)), m(hand_pt(*TH2) + (hand_pt(*TH2) - hand_pt(*TH1)) * 0.9), 'thumb1' + sd),
        ('wing1' + sd, m(WR0), m(WRI), 'chest'),
        ('wing2' + sd, m(WRI), m(TIPS[1]), 'wing1' + sd),
    ]
for n, l in (('spear', 0.9), ('sword', 1.2)):
    bones.append((n, Z_(GR), Z_(GR + AT * l), 'hand_R'))
bones.append(('tip', Z_(GR + AT * 1.1), Z_(GR + AT * 1.2), 'sword'))
rig = Rig('TheshyRig', bones)
MESH = list(OBS.values())
rig.bind(*MESH)

# ============================================================ 姿勢工具（右手在 -X，前方是 -Y）
V3 = lambda *a: Vector(a)
TAU = 2 * math.pi
rk.SCALED.update(('wing1_L', 'wing1_R'))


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


def hold(p, sd, G, d, edge, pole=(0.7, 0.7, -0.5), rel=False, fist=1.15):
    """手握住武器：G 握點、d 武器朝向（拇指側）、edge 刃朝向（手指方向），皆為真實座標"""
    d = Vector(d).normalized()
    e = Vector(edge)
    f = (e - d * e.dot(d)).normalized()
    n = d.cross(f) if sd == '_R' else f.cross(d)
    w = Vector(G) - f * GU * K - n * GW * K
    sg = 1 if sd == '_L' else -1
    arm(p, sd, (w.x * sg, w.y, w.z), (f.x * sg, f.y, f.z), (n.x * sg, n.y, n.z), pole, fist, rel)


def two(p, G, d, edge, rel=False, gap=0.19, pr=(0.8, 0.5, -0.5), pl=(0.8, 0.5, -0.6)):
    """雙手握劍：右手在前、左手在柄尾"""
    hold(p, '_R', G, d, edge, pr, rel)
    hold(p, '_L', Vector(G) - Vector(d).normalized() * gap, d, edge, pl, rel)


def wings(p, flap=0.0, fold=0.0, size=1.0):
    """flap 正值往上抬；fold 1 收到背後"""
    for sd, sg in (('_L', 1), ('_R', -1)):
        p.rot('wing1' + sd, m=R(z=62 * fold * sg) @ R(y=-(10 + 16 * flap) * sg), scale=(size,) * 3)
        p.rot('wing2' + sd, m=R(z=34 * fold * sg) @ R(y=-(4 + 20 * flap) * sg))


RELAX = dict(wrist=(0.255, -0.03, 0.905), f=(0.05, -0.25, -1), palm=(-1, 0.1, 0), pole=(0.5, 0.9, 0), fist=0.35)


# ---- 第三人稱
def idle(t, d=False):
    p, br = rig.pose(), math.sin(t * TAU)
    wings(p, 0.55 * br)
    if d:      # 天神下凡：大劍斜拖在身側
        torso(p, (0, 0, -0.09 + 0.006 * br), (8, 0, -10), (4, 0, -4), (6 + 1.5 * br, 0, -10), (-14, 0, 22))
        legs(p, (0.20, -0.16, 0.111), (0.17, 0.20, 0.118), (0, 6), 0.35)
        two(p, (-0.27, -0.20, 1.00 + 0.006 * br), (-0.42, -0.60, -0.40), (-0.2, 0.55, -0.8), pr=(0.9, 0.8, 0.1), pl=(0.7, -0.1, -0.6))
        return p
    torso(p, (0, 0, -0.022 + 0.004 * br), (2, 0, -8), (0, 0, -3), (1 + 1.2 * br, 0, -5), (-2, 0, 15))
    legs(p, (0.14, -0.10, 0.111), (0.14, 0.11, 0.113), (0, 1))
    hold(p, '_R', (-0.30, -0.12, 0.985 + 0.004 * br), (0.16, -0.93, 0.26), (0, -0.25, -1), (0.5, 0.9, -0.1))
    arm(p, '_L', (0.27, -0.10, 0.94), (0, -0.55, -0.85), (-1, 0.1, 0), (0.7, 0.8, 0), 0.35)
    return p


def select(t):
    p, br = rig.pose(), math.sin(t * TAU)
    k = keys(t, (0, 0), (0.16, 1), (0.48, 1), (0.66, 0), (1, 0))      # 推眼鏡
    push = keys(t, (0.16, 0), (0.24, 1), (0.40, 1), (0.48, 0))
    wings(p, 0.4 * br)
    torso(p, (0.02, 0, -0.012 + 0.003 * br), (0, 0, 4), (0, 0, 0), (br, 0, 2), (3 - 2 * k, 0, -7 + 4 * k))
    legs(p, (0.14, -0.05, 0.111), (0.13, 0.03, 0.111))
    hold(p, '_R', (-0.36, -0.12, 1.02), (-0.03, 0.02, 1), (0.35, -1, 0), (0.8, 0.6, -0.4))
    arm(p, '_L', lerp(V3(0.26, -0.05, 0.90), V3(0.098, -0.225 + 0.010 * push, 1.545 + 0.010 * push), k), lerp(V3(0.05, -0.3, -1), V3(-0.42, 0.10, 1), k), lerp(V3(-1, 0.1, 0), V3(-0.55, 0.85, -0.2), k), (0.7, 0.2, -0.7), 0.35 + 0.15 * k)
    if k > 0.02:      # 食指伸直
        p.rot('fingerA1_L', y=26 * (1 - k) + 6)
        p.rot('fingerA2_L', y=24 * (1 - k) + 6)
    return p


def win(t):
    p, br = rig.pose(), math.sin(t * TAU)
    wings(p, 0.8 * br)
    torso(p, (0, 0, -0.010 + 0.004 * br), (0, 0, 6), (-2, 0, 0), (-3 + br, 0, 6), (4, 0, -14))
    legs(p, (0.17, -0.06, 0.111), (0.15, 0.06, 0.111))
    hold(p, '_R', (-0.235, -0.165, 1.330 + 0.004 * br), (-0.16, 0.86, 0.36), (0, -0.4, 0.9), (0.7, 0.1, -1))      # 大劍扛在肩上
    arm(p, '_L', (0.225, -0.010, 0.985), (-0.55, -0.35, -0.75), (-0.45, 0.6, -0.5), (1, 0.4, 0.1), 0.45)
    return p


def run(t, d=False):
    p = rig.pose()
    a = t * TAU
    sw = math.sin(a)
    wings(p, 0.8 * math.sin(a))
    torso(p, (0, 0, -0.070 + 0.034 * abs(math.cos(a))), (15, 0, 6 * sw), (6, 0, 0), (5, 0, (-6 if d else -13) * sw), (-20, 0, 6 * sw))

    def step(ph):
        s, c = math.sin(ph), math.cos(ph)
        return (0.085, 0.03 - 0.40 * s, 0.125 + 0.30 * max(0, c) ** 1.2 + 0.05 * max(0, -s))
    legs(p, step(a), step(a + math.pi), (28 * max(0, -sw) + 20 * max(0, math.cos(a)), 28 * max(0, sw) + 20 * max(0, -math.cos(a))), 0.1)
    if d:
        two(p, (-0.25, -0.10 + 0.02 * sw, 1.04), (-0.40, 0.72, -0.30), (-0.2, -0.3, -0.9), pr=(1, 0.5, 0), pl=(0.6, -0.4, -0.8))
    else:
        hold(p, '_R', (-0.31, -0.10 - 0.05 * sw, 1.00), (0.10, -0.96, 0.14), (0, -0.15, -1), (0.6, 0.9, 0))
        arm(p, '_L', (0.24, -0.18 + 0.22 * sw, 1.13 + 0.08 * abs(sw)), (-0.15, -0.8, 0.45), (-1, 0, 0), (0.5, 1, -0.2), 0.6)
    return p


def jump(t, d=False):
    p, b = rig.pose(), math.sin(t * TAU)
    wings(p, 0.8 + 0.6 * b)
    torso(p, (0, 0, 0.02), (6, 0, 0), (2, 0, 0), (3 + b, 0, -4), (-8, 0, 4))
    legs(p, (0.11, -0.15, 0.40), (0.11, 0.22, 0.26), (22, 40))
    if d:
        two(p, (-0.18, -0.24, 1.26), (-0.42, 0.35, 0.80), (0, -0.8, 0.4))
    else:
        hold(p, '_R', (-0.33, -0.16, 1.20), (0.12, -0.92, 0.30), (0, -0.3, -1), (0.8, 0.7, 0))
        arm(p, '_L', (0.42, -0.14, 1.28), (0.6, -0.6, 0.2), (-0.2, -0.2, -1), (0.4, 0.8, -0.6), 0.25)
    return p


def hit(t):
    k = keys(t, (0, 0), (0.25, 1), (1, 0))
    p = rig.pose()
    wings(p, -0.6 * k)
    torso(p, (0, 0.06 * k, -0.03 - 0.03 * k), (-8 * k, 0, 0), (-8 * k, 0, 0), (-12 * k, 0, 12 * k), (-10 * k, 0, -8 * k))
    legs(p, (0.15, -0.10, 0.111), (0.15, 0.14, 0.118), (0, 6))
    hold(p, '_R', (-0.32, -0.14, 1.02 + 0.08 * k), (0.12, -0.90, 0.30 + 0.3 * k), (0, -0.3, -1), (0.6, 0.9, 0))
    arm(p, '_L', (0.32, -0.20, 1.10 + 0.16 * k), (0.3, -0.6, 0.6), (-0.7, -0.5, 0), (0.9, 0.6, -0.3), 0.3)
    return p


LIFT = {}


def lose(t):
    k = keys(t, (0, 0), (0.30, 0.30), (0.70, 1), (1, 1))
    p = rig.pose()
    wings(p, 0, 0.6 * k)
    p.rot('hips', x=-84 * k, move=(0, 0.16 * k, -0.80 * k + LIFT.get(round(t * 1000), 0.0)))
    p.rot('chest', x=-4 * k)
    p.rot('head', x=10 * k, z=20 * k)
    arm(p, '_L', lerp(V3(0.27, -0.08, 1.00), V3(0.58, 0.02, 1.32), k), (0.6, 0, -0.3), (0, -1, 0), (0.2, 0.2, -1), 0.3)
    hold(p, '_R', lerp(V3(-0.30, -0.12, 1.0), V3(-0.60, 0.0, 1.16), k), lerp(V3(0.1, -0.9, 0.3), V3(0.10, -0.04, 1), k), lerp(V3(0, -0.2, -1), V3(-1, 0, 0), k), (0.2, 0.2, -1), rel=True, fist=0.6)
    legs(p, lerp(V3(0.13, 0.02, 0.111), V3(0.20, 0.03, 0.12), k), lerp(V3(0.13, 0.02, 0.111), V3(0.15, -0.20, 0.24), k), (20 * k, 10 * k), rel=True)
    return p


def throw(t):
    """0.34 出手：右手高舉過肩、往前擲"""
    w = keys(t, (0, 0), (0.20, 1), (0.36, 0), (1, 0))
    r = keys(t, (0, 0), (0.20, 0), (0.36, 1), (0.66, 1), (1, 0))
    p = rig.pose()
    wings(p, 0.4 * w - 0.6 * r)
    torso(p, (0, 0.05 * w - 0.07 * r, -0.05), (-6 * w + 10 * r, 0, -16 * w + 12 * r), (-4 * w + 5 * r, 0, -6 * w + 5 * r), (-6 * w + 8 * r, 0, -24 * w + 20 * r), (4 * w - 16 * r, 0, 36 * w - 26 * r))
    legs(p, (0.12, -0.20 - 0.10 * r, 0.111), (0.13, 0.24 + 0.06 * r, 0.125), (0, 14 + 14 * r))
    G = lerp(lerp(V3(-0.30, -0.12, 0.985), V3(-0.30, 0.13, 1.60), w), V3(-0.12, -0.60, 1.42), r)
    hold(p, '_R', G, lerp(lerp(V3(0.16, -0.93, 0.26), V3(0.10, -1, 0.05), w), V3(0.05, -1, -0.10), r), lerp(lerp(V3(0, -0.2, -1), V3(0.1, 0.1, 1), w), V3(0.2, 0.2, 1), r) if max(w, r) > 0.4 else V3(0, -0.2, -1), (1, 0.4, -0.2), fist=1.15 - 0.9 * keys(t, (0.32, 0), (0.40, 1), (0.7, 1), (0.9, 0)))
    arm(p, '_L', lerp(lerp(V3(0.27, -0.10, 0.94), V3(0.16, -0.50, 1.42), w), V3(0.32, 0.10, 1.12), r), (0, -0.9, 0.1), (-0.5, 0, -0.8), (0.8, 0.5, -0.5), 0.25)
    return p


def slash_g(t):
    """大劍跳砸的軌跡：角度 0 = 朝前下砸到底、150 = 舉過頭頂後方"""
    return keys(t, (0, 60), (0.34, 152), (0.42, 150), (0.52, -22), (0.74, -24), (1, 20))


def slash(t):
    p = rig.pose()
    up = keys(t, (0, 0), (0.34, 1), (0.42, 1), (0.52, 0), (1, 0))
    dn = keys(t, (0, 0), (0.42, 0), (0.52, 1), (0.76, 1), (1, 0.15))
    a = math.radians(slash_g(t))
    wings(p, 1.1 * up - 0.9 * dn)
    torso(p, (0, -0.10 * dn, -0.05 + 0.10 * up - 0.22 * dn), (-10 * up + 26 * dn, 0, 0), (-6 * up + 10 * dn, 0, 0), (-10 * up + 14 * dn, 0, -6), (10 * up - 34 * dn, 0, 6))
    legs(p, (0.14, -0.20 - 0.20 * dn, 0.111 + 0.24 * up), (0.14, 0.18 + 0.20 * dn, 0.118 + 0.14 * up), (14 * up, 30 * up + 26 * dn), 0.25)
    c = V3(0, -0.10 - 0.30 * dn, 1.42 - 0.50 * dn)
    d = V3(-0.04, -math.cos(a), math.sin(a))
    e = V3(0, -math.sin(a), -math.cos(a))
    rad = 0.44 - 0.06 * up
    b = a + math.radians(18) - math.radians(30) * up
    two(p, c + V3(-0.03, -math.cos(b), math.sin(b)) * rad, d, e, pr=(1, 0.1, -0.2 + 0.5 * up), pl=(1, 0.1, -0.2 + 0.5 * up), gap=0.17)
    return p


def roar(t):
    """展開巨翼、仰天咆哮"""
    k = keys(t, (0, 0), (0.28, -0.55), (0.50, 1), (0.82, 1), (1, 0.4))
    u, c = max(0, k), max(0, -k)
    sh = 0.012 * math.sin(t * 70) * u
    p = rig.pose()
    wings(p, 0.9 * u, max(0, 1 - t / 0.45), keys(t, (0, 0.15), (0.25, 0.5), (0.50, 1.12), (0.65, 1), (1, 1)))
    torso(p, (sh, 0, -0.04 - 0.20 * c), (30 * c - 6 * u, 0, 0), (14 * c - 8 * u, 0, 0), (16 * c - 16 * u, 0, 0), (12 * c - 26 * u, 0, 0))
    legs(p, (0.22, -0.06, 0.111), (0.22, 0.08, 0.111), (0, 0), 0.5)
    hold(p, '_R', lerp(V3(-0.26, -0.30, 1.0), V3(-0.58, -0.10, 1.36), u), lerp(V3(-0.1, -0.7, -0.6), V3(-0.55, -0.35, 0.80), u), lerp(V3(0, 0, -1), V3(-0.5, -0.5, -0.6), u), (0.6, 0.8, -0.6))
    arm(p, '_L', lerp(V3(0.24, -0.30, 1.0), V3(0.55, -0.14, 1.32), u), lerp(V3(-0.2, -0.8, -0.4), V3(0.7, -0.3, 0.6), u), lerp(V3(-0.9, 0.2, 0), V3(-0.2, -0.85, 0.4), u), (0.5, 0.8, -0.8), 0.7 * (1 - u) + 0.3)
    return p


# ---- 第一人稱（眼睛約在 z 1.66）
OFF = ((0.36, -0.10, 1.10), (0, -1, 0), (-1, 0, 0), (0.6, 0.8, -0.4), 0.3)


def fp_idle(t, sw=0.0):
    p, b = rig.pose(), math.sin(t * TAU)
    hold(p, '_R', (-0.27, -0.42 + 0.02 * sw, 1.395 + 0.005 * b + 0.014 * abs(sw)), (0.14, -1, 0.10 + 0.02 * sw), (0.1, -0.1, -1), (0.8, 0.5, -0.8))
    arm(p, '_L', *OFF)
    return p


def fp_dark(t, sw=0.0):
    p, b = rig.pose(), math.sin(t * TAU)
    two(p, (-0.13, -0.46, 1.345 + 0.006 * b + 0.016 * abs(sw)), (-0.30 + 0.03 * sw, -0.62, 0.62), (-0.1, -0.7, -0.6), gap=0.15)
    return p


def fp_throw(t):
    w = keys(t, (0, 0), (0.20, 1), (0.36, 0), (1, 0))
    r = keys(t, (0, 0), (0.20, 0), (0.36, 1), (0.60, 1), (1, 0))
    p = rig.pose()
    G = lerp(lerp(V3(-0.27, -0.42, 1.395), V3(-0.30, -0.20, 1.66), w), V3(-0.10, -0.62, 1.56), r)
    hi = min(1, w + r)
    hold(p, '_R', G, lerp(V3(0.14, -1, 0.10), V3(0.10, -1, 0.0), hi), lerp(V3(0.1, -0.1, -1), V3(0.7, 0, -0.75), hi), (1, 0.3, -0.6), fist=1.15 - 0.9 * keys(t, (0.32, 0), (0.40, 1), (0.66, 1), (0.9, 0)))
    arm(p, '_L', *OFF)
    return p


def fp_slash(t):
    p = rig.pose()
    a = math.radians(keys(t, (0, 50), (0.34, 118), (0.42, 118), (0.52, -16), (0.74, -18), (1, 45)))
    up = keys(t, (0, 0), (0.34, 1), (0.42, 1), (0.52, 0), (1, 0))
    dn = keys(t, (0, 0), (0.42, 0), (0.52, 1), (0.76, 1), (1, 0))
    G = V3(-0.13, -0.46, 1.345) + V3(0.05, 0.02, 0.26) * up + V3(0.03, -0.10, 0.09) * dn
    two(p, G, V3(-0.30 + 0.12 * up - 0.02 * dn, -math.cos(a), math.sin(a) + 0.10 * dn), V3(0, -math.sin(a), -math.cos(a)), gap=0.15)
    return p


def fp_roar(t):
    k = keys(t, (0, 0), (0.25, 0), (0.50, 1), (0.82, 1), (1, 0))
    p = rig.pose()
    s = 0.006 * math.sin(t * 80) * k
    hold(p, '_R', lerp(V3(-0.13, -0.46, 1.345), V3(-0.36 + s, -0.50, 1.50), k), lerp(V3(-0.30, -0.62, 0.62), V3(-0.10, -0.40, 0.95), k), (-0.1, -0.7, -0.5), (0.9, 0.3, -0.7))
    arm(p, '_L', lerp(V3(0.30, -0.24, 1.15), V3(0.34 + s, -0.50, 1.44), k), lerp(V3(0, -1, 0), V3(0.1, -0.35, 1), k), lerp(V3(-1, 0, 0), V3(-0.45, 0.85, 0.2), k), (0.9, 0.3, -0.7), 0.75)
    return p


CLIPS = [
    ('idle', 2.4, idle, 3, True), ('idled', 2.0, lambda t: idle(t, True), 3, True), ('select', 3.2, select, 2, True), ('win', 2.4, win, 3, True),
    ('run', 0.58, run, 1, True), ('rund', 0.58, lambda t: run(t, True), 1, True), ('jump', 0.6, jump, 3, True), ('jumpd', 0.6, lambda t: jump(t, True), 3, True),
    ('hit', 0.4, hit, 1, False), ('lose', 1.2, lose, 1, False), ('throw', 0.42, throw, 1, False), ('slash', 0.62, slash, 1, False), ('roar', 0.55, roar, 1, False),
    ('fp_idle', 2.4, fp_idle, 3, True), ('fp_run', 0.58, lambda t: fp_idle(t, math.sin(t * TAU)), 1, True), ('fp_idled', 2.0, fp_dark, 3, True), ('fp_rund', 0.58, lambda t: fp_dark(t, math.sin(t * TAU)), 1, True),
    ('fp_throw', 0.42, fp_throw, 1, False), ('fp_slash', 0.62, fp_slash, 1, False), ('fp_roar', 0.55, fp_roar, 1, False),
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
        LIFT[key] = LIFT.get(key, 0.0) - world_verts([OBS['T_Body'], OBS['T_Head'], OBS['T_Arms']])[:, 2].min()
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
    want = ARGS[2].split(',') if len(ARGS) > 2 else ['front', 'back', 'side', 'face', 'spear', 'sword', 'wings', 'idle', 'idled', 'select', 'win', 'run', 'rund', 'jump', 'hit', 'lose', 'throw', 'throw2', 'slash', 'slash2', 'roar',
                                                     'fp_idle', 'fp_idled', 'fp_throw', 'fp_throw2', 'fp_slash', 'fp_slash2', 'fp_roar']
    AT_T = {'run': 0.25, 'rund': 0.25, 'select': 0.3, 'throw': 0.2, 'throw2': 0.36, 'slash': 0.36, 'slash2': 0.54, 'roar': 0.65, 'lose': 1, 'hit': 0.25, 'fp_throw': 0.2, 'fp_throw2': 0.36, 'fp_slash': 0.36, 'fp_slash2': 0.54, 'fp_roar': 0.65}

    def shot_(fname, pos, tgt, act, k, lens=42):
        act = act.rstrip('2')
        rig.show(act, k * bpy.data.actions[act].frame_range[1])
        fp, dk = act.startswith('fp_'), act.endswith('d') or act.lstrip('fp_') in ('slash', 'roar', 'lash') or act == 'win' or fname in ('sword', 'wings')
        OBS['T_Body'].hide_render = OBS['T_Head'].hide_render = fp
        OBS['T_Spear'].hide_render = dk
        OBS['T_Sword'].hide_render = OBS['T_Core'].hide_render = not dk
        OBS['T_Wings'].hide_render = fp or not dk or act == 'win'
        cam_o.location = Vector(pos)
        cam_o.rotation_euler = (Vector(tgt) - cam_o.location).to_track_quat('-Z', 'Y').to_euler()
        cam_o.data.lens = lens
        sc.render.filepath = os.path.join(out_dir, fname + '.png')
        bpy.ops.render.render(write_still=True)

    paths = []
    for w in want:
        if w == 'face':
            shot_(w, (-0.35, -1.0, 1.72), (0, 0, 1.65), 'select', 0, 60)
        elif w in ('front', 'back', 'side'):
            shot_(w, {'front': (0, -3.4, 1.1), 'back': (0, 3.4, 1.2), 'side': (-3.4, 0, 1.1)}[w], (0, 0, 0.98), 'select', 0)
        elif w in ('spear', 'sword'):
            shot_(w, (-2.6, -0.6, 1.2), (-0.3, -0.5, 1.0), 'idle' if w == 'spear' else 'idled', 0, 48)
        elif w == 'wings':
            shot_(w, (0.6, 5.2, 1.7), (0, 0, 1.2), 'idled', 0, 42)
        elif w.startswith('fp_'):
            cam_o.data.sensor_fit = 'VERTICAL'
            cam_o.data.sensor_height = 24
            sc.render.resolution_x, sc.render.resolution_y = 996, 560
            shot_(w, EYE, EYE + Vector((0, -1, 0)), w, AT_T.get(w, 0), 12 / math.tan(math.radians(34)))
            cam_o.data.sensor_fit = 'AUTO'
            sc.render.resolution_x = 420
        else:
            shot_(w, (-2.6, -3.4, 1.45), (0, 0, 1.0), w, AT_T.get(w, 0))
        paths.append(os.path.join(out_dir, w + '.png'))
    for nm, sel, c in (('sheet', [q for q in paths if 'fp_' not in os.path.basename(q)], 7), ('sheetfp', [q for q in paths if 'fp_' in os.path.basename(q)], 3)):
        if sel:
            rk.contact_sheet(sel, os.path.join(out_dir, nm + '.png'), c)
    print('PREVIEWS DONE')
