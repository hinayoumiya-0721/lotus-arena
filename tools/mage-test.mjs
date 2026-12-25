// 奧術法師（arcane_mage）與惠惠 Mod（mods/megumin_mod.json）綜合自動驗收
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { createMatch, emptyIntent, DEFS, DT } from '../src/sim.js';
import { GATE_DAMAGE } from '../src/sim/defs.js';
import { ffaLayout } from '../src/rules.js';
import { createAI } from '../src/ai.js';
import { parseMod } from '../src/mods.js';
import { packState, validState, createReplica, packEvents, readEvents } from '../src/netplay.js';

const loadLayout = (f) => JSON.parse(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'));
const lotus = loadLayout('layout.json');
const shinjuku = loadLayout('layout-shinjuku.json');
const sand = loadLayout('layout-sand.json');

const readGlbJson = (path) => {
  const b = readFileSync(path);
  const jl = b.readUInt32LE(12);
  return { size: b.length, json: JSON.parse(b.subarray(20, 20 + jl).toString('utf8')) };
};

const boneTree = (gltf) => {
  const nodes = gltf.nodes || [];
  const jointSet = new Set(gltf.skins[0].joints);
  const parent = {};
  nodes.forEach((n, i) => (n.children || []).forEach((c) => { parent[c] = i; }));
  return [...jointSet].map((i) => `${nodes[i].name}<-${parent[i] !== undefined ? nodes[parent[i]].name : 'ROOT'}`).sort();
};

const animNames = (gltf) => (gltf.animations || []).map((a) => a.name).sort();
const meshNames = (gltf) => (gltf.meshes || []).map((m) => m.name).sort();

let passed = 0;
const test = (name, fn) => { fn(); console.log(`  PASS  ${name}`); passed++; };

// 1. Mod JSON 驗證
test('mods/megumin_mod.json parses cleanly with warnings: []', () => {
  const raw = readFileSync('mods/megumin_mod.json', 'utf8');
  const { chars, warnings } = parseMod(raw);
  assert.deepEqual(warnings, [], `Unexpected warnings: ${JSON.stringify(warnings)}`);
  assert.ok(chars.arcane_mage, 'Missing arcane_mage entry');
  const m = chars.arcane_mage;
  assert.equal(m.displayName, '惠惠');
  assert.equal(m.skillNames.primary, '赤紅魔彈');
  assert.equal(m.skillNames.secondary, '撤步閃爍');
  assert.equal(m.skillNames.e, '爆裂魔法 Explosion!!');
  assert.equal(m.quotes.cast, '黑より黒く……Explosion！！');
  assert.equal(m.quotes.win, '今日一發，心滿意足！');
  assert.ok(m.glb && m.glb.length > 50000);
  const sz = statSync('mods/megumin_mod.json').size;
  assert.ok(sz < 3_000_000, `JSON too large: ${sz}`);
  console.log(`        (JSON ${(sz / 1024 / 1024).toFixed(2)} MB)`);
});

// 2. GLB 骨架／動畫／網格 100% 一致性檢查（零外部貼圖）
test('assets/arcane_mage.glb and mods/megumin/megumin_mod.glb match 100% in bones, meshes, clips & have no external URIs', () => {
  const base = readGlbJson('assets/arcane_mage.glb');
  const mod = readGlbJson('mods/megumin/megumin_mod.glb');
  for (const [label, g] of [['base', base], ['mod', mod]]) {
    assert.ok(g.size < 1_500_000, `${label} GLB too large: ${g.size}`);
    const extUris = [...(g.json.buffers || []), ...(g.json.images || [])].filter((q) => q.uri && !/^data:/i.test(q.uri));
    assert.equal(extUris.length, 0, `${label} has external URIs: ${JSON.stringify(extUris)}`);
    const exts = [...(g.json.extensionsRequired || []), ...(g.json.extensionsUsed || [])];
    assert.ok(!exts.some((e) => /draco|meshopt|basisu/i.test(e)), `${label} uses forbidden extension: ${exts}`);
  }
  assert.deepEqual(boneTree(mod.json), boneTree(base.json), 'Bone hierarchy mismatch!');
  assert.deepEqual(animNames(mod.json), animNames(base.json), 'Animation clips mismatch!');
  assert.deepEqual(meshNames(mod.json), meshNames(base.json), 'Mesh names mismatch!');
  assert.ok(meshNames(base.json).includes('A_Arms'), 'Missing A_Arms for ViewModel');
  assert.ok(meshNames(base.json).includes('A_Staff'), 'Missing A_Staff');
  assert.ok(meshNames(base.json).includes('A_Orb'), 'Missing A_Orb');
  assert.ok(meshNames(base.json).includes('A_Eyepatch'), 'Missing A_Eyepatch');
  assert.ok(animNames(base.json).includes('collapse'), 'Missing collapse clip');
  assert.ok(animNames(base.json).includes('chant'), 'Missing chant clip');
  console.log(`        (${boneTree(base.json).length} bones, ${animNames(base.json).length} clips, ${meshNames(base.json).length} meshes)`);
});

// 3. LMB 奧術飛彈弧線＋輕微追蹤＋Dust2 中門木門 65% 傷害
test('mbolt penetrates Dust2 wooden mid gate at 65% damage', () => {
  const gate = sand.boxes.find((b) => b.kind === 'gate');
  assert.ok(gate, 'Dust2 layout missing wooden gate');
  const m = createMatch(sand, ['arcane_mage', 'niko']);
  m.frozen = false;
  const a = m.fighters[0], b = m.fighters[1];
  // 將法師與目標置於木門兩側
  a.pos = { x: gate.x - 4.5, y: gate.y - gate.sy / 2, z: gate.z };
  b.pos = { x: gate.x + 4.5, y: gate.y - gate.sy / 2, z: gate.z };
  a.yaw = Math.atan2(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
  a.pitch = -0.05;
  let sawGate = false, hurtEvt = null;
  for (let i = 0; i < 60; i++) {
    const it0 = emptyIntent(); it0.yaw = a.yaw; it0.pitch = a.pitch;
    if (i === 0) it0.primaryPressed = it0.primary = true;
    const it1 = emptyIntent(); it1.yaw = Math.PI;
    m.step([it0, it1], DT);
    for (const e of m.drain()) {
      if (e.type === 'gate') sawGate = true;
      if (e.type === 'hurt' && e.kind === 'mbolt') hurtEvt = e;
    }
  }
  assert.ok(sawGate, 'mbolt did not emit gate penetration event');
  assert.ok(hurtEvt, 'mbolt did not hit enemy behind wooden gate');
  assert.equal(hurtEvt.through, true, 'hurt event should be marked through:true');
  const expected = Math.round(DEFS.arcane_mage.mbolt.damage * DEFS.arcane_mage.mbolt.parts[hurtEvt.part] * GATE_DAMAGE);
  assert.equal(hurtEvt.amount, expected, `Expected ${expected} dmg through gate, got ${hurtEvt.amount}`);
});

// 4. RMB/Shift 相位閃爍 + 減速符文陣
test('blink spawns departure rune that slows approaching enemy', () => {
  const m = createMatch(shinjuku, ['arcane_mage', 'slash_fighter']);
  m.frozen = false;
  const a = m.fighters[0], b = m.fighters[1];
  a.pos = { x: 0, y: 0, z: 0 };
  b.pos = { x: 0, y: 0, z: 1.5 };
  const start = { ...a.pos };
  let sawRune = false;
  for (let i = 0; i < 20; i++) {
    const it0 = emptyIntent(); it0.yaw = 0; it0.my = -1;
    if (i === 0) it0.shiftPressed = true;
    m.step([it0, emptyIntent()], DT);
    for (const e of m.drain()) if (e.type === 'rune') sawRune = true;
  }
  assert.ok(sawRune, 'Did not emit rune event');
  assert.ok(Math.hypot(a.pos.x - start.x, a.pos.z - start.z) > 1.5, 'Mage did not blink away');
  assert.ok(b.slow > 0, 'Enemy standing inside departure rune was not slowed');
});

// 5. E 詠唱可被控制／高擊退打斷
test('chant is interrupted by stun/knockback without detonating or collapsing', () => {
  const m = createMatch(shinjuku, ['arcane_mage', 'nailong']);
  m.frozen = false;
  const a = m.fighters[0], b = m.fighters[1];
  a.pos = { x: 0, y: 0, z: 0 }; a.yaw = 0; a.pitch = -0.15;
  b.pos = { x: 0, y: 0, z: 4.5 }; b.yaw = Math.PI;
  let sawChant = false, sawInterrupt = false, sawExplosion = false, sawCollapse = false;
  for (let i = 0; i < 150; i++) {
    const it0 = emptyIntent(); it0.yaw = 0; it0.pitch = -0.15;
    if (i === 0) it0.ePressed = true;
    const it1 = emptyIntent(); it1.yaw = Math.PI;
    if (i === 10) it1.primaryPressed = true; // 奶蛙大肚衝撞打斷詠唱！
    m.step([it0, it1], DT);
    for (const e of m.drain()) {
      if (e.type === 'chantStart') sawChant = true;
      if (e.type === 'interrupted') sawInterrupt = true;
      if (e.type === 'explosion') sawExplosion = true;
      if (e.type === 'collapse') sawCollapse = true;
    }
  }
  assert.ok(sawChant, 'Did not enter chant');
  assert.ok(sawInterrupt, 'Chant was not interrupted by charge');
  assert.equal(sawExplosion, false, 'Interrupted chant must not explode');
  assert.equal(sawCollapse, false, 'Interrupted chant must not trigger collapse');
  assert.ok(a.cd.e <= DEFS.arcane_mage.meteor.interruptCd + 0.1, `Expected refunded CD <= 8s, got ${a.cd.e}`);
});

// 6. E 完整詠唱 → 大範圍爆破摧毀所有可破壞掩體 → 強制 3.2s 趴地硬直與正常恢復
test('explosion smashes destructible covers, forces collapse lockout, and recovers cleanly', () => {
  const m = createMatch(shinjuku, ['arcane_mage', 'niko']);
  m.frozen = false;
  const a = m.fighters[0], b = m.fighters[1];
  const cover = shinjuku.boxes.find((q) => q.brk >= 0);
  assert.ok(cover, 'Shinjuku layout missing destructible cover');
  a.pos = { x: cover.x, y: 0, z: cover.z - 8.5 }; a.yaw = 0; a.pitch = -0.14;
  b.pos = { x: cover.x, y: 0, z: cover.z + 1.5 };
  let sawExplosion = false, sawBreak = 0, sawCollapse = false;
  let explPos = null;
  const startHp = b.hp;
  let posDuringCollapse = null;
  for (let i = 0; i < 340; i++) {
    const it0 = emptyIntent(); it0.yaw = 0; it0.pitch = -0.14;
    if (i === 0) it0.ePressed = true;
    if (a.state === 'collapse') {
      // 硬直期間狂按移動／攻擊／閃爍／跳躍皆應無效
      it0.my = 1; it0.primaryPressed = it0.primary = it0.shiftPressed = it0.jump = true;
      if (!posDuringCollapse) posDuringCollapse = { ...a.pos };
    }
    m.step([it0, emptyIntent()], DT);
    for (const e of m.drain()) {
      if (e.type === 'explosion') { sawExplosion = true; explPos = e.pos; }
      if (e.type === 'break') sawBreak++;
      if (e.type === 'collapse') sawCollapse = true;
    }
    if (i === 120) {
      assert.equal(a.state, 'collapse', `Expected collapse after explosion, got ${a.state}`);
      assert.ok(a.collapseT > 2.0, `Expected collapseT > 2.0, got ${a.collapseT}`);
    }
  }
  assert.ok(sawExplosion, 'Did not trigger explosion');
  assert.ok(sawBreak > 0, 'Explosion did not smash destructible cover');
  assert.ok(sawCollapse, 'Did not emit collapse event');
  assert.ok(b.hp < startHp - 40, `Expected heavy AoE damage, hp went ${startHp} -> ${b.hp}, explPos=${JSON.stringify(explPos)}, foePos=${JSON.stringify(b.pos)}, cover=${JSON.stringify({x:cover.x,z:cover.z,sx:cover.sx,sz:cover.sz})}`);
  assert.equal(a.state, 'normal', `Mage should recover to normal after collapse, got ${a.state}`);
  assert.equal(a.collapseT, 0, 'collapseT should reset to 0 after recovery');
});

// 7. Netplay 快照打包／驗證／還原（含 mbolt、rune、chant、collapse）
test('netplay serializes and validates arcane_mage states, runes & events', () => {
  const m = createMatch(lotus, ['arcane_mage', 'kangshen']);
  m.frozen = false;
  const it0 = emptyIntent(); it0.ePressed = true;
  m.step([it0, emptyIntent()], DT);
  const snap = packState(m, 1000);
  assert.ok(validState(snap, m), 'Snapshot with chant failed validState');
  const m2 = createMatch(lotus, ['arcane_mage', 'kangshen']);
  const rep = createReplica(m2, 1);
  rep.push(snap, 1000);
  rep.apply(1100, DT);
  assert.equal(m2.fighters[0].state, 'chant', 'Replica did not restore chant state');
  const evts = readEvents(packEvents([{ type: 'chantStart', f: 0 }, { type: 'explosion', f: 0 }, { type: 'collapse', f: 0 }, { type: 'rune', f: 0 }]), 2);
  assert.equal(evts.length, 4, 'Some arcane_mage netplay events were filtered out');
});

// 8. 全角色 1v1 + 4 人大亂鬥 AI 穩定度測試（零例外、零 NaN）
test('all 7 matchups + 4p FFA run cleanly with zero NaN across lotus, shinjuku, sand_citadel', () => {
  const foes = ['nailong', 'kangshen', 'jiyue', 'niko', 'faker', 'slash_fighter', 'donk'];
  const maps = [lotus, shinjuku, sand];
  for (let idx = 0; idx < foes.length; idx++) {
    const lay = maps[idx % maps.length];
    const m = createMatch(lay, ['arcane_mage', foes[idx]]);
    m.frozen = false;
    const ais = [createAI(m, 0, 'hard'), createAI(m, 1, 'hard')];
    for (let step = 0; step < 60 * 18; step++) {
      const its = ais.map((ai) => ai.think(DT));
      m.step(its, DT);
      m.drain();
      for (const f of m.fighters) {
        assert.ok(Number.isFinite(f.pos.x) && Number.isFinite(f.pos.y) && Number.isFinite(f.pos.z), `NaN pos in arcane_mage vs ${foes[idx]}`);
        assert.ok(Number.isFinite(f.vel.x) && Number.isFinite(f.vel.y) && Number.isFinite(f.vel.z), `NaN vel in arcane_mage vs ${foes[idx]}`);
      }
      if (m.over) break;
    }
  }
  const ffa = createMatch(ffaLayout(shinjuku, 'shinjuku'), ['arcane_mage', 'slash_fighter', 'jiyue', 'donk'], null, { lives: 3, kills: 5, wait: 2, safe: 1.5 });
  ffa.frozen = false;
  const fais = [0, 1, 2, 3].map((i) => createAI(ffa, i, 'normal'));
  for (let step = 0; step < 60 * 20; step++) {
    ffa.step(fais.map((ai) => ai.think(DT)), DT);
    ffa.drain();
    for (const f of ffa.fighters) {
      assert.ok(Number.isFinite(f.pos.x) && Number.isFinite(f.pos.y) && Number.isFinite(f.pos.z), 'NaN pos in 4p FFA');
    }
    if (ffa.over) break;
  }
});

test('mbolt splash hits bystanders for 40%, never the direct target twice', () => {
  const run = (off) => {
    const lay = JSON.parse(readFileSync(new URL('../src/layout.json', import.meta.url), 'utf8'));
    const m = createMatch(ffaLayout(lay, 'lotus'), ['arcane_mage', 'iron_warrior', 'niko', 'donk'], null, { lives: 3, kills: 5, wait: 2, safe: 0 }); m.frozen = false;
    const [a, b, c, d] = m.fighters; for (const f of m.fighters) f.safe = 0;
    Object.assign(a.pos, { x: -8, y: 0, z: 10.5 }); Object.assign(b.pos, { x: -3, y: 0, z: 10.5 }); Object.assign(c.pos, { x: -3, y: 0, z: 10.5 + off }); Object.assign(d.pos, { x: 18, y: 0, z: 0 });
    const it = [0, 1, 2, 3].map(() => emptyIntent()); it[0].yaw = Math.PI / 2; it[0].pitch = -0.05; it[0].primaryPressed = true;
    const hurts = []; for (let i = 0; i < 50; i++) { m.step(it, DT); it[0].primaryPressed = false; hurts.push(...m.drain().filter(e => e.type === 'hurt' && e.kind === 'mbolt')); }
    return hurts.map(e => [e.f, e.amount]);
  };
  const near = run(1.3), far = run(3);
  assert.equal(near.filter(h => h[0] === 1).length, 1, 'direct target hit once ' + JSON.stringify(near));
  assert.deepEqual(near.filter(h => h[0] === 2), [[2, Math.round(DEFS.arcane_mage.mbolt.damage * 0.4)]], 'bystander ' + JSON.stringify(near));
  assert.equal(far.filter(h => h[0] === 2).length, 0, 'far one untouched');
});

console.log(`\nALL ${passed} MAGE TESTS PASSED`);
