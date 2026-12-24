"""niko（風格化低多邊形電競選手）：分件放樣 + 解析式權重 -> 骨架 -> 動畫 -> GLB
用法:
  blender -b -P blender/niko.py -- export
  blender -b -P blender/niko.py -- preview <目錄> [集合]   集合: views face jersey wrist hold anims fp check（逗號串接，預設全部）
球衣是原創設計（三角拼塊漸層、葉片徽章、法爾孔 字樣），全部由本檔的多邊形繪製，不使用外部圖檔。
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
OUT = os.path.join(ROOT, 'assets', 'niko.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()
rk.SCALED = {'weaponD'}                                      # 沙鷹只在拔槍動作裡放大到原尺寸，其餘縮到看不見

# ------------------------------------------------------------ 顏色（sRGB 0-255）
SKIN = (238, 194, 160)
SKIN_D = (208, 152, 120)
HAIR = (156, 114, 66)
HAIR_D = (114, 80, 47)
BEARD = (142, 98, 60)
WHITE = (226, 230, 232)
TEAL = (18, 116, 122)                                        # 隊服主色
TEAL_D = (14, 66, 78)
TEAL_L = (112, 176, 178)
AMBER = (236, 158, 52)                                       # 隊服點綴色
GOLD = (222, 176, 78)
BLACK = (26, 26, 30)
PANTS = (44, 45, 51)
PANTS_D = (32, 33, 38)
SHOE = (38, 38, 43)
SOLE = (226, 228, 226)
GUN = (62, 64, 71)
GUN_D = (38, 39, 44)
GUN_L = (92, 95, 104)
WOOD = (158, 88, 42)
WOOD_D = (122, 64, 30)
SILVER = (196, 200, 207)
SILVER_D = (142, 147, 156)
PURE = (255, 255, 255)

# ------------------------------------------------------------ 關節位置（左側，公尺）
ARM_A = math.radians(43)
AD = np.array([math.sin(ARM_A), 0.0, -math.cos(ARM_A)])       # 手臂方向 = 手指方向
AN = np.array([-math.cos(ARM_A), 0.0, -math.sin(ARM_A)])      # 掌心法線
AT = np.array([0.0, -1.0, 0.0])                               # 拇指側
S = np.array([0.166, 0.012, 1.362])
L1, L2 = 0.275, 0.252
E = S + AD * L1
W = E + AD * L2
HIP = np.array([0.090, 0.008, 0.880])
KNEE = np.array([0.118, -0.004, 0.480])
ANK = np.array([0.145, 0.022, 0.105])
SPLAY = math.radians(12)
EYE = Vector((0, -0.130, 1.655))
# 手部座標 (u 指尖方向, v 拇指側, w 掌心方向)
KN_A, KN_B, J_A, J_B = 0.100, 0.095, 0.153, 0.141              # 指根、指中關節
TH1, TH2 = np.array([0.030, 0.036, 0.008]), np.array([0.060, 0.064, 0.018])
# 槍：rest 時就在瞄準位置，槍管朝 -Y。局部座標 (f 前, z 上)
GUN0 = Vector((-0.085, -0.325, 1.480))


def hand_pt(u, v, w):
    return W + AD * u + AT * v + AN * w


def lin(c):
    return srgb(*np.clip(c, 0, 255))[:3]


# ------------------------------------------------------------ 幾何工具
def orient(V, F):
    """依有號體積讓法線朝外"""
    c = V.mean(0)
    vol = 0.0
    for f in F:
        a = V[f[0]] - c
        for i in range(1, len(f) - 1):
            vol += a @ np.cross(V[f[i]] - c, V[f[i + 1]] - c)
    return [tuple(f[::-1]) for f in F] if vol < 0 else [tuple(f) for f in F]


def sring(c, ax, ay, rx, ry, n, p=2.0, ph=0.0, ry2=None):
    """超橢圓截面；ry 給 +ay 側、ry2 給 -ay 側"""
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


def tri_sym(V, F):
    """四邊形切三角：左右兩側用鏡射的對角線，讓貼花投影與實際網格完全一致"""
    out = []
    for f in F:
        if len(f) != 4:
            out.append(tuple(f))
        elif sum(V[i][0] for i in f) >= 0:
            out += [(f[0], f[1], f[2]), (f[0], f[2], f[3])]
        else:
            out += [(f[1], f[2], f[3]), (f[1], f[3], f[0])]
    return V, out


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


def cyl(c, axis, prof, n=12, up=(0, 0, 1)):
    """prof: [(沿軸距離, 半徑)]"""
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    s = np.cross(axis, up)
    if np.linalg.norm(s) < 1e-4:
        s = np.cross(axis, (0, 1, 0))
    s /= np.linalg.norm(s)
    u = np.cross(s, axis)
    return loft([sring(np.asarray(c) + axis * d, s, u, r, r, n, ph=np.pi / n) for d, r in prof])


def box(c, size, bevel=0.0, rot=None):
    """倒角方塊"""
    hx, hy, hz = np.asarray(size) / 2
    if bevel <= 0:
        V = np.array([(x * hx, y * hy, z * hz) for z in (-1, 1) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        F = [(3, 2, 1, 0), (4, 5, 6, 7)] + [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)]
    else:
        b = bevel

        def oct_(ix, iy, z):
            return [(ix, -iy + b, z), (ix, iy - b, z), (ix - b, iy, z), (-ix + b, iy, z),
                    (-ix, iy - b, z), (-ix, -iy + b, z), (-ix + b, -iy, z), (ix - b, -iy, z)]
        V, F = loft([oct_(hx - b * .7, hy - b * .7, -hz), oct_(hx, hy, -hz + b), oct_(hx, hy, hz - b), oct_(hx - b * .7, hy - b * .7, hz)])
    if rot is not None:
        V = V @ np.array(rot.to_3x3()).T
    return V + np.asarray(c, float), F


def inset(poly, d):
    P = np.asarray(poly, float)
    area = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
    sg = 1 if area > 0 else -1
    e0 = P - np.roll(P, 1, 0)
    e1 = np.roll(P, -1, 0) - P
    n0 = sg * np.stack([-e0[:, 1], e0[:, 0]], 1) / np.linalg.norm(e0, axis=1)[:, None]
    n1 = sg * np.stack([-e1[:, 1], e1[:, 0]], 1) / np.linalg.norm(e1, axis=1)[:, None]
    m = n0 + n1
    k = np.maximum(np.sum(m * n0, 1), 0.5)
    return P + m / k[:, None] * d


def plate(poly, x0, x1, bevel=0.004):
    """槍用：把 (f,z) 側面輪廓沿 X 擠出並倒角"""
    P = np.asarray(poly, float)
    Q = inset(P, bevel)
    mk = lambda A, x: np.stack([np.full(len(A), x), -A[:, 0], A[:, 1]], 1)
    if bevel <= 0:
        return loft([mk(P, x0), mk(P, x1)])
    return loft([mk(Q, x0), mk(P, x0 + bevel), mk(P, x1 - bevel), mk(Q, x1)])


# ------------------------------------------------------------ 網格累積器（含貼圖座標）
TEXN = 512
SWATCH = (470 / TEXN, 60 / TEXN)                             # 貼圖上的純白點：只用頂點色的面都指到這裡
DZ = 0.025                                                   # 比範本骨架高 2.5 公分，全部加在腿長


def warp(V):
    V = np.array(V, float)
    V[..., 2] += DZ * np.clip((V[..., 2] - 0.105) / (0.86 - 0.105), 0, 1)
    return V


def swap(n):
    return n[:-2] + {'_L': '_R', '_R': '_L'}[n[-2:]] if n[-2:] in ('_L', '_R') else n


class Build:
    def __init__(self, name):
        self.name = name
        self.xf = None
        self.v, self.f, self.c, self.sm, self.w, self.k, self.uv = [], [], [], [], [], [], []

    def add(self, VF, color, weight, mirror=False, smooth=True, fix=True, vcol=None, ao=1.0, uv=None, uvm=None):
        """color: 顏色或 fn(面序, 面心)；weight: 骨名或 fn(V)；mirror: True 左右各一、'only' 只放右側；uv/uvm: fn(面頂點)->貼圖座標"""
        V, F = np.asarray(VF[0], float), VF[1]
        if self.xf and weight == 'head':
            V = self.xf(V)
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
        c = c * (np.array([0.50, 0.44, 0.45]) * (1 - k) + k)
        at = ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        at.data.foreach_set('color', np.concatenate([c, np.ones((len(c), 1))], 1).astype(np.float32).ravel())
        ob.data.color_attributes.active_color = at
        ob.data.color_attributes.render_color_index = 0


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
    """把折線（投影前的 3D 點）沿 d 投到表面，做成貼身帶子。width 可為 fn(0..1)；tent 讓兩側貼進表面"""
    pts = [Vector(p) for p in pts]
    Q, T = [], []
    tot = sum((b - a).length for a, b in zip(pts, pts[1:]))
    acc = 0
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
        for k in (-1, 0, 1):
            h, n = cast(tree, q + s * (k * w / 2) - dn * 0.5, dn)
            V.append(np.array(h + (n if n.dot(dn) < 0 else -n) * (off * 1.25 if k == 0 or not tent else -0.0004)))
    for i in range(len(Q) - 1):
        for k in range(2):
            a = i * 3 + k
            F.append((a, a + 1, a + 4, a + 3))
    return face_to(np.array(V), F, -dn)


def face_to(V, F, d):
    """貼花：法線統一朝 d"""
    out = []
    d = np.array(d)
    for f in F:
        n = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])
        if len(f) > 3:
            n = n + np.cross(V[f[2]] - V[f[0]], V[f[3]] - V[f[0]])
        out.append(tuple(f) if n @ d > 0 else tuple(f[::-1]))
    return V, out


def decal(tree, V2, F, d, off, sx=0.016, sz=0.028, right=(1, 0, 0), org=(0, 0, 0)):
    """2D 圖樣 (右, 上) -> 切細 -> 沿 d 投影。right 為圖樣水平軸"""
    bm = bmesh.new()
    vs = [bm.verts.new((v[0], v[1], 0)) for v in V2]
    for f in F:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    A = np.asarray(V2, float)
    for ax, st in ((0, sx), (1, sz)):
        x = math.ceil(A[:, ax].min() / st) * st
        while x < A[:, ax].max():
            no = (1, 0, 0) if ax == 0 else (0, 1, 0)
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(x * no[0], x * no[1], 0),
                                   plane_no=no, dist=1e-5)
            x += st
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-5)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-5)
    bm.verts.index_update()
    dn = Vector(d).normalized()
    r = Vector(right)
    u = Vector((0, 0, 1))
    if abs(dn.z) > 0.01:
        u = (u - dn * u.dot(dn)).normalized()
    out = []
    for v in bm.verts:
        o = Vector(org) + r * v.co.x + u * v.co.y
        h, n = cast(tree, o - dn * 0.6, dn)
        out.append(np.array(h + (n if n.dot(dn) < 0 else -n) * off))
    F2 = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return face_to(np.array(out), F2, -dn)


FONTS = {}


def text2d(body, font, width, height, spacing=1.0):
    """文字 -> 置中的 2D 三角網（寬高直接指定）"""
    path = 'C:/Windows/Fonts/' + font
    if font not in FONTS:
        FONTS[font] = bpy.data.fonts.load(path)
    cu = bpy.data.curves.new('_t', 'FONT')
    cu.body = body
    cu.font = FONTS[font]
    cu.resolution_u = 1 if len(body) > 8 else 2
    cu.space_character = spacing
    ob = bpy.data.objects.new('_t', cu)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    V = np.array([v.co[:2] for v in me.vertices])
    F = [tuple(p.vertices) for p in me.polygons]
    bpy.data.objects.remove(ob)
    lo, hi = V.min(0), V.max(0)
    V = (V - (lo + hi) / 2) / (hi - lo) * (width, height)
    return V, F


# ------------------------------------------------------------ 權重函式
def mix(a, b, k):
    """{骨:權重} 混合"""
    out = {}
    for n, x in a.items():
        out[n] = out.get(n, 0) + x * (1 - k)
    for n, x in b.items():
        out[n] = out.get(n, 0) + x * k
    return out


def w_torso(V):
    x, z = V[:, 0], V[:, 2]
    a = smoothstep(0.93, 1.10, z)
    b = smoothstep(1.12, 1.30, z)
    w = {'hips': 1 - a, 'spine': a * (1 - b), 'chest': a * b}
    cl = 0.75 * smoothstep(0.07, 0.165, np.abs(x)) * smoothstep(1.27, 1.40, z)
    th = 0.32 * (1 - smoothstep(0.83, 0.96, z)) * smoothstep(0.0, 0.10, np.abs(x))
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
    k = 0.6 * (1 - smoothstep(0.77, 0.90, z)) * smoothstep(0.0, 0.10, np.abs(x))
    return {'hips': 1 - k, 'thigh_L': k * (x > 0), 'thigh_R': k * (x <= 0)}


def w_neck(V):
    z = V[:, 2]
    a = smoothstep(1.445, 1.485, z)
    b = smoothstep(1.50, 1.55, z)
    return {'chest': 1 - a, 'neck': a * (1 - b), 'head': a * b}


# ============================================================ 球衣貼圖（原創圖案，512x512）
SS = 3
CANVAS = np.ones((TEXN * SS, TEXN * SS, 3), np.float32)       # 列 0 在最下面


class Chart:
    """貼圖上的一塊，座標用公尺"""

    def __init__(self, px, m):
        self.px, self.m = px, m

    def to(self, x, y):
        a, b, w, h = self.px
        x0, x1, y0, y1 = self.m
        return a + (x - x0) / (x1 - x0) * w, b + (y - y0) / (y1 - y0) * h

    def uv(self, x, y):
        a, b, w, h = self.px
        u, v = self.to(x, y)
        return min(max(u, a + 0.6), a + w - 0.6) / TEXN, min(max(v, b + 0.6), b + h - 0.6) / TEXN

    def fill(self, pts, col):
        P = np.array([self.to(*p) for p in pts]) * SS
        a, b, w, h = np.array(self.px) * SS
        x0, x1 = int(max(a, math.floor(P[:, 0].min()))), int(min(a + w, math.ceil(P[:, 0].max()) + 1))
        y0, y1 = int(max(b, math.floor(P[:, 1].min()))), int(min(b + h, math.ceil(P[:, 1].max()) + 1))
        if x1 <= x0 or y1 <= y0:
            return
        X, Y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        ins = np.zeros(X.shape, bool)
        for (ax, ay), (bx, by) in zip(P, np.roll(P, -1, 0)):
            if ay != by:
                ins ^= ((ay > Y) != (by > Y)) & (X < (bx - ax) * (Y - ay) / (by - ay) + ax)
        CANVAS[y0:y1, x0:x1][ins] = np.array(col, np.float32) / 255

    def rect(self, x0, x1, y0, y1, col):
        self.fill([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], col)

    def text(self, s, w, h, x, y, col, font='ariblk.ttf', spacing=1.05):
        V, F = text2d(s, font, w, h, spacing)
        for f in F:
            self.fill([(V[i][0] + x, V[i][1] + y) for i in f], col)


def star_pts(x, y, r, n=5, inner=0.42, rot=90):
    return [(x + r * (1 if i % 2 == 0 else inner) * math.cos(math.radians(rot + 180 * i / n)),
             y + r * (1 if i % 2 == 0 else inner) * math.sin(math.radians(rot + 180 * i / n))) for i in range(2 * n)]


def circle(x, y, r, n=28):
    return [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


# 自創徽章：三片幾何葉（單位圓內）
LEAF = [[(0, -.70), (.24, -.05), (0, .78), (-.24, -.05)], [(.08, -.66), (.70, -.18), (.72, .36), (.30, .02)], [(-.08, -.66), (-.70, -.18), (-.72, .36), (-.30, .02)]]

CF = Chart((0, 128, 300, 384), (-0.25, 0.25, 0.84, 1.50))     # 前身（圖右＝角色左側 +X）
CB = Chart((304, 128, 208, 384), (-0.25, 0.25, 0.84, 1.50))   # 後身（圖右＝角色右側 -X）
CL = Chart((0, 0, 206, 124), (-0.215, 0.215, -0.212, 0.062))  # 左袖（縱軸 = -沿臂距離）
CR = Chart((210, 0, 206, 124), (-0.215, 0.215, -0.212, 0.062))
rngt = np.random.default_rng(7)


def mosaic(ch, y0, y1, slope=0.0, cell=0.034):
    """三角拼塊由下往上散開；slope 讓一側爬得比較高"""
    x0, x1, yb, _ = ch.m
    nx = round((x1 - x0) / cell)
    cx = (x1 - x0) / nx
    for j in range(int((y1 + abs(slope) * x1 - yb) / cell) + 1):
        for i in range(nx):
            x, y = x0 + i * cx, yb + j * cell
            q = [(x, y), (x + cx, y), (x + cx, y + cell), (x, y + cell)]
            tr = ((q[0], q[1], q[2]), (q[0], q[2], q[3])) if (i + j) % 2 else ((q[0], q[1], q[3]), (q[1], q[2], q[3]))
            for t in tr:
                mx, my = sum(p[0] for p in t) / 3, sum(p[1] for p in t) / 3
                p = float(1 - smoothstep(y0, y1, my - slope * mx))
                r = rngt.random()
                c = TEAL_D if r < p ** 3 * 0.55 else (TEAL if r < p ** 1.3 else (TEAL_L if r < p ** 0.8 else ((192, 210, 212) if r < p ** 0.5 else None)))
                if c and p > 0.02:
                    ch.fill(t, c)


for ch in (CF, CB, CL, CR):
    ch.rect(*ch.m, WHITE)
for ch, sl in ((CF, 0.55), (CB, -0.55)):                      # 角色左側爬得較高，前後相接
    mosaic(ch, 0.90, 1.17, sl)
    ch.fill([(-0.25, 1.50), (0.25, 1.50), (0.25, 1.375), (0.10, 1.405), (0, 1.432), (-0.10, 1.405), (-0.25, 1.375)], TEAL_D)    # 肩部色塊
    for sg in (1, -1):
        ch.fill([(sg * 0.25, 1.375), (sg * 0.10, 1.405), (0, 1.432), (0, 1.426), (sg * 0.10, 1.399), (sg * 0.25, 1.369)], AMBER)
    ch.rect(-0.25, 0.25, 0.84, 0.8625, TEAL_D)
CF.fill([(-0.075, 1.50), (0.075, 1.50), (0.0, 1.398)], SKIN)                                                     # 領口開襟
CF.rect(-0.0125, 0.0125, 1.322, 1.408, TEAL_D)
for y in (1.338, 1.368):
    CF.fill(circle(0, y, 0.0042, 8), AMBER)
CF.text('法爾孔', 0.165, 0.058, 0, 1.236, TEAL_D, font='msjhbd.ttc', spacing=1.08)
CF.fill([(-0.088, 1.194), (0.080, 1.194), (0.088, 1.187), (-0.080, 1.187)], AMBER)
bx, by = 0.110, 1.302                                         # 左胸葉片徽章＋一顆金星
CF.fill(circle(bx, by, 0.0285), TEAL_D)
CF.fill(circle(bx, by, 0.0250), WHITE)
for q in LEAF:
    CF.fill([(bx + x * 0.0225, by + y * 0.0225) for x, y in q], TEAL)
CF.fill(star_pts(bx, by + 0.043, 0.0120), GOLD)
CF.rect(-0.160, -0.116, 0.878, 0.904, BLACK)                  # 下擺小黑標
CF.rect(-0.152, -0.124, 0.8895, 0.8925, (220, 222, 222))
CB.text('法爾孔', 0.220, 0.078, 0, 1.262, TEAL_D, font='msjhbd.ttc', spacing=1.08)
for ch in (CL, CR):
    mosaic(ch, -0.200, -0.118, 0, 0.0287)
    ch.fill([(-0.215, 0.062), (0.215, 0.062), (0.215, -0.012), (0.075, -0.022), (0, -0.056), (-0.075, -0.022), (-0.215, -0.012)], TEAL_D)
    for sg in (1, -1):
        ch.fill([(sg * 0.215, -0.012), (sg * 0.075, -0.022), (0, -0.056), (0, -0.062), (sg * 0.075, -0.028), (sg * 0.215, -0.018)], AMBER)
    ch.text('法爾孔', 0.092, 0.032, 0, -0.093, TEAL_D, font='msjhbd.ttc', spacing=1.08)
    ch.rect(-0.215, 0.215, -0.212, -0.181, TEAL_D)            # 袖口滾邊
    ch.rect(-0.215, 0.215, -0.199, -0.191, AMBER)
JIMG = bpy.data.images.new('NikoJersey', TEXN, TEXN, alpha=False)
_px = CANVAS.reshape(TEXN, SS, TEXN, SS, 3).mean((1, 3))
JIMG.pixels.foreach_set(np.concatenate([_px, np.ones((TEXN, TEXN, 1), np.float32)], 2).ravel().astype(np.float32))
JIMG.update()
JIMG.pack()

# ============================================================ N_Body
body = Build('N_Body')
N_T = 28
#         z      半寬    前     後    收領下沉
TORSO = [(0.880, 0.170, 0.112, 0.120, 0), (0.846, 0.181, 0.121, 0.130, 0), (0.842, 0.189, 0.129, 0.137, 0),
         (0.862, 0.190, 0.130, 0.138, 0), (0.92, 0.184, 0.127, 0.133, 0), (0.985, 0.176, 0.121, 0.124, 0),
         (1.05, 0.170, 0.117, 0.116, 0), (1.11, 0.169, 0.118, 0.113, 0), (1.17, 0.173, 0.123, 0.115, 0),
         (1.23, 0.179, 0.129, 0.119, 0), (1.29, 0.183, 0.131, 0.122, 0), (1.34, 0.181, 0.126, 0.122, 0),
         (1.382, 0.168, 0.112, 0.116, 0), (1.416, 0.148, 0.094, 0.105, 0.002), (1.444, 0.114, 0.077, 0.092, 0.006),
         (1.465, 0.082, 0.063, 0.081, 0.013), (1.483, 0.071, 0.058, 0.074, 0.017), (1.483, 0.063, 0.051, 0.066, 0.017),
         (1.455, 0.058, 0.046, 0.060, 0.012)]


def torso_rings():
    rs = []
    for i, (z, hw, yf, yb, dip) in enumerate(TORSO):
        r = sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.35, 0, yb)
        a = 2 * np.pi * np.arange(N_T) / N_T
        front = np.clip(np.sin(a), 0, 1)
        r[:, 2] -= dip * front ** 2 * 1.4
        if 3 < i < 9:                                    # 腰部衣摺
            fr = a - np.pi / 2                           # 左右對稱
            amp = 0.0040 * np.cos(3 * fr + 0.0) * math.cos(i * 1.9) + 0.0030 * np.cos(5 * fr) * math.sin(i * 2.3)
            r[:, :2] *= (1 + amp / 0.14)[:, None]
        rs.append(r)
    return rs

RINGS_T = torso_rings()
TV, TF = tri_sym(*loft(RINGS_T))
_arc = []
for r_ in RINGS_T:                                            # 每圈沿弧長的 0..1 位置（前半、後半各自計算）
    d = np.linalg.norm(np.roll(r_, -1, 0) - r_, axis=1)
    h = N_T // 2
    _arc.append((np.concatenate([[0], np.cumsum(d[:h])]) / d[:h].sum(), np.concatenate([[0], np.cumsum(d[h:])]) / d[h:].sum()))


def torso_uv(f):
    if len(f) > 4 or max(f) >= N_T * 17:
        return [SWATCH] * len(f)
    js = [i % N_T for i in f]
    if max(js) - min(js) > N_T // 2:
        js = [j or N_T for j in js]
    back = min(js) >= N_T // 2
    out = []
    for i, j in zip(f, js):
        t = _arc[i // N_T][1][j - N_T // 2] if back else _arc[i // N_T][0][j]
        out.append((CB if back else CF).uv(0.25 - 0.5 * t, TV[i][2]))
    return out


body.add((TV, TF), lambda i, c: PURE if i < N_T * 32 else TEAL_D, w_torso, uv=torso_uv)
TT = bvh_of((TV, TF))
FRONT, BACK = (0, 1, 0), (0, -1, 0)


# 翻領：前方開口、領尖下垂、邊緣滾邊
def collar():
    rs = []
    for ph in list(np.radians([9, 17, 27, 40, 58, 80, 105, 130, 155, 180])) + [2 * math.pi - x for x in np.radians([155, 130, 105, 80, 58, 40, 27, 17, 9])]:
        s, c = math.sin(ph), math.cos(ph)
        fr = max(0, c)
        e = lambda rx, yf, yb: np.array([s * rx, -c * (yf if c > 0 else yb)])
        top = np.append(e(0.0755, 0.064, 0.080), 1.497 - 0.026 * fr ** 2)
        inn = np.append(e(0.0665, 0.055, 0.071), top[2] - 0.022)
        dg = min(math.degrees(ph), 360 - math.degrees(ph))
        k = np.interp(dg, [9, 17, 27, 40, 58, 180], [0.94, 1.12, 1.20, 1.08, 1.0, 1.0])
        out = e(0.108, 0.088, 0.108) * k
        if dg < 30:
            out[0] = math.copysign(np.interp(dg, [9, 17, 27], [0.020, 0.036, 0.055]), s)
        pts = []
        for q in (0.40, 0.84, 1.0):
            xy = lerp(top[:2], out, q)
            h = TT.ray_cast(Vector((xy[0], xy[1], 1.7)), Vector((0, 0, -1)))[0]
            pts.append(np.append(xy, max(h.z + 0.0075, lerp(top[2], h.z + 0.0075, min(1, q * 1.2)))))
        rs.append([inn, top] + pts + [pts[-1] - (0, 0, 0.006)])
    return loft(rs)


body.add(collar(), lambda i, c: AMBER if i < 6 * 18 and i % 6 in (3, 4) else TEAL, w_torso)

# 脖子
NECK = [(1.435, 0.018, 0.056), (1.465, 0.015, 0.053), (1.49, 0.012, 0.050), (1.515, 0.008, 0.049), (1.545, 0.004, 0.050), (1.57, 0.0, 0.050)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.02, 14, 2.1) for z, y, r in NECK]), SKIN, w_neck)

# 骨盆
PELV = [(0.96, 0.160, 0.100, 0.108), (0.90, 0.172, 0.108, 0.120), (0.85, 0.172, 0.106, 0.122), (0.805, 0.140, 0.092, 0.112),
        (0.772, 0.080, 0.070, 0.086), (0.756, 0.035, 0.040, 0.050)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 18, 2.4, 0, yb) for z, hw, yf, yb in PELV]), PANTS, w_pelvis, ao=0.12)
# 腿：寬鬆束口褲，摺痕用半徑起伏
N_L = 16
LEG = [(0.930, 0.070, 0.090), (0.885, 0.084, 0.103), (0.830, 0.090, 0.106), (0.770, 0.089, 0.102), (0.700, 0.086, 0.096),
       (0.630, 0.080, 0.089), (0.585, 0.079, 0.086), (0.545, 0.072, 0.081), (0.512, 0.071, 0.082), (0.480, 0.071, 0.084),
       (0.448, 0.066, 0.078), (0.415, 0.068, 0.076), (0.370, 0.071, 0.080), (0.320, 0.065, 0.077), (0.285, 0.069, 0.078),
       (0.245, 0.063, 0.071), (0.222, 0.066, 0.072), (0.203, 0.056, 0.061), (0.196, 0.045, 0.050), (0.158, 0.043, 0.048), (0.156, 0.034, 0.038)]


def leg_c(z):
    x = np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[0], KNEE[0], HIP[0]])
    y = np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[1], KNEE[1], HIP[1]])
    if 0.15 < z < 0.45:
        y += 0.012 * math.sin((z - 0.15) / 0.30 * math.pi)       # 小腿肚
    return np.array([x, y, z])


def leg_rings():
    rs = []
    for i, (z, rx, ry) in enumerate(LEG):
        a = 2 * np.pi * np.arange(N_L) / N_L
        r = sring(leg_c(z), (1, 0, 0), (0, -1, 0), rx, ry, N_L, 2.2)
        if 3 < i < 17:
            k = 0.035 * np.sin(2 * a + i * 2.4) + 0.02 * np.sin(3 * a - i * 1.3)
            c = leg_c(z)
            r = c + (r - c) * (1 + k)[:, None]
            r[:, 2] = z + 0.008 * np.sin(2 * a + i * 1.7)
        rs.append(r)
    return rs


LV, LF = tri_sym(*loft(leg_rings()))
body.add((LV, LF), lambda i, c: PANTS_D if i // N_L >= 34 else PANTS, w_leg, mirror=True, ao=0.6)
LT = bvh_of((LV, LF))
# 右大腿小葉片徽章（只放右腿）
for q in LEAF:
    body.add(decal(LT, [(0.112 - x * 0.024, 0.745 + y * 0.028) for x, y in q], [tuple(range(len(q)))], FRONT, 0.0030, 0.03, 0.03), (40, 160, 164), w_leg, mirror='only', fix=False, ao=0.3)
# 腳踝
body.add(loft([sring((ANK[0], ANK[1] - 0.002, z), (1, 0, 0), (0, -1, 0), 0.030, 0.034, 10) for z in (0.175, 0.13, 0.085)]), SKIN, w_leg, mirror=True)
# 球鞋：沿腳長方向放樣
ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())


def foot(P):
    return np.asarray(P) @ ZS.T + (ANK[0], ANK[1], 0)


#         y      半寬    底     頂
SHOE_S = [(0.094, 0.026, 0.032, 0.084), (0.080, 0.041, 0.026, 0.122), (0.045, 0.047, 0.024, 0.126), (0.005, 0.048, 0.024, 0.120),
          (-0.030, 0.049, 0.024, 0.134), (-0.060, 0.051, 0.024, 0.117), (-0.095, 0.055, 0.024, 0.097), (-0.135, 0.058, 0.024, 0.082),
          (-0.172, 0.054, 0.024, 0.073), (-0.200, 0.043, 0.026, 0.063), (-0.217, 0.026, 0.030, 0.052)]
N_S = 12


def shoe_col(i, c):
    row, j = divmod(i, N_S)
    a = (j + 0.5) / N_S * 2 * math.pi            # 0=外側, 90=上
    top = math.sin(a)
    if i >= N_S * 10:
        return TEAL
    if row >= 8:
        return TEAL
    if row == 7:
        return SHOE if top > 0.75 else TEAL
    if row in (5, 6):
        return SHOE if top > 0.55 else (TEAL if top > 0.0 else TEAL_D)
    if row == 4:
        return SHOE if top > 0.6 else TEAL
    if row in (2, 3):
        return SHOE if top > 0.35 else (TEAL if row == 3 else SHOE)
    return TEAL if row == 0 and top > 0.3 else (SHOE if top > 0.2 else TEAL_D)


def shoe():
    rs = []
    for y, hw, z0, z1 in SHOE_S:
        r = sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, N_S, 2.5)
        k = np.clip((r[:, 2] - 0.05) / 0.07, 0, 1)                 # 上緣內收
        r[:, 0] *= 1 - 0.30 * k
        rs.append(r)
    V, F = loft(rs)
    return foot(V), F


body.add(shoe(), shoe_col, 'foot_L', mirror=True)


def sole():
    rs = []
    for z, g in ((0.0, 0.001), (0.013, 0.005), (0.028, 0.006), (0.041, 0.002)):
        o = []
        ys = [(y, hw) for y, hw, *_ in SHOE_S]
        side = [(hw + g, y) for y, hw in ys]
        pts = [(0, 0.098 + g)] + side + [(0, -0.222 - g)] + [(-x, y) for x, y in side[::-1]]
        for x, y in pts:
            lift = 0.013 * (1 - smoothstep(-0.22, -0.13, y)) + 0.005 * smoothstep(0.03, 0.09, y)
            o.append((x, y, z + (lift if z < 0.01 else lift * 0.7)))
        rs.append(o)
    V, F = loft(rs)
    return foot(V), F


n_so = 2 * len(SHOE_S) + 2
body.add(sole(), lambda i, c: TEAL if i // n_so == 0 or c[1] < ANK[1] - 0.165 else SOLE, 'foot_L', mirror=True)
for y, z in ((-0.052, 0.1235), (-0.074, 0.1115), (-0.096, 0.0995)):              # 鞋帶
    V, F = box((0, y, z), (0.058, 0.011, 0.008), rot=R(x=28))
    body.add((foot(V), F), GUN_D, 'foot_L', mirror=True)
V, F = box((0, -0.030, 0.140), (0.046, 0.013, 0.050), 0.004, rot=R(x=-30))     # 鞋舌
body.add((foot(V), F), SHOE, 'foot_L', mirror=True)
V, F = box((0, -0.0355, 0.1435), (0.018, 0.006, 0.020), rot=R(x=-30))
body.add((foot(V), F), TEAL, 'foot_L', mirror=True)

# ============================================================ N_Arms
arms_b = Build('N_Arms')


def arm_ring(s, r, n=12, flat=1.0, p=2.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n, p)


SLV = [(-0.060, 0.022), (-0.045, 0.045), (-0.020, 0.063), (0.015, 0.0705), (0.055, 0.0705), (0.100, 0.0685), (0.145, 0.067), (0.181, 0.069),
       (0.183, 0.0705), (0.2095, 0.0705), (0.2085, 0.0600), (0.170, 0.052)]
sv = []
for i, (s, r) in enumerate(SLV):
    q = arm_ring(s, r, 16, 1.0)
    if 4 <= i <= 6:
        a = 2 * np.pi * np.arange(16) / 16
        c = S + AD * s
        q = c + (q - c) * (1 + 0.028 * np.sin(3 * a + i * 2))[:, None]
    sv.append(q)
SV, SF = tri_sym(*loft(sv))


def sleeve_uv(ch, sg):
    """外側為圖中央；左袖圖右＝背面、右袖圖右＝正面，字才不會反"""
    def f_(f):
        if len(f) > 4 or max(f) >= 16 * 10:
            return [SWATCH] * len(f)
        js = [(i % 16 - 4) % 16 for i in f]
        if max(js) - min(js) > 8:
            js = [j or 16 for j in js]
        return [ch.uv(sg * (j - 8) / 16 * 0.43, -SLV[i // 16][0]) for i, j in zip(f, js)]
    return f_


arms_b.add((SV, SF), lambda i, c: PURE if i < 32 * 9 else TEAL_D, w_arm, mirror=True, uv=sleeve_uv(CL, -1), uvm=sleeve_uv(CR, 1))
ARM = [(0.060, 0.044), (0.130, 0.046), (0.190, 0.044), (0.230, 0.0415), (0.255, 0.0405), (0.275, 0.0405), (0.295, 0.0415), (0.320, 0.0435),
       (0.360, 0.0435), (0.410, 0.0390), (0.450, 0.0335), (0.480, 0.0300), (0.505, 0.0280), (0.527, 0.0268), (0.540, 0.0225)]
arms_b.add(loft([arm_ring(s, r, 12, 1.0 if s < 0.4 else 1.06) for s, r in ARM]), SKIN, w_arm, mirror=True)


def pring(u, v0, v1, th, w0=0.0, n=12, p=2.7):
    return sring(hand_pt(u, (v0 + v1) / 2, w0), AT, AN, (v1 - v0) / 2, th / 2, n, p)


PALM = [(-0.016, -0.025, 0.025, 0.044, 0), (0.012, -0.031, 0.032, 0.043, 0.001), (0.036, -0.040, 0.041, 0.042, 0.002), (0.062, -0.045, 0.045, 0.039, 0.001),
        (0.086, -0.047, 0.046, 0.034, -0.001), (0.099, -0.046, 0.045, 0.028, -0.003), (0.106, -0.042, 0.041, 0.019, -0.004)]
arms_b.add(loft([pring(*r) for r in PALM]), SKIN, w_arm, mirror=True)


def finger(v, vt, r, kn, jt, tip, wf, w0=-0.004):
    rows = [(kn - 0.020, r * 1.00), (kn, r * 1.10), (kn + 0.016, r * 1.02), (jt - 0.011, r * 0.98), (jt, r * 1.04), (jt + 0.011, r * 0.97),
            (tip - 0.016, r * 0.92), (tip - 0.005, r * 0.72), (tip, r * 0.32)]
    rs = []
    for u, q in rows:
        k = max(0.0, (u - kn) / (tip - kn))
        rs.append(sring(hand_pt(u, v + (vt - v) * k, w0 + 0.002 * k), AT, AN, q, q * 1.02, 6, ph=0.3))
    arms_b.add(loft(rs), SKIN, wf, mirror=True)


finger(0.0345, 0.0255, 0.0116, KN_A, J_A, 0.206, w_finger('fingerA', KN_A, J_A))
finger(0.0115, 0.0035, 0.0120, KN_A, J_A, 0.217, w_finger('fingerA', KN_A, J_A))
finger(-0.0120, -0.0145, 0.0115, KN_B, J_B, 0.198, w_finger('fingerB', KN_B, J_B))
finger(-0.0345, -0.0365, 0.0102, KN_B, J_B, 0.178, w_finger('fingerB', KN_B, J_B))


def thumb():
    a, b = hand_pt(*TH1), hand_pt(*TH2)
    d = (b - a) / np.linalg.norm(b - a)
    ln = np.linalg.norm(b - a)
    s = np.cross(d, AN)
    s /= np.linalg.norm(s)
    n = np.cross(s, d)
    rows = [(-0.016, 0.014), (0.0, 0.0160), (0.018, 0.0148), (ln, 0.0130), (ln + 0.012, 0.0125), (ln + 0.026, 0.0110), (ln + 0.035, 0.0080), (ln + 0.039, 0.0035)]

    def wt(P):
        u = (P - a) @ d
        k1 = smoothstep(-0.012, 0.010, u)
        k2 = smoothstep(ln - 0.010, ln + 0.010, u)
        return {'hand_L': 1 - k1, 'thumb1_L': k1 * (1 - k2), 'thumb2_L': k1 * k2}
    arms_b.add(loft([sring(a + d * u, s, n, r, r, 7) for u, r in rows]), SKIN, wt, mirror=True)


thumb()

# ---- 右手腕：黑金圓盤計時錶＋細金鍊黑墜手鍊（左手腕什麼都沒有）
WS = 0.478                                                    # 錶在手臂上的位置
wa = lambda VF, col, **k: arms_b.add(VF, col, 'forearm_L', mirror='only', ao=0.35, **k)
wa(loft([arm_ring(s, r, 14, 1.06) for s, r in ((WS - 0.0105, 0.0290), (WS - 0.0100, 0.0338), (WS + 0.0100, 0.0328), (WS + 0.0105, 0.0280))]), BLACK)
DC = S + AD * WS - AN * 0.0315                                # 錶盤底（手背側）
wa(cyl(DC, -AN, [(0.0, 0.0195), (0.002, 0.0225), (0.0075, 0.0225), (0.0100, 0.0200), (0.0092, 0.0180)], 18, up=AT),
   lambda i, c: GOLD if i < 18 * 4 else (18, 18, 22), smooth=False)


def disc(c, r, col, n=8, h=0.0008):
    wa(cyl(c, -AN, [(0, r), (h, r)], n, up=AT), col, smooth=False)


DT = DC - AN * 0.0093
for ang in (90, 210, 330):                                    # 三個計時小盤
    q = DT + (AT * math.sin(math.radians(ang)) + AD * math.cos(math.radians(ang))) * 0.0088
    disc(q, 0.0046, GOLD)
    disc(q - AN * 0.0006, 0.0034, (40, 38, 40))
for i in range(12):
    a = math.radians(i * 30)
    d = AT * math.sin(a) + AD * math.cos(a)
    e = np.cross(d, AN)
    q = DT - AN * 0.0004 + d * 0.0156
    wa(face_to(np.array([q + d * 0.0016 + e * 0.0007, q + d * 0.0016 - e * 0.0007, q - d * 0.0016 - e * 0.0007, q - d * 0.0016 + e * 0.0007]), [(0, 1, 2, 3)], -AN), GOLD, fix=False)
for a, ln in ((300, 0.009), (60, 0.013)):                     # 指針
    d = AT * math.cos(math.radians(a)) - AD * math.sin(math.radians(a))
    e = np.cross(d, AN)
    q = DT - AN * 0.0020
    wa(face_to(np.array([q + e * 0.0009, q + d * ln, q - e * 0.0009, q - d * 0.002]), [(0, 1, 2, 3)], -AN), (250, 226, 150), fix=False)
for dv in (-0.006, 0.0, 0.006):                               # 錶冠與按鈕
    wa(cyl(DC - AN * 0.005 + AD * (0.0215 - abs(dv) * 0.12) + AT * dv, AD, [(0, 0.0016), (0.0032, 0.0016)], 6), GOLD)
BS = 0.5135                                                   # 手鍊
arms_b.add(loft([arm_ring(s, r, 16, 1.06) for s, r in ((BS - 0.0012, 0.0280), (BS - 0.0012, 0.0296), (BS + 0.0012, 0.0294), (BS + 0.0012, 0.0278))]), GOLD, w_arm, mirror='only', ao=0.2)
for ang in (0, 62, -62):                                      # 四瓣小墜：四個黑色小菱片
    d = -AN * math.cos(math.radians(ang)) + AT * math.sin(math.radians(ang))
    c0 = S + AD * BS + d * (0.0290 if ang == 0 else 0.0300)
    tn = np.cross(d, AD)
    for r_, h_, col in ((0.0046, 0.0014, GOLD), (0.0035, 0.0022, (16, 16, 20))):
        for u_, v_ in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            arms_b.add(cyl(c0 + (AD * u_ + tn * v_) * 0.0044, d, [(0, r_), (h_, r_)], 4, up=AD), col, w_arm, mirror='only', smooth=False, ao=0.2)

# ============================================================ K_Head
head = Build('N_Head')
CHIN, H_SC = 1.492, 1.057


def head_xf(V):
    V = np.asarray(V, float)
    return (V - (0, 0, CHIN)) * H_SC + (0, 0, 1.500)


head.xf = head_xf
N_H = 26
#        z      半寬    前      後     指數
HEAD = [(1.492, 0.020, 0.090, -0.052, 2.0), (1.497, 0.033, 0.1035, -0.034, 2.2), (1.510, 0.047, 0.1090, -0.012, 2.3), (1.524, 0.057, 0.1090, 0.016, 2.35),
        (1.538, 0.0655, 0.1060, 0.044, 2.35), (1.553, 0.073, 0.1080, 0.066, 2.35), (1.580, 0.082, 0.1050, 0.088, 2.35), (1.608, 0.0875, 0.1030, 0.100, 2.35),
        (1.636, 0.0910, 0.1005, 0.106, 2.35), (1.660, 0.0920, 0.1035, 0.109, 2.35), (1.684, 0.0890, 0.0985, 0.107, 2.3), (1.704, 0.081, 0.088, 0.099, 2.3), (1.722, 0.063, 0.068, 0.078, 2.2),
        (1.733, 0.036, 0.040, 0.046, 2.0)]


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


head.add((HV, HF), None, 'head', vcol=face_tone(HV))
FT = bvh_of((HV, HF))

# 鼻子
nz = np.array([(0, -0.099, 1.650), (0, -0.114, 1.622), (0, -0.1335, 1.593), (0, -0.124, 1.584), (0, -0.100, 1.579),
               (0.0085, -0.098, 1.640), (0.0115, -0.100, 1.616), (0.0125, -0.119, 1.592), (0.0175, -0.100, 1.588),
               (-0.0085, -0.098, 1.640), (-0.0115, -0.100, 1.616), (-0.0125, -0.119, 1.592), (-0.0175, -0.100, 1.588)])
nf = [(0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 7), (3, 4, 8, 7), (6, 7, 8)]
nf += [tuple({5: 9, 6: 10, 7: 11, 8: 12}.get(i, i) for i in f)[::-1] for f in nf]
nf = face_to(nz, nf, (0, -1, 0))[1]
nv = [SKIN, (244, 200, 164), (246, 200, 166), SKIN_D, SKIN_D] + [SKIN, SKIN, (228, 172, 136), (222, 164, 128)] * 2
head.add((nz, nf), None, 'head', fix=False, vcol=nv)


def fdecal(pts, off, col, mirror=True):
    head.add(decal(FT, pts, [tuple(range(len(pts)))], FRONT, off, 0.02, 0.02), col, 'head', mirror=mirror, fix=False)


EX, EZ = 0.0375, 1.6365
fdecal([(EX + x * 0.92, EZ + z) for x, z in ((-0.0175, -0.0032), (-0.010, 0.0034), (0.002, 0.0050), (0.012, 0.0044), (0.0190, 0.0012), (0.011, -0.0046), (-0.002, -0.0056), (-0.012, -0.0050))],
       0.0010, (240, 236, 232))
fdecal([(EX + 0.0005 + 0.0060 * math.cos(a), EZ - 0.0004 + min(0.0046, 0.0060 * math.sin(a))) for a in np.linspace(0, 2 * math.pi, 11)[:-1]], 0.0016, (84, 108, 124))
fdecal([(EX + 0.0005 + 0.0030 * math.cos(a), EZ - 0.0002 + 0.0030 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 8)[:-1]], 0.0021, (26, 22, 22))
fdecal([(EX - 0.0014 + 0.0014 * math.cos(a), EZ + 0.0018 + 0.0013 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 7)[:-1]], 0.0027, (255, 255, 255))
head.add(ribbon(FT, [(EX - 0.0180, 0, EZ - 0.0032), (EX - 0.010, 0, EZ + 0.0036), (EX + 0.002, 0, EZ + 0.0055), (EX + 0.012, 0, EZ + 0.0048), (EX + 0.0195, 0, EZ + 0.0010)],
                FRONT, lambda t: 0.0022 + 0.0016 * math.sin(math.pi * min(1, t * 0.8 + 0.1)), 0.0024, 0.02, False), (62, 42, 32), 'head', mirror=True, fix=False)
head.add(ribbon(FT, [(EX - 0.0215, 0, 1.6585), (EX - 0.004, 0, 1.6622), (EX + 0.010, 0, 1.6632), (EX + 0.026, 0, 1.6570)], FRONT, lambda t: 0.0086 - 0.0046 * t ** 2, 0.0024, 0.012, False),
         HAIR_D, 'head', mirror=True, fix=False)
# 平穩的嘴
head.add(ribbon(FT, [(-0.0215, 0, 1.5470), (-0.010, 0, 1.5478), (0.0, 0, 1.5474), (0.010, 0, 1.5478), (0.0215, 0, 1.5470)], FRONT,
                lambda t: 0.0014 + 0.0014 * math.sin(math.pi * t), 0.0024, 0.012, False), (126, 66, 58), 'head', fix=False)
fdecal([(-0.014, 1.5464), (0.0, 1.5458), (0.014, 1.5464), (0.008, 1.5400), (-0.008, 1.5400)], 0.0015, (214, 146, 126), False)


# 落腮鬍：沿臉部截面往外長的薄殼，邊緣貼回皮膚
HA = np.array(HEAD)


def skull(z, a, off=0.0):
    zc = np.clip(z, HA[0, 0], HA[-1, 0])
    hw, yf, yb, p = [np.interp(zc, HA[:, 0], HA[:, k]) for k in (1, 2, 3, 4)]
    ca, sa = math.cos(a), math.sin(a)
    yc = max(0.0, -yb)
    return np.array([math.copysign(abs(ca) ** (2 / p), ca) * (hw + off), -yc - abs(sa) ** (2 / p) * (yf - yc + off), z])


BT = np.array([(0, 1.5355), (9, 1.5355), (15, 1.540), (20, 1.553), (27, 1.5625), (38, 1.564), (52, 1.572), (64, 1.592), (73, 1.622), (79, 1.650), (90, 1.652)])
BL = np.array([(0, 1.489), (40, 1.489), (62, 1.494), (76, 1.508), (90, 1.530)])


def beard():
    al = np.linspace(-88, 88, 37)
    rows, vc = [], []
    for k, off in ((0.0, -0.002), (0.0, 0.0050), (0.14, 0.0085), (0.32, 0.0085), (0.62, 0.0058), (0.90, 0.0032), (1.0, -0.0008)):
        r = []
        for i, d in enumerate(al):
            lo, hi = np.interp(abs(d), BL[:, 0], BL[:, 1]), np.interp(abs(d), BT[:, 0], BT[:, 1])
            edge = 0 < i < 36
            r.append(skull(lerp(lo, hi, k) - (0.003 if k == 0 and off > 0 else 0), math.radians(90 - d), off if edge else -0.002))
            n = 9 * math.sin(i * 2.7 + k * 9)
            side = smoothstep(58, 84, abs(d)) * 0.25 + (0.30 if k == 1.0 else 0)
            vc.append((np.array(BEARD) + n) * (1 - side) + np.array(SKIN_D) * side)
        rows.append(r)
    V, F = loft(rows, False, False, closed=False)
    out = []
    for f in F:
        c = V[list(f)].mean(0)
        out += face_to(V, [f], c - (0, -0.03, c[2] + 0.012))[1]
    head.add((V, out), None, 'head', fix=False, vcol=vc, ao=0.7)


beard()
# 八字鬍：人中往兩側下彎，尾端接到落腮鬍
for sg in (1, -1):
    head.add(ribbon(FT, [(0, 0, 1.5605), (sg * 0.010, 0, 1.5600), (sg * 0.020, 0, 1.5550), (sg * 0.0275, 0, 1.5450), (sg * 0.0290, 0, 1.5340)], FRONT,
                    lambda t: 0.0085 + 0.0030 * math.sin(math.pi * t), 0.0046, 0.008), tuple(np.array(BEARD) - 8), 'head', fix=False, ao=0.6)

# 耳朵
EC = np.array([0.0915, 0.014, 1.618])
e_out = np.array([0.94, 0.30, 0.0])
e_out /= np.linalg.norm(e_out)
e_y = np.array([-0.30, 0.94, 0.0])
e_y /= np.linalg.norm(e_y)
e_z = np.array([0.0, 0.14, 0.99])


def ear_ring(o, ry, rz, dz=0.0):
    a = 2 * np.pi * np.arange(12) / 12
    k = 1 - 0.25 * np.clip(-np.sin(a), 0, 1)
    return EC + e_out * o + (np.cos(a) * ry * k)[:, None] * e_y + ((np.sin(a) * rz) + dz)[:, None] * e_z


head.add(loft([ear_ring(-0.010, 0.012, 0.022), ear_ring(0.008, 0.0175, 0.030), ear_ring(0.0135, 0.0165, 0.0285), ear_ring(0.0125, 0.0115, 0.0215), ear_ring(0.0065, 0.007, 0.014)]),
         lambda i, c: SKIN if i // 12 < 2 else (SKIN_D if i // 12 == 2 else (176, 112, 88)), 'head', mirror=True)

# 頭髮：兩側短、頂部有份量；中分後往兩側與後方梳
N_R = 34
HL = np.array([(0, 1.700), (12, 1.705), (28, 1.702), (44, 1.690), (56, 1.668), (66, 1.652), (74, 1.632), (84, 1.624), (91, 1.638), (104, 1.652), (117, 1.640),
               (130, 1.592), (150, 1.562), (180, 1.554)])
HAIR_P = np.array([(1.545, 0.070, 0.100, 0.073), (1.575, 0.085, 0.104, 0.098), (1.61, 0.0930, 0.107, 0.112), (1.65, 0.0985, 0.109, 0.121), (1.682, 0.1000, 0.111, 0.124),
                   (1.706, 0.0960, 0.111, 0.120), (1.727, 0.0850, 0.103, 0.109), (1.746, 0.0650, 0.084, 0.088), (1.758, 0.0400, 0.056, 0.058)])


def hair_pt(z, a, grow=0.0):
    hw, yf, yb = [np.interp(z, HAIR_P[:, 0], HAIR_P[:, k]) + grow for k in (1, 2, 3)]
    p = 2.4
    c, s = math.sin(a), math.cos(a)
    return np.array([np.sign(c) * abs(c) ** (2 / p) * hw, -(abs(s) ** (2 / p)) * yf if s > 0 else abs(s) ** (2 / p) * yb, z])


cols_a = [2 * math.pi * j / N_R for j in range(N_R)]
adeg = [abs((math.degrees(a) + 180) % 360 - 180) for a in cols_a]
hl = [np.interp(d, HL[:, 0], HL[:, 1]) for d in adeg]
rows_h, vc_h = [], []
for u in (-1, 0, 0.35, 0.72):
    r = []
    for j, a in enumerate(cols_a):
        z = lerp(hl[j], 1.712, max(0, u))
        r.append(hair_pt(z, a, -0.012 if u < 0 else (0.0 if u == 0 else 0.002 * (1 if j % 2 else -1))))
        k = (1 - smoothstep(0.0, 0.05, z - hl[j])) * smoothstep(46, 62, adeg[j]) * 0.45
        vc_h.append(np.array(HAIR_D) * (1 - k) + np.array(SKIN_D) * k + (8 if j % 2 else 0))
    rows_h.append(np.array(r))
for z in (1.727, 1.746, 1.758):
    rows_h.append(np.array([hair_pt(z, a) for a in cols_a]))
    vc_h += [np.array(HAIR_D) + (8 if j % 2 else 0) for j in range(N_R)]
HRV, HRF = loft(rows_h, cap0=False, cap1=True)
head.add((HRV, HRF), None, 'head', smooth=False, vcol=vc_h)


def lock(pts, w, t, col):
    """一束頭髮：扁平、頭粗尾尖的帶狀管"""
    P = [np.array(p, float) for p in pts]
    Q = [P[0], *[(P[i] * 0.25 + P[i + 1] * 0.75 if j else P[i] * 0.75 + P[i + 1] * 0.25) for i in range(len(P) - 1) for j in (0, 1)], P[-1]]
    n = len(Q)
    prof = np.interp(np.linspace(0, 1, n), [0, 0.2, 0.65, 0.9, 1], [0.65, 1.0, 0.95, 0.55, 0.12])
    rs = []
    for i, q in enumerate(Q):
        d = Q[min(i + 1, n - 1)] - Q[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        o = q - np.array([0, -0.004, 1.655])                  # 離頭心方向 = 髮束厚度方向
        o -= d * (o @ d)
        o /= np.linalg.norm(o)
        rs.append(sring(q, np.cross(d, o), o, w * prof[i], t * prof[i], 6, 2.0))
    head.add(loft(rs), lambda i, c: tuple(np.array(col) + (10 if i % 6 in (1, 2) else -8 if i % 6 in (4, 5) else 0)), 'head', smooth=False, ao=0.75)


#        起點 y,  起點 z,  外側 y, 尾端 y, 尾端 z
LOCKS = [(-0.094, 1.722, -0.104, -0.042, 1.672), (-0.074, 1.742, -0.082, -0.012, 1.668), (-0.048, 1.756, -0.052, 0.022, 1.668), (-0.018, 1.763, -0.018, 0.054, 1.664),
         (0.016, 1.763, 0.022, 0.084, 1.656), (0.048, 1.754, 0.060, 0.108, 1.640)]
for i, (y0, z0, y1, y2, z2) in enumerate(LOCKS):
    for sg in (1, -1):
        j = 0.003 * math.sin(i * 3 + sg)
        ex = 0.100 if i < 4 else (0.086 if i == 4 else 0.056)
        lock([(sg * 0.003, y0, z0), (sg * 0.030, y1 - 0.004, z0 + 0.020 + j), (sg * 0.070, lerp(y1, y2, 0.35), z0 + 0.004 - 0.004 * i + j), (sg * (ex + 0.002), lerp(y1, y2, 0.75), lerp(z0, z2, 0.55)), (sg * ex, y2, z2 + j)],
             0.0205, 0.0105, np.array(HAIR) + (12 if i % 2 else 0))
for x, w, z in ((0.030, 0.021, 1.646), (-0.030, 0.021, 1.650), (0.0, 0.024, 1.638)):                       # 後腦往下梳的三束
    lock([(x * 0.3, 0.036, 1.766), (x * 0.9, 0.088, 1.758), (x * 1.1, 0.124, 1.706), (x, 0.124, z)], w, 0.0105, np.array(HAIR) + (0 if x else 10))

# ------------------------------------------------------------ 身高位移：之後的常數都在成品座標
_up = np.array([0, 0, DZ])
S, E, W, HIP = S + _up, E + _up, W + _up, HIP + _up
KNEE = warp(KNEE)
EYE = EYE + Vector((0, 0, DZ))
GUN0 = GUN0 + Vector((0, 0, DZ))
SGN = {'_L': 1, '_R': -1}


def V3(*a):
    return Vector(a)


def side_vec(v, sd):
    return Vector((float(v[0]) * SGN[sd], float(v[1]), float(v[2])))


def anchor(c, f, n, u=0.066, w=0.021):
    """手在槍上的位置（槍 rest 座標）：接觸點、手指方向、掌心方向"""
    f = Vector(f).normalized()
    n = Vector(n)
    n = (n - f * n.dot(f)).normalized()
    return GUN0 + Vector(c) - f * u - n * w, f, n


BORE, MUZ_F, SIGHT_Z = 0.040, 0.610, 0.098
gn = V3(0.88, -0.47, 0)
GRIP_R = anchor(V3(0, 0.022, -0.046) - gn * 0.019, (-0.47, -0.84, -0.24), gn, 0.064, 0.020)
GRIP_L = anchor((0.004, -0.300, 0.007), (-0.80, -0.58, 0.10), (0.10, 0, 1), 0.066, 0.021)
GRIP_MAG = anchor((0.0, -0.150, -0.080), (-0.80, 0.10, 0.25), (0.1, 1, 0.35), 0.066, 0.021)      # 握彈匣
GRIP_BOLT = anchor((-0.026, -0.120, 0.074), (-0.85, 0.25, -0.35), (-0.25, 0, -1), 0.110, 0.021)     # 越過機匣拉槍機
_pn = V3(-0.90, -0.40, 0.16)
GRIP_P = anchor(V3(0, 0.006, -0.062) - _pn * 0.036, (0.30, -0.86, -0.40), _pn, 0.064, 0.020)        # 左手包覆右手

# ============================================================ N_AK（局部座標：f 前, z 上）
gun = Build('N_AK')


def G_add(VF, col, **k):
    gun.add((np.asarray(VF[0], float) + np.array(GUN0), VF[1]), col, 'weapon', **k)


fwd3 = (0, -1, 0)
G_add(plate([(-0.066, 0.006), (-0.066, 0.050), (0.205, 0.050), (0.205, 0.004), (0.060, 0.000)], -0.0190, 0.0190, 0.004), GUN)                       # 機匣
G_add(plate([(-0.062, 0.049), (-0.052, 0.068), (0.150, 0.074), (0.188, 0.070), (0.190, 0.049)], -0.0165, 0.0165, 0.007), GUN_D)                     # 上蓋
for f in (0.020, 0.055, 0.090, 0.125):
    G_add(box((0, -f, 0.0725), (0.026, 0.006, 0.005), 0.001), GUN)
G_add(plate([(-0.060, 0.044), (-0.130, 0.040), (-0.300, 0.030), (-0.306, -0.082), (-0.290, -0.086), (-0.150, -0.014), (-0.060, 0.010)], -0.0185, 0.0185, 0.007), WOOD)  # 槍托
G_add(plate([(-0.298, 0.034), (-0.308, 0.032), (-0.314, -0.084), (-0.300, -0.092)], -0.0195, 0.0195, 0.002), GUN_D)
G_add(plate([(0.012, 0.004), (0.006, -0.040), (-0.016, -0.112), (-0.056, -0.106), (-0.046, -0.052), (-0.050, 0.006)], -0.0170, 0.0170, 0.006), WOOD_D)                    # 握把
G_add(tube([(0, -f, z) for f, z in ((0.004, -0.036), (0.030, -0.044), (0.058, -0.040), (0.068, -0.016), (0.068, 0.004))], 0.0036, 5, up=(1, 0, 0), flat=1.8), GUN_D)
G_add(plate([(0.034, 0.004), (0.026, -0.012), (0.030, -0.030), (0.036, -0.030), (0.034, -0.012), (0.042, 0.004)], -0.0032, 0.0032, 0), GUN_L)
# 彎彈匣：沿圓弧放樣，外加補強肋
mg = []
for i, k in enumerate(np.linspace(0, 1, 7)):
    a = k * 0.72
    c = np.array([0.105 + 0.235 * (1 - math.cos(a)) * 1.25, 0.006 - 0.235 * math.sin(a)])
    ex = np.array([math.cos(a), math.sin(a)])                   # 彈匣前後方向
    hw = 0.0350 - 0.003 * k
    P2 = [c - ex * hw, c + ex * hw]
    mg.append([(x, -p[0], p[1]) for p, xs in ((P2[0], (-0.0125, 0.0125)), (P2[1], (0.0145, -0.0145))) for x in xs])
G_add(loft(mg), lambda i, c: GUN_D if i % 2 else GUN)
for k in (0.35, 0.62, 0.90):
    a = k * 0.72
    c = np.array([0.105 + 0.235 * (1 - math.cos(a)) * 1.25, 0.006 - 0.235 * math.sin(a)])
    G_add(box((0, -c[0], c[1]), (0.0325, 0.050, 0.006), 0.001, rot=R(x=-math.degrees(a))), GUN_L)
# 護木、導氣管
G_add(loft([sring((0, -f, z), (1, 0, 0), (0, 0, 1), rx, rz, 8, 2.8, np.pi / 8) for f, z, rx, rz in ((0.206, 0.029, 0.021, 0.019), (0.216, 0.028, 0.0255, 0.0225), (0.300, 0.028, 0.0275, 0.0225), (0.380, 0.030, 0.0235, 0.0195), (0.388, 0.031, 0.018, 0.015))]), WOOD)
G_add(loft([sring((0, -f, 0.066), (1, 0, 0), (0, 0, 1), rx, rz, 8, 2.4, np.pi / 8) for f, rx, rz in ((0.222, 0.014, 0.012), (0.228, 0.0185, 0.0165), (0.360, 0.0165, 0.0145), (0.366, 0.012, 0.011))]), WOOD_D)
G_add(box((0, -0.392, 0.045), (0.036, 0.012, 0.048), 0.003), GUN)
G_add(cyl((0, 0, 0.066), fwd3, [(0.360, 0.0095), (0.470, 0.0095), (0.474, 0.006)], 8), GUN_D)
G_add(plate([(0.462, 0.030), (0.470, 0.076), (0.486, 0.072), (0.500, 0.030)], -0.0110, 0.0110, 0.002), GUN)                                         # 導氣座
G_add(cyl((0, 0, BORE), fwd3, [(0.380, 0.0100), (0.575, 0.0092)], 9), GUN_D)
G_add(cyl((0, 0, 0.018), fwd3, [(0.385, 0.0032), (0.560, 0.0032)], 5), GUN_L)                                                                       # 通條
G_add(plate([(0.536, 0.026), (0.540, 0.074), (0.552, 0.090), (0.560, 0.090), (0.566, 0.026)], -0.0090, 0.0090, 0.002), GUN)                         # 準星座
G_add(box((0, -0.552, 0.096), (0.0030, 0.004, 0.018)), GUN_D)
for sx in (1, -1):
    G_add(box((sx * 0.0085, -0.552, 0.097), (0.0025, 0.012, 0.018)), GUN)
    G_add(box((sx * 0.0070, -0.208, 0.0925), (0.0070, 0.008, 0.013)), GUN_D)                                                                        # 後照門
G_add(plate([(0.186, 0.052), (0.190, 0.084), (0.236, 0.082), (0.240, 0.070)], -0.0130, 0.0130, 0.002), GUN)
G_add(cyl((0, 0, BORE), fwd3, [(0.570, 0.0100), (0.572, 0.0135), (MUZ_F - 0.010, 0.0135), (MUZ_F, 0.0115), (MUZ_F, 0.0060), (0.585, 0.005)], 10),
      lambda i, c: GUN if i // 10 < 3 else (12, 12, 14))
# 右側（-X）：拉柄、保險片、拋殼口
G_add(plate([(0.070, 0.050), (0.074, 0.064), (0.150, 0.066), (0.150, 0.050)], -0.0200, -0.0120, 0.001), GUN_L)
G_add(cyl((-0.016, -0.128, 0.056), (-1, 0, 0.15), [(0, 0.0050), (0.024, 0.0050), (0.030, 0.0030)], 7), GUN_L)
G_add(plate([(-0.030, 0.034), (0.070, 0.026), (0.072, 0.034), (-0.030, 0.046)], -0.0212, -0.0180, 0), GUN_L)

# ============================================================ N_Deagle（握把位置與 AK 相同，rest 時就握在右手裡）
WR, AR, NR = side_vec(W, '_R'), side_vec(AD, '_R'), side_vec(AN, '_R')
_r = frame_from(AR, NR) @ frame_from(GRIP_R[1], GRIP_R[2]).transposed()
GD = Matrix.Translation(WR) @ _r.to_4x4() @ Matrix.Translation(-GRIP_R[0])
dgl = Build('N_Deagle')
DB, DM = 0.046, 0.196


def D_add(VF, col, **k):
    V = np.asarray(VF[0], float) + np.array(GUN0)
    dgl.add((V @ np.array(GD.to_3x3()).T + np.array(GD.translation), VF[1]), col, 'weaponD', **k)


D_add(plate([(0.010, 0.010), (0.004, -0.040), (-0.014, -0.114), (-0.060, -0.106), (-0.046, -0.050), (-0.060, 0.004), (-0.052, 0.016)], -0.0165, 0.0165, 0.006), BLACK)
D_add(plate([(-0.012, -0.110), (-0.010, -0.120), (-0.064, -0.112), (-0.062, -0.102)], -0.0170, 0.0170, 0.003), SILVER_D)
D_add(plate([(-0.060, 0.004), (-0.070, 0.022), (0.150, 0.022), (0.150, 0.008), (0.074, 0.000), (0.012, 0.000)], -0.0150, 0.0150, 0.003), SILVER_D)      # 下槍身
D_add(plate([(-0.070, 0.020), (-0.076, 0.050), (-0.066, 0.064), (0.070, 0.064), (0.074, 0.020)], -0.0180, 0.0180, 0.005), SILVER)                       # 滑套
D_add(loft([[(x * k_, -f, 0.044 + (z - 0.044) * k_) for x, z in ((-0.0175, 0.021), (0.0175, 0.021), (0.0175, 0.048), (0.0085, 0.069), (-0.0085, 0.069), (-0.0175, 0.048))]
            for f, k_ in ((0.070, 1), (DM - 0.006, 1), (DM, 0.90))]), SILVER)                                                                             # 三角重槍管
D_add(cyl((0, 0, DB), fwd3, [(DM - 0.004, 0.0100), (DM + 0.0006, 0.0100), (DM + 0.0006, 0.0074), (DM - 0.002, 0.0070)], 10), lambda i, c: SILVER_D if i // 10 < 2 else (10, 10, 12))
for f in (-0.060, -0.051, -0.042, -0.033):
    for sx in (1, -1):
        D_add(box((sx * 0.0178, -f, 0.040), (0.003, 0.0038, 0.028)), SILVER_D)
D_add(plate([(0.010, 0.048), (0.010, 0.0652), (0.058, 0.0652), (0.058, 0.048)], -0.0188, -0.004, 0.001), GUN_D)
D_add(tube([(0, -f, z) for f, z in ((0.006, -0.032), (0.030, -0.038), (0.058, -0.034), (0.066, -0.012), (0.066, 0.004))], 0.0038, 5, up=(1, 0, 0), flat=1.8), SILVER_D)
D_add(plate([(0.032, 0.002), (0.024, -0.012), (0.028, -0.028), (0.034, -0.028), (0.032, -0.012), (0.040, 0.002)], -0.0032, 0.0032, 0), GUN_D)
D_add(plate([(-0.066, 0.040), (-0.084, 0.058), (-0.080, 0.064), (-0.062, 0.052)], -0.0050, 0.0050, 0.001), GUN_D)                                       # 擊錘
for sx in (1, -1):
    D_add(box((sx * 0.0085, 0.058, 0.0680), (0.0070, 0.008, 0.010)), GUN_D)
D_add(plate([(DM - 0.034, 0.066), (DM - 0.012, 0.077), (DM - 0.008, 0.077), (DM - 0.008, 0.066)], -0.0024, 0.0024, 0), GUN_D)

# ------------------------------------------------------------ 建立物件、AO
mat_t = rk.material('NikoCloth', rough=0.72, vcol=True, image=JIMG)
mat_v = rk.material('NikoMat', rough=0.66, vcol=True)
mat_s = rk.material('NikoSteel', rough=0.34, metal=0.35, vcol=True)
OBS = {}
for b, ang, m, tall in ((body, 40, mat_t, True), (head, 42, mat_v, True), (arms_b, 50, mat_t, True), (gun, 32, mat_v, False), (dgl, 32, mat_s, False)):
    OBS[b.name] = b.finish(m, ang, tall)

golden = np.pi * (3 - np.sqrt(5))
kk = np.arange(22)
rr = np.sqrt((kk + 0.5) / 22)
HEMI = np.stack([rr * np.cos(kk * golden), rr * np.sin(kk * golden), np.sqrt(1 - rr ** 2)], 1)


def bake_ao(builds, dist, low=0.0):
    V, F = [], []
    for b in builds:
        o = OBS[b.name]
        n = sum(len(x) for x in V)
        V.append(rk.co_array(o))
        F += [tuple(i + n for i in p.vertices) for p in o.data.polygons]
    tree = BVHTree.FromPolygons([Vector(v) for v in np.concatenate(V)], F)
    for b in builds:
        o = OBS[b.name]
        co, no = rk.co_array(o), rk.no_array(o)
        ao = np.ones(len(co))
        for i, (p, n) in enumerate(zip(co, no)):
            q = Vector((0, 0, 1)).rotation_difference(Vector(n))
            st = Vector(p + n * 0.007)
            s = 0.0
            for h in HEMI:
                d = tree.ray_cast(st, q @ Vector(h), dist)[3]
                if d is not None:
                    s += (1 - d / dist) ** 0.6
            ao[i] = 1 - s / len(HEMI)
        ao = np.clip(ao * 1.18, low, 1) ** 1.15
        ao *= 0.80 + 0.20 * smoothstep(0.0, 1.1, co[:, 2])               # 腳邊漸暗
        b.paint(o, ao)


bake_ao([body, head, arms_b], 0.16, 0.05)
bake_ao([gun], 0.06, 0.2)
bake_ao([dgl], 0.04, 0.35)
MESH = [OBS[n] for n in ('N_Body', 'N_Head', 'N_Arms', 'N_AK', 'N_Deagle')]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, sum(TRIS.values()))

# ============================================================ 骨架
muz = GUN0 + Vector((0, -MUZ_F, BORE))
wd0, wd1 = GD @ GUN0, GD @ (GUN0 + V3(0, -0.2, 0))
md0, md1 = GD @ (GUN0 + V3(0, -DM, DB)), GD @ (GUN0 + V3(0, -DM - 0.08, DB))
z_ = lambda x, y, z: (x, y, z + DZ)
bones = [
    ('root', (0, 0, 0), (0, 0, 0.2), None),
    ('hips', z_(0, 0.008, 0.90), z_(0, 0.008, 1.02), 'root'),
    ('spine', z_(0, 0.008, 1.02), z_(0, 0.006, 1.20), 'hips'),
    ('chest', z_(0, 0.006, 1.20), z_(0, 0.012, 1.45), 'spine'),
    ('neck', z_(0, 0.012, 1.455), z_(0, 0.004, 1.53), 'chest'),
    ('head', z_(0, 0.004, 1.53), z_(0, 0, 1.78), 'neck'),
    ('eye', EYE, EYE + Vector((0, -0.08, 0)), 'head'),
    ('weapon', GUN0, GUN0 + Vector((0, -0.3, 0)), 'chest'),
    ('muzzle', muz, muz + Vector((0, -0.08, 0)), 'weapon'),
]
for side, sg in (('_L', 1), ('_R', -1)):
    f = lambda p: (float(p[0]) * sg, float(p[1]), float(p[2]))
    bones += [
        ('clavicle' + side, f(z_(0.030, 0.004, 1.400)), f(S), 'chest'),
        ('upperarm' + side, f(S), f(E), 'clavicle' + side),
        ('forearm' + side, f(E), f(W), 'upperarm' + side),
        ('hand' + side, f(W), f(hand_pt(0.09, 0, 0)), 'forearm' + side),
        ('fingerA1' + side, f(hand_pt(KN_A, 0.022, -0.004)), f(hand_pt(J_A, 0.018, -0.004)), 'hand' + side),
        ('fingerA2' + side, f(hand_pt(J_A, 0.018, -0.004)), f(hand_pt(0.20, 0.014, -0.004)), 'fingerA1' + side),
        ('fingerB1' + side, f(hand_pt(KN_B, -0.022, -0.004)), f(hand_pt(J_B, -0.024, -0.004)), 'hand' + side),
        ('fingerB2' + side, f(hand_pt(J_B, -0.024, -0.004)), f(hand_pt(0.182, -0.026, -0.004)), 'fingerB1' + side),
        ('thumb1' + side, f(hand_pt(*TH1)), f(hand_pt(*TH2)), 'hand' + side),
        ('thumb2' + side, f(hand_pt(*TH2)), f(hand_pt(*(TH2 + (TH2 - TH1) * 0.9))), 'thumb1' + side),
        ('thigh' + side, f(HIP), f(KNEE), 'hips'),
        ('shin' + side, f(KNEE), f(ANK), 'thigh' + side),
        ('foot' + side, f(ANK), f(foot([(0, -0.15, 0.03)])[0]), 'shin' + side),
    ]
bones += [('weaponD', wd0, wd1, 'hand_R'), ('muzzleD', md0, md1, 'weaponD')]
rig = Rig('NikoRig', bones)
rig.bind(*MESH)

# ============================================================ 姿勢工具
MX = Matrix.Diagonal((-1, 1, 1))


def fingers(p, sd, g):
    """g = (食中指根, 食中指節, 無名小指根, 無名小指節, 拇指對掌, 拇指內收, 拇指彎)；度"""
    a1, a2, b1, b2, op, ad, fl = g
    ax = lambda v, d: Matrix.Rotation(math.radians(d), 3, Vector(v))
    ms = {'fingerA1': ax((0, 1, 0), a1), 'fingerA2': ax((0, 1, 0), a2), 'fingerB1': ax((0, 1, 0), b1), 'fingerB2': ax((0, 1, 0), b2),
          'thumb1': ax(AD, op) @ ax(-AN, ad), 'thumb2': ax(AD, fl * 0.5) @ ax(-AN, fl)}
    for n, m in ms.items():
        p.rot(n + sd, m=m if sd == '_L' else MX @ m @ MX)


MISS = []


def arm(p, sd, wrist, f, n, pole, twist=0.5, scale=1.0):
    """手腕到 wrist、手指朝 f、掌心朝 n、手肘朝 pole；把腕部扭轉分給前臂"""
    p.ik('upperarm' + sd, 'forearm' + sd, 'hand' + sd, wrist, pole, (0, 1, 0))
    MISS.append((p.pos('hand' + sd) - Vector(wrist)).length)
    G = frame_from(Vector(f), Vector(n)) @ frame_from(side_vec(AD, sd), side_vec(AN, sd)).transposed()
    Gb = p.D('forearm' + sd).to_3x3().normalized()
    ax = side_vec(AD, sd)
    q = (Gb.inverted() @ G).to_quaternion()
    tw = 2 * math.atan2(Vector((q.x, q.y, q.z)).dot(ax), q.w)
    tw = (tw + math.pi) % (2 * math.pi) - math.pi
    p.set_global_rot('forearm' + sd, Gb @ Matrix.Rotation(tw * twist, 3, ax))
    p.set_global_rot('hand' + sd, G)


def gun_mat(pos, fwd, up=(0, 0, 1)):
    r = frame_from(Vector(fwd), Vector(up)) @ frame_from(Vector((0, -1, 0)), Vector((0, 0, 1))).transposed()
    return Matrix.Translation(Vector(pos)) @ r.to_4x4() @ Matrix.Translation(-GUN0)


def set_gun(p, G):
    p.local['weapon'] = p.D('chest').inverted() @ G


def mix_mat(a, b, k):
    la, qa, _ = a.decompose()
    lb, qb, _ = b.decompose()
    return Matrix.Translation(la.lerp(lb, k)) @ qa.slerp(qb, k).to_matrix().to_4x4()

FG_R = (62, 72, 74, 82, 36, 24, 20)
FG_L = (56, 46, 60, 50, 20, 0, 8)
FG_P = (54, 60, 60, 66, 6, 20, 6)
FG_MAG = (40, 46, 44, 50, 20, 10, 10)
FG_BOLT = (30, 40, 34, 44, 10, 0, 6)
FG_RELAX = (18, 22, 26, 30, 10, 8, 10)
FG_FLAT = (2, 4, 4, 6, -8, -6, 2)
PR0, PL0 = V3(-0.9, 0.25, -0.60), V3(0.35, 0.1, -1)


def on_gun(G, a):
    r = G.to_3x3()
    return G @ a[0], r @ a[1], r @ a[2]


def lerp_t(a, b, k):
    return tuple(x.lerp(y, k) if isinstance(x, Vector) else x + (y - x) * k for x, y in zip(a, b))


def put(p, sd, w, fg, pole):
    arm(p, sd, w[0], w[1], w[2], pole)
    fingers(p, sd, fg)


def hold(p, G, pr=PR0, pl=PL0):
    put(p, '_R', on_gun(G, GRIP_R), FG_R, pr)
    put(p, '_L', on_gun(G, GRIP_L), FG_L, pl)


def pose0(deagle=0.0):
    p = rig.pose()
    p.rot('root')
    k = max(0.001, deagle)
    p.rot('weaponD', scale=(k, k, k))
    return p


def legs(p, L=(0, 0, 0), R_=(0, 0, 0), pitch=(0, 0), yaw=(0, 0), out=0.25):
    """腳踝相對 rest 的位移；pitch 正 = 腳尖朝下；yaw 正 = 往自己的外側"""
    D = p.D('root')
    Dr = D.to_3x3().normalized()
    for sd, off, pt, yw in (('_L', L, pitch[0], yaw[0]), ('_R', R_, pitch[1], yaw[1])):
        sg = SGN[sd]
        t = side_vec(ANK, sd) + Vector(off)
        # 腳掌以前腳掌為支點，避免腳尖插地
        rot = (R(z=sg * yw) @ R(x=pt)).to_3x3()
        if pt > 0:
            ball = Vector((0, -0.13, -0.10))
            t = t + ball - R(x=pt).to_3x3() @ ball
        elif pt < 0:
            heel = Vector((0, 0.07, -0.10))
            t = t + heel - R(x=pt).to_3x3() @ heel
        p.ik('thigh' + sd, 'shin' + sd, 'foot' + sd, D @ t, Dr @ Vector((sg * out, -1, 0)), (sg * 0.10, -1, 0), Dr @ rot)


def torso(p, hips=(0, 0, 0), move=(0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head_=(0, 0, 0), clL=None, clR=None):
    p.rot('hips', *hips, move=move)
    p.rot('spine', *spine)
    p.rot('chest', *chest)
    p.rot('neck', *neck)
    p.rot('head', *head_)
    p.rot('clavicle_L', move=clL or (0, 0, 0))
    p.rot('clavicle_R', move=clR or (0, 0, 0))


def sway(t, k=1, ph=0.0):
    return math.sin(2 * math.pi * (t * k) - ph)


# ============================================================ 第三人稱動畫
AIM_EYE = Vector(head_xf((-0.0375, -0.102, 1.6365))) + V3(0, 0, DZ)     # 右眼（rest）
AIM_POS = V3(0, 0, 0)
HIPS, HMOVE = (2, 0, -10), (0.0, -0.01, -0.045)                          # 持槍類動作的骨盆完全相同，方便上下半身混合
#      spine            chest           neck          head          左鎖骨                 右鎖骨
U_AIM = ((4, 0, -10), (3, -2, -9), (8, -8, 15), (1, -9, 14), (0.0, -0.035, 0.012), (0.020, -0.030, 0.035))
U_FRONT = ((4, 0, 9), (3, 0, 11), (2, 0, -5), (-3, 0, -5), (0.0, -0.010, 0.0), (-0.010, -0.045, 0.012))      # 右肩往前送
U_SQUARE = ((5, 0, 5), (4, 0, 5), (2, 0, 0), (-4, 0, 0), (0.0, -0.030, 0.010), (0.0, -0.030, 0.010))


def mixu(a, b, k):
    return tuple(tuple(lerp(x, y, k) for x, y in zip(u, v)) for u, v in zip(a, b))


def addu(u, spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head_=(0, 0, 0)):
    return tuple(tuple(x + y for x, y in zip(a, b)) for a, b in zip(u[:4], (spine, chest, neck, head_))) + tuple(u[4:])


def stand(p, u=U_AIM, hips=HIPS, move=HMOVE):
    torso(p, hips, move, *u)
    legs(p, (-0.02, -0.16, 0), (0.02, 0.12, 0), yaw=(-2, 32), out=0.3)


def aim_gun(rec=0.0, up=0.0):
    return gun_mat(AIM_POS + V3(0, rec, up * 0.0008), R(x=-up).to_3x3() @ V3(0, -1, 0), (0, 0, 1))


_p = pose0()
stand(_p)
AIM_POS = _p.D('head') @ AIM_EYE + V3(-0.012, -0.118, -SIGHT_Z - 0.030)   # 照門在右眼前下方：架點
AIM_L = _p.D('chest').inverted() @ aim_gun()                               # 相對胸口的架槍位置
HANG = gun_mat((-0.010, -0.235, 1.180), (0.62, -0.26, -0.74), (0.30, -0.90, 0.10))  # 用背帶垂在身前
SLUNG = gun_mat((-0.030, 0.180, 1.130), (0.52, 0.03, 0.86), (0.86, 0.0, -0.52))


def idle(t):
    p = pose0()
    b, b2 = sway(t), sway(t, 1, 0.9)
    stand(p, addu(U_AIM, (0.5 * b2, 0, 0.5 * b), (-0.8 * b2, 0, 0), (0, 0, 0), (0.4 * b2, 0, -0.5 * b)))
    G = p.D('chest') @ Matrix.Translation(V3(0.002 * b, 0, 0.003 * b2)) @ AIM_L
    set_gun(p, G)
    hold(p, G)
    return p


def run(t):
    p = pose0()
    a = 2 * math.pi * t
    s, c = math.sin(a), math.cos(a)
    c2 = math.cos(2 * a - 0.35)
    p.rot('root', move=(0, 0, 0.030 * max(0, math.cos(2 * a)) ** 1.5))
    torso(p, (9, -3 * s, -8 - 8 * c), (0.014 * s, -0.02, -0.060 + 0.020 * c2), (6, 2 * s, -5 + 5 * c), (4 + 1.5 * c2, 2 * s, -4 + 6 * c), (-2, -2, 8 - 2 * c), (-10 - 1.5 * c2, -2, 8 - 2 * c),
          (-0.01, -0.025, 0.005), (0.012, -0.020, 0.012))

    def leg(ph):
        y = keys(ph, (0, -0.27), (0.21, 0.02), (0.42, 0.32), (0.62, 0.30), (0.84, -0.24), (0.94, -0.31), (1, -0.27))
        z = keys(ph, (0, 0.0), (0.30, 0.0), (0.42, 0.045), (0.60, 0.33), (0.80, 0.20), (0.93, 0.05), (1, 0.0))
        pt = keys(ph, (0, -12), (0.10, 0), (0.28, 6), (0.42, 46), (0.62, 58), (0.82, 4), (1, -12))
        return y, z, pt
    l, r = leg(t % 1.0), leg((t + 0.5) % 1.0)
    legs(p, (-0.055, l[0], l[1]), (0.055, r[0], r[1]), (l[2], r[2]), (-8, -8), 0.10)
    G = p.D('chest') @ gun_mat((-0.100 + 0.010 * s, -0.255, 1.275 + 0.010 * c2), (0.56, -0.78, -0.20 + 0.04 * c2), (0.18, 0.10, 1))
    set_gun(p, G)
    hold(p, G, V3(-0.8, 0.35, -0.7), V3(0.5, 0.1, -0.9))
    return p


def jump(t):
    p = pose0()
    f = sway(t)
    torso(p, (6, 0, -10), (0, 0, 0), *addu(U_AIM, (2, 0, 0), (1.0 * f, 0, 0), (-1, 0, 0), (-4, 0, 0)))
    legs(p, (-0.04, -0.20, 0.25 + 0.015 * f), (0.04, 0.20, 0.17 - 0.015 * f), (14 + 4 * f, 40 - 4 * f), (-6, -6), 0.15)
    G = p.D('chest') @ Matrix.Translation(V3(0, 0, -0.02 + 0.004 * f)) @ AIM_L
    set_gun(p, G)
    hold(p, G)
    return p


def shoot_a(t):
    p = pose0()
    k = keys(t, (0, 0), (0.2, 1), (0.6, 0.45), (1, 0))
    stand(p, addu(U_AIM, (-1.0 * k, 0, 0), (-1.5 * k, 0, 0.8 * k), (0.8 * k, 0, 0), (0.8 * k, 0, 0)))
    G = aim_gun(0.026 * k, 2.6 * k)
    set_gun(p, G)
    hold(p, G)
    return p


def reload_l(t):
    """槍身傾斜、頓挫"""
    tilt = keys(t, (0, 0), (0.12, 1), (0.86, 1), (1, 0))
    jolt = keys(t, (0.54, 0), (0.58, 1), (0.64, 0), (0.78, 0), (0.82, 0.8), (0.90, 0))
    return tilt, jolt


def reload_hand(t, G, pouch):
    """左手：護木 → 彈匣 → 腰間 → 彈匣 → 拉槍機 → 護木"""
    a, b, c = on_gun(G, GRIP_L), on_gun(G, GRIP_MAG), on_gun(G, GRIP_BOLT)
    c2 = (c[0] + G.to_3x3() @ V3(0, 0.055, 0), c[1], c[2])
    ks = [(0.06, a, FG_L), (0.17, b, FG_MAG), (0.22, b, FG_MAG), (0.36, pouch, FG_MAG), (0.42, pouch, FG_MAG), (0.56, b, FG_MAG), (0.62, b, FG_MAG), (0.74, c, FG_BOLT), (0.77, c, FG_BOLT), (0.82, c2, FG_BOLT), (0.95, a, FG_L)]
    if t <= ks[0][0]:
        return ks[0][1], ks[0][2]
    for (t0, w0, f0), (t1, w1, f1) in zip(ks, ks[1:]):
        if t <= t1:
            k = rk.ease((t - t0) / (t1 - t0))
            return lerp_t(w0, w1, k), lerp_t(f0, f1, k)
    return ks[-1][1], ks[-1][2]


def reload_a(t):
    p = pose0()
    tl, j = reload_l(t)
    stand(p, addu(U_AIM, (1 * tl, 0, 4 * tl), (1 * tl + j, 0, 4 * tl), (3 * tl, 0, -4 * tl), (6 * tl, 0, -4 * tl)))
    G = gun_mat(AIM_POS + V3(-0.01 * tl, 0.015 * tl, -0.085 * tl + 0.010 * j), (0.22 * tl, -1, 0.22 * tl + 0.05 * j), (-0.34 * tl, 0, 1))
    set_gun(p, G)
    D = p.D('chest')
    pouch = (D @ V3(0.215, -0.120, 1.020), D.to_3x3() @ V3(-0.35, -0.35, -0.85), D.to_3x3() @ V3(-0.9, 0.3, 0.1))
    put(p, '_R', on_gun(G, GRIP_R), FG_R, PR0)
    w, fg = reload_hand(t, G, pouch)
    put(p, '_L', w, fg, V3(0.7, 0.2, -0.8))
    return p


def dash(t):
    p = pose0()
    k = keys(t, (0, 0.6), (0.3, 1), (0.7, 0.9), (1, 0.45))
    torso(p, (4 * k + 2, -9 * k, -10), (0.03 * k, -0.01, -0.045 - 0.130 * k), *addu(U_AIM, (4 * k, 5 * k, 0), (0, 3 * k, 0), (-2 * k, 0, 0), (-2 * k, 0, 0)))
    legs(p, (0.17 * k - 0.02, -0.12, 0), (-0.20 * k + 0.02, 0.11, 0.015 * k), (0, 8 * k), (4, 34), 0.45)
    G = p.D('chest') @ AIM_L
    G = gun_mat(G @ GUN0, (0, -1, 0), (0.10 * k, 0, 1))
    set_gun(p, G)
    hold(p, G)
    return p


HIP_H = (V3(-0.245, -0.020, 0.975), V3(0.02, -0.25, -0.97), V3(0.98, -0.1, 0.0))   # 右腰拔槍點（模型座標）


def deagle(t):
    s_ = t * 0.9
    out = keys(s_, (0, 0), (0.09, 1), (0.74, 1), (0.88, 0))                  # 離開 AK
    up = keys(s_, (0.10, 0), (0.27, 1), (0.60, 1), (0.74, 0))                # 舉槍
    rec = keys(s_, (0.315, 0), (0.355, 1), (0.42, 0.55), (0.58, 0))
    show = keys(s_, (0.07, 0), (0.12, 1), (0.72, 1), (0.77, 0))
    p = pose0(show)
    stand(p, addu(mixu(U_AIM, U_FRONT, out), (-2 * rec, 0, 0), (-4 * rec, 0, 0), (2 * rec, 0, 0), (2 * rec, 0, 0)))
    D = p.D('chest')
    G = mix_mat(aim_gun(), D @ HANG, out)
    set_gun(p, G)
    e = p.D('head') @ AIM_EYE
    a = 24 * rec
    GP = gun_mat((e.x - 0.040, e.y - 0.455 + 0.050 * rec, e.z - 0.100 + 0.055 * rec), (0, -math.cos(math.radians(a)), math.sin(math.radians(a))), (0, 0, 1))
    w = lerp_t(lerp_t(on_gun(aim_gun(), GRIP_R), HIP_H, out), on_gun(GP, GRIP_R), up)
    put(p, '_R', w, FG_R, PR0.lerp(V3(-0.75, 0.3, -0.75), out))
    put(p, '_L', on_gun(G, GRIP_L), FG_L, PL0.lerp(V3(0.9, 0.35, -0.3), out))
    return p


def deagle_pose(p, rec=0.0, up=0.0, dz=0.0, tilt=0.0, left=1.0, away=None):
    stand(p, addu(U_SQUARE, (-2.2 * rec, 0, 0), (-4.0 * rec, 0, 0), (1.8 * rec, 0, 0), (1.8 * rec, 0, 0)))
    D = p.D('chest')
    set_gun(p, D @ HANG)
    e = p.D('head') @ AIM_EYE
    r = math.radians(up)
    GP = gun_mat((e.x - 0.010, e.y - 0.380 + rec, e.z - 0.110 + dz + up * 0.0008),
                 (0, -math.cos(r), math.sin(r)),
                 (math.sin(math.radians(tilt)), 0, math.cos(math.radians(tilt))))
    put(p, '_R', on_gun(GP, GRIP_R), FG_R, V3(-0.75, 0.3, -0.75))
    w = on_gun(GP, GRIP_P)
    if left < 1:
        w = lerp_t(away, w, left)
    put(p, '_L', w, lerp_t(FG_RELAX, FG_P, left), V3(0.75, 0.2, -0.8))
    return p


def pistol_a(t):
    b = sway(t)
    return deagle_pose(pose0(1.0), dz=0.003 * b)


def pshoot(t):
    k = keys(t, (0, 0), (0.16, 1), (0.55, 0.35), (1, 0))
    return deagle_pose(pose0(1.0), rec=0.048 * k, up=22 * k)


def preload(t):
    k = keys(t, (0, 0), (0.12, 1), (0.82, 1), (1, 0))
    h = keys(t, (0, 1), (0.14, 0.9), (0.32, 0), (0.52, 0), (0.70, 0.95), (0.78, 1), (1, 1))
    j = keys(t, (0.68, 0), (0.74, 1), (0.84, 0))
    p = pose0(1.0)
    deagle_pose(p)
    D = p.D('chest')
    away = (D @ V3(0.20, -0.15, 1.00), D.to_3x3() @ V3(-0.2, -0.5, -0.8), D.to_3x3() @ V3(-0.9, 0.2, 0))
    return deagle_pose(p, rec=0.09 * k, up=15 * k + 6 * j, dz=-0.09 * k + 0.015 * j, tilt=-22 * k, left=h, away=away)


def slap(t):
    s_ = t * 0.5
    a = keys(s_, (0, 0), (0.055, 1), (0.36, 1), (0.5, 0))                    # 離開 AK
    f = keys(s_, (0.045, 0), (0.12, 1), (0.22, 0.92), (0.36, 0.3), (0.5, 0))    # 前推
    p = pose0()
    stand(p, addu(mixu(U_AIM, U_SQUARE, a), (7 * f - 3 * a, 0, 0), (7 * f - 3 * a, 0, 0), (-5 * f, 0, 0), (-7 * f, 0, 0)))
    D = p.D('chest')
    set_gun(p, mix_mat(aim_gun(), D @ HANG, keys(s_, (0, 0), (0.04, 1), (0.38, 1), (0.5, 0))))
    for sd, anc, fg, pl in (('_R', GRIP_R, FG_R, PR0), ('_L', GRIP_L, FG_L, PL0)):
        sg = SGN[sd]
        back = (V3(sg * 0.175, -0.215, 1.290), V3(sg * 0.10, 0.10, 1), V3(-sg * 0.10, -1, 0.1))
        fore = (V3(sg * 0.135, -0.500, 1.300), V3(sg * 0.06, -0.10, 1), V3(-sg * 0.04, -1, -0.1))
        w = lerp_t(on_gun(aim_gun(), anc), lerp_t(back, fore, f), a)
        put(p, sd, w, lerp_t(fg, FG_FLAT, a), pl.lerp(V3(sg * 0.8, 0.3, -0.7), a))
    return p


# 招牌站姿：右手在前、輕握左手腕；右腕的錶朝正前方
def signature(t, lift=0.0):
    p = pose0()
    b, b2 = sway(t), sway(t, 1, 0.8)
    torso(p, (0, 0, 0), (0.002 * b, 0, -0.004), (-1.5 + 0.3 * b2, 0, 0), (-1.5 - 0.7 * b2, 0, 0), (2 - lift * 0.4, 0, 0), (1 - lift, 0.6 * b, 1.5 * b), (0, -0.012, 0.002 * b2), (0, -0.016, 0.002 * b2))
    legs(p, yaw=(2, 2), out=0.2)
    set_gun(p, p.D('chest') @ SLUNG)
    lw = (V3(0.052, -0.176, 0.972 + 0.0025 * b2), V3(-0.52, -0.08, -0.85), V3(-0.12, 1, -0.05))
    put(p, '_L', lw, (16, 20, 22, 26, 22, 14, 10), V3(0.95, 0.42, -0.1))
    ax = (p.pos('hand_L') - p.pos('forearm_L')).normalized()
    n = V3(0.05, 1, -0.10)
    n = (n - ax * n.dot(ax)).normalized()                                       # 掌心垂直左前臂
    f = ax.cross(n)
    f = (f if f.x > 0 else -f)
    f = (f + ax * 0.28).normalized()
    c = lw[0] - ax * 0.020                                                      # 握點
    put(p, '_R', (c - f * 0.074 - n * 0.0465, f, n), (44, 52, 48, 56, 34, 10, 22), V3(-0.95, 0.42, -0.1))
    return p


def select(t):
    return signature(t, 0.0)


def win(t):
    return signature(t, 5.0)


def hit(t):
    p = pose0()
    k = keys(t, (0, 0.35), (0.16, 1), (0.45, 0.55), (1, 0))
    w = math.exp(-t * 4) * math.sin(t * 20) * (1 - t)
    torso(p, (HIPS[0] - 8 * k, 2 * w, HIPS[2]), (0, HMOVE[1] + 0.07 * k, HMOVE[2] - 0.03 * k), *addu(U_AIM, (-10 * k, 0, 0), (-9 * k, 3 * w, -5 * k), (6 * k, 0, 0), (12 * k, 5 * w, 8 * w)))
    legs(p, (-0.02, -0.16 - 0.03 * k, 0.04 * k), (0.02, 0.12 + 0.09 * k, 0), (-12 * k, 8 * k), (-2, 32), 0.3)
    G = p.D('chest') @ Matrix.Translation(V3(0, 0, -0.03 * k)) @ AIM_L
    set_gun(p, G)
    hold(p, G)
    return p


LIFT = {}


def lose(t):
    p = pose0()
    k = keys(t, (0.0, 0), (0.18, 0.13), (0.52, 1), (1, 1))
    kn = keys(t, (0, 0), (0.25, 1), (0.52, 0.35), (1, 0.28))
    b = keys(t, (0.50, 0), (0.60, 1), (0.72, 0), (1, 0))
    a = -84 * k
    piv = Vector((0, 0.10, 0.10))
    off = piv - R(x=a) @ piv
    p.rot('root', x=a, move=(off.x, off.y + 0.10 * k, off.z + LIFT.get(round(t * 1000), 0.0) + 0.045 * b))
    fl = keys(t, (0, 0), (0.45, 1), (0.60, 0.1), (1, 0))
    torso(p, (-6 * kn, 0, -10 * (1 - k)), (0, 0.02 * kn, -0.12 * kn * (1 - k) - 0.022), (-4 * kn + 4 * k, 0, 3 * k), (2 * k, 0, 4 * k), (10 * kn + 4 * k, 0, 0), (16 * fl - 4 * k, 0, 20 * k),
          (0, 0, 0.02 * k), (0, 0, 0.02 * k))
    legs(p, (0.03 * k, -0.10 * (1 - k) - 0.17 * k, 0.17 * k), (-0.05 * k, 0.08 * (1 - k), 0.02 * k), (-10 * k, 20 * k), (6 * k, 20), 0.35)
    D = p.D('chest')
    Dr = D.to_3x3()
    G0 = D @ gun_mat((-0.095, -0.250, 1.240), (0.60, -0.72, -0.25), (0.2, 0.1, 1))
    g = keys(t, (0.10, 0), (0.55, 1), (1, 1))
    gz = keys(t, (0.10, 0), (0.30, 0.16), (0.55, 0), (0.64, 0.05), (0.73, 0), (1, 0))
    set_gun(p, mix_mat(G0, gun_mat((-0.56, 0.62, 0.030 + gz), (-0.32, -0.94, 0.0), (0.985, -0.17, 0.06)), g))
    ka = keys(t, (0.08, 0), (0.50, 1), (1, 1))
    for sd, anc, fa, out_, up_ in (('_R', GRIP_R, FG_R, 0.46, 1.225), ('_L', GRIP_L, FG_L, 0.42, 1.085)):
        sg = SGN[sd]
        h = (D @ V3(sg * out_, 0.045 + 0.02 * fl, up_), Dr @ V3(sg * 0.80, -0.10, -0.55), Dr @ V3(sg * 0.10, -1, 0.1))
        put(p, sd, lerp_t(on_gun(G0, anc), h, ka), lerp_t(fa, FG_RELAX, ka), V3(sg * 0.6, 0.35, -0.7).lerp(Dr @ V3(sg * 0.5, 0.35, 0.75), ka))
    return p


# ============================================================ 第一人稱動畫（相機在 rest 的 eye，朝 -Y）
def cam(x, y, d):
    """相機座標（右, 上, 前）-> 模型座標"""
    return EYE + V3(-x, -d, y)


def cdir(x, y, d):
    return V3(-x, -d, y)


def add3(a, b):
    return tuple(x + y for x, y in zip(a, b))


SH_R, SH_L = (0.20, -0.30, 0.02), (-0.095, -0.545, 0.33)
FP_POS, FP_FWD = (0.135, -0.150, 0.355), (-0.085, 0.045, 1.0)
FPR, FPL = V3(-0.75, 0.2, -0.75), V3(0.65, 0.3, -0.75)


def fp_base(p, shR=SH_R, shL=SH_L):
    for sd, sh in (('_R', shR), ('_L', shL)):
        p.rot('clavicle' + sd, move=cam(*sh) - side_vec(S, sd))


def fp_mat(pos, fwd, roll=0.0):
    r = math.radians(roll)
    return gun_mat(cam(*pos), cdir(*fwd), cdir(math.sin(r), math.cos(r), 0))


def fp_gun(p, pos, fwd, roll=0.0):
    fp_base(p)
    G = fp_mat(pos, fwd, roll)
    set_gun(p, G)
    hold(p, G, FPR, FPL)
    return p


def fp_idle(t):
    b, b2 = sway(t), sway(t, 2, 0.6)
    return fp_gun(pose0(), add3(FP_POS, (0.0025 * b, 0.0035 * b2, 0)), add3(FP_FWD, (0.004 * b, 0.006 * b2, 0)), 2 + 0.6 * b)


def fp_run(t):
    a = 2 * math.pi * t
    s, c2 = math.sin(a), math.cos(2 * a)
    return fp_gun(pose0(), add3(FP_POS, (0.014 * s - 0.005, -0.020 + 0.012 * c2, -0.01)), add3(FP_FWD, (-0.24 + 0.03 * s, 0.01 + 0.02 * c2, 0)), 10 + 4 * s)


def fp_shoot(t):
    k = keys(t, (0, 0), (0.2, 1), (0.6, 0.4), (1, 0))
    return fp_gun(pose0(), add3(FP_POS, (0, 0.003 * k, -0.030 * k)), add3(FP_FWD, (0.004 * k, 0.035 * k, 0)), 2 + 1.2 * k)


def fp_reload(t):
    p = pose0()
    tl, j = reload_l(t)
    fp_base(p, SH_R, lerp_t(SH_L, lerp_t((-0.20, -0.42, 0.20), (-0.22, -0.34, 0.24), keys(t, (0.58, 0), (0.70, 1), (0.82, 1), (0.95, 0))), tl))
    G = fp_mat(add3(FP_POS, (-0.010 * tl, 0.020 * tl + 0.012 * j, -0.010 * tl)), add3(FP_FWD, (-0.18 * tl, 0.26 * tl + 0.05 * j, 0)), 2 + 24 * tl)
    set_gun(p, G)
    put(p, '_R', on_gun(G, GRIP_R), FG_R, FPR)
    w, fg = reload_hand(t, G, (cam(-0.13, -0.50, 0.30), cdir(0.3, 0.8, 0.4), cdir(0.8, 0, -0.4)))
    put(p, '_L', w, fg, V3(0.8, 0.2, -0.7))
    return p


def fp_dash(t):
    k = keys(t, (0, 0.2), (0.35, 1), (1, 0))
    return fp_gun(pose0(), add3(FP_POS, (0.020 * k, -0.030 * k, -0.02 * k)), add3(FP_FWD, (-0.05 * k, 0.03 * k, 0)), 2 + 14 * k)


FPD_POS, FPD_FWD = (0.075, -0.135, 0.440), (-0.050, 0.030, 1.0)
AK_LOW = ((0.10, -0.62, 0.20), (-0.30, -0.70, 1.0), 20)


def fp_deagle(t):
    s_ = t * 0.9
    out = keys(s_, (0, 0), (0.11, 1), (0.74, 1), (0.88, 0))
    up = keys(s_, (0.10, 0), (0.27, 1), (0.60, 1), (0.74, 0))
    rec = keys(s_, (0.315, 0), (0.355, 1), (0.42, 0.55), (0.58, 0))
    p = pose0(keys(s_, (0.08, 0), (0.11, 1), (0.73, 1), (0.76, 0)))
    fp_base(p, lerp_t(SH_R, (0.21, -0.32, 0.02), out), lerp_t(SH_L, (-0.21, -0.36, 0.06), out))
    Ga = mix_mat(fp_mat(FP_POS, FP_FWD, 2), fp_mat(*AK_LOW), out)
    set_gun(p, Ga)
    Gd = mix_mat(fp_mat((0.16, -0.46, 0.30), (-0.1, -0.7, 1.0), 10), fp_mat(add3(FPD_POS, (0, 0.022 * rec, -0.060 * rec)), add3(FPD_FWD, (0.02 * rec, 0.34 * rec, 0)), 2 + 3 * rec), up)
    put(p, '_R', lerp_t(on_gun(Ga, GRIP_R), on_gun(Gd, GRIP_R), out), FG_R, V3(-0.8, 0.15, -0.7))
    put(p, '_L', lerp_t(on_gun(Ga, GRIP_L), on_gun(Gd, GRIP_P), out), lerp_t(FG_L, FG_P, out), V3(0.8, 0.15, -0.7))
    return p


FPD_SH = ((0.21, -0.32, 0.02), (-0.21, -0.36, 0.06))


def fp_pist(p, pos=FPD_POS, fwd=FPD_FWD, roll=2.0, left=1.0, away=None):
    fp_base(p, *FPD_SH)
    set_gun(p, fp_mat(*AK_LOW))
    Gd = fp_mat(pos, fwd, roll)
    put(p, '_R', on_gun(Gd, GRIP_R), FG_R, V3(-0.8, 0.15, -0.7))
    w = on_gun(Gd, GRIP_P)
    if left < 1:
        w = lerp_t(away, w, left)
    put(p, '_L', w, lerp_t(FG_RELAX, FG_P, left), V3(0.8, 0.15, -0.7))
    return p


def fp_pistol(t):
    b, b2 = sway(t), sway(t, 2, 0.6)
    return fp_pist(pose0(1.0), add3(FPD_POS, (0.0018 * b, 0.0026 * b2, 0)), add3(FPD_FWD, (0.003 * b, 0.004 * b2, 0)), 2 + 0.5 * b)


def fp_prun(t):
    a = 2 * math.pi * t
    s, c2 = math.sin(a), math.cos(2 * a)
    return fp_pist(pose0(1.0), add3(FPD_POS, (0.012 * s, -0.012 + 0.009 * c2, -0.01)), add3(FPD_FWD, (-0.05 + 0.02 * s, 0.05 + 0.02 * c2, 0)), 5 + 3 * s)


def fp_pshoot(t):
    k = keys(t, (0, 0), (0.16, 1), (0.55, 0.35), (1, 0))
    return fp_pist(pose0(1.0), add3(FPD_POS, (0, 0.022 * k, -0.060 * k)), add3(FPD_FWD, (0.02 * k, 0.34 * k, 0)), 2 + 3 * k)


def fp_preload(t):
    k = keys(t, (0, 0), (0.14, 1), (0.80, 1), (1, 0))
    h = keys(t, (0, 1), (0.14, 0.9), (0.32, 0), (0.52, 0), (0.70, 0.95), (0.78, 1), (1, 1))
    j = keys(t, (0.68, 0), (0.74, 1), (0.86, 0))
    away = (cam(-0.14, -0.46, 0.30), cdir(0.25, 0.85, 0.35), cdir(0.85, 0, -0.35))
    return fp_pist(pose0(1.0), add3(FPD_POS, (-0.020 * k, -0.025 * k + 0.014 * j, -0.015 * k)), add3(FPD_FWD, (-0.12 * k, 0.24 * k + 0.08 * j, 0)), 2 + 24 * k, h, away)


def fp_slap(t):
    s_ = t * 0.5
    a = keys(s_, (0, 0), (0.06, 1), (0.34, 1), (0.5, 0))
    f = keys(s_, (0.045, 0), (0.12, 1), (0.22, 0.9), (0.36, 0.2), (0.5, 0))
    p = pose0()
    G0 = fp_mat(FP_POS, FP_FWD, 2)
    set_gun(p, mix_mat(G0, fp_mat(*AK_LOW), a))
    fp_base(p, lerp_t(SH_R, (0.23, -0.32, 0.0), a), lerp_t(SH_L, (-0.23, -0.32, 0.0), a))
    for sd, anc, fg, x, pl in (('_R', GRIP_R, FG_R, 1, FPR), ('_L', GRIP_L, FG_L, -1, FPL)):
        back = (cam(x * 0.175, -0.255, 0.270), cdir(x * 0.10, 1, -0.10), cdir(-x * 0.1, 0.05, 1))
        fore = (cam(x * 0.135, -0.205, 0.455), cdir(-x * 0.10, 1, 0.12), cdir(-x * 0.05, -0.1, 1))
        put(p, sd, lerp_t(on_gun(G0, anc), lerp_t(back, fore, f), a), lerp_t(fg, FG_FLAT, a), pl)
    return p


#        名稱       秒    函式    取樣 循環
CLIPS = [('select', 2.4, select, 6, True), ('win', 2.4, win, 6, True), ('idle', 2.4, idle, 4, True), ('run', 0.6, run, 1, True), ('jump', 0.6, jump, 3, True),
         ('shoot', 0.18, shoot_a, 1, False), ('reload', 2.0, reload_a, 2, False), ('dash', 0.25, dash, 1, False), ('deagle', 0.9, deagle, 1, False), ('slap', 0.5, slap, 1, False),
         ('pistol', 2.4, pistol_a, 4, True), ('pshoot', 0.30, pshoot, 1, False), ('preload', 1.65, preload, 2, False),
         ('hit', 0.4, hit, 1, False), ('lose', 1.3, lose, 1, False),
         ('fp_idle', 2.4, fp_idle, 4, True), ('fp_run', 0.6, fp_run, 1, True), ('fp_shoot', 0.18, fp_shoot, 1, False), ('fp_reload', 2.0, fp_reload, 2, False),
         ('fp_dash', 0.25, fp_dash, 1, False), ('fp_deagle', 0.9, fp_deagle, 1, False), ('fp_slap', 0.5, fp_slap, 1, False),
         ('fp_pistol', 2.4, fp_pistol, 4, True), ('fp_prun', 0.6, fp_prun, 1, True), ('fp_pshoot', 0.30, fp_pshoot, 1, False), ('fp_preload', 1.65, fp_preload, 2, False)]


def world_verts(obs):
    dg = bpy.context.evaluated_depsgraph_get()
    return np.concatenate([rk.co_array(o.evaluated_get(dg)) for o in obs])


# 倒地：先量測最低點再補償，避免陷入地面或浮空
n_l = round(1.3 * rk.FPS)
for _ in range(2):
    for fr in range(n_l + 1):
        t = fr / n_l
        rig.apply(lose(t))
        bpy.context.view_layer.update()
        lo = world_verts(MESH[:3])[:, 2].min()
        key = round(t * 1000)
        LIFT[key] = LIFT.get(key, 0.0) - lo + 0.045 * keys(t, (0.50, 0), (0.60, 1), (0.72, 0), (1, 0))
for n, s_, fn, st, lp in CLIPS:
    MISS.clear()
    rig.clip(n, s_, fn, st, lp)
    if n in ('deagle', 'fp_reload'):
        print('  逐格', [round(m * 1000) for m in MISS])
    print('CLIP', n, f'手與目標最大誤差 {max(MISS) * 1000:.1f} mm')
rig.ob.animation_data.action = bpy.data.actions['idle']
bpy.context.scene.frame_set(0)


# ============================================================ 匯出
def exact_time(path, want):
    """0.45 秒不是 30fps 的整數格：匯出後把時間軸縮放到規格長度"""
    raw = bytearray(open(path, 'rb').read())
    jl = struct.unpack_from('<I', raw, 12)[0]
    js = json.loads(raw[20:20 + jl])
    bin0 = 20 + jl + 8
    use = {}
    for an in js['animations']:
        for sm in an['samplers']:
            use.setdefault(sm['input'], set()).add(an['name'])
    for ai, names in use.items():
        ac = js['accessors'][ai]
        nm = next(iter(names))
        if nm not in want:
            continue
        assert len(names) == 1 or all(want.get(x) == want[nm] for x in names), names
        bv = js['bufferViews'][ac['bufferView']]
        o = bin0 + bv.get('byteOffset', 0) + ac.get('byteOffset', 0)
        a = np.frombuffer(bytes(raw[o:o + 4 * ac['count']]), '<f4').copy()
        full = round(want[nm] * rk.FPS) / rk.FPS
        a = (a * want[nm] / full).astype('<f4')
        raw[o:o + 4 * ac['count']] = a.tobytes()
        ac['min'], ac['max'] = [float(a[0])], [float(a[-1])]
    nj = json.dumps(js, separators=(',', ':'), ensure_ascii=False).encode()
    nj += b' ' * (-len(nj) % 4)
    out = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(nj) + len(raw) - (20 + jl)) + struct.pack('<I', len(nj)) + b'JSON' + nj + bytes(raw[20 + jl:])
    open(path, 'wb').write(out)


def compact(path):
    """瘦身：權重改 8 位元；所有動作裡都等於 rest 值的動畫軌整條拿掉；重排緩衝區"""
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
                q[np.arange(len(q)), w.argmax(1)] += 255 - q.sum(1)       # 總和保持 255
                b = q.astype(np.uint8).tobytes()
                a.update(componentType=5121, normalized=True)
                a.pop('min', None), a.pop('max', None)
            a.pop('byteOffset', None)
            a['bufferView'] = view(b, bvs[acc[i]['bufferView']].get('target'))
            na.append(a)
            new[i] = len(na) - 1
        d[k] = new[i]
    for im in js.get('images', []):
        v = bvs[im['bufferView']]
        im['bufferView'] = view(blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
    js['accessors'], js['bufferViews'], js['buffers'] = na, views, [{'byteLength': len(out)}]
    nj = json.dumps(js, separators=(',', ':'), ensure_ascii=False).encode()
    nj += b' ' * (-len(nj) % 4)
    open(path, 'wb').write(b'glTF' + struct.pack('<II', 2, 28 + len(nj) + len(out)) + struct.pack('<I', len(nj)) + b'JSON' + nj + struct.pack('<I', len(out)) + b'BIN\0' + bytes(out))


if MODE == 'export':
    rk.export_glb(OUT, [rig.ob] + MESH)
    exact_time(OUT, {'shoot': 0.18, 'fp_shoot': 0.18, 'dash': 0.25, 'fp_dash': 0.25, 'preload': 1.65, 'fp_preload': 1.65})
    compact(OUT)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'assets', 'niko.blend'))
    print('EYE', tuple(EYE), 'MUZZLE', tuple(muz), 'TOP', rk.co_array(OBS['N_Head'])[:, 2].max())


# ============================================================ 預覽
def previews(out, sets):
    os.makedirs(out, exist_ok=True)
    cam_o, extra = rk.studio(res=(420, 640))
    floor = next(o for o in extra if o.name.startswith('_Floor'))
    sc = bpy.context.scene
    tag = os.getpid()
    want = lambda s: not sets or s in sets
    PEOPLE = ('N_Body', 'N_Head', 'N_Arms')
    AK, DG = PEOPLE + ('N_AK',), PEOPLE + ('N_AK', 'N_Deagle')

    def sheet(shots, name, cols, res, fp=False):
        """shots: [(動作或 None, 秒, 可見網格, 相機參數)]"""
        sc.render.resolution_x, sc.render.resolution_y = res
        floor.hide_render = fp
        ps = []
        for clip, sec, vis, kw in shots:
            for o in MESH:
                o.hide_render = o.name not in vis
            rig.ob.data.pose_position = 'POSE' if clip else 'REST'
            if clip:
                rig.show(clip, round(sec * rk.FPS))
            f = os.path.join(out, f'_{tag}_{len(ps)}.png')
            c = cam_o.data
            if fp:
                cam_o.location = EYE
                cam_o.rotation_euler = Vector((0, -1, 0)).to_track_quat('-Z', 'Y').to_euler()
                c.type, c.sensor_fit, c.angle, c.clip_start = 'PERSP', 'VERTICAL', math.radians(60), 0.02
                sc.render.filepath = f
                bpy.ops.render.render(write_still=True)
            else:
                c.sensor_fit = 'AUTO'
                rk.shoot(cam_o, f, **kw)
            ps.append(f)
        rk.contact_sheet(ps, os.path.join(out, name + '.png'), cols)
        print('SHEET', name)

    o_ = lambda y, p, t, s: dict(yaw=y, pitch=p, dist=6, target=t, ortho=s)
    if want('views'):
        sheet([(None, 0, PEOPLE, o_(y, 1, (0, 0, 0.93), 2.0)) for y in (0, 90, 180)] + [('select', 0, PEOPLE, o_(y, 3, (0, 0, 0.93), 2.0)) for y in (0, 40, 180)], 'views', 6, (400, 640))
    if want('face'):
        sheet([(None, 0, PEOPLE, o_(y, p, (0, 0, 1.655), 0.46)) for y, p in ((0, 0), (35, 5), (90, 0), (180, 10), (-50, 25), (15, -15))], 'face', 3, (540, 540))
    if want('jersey'):
        sheet([(None, 0, PEOPLE, o_(y, p, (0, 0, 1.19), 0.80)) for y, p in ((0, 0), (180, 0), (90, 15), (-90, 15))] +
              [(None, 0, PEOPLE, o_(0, 0, (0, 0, 0.45), 1.0)), (None, 0, PEOPLE, o_(-50, 12, (0, 0, 0.45), 1.0))], 'jersey', 3, (560, 600))
    if want('wrist'):
        sheet([('select', 0, PEOPLE, o_(y, p, (0, -0.18, 0.98), s)) for y, p, s in ((0, 0, 0.42), (-40, 10, 0.42), (45, 0, 0.42), (0, 50, 0.42), (0, -35, 0.42), (-10, 10, 0.24))], 'wrist', 3, (540, 540))
    if want('hold'):
        t = (0, -0.30, 1.52)
        sheet([('idle', 0, AK, o_(y, p, t, 0.95)) for y, p in ((0, 0), (-50, 10), (-90, 0), (70, 5), (30, -30), (0, 80))] +
              [('deagle', 0.30, DG, o_(y, p, (0, -0.35, 1.50), 0.95)) for y, p in ((0, 0), (-50, 10), (-90, 0), (90, 0))] +
              [(None, 0, ('N_AK',), o_(-90, 0, tuple(GUN0 + V3(0, -0.15, 0)), 1.0)), (None, 0, ('N_AK',), o_(50, 20, tuple(GUN0 + V3(0, -0.15, 0)), 1.0))], 'hold', 4, (480, 440))
    if want('anims'):
        q = dict(yaw=38, pitch=8, dist=6.4, target=(0, 0, 0.95), lens=95)
        s = dict(q, yaw=-80)
        L = [('idle', 0, AK, q), ('idle', 0, AK, dict(q, yaw=0)), ('run', 0, AK, q), ('run', 0.13, AK, s), ('run', 0.3, AK, q), ('run', 0.43, AK, s), ('jump', 0, AK, q), ('jump', 0, AK, s),
             ('shoot', 0.033, AK, s), ('dash', 0.07, AK, dict(q, yaw=0)), ('dash', 0.07, AK, q), ('hit', 0.07, AK, s)]
        L += [('reload', x, AK, dict(q, yaw=25)) for x in (0.2, 0.4, 0.8, 1.13, 1.5, 1.65)]
        L += [('deagle', x, DG, dict(q, yaw=-35)) for x in (0.07, 0.10, 0.20, 0.33, 0.37, 0.70)]
        L += [('slap', x, AK, q) for x in (0.033, 0.067, 0.133, 0.30)] + [('slap', 0.133, AK, s), ('win', 0.6, PEOPLE, dict(q, yaw=0))]
        ql = dict(yaw=50, pitch=14, dist=7.8, target=(0, 0.5, 0.75), lens=90)
        L += [('lose', x, AK, ql) for x in (0.1, 0.27, 0.43, 0.6, 1.3)] + [('lose', 1.3, AK, dict(ql, yaw=0, pitch=40))]
        sheet(L, 'anims', 6, (320, 370))
    if want('fp'):
        F, FD = ('N_Arms', 'N_AK'), ('N_Arms', 'N_AK', 'N_Deagle')
        L = [('fp_idle', 0, F), ('fp_run', 0, F), ('fp_run', 0.17, F), ('fp_shoot', 0.033, F), ('fp_dash', 0.1, F)] + [('fp_reload', x, F) for x in (0.4, 0.8, 1.13, 1.5, 1.65)]
        L += [('fp_deagle', x, FD) for x in (0.07, 0.17, 0.30, 0.37, 0.70)] + [('fp_slap', x, F) for x in (0.067, 0.133, 0.30)]
        sheet([(*l, None) for l in L], 'fp', 3, (512, 288), True)
    if want('check'):
        for n, s_, *_x in CLIPS:
            if n.startswith('fp_'):
                continue
            z = []
            for fr in range(round(s_ * rk.FPS) + 1):
                rig.show(n, fr)
                z.append(world_verts(MESH[:3])[:, 2].min())
            print('CHECK', n, f'最低點 {min(z):.3f}..{max(z):.3f}')


if MODE == 'preview':
    previews(ARGS[1], ARGS[2].split(',') if len(ARGS) > 2 else [])
