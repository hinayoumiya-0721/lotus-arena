// 鋼鐵戰士（iron_warrior）與卡桑帝 Mod 的自動驗收：盾牌角度、打斷蓄力、狂怒切換、碎掩體、墜崖、連線封包、全角色對戰
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createMatch, emptyIntent, DEFS, DT } from '../src/sim.js';
import { ffaLayout, FFA } from '../src/rules.js';
import { createAI } from '../src/ai.js';
import { parseMod } from '../src/mods.js';
import { packState, validState, createReplica, packEvents, readEvents, newInput, mergeInput, packInput, readInput, takeInput } from '../src/netplay.js';

const load = f => JSON.parse(readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'));
const MAPS = { lotus: load('layout.json'), shinjuku: load('layout-shinjuku.json'), sand_citadel: load('layout-sand.json') };
const D = DEFS.iron_warrior; let n = 0;
let failed = 0;
const test = (name, fn) => { try { const r = fn(); console.log('  PASS  ' + name + (r ? '　' + r : '')); n++; } catch (e) { failed++; process.exitCode = 1; console.log('  FAIL  ' + name + '　' + (e.code === 'ERR_ASSERTION' ? e.message.split('\n').slice(0, 6).join(' ') : e.stack)); } };
const plain = { ...MAPS.lotus, boxes: MAPS.lotus.boxes };
// 兩人站在蓮華古城中央空地，距離 gap
function duel(foe, gap = 4, layout = MAPS.sand_citadel, at) {
  const m = createMatch(layout, ['iron_warrior', foe]); m.frozen = false; const [a, b] = m.fighters, o = at || open(m, gap);
  Object.assign(a.pos, { x: o.x, y: o.y, z: o.z }); Object.assign(b.pos, { x: o.x + o.dx * gap, y: o.y, z: o.z + o.dz * gap }); a.yaw = Math.atan2(o.dx, o.dz); b.yaw = Math.atan2(-o.dx, -o.dz); return { m, a, b, o, ev: [], it: [emptyIntent(), emptyIntent()] };
}
// 找一塊沒有東西擋的平地
function open(m, gap) {
  const w = m.world, B = w.bounds;
  for (let r = 0; r < 14; r += 1) for (let k = 0; k < 24; k++) {
    const x = Math.cos(k) * r, z = Math.sin(k * 1.7) * r, y = w.groundAt(x, z, 0.3, 1.5); if (!(y > -0.2 && y < 0.6)) continue;
    for (let q = 0; q < 16; q++) { const dx = Math.sin(q * 0.3927), dz = Math.cos(q * 0.3927); let ok = true;
      for (let s = -4; s <= gap + 9 && ok; s += 0.5) for (const h of [-1, 0, 1]) { const px = x + dx * s + dz * h, pz = z + dz * s - dx * h; if (Math.abs(px) > B.maxX - 1 || Math.abs(pz) > B.maxZ - 1 || Math.abs(w.groundAt(px, pz, 0.3, y + 0.6) - y) > 0.08) { ok = false; break; } }
      if (ok && w.clear(x - dx * 4, y + 0.5, z - dz * 4, x + dx * (gap + 9), y + 0.5, z + dz * (gap + 9)) && w.clear(x, y + 1.5, z, x + dx * (gap + 9), y + 1.5, z + dz * (gap + 9))) return { x, y, z, dx, dz }; }
  }
  throw Error('找不到空地');
}
const run = (s, t, fn) => { for (let i = 0; i < Math.round(t / DT); i++) { for (const f of s.m.fighters) { const it = s.it[f.index]; Object.assign(it, emptyIntent(), { yaw: f.yaw, pitch: 0 }); } fn?.(i * DT, s.it); s.m.step(s.it, DT); s.ev.push(...s.m.drain()); } };
const has = (s, t, f) => s.ev.some(e => e.type === t && (f === undefined || e.f === f));
const guard = (s, t) => run(s, t, (u, it) => { it[0].secondary = true; if (u === 0) it[0].secondaryPressed = true; });

test('血量 145，只輸給奶蛙、和防禦龍一樣', () => { assert.equal(D.hp, 145); for (const [k, d] of Object.entries(DEFS)) if (k !== 'iron_warrior' && k !== 'nailong' && k !== 'defense_dragon') assert.ok(d.hp < 145, k + d.hp); });
test('舉盾：正面減傷 65～70%，背後與側面全額', () => {
  const out = [];
  for (const [name, turn, cut] of [['正面', 0, true], ['斜前 60 度', Math.PI / 3, true], ['側面', Math.PI / 2, false], ['背後', Math.PI, false]]) {
    const s = duel('niko', 4); s.a.yaw += turn; guard(s, 0.4); assert.equal(s.a.state, 'guard'); const hp = s.a.hp; s.m.hurt(s.a, 100, s.b, 'ak', { x: 0, z: 0, y: 0 }); const got = hp - s.a.hp;
    out.push(name + got); if (cut) assert.ok(got >= 30 && got <= 35, name + got); else assert.equal(got, 100, name);
  }
  return out.join('、');
});
test('舉盾：擋得住輕微暈眩，背後照樣中招；移動變慢', () => {
  const s = duel('niko'); guard(s, 0.3); s.m.hurt(s.a, 10, s.b, 'orb', { x: 5, z: 0, y: 3, stun: 0.4 }); assert.equal(s.a.state, 'guard'); assert.ok(Math.hypot(s.a.vel.x, s.a.vel.z) < 3);
  const t = duel('niko'); t.a.yaw += Math.PI; guard(t, 0.3); t.m.hurt(t.a, 10, t.b, 'orb', { x: 5, z: 0, y: 3, stun: 0.4 }); assert.equal(t.a.state, 'stun');
  const u = duel('niko', 8); run(u, 0.5, (q, it) => { it[0].secondary = true; it[0].my = 1; if (!q) it[0].secondaryPressed = true; }); const v = Math.hypot(u.a.vel.x, u.a.vel.z); assert.ok(v < D.speed * 0.6 && v > D.speed * 0.4, 'v=' + v); return `舉盾速度 ${v.toFixed(1)}`;
});
test('衝撞：蓄滿比輕點撞得更遠、更痛', () => {
  const go = t => { const s = duel('niko', 2.2); guard(s, t); const hp = s.b.hp, x = { ...s.b.pos }; run(s, 1.6); assert.ok(has(s, 'ramHit'), '沒撞到'); return [hp - s.b.hp, Math.hypot(s.b.pos.x - x.x, s.b.pos.z - x.z)]; };
  const a = go(0.05), b = go(1.3); assert.ok(b[0] > a[0] && b[1] > a[1] + 0.5, JSON.stringify([a, b])); return `輕點 ${a[0]} 傷／${a[1].toFixed(1)}m，蓄滿 ${b[0]} 傷／${b[1].toFixed(1)}m`;
});
test('衝撞打斷惠惠詠唱', () => {
  const s = duel('arcane_mage', 3.4); run(s, 0.5, (t, it) => { if (!t) it[1].ePressed = it[0].secondaryPressed = true; it[0].secondary = true; }); assert.equal(s.b.state, 'chant'); run(s, 0.6);
  assert.ok(has(s, 'interrupted', 1)); assert.ok(!has(s, 'explosion')); run(s, 2); assert.ok(!has(s, 'explosion')); assert.ok(s.b.cd.e <= DEFS.arcane_mage.meteor.interruptCd);
});
test('衝撞打斷康神開鏡蓄力', () => {
  const s = duel('kangshen', 3.2); run(s, 0.5, (t, it) => { it[1].primary = true; it[1].pitch = 0.9; if (!t) { it[1].primaryPressed = it[0].secondaryPressed = true; } it[0].secondary = true; }); assert.ok(s.b.scoped && s.b.charge > 0, '沒有開鏡');
  run(s, 0.4, (t, it) => { it[1].primary = true; it[1].pitch = 0.9; }); assert.ok(has(s, 'interrupted', 1)); assert.equal(s.b.scoped, false); assert.equal(s.b.charge, 0);
});
test('破陣狂怒：拖行、摔飛，之後狂怒 6.5 秒並完整還原', () => {
  const s = duel('niko', 3.5), x = { ...s.b.pos }; run(s, 1.6, (t, it) => { if (!t) it[0].ePressed = true; });
  for (const e of ['haul', 'grab', 'haulHit', 'roar', 'rage']) assert.ok(has(s, e, 0), '少了 ' + e);
  const far = Math.hypot(s.b.pos.x - x.x, s.b.pos.z - x.z); assert.ok(far > 5, '只拖了 ' + far); assert.ok(s.a.rage > 4);
  const hp = s.a.hp; s.m.hurt(s.a, 20, s.b, 'ak', { x: 0, z: 0, y: 0 }); assert.equal(hp - s.a.hp, Math.round(20 * D.rage.taken));
  const v0 = s.a.rage; run(s, 1.0, (t, it) => { it[0].my = -1; }); const v = Math.hypot(s.a.vel.x, s.a.vel.z); assert.ok(v > D.speed * 1.2, 'v=' + v); assert.ok(s.a.rage < v0);
  run(s, 6.5); assert.equal(s.a.rage, 0); assert.ok(has(s, 'rageEnd', 0)); assert.equal(s.a.state, 'normal'); const h2 = s.a.hp; s.m.hurt(s.a, 20, s.b, 'ak', { x: 0, z: 0, y: 0 }); assert.equal(h2 - s.a.hp, 20);
  return `把人帶離原地 ${far.toFixed(1)}m`;
});
test('狂怒連斬：出手更快，附帶的傷害不吃盾牌減傷', () => {
  const count = rage => { const s = duel('niko', 30, MAPS.sand_citadel, open(createMatch(MAPS.sand_citadel, ['niko', 'niko']), 4)); if (rage) s.a.rage = 6; run(s, 3, (t, it) => { it[0].primary = true; it[0].primaryPressed = !t; }); return s.ev.filter(e => e.type === 'swing').length; };
  const a = count(false), b = count(true); assert.ok(b > a * 1.6, `${a} → ${b}`);
  const s = duel('iron_warrior', 2.0); run(s, 0.3, (t, it) => { it[1].secondary = true; if (!t) it[1].secondaryPressed = true; }); s.a.rage = 6; const hp = s.b.hp; run(s, 0.25, (t, it) => { it[1].secondary = true; if (!t) it[0].primaryPressed = true; }); assert.equal(hp - s.b.hp, Math.round(D.rage.damage * (1 - D.guard.cut) + D.rage.pure)); return `3 秒內 ${a} 下 → ${b} 下`;
});
test('重擊三連：兩下橫掃加一道震波，震波會把人掀起', () => {
  const s = duel('nailong', 2.3); let top = 0; run(s, 2.6, (t, it) => { it[0].primary = true; top = Math.max(top, s.b.pos.y - s.o.y); });
  const kinds = s.ev.filter(e => e.type === 'hurt' && e.f === 1).map(e => e.kind); assert.ok(kinds.includes('smash') && kinds.includes('quake'), kinds.join()); assert.ok(top > 0.5, 'top=' + top); return kinds.slice(0, 4).join('、');
});
for (const [map, label] of [['shinjuku', '新宿薄牆'], ['sand_citadel', 'Dust2 木箱']]) test(`砸得碎${label}`, () => {
  const lay = MAPS[map]; let done = 0, tried = 0;
  for (const id of new Set(lay.boxes.map(b => b.brk ?? -1))) { if (id < 0) continue; tried++;
    for (const how of ['smash', 'ram', 'haul']) { let ok = false;
      for (let q = 0; q < 8 && !ok; q++) { const m = createMatch(lay, ['iron_warrior', 'niko']); m.frozen = false; const c = m.world.boxes.find(b => b.brk === id), a = q * 1.5708, off = (q >> 2) * 0.6, r = how === 'smash' ? 1.1 : 1.8, sx = Math.round(Math.sin(a)), sz = Math.round(Math.cos(a)), x = (c.x0 + c.x1) / 2 + sx * ((c.x1 - c.x0) / 2 + r) + sz * off, z = (c.z0 + c.z1) / 2 + sz * ((c.z1 - c.z0) / 2 + r) + sx * off, y = m.world.groundAt(x, z, 0.3, 3);
        if (!(y > -0.5)) continue; Object.assign(m.fighters[0].pos, { x, y, z }); m.fighters[0].yaw = a + Math.PI; const s = { m, it: [emptyIntent(), emptyIntent()], ev: [] };
        if (how === 'smash') run(s, 1.2, (t, it) => { it[0].primary = true; }); else if (how === 'ram') { guard(s, 0.9); run(s, 0.6); } else run(s, 0.7, (t, it) => { if (!t) it[0].ePressed = true; });
        ok = !m.world.boxes.some(b => b.brk === id); }
      if (ok) done++; } }
  assert.ok(done >= tried * 3 - 1, `${done}/${tried * 3}`); return `${done}/${tried * 3}`;
});
test('蓮華古城：能把人拖下懸崖，自己留在場上', () => {
  let ok = 0, self = 0, all = 0; const w = createMatch(MAPS.lotus, ['niko', 'niko']).world, B = w.bounds;
  for (let i = 0; i < 40; i++) { const side = i % 2 ? 1 : -1, z = -8 + (i % 20) * 0.8, ground = (x) => w.groundAt(x, z, 0.3, 1) > -0.4; let e = 0; while (ground(side * e) && e < 60) e += 0.25; if (e >= 60 || e < 8) continue;
    const x = side * (e - 5.2); if (!ground(x) || !w.clear(x, 1, z, side * (e + 1), 1, z) || !w.clear(x, 0.4, z, side * (e + 1), 0.4, z)) continue;      // 有矮牆的位置不算
    all++;
    const s = duel('niko', 2.6, MAPS.lotus, { x, y: w.groundAt(x, z, 0.3, 1), z, dx: side, dz: 0 }); run(s, 4, (t, it) => { if (!t) it[0].ePressed = true; }); if (s.b.dead || s.b.falling) ok++; if (s.a.dead) self++; }
  assert.ok(all >= 4, '樣本太少 ' + all); assert.ok(ok >= all * 0.7, `${ok}/${all}`); assert.equal(self, 0); return `${ok}/${all} 次成功`;
});
test('回合重置、陣亡都會清掉狂怒與蓄力', () => { const s = duel('niko'); s.a.rage = 5; s.m.hurt(s.a, 999, s.b, 'ak', { x: 0, z: 0, y: 0 }); assert.ok(s.a.dead); assert.equal(s.a.rage, 0); s.m.resetRound(); for (const f of s.m.fighters) { assert.equal(f.rage, 0); assert.equal(f.charge, 0); assert.equal(f.state, 'normal'); assert.equal(f.step, 0); } });
test('連線：按住舉盾、狀態與事件都能同步', () => {
  const o = newInput(), r = newInput(), it = emptyIntent(); mergeInput(o, { ...emptyIntent(), secondary: true, secondaryPressed: true }); assert.ok(readInput(packInput(o), r)); takeInput(r, { scoped: false, fireBuf: 0 }, it); assert.ok(it.secondary && it.secondaryPressed); takeInput(r, { scoped: false, fireBuf: 0 }, it); assert.ok(it.secondary && !it.secondaryPressed);
  const s = duel('niko', 3), R = createReplica(createMatch(MAPS.sand_citadel, ['iron_warrior', 'niko']), 1); let t = 0, seen = new Set(), bad = 0;
  const rm = createMatch(MAPS.sand_citadel, ['iron_warrior', 'niko']), rep = createReplica(rm, 1);
  run(s, 6, (u, it) => { if (u > 0.2 && u < 1) it[0].secondary = true; if (Math.abs(u - 0.2) < DT / 2) it[0].secondaryPressed = true; if (Math.abs(u - 2) < DT / 2) it[0].ePressed = true; t += DT * 1000; if (Math.round(u / DT) % 3 === 0) { const q = JSON.parse(JSON.stringify(packState(s.m, t))); if (!validState(q, rm)) bad++; rep.push(q, t); rep.apply(t, DT * 3); seen.add(rm.fighters[0].state); if (rm.fighters[0].rage > 0) seen.add('rage'); } });
  assert.equal(bad, 0); for (const k of ['guard', 'ram', 'haul', 'roar', 'rage']) assert.ok(seen.has(k), '沒同步 ' + k + '：' + [...seen]);
  const e = s.ev.filter(q => ['guard', 'ram', 'haul', 'roar', 'rage'].includes(q.type)); assert.equal(readEvents(packEvents(e), 2).length, e.length); return [...seen].join('、');
});
if (existsSync('mods/ksante_mod.json')) test('卡桑帝 Mod：零警告、骨架與動畫一致、沒有外部貼圖', () => {
  const { chars, warnings } = parseMod(readFileSync('mods/ksante_mod.json', 'utf8')); assert.deepEqual(warnings, []); const c = chars.iron_warrior; assert.equal(c.displayName, '卡桑帝'); assert.equal(c.quotes.cast, '全盛姿態！拆盾換攻！'); assert.ok(c.quotes.select.startsWith('4700 血') && c.quotes.win.endsWith('這就是卡桑帝。'));
  const J = b => JSON.parse(Buffer.from(b.buffer, b.byteOffset, b.length).subarray(20, 20 + new DataView(b.buffer, b.byteOffset).getUint32(12, true)).toString()); const a = J(readFileSync('assets/iron_warrior.glb')), m = J(c.glb);
  const bones = g => g.skins[0].joints.map(i => g.nodes[i].name).sort(), clips = g => g.animations.map(q => q.name).sort(), mesh = g => g.meshes.map(q => q.name).sort(); assert.deepEqual(bones(a), bones(m)); assert.deepEqual(clips(a), clips(m)); assert.deepEqual(mesh(a), mesh(m)); assert.ok(!(m.images || []).length && !(m.textures || []).length && !m.buffers.some(q => q.uri)); return `${bones(m).length} 根骨頭、${clips(m).length} 個動作`;
});
const rngOf = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const finite = m => { for (const f of m.fighters) for (const v of [f.pos.x, f.pos.y, f.pos.z, f.vel.x, f.vel.y, f.vel.z, f.yaw, f.hp, f.charge, f.rage]) if (!Number.isFinite(v)) throw Error('NaN：' + f.id + ' ' + f.state); };
const count = {};
const fight = (lay, ids, lv, seed, T, ffa) => { const m = createMatch(ffa ? ffaLayout(lay, ffa) : lay, ids, null, ffa ? FFA : null, lv === 'shura' ? [1] : null), r = rngOf(seed), b = ids.map((_, i) => createAI(m, i, lv, r)); m.frozen = false; const idle = emptyIntent(); for (let t = 0; t < T && !m.over; t += DT) { m.step(m.fighters.map((f, i) => f.dead ? { ...idle, yaw: f.yaw } : b[i].think(DT)), DT); finite(m); for (const e of m.drain()) if (e.f >= 0 && ids[e.f] === 'iron_warrior') count[e.type] = (count[e.type] || 0) + 1; } return m; };
test('電腦對戰：三張地圖 × 全部對手 × 四種難度，沒有例外或 NaN', () => { let k = 0; for (const [id, lay] of Object.entries(MAPS)) for (const foe of Object.keys(DEFS)) for (const lv of ['easy', 'normal', 'hard', 'shura']) { fight(lay, k % 2 ? ['iron_warrior', foe] : [foe, 'iron_warrior'], lv, 77 + k++, 22); } return k + ' 場'; });
test('四人大亂鬥也正常', () => { let k = 0; for (const [id, lay] of Object.entries(MAPS)) for (const o of [['nailong', 'kangshen', 'arcane_mage'], ['donk', 'slash_fighter', 'jiyue'], ['faker', 'niko', 'arcane_mage']]) fight(lay, ['iron_warrior', ...o], 'hard', 900 + k++, 30, id); return k + ' 場'; });
test('電腦會用到每一招', () => { for (const e of ['smash', 'quake', 'guard', 'ram', 'ramHit', 'haul', 'grab', 'rage', 'rageEnd']) assert.ok(count[e] > 5, `${e}: ${count[e]}`); return Object.entries(count).filter(([k]) => ['smash', 'quake', 'ram', 'ramHit', 'haul', 'grab'].includes(k)).map(([k, v]) => k + v).join(' '); });
console.log(failed ? `失敗 ${failed} 項` : `全部通過（${n} 項）`);
