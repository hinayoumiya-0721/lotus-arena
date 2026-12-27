// 外觀與文字 Mod：讀取、檢查、保存，以及把外部模型接到原本的骨架與動畫上。不影響任何戰鬥數值。
import * as THREE from 'three';

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const NAMES = { nailong: '奶蛙', kangshen: '康神', jiyue: '五條悟', niko: 'NiKo', faker: 'Faker', slash_fighter: '兩面宿儺', donk: 'donk', arcane_mage: '惠惠', iron_warrior: '卡桑帝', melody_support: '劉德華', defense_dragon: 'GPT娘', misumi_uika: '三角初華', bin_toplaner: 'Bin', hatsune_miku: '初音未來', lao_da: '牢大', theshy_top: 'TheShy' };
const ALIAS = { theshy: 'theshy_top', shy: 'theshy_top', '馬頭': 'theshy_top', laoda: 'lao_da', '牢大': 'lao_da', hooper: 'lao_da', gojo: 'jiyue', space_fighter: 'jiyue', spacefighter: 'jiyue', teacher: 'jiyue', frog: 'nailong', sniper: 'kangshen', rifler: 'niko', rusher: 'donk', entry_fragger: 'donk', unkillable_demon_king: 'faker', mage: 'faker', sukuna: 'slash_fighter', slasher: 'slash_fighter', slashfighter: 'slash_fighter', megumin: 'arcane_mage', arcanemage: 'arcane_mage', wizard: 'arcane_mage', '奧術法師': 'arcane_mage', '惠惠': 'arcane_mage', '法師': 'arcane_mage', ksante: 'iron_warrior', "k'sante": 'iron_warrior', ironwarrior: 'iron_warrior', tank: 'iron_warrior', '鋼鐵戰士': 'iron_warrior', '卡桑帝': 'iron_warrior', andylau: 'melody_support', andy_lau: 'melody_support', singer: 'melody_support', melody: 'melody_support', support: 'melody_support', '旋律歌者': 'melody_support', '劉德華': 'melody_support', '刘德华': 'melody_support', '天王': 'melody_support', '天王歌神': 'melody_support', dragon: 'defense_dragon', gpt: 'defense_dragon', gptgirl: 'defense_dragon', gpt_chan: 'defense_dragon', gptdragon: 'defense_dragon', 'gpt娘': 'defense_dragon', '防禦龍': 'defense_dragon', uika: 'misumi_uika', misumi: 'misumi_uika', '三角初華': 'misumi_uika', '初華': 'misumi_uika', bin: 'bin_toplaner', bintoplaner: 'bin_toplaner', toplaner: 'bin_toplaner', '世一上': 'bin_toplaner', '阿賓': 'bin_toplaner', '賓': 'bin_toplaner', miku: 'hatsune_miku', hatsune: 'hatsune_miku', hatsunemiku: 'hatsune_miku', '初音': 'hatsune_miku', '初音未來': 'hatsune_miku', '初音未来': 'hatsune_miku', '公主殿下': 'hatsune_miku' };

// 技能鍵，順序與選角畫面的技能列相同；後面是可用的別名
export const SKILLS = {
  nailong: { primary: ['charge', 'lmb'], g: ['rock', 'stone'], e: ['pound', 'quake'], secondary: ['slam', 'rmb', 'ultimate'], passive: ['belly', 'hide'] },
  kangshen: { primary: ['sniper', 'lmb'], pistol: [], g: ['flash', 'flashbang'], secondary: ['dash', 'rmb', 'shift'], e: ['gesture', 'ultimate'] },
  jiyue: { primary: ['push', 'punch', 'repulsion', 'lmb'], secondary: ['shield', 'dash', 'blink', 'rmb', 'shift'], g: ['well', 'pull', 'gravity'], e: ['beam', 'field', 'domain', 'tide', 'ultimate'], passive: ['heal', 'regen'], crit: ['critical'] },
  faker: { primary: ['pulse', 'arcane', 'lmb'], secondary: ['flash', 'dash', 'rmb', 'shift'], e: ['wall', 'guards', 'shuffle', 'ultimate'], g: ['taunt', 'shhh', 'shh'] },
  slash_fighter: { primary: ['dismantle', 'slash', '解', 'lmb'], secondary: ['cleave', 'dash', '捌', 'rmb', 'shift'], e: ['shrine', 'domain', 'fuga', 'ultimate', '領域'] },
  donk: { primary: ['spray', 'ak', 'lmb'], secondary: ['slide', 'dash', 'rmb', 'shift'], e: ['pop', 'flash', 'flashbang', 'ultimate'], passive: ['run', 'rush'], g: ['taunt', 'roar'] },
  niko: { primary: ['ak', 'lmb'], secondary: ['strafe', 'dash', 'rmb', 'shift'], e: ['deagle', 'ultimate'], passive: ['slap'] },
  iron_warrior: { primary: ['smash', 'quake', 'ntofo', 'lmb'], secondary: ['guard', 'ram', 'shield', 'dash', 'rmb', 'shift'], e: ['rage', 'allout', 'all_out', 'haul', 'ultimate'], passive: ['body', 'pride'] },
  melody_support: { primary: ['note', 'chord', 'song', 'lmb'], secondary: ['aegis', 'shield', 'ward', 'rmb', 'shift'], e: ['finale', 'encore', 'wave', 'charm', 'ultimate'], passive: ['trio', 'echo'] },
  defense_dragon: { primary: ['token', 'burst', 'lmb'], secondary: ['refuse', 'shield', 'policy', 'tail', 'rmb', 'shift'], e: ['think', 'quota', 'domain', 'ultimate'], passive: ['guardrail', 'glide'] },
  arcane_mage: { primary: ['mbolt', 'bolt', 'missile', 'lmb'], secondary: ['blink', 'dash', 'rmb', 'shift'], e: ['meteor', 'explosion', 'ultimate'] },
  misumi_uika: { primary: ['guitar', 'strum', 'lmb'], secondary: ['barrier', 'wall', 'rmb', 'shift'], e: ['log', 'ultimate'], passive: ['pace', 'dust'] },
  bin_toplaner: { primary: ['lamp', 'snip', 'bonk', 'lmb'], secondary: ['counter', 'spin', 'leap', 'rmb', 'shift'], e: ['risingsun', 'sun', 'ultimate'], passive: ['bristle', 'shell'] },
  hatsune_miku: { primary: ['leek', 'scallion', 'lmb'], secondary: ['notedash', 'dash', 'rmb', 'shift'], e: ['sonicbeam', 'sonic', 'ultimate'], passive: ['rhythm', 'beat'] },
  lao_da: { primary: ['fadeaway', 'ball', 'lmb'], secondary: ['elbow', 'tea', 'rmb', 'shift'], e: ['airdunk', 'dunk', 'soar', 'ultimate'], passive: ['mamba'] },
  theshy_top: { primary: ['soulspear', 'spear', 'lmb'], secondary: ['darkin', 'blade', 'rmb', 'shift'], e: ['godfall', 'descend', 'ultimate'], passive: ['bloodlust', 'stride'] },
};
// 特效配色鍵與別名
export const COLORS = {
  nailong: { hit: [], shock: ['shockwave', 'slam'] },
  kangshen: { muzzle: [], tracer: [], hit: [], laser: [], aura: ['gesture'], afterimage: ['dash'] },
  jiyue: { pull: ['gravity', 'well', 'attraction', '引力'], push: ['repulsion', 'orb', '斥力'], beam: ['pierce', 'collapse', '貫穿波', '光束'], beamCore: ['beam_core', 'core'], field: ['domain', 'tide', 'overload', '領域'], shield: ['buffer', '護盾'], crit: ['critical', '臨界重擊'], heal: ['regen', '自癒'], afterimage: ['dash', 'blink', '殘影'] },
  faker: { bolt: ['pulse', 'orb', '脈衝'], flash: ['blink', '閃現'], wall: ['guards', '禁軍之牆'], afterimage: ['dash', '殘影'] },
  slash_fighter: { slash: ['dismantle', '解', '斬擊'], cleave: ['heavy', 'black', '捌', '重斬'], domain: ['shrine', 'field', '領域'], fire: ['fuga', 'arrow', '火焰'], afterimage: ['dash', 'blink', '殘影'] },
  donk: { muzzle: [], tracer: [], hit: [], afterimage: ['slide', 'dash', '殘影'] },
  niko: { muzzle: [], tracer: [], hit: [], slap: [], steady: ['strafe'], afterimage: ['dash'] },
  iron_warrior: { blade: ['rage', 'allout', 'edge'], impact: ['smash', 'hit'], shock: ['quake', 'shockwave'], guard: ['shield', 'block'], afterimage: ['ram', 'dash', '殘影'] },
  melody_support: { note: ['bolt', '音符'], gold: ['chord', 'trail', '尾跡'], aegis: ['shield', 'ward', '護盾'], finale: ['wave', 'ultimate', '音浪'], charm: ['heart', '魅惑'], afterimage: ['dash', '殘影'] },
  defense_dragon: { token: ['bolt', '能量針'], core: ['highlight', '亮部'], shield: ['refuse', 'policy', '護盾'], domain: ['think', 'field', '領域'] },
  arcane_mage: { bolt: ['mbolt', 'magic'], blink: ['rune', 'dash'], circle: ['chant', 'sigil'], explosion: ['meteor', 'blast', 'flame'], gold: ['ring', 'core'], afterimage: ['dash', 'blink'] },
  misumi_uika: { afterimage: ['dash', 'slide', '殘影'] },
  bin_toplaner: { gold: ['spin', 'counter'], sun: ['risingsun', '太陽'], cyan: ['scissors', 'snip', '剪刀'], brass: ['lamp', '路燈'] },
  hatsune_miku: { cyan: ['miku', '青藍'], hi: ['glow', '亮光'], green: ['leek', '大蔥'], note: ['note', '音符'], afterimage: ['dash', '殘影'] },
  lao_da: { purple: ['mamba', 'soar'], gold: ['dunk'], ball: ['basketball', '籃球'], tea: ['冰紅茶'] },
  theshy_top: { spear: ['長矛'], blood: ['darkin', 'wings'], ember: ['火花'] },
};
const FIELDS = ['displayName', 'skillNames', 'vfxColors', 'quotes', 'glbBase64'];
const QUOTES = new Set(['select', 'cast', 'win', 'lose', 'exhausted']);
const NOTE = new Set(['id', 'character', 'characterId', 'target', 'name', 'version', 'author', 'description', 'format', 'comment', '$schema']);
const MAX_JSON = 80e6;

const charId = k => { const s = String(k).trim().toLowerCase(); return has(NAMES, s) ? s : has(ALIAS, s) ? ALIAS[s] : null; };
const find = (table, k) => { const s = String(k).trim().toLowerCase(); for (const id of Object.keys(table)) if (id.toLowerCase() === s || table[id].includes(s)) return id; return null; };
const text = (v, max, what, warn) => {
  if (typeof v !== 'string') throw Error(`${what} 必須是文字`);
  const s = [...v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').trim()];
  if (!s.length) throw Error(`${what} 不能是空白`);
  if (s.length > max) warn.push(`${what} 超過 ${max} 字，已截短`);
  return s.slice(0, max).join('');
};

function readChar(id, o, warn) {
  if (!isObj(o)) throw Error(`「${id}」的內容格式不對`);
  const out = {}, who = NAMES[id];
  for (const k of Object.keys(o)) if (!FIELDS.includes(k) && !NOTE.has(k)) warn.push(`略過不認得的欄位 ${k}`);
  if (o.displayName != null) out.displayName = text(o.displayName, 16, 'displayName', warn);
  if (o.skillNames != null) {
    const list = Object.keys(SKILLS[id]), src = Array.isArray(o.skillNames) ? Object.fromEntries(o.skillNames.map((v, i) => [list[i] ?? `第 ${i + 1} 個技能`, v])) : o.skillNames;
    if (!isObj(src)) throw Error('skillNames 必須是物件或陣列');
    out.skillNames = {};
    for (const [k, v] of Object.entries(src)) { if (v == null) continue; const s = find(SKILLS[id], k); if (s) out.skillNames[s] = text(v, 20, `skillNames.${k}`, warn); else warn.push(`${who}沒有技能 ${k}`); }
  }
  if (o.vfxColors != null) {
    if (!isObj(o.vfxColors)) throw Error('vfxColors 必須是物件');
    out.vfxColors = {};
    for (const [k, v] of Object.entries(o.vfxColors)) {
      if (v == null) continue;
      const m = typeof v === 'string' && /^\s*(?:#|0x)?([0-9a-f]{3}|[0-9a-f]{6})\s*$/i.exec(v);
      if (!m) throw Error(`vfxColors.${k} 不是十六進位色碼，例如 #3FB5A6`);
      const s = find(COLORS[id], k); if (!s) { warn.push(`${who}沒有特效 ${k}`); continue; }
      out.vfxColors[s] = '#' + (m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]).toLowerCase();
    }
  }
  if (o.quotes != null) {
    if (!isObj(o.quotes)) throw Error('quotes 必須是物件');
    out.quotes = {};
    for (const [k, v] of Object.entries(o.quotes)) {
      if (v == null) continue;
      const key = String(k).trim().toLowerCase();
      if (!QUOTES.has(key)) { warn.push(`略過不認得的台詞鍵 quotes.${k}`); continue; }
      out.quotes[key] = text(v, 60, `quotes.${k}`, warn);
    }
  }
  if (o.glbBase64) out.glb = decode(o.glbBase64);
  return out;
}

function decode(v) {
  if (typeof v !== 'string') throw Error('glbBase64 必須是文字');
  const s = v.replace(/^\s*data:[^,]{0,200},/, '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  let bin; try { bin = atob(s); } catch { throw Error('glbBase64 不是有效的 Base64'); }
  const b = new Uint8Array(bin.length); for (let i = 0; i < b.length; i++) b[i] = bin.charCodeAt(i);
  glbHeader(b);
  return b;
}

// 只接受自我包含、不需額外解碼器的 GLB：離線也能用，也不會連到外部網址
function glbHeader(b) {
  const bad = m => { throw Error('模型無法使用：' + m); };
  if (b.length < 20) bad('檔案不完整');
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), n = d.getUint32(12, true);
  if (d.getUint32(0, true) !== 0x46546c67) bad('內容不是 .glb');
  if (d.getUint32(4, true) !== 2) bad('只支援 glTF 2.0');
  if (d.getUint32(8, true) > b.length || 20 + n > b.length) bad('檔案不完整');
  let j; try { j = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + n))); } catch { bad('檔頭損壞'); }
  if ([...(j.buffers || []), ...(j.images || [])].some(q => q.uri && !/^data:/i.test(q.uri))) bad('貼圖要打包在 .glb 裡，不能連到外部檔案');
  const ext = [...(j.extensionsRequired || []), ...(j.extensionsUsed || [])].find(e => /draco|meshopt|basisu/i.test(e));
  if (ext) bad(`不支援壓縮格式 ${ext}，匯出時請關閉壓縮`);
  if (!j.skins?.length) bad('沒有骨架');
}

/** 解析 Mod 文字，回傳 { chars, warnings }；內容有誤時丟出可直接顯示的錯誤 */
export function parseMod(str) {
  if (str.length > MAX_JSON) throw Error('檔案太大（上限 80 MB）');
  let o; try { o = JSON.parse(str.replace(/^\ufeff/, '')); } catch { throw Error('不是有效的 JSON'); }
  if (!isObj(o)) throw Error('JSON 最外層必須是物件');
  const warnings = [], chars = {}, one = o.id ?? o.character ?? o.characterId ?? o.target;
  const add = (k, v) => { const id = charId(k); if (!id) throw Error(`找不到角色「${String(k).slice(0, 24)}」，可用：nailong、kangshen、jiyue（space_fighter）、niko、faker、slash_fighter、donk、arcane_mage、iron_warrior、melody_support、defense_dragon、misumi_uika、bin_toplaner、hatsune_miku、lao_da、theshy_top`); const c = readChar(id, v, warnings); if (Object.keys(c).length) chars[id] = { ...chars[id], ...c }; };
  if (typeof one === 'string') add(one, o);
  else if (isObj(o.characters)) for (const [k, v] of Object.entries(o.characters)) add(k, v);
  else if (Array.isArray(o.characters)) for (const v of o.characters) add(v?.id ?? v?.character ?? '', v);
  else for (const [k, v] of Object.entries(o)) { if (NOTE.has(k)) continue; if (FIELDS.includes(k)) throw Error('請用 "id" 指定要套用的角色'); add(k, v); }
  if (!Object.keys(chars).length) throw Error('檔案裡沒有可套用的內容');
  return { chars, warnings: [...new Set(warnings)] };
}

// ───────── 模型 ─────────
const CORE = /^(hips|spine|chest|neck|head|upperarm_[LR]|forearm_[LR]|hand_[LR]|thigh_[LR]|shin_[LR]|foot_[LR])$/;
const WEAPON = /^(?:[KND]_(?:Gun|Pistol|Flash|AK|Deagle)|I_(?:Tonfa|Shield|Blade)|M_Mic(?:Glow)?|G_Rune|B_(?:Lamp|LampGlow|Scissors|Shell|Sun)|H_(?:Leek|Ring)|L_(?:Ball|Tea)|T_(?:Spear|Sword|Core|Wings))/;
const partOf = o => [o.name, o.parent?.name || ''].find(n => /^([KJNFSDAIMGUBHLT]_|Body|Face)/.test(n)) || '';

/** 讓外部模型沿用原角色的動畫：缺的動畫、輔助骨、武器由原模型補上。回傳可直接取代原本的 gltf */
export function adaptModel(id, gltf, base) {
  const warnings = [], scene = gltf.scene, bones = {}, nodes = new Set(), own = [];
  scene.traverse(o => { nodes.add(o.name); if (o.isBone) bones[o.name] = o; if (o.isMesh) own.push(o); });
  if (!own.some(o => o.isSkinnedMesh)) throw Error('模型無法使用：網格沒有綁定骨架');
  const baseBones = []; base.scene.traverse(o => { if (o.isBone) baseBones.push(o); });
  const lack = baseBones.filter(b => CORE.test(b.name) && !bones[b.name]).map(b => b.name);
  if (lack.length) throw Error(`模型無法使用：缺少骨頭 ${lack.slice(0, 4).join('、')}${lack.length > 4 ? ` 等 ${lack.length} 根` : ''}`);
  // 輔助骨（槍口、眼睛、手指…）：依原模型的位置補上
  for (const b of baseBones) if (!bones[b.name] && bones[b.parent?.name]) {
    const n = new THREE.Bone(); n.name = b.name; n.position.copy(b.position); n.quaternion.copy(b.quaternion); n.scale.copy(b.scale);
    bones[b.parent.name].add(n); bones[b.name] = n; nodes.add(b.name);
  }
  // 原本的武器網格
  scene.updateMatrixWorld(true);
  const parts = new Set(own.map(o => WEAPON.exec(partOf(o))?.[0]).filter(Boolean)), graft = [];
  base.scene.traverse(o => { const p = o.isSkinnedMesh && WEAPON.exec(partOf(o))?.[0]; if (p && !parts.has(p)) graft.push(o); });
  graft.forEach((o, i) => {
    const list = o.skeleton.bones.map(b => bones[b.name]); if (list.some(b => !b)) return;
    const m = new THREE.SkinnedMesh(o.geometry, o.material); m.name = `${WEAPON.exec(partOf(o))[0]}_${90 + i}`;
    scene.add(m); m.bind(new THREE.Skeleton(list, o.skeleton.boneInverses.map(q => q.clone())), o.bindMatrix.clone());
  });
  // 動畫：同名的用外部模型的，其餘沿用原本的；指向不存在骨頭的軌道先去掉，避免警告
  const mine = new Map();
  for (const c of gltf.animations) { const n = c.name.split('|').pop(); const t = c.tracks.filter(q => nodes.has(q.name.slice(0, q.name.lastIndexOf('.')))); if (t.length) mine.set(n, new THREE.AnimationClip(n, c.duration, t)); }
  const animations = base.animations.map(c => mine.get(c.name) || new THREE.AnimationClip(c.name, c.duration, c.tracks.filter(q => nodes.has(q.name.slice(0, q.name.lastIndexOf('.'))))));
  const arms = id === 'nailong' || own.some(o => /^[KJNFSDAIMGUBHLT]_Arms/.test(partOf(o)));
  if (!arms) warnings.push(`沒有名為 ${{ kangshen: 'K', jiyue: 'J', niko: 'N', faker: 'F', slash_fighter: 'S', donk: 'D', arcane_mage: 'A', iron_warrior: 'I', melody_support: 'M', defense_dragon: 'G', misumi_uika: 'U', bin_toplaner: 'B', hatsune_miku: 'H', lao_da: 'L', theshy_top: 'T' }[id]}_Arms 的網格，第一人稱沿用原本的手`);
  return { gltf: { scene, animations }, view: arms ? { scene, animations } : base, own, warnings };
}
export function disposeModel(q) {
  for (const o of q?.own || []) { o.geometry.dispose(); for (const m of [].concat(o.material)) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } }
}

// ───────── 本機保存（IndexedDB）─────────
const run = (mode, fn) => new Promise((ok, no) => {
  const t = setTimeout(() => no(Error('timeout')), 5000), end = f => v => { clearTimeout(t); f(v); };
  const r = indexedDB.open('lotus-duel-mods', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onerror = r.onblocked = end(() => no(r.error || Error('blocked')));
  r.onsuccess = () => {
    const db = r.result, tx = db.transaction('kv', mode), q = fn(tx.objectStore('kv'));
    tx.oncomplete = end(() => { db.close(); ok(q.result); });
    tx.onerror = tx.onabort = end(() => { db.close(); no(tx.error || Error('abort')); });
  };
});
export const saveMods = chars => run('readwrite', s => s.put(chars, 'mods'));
export const clearMods = () => run('readwrite', s => s.delete('mods'));
export const loadMods = () => run('readonly', s => s.get('mods'));
