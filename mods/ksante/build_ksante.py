"""卡桑帝（K'Sante）Mod 模型，對應基礎角色 iron_warrior。
用法:
  blender -b -P mods/ksante/build_ksante.py -- export                  輸出 mods/ksante/ksante_mod.glb 與 .blend
  blender -b -P mods/ksante/build_ksante.py -- preview <目錄> [集合]    只算預覽圖
只負責「長相」：配色、髮型鬍鬚、肩甲、皮帶、徽章、刺青。骨架、權重、動畫直接沿用 blender/iron_warrior.py，
所以骨頭階層與動畫名稱和 assets/iron_warrior.glb 完全一致。
"""
import math
import os

import numpy as np

_here = os.path.dirname(os.path.abspath(__file__))
_root = os.path.dirname(os.path.dirname(_here))


def dress(g):
    """g：基礎程式的全域變數（工具函式、各部位的 Build 與貼合用曲面）"""
    C, body, head, arms = g['C'], g['body'], g['head'], g['arms_b']
    plate, ribbon, loft, sring, tube, spike, arc_shell = (g[k] for k in ('plate', 'ribbon', 'loft', 'sring', 'tube', 'spike', 'arc_shell'))
    TT, AT_, FRONT, BACK, w_torso, w_arm = (g[k] for k in ('TT', 'AT_', 'FRONT', 'BACK', 'w_torso', 'w_arm'))
    S, AD, AN, AT = g['S'], g['AD'], g['AN'], g['AT']
    GOLD, GOLD_D, FUR, ROPE, TAT = (190, 146, 66), (120, 86, 36), (226, 212, 184), (206, 186, 146), (150, 100, 66)

    # ---- 交叉皮帶（前後）
    for a, b in (((-0.150, 0, 1.462), (0.150, 0, 1.165)), ((0.150, 0, 1.462), (-0.150, 0, 1.165))):
        for d, m in ((FRONT, 1), (BACK, 1)):
            pts = [a, tuple((x + y) / 2 for x, y in zip(a, b)), b]
            body.add(ribbon(TT, pts, d, 0.062, 0.013, 0.020), lambda i, c: C['STRAP'], w_torso, fix=False, ao=0.45)
            body.add(ribbon(TT, pts, d, 0.044, 0.0165, 0.020), lambda i, c: C['BELT'], w_torso, fix=False, ao=0.45)
    # 獅頭徽章：右胸小、左肩前大、背後左肩一枚
    circle = lambda r, n=12: [(r * math.sin(2 * math.pi * k / n), r * math.cos(2 * math.pi * k / n)) for k in range(n)]

    def medal(cx, cz, r, d, sg):
        plate(body, TT, circle(r), d, (cx, 0, cz), (sg, 0, 0), (0, 0, 1), w_torso, 0.030, 0.80, 0.010, mirror=False, a='_GOLD', f='_GOLDD', ao=0.4)
        for px, pz, pr in ((-0.32, 0.30, 0.17), (0.32, 0.30, 0.17), (0, -0.05, 0.24), (0, -0.42, 0.22), (-0.5, -0.1, 0.13), (0.5, -0.1, 0.13)):
            plate(body, TT, circle(r * pr, 6), d, (cx + sg * px * r, 0, cz + pz * r), (sg, 0, 0), (0, 0, 1), w_torso, 0.040, 0.7, 0.004, mirror=False, a='_GOLD', f='_GOLD', ao=0.3)
    C['_GOLD'], C['_GOLDD'] = GOLD, GOLD_D
    medal(-0.105, 1.418, 0.034, FRONT, 1)
    medal(0.112, 1.400, 0.055, FRONT, 1)
    medal(0.120, 1.420, 0.046, BACK, -1)

    # ---- 左肩：三層金邊皮甲＋毛皮領＋繩結（只有左側）
    w_pd = lambda V: {'clavicle_L': 0.45, 'upperarm_L': 0.55}
    for i, rows in enumerate(([(-0.070, 0.112), (-0.010, 0.130), (0.040, 0.128)], [(0.020, 0.118), (0.075, 0.124), (0.110, 0.118)], [(0.090, 0.108), (0.140, 0.112), (0.170, 0.106)])):
        body.add(arc_shell(rows, -104, 104, 12, 0.012), C['SKIRT'] if i % 2 == 0 else C['STRAP'], w_pd, ao=0.45)
        s1, r1 = rows[-1]
        body.add(arc_shell([(s1 - 0.014, r1 + 0.006), (s1 + 0.007, r1 + 0.004)], -106, 106, 12, 0.017), GOLD, w_pd, ao=0.45)
    body.add(arc_shell([(-0.060, 0.133), (0.030, 0.143)], -16, 16, 5, 0.014), GOLD, w_pd, ao=0.45)
    for k in range(9):       # 毛皮領
        a = math.radians(-96 + 24 * k)
        n = -AN * math.cos(a) + AT * math.sin(a)
        V, F, tv = spike(S - AD * 0.062 + n * 0.098, -AD * 0.75 + n * 0.55, 0.085, 0.034, 0.018, None, 5)
        body.add((V, F), None, w_pd, vcol=[np.array(FUR) * (0.80 + 0.20 * t) for t in tv], ao=0.4)
    for a0, dz, r in ((58, 0.0, 0.010), (72, 0.035, 0.010), (40, 0.055, 0.009)):       # 繩索
        q0 = S + AD * 0.03 + (-AN * math.cos(math.radians(100)) + AT * math.sin(math.radians(100))) * 0.118
        q1 = S + AD * 0.17 + (-AN * math.cos(math.radians(a0)) + AT * math.sin(math.radians(a0))) * 0.122 - np.array([0, 0, dz])
        mid = (q0 + q1) / 2 + AT * 0.028 - np.array([0, 0, 0.040 + dz * 0.6])
        pts = [q0 * (1 - t) ** 2 + mid * 2 * t * (1 - t) + q1 * t * t for t in np.linspace(0, 1, 7)]
        body.add(tube(pts, [r * (1.12 if k % 2 else 0.9) for k in range(7)], 5), ROPE, w_pd, ao=0.4)
    q = np.array([0.150, -0.165, 1.375])
    for dx, ln in ((0.0, 0.200), (0.030, 0.165), (0.058, 0.215)):
        pts = [q + (dx, 0.004, 0.0), q + (dx, -0.008, -ln * 0.5), q + (dx, 0.0, -ln)]
        body.add(tube(pts, (0.0085, 0.0085, 0.0085), 5), ROPE, w_torso, ao=0.35)
        body.add(tube([q + (dx, 0.0, -ln + 0.010), q + (dx, 0.0, -ln - 0.022)], (0.013, 0.010), 6), GOLD, w_torso, ao=0.35)

    # ---- 手臂刺青
    out = tuple(AN)
    P = lambda s, v: tuple(S + AD * s + AT * v)
    for s0 in (0.095, 0.125, 0.225):
        for tgt in (True,):
            arms.add(ribbon(AT_, [P(s0, -0.050), P(s0 + 0.030, 0.0), P(s0, 0.050)], out, 0.0065, 0.0030, 0.014, False), TAT, w_arm, mirror=True, fix=False, ao=0.3)

    # ---- 頭：漸層推剪＋頂部短辮、落腮鬍、金耳環
    HAIR, HAIR_L, SKIN = C['HAIR'], C['HAIR_L'], C['SKIN']
    hl = g['hairline']
    fade = tuple(np.array(SKIN) * 0.45 + np.array(HAIR) * 0.55)
    g['hair_shell'](lambda d: hl(d) - 0.004 - 0.012 * (d > 140), 0.0035, 0.012, fade, HAIR, 1.722, 0.018)
    rng = np.random.default_rng(7)
    hair_pt = g['hair_pt']
    for ring, (z, n, tilt) in enumerate(((1.700, 13, 0.62), (1.719, 10, 0.42), (1.733, 5, 0.18))):
        for k in range(n):
            a = 2 * math.pi * (k + 0.5 * (ring % 2)) / n
            p0 = hair_pt(min(z, 1.730), a, 0.004) if ring < 2 else np.array([0.026 * math.cos(a), -0.026 * math.sin(a), 1.742])
            o = np.array([math.cos(a), -math.sin(a), 0.0])
            d1 = o * tilt + np.array([0, 0, 1.0 - 0.35 * tilt])
            d1 /= np.linalg.norm(d1)
            j = rng.normal(0, 0.30, 3)
            d2 = d1 * 0.6 + o * 0.45 + j
            d2 /= np.linalg.norm(d2)
            ln = 0.036 + 0.012 * rng.random()
            pts = [p0 - d1 * 0.012, p0 + d1 * ln * 0.55, p0 + d1 * ln * 0.8 + d2 * ln * 0.45, p0 + d1 * ln * 0.75 + d2 * ln * 0.95]
            c0 = HAIR if (k + ring) % 3 else HAIR_L
            head.add(tube(pts, (0.0125, 0.0135, 0.0115, 0.0060), 5), c0, 'head', ao=0.45)
    # 落腮鬍：貼著下半臉長出的殼，嘴巴留空
    HEAD, FT = g['HEAD'], g['FT']
    n = 24
    rows, vc = [], []
    hd = np.array([r[:5] for r in HEAD])
    for z, grow in ((1.482, -0.012), (1.478, 0.004), (1.490, 0.013), (1.508, 0.015), (1.530, 0.013), (1.556, 0.009), (1.588, 0.0045), (1.622, 0.0030), (1.626, -0.006)):
        zz = max(z, 1.490)
        hw, yf, yb, pw = [np.interp(zz, hd[:, 0], hd[:, k]) for k in (1, 2, 3, 4)]
        r = g['hring'](z, hw, yf, yb, pw, n, grow)
        for j in range(n):      # 臉中央往上收：嘴巴、臉頰露出來；後腦不長
            a = math.degrees(2 * math.pi * j / n)
            fr = abs(a - 90)
            lim = np.interp(fr, [0, 16, 28, 46, 70, 90], [1.538, 1.538, 1.566, 1.574, 1.620, 1.626]) if a < 180 else 1.545
            if z > lim:
                q = g['hring'](lim, *[np.interp(max(lim, 1.49), hd[:, 0], hd[:, k]) for k in (1, 2, 3, 4)], n, -0.004)[j]
                r[j] = q
        if True:
            back = r[:, 1] > 0.045
            r[back] = r[back] * (0.80, 0.80, 1)
        rows.append(r)
        vc += [np.array(HAIR) * (1 - max(0, (z - 1.56) / 0.07) * 0.45) + np.array(SKIN) * max(0, (z - 1.56) / 0.07) * 0.45] * n
    head.add(loft(rows, True, False), None, 'head', vcol=vc, ao=0.5)
    head.add(ribbon(FT, [(-0.036, 0, 1.546), (-0.024, 0, 1.563), (0, 0, 1.5665), (0.024, 0, 1.563), (0.036, 0, 1.546)], FRONT, 0.0135, 0.0075, 0.012), HAIR, 'head', fix=False, ao=0.35)
    EC = np.array([0.0985, 0.008, 1.576])
    ring = [EC + (0.0, 0.013 * math.sin(a), 0.013 * math.cos(a)) for a in np.linspace(0, 2 * math.pi, 11)]
    head.add(tube(ring, 0.0036, 5, up=(1, 0, 0), cap=False), GOLD, 'head', mirror=True, ao=0.3)


LOOK = dict(
    kind='ksante', here=os.path.join(_root, 'blender'), out=os.path.join(_here, 'ksante_mod.glb'), dress=dress,
    glow=(0.10, 0.85, 0.80, 1.0),
    colors=dict(
        SKIN=(124, 78, 52), SKIN_D=(86, 52, 34), HAIR=(30, 22, 20), HAIR_L=(66, 48, 40), EYE=(96, 58, 30),
        STRAP=(92, 58, 38), METAL=(176, 134, 62), METAL_D=(112, 80, 40), TRIM=(196, 152, 72),
        CLOTH=(222, 208, 178), CLOTH_D=(182, 164, 132), BELT=(132, 86, 54), SKIRT=(112, 70, 46), PATTERN=(204, 160, 104), PANTS=(50, 46, 46),
        BOOT=(92, 60, 42), TOE=(84, 78, 74), WRAP=(70, 46, 34), PLATE=(224, 212, 184), PLATE_D=(184, 166, 130), SPIKE=(240, 232, 210), MOUNT=(182, 136, 62), GRIP=(76, 44, 34),
        BLADE=(60, 214, 204), BLADE_L=(206, 255, 244)),
)
_base = os.path.join(_root, 'blender', 'iron_warrior.py')
exec(compile(open(_base, encoding='utf-8').read(), _base, 'exec'), globals())
