"""新宿廢墟路口：讀取 src/layout-shinjuku.json，程式化建出低多邊形街區 -> 頂點色烘焙 AO -> GLB
用法:
  blender -b -P blender/shinjuku.py                              建模並輸出 assets/shinjuku.blend、.glb
  blender -b -P blender/shinjuku.py -- preview <目錄> <視角...>    開啟 .blend 算圖
  blender -b -P blender/shinjuku.py -- check                      檢查外觀與碰撞的誤差

建模一律用 three.js 座標 (x, y 向上, z)。地圖點對稱：各函式只寫西半邊，
由 both() 轉 180 度放上東半邊；side=0/1 用來換配色與招牌。店名皆為自創。
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import arena as A          # 只借用幾何工具，不會動到蓮華古城
import rigkit as rk
from arena import C, UP, Fr, Geo, box, lathe, make_bvh, mix, tube, wall_frame

PROJ = os.path.dirname(HERE)
BLEND = os.path.join(PROJ, 'assets', 'shinjuku.blend')
GLB = os.path.join(PROJ, 'assets', 'shinjuku.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
MODE = ARGS[0] if ARGS else 'build'
LAYOUT = json.load(open(os.path.join(PROJ, 'src', 'layout-shinjuku.json'), encoding='utf-8'))
BOXES, CYLS = LAYOUT['boxes'], LAYOUT['cylinders']
rng = np.random.default_rng(545)
A.rng = rng
FONT = 'C:/Windows/Fonts/BIZ-UDGothicB.ttc'

ASPH, ASPH2 = C(104, 106, 114), C(88, 91, 101)
PAVE = [C(146, 140, 134), C(134, 131, 129), C(154, 146, 136), C(126, 124, 126)]
PAINT = C(214, 208, 194)
YELL = C(206, 158, 66)
CONC = [C(148, 151, 156), C(136, 140, 147), C(160, 160, 161)]
CONC_IN = C(170, 167, 163)                       # 新斷面
INK = C(30, 32, 40)
STEEL = C(92, 100, 112)
RUST = C(134, 82, 54)
GLASSD = C(44, 56, 74)
WHITE = C(232, 228, 218)


def cc():
    return CONC[rng.integers(3)] * rng.uniform(.94, 1.06)


# ============================================================ 基本形
def flip(src, dst):
    """把 src 轉 180 度併入 dst"""
    if not src.V:
        return
    V, F, K, D, S = src.arrays()
    dst.add(V * np.array([-1, 1, -1]), F, K)
    dst.D[-1], dst.S[-1] = D, S


def both(fn, *geos):
    fn(*geos, side=0)
    tmp = [Geo() for _ in geos]
    fn(*tmp, side=1)
    for t, g in zip(tmp, geos):
        flip(t, g)


def quad(g, pts, col, out):
    g.add(pts, [[0, 1, 2, 3]], col, out=np.asarray(out, float))


def loft(g, rings, col, cap=(1, 1), capcol=None):
    """rings: (m,k,3) 截面串接成封閉殼（平面著色，不共用頂點）"""
    R = np.asarray(rings, float)
    m, k = R.shape[:2]
    ctr = R.mean(1)
    col = np.asarray(col, float)
    for i in range(m - 1):
        c = col[i] if col.ndim == 2 else col
        mid = (ctr[i] + ctr[i + 1]) / 2
        v = np.concatenate([[R[i, j], R[i, (j + 1) % k], R[i + 1, (j + 1) % k], R[i + 1, j]] for j in range(k)])
        fc = v.reshape(-1, 4, 3).mean(1)
        g.add(v, np.arange(4 * k).reshape(-1, 4), c, out=fc - mid)
    for e, a, b in ((0, 0, 1), (1, -1, -2)):
        if cap[e]:
            v = np.vstack([R[a], ctr[a]])
            cl = (col[a] if col.ndim == 2 else col) if capcol is None else capcol
            g.add(v, [[j, (j + 1) % k, k] for j in range(k)], cl, out=ctr[a] - ctr[b])


def chunk(g, lo, hi, amp=.06, cut=.22, cell=.45, seed=None, col=None, top=.5):
    """混凝土碎塊：細分方塊、只往內縮的粗糙斷面、削角；外形不超出 lo..hi"""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    seed = int(rng.integers(9999)) if seed is None else seed
    base = cc() if col is None else col
    s = hi - lo
    n = np.maximum(2, np.round(s / cell).astype(int))
    dirs = [np.array(k, float) for k in ((1, 1, 1), (-1, 1, 1), (1, 1, -1), (-1, 1, -1))]
    cutd = [rng.uniform(.2, 1) * cut for _ in dirs]
    for ax in range(3):
        b, c = (ax + 1) % 3, (ax + 2) % 3
        for sg in (0, 1):
            if ax == 1 and sg == 0 and lo[1] <= .001:
                continue
            u, w = np.meshgrid(np.linspace(0, 1, n[b] + 1), np.linspace(0, 1, n[c] + 1), indexing='ij')
            P = np.zeros((u.size, 3))
            P[:, ax], P[:, b], P[:, c] = sg, u.ravel(), w.ravel()
            Q = lo + P * s
            q = (P - .5) * 2
            # 內縮量由位置決定，相鄰面共點一致
            d = (A.vnoise(Q * 2.3 + seed, seed) * .5 + .5) * amp
            Q = Q - q * np.where(np.abs(q) > .99, 1, 0) * d[:, None] * np.array([1, top, 1])
            for dv, cu in zip(dirs, cutd):       # 上緣角落削平
                corner = np.where(dv > 0, hi, lo)
                over = ((Q - corner) * dv).sum(1) + cu * 1.7
                k = over > 0
                Q[k] -= (over[k] / 3)[:, None] * dv
            idx = np.arange(u.size).reshape(u.shape)
            f = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4)
            v = Q[f].reshape(-1, 3)
            fc = Q[f].mean(1)
            cx = np.clip((np.repeat(d[f].mean(1), 4) / max(amp, 1e-6))[:, None], 0, 1)
            kol = mix(base * .94, CONC_IN * 1.05, np.where(cx > .5, .85, .0)) * np.repeat(rng.uniform(.84, 1.08, len(f)), 4)[:, None]
            if s[1] > .6 and ax != 1:                             # 水平澆置痕
                kol = kol * np.where(np.abs((v[:, 1:2] - lo[1]) / s[1] - .5) < .12, .9, 1)
            g.add(v, np.arange(len(v)).reshape(-1, 4), np.clip(kol, 0, 1), solid=True, out=fc - (lo + hi) / 2)


def rebar(g, p, n=4, L=.4, spread=.25, d=(0, 1, 0)):
    for _ in range(n):
        o = np.asarray(p, float) + rng.uniform(-1, 1, 3) * spread * np.array([1, .1, 1])
        k = np.asarray(d, float) + rng.normal(0, .25, 3)
        e = o + k / np.linalg.norm(k) * L * rng.uniform(.5, 1)
        tube(g, [o - np.asarray(d) * .1, (o + e) / 2 + rng.normal(0, .02, 3), e + rng.normal(0, .06, 3)], .013, RUST, n=3)


_txt = {}


def text_mesh(s):
    if s not in _txt:
        cu = bpy.data.curves.new('t', 'FONT')
        cu.font = bpy.data.fonts.load(FONT, check_existing=True)
        cu.body, cu.align_x, cu.align_y = s, 'CENTER', 'CENTER'
        cu.resolution_u, cu.space_line = 1, .82
        cu.dimensions, cu.fill_mode = '2D', 'BOTH'
        ob = bpy.data.objects.new('t', cu)
        bpy.context.collection.objects.link(ob)
        me = ob.to_mesh()
        me.calc_loop_triangles()
        v = np.array([p.co[:2] for p in me.vertices]).reshape(-1, 2)
        f = np.array([t.vertices[:] for t in me.loop_triangles]).reshape(-1, 3)
        ob.to_mesh_clear()
        bpy.data.objects.remove(ob)
        lo, hi = v.min(0), v.max(0)
        _txt[s] = (v - (lo + hi) / 2, f, hi - lo)
    return _txt[s]


def text(g, fr, s, w, h, col, a=0, b=0, lift=.02):
    """文字填滿 w×h（保持比例）"""
    v, f, sz = text_mesh(s)
    k = min(w / sz[0], h / sz[1])
    p = fr(a + v[:, 0] * k, b + v[:, 1] * k, lift)
    g.add(p, f, col, out=np.tile(fr.n, (len(f), 1)))


def fquad(g, fr, a0, a1, b0, b1, h, col):
    quad(g, fr(np.array([a0, a1, a1, a0]), np.array([b0, b0, b1, b1]), h), col, [fr.n])


def fbox(g, fr, a0, a1, b0, b1, h0, h1, col, back=False):
    """貼牆方塊：五面"""
    p = lambda a, b, h: fr(a, b, h)
    c = p((a0 + a1) / 2, (b0 + b1) / 2, (h0 + h1) / 2)
    fs = [[(a0, b0, h1), (a1, b0, h1), (a1, b1, h1), (a0, b1, h1)], [(a0, b0, h0), (a0, b1, h0), (a0, b1, h1), (a0, b0, h1)],
          [(a1, b0, h0), (a1, b1, h0), (a1, b1, h1), (a1, b0, h1)], [(a0, b1, h0), (a1, b1, h0), (a1, b1, h1), (a0, b1, h1)],
          [(a0, b0, h0), (a1, b0, h0), (a1, b0, h1), (a0, b0, h1)]]
    if back:
        fs.append([(a0, b0, h0), (a1, b0, h0), (a1, b1, h0), (a0, b1, h0)])
    for f in fs:
        v = np.array([p(*q) for q in f])
        quad(g, v, col, [v.mean(0) - c])


# ============================================================ 地面
def region(x, z):
    """road / pave"""
    return 'road' if abs(z) < 5.2 or abs(x) < 5.2 else 'pave'


def build_floor(g):
    xs, zs = np.linspace(-32, 32, 81), np.linspace(-25, 25, 65)
    for x0, x1 in zip(xs, xs[1:]):
        for z0, z1 in zip(zs, zs[1:]):
            v = np.array([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]])
            if region((x0 + x1) / 2, (z0 + z1) / 2) == 'road':
                t = np.clip(A.fbm(v * .35, 5) * .6 + .5, 0, 1)[:, None]
                k = mix(ASPH2, ASPH, t)
                r = np.hypot(v[:, 0], v[:, 2])[:, None]          # 中央戰鬥焦痕
                k = k * (1 - .30 * np.clip(1 - np.abs(r - 1.2) / 3.2, 0, 1))
            else:
                k = np.tile(PAVE[rng.integers(4)] * rng.uniform(.93, 1.04), (4, 1))
            quad(g, v, k, [UP])
    # 路緣石（只高 1.5 cm，不影響走路）
    for sx in (-1, 1):
        for sz in (-1, 1):
            for a in np.arange(5.3, 31, 1.6):
                for o in (0, 1):
                    lo, hi = ((a, 5.2), (a + 1.55, 5.42)) if o == 0 else ((5.2, a), (5.42, a + 1.55))
                    x, z = sorted((sx * lo[0], sx * hi[0])), sorted((sz * lo[1], sz * hi[1]))
                    if z[1] <= 25:
                        quad(g, [[x[0], .015, z[0]], [x[1], .015, z[0]], [x[1], .015, z[1]], [x[0], .015, z[1]]], cc() * 1.06, [UP])


def stripe(g, x0, x1, z0, z1, col=PAINT, wear=.2, y=.008):
    """磨損的標線：切段、缺塊、褪色"""
    lx, lz = x1 - x0, z1 - z0
    ax = lx > lz
    L = max(lx, lz)
    n = max(1, int(L / .55))
    e = np.linspace(0, 1, n + 1)
    for a, b in zip(e, e[1:]):
        if rng.random() < wear * .5:
            continue
        a, b = a + rng.uniform(0, .03) / L, b - rng.uniform(0, .10) * wear / L
        j = rng.uniform(0, .05, 4) * wear * 3
        p = ([[x0 + lx * a, y, z0 + j[0]], [x0 + lx * b, y, z0 + j[1]], [x0 + lx * b, y, z1 - j[2]], [x0 + lx * a, y, z1 - j[3]]] if ax else
             [[x0 + j[0], y, z0 + lz * a], [x1 - j[1], y, z0 + lz * a], [x1 - j[2], y, z0 + lz * b], [x0 + j[3], y, z0 + lz * b]])
        quad(g, p, mix(col, ASPH, rng.uniform(.05, .45)), [UP])


def crack(g, p, ang, L, w=.05, depth=0):
    """地面裂縫：漸細折線，隨機分岔"""
    n = max(3, int(L / .5))
    pts, a = [np.array(p, float)], ang
    for _ in range(n):
        a += rng.normal(0, .42)
        a = ang + (a - ang) * .8
        pts.append(pts[-1] + np.array([math.cos(a), math.sin(a)]) * L / n)
    pts = np.array(pts)
    d = np.gradient(pts, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    s = np.stack([-d[:, 1], d[:, 0]], 1)
    ww = w * (1 - np.linspace(0, 1, len(pts)) ** 1.5) * rng.uniform(.6, 1.3, len(pts))
    l, r = pts + s * ww[:, None], pts - s * ww[:, None]
    for i in range(len(pts) - 1):
        q = np.array([l[i], l[i + 1], r[i + 1], r[i]])
        quad(g, np.stack([q[:, 0], np.full(4, .012), q[:, 1]], 1), INK * 1.25, [UP])
        if depth < 1 and rng.random() < .28:
            crack(g, pts[i], a + rng.choice([-1, 1]) * rng.uniform(.5, 1.1), L * .4, w * .6, depth + 1)


def build_marks(g, side):
    for z in np.arange(-4.6, 4.7, .92):                          # 斑馬線
        stripe(g, -8.9, -5.9, z - .24, z + .24, wear=.35)
    for x in np.arange(-4.6, 4.7, .92):
        stripe(g, x - .24, x + .24, 5.8, 8.6, wear=.35)
    stripe(g, -9.75, -9.4, -4.8, -.3), stripe(g, .3, 4.8, 9.2, 9.55)      # 停止線
    for a in np.arange(-31, -10, 2.1):                           # 中央黃線、車道虛線
        stripe(g, a, a + 2.05, -.20, -.08, YELL), stripe(g, a, a + 2.05, .08, .20, YELL)
    for a in np.arange(-31, -10.4, 3.4):
        stripe(g, a, a + 1.7, -2.62, -2.5), stripe(g, a, a + 1.7, 2.5, 2.62)
    for a in np.arange(10, 24.5, 2.1):
        stripe(g, -.20, -.08, a, a + 2.05, YELL), stripe(g, .08, .20, a, a + 2.05, YELL)
    stripe(g, -31, -9.8, -4.98, -4.86), stripe(g, -31, -9.8, 4.86, 4.98)
    # 路面字（自西向東行駛可讀）
    fr = Fr((-11.6, 0, -3.7), (0, 0, 1), (1, 0, 0))
    text(g, fr, '止まれ', 2.0, 1.8, mix(PAINT, ASPH, .25), lift=.009)
    # 裂縫：由中央與掩體附近放射
    for i in range(6):
        t = math.pi * (i + rng.uniform(.1, .9)) / 6 + math.pi / 2
        crack(g, (math.cos(t) * .9, math.sin(t) * .9), t, rng.uniform(4, 8), .07)
    for _ in range(9):
        crack(g, (rng.uniform(-21, -6), rng.uniform(-5, 5)), rng.uniform(0, 6.28), rng.uniform(1.6, 4), .035)
    for _ in range(6):
        crack(g, (rng.uniform(-20, -6), rng.choice([-1, 1]) * rng.uniform(6, 10)), rng.uniform(0, 6.28), rng.uniform(1.5, 3), .03)
    # 中央：翻起碎裂的路面片（貼地）
    for i in range(13):
        t, r = rng.uniform(math.pi / 2, 3 * math.pi / 2), rng.uniform(.3, 2.6)
        c = np.array([math.cos(t) * r, math.sin(t) * r])
        k = rng.integers(4, 6)
        ph = np.sort(rng.uniform(0, 6.28, k))
        pr = np.stack([c[0] + np.cos(ph) * rng.uniform(.2, .5, k), rng.uniform(.012, .05, k), c[1] + np.sin(ph) * rng.uniform(.2, .5, k)], 1)
        v = np.vstack([pr, [[c[0], .055, c[1]]]])
        g.add(v, [[j, (j + 1) % k, k] for j in range(k)], ASPH * rng.uniform(.85, 1.25), out=UP)
    # 人孔蓋
    for x, z in ((-11.2, 1.5), (-3.3, 3.9), (2.2, 9.9)):
        lathe(g, x, z, [(.42, .0, STEEL * .7), (.42, .012, STEEL * .7), (.36, .012, STEEL * .5), (.36, .02, STEEL * .95)], n=14, cap=0)
        for k in (-.18, 0, .18):
            quad(g, [[x - .26, .024, z + k - .03], [x + .26, .024, z + k - .03], [x + .26, .024, z + k + .03], [x - .26, .024, z + k + .03]], STEEL * .55, [UP])
    # 導盲磚
    for a in np.arange(-21.6, -6, .62):
        for z in (-5.95, 5.95):
            if rng.random() > .18:
                quad(g, [[a, .01, z - .15], [a + .58, .01, z - .15], [a + .58, .01, z + .15], [a, .01, z + .15]], YELL * rng.uniform(.75, 1), [UP])


def build_litter(g, side):
    """碎石、玻璃、紙片：高度都低於 9 公分"""
    def free(x, z, m=.05):
        return not any(b['kind'] != 'floor' and abs(x - b['x']) < b['sx'] / 2 + m and abs(z - b['z']) < b['sz'] / 2 + m and b['y'] - b['sy'] / 2 < .1 for b in BOXES)
    src = [(b['x'], b['z'], b['sx'] / 2, b['sz'] / 2) for b in BOXES if b['kind'] in ('concrete', 'car', 'low', 'breakable') and not b.get('mirrored') and b['y'] < 1]
    src += [(-5.2, 10.9, 3.2, 1.6)]
    for x, z, hx, hz in src:
        for _ in range(20):
            px, pz = x + rng.normal(0, 1) * (hx * .8 + .3), z + rng.normal(0, 1) * (hz * .8 + .3)
            if free(px, pz) and px < 0.9 and abs(px) < 21.5 and abs(pz) < 14.8:
                s = rng.uniform(.03, .10)
                ph = rng.uniform(0, 6.28) + np.arange(4) * 1.57
                v = np.vstack([np.stack([px + np.cos(ph) * s * rng.uniform(.7, 1.3, 4), np.zeros(4), pz + np.sin(ph) * s * rng.uniform(.7, 1.3, 4)], 1), [[px + rng.uniform(-.02, .02), s * .8, pz]]])
                g.add(v, [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]], cc() * rng.uniform(.8, 1.05), out=v[[[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]].mean(1) - v.mean(0))
    for x, z, n in ((-13.5, 0, 26), (-8.4, -5.5, 22), (-1.7, 7, 26), (-10, -9.9, 26)):
        for _ in range(n):                                       # 碎玻璃
            px, pz = x + rng.normal(0, 1.5), z + rng.normal(0, 1.2)
            if free(px, pz, 0):
                ph = np.sort(rng.uniform(0, 6.28, 3))
                g.add(np.stack([px + np.cos(ph) * .09, np.full(3, .016), pz + np.sin(ph) * .09], 1), [[0, 1, 2]], C(168, 206, 214) * rng.uniform(.7, 1.1), out=UP)
    for _ in range(16):
        px, pz, t = rng.uniform(-21, 0), rng.uniform(-10, 9), rng.uniform(0, 3)
        if free(px, pz, .2):
            f = Fr((px, .014, pz), (math.cos(t), 0, math.sin(t)), (math.sin(t), 0, -math.cos(t)))
            fquad(g, f, -.1, .1, -.14, .14, 0, WHITE * rng.uniform(.65, .9))


# ============================================================ 掩體
def barrier(g, x0, x1, z0, z1, h):
    """紐澤西護欄，黃黑警示塊"""
    along = x1 - x0 > z1 - z0
    L, W = (x1 - x0, z1 - z0) if along else (z1 - z0, x1 - x0)
    c = np.array([(x0 + x1) / 2, 0, (z0 + z1) / 2])
    prof = [(-.5, 0), (-.5, .2), (-.4, .42), (-.36, 1), (.36, 1), (.4, .42), (.5, .2), (.5, 0)]
    n = max(2, round(L / .46))
    e = np.linspace(-L / 2, L / 2, n + 1)
    R = []
    for i, a in enumerate(e):
        r = [(a, y * h - (rng.uniform(0, .05) if y == 1 else 0), b * W) for b, y in prof]
        R.append([c + (np.array([p[0], p[1], p[2]]) if along else np.array([p[2], p[1], p[0]])) for p in r])
    base = cc()
    loft(g, R, np.array([base * rng.uniform(.93, 1.05) for _ in range(n + 1)]))
    for i in range(n):                                           # 警示條
        for s in (-1, 1):
            f = wall_frame(c, (0, 0, s) if along else (s, 0, 0))
            a0, a1 = e[i] + .02, e[i + 1] - .02
            v = f(np.array([a0, a1, a1, a0]), np.array([.62, .62, .82, .82]) * h, W * np.array([.392, .392, .377, .377]) + .006)
            quad(g, v, (YELL if i % 2 else INK * 1.6), [f.n])


def build_cover(g, m, side):
    chunk(g, (-14.4, 0, -8.2), (-12.4, 1.05, -7), amp=.07, cut=.1)
    chunk(g, (-14.36, 1.03, -8.16), (-12.9, 1.7, -7.04), amp=.08, cut=.16)
    chunk(g, (-12.95, 1.0, -8.14), (-12.42, 1.66, -7.04), amp=.07, cut=.1)
    rebar(m, (-12.7, 1.6, -7.6), 5, .4, .2)
    chunk(g, (-20.2, 0, 5), (-18.4, .82, 6.4), amp=.07, cut=.08)
    chunk(g, (-20.1, .8, 5.05), (-18.5, 1.5, 6.36), amp=.09, cut=.18)
    rebar(m, (-19.2, 1.45, 5.7), 4, .3, .4)
    chunk(g, (-.2, 0, 13.2), (1.3, 1.3, 15), amp=.09, cut=.2)
    rebar(m, (.6, 1.25, 14), 4, .35, .4)
    barrier(g, -20.6, -17.8, -6.5, -5.9, 1)
    barrier(g, -13.5, -12.9, 4.8, 7.4, 1)
    # 垃圾子車
    c = (C(62, 104, 98), C(74, 92, 124))[side]
    x0, x1, z0, z1 = -12.2, -10.4, 13.9, 15
    R = [[(x0 + i, y, z0 + i), (x1 - i, y, z0 + i), (x1 - i, y, z1), (x0 + i, y, z1)] for y, i in ((.12, .07), (1.08, .02))]
    loft(m, R, c)
    box(m, (x0, 1.08, z0), (x1, 1.16, z1), c * .8, solid=False)
    box(m, (x0 + .04, 1.16, z0 + .03), (-11.33, 1.25, z1), c * 1.15, solid=False)
    box(m, (-11.27, 1.16, z0 + .03), (x1 - .04, 1.24, z1), c * 1.05, solid=False)
    for x in np.linspace(x0 + .3, x1 - .3, 5):
        box(m, (x - .04, .16, z0 + .01), (x + .04, 1.08, z0 + .08), c * .85, solid=False)
    for x in (x0 + .2, x1 - .2):
        for z in (z0 + .2, z1 - .2):
            box(m, (x - .07, 0, z - .07), (x + .07, .13, z + .07), INK, solid=False)


# ============================================================ 車
def wheel(g, fr, a, s, W, r=.34, flat=False):
    """fr: a 前後、b 上、h 左右；s=±1 哪一側。輪胎圓肩＋五爪鋁圈"""
    n = 20
    ph = np.arange(n) * 2 * math.pi / n
    ring = lambda q, h, k=1: [fr(a + math.cos(t) * q, r + math.sin(t) * q * k, s * h) for t in ph]
    k = .86 if flat else 1
    loft(g, [ring(r * .93, W / 2 - .24, k), ring(r, W / 2 - .20, k), ring(r, W / 2 - .02, k), ring(r * .95, W / 2 + .012, k), ring(r * .70, W / 2 + .02)],
         np.array([INK * 1.0, INK * 1.25, INK * 1.1, INK * 1.45, INK]), cap=(1, 0))
    loft(g, [ring(r * .70, W / 2 + .02), ring(r * .64, W / 2 + .024), ring(r * .60, W / 2 - .03)], np.array([STEEL * 1.9, STEEL * 1.1, INK]), cap=(0, 1), capcol=INK * 1.1)
    f = Fr(fr(a, r, s * (W / 2 + .004)), fr.u, fr.v)
    out = [fr(0, 0, s) - fr(0, 0, 0)]
    for i in range(5):                                           # 五爪與輪轂蓋
        t = i * 2 * math.pi / 5 + a
        d, e = np.array([math.cos(t), math.sin(t)]), np.array([-math.sin(t), math.cos(t)])
        p = [d * r * .10 - e * r * .10, d * r * .62 - e * r * .075, d * r * .62 + e * r * .075, d * r * .10 + e * r * .10]
        quad(g, [f(q[0], q[1], 0) for q in p], STEEL * 1.75, out)
    q = [(math.cos(t) * r * .15, math.sin(t) * r * .15) for t in np.arange(8) * math.pi / 4]
    c = np.array([f(x, y, 0) + np.asarray(out[0]) * .006 for x, y in q])
    g.add(np.vstack([c, [c.mean(0)]]), [[i, (i + 1) % 8, 8] for i in range(8)], STEEL * 2.1, out=np.tile(out[0], (8, 1)))


def car(g, gl, fr, L, W, col, taxi=False, wreck=.05, lights=True):
    """四門車。fr: a 前(+) 後、b 上、h 左右。總高 1.45，車艙位置配合碰撞盒"""
    hl, hw = L / 2, W / 2
    # 車身：圓角截面 × 15 站；(前後, 底, 腰線, 寬度比)
    secs = [(-hl, .42, .72, .80), (-hl + .04, .34, .82, .885), (-hl + .12, .27, .90, .945), (-hl + .32, .23, .945, .982), (-1.5, .21, .955, .996), (-1.38, .20, .955, 1), (-.9, .20, .95, 1), (-.3, .20, .945, 1), (.4, .20, .94, 1),
            (1.0, .20, .935, 1), (1.38, .20, .915, 1), (1.65, .22, .885, .99), (hl - .28, .24, .845, .97), (hl - .10, .29, .79, .93), (hl - .02, .35, .73, .87), (hl, .43, .66, .79)]
    dents = [(rng.choice([-1, 1]) * rng.uniform(1.55, 2.05), rng.uniform(.45, .9), rng.choice([-1, 1]) * hw * rng.uniform(.5, 1), rng.uniform(1.0, 2.2) * wreck) for _ in range(5)]
    def press(q):                                                # 撞凹：往車內壓
        q = np.array(q, float)
        for a, y, h, d in dents:
            k = math.exp(-((q[0] - a) ** 2 + (q[1] - y) ** 2 * 1.4 + (q[2] - h) ** 2) / .11) * d
            q -= k * np.array([math.copysign(.6, a), .35 * (q[1] > .7), math.copysign(1.0, h) * (abs(q[2]) > hw * .5)])
        return q
    R, cols = [], []
    for a, y0, y1, w in secs:
        w *= hw
        H = y1 - y0
        half = [(.86, y0), (.955, y0 + H * .07), (.99, y0 + H * .22), (1.0, y0 + H * .52), (.988, y1 - H * .19), (.962, y1 - H * .085), (.905, y1 - H * .02), (.80, y1 + .006), (.35, y1 + .022)]
        pts = [press((a, y, -w * k)) for k, y in half] + [press((a, y, w * k)) for k, y in half[::-1]]
        R.append([fr(*p) for p in pts])
        cols.append(col * rng.uniform(.97, 1.03))
    loft(g, R, np.array(cols))
    # 車艙：圓角平面往上收，車頂再收兩圈
    b0, b1, t0, t1, wb, wt, yb, yt = -1.52, 1.27, -.96, .60, hw * .885, hw * .755, .92, 1.365
    def ring(a0, a1, w, y, r, sag=0.0):
        q = []
        for ca, ch, t in ((a1 - r, w - r, 0), (a0 + r, w - r, 90), (a0 + r, r - w, 180), (a1 - r, r - w, 270)):
            q += [fr(ca + r * math.cos(math.radians(t + k)), y, ch + r * math.sin(math.radians(t + k))) for k in (0, 30, 60, 90)]
        return q
    loft(g, [ring(b0, b1, wb, yb, .16), ring(t0, t1, wt, yt, .12), ring(t0 + .05, t1 - .06, wt - .035, yt + .045, .12), ring(t0 + .16, t1 - .20, wt - .13, yt + .078, .12), ring(t0 + .5, t1 - .55, wt - .42, yt + .088, .10)], np.array([col * 1.0, col * 1.03, col * 1.05, col * 1.06, col * 1.06]), cap=(0, 1))
    B = np.array([fr(b0, yb, -wb), fr(b1, yb, -wb), fr(b1, yb, wb), fr(b0, yb, wb)])
    T = np.array([fr(t0, yt, -wt), fr(t1, yt, -wt), fr(t1, yt, wt), fr(t0, yt, wt)])
    ctr = (B.mean(0) + T.mean(0)) / 2
    for i in range(4):                                           # 車窗：黑框＋鍍鉻飾條＋玻璃（兩側分前後窗）
        j = (i + 1) % 4
        q = np.array([B[i], B[j], T[j], T[i]])
        o = q.mean(0) - ctr
        nn = np.cross(q[1] - q[0], q[3] - q[0])
        nn /= np.linalg.norm(nn)
        nn = nn if nn @ o > 0 else -nn
        bil = lambda u, v: (q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[3] * (1 - u) + q[2] * u) * v
        side = i in (0, 2)
        e = .055 if side else .085
        quad(g, np.array([bil(e, .09), bil(1 - e, .09), bil(1 - e, .93), bil(e, .93)]) + nn * .008, INK * .9, [nn])
        if side:
            quad(g, np.array([bil(.05, .055), bil(.95, .055), bil(.95, .095), bil(.05, .095)]) + nn * .014, STEEL * 2.0, [nn])
        for u0, u1 in (((.085, .475), (.515, .915)) if side else ((.11, .89),)):
            br = rng.random() < .40
            quad(g, np.array([bil(u0, .13), bil(u1, .13), bil(u1, .89), bil(u0, .89)]) + nn * .012, INK * .7 if br else GLASSD, [nn])
            if br:                                               # 殘留玻璃
                for _ in range(5):
                    u = rng.uniform(u0, u1 - .1)
                    g.add(np.array([bil(u, .13), bil(u + .1, .13), bil(u + rng.uniform(0, .1), rng.uniform(.25, .6))]) + nn * .018, [[0, 1, 2]], C(150, 186, 198), out=[nn])
            else:                                                # 斜向反光
                m, d = (u0 + u1) / 2, (u1 - u0)
                quad(g, np.array([bil(m - d * .10, .16), bil(m + d * .10, .16), bil(m + d * .28, .86), bil(m + d * .08, .86)]) + nn * .016, GLASSD * 1.55, [nn])
    for a in (-1.38, 1.38):
        for s in (-1, 1):                                        # 輪拱：暗槽＋翻邊
            f = Fr(fr(a, .34, s * (hw - .004)), fr.u * s, fr.v)
            ph = np.linspace(-.12, math.pi + .12, 15)
            v = f(np.cos(ph) * .415, np.sin(ph) * .415, .006)
            g.add(np.vstack([v, [f(0, -.10, .006)]]), [[i, i + 1, 15] for i in range(14)], INK * .6, out=np.tile(f.n, (14, 1)))
            v = np.vstack([v, f(np.cos(ph) * .455, np.sin(ph) * .455, .010)])
            g.add(v, [[i, i + 1, 16 + i, 15 + i] for i in range(14)], col * .72, out=np.tile(f.n, (14, 1)))
            wheel(g, fr, a, s, W + .02, flat=rng.random() < .5)
    f = Fr(fr(hl, 0, 0), np.cross(fr.v, fr.u), fr.v)
    f2 = Fr(fr(-hl, 0, 0), np.cross(fr.v, -fr.u), fr.v)
    for s in (-1, 1):
        fbox(g, f, s * .53 - .20, s * .53 + .20, .585, .745, -.16, -.012, INK * 1.2)                # 頭燈：黑座＋透鏡＋方向燈
        fbox(g, f, s * .50 - .13, s * .50 + .13, .605, .725, -.12, .004, WHITE * .98)
        fbox(g, f, s * .665 - .035, s * .665 + .035, .605, .725, -.12, -.002, C(232, 140, 60))
        fbox(g, f2, s * .55 - .19, s * .55 + .19, .61, .755, -.16, .0, C(168, 42, 36))
        fbox(g, f2, s * .42 - .05, s * .42 + .05, .63, .735, -.12, .006, WHITE * .85)
        fbox(g, f, s * .62 - .09, s * .62 + .09, .37, .45, -.10, .012, INK * .8)                    # 霧燈
        fs = Fr(fr(0, 0, s * hw), fr.u * s, fr.v)
        for a in (-.92, -.05, .85):
            fquad(g, fs, a * s - .008, a * s + .008, .30, .84, .003, INK)
        fquad(g, fs, -.92, .86, .292, .306, .003, INK)
        for a in (-.72, .16):                                    # 門把
            fbox(g, fs, a * s - .085, a * s + .085, .745, .778, -.01, .012, STEEL * 1.7)
        fquad(g, fs, -.94, .94, .40, .435, .005, INK * 1.5)      # 防擦條
        ms = Fr(fr(.98, 0, s * hw * .86), fr.u * s, fr.v)        # 後視鏡
        fbox(g, ms, -.07, .07, .965, 1.075, .0, .17, col * .95, back=True)
        fquad(g, Fr(fr(.905, 0, s * (hw * .86 + .09)), np.cross(fr.v, -fr.u), fr.v), -.065, .065, .98, 1.06, .004, GLASSD * 1.6)
        if taxi:
            fquad(g, fs, -.94, .94, .56, .68, .005, C(44, 74, 60))
            text(g, fs, 'つばめ交通', .8, .2, WHITE, a=0, b=.62, lift=.012)
    for q, x in ((f, 1), (f2, -1)):                              # 保險桿、水箱罩、車牌
        fbox(g, q, -hw * .74, hw * .74, .36, .53, -.16, .014, INK * 1.5)
        fbox(g, q, -hw * .72, hw * .72, .515, .535, -.10, .018, STEEL * 1.5)
        fbox(g, q, -.18, .18, .395, .495, -.04, .022, WHITE)
        fquad(g, q, -.14, .14, .43, .465, .024, C(58, 92, 78))
    fbox(g, f, -.29, .29, .58, .70, -.12, -.006, INK)
    for y in (.605, .64, .675):
        fbox(g, f, -.28, .28, y - .006, y + .006, -.04, .004, STEEL * 1.8)
    if taxi:
        fr2 = Fr(fr(-.2, 1.42, 0), np.cross(fr.v, fr.u), fr.v)
        fbox(g, fr2, -.24, .24, 0, .15, -.09, .09, C(236, 190, 96), back=True)


def van_on_side(g, fr, L, W, H, col):
    """側翻廂型車。fr: a 前、b 車頂方向、h 左右（世界座標的上下）"""
    hl, hw = L / 2, W / 2
    secs = [(-hl, .30, H - .10, .94), (-hl + .08, .2, H, 1), (-1.2, .18, H, 1), (0, .18, H, 1), (1.0, .18, H, 1), (1.45, .18, H - .08, .99), (hl - .32, .2, 1.05, .98), (hl - .03, .24, .92, .95), (hl, .34, .72, .9)]
    R, k = [], []
    for a, y0, y1, w in secs:
        w *= hw
        d = rng.uniform(0, .04, 4)
        R.append([fr(a, y0, -w), fr(a, y1 * .55, -w), fr(a, y1 - .13, -w * .985), fr(a, y1 - .05, -w * .955), fr(a, y1 - .012 - d[0] * .5, -w * .90), fr(a, y1 - d[0], -w * .80), fr(a, y1 - d[1], w * .80), fr(a, y1 - .012 - d[1] * .5, w * .90), fr(a, y1 - .05, w * .955 - d[2] * .5), fr(a, y1 - .13, w * .985 - d[2]), fr(a, y1 * .55, w - d[3]), fr(a, y0, w)])
        k.append(col * rng.uniform(.9, 1.05))
    loft(g, R, np.array(k))
    for a in (-1.45, 1.45):
        for s in (-1, 1):
            wheel(g, fr, a, s, W - .04)
    for a in np.arange(-2.0, 1.3, .42):                          # 車頂肋條
        quad(g, [fr(a, H + .004, -.66), fr(a + .07, H + .004, -.66), fr(a + .07, H + .004, .66), fr(a, H + .004, .66)], col * .74, [fr.v])
    # 擋風玻璃
    p = np.array([fr(1.5, H - .16, -.7), fr(1.5, H - .16, .7), fr(hl - .36, 1.13, .74), fr(hl - .36, 1.13, -.74)])
    quad(g, p + fr.u * .012 + fr.v * .03, GLASSD, [fr.u + fr.v])
    up = Fr(fr(0, 0, hw), fr.u, fr.v)                            # 朝上的側面
    fquad(g, up, .55, 1.25, .98, H - .22, .008, GLASSD)
    fquad(g, up, -1.9, .35, .98, H - .22, .008, col * .82)
    text(g, up if up.n[1] > 0 else Fr(up.o, -up.u, up.v), 'まごころ便', 1.9, .4, C(62, 84, 132), a=-.78 if up.n[1] > 0 else .78, b=1.28, lift=.014)
    for a in (.45, 1.32):
        fquad(g, up, a - .01, a + .01, .28, H - .15, .006, INK)
    und = Fr(fr(0, .18, 0), fr.u, np.cross(fr.u, -fr.v) * -1)    # 底盤
    for a0, a1, b0, b1 in ((-2, 2, -.12, .12), (-1.5, -1.4, -.75, .75), (1.4, 1.5, -.75, .75), (-.6, .5, .25, .6)):
        v = np.array([fr(a, .15, h) for a, h in ((a0, b0), (a1, b0), (a1, b1), (a0, b1))])
        quad(g, v, STEEL * .6, [-fr.v])
    for s in (-1, 1):
        f = Fr(fr(hl, 0, 0), np.cross(fr.v, fr.u), fr.v)
        fbox(g, f, s * .62 - .15, s * .62 + .15, .56, .74, -.08, .0, WHITE * .9)
        f = Fr(fr(-hl, 0, 0), np.cross(fr.v, -fr.u), fr.v)
        fbox(g, f, s * .72 - .07, s * .72 + .07, .7, 1.2, -.08, .0, C(170, 50, 42))


def build_cars(m, side):
    col = (C(76, 112, 140), C(142, 66, 58))[side]
    car(m, None, Fr((-13.5, 0, 0), (0, 0, -1), (0, 1, 0)), 4.4, 1.8, col, wreck=.07)
    van_on_side(m, Fr((-1.7, .9, 8), (1, 0, 0), (0, 0, -1)), 4.6, 1.8, 1.8, (C(214, 210, 200), C(150, 160, 150))[side])


def build_break(i):
    g = Geo()
    if i < 2:
        lo, hi = np.array([-9, 0, 2.]), np.array([-7.4, 1.5, 4.2])
        chunk(g, (-9, 0, 2), (-7.4, .8, 4.2), amp=.07, cut=.08)
        chunk(g, (-8.96, .78, 2.04), (-7.44, 1.5, 3.3), amp=.08, cut=.14)
        chunk(g, (-8.9, .78, 3.28), (-7.44, 1.47, 4.16), amp=.09, cut=.12)
        rebar(g, (-8.2, 1.35, 3.9), 5, .36, .3)
        f = wall_frame((-8.2, 0, 4.2), (0, 0, 1))
        fquad(g, f, -.5, .4, .25, .6, -.01, C(170, 74, 52))
    else:
        car(g, None, Fr((-8.4, 0, -5.5), (1, 0, 0), (0, 1, 0)), 4.4, 1.8, (C(226, 168, 58), C(214, 118, 62))[i - 2], taxi=True)
    return g


def build_rubble(i):
    """碎裂後的低矮碎塊，最高 0.12 m"""
    g = Geo()
    x0, x1, z0, z1 = (-9, -7.4, 2, 4.2) if i < 2 else (-10.6, -6.2, -6.4, -4.6)
    pal = CONC if i < 2 else [C(200, 150, 58), INK * 1.6, STEEL, C(150, 186, 198), CONC[0]]
    for _ in range(44):
        x, z = rng.uniform(x0 - .3, x1 + .3), rng.uniform(z0 - .3, z1 + .3)
        s, h = rng.uniform(.08, .30, 2), rng.uniform(.03, .115)
        box(g, (x - s[0], 0, z - s[1]), (x + s[0], h, z + s[1]), pal[rng.integers(len(pal))] * rng.uniform(.8, 1.1), rot=rng.uniform(0, 3), taper=rng.uniform(.6, .95), solid=False, skip=(4,))
    for _ in range(5):
        x, z, t = rng.uniform(x0, x1), rng.uniform(z0, z1), rng.uniform(0, 6)
        tube(g, [(x, .05, z), (x + math.cos(t) * .3, .10, z + math.sin(t) * .3), (x + math.cos(t) * .6, .04, z + math.sin(t) * .6)], .014, RUST, n=3)
    return g


# ============================================================ 平台、天橋
def tiles_top(g, x0, x1, z0, z1, y, cell=.8, pal=PAVE):
    nx, nz = max(1, round((x1 - x0) / cell)), max(1, round((z1 - z0) / cell))
    X, Z = np.linspace(x0, x1, nx + 1), np.linspace(z0, z1, nz + 1)
    for a, b in zip(X, X[1:]):
        for c, d in zip(Z, Z[1:]):
            quad(g, [[a, y, c], [b, y, c], [b, y, d], [a, y, d]], pal[rng.integers(len(pal))] * rng.uniform(.92, 1.05), [UP])


def stairs(g, m, bs, wide_axis_z=True):
    for b in bs:
        x0, x1, y1 = b['x'] - b['sx'] / 2, b['x'] + b['sx'] / 2, b['y'] + b['sy'] / 2
        z0, z1 = b['z'] - b['sz'] / 2, b['z'] + b['sz'] / 2
        box(g, (x0, 0, z0), (x1, y1, z1), cc(), solid=True)
        lip = x0 if y1 < 9 and b.get('_dir', 1) > 0 else x1
        quad(g, [[lip - .0, y1 + .004, z0 + .05], [lip + .07 * b.get('_dir', 1), y1 + .004, z0 + .05], [lip + .07 * b.get('_dir', 1), y1 + .004, z1 - .05], [lip, y1 + .004, z1 - .05]], YELL * .9, [UP])


def west(kind):
    return [dict(b) for b in BOXES if b['kind'] == kind and not b.get('mirrored')]


def build_platform(g, m, gl, side):
    x0, x1, z0, z1, H = -14, -6, -16.4, -10.6, 1.65
    tiles_top(g, x0, x1, z0, z1 - .3, H)
    n = 7
    X = np.linspace(x0, x1, n + 1)
    wall = (C(158, 126, 108), C(120, 134, 140))[side]            # 磁磚牆面
    for a, b in zip(X, X[1:]):
        box(g, (a + .01, H - .16, z1 - .3), (b - .01, H, z1), cc() * 1.08, solid=True)       # 收邊
    f = wall_frame((0, 0, z1 - .03), (0, 0, 1))
    for i, (a, b) in enumerate(zip(X, X[1:])):
        if i in (1, 2, 4, 5):                                    # 半地下店面的捲門
            fbox(g, f, a, a + .1, 0, H - .16, 0, .03, wall)
            fbox(g, f, b - .1, b, 0, H - .16, 0, .03, wall)
            sc = [C(120, 134, 142), C(146, 120, 96), C(104, 126, 116), C(138, 138, 134)][i % 4]
            for y in np.arange(0, 1.4, .165):
                quad(g, f(np.array([a + .1, b - .1, b - .1, a + .1]), np.array([y, y, y + .165, y + .165]), np.array([.022, .022, -.02, -.02])), sc * rng.uniform(.9, 1.06), [f.n])
        else:
            for y0, y1 in ((0, .5), (.5, 1.0), (1.0, H - .16)):
                for k in range(2):
                    p, q = a + (b - a) * k / 2, a + (b - a) * (k + 1) / 2
                    fbox(g, f, p + .008, q - .008, y0 + .008, y1 - .008, 0, .03, wall * rng.uniform(.88, 1.06))
    fquad(g, f, x0, x1, 0, H, 0, wall * .5)
    for a, s, cl in ((-10.0, ('貸店舗', '営業中')[side], C(206, 76, 58)), (-13.45, '静かに', C(64, 92, 128))):
        fbox(g, f, a - .34, a + .34, .62, 1.12, .03, .045, WHITE)
        text(g, f, s, .56, .3, cl, a=a, b=.87, lift=.05)
    for s, x in ((-1, x0), (1, x1)):                             # 側牆
        f = wall_frame((x, 0, -12), (s, 0, 0))
        for a in np.arange(-1.4, 1.39, .7):
            for y in (0, .55, 1.1):
                fbox(g, f, a + .01, a + .69, y + .01, y + .54, -.03, 0, wall * rng.uniform(.88, 1.05))
        fquad(g, f, -1.4, 1.4, 0, H, -.02, wall * .5)
    st = west('stair')
    lo = [b for b in st if b['z'] < 0]
    for b in lo:
        b['_dir'] = 1 if b['x'] < -10 else -1
    stairs(g, m, lo)
    # 矮欄：水泥花台＋枯草
    x0, x1, z0, z1 = -12.6, -9.4, -10.95, -10.6
    for a in np.arange(4):
        w = (x1 - x0) / 4
        box(g, (x0 + a * w + .008, H, z0), (x0 + (a + 1) * w - .008, 2.6 - rng.uniform(0, .02), z1), cc(), solid=False)
    # 自動販賣機
    v0, v1 = np.array([-10.6, H, -15.]), np.array([-9.5, 3.55, -14.2])
    vc = (C(186, 60, 52), C(58, 104, 160))[side]
    box(m, v0, v1, vc, solid=False)
    f = wall_frame((-10.05, H, -14.2), (0, 0, 1))
    fquad(gl, f, -.46, .46, .86, 1.72, .006, C(196, 214, 220) * .75)
    for r in range(3):
        for c in range(6):
            fquad(g, f, -.42 + c * .145, -.32 + c * .145, .92 + r * .27, 1.10 + r * .27, .012, [C(200, 70, 60), C(70, 130, 90), C(60, 90, 160), C(220, 170, 70), C(90, 60, 50)][rng.integers(5)])
    fquad(m, f, -.4, .4, .16, .42, .006, INK)
    fquad(m, f, .22, .42, .55, .76, .006, STEEL)
    text(gl, f, ('ひえひえ', 'あったか')[side], .8, .12, WHITE, a=0, b=1.80, lift=.01)


def build_bridge(g, m, side):
    D, z0, z1 = 2.75, 9.4, 12.4
    grn = (C(96, 128, 122), C(120, 116, 142))[side]              # 舊塗裝鋼樑
    tiles_top(g, -16, -8.5, z0 + .2, z1 - .15, D, .75, [ASPH * 1.25, ASPH * 1.15, CONC[1] * .85])
    quad(g, [[-16, D, z0], [-8.5, D, z0], [-8.5, D, z0 + .2], [-16, D, z0 + .2]], cc(), [UP])
    for z, s in ((z0, -1), (z1, 1)):                             # 側樑
        f = wall_frame((-12.25, D - .35, z), (0, 0, s))
        for a in np.arange(-3.75, 3.74, 1.25):
            fbox(m, f, a, a + 1.24, 0, .35, -.05, 0, grn * rng.uniform(.88, 1.05))
            fbox(m, f, a, a + .06, 0, .35, 0, .015, grn * .8)
    X = np.linspace(-16, -8.5, 9)
    for a, b in zip(X, X[1:]):                                   # 橋底
        for c, d in ((z0, z0 + 1), (z0 + 1, z1 - 1), (z1 - 1, z1)):
            quad(g, [[a, D - .35, c], [b, D - .35, c], [b, D - .35, d], [a, D - .35, d]], CONC[1] * .85, [-UP])
    f = wall_frame((-10.6, D - .35, z0), (0, 0, -1))             # 橋名與限高牌（貼在樑上）
    fbox(m, f, -1.0, 1.0, .03, .32, .0, .02, C(52, 92, 132))
    text(m, f, ('夕凪歩道橋', '朝霧歩道橋')[side], 1.8, .22, WHITE, b=.175, lift=.026)
    # 欄杆：半高鋼板＋扶手
    for x0, x1, z in ((-16, -8.5, z1 - .075), (-15.6, -12.6, z0 + .075)):
        n = round((x1 - x0) / .75)
        e = np.linspace(x0, x1, n + 1)
        for i, (a, b) in enumerate(zip(e, e[1:])):
            t = rng.uniform(0, .02)
            box(m, (a + .03, D + .04, z - .04 + t), (b - .03, D + .84, z + .04), grn * rng.uniform(.86, 1.08), solid=False)
        for a in e:
            box(m, (max(x0, a - .04), D, z - .06), (min(x1, a + .04), D + .9, z + .06), grn * .8, solid=False)
        box(m, (x0, D + .87, z - .075), (x1, D + .95, z + .075), STEEL * 1.25, solid=False)
    # 橋柱
    for x in (-14.2, -10.6):
        prof = [(.45, 0, INK * 1.4)]
        for i in range(4):
            c = YELL if i % 2 else INK * 1.4
            prof += [(.45, .2 + i * .2, c), (.45, .2 + i * .2, YELL if not i % 2 else INK * 1.4)]
        prof[-1] = (.45, .8, CONC[0])
        prof += [(.44, 1.5, CONC[1]), (.45, 2.15, CONC[0]), (.45, D - .35, CONC[1] * .9)]
        lathe(g, x, 10.9, prof, n=14)
        for _ in range(3):                                       # 剝落露筋
            t, y = rng.uniform(0, 6.28), rng.uniform(1.0, 1.9)
            fr = wall_frame((x + math.cos(t) * .435, y, 10.9 + math.sin(t) * .435), (math.cos(t), 0, math.sin(t)))
            fquad(g, fr, -.09, .1, -.2, .22, .012, CONC_IN * .8)
            for a in (-.04, .05):
                fquad(m, fr, a - .012, a + .012, -.18, .2, .02, RUST)
    # 西側樓梯
    st = [b for b in west('stair') if b['z'] > 0]
    stairs(g, m, st)
    for z in (z0 - 0, z1):                                       # 樓梯側的斜鋼樑
        s = -1 if z == z0 else 1
        quad(m, [[-19.2, .02, z + s * .012], [-16, D - .55, z + s * .012], [-16, D - .22, z + s * .012], [-19.2, .3, z + s * .012]], grn, [[0, 0, s]])
    # 塌陷斜坡：斷成數片的橋面板
    top = lambda x: D - (x + 8.32) * (D / 18) / .36
    e = [-8.5, -7.0, -5.55, -3.9, -2.02]
    for i, (a, b) in enumerate(zip(e, e[1:])):
        o = rng.uniform(-.02, .03, 2) if i else np.zeros(2)
        ya, yb = min(top(a), D) + o[0], max(.03, top(b) + o[1])
        nz = 4
        Z = np.linspace(z0, z1, nz + 1)
        ga = .0 if i == 0 else .035
        for c, d in zip(Z, Z[1:]):
            for k in range(2):
                p, q = a + ga + (b - a - ga) * k / 2, a + ga + (b - a - ga) * (k + 1) / 2
                y0, y1 = ya + (yb - ya) * k / 2, ya + (yb - ya) * (k + 1) / 2
                quad(g, [[p, y0, c], [q, y1, c], [q, y1, d], [p, y0, d]], ASPH * rng.uniform(1.05, 1.35), [UP])
        for z, s in ((z0, -1), (z1, 1)):                         # 板側斷面
            quad(g, [[a + ga, ya, z], [b, yb, z], [b, max(0, yb - .32), z], [a + ga, ya - .32, z]], CONC_IN * rng.uniform(.8, .95), [[0, 0, s]])
        quad(g, [[b, yb, z0], [b, yb, z1], [b, max(0, yb - .3), z1], [b, max(0, yb - .3), z0]], INK * 1.6, [[1, 0, 0]])
        if i:
            quad(g, [[a - .01, ya - .05, z0 + .01], [a + ga + .01, ya - .05, z0 + .01], [a + ga + .01, ya - .05, z1 - .01], [a - .01, ya - .05, z1 - .01]], INK, [UP])
            crackz = rng.uniform(z0 + .5, z1 - .5, 5)
            for z in crackz:
                tube(m, [(a - .06, ya - .01, z), (a + .03, ya + .02, z), (a + .10, ya - .01, z + .02)], .012, RUST, n=3)
        # 板下的填充碎塊（與碰撞側面齊平，略縮）
        n = 3
        for k in range(n):
            p, q = a + (b - a) * k / n, a + (b - a) * (k + 1) / n
            y = top(q) - .33
            if y > .12:
                for z, zz in ((z0 + .02, z0 + .8), (z1 - .8, z1 - .02)):
                    m_ = y * rng.uniform(.4, .6)
                    chunk(g, (p, 0, z), (q, m_, zz), amp=.05, cut=.05, cell=.9)
                    chunk(g, (p + .02, m_ - .02, z), (q - .02, y + .06, zz), amp=.07, cut=.03, cell=.9)
        quad(g, [[a, 0, z0 + .12], [b, 0, z0 + .12], [b, max(0, yb - .3), z0 + .12], [a, ya - .3, z0 + .12]], INK, [[0, 0, -1]])
        quad(g, [[a, 0, z1 - .12], [b, 0, z1 - .12], [b, max(0, yb - .3), z1 - .12], [a, ya - .3, z1 - .12]], INK, [[0, 0, 1]])
    X = np.linspace(z0, z1, 5)
    for a, b in zip(X, X[1:]):                                   # 斜坡高端的背面（橋下看得到）
        chunk(g, (-8.5, 0, a), (-8.1, D - .36, b), amp=.05, cut=.02, cell=.8)
    # 橋面斷口掉落的電纜
    tube(m, [(-9, D - .4, z0 - .02), (-8.6, 2.0, z0 - .06), (-8.7, 1.4, z0 - .04), (-8.5, .9, z0 - .08)], .02, INK, n=4)


def build_poles(m, gl, gl2, side):
    # 歪斜路燈：2.6 m 以下與碰撞一致，上段被撞彎
    x, z = -16.4, -9.6
    lathe(m, x, z, [(.17, 0, STEEL * .7), (.17, .10, STEEL * .7), (.125, .14, STEEL), (.11, 2.6, STEEL)], n=8)
    P = np.array([(x, 2.6, z), (x + .18, 3.6, z + .12), (x + .7, 4.8, z + .5), (x + 1.3, 5.35, z + 1.0), (x + 2.2, 5.4, z + 1.7)])
    tube(m, P, [.11, .09, .08, .07, .06], STEEL, n=7)
    e = P[-1]
    box(m, e + (-.35, -.02, -.16), e + (.35, .10, .16), STEEL * .8, solid=False, rot=-.65)
    box(gl2, e + (-.28, -.06, -.12), e + (.28, -.02, .12), C(255, 206, 140) * 1.4, solid=False, rot=-.65)
    # 紅綠燈
    x, z = -6.3, 5.8
    lathe(m, x, z, [(.17, 0, STEEL * .8), (.17, .12, STEEL * .8), (.125, .16, STEEL * 1.2), (.11, 2.6, STEEL * 1.2)], n=8)
    P = np.array([(x, 2.6, z), (x - .10, 3.6, z - .05), (x - .12, 4.6, z - .3), (x + .5, 5.0, z - .9), (x + 1.7, 4.75, z - 1.7)])
    tube(m, P, [.11, .09, .08, .06, .055], STEEL * 1.2, n=7)
    c = P[-1] + (-.1, -.28, .06)
    fr = Fr(c, np.array([.8, -.22, -.56]) / np.linalg.norm([.8, -.22, -.56]), (0, 0, 0))
    v = np.cross(np.array([.57, 0, .82]), fr.u)
    fr = Fr(c, fr.u, v / np.linalg.norm(v))
    for s in (1, -1):
        f = fr if s > 0 else Fr(fr.o, -fr.u, fr.v)
        fbox(m, f, -.55, .55, -.19, .19, 0, .11, STEEL * .55)
        for i, k in enumerate((C(60, 190, 150) * .25, C(255, 178, 60) * 1.5, C(220, 60, 50) * .3)):
            ph = np.arange(8) * .785
            a = (i - 1) * .34 * s
            g_ = gl if i == 1 else m
            g_.add(np.vstack([f(a + np.cos(ph) * .125, np.sin(ph) * .125, .118), [f(a, 0, .118)]]), [[j, (j + 1) % 8, 8] for j in range(8)], k, out=np.tile(f.n, (8, 1)))


# ============================================================ 邊界外的街屋
def bay(g, gl, fr, a0, a1, b0, b1, col, lit=None, broken=False, big=False):
    """一格窗：外牆四片＋內凹窗"""
    w, h = a1 - a0, b1 - b0
    x0, x1 = a0 + w * (.08 if big else .18), a1 - w * (.08 if big else .18)
    y0, y1 = b0 + h * (.06 if big else .30), b1 - h * (.14 if big else .16)
    c = col * rng.uniform(.93, 1.05)
    for p in ((a0, a1, b0, y0), (a0, a1, y1, b1), (a0, x0, y0, y1), (x1, a1, y0, y1)):
        fquad(g, fr, *p, 0, c)
    d = -.55 if broken else -.16
    for q in ([(x0, y0, 0), (x1, y0, 0), (x1, y0, d), (x0, y0, d)], [(x0, y1, 0), (x1, y1, 0), (x1, y1, d), (x0, y1, d)],
              [(x0, y0, 0), (x0, y1, 0), (x0, y1, d), (x0, y0, d)], [(x1, y0, 0), (x1, y1, 0), (x1, y1, d), (x1, y0, d)]):
        v = np.array([fr(*k) for k in q])
        quad(g, v, c * .8, [fr((x0 + x1) / 2, (y0 + y1) / 2, d / 2) - v.mean(0)])
    if lit is not None:
        fquad(gl, fr, x0, x1, y0, y1, d, lit)
    else:
        fquad(g, fr, x0, x1, y0, y1, d, INK * .7 if broken else GLASSD * rng.uniform(.8, 1.5))
    if not broken:
        fquad(g, fr, (x0 + x1) / 2 - .025, (x0 + x1) / 2 + .025, y0, y1, d + .02, c * .55)
        if not big:
            fquad(g, fr, x0, x1, y0 + (y1 - y0) * .68, y0 + (y1 - y0) * .68 + .04, d + .022, c * .55)
    if not big:
        fbox(g, fr, x0 - .06, x1 + .06, y0 - .07, y0, 0, .07, c * 1.12)
        if rng.random() < .16:                                   # 冷氣室外機
            m = x0 + .1 + rng.uniform(0, max(0, x1 - x0 - .85))
            fbox(g, fr, m, m + .68, y0 - .62, y0 - .14, .02, .34, STEEL * 1.9, back=True)
            ph = np.arange(10) * 2 * math.pi / 10
            g.add(np.vstack([fr(m + .28 + np.cos(ph) * .18, y0 - .38 + np.sin(ph) * .18, .346), [fr(m + .28, y0 - .38, .346)]]), [[k, (k + 1) % 10, 10] for k in range(10)], INK * 1.4, out=np.tile(fr.n, (10, 1)))


def building(g, m, gl, fr, W, base, H, col, depth=4, ends=(True, True), ruin=.25, awn=None):
    """街屋：fr 原點在左下、a 0..W。上緣依格殘缺"""
    nb = max(2, round(W / 1.7))
    nf = max(1, round((H - base - 3.0) / 2.6))
    bw = W / nb
    fh = (H - base - 3.0) / nf
    # 一樓店面
    for i in range(nb):
        r = rng.random()
        bay(g, gl, fr, i * bw, (i + 1) * bw, base, base + 2.6, col * .85, broken=r < .4, big=True, lit=C(255, 196, 120) * .55 if r > .88 else None)
    fbox(g, fr, 0, W, base + 2.6, base + 3.0, 0, .12, col * .7)
    if awn is not None:
        n = max(3, round(W / .6))
        for i in range(n):
            a, b = W * i / n, W * (i + 1) / n
            s = rng.uniform(0, .10)
            v = np.array([fr(a, base + 2.58, .05), fr(b, base + 2.58, .05), fr(b, base + 2.2 - s, .85), fr(a, base + 2.2 - s, .85)])
            c = awn if i % 2 else WHITE * .85
            quad(g, v, c, [UP])
            quad(g, v - fr.n * .01 - UP * .01, c * .6, [-UP])
    top = np.full(nb, nf)
    for i in range(nb):
        if rng.random() < ruin:
            top[i] -= rng.integers(1, 2 + (nf > 2))
    for i in range(nb):
        for j in range(top[i]):
            r = rng.random()
            bay(g, gl, fr, i * bw, (i + 1) * bw, base + 3 + j * fh, base + 3 + (j + 1) * fh, col, broken=r < .3, lit=C(255, 190, 110) * .5 if r > .94 else None)
        y = base + 3 + top[i] * fh
        a, b = i * bw, (i + 1) * bw
        if top[i] < nf:                                          # 斷面：樓板與鋼筋
            fbox(g, fr, a, b, y, y + rng.uniform(.1, .3), -.5, .02, CONC_IN * .85, back=True)
            rebar(m, fr((a + b) / 2, y + .2, -.2), 4, .7, bw * .3)
        else:
            fbox(g, fr, a, b, y, y + .35, -.3, .08, col * 1.08, back=True)
        # 側牆、屋頂、背牆
        quad(g, [fr(a, y, 0), fr(b, y, 0), fr(b, y, -depth), fr(a, y, -depth)], CONC[1] * .8, [UP])
        for k, e, s in ((i - 1, a, -1), (i + 1, b, 1)):
            yy = base + 3 + top[k] * fh if 0 <= k < nb else 0
            if y > yy:
                quad(g, [fr(e, max(yy, 0), 0), fr(e, max(yy, 0), -depth), fr(e, y, -depth), fr(e, y, 0)], col * .8, [fr.u * s])
    fquad(g, Fr(fr(W, 0, -depth), -fr.u, fr.v), 0, W, 0, base + 3 + top.min() * fh, 0, col * .6)
    if base > 0:
        fquad(g, fr, 0, W, 0, base, 0, col * .6)
    return base + 3 + fh * top


def sign(m, gl, fr, a, b, w, h, s, bg, fg, lift=.12, lit=True):
    fbox(m, fr, a - w / 2, a + w / 2, b - h / 2, b + h / 2, .0, lift, bg * .5)
    fquad(gl if lit else m, fr, a - w / 2 + .05, a + w / 2 - .05, b - h / 2 + .05, b + h / 2 - .05, lift + .008, bg)
    text(gl if lit else m, fr, s, w * .86, h * .74, fg, a, b, lift + .02)


def blade(m, gl, fr, a, b, w, h, s, bg, fg):
    """伸出牆面的直式招牌，兩面都有字"""
    for sg in (1, -1):
        f = Fr(fr(a + sg * .11, b, .12 + w / 2), -fr.n * sg, fr.v)
        fquad(gl, f, -w / 2 + .04, w / 2 - .04, -h / 2 + .04, h / 2 - .04, .008, bg)
        text(gl, f, '\n'.join(s), w * .78, h * .92, fg, lift=.02)
    fbox(m, fr, a - .11, a + .11, b - h / 2, b + h / 2, .12, .12 + w, bg * .4, back=True)
    for y in (-h * .3, h * .3):
        fbox(m, fr, a - .03, a + .03, b + y - .03, b + y + .03, 0, .14, STEEL)


R_, O_, B_, G_, P_ = C(196, 58, 52), C(232, 140, 60), C(58, 104, 178), C(62, 142, 112), C(150, 84, 176)
CREAM = C(250, 226, 178)


def build_blocks(g, m, gl, gl2, gl3, side):
    q = lambda *v: v[side]
    wz = 16.3
    # 北側（平台後）
    f = wall_frame((-22.6, 0, -wz), (0, 0, 1))
    building(g, m, gl3, f, 6.0, 0, 8.6, q(C(170, 142, 122), C(132, 140, 152)))
    sign(m, gl, f, 3, 2.8, 4.4, .62, q('喫茶 ほしのね', '古書 つきみ堂'), q(C(92, 58, 44), C(48, 84, 76)), CREAM)
    blade(m, gl2, f, 5.4, 5.6, .8, 3.0, q('カラオケ', '雀荘東風'), q(P_, R_) * .8, WHITE)
    f = wall_frame((-16.4, 0, -wz), (0, 0, 1))
    building(g, m, gl3, f, 5.2, 0 if False else 1.65, 7.2, q(C(142, 146, 150), C(176, 152, 126)), awn=q(R_, G_))
    sign(m, gl2, f, 2.8, 5.0, 4.0, .85, q('らーめん 大吉屋', '定食 まるふく'), q(R_, O_) * .85, CREAM)
    f = wall_frame((-11.0, 0, -wz), (0, 0, 1))
    top = building(g, m, gl3, f, 5.2, 1.65, 9.8, q(C(160, 116, 100), C(150, 156, 146)), awn=q(B_, O_))
    sign(m, gl3, f, 2.6, 5.0, 3.8, .8, q('くすり みどり堂', 'レコード 雨音'), q(G_, P_) * .7, WHITE)
    blade(m, gl, f, .35, 7.2, .85, 3.4, q('居酒屋ねこ足', 'サウナ湯の音'), q(O_, B_) * .8, WHITE)
    # 南側（天橋後，太陽側較低）
    f = wall_frame((-5.8, 0, wz), (0, 0, -1))
    building(g, m, gl3, f, 5.4, 0, 6.4, q(C(140, 130, 140), C(166, 136, 116)), awn=q(G_, B_))
    sign(m, gl2, f, 2.7, 4.3, 3.8, .8, q('ゲーム 星くず', '洋食 こもれび'), q(B_, R_) * .8, WHITE)
    f = wall_frame((-11.4, 0, wz), (0, 0, -1))
    building(g, m, gl3, f, 5.4, 0, 5.8, q(C(168, 156, 136), C(134, 134, 146)), ruin=.4)
    sign(m, gl, f, 2.7, 4.2, 3.6, .7, q('クリーニング 白雲', '時計 とけい草'), q(C(200, 206, 204), C(70, 66, 96)) * .8, q(B_, CREAM))
    f = wall_frame((-17.0, 0, wz), (0, 0, -1))
    building(g, m, gl3, f, 5.6, 0, 6.6, q(C(150, 112, 100), C(150, 142, 128)))
    blade(m, gl2, f, .5, 4.9, .8, 2.6, q('ホテル暁', '質さくら'), q(P_, R_) * .75, WHITE)
    # 西端兩側
    f = wall_frame((-23.3, 0, -6.4), (1, 0, 0))
    building(g, m, gl3, f, 8.4, 0, 9.0, q(C(134, 140, 150), C(158, 138, 124)))
    sign(m, gl2, f, 4.2, 3.6, 5.2, .9, q('電器のひかり', '文具 えんぴつ館'), q(C(220, 180, 70), G_) * .75, q(C(60, 40, 40), WHITE))
    f = wall_frame((-23.3, 0, 15), (1, 0, 0))
    building(g, m, gl3, f, 8.6, 0, 5.6, q(C(164, 140, 118), C(128, 142, 140)), ruin=.4)
    sign(m, gl, f, 5.2, 4.2, 4.2, .8, q('花屋 すずらん', '映画 夕焼座'), q(C(196, 96, 118), C(80, 60, 110)) * .85, WHITE)
    for o, n, a0, h in (((-5.8, 0, -wz), (1, 0, 0), .5, 7.2), ((-5.8, 0, wz), (1, 0, 0), -3.6, 4.6), ((-14.9, 0, -23), (0, 0, 1), 0, 0)):
        f = wall_frame(o, n)
        for y in np.arange(2.2, h - 1, 2.6):
            for a in (a0, a0 + 1.7):
                fbox(m, f, a - .06, a + 1.16, y - .08, y, 0, .10, CONC[2])
                fquad(m, f, a, a + 1.1, y, y + 1.2, .03, INK if rng.random() < .4 else GLASSD * 1.3)
            if rng.random() < .8:
                fbox(m, f, a0 + 1.2, a0 + 1.62, y - .55, y - .12, 0, .28, WHITE * .8, back=True)
        if h:
            for a in (a0 + 2.95, a0 + 3.06):
                fbox(m, f, a, a + .06, .1, h, 0, .07, STEEL)
    # 路口盡頭：翻倒的巴士、土石堆、交通錐
    fr = Fr((-27.2, .0, 0), (0, 0, -1), (0, 1, 0))
    bc = q(C(188, 176, 150), C(110, 146, 150))
    loft(m, [[fr(a, y, h) for y, h in ((.3, -1.2), (2.6, -1.2), (2.85, -1.0), (2.85, 1.0), (2.6, 1.2), (.3, 1.2))] for a in (-4.8, -2.4, 0, 2.4, 4.8)], np.array([bc * k for k in (1, .94, 1.03, .97, 1)]))
    fs = Fr(fr(0, 0, 1.2), fr.u, fr.v)
    fs = fs if fs.n[0] > 0 else Fr(fr(0, 0, -1.2), -fr.u, fr.v)
    for a in np.arange(-4.5, 4.4, 1.12):
        fquad(m, fs, a, a + 1.0, 1.35, 2.3, .01, INK if rng.random() < .4 else GLASSD * 1.3)
    fquad(m, fs, -4.8, 4.8, .85, 1.05, .01, q(R_, O_))
    text(m, fs, '回送', .9, .34, C(255, 170, 70), a=3.8, b=2.5, lift=.02)
    for a in (-3.2, 3.2):
        for s in (-1, 1):
            wheel(m, fr, a, s, 2.42, r=.48)
    for _ in range(9):
        x, z, s = rng.uniform(-25.5, -23.3), rng.uniform(-5, 5), rng.uniform(.3, .8)
        chunk(g, (x - s, 0, z - s), (x + s, s * 1.1, z + s), amp=.15, cut=.35, cell=.8)
    for _ in range(12):
        x, z, s = rng.uniform(-5, 5), rng.uniform(17.5, 23), rng.uniform(.5, 1.25)
        chunk(g, (x - s, 0, z - s), (x + s, s * 1.3, z + s), amp=.2, cut=.5, cell=.9)
    rebar(m, (0, 1, 20), 8, 1.0, 3)
    # 電線杆與垂落電線
    for x, z in ((-22.8, -5.7), (-5.4, 16)):
        tube(m, [(x, 0, z), (x + .1, 5, z), (x + .25, 9.4, z + .1)], [.16, .13, .10], CONC[1] * .85, n=7)
        box(m, (x - .5, 8.4, z - .06), (x + .9, 8.52, z + .06), STEEL, solid=False)
        lathe(m, x + .55, z + .05, [(.22, 7.2, STEEL * 1.2), (.22, 7.9, STEEL * 1.2)], n=8, cap=0)

    def wire(p, r, sag):
        t = np.linspace(0, 1, 11)[:, None]
        w = np.asarray(p, float) * (1 - t) + np.asarray(r, float) * t
        w[:, 1] -= sag * 4 * (t * (1 - t))[:, 0]
        tube(m, w, .018, INK, n=3)
    for o in (-.4, .3, .8):
        wire((-22.6 + o, 8.55, -5.7), (-5.1 + o, 8.55, 16), 1.5 + o * .4)
        wire((-22.6 + o, 8.55, -5.7), (5.2 + o, 8.55, -16), 1.8 + o * .3)


# ============================================================ 遠景
def tower(g, gl, x, z, w, d, H, col, rot=0, cols=3, broken=.5, win=3.4, y0=-1):
    """摩天樓：分柱不同高度形成殘破剪影，窗帶用深色橫條，零星亮窗"""
    cs, sn = math.cos(rot), math.sin(rot)
    T = lambda p: np.stack([x + p[:, 0] * cs + p[:, 2] * sn, p[:, 1], z - p[:, 0] * sn + p[:, 2] * cs], 1)
    hs = np.array([H * (1 - (rng.uniform(.05, .42) if rng.random() < broken else 0)) for _ in range(cols)])
    tmp, tg = Geo(), Geo()
    for i in range(cols):
        a0, a1 = -w / 2 + w * i / cols, -w / 2 + w * (i + 1) / cols
        h = hs[i]
        slope = rng.uniform(-.06, .06) * H if h < H else 0
        v = np.array([[a0, y0, -d / 2], [a1, y0, -d / 2], [a1, y0, d / 2], [a0, y0, d / 2], [a0, h + slope, -d / 2], [a1, h - slope, -d / 2], [a1, h - slope * 1.5, d / 2], [a0, h + slope * .5, d / 2]])
        fs = np.array([[0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7], [4, 5, 6, 7]])
        vv = v[fs].reshape(-1, 3)
        tmp.add(vv, np.arange(20).reshape(-1, 4), col * rng.uniform(.93, 1.05), out=vv.reshape(-1, 4, 3).mean(1) - v.mean(0))
        n = int(min(h - abs(slope) * 1.6, H) / win)
        for j in range(1, n):
            y = y0 + j * win
            for s in (-1, 1):
                r = rng.random()
                if r < .05 and h < H:
                    continue
                p = np.array([[a0 + .25, y, s * (d / 2 + .06)], [a1 - .25, y, s * (d / 2 + .06)], [a1 - .25, y + win * .5, s * (d / 2 + .06)], [a0 + .25, y + win * .5, s * (d / 2 + .06)]])
                quad(tmp, p, mix(col * .50, C(92, 104, 132), .18 + .30 * y / H) * rng.uniform(.80, 1.18), [[0, 0, s]])
                if r > .93:
                    k = rng.uniform(0, w / cols - 1.6)
                    quad(tg, p * [0, 1, 1] + [[a0 + k, 0, s * .05], [a0 + k + 1.3, 0, s * .05], [a0 + k + 1.3, 0, s * .05], [a0 + k, 0, s * .05]], C(255, 196, 120) * .8, [[0, 0, s]])
            for s, i_ in ((-1, 0), (1, cols - 1)):
                if i == i_:
                    e = s * (w / 2 + .06)
                    quad(tmp, [[e, y, -d / 2 + .3], [e, y, d / 2 - .3], [e, y + win * .5, d / 2 - .3], [e, y + win * .5, -d / 2 + .3]], mix(col * .50, C(92, 104, 132), .18 + .30 * y / H) * rng.uniform(.80, 1.18), [[s, 0, 0]])
        np_ = max(2, round((a1 - a0) / 2.8))                     # 立面分隔柱
        yt = y0 + n * win - win * .5
        for s in (-1, 1):
            for k in range(np_ + 1):
                a, z1 = a0 + .25 + (a1 - a0 - .5) * k / np_, s * (d / 2 + .30)
                e = .16 if 0 < k < np_ else .26
                q = [[a - e, y0, z1], [a + e, y0, z1], [a + e, yt, z1], [a - e, yt, z1]]
                quad(tmp, q, col * 1.06, [[0, 0, s]])
                for t in (-1, 1):
                    quad(tmp, [[a + t * e, y0, z1], [a + t * e, yt, z1], [a + t * e, yt, z1 - s * .3], [a + t * e, y0, z1 - s * .3]], col * .82, [[t, 0, 0]])
        if h >= H:                                               # 樓頂機房與天線
            m, q = (a0 + a1) / 2, (a1 - a0) * .3
            for x0_, x1_, z0_, z1_, y1_, k in ((m - q, m + q, -d * .28, d * .2, h + H * .05, .9), (m - q * .4, m + q * .3, -d * .1, d * .1, h + H * .075, .75)):
                v = np.array([[x0_, h - .2, z0_], [x1_, h - .2, z0_], [x1_, h - .2, z1_], [x0_, h - .2, z1_], [x0_, y1_, z0_], [x1_, y1_, z0_], [x1_, y1_, z1_], [x0_, y1_, z1_]])
                vv = v[fs].reshape(-1, 3)
                tmp.add(vv, np.arange(20).reshape(-1, 4), col * k, out=vv.reshape(-1, 4, 3).mean(1) - v.mean(0))
            tube(tmp, [(m, h, 0), (m, h + H * .16, 0)], .14, INK * 1.6, n=4)
        if h < H:                                                # 外露骨架
            for k in range(3):
                a = rng.uniform(a0, a1)
                tube(tmp, [(a, h - 1, rng.uniform(-d / 3, d / 3)), (a + rng.uniform(-1, 1), h + rng.uniform(2, 6), 0)], .16, INK * 1.4, n=3)
    for s, t in ((tmp, g), (tg, gl)):
        if s.V:
            V, F, K, D, S = s.arrays()
            c0 = T(V)
            t.add(c0, F, K)


def cocoon(g, gl, x, z, H, R):
    """紡錘形大樓：斜格外骨架，頂部一側破損"""
    n, m = 18, 16
    prof = lambda t: R * (.62 + .38 * math.sin(math.pi * min(1, t * .95 + .12))) * (1 if t < .55 else math.sqrt(max(.0, 1 - ((t - .55) / .47) ** 2.2)))
    P = lambda i, j, o=0: np.array([x + (prof(i / m) + o) * math.cos(j * 2 * math.pi / n), H * i / m, z + (prof(i / m) + o) * math.sin(j * 2 * math.pi / n)])
    c1, c2 = C(96, 110, 136), C(78, 90, 116)
    gone = lambda i, j: i >= 11 and (j % n) in (3, 4, 5, 6, 7) and i - 11 >= abs((j % n) - 5) * 1.3
    for i in range(m):
        for j in range(n):
            v = np.array([P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j)])
            o = [v.mean(0) - (x, H * (i + .5) / m, z)]
            if gone(i, j):
                quad(g, v * .75 + np.array([x, H * (i + .5) / m, z]) * .25, INK * .9, o)
                continue
            quad(g, v, (c1 if (i + j) % 2 else c2) * rng.uniform(.92, 1.06), o)
    for s in (-1, 1):
        for j in range(0, n, 2):
            pts = [P(i, j + s * i * .5, .22) for i in range(m)]
            cut = next((i for i in range(m) if gone(i, int(round(j + s * i * .5)))), m)
            if cut > 2:
                tube(g, pts[:cut], .30, C(206, 204, 206), n=4)


def build_scenery(g, gl, gl2):
    warm, cool, tan, dark = C(150, 134, 130), C(112, 122, 144), C(170, 146, 128), C(94, 100, 122)
    pal = [warm, cool, tan, dark]
    near = [(-40, -30, 13, 10, 24), (-24, -33, 12, 11, 17), (-12, -36, 9, 11, 30), (14, -34, 12, 10, 20), (27, -31, 11, 12, 27), (42, -24, 12, 14, 19), (44, 14, 11, 14, 23), (40, 30, 13, 11, 16), (24, 34, 12, 11, 24), (11, 37, 9, 10, 18), (-13, 34, 12, 11, 15), (-27, 32, 12, 10, 21), (-42, 24, 11, 13, 17), (-44, -13, 12, 12, 28)]
    for i, (x, z, w, d, h) in enumerate(near):
        tower(g, gl, x, z, w, d, h, pal[i % 4] * rng.uniform(.9, 1.05), rot=rng.normal(0, .06), win=2.9)
    for i in range(24):                                          # 外圈高樓，避開兩條道路軸線附近留天空
        t = 2 * math.pi * (i + rng.uniform(-.3, .3)) / 24
        r = rng.uniform(78, 135)
        tower(g, gl, math.cos(t) * r, math.sin(t) * r, rng.uniform(13, 22), rng.uniform(13, 20), rng.uniform(34, 88), pal[rng.integers(4)] * .95, rot=rng.uniform(-.5, .5), broken=.45, win=5.2)
    cocoon(g, gl, 62, -58, 78, 12.5)
    # 傾斜的摩天樓：靠在鄰棟上
    tmp, tg = Geo(), Geo()
    tower(tmp, tg, 0, 0, 13, 13, 62, dark * 1.1, broken=1, win=4.6)
    V, F, K, *_ = tmp.arrays()
    a = .24
    V = np.stack([V[:, 0] * math.cos(a) - V[:, 1] * math.sin(a) - 58, V[:, 0] * math.sin(a) + V[:, 1] * math.cos(a) - 3, V[:, 2] - 62], 1)
    g.add(V, F, K)
    # 高架鐵道，橫過南北街道盡頭
    for s in (-1, 1):
        z = s * 41
        for x in np.arange(-52, 52, 8.):
            if s > 0 and 12 < x < 24:
                continue                                         # 斷掉一段
            box(g, (x, 6, z - 2.6), (x + 7.8, 7.4, z + 2.6), CONC[1] * .85, solid=False)
            box(g, (x + 3, 0, z - 1.2), (x + 4.4, 6, z + 1.2), CONC[0] * .8, solid=False)
        for i in range(3):                                       # 停駛的電車
            x = -9 + i * 7 - s * 2
            box(g, (x, 7.6, z - 1.4), (x + 6.7, 10.2, z + 1.4), C(176, 178, 176), solid=False)
            for q in (-1, 1):
                fr = wall_frame((x, 7.6, z + q * 1.4), (0, 0, q))
                fquad(g, fr, *sorted((.3 * q, 6.4 * q)), 1.1, 2.0, .03, GLASSD)
                fquad(g, fr, *sorted((0, 6.7 * q)), .5, .75, .03, C(120, 150, 90))
    # 屋頂看板：自創店名
    for x, z, y, w, h, s, bg, fg, t in ((-24, -27.3, 17.5, 9, 3, '夜明ビール', R_, CREAM, gl2), (14, -28.8, 20.5, 9, 3, 'ほしぞら銀行', B_, WHITE, gl), (24, 28.3, 24.5, 9.5, 3, 'あかつき不動産', G_, WHITE, gl2), (-27, 26.8, 21.5, 8, 2.8, 'カメラの三日月', O_, WHITE, gl),
                                        (-36.4, -13, 21, 7, 3, 'くじら証券', B_, WHITE, gl2), (37.0, 14, 18, 7, 3, 'まんぷく横丁', R_, CREAM, gl)):
        n = np.array([-np.sign(x), 0, 0]) if abs(x) > 35 else np.array([0, 0, -np.sign(z)])
        fr = wall_frame((x, y, z), n)
        fbox(g, fr, -w / 2, w / 2, 0, h, -.4, 0, INK * 1.5, back=True)
        fquad(t, fr, -w / 2 + .15, w / 2 - .15, .15, h - .15, .03, bg * .7)
        text(t, fr, s, w * .86, h * .6, fg, b=h / 2, lift=.1)
        for a in (-w * .35, w * .35):
            tube(g, [fr(a, -2.5, -1), fr(a, h, -.4)], .12, STEEL * .6, n=4)


# ============================================================ 著色
def shade(V, N, K, ao, dust=.35):
    """AO（偏冷陰影）＋近地塵土＋雜訊"""
    k = np.clip(ao, 0, 1)
    k = np.clip((k - .15) / .80, 0, 1)[:, None] ** .8
    K = K * mix(np.array([.36, .38, .46]), np.ones(3), k)
    n = A.fbm(V * .9, 3)[:, None]
    K = K * (1 + n * .10)
    up = np.clip(N[:, 1:2], 0, 1)
    low = np.clip(1 - V[:, 1:2] / .7, 0, 1) * (1 - up)
    t = np.clip(low * .45 + up * .22 * (V[:, 1:2] > .05) + n * .15, 0, .6) * dust * 2
    return np.clip(mix(K, C(138, 122, 104) * (.6 + .4 * k), np.clip(t, 0, .5)), 0, 1)


def make(name, geo, mat, bvh, parent, rays=22, dist=2.2, raw=False):
    V, F, K, D, S = geo.arrays()
    if not raw:
        ao, N = A.bake_ao(V, F, bvh, rays=rays, dist=dist)
        K = shade(V, N, K, ao)
    ob = A.finish(name, geo, np.clip(K, 0, 1), None, mat)
    ob.parent = parent
    return ob


def merged(geos):
    V, F, n = [], [], 0
    for g in geos:
        v, f, *_ = g.arrays()
        V.append(v), F.append(np.where(f >= 0, f + n, -1))
        n += len(v)
    return make_bvh(np.vstack(V), np.vstack(F))


def build():
    rk.clean()
    M = {'City': rk.material('City', rough=.92, vcol=True), 'Paint': rk.material('Paint', rough=.5, metal=.1, vcol=True)}
    for n in ('GlowA', 'GlowB', 'GlowC', 'FarGlowA', 'FarGlowB'):   # 程式會換成自發光材質並控制閃爍
        M[n] = rk.material(n, rough=.6, vcol=True)
    M['Far'] = rk.material('Far', rough=1, vcol=True)

    def empty(n):
        o = bpy.data.objects.new(n, None)
        bpy.context.collection.objects.link(o)
        return o
    floor, g, m, ga, gb, gc = (Geo() for _ in range(6))
    build_floor(floor)
    both(build_cover, g, m)
    both(build_cars, m)
    both(build_platform, g, m, gc)
    both(build_bridge, g, m)
    both(build_poles, m, ga, gb)
    both(build_blocks, g, m, ga, gb, gc)
    log = A.log
    log('幾何', {k: v.tris() for k, v in dict(floor=floor, city=g, paint=m, a=ga, b=gb, c=gc).items()})
    g = A.cull(g)
    brk = []
    for i in range(4):
        b, r = build_break(i), build_rubble(i)
        if i % 2:
            b2, r2 = Geo(), Geo()
            flip(b, b2), flip(r, r2)
            b, r = b2, r2
        brk.append((b, r))
    bvh = merged([floor, g, m])                                  # 可破壞物不參與場景 AO，碎掉後地面才不會留黑影
    both(build_marks, floor)                                     # 標線與碎屑貼地，不讓它們在地面留下 AO 黑斑
    both(build_litter, floor)
    arena = empty('Arena')
    obs = [make('Arena_Floor', floor, M['City'], bvh, arena), make('Arena_City', g, M['City'], bvh, arena), make('Arena_Paint', m, M['Paint'], bvh, arena, rays=14, dist=1.4)]
    for n, k in (('GlowA', ga), ('GlowB', gb), ('GlowC', gc)):
        obs.append(make('Arena_' + n, k, M[n], None, arena, raw=True))
    far = empty('Scenery')
    s, fa, fb = Geo(), Geo(), Geo()
    build_scenery(s, fa, fb)
    obs.append(make('Scenery_City', s, M['Far'], merged([s]), far, rays=8, dist=9))
    obs.append(make('Scenery_GlowA', fa, M['FarGlowA'], None, far, raw=True))
    obs.append(make('Scenery_GlowB', fb, M['FarGlowB'], None, far, raw=True))
    for i, (b, r) in enumerate(brk):
        for nm, k in (('Break_%d' % i, b), ('Rubble_%d' % i, r)):
            f2 = Geo()
            f2.add([[-30, 0, -20], [30, 0, -20], [30, 0, 20], [-30, 0, 20]], [[0, 1, 2, 3]], (1, 1, 1), out=UP)
            o = make(nm, k, M['Paint' if nm[0] == 'B' and i > 1 else 'City'], merged([k, f2]), None, rays=16, dist=1.2)
            obs.append(o)
    for o in obs:
        print('  %-14s %6d tris %6d verts' % (o.name, rk.tri_count(o), len(o.data.vertices)))
    bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
    kw = dict(filepath=GLB, export_format='GLB', use_selection=False, export_yup=True, export_texcoords=False, export_normals=False,
              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_cameras=False, export_lights=False,
              export_animations=False, export_skins=False, export_morph=False, export_extras=False)
    ok = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in ok})
    log('輸出', os.path.getsize(GLB) // 1024, 'KB ->', A.pack_glb(GLB) // 1024, 'KB')


# ============================================================ 預覽
VIEWS = {
    'top': ((0, 60, .01), (0, 0, 0), 34, (1500, 1000)),
    'cornerA': ((-25, 17, 20), (0, 0, 0), 24, (1400, 850)),
    'cornerB': ((25, 17, 20), (0, 0, 0), 24, (1400, 850)),
    'spawnA': ((-18.5, 1.7, 0), (0, 1.5, 0), 20, (1280, 720)),
    'mid': ((4, 1.7, 3), (-10, 1.2, -5), 20, (1280, 720)),
    'midS': ((3, 1.7, -2), (-7, 1.4, 10), 20, (1280, 720)),
    'deck': ((-14, 4.45, 11.4), (2, .5, -2), 20, (1280, 720)),
    'plat': ((-8, 3.35, -13.5), (0, 1, 4), 20, (1280, 720)),
    'under': ((-17.5, 1.7, 8), (-9, 1.2, 11.5), 20, (1280, 720)),
    'taxi': ((-5, 1.7, -2), (-8.8, .6, -5.6), 26, (1100, 750)),
    'sky': ((-10, 1.7, 4), (30, 13, -28), 20, (1280, 720)),
}


def preview(outdir, names):
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    os.makedirs(outdir, exist_ok=True)
    cam, made = rk.studio(bg=(.80, .66, .58), floor=False)
    for o in made:
        if o.name.startswith('_Sun'):
            bpy.data.objects.remove(o)
    sun = bpy.data.lights.new('S', 'SUN')
    sun.energy, sun.angle, sun.color = 3.4, .02, (1, .74, .50)
    so = bpy.data.objects.new('S', sun)
    so.rotation_euler = Vector((-.74, -.36, .57)).to_track_quat('Z', 'Y').to_euler()
    bpy.context.collection.objects.link(so)
    for o in bpy.data.objects:
        if o.name.startswith('Rubble'):
            o.hide_render = True
    sc = bpy.context.scene
    sc.eevee.taa_render_samples = 16
    for n in names:
        p, t, lens, res = VIEWS[n]
        p, t = (Vector((k[0], -k[2], k[1])) for k in (p, t))
        cam.location, cam.rotation_euler = p, (t - p).to_track_quat('-Z', 'Y').to_euler()
        cam.data.type, cam.data.lens, cam.data.clip_end, cam.data.clip_start = 'PERSP', lens, 500, .05
        sc.render.resolution_x, sc.render.resolution_y = res
        sc.render.filepath = os.path.join(outdir, n + '.png')
        bpy.ops.render.render(write_still=True)


# ============================================================ 外觀與碰撞誤差
def check():
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    vs, fs, n = [], [], 0
    for o in bpy.data.objects:
        if o.type == 'MESH' and (o.name.startswith('Arena_') or o.name.startswith('Break_')):
            v = rk.co_array(o)
            f = np.empty(len(o.data.loops), dtype=int)
            o.data.loops.foreach_get('vertex_index', f)
            vs.append(np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1))
            fs.append(f.reshape(-1, 3) + n)
            n += len(v)
    V, F = np.vstack(vs), np.vstack(fs)
    vis = BVHTree.FromPolygons(V.tolist(), F.tolist(), all_triangles=True)
    g = Geo()
    kinds = []
    for b in BOXES:
        if b['kind'] == 'veil':
            continue
        box(g, [b[k] - b['s' + k] / 2 for k in 'xyz'], [b[k] + b['s' + k] / 2 for k in 'xyz'], (1, 1, 1))
        kinds += [b['kind'] + ('/' + b['car'] if 'car' in b else '')] * 6
    for c in CYLS:
        k0 = sum(len(f) for f in g.F)
        lathe(g, c['x'], c['z'], [(c['r'], c['y0'], (1, 1, 1)), (c['r'], c['y1'], (1, 1, 1))], n=48, cap=0)
        kinds += [c['kind']] * (sum(len(f) for f in g.F) - k0)
    Vc, Fc, *_ = g.arrays()
    order = np.concatenate([np.nonzero(Fc[:, 3] >= 0)[0], np.nonzero(Fc[:, 3] < 0)[0]])
    col = make_bvh(Vc, Fc)
    # 由上往下（站立面）與四個水平方向掃描，比較第一個擊中點
    res = {}

    def cmp(way, o, d, far):
        a, b = col.ray_cast(o, d, far), vis.ray_cast(o, d, far)
        if a[0] is None and b[0] is None:
            return
        k = kinds[order[a[2]]] if a[0] is not None else '（無碰撞）'
        da, db = a[3] if a[0] is not None else far, b[3] if b[0] is not None else far
        res.setdefault((way, k), []).append((db - da, *(np.array(o) + np.array(d) * min(da, db))))
    for x in np.arange(-21.9, 22, .13):
        for z in np.arange(-14.93, 15, .13):
            cmp('俯視', (x, 4.2, z), (0, -1, 0), 6)
    for y in (.15, .5, .85, 1.2, 1.4, 1.65, 2.0, 2.5, 3.2):
        for t in np.arange(-14.9, 15, .17):
            cmp('水平', (-21.95, y, t), (1, 0, 0), 43.9), cmp('水平', (21.95, y, t), (-1, 0, 0), 43.9)
        for t in np.arange(-21.9, 22, .17):
            cmp('水平', (t, y, -14.95), (0, 0, 1), 29.9), cmp('水平', (t, y, 14.95), (0, 0, -1), 29.9)
    for k, r in sorted(res.items()):
        d = np.array([q[0] for q in r])
        r.sort(key=lambda q: -abs(q[0]))
        print('[%s] %-18s %6d 點 中位 %+.3f  外觀凸出>8cm %.1f%%  外觀縮入>8cm %.1f%%  >25cm %.1f%%' % (*k, len(d), np.median(d), (d < -.08).mean() * 100, (d > .08).mean() * 100, (np.abs(d) > .25).mean() * 100),
              [tuple(round(float(t), 2) for t in q) for q in r[:3]])


if __name__ == '__main__':
    if MODE == 'preview':
        preview(ARGS[1], ARGS[2:] or list(VIEWS))
    elif MODE == 'check':
        check()
    else:
        build()
