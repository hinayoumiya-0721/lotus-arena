// 初音未來（hatsune_miku）自動驗收測試
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMatch, emptyIntent, DEFS, DT } from '../src/sim.js';
import { createAI } from '../src/ai.js';
import { packState, validState, createReplica, packEvents, readEvents } from '../src/netplay.js';
import { CHAR_IDS, CHARS } from '../src/ui/content.js';
import { DIALOGUE_BANK, lineFor } from '../src/ui/dialogue.js';
import { ffaLayout, FFA } from '../src/rules.js';

const read = p => readFileSync(new URL('../' + p, import.meta.url));
const LOTUS = JSON.parse(read('src/layout.json').toString('utf8'));
const SHINJUKU = JSON.parse(read('src/layout-shinjuku.json').toString('utf8'));
const SAND = JSON.parse(read('src/layout-sand.json').toString('utf8'));

let passed = 0, failed = 0;
function test(name, fn) {
  try { const info = fn(); passed++; console.log(`  PASS  ${name}${info ? `  (${info})` : ''}`); }
  catch (e) { failed++; process.exitCode = 1; console.log(`  FAIL  ${name}: ${e.message}`); }
}

function makeDuel(foe = 'niko', gap = 6.0, layout = SHINJUKU) {
  const m = createMatch(layout, ['hatsune_miku', foe]);
  m.frozen = false;
  const [a, b] = m.fighters;
  a.pos.x = 0; a.pos.y = 0; a.pos.z = -gap / 2; a.yaw = 0; a.pitch = -0.02; a.vel.x = a.vel.y = a.vel.z = 0;
  b.pos.x = 0; b.pos.y = 0; b.pos.z = gap / 2; b.yaw = Math.PI; b.pitch = 0; b.vel.x = b.vel.y = b.vel.z = 0;
  const ev = [];
  const step = (ia = {}, ib = {}, n = 1) => {
    for (let i = 0; i < n; i++) {
      m.step([{ ...emptyIntent(), yaw: a.yaw, pitch: a.pitch, ...ia }, { ...emptyIntent(), yaw: b.yaw, ...ib }], DT);
      ev.push(...m.drain());
    }
  };
  return { m, a, b, ev, step };
}

test('內建陣容、生命 95 HP、基礎移速偏快', () => {
  assert.ok(DEFS.hatsune_miku, 'DEFS 缺少 hatsune_miku');
  assert.equal(DEFS.hatsune_miku.hp, 95);
  assert.ok(DEFS.hatsune_miku.speed > DEFS.niko.speed);
  assert.ok(CHAR_IDS.includes('hatsune_miku'));
  assert.ok(CHARS.hatsune_miku);
});

test('甩蔥連射＋被動「世界第一的節奏」（4 命中觸發 2.5s 加速與強化大蔥）', () => {
  const q = makeDuel('nailong', 6.5);
  let hits = 0;
  for (let shot = 0; shot < 4; shot++) {
    q.a.cd.primary = 0; q.a.throwT = 0; q.b.hp = q.b.maxHp;
    q.b.pos.x = 0; q.b.pos.z = 3.25; q.b.vel.x = q.b.vel.z = 0;
    q.step({ primaryPressed: true }, {}, 1);
    q.step({}, {}, 25);
  }
  hits = q.ev.filter(e => e.type === 'mikuLeekHit').length;
  assert.equal(hits, 4, `預期命中 4 次，實際 ${hits}`);
  assert.ok(q.ev.some(e => e.type === 'mikuRhythm'), '未觸發世界第一的節奏事件');
  assert.ok(q.a.mikuRhythm > 1.8, `節奏加速時間異常：${q.a.mikuRhythm}`);
  assert.equal(q.a.mikuAmp, 1, '未獲得下一次強化標記');

  // 第 5 發應消耗強化標記並造成更高傷害
  q.a.cd.primary = 0; q.a.throwT = 0; q.b.hp = q.b.maxHp;
  q.b.pos.x = 0; q.b.pos.z = 3.25; q.b.vel.x = q.b.vel.z = 0;
  const normalDmg = q.ev.find(e => e.type === 'hurt' && e.kind === 'leek').amount;
  q.step({ primaryPressed: true }, {}, 1);
  q.step({}, {}, 25);
  const ampHit = q.ev.filter(e => e.type === 'hurt' && e.kind === 'leek').at(-1);
  assert.equal(q.a.mikuAmp, 0, '強化標記未消耗');
  assert.ok(ampHit.amount > normalDmg, `強化蔥傷害 ${ampHit.amount} 應大於普通蔥 ${normalDmg}`);
  return `普通 ${normalDmg} / 強化 ${ampHit.amount}`;
});

test('Dust2 木門穿射 65% 傷害規則（甩蔥與超高速音浪）', () => {
  const g = SAND.boxes.find(b => b.kind === 'gate');
  const runShot = (wood, isSonic) => {
    const lay = wood ? SAND : { ...SAND, boxes: SAND.boxes.filter(b => b.kind !== 'gate') };
    const m = createMatch(lay, ['hatsune_miku', 'nailong']); m.frozen = false;
    const [a, b] = m.fighters;
    Object.assign(a.pos, { x: g.x - 3, y: 0, z: g.z }); Object.assign(b.pos, { x: g.x + 3, y: 0, z: g.z });
    a.yaw = Math.PI / 2; a.pitch = Math.atan2(1.1 - a.def.eye, 6);
    const ev = [];
    for (let i = 0; i < 40; i++) {
      m.step([{ ...emptyIntent(), yaw: a.yaw, pitch: a.pitch, ...(i === 0 ? (isSonic ? { ePressed: true } : { primaryPressed: true }) : {}) }, emptyIntent()], DT);
      ev.push(...m.drain());
    }
    const h = ev.find(e => e.type === 'hurt' && e.f === 1 && e.kind === (isSonic ? 'sonic' : 'leek'));
    return { amt: h?.amount ?? 0, through: !!h?.through, gates: ev.filter(e => e.type === 'gate').length };
  };
  const lOpen = runShot(false, false), lWood = runShot(true, false);
  assert.ok(lOpen.amt > 0 && lWood.through && lWood.gates > 0 && Math.abs(lWood.amt - lOpen.amt * 0.65) <= 1, `甩蔥無門 ${lOpen.amt} / 隔門 ${lWood.amt}`);
  const sOpen = runShot(false, true), sWood = runShot(true, true);
  assert.ok(sOpen.amt > 0 && sWood.through && sWood.gates > 0 && Math.abs(sWood.amt - sOpen.amt * 0.65) <= 1, `音浪無門 ${sOpen.amt} / 隔門 ${sWood.amt}`);
  return `甩蔥 ${lOpen.amt}→${lWood.amt}, 音浪 ${sOpen.amt}→${sWood.amt}`;
});

test('音階衝刺・高跳：向移動方向衝刺且 1.5s 內跳躍高度顯著提升', () => {
  const measureJump = (dashFirst) => {
    const q = makeDuel('niko', 12);
    if (dashFirst) { q.step({ secondaryPressed: true, mx: 1 }, {}, 1); q.step({}, {}, 12); }
    let maxY = 0;
    q.step({ jump: true }, {}, 1);
    for (let i = 0; i < 60; i++) { q.step({}, {}, 1); maxY = Math.max(maxY, q.a.pos.y); }
    return { maxY, hop: q.a.mikuHop, ev: q.ev };
  };
  const normal = measureJump(false), boosted = measureJump(true);
  assert.ok(boosted.ev.some(e => e.type === 'mikuDash'), '未送出 mikuDash 事件');
  assert.ok(boosted.maxY > normal.maxY * 1.4, `高跳高度 ${boosted.maxY.toFixed(2)} 未顯著高於常態 ${normal.maxY.toFixed(2)}`);
  return `常態 ${normal.maxY.toFixed(2)}m → 高跳 ${boosted.maxY.toFixed(2)}m`;
});

test('E 鍵超高速音浪：持續 1.6s 多段連續傷害、減速與回合重置清除', () => {
  const q = makeDuel('niko', 7);      // 奶蛙常駐減傷 80%，不能當傷害的靶
  const hp0 = q.b.hp;
  q.step({ ePressed: true }, {}, 1);
  assert.equal(q.a.state, 'sonic');
  q.step({}, {}, 105);
  assert.equal(q.a.state, 'normal', '音浪結束後未回到 normal');
  const ticks = q.ev.filter(e => e.type === 'hurt' && e.kind === 'sonic');
  const dealt = hp0 - q.b.hp;
  assert.ok(ticks.length >= 6, `多段音浪應至少命中 6 次，實際 ${ticks.length}`);
  assert.ok(dealt >= 36, `音浪總傷應 >= 36，實際 ${dealt}`);
  assert.ok(q.ev.some(e => e.type === 'mikuSonicStart') && q.ev.some(e => e.type === 'mikuSonicEnd'));

  q.a.mikuBeat = 3; q.a.mikuRhythm = 2; q.a.mikuAmp = 1; q.a.mikuHop = 1;
  q.m.resetRound();
  assert.equal(q.a.mikuBeat, 0);
  assert.equal(q.a.mikuRhythm, 0);
  assert.equal(q.a.mikuAmp, 0);
  assert.equal(q.a.mikuHop, 0);
  return `${ticks.length} 段，總傷 ${dealt}`;
});

test('台詞與初華對位彩蛋', () => {
  assert.ok(DIALOGUE_BANK.hatsune_miku.select);
  assert.ok(DIALOGUE_BANK.hatsune_miku.cast);
  const egg = lineFor({ type: 'death', f: 1, by: 0 }, { fighters: [{ id: 'hatsune_miku', index: 0 }, { id: 'misumi_uika', index: 1 }], me: 0, map: 'lotus', andy: false, near: () => true });
  assert.equal(egg.id, 'idolbattle');
});

test('P2P 同步封包支援 sonic 狀態、leek 投射物、miku* 欄位與事件', () => {
  const q = makeDuel('niko', 8);
  q.step({ primaryPressed: true }, {}, 8);
  q.a.state = 'sonic'; q.a.mikuBeat = 2; q.a.mikuRhythm = 1.8; q.a.mikuAmp = 1; q.a.mikuHop = 0.9;
  const s = packState(q.m, 100);
  assert.ok(validState(s, q.m), 'validState 拒絕了初音快照');
  const rm = createMatch(SHINJUKU, ['hatsune_miku', 'niko']);
  const rep = createReplica(rm, 1);
  rep.push(s, 100);
  rep.apply(100, DT);
  assert.equal(rm.fighters[0].state, 'sonic');
  assert.equal(rm.fighters[0].mikuBeat, 2);
  assert.equal(rm.fighters[0].mikuRhythm, 1.8);
  assert.equal(rm.fighters[0].mikuAmp, 1);
  assert.equal(rm.fighters[0].mikuHop, 0.9);
  assert.ok(rm.orbs.some(o => o.kind === 'leek'), 'leek 投射物未還原');
  const sample = ['mikuThrow', 'mikuLeekHit', 'mikuDash', 'mikuRhythm', 'mikuSonicStart', 'mikuSonicTick', 'mikuSonicEnd'].map(type => ({ type, f: 0 }));
  assert.equal(readEvents(packEvents(sample), 2).length, sample.length);
});

test('AI 實戰冒煙測試（1v1 與 4P 大亂鬥，無報錯無 NaN）', () => {
  for (const foe of ['niko', 'nailong', 'bin_toplaner', 'misumi_uika']) {
    const m = createMatch(LOTUS, ['hatsune_miku', foe]); m.frozen = false;
    const ais = [createAI(m, 0, 'hard'), createAI(m, 1, 'normal')];
    for (let i = 0; i < 600 && !m.over; i++) {
      m.step(ais.map(ai => ai.think(DT)), DT); m.drain();
      for (const f of m.fighters) assert.ok(Number.isFinite(f.hp) && Number.isFinite(f.pos.x) && Number.isFinite(f.pos.z));
    }
  }
  const fm = createMatch(ffaLayout(LOTUS, 'lotus'), ['hatsune_miku', 'niko', 'faker', 'bin_toplaner'], null, FFA); fm.frozen = false;
  const fais = fm.fighters.map((_, i) => createAI(fm, i, 'normal'));
  for (let i = 0; i < 400 && !fm.over; i++) {
    fm.step(fais.map(ai => ai.think(DT)), DT); fm.drain();
    for (const f of fm.fighters) assert.ok(Number.isFinite(f.hp) && Number.isFinite(f.pos.x) && Number.isFinite(f.pos.z));
  }
});

test('GLB 完整性：glTF 2.0、無外部貼圖依賴、含雙馬尾 4 節骨骼與全部動畫', () => {
  const buf = read('assets/hatsune_miku.glb');
  assert.equal(buf.readUInt32LE(0), 0x46546c67);
  assert.equal(buf.readUInt32LE(4), 2);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  for (const b of gltf.buffers || []) assert.ok(!b.uri, 'buffer 不得連外部檔');
  for (const im of gltf.images || []) assert.ok(!im.uri || im.uri.startsWith('data:'), 'image 不得連外部網址');
  const nodes = new Set((gltf.nodes || []).map(n => n.name));
  for (const sd of ['_L', '_R']) for (let i = 1; i <= 4; i++) assert.ok(nodes.has(`twintail${i}${sd}`), `缺少骨骼 twintail${i}${sd}`);
  assert.ok(nodes.has('leek'), '缺少 leek 骨骼');
  const clips = new Set((gltf.animations || []).map(a => a.name));
  for (const c of ['idle', 'select', 'win', 'run', 'jump', 'hit', 'lose', 'throw', 'throw2', 'dash', 'sonic', 'fp_idle', 'fp_run', 'fp_throw', 'fp_throw2', 'fp_dash', 'fp_sonic']) {
    assert.ok(clips.has(c), `缺少動畫 ${c}`);
  }
  return `${clips.size} 段動畫, ${(buf.length / 1024).toFixed(0)} KB`;
});

console.log(`\n${passed} 項通過，${failed} 項失敗`);
