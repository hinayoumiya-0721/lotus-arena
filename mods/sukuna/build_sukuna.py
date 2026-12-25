"""兩面宿儺 (Ryomen Sukuna — 新宿決戰・黑髮受肉版) Mod 模型建置腳本
以 blender/slash_fighter.py 為基底，100% 沿用相同 SlashRig 40 根骨頭、階層與全部 19 個動畫片段。
輸出 mods/sukuna/sukuna_mod.glb 與 mods/sukuna/sukuna_mod.blend（絕不覆蓋 assets/）。
用法:
  blender -b -P mods/sukuna/build_sukuna.py -- export
  blender -b -P mods/sukuna/build_sukuna.py -- preview <目錄> [集合]
"""
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'blender'))

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import animekit as ak
import rigkit as rk
from rigkit import R, Rig, frame_from, keys, lerp, smoothstep, srgb

OUT = os.path.join(HERE, 'sukuna_mod.glb')
BLEND_OUT = os.path.join(HERE, 'sukuna_mod.blend')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 顏色（sRGB 0-255，對齊新宿決戰三視圖）
SKIN = (234, 198, 174)
SKIN_D = (200, 158, 134)
HAIR_D = (18, 20, 26)
HAIR_M = (32, 36, 44)
HAIR_L = (62, 68, 82)
KIMONO = (236, 232, 222)
KIMONO_D = (202, 196, 184)
KIMONO_L = (246, 243, 236)
BLACK = (22, 22, 28)
BLACK_L = (40, 42, 50)
BLACK_D = (10, 10, 14)
PANTS = (28, 30, 36)
PANTS_L = (44, 46, 56)
WRAP = (20, 21, 26)
SOCK = (20, 20, 26)
SOLE = (108, 92, 74)
EYE_RED = (184, 26, 38)
EYE_HI = (238, 84, 96)
TATTOO = (14, 12, 16)
MARK = (255, 30, 60)

# ------------------------------------------------------------ 關節位置（與 slash_fighter.py 完全一致）
ARM_A = math.radians(43)
AD = np.array([math.sin(ARM_A), 0.0, -math.cos(ARM_A)])
AN = np.array([-math.cos(ARM_A), 0.0, -math.sin(ARM_A)])
AT = np.array([0.0, -1.0, 0.0])
S = np.array([0.176, 0.012, 1.400])
L1, L2 = 0.285, 0.262
E = S + AD * L1
W = E + AD * L2
HIP = np.array([0.092, 0.008, 0.935])
KNEE = np.array([0.112, -0.004, 0.508])
ANK = np.array([0.128, 0.022, 0.100])
SPLAY = math.radians(10)
EYE = Vector((0, -0.125, 1.680))
KN_A, KN_M, KN_B = 0.0940, 0.0960, 0.0900
J_A, J_M, J_B = 0.142, 0.147, 0.134
V_A, V_M = 0.0306, 0.0104
TH1, TH2 = np.array([0.028, 0.029, 0.005]), np.array([0.058, 0.054, 0.013])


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


def tri_sym(V, F):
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
    pts = [np.asarray(q, float) for q in pts]
    rings = []
    for i, q in enumerate(pts):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        up_v = np.asarray(up, float)
        if abs(d @ up_v) > 0.96:
            up_v = np.array([0.0, 1.0, 0.0]) if abs(d[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
        s = np.cross(d, up_v)
        s /= np.linalg.norm(s)
        u = np.cross(s, d)
        r = radii[i] if hasattr(radii, '__len__') else radii
        rings.append(sring(q, s, u, r, r * flat, n, p, ph))
    return loft(rings, cap, cap)


def spike(base, direction, length, rx, ry, bend=None, n=5):
    base = np.asarray(base, float)
    d = np.asarray(direction, float)
    d /= np.linalg.norm(d)
    up_ref = np.array([0.0, -1.0, 0.0]) if abs(d[1]) < 0.85 else np.array([1.0, 0.0, 0.0])
    s = np.cross(d, up_ref)
    s /= np.linalg.norm(s)
    u = np.cross(s, d)
    b = np.zeros(3) if bend is None else np.asarray(bend, float)
    rings, tv = [], []
    for t, sx, sy in ((0.0, 0.90, 0.88), (0.30, 1.00, 0.96), (0.64, 0.66, 0.62)):
        c = base + d * (length * t) + b * (t * t)
        rings.append(sring(c, s, u, rx * sx, ry * sy, n, p=1.8, ph=math.pi / n))
        tv += [t] * n
    tip = base + d * length + b
    V, F = loft(rings, cap0=True, cap1=False)
    ti = len(V)
    V = np.concatenate([V, [tip]])
    tv.append(1.0)
    b0 = (len(rings) - 1) * n
    F += [(b0 + j, b0 + (j + 1) % n, ti) for j in range(n)]
    return V, F, np.array(tv)


class Build:
    def __init__(self, name):
        self.name = name
        self.xf = None
        self.v, self.f, self.c, self.sm, self.w, self.k = [], [], [], [], [], []

    def add(self, VF, color, weight, mirror=False, smooth=True, fix=True, vcol=None, ao=1.0):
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

    def finish(self, mat, sharp=38):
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
        c = c * (np.array([0.48, 0.44, 0.48]) * (1 - k) + k)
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


def ribbon(tree, pts, d, width, off=0.0025, step=0.012, tent=True):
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
            V.append(np.array(h + (n if n.dot(dn) < 0 else -n) * (off * 1.25 if k == 0 or not tent else -0.0003)))
    for i in range(len(Q) - 1):
        for k in range(2):
            a = i * 3 + k
            F.append((a, a + 1, a + 4, a + 3))
    return face_to(np.array(V), F, -dn)


def decal(tree, V2, F, d, off, sx=0.016, sz=0.028, right=(1, 0, 0), org=(0, 0, 0)):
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
    a = smoothstep(0.99, 1.11, z)
    b = smoothstep(1.14, 1.29, z)
    w = {'hips': 1 - a, 'spine': a * (1 - b), 'chest': a * b}
    cl = 0.72 * smoothstep(0.075, 0.170, np.abs(x)) * smoothstep(1.30, 1.43, z)
    for sd, m in (('_L', x > 0), ('_R', x <= 0)):
        w = mix(w, {'clavicle' + sd: 1.0}, cl * m)
    return mix(w, {'neck': 1.0}, 0.45 * smoothstep(1.455, 1.500, z))


def w_skirt(V):
    x, y, z = V.T
    k = smoothstep(0.0, 0.17, 1.04 - z)
    lr = smoothstep(-0.05, 0.05, x)
    return mix({'hips': np.ones(len(V))}, {'thigh_L': lr, 'thigh_R': 1 - lr}, 0.85 * k)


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
    t = 1 - smoothstep(0.88, 0.97, z)
    k = 1 - smoothstep(0.440, 0.570, z)
    f = 1 - smoothstep(0.09, 0.15, z)
    return {'hips': 1 - t, 'thigh_L': t * (1 - k), 'shin_L': t * k * (1 - f), 'foot_L': t * k * f}


def w_pelvis(V):
    x, z = V[:, 0], V[:, 2]
    k = 0.6 * (1 - smoothstep(0.82, 0.95, z)) * smoothstep(0.0, 0.10, np.abs(x))
    return {'hips': 1 - k, 'thigh_L': k * (x > 0), 'thigh_R': k * (x <= 0)}


def w_neck(V):
    z = V[:, 2]
    a = smoothstep(1.440, 1.480, z)
    b = smoothstep(1.525, 1.575, z)
    return {'chest': 1 - a, 'neck': a * (1 - b), 'head': a * b}


# ============================================================ S_Body：米白寬鬆對襟和服 + 深黑寬腰帶 + 深色束口褲 + 黑襪草鞋
body = Build('S_Body')
FRONT, BACK = (0, 1, 0), (0, -1, 0)
N_T = 24
TORSO = [
    (0.955, 0.150, 0.104, 0.114),
    (1.020, 0.152, 0.106, 0.112),
    (1.070, 0.150, 0.106, 0.108),
    (1.120, 0.154, 0.112, 0.110),
    (1.180, 0.164, 0.120, 0.114),
    (1.245, 0.176, 0.129, 0.119),
    (1.305, 0.188, 0.135, 0.124),
    (1.355, 0.192, 0.130, 0.126),
    (1.395, 0.192, 0.118, 0.124),
    (1.425, 0.184, 0.102, 0.116),
    (1.452, 0.158, 0.086, 0.104),
    (1.478, 0.114, 0.074, 0.092),
    (1.498, 0.082, 0.064, 0.080),
    (1.500, 0.072, 0.058, 0.072),
    (1.466, 0.065, 0.050, 0.065),
]
trs = []
for i, (z, hw, yf, yb) in enumerate(TORSO):
    q = sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.3, 0, yb)
    if 2 < i < 9:
        a = 2 * np.pi * np.arange(N_T) / N_T - np.pi / 2
        q[:, :2] *= (1 + 0.018 * np.cos(3 * a) * math.cos(i * 1.8) + 0.012 * np.cos(5 * a) * math.sin(i * 2.1))[:, None]
    trs.append(q)
TV, TF = tri_sym(*loft(trs))
body.add((TV, TF), lambda i, c: BLACK if i // (N_T * 2) >= 11 and c[1] > 0.0 else (KIMONO_D if i // (N_T * 2) in (1, 2) else KIMONO), w_torso, ao=0.72)
TT = bvh_of((TV, TF))

# 深 V 對襟露出胸口鎖骨皮膚
body.add(decal(TT, [(0.056, 1.496), (-0.056, 1.496), (-0.042, 1.405), (0.002, 1.290), (0.036, 1.395)], [(0, 1, 2, 3, 4)], FRONT, 0.0032, 0.016, 0.02), SKIN, w_torso, fix=False, ao=0.65)
# 寬版深黑領緣（左壓右交疊，並延伸至腰帶下方）
body.add(ribbon(TT, [(-0.062, 0, 1.494), (-0.044, 0, 1.400), (-0.002, 0, 1.280)], FRONT, 0.028, 0.0052, 0.024), BLACK, w_torso, fix=False, ao=0.45)
body.add(ribbon(TT, [(0.062, 0, 1.494), (0.036, 0, 1.385), (-0.012, 0, 1.260), (-0.058, 0, 1.150), (-0.088, 0, 1.060)], FRONT, 0.030, 0.0068, 0.024), BLACK, w_torso, fix=False, ao=0.45)
# 後領深黑包邊與背部中線
body.add(ribbon(TT, [(-0.062, 0, 1.494), (-0.032, 0, 1.497), (0.0, 0, 1.498), (0.032, 0, 1.497), (0.062, 0, 1.494)], BACK, 0.024, 0.0046, 0.022), BLACK, w_torso, fix=False, ao=0.45)
body.add(ribbon(TT, [(0, 0, 1.488), (0, 0, 1.390), (0, 0, 1.260), (0, 0, 1.120), (0, 0, 1.060)], BACK, 0.0055, 0.0024, 0.024), KIMONO_D, w_torso, fix=False, ao=0.6)

# 深黑寬腰帶（Obi）
SASH = [(1.032, 0.146, 0.104, 0.112), (1.036, 0.166, 0.122, 0.128), (1.068, 0.168, 0.124, 0.128),
        (1.072, 0.162, 0.119, 0.124), (1.104, 0.164, 0.120, 0.124), (1.116, 0.160, 0.117, 0.121), (1.119, 0.146, 0.104, 0.108)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 24, 2.2, 0, yb) for z, hw, yf, yb in SASH], False, False),
         lambda i, c: BLACK_D if i // 24 == 2 else (BLACK_L if i // 24 == 4 else BLACK), w_torso, ao=0.5)

# 背後寬腰帶蝴蝶結與垂尾（對齊三視圖背面）
KN = np.array([0.0, 0.126, 1.072])
body.add(loft([sring(KN + (dx, 0, 0), (0, 1, 0), (0, 0, 1), ry, rz, 8, 2.2)
               for dx, ry, rz in ((-0.032, 0.012, 0.018), (-0.016, 0.020, 0.026), (0.0, 0.024, 0.028), (0.016, 0.020, 0.026), (0.032, 0.012, 0.018))]), BLACK_L, 'hips', ao=0.45)
# 兩側短結耳與短垂尾
for sg in (1, -1):
    ear_pts = [KN + (sg * 0.018, 0.004, 0.0), KN + (sg * 0.056, 0.016, -0.008), KN + (sg * 0.088, 0.012, -0.022)]
    body.add(tube(ear_pts, (0.015, 0.022, 0.012), 6, up=(0, 1, 0), flat=0.35), BLACK, 'hips', ao=0.45)
    tail_pts = [KN + (sg * 0.012, 0.008, -0.012), KN + (sg * 0.032, 0.024, -0.060), KN + (sg * 0.052, 0.030, -0.130)]
    body.add(tube(tail_pts, (0.012, 0.018, 0.016), 5, up=(0, 1, 0), flat=0.32), BLACK_D,
             lambda P: {'hips': 1 - smoothstep(0.0, 0.05, KN[2] - 0.01 - P[:, 2]), 'belt': smoothstep(0.0, 0.05, KN[2] - 0.01 - P[:, 2])})

# 和服下襬（寬鬆垂至胯下，正面帶深黑門襟延伸）
N_K = 26
KZ_ = [0.76, 0.84, 0.92, 0.99, 1.05, 1.09]
K_HW = [0.220, 0.214, 0.204, 0.186, 0.160, 0.142]
K_YF = [0.172, 0.166, 0.156, 0.138, 0.118, 0.102]
K_YB = [0.182, 0.176, 0.165, 0.145, 0.122, 0.104]


def skirt_pt(a, u, g=0.0):
    z = lerp(1.075, 0.785 - 0.016 * math.cos(a), u)
    f = [np.interp(z, KZ_, k) + g for k in (K_HW, K_YF, K_YB)]
    c, s = math.cos(a), math.sin(a)
    w = 1 + 0.026 * u * math.sin(7 * a + 0.4)
    p = 2 / 2.25
    return np.array([np.sign(c) * abs(c) ** p * f[0] * w, -np.sign(s) * abs(s) ** p * (f[1] if s > 0 else f[2]) * w, z])


kr = [(0, 0), (0.32, 0), (0.64, 0), (0.94, 0), (1.0, 0.0005), (1.0, -0.007), (0.68, -0.008), (0.34, -0.008)]
SV, SF = loft([np.array([skirt_pt(2 * math.pi * j / N_K, u, g) for j in range(N_K)]) for u, g in kr], False, False)
body.add((SV, SF), lambda i, c: KIMONO_D if i // N_K >= 5 else (BLACK if c[1] < -0.06 and abs(c[0] + 0.088) < 0.022 else KIMONO), w_skirt, ao=0.72)

# 衣褶：從肩頭與腰帶拉出來的摺線
FOLD_D, ST_ = tuple(0.86 * np.array(KIMONO_D)), bvh_of((SV, SF))
for pts, w in (([(0.118, 0, 1.452), (0.108, 0, 1.370), (0.112, 0, 1.290)], 0.0075), ([(0.142, 0, 1.400), (0.128, 0, 1.300), (0.106, 0, 1.190)], 0.0085), ([(0.096, 0, 1.075), (0.102, 0, 1.140), (0.118, 0, 1.200)], 0.0070), ([(0.060, 0, 1.075), (0.058, 0, 1.125), (0.070, 0, 1.170)], 0.0060)):
    for d in (FRONT, BACK):
        body.add(ribbon(TT, pts, d, lambda t, w=w: w * math.sin(math.pi * (0.10 + 0.86 * t)) + 0.0008, 0.0016, 0.016), FOLD_D, w_torso, mirror=True, fix=False, ao=0.6)
zt, zb = SV[:, 2].max() - 0.055, SV[:, 2].min() + 0.034
for x, k in ((0.030, 0.62), (0.070, 0.92), (0.112, 0.74), (0.150, 0.95)):
    for d in (FRONT, BACK):
        body.add(ribbon(ST_, [(x * 0.86, 0, lerp(zb, zt, k)), (x * 0.95, 0, lerp(zb, zt, k * 0.5)), (x * 1.04, 0, zb)], d, lambda t: 0.0012 + 0.0075 * t, 0.0016, 0.016), FOLD_D, w_skirt, mirror=True, fix=False, ao=0.6)

# 脖子（延伸進後腦避免縫隙，帶頸側黑紋貼花）
NECK = [(1.445, 0.017, 0.056), (1.485, 0.012, 0.052), (1.535, 0.006, 0.052), (1.588, 0.004, 0.054)]
NV, NF = loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.02, 14, 2.1) for z, y, r in NECK])
body.add((NV, NF), SKIN, w_neck, ao=0.75)
NT = bvh_of((NV, NF))
for z0, z1 in ((1.472, 1.522), (1.485, 1.538)):
    body.add(ribbon(NT, [(0.044, 0, z0), (0.048, 0, (z0 + z1) * 0.5), (0.052, 0, z1)], (1, 0.25, 0), 0.0055, 0.0020, 0.012, False), TATTOO, w_neck, mirror=True, fix=False, ao=0.35)

# 骨盆
PELV = [(1.00, 0.144, 0.098, 0.106), (0.950, 0.158, 0.102, 0.114), (0.900, 0.160, 0.100, 0.116),
        (0.855, 0.136, 0.092, 0.108), (0.820, 0.082, 0.068, 0.084), (0.802, 0.038, 0.042, 0.052)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 14, 2.4, 0, yb) for z, hw, yf, yb in PELV]), PANTS, w_pelvis, ao=0.35)

# 寬鬆深色和風長褲（小腿收束進黑色綁腿）
N_L = 14
LEG = [
    (0.975, 0.072, 0.088), (0.920, 0.092, 0.108), (0.840, 0.104, 0.116), (0.740, 0.106, 0.114),
    (0.640, 0.102, 0.108), (0.540, 0.098, 0.104), (0.440, 0.096, 0.102), (0.350, 0.092, 0.098),
    (0.285, 0.084, 0.090), (0.250, 0.064, 0.070), (0.228, 0.050, 0.056), (0.190, 0.046, 0.050),
]


def leg_c(z):
    x = np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[0], KNEE[0], HIP[0]])
    y = np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[1], KNEE[1], HIP[1]])
    return np.array([x, y, z])


def leg_rings():
    rs = []
    a = 2 * np.pi * np.arange(N_L) / N_L
    for i, (z, rx, ry) in enumerate(LEG):
        c = leg_c(z)
        r = sring(c, (1, 0, 0), (0, -1, 0), rx, ry, N_L, 2.15)
        if 2 < i < 10:
            r = c + (r - c) * (1 + 0.022 * np.sin(2 * a + i * 2.1))[:, None]
        rs.append(r)
    return rs


body.add(tri_sym(*loft(leg_rings())), lambda i, c: PANTS_L if abs(c[0]) > 0.15 and c[1] < 0 else PANTS, w_leg, mirror=True, ao=0.55)

# 黑色多層綁腿（Kyahan，z=0.08..0.24）
WRAPS = [(0.082, 0.041, 0.048), (0.118, 0.043, 0.050), (0.122, 0.046, 0.053), (0.158, 0.047, 0.054),
         (0.162, 0.050, 0.057), (0.198, 0.050, 0.057), (0.202, 0.054, 0.060), (0.238, 0.055, 0.062), (0.242, 0.049, 0.055)]
body.add(loft([sring(leg_c(z), (1, 0, 0), (0, -1, 0), rx, ry, 12) for z, rx, ry in WRAPS]),
         lambda i, c: BLACK_L if (i // 12) % 2 else WRAP, w_leg, mirror=True, ao=0.5)

ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())


def foot(P):
    return np.asarray(P) @ ZS.T + (ANK[0], ANK[1], 0)


# 黑襪（Tabi）與草鞋（Waraji）
SHOE_S = [(0.082, 0.020, 0.026, 0.072), (0.068, 0.032, 0.020, 0.094), (0.040, 0.036, 0.018, 0.096),
          (0.002, 0.037, 0.018, 0.092), (-0.028, 0.038, 0.017, 0.082), (-0.058, 0.040, 0.016, 0.070),
          (-0.090, 0.043, 0.015, 0.058), (-0.126, 0.042, 0.015, 0.050), (-0.158, 0.036, 0.015, 0.044),
          (-0.183, 0.026, 0.017, 0.038), (-0.197, 0.013, 0.020, 0.032)]
SHOE_S = [(y * 1.09, hw * 1.06, z0, z1 * 1.02) for y, hw, z0, z1 in SHOE_S]


def sock():
    rs = []
    for y, hw, z0, z1 in SHOE_S:
        r = sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, 10, 2.35)
        r[:, 0] *= 1 - 0.24 * np.clip((r[:, 2] - 0.040) / 0.055, 0, 1)
        rs.append(r)
    return foot(loft(rs)[0]), loft(rs)[1]


def sandal_sole():
    rs = []
    for z, g in ((0.0, 0.002), (0.011, 0.006), (0.021, 0.005)):
        side = [(hw + g, y) for y, hw, *_ in SHOE_S]
        pts = [(0, 0.0935 + g)] + side + [(0, -0.219 - g)] + [(-x, y) for x, y in side[::-1]]
        rs.append([(x, y, z + (0.007 * (1 - smoothstep(-0.20, -0.12, y)) if z < 0.01 else 0.005 * (1 - smoothstep(-0.20, -0.12, y)))) for x, y in pts])
    V, F = loft(rs)
    return foot(V), F


body.add(sock(), SOCK, 'foot_L', mirror=True, ao=0.45)
body.add(sandal_sole(), SOLE, 'foot_L', mirror=True, ao=0.45)
# 草鞋人字帶
for sg in (1, -1):
    strap_pts = [foot([[0.0, -0.165, 0.040]])[0], foot([[sg * 0.028, -0.095, 0.068]])[0], foot([[sg * 0.042, -0.025, 0.024]])[0]]
    body.add(tube(strap_pts, (0.005, 0.006, 0.005), 4, up=(0, 0, 1), flat=0.6), SOLE, 'foot_L', mirror=True, ao=0.4)

# ============================================================ S_Arms：米白寬鬆和服袖 + 雙黑環手腕 + 裸手
arms_b, mark_b = Build('S_Arms'), Build('S_Mark')


def arm_ring(s, r, n=12, flat=1.0, p=2.0, dz=0.0):
    return sring(S + AD * s + np.array([0.0, 0.0, dz]), AT, AN, r * flat, r, n, p)


# 寬鬆米白和服袖（寬大垂墜袖口配深黑內緣，s 到 0.365 留出帶雙黑環的前臂）
SLV = [
    (-0.060, 0.020, 0.0),
    (-0.042, 0.036, 0.0),
    (-0.014, 0.052, 0.0),
    (0.028, 0.064, -0.004),
    (0.090, 0.074, -0.010),
    (0.180, 0.084, -0.018),
    (0.270, 0.092, -0.026),
    (0.355, 0.096, -0.030),
    (0.365, 0.098, -0.030),
    (0.366, 0.076, -0.022),
    (0.310, 0.060, -0.012),
]
arms_b.add(tri_sym(*loft([arm_ring(s, r, 14, 0.88, 2.1, dz) for s, r, dz in SLV])),
           lambda i, c: BLACK if i // 28 >= 8 else (KIMONO_D if i // 28 == 7 else KIMONO), w_arm, mirror=True, ao=0.68)

# 裸前臂（手腕留出完整膚色空間以顯示雙黑環）
ARM = [(0.295, 0.045), (0.355, 0.044), (0.415, 0.040), (0.475, 0.035), (0.520, 0.032), (0.548, 0.0295)]
arms_b.add(loft([arm_ring(s, r, 12, 1.0 if s < 0.45 else 1.06) for s, r in ARM]), SKIN, w_arm, mirror=True, ao=0.65)
# 宿儺標誌性雙黑腕環（第一／第三人稱皆清晰可見）
for s0, rad in ((0.448, 0.0390), (0.486, 0.0356)):
    arms_b.add(loft([arm_ring(s0 + d, rad, 12, 1.06) for d in (-0.0085, 0.0085)]), TATTOO, w_arm, mirror=True, ao=0.35)


def pring(u, v0, v1, th, w0=0.0, n=12, p=2.7):
    return sring(hand_pt(u, (v0 + v1) / 2, w0), AT, AN, (v1 - v0) / 2, th / 2, n, p)


HK = 1.075
PALM = [tuple(HK * x for x in r) for r in
        ((-0.034, -0.0220, 0.0220, 0.035, 0), (-0.013, -0.0230, 0.0230, 0.034, 0),
         (0.011, -0.0275, 0.0280, 0.032, 0.001), (0.037, -0.0345, 0.0355, 0.032, 0.001),
         (0.061, -0.0375, 0.0375, 0.029, 0), (0.080, -0.0378, 0.0378, 0.024, -0.002),
         (0.092, -0.0355, 0.0355, 0.015, -0.004))]
arms_b.add(loft([pring(*r) for r in PALM]), SKIN, w_arm, mirror=True, ao=0.6)


def finger(v, vt, r, kn, jt, tip, wf, w0=-0.004):
    rows = [(kn - 0.019, r * 0.95), (kn - 0.002, r * 1.12), (kn + 0.015, r * 1.0),
            (jt - 0.008, r * 0.97), (jt, r * 1.04), (jt + 0.009, r * 0.95),
            (tip - 0.014, r * 0.87), (tip - 0.004, r * 0.64), (tip, r * 0.28)]
    arms_b.add(loft([sring(hand_pt(u, v + (vt - v) * max(0.0, (u - kn) / (tip - kn)), w0 + 0.002 * max(0.0, (u - kn) / (tip - kn))), AT, AN, q, q, 6, ph=0.3) for u, q in rows]), SKIN, wf, mirror=True, ao=0.6)


finger(V_A, 0.0275, 0.0098, KN_A, J_A, 0.192, w_finger('fingerA', KN_A, J_A))
finger(V_M, 0.0080, 0.0101, KN_M, J_M, 0.202, w_finger('fingerM', KN_M, J_M))
finger(-0.0104, -0.0115, 0.0096, KN_B, J_B, 0.189, w_finger('fingerB', KN_B, J_B))
finger(-0.0303, -0.0312, 0.0084, KN_B, J_B, 0.167, w_finger('fingerB', KN_B, J_B))


def thumb():
    a, b = hand_pt(*TH1), hand_pt(*TH2)
    ln = np.linalg.norm(b - a)
    d = (b - a) / ln
    s = np.cross(d, AN); s /= np.linalg.norm(s)
    n = np.cross(s, d)
    rows = [(-0.017, 0.0125), (0.0, 0.0145), (0.017, 0.0132), (ln - 0.007, 0.0114),
            (ln, 0.0118), (ln + 0.011, 0.0110), (ln + 0.024, 0.0096), (ln + 0.033, 0.0068), (ln + 0.037, 0.0030)]
    V, F = loft([sring(a + d * u, s, n, r, r, 7) for u, r in rows])

    def wt(P):
        u = (P - a) @ d
        k1 = smoothstep(-0.012, 0.010, u)
        k2 = smoothstep(ln - 0.010, ln + 0.010, u)
        return {'hand_L': 1 - k1, 'thumb1_L': k1 * (1 - k2), 'thumb2_L': k1 * k2}
    arms_b.add((V, F), SKIN, wt, mirror=True, ao=0.6)


thumb()

# S_Mark：領域展開／勝利時發亮的暗紅咒紋環與手背紋
for s0, rad in ((0.448, 0.0415), (0.486, 0.0382)):
    mark_b.add(loft([arm_ring(s0 + d, rad, 12, 1.06) for d in (-0.0022, 0.0022)], False, False), MARK, w_arm, mirror=True)
HP = [hand_pt(0.052 + a, b, -0.019) for a, b in ((0.014, 0), (0, 0.013), (-0.014, 0), (0, -0.013))]
for i in range(4):
    mark_b.add(tube([HP[i], HP[(i + 1) % 4]], 0.0014, 4, up=tuple(AN)), MARK, 'hand_L', mirror=True)

# ============================================================ S_Head：黑髮上梳、暗紅雙眼、對稱幾何面部黑紋
head = Build('S_Head')
CHIN = 1.492
H_SC = np.array([0.965, 0.970, 0.96])


def head_xf(V):
    V = np.array(V, float)
    V[..., 2] = np.where(V[..., 2] < 1.60, 1.60 - (1.60 - V[..., 2]) * 0.95, V[..., 2])
    return (V - (0, 0, CHIN)) * H_SC + (0, 0, 1.524)


head.xf = head_xf
N_H = 26
HEAD = [
    (1.492, 0.019, 0.090, -0.052, 2.0), (1.497, 0.032, 0.1035, -0.034, 2.2), (1.510, 0.045, 0.1085, -0.012, 2.3),
    (1.524, 0.055, 0.1085, 0.016, 2.35), (1.538, 0.0635, 0.1060, 0.044, 2.35), (1.553, 0.0710, 0.1075, 0.066, 2.35),
    (1.580, 0.0805, 0.1050, 0.088, 2.35), (1.608, 0.0865, 0.1030, 0.100, 2.35), (1.636, 0.0905, 0.1005, 0.106, 2.35),
    (1.660, 0.0920, 0.1035, 0.109, 2.35), (1.684, 0.0890, 0.0985, 0.107, 2.3), (1.704, 0.081, 0.088, 0.099, 2.3),
    (1.722, 0.063, 0.068, 0.078, 2.2), (1.733, 0.036, 0.040, 0.046, 2.0),
]


def hring(z, hw, yf, yb, p, n=N_H):
    a = 2 * np.pi * np.arange(n) / n
    ca, sa = np.cos(a), np.sin(a)
    x = np.sign(ca) * np.abs(ca) ** (2 / p) * hw
    yc = max(0.0, -yb)
    f = np.abs(sa) ** (2 / p)
    y = np.where(sa >= 0, -yc - f * (yf - yc), -yc + f * (yb + yc))
    return np.stack([x, y, np.full(n, z)], 1)


HV, HF = loft([hring(*r) for r in HEAD])
head.add((HV, HF), SKIN, 'head', ao=0.72)
FT = bvh_of((HV, HF))

nV, nF, nC = ak.nose(FT, cast, face_to, SKIN, 0.94, 1.04)
head.add((nV, nF), None, 'head', fix=False, vcol=nC, ao=0.35)
# 含鼻樑樹（用於鼻樑橫帶貼合）
NT_FACE = BVHTree.FromPolygons([Vector(v) for v in np.concatenate([HV, nV])],
                               [tuple(f) for f in HF] + [tuple(i + len(HV) for i in f) for f in nF])


def fdecal(pts, off, col, mirror=False):
    head.add(decal(FT, pts, [tuple(range(len(pts)))], FRONT, off, 0.02, 0.02), col, 'head', mirror=mirror, fix=False, ao=0.25)


def circ(cx, cz, rx, rz, n, top=9.0):
    return [(cx + rx * math.cos(a), cz + min(top, rz * math.sin(a))) for a in np.linspace(0, 2 * math.pi, n + 1)[:-1]]


# 銳利暗紅雙眼 + 傲慢冷笑
EX, EZ = 0.0385, 1.6365
fdecal([(EX + x, EZ + z) for x, z in ((-0.0170, -0.0028), (-0.010, 0.0038), (0.002, 0.0052), (0.012, 0.0048),
                                       (0.0195, 0.0032), (0.011, -0.0040), (-0.002, -0.0052), (-0.012, -0.0046))],
       0.0010, (246, 242, 240), mirror=True)
fdecal(circ(EX + 0.0005, EZ, 0.0064, 0.0064, 12, 0.0052), 0.0015, EYE_RED, mirror=True)
fdecal(circ(EX + 0.0005, EZ + 0.0004, 0.0042, 0.0042, 10, 0.0040), 0.0019, EYE_HI, mirror=True)
fdecal(circ(EX + 0.0005, EZ, 0.0022, 0.0024, 8), 0.0023, (18, 8, 10), mirror=True)
fdecal(circ(EX + 0.0025, EZ + 0.0022, 0.0012, 0.0012, 6), 0.0027, (255, 252, 248), mirror=True)
# 黑色銳利上眼線與濃眉（微微壓低展現傲慢）
head.add(ribbon(FT, [(EX - 0.0190, 0, EZ - 0.0030), (EX - 0.010, 0, EZ + 0.0044), (EX + 0.003, 0, EZ + 0.0058), (EX + 0.0215, 0, EZ + 0.0032)],
                FRONT, lambda t: 0.0028 + 0.0020 * math.sin(math.pi * t), 0.0026, 0.014, False), TATTOO, 'head', mirror=True, fix=False, ao=0.15)
head.add(ribbon(FT, [(EX - 0.0185, 0, 1.655), (EX - 0.003, 0, 1.659), (EX + 0.013, 0, 1.662), (EX + 0.028, 0, 1.664)],
                FRONT, lambda t: 0.0068 - 0.0032 * t ** 2, 0.0022, 0.012, False), HAIR_D, 'head', mirror=True, fix=False, ao=0.15)
# 嘴角上揚冷笑
head.add(ribbon(FT, [(-0.024, 0, 1.552), (-0.010, 0, 1.546), (0.010, 0, 1.546), (0.026, 0, 1.555)],
                FRONT, 0.0020, 0.0022, 0.012, False), (124, 72, 68), 'head', fix=False, ao=0.25)

# ── 宿儺對稱黑色面部幾何紋路（對齊特寫參考圖）──
# 1) 額頭中央火焰三叉黑紋
head.add(ribbon(FT, [(0.0, 0, 1.666), (0.0, 0, 1.682), (0.0, 0, 1.696)], FRONT, lambda t: 0.0095 - 0.0055 * t, 0.0020, 0.010, False), TATTOO, 'head', fix=False, ao=0.15)
head.add(ribbon(FT, [(0.006, 0, 1.668), (0.014, 0, 1.678), (0.018, 0, 1.690)], FRONT, lambda t: 0.0055 - 0.003 * t, 0.0020, 0.010, False), TATTOO, 'head', mirror=True, fix=False, ao=0.15)
# 2) 鼻樑橫向黑帶（投影到含鼻子之樹上，緊貼表面）
head.add(ribbon(NT_FACE, [(-0.028, 0, 1.613), (-0.012, 0, 1.608), (0.0, 0, 1.607), (0.012, 0, 1.608), (0.028, 0, 1.613)],
                FRONT, lambda t: 0.0068 + 0.0025 * math.sin(math.pi * t), 0.0014, 0.008, False), TATTOO, 'head', fix=False, ao=0.15)
# 3) 眼下細黑線與雙頰雙條弧形黑紋
head.add(ribbon(FT, [(EX - 0.012, 0, EZ - 0.010), (EX, 0, EZ - 0.011), (EX + 0.014, 0, EZ - 0.009)],
                FRONT, lambda t: 0.0035 - 0.0012 * t, 0.0020, 0.010, False), TATTOO, 'head', mirror=True, fix=False, ao=0.15)
head.add(ribbon(FT, [(0.036, 0, 1.594), (0.056, 0, 1.600), (0.072, 0, 1.612)],
                FRONT, lambda t: 0.0062 - 0.0030 * t, 0.0020, 0.010, False), TATTOO, 'head', mirror=True, fix=False, ao=0.15)
head.add(ribbon(FT, [(0.034, 0, 1.578), (0.054, 0, 1.584), (0.074, 0, 1.596)],
                FRONT, lambda t: 0.0060 - 0.0032 * t, 0.0020, 0.010, False), TATTOO, 'head', mirror=True, fix=False, ao=0.15)
# 4) 下顎兩側粗弧形黑紋
head.add(ribbon(FT, [(0.018, 0, 1.522), (0.040, 0, 1.536), (0.058, 0, 1.556)],
                FRONT, lambda t: 0.0065 - 0.0025 * t, 0.0020, 0.010, False), TATTOO, 'head', mirror=True, fix=False, ao=0.15)

# 耳朵
EC = np.array([0.0885, 0.014, 1.614])
e_out = np.array([0.94, 0.30, 0.0]); e_out /= np.linalg.norm(e_out)
e_y = np.array([-0.30, 0.94, 0.0]); e_y /= np.linalg.norm(e_y)
e_z = np.array([0.0, 0.14, 0.99])


def ear_ring(o, ry, rz):
    a = 2 * np.pi * np.arange(10) / 10
    k = 1 - 0.25 * np.clip(-np.sin(a), 0, 1)
    return EC + e_out * o + (np.cos(a) * ry * k)[:, None] * e_y + (np.sin(a) * rz)[:, None] * e_z


head.add(loft([ear_ring(-0.010, 0.011, 0.020), ear_ring(0.008, 0.015, 0.026), ear_ring(0.012, 0.011, 0.020), ear_ring(0.005, 0.006, 0.012)]),
         SKIN, 'head', mirror=True, ao=0.6)

# ── 向上微梳的俐落黑色短髮（露出額頭黑紋，對齊三視圖）──
N_R = 30
HL = np.array([(0, 1.696), (22, 1.696), (42, 1.686), (58, 1.662), (72, 1.630), (88, 1.638), (108, 1.630), (132, 1.580), (156, 1.552), (180, 1.544)])
HAIR_P = np.array([(1.540, 0.072, 0.100, 0.078), (1.580, 0.086, 0.104, 0.100), (1.620, 0.094, 0.107, 0.114),
                   (1.665, 0.097, 0.110, 0.119), (1.702, 0.094, 0.112, 0.116), (1.730, 0.082, 0.098, 0.102),
                   (1.750, 0.058, 0.072, 0.076)])


def hair_pt(z, a, grow=0.0):
    hw, yf, yb = [np.interp(z, HAIR_P[:, 0], HAIR_P[:, k]) + grow for k in (1, 2, 3)]
    c, s = math.sin(a), math.cos(a)
    p = 2.4
    return np.array([np.sign(c) * abs(c) ** (2 / p) * hw, -(abs(s) ** (2 / p)) * yf if s > 0 else abs(s) ** (2 / p) * yb, z])


def hair_grad(t):
    t = max(0.0, min(1.0, t))
    if t < 0.5:
        k = t * 2
        return np.array(HAIR_D) * (1 - k) + np.array(HAIR_M) * k
    k = (t - 0.5) * 2
    return np.array(HAIR_M) * (1 - k) + np.array(HAIR_L) * k


cols_a = [2 * math.pi * j / N_R for j in range(N_R)]
adeg = lambda a: abs((math.degrees(a) + 180) % 360 - 180)
hl = [np.interp(adeg(a), HL[:, 0], HL[:, 1]) for a in cols_a]
rows_h, vc_h = [], []
for u in (-1, 0, 0.35, 0.72, 1.0):
    rows_h.append(np.array([hair_pt(lerp(hl[j], 1.716, max(0, u)), a, -0.011 if u < 0 else 0.0) for j, a in enumerate(cols_a)]))
    vc_h += [hair_grad(0.15 + 0.35 * max(0, u))] * N_R
for z, k in ((1.734, 0.55), (1.752, 0.65)):
    rows_h.append(np.array([hair_pt(z, a) for a in cols_a]))
    vc_h += [hair_grad(k)] * N_R
HRV, HRF = loft(rows_h, False, False)
ti = len(HRV)
HRV = np.concatenate([HRV, [(0.0, 0.0, 1.758)]])
vc_h.append(hair_grad(0.75))
b0 = (len(rows_h) - 1) * N_R
HRF += [(b0 + j, b0 + (j + 1) % N_R, ti) for j in range(N_R)]
head.add((HRV, HRF), None, 'head', vcol=vc_h, ao=0.55)
CAP_TREE = BVHTree.FromPolygons([Vector(v) for v in np.concatenate([HV, HRV])],
                                [tuple(f) for f in HF] + [tuple(i + len(HV) for i in f) for f in HRF])

for deg, z, d, ln, rx, ry in [
    (0, 1.706, (0.02, 0.24, 0.97), 0.092, 0.036, 0.026),
    (18, 1.704, (0.24, 0.26, 0.93), 0.090, 0.036, 0.026),
    (-18, 1.704, (-0.24, 0.26, 0.93), 0.090, 0.036, 0.026),
    (40, 1.696, (0.48, 0.28, 0.83), 0.088, 0.035, 0.025),
    (-40, 1.696, (-0.48, 0.28, 0.83), 0.088, 0.035, 0.025),
    (66, 1.688, (0.64, 0.34, 0.68), 0.084, 0.034, 0.024),
    (-66, 1.688, (-0.64, 0.34, 0.68), 0.084, 0.034, 0.024),
    (98, 1.690, (0.58, 0.56, 0.58), 0.086, 0.036, 0.025),
    (-98, 1.690, (-0.58, 0.56, 0.58), 0.086, 0.036, 0.025),
    (132, 1.696, (0.36, 0.66, 0.66), 0.088, 0.038, 0.026),
    (-132, 1.696, (-0.36, 0.66, 0.66), 0.088, 0.038, 0.026),
    (160, 1.702, (0.16, 0.56, 0.80), 0.090, 0.042, 0.028),
    (-160, 1.702, (-0.16, 0.56, 0.80), 0.090, 0.042, 0.028),
    (180, 1.706, (0.0, 0.50, 0.86), 0.094, 0.046, 0.030),
    (0, 1.734, (0.0, 0.38, 0.92), 0.092, 0.046, 0.032),
    (180, 1.734, (0.0, 0.42, 0.90), 0.090, 0.046, 0.032),
    (90, 1.724, (0.48, 0.34, 0.80), 0.082, 0.038, 0.026),
    (-90, 1.724, (-0.48, 0.34, 0.80), 0.082, 0.038, 0.026),
]:
    a = math.radians(deg)
    o = np.array([math.sin(a), -math.cos(a), 0.0])
    h = CAP_TREE.ray_cast(Vector(o * 0.35 + (0, 0, z)), Vector(-o))[0]
    if h is None:
        h = Vector((0.0, 0.0, z))
    V, F, tv = spike(np.array(h) - o * 0.018, d, ln, rx, ry, (0, 0.014, 0), 5)
    head.add((V, F), None, 'head', vcol=[hair_grad(lerp(0.18, 0.95, t)) for t in tv], ao=0.5)

# 頭頂再疊一層細髮束，往後梳起、長短交錯
for i in range(26):
    a = i * 2.39996                                                    # 黃金角散布，避免排成一圈
    r = 0.074 * math.sqrt((i + 0.5) / 26)
    x, y = math.sin(a) * r * 0.92, -math.cos(a) * r + 0.004
    h = CAP_TREE.ray_cast(Vector((x, y, 1.90)), Vector((0, 0, -1)))[0]
    if h is None:
        continue
    d = (x * 5.2, 0.42 + y * 2.6, 0.92)
    V, F, tv = spike(np.array(h) - (0, 0, 0.012), d, 0.066 + 0.020 * ((i * 7) % 5) / 4, 0.0165, 0.0120, (x * 0.12, 0.016, 0), 5)
    head.add((V, F), None, 'head', vcol=[hair_grad(lerp(0.12 + 0.10 * (i % 3), 1.0, t)) for t in tv], ao=0.45)

# 後頸短碎髮收尾
for deg in (-150, -166, 180, 166, 150):
    a = math.radians(deg)
    o = np.array([math.sin(a), -math.cos(a), 0.0])
    h = CAP_TREE.ray_cast(Vector(o * 0.35 + (0, 0, 1.592)), Vector(-o))[0]
    if h is None:
        continue
    V, F, tv = spike(np.array(h) - o * 0.012, (o[0] * 0.3, o[1] * 0.3, -0.92), 0.048, 0.018, 0.012, None, 5)
    head.add((V, F), None, 'head', vcol=[hair_grad(lerp(0.08, 0.45, t)) for t in tv], ao=0.45)

# ------------------------------------------------------------ 建立物件與 AO
mat = rk.material('SukunaMat', rough=0.70, vcol=True)
mat_mark = rk.material('SukunaMark', rough=0.35, vcol=True, emission=(1.0, 0.12, 0.22, 1.0))
OBS = {}
for b, ang in ((body, 42), (head, 44), (arms_b, 50), (mark_b, 60)):
    OBS[b.name] = b.finish(mat_mark if b is mark_b else mat, ang)

golden = np.pi * (3 - np.sqrt(5))
kk = np.arange(18)
rr = np.sqrt((kk + 0.5) / 18)
HEMI = np.stack([rr * np.cos(kk * golden), rr * np.sin(kk * golden), np.sqrt(1 - rr ** 2)], 1)


def bake_ao(builds, dist, low=0.22):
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
        ao = np.clip(ao * 1.18, low, 1) ** 1.08
        ao *= 0.84 + 0.16 * smoothstep(0.0, 1.1, co[:, 2])
        b.paint(o, ao)


bake_ao([body, head, arms_b], 0.13, 0.24)
mark_b.paint(OBS['S_Mark'], np.ones(len(OBS['S_Mark'].data.vertices)))
MESH = [OBS[n] for n in ('S_Body', 'S_Head', 'S_Arms', 'S_Mark')]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, 'TOTAL', sum(TRIS.values()))

# ============================================================ 骨架（100% 沿用 SlashRig 40 骨）
PALM_P = (0.066, 0.0, 0.075)
SIGN0 = Vector((0, -0.330, 1.250))
bones = [
    ('root', (0, 0, 0), (0, 0, 0.2), None),
    ('hips', (0, 0.008, 0.945), (0, 0.008, 1.06), 'root'),
    ('spine', (0, 0.008, 1.06), (0, 0.006, 1.20), 'hips'),
    ('chest', (0, 0.006, 1.20), (0, 0.012, 1.45), 'spine'),
    ('neck', (0, 0.012, 1.455), (0, 0.004, 1.545), 'chest'),
    ('head', (0, 0.004, 1.545), (0, 0, 1.79), 'neck'),
    ('eye', EYE, EYE + Vector((0, -0.08, 0)), 'head'),
    ('sign', SIGN0, SIGN0 + Vector((0, -0.08, 0)), 'chest'),
    ('belt', tuple(KN + (0, 0, -0.012)), tuple(KN + (0, 0, -0.20)), 'hips'),
]
for side, sg in (('_L', 1), ('_R', -1)):
    f = lambda p: (float(p[0]) * sg, float(p[1]), float(p[2]))
    bones += [
        ('clavicle' + side, f((0.030, 0.004, 1.435)), f(S), 'chest'),
        ('upperarm' + side, f(S), f(E), 'clavicle' + side),
        ('forearm' + side, f(E), f(W), 'upperarm' + side),
        ('hand' + side, f(W), f(hand_pt(0.085, 0, 0)), 'forearm' + side),
        ('fingerA1' + side, f(hand_pt(KN_A, V_A, -0.004)), f(hand_pt(J_A, 0.029, -0.004)), 'hand' + side),
        ('fingerA2' + side, f(hand_pt(J_A, 0.029, -0.004)), f(hand_pt(0.191, 0.0275, -0.004)), 'fingerA1' + side),
        ('fingerM1' + side, f(hand_pt(KN_M, V_M, -0.004)), f(hand_pt(J_M, 0.0092, -0.004)), 'hand' + side),
        ('fingerM2' + side, f(hand_pt(J_M, 0.0092, -0.004)), f(hand_pt(0.201, 0.0080, -0.004)), 'fingerM1' + side),
        ('fingerB1' + side, f(hand_pt(KN_B, -0.0200, -0.004)), f(hand_pt(J_B, -0.0195, -0.004)), 'hand' + side),
        ('fingerB2' + side, f(hand_pt(J_B, -0.0195, -0.004)), f(hand_pt(0.165, -0.020, -0.004)), 'fingerB1' + side),
        ('thumb1' + side, f(hand_pt(*TH1)), f(hand_pt(*TH2)), 'hand' + side),
        ('thumb2' + side, f(hand_pt(*TH2)), f(hand_pt(*(TH2 + (TH2 - TH1) * 0.9))), 'thumb1' + side),
        ('thigh' + side, f(HIP), f(KNEE), 'hips'),
        ('shin' + side, f(KNEE), f(ANK), 'thigh' + side),
        ('foot' + side, f(ANK), f(foot([(0, -0.14, 0.03)])[0]), 'shin' + side),
    ]
bones += [('palm', f(hand_pt(*PALM_P)), f(hand_pt(PALM_P[0], 0, PALM_P[2] + 0.06)), 'hand_R')]
rig = Rig('SlashRig', bones)
rig.bind(*MESH)

# ============================================================ 姿勢與動畫（100% 沿用 19 個片段）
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


def legs(p, L=(0, 0, 0), R_=(0, 0, 0), pitch=(0, 0), yaw=(0, 0), out=0.25):
    D = p.D('root')
    Dr = D.to_3x3().normalized()
    for sd, off, pt, yw in (('_L', L, pitch[0], yaw[0]), ('_R', R_, pitch[1], yaw[1])):
        sg = SGN[sd]
        t = side_vec(ANK, sd) + Vector(off)
        rot = (R(z=sg * yw) @ R(x=pt)).to_3x3()
        if pt > 0:
            ball = Vector((0, -0.185, -0.10))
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


sway = lambda t, k=1, ph=0.0: math.sin(2 * math.pi * (t * k) - ph)
lerp_t = lambda a, b, k: tuple(x.lerp(y, k) if isinstance(x, Vector) else x + (y - x) * k for x, y in zip(a, b))
flow = lambda p, x=0, z=0: p.rot('belt', x=x, z=z)

FG_RELAX = (18, 26, 26, 32, 12, 8, 14, 22, 28, 0, 0)
FG_OPEN = (2, 8, 6, 10, -8, -12, 6, 1, 8, 6, 0)
FG_BLADE = (0, 4, 4, 8, 10, 12, 8, 0, 4, -2, 0)
FG_FIST = (78, 96, 82, 98, 52, 30, 40, 80, 97, 0, 0)
FG_SHRINE = (22, 26, 36, 44, 6, -8, 6, 2, 4, -2, 0)

CROSS_R = (V3(0.095, -0.220, 1.245), V3(0.88, 0.28, -0.10), V3(0.0, 0.95, 0.28), V3(-0.90, -0.18, -0.65), FG_RELAX)
CROSS_L = (V3(-0.088, -0.197, 1.202), V3(-0.88, 0.28, 0.08), V3(0.0, 0.95, -0.28), V3(0.90, -0.18, -0.65), FG_RELAX)
SIDE_L = (V3(0.268, -0.048, 0.905), V3(0.02, -0.26, -0.96), V3(-1, 0.10, 0), V3(0.5, 1, 0), FG_RELAX)
HIP_L = (V3(0.205, -0.075, 1.075), V3(-0.35, -0.78, -0.52), V3(-0.88, 0.45, -0.10), V3(0.95, 0.55, -0.2), FG_FIST)

SIGN_C = V3(0, -0.295, 1.315)
SIGN_R = (V3(-0.028, -0.292, 1.298), V3(0.14, -0.12, 0.98), V3(0.98, 0.08, -0.14), V3(-0.85, -0.1, -0.6), FG_SHRINE)
SIGN_L = (V3(0.028, -0.292, 1.298), V3(-0.14, -0.12, 0.98), V3(-0.98, 0.08, -0.14), V3(0.85, -0.1, -0.6), FG_SHRINE)

BOW_L = (V3(0.080, -0.545, 1.390), V3(-0.08, -0.98, 0.12), V3(-0.98, 0.08, -0.10), V3(0.85, 0.0, -0.55), FG_FIST)
BOW_R_DRAW = (V3(-0.175, -0.165, 1.405), V3(0.16, -0.96, 0.18), V3(0.96, 0.16, -0.14), V3(-0.65, 0.85, 0.25), FG_OPEN)
BOW_R_REL = (V3(-0.270, -0.020, 1.385), V3(-0.35, -0.82, 0.45), V3(0.85, -0.35, 0.35), V3(-0.55, 0.90, 0.35), FG_OPEN)

SL_R_WIND = (V3(-0.285, -0.110, 1.545), V3(-0.35, -0.45, 0.82), V3(0.82, -0.52, -0.18), V3(-0.65, 0.65, -0.45), FG_BLADE)
SL_R_END = (V3(0.245, -0.425, 1.185), V3(0.75, -0.55, -0.35), V3(0.32, 0.22, 0.92), V3(-0.5, -0.4, -0.8), FG_BLADE)
SL_L_WIND = (V3(0.285, -0.110, 1.545), V3(0.35, -0.45, 0.82), V3(-0.82, -0.52, -0.18), V3(0.65, 0.65, -0.45), FG_BLADE)
SL_L_END = (V3(-0.245, -0.425, 1.185), V3(-0.75, -0.55, -0.35), V3(-0.32, 0.22, 0.92), V3(0.5, -0.4, -0.8), FG_BLADE)
CL_X_UP_R = (V3(-0.185, -0.325, 1.480), V3(0.45, -0.78, 0.42), V3(0.82, 0.35, -0.45), V3(-0.8, 0.2, -0.5), FG_BLADE)
CL_X_OUT_R = (V3(-0.350, -0.440, 1.180), V3(-0.65, -0.68, -0.34), V3(-0.45, 0.15, 0.88), V3(-0.85, 0.2, -0.6), FG_BLADE)

mir = lambda t: tuple(V3(-v.x, v.y, v.z) if isinstance(v, Vector) else v for v in t)
blend = lambda a, b, k: tuple(lerp_t(x, y, k) if isinstance(x, tuple) else x.lerp(y, k) for x, y in zip(a, b))
shift = lambda a, dx=0, dy=0, dz=0: (a[0] + V3(dx, dy, dz),) + a[1:]


def put(p, sd, tgt, bone='chest'):
    D = p.D(bone) if bone else Matrix.Identity(4)
    r = D.to_3x3()
    arm(p, sd, D @ tgt[0], r @ tgt[1], r @ tgt[2], r @ tgt[3])
    fingers(p, sd, tgt[4])


def glob(p, a):
    D = p.D('chest')
    r = D.to_3x3()
    return (D @ a[0], r @ a[1], r @ a[2], r @ a[3], a[4])


def seq(s, *ks):
    if s <= ks[0][0]:
        return ks[0][1]
    for (t0, a), (t1, b) in zip(ks, ks[1:]):
        if s <= t1:
            return blend(a, b, keys(s, (t0, 0), (t1, 1)))
    return ks[-1][1]


def stance(p, t, yaw=0.0, chin=6.0):
    b, b2 = sway(t), sway(t, 1, 0.9)
    p.rot('root')
    torso(p, (0, 0, yaw), (0.002 * b, 0, -0.004), (-1.2 + 0.3 * b2, 0, yaw * 0.2), (-1.5 - 0.7 * b2, 0, yaw * 0.2),
          (2.0, 0, -yaw * 0.35), (2.0 - chin + 0.5 * b2, 0, -yaw * 0.55 + 1.0 * sway(t, 1, 2.0)))
    legs(p, (0.024, -0.015, 0), (-0.024, 0.015, 0), yaw=(8, 6))
    flow(p, 2.0 * b, 2.5 * b2)


def idle(t):
    p = rig.pose()
    stance(p, t, yaw=0.0, chin=6.0)
    put(p, '_L', CROSS_L)
    put(p, '_R', CROSS_R)
    return p


def select(t):
    p = rig.pose()
    stance(p, t, yaw=-14.0, chin=9.0)
    put(p, '_L', CROSS_L)
    put(p, '_R', CROSS_R)
    return p


def win(t):
    p = rig.pose()
    stance(p, t, yaw=-10.0, chin=11.0)
    put(p, '_L', CROSS_L)
    put(p, '_R', CROSS_R)
    return p


def run(t):
    p = rig.pose()
    a = 2 * math.pi * t
    s, c = math.sin(a), math.cos(a)
    c2 = math.cos(2 * a - 0.35)
    p.rot('root', move=(0, 0, 0.026 * max(0, math.cos(2 * a)) ** 1.5))
    torso(p, (14, -3 * s, -9 * c), (0.012 * s, -0.02, -0.062 + 0.018 * c2), (7, 2 * s, 8 * c), (5 + 1.5 * c2, 2 * s, 11 * c), (-7, 0, -3 * c), (-12 - 1.5 * c2, 0, -6 * c))

    def leg(ph):
        return (keys(ph, (0, -0.27), (0.21, 0.02), (0.42, 0.32), (0.62, 0.29), (0.84, -0.24), (0.94, -0.31), (1, -0.27)),
                keys(ph, (0, 0.0), (0.30, 0.0), (0.42, 0.045), (0.60, 0.30), (0.80, 0.19), (0.93, 0.05), (1, 0.0)),
                keys(ph, (0, -12), (0.10, 0), (0.28, 6), (0.42, 46), (0.62, 56), (0.82, 4), (1, -12)))
    l, r = leg(t % 1.0), leg((t + 0.5) % 1.0)
    legs(p, (-0.045, l[0], l[1]), (0.045, r[0], r[1]), (l[2], r[2]), (-4, -4), 0.10)
    fwd = (V3(-0.130, -0.330, 1.260), V3(0.20, -0.62, 0.75), V3(0.95, 0.2, 0), V3(-0.5, 0.8, -0.6), FG_FIST)
    bak = (V3(-0.255, 0.095, 1.055), V3(0.05, -0.78, -0.62), V3(1, 0, 0), V3(-0.35, 1, 0.1), FG_FIST)
    put(p, '_R', blend(bak, fwd, 0.5 + 0.5 * c))
    put(p, '_L', blend(mir(bak), mir(fwd), 0.5 - 0.5 * c))
    flow(p, 28 + 10 * math.cos(2 * a - 1.2), 6 * s)
    return p


def jump(t):
    p = rig.pose()
    b, b2 = sway(t), sway(t, 1, 1.1)
    p.rot('root')
    torso(p, (6, 0, -6), (0, 0, 0.004 * b), (3, 0, 2), (1, 0, 2), (0, 0, 1), (2 + b2, 0, 1))
    legs(p, (-0.012, -0.095, 0.210 + 0.012 * b), (0.012, 0.125, 0.095 - 0.010 * b), (24 + 3 * b, 38 - 3 * b), (0, 0), 0.12)
    put(p, '_L', shift(SIDE_L, 0.110 + 0.01 * b2, -0.04, 0.145 + 0.01 * b))
    put(p, '_R', shift(mir(SIDE_L), -0.110 - 0.01 * b2, -0.04, 0.145 + 0.01 * b))
    flow(p, 14 + 6 * b, 4 * b2)
    return p


def dash(t):
    p = rig.pose()
    k = keys(t, (0, 0.45), (0.25, 1), (0.65, 0.9), (1, 0.25))
    p.rot('root', move=(0, 0, 0.032 * k))
    torso(p, (28 * k, 0, -12 * k), (0, -0.09 * k, -0.11 * k), (10 * k, 0, 5 * k), (6 * k, 0, 5 * k), (-12 * k, 0, 2), (-22 * k, 0, 2))
    legs(p, (-0.01, -0.14 * k, 0.09 * k), (0.01, 0.42 * k, 0.12 * k), (18 * k, 56 * k), (0, 0), 0.12)
    for sd, sg in (('_L', 1), ('_R', -1)):
        put(p, sd, blend(mir(SIDE_L) if sg < 0 else SIDE_L, (V3(sg * 0.315, 0.235, 1.050), V3(sg * 0.25, 0.48, -0.84), V3(-sg, 0.3, 0.2), V3(sg * 0.5, 0.6, 0.4), FG_BLADE), k))
    flow(p, 52 * k)
    return p


def slash_(t, sg=-1):
    s = t * 0.34
    sd, od = ('_R', '_L') if sg < 0 else ('_L', '_R')
    w0, e0 = (SL_R_WIND, SL_R_END) if sg < 0 else (SL_L_WIND, SL_L_END)
    rc, oc = (CROSS_R, CROSS_L) if sg < 0 else (CROSS_L, CROSS_R)
    p = rig.pose()
    k = keys(s, (0, 0), (0.07, -0.6), (0.17, 1.0), (0.26, 0.7), (0.34, 0))
    p.rot('root')
    torso(p, (4 * abs(k), 0, -sg * 10 * k), (0, -0.045 * max(0, k), -0.020 * abs(k)),
          (4 * abs(k), 0, -sg * 10 * k), (3 * abs(k), 0, -sg * 14 * k), (0, 0, sg * 12 * k), (1 - 3 * abs(k), 0, sg * 18 * k))
    legs(p, (0.024, -0.10 * max(0, k) if sg < 0 else 0.12 * max(0, k), 0), (-0.024, 0.12 * max(0, k) if sg < 0 else -0.10 * max(0, k), 0), yaw=(8, 6))
    put(p, sd, seq(s, (0, glob(p, rc)), (0.07, glob(p, w0)), (0.17, e0), (0.26, shift(e0, 0, 0.03, -0.02)), (0.34, glob(p, rc))), bone=None)
    put(p, od, seq(s, (0, oc), (0.14, mir(HIP_L) if sg < 0 else HIP_L), (0.26, mir(HIP_L) if sg < 0 else HIP_L), (0.34, oc)))
    flow(p, 16 * abs(k), sg * 8 * k)
    return p


def cleave(t):
    s = t * 0.55
    p = rig.pose()
    z = keys(s, (0, 0), (0.09, -12), (0.18, 12), (0.27, -14), (0.36, 10), (0.55, 0))
    fw = keys(s, (0, 0), (0.08, 1), (0.38, 1), (0.55, 0))
    p.rot('root')
    torso(p, (8 * fw, 0, z * 0.6), (0, -0.08 * fw, -0.045 * fw), (5 * fw, 0, z * 0.7), (4 * fw, 0, z * 0.8), (0, 0, -z * 0.6), (-4 * fw, 0, -z))
    legs(p, (0.035, -0.16 * fw, 0), (-0.035, 0.16 * fw, 0), (14 * fw, 0), (10, 12), 0.22)
    put(p, '_R', seq(s, (0, glob(p, CROSS_R)), (0.06, glob(p, SL_R_WIND)), (0.12, SL_R_END), (0.24, glob(p, CL_X_UP_R)), (0.36, CL_X_OUT_R), (0.43, shift(CL_X_OUT_R, 0, 0.02, -0.01)), (0.55, glob(p, CROSS_R))), bone=None)
    put(p, '_L', seq(s, (0, glob(p, CROSS_L)), (0.14, glob(p, SL_L_WIND)), (0.21, SL_L_END), (0.26, glob(p, mir(CL_X_UP_R))), (0.36, mir(CL_X_OUT_R)), (0.43, shift(mir(CL_X_OUT_R), 0, 0.02, -0.01)), (0.55, glob(p, CROSS_L))), bone=None)
    flow(p, 26 * fw, z * 0.8)
    return p


def shrine(t):
    s = t * 2.60
    p = rig.pose()
    sign_w = keys(s, (0, 0), (0.38, 1), (1.82, 1), (1.96, 0))
    bow_w = keys(s, (1.82, 0), (2.15, 1), (2.42, 0.9), (2.60, 0))
    rel = keys(s, (2.20, 0), (2.28, 1), (2.46, 0.6), (2.60, 0))
    p.rot('root')
    torso(p, (2 * sign_w - 2 * bow_w, 0, -24 * bow_w), (0, -0.02 * sign_w, -0.015 * sign_w - 0.025 * bow_w),
          (-3 * sign_w + 3 * bow_w, 0, -10 * bow_w), (-2 * sign_w + 2 * bow_w, 0, -12 * bow_w),
          (2 * sign_w, 0, 20 * bow_w), (-6 * sign_w + 2 * bow_w, 0, 26 * bow_w))
    legs(p, (0.045 * sign_w + 0.03, -0.08 * bow_w, 0), (-0.045 * sign_w - 0.03, 0.12 * bow_w, 0), yaw=(10, 10 + 18 * bow_w), out=0.30)
    r_bow = blend(BOW_R_DRAW, BOW_R_REL, rel)
    put(p, '_R', seq(s, (0, CROSS_R), (0.36, SIGN_R), (1.82, SIGN_R), (2.16, BOW_R_DRAW), (2.22, BOW_R_DRAW), (2.28, BOW_R_REL), (2.45, r_bow), (2.60, CROSS_R)))
    put(p, '_L', seq(s, (0, CROSS_L), (0.36, SIGN_L), (1.82, SIGN_L), (2.16, BOW_L), (2.45, shift(BOW_L, 0, 0.02 * rel, -0.02 * rel)), (2.60, CROSS_L)))
    D = p.D('chest')
    q = (D @ SIGN_C).lerp(p.pos('palm'), bow_w)
    p.rot('sign', move=D.inverted() @ q - SIGN0)
    flow(p, 12 * sign_w + 20 * bow_w, 8 * rel)
    return p


def hit(t):
    p = rig.pose()
    k = keys(t, (0, 0.35), (0.16, 1), (0.45, 0.55), (1, 0))
    w = math.exp(-t * 4) * math.sin(t * 20)
    p.rot('root')
    torso(p, (-11 * k, 3 * w, -8 * k), (0, 0.075 * k, -0.050 * k), (-10 * k, 0, 0), (-9 * k, 4 * w, -8 * k), (9 * k, 0, 0), (16 * k, 6 * w, 10 * w))
    legs(p, (0.024, -0.07 * k, 0.05 * k), (-0.024, 0.15 * k, 0), (-14 * k, 10 * k), (8, 6 + 10 * k))
    put(p, '_L', blend(CROSS_L, (V3(0.250, -0.270, 1.160), V3(0.15, -0.75, 0.35), V3(-0.8, -0.1, -0.5), V3(1, 0.4, -0.5), FG_RELAX), k))
    put(p, '_R', blend(CROSS_R, (V3(-0.250, -0.270, 1.160), V3(-0.15, -0.75, 0.35), V3(0.8, -0.1, -0.5), V3(-1, 0.4, -0.5), FG_RELAX), k))
    flow(p, -10 * k)
    return p


LIFT = {}


def lose(t):
    p = rig.pose()
    k = keys(t, (0.0, 0), (0.18, 0.13), (0.52, 1), (1, 1))
    kn = keys(t, (0, 0), (0.25, 1), (0.52, 0.35), (1, 0.28))
    b = keys(t, (0.50, 0), (0.60, 1), (0.72, 0), (1, 0))
    a = -89 * k
    piv = Vector((0, 0.10, 0.10))
    off = piv - R(x=a) @ piv
    p.rot('root', x=a, move=(off.x, off.y + 0.10 * k, off.z + LIFT.get(round(t * 1000), 0.0) + 0.045 * b))
    fl = keys(t, (0, 0), (0.45, 1), (0.60, 0.1), (1, 0))
    torso(p, (-6 * kn, 0, 0), (0, 0.02 * kn, -0.12 * kn * (1 - k) - 0.004), (-4 * kn + 4 * k, 0, 3 * k), (2 * k, 0, 4 * k), (10 * kn + 2 * k, 0, 0), (1 + 15 * fl - 4 * k, 0, 18 * k))
    legs(p, (0.02 * k, 0.010 * k, 0.17 * k), (-0.04 * k, 0.03 * kn * (1 - k) + 0.040 * k, 0.02 * k), (-10 * k, 20 * k), (3 + 5 * k, 3 + 12 * k), 0.30)
    ka = keys(t, (0.04, 0), (0.50, 1), (1, 1))
    put(p, '_R', blend(CROSS_R, (V3(-0.44, 0.030 - 0.10 * fl, 1.18), V3(-0.80, -0.10, -0.55), V3(-0.10, -1, 0.1), V3(-0.5, 0.35, 0.75), FG_RELAX), ka))
    put(p, '_L', blend(CROSS_L, (V3(0.41, 0.030 - 0.10 * fl, 1.06), V3(0.80, -0.10, -0.55), V3(0.10, -1, 0.1), V3(0.5, 0.35, 0.75), FG_RELAX), ka))
    flow(p, -30 * fl - 14 * k)
    return p


cam = lambda x, y, d: EYE + V3(-x, -d, y)
cdir = lambda x, y, d: V3(-x, -d, y)


def fp_base(p, shR=(0.215, -0.34, -0.02), shL=(-0.215, -0.34, -0.02)):
    p.rot('root')
    for sd, sh in (('_R', shR), ('_L', shL)):
        p.rot('clavicle' + sd, move=cam(*sh) - side_vec(S, sd))


def fpt(sg, pos, f, n, pole, g):
    m = lambda v: (sg * v[0], v[1], v[2])
    return (cam(*m(pos)), cdir(*m(f)), cdir(*m(n)), cdir(*m(pole)), g)


FG_LOOSE = (38, 48, 44, 54, 24, 12, 18, 42, 50, 0, 0)
fp_rest = lambda sg: fpt(sg, (0.172, -0.148, 0.375), (-0.28, 0.25, 1), (-0.70, -0.68, 0.06), (0.8, -0.7, -0.1), FG_LOOSE)
fp_low = lambda sg: fpt(sg, (0.21, -0.24, 0.30), (-0.2, 0.10, 1), (-0.7, -0.7, 0), (0.8, -0.7, 0), FG_FIST)
fput = lambda p, sd, tg: put(p, sd, tg, bone=None)


def fp_idle(t):
    p = rig.pose()
    fp_base(p)
    for sd, sg, ph in (('_R', 1, 0.0), ('_L', -1, 0.5)):
        fput(p, sd, shift(fp_rest(sg), -sg * 0.002 * sway(t, 1, ph), 0, 0.004 * sway(t, 1, 0.8 + ph)))
    return p


def fp_run(t):
    p = rig.pose()
    fp_base(p)
    c = math.cos(2 * math.pi * t)
    for sd, sg, w in (('_R', 1, c), ('_L', -1, -c)):
        fput(p, sd, fpt(sg, (0.185 - 0.018 * w, -0.200 + 0.025 * w, 0.355 + 0.038 * w), (-0.28 - 0.10 * w, 0.24 + 0.10 * w, 1), (-0.85, -0.45, 0.05), (0.8, -0.7, -0.1), FG_FIST))
    return p


def fp_dash(t):
    p = rig.pose()
    fp_base(p)
    k = keys(t, (0, 0.2), (0.35, 1), (1, 0))
    for sd, sg in (('_R', 1), ('_L', -1)):
        fput(p, sd, blend(fp_rest(sg), fpt(sg, (0.245, -0.185, 0.345), (0.22, 0.42, 1), (-0.75, -0.40, 0.5), (0.8, -0.7, -0.1), FG_BLADE), k))
    return p


def fp_slash_(t, sg=1):
    s = t * 0.34
    p = rig.pose()
    fp_base(p)
    sd, od = ('_R', '_L') if sg > 0 else ('_L', '_R')
    w0 = fpt(sg, (0.26, 0.04, 0.36), (-0.15, 0.72, 0.68), (-0.82, -0.35, 0.45), (0.9, -0.5, 0), FG_BLADE)
    e0 = fpt(sg, (-0.15, -0.11, 0.42), (-0.72, -0.22, 0.65), (-0.28, 0.90, 0.28), (0.6, -0.9, 0), FG_BLADE)
    fput(p, sd, seq(s, (0, fp_rest(sg)), (0.07, w0), (0.17, e0), (0.26, shift(e0, 0, 0.02, -0.01)), (0.34, fp_rest(sg))))
    fput(p, od, seq(s, (0, fp_rest(-sg)), (0.12, fp_low(-sg)), (0.26, fp_low(-sg)), (0.34, fp_rest(-sg))))
    return p


def fp_cleave(t):
    s = t * 0.55
    p = rig.pose()
    fp_base(p)
    rw = fpt(1, (0.26, 0.04, 0.36), (-0.15, 0.72, 0.68), (-0.82, -0.35, 0.45), (0.9, -0.5, 0), FG_BLADE)
    re = fpt(1, (-0.15, -0.10, 0.43), (-0.72, -0.22, 0.65), (-0.28, 0.90, 0.28), (0.6, -0.9, 0), FG_BLADE)
    lw = fpt(-1, (0.26, 0.04, 0.36), (-0.15, 0.72, 0.68), (-0.82, -0.35, 0.45), (0.9, -0.5, 0), FG_BLADE)
    le = fpt(-1, (-0.15, -0.10, 0.43), (-0.72, -0.22, 0.65), (-0.28, 0.90, 0.28), (0.6, -0.9, 0), FG_BLADE)
    xu_r = fpt(1, (-0.08, 0.01, 0.43), (0.35, 0.65, 0.68), (-0.85, 0.35, -0.35), (0.9, -0.5, 0), FG_BLADE)
    xo_r = fpt(1, (0.24, -0.11, 0.40), (0.68, -0.25, 0.68), (-0.32, 0.86, 0.35), (0.9, -0.6, 0), FG_BLADE)
    xu_l = fpt(-1, (-0.08, 0.01, 0.43), (0.35, 0.65, 0.68), (-0.85, 0.35, -0.35), (0.9, -0.5, 0), FG_BLADE)
    xo_l = fpt(-1, (0.24, -0.11, 0.40), (0.68, -0.25, 0.68), (-0.32, 0.86, 0.35), (0.9, -0.6, 0), FG_BLADE)
    fput(p, '_R', seq(s, (0, fp_rest(1)), (0.06, rw), (0.12, re), (0.24, xu_r), (0.36, xo_r), (0.55, fp_rest(1))))
    fput(p, '_L', seq(s, (0, fp_rest(-1)), (0.14, lw), (0.21, le), (0.26, xu_l), (0.36, xo_l), (0.55, fp_rest(-1))))
    return p


def fp_shrine(t):
    s = t * 2.60
    p = rig.pose()
    fp_base(p)
    sr = fpt(1, (0.032, -0.135, 0.425), (-0.12, 0.96, 0.16), (-0.98, -0.12, 0.08), (0.9, -0.65, -0.1), FG_SHRINE)
    sl = fpt(-1, (0.032, -0.135, 0.425), (-0.12, 0.96, 0.16), (-0.98, -0.12, 0.08), (0.9, -0.65, -0.1), FG_SHRINE)
    bl = fpt(-1, (0.025, -0.095, 0.495), (0.06, 0.15, 0.98), (0.96, 0.10, -0.06), (0.85, -0.75, 0), FG_FIST)
    br_d = fpt(1, (0.155, -0.095, 0.325), (-0.30, 0.25, 0.92), (-0.95, 0.0, -0.25), (0.95, -0.35, -0.2), FG_OPEN)
    br_r = fpt(1, (0.245, -0.125, 0.295), (0.25, 0.20, 0.94), (-0.92, -0.35, 0.15), (0.95, -0.45, -0.1), FG_OPEN)
    fput(p, '_R', seq(s, (0, fp_rest(1)), (0.36, sr), (1.82, sr), (2.16, br_d), (2.22, br_d), (2.28, br_r), (2.60, fp_rest(1))))
    fput(p, '_L', seq(s, (0, fp_rest(-1)), (0.36, sl), (1.82, sl), (2.16, bl), (2.42, shift(bl, 0, 0.015, -0.015)), (2.60, fp_rest(-1))))
    return p


CLIPS = [
    ('idle', 2.4, idle, 4, True),
    ('select', 2.4, select, 4, True),
    ('win', 2.4, win, 4, True),
    ('run', 0.8, run, 1, True),
    ('jump', 1.2, jump, 3, True),
    ('dash', 0.25, dash, 1, False),
    ('slash', 0.34, lambda t: slash_(t, -1), 1, False),
    ('slash2', 0.34, lambda t: slash_(t, 1), 1, False),
    ('cleave', 0.55, cleave, 1, False),
    ('shrine', 2.60, shrine, 2, False),
    ('hit', 0.4, hit, 1, False),
    ('lose', 1.3, lose, 1, False),
    ('fp_idle', 2.4, fp_idle, 4, True),
    ('fp_run', 0.8, fp_run, 2, True),
    ('fp_dash', 0.25, fp_dash, 1, False),
    ('fp_slash', 0.34, lambda t: fp_slash_(t, 1), 1, False),
    ('fp_slash2', 0.34, lambda t: fp_slash_(t, -1), 1, False),
    ('fp_cleave', 0.55, fp_cleave, 1, False),
    ('fp_shrine', 2.60, fp_shrine, 2, False),
]


def world_verts(obs):
    dg = bpy.context.evaluated_depsgraph_get()
    return np.concatenate([rk.co_array(o.evaluated_get(dg)) for o in obs])


_bg = OBS['S_Body'].vertex_groups.get('belt')
_bm = np.array([not any(g.group == _bg.index for g in v.groups) for v in OBS['S_Body'].data.vertices]) if _bg else np.ones(len(OBS['S_Body'].data.vertices), bool)
SOLID = [OBS['S_Body'], OBS['S_Head'], OBS['S_Arms']]
NOTAIL = np.concatenate([_bm, np.ones(len(OBS['S_Head'].data.vertices) + len(OBS['S_Arms'].data.vertices), bool)])
n_l = round(1.3 * rk.FPS)
for _ in range(2):
    for fr in range(n_l + 1):
        t = fr / n_l
        rig.apply(lose(t))
        bpy.context.view_layer.update()
        lo = world_verts(SOLID)[NOTAIL, 2].min()
        key = round(t * 1000)
        LIFT[key] = LIFT.get(key, 0.0) - lo + 0.045 * keys(t, (0.50, 0), (0.60, 1), (0.72, 0), (1, 0))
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


if MODE == 'export':
    rk.export_glb(OUT, [rig.ob] + MESH)
    exact_time(OUT, {'dash': 0.25, 'fp_dash': 0.25, 'slash': 0.34, 'fp_slash': 0.34, 'slash2': 0.34, 'fp_slash2': 0.34, 'cleave': 0.55, 'fp_cleave': 0.55})
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print('SAVED_BLEND', BLEND_OUT)


def rest(on):
    rig.ob.data.pose_position = 'REST' if on else 'POSE'


def visible(names):
    for o in MESH:
        o.hide_render = o.name not in names


ALL = ['S_Body', 'S_Head', 'S_Arms']


def previews(out, sets):
    os.makedirs(out, exist_ok=True)
    cam_o, extra = rk.studio(bg=(0.64, 0.65, 0.70), res=(420, 640))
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
        v = lambda y: dict(yaw=y, pitch=2, dist=9, target=(0, 0, 0.92), ortho=2.00)
        sheet([(None, 0, v(0))] + [('idle', 0, v(y)) for y in (0, 40, 90, 180)], 'views', 5)
    if 'face' in sets:
        res(440, 440)
        sheet([
            (None, 0, dict(yaw=0, pitch=0, dist=3, target=(0, 0, 1.64), ortho=0.42)),
            (None, 0, dict(yaw=35, pitch=4, dist=3, target=(0, 0, 1.64), ortho=0.44)),
            (None, 0, dict(yaw=90, pitch=2, dist=3, target=(0, 0, 1.64), ortho=0.44)),
            (None, 0, dict(yaw=180, pitch=6, dist=3, target=(0, 0, 1.64), ortho=0.44)),
            ('shrine', 20, dict(yaw=0, pitch=4, dist=3, target=(0, -0.15, 1.32), ortho=0.60), ALL + ['S_Mark']),
            ('shrine', 64, dict(yaw=-38, pitch=4, dist=3, target=(0, -0.15, 1.34), ortho=0.95), ALL + ['S_Mark']),
            ('select', 0, dict(yaw=-18, pitch=2, dist=3, target=(0, 0, 1.25), ortho=0.80)),
            (None, 0, dict(yaw=180, pitch=4, dist=3, target=(0, 0.08, 1.04), ortho=0.48)),
        ], 'face', 4)
    if 'fp' in sets:
        floor.hide_render = True
        res(400, 225)
        sheet([(c, f, None, ['S_Arms', 'S_Mark'] if c == 'fp_shrine' else ['S_Arms']) for c, f in
               [('fp_idle', 0), ('fp_dash', 3), ('fp_slash', 5), ('fp_cleave', 10), ('fp_shrine', 16), ('fp_shrine', 64)]], 'fp', 3)
        floor.hide_render = False
    if 'check' in sets:
        ra = rk.co_array(OBS['S_Arms'])
        for n, s_, fn, st, lp in CLIPS:
            N = round(s_ * rk.FPS)
            lo, hi, near, shoulder = 9, -9, 9, 0
            MISS.clear()
            for fr in range(N + 1):
                fn(fr / N)
            for fr in range(N + 1):
                rig.show(n, fr)
                if n.startswith('fp_'):
                    va = world_verts([OBS['S_Arms']])
                    s = (np.stack([np.abs(ra[:, 0]), ra[:, 1], ra[:, 2]], 1) - S) @ AD
                    o = va - np.array(EYE)
                    d, x, y = -o[:, 1], -o[:, 0], o[:, 2]
                    see = (d > 0.005) & (np.abs(x) < d * 1.0264) & (np.abs(y) < d * 0.5774)
                    near = min(near, d[see].min() if see.any() else 9)
                    shoulder += int((see & (s < 0.05)).sum())
                else:
                    z = world_verts(SOLID)[NOTAIL, 2]
                    lo, hi = min(lo, z.min()), max(z.min(), hi)
            print('CHECK', n, f'near={near:.3f} shoulder_in_view={shoulder}' if n.startswith('fp_') else f'minz={lo:.3f}..{hi:.3f}', f'手腕誤差 {max(MISS) * 1000:.1f} mm')


if MODE == 'preview':
    previews(ARGS[1], (ARGS[2] if len(ARGS) > 2 else 'views,face,fp,check').split(','))
