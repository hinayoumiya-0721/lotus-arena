"""將 mods/gojo/gojo_mod.glb 轉為 data:model/gltf-binary;base64,... 並打包成 mods/gojo_mod.json。"""
import base64
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
MODS_DIR = os.path.dirname(HERE)
GLB_PATH = os.path.join(HERE, 'gojo_mod.glb')
OUT_PATH = os.path.join(MODS_DIR, 'gojo_mod.json')

with open(GLB_PATH, 'rb') as f:
    glb_bytes = f.read()

glb_b64 = 'data:model/gltf-binary;base64,' + base64.b64encode(glb_bytes).decode('ascii')

mod_data = {
    'id': 'jiyue',
    'name': '五條悟 Mod',
    'version': '1.0.0',
    'description': '將空間格鬥家（眼罩老師）外觀、技能名稱、台詞與特效配色替換為五條悟 (Satoru Gojo)',
    'displayName': '五條悟',
    'skillNames': {
        'primary': '術式反轉・赫',
        'secondary': '無下限術式',
        'g': '術式順轉・蒼',
        'e': '領域展開・無量空處 / 虛式・茈',
        'passive': '反轉術式',
        'crit': '黑閃',
    },
    'vfxColors': {
        'pull': '#0088ff',
        'push': '#ff2233',
        'beam': '#9933ff',
        'beamCore': '#14062b',
        'field': '#0a0520',
        'shield': '#66ccff',
        'crit': '#ff1144',
        'heal': '#44aaff',
        'afterimage': '#0088ff',
    },
    'quotes': {
        'select': '天上天下，唯我獨尊。……會贏喔。',
        'cast': '41 秒即興『茈』，接好了。',
        'win': '沒辦法，誰叫我最強呢。',
        'lose': '……怎麼感覺腰涼涼的？（變 2.5 條）',
    },
    'glbBase64': glb_b64,
}

with open(OUT_PATH, 'w', encoding='utf-8') as f:
    json.dump(mod_data, f, ensure_ascii=False, separators=(',', ':'))

print(f'GLB size: {len(glb_bytes):,} bytes ({len(glb_bytes) / 1024:.1f} KB)')
print(f'JSON size: {os.path.getsize(OUT_PATH):,} bytes ({os.path.getsize(OUT_PATH) / 1024 / 1024:.2f} MB)')
print(f'Wrote: {OUT_PATH}')
