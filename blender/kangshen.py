"""康神 ZMJJKK：分件截面放樣外殼 + 解析式權重 -> 骨架 -> 動畫 -> GLB
用法:
  blender -b -P blender/kangshen.py -- export                  建模、烘動畫、輸出 GLB 與 .blend
  blender -b -P blender/kangshen.py -- preview <目錄> <集合>    只算預覽圖，不寫入 assets
      集合: views anims1 anims2 fp face text gesture gun far check（可用逗號串接）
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
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

import rigkit as rk
from rigkit import R, Rig, ease, frame_from, keys, lerp, smoothstep, srgb

ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'assets', 'kangshen.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']
MODE = ARGS[0]

rk.clean()
rk.SCALED = {'hand_L', 'hand_R'}                             # 招牌手勢時手掌放大，遠處也看得清楚
GES_SCALE = 1.25

# ------------------------------------------------------------ 顏色（sRGB 0-255）
SKIN = (236, 188, 150)
SKIN_D = (205, 146, 112)
HAIR = (27, 26, 30)
FADE = (104, 82, 72)
JERSEY = (43, 42, 49)
PANEL = (74, 66, 80)
PANEL2 = (58, 56, 65)
COLLAR = (62, 60, 68)
RED = (205, 32, 44)
RED_D = (150, 24, 34)
TEXT = (222, 223, 228)
PANTS = (62, 64, 74)
PANTS_D = (47, 49, 57)
POCKET = (70, 72, 83)
GLOVE = (50, 50, 58)
GLOVE_L = (104, 106, 118)
GLOVE_P = (128, 130, 142)
SHOE = (40, 40, 45)
SOLE = (52, 52, 58)
PHONE = (50, 51, 57)
PHONE_L = (92, 94, 104)
GUN = (52, 54, 62)
GUN_D = (33, 34, 39)
GUN_L = (84, 87, 98)

# ------------------------------------------------------------ 關節位置（左側，公尺）
ARM_A = math.radians(43)
AD = np.array([math.sin(ARM_A), 0.0, -math.cos(ARM_A)])       # 手臂方向 = 手指方向
AN = np.array([-math.cos(ARM_A), 0.0, -math.sin(ARM_A)])      # 掌心法線
AT = np.array([0.0, -1.0, 0.0])                               # 拇指側
S = np.array([0.166, 0.012, 1.362])
L1, L2 = 0.275, 0.252
E = S + AD * L1
W = E + AD * L2
HIP = np.array([0.090, 0.008, 0.880])
KNEE = np.array([0.118, -0.004, 0.480])
ANK = np.array([0.145, 0.022, 0.105])
SPLAY = math.radians(12)
EYE = Vector((0, -0.130, 1.655))
# 手部座標 (u 指尖方向, v 拇指側, w 掌心方向)
KN_A, KN_B, J_A, J_B = 0.100, 0.095, 0.153, 0.141              # 指根、指中關節
TH1, TH2 = np.array([0.030, 0.036, 0.008]), np.array([0.060, 0.064, 0.018])
# 槍：rest 時就在瞄準位置，槍管朝 -Y。局部座標 (f 前, z 上)
GUN0 = Vector((-0.085, -0.325, 1.480))
BORE = 0.045
MUZ_F = 0.905
SCOPE_Z = 0.140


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


def inset(poly, d):
    P = np.asarray(poly, float)
    area = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
    sg = 1 if area > 0 else -1
    e0 = P - np.roll(P, 1, 0)
    e1 = np.roll(P, -1, 0) - P
    n0 = sg * np.stack([-e0[:, 1], e0[:, 0]], 1) / np.linalg.norm(e0, axis=1)[:, None]
    n1 = sg * np.stack([-e1[:, 1], e1[:, 0]], 1) / np.linalg.norm(e1, axis=1)[:, None]
    m = n0 + n1
    k = np.maximum(np.sum(m * n0, 1), 0.5)
    return P + m / k[:, None] * d


def plate(poly, x0, x1, bevel=0.004):
    """槍用：把 (f,z) 側面輪廓沿 X 擠出並倒角"""
    P = np.asarray(poly, float)
    Q = inset(P, bevel)
    mk = lambda A, x: np.stack([np.full(len(A), x), -A[:, 0], A[:, 1]], 1)
    if bevel <= 0:
        return loft([mk(P, x0), mk(P, x1)])
    return loft([mk(Q, x0), mk(P, x0 + bevel), mk(P, x1 - bevel), mk(Q, x1)])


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
    a = smoothstep(0.93, 1.10, z)
    b = smoothstep(1.12, 1.30, z)
    w = {'hips': 1 - a, 'spine': a * (1 - b), 'chest': a * b}
    cl = 0.75 * smoothstep(0.07, 0.165, np.abs(x)) * smoothstep(1.27, 1.40, z)
    th = 0.32 * (1 - smoothstep(0.83, 0.96, z)) * smoothstep(0.0, 0.10, np.abs(x))
    for sd, m in (('_L', x > 0), ('_R', x <= 0)):
        w = mix(w, {'clavicle' + sd: 1.0}, cl * m)
        w = mix(w, {'thigh' + sd: 1.0}, th * m)
    return w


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
    t = 1 - smoothstep(0.84, 0.93, z)
    k = 1 - smoothstep(0.415, 0.545, z)
    f = 1 - smoothstep(0.10, 0.145, z)
    return {'hips': 1 - t, 'thigh_L': t * (1 - k), 'shin_L': t * k * (1 - f), 'foot_L': t * k * f}


def w_pelvis(V):
    x, z = V[:, 0], V[:, 2]
    k = 0.6 * (1 - smoothstep(0.77, 0.90, z)) * smoothstep(0.0, 0.10, np.abs(x))
    return {'hips': 1 - k, 'thigh_L': k * (x > 0), 'thigh_R': k * (x <= 0)}


def w_neck(V):
    z = V[:, 2]
    a = smoothstep(1.445, 1.485, z)
    b = smoothstep(1.50, 1.55, z)
    return {'chest': 1 - a, 'neck': a * (1 - b), 'head': a * b}


# ============================================================ K_Body
body = Build('K_Body')
N_T = 28
#         z      半寬    前     後    收領下沉
TORSO = [(0.880, 0.170, 0.112, 0.120, 0), (0.846, 0.181, 0.121, 0.130, 0), (0.842, 0.189, 0.129, 0.137, 0),
         (0.862, 0.190, 0.130, 0.138, 0), (0.92, 0.184, 0.127, 0.133, 0), (0.985, 0.176, 0.121, 0.124, 0),
         (1.05, 0.170, 0.117, 0.116, 0), (1.11, 0.169, 0.118, 0.113, 0), (1.17, 0.173, 0.123, 0.115, 0),
         (1.23, 0.179, 0.129, 0.119, 0), (1.29, 0.183, 0.131, 0.122, 0), (1.34, 0.181, 0.126, 0.122, 0),
         (1.382, 0.168, 0.112, 0.116, 0), (1.416, 0.148, 0.094, 0.105, 0.002), (1.444, 0.114, 0.077, 0.092, 0.006),
         (1.465, 0.082, 0.063, 0.081, 0.013), (1.483, 0.071, 0.058, 0.074, 0.017), (1.483, 0.063, 0.051, 0.066, 0.017),
         (1.455, 0.058, 0.046, 0.060, 0.012)]


def torso_rings():
    rs = []
    for i, (z, hw, yf, yb, dip) in enumerate(TORSO):
        r = sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, N_T, 2.35, 0, yb)
        a = 2 * np.pi * np.arange(N_T) / N_T
        front = np.clip(np.sin(a), 0, 1)
        r[:, 2] -= dip * front ** 2 * 1.4
        if 3 < i < 9:                                    # 腰部衣摺
            fr = a - np.pi / 2                           # 左右對稱
            amp = 0.0040 * np.cos(3 * fr + 0.0) * math.cos(i * 1.9) + 0.0030 * np.cos(5 * fr) * math.sin(i * 2.3)
            r[:, :2] *= (1 + amp / 0.14)[:, None]
        rs.append(r)
    return rs


TV, TF = tri_sym(*loft(torso_rings()))
_hz, _hw = [r[0] for r in TORSO[3:13]], [r[1] for r in TORSO[3:13]]


def torso_col(i, c):
    if i < N_T * 2:
        return PANTS_D
    if 30 <= i // N_T < 36:
        return COLLAR
    return PANEL2 if 0.862 < c[2] < 1.29 and abs(c[0]) > 0.90 * np.interp(c[2], _hz, _hw) else JERSEY


body.add((TV, TF), torso_col, w_torso)
TT = bvh_of((TV, TF))

FRONT, BACK = (0, 1, 0), (0, -1, 0)


def poly(tree, pts, d, off, right, color, w, b=body, mirror=False, **k):
    b.add(decal(tree, pts, [tuple(range(len(pts)))], d, off, right=right, **k), color, w, mirror=mirror, fix=False)


for d, y in ((FRONT, -1), (BACK, 1)):
    # 側邊紫灰色塊
    poly(TT, [(0.158, 1.288), (0.150, 1.262), (0.106, 1.098), (0.139, 1.040), (0.110, 0.866), (0.160, 0.866), (0.153, 1.05)],
         d, 0.0021, (1, 0, 0), PANEL2, w_torso, mirror=True, sx=0.0125, sz=0.045)
    poly(TT, [(0.150, 1.262), (0.106, 1.098), (0.100, 1.13), (0.138, 1.272)], d, 0.0027, (1, 0, 0), PANEL, w_torso, mirror=True)
    # 腰部轉折紅線
    body.add(ribbon(TT, [(0.155, 0, 1.265), (0.103, 0, 1.097), (0.140, 0, 1.040), (0.108, 0, 0.850)], d, 0.0118, 0.0040), RED, w_torso,
             mirror=True, fix=False)
    body.add(ribbon(TT, [(0.104, 0, 1.097), (0.160, 0, 1.062)], d, 0.0095, 0.0036), RED, w_torso, mirror=True, fix=False)
# 前身下擺折角、上胸色塊
poly(TT, [(0.090, 1.075), (0.028, 0.985), (0.0, 1.012), (0.0, 0.985), (0.030, 0.952), (0.098, 1.045)], FRONT, 0.0020, (1, 0, 0), PANEL2, w_torso, mirror=True)
poly(TT, [(0.092, 1.000), (0.050, 0.935), (0.086, 0.868), (0.100, 0.868), (0.072, 0.935), (0.100, 0.975)], FRONT, 0.0020, (1, 0, 0), PANEL2, w_torso, mirror=True)
poly(TT, [(0.0, 1.379), (0.118, 1.379), (0.090, 1.290), (0.020, 1.352), (0.0, 1.330)], FRONT, 0.0020, (1, 0, 0), PANEL2, w_torso, mirror=True)
for sgn in (1, -1):                                       # 胸口紅色菱形外框
    body.add(ribbon(TT, [(0, 0, 1.382), (sgn * 0.026, 0, 1.345), (0, 0, 1.308)], FRONT, 0.0085, 0.0038), RED, w_torso, fix=False)
# 肩部紅色滾邊（前後各一條，由領口斜向袖攏）
body.add(ribbon(TT, [(0.082, 0, 1.432), (0.158, 0, 1.368)], FRONT, 0.0112, 0.0036), RED, w_torso, mirror=True, fix=False)
body.add(ribbon(TT, [(0.074, 0, 1.450), (0.160, 0, 1.372)], BACK, 0.0112, 0.0036), RED, w_torso, mirror=True, fix=False)
# 文字
for s, font, w_, h_, z, d, right, c in (
        ('EDG', 'ariblk.ttf', 0.205, 0.082, 1.218, FRONT, (1, 0, 0), TEXT),
        ('INTERNATIONAL', 'arialbd.ttf', 0.200, 0.0185, 1.152, FRONT, (1, 0, 0), (196, 197, 204)),
        ('ZMJJKK', 'arialbd.ttf', 0.238, 0.050, 1.366, BACK, (-1, 0, 0), (240, 240, 244)),
        ('7', 'arialbd.ttf', 0.108, 0.168, 1.222, BACK, (-1, 0, 0), (232, 232, 238))):
    V2, F2 = text2d(s, font, w_, h_, 1.06)
    body.add(decal(TT, V2, F2, d, 0.0042, 0.024, 0.045, right=right, org=(0, 0, z)), c, w_torso, fix=False, ao=0.4)
# 背後小 V 形、下擺標籤
poly(TT, [(0.006, 1.408), (0.022, 1.432), (0.013, 1.432), (0.0035, 1.418)], BACK, 0.003, (1, 0, 0), TEXT, w_torso, mirror=True)
poly(TT, [(0.055, 0.905), (0.055, 0.885), (0.092, 0.885), (0.092, 0.905)], FRONT, 0.0040, (1, 0, 0), (150, 152, 160), w_torso)

# 脖子
NECK = [(1.435, 0.018, 0.056), (1.465, 0.015, 0.053), (1.49, 0.012, 0.050), (1.515, 0.008, 0.049), (1.545, 0.004, 0.050), (1.57, 0.0, 0.050)]
body.add(loft([sring((0, y, z), (1, 0, 0), (0, -1, 0), r, r * 1.02, 14, 2.1) for z, y, r in NECK]), SKIN, w_neck)

# 骨盆
PELV = [(0.96, 0.160, 0.100, 0.108), (0.90, 0.172, 0.108, 0.120), (0.85, 0.172, 0.106, 0.122), (0.805, 0.140, 0.092, 0.112),
        (0.772, 0.080, 0.070, 0.086), (0.756, 0.035, 0.040, 0.050)]
body.add(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 18, 2.4, 0, yb) for z, hw, yf, yb in PELV]), PANTS, w_pelvis, ao=0.12)

# 腿：寬鬆束口褲，摺痕用半徑起伏
N_L = 16
LEG = [(0.930, 0.070, 0.090), (0.885, 0.084, 0.103), (0.830, 0.090, 0.106), (0.770, 0.089, 0.102), (0.700, 0.086, 0.096),
       (0.630, 0.080, 0.089), (0.585, 0.079, 0.086), (0.545, 0.072, 0.081), (0.512, 0.071, 0.082), (0.480, 0.071, 0.084),
       (0.448, 0.066, 0.078), (0.415, 0.068, 0.076), (0.370, 0.071, 0.080), (0.320, 0.065, 0.077), (0.285, 0.069, 0.078),
       (0.245, 0.063, 0.071), (0.222, 0.066, 0.072), (0.203, 0.056, 0.061), (0.196, 0.045, 0.050), (0.158, 0.043, 0.048), (0.156, 0.034, 0.038)]


def leg_c(z):
    x = np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[0], KNEE[0], HIP[0]])
    y = np.interp(z, [ANK[2], KNEE[2], HIP[2]], [ANK[1], KNEE[1], HIP[1]])
    if 0.15 < z < 0.45:
        y += 0.012 * math.sin((z - 0.15) / 0.30 * math.pi)       # 小腿肚
    return np.array([x, y, z])


def leg_rings():
    rs = []
    for i, (z, rx, ry) in enumerate(LEG):
        a = 2 * np.pi * np.arange(N_L) / N_L
        r = sring(leg_c(z), (1, 0, 0), (0, -1, 0), rx, ry, N_L, 2.2)
        if 3 < i < 17:
            k = 0.035 * np.sin(2 * a + i * 2.4) + 0.02 * np.sin(3 * a - i * 1.3)
            c = leg_c(z)
            r = c + (r - c) * (1 + k)[:, None]
            r[:, 2] = z + 0.008 * np.sin(2 * a + i * 1.7)
        rs.append(r)
    return rs


LV, LF = tri_sym(*loft(leg_rings()))
body.add((LV, LF), lambda i, c: PANTS_D if i // N_L >= 34 else PANTS, w_leg, mirror=True, ao=0.6)
LT = bvh_of((LV, LF))
OUTW = (-1, 0.12, 0)
body.add(ribbon(LT, [(0.2, 0.006 + 0.012 * math.sin(max(0, (0.45 - z) / 0.3) * 3.14), z) for z in np.linspace(0.60, 0.206, 8)], OUTW, 0.023, 0.0048, 0.024),
         RED, w_leg, mirror=True, fix=False)


# 工裝口袋
def pocket(z0, z1, half, t, extra=0.0):
    rs = []
    for z, k, o in ((z0, 0.80, 0.006), (z0 + 0.012, 1, t), (z1 - 0.010, 1, t + extra), (z1, 0.94, 0.006)):
        pts = []
        for y in (-half * k, -half * k * 0.9, half * k * 0.9, half * k):
            h, n = cast(LT, (0.5, y + 0.004, z), (-1, 0, 0))
            pts.append(np.array(h) + (o if abs(y) < half * k * 0.95 else -0.004, 0, 0))
        inner = [p - (0.02, 0, 0) for p in pts[::-1]]
        rs.append(np.array(pts + inner))
    return loft(rs)


body.add(pocket(0.575, 0.728, 0.056, 0.020), POCKET, 'thigh_L', mirror=True)
body.add(pocket(0.694, 0.748, 0.060, 0.026, 0.003), PANTS_D, 'thigh_L', mirror=True)
body.add(box((cast(LT, (0.5, 0.058, 0.706), (-1, 0, 0))[0].x + 0.027, 0.004, 0.706), (0.006, 0.026, 0.010)), RED, 'thigh_L', mirror=True)
# 腰帶吊帶（左前，紅色尾端）
PT = bvh_of(loft([sring((0, 0, z), (1, 0, 0), (0, -1, 0), hw, yf, 18, 2.4, 0, yb) for z, hw, yf, yb in PELV]))
body.add(box((0.128, -0.107, 0.808), (0.018, 0.006, 0.085), rot=R(z=24)), GUN_D, w_pelvis)
body.add(box((0.128, -0.107, 0.760), (0.020, 0.008, 0.014), rot=R(z=24)), RED, w_pelvis)
# 腳踝
body.add(loft([sring((ANK[0], ANK[1] - 0.002, z), (1, 0, 0), (0, -1, 0), 0.030, 0.034, 10) for z in (0.175, 0.13, 0.085)]), SKIN, w_leg, mirror=True)

# 球鞋：沿腳長方向放樣
ZS = np.array(R(z=math.degrees(SPLAY)).to_3x3())


def foot(P):
    return np.asarray(P) @ ZS.T + (ANK[0], ANK[1], 0)


#         y      半寬    底     頂
SHOE_S = [(0.094, 0.026, 0.032, 0.084), (0.080, 0.041, 0.026, 0.122), (0.045, 0.047, 0.024, 0.126), (0.005, 0.048, 0.024, 0.120),
          (-0.030, 0.049, 0.024, 0.134), (-0.060, 0.051, 0.024, 0.117), (-0.095, 0.055, 0.024, 0.097), (-0.135, 0.058, 0.024, 0.082),
          (-0.172, 0.054, 0.024, 0.073), (-0.200, 0.043, 0.026, 0.063), (-0.217, 0.026, 0.030, 0.052)]
N_S = 12


def shoe_col(i, c):
    row, j = divmod(i, N_S)
    a = (j + 0.5) / N_S * 2 * math.pi            # 0=外側, 90=上
    top = math.sin(a)
    if i >= N_S * 10:
        return RED
    if row >= 8:
        return RED
    if row == 7:
        return SHOE if top > 0.75 else RED
    if row in (5, 6):
        return SHOE if top > 0.55 else (RED if top > 0.0 else RED_D)
    if row == 4:
        return SHOE if top > 0.6 else RED
    if row in (2, 3):
        return SHOE if top > 0.35 else (RED if row == 3 else SHOE)
    return RED if row == 0 and top > 0.3 else (SHOE if top > 0.2 else RED_D)


def shoe():
    rs = []
    for y, hw, z0, z1 in SHOE_S:
        r = sring((0, y, (z0 + z1) / 2), (1, 0, 0), (0, 0, 1), hw, (z1 - z0) / 2, N_S, 2.5)
        k = np.clip((r[:, 2] - 0.05) / 0.07, 0, 1)                 # 上緣內收
        r[:, 0] *= 1 - 0.30 * k
        rs.append(r)
    V, F = loft(rs)
    return foot(V), F


body.add(shoe(), shoe_col, 'foot_L', mirror=True)


def sole():
    rs = []
    for z, g in ((0.0, 0.001), (0.013, 0.005), (0.028, 0.006), (0.041, 0.002)):
        o = []
        ys = [(y, hw) for y, hw, *_ in SHOE_S]
        side = [(hw + g, y) for y, hw in ys]
        pts = [(0, 0.098 + g)] + side + [(0, -0.222 - g)] + [(-x, y) for x, y in side[::-1]]
        for x, y in pts:
            lift = 0.013 * (1 - smoothstep(-0.22, -0.13, y)) + 0.005 * smoothstep(0.03, 0.09, y)
            o.append((x, y, z + (lift if z < 0.01 else lift * 0.7)))
        rs.append(o)
    V, F = loft(rs)
    return foot(V), F


n_so = 2 * len(SHOE_S) + 2
body.add(sole(), lambda i, c: RED if i // n_so == 0 or c[1] < ANK[1] - 0.165 else SOLE, 'foot_L', mirror=True)
for y, z in ((-0.052, 0.1235), (-0.074, 0.1115), (-0.096, 0.0995)):              # 鞋帶
    V, F = box((0, y, z), (0.058, 0.011, 0.008), rot=R(x=28))
    body.add((foot(V), F), GUN_D, 'foot_L', mirror=True)
V, F = box((0, -0.030, 0.140), (0.046, 0.013, 0.050), 0.004, rot=R(x=-30))     # 鞋舌
body.add((foot(V), F), SHOE, 'foot_L', mirror=True)
V, F = box((0, -0.0355, 0.1435), (0.018, 0.006, 0.020), rot=R(x=-30))
body.add((foot(V), F), RED, 'foot_L', mirror=True)

# ============================================================ K_Arms
arms_b = Build('K_Arms')


def arm_ring(s, r, n=12, flat=1.0, p=2.0):
    return sring(S + AD * s, AT, AN, r * flat, r, n, p)


# 袖子（肩端為球冠，縮進軀幹內）
SLV = [(-0.060, 0.022), (-0.045, 0.045), (-0.020, 0.061), (0.015, 0.067), (0.055, 0.068), (0.100, 0.066), (0.145, 0.065), (0.183, 0.067),
       (0.186, 0.0695), (0.208, 0.0700), (0.209, 0.060), (0.170, 0.052)]
sv = []
for i, (s, r) in enumerate(SLV):
    q = arm_ring(s, r, 16, 1.0)
    if 4 <= i <= 7:
        a = 2 * np.pi * np.arange(16) / 16
        c = S + AD * s
        q = c + (q - c) * (1 + 0.03 * np.sin(3 * a + i * 2))[:, None]
    sv.append(q)
SV, SF = tri_sym(*loft(sv))
arms_b.add((SV, SF), lambda i, c: RED if i // 32 in (8, 9) else (JERSEY if i // 32 < 9 else GUN_D), w_arm, mirror=True)
ST = bvh_of((SV, SF))
# 袖上抽象小標記
OUT_S = tuple(-(-AN))                                             # 由外側往內投影
for s0, ln in ((0.080, 0.040), (0.098, 0.052), (0.132, 0.046), (0.150, 0.030)):
    a_, b_ = S + AD * s0 + AT * ln / 2, S + AD * s0 - AT * ln / 2
    arms_b.add(ribbon(ST, [a_, b_], OUT_S, 0.0085, 0.0028, 0.012, False), (176, 178, 186), w_arm, mirror=True, fix=False)
# 手臂
ARM = [(0.060, 0.044), (0.130, 0.046), (0.190, 0.044), (0.230, 0.0415), (0.255, 0.0405), (0.275, 0.0405), (0.295, 0.0415), (0.320, 0.0435),
       (0.360, 0.0440), (0.410, 0.0395), (0.450, 0.0335), (0.476, 0.0310), (0.484, 0.0270), (0.497, 0.0240)]
arms_b.add(loft([arm_ring(s, r, 12, 1.0 if s < 0.4 else 1.06) for s, r in ARM]), SKIN, w_arm, mirror=True)
# 手套腕帶
sw = L1 + L2
arms_b.add(loft([arm_ring(s, r, 12, 1.08) for s, r in ((sw - 0.052, 0.030), (sw - 0.050, 0.0365), (sw - 0.044, 0.0372), (sw - 0.026, 0.0365),
                                                      (sw - 0.020, 0.0345), (sw - 0.014, 0.026))]),
           lambda i, c: RED if i // 12 == 1 else (GLOVE_L if i // 12 == 2 else GLOVE), w_arm, mirror=True)


# 手掌
def pring(u, v0, v1, th, w0=0.0, n=12, p=2.7):
    return sring(hand_pt(u, (v0 + v1) / 2, w0), AT, AN, (v1 - v0) / 2, th / 2, n, p)


PALM = [(-0.030, -0.027, 0.027, 0.046, 0), (-0.010, -0.030, 0.030, 0.048, 0), (0.012, -0.034, 0.035, 0.046, 0.001), (0.036, -0.042, 0.043, 0.046, 0.002), (0.062, -0.047, 0.047, 0.042, 0.001),
        (0.086, -0.049, 0.048, 0.036, -0.001), (0.099, -0.048, 0.047, 0.030, -0.003), (0.106, -0.044, 0.043, 0.020, -0.004)]
arms_b.add(loft([pring(*r) for r in PALM]), GLOVE, w_arm, mirror=True)
HT = bvh_of(loft([pring(*r) for r in PALM]))
# 手背護片、紅線
arms_b.add(ribbon(HT, [hand_pt(0.030, 0.0, -0.05), hand_pt(0.082, 0.0, -0.05)], tuple(AN), lambda t: 0.048 + 0.018 * t, 0.0040, 0.02, False), GLOVE_L, 'hand_L',
           mirror=True, fix=False)
arms_b.add(ribbon(HT, [hand_pt(0.022, 0.026, -0.05), hand_pt(0.052, 0.036, -0.05), hand_pt(0.080, 0.038, -0.05)], tuple(AN), 0.0050, 0.0034, 0.015), RED, 'hand_L',
           mirror=True, fix=False)


# 掌心淺灰皮革墊（讓朝前的手掌從黑色隊服上跳出來）
arms_b.add(ribbon(HT, [hand_pt(0.006, 0.0, 0.05), hand_pt(0.040, 0.0, 0.05), hand_pt(0.092, 0.0, 0.05)], tuple(-AN), lambda t: 0.044 + 0.030 * min(1, t * 1.6), 0.0030, 0.02, False),
           GLOVE_P, 'hand_L', mirror=True, fix=False)


# 手指：每指 12 圈、6 邊；手套只蓋到指根
def finger(v, vt, r, kn, jt, tip, wf, w0=-0.004):
    rows = [(kn - 0.022, r * 1.05), (kn - 0.010, r * 1.12), (kn, r * 1.16), (kn + 0.003, r * 1.17), (kn + 0.0035, r * 1.06), (kn + 0.016, r * 1.03),
            (jt - 0.011, r * 0.98), (jt, r * 1.03), (jt + 0.011, r * 0.97), (tip - 0.016, r * 0.92), (tip - 0.005, r * 0.72), (tip, r * 0.32)]
    rs = []
    for u, q in rows:
        k = max(0.0, (u - kn) / (tip - kn))
        rs.append(sring(hand_pt(u, v + (vt - v) * k, w0 + 0.002 * k), AT, AN, q, q * 1.02, 6, ph=0.3))
    V, F = loft(rs)

    def col(i, c):
        row = i // 6
        if i >= 6 * (len(rows) - 1):
            return GLOVE if i == 6 * (len(rows) - 1) else SKIN
        return GLOVE if row < 2 else (GLOVE_L if row in (2, 3) else SKIN)
    arms_b.add((V, F), col, wf, mirror=True)


finger(0.0345, 0.0255, 0.0122, KN_A, J_A, 0.206, w_finger('fingerA', KN_A, J_A))
finger(0.0115, 0.0035, 0.0126, KN_A, J_A, 0.217, w_finger('fingerA', KN_A, J_A))
finger(-0.0120, -0.0145, 0.0120, KN_B, J_B, 0.198, w_finger('fingerB', KN_B, J_B))
finger(-0.0345, -0.0365, 0.0106, KN_B, J_B, 0.178, w_finger('fingerB', KN_B, J_B))


def thumb():
    a, b = hand_pt(*TH1), hand_pt(*TH2)
    d = (b - a) / np.linalg.norm(b - a)
    ln = np.linalg.norm(b - a)
    s = np.cross(d, AN)
    s /= np.linalg.norm(s)
    n = np.cross(s, d)
    rows = [(-0.016, 0.014), (0.0, 0.0165), (0.018, 0.0155), (ln - 0.012, 0.0145), (ln - 0.0115, 0.0128), (ln, 0.0130), (ln + 0.012, 0.0125), (ln + 0.026, 0.0110),
            (ln + 0.035, 0.0080), (ln + 0.039, 0.0035)]
    V, F = loft([sring(a + d * u, s, n, r, r, 7) for u, r in rows])

    def wt(P):
        u = (P - a) @ d
        k1 = smoothstep(-0.012, 0.010, u)
        k2 = smoothstep(ln - 0.010, ln + 0.010, u)
        return {'hand_L': 1 - k1, 'thumb1_L': k1 * (1 - k2), 'thumb2_L': k1 * k2}
    arms_b.add((V, F), lambda i, c: GLOVE if i // 7 < 3 else (GLOVE_L if i // 7 == 3 else (GLOVE if i == 63 else SKIN)), wt, mirror=True)


thumb()

# ============================================================ K_Head
head = Build('K_Head')
CHIN, H_SC = 1.492, 1.057


def head_xf(V):
    V = np.asarray(V, float)
    return (V - (0, 0, CHIN)) * H_SC + (0, 0, 1.500)


head.xf = head_xf
N_H = 26
#        z      半寬    前      後     指數
HEAD = [(1.492, 0.020, 0.090, -0.052, 2.0), (1.497, 0.033, 0.1035, -0.034, 2.2), (1.510, 0.047, 0.1090, -0.012, 2.3), (1.524, 0.057, 0.1090, 0.016, 2.35),
        (1.538, 0.0655, 0.1060, 0.044, 2.35), (1.553, 0.073, 0.1080, 0.066, 2.35), (1.580, 0.082, 0.1050, 0.088, 2.35), (1.608, 0.0875, 0.1030, 0.100, 2.35),
        (1.636, 0.0910, 0.1005, 0.106, 2.35), (1.660, 0.0920, 0.1035, 0.109, 2.35), (1.684, 0.0890, 0.0985, 0.107, 2.3), (1.704, 0.081, 0.088, 0.099, 2.3), (1.722, 0.063, 0.068, 0.078, 2.2),
        (1.733, 0.036, 0.040, 0.046, 2.0)]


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


head.add((HV, HF), None, 'head', vcol=face_tone(HV))
FT = bvh_of((HV, HF))

# 鼻子
nz = np.array([(0, -0.099, 1.650), (0, -0.114, 1.622), (0, -0.1335, 1.593), (0, -0.124, 1.584), (0, -0.100, 1.579),
               (0.0085, -0.098, 1.640), (0.0115, -0.100, 1.616), (0.0125, -0.119, 1.592), (0.0175, -0.100, 1.588),
               (-0.0085, -0.098, 1.640), (-0.0115, -0.100, 1.616), (-0.0125, -0.119, 1.592), (-0.0175, -0.100, 1.588)])
nf = [(0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 7), (3, 4, 8, 7), (6, 7, 8)]
nf += [tuple({5: 9, 6: 10, 7: 11, 8: 12}.get(i, i) for i in f)[::-1] for f in nf]
nf = face_to(nz, nf, (0, -1, 0))[1]
nv = [SKIN, (244, 200, 164), (246, 200, 166), SKIN_D, SKIN_D] + [SKIN, SKIN, (228, 172, 136), (222, 164, 128)] * 2
head.add((nz, nf), None, 'head', fix=False, vcol=nv)


def fdecal(pts, off, col, mirror=True):
    head.add(decal(FT, pts, [tuple(range(len(pts)))], FRONT, off, 0.02, 0.02), col, 'head', mirror=mirror, fix=False)


EX, EZ = 0.0385, 1.6365
# 眼白、虹膜、上眼瞼、高光、眉毛
fdecal([(EX + x, EZ + z) for x, z in ((-0.0175, -0.0032), (-0.010, 0.0036), (0.002, 0.0056), (0.012, 0.0050), (0.0190, 0.0016), (0.011, -0.0048), (-0.002, -0.0060), (-0.012, -0.0054))],
       0.0010, (242, 238, 234))
fdecal([(EX + 0.0010 + 0.0064 * math.cos(a), EZ - 0.0002 + min(0.0052, 0.0066 * math.sin(a))) for a in np.linspace(0, 2 * math.pi, 11)[:-1]], 0.0016, (44, 28, 24))
fdecal([(EX - 0.0016 + 0.0020 * math.cos(a), EZ + 0.0016 + 0.0019 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 7)[:-1]], 0.0024, (255, 255, 255))
head.add(ribbon(FT, [(EX - 0.0195, 0, EZ - 0.0036), (EX - 0.010, 0, EZ + 0.0040), (EX + 0.002, 0, EZ + 0.0062), (EX + 0.012, 0, EZ + 0.0057), (EX + 0.0220, 0, EZ + 0.0022)],
                FRONT, lambda t: 0.0026 + 0.0024 * math.sin(math.pi * min(1, t * 0.8 + 0.1)), 0.0024, 0.02, False), (30, 22, 22), 'head', mirror=True, fix=False)
head.add(ribbon(FT, [(EX - 0.0215, 0, 1.6640), (EX - 0.002, 0, 1.6680), (EX + 0.012, 0, 1.6700), (EX + 0.027, 0, 1.6640)], FRONT, lambda t: 0.0088 - 0.0050 * t ** 2, 0.0022, 0.012, False),
         (34, 28, 30), 'head', mirror=True, fix=False)
# 嘴：右嘴角微揚的自信笑
head.add(ribbon(FT, [(-0.0255, 0, 1.5525), (-0.013, 0, 1.5475), (0.0, 0, 1.5480), (0.013, 0, 1.5470), (0.0245, 0, 1.5495)], FRONT,
                lambda t: 0.0016 + 0.0022 * math.sin(math.pi * t), 0.0022, 0.012, False), (112, 52, 48), 'head', fix=False)
fdecal([(-0.015, 1.5462), (0.0, 1.5450), (0.015, 1.5458), (0.009, 1.5392), (-0.009, 1.5392)], 0.0014, (214, 140, 120), False)
fdecal([(-0.011, 1.5492), (0.0, 1.5500), (0.011, 1.5490), (0.006, 1.5532), (0.0, 1.5520), (-0.006, 1.5534)], 0.0013, (208, 138, 118), False)

# 耳朵
EC = np.array([0.0915, 0.014, 1.618])
e_out = np.array([0.94, 0.30, 0.0])
e_out /= np.linalg.norm(e_out)
e_y = np.array([-0.30, 0.94, 0.0])
e_y /= np.linalg.norm(e_y)
e_z = np.array([0.0, 0.14, 0.99])


def ear_ring(o, ry, rz, dz=0.0):
    a = 2 * np.pi * np.arange(12) / 12
    k = 1 - 0.25 * np.clip(-np.sin(a), 0, 1)
    return EC + e_out * o + (np.cos(a) * ry * k)[:, None] * e_y + ((np.sin(a) * rz) + dz)[:, None] * e_z


head.add(loft([ear_ring(-0.010, 0.012, 0.022), ear_ring(0.008, 0.0175, 0.030), ear_ring(0.0135, 0.0165, 0.0285), ear_ring(0.0125, 0.0115, 0.0215), ear_ring(0.0065, 0.007, 0.014)]),
         lambda i, c: SKIN if i // 12 < 2 else (SKIN_D if i // 12 == 2 else (176, 112, 88)), 'head', mirror=True)

# 頭髮：下緣沿髮際線，兩側漸層推剪，頂部平頭
N_R = 34
HL = np.array([(0, 1.697), (22, 1.698), (38, 1.694), (50, 1.684), (58, 1.664), (66, 1.652), (73, 1.624), (84, 1.618), (91, 1.638), (104, 1.652), (117, 1.640),
               (130, 1.592), (150, 1.560), (180, 1.552)])
#          z      半寬    前      後（兩側貼著頭骨，頂部收圓）
HAIR_P = np.array([(1.545, 0.070, 0.100, 0.072), (1.575, 0.084, 0.104, 0.096), (1.61, 0.0915, 0.107, 0.109), (1.65, 0.0955, 0.108, 0.117), (1.682, 0.0960, 0.110, 0.119),
                   (1.704, 0.0915, 0.113, 0.113), (1.721, 0.0810, 0.111, 0.101), (1.737, 0.0620, 0.093, 0.081), (1.748, 0.0390, 0.062, 0.053)])


def hair_pt(z, a, grow=0.0):
    hw, yf, yb = [np.interp(z, HAIR_P[:, 0], HAIR_P[:, k]) + grow for k in (1, 2, 3)]
    p = 2.45
    c, s = math.sin(a), math.cos(a)                                  # a=0 正面
    return np.array([np.sign(c) * abs(c) ** (2 / p) * hw, -(abs(s) ** (2 / p)) * yf if s > 0 else abs(s) ** (2 / p) * yb, z])


rng = np.random.default_rng(11)
cols_a = [2 * math.pi * j / N_R for j in range(N_R)]
rows_h, vc_h = [], []
hl = [np.interp(abs((math.degrees(a) + 180) % 360 - 180), HL[:, 0], HL[:, 1]) for a in cols_a]
sym = lambda j: min(j, N_R - j)
jit = rng.uniform(-1, 1, (12, N_R))
for u in (-1, 0, 0.28, 0.58, 0.85):
    r, vc = [], []
    for j, a in enumerate(cols_a):
        z = lerp(hl[j], 1.709, max(0, u))
        q = hair_pt(z, a, -0.012 if u < 0 else (0.0 if u == 0 else 0.0015 * jit[int(u * 10), j]))
        deg = abs((math.degrees(a) + 180) % 360 - 180)
        side = smoothstep(46, 62, deg)
        k = (1 - smoothstep(0.0, 0.062, z - hl[j])) * side
        vc.append(np.array(HAIR) * (1 - k * 0.8) + np.array(FADE) * k * 0.8)
        r.append(q)
    rows_h.append(np.array(r))
    vc_h += vc
for i, (z, sc) in enumerate(((1.722, 1.0), (1.737, 1.0), (1.748, 1.0))):
    r = []
    for j, a in enumerate(cols_a):
        q = hair_pt(z, a, 0.0026 * (1 if j % 2 else -1) + 0.0016 * jit[i + 5, j])
        q[2] += 0.0014 * jit[i + 8, j] + 0.0045 * smoothstep(0.02, 0.09, -q[1])
        r.append(q)
        vc_h.append(np.array(HAIR) + (10 if j % 2 else 0) + 6 * i)
    rows_h.append(np.array(r))
HRV, HRF = loft(rows_h, cap0=False, cap1=False)
top_i = len(HRV)
HRV = np.concatenate([HRV, [(0.0, -0.012, 1.7565)]])
vc_h.append(np.array(HAIR) + 22)
b0 = (len(rows_h) - 1) * N_R
HRF = HRF + [(b0 + j, b0 + (j + 1) % N_R, top_i) for j in range(N_R)]
head.add((HRV, HRF), None, 'head', smooth=False, vcol=vc_h)
# 瀏海與頂部髮束（小楔形）


def tuft(root, tip, w, h, col=HAIR):
    root, tip = np.array(root, float), np.array(tip, float)
    d = tip - root
    s = np.cross(d, (0, 0, 1) if abs(d[2]) < abs(d).max() * 0.9 else (0, 1, 0))
    s /= np.linalg.norm(s)
    n = np.cross(s, d)
    n /= np.linalg.norm(n)
    V = np.array([root + s * w, root + n * h, root - s * w, root - n * h, tip])
    head.add((V, [(0, 1, 2, 3), (0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)]), col, 'head', smooth=False)


for k in range(-4, 5):
    a = math.radians(k * 11.0)
    r0 = hair_pt(1.722, a, -0.004)
    t = hair_pt(1.6965 - 0.0045 * ((k * 7) % 3) + 0.0009 * abs(k), a + 0.05 * ((k * 5) % 3 - 1), 0.0025)
    tuft(r0, t, 0.0165, 0.0085, tuple(np.array(HAIR) + 6 * (k % 2)))
# 前緣微翹、頂部細碎髮束
for i, (a_, z0, z1, g0, g) in enumerate(((-36, 1.722, 1.7335, -.020, .008), (-14, 1.725, 1.7385, -.022, .009), (10, 1.725, 1.7400, -.022, .009), (34, 1.722, 1.7350, -.020, .008),
                                         (-75, 1.722, 1.7300, -.020, .003), (72, 1.722, 1.7310, -.020, .003), (128, 1.722, 1.7285, -.022, .005), (160, 1.724, 1.7320, -.024, .006),
                                         (-160, 1.722, 1.7270, -.024, .006), (-125, 1.722, 1.7300, -.022, .005))):
    a_ = math.radians(a_)
    tuft(hair_pt(z0, a_, g0), hair_pt(z1, a_ + 0.10, g), 0.0260, 0.0095, tuple(np.array(HAIR) + (10 if i % 2 else 4)))

# 黑框眼鏡
GX, GZ, GY = 0.0410, 1.6345, -0.1215


def frame_pt(a, gx=0.0325, gz=0.0232):
    c, s = math.cos(a), math.sin(a)
    x = np.sign(c) * abs(c) ** 0.55 * gx
    z = np.sign(s) * abs(s) ** 0.55 * gz * (1.0 if s > 0 else 0.98)
    x *= 1 - 0.06 * (s < 0) * abs(s)
    wx = GX + x
    return np.array([wx, GY + 0.55 * max(0, wx - 0.02) ** 2 * 6, GZ + z])


def frame_ring():
    n = 18
    rs = []
    for i in range(n):
        a = 2 * math.pi * i / n
        p, q = frame_pt(a), frame_pt(a, 0.0325 - 0.0050, 0.0232 - (0.0060 if math.sin(a) > 0 else 0.0042))
        t = 0.0032
        rs.append([p + (0, -t, 0), p + (0, t, 0), q + (0, t, 0), q + (0, -t, 0)])
    V = np.array(rs).reshape(-1, 3)
    F = [(i * 4 + j, i * 4 + (j + 1) % 4, ((i + 1) % n) * 4 + (j + 1) % 4, ((i + 1) % n) * 4 + j) for i in range(n) for j in range(4)]
    return V, F


BLK = (24, 24, 28)
head.add(frame_ring(), BLK, 'head', mirror=True)
head.add(tube([(-0.0110, GY, 1.6440), (0, GY - 0.003, 1.6460), (0.0110, GY, 1.6440)], 0.0030, 5), BLK, 'head')
head.add(tube([(0.0715, GY + 0.0085, 1.6470), (0.0860, -0.098, 1.6475), (0.0985, -0.055, 1.6480), (0.1015, 0.004, 1.6470), (0.0990, 0.022, 1.6380)], 0.0032, 5, flat=1.5),
         BLK, 'head', mirror=True)
# 頸掛耳機（跟著脖子轉，瞄準時右耳罩會讓開槍托）
CUP = np.array([0.074, -0.104, 1.452])
CAX = np.array([0.90, -0.42, 0.10])
CAX /= np.linalg.norm(CAX)


def cup():
    up = np.array([0, 0, 1.0]) - CAX * CAX[2]
    up /= np.linalg.norm(up)
    s = np.cross(up, CAX)
    rs = []
    for d, r in ((-0.030, 0.030), (-0.028, 0.040), (-0.010, 0.043), (-0.006, 0.039), (0.000, 0.046), (0.016, 0.046), (0.024, 0.039), (0.026, 0.027), (0.023, 0.025)):
        rs.append(sring(CUP + CAX * d, s, up, r * 0.92, r * 1.10, 16))
    return loft(rs)


head.add(cup(), lambda i, c: GUN_D if i // 16 < 3 else (PHONE_L if i // 16 in (5,) else (RED if i // 16 == 7 else PHONE)), 'neck', mirror=True)


def band():
    pts, rad = [], []
    for k in np.linspace(0, 1, 15):
        a = math.pi * k                                     # 左耳罩 -> 頸後 -> 右耳罩
        x = 0.093 * math.cos(a)
        y = -0.060 + 0.166 * math.sin(a) ** 0.75
        z = 1.478 + 0.034 * math.sin(a)
        pts.append((x, y, z))
    rs = []
    for i, q in enumerate(pts):
        q = np.array(q)
        d = np.array(pts[min(i + 1, 14)]) - np.array(pts[max(i - 1, 0)])
        d /= np.linalg.norm(d)
        o = np.cross(d, (0, 0, 1))
        o /= np.linalg.norm(o)
        u = np.cross(o, d)
        u = u + 0.25 * o * (-1 if u @ o < 0 else 1)
        thick = 2 < i < 12
        rs.append(sring(q, o, u, 0.0085 if thick else 0.0060, 0.0195 if thick else 0.0125, 8, 3.0, math.pi / 8))
    return loft(rs)


head.add(band(), lambda i, c: PHONE if 3 <= i // 8 < 11 else PHONE_L, 'neck')
for sgn in (1, -1):
    head.add(tube([(sgn * 0.093, -0.052, 1.479), (sgn * 0.091, -0.074, 1.480), (sgn * 0.086, -0.092, 1.474)], (0.0090, 0.0115, 0.0100), 6), PHONE, 'neck')
# 麥克風（右耳罩）
mic = [(-0.092, -0.128, 1.428), (-0.076, -0.160, 1.416), (-0.050, -0.176, 1.408), (-0.030, -0.180, 1.404)]
head.add(tube(mic, 0.0036, 5), GUN_D, 'neck')
head.add(tube([(-0.034, -0.1795, 1.405), (-0.028, -0.1805, 1.4035), (-0.012, -0.1815, 1.401), (-0.006, -0.182, 1.400)], (0.005, 0.0095, 0.0095, 0.005), 8), PHONE, 'neck')

# ============================================================ K_Gun（局部座標：f 前, z 上；最後平移到 GUN0）
gun = Build('K_Gun')


def G_add(VF, col, **k):
    V, F = VF
    gun.add((np.asarray(V, float) + np.array(GUN0), F), col, 'weapon', **k)


# 機匣與槍托
G_add(plate([(-0.075, 0.034), (-0.060, 0.076), (0.165, 0.076), (0.185, 0.060), (0.185, 0.012), (0.140, 0.002), (0.030, 0.002), (0.012, -0.006), (-0.050, 0.004)], -0.027, 0.027, 0.007),
      lambda i, c: GUN)
G_add(plate([(-0.055, 0.030), (-0.055, 0.066), (-0.120, 0.062), (-0.325, 0.062), (-0.325, -0.098), (-0.290, -0.098), (-0.270, -0.030), (-0.120, 0.012)], -0.0205, 0.0205, 0.006), GUN)
G_add(plate([(-0.135, 0.056), (-0.150, 0.074), (-0.270, 0.074), (-0.285, 0.056)], -0.0175, 0.0175, 0.005), GUN_D)                   # 托腮板
G_add(plate([(-0.322, 0.068), (-0.345, 0.062), (-0.340, -0.020), (-0.345, -0.100), (-0.322, -0.104)], -0.0225, 0.0225, 0.005), GUN_D)   # 托底墊
G_add(plate([(-0.306, 0.064), (-0.318, 0.064), (-0.318, -0.100), (-0.306, -0.100)], -0.0222, 0.0222, 0.002), RED)
G_add(plate([(-0.165, -0.004), (-0.262, -0.034), (-0.254, 0.026), (-0.165, 0.030)], -0.0215, 0.0215, 0.001), GUN_D)                    # 鏤空暗面
# 握把、扳機護圈、扳機
G_add(plate([(0.012, 0.004), (0.006, -0.040), (-0.016, -0.118), (-0.060, -0.112), (-0.046, -0.052), (-0.050, 0.006)], -0.0185, 0.0185, 0.007), GUN_D)
G_add(tube([(0, -f, z) for f, z in ((0.008, -0.034), (0.030, -0.040), (0.058, -0.036), (0.066, -0.014), (0.066, 0.004))], 0.0040, 5, up=(1, 0, 0), flat=1.8), GUN_D)
G_add(plate([(0.034, 0.004), (0.026, -0.012), (0.030, -0.028), (0.036, -0.028), (0.034, -0.012), (0.042, 0.004)], -0.0035, 0.0035, 0), RED)
# 彈匣
G_add(plate([(0.078, 0.006), (0.084, -0.074), (0.148, -0.066), (0.142, 0.006)], -0.0175, 0.0175, 0.005), GUN_D)
G_add(plate([(0.082, -0.066), (0.083, -0.082), (0.150, -0.074), (0.149, -0.058)], -0.0195, 0.0195, 0.003), RED)
# 護木（八角）
HG = [(0.180, 0.026, 0.030), (0.190, 0.031, 0.036), (0.300, 0.031, 0.036), (0.420, 0.029, 0.033), (0.470, 0.025, 0.028), (0.476, 0.018, 0.020)]
G_add(loft([sring((0, -f, BORE - 0.003), (1, 0, 0), (0, 0, 1), rx, rz, 8, 2.6, np.pi / 8) for f, rx, rz in HG]), lambda i, c: GUN_L if i // 8 == 1 else GUN)
for f in (0.325, 0.355, 0.385):                                                             # 散熱槽
    for sx in (1, -1):
        G_add(box((sx * 0.0295, -f, BORE - 0.002), (0.004, 0.013, 0.030), rot=R(x=-20)), (18, 18, 22))
for sx in (1, -1):
    G_add(plate([(0.205, 0.030), (0.212, 0.040), (0.300, 0.040), (0.293, 0.030)], sx * 0.0305 - 0.0025, sx * 0.0305 + 0.0025, 0), RED)
    G_add(plate([(0.020, 0.026), (0.040, 0.050), (0.150, 0.050), (0.138, 0.040), (0.050, 0.040), (0.036, 0.026)], sx * 0.0268 - 0.0018, sx * 0.0268 + 0.0018, 0), RED)
    G_add(plate([(-0.195, 0.040), (-0.190, 0.052), (-0.285, 0.052), (-0.285, 0.040)], sx * 0.0205 - 0.0018, sx * 0.0205 + 0.0018, 0), RED_D)
# 槍管與制退器
fwd3 = (0, -1, 0)
G_add(cyl((0, 0, BORE), fwd3, [(0.46, 0.0160), (0.56, 0.0155), (0.80, 0.0135)], 10), GUN_D)
G_add(cyl((0, 0, BORE), fwd3, [(0.545, 0.0155), (0.547, 0.0195), (0.562, 0.0195), (0.564, 0.0155)], 10), RED)
BR = [(0.775, 0.016), (0.780, 0.024), (0.806, 0.027), (0.808, 0.019), (0.820, 0.019), (0.822, 0.028), (0.842, 0.028), (0.844, 0.019), (0.856, 0.019), (0.858, 0.028), (0.895, 0.027), (MUZ_F, 0.022),
      (MUZ_F, 0.011), (0.880, 0.009)]
G_add(cyl((0, 0, BORE), fwd3, BR, 10), lambda i, c: (GUN_D if i // 10 in (3, 7) else RED if i // 10 == 10 else ((12, 12, 14) if i // 10 >= 12 else GUN)))
# 導軌、瞄準鏡
G_add(box((0, -0.075, 0.080), (0.022, 0.215, 0.012), 0.002), GUN_D)
for f in (0.020, 0.135):
    G_add(box((0, -f, 0.104), (0.024, 0.024, 0.044), 0.003), GUN)
    G_add(cyl((0, 0, SCOPE_Z), fwd3, [(f - 0.010, 0.0200), (f - 0.010, 0.0255), (f + 0.010, 0.0255), (f + 0.010, 0.0200)], 12), GUN_L)
SC = [(-0.066, 0.019), (-0.070, 0.0225), (-0.070, 0.0275), (-0.062, 0.0290), (-0.022, 0.0275), (-0.006, 0.0205), (0.060, 0.0205), (0.160, 0.0205), (0.196, 0.0340), (0.262, 0.0365), (0.270, 0.0365),
      (0.270, 0.0315), (0.258, 0.0300)]


def scope_col(i, c):
    r = i // 14
    if i == 14 * (len(SC) - 1):
        return (30, 44, 70)
    if i == 14 * (len(SC) - 1) + 1:
        return (150, 24, 44)
    return GUN_D if r in (0, 1, 11) else (RED if r == 9 else (GUN_L if r == 3 else GUN))


G_add(cyl((0, 0, SCOPE_Z), fwd3, SC, 14), scope_col)
G_add(cyl((0, -0.078, SCOPE_Z), (0, 0, 1), [(0.0, 0.017), (0.030, 0.017), (0.031, 0.0135), (0.040, 0.0135)], 10, up=(0, 1, 0)), lambda i, c: RED if i // 10 == 1 else GUN)
G_add(cyl((0, -0.078, SCOPE_Z), (-1, 0, 0), [(0.0, 0.016), (0.030, 0.016), (0.038, 0.013)], 10), GUN)
# 拉柄（右側 = -X）
G_add(cyl((0, 0.030, 0.050), (-1, 0, 0), [(0.0, 0.012), (0.031, 0.012), (0.033, 0.008)], 8), GUN_L)
G_add(tube([(-0.030, 0.030, 0.050), (-0.052, 0.034, 0.040), (-0.070, 0.040, 0.022)], (0.0060, 0.0055, 0.0055), 6), GUN_L)
G_add(cyl((-0.068, 0.039, 0.024), (-0.66, 0.22, -0.66), [(0, 0.006), (0.004, 0.0115), (0.016, 0.0125), (0.024, 0.0070)], 8), RED)
# 收折腳架
for sx in (1, -1):
    G_add(tube([(sx * 0.014, -0.455, 0.012), (sx * 0.019, -0.300, 0.002), (sx * 0.021, -0.215, -0.001)], (0.0058, 0.0050, 0.0062), 5), GUN_D)
G_add(box((0, -0.452, 0.014), (0.044, 0.022, 0.018), 0.003), GUN_L)

# ============================================================ K_Pistol（與大狙共用握把位置）
pistol = Build('K_Pistol')
PB = 0.040                                                  # 槍管軸高度
PM = 0.148                                                  # 槍口前後位置


def P_add(VF, col, **k):
    V, F = VF
    pistol.add((np.asarray(V, float) + np.array(GUN0), F), col, 'weapon', **k)


P_add(plate([(0.010, 0.008), (0.004, -0.040), (-0.014, -0.112), (-0.060, -0.104), (-0.046, -0.050), (-0.058, 0.004), (-0.052, 0.014)], -0.0165, 0.0165, 0.006), GUN_D)     # 握把
P_add(plate([(-0.018, -0.108), (-0.014, -0.120), (-0.064, -0.112), (-0.062, -0.100)], -0.0180, 0.0180, 0.003), RED)                                                         # 彈匣底
P_add(plate([(-0.056, 0.004), (-0.066, 0.020), (0.128, 0.020), (0.128, 0.004), (0.070, 0.000), (0.012, 0.000)], -0.0150, 0.0150, 0.003), GUN)                               # 下槍身
P_add(plate([(-0.064, 0.019), (-0.070, 0.050), (-0.062, 0.058), (0.134, 0.058), (0.142, 0.048), (0.142, 0.019)], -0.0165, 0.0165, 0.005), GUN_L)                            # 滑套
for f in (-0.056, -0.047, -0.038, -0.029):                                                  # 滑套防滑紋
    for sx in (1, -1):
        P_add(box((sx * 0.0163, -f, 0.038), (0.003, 0.0035, 0.026)), GUN_D)
for sx in (1, -1):
    P_add(plate([(0.028, 0.030), (0.036, 0.040), (0.132, 0.040), (0.124, 0.030)], sx * 0.0163 - 0.0015, sx * 0.0163 + 0.0015, 0), RED)
P_add(plate([(0.012, 0.044), (0.012, 0.0590), (0.052, 0.0590), (0.052, 0.044)], -0.0172, -0.004, 0.001), GUN_D)                                                             # 拋殼口
P_add(cyl((0, 0, PB), (0, -1, 0), [(0.130, 0.0095), (PM, 0.0095), (PM, 0.0058), (0.138, 0.0050)], 10), lambda i, c: GUN_D if i // 10 < 2 else (10, 10, 12))
P_add(tube([(0, -f, z) for f, z in ((0.006, -0.030), (0.028, -0.036), (0.054, -0.032), (0.062, -0.012), (0.062, 0.002))], 0.0036, 5, up=(1, 0, 0), flat=1.8), GUN_D)
P_add(plate([(0.032, 0.002), (0.024, -0.012), (0.028, -0.026), (0.034, -0.026), (0.032, -0.012), (0.040, 0.002)], -0.0032, 0.0032, 0), RED)
for sx in (1, -1):
    P_add(box((sx * 0.0085, 0.056, 0.0625), (0.0070, 0.008, 0.011)), GUN_D)                 # 後照門
P_add(box((0, -0.128, 0.0620), (0.0045, 0.008, 0.010)), RED)                                # 準星
# ============================================================ K_Flash（閃光彈，握在左手掌心）
flash_b = Build('K_Flash')
FC = hand_pt(0.088, 0.0, 0.034)                             # 罐體中心
STEEL, STEEL_L = (112, 120, 126), (168, 176, 180)
flash_b.add(cyl(FC, AT, [(-0.050, 0.014), (-0.050, 0.0200), (-0.046, 0.0225), (0.030, 0.0225), (0.034, 0.0200), (0.040, 0.0130), (0.052, 0.0120), (0.054, 0.0080)], 12),
            lambda i, c: (GUN_D if i // 12 >= 5 else STEEL_L if i // 12 in (1, 4) else STEEL), 'hand_L')
flash_b.add(cyl(FC, AT, [(0.004, 0.0222), (0.004, 0.0236), (0.020, 0.0236), (0.020, 0.0222)], 12), RED, 'hand_L')
for a in range(6):                                                                          # 洩光孔
    q = 2 * math.pi * a / 6
    flash_b.add(cyl(FC + AT * -0.020 + (AN * math.cos(q) + AD * math.sin(q)) * 0.0205, AN * math.cos(q) + AD * math.sin(q), [(0, 0.0058), (0.0026, 0.0052)], 6), (22, 22, 26), 'hand_L')
flash_b.add(tube([FC + AT * 0.050 + AN * 0.004, FC + AT * 0.056 + AN * 0.020, FC + AT * 0.030 + AN * 0.030, FC + AT * -0.010 + AN * 0.0285], 0.0032, 5, flat=1.6), STEEL_L, 'hand_L')

# ------------------------------------------------------------ 建立物件、AO
mat = rk.material('KangMat', rough=0.68, vcol=True)
OBS = {}
for b, ang in ((body, 40), (head, 42), (arms_b, 50), (gun, 32), (pistol, 32), (flash_b, 40)):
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


bake_ao([body, head, arms_b], 0.16, 0.05)
bake_ao([gun], 0.07, 0.15)
bake_ao([pistol], 0.05, 0.25)
bake_ao([flash_b], 0.03, 0.4)
MESH = [OBS[n] for n in ('K_Body', 'K_Head', 'K_Arms', 'K_Gun', 'K_Pistol', 'K_Flash')]
TRIS = {o.name: rk.tri_count(o) for o in MESH}
print('TRIS', TRIS, sum(TRIS.values()))

# ============================================================ 骨架
muz = GUN0 + Vector((0, -MUZ_F, BORE))
bones = [
    ('root', (0, 0, 0), (0, 0, 0.2), None),
    ('hips', (0, 0.008, 0.90), (0, 0.008, 1.02), 'root'),
    ('spine', (0, 0.008, 1.02), (0, 0.006, 1.20), 'hips'),
    ('chest', (0, 0.006, 1.20), (0, 0.012, 1.45), 'spine'),
    ('neck', (0, 0.012, 1.455), (0, 0.004, 1.53), 'chest'),
    ('head', (0, 0.004, 1.53), (0, 0, 1.78), 'neck'),
    ('eye', EYE, EYE + Vector((0, -0.08, 0)), 'head'),
    ('weapon', GUN0, GUN0 + Vector((0, -0.3, 0)), 'chest'),
    ('muzzle', muz, muz + Vector((0, -0.08, 0)), 'weapon'),
    ('muzzleP', GUN0 + Vector((0, -PM, PB)), GUN0 + Vector((0, -PM - 0.08, PB)), 'weapon'),
]
for side, sg in (('_L', 1), ('_R', -1)):
    f = lambda p: (float(p[0]) * sg, float(p[1]), float(p[2]))
    bones += [
        ('clavicle' + side, f((0.030, 0.004, 1.400)), f(S), 'chest'),
        ('upperarm' + side, f(S), f(E), 'clavicle' + side),
        ('forearm' + side, f(E), f(W), 'upperarm' + side),
        ('hand' + side, f(W), f(hand_pt(0.09, 0, 0)), 'forearm' + side),
        ('fingerA1' + side, f(hand_pt(KN_A, 0.022, -0.004)), f(hand_pt(J_A, 0.018, -0.004)), 'hand' + side),
        ('fingerA2' + side, f(hand_pt(J_A, 0.018, -0.004)), f(hand_pt(0.20, 0.014, -0.004)), 'fingerA1' + side),
        ('fingerB1' + side, f(hand_pt(KN_B, -0.022, -0.004)), f(hand_pt(J_B, -0.024, -0.004)), 'hand' + side),
        ('fingerB2' + side, f(hand_pt(J_B, -0.024, -0.004)), f(hand_pt(0.182, -0.026, -0.004)), 'fingerB1' + side),
        ('thumb1' + side, f(hand_pt(*TH1)), f(hand_pt(*TH2)), 'hand' + side),
        ('thumb2' + side, f(hand_pt(*TH2)), f(hand_pt(*(TH2 + (TH2 - TH1) * 0.9))), 'thumb1' + side),
        ('thigh' + side, f(HIP), f(KNEE), 'hips'),
        ('shin' + side, f(KNEE), f(ANK), 'thigh' + side),
        ('foot' + side, f(ANK), f(foot([(0, -0.15, 0.03)])[0]), 'shin' + side),
    ]
rig = Rig('KangshenRig', bones)
rig.bind(*MESH)

# ============================================================ 姿勢工具
SGN = {'_L': 1, '_R': -1}
MX = Matrix.Diagonal((-1, 1, 1))


def V3(*a):
    return Vector(a)


def side_vec(v, sd):
    return Vector((float(v[0]) * SGN[sd], float(v[1]), float(v[2])))


def fingers(p, sd, g):
    """g = (食中指根, 食中指節, 無名小指根, 無名小指節, 拇指對掌, 拇指內收, 拇指彎)；度"""
    a1, a2, b1, b2, op, ad, fl = g
    ax = lambda v, d: Matrix.Rotation(math.radians(d), 3, Vector(v))
    ms = {'fingerA1': ax((0, 1, 0), a1), 'fingerA2': ax((0, 1, 0), a2), 'fingerB1': ax((0, 1, 0), b1), 'fingerB2': ax((0, 1, 0), b2),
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


def gun_mat(pos, fwd, up=(0, 0, 1)):
    r = frame_from(Vector(fwd), Vector(up)) @ frame_from(Vector((0, -1, 0)), Vector((0, 0, 1))).transposed()
    return Matrix.Translation(Vector(pos)) @ r.to_4x4() @ Matrix.Translation(-GUN0)


def set_gun(p, G):
    p.local['weapon'] = p.D('chest').inverted() @ G


def mix_mat(a, b, k):
    la, qa, _ = a.decompose()
    lb, qb, _ = b.decompose()
    return Matrix.Translation(la.lerp(lb, k)) @ qa.slerp(qb, k).to_matrix().to_4x4()


# 手在槍上的位置（槍 rest 座標）：接觸點、手指方向、掌心方向
def anchor(c, f, n, u=0.066, w=0.021):
    f = Vector(f).normalized()
    n = Vector(n)
    n = (n - f * n.dot(f)).normalized()
    return GUN0 + Vector(c) - f * u - n * w, f, n


gn = Vector((0.88, -0.47, 0))
GRIP_R = anchor(Vector((0, 0.022, -0.046)) - gn * 0.019, (-0.47, -0.84, -0.24), gn, 0.064, 0.020)
GRIP_L = anchor((0.004, -0.262, BORE - 0.040), (-0.80, -0.58, 0.10), (0.10, 0, 1), 0.066, 0.022)
_pn = Vector((-0.90, -0.40, 0.16))
GRIP_P = anchor(Vector((0, 0.006, -0.062)) - _pn * 0.036, (0.30, -0.86, -0.40), _pn, 0.064, 0.020)      # 左手包覆右手
FG_P = (54, 60, 60, 66, 6, 20, 6)
FG_R = (62, 72, 74, 82, 36, 24, 20)
FG_L = (58, 48, 62, 52, 20, 0, 8)
FG_RELAX = (18, 22, 26, 30, 10, 8, 10)


def on_gun(G, a):
    r = G.to_3x3()
    return G @ a[0], r @ a[1], r @ a[2]


def hold(p, G, pr=(-0.7, 0.35, -0.8), pl=(0.55, 0.1, -0.9), right=True, left=True, fr=FG_R, fl=FG_L):
    if right:
        arm(p, '_R', *on_gun(G, GRIP_R), pr)
        fingers(p, '_R', fr)
    if left:
        arm(p, '_L', *on_gun(G, GRIP_L), pl)
        fingers(p, '_L', fl)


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
            ball = Vector((0, -0.13, -0.10))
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


# ============================================================ 第三人稱動畫
READY = (V3(-0.085, -0.245, 1.175), V3(0.62, -0.66, -0.42), V3(0.25, 0.10, 1))


def ready_gun(p, dpos=(0, 0, 0), fwd=None, up=None):
    """低持槍：以胸口為基準"""
    return p.D('chest') @ gun_mat(READY[0] + Vector(dpos), fwd or READY[1], up or READY[2])


def idle_base(p, t):
    b, b2 = sway(t), sway(t, 1, 0.9)
    p.rot('root')
    torso(p, (1, 1.0 * b, -14), (0.008 * b, 0.0, -0.022 + 0.004 * b2), (2 + 0.6 * b2, 0, 2), (1 - 1.2 * b2, 0, 2), (4, 0, 4), (-3 + 1.0 * b2, 0, 6 + 3 * sway(t, 1, 2.0)),
          (-0.01, -0.02, 0.003 * b2), (0.01, -0.01, 0.003 * b2))
    legs(p, (-0.015, -0.115, 0), (0.0, 0.085, 0), yaw=(-2, 22))


def idle(t):
    p = rig.pose()
    idle_base(p, t)
    G = ready_gun(p, (0, 0, 0.004 * sway(t, 1, 1.4)))
    set_gun(p, G)
    hold(p, G)
    return p


def run(t):
    p = rig.pose()
    a = 2 * math.pi * t
    s, c = math.sin(a), math.cos(a)
    c2 = math.cos(2 * a - 0.35)
    p.rot('root', move=(0, 0, 0.030 * max(0, math.cos(2 * a)) ** 1.5))
    torso(p, (10, -3 * s, -9 * c), (0.014 * s, -0.02, -0.060 + 0.020 * c2), (6, 2 * s, 6 * c), (4 + 1.5 * c2, 2 * s, 9 * c), (-6, 0, -2 * c), (-10 - 1.5 * c2, 0, -3 * c),
          (-0.01, -0.02, 0), (0.01, -0.01, 0))

    def leg(ph):
        """ph 0=前腳著地 0..0.42 支撐 0.42..1 擺盪 -> (y, z, 腳掌俯仰)"""
        y = keys(ph, (0, -0.27), (0.21, 0.02), (0.42, 0.32), (0.62, 0.30), (0.84, -0.24), (0.94, -0.31), (1, -0.27))
        z = keys(ph, (0, 0.0), (0.30, 0.0), (0.42, 0.045), (0.60, 0.33), (0.80, 0.20), (0.93, 0.05), (1, 0.0))
        pt = keys(ph, (0, -12), (0.10, 0), (0.28, 6), (0.42, 46), (0.62, 58), (0.82, 4), (1, -12))
        return y, z, pt
    l, r = leg(t % 1.0), leg((t + 0.5) % 1.0)
    legs(p, (-0.055, l[0], l[1]), (0.055, r[0], r[1]), (l[2], r[2]), (-8, -8), 0.10)
    G = ready_gun(p, (0.012 * s, 0.0, 0.03 + 0.014 * c2), V3(0.66, -0.66, -0.26 + 0.05 * c2))
    set_gun(p, G)
    hold(p, G)
    return p


def jump(t):
    p = rig.pose()
    f = sway(t)
    p.rot('root')
    torso(p, (8, 0, -8), (0, 0, 0.0), (6, 0, 2), (2, 0, 4), (0, 0, 2), (-6 + 1.5 * f, 0, 2), (0, -0.02, 0.01), (0, -0.01, 0.01))
    legs(p, (-0.04, -0.20, 0.25 + 0.015 * f), (0.04, 0.20, 0.17 - 0.015 * f), (14 + 4 * f, 40 - 4 * f), (-6, -6), 0.15)
    G = ready_gun(p, (0, -0.01, 0.045 + 0.008 * f), V3(0.68, -0.62, -0.10))
    set_gun(p, G)
    hold(p, G)
    return p


AIM_EYE = Vector(head_xf((-0.0385, -0.102, 1.6365)))                 # 右眼（rest）
AIM_POS = V3(0, 0, 0)                                       # 由頭部姿勢推得，見下方


def aim_pose(p, rec=0.0, up=0.0, br=0.0, hipz=0.0):
    """rec 後退公尺、up 槍口上揚度"""
    p.rot('root')
    lean = -rec * 90
    torso(p, (3, 0, -26), (0.0, -0.01 + rec * 0.35, -0.050 + hipz), (4 + lean * 0.7, 0, -2), (2 + lean + br, -2, -6), (9 - lean * 0.4, -9, 16), (1 - lean * 0.5, -11, 16),
          (0.0, -0.035, 0.012), (0.020, -0.030, 0.035 + rec * 0.2))
    legs(p, (-0.02, -0.17, 0), (0.02, 0.13, 0), yaw=(-2, 34), out=0.3)
    G = gun_mat(AIM_POS + V3(0, rec, up * 0.0008), R(x=-up).to_3x3() @ V3(0, -1, 0), (0, 0, 1))
    set_gun(p, G)
    hold(p, G, (-0.9, 0.25, -0.55), (0.35, 0.1, -1))
    return p


aim_probe = aim_pose(rig.pose())
AIM_POS = aim_probe.D('head') @ AIM_EYE + V3(-0.006, -0.075 - 0.070, -SCOPE_Z)     # 接目鏡在右眼前 7.5 公分
print('AIM_POS', AIM_POS)


def aim(t):
    return aim_pose(rig.pose(), 0.0, 0.0, 0.0)


def shoot_a(t):
    k = keys(t, (0, 0), (0.12, 1), (0.30, 0.55), (0.75, 0.04), (1, 0))
    u = keys(t, (0, 0), (0.18, 1), (0.45, 0.42), (0.85, 0.02), (1, 0))
    return aim_pose(rig.pose(), 0.085 * k, 13 * u, 0, -0.02 * k)


def dash(t):
    p = rig.pose()
    k = keys(t, (0, 0.55), (0.25, 1), (0.7, 0.9), (1, 0.35))
    p.rot('root')
    torso(p, (26 * k, 0, -16 * k), (0, -0.10 * k, -0.24 * k), (14 * k, 0, 2), (6 * k, 0, 6), (-12 * k, 0, 4), (-24 * k, 0, 6), (0, -0.02, 0), (0, -0.01, 0))
    legs(p, (0.0, -0.30 * k - 0.03, 0.02 * k), (0.01, 0.42 * k + 0.02, 0.05 * k), (0, 52 * k), (0, 12), 0.2)
    G = ready_gun(p, (0, 0.0, 0.03 * k), V3(0.62, -0.66, -0.30 + 0.62 * k))
    set_gun(p, G)
    hold(p, G)
    return p


# 招牌手勢：右前臂橫在胸前、手掌下折、食中指朝下；左手掌心朝前、食中指朝上
GES_R = (V3(-0.100, -0.385, 1.425), V3(0.20, -0.02, -1), V3(-0.38, 0.92, 0))
GES_L = (V3(0.090, -0.378, 1.218), V3(-0.05, -0.04, 1), V3(-0.10, -1, 0))
FG_GR = (-7, 3, 86, 98, 46, 30, 34)
FG_GL = (-7, 3, 86, 104, -58, 40, 4)
SLUNG = gun_mat((-0.030, 0.168, 1.105), (0.52, 0.03, 0.86), (0.86, 0.0, -0.52))


def lerp_t(a, b, k):
    return tuple(x.lerp(y, k) if isinstance(x, Vector) else x + (y - x) * k for x, y in zip(a, b))


def gesture_arms(p, G, k, bob=0.0, push=0.0, ref=None):
    """k=0 持槍、k=1 手勢；目標以胸口為基準"""
    D = p.D('chest')
    Dr = D.to_3x3()
    for sd, anc, tgt, fa, fb, pa, pb in (('_R', GRIP_R, GES_R, FG_R, FG_GR, V3(-0.7, 0.35, -0.8), V3(-1, 0.05, -0.12)),
                                         ('_L', GRIP_L, GES_L, FG_L, FG_GL, V3(0.55, 0.1, -0.9), V3(1, 0.10, -0.62))):
        g = on_gun(G, anc)
        h = (D @ (tgt[0] + V3(0, -push, bob)), Dr @ tgt[1], Dr @ tgt[2])
        w = lerp_t(g, h, k)
        arm(p, sd, w[0], w[1], w[2], pa.lerp(pb, k), scale=lerp(1.0, GES_SCALE, k))
        fingers(p, sd, lerp_t(fa, fb, k))


def gesture(t):
    p = rig.pose()
    k = keys(t, (0, 0), (0.17, 1), (0.82, 1), (1, 0))
    pop = keys(t, (0.10, 0), (0.22, 1), (0.42, 0.25), (0.85, 0), (1, 0))
    p.rot('root')
    b = sway(t, 2)
    torso(p, (1 - 3 * k, 0, -14 * (1 - k)), (0, 0, -0.022 - 0.012 * k + 0.012 * pop), (2 - 4 * k, 0, 2 * (1 - k)), (1 - 3 * k, 0, 2 * (1 - k)), (4 - 1 * k, 0, 4 * (1 - k)),
          (-3 + 3 * k, -4 * k, 6 * (1 - k)), (-0.01, -0.02 - 0.025 * k, 0.012 * k), (0.01, -0.01 - 0.035 * k, 0.012 * k))
    legs(p, (-0.015 + 0.02 * k, -0.115 * (1 - k) - 0.01 * k, 0), (-0.02 * k, 0.085 * (1 - k), 0), yaw=(-2, 22 - 20 * k))
    Gr = ready_gun(p)
    kg = keys(t, (0.02, 0), (0.20, 1), (0.80, 1), (0.98, 0))
    D = p.D('chest')
    mid = D @ gun_mat((-0.40, 0.02, 1.16), (0.25, -0.25, 0.80), (0.4, 0, -0.3))
    G = mix_mat(Gr, mid, kg * 2) if kg < 0.5 else mix_mat(mid, D @ SLUNG, kg * 2 - 1)
    set_gun(p, G)
    gesture_arms(p, Gr, k, 0.004 * b * k, 0.030 * pop)
    return p


def win(t):
    p = rig.pose()
    s = sway(t)
    bo = abs(sway(t, 1)) ** 1.4
    p.rot('root')
    torso(p, (-2, 4 * s, 5 * s), (0.022 * s, 0, -0.050 + 0.040 * bo), (-2, -3 * s, 0), (-2 - 2 * bo, -3 * s, -2 * s), (3, 0, -2 * s), (-2 - 3 * bo, 5 * s, -2 * s), (0, -0.035, 0.012 + 0.01 * bo),
          (0, -0.035, 0.012 + 0.01 * bo))
    legs(p, (0.01, -0.01, 0.03 * max(0, -s) ** 2), (-0.01, 0, 0.03 * max(0, s) ** 2), (16 * max(0, -s) ** 2, 16 * max(0, s) ** 2), (0, 0))
    set_gun(p, p.D('chest') @ SLUNG)
    gesture_arms(p, Matrix.Identity(4), 1.0, 0.018 * bo, 0.018 * bo)
    return p


def hit(t):
    p = rig.pose()
    k = keys(t, (0, 0.35), (0.16, 1), (0.45, 0.55), (1, 0))
    w = math.exp(-t * 4) * math.sin(t * 20)
    p.rot('root')
    torso(p, (1 - 12 * k, 3 * w, -14 - 8 * k), (0, 0.075 * k, -0.022 - 0.055 * k), (2 - 11 * k, 0, 2), (1 - 10 * k, 4 * w, 2 - 8 * k), (4 + 9 * k, 0, 4), (-3 + 18 * k, 6 * w, 6 + 10 * w),
          (-0.01, -0.02, 0.02 * k), (0.01, 0.01 * k, 0.02 * k))
    legs(p, (-0.015, -0.115 - 0.03 * k, 0.05 * k), (0.0, 0.085 + 0.10 * k, 0), (-14 * k, 10 * k), (-2, 22))
    G = ready_gun(p, (0.0, -0.02 * k, 0.05 * k), V3(0.62, -0.60, -0.42 + 0.55 * k))
    set_gun(p, G)
    hold(p, G)
    return p


LIFT = {}                                                   # 倒地時逐格貼地修正（第二輪才有值）


def lose(t):
    p = rig.pose()
    k = keys(t, (0.0, 0), (0.18, 0.13), (0.52, 1), (1, 1))
    kn = keys(t, (0, 0), (0.25, 1), (0.52, 0.35), (1, 0.28))
    b = keys(t, (0.50, 0), (0.60, 1), (0.72, 0), (1, 0))
    a = -84 * k
    piv = Vector((0, 0.10, 0.10))
    rot = R(x=a)
    off = piv - rot @ piv
    lift = LIFT.get(round(t * 1000), 0.0)
    p.rot('root', x=a, move=(off.x, off.y + 0.10 * k, off.z + lift + 0.045 * b))
    fl = keys(t, (0, 0), (0.45, 1), (0.60, 0.1), (1, 0))
    torso(p, (-6 * kn, 0, -10 * (1 - k)), (0, 0.02 * kn, -0.12 * kn * (1 - k) - 0.022), (-4 * kn + 4 * k, 0, 3 * k), (2 * k, 0, 4 * k), (10 * kn + 4 * k, 0, 0), (16 * fl - 4 * k, 0, 20 * k),
          (0, 0, 0.02 * k), (0, 0, 0.02 * k))
    legs(p, (0.03 * k, -0.10 * (1 - k) - 0.17 * k, 0.17 * k), (-0.05 * k, 0.08 * (1 - k) + 0.0 * k, 0.02 * k), (-10 * k, 20 * k), (6 * k, 20), 0.35)
    # 槍脫手，落在右側地上
    D = p.D('chest')
    G0 = ready_gun(p)
    g = keys(t, (0.10, 0), (0.55, 1), (1, 1))
    gz = keys(t, (0.10, 0), (0.30, 0.16), (0.55, 0), (0.64, 0.05), (0.73, 0), (1, 0))
    Gf = gun_mat((-0.52, 0.62, 0.052 + gz), (-0.32, -0.94, 0.0), (0.985, -0.17, 0.10))
    G = mix_mat(G0, Gf, g)
    set_gun(p, G)
    # 手臂：先鬆手，再攤開
    ka = keys(t, (0.08, 0), (0.50, 1), (1, 1))
    Dr = D.to_3x3()
    for sd, anc, fa, out_, up_ in (('_R', GRIP_R, FG_R, 0.46, 1.20), ('_L', GRIP_L, FG_L, 0.42, 1.06)):
        sg = SGN[sd]
        g_ = on_gun(G0, anc)
        h = (D @ V3(sg * out_, 0.045 + 0.02 * fl, up_), Dr @ V3(sg * 0.80, -0.10, -0.55), Dr @ V3(sg * 0.10, -1, 0.1))
        w = lerp_t(g_, h, ka)
        arm(p, sd, w[0], w[1], w[2], V3(-sg * -0.6, 0.35, -0.7).lerp(Dr @ V3(sg * 0.5, 0.35, 0.75), ka))
        fingers(p, sd, lerp_t(fa, FG_RELAX, ka))
    return p


# ============================================================ 第一人稱動畫（相機在 rest 的 eye，朝 -Y）
def cam(x, y, d):
    """相機座標（右, 上, 前）-> 模型座標"""
    return EYE + V3(-x, -d, y)


def cdir(x, y, d):
    return V3(-x, -d, y)


def fp_base(p, shR=(0.20, -0.30, 0.02), shL=(-0.095, -0.545, 0.395)):
    """身體保持 rest，肩膀搬到畫面外"""
    p.rot('root')
    for sd, sh in (('_R', shR), ('_L', shL)):
        p.rot('clavicle' + sd, move=cam(*sh) - side_vec(S, sd))


FP_POS, FP_FWD = (0.165, -0.128, 0.440), (-0.115, 0.045, 1.0)


def fp_gun(p, pos, fwd, roll=0.0, sh=None):
    fp_base(p, **(sh or {}))
    G = gun_mat(cam(*pos), cdir(*fwd), cdir(math.sin(math.radians(roll)), math.cos(math.radians(roll)), 0))
    set_gun(p, G)
    hold(p, G, V3(-0.75, 0.2, -0.75), V3(0.65, 0.3, -0.75))
    return G


def add3(a, b):
    return tuple(x + y for x, y in zip(a, b))


def fp_idle(t):
    p = rig.pose()
    b, b2 = sway(t), sway(t, 2, 0.6)
    fp_gun(p, add3(FP_POS, (0.0025 * b, 0.0035 * b2, 0)), add3(FP_FWD, (0.004 * b, 0.006 * b2, 0)), 3 + 0.6 * b)
    return p


def fp_run(t):
    p = rig.pose()
    a = 2 * math.pi * t
    s, c2 = math.sin(a), math.cos(2 * a)
    fp_gun(p, add3(FP_POS, (0.016 * s - 0.012, -0.022 + 0.013 * c2, -0.01)), add3(FP_FWD, (-0.30 + 0.03 * s, 0.015 + 0.02 * c2, 0)), 12 + 4 * s)
    return p


FP_AIM = (0.0, -SCOPE_Z - 0.030, 0.235)
AIM_SH = dict(shR=(0.22, -0.30, 0.02), shL=(-0.22, -0.34, 0.12))


def fp_aim(t):
    p = rig.pose()
    b, b2 = sway(t), sway(t, 2, 0.5)
    fp_gun(p, add3(FP_AIM, (0.0006 * b, 0.0008 * b2, 0)), (0, 0, 1), 0, AIM_SH)
    return p


def fp_shoot(t):
    p = rig.pose()
    k = keys(t, (0, 0), (0.12, 1), (0.32, 0.5), (0.78, 0.03), (1, 0))
    u = keys(t, (0, 0), (0.18, 1), (0.45, 0.40), (0.85, 0.02), (1, 0))
    fp_gun(p, add3(FP_AIM, (0.004 * u, -0.012 * u, -0.060 * k)), (0.012 * u, 0.155 * u, 1), 2.5 * u, AIM_SH)
    return p


def fp_dash(t):
    p = rig.pose()
    k = keys(t, (0, 0.2), (0.35, 1), (1, 0))
    fp_gun(p, add3(FP_POS, (0.035 * k, -0.050 * k, -0.02 * k)), add3(FP_FWD, (-0.24 * k, 0.10 * k, 0)), 3 + 20 * k)
    return p


FPG_R = (cam(0.067, 0.084, 0.400), cdir(-0.16, -1, 0.02), cdir(0.25, 0, -1))
FPG_L = (cam(-0.056, -0.090, 0.410), cdir(0.05, 1, 0.03), cdir(0.08, 0, 1))


def fp_gesture(t):
    p = rig.pose()
    k = keys(t, (0, 0), (0.18, 1), (0.82, 1), (1, 0))
    pop = keys(t, (0.10, 0), (0.24, 1), (0.45, 0.2), (0.85, 0), (1, 0))
    fp_base(p, lerp_t((0.20, -0.30, 0.02), (0.374, -0.108, 0.018), k), lerp_t((-0.095, -0.545, 0.395), (-0.34, -0.32, 0.08), k))
    G0 = gun_mat(cam(*FP_POS), cdir(*FP_FWD), cdir(math.sin(math.radians(3)), math.cos(math.radians(3)), 0))
    G1 = gun_mat(cam(0.42, -0.85, 0.10), cdir(0.25, -0.7, 1), cdir(0.5, 1, 0))
    set_gun(p, mix_mat(G0, G1, keys(t, (0, 0), (0.16, 1), (0.84, 1), (1, 0))))
    for sd, anc, tgt, fa, fb, pa, pb in (('_R', GRIP_R, FPG_R, FG_R, FG_GR, V3(-0.75, 0.2, -0.75), cdir(1, -0.05, 0.10)),
                                         ('_L', GRIP_L, FPG_L, FG_L, FG_GL, V3(0.65, 0.3, -0.75), cdir(-1, -0.55, 0.0))):
        g = on_gun(G0, anc)
        h = (tgt[0] + cdir(0, 0.003 * sway(t, 2), -0.035 * pop), tgt[1], tgt[2])
        w = lerp_t(g, h, k)
        arm(p, sd, w[0], w[1], w[2], pa.lerp(pb, k))
        fingers(p, sd, lerp_t(fa, fb, k))
    return p


# ============================================================ 手槍、閃光彈動作
def hold_pistol(p, G, left=1.0, away=None, pr=(-0.75, 0.15, -0.8), pl=(0.75, 0.15, -0.8)):
    """left=0 時左手移到 away（位置, 手指, 掌心）"""
    arm(p, '_R', *on_gun(G, GRIP_R), pr)
    fingers(p, '_R', FG_R)
    w = on_gun(G, GRIP_P)
    if left < 1:
        w = lerp_t(away, w, left)
    arm(p, '_L', *w, pl)
    fingers(p, '_L', lerp_t(FG_RELAX, FG_P, left))


def pistol_pose(p, rec=0.0, up=0.0, dz=0.0, left=1.0, tilt=0.0, away=None):
    p.rot('root')
    torso(p, (2, 0, -6), (0, -0.01, -0.030), (5, 0, 1), (4 - rec * 60, 0, 3), (4, 0, 2), (-4, 0, 0), (-0.005, -0.030, 0.010), (0.005, -0.030, 0.010))
    legs(p, (-0.015, -0.130, 0), (0.01, 0.100, 0), yaw=(-2, 22))
    e = p.D('head') @ AIM_EYE
    G = gun_mat(V3(-0.012, e.y - 0.440 + rec, e.z - 0.092 + dz + up * 0.0006), R(x=-up).to_3x3() @ V3(0, -1, 0), (math.sin(math.radians(tilt)), 0, math.cos(math.radians(tilt))))
    set_gun(p, G)
    hold_pistol(p, G, left, away)
    return p


def pistol_a(t):
    return pistol_pose(rig.pose(), dz=0.003 * sway(t))


def pshoot(t):
    k = keys(t, (0, 0), (0.16, 1), (0.5, 0.35), (1, 0))
    return pistol_pose(rig.pose(), 0.035 * k, 11 * k)


def preload(t):
    k = keys(t, (0, 0), (0.12, 1), (0.82, 1), (1, 0))
    h = keys(t, (0, 1), (0.14, 0.9), (0.32, 0), (0.52, 0), (0.70, 0.95), (0.76, 1), (1, 1))
    p = rig.pose()
    pistol_pose(p)
    D = p.D('chest')
    away = (D @ V3(0.20, -0.16, 0.99), D.to_3x3() @ V3(-0.2, -0.5, -0.8), D.to_3x3() @ V3(-0.9, 0.2, 0))
    return pistol_pose(p, 0.10 * k, 16 * k + 5 * keys(t, (0.68, 0), (0.74, 1), (0.84, 0)), -0.10 * k, h, -22 * k, away)


def throw_path(t):
    """0 收在槍上 → 舉到耳後 → 往前甩 → 收回"""
    return (keys(t, (0, 0), (0.26, 1), (1, 1)), keys(t, (0.26, 0), (0.46, 1), (1, 1)), keys(t, (0.62, 0), (1, 1)))


def throw(t):
    p = rig.pose()
    a, b, c = throw_path(t)
    w = a * (1 - b)
    p.rot('root')
    torso(p, (1 + 4 * b * (1 - c), 0, -8), (0, -0.03 * b * (1 - c), -0.026), (2, 0, 14 * w - 8 * b * (1 - c)), (2 + 6 * b * (1 - c), 0, 16 * w - 14 * b * (1 - c)), (2, 0, -8 * w), (-3, 0, -6 * w), (-0.01, -0.02, 0.03 * a * (1 - c)),
          (0.01, -0.01, 0))
    legs(p, (-0.015, -0.115, 0), (0.0, 0.085, 0), yaw=(-2, 22))
    G = ready_gun(p)
    set_gun(p, G)
    arm(p, '_R', *on_gun(G, GRIP_R), (-0.7, 0.35, -0.8))
    fingers(p, '_R', FG_R)
    D = p.D('chest')
    r = D.to_3x3()
    g0 = on_gun(G, GRIP_L)
    back = (D @ V3(0.330, 0.060, 1.560), r @ V3(-0.10, 0.45, 0.90), r @ V3(-0.35, -0.90, 0.30))
    fore = (D @ V3(0.170, -0.500, 1.470), r @ V3(-0.05, -0.95, 0.10), r @ V3(-0.15, -0.10, -1))
    q = lerp_t(lerp_t(lerp_t(g0, back, a), fore, b), g0, c)
    arm(p, '_L', q[0], q[1], q[2], V3(0.9, 0.5, -0.5).lerp(V3(0.55, 0.1, -0.9), max(b, 1 - a)))
    fingers(p, '_L', lerp_t(lerp_t(FG_L, (62, 60, 64, 62, 40, 6, 14), a * (1 - b)), FG_L, c) if b < 0.5 else lerp_t(FG_RELAX, FG_L, c))
    return p


FPP_POS, FPP_FWD = (0.062, -0.122, 0.430), (-0.045, 0.030, 1.0)
P_SH = dict(shR=(0.21, -0.32, 0.02), shL=(-0.21, -0.36, 0.06))


def fp_pist(p, pos=FPP_POS, fwd=FPP_FWD, roll=2.0, left=1.0, away=None):
    fp_base(p, **P_SH)
    G = gun_mat(cam(*pos), cdir(*fwd), cdir(math.sin(math.radians(roll)), math.cos(math.radians(roll)), 0))
    set_gun(p, G)
    hold_pistol(p, G, left, away, V3(-0.8, 0.15, -0.7), V3(0.8, 0.15, -0.7))
    return p


def fp_pistol(t):
    b, b2 = sway(t), sway(t, 2, 0.6)
    return fp_pist(rig.pose(), add3(FPP_POS, (0.0016 * b, 0.0024 * b2, 0)), add3(FPP_FWD, (0.003 * b, 0.004 * b2, 0)), 2 + 0.5 * b)


def fp_prun(t):
    a = 2 * math.pi * t
    s, c2 = math.sin(a), math.cos(2 * a)
    return fp_pist(rig.pose(), add3(FPP_POS, (0.012 * s, -0.012 + 0.009 * c2, -0.01)), add3(FPP_FWD, (-0.05 + 0.02 * s, 0.05 + 0.02 * c2, 0)), 5 + 3 * s)


def fp_pshoot(t):
    k = keys(t, (0, 0), (0.18, 1), (0.5, 0.35), (1, 0))
    return fp_pist(rig.pose(), add3(FPP_POS, (0, 0.008 * k, -0.040 * k)), add3(FPP_FWD, (0.01 * k, 0.17 * k, 0)), 2 + 2 * k)


def fp_reload(t):
    k = keys(t, (0, 0), (0.12, 1), (0.82, 1), (1, 0))
    h = keys(t, (0, 1), (0.14, 0.9), (0.30, 0), (0.52, 0), (0.70, 0.95), (0.76, 1), (1, 1))
    j = keys(t, (0.68, 0), (0.74, 1), (0.84, 0))
    away = (cam(-0.10, -0.46, 0.26), cdir(0.2, 0.9, 0.35), cdir(0.8, 0, -0.5))
    return fp_pist(rig.pose(), add3(FPP_POS, (-0.012 * k, 0.040 * k + 0.012 * j, -0.045 * k)), add3(FPP_FWD, (-0.20 * k, 0.32 * k + 0.05 * j, 0)), 2 + 24 * k, h, away)


def fp_throw(t):
    p = rig.pose()
    a, b, c = throw_path(t)
    e = min(a, 1 - c)
    fp_base(p, (0.20, -0.30, 0.02), lerp_t((-0.095, -0.545, 0.395), (-0.30, -0.30, 0.04), e))
    G = gun_mat(cam(*add3(FP_POS, (0.05 * e, -0.10 * e, -0.03 * e))), cdir(*add3(FP_FWD, (-0.15 * e, -0.10 * e, 0))), cdir(math.sin(math.radians(3 + 10 * e)), math.cos(math.radians(3 + 10 * e)), 0))
    set_gun(p, G)
    arm(p, '_R', *on_gun(G, GRIP_R), V3(-0.75, 0.2, -0.75))
    fingers(p, '_R', FG_R)
    low = (cam(-0.24, -0.46, 0.24), cdir(0.2, 1, 0.2), cdir(0.75, 0, 0.6))
    up_ = (cam(-0.215, -0.075, 0.330), cdir(0.10, 1, -0.10), cdir(0.55, 0.10, 0.85))
    fore = (cam(-0.090, -0.020, 0.520), cdir(0.15, 0.35, 1), cdir(0.2, -1, 0.2))
    q = lerp_t(lerp_t(lerp_t(low, up_, a), fore, b), low, c)
    arm(p, '_L', q[0], q[1], q[2], cdir(-0.8, -0.8, -0.2))
    fingers(p, '_L', (62, 60, 64, 62, 40, 6, 14) if b < 0.5 else FG_RELAX)
    return p


#        名稱       秒    函式    取樣 循環
CLIPS = [('idle', 2.4, idle, 2, True), ('run', 0.6, run, 1, True), ('jump', 0.6, jump, 1, True), ('aim', 1.0, aim, 6, True),
         ('shoot', 0.45, shoot_a, 1, False), ('dash', 0.3, dash, 1, False), ('gesture', 1.1, gesture, 1, False), ('hit', 0.4, hit, 1, False),
         ('win', 1.2, win, 1, True), ('lose', 1.3, lose, 1, False),
         ('fp_idle', 2.4, fp_idle, 2, True), ('fp_run', 0.6, fp_run, 1, True), ('fp_aim', 2.4, fp_aim, 3, True), ('fp_shoot', 0.45, fp_shoot, 1, False),
         ('fp_dash', 0.3, fp_dash, 1, False), ('fp_gesture', 1.1, fp_gesture, 1, False),
         ('pistol', 2.0, pistol_a, 3, True), ('pshoot', 0.2, pshoot, 1, False), ('preload', 1.4, preload, 1, False), ('throw', 0.5, throw, 1, False),
         ('fp_pistol', 2.4, fp_pistol, 2, True), ('fp_prun', 0.6, fp_prun, 1, True), ('fp_pshoot', 0.2, fp_pshoot, 1, False), ('fp_reload', 1.4, fp_reload, 1, False), ('fp_throw', 0.5, fp_throw, 1, False)]


def world_verts(obs):
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in obs:
        ev = o.evaluated_get(dg)
        out.append(rk.co_array(ev))
    return np.concatenate(out)


# 倒地：第一輪量測最低點，第二輪補償，避免陷入地面或浮空
n_l = round(1.3 * rk.FPS)
for _ in range(2):
    for fr in range(n_l + 1):
        t = fr / n_l
        rig.apply(lose(t))
        bpy.context.view_layer.update()
        lo = world_verts(MESH[:3])[:, 2].min()
        key = round(t * 1000)
        b = keys(t, (0.50, 0), (0.60, 1), (0.72, 0), (1, 0))
        LIFT[key] = LIFT.get(key, 0.0) - lo + 0.045 * b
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
    exact_time(OUT, {'shoot': 0.45, 'fp_shoot': 0.45})
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'assets', 'kangshen.blend'))
    print('EYE', tuple(EYE), 'MUZZLE', tuple(muz))


# ============================================================ 預覽
def rest(on):
    rig.ob.data.pose_position = 'REST' if on else 'POSE'


def visible(names):
    for o in MESH:
        o.hide_render = o.name not in names


ALL = ['K_Body', 'K_Head', 'K_Arms', 'K_Gun']


def previews(out, sets):
    os.makedirs(out, exist_ok=True)
    cam_o, extra = rk.studio(res=(420, 640))
    floor = next(o for o in extra if o.name.startswith('_Floor'))
    sc = bpy.context.scene
    tag = os.getpid()

    def res(w, h):
        sc.render.resolution_x, sc.render.resolution_y = w, h

    def sheet(shots, name, cols):
        """shots: [(clip 或 None, 格, dict(shoot 參數))]"""
        ps = []
        for clip, fr, kw in shots:
            rest(clip is None)
            if clip:
                rig.show(clip, fr)
            f = os.path.join(out, f'_{tag}_{len(ps)}.png')
            rk.shoot(cam_o, f, **kw)
            ps.append(f)
        rk.contact_sheet(ps, os.path.join(out, name + '.png'), cols)
        print('SHEET', name)

    if 'views' in sets:
        visible(ALL[:3])
        sheet([(None, 0, dict(yaw=y, pitch=1, dist=9, target=(0, 0, 0.90), ortho=1.95)) for y in (0, 90, 180)], 'views_rest', 3)
        visible(ALL)
        sheet([(c, f, dict(yaw=y, pitch=4, dist=9, target=(0, 0, 0.92), ortho=2.0)) for c, f, y in (('gesture', 15, 0), ('idle', 0, 0), ('idle', 0, 90), ('idle', 0, 180))], 'views_pose', 4)
    q = dict(yaw=38, pitch=10, dist=6.2, target=(0, 0, 0.92), lens=100)
    qs = dict(yaw=90, pitch=3, dist=6.2, target=(0, -0.1, 0.92), lens=100)
    qf = dict(yaw=0, pitch=4, dist=6.2, target=(0, 0, 0.92), lens=100)
    if 'anims1' in sets:
        res(330, 380)
        L = [('idle', 0, q), ('idle', 36, qf)] + [('run', f, q) for f in (0, 4, 9, 13)] + [('run', f, qs) for f in (0, 4, 7, 9, 13, 16)] \
            + [('jump', 0, q), ('jump', 9, qs), ('aim', 0, q), ('aim', 0, qs), ('aim', 0, qf), ('shoot', 2, qs), ('shoot', 5, q), ('dash', 3, q), ('dash', 3, qs), ('dash', 9, qs)]
        sheet(L, 'anims1', 6)
    if 'anims2' in sets:
        res(330, 380)
        ql = dict(yaw=50, pitch=14, dist=7.6, target=(0, 0.5, 0.75), lens=95)
        L = [('gesture', f, q) for f in (0, 2, 4, 6, 15, 29)] + [('gesture', 15, qf), ('gesture', 15, qs), ('gesture', 15, dict(q, yaw=150)), ('hit', 2, q), ('hit', 2, qs), ('hit', 7, q)] \
            + [('win', f, q) for f in (0, 9, 27)] + [('lose', f, ql) for f in (3, 8, 13, 18, 21, 39)] + [('lose', 39, dict(ql, yaw=0, pitch=35)), ('lose', 14, dict(qs, target=(0, .4, .8), lens=80)), ('lose', 39, dict(qs, target=(0, .6, .6), lens=80))]
        sheet(L, 'anims2', 6)
    if 'fp' in sets:
        visible(['K_Arms', 'K_Gun'])
        floor.hide_render = True
        res(480, 270)
        c = cam_o.data
        ps = []
        for clip, fr in (('fp_idle', 0), ('fp_run', 0), ('fp_run', 5), ('fp_aim', 0), ('fp_shoot', 2), ('fp_shoot', 6), ('fp_dash', 3), ('fp_gesture', 2), ('fp_gesture', 4), ('fp_gesture', 7),
                         ('fp_gesture', 16), ('fp_gesture', 30)):
            rest(False)
            rig.show(clip, fr)
            cam_o.location = EYE
            cam_o.rotation_euler = Vector((0, -1, 0)).to_track_quat('-Z', 'Y').to_euler()
            c.type = 'PERSP'
            c.sensor_fit = 'VERTICAL'
            c.angle = math.radians(60)
            c.clip_start = 0.02
            f = os.path.join(out, f'_{tag}_{len(ps)}.png')
            sc.render.filepath = f
            bpy.ops.render.render(write_still=True)
            ps.append(f)
        rk.contact_sheet(ps, os.path.join(out, 'fp.png'), 3)
        c.sensor_fit = 'AUTO'
        floor.hide_render = False
        visible(ALL)
        print('SHEET fp')
    if 'pistol' in sets:
        res(400, 400)
        P = ['K_Body', 'K_Head', 'K_Arms', 'K_Pistol']
        visible(P)
        near_ = dict(pitch=6, dist=4, target=(0, -0.25, 1.40), ortho=0.95)
        sheet([('pistol', 0, dict(near_, yaw=y)) for y in (0, 40, 90, -60)] + [('preload', f, dict(near_, yaw=40)) for f in (8, 18, 30, 40)], 'pistol', 4)
        visible(ALL + ['K_Flash'])
        sheet([('throw', f, dict(q, yaw=y)) for y in (30, 100) for f in (2, 4, 6, 10)], 'throw', 4)
        visible(['K_Pistol'])
        sheet([(None, 0, dict(yaw=y, pitch=pt, dist=4, target=GUN0 + V3(0, -0.04, -0.02), ortho=0.30)) for y, pt in ((-90, 0), (90, 0), (-50, 25), (0, 10))], 'pistol_mesh', 4)
        floor.hide_render = True
        res(480, 270)
        c, ps = cam_o.data, []
        for clip, fr in (('fp_pistol', 0), ('fp_prun', 4), ('fp_pshoot', 1), ('fp_reload', 8), ('fp_reload', 18), ('fp_reload', 31), ('fp_throw', 2), ('fp_throw', 4), ('fp_throw', 6), ('fp_throw', 8), ('fp_throw', 11), ('fp_throw', 13)):
            visible(['K_Arms', 'K_Flash', 'K_Gun'] if clip == 'fp_throw' else ['K_Arms', 'K_Pistol'])
            rest(False)
            rig.show(clip, fr)
            cam_o.location = EYE
            cam_o.rotation_euler = Vector((0, -1, 0)).to_track_quat('-Z', 'Y').to_euler()
            c.type, c.sensor_fit, c.angle, c.clip_start = 'PERSP', 'VERTICAL', math.radians(60), 0.02
            f = os.path.join(out, f'_{tag}_{len(ps)}.png')
            sc.render.filepath = f
            bpy.ops.render.render(write_still=True)
            ps.append(f)
        rk.contact_sheet(ps, os.path.join(out, 'fp_pistol.png'), 3)
        c.sensor_fit = 'AUTO'
        floor.hide_render = False
        visible(ALL)
        print('SHEET pistol')
    if 'face' in sets:
        visible(ALL[:3])
        res(560, 560)
        sheet([(None, 0, dict(yaw=y, pitch=pt, dist=3, target=(0, 0, 1.60), ortho=0.50)) for y, pt in ((0, 0), (35, 5), (90, 0), (180, 10), (-60, 20), (20, -12))], 'face', 3)
        visible(ALL)
    if 'text' in sets:
        visible(ALL[:3])
        res(620, 700)
        sheet([(None, 0, dict(yaw=y, pitch=0, dist=4, target=(0, 0, 1.16), ortho=0.78)) for y in (0, 180, 60)]
              + [(None, 0, dict(yaw=y, pitch=pt, dist=4, target=(0, 0, 0.42), ortho=0.98)) for y, pt in ((0, 4), (60, 12), (180, 4))], 'text', 3)
        visible(ALL)
    if 'gesture' in sets:
        res(620, 560)
        sheet([('gesture', 15, dict(yaw=y, pitch=pt, dist=4, target=(0, -0.2, 1.33), ortho=0.80)) for y, pt in ((0, 0), (30, 8), (-35, 8))]
              + [('idle', 0, dict(yaw=10, pitch=8, dist=4, target=(0, -0.2, 1.12), ortho=0.80)), ('aim', 0, dict(yaw=-70, pitch=8, dist=4, target=(0, -0.3, 1.45), ortho=0.9)),
                 ('aim', 0, dict(yaw=60, pitch=5, dist=4, target=(0, -0.3, 1.45), ortho=0.9))], 'gesture', 3)
    if 'gun' in sets:
        visible(['K_Gun'])
        res(1100, 420)
        t = GUN0 + V3(0, -0.28, 0.02)
        sheet([(None, 0, dict(yaw=y, pitch=pt, dist=4, target=t, ortho=1.34)) for y, pt in ((-90, 0), (90, 0), (-60, 25))], 'gun', 1)
        visible(ALL)
    if 'far' in sets:
        res(400, 480)
        sheet([(c, f, dict(yaw=y, pitch=4, dist=6, target=(0, 0, 1.0), lens=18 / math.tan(math.radians(60) / 2) * 720 / 240 )) for c, f, y in
               (('gesture', 15, 0), ('gesture', 15, 30), ('gesture', 15, -30), ('win', 9, 0))], 'far', 4)
    if 'check' in sets:
        check()


def check():
    """數值檢查：貼地、第一人稱近裁切、袖口是否入鏡、手是否貼槍"""
    for n, s_, fn, st, lp in CLIPS:
        N = round(s_ * rk.FPS)
        lo, hi, near, shoulder = 9, -9, 9, 0                # shoulder: 袖子入鏡的頂點數
        MISS.clear()
        for fr in range(N + 1):
            fn(fr / N)
        miss = max(MISS)
        for fr in range(N + 1):
            rig.show(n, fr)
            if n.startswith('fp_'):
                va, vg = world_verts([OBS['K_Arms']]), world_verts([OBS['K_Gun']])
                rest_a = rk.co_array(OBS['K_Arms'])
                m = np.abs(rest_a[:, 0])
                s = (np.stack([m, rest_a[:, 1], rest_a[:, 2]], 1) - S) @ AD
                for arr, is_arm in ((va, True), (vg, False)):
                    q = arr - np.array(EYE)
                    d, x, y = -q[:, 1], -q[:, 0], q[:, 2]
                    see = (d > 0.005) & (np.abs(x) < d * 1.0264 * 1.03) & (np.abs(y) < d * 0.5774 * 1.03)
                    if see.any():
                        near = min(near, d[see].min())
                    if is_arm:
                        shoulder += int((see & (s < 0.21)).sum())
            else:
                z = world_verts(MESH[:4])[:, 2]
                lo, hi = min(lo, z.min()), max(z.min(), hi)
        print('CHECK', n, f'near={near:.3f} sleeve_in_view={shoulder}' if n.startswith('fp_') else f'minz={lo:.3f}..{hi:.3f}', f'手與目標最大誤差 {miss * 1000:.1f} mm')


if MODE == 'preview':
    previews(ARGS[1], ARGS[2].split(','))
