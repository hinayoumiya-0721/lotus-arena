"""打包卡桑帝 (K'Sante) Mod：將 mods/ksante/ksante_mod.glb 轉為 Base64 並產出 mods/ksante_mod.json。"""
import base64
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
MODS_DIR = os.path.dirname(HERE)
GLB_PATH = os.path.join(HERE, 'ksante_mod.glb')
OUT_PATH = os.path.join(MODS_DIR, 'ksante_mod.json')

with open(GLB_PATH, 'rb') as f:
    glb_bytes = f.read()

glb_b64 = 'data:model/gltf-binary;base64,' + base64.b64encode(glb_bytes).decode('ascii')

mod_data = {
    'id': 'iron_warrior',
    'name': "卡桑帝 K'Sante Mod",
    'version': '1.0.0',
    'description': "將基礎角色「鋼鐵戰士」外觀、技能名稱、台詞與特效配色替換為納祖瑪之傲 卡桑帝 (K'Sante)",
    'displayName': '卡桑帝',
    'skillNames': {
        'primary': '恩托浮打擊',
        'secondary': '開闢之路',
        'e': '全盛姿態 All Out',
        'passive': '納祖瑪之傲',
    },
    'vfxColors': {
        'blade': '#38e0d0',
        'impact': '#ffe0a0',
        'shock': '#e8b04a',
        'guard': '#6fe6da',
        'afterimage': '#4fd8cc',
    },
    'quotes': {
        'select': '4700 血、329 護甲、201 魔抗，準備好了嗎？',
        'cast': '全盛姿態！拆盾換攻！',
        'win': '有控有位移有真傷，這就是卡桑帝。',
        'lose': '納祖瑪的驕傲……今天先下班。',
    },
    'glbBase64': glb_b64,
}

with open(OUT_PATH, 'w', encoding='utf-8') as f:
    json.dump(mod_data, f, ensure_ascii=False, separators=(',', ':'))

print(f'GLB size: {len(glb_bytes):,} bytes ({len(glb_bytes) / 1024:.1f} KB)')
print(f'JSON size: {os.path.getsize(OUT_PATH):,} bytes ({os.path.getsize(OUT_PATH) / 1024 / 1024:.2f} MB)')
print(f'Wrote: {OUT_PATH}')
