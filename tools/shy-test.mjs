// TheShy（theshy_top）：進攻本能、擲矛、暗裔利刃甜區、天神下凡、回合重置。用法：node tools/shy-test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMatch, emptyIntent, hitPart, DT, DEFS } from '../src/sim.js';
import { createAI } from '../src/ai.js';
import { FFA } from '../src/rules.js';
import { packState, validState } from '../src/netplay.js';
const D = DEFS.theshy_top, S = D.darkin, G = D.god; let bad = 0;
const test = (n, fn) => { try { const r = fn(); console.log('  PASS  ' + n + (r ? '　' + r : '')); } catch (e) { bad++; console.log('  FAIL  ' + n + '　' + e.message.split('\n').slice(0, 3).join(' ')); } };
const lay = (gap, extra = [], floor = 80) => ({ bounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, killY: -14, boxes: [{ kind: 'floor', x: 0, y: -0.5, z: 0, sx: floor, sy: 1, sz: floor }, ...extra], cylinders: [], doors: [], spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 0, y: 0, z: gap, yaw: Math.PI }, { x: 1.2, y: 0, z: gap, yaw: Math.PI }, { x: 25, y: 0, z: gap, yaw: Math.PI }] });
const wrapIt = (m, gap) => {
  const aim = Math.atan2(1.1 - D.eye, gap), [a, b] = m.fighters; m.frozen = false;
  const q = { m, a, b, ev: [], run(t, x = {}, y = {}) { for (let i = 0, n = Math.max(1, Math.round(t / DT)); i < n; i++) { m.step(m.fighters.map((_, k) => k === 0 ? { ...emptyIntent(), yaw: 0, pitch: aim, ...(i ? {} : x), ...(x.hold || {}) } : { ...emptyIntent(), yaw: Math.PI, ...(i || k > 1 ? {} : y) }), DT); q.ev.push(...m.drain()); for (const f of m.fighters) for (const k of ['pos', 'vel', 'dir']) for (const c of ['x', 'z']) assert.ok(Number.isFinite(f[k][c]), `${f.id}.${k}.${c} 不是數字`); } }, seen: (t, f = () => true) => q.ev.filter(e => e.type === t && f(e)) };
  return q;
};
const duel = (foe = 'kangshen', gap = 8, extra, floor) => wrapIt(createMatch(lay(gap, extra, floor), ['theshy_top', foe]), gap);
const brawl = (gap = 4, ids = ['theshy_top', 'nailong', 'nailong', 'niko']) => wrapIt(createMatch(lay(gap), ids, null, FFA), gap);
const HP = DEFS.kangshen.hp, LUNGE = S.lunge * (S.at - S.from);

test('前進 +15%、後退 -10%、橫移不變', () => {
  const go = hold => { const q = duel('kangshen', 30); q.run(1, { hold }); return [Math.hypot(q.a.vel.x, q.a.vel.z), q.a.stride]; };
  const f = go({ my: 1 }), b = go({ my: -1 }), s = go({ mx: 1 }); assert.ok(Math.abs(f[0] - D.speed * 1.15) < 0.01 && f[1] === 1, 'f ' + f); assert.ok(Math.abs(b[0] - D.speed * 0.9) < 0.01 && b[1] === -1, 'b ' + b); assert.ok(Math.abs(s[0] - D.speed) < 0.01 && s[1] === 0, 's ' + s); return `${f[0].toFixed(2)}／${s[0].toFixed(2)}／${b[0].toFixed(2)}`;
});
test('方向看的是「朝敵人」不是「按前鍵」：背對敵人按後鍵也算前進', () => { const q = duel('kangshen', 20); q.run(0.6, { hold: { my: -1, yaw: Math.PI } }); assert.equal(q.a.stride, 1); });
test('零向量、完全重疊、沒有活著的對手都不會出現 NaN', () => {
  const q = duel('kangshen', 6); q.run(0.2); assert.equal(q.a.stride, 0); q.b.pos.x = q.a.pos.x; q.b.pos.z = q.a.pos.z; q.run(DT, { hold: { my: 1 } }); assert.ok(Number.isFinite(q.a.stride + q.a.vel.x + q.a.vel.z + q.a.hp));
  q.run(0.5, { secondaryPressed: true }); q.m.hurt(q.b, 999, q.a, 'spear'); q.run(1, { hold: { my: 1 } }); assert.ok(Number.isFinite(q.a.hp + q.a.pos.x + q.a.pos.z));
});
test('大亂鬥以最近的敵人為準', () => { const q = brawl(20); q.m.fighters[3].pos.x = 0; q.m.fighters[3].pos.z = -4; q.run(0.3, { hold: { my: 1 } }); assert.equal(q.a.stride, -1); });
test('擲矛：固定傷害、0.5 秒輕微減速、飛出射程就消失、不穿牆', () => {
  for (const gap of [2, 8, 15]) { const q = duel('kangshen', gap); q.run(0.14 + gap / 34 + 0.08, { primaryPressed: true }); assert.equal(HP - q.b.hp, D.spear.damage, '距離 ' + gap); assert.ok(q.b.chill > 0.3 && q.b.chill <= 0.5, 'chill ' + q.b.chill); }
  const c = duel('kangshen', 8); c.run(0.5, { primaryPressed: true }); const v0 = DEFS.kangshen.speed; c.b.chill = 0.5; c.run(0.3, {}, {}); for (let i = 0; i < 20; i++) { c.b.chill = 0.3; c.m.step([emptyIntent(), { ...emptyIntent(), mx: 1 }], DT); } const v = Math.hypot(c.b.vel.x, c.b.vel.z); assert.ok(v < v0 * 0.85 && v > v0 * 0.7, `${v} ${v0}`);
  const far = duel('kangshen', 30); far.run(1.2, { primaryPressed: true }); assert.ok(far.b.hp === HP && !far.m.orbs.length); const w = duel('kangshen', 8, [{ kind: 'wall', x: 0, y: 3, z: 4, sx: 12, sy: 6, sz: 0.6 }]); w.run(1, { primaryPressed: true }); assert.equal(w.b.hp, HP);
});
test('進攻吸血 15%：前進時才有，後退或站著沒有', () => {
  const go = hold => { const q = duel('kangshen', 12); q.a.hp = 40; for (let i = 0; i < 3; i++) { q.a.cd.primary = 0; q.run(0.55, { primaryPressed: true, hold }); } return [q.a.hp - 40, HP - q.b.hp]; };
  const a = go({ my: 1 }), b = go({ my: -1 }), c = go({}); assert.ok(a[1] > 0 && b[1] > 0); assert.equal(a[0], Math.floor(a[1] * 0.15 + 1e-6)); assert.equal(b[0], 0); assert.equal(c[0], 0); return `打 ${a[1]} 回 ${a[0]}`;
});
test('吸血不會超過上限，打在護盾上不回血', () => { const q = duel('jiyue', 5); q.a.hp = D.hp - 1; q.a.press = 9; q.a.god = 3; q.m.hurt(q.b, 40, q.a, 'spear'); assert.equal(q.a.hp, D.hp); q.a.hp = 50; q.b.shield = 1; q.m.hurt(q.b, 40, q.a, 'spear'); assert.equal(q.a.hp, 50); });
test('暗裔利刃：外圈高傷害擊飛 0.6 秒，內圈只有普通傷害', () => {
  const o = duel('kangshen', LUNGE + 2.8); o.run(S.at + 0.05, { secondaryPressed: true }); assert.equal(HP - o.b.hp, S.outer); assert.equal(o.b.state, 'stun'); assert.equal(o.b.stun, 0.6); assert.ok(o.b.vel.y > 3); assert.ok(o.seen('darkinHit')[0].tip);
  const i = duel('kangshen', 1.4); i.run(S.at + 0.05, { secondaryPressed: true }); assert.equal(HP - i.b.hp, S.inner); assert.equal(i.b.state, 'normal'); const m = duel('kangshen', 9); m.run(0.7, { shiftPressed: true }); assert.equal(m.b.hp, HP); assert.equal(m.a.state, 'normal'); return `突進 ${m.a.pos.z.toFixed(1)} 公尺，外圈 ${S.outer}／內圈 ${S.inner}`;
});
test('突進到敵人面前會停住，不會滑過去', () => { for (const gap of [0.9, 2, 3, 4]) { const q = duel('nailong', gap); q.run(S.at, { secondaryPressed: true }); assert.ok(q.a.pos.z < q.b.pos.z - 0.6, gap + ' ' + q.a.pos.z); q.run(0.05); assert.ok(q.seen('darkinHit').length === 1, 'gap ' + gap); } });
test('背後與隔牆砸不到', () => { const q = duel('kangshen', 2.6); q.run(0.6, { secondaryPressed: true, hold: { yaw: Math.PI } }); assert.equal(q.b.hp, HP); const w = duel('kangshen', 4, [{ kind: 'wall', x: 0, y: 3, z: 2.4, sx: 12, sy: 6, sz: 0.4 }]); w.run(0.6, { secondaryPressed: true }); assert.equal(w.b.hp, HP); });
test('外圈打斷惠惠、五條悟、Faker、宿儺與劉德華的讀條；內圈不會', () => {
  for (const id of ['arcane_mage', 'jiyue', 'faker', 'slash_fighter', 'melody_support']) for (const tip of [true, false]) { const q = duel(id, tip ? LUNGE + 2.8 : 1.4); q.run(0.16, { secondaryPressed: true }); q.b.shield = q.b.ghost = 0; q.run(DT, {}, { ePressed: true }); const st = q.b.state; assert.ok(st !== 'normal', id); q.run(0.17); assert.equal(q.b.state === 'stun', tip, `${id} ${tip} ${q.b.state}`); assert.equal(q.seen('interrupted').length, tip ? 1 : 0, id + tip); }
});
test('天神下凡：重置右鍵、範圍變大、冷卻縮短、吸血 35%', () => {
  const q = duel('kangshen', LUNGE + 3.9); q.run(0.7, { secondaryPressed: true }); assert.ok(q.a.cd.secondary > 4); const z = q.a.pos.z; q.a.hp = 30; q.run(DT, { ePressed: true }); assert.equal(q.a.cd.secondary, 0); assert.ok(q.a.god > 4.9); q.run(G.roar + 0.05); assert.equal(q.a.state, 'normal');
  q.b.pos.z = q.a.pos.z + LUNGE + 3.9; q.b.vel.z = 0; const h = q.b.hp, left = q.a.sapped; q.run(S.at + 0.05, { secondaryPressed: true }); const dmg = h - q.b.hp; assert.ok(dmg > 0, '放大後打得到'); assert.ok(Math.abs(q.a.cd.secondary - (D.cd.secondary * 0.65 - S.at - 0.05)) < 0.05); assert.equal(q.a.hp - 30, Math.floor(dmg * 0.35 + left + 1e-6)); return `打 ${dmg} 回 ${q.a.hp - 30}`;
});
test('體型放大 15%：被打中的範圍變大，時間到乾淨還原', () => {
  const q = duel('kangshen', 20), top = () => { const o = { x: 0, y: 1.98, z: -5 }; o.x = q.a.pos.x; return hitPart(o, { x: 0, y: 0, z: 1 }, q.a, 20); }; assert.equal(top(), null); q.run(1, { ePressed: true }); assert.equal(q.a.grow, 1); assert.equal(top()?.part, 'head'); q.run(4.4); assert.ok(q.a.god === 0 && q.a.grow === 0 && top() === null); assert.equal(q.seen('godEnd').length, 1); assert.ok(q.a.r === D.r && q.a.h === D.h);
});
test('擊殺延長 2 秒，陣亡立刻還原', () => {
  const q = brawl(); q.run(1, { ePressed: true }); const t = q.a.god; q.m.hurt(q.b, 9999, q.a, 'spear'); assert.ok(Math.abs(q.a.god - t - 2) < 0.01, q.a.god + ' ' + t); q.m.hurt(q.m.fighters[2], 9999, q.a, 'darkin'); assert.ok(Math.abs(q.a.god - t - 4) < 0.01); q.run(0.1); assert.equal(q.seen('godMore').length, 2);
  q.m.hurt(q.a, 9999, q.m.fighters[3], 'ak'); assert.ok(q.a.dead && q.a.god === 0 && q.a.grow === 0 && q.a.press === 0); q.run(FFA.wait + 0.3); assert.ok(!q.a.dead && q.a.god === 0 && q.a.grow === 0 && q.a.hp === D.hp);
});
test('回合結束與新回合：巨翼、體型、吸血、冷卻全部還原', () => {
  const q = duel(); q.run(1, { ePressed: true }); q.m.hurt(q.b, 999, q.a, 'spear'); assert.ok(q.m.over); q.run(0.6); assert.ok(q.a.god === 0 && q.a.grow === 0, `${q.a.god} ${q.a.grow}`); q.m.resetRound(); q.m.frozen = false; const a = q.a; assert.ok(a.state === 'normal' && a.hp === D.hp && a.god === 0 && a.grow === 0 && a.stride === 0 && a.press === 0 && a.cd.e === 0 && a.cd.secondary === 0 && q.b.chill === 0);
  q.run(0.7, { ePressed: true }); q.m.resetRound(); q.m.frozen = false; q.run(DT); assert.ok(q.a.god === 0 && q.a.grow === 0);
});
test('開大重砸到一半被打暈，之後照常行動', () => { const q = duel('kangshen', 12); q.run(0.6, { ePressed: true }); q.run(0.2, { secondaryPressed: true }); assert.equal(q.a.state, 'darkin'); q.m.hurt(q.a, 5, q.b, 'orb', { x: 0, z: 0, y: 0, stun: 0.3 }); assert.equal(q.a.state, 'stun'); q.run(0.5); assert.equal(q.a.state, 'normal'); assert.equal(q.seen('darkin').length, 0); assert.ok(q.a.god > 0); });
test('砸得碎輕型木箱；牢大升空時砸不到', () => { const q = duel('kangshen', 30, [{ kind: 'crate', x: 0, y: 0.5, z: LUNGE + 3, sx: 1, sy: 1, sz: 1, brk: 0, light: true }]); q.run(0.6, { secondaryPressed: true }); assert.equal(q.seen('break').length, 1); const l = duel('lao_da', LUNGE + 2.6); l.run(0.5, {}, { ePressed: true }); l.run(0.5, { secondaryPressed: true }); assert.equal(l.b.hp, DEFS.lao_da.hp); });
test('連線快照過得了驗證', () => { const q = duel('kangshen', 18); q.run(0.2, { primaryPressed: true }); q.run(0.2, { ePressed: true, hold: { my: 1 } }); const s = JSON.parse(JSON.stringify(packState(q.m, 5))); assert.ok(s.o.length === 1 && validState(s, q.m)); });
test('電腦操作：四張地圖、四種對手都打得完，沒有 NaN、會往前壓', () => {
  let n = { spear: 0, darkin: 0, tip: 0, god: 0, sap: 0 }, i = 0, fwd = 0, back = 0;
  for (const map of ['', '-shinjuku', '-sand', '-rift']) for (const foe of ['arcane_mage', 'nailong', 'niko', 'bin_toplaner']) {
    const L = JSON.parse(readFileSync(new URL(`../src/layout${map}.json`, import.meta.url))), m = createMatch(L, ['theshy_top', foe]); let s = 7 + i++; const rng = () => (s = (s * 16807) % 2147483647) / 2147483647, bots = [0, 1].map(k => createAI(m, k, 'hard', rng)); m.frozen = false;
    for (let t = 0; t < 40 / DT && !m.over; t++) { m.step(bots.map(x => x.think(DT)), DT); const f = m.fighters[0]; assert.ok(Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.vel.x + f.vel.y + f.vel.z + f.hp + f.stride)); fwd += f.stride > 0; back += f.stride < 0; for (const e of m.drain()) if (e.f === 0) { n.spear += e.type === 'hurl'; n.darkin += e.type === 'darkin'; n.tip += e.type === 'darkinHit' && e.tip; n.god += e.type === 'godStart'; n.sap += e.type === 'sap' ? e.amount : 0; } }
  }
  assert.ok(n.spear > 20 && n.darkin > 12 && n.tip > 6 && n.god > 4, JSON.stringify(n)); assert.ok(fwd > back * 6, `前進 ${fwd} 後退 ${back}`); return JSON.stringify(n) + ` 前進：後退 ${(fwd / Math.max(1, back)).toFixed(0)}：1`;
});
console.log(bad ? `有 ${bad} 項失敗` : '全部通過'); process.exitCode = bad ? 1 : 0;
