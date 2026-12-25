"""打包天王歌神 Mod：將 mods/andylau/andylau_mod.glb 轉為 Base64 並產出 mods/andylau_mod.json。"""
import base64
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
GLB_PATH = os.path.join(HERE, 'andylau_mod.glb')
OUT_PATH = os.path.join(os.path.dirname(HERE), 'andylau_mod.json')

with open(GLB_PATH, 'rb') as f:
    glb_bytes = f.read()

mod_data = {
    'id': 'melody_support',
    'name': '天王歌神 Mod（劉德華）',
    'version': '1.0.0',
    'description': '將基礎角色「旋律歌者」的外觀、技能名稱、台詞與特效配色換成紅金舞台西裝的天王歌神',
    'displayName': '劉德華',
    'skillNames': {
        'primary': '忘情音波',
        'secondary': '巨星護盾',
        'e': '安可！《恭喜發財》',
        'passive': '天王返場',
    },
    'vfxColors': {
        'note': '#ff3b30',
        'gold': '#ffd25a',
        'aegis': '#ffc23d',
        'finale': '#ff4a2e',
        'charm': '#ff5c8a',
        'afterimage': '#ffc23d',
    },
    'quotes': {
        'select': '還沒過年我就先解凍來上班了。',
        'cast': '我恭喜你發財！！（全場魅惑）',
        'win': '這杯忘情水，算我請客。',
        'lose': '大潤發還沒打烊，我先回去了。',
    },
    'glbBase64': 'data:model/gltf-binary;base64,' + base64.b64encode(glb_bytes).decode('ascii'),
}

with open(OUT_PATH, 'w', encoding='utf-8') as f:
    json.dump(mod_data, f, ensure_ascii=False, separators=(',', ':'))

print(f'GLB size: {len(glb_bytes):,} bytes ({len(glb_bytes) / 1024:.1f} KB)')
print(f'JSON size: {os.path.getsize(OUT_PATH):,} bytes ({os.path.getsize(OUT_PATH) / 1024 / 1024:.2f} MB)')
print(f'Wrote: {OUT_PATH}')
