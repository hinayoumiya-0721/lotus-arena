"""初音未來（內建角色，識別字 hatsune_miku）：Low-Poly 分件放樣 + 解析式權重 -> 骨架 -> 動畫 -> GLB
對照三視圖設定：纖細少女體型、超長青藍雙馬尾（每側 4 節骨骼）、黑紅方形髮飾、耳麥耳機、銀灰無袖領帶制服上衣、黑色百褶短裙（青邊）、黑底青邊過膝長靴、黑色長臂套＋左肩 01、右手誇張大蔥（Green Scallion）、左腕青色電子音頻環。
用法:
  blender -b -P blender/hatsune_miku.py -- export                   建模、烘動畫、輸出 assets/hatsune_miku.glb
  blender -b -P blender/hatsune_miku.py -- preview <目錄> [集合]     只算預覽圖（views face action fp check）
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
OUT = os.path.join(ROOT, 'assets', 'hatsune_miku.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 初音未來配色（sRGB 0-255，對照三視圖）
SKIN = (250, 226, 212)
HAIR_L = (74, 218, 208)
HAIR_D = (38, 152, 154)
HAIR_S = (30, 128, 134)
HAIR_T = (128, 240, 230)
EYE_RIM = (24, 118, 128)
EYE_COL = (48, 202, 200)
EYE_GLOW = (128, 242, 236)
EYE_GLINT = (212, 255, 252)
EYE_PUPIL = (18, 66, 78)
EYE_LINE = (34, 62, 68)
LIP = (216, 118, 122)

SHIRT = (196, 204, 210)         # 銀灰無袖上衣
SHIRT_D = (158, 168, 176)
COLLAR = (224, 230, 234)
DARK = (32, 34, 42)             # 黑色百褶裙／臂套／長靴
DARK_D = (20, 22, 28)
DARK_L = (52, 56, 66)
CYAN = (57, 197, 187)           # 初音青 #39C5BB
CYAN_HI = (112, 240, 232)
CYAN_D = (32, 136, 134)
MAGENTA = (216, 56, 108)        # 黑紅／洋紅髮飾與耳機點綴
RED01 = (224, 52, 72)
TIE_CLIP = (48, 52, 60)
SOLE = (20, 24, 30)

# 大蔥配色
LEEK_ROOT = (248, 250, 240)
LEEK_MID = (196, 232, 164)
LEEK_GREEN = (98, 182, 76)
LEEK_DARK = (56, 134, 48)
LEEK_IN = (176, 218, 130)

# ------------------------------------------------------------ 纖細少女關節位置（左側為 +X，面向 -Y，公尺）
ARM_A = math.radians(42)
AD = np.array([math.sin(ARM_A), 0.0, -math.cos(ARM_A)])
AN = np.array([-math.cos(ARM_A), 0.0, -math.sin(ARM_A)])
AT = np.array([0.0, -1.0, 0.0])
S = np.array([0.144, 0.008, 1.300])
L1, L2 = 0.250, 0.230
E = S + AD * L1
W = E + AD * L2
HIP = np.array([0.076, 0.008, 0.835])
KNEE = np.array([0.086, -0.004, 0.455])
ANK = np.array([0.092, 0.016, 0.090])
SPLAY = math.radians(6)
EYE = Vector((0, -0.104, 1.482))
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


def tube(pts, radii, n=8, up=(0, 0, 1), flat=1.0, p=2.0, ph=0.0, cap=True):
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


def torus(c, axis, R_, r_, seg=18, side=8):
    c = np.asarray(c, float)
    ax = np.asarray(axis, float)
    ax /= np.linalg.norm(ax)
    ref = np.array([0.0, 0.0, 1.0]) if abs(ax[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
    u = np.cross(ax, ref)
    u /= np.linalg.norm(u)
    v = np.cross(ax, u)
    rings = []
    for i in range(seg):
        th = 2 * math.pi * i / seg
        radial = math.cos(th) * u + math.sin(th) * v
        center = c + R_ * radial
        rings.append(sring(center, radial, ax, r_, r_, side))
    V = np.concatenate(rings)
    F = []
    for i in range(seg):
        i2 = (i + 1) % seg
        for j in range(side):
            j2 = (j + 1) % side
            F.append((i * side + j, i2 * side + j, i2 * side + j2, i * side + j2))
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
        c = c * (np.array([0.48, 0.50, 0.54]) * (1 - k) + k)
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
    cl = 0.55 * smoothstep(0.068, 0.145, np.abs(x)) * smoothstep(1.18, 1.31, z)
    for sd, m in (('_L', x > 0), ('_R', x <= 0)):
        w = mix(w, {'clavicle' + sd: 1.0}, cl * m)
    return mix(w, {'neck': 1.0}, 0.52 * smoothstep(1.32, 1.38, z))


def w_skirt(V):
    x, y, z = V.T
    k = smoothstep(0.895, 0.585, z)            # 0 在腰，1 在裙擺
    front = smoothstep(0.04, -0.06, y)         # 前側 -> skF，後側 -> skB
    lr = smoothstep(-0.04, 0.04, x)            # 左 -> _L，右 -> _R
    fl = front * lr
    fr = front * (1 - lr)
    bl = (1 - front) * lr
    br = (1 - front) * (1 - lr)
    return {
        'hips': 1 - 0.85 * k,
        'skF_L': 0.85 * k * fl,
        'skF_R': 0.85 * k * fr,
        'skB_L': 0.85 * k * bl,
        'skB_R': 0.85 * k * br,
    }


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


def w_twintail(sd):
    """4 節平滑遞進雙馬尾權重，避免關節折斷"""
    # 節點高度：1.51 -> 1.24 -> 0.94 -> 0.62 -> 0.24
    knots = (1.51, 1.24, 0.94, 0.62, 0.24)
    def f(V):
        z = V[:, 2]
        w = {}
        # 每段之間以 smoothstep 過渡，頂端保留 35% 給 head
        t1 = smoothstep(knots[0] + 0.04, knots[0] - 0.12, z)
        t2 = smoothstep(knots[1] + 0.10, knots[1] - 0.12, z)
        t3 = smoothstep(knots[2] + 0.10, knots[2] - 0.12, z)
        t4 = smoothstep(knots[3] + 0.10, knots[3] - 0.12, z)
        w['head'] = 1 - t1
        w['twintail1' + sd] = t1 * (1 - t2)
        w['twintail2' + sd] = t1 * t2 * (1 - t3)
        w['twintail3' + sd] = t1 * t2 * t3 * (1 - t4)
        w['twintail4' + sd] = t1 * t2 * t3 * t4
        return w
    return f


# ============================================================ H_Body：銀灰無袖制服 + 青藍領帶 + 黑青百褶裙 + 過膝長靴
body = Build('H_Body')
FRONT = (0, 1, 0)

# 脖子
NECK = [(1.315, 0.008, 0.042), (1.352, 0.005, 0.038), (1.396, 0.002, 0.038), (1.436, 0.002, 0.040)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.02, 16, 2.0) for z, y, r in NECK]), SKIN, w_neck, ao=0.75)

# 無袖襯衫上身（銀灰為主，翻領白邊，袖口黑邊，下擺分叉）
N_T = 28
TORSO = [
    (0.875, 0.114, 0.084, 0.088), (0.935, 0.102, 0.076, 0.082), (0.995, 0.094, 0.072, 0.078),
    (1.060, 0.100, 0.079, 0.083), (1.135, 0.116, 0.092, 0.089), (1.205, 0.123, 0.092, 0.091),
    (1.268, 0.126, 0.082, 0.088), (1.312, 0.106, 0.068, 0.076), (1.335, 0.066, 0.052, 0.062),
]
TV, TF = loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.2, 0, yb) for z, hw, yf, yb in TORSO])


def torso_col(i, c):
    z = c[2]
    if z < 0.896:
        return DARK
    if z > 1.300:
        return COLLAR
    if z > 1.240 and abs(c[0]) > 0.098:
        return DARK
    return SHIRT if c[1] < 0.05 else SHIRT_D


body.add((TV, TF), torso_col, w_torso, ao=0.62)
TT = bvh_of((TV, TF))

# 襯衫青邊下擺（前 V 型下擺片與後片）
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw + 0.004, yf + 0.004, N_T, 2.2, 0, yb + 0.004)
               for z, hw, yf, yb in ((0.898, 0.116, 0.086, 0.090), (0.916, 0.113, 0.083, 0.087))], False, False),
         CYAN, w_torso, ao=0.35)
# 制服翻領與黑邊
body.add(loft([sring((0, 0.004, z), (1, 0, 0), (0, -1, 0), r, r * 1.05, 20, 2.1)
               for z, r in ((1.314, 0.072), (1.338, 0.058), (1.356, 0.049), (1.362, 0.048))]),
         lambda i, c: DARK if i // 20 == 2 else COLLAR, 'neck', ao=0.42)
# 左胸金色姓名條
body.add(box_vf((0.056, -0.094, 1.204), 0.032, 0.008, 0.010), (226, 206, 134), w_torso, ao=0.25)

# 標誌性青藍領帶＋深灰領帶夾
tie_pts = [(0.0, 0.0, 1.320), (0.0, 0.0, 1.245), (0.0, 0.0, 1.135), (0.0, 0.0, 1.005), (0.0, 0.0, 0.960)]
body.add(ribbon(TT, tie_pts, FRONT, lambda t: 0.018 + 0.028 * (t ** 0.7) if t < 0.85 else 0.044 * (1 - (t - 0.85) / 0.15) + 0.006, 0.0075, 0.016),
         CYAN, w_torso, fix=False, ao=0.25)
body.add(box_vf((0.0, -0.088, 1.286), 0.030, 0.018, 0.026), CYAN_D, w_torso, ao=0.28)
body.add(box_vf((0.0, -0.093, 1.072), 0.042, 0.012, 0.012), TIE_CLIP, w_torso, ao=0.25)

# 制服前下擺左右開叉（銀灰配黑邊）
for sg in (1, -1):
    flap_pts = [
        [(sg * 0.022, -0.088, 0.945), (sg * 0.118, -0.068, 0.945), (sg * 0.128, -0.018, 0.945), (sg * 0.118, 0.066, 0.945)],
        [(sg * 0.038, -0.110, 0.822), (sg * 0.132, -0.086, 0.812), (sg * 0.146, -0.016, 0.820), (sg * 0.128, 0.082, 0.812)],
    ]
    V_fl = np.array([q for r in flap_pts for q in r], float)
    F_fl = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)]
    # 給片狀下擺雙面厚度
    V_fl2 = V_fl * (0.95, 0.95, 1.0)
    V_all = np.concatenate([V_fl, V_fl2])
    F_all = F_fl + [(a + 8, d + 8, c + 8, b + 8) for a, b, c, d in F_fl] + [(4, 5, 13, 12), (5, 6, 14, 13), (6, 7, 15, 14)]
    body.add((V_all, F_all), lambda i, c: DARK if c[2] < 0.835 else SHIRT, w_skirt, fix=False, ao=0.48)

# 黑色安全短褲
PELV = [(0.880, 0.114, 0.084, 0.090), (0.800, 0.120, 0.086, 0.092), (0.720, 0.112, 0.080, 0.088)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 14, 2.2, 0, yb) for z, hw, yf, yb in PELV]), DARK_D, w_pelvis, ao=0.50)

# 黑色百褶短裙（乾淨片狀裙擺 + 青藍底邊 + 褶面明暗）
def pleated_skirt(z_top=0.892, z_bot=0.592, r0=0.118, r1=0.258, pleats=14, edge_h=0.032, amp=0.018):
    nj = pleats * 4 + 1
    angs = np.radians(np.linspace(0, 360, nj))
    ts = (0.0, 0.25, 0.55, 0.82, 1 - edge_h / (z_top - z_bot), 1.0)
    outer, inner = [], []
    for t in ts:
        ro, rin = [], []
        for j, a in enumerate(angs):
            sa, ca = math.sin(a), math.cos(a)
            saw = (0.0, 0.90, 1.0, 0.22)[j % 4]
            rad = r0 + (r1 - r0) * (t ** 1.08) + amp * (saw - 0.5) * min(1, t * 1.45)
            x, y = sa * rad * 1.06, -ca * rad * (0.86 if ca > 0 else 0.94)
            z = z_top + (z_bot - z_top) * t + 0.004 * saw * t
            ro.append((x, y, z))
            k = 1 - 0.005 / max(0.05, math.hypot(x, y))
            rin.append((x * k, y * k, z + 0.001))
        outer.append(ro)
        inner.append(rin)
    V = np.array([q for r in outer for q in r] + [q for r in inner for q in r], float)
    no, rows = len(ts) * nj, len(ts)
    F, fc = [], []
    shade = lambda c, j: tuple(np.array(c) * (1.0, 1.12, 0.94, 0.78)[j % 4])
    for i in range(rows - 1):
        for j in range(nj - 1):
            a = i * nj + j
            is_edge = i >= rows - 2
            c_out = shade(CYAN, j) if is_edge else shade(DARK, j)
            c_in = CYAN_D if is_edge else DARK_D
            F.append((a, a + nj, a + nj + 1, a + 1))
            fc.append(c_out)
            b = no + a
            F.append((b, b + 1, b + nj + 1, b + nj))
            fc.append(c_in)
    a0 = (rows - 1) * nj
    for j in range(nj - 1):
        F.append((a0 + j, no + a0 + j, no + a0 + j + 1, a0 + j + 1))
        fc.append(CYAN)
    return V, F, fc


SKV, SKF, SKC = pleated_skirt()
body.add((SKV, SKF), lambda i, c, C_=SKC: C_[i], w_skirt, fix=False, ao=0.52)

# 左腰側垂掛的青黑腰鏈帶
belt_pts = [(0.118, -0.020, 0.876), (0.145, -0.042, 0.822), (0.175, -0.028, 0.768), (0.205, 0.004, 0.722)]
body.add(tube(belt_pts, [0.009, 0.009, 0.009, 0.008], 6), CYAN, w_skirt, ao=0.35)

# 腿部：修長大腿 + 黑底青邊過膝長靴
N_L = 16
LEG = [(0.840, 0.056, 0.062), (0.760, 0.062, 0.068), (0.680, 0.060, 0.065), (0.580, 0.052, 0.056),
       (0.495, 0.046, 0.050), (0.455, 0.044, 0.048), (0.370, 0.045, 0.049), (0.285, 0.040, 0.044),
       (0.210, 0.035, 0.039), (0.145, 0.033, 0.036), (0.095, 0.033, 0.035), (0.055, 0.031, 0.034)]


def leg_c(z):
    return np.array([np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[0], KNEE[0], HIP[0]]),
                     np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[1], KNEE[1], HIP[1]]), z])


def leg_color(i, c):
    z = c[2]
    if z > 0.560:
        return SKIN
    if z > 0.538:
        return CYAN             # 過膝靴頂青邊
    if z < 0.165 and c[1] < -0.015:
        return DARK_L
    # 前側細青條（膝蓋下方）
    if 0.415 < z < 0.445 and c[1] < -0.025 and abs(abs(c[0]) - KNEE[0]) < 0.014:
        return CYAN_HI
    return DARK


LV, LF = loft([sring(leg_c(z), (1, 0, 0), (0, -1, 0), rx, ry, N_L, 2.05) for z, rx, ry in LEG])
body.add((LV, LF), leg_color, w_leg, ao=0.55)
body.add((LV * (-1, 1, 1), [f[::-1] for f in LF]), leg_color, lambda V: {k.replace('_L', '_R'): v for k, v in w_leg(V).items()}, ao=0.55)

ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())


def foot(P):
    return np.asarray(P) @ ZS.T + (ANK[0], ANK[1], 0)


SHOE_S = [(0.066, 0.022, 0.022, 0.072), (0.046, 0.031, 0.020, 0.088), (0.008, 0.034, 0.018, 0.086),
          (-0.038, 0.035, 0.016, 0.068), (-0.086, 0.035, 0.014, 0.054), (-0.132, 0.031, 0.014, 0.044),
          (-0.162, 0.023, 0.016, 0.036), (-0.176, 0.011, 0.018, 0.028)]


def shoe():
    rs = [sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, 8, 2.2) for y, hw, z0, z1 in SHOE_S]
    V, F = loft(rs)
    return foot(V), F


def sole():
    rs = []
    for z, g in ((0.0, 0.002), (0.016, 0.004)):
        side = [(hw + g, y) for y, hw, *_ in SHOE_S]
        pts = [(0, 0.074 + g)] + side + [(0, -0.184 - g)] + [(-x, y) for x, y in side[::-1]]
        rs.append([(x, y, z) for x, y in pts])
    V, F = loft(rs)
    return foot(V), F


body.add(shoe(), DARK, 'foot_L', mirror=True, ao=0.45)
body.add(sole(), CYAN, 'foot_L', mirror=True, ao=0.35)
body.add(box_vf(foot([(0, 0.042, 0.018)])[0], 0.040, 0.038, 0.036, ZS), CYAN_D, 'foot_L', mirror=True, ao=0.35)

# ============================================================ H_Arms：裸肩＋左肩 01＋黑色寬口露指臂套＋青藍等化器飾邊
arms_b = Build('H_Arms')
N_A = 14


def arm_ring(s, r, n=N_A, flat=1.0, p=2.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n, p)


# 上臂肌膚（到臂套上緣，純膚色不鏡射紅標）
UPPER = [(-0.020, 0.030), (0.030, 0.034), (0.095, 0.031), (0.145, 0.029)]
arms_b.add(loft([arm_ring(s, r, 10) for s, r in UPPER]), SKIN, w_arm, mirror=True, ao=0.58)
# 左上臂紅色 01 小標記（僅左側 +X 外側面）
arms_b.add(box_vf(S + AD * 0.088 - AN * 0.031, 0.008, 0.028, 0.028), RED01, 'upperarm_L', ao=0.15)

# 黑色過肘寬口分離臂套（前臂上端緊、手腕微喇叭、青藍飾邊與音頻格紋）
SLV = [(0.132, 0.031), (0.156, 0.036), (0.240, 0.037), (0.340, 0.042), (0.425, 0.056), (0.456, 0.064), (0.460, 0.046), (0.428, 0.030)]


def slv_col(i, c):
    ring = i // N_A
    if ring in (0, 5):
        return CYAN
    if ring in (2, 3, 4) and (i % N_A) in (1, 2, 12, 13):
        return CYAN_HI if (ring == 3 and (i % 2 == 0)) else DARK_L
    return DARK


arms_b.add(loft([arm_ring(s, r, N_A) for s, r in SLV]), slv_col, w_arm, mirror=True, ao=0.52)

# 腕部肌膚露出
ARM_W = [(0.420, 0.024), (0.460, 0.022), (0.482, 0.021)]
arms_b.add(loft([arm_ring(s, r, 8, 1.04) for s, r in ARM_W]), SKIN, w_arm, mirror=True, ao=0.55)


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
    arms_b.add(loft([sring(hand_pt(u, v + (vt - v) * max(0.0, (u - kn) / (tip - kn)), w0), AT, AN, q, q, 5) for u, q in rows]), SKIN, wf, mirror=True, ao=0.58)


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
    arms_b.add((V, F), SKIN, wt, mirror=True, ao=0.58)


thumb()

# ============================================================ H_Head：青藍大眼 + 瀏海 + 黑紅方形髮飾 + 耳麥 + 超長雙馬尾
head = Build('H_Head')
kit = ak.Kit(head, loft, sring, decal, ribbon, bvh_of, 0.066, SKIN, HAIR_L, HAIR_D, HAIR_T)
FT = kit.face(cheek=(248, 178, 182), blush=0.40)
kit.eyes(EYE_RIM, EYE_COL, EYE_GLOW, EYE_GLINT, EYE_PUPIL, EYE_LINE, HAIR_S, LIP, 0.0012)

# 耳朵 + 未來感黑紅耳機（右側加細麥克風）
for sg in (1, -1):
    EC = np.array([sg * 0.0865, 0.010, 1.452])
    head.add(sphere(EC, 0.014, 8, 6), SKIN, 'head', ao=0.35)
    # 黑色方形耳罩＋洋紅燈邊＋青藍小點
    head.add(box_vf((sg * 0.106, 0.006, 1.466), 0.028, 0.064, 0.072), DARK, 'head', ao=0.30)
    head.add(box_vf((sg * 0.118, 0.006, 1.466), 0.008, 0.050, 0.056), MAGENTA, 'head', ao=0.18)
    head.add(box_vf((sg * 0.122, 0.006, 1.466), 0.005, 0.028, 0.032), DARK_D, 'head', ao=0.22)
    head.add(sphere((sg * 0.124, -0.008, 1.466), 0.0055, 6, 4), CYAN_HI, 'head', ao=0.1)

# 耳機頭帶
hb_pts = [(0.106 * math.cos(a), 0.006, 1.482 + 0.150 * math.sin(a)) for a in np.linspace(0.05, math.pi - 0.05, 13)]
head.add(tube(hb_pts, 0.009, 6, up=(0, 1, 0), flat=1.8), DARK, 'head', ao=0.35)
# 右耳細麥克風
mic_pts = [(-0.106, -0.018, 1.448), (-0.094, -0.068, 1.426), (-0.062, -0.108, 1.416)]
head.add(tube(mic_pts, [0.0038, 0.0032, 0.0046], 6), DARK_L, 'head', ao=0.25)

# 髮殼與齊瀏海＋兩側垂髮
kit.cap()
for q in (
    (-0.088, 1.372, -0.008, 0.0205, 0.22),
    (-0.066, 1.404, 0.008, 0.0210, 0.04),
    (-0.042, 1.418, 0.010, 0.0195, 0.20),
    (-0.018, 1.406, 0.012, 0.0200, 0.06),
    (0.006, 1.418, 0.012, 0.0190, 0.24),
    (0.028, 1.410, 0.010, 0.0195, 0.04),
    (0.050, 1.406, 0.008, 0.0205, 0.18),
    (0.072, 1.394, 0.006, 0.0210, 0.06),
    (0.090, 1.368, 0.008, 0.0200, 0.22),
):
    kit.bang(*q)

for sg in (1, -1):
    # 臉頰兩側鬢髮
    kit.lock([
        (sg * 0.048, -0.030, 1.600),
        (sg * 0.092, -0.052, 1.542),
        (sg * 0.112, -0.058, 1.452),
        (sg * 0.112, -0.066, 1.355),
        (sg * 0.104, -0.072, 1.258),
    ], 0.0190, 0.06, lambda V: {'head': np.ones(len(V))}, 0.52, 7, 13)

    # 黑紅方形雙馬尾髮飾（立於兩側高處，對照三視圖剪影）
    rm = np.array(R(y=-sg * 28, z=sg * 12).to_3x3())
    head.add(box_vf((sg * 0.122, 0.032, 1.592), 0.022, 0.078, 0.088, rm), DARK, 'head', ao=0.30)
    head.add(box_vf((sg * 0.126, 0.032, 1.592), 0.024, 0.064, 0.074, rm), MAGENTA, 'head', ao=0.18)
    head.add(box_vf((sg * 0.128, 0.032, 1.592), 0.026, 0.048, 0.056, rm), DARK_D, 'head', ao=0.25)

    # 標誌性超長雙馬尾（每側 3 束有層次的流線長髮，垂至小腿／腳踝上方，綁定 4 節骨骼！）
    wt_fn = w_twintail('_L' if sg > 0 else '_R')
    # 主馬尾（最豐滿，末端微外揚）
    kit.lock([
        (sg * 0.126, 0.040, 1.578),
        (sg * 0.215, 0.074, 1.480),
        (sg * 0.278, 0.108, 1.280),
        (sg * 0.308, 0.132, 1.020),
        (sg * 0.328, 0.146, 0.720),
        (sg * 0.332, 0.156, 0.440),
        (sg * 0.370, 0.168, 0.240),
    ], 0.056, 0.02, wt_fn, 0.56, 8, 22, up=(0, 1, 0), prof=(0.68, 0.96, 1.18, 1.26, 1.16, 1.00, 0.84, 0.62, 0.34, 0.04), tip=0.82)
    # 內側副束（略短、向後收）
    kit.lock([
        (sg * 0.120, 0.058, 1.568),
        (sg * 0.185, 0.112, 1.440),
        (sg * 0.232, 0.156, 1.200),
        (sg * 0.254, 0.178, 0.900),
        (sg * 0.268, 0.188, 0.600),
        (sg * 0.248, 0.194, 0.350),
    ], 0.036, 0.26, wt_fn, 0.52, 6, 18, up=(0, 1, 0), prof=(0.60, 0.92, 1.12, 1.18, 1.04, 0.86, 0.62, 0.32, 0.04), tip=0.72)
    # 外側飛束（略飄逸）
    kit.lock([
        (sg * 0.134, 0.026, 1.566),
        (sg * 0.235, 0.048, 1.455),
        (sg * 0.312, 0.078, 1.240),
        (sg * 0.348, 0.102, 0.960),
        (sg * 0.376, 0.118, 0.680),
        (sg * 0.408, 0.134, 0.460),
    ], 0.024, 0.14, wt_fn, 0.48, 6, 16, up=(0, 1, 0), prof=(0.55, 0.92, 1.10, 1.05, 0.86, 0.62, 0.30, 0.04), tip=0.80)

# 後腦勺收束短髮
for x, r, k, z1 in ((0.0, 0.044, 0.08, 1.335), (0.046, 0.034, 0.16, 1.345), (-0.046, 0.034, 0.16, 1.345)):
    kit.lock([(x * 0.5, 0.042, 1.592), (x * 0.9, 0.116, 1.522), (x * 1.05, 0.132, 1.430), (x * 0.95, 0.118, z1)], r, k, 'head', 0.55, 6, 10, tip=0.45)

# ============================================================ H_Leek：比例誇張、色彩鮮明的大蔥（綁定 leek 骨，父骨 hand_R）
leek_b = Build('H_Leek')
# rest 座標：在右手掌心附近，沿 +Z 向上略向前微斜（握把位於 WR_R）
WR_R = W * (-1, 1, 1)
LH_BASE = WR_R + np.array([0.0, -0.028, -0.18])
LH_AXIS = np.array([0.0, -0.06, 1.0])
LH_AXIS /= np.linalg.norm(LH_AXIS)


def leek_col(t):
    if t < 0.28:
        return LEEK_ROOT
    if t < 0.52:
        k = (t - 0.28) / 0.24
        return tuple(np.array(LEEK_ROOT) * (1 - k) + np.array(LEEK_MID) * k)
    k = min(1.0, (t - 0.52) / 0.48)
    return tuple(np.array(LEEK_MID) * (1 - k) + np.array(LEEK_GREEN) * k)


# 主蔥白到蔥青莖
stalk_pts = [LH_BASE + LH_AXIS * (0.0 + i * 0.095) for i in range(6)]
stalk_r = [0.024, 0.028, 0.031, 0.032, 0.030, 0.029]
SV, SF = loft([sring(stalk_pts[i], (1, 0, 0), (0, 1, 0), stalk_r[i], stalk_r[i], 10) for i in range(len(stalk_pts))])
sv_cols = [leek_col(np.clip((v[2] - LH_BASE[2]) / 0.52, 0, 1)) for v in SV]
leek_b.add((SV, SF), None, 'leek', vcol=sv_cols, ao=0.28)

# 蔥根底部圓潤小白帽
leek_b.add(sphere(LH_BASE, 0.024, 8, 5), LEEK_ROOT, 'leek', ao=0.22)

# 頂端 3 支鮮明分叉綠蔥葉（對照三視圖誇張比例）
FORK_TOP = stalk_pts[-1] - LH_AXIS * 0.03
for d_vec, ln, r0, r1 in (
    (np.array([-0.34, -0.10, 0.93]), 0.34, 0.022, 0.015),
    (np.array([0.04, 0.08, 0.99]), 0.40, 0.024, 0.016),
    (np.array([0.36, -0.06, 0.93]), 0.31, 0.021, 0.014),
):
    d_n = d_vec / np.linalg.norm(d_vec)
    pts = [FORK_TOP, FORK_TOP + d_n * (ln * 0.45), FORK_TOP + d_n * ln]
    rads = [r0, (r0 + r1) * 0.52, r1]
    FV, FF = tube(pts, rads, 8, up=(0, 1, 0), cap=False)
    leek_b.add((FV, FF), lambda i, c: LEEK_DARK if c[2] > FORK_TOP[2] + ln * 0.65 else LEEK_GREEN, 'leek', fix=False, ao=0.25)
    # 頂端斜切蔥管內緣（淺青色）
    tip_c = pts[-1]
    ref = np.array([1, 0, 0]) if abs(d_n[0]) < 0.8 else np.array([0, 1, 0])
    s_ = np.cross(d_n, ref); s_ /= np.linalg.norm(s_)
    u_ = np.cross(s_, d_n)
    leek_b.add(loft([sring(tip_c, s_, u_, r1, r1, 8), sring(tip_c + d_n * 0.012, s_, u_, r1 * 0.62, r1 * 0.62, 8)]), LEEK_IN, 'leek', ao=0.12)

# ============================================================ H_Ring：左腕青色電子音頻環（自發光，綁定 forearm_L）
ring_b = Build('H_Ring')
WR_RING = E + AD * (L2 * 0.84)
ring_b.add(torus(WR_RING, AD, 0.060, 0.008, 20, 6), CYAN_HI, 'forearm_L', ao=0.0)
ring_b.add(torus(WR_RING + AD * 0.018, AD, 0.066, 0.004, 20, 5), CYAN, 'forearm_L', ao=0.0)

# ------------------------------------------------------------ 建立物件與烘 AO
mat = rk.material('MikuMat', rough=0.66, vcol=True)
mat_leek = rk.material('MikuLeek', rough=0.52, vcol=True)
mat_ring = rk.material('MikuRing', color=srgb(*CYAN), rough=0.22, metal=0.15, emission=srgb(*CYAN_HI))
OBS = {}
for b, ang, m in ((body, 42, mat), (head, 44, mat), (arms_b, 48, mat), (leek_b, 42, mat_leek), (ring_b, 42, mat_ring)):
    OBS[b.name] = b.finish(m, ang)

golden = np.pi * (3 - np.sqrt(5))
kk = np.arange(16)
rr = np.sqrt((kk + 0.5) / 16)
HEMI = np.stack([rr * np.cos(kk * golden), rr * np.sin(kk * golden), np.sqrt(1 - rr ** 2)], 1)


def bake_ao(builds, dist, low=0.34):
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


bake_ao([body, head, arms_b], 0.12, 0.34)
leek_b.paint(OBS['H_Leek'], np.ones(len(OBS['H_Leek'].data.vertices)))
ring_b.paint(OBS['H_Ring'], np.ones(len(OBS['H_Ring'].data.vertices)))
MESH = [OBS[n] for n in ('H_Body', 'H_Head', 'H_Arms', 'H_Leek', 'H_Ring')]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, 'TOTAL', sum(TRIS.values()))

# ============================================================ 骨架（標準人形 + 裙骨 + 每側 4 節雙馬尾 + leek + palm）
PALM0 = Vector((0, -0.260, 1.180))
bones = [
    ('root', (0, 0, 0), (0, 0, 0.2), None),
    ('hips', (0, 0.008, 0.845), (0, 0.008, 0.945), 'root'),
    ('spine', (0, 0.008, 0.945), (0, 0.006, 1.095), 'hips'),
    ('chest', (0, 0.006, 1.095), (0, 0.010, 1.305), 'spine'),
    ('neck', (0, 0.010, 1.310), (0, 0.004, 1.395), 'chest'),
    ('head', (0, 0.004, 1.395), (0, 0, 1.605), 'neck'),
    ('eye', EYE, EYE + Vector((0, -0.08, 0)), 'head'),
    ('palm', PALM0, PALM0 + Vector((0, -0.08, 0)), 'chest'),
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
        # 裙擺 4 片骨
        ('skF' + side, f((0.082, -0.072, 0.880)), f((0.105, -0.125, 0.610)), 'hips'),
        ('skB' + side, f((0.082, 0.082, 0.880)), f((0.105, 0.135, 0.610)), 'hips'),
        # 雙馬尾 4 節鏈條骨
        ('twintail1' + side, f((0.128, 0.042, 1.565)), f((0.268, 0.106, 1.245)), 'head'),
        ('twintail2' + side, f((0.268, 0.106, 1.245)), f((0.308, 0.136, 0.925)), 'twintail1' + side),
        ('twintail3' + side, f((0.308, 0.136, 0.925)), f((0.328, 0.152, 0.605)), 'twintail2' + side),
        ('twintail4' + side, f((0.328, 0.152, 0.605)), f((0.368, 0.168, 0.255)), 'twintail3' + side),
    ]
bones += [
    ('leek', tuple(WR_R + np.array([0.0, -0.015, 0.0])), tuple(WR_R + np.array([0.0, -0.045, 0.42])), 'hand_R'),
]
rig = Rig('MikuRig', bones)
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


def tails(p, back=0, spread=0, sway_x=0, sway_z=0, curl=0):
    """4 節雙馬尾自然流線擺動（總角度受控，向後飄逸不上捲成蠍尾）"""
    for sd, sg in (('_L', 1), ('_R', -1)):
        for i, w in ((1, 0.42), (2, 0.24), (3, 0.14), (4, 0.08)):
            ph = i * 0.65
            rx = back * w + math.sin(sway_x - ph) * (2.5 + 3.5 * (i * 0.25))
            ry = sg * (spread * w + curl * (i - 2.2) * 2.0) + math.sin(sway_z - ph) * (1.8 + 2.5 * (i * 0.25))
            p.rot(f'twintail{i}{sd}', x=rx, y=ry)


def skirt_sway(p, front=0, back=0, out=0):
    for sd, sg in (('_L', 1), ('_R', -1)):
        p.rot('skF' + sd, x=-front, y=sg * out)
        p.rot('skB' + sd, x=back, y=sg * out)


sway = lambda t, k=1, ph=0.0: math.sin(2 * math.pi * (t * k) - ph)
lerp_t = lambda a, b, k: tuple(x.lerp(y, k) if isinstance(x, Vector) else x + (y - x) * k for x, y in zip(a, b))
blend = lambda a, b, k: tuple(lerp_t(x, y, k) if isinstance(x, tuple) else x.lerp(y, k) for x, y in zip(a, b))
shift = lambda a, dx=0, dy=0, dz=0: (a[0] + V3(dx, dy, dz),) + a[1:]
put = lambda p, sd, tg, bone='chest': (arm(p, sd, (p.D(bone) if bone else Matrix.Identity(4)) @ tg[0], (p.D(bone).to_3x3() if bone else Matrix.Identity(3)) @ tg[1], (p.D(bone).to_3x3() if bone else Matrix.Identity(3)) @ tg[2], (p.D(bone).to_3x3() if bone else Matrix.Identity(3)) @ tg[3]), fingers(p, sd, tg[4]))

FG_RELAX = (18, 24, 24, 30, 12, 8, 12, 20, 26, 0, 0)
FG_GRIP = (72, 88, 76, 92, 46, 26, 36, 74, 90, 0, 0)
FG_OPEN = (4, 8, 6, 10, -6, -10, 6, 2, 8, 4, 0)
# 勝利比 YA（食指＋中指伸直分開，無名指小指握拳）
FG_PEACE = (0, 0, 82, 92, 42, 34, 24, 0, 0, -14, 14)

IDLE_R = (V3(-0.245, -0.145, 1.075), V3(0.08, -0.35, -0.92), V3(0.95, 0.12, 0.08), V3(-0.75, 0.55, -0.30), FG_GRIP)
IDLE_L = (V3(0.255, -0.055, 1.015), V3(0.22, -0.32, -0.92), V3(-0.90, -0.20, -0.20), V3(0.85, 0.45, -0.15), FG_RELAX)


# ============================================================ 第三人稱動畫（11 個）
def idle(t):
    p = rig.pose()
    b, b2 = sway(t), sway(t, 1, 0.8)
    p.rot('root')
    torso(p, (0, 0, -6), (0, 0, -0.005 * b), (-1, 0, 3), (-1 - 0.5 * b2, 0, 3), (1, 0, -3), (2 + 0.8 * b2, 2, -4))
    legs(p, (0.020, -0.015, 0), (-0.020, 0.015, 0), yaw=(8, 6))
    put(p, '_R', shift(IDLE_R, 0, 0, 0.010 * b2))
    put(p, '_L', shift(IDLE_L, 0, 0, 0.006 * b))
    p.rot('leek', x=8 + 4 * b2, y=-8)
    tails(p, back=4 + 3 * b, spread=6 + 3 * b2, sway_x=2 * math.pi * t, sway_z=2 * math.pi * t + 0.6)
    skirt_sway(p, front=2, back=2, out=2 + 1.5 * b)
    return p


def select(t):
    """選角／勝利站姿：左手比 YA、右手高舉大蔥（蔥葉朝上！）、活潑微笑"""
    p = rig.pose()
    b, b2 = sway(t), sway(t, 1, 0.9)
    p.rot('root')
    torso(p, (0, 3, -10), (0, 0, -0.006 * b), (-2, -2, 4), (-2 - 0.6 * b2, -2, 4), (2, 3, -6), (2 + 0.8 * b2, 6, -10))
    legs(p, (0.032, -0.038, 0), (-0.024, 0.024, 0), yaw=(12, 8))
    leek_up = (V3(-0.245, -0.145, 1.195), V3(0.10, -0.25, -0.95), V3(0.96, 0.08, 0.08), V3(-0.85, 0.45, -0.25), FG_GRIP)
    peace_l = (V3(0.225, -0.165, 1.325), V3(0.18, -0.18, 0.96), V3(-0.20, -0.96, 0.14), V3(0.85, 0.35, -0.35), FG_PEACE)
    put(p, '_R', shift(leek_up, 0, 0, 0.012 * b2))
    put(p, '_L', shift(peace_l, 0, 0, 0.010 * b))
    p.rot('leek', x=14 + 5 * b2, y=-12)
    tails(p, back=8 + 4 * b, spread=14 + 5 * b2, sway_x=2 * math.pi * t, sway_z=2 * math.pi * t + 0.8, curl=1)
    skirt_sway(p, front=4, back=4, out=5 + 2 * b)
    return p


def win(t):
    return select(t)


def run(t):
    """輕快跑動＋4 節雙馬尾自然向後飄動防穿模"""
    p = rig.pose()
    a = 2 * math.pi * t
    s, c = math.sin(a), math.cos(a)
    c2 = math.cos(2 * a - 0.3)
    p.rot('root', move=(0, 0, 0.034 * max(0, math.cos(2 * a)) ** 1.3))
    torso(p, (14, -3 * s, -9 * c), (0.008 * s, -0.015, -0.040 + 0.018 * c2), (6, 2 * s, 7 * c), (5 + 1.5 * c2, 2 * s, 8 * c), (-6, 0, -4 * c), (-10 - 1.5 * c2, 0, -4 * c))

    def leg(ph):
        return (keys(ph, (0, -0.24), (0.21, 0.02), (0.42, 0.28), (0.62, 0.24), (0.84, -0.18), (0.94, -0.26), (1, -0.24)),
                keys(ph, (0, 0.0), (0.30, 0.0), (0.42, 0.05), (0.60, 0.24), (0.80, 0.14), (0.93, 0.04), (1, 0.0)),
                keys(ph, (0, -10), (0.10, 0), (0.28, 6), (0.42, 44), (0.62, 52), (0.82, 4), (1, -10)))
    l, r = leg(t % 1.0), leg((t + 0.5) % 1.0)
    legs(p, (-0.022, l[0], l[1]), (0.022, r[0], r[1]), (l[2], r[2]), (-4, -4), 0.10)
    put(p, '_R', shift(IDLE_R, 0.01 * s, -0.06 * c, 0.02 * c2))
    put(p, '_L', shift(IDLE_L, -0.01 * s, 0.08 * c, 0.02 * c2))
    p.rot('leek', x=26 + 12 * c, y=-8)
    tails(p, back=48 + 8 * c2, spread=20 + 4 * s, sway_x=2 * a, sway_z=a + 0.5)
    skirt_sway(p, front=22 + 8 * max(0, s), back=28 + 8 * max(0, -s), out=10)
    return p


def jump(t):
    p = rig.pose()
    b = sway(t)
    p.rot('root')
    torso(p, (8, 0, -4), (0, 0, 0.006 * b), (4, 0, 2), (3, 0, 2), (0, 0, 0), (2 + b, 0, 0))
    legs(p, (-0.016, -0.10, 0.20 + 0.01 * b), (0.016, 0.11, 0.09 - 0.01 * b), (26 + 3 * b, 38 - 3 * b), (0, 0), 0.12)
    put(p, '_R', (V3(-0.265, -0.110, 1.190), V3(0.10, -0.30, -0.95), V3(0.95, 0.08, 0.08), V3(-0.85, 0.45, -0.25), FG_GRIP))
    put(p, '_L', (V3(0.265, -0.040, 1.150), V3(0.28, -0.22, -0.92), V3(-0.90, -0.15, -0.15), V3(0.85, 0.45, -0.15), FG_OPEN))
    p.rot('leek', x=18, y=-10)
    tails(p, back=32, spread=32 + 5 * b, sway_x=2 * math.pi * t, sway_z=2 * math.pi * t)
    skirt_sway(p, front=22, back=24, out=18)
    return p


def _throw(t, flip):
    """揮手擲出旋轉大蔥"""
    p = rig.pose()
    s = flip
    w = keys(t, (0, 0.0), (0.28, -1.0), (0.62, 1.0), (1.0, 0.0))
    p.rot('root')
    torso(p, (8 * max(0, w), 0, -18 * s * w), (0, -0.05 * max(0, w), -0.02 * abs(w)),
          (6 * abs(w), 0, -14 * s * w), (5 * abs(w), 0, -16 * s * w), (0, 0, 12 * s * w), (0, 0, 14 * s * w))
    legs(p, (0.032, -0.06 * max(0, w), 0), (-0.032, 0.06 * max(0, w), 0), yaw=(10, 8))
    wind = (V3(-0.25, 0.08, 1.24), V3(0.08, -0.20, -0.96), V3(0.95, 0.1, 0), V3(-0.8, 0.5, -0.2), FG_GRIP)
    fling = (V3(-0.16, -0.32, 1.18), V3(0.08, -0.78, -0.60), V3(0.95, 0.1, -0.1), V3(-0.8, 0.2, -0.5), FG_OPEN)
    target = wind if w < 0 else fling
    put(p, '_R', blend(IDLE_R, target, abs(w)))
    put(p, '_L', shift(IDLE_L, 0.03 * abs(w), 0.03 * max(0, w), 0.04))
    p.rot('leek', x=56 * max(0, w) - 18 * max(0, -w), y=-14 * s * w)
    tails(p, back=20 + 22 * abs(w), spread=12 + 8 * abs(w), sway_x=w * 1.4, sway_z=-w)
    skirt_sway(p, front=14 * max(0, w), back=16 * abs(w), out=10 * abs(w))
    return p


def throw(t):
    return _throw(t, 1)


def throw2(t):
    return _throw(t, -1)


def dash(t):
    """青色音符滑步衝刺：壓低前傾、雙馬尾水平後飄"""
    p = rig.pose()
    k = keys(t, (0, 0.45), (0.20, 1.0), (0.80, 1.0), (1.0, 0.30))
    p.rot('root', move=(0, 0, -0.06 * k))
    torso(p, (28 * k, 0, -8 * k), (0, -0.06 * k, -0.04 * k), (12 * k, 0, 4 * k), (10 * k, 0, 4 * k), (-14 * k, 0, 0), (-22 * k, 0, 4 * k))
    legs(p, (-0.015, -0.22 * k, 0.08 * k), (0.015, 0.24 * k, 0.14 * k), (-10 * k, 38 * k), (8, 8), 0.18)
    put(p, '_R', (V3(-0.26, 0.10 * k - 0.10, 1.08), V3(0.08, -0.35, -0.92), V3(0.95, 0.1, 0), V3(-0.7, 0.6, 0), FG_GRIP))
    put(p, '_L', (V3(0.24, -0.20 * k, 1.10), V3(0.1, -0.82, -0.55), V3(-0.9, 0.1, 0), V3(0.7, 0.6, 0), FG_OPEN))
    p.rot('leek', x=52 * k, y=-12 * k)
    tails(p, back=72 * k, spread=22 * k, sway_x=t * 6, sway_z=t * 5)
    skirt_sway(p, front=26 * k, back=44 * k, out=16 * k)
    return p


def sonic(t):
    """E 鍵超高速音浪：雙手前推釋放高頻電子音浪，雙馬尾受氣流大幅向後飄動"""
    p = rig.pose()
    k = keys(t, (0, 0.0), (0.14, 1.0), (0.88, 1.0), (1.0, 0.0))
    vib = math.sin(t * 42) * k
    p.rot('root')
    torso(p, (10 * k, 0, 0), (0, -0.05 * k + 0.01 * vib, -0.02 * k), (6 * k, 0, 0), (6 * k, 0, 0), (-6 * k, 0, 0), (-8 * k, 0, 0))
    legs(p, (0.045, -0.11 * k, 0), (-0.045, 0.13 * k, 0), yaw=(10, 10))
    push_r = (V3(-0.155, -0.335 + 0.015 * vib, 1.185), V3(0.05, -0.78, -0.62), V3(0.95, 0.05, -0.08), V3(-0.75, 0.25, -0.60), FG_GRIP)
    push_l = (V3(0.155, -0.345 - 0.015 * vib, 1.185), V3(-0.05, -0.78, -0.62), V3(-0.95, 0.05, -0.08), V3(0.75, 0.25, -0.60), FG_OPEN)
    put(p, '_R', blend(IDLE_R, push_r, k))
    put(p, '_L', blend(IDLE_L, push_l, k))
    p.rot('leek', x=26 * k + 8 * vib, y=-18 * k)
    tails(p, back=68 * k + 8 * vib, spread=28 * k + 6 * abs(vib), sway_x=t * 16, sway_z=t * 14)
    skirt_sway(p, front=8, back=34 * k + 6 * vib, out=16 * k)
    return p


def hit(t):
    p = rig.pose()
    k = keys(t, (0, 0.35), (0.16, 1), (0.45, 0.55), (1, 0))
    w = math.exp(-t * 4) * math.sin(t * 20)
    p.rot('root')
    torso(p, (-10 * k, 3 * w, -6 * k), (0, 0.06 * k, -0.04 * k), (-8 * k, 0, 0), (-8 * k, 4 * w, -6 * k), (8 * k, 0, 0), (14 * k, 5 * w, 8 * w))
    legs(p, (0.018, -0.05 * k, 0.04 * k), (-0.018, 0.12 * k, 0), (-12 * k, 8 * k), (6, 4 + 8 * k))
    put(p, '_R', shift(IDLE_R, -0.04, 0.06, -0.04))
    put(p, '_L', shift(IDLE_L, 0.04, 0.04, -0.04))
    tails(p, back=-16 * k, spread=20 * k, sway_x=w * 2)
    skirt_sway(p, front=10 * k, back=4 * k, out=8 * k)
    return p


def lose(t):
    p = rig.pose()
    k = keys(t, (0, 0), (0.35, 1), (1, 1))
    p.rot('root', move=(0, 0, -0.34 * k))
    torso(p, (22 * k, 0, -6 * k), (0, 0, -0.06 * k), (16 * k, 0, 4 * k), (14 * k, 0, 4 * k), (14 * k, 0, 0), (20 * k, -6 * k, -8 * k))
    legs(p, (-0.02, -0.12 * k, 0.08 * k), (0.02, 0.16 * k, 0.20 * k), (28 * k, 55 * k), (6, 6), 0.18)
    put(p, '_R', shift(IDLE_R, -0.04 * k, 0.02 * k, -0.16 * k))
    put(p, '_L', shift(IDLE_L, -0.02 * k, -0.02 * k, -0.18 * k))
    p.rot('leek', x=-70 * k)
    tails(p, back=-10 * k, spread=26 * k)
    skirt_sway(p, front=22 * k, back=16 * k, out=22 * k)
    return p


# ============================================================ 第一人稱動畫（右下角大蔥＋左腕青色音頻環）
cam = lambda x, y, d: EYE + V3(-x, -d, y)
cdir = lambda x, y, d: V3(-x, -d, y)


def fp_base(p):
    p.rot('root')
    for sd, sh in (('_R', (0.20, -0.30, -0.02)), ('_L', (-0.22, -0.32, -0.02))):
        p.rot('clavicle' + sd, move=cam(*sh) - side_vec(S, sd))


def fpt(sg, pos, f, n, pole, g):
    m = lambda v: (sg * v[0], v[1], v[2])
    return (cam(*m(pos)), cdir(*m(f)), cdir(*m(n)), cdir(*m(pole)), g)


fput = lambda p, sd, tg: put(p, sd, tg, bone=None)
FP_R_REST = fpt(1, (0.285, -0.255, 0.425), (-0.18, -0.62, -0.76), (-0.95, 0.18, 0.12), (0.85, -0.65, -0.1), FG_GRIP)
FP_L_REST = fpt(-1, (0.265, -0.295, 0.380), (0.22, 0.32, 0.92), (0.85, -0.42, 0.18), (0.8, -0.7, 0), FG_OPEN)
FP_L_HIDE = fpt(-1, (0.36, -0.50, 0.12), (-0.2, 0.1, 1), (-0.8, -0.6, 0), (0.8, -0.7, 0), FG_RELAX)


def fp_idle(t):
    p = rig.pose()
    fp_base(p)
    b = sway(t)
    fput(p, '_R', shift(FP_R_REST, -0.004 * b, 0, 0.008 * sway(t, 1, 0.8)))
    fput(p, '_L', FP_L_HIDE)
    p.rot('leek', x=-12 + 4 * b, y=-12)
    return p


def fp_run(t):
    p = rig.pose()
    fp_base(p)
    c = math.cos(2 * math.pi * t)
    fput(p, '_R', shift(FP_R_REST, -0.016 * c, 0.022 * abs(c), 0.020 * c))
    fput(p, '_L', FP_L_HIDE)
    p.rot('leek', x=-16 + 10 * c, y=-14)
    return p


def _fp_throw(t, flip):
    p = rig.pose()
    fp_base(p)
    s = flip
    w = keys(t, (0, 0), (0.28, -1), (0.62, 1), (1, 0))
    fput(p, '_R', shift(FP_R_REST, -0.08 * s * w, -0.08 * max(0, w) + 0.06 * max(0, -w), 0.08 * abs(w)))
    fput(p, '_L', FP_L_HIDE)
    p.rot('leek', x=48 * max(0, w) - 24 * max(0, -w), y=-16 * s * w)
    return p


def fp_throw(t):
    return _fp_throw(t, 1)


def fp_throw2(t):
    return _fp_throw(t, -1)


def fp_dash(t):
    p = rig.pose()
    fp_base(p)
    k = keys(t, (0, 0.35), (0.24, 1), (0.8, 1), (1, 0.25))
    fput(p, '_R', shift(FP_R_REST, 0.04 * k, -0.05 * k, -0.03 * k))
    fput(p, '_L', blend(FP_L_HIDE, fpt(-1, (0.20, -0.19, 0.48), (0.2, 0.25, 0.94), (0.88, -0.25, 0.25), (0.8, -0.7, 0), FG_OPEN), k))
    p.rot('leek', x=26 * k, y=-18 * k)
    return p


def fp_sonic(t):
    p = rig.pose()
    fp_base(p)
    k = keys(t, (0, 0), (0.14, 1), (0.88, 1), (1, 0))
    vib = math.sin(t * 42) * k
    r_push = fpt(1, (0.22, -0.20 + 0.012 * vib, 0.49), (-0.12, -0.45, -0.88), (-0.92, 0.20, 0.16), (0.85, -0.6, -0.1), FG_GRIP)
    l_push = fpt(-1, (0.20, -0.18 - 0.012 * vib, 0.50), (0.12, 0.22, 0.96), (0.88, -0.28, 0.20), (0.8, -0.7, 0), FG_OPEN)
    fput(p, '_R', blend(FP_R_REST, r_push, k))
    fput(p, '_L', blend(FP_L_HIDE, l_push, k))
    p.rot('leek', x=16 * k + 8 * vib, y=-16 * k)
    return p


CLIPS = [
    ('idle', 2.4, idle, 4, True),
    ('select', 2.4, select, 4, True),
    ('win', 2.4, win, 4, True),
    ('run', 0.66, run, 1, True),
    ('jump', 1.2, jump, 3, True),
    ('hit', 0.40, hit, 1, False),
    ('lose', 1.30, lose, 2, False),
    ('throw', 0.34, throw, 1, False),
    ('throw2', 0.34, throw2, 1, False),
    ('dash', 0.24, dash, 1, False),
    ('sonic', 1.60, sonic, 2, False),
    ('fp_idle', 2.4, fp_idle, 4, True),
    ('fp_run', 0.66, fp_run, 1, True),
    ('fp_throw', 0.34, fp_throw, 1, False),
    ('fp_throw2', 0.34, fp_throw2, 1, False),
    ('fp_dash', 0.24, fp_dash, 1, False),
    ('fp_sonic', 1.60, fp_sonic, 2, False),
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
    exact_time(OUT, {'run': 0.66, 'fp_run': 0.66, 'throw': 0.34, 'fp_throw': 0.34, 'throw2': 0.34, 'fp_throw2': 0.34, 'dash': 0.24, 'fp_dash': 0.24})
    print('EXPORTED', OUT, os.path.getsize(OUT), 'bytes')


def rest(on):
    rig.ob.data.pose_position = 'REST' if on else 'POSE'


def visible(names):
    for o in MESH:
        o.hide_render = o.name not in names


ALL = ['H_Body', 'H_Head', 'H_Arms', 'H_Leek', 'H_Ring']


def previews(out, sets):
    os.makedirs(out, exist_ok=True)
    cam_o, extra = rk.studio(bg=(0.64, 0.72, 0.76), res=(420, 620))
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
        sheet([('throw', 5, v(-25)), ('dash', 3, v(70)), ('sonic', 12, v(-35)), ('run', 5, v(80))], 'action', 4)
    if 'face' in sets:
        res(420, 420)
        sheet([('select', 0, dict(yaw=0, pitch=0, dist=3, target=(0, 0, 1.50), ortho=0.68)),
               ('idle', 0, dict(yaw=35, pitch=0, dist=3, target=(0, 0, 1.50), ortho=0.72))], 'face', 2)
    if 'fp' in sets:
        floor.hide_render = True
        res(400, 225)
        sheet([(c, f, None, ['H_Arms', 'H_Leek', 'H_Ring']) for c, f in
               [('fp_idle', 0), ('fp_throw', 5), ('fp_dash', 3), ('fp_sonic', 12)]], 'fp', 2)
        floor.hide_render = False
    if 'check' in sets:
        print('MAX_WRIST_ERR_MM', f'{max(MISS) * 1000:.1f}')


if MODE == 'preview':
    previews(ARGS[1], (ARGS[2] if len(ARGS) > 2 else 'views,action,face,fp,check').split(','))
