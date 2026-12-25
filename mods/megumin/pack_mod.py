"""打包惠惠 (Megumin) Mod：將 mods/megumin/megumin_mod.glb 轉為 Base64 並產出 mods/megumin_mod.json。"""
import base64
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
MODS_DIR = os.path.dirname(HERE)
GLB_PATH = os.path.join(HERE, 'megumin_mod.glb')
OUT_PATH = os.path.join(MODS_DIR, 'megumin_mod.json')

with open(GLB_PATH, 'rb') as f:
    glb_bytes = f.read()

glb_b64 = 'data:model/gltf-binary;base64,' + base64.b64encode(glb_bytes).decode('ascii')

mod_data = {
    'id': 'arcane_mage',
    'name': '惠惠 Megumin Mod',
    'version': '1.0.0',
    'description': '將基礎角色「奧術法師」外觀、技能名稱、台詞與特效配色替換為紅魔族大法師 惠惠 (Megumin)',
    'displayName': '惠惠',
    'skillNames': {
        'primary': '赤紅魔彈',
        'secondary': '撤步閃爍',
        'e': '爆裂魔法 Explosion!!',
    },
    'vfxColors': {
        'bolt': '#ff4418',
        'blink': '#ff2244',
        'circle': '#ff2a1a',
        'explosion': '#ff6600',
        'gold': '#ffd24c',
        'afterimage': '#ff2a3c',
    },
    'quotes': {
        'select': '吾乃惠惠！紅魔族首屈一指的大魔法師！',
        'cast': '黑より黒く……Explosion！！',
        'win': '今日一發，心滿意足！',
        'lose': '魔力耗盡……拜託誰來背我一下……',
        'exhausted': '魔力耗盡……',
    },
    'glbBase64': glb_b64,
}

with open(OUT_PATH, 'w', encoding='utf-8') as f:
    json.dump(mod_data, f, ensure_ascii=False, separators=(',', ':'))

print(f'GLB size: {len(glb_bytes):,} bytes ({len(glb_bytes) / 1024:.1f} KB)')
print(f'JSON size: {os.path.getsize(OUT_PATH):,} bytes ({os.path.getsize(OUT_PATH) / 1024 / 1024:.2f} MB)')
print(f'Wrote: {OUT_PATH}')
