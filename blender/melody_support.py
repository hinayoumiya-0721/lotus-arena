"""旋律歌者（中性名，識別字 melody_support）：修身舞台西裝＋手持無線麥克風。工具與骨架沿用 faker.py
用法:
  blender -b -P blender/melody_support.py -- export                   建模、烘動畫、輸出 GLB 與 .blend
  blender -b -P blender/melody_support.py -- preview <目錄> [集合]     只算預覽圖（views face anims fp check）
外觀 Mod 可先定義 LOOK（out、blend、hair、colors、glow、dress）再 exec 本檔：骨架、權重、動畫因此完全相同。
"""
import json
import math
import os
import struct
import sys

LOOK = globals().get('LOOK', {})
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
OUT = LOOK.get('out') or os.path.join(ROOT, 'assets', 'melody_support.glb')
BLEND = LOOK.get('blend') or os.path.join(ROOT, 'assets', 'melody_support.blend')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()

# ------------------------------------------------------------ 配色（sRGB 0-255；中性＝夜藍與銀）
C = dict(SKIN=(240, 202, 176), SKIN_D=(206, 156, 130), HAIR_D=(38, 32, 40), HAIR_L=(96, 84, 98), FADE=(54, 46, 54), BROW=(44, 36, 40), IRIS=(58, 44, 40),
         COAT=(44, 58, 104), COAT_D=(32, 42, 78), LAPEL=(28, 34, 62), TRIM=(190, 200, 216), VEST=(74, 96, 128), SHIRT=(238, 240, 244), TIE=(86, 170, 186), BUTTON=(206, 214, 226),
         PANTS=(36, 44, 74), STRIPE=(120, 134, 164), SHOE=(30, 30, 38), SHOE_L=(66, 68, 82), SOLE=(18, 18, 22), MIC=(176, 186, 204), MIC_D=(70, 78, 98), MIC_L=(226, 236, 246))
C.update(LOOK.get('colors', {}))
GLOW = LOOK.get('glow', (0.05, 0.22, 0.26, 1.0))
HAIR = LOOK.get('hair', 'fringe')
SKIN, SKIN_D, HAIR_D, HAIR_L, FADE = (C[k] for k in ('SKIN', 'SKIN_D', 'HAIR_D', 'HAIR_L', 'FADE'))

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


FRONT, BACK = (0, 1, 0), (0, -1, 0)


def plate(b, tree, pts, d, org, right, up, wf, off=0.010, trim=0.82, dome=0.003, mirror=False, a='TRIM', f='LAPEL', ao=0.35):
    """厚片裝飾：外框 a、內面 f"""
    V, F, K = armor(tree, pts, d, org, right, up, off, trim, dome)
    b.add((V, F), lambda i, c: C[a if K[i] == 0 else f], wf, mirror=mirror, fix=False, ao=ao)


# ============================================================ M_Body：修身西裝
body = Build('M_Body')
N_T = 24
#         z      半寬    前     後
TORSO = [(1.040, 0.140, 0.095, 0.100), (1.018, 0.172, 0.119, 0.126), (1.050, 0.174, 0.121, 0.126), (1.100, 0.173, 0.122, 0.123), (1.170, 0.178, 0.128, 0.126), (1.245, 0.188, 0.136, 0.131), (1.320, 0.197, 0.136, 0.133),
         (1.380, 0.201, 0.122, 0.129), (1.424, 0.199, 0.104, 0.119), (1.452, 0.172, 0.089, 0.106), (1.470, 0.116, 0.076, 0.094), (1.484, 0.086, 0.072, 0.088), (1.500, 0.079, 0.069, 0.083),
         (1.502, 0.074, 0.066, 0.077), (1.528, 0.068, 0.062, 0.070), (1.530, 0.061, 0.055, 0.063), (1.480, 0.058, 0.048, 0.058)]
trs = []
for i, (z, hw, yf, yb) in enumerate(TORSO):
    q = sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.3, 0, yb)
    if i > 10:                                                          # 領子前低後高
        a = 2 * np.pi * np.arange(N_T) / N_T - np.pi / 2
        q[:, 2] -= 0.016 * np.clip(np.cos(a - np.pi), -1, 1) * -1 * (1 if i < 16 else 0)
    trs.append(q)
TV, TF = tri_sym(*loft(trs))
body.add((TV, TF), lambda i, c: C['SHIRT'] if i // (N_T * 2) >= 13 else C['COAT_D'] if i // (N_T * 2) >= 10 else C['COAT'], w_torso, ao=0.8)
TT = bvh_of((TV, TF))
BRN = lambda pts, off, col, sx=0.022, sz=0.030, mirror=False, fs=None: body.add(decal(TT, pts, fs or [tuple(range(len(pts)))], FRONT, off, sx, sz), C[col], w_torso, mirror=mirror, fix=False, ao=0.35)
BRN([(-0.050, 1.440), (0.050, 1.440), (0.062, 1.400), (0.0, 1.080), (-0.062, 1.400)], 0.0030, 'VEST')
BRN([(-0.049, 1.444), (0.049, 1.444), (0.0, 1.250)], 0.0048, 'SHIRT')
BRN([(-0.0095, 1.432), (0.0095, 1.432), (0.0150, 1.340), (0.0, 1.258), (-0.0150, 1.340)], 0.0075, 'TIE')
def slab(pts, th, col, mirror=False):
    """直接給正面輪廓點 (x, y, z) 的薄片"""
    P = np.array(pts, float)
    n = len(P)
    V = np.concatenate([P, P + (0, th, 0)])
    F = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    body.add((V, F), C[col], w_torso, mirror=mirror, ao=0.3)


slab([(-0.0170, -0.0800, 1.484), (0.0170, -0.0800, 1.484), (0.0105, -0.1010, 1.430), (-0.0105, -0.1010, 1.430)], 0.016, 'TIE')
slab([(0.0030, -0.0770, 1.494), (0.0500, -0.0560, 1.500), (0.0560, -0.0780, 1.462), (0.0330, -0.1000, 1.436)], 0.008, 'SHIRT', True)      # 襯衫領尖
# 領片：劍領＋上領，外框就是金屬邊
plate(body, TT, [(0.052, 1.404), (0.122, 1.404), (0.108, 1.330), (0.066, 1.215), (0.006, 1.082), (0.026, 1.220)], FRONT, (0, 0, 0), (1, 0, 0), (0, 0, 1), w_torso, 0.0120, 0.84, 0.002, True)
plate(body, TT, [(0.052, 1.446), (0.080, 1.444), (0.100, 1.414), (0.056, 1.410)], FRONT, (0, 0, 0), (1, 0, 0), (0, 0, 1), w_torso, 0.0135, 0.80, 0.002, True)
for z in (1.083, 1.045):                                                # 鈕扣
    h, n = cast(TT, (0, -0.6, z), FRONT)
    body.add(cyl(np.array(h) + (0.004, 0.004, 0), (0, -1, 0), [(0, 0.0085), (0.0060, 0.0080), (0.0075, 0.0050)], 8), C['BUTTON'], w_torso, ao=0.2)
for z in (1.215, 1.165, 1.120):
    h, n = cast(TT, (0, -0.6, z), FRONT)
    body.add(cyl(np.array(h) + (0, 0.001, 0), (0, -1, 0), [(0, 0.0050), (0.0060, 0.0044)], 6), C['BUTTON'], w_torso, ao=0.2)
BRN([(0.112, 1.300), (0.158, 1.306), (0.158, 1.296), (0.112, 1.290)], 0.0040, 'TRIM')
BRN([(0.118, 1.303), (0.152, 1.307), (0.146, 1.330), (0.134, 1.316), (0.124, 1.326)], 0.0060, 'SHIRT', fs=[(0, 3, 4), (0, 1, 3), (1, 2, 3)])
body.add(ribbon(TT, [(0.0, 0, 1.462), (0.0, 0, 1.030)], BACK, 0.0045, 0.0026, 0.05), C['COAT_D'], w_torso, fix=False)

# 外套下襬：前襟往兩側斜開
COAT_Z = [(1.062, 0.177, 0.126, 0.130, 0.003), (1.020, 0.183, 0.131, 0.136, 0.007), (0.965, 0.191, 0.139, 0.146, 0.021), (0.905, 0.198, 0.147, 0.155, 0.041), (0.850, 0.203, 0.152, 0.161, 0.066), (0.812, 0.206, 0.155, 0.164, 0.098), (0.800, 0.207, 0.156, 0.165, 0.112)]
N_C = 26


def coat_pt(z, hw, yf, yb, a):
    p = 2.35
    c, s = math.sin(a), math.cos(a)                                     # a=0 正面
    return np.array([np.sign(c) * abs(c) ** (2 / p) * hw, -(abs(s) ** (2 / p)) * yf if s > 0 else abs(s) ** (2 / p) * yb, z])


crs = []
for i, (z, hw, yf, yb, gap) in enumerate(COAT_Z):
    a0 = math.asin(min(1, (gap / hw) ** (2.35 / 2)))
    An = np.linspace(a0, 2 * math.pi - a0, N_C)
    wv = [1 + 0.010 * i / 6 * math.cos(6 * a) for a in An]
    out = [coat_pt(z, hw * k, yf * k, yb * k, a) for a, k in zip(An, wv)]
    inn = [coat_pt(z, hw * k - 0.007, yf * k - 0.007, yb * k - 0.007, a) for a, k in zip(An[::-1], wv[::-1])]
    crs.append(np.array(out + inn))
CV, CF = loft(crs)
nq = 2 * N_C
body.add((CV, CF), lambda i, c: C['TRIM'] if i // nq == 5 or (i < nq * 6 and i % nq in (N_C - 1, nq - 1)) else C['COAT'] if i % nq < N_C else C['COAT_D'], w_skirt, ao=0.7)
CT = bvh_of((CV, CF))
body.add(ribbon(CT, [(0.090, 0, 0.982), (0.162, 0, 0.970)], FRONT, 0.0100, 0.0045, 0.02), C['TRIM'], w_skirt, mirror=True, fix=False, ao=0.3)
# 脖子、骨盆
NECK = [(1.420, 0.020, 0.052), (1.465, 0.017, 0.051), (1.490, 0.012, 0.050), (1.530, 0.006, 0.050), (1.575, 0.0, 0.052)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.02, 12, 2.1) for z, y, r in NECK]), SKIN, w_neck, ao=0.8)
PELV = [(1.045, 0.150, 0.098, 0.104), (1.000, 0.156, 0.104, 0.110), (0.950, 0.158, 0.103, 0.114), (0.900, 0.150, 0.090, 0.112), (0.855, 0.128, 0.076, 0.104), (0.820, 0.080, 0.068, 0.086), (0.802, 0.036, 0.042, 0.052)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 16, 2.4, 0, yb) for z, hw, yf, yb in PELV]), lambda i, c: C['VEST'] if i < 16 else C['PANTS'], w_pelvis, ao=0.3)
# 直筒西裝褲
N_L = 14
LEG = [(0.975, 0.060, 0.080), (0.935, 0.071, 0.093), (0.880, 0.079, 0.099), (0.810, 0.083, 0.096), (0.735, 0.079, 0.090), (0.660, 0.074, 0.084),
       (0.595, 0.070, 0.079), (0.545, 0.068, 0.077), (0.500, 0.067, 0.076), (0.450, 0.065, 0.075), (0.390, 0.063, 0.073), (0.320, 0.061, 0.071),
       (0.240, 0.059, 0.070), (0.160, 0.057, 0.070), (0.088, 0.057, 0.073), (0.084, 0.049, 0.063), (0.130, 0.043, 0.052)]


def leg_c(z):
    x = np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[0], KNEE[0], HIP[0]])
    y = np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[1], KNEE[1], HIP[1]])
    if 0.15 < z < 0.48:
        y += 0.008 * math.sin((z - 0.15) / 0.33 * math.pi)
    return np.array([x, y, z])


def leg_rings():
    rs = []
    for z, rx, ry in LEG:
        c = leg_c(z)
        r = sring(c, (1, 0, 0), (0, -1, 0), rx, ry, N_L, 2.1, math.pi / N_L * (N_L % 4 == 2) * 0)
        f = np.argmin(r[:, 1])
        if z < 0.86:
            r[f, 1] -= 0.004                                            # 燙褲線
        rs.append(r)
    return rs


LV, LF = tri_sym(*loft(leg_rings()))
body.add((LV, LF), C['PANTS'], w_leg, mirror=True, ao=0.6)
LT = bvh_of((LV, LF))
body.add(ribbon(LT, [(0.3, leg_c(z)[1] + 0.004, z) for z in (0.93, 0.72, 0.508, 0.30, 0.092)], (-1, 0, 0), 0.0150, 0.0032, 0.06), C['STRIPE'], w_leg, mirror=True, fix=False, ao=0.3)
ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())


def foot(P):
    return np.asarray(P) @ ZS.T + (ANK[0], ANK[1], 0)


#         y      半寬    底     頂        皮鞋：鞋頭修長
SHOE_S = [(0.088, 0.021, 0.034, 0.078), (0.074, 0.033, 0.030, 0.096), (0.044, 0.037, 0.028, 0.104), (0.002, 0.037, 0.026, 0.104),
          (-0.030, 0.038, 0.022, 0.094), (-0.062, 0.042, 0.018, 0.078), (-0.098, 0.045, 0.016, 0.064), (-0.138, 0.043, 0.016, 0.054),
          (-0.174, 0.036, 0.016, 0.048), (-0.204, 0.025, 0.018, 0.041), (-0.220, 0.012, 0.022, 0.034)]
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
    for z, g in ((0.0, 0.0005), (0.010, 0.003), (0.020, 0.0025)):
        side = [(hw + g, y) for y, hw, *_ in SHOE_S]
        pts = [(0, 0.0985 + g)] + side + [(0, -0.229 - g)] + [(-x, y) for x, y in side[::-1]]
        o = []
        for x, y in pts:
            lift = 0.008 * (1 - smoothstep(-0.21, -0.13, y))
            o.append((x, y, z + (lift if z < 0.01 else lift * 0.7) + (0.010 if z == 0.020 and y > 0.02 else 0)))
        rs.append(o)
    V, F = loft(rs)
    return foot(V), F


SHV, SHF = shoe()
body.add((SHV, SHF), lambda i, c: C['SHOE_L'] if c[2] > 0.052 and abs(c[2]) < 0.075 else C['SHOE'], 'foot_L', mirror=True)
body.add(sole(), C['SOLE'], 'foot_L', mirror=True, ao=0.5)

# ============================================================ M_Arms：西裝袖與手
arms_b = Build('M_Arms')


def arm_ring(s, r, n=14, flat=1.0, p=2.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n, p)


SLV = [(-0.066, 0.018), (-0.052, 0.034), (-0.026, 0.050), (0.012, 0.0580), (0.070, 0.0600), (0.140, 0.0590), (0.200, 0.0575), (0.245, 0.0560), (0.285, 0.0550), (0.325, 0.0545),
       (0.370, 0.0530), (0.415, 0.0505), (0.452, 0.0480), (0.462, 0.0485), (0.470, 0.0485), (0.508, 0.0470), (0.516, 0.0475), (0.524, 0.0472), (0.526, 0.0405), (0.540, 0.0400), (0.541, 0.0330), (0.515, 0.0300)]
N_A = 14
sv = []
for i, (s, r) in enumerate(SLV):
    q = arm_ring(s, r, N_A)
    if 4 < i < 12:
        a = 2 * np.pi * np.arange(N_A) / N_A
        c = S + AD * s
        q = c + (q - c) * (1 + 0.016 * np.sin(3 * a + i * 2) + 0.012 * np.sin(2 * a - i * 1.7))[:, None]
    sv.append(q)
CUFF = {12: 'TRIM', 13: 'TRIM', 14: 'LAPEL', 15: 'TRIM', 16: 'TRIM', 17: 'COAT_D'}
SV, SF = tri_sym(*loft(sv))
arms_b.add((SV, SF), lambda i, c: C[CUFF.get(i // (N_A * 2), 'SHIRT' if i // (N_A * 2) > 17 else 'COAT')], w_arm, mirror=True, ao=0.8)
ST = bvh_of((SV, SF))
UPA = tuple(-AD)
plate(arms_b, ST, [(-0.044, 0.012), (0.0, 0.050), (0.044, 0.012), (0.036, -0.040), (0.0, -0.078), (-0.036, -0.040)], tuple(AN), tuple(S + AD * 0.040), tuple(AT), UPA, w_arm, 0.0090, 0.78, 0.002, True)      # 肩飾

def pring(u, v0, v1, th, w0=0.0, n=12, p=2.7):
    return sring(hand_pt(u, (v0 + v1) / 2, w0), AT, AN, (v1 - v0) / 2, th / 2, n, p)


HK = 1.04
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


# ============================================================ M_Mic：復古無線麥克風（握在右手，收音頭在拇指側）
mic_b, micg_b = Build('M_Mic'), Build('M_MicGlow')
MU, MW = 0.0740, 0.0285                                                 # 握把中心：手掌與手指之間
MAX_ = np.array([0.0, 1.0, 0.0])


def mic_pt(v, u=0.0, w=0.0):
    return hand_pt(MU + u, v, MW + w)


def mic_part(b, prof, n, col, ph=0.0):
    """沿拇指方向的旋轉體；prof=[(v, 半徑)]"""
    rs = [sring(mic_pt(v), AD, AN, r, r, n, 2.0, ph) for v, r in prof]
    V, F = loft(rs)
    b.add((V * (-1, 1, 1), F), col, 'hand_R', ao=0.3)


mic_part(mic_b, [(-0.118, 0.0060), (-0.116, 0.0095), (-0.100, 0.0105), (-0.098, 0.0130), (-0.040, 0.0122), (0.050, 0.0130), (0.066, 0.0165), (0.070, 0.0165)], 10, lambda i, c: C['MIC_D'] if i // 10 == 2 else C['MIC'])
mic_part(mic_b, [(0.069, 0.0215), (0.073, 0.0250), (0.079, 0.0250), (0.083, 0.0215)], 12, C['MIC_L'])      # 頸環
mic_part(mic_b, [(0.105, 0.0272), (0.108, 0.0292), (0.112, 0.0292), (0.115, 0.0272)], 12, C['MIC_L'])      # 網頭中環
mic_part(micg_b, [(0.081, 0.0200), (0.090, 0.0250), (0.102, 0.0278), (0.118, 0.0278), (0.130, 0.0240), (0.139, 0.0160), (0.143, 0.0060)], 12, C['MIC_L'])
for k in range(6):                                                      # 復古直條格柵
    a = math.pi / 3 * k
    pts = [mic_pt(v, r * math.cos(a), r * math.sin(a)) * (-1, 1, 1) for v, r in ((0.083, 0.0225), (0.100, 0.0285), (0.119, 0.0290), (0.134, 0.0230), (0.143, 0.0080))]
    mic_b.add(tube(pts, 0.0020, 4, up=(1, 0.3, 0.2)), C['MIC'], 'hand_R', ao=0.2)

# ============================================================ M_Head
head = Build('M_Head')
CHIN = 1.492                                                  # 頭部以局部高度建模，再縮放搬到定位
H_SC = np.array([0.955, 0.975, 0.985])


def head_xf(V):
    V = np.array(V, float)
    V[..., 2] = np.where(V[..., 2] < 1.60, 1.60 - (1.60 - V[..., 2]) * 1.02, V[..., 2])      # 成熟臉型：下半臉略長
    return (V - (0, 0, CHIN)) * H_SC + (0, 0, 1.524)


head.xf = head_xf
N_H = 26
#        z      半寬    前      後     指數
HEAD = [(1.492, 0.022, 0.092, -0.052, 2.1), (1.497, 0.036, 0.1055, -0.034, 2.3), (1.510, 0.050, 0.1100, -0.012, 2.45), (1.524, 0.060, 0.1090, 0.016, 2.45),
        (1.538, 0.0680, 0.1060, 0.044, 2.40), (1.553, 0.0735, 0.1075, 0.066, 2.35), (1.580, 0.0805, 0.1050, 0.088, 2.35), (1.608, 0.0865, 0.1030, 0.100, 2.35),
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
nz = np.array([(0, -0.099, 1.648), (0, -0.1145, 1.622), (0, -0.1335, 1.593), (0, -0.122, 1.585), (0, -0.100, 1.583),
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


EX, EZ = 0.0375, 1.6345
fdecal([(EX + x, EZ + z) for x, z in ((-0.0165, -0.0032), (-0.009, 0.0022), (0.002, 0.0038), (0.012, 0.0036), (0.0185, 0.0016), (0.010, -0.0036), (-0.002, -0.0045), (-0.012, -0.0042))], 0.0010, (244, 240, 236), True)
fdecal(circ(EX + 0.0008, EZ - 0.0002, 0.0058, 0.0058, 12, 0.0034), 0.0016, C['IRIS'], True)
fdecal(circ(EX + 0.0008, EZ - 0.0002, 0.0028, 0.0028, 8), 0.0020, (16, 12, 12), True)
for sx in (1, -1):
    fdecal(circ(sx * EX - 0.0014, EZ + 0.0017, 0.0015, 0.0015, 6), 0.0026, (255, 255, 255))
head.add(ribbon(FT, [(EX - 0.0185, 0, EZ - 0.0034), (EX - 0.010, 0, EZ + 0.0035), (EX + 0.002, 0, EZ + 0.0053), (EX + 0.012, 0, EZ + 0.0049), (EX + 0.0205, 0, EZ + 0.0022)], FRONT, lambda t: 0.0022 + 0.0018 * math.sin(math.pi * min(1, t * 0.8 + 0.1)), 0.0026, 0.02, False),
         (38, 28, 26), 'head', mirror=True, fix=False, ao=0.3)
head.add(ribbon(FT, [(EX - 0.0195, 0, 1.6545), (EX - 0.004, 0, 1.6600), (EX + 0.012, 0, 1.6625), (EX + 0.027, 0, 1.6570)], FRONT, lambda t: 0.0098 - 0.0058 * t ** 2, 0.0022, 0.012, False), C['BROW'], 'head', mirror=True, fix=False, ao=0.3)
fdecal([(-0.0205, 1.5500), (-0.007, 1.5502), (0.0, 1.5490), (0.007, 1.5502), (0.0205, 1.5500), (0.010, 1.5390), (-0.010, 1.5390)], 0.0018, (208, 132, 118))
head.add(ribbon(FT, [(-0.0255, 0, 1.5530), (-0.013, 0, 1.5475), (0.0, 0, 1.5455), (0.013, 0, 1.5475), (0.0255, 0, 1.5530)], FRONT, 0.0022, 0.0026, 0.012, False), (140, 80, 72), 'head', fix=False, ao=0.3)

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

N_R = 32
SWEPT = HAIR == 'swept'                                                  # swept 側分後梳、fringe 短瀏海
HL = np.array([(0, 1.703), (22, 1.703), (36, 1.700), (48, 1.688), (57, 1.668), (62, 1.650)] if SWEPT else [(0, 1.684), (22, 1.682), (38, 1.677), (50, 1.668), (62, 1.650)])
HL = np.concatenate([HL, np.array([(62.1, HL[-1][1]), (74, 1.622), (84, 1.612), (91, 1.622), (104, 1.628), (117, 1.608), (130, 1.578), (150, 1.560), (180, 1.553)])])
HAIR_P = np.array([(1.545, 0.072, 0.100, 0.076), (1.575, 0.088, 0.106, 0.103), (1.61, 0.0975, 0.111, 0.118), (1.65, 0.1025, 0.114, 0.126), (1.682, 0.1035, 0.118, 0.129),
                   (1.704, 0.1005, 0.119, 0.126), (1.724, 0.0910, 0.110, 0.115), (1.742, 0.0720, 0.089, 0.093), (1.755, 0.0450, 0.058, 0.061)])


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


# 髮束：後腦往下、兩側往後；上層依髮型決定
CR = np.array([0.008, 0.030])


def strand(deg, z_end, w, tone, off=0.004, lean=0.0, tip=0.0025):
    a = math.radians(deg)
    d = np.array([math.sin(a), -math.cos(a)])
    p1, p2 = CR + d * 0.030, CR + d * 0.066
    zs = np.linspace(1.716, z_end, 4)
    pts = [onhair(CR[0] + d[0] * 0.008, CR[1] + d[1] * 0.008, 0.001), onhair(*p1, 0.004), onhair(*p2, 0.005)]
    pts += [wrap(deg + lean * k / 3, z, o) for k, (z, o) in enumerate(zip(zs, (off + 0.002, off + 0.004, off + 0.004, tip)))]
    lock([np.array(q) for q in pts], (w * 0.45, w * 0.85, w, w * 1.05, w, w * 0.8, w * 0.22), tone, 0.34)


for i, dg in enumerate(range(100, 261, 20)):
    strand(dg, 1.566 + 0.010 * (i % 2) + (0.030 if abs(dg - 180) > 60 else 0), 0.0230, (0.30, 0.55, 0.20)[i % 3])
if SWEPT:
    for sg in (1, -1):                                                 # 兩側貼頭往後梳
        for i, (z0, z1, w) in enumerate(((1.668, 1.630, 0.0150), (1.688, 1.655, 0.0165), (1.706, 1.684, 0.0170))):
            pts = [wrap(sg * dg, lerp(z0, z1, k) + 0.004 * math.sin(math.pi * k), o) for dg, k, o in ((57, 0, 0.0005), (70, 0.2, 0.004), (88, 0.45, 0.005), (108, 0.72, 0.005), (130, 1, 0.002))]
            lock(pts, (w * 0.35, w * 0.9, w, w * 0.9, w * 0.3), (0.35, 0.60, 0.25)[i], 0.34)
    # 分線在角色左側（+X）：大面往右後方斜梳，分線另一側貼著往後
    PX = 0.050
    for i, dg in enumerate((29, 17, 5, -8, -21, -34, -47)):
        x = 0.098 * math.sin(math.radians(dg))
        up = 0.0205 - 0.0019 * i
        pts = [wrap(dg, 1.7065 - 0.0045 * max(0, i - 3), 0.0004), wrap(dg - 5, 1.7180 - 0.003 * max(0, i - 3), 0.0035 + up * 0.22), onhair(x * 0.90 - 0.016, -0.072 + 0.004 * i, up * 0.78), onhair(x * 0.80 - 0.028, -0.040 + 0.005 * i, up * 0.72),
               onhair(x * 0.70 - 0.038, 0.004 + 0.005 * i, 0.0110), onhair(x * 0.62 - 0.036, 0.050, 0.0065), wrap(180 + (x - 0.03) * 420, 1.690, 0.003)]
        lock(pts, (0.0035, 0.0115, 0.0185, 0.0205, 0.0195, 0.0160, 0.0050), (0.85, 0.30, 0.95, 0.42, 0.80, 0.28, 0.62)[i], 0.50)
    for i, dg in enumerate((38, 49)):
        x = 0.100 * math.sin(math.radians(dg))
        pts = [wrap(dg, 1.698 - 0.012 * i, 0.0004), wrap(dg + 5, 1.708 - 0.008 * i, 0.0040), onhair(max(x * 1.02, PX + 0.012), -0.030, 0.0050), onhair(max(x * 1.02, PX + 0.012), 0.012, 0.0050), onhair(x * 0.9, 0.055, 0.0045), wrap(148 - 10 * i, 1.672, 0.003)]
        lock(pts, (0.0035, 0.0110, 0.0145, 0.0155, 0.0150, 0.0050), (0.30, 0.55)[i], 0.32)
else:
    for sg in (1, -1):
        strand(sg * 78, 1.606, 0.0200, 0.35, 0.001, sg * 3)
        strand(sg * 60, 1.620, 0.0190, 0.55, 0.002, sg * 5)
    for i, (dg, z, ln) in enumerate(((-48, 1.640, -10), (50, 1.636, 8), (-34, 1.660, -12), (38, 1.650, 10), (-21, 1.668, -12), (27, 1.660, 12), (-8, 1.678, -12), (13, 1.672, 14))):
        strand(dg, z, 0.0165, (0.62, 0.30, 0.78, 0.40)[i % 4], 0.003 + 0.002 * (i % 2), ln, 0.0085)

if 'dress' in LOOK:
    LOOK['dress'](globals())

# ------------------------------------------------------------ 建立物件、AO
mat = rk.material('MelodyMat', rough=0.72, vcol=True)
mat_mic = rk.material('MelodyMic', rough=0.30, vcol=True)
mat_glow = rk.material('MelodyGlow', rough=0.35, vcol=True, emission=GLOW)
OBS = {}
for b, ang, m_ in ((body, 40, mat), (head, 44, mat), (arms_b, 48, mat), (mic_b, 35, mat_mic), (micg_b, 30, mat_glow)):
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


bake_ao([body, head, arms_b], 0.13, 0.12)
for b in (mic_b, micg_b):
    b.paint(OBS[b.name], np.ones(len(OBS[b.name].data.vertices)))
MESH = [OBS[n] for n in ('M_Body', 'M_Head', 'M_Arms', 'M_Mic', 'M_MicGlow')]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, sum(TRIS.values()))

# ============================================================ 骨架
PALM_P = (0.0740, 0.128, 0.0285)                                    # 特效起點：麥克風收音頭
bones = [
    ('root', (0, 0, 0), (0, 0, 0.2), None),
    ('hips', (0, 0.008, 0.945), (0, 0.008, 1.06), 'root'),
    ('spine', (0, 0.008, 1.06), (0, 0.006, 1.20), 'hips'),
    ('chest', (0, 0.006, 1.20), (0, 0.012, 1.45), 'spine'),
    ('neck', (0, 0.012, 1.455), (0, 0.004, 1.545), 'chest'),
    ('head', (0, 0.004, 1.545), (0, 0, 1.79), 'neck'),
    ('eye', EYE, EYE + Vector((0, -0.08, 0)), 'head'),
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
bones += [('palm', f(hand_pt(*PALM_P)), f(hand_pt(PALM_P[0], 0.19, PALM_P[2])), 'hand_R')]
rig = Rig('MelodyRig', bones)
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


# ============================================================ 握麥姿勢
FG_MIC = (68, 88, 74, 90, 42, 20, 34, 70, 89, 0, 0)
FG_PALM = (6, 12, 12, 16, -6, -12, 8, 4, 12, 8, 2)


def hold(wrist, f, t, pole):
    """右手握麥：f 手指根方向、t 麥克風指向（拇指側）"""
    f, t = Vector(f).normalized(), Vector(t)
    t = (t - f * t.dot(f)).normalized()
    return (V3(*wrist), f, t.cross(f), V3(*pole), FG_MIC)


REST_R = hold((-0.215, -0.235, 1.085), (0.42, -0.72, 0.30), (0.28, -0.42, 0.86), (-0.6, 0.8, -0.6))      # 戰鬥待機：麥克風舉在腰前
CHEST_R = hold((-0.085, -0.255, 1.235), (0.80, -0.38, 0.32), (0.02, 0.16, 0.98), (-0.8, 0.1, -1))         # 招牌：金麥微舉胸前
MOUTH_R = hold((-0.070, -0.235, 1.405), (0.78, -0.42, 0.30), (0.12, 0.42, 0.88), (-0.9, -0.1, -0.8))      # 開唱：收音頭在嘴前
WIND_R = hold((-0.265, -0.120, 1.420), (0.15, -0.25, 0.95), (-0.10, 0.92, 0.35), (-0.8, 0.5, -0.7))      # 揮麥前收到肩後
CAST_R = hold((-0.030, -0.530, 1.400), (0.12, -0.86, -0.42), (0.10, -0.45, 0.88), (-0.8, 0.1, -0.8))     # 往前揮出
FOLL_R = hold((0.105, -0.440, 1.270), (0.45, -0.72, -0.40), (0.55, -0.50, 0.66), (-0.8, 0.1, -0.8))
OVER_R = hold((-0.110, -0.130, 1.860), (0.35, -0.30, 0.90), (0.40, -0.35, 0.60), (-1, 0.1, 0.0))
WIDE_R = hold((-0.480, -0.260, 1.500), (-0.62, -0.38, 0.68), (0.18, -0.70, 0.62), (-0.5, 0.6, -0.8))
WIDE_L = (V3(0.485, -0.265, 1.490), V3(0.62, -0.46, 0.62), V3(-0.18, -0.78, 0.52), V3(0.5, 0.6, -0.8), FG_PALM)
OPEN_L = (V3(0.370, -0.270, 1.190), V3(0.66, -0.68, 0.22), V3(-0.12, -0.16, 0.98), V3(0.4, 0.8, -0.8), FG_PALM)      # 掌心向上致意
READY_L = (V3(0.225, -0.170, 1.010), V3(-0.10, -0.80, -0.35), V3(-0.92, 0.10, -0.10), V3(0.5, 1, -0.2), FG_RELAX)
CROSS_L = (V3(0.030, -0.265, 1.270), V3(-0.78, -0.40, 0.38), V3(0.30, 0.90, 0.10), V3(0.8, 0.2, -0.8), FG_PALM)


# ============================================================ 第三人稱動畫
def stance(p, t, chin=0.0, hip=0.0):
    """挺胸站姿；hip：重心放到右腳的舞台站姿"""
    b, b2 = sway(t), sway(t, 1, 0.9)
    p.rot('root')
    torso(p, (0, 3.5 * hip, 4 * hip), (-0.022 * hip + 0.002 * b, 0, -0.006), (-1.2 + 0.3 * b2, -3 * hip, 0), (-2.4 - 0.9 * b2, -2 * hip, 2 * hip), (1.5, 0, 0), (1 - chin + 0.6 * b2, 3 * hip, 1.4 * sway(t, 1, 2.0) - 3 * hip), (0, 0, 0.0025 * b2), (0, 0, 0.0025 * b2))
    legs(p, (0.012 + 0.050 * hip, -0.045 * hip, 0), (-0.008, 0.015 * hip, 0), yaw=(4 + 10 * hip, 5))


def idle(t):
    p = rig.pose()
    stance(p, t)
    b = sway(t, 1, 0.6)
    legs(p, (0.012, -0.070, 0), (-0.012, 0.070, 0), yaw=(3, 14))
    put(p, '_L', shift(READY_L, 0, 0, 0.004 * b))
    put(p, '_R', shift(REST_R, 0, 0, 0.005 * b))
    return p


def select(t):
    p = rig.pose()
    stance(p, t, 2, 1.0)
    b = sway(t, 1, 0.4)
    put(p, '_R', shift(CHEST_R, 0, 0, 0.004 * b))
    put(p, '_L', shift(OPEN_L, 0.006 * sway(t), 0, 0.010 * b))
    return p


def win(t):
    p = rig.pose()
    stance(p, t, 5, 0.8)
    b, b2 = sway(t, 1, 0.3), sway(t)
    put(p, '_R', shift(MOUTH_R, 0, -0.010, 0.003 * b))
    put(p, '_L', shift(blend(OPEN_L, WIDE_L, 0.55 + 0.12 * b2), 0, 0, 0.012 * b))
    return p


def run(t):
    p = rig.pose()
    a = 2 * math.pi * t
    s, c = math.sin(a), math.cos(a)
    c2 = math.cos(2 * a - 0.35)
    p.rot('root', move=(0, 0, 0.022 * max(0, math.cos(2 * a)) ** 1.5))
    torso(p, (7, -3 * s, -8 * c), (0.012 * s, -0.015, -0.056 + 0.017 * c2), (2, 2 * s, 7 * c), (0 + 1.5 * c2, 2 * s, 9 * c), (-3, 0, -3 * c), (-4 - 1.5 * c2, 0, -5 * c))

    def leg(ph):
        """ph 0=前腳著地 0..0.42 支撐 0.42..1 擺盪 -> (y, z, 腳掌俯仰)"""
        return (keys(ph, (0, -0.26), (0.21, 0.02), (0.42, 0.31), (0.62, 0.29), (0.84, -0.23), (0.94, -0.30), (1, -0.26)),
                keys(ph, (0, 0.0), (0.30, 0.0), (0.42, 0.045), (0.60, 0.28), (0.80, 0.18), (0.93, 0.05), (1, 0.0)),
                keys(ph, (0, -12), (0.10, 0), (0.28, 6), (0.42, 46), (0.62, 54), (0.82, 4), (1, -12)))
    l, r = leg(t % 1.0), leg((t + 0.5) % 1.0)
    legs(p, (-0.045, l[0], l[1]), (0.045, r[0], r[1]), (l[2], r[2]), (-4, -4), 0.10)
    fwd = (V3(-0.120, -0.320, 1.260), V3(0.20, -0.62, 0.75), V3(0.95, 0.2, 0), V3(-0.5, 0.8, -0.6), (40, 50, 44, 54, 30, 18, 20, 42, 52, 0, 0))
    bak = (V3(-0.245, 0.075, 1.060), V3(0.05, -0.78, -0.62), V3(1, 0, 0), V3(-0.35, 1, 0.1), fwd[4])
    k = 0.5 + 0.5 * c
    put(p, '_R', shift(REST_R, 0.020 * k, 0.055 - 0.085 * k, 0.020 + 0.060 * k))      # 麥克風穩在身前，小幅擺動
    put(p, '_L', blend(mir(bak), mir(fwd), 1 - k))
    return p


def jump(t):
    p = rig.pose()
    b, b2 = sway(t), sway(t, 1, 1.1)
    p.rot('root')
    torso(p, (3, 0, -5), (0, 0, 0.004 * b), (0, 0, 2), (-3, 0, 2), (0, 0, 1), (1 + b2, 0, 1), (0, 0, 0.012), (0, 0, 0.012))
    legs(p, (-0.010, -0.090, 0.200 + 0.012 * b), (0.010, 0.120, 0.095 - 0.010 * b), (24 + 3 * b, 38 - 3 * b), (0, 0), 0.12)
    put(p, '_R', shift(REST_R, -0.02, -0.02, 0.075 + 0.010 * b))
    put(p, '_L', (SIDE_L[0] + V3(0.130 + 0.012 * b2, -0.05, 0.190 + 0.012 * b), V3(0.55, -0.50, -0.45), V3(-0.5, 0.05, -0.80), SIDE_L[3], FG_PALM))
    return p


def cast_(t):
    """右手揮麥：0.10 秒送出音波"""
    s = t * 0.36
    p = rig.pose()
    k = keys(s, (0, -0.45), (0.035, -0.55), (0.10, 1), (0.18, 0.75), (0.36, 0))
    p.rot('root')
    torso(p, (3 * abs(k), 0, 6 * k), (0, -0.030 * max(0, k), -0.006 - 0.018 * abs(k)), (2 * k, 0, 9 * k), (2 * k - 1, 0, 13 * k), (0, 0, -9 * k), (0, 0, -17 * k), None, (0, -0.030 * max(0, k), 0.004))
    legs(p, (0.012, -0.070 - 0.06 * max(0, k), 0), (-0.012, 0.070 + 0.05 * max(0, k), 0), (0, 12 * max(0, k)), (3, 14))
    a, l = glob(p, REST_R), glob(p, READY_L)
    put(p, '_R', seq(s, (0, blend(a, glob(p, WIND_R), 0.7)), (0.035, glob(p, WIND_R)), (0.10, CAST_R), (0.18, FOLL_R), (0.36, a)), bone=None)
    put(p, '_L', seq(s, (0, l), (0.10, shift(l, 0.05, 0.05, 0.06)), (0.36, l)), bone=None)
    return p


def aegis(t):
    """舉麥過頭繞一圈，展開護罩"""
    s = t * 0.55
    p = rig.pose()
    k = keys(s, (0, 0.2), (0.12, 1), (0.34, 1), (0.55, 0))
    w = keys(s, (0.05, 0), (0.40, 1)) * 2 * math.pi
    p.rot('root')
    torso(p, (-2 * k, 0, 10 * k * math.sin(w)), (0, 0, -0.006 + 0.010 * k), (-3 * k, 0, 8 * k * math.sin(w)), (-6 * k, 0, 9 * k * math.sin(w)), (-2 * k, 0, 0), (-5 * k, 0, 0), (0, 0, 0.010 * k), (0, 0, 0.022 * k))
    legs(p, (0.012 + 0.03 * k, -0.070, 0), (-0.012 - 0.03 * k, 0.070, 0), yaw=(6, 14))
    q = shift(OVER_R, 0.075 * math.cos(w) - 0.02, 0.070 * math.sin(w), 0)
    put(p, '_R', seq(s, (0, blend(REST_R, q, 0.25)), (0.12, q), (0.36, q), (0.55, REST_R)))
    put(p, '_L', seq(s, (0, READY_L), (0.14, blend(OPEN_L, WIDE_L, 0.35)), (0.34, blend(OPEN_L, WIDE_L, 0.35)), (0.55, READY_L)))
    return p


def finale(t):
    """0-0.30 抱麥蓄氣；0.38 雙手張開高歌、音浪推出；之後收勢"""
    s = t * 0.95
    p = rig.pose()
    g = keys(s, (0, 0.2), (0.22, 1), (0.38, 0))
    f = keys(s, (0.24, 0), (0.38, 1), (0.70, 0.92), (0.95, 0))
    v = f * math.sin(s * 38) * 0.6                                       # 高歌時的微顫
    p.rot('root')
    torso(p, (6 * g - 5 * f, 0, 0), (0, 0.03 * g - 0.07 * f, -0.006 - 0.055 * g - 0.022 * f), (9 * g - 6 * f, 0, 0), (8 * g - 11 * f + v, 0, 0), (5 * g - 4 * f, 0, 0), (12 * g - 13 * f + v, 0, 0), (0, -0.01 * g + 0.012 * f, 0.010 * f), (0, -0.01 * g + 0.012 * f, 0.010 * f))
    legs(p, (0.020, -0.070 - 0.130 * f, 0), (-0.020, 0.070 + 0.110 * f, 0), (0, 16 * f), (4, 14 + 6 * f), 0.22)
    tr = shift(WIDE_R, 0, 0, 0.004 * v)
    tl = shift(WIDE_L, 0, 0, 0.004 * v)
    put(p, '_R', seq(s, (0, blend(REST_R, MOUTH_R, 0.3)), (0.20, MOUTH_R), (0.26, MOUTH_R), (0.38, tr), (0.70, tr), (0.95, REST_R)))
    put(p, '_L', seq(s, (0, blend(READY_L, CROSS_L, 0.25)), (0.20, CROSS_L), (0.26, CROSS_L), (0.38, tl), (0.70, tl), (0.95, READY_L)))
    return p


def hit(t):
    p = rig.pose()
    k = keys(t, (0, 0.35), (0.16, 1), (0.45, 0.55), (1, 0))
    w = math.exp(-t * 4) * math.sin(t * 20)
    p.rot('root')
    torso(p, (-11 * k, 3 * w, -8 * k), (0, 0.075 * k, -0.004 - 0.050 * k), (-10 * k, 0, 0), (-9 * k, 4 * w, -8 * k), (9 * k, 0, 0), (1 + 17 * k, 6 * w, 10 * w), (0, 0, 0.02 * k), (0, 0.01 * k, 0.02 * k))
    legs(p, (0.012, -0.07 - 0.03 * k, 0.05 * k), (-0.012, 0.07 + 0.10 * k, 0), (-14 * k, 10 * k), (3, 14))
    put(p, '_L', blend(READY_L, (V3(0.290, -0.270, 1.190), V3(0.35, -0.75, 0.35), V3(-0.8, -0.1, -0.5), V3(1, 0.4, -0.5), FG_PALM), k))
    put(p, '_R', shift(REST_R, -0.06 * k, -0.02 * k, 0.08 * k))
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
    for sd, cl, sg, ox, oz, g in (('_R', REST_R, -1, 0.44, 1.18, FG_MIC), ('_L', READY_L, 1, 0.41, 1.06, FG_RELAX)):
        put(p, sd, blend(cl, (V3(sg * ox, 0.010 - 0.10 * fl, oz), V3(sg * 0.80, -0.10, -0.55), V3(sg * 0.10, -1, 0.1), V3(sg * 0.5, 0.35, 0.75), g), ka))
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


def fpm(pos, f, t, pole=(0.8, -0.8, -0.1)):
    """右手握麥：f 手指根方向、t 麥克風指向"""
    return hold(cam(*pos), cdir(*f), cdir(*t), cdir(*pole))


FP_MIC = fpm((0.180, -0.215, 0.400), (-0.55, 0.12, 0.80), (-0.20, 0.90, 0.30))
FP_WIND = fpm((0.255, -0.120, 0.330), (-0.20, 0.45, 0.85), (0.35, 0.85, -0.25))
FP_CAST = fpm((0.075, -0.160, 0.462), (-0.45, -0.10, 0.90), (-0.30, 0.75, 0.62))
FP_FOLL = fpm((-0.020, -0.205, 0.450), (-0.70, -0.10, 0.70), (-0.65, 0.62, 0.45))
FP_UP = fpm((0.135, -0.075, 0.400), (-0.35, 0.60, 0.70), (-0.25, 0.80, -0.35))
FP_LIP = fpm((0.075, -0.225, 0.330), (-0.80, 0.10, 0.60), (-0.05, 0.88, -0.38))
FP_WIDE = fpm((0.300, -0.130, 0.440), (0.30, 0.45, 0.85), (-0.25, 0.80, 0.40))


def fp_low(sg=-1):
    return fpt(sg, (0.235, -0.330, 0.270), (-0.2, 0.10, 1), (-0.7, -0.7, 0), (0.8, -0.7, 0), FG_RELAX)


FP_OPEN = fpt(-1, (0.290, -0.150, 0.430), (0.30, 0.62, 0.72), (0.05, 0.55, -0.60), (0.8, -0.8, 0), FG_PALM)
FP_CROSS = fpt(-1, (0.080, -0.240, 0.360), (-0.60, 0.55, 0.45), (0.10, 0.20, -0.95), (0.9, -0.7, 0), FG_PALM)


def fput(p, sd, tg):
    put(p, sd, tg, bone=None)


def fp_idle(t):
    p = rig.pose()
    fp_base(p)
    fput(p, '_R', shift(FP_MIC, -0.002 * sway(t), 0, 0.0045 * sway(t, 1, 0.8)))
    fput(p, '_L', fp_low())
    return p


def fp_run(t):
    p = rig.pose()
    fp_base(p)
    c = math.cos(2 * math.pi * t)
    c2 = math.cos(4 * math.pi * t)
    fput(p, '_R', shift(FP_MIC, 0.012 * c, -0.014 * c, 0.010 * c2 - 0.006))
    fput(p, '_L', shift(fp_low(), 0.010 * c, 0.030 * c, 0))
    return p


def fp_cast(t):
    s = t * 0.36
    p = rig.pose()
    fp_base(p)
    fput(p, '_R', seq(s, (0, blend(FP_MIC, FP_WIND, 0.7)), (0.035, FP_WIND), (0.10, FP_CAST), (0.17, FP_FOLL), (0.36, FP_MIC)))
    fput(p, '_L', fp_low())
    return p


def fp_aegis(t):
    s = t * 0.55
    p = rig.pose()
    fp_base(p)
    w = keys(s, (0.05, 0), (0.40, 1)) * 2 * math.pi
    q = shift(FP_UP, 0.055 * math.sin(w), 0, 0.045 * math.cos(w))
    fput(p, '_R', seq(s, (0, blend(FP_MIC, q, 0.25)), (0.12, q), (0.36, q), (0.55, FP_MIC)))
    fput(p, '_L', seq(s, (0, fp_low()), (0.14, FP_OPEN), (0.34, FP_OPEN), (0.55, fp_low())))
    return p


def fp_finale(t):
    s = t * 0.95
    p = rig.pose()
    fp_base(p)
    v = 0.0025 * math.sin(s * 38)
    fput(p, '_R', seq(s, (0, blend(FP_MIC, FP_LIP, 0.3)), (0.20, FP_LIP), (0.27, FP_LIP), (0.38, FP_WIDE), (0.70, shift(FP_WIDE, 0, 0, v)), (0.95, FP_MIC)))
    fput(p, '_L', seq(s, (0, blend(fp_low(), FP_CROSS, 0.25)), (0.20, FP_CROSS), (0.27, FP_CROSS), (0.38, FP_OPEN), (0.70, shift(FP_OPEN, 0, 0, v)), (0.95, fp_low())))
    return p


#        名稱       秒    函式    取樣 循環
CLIPS = [('idle', 2.4, idle, 4, True), ('select', 2.4, select, 4, True), ('win', 2.4, win, 4, True), ('run', 0.8, run, 1, True), ('jump', 1.2, jump, 3, True),
         ('cast', 0.36, cast_, 1, False), ('aegis', 0.55, aegis, 1, False), ('finale', 0.95, finale, 1, False), ('hit', 0.4, hit, 1, False), ('lose', 1.3, lose, 1, False),
         ('fp_idle', 2.4, fp_idle, 4, True), ('fp_run', 0.8, fp_run, 2, True), ('fp_cast', 0.36, fp_cast, 1, False), ('fp_aegis', 0.55, fp_aegis, 1, False), ('fp_finale', 0.95, fp_finale, 1, False)]


def world_verts(obs):
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in obs:
        ev = o.evaluated_get(dg)
        out.append(rk.co_array(ev))
    return np.concatenate(out)


# 倒地：第一輪量測最低點（不含腰帶垂帶），第二輪補償，避免陷入地面或浮空
NOTAIL = slice(None)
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
    exact_time(OUT, {'cast': 0.36, 'fp_cast': 0.36, 'aegis': 0.55, 'fp_aegis': 0.55, 'finale': 0.95, 'fp_finale': 0.95})
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)


# ============================================================ 預覽
def rest(on):
    rig.ob.data.pose_position = 'REST' if on else 'POSE'


def visible(names):
    for o in MESH:
        o.hide_render = o.name not in names


ALL = ['M_Body', 'M_Head', 'M_Arms', 'M_Mic', 'M_MicGlow']
FPV = ['M_Arms', 'M_Mic', 'M_MicGlow']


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
        c = lambda y, pt, z, o: dict(yaw=y, pitch=pt, dist=3, target=(0, 0, z), ortho=o)
        sheet([(None, 0, c(y, pt, 1.65, 0.40)) for y, pt in ((0, 0), (35, 5), (90, 0), (180, 8))] + [('select', 0, c(0, 0, 1.55, 0.62)), ('select', 0, c(35, 5, 1.55, 0.62)), ('select', 0, c(-60, 5, 1.55, 0.62)), ('idle', 0, c(-30, 5, 1.15, 0.80))], 'face', 4)
    q = dict(yaw=38, pitch=10, dist=6.2, target=(0, 0, 0.93), lens=100)
    qs = dict(yaw=90, pitch=3, dist=6.2, target=(0, 0, 0.93), lens=100)
    qf = dict(yaw=-25, pitch=4, dist=6.2, target=(0, 0, 0.93), lens=100)
    if 'anims' in sets:
        res(250, 330)
        ql = dict(yaw=50, pitch=14, dist=7.8, target=(0, 0.5, 0.75), lens=95)
        sheet([('run', f, qs) for f in (0, 6, 12, 18)] + [('jump', 0, q), ('select', 0, qf), ('win', 0, qf), ('hit', 2, q)] + [('cast', f, qf) for f in (0, 1, 3, 5)] + [('aegis', f, qf) for f in (1, 4, 8, 11)]
              + [('finale', f, qf) for f in (2, 6, 9, 12, 20, 25)] + [('lose', f, ql) for f in (13, 39)], 'anims', 8)
    if 'fp' in sets:
        floor.hide_render = True
        res(400, 225)
        sheet([(c, f, None, FPV) for c, f in [('fp_idle', 0), ('fp_run', 0), ('fp_cast', 1), ('fp_cast', 3), ('fp_cast', 5), ('fp_aegis', 4), ('fp_aegis', 8), ('fp_finale', 6), ('fp_finale', 12), ('fp_finale', 20)]], 'fp', 5)
        floor.hide_render = False
    if 'check' in sets:
        check()


def check():
    """數值檢查：貼地、第一人稱近裁切、袖根入鏡、IK 誤差、sign/palm 位置"""
    ra = rk.co_array(OBS['M_Arms'])
    for n, s_, fn, st, lp in CLIPS:
        N = round(s_ * rk.FPS)
        lo, hi, near, shoulder = 9, -9, 9, 0
        MISS.clear()
        for fr in range(N + 1):
            fn(fr / N)
        for fr in range(N + 1):
            rig.show(n, fr)
            if n.startswith('fp_'):
                va = world_verts([OBS['M_Arms']])
                s = (np.stack([np.abs(ra[:, 0]), ra[:, 1], ra[:, 2]], 1) - S) @ AD
                o = va - np.array(EYE)
                d, x, y = -o[:, 1], -o[:, 0], o[:, 2]
                see = (d > 0.005) & (np.abs(x) < d * 1.0264) & (np.abs(y) < d * 0.5774)
                near = min(near, d[see].min() if see.any() else 9)
                shoulder += int((see & (s < 0.05)).sum())
            else:
                z = world_verts(MESH[:3])[NOTAIL, 2]
                lo, hi = min(lo, z.min()), max(z.min(), hi)
        print('CHECK', n, f'near={near:.3f} shoulder_in_view={shoulder}' if n.startswith('fp_') else f'minz={lo:.3f}..{hi:.3f}', f'手腕誤差 {max(MISS) * 1000:.1f} mm')


if MODE == 'preview':
    previews(ARGS[1], (ARGS[2] if len(ARGS) > 2 else 'views,face,anims,fp,check').split(','))
