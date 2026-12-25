"""三角初華（內建角色，識別字 misumi_uika）：Low-Poly 分件放樣 + 解析式權重 -> 骨架 -> 動畫 -> GLB
對照三視圖設定：淺金微捲長髮、紫羅蘭眼瞳、暗黑金邊哥德舞台連身裙（灰白胸衣＋棕褐束腰＋暗紅裙裡＋條紋過膝襪＋黑綁帶短靴）＋黑金 Offset 電吉他。
用法:
  blender -b -P blender/misumi_uika.py -- export                   建模、烘動畫、輸出 assets/misumi_uika.glb
  blender -b -P blender/misumi_uika.py -- preview <目錄> [集合]     只算預覽圖（views face action fp check）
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
from rigkit import R, Rig, frame_from, keys, smoothstep, srgb

ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'assets', 'misumi_uika.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 三角初華配色（sRGB 0-255，對照三視圖）
SKIN = (248, 224, 210)
HAIR_L = (242, 222, 200)
HAIR_D = (212, 184, 158)
HAIR_S = (188, 156, 134)
HAIR_T = (236, 196, 160)                                                    # 髮尾暖金
EYE_COL = (142, 98, 218)
EYE_DARK = (68, 38, 128)
LIP = (196, 122, 118)
DRESS = (34, 30, 40)
DRESS_D = (20, 17, 26)
BODICE = (184, 176, 174)
CORSET = (94, 66, 54)
CORSET_D = (62, 42, 34)
CRIMSON = (132, 26, 38)
GOLD = (218, 178, 96)
SOCK = (224, 218, 214)
STRIPE = (44, 38, 48)
BOOT = (28, 24, 32)
SOLE = (18, 16, 22)
GUITAR_BODY = (24, 20, 32)
GUITAR_TRIM = (146, 92, 228)
GUITAR_GOLD = (226, 186, 98)
GUITAR_NECK = (148, 112, 76)
GUITAR_BOARD = (44, 32, 30)
SILVER = (218, 224, 234)
CHOKER = (26, 22, 32)

# ------------------------------------------------------------ 纖細少女偶像關節位置（左側，公尺）
ARM_A = math.radians(44)
AD = np.array([math.sin(ARM_A), 0.0, -math.cos(ARM_A)])
AN = np.array([-math.cos(ARM_A), 0.0, -math.sin(ARM_A)])
AT = np.array([0.0, -1.0, 0.0])
S = np.array([0.148, 0.010, 1.300])
L1, L2 = 0.252, 0.232
E = S + AD * L1
W = E + AD * L2
HIP = np.array([0.078, 0.008, 0.835])
KNEE = np.array([0.088, -0.004, 0.455])
ANK = np.array([0.094, 0.016, 0.090])
SPLAY = math.radians(7)
EYE = Vector((0, -0.104, 1.480))
KN_A, KN_M, KN_B = 0.078, 0.080, 0.075
J_A, J_M, J_B = 0.118, 0.122, 0.112
V_A, V_M = 0.0255, 0.0086
TH1, TH2 = np.array([0.022, 0.024, 0.004]), np.array([0.048, 0.045, 0.010])


def hand_pt(u, v, w):
    return W + AD * u + AT * v + AN * w


def lin(c):
    return srgb(*np.clip(c, 0, 255))[:3]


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


def tube(pts, radii, n=6, up=(0, 0, 1), flat=1.0, p=2.0, ph=0.0, cap=True):
    pts = [np.asarray(q, float) for q in pts]
    rings = []
    for i, q in enumerate(pts):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        d /= max(1e-8, np.linalg.norm(d))
        up_v = np.asarray(up, float)
        if abs(d @ up_v) > 0.96:
            up_v = np.array([0.0, 1.0, 0.0]) if abs(d[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
        s = np.cross(d, up_v)
        s /= np.linalg.norm(s)
        u = np.cross(s, d)
        r = radii[i] if hasattr(radii, '__len__') else radii
        rings.append(sring(q, s, u, r, r * flat, n, p, ph))
    return loft(rings, cap, cap)


def sphere(c, r, seg=10, rings=7):
    c = np.asarray(c, float)
    V = [c + (0, 0, -r)]
    for i in range(1, rings):
        th = -math.pi / 2 + math.pi * i / rings
        cz, cr = math.sin(th) * r, math.cos(th) * r
        for j in range(seg):
            a = 2 * math.pi * j / seg
            V.append(c + (math.cos(a) * cr, math.sin(a) * cr, cz))
    V.append(c + (0, 0, r))
    F = []
    for j in range(seg):
        F.append((0, 1 + (j + 1) % seg, 1 + j))
    for i in range(rings - 2):
        b0 = 1 + i * seg
        b1 = b0 + seg
        for j in range(seg):
            k = (j + 1) % seg
            F.append((b0 + j, b0 + k, b1 + k, b1 + j))
    top = len(V) - 1
    b0 = 1 + (rings - 2) * seg
    for j in range(seg):
        F.append((b0 + j, b0 + (j + 1) % seg, top))
    return np.array(V), F


def box_vf(c, sx, sy, sz, rot=None):
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    V = np.array([[-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
                  [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]], float)
    if rot is not None:
        V = V @ np.asarray(rot, float).T
    V += np.asarray(c, float)
    F = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (0, 4, 7, 3), (1, 2, 6, 5)]
    return V, F


def extrude_poly(pts2d, y0, y1):
    """沿 Y 軸擠出 2D (x, z) 多邊形"""
    n = len(pts2d)
    V = np.array([(x, y0, z) for x, z in pts2d] + [(x, y1, z) for x, z in pts2d], float)
    F = [tuple(range(n))[::-1], tuple(n + i for i in range(n))]
    for i in range(n):
        j = (i + 1) % n
        F.append((i, j, n + j, n + i))
    return V, F


def spike(base, direction, length, rx, ry, bend=None, n=5):
    base = np.asarray(base, float)
    d = np.asarray(direction, float)
    d /= np.linalg.norm(d)
    up_ref = np.array([0.0, -1.0, 0.0]) if abs(d[1]) < 0.85 else np.array([1.0, 0.0, 0.0])
    s = np.cross(d, up_ref)
    s /= np.linalg.norm(s)
    u = np.cross(s, d)
    b = np.zeros(3) if bend is None else np.asarray(bend, float)
    rings = []
    for t, sx, sy in ((0.0, 0.9, 0.85), (0.36, 1.0, 0.92), (0.72, 0.56, 0.52)):
        c = base + d * (length * t) + b * (t * t)
        rings.append(sring(c, s, u, rx * sx, ry * sy, n, p=1.8, ph=math.pi / n))
    tip = base + d * length + b
    V, F = loft(rings, cap0=True, cap1=False)
    ti = len(V)
    V = np.concatenate([V, [tip]])
    b0 = (len(rings) - 1) * n
    F += [(b0 + j, b0 + (j + 1) % n, ti) for j in range(n)]
    return V, F


class Build:
    def __init__(self, name):
        self.name = name
        self.v, self.f, self.c, self.sm, self.w, self.k = [], [], [], [], [], []

    def add(self, VF, color, weight, mirror=False, smooth=True, fix=True, vcol=None, ao=1.0):
        V, F = np.asarray(VF[0], float), VF[1]
        if fix:
            F = orient(V, F)
        if vcol is not None:                                       # 每頂點顏色
            vc = [lin(c) for c in vcol]
            fc = [[vc[i] for i in f] for f in F]
        else:
            fc = [[lin(color(i, V[list(f)].mean(0)) if callable(color) else color)] * len(f) for i, f in enumerate(F)]
        w = weight(V) if callable(weight) else {weight: np.ones(len(V))}
        w = {k: np.broadcast_to(a, (len(V),)) for k, a in w.items()}
        self._push(V, F, fc, w, smooth, ao)
        if mirror:
            sw = {(k[:-2] + ('_R' if k.endswith('_L') else '_L')) if k[-2:] in ('_L', '_R') else k: a for k, a in w.items()}
            self._push(V * (-1, 1, 1), [f[::-1] for f in F], [c[::-1] for c in fc], sw, smooth, ao)

    def _push(self, V, F, fc, w, smooth, ao):
        b = sum(len(a) for a in self.v)
        self.v.append(V)
        self.k.append(np.full(len(V), ao))
        self.f += [tuple(i + b for i in f) for f in F]
        self.c += fc
        self.sm += [smooth] * len(F)
        self.w.append((b, len(V), w))

    def finish(self, mat, sharp=42):
        V = np.concatenate(self.v)
        ob = rk.mesh_object(self.name, V, self.f, mat)
        me = ob.data
        assert len(me.polygons) == len(self.f), self.name + ' 有退化面'
        me.set_sharp_from_angle(angle=math.radians(sharp))
        me.polygons.foreach_set('use_smooth', self.sm)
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
        c = c * (np.array([0.50, 0.45, 0.54]) * (1 - k) + k)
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


def face_to(V, F, d):
    out = []
    d = np.array(d)
    for f in F:
        n = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])
        if len(f) > 3:
            n = n + np.cross(V[f[2]] - V[f[0]], V[f[3]] - V[f[0]])
        out.append(tuple(f) if n @ d > 0 else tuple(f[::-1]))
    return V, out


def ribbon(tree, pts, d, width, off=0.0025, step=0.014, tent=True):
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


def decal(tree, V2, F, d, off, sx=0.014, sz=0.022, right=(1, 0, 0), org=(0, 0, 0)):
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
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(x * no[0], x * no[1], 0), plane_no=no, dist=1e-5)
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
    a = smoothstep(0.90, 1.02, z)
    b = smoothstep(1.06, 1.20, z)
    w = {'hips': 1 - a, 'spine': a * (1 - b), 'chest': a * b}
    cl = 0.60 * smoothstep(0.068, 0.145, np.abs(x)) * smoothstep(1.18, 1.31, z)
    for sd, m in (('_L', x > 0), ('_R', x <= 0)):
        w = mix(w, {'clavicle' + sd: 1.0}, cl * m)
    return mix(w, {'neck': 1.0}, 0.52 * smoothstep(1.32, 1.38, z))


def w_skirt(V):
    x, y, z = V.T
    k = smoothstep(0.0, 0.34, 0.90 - z)
    lr = smoothstep(-0.05, 0.05, x)
    # 後長裙片多綁 belt/hips，蹲滑時自然向後飄不穿腿
    back = smoothstep(0.02, 0.12, y)
    base = mix({'hips': np.ones(len(V))}, {'belt': np.ones(len(V))}, 0.55 * back * k)
    return mix(base, {'thigh_L': lr, 'thigh_R': 1 - lr}, 0.52 * k * (1 - 0.45 * back))


def w_arm(V):
    s = (V - S) @ AD
    k = 1 - smoothstep(-0.06, 0.02, s)
    e = smoothstep(L1 - 0.045, L1 + 0.045, s)
    h = smoothstep(L1 + L2 - 0.030, L1 + L2 + 0.014, s)
    return {'clavicle_L': k * 0.55, 'upperarm_L': (1 - k * 0.55) * (1 - e), 'forearm_L': e * (1 - h), 'hand_L': e * h}


def w_finger(a, kn, jt):
    def f(V):
        u = (V - W) @ AD
        k1 = smoothstep(kn - 0.008, kn + 0.008, u)
        k2 = smoothstep(jt - 0.008, jt + 0.008, u)
        return {'hand_L': 1 - k1, a + '1_L': k1 * (1 - k2), a + '2_L': k1 * k2}
    return f


def w_leg(V):
    z = V[:, 2]
    t = 1 - smoothstep(0.79, 0.88, z)
    k = 1 - smoothstep(0.40, 0.51, z)
    f = 1 - smoothstep(0.075, 0.130, z)
    return {'hips': 1 - t, 'thigh_L': t * (1 - k), 'shin_L': t * k * (1 - f), 'foot_L': t * k * f}


def w_pelvis(V):
    x, z = V[:, 0], V[:, 2]
    k = 0.65 * (1 - smoothstep(0.72, 0.85, z)) * smoothstep(0.0, 0.07, np.abs(x))
    return {'hips': 1 - k, 'thigh_L': k * (x > 0), 'thigh_R': k * (x <= 0)}


def w_neck(V):
    z = V[:, 2]
    a = smoothstep(1.30, 1.34, z)
    b = smoothstep(1.38, 1.43, z)
    return {'chest': 1 - a, 'neck': a * (1 - b), 'head': a * b}


# ============================================================ U_Body：哥德舞台連身裙（灰白胸衣＋棕褐束腰＋燕尾高開衩裙擺＋條紋過膝襪＋黑綁帶短靴）
body = Build('U_Body')
FRONT = (0, 1, 0)

# 脖子與黑色領環＋金色吊墜
NECK = [(1.315, 0.010, 0.043), (1.350, 0.006, 0.039), (1.395, 0.002, 0.039), (1.435, 0.002, 0.041)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.02, 16, 2.0) for z, y, r in NECK]), SKIN, w_neck, ao=0.75)
body.add(loft([sring((0, 0.006, z), (1, 0, 0), (0, -1, 0), r, r * 1.04, 20, 2.1) for z, r in ((1.315, 0.068), (1.338, 0.056), (1.366, 0.0455), (1.374, 0.0450))]),
         lambda i, c: GOLD if i // 20 == 2 else CHOKER, 'neck', ao=0.45)
body.add(sphere((0, -0.050, 1.320), 0.009, 6, 4), GOLD, 'chest', ao=0.25)

# 上身（胸衣灰白＋束腰棕褐＋肩領深黑）
N_T = 30
TORSO = [
    (0.880, 0.118, 0.088, 0.094), (0.935, 0.106, 0.080, 0.086), (0.995, 0.098, 0.075, 0.082),
    (1.060, 0.104, 0.082, 0.086), (1.135, 0.120, 0.094, 0.092), (1.205, 0.128, 0.094, 0.094),
    (1.265, 0.136, 0.086, 0.092), (1.312, 0.116, 0.072, 0.080), (1.335, 0.074, 0.055, 0.065),
]
TV, TF = loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.2, 0, yb) for z, hw, yf, yb in TORSO])


def torso_col(i, c):
    z = c[2]
    if z < 1.075:
        return CORSET
    if z < 1.095:
        return CORSET_D
    if z < 1.258:
        return BODICE
    return DRESS


body.add((TV, TF), torso_col, w_torso, ao=0.65)
TT = bvh_of((TV, TF))

# 胸前：黑色荷葉門襟、金釦、細金線；束腰交叉綁繩與金扣皮帶
body.add(ribbon(TT, [(0, 0, 1.095), (0, 0, 1.262)], FRONT, 0.030, 0.0035, 0.012), CHOKER, w_torso, fix=False, ao=0.35)
for sx in (-0.021, 0.021):
    body.add(ribbon(TT, [(sx + 0.003 * (-1) ** i, 0, z) for i, z in enumerate(np.linspace(1.095, 1.262, 12))], FRONT, 0.008, 0.0060, 0.010), DRESS, w_torso, fix=False, ao=0.3)
for z in np.linspace(1.115, 1.245, 5):
    body.add(sphere((0, cast(TT, (0, -0.4, z), FRONT)[0][1] - 0.006, z), 0.0052, 8, 5), GOLD, w_torso, ao=0.2)
for sx in (-0.052, 0.052):
    body.add(ribbon(TT, [(sx, 0, 1.098), (sx * 1.12, 0, 1.258)], FRONT, 0.0035, 0.0025, 0.012), GOLD, w_torso, fix=False, ao=0.3)
    body.add(ribbon(TT, [(sx * 1.45, 0, 1.098), (sx * 1.60, 0, 1.250)], FRONT, 0.0030, 0.0025, 0.012), (150, 140, 142), w_torso, fix=False, ao=0.3)
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw + 0.004, yf + 0.004, N_T, 2.2, 0, yb + 0.004) for z, hw, yf, yb in ((1.076, 0.1070, 0.0845, 0.0872), (1.090, 0.1100, 0.0868, 0.0882))], False, False), GOLD, w_torso, ao=0.35)
for a, b in zip(np.linspace(0.905, 1.045, 7)[:-1], np.linspace(0.905, 1.045, 7)[1:]):
    for sg in (1, -1):
        body.add(ribbon(TT, [(-0.020 * sg, 0, a), (0.020 * sg, 0, b)], FRONT, 0.0042, 0.0035, 0.012), GOLD, w_torso, fix=False, ao=0.3)
for sx in (-0.024, 0.024, -0.062, 0.062):
    body.add(ribbon(TT, [(sx, 0, 0.900), (sx * 1.04, 0, 1.068)], FRONT, 0.0050, 0.0025, 0.012), CORSET_D, w_torso, fix=False, ao=0.35)
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.2, 0, yb) for z, hw, yf, yb in ((0.884, 0.121, 0.091, 0.097), (0.886, 0.126, 0.096, 0.102), (0.908, 0.121, 0.092, 0.098), (0.909, 0.114, 0.086, 0.092))], False, False), DRESS_D, 'hips', ao=0.4)
for sx in (-0.050, 0.050):
    body.add(box_vf((sx, -0.090, 0.897), 0.020, 0.010, 0.022), GOLD, 'hips', ao=0.25)
# 胸口黑色蝴蝶結與暗紅寶石
BW = np.array([0.0, -0.092, 1.272])
for sg in (1, -1):
    body.add(loft([sring(BW + (sg * x, y, z), (0, 0, 1), (0, 1, 0), h, 0.006, 8) for x, y, z, h in ((0.003, 0, 0, 0.007), (0.018, -0.006, 0.003, 0.017), (0.036, 0.002, 0.005, 0.021), (0.043, 0.008, 0.005, 0.014))]), DRESS_D, 'chest', ao=0.3)
    body.add(loft([sring(BW + (sg * x, y, z), (1, 0, 0), (0, 1, 0), h, 0.003, 6) for x, y, z, h in ((0.004, 0, -0.004, 0.005), (0.014, -0.004, -0.030, 0.009), (0.020, -0.002, -0.056, 0.012))]), DRESS, 'chest', ao=0.3)
body.add(sphere(BW + (0, -0.006, 0), 0.0100, 10, 7), CRIMSON, 'chest', ao=0.15)

# 黑色短褲（高開衩前片底下乾淨俐落）
PELV = [(0.880, 0.114, 0.086, 0.092), (0.800, 0.122, 0.088, 0.096), (0.720, 0.116, 0.084, 0.092)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 14, 2.2, 0, yb) for z, hw, yf, yb in PELV]), DRESS_D, w_pelvis, ao=0.45)
for sg, bone in ((1, 'thigh_L'), (-1, 'thigh_R')):
    sh_r = [sring((sg * 0.076, 0.006, z), (1, 0, 0), (0, -1, 0), rx, ry, 10, 2.1) for z, rx, ry in ((0.81, 0.068, 0.074), (0.71, 0.071, 0.076))]
    body.add(loft(sh_r), DRESS, bone, ao=0.45)

# 低面數片狀高-低燕尾哥德裙擺（前短露腿與短褲、後長垂至膝後；暗紅內襯＋金邊！）
def skirt_layer(z_top, z_front, z_back, r0, r1, pleats, a_start, a_end, outer_col, inner_col, edge_col, edge_h=0.014, amp=0.016, inset=0.0):
    """百褶裙片：褶深隨高度變大，下擺與開口只留一道細邊"""
    nj = int(round(pleats * (a_end - a_start) / 360)) * 4 + 1
    angs = np.radians(np.linspace(a_start, a_end, nj))
    full = a_end - a_start >= 359.9
    ts = (0.0, 0.16, 0.36, 0.58, 0.80, None, 1.0)
    outer, inner = [], []
    for t0 in ts:
        ro, rin = [], []
        for j, a in enumerate(angs):
            sa, ca = math.sin(a), math.cos(a)
            zb = z_front + (z_back - z_front) * (max(0.0, (1.0 - ca) * 0.5) ** 1.25)
            t = 1 - edge_h / (z_top - zb) if t0 is None else t0
            saw = (0.0, 0.85, 1.0, 0.30)[j % 4]                      # 褶：緩升急落
            rad = r0 + (r1 - r0) * (t ** 1.12) - inset + amp * (saw - 0.5) * min(1, t * 1.5)
            x, y = sa * rad * 1.04, -ca * rad * (0.80 if ca > 0 else 0.96)
            z = z_top + (zb - z_top) * t + 0.004 * saw * t
            ro.append((x, y, z))
            k = 1 - 0.0045 / math.hypot(x, y)
            rin.append((x * k, y * k, z + 0.001))
        outer.append(ro)
        inner.append(rin)
    V = np.array([q for r in outer for q in r] + [q for r in inner for q in r], float)
    no, rows = len(ts) * nj, len(ts)
    F, fc = [], []
    shade = lambda c, j: tuple(np.array(c) * (1.0, 1.10, 0.92, 0.72)[j % 4])
    for i in range(rows - 1):
        for j in range(nj - 1):
            a = i * nj + j
            edge = i == rows - 2 or (not full and j in (0, nj - 2))
            F.append((a, a + nj, a + nj + 1, a + 1))
            fc.append(edge_col if edge else shade(outer_col, j))
            b = no + a
            F.append((b, b + 1, b + nj + 1, b + nj))
            fc.append(edge_col if edge else shade(inner_col, j))
    a0 = (rows - 1) * nj
    for j in range(nj - 1):
        F.append((a0 + j, no + a0 + j, no + a0 + j + 1, a0 + j + 1))
        fc.append(edge_col)
    if not full:
        for i in range(rows - 1):
            for j in (0, nj - 1):
                a, b = i * nj + j, i * nj + j + nj
                F.append((a, no + a, no + b, b) if j == 0 else (a, b, no + b, no + a))
                fc.append(edge_col)
    return V, F, fc


for q in (dict(z_top=0.892, z_front=0.700, z_back=0.420, r0=0.124, r1=0.262, pleats=18, a_start=42, a_end=318, outer_col=(74, 20, 32), inner_col=CRIMSON, edge_col=GOLD, edge_h=0.012, amp=0.020),      # 長燕尾
          dict(z_top=0.900, z_front=0.722, z_back=0.640, r0=0.126, r1=0.236, pleats=18, a_start=0, a_end=360, outer_col=CRIMSON, inner_col=(84, 16, 26), edge_col=GOLD, edge_h=0.007),                       # 暗紅荷葉層
          dict(z_top=0.905, z_front=0.758, z_back=0.690, r0=0.129, r1=0.232, pleats=18, a_start=0, a_end=360, outer_col=DRESS, inner_col=DRESS_D, edge_col=GOLD, edge_h=0.007)):                           # 黑色上層
    V_, F_, C_ = skirt_layer(**q)
    body.add((V_, F_), lambda i, c, C_=C_: C_[i], w_skirt, fix=False, ao=0.58)


# 腿部：修長大腿 + 黑白條紋過膝襪 + 黑色高跟短靴
N_L = 16
LEG = [(0.840, 0.056, 0.064), (0.760, 0.064, 0.070), (0.680, 0.062, 0.067), (0.580, 0.054, 0.059),
       (0.495, 0.047, 0.051), (0.455, 0.045, 0.049), (0.370, 0.046, 0.050), (0.285, 0.041, 0.045),
       (0.210, 0.036, 0.040), (0.145, 0.033, 0.037), (0.095, 0.033, 0.036), (0.055, 0.031, 0.034)]


def leg_c(z):
    return np.array([np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[0], KNEE[0], HIP[0]]),
                     np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[1], KNEE[1], HIP[1]]), z])


def leg_color(i, c):
    z = c[2]
    if z < 0.175:
        return BOOT
    if z > 0.595:
        return SKIN
    if z > 0.565:
        return STRIPE
    return STRIPE if i % N_L % 2 == 0 else SOCK                    # 條紋過膝襪：深淺直條


LV, LF = loft([sring(leg_c(z), (1, 0, 0), (0, -1, 0), rx, ry, N_L, 2.05) for z, rx, ry in LEG])
body.add((LV, LF), leg_color, w_leg, ao=0.58)
body.add((LV * (-1, 1, 1), [f[::-1] for f in LF]), leg_color, lambda V: {k.replace('_L', '_R'): v for k, v in w_leg(V).items()}, ao=0.58)

# 靴身綁帶環
for sg, bone in ((1, 'shin_L'), (-1, 'shin_R')):
    for z, r in ((0.145, 0.040), (0.190, 0.043)):
        body.add(loft([sring(leg_c(z) * (sg, 1, 1), (1, 0, 0), (0, -1, 0), r * sg, r * 1.05, N_L, 2.0),
                       sring((leg_c(z) + (0, 0, 0.015)) * (sg, 1, 1), (1, 0, 0), (0, -1, 0), r * sg, r * 1.05, N_L, 2.0)]), BOOT, bone, ao=0.45)

ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())


def foot(P):
    return np.asarray(P) @ ZS.T + (ANK[0], ANK[1], 0)


SHOE_S = [(0.066, 0.020, 0.024, 0.072), (0.046, 0.030, 0.020, 0.088), (0.008, 0.033, 0.018, 0.086),
          (-0.038, 0.034, 0.016, 0.068), (-0.086, 0.035, 0.014, 0.054), (-0.132, 0.031, 0.014, 0.044),
          (-0.162, 0.022, 0.016, 0.036), (-0.176, 0.010, 0.018, 0.028)]


def shoe():
    rs = [sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, 8, 2.2) for y, hw, z0, z1 in SHOE_S]
    V, F = loft(rs)
    return foot(V), F


def sole():
    rs = []
    for z, g in ((0.0, 0.001), (0.015, 0.003)):
        side = [(hw + g, y) for y, hw, *_ in SHOE_S]
        pts = [(0, 0.074 + g)] + side + [(0, -0.184 - g)] + [(-x, y) for x, y in side[::-1]]
        rs.append([(x, y, z) for x, y in pts])
    return foot(loft(rs)[0]), loft(rs)[1]


body.add(shoe(), BOOT, 'foot_L', mirror=True, ao=0.45)
body.add(sole(), SOLE, 'foot_L', mirror=True, ao=0.45)
# 小方跟
body.add(box_vf(foot([(0, 0.044, 0.018)])[0], 0.038, 0.036, 0.036, ZS), GOLD, 'foot_L', mirror=True, ao=0.4)

# ============================================================ U_Arms：哥德泡袖＋暗紅荷葉袖口＋纖細手腕與手掌
arms_b = Build('U_Arms')


N_A = 16


def arm_ring(s, r, n=N_A, flat=1.0, p=2.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n, p)


SLV = [(-0.036, 0.020), (-0.010, 0.044), (0.040, 0.056), (0.095, 0.052), (0.140, 0.036),
       (0.240, 0.034), (0.340, 0.035), (0.405, 0.048), (0.432, 0.058), (0.436, 0.044), (0.400, 0.032)]
arms_b.add(loft([arm_ring(s, r, N_A) for s, r in SLV]),
           lambda i, c: CRIMSON if i // N_A in (8, 9) else (GOLD if i // N_A == 7 else DRESS), w_arm, mirror=True, ao=0.6)
ARM = [(0.395, 0.027), (0.450, 0.024), (0.478, 0.022)]
arms_b.add(loft([arm_ring(s, r, 8, 1.04) for s, r in ARM]), SKIN, w_arm, mirror=True, ao=0.6)


def pring(u, v0, v1, th, w0=0.0, n=10, p=2.5):
    return sring(hand_pt(u, (v0 + v1) / 2, w0), AT, AN, (v1 - v0) / 2, th / 2, n, p)


HK = 0.87
PALM = [tuple(HK * x for x in r) for r in
        ((-0.028, -0.020, 0.020, 0.030, 0), (0.006, -0.024, 0.025, 0.028, 0.001),
         (0.046, -0.032, 0.033, 0.025, 0.0), (0.075, -0.032, 0.032, 0.019, -0.002),
         (0.088, -0.029, 0.029, 0.013, -0.004))]
arms_b.add(loft([pring(*r) for r in PALM]), SKIN, w_arm, mirror=True, ao=0.55)


def finger(v, vt, r, kn, jt, tip, wf, w0=-0.003):
    rows = [(kn - 0.015, r * 0.96), (kn, r * 1.08), (jt, r * 1.0), (tip - 0.008, r * 0.78), (tip, r * 0.34)]
    arms_b.add(loft([sring(hand_pt(u, v + (vt - v) * max(0.0, (u - kn) / (tip - kn)), w0), AT, AN, q, q, 5) for u, q in rows]), SKIN, wf, mirror=True, ao=0.6)


finger(V_A, 0.023, 0.0080, KN_A, J_A, 0.156, w_finger('fingerA', KN_A, J_A))
finger(V_M, 0.007, 0.0082, KN_M, J_M, 0.165, w_finger('fingerM', KN_M, J_M))
finger(-0.009, -0.010, 0.0078, KN_B, J_B, 0.154, w_finger('fingerB', KN_B, J_B))
finger(-0.025, -0.026, 0.0068, KN_B, J_B, 0.136, w_finger('fingerB', KN_B, J_B))


def thumb():
    a, b = hand_pt(*TH1), hand_pt(*TH2)
    ln = np.linalg.norm(b - a)
    d = (b - a) / ln
    s = np.cross(d, AN)
    s /= np.linalg.norm(s)
    n = np.cross(s, d)
    rows = [(-0.012, 0.0105), (0.0, 0.012), (ln, 0.0095), (ln + 0.022, 0.0075), (ln + 0.028, 0.003)]
    V, F = loft([sring(a + d * u, s, n, r, r, 6) for u, r in rows])

    def wt(P):
        u = (P - a) @ d
        k1 = smoothstep(-0.010, 0.008, u)
        k2 = smoothstep(ln - 0.008, ln + 0.008, u)
        return {'hand_L': 1 - k1, 'thumb1_L': k1 * (1 - k2), 'thumb2_L': k1 * k2}
    arms_b.add((V, F), SKIN, wt, mirror=True, ao=0.6)


thumb()

# ============================================================ U_Head：紫羅蘭眼瞳 + 淺金微捲長髮
head = Build('U_Head')
kit = ak.Kit(head, loft, sring, decal, ribbon, bvh_of, 0.064, SKIN, HAIR_L, HAIR_D, HAIR_T)
FT = kit.face()
kit.eyes((78, 44, 142), EYE_COL, (186, 146, 246), (228, 206, 255), (44, 24, 88), (92, 62, 72), HAIR_S, (188, 92, 104), 0.0015)
for sg in (1, -1):                                                 # 耳朵
    EC = np.array([sg * 0.0865, 0.012, 1.452])
    e_o, e_y, e_z = np.array([sg * 0.94, 0.30, 0]), np.array([-sg * 0.30, 0.94, 0]), np.array([0, 0.12, 0.99])
    head.add(loft([EC + e_o * o + (np.cos(np.arange(10) * math.pi / 5) * ry)[:, None] * e_y + (np.sin(np.arange(10) * math.pi / 5) * rz)[:, None] * e_z
                   for o, ry, rz in ((-0.010, 0.010, 0.018), (0.006, 0.0140, 0.0235), (0.0105, 0.0125, 0.0215), (0.0060, 0.0065, 0.0130))]), SKIN, 'head', ao=0.35)

# 暗紅耳墜
head.add(sphere((0.0955, 0.002, 1.424), 0.0042, 8, 5), GOLD, 'head', mirror=True, ao=0.2)
head.add(sphere((0.0955, 0.002, 1.409), 0.0078, 10, 6), CRIMSON, 'head', mirror=True, ao=0.2)

# 淺金微捲長髮：髮殼、瀏海、垂到胸前的鬢髮、披到腰上的後髮
def w_hair_back(V):
    z = V[:, 2]
    k = smoothstep(1.18, 1.46, z)
    return {'head': k, 'chest': (1 - k) * 0.72, 'spine': (1 - k) * 0.28}


def w_side(V):
    a = 1 - smoothstep(1.24, 1.42, V[:, 2])
    return {'head': 1 - a, 'chest': a}


kit.cap()
for q in ((-0.090, 1.362, -0.010, 0.0200, 0.25), (-0.068, 1.396, 0.010, 0.0215, 0.0), (-0.046, 1.410, 0.012, 0.0190, 0.22), (-0.022, 1.398, 0.018, 0.0190, 0.05), (0.004, 1.414, 0.020, 0.0170, 0.28),
          (0.026, 1.408, 0.016, 0.0185, 0.0), (0.048, 1.402, 0.012, 0.0195, 0.20), (0.070, 1.388, 0.008, 0.0215, 0.05), (0.090, 1.358, 0.010, 0.0200, 0.25), (-0.034, 1.420, 0.016, 0.0095, 0.10), (0.014, 1.402, 0.024, 0.0090, 0.0)):
    kit.bang(*q)
for sg in (1, -1):
    kit.lock([(sg * 0.040, -0.034, 1.598), (sg * 0.088, -0.054, 1.545), (sg * 0.106, -0.064, 1.462), (sg * 0.102, -0.074, 1.370), (sg * 0.114, -0.092, 1.285), (sg * 0.098, -0.110, 1.205), (sg * 0.114, -0.104, 1.130)], 0.0195, 0.02, w_side, 0.55, 8, 16)
    kit.lock([(sg * 0.050, -0.020, 1.596), (sg * 0.096, -0.034, 1.535), (sg * 0.113, -0.040, 1.452), (sg * 0.119, -0.044, 1.350), (sg * 0.134, -0.066, 1.255), (sg * 0.120, -0.094, 1.180)], 0.0130, 0.28, w_side, 0.55, 6, 12)
    kit.lock([(sg * 0.036, 0.006, 1.596), (sg * 0.094, 0.008, 1.535), (sg * 0.117, 0.012, 1.442), (sg * 0.124, 0.050, 1.330), (sg * 0.152, 0.092, 1.225), (sg * 0.132, 0.118, 1.125), (sg * 0.158, 0.120, 1.035)], 0.0280, 0.15, w_hair_back, 0.5, 8, 16)
    kit.lock([(sg * 0.040, 0.030, 1.596), (sg * 0.096, 0.044, 1.530), (sg * 0.126, 0.052, 1.432), (sg * 0.142, 0.096, 1.320), (sg * 0.176, 0.112, 1.220), (sg * 0.160, 0.136, 1.130), (sg * 0.188, 0.130, 1.075)], 0.0165, 0.30, w_hair_back, 0.55, 6)
for x, r, k, z1, w in ((0.0, 0.049, 0.0, 0.985, 0.016), (0.040, 0.039, 0.18, 1.015, 0.014), (-0.042, 0.039, 0.14, 1.000, 0.017), (0.078, 0.038, 0.02, 1.040, 0.017), (-0.078, 0.038, 0.05, 1.025, 0.015), (0.112, 0.032, 0.20, 1.075, 0.013), (-0.112, 0.032, 0.18, 1.060, 0.016)):
    y = -0.28 * max(0, abs(x) - 0.03)
    kit.lock([(x * 0.45, 0.036, 1.600), (x * 0.86, 0.108 + y, 1.545), (x, 0.138 + y, 1.452), (x * 1.08 + w * 0.3, 0.142 + y, 1.340), (x * 1.14 - w, 0.150 + y, 1.235), (x * 1.18 + w, 0.152 + y, 1.130), (x * 1.20 - w * 0.4, 0.144 + y, z1)], r, k, w_hair_back, 0.56, 8, 18)
for x, w, z1, r in ((0.022, 0.018, 1.075, 0.018), (-0.020, 0.021, 1.050, 0.018), (0.064, 0.015, 1.110, 0.016), (-0.062, 0.020, 1.120, 0.016)):
    kit.lock([(x * 0.6, 0.050, 1.602), (x * 0.9, 0.126, 1.542), (x * 1.3, 0.162, 1.412), (x * 1.4 - w * 0.4, 0.168, 1.300), (x * 1.5 + w, 0.178, 1.190), (x * 1.5 - w * 0.5, 0.172, z1)], r, 0.0, w_hair_back, 0.55, 6, 14, tip=0.5)

# ============================================================ U_Guitar：黑金 Offset 電吉他（對照三視圖 Jazzmaster/Jaguar）
guitar_b = Build('U_Guitar')
# 建在局部座標（琴頸沿 +Z，琴面朝 -Y，琴體中心在原點附近），掛在 'guitar' 骨頭下
G_ORIGIN = np.array([0.04, -0.22, 1.00])

# Offset 流線琴體輪廓 (x, z)
G_POLY = [
    (-0.075, -0.215), (0.040, -0.225), (0.145, -0.170), (0.175, -0.060),
    (0.115, 0.030), (0.142, 0.140), (0.088, 0.215), (0.048, 0.165),
    (0.038, 0.115), (-0.038, 0.115), (-0.056, 0.175), (-0.118, 0.160),
    (-0.148, 0.050), (-0.105, -0.045), (-0.162, -0.135),
]
def rounded(P, k=4):
    """把控制點折線變成平滑的封閉曲線"""
    P, n = np.array(P, float), len(P)
    out = []
    for i in range(n):
        a, b, c, d = P[i - 1], P[i], P[(i + 1) % n], P[(i + 2) % n]
        for t in np.arange(k) / k:
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return out


G_POLY = rounded(G_POLY)
guitar_b.add(extrude_poly(G_POLY, -0.022, 0.022), lambda i, c: GUITAR_TRIM if i < 2 and False else GUITAR_BODY, 'guitar', ao=0.45)
# 暗紫電音邊線
G_EDGE = [(x * 1.03, z * 1.02) for x, z in G_POLY]
guitar_b.add(extrude_poly(G_EDGE, -0.006, 0.006), GUITAR_TRIM, 'guitar', ao=0.25)

# 金色護板 (Pickguard)
PG_POLY = [
    (-0.052, -0.105), (0.065, -0.115), (0.120, -0.045), (0.082, 0.065),
    (0.052, 0.130), (-0.028, 0.110), (-0.065, 0.025),
]
PG_POLY = rounded(PG_POLY, 3)
guitar_b.add(extrude_poly(PG_POLY, -0.026, -0.021), GUITAR_GOLD, 'guitar', ao=0.3)

# 金色琴橋、雙拾音器、旋鈕
guitar_b.add(box_vf((0.0, -0.028, -0.055), 0.095, 0.014, 0.024), GUITAR_GOLD, 'guitar', ao=0.25)
for pz in (0.015, 0.078):
    guitar_b.add(box_vf((0.0, -0.028, pz), 0.082, 0.010, 0.020), SILVER, 'guitar', ao=0.25)
for kx, kz in ((0.092, -0.095), (0.068, -0.145), (0.036, -0.168)):
    guitar_b.add(box_vf((kx, -0.031, kz), 0.018, 0.016, 0.018), GUITAR_GOLD, 'guitar', ao=0.2)

# 琴頸與深色指板
guitar_b.add(box_vf((0.0, -0.004, 0.340), 0.046, 0.024, 0.480), GUITAR_NECK, 'guitar', ao=0.45)
guitar_b.add(box_vf((0.0, -0.018, 0.340), 0.048, 0.008, 0.480), GUITAR_BOARD, 'guitar', ao=0.35)
# 銀色琴衍 (Frets)
for fz in np.linspace(0.145, 0.545, 9):
    guitar_b.add(box_vf((0.0, -0.023, float(fz)), 0.048, 0.003, 0.004), SILVER, 'guitar', ao=0.2)
# 金銀琴弦（4 條簡明清晰）
for sx in (-0.015, -0.005, 0.005, 0.015):
    guitar_b.add(box_vf((sx, -0.027, 0.255), 0.0025, 0.0025, 0.620), SILVER, 'guitar', ao=0.15)
# 流線琴頭與弦鈕
HS_POLY = [(-0.024, 0.575), (0.024, 0.575), (0.042, 0.680), (0.020, 0.745), (-0.018, 0.725), (-0.036, 0.640)]
guitar_b.add(extrude_poly(HS_POLY, -0.016, 0.012), GUITAR_BODY, 'guitar', ao=0.35)
guitar_b.add(box_vf((0.002, -0.018, 0.655), 0.032, 0.005, 0.095), GUITAR_GOLD, 'guitar', ao=0.25)
for pz in np.linspace(0.600, 0.710, 6):
    guitar_b.add(box_vf((-0.038, -0.004, float(pz)), 0.022, 0.010, 0.010), SILVER, 'guitar', ao=0.2)

# 把吉他移到 G_ORIGIN 附近（預設 rest 位置）
guitar_b.v = [v + G_ORIGIN for v in guitar_b.v]

# ------------------------------------------------------------ 建立物件與烘 AO
mat = rk.material('UikaMat', rough=0.68, vcol=True)
mat_guitar = rk.material('UikaGuitar', rough=0.28, metal=0.45, vcol=True)
OBS = {}
for b, ang in ((body, 42), (head, 44), (arms_b, 48), (guitar_b, 42)):
    OBS[b.name] = b.finish(mat_guitar if b is guitar_b else mat, ang)

golden = np.pi * (3 - np.sqrt(5))
kk = np.arange(16)
rr = np.sqrt((kk + 0.5) / 16)
HEMI = np.stack([rr * np.cos(kk * golden), rr * np.sin(kk * golden), np.sqrt(1 - rr ** 2)], 1)


def bake_ao(builds, dist, low=0.30):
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
            st = Vector(p + n * 0.006)
            s = 0.0
            for h in HEMI:
                d = tree.ray_cast(st, q @ Vector(h), dist)[3]
                if d is not None:
                    s += (1 - d / dist) ** 0.6
            ao[i] = 1 - s / len(HEMI)
        ao = np.clip(ao * 1.18, low, 1) ** 1.05
        ao *= 0.88 + 0.12 * smoothstep(0.0, 1.0, co[:, 2])
        b.paint(o, ao)


bake_ao([body, head, arms_b], 0.12, 0.30)
guitar_b.paint(OBS['U_Guitar'], np.ones(len(OBS['U_Guitar'].data.vertices)))
MESH = [OBS[n] for n in ('U_Body', 'U_Head', 'U_Arms', 'U_Guitar')]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, 'TOTAL', sum(TRIS.values()))

# ============================================================ 骨架（41 根骨頭標準階層 + guitar）
SIGN0 = Vector((0, -0.280, 1.140))
bones = [
    ('root', (0, 0, 0), (0, 0, 0.2), None),
    ('hips', (0, 0.008, 0.845), (0, 0.008, 0.945), 'root'),
    ('spine', (0, 0.008, 0.945), (0, 0.006, 1.095), 'hips'),
    ('chest', (0, 0.006, 1.095), (0, 0.010, 1.305), 'spine'),
    ('neck', (0, 0.010, 1.310), (0, 0.004, 1.395), 'chest'),
    ('head', (0, 0.004, 1.395), (0, 0, 1.605), 'neck'),
    ('eye', EYE, EYE + Vector((0, -0.08, 0)), 'head'),
    ('sign', SIGN0, SIGN0 + Vector((0, -0.08, 0)), 'chest'),
    ('belt', (0, 0.14, 0.92), (0, 0.24, 0.56), 'hips'),
]
for side, sg in (('_L', 1), ('_R', -1)):
    f = lambda p: (float(p[0]) * sg, float(p[1]), float(p[2]))
    bones += [
        ('clavicle' + side, f((0.025, 0.004, 1.300)), f(S), 'chest'),
        ('upperarm' + side, f(S), f(E), 'clavicle' + side),
        ('forearm' + side, f(E), f(W), 'upperarm' + side),
        ('hand' + side, f(W), f(hand_pt(0.072, 0, 0)), 'forearm' + side),
        ('fingerA1' + side, f(hand_pt(KN_A, V_A, -0.003)), f(hand_pt(J_A, 0.024, -0.003)), 'hand' + side),
        ('fingerA2' + side, f(hand_pt(J_A, 0.024, -0.003)), f(hand_pt(0.156, 0.023, -0.003)), 'fingerA1' + side),
        ('fingerM1' + side, f(hand_pt(KN_M, V_M, -0.003)), f(hand_pt(J_M, 0.008, -0.003)), 'hand' + side),
        ('fingerM2' + side, f(hand_pt(J_M, 0.008, -0.003)), f(hand_pt(0.165, 0.007, -0.003)), 'fingerM1' + side),
        ('fingerB1' + side, f(hand_pt(KN_B, -0.017, -0.003)), f(hand_pt(J_B, -0.016, -0.003)), 'hand' + side),
        ('fingerB2' + side, f(hand_pt(J_B, -0.016, -0.003)), f(hand_pt(0.136, -0.017, -0.003)), 'fingerB1' + side),
        ('thumb1' + side, f(hand_pt(*TH1)), f(hand_pt(*TH2)), 'hand' + side),
        ('thumb2' + side, f(hand_pt(*TH2)), f(hand_pt(*(TH2 + (TH2 - TH1) * 0.8))), 'thumb1' + side),
        ('thigh' + side, f(HIP), f(KNEE), 'hips'),
        ('shin' + side, f(KNEE), f(ANK), 'thigh' + side),
        ('foot' + side, f(ANK), f(foot([(0, -0.12, 0.025)])[0]), 'shin' + side),
    ]
bones += [
    ('guitar', tuple(G_ORIGIN), tuple(G_ORIGIN + (0, 0, 0.50)), 'hips'),
]
rig = Rig('UikaRig', bones)
rig.bind(*MESH)

# ============================================================ 姿勢工具
SGN = {'_L': 1, '_R': -1}
MX = Matrix.Diagonal((-1, 1, 1))
V3 = lambda *a: Vector(a)
side_vec = lambda v, sd: Vector((float(v[0]) * SGN[sd], float(v[1]), float(v[2])))
full = lambda g: tuple(g) if len(g) == 11 else (*g, g[0], g[1], 0, 0)


def fingers(p, sd, g):
    a1, a2, b1, b2, op, ad, fl, m1, m2, al, ml = full(g)
    ax = lambda v, d: Matrix.Rotation(math.radians(d), 3, Vector(v))
    Y = (0, 1, 0)
    ms = {'fingerA1': ax(AN, al) @ ax(Y, a1), 'fingerA2': ax(Y, a2), 'fingerM1': ax(AN, ml) @ ax(Y, m1), 'fingerM2': ax(Y, m2),
          'fingerB1': ax(Y, b1), 'fingerB2': ax(Y, b2), 'thumb1': ax(AD, op) @ ax(-AN, ad), 'thumb2': ax(AD, fl * 0.5) @ ax(-AN, fl)}
    for n, m in ms.items():
        p.rot(n + sd, m=m if sd == '_L' else MX @ m @ MX)


MISS = []


def arm(p, sd, wrist, f, n, pole, twist=0.5):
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


def legs(p, L=(0, 0, 0), R_=(0, 0, 0), pitch=(0, 0), yaw=(0, 0), out=0.20):
    D = p.D('root')
    Dr = D.to_3x3().normalized()
    for sd, off, pt, yw in (('_L', L, pitch[0], yaw[0]), ('_R', R_, pitch[1], yaw[1])):
        sg = SGN[sd]
        t = side_vec(ANK, sd) + Vector(off)
        rot = (R(z=sg * yw) @ R(x=pt)).to_3x3()
        if pt > 0:
            ball = Vector((0, -0.155, -0.090))
            t = t + ball - R(x=pt).to_3x3() @ ball
        elif pt < 0:
            heel = Vector((0, 0.055, -0.090))
            t = t + heel - R(x=pt).to_3x3() @ heel
        p.ik('thigh' + sd, 'shin' + sd, 'foot' + sd, D @ t, Dr @ Vector((sg * out, -1, 0)), (sg * 0.08, -1, 0), Dr @ rot)


def torso(p, hips=(0, 0, 0), move=(0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head_=(0, 0, 0)):
    p.rot('hips', *hips, move=move)
    p.rot('spine', *spine)
    p.rot('chest', *chest)
    p.rot('neck', *neck)
    p.rot('head', *head_)


sway = lambda t, k=1, ph=0.0: math.sin(2 * math.pi * (t * k) - ph)
lerp_t = lambda a, b, k: tuple(x.lerp(y, k) if isinstance(x, Vector) else x + (y - x) * k for x, y in zip(a, b))
blend = lambda a, b, k: tuple(lerp_t(x, y, k) if isinstance(x, tuple) else x.lerp(y, k) for x, y in zip(a, b))
shift = lambda a, dx=0, dy=0, dz=0: (a[0] + V3(dx, dy, dz),) + a[1:]
put = lambda p, sd, tg, bone='chest': (arm(p, sd, (p.D(bone) if bone else Matrix.Identity(4)) @ tg[0], (p.D(bone).to_3x3() if bone else Matrix.Identity(3)) @ tg[1], (p.D(bone).to_3x3() if bone else Matrix.Identity(3)) @ tg[2], (p.D(bone).to_3x3() if bone else Matrix.Identity(3)) @ tg[3]), fingers(p, sd, tg[4]))


def seq(s, *ks):
    if s <= ks[0][0]:
        return ks[0][1]
    for (t0, a), (t1, b) in zip(ks, ks[1:]):
        if s <= t1:
            return blend(a, b, keys(s, (t0, 0), (t1, 1)))
    return ks[-1][1]


def place_guitar(p, pos_world, neck_dir, face_dir=(0, -1, 0)):
    """直接以世界座標定位電吉他（琴頸指向 neck_dir，琴面朝向 face_dir）"""
    z = Vector(neck_dir).normalized()
    y = -Vector(face_dir).normalized()
    x = y.cross(z)
    if x.length < 1e-4:
        x = Vector((1, 0, 0))
    x.normalize()
    y = z.cross(x).normalized()
    M = Matrix((x, y, z)).transposed()
    p.set_global_rot('guitar', M)
    # 讓 guitar 骨頭原點落在 pos_world
    cur = p.pos('guitar')
    p.rot('guitar', m=p.local.get('guitar', Matrix.Identity(4)).to_3x3(), move=Vector(pos_world) - cur)


FG_RELAX = (18, 24, 24, 30, 12, 8, 12, 20, 26, 0, 0)
FG_GRIP = (72, 88, 76, 92, 46, 26, 36, 74, 90, 0, 0)
FG_OPEN = (4, 8, 6, 10, -6, -10, 6, 2, 8, 4, 0)

# 手部目標：斜抱電吉他（左手扶琴頸、右手撥弦）
G_IDLE_R = (V3(-0.080, -0.220, 0.990), V3(0.45, -0.65, 0.50), V3(0.85, 0.35, -0.25), V3(-0.7, 0.55, -0.35), FG_GRIP)
G_IDLE_L = (V3(0.240, -0.235, 1.185), V3(-0.35, -0.75, 0.45), V3(-0.85, 0.45, 0.25), V3(0.85, 0.45, -0.25), FG_GRIP)


# ============================================================ 第三人稱動畫（12 個）
def idle(t):
    p = rig.pose()
    b, b2 = sway(t), sway(t, 1, 0.8)
    p.rot('root')
    torso(p, (0, 0, -8), (0, 0, -0.004 * b), (-1, 0, 3), (-1 - 0.5 * b2, 0, 3), (1, 0, -3), (2 + 0.8 * b2, 3, -5))
    legs(p, (0.020, -0.015, 0), (-0.020, 0.015, 0), yaw=(8, 5))
    place_guitar(p, (-0.02, -0.20, 0.99 + 0.006 * b2), (0.68, -0.14, 0.72), (-0.18, -0.96, 0.14))
    put(p, '_R', shift(G_IDLE_R, 0, 0, 0.006 * b2))
    put(p, '_L', shift(G_IDLE_L, 0, 0, 0.004 * b))
    p.rot('belt', x=4 * b, z=3 * b2)
    return p


def select(t):
    """選角／勝利站姿：斜抱電吉他、微側頭從容淺笑"""
    p = rig.pose()
    b, b2 = sway(t), sway(t, 1, 0.9)
    p.rot('root')
    torso(p, (0, 2, -16), (0, 0, -0.006 * b), (-2, -2, 5), (-2 - 0.5 * b2, -2, 5), (2, 4, -8), (3 + 0.7 * b2, 6, -12))
    legs(p, (0.036, -0.042, 0), (-0.028, 0.028, 0), yaw=(12, 6))
    place_guitar(p, (-0.03, -0.21, 1.02 + 0.008 * b2), (0.72, -0.18, 0.67), (-0.22, -0.96, 0.16))
    put(p, '_R', shift(G_IDLE_R, -0.01, -0.01, 0.010 * b2))
    put(p, '_L', shift(G_IDLE_L, 0.02, -0.01, 0.010 * b))
    p.rot('belt', x=6 * b, z=4 * b2)
    return p


def win(t):
    return select(t)


def run(t):
    p = rig.pose()
    a = 2 * math.pi * t
    s, c = math.sin(a), math.cos(a)
    c2 = math.cos(2 * a - 0.3)
    p.rot('root', move=(0, 0, 0.030 * max(0, math.cos(2 * a)) ** 1.4))
    torso(p, (14, -3 * s, -9 * c), (0.008 * s, -0.015, -0.042 + 0.016 * c2), (6, 2 * s, 7 * c), (5 + 1.5 * c2, 2 * s, 8 * c), (-6, 0, -4 * c), (-10 - 1.5 * c2, 0, -4 * c))

    def leg(ph):
        return (keys(ph, (0, -0.23), (0.21, 0.02), (0.42, 0.27), (0.62, 0.23), (0.84, -0.18), (0.94, -0.25), (1, -0.23)),
                keys(ph, (0, 0.0), (0.30, 0.0), (0.42, 0.05), (0.60, 0.23), (0.80, 0.14), (0.93, 0.04), (1, 0.0)),
                keys(ph, (0, -10), (0.10, 0), (0.28, 6), (0.42, 42), (0.62, 50), (0.82, 4), (1, -10)))
    l, r = leg(t % 1.0), leg((t + 0.5) % 1.0)
    legs(p, (-0.024, l[0], l[1]), (0.024, r[0], r[1]), (l[2], r[2]), (-4, -4), 0.10)
    place_guitar(p, (-0.06, -0.20, 0.96 + 0.02 * c2), (0.64, -0.22, 0.72), (-0.18, -0.96, 0.15))
    put(p, '_R', shift(G_IDLE_R, 0.01 * s, -0.02 * c, 0.02 * c2))
    put(p, '_L', shift(G_IDLE_L, -0.01 * s, -0.02 * c, 0.02 * c2))
    p.rot('belt', x=38 + 10 * math.cos(2 * a - 1.0), z=9 * s)
    return p


def jump(t):
    p = rig.pose()
    b = sway(t)
    p.rot('root')
    torso(p, (8, 0, -6), (0, 0, 0.004 * b), (4, 0, 3), (3, 0, 3), (0, 0, 0), (2 + b, 0, 0))
    legs(p, (-0.012, -0.085, 0.185 + 0.01 * b), (0.012, 0.105, 0.075 - 0.01 * b), (24 + 3 * b, 36 - 3 * b), (0, 0), 0.12)
    place_guitar(p, (-0.02, -0.20, 1.02), (0.68, -0.20, 0.70), (-0.20, -0.95, 0.18))
    put(p, '_R', shift(G_IDLE_R, -0.02, -0.02, 0.04))
    put(p, '_L', shift(G_IDLE_L, 0.02, -0.02, 0.05))
    p.rot('belt', x=22 + 6 * b, z=4 * b)
    return p


def _strum(t, flip):
    """電吉他弧形揮掃（正手/反手）"""
    p = rig.pose()
    s = flip
    w = keys(t, (0, 0.0), (0.24, -1.0), (0.58, 1.0), (1.0, 0.0))
    p.rot('root')
    torso(p, (8 * abs(w), 0, 18 * s * w), (0, -0.04 * max(0, w), -0.03 * abs(w)),
          (6 * abs(w), 0, 14 * s * w), (5 * abs(w), 0, 16 * s * w), (-4, 0, -10 * s * w), (-6, 0, -12 * s * w))
    legs(p, (0.036, -0.060 * max(0, w), 0), (-0.036, 0.060 * max(0, w), 0), yaw=(10, 8))
    ang = s * (-0.5 + 1.45 * w)
    nx, ny, nz = math.sin(ang) * 0.92, -math.cos(ang) * 0.72, 0.22 + 0.12 * w
    place_guitar(p, (s * 0.14 * w, -0.26 - 0.14 * abs(w), 1.02), (nx, ny, nz), (math.sin(ang) * 0.25, -0.92, 0.22))
    put(p, '_R', shift(G_IDLE_R, -0.05 * s * w, -0.08 * abs(w), 0.04))
    put(p, '_L', shift(G_IDLE_L, -0.08 * s * w, -0.10 * abs(w), 0.02))
    p.rot('belt', x=20 * abs(w), z=-16 * s * w)
    return p


def strum(t):
    return _strum(t, 1)


def strum2(t):
    return _strum(t, -1)


def slide(t):
    """低姿態蹲行／滑步穿障（壓低身體與重心、吉他貼身後收、膝蓋不陷地）"""
    p = rig.pose()
    k = keys(t, (0, 0.35), (0.20, 1.0), (0.80, 1.0), (1.0, 0.25))
    p.rot('root', move=(0, 0, -0.16 * k))
    torso(p, (30 * k, 0, -12 * k), (0, -0.05 * k, -0.08 * k), (12 * k, 0, 4 * k), (10 * k, 0, 4 * k), (-16 * k, 0, 0), (-24 * k, 0, 6 * k))
    legs(p, (-0.015, -0.22 * k, 0.02 * k), (0.015, 0.20 * k, 0.14 * k), (-6 * k, 32 * k), (8, 8), 0.22)
    place_guitar(p, (-0.12 * k, -0.02, 0.80), (0.72, 0.22 * k, 0.66), (-0.18, -0.92, 0.26))
    put(p, '_R', shift(G_IDLE_R, -0.05 * k, 0.04 * k, -0.08 * k))
    put(p, '_L', shift(G_IDLE_L, 0.04 * k, -0.02 * k, -0.08 * k))
    p.rot('belt', x=56 * k, z=10 * k)
    return p


def barrier(t):
    """單手向前拋出『小心初華』路障"""
    p = rig.pose()
    k = keys(t, (0, 0), (0.28, -0.7), (0.62, 1.0), (1.0, 0))
    p.rot('root')
    torso(p, (6 * max(0, k), 0, -12 * k), (0, -0.03 * max(0, k), -0.02 * abs(k)), (4 * max(0, k), 0, -10 * k), (4 * max(0, k), 0, -12 * k), (0, 0, 10 * k), (0, 0, 12 * k))
    legs(p, (0.022, -0.04 * max(0, k), 0), (-0.022, 0.04 * max(0, k), 0), yaw=(8, 6))
    place_guitar(p, (-0.08, -0.18, 0.98), (0.55, 0.20, 0.80), (-0.22, -0.92, 0.14))
    put(p, '_R', shift(G_IDLE_R, -0.04, 0.02, -0.02))
    toss_w = (V3(0.24, -0.02, 1.06), V3(0.2, -0.6, -0.7), V3(-0.9, 0.3, 0), V3(0.8, 0.5, 0), FG_OPEN)
    toss_e = (V3(0.14, -0.38, 1.18), V3(0.0, -0.96, 0.25), V3(-0.9, 0.2, 0), V3(0.8, 0.2, -0.5), FG_OPEN)
    put(p, '_L', seq(t, (0, G_IDLE_L), (0.28, toss_w), (0.62, toss_e), (1.0, G_IDLE_L)))
    p.rot('belt', x=16 * abs(k), z=-8 * k)
    return p


def log_push(t):
    """雙手前推滾出『復仇滾木（cos 睦）』"""
    p = rig.pose()
    k = keys(t, (0, 0), (0.30, -0.8), (0.55, 1.0), (1.0, 0))
    p.rot('root')
    torso(p, (18 * max(0, k) - 10 * max(0, -k), 0, 0), (0, -0.08 * max(0, k), -0.06 * abs(k)),
          (10 * max(0, k), 0, 0), (10 * max(0, k), 0, 0), (-10 * max(0, k), 0, 0), (-12 * max(0, k), 0, 0))
    legs(p, (0.040, -0.10 * max(0, k), 0), (-0.040, 0.12 * max(0, k), 0), yaw=(10, 10))
    place_guitar(p, (-0.10, 0.12, 1.00), (0.48, 0.36, 0.80), (0.12, 0.92, 0.18))
    push_r = (V3(-0.18, -0.38 * max(0, k) + 0.04 * max(0, -k) - 0.10, 1.06), V3(0.1, -0.95, 0.22), V3(0.9, 0.1, -0.1), V3(-0.7, 0.2, -0.6), FG_OPEN)
    push_l = (V3(0.18, -0.38 * max(0, k) + 0.04 * max(0, -k) - 0.10, 1.06), V3(-0.1, -0.95, 0.22), V3(-0.9, 0.1, -0.1), V3(0.7, 0.2, -0.6), FG_OPEN)
    put(p, '_R', blend(G_IDLE_R, push_r, abs(k)))
    put(p, '_L', blend(G_IDLE_L, push_l, abs(k)))
    p.rot('belt', x=26 * abs(k))
    return p


def hit(t):
    p = rig.pose()
    k = keys(t, (0, 0.35), (0.16, 1), (0.45, 0.55), (1, 0))
    w = math.exp(-t * 4) * math.sin(t * 20)
    p.rot('root')
    torso(p, (-10 * k, 3 * w, -6 * k), (0, 0.06 * k, -0.04 * k), (-8 * k, 0, 0), (-8 * k, 4 * w, -6 * k), (8 * k, 0, 0), (14 * k, 5 * w, 8 * w))
    legs(p, (0.018, -0.05 * k, 0.04 * k), (-0.018, 0.12 * k, 0), (-12 * k, 8 * k), (6, 4 + 8 * k))
    place_guitar(p, (-0.05, -0.18, 0.96), (0.62, -0.10, 0.78), (-0.22, -0.94, 0.16))
    put(p, '_R', shift(G_IDLE_R, -0.04, 0.06, -0.04))
    put(p, '_L', shift(G_IDLE_L, 0.04, 0.04, -0.04))
    p.rot('belt', x=-10 * k)
    return p


def lose(t):
    """敗北姿勢：單膝跪坐、垂頭抱吉他"""
    p = rig.pose()
    k = keys(t, (0, 0), (0.35, 1), (1, 1))
    p.rot('root', move=(0, 0, -0.34 * k))
    torso(p, (22 * k, 0, -8 * k), (0, 0, -0.06 * k), (16 * k, 0, 4 * k), (14 * k, 0, 4 * k), (14 * k, 0, 0), (20 * k, -6 * k, -8 * k))
    legs(p, (-0.02, -0.12 * k, 0.08 * k), (0.02, 0.16 * k, 0.20 * k), (28 * k, 55 * k), (6, 6), 0.18)
    place_guitar(p, (-0.06, -0.22, 0.56), (0.86, -0.14, 0.48), (-0.15, -0.96, 0.22))
    put(p, '_R', shift(G_IDLE_R, -0.04 * k, 0.02 * k, -0.14 * k))
    put(p, '_L', shift(G_IDLE_L, -0.02 * k, -0.02 * k, -0.18 * k))
    p.rot('belt', x=26 * k)
    return p


# ============================================================ 第一人稱動畫（右下電吉他琴頸＋掃弦弧擺＋蹲滑下沉）
cam = lambda x, y, d: EYE + V3(-x, -d, y)
cdir = lambda x, y, d: V3(-x, -d, y)


def fp_base(p):
    p.rot('root')
    for sd, sh in (('_R', (0.20, -0.32, -0.02)), ('_L', (-0.22, -0.34, -0.02))):
        p.rot('clavicle' + sd, move=cam(*sh) - side_vec(S, sd))


def fpt(sg, pos, f, n, pole, g):
    m = lambda v: (sg * v[0], v[1], v[2])
    return (cam(*m(pos)), cdir(*m(f)), cdir(*m(n)), cdir(*m(pole)), g)


fput = lambda p, sd, tg: put(p, sd, tg, bone=None)
FP_R_REST = fpt(1, (0.255, -0.245, 0.410), (-0.30, 0.24, 0.92), (-0.86, -0.40, 0.22), (0.85, -0.65, -0.1), FG_GRIP)
FP_L_REST = fpt(-1, (0.24, -0.26, 0.48), (0.22, 0.30, 0.92), (0.85, -0.42, 0.20), (0.8, -0.7, 0), FG_GRIP)
FP_L_HIDE = fpt(-1, (0.36, -0.48, 0.12), (-0.2, 0.1, 1), (-0.8, -0.6, 0), (0.8, -0.7, 0), FG_RELAX)


def fp_guitar(p, pos_cam, neck_cam, face_cam=(-0.2, 0.35, -0.9)):
    place_guitar(p, cam(*pos_cam), cdir(*neck_cam), cdir(*face_cam))


def fp_idle(t):
    p = rig.pose()
    fp_base(p)
    b = sway(t)
    fput(p, '_R', shift(FP_R_REST, -0.003 * b, 0, 0.006 * sway(t, 1, 0.8)))
    fput(p, '_L', FP_L_HIDE)
    fp_guitar(p, (0.34, -0.34 + 0.005 * b, 0.42), (-0.42, 0.56, 0.72), (-0.45, 0.28, -0.85))
    return p


def fp_run(t):
    p = rig.pose()
    fp_base(p)
    c = math.cos(2 * math.pi * t)
    fput(p, '_R', shift(FP_R_REST, -0.015 * c, 0.022 * abs(c), 0.022 * c))
    fput(p, '_L', FP_L_HIDE)
    fp_guitar(p, (0.35 - 0.016 * c, -0.34 + 0.018 * abs(c), 0.41), (-0.40, 0.56, 0.72), (-0.45, 0.28, -0.85))
    return p


def _fp_strum(t, flip):
    p = rig.pose()
    fp_base(p)
    s = flip
    w = keys(t, (0, 0), (0.24, -1), (0.58, 1), (1, 0))
    fput(p, '_R', shift(FP_R_REST, -0.08 * s * w, -0.02 * abs(w), 0.06 * abs(w)))
    fput(p, '_L', FP_L_HIDE)
    fp_guitar(p, (0.24 - 0.22 * s * w, -0.26, 0.48), (-0.65 * s * w - 0.22, 0.35 + 0.25 * (1 - abs(w)), 0.65), (-0.25, 0.25, -0.92))
    return p


def fp_strum(t):
    return _fp_strum(t, 1)


def fp_strum2(t):
    return _fp_strum(t, -1)


def fp_slide(t):
    p = rig.pose()
    fp_base(p)
    k = keys(t, (0, 0.3), (0.25, 1), (0.8, 1), (1, 0.2))
    fput(p, '_R', shift(FP_R_REST, 0.04 * k, -0.10 * k, -0.04 * k))
    fput(p, '_L', FP_L_HIDE)
    fp_guitar(p, (0.38 + 0.04 * k, -0.44 - 0.06 * k, 0.38), (-0.52, 0.38, 0.76), (-0.40, 0.20, -0.88))
    return p


def fp_barrier(t):
    p = rig.pose()
    fp_base(p)
    k = keys(t, (0, 0), (0.3, 1), (0.65, 1), (1, 0))
    fput(p, '_R', FP_R_REST)
    fput(p, '_L', blend(FP_L_HIDE, fpt(-1, (0.14, -0.18, 0.50), (0.15, 0.3, 0.94), (0.85, -0.25, 0.3), (0.8, -0.7, 0), FG_OPEN), k))
    fp_guitar(p, (0.38 + 0.04 * k, -0.38 - 0.04 * k, 0.40), (-0.36, 0.58, 0.72), (-0.45, 0.28, -0.85))
    return p


def fp_log(t):
    p = rig.pose()
    fp_base(p)
    k = keys(t, (0, 0), (0.32, 1), (0.65, 1), (1, 0))
    fput(p, '_R', blend(FP_R_REST, fpt(1, (0.16, -0.20, 0.52), (-0.1, 0.3, 0.94), (-0.85, -0.25, 0.3), (0.85, -0.6, 0), FG_OPEN), k))
    fput(p, '_L', blend(FP_L_HIDE, fpt(-1, (0.16, -0.20, 0.52), (0.1, 0.3, 0.94), (0.85, -0.25, 0.3), (0.8, -0.7, 0), FG_OPEN), k))
    fp_guitar(p, (0.42 + 0.08 * k, -0.46 - 0.08 * k, 0.32), (-0.42, 0.56, 0.72), (-0.45, 0.28, -0.85))
    return p


CLIPS = [
    ('idle', 2.4, idle, 4, True),
    ('select', 2.4, select, 4, True),
    ('win', 2.4, win, 4, True),
    ('run', 0.68, run, 1, True),
    ('jump', 1.2, jump, 3, True),
    ('hit', 0.40, hit, 1, False),
    ('lose', 1.30, lose, 2, False),
    ('strum', 0.38, strum, 1, False),
    ('strum2', 0.38, strum2, 1, False),
    ('slide', 0.34, slide, 1, False),
    ('barrier', 0.40, barrier, 1, False),
    ('log', 0.38, log_push, 1, False),
    ('fp_idle', 2.4, fp_idle, 4, True),
    ('fp_run', 0.68, fp_run, 1, True),
    ('fp_strum', 0.38, fp_strum, 1, False),
    ('fp_strum2', 0.38, fp_strum2, 1, False),
    ('fp_slide', 0.34, fp_slide, 1, False),
    ('fp_barrier', 0.40, fp_barrier, 1, False),
    ('fp_log', 0.38, fp_log, 1, False),
]

for n, s_, fn, st, lp in CLIPS:
    rig.clip(n, s_, fn, st, lp)
rig.ob.animation_data.action = bpy.data.actions['idle']
bpy.context.scene.frame_set(0)


def exact_time(path, want):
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
        bv = js['bufferViews'][ac['bufferView']]
        o = bin0 + bv.get('byteOffset', 0) + ac.get('byteOffset', 0)
        a = np.frombuffer(bytes(raw[o:o + 4 * ac['count']]), '<f4').copy()
        full_t = round(want[nm] * rk.FPS) / rk.FPS
        a = (a * want[nm] / full_t).astype('<f4')
        raw[o:o + 4 * ac['count']] = a.tobytes()
        ac['min'], ac['max'] = [float(a[0])], [float(a[-1])]
    nj = json.dumps(js, separators=(',', ':'), ensure_ascii=False).encode()
    nj += b' ' * (-len(nj) % 4)
    out = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(nj) + len(raw) - (20 + jl)) + struct.pack('<I', len(nj)) + b'JSON' + nj + bytes(raw[20 + jl:])
    open(path, 'wb').write(out)


if MODE == 'export':
    rk.export_glb(OUT, [rig.ob] + MESH)
    exact_time(OUT, {'run': 0.68, 'fp_run': 0.68, 'strum': 0.38, 'fp_strum': 0.38, 'strum2': 0.38, 'fp_strum2': 0.38, 'slide': 0.34, 'fp_slide': 0.34})
    print('EXPORTED', OUT, os.path.getsize(OUT), 'bytes')


def rest(on):
    rig.ob.data.pose_position = 'REST' if on else 'POSE'


def visible(names):
    for o in MESH:
        o.hide_render = o.name not in names


ALL = ['U_Body', 'U_Head', 'U_Arms', 'U_Guitar']


def previews(out, sets):
    os.makedirs(out, exist_ok=True)
    cam_o, extra = rk.studio(bg=(0.62, 0.60, 0.68), res=(420, 620))
    floor = next(o for o in extra if o.name.startswith('_Floor'))
    sc = bpy.context.scene

    def res(w, h):
        sc.render.resolution_x, sc.render.resolution_y = w, h

    def sheet(shots, name, cols):
        ps = []
        for clip, fr, kw, *ms in shots:
            visible(ms[0] if ms else ALL)
            rest(clip is None)
            if clip:
                rig.show(clip, fr)
            f = os.path.join(out, f'_{name}_{len(ps)}.png')
            c = cam_o.data
            if kw is None:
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

    if 'views' in sets:
        v = lambda y: dict(yaw=y, pitch=2, dist=9, target=(0, 0, 0.90), ortho=1.95)
        sheet([(None, 0, v(0)), ('select', 0, v(-12)), ('idle', 0, v(45)), ('idle', 0, v(90)), ('idle', 0, v(180))], 'views', 5)
    if 'action' in sets:
        v = lambda y: dict(yaw=y, pitch=8, dist=9, target=(0, 0, 0.85), ortho=1.95)
        sheet([('strum', 5, v(-25)), ('slide', 5, v(70)), ('barrier', 6, v(-35)), ('log', 6, v(40))], 'action', 4)
    if 'face' in sets:
        res(420, 420)
        sheet([('select', 0, dict(yaw=0, pitch=0, dist=3, target=(0, 0, 1.50), ortho=0.68)),
               ('idle', 0, dict(yaw=35, pitch=0, dist=3, target=(0, 0, 1.50), ortho=0.72))], 'face', 2)
    if 'fp' in sets:
        floor.hide_render = True
        res(400, 225)
        sheet([(c, f, None, ['U_Arms', 'U_Guitar']) for c, f in
               [('fp_idle', 0), ('fp_strum', 5), ('fp_slide', 5), ('fp_log', 6)]], 'fp', 2)
        floor.hide_render = False
    if 'check' in sets:
        print('MAX_WRIST_ERR_MM', f'{max(MISS) * 1000:.1f}')


if MODE == 'preview':
    previews(ARGS[1], (ARGS[2] if len(ARGS) > 2 else 'views,action,face,fp,check').split(','))
