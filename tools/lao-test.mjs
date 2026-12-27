// 牢大（lao_da）：後仰增傷、肘擊打斷與回血、升空墜擊、曼巴精神、回合重置。用法：node tools/lao-test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMatch, emptyIntent, DT, DEFS } from '../src/sim.js';
import { createAI } from '../src/ai.js';
import { packState, validState } from '../src/netplay.js';
const D = DEFS.lao_da; let bad = 0;
const test = (n, fn) => { try { const r = fn(); console.log('  PASS  ' + n + (r ? '　' + r : '')); } catch (e) { bad++; console.log('  FAIL  ' + n + '　' + e.message.split('\n').slice(0, 3).join(' ')); } };
const lay = (gap, extra = [], floor = 80) => ({ bounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, killY: -14, boxes: [{ kind: 'floor', x: 0, y: -0.5, z: 0, sx: floor, sy: 1, sz: floor }, ...extra], cylinders: [], doors: [], spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 0, y: 0, z: gap, yaw: Math.PI }, { x: 3, y: 0, z: gap, yaw: Math.PI }] });
const duel = (foe = 'kangshen', gap = 8, extra, floor) => {
  const m = createMatch(lay(gap, extra, floor), ['lao_da', foe]); m.frozen = false; const [a, b] = m.fighters;
  const aim = Math.atan2(1.1 - D.eye, gap);
  const q = { m, a, b, ev: [], run(t, x = {}, y = {}) { for (let i = 0, n = Math.max(1, Math.round(t / DT)); i < n; i++) { m.step([{ ...emptyIntent(), yaw: 0, pitch: aim, ...(i ? {} : x), ...(x.hold || {}) }, { ...emptyIntent(), yaw: Math.PI, ...(i ? {} : y) }], DT); q.ev.push(...m.drain()); for (const f of m.fighters) for (const k of ['pos', 'vel', 'castPos']) for (const c of 'xyz') assert.ok(Number.isFinite(f[k][c]), `${f.id}.${k}.${c} 不是數字`); } }, seen: (t, f = () => true) => q.ev.filter(e => e.type === t && f(e)) };
  return q;
};
const HP = DEFS.kangshen.hp;

test('站著投：照準星命中，造成基本傷害', () => { for (const gap of [3, 8, 14, 20]) { const q = duel('kangshen', gap); q.run(2.2, { primaryPressed: true }); assert.equal(HP - q.b.hp, D.ball.damage, `距離 ${gap}`); } });
test('滯空後仰：傷害 +25%、球更快、輕微往後飄', () => {
  const g = duel('kangshen', 12), q = duel('kangshen', 12); g.run(0.3, { primaryPressed: true }); const v0 = Math.hypot(g.m.orbs[0].vel.x, g.m.orbs[0].vel.z);
  q.run(0.25, { jump: true }); q.run(0.16, { primaryPressed: true, hold: { pitch: Math.atan2(1.1 - D.eye - q.a.pos.y, 12) } }); const v1 = Math.hypot(q.m.orbs[0].vel.x, q.m.orbs[0].vel.z); q.run(1.6);
  assert.equal(HP - q.b.hp, Math.round(D.ball.damage * 1.25)); assert.ok(v1 > v0 * 1.2, `${v0} ${v1}`); assert.ok(q.a.pos.z < -0.2, 'z ' + q.a.pos.z); assert.ok(q.seen('hurt').every(e => e.crit)); return `${D.ball.damage} → ${HP - q.b.hp}，往後 ${(-q.a.pos.z).toFixed(1)} 公尺`;
});
test('投籃是拋物線，不穿牆', () => { const q = duel('kangshen', 16); q.run(0.16, { primaryPressed: true }); assert.ok(q.m.orbs[0].vel.y > 2); const w = duel('kangshen', 10, [{ kind: 'wall', x: 0, y: 3, z: 5, sx: 12, sy: 6, sz: 0.6 }]); w.run(2, { primaryPressed: true }); assert.equal(w.b.hp, HP); assert.equal(w.m.orbs.length, 0); });
test('肘擊：傷害、暈眩、擊退，喝冰紅茶回 10 血並加速 1.2 秒', () => {
  const q = duel('kangshen', 3); q.a.hp = 60; q.run(0.3, { secondaryPressed: true }); assert.equal(HP - q.b.hp, D.elbow.damage); assert.equal(q.b.state, 'stun'); assert.ok(q.b.vel.z > 3); assert.equal(q.a.hp, 70); assert.ok(q.a.haste > 1 && q.a.haste <= 1.2 && q.a.tea > 0); q.run(1.3); assert.equal(q.a.haste, 0);
});
test('冰紅茶不會補過頭，揮空也喝得到', () => { const q = duel('kangshen', 30); q.a.hp = 110; q.run(0.4, { shiftPressed: true }); assert.equal(q.a.hp, D.hp); assert.equal(q.seen('heal')[0].amount, 5); q.a.cd.secondary = 0; q.run(0.4, { shiftPressed: true }); assert.equal(q.a.hp, D.hp); });
test('肘擊打斷惠惠詠唱、五條悟開大、Faker 開牆與宿儺領域', () => {
  for (const [id, key] of [['arcane_mage', 'ePressed'], ['jiyue', 'ePressed'], ['faker', 'ePressed'], ['slash_fighter', 'ePressed'], ['melody_support', 'ePressed']]) { const q = duel(id, 3); q.run(DT, {}, { [key]: true }); assert.ok(q.b.state !== 'normal', id); q.run(0.25, { secondaryPressed: true }); assert.equal(q.b.state, 'stun', id + ' ' + q.b.state); assert.equal(q.seen('interrupted').length, 1, id); }
});
test('肘擊打在護盾上：沒傷害也不打斷，自己不會卡住', () => { const q = duel('jiyue', 3); q.b.shield = 3; q.run(0.6, { secondaryPressed: true }); assert.ok(q.b.hp === DEFS.jiyue.hp && q.b.state === 'normal' && q.a.state === 'normal'); });
test('墜擊：升空滯空約 0.9 秒、砸中擊飛 0.7 秒、自己不受傷', () => {
  const q = duel('kangshen', 6, undefined, 80); let top = 0, hang = 0; q.run(DT, { ePressed: true, pitch: -0.3 });
  for (let i = 0; i < 150 && q.a.state !== 'crash'; i++) { q.run(DT, { pitch: Math.atan2(-q.a.pos.y - D.eye, 6) }); top = Math.max(top, q.a.pos.y); if (q.a.state === 'soar' && Math.abs(q.a.vel.y) < 0.01) hang += DT; }
  assert.equal(q.a.state, 'crash'); assert.ok(top > 4.5, '高度 ' + top); assert.ok(Math.abs(hang - 0.9) < 0.06, '滯空 ' + hang); assert.ok(Math.abs(q.a.pos.z - 6) < 0.6, '落點 ' + q.a.pos.z);
  assert.equal(HP - q.b.hp, D.air.max); assert.equal(q.b.stun, 0.7); assert.ok(q.b.vel.y > 5); assert.equal(q.a.hp, D.hp); q.run(1.5); assert.equal(q.a.state, 'normal'); assert.ok(q.a.onGround && Math.abs(q.a.pos.y) < 0.01); return `最高 ${top.toFixed(1)} 公尺，滯空 ${hang.toFixed(2)} 秒`;
});
test('空中按左鍵可以提早砸下', () => { const q = duel('kangshen', 20); q.run(0.6, { ePressed: true }); q.run(0.1, { primaryPressed: true }); assert.ok(q.a.state === 'plunge' || q.a.state === 'crash'); });
test('空中躲得掉地面近戰，躲不掉子彈；被打暈就掉下來', () => {
  const q = duel('bin_toplaner', 2); q.run(0.5, { ePressed: true }); q.m.hurt(q.a, 20, q.b, 'lamp', { x: 0, z: 0, y: 0, stun: 0.3 }); assert.equal(q.a.hp, D.hp); assert.equal(q.a.state, 'soar'); q.m.hurt(q.a, 20, q.b, 'ak'); assert.equal(q.a.hp, D.hp - 20);
  q.m.hurt(q.a, 5, q.b, 'orb', { x: 0, z: 0, y: 0, stun: 0.3 }); assert.equal(q.a.state, 'stun'); q.run(1.6); assert.ok(q.a.onGround && q.a.state === 'normal');
});
test('墜擊震碎輕型掩體', () => { const q = duel('kangshen', 30, [{ kind: 'crate', x: 3, y: 0.5, z: 5, sx: 1, sy: 1, sz: 1, brk: 0, light: true }]); q.run(2, { ePressed: true, hold: { pitch: -0.9 } }); assert.equal(q.seen('break').length, 1); });
test('天花板下、牆角、懸崖邊升空都不會卡住', () => {
  const roof = duel('kangshen', 30, [{ kind: 'wall', x: 0, y: 2.8, z: 0, sx: 10, sy: 0.6, sz: 10 }]); roof.run(3, { ePressed: true }); assert.ok(roof.a.state === 'normal' && roof.a.onGround && roof.a.pos.y < 0.1, '天花板 ' + roof.a.state + roof.a.pos.y);
  const box = [[0, 1.2, 6, 0.4], [0, -1.2, 6, 0.4], [1.2, 0, 0.4, 6], [-1.2, 0, 0.4, 6]].map(([x, z, sx, sz]) => ({ kind: 'wall', x, y: 5, z, sx, sy: 10, sz })), nook = duel('kangshen', 30, box); nook.run(3, { ePressed: true, hold: { yaw: 0.8, pitch: -0.2 } }); assert.ok(nook.a.state === 'normal' && nook.a.onGround, '牆角 ' + nook.a.state); assert.ok(Math.abs(nook.a.pos.x) < 1 && Math.abs(nook.a.pos.z) < 1);
  const edge = duel('kangshen', 3, [], 10); edge.a.pos.z = 4.4; edge.run(3, { ePressed: true, hold: { pitch: -0.3 } }); assert.ok(!edge.a.dead && edge.a.onGround && edge.a.state === 'normal', '懸崖');
});
test('墜擊把自己從懸崖外救回來', () => { const q = duel('kangshen', 3, [], 10); q.a.pos.z = 5.6; q.a.onGround = false; q.a.pos.y = 0.2; q.run(3, { ePressed: true, hold: { yaw: Math.PI, pitch: -0.4 } }); assert.ok(!q.a.dead && q.a.onGround); });
test('曼巴精神：半血以下跑更快、跳更高，回血就解除', () => {
  const go = hp => { const q = duel('kangshen', 30); q.a.hp = hp; q.run(1, { hold: { my: 1 } }); const z = q.a.pos.z; let top = 0; q.run(DT, { jump: true }); for (let i = 0; i < 60; i++) { q.run(DT); top = Math.max(top, q.a.pos.y); } return [z, top, q.seen('mamba').length]; };
  const a = go(115), b = go(50); assert.ok(b[0] > a[0] * 1.09 && b[1] > a[1] * 1.15); assert.deepEqual([a[2], b[2]], [0, 1]); assert.ok(a[1] > 1.9); return `跳高 ${a[1].toFixed(2)} → ${b[1].toFixed(2)} 公尺`;
});
test('回合重置：升空途中重開也完全還原', () => { const q = duel(); q.a.hp = 40; q.run(0.5, { ePressed: true }); assert.equal(q.a.state, 'soar'); q.m.resetRound(); q.m.frozen = false; const a = q.a; assert.ok(a.state === 'normal' && a.pos.y === 0 && a.hp === D.hp && a.haste === 0 && a.tea === 0 && !a.hot && a.cd.e === 0 && a.h === D.h && a.r === D.r); q.run(0.4, { jump: true }); assert.ok(a.pos.y > 1); q.run(1.2); assert.ok(a.onGround); });
test('升空途中陣亡：屍體會落地', () => { const q = duel(); q.run(0.6, { ePressed: true }); q.m.hurt(q.a, 999, q.b, 'shot'); assert.ok(q.a.dead); q.run(2); assert.ok(q.a.pos.y < 0.05); });
test('連線快照：升空、球與落點都過得了驗證', () => { const q = duel(); q.run(0.2, { primaryPressed: true }); q.run(0.4, { ePressed: true }); const s = JSON.parse(JSON.stringify(packState(q.m, 5))); assert.ok(validState(s, q.m)); });
test('電腦操作：三張地圖、三種對手都打得完，沒有 NaN、不會卡在空中', () => {
  let shots = 0, air = 0, dunk = 0, elbow = 0, tea = 0, i = 0;
  for (const map of ['', '-shinjuku', '-sand', '-rift']) for (const foe of ['arcane_mage', 'nailong', 'niko']) {
    const L = JSON.parse(readFileSync(new URL(`../src/layout${map}.json`, import.meta.url))), m = createMatch(L, ['lao_da', foe]); let s = 7 + i++; const rng = () => (s = (s * 16807) % 2147483647) / 2147483647, bots = [0, 1].map(k => createAI(m, k, 'hard', rng)); m.frozen = false; let up = 0;
    for (let t = 0; t < 45 / DT && !m.over; t++) { m.step(bots.map(x => x.think(DT)), DT); const f = m.fighters[0]; assert.ok(Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.vel.x + f.vel.y + f.vel.z)); up = f.state === 'soar' || f.state === 'plunge' ? up + DT : 0; assert.ok(up < 2.2, '卡在空中'); for (const e of m.drain()) { if (e.type === 'shoot') { shots++; air += e.air; } if (e.f === 0) { dunk += e.type === 'dunk'; elbow += e.type === 'elbow'; tea += e.type === 'tea'; } } }
  }
  assert.ok(air > shots * 0.4 && dunk > 3 && elbow > 8, `${shots} ${air} ${dunk} ${elbow}`); return `投 ${shots}（後仰 ${air}）、肘擊 ${elbow}、墜擊 ${dunk}`;
});
console.log(bad ? `有 ${bad} 項失敗` : '全部通過'); process.exitCode = bad ? 1 : 0;
