"""GPT娘・防禦龍（識別字 defense_dragon）：白龍角、龍翼、粗龍尾與高衩長禮服。工具與骨架沿用 melody_support.py
用法:
  blender -b -P blender/defense_dragon.py -- export                   建模、烘動畫、輸出 GLB 與 .blend
  blender -b -P blender/defense_dragon.py -- preview <目錄> [集合]     只算預覽圖（views face anims fp check）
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
OUT = os.path.join(ROOT, 'assets', 'defense_dragon.glb')
BLEND = os.path.join(ROOT, 'assets', 'defense_dragon.blend')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 配色（sRGB 0-255）：白＋淡紫羅蘭＋冰銀灰，內襯刻意壓深才不會融進沙地
C = dict(DRESS=(238, 238, 252), DRESS_D=(190, 178, 226), LINING=(146, 122, 206), TRIM=(168, 148, 220), SILVER=(176, 184, 208), WING=(232, 230, 244), MEMB=(158, 134, 214), SCALE=(238, 238, 248), SCALE_D=(196, 190, 226), BELLY=(204, 192, 232), SPINE=(150, 134, 200), HORN=(240, 236, 246), HORN_D=(158, 140, 204), SHOE=(226, 226, 240), IRIS=(150, 118, 214))
SKIN, SKIN_D = (250, 226, 214), (226, 188, 180)
HAIR_L, HAIR_D = (236, 237, 252), (166, 156, 206)
GLOW = (0.30, 0.17, 0.62, 1.0)

# ------------------------------------------------------------ 關節位置（左側，公尺）
ARM_A = math.radians(43)
AD = np.array([math.sin(ARM_A), 0.0, -math.cos(ARM_A)])       # 手臂方向 = 手指方向
AN = np.array([-math.cos(ARM_A), 0.0, -math.sin(ARM_A)])      # 掌心法線
AT = np.array([0.0, -1.0, 0.0])                               # 拇指側
S = np.array([0.150, 0.014, 1.398])
L1, L2 = 0.262, 0.244
E = S + AD * L1
W = E + AD * L2
HIP = np.array([0.088, 0.008, 0.945])
KNEE = np.array([0.098, -0.006, 0.535])
ANK = np.array([0.104, 0.030, 0.135])
SPLAY = math.radians(8)
EYE = Vector((0, -0.110, 1.625))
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
    k = 1 - smoothstep(0.470, 0.600, z)
    f = 1 - smoothstep(0.115, 0.175, z)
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


FRONT, BACK = (0, 1, 0), (0, -1, 0)


def tone(a, b, k):
    return tuple(np.asarray(a, float) * (1 - k) + np.asarray(b, float) * k)


def tones(a, b, k):
    """逐頂點漸層：k 為 0..1 陣列"""
    k = np.clip(np.asarray(k, float), 0, 1)[:, None]
    return np.asarray(a, float) * (1 - k) + np.asarray(b, float) * k


def knot(c, r, n_dir, th=0.12, n=40, sides=4, up=(0, 0, 1)):
    """螺旋結徽章：一條帶子繞兩圈織成的五瓣結（原創幾何），面向 n_dir"""
    c, d = np.asarray(c, float), np.asarray(n_dir, float) / np.linalg.norm(n_dir)
    x = np.cross(up, d)
    x /= np.linalg.norm(x)
    y = np.cross(d, x)
    P = []
    for t in np.linspace(0, 4 * math.pi, n + 1)[:-1]:
        q = (0.64 + 0.30 * math.cos(2.5 * t)) * r
        P.append(c + x * q * math.cos(t) + y * q * math.sin(t) + d * math.sin(2.5 * t) * r * 0.13)
    rings = []
    for i in range(n):
        t = P[(i + 1) % n] - P[i - 1]
        t /= np.linalg.norm(t)
        s = np.cross(t, d)
        s /= np.linalg.norm(s)
        rings.append(sring(P[i], s, np.cross(s, t), r * th, r * th * 0.8, sides, ph=math.pi / 4))
    V = np.concatenate(rings)
    F = [(i * sides + j, i * sides + (j + 1) % sides, ((i + 1) % n) * sides + (j + 1) % sides, ((i + 1) % n) * sides + j) for i in range(n) for j in range(sides)]
    return V, F


def grid_sheet(G, th=0.003, closed=False):
    """曲面格點 (列, 行, 3) -> 正反兩張薄片；回傳 [(V, F), (V, F)]，第一張朝 +法線（列×行）"""
    m, n = G.shape[:2]
    du = np.gradient(G, axis=0)
    dv = (np.roll(G, -1, 1) - np.roll(G, 1, 1)) if closed else np.gradient(G, axis=1)
    N = np.cross(du, dv)
    N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-12
    out = []
    for sg in (1, -1):
        V = (G + N * th * 0.5 * sg).reshape(-1, 3)
        F = []
        for i in range(m - 1):
            for j in range(n if closed else n - 1):
                k = (j + 1) % n
                f = (i * n + j, (i + 1) * n + j, (i + 1) * n + k, i * n + k)
                F.append(f if sg > 0 else f[::-1])
        out.append((V, F))
    return out


def tidy(V, F):
    """去掉重合點造成的退化面"""
    out = []
    for f in F:
        g = []
        for i in f:
            if all(np.linalg.norm(V[i] - V[j]) > 1e-6 for j in g):
                g.append(i)
        if len(g) > 2:
            out.append(tuple(g))
    return V, out


def split_iso(V, F, fn):
    """沿 fn=0 的曲線把三角網格切開，邊界才不會是鋸齒。回傳 (V, F, 邊界折線)"""
    V = [np.asarray(v, float) for v in V]
    s = [fn(v) for v in V]
    s = [1e-9 if abs(x) < 1e-9 else x for x in s]
    cut, out, seg = {}, [], []

    def at(a, b):
        k = (min(a, b), max(a, b))
        if k not in cut:
            lo, hi = 0.0, 1.0
            p, q = V[k[0]], V[k[1]]
            for _ in range(18):
                m = (lo + hi) / 2
                if (fn(p + (q - p) * m) > 0) == (s[k[0]] > 0):
                    lo = m
                else:
                    hi = m
            V.append(p + (q - p) * min(0.97, max(0.03, lo)))
            cut[k] = len(V) - 1
        return cut[k]
    for f in F:
        if len(f) != 3 or len({s[i] > 0 for i in f}) == 1:
            out.append(tuple(f))
            continue
        i = next(i for i in range(3) if (s[f[i]] > 0) != (s[f[i - 1]] > 0) and (s[f[i]] > 0) != (s[f[(i + 1) % 3]] > 0))
        a, b, c = f[i], f[(i + 1) % 3], f[(i + 2) % 3]
        p, q = at(a, b), at(a, c)
        out += [(a, p, q), (p, b, c), (p, c, q)]
        seg.append((p, q))
    link = {}
    for p, q in seg:
        link.setdefault(p, []).append(q)
        link.setdefault(q, []).append(p)
    lines, seen = [], set()
    for st in sorted(link, key=lambda i: len(link[i])):
        if st in seen:
            continue
        L, cur = [st], st
        seen.add(st)
        while True:
            nx = [q for q in link[cur] if q not in seen]
            if not nx:
                break
            cur = nx[0]
            seen.add(cur)
            L.append(cur)
        lines.append((np.array([V[i] for i in L]), L[0] in link[L[-1]] and len(L) > 2))
    return np.array(V), out, lines


def cord(P, r, closed=False, n=4, step=0.018):
    """沿折線的細滾邊；先等距重取樣再平滑"""
    P = np.asarray(P, float)
    if closed:
        P = np.concatenate([P, P[:1]])
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    m = max(3, int(L[-1] / step) + 1)
    Q = np.stack([np.interp(np.linspace(0, L[-1], m), L, P[:, k]) for k in range(3)], 1)
    for _ in range(2):
        Q[1:-1] = Q[1:-1] * 0.5 + (Q[:-2] + Q[2:]) * 0.25
    c = P.mean(0)
    rings = []
    for i in range(m):
        d = Q[min(i + 1, m - 1)] - Q[max(i - 1, 0)]
        d /= np.linalg.norm(d) + 1e-12
        o = Q[i] - (0, 0.004, Q[i][2])
        o = o - d * (o @ d)
        o /= np.linalg.norm(o) + 1e-12
        rings.append(sring(Q[i], np.cross(d, o), o, r, r * 0.8, n))
    return loft(rings)


def gem(c, r, h, d=(0, -1, 0)):
    """小菱晶"""
    c, d = np.asarray(c, float), np.asarray(d, float) / np.linalg.norm(d)
    x = np.cross((0, 0, 1), d)
    x /= np.linalg.norm(x)
    z = np.cross(d, x)
    V = np.array([c + x * r, c + z * h, c - x * r, c - z * h, c + d * r * 0.7, c - d * r * 0.5])
    return V, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5)]


def tassel(c, ln, r=0.010):
    return cyl(c, (0, 0, -1), [(0, r * 0.35), (ln * 0.10, r * 0.75), (ln * 0.20, r * 0.75), (ln * 0.26, r * 0.45), (ln * 0.34, r * 0.8), (ln, r * 1.15)], 6)


def tas_col(i, c):
    return C['TRIM'] if i // 6 in (0, 1, 2) else C['SILVER']


# ============================================================ G_Body：禮服、腿、龍翼、龍尾
body, knots = Build('G_Body'), Build('G_Knot')
N_T = 32
#         z      半寬    前     後
TORSO = [(0.985, 0.150, 0.098, 0.116), (1.030, 0.134, 0.088, 0.098), (1.072, 0.119, 0.081, 0.083), (1.112, 0.112, 0.079, 0.077), (1.155, 0.116, 0.084, 0.079), (1.200, 0.125, 0.094, 0.085), (1.245, 0.134, 0.112, 0.089),
         (1.285, 0.139, 0.120, 0.090), (1.325, 0.141, 0.110, 0.089), (1.365, 0.143, 0.090, 0.087), (1.400, 0.138, 0.074, 0.081), (1.424, 0.110, 0.062, 0.072), (1.440, 0.074, 0.054, 0.061), (1.452, 0.056, 0.049, 0.052)]


def skin_at(p):
    """>0 是露出的皮膚：削肩掛頸、露背、腰側挖空"""
    x, y, z = p
    x = abs(x)
    halter = min(z - 1.322, x - (0.100 - 0.50 * (z - 1.350)) - 0.6 * max(0, 1.36 - z))
    back = min(y - 0.020, z - 1.058 - 2.6 * x * x)
    waist = 0.05 * (1 - math.sqrt(((z - 1.098) / 0.052) ** 2 + ((y + 0.012) / 0.050) ** 2)) if x > 0.05 else -1
    return max(halter, back, waist)


rows = [TORSO[0]]
for a, b in zip(TORSO, TORSO[1:]):
    rows += ([tuple((np.array(a) + np.array(b)) / 2)] if b[0] - a[0] > 0.034 else []) + [b]
TV, TF = tri_sym(*loft([sring((0, 0.004, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.15, 0, yb) for z, hw, yf, yb in rows]))
TV, TF, LINES = split_iso(TV, TF, skin_at)
body.add((TV, TF), lambda i, c: SKIN if skin_at(c) > 0 else C['DRESS'], w_torso, ao=0.55)
TT = bvh_of((TV, TF))
for L, cl in LINES:
    if len(L) > 5:
        body.add(cord(L, 0.0042, cl), C['TRIM'], w_torso, ao=0.2)
RB = lambda pts, d, w, col, off=0.0030, mirror=False, wf=w_torso: body.add(ribbon(TT, pts, d, w, off, 0.022), C[col], wf, mirror=mirror, fix=False, ao=0.25)
RB([(0.0, 0, 1.425), (0.0, 0, 1.050)], FRONT, 0.0050, 'SILVER')
RB([(0.012, 0, 1.440), (0.046, 0, 1.360), (0.082, 0, 1.312)], FRONT, 0.0050, 'SILVER', mirror=True)                                     # 領口交叉飾帶
RB([(0.086, 0, 1.232), (0.066, 0, 1.190), (0.050, 0, 1.120), (0.052, 0, 1.040)], FRONT, 0.0040, 'DRESS_D', 0.0026, mirror=True)          # 公主線
for z, k in ((1.392, 0.8), (1.352, 1), (1.306, 1.25), (1.254, 1), (1.206, 0.9), (1.160, 1), (1.108, 1.35), (1.060, 0.9)):               # 胸前菱格鍊
    body.add(decal(TT, [(0, z + 0.017 * k), (0.0105 * k, z), (0, z - 0.017 * k), (-0.0105 * k, z)], [(0, 1, 2, 3)], FRONT, 0.0046, 0.03, 0.03), C['TRIM'], w_torso, fix=False, ao=0.2)
    body.add(decal(TT, [(0, z + 0.008 * k), (0.0048 * k, z), (0, z - 0.008 * k), (-0.0048 * k, z)], [(0, 1, 2, 3)], FRONT, 0.0062, 0.03, 0.03), C['DRESS'], w_torso, fix=False, ao=0.1)
for x, z in ((0.046, 1.360), (0.081, 1.314)):
    body.add(decal(TT, [(x, z + 0.010), (x + 0.007, z), (x, z - 0.010), (x - 0.007, z)], [(0, 1, 2, 3)], FRONT, 0.0046, 0.03, 0.03), C['TRIM'], w_torso, mirror=True, fix=False, ao=0.2)
NECK = [(1.400, 0.018, 0.045), (1.445, 0.017, 0.043), (1.490, 0.012, 0.0405), (1.530, 0.006, 0.0405), (1.575, 0.002, 0.042)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.02, 16, 2.1) for z, y, r in NECK]), SKIN, w_neck, ao=0.6)
COL = [(1.434, 0.016, 0.0550), (1.444, 0.016, 0.0540), (1.472, 0.013, 0.0465), (1.482, 0.0125, 0.0480), (1.487, 0.0125, 0.0475), (1.485, 0.0125, 0.0425), (1.440, 0.016, 0.0440)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.03, 20, 2.1) for z, y, r in COL], False, False), lambda i, c: C['TRIM'] if i // 20 in (0, 2, 3) else C['DRESS'], w_neck, ao=0.3)
body.add(gem((0, -0.044, 1.460), 0.008, 0.013), C['TRIM'], w_neck, smooth=False, ao=0.1)
PELV = [(1.010, 0.140, 0.092, 0.102), (0.960, 0.150, 0.098, 0.112), (0.905, 0.146, 0.090, 0.112), (0.855, 0.124, 0.074, 0.102), (0.820, 0.078, 0.064, 0.084), (0.802, 0.034, 0.040, 0.050)]
body.add(loft([sring((0, 0.004, z), (1, 0, 0), (0, -1, 0), hw, yf, 16, 2.3, 0, yb) for z, hw, yf, yb in PELV]), C['DRESS_D'], w_pelvis, ao=0.3)

# ---- 腿與高跟鞋
N_L = 12
LEG = [(0.970, 0.052, 0.074), (0.930, 0.068, 0.086), (0.870, 0.074, 0.088), (0.790, 0.071, 0.080), (0.700, 0.062, 0.069), (0.610, 0.0535, 0.0595), (0.560, 0.049, 0.054), (0.520, 0.0455, 0.051),
       (0.470, 0.045, 0.051), (0.400, 0.048, 0.055), (0.320, 0.044, 0.050), (0.235, 0.034, 0.039), (0.178, 0.028, 0.032), (0.158, 0.0275, 0.031), (0.115, 0.027, 0.032)]


def leg_c(z):
    x = np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[0], KNEE[0], HIP[0]])
    y = np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[1], KNEE[1], HIP[1]])
    if 0.18 < z < 0.50:
        y += 0.012 * math.sin((z - 0.18) / 0.32 * math.pi)
    return np.array([x, y, z])


def leg_band(z, h, rx, ry, col):
    body.add(loft([sring(leg_c(z + q * h), (1, 0, 0), (0, -1, 0), rx + e, ry + e, N_L, 2.0) for q, e in ((-0.5, 0.0), (-0.45, 0.0035), (0.45, 0.0035), (0.5, 0.0))], False, False), col, w_leg, mirror=True, ao=0.2)


body.add(loft([sring(leg_c(z), (1, 0, 0), (0, -1, 0), rx, ry, N_L, 2.0) for z, rx, ry in LEG]), SKIN, w_leg, mirror=True, ao=0.5)
leg_band(0.652, 0.013, 0.0570, 0.0635, C['SILVER'])                         # 腿環
leg_band(0.618, 0.007, 0.0540, 0.0600, C['TRIM'])
leg_band(0.176, 0.012, 0.0285, 0.0325, C['SILVER'])                         # 踝帶
for z, r, h in ((0.634, 0.011, 0.024), (0.600, 0.007, 0.014)):
    body.add(gem(leg_c(z) + (0.010, -0.0640, 0), r, h), C['TRIM'], w_leg, mirror=True, smooth=False, ao=0.1)
body.add(tassel(leg_c(0.172) + (0.036, -0.006, 0), 0.062, 0.007), tas_col, 'foot_L', mirror=True, ao=0.2)
ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())


def foot(P):
    return np.asarray(P) @ ZS.T + (ANK[0], ANK[1], 0)


#         y      半寬    底     頂
SHOE_S = [(0.046, 0.016, 0.076, 0.118), (0.034, 0.026, 0.070, 0.140), (0.004, 0.0275, 0.058, 0.126), (-0.036, 0.0270, 0.036, 0.094), (-0.074, 0.0320, 0.012, 0.064),
          (-0.108, 0.0340, 0.002, 0.048), (-0.142, 0.0290, 0.001, 0.037), (-0.172, 0.0170, 0.002, 0.026), (-0.192, 0.0060, 0.004, 0.016)]
V, F = loft([sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, 12, 2.3) for y, hw, z0, z1 in SHOE_S])
body.add((foot(V), F), lambda i, c: SKIN if 0.050 < c[2] < 0.108 and c[1] < 0.030 and i % 12 in (2, 3) else C['SHOE'], 'foot_L', mirror=True, ao=0.4)
V, F = cyl((0, 0.040, 0.082), (0, 0.06, -1), [(0, 0.0165), (0.030, 0.0100), (0.076, 0.0075), (0.082, 0.0090)], 8)
body.add((foot(V), F), C['TRIM'], 'foot_L', mirror=True, ao=0.4)
V, F = gem((0, -0.092, 0.060), 0.010, 0.012, (0, -0.55, 0.83))
body.add((foot(V), F), C['TRIM'], 'foot_L', mirror=True, smooth=False, ao=0.1)

# ---- 高衩長裙：四片裙甲，開衩在角色右腿正面；外白、內襯紫
#          z      半寬   前     後    皺褶   衩寬(度)
SKIRT_Z = [(1.030, 0.140, 0.094, 0.100, 0.000, 2), (0.950, 0.170, 0.116, 0.136, 0.002, 5), (0.850, 0.192, 0.138, 0.160, 0.005, 16), (0.700, 0.215, 0.160, 0.190, 0.009, 30),
           (0.520, 0.244, 0.186, 0.230, 0.014, 40), (0.330, 0.276, 0.214, 0.280, 0.020, 46), (0.170, 0.308, 0.242, 0.330, 0.027, 50), (0.085, 0.330, 0.262, 0.362, 0.034, 52)]
SLIT = math.radians(-40)
PIV_F, PIV_B = np.array([0.085, -0.050, 0.930]), np.array([0.085, 0.075, 0.930])


def skirt_r(z, k):
    return np.interp(-z, [-r[0] for r in SKIRT_Z], [r[k] for r in SKIRT_Z])


def w_dress(V):
    """上緣跟骨盆，往下交給前後左右四根裙骨"""
    x, y, z = V.T
    k = 1 - smoothstep(0.82, 0.975, z)
    lr = smoothstep(-0.10, 0.10, x)
    fb = smoothstep(-0.11, 0.12, y)
    return {'hips': 1 - k, 'skF_L': k * lr * (1 - fb), 'skF_R': k * (1 - lr) * (1 - fb), 'skB_L': k * lr * fb, 'skB_R': k * (1 - lr) * fb}


def fold(a, z):
    """布料皺褶 -1..1：往下漸深、帶一點斜度，間距不完全一樣"""
    return 0.72 * math.cos(9 * a + 1.6 * z + 0.5 * math.sin(2 * a)) + 0.28 * math.cos(17 * a - 2.2 * z + 1.0)


def skirt_pt(a, z, ex=0.0, wv=1.0):
    """a=0 正面、+90 度＝角色左側"""
    hw, yf, yb, w = (skirt_r(z, k) for k in (1, 2, 3, 4))
    k = 1 + wv * w * 1.15 * fold(a, z) / hw
    s, c = math.sin(a), math.cos(a)
    return np.array([s * (hw * k + ex), -c * ((yf if c > 0 else yb) * k + ex), z])


def slit_rise(a, z):
    """開衩兩側的下襬往上收成弧線"""
    return 0.13 * smoothstep(0.62, 0.08, z) * max(0, math.cos(a - SLIT)) ** 7


def span(z, n):
    g = math.radians(skirt_r(z, 5)) / 2
    return np.linspace(SLIT + g, SLIT + 2 * math.pi - g, n)


ZR, N_K = (1.030, 0.985, 0.930, 0.850, 0.760, 0.660, 0.550, 0.440, 0.330, 0.230, 0.150), 54
G = np.array([[skirt_pt(a, z) + (0, 0, slit_rise(a, z)) for a in span(z, N_K)] for z in ZR])
FD = np.array([[fold(a, z) for a in span(z, N_K)] for z in ZR]).ravel()
DP = np.repeat([(1.03 - z) / 0.95 for z in ZR], N_K)
fr, bk = grid_sheet(G, 0.005)
body.add(fr, None, w_dress, fix=False, vcol=tones(C['DRESS'], C['DRESS_D'], np.maximum(0, 0.42 - 0.95 * FD) * (0.40 + 1.1 * DP)), ao=0.40)
body.add(bk, None, w_dress, fix=False, vcol=tones(C['DRESS_D'], C['LINING'], 0.30 + 0.75 * DP), ao=0.45)
KT = bvh_of(fr)
# 下襬荷葉邊：接在裙底，往外翻、波浪較密
N_H2 = 112
G = []
for i, (q, ex, w) in enumerate(((0.0, 0.001, 0.0), (0.030, 0.010, 0.45), (0.062, 0.030, 1.0), (0.074, 0.040, 1.15))):
    row = []
    for a in span(0.150, N_H2):
        r = math.cos(24 * a + 0.8 * math.sin(3 * a))
        z = 0.153 - q * (1 + 0.10 * r * w) + slit_rise(a, 0.150)
        p = skirt_pt(a, 0.150, ex + 0.017 * r * w)
        row.append((p[0], p[1], z))
    G.append(row)
WAVE = np.array([math.cos(24 * a + 0.8 * math.sin(3 * a)) for a in span(0.150, N_H2)])
fr, bk = grid_sheet(np.array(G), 0.004)
RK = np.repeat([0, 0.35, 0.8, 1.0], N_H2)
body.add(fr, None, w_dress, fix=False, vcol=tones(C['DRESS'], C['TRIM'], np.maximum(np.maximum(0, 0.40 - 0.80 * np.tile(WAVE, 4)) * (0.3 + 0.7 * RK), (RK > 0.99) * 0.75)), ao=0.35)
body.add(bk, None, w_dress, fix=False, vcol=tones(C['LINING'], C['TRIM'], RK * 0.6), ao=0.35)


def on_skirt(a, z, off=0.012):
    d = np.array([math.sin(a), -math.cos(a), 0.0])
    h, _ = cast(KT, Vector(d * 0.8 + (0, 0, z)), -d)
    return np.array(h) + d * off, d


def on_hem(z, off, n):
    return [skirt_pt(a, z, off) + (0, 0, slit_rise(a, z)) for a in span(z, n)]


body.add(cord(on_hem(0.156, 0.005, 90), 0.0042, n=4, step=0.030), C['TRIM'], w_dress, ao=0.1)                  # 下襬銀紫雙線
body.add(cord(on_hem(0.262, 0.004, 90), 0.0030, n=3, step=0.034), C['SILVER'], w_dress, ao=0.1)
# 開衩兩側的瀑布荷葉
for e in (0, -1):
    G = []
    for i, z in enumerate(np.linspace(0.955, 0.120, 40)):
        a = span(z, 3)[e]
        p = skirt_pt(a, z) + (0, 0, slit_rise(a, z))
        t = np.array([math.cos(a), math.sin(a), 0]) * (-1 if e == 0 else 1)    # 朝開衩中央
        o = np.array([math.sin(a), -math.cos(a), 0])
        k = smoothstep(0.0, 0.25, i / 39)
        w = math.sin(i * 1.05)
        G.append([p - t * 0.004 + o * 0.004, p + t * 0.020 * k + o * (0.013 + 0.012 * w) * k, p + t * 0.034 * k + o * (0.012 + 0.026 * w) * k])
    s1, s2 = grid_sheet(np.array(G), 0.004)
    if e == 0:
        s1, s2 = s2, s1
    kc = np.tile([0.0, 0.18, 0.80], 40)
    body.add(s1, None, w_dress, fix=False, vcol=tones(C['DRESS'], C['TRIM'], kc), ao=0.35)
    body.add(s2, None, w_dress, fix=False, vcol=tones(C['DRESS_D'], C['LINING'], 0.3 + kc * 0.5), ao=0.35)

# 腰鍊、胯側徽章、垂飾
for a0, a1, dz in ((-62, 70, 0.034), (-62, 70, 0.075), (70, 176, 0.022), (-62, -176, 0.022)):
    pts = [on_skirt(math.radians(lerp(a0, a1, k)), 0.992 - dz * math.sin(math.pi * k), 0.007) for k in np.linspace(0, 1, 11)]
    body.add(cord([p for p, _ in pts], 0.0036, n=4, step=0.022), C['SILVER'], w_dress, ao=0.2)
    if dz > 0.03:
        for p, d in pts[2:9:2]:
            body.add(gem(p + d * 0.003, 0.0075, 0.010, d), C['TRIM'], w_dress, smooth=False, ao=0.1)
for a, z, r, tas in ((-60, 0.965, 0.044, 0.085), (56, 0.950, 0.052, 0.110)):
    p, d = on_skirt(math.radians(a), z, 0.014)
    knots.add(knot(p, r, d), C['TRIM'], w_dress)
    q = p + d * 0.004 - (0, 0, r + 0.018)
    body.add(gem(q, 0.011, 0.020, d), C['SILVER'], w_dress, smooth=False, ao=0.1)
    if a > 0:
        body.add(gem(q + d * 0.006 - (0, 0, 0.042), 0.013, 0.022, d), C['SILVER'], w_dress, smooth=False, ao=0.1)
    body.add(tassel(q + d * (0.012 if a > 0 else 0.004) - (0, 0, 0.066 if a > 0 else 0.020), tas), tas_col, w_dress, ao=0.2)
    for da, l2 in ((11, 0.050), (-11, 0.042)):
        p2, d2 = on_skirt(math.radians(a + da), z - 0.030, 0.012)
        body.add(tassel(p2, l2, 0.007), tas_col, w_dress, ao=0.2)
for a, z, r in ((22, 0.215, 0.040), (72, 0.210, 0.048), (150, 0.212, 0.046), (210, 0.212, 0.046), (272, 0.212, 0.044)):
    p, d = on_skirt(math.radians(a), z, 0.014)
    knots.add(knot(p, r, d, n=35), C['TRIM'], w_dress)
    for da in (-13, 13):
        p, d = on_skirt(math.radians(a + da), z + 0.004, 0.006)
        body.add(gem(p, 0.009, 0.019, d), C['SILVER'], w_dress, smooth=False, ao=0.1)

# ---- 龍翼：雙層翼膜，正面（內側）紫、背面白
W0, W1, WT1, WT2, WT3, WB = (np.array(q) for q in ((0.055, 0.092, 1.335), (0.335, 0.215, 1.490), (0.640, 0.250, 1.030), (0.480, 0.240, 0.985), (0.300, 0.205, 1.005), (0.060, 0.094, 1.165)))


def w_wing(V):
    d = (W1 - W0) / np.linalg.norm(W1 - W0)
    s = (V - W0) @ d / np.linalg.norm(W1 - W0)
    k = smoothstep(0.72, 1.12, s + 0.28 * smoothstep(1.35, 1.05, V[:, 2]) * smoothstep(0.25, 0.42, V[:, 0]))
    r = 1 - smoothstep(-0.02, 0.10, s)
    return {'chest': r * 0.6, 'wingA_L': (1 - r * 0.6) * (1 - k), 'wingB_L': (1 - r * 0.6) * k}


def bez(a, m, b):
    """過中點 m 的弧線"""
    c = 2 * np.asarray(m) - (a + b) / 2
    return lambda t: a * (1 - t) ** 2 + c * 2 * t * (1 - t) + b * t * t


ARM = bez(W1, W0 * 0.5 + W1 * 0.5 + (0, 0, 0.034), W0)
FNG = [bez(W1, (W1 + t) / 2 + np.array([bow, 0.012, bow * 0.62]), t) for t, bow in ((WT1, 0.088), (WT2, 0.046), (WT3, 0.020))]
FNG.append(bez(W1, (W1 + WB) / 2, WB))
nw = np.cross(WT1 - W1, WB - W1)
nw = nw / np.linalg.norm(nw) * (1 if nw[1] > 0 else -1)                      # 朝背後
for a, b, dip in ((FNG[0], FNG[1], 0.20), (FNG[1], FNG[2], 0.17), (FNG[2], FNG[3], 0.18), (FNG[3], ARM, 0.0)):
    G, K1, K2 = [], [], []
    for s in np.linspace(0.02, 1, 8):
        for t in np.linspace(0, 1, 7):
            q = 4 * t * (1 - t)
            e = min(1.0, s)
            G.append(a(e) * (1 - t) + b(e) * t + (W1 - (a(1) + b(1)) / 2) * dip * q * s ** 3 + nw * 0.026 * q * math.sin(math.pi * min(1, s * 0.85)))
            K1.append(0.12 + 0.55 * q * (0.35 + 0.65 * s))
            K2.append(0.85 * (1 - q) * (1 - 0.4 * s) + 0.10)
    s1, s2 = grid_sheet(np.array(G).reshape(8, 7, 3), 0.005)
    v = s1[0][s1[1][20][0]], s1[0][s1[1][20][1]], s1[0][s1[1][20][2]]
    if np.cross(v[1] - v[0], v[2] - v[0]) @ nw < 0:
        s1, s2 = s2, s1
    body.add(tidy(*s1), None, w_wing, mirror=True, fix=False, vcol=tones(C['WING'], C['TRIM'], K1), ao=0.35)
    body.add(tidy(*s2), None, w_wing, mirror=True, fix=False, vcol=tones(C['MEMB'], C['LINING'], K2), ao=0.35)


def taper(fn, t0, t1, n, rr_, sides, ca, cb, wf, up=(0, 0, 1), flat=1.0, bump=0.0):
    ts = np.linspace(t0, t1, n)
    V, F = tube([fn(t) for t in ts], [np.interp(t, np.linspace(0, 1, len(rr_)), rr_) * (1 + bump * (i % 2)) for i, t in enumerate(np.linspace(0, 1, n))], sides, up, flat)
    body.add((V, F), None, wf, mirror=True, vcol=tones(ca, cb, np.repeat(np.linspace(0, 1, n) ** 2, sides)), ao=0.3)


taper(lambda t: ARM(1 - t) - (np.array((0.02, 0.02, 0.01)) if t == 0 else 0), 0, 1, 9, [0.032, 0.023, 0.018, 0.020], 8, C['WING'], C['WING'], w_wing)
for f, r in zip(FNG[:3], (0.0150, 0.0125, 0.0110)):
    taper(f, 0, 1, 9, [r, r * 0.80, r * 0.62, r * 0.16], 6, C['WING'], C['TRIM'], w_wing)
body.add(spike(W1, (0.15, 0.1, 1), 0.078, 0.014, 0.012, (-0.035, 0.02, 0), 6), C['SPINE'], w_wing, mirror=True, ao=0.3)
body.add(spike(ARM(0.45), (-0.1, 0.1, 1), 0.034, 0.009, 0.008, (-0.012, 0.01, 0), 5), C['SPINE'], w_wing, mirror=True, ao=0.3)

# ---- 粗壯龍尾：一片片疊起來的鱗、紫色腹甲、背脊棘刺
TP = np.array([(0, 0.060, 0.985), (0, 0.300, 0.840), (0, 0.520, 0.590), (0, 0.720, 0.350), (0, 0.930, 0.190), (0, 1.170, 0.120), (0, 1.400, 0.150)])
TR = [0.088, 0.108, 0.104, 0.085, 0.060, 0.036, 0.006]
N_TR, N_TC = 43, 12


def spline(P, u):
    """Catmull-Rom；u 0..1"""
    P = np.asarray(P, float)
    x = min(max(u, 0), 1) * (len(P) - 1)
    i = min(int(x), len(P) - 2)
    t = x - i
    a, b, c, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)


US = np.linspace(0, 1, N_TR)
TC = np.array([spline(TP, u) for u in US])


def w_tail(V):
    """依最近的尾巴中心點分配到五節骨頭"""
    i = ((V[:, None, 1:] - TC[None, :, 1:]) ** 2).sum(2).argmin(1)
    s = US[i] * 6
    w = {}
    for k in range(5):
        lo = smoothstep(k - 0.35, k + 0.35, s) if k else np.ones(len(V))
        hi = smoothstep(k + 0.65, k + 1.35, s) if k < 4 else np.zeros(len(V))
        w['tail%d' % (k + 1)] = lo * (1 - hi)
    r = 1 - smoothstep(0.0, 0.7, s)
    w = {k: a * (1 - r * 0.7) for k, a in w.items()}
    w['hips'] = r * 0.7
    return w


dirs = []
for i, u in enumerate(US):
    d = TC[min(i + 1, N_TR - 1)] - TC[max(i - 1, 0)]
    d /= np.linalg.norm(d)
    n_ = np.cross((1.0, 0, 0), d) * (1 if np.cross((1.0, 0, 0), d)[2] > 0 else -1)
    dirs.append((n_, d, np.interp(u * 6, range(7), TR)))


def tail_pt(i, a, k=1.0):
    """第 i 圈、角度 a（90 度＝背脊）、半徑倍率 k"""
    i = min(i, N_TR - 1)
    n_, _, r = dirs[i]
    return TC[i] + (np.array((1.02, 0, 0)) * math.cos(a) + n_ * math.sin(a)) * r * k


body.add(loft([np.array([tail_pt(i, 2 * math.pi * j / 10, 0.93) for j in range(10)]) for i in range(0, N_TR, 2)]), C['HORN_D'], w_tail, ao=0.2)       # 鱗片底層
V, F, K = [], [], []
st = math.pi / N_TC
for i in range(-1, N_TR - 2):
    for j in range(N_TC):
        a = 2 * math.pi * j / N_TC + (i % 2) * st
        up = math.sin(a)
        i0 = max(i, 0)
        b = len(V)
        lift = 1.10 if up > -0.55 else 1.04
        V += [tail_pt(i0, a, 0.95), tail_pt(i + 1, a + st, 0.99), tail_pt(i + 2, a, lift), tail_pt(i + 1, a - st, 0.99), tail_pt(i + 1, a, 1.06 if up > -0.55 else 1.01)]
        F += [(b, b + 1, b + 4), (b + 1, b + 2, b + 4), (b + 2, b + 3, b + 4), (b + 3, b, b + 4)]
        lo, hi = (C['SCALE_D'], C['SCALE']) if up > -0.55 else (C['TRIM'], C['BELLY'])
        K += [lo, tone(lo, hi, 0.55), hi, tone(lo, hi, 0.55), tone(lo, hi, 0.92)]
V = np.array(V)
F = [f if np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]]) @ (V[f[2]] - TC[((TC - V[f[2]]) ** 2).sum(1).argmin()]) >= 0 else f[::-1] for f in F]
keep = [f for f in F if np.linalg.norm(np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])) > 1e-9]
body.add((V, keep), None, w_tail, fix=False, vcol=K, ao=0.35)
for i in range(3, N_TR - 3, 2):                                             # 背脊棘刺：往尾尖倒的彎刃
    n_, d, r = dirs[i]
    h = 0.032 + 0.062 * (r / 0.108)
    b0 = TC[i] + n_ * r * 0.92
    rs = []
    for t, l, w_ in ((0.0, 0.042, 0.17), (0.35, 0.030, 0.12), (0.70, 0.015, 0.06), (1.0, 0.0015, 0.008)):
        c = b0 + n_ * h * t + d * h * 0.95 * t ** 1.7
        rs.append(np.array([c - d * l, c + (r * w_ + 0.001, 0, 0), c + d * l * 0.9, c - (r * w_ + 0.001, 0, 0)]))
    V, F = loft(rs)
    body.add((V, F), None, w_tail, smooth=False, vcol=tones(C['SCALE'], C['SPINE'], np.repeat([0.15, 0.35, 0.75, 1.0], 4)), ao=0.15)

# ============================================================ G_Arms：裸肩、荷葉長袖與手；G_Rune：掌心的淡紫法術微光
arms_b = Build('G_Arms')


def arm_ring(s, r, n=12, flat=1.0, p=2.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n, p)


ARM_R = [(-0.050, 0.020), (-0.036, 0.034), (-0.010, 0.0455), (0.030, 0.0465), (0.090, 0.0420), (0.160, 0.0385), (0.225, 0.0360), (0.262, 0.0350), (0.310, 0.0345), (0.370, 0.0310), (0.430, 0.0265), (0.480, 0.0235), (0.512, 0.0225)]
arms_b.add(loft([arm_ring(s, r) for s, r in ARM_R]), SKIN, w_arm, mirror=True, ao=0.6)
#        s      外徑   皺褶
SLV = [(0.150, 0.0470, 0), (0.200, 0.0500, 0.02), (0.260, 0.0550, 0.04), (0.330, 0.0645, 0.07), (0.400, 0.0790, 0.10), (0.465, 0.0970, 0.13)]
N_A = 36
AA = 2 * np.pi * np.arange(N_A) / N_A


def sleeve_ring(s, r, wv, out=0.0, wave=0.0, drape=0.62):
    """寬袖：下緣垂得比上緣長；wave 為袖口荷葉的密波"""
    c = S + AD * s
    q = sring(c, AT, AN, r, r, N_A)
    dn = np.clip(-(q - c)[:, 2] / r, 0, 1)
    f = np.cos(5 * AA + s * 5)
    q = c + (q - c) * (1 + wv * f + wave * np.cos(9 * AA + 0.6))[:, None]
    q += AD * (0.40 * wv * r * np.cos(5 * AA) + out)[:, None]
    q[:, 2] -= (drape * max(0, s - 0.24) ** 1.15 + out * 0.9) * dn ** 1.3
    return q


def arm_band(s, h, r, col, e=0.0035, n=12):
    arms_b.add(loft([arm_ring(s - h / 2, r, n), arm_ring(s - h * 0.42, r + e, n), arm_ring(s + h * 0.42, r + e, n), arm_ring(s + h / 2, r, n)]), col, w_arm, mirror=True, ao=0.2)


# 外層長袖放在 G_Body：第一人稱只畫手臂，才不會擋住手
G = np.array([sleeve_ring(*r) for r in SLV])
KF = np.concatenate([0.50 - 0.95 * np.cos(5 * AA + s * 5) for s, _, _ in SLV]) * np.repeat(np.linspace(0.35, 1.0, len(SLV)), N_A)
s1, s2 = grid_sheet(G, 0.005, True)
if (s1[0] - G.reshape(-1, 3))[0] @ (G[0, 0] - G[0].mean(0)) < 0:
    s1, s2 = s2, s1
body.add(s1, None, w_arm, mirror=True, fix=False, vcol=tones(C['DRESS'], C['DRESS_D'], KF), ao=0.4)
body.add(s2, None, w_arm, mirror=True, fix=False, vcol=tones(C['TRIM'], C['LINING'], np.repeat(np.linspace(0.4, 1, len(SLV)), N_A)), ao=0.4)
s, r, wv = SLV[-1]                                                          # 袖口荷葉邊
G = np.array([sleeve_ring(s, r * k, wv, o, w) for k, o, w in ((1.0, 0.0, 0.0), (1.05, 0.018, 0.04), (1.13, 0.036, 0.085))])
f1, f2 = grid_sheet(G, 0.005, True)
if (f1[0] - G.reshape(-1, 3))[0] @ (G[0, 0] - G[0].mean(0)) < 0:
    f1, f2 = f2, f1
RK = np.repeat([0.05, 0.30, 0.95], N_A)
body.add(f1, None, w_arm, mirror=True, fix=False, vcol=tones(C['DRESS'], C['TRIM'], RK), ao=0.3)
body.add(f2, None, w_arm, mirror=True, fix=False, vcol=tones(C['LINING'], C['TRIM'], RK * 0.7), ao=0.3)
# 內層貼手的窄袖（第一人稱看到的就是這層）
IN = [(0.170, 0.0440, 0.0, 0.0, 0.0), (0.240, 0.0450, 0.02, 0.0, 0.0), (0.310, 0.0480, 0.04, 0.0, 0.0), (0.375, 0.0540, 0.05, 0.0, 0.0), (0.418, 0.0600, 0.06, 0.0, 0.0), (0.418, 0.0630, 0.06, 0.012, 0.035), (0.418, 0.0690, 0.06, 0.024, 0.070)]
G = np.array([sleeve_ring(*r, 0.16) for r in IN])
s1, s2 = grid_sheet(G, 0.004, True)
if (s1[0] - G.reshape(-1, 3))[0] @ (G[0, 0] - G[0].mean(0)) < 0:
    s1, s2 = s2, s1
KF = (0.35 - 0.45 * np.cos(5 * AA)) * 0.8
arms_b.add(s1, None, w_arm, mirror=True, fix=False, vcol=np.concatenate([tones(C['DRESS'], C['DRESS_D'], KF)] * 5 + [tones(C['DRESS'], C['TRIM'], np.full(N_A, k)) for k in (0.35, 0.95)]), ao=0.3)
arms_b.add(s2, None, w_arm, mirror=True, fix=False, vcol=tones(C['TRIM'], C['LINING'], np.repeat(np.linspace(0.6, 1, len(IN)), N_A)), ao=0.3)
G = np.array([sring(S + AD * s, AT, AN, r, r, N_A) * 1.0 + AD * (0.004 * np.cos(9 * AA) * w)[:, None] for s, r, w in ((0.122, 0.0510, 0), (0.108, 0.0535, 0.6), (0.096, 0.0570, 1.0))])
for V, F in grid_sheet(G, 0.004, True):                                     # 袖頂小荷葉
    arms_b.add((V, F), None, w_arm, mirror=True, fix=False, vcol=tones(C['DRESS'], C['TRIM'], np.repeat([0.1, 0.35, 0.9], N_A)), ao=0.3)
arm_band(0.128, 0.012, 0.0490, C['TRIM'])
arm_band(0.142, 0.014, 0.0480, C['SILVER'])
arm_band(0.156, 0.010, 0.0480, C['TRIM'])
arm_band(0.468, 0.008, 0.0262, C['TRIM'])
arm_band(0.484, 0.022, 0.0250, C['SILVER'])
arm_band(0.500, 0.008, 0.0248, C['TRIM'])
for s, r, k in ((0.142, 0.0535, 1.0), (0.484, 0.0300, 0.75)):               # 臂環與手環的菱晶（朝外側）
    c = S + AD * s - AN * r
    arms_b.add((np.array([c + AT * 0.011 * k, c + AD * 0.017 * k, c - AT * 0.011 * k, c - AD * 0.017 * k, c - AN * 0.008 * k, c + AN * 0.004]), [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5)]), C['TRIM'], w_arm, mirror=True, smooth=False, ao=0.1)


def pring(u, v0, v1, th, w0=0.0, n=12, p=2.7):
    return sring(hand_pt(u, (v0 + v1) / 2, w0), AT, AN, (v1 - v0) / 2, th / 2, n, p)


HK = 0.90
PALM = [tuple(HK * x for x in r) for r in
        ((-0.040, -0.0215, 0.0215, 0.037, 0), (-0.013, -0.0225, 0.0225, 0.033, 0), (0.011, -0.0275, 0.0280, 0.031, 0.001), (0.037, -0.0345, 0.0355, 0.031, 0.001),
         (0.061, -0.0375, 0.0375, 0.028, 0), (0.080, -0.0378, 0.0378, 0.024, -0.002), (0.092, -0.0355, 0.0355, 0.015, -0.004))]
arms_b.add(loft([pring(*r) for r in PALM]), SKIN, w_arm, mirror=True, ao=0.6)


def finger(v, vt, r, kn, jt, tip, wf, w0=-0.004):
    rows = [(kn - 0.019, r * 0.95), (kn - 0.002, r * 1.12), (kn + 0.015, r * 1.0), (jt - 0.008, r * 0.97), (jt, r * 1.04), (jt + 0.009, r * 0.95),
            (tip - 0.014, r * 0.87), (tip - 0.004, r * 0.64), (tip, r * 0.28)]
    rs = []
    for u, q in rows:
        k = max(0.0, (u - kn) / (tip - kn))
        rs.append(sring(hand_pt(u, v + (vt - v) * k, w0 + 0.002 * k), AT, AN, q, q, 6, ph=0.3))
    arms_b.add(loft(rs), SKIN, wf, mirror=True, ao=0.6)


finger(V_A, 0.0275, 0.0082, KN_A, J_A, 0.192, w_finger('fingerA', KN_A, J_A))
finger(V_M, 0.0080, 0.0084, KN_M, J_M, 0.202, w_finger('fingerM', KN_M, J_M))
finger(-0.0104, -0.0115, 0.0080, KN_B, J_B, 0.189, w_finger('fingerB', KN_B, J_B))
finger(-0.0303, -0.0312, 0.0072, KN_B, J_B, 0.167, w_finger('fingerB', KN_B, J_B))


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
rune = Build('G_Rune')
RC = hand_pt(0.095, 0.0, 0.075)
rune.add((lambda VF: (VF[0] * (-1, 1, 1), VF[1]))(knot(RC, 0.036, AN, 0.12, 40, 4, AT)), C['TRIM'], 'hand_R')
rune.add((lambda VF: (VF[0] * (-1, 1, 1), VF[1]))(loft([sring(RC + AN * h, AT, AD, r, r, 4) for h, r in ((-0.016, 0.001), (0.0, 0.0105), (0.016, 0.001))])), C['DRESS'], 'hand_R', smooth=False)

# ============================================================ G_Head：銀白長捲髮、龍角、尖耳
head = Build('G_Head')
N_H, DZ = 22, 0.212
HEAD = [(1.316, 0.020, 0.070, -0.026, 2.0), (1.330, 0.046, 0.091, 0.006, 2.15), (1.354, 0.070, 0.099, 0.048, 2.25), (1.392, 0.087, 0.101, 0.086, 2.3), (1.432, 0.0915, 0.1005, 0.100, 2.3), (1.466, 0.090, 0.098, 0.102, 2.25),
        (1.494, 0.080, 0.086, 0.092, 2.2), (1.518, 0.056, 0.064, 0.068, 2.1), (1.530, 0.026, 0.032, 0.034, 2.0)]


def hring(z, hw, yf, yb, p, n=N_H):
    a = 2 * np.pi * np.arange(n) / n
    ca, sa = np.cos(a), np.sin(a)
    x = np.sign(ca) * np.abs(ca) ** (2 / p) * hw
    yc = max(0.0, -yb)
    f = np.abs(sa) ** (2 / p)
    return np.stack([x, np.where(sa >= 0, -yc - f * (yf - yc), -yc + f * (yb + yc)), np.full(n, z + DZ)], 1)


HV, HF = loft([hring(*r) for r in HEAD])


def face_tone(V):
    out = []
    for x, y, z in V:
        ch = 0.40 * math.exp(-(((abs(x) - 0.052) / 0.020) ** 2 + ((z - 1.583) / 0.016) ** 2)) * (y < 0)
        out.append(np.array(SKIN) * (1 - ch) + np.array((244, 176, 178)) * ch)
    return np.array(out)


head.add((HV, HF), None, 'head', vcol=face_tone(HV), ao=0.30)
FT = bvh_of((HV, HF))


def fdecal(pts, off, col, mirror=False):
    head.add(decal(FT, pts, [tuple(range(len(pts)))], FRONT, off, 0.018, 0.018), col, 'head', mirror=mirror, fix=False, ao=0.15)


def circ(cx, cz, rx, rz, n, top=9.0, bot=-9.0):
    return [(cx + rx * math.cos(a), cz + min(top, max(bot, rz * math.sin(a)))) for a in np.linspace(0, 2 * math.pi, n + 1)[:-1]]


LINE = (84, 68, 124)
EX, EZ = 0.0390, 1.610
fdecal(circ(EX, EZ, 0.0230, 0.0215, 16, 0.0150), 0.0012, (250, 248, 253), True)
fdecal([(EX - 0.0215, EZ + 0.0075), (EX + 0.0215, EZ + 0.0075), (EX + 0.0190, EZ + 0.0145), (EX - 0.0170, EZ + 0.0150)], 0.0016, (206, 198, 228), True)     # 眼白上緣陰影
fdecal(circ(EX, EZ - 0.001, 0.0155, 0.0200, 16, 0.0150), 0.0020, (96, 70, 160), True)
fdecal(circ(EX, EZ - 0.0020, 0.0136, 0.0178, 16, 0.0130), 0.0025, C['IRIS'], True)
fdecal(circ(EX, EZ - 0.0090, 0.0108, 0.0088, 12), 0.0029, (192, 166, 242), True)
fdecal(circ(EX, EZ - 0.0125, 0.0070, 0.0045, 8), 0.0033, (228, 214, 255), True)
fdecal(circ(EX, EZ + 0.0010, 0.0052, 0.0088, 10), 0.0036, (56, 36, 104), True)
for sx in (1, -1):
    fdecal(circ(sx * EX - 0.0055, EZ + 0.0070, 0.0046, 0.0052, 8), 0.0042, (255, 255, 255))
    fdecal(circ(sx * EX + 0.0060, EZ - 0.0085, 0.0022, 0.0024, 6), 0.0042, (255, 255, 255))
RBF = lambda pts, w, col, off=0.0030, m=True: head.add(ribbon(FT, pts, FRONT, w, off, 0.007, False), col, 'head', mirror=m, fix=False, ao=0.1)
RBF([(EX - 0.0245, 0, EZ + 0.0030), (EX - 0.0170, 0, EZ + 0.0125), (EX - 0.0040, 0, EZ + 0.0172), (EX + 0.0100, 0, EZ + 0.0165), (EX + 0.0200, 0, EZ + 0.0110), (EX + 0.0290, 0, EZ + 0.0060)], lambda t: 0.0022 + 0.0046 * math.sin(math.pi * min(1, 0.10 + t * 0.78)), LINE, 0.0040)
RBF([(EX + 0.0195, 0, EZ + 0.0085), (EX + 0.0265, 0, EZ + 0.0015)], lambda t: 0.0036 - 0.0028 * t, LINE, 0.0040)                             # 眼尾
RBF([(EX - 0.0160, 0, EZ + 0.0215), (EX + 0.0020, 0, EZ + 0.0245), (EX + 0.0190, 0, EZ + 0.0195)], lambda t: 0.0008 + 0.0011 * math.sin(math.pi * t), (206, 160, 166), 0.0022)     # 雙眼皮
RBF([(EX - 0.0100, 0, EZ - 0.0220), (EX + 0.0070, 0, EZ - 0.0215), (EX + 0.0190, 0, EZ - 0.0125)], lambda t: 0.0008 + 0.0014 * t, (176, 128, 158))
RBF([(EX - 0.0210, 0, EZ + 0.0325), (EX, 0, EZ + 0.0375), (EX + 0.0240, 0, EZ + 0.0310)], lambda t: 0.0040 - 0.0026 * t, (168, 158, 204))
RBF([(-0.0125, 0, 1.5625), (-0.0050, 0, 1.5602), (0.0, 0, 1.5610), (0.0050, 0, 1.5602), (0.0125, 0, 1.5632)], lambda t: 0.0010 + 0.0014 * math.sin(math.pi * t), (186, 96, 114), m=False)
RBF([(-0.0060, 0, 1.5545), (0.0060, 0, 1.5545)], lambda t: 0.0004 + 0.0014 * math.sin(math.pi * t), (240, 180, 178), 0.0016, m=False)
fdecal([(0.0, 1.5880), (0.0028, 1.5830), (-0.0028, 1.5830)], 0.0030, SKIN_D)

EB, ED = np.array([0.084, 0.012, 1.600]), np.array([0.90, 0.30, 0.30])     # 尖耳
ED = ED / np.linalg.norm(ED)
EU = np.array([-0.25, 0.10, 0.95])
ES = np.cross(ED, EU)
ES /= np.linalg.norm(ES)
head.add(loft([sring(EB + ED * l + (0, 0, up), ES, EU, rx, rz, 8) for l, rx, rz, up in ((-0.015, 0.010, 0.020, 0), (0.010, 0.0105, 0.026, 0), (0.035, 0.0095, 0.024, 0.001), (0.062, 0.0070, 0.016, 0.003), (0.090, 0.0040, 0.008, 0.006), (0.116, 0.0010, 0.002, 0.010))]),
         lambda i, c: (240, 196, 190) if i // 8 in (1, 2, 3) and c[1] < (EB + ED * 0.12 * ((c[0] - 0.084) / 0.108))[1] - 0.004 and abs((c - EB) @ np.array((0, 0, 1)) - (c[0] - 0.084) * 0.36) < 0.013 else SKIN, 'head', mirror=True, ao=0.35)
q = EB + ED * 0.035 + np.array([0, -0.012, -0.024])
head.add(gem(q - (0, 0, 0.010), 0.006, 0.011), C['TRIM'], 'head', mirror=True, smooth=False, ao=0.1)
head.add(tassel(q - (0, 0, 0.022), 0.050, 0.0065), tas_col, 'head', mirror=True, ao=0.2)

# 龍角：外彎再往內收，一節節的環紋，溝槽帶淡紫
HP = [(0.052, 0.008, 1.724), (0.090, 0.014, 1.764), (0.125, 0.012, 1.812), (0.138, 0.002, 1.864), (0.122, -0.008, 1.914), (0.090, -0.014, 1.950)]
hr, hc, hn = [], [], 31
for i in range(hn):
    u = i / (hn - 1)
    g = (i % 3 == 0) * (1 - u) * (u < 0.86)
    r = np.interp(u, (0, 0.25, 0.6, 0.88, 1), (0.033, 0.0305, 0.0215, 0.0110, 0.0012)) * (1 - 0.13 * g + 0.05 * (i % 3 == 1) * (u < 0.86))
    d = spline(HP, min(1, u + 0.03)) - spline(HP, max(0, u - 0.03))
    d /= np.linalg.norm(d)
    s_ = np.cross(d, (0, 1, 0))
    s_ /= np.linalg.norm(s_)
    hr.append(sring(spline(HP, u), s_, np.cross(s_, d), r, r * 1.06, 10))
    hc += [tone(C['HORN'], C['HORN_D'], max(0.75 * (i % 3 == 0) * (u < 0.86), smoothstep(0.74, 1.0, u)))] * 10
head.add(loft(hr), None, 'head', mirror=True, vcol=hc, ao=0.3)
for u, h in ((0.20, 0.026), (0.36, 0.024), (0.52, 0.019)):                   # 角外側的小棘
    p = spline(HP, u)
    head.add(spike(p + (0.018, 0.004, -0.004), (0.85, 0.15, 0.35), h, 0.0080, 0.0070, (0.0, 0, 0.012), 5), C['HORN_D'], 'head', mirror=True, ao=0.2)


# ---- 頭髮
def w_hair(V):
    z = V[:, 2]
    a = 1 - smoothstep(1.42, 1.60, z)
    b = 1 - smoothstep(1.14, 1.32, z)
    return {'head': 1 - a, 'hair1': a * (1 - b), 'hair2': a * b}


def w_side(V):
    a = 1 - smoothstep(1.40, 1.58, V[:, 2])
    return {'head': 1 - a, 'chest': a}


hcol = lambda k: tone(HAIR_L, HAIR_D, k)
HAIR_T = (168, 154, 214)                                                    # 髮尾淡紫
N_CP = 40                                                                   # 頭頂：從髮旋放射的髮絲溝
cap = [(1.600, 0.098, 0.030, 0.122), (1.650, 0.104, 0.092, 0.126), (1.690, 0.103, 0.104, 0.120), (1.714, 0.097, 0.100, 0.112), (1.735, 0.084, 0.088, 0.096), (1.752, 0.060, 0.063, 0.070), (1.763, 0.030, 0.032, 0.036), (1.766, 0.004, 0.004, 0.004)]
gv = 0.5 + 0.5 * np.cos(np.arange(N_CP) * np.pi) * (0.6 + 0.4 * np.sin(np.arange(N_CP) * 1.7))
cr, cc = [], []
for i, (z, hw, yf, yb) in enumerate(cap):
    q = sring((0, 0.008, z), (1, 0, 0), (0, -1, 0), hw, yf, N_CP, 2.2, 0, yb)
    c = np.array((0, 0.008, z))
    cr.append(c + (q - c) * (1 - 0.030 * gv * (i < 6))[:, None])
    cc.append(tones(HAIR_L, HAIR_D, 0.10 + 0.75 * gv * (0.3 + 0.7 * (i < 6)) + (0.25, 0.18, -0.12, -0.15, 0.05, 0.12, 0.15, 0.2)[i]))
head.add(loft(cr, False, True), None, 'head', vcol=np.concatenate(cc), ao=0.30)


def lock(pts, r, k, wf, flat=0.5, n=8, m=14, up=(0, 1, 0.05), prof=(0.55, 0.95, 1.10, 1.12, 1.06, 1.0, 0.9, 0.70, 0.42, 0.04), mirror=False, tip=0.75, b=None):
    """一束頭髮：截面帶髮絲溝，顏色沿長度由白漸到淡紫"""
    b = b or head
    us = np.linspace(0, 1, m)
    P = [spline(pts, u) for u in us]
    rr_ = [r * np.interp(u, np.linspace(0, 1, len(prof)), prof) for u in us]
    rings, col = [], []
    for i, q in enumerate(P):
        d = P[min(i + 1, m - 1)] - P[max(i - 1, 0)]
        d = d / np.linalg.norm(d)
        s = np.cross(d, up)
        s /= np.linalg.norm(s)
        u_ = np.cross(s, d)
        a = 2 * np.pi * np.arange(n) / n
        g = 1 - 0.20 * (np.arange(n) % 2)
        rings.append(q + (s * (np.cos(a) * g)[:, None] + u_ * (np.sin(a) * g * flat)[:, None]) * rr_[i])
        kk_ = k + 0.62 * (np.arange(n) % 2) - 0.10 * math.sin(us[i] * 9 + k * 7)
        c = tones(HAIR_L, HAIR_D, kk_)
        t = tip * smoothstep(0.55, 1.0, us[i])
        col.append(c * (1 - t) + np.array(HAIR_T) * t)
    b.add(loft(rings), None, wf, mirror=mirror, vcol=np.concatenate(col), ao=0.30)


BANG = (0.45, 0.85, 1.0, 1.0, 0.92, 0.78, 0.58, 0.34, 0.03)


def bang(x, z1, lean, r, k):
    """瀏海：從髮旋貼著額頭彎下來"""
    f = lambda x_, z, off: -off * math.sqrt(max(0.05, 1 - (x_ / 0.120) ** 2))
    pts = [(x * 0.42, -0.034, 1.756), (x * 0.74, f(x * 0.74, 0, 0.088) + 0.004, 1.738), (x * 0.96, f(x * 0.96, 0, 0.110), 1.700), (x + lean * 0.35, f(x, 0, 0.119), 1.660), (x + lean, f(x + lean, 0, 0.114), z1)]
    lock(pts, r, k, 'head', 0.42, 6, 9, (0, -1, 0.25), BANG, tip=0.30)


for a in ((-0.090, 1.572, -0.010, 0.0200, 0.25), (-0.068, 1.606, 0.012, 0.0215, 0.0), (-0.046, 1.618, 0.006, 0.0190, 0.22), (-0.022, 1.604, 0.012, 0.0190, 0.05), (0.004, 1.622, 0.010, 0.0170, 0.28), (0.024, 1.598, -0.008, 0.0185, 0.0), (0.046, 1.620, 0.004, 0.0195, 0.20), (0.068, 1.606, -0.010, 0.0215, 0.05), (0.090, 1.572, 0.010, 0.0200, 0.25)):
    bang(*a)
for sg in (1, -1):                                                          # 兩側垂到胸前的捲髮
    lock([(sg * 0.066, -0.040, 1.742), (sg * 0.107, -0.060, 1.610), (sg * 0.103, -0.074, 1.500), (sg * 0.124, -0.100, 1.400), (sg * 0.104, -0.130, 1.300), (sg * 0.130, -0.126, 1.215), (sg * 0.108, -0.122, 1.130)], 0.0200, 0.02, w_side, 0.55, 8, 17)
    lock([(sg * 0.076, -0.030, 1.742), (sg * 0.114, -0.040, 1.600), (sg * 0.120, -0.040, 1.480), (sg * 0.148, -0.070, 1.380), (sg * 0.138, -0.112, 1.285), (sg * 0.160, -0.112, 1.215)], 0.0130, 0.25, w_side, 0.55, 6, 12)
    lock([(sg * 0.070, 0.004, 1.742), (sg * 0.118, 0.010, 1.590), (sg * 0.128, 0.050, 1.480), (sg * 0.174, 0.105, 1.380), (sg * 0.152, 0.135, 1.270), (sg * 0.194, 0.140, 1.170), (sg * 0.160, 0.150, 1.070)], 0.0290, 0.15, w_hair, 0.5, 8, 17)
    lock([(sg * 0.074, 0.040, 1.730), (sg * 0.128, 0.050, 1.580), (sg * 0.150, 0.110, 1.460), (sg * 0.206, 0.130, 1.360), (sg * 0.184, 0.165, 1.250), (sg * 0.232, 0.160, 1.165)], 0.0180, 0.30, w_hair, 0.55, 6)
    for x, y, z, ex, r in ((0.150, 0.120, 1.400, 0.060, 0.0085), (0.150, 0.155, 1.230, 0.066, 0.0090)):         # 往外翹的細髮絲
        lock([(sg * x * 0.86, y, z + 0.080), (sg * (x + 0.012), y + 0.004, z), (sg * (x + ex * 0.7), y + 0.010, z - 0.050), (sg * (x + ex), y, z - 0.030), (sg * (x + ex * 0.92), y, z - 0.004)], r, 0.10, w_hair, 0.6, 5, 9, tip=0.5)
for x, y, r, k, z1, w in ((0.0, 0.004, 0.050, 0.0, 0.93, 0.020), (0.040, 0.000, 0.040, 0.18, 0.98, 0.017), (-0.042, 0.000, 0.040, 0.14, 0.95, 0.021), (0.078, -0.010, 0.040, 0.02, 1.02, 0.022), (-0.078, -0.010, 0.040, 0.05, 1.00, 0.018), (0.114, -0.032, 0.034, 0.20, 1.07, 0.016), (-0.114, -0.032, 0.034, 0.18, 1.05, 0.020)):
    lock([(x * 0.70, 0.062 + y, 1.742), (x * 1.0, 0.142 + y, 1.600), (x * 1.12 + w * 0.3, 0.152 + y, 1.480), (x * 1.25 - w, 0.170 + y * 0.6, 1.360), (x * 1.35 + w, 0.176 + y * 0.5, 1.230), (x * 1.40 - w, 0.182, lerp(1.230, z1, 0.5)), (x * 1.42 + w * 1.2, 0.170, z1)], r, k, w_hair, 0.58, 8, 20)
for x, w, z1, r in ((0.022, 0.022, 1.02, 0.019), (-0.020, 0.026, 0.98, 0.019), (0.064, 0.018, 1.08, 0.017), (-0.062, 0.024, 1.10, 0.017)):                  # 後面疊一層細捲
    lock([(x * 0.6, 0.050, 1.750), (x * 0.9, 0.126, 1.690), (x * 1.3, 0.172, 1.560), (x * 1.5 - w * 0.4, 0.184, 1.430), (x * 1.6 + w, 0.200, 1.310), (x * 1.6 - w, 0.206, 1.190), (x * 1.7 + w, 0.200, z1)], r, 0.0, w_hair, 0.55, 6, 17, tip=0.5)
lock([(0.004, -0.010, 1.758), (0.000, -0.034, 1.800), (0.022, -0.050, 1.824), (0.046, -0.042, 1.808), (0.042, -0.036, 1.786)], 0.0078, 0.05, 'head', 0.7, 5, 10, (0, 1, 0.05), (0.8, 1, 1, 0.9, 0.7, 0.2), tip=0.2)      # 呆毛
knots.add(knot((0.114, -0.024, 1.690), 0.038, (0.90, -0.42, 0.12)), C['TRIM'], 'head')

# ------------------------------------------------------------ 建立物件、AO
mat = rk.material('DragonMat', rough=0.62, vcol=True)
mat_glow = rk.material('DragonGlow', rough=0.35, vcol=True, emission=GLOW)
OBS = {}
for b, ang, m_ in ((body, 40, mat), (head, 44, mat), (arms_b, 48, mat), (knots, 50, mat_glow), (rune, 50, mat_glow)):
    OBS[b.name] = b.finish(m_, ang)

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


bake_ao([body, head, arms_b], 0.12, 0.30)
for b in (knots, rune):
    b.paint(OBS[b.name], np.ones(len(OBS[b.name].data.vertices)))
MESH = [OBS[n] for n in ('G_Body', 'G_Head', 'G_Arms', 'G_Knot', 'G_Rune')]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, sum(TRIS.values()))

# ============================================================ 骨架
PALM_P = (0.095, 0.0, 0.075)                                         # 特效起點：掌心法陣
bones = [
    ('root', (0, 0, 0), (0, 0, 0.2), None),
    ('hips', (0, 0.008, 0.945), (0, 0.008, 1.06), 'root'),
    ('spine', (0, 0.008, 1.06), (0, 0.006, 1.20), 'hips'),
    ('chest', (0, 0.006, 1.20), (0, 0.012, 1.45), 'spine'),
    ('neck', (0, 0.012, 1.455), (0, 0.004, 1.545), 'chest'),
    ('head', (0, 0.004, 1.545), (0, 0, 1.79), 'neck'),
    ('eye', EYE, EYE + Vector((0, -0.08, 0)), 'head'),
    ('hair1', (0, 0.110, 1.560), (0, 0.150, 1.260), 'head'),
    ('hair2', (0, 0.150, 1.260), (0, 0.170, 0.960), 'hair1'),
]
for i in range(5):
    bones.append(('tail%d' % (i + 1), tuple(TP[i]), tuple(TP[i + 1] if i < 4 else TP[6]), 'tail%d' % i if i else 'hips'))
for side, sg in (('_L', 1), ('_R', -1)):
    f = lambda p: (float(p[0]) * sg, float(p[1]), float(p[2]))
    bones += [
        ('clavicle' + side, f((0.026, 0.004, 1.430)), f(S), 'chest'),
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
        ('wingA' + side, f(W0), f(W1), 'chest'),
        ('wingB' + side, f(W1), f(WT1), 'wingA' + side),
        ('skF' + side, f(PIV_F), f(PIV_F + (0, 0, -0.5)), 'hips'),
        ('skB' + side, f(PIV_B), f(PIV_B + (0, 0, -0.5)), 'hips'),
    ]
bones += [('palm', f(hand_pt(*PALM_P)), f(hand_pt(PALM_P[0], 0.10, PALM_P[2])), 'hand_R')]
rig = Rig('DragonRig', bones)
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


# 手指
FG_RELAX = (18, 26, 28, 34, 12, 8, 14, 23, 30, 0, 0)

# 手臂目標：(手腕, 手指方向, 掌心方向, 手肘方向, 手指)；以胸口 rest 為基準
SIDE_L = (V3(0.262, -0.050, 0.905), V3(0.02, -0.28, -0.95), V3(-1, 0.10, 0), V3(0.5, 1, 0), FG_RELAX)
def mir(t):
    m = lambda v: V3(-v.x, v.y, v.z)
    return tuple(m(v) if isinstance(v, Vector) else v for v in t)


SIDE_R = mir(SIDE_L)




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




# ---- 尾巴、翅膀、裙片、頭髮
def tail(p, yaw=(0, 0, 0, 0, 0), pitch=(0, 0, 0, 0, 0)):
    """yaw 正＝往角色左側彎；pitch 正＝往上翹（度，逐節相對）"""
    acc = 0
    for i in range(5):
        a = -yaw[i]
        # 先繞垂直軸彎，再依目前的彎曲方向上下翹
        p.rot('tail%d' % (i + 1), m=(R(z=a) @ R(x=pitch[i])).to_3x3())


def wings(p, up=0.0, back=0.0, spread=0.0, flap=0.0):
    """up 抬高、back 往後收、spread 展開外側翼指（度）"""
    for sd, sg in (('_L', 1), ('_R', -1)):
        p.rot('wingA' + sd, m=(R(z=sg * back) @ R(y=-sg * (up + flap))).to_3x3())
        p.rot('wingB' + sd, m=R(y=-sg * (spread + flap * 0.8)).to_3x3())


def hair(p, x1=0.0, x2=0.0, z=0.0):
    p.rot('hair1', x1, z, 0)
    p.rot('hair2', x2, z, 0)


def skirt(p, front=0.0, back=0.0, sway_=0.0, margin=0.055):
    """裙片讓開腿：取膝、踝、腳尖需要的最大角度"""
    Hi = p.D('hips').inverted()
    for sd, sg in (('_L', 1), ('_R', -1)):
        pts = [Hi @ p.pos('thigh' + sd, side_vec(HIP * 0.45 + KNEE * 0.55, sd)) + V3(0, 0, 0), Hi @ p.pos('shin' + sd), Hi @ p.pos('foot' + sd), Hi @ p.pos('foot' + sd, side_vec(foot([(0, -0.17, 0.02)])[0], sd)), Hi @ p.pos('foot' + sd, side_vec(foot([(0, 0.05, 0.08)])[0], sd))]
        for nm, piv, dr, base, col in (('skF', PIV_F, -1, front, 2), ('skB', PIV_B, 1, back, 3)):
            need = base
            for i, q in enumerate(pts):
                dy, dz = (q.y - piv[1]) * dr + margin + (0.030 if i < 2 else 0), max(0.05, piv[2] - q.z)
                z_ = float(np.clip(q.z, 0.09, 0.93))
                rest = math.degrees(math.atan2(skirt_r(z_, col) * math.sqrt(1 - min(0.92, (abs(q.x) + 0.045) / skirt_r(z_, 1)) ** 2) - abs(piv[1]), max(0.05, piv[2] - z_)))
                need = max(need, math.degrees(math.atan2(dy, dz)) - rest)
            p.rot(nm + sd, dr * min(need, 96), sway_, 0)


# ============================================================ 手勢
FG_CAST = (6, 14, 16, 22, 4, -4, 10, 4, 14, 6, 0)
FG_FLAT = (4, 8, 6, 10, -8, -14, 6, 2, 8, 9, 0)
REST_R = (V3(-0.200, -0.290, 1.150), V3(0.18, -0.72, 0.62), V3(0.30, -0.42, -0.60), V3(-0.6, 0.7, -0.7), FG_CAST)       # 右手施法手勢
REST_L = (V3(0.250, -0.110, 0.985), V3(0.18, -0.42, -0.88), V3(-0.90, -0.05, -0.20), V3(0.5, 1, 0), FG_RELAX)
CHEST_R = (V3(-0.105, -0.235, 1.225), V3(0.42, -0.30, 0.84), V3(0.62, 0.62, 0.10), V3(-0.9, 0.2, -0.9), (14, 20, 24, 30, 10, 4, 14, 18, 24, 0, 0))      # 招牌：單手微舉胸前
SOFT_L = (V3(0.285, -0.130, 1.010), V3(0.55, -0.45, -0.70), V3(-0.55, -0.20, -0.45), V3(0.5, 1, 0), FG_FLAT)
CAST_R = (V3(-0.090, -0.460, 1.360), V3(0.10, -0.52, 0.85), V3(0.05, -0.90, -0.50), V3(-0.8, 0.2, -0.8), FG_FLAT)
PUSH_L = (V3(0.115, -0.440, 1.330), V3(-0.12, -0.28, 0.95), V3(-0.05, -0.96, -0.28), V3(0.9, 0.2, -0.7), FG_FLAT)
PUSH_R = (V3(-0.135, -0.440, 1.300), V3(0.12, -0.28, 0.95), V3(0.05, -0.96, -0.28), V3(-0.9, 0.2, -0.7), FG_FLAT)
OPEN_L = (V3(0.430, -0.170, 1.370), V3(0.82, -0.36, 0.44), V3(-0.25, -0.40, 0.88), V3(0.4, 0.8, -0.8), FG_FLAT)
OPEN_R = mir(OPEN_L)
HIGH_L = (V3(0.330, -0.180, 1.690), V3(0.42, -0.25, 0.87), V3(0.10, -0.95, -0.25), V3(0.9, 0.5, -0.3), FG_FLAT)
HIGH_R = mir(HIGH_L)
PRAY_L = (V3(0.050, -0.300, 1.260), V3(-0.25, -0.40, 0.88), V3(-0.95, 0.0, -0.28), V3(0.9, 0.2, -0.8), FG_FLAT)
PRAY_R = mir(PRAY_L)


# ============================================================ 第三人稱動畫
def stance(p, t, chin=0.0, hip=0.0):
    b, b2 = sway(t), sway(t, 1, 0.9)
    p.rot('root')
    torso(p, (0, 3.0 * hip, 5 * hip), (-0.020 * hip + 0.002 * b, 0, -0.006), (-1.0 + 0.3 * b2, -2.5 * hip, 0), (-2.0 - 0.9 * b2, -2 * hip, 2 * hip), (1.0, 0, 0), (1 - chin + 0.6 * b2, 3 * hip, 1.4 * sway(t, 1, 2.0) - 3 * hip), (0, 0, 0.0025 * b2), (0, 0, 0.0025 * b2))
    legs(p, (0.004 + 0.030 * hip, 0.020 * hip, 0), (-0.004 + 0.025 * hip, -0.055 * hip, 0), yaw=(4 + 6 * hip, 4))


def idle(t):
    p = rig.pose()
    stance(p, t)
    b = sway(t, 1, 0.6)
    legs(p, (0.004, 0.035, 0), (-0.004, -0.045, 0), yaw=(8, 3))
    put(p, '_L', shift(REST_L, 0, 0, 0.004 * b))
    put(p, '_R', shift(REST_R, 0, 0, 0.006 * b))
    w = sway(t, 1, 1.2)
    tail(p, (6 + 5 * b, 10 + 5 * w, 14 + 6 * w, 16 + 7 * b, 16 + 8 * b), (0, 0, 0, 2 + 2 * w, 6 + 4 * w))
    wings(p, 2 + 2 * b, 8, 4 + 3 * w)
    hair(p, 1 + b, 1.5 * w)
    skirt(p, sway_=0.8 * b)
    return p


def pose_show(t, chin, tl):
    p = rig.pose()
    stance(p, t, chin, 1.0)
    b, w = sway(t, 1, 0.4), sway(t, 1, 1.4)
    put(p, '_R', shift(CHEST_R, 0, 0, 0.004 * b))
    put(p, '_L', shift(SOFT_L, 0.004 * w, 0, 0.006 * b))
    tail(p, tuple(a + 2.5 * w for a in tl), (2, 4, 6, 4, 6 + 5 * b))                # 龍尾繞到左前方
    wings(p, 14 + 3 * b, -6, 16 + 4 * w)
    hair(p, 1 + b, 2 * w, 1.0 * w)
    skirt(p, sway_=1.0 * b)
    return p


def select(t):
    return pose_show(t, 1, (26, 40, 44, 40, 30))


def win(t):
    p = pose_show(t, 4, (26, 40, 44, 40, 30))
    b, w = sway(t, 1, 0.4), sway(t)
    wings(p, 32 + 5 * b, -10, 34 + 6 * w)
    put(p, '_L', shift(blend(SOFT_L, OPEN_L, 0.6 + 0.08 * w), 0, 0, 0.010 * b))
    return p


def run(t):
    """微飄逸的快步：重心平穩、裙襬與尾巴拖在後面"""
    p = rig.pose()
    a = 2 * math.pi * t
    s, c = math.sin(a), math.cos(a)
    c2 = math.cos(2 * a - 0.35)
    p.rot('root', move=(0, 0, 0.012 + 0.014 * max(0, math.cos(2 * a))))
    torso(p, (6, -2 * s, -6 * c), (0.010 * s, -0.012, -0.040 + 0.012 * c2), (2, 1.5 * s, 5 * c), (0 + 1.0 * c2, 1.5 * s, 6 * c), (-3, 0, -2 * c), (-4 - 1.0 * c2, 0, -3 * c))

    def leg(ph):
        return (keys(ph, (0, -0.215), (0.21, 0.02), (0.42, 0.255), (0.62, 0.235), (0.84, -0.19), (0.94, -0.245), (1, -0.215)),
                keys(ph, (0, 0.0), (0.30, 0.0), (0.42, 0.040), (0.60, 0.200), (0.80, 0.125), (0.93, 0.035), (1, 0.0)),
                keys(ph, (0, -6), (0.10, 0), (0.28, 6), (0.42, 40), (0.62, 48), (0.82, 6), (1, -6)))
    l, r = leg(t % 1.0), leg((t + 0.5) % 1.0)
    legs(p, (-0.040, l[0], l[1]), (0.040, r[0], r[1]), (l[2], r[2]), (-3, -3), 0.08)
    put(p, '_R', shift(REST_R, 0.010 * c, 0.020 - 0.030 * c, 0.010 * c2))
    put(p, '_L', shift(SOFT_L, 0.030, 0.100 + 0.055 * c, 0.045 + 0.014 * c2))
    d = lambda k: math.sin(a - k)
    tail(p, tuple(v * d(0.5 + 0.7 * i) for i, v in enumerate((5, 8, 11, 13, 15))), (4, 7, 5, 4 + 3 * c2, 4 + 5 * c2))
    wings(p, 6 + 4 * c2, 22, -4 + 4 * c2)
    hair(p, 12 + 3 * c2, 10 + 5 * c2, 2 * s)
    skirt(p, 0, 9 + 2 * c2, 1.5 * s)
    return p


def air(t, gl):
    p = rig.pose()
    b, b2 = sway(t), sway(t, 1, 1.1)
    p.rot('root')
    torso(p, (3 + 7 * gl, 0, -4), (0, 0, 0.004 * b), (0, 0, 2), (-3 - 3 * gl, 0, 2), (0, 0, 1), (1 - 6 * gl + b2, 0, 1), (0, 0, 0.012), (0, 0, 0.012))
    legs(p, (-0.010, lerp(0.090, 0.120, gl), 0.090 + 0.010 * b), (0.010, lerp(-0.060, 0.030, gl), lerp(0.160, 0.060, gl) - 0.010 * b), (34 + 3 * b, 34 - 3 * b), (0, 0), 0.10)
    put(p, '_R', shift(blend(REST_R, OPEN_R, 0.55 * gl), -0.02, -0.02, 0.055 + 0.010 * b))
    put(p, '_L', shift(blend(SOFT_L, OPEN_L, 0.45 + 0.35 * gl), 0, 0, 0.012 * b))
    tail(p, (4 * b, 6 * b2, 8 * b2, 8 * b, 10 * b), (4 + 8 * gl, 6 + 6 * gl, 6, 6 + 3 * b, 8 + 4 * b))
    wings(p, lerp(22, 30, gl), lerp(6, -8, gl), lerp(24, 50, gl), 7 * b * gl)
    hair(p, 8 + 8 * gl + 2 * b, 8 + 8 * gl + 3 * b2)
    skirt(p, 4 + 4 * gl, 12 + 6 * gl + 2 * b)
    return p


def jump(t):
    return air(t, 0.0)


def glide(t):
    return air(t, 1.0)


def cast_(t):
    """右手平推，三針連發各一次小後座"""
    s = t * 0.36
    p = rig.pose()
    k = keys(s, (0, 0.5), (0.05, 1), (0.24, 1), (0.36, 0))
    kick = sum(math.exp(-((s - q) / 0.018) ** 2) for q in (0.075, 0.145, 0.215))
    p.rot('root')
    torso(p, (2 * k, 0, 5 * k), (0, -0.018 * k, -0.006 - 0.010 * k), (1 * k, 0, 6 * k), (1 * k - 1 - 1.5 * kick, 0, 9 * k), (0, 0, -6 * k), (0, 0, -13 * k), None, (0, -0.020 * k + 0.012 * kick, 0.004))
    legs(p, (0.004, 0.035 + 0.03 * k, 0), (-0.004, -0.045 - 0.05 * k, 0), yaw=(8, 3))
    a = glob(p, REST_R)
    put(p, '_R', shift(blend(a, CAST_R, k), 0, 0.028 * kick, 0.010 * kick), bone=None)
    put(p, '_L', shift(REST_L, 0.02 * k, 0.04 * k, 0.02 * k))
    tail(p, (6, 10, 14, 16, 16), (0, 0, 0, 2, 6))
    wings(p, 4 + 3 * kick, 8, 6)
    hair(p, 1 + 3 * kick, 2 * kick)
    skirt(p)
    return p


def refuse(t):
    """0-0.12 蓄尾並推出護盾；0.12-0.40 龍尾由右後橫掃到左前；之後維持舉盾、尾巴甩回"""
    s = t * 1.3
    p = rig.pose()
    k = keys(s, (0, 0.4), (0.09, 1), (1.10, 1), (1.3, 0))
    q = keys(s, (0, 0.25), (0.10, 1), (0.36, -1), (0.52, -0.92), (0.95, 0.15), (1.3, 0))      # 尾巴：+1 右後蓄力、-1 掃到左前
    v = keys(s, (0.10, 0), (0.20, 1), (0.36, 0.55), (0.60, 0))                                # 掃動時抬平
    b = math.sin(s * 9) * 0.6 * k
    p.rot('root')
    torso(p, (4 * k, 0, 16 * q * k), (0, -0.030 * k, -0.006 - 0.055 * k), (3 * k, 0, -8 * q * k), (-3 * k + b, 0, -8 * q * k), (1, 0, 0), (-2 * k, 0, 0), (0, -0.02 * k, 0), (0, -0.02 * k, 0))
    legs(p, (0.050 * k, -0.110 * k + 0.035 * (1 - k), 0), (-0.055 * k, 0.130 * k - 0.045 * (1 - k), 0), (0, 14 * k), (8, 14), 0.22)
    put(p, '_L', shift(blend(REST_L, PUSH_L, k), 0, 0, 0.004 * b))
    put(p, '_R', shift(blend(REST_R, PUSH_R, k), 0, 0, 0.004 * b))
    lag = keys(s, (0, 0.25), (0.14, 1), (0.40, -1), (0.58, -0.9), (1.0, 0.15), (1.3, 0))
    tail(p, tuple(-(q if i < 2 else lag) * a + (1 - k) * r for i, (a, r) in enumerate(zip((40, 40, 38, 34, 30), (6, 10, 14, 16, 16)))), (20 * v, 16 * v, 10 * v, 6 * v, 4 + 4 * v))
    wings(p, 20 * k + 4 * b, 10 - 8 * k, 22 * k + 4 * b)
    hair(p, 3 * k, 3 * k + 2 * b, 6 * q * k)
    skirt(p, 4 * k, 8 * k, -5 * q * k)
    return p


def think(t):
    """0-0.9 雙手張開懸浮讀條；0.9 往下一壓釋放脈衝；之後收勢"""
    s = t * 1.3
    p = rig.pose()
    k = keys(s, (0, 0.2), (0.25, 1), (0.84, 1), (0.92, 0))
    g = keys(s, (0.82, 0), (0.92, 1), (1.05, 0.9), (1.3, 0))
    w = math.sin(s * 7)
    p.rot('root', move=(0, 0, 0.085 * k + 0.008 * w * k))
    torso(p, (-2 * k + 5 * g, 0, 0), (0, 0.01 * k - 0.02 * g, -0.006 - 0.075 * g), (-3 * k + 5 * g, 0, 0), (-6 * k + 6 * g, 0, 0), (-2 * k + 2 * g, 0, 0), (-7 * k + 6 * g, 0, 2 * w * k), (0, 0, 0.012 * k), (0, 0, 0.012 * k))
    legs(p, (0.004 + 0.04 * g, 0.035 + 0.02 * k, 0.012 * k), (-0.004 - 0.04 * g, -0.045 + 0.02 * k, 0.050 * k), (26 * k, 34 * k), (8, 6), 0.16 + 0.1 * g)
    for sd, rs, op, hi in (('_L', REST_L, OPEN_L, HIGH_L), ('_R', REST_R, OPEN_R, HIGH_R)):
        low = shift(op, 0, -0.02, -0.230)
        put(p, sd, seq(s, (0, blend(rs, op, 0.25)), (0.25, shift(op, 0, 0, 0.012 * w)), (0.62, shift(op, 0, 0, 0.03 + 0.012 * w)), (0.84, hi), (0.92, low), (1.05, low), (1.3, rs)))
    tail(p, tuple((6, 10, 14, 16, 16)[i] * (1 - k) + 9 * k * math.sin(s * 5 - 0.6 * i) for i in range(5)), (10 * k, 12 * k, 10 * k, 8 * k, 8 * k + 6))
    wings(p, 34 * k + 6 * g, -8 * k, 48 * k + 16 * g, 5 * w * k)
    hair(p, 6 * k + 8 * g, 9 * k + 3 * w * k)
    skirt(p, 7 * k + 16 * g, 9 * k + 18 * g)
    return p


def hit(t):
    p = rig.pose()
    k = keys(t, (0, 0.35), (0.16, 1), (0.45, 0.55), (1, 0))
    w = math.exp(-t * 4) * math.sin(t * 20)
    p.rot('root')
    torso(p, (-9 * k, 3 * w, -7 * k), (0, 0.065 * k, -0.004 - 0.045 * k), (-8 * k, 0, 0), (-7 * k, 4 * w, -7 * k), (8 * k, 0, 0), (1 + 14 * k, 6 * w, 8 * w), (0, 0, 0.02 * k), (0, 0.01 * k, 0.02 * k))
    legs(p, (0.004, 0.035 + 0.07 * k, 0), (-0.004, -0.045 - 0.02 * k, 0.04 * k), (8 * k, -8 * k), (8, 3))
    put(p, '_L', blend(REST_L, shift(OPEN_L, -0.06, -0.06, -0.10), 0.8 * k))
    put(p, '_R', shift(REST_R, -0.05 * k, 0.02 * k, 0.09 * k))
    tail(p, (6 - 14 * k, 10 - 16 * k, 14 - 12 * k, 16, 16 + 12 * w), (6 * k, 6 * k, 6 * k, 4, 6))
    wings(p, 18 * k, 8, 18 * k + 10 * w)
    hair(p, -4 * k + 6 * w, -5 * k + 8 * w)
    skirt(p, 8 * k)
    return p


def lose(t):
    """跪坐下來、垂首，龍尾與裙襬攤在地上"""
    p = rig.pose()
    k = keys(t, (0, 0), (0.22, 0.25), (0.58, 1), (1, 1))
    j = keys(t, (0.35, 0), (0.75, 1), (1, 1))
    b = keys(t, (0.55, 0), (0.64, 1), (0.80, 0), (1, 0))
    p.rot('root')
    torso(p, (10 * k, 0, 4 * k), (0, 0.03 * k, -0.006 - 0.545 * k + 0.012 * b), (10 * k + 3 * b, 0, 2 * j), (12 * j, 0, 3 * j), (10 * j, 0, 0), (1 + 20 * j, 4 * j, -4 * j), (0, 0, -0.015 * k), (0, 0, -0.015 * k))
    legs(p, (0.030 * k, 0.035 + 0.215 * k, -0.030 * k), (-0.030 * k, -0.045 + 0.295 * k, -0.030 * k), (66 * k, 66 * k), (4, 4), 0.34)
    put(p, '_L', blend(REST_L, (V3(0.200, -0.215, 0.955), V3(-0.10, -0.75, -0.62), V3(-0.30, 0.45, -0.80), V3(0.9, 0.5, -0.2), FG_RELAX), k))
    put(p, '_R', blend(REST_R, (V3(-0.200, -0.225, 0.960), V3(0.10, -0.75, -0.62), V3(0.30, 0.45, -0.80), V3(-0.9, 0.5, -0.2), FG_RELAX), k))
    tail(p, (6 + 16 * k, 10 + 14 * k, 14 + 14 * k, 16 + 10 * k, 16 + 8 * k), (22 * k, 17 * k, 11 * k, 8 * k, 6 - 2 * k))
    wings(p, -10 * k, 14 + 4 * k, -14 * k)
    hair(p, 4 * k, 8 * k)
    skirt(p, 66 * k, 66 * k)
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


FP_R = fpt(1, (0.205, -0.225, 0.400), (-0.30, 0.55, 0.78), (-0.55, 0.45, -0.25), (0.8, -0.8, -0.1), FG_CAST)
FP_CAST = fpt(1, (0.150, -0.185, 0.445), (-0.18, 0.72, 0.66), (-0.12, -0.45, 0.88), (0.8, -0.8, 0), FG_FLAT)
FP_PUSH = lambda sg: fpt(sg, (0.225, -0.200, 0.430), (-0.12, 0.88, 0.42), (-0.10, -0.35, 0.92), (0.8, -0.8, 0), FG_FLAT)
FP_OPEN = lambda sg: fpt(sg, (0.310, -0.165, 0.400), (0.35, 0.62, 0.68), (-0.20, 0.60, -0.60), (0.8, -0.8, 0), FG_FLAT)
FP_DOWN = lambda sg: fpt(sg, (0.250, -0.270, 0.430), (0.10, 0.20, 0.97), (0.0, -0.95, 0.20), (0.8, -0.6, 0), FG_FLAT)


def fp_low(sg=-1):
    return fpt(sg, (0.245, -0.360, 0.270), (-0.2, 0.10, 1), (-0.7, -0.7, 0), (0.8, -0.7, 0), FG_RELAX)


def fput(p, sd, tg):
    put(p, sd, tg, bone=None)


def fp_idle(t):
    p = rig.pose()
    fp_base(p)
    fput(p, '_R', shift(FP_R, -0.002 * sway(t), 0, 0.0045 * sway(t, 1, 0.8)))
    fput(p, '_L', fp_low())
    return p


def fp_run(t):
    p = rig.pose()
    fp_base(p)
    c = math.cos(2 * math.pi * t)
    c2 = math.cos(4 * math.pi * t)
    fput(p, '_R', shift(FP_R, 0.010 * c, -0.010 * c, 0.008 * c2 - 0.006))
    fput(p, '_L', shift(fp_low(), 0.010 * c, 0.024 * c, 0))
    return p


def fp_cast(t):
    s = t * 0.36
    p = rig.pose()
    fp_base(p)
    k = keys(s, (0, 0.5), (0.05, 1), (0.24, 1), (0.36, 0))
    kick = sum(math.exp(-((s - q) / 0.018) ** 2) for q in (0.075, 0.145, 0.215))
    fput(p, '_R', shift(blend(FP_R, FP_CAST, k), 0, 0.022 * kick, 0.010 * kick))
    fput(p, '_L', fp_low())
    return p


def fp_refuse(t):
    s = t * 1.3
    p = rig.pose()
    fp_base(p)
    k = keys(s, (0, 0.4), (0.09, 1), (1.10, 1), (1.3, 0))
    v = 0.003 * math.sin(s * 14)
    fput(p, '_R', shift(blend(FP_R, FP_PUSH(1), k), 0, 0, v))
    fput(p, '_L', shift(blend(fp_low(), FP_PUSH(-1), k), 0, 0, -v))
    return p


def fp_think(t):
    s = t * 1.3
    p = rig.pose()
    fp_base(p)
    v = 0.004 * math.sin(s * 9)
    for sd, sg, rs in (('_R', 1, FP_R), ('_L', -1, fp_low())):
        fput(p, sd, seq(s, (0, blend(rs, FP_OPEN(sg), 0.25)), (0.25, shift(FP_OPEN(sg), 0, 0, v)), (0.84, shift(FP_OPEN(sg), 0, 0, 0.030 + v)), (0.92, FP_DOWN(sg)), (1.05, FP_DOWN(sg)), (1.3, rs)))
    return p


#        名稱       秒    函式    取樣 循環
CLIPS = [('idle', 2.4, idle, 4, True), ('select', 2.4, select, 4, True), ('win', 2.4, win, 4, True), ('run', 0.8, run, 1, True), ('jump', 1.2, jump, 3, True), ('glide', 1.2, glide, 3, True),
         ('cast', 0.36, cast_, 1, False), ('refuse', 1.3, refuse, 1, False), ('think', 1.3, think, 1, False), ('hit', 0.4, hit, 1, False), ('lose', 1.3, lose, 1, False),
         ('fp_idle', 2.4, fp_idle, 4, True), ('fp_run', 0.8, fp_run, 2, True), ('fp_cast', 0.36, fp_cast, 1, False), ('fp_refuse', 1.3, fp_refuse, 1, False), ('fp_think', 1.3, fp_think, 1, False)]


def world_verts(obs):
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in obs:
        ev = o.evaluated_get(dg)
        out.append(rk.co_array(ev))
    return np.concatenate(out)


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
    exact_time(OUT, {'cast': 0.36, 'fp_cast': 0.36})
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)


# ============================================================ 預覽
ALL = [o.name for o in MESH]
FPV = ['G_Arms', 'G_Rune']


def previews(out, sets):
    os.makedirs(out, exist_ok=True)
    cam_o, extra = rk.studio(bg=(0.55, 0.60, 0.66), res=(420, 560))
    floor = next(o for o in extra if o.name.startswith('_Floor'))
    floor.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.55, 0.47, 0.34, 1)
    sc = bpy.context.scene

    def sheet(shots, name, cols, size):
        sc.render.resolution_x, sc.render.resolution_y = size
        ps = []
        for clip, fr, kw in shots:
            for o in MESH:
                o.hide_render = kw is None and o.name not in FPV
            rig.ob.data.pose_position = 'POSE' if clip else 'REST'
            if clip:
                rig.show(clip, fr)
            f, c = os.path.join(out, f'_{name}_{len(ps)}.png'), cam_o.data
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
        v = lambda y: dict(yaw=y, pitch=3, dist=9, target=(0, 0.2, 0.96), ortho=2.15)
        sheet([(None, 0, v(0))] + [('select', 0, v(y)) for y in (-25, 90, 155, 215)], 'views', 5, (400, 420))
    if 'face' in sets:
        c = lambda y, pt, z, o: dict(yaw=y, pitch=pt, dist=3, target=(0, 0, z), ortho=o)
        sheet([(None, 0, c(0, 0, 1.68, 0.56)), (None, 0, c(35, 5, 1.68, 0.56)), (None, 0, c(180, 5, 1.45, 1.0)), ('select', 0, c(-20, 3, 1.45, 0.9))], 'face', 4, (440, 440))
    q = dict(yaw=35, pitch=8, dist=7.4, target=(0, 0.1, 0.93), lens=100)
    qs = dict(yaw=90, pitch=4, dist=7.4, target=(0, 0.2, 0.93), lens=100)
    qf = dict(yaw=-25, pitch=6, dist=7.4, target=(0, 0.1, 0.93), lens=100)
    qb = dict(yaw=160, pitch=22, dist=8.4, target=(0, 0.1, 0.85), lens=100)
    if 'anims' in sets:
        sheet([('run', f, qs) for f in (0, 6, 12, 18)] + [('idle', 0, qf), ('idle', 0, qb), ('jump', 0, q), ('glide', 0, qf), ('glide', 9, qb), ('win', 0, qf), ('hit', 3, q), ('cast', 4, qf)] + [('refuse', f, qb) for f in (3, 6, 8, 11, 20)] + [('refuse', 14, qf)]
              + [('think', f, qf) for f in (12, 25, 28)] + [('lose', 12, q), ('lose', 39, q), ('lose', 39, qb)], 'anims', 8, (270, 290))
    if 'fp' in sets:
        floor.hide_render = True
        sheet([(c, f, None) for c, f in [('fp_idle', 0), ('fp_run', 0), ('fp_cast', 4), ('fp_cast', 6), ('fp_refuse', 1), ('fp_refuse', 15), ('fp_think', 15), ('fp_think', 28)]], 'fp', 4, (400, 225))
        floor.hide_render = False
    if 'check' in sets:
        check()


def check():
    """數值檢查：貼地、第一人稱近裁切、IK 誤差"""
    for n, s_, fn, st, lp in CLIPS:
        N = round(s_ * rk.FPS)
        lo, near = 9, 9
        MISS.clear()
        for fr in range(N + 1):
            fn(fr / N)
            rig.show(n, fr)
            if n.startswith('fp_'):
                o = world_verts([OBS['G_Arms']]) - np.array(EYE)
                d = -o[:, 1]
                see = (d > 0.005) & (np.abs(o[:, 0]) < d * 1.0264) & (np.abs(o[:, 2]) < d * 0.5774)
                near = min(near, d[see].min() if see.any() else 9)
            else:
                lo = min(lo, world_verts(MESH[:4])[:, 2].min())
        print('CHECK', n, f'near={near:.3f}' if n.startswith('fp_') else f'minz={lo:.3f}', f'手腕誤差 {max(MISS) * 1000:.1f} mm')


if MODE == 'preview':
    previews(ARGS[1], (ARGS[2] if len(ARGS) > 2 else 'views,face,anims,fp,check').split(','))
