"""Faker（不死大魔王，識別字 faker）：做法與骨架沿用 jiyue.py，同人用途，只留在本機
用法:
  blender -b -P blender/faker.py -- export                   建模、烘動畫、輸出 GLB 與 .blend
  blender -b -P blender/faker.py -- preview <目錄> [集合]     只算預覽圖（views face anims fp check）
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
from rigkit import R, Rig, frame_from, keys, lerp, smoothstep, srgb

ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'assets', 'faker.glb')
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


SKIN = (242, 204, 178)
SKIN_D = (208, 156, 130)
HAIR_D = (17, 16, 19)
HAIR_L = (66, 62, 70)
FADE = (26, 23, 25)
JKT = (46, 45, 50)
JKT_D = (34, 33, 38)
RIB = (36, 35, 40)
RED = (206, 34, 46)
GOLD = (222, 172, 84)
GOLD_D = (170, 122, 52)
WHITE = (236, 236, 238)
PANTS = (42, 42, 47)
SHOE = (38, 38, 43)
METAL = (58, 54, 60)


FONTS = {}


def text2d(body, font, width, height, spacing=1.0):
    """文字 -> 置中的 2D 三角網（寬高直接指定）"""
    path = 'C:/Windows/Fonts/' + font
    if font not in FONTS:
        FONTS[font] = bpy.data.fonts.load(path)
    cu = bpy.data.curves.new('_t', 'FONT')
    cu.body = body
    cu.font = FONTS[font]
    cu.resolution_u = 1 if len(body) > 8 else 2
    cu.space_character = spacing
    ob = bpy.data.objects.new('_t', cu)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    V = np.array([v.co[:2] for v in me.vertices])
    F = [tuple(p.vertices) for p in me.polygons]
    bpy.data.objects.remove(ob)
    lo, hi = V.min(0), V.max(0)
    V = (V - (lo + hi) / 2) / (hi - lo) * (width, height)
    return V, F


FRONT, BACK = (0, 1, 0), (0, -1, 0)


# 隊徽與星星：2D 多邊形（右, 上），高度約 1
def crest(s):
    P = [[(-1.30, .50), (.42, .50), (.32, .24), (-1.02, .24)], [(-.92, .14), (-.20, .14), (-.28, -.08), (-.66, -.08)], [(-.56, -.18), (-.32, -.18), (-.40, -.36), (-.30, -.36)][:3],
         [(-.10, .24), (.18, .24), (-.12, -.50), (-.38, -.50)], [(.62, .50), (.98, .50), (.58, -.50), (.28, -.50), (.54, .20), (.36, .20)]]
    return [[(x * s, y * s) for x, y in p] for p in P]


def star(cx, cy, r):
    c = [(cx + (r if i % 2 == 0 else r * .45) * math.sin(i * math.pi / 5), cy + (r if i % 2 == 0 else r * .45) * math.cos(i * math.pi / 5)) for i in range(10)]
    return [c[i] for i in range(10)]


def stamp(b, tree, polys, d, org, col, weight, right=(1, 0, 0), off=0.0036):
    for q in polys:
        tri = len(q) == 10                                                 # 星形由中心切成三角扇，避免凹多邊形切壞
        fs = [(i, (i + 1) % 10, 10) for i in range(10)] if tri else [tuple(range(len(q)))]
        q = list(q) + [tuple(np.mean(q, axis=0))] if tri else q
        b.add(decal(tree, q, fs, d, off, 0.03, 0.03, right=right, org=org), col, weight, fix=False, ao=0.25)


# ============================================================ F_Body：冠軍外套
body = Build('F_Body')
N_T = 24
#         z      半寬    前     後
TORSO = [(0.900, 0.166, 0.110, 0.122), (0.886, 0.180, 0.123, 0.136), (0.902, 0.184, 0.127, 0.140), (0.910, 0.1850, 0.1280, 0.1410), (0.920, 0.1850, 0.1280, 0.1410), (0.927, 0.1850, 0.1280, 0.1410), (0.944, 0.184, 0.127, 0.140),
         (0.952, 0.193, 0.139, 0.147), (0.985, 0.198, 0.144, 0.149), (1.045, 0.191, 0.142, 0.144), (1.110, 0.187, 0.139, 0.138), (1.180, 0.187, 0.139, 0.135), (1.250, 0.191, 0.141, 0.134), (1.320, 0.195, 0.137, 0.133),
         (1.380, 0.194, 0.121, 0.128), (1.422, 0.190, 0.104, 0.118), (1.450, 0.168, 0.089, 0.105), (1.468, 0.116, 0.076, 0.092), (1.480, 0.090, 0.073, 0.083),
         (1.488, 0.083, 0.073, 0.080), (1.496, 0.080, 0.072, 0.078), (1.504, 0.078, 0.071, 0.076), (1.512, 0.076, 0.069, 0.074), (1.513, 0.066, 0.058, 0.064), (1.470, 0.060, 0.048, 0.058)]
trs = []
for i, (z, hw, yf, yb) in enumerate(TORSO):
    q = sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.3, 0, yb)
    a = 2 * np.pi * np.arange(N_T) / N_T - np.pi / 2
    if 7 < i < 14:                                                      # 布料摺痕
        q[:, :2] *= (1 + 0.018 * np.cos(3 * a) * math.cos(i * 1.9) + 0.014 * np.cos(5 * a) * math.sin(i * 2.3))[:, None]
    if 18 < i < 24:                                                     # 立領前低後高
        q[:, 2] += -0.012 * np.cos(a) * -1 * -1
    trs.append(q)
TV, TF = tri_sym(*loft(trs))
HEMC = {2: RIB, 3: RED, 4: GOLD, 5: RIB, 6: RIB, 18: RIB, 19: RED, 20: GOLD, 21: RIB, 22: RIB}
body.add((TV, TF), lambda i, c: HEMC.get(i // (N_T * 2), RIB if i // (N_T * 2) < 2 else RED if i // (N_T * 2) >= 23 else JKT), w_torso, ao=0.85)
TT = bvh_of((TV, TF))
# 拉鍊、口袋、縫線
body.add(ribbon(TT, [(0, 0, 1.490), (0, 0, 0.892)], FRONT, 0.0105, 0.0040, 0.04), GOLD_D, w_torso, fix=False, ao=0.4)
h, n = cast(TT, (0, -0.6, 1.455), FRONT)
body.add(box(np.array(h) + (0, -0.006, -0.010), (0.010, 0.006, 0.030), 0.002), GOLD, w_torso, ao=0.2)
body.add(ribbon(TT, [(0.142, 0, 1.105), (0.118, 0, 0.972)], FRONT, 0.0125, 0.0045, 0.03), RED, w_torso, mirror=True, fix=False, ao=0.3)
body.add(ribbon(TT, [(0.066, 0, 1.462), (0.176, 0, 1.300)], FRONT, 0.0050, 0.0030, 0.03), JKT_D, w_torso, mirror=True, fix=False)
body.add(ribbon(TT, [(-0.165, 0, 1.225), (0, 0, 1.240), (0.165, 0, 1.225)], BACK, 0.0050, 0.0030, 0.05), JKT_D, w_torso, fix=False)
# 左胸五星隊徽、背面隊徽與名字
stamp(body, TT, crest(0.043), FRONT, (0.092, 0, 1.262), RED, w_torso)
stamp(body, TT, [star((i - 2) * 0.0185, 0, 0.0085) for i in range(5)], FRONT, (0.092, 0, 1.302), GOLD, w_torso, off=0.0068)
stamp(body, TT, crest(0.036), BACK, (0, 0, 1.410), RED, w_torso, right=(-1, 0, 0))
V2, F2 = text2d('FAKER', 'arialbd.ttf', 0.225, 0.053, 1.04)
body.add(decal(TT, V2, F2, BACK, 0.0042, 0.024, 0.045, right=(-1, 0, 0), org=(0, 0, 1.325)), WHITE, w_torso, fix=False, ao=0.25)
# 脖子、骨盆
NECK = [(1.420, 0.020, 0.054), (1.465, 0.017, 0.052), (1.490, 0.012, 0.050), (1.530, 0.006, 0.049), (1.570, 0.0, 0.050)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.02, 12, 2.1) for z, y, r in NECK]), SKIN, w_neck, ao=0.8)
PELV = [(1.00, 0.140, 0.094, 0.104), (0.950, 0.154, 0.099, 0.112), (0.900, 0.150, 0.088, 0.112), (0.855, 0.128, 0.076, 0.104), (0.820, 0.080, 0.068, 0.086), (0.802, 0.036, 0.042, 0.052)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 16, 2.4, 0, yb) for z, hw, yf, yb in PELV]), PANTS, w_pelvis, ao=0.3)
# 縮口運動長褲
N_L = 14
LEG = [(0.975, 0.060, 0.080), (0.935, 0.071, 0.093), (0.880, 0.080, 0.101), (0.810, 0.086, 0.100), (0.735, 0.083, 0.095), (0.660, 0.079, 0.089),
       (0.595, 0.075, 0.084), (0.545, 0.073, 0.082), (0.500, 0.072, 0.081), (0.450, 0.070, 0.079), (0.390, 0.069, 0.078), (0.330, 0.067, 0.076),
       (0.270, 0.064, 0.072), (0.215, 0.061, 0.068), (0.180, 0.056, 0.063), (0.170, 0.047, 0.054), (0.138, 0.045, 0.052)]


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


LV, LF = tri_sym(*loft(leg_rings()))
body.add((LV, LF), PANTS, w_leg, mirror=True, ao=0.6)
LT = bvh_of((LV, LF))
stamp(body, LT, crest(0.024), FRONT, (0.128, 0, 0.800), RED, w_leg)
stamp(body, LT, [star((i - 2) * 0.0105, 0, 0.0050) for i in range(5)], FRONT, (0.126, 0, 0.823), GOLD, w_leg)
SOCK = [(0.085, 0.034, 0.040), (0.120, 0.036, 0.042), (0.160, 0.039, 0.045)]
body.add(loft([sring(leg_c(z), (1, 0, 0), (0, -1, 0), rx, ry, 12) for z, rx, ry in SOCK]), WHITE, w_leg, mirror=True)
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


SHV, SHF = shoe()
body.add((SHV, SHF), lambda i, c: RED if c[1] > 0.045 else SHOE, 'foot_L', mirror=True)
body.add(sole(), lambda i, c: WHITE if len(np.atleast_1d(c)) and c[2] > 0.010 else RED, 'foot_L', mirror=True, ao=0.5)
SHT = bvh_of((SHV, SHF))
OUTF = Vector(foot([(1, 0, 0)])[0] - foot([(0, 0, 0)])[0])
for sg in (1, -1):                                                     # 鞋側金色斜線
    for y0, y1 in ((0.020, -0.030), (-0.012, -0.062)):
        a, b_ = foot([(sg * 0.06, y0, 0.046), (sg * 0.06, y1, 0.082)])
        body.add(ribbon(SHT, [a, b_], -OUTF * sg, 0.0075, 0.0030, 0.02), GOLD, 'foot_L', mirror=True, fix=False, ao=0.2)
for y in (-0.040, -0.062, -0.084):                                     # 鞋帶
    a, b_ = foot([(-0.018, y, 0.20), (0.018, y, 0.20)])
    body.add(ribbon(SHT, [a, b_], (0, 0, -1), 0.0070, 0.0030, 0.02), WHITE, 'foot_L', mirror=True, fix=False, ao=0.2)

# ============================================================ F_Arms：長袖與手
arms_b = Build('F_Arms')


def arm_ring(s, r, n=14, flat=1.0, p=2.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n, p)


SLV = [(-0.064, 0.016), (-0.050, 0.030), (-0.024, 0.044), (0.015, 0.053), (0.070, 0.059), (0.140, 0.061), (0.200, 0.062), (0.245, 0.0610), (0.270, 0.0600), (0.290, 0.0600), (0.315, 0.0600),
       (0.360, 0.0600), (0.410, 0.0585), (0.455, 0.0560), (0.485, 0.0530), (0.496, 0.0430), (0.506, 0.0415), (0.511, 0.0412), (0.518, 0.0410), (0.523, 0.0408), (0.546, 0.0395), (0.548, 0.0330), (0.520, 0.0300)]
N_A = 14
sv = []
for i, (s, r) in enumerate(SLV):
    q = arm_ring(s, r, N_A)
    if 3 < i < 14:
        a = 2 * np.pi * np.arange(N_A) / N_A
        c = S + AD * s
        q = c + (q - c) * (1 + 0.030 * np.sin(3 * a + i * 2) + 0.018 * np.sin(2 * a - i * 1.7))[:, None]
    sv.append(q)
CUFF = {15: RIB, 16: RED, 17: GOLD, 18: RIB, 19: RIB, 20: RIB}
arms_b.add(tri_sym(*loft(sv)), lambda i, c: CUFF.get(i // (N_A * 2), JKT_D if i // (N_A * 2) > 20 else JKT), w_arm, mirror=True, ao=0.8)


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


# ============================================================ F_Head
head = Build('F_Head')
CHIN = 1.492                                                  # 頭部以局部高度建模，再縮放搬到定位
H_SC = np.array([0.965, 0.970, 0.96])


def head_xf(V):
    V = np.array(V, float)
    V[..., 2] = np.where(V[..., 2] < 1.60, 1.60 - (1.60 - V[..., 2]) * 0.95, V[..., 2])      # 下半臉略短
    return (V - (0, 0, CHIN)) * H_SC + (0, 0, 1.524)


head.xf = head_xf
N_H = 26
#        z      半寬    前      後     指數
HEAD = [(1.490, 0.022, 0.088, -0.050, 2.0), (1.495, 0.038, 0.1015, -0.032, 2.1), (1.508, 0.0530, 0.1070, -0.010, 2.2), (1.522, 0.0640, 0.1075, 0.016, 2.25),
        (1.538, 0.0725, 0.1065, 0.044, 2.3), (1.555, 0.0790, 0.1070, 0.066, 2.3), (1.580, 0.0850, 0.1055, 0.088, 2.3), (1.608, 0.0885, 0.1035, 0.100, 2.3),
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
nV, nF, nC = ak.nose(FT, cast, face_to, SKIN)
head.add((nV, nF), None, 'head', fix=False, vcol=nC, ao=0.35)


def fdecal(pts, off, col, mirror=False, b=head):
    b.add(decal(FT, pts, [tuple(range(len(pts)))], FRONT, off, 0.02, 0.02), col, 'head', mirror=mirror, fix=False, ao=0.3)


def circ(cx, cz, rx, rz, n, top=9.0):
    return [(cx + rx * math.cos(a), cz + min(top, rz * math.sin(a))) for a in np.linspace(0, 2 * math.pi, n + 1)[:-1]]


EX, EZ = 0.0375, 1.6335
fdecal([(EX + x, EZ + z) for x, z in ((-0.0170, -0.0034), (-0.010, 0.0020), (0.000, 0.0040), (0.010, 0.0040), (0.0185, 0.0014), (0.011, -0.0034), (0.000, -0.0046), (-0.011, -0.0046))], 0.0010, (240, 236, 232), True)
fdecal(circ(EX + 0.0004, EZ - 0.0002, 0.0062, 0.0062, 14, 0.0036), 0.0016, (40, 26, 22), True)
fdecal(circ(EX + 0.0004, EZ - 0.0004, 0.0030, 0.0030, 10), 0.0020, (12, 9, 10), True)
for sx in (1, -1):
    fdecal(circ(sx * EX - 0.0016, EZ + 0.0014, 0.0014, 0.0014, 6), 0.0026, (255, 255, 255))
head.add(ribbon(FT, [(EX - 0.0190, 0, EZ - 0.0042), (EX - 0.011, 0, EZ + 0.0024), (EX + 0.000, 0, EZ + 0.0047), (EX + 0.011, 0, EZ + 0.0046), (EX + 0.0210, 0, EZ + 0.0012)], FRONT, lambda t: 0.0016 + 0.0018 * math.sin(math.pi * min(1, t * 0.9)), 0.0022, 0.010, False),
         (30, 23, 23), 'head', mirror=True, fix=False, ao=0.3)
head.add(ribbon(FT, [(EX - 0.013, 0, EZ + 0.0080), (EX + 0.000, 0, EZ + 0.0102), (EX + 0.014, 0, EZ + 0.0086)], FRONT, 0.0011, 0.0018, 0.010, False), (206, 160, 138), 'head', mirror=True, fix=False, ao=0.3)     # 眼窩摺線
head.add(ribbon(FT, [(EX - 0.0180, 0, 1.6585), (EX - 0.004, 0, 1.6625), (EX + 0.010, 0, 1.6630), (EX + 0.026, 0, 1.6575)], FRONT, lambda t: 0.0074 - 0.0044 * t ** 2, 0.0022, 0.012, False), (32, 26, 27), 'head', mirror=True, fix=False, ao=0.3)
# 嘴唇：上唇有唇峰、下唇較厚
UL = [(-0.0205, 1.5462), (-0.0120, 1.5506), (-0.0045, 1.5532), (0.0, 1.5520), (0.0045, 1.5532), (0.0120, 1.5506), (0.0205, 1.5462), (0.010, 1.5458), (0.0, 1.5464), (-0.010, 1.5458)]
LL = [(-0.0205, 1.5462), (-0.010, 1.5458), (0.0, 1.5464), (0.010, 1.5458), (0.0205, 1.5462), (0.0140, 1.5402), (0.0060, 1.5374), (-0.0060, 1.5374), (-0.0140, 1.5402)]
fdecal(UL, 0.0016, (206, 124, 114))
fdecal(LL, 0.0024, (224, 146, 134))
head.add(ribbon(FT, [(-0.0225, 0, 1.5464), (-0.010, 0, 1.5458), (0, 0, 1.5464), (0.010, 0, 1.5458), (0.0225, 0, 1.5464)], FRONT, 0.0015, 0.0030, 0.010, False), (134, 70, 66), 'head', fix=False, ao=0.3)

# 細圓金屬框眼鏡
GX, GZ, GY = 0.0388, 1.6310, -0.1235


def rim(n=28, r=0.0282, t=0.00115):
    rs = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c = np.array([GX + r * math.cos(a), GY + 3.2 * max(0, GX + r * math.cos(a) - 0.02) ** 2, GZ + r * 0.96 * math.sin(a)])
        o = np.array([math.cos(a), 0, math.sin(a)])
        rs += [c + o * t, c + (0, -t, 0), c - o * t, c + (0, t, 0)]
    F = [(i * 4 + j, i * 4 + (j + 1) % 4, ((i + 1) % n) * 4 + (j + 1) % 4, ((i + 1) % n) * 4 + j) for i in range(n) for j in range(4)]
    return np.array(rs), F


head.add(rim(), METAL, 'head', mirror=True, ao=0.1)
head.add(tube([(-0.0112, GY, 1.6370), (-0.004, GY - 0.003, 1.6405), (0.004, GY - 0.003, 1.6405), (0.0112, GY, 1.6370)], 0.0013, 4), METAL, 'head', ao=0.1)
head.add(tube([(0.0664, GY + 0.0070, 1.6370), (0.0820, -0.098, 1.6390), (0.0965, -0.055, 1.6400), (0.0995, 0.004, 1.6390), (0.0975, 0.022, 1.6300)], 0.0015, 4, flat=1.6), METAL, 'head', mirror=True, ao=0.1)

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

# ------------------------------------------------------------ 頭髮：黑褐色順毛瀏海
N_R = 32
HL = np.array([(0, 1.682), (22, 1.680), (38, 1.676), (50, 1.668), (62, 1.650), (74, 1.622), (84, 1.612), (91, 1.622), (104, 1.628), (117, 1.608), (130, 1.578), (150, 1.560), (180, 1.553)])
HAIR_P = np.array([(1.545, 0.072, 0.100, 0.078), (1.575, 0.089, 0.106, 0.106), (1.61, 0.0995, 0.111, 0.122), (1.65, 0.1050, 0.114, 0.131), (1.682, 0.1075, 0.117, 0.135),
                   (1.704, 0.1065, 0.118, 0.133), (1.724, 0.1000, 0.112, 0.125), (1.742, 0.0870, 0.099, 0.108), (1.757, 0.0680, 0.078, 0.085), (1.768, 0.0420, 0.048, 0.053)])


def hair_pt(z, a, grow=0.0):
    t = np.clip((z - 1.676) / 0.106, 0, 0.995)                       # 頭頂用圓弧收起來
    k_ = (1 - t ** 2.15) ** (1 / 2.15)
    hw, yf, yb = [np.interp(min(z, 1.676), HAIR_P[:, 0], HAIR_P[:, k]) * k_ + grow for k in (1, 2, 3)]
    p = 2.45 - 0.35 * t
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
for z, k in ((1.724, 0.3), (1.738, 0.32), (1.751, 0.3), (1.763, 0.28), (1.772, 0.25), (1.779, 0.2)):
    rows_h.append(np.array([hair_pt(z, a) for a in cols_a]))
    vc_h += [mixc(k)] * N_R
HRV, HRF = loft(rows_h, cap0=False, cap1=False)
top_i = len(HRV)
HRV = np.concatenate([HRV, [(0.0, 0.0, 1.782)]])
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
    q = np.array([x, y, 1.650 + math.sqrt(max(0.0004, 0.0165 - x * x - y * y))])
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


# 頂旋往外的髮束：後腦、兩側、瀏海（瀏海最後蓋上，髮尾壓到眉上）
CR = np.array([0.008, 0.030])


def strand(deg, z_end, w, tone, off=0.004, lean=0.0, tip=0.0025):
    a = math.radians(deg)
    d = np.array([math.sin(a), -math.cos(a)])
    p1, p2 = CR + d * 0.030, CR + d * 0.066
    zs = np.linspace(1.716, z_end, 4)
    pts = [onhair(CR[0] + d[0] * 0.008, CR[1] + d[1] * 0.008, 0.001), onhair(*p1, 0.004), onhair(*p2, 0.005)]
    pts += [wrap(deg + lean * k / 3, z, o) for k, (z, o) in enumerate(zip(zs, (off + 0.002, off + 0.004, off + 0.004, tip)))]
    lock([np.array(q) for q in pts], (w * 0.45, w * 0.85, w, w * 1.05, w, w * 0.8, w * 0.22), tone, 0.34)


def bang(deg, z_end, w, tone, off, lean, tip=0.0010, lift=0.0):
    """瀏海：離開頭皮後順著弧線落到眉前，不貼著髮際線折進去"""
    pts, zs = [onhair(CR[0], CR[1] - 0.008, 0.001)], (1.772, 1.752, 1.728, 1.704, 1.684, 1.668, z_end)
    for i, z in enumerate(zs):
        k = max(0, i - 2) / (len(zs) - 3)
        a = math.radians(deg * (0.62 + 0.38 * min(1, i / 3)) + lean * k)
        h = hair_pt(min(z, 1.779), a)
        if z < 1.704:                                              # 髮際以下：由髮面弧到臉前
            top = hair_pt(1.700, a)
            fc = wrap(math.degrees(a), z_end, 0.0065 + off, FT)
            u = (1.704 - z) / (1.704 - z_end)
            h = np.array([*(top[:2] * (1 - u ** 1.5) + fc[:2] * u ** 1.5), z])
        d = np.array([h[0], h[1], 0.0])
        d /= max(1e-6, np.linalg.norm(d))
        pts.append(h + d * (0.0012 + off + lift * math.sin(math.pi * min(1, i / 5))))
    lock([np.array(q) for q in pts], (w * 0.30, w * 0.55, w * 0.8, w, w * 1.02, w * 0.95, w * 0.72, tip), tone, 0.26)


rs_ = np.random.RandomState(7)
for i, dg in enumerate(range(96, 265, 14)):                       # 後腦：長短交錯的髮束
    strand(dg, 1.562 + 0.012 * (i % 2) + (0.030 if abs(dg - 180) > 60 else 0), 0.0165, (0.30, 0.80, 0.18, 0.55)[i % 4], 0.004, 4 * (-1) ** i, 0.0015)
for sg in (1, -1):                                                 # 兩側：蓋到耳朵上緣
    for dg, z, w, tn in ((86, 1.612, 0.0170, 0.30), (75, 1.600, 0.0165, 0.55), (65, 1.612, 0.0155, 0.25), (56, 1.622, 0.0150, 0.60)):
        strand(sg * dg, z, w, tn, 0.003, sg * 3, 0.0015)
# 瀏海：兩層細碎髮尾，底層寬、上層細，從頂旋順下來蓋過眉毛
for i, (dg, z, ln) in enumerate(((-48, 1.636, -4), (48, 1.634, 4), (-38, 1.646, -3), (38, 1.644, 4), (-28, 1.651, -4), (28, 1.648, 5), (-18, 1.655, 3), (18, 1.652, 5), (-9, 1.650, 4), (1, 1.656, 4), (10, 1.654, 4))):
    bang(dg, z - 0.002, 0.0125, (0.42, 0.22, 0.55, 0.30)[i % 4], 0.0, ln)
for i, dg in enumerate((-43, -33, -23, -13, -4, 6, 14, 23, 33, 43)):
    bang(dg, 1.641 + 0.011 * rs_.rand() - 0.008 * (abs(dg) > 30), 0.0072, (0.95, 0.50, 0.75)[i % 3], 0.0028, (5, -3, 6, 3)[i % 4], 0.0007, 0.0015)
# 頭頂翹起來的幾根細髮
for x, y, dx, dy in ((0.018, -0.010, 0.030, -0.022), (-0.020, 0.004, -0.032, -0.010), (0.004, 0.044, 0.012, 0.034)):
    p0 = onhair(x, y, 0.001)
    lock([p0, p0 + (dx * 0.5, dy * 0.5, 0.0075), p0 + (dx, dy, 0.0050)], (0.0045, 0.0034, 0.0007), 0.75, 0.45)

# ------------------------------------------------------------ 建立物件、AO
mat = rk.material('FakerMat', rough=0.70, vcol=True)
OBS = {}
for b, ang in ((body, 42), (head, 44), (arms_b, 50)):
    OBS[b.name] = b.finish(mat, ang)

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
MESH = [OBS[n] for n in ('F_Body', 'F_Head', 'F_Arms')]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, sum(TRIS.values()))

# ============================================================ 骨架
PALM_P = (0.066, 0.0, 0.075)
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
bones += [('palm', f(hand_pt(*PALM_P)), f(hand_pt(PALM_P[0], 0, PALM_P[2] + 0.06)), 'hand_R')]
rig = Rig('FakerRig', bones)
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
    pass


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
def mir(t):
    m = lambda v: V3(-v.x, v.y, v.z)
    return tuple(m(v) if isinstance(v, Vector) else v for v in t)


SIDE_R = mir(SIDE_L)


CLASP_L, CLASP_R = SIDE_L, SIDE_R                                      # 沿用的動作以自然垂手收尾
FG_SHH = (0, 3, 84, 98, 46, 26, 40, 82, 98, 0, 0)
FG_PUSH = (0, 4, 5, 8, -6, -10, 4, 0, 5, 3, 0)
# 「噓」：食指垂直輕抵嘴唇（頭部座標）
SHH = (V3(0.004, -0.156, 1.408), V3(0.02, 0.05, 1), V3(0.93, 0.36, 0), V3(-0.75, -0.25, -1), FG_SHH)
WALL_IN = (V3(-0.095, -0.215, 1.250), V3(0.15, -0.35, 0.92), V3(0.25, -0.92, -0.30), V3(-0.8, 0.3, -0.7), FG_CLAW)
WALL_OUT = (V3(-0.125, -0.490, 1.375), V3(0.05, -0.10, 1), V3(0.0, -1, -0.08), V3(-0.9, 0.1, -0.7), FG_PUSH)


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


def shh_pose(p, k=1.0, base=None):
    base = base or glob(p, SIDE_R)
    D = p.D('head')
    r = D.to_3x3()
    q = (D @ SHH[0], r @ SHH[1], r @ SHH[2], r @ SHH[3], SHH[4])
    mid = (base[0].lerp(q[0], 0.5) + V3(-0.04, -0.12, -0.02),) + blend(base, q, 0.6)[1:]
    put(p, '_R', blend(base, mid, k * 2) if k < 0.5 else blend(mid, q, k * 2 - 1), bone=None)


def select(t):
    p = rig.pose()
    stance(p, t, 2)
    shh_pose(p)
    put(p, '_L', SIDE_L)
    return p


def win(t):
    p = rig.pose()
    stance(p, t, 7)
    shh_pose(p)
    put(p, '_L', SIDE_L)
    return p


def taunt(t):
    s = t * 1.3
    p = rig.pose()
    k = keys(s, (0, 0), (0.24, 1), (1.02, 1), (1.3, 0))
    p.rot('root')
    torso(p, (0, 0, 3 * k), (0, 0, -0.004), (1 * k, 0, 2 * k), (0, 0, 3 * k), (2 * k, 0, 0), (1 + 3 * k, 0, 4 * k * math.sin(s * 2.4)), (0, 0, 0), (0, 0, 0.004 * k))
    legs(p, (0.006, 0, 0), (-0.006, 0, 0), yaw=(3, 3))
    shh_pose(p, k)
    put(p, '_L', SIDE_L)
    return p


def cast_(t):
    """右手前揮，0.08 秒到位"""
    s = t * 0.32
    p = rig.pose()
    k = keys(s, (0, 0.35), (0.075, 1), (0.16, 0.9), (0.32, 0))
    rec = keys(s, (0.07, 0), (0.11, 1), (0.20, 0.2), (0.32, 0))
    p.rot('root')
    strike(p, 0.6 * k, -1, 0.6)
    a = glob(p, SIDE_R)
    put(p, '_R', seq(s, (0, blend(a, glob(p, CHAMBER), 0.75)), (0.075, PALM_FWD), (0.17, shift(PALM_FWD, 0, 0.04 * rec, 0.025 * rec)), (0.32, a)), bone=None)
    put(p, '_L', SIDE_L)
    return p


def wall(t):
    """0-0.26 噓；0.42 雙掌前推；之後收手"""
    s = t * 0.95
    p = rig.pose()
    f = keys(s, (0.28, 0), (0.42, 1), (0.68, 0.95), (0.95, 0))
    g = keys(s, (0.18, 0), (0.33, 1), (0.42, 0))
    p.rot('root')
    torso(p, (5 * f, 0, 0), (0, -0.055 * f + 0.02 * g, -0.004 - 0.045 * f - 0.02 * g), (6 * f - 5 * g, 0, 0), (4 * f - 4 * g, 0, 0), (0, 0, 0), (1 - 6 * f + 3 * g, 0, 0), (0, -0.030 * f, 0.004 * f), (0, -0.030 * f, 0.004 * f))
    legs(p, (0.006, -0.190 * f, 0), (-0.006, 0.170 * f, 0), (0, 18 * f), (3, 3 + 14 * f), 0.2)
    if s < 0.22:
        shh_pose(p, keys(s, (0, 0.1), (0.13, 1), (0.22, 1)))
    else:
        D = p.D('head')
        r = D.to_3x3()
        q = (D @ SHH[0], r @ SHH[1], r @ SHH[2], r @ SHH[3], SHH[4])
        put(p, '_R', seq(s, (0.22, q), (0.33, glob(p, WALL_IN)), (0.42, WALL_OUT), (0.68, WALL_OUT), (0.95, glob(p, SIDE_R))), bone=None)
    put(p, '_L', seq(s, (0, glob(p, SIDE_L)), (0.12, glob(p, SIDE_L)), (0.33, glob(p, mir(WALL_IN))), (0.42, mir(WALL_OUT)), (0.68, mir(WALL_OUT)), (0.95, glob(p, SIDE_L))), bone=None)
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


def fp_dash(t):
    p = rig.pose()
    fp_base(p)
    k = keys(t, (0, 0.2), (0.35, 1), (1, 0))
    for sd, sg in (('_R', 1), ('_L', -1)):
        fput(p, sd, blend(fp_rest(sg), fpt(sg, (0.235, -0.185, 0.340), (0.20, 0.40, 1), (-0.75, -0.40, 0.5), (0.8, -0.7, -0.1), FG_CLAW), k))
    return p


def fp_shh(sg=1):
    return fpt(sg, (0.095, -0.215, 0.400), (-0.10, 1, 0.12), (-0.86, 0.05, -0.50), (0.8, -0.8, 0), FG_SHH)


def fp_cast(t):
    s = t * 0.32
    p = rig.pose()
    fp_base(p)
    rec = keys(s, (0.07, 0), (0.11, 1), (0.20, 0.2), (0.32, 0))
    ch = fpt(1, (0.185, -0.190, 0.300), (-0.10, 0.75, 0.60), (-0.3, -0.5, 0.8), (0.8, -0.8, 0), FG_CLAW)
    pf = fpt(1, (0.135, -0.200, 0.460), (-0.12, 0.90, 0.42), (0, -0.40, 0.92), (0.8, -0.8, 0), FG_OPEN)
    fput(p, '_R', seq(s, (0, blend(fp_rest(1), ch, 0.75)), (0.075, pf), (0.17, shift(pf, 0, 0.035 * rec, 0.02 * rec)), (0.32, fp_rest(1))))
    fput(p, '_L', fp_rest(-1))
    return p


def fp_taunt(t):
    s = t * 1.3
    p = rig.pose()
    fp_base(p)
    fput(p, '_R', seq(s, (0, fp_rest(1)), (0.24, fp_shh()), (1.02, shift(fp_shh(), 0.004, 0, 0.004)), (1.3, fp_rest(1))))
    fput(p, '_L', seq(s, (0, fp_rest(-1)), (0.24, fp_low(-1)), (1.02, fp_low(-1)), (1.3, fp_rest(-1))))
    return p


def fp_wall(t):
    s = t * 0.95
    p = rig.pose()
    fp_base(p)
    for sd, sg in (('_R', 1), ('_L', -1)):
        ch = fpt(sg, (0.120, -0.200, 0.300), (-0.20, 0.90, 0.35), (-0.25, -0.35, 0.9), (0.8, -0.8, 0), FG_CLAW)
        out = fpt(sg, (0.130, -0.205, 0.480), (-0.06, 1, 0.12), (0, -0.12, 1), (0.8, -0.8, 0), FG_PUSH)
        st = fp_shh() if sg > 0 else fp_low(-1)
        fput(p, sd, seq(s, (0, fp_rest(sg)), (0.12, st), (0.22, st), (0.33, ch), (0.42, out), (0.68, shift(out, 0, 0.012, 0.004)), (0.95, fp_rest(sg))))
    return p


#        名稱       秒    函式    取樣 循環
CLIPS = [('idle', 2.4, idle, 4, True), ('select', 2.4, select, 4, True), ('win', 2.4, win, 4, True), ('taunt', 1.3, taunt, 1, False), ('run', 0.8, run, 1, True), ('jump', 1.2, jump, 3, True),
         ('cast', 0.32, cast_, 1, False), ('dash', 0.25, dash, 1, False), ('wall', 0.95, wall, 1, False), ('hit', 0.4, hit, 1, False), ('lose', 1.3, lose, 1, False),
         ('fp_idle', 2.4, fp_idle, 4, True), ('fp_run', 0.8, fp_run, 2, True), ('fp_cast', 0.32, fp_cast, 1, False), ('fp_dash', 0.25, fp_dash, 1, False), ('fp_taunt', 1.3, fp_taunt, 1, False), ('fp_wall', 0.95, fp_wall, 1, False)]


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
    exact_time(OUT, {'cast': 0.32, 'fp_cast': 0.32, 'dash': 0.25, 'fp_dash': 0.25})
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'assets', 'faker.blend'))


# ============================================================ 預覽
def rest(on):
    rig.ob.data.pose_position = 'REST' if on else 'POSE'


def visible(names):
    for o in MESH:
        o.hide_render = o.name not in names


ALL = ['F_Body', 'F_Head', 'F_Arms']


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
        sheet([(None, 0, c(y, pt, 1.65, 0.40)) for y, pt in ((0, 0), (35, 5), (90, 0), (180, 8))] + [('select', 0, c(0, 0, 1.55, 0.62)), ('select', 0, c(35, 5, 1.55, 0.62)), ('select', 0, c(-60, 5, 1.55, 0.62)), ('wall', 13, c(-35, 5, 1.35, 1.0))], 'face', 4)
    q = dict(yaw=38, pitch=10, dist=6.2, target=(0, 0, 0.93), lens=100)
    qs = dict(yaw=90, pitch=3, dist=6.2, target=(0, 0, 0.93), lens=100)
    qf = dict(yaw=-25, pitch=4, dist=6.2, target=(0, 0, 0.93), lens=100)
    if 'anims' in sets:
        res(250, 330)
        ql = dict(yaw=50, pitch=14, dist=7.8, target=(0, 0.5, 0.75), lens=95)
        sheet([('run', f, qs) for f in (0, 6, 12, 18)] + [('jump', 0, q), ('jump', 18, qs), ('win', 0, q), ('hit', 2, q)] + [('cast', f, qf) for f in (0, 2, 5, 8)] + [('dash', f, qs) for f in (1, 3)] + [('taunt', f, qf) for f in (4, 20)]
              + [('wall', f, qf) for f in (2, 5, 9, 13, 20, 25)] + [('lose', f, ql) for f in (13, 39)], 'anims', 8)
    if 'fp' in sets:
        floor.hide_render = True
        res(400, 225)
        sheet([(c, f, None, ['F_Arms']) for c, f in [('fp_idle', 0), ('fp_run', 0), ('fp_dash', 3), ('fp_cast', 0), ('fp_cast', 2), ('fp_cast', 5), ('fp_taunt', 10), ('fp_wall', 5), ('fp_wall', 10), ('fp_wall', 13)]], 'fp', 5)
        floor.hide_render = False
    if 'check' in sets:
        check()


def check():
    """數值檢查：貼地、第一人稱近裁切、袖根入鏡、IK 誤差、sign/palm 位置"""
    ra = rk.co_array(OBS['F_Arms'])
    for n, s_, fn, st, lp in CLIPS:
        N = round(s_ * rk.FPS)
        lo, hi, near, shoulder = 9, -9, 9, 0
        MISS.clear()
        for fr in range(N + 1):
            fn(fr / N)
        for fr in range(N + 1):
            rig.show(n, fr)
            if n.startswith('fp_'):
                va = world_verts([OBS['F_Arms']])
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
