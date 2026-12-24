"""斬擊者（中性基礎角色，識別字 slash_fighter）：Low-Poly 分件放樣 + 解析式權重 -> 骨架 -> 動畫 -> GLB
嚴格使用 40 根骨頭標準階層（SlashRig），與 mods/sukuna/build_sukuna.py 完全相容。
用法:
  blender -b -P blender/slash_fighter.py -- export                   建模、烘動畫、輸出 assets/slash_fighter.glb 與 .blend
  blender -b -P blender/slash_fighter.py -- preview <目錄> [集合]     只算預覽圖（views face fp check）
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
OUT = os.path.join(ROOT, 'assets', 'slash_fighter.glb')
BLEND_OUT = os.path.join(ROOT, 'assets', 'slash_fighter.blend')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 中性配色（sRGB 0-255）
SKIN = (228, 190, 162)
SKIN_D = (192, 152, 126)
HAIR_D = (24, 24, 30)
HAIR_L = (58, 60, 72)
COAT = (46, 48, 56)
COAT_D = (26, 27, 34)
COAT_L = (72, 74, 86)
TRIM = (158, 34, 48)
TRIM_D = (102, 18, 28)
PANTS = (34, 36, 44)
BOOT = (22, 22, 28)
BOOT_L = (44, 44, 52)
WRAP = (52, 48, 56)
MARK = (255, 48, 72)

# ------------------------------------------------------------ 關節位置（左側，公尺 — 40 骨標準比例）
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
    for t, sx, sy in ((0.0, 0.9, 0.86), (0.30, 1.0, 0.95), (0.65, 0.65, 0.62)):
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
        c = c * (np.array([0.46, 0.44, 0.50]) * (1 - k) + k)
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
    return mix(w, {'neck': 1.0}, 0.55 * smoothstep(1.455, 1.525, z))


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


# ============================================================ S_Body：中性立領武道短衣 + 暗紅腰帶
body = Build('S_Body')
FRONT, BACK = (0, 1, 0), (0, -1, 0)
N_T = 22
TORSO = [
    (0.955, 0.145, 0.101, 0.108), (1.020, 0.144, 0.101, 0.106), (1.070, 0.142, 0.101, 0.104),
    (1.125, 0.146, 0.106, 0.105), (1.185, 0.158, 0.115, 0.109), (1.250, 0.171, 0.125, 0.114),
    (1.310, 0.183, 0.130, 0.120), (1.360, 0.186, 0.125, 0.121), (1.400, 0.184, 0.113, 0.118),
    (1.430, 0.173, 0.097, 0.110), (1.458, 0.138, 0.080, 0.094), (1.482, 0.086, 0.068, 0.080),
    (1.514, 0.069, 0.063, 0.071), (1.518, 0.060, 0.055, 0.063), (1.480, 0.055, 0.049, 0.055),
]
TV, TF = tri_sym(*loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.3, 0, yb) for z, hw, yf, yb in TORSO]))
body.add((TV, TF), lambda i, c: COAT_D if i // (N_T * 2) >= 12 else COAT, w_torso, ao=0.65)
TT = bvh_of((TV, TF))
# 前襟暗紅線飾
body.add(ribbon(TT, [(0.042, 0, 1.510), (0.022, 0, 1.430), (-0.012, 0, 1.330), (-0.046, 0, 1.180), (-0.062, 0, 1.070)], FRONT, 0.016, 0.004, 0.028), TRIM, w_torso, fix=False, ao=0.45)
body.add(ribbon(TT, [(-0.042, 0, 1.510), (-0.022, 0, 1.430), (0.002, 0, 1.350)], FRONT, 0.013, 0.0035, 0.028), COAT_D, w_torso, fix=False, ao=0.5)
body.add(ribbon(TT, [(0, 0, 1.510), (0, 0, 1.380), (0, 0, 1.240), (0, 0, 1.080)], BACK, 0.006, 0.0022, 0.028), TRIM_D, w_torso, fix=False, ao=0.5)

# 腰帶
SASH = [(1.036, 0.140, 0.100, 0.106), (1.040, 0.156, 0.115, 0.120), (1.072, 0.157, 0.116, 0.120),
        (1.106, 0.155, 0.114, 0.118), (1.110, 0.140, 0.100, 0.103)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 22, 2.2, 0, yb) for z, hw, yf, yb in SASH], False, False),
         lambda i, c: TRIM if i // 22 == 1 else COAT_D, w_torso, ao=0.55)

# 背後俐落短腰帶結（掛在 belt 骨頭）
KN = np.array([0.0, 0.120, 1.074])
body.add(loft([sring(KN + (dx, 0, 0), (0, 1, 0), (0, 0, 1), ry, rz, 8, 2.2)
               for dx, ry, rz in ((-0.026, 0.012, 0.018), (0.0, 0.022, 0.024), (0.026, 0.012, 0.018))]), COAT_D, 'hips', ao=0.45)
for sg in (1, -1):
    pts = [KN + (sg * 0.010, 0.008, -0.006), KN + (sg * 0.028, 0.022, -0.045), KN + (sg * 0.046, 0.030, -0.105)]
    body.add(tube(pts, (0.011, 0.016, 0.014), 5, up=(0, 1, 0), flat=0.35), TRIM_D,
             lambda P: {'hips': 1 - smoothstep(0.0, 0.05, KN[2] - 0.01 - P[:, 2]), 'belt': smoothstep(0.0, 0.05, KN[2] - 0.01 - P[:, 2])})

# 下襬
N_K = 22
KZ_ = [0.855, 0.91, 0.97, 1.03, 1.08]
K_HW, K_YF, K_YB = [0.190, 0.184, 0.175, 0.158, 0.140], [0.152, 0.146, 0.138, 0.122, 0.104], [0.160, 0.154, 0.145, 0.128, 0.108]


def skirt_pt(a, u, g=0.0):
    z = lerp(1.075, 0.865 - 0.015 * math.cos(a), u)
    f = [np.interp(z, KZ_, k) + g for k in (K_HW, K_YF, K_YB)]
    c, s = math.cos(a), math.sin(a)
    p = 2 / 2.2
    return np.array([np.sign(c) * abs(c) ** p * f[0], -np.sign(s) * abs(s) ** p * (f[1] if s > 0 else f[2]), z])


kr = [(0, 0), (0.34, 0), (0.68, 0), (0.95, 0), (1.0, 0.0005), (1.0, -0.006), (0.55, -0.007)]
body.add(loft([np.array([skirt_pt(2 * math.pi * j / N_K, u, g) for j in range(N_K)]) for u, g in kr], False, False),
         lambda i, c: COAT if i // N_K < 3 else (TRIM if i // N_K == 3 else COAT_D), w_skirt, ao=0.65)

# 脖子與骨盆（加高脖子銜接後腦避免側視縫隙）
NECK = [(1.445, 0.017, 0.056), (1.485, 0.012, 0.052), (1.535, 0.006, 0.052), (1.588, 0.004, 0.054)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.02, 12, 2.1) for z, y, r in NECK]), SKIN, w_neck, ao=0.75)
PELV = [(1.00, 0.138, 0.094, 0.102), (0.950, 0.152, 0.098, 0.110), (0.900, 0.154, 0.096, 0.112),
        (0.855, 0.130, 0.088, 0.104), (0.820, 0.080, 0.066, 0.082), (0.802, 0.036, 0.042, 0.050)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 14, 2.4, 0, yb) for z, hw, yf, yb in PELV]), PANTS, w_pelvis, ao=0.35)

# 長褲與戰靴
N_L = 12
LEG = [(0.975, 0.068, 0.084), (0.920, 0.082, 0.096), (0.840, 0.088, 0.098), (0.720, 0.082, 0.090),
       (0.580, 0.072, 0.078), (0.508, 0.066, 0.072), (0.410, 0.064, 0.070), (0.310, 0.058, 0.064),
       (0.240, 0.049, 0.054), (0.170, 0.044, 0.049), (0.110, 0.042, 0.047)]


def leg_c(z):
    return np.array([np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[0], KNEE[0], HIP[0]]),
                     np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[1], KNEE[1], HIP[1]]), z])


body.add(tri_sym(*loft([sring(leg_c(z), (1, 0, 0), (0, -1, 0), rx, ry, N_L, 2.15) for z, rx, ry in LEG])),
         lambda i, c: BOOT if c[2] < 0.25 else PANTS, w_leg, mirror=True, ao=0.55)

ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())


def foot(P):
    return np.asarray(P) @ ZS.T + (ANK[0], ANK[1], 0)


SHOE_S = [(0.082, 0.020, 0.028, 0.074), (0.068, 0.032, 0.022, 0.096), (0.040, 0.036, 0.020, 0.100),
          (0.002, 0.037, 0.020, 0.098), (-0.028, 0.038, 0.019, 0.088), (-0.058, 0.040, 0.017, 0.075),
          (-0.090, 0.043, 0.016, 0.062), (-0.126, 0.042, 0.016, 0.053), (-0.158, 0.036, 0.016, 0.046),
          (-0.183, 0.026, 0.018, 0.040), (-0.197, 0.013, 0.022, 0.033)]
SHOE_S = [(y * 1.09, hw * 1.06, z0, z1 * 1.02) for y, hw, z0, z1 in SHOE_S]


def shoe():
    rs = []
    for y, hw, z0, z1 in SHOE_S:
        r = sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, 10, 2.35)
        r[:, 0] *= 1 - 0.24 * np.clip((r[:, 2] - 0.042) / 0.055, 0, 1)
        rs.append(r)
    V, F = loft(rs)
    return foot(V), F


def sole():
    rs = []
    for z, g in ((0.0, 0.0005), (0.011, 0.0035), (0.023, 0.0028)):
        side = [(hw + g, y) for y, hw, *_ in SHOE_S]
        pts = [(0, 0.0935 + g)] + side + [(0, -0.219 - g)] + [(-x, y) for x, y in side[::-1]]
        rs.append([(x, y, z + (0.008 * (1 - smoothstep(-0.20, -0.12, y)) if z < 0.01 else 0.0056 * (1 - smoothstep(-0.20, -0.12, y)))) for x, y in pts])
    V, F = loft(rs)
    return foot(V), F


body.add(shoe(), lambda i, c: BOOT_L if c[2] > 0.046 else BOOT, 'foot_L', mirror=True, ao=0.45)
body.add(sole(), COAT_D, 'foot_L', mirror=True, ao=0.45)

# ============================================================ S_Arms：中性短袖/護腕 + 裸手
arms_b, mark_b = Build('S_Arms'), Build('S_Mark')


def arm_ring(s, r, n=12, flat=1.0, p=2.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n, p)


SLV = [(-0.060, 0.018), (-0.042, 0.034), (-0.014, 0.047), (0.028, 0.055), (0.090, 0.058),
       (0.180, 0.057), (0.260, 0.054), (0.315, 0.055), (0.335, 0.057), (0.340, 0.048), (0.300, 0.043)]
arms_b.add(tri_sym(*loft([arm_ring(s, r, 12) for s, r in SLV])),
           lambda i, c: TRIM if i // 24 in (7, 8) else COAT, w_arm, mirror=True, ao=0.6)
ARM = [(0.295, 0.044), (0.355, 0.043), (0.415, 0.039), (0.475, 0.034), (0.520, 0.031), (0.548, 0.029)]
arms_b.add(loft([arm_ring(s, r, 12, 1.0 if s < 0.45 else 1.06) for s, r in ARM]), SKIN, w_arm, mirror=True, ao=0.65)
# 中性護腕環
for s0, rad in ((0.460, 0.0375), (0.495, 0.0345)):
    arms_b.add(loft([arm_ring(s0 + d, rad, 12, 1.06) for d in (-0.008, 0.008)]), WRAP, w_arm, mirror=True, ao=0.5)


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
    s = np.cross(d, AN)
    s /= np.linalg.norm(s)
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

# S_Mark：領域／勝利時發亮的暗紅手腕環與手背紋
for s0, rad in ((0.460, 0.0405), (0.495, 0.0375)):
    mark_b.add(loft([arm_ring(s0 + d, rad, 12, 1.06) for d in (-0.0022, 0.0022)], False, False), MARK, w_arm, mirror=True)
HP = [hand_pt(0.052 + a, b, -0.019) for a, b in ((0.013, 0), (0, 0.013), (-0.013, 0), (0, -0.013))]
for i in range(4):
    mark_b.add(tube([HP[i], HP[(i + 1) % 4]], 0.0014, 4, up=tuple(AN)), MARK, 'hand_L', mirror=True)

# ============================================================ S_Head：中性俐落短髮與五官
head = Build('S_Head')
CHIN = 1.492
H_SC = np.array([0.965, 0.970, 0.96])


def head_xf(V):
    V = np.array(V, float)
    V[..., 2] = np.where(V[..., 2] < 1.60, 1.60 - (1.60 - V[..., 2]) * 0.95, V[..., 2])
    return (V - (0, 0, CHIN)) * H_SC + (0, 0, 1.524)


head.xf = head_xf
N_H = 24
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
head.add((HV, HF), SKIN, 'head', ao=0.75)
FT = bvh_of((HV, HF))

nz = np.array([
    (0, -0.099, 1.648), (0, -0.111, 1.622), (0, -0.1295, 1.594), (0, -0.121, 1.586), (0, -0.100, 1.583),
    (0.0062, -0.098, 1.638), (0.0100, -0.100, 1.616), (0.0110, -0.116, 1.592), (0.0150, -0.100, 1.590),
    (-0.0062, -0.098, 1.638), (-0.0100, -0.100, 1.616), (-0.0110, -0.116, 1.592), (-0.0150, -0.100, 1.590),
])
nf = [(0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 7), (3, 4, 8, 7), (6, 7, 8)]
nf += [tuple({5: 9, 6: 10, 7: 11, 8: 12}.get(i, i) for i in f)[::-1] for f in nf]
nf = face_to(nz, nf, (0, -1, 0))[1]
head.add((nz, nf), SKIN, 'head', fix=False, ao=0.35)


def fdecal(pts, off, col, mirror=False):
    head.add(decal(FT, pts, [tuple(range(len(pts)))], FRONT, off, 0.02, 0.02), col, 'head', mirror=mirror, fix=False, ao=0.25)


def circ(cx, cz, rx, rz, n, top=9.0):
    return [(cx + rx * math.cos(a), cz + min(top, rz * math.sin(a))) for a in np.linspace(0, 2 * math.pi, n + 1)[:-1]]


EX, EZ = 0.0385, 1.6365
fdecal([(EX + x, EZ + z) for x, z in ((-0.0165, -0.0030), (-0.010, 0.0034), (0.002, 0.0052), (0.012, 0.0046),
                                       (0.0185, 0.0020), (0.011, -0.0042), (-0.002, -0.0054), (-0.012, -0.0048))],
       0.0010, (242, 240, 236), mirror=True)
fdecal(circ(EX + 0.0005, EZ, 0.0062, 0.0064, 10, 0.0052), 0.0016, (168, 32, 44), mirror=True)
fdecal(circ(EX + 0.0005, EZ, 0.0024, 0.0026, 8), 0.0022, (20, 14, 16), mirror=True)
head.add(ribbon(FT, [(EX - 0.0185, 0, EZ - 0.0030), (EX - 0.009, 0, EZ + 0.0042), (EX + 0.003, 0, EZ + 0.0058), (EX + 0.020, 0, EZ + 0.0024)],
                FRONT, lambda t: 0.0022 + 0.0018 * math.sin(math.pi * t), 0.0026, 0.018, False), HAIR_D, 'head', mirror=True, fix=False, ao=0.2)
head.add(ribbon(FT, [(EX - 0.0175, 0, 1.659), (EX - 0.002, 0, 1.663), (EX + 0.012, 0, 1.662), (EX + 0.026, 0, 1.656)],
                FRONT, lambda t: 0.0070 - 0.0035 * t ** 2, 0.0022, 0.012, False), HAIR_D, 'head', mirror=True, fix=False, ao=0.2)
head.add(ribbon(FT, [(-0.022, 0, 1.550), (-0.008, 0, 1.547), (0.008, 0, 1.547), (0.024, 0, 1.552)],
                FRONT, 0.0019, 0.0022, 0.012, False), (138, 86, 80), 'head', fix=False, ao=0.3)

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

# 俐落深色短髮
N_R = 28
HL = np.array([(0, 1.682), (24, 1.680), (42, 1.670), (58, 1.652), (72, 1.628), (88, 1.638), (108, 1.636), (132, 1.584), (156, 1.554), (180, 1.546)])
HAIR_P = np.array([(1.540, 0.072, 0.100, 0.078), (1.580, 0.086, 0.104, 0.100), (1.620, 0.094, 0.107, 0.114),
                   (1.665, 0.097, 0.110, 0.119), (1.702, 0.094, 0.112, 0.116), (1.730, 0.080, 0.098, 0.102),
                   (1.750, 0.056, 0.070, 0.074)])


def hair_pt(z, a, grow=0.0):
    hw, yf, yb = [np.interp(z, HAIR_P[:, 0], HAIR_P[:, k]) + grow for k in (1, 2, 3)]
    c, s = math.sin(a), math.cos(a)
    p = 2.4
    return np.array([np.sign(c) * abs(c) ** (2 / p) * hw, -(abs(s) ** (2 / p)) * yf if s > 0 else abs(s) ** (2 / p) * yb, z])


cols_a = [2 * math.pi * j / N_R for j in range(N_R)]
adeg = lambda a: abs((math.degrees(a) + 180) % 360 - 180)
hl = [np.interp(adeg(a), HL[:, 0], HL[:, 1]) for a in cols_a]
rows_h, vc_h = [], []
for u in (-1, 0, 0.4, 1.0):
    rows_h.append(np.array([hair_pt(lerp(hl[j], 1.712, max(0, u)), a, -0.011 if u < 0 else 0.0) for j, a in enumerate(cols_a)]))
    vc_h += [np.array(HAIR_D) * (1 - 0.35 * max(0, u)) + np.array(HAIR_L) * (0.35 * max(0, u))] * N_R
for z, k in ((1.732, 0.45), (1.752, 0.55)):
    rows_h.append(np.array([hair_pt(z, a) for a in cols_a]))
    vc_h += [np.array(HAIR_D) * (1 - k) + np.array(HAIR_L) * k] * N_R
HRV, HRF = loft(rows_h, False, False)
ti = len(HRV)
HRV = np.concatenate([HRV, [(0.0, 0.0, 1.758)]])
vc_h.append(HAIR_L)
b0 = (len(rows_h) - 1) * N_R
HRF += [(b0 + j, b0 + (j + 1) % N_R, ti) for j in range(N_R)]
head.add((HRV, HRF), None, 'head', vcol=vc_h, ao=0.55)
CAP_TREE = BVHTree.FromPolygons([Vector(v) for v in np.concatenate([HV, HRV])],
                                [tuple(f) for f in HF] + [tuple(i + len(HV) for i in f) for f in HRF])
for deg, z, d, ln, rx, ry in [
    (0, 1.698, (0.04, 0.28, 0.96), 0.095, 0.040, 0.028),
    (18, 1.695, (0.24, 0.28, 0.93), 0.092, 0.038, 0.027),
    (-18, 1.695, (-0.24, 0.28, 0.93), 0.092, 0.038, 0.027),
    (42, 1.688, (0.48, 0.30, 0.82), 0.088, 0.036, 0.026),
    (-42, 1.688, (-0.48, 0.30, 0.82), 0.088, 0.036, 0.026),
    (68, 1.684, (0.64, 0.34, 0.68), 0.082, 0.034, 0.024),
    (-68, 1.684, (-0.64, 0.34, 0.68), 0.082, 0.034, 0.024),
    (102, 1.692, (0.52, 0.56, 0.64), 0.084, 0.036, 0.025),
    (-102, 1.692, (-0.52, 0.56, 0.64), 0.084, 0.036, 0.025),
    (138, 1.698, (0.30, 0.64, 0.70), 0.086, 0.038, 0.026),
    (-138, 1.698, (-0.30, 0.64, 0.70), 0.086, 0.038, 0.026),
    (180, 1.704, (0.0, 0.62, 0.78), 0.092, 0.042, 0.028),
    (0, 1.732, (0.0, 0.34, 0.94), 0.088, 0.044, 0.030),
    (180, 1.732, (0.0, 0.50, 0.86), 0.088, 0.044, 0.030),
]:
    a = math.radians(deg)
    o = np.array([math.sin(a), -math.cos(a), 0.0])
    h = CAP_TREE.ray_cast(Vector(o * 0.35 + (0, 0, z)), Vector(-o))[0]
    if h is None:
        h = Vector((0.0, 0.0, z))
    V, F, tv = spike(np.array(h) - o * 0.018, d, ln, rx, ry, (0, 0.014, 0), 5)
    head.add((V, F), None, 'head', vcol=[np.array(HAIR_D) * (1 - t * 0.65) + np.array(HAIR_L) * (t * 0.65) for t in tv], ao=0.5)

# ------------------------------------------------------------ 建立物件與 AO
mat = rk.material('SlashMat', rough=0.70, vcol=True)
mat_mark = rk.material('SlashMark', rough=0.35, vcol=True, emission=(1.0, 0.14, 0.24, 1.0))
OBS = {}
for b, ang in ((body, 42), (head, 44), (arms_b, 50), (mark_b, 60)):
    OBS[b.name] = b.finish(mat_mark if b is mark_b else mat, ang)

golden = np.pi * (3 - np.sqrt(5))
kk = np.arange(18)
rr = np.sqrt((kk + 0.5) / 18)
HEMI = np.stack([rr * np.cos(kk * golden), rr * np.sin(kk * golden), np.sqrt(1 - rr ** 2)], 1)


def bake_ao(builds, dist, low=0.2):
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
        ao = np.clip(ao * 1.18, low, 1) ** 1.10
        ao *= 0.84 + 0.16 * smoothstep(0.0, 1.1, co[:, 2])
        b.paint(o, ao)


bake_ao([body, head, arms_b], 0.13, 0.22)
mark_b.paint(OBS['S_Mark'], np.ones(len(OBS['S_Mark'].data.vertices)))
MESH = [OBS[n] for n in ('S_Body', 'S_Head', 'S_Arms', 'S_Mark')]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, 'TOTAL', sum(TRIS.values()))

# ============================================================ 骨架（40 根骨頭標準階層，名稱完全一致）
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

# 手指姿勢
FG_RELAX = (18, 26, 26, 32, 12, 8, 14, 22, 28, 0, 0)
FG_OPEN = (2, 8, 6, 10, -8, -12, 6, 1, 8, 6, 0)
FG_BLADE = (0, 4, 4, 8, 10, 12, 8, 0, 4, -2, 0)          # 揮斬併指如刀
FG_FIST = (78, 96, 82, 98, 52, 30, 40, 80, 97, 0, 0)
FG_SHRINE = (22, 26, 36, 44, 6, -8, 6, 2, 4, -2, 0)     # 伏魔御廚子：中指豎直相抵、食指輕彎貼合

# 招牌抱胸姿勢（胸前交叉，傲慢俯視）
CROSS_R = (V3(0.095, -0.215, 1.245), V3(0.88, 0.28, -0.10), V3(0.0, 0.95, 0.28), V3(-0.90, -0.18, -0.65), FG_RELAX)
CROSS_L = (V3(-0.088, -0.192, 1.202), V3(-0.88, 0.28, 0.08), V3(0.0, 0.95, -0.28), V3(0.90, -0.18, -0.65), FG_RELAX)
SIDE_L = (V3(0.268, -0.048, 0.905), V3(0.02, -0.26, -0.96), V3(-1, 0.10, 0), V3(0.5, 1, 0), FG_RELAX)
HIP_L = (V3(0.205, -0.075, 1.075), V3(-0.35, -0.78, -0.52), V3(-0.88, 0.45, -0.10), V3(0.95, 0.55, -0.2), FG_FIST)

# 伏魔御廚子合十結印
SIGN_C = V3(0, -0.295, 1.315)
SIGN_R = (V3(-0.028, -0.292, 1.298), V3(0.14, -0.12, 0.98), V3(0.98, 0.08, -0.14), V3(-0.85, -0.1, -0.6), FG_SHRINE)
SIGN_L = (V3(0.028, -0.292, 1.298), V3(-0.14, -0.12, 0.98), V3(-0.98, 0.08, -0.14), V3(0.85, -0.1, -0.6), FG_SHRINE)

# 竈・開 拉弓蓄力與放箭（左臂前伸持弓，右手後拉弓弦）
BOW_L = (V3(0.080, -0.545, 1.390), V3(-0.08, -0.98, 0.12), V3(-0.98, 0.08, -0.10), V3(0.85, 0.0, -0.55), FG_FIST)
BOW_R_DRAW = (V3(-0.175, -0.165, 1.405), V3(0.16, -0.96, 0.18), V3(0.96, 0.16, -0.14), V3(-0.65, 0.85, 0.25), FG_OPEN)
BOW_R_REL = (V3(-0.270, -0.020, 1.385), V3(-0.35, -0.82, 0.45), V3(0.85, -0.35, 0.35), V3(-0.55, 0.90, 0.35), FG_OPEN)

# 揮斬目標（右手為主）
SL_R_WIND = (V3(-0.285, -0.110, 1.545), V3(-0.35, -0.45, 0.82), V3(0.82, -0.52, -0.18), V3(-0.65, 0.65, -0.45), FG_BLADE)
SL_R_END = (V3(0.245, -0.425, 1.185), V3(0.75, -0.55, -0.35), V3(0.32, 0.22, 0.92), V3(-0.5, -0.4, -0.8), FG_BLADE)
SL_L_WIND = (V3(0.285, -0.110, 1.545), V3(0.35, -0.45, 0.82), V3(-0.82, -0.52, -0.18), V3(0.65, 0.65, -0.45), FG_BLADE)
SL_L_END = (V3(-0.245, -0.425, 1.185), V3(-0.75, -0.55, -0.35), V3(-0.32, 0.22, 0.92), V3(0.5, -0.4, -0.8), FG_BLADE)
CL_X_UP_R = (V3(-0.185, -0.325, 1.480), V3(0.45, -0.78, 0.42), V3(0.82, 0.35, -0.45), V3(-0.8, 0.2, -0.5), FG_BLADE)
CL_X_OUT_R = (V3(-0.350, -0.440, 1.180), V3(-0.65, -0.68, -0.34), V3(-0.45, 0.15, 0.88), V3(-0.85, 0.2, -0.6), FG_BLADE)


def mir(t):
    m = lambda v: V3(-v.x, v.y, v.z)
    return tuple(m(v) if isinstance(v, Vector) else v for v in t)


def put(p, sd, tgt, bone='chest'):
    D = p.D(bone) if bone else Matrix.Identity(4)
    r = D.to_3x3()
    arm(p, sd, D @ tgt[0], r @ tgt[1], r @ tgt[2], r @ tgt[3])
    fingers(p, sd, tgt[4])


blend = lambda a, b, k: tuple(lerp_t(x, y, k) if isinstance(x, tuple) else x.lerp(y, k) for x, y in zip(a, b))
shift = lambda a, dx=0, dy=0, dz=0: (a[0] + V3(dx, dy, dz),) + a[1:]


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


# ============================================================ 第三人稱動畫（12 個）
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
    """三連高速交叉斬擊（右斬 -> 左斬 -> X 字重斬）"""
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
    """0-0.42 雙手合十結印；0.42-1.85 威壓結印；1.85-2.22 拉弓蓄力；2.22-2.60 射出火焰箭"""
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


# ============================================================ 第一人稱動畫（7 個）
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
    cam_o, extra = rk.studio(bg=(0.60, 0.62, 0.68), res=(420, 640))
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
        v = lambda y: dict(yaw=y, pitch=2, dist=9, target=(0, 0, 0.92), ortho=1.98)
        sheet([(None, 0, v(0))] + [('idle', 0, v(y)) for y in (0, 40, 90, 180)], 'views', 5)
    if 'face' in sets:
        res(420, 420)
        sheet([
            (None, 0, dict(yaw=0, pitch=0, dist=3, target=(0, 0, 1.64), ortho=0.42)),
            (None, 0, dict(yaw=90, pitch=2, dist=3, target=(0, 0, 1.64), ortho=0.42)),
            ('shrine', 20, dict(yaw=0, pitch=4, dist=3, target=(0, -0.15, 1.32), ortho=0.62), ALL + ['S_Mark']),
            ('shrine', 64, dict(yaw=-38, pitch=4, dist=3, target=(0, -0.15, 1.34), ortho=0.95), ALL + ['S_Mark']),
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
