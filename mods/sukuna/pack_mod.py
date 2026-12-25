"""將 mods/sukuna/sukuna_mod.glb 轉為 data:model/gltf-binary;base64,... 並打包成 mods/sukuna_mod.json。"""
import base64
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
MODS_DIR = os.path.dirname(HERE)
GLB_PATH = os.path.join(HERE, 'sukuna_mod.glb')
OUT_PATH = os.path.join(MODS_DIR, 'sukuna_mod.json')

with open(GLB_PATH, 'rb') as f:
    glb_bytes = f.read()

glb_b64 = 'data:model/gltf-binary;base64,' + base64.b64encode(glb_bytes).decode('ascii')

mod_data = {
    'id': 'slash_fighter',
    'name': '兩面宿儺 Mod',
    'version': '1.0.0',
    'description': '將基礎角色「斬擊者」外觀、技能名稱、台詞與特效配色替換為兩面宿儺 (Ryomen Sukuna — 新宿決戰版)',
    'displayName': '兩面宿儺',
    'skillNames': {
        'primary': '解',
        'secondary': '捌',
        'e': '領域展開・伏魔御廚子 / 竈・開',
    },
    'vfxColors': {
        'slash': '#ff1e3c',
        'cleave': '#1a0005',
        'domain': '#4a000e',
        'fire': '#ff6a00',
        'afterimage': '#ff1e3c',
    },
    'quotes': {
        'select': '12 月 24 日，剛好拿你來熱身。',
        'cast': '領域展開——伏魔御廚子！',
        'win': '你很強，我這輩子都不會忘記你。',
        'lose': '魔虛羅！魔虛羅快救我啊！！',
    },
    'glbBase64': glb_b64,
}

with open(OUT_PATH, 'w', encoding='utf-8') as f:
    json.dump(mod_data, f, ensure_ascii=False, separators=(',', ':'))

print(f'GLB size: {len(glb_bytes):,} bytes ({len(glb_bytes) / 1024:.1f} KB)')
print(f'JSON size: {os.path.getsize(OUT_PATH):,} bytes ({os.path.getsize(OUT_PATH) / 1024 / 1024:.2f} MB)')
print(f'Wrote: {OUT_PATH}')
