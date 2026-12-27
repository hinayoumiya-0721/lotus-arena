// 模型載入、頭像算圖、外觀與文字 Mod
import nailongGlb from '../../assets/nailong.glb';
import kangGlb from '../../assets/kangshen.glb';
import jiyueGlb from '../../assets/jiyue.glb';
import nikoGlb from '../../assets/niko.glb';
import fakerGlb from '../../assets/faker.glb';
import slashGlb from '../../assets/slash_fighter.glb';
import donkGlb from '../../assets/donk.glb';
import arcaneGlb from '../../assets/arcane_mage.glb';
import ironGlb from '../../assets/iron_warrior.glb';
import melodyGlb from '../../assets/melody_support.glb';
import dragonGlb from '../../assets/defense_dragon.glb';
import uikaGlb from '../../assets/misumi_uika.glb';
import binGlb from '../../assets/bin_toplaner.glb';
import mikuGlb from '../../assets/hatsune_miku.glb';
import laoGlb from '../../assets/lao_da.glb';
import shyGlb from '../../assets/theshy_top.glb';
import arenaGlb from '../../assets/arena.glb';
import shinjukuGlb from '../../assets/shinjuku.glb';
import { renderFace, renderSplash, GUNS_OF, renderGun } from '../portraits.js';
import { FACE_ART, hasStaticSplash, setSplash } from '../splash.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ViewModel } from '../actor.js';
import { adaptModel, disposeModel, parseMod, saveMods, clearMods } from '../mods.js';
import { gltfs, vms, live, renderer, ui, G, menuPool, fields, input } from './core.js';
import { nadeGeo, buildNade } from './props.js';
import { baseRatio, resScale, resize } from './display.js';
import { frame } from './loop.js';
import { stage } from './maps.js';

const RAW_GLB = { nailong: nailongGlb, kangshen: kangGlb, jiyue: jiyueGlb, niko: nikoGlb, faker: fakerGlb, slash_fighter: slashGlb, donk: donkGlb, arcane_mage: arcaneGlb, iron_warrior: ironGlb, melody_support: melodyGlb, defense_dragon: dragonGlb, misumi_uika: uikaGlb, bin_toplaner: binGlb, hatsune_miku: mikuGlb, lao_da: laoGlb, theshy_top: shyGlb, arena: arenaGlb, shinjuku: shinjukuGlb };
export const glbJobs = {}, mapKey = id => id === 'shinjuku' ? 'shinjuku' : id === 'training' || id === 'sand_citadel' || id === 'emerald_rift' || id === 'tokyo_dome_live' ? 'training' : 'arena';

export function ensureGlb(id) {
  if (id === 'training') return Promise.resolve(gltfs.training ||= {});   // 訓練場、Dust2、召喚峽谷由程式產生，不需要模型
  if (gltfs[id]) return Promise.resolve(gltfs[id]);
  if (glbJobs[id]) return glbJobs[id];
  const raw = RAW_GLB[id];
  if (!raw) return Promise.reject(new Error('Unknown asset: ' + id));
  glbJobs[id] = parse(raw).then(g => {
    gltfs[id] = g;
    if (id in { nailong: 1, kangshen: 1, jiyue: 1, niko: 1, faker: 1, slash_fighter: 1, donk: 1, arcane_mage: 1, iron_warrior: 1, melody_support: 1, defense_dragon: 1, misumi_uika: 1, bin_toplaner: 1, hatsune_miku: 1, lao_da: 1, theshy_top: 1 }) baseGltf[id] = g;
    if ((id === 'kangshen' || id === 'donk') && !nadeGeo) buildNade(id);
    if ((id === 'kangshen' || id === 'jiyue' || id === 'niko' || id === 'faker' || id === 'slash_fighter' || id === 'donk' || id === 'arcane_mage' || id === 'iron_warrior' || id === 'melody_support' || id === 'defense_dragon' || id === 'misumi_uika' || id === 'bin_toplaner' || id === 'hatsune_miku' || id === 'lao_da' || id === 'theshy_top') && !vms[id]) buildView(id);
    if (id === 'kangshen' && !live.vm) live.vm = vms.kangshen;
    return g;
  }).finally(() => { delete glbJobs[id]; });
  return glbJobs[id];
}

// 頭像與武器圖：模型載入後各算一次；換 Mod 時清掉重算
const artOf = {};
export function makeArt(ids) {
  const todo = ids.filter(id => gltfs[id] && artOf[id] !== gltfs[id]); if (!todo.length) return;
  const faces = {}, guns = {}, splashes = {};
  try {
    for (const id of todo) {
      faces[id] = !modModels[id] && FACE_ART[id] ? FACE_ART[id] : renderFace(renderer, gltfs[id], id);      // 換了 Mod 模型就改用模型算的頭像
      if (modModels[id] || !hasStaticSplash(id)) {
        const sp = renderSplash(renderer, gltfs[id], id);
        setSplash(id, sp);
        splashes[id] = sp;
      } else {
        setSplash(id, null);
      }
      for (const k of GUNS_OF[id] || []) { const g = renderGun(renderer, gltfs[id], k); if (g) guns[k] = g; }
      artOf[id] = gltfs[id];
    }
    ui.setArt({ faces, guns, splashes });
    stage?.refreshLed?.();
  } catch (e) { console.warn('頭像算圖失敗，改用內建圖示', e); }
  renderer.setPixelRatio(baseRatio * resScale); resize();
}
export function warmRest() {
  const queue = ['nailong', 'kangshen', 'jiyue', 'niko', 'faker', 'slash_fighter', 'donk', 'arcane_mage', 'iron_warrior', 'melody_support', 'defense_dragon', 'misumi_uika', 'bin_toplaner', 'hatsune_miku', 'lao_da', 'theshy_top', 'arena', 'shinjuku'].filter(id => !gltfs[id]);
  const next = () => {
    const id = queue.shift();
    if (!id) { if (G.mode === 'select') { makeArt(Object.keys(baseGltf)); frame(0); } return; }   // 全部載入後，選角頭像一起換成算圖
    ensureGlb(id).catch(() => {}).finally(() => {
      if (typeof requestIdleCallback === 'function') requestIdleCallback(() => setTimeout(next, 60), { timeout: 600 });
      else setTimeout(next, 80);
    });
  };
  setTimeout(next, 120);
}

// ---------------------------------------------------------------- 外觀與文字 Mod（只換外觀，不改任何戰鬥數值）
const baseGltf = {}, modModels = {};
export let mods = {};
const loader = new GLTFLoader();
const parse = b => new Promise((ok, no) => loader.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '', ok, no));
function buildView(id) {
  const v = vms[id] = new ViewModel(modModels[id]?.view || gltfs[id], id);
  if (stage) v.sun.position.copy(stage.sunDir);
  renderer.compile(v.scene, v.camera);
}
const BASE_COLORS = {
  iron_warrior: { blade: '#38e0d0', impact: '#ffe0a0', shock: '#e8b04a', guard: '#6fe6da', afterimage: '#4fd8cc' },
  melody_support: { note: '#ff3b30', gold: '#ffd25a', aegis: '#ffc23d', finale: '#ff4a2e', charm: '#ff5c8a', afterimage: '#ffc23d' },
  defense_dragon: { token: '#c9b2ff', core: '#f6f2ff', shield: '#b79aff', domain: '#a07cff' },
  jiyue: { pull: '#0088ff', push: '#ff2233', beam: '#9933ff', beamCore: '#14062b', field: '#0a0520', shield: '#66ccff', crit: '#ff1144', heal: '#44aaff', afterimage: '#0088ff' },
  slash_fighter: { slash: '#ff1e3c', cleave: '#1a0005', domain: '#4a000e', fire: '#ff6a00', afterimage: '#ff1e3c' },
  arcane_mage: { bolt: '#ff4418', blink: '#ff2244', circle: '#ff2a1a', explosion: '#ff6600', gold: '#ffd24c', afterimage: '#ff2a3c' },
  misumi_uika: { afterimage: '#c864ff' },
  bin_toplaner: { gold: '#ffcb42', sun: '#ffe994', cyan: '#45d8ff', brass: '#d99b2a' },
  hatsune_miku: { cyan: '#39c5bb', hi: '#a8fff8', green: '#58ba4c', note: '#4ef0e4', afterimage: '#39c5bb' },
  lao_da: { purple: '#9a4dff', gold: '#ffc53a', ball: '#ff8a2c', tea: '#ffa43a' },
  theshy_top: { spear: '#7df0ff', blood: '#ff2a3c', ember: '#ff8a4a' },
};
export const modColors = () => {
  const out = { ...BASE_COLORS };
  for (const [id, m] of Object.entries(mods)) if (m.vfxColors) out[id] = { ...out[id], ...m.vfxColors };
  return out;
};
// 模型全部解析成功才一次換上；任何一步失敗都維持原狀
export async function applyMods(next) {
  await Promise.all(Object.keys(next).map(id => ensureGlb(id)));
  const fresh = {}, notes = [];
  try {
    for (const [id, m] of Object.entries(next)) if (m.glb && m.glb !== mods[id]?.glb) {
      let g; try { g = await parse(m.glb); } catch { throw Error('模型無法使用：檔案損壞或格式不支援'); }
      fresh[id] = { own: [] }; g.scene.traverse(o => { if (o.isMesh) fresh[id].own.push(o); });
      fresh[id] = adaptModel(id, g, baseGltf[id]); notes.push(...fresh[id].warnings);
    }
  } catch (e) { for (const q of Object.values(fresh)) disposeModel(q); throw e; }
  const prev = mods; mods = next;
  for (const id of Object.keys(baseGltf)) {
    if (!fresh[id] && (next[id]?.glb || null) === (prev[id]?.glb || null)) continue;
    const old = modModels[id]; if (fresh[id]) modModels[id] = fresh[id]; else delete modModels[id];
    gltfs[id] = modModels[id]?.gltf || baseGltf[id];
    if (menuPool[id]) { menuPool[id].root.removeFromParent(); menuPool[id].dispose(); delete menuPool[id]; }
    if (vms[id]) { const cur = live.vm === vms[id]; buildView(id); if (cur) live.vm = vms[id]; }
    disposeModel(old);
  }
  for (const q of Object.values(fields)) q.fx.setColors(modColors());
  if (stage) makeArt(Object.keys(artOf));
  ui.setMods(mods); input.refreshLabels();
  return notes;
}
export async function loadModFile(file) {
  if (file.size > 80e6) throw Error('檔案太大（上限 80 MB）');
  const { chars, warnings } = parseMod(await file.text());
  const notes = [...warnings, ...await applyMods({ ...mods, ...chars })], who = Object.keys(chars).map(ui.charName).join('、');
  let kept = true; try { await saveMods(mods); } catch { kept = false; }
  return `已套用 Mod：${who}${kept ? '' : '（無法保存，只用於這次）'}${notes.length ? `。${notes.slice(0, 2).join('；')}` : ''}`;
}
export async function resetMods() {
  await applyMods({});
  try { await clearMods(); } catch { throw Error('外觀已還原，但清除保存的檔案失敗，重新整理後可能又出現'); }
  return '已還原預設外觀與文字';
}
