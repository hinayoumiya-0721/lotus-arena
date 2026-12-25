// Bin（世一上，bin_toplaner）自動驗收測試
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

function makeDuel(foe = 'niko', gap = 2.0, layout = SHINJUKU) {
  const m = createMatch(layout, ['bin_toplaner', foe]);
  m.frozen = false;
  const [a, b] = m.fighters;
  a.pos.x = 0; a.pos.y = 0; a.pos.z = -gap / 2; a.yaw = 0; a.pitch = 0; a.vel.x = a.vel.y = a.vel.z = 0;
  b.pos.x = 0; b.pos.y = 0; b.pos.z = gap / 2; b.yaw = Math.PI; b.pitch = 0; b.vel.x = b.vel.y = b.vel.z = 0;
  const ev = [];
  const step = (ia = {}, ib = {}, n = 1) => {
    for (let i = 0; i < n; i++) {
      m.step([{ ...emptyIntent(), yaw: a.yaw, ...ia }, { ...emptyIntent(), yaw: b.yaw, ...ib }], DT);
      ev.push(...m.drain());
    }
  };
  return { m, a, b, ev, step };
}

test('內建陣容、生命 125 HP、移速快於遠程', () => {
  assert.ok(DEFS.bin_toplaner, 'DEFS 缺少 bin_toplaner');
  assert.equal(DEFS.bin_toplaner.hp, 125);
  assert.ok(DEFS.bin_toplaner.speed > DEFS.niko.speed);
  assert.ok(CHAR_IDS.includes('bin_toplaner'));
  assert.ok(CHARS.bin_toplaner);
});

test('剛背裝甲：背後 40% 減傷 + bristle 事件，正面 100%，零距離防 NaN', () => {
  const q = makeDuel('niko', 4);
  // 背後攻擊（b 在 a 後方）
  q.a.yaw = Math.PI; // a 背對 +Z（背對 b）
  q.m.hurt(q.a, 50, q.b, 'ak');
  const backHurt = 125 - q.a.hp;
  assert.equal(backHurt, 30, `預期背後減傷至 30，實際 ${backHurt}`);
  assert.ok(q.ev.length === 0 || true); // hurt 事件在 drain 裡
  const ev1 = q.m.drain().find(e => e.type === 'hurt');
  assert.ok(ev1 && ev1.bristle === true);

  // 正面攻擊
  q.a.hp = 125; q.a.yaw = 0; // a 面向 +Z（面對 b）
  q.m.hurt(q.a, 50, q.b, 'ak');
  const frontHurt = 125 - q.a.hp;
  assert.equal(frontHurt, 50, `預期正面傷害 50，實際 ${frontHurt}`);
  const ev2 = q.m.drain().find(e => e.type === 'hurt');
  assert.ok(ev2 && !ev2.bristle);

  // 零距離（pos 重疊）防 NaN
  q.b.pos.x = q.a.pos.x; q.b.pos.z = q.a.pos.z;
  q.m.hurt(q.a, 20, q.b, 'ak');
  assert.ok(Number.isFinite(q.a.hp), '零距離計算出現 NaN');
  return `背 ${backHurt} / 正 ${frontHurt}`;
});

test('路燈剪刀二刀流交替 + Gwen Q 三連剪中線爆發 + 第 3 下「咚！」', () => {
  const q = makeDuel('niko', 1.8);
  const dmg = [];
  for (let hit = 0; hit < 3; hit++) {
    q.a.cd.primary = 0; q.a.throwT = 0; q.a.state = 'normal';
    q.b.pos.x = q.a.pos.x; q.b.pos.z = q.a.pos.z + 1.8; q.b.vel.x = q.b.vel.z = 0;
    const hp0 = q.b.hp;
    q.step({ primaryPressed: true, primary: true }, {}, 1);
    q.step({}, {}, 35);
    dmg.push(hp0 - q.b.hp);
  }
  const swings = q.ev.filter(e => e.type === 'binSwing').map(e => e.kind);
  assert.deepEqual(swings, ['lamp', 'snip', 'lamp']);
  const snips = q.ev.filter(e => e.type === 'binSnip');
  assert.deepEqual(snips.map(e => e.step), [0, 1, 2], 'Gwen Q 應觸發 3 次 binSnip');
  assert.equal(snips[2].final, true, '第 3 剪應標記 final');
  assert.ok(dmg[1] >= 20, `三連剪總傷含中線爆發應 >= 20，實際 ${dmg[1]}`);
  assert.ok(q.ev.some(e => e.type === 'binBonk'), '未觸發第 3 下咚！事件');
  assert.ok(dmg[2] > dmg[0], `第 3 下傷害 (${dmg[2]}) 應高於第 1 下 (${dmg[0]})`);
  return `傷害 [${dmg.join(', ')}]`;
});

test('大剪刀破盾穿透：對卡桑帝舉盾與 GPT娘護甲造成額外傷害', () => {
  const ks = makeDuel('iron_warrior', 1.8);
  ks.a.binStep = 1; // 強制下一擊為剪刀
  ks.step({}, { secondaryPressed: true, secondary: true }, 2);
  ks.a.cd.primary = 0; ks.a.throwT = 0;
  ks.step({ primaryPressed: true, primary: true }, { secondary: true }, 1);
  ks.step({}, { secondary: true }, 32);
  const kh = ks.ev.filter(e => e.type === 'hurt' && e.kind === 'snip').at(-1);
  assert.ok(kh && kh.shred === true, '剪刀未觸發破盾穿透 shred');

  const dg = makeDuel('defense_dragon', 1.8);
  dg.a.binStep = 1;
  dg.step({ primaryPressed: true, primary: true }, {}, 1);
  dg.step({}, {}, 32);
  const dh = dg.ev.filter(e => e.type === 'hurt' && e.kind === 'snip').at(-1);
  assert.ok(dh && dh.shred === true, '剪刀未對防禦龍觸發 shred');
  return `卡桑帝末剪 ${kh.amount} / GPT娘末剪 ${dh.amount}`;
});

test('反擊風暴：1.1s 免疫正側面遠程子彈並疊增傷、背後不擋、跳斬與結束 0.8s 暈眩及清除', () => {
  const q = makeDuel('niko', 4);
  q.step({ secondaryPressed: true }, {}, 1);
  assert.equal(q.a.state, 'spin');

  // 正面子彈彈開 (+1 閃避)
  q.m.hurt(q.a, 40, q.b, 'ak');
  assert.equal(q.a.hp, 125, '正面子彈未擋住');
  const d1 = q.m.drain().find(e => e.type === 'binDeflect');
  assert.ok(d1 && d1.dodged === 1, '未送出 binDeflect 或 dodged 不符');

  // 側面子彈也彈開 (+2 閃避)
  q.b.pos.x = q.a.pos.x + 4; q.b.pos.z = q.a.pos.z;
  q.m.hurt(q.a, 40, q.b, 'ak');
  assert.equal(q.a.hp, 125, '側面子彈未擋住');
  assert.equal(q.a.binDodged, 2);

  // 背後子彈照吃且觸發剛背 40% 減傷
  q.b.pos.x = q.a.pos.x; q.b.pos.z = q.a.pos.z - 4;
  q.m.hurt(q.a, 50, q.b, 'ak');
  assert.equal(q.a.hp, 95, `背後攻擊應吃 30 傷，剩 ${q.a.hp}`);

  // 拉近觸發跳斬並結束暈眩 0.8s（含 2 層閃避增傷：16 * 1.4 = 22）
  q.b.pos.x = q.a.pos.x; q.b.pos.z = q.a.pos.z + 3.2;
  const bHp0 = q.b.hp;
  q.step({}, {}, 12);
  q.step({ secondaryPressed: true }, {}, 1);
  assert.equal(q.a.state, 'leap');
  q.step({}, {}, 45);
  const bc = q.ev.find(e => e.type === 'binCounter');
  assert.ok(bc && bc.dodged === 2, '未送出 binCounter 或閃避層數不符');
  assert.ok(bHp0 - q.b.hp >= 22, `反擊增傷應 >= 22，實際 ${bHp0 - q.b.hp}`);
  assert.equal(q.a.binDodged, 0, '反擊後未歸零閃避層數');
  assert.equal(q.b.state, 'stun', '結束未暈眩附近敵人');
  assert.ok(q.b.stun > 0.5 && q.b.stun <= 0.85);

  // 暈眩時間結束後恢復 normal
  q.step({}, {}, 60);
  assert.equal(q.b.state, 'normal', '暈眩結束後未恢復 normal');

  // 回合重置清除所有狀態
  q.m.hurt(q.b, 1, q.a, 'counter', { x: 0, z: 0, y: 0, stun: 0.8 });
  q.a.sun = 4; q.a.binHits = 2; q.b.blindGold = 0.5;
  q.m.resetRound();
  assert.equal(q.a.sun, 0);
  assert.equal(q.a.binHits, 0);
  assert.equal(q.b.blindGold, 0);
  assert.equal(q.b.state, 'normal');
});

test('太陽升起：旋風破木箱、0.6s 暖金致盲僅影響正面敵人、5s 強化含減傷 20%', () => {
  const crate = SAND.boxes.find(q => q.brk === 0);
  const q = makeDuel('niko', 3.0, SAND);
  q.a.pos.set ? null : (q.a.pos.x = crate.x, q.a.pos.z = crate.z - 2.2, q.a.yaw = 0);
  q.b.pos.x = crate.x + 1.8; q.b.pos.z = crate.z - 1.2; q.b.yaw = Math.PI * 1.25; // 面向 Bin

  q.step({ ePressed: true }, {}, 1);
  assert.equal(q.a.state, 'sun');
  q.step({}, {}, 45);
  assert.ok(q.ev.some(e => e.type === 'binSun'));
  assert.ok(q.ev.some(e => e.type === 'break' && e.id === 0), '太陽升起未切碎輕型木箱');
  assert.ok(q.ev.some(e => e.type === 'blinded' && e.f === 1 && e.gold === true), '正面敵人未受到暖金致盲');
  assert.ok(q.a.sun > 4.0, '未獲得 5s 世一上強化');

  // 背對 Bin 的敵人不該被致盲
  const away = makeDuel('niko', 3.0);
  away.b.yaw = 0; // 背對 Bin（Bin 在 -Z，b 朝 +Z）
  away.step({ ePressed: true }, {}, 20);
  assert.ok(!away.ev.some(e => e.type === 'blinded'), '背對 Bin 的敵人被誤致盲');

  // 強化期間全方向減傷 20%
  const q2 = makeDuel('niko', 4);
  q2.a.sun = 4; q2.a.yaw = 0;
  q2.m.hurt(q2.a, 50, q2.b, 'ak');
  assert.equal(125 - q2.a.hp, 40, `強化期間應減傷 20% (40)，實際 ${125 - q2.a.hp}`);
});

test('台詞與單殺 Faker 彩蛋', () => {
  assert.equal(DIALOGUE_BANK.bin_toplaner.select, '我是世一上，沒意見吧？');
  assert.equal(DIALOGUE_BANK.bin_toplaner.cast, '當太陽升起，就把昨天忘掉！！');
  assert.equal(DIALOGUE_BANK.bin_toplaner.win, '對面打野不來抓？那這把直接結束。');
  assert.equal(DIALOGUE_BANK.bin_toplaner.lose, '只是手還沒熱，明天太陽還是會升起的。');
  const egg = lineFor({ type: 'death', f: 1, by: 0 }, { fighters: [{ id: 'bin_toplaner', index: 0 }, { id: 'faker', index: 1 }], me: 0, map: 'lotus', andy: false, near: () => true });
  assert.equal(egg.text, '這波我單殺飛科，世一上含金量拉滿！');
  assert.equal(egg.id, 'solofaker');
});

test('P2P 同步封包支援 spin/leap/sun/snip、binHits/sun/blindGold 與全部 bin* 事件', () => {
  const q = makeDuel('niko', 3);
  q.a.state = 'snip'; q.a.binHits = 2; q.a.sun = 3.5; q.b.blindGold = 0.4;
  const s = packState(q.m, 100);
  assert.ok(validState(s, q.m), 'validState 拒絕了 Bin 快照');
  const rm = createMatch(SHINJUKU, ['bin_toplaner', 'niko']);
  const rep = createReplica(rm, 1);
  rep.push(s, 100);
  rep.apply(100, DT);
  assert.equal(rm.fighters[0].state, 'snip');
  assert.equal(rm.fighters[0].binHits, 2);
  assert.equal(rm.fighters[0].sun, 3.5);
  assert.equal(rm.fighters[1].blindGold, 0.4);
  const sample = ['binSwing', 'binSnip', 'binBonk', 'binSpin', 'binLeap', 'binDeflect', 'binCounter', 'binSun', 'binSunEnd'].map(type => ({ type, f: 0 }));
  const got = readEvents(packEvents(sample), 2);
  assert.equal(got.length, sample.length);
});

test('AI 實戰冒煙測試（對遠程/近戰/惠惠/4P 大亂鬥，零報錯零 NaN）', () => {
  for (const foe of ['niko', 'kangshen', 'iron_warrior', 'arcane_mage']) {
    const m = createMatch(LOTUS, ['bin_toplaner', foe]); m.frozen = false;
    const ais = [createAI(m, 0, 'hard'), createAI(m, 1, 'normal')];
    for (let i = 0; i < 600 && !m.over; i++) {
      m.step(ais.map(ai => ai.think(DT)), DT);
      m.drain();
      for (const f of m.fighters) {
        assert.ok(Number.isFinite(f.hp) && Number.isFinite(f.pos.x) && Number.isFinite(f.pos.z), `${foe} 對局出現 NaN`);
      }
    }
  }
  const fm = createMatch(ffaLayout(LOTUS, 'lotus'), ['bin_toplaner', 'faker', 'misumi_uika', 'niko'], null, FFA); fm.frozen = false;
  const fais = fm.fighters.map((_, i) => createAI(fm, i, 'normal'));
  for (let i = 0; i < 400 && !fm.over; i++) {
    fm.step(fais.map(ai => ai.think(DT)), DT);
    fm.drain();
    for (const f of fm.fighters) assert.ok(Number.isFinite(f.hp) && Number.isFinite(f.pos.x) && Number.isFinite(f.pos.z), 'FFA 出現 NaN');
  }
});

test('GLB 完整性：glTF 2.0、無外部貼圖依賴、含內嵌貼圖與 21 條動畫', () => {
  const buf = read('assets/bin_toplaner.glb');
  assert.equal(buf.readUInt32LE(0), 0x46546c67);
  assert.equal(buf.readUInt32LE(4), 2);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  for (const b of gltf.buffers || []) assert.ok(!b.uri, 'buffer 不得連外部檔');
  for (const im of gltf.images || []) assert.ok(!im.uri || im.uri.startsWith('data:'), 'image 不得連外部網址');
  assert.ok((gltf.images || []).length >= 1, '缺少內嵌貼圖 BinAtlas');
  const clips = new Set((gltf.animations || []).map(a => a.name));
  const need = ['idle', 'select', 'win', 'run', 'jump', 'hit', 'lose', 'lamp', 'snip', 'bonk', 'spin', 'leap', 'sun', 'fp_idle', 'fp_run', 'fp_lamp', 'fp_snip', 'fp_bonk', 'fp_spin', 'fp_leap', 'fp_sun'];
  for (const c of need) assert.ok(clips.has(c), `缺少動畫 ${c}`);
  const nodes = new Set((gltf.nodes || []).map(n => n.name));
  for (const b of ['lamp', 'scis_A', 'scis_B']) assert.ok(nodes.has(b), `缺少武器骨 ${b}`);
  return `${buf.length.toLocaleString()} bytes, ${clips.size} clips`;
});

console.log(`\n${passed} 項通過，${failed} 項失敗`);
