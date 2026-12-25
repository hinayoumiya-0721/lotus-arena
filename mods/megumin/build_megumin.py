"""惠惠 (Megumin) Mod 模型（對應基礎角色 arcane_mage）：Low-Poly 分件放樣 + 解析式權重 -> 骨架 -> 動畫 -> GLB
嚴格使用 41 根骨頭標準階層（MageRig），與 mods/megumin/build_megumin.py 完全相容。
用法:
  blender -b -P blender/arcane_mage.py -- export                   建模、烘動畫、輸出 assets/arcane_mage.glb
  blender -b -P blender/arcane_mage.py -- preview <目錄> [集合]     只算預覽圖（views face fp collapse check）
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

OUT = os.path.join(HERE, 'megumin_mod.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 惠惠 (Megumin) 配色（依三視圖設定，sRGB 0-255）
SKIN = (248, 214, 192)
SKIN_D = (220, 178, 152)
HAIR_D = (74, 44, 34)
HAIR_L = (110, 68, 52)
EYE_COL = (222, 34, 48)
PATCH = (24, 22, 26)
HAT = (186, 44, 44)
HAT_IN = (90, 24, 42)
GOLD = (226, 172, 58)
TASSEL = (242, 204, 74)
CAPE = (54, 40, 38)
CAPE_IN = (86, 52, 88)
DRESS = (188, 42, 42)
DRESS_D = (128, 26, 30)
BELT = (206, 162, 86)
GLOVE = (28, 26, 30)
SOCK_R = (42, 40, 46)
BAND_L = (232, 226, 216)
BOOT = (124, 74, 44)
BOOT_CUFF = (182, 124, 76)
SOLE = (56, 34, 22)
STAFF_WOOD = (104, 64, 42)
STAFF_WRAP = (222, 214, 202)
ORB_COL = (255, 58, 48)
ORB_EMIT = (1.0, 0.22, 0.14, 1.0)
LACE = (222, 172, 68)
CHOKER = (28, 24, 28)
ASYM_LEGS = True
CHEVRON_BAND = True
HAIR_T = (142, 88, 62)                                                     # 髮尾
IRIS = ((112, 12, 26), (222, 34, 48), (255, 116, 92), (255, 206, 176), (58, 6, 14))   # 虹膜：外圈、主色、下緣亮、最亮、瞳孔
LINE = (54, 28, 30)

# ------------------------------------------------------------ 嬌小少女關節位置（左側，公尺 — 41 骨標準階層）
ARM_A = math.radians(44)
AD = np.array([math.sin(ARM_A), 0.0, -math.cos(ARM_A)])
AN = np.array([-math.cos(ARM_A), 0.0, -math.sin(ARM_A)])
AT = np.array([0.0, -1.0, 0.0])
S = np.array([0.146, 0.010, 1.240])
L1, L2 = 0.242, 0.222
E = S + AD * L1
W = E + AD * L2
HIP = np.array([0.078, 0.008, 0.790])
KNEE = np.array([0.090, -0.004, 0.435])
ANK = np.array([0.098, 0.018, 0.086])
SPLAY = math.radians(7)
EYE = Vector((0, -0.106, 1.415))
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
    for t, sx, sy in ((0.0, 0.9, 0.85), (0.38, 1.0, 0.92), (0.72, 0.56, 0.52)):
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
        c = c * (np.array([0.48, 0.44, 0.50]) * (1 - k) + k)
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
    a = smoothstep(0.85, 0.96, z)
    b = smoothstep(0.99, 1.13, z)
    w = {'hips': 1 - a, 'spine': a * (1 - b), 'chest': a * b}
    cl = 0.65 * smoothstep(0.065, 0.145, np.abs(x)) * smoothstep(1.12, 1.25, z)
    for sd, m in (('_L', x > 0), ('_R', x <= 0)):
        w = mix(w, {'clavicle' + sd: 1.0}, cl * m)
    return mix(w, {'neck': 1.0}, 0.55 * smoothstep(1.26, 1.32, z))


def w_skirt(V):
    x, y, z = V.T
    k = smoothstep(0.0, 0.22, 0.87 - z)
    lr = smoothstep(-0.04, 0.04, x)
    return mix({'hips': np.ones(len(V))}, {'thigh_L': lr, 'thigh_R': 1 - lr}, 0.90 * k)


def w_cape(V):
    z = V[:, 2]
    c = 1 - smoothstep(1.06, 1.22, z)
    b = smoothstep(0.56, 1.06, 1.06 - z + 0.0)
    b = 1 - smoothstep(0.58, 1.02, z)
    return {'chest': 1 - b, 'spine': b * 0.45, 'belt': b * 0.55}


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
    t = 1 - smoothstep(0.75, 0.84, z)
    k = 1 - smoothstep(0.38, 0.49, z)
    f = 1 - smoothstep(0.075, 0.125, z)
    return {'hips': 1 - t, 'thigh_L': t * (1 - k), 'shin_L': t * k * (1 - f), 'foot_L': t * k * f}


def w_pelvis(V):
    x, z = V[:, 0], V[:, 2]
    k = 0.6 * (1 - smoothstep(0.68, 0.80, z)) * smoothstep(0.0, 0.08, np.abs(x))
    return {'hips': 1 - k, 'thigh_L': k * (x > 0), 'thigh_R': k * (x <= 0)}


def w_neck(V):
    z = V[:, 2]
    a = smoothstep(1.24, 1.28, z)
    b = smoothstep(1.32, 1.37, z)
    return {'chest': 1 - a, 'neck': a * (1 - b), 'head': a * b}


# ============================================================ A_Body：法師長袍短裙 + 短披風 + 不對稱腿襪/繃帶 + 長靴
body = Build('A_Body')
FRONT, BACK = (0, 1, 0), (0, -1, 0)

# 脖子與項圈
NECK = [(1.255, 0.012, 0.045), (1.290, 0.008, 0.041), (1.335, 0.003, 0.041), (1.375, 0.002, 0.043)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.02, 16, 2.0) for z, y, r in NECK]), SKIN, w_neck, ao=0.75)
body.add(loft([sring((0, 0.006, z), (1, 0, 0), (0, -1, 0), r, r, 18, 2.0) for z, r in ((1.300, 0.046), (1.318, 0.046))]), CHOKER, 'neck', ao=0.4)
body.add(sphere((0, -0.041, 1.308), 0.006, 6, 4), GOLD, 'neck', ao=0.2)

# 上身法師連身衣
N_T = 30
TORSO = [
    (0.840, 0.118, 0.088, 0.094), (0.895, 0.110, 0.082, 0.088), (0.955, 0.106, 0.080, 0.086),
    (1.020, 0.114, 0.088, 0.090), (1.095, 0.124, 0.096, 0.094), (1.165, 0.132, 0.096, 0.096),
    (1.225, 0.138, 0.088, 0.094), (1.260, 0.120, 0.072, 0.082), (1.280, 0.074, 0.056, 0.066),
]
TV, TF = loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.2, 0, yb) for z, hw, yf, yb in TORSO])
body.add((TV, TF), DRESS, w_torso, ao=0.65)
TT = bvh_of((TV, TF))

# 胸前交叉綁帶
for z0, z1 in ((1.145, 1.185), (1.185, 1.225), (1.225, 1.258)):
    body.add(ribbon(TT, [(-0.022, 0, z0), (0.022, 0, z1)], FRONT, 0.006, 0.004, 0.015), CHOKER, w_torso, fix=False, ao=0.25)
    body.add(ribbon(TT, [(0.022, 0, z0), (-0.022, 0, z1)], FRONT, 0.006, 0.004, 0.015), CHOKER, w_torso, fix=False, ao=0.25)
for z0 in (1.145, 1.185, 1.225, 1.255):
    body.add(ribbon(TT, [(-0.026, 0, z0), (0.026, 0, z0)], FRONT, 0.005, 0.003, 0.015), LACE, w_torso, fix=False, ao=0.25)

# 短裙：百褶，下擺一圈鋸齒金邊
N_K = 48
KZ = [(0.875, 0.118, 0.088, 0.094), (0.815, 0.138, 0.106, 0.112), (0.735, 0.162, 0.128, 0.134), (0.664, 0.182, 0.146, 0.152),
      (0.634, 0.190, 0.153, 0.159), (0.618, 0.194, 0.156, 0.162), (0.612, 0.186, 0.148, 0.154)]
SAW = np.array([0.0, 0.9, 1.0, 0.25] * (N_K // 4))


def skirt_color(i, c):
    row, j = i // N_K, i % N_K
    if row in (3, 4):
        return GOLD if row == 4 else DRESS
    if row >= 5:
        return DRESS_D
    return tuple(np.array(DRESS) * (1.0, 1.08, 0.94, 0.78)[j % 4])


kr = []
for k, (z, hw, yf, yb) in enumerate(KZ):
    r = sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_K, 2.2, 0, yb)
    t = min(1.0, (0.875 - z) / 0.20)
    r[:, :2] *= (1 + 0.075 * (SAW - 0.5) * t)[:, None]
    if k == 4:
        r[:, 2] += np.tile([0.014, 0.0, -0.008, 0.0], N_K // 4)              # 鋸齒交界
    kr.append(r)
body.add(loft(kr, False, True), skirt_color, w_skirt, ao=0.62)

# 傾斜金色腰帶 + 方形扣環
BELT_R = [(0.898, 0.126, 0.096, 0.102, 0.0), (0.898, 0.136, 0.104, 0.110, 0.0), (0.946, 0.128, 0.098, 0.104, 0.0), (0.946, 0.118, 0.090, 0.096, 0.0)]
belt_rings = []
for z, hw, yf, yb, _ in BELT_R:
    r = sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 32, 2.2, 0, yb)
    r[:, 2] += r[:, 0] * 0.22 - 0.015
    belt_rings.append(r)
body.add(loft(belt_rings, False, False), BELT, w_torso, ao=0.45)
body.add(box_vf((-0.024, -0.106, 0.905), 0.044, 0.018, 0.050, R(y=-12, z=-10).to_3x3()), GOLD, 'spine', ao=0.3)
body.add(box_vf((-0.024, -0.112, 0.905), 0.024, 0.010, 0.030, R(y=-12, z=-10).to_3x3()), CHOKER, 'spine', ao=0.3)

# 短披風（前開襟：跳過 -55°..+55° 正面露出紅黑洋裝與金腰帶，背面長至膝後、細金邊與紫色內襯）
CAPE_PTS = [
    (1.275, 0.142, 0.105, 0.115),
    (1.225, 0.172, 0.125, 0.138),
    (1.135, 0.195, 0.145, 0.165),
    (0.990, 0.222, 0.160, 0.195),
    (0.900, 0.239, 0.168, 0.211),
    (0.810, 0.254, 0.175, 0.225),
    (0.720, 0.267, 0.181, 0.234),
    (0.634, 0.279, 0.186, 0.243),
    (0.612, 0.282, 0.188, 0.246),
]
# 角度從 +56°（前左）繞經 +180°（背面）到 +304°（前右），正面敞開露出洋裝與金腰帶
angs = np.radians(np.concatenate([[56, 59.5], np.linspace(66, 294, 39), [300.5, 304]]))
N_C = len(angs)
outer, inner = [], []
for z, hw, yf, yb in CAPE_PTS:
    ro, ri = [], []
    for a in angs:
        sa, ca = math.sin(a), math.cos(a)
        back_k = max(0.0, -ca)
        drop = 0.0 if z > 1.0 else (1.0 - z) * 0.22 * (1 - 0.65 * back_k)
        fold = 1 + (0.050 * math.sin(a * 11 + 0.6) + 0.022 * math.sin(a * 17)) * smoothstep(1.20, 0.75, z) if z < 1.20 else 1.0      # 垂墜的褶
        x = sa * hw * fold
        y = -ca * (yf if ca > 0 else yb) * fold
        ro.append((x, y, z - drop * 0.18))
        ri.append((x * 0.94, y * 0.92 + (0.008 if ca > 0 else -0.008), z - drop * 0.18 + 0.003))
    outer.append(ro)
    inner.append(ri)


def cape_shell(outer_r, inner_r):
    V = np.array([q for r in outer_r for q in r] + [q for r in inner_r for q in r], float)
    n_o = len(outer_r) * N_C
    F, fc = [], []
    for i in range(len(outer_r) - 1):
        for j in range(N_C - 1):
            a = i * N_C + j
            b = a + 1
            c = a + N_C + 1
            d = a + N_C
            F.append((a, b, c, d))
            edge = (i == len(outer_r) - 2 or j == 0 or j == N_C - 2)
            fc.append(GOLD if edge else CAPE)
            ai, bi, ci, di = n_o + a, n_o + b, n_o + c, n_o + d
            F.append((ai, di, ci, bi))
            fc.append(GOLD if edge else CAPE_IN)
    # 封邊
    for j in range(N_C - 1):
        a = (len(outer_r) - 1) * N_C + j
        F.append((a, a + 1, n_o + a + 1, n_o + a))
        fc.append(GOLD)
    for i in range(len(outer_r) - 1):
        for j in (0, N_C - 1):
            a = i * N_C + j
            b = a + N_C
            F.append((a, b, n_o + b, n_o + a) if j == 0 else (a, n_o + a, n_o + b, b))
            fc.append(GOLD)
    return V, F, fc


CV, CF, CFC = cape_shell(outer, inner)
body.add((CV, CF), lambda i, c: CFC[i], w_cape, fix=False, ao=0.58)
# 領口披肩厚邊（立領）
COLL = [(1.255, 0.145, 0.105, 0.112), (1.292, 0.118, 0.088, 0.098), (1.318, 0.072, 0.064, 0.074)]
body.add(loft([sring((0, 0.008, z), (1, 0, 0), (0, -1, 0), hw, yf, 28, 2.1, 0, yb) for z, hw, yf, yb in COLL], False, True),
         lambda i, c: GOLD if i >= 56 else CAPE, 'chest', ao=0.55)

# 骨盆打底
PELV = [(0.83, 0.108, 0.078, 0.086), (0.76, 0.118, 0.082, 0.092), (0.70, 0.100, 0.070, 0.082), (0.66, 0.056, 0.044, 0.052)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 12, 2.3, 0, yb) for z, hw, yf, yb in PELV]), CHOKER, w_pelvis, ao=0.35)

# 腿部（右腿深色過膝襪 / 左腿白色繃帶，中性版為對稱長襪）
N_L = 16
LEG = [(0.815, 0.056, 0.066), (0.750, 0.066, 0.074), (0.670, 0.070, 0.076), (0.560, 0.061, 0.066),
       (0.475, 0.052, 0.056), (0.435, 0.049, 0.053), (0.355, 0.050, 0.055), (0.275, 0.045, 0.049),
       (0.205, 0.039, 0.043), (0.145, 0.036, 0.040), (0.092, 0.035, 0.038), (0.052, 0.032, 0.036)]


def leg_c(z):
    return np.array([np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[0], KNEE[0], HIP[0]]),
                     np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[1], KNEE[1], HIP[1]]), z])


def leg_color(is_left):
    def f(i, c):
        z = c[2]
        if z < 0.255:
            return BOOT
        if z < 0.295:
            return BOOT_CUFF
        if z > 0.565:
            return SKIN
        if is_left and ASYM_LEGS:
            return BAND_L
        return SOCK_R
    return f


LV, LF = loft([sring(leg_c(z), (1, 0, 0), (0, -1, 0), rx, ry, N_L, 2.05) for z, rx, ry in LEG])
body.add((LV, LF), leg_color(True), w_leg, ao=0.58)
body.add((LV * (-1, 1, 1), [f[::-1] for f in LF]), leg_color(False), lambda V: {k.replace('_L', '_R'): v for k, v in w_leg(V).items()}, ao=0.58)
# 左腿繃帶：一圈圈斜纏、層層相疊
if ASYM_LEGS:
    for k, z in enumerate(np.linspace(0.315, 0.545, 8)):
        rx = np.interp(z, [r[0] for r in LEG[::-1]], [r[1] for r in LEG[::-1]]) + 0.0022
        ry = np.interp(z, [r[0] for r in LEG[::-1]], [r[2] for r in LEG[::-1]]) + 0.0022
        rs = []
        for dz, e in ((-0.0135, 0.0008), (-0.012, 0.0024), (0.014, 0.0), (0.0145, -0.0022)):
            q = sring(leg_c(z + dz), (1, 0, 0), (0, -1, 0), rx + e, ry + e, N_L, 2.05)
            q[:, 2] += (q[:, 0] - leg_c(z)[0]) * (0.24 if k % 2 else -0.16)
            rs.append(q)
        body.add(loft(rs, False, False), (BAND_L, (214, 206, 194))[k % 2], w_leg, ao=0.5)
# 靴筒綁帶與金釦
for sg, bone in ((1, 'shin_L'), (-1, 'shin_R')):
    for z in (0.150, 0.200):
        rr_ = np.interp(z, [r[0] for r in LEG[::-1]], [r[2] for r in LEG[::-1]]) + 0.0035
        body.add(loft([sring((leg_c(z) + (0, 0, dz)) * (sg, 1, 1), (1, 0, 0), (0, -1, 0), (rr_ + e) * sg, rr_ + e, N_L, 2.05) for dz, e in ((-0.007, -0.004), (-0.006, 0), (0.006, 0), (0.007, -0.004))], False, False), SOLE, bone, ao=0.4)
        body.add(box_vf(leg_c(z) * (sg, 1, 1) + (sg * 0.010, -rr_ - 0.001, 0), 0.016, 0.006, 0.017), GOLD, bone, ao=0.25)
# 靴口反折環
for sg, bone in ((1, 'shin_L'), (-1, 'shin_R')):
    cuff = [sring(leg_c(z) * (sg, 1, 1), (1, 0, 0), (0, -1, 0), r * sg, r, N_L, 2.05) for z, r in ((0.252, 0.051), (0.295, 0.057), (0.308, 0.053))]
    body.add(loft(cuff, True, True), BOOT_CUFF, bone, ao=0.5)

# 靴底與靴頭
ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())


def foot(P):
    return np.asarray(P) @ ZS.T + (ANK[0], ANK[1], 0)


SHOE_S = [(0.070, 0.020, 0.024, 0.068), (0.050, 0.032, 0.018, 0.088), (0.012, 0.035, 0.017, 0.086),
          (-0.032, 0.036, 0.016, 0.072), (-0.078, 0.038, 0.015, 0.058), (-0.125, 0.034, 0.015, 0.048),
          (-0.158, 0.024, 0.017, 0.040), (-0.174, 0.011, 0.020, 0.032)]


def shoe():
    rs = [sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, 8, 2.2) for y, hw, z0, z1 in SHOE_S]
    V, F = loft(rs)
    return foot(V), F


def sole():
    rs = []
    for z, g in ((0.0, 0.001), (0.016, 0.003)):
        side = [(hw + g, y) for y, hw, *_ in SHOE_S]
        pts = [(0, 0.078 + g)] + side + [(0, -0.184 - g)] + [(-x, y) for x, y in side[::-1]]
        rs.append([(x, y, z) for x, y in pts])
    return foot(loft(rs)[0]), loft(rs)[1]


body.add(shoe(), BOOT, 'foot_L', mirror=True, ao=0.45)
body.add(sole(), SOLE, 'foot_L', mirror=True, ao=0.45)

# ============================================================ A_Arms：長法袍寬袖 + 金色袖口 + 無指手套
arms_b = Build('A_Arms')


N_A = 18


def arm_ring(s, r, n=N_A, flat=1.0, p=2.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n, p)


SLV = [(-0.040, 0.022), (-0.012, 0.042), (0.040, 0.046), (0.130, 0.045), (0.230, 0.048),
       (0.320, 0.055), (0.390, 0.064), (0.425, 0.069), (0.432, 0.058), (0.390, 0.044)]
arms_b.add(loft([arm_ring(s, r, N_A) for s, r in SLV]),
           lambda i, c: GOLD if i // N_A in (6, 7) else DRESS, w_arm, mirror=True, ao=0.6)
# 手腕露膚 + 無指手套
ARM = [(0.380, 0.030), (0.440, 0.027), (0.464, 0.025)]
arms_b.add(loft([arm_ring(s, r, 8, 1.04) for s, r in ARM]),
           lambda i, c: GLOVE if i // 8 >= 1 else SKIN, w_arm, mirror=True, ao=0.6)


def pring(u, v0, v1, th, w0=0.0, n=10, p=2.5):
    return sring(hand_pt(u, (v0 + v1) / 2, w0), AT, AN, (v1 - v0) / 2, th / 2, n, p)


HK = 0.89
PALM = [tuple(HK * x for x in r) for r in
        ((-0.028, -0.020, 0.020, 0.031, 0), (0.006, -0.024, 0.025, 0.029, 0.001),
         (0.046, -0.032, 0.033, 0.026, 0.0), (0.075, -0.032, 0.032, 0.020, -0.002),
         (0.088, -0.029, 0.029, 0.014, -0.004))]
arms_b.add(loft([pring(*r) for r in PALM]), GLOVE, w_arm, mirror=True, ao=0.55)


def finger(v, vt, r, kn, jt, tip, wf, w0=-0.003):
    rows = [(kn - 0.015, r * 0.96), (kn, r * 1.08), (jt, r * 1.0), (tip - 0.008, r * 0.78), (tip, r * 0.34)]
    arms_b.add(loft([sring(hand_pt(u, v + (vt - v) * max(0.0, (u - kn) / (tip - kn)), w0), AT, AN, q, q, 5) for u, q in rows]), SKIN, wf, mirror=True, ao=0.6)


finger(V_A, 0.023, 0.0084, KN_A, J_A, 0.158, w_finger('fingerA', KN_A, J_A))
finger(V_M, 0.007, 0.0086, KN_M, J_M, 0.167, w_finger('fingerM', KN_M, J_M))
finger(-0.009, -0.010, 0.0082, KN_B, J_B, 0.156, w_finger('fingerB', KN_B, J_B))
finger(-0.025, -0.026, 0.0072, KN_B, J_B, 0.138, w_finger('fingerB', KN_B, J_B))


def thumb():
    a, b = hand_pt(*TH1), hand_pt(*TH2)
    ln = np.linalg.norm(b - a)
    d = (b - a) / ln
    s = np.cross(d, AN)
    s /= np.linalg.norm(s)
    n = np.cross(s, d)
    rows = [(-0.012, 0.011), (0.0, 0.0125), (ln, 0.010), (ln + 0.022, 0.008), (ln + 0.030, 0.003)]
    V, F = loft([sring(a + d * u, s, n, r, r, 6) for u, r in rows])

    def wt(P):
        u = (P - a) @ d
        k1 = smoothstep(-0.010, 0.008, u)
        k2 = smoothstep(ln - 0.008, ln + 0.008, u)
        return {'hand_L': 1 - k1, 'thumb1_L': k1 * (1 - k2), 'thumb2_L': k1 * k2}
    arms_b.add((V, F), SKIN, wt, mirror=True, ao=0.6)


thumb()

# ============================================================ A_Head：嬌小少女頭 + 鮑伯短髮 + 超大寬簷尖頂魔女帽
head = Build('A_Head')
kit = ak.Kit(head, loft, sring, decal, ribbon, bvh_of, 0.0, SKIN, HAIR_L, HAIR_D, HAIR_T)
kit.hat = 1.478
FT = kit.face()
EX, EZ = ak.EX, ak.EZ
circ = ak.circ
kit.eyes(*IRIS, LINE, HAIR_D, (176, 84, 84), 0.0030)


def w_side(V):
    a = 1 - smoothstep(1.17, 1.34, V[:, 2])
    return {'head': 1 - a, 'chest': a}


# 鮑伯短髮：髮殼、瀏海、內彎的髮尾，兩側留長鬢髮並綁上髮飾
kit.cap()
for q in ((-0.090, 1.352, -0.008, 0.0200, 0.25), (-0.068, 1.392, 0.008, 0.0215, 0.0), (-0.046, 1.404, 0.004, 0.0190, 0.22), (-0.022, 1.394, 0.010, 0.0190, 0.05), (0.002, 1.410, -0.006, 0.0175, 0.28),
          (0.024, 1.396, -0.008, 0.0185, 0.0), (0.046, 1.406, -0.004, 0.0195, 0.20), (0.068, 1.392, -0.008, 0.0215, 0.05), (0.090, 1.352, 0.008, 0.0200, 0.25), (0.012, 1.386, 0.006, 0.0090, 0.0)):
    kit.bang(*q)
for i, dg in enumerate(range(72, 289, 18)):
    a = math.radians(dg)
    d = np.array([math.sin(a), -math.cos(a), 0.0])
    at = lambda r, z: d * (r * (1.0, 1.10)[abs(dg - 180) < 60]) + (0, 0.010, z)
    kit.lock([at(0.040, 1.546), at(0.090, 1.505), at(0.108, 1.420), at(0.114, 1.350), at(0.112, 1.298 + 0.008 * (i % 2)), at(0.092, 1.268 + 0.010 * (i % 3))], 0.0245 if i % 2 else 0.0270, (0.05, 0.25, 0.12)[i % 3], 'head', 0.48, 6, 12, up=tuple(d + (0, 0, 0.05)))
for sg in (1, -1):
    kit.lock([(sg * 0.046, -0.036, 1.540), (sg * 0.090, -0.056, 1.485), (sg * 0.104, -0.066, 1.400), (sg * 0.101, -0.076, 1.310), (sg * 0.094, -0.096, 1.225), (sg * 0.088, -0.112, 1.150)], 0.0190, 0.05, w_side, 0.6, 8, 15, prof=(0.5, 0.9, 1.05, 1.1, 1.0, 0.95, 0.85, 0.72, 0.9, 0.06))
    kit.lock([(sg * 0.050, -0.020, 1.540), (sg * 0.096, -0.036, 1.480), (sg * 0.110, -0.042, 1.390), (sg * 0.112, -0.048, 1.310), (sg * 0.106, -0.062, 1.250)], 0.0125, 0.30, w_side, 0.55, 6, 11)
    c0 = ak.spline([(sg * 0.101, -0.076, 1.310), (sg * 0.094, -0.096, 1.225), (sg * 0.088, -0.112, 1.150)], 0.62)
    head.add(loft([sring(c0 + (0, -0.2 * dz, dz), (1, 0, 0), (0, 1, 0), r, r * 0.85, 10) for dz, r in ((-0.013, 0.0125), (-0.010, 0.0155), (0.010, 0.0155), (0.013, 0.0125))]), GOLD, w_side, ao=0.3)

# 超大寬簷尖頂魔女帽（辨識度核心！）
HAT_BASE_Z = 1.478
HAT_N = 40
BRIM = [
    (0.112, 0.118, HAT_BASE_Z + 0.010),
    (0.205, 0.215, HAT_BASE_Z - 0.014),
    (0.295, 0.308, HAT_BASE_Z - 0.036),
    (0.320, 0.332, HAT_BASE_Z - 0.040),
    (0.320, 0.332, HAT_BASE_Z - 0.024),
    (0.200, 0.210, HAT_BASE_Z + 0.002),
    (0.112, 0.118, HAT_BASE_Z + 0.026),
]
brim_rings = []
for i, (rx, ry, z) in enumerate(BRIM):
    a = 2 * math.pi * np.arange(HAT_N) / HAT_N
    wob = (np.sin(a * 2 + 0.4) * 0.012 + np.sin(a * 3 + 1.1) * 0.006) * (rx / 0.32) ** 1.4
    brim_rings.append(np.stack([np.cos(a) * rx, np.sin(a) * ry + 0.012, z + wob], 1))


def brim_col(i, c):
    row = i // HAT_N
    if row in (2, 3, 4):
        return GOLD if row == 3 else (HAT_IN if row == 2 else HAT)
    return HAT_IN if row < 2 else HAT


head.add(loft(brim_rings, False, False), brim_col, 'head', ao=0.55)

# 帽內襯：封住頭髮與帽簷之間的縫
head.add(loft([sring((0, 0.012, HAT_BASE_Z + 0.013), (1, 0, 0), (0, 1, 0), 0.114, 0.120, HAT_N), sring((0, 0.012, HAT_BASE_Z + 0.015), (1, 0, 0), (0, 1, 0), 0.030, 0.030, HAT_N)], False, True), HAT_IN, 'head', ao=0.3)

# 彎折尖頂帽冠
CROWN = [
    ((0.0, 0.012, HAT_BASE_Z + 0.018), 0.120, 0.124),
    ((0.0, 0.014, HAT_BASE_Z + 0.068), 0.110, 0.114),
    ((0.0, 0.018, HAT_BASE_Z + 0.118), 0.098, 0.102),
    ((0.0, 0.032, HAT_BASE_Z + 0.195), 0.080, 0.082),
    ((0.0, 0.068, HAT_BASE_Z + 0.275), 0.056, 0.058),
    ((0.0, 0.132, HAT_BASE_Z + 0.312), 0.034, 0.036),
    ((0.0, 0.205, HAT_BASE_Z + 0.295), 0.018, 0.018),
    ((0.0, 0.246, HAT_BASE_Z + 0.245), 0.008, 0.008),
]


def crown_col(i, c):
    row = i // HAT_N
    if row == 0:
        return GOLD
    if row == 1 and CHEVRON_BAND:
        return GOLD if (i % HAT_N) % 4 < 2 else HAT
    k = 0.5 + 0.5 * math.cos((i % HAT_N) * 0.9 + row * 0.8)          # 布面深淺
    return tuple(np.array(HAT) * (0.90 + 0.14 * k))


# 帽冠下兩圈是帽帶，其上改用平滑曲線並加上自然皺褶
cr_c, cr_x, cr_y = [np.array([r[k] for r in CROWN[1:]], float) for k in range(3)]
crown_rings = [sring(c, (1, 0, 0), (0, 1, 0), rx, ry, HAT_N, 2.0) for c, rx, ry in CROWN[:1]]
CR_U = np.linspace(0, 1, 19)
for k, u in enumerate(np.concatenate([[0.0, 0.10], CR_U[2:]])):
    c, x = ak.spline(cr_c, u), u * (len(cr_x) - 1)
    d = ak.spline(cr_c, min(1, u + 0.04)) - ak.spline(cr_c, max(0, u - 0.04))
    d /= np.linalg.norm(d)
    tilt = smoothstep(0.25, 0.55, u)
    up_ = np.array([0, 0, 1.0]) * (1 - tilt) + d * tilt
    up_ /= np.linalg.norm(up_)
    ay = np.cross(up_, (1, 0, 0))
    wr = 1 + 0.055 * math.sin(k * 1.9) * smoothstep(0.12, 0.35, u) * (1 - smoothstep(0.85, 1.0, u))
    crown_rings.append(sring(c, (1, 0, 0), ay / np.linalg.norm(ay), np.interp(x, range(len(cr_x)), cr_x) * wr, np.interp(x, range(len(cr_y)), cr_y) * wr, HAT_N, 2.0))
head.add(loft(crown_rings, False, True), crown_col, 'head', ao=0.52)

# 帽冠正面兩顆金色十字縫鈕扣（Megumin 標誌裝飾）
for sx, sz in ((-0.038, HAT_BASE_Z + 0.165), (0.044, HAT_BASE_Z + 0.175)):
    bc = np.array([sx, -0.072, sz])
    head.add(tube([bc + (0, 0.010, 0), bc + (0, -0.010, 0)], 0.022, 14, up=(0, 0, 1)), GOLD, 'head', ao=0.3)
    head.add(box_vf(bc + (0, -0.011, 0), 0.028, 0.004, 0.005, R(y=45).to_3x3()), HAT_IN, 'head', ao=0.2)
    head.add(box_vf(bc + (0, -0.011, 0), 0.028, 0.004, 0.005, R(y=-45).to_3x3()), HAT_IN, 'head', ao=0.2)

# 帽尖垂落的黃色流蘇絨球
head.add(spike((0.0, 0.246, HAT_BASE_Z + 0.245), (0.0, 0.30, -0.95), 0.068, 0.024, 0.024, (0, 0.010, 0), 6), TASSEL, 'head', ao=0.3)

# ============================================================ A_Eyepatch：可切換的左眼眼罩（詠唱時隱藏露出雙眼）
patch_b = Build('A_Eyepatch')
pdecal = decal(FT, circ(EX, EZ, 0.0300, 0.0270, 18), [tuple(range(18))], FRONT, 0.0062, 0.015, 0.015)
patch_b.add(pdecal, PATCH, 'head', fix=False, ao=0.2)
# 眼罩細帶繞過額頭與太陽穴
strap_pts = [
    (EX - 0.015, -0.095, EZ + 0.016),
    (-0.020, -0.104, EZ + 0.036),
    (-0.088, -0.048, EZ + 0.056),
    (EX + 0.024, -0.092, EZ + 0.004),
    (0.088, -0.045, EZ + 0.012),
]
patch_b.add(tube([strap_pts[2], strap_pts[1], strap_pts[0], strap_pts[3], strap_pts[4]], 0.0032, 4, up=(0, 0, 1)), PATCH, 'head', ao=0.25)

# ============================================================ A_Staff / A_Orb：分叉木法杖 + 懸浮赤紅寶石
staff_b = Build('A_Staff')
orb_b = Build('A_Orb')
# 建立在 hand_R 局部座標附近，使預設 Rest 狀態下右手握持法杖中段
GRIP = np.array([-W[0], W[1], W[2]]) + np.array([0.0, 0.0, 0.0])
STAFF_UP = np.array([0.0, -0.15, 0.99])
STAFF_UP /= np.linalg.norm(STAFF_UP)
st_pt = lambda s: GRIP + STAFF_UP * s

# 杖身（下端尖削 -> 中段淺色纏布 -> 上端分叉 U 型托）
shaft_pts = [st_pt(-0.62), st_pt(-0.22), st_pt(-0.08), st_pt(0.24), st_pt(0.46), st_pt(0.58)]
shaft_r = [0.009, 0.014, 0.016, 0.016, 0.018, 0.022]
staff_b.add(tube(shaft_pts, shaft_r, 10, up=(1, 0, 0)),
            lambda i, c: STAFF_WRAP if (1 <= i // 10 <= 2) else STAFF_WOOD, 'staff', ao=0.55)
# 不對稱分叉托爪
fork_c = st_pt(0.68)
ORB_POS = fork_c + STAFF_UP * 0.012
for side, hgt, bend in ((1, 0.165, 0.055), (-1, 0.115, 0.045)):
    pts = [st_pt(0.55), st_pt(0.60) + (side * 0.068, 0, 0), fork_c + (side * 0.072, 0, 0.02), fork_c + (side * bend, 0, hgt)]
    staff_b.add(tube(pts, [0.020, 0.017, 0.015, 0.008], 8, up=(0, 1, 0)), STAFF_WOOD, 'staff', ao=0.5)
# 寶石外環金飾
staff_b.add(loft([sring(ORB_POS + (0, 0, dz), (1, 0, 0), (0, 1, 0), r, r, 10) for dz, r in ((-0.078, 0.032), (-0.068, 0.040), (-0.058, 0.030))]), GOLD, 'staff', ao=0.35)
# 懸浮發光水晶球
orb_b.add(sphere(ORB_POS, 0.054, 10, 7), ORB_COL, 'staff', ao=0.1)

# ------------------------------------------------------------ 建立物件與 AO
mat = rk.material('MageMat', rough=0.72, vcol=True)
mat_orb = rk.material('MageOrb', rough=0.18, vcol=True, emission=ORB_EMIT)
OBS = {}
for b, ang in ((body, 42), (head, 44), (patch_b, 48), (arms_b, 48), (staff_b, 50), (orb_b, 60)):
    OBS[b.name] = b.finish(mat_orb if b is orb_b else mat, ang)

golden = np.pi * (3 - np.sqrt(5))
kk = np.arange(16)
rr = np.sqrt((kk + 0.5) / 16)
HEMI = np.stack([rr * np.cos(kk * golden), rr * np.sin(kk * golden), np.sqrt(1 - rr ** 2)], 1)


def bake_ao(builds, dist, low=0.28):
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
        ao *= 0.86 + 0.14 * smoothstep(0.0, 1.0, co[:, 2])
        b.paint(o, ao)


bake_ao([body, head, patch_b, arms_b, staff_b], 0.12, 0.28)
orb_b.paint(OBS['A_Orb'], np.ones(len(OBS['A_Orb'].data.vertices)))
MESH = [OBS[n] for n in ('A_Body', 'A_Head', 'A_Eyepatch', 'A_Arms', 'A_Staff', 'A_Orb')]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, 'TOTAL', sum(TRIS.values()))

# ============================================================ 骨架（41 根骨頭標準階層：40 人形 + staff）
SIGN0 = Vector((0, -0.280, 1.100))
bones = [
    ('root', (0, 0, 0), (0, 0, 0.2), None),
    ('hips', (0, 0.008, 0.800), (0, 0.008, 0.90), 'root'),
    ('spine', (0, 0.008, 0.90), (0, 0.006, 1.04), 'hips'),
    ('chest', (0, 0.006, 1.04), (0, 0.010, 1.25), 'spine'),
    ('neck', (0, 0.010, 1.255), (0, 0.004, 1.335), 'chest'),
    ('head', (0, 0.004, 1.335), (0, 0, 1.54), 'neck'),
    ('eye', EYE, EYE + Vector((0, -0.08, 0)), 'head'),
    ('sign', SIGN0, SIGN0 + Vector((0, -0.08, 0)), 'chest'),
    ('belt', (0, 0.14, 0.95), (0, 0.22, 0.62), 'hips'),
]
for side, sg in (('_L', 1), ('_R', -1)):
    f = lambda p: (float(p[0]) * sg, float(p[1]), float(p[2]))
    bones += [
        ('clavicle' + side, f((0.025, 0.004, 1.245)), f(S), 'chest'),
        ('upperarm' + side, f(S), f(E), 'clavicle' + side),
        ('forearm' + side, f(E), f(W), 'upperarm' + side),
        ('hand' + side, f(W), f(hand_pt(0.072, 0, 0)), 'forearm' + side),
        ('fingerA1' + side, f(hand_pt(KN_A, V_A, -0.003)), f(hand_pt(J_A, 0.024, -0.003)), 'hand' + side),
        ('fingerA2' + side, f(hand_pt(J_A, 0.024, -0.003)), f(hand_pt(0.158, 0.023, -0.003)), 'fingerA1' + side),
        ('fingerM1' + side, f(hand_pt(KN_M, V_M, -0.003)), f(hand_pt(J_M, 0.008, -0.003)), 'hand' + side),
        ('fingerM2' + side, f(hand_pt(J_M, 0.008, -0.003)), f(hand_pt(0.167, 0.007, -0.003)), 'fingerM1' + side),
        ('fingerB1' + side, f(hand_pt(KN_B, -0.017, -0.003)), f(hand_pt(J_B, -0.016, -0.003)), 'hand' + side),
        ('fingerB2' + side, f(hand_pt(J_B, -0.016, -0.003)), f(hand_pt(0.138, -0.017, -0.003)), 'fingerB1' + side),
        ('thumb1' + side, f(hand_pt(*TH1)), f(hand_pt(*TH2)), 'hand' + side),
        ('thumb2' + side, f(hand_pt(*TH2)), f(hand_pt(*(TH2 + (TH2 - TH1) * 0.8))), 'thumb1' + side),
        ('thigh' + side, f(HIP), f(KNEE), 'hips'),
        ('shin' + side, f(KNEE), f(ANK), 'thigh' + side),
        ('foot' + side, f(ANK), f(foot([(0, -0.12, 0.025)])[0]), 'shin' + side),
    ]
bones += [
    ('staff', tuple(GRIP), tuple(ORB_POS), 'hand_R'),
    ('palm', tuple(ORB_POS), tuple(ORB_POS + STAFF_UP * 0.08), 'staff'),
]
rig = Rig('MageRig', bones)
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
            ball = Vector((0, -0.155, -0.086))
            t = t + ball - R(x=pt).to_3x3() @ ball
        elif pt < 0:
            heel = Vector((0, 0.055, -0.086))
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


FG_RELAX = (18, 24, 24, 30, 12, 8, 12, 20, 26, 0, 0)
FG_GRIP = (72, 88, 76, 92, 46, 26, 36, 74, 90, 0, 0)
FG_OPEN = (4, 8, 6, 10, -6, -10, 6, 2, 8, 4, 0)

# 招牌與戰鬥手勢（右手握杖，左手叉腰或施法）
STAFF_IDLE_R = (V3(-0.225, -0.155, 1.010), V3(0.05, -0.25, 0.96), V3(0.95, 0.05, -0.05), V3(-0.75, 0.55, -0.35), FG_GRIP)
HIP_L = (V3(0.175, -0.055, 0.915), V3(-0.35, -0.78, -0.50), V3(-0.88, 0.45, -0.10), V3(0.92, 0.50, -0.20), FG_GRIP)
SIDE_L = (V3(0.225, -0.060, 0.805), V3(0.08, -0.26, -0.96), V3(-1, 0.10, 0), V3(0.5, 1, 0), FG_RELAX)
# 選角／勝利：單手持杖前指的中二宣言站姿！
POINT_R = (V3(-0.215, -0.355, 1.245), V3(-0.08, -0.92, 0.38), V3(0.95, -0.08, 0.10), V3(-0.70, 0.35, -0.55), FG_GRIP)
POINT_L = (V3(0.195, -0.030, 0.945), V3(-0.42, -0.82, -0.38), V3(-0.85, 0.48, -0.10), V3(0.95, 0.55, -0.15), FG_GRIP)
# 詠唱高舉法杖蓄力讀條
CHANT_R = (V3(-0.185, -0.195, 1.540), V3(0.0, -0.20, 0.98), V3(0.98, 0.05, 0.0), V3(-0.70, 0.15, -0.60), FG_GRIP)
CHANT_L = (V3(0.155, -0.260, 1.385), V3(-0.35, -0.82, 0.45), V3(-0.90, 0.35, 0.15), V3(0.75, 0.25, -0.55), FG_OPEN)
# 揮杖施放魔彈
CAST_W_R = (V3(-0.290, -0.085, 1.260), V3(-0.28, -0.45, 0.85), V3(0.88, -0.42, -0.10), V3(-0.7, 0.6, -0.4), FG_GRIP)
CAST_E_R = (V3(-0.125, -0.415, 1.160), V3(0.12, -0.94, 0.30), V3(0.95, 0.15, -0.12), V3(-0.6, -0.2, -0.7), FG_GRIP)

# 預設法杖相對 hand_R 的方向調整
def orient_staff(p, dir_world=None, move=(0, 0, 0), roll=0.0):
    if dir_world is None:
        p.rot('staff', move=move)
        return
    d = Vector(dir_world).normalized()
    h = p.D('hand_R').to_3x3().normalized()
    base_d = (ORB_POS - GRIP)
    base_d = Vector(base_d).normalized()
    q = base_d.rotation_difference(d)
    rot_w = q.to_matrix() @ Matrix.Rotation(math.radians(roll), 3, d)
    p.set_global_rot('staff', rot_w)
    if any(abs(v) > 1e-6 for v in move):
        p.rot('staff', move=move)


# ============================================================ 第三人稱動畫（12 個）
def idle(t):
    p = rig.pose()
    b, b2 = sway(t), sway(t, 1, 0.8)
    p.rot('root')
    torso(p, (0, 0, -6), (0, 0, -0.004 * b), (-1, 0, 2), (-1 - 0.5 * b2, 0, 2), (1, 0, -2), (1 + 0.8 * b2, 0, -2 + 1.2 * sway(t, 1, 1.8)))
    legs(p, (0.018, -0.012, 0), (-0.018, 0.012, 0), yaw=(6, 4))
    put(p, '_R', shift(STAFF_IDLE_R, 0, 0, 0.006 * b2))
    put(p, '_L', shift(SIDE_L, 0, 0, 0.005 * b))
    orient_staff(p, (0.08, -0.18, 0.98))
    p.rot('belt', x=2.5 * b, z=2.0 * b2)
    return p


def select(t):
    p = rig.pose()
    b, b2 = sway(t), sway(t, 1, 0.9)
    p.rot('root')
    torso(p, (0, 0, -14), (0, 0, -0.005), (-2, 0, 4), (-2 - 0.6 * b2, 0, 4), (2, 0, -6), (3 + 0.6 * b2, 0, -8))
    legs(p, (0.030, -0.035, 0), (-0.030, 0.025, 0), yaw=(10, 6))
    put(p, '_R', shift(POINT_R, 0, 0, 0.008 * b2))
    put(p, '_L', POINT_L)
    orient_staff(p, (0.08, -0.78, 0.62))
    p.rot('belt', x=5 * b, z=3 * b2)
    return p


def win(t):
    return select(t)


def run(t):
    p = rig.pose()
    a = 2 * math.pi * t
    s, c = math.sin(a), math.cos(a)
    c2 = math.cos(2 * a - 0.3)
    p.rot('root', move=(0, 0, 0.028 * max(0, math.cos(2 * a)) ** 1.4))
    torso(p, (14, -3 * s, -7 * c), (0.008 * s, -0.015, -0.045 + 0.016 * c2), (6, 2 * s, 6 * c), (5 + 1.5 * c2, 2 * s, 8 * c), (-6, 0, -3 * c), (-10 - 1.5 * c2, 0, -4 * c))

    def leg(ph):
        return (keys(ph, (0, -0.22), (0.21, 0.02), (0.42, 0.25), (0.62, 0.22), (0.84, -0.18), (0.94, -0.24), (1, -0.22)),
                keys(ph, (0, 0.0), (0.30, 0.0), (0.42, 0.04), (0.60, 0.22), (0.80, 0.14), (0.93, 0.04), (1, 0.0)),
                keys(ph, (0, -10), (0.10, 0), (0.28, 6), (0.42, 40), (0.62, 48), (0.82, 4), (1, -10)))
    l, r = leg(t % 1.0), leg((t + 0.5) % 1.0)
    legs(p, (-0.025, l[0], l[1]), (0.025, r[0], r[1]), (l[2], r[2]), (-4, -4), 0.10)
    put(p, '_R', shift(STAFF_IDLE_R, 0.01 * s, -0.04 * c, 0.02 * c2))
    put(p, '_L', blend((V3(0.205, 0.085, 0.900), V3(0.05, -0.78, -0.62), V3(-1, 0, 0), V3(0.35, 1, 0.1), FG_GRIP),
                       (V3(0.115, -0.245, 1.080), V3(-0.2, -0.62, 0.75), V3(-0.95, 0.2, 0), V3(0.5, 0.8, -0.6), FG_GRIP), 0.5 - 0.5 * c))
    orient_staff(p, (0.20, -0.58, 0.78))
    p.rot('belt', x=36 + 10 * math.cos(2 * a - 1.0), z=8 * s)
    return p


def jump(t):
    p = rig.pose()
    b = sway(t)
    p.rot('root')
    torso(p, (6, 0, -4), (0, 0, 0.004 * b), (3, 0, 2), (2, 0, 2), (0, 0, 0), (2 + b, 0, 0))
    legs(p, (-0.010, -0.080, 0.175 + 0.01 * b), (0.010, 0.105, 0.075 - 0.01 * b), (22 + 3 * b, 34 - 3 * b), (0, 0), 0.12)
    put(p, '_R', shift(STAFF_IDLE_R, -0.04, -0.05, 0.06))
    put(p, '_L', shift(SIDE_L, 0.07, -0.03, 0.12))
    orient_staff(p, (0.14, -0.45, 0.88))
    p.rot('belt', x=18 + 6 * b, z=4 * b)
    return p


def dash(t):
    p = rig.pose()
    k = keys(t, (0, 0.4), (0.3, 1), (0.7, 0.9), (1, 0.2))
    p.rot('root', move=(0, 0, 0.025 * k))
    torso(p, (24 * k, 0, -10 * k), (0, -0.07 * k, -0.08 * k), (8 * k, 0, 4 * k), (6 * k, 0, 4 * k), (-10 * k, 0, 2), (-16 * k, 0, 2))
    legs(p, (-0.01, -0.10 * k, 0.07 * k), (0.01, 0.30 * k, 0.10 * k), (16 * k, 46 * k), (0, 0), 0.12)
    put(p, '_R', blend(STAFF_IDLE_R, (V3(-0.245, 0.120, 0.990), V3(-0.2, 0.48, -0.84), V3(1, 0.3, 0.2), V3(-0.5, 0.6, 0.4), FG_GRIP), k))
    put(p, '_L', blend(SIDE_L, (V3(0.245, 0.160, 0.960), V3(0.2, 0.48, -0.84), V3(-1, 0.3, 0.2), V3(0.5, 0.6, 0.4), FG_OPEN), k))
    orient_staff(p, (0.20, 0.55, 0.80))
    p.rot('belt', x=48 * k)
    return p


def cast_(t):
    s = t * 0.36
    p = rig.pose()
    k = keys(s, (0, 0), (0.08, -0.6), (0.20, 1.0), (0.30, 0.6), (0.36, 0))
    p.rot('root')
    torso(p, (4 * abs(k), 0, -8 * k), (0, -0.03 * max(0, k), -0.015 * abs(k)), (3 * abs(k), 0, -6 * k), (3 * abs(k), 0, -8 * k), (0, 0, 8 * k), (-2 * abs(k), 0, 10 * k))
    legs(p, (0.018, -0.05 * max(0, k), 0), (-0.018, 0.06 * max(0, k), 0), yaw=(6, 4))
    put(p, '_R', seq(s, (0, STAFF_IDLE_R), (0.08, CAST_W_R), (0.19, CAST_E_R), (0.36, STAFF_IDLE_R)))
    put(p, '_L', seq(s, (0, SIDE_L), (0.16, HIP_L), (0.36, SIDE_L)))
    orient_staff(p, (0.06, -0.92 * max(0.2, k) - 0.18 * (1 - max(0, k)), 0.38 if k > 0.2 else 0.94))
    p.rot('belt', x=14 * abs(k), z=-6 * k)
    return p


def chant(t):
    """高舉法杖蓄力讀條 1.50 秒"""
    s = t * 1.50
    p = rig.pose()
    k = keys(s, (0, 0), (0.26, 1), (1.35, 1), (1.50, 1))
    trem = math.sin(s * 28) * 0.008 * smoothstep(0.5, 1.4, s)
    p.rot('root')
    torso(p, (-3 * k, 0, -10 * k), (0, -0.015 * k, -0.012 * k), (-4 * k, 0, -4 * k), (-5 * k, 0, -4 * k), (4 * k, 0, 4 * k), (-8 * k, 0, 4 * k))
    legs(p, (0.032 * k, -0.065 * k, 0), (-0.032 * k, 0.055 * k, 0), yaw=(10, 8), out=0.22)
    put(p, '_R', blend(STAFF_IDLE_R, shift(CHANT_R, trem, 0, trem * 0.5), k))
    put(p, '_L', blend(SIDE_L, shift(CHANT_L, -trem * 0.6, 0, 0), k))
    orient_staff(p, (0.05 + trem * 3, -0.35 * k, 0.94))
    p.rot('belt', x=26 * k, z=6 * math.sin(s * 12) * k)
    return p


LIFT_C = {}
LIFT_L = {}


def prone_pose(t, secs, lift_map):
    """臉朝下整個人趴倒地面（0 MP 靈魂姿勢！）：root 繞 +X 旋轉 +89°"""
    p = rig.pose()
    k = keys(t, (0.0, 0), (0.14, 0.12), (0.28, 1), (1, 1))
    b = keys(t, (0.26, 0), (0.34, 1), (0.44, 0), (1, 0))
    a = 89 * k
    piv = Vector((0, -0.06, 0.09))
    off = piv - R(x=a) @ piv
    p.rot('root', x=a, move=(off.x, off.y - 0.08 * k, off.z + lift_map.get(round(t * 1000), 0.0) + 0.045 * b))
    torso(p, (4 * k, 0, 0), (0, 0, -0.005), (-2 * k, 0, 0), (-3 * k, 0, 0), (0, 0, 12 * k), (-10 * k, 0, 26 * k))
    # 俯臥時雙腿貼平地面
    legs(p, (0.055 * k, 0.01 * k, 0.02 * k), (-0.055 * k, 0.01 * k, 0.02 * k), (-10 * k, -14 * k), (12 * k, 12 * k), 0.22)
    put(p, '_R', blend(STAFF_IDLE_R, (V3(-0.34, -0.22, 1.24), V3(-0.45, -0.82, 0.35), V3(0.10, 0.10, 0.98), V3(-0.6, 0.2, 0.7), FG_OPEN), k))
    put(p, '_L', blend(SIDE_L, (V3(0.32, -0.20, 1.20), V3(0.45, -0.82, 0.35), V3(-0.10, 0.10, 0.98), V3(0.6, 0.2, 0.7), FG_OPEN), k))
    # 法杖摔落在身體右側地面
    orient_staff(p, (0.12, -0.98, 0.05) if k > 0.5 else (0.08, -0.18, 0.98), move=(-0.18 * k, 0.0, -0.08 * k))
    p.rot('belt', x=-8 * k)
    return p


def collapse(t):
    return prone_pose(t, 3.20, LIFT_C)


def lose(t):
    return prone_pose(t, 1.30, LIFT_L)


def hit(t):
    p = rig.pose()
    k = keys(t, (0, 0.35), (0.16, 1), (0.45, 0.55), (1, 0))
    w = math.exp(-t * 4) * math.sin(t * 20)
    p.rot('root')
    torso(p, (-10 * k, 3 * w, -6 * k), (0, 0.06 * k, -0.04 * k), (-8 * k, 0, 0), (-8 * k, 4 * w, -6 * k), (8 * k, 0, 0), (14 * k, 5 * w, 8 * w))
    legs(p, (0.018, -0.05 * k, 0.04 * k), (-0.018, 0.12 * k, 0), (-12 * k, 8 * k), (6, 4 + 8 * k))
    put(p, '_R', blend(STAFF_IDLE_R, shift(STAFF_IDLE_R, -0.06, 0.08, -0.04), k))
    put(p, '_L', blend(SIDE_L, (V3(0.22, -0.20, 1.00), V3(0.2, -0.75, 0.35), V3(-0.8, -0.1, -0.5), V3(1, 0.4, -0.5), FG_OPEN), k))
    orient_staff(p, (0.15, 0.10, 0.98))
    p.rot('belt', x=-10 * k)
    return p


# ============================================================ 第一人稱動畫（6 個：右下法杖 + 發光寶石）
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
FP_R_REST = fpt(1, (0.245, -0.255, 0.440), (-0.22, 0.30, 0.92), (-0.88, -0.38, 0.22), (0.85, -0.65, -0.1), FG_GRIP)
FP_L_HIDE = fpt(-1, (0.34, -0.45, 0.12), (-0.2, 0.1, 1), (-0.8, -0.6, 0), (0.8, -0.7, 0), FG_RELAX)


def fp_idle(t):
    p = rig.pose()
    fp_base(p)
    fput(p, '_R', shift(FP_R_REST, -0.002 * sway(t), 0, 0.005 * sway(t, 1, 0.8)))
    fput(p, '_L', FP_L_HIDE)
    orient_staff(p, (0.24, -0.82, 0.52))
    return p


def fp_run(t):
    p = rig.pose()
    fp_base(p)
    c = math.cos(2 * math.pi * t)
    fput(p, '_R', shift(FP_R_REST, -0.014 * c, 0.020 * abs(c), 0.024 * c))
    fput(p, '_L', FP_L_HIDE)
    orient_staff(p, (0.26, -0.84, 0.48))
    return p


def fp_dash(t):
    p = rig.pose()
    fp_base(p)
    k = keys(t, (0, 0.2), (0.35, 1), (1, 0))
    fput(p, '_R', blend(FP_R_REST, fpt(1, (0.29, -0.27, 0.38), (0.12, 0.38, 0.92), (-0.85, -0.30, 0.40), (0.85, -0.6, -0.1), FG_GRIP), k))
    fput(p, '_L', FP_L_HIDE)
    orient_staff(p, (0.35, -0.70, 0.62))
    return p


def fp_cast(t):
    s = t * 0.36
    p = rig.pose()
    fp_base(p)
    w0 = fpt(1, (0.28, -0.19, 0.40), (-0.15, 0.65, 0.74), (-0.88, -0.25, 0.35), (0.85, -0.6, 0), FG_GRIP)
    e0 = fpt(1, (0.18, -0.23, 0.52), (-0.28, 0.20, 0.94), (-0.90, -0.30, -0.2), (0.85, -0.6, 0), FG_GRIP)
    fput(p, '_R', seq(s, (0, FP_R_REST), (0.08, w0), (0.18, e0), (0.36, FP_R_REST)))
    fput(p, '_L', FP_L_HIDE)
    k = keys(s, (0, 0), (0.18, 1), (0.36, 0))
    orient_staff(p, (0.22 - 0.14 * k, -0.82 - 0.14 * k, 0.52 - 0.26 * k))
    return p


def fp_chant(t):
    s = t * 1.50
    p = rig.pose()
    fp_base(p)
    k = keys(s, (0, 0), (0.26, 1), (1.50, 1))
    trem = math.sin(s * 28) * 0.008 * smoothstep(0.5, 1.4, s)
    hi = fpt(1, (0.255 + trem, -0.200 + trem * 0.5, 0.480), (-0.14, 0.55, 0.82), (-0.90, -0.25, 0.30), (0.85, -0.55, -0.1), FG_GRIP)
    fput(p, '_R', blend(FP_R_REST, hi, k))
    fput(p, '_L', blend(FP_L_HIDE, fpt(-1, (0.16, -0.18, 0.42), (0.25, 0.25, 0.94), (0.88, -0.2, 0.3), (0.8, -0.7, 0), FG_OPEN), k))
    orient_staff(p, (0.02 + trem * 4, -0.84, 0.54))
    return p


def fp_collapse(t):
    s = t * 3.20
    p = rig.pose()
    fp_base(p)
    k = keys(s, (0, 0), (0.32, 1), (3.20, 1))
    lo = fpt(1, (0.28, -0.40, 0.22), (0.1, -0.2, 0.96), (-0.8, -0.5, 0), (0.85, -0.6, 0), FG_OPEN)
    fput(p, '_R', blend(FP_R_REST, lo, k))
    fput(p, '_L', FP_L_HIDE)
    orient_staff(p, (0.6, -0.7, 0.15))
    return p


CLIPS = [
    ('idle', 2.4, idle, 4, True),
    ('select', 2.4, select, 4, True),
    ('win', 2.4, win, 4, True),
    ('run', 0.68, run, 1, True),
    ('jump', 1.2, jump, 3, True),
    ('dash', 0.20, dash, 1, False),
    ('cast', 0.36, cast_, 1, False),
    ('chant', 1.50, chant, 2, False),
    ('collapse', 3.20, collapse, 4, False),
    ('hit', 0.40, hit, 1, False),
    ('lose', 1.30, lose, 1, False),
    ('fp_idle', 2.4, fp_idle, 4, True),
    ('fp_run', 0.68, fp_run, 1, True),
    ('fp_dash', 0.20, fp_dash, 1, False),
    ('fp_cast', 0.36, fp_cast, 1, False),
    ('fp_chant', 1.50, fp_chant, 2, False),
    ('fp_collapse', 3.20, fp_collapse, 4, False),
]


def world_verts(obs):
    dg = bpy.context.evaluated_depsgraph_get()
    return np.concatenate([rk.co_array(o.evaluated_get(dg)) for o in obs])


SOLID = [OBS['A_Body'], OBS['A_Head'], OBS['A_Arms']]
for fn, secs, lmap in ((collapse, 3.20, LIFT_C), (lose, 1.30, LIFT_L)):
    n_l = round(secs * rk.FPS)
    for _ in range(2):
        for fr in range(0, n_l + 1, 2):
            t = fr / n_l
            rig.apply(fn(t))
            bpy.context.view_layer.update()
            lo = world_verts(SOLID)[:, 2].min()
            key = round(t * 1000)
            lmap[key] = lmap.get(key, 0.0) - lo + 0.045 * keys(t, (0.26, 0), (0.34, 1), (0.44, 0), (1, 0))
        # 線性補完中間格
        ks = sorted(lmap.keys())
        for fr in range(n_l + 1):
            key = round((fr / n_l) * 1000)
            if key not in lmap:
                lmap[key] = float(np.interp(key, ks, [lmap[k] for k in ks]))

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
    exact_time(OUT, {'run': 0.68, 'fp_run': 0.68, 'cast': 0.36, 'fp_cast': 0.36})
    print('EXPORTED', OUT, os.path.getsize(OUT), 'bytes')


def rest(on):
    rig.ob.data.pose_position = 'REST' if on else 'POSE'


def visible(names):
    for o in MESH:
        o.hide_render = o.name not in names


ALL = ['A_Body', 'A_Head', 'A_Eyepatch', 'A_Arms', 'A_Staff', 'A_Orb']


def previews(out, sets):
    os.makedirs(out, exist_ok=True)
    cam_o, extra = rk.studio(bg=(0.60, 0.62, 0.68), res=(420, 620))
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
    if 'face' in sets:
        res(420, 420)
        sheet([
            ('idle', 0, dict(yaw=0, pitch=0, dist=3, target=(0, 0, 1.48), ortho=0.72)),
            ('chant', 35, dict(yaw=0, pitch=0, dist=3, target=(0, 0, 1.48), ortho=0.72), [n for n in ALL if n != 'A_Eyepatch']),
            ('collapse', 60, dict(yaw=40, pitch=24, dist=4, target=(0, -0.55, 0.25), ortho=1.65)),
            ('chant', 35, dict(yaw=-35, pitch=4, dist=4, target=(0, 0, 1.0), ortho=1.85), [n for n in ALL if n != 'A_Eyepatch']),
        ], 'face', 4)
    if 'fp' in sets:
        floor.hide_render = True
        res(400, 225)
        sheet([(c, f, None, ['A_Arms', 'A_Staff', 'A_Orb']) for c, f in
               [('fp_idle', 0), ('fp_cast', 5), ('fp_chant', 30), ('fp_collapse', 40)]], 'fp', 2)
        floor.hide_render = False
    if 'check' in sets:
        for n, s_, fn, st, lp in CLIPS:
            N = round(s_ * rk.FPS)
            lo, hi = 9.0, -9.0
            MISS.clear()
            for fr in range(0, N + 1, max(1, N // 8)):
                fn(fr / N)
                rig.show(n, fr)
                if not n.startswith('fp_'):
                    z = world_verts(SOLID)[:, 2]
                    lo, hi = min(lo, float(z.min())), max(hi, float(z.min()))
            print('CHECK', n, f'minz={lo:.3f}..{hi:.3f}', f'wrist_err={max(MISS) * 1000:.1f}mm')


if MODE == 'preview':
    previews(ARGS[1], (ARGS[2] if len(ARGS) > 2 else 'views,face,fp,check').split(','))
