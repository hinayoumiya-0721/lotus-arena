"""五條悟 (Satoru Gojo) Mod 模型建置腳本（由 blender/jiyue.py 複製改造）
嚴格沿用原版骨架 (JiyueRig) 骨頭名稱、階層與全部 20 個動畫片段，不修改任何主程式或原版檔案。
用法:
  blender -b -P mods/gojo/build_gojo.py -- export                   建模、烘動畫、輸出 mods/gojo/gojo_mod.glb 與 .blend
  blender -b -P mods/gojo/build_gojo.py -- preview <目錄> [集合]     只算預覽圖
      集合: views face pose anims1 anims2 fp check（逗號串接，預設全部）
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

import rigkit as rk
from rigkit import R, Rig, frame_from, keys, lerp, smoothstep, srgb

OUT = os.path.join(HERE, 'gojo_mod.glb')
BLEND_OUT = os.path.join(HERE, 'gojo_mod.blend')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 顏色（sRGB 0-255）
SKIN = (242, 214, 194)
SKIN_D = (212, 174, 152)
HAIR_BASE = (232, 236, 244)
HAIR_HI = (248, 250, 255)
HAIR_SH = (182, 192, 210)
BLINDFOLD = (22, 24, 30)
BLINDFOLD_D = (12, 13, 18)
BLINDFOLD_L = (36, 39, 48)
UNIFORM = (20, 25, 38)
UNIFORM_D = (12, 15, 24)
UNIFORM_L = (32, 40, 58)
GOLD = (230, 184, 72)
GOLD_L = (250, 212, 112)
PANTS = (18, 21, 30)
PANTS_L = (28, 33, 46)
SHOE = (18, 19, 24)
SHOE_L = (32, 34, 42)
SOLE = (10, 10, 14)
EYE_BLUE = (72, 198, 255)
EYE_GLOW = (195, 244, 255)
EYE_DEEP = (22, 72, 148)
CE_GLOW = (90, 210, 255)

# ------------------------------------------------------------ 關節位置（左側，公尺 — 與原版完全一致）
ARM_A = math.radians(43)
AD = np.array([math.sin(ARM_A), 0.0, -math.cos(ARM_A)])       # 手臂方向 = 手指方向
AN = np.array([-math.cos(ARM_A), 0.0, -math.sin(ARM_A)])      # 掌心法線
AT = np.array([0.0, -1.0, 0.0])                               # 拇指側
S = np.array([0.176, 0.012, 1.400])
L1, L2 = 0.285, 0.262
E = S + AD * L1
W = E + AD * L2
HIP = np.array([0.092, 0.008, 0.935])
KNEE = np.array([0.112, -0.004, 0.508])
ANK = np.array([0.128, 0.022, 0.100])
SPLAY = math.radians(10)
EYE = Vector((0, -0.125, 1.680))
# 手部座標 (u 指尖方向, v 拇指側, w 掌心方向)；A 食指、M 中指、B 無名指＋小指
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
        up_v = np.asarray(up, float)
        if abs(d @ up_v) > 0.96:
            up_v = np.array([0.0, 1.0, 0.0]) if abs(d[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
        s = np.cross(d, up_v)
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


def spike(base, direction, length, rx, ry, bend=None, n=5, tilt_tip=0.0):
    """建立俐落低面數漸細碎髮尖束（回傳 V, F, t_per_vert 0=根部..1=髮尾）"""
    base = np.asarray(base, float)
    d = np.asarray(direction, float)
    d /= np.linalg.norm(d)
    up_ref = np.array([0.0, -1.0, 0.0]) if abs(d[1]) < 0.85 else np.array([1.0, 0.0, 0.0])
    s = np.cross(d, up_ref)
    s /= np.linalg.norm(s)
    u = np.cross(s, d)
    b = np.zeros(3) if bend is None else np.asarray(bend, float)
    # 根部略厚、中段挺括、髮尾俐落收尖
    stations = [
        (0.00, 0.88, 0.85),
        (0.28, 1.00, 0.96),
        (0.62, 0.68, 0.64),
        (0.86, 0.30, 0.28),
    ]
    rings = []
    t_vals = []
    for t, sx, sy in stations:
        c = base + d * (length * t) + b * (t * t)
        # 微微沿側向或前向展寬成刀鋒感
        rings.append(sring(c, s, u, rx * sx, ry * sy, n, p=1.8, ph=math.pi / n + tilt_tip * t))
        t_vals += [t] * n
    tip = base + d * length + b
    V, F = loft(rings, cap0=True, cap1=False)
    tip_i = len(V)
    V = np.concatenate([V, [tip]])
    t_vals.append(1.0)
    b0 = (len(rings) - 1) * n
    F = F + [(b0 + j, b0 + (j + 1) % n, tip_i) for j in range(n)]
    return V, F, np.array(t_vals)


# ------------------------------------------------------------ 網格累積器
class Build:
    def __init__(self, name):
        self.name = name
        self.xf = None
        self.v, self.f, self.c, self.sm, self.w, self.k = [], [], [], [], [], []

    def add(self, VF, color, weight, mirror=False, smooth=True, fix=True, vcol=None, ao=1.0):
        """color: 顏色或 fn(面序, 面心)；weight: 骨名或 fn(V)->{骨:權重}；vcol: 每頂點顏色；ao: 陰影強度"""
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
        """ao: 每頂點 0..1，寫入面角顏色"""
        li = np.empty(len(ob.data.loops), dtype=np.int32)
        ob.data.loops.foreach_get('vertex_index', li)
        c = np.array([x for f in self.c for x in f])
        ao = 1 - (1 - ao) * np.concatenate(self.k)
        k = ao[li][:, None]
        c = c * (np.array([0.46, 0.48, 0.56]) * (1 - k) + k)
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
    """把折線（投影前的 3D 點）沿 d 投到表面，做成貼身帶子。"""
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
    """2D 圖樣 (右, 上) -> 切細 -> 沿 d 投影。"""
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
    return mix(w, {'neck': 1.0}, 0.65 * smoothstep(1.455, 1.525, z))


def w_skirt(V):
    """修身制服短下襬：跟骨盆，左右略帶大腿"""
    x, y, z = V.T
    k = smoothstep(0.0, 0.16, 1.04 - z)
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
    f = 1 - smoothstep(0.09, 0.145, z)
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


# ============================================================ J_Body：五條悟高專深藍黑立領制服
body = Build('J_Body')
FRONT, BACK = (0, 1, 0), (0, -1, 0)
N_T = 24
# 修身軀幹＋貼合高領（z=1.46 ~ 1.536）
#         z      半寬    前     後
TORSO = [
    (0.955, 0.142, 0.099, 0.106),
    (1.020, 0.141, 0.099, 0.104),
    (1.070, 0.140, 0.100, 0.102),
    (1.120, 0.144, 0.105, 0.104),
    (1.180, 0.156, 0.114, 0.108),
    (1.245, 0.169, 0.123, 0.113),
    (1.305, 0.181, 0.129, 0.119),
    (1.355, 0.185, 0.124, 0.120),
    (1.395, 0.184, 0.112, 0.118),
    (1.425, 0.174, 0.096, 0.110),
    (1.452, 0.142, 0.080, 0.095),
    (1.474, 0.092, 0.069, 0.082),
    (1.490, 0.069, 0.063, 0.072),
    (1.516, 0.068, 0.062, 0.070),
    (1.535, 0.069, 0.062, 0.070),  # 立領上緣
    (1.536, 0.060, 0.055, 0.063),  # 立領上翻內緣
    (1.488, 0.056, 0.050, 0.056),  # 收口回頸部
]
trs = []
for i, (z, hw, yf, yb) in enumerate(TORSO):
    q = sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.3, 0, yb)
    if 2 < i < 8:
        a = 2 * np.pi * np.arange(N_T) / N_T - np.pi / 2
        q[:, :2] *= (1 + 0.014 * np.cos(3 * a) * math.cos(i * 1.9) + 0.010 * np.cos(5 * a) * math.sin(i * 2.3))[:, None]
    trs.append(q)
TV, TF = tri_sym(*loft(trs))


def torso_col(i, c):
    ring = i // (N_T * 2)
    if ring >= 14:
        return UNIFORM_D
    if ring in (12, 13):
        return UNIFORM_L if c[1] < 0 else UNIFORM
    return UNIFORM


body.add((TV, TF), torso_col, w_torso, ao=0.65)
TT = bvh_of((TV, TF))

# 前襟細緻立體門襟線（由領口略斜/直下至下襬，層次分明）
body.add(ribbon(TT, [(0.008, 0, 1.533), (0.008, 0, 1.482), (0.004, 0, 1.380), (0.002, 0, 1.070)], FRONT, 0.011, 0.0032, 0.022), UNIFORM_L, w_torso, fix=False, ao=0.5)
body.add(ribbon(TT, [(0.016, 0, 1.533), (0.016, 0, 1.482), (0.012, 0, 1.380), (0.010, 0, 1.070)], FRONT, 0.0035, 0.0040, 0.022), UNIFORM_D, w_torso, fix=False, ao=0.4)
# 背面中線縫線（加密採樣並緊貼背部曲線）
body.add(ribbon(TT, [(0, 0, 1.528), (0, 0, 1.480), (0, 0, 1.420), (0, 0, 1.340), (0, 0, 1.240), (0, 0, 1.140), (0, 0, 1.080)], BACK, 0.0042, 0.0018, 0.020), UNIFORM_L, w_torso, fix=False, ao=0.5)

# 左領口單顆小金色鈕扣（角色左側 +X）
h_btn, n_btn = cast(TT, (0.034, -0.5, 1.510), FRONT)
n_btn = np.array(n_btn if n_btn.y < 0 else -n_btn)
n_btn /= np.linalg.norm(n_btn)
body.add(cyl(np.array(h_btn), n_btn, [(0.001, 0.0092), (0.0052, 0.0092), (0.0074, 0.0064), (0.0082, 0.0032)], 10),
         lambda i, c: GOLD_L if i // 10 >= 1 else GOLD, w_torso, ao=0.12)

# 修身上衣短下襬（直筒略收，貼合長褲）
N_K = 24
KZ_ = [0.875, 0.92, 0.97, 1.02, 1.08]
K_HW = [0.168, 0.164, 0.159, 0.149, 0.136]
K_YF = [0.130, 0.126, 0.120, 0.111, 0.098]
K_YB = [0.138, 0.134, 0.128, 0.118, 0.104]


def hem_z(a):
    return 0.892 - 0.010 * math.cos(a)


def skirt_pt(a, u, g=0.0):
    z = lerp(1.075, hem_z(a), u)
    f = [np.interp(z, KZ_, k) + g for k in (K_HW, K_YF, K_YB)]
    c, s = math.cos(a), math.sin(a)
    w = 1 + 0.014 * u * math.sin(6 * a + 0.4)
    p = 2 / 2.25
    return np.array([np.sign(c) * abs(c) ** p * f[0] * w, -np.sign(s) * abs(s) ** p * (f[1] if s > 0 else f[2]) * w, z])


kr = [(0, 0), (0.34, 0), (0.68, 0), (0.95, 0), (1.0, 0.0005), (1.0, -0.006), (0.65, -0.007), (0.32, -0.007)]
body.add(loft([np.array([skirt_pt(2 * math.pi * j / N_K, u, g) for j in range(N_K)]) for u, g in kr], False, False),
         lambda i, c: UNIFORM if i // N_K < 3 else (UNIFORM_L if i // N_K == 3 else UNIFORM_D), w_skirt, ao=0.6)

# 脖子（藏於立領內側並上連頭部）
NECK = [(1.460, 0.016, 0.055), (1.490, 0.012, 0.051), (1.530, 0.006, 0.050), (1.570, 0.0, 0.050)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.02, 12, 2.1) for z, y, r in NECK]), SKIN, w_neck, ao=0.75)

# 骨盆
PELV = [(1.00, 0.136, 0.092, 0.100), (0.950, 0.148, 0.096, 0.108), (0.900, 0.150, 0.095, 0.110),
        (0.855, 0.126, 0.086, 0.102), (0.820, 0.078, 0.064, 0.080), (0.802, 0.036, 0.042, 0.050)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 16, 2.4, 0, yb) for z, hw, yf, yb in PELV]), PANTS, w_pelvis, ao=0.35)

# 修身直筒深色長褲
N_L = 14
LEG = [
    (0.975, 0.066, 0.080),
    (0.930, 0.076, 0.090),
    (0.860, 0.078, 0.088),
    (0.770, 0.073, 0.080),
    (0.670, 0.066, 0.072),
    (0.580, 0.060, 0.065),
    (0.508, 0.058, 0.062),
    (0.420, 0.057, 0.061),
    (0.320, 0.054, 0.058),
    (0.220, 0.049, 0.053),
    (0.150, 0.045, 0.049),
    (0.130, 0.043, 0.047),
    (0.122, 0.039, 0.043),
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
        r = sring(c, (1, 0, 0), (0, -1, 0), rx, ry, N_L, 2.1)
        if 3 < i < 10:
            r = c + (r - c) * (1 + 0.012 * np.sin(2 * a + i * 2.0))[:, None]
        rs.append(r)
    return rs


body.add(tri_sym(*loft(leg_rings())), lambda i, c: PANTS_L if abs(c[0]) > 0.14 and c[1] < 0 else PANTS, w_leg, mirror=True, ao=0.55)

# 俐落深色襪口／腳踝銜接（無綁帶靴）
ANK_CUFF = [(0.080, 0.037, 0.043), (0.115, 0.038, 0.044), (0.138, 0.041, 0.046)]
body.add(loft([sring(leg_c(z), (1, 0, 0), (0, -1, 0), rx, ry, 12) for z, rx, ry in ANK_CUFF]), SOLE, w_leg, mirror=True, ao=0.5)

ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())


def foot(P):
    return np.asarray(P) @ ZS.T + (ANK[0], ANK[1], 0)


# 低筒黑色皮鞋（保留貼地高度與長度比例）
#         y      半寬    底     頂
SHOE_S = [
    (0.082, 0.020, 0.028, 0.072),
    (0.068, 0.032, 0.022, 0.094),
    (0.040, 0.036, 0.020, 0.098),
    (0.002, 0.037, 0.020, 0.096),
    (-0.028, 0.038, 0.019, 0.086),
    (-0.058, 0.040, 0.017, 0.074),
    (-0.090, 0.043, 0.016, 0.062),
    (-0.126, 0.042, 0.016, 0.053),
    (-0.158, 0.036, 0.016, 0.046),
    (-0.183, 0.026, 0.018, 0.040),
    (-0.197, 0.013, 0.022, 0.033),
]
SHOE_S = [(y * 1.09, hw * 1.06, z0, z1 * 1.02) for y, hw, z0, z1 in SHOE_S]
N_S = 10


def shoe():
    rs = []
    for y, hw, z0, z1 in SHOE_S:
        r = sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, N_S, 2.35)
        r[:, 0] *= 1 - 0.24 * np.clip((r[:, 2] - 0.042) / 0.055, 0, 1)
        rs.append(r)
    V, F = loft(rs)
    return foot(V), F


def sole():
    rs = []
    for z, g in ((0.0, 0.0005), (0.011, 0.0035), (0.023, 0.0028)):
        side = [(hw + g, y) for y, hw, *_ in SHOE_S]
        pts = [(0, 0.0935 + g)] + side + [(0, -0.219 - g)] + [(-x, y) for x, y in side[::-1]]
        o = []
        for x, y in pts:
            lift = 0.008 * (1 - smoothstep(-0.20, -0.12, y))
            o.append((x, y, z + (lift if z < 0.01 else lift * 0.7)))
        rs.append(o)
    V, F = loft(rs)
    return foot(V), F


body.add(shoe(), lambda i, c: SHOE_L if c[2] > 0.045 else SHOE, 'foot_L', mirror=True, ao=0.45)
body.add(sole(), SOLE, 'foot_L', mirror=True, ao=0.45)

# ============================================================ J_Arms：完整深藍黑長袖 + 乾淨裸手
arms_b, mark_b = Build('J_Arms'), Build('J_Mark')


def arm_ring(s, r, n=12, flat=1.0, p=2.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n, p)


# 完整貼身制服長袖（從肩延伸至手腕 s=0.538，含收口袖邊）
SLV = [
    (-0.060, 0.018),
    (-0.044, 0.032),
    (-0.016, 0.044),
    (0.024, 0.052),
    (0.080, 0.055),
    (0.160, 0.054),
    (0.240, 0.052),
    (0.300, 0.050),
    (0.360, 0.048),
    (0.430, 0.043),
    (0.495, 0.037),
    (0.518, 0.0385),  # 袖口翻折微鼓
    (0.538, 0.0375),  # 袖口外緣
    (0.540, 0.0325),  # 袖口內收
    (0.505, 0.0290),
]
N_A = 14
sv = []
for i, (s, r) in enumerate(SLV):
    q = arm_ring(s, r, N_A, 1.0 if s < 0.46 else 1.08)
    if 3 <= i <= 10:
        a = 2 * np.pi * np.arange(N_A) / N_A
        c = S + AD * s
        q = c + (q - c) * (1 + 0.014 * np.sin(3 * a + i * 1.7))[:, None]
    sv.append(q)
arms_b.add(tri_sym(*loft(sv)), lambda i, c: UNIFORM_D if i // (N_A * 2) >= 12 else (UNIFORM_L if i // (N_A * 2) == 11 else UNIFORM), w_arm, mirror=True, ao=0.55)

# 手腕皮膚過渡（避免袖口內側看到破洞）
WRIST_SKIN = [(0.500, 0.0305), (0.525, 0.0295), (0.548, 0.0290)]
arms_b.add(loft([arm_ring(s, r, 12, 1.08) for s, r in WRIST_SKIN]), SKIN, w_arm, mirror=True, ao=0.65)


def pring(u, v0, v1, th, w0=0.0, n=12, p=2.7):
    return sring(hand_pt(u, (v0 + v1) / 2, w0), AT, AN, (v1 - v0) / 2, th / 2, n, p)


HK = 1.075
PALM = [tuple(HK * x for x in r) for r in
        ((-0.034, -0.0220, 0.0220, 0.035, 0), (-0.013, -0.0230, 0.0230, 0.034, 0),
         (0.011, -0.0275, 0.0280, 0.032, 0.001), (0.037, -0.0345, 0.0355, 0.032, 0.001),
         (0.061, -0.0375, 0.0375, 0.029, 0), (0.080, -0.0378, 0.0378, 0.024, -0.002),
         (0.092, -0.0355, 0.0355, 0.015, -0.004))]
PV, PF = loft([pring(*r) for r in PALM])
arms_b.add((PV, PF), SKIN, w_arm, mirror=True, ao=0.6)


def finger(v, vt, r, kn, jt, tip, wf, w0=-0.004):
    rows = [(kn - 0.019, r * 0.95), (kn - 0.002, r * 1.12), (kn + 0.015, r * 1.0),
            (jt - 0.008, r * 0.97), (jt, r * 1.04), (jt + 0.009, r * 0.95),
            (tip - 0.014, r * 0.87), (tip - 0.004, r * 0.64), (tip, r * 0.28)]
    rs = []
    for u, q in rows:
        k = max(0.0, (u - kn) / (tip - kn))
        rs.append(sring(hand_pt(u, v + (vt - v) * k, w0 + 0.002 * k), AT, AN, q, q, 6, ph=0.3))
    arms_b.add(loft(rs), SKIN, wf, mirror=True, ao=0.6)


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

# J_Mark：大招/勝利時的冰藍咒力袖口環與手背微光幾何線
for s0, rad in ((0.520, 0.0410), (0.502, 0.0405)):
    mark_b.add(loft([arm_ring(s0 + d, rad, 12, 1.08) for d in (-0.0018, 0.0018)], False, False), CE_GLOW, w_arm, mirror=True)
HP = [hand_pt(0.052 + a, b, -0.0185) for a, b in ((0.012, 0), (0, 0.013), (-0.012, 0), (0, -0.013))]
for i in range(4):
    mark_b.add(tube([HP[i], HP[(i + 1) % 4]], 0.0013, 4, up=tuple(AN)), CE_GLOW, 'hand_L', mirror=True)

# ============================================================ J_Head：臉部、六眼（隱藏於眼罩下）、銀白豎起碎髮
head = Build('J_Head')
CHIN = 1.492
H_SC = np.array([0.965, 0.970, 0.96])


def head_xf(V):
    V = np.array(V, float)
    V[..., 2] = np.where(V[..., 2] < 1.60, 1.60 - (1.60 - V[..., 2]) * 0.95, V[..., 2])
    return (V - (0, 0, CHIN)) * H_SC + (0, 0, 1.524)


head.xf = head_xf
N_H = 26
#        z      半寬    前      後     指數
HEAD = [
    (1.492, 0.019, 0.090, -0.052, 2.0),
    (1.497, 0.032, 0.1035, -0.034, 2.2),
    (1.510, 0.045, 0.1085, -0.012, 2.3),
    (1.524, 0.055, 0.1085, 0.016, 2.35),
    (1.538, 0.0635, 0.1060, 0.044, 2.35),
    (1.553, 0.0710, 0.1075, 0.066, 2.35),
    (1.580, 0.0805, 0.1050, 0.088, 2.35),
    (1.608, 0.0865, 0.1030, 0.100, 2.35),
    (1.636, 0.0905, 0.1005, 0.106, 2.35),
    (1.660, 0.0920, 0.1035, 0.109, 2.35),
    (1.684, 0.0890, 0.0985, 0.107, 2.3),
    (1.704, 0.081, 0.088, 0.099, 2.3),
    (1.722, 0.063, 0.068, 0.078, 2.2),
    (1.733, 0.036, 0.040, 0.046, 2.0),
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


def face_tone(V):
    out = []
    for x, y, z in V:
        c = np.array(SKIN, float)
        k = 1 - smoothstep(1.495, 1.535, z)
        out.append(c * (1 - 0.10 * k))
    return np.array(out)


head.add((HV, HF), None, 'head', vcol=face_tone(HV), ao=0.75)
FT = bvh_of((HV, HF))

# 鼻子（俐落挺直）
nz = np.array([
    (0, -0.099, 1.648), (0, -0.111, 1.622), (0, -0.1295, 1.594), (0, -0.121, 1.586), (0, -0.100, 1.583),
    (0.0062, -0.098, 1.638), (0.0100, -0.100, 1.616), (0.0110, -0.116, 1.592), (0.0150, -0.100, 1.590),
    (-0.0062, -0.098, 1.638), (-0.0100, -0.100, 1.616), (-0.0110, -0.116, 1.592), (-0.0150, -0.100, 1.590),
])
nf = [(0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 7), (3, 4, 8, 7), (6, 7, 8)]
nf += [tuple({5: 9, 6: 10, 7: 11, 8: 12}.get(i, i) for i in f)[::-1] for f in nf]
nf = face_to(nz, nf, (0, -1, 0))[1]
nv = [SKIN, (250, 228, 212), (252, 228, 212), SKIN_D, SKIN_D] + [SKIN, SKIN, SKIN_D, SKIN_D] * 2
head.add((nz, nf), None, 'head', fix=False, vcol=nv, ao=0.35)


def fdecal(pts, off, col, mirror=False, b=head):
    b.add(decal(FT, pts, [tuple(range(len(pts)))], FRONT, off, 0.02, 0.02), col, 'head', mirror=mirror, fix=False, ao=0.25)


def circ(cx, cz, rx, rz, n, top=9.0):
    return [(cx + rx * math.cos(a), cz + min(top, rz * math.sin(a))) for a in np.linspace(0, 2 * math.pi, n + 1)[:-1]]


# 六眼（雙眼對稱，隱藏在獨立眼罩網格 J_Head_1 之下）
EX, EZ = 0.0385, 1.6365
fdecal([(EX + x, EZ + z) for x, z in ((-0.0170, -0.0034), (-0.010, 0.0038), (0.002, 0.0064), (0.012, 0.0056),
                                       (0.0190, 0.0026), (0.011, -0.0046), (-0.002, -0.0060), (-0.012, -0.0052))],
       0.0009, (246, 248, 255), mirror=True)
IX, IZ = EX + 0.0004, EZ + 0.0002
fdecal(circ(IX, IZ, 0.0074, 0.0076, 12, 0.0062), 0.0014, EYE_DEEP, mirror=True)
fdecal(circ(IX, IZ - 0.0003, 0.0061, 0.0062, 12, 0.0054), 0.0018, EYE_BLUE, mirror=True)
fdecal(circ(IX, IZ - 0.0004, 0.0041, 0.0042, 10, 0.0040), 0.0022, EYE_GLOW, mirror=True)
fdecal(circ(IX, IZ, 0.0021, 0.0022, 8), 0.0026, EYE_DEEP, mirror=True)
fdecal(circ(IX + 0.0022, IZ + 0.0024, 0.0015, 0.0015, 6), 0.0030, (255, 255, 255), mirror=True)
# 銀白上睫毛與眉毛（五條悟標誌細節）
head.add(ribbon(FT, [(EX - 0.0190, 0, EZ - 0.0036), (EX - 0.010, 0, EZ + 0.0044), (EX + 0.002, 0, EZ + 0.0070),
                     (EX + 0.012, 0, EZ + 0.0064), (EX + 0.0215, 0, EZ + 0.0028)],
                FRONT, lambda t: 0.0030 + 0.0024 * math.sin(math.pi * min(1, t * 0.8 + 0.1)), 0.0028, 0.018, False),
         HAIR_HI, 'head', mirror=True, fix=False, ao=0.15)
head.add(ribbon(FT, [(EX - 0.0180, 0, 1.6615), (EX - 0.002, 0, 1.6660), (EX + 0.012, 0, 1.6656), (EX + 0.027, 0, 1.6600)],
                FRONT, lambda t: 0.0072 - 0.0040 * t ** 2, 0.0022, 0.012, False),
         HAIR_BASE, 'head', mirror=True, fix=False, ao=0.20)

# 嘴唇（沉穩微揚嘴角）
fdecal([(-0.0170, 1.5480), (0.0, 1.5472), (0.0170, 1.5480), (0.009, 1.5416), (-0.009, 1.5416)], 0.0017, (224, 174, 158))
head.add(ribbon(FT, [(-0.0235, 0, 1.5515), (-0.010, 0, 1.5488), (0.010, 0, 1.5488), (0.0245, 0, 1.5528)],
                FRONT, 0.0019, 0.0022, 0.012, False), (156, 106, 98), 'head', fix=False, ao=0.3)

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


head.add(loft([ear_ring(-0.010, 0.011, 0.020), ear_ring(0.007, 0.0155, 0.027), ear_ring(0.0120, 0.0145, 0.0255),
               ear_ring(0.0110, 0.0100, 0.0190), ear_ring(0.0055, 0.006, 0.012)]),
         lambda i, c: SKIN if i // 12 < 2 else (SKIN_D if i // 12 == 2 else (196, 148, 128)), 'head', mirror=True, ao=0.6)

# ------------------------------------------------------------ 銀白色向上豎起俐落碎髮
N_R = 32
# 髮際線（a=0 正面 -> 180 背面）：前額在眼罩上緣，耳前短鬢角，後頸整齊收短
HL = np.array([
    (0, 1.668), (20, 1.668), (40, 1.662), (56, 1.648), (68, 1.622),
    (78, 1.610), (88, 1.635), (102, 1.644), (116, 1.622), (132, 1.582),
    (150, 1.554), (180, 1.546),
])
HAIR_P = np.array([
    (1.540, 0.072, 0.100, 0.078),
    (1.575, 0.086, 0.104, 0.100),
    (1.610, 0.093, 0.106, 0.112),
    (1.650, 0.097, 0.108, 0.118),
    (1.682, 0.099, 0.112, 0.120),
    (1.706, 0.095, 0.113, 0.116),
    (1.728, 0.084, 0.103, 0.105),
    (1.746, 0.064, 0.081, 0.084),
    (1.758, 0.040, 0.052, 0.054),
])


def hair_pt(z, a, grow=0.0):
    hw, yf, yb = [np.interp(z, HAIR_P[:, 0], HAIR_P[:, k]) + grow for k in (1, 2, 3)]
    p = 2.42
    c, s = math.sin(a), math.cos(a)
    return np.array([np.sign(c) * abs(c) ** (2 / p) * hw, -(abs(s) ** (2 / p)) * yf if s > 0 else abs(s) ** (2 / p) * yb, z])


def hair_grad(t):
    """0=陰影冷灰銀, 0.5=銀白主色, 1=高光亮白"""
    t = max(0.0, min(1.0, t))
    if t < 0.5:
        k = t * 2.0
        return np.array(HAIR_SH) * (1 - k) + np.array(HAIR_BASE) * k
    k = (t - 0.5) * 2.0
    return np.array(HAIR_BASE) * (1 - k) + np.array(HAIR_HI) * k


cols_a = [2 * math.pi * j / N_R for j in range(N_R)]
adeg = lambda a: abs((math.degrees(a) + 180) % 360 - 180)
hl = [np.interp(adeg(a), HL[:, 0], HL[:, 1]) for a in cols_a]
rows_h, vc_h = [], []
for i, u in enumerate((-1, 0, 0.30, 0.62, 1.0)):
    r = []
    for j, a in enumerate(cols_a):
        z = lerp(hl[j], 1.710, max(0, u))
        r.append(hair_pt(z, a, -0.011 if u < 0 else (0.0 if u == 0 else 0.0012 * (-1) ** j)))
        tone = 0.25 + 0.35 * max(0, u) + (0.06 if j % 2 else 0.0)
        vc_h.append(hair_grad(tone))
    rows_h.append(np.array(r))
for z, tone in ((1.728, 0.62), (1.746, 0.72), (1.758, 0.80)):
    rows_h.append(np.array([hair_pt(z, a) for a in cols_a]))
    vc_h += [hair_grad(tone)] * N_R
HRV, HRF = loft(rows_h, cap0=False, cap1=False)
top_i = len(HRV)
HRV = np.concatenate([HRV, [(0.0, 0.0, 1.762)]])
vc_h.append(hair_grad(0.84))
b0 = (len(rows_h) - 1) * N_R
HRF = HRF + [(b0 + j, b0 + (j + 1) % N_R, top_i) for j in range(N_R)]
head.add((HRV, HRF), None, 'head', vcol=vc_h, ao=0.55)

# 基底頭/臉/鼻/髮帽樹（用於眼罩貼合與髮束生根）
_n_all = [HV, nz, HRV]
_f_all = []
_off = 0
for _vs, _fs in ((HV, HF), (nz, nf), (HRV, HRF)):
    _f_all += [tuple(i + _off for i in f) for f in _fs]
    _off += len(_vs)
BF_TREE = BVHTree.FromPolygons([Vector(v) for v in np.concatenate(_n_all)], _f_all)
CAP_TREE = BVHTree.FromPolygons([Vector(v) for v in np.concatenate([HV, HRV])],
                                [tuple(f) for f in HF] + [tuple(i + len(HV) for i in f) for f in HRF])


def add_spike(base, direction, length, rx, ry, bend=None, n=5, tilt_tip=0.0, root_t=0.22, tip_t=0.98):
    V, F, tv = spike(base, direction, length, rx, ry, bend, n, tilt_tip)
    vc = [hair_grad(lerp(root_t, tip_t, t)) for t in tv]
    head.add((V, F), None, 'head', vcol=vc, smooth=True, ao=0.45)


def cap_surf(deg, z, inset=0.008):
    a = math.radians(deg)
    o = np.array([math.sin(a), -math.cos(a), 0.0])
    h = CAP_TREE.ray_cast(Vector(o * 0.35 + (0, 0, z)), Vector(-o))[0]
    if h is None:
        h = Vector(hair_pt(z, a))
    return np.array(h) - o * inset


# 1) 前額標誌性向上豎起扇形碎髮（加寬根部並相互疊合，呈俐落層次感）
FRONT_SPIKES = [
    (0, 1.688, (0.04, -0.34, 0.94), 0.150, 0.036, 0.025, (0.008, -0.022, 0.0)),
    (16, 1.686, (0.24, -0.32, 0.92), 0.142, 0.035, 0.024, (0.018, -0.018, 0.0)),
    (-17, 1.686, (-0.26, -0.31, 0.91), 0.145, 0.035, 0.024, (-0.018, -0.018, 0.0)),
    (34, 1.682, (0.44, -0.26, 0.86), 0.132, 0.033, 0.023, (0.022, -0.010, 0.0)),
    (-35, 1.682, (-0.45, -0.25, 0.85), 0.130, 0.033, 0.023, (-0.022, -0.010, 0.0)),
    (52, 1.678, (0.60, -0.18, 0.78), 0.118, 0.030, 0.021, (0.024, -0.004, 0.0)),
    (-52, 1.678, (-0.60, -0.18, 0.78), 0.120, 0.030, 0.021, (-0.024, -0.004, 0.0)),
    (9, 1.714, (0.14, -0.20, 0.97), 0.138, 0.035, 0.025, (0.010, -0.010, 0.0)),
    (-11, 1.714, (-0.16, -0.18, 0.97), 0.134, 0.035, 0.025, (-0.010, -0.010, 0.0)),
]
for deg, z, d, ln, rx, ry, bd in FRONT_SPIKES:
    add_spike(cap_surf(deg, z, 0.016), d, ln, rx, ry, bd, n=5, root_t=0.25, tip_t=1.0)

# 2) 頭頂蓬鬆立體放射尖束（11 束，完整覆蓋頭頂無禿縫）
CROWN_SPIKES = [
    ((0.0, -0.038, 1.734), (0.02, -0.16, 0.98), 0.134, 0.042, 0.032, (0.006, -0.010, 0.0)),
    ((0.0, 0.002, 1.740), (0.0, 0.04, 0.99), 0.132, 0.044, 0.034, (0.0, 0.006, 0.0)),
    ((0.036, -0.022, 1.728), (0.34, -0.10, 0.93), 0.128, 0.040, 0.030, (0.016, -0.004, 0.0)),
    ((-0.036, -0.022, 1.728), (-0.34, -0.10, 0.93), 0.130, 0.040, 0.030, (-0.016, -0.004, 0.0)),
    ((0.042, 0.018, 1.726), (0.42, 0.12, 0.90), 0.124, 0.038, 0.029, (0.016, 0.006, 0.0)),
    ((-0.042, 0.018, 1.726), (-0.42, 0.12, 0.90), 0.124, 0.038, 0.029, (-0.016, 0.006, 0.0)),
    ((0.024, 0.042, 1.726), (0.24, 0.28, 0.93), 0.126, 0.039, 0.030, (0.012, 0.014, 0.0)),
    ((-0.024, 0.042, 1.726), (-0.24, 0.28, 0.93), 0.124, 0.039, 0.030, (-0.012, 0.014, 0.0)),
    ((0.0, 0.064, 1.718), (0.0, 0.44, 0.90), 0.122, 0.040, 0.030, (0.0, 0.018, 0.0)),
    ((0.062, 0.012, 1.710), (0.60, 0.10, 0.79), 0.112, 0.034, 0.026, (0.016, 0.004, 0.0)),
    ((-0.062, 0.012, 1.710), (-0.60, 0.10, 0.79), 0.112, 0.034, 0.026, (-0.016, 0.004, 0.0)),
]
for base, d, ln, rx, ry, bd in CROWN_SPIKES:
    add_spike(base, d, ln, rx, ry, bd, n=5, root_t=0.35, tip_t=1.0)

# 3) 兩側與後腦上層俐落上揚碎髮（12 束，加厚重疊）
SIDE_BACK_SPIKES = [
    (74, 1.676, (0.76, -0.02, 0.65), 0.106, 0.032, 0.023, (0.018, 0.0, 0.0)),
    (-74, 1.676, (-0.76, -0.02, 0.65), 0.106, 0.032, 0.023, (-0.018, 0.0, 0.0)),
    (102, 1.682, (0.72, 0.34, 0.60), 0.110, 0.034, 0.024, (0.016, 0.012, 0.0)),
    (-102, 1.682, (-0.72, 0.34, 0.60), 0.110, 0.034, 0.024, (-0.016, 0.012, 0.0)),
    (132, 1.688, (0.48, 0.60, 0.64), 0.114, 0.035, 0.025, (0.012, 0.018, 0.0)),
    (-132, 1.688, (-0.48, 0.60, 0.64), 0.114, 0.035, 0.025, (-0.012, 0.018, 0.0)),
    (158, 1.692, (0.24, 0.68, 0.69), 0.116, 0.035, 0.026, (0.006, 0.018, 0.0)),
    (-158, 1.692, (-0.24, 0.68, 0.69), 0.116, 0.035, 0.026, (-0.006, 0.018, 0.0)),
    (180, 1.700, (0.0, 0.62, 0.78), 0.118, 0.037, 0.027, (0.0, 0.018, 0.0)),
    (146, 1.674, (0.34, 0.74, 0.58), 0.100, 0.032, 0.022, (0.008, 0.016, 0.0)),
    (-146, 1.674, (-0.34, 0.74, 0.58), 0.100, 0.032, 0.022, (-0.008, 0.016, 0.0)),
    (180, 1.674, (0.02, 0.78, 0.62), 0.102, 0.036, 0.024, (0.0, 0.016, 0.0)),
]
for deg, z, d, ln, rx, ry, bd in SIDE_BACK_SPIKES:
    add_spike(cap_surf(deg, z, 0.016), d, ln, rx, ry, bd, n=5, root_t=0.22, tip_t=0.96)

# 4) 後頸貼合短碎髮（眼罩下緣收尾）
for deg, ln in ((-152, 0.052), (-166, 0.056), (180, 0.058), (166, 0.056), (152, 0.052)):
    sg = 0.18 if deg < 0 else (-0.18 if deg > 0 and deg < 180 else 0.0)
    a = math.radians(deg)
    d = (math.sin(a) * 0.25 + sg * 0.2, -math.cos(a) * 0.28, -0.92)
    add_spike(cap_surf(deg, 1.594, 0.010), d, ln, 0.017, 0.011, (0.0, 0.004, 0.0), n=5, root_t=0.14, tip_t=0.68)

# ============================================================ J_Head_1：獨立黑色布質眼罩 + 背面綁結
# 命名為 J_Head_1 以符合 src/actor.js 正規表示式（第一人稱自動隱藏，且可獨立隱藏露出六眼）
blindfold = Build('J_Head_1')
blindfold.xf = head_xf

N_BF = 40
BF_U = np.linspace(0.0, 1.0, 7)


def bf_z_bounds(deg):
    ad = abs(deg)
    # 正面遮住雙眼與眉骨（略寬），耳朵處微收窄避開耳廓上緣，後腦略往下包
    top = np.interp(ad, [0, 35, 65, 92, 130, 180], [1.682, 1.681, 1.676, 1.670, 1.668, 1.666])
    bot = np.interp(ad, [0, 30, 62, 88, 130, 180], [1.608, 1.612, 1.622, 1.626, 1.620, 1.616])
    return bot, top


bf_rings_out = []
bf_rings_in = []
bf_vc = []
for row_i, u in enumerate(BF_U):
    ro, ri = [], []
    # 布料水平微褶皺與上下收邊
    fold = 0.0018 * math.sin(u * math.pi * 2.0) + 0.0016 * math.sin(u * math.pi)
    for j in range(N_BF):
        deg = -180.0 + 360.0 * j / N_BF
        a = math.radians(deg)
        bot, top = bf_z_bounds(deg)
        z = lerp(bot, top, u)
        o_dir = np.array([math.sin(a), -math.cos(a), 0.0])
        h = BF_TREE.ray_cast(Vector(o_dir * 0.35 + (0, 0, z)), Vector(-o_dir))[0]
        if h is None:
            h = Vector(hair_pt(z, a))
        p_base = np.array(h)
        # 眼罩略微加厚蓋過眼睛貼花與鼻樑，但耳廓處保持俐落貼合
        front_pad = 0.0024 * math.exp(-((deg / 50.0) ** 2))
        ear_lift = 0.0015 * math.exp(-(((abs(deg) - 86.0) / 14.0) ** 2))
        off_out = 0.0068 + front_pad + ear_lift + fold
        off_in = 0.0018 + front_pad * 0.4
        ro.append(p_base + o_dir * off_out)
        ri.append(p_base + o_dir * off_in)
    bf_rings_out.append(np.array(ro))
    bf_rings_in.append(np.array(ri))

# 組成封閉環帶網格（外表面 -> 頂邊 -> 內表面 -> 底邊）
all_bf_rings = bf_rings_out + bf_rings_in[::-1]
n_bf_rows = len(all_bf_rings)
BF_V = np.concatenate(all_bf_rings)
BF_F = []
for i in range(n_bf_rows):
    ni = (i + 1) % n_bf_rows
    for j in range(N_BF):
        nj = (j + 1) % N_BF
        BF_F.append((i * N_BF + j, i * N_BF + nj, ni * N_BF + nj, ni * N_BF + j))


def bf_color(i, c):
    row = i // N_BF
    if row in (0, 5, 6, 13):
        return BLINDFOLD_D
    if row in (2, 3):
        return BLINDFOLD_L
    return BLINDFOLD


blindfold.add((BF_V, BF_F), bf_color, 'head', smooth=True, fix=False, ao=0.45)

# 背面綁結（位於後腦 yaw = 180°）
h_knot = BF_TREE.ray_cast(Vector((0.0, 0.35, 1.640)), Vector((0.0, -1.0, 0.0)))[0]
KNOT_C = np.array(h_knot) + np.array([0.0, 0.015, 0.0])
# 結本體
blindfold.add(loft([
    sring(KNOT_C + np.array([dx, 0.0, 0.0]), (0, 1, 0), (0, 0, 1), ry, rz, 8, 2.2)
    for dx, ry, rz in ((-0.017, 0.008, 0.010), (-0.009, 0.014, 0.016), (0.0, 0.015, 0.017), (0.009, 0.014, 0.016), (0.017, 0.008, 0.010))
]), lambda i, c: BLINDFOLD_L if i // 8 in (1, 2) else BLINDFOLD_D, 'head', ao=0.4)
# 兩條短垂尾
for sg, ln, col in ((1, 0.056, BLINDFOLD), (-1, 0.048, BLINDFOLD_L)):
    pts = [
        KNOT_C + np.array([sg * 0.005, 0.002, -0.004]),
        KNOT_C + np.array([sg * 0.014, 0.012, -0.020]),
        KNOT_C + np.array([sg * 0.024, 0.016, -0.036]),
        KNOT_C + np.array([sg * 0.032, 0.014, -ln]),
    ]
    blindfold.add(tube(pts, (0.007, 0.011, 0.012, 0.009), 6, up=(0, 1, 0), flat=0.34), col, 'head', ao=0.4)

# ------------------------------------------------------------ 建立物件、AO 烘焙
mat = rk.material('GojoMat', rough=0.68, vcol=True)
mat_mark = rk.material('GojoMark', rough=0.35, vcol=True, emission=(0.35, 0.82, 1.0, 1.0))
OBS = {}
for b, ang in ((body, 42), (head, 44), (blindfold, 44), (arms_b, 50), (mark_b, 60)):
    OBS[b.name] = b.finish(mat_mark if b is mark_b else mat, ang)

golden = np.pi * (3 - np.sqrt(5))
kk = np.arange(22)
rr = np.sqrt((kk + 0.5) / 22)
HEMI = np.stack([rr * np.cos(kk * golden), rr * np.sin(kk * golden), np.sqrt(1 - rr ** 2)], 1)


def bake_ao(target_builds, occluder_builds, dist, low=0.0):
    V, F = [], []
    for b in occluder_builds:
        o = OBS[b.name]
        n = sum(len(x) for x in V)
        V.append(rk.co_array(o))
        F += [tuple(i + n for i in p.vertices) for p in o.data.polygons]
    tree = BVHTree.FromPolygons([Vector(v) for v in np.concatenate(V)], F)
    for b in target_builds:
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


# 先對身體/頭部（含六眼）/手臂烘 AO（不含眼罩，避免隱藏眼罩時臉部被烤黑）
bake_ao([body, head, arms_b], [body, head, arms_b], 0.13, 0.22)
# 再單獨為眼罩烘 AO（保留眼罩本身邊緣陰影）
bake_ao([blindfold], [body, head, blindfold, arms_b], 0.10, 0.28)
mark_b.paint(OBS['J_Mark'], np.ones(len(OBS['J_Mark'].data.vertices)))

MESH = [OBS[n] for n in ('J_Body', 'J_Head', 'J_Head_1', 'J_Arms', 'J_Mark')]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, 'TOTAL', sum(TRIS.values()))

# ============================================================ 骨架（100% 沿用原版 JiyueRig）
PALM_P = (0.066, 0.0, 0.075)
SIGN0 = Vector((0, -0.330, 1.250))
KN = np.array([0.128, -0.086, 1.072])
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
rig = Rig('JiyueRig', bones)
rig.bind(*MESH)

# ============================================================ 姿勢工具（沿用原版）
SGN = {'_L': 1, '_R': -1}
MX = Matrix.Diagonal((-1, 1, 1))


def V3(*a):
    return Vector(a)


def side_vec(v, sd):
    return Vector((float(v[0]) * SGN[sd], float(v[1]), float(v[2])))


def full(g):
    return tuple(g) if len(g) == 11 else (*g, g[0], g[1], 0, 0)


def fingers(p, sd, g):
    a1, a2, b1, b2, op, ad, fl, m1, m2, al, ml = full(g)
    ax = lambda v, d: Matrix.Rotation(math.radians(d), 3, Vector(v))
    Y = (0, 1, 0)
    ms = {'fingerA1': ax(AN, al) @ ax(Y, a1), 'fingerA2': ax(Y, a2), 'fingerM1': ax(AN, ml) @ ax(Y, m1), 'fingerM2': ax(Y, m2), 'fingerB1': ax(Y, b1), 'fingerB2': ax(Y, b2),
          'thumb1': ax(AD, op) @ ax(-AN, ad), 'thumb2': ax(AD, fl * 0.5) @ ax(-AN, fl)}
    for n, m in ms.items():
        p.rot(n + sd, m=m if sd == '_L' else MX @ m @ MX)


MISS = []


def arm(p, sd, wrist, f, n, pole, twist=0.5, scale=1.0):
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
    if scale != 1.0:
        h = rig.head['hand' + sd]
        p.local['hand' + sd] = p.local['hand' + sd] @ Matrix.Translation(h) @ Matrix.Diagonal((scale, scale, scale, 1)) @ Matrix.Translation(-h)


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


def sway(t, k=1, ph=0.0):
    return math.sin(2 * math.pi * (t * k) - ph)


def lerp_t(a, b, k):
    return tuple(x.lerp(y, k) if isinstance(x, Vector) else x + (y - x) * k for x, y in zip(a, b))


def flow(p, x=0, z=0):
    p.rot('belt', x=x, z=z)


FG_RELAX = (18, 26, 28, 34, 12, 8, 14, 23, 30, 0, 0)
FG_CLASP_R = (26, 44, 30, 50, 30, 6, 18, 28, 47, 0, 0)
FG_CLASP_L = (10, 14, 12, 18, 12, 16, 10, 11, 16, 0, 0)
FG_OPEN = (2, 8, 8, 12, -8, -14, 6, 1, 9, 6, 0)
FG_FIST = (78, 96, 82, 98, 52, 30, 40, 80, 97, 0, 0)
FG_CLAW = (20, 34, 26, 38, 4, -16, 16, 20, 36, 6, 0)

# 雙手沉穩交疊於腹前
CLASP_L = (V3(0.056, -0.184, 0.945), V3(-0.75, -0.08, -0.64), V3(0, 1, 0), V3(1, 0.55, 0), FG_CLASP_L)
CLASP_R = (V3(-0.030, -0.226, 1.006), V3(0.78, -0.08, -0.60), V3(0, 1, 0), V3(-1, 0.55, 0), FG_CLASP_R)
SIDE_L = (V3(0.262, -0.050, 0.905), V3(0.02, -0.28, -0.95), V3(-1, 0.10, 0), V3(0.5, 1, 0), FG_RELAX)
PALM_FWD = (V3(-0.095, -0.500, 1.410), V3(0.0, -0.20, 1), V3(0.0, -1, -0.12), V3(-0.8, 0.1, -0.8), FG_OPEN)
CHAMBER = (V3(-0.200, -0.110, 1.170), V3(0.05, -0.80, 0.55), V3(0.4, -0.55, -0.7), V3(-0.4, 1, -0.3), FG_CLAW)
FIST_FWD = (V3(-0.030, -0.600, 1.405), V3(0.03, -1, 0.0), V3(0.20, 0, -1), V3(-0.8, 0.1, -0.7), FG_FIST)
GUARD = (V3(-0.120, -0.270, 1.400), V3(0.25, -0.45, 0.86), V3(0.85, 0.50, 0), V3(-0.5, 0.0, -1), FG_FIST)
HIPF = (V3(-0.205, -0.090, 1.130), V3(0.05, -1, 0.05), V3(0.35, 0, 0.94), V3(-0.3, 1, 0.0), FG_FIST)
WELL_OPEN = (V3(-0.105, -0.480, 1.400), V3(0.0, -0.32, 0.95), V3(0.0, -0.95, -0.32), V3(-0.8, 0.1, -0.8), FG_CLAW)
WELL_PULL = (V3(-0.140, -0.235, 1.300), V3(0.15, -0.72, 0.68), V3(0.35, 0.60, 0.72), V3(-0.6, 0.4, -0.8), FG_FIST)
GATHER = (V3(-0.075, -0.250, 1.250), V3(0.45, -0.30, 0.84), V3(0.75, 0.10, -0.40), V3(-0.8, 0.2, -0.7), FG_CLAW)
SPREAD = (V3(-0.540, -0.215, 1.380), V3(-0.12, -0.25, 0.96), V3(-0.96, -0.28, -0.12), V3(-0.3, 0.6, -0.8), FG_OPEN)
SIGN_C = V3(0, -0.330, 1.250)


def mir(t):
    m = lambda v: V3(-v.x, v.y, v.z)
    return tuple(m(v) if isinstance(v, Vector) else v for v in t)


SIDE_R = mir(SIDE_L)


def press(c, sg, gap):
    up = -sg
    return (V3(c[0] + sg * 0.082, c[1] + 0.030, c[2] + up * gap), V3(-sg * 0.90, -0.42, 0), V3(0, 0, -up),
            V3(sg * 0.9, 0.15, -0.35 if up < 0 else 0.05), FG_CLAW if gap > 0.09 else FG_OPEN)


def put(p, sd, tgt, scale=1.0, bone='chest'):
    D = p.D(bone) if bone else Matrix.Identity(4)
    r = D.to_3x3()
    arm(p, sd, D @ tgt[0], r @ tgt[1], r @ tgt[2], r @ tgt[3], scale=scale)
    fingers(p, sd, tgt[4])


def blend(a, b, k):
    return tuple(lerp_t(x, y, k) if isinstance(x, tuple) else x.lerp(y, k) for x, y in zip(a, b))


def shift(a, dx=0, dy=0, dz=0):
    return (a[0] + V3(dx, dy, dz),) + a[1:]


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


# ============================================================ 第三人稱動畫（全部沿用）
def stance(p, t, chin=0.0):
    b, b2 = sway(t), sway(t, 1, 0.9)
    p.rot('root')
    torso(p, (0, 0, 0), (0.002 * b, 0, -0.004), (-0.6 + 0.3 * b2, 0, 0), (-0.6 - 0.8 * b2, 0, 0),
          (1, 0, 0), (1 - chin + 0.6 * b2, 0, 1.2 * sway(t, 1, 2.0)), (0, 0, 0.0025 * b2), (0, 0, 0.0025 * b2))
    legs(p, (0.006, 0, 0), (-0.006, 0, 0), yaw=(3, 3))
    flow(p, 1.5 * b, 2 * b2)


def idle(t):
    p = rig.pose()
    stance(p, t)
    put(p, '_L', CLASP_L)
    put(p, '_R', CLASP_R)
    return p


def win(t):
    p = rig.pose()
    stance(p, t, 9)
    put(p, '_L', CLASP_L)
    put(p, '_R', CLASP_R)
    return p


def run(t):
    p = rig.pose()
    a = 2 * math.pi * t
    s, c = math.sin(a), math.cos(a)
    c2 = math.cos(2 * a - 0.35)
    p.rot('root', move=(0, 0, 0.024 * max(0, math.cos(2 * a)) ** 1.5))
    torso(p, (11, -3 * s, -8 * c), (0.012 * s, -0.02, -0.062 + 0.018 * c2), (6, 2 * s, 7 * c), (4 + 1.5 * c2, 2 * s, 10 * c), (-6, 0, -3 * c), (-11 - 1.5 * c2, 0, -5 * c))

    def leg(ph):
        return (keys(ph, (0, -0.26), (0.21, 0.02), (0.42, 0.31), (0.62, 0.29), (0.84, -0.23), (0.94, -0.30), (1, -0.26)),
                keys(ph, (0, 0.0), (0.30, 0.0), (0.42, 0.045), (0.60, 0.30), (0.80, 0.19), (0.93, 0.05), (1, 0.0)),
                keys(ph, (0, -12), (0.10, 0), (0.28, 6), (0.42, 46), (0.62, 56), (0.82, 4), (1, -12)))
    l, r = leg(t % 1.0), leg((t + 0.5) % 1.0)
    legs(p, (-0.045, l[0], l[1]), (0.045, r[0], r[1]), (l[2], r[2]), (-4, -4), 0.10)
    fwd = (V3(-0.120, -0.320, 1.260), V3(0.20, -0.62, 0.75), V3(0.95, 0.2, 0), V3(-0.5, 0.8, -0.6), (55, 66, 60, 70, 40, 24, 26, 57, 68, 0, 0))
    bak = (V3(-0.245, 0.075, 1.060), V3(0.05, -0.78, -0.62), V3(1, 0, 0), V3(-0.35, 1, 0.1), fwd[4])
    put(p, '_R', blend(bak, fwd, 0.5 + 0.5 * c))
    put(p, '_L', blend(mir(bak), mir(fwd), 0.5 - 0.5 * c))
    flow(p, 26 + 9 * math.cos(2 * a - 1.2), 5 * s)
    return p


def jump(t):
    p = rig.pose()
    b, b2 = sway(t), sway(t, 1, 1.1)
    p.rot('root')
    torso(p, (4, 0, -5), (0, 0, 0.004 * b), (2, 0, 2), (0, 0, 2), (0, 0, 1), (2 + b2, 0, 1), (0, 0, 0.012), (0, 0, 0.012))
    legs(p, (-0.010, -0.090, 0.200 + 0.012 * b), (0.010, 0.120, 0.095 - 0.010 * b), (24 + 3 * b, 38 - 3 * b), (0, 0), 0.12)
    for sd, tg, sg in (('_L', SIDE_L, 1), ('_R', SIDE_R, -1)):
        put(p, sd, (tg[0] + V3(sg * (0.110 + 0.012 * b2), -0.05, 0.150 + 0.012 * b), V3(sg * 0.40, -0.55, -0.6), V3(-sg * 0.6, 0.05, -0.75), tg[3], FG_CLAW))
    flow(p, 12 + 6 * b, 4 * b2)
    return p


def strike(p, k, sg, step=1.0):
    z = -sg
    torso(p, (4 * k, 0, z * 9 * k), (0, -0.045 * k * step, -0.004 - 0.030 * k), (4 * k, 0, z * 9 * k), (3 * k, 0, z * 12 * k), (0, 0, -z * 10 * k), (1 - 4 * k, 0, -z * 19 * k),
          (0, -0.030 * k * (sg > 0), 0.006 * k), (0, -0.030 * k * (sg < 0), 0.006 * k))
    f, b = (0.006 * sg, 0.150 * k * step, 0.0), (-0.006 * sg, -0.170 * k * step, 0.0)
    a, c = (f, b) if sg > 0 else (b, f)
    legs(p, a, c, (16 * k * (sg > 0), 16 * k * (sg < 0)), (3 + 22 * k * (sg > 0), 3 + 22 * k * (sg < 0)), 0.2)


def cast_(t):
    s = t * 0.45
    p = rig.pose()
    k = keys(s, (0, 0), (0.05, 0.05), (0.14, 1), (0.27, 0.94), (0.45, 0))
    rec = keys(s, (0.13, 0), (0.17, 1), (0.28, 0.2), (0.45, 0))
    p.rot('root')
    strike(p, k, -1)
    a = glob(p, CLASP_R)
    put(p, '_R', seq(s, (0, a), (0.06, glob(p, CHAMBER)), (0.14, PALM_FWD), (0.27, shift(PALM_FWD, 0, 0.03 * rec, 0.01 * rec)), (0.45, a)), bone=None)
    put(p, '_L', seq(s, (0, CLASP_L), (0.12, mir(HIPF)), (0.28, mir(HIPF)), (0.45, CLASP_L)))
    flow(p, 14 * k, 8 * k)
    return p


def punch_(t, sg):
    s = t * 0.40
    sd, od = ('_R', '_L') if sg < 0 else ('_L', '_R')
    m = (lambda x: x) if sg < 0 else mir
    p = rig.pose()
    k = keys(s, (0, 0.45), (0.033, 1), (0.13, 0.96), (0.40, 0))
    p.rot('root')
    strike(p, k, sg)
    own, oth = (CLASP_R, CLASP_L) if sg < 0 else (CLASP_L, CLASP_R)
    a = glob(p, own)
    q = seq(s, (-0.03, glob(p, m(GUARD))), (0.033, m(FIST_FWD)), (0.13, shift(m(FIST_FWD), 0, 0.010, 0)), (0.27, glob(p, m(GUARD))), (0.40, a))
    put(p, sd, q, bone=None)
    put(p, od, seq(s, (0, blend(oth, mir(m(GUARD)), 0.5)), (0.05, mir(m(GUARD))), (0.26, mir(m(GUARD))), (0.40, oth)))
    flow(p, 14 * k, -8 * sg * k)
    return p


def well(t):
    s = t * 0.50
    p = rig.pose()
    k = keys(s, (0, 0), (0.13, 1), (0.18, 1), (0.31, -0.35), (0.38, -0.3), (0.50, 0))
    w = keys(s, (0, 0), (0.13, 1), (0.36, 0.8), (0.50, 0))
    p.rot('root')
    strike(p, k, 1, 0.5 * w)
    a = glob(p, CLASP_L)
    put(p, '_L', seq(s, (0, a), (0.13, mir(WELL_OPEN)), (0.18, mir(WELL_OPEN)), (0.31, glob(p, mir(WELL_PULL))), (0.37, glob(p, mir(WELL_PULL))), (0.50, a)), bone=None)
    put(p, '_R', seq(s, (0, CLASP_R), (0.12, HIPF), (0.36, HIPF), (0.50, CLASP_R)))
    flow(p, 10 * w, 5 * k)
    return p


def dash(t):
    p = rig.pose()
    k = keys(t, (0, 0.45), (0.25, 1), (0.65, 0.9), (1, 0.25))
    p.rot('root', move=(0, 0, 0.030 * k))
    torso(p, (24 * k, 0, -10 * k), (0, -0.08 * k, -0.10 * k), (8 * k, 0, 4 * k), (5 * k, 0, 4 * k), (-10 * k, 0, 2), (-20 * k, 0, 2))
    legs(p, (-0.01, -0.12 * k, 0.08 * k), (0.01, 0.40 * k, 0.11 * k), (18 * k, 55 * k), (0, 0), 0.12)
    for sd, tg, sg in (('_L', SIDE_L, 1), ('_R', SIDE_R, -1)):
        put(p, sd, blend(tg, (V3(sg * 0.310, 0.220, 1.040), V3(sg * 0.25, 0.45, -0.85), V3(-sg, 0.3, 0.2), V3(sg * 0.5, 0.6, 0.4), FG_CLAW), k))
    flow(p, 50 * k)
    return p


def tide(t):
    s = t * 1.7
    p = rig.pose()
    g = keys(s, (0, 0), (0.18, 1), (0.40, -0.6), (0.46, -1), (0.56, -0.7), (0.72, 0.6), (1.05, 1), (1.13, 0))
    f = keys(s, (1.05, 0), (1.15, 1), (1.38, 0.94), (1.68, 0))
    lo = keys(s, (0, 0), (0.18, 0.7), (0.46, 0.9), (0.70, 0.7), (1.05, 1), (1.15, 0), (1.7, 0))
    rec = keys(s, (1.13, 0), (1.19, 1), (1.38, 0.2), (1.6, 0))
    p.rot('root')
    strike(p, f, -1)
    base = {n: p.local[n].copy() for n in ('spine', 'chest', 'neck', 'head')}
    for n, d in (('spine', 5 * g), ('chest', 5 * g), ('neck', -3 * g), ('head', -4 * g)):
        h = rig.head[n]
        p.local[n] = base[n] @ Matrix.Translation(h) @ R(x=d) @ Matrix.Translation(-h)
    if lo > 0.001 and f < 0.999:
        p.rot('hips', 4 * f, 0, 9 * f, move=(0, -0.045 * f, -0.004 - 0.030 * f - 0.060 * lo * (1 - f)))
        w = lo * (1 - f)
        legs(p, (0.006 + 0.060 * w, -0.170 * f, 0), (-0.006 - 0.060 * w, 0.150 * f, 0), (0, 16 * f), (3 + 12 * w, 3 + 12 * w + 22 * f), 0.35)
    tr = 0.0015 * math.sin(s * 95) * keys(s, (0.70, 0), (0.85, 1), (1.05, 1), (1.08, 0))
    gap = keys(s, (0.70, 0.150), (1.05, 0.062)) + tr
    pop = 0.030 * keys(s, (0.40, 0), (0.45, 1), (0.60, 0))
    D = p.D('chest')
    for sd, sg, rs in (('_R', -1, CLASP_R), ('_L', 1, CLASP_L)):
        m = (lambda x: x) if sg < 0 else mir
        a = glob(p, rs)
        spread = glob(p, shift(m(SPREAD), sg * pop, 0, 0))
        pr = glob(p, press(SIGN_C, sg, gap))
        end = shift(PALM_FWD, 0, 0.035 * rec, 0.010 * rec) if sg < 0 else glob(p, mir(HIPF))
        put(p, sd, seq(s, (0, a), (0.17, glob(p, m(GATHER))), (0.40, spread), (0.55, spread), (0.72, pr), (1.05, pr), (1.15, end), (1.38, end), (1.70, a)), bone=None)
    q = D @ SIGN_C
    q = q.lerp(p.pos('palm'), f)
    p.rot('sign', move=D.inverted() @ q - SIGN0)
    flow(p, 16 * f + 10 * abs(min(0, g)), 6 * f)
    return p


def hit(t):
    p = rig.pose()
    k = keys(t, (0, 0.35), (0.16, 1), (0.45, 0.55), (1, 0))
    w = math.exp(-t * 4) * math.sin(t * 20)
    p.rot('root')
    torso(p, (-11 * k, 3 * w, -8 * k), (0, 0.075 * k, -0.004 - 0.050 * k), (-10 * k, 0, 0), (-9 * k, 4 * w, -8 * k), (9 * k, 0, 0), (1 + 17 * k, 6 * w, 10 * w), (0, 0, 0.02 * k), (0, 0.01 * k, 0.02 * k))
    legs(p, (0.006, -0.07 * k, 0.05 * k), (-0.006, 0.15 * k, 0), (-14 * k, 10 * k), (3, 3 + 12 * k))
    for sd, cl, sg in (('_L', CLASP_L, 1), ('_R', CLASP_R, -1)):
        put(p, sd, blend(cl, (V3(sg * 0.250, -0.270, 1.160), V3(sg * 0.15, -0.75, 0.35), V3(-sg * 0.8, -0.1, -0.5), V3(sg, 0.4, -0.5), FG_RELAX), k))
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
    torso(p, (-6 * kn, 0, 0), (0, 0.02 * kn, -0.12 * kn * (1 - k) - 0.004), (-4 * kn + 4 * k, 0, 3 * k), (2 * k, 0, 4 * k), (10 * kn + 2 * k, 0, 0), (1 + 15 * fl - 4 * k, 0, 18 * k), (0, 0, 0.02 * k), (0, 0, 0.02 * k))
    legs(p, (0.02 * k, 0.010 * k, 0.17 * k), (-0.04 * k, 0.03 * kn * (1 - k) + 0.040 * k, 0.02 * k), (-10 * k, 20 * k), (3 + 5 * k, 3 + 12 * k), 0.30)
    ka = keys(t, (0.04, 0), (0.50, 1), (1, 1))
    for sd, cl, sg, ox, oz in (('_R', CLASP_R, -1, 0.44, 1.18), ('_L', CLASP_L, 1, 0.41, 1.06)):
        put(p, sd, blend(cl, (V3(sg * ox, 0.030 - 0.10 * fl, oz), V3(sg * 0.80, -0.10, -0.55), V3(sg * 0.10, -1, 0.1), V3(sg * 0.5, 0.35, 0.75), FG_RELAX), ka))
    flow(p, -30 * fl - 14 * k)
    return p


# ============================================================ 第一人稱動畫（全部沿用）
def cam(x, y, d):
    return EYE + V3(-x, -d, y)


def cdir(x, y, d):
    return V3(-x, -d, y)


def fp_base(p, shR=(0.215, -0.34, -0.02), shL=(-0.215, -0.34, -0.02)):
    p.rot('root')
    for sd, sh in (('_R', shR), ('_L', shL)):
        p.rot('clavicle' + sd, move=cam(*sh) - side_vec(S, sd))


def fpt(sg, pos, f, n, pole, g):
    m = lambda v: (sg * v[0], v[1], v[2])
    return (cam(*m(pos)), cdir(*m(f)), cdir(*m(n)), cdir(*m(pole)), g)


FG_LOOSE = (40, 50, 48, 58, 26, 14, 20, 44, 54, 0, 0)


def fp_rest(sg):
    return fpt(sg, (0.170, -0.186, 0.375), (-0.34, 0.24, 1), (-0.72, -0.65, 0.05), (0.8, -0.7, -0.1), FG_LOOSE)


def fp_low(sg):
    return fpt(sg, (0.21, -0.30, 0.27), (-0.2, 0.10, 1), (-0.7, -0.7, 0), (0.8, -0.7, 0), FG_FIST)


def fp_palm(sg):
    return fpt(sg, (0.120, -0.205, 0.470), (-0.10, 1, 0.20), (0, -0.18, 1), (0.8, -0.8, 0), FG_OPEN)


def fp_fist(sg):
    return fpt(sg, (0.066, -0.125, 0.450), (-0.10, 0.10, 1), (-0.22, -1, 0.10), (0.9, -0.7, 0), FG_FIST)


def fput(p, sd, tg):
    put(p, sd, tg, bone=None)


def fp_idle(t):
    p = rig.pose()
    fp_base(p)
    for sd, sg, ph in (('_R', 1, 0.0), ('_L', -1, 0.5)):
        fput(p, sd, shift(fp_rest(sg), -sg * 0.002 * sway(t, 1, ph), 0, 0.0045 * sway(t, 1, 0.8 + ph)))
    return p


def fp_run(t):
    p = rig.pose()
    fp_base(p)
    c = math.cos(2 * math.pi * t)
    for sd, sg, w in (('_R', 1, c), ('_L', -1, -c)):
        fput(p, sd, fpt(sg, (0.180 - 0.018 * w, -0.200 + 0.026 * w, 0.350 + 0.040 * w), (-0.30 - 0.10 * w, 0.24 + 0.10 * w, 1), (-0.85, -0.45, 0.05), (0.8, -0.7, -0.1), FG_FIST))
    return p


def fp_cast(t):
    s = t * 0.45
    p = rig.pose()
    fp_base(p)
    rec = keys(s, (0.13, 0), (0.17, 1), (0.28, 0.2), (0.45, 0))
    ch = fpt(1, (0.185, -0.190, 0.300), (-0.10, 0.75, 0.60), (-0.3, -0.5, 0.8), (0.8, -0.8, 0), FG_CLAW)
    pf = fp_palm(1)
    fput(p, '_R', seq(s, (0, fp_rest(1)), (0.06, ch), (0.14, pf), (0.27, shift(pf, 0, 0.03 * rec, 0.008 * rec)), (0.45, fp_rest(1))))
    fput(p, '_L', seq(s, (0, fp_rest(-1)), (0.14, blend(fp_rest(-1), fp_low(-1), 0.6)), (0.28, blend(fp_rest(-1), fp_low(-1), 0.6)), (0.45, fp_rest(-1))))
    return p


def fp_punch_(t, sg):
    s = t * 0.40
    p = rig.pose()
    fp_base(p)
    sd, od = ('_R', '_L') if sg > 0 else ('_L', '_R')
    gd = fpt(sg, (0.150, -0.165, 0.300), (-0.20, 0.35, 1), (-0.80, -0.60, 0), (0.8, -0.8, 0), FG_FIST)
    og = fpt(-sg, (0.165, -0.185, 0.330), (-0.30, 0.55, 0.9), (-0.90, -0.30, 0), (0.8, -0.8, 0), FG_FIST)
    ff = fp_fist(sg)
    fput(p, sd, seq(s, (-0.03, gd), (0.033, ff), (0.12, shift(ff, 0, 0.012, 0)), (0.26, gd), (0.40, fp_rest(sg))))
    fput(p, od, seq(s, (0, blend(fp_rest(-sg), og, 0.5)), (0.05, og), (0.26, og), (0.40, fp_rest(-sg))))
    return p


def fp_well(t):
    s = t * 0.50
    p = rig.pose()
    fp_base(p)
    op = fpt(-1, (0.115, -0.190, 0.470), (-0.08, 0.95, 0.35), (0, -0.35, 0.95), (0.8, -0.8, 0), FG_CLAW)
    pl = fpt(-1, (0.130, -0.165, 0.330), (-0.15, 0.70, 0.70), (-0.35, 0.65, -0.65), (0.8, -0.8, 0), FG_FIST)
    fput(p, '_L', seq(s, (0, fp_rest(-1)), (0.13, op), (0.18, op), (0.31, pl), (0.37, pl), (0.50, fp_rest(-1))))
    fput(p, '_R', seq(s, (0, fp_rest(1)), (0.13, blend(fp_rest(1), fp_low(1), 0.5)), (0.36, blend(fp_rest(1), fp_low(1), 0.5)), (0.50, fp_rest(1))))
    return p


def fp_dash(t):
    p = rig.pose()
    fp_base(p)
    k = keys(t, (0, 0.2), (0.35, 1), (1, 0))
    for sd, sg in (('_R', 1), ('_L', -1)):
        fput(p, sd, blend(fp_rest(sg), fpt(sg, (0.235, -0.185, 0.340), (0.20, 0.40, 1), (-0.75, -0.40, 0.5), (0.8, -0.7, -0.1), FG_CLAW), k))
    return p


def fp_tide(t):
    s = t * 1.7
    p = rig.pose()
    fp_base(p)
    tr = 0.0012 * math.sin(s * 95) * keys(s, (0.70, 0), (0.85, 1), (1.05, 1), (1.08, 0))
    gap = keys(s, (0.70, 0.085), (1.05, 0.046)) + tr
    pop = 0.020 * keys(s, (0.40, 0), (0.45, 1), (0.60, 0))
    rec = keys(s, (1.13, 0), (1.19, 1), (1.38, 0.2), (1.6, 0))
    c = (0, -0.168, 0.450)
    for sd, sg in (('_R', 1), ('_L', -1)):
        ga = fpt(sg, (0.075, -0.190, 0.340), (-0.35, 0.90, 0.25), (-0.90, -0.10, 0.2), (0.8, -0.8, 0), FG_CLAW)
        sp = fpt(sg, (0.255 + pop, -0.170, 0.370), (0.12, 0.95, 0.20), (0.75, -0.10, 0.60), (0.8, -0.8, 0), FG_OPEN)
        pr = fpt(sg, (0.090, c[1] + sg * gap, c[2] - 0.030), (-0.90, 0, 0.42), (0, -sg, 0), (0.9, 0.05 if sg > 0 else -0.5, -0.1), FG_OPEN)
        end = shift(fp_palm(1), 0, 0.035 * rec, 0.008 * rec) if sg > 0 else fp_low(-1)
        fput(p, sd, seq(s, (0, fp_rest(sg)), (0.17, ga), (0.40, sp), (0.55, sp), (0.72, pr), (1.05, pr), (1.15, end), (1.38, end), (1.70, fp_rest(sg))))
    f = keys(s, (1.05, 0), (1.15, 1), (1.38, 0.94), (1.68, 0))
    p.rot('sign', move=cam(*c).lerp(p.pos('palm'), f) - SIGN0)
    return p


CLIPS = [
    ('idle', 2.4, idle, 4, True),
    ('run', 0.8, run, 1, True),
    ('jump', 1.2, jump, 3, True),
    ('cast', 0.45, cast_, 1, False),
    ('punch', 0.4, lambda t: punch_(t, -1), 1, False),
    ('punch2', 0.4, lambda t: punch_(t, 1), 1, False),
    ('well', 0.5, well, 1, False),
    ('dash', 0.25, dash, 1, False),
    ('tide', 1.7, tide, 1, False),
    ('hit', 0.4, hit, 1, False),
    ('win', 2.4, win, 4, True),
    ('lose', 1.3, lose, 1, False),
    ('fp_idle', 2.4, fp_idle, 4, True),
    ('fp_run', 0.8, fp_run, 2, True),
    ('fp_cast', 0.45, fp_cast, 1, False),
    ('fp_punch', 0.4, lambda t: fp_punch_(t, 1), 1, False),
    ('fp_punch2', 0.4, lambda t: fp_punch_(t, -1), 1, False),
    ('fp_well', 0.5, fp_well, 1, False),
    ('fp_dash', 0.25, fp_dash, 1, False),
    ('fp_tide', 1.7, fp_tide, 1, False),
]


def world_verts(obs):
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in obs:
        ev = o.evaluated_get(dg)
        out.append(rk.co_array(ev))
    return np.concatenate(out)


# 倒地貼地補償（安全檢查 belt 群組是否存在）
_bg = OBS['J_Body'].vertex_groups.get('belt')
_body_mask = np.array([not any(g.group == _bg.index for g in v.groups) for v in OBS['J_Body'].data.vertices]) if _bg else np.ones(len(OBS['J_Body'].data.vertices), bool)
SOLID = [OBS['J_Body'], OBS['J_Head'], OBS['J_Head_1'], OBS['J_Arms']]
NOTAIL = np.concatenate([_body_mask, np.ones(len(OBS['J_Head'].data.vertices) + len(OBS['J_Head_1'].data.vertices) + len(OBS['J_Arms'].data.vertices), bool)])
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


# ============================================================ 匯出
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
    exact_time(OUT, {'cast': 0.45, 'fp_cast': 0.45, 'dash': 0.25, 'fp_dash': 0.25})
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print('SAVED_BLEND', BLEND_OUT)


# ============================================================ 預覽
def rest(on):
    rig.ob.data.pose_position = 'REST' if on else 'POSE'


def visible(names):
    for o in MESH:
        o.hide_render = o.name not in names


ALL = ['J_Body', 'J_Head', 'J_Head_1', 'J_Arms']


def previews(out, sets):
    os.makedirs(out, exist_ok=True)
    cam_o, extra = rk.studio(bg=(0.62, 0.66, 0.72), res=(420, 640))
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
        v = lambda y: dict(yaw=y, pitch=2, dist=9, target=(0, 0, 0.94), ortho=2.04)
        sheet([(None, 0, v(0))] + [('idle', 0, v(y)) for y in (0, 40, 90, 180)], 'views', 5)
    if 'face' in sets:
        res(440, 440)
        NO_BF = ['J_Body', 'J_Head', 'J_Arms']
        sheet([
            (None, 0, dict(yaw=0, pitch=0, dist=3, target=(0, 0, 1.65), ortho=0.46)),
            (None, 0, dict(yaw=25, pitch=4, dist=3, target=(0, 0, 1.65), ortho=0.46)),
            (None, 0, dict(yaw=90, pitch=2, dist=3, target=(0, 0, 1.65), ortho=0.46)),
            (None, 0, dict(yaw=180, pitch=6, dist=3, target=(0, 0, 1.65), ortho=0.46)),
            (None, 0, dict(yaw=0, pitch=0, dist=3, target=(0, 0, 1.65), ortho=0.44), NO_BF),
            (None, 0, dict(yaw=22, pitch=2, dist=3, target=(0, 0, 1.50), ortho=0.34)),
            (None, 0, dict(yaw=0, pitch=45, dist=3, target=(0, 0, 1.67), ortho=0.48)),
            ('win', 0, dict(yaw=0, pitch=4, dist=3, target=(0, -0.05, 1.02), ortho=0.52)),
        ], 'face', 4)
    if 'fp' in sets:
        floor.hide_render = True
        res(400, 225)
        sheet([(c, f, None, ['J_Arms', 'J_Mark'] if c == 'fp_tide' else ['J_Arms']) for c, f in
               [('fp_idle', 0), ('fp_run', 0), ('fp_dash', 3), ('fp_cast', 4), ('fp_punch', 1),
                ('fp_well', 4), ('fp_tide', 13), ('fp_tide', 28), ('fp_tide', 35), ('fp_tide', 44)]], 'fp', 5)
        floor.hide_render = False
    if 'check' in sets:
        check()


def check():
    ra = rk.co_array(OBS['J_Arms'])
    for n, s_, fn, st, lp in CLIPS:
        N = round(s_ * rk.FPS)
        lo, hi, near, shoulder = 9, -9, 9, 0
        MISS.clear()
        for fr in range(N + 1):
            fn(fr / N)
        for fr in range(N + 1):
            rig.show(n, fr)
            if n.startswith('fp_'):
                va = world_verts([OBS['J_Arms']])
                s = (np.stack([np.abs(ra[:, 0]), ra[:, 1], ra[:, 2]], 1) - S) @ AD
                o = va - np.array(EYE)
                d, x, y = -o[:, 1], -o[:, 0], o[:, 2]
                see = (d > 0.005) & (np.abs(x) < d * 1.0264) & (np.abs(y) < d * 0.5774)
                near = min(near, d[see].min() if see.any() else 9)
                shoulder += int((see & (s < 0.05)).sum())
            else:
                z = world_verts(SOLID)[NOTAIL, 2]
                lo, hi = min(lo, z.min()), max(z.min(), hi)
            if n.endswith('tide') and fr in (28, 35):
                print('SIGN', n, fr, *[(b, tuple(round(c, 3) for c in rig.ob.pose.bones[b].head)) for b in ('sign', 'palm')])
        print('CHECK', n, f'near={near:.3f} shoulder_in_view={shoulder}' if n.startswith('fp_') else f'minz={lo:.3f}..{hi:.3f}', f'手腕誤差 {max(MISS) * 1000:.1f} mm')


if MODE == 'preview':
    previews(ARGS[1], (ARGS[2] if len(ARGS) > 2 else 'views,face,fp,check').split(','))
