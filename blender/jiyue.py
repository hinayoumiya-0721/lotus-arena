"""眼罩老師（原創：操縱引力與斥力的格鬥家，識別字 jiyue）：分件截面放樣 + 解析式權重 -> 骨架 -> 動畫 -> GLB（做法沿用 kangshen.py）
用法:
  blender -b -P blender/jiyue.py -- export                   建模、烘動畫、輸出 GLB 與 .blend
  blender -b -P blender/jiyue.py -- preview <目錄> [集合]     只算預覽圖，不寫入 assets
      集合: views face pose anims1 anims2 fp check（逗號串接，預設全部）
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
OUT = os.path.join(ROOT, 'assets', 'jiyue.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 顏色（sRGB 0-255）
SKIN = (232, 186, 154)
SKIN_D = (200, 144, 114)
HAIR_D = (20, 36, 33)
HAIR_L = (56, 92, 82)
IVORY = (238, 228, 206)
IVORY_D = (208, 194, 166)
RED = (200, 60, 42)
RED_D = (150, 40, 32)
PANTS = (68, 70, 76)
BOOT = (92, 62, 44)
LEATHER = (60, 40, 30)
BRONZE = (192, 130, 66)
BRONZE_L = (232, 180, 106)
BRONZE_D = (128, 82, 42)
WRAP = (92, 96, 102)
WRAP_L = (112, 116, 122)
WRAP_D = (58, 61, 67)
FADE = (104, 92, 82)
MARK = (120, 255, 224)

# ------------------------------------------------------------ 關節位置（左側，公尺）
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


def crescent(c, right, up, R_, th, open_deg=90, k=0.80, d=0.42, n=14):
    """立體月牙：截面為菱形。open_deg 為缺口方向（right→up 的角度）"""
    c, x, y = [np.asarray(v, float) for v in (c, right, up)]
    x = x / np.linalg.norm(x)
    y = y - x * (x @ y)
    y /= np.linalg.norm(y)
    nz_ = np.cross(x, y)
    P, Q = crescent2d(R_, open_deg, k, d, n)
    rs = []
    for p, q in zip(P, Q):
        m = (p + q) / 2
        h = th * (0.25 + 0.75 * min(1, np.linalg.norm(p - q) / (0.4 * R_)))
        w3 = lambda v, o: c + x * v[0] + y * v[1] + nz_ * o
        rs.append(np.array([w3(p, 0), w3(m, h), w3(q, 0), w3(m, -h)]))
    return loft(rs)


def crescent2d(R_, open_deg, k=0.80, d=0.42, n=14):
    al = math.acos((1 + d * d - k * k) / (2 * d))
    be = math.atan2(math.sin(al), math.cos(al) - d)
    ph = math.radians(open_deg)
    P, Q = [], []
    for i in range(n + 1):
        t = 0.02 + 0.96 * i / n
        a, b = ph + lerp(al, 2 * math.pi - al, t), ph + lerp(be, 2 * math.pi - be, t)
        P.append(np.array([math.cos(a), math.sin(a)]) * R_)
        Q.append((np.array([math.cos(ph), math.sin(ph)]) * d + np.array([math.cos(b), math.sin(b)]) * k) * R_)
    return P, Q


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
        c = c * (np.array([0.50, 0.42, 0.44]) * (1 - k) + k)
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
    a = smoothstep(0.99, 1.11, z)
    b = smoothstep(1.14, 1.29, z)
    w = {'hips': 1 - a, 'spine': a * (1 - b), 'chest': a * b}
    cl = 0.75 * smoothstep(0.075, 0.170, np.abs(x)) * smoothstep(1.30, 1.43, z)
    for sd, m in (('_L', x > 0), ('_R', x <= 0)):
        w = mix(w, {'clavicle' + sd: 1.0}, cl * m)
    return mix(w, {'neck': 1.0}, 0.4 * smoothstep(1.455, 1.49, z))


def w_skirt(V):
    """短下襬：跟骨盆，左右各帶一點大腿"""
    x, y, z = V.T
    k = smoothstep(0.0, 0.17, 1.04 - z)
    lr = smoothstep(-0.05, 0.05, x)
    return mix({'hips': np.ones(len(V))}, {'thigh_L': lr, 'thigh_R': 1 - lr}, 0.90 * k)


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


# ============================================================ J_Body
body = Build('J_Body')
FRONT, BACK = (0, 1, 0), (0, -1, 0)
N_T = 24
#         z      半寬    前     後
TORSO = [(0.955, 0.146, 0.102, 0.112), (1.020, 0.147, 0.104, 0.110), (1.070, 0.145, 0.104, 0.106), (1.115, 0.147, 0.107, 0.106),
         (1.170, 0.155, 0.114, 0.108), (1.230, 0.168, 0.125, 0.113), (1.290, 0.180, 0.132, 0.119), (1.340, 0.184, 0.128, 0.122),
         (1.385, 0.186, 0.115, 0.121), (1.420, 0.181, 0.098, 0.114), (1.446, 0.158, 0.083, 0.103), (1.472, 0.112, 0.071, 0.091),
         (1.492, 0.078, 0.063, 0.078), (1.496, 0.070, 0.057, 0.071), (1.460, 0.064, 0.050, 0.064)]
trs = []
for i, (z, hw, yf, yb) in enumerate(TORSO):
    q = sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.3, 0, yb)
    if 2 < i < 8:                                                       # 布料摺痕，左右對稱
        a = 2 * np.pi * np.arange(N_T) / N_T - np.pi / 2
        q[:, :2] *= (1 + 0.020 * np.cos(3 * a) * math.cos(i * 1.9) + 0.014 * np.cos(5 * a) * math.sin(i * 2.3))[:, None]
    trs.append(q)
TV, TF = tri_sym(*loft(trs))
body.add((TV, TF), lambda i, c: RED if i // (N_T * 2) >= 11 else IVORY, w_torso)
TT = bvh_of((TV, TF))
# 無領斜襟：露出的胸口、朱紅滾邊
body.add(decal(TT, [(0.050, 1.489), (-0.050, 1.489), (-0.032, 1.420), (-0.006, 1.355), (0.024, 1.410)], [(0, 1, 2, 3, 4)], FRONT, 0.0030, 0.016, 0.02), SKIN, w_torso, fix=False, ao=0.7)
body.add(ribbon(TT, [(-0.055, 0, 1.484), (-0.034, 0, 1.415), (-0.004, 0, 1.345)], FRONT, 0.014, 0.0045, 0.03), RED_D, w_torso, fix=False)
body.add(ribbon(TT, [(0.055, 0, 1.484), (0.026, 0, 1.405), (-0.014, 0, 1.325), (-0.070, 0, 1.225), (-0.112, 0, 1.100)], FRONT, 0.016, 0.0060, 0.03), RED, w_torso, fix=False)
for x, z in ((-0.040, 1.262), (-0.079, 1.192)):                            # 銅扣
    h, n = cast(TT, (x, -0.6, z), FRONT)
    n = np.array(n if n.y < 0 else -n)
    body.add(cyl(np.array(h), n, [(0.002, 0.0085), (0.0085, 0.0085), (0.0110, 0.0050)], 6), BRONZE_L, w_torso, ao=0.2)
body.add(ribbon(TT, [(0, 0, 1.462), (0, 0, 1.12)], BACK, 0.0050, 0.0030, 0.04), IVORY_D, w_torso, fix=False)

# 腰帶：寬布帶、左側打結、兩條短垂帶
SASH = [(1.040, 0.140, 0.100, 0.108), (1.043, 0.1580, 0.1170, 0.1230), (1.066, 0.1585, 0.1185, 0.1230), (1.070, 0.1550, 0.1150, 0.1195), (1.096, 0.1560, 0.1165, 0.1190), (1.108, 0.1540, 0.1140, 0.1165), (1.110, 0.140, 0.100, 0.103)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 24, 2.2, 0, yb) for z, hw, yf, yb in SASH], False, False),
         lambda i, c: RED_D if i // 24 == 2 else RED, w_torso)
KN = np.array([0.128, -0.086, 1.072])
KO = np.array([0.72, -0.69, 0.0])
KO /= np.linalg.norm(KO)
KS = np.array([0.69, 0.72, 0.0])
KS /= np.linalg.norm(KS)
body.add(loft([sring(KN + KS * s, KO, (0, 0, 1), a, b, 8, 2.4) for s, a, b in ((-0.024, 0.012, 0.018), (-0.014, 0.022, 0.028), (0.0, 0.026, 0.030), (0.014, 0.022, 0.028), (0.024, 0.012, 0.018))]), RED, 'hips')


def strap(ds, ln, out, col):
    pts = [KN + KO * 0.012 + KS * ds * 0.4, KN + KO * (0.028 + out * 0.4) + KS * ds + (0, 0, -0.040), KN + KO * (0.040 + out) + KS * ds * 1.4 + (0, 0, -0.040 - ln * 0.5), KN + KO * (0.046 + out) + KS * ds * 1.7 + (0, 0, -0.040 - ln)]
    V, F = tube(pts, (0.010, 0.018, 0.020, 0.021), 6, up=tuple(KO), flat=0.26)
    body.add((V, F), col, lambda P: {'hips': 1 - smoothstep(0.0, 0.05, KN[2] - 0.01 - P[:, 2]), 'belt': smoothstep(0.0, 0.05, KN[2] - 0.01 - P[:, 2])})


strap(-0.016, 0.185, 0.004, RED)
strap(0.018, 0.140, 0.000, RED_D)

# 短外套下襬：到胯下即止，斜切
N_K = 28
KZ_ = [0.80, 0.86, 0.92, 0.98, 1.04, 1.09]
K_HW, K_YF, K_YB = [0.216, 0.210, 0.200, 0.182, 0.149, 0.130], [0.182, 0.174, 0.161, 0.140, 0.108, 0.092], [0.192, 0.184, 0.172, 0.149, 0.113, 0.094]


def hem_z(a):
    return 0.872 - 0.022 * math.cos(a) - 0.010 * math.sin(a)


def skirt_pt(a, u, g=0.0):
    z = lerp(1.08, hem_z(a), u)
    f = [np.interp(z, KZ_, k) + g for k in (K_HW, K_YF, K_YB)]
    c, s = math.cos(a), math.sin(a)
    w = 1 + 0.030 * u * math.sin(7 * a + 0.6)
    p = 2 / 2.2
    return np.array([np.sign(c) * abs(c) ** p * f[0] * w, -np.sign(s) * abs(s) ** p * (f[1] if s > 0 else f[2]) * w, z])


kr = [(0, 0), (0.30, 0), (0.62, 0), (0.93, 0), (1.0, 0.0005), (1.0, -0.006), (0.70, -0.007), (0.35, -0.008)]
body.add(loft([np.array([skirt_pt(2 * math.pi * j / N_K, u, g) for j in range(N_K)]) for u, g in kr], False, False),
         lambda i, c: IVORY if i // N_K < 3 else (RED if i // N_K < 5 else IVORY_D), w_skirt, ao=0.8)

# 脖子
NECK = [(1.420, 0.020, 0.060), (1.465, 0.017, 0.058), (1.490, 0.012, 0.052), (1.530, 0.006, 0.051), (1.570, 0.0, 0.051)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.02, 12, 2.1) for z, y, r in NECK]), SKIN, w_neck, ao=0.8)
# 骨盆
PELV = [(1.00, 0.140, 0.094, 0.104), (0.950, 0.156, 0.100, 0.114), (0.900, 0.160, 0.099, 0.117), (0.855, 0.134, 0.090, 0.110), (0.820, 0.080, 0.068, 0.086), (0.802, 0.036, 0.042, 0.052)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 16, 2.4, 0, yb) for z, hw, yf, yb in PELV]), PANTS, w_pelvis, ao=0.3)
# 寬褲收腳
N_L = 14
LEG = [(0.975, 0.068, 0.086), (0.935, 0.082, 0.102), (0.880, 0.090, 0.109), (0.810, 0.092, 0.106), (0.735, 0.091, 0.101), (0.660, 0.089, 0.096),
       (0.595, 0.086, 0.092), (0.545, 0.084, 0.091), (0.500, 0.083, 0.091), (0.450, 0.082, 0.089), (0.390, 0.083, 0.090), (0.330, 0.085, 0.092),
       (0.280, 0.080, 0.087), (0.245, 0.065, 0.072), (0.226, 0.051, 0.057), (0.195, 0.046, 0.050)]


def leg_c(z):
    x = np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[0], KNEE[0], HIP[0]])
    y = np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[1], KNEE[1], HIP[1]])
    if 0.15 < z < 0.48:
        y += 0.010 * math.sin((z - 0.15) / 0.33 * math.pi)
    return np.array([x, y, z])


def leg_rings():
    rs = []
    a = 2 * np.pi * np.arange(N_L) / N_L
    for i, (z, rx, ry) in enumerate(LEG):
        c = leg_c(z)
        r = sring(c, (1, 0, 0), (0, -1, 0), rx, ry, N_L, 2.15)
        if 3 < i < 14:
            r = c + (r - c) * (1 + 0.020 * np.sin(2 * a + i * 2.4) + 0.014 * np.sin(3 * a - i * 1.3))[:, None]
            r[:, 2] = z + 0.005 * np.sin(2 * a + i * 1.7)
        rs.append(r)
    return rs


body.add(tri_sym(*loft(leg_rings())), PANTS, w_leg, mirror=True, ao=0.6)
# 軟底短靴：靴筒纏帶
SHAFT = [(0.085, 0.042, 0.049), (0.130, 0.043, 0.050), (0.165, 0.046, 0.053), (0.168, 0.050, 0.057), (0.190, 0.050, 0.057), (0.192, 0.047, 0.054), (0.222, 0.052, 0.059), (0.224, 0.057, 0.064), (0.246, 0.058, 0.065), (0.247, 0.052, 0.058), (0.225, 0.048, 0.053)]
body.add(loft([sring(leg_c(z), (1, 0, 0), (0, -1, 0), rx, ry, 14) for z, rx, ry in SHAFT]), lambda i, c: LEATHER if i // 14 in (2, 3, 4, 6, 7, 8) else BOOT, w_leg, mirror=True)
ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())


def foot(P):
    return np.asarray(P) @ ZS.T + (ANK[0], ANK[1], 0)


#         y      半寬    底     頂
SHOE_S = [(0.082, 0.021, 0.032, 0.080), (0.068, 0.033, 0.026, 0.108), (0.040, 0.037, 0.024, 0.118), (0.002, 0.038, 0.024, 0.122),
          (-0.028, 0.039, 0.022, 0.108), (-0.058, 0.042, 0.020, 0.088), (-0.090, 0.045, 0.018, 0.073), (-0.126, 0.044, 0.018, 0.063),
          (-0.158, 0.038, 0.018, 0.056), (-0.183, 0.028, 0.020, 0.048), (-0.197, 0.014, 0.025, 0.040)]
SHOE_S = [(y * 1.09, hw * 1.09, z0, z1 * 1.03) for y, hw, z0, z1 in SHOE_S]
N_S = 10


def shoe():
    rs = []
    for y, hw, z0, z1 in SHOE_S:
        r = sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, N_S, 2.4)
        r[:, 0] *= 1 - 0.25 * np.clip((r[:, 2] - 0.045) / 0.06, 0, 1)
        rs.append(r)
    V, F = loft(rs)
    return foot(V), F


def sole():
    rs = []
    for z, g in ((0.0, 0.0005), (0.012, 0.004), (0.026, 0.0035)):
        side = [(hw + g, y) for y, hw, *_ in SHOE_S]
        pts = [(0, 0.0935 + g)] + side + [(0, -0.219 - g)] + [(-x, y) for x, y in side[::-1]]
        o = []
        for x, y in pts:
            lift = 0.009 * (1 - smoothstep(-0.20, -0.12, y))
            o.append((x, y, z + (lift if z < 0.01 else lift * 0.7)))
        rs.append(o)
    V, F = loft(rs)
    return foot(V), F


body.add(shoe(), BOOT, 'foot_L', mirror=True)
body.add(sole(), LEATHER, 'foot_L', mirror=True)

# ============================================================ J_Arms：捲袖、繃帶前臂、指節護片
arms_b, mark_b = Build('J_Arms'), Build('J_Mark')


def arm_ring(s, r, n=12, flat=1.0, p=2.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n, p)


SLV = [(-0.064, 0.016), (-0.050, 0.034), (-0.024, 0.049), (0.015, 0.056), (0.060, 0.059), (0.120, 0.060), (0.170, 0.060), (0.212, 0.0600),
       (0.215, 0.0655), (0.232, 0.0680), (0.250, 0.0665), (0.255, 0.0610), (0.256, 0.0520), (0.225, 0.0480)]
N_A = 14
sv = []
for i, (s, r) in enumerate(SLV):
    q = arm_ring(s, r, N_A)
    if 4 <= i <= 10:
        a = 2 * np.pi * np.arange(N_A) / N_A
        c = S + AD * s
        q = c + (q - c) * (1 + 0.024 * np.sin(3 * a + i * 2) + 0.014 * np.sin(2 * a - i * 1.7))[:, None]
    sv.append(q)
arms_b.add(tri_sym(*loft(sv)), lambda i, c: IVORY if i // (N_A * 2) < 7 or i == (len(SLV) - 1) * N_A * 2 else IVORY_D if i // (N_A * 2) < 10 else RED, w_arm, mirror=True)
ARM = [(0.205, 0.0470), (0.245, 0.0450), (0.270, 0.0430), (0.290, 0.0430), (0.312, 0.0455), (0.340, 0.0475), (0.352, 0.0440)]
arms_b.add(loft([arm_ring(s, r, 12) for s, r in ARM]), SKIN, w_arm, mirror=True, ao=0.7)


def wrap_r(s):
    return np.interp(s, [0.33, 0.37, 0.43, 0.49, 0.53, 0.56], [0.0480, 0.0480, 0.0425, 0.0350, 0.0315, 0.0305])


# 繃帶：一圈疊一圈的斜邊
BD = [(0.328, 0.044)]
for i in range(9):
    s0 = 0.332 + i * 0.0245
    BD += [(s0, wrap_r(s0) + 0.0022), (s0 + 0.0215, wrap_r(s0 + 0.0215) + 0.0004)]
BD += [(0.553, 0.026)]


def tilt(s, r):
    q = arm_ring(s, r, 12, 1.0 if s < 0.46 else 1.08)
    a = 2 * np.pi * np.arange(12) / 12
    return q + AD * (0.0045 * np.sin(a + 0.8))[:, None]


BV, BF = loft([tilt(s, r) for s, r in BD])
arms_b.add((BV, BF), lambda i, c: WRAP_D if (i // 12) % 2 == 0 else (WRAP if (i // 24) % 2 else WRAP_L), w_arm, mirror=True, ao=0.7)
BT = bvh_of((BV, BF))


def pring(u, v0, v1, th, w0=0.0, n=12, p=2.7):
    return sring(hand_pt(u, (v0 + v1) / 2, w0), AT, AN, (v1 - v0) / 2, th / 2, n, p)


HK = 1.075                                                        # 手比前一版大一號
PALM = [tuple(HK * x for x in r) for r in
        ((-0.034, -0.0220, 0.0220, 0.035, 0), (-0.013, -0.0230, 0.0230, 0.034, 0), (0.011, -0.0275, 0.0280, 0.032, 0.001), (0.037, -0.0345, 0.0355, 0.032, 0.001),
         (0.061, -0.0375, 0.0375, 0.029, 0), (0.080, -0.0378, 0.0378, 0.024, -0.002), (0.092, -0.0355, 0.0355, 0.015, -0.004))]
PV, PF = loft([pring(*r) for r in PALM])
arms_b.add((PV, PF), lambda i, c: WRAP if i // 12 < 3 else (WRAP_L if i // 12 == 3 else (WRAP if i // 12 == 4 else SKIN)), w_arm, mirror=True, ao=0.6)
HT = bvh_of((PV, PF))


def finger(v, vt, r, kn, jt, tip, wf, w0=-0.004):
    rows = [(kn - 0.019, r * 0.95), (kn - 0.002, r * 1.12), (kn + 0.015, r * 1.0), (jt - 0.008, r * 0.97), (jt, r * 1.04), (jt + 0.009, r * 0.95),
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
    rows = [(-0.017, 0.0125), (0.0, 0.0145), (0.017, 0.0132), (ln - 0.007, 0.0114), (ln, 0.0118), (ln + 0.011, 0.0110), (ln + 0.024, 0.0096), (ln + 0.033, 0.0068), (ln + 0.037, 0.0030)]
    V, F = loft([sring(a + d * u, s, n, r, r, 7) for u, r in rows])

    def wt(P):
        u = (P - a) @ d
        k1 = smoothstep(-0.012, 0.010, u)
        k2 = smoothstep(ln - 0.010, ln + 0.010, u)
        return {'hand_L': 1 - k1, 'thumb1_L': k1 * (1 - k2), 'thumb2_L': k1 * k2}
    arms_b.add((V, F), SKIN, wt, mirror=True, ao=0.6)


thumb()


def hbox(b, u, v, w, su, sv_, sw, col, k=0.7, ao=0.3):
    """手部座標的小平台：底大頂小，頂面朝手背"""
    V = [hand_pt(u + a * su / 2 * q, v + c * sv_ / 2 * q, w - o) for q, o in ((1, 0), (1, sw * 0.5), (k, sw)) for a, c in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    b.add(loft([np.array(V[i:i + 4]) for i in (0, 4, 8)]), col, 'hand_L', mirror=True, smooth=False, ao=ao)


# 指節銅護片（固定在手背，握拳時正好在拳面上緣）
for v, su in ((V_A, 0.022), (V_M, 0.024), (-0.0104, 0.022), (-0.0303, 0.019)):
    u0 = (KN_A if v > 0 else KN_B) - 0.006
    hbox(arms_b, u0, v, -0.0105, su, 0.0172, 0.0075, BRONZE)
    hbox(mark_b, u0, v, -0.0178, su * 0.55, 0.0035, 0.0012, MARK, 1.0)
hbox(arms_b, 0.052, 0.0, -0.0140, 0.030, 0.034, 0.0050, BRONZE_D)                 # 手背護片
# 幾何發光線（J_Mark）：手背菱形、前臂折線與環
DI = tuple(AN)                                                     # 由手背往掌心投影
line = lambda pts, w, tree, d, off: mark_b.add(ribbon(tree, pts, d, w, off, 0.02, False), MARK, w_arm, mirror=True, fix=False)
HP = [hand_pt(0.052 + a, b, -0.0194) for a, b in ((0.010, 0), (0, 0.0115), (-0.010, 0), (0, -0.0115))]
for i in range(4):
    mark_b.add(tube([HP[i], HP[(i + 1) % 4]], 0.0012, 4, up=tuple(AN)), MARK, 'hand_L', mirror=True)
fa = lambda s, v: S + AD * s + AT * v - AN * 0.08
line([fa(0.350, 0.0), fa(0.385, 0.017), fa(0.420, 0.0), fa(0.455, 0.013), fa(0.500, 0.0)], 0.0038, BT, DI, 0.0030)
line([fa(0.350, 0.0), fa(0.385, -0.017), fa(0.420, 0.0), fa(0.455, -0.013), fa(0.500, 0.0)], 0.0038, BT, DI, 0.0030)
for s0 in (0.345, 0.512):
    mark_b.add(loft([tilt(s0 + d, wrap_r(s0) + 0.0040) for d in (-0.0018, 0.0018)], False, False), MARK, w_arm, mirror=True)

# ============================================================ J_Head
head = Build('J_Head')
CHIN = 1.492                                                  # 頭部以局部高度建模，再縮放搬到定位
H_SC = np.array([0.965, 0.970, 0.96])


def head_xf(V):
    V = np.array(V, float)
    V[..., 2] = np.where(V[..., 2] < 1.60, 1.60 - (1.60 - V[..., 2]) * 0.95, V[..., 2])      # 下半臉略短
    return (V - (0, 0, CHIN)) * H_SC + (0, 0, 1.524)


head.xf = head_xf
N_H = 26
#        z      半寬    前      後     指數
HEAD = [(1.492, 0.019, 0.090, -0.052, 2.0), (1.497, 0.032, 0.1035, -0.034, 2.2), (1.510, 0.045, 0.1085, -0.012, 2.3), (1.524, 0.055, 0.1085, 0.016, 2.35),
        (1.538, 0.0635, 0.1060, 0.044, 2.35), (1.553, 0.0710, 0.1075, 0.066, 2.35), (1.580, 0.0805, 0.1050, 0.088, 2.35), (1.608, 0.0865, 0.1030, 0.100, 2.35),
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
nz = np.array([(0, -0.099, 1.648), (0, -0.111, 1.622), (0, -0.1310, 1.593), (0, -0.122, 1.585), (0, -0.100, 1.583),
               (0.0065, -0.098, 1.638), (0.0105, -0.100, 1.616), (0.0115, -0.118, 1.592), (0.0155, -0.100, 1.590),
               (-0.0065, -0.098, 1.638), (-0.0105, -0.100, 1.616), (-0.0115, -0.118, 1.592), (-0.0155, -0.100, 1.590)])
nf = [(0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 7), (3, 4, 8, 7), (6, 7, 8)]
nf += [tuple({5: 9, 6: 10, 7: 11, 8: 12}.get(i, i) for i in f)[::-1] for f in nf]
nf = face_to(nz, nf, (0, -1, 0))[1]
nv = [SKIN, (246, 210, 186), (247, 210, 186), (222, 172, 148), (222, 172, 148)] + [SKIN, SKIN, (232, 186, 160), (228, 180, 154)] * 2
head.add((nz, nf), None, 'head', fix=False, vcol=nv, ao=0.4)


def fdecal(pts, off, col, mirror=False, b=head):
    b.add(decal(FT, pts, [tuple(range(len(pts)))], FRONT, off, 0.02, 0.02), col, 'head', mirror=mirror, fix=False, ao=0.3)


def circ(cx, cz, rx, rz, n, top=9.0):
    return [(cx + rx * math.cos(a), cz + min(top, rz * math.sin(a))) for a in np.linspace(0, 2 * math.pi, n + 1)[:-1]]


EX, EZ = 0.0385, 1.6365
FACE_L = lambda pts: [(-x, z) for x, z in pts]                        # 露出的是右眼（-X）
fdecal(FACE_L([(EX + x, EZ + z) for x, z in ((-0.0170, -0.0034), (-0.010, 0.0036), (0.002, 0.0060), (0.012, 0.0054), (0.0190, 0.0024), (0.011, -0.0044), (-0.002, -0.0058), (-0.012, -0.0052))]), 0.0010, (244, 240, 234))
IX, IZ = EX + 0.0004, EZ + 0.0002
fdecal(FACE_L(circ(IX, IZ, 0.0066, 0.0068, 12, 0.0055)), 0.0016, (112, 62, 20))
fdecal(FACE_L(circ(IX, IZ - 0.0006, 0.0052, 0.0052, 10, 0.0048)), 0.0020, (226, 152, 46))
fdecal(FACE_L(circ(IX, IZ, 0.0024, 0.0026, 8)), 0.0024, (34, 20, 14))
fdecal(circ(-IX - 0.0022, IZ + 0.0024, 0.0014, 0.0014, 6), 0.0028, (255, 252, 244))
rib3 = lambda pts, sg: [(sg * x, 0, z) for x, z in pts]
head.add(ribbon(FT, rib3([(EX - 0.0190, EZ - 0.0036), (EX - 0.010, EZ + 0.0042), (EX + 0.002, EZ + 0.0067), (EX + 0.012, EZ + 0.0062), (EX + 0.0215, EZ + 0.0028)], -1),
                FRONT, lambda t: 0.0022 + 0.0018 * math.sin(math.pi * min(1, t * 0.8 + 0.1)), 0.0026, 0.02, False), (36, 30, 30), 'head', fix=False, ao=0.3)
head.add(ribbon(FT, [(EX - 0.0185, 0, 1.6620), (EX - 0.002, 0, 1.6668), (EX + 0.012, 0, 1.6664), (EX + 0.027, 0, 1.6600)], FRONT, lambda t: 0.0086 - 0.0050 * t ** 2, 0.0022, 0.012, False),
         (30, 40, 36), 'head', mirror=True, fix=False, ao=0.3)
# 嘴唇
fdecal([(-0.0170, 1.5478), (0.0, 1.5470), (0.0170, 1.5478), (0.009, 1.5410), (-0.009, 1.5410)], 0.0018, (208, 142, 118))
head.add(ribbon(FT, [(-0.0240, 0, 1.5495), (-0.010, 0, 1.5482), (0.010, 0, 1.5482), (0.0240, 0, 1.5510)], FRONT, 0.0020, 0.0022, 0.012, False), (128, 72, 62), 'head', fix=False, ao=0.3)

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

# ------------------------------------------------------------ 頭髮：墨綠黑，兩側推短，往後梳成短髻
N_R = 32
HL = np.array([(0, 1.699), (22, 1.701), (38, 1.697), (50, 1.686), (58, 1.666), (66, 1.654), (73, 1.636), (84, 1.628), (91, 1.640), (104, 1.652), (117, 1.640), (130, 1.592), (150, 1.560), (180, 1.552)])
HAIR_P = np.array([(1.545, 0.070, 0.100, 0.072), (1.575, 0.084, 0.104, 0.096), (1.61, 0.0915, 0.107, 0.109), (1.65, 0.0955, 0.108, 0.117), (1.682, 0.0960, 0.111, 0.119),
                   (1.704, 0.0925, 0.112, 0.115), (1.724, 0.0820, 0.102, 0.104), (1.742, 0.0630, 0.080, 0.083), (1.753, 0.0390, 0.050, 0.053)])


def hair_pt(z, a, grow=0.0):
    hw, yf, yb = [np.interp(z, HAIR_P[:, 0], HAIR_P[:, k]) + grow for k in (1, 2, 3)]
    p = 2.45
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
for z, k in ((1.724, 0.3), (1.742, 0.25), (1.753, 0.2)):
    rows_h.append(np.array([hair_pt(z, a) for a in cols_a]))
    vc_h += [mixc(k)] * N_R
HRV, HRF = loft(rows_h, cap0=False, cap1=False)
top_i = len(HRV)
HRV = np.concatenate([HRV, [(0.0, 0.0, 1.757)]])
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
    q = np.array([x, y, 1.650 + math.sqrt(max(0.0004, 0.0135 - x * x - y * y))])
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


# 由前額往後腦的髻收攏
for i, x0 in enumerate(np.linspace(-0.066, 0.066, 8)):
    dg = math.degrees(math.asin(x0 / 0.094))
    e = 0.004 + 0.003 * (i % 2)
    lock([wrap(dg, 1.7010 - 0.004 * abs(x0) / 0.066, -0.0025), wrap(dg, 1.7150, 0.0035), onhair(x0 * 1.06, -0.056 + 3.0 * x0 * x0, e + 0.003), onhair(x0 * 1.02, -0.010, e), onhair(x0 * 0.80, 0.040, e), onhair(x0 * 0.32, 0.082, e)],
         (0.0090, 0.0120, 0.0135, 0.0135, 0.0125, 0.0080), (0.70, 0.35, 0.58, 0.28)[i % 4], 0.46)
for sg in (1, -1):
    for z0, tn in ((1.700, 0.55), (1.676, 0.25)):
        lock([wrap(sg * 58, z0, 0.000), wrap(sg * 88, z0 + 0.006, 0.003), wrap(sg * 122, z0 + 0.012, 0.003), wrap(sg * 154, z0 + 0.022, 0.003), wrap(sg * 174, 1.722, 0.003)], (0.007, 0.0135, 0.0150, 0.0135, 0.007), tn, 0.36)
lock([onhair(-0.030, -0.088, 0.002), wrap(-22, 1.712, 0.010), wrap(-31, 1.688, 0.010), wrap(-37, 1.662, 0.006)], (0.005, 0.0060, 0.0050, 0.0010), 0.8, 0.5)      # 散落的一綹
# 短髻
BA = np.array([0.0, 0.80, 0.60])
B0 = np.array([0.0, 0.086, 1.722])
head.add(cyl(B0, BA, [(-0.012, 0.0200), (0.006, 0.0190), (0.007, 0.0215), (0.016, 0.0215), (0.017, 0.0190)], 10, up=(1, 0, 0)), lambda i, c: BRONZE if 1 <= i // 10 <= 3 else HAIR_D, 'head')
for k, (ox, oz, L, tn) in enumerate(((0.0, 0.005, 0.050, 0.55), (0.009, -0.004, 0.042, 0.30), (-0.009, -0.004, 0.043, 0.42))):
    q = B0 + BA * 0.016 + np.array([ox, 0, oz])
    d = BA + np.array([ox * 10, 0, oz * 12])
    V, F = cyl(q, d, [(-0.004, 0.0130), (L * 0.28, 0.0205), (L * 0.68, 0.0185), (L, 0.0070)], 7, up=(1, 0, 0))
    head.add((V, F), None, 'head', vcol=[mixc(tn * (0.7 + 0.5 * (i % 2))) for i in range(len(V))], ao=0.6)

# 左眼：銅製月牙單眼罩，皮襯貼臉，細皮繩斜繞頭側
PX, PZ = EX + 0.0015, EZ - 0.0010
fdecal(circ(PX, PZ, 0.0245, 0.0215, 16), 0.0040, LEATHER)
ph_, _n = cast(FT, (PX, -0.6, PZ), FRONT)
PN = np.array([0.30, -0.954, 0.0])
PR = np.array([0.954, 0.30, 0.0])
head.add(crescent(np.array(ph_) + PN * 0.0075, PR, (0, 0, 1), 0.0285, 0.0042, 128, 0.78, 0.40, 16), lambda i, c: BRONZE_L if i % 4 in (0, 1) else BRONZE, 'head', ao=0.25)
CORD = [(-180, 1.650), (-140, 1.672), (-100, 1.698), (-60, 1.704), (-30, 1.690), (-8, 1.669), (10, 1.656), (22, 1.648), (40, 1.644), (60, 1.647), (90, 1.654), (135, 1.650), (180, 1.650)]
cd, cz = [c[0] for c in CORD], [c[1] for c in CORD]
_vs, _fs = [HV, HRV], [tuple(f) for f in HF] + [tuple(i + len(HV) for i in f) for f in HRF]
for v_, f_ in LOCKS:                                                    # 皮繩壓在髮束外面
    n_ = sum(len(v) for v in _vs)
    _vs.append(v_)
    _fs += [tuple(i + n_ for i in f) for f in f_]
HT2 = BVHTree.FromPolygons([Vector(v) for v in np.concatenate(_vs)], _fs)
cq = [wrap(d, np.interp(d, cd, cz), 0.0030, HT2) for d in np.linspace(-180, 180, 49)]
head.add(tube(cq, 0.0024, 4, flat=1.5), LEATHER, 'head', ao=0.3)

# ------------------------------------------------------------ 建立物件、AO
mat = rk.material('JiyueMat', rough=0.70, vcol=True)
mat_mark = rk.material('JiyueMark', rough=0.4, vcol=True, emission=(0.10, 0.85, 0.66, 1))
OBS = {}
for b, ang in ((body, 42), (head, 44), (arms_b, 50), (mark_b, 60)):
    OBS[b.name] = b.finish(mat_mark if b is mark_b else mat, ang)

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


bake_ao([body, head, arms_b], 0.13, 0.12)
mark_b.paint(OBS['J_Mark'], np.ones(len(OBS['J_Mark'].data.vertices)))
MESH = [OBS[n] for n in ('J_Body', 'J_Head', 'J_Arms', 'J_Mark')]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, sum(TRIS.values()))

# ============================================================ 骨架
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
rig = Rig('JiyueRig', bones)
rig.bind(*MESH)

# ============================================================ 姿勢工具
SGN = {'_L': 1, '_R': -1}
MX = Matrix.Diagonal((-1, 1, 1))


def V3(*a):
    return Vector(a)


def side_vec(v, sd):
    return Vector((float(v[0]) * SGN[sd], float(v[1]), float(v[2])))


def full(g):
    """(食指根, 食指節, 無名小指根, 節, 拇指對掌, 內收, 彎[, 中指根, 中指節, 食指側擺, 中指側擺])；度，側擺正 = 往拇指側"""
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
    if scale != 1.0:
        h = rig.head['hand' + sd]
        p.local['hand' + sd] = p.local['hand' + sd] @ Matrix.Translation(h) @ Matrix.Diagonal((scale, scale, scale, 1)) @ Matrix.Translation(-h)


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
    """腰帶垂帶：正值往後飄"""
    p.rot('belt', x=x, z=z)


# 手指
FG_RELAX = (18, 26, 28, 34, 12, 8, 14, 23, 30, 0, 0)
FG_CLASP_R = (26, 44, 30, 50, 30, 6, 18, 28, 47, 0, 0)          # 右手輕握左手腕
FG_CLASP_L = (10, 14, 12, 18, 12, 16, 10, 11, 16, 0, 0)
FG_OPEN = (2, 8, 8, 12, -8, -14, 6, 1, 9, 6, 0)
FG_FIST = (78, 96, 82, 98, 52, 30, 40, 80, 97, 0, 0)
FG_CLAW = (20, 34, 26, 38, 4, -16, 16, 20, 36, 6, 0)            # 引力點：五指張開如抓握

# 手臂目標：(手腕, 手指方向, 掌心方向, 手肘方向, 手指)；以胸口 rest 為基準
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
    """上下相對壓縮：右掌（sg=-1）在上朝下、左掌在下朝上"""
    up = -sg
    return (V3(c[0] + sg * 0.082, c[1] + 0.030, c[2] + up * gap), V3(-sg * 0.90, -0.42, 0), V3(0, 0, -up), V3(sg * 0.9, 0.15, -0.35 if up < 0 else 0.05), FG_CLAW if gap > 0.09 else FG_OPEN)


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
    """胸口座標目標 -> 世界座標"""
    D = p.D('chest')
    r = D.to_3x3()
    return (D @ a[0], r @ a[1], r @ a[2], r @ a[3], a[4])


def seq(s, *ks):
    """依時間串接手臂目標"""
    if s <= ks[0][0]:
        return ks[0][1]
    for (t0, a), (t1, b) in zip(ks, ks[1:]):
        if s <= t1:
            return blend(a, b, keys(s, (t0, 0), (t1, 1)))
    return ks[-1][1]


# ============================================================ 第三人稱動畫
def stance(p, t, chin=0.0):
    """招牌站姿的軀幹與腿：挺直"""
    b, b2 = sway(t), sway(t, 1, 0.9)
    p.rot('root')
    torso(p, (0, 0, 0), (0.002 * b, 0, -0.004), (-0.6 + 0.3 * b2, 0, 0), (-0.6 - 0.8 * b2, 0, 0), (1, 0, 0), (1 - chin + 0.6 * b2, 0, 1.2 * sway(t, 1, 2.0)), (0, 0, 0.0025 * b2), (0, 0, 0.0025 * b2))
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
        """ph 0=前腳著地 0..0.42 支撐 0.42..1 擺盪 -> (y, z, 腳掌俯仰)"""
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
    """出手時的轉腰與踏步；sg=-1 右手、1 左手"""
    z = -sg
    torso(p, (4 * k, 0, z * 9 * k), (0, -0.045 * k * step, -0.004 - 0.030 * k), (4 * k, 0, z * 9 * k), (3 * k, 0, z * 12 * k), (0, 0, -z * 10 * k), (1 - 4 * k, 0, -z * 19 * k),
          (0, -0.030 * k * (sg > 0), 0.006 * k), (0, -0.030 * k * (sg < 0), 0.006 * k))
    f, b = (0.006 * sg, 0.150 * k * step, 0.0), (-0.006 * sg, -0.170 * k * step, 0.0)       # 出手側的腳在後
    a, c = (f, b) if sg > 0 else (b, f)
    legs(p, a, c, (16 * k * (sg > 0), 16 * k * (sg < 0)), (3 + 22 * k * (sg > 0), 3 + 22 * k * (sg < 0)), 0.2)


def cast_(t):
    """右掌直推，0.14 秒到位"""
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
    """左手張開前伸，往回收握成拳"""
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
    """0-0.45 撐開震開；0.7-1.05 上下壓縮；1.15 右掌前推"""
    s = t * 1.7
    p = rig.pose()
    g = keys(s, (0, 0), (0.18, 1), (0.40, -0.6), (0.46, -1), (0.56, -0.7), (0.72, 0.6), (1.05, 1), (1.13, 0))          # 正 = 含胸蓄力，負 = 挺胸撐開
    f = keys(s, (1.05, 0), (1.15, 1), (1.38, 0.94), (1.68, 0))
    lo = keys(s, (0, 0), (0.18, 0.7), (0.46, 0.9), (0.70, 0.7), (1.05, 1), (1.15, 0), (1.7, 0))                        # 沉腰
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


LIFT = {}                                                   # 倒地時逐格貼地修正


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


# ============================================================ 第一人稱動畫（相機在 rest 的 eye，朝 -Y）
def cam(x, y, d):
    """相機座標（右, 上, 前）-> 模型座標"""
    return EYE + V3(-x, -d, y)


def cdir(x, y, d):
    return V3(-x, -d, y)


def fp_base(p, shR=(0.215, -0.34, -0.02), shL=(-0.215, -0.34, -0.02)):
    """身體保持 rest，肩膀搬到畫面外"""
    p.rot('root')
    for sd, sh in (('_R', shR), ('_L', shL)):
        p.rot('clavicle' + sd, move=cam(*sh) - side_vec(S, sd))


def fpt(sg, pos, f, n, pole, g):
    """sg=1 右手、-1 左手；相機座標（右, 上, 前）"""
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


#        名稱       秒    函式    取樣 循環
CLIPS = [('idle', 2.4, idle, 4, True), ('run', 0.8, run, 1, True), ('jump', 1.2, jump, 3, True), ('cast', 0.45, cast_, 1, False),
         ('punch', 0.4, lambda t: punch_(t, -1), 1, False), ('punch2', 0.4, lambda t: punch_(t, 1), 1, False), ('well', 0.5, well, 1, False), ('dash', 0.25, dash, 1, False),
         ('tide', 1.7, tide, 1, False), ('hit', 0.4, hit, 1, False), ('win', 2.4, win, 4, True), ('lose', 1.3, lose, 1, False),
         ('fp_idle', 2.4, fp_idle, 4, True), ('fp_run', 0.8, fp_run, 2, True), ('fp_cast', 0.45, fp_cast, 1, False),
         ('fp_punch', 0.4, lambda t: fp_punch_(t, 1), 1, False), ('fp_punch2', 0.4, lambda t: fp_punch_(t, -1), 1, False), ('fp_well', 0.5, fp_well, 1, False),
         ('fp_dash', 0.25, fp_dash, 1, False), ('fp_tide', 1.7, fp_tide, 1, False)]


def world_verts(obs):
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in obs:
        ev = o.evaluated_get(dg)
        out.append(rk.co_array(ev))
    return np.concatenate(out)


# 倒地：第一輪量測最低點（不含腰帶垂帶），第二輪補償，避免陷入地面或浮空
_h = OBS['J_Body'].vertex_groups['belt'].index
NOTAIL = np.concatenate([np.array([not any(g.group == _h for g in v.groups) for v in OBS['J_Body'].data.vertices]), np.ones(len(OBS['J_Head'].data.vertices) + len(OBS['J_Arms'].data.vertices), bool)])
n_l = round(1.3 * rk.FPS)
for _ in range(2):
    for fr in range(n_l + 1):
        t = fr / n_l
        rig.apply(lose(t))
        bpy.context.view_layer.update()
        lo = world_verts(MESH[:3])[NOTAIL, 2].min()
        key = round(t * 1000)
        LIFT[key] = LIFT.get(key, 0.0) - lo + 0.045 * keys(t, (0.50, 0), (0.60, 1), (0.72, 0), (1, 0))
for n, s_, fn, st, lp in CLIPS:
    rig.clip(n, s_, fn, st, lp)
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


if MODE == 'export':
    rk.export_glb(OUT, [rig.ob] + MESH)
    exact_time(OUT, {'cast': 0.45, 'fp_cast': 0.45, 'dash': 0.25, 'fp_dash': 0.25})
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'assets', 'jiyue.blend'))


# ============================================================ 預覽
def rest(on):
    rig.ob.data.pose_position = 'REST' if on else 'POSE'


def visible(names):
    for o in MESH:
        o.hide_render = o.name not in names


ALL = ['J_Body', 'J_Head', 'J_Arms']


def previews(out, sets):
    os.makedirs(out, exist_ok=True)
    cam_o, extra = rk.studio(bg=(0.55, 0.60, 0.66), res=(420, 640))
    floor = next(o for o in extra if o.name.startswith('_Floor'))
    sc = bpy.context.scene

    def res(w, h):
        sc.render.resolution_x, sc.render.resolution_y = w, h

    def sheet(shots, name, cols):
        """shots: [(clip 或 None, 格, shoot 參數[, 網格])]；參數為 None = 第一人稱"""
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
        v = lambda y: dict(yaw=y, pitch=2, dist=9, target=(0, 0, 0.92), ortho=1.94)
        sheet([(None, 0, v(0))] + [('idle', 0, v(y)) for y in (0, 40, 90, 180)], 'views', 5)
    if 'face' in sets:
        res(440, 440)
        sheet([(None, 0, dict(yaw=y, pitch=pt, dist=3, target=(0, 0, 1.66), ortho=0.40)) for y, pt in ((0, 0), (20, 0), (35, 5), (-35, 5), (90, 0), (-90, 5), (180, 8), (0, 45))], 'face', 4)
    if 'pose' in sets:
        res(480, 480)
        c = lambda y, pt, z, o, x=0.0, yy=-0.15: dict(yaw=y, pitch=pt, dist=4, target=(x, yy, z), ortho=o)
        MK = ALL + ['J_Mark']
        sheet([('idle', 0, c(0, 0, 1.22, 0.85)), ('idle', 0, c(0, 5, 0.95, 0.36)), ('idle', 0, c(45, 10, 0.95, 0.36)), ('idle', 0, c(-45, 10, 0.95, 0.36))]
              + [('cast', 4, c(-60, 5, 1.40, 0.7, 0, -0.3)), ('cast', 4, c(20, 5, 1.40, 0.7, 0, -0.3)), ('punch', 1, c(-60, 5, 1.40, 0.75, 0, -0.3)), ('punch', 1, c(20, 5, 1.40, 0.75, 0, -0.3))]
              + [('punch2', 1, c(60, 5, 1.40, 0.75, 0, -0.3)), ('well', 4, c(40, 5, 1.40, 0.75, 0, -0.3)), ('well', 10, c(40, 5, 1.40, 0.75, 0, -0.2)), ('tide', 13, dict(c(0, 0, 1.35, 1.35), yaw=0), MK)]
              + [('tide', 28, c(0, 0, 1.28, 0.7), MK), ('tide', 31, c(50, 10, 1.28, 0.7), MK), ('tide', 35, c(-60, 5, 1.40, 0.8, 0, -0.3), MK), (None, 0, dict(yaw=65, pitch=20, dist=4, target=tuple(hand_pt(-0.02, 0, 0)), ortho=0.42), MK)], 'pose', 4)
    q = dict(yaw=38, pitch=10, dist=6.2, target=(0, 0, 0.93), lens=100)
    qs = dict(yaw=90, pitch=3, dist=6.2, target=(0, 0, 0.93), lens=100)
    qf = dict(yaw=-25, pitch=4, dist=6.2, target=(0, 0, 0.93), lens=100)
    if 'anims1' in sets:
        res(270, 340)
        sheet([('run', f, qs) for f in (0, 4, 8, 12, 16, 20)] + [('run', 0, q), ('run', 12, qf)] + [('jump', 0, q), ('jump', 18, qs), ('win', 0, q), ('win', 0, qs)]
              + [('cast', f, qf) for f in (0, 2, 4, 8, 11)] + [('punch', f, qf) for f in (0, 1, 4, 7, 10)] + [('punch2', f, q) for f in (0, 1, 4, 7, 10)]
              + [('well', f, q) for f in (2, 4, 7, 10, 13)] + [('dash', f, qs) for f in (0, 2, 6)] + [('hit', f, q) for f in (0, 2, 6)] + [('cast', 4, qs), ('punch', 1, qs)], 'anims1', 8)
    if 'anims2' in sets:
        res(270, 340)
        ql = dict(yaw=50, pitch=14, dist=7.8, target=(0, 0.5, 0.75), lens=95)
        sheet([('tide', f, qf) for f in (0, 3, 5, 8, 12, 14, 18, 21, 26, 31, 33, 35, 38, 43, 47, 50)]
              + [('lose', f, ql) for f in (3, 8, 13, 18, 21, 39)] + [('lose', 39, dict(ql, yaw=90, pitch=2, target=(0, 0.9, 0.5))), ('lose', 39, dict(ql, yaw=0, pitch=50))], 'anims2', 8)
    if 'fp' in sets:
        floor.hide_render = True
        res(400, 225)
        sheet([(c, f, None, ['J_Arms', 'J_Mark'] if c == 'fp_tide' else ['J_Arms']) for c, f in
               [('fp_idle', 0), ('fp_run', 0), ('fp_run', 12), ('fp_dash', 3)] + [('fp_cast', f) for f in (2, 4, 7, 10)] + [('fp_punch', f) for f in (0, 1, 4, 8)] + [('fp_punch2', f) for f in (0, 1, 4, 8)]
               + [('fp_well', f) for f in (2, 4, 7, 10)] + [('fp_tide', f) for f in (5, 9, 13, 18, 22, 31, 33, 35, 38, 44, 48)]], 'fp', 5)
        floor.hide_render = False
    if 'check' in sets:
        check()


def check():
    """數值檢查：貼地、第一人稱近裁切、袖根入鏡、IK 誤差、sign/palm 位置"""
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
                z = world_verts(MESH[:3])[NOTAIL, 2]
                lo, hi = min(lo, z.min()), max(z.min(), hi)
            if n.endswith('tide') and fr in (28, 35):
                print('SIGN', n, fr, *[(b, tuple(round(c, 3) for c in rig.ob.pose.bones[b].head)) for b in ('sign', 'palm')])
        print('CHECK', n, f'near={near:.3f} shoulder_in_view={shoulder}' if n.startswith('fp_') else f'minz={lo:.3f}..{hi:.3f}', f'手腕誤差 {max(MISS) * 1000:.1f} mm')


if MODE == 'preview':
    previews(ARGS[1], (ARGS[2] if len(ARGS) > 2 else 'views,face,pose,anims1,anims2,fp,check').split(','))
