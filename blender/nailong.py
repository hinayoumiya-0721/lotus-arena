"""奶蛙：SDF 平滑融合建出一體成型的身體 -> 減面 -> 綁骨架 -> 動畫 -> GLB
用法: blender -b -P blender/nailong.py -- [preview目錄]
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
import numpy as np
import openvdb
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import rigkit as rk
from rigkit import R, Rig, ease, keys, smoothstep, srgb

ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'assets', 'nailong.glb')
PREVIEW = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else None
MODE = sys.argv[-1] if sys.argv[-1] in ('views', 'anims') else 'all'
TARGET_TRIS = 4600

rk.clean()
rk.SCALED = {'belly'}

# ------------------------------------------------------------ 三視圖量測（公尺）
# z, 半寬, 前緣y, 後緣y
PROFILE = np.array([
    (0.47, 0.004, -0.004, 0.06),
    (0.50, 0.13, -0.06, 0.14),
    (0.55, 0.23, -0.13, 0.21),
    (0.63, 0.33, -0.21, 0.285),
    (0.76, 0.418, -0.29, 0.342),
    (0.91, 0.466, -0.343, 0.372),
    (1.06, 0.476, -0.352, 0.378),
    (1.26, 0.435, -0.322, 0.362),
    (1.41, 0.362, -0.262, 0.322),
    (1.50, 0.306, -0.212, 0.288),
    (1.58, 0.262, -0.178, 0.253),
    (1.65, 0.232, -0.172, 0.230),
    (1.74, 0.205, -0.190, 0.214),
    (1.84, 0.190, -0.200, 0.196),
    (1.91, 0.160, -0.170, 0.168),
    (1.96, 0.108, -0.112, 0.116),
    (1.985, 0.05, -0.05, 0.056),
    (1.992, 0.004, -0.004, 0.004),
])
AD = np.array([0.766, 0.0, -0.643])              # rest 手臂方向（左）
S = np.array([0.25, 0.02, 1.43])
E = S + AD * 0.38
W = E + AD * 0.32
HIP, KNEE, ANK = np.array([0.165, 0.03, 0.60]), np.array([0.225, 0.015, 0.34]), np.array([0.285, 0.04, 0.095])
SPLAY = math.radians(28)


def pchip(x, y, q):
    h = np.diff(x)
    d = np.diff(y) / h
    m = np.zeros_like(y)
    for i in range(1, len(x) - 1):
        if d[i - 1] * d[i] > 0:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    m[0], m[-1] = d[0], d[-1]
    q = np.clip(q, x[0], x[-1])
    i = np.clip(np.searchsorted(x, q) - 1, 0, len(x) - 2)
    t = (q - x[i]) / h[i]
    return ((1 + 2 * t) * (1 - t) ** 2 * y[i] + t * (1 - t) ** 2 * h[i] * m[i]
            + t * t * (3 - 2 * t) * y[i + 1] + t * t * (t - 1) * h[i] * m[i + 1])


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def d_torso(p):
    z = p[..., 2]
    zz = np.clip(z, PROFILE[0, 0], PROFILE[-1, 0])
    rx = pchip(PROFILE[:, 0], PROFILE[:, 1], zz)
    yf = pchip(PROFILE[:, 0], PROFILE[:, 2], zz)
    yb = pchip(PROFILE[:, 0], PROFILE[:, 3], zz)
    cy, ry = (yf + yb) / 2, np.maximum((yb - yf) / 2, 0.004)
    q = np.sqrt((p[..., 0] / rx) ** 2 + ((p[..., 1] - cy) / ry) ** 2)
    d = (q - 1) * np.minimum(rx, ry)
    return np.where(z == zz, d, np.hypot(np.maximum(d, 0), z - zz))


def seg(p, a, b):
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * ab, axis=-1), t


def cone(p, a, b, ra, rb):
    d, t = seg(p, a, b)
    return d - (ra + (rb - ra) * t)


def ellipsoid(p, c, r, axes=None):
    q = p - c
    if axes is not None:
        q = q @ np.array(axes).T
    k = np.linalg.norm(q / np.array(r), axis=-1)
    return (k - 1) * min(r)


def d_arm(p):
    d = smin(cone(p, S, E, 0.125, 0.082), cone(p, E, W, 0.082, 0.052), 0.03)
    axes = [AD, (0, 1, 0), np.cross(AD, (0, 1, 0))]
    hand = ellipsoid(p, W + AD * 0.095, (0.112, 0.078, 0.052), axes)
    th = cone(p, W + AD * 0.045 + np.array([0, -0.045, 0]), W + AD * 0.115 + np.array([0, -0.10, 0]), 0.028, 0.024)
    return smin(d, smin(hand, th, 0.035), 0.035)


def d_leg(p):
    d = smin(cone(p, HIP, KNEE, 0.165, 0.105), cone(p, KNEE, ANK, 0.105, 0.058), 0.04)
    q = p * np.array([1, 1, 1.55])
    heel = np.array([ANK[0] - 0.02, ANK[1] + 0.03, 0.062])
    foot = None
    for a, L in ((-24, 0.29), (0, 0.33), (24, 0.29)):
        an = SPLAY + math.radians(a)
        tip = heel + np.array([math.sin(an) * L, -math.cos(an) * L, -0.006])
        c = cone(q, heel, tip, 0.062, 0.042)
        foot = c if foot is None else smin(foot, c, 0.055)
    return smin(d, foot / 1.3, 0.05)


def mirror(p):
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    return q


def sdf(p):
    m = mirror(p)
    d = d_torso(p)
    d = smin(d, ellipsoid(p, np.array([0, -0.165, 1.785]), (0.142, 0.088, 0.062)), 0.05)   # 吻部
    d = smin(d, d_leg(m), 0.07)
    d = smin(d, d_arm(m), 0.075)
    return d


# ------------------------------------------------------------ 身體網格
VOX = 0.02
lo = np.array([-1.12, -0.62, -0.06])
dims = np.ceil((np.array([1.12, 0.56, 2.08]) - lo) / VOX).astype(int)
gx, gy, gz = [lo[i] + VOX * np.arange(dims[i]) for i in range(3)]
P = np.stack(np.meshgrid(gx, gy, gz, indexing='ij'), -1)
F = np.concatenate([sdf(P[i:i + 16]) for i in range(0, dims[0], 16)], 0)
grid = openvdb.FloatGrid(background=1.0)
grid.copyFromArray(F.astype(np.float32))
pts, tris, quads = grid.convertToPolygons(isovalue=0.0, adaptivity=0.0)
verts = lo + pts * VOX
faces = [tuple(int(i) for i in f[::-1]) for f in np.concatenate([quads]).tolist()] + [tuple(int(i) for i in f[::-1]) for f in tris.tolist()]
faces = [tuple(map(int, f)) for f in faces]
body = rk.mesh_object('Body', verts, faces)
# 法線朝外
bm_n = rk.no_array(body)
c = rk.co_array(body)
eps = 1e-3
if np.mean(np.sum(bm_n * (c - np.array([0, 0, 1.0])), 1)) < 0:
    body.data.flip_normals()
mod = body.modifiers.new('sm', 'SMOOTH')
mod.factor, mod.iterations = 0.5, 4
rk.apply_modifier(body, mod)
mod = body.modifiers.new('tri', 'TRIANGULATE')
rk.apply_modifier(body, mod)
mod = body.modifiers.new('dec', 'DECIMATE')
mod.ratio = TARGET_TRIS / rk.tri_count(body)
mod.use_symmetry = True
rk.apply_modifier(body, mod)
import bmesh
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.001)
bmesh.ops.triangulate(bm, faces=bm.faces)
# 清掉重複面、孤立碎片
bm.verts.index_update()
seen, dup = {}, []
for f in bm.faces:
    k = frozenset(v.index for v in f.verts)
    if k in seen:
        dup += [f, seen[k]]      # 兩面相疊的翻折：兩面都刪
    seen[k] = f
bmesh.ops.delete(bm, geom=list(set(dup)), context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if len(e.link_faces) == 1], sides=8)
bmesh.ops.triangulate(bm, faces=bm.faces)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bad = [e for e in bm.edges if len(e.link_faces) != 2]
print('NON-MANIFOLD', len(bad), 'DUP', len(dup))
bm.to_mesh(body.data)
bm.free()
print('VALIDATE changed', body.data.validate(verbose=False))
# 腳底貼平
co = rk.co_array(body)
co[:, 2] = np.maximum(co[:, 2], 0.0)
body.data.vertices.foreach_set('co', co.ravel())
body.data.update()
body.data.polygons.foreach_set('use_smooth', [True] * len(body.data.polygons))
co, no = rk.co_array(body), rk.no_array(body)
print('BODY tris', rk.tri_count(body))

# ------------------------------------------------------------ 顏色：LUT 貼圖 + 頂點 AO
zz = np.clip(co[:, 2], PROFILE[0, 0], PROFILE[-1, 0])
cy = (pchip(PROFILE[:, 0], PROFILE[:, 2], zz) + pchip(PROFILE[:, 0], PROFILE[:, 3], zz)) / 2
rx = pchip(PROFILE[:, 0], PROFILE[:, 1], zz)
ry = (pchip(PROFILE[:, 0], PROFILE[:, 3], zz) - pchip(PROFILE[:, 0], PROFILE[:, 2], zz)) / 2
theta = np.arctan2(np.abs(co[:, 0]) / rx, -(co[:, 1] - cy) / ry)
m = mirror(co)
da, dl, dt = d_arm(m), d_leg(m), d_torso(co)
zc, h_up, h_dn = 1.10, 0.315, 0.29
vv = np.where(co[:, 2] > zc, (co[:, 2] - zc) / h_up, (zc - co[:, 2]) / h_dn)
belly = 1 - (np.abs(theta / math.radians(68)) ** 2.3 + np.abs(vv) ** 2.3) ** (1 / 2.3)
belly = np.where((da < dt - 0.02), -0.6, belly)
s_arm = (m - S) @ AD
dark_hand = np.where(da < dt - 0.02, smoothstep(0.50, 0.74, s_arm), 0)
dark_foot = np.where(dl < dt, 1 - smoothstep(0.07, 0.19, co[:, 2]), 0)
dark = np.maximum(dark_hand, dark_foot)
uv = np.stack([0.5 + 0.5 * np.clip(belly, -1, 1), 0.02 + 0.96 * dark], 1)
layer = body.data.uv_layers.new(name='UV')
li = np.empty(len(body.data.loops), dtype=np.int32)
body.data.loops.foreach_get('vertex_index', li)
layer.data.foreach_set('uv', uv[li].astype(np.float32).ravel())

LW, LH = 256, 64
YEL, BEL, DRK = np.array([255, 203, 48.]), np.array([240, 221, 199.]), np.array([92, 79, 64.])
u = (np.arange(LW) + .5) / LW
v = (np.arange(LH) + .5) / LH
base = YEL + (BEL - YEL) * smoothstep(0.492, 0.508, u)[:, None]
img = base[None] + (DRK - base[None]) * smoothstep(0.12, 0.85, v)[:, None, None]
lut = bpy.data.images.new('nailong_lut', LW, LH)
lut.pixels.foreach_set(np.concatenate([img / 255, np.ones((LH, LW, 1))], -1).astype(np.float32).ravel())
lut.pack()

ao = np.ones(len(co))
for h, k in ((0.03, 0.5), (0.07, 0.42), (0.14, 0.36), (0.24, 0.25)):
    ao -= k * np.clip(h - sdf(co + no * h), 0, h) / h
ao = np.clip(ao, 0.25, 1)
tint = np.stack([0.62 + 0.38 * ao, 0.42 + 0.58 * ao, 0.30 + 0.70 * ao, np.ones(len(co))], 1)
grad = smoothstep(0.5, 1.95, co[:, 2])[:, None]
tint[:, :3] *= np.array([0.96, 0.90, 0.80]) * (1 - grad) + grad
rk.set_colors(body, tint)
body.data.materials.append(rk.material('NailongSkin', rough=0.55, vcol=True, image=lut))

# ------------------------------------------------------------ 權重
def blend_z(z):
    a = smoothstep(0.62, 0.98, z)
    b = smoothstep(1.14, 1.42, z)
    c_ = smoothstep(1.50, 1.70, z)
    return {'hips': 1 - a, 'spine': a * (1 - b), 'chest': b * (1 - c_), 'head': c_}


W8 = blend_z(co[:, 2])
front = np.clip(-(co[:, 1] - cy) / ry, 0, 1) ** 0.7
wb = 0.72 * front * np.exp(-((co[:, 2] - 1.0) / 0.30) ** 2) * (da > dt - 0.01)
for k in W8:
    W8[k] = W8[k] * (1 - wb)
W8['belly'] = wb
leg_t = np.linalg.norm(KNEE - HIP) + np.linalg.norm(ANK - KNEE)
s_leg = 0.60 - co[:, 2]
for side, sg in (('L', 1), ('R', -1)):
    on = co[:, 0] * sg > 0
    wa = np.where(on, smoothstep(0.05, 0.27, s_arm) * smoothstep(-0.05, 0.07, dt - da), 0)
    wl = np.where(on, smoothstep(-0.02, 0.17, s_leg) * smoothstep(-0.10, 0.05, dt - dl) * (co[:, 2] < 0.72), 0)
    f = smoothstep(0.17, 0.56, s_arm)
    h = smoothstep(0.65, 0.75, s_arm)
    kn = 1 - smoothstep(0.27, 0.41, co[:, 2])
    ft = 1 - smoothstep(0.075, 0.135, co[:, 2])
    for k in ('hips', 'spine', 'chest', 'head', 'belly'):
        W8[k] = W8[k] * (1 - wa) * (1 - wl)
    W8['upperarm_' + side] = wa * (1 - f)
    W8['forearm_' + side] = wa * f * (1 - h)
    W8['hand_' + side] = wa * h
    W8['thigh_' + side] = wl * (1 - kn)
    W8['shin_' + side] = wl * kn * (1 - ft)
    W8['foot_' + side] = wl * ft
rk.set_weights(body, W8)

# ------------------------------------------------------------ 眼睛、嘴
tree = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
face_mat = rk.material('NailongFace', rough=0.22, vcol=True)


def eye(sg):
    r = 0.046      # 參考圖量測：直徑約 9 公分
    # 貼著臉部表面擺放，只陷入一小部分，正面看才是完整的圓
    hit, nrm, _, _ = tree.ray_cast(Vector((sg * 0.122, -1, 1.848)), Vector((0, 1, 0)))
    if nrm.y > 0:
        nrm = -nrm
    cen = np.array(hit - nrm * (0.18 * r) + Vector((0, -0.021, 0)))
    d = Vector((sg * 0.16, -0.985, 0.0)).normalized()
    q = Vector((0, 0, 1)).rotation_difference(d)
    bands = [(0, 36, (8, 10, 9), (8, 10, 9)), (36, 66, (96, 190, 92), (120, 214, 112)), (66, 80, (34, 112, 52), (34, 112, 52)),
             (80, 130, (30, 92, 44), (30, 92, 44))]
    N = 20
    vs, fs, cs = [], [], []
    for a0, a1, c0, c1 in bands:
        steps = 3
        b = len(vs)
        for i in range(steps + 1):
            a = math.radians(a0 + (a1 - a0) * i / steps)
            for j in range(N):
                w = 2 * math.pi * j / N
                n = q @ Vector((math.sin(a) * math.cos(w), math.sin(a) * math.sin(w), math.cos(a)))
                vs.append(cen + np.array(n) * r)
                k = i / steps
                col = np.array(c0) * (1 - k) + np.array(c1) * k
                if a0 == 36:
                    col = col + np.array([60, 32, 60]) * max(0, n.z) ** 1.2 * 1.3
                cs.append(srgb(*np.clip(col, 0, 255)))
        for i in range(steps):
            for j in range(N):
                a_, b_ = b + i * N + j, b + i * N + (j + 1) % N
                fs.append((a_, a_ + N, b_ + N, b_))
    # 高光
    b = len(vs)
    hd = (d + Vector((sg * 0.05, 0, 0.42))).normalized()
    qh = Vector((0, 0, 1)).rotation_difference(hd)
    vs.append(cen + np.array(hd) * r * 1.03)
    cs.append((1, 1, 1, 1))
    for j in range(10):
        w = 2 * math.pi * j / 10
        n = qh @ Vector((math.sin(0.19) * math.cos(w), math.sin(0.19) * math.sin(w), math.cos(0.19)))
        vs.append(cen + np.array(n) * r * 1.025)
        cs.append((1, 1, 1, 1))
        fs.append((b, b + 1 + j, b + 1 + (j + 1) % 10))
    o = rk.mesh_object('Eye', vs, fs, face_mat)
    rk.set_colors(o, cs)
    return o


def mouth():
    n, seg_n = 14, 6
    vs, fs = [], []
    for i in range(n + 1):
        t = i / n * 2 - 1
        x = t * 0.098
        z = 1.725 + 0.022 * t * t
        hit = tree.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
        p = hit[0]
        r = 0.0075 * (1 - 0.75 * abs(t) ** 3)
        for j in range(seg_n):
            a = 2 * math.pi * j / seg_n
            vs.append((p.x, p.y + 0.001 + math.cos(a) * r, p.z + math.sin(a) * r))
    for i in range(n):
        for j in range(seg_n):
            a, b = i * seg_n + j, i * seg_n + (j + 1) % seg_n
            fs.append((a, b, b + seg_n, a + seg_n))
    o = rk.mesh_object('Mouth', vs, fs, face_mat)
    rk.set_colors(o, srgb(104, 62, 14))
    return o


face = rk.join([eye(1), eye(-1), mouth()], 'Face')
rk.rigid(face, 'head')

# ------------------------------------------------------------ 骨架
bones = [
    ('root', (0, 0, 0), (0, 0, 0.2), None),
    ('hips', (0, 0.03, 0.62), (0, 0.03, 0.90), 'root'),
    ('spine', (0, 0.03, 0.90), (0, 0.03, 1.28), 'hips'),
    ('belly', (0, 0.03, 1.02), (0, -0.33, 1.02), 'spine'),
    ('chest', (0, 0.03, 1.28), (0, 0.02, 1.58), 'spine'),
    ('head', (0, 0.02, 1.58), (0, 0, 1.98), 'chest'),
]
for side, sg in (('L', 1), ('R', -1)):
    f = lambda p: (p[0] * sg, p[1], p[2])
    bones += [
        ('upperarm_' + side, f(S), f(E), 'chest'),
        ('forearm_' + side, f(E), f(W), 'upperarm_' + side),
        ('hand_' + side, f(W), f(W + AD * 0.2), 'forearm_' + side),
        ('thigh_' + side, f(HIP), f(KNEE), 'hips'),
        ('shin_' + side, f(KNEE), f(ANK), 'thigh_' + side),
        ('foot_' + side, f(ANK), f(ANK + np.array([0.13, -0.24, -0.06])), 'shin_' + side),
    ]
rig = Rig('NailongRig', bones)
rig.bind(body, face)


# ------------------------------------------------------------ 姿勢與動畫
def feet(p, L=(0, 0, 0), R_=(0, 0, 0), pitch=(0, 0), wide=0.0):
    for side, sg, off, pt in (('L', 1, L, pitch[0]), ('R', -1, R_, pitch[1])):
        tgt = (sg * (ANK[0] + wide) + off[0], ANK[1] + off[1], ANK[2] + off[2])
        D = p.D('root')
        p.ik('thigh_' + side, 'shin_' + side, 'foot_' + side, D @ Vector(tgt),
             D.to_3x3() @ Vector((sg * 0.35, -1, 0)), (sg * 0.35, -1, 0), D.to_3x3().normalized() @ R(x=pt).to_3x3())


def arms(p, L, R_=None):
    """每臂 (前後擺, 外張, 肘彎, 肘前彎, 手)；0 = 自然下垂貼著肚子"""
    for side, sg, a in (('L', 1, L), ('R', -1, R_ or L)):
        sw, out, el, ef, h = a
        p.rot('upperarm_' + side, m=(R(x=-sw) @ R(y=sg * (9 - out))).to_3x3())
        p.rot('forearm_' + side, m=(R(x=-ef) @ R(y=sg * (33 - el))).to_3x3())
        p.rot('hand_' + side, y=sg * (4 - h))


def idle(t):
    p = rig.pose()
    b = math.sin(2 * math.pi * t)
    b2 = math.sin(2 * math.pi * t - 0.9)
    p.rot('root')
    p.rot('hips', y=1.2 * b, move=(0.012 * b, 0, -0.008 + 0.008 * b2))
    p.rot('spine', x=-1 + 1.2 * b2)
    p.rot('chest', x=0.8 * b2)
    p.rot('head', x=-1.5 * b2, z=4 * b)
    s = 1 + 0.035 * b2
    p.rot('belly', scale=(s, s, s))
    arms(p, (3 + 3 * b, 1 + 1.5 * b2, 0, 6, 0), (3 - 3 * b, 1 + 1.5 * b2, 0, 6, 0))
    feet(p)
    return p


def walk(t):
    p = rig.pose()
    a = 2 * math.pi * t
    s, c = math.sin(a), math.cos(a)
    up = abs(c)
    p.rot('root')
    p.rot('hips', x=6, y=-9 * s, z=9 * c, move=(0.05 * s, 0, -0.035 + 0.05 * up))
    p.rot('spine', x=2, y=5 * s, z=-6 * c)
    p.rot('chest', x=1, y=5 * s, z=-9 * c)
    p.rot('head', x=-6, y=2 * s, z=5 * c)
    j = math.sin(2 * a - 1.1)
    p.rot('belly', y=5 * math.sin(a - 0.7), scale=(1 + .04 * j, 1 + .06 * j, 1 - .07 * j), move=(0, 0, -0.022 * j))
    arms(p, (-34 * c, 12 + 5 * s, -6, 24, 0), (34 * c, 12 - 5 * s, -6, 24, 0))
    st = 0.27
    lift = lambda k: max(0.0, k) ** 0.8 * 0.13
    # 左腳：c>0 往前伸；擺盪期（向前移動）抬腳
    feet(p, L=(-0.03, -st * c, lift(-s)), R_=(0.03, st * c, lift(s)),
         pitch=(-16 * c if -s > 0 else -6 * c, 16 * c if s > 0 else 6 * c))
    return p


def jump(t):
    p = rig.pose()
    f = math.sin(2 * math.pi * t)
    p.rot('root')
    p.rot('hips', x=-5)
    p.rot('spine', x=-5)
    p.rot('head', x=-6)
    p.rot('belly', scale=(1.02, 1.03, 1.05), move=(0, 0, 0.03 + 0.012 * f))
    arms(p, (12, 62 + 14 * f, 24, 6, 14), (12, 62 - 14 * f, 24, 6, 14))
    feet(p, L=(0.05, -0.16, 0.20 + 0.03 * f), R_=(-0.05, 0.10, 0.15 - 0.03 * f), pitch=(-22, 26))
    return p


def charge(t):
    p = rig.pose()
    a = 2 * math.pi * t
    s, c = math.sin(a), math.cos(a)
    p.rot('root', x=8)
    p.rot('hips', x=-20, z=5 * c, move=(0, -0.10, -0.07 + 0.03 * abs(c)))
    p.rot('spine', x=-10)
    p.rot('chest', x=8)
    p.rot('head', x=20)
    p.rot('belly', scale=(1.12, 1.24, 1.10), move=(0, -0.05, 0.01))
    arms(p, (-52 + 5 * s, 26, 16, 10, 0), (-52 - 5 * s, 26, 16, 10, 0))
    feet(p, L=(0, -0.05 - 0.27 * c, max(0, -s) * 0.13), R_=(0, -0.05 + 0.27 * c, max(0, s) * 0.13), pitch=(-15 * c, 15 * c))
    return p


def bump(t):
    """撞擊後座"""
    p = rig.pose()
    k = 1 - ease(t)
    w = math.sin(t * 13) * k
    p.rot('root')
    p.rot('hips', x=-14 * k, move=(0, -0.05 * k, -0.04 * k))
    p.rot('spine', x=-8 * k + 6 * w)
    p.rot('head', x=14 * k)
    p.rot('belly', scale=(1 + .22 * w, 1 - .28 * w, 1 + .2 * w))
    arms(p, (-20 * k, 40 * k, 20 * k, 6, 0))
    feet(p, L=(0, -0.06 * k, 0), R_=(0, 0.05 * k, 0))
    return p


def slam_up(t):
    p = rig.pose()
    crouch = keys(t, (0, 0), (0.22, 1), (0.45, 0), (1, 0))
    up = keys(t, (0.2, 0), (0.55, 1), (1, 1))
    p.rot('root')
    p.rot('hips', x=18 * crouch - 10 * up, move=(0, 0, -0.15 * crouch))
    p.rot('spine', x=10 * crouch - 8 * up)
    p.rot('head', x=-12 * crouch - 4 * up)
    p.rot('belly', scale=(1 + .08 * crouch, 1 + .1 * crouch, 1 - .08 * crouch + .06 * up))
    arms(p, (-30 * crouch + 20 * up, 10 + 105 * up, 34 * up, 6, 10 * up))
    feet(p, L=(0.03 * up, -0.05 * up, 0.17 * up), R_=(-0.03 * up, 0.05 * up, 0.17 * up), pitch=(30 * up, 30 * up))
    return p


def flop(p, k, spread=1.0, flat=0.0):
    """k=1 完全趴平：繞身體重心旋轉 82 度"""
    a = 82 * k
    cen = Vector((0, 0.03, 1.0))
    rot = R(x=a)
    off = cen - rot @ cen
    p.rot('root', x=a, move=(off.x, off.y, off.z - (0.60 + 0.03 * flat) * k * flat))
    p.rot('hips', x=-6 * k)
    p.rot('spine', x=-4 * k)
    p.rot('chest', x=-6 * k)
    p.rot('head', x=-28 * k)
    arms(p, (10 * k, 74 * k * spread, 34 * k, 0, 10 * k))
    feet(p, L=(0.14 * k * spread, 0.06 * k, 0.10 * k), R_=(-0.14 * k * spread, 0.06 * k, 0.10 * k), pitch=(48 * k, 48 * k))


def slam_fall(t):
    p = rig.pose()
    f = math.sin(2 * math.pi * t)
    flop(p, 1.0, 1 + 0.06 * f, 0)
    p.rot('belly', scale=(1.0, 1.10, 1.0), move=(0, 0.02 * f, 0))
    return p


def slam_land(t):
    p = rig.pose()
    k = keys(t, (0, 1), (0.36, 1), (0.92, 0), (1, 0))
    flop(p, k, 1.0, 1.0)
    w = math.exp(-t * 7) * math.cos(t * 28)
    p.rot('belly', scale=(1 + .30 * w * k, 1 - .30 * w * k, 1 + .25 * w * k))
    return p


def hit(t):
    p = rig.pose()
    k = keys(t, (0, 0.3), (0.18, 1), (1, 0))
    w = math.exp(-t * 4) * math.sin(t * 22)
    p.rot('root')
    p.rot('hips', x=-13 * k, y=5 * w, move=(0, 0.05 * k, -0.03 * k))
    p.rot('spine', x=-10 * k)
    p.rot('chest', x=-5 * k)
    p.rot('head', x=20 * k, z=12 * w)
    p.rot('belly', scale=(1 + .14 * w, 1 - .22 * w, 1 + .14 * w))
    arms(p, (38 * k, 34 * k, 10 * k, 20 * k, 0))
    feet(p, L=(0.02, 0.05 * k, 0), R_=(-0.02, 0.12 * k, 0.03 * k))
    return p


def win(t):
    p = rig.pose()
    a = 2 * math.pi * t
    s = math.sin(a)
    bo = abs(math.sin(a))
    p.rot('root', move=(0, 0, 0.11 * bo ** 2))
    p.rot('hips', y=10 * s, z=12 * s, move=(0.06 * s, 0, -0.03))
    p.rot('spine', y=-6 * s)
    p.rot('chest', y=-7 * s)
    p.rot('head', y=8 * s, x=-6)
    j = math.sin(2 * a - 1)
    p.rot('belly', scale=(1 + .06 * j, 1 + .09 * j, 1 - .08 * j), move=(0, 0, -.03 * j))
    arms(p, (14, 92 + 18 * s, 40, 8, 10), (14, 92 - 18 * s, 40, 8, 10))
    feet(p, L=(0.02, 0, max(0, s) * 0.12), R_=(-0.02, 0, max(0, -s) * 0.12))
    return p


def lose(t):
    p = rig.pose()
    k = keys(t, (0, 0), (0.45, 1), (1, 1))
    b = keys(t, (0.4, 0), (0.55, 1), (0.72, 0), (1, 0))
    cen = Vector((0, 0.03, 0.9))
    rot = R(x=-84 * k)
    off = cen - rot @ cen
    p.rot('root', x=-84 * k, move=(off.x, off.y, off.z - 0.50 * k + 0.07 * b))
    p.rot('head', x=-6 * k, z=14 * k)
    w = math.exp(-max(0, t - .45) * 9) * math.sin(max(0, t - .45) * 40)
    p.rot('belly', scale=(1 + .16 * w, 1 - .24 * w, 1 + .16 * w))
    arms(p, (0, 70 * k, 30 * k, 0, 0))
    tw = 0.03 * math.sin(t * 24) * k
    feet(p, L=(0.10 * k, -0.24 * k + tw, 0.12 * k), R_=(-0.10 * k, -0.24 * k - tw, 0.12 * k), pitch=(-10 * k, -10 * k))
    return p


CLIPS = [('idle', 2.4, idle, 2, True), ('walk', 0.62, walk, 1, True), ('jump', 0.5, jump, 1, True),
         ('charge', 0.36, charge, 1, True), ('bump', 0.6, bump, 1, False), ('slam_up', 0.6, slam_up, 1, False),
         ('slam_fall', 0.3, slam_fall, 1, True), ('slam_land', 0.8, slam_land, 1, False), ('hit', 0.45, hit, 1, False),
         ('win', 1.0, win, 1, True), ('lose', 1.4, lose, 1, False)]
for n, s_, fn, st, lp in CLIPS:
    rig.clip(n, s_, fn, st, lp)
rig.ob.animation_data.action = bpy.data.actions['idle']
bpy.context.scene.frame_set(0)

if MODE != 'anims':
    rk.export_glb(OUT, [rig.ob, body, face])
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'assets', 'nailong.blend'))

if PREVIEW and MODE != 'anims':
    cam, _ = rk.studio(bg=(.5, .55, .6), res=(520, 620), floor=False)
    paths = []
    for y in (0, 90, 180):
        p = os.path.join(PREVIEW, f'_n{y}.png')
        rk.shoot(cam, p, yaw=y, pitch=2, dist=9, target=(0, 0, 0.98), ortho=2.45)
        paths.append(p)
    rk.contact_sheet(paths, os.path.join(PREVIEW, 'nailong_views.png'), 3)
    rk.shoot(cam, os.path.join(PREVIEW, 'nailong_head.png'), yaw=0, pitch=2, dist=9, target=(0, 0, 1.62), ortho=1.1)
if PREVIEW and MODE != 'views':
    cam, _ = rk.studio(bg=(.5, .55, .6), res=(330, 330))
    paths = []
    for clip, frs in (('walk', (0, 5, 9, 14)), ('jump', (0, 4)), ('charge', (0, 5)), ('slam_up', (4, 18)), ('slam_fall', (0,)),
                      ('slam_land', (6, 16)), ('hit', (3,)), ('bump', (2,)), ('win', (7, 22)), ('lose', (8, 42))):
        for fr in frs:
            rig.show(clip, fr)
            p = os.path.join(PREVIEW, f'_a{len(paths)}.png')
            rk.shoot(cam, p, yaw=40, pitch=12, dist=7.5, target=(0, 0, 1.0), lens=60)
            paths.append(p)
    rk.contact_sheet(paths, os.path.join(PREVIEW, 'nailong_anims.png'), 6)
