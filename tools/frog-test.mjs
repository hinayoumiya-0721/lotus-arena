// 奶蛙坦克技能：花崗岩皮、越殘越痛、滾石、大地震擊、泰山壓頂。用法：node tools/frog-test.mjs
import assert from 'node:assert/strict';
import { createMatch, emptyIntent, DT, DEFS } from '../src/sim.js';
import { grit } from '../src/sim/frog.js';
const D = DEFS.nailong; let bad = 0;
const test = (n, fn) => { try { const r = fn(); console.log('  PASS  ' + n + (r ? '　' + r : '')); } catch (e) { bad++; console.log('  FAIL  ' + n + '　' + e.message.split('\n').slice(0, 3).join(' ')); } };
const lay = (gap, extra = [], floor = 80) => ({ bounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, killY: -14, boxes: [{ kind: 'floor', x: 0, y: -0.5, z: 0, sx: floor, sy: 1, sz: floor }, ...extra], cylinders: [], doors: [], spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 0, y: 0, z: gap, yaw: Math.PI }] });
const duel = (foe = 'kangshen', gap = 8, extra, floor) => { const m = createMatch(lay(gap, extra, floor), ['nailong', foe]); m.frozen = false; const [a, b] = m.fighters, q = { m, a, b, ev: [],
  run(t, x = {}, y = {}) { for (let i = 0, n = Math.max(1, Math.round(t / DT)); i < n; i++) { m.step([{ ...emptyIntent(), yaw: 0, ...(i ? {} : x) }, { ...emptyIntent(), yaw: Math.PI, ...y }], DT); q.ev.push(...m.drain()); } },
  seen: (t, f = () => true) => q.ev.filter(e => e.type === t && f(e)) }; return q; };

test('常駐減傷 80%：任何來源、任何狀態都一樣', () => { for (const st of ['normal', 'charge', 'slamFall', 'pound', 'stun']) for (const k of ['shot', 'ak', 'beam', 'slash']) { const q = duel(); q.a.state = st; q.m.hurt(q.a, 100, q.b, k); assert.equal(D.hp - q.a.hp, 20, st + k); } });
test('連續小傷害不會被四捨五入吃掉', () => { const q = duel(); for (let i = 0; i < 50; i++) q.m.hurt(q.a, 2, q.b, 'ak'); assert.equal(D.hp - q.a.hp, 20); return '50 下 2 點 → 20'; });
test('血越少越痛：滿血 1 倍、見底 1.8 倍', () => { const q = duel(), hit = hp => { q.a.hp = hp; q.b.hp = 100; q.m.hurt(q.b, 20, q.a, 'charge'); return 100 - q.b.hp; }; const r = [D.hp, D.hp / 2, 1].map(hit); assert.deepEqual(r, [20, 28, 36]); assert.ok(grit(q.b) === 1); return r.join(' → '); });
test('摔下深淵照樣陣亡', () => { const q = duel('kangshen', 3, [], 10); q.a.pos.x = 20; q.run(3); assert.ok(q.a.dead); });
test('滾石：命中造成傷害與減速，自己加速', () => { const q = duel(); q.run(0.8, { gPressed: true }); assert.equal(q.seen('rock').length, 1); assert.equal(100 - q.b.hp, D.rock.damage); assert.ok(q.b.slow > 0 && q.a.haste > 0); assert.equal(q.m.orbs.length, 0); const v = f => { q.run(0.25, {}, {}); return f; }; v(); q.run(2); assert.ok(q.b.slow === 0 && q.a.haste === 0); });
test('加速真的跑得比較快', () => { const go = h => { const q = duel('kangshen', 30); q.a.haste = h; for (let i = 0; i < 60; i++) q.run(DT, { my: 1 }); return q.a.pos.z; }; const a = go(0), b = go(2); assert.ok(b > a * 1.2, `${a} ${b}`); return `1 秒 ${a.toFixed(1)}m → ${b.toFixed(1)}m`; });
test('滾石撞牆會碎、會消失，不會穿牆', () => { const q = duel('kangshen', 12, [{ kind: 'wall', x: 0, y: 1.5, z: 6, sx: 8, sy: 3, sz: 0.6 }]); q.run(1.6, { gPressed: true }); assert.equal(q.b.hp, 100); assert.equal(q.seen('orbHit').length, 1); assert.equal(q.m.orbs.length, 0); });
test('滾石被護盾與無敵擋下時沒有減速', () => { const q = duel('jiyue'); q.b.shield = 3; q.run(0.8, { gPressed: true }); assert.ok(q.b.hp === 100 && q.b.slow === 0 && q.a.haste === 0); });
test('大地震擊：範圍內受傷並變慢，範圍外沒事', () => { const near = duel('kangshen', 3), far = duel('kangshen', 6); for (const q of [near, far]) q.run(0.6, { ePressed: true }); assert.equal(100 - near.b.hp, D.pound.damage); assert.ok(near.b.slow > 0); assert.equal(far.b.hp, 100); assert.equal(near.a.state, 'normal'); });
test('泰山壓頂：升空與落下途中打不斷，會往前飛', () => { const q = duel('kangshen', 30); q.run(0.2, { secondaryPressed: true }); assert.ok(/slam/.test(q.a.state)); q.m.hurt(q.a, 20, q.b, 'x', { x: 5, z: 5, y: 3, stun: 1 }); assert.ok(/slam/.test(q.a.state)); q.run(1.6); assert.ok(q.a.pos.z > 4, q.a.pos.z); return `前進 ${q.a.pos.z.toFixed(1)}m`; });
test('冷卻：技能不能連放', () => { const q = duel('kangshen', 30); for (let i = 0; i < 200; i++) q.run(DT, { gPressed: true, ePressed: i % 2 === 0 }); assert.equal(q.seen('rock').length, 1); assert.equal(q.seen('pound').length, 1); });
console.log(bad ? `有 ${bad} 項失敗` : '全部通過'); process.exitCode = bad ? 1 : 0;
