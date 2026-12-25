"""鋼鐵戰士（中性基礎角色，識別字 iron_warrior）：Low-Poly 分件放樣 + 解析式權重 -> 骨架 -> 動畫 -> GLB
用法:
  blender -b -P blender/iron_warrior.py -- export                   建模、烘動畫、輸出 assets/iron_warrior.glb 與 .blend
  blender -b -P blender/iron_warrior.py -- preview <目錄> [集合]     只算預覽圖（views face fp act check）
外觀可以換：mods/ksante/build_ksante.py 先準備好 LOOK（配色、零件、輸出路徑）再執行這支程式，
骨架、權重、動畫完全共用，所以兩個 GLB 的骨頭階層與動畫名稱必定相同。
"""
import json
import math
import os
import struct
import sys

if 'LOOK' not in globals():
    LOOK = {}
HERE = LOOK.get('here') or os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import rigkit as rk
from rigkit import R, Rig, frame_from, keys, lerp, smoothstep, srgb

ROOT = os.path.dirname(HERE)
OUT = LOOK.get('out') or os.path.join(ROOT, 'assets', 'iron_warrior.glb')
BLEND_OUT = OUT[:-4] + '.blend'
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 配色（sRGB 0-255；中性＝鐵灰與鏽橘）
C = dict(
    SKIN=(196, 150, 120), SKIN_D=(150, 108, 84), HAIR=(58, 60, 66), HAIR_L=(96, 100, 108), EYE=(92, 128, 150),
    TORSO=(62, 68, 78), TORSO_D=(42, 46, 54), STRAP=(48, 42, 40), METAL=(150, 158, 168), METAL_D=(96, 104, 114), TRIM=(188, 116, 62),
    CLOTH=(104, 108, 112), CLOTH_D=(74, 78, 84), BELT=(56, 48, 44), SKIRT=(56, 62, 74), PATTERN=(188, 116, 62), PANTS=(44, 48, 56),
    BOOT=(58, 54, 54), TOE=(84, 90, 98), WRAP=(50, 46, 46), PLATE=(160, 168, 176), PLATE_D=(112, 120, 130), SPIKE=(198, 204, 210), MOUNT=(188, 116, 62), GRIP=(44, 38, 36),
    BLADE=(255, 150, 60), BLADE_L=(255, 226, 170))
C.update(LOOK.get('colors', {}))
GLOW = LOOK.get('glow', (1.0, 0.42, 0.10, 1.0))
KIND = LOOK.get('kind', 'iron')

# ------------------------------------------------------------ 關節位置（左側，公尺）
ARM_A = math.radians(43)
AD = np.array([math.sin(ARM_A), 0.0, -math.cos(ARM_A)])      # 手臂朝下外
AN = np.array([-math.cos(ARM_A), 0.0, -math.sin(ARM_A)])     # 掌心側
AT = np.array([0.0, -1.0, 0.0])                              # 前方
S = np.array([0.238, 0.012, 1.448])
L1, L2 = 0.300, 0.275
E = S + AD * L1
W = E + AD * L2
HIP = np.array([0.108, 0.008, 0.965])
KNEE = np.array([0.138, -0.004, 0.530])
ANK = np.array([0.160, 0.022, 0.105])
SPLAY = math.radians(14)
EYE = Vector((0, -0.135, 1.745))
HS = 1.17                                                     # 手掌放大
KN_A, KN_M, KN_B = 0.0940, 0.0960, 0.0900
J_A, J_M, J_B = 0.142, 0.147, 0.134
V_A, V_M = 0.0306, 0.0104
TH1, TH2 = np.array([0.028, 0.029, 0.005]), np.array([0.058, 0.054, 0.013])


def hand_pt(u, v, w):
    return W + (AD * u + AT * v + AN * w) * HS


def hp(u, v, w):
    """手腕座標（不縮放）：u 沿手臂往前、v 往前方、w 往掌心"""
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

def armor(tree, pts, d, org, right, up, off=0.012, trim=0.80, dome=0.006):
    """沿曲面貼合的厚甲片：外框一色、內面一色。回傳 (V, F, 面分類 0=框 1=面)"""
    dn = Vector(d).normalized()
    r, u, o = Vector(right), Vector(up), Vector(org)
    A = np.asarray(pts, float)
    c = A.mean(0)
    n = len(A)
    V, F, K = [], [], []
    rows = [(1.0, -0.006), (1.0, off), (trim + 0.02, off + 0.001), (trim, off * 0.74), (trim * 0.72, off * 0.74 + dome * 0.6), (trim * 0.46, off * 0.74 + dome), (trim * 0.22, off * 0.74 + dome * 1.2)]
    for k, h in rows:
        for q in c + (A - c) * k:
            p, _ = cast(tree, o + r * q[0] + u * q[1] - dn * 0.5, dn)
            V.append(np.array(p - dn * h))
    p, _ = cast(tree, o + r * c[0] + u * c[1] - dn * 0.5, dn)
    V.append(np.array(p - dn * (off * 0.74 + dome * 1.3)))
    for i in range(len(rows) - 1):
        for j in range(n):
            F.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
            K.append(0 if i < 3 else 1)
    b = (len(rows) - 1) * n
    for j in range(n):
        F.append((b + j, b + (j + 1) % n, len(V) - 1))
        K.append(1)
    V, F2 = face_to(np.array(V), F, -np.array(dn))
    # 側壁要朝外，用中心判斷
    cen = V.mean(0)
    for i, f in enumerate(F[:n]):
        m = V[list(f)].mean(0) - cen
        q = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])
        m = m - np.array(dn) * (m @ np.array(dn))
        F2[i] = tuple(f) if q @ m > 0 else tuple(f[::-1])
    return V, F2, K


def arc_shell(rows, a0, a1, n, th, base=None, dirs=None):
    """繞手臂軸的弧形甲片；rows=[(s, r)]，角度 0＝外側、+90＝前方"""
    base = S if base is None else base
    ax, x, y = dirs or (AD, -AN, AT)
    rings = []
    for s, r in rows:
        out = [base + ax * s + (x * math.cos(a) + y * math.sin(a)) * r for a in np.linspace(math.radians(a0), math.radians(a1), n)]
        inn = [base + ax * s + (x * math.cos(a) + y * math.sin(a)) * (r - th) for a in np.linspace(math.radians(a1), math.radians(a0), n)]
        rings.append(np.array(out + inn))
    return loft(rings)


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
    a = smoothstep(1.02, 1.14, z)
    b = smoothstep(1.17, 1.32, z)
    w = {'hips': 1 - a, 'spine': a * (1 - b), 'chest': a * b}
    cl = 0.70 * smoothstep(0.115, 0.225, np.abs(x)) * smoothstep(1.34, 1.47, z)
    for sd, m in (('_L', x > 0), ('_R', x <= 0)):
        w = mix(w, {'clavicle' + sd: 1.0}, cl * m)
    return mix(w, {'neck': 1.0}, 0.55 * smoothstep(1.50, 1.57, z))


def w_skirt(V):
    x, y, z = V.T
    k = smoothstep(0.0, 0.20, 1.05 - z)
    lr = smoothstep(-0.06, 0.06, x)
    return mix({'hips': np.ones(len(V))}, {'thigh_L': lr, 'thigh_R': 1 - lr}, 0.80 * k)


def w_arm(V):
    s = (V - S) @ AD
    k = 1 - smoothstep(-0.08, 0.02, s)
    e = smoothstep(L1 - 0.06, L1 + 0.06, s)
    h = smoothstep(L1 + L2 - 0.036, L1 + L2 + 0.016, s)
    return {'clavicle_L': k * 0.6, 'upperarm_L': (1 - k * 0.6) * (1 - e), 'forearm_L': e * (1 - h), 'hand_L': e * h}


def w_finger(a, kn, jt):
    def f(V):
        u = (V - W) @ AD / HS
        k1 = smoothstep(kn - 0.010, kn + 0.010, u)
        k2 = smoothstep(jt - 0.010, jt + 0.010, u)
        return {'hand_L': 1 - k1, a + '1_L': k1 * (1 - k2), a + '2_L': k1 * k2}
    return f


def w_leg(V):
    z = V[:, 2]
    t = 1 - smoothstep(0.91, 1.00, z)
    k = 1 - smoothstep(0.460, 0.595, z)
    f = 1 - smoothstep(0.09, 0.15, z)
    return {'hips': 1 - t, 'thigh_L': t * (1 - k), 'shin_L': t * k * (1 - f), 'foot_L': t * k * f}


def w_pelvis(V):
    x, z = V[:, 0], V[:, 2]
    k = 0.6 * (1 - smoothstep(0.85, 0.98, z)) * smoothstep(0.0, 0.10, np.abs(x))
    return {'hips': 1 - k, 'thigh_L': k * (x > 0), 'thigh_R': k * (x <= 0)}


def w_neck(V):
    z = V[:, 2]
    a = smoothstep(1.490, 1.530, z)
    b = smoothstep(1.575, 1.625, z)
    return {'chest': 1 - a, 'neck': a * (1 - b), 'head': a * b}


# ============================================================ I_Body
body = Build('I_Body')
FRONT, BACK = (0, 1, 0), (0, -1, 0)
bare = KIND == 'ksante'
N_T = 32
TORSO = [
    (0.985, 0.166, 0.118, 0.124), (1.050, 0.160, 0.115, 0.118), (1.095, 0.159, 0.115, 0.116), (1.125, 0.160, 0.117, 0.116),
    (1.155, 0.163, 0.119, 0.117), (1.185, 0.168, 0.122, 0.120), (1.215, 0.175, 0.126, 0.124), (1.250, 0.186, 0.132, 0.130),
    (1.285, 0.199, 0.138, 0.137), (1.320, 0.211, 0.144, 0.142), (1.355, 0.220, 0.148, 0.145), (1.390, 0.225, 0.146, 0.146),
    (1.425, 0.224, 0.136, 0.142), (1.458, 0.210, 0.118, 0.132), (1.488, 0.172, 0.100, 0.117), (1.515, 0.124, 0.086, 0.099), (1.540, 0.090, 0.080, 0.086),
]


def muscle(V):
    """胸肌、腹肌、闊背與脊溝（低面數也看得出體塊）"""
    V = np.array(V)
    x, y, z = V.T
    ax = np.abs(x)
    fr = y < -0.02
    bk = y > 0.02
    g = lambda cx, cz, sx, sz: np.exp(-((ax - cx) / sx) ** 2 - ((z - cz) / sz) ** 2)
    d = 0.026 * g(0.090, 1.368, 0.062, 0.050) - 0.014 * np.exp(-(ax / 0.016) ** 2) * smoothstep(1.24, 1.32, z) * (1 - smoothstep(1.44, 1.50, z))
    d = d - 0.010 * np.exp(-((z - 1.305) / 0.014) ** 2) * (ax < 0.17)
    for cz in (1.130, 1.190, 1.250):
        d = d + 0.011 * g(0.042, cz, 0.030, 0.022)
    d = d - 0.006 * np.exp(-(ax / 0.011) ** 2) * (1 - smoothstep(1.24, 1.32, z))
    V[:, 1] = np.where(fr, y - d, V[:, 1])
    b = 0.016 * g(0.110, 1.390, 0.070, 0.070) - 0.014 * np.exp(-(ax / 0.020) ** 2) * smoothstep(1.02, 1.10, z) + 0.008 * g(0.050, 1.17, 0.030, 0.080)
    V[:, 1] = np.where(bk, y + b, V[:, 1])
    return V


TV, TF = tri_sym(*loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.25, 0, yb) for z, hw, yf, yb in TORSO]))
TV = muscle(TV)


def torso_col(i, c):
    if not bare:
        return C['TORSO_D'] if c[2] > 1.49 else C['TORSO']
    x, z = abs(c[0]), c[2]
    return C['SKIN_D'] if c[1] > 0 and x < 0.012 and z < 1.46 else C['SKIN']


body.add((TV, TF), torso_col, w_torso, ao=0.75)
TT = bvh_of((TV, TF))
if bare:      # 胸線、腹線
    arc = lambda t: 0.0030 + 0.0045 * math.sin(math.pi * t)
    body.add(ribbon(TT, [(0.012, 0, 1.322), (0.050, 0, 1.306), (0.100, 0, 1.309), (0.145, 0, 1.336), (0.168, 0, 1.375)], FRONT, arc, 0.0022, 0.016), C['SKIN_D'], w_torso, mirror=True, fix=False, ao=0.5)
    body.add(ribbon(TT, [(0, 0, 1.430), (0, 0, 1.330), (0, 0, 1.160)], FRONT, arc, 0.0022, 0.016), C['SKIN_D'], w_torso, fix=False, ao=0.5)
    for z_, w_ in ((1.222, 0.076), (1.162, 0.070)):
        body.add(ribbon(TT, [(0.006, 0, z_ - 0.004), (w_ * 0.55, 0, z_ + 0.003), (w_, 0, z_ + 0.012)], FRONT, arc, 0.0022, 0.014), C['SKIN_D'], w_torso, mirror=True, fix=False, ao=0.5)
    body.add(ribbon(TT, [(0.088, 0, 1.285), (0.092, 0, 1.220), (0.078, 0, 1.150)], FRONT, arc, 0.0022, 0.016), C['SKIN_D'], w_torso, mirror=True, fix=False, ao=0.5)

# 脖子與斜方肌
NECK = [(1.455, 0.034, 0.128), (1.492, 0.030, 0.104), (1.520, 0.022, 0.086), (1.545, 0.014, 0.075), (1.600, 0.004, 0.074), (1.655, 0.002, 0.072)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 0.98, 14, 2.1) for z, y, r in NECK]), C['SKIN'], w_neck, ao=0.75)

# 腰封布＋寬皮帶
WAIST = lambda z, g: (np.interp(z, [t[0] for t in TORSO], [t[1] for t in TORSO]) + g, np.interp(z, [t[0] for t in TORSO], [t[2] for t in TORSO]) + g, np.interp(z, [t[0] for t in TORSO], [t[3] for t in TORSO]) + g)


def belt_ring(z, g, tilt=0.0):
    hw, yf, yb = WAIST(z, g)
    r = sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 26, 2.2, 0, yb)
    r[:, 2] += tilt * r[:, 0]
    return r


def band(z0, z1, g, col, tilt=0.0, puff=0.006, ao=0.55):
    zs = np.linspace(z0, z1, 4)
    rs = [belt_ring(z0, g - 0.022, tilt)] + [belt_ring(z, g + (puff if 0 < i < 3 else 0), tilt) for i, z in enumerate(zs)] + [belt_ring(z1, g - 0.022, tilt)]
    body.add(loft(rs, False, False), col, w_torso, ao=ao)


band(1.098, 1.150, 0.022, lambda i, c: C['CLOTH'] if (i // 26) % 2 else C['CLOTH_D'], 0.05, 0.008)
band(1.078, 1.128, 0.026, C['CLOTH'], -0.07, 0.007)
band(1.012, 1.096, 0.036, C['BELT'], 0.0, 0.003)
band(0.996, 1.022, 0.036, C['CLOTH'], 0.04, 0.007)
for k in range(12):
    a = 2 * math.pi * (k + 0.5) / 12
    hw, yf, yb = WAIST(1.054, 0.037)
    q = np.array([math.cos(a) * hw * 1.03, -math.sin(a) * (yf if math.sin(a) > 0 else yb) * 1.03, 1.054])
    n = np.array([math.cos(a), -math.sin(a), 0])
    body.add(loft([sring(q + n * o, np.cross(n, (0, 0, 1)), (0, 0, 1), r, r, 6) for o, r in ((-0.012, 0.011), (0.004, 0.011), (0.009, 0.005))]), C['TRIM'], 'hips', ao=0.4)
# 帶扣（偏右）＋垂下的皮帶尾
BK = np.array([-0.055, -WAIST(1.054, 0.037)[1] - 0.006, 1.054])
body.add(loft([sring(BK + (0, o, 0), (1, 0, 0), (0, 0, 1), rx, rz, 8, 3.2, math.pi / 8) for o, rx, rz in ((0.02, 0.034, 0.040), (-0.004, 0.034, 0.040), (-0.012, 0.026, 0.032))]), C['TRIM'], 'hips', ao=0.4)
w_flapF = lambda P: {'hips': 1 - smoothstep(0.0, 0.14, 1.03 - P[:, 2]), 'flapF': smoothstep(0.0, 0.14, 1.03 - P[:, 2])}
w_flapB = lambda P: {'hips': 1 - smoothstep(0.0, 0.14, 1.03 - P[:, 2]), 'flapB': smoothstep(0.0, 0.14, 1.03 - P[:, 2])}

# 裙甲：寬片＋金邊＋毛邊布
N_K = 32
KZ_ = [0.70, 0.80, 0.90, 0.98, 1.06]
K_HW, K_YF, K_YB = [0.262, 0.250, 0.230, 0.208, 0.190], [0.196, 0.188, 0.176, 0.160, 0.142], [0.206, 0.198, 0.184, 0.166, 0.148]
SK_Z = 0.775 if bare else 0.830


def skirt_pt(j, z, g=0.0):
    a = 2 * math.pi * j / N_K
    f = [np.interp(z, KZ_, k) + g for k in (K_HW, K_YF, K_YB)]
    c, s = math.cos(a), math.sin(a)
    p = 2 / 2.2
    return np.array([np.sign(c) * abs(c) ** p * f[0], -np.sign(s) * abs(s) ** p * (f[1] if s > 0 else f[2]), z])


def skirt_layer(z0, z1, g, col, edge, jag=0.0, seed=1):
    rg = np.random.default_rng(seed)
    dz = [(jag * (0.35 + 0.65 * rg.random()) if j % 2 else 0) - (0.022 if j % 4 == 0 else 0) * (jag == 0) for j in range(N_K)]
    rows = []
    for u, gg in ((0, 0), (0.45, 0), (0.86, 0.001), (1.0, 0.004), (1.0, -0.006), (0.5, -0.010)):
        rows.append(np.array([skirt_pt(j, z0 + (z1 + dz[j] - z0) * u, g + gg) for j in range(N_K)]))
    body.add(loft(rows, False, False), lambda i, c: edge if i // N_K in (2, 3) else (col if i // N_K < 2 else C['CLOTH_D']), w_skirt, ao=0.6)


if bare:
    skirt_layer(1.02, SK_Z - 0.045, -0.006, C['CLOTH'], C['CLOTH'], 0.050, 3)
    skirt_layer(1.03, SK_Z + 0.045, 0.008, C['SKIRT'], C['TRIM'])
    skirt_layer(1.04, SK_Z + 0.150, 0.022, C['STRAP'], C['TRIM'])
else:
    skirt_layer(1.03, SK_Z, 0.004, C['SKIRT'], C['TRIM'])
    skirt_layer(1.04, SK_Z + 0.110, 0.018, C['METAL_D'], C['METAL'])


# 前後長布：人字紋
def flap(y0, sg, z1, hw, wf):
    nx, nz = 8, 18
    P, F, col = [], [], []
    for i in range(nz + 1):
        z = lerp(1.035, z1, i / nz)
        for j in range(nx + 1):
            x = lerp(-hw, hw, j / nx) * (1 + 0.10 * i / nz)
            tip = -0.055 * (1 - abs(x) / hw) * smoothstep(0.7, 1.0, i / nz)
            f = np.interp(z, KZ_, K_YF if sg < 0 else K_YB)
            vee = 0.42 * abs(x) * smoothstep(0.0, 0.12, i / nz) * (1 - smoothstep(0.72, 0.92, i / nz))
            P.append((x, sg * (f + y0 - 0.10 * (abs(x) / 0.25) ** 2), z + tip + vee))
    for i in range(nz):
        for j in range(nx):
            a = i * (nx + 1) + j
            F.append((a, a + 1, a + nx + 2, a + nx + 1))
            jj = abs(j + 0.5 - nx / 2)
            edge = jj > nx / 2 - 1
            hem = i >= nz - 3
            chev = i % 3 == 1 and i > 1
            col.append(C['CLOTH'] if hem and bare else C['TRIM'] if edge or (hem and not bare) else C['PATTERN'] if chev else C['SKIRT'])
    P = np.array(P)
    Q = P + (0, -sg * 0.012, 0)
    n = len(P)
    P2, F1 = face_to(P, F, (0, sg, 0))
    F2 = [tuple(i + n for i in f[::-1]) for f in F1]
    V = np.concatenate([P2, Q])
    rim = [i for i in range(nx)] and ([(i, i + 1) for i in range(nx)] + [((i + 1) * (nx + 1) - 1, (i + 2) * (nx + 1) - 1) for i in range(nz)] +
                                      [(nz * (nx + 1) + j + 1, nz * (nx + 1) + j) for j in range(nx)][::-1] + [((i + 1) * (nx + 1), i * (nx + 1)) for i in range(nz)][::-1])
    cen = V.mean(0)
    F3 = []
    for a, b in rim:
        f = (a, b, b + n, a + n)
        q = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])
        F3.append(f if q @ ((V[a] + V[b]) / 2 - cen) > 0 else f[::-1])
    cols = col + [C['CLOTH_D']] * len(F2) + [C['CLOTH'] if bare else C['TRIM']] * len(F3)
    body.add((V, F1 + F2 + F3), lambda i, c: cols[i], wf, fix=False, ao=0.45)


flap(0.036, -1, 0.66 if bare else 0.72, 0.088, w_flapF)
flap(0.036, 1, 0.70 if bare else 0.76, 0.105, w_flapB)
body.add(tube([BK + (0, -0.004, -0.02), BK + (-0.006, -0.012, -0.13), BK + (-0.010, -0.004, -0.27)], (0.018, 0.018, 0.015), 4, up=(0, 1, 0), flat=0.30, ph=math.pi / 4), C['BELT'], w_flapF, ao=0.4)

PELV = [(1.02, 0.158, 0.110, 0.116), (0.970, 0.174, 0.116, 0.128), (0.920, 0.176, 0.114, 0.130),
        (0.875, 0.150, 0.104, 0.120), (0.840, 0.096, 0.080, 0.096), (0.820, 0.044, 0.050, 0.060)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 14, 2.4, 0, yb) for z, hw, yf, yb in PELV]), C['PANTS'], w_pelvis, ao=0.35)

# 寬褲
N_L = 14
LEG = [(1.000, 0.082, 0.098), (0.945, 0.100, 0.112), (0.860, 0.106, 0.116), (0.745, 0.103, 0.111), (0.660, 0.100, 0.107),
       (0.600, 0.100, 0.107), (0.550, 0.104, 0.111), (0.505, 0.100, 0.106), (0.468, 0.086, 0.092), (0.40, 0.07, 0.076)]


def leg_c(z):
    zz = [ANK[2], KNEE[2], HIP[2]]
    return np.array([np.interp(z, zz, [ANK[0], KNEE[0], HIP[0]]), np.interp(z, zz, [ANK[1], KNEE[1], HIP[1]]), z])


def leg_ring(z, rx, ry, n=N_L, p=2.15):
    return sring(leg_c(z), (1, 0, 0), (0, -1, 0), rx, ry, n, p)


body.add(tri_sym(*loft([leg_ring(*r) for r in LEG])), C['PANTS'], w_leg, mirror=True, ao=0.55)
# 皮靴筒（反摺口）
BT = [(0.505, 0.090, 0.096), (0.512, 0.106, 0.112), (0.470, 0.110, 0.116), (0.440, 0.105, 0.111), (0.436, 0.094, 0.100), (0.380, 0.090, 0.098),
      (0.300, 0.080, 0.088), (0.220, 0.069, 0.076), (0.150, 0.064, 0.070), (0.100, 0.066, 0.072)]
bt = tri_sym(*loft([leg_ring(*r) for r in BT], False, True))
body.add(bt, lambda i, c: C['STRAP'] if i // (N_L * 2) < 4 else C['BOOT'], w_leg, mirror=True, ao=0.5)
for z in (0.345, 0.265, 0.185):
    rx, ry = [np.interp(z, [0.150, 0.220, 0.300, 0.380], k) for k in ([0.064, 0.069, 0.080, 0.090], [0.070, 0.076, 0.088, 0.098])]
    body.add(loft([leg_ring(z + d, rx + g, ry + g) for d, g in ((-0.013, 0.0), (-0.011, 0.006), (0.011, 0.007), (0.013, 0.0))], False, False), C['STRAP'], w_leg, mirror=True, ao=0.45)
LT = bvh_of(bt)
KC = leg_c(0.47)


def plate(b, tree, pts, d, org, right, up, wf, off=0.014, trim=0.80, dome=0.006, mirror=True, a='TRIM', f='METAL', ao=0.45):
    V, F, K = armor(tree, pts, d, org, right, up, off, trim, dome)
    b.add((V, F), lambda i, c: C[a] if K[i] == 0 else C[f], wf, mirror=mirror, fix=False, ao=ao)


w_shin = 'shin_L'
FD = np.array([-math.sin(SPLAY) * -1 * 0.35, 1.0, 0.0])      # 小腿甲略往外
FD /= np.linalg.norm(FD)
RT = np.array([FD[1], -FD[0], 0])
plate(body, LT, [(-0.070, -0.02), (-0.058, 0.055), (0, 0.080), (0.058, 0.055), (0.070, -0.02), (0.034, -0.075), (0, -0.090), (-0.034, -0.075)],
      FD, leg_c(0.470), RT, (0, 0, 1), w_shin, 0.022, 0.78, 0.010)
plate(body, LT, [(-0.050, 0.085), (0, 0.055), (0.050, 0.085), (0.056, 0.0), (0.040, -0.085), (0, -0.115), (-0.040, -0.085), (-0.056, 0.0)],
      FD, leg_c(0.285), RT, (0, 0, 1), w_shin, 0.015, 0.80, 0.008)

ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())


def foot(P):
    return np.asarray(P) @ ZS.T + (ANK[0], ANK[1], 0)


SHOE_S = [(0.092, 0.026, 0.028, 0.090), (0.076, 0.046, 0.022, 0.112), (0.044, 0.054, 0.020, 0.122),
          (0.002, 0.056, 0.020, 0.122), (-0.036, 0.057, 0.019, 0.110), (-0.070, 0.060, 0.017, 0.098),
          (-0.106, 0.064, 0.016, 0.088), (-0.146, 0.064, 0.016, 0.080), (-0.182, 0.056, 0.016, 0.070),
          (-0.208, 0.042, 0.018, 0.058), (-0.222, 0.022, 0.022, 0.046)]


def shoe():
    V, F = loft([sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, 10, 2.6) for y, hw, z0, z1 in SHOE_S])
    return foot(V), F


def sole():
    rs = []
    for z, g in ((0.0, 0.001), (0.014, 0.006), (0.030, 0.004)):
        side = [(hw + g, y) for y, hw, *_ in SHOE_S]
        rs.append([(x, y, z) for x, y in [(0, 0.104 + g)] + side + [(0, -0.236 - g)] + [(-x, y) for x, y in side[::-1]]])
    V, F = loft(rs)
    return foot(V), F


body.add(shoe(), lambda i, c: C['TOE'] if i // 10 >= 6 else C['BOOT'], 'foot_L', mirror=True, ao=0.45)
body.add(sole(), C['TORSO_D'] if not bare else C['HAIR_L'], 'foot_L', mirror=True, ao=0.45)
ST = bvh_of(shoe())
plate(body, ST, [(-0.040, -0.040), (-0.046, 0.030), (0, 0.055), (0.046, 0.030), (0.040, -0.040), (0, -0.058)],
      (0, 0, -1), foot([(0, -0.075, 0)])[0], tuple(ZS @ (1, 0, 0)), tuple(ZS @ (0, -1, 0)), 'foot_L', 0.012, 0.76, 0.004)

# ============================================================ I_Arms
arms_b = Build('I_Arms')


def arm_ring(s, rx, ry=None, n=14, p=2.0, o=(0, 0)):
    return sring(S + AD * s - AN * o[0] + AT * o[1], AT, AN, rx, ry or rx, n, p)


ARM = [(-0.085, 0.030, 0.034, 0, 0), (-0.062, 0.060, 0.056, 0, 0), (-0.028, 0.080, 0.072, 0.004, 0), (0.018, 0.089, 0.082, 0.010, 0), (0.065, 0.088, 0.083, 0.010, 0),
       (0.110, 0.079, 0.076, 0.004, 0), (0.155, 0.075, 0.072, -0.004, 0.006), (0.200, 0.074, 0.071, -0.006, 0.006), (0.245, 0.064, 0.064, -0.003, 0.002),
       (0.290, 0.055, 0.057, 0, 0), (0.330, 0.060, 0.062, 0.003, 0), (0.375, 0.064, 0.064, 0.004, 0), (0.430, 0.056, 0.057, 0.002, 0), (0.490, 0.046, 0.047, 0, 0), (0.545, 0.040, 0.041, 0, 0), (0.575, 0.040, 0.036, 0, 0)]
av, af = tri_sym(*loft([arm_ring(s, rx, ry, 14, 2.0, (o, v)) for s, rx, ry, o, v in ARM]))
arms_b.add((av, af), lambda i, c: C['SKIN'] if bare or (c - S) @ AD > 0.215 else C['TORSO'], w_arm, mirror=True, ao=0.65)
AT_ = bvh_of((av, af))


def pring(u, v0, v1, th, w0=0.0, n=12, p=2.7):
    return sring(hand_pt(u, (v0 + v1) / 2, w0), AT, AN, (v1 - v0) / 2 * HS, th / 2 * HS, n, p)


PALM = [(-0.034, -0.0240, 0.0240, 0.038, 0), (-0.013, -0.0250, 0.0250, 0.037, 0), (0.011, -0.0290, 0.0295, 0.035, 0.001), (0.037, -0.0365, 0.0375, 0.035, 0.001),
        (0.061, -0.0400, 0.0400, 0.032, 0), (0.080, -0.0402, 0.0402, 0.026, -0.002), (0.092, -0.0375, 0.0375, 0.017, -0.004)]
arms_b.add(loft([pring(*r) for r in PALM]), C['WRAP'], w_arm, mirror=True, ao=0.6)


def finger(v, vt, r, kn, jt, tip, wf, w0=-0.004):
    rows = [(kn - 0.019, r * 1.05), (kn - 0.002, r * 1.22), (kn + 0.015, r * 1.12), (kn + 0.022, r * 1.0),
            (jt - 0.008, r * 0.99), (jt, r * 1.06), (jt + 0.009, r * 0.97), (tip - 0.014, r * 0.90), (tip - 0.004, r * 0.66), (tip, r * 0.28)]
    arms_b.add(loft([sring(hand_pt(u, v + (vt - v) * max(0.0, (u - kn) / (tip - kn)), w0 + 0.002 * max(0.0, (u - kn) / (tip - kn))), AT, AN, q * HS, q * HS, 6, ph=0.3) for u, q in rows]),
               lambda i, c: C['WRAP'] if i < 18 else C['SKIN'], wf, mirror=True, ao=0.6)


finger(V_A, 0.0285, 0.0108, KN_A, J_A, 0.190, w_finger('fingerA', KN_A, J_A))
finger(V_M, 0.0085, 0.0111, KN_M, J_M, 0.200, w_finger('fingerM', KN_M, J_M))
finger(-0.0104, -0.0117, 0.0106, KN_B, J_B, 0.187, w_finger('fingerB', KN_B, J_B))
finger(-0.0310, -0.0320, 0.0094, KN_B, J_B, 0.165, w_finger('fingerB', KN_B, J_B))


def thumb():
    a, b = hand_pt(*TH1), hand_pt(*TH2)
    ln = np.linalg.norm(b - a)
    d = (b - a) / ln
    s = np.cross(d, AN)
    s /= np.linalg.norm(s)
    n = np.cross(s, d)
    rows = [(-0.017, 0.0140), (0.0, 0.0162), (0.017, 0.0148), (ln - 0.007, 0.0128), (ln, 0.0130), (ln + 0.013, 0.0122), (ln + 0.028, 0.0106), (ln + 0.038, 0.0074), (ln + 0.043, 0.0032)]

    def wt(P):
        u = (P - a) @ d
        k1 = smoothstep(-0.012, 0.010, u)
        k2 = smoothstep(ln - 0.010, ln + 0.010, u)
        return {'hand_L': 1 - k1, 'thumb1_L': k1 * (1 - k2), 'thumb2_L': k1 * k2}
    arms_b.add(loft([sring(a + d * u, s, n, r * HS, r * HS, 7) for u, r in rows]), lambda i, c: C['WRAP'] if i < 21 else C['SKIN'], wt, mirror=True, ao=0.6)


thumb()

# 前臂：皮革纏帶＋大護腕甲
wr = []
for s0 in (0.335, 0.375, 0.415, 0.455, 0.495, 0.535):
    r = np.interp(s0, [q[0] for q in ARM], [q[1] for q in ARM])
    arms_b.add(loft([arm_ring(s0 + d, r + g) for d, g in ((-0.022, 0.001), (-0.018, 0.007), (0.016, 0.006), (0.020, 0.001))], False, False), C['STRAP'], w_arm, mirror=True, ao=0.5)
for rows, a0, a1, col in (([(0.300, 0.088), (0.330, 0.094), (0.430, 0.080), (0.535, 0.066), (0.552, 0.070)], -82, 82, 'TRIM'),
                          ([(0.322, 0.098), (0.430, 0.085), (0.528, 0.072)], -62, 62, 'PLATE')):
    arms_b.add(arc_shell(rows, a0, a1, 9, 0.010), C[col], lambda V: {'forearm_L': np.ones(len(V))}, mirror=True, ao=0.45)
for v in (-0.030, 0.030):
    q = S + AD * 0.350 - AN * 0.092 + AT * v
    arms_b.add(loft([sring(q - AN * o, AT, AD, r, r, 6) for o, r in ((-0.01, 0.009), (0.004, 0.009), (0.009, 0.004))]), C['TRIM'], 'forearm_L', mirror=True, ao=0.4)

# ============================================================ I_Tonfa / I_Shield / I_Blade：恩托浮
tonfa_b, shield_b, blade_b = Build('I_Tonfa'), Build('I_Shield'), Build('I_Blade')
TN = 'tonfa_L'
UC, UL = 0.115, 0.470                  # 沿前臂的中心與半長
GR = np.array([0.108, 0.0, 0.034])     # 握把中心
inner = lambda t: -(0.112 - (0.060 if t > 0 else 0.004) * t * t)
outer = lambda t: -(0.250 - (0.170 if t > 0 else 0.108) * t * t)
halfv = lambda t: 0.122 * max(0.0, 1 - abs(t) ** 2.2) ** 0.62 + 0.006

tonfa_b.add(tube([hp(GR[0], v, GR[2]) for v in (-0.092, -0.03, 0.03, 0.092)], 0.0165, 8), C['GRIP'], TN, mirror=True, ao=0.4)
for k in range(5):
    v = lerp(-0.058, 0.058, k / 4)
    tonfa_b.add(tube([hp(GR[0], v - 0.005, GR[2]), hp(GR[0], v + 0.005, GR[2])], 0.0188, 8), C['STRAP'], TN, mirror=True, ao=0.4)
for sg in (1, -1):
    tonfa_b.add(tube([hp(GR[0], sg * 0.092, GR[2] + 0.022), hp(GR[0], sg * 0.096, -0.02), hp(GR[0], sg * 0.076, -0.118)], (0.019, 0.017, 0.022), 6, up=tuple(AD)), C['MOUNT'], TN, mirror=True, ao=0.4)
rs = []
for u, hv, w0, w1 in ((-0.215, 0.018, -0.108, -0.126), (-0.15, 0.052, -0.096, -0.135), (0.0, 0.070, -0.092, -0.14), (0.108, 0.082, -0.090, -0.14), (0.22, 0.070, -0.090, -0.14), (0.35, 0.050, -0.082, -0.130), (0.42, 0.016, -0.074, -0.11)):
    rs.append(sring(hp(u, 0, (w0 + w1) / 2), AT, AN, hv, abs(w1 - w0) / 2, 8, 3.0, math.pi / 8))
tonfa_b.add(loft(rs), C['MOUNT'], TN, mirror=True, ao=0.4)


def sh_ring(t, k=1.0, lift=0.0, n=12):
    wi, wo = inner(t), outer(t) - lift
    r = sring(hp(UC + UL * t, 0, (wi + wo) / 2), AT, AN, halfv(t) * k, abs(wo - wi) / 2 * (0.94 + 0.06 * k), n, 2.0, math.pi / n)
    return r


SEG = [(-1.0, -0.52), (-0.60, -0.10), (-0.18, 0.34), (0.26, 0.70)]
for i, (a, b) in enumerate(SEG):
    ts = np.linspace(a, b, 5)
    rs = [sh_ring(t, lerp(0.92, 1.07, j / 4), lerp(-0.006, 0.014, j / 4)) for j, t in enumerate(ts)] + [sh_ring(b, 0.86, -0.012)]
    shield_b.add(loft(rs), (lambda i: lambda f, c: C['PLATE_D'] if f // 12 >= 3 and f // 12 < 5 else C['PLATE'])(i), TN, mirror=True, ao=0.5)
rs = [sh_ring(t, 0.95) for t in (0.62, 0.78, 0.90, 0.97)]
hv, hf = loft(rs, True, False)
tip = hp(UC + UL * 1.12, 0, -0.030)
hv = np.concatenate([hv, [tip]])
hf += [(36 + j, 36 + (j + 1) % 12, len(hv) - 1) for j in range(12)]
shield_b.add((hv, hf), C['SPIKE'], TN, mirror=True, ao=0.5)
SPK = [(-0.62, 0.05, 0.085, 0.030), (-0.30, -0.055, 0.115, 0.038), (-0.02, 0.050, 0.135, 0.042), (0.30, -0.040, 0.105, 0.034), (0.52, 0.030, 0.075, 0.026)]
if KIND != 'ksante':
    SPK = [(-0.30, 0.0, 0.050, 0.032), (0.05, 0.0, 0.060, 0.036), (0.40, 0.0, 0.050, 0.030)]
for t, v, ln, r in SPK:
    o = hp(UC + UL * t, v, outer(t) * 0.86)
    V, F, tv = spike(o, -AN * 0.92 + AT * (v * 4) + AD * 0.22, ln + 0.035, r, r, AD * (0.045 if bare else 0.0), 7)
    shield_b.add((V, F), None, TN, mirror=True, vcol=[np.array(C['PLATE_D']) * (1 - k) + np.array(C['SPIKE']) * k for k in tv], ao=0.45)

# 全盛：碎甲後露出的能量刃
rs, vc = [], []
for t in np.linspace(-1.06, 1.0, 15):
    k = 1 - min(1, abs(t)) ** 2.4
    wi = inner(min(1, max(-1, t))) + 0.014 * (1 - k)
    wo = wi - 0.150 * max(0.02, k) ** 0.8
    c = [hp(UC + 0.02 + UL * 1.16 * t, v, w) for v, w in ((0, wi), (0.020 * k + 0.002, lerp(wi, wo, 0.42)), (0, wo), (-0.020 * k - 0.002, lerp(wi, wo, 0.42)))]
    rs.append(np.array(c))
    vc += [C['BLADE'], C['BLADE'], C['BLADE_L'], C['BLADE']]
blade_b.add(loft(rs), None, TN, mirror=True, vcol=vc, smooth=False)
for t, ln in ((-0.45, 0.07), (0.05, 0.085), (0.45, 0.065)):      # 外緣的倒刺
    V, F, tv = spike(hp(UC + UL * t, 0, inner(t) - 0.120), -AN * 0.75 + AD * 0.6, ln + 0.05, 0.016, 0.034, None, 4)
    blade_b.add((V, F), None, TN, mirror=True, vcol=[C['BLADE_L'] if k > 0.9 else C['BLADE'] for k in tv], smooth=False)

# ============================================================ I_Head
head = Build('I_Head')
CHIN = 1.492
H_SC = np.array([1.075, 1.050, 1.025])


def head_xf(V):
    V = np.array(V, float)
    V[..., 2] = np.where(V[..., 2] < 1.60, 1.60 - (1.60 - V[..., 2]) * 0.95, V[..., 2])
    return (V - (0, 0, CHIN)) * H_SC + (0, -0.004, 1.590)


head.xf = head_xf
N_H = 24
HEAD = [
    (1.490, 0.028, 0.092, -0.044, 2.2), (1.496, 0.044, 0.1055, -0.028, 2.4), (1.510, 0.058, 0.1105, -0.008, 2.5),
    (1.524, 0.066, 0.1105, 0.018, 2.5), (1.538, 0.0725, 0.1080, 0.044, 2.5), (1.553, 0.0780, 0.1085, 0.066, 2.45),
    (1.580, 0.0840, 0.1055, 0.088, 2.4), (1.608, 0.0880, 0.1030, 0.100, 2.35), (1.636, 0.0905, 0.1005, 0.106, 2.35),
    (1.660, 0.0920, 0.1050, 0.109, 2.35), (1.684, 0.0890, 0.0995, 0.107, 2.3), (1.704, 0.081, 0.088, 0.099, 2.3),
    (1.722, 0.063, 0.068, 0.078, 2.2), (1.733, 0.036, 0.040, 0.046, 2.0),
]


def hring(z, hw, yf, yb, p, n=N_H, g=0.0):
    a = 2 * np.pi * np.arange(n) / n
    ca, sa = np.cos(a), np.sin(a)
    x = np.sign(ca) * np.abs(ca) ** (2 / p) * (hw + g)
    yc = max(0.0, -yb)
    f = np.abs(sa) ** (2 / p)
    y = np.where(sa >= 0, -yc - f * (yf + g - yc), -yc + f * (yb + g + yc))
    return np.stack([x, y, np.full(n, z)], 1)


HV, HF = loft([hring(*r) for r in HEAD])
head.add((HV, HF), C['SKIN'], 'head', ao=0.75)
FT = bvh_of((HV, HF))

nz = np.array([
    (0, -0.100, 1.648), (0, -0.1125, 1.622), (0, -0.1290, 1.594), (0, -0.121, 1.585), (0, -0.100, 1.581),
    (0.0075, -0.098, 1.638), (0.0125, -0.100, 1.616), (0.0155, -0.116, 1.592), (0.0205, -0.100, 1.589),
    (-0.0075, -0.098, 1.638), (-0.0125, -0.100, 1.616), (-0.0155, -0.116, 1.592), (-0.0205, -0.100, 1.589),
])
nf = [(0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 7), (3, 4, 8, 7), (6, 7, 8)]
nf += [tuple({5: 9, 6: 10, 7: 11, 8: 12}.get(i, i) for i in f)[::-1] for f in nf]
nf = face_to(nz, nf, (0, -1, 0))[1]
head.add((nz, nf), C['SKIN'], 'head', fix=False, ao=0.35)


def fdecal(pts, off, col, mirror=False):
    head.add(decal(FT, pts, [tuple(range(len(pts)))], FRONT, off, 0.02, 0.02), col, 'head', mirror=mirror, fix=False, ao=0.25)


def circ(cx, cz, rx, rz, n, top=9.0):
    return [(cx + rx * math.cos(a), cz + min(top, rz * math.sin(a))) for a in np.linspace(0, 2 * math.pi, n + 1)[:-1]]


EX, EZ = 0.0385, 1.6365
fdecal([(EX + x, EZ + z) for x, z in ((-0.0165, -0.0038), (-0.010, 0.0018), (0.002, 0.0038), (0.012, 0.0036),
                                       (0.0180, 0.0014), (0.011, -0.0046), (-0.002, -0.0060), (-0.012, -0.0054))],
       0.0010, (238, 234, 226), mirror=True)
fdecal(circ(EX, EZ - 0.0008, 0.0060, 0.0060, 10, 0.0040), 0.0016, C['EYE'], mirror=True)
fdecal(circ(EX, EZ - 0.0008, 0.0026, 0.0028, 8), 0.0022, (16, 12, 12), mirror=True)
head.add(ribbon(FT, [(EX - 0.0185, 0, EZ - 0.0034), (EX - 0.009, 0, EZ + 0.0026), (EX + 0.003, 0, EZ + 0.0044), (EX + 0.020, 0, EZ + 0.0016)],
                FRONT, lambda t: 0.0024 + 0.0018 * math.sin(math.pi * t), 0.0026, 0.018, False), (24, 18, 16), 'head', mirror=True, fix=False, ao=0.2)
head.add(ribbon(FT, [(EX - 0.0230, 0, 1.6490), (EX - 0.004, 0, 1.6545), (EX + 0.012, 0, 1.6570), (EX + 0.028, 0, 1.6510)],
                FRONT, lambda t: 0.0105 - 0.0045 * t ** 2, 0.0042, 0.012, False), C['HAIR'], 'head', mirror=True, fix=False, ao=0.2)
head.add(ribbon(FT, [(-0.027, 0, 1.549), (-0.009, 0, 1.5515), (0.009, 0, 1.5515), (0.027, 0, 1.549)],
                FRONT, lambda t: 0.004 + 0.006 * math.sin(math.pi * t), 0.0040, 0.012, False), C['SKIN_D'], 'head', fix=False, ao=0.3)

EC = np.array([0.0900, 0.014, 1.614])
e_out = np.array([0.94, 0.30, 0.0]); e_out /= np.linalg.norm(e_out)
e_y = np.array([-0.30, 0.94, 0.0]); e_y /= np.linalg.norm(e_y)
e_z = np.array([0.0, 0.14, 0.99])


def ear_ring(o, ry, rz):
    a = 2 * np.pi * np.arange(10) / 10
    k = 1 - 0.25 * np.clip(-np.sin(a), 0, 1)
    return EC + e_out * o + (np.cos(a) * ry * k)[:, None] * e_y + (np.sin(a) * rz)[:, None] * e_z


head.add(loft([ear_ring(-0.010, 0.011, 0.020), ear_ring(0.008, 0.015, 0.026), ear_ring(0.012, 0.011, 0.020), ear_ring(0.005, 0.006, 0.012)]),
         C['SKIN'], 'head', mirror=True, ao=0.6)

N_R = 28
HL = np.array([(0, 1.690), (24, 1.689), (42, 1.680), (56, 1.660), (70, 1.640), (88, 1.640), (108, 1.636), (132, 1.590), (156, 1.566), (180, 1.560)])
adeg = lambda a: abs((math.degrees(a) + 180) % 360 - 180)


def hair_pt(z, a, grow=0.0):
    H = np.array([r[:4] for r in HEAD])
    hw, yf, yb = [np.interp(z, H[:, 0], H[:, k]) + grow for k in (1, 2, 3)]
    c, s = math.sin(a), math.cos(a)
    p = 2.35
    return np.array([np.sign(c) * abs(c) ** (2 / p) * hw, -(abs(s) ** (2 / p)) * yf if s > 0 else abs(s) ** (2 / p) * yb, z])


def hair_shell(line, g0, g1, col0, col1, top=1.728, up=0.012):
    """貼頭皮的髮層：下緣沿 line，顏色由 col0 漸到 col1"""
    cols = [2 * math.pi * j / N_R for j in range(N_R)]
    rows, vc = [], []
    for u in (-1, 0, 0.35, 0.7, 1.0):
        k = max(0, u)
        rows.append(np.array([hair_pt(lerp(line(adeg(a)), top, k), a, -0.010 if u < 0 else lerp(g0, g1, k)) for a in cols]))
        vc += [np.array(col0) * (1 - k) + np.array(col1) * k] * N_R
    V, F = loft(rows, False, False)
    ti = len(V)
    V = np.concatenate([V, [(0.0, 0.0, 1.733 + up)]])
    vc.append(col1)
    b0 = (len(rows) - 1) * N_R
    F += [(b0 + j, b0 + (j + 1) % N_R, ti) for j in range(N_R)]
    head.add((V, F), None, 'head', vcol=vc, ao=0.55)
    return V, F


hairline = lambda d: np.interp(d, HL[:, 0], HL[:, 1])
if 'dress' in LOOK:
    LOOK['dress'](globals())
else:
    # 中性：鐵盔＋額帶＋胸甲＋雙肩甲
    hair_shell(lambda d: hairline(d) + 0.0, 0.010, 0.016, C['METAL_D'], C['METAL'], 1.724, 0.020)
    for g, z0, z1, c in ((0.017, 1.672, 1.690, 'TRIM'),):
        head.add(loft([hring(z, *[np.interp(z, [h[0] for h in HEAD], [h[i] for h in HEAD]) for i in (1, 2, 3)], 2.35, 28, q) for z, q in ((z0, g - 0.012), (z0, g), (z1, g), (z1, g - 0.012))], False, False), C[c], 'head', ao=0.5)
    head.add(ribbon(bvh_of(loft([hring(*r, g=0.012) for r in HEAD])), [(0, 0, 1.690), (0, 0, 1.725)], FRONT, 0.022, 0.012, 0.02, False), C['TRIM'], 'head', fix=False, ao=0.4)
    for pts, bb, dd in (([(-0.150, 0.075), (-0.060, 0.095), (0, 0.080), (0.060, 0.095), (0.150, 0.075), (0.165, -0.010), (0.110, -0.075), (0, -0.105), (-0.110, -0.075), (-0.165, -0.010)], FRONT, 1),
                        ([(-0.150, 0.075), (0, 0.090), (0.150, 0.075), (0.160, -0.020), (0.090, -0.095), (0, -0.115), (-0.090, -0.095), (-0.160, -0.020)], BACK, -1)):
        plate(body, TT, pts, bb, (0, 0, 1.365), (dd, 0, 0), (0, 0, 1), w_torso, 0.026, 0.86, 0.004, mirror=False, ao=0.5)
    w_pd = lambda V: {'clavicle_L': 0.45, 'upperarm_L': 0.55}
    for rows, c in (([(-0.055, 0.116), (0.0, 0.126), (0.050, 0.122)], 'METAL'), ([(0.030, 0.112), (0.085, 0.116), (0.125, 0.106)], 'METAL_D')):
        body.add(arc_shell(rows, -96, 96, 11, 0.012), C[c], w_pd, mirror=True, ao=0.45)
        s1, r1 = rows[-1]
        body.add(arc_shell([(s1 - 0.012, r1 + 0.005), (s1 + 0.006, r1 + 0.004)], -98, 98, 11, 0.016), C['TRIM'], w_pd, mirror=True, ao=0.45)

# ------------------------------------------------------------ 建立物件與 AO
mat = rk.material('IronMat', rough=0.72, vcol=True)
mat_metal = rk.material('IronPlate', rough=0.55, vcol=True)
mat_blade = rk.material('IronBlade', rough=0.30, vcol=True, emission=GLOW)
OBS = {}
for b, ang, m in ((body, 42, mat), (head, 44, mat), (arms_b, 50, mat), (tonfa_b, 40, mat_metal), (shield_b, 36, mat_metal), (blade_b, 30, mat_blade)):
    OBS[b.name] = b.finish(m, ang)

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

bake_ao([body, head, arms_b], 0.13, 0.24)
bake_ao([tonfa_b, shield_b], 0.10, 0.40)
blade_b.paint(OBS['I_Blade'], np.ones(len(OBS['I_Blade'].data.vertices)))
NAMES_ = ('I_Body', 'I_Head', 'I_Arms', 'I_Tonfa', 'I_Shield', 'I_Blade')
MESH = [OBS[n] for n in NAMES_]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, 'TOTAL', sum(TRIS.values()))

# ============================================================ 骨架
PALM_P = (0.070, 0.0, 0.040)
bones = [
    ('root', (0, 0, 0), (0, 0, 0.2), None),
    ('hips', (0, 0.008, 0.975), (0, 0.008, 1.09), 'root'),
    ('spine', (0, 0.008, 1.09), (0, 0.006, 1.23), 'hips'),
    ('chest', (0, 0.006, 1.23), (0, 0.012, 1.49), 'spine'),
    ('neck', (0, 0.012, 1.505), (0, 0.004, 1.600), 'chest'),
    ('head', (0, 0.004, 1.600), (0, 0, 1.86), 'neck'),
    ('eye', EYE, EYE + Vector((0, -0.08, 0)), 'head'),
    ('flapF', (0, -0.18, 1.03), (0, -0.20, 0.72), 'hips'),
    ('flapB', (0, 0.18, 1.03), (0, 0.20, 0.72), 'hips'),
]
for side, sg in (('_L', 1), ('_R', -1)):
    f = lambda p: (float(p[0]) * sg, float(p[1]), float(p[2]))
    bones += [
        ('clavicle' + side, f((0.035, 0.004, 1.475)), f(S), 'chest'),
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
        ('tonfa' + side, f(hp(*GR)), f(hp(GR[0] + 0.12, 0, GR[2])), 'hand' + side),
        ('tip' + side, f(hp(UC + UL, 0, -0.06)), f(hp(UC + UL + 0.08, 0, -0.06)), 'tonfa' + side),
        ('thigh' + side, f(HIP), f(KNEE), 'hips'),
        ('shin' + side, f(KNEE), f(ANK), 'thigh' + side),
        ('foot' + side, f(ANK), f(foot([(0, -0.14, 0.03)])[0]), 'shin' + side),
    ]
bones += [('palm', f(hand_pt(*PALM_P)), f(hand_pt(PALM_P[0], 0, PALM_P[2] + 0.06)), 'hand_R')]
rig = Rig('IronRig', bones)
rig.bind(*MESH)

# ============================================================ 姿勢工具
SGN = {'_L': 1, '_R': -1}
MX = Matrix.Diagonal((-1, 1, 1))
V3 = lambda *a: Vector(a)
side_vec = lambda v, sd: Vector((float(v[0]) * SGN[sd], float(v[1]), float(v[2])))


def fingers(p, sd, g):
    a1, a2, b1, b2, op, ad, fl, m1, m2, al, ml = g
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


def legs(p, L=(0, 0, 0), R_=(0, 0, 0), pitch=(0, 0), yaw=(0, 0), out=0.35):
    D = p.D('root')
    Dr = D.to_3x3().normalized()
    for sd, off, pt, yw in (('_L', L, pitch[0], yaw[0]), ('_R', R_, pitch[1], yaw[1])):
        sg = SGN[sd]
        t = side_vec(ANK, sd) + Vector(off)
        rot = (R(z=sg * yw) @ R(x=pt)).to_3x3()
        if pt > 0:
            ball = Vector((0, -0.195, -0.105))
            t = t + ball - R(x=pt).to_3x3() @ ball
        elif pt < 0:
            heel = Vector((0, 0.08, -0.105))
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


def flow(p, x=0, z=0):
    p.rot('flapF', x=-max(-6, 0.7 * x) if x < 0 else -0.35 * x, z=z)
    p.rot('flapB', x=x, z=z)


FG_GRIP = (76, 84, 80, 86, 40, 26, 44, 78, 85, 0, 0)

# 手腕目標：（位置、手臂前伸方向、掌心方向、手肘方向、手指）；左手寫法，右手用 mir()
T = lambda pos, f, n, pole=(0.6, 0.6, -0.8): (V3(*pos), V3(*f), V3(*n), V3(*pole), FG_GRIP)
LOW = T((0.395, -0.205, 1.095), (-0.10, -0.80, -0.42), (-0.96, 0.10, 0.10), (0.8, 0.9, -0.5))          # 平時：前臂前伸、拐盾朝外
HANG = T((0.440, -0.060, 0.960), (0.10, -0.45, -0.90), (-1, 0.05, -0.10), (0.7, 1, 0))
GUARD = T((0.128, -0.600, 1.050), (-0.05, 0.10, 1.0), (0.20, 1, -0.10), (0.9, 0.1, -0.7))               # 雙拐並排擋在正前方（世界座標，不跟著身體前傾）
RAMG = T((0.130, -0.720, 1.060), (-0.05, -0.10, 1.0), (0.18, 1, 0.10), (0.9, 0.2, -0.5))
WIND = T((0.520, 0.020, 1.560), (0.62, 0.35, 0.72), (-0.75, 0.20, 0.55), (0.6, 0.6, -0.6))               # 舉到側後上方
SMASH = T((-0.110, -0.560, 1.150), (-0.78, -0.62, -0.30), (0.10, 0.35, -0.93), (0.9, -0.2, 0.1))         # 橫掃到對側
AFTER = T((-0.160, -0.420, 1.080), (-0.95, -0.10, -0.32), (0.05, 0.60, -0.80), (0.9, -0.3, 0.1))
UP2 = T((0.210, -0.180, 1.800), (-0.05, 0.10, 1.0), (-0.30, 0.90, 0.10), (0.9, -0.1, 0.2))               # 高舉過頭
DOWN2 = T((0.170, -0.600, 0.900), (0.0, -0.62, -0.78), (-0.35, 0.60, -0.60), (0.9, 0.1, 0.2))             # 砸向地面
OPENW = T((0.700, -0.120, 1.500), (0.92, -0.28, 0.26), (0.16, -0.30, -0.94), (0.2, 0.8, -0.6))          # 張開雙臂
CLASH = T((0.120, -0.440, 1.330), (-0.06, -0.20, 1.0), (0.95, 0.30, 0.0), (0.9, 0.1, -0.5))              # 雙拐互擊（盾面朝內）
PROUD = T((0.460, -0.040, 0.985), (0.22, -0.30, -0.93), (-0.95, 0.12, -0.26), (0.7, 1, 0))
CH_W = T((0.430, -0.060, 1.720), (0.30, 0.20, 0.95), (-0.80, 0.50, 0.15), (0.8, 0.3, -0.4))              # 快斬起手
CH_E = T((-0.060, -0.600, 1.020), (-0.52, -0.80, -0.38), (-0.50, 0.55, -0.60), (0.9, -0.1, 0.1))


def mir(t):
    m = lambda v: V3(-v.x, v.y, v.z)
    return tuple(m(v) if isinstance(v, Vector) else v for v in t)


def tgt(t, sd):
    return t if sd == '_L' else mir(t)


def put(p, sd, tg, bone='chest'):
    D = p.D(bone) if bone else Matrix.Identity(4)
    r = D.to_3x3()
    arm(p, sd, D @ tg[0], r @ tg[1], r @ tg[2], r @ tg[3])
    fingers(p, sd, tg[4])


blend = lambda a, b, k: tuple(lerp_t(x, y, k) if isinstance(x, tuple) else x.lerp(y, k) for x, y in zip(a, b))
shift = lambda a, dx=0, dy=0, dz=0: (a[0] + V3(dx, dy, dz),) + a[1:]


def seq(s, *ks):
    if s <= ks[0][0]:
        return ks[0][1]
    for (t0, a), (t1, b) in zip(ks, ks[1:]):
        if s <= t1:
            return blend(a, b, keys(s, (t0, 0), (t1, 1)))
    return ks[-1][1]


both = lambda p, tg, bone='chest': (put(p, '_L', tg, bone), put(p, '_R', mir(tg), bone))


# ============================================================ 第三人稱
def stance(p, t, yaw=0.0, crouch=0.030):
    b, b2 = sway(t), sway(t, 1, 0.9)
    p.rot('root')
    torso(p, (2, 0, yaw), (0.003 * b, 0, -crouch - 0.004 + 0.004 * b2), (1.5 + 0.4 * b2, 0, yaw * 0.2), (0.5 - 1.0 * b2, 0, yaw * 0.2),
          (1.0, 0, -yaw * 0.4), (-3 + 0.6 * b2, 0, -yaw * 0.6), (0, 0, 0.004 * b2), (0, 0, 0.004 * b2))
    legs(p, (0.060, -0.040, 0), (-0.060, 0.050, 0), yaw=(6, 14))
    flow(p, 2.0 * b, 2.0 * b2)


def idle(t):
    p = rig.pose()
    stance(p, t, -6)
    both(p, shift(LOW, 0, 0, 0.006 * sway(t, 1, 0.6)))
    return p


def pose_clash(t, dur, loops):
    """雙拐互擊震地，再挺胸而立"""
    s = t * dur
    p = rig.pose()
    b2 = sway(t, 1, 0.9)
    w = keys(s, (0, 0), (0.34, 1), (0.50, 0.0))                    # 張臂蓄勢
    hitk = keys(s, (0.42, 0), (0.52, 1), (0.95, 0.7), (1.35, 0))   # 互擊
    sh = math.exp(-max(0, s - 0.52) * 7) * math.sin(max(0, s - 0.52) * 46) if s > 0.52 else 0
    pr = keys(s, (0.95, 0), (1.45, 1), (dur - 0.45, 1), (dur, 0 if loops else 1))
    p.rot('root')
    torso(p, (3 - 5 * w + 4 * hitk - 3 * pr, 0, -6), (0, 0, -0.034 - 0.030 * hitk + 0.016 * pr + 0.004 * sh), (1 - 5 * w + 5 * hitk - 3 * pr, 0, 0), (0 - 6 * w + 4 * hitk - (5 + b2) * pr, 0, 0),
          (1, 0, 2), (-3 + 5 * w - 2 * hitk - 5 * pr, 0, 4), (0, 0, 0.012 * pr), (0, 0, 0.012 * pr))
    legs(p, (0.075, -0.040, 0), (-0.075, 0.050, 0), yaw=(8, 14))
    tg = seq(s, (0, LOW), (0.32, shift(OPENW, -0.06, -0.06, 0.05)), (0.50, CLASH), (0.92, CLASH), (1.42, PROUD), (dur - 0.45, shift(PROUD, 0, 0, 0.004 * b2)), (dur, LOW if loops else PROUD))
    if hitk > 0.5:
        tg = shift(tg, 0.004 * sh, 0, 0.006 * sh)
    both(p, tg)
    flow(p, 6 * sh, 5 * sh)
    return p


select = lambda t: pose_clash(t, 3.4, True)
win = lambda t: pose_clash(t, 3.4, True)


def run(t):
    p = rig.pose()
    a = 2 * math.pi * t
    s, c = math.sin(a), math.cos(a)
    c2 = math.cos(2 * a - 0.35)
    p.rot('root', move=(0, 0, 0.018 * max(0, math.cos(2 * a)) ** 1.5))
    torso(p, (12, -3.5 * s, -8 * c), (0.016 * s, -0.02, -0.078 + 0.020 * c2), (6, 2 * s, 6 * c), (4 + 1.5 * c2, 2 * s, 8 * c), (-6, 0, -3 * c), (-10 - 1.5 * c2, 0, -4 * c))

    def leg(ph):
        return (keys(ph, (0, -0.29), (0.23, 0.02), (0.45, 0.32), (0.64, 0.27), (0.84, -0.26), (0.94, -0.33), (1, -0.29)),
                keys(ph, (0, 0.0), (0.33, 0.0), (0.45, 0.045), (0.62, 0.25), (0.80, 0.17), (0.93, 0.05), (1, 0.0)),
                keys(ph, (0, -14), (0.10, 0), (0.31, 6), (0.45, 44), (0.64, 50), (0.82, 4), (1, -14)))
    l, r = leg(t % 1.0), leg((t + 0.5) % 1.0)
    legs(p, (-0.035, l[0], l[1]), (0.035, r[0], r[1]), (l[2], r[2]), (-2, -2), 0.15)
    fwd = T((0.300, -0.400, 1.260), (-0.22, -0.78, 0.40), (-0.95, 0.15, -0.2), (0.8, 0.9, -0.5))
    bak = T((0.440, 0.060, 1.080), (0.05, -0.80, -0.55), (-1, 0.0, -0.05), (0.6, 1, 0.1))
    put(p, '_R', mir(blend(bak, fwd, 0.5 + 0.5 * c)))
    put(p, '_L', blend(bak, fwd, 0.5 - 0.5 * c))
    flow(p, 20 + 9 * math.cos(2 * a - 1.2), 5 * s)
    return p


def jump(t):
    p = rig.pose()
    b, b2 = sway(t), sway(t, 1, 1.1)
    p.rot('root')
    torso(p, (8, 0, -6), (0, 0, 0.004 * b), (4, 0, 2), (2, 0, 2), (0, 0, 1), (0 + b2, 0, 1))
    legs(p, (0.0, -0.110, 0.220 + 0.012 * b), (0.0, 0.130, 0.100 - 0.010 * b), (22 + 3 * b, 36 - 3 * b), (0, 0), 0.2)
    both(p, T((0.470, -0.150, 1.300 + 0.01 * b), (0.20, -0.86, 0.10), (-0.90, -0.15, -0.35), (0.7, 0.8, -0.4)))
    flow(p, 16 + 6 * b, 4 * b2)
    return p


def guard(t):
    """雙拐並排擋在身前（循環；蓄力越久越穩）"""
    p = rig.pose()
    b = sway(t, 2)
    p.rot('root')
    torso(p, (12, 0, -4), (0, 0.03, -0.110 + 0.003 * b), (9, 0, 0), (7 + 0.6 * b, 0, 2), (-6, 0, 0), (-16, 0, 2), (0, -0.02, 0.012), (0, -0.02, 0.012))
    legs(p, (0.070, -0.150, 0), (-0.070, 0.190, 0), (0, 16), (6, 16), 0.45)
    both(p, shift(GUARD, 0.0015 * b, 0, 0.003 * b), None)
    flow(p, 6 + b, 0)
    return p


def ram(t):
    """0.42 秒：頂著雙拐往前猛衝"""
    p = rig.pose()
    k = keys(t, (0, 0.55), (0.18, 1), (0.72, 1), (1, 0.35))
    a = t * 0.42 * 2 * math.pi * 3.0
    s = math.sin(a)
    p.rot('root', move=(0, 0, 0.012 * abs(s)))
    torso(p, (24 * k, 0, -6 * s * k), (0, -0.07 * k, -0.120 * k), (10 * k, 0, 4 * s * k), (8 * k, 0, 3 * s * k), (-10 * k, 0, 0), (-24 * k, 0, 0), (0, -0.03 * k, 0.015), (0, -0.03 * k, 0.015))
    legs(p, (0.02, -0.26 * s, 0.06 + 0.06 * max(0, s)), (-0.02, 0.26 * s, 0.06 + 0.06 * max(0, -s)), (20 - 14 * s, 20 + 14 * s), (0, 0), 0.25)
    both(p, blend(GUARD, RAMG, k), None)
    flow(p, 34 * k, 4 * s)
    return p


def swing_(t, sg):
    """0.50 秒橫掃（sg=-1 右手、1 左手）"""
    s = t * 0.50
    sd, od = ('_R', '_L') if sg < 0 else ('_L', '_R')
    p = rig.pose()
    k = keys(s, (0, 0), (0.13, -0.9), (0.27, 1.0), (0.36, 0.8), (0.50, 0))
    f = keys(s, (0.10, 0), (0.25, 1), (0.36, 0.8), (0.50, 0))
    p.rot('root')
    torso(p, (3 + 8 * f, 0, -sg * 15 * k), (0, -0.075 * f, -0.045 - 0.050 * f), (2 + 6 * f, 0, -sg * 12 * k), (1 + 5 * f, 0, -sg * 17 * k), (0, 0, sg * 14 * k), (-3 - 7 * f, 0, sg * 22 * k))
    st = 0.13 * f
    legs(p, (0.060, -0.040 - (st if sg < 0 else -st), 0), (-0.060, 0.050 + (st if sg < 0 else -st), 0), yaw=(6, 14))
    put(p, sd, tgt(seq(s, (0, LOW), (0.13, WIND), (0.255, SMASH), (0.35, AFTER), (0.50, LOW)), sd))
    put(p, od, tgt(seq(s, (0, LOW), (0.20, HANG), (0.36, HANG), (0.50, LOW)), od))
    flow(p, 14 * abs(k), sg * 9 * k)
    return p


def quake(t):
    """0.72 秒：踏步前進，雙拐過頂砸地"""
    s = t * 0.72
    p = rig.pose()
    up = keys(s, (0, 0), (0.20, 1), (0.30, 0.9), (0.40, 0))
    dn = keys(s, (0.28, 0), (0.40, 1), (0.54, 0.9), (0.72, 0))
    st = keys(s, (0.05, 0), (0.36, 1), (0.54, 1), (0.72, 0))
    lift = keys(s, (0.08, 0), (0.22, 1), (0.36, 0))
    sh = math.exp(-max(0, s - 0.40) * 12) * math.sin(max(0, s - 0.40) * 60) if s > 0.40 else 0
    p.rot('root')
    torso(p, (3 - 7 * up + 26 * dn, 0, -5 * st), (0, -0.05 * st, -0.040 + 0.03 * up - 0.150 * dn + 0.006 * sh), (2 - 8 * up + 14 * dn, 0, 0), (0 - 9 * up + 10 * dn, 0, 0), (-4 * dn, 0, 0), (-3 + 6 * up - 22 * dn, 0, 3))
    legs(p, (0.060, -0.040 - 0.24 * st, 0.13 * lift), (-0.060, 0.050 + 0.13 * st, 0), (-10 * lift, 22 * st), (6, 14))
    both(p, seq(s, (0, LOW), (0.20, UP2), (0.28, UP2), (0.40, DOWN2), (0.54, shift(DOWN2, 0, 0.01, 0.01)), (0.72, LOW)))
    flow(p, 10 * up + 24 * dn, 4 * sh)
    return p


def drag(t):
    """0.38 秒：張臂突進，抓住後往前拖"""
    p = rig.pose()
    k = keys(t, (0, 0.2), (0.25, 1), (0.8, 1), (1, 0.6))
    c = keys(t, (0.30, 0), (0.62, 1))
    p.rot('root', move=(0, 0, 0.02 * k))
    torso(p, (22 * k, 0, 0), (0, -0.07 * k, -0.100 * k), (8 * k, 0, 0), (6 * k, 0, 0), (-10 * k, 0, 0), (-20 * k, 0, 0))
    legs(p, (0.03, -0.22 * k, 0.07 * k), (-0.03, 0.40 * k, 0.12 * k), (10 * k, 52 * k), (0, 0), 0.25)
    reach = T((0.480, -0.430, 1.330), (-0.05, -0.90, 0.32), (-0.85, 0.15, -0.45), (0.9, 0.3, 0.1))
    grab = T((0.215, -0.500, 1.300), (-0.30, -0.70, 0.62), (-0.72, 0.60, 0.20), (0.9, 0.2, -0.1))
    both(p, blend(LOW, blend(reach, grab, c), k))
    flow(p, 42 * k)
    return p


def roar(t):
    """0.62 秒：雙拐互擊碎甲，仰天怒吼"""
    s = t * 0.62
    p = rig.pose()
    c = keys(s, (0, 0), (0.12, 1), (0.20, 1), (0.34, 0))
    o = keys(s, (0.16, 0), (0.32, 1), (0.50, 1), (0.62, 0))
    sh = math.sin(s * 90) * o * 0.5
    p.rot('root')
    torso(p, (4 + 6 * c - 6 * o, 0, 0), (0, 0, -0.060 - 0.030 * o), (3 + 5 * c - 8 * o, 0, 0), (2 + 5 * c - 12 * o, 0, sh), (4 * o, 0, 0), (-2 + 4 * c - 12 * o, 0, sh * 1.4), (0.01 * o, 0, 0.02 * o), (-0.01 * o, 0, 0.02 * o))
    legs(p, (0.110, -0.050, 0), (-0.110, 0.070, 0), (0, 0), (10, 16), 0.45)
    both(p, seq(s, (0, LOW), (0.12, CLASH), (0.18, CLASH), (0.32, shift(OPENW, -0.02, 0.10, -0.10)), (0.50, shift(OPENW, -0.02, 0.10, -0.10)), (0.62, LOW)))
    flow(p, 14 * o, 4 * sh)
    return p


def chop_(t, sg):
    """0.30 秒雙刀快斬：主手斜劈、副手跟進"""
    s = t * 0.30
    sd, od = ('_R', '_L') if sg < 0 else ('_L', '_R')
    p = rig.pose()
    k = keys(s, (0, 0), (0.06, -0.8), (0.15, 1.0), (0.22, 0.7), (0.30, 0))
    f = keys(s, (0.03, 0), (0.14, 1), (0.22, 0.8), (0.30, 0))
    p.rot('root')
    torso(p, (5 + 9 * f, 0, -sg * 13 * k), (0, -0.07 * f, -0.055 - 0.030 * f), (3 + 6 * f, 0, -sg * 11 * k), (2 + 4 * f, 0, -sg * 15 * k), (0, 0, sg * 12 * k), (-6 - 6 * f, 0, sg * 20 * k))
    st = 0.12 * f
    legs(p, (0.060, -0.040 - (st if sg < 0 else -st), 0), (-0.060, 0.050 + (st if sg < 0 else -st), 0), yaw=(6, 14))
    put(p, sd, tgt(seq(s, (0, LOW), (0.055, CH_W), (0.145, CH_E), (0.21, CH_E), (0.30, LOW)), sd))
    put(p, od, tgt(seq(s, (0, LOW), (0.11, shift(CH_W, 0.04, 0.02, -0.06)), (0.20, shift(CH_W, 0.04, 0.02, -0.10)), (0.30, LOW)), od))
    flow(p, 18 * abs(k), sg * 8 * k)
    return p


def hit(t):
    p = rig.pose()
    k = keys(t, (0, 0.35), (0.16, 1), (0.45, 0.55), (1, 0))
    w = math.exp(-t * 4) * math.sin(t * 20)
    p.rot('root')
    torso(p, (-9 * k, 3 * w, -8 * k), (0, 0.070 * k, -0.034 - 0.040 * k), (-8 * k, 0, 0), (-8 * k, 4 * w, -8 * k), (8 * k, 0, 0), (13 * k, 6 * w, 10 * w))
    legs(p, (0.060, -0.04 - 0.05 * k, 0.05 * k), (-0.060, 0.05 + 0.13 * k, 0), (-14 * k, 10 * k), (6, 14))
    both(p, blend(LOW, T((0.480, -0.250, 1.330), (0.25, -0.75, 0.45), (-0.85, 0.0, -0.45), (0.8, 0.4, -0.5)), k))
    flow(p, -8 * k)
    return p


LIFT = {}


def lose(t):
    """先跪下撐住，再往後倒"""
    p = rig.pose()
    k = keys(t, (0.0, 0), (0.22, 0.10), (0.56, 1), (1, 1))
    kn = keys(t, (0, 0), (0.25, 1), (0.54, 0.35), (1, 0.28))
    b = keys(t, (0.54, 0), (0.63, 1), (0.74, 0), (1, 0))
    a = -87 * k
    piv = Vector((0, 0.10, 0.10))
    off = piv - R(x=a) @ piv
    p.rot('root', x=a, move=(off.x, off.y + 0.10 * k, off.z + LIFT.get(round(t * 1000), 0.0) + 0.040 * b))
    fl = keys(t, (0, 0), (0.45, 1), (0.62, 0.1), (1, 0))
    torso(p, (-5 * kn, 0, 0), (0, 0.02 * kn, -0.15 * kn * (1 - k) - 0.004), (-3 * kn + 3 * k, 0, 3 * k), (2 * k, 0, 3 * k), (9 * kn + 2 * k, 0, 0), (1 + 14 * fl - 3 * k, 0, 16 * k))
    legs(p, (0.07 * k, 0.010 * k, 0.20 * k), (-0.09 * k, 0.03 * kn * (1 - k) + 0.040 * k, 0.04 * k), (-10 * k, 20 * k), (6 + 5 * k, 10 + 8 * k), 0.4)
    ka = keys(t, (0.04, 0), (0.50, 1), (1, 1))
    dead = lambda dz, zz: T((0.640, -0.070 - 0.10 * fl, 1.24 + dz), (0.92, -0.15, -0.30), (-0.10, 0.98, 0.10), (0.4, 0.5, 0.75))
    put(p, '_L', blend(LOW, dead(0.0, 0), ka))
    put(p, '_R', mir(blend(LOW, dead(-0.08, 0), ka)))
    flow(p, -20 * fl - 6 * k)
    return p


# ============================================================ 第一人稱（x 右、y 上、d 深度）
cam = lambda x, y, d: EYE + V3(-x, -d, y)
cdir = lambda x, y, d: V3(-x, -d, y)


def fp_base(p, sh=(0.270, -0.36, -0.06)):
    p.rot('root')
    for sd, sg in (('_R', 1), ('_L', -1)):
        p.rot('clavicle' + sd, move=cam(sg * sh[0], sh[1], sh[2]) - side_vec(S, sd))


def fpt(sg, pos, f, n, pole=(0.8, -0.7, -0.1)):
    m = lambda v: (sg * v[0], v[1], v[2])
    return (cam(*m(pos)), cdir(*m(f)), cdir(*m(n)), cdir(*m(pole)), FG_GRIP)


F_REST = ((0.300, -0.300, 0.420), (-0.22, 0.42, 1), (-0.92, -0.30, 0.0))
F_LOW = ((0.330, -0.380, 0.360), (-0.10, 0.10, 1), (-0.95, -0.20, 0.1))
F_GUARD = ((0.200, -0.410, 0.470), (-0.10, 1, 0.16), (-0.05, 0.10, -1))
F_RAM = ((0.170, -0.360, 0.545), (-0.14, 1, 0.24), (-0.05, 0.16, -1))
F_WIND = ((0.440, 0.020, 0.400), (0.42, 0.88, 0.25), (-0.75, 0.20, -0.55))
F_SMASH = ((-0.060, -0.200, 0.560), (-0.80, -0.10, 0.62), (-0.05, -0.95, -0.20))
F_AFTER = ((-0.150, -0.280, 0.500), (-0.95, -0.15, 0.30), (0.0, -0.90, -0.35))
F_UP = ((0.210, 0.080, 0.430), (0.02, 1, 0.12), (-0.40, 0.05, -0.90))
F_DOWN = ((0.180, -0.330, 0.560), (-0.10, -0.42, 0.95), (-0.50, -0.70, -0.40))
F_OPEN = ((0.500, -0.160, 0.470), (0.55, 0.55, 0.60), (-0.60, 0.0, -0.80))
F_CLASH = ((0.120, -0.290, 0.520), (-0.05, 1, 0.20), (0.95, 0.0, -0.25))
F_CW = ((0.360, 0.040, 0.430), (0.18, 0.95, 0.30), (-0.88, 0.10, -0.42))
F_CE = ((-0.020, -0.230, 0.560), (-0.55, -0.12, 0.85), (-0.55, -0.80, 0.0))
fput = lambda p, sd, tg: put(p, sd, tg, bone=None)
fboth = lambda p, fn: [fput(p, sd, fn(sg)) for sd, sg in (('_R', 1), ('_L', -1))]


def fp_idle(t):
    p = rig.pose()
    fp_base(p)
    fboth(p, lambda sg: shift(fpt(sg, *F_REST), -sg * 0.002 * sway(t, 1, 0.5 * sg), 0, 0.005 * sway(t, 1, 0.8 + 0.4 * sg)))
    return p


def fp_run(t):
    p = rig.pose()
    fp_base(p)
    c = math.cos(2 * math.pi * t)
    fboth(p, lambda sg: fpt(sg, (0.315 - 0.014 * c * sg, -0.330 + 0.026 * c * sg, 0.405 + 0.036 * c * sg), (-0.22, 0.34 + 0.08 * c * sg, 1), (-0.92, -0.30, 0.0)))
    return p


def fp_guard(t):
    p = rig.pose()
    fp_base(p)
    b = sway(t, 2)
    fboth(p, lambda sg: shift(fpt(sg, *F_GUARD), 0, 0, 0.003 * b))
    return p


def fp_ram(t):
    p = rig.pose()
    fp_base(p)
    k = keys(t, (0, 0.2), (0.20, 1), (0.75, 1), (1, 0.4))
    s = math.sin(t * 0.42 * 2 * math.pi * 6)
    fboth(p, lambda sg: shift(blend(fpt(sg, *F_GUARD), fpt(sg, *F_RAM), k), 0, 0, 0.008 * s * k))
    return p


def fp_swing_(t, sg):
    s = t * 0.50
    p = rig.pose()
    fp_base(p)
    sd, od = ('_R', '_L') if sg > 0 else ('_L', '_R')
    r = fpt(sg, *F_REST)
    fput(p, sd, seq(s, (0, r), (0.13, fpt(sg, *F_WIND)), (0.255, fpt(sg, *F_SMASH)), (0.35, fpt(sg, *F_AFTER)), (0.50, r)))
    r2 = fpt(-sg, *F_REST)
    fput(p, od, seq(s, (0, r2), (0.20, fpt(-sg, *F_LOW)), (0.36, fpt(-sg, *F_LOW)), (0.50, r2)))
    return p


def fp_quake(t):
    s = t * 0.72
    p = rig.pose()
    fp_base(p)
    fboth(p, lambda sg: seq(s, (0, fpt(sg, *F_REST)), (0.20, fpt(sg, *F_UP)), (0.28, fpt(sg, *F_UP)), (0.40, fpt(sg, *F_DOWN)), (0.54, shift(fpt(sg, *F_DOWN), 0, 0, 0.01)), (0.72, fpt(sg, *F_REST))))
    return p


def fp_drag(t):
    p = rig.pose()
    fp_base(p)
    s = t * 0.38
    fboth(p, lambda sg: seq(s, (0, fpt(sg, *F_REST)), (0.10, fpt(sg, *F_OPEN)), (0.24, fpt(sg, (0.150, -0.250, 0.580), (-0.25, 0.45, 0.85), (-0.80, -0.20, -0.45))), (0.38, fpt(sg, (0.170, -0.260, 0.560), (-0.25, 0.45, 0.85), (-0.80, -0.20, -0.45)))))
    return p


def fp_roar(t):
    s = t * 0.62
    p = rig.pose()
    fp_base(p)
    sh = 0.004 * math.sin(s * 90)
    fboth(p, lambda sg: shift(seq(s, (0, fpt(sg, *F_REST)), (0.12, fpt(sg, *F_CLASH)), (0.18, fpt(sg, *F_CLASH)), (0.32, fpt(sg, *F_OPEN)), (0.50, fpt(sg, *F_OPEN)), (0.62, fpt(sg, *F_REST))), 0, 0, sh if s > 0.2 else 0))
    return p


def fp_chop_(t, sg):
    s = t * 0.30
    p = rig.pose()
    fp_base(p)
    sd, od = ('_R', '_L') if sg > 0 else ('_L', '_R')
    r, r2 = fpt(sg, *F_REST), fpt(-sg, *F_REST)
    fput(p, sd, seq(s, (0, r), (0.055, fpt(sg, *F_CW)), (0.145, fpt(sg, *F_CE)), (0.20, fpt(sg, *F_CE)), (0.30, r)))
    fput(p, od, seq(s, (0, r2), (0.12, shift(fpt(-sg, *F_CW), -sg * -0.06, 0, -0.08)), (0.20, shift(fpt(-sg, *F_CW), -sg * -0.06, 0, -0.10)), (0.30, r2)))
    return p


CLIPS = [
    ('idle', 2.6, idle, 4, True), ('select', 3.4, select, 1, True), ('win', 3.4, win, 1, True),
    ('run', 0.86, run, 1, True), ('jump', 1.2, jump, 3, True), ('guard', 1.2, guard, 3, True),
    ('ram', 0.42, ram, 1, False), ('swing', 0.50, lambda t: swing_(t, -1), 1, False), ('swing2', 0.50, lambda t: swing_(t, 1), 1, False),
    ('quake', 0.72, quake, 1, False), ('drag', 0.38, drag, 1, False), ('roar', 0.62, roar, 1, False),
    ('chop', 0.30, lambda t: chop_(t, -1), 1, False), ('chop2', 0.30, lambda t: chop_(t, 1), 1, False),
    ('hit', 0.4, hit, 1, False), ('lose', 1.4, lose, 1, False),
    ('fp_idle', 2.6, fp_idle, 4, True), ('fp_run', 0.86, fp_run, 2, True), ('fp_guard', 1.2, fp_guard, 3, True),
    ('fp_ram', 0.42, fp_ram, 1, False), ('fp_swing', 0.50, lambda t: fp_swing_(t, 1), 1, False), ('fp_swing2', 0.50, lambda t: fp_swing_(t, -1), 1, False),
    ('fp_quake', 0.72, fp_quake, 1, False), ('fp_drag', 0.38, fp_drag, 1, False), ('fp_roar', 0.62, fp_roar, 1, False),
    ('fp_chop', 0.30, lambda t: fp_chop_(t, 1), 1, False), ('fp_chop2', 0.30, lambda t: fp_chop_(t, -1), 1, False),
]


def world_verts(obs):
    dg = bpy.context.evaluated_depsgraph_get()
    return np.concatenate([rk.co_array(o.evaluated_get(dg)) for o in obs])


SOLID = [OBS['I_Body'], OBS['I_Head'], OBS['I_Arms']]
_fb = {OBS['I_Body'].vertex_groups[n].index for n in ('flapF', 'flapB')}
_bm = np.array([not any(g.group in _fb for g in v.groups) for v in OBS['I_Body'].data.vertices])
NOTAIL = np.concatenate([_bm, np.ones(len(OBS['I_Head'].data.vertices) + len(OBS['I_Arms'].data.vertices), bool)])
n_l = round(1.4 * rk.FPS)
for _ in range(2):
    for fr in range(n_l + 1):
        t = fr / n_l
        rig.apply(lose(t))
        bpy.context.view_layer.update()
        lo = world_verts(SOLID)[NOTAIL, 2].min()
        key = round(t * 1000)
        LIFT[key] = LIFT.get(key, 0.0) - lo + 0.040 * keys(t, (0.54, 0), (0.63, 1), (0.74, 0), (1, 0))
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


if MODE == 'export':
    rk.export_glb(OUT, [rig.ob] + MESH)
    exact_time(OUT, {n: s for n, s, _, _, lp in CLIPS if not lp})
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print('SAVED_BLEND', BLEND_OUT)


def visible(names):
    for o in MESH:
        o.hide_render = o.name not in names


ALL = ['I_Body', 'I_Head', 'I_Arms', 'I_Tonfa', 'I_Shield']
OUTF = ['I_Body', 'I_Head', 'I_Arms', 'I_Tonfa', 'I_Blade']


def previews(out, sets):
    os.makedirs(out, exist_ok=True)
    cam_o, extra = rk.studio(bg=(0.60, 0.62, 0.68), res=(420, 560))
    floor = next(o for o in extra if o.name.startswith('_Floor'))
    sc = bpy.context.scene

    def res(w, h):
        sc.render.resolution_x, sc.render.resolution_y = w, h

    def sheet(shots, name, cols):
        ps = []
        for clip, sec, kw, *ms in shots:
            visible(ms[0] if ms else ALL)
            rig.ob.data.pose_position = 'REST' if clip is None else 'POSE'
            if clip:
                rig.show(clip, round(sec * rk.FPS))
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
        v = lambda y: dict(yaw=y, pitch=2, dist=9, target=(0, 0, 0.98), ortho=2.15)
        sheet([(None, 0, v(0))] + [('idle', 0, v(y)) for y in (0, 40, 90, 180)], 'views', 5)
    if 'face' in sets:
        res(420, 420)
        fv = lambda y, z=1.72, o=0.50: dict(yaw=y, pitch=2, dist=3, target=(0, 0, z), ortho=o)
        sheet([(None, 0, fv(0)), (None, 0, fv(42)), (None, 0, fv(90)), (None, 0, fv(0, 1.35, 1.0)), (None, 0, fv(180, 1.35, 1.0)), ('guard', 0, dict(yaw=62, pitch=8, dist=3, target=(0.1, -0.3, 1.3), ortho=1.2))], 'face', 3)
    if 'act' in sets:
        res(400, 400)
        v = lambda y=35: dict(yaw=y, pitch=6, dist=9, target=(0, -0.1, 1.0), ortho=2.6)
        sheet([('guard', 0, v(0)), ('guard', 0, v(60)), ('ram', 0.2, v(60)), ('swing', 0.13, v()), ('swing', 0.27, v()), ('swing2', 0.27, v()), ('quake', 0.24, v(60)), ('quake', 0.43, v(60)),
               ('drag', 0.24, v(60)), ('roar', 0.15, v(0), OUTF), ('roar', 0.40, v(0), OUTF), ('chop', 0.06, v(), OUTF), ('chop', 0.15, v(), OUTF), ('select', 0.6, v(0)), ('win', 2.0, v(20)), ('lose', 1.4, v(60)), ('run', 0.0, v(70)), ('run', 0.2, v(70)), ('jump', 0, v(40)), ('hit', 0.07, v(40))], 'act', 5)
    if 'fp' in sets:
        floor.hide_render = True
        res(400, 225)
        a, b = ['I_Arms', 'I_Tonfa', 'I_Shield'], ['I_Arms', 'I_Tonfa', 'I_Blade']
        sheet([('fp_idle', 0, None, a), ('fp_idle', 0, None, b), ('fp_guard', 0, None, a), ('fp_ram', 0.2, None, a), ('fp_swing', 0.13, None, a), ('fp_swing', 0.24, None, a), ('fp_quake', 0.24, None, a), ('fp_quake', 0.42, None, a),
               ('fp_drag', 0.24, None, a), ('fp_roar', 0.15, None, b), ('fp_roar', 0.4, None, b), ('fp_chop', 0.13, None, b)], 'fp', 4)
        floor.hide_render = False
    if 'check' in sets:
        for n, s_, fn, st, lp in CLIPS:
            N = round(s_ * rk.FPS)
            lo, hi = 9, -9
            MISS.clear()
            for fr in range(N + 1):
                fn(fr / N)
            if not n.startswith('fp_'):
                for fr in range(0, N + 1, 2):
                    rig.show(n, fr)
                    z = world_verts(SOLID)[NOTAIL, 2]
                    lo, hi = min(lo, z.min()), max(z.min(), hi)
            print('CHECK', n, '' if n.startswith('fp_') else f'minz={lo:.3f}..{hi:.3f}', f'手腕誤差 {max(MISS) * 1000:.1f} mm')


if MODE == 'preview':
    previews(ARGS[1], (ARGS[2] if len(ARGS) > 2 else 'views,face,act,fp,check').split(','))
