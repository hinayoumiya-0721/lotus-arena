"""天王歌神外觀：紅金賀歲舞台西裝、側分後梳、復古金麥。骨架、權重與動畫完全沿用 blender/melody_support.py。
用法:
  blender -b -P mods/andylau/build_andylau.py -- export                   輸出 mods/andylau/andylau_mod.glb
  blender -b -P mods/andylau/build_andylau.py -- preview <目錄> [集合]
"""
import os

_dir = os.path.dirname(os.path.abspath(__file__))
_base = os.path.join(os.path.dirname(os.path.dirname(_dir)), 'blender', 'melody_support.py')


def _dress(g):
    """金邊加碼：肩頭與下襬的幾何回紋"""
    body, arms_b, ribbon, col = g['body'], g['arms_b'], g['ribbon'], g['C']
    np, S, AD, AT, AN = g['np'], g['S'], g['AD'], g['AT'], g['AN']
    # 肩線金條與小菱形
    for k, off in ((0.0, 0.010), (0.022, 0.009)):
        pts = [tuple(S + AD * (0.128 + k) + AT * x + AN * 0.09) for x in (-0.040, 0.0, 0.040)]
        arms_b.add(ribbon(g['ST'], pts, tuple(-AN), 0.0060, off - 0.004, 0.02), col['TRIM'], g['w_arm'], mirror=True, fix=False, ao=0.3)
    # 下襬回紋：前後各一排方折金線
    for d, xs in ((g['FRONT'], (0.128, 0.172)), (g['BACK'], (0.030, 0.082, 0.134))):
        for x in xs:
            w, z0, z1 = 0.017, 0.836, 0.866
            path = [(x - w, 0, z0), (x - w, 0, z1), (x + w, 0, z1), (x + w, 0, z0 + 0.010), (x - w * 0.3, 0, z0 + 0.010), (x - w * 0.3, 0, z1 - 0.011)]
            body.add(ribbon(g['CT'], path, d, 0.0042, 0.0030, 0.012), col['TRIM'], g['w_skirt'], mirror=True, fix=False, ao=0.3)


LOOK = dict(
    here=os.path.dirname(_base), out=os.path.join(_dir, 'andylau_mod.glb'), blend=os.path.join(_dir, 'andylau_mod.blend'), hair='swept', dress=_dress, glow=(0.55, 0.30, 0.04, 1.0),
    colors=dict(SKIN=(238, 198, 166), SKIN_D=(204, 152, 122), HAIR_D=(16, 15, 19), HAIR_L=(58, 55, 66), FADE=(28, 26, 31), BROW=(22, 19, 22), IRIS=(42, 28, 22),
                COAT=(158, 14, 34), COAT_D=(104, 8, 24), LAPEL=(82, 6, 20), TRIM=(240, 188, 62), VEST=(150, 108, 40), SHIRT=(250, 248, 242), TIE=(204, 148, 44), BUTTON=(250, 206, 86),
                PANTS=(62, 10, 22), STRIPE=(198, 146, 46), SHOE=(18, 16, 20), SHOE_L=(72, 68, 78), SOLE=(10, 10, 12), MIC=(226, 168, 48), MIC_D=(128, 82, 24), MIC_L=(255, 220, 116)))
exec(compile(open(_base, encoding='utf-8').read(), _base, 'exec'), globals())
