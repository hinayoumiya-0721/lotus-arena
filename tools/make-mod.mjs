// 把 .glb 包進 Mod JSON：node tools/make-mod.mjs <角色> <模型.glb> <輸出.json> [沿用的.json]
import { readFileSync, writeFileSync } from 'node:fs';
const [id, glb, out, base] = process.argv.slice(2);
if (!id || !glb || !out) { console.log('用法：node tools/make-mod.mjs <nailong|kangshen|space_fighter|niko|faker|slash_fighter|donk|arcane_mage|iron_warrior|melody_support|defense_dragon> <模型.glb> <輸出.json> [沿用名稱與配色的.json]'); process.exit(1); }
const src = base ? JSON.parse(readFileSync(base, 'utf8')) : {};
const own = src.characters?.[id] ?? src[id] ?? (src.id === id ? src : {});
writeFileSync(out, JSON.stringify({ ...own, id, glbBase64: readFileSync(glb).toString('base64') }));
console.log('已寫入', out);
