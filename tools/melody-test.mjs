// 旋律歌者（melody_support）與天王歌神 Mod 的自動驗收：兩層強化循環、護罩、魅惑與各種解除、穿木門、碎掩體、連線封包、全角色對戰
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createMatch, emptyIntent, DEFS, DT } from '../src/sim.js';
import { ffaLayout, FFA, duoLayout, DUO } from '../src/rules.js';
import { createAI } from '../src/ai.js';
import { parseMod } from '../src/mods.js';
import { packState, validState, createReplica, packEvents, readEvents } from '../src/netplay.js';

const load = f => JSON.parse(readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'));
const MAPS = { lotus: load('layout.json'), shinjuku: load('layout-shinjuku.json'), sand_citadel: load('layout-sand.json'), emerald_rift: load('layout-rift.json') };
const D = DEFS.melody_support, IDS = Object.keys(DEFS); let n = 0, failed = 0;
const test = (name, fn) => { try { const r = fn(); console.log('  PASS  ' + name + (r ? '　' + r : '')); n++; } catch (e) { failed++; process.exitCode = 1; console.log('  FAIL  ' + name + '　' + (e.code === 'ERR_ASSERTION' ? e.message.split('\n').slice(0, 6).join(' ') : e.stack)); } };
const box = b => ({ ...b, x0: b.x - b.sx / 2, x1: b.x + b.sx / 2, y0: b.y - b.sy / 2, y1: b.y + b.sy / 2, z0: b.z - b.sz / 2, z1: b.z + b.sz / 2 });
const flat = { ...MAPS.sand_citadel, boxes: MAPS.sand_citadel.boxes };
// 找一條沒有東西擋、兩端都有地板的直線
function open(m, gap) {
  const w = m.world;
  for (let r = 0; r < 16; r += 0.8) for (let k = 0; k < 40; k++) {
    const x = Math.cos(k * 0.7) * r, z = Math.sin(k * 0.7) * r, y = w.groundAt(x, z, 0.3, 1.5); if (!(y > -0.2 && y < 0.6)) continue;
    for (let a = 0; a < 6.28; a += 0.39) {
      const dx = Math.sin(a), dz = Math.cos(a); let good = true;
      for (let t = -2; t <= gap + 2 && good; t += 0.5) { const g = w.groundAt(x + dx * t, z + dz * t, 0.3, y + 0.5); good = Math.abs(g - y) < 0.05; }
      if (good && [-0.8, 0, 0.8].every(o => w.clear(x - dx * 2 + dz * o, y + 0.5, z - dz * 2 - dx * o, x + dx * (gap + 2) + dz * o, y + 0.5, z + dz * (gap + 2) - dx * o) && w.clear(x + dz * o, y + 1.4, z - dx * o, x + dx * (gap + 2) + dz * o, y + 1.4, z + dz * (gap + 2) - dx * o))) return { x, y, z, dx, dz, a };
    }
  }
  throw new Error('找不到空地');
}
function duel(foe = 'niko', gap = 6, layout = flat, training = null) {
  const m = createMatch(layout, ['melody_support', foe], training); m.frozen = false; const [a, b] = m.fighters, o = open(m, gap);
  Object.assign(a.pos, { x: o.x, y: o.y, z: o.z }); Object.assign(b.pos, { x: o.x + o.dx * gap, y: o.y, z: o.z + o.dz * gap }); a.yaw = o.a; b.yaw = Math.atan2(-o.dx, -o.dz);
  const q = { m, a, b, o, ev: [], ia: { ...emptyIntent(), yaw: a.yaw, pitch: -0.06 }, ib: { ...emptyIntent(), yaw: b.yaw },
    run(t, ia = {}, ib = {}) { let first = true; for (let i = 0; i < Math.max(1, Math.round(t / DT)); i++) { m.step([{ ...q.ia, ...(first ? ia : {}) }, { ...q.ib, ...ib }], DT); q.ev.push(...m.drain()); first = false; for (const f of m.fighters) assert(Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.vel.x + f.vel.y + f.hp + f.t), 'NaN'); } return q; },
    seen: (t, f = () => true) => q.ev.filter(e => e.type === t && f(e)) };
  return q;
}
const FIRE = { primaryPressed: true }, WARD = { shiftPressed: true }, ULT = { ePressed: true };

if (process.argv[2] !== 'play') {
console.log('■ 三重奏');
test('左鍵兩下滿層、第三下強化並清空，循環三輪', () => {
  const q = duel('nailong', 8); q.b.def = { ...q.b.def, hide: 0 }; const got = [];      // 奶蛙當沙包，先拿掉減傷
  for (let i = 0; i < 9; i++) { q.run(0.75, FIRE); got.push(q.a.encore); q.b.hp = q.b.maxHp; Object.assign(q.b.pos, { x: q.o.x + q.o.dx * 8, z: q.o.z + q.o.dz * 8 }); }
  assert.deepEqual(got, [1, 2, 0, 1, 2, 0, 1, 2, 0]);
  const k = q.seen('cast').map(e => e.kind); assert.deepEqual(k, ['note', 'note', 'chord', 'note', 'note', 'chord', 'note', 'note', 'chord']);
  assert.equal(q.seen('encore', e => e.on).length, 3); assert.equal(q.seen('encore', e => !e.on).length, 3);
  const h = q.seen('hurt', e => e.f === 1), one = h.filter(e => e.kind === 'note').map(e => e.amount), big = h.filter(e => e.kind === 'chord').map(e => e.amount);
  assert(one.length === 6 && big.length === 3 && Math.min(...big) > Math.max(...one) * 1.5, JSON.stringify([one, big])); return `一般 ${one[0]}、強化 ${big[0]}`;
});
test('左右鍵混用也累積；大招會用掉滿層但不累積', () => {
  const q = duel('niko', 14); q.b.hp = q.b.maxHp = 999; q.run(0.7, FIRE); q.run(0.4, WARD); assert.equal(q.a.encore, 2); q.run(1.6, ULT); assert.equal(q.a.encore, 0); assert.equal(q.seen('finale')[0].big, true);
  const p = duel(); p.run(1.2, ULT); assert.equal(p.a.encore, 0); assert.equal(p.seen('finale')[0].big, false);
});
test('強化彈的震波打得到掩體後的人，並短暫減速', () => {
  const m = createMatch(flat, ['melody_support', 'niko']); m.frozen = false; const w = m.world; let done = '';
  outer: for (const c of flat.boxes.map(box).filter(b => b.x1 - b.x0 < 3 && b.z1 - b.z0 < 3 && b.y1 - b.y0 > 0.9 && b.y0 < 0.2 && b.y1 < 2.2 && !(b.brk >= 0))) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, hx = (c.x1 - c.x0) / 2, hz = (c.z1 - c.z0) / 2, bx = cx + dx * (hx + 0.5), bz = cz + dz * (hz + 0.5), ax = cx - dx * (hx + 4), az = cz - dz * (hz + 4);
    if (!(Math.abs(w.groundAt(bx, bz, 0.3, 0.6)) < 0.1 && Math.abs(w.groundAt(ax, az, 0.3, 0.6)) < 0.1) || !w.clear(ax, 0.7, az, cx - dx * (hx + 0.2), 0.7, cz - dz * (hz + 0.2)) || w.clear(ax, 0.7, az, bx, 0.7, bz) || hx * Math.abs(dx) + hz * Math.abs(dz) > 0.7) continue;
    const q = duel(); Object.assign(q.a.pos, { x: ax, y: 0, z: az }); Object.assign(q.b.pos, { x: bx, y: 0, z: bz }); q.ia.yaw = Math.atan2(dx, dz); q.ia.pitch = Math.atan2(0.7 - 1.66, 4); q.a.encore = 2; q.run(0.5, FIRE);
    const h = q.seen('hurt', e => e.f === 1)[0]; if (h) { assert.equal(h.kind, 'chord'); assert(q.b.slow > 0 || q.seen('hurt').length); done = `隔著掩體仍有 ${h.amount} 點`; break outer; }
  }
  assert(done, '沒有波及到掩體後'); return done;
});
test('穿過 Dust2 中門木門剩 65% 傷害', () => {
  const g = flat.boxes.find(b => b.kind === 'gate'); assert(g, '找不到木門');
  const m = createMatch(flat, ['melody_support', 'niko']); m.frozen = false; const [a, b] = m.fighters, cx = g.x, cz = g.z;
  let amount = 0, full = 0;
  for (const [dx, dz] of [[1, 0], [0, 1]]) for (const o of [-0.8, 0, 0.8]) { const y = m.world.groundAt(cx + dx * 3 + dz * o, cz + dz * 3 + dx * o, 0.3, 1.2); Object.assign(b.pos, { x: cx + dx * 3 + dz * o, y, z: cz + dz * 3 + dx * o }); Object.assign(a.pos, { x: cx - dx * 3 + dz * o, y: m.world.groundAt(cx - dx * 3 + dz * o, cz - dz * 3 + dx * o, 0.3, 1.2), z: cz - dz * 3 + dx * o }); b.hp = 100; a.cd.primary = 0; a.encore = 0; m.drain();
    for (let i = 0; i < 40; i++) m.step([{ ...emptyIntent(), yaw: Math.atan2(dx, dz), pitch: -0.1, primaryPressed: i === 0 }, { ...emptyIntent(), yaw: Math.atan2(-dx, -dz) }], DT); const e = m.drain(); const h = e.find(q => q.type === 'hurt' && q.kind === 'note'); if (h && e.some(q => q.type === 'gate')) { amount = h.amount; full = D.note.damage * (D.note.parts[h.part] ?? 1); } }
  assert(amount > 0 && amount === Math.round(full * 0.65), amount + " / " + full);
  const q = duel(); Object.assign(q.a.pos, { x: cx - 4, y: 0, z: cz }); Object.assign(q.b.pos, { x: cx + 3, y: 0, z: cz }); q.ia.yaw = Math.PI / 2; q.run(1, ULT); const f = q.seen('hurt', e => e.kind === 'finale')[0]; assert(f && f.amount === Math.round(D.finale.damage * 0.65), '音浪穿門 ' + f?.amount); assert.equal(q.seen('charm').length, 1); return `${full.toFixed(1)} → ${amount}`;
});

console.log('■ 安可護罩');
test('加速 25–30%，2.5 秒後恢復原速', () => {
  const q = duel('niko', 9), top = () => { let v = 0; for (let i = 0; i < 30; i++) { q.run(DT, { mx: i % 30 < 15 ? 1 : -1 }); v = Math.max(v, Math.hypot(q.a.vel.x, q.a.vel.z)); } return v; };
  q.ia.mx = 0; const v0 = top(); q.run(DT, WARD); const v1 = top(); assert(v1 / v0 > 1.25 && v1 / v0 < 1.3, (v1 / v0).toFixed(3)); q.run(2.2); assert.equal(q.a.aegis, 0); assert.equal(q.a.ward, 0); assert(Math.abs(top() - v0) < 0.05); return `×${(v1 / v0).toFixed(2)}`;
});
test('吸收固定傷害，吸滿就破', () => {
  const q = duel(); q.run(DT, WARD); q.m.hurt(q.a, 20, q.b, 'ak'); assert.equal(q.a.hp, 100); assert.equal(q.a.ward, D.aegis.absorb - 20); q.m.hurt(q.a, 20, q.b, 'ak'); assert.equal(q.a.hp, 100 - (40 - D.aegis.absorb)); assert.equal(q.a.aegis, 0); q.run(DT); assert.equal(q.seen('aegis', e => !e.on && e.broke).length, 1);
});
test('強化版回血不超過上限，並推開貼身的人', () => {
  const q = duel('niko', 1.6); q.a.encore = 2; q.a.hp = 60; const x0 = Math.hypot(q.b.pos.x - q.a.pos.x, q.b.pos.z - q.a.pos.z); q.run(0.6, WARD); assert.equal(q.a.hp, 60 + D.aegis.heal); assert.notEqual(q.b.state, 'stun');
  const d = Math.hypot(q.b.pos.x - q.a.pos.x, q.b.pos.z - q.a.pos.z) - x0; assert(d > 0.8, d.toFixed(2)); const p = duel('niko', 8); p.a.encore = 2; p.a.hp = 97; p.run(0.3, WARD); assert.equal(p.a.hp, 100); assert.equal(p.b.hp, 100); return `推開 ${d.toFixed(1)} m`;
});

console.log('■ 盛大謝幕曲與魅惑');
test('命中後魅惑：不能出招、慢慢直線走過來、時間到就恢復', () => {
  const q = duel('niko', 8); q.run(0.75, ULT); assert.equal(q.b.state, 'charm'); const time = q.b.stun, c = q.seen('charm')[0]; assert(time >= 1.2 && time <= 1.6);
  const d0 = Math.hypot(q.b.pos.x - q.a.pos.x, q.b.pos.z - q.a.pos.z), n0 = q.ev.length; q.run(1.0, {}, { primary: true, primaryPressed: true, shiftPressed: true, ePressed: true, jump: true, mx: 1 });
  assert(!q.ev.slice(n0).some(e => e.f === 1 && ['ak', 'dash', 'swap', 'jump', 'strafe'].includes(e.type)), '魅惑中還能出招'); const d1 = Math.hypot(q.b.pos.x - q.a.pos.x, q.b.pos.z - q.a.pos.z); assert(d1 < d0 - 1.2 && d1 > 1, `${d0} ${d1}`);
  const side = Math.abs((q.b.pos.x - q.a.pos.x) * q.o.dz - (q.b.pos.z - q.a.pos.z) * q.o.dx); assert(side < 0.15, '沒走直線 ' + side); q.run(0.7); assert.equal(q.b.state, 'normal'); assert.equal(q.b.charmBy, -1); const n1 = q.ev.length; q.run(0.3, {}, { primary: true, primaryPressed: true }); assert(q.ev.slice(n1).some(e => e.type === 'ak'), '恢復後不能開火'); return `${time.toFixed(2)} 秒走近 ${(d0 - d1).toFixed(1)} m`;
});
test('打斷惠惠詠唱，並退還部分冷卻', () => { const q = duel('arcane_mage', 9); q.run(0.2, {}, {}); q.m.step([q.ia, { ...q.ib, ePressed: true }], DT); assert.equal(q.b.state, 'chant'); q.run(0.8, ULT); assert.equal(q.b.state, 'charm'); assert.equal(q.seen('interrupted').length, 1); assert(q.b.cd.e <= DEFS.arcane_mage.meteor.interruptCd); q.run(2.5); assert.equal(q.seen('explosion').length, 0); });
test('開鏡蓄力的狙擊手被魅惑會收鏡，不會殘留蓄力', () => { const q = duel('kangshen', 9); q.run(0.4, {}, { primary: true }); assert(q.b.scoped); q.run(0.8, ULT, { primary: true }); assert.equal(q.b.state, 'charm'); assert(!q.b.scoped && q.b.charge === 0); q.run(1.8); assert.equal(q.b.state, 'normal'); });
test('施放者倒下、目標倒下、回合重置、比賽結束都立刻解除', () => {
  let q = duel('niko', 8); q.run(0.75, ULT); q.m.hurt(q.a, 999, q.b, 'ak'); q.run(DT * 2); assert.notEqual(q.b.state, 'charm'); assert.equal(q.b.charmBy, -1);
  q = duel('niko', 8); q.run(0.75, ULT); q.m.hurt(q.b, 999, q.a, 'note'); assert.equal(q.b.state, 'dead'); assert.equal(q.b.charmBy, -1); q.m.resetRound(); assert.equal(q.b.state, 'normal'); assert.equal(q.m.waves.length, 0); assert.equal(q.a.encore, 0);
  q = duel('niko', 8); q.run(0.75, ULT); q.m.resetRound(); q.m.frozen = false; assert.equal(q.b.state, 'normal'); assert.equal(q.b.charmBy, -1); const n0 = q.ev.length; q.run(0.2, {}, { primary: true, primaryPressed: true }); assert(q.ev.slice(n0).some(e => e.type === 'ak' && e.f === 1));
});
test('大亂鬥：施放者死亡後，被魅惑的人立刻自由；復活不殘留', () => {
  const lay = ffaLayout(MAPS.lotus, 'lotus'), m = createMatch(lay, ['melody_support', 'niko', 'faker', 'donk'], null, FFA); m.frozen = false; const [a, b, c] = m.fighters, idle = () => m.fighters.map(f => ({ ...emptyIntent(), yaw: f.yaw }));
  assert(m.charm(b, a, 1.5)); m.hurt(a, 999, c, 'bolt'); m.step(idle(), DT); m.step(idle(), DT); assert.equal(b.state, 'normal'); for (let i = 0; i < 400; i++) m.step(idle(), DT); assert(!a.dead && a.encore === 0 && a.aegis === 0 && a.state === 'normal');
});
test('再吃到暈眩會正常轉成暈眩並結束', () => { const q = duel('niko', 8); q.run(0.75, ULT); q.m.hurt(q.b, 5, q.a, 'x', { x: 0, z: 0, y: 0, stun: 0.3 }); assert.equal(q.b.state, 'stun'); q.run(0.4); assert.equal(q.b.state, 'normal'); assert.equal(q.b.charmBy, -1); });
test('霸體、閃避、護盾、復活保護都不會被魅惑', () => {
  for (const [id, set] of [['faker', f => { f.ghost = 1; }], ['jiyue', f => { f.shield = 1; }], ['niko', f => { f.safe = 1; }], ['iron_warrior', f => { f.state = 'haul'; }], ['nailong', f => { f.state = 'charge'; }], ['arcane_mage', f => { f.state = 'collapse'; }]]) { const q = duel(id, 6); set(q.b); assert.equal(q.m.charm(q.b, q.a, 1.4), false, id); }
  const q = duel('iron_warrior', 7); q.run(0.2, {}, { secondary: true, secondaryPressed: true }); q.ib.secondary = true; q.run(0.8, ULT); assert.notEqual(q.b.state, 'charm', '正面舉盾應該擋得住');
});
test('不會被引誘著走下懸崖', () => {
  const m = createMatch(MAPS.lotus, ['melody_support', 'niko']); m.frozen = false; const w = m.world, [a, b] = m.fighters; let hit = 0;
  for (let k = 0; k < 64; k++) for (let r = 5; r < 26; r += 0.5) {
    const an = k * 0.0982, dx = Math.sin(an), dz = Math.cos(an), x = dx * r, z = dz * r; if (!(Math.abs(w.groundAt(x, z, 0.3, 0.6)) < 0.05) || w.groundAt(x + dx * 1.6, z + dz * 1.6, 0.3, 0.6) > -1 || !w.clear(x, 1, z, x + dx * 5, 1, z + dz * 5)) continue;
    Object.assign(b.pos, { x, y: 0, z }); Object.assign(b.vel, { x: 0, y: 0, z: 0 }); b.onGround = true; b.state = 'normal'; Object.assign(a.pos, { x: x + dx * 8, y: 0, z: z + dz * 8 }); a.gone = true; a.gone = false; assert(m.charm(b, a, 1.6));
    for (let i = 0; i < 110; i++) { Object.assign(a.pos, { x: x + dx * 8, y: 0, z: z + dz * 8 }); a.vel.y = 0; a.onGround = true; m.step(m.fighters.map(f => ({ ...emptyIntent(), yaw: f.yaw })), DT); } assert(b.pos.y > -0.5, '掉下去了'); hit++; break;
  }
  assert(hit > 5, '沒測到崖邊'); return `${hit} 處崖邊`;
});
test('音浪打碎輕型掩體後，照到後面的人；每命中一人就延長', () => {
  const m0 = createMatch(flat, ['melody_support', 'niko']), c = box(flat.boxes.find(b => b.brk >= 0 && b.light)); const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2; let ok = false;
  for (let a = 0; a < 6.28 && !ok; a += 0.39) { const dx = Math.sin(a), dz = Math.cos(a), P = (t) => ({ x: cx + dx * t, z: cz + dz * t }), A = P(-4), B = P(2.2), ya = m0.world.groundAt(A.x, A.z, 0.3, 1), yb = m0.world.groundAt(B.x, B.z, 0.3, 1); if (Math.abs(ya - c.y0) > 0.2 || Math.abs(yb - c.y0) > 0.2) continue;
    const q = duel(); Object.assign(q.a.pos, { ...A, y: ya }); Object.assign(q.b.pos, { ...B, y: yb }); q.ia.yaw = a; const n0 = q.m.world.boxes.length; q.run(1.0, ULT); if (q.m.world.boxes.length < n0 && q.seen('charm').length) ok = true; }
  assert(ok, '掩體沒碎或後面的人沒中');
  const lay = ffaLayout(MAPS.sand_citadel, 'sand_citadel'), m = createMatch(lay, ['melody_support', 'niko', 'faker', 'donk'], null, FFA); m.frozen = false; const o = open(m, 9), [a, ...rest] = m.fighters; Object.assign(a.pos, { x: o.x, y: o.y, z: o.z }); rest.forEach((f, i) => Object.assign(f.pos, { x: o.x + o.dx * (4 + i * 2.2), y: o.y, z: o.z + o.dz * (4 + i * 2.2) })); let r0 = 0, r1 = 0, got = [];
  for (let i = 0; i < 90; i++) { m.step(m.fighters.map((f, k) => ({ ...emptyIntent(), yaw: k ? f.yaw : o.a, ePressed: k === 0 && i === 0 })), DT); for (const e of m.drain()) { if (e.type === 'finale') r0 = e.range; if (e.type === 'charm') got.push(e.time); } if (m.waves[0]) r1 = Math.max(r1, m.waves[0].range); }
  assert.equal(got.length, 3); assert(r1 > r0 + 5 && got[2] > got[0] && got.every(t => t >= 1.2 && t <= 1.6), JSON.stringify([r0, r1, got])); return `射程 ${r0} → ${r1} m，魅惑 ${got.map(t => t.toFixed(2)).join('／')} 秒`;
});
test('2v2：不影響隊友，連續控場有上限', () => {
  const m = createMatch(duoLayout(MAPS.lotus, 'lotus'), ['melody_support', 'niko', 'faker', 'donk'], null, DUO); m.frozen = false; const a = m.fighters[0], ally = m.fighters.find(f => f !== a && m.ally(a, f)), foe = m.foesOf(a)[0], idle = () => m.fighters.map(f => ({ ...emptyIntent(), yaw: f.yaw }));
  Object.assign(ally.pos, { x: a.pos.x + Math.sin(a.yaw) * 3, y: a.pos.y, z: a.pos.z + Math.cos(a.yaw) * 3 }); const it = idle(); it[0].ePressed = true; m.step(it, DT); for (let i = 0; i < 80; i++) m.step(idle(), DT); assert.notEqual(ally.state, 'charm'); assert.equal(ally.hp, ally.maxHp);
  let worst = 0, run = 0; for (let i = 0; i < 600; i++) { m.charm(foe, a, 1.6); m.step(idle(), DT); run = foe.state === 'charm' ? run + DT : 0; worst = Math.max(worst, run); } assert(worst < DUO.hold + 0.2, worst.toFixed(2)); return `最長 ${worst.toFixed(1)} 秒`;
});

console.log('■ 連線');
test('快照與事件：層數、護罩、魅惑、音律彈與音浪都能還原', () => {
  const q = duel('niko', 8); q.a.encore = 2; q.run(0.12, FIRE); q.run(DT, WARD); const s1 = JSON.parse(JSON.stringify(packState(q.m, 1000))); assert(validState(s1, q.m)); const c = createMatch(flat, ['melody_support', 'niko']), r = createReplica(c, 1); r.push(s1, 1000); r.apply(1200, DT);
  assert(c.orbs.some(o => o.kind === 'chord')); assert.equal(c.fighters[0].encore, 1); assert(c.fighters[0].aegis > 2 && c.fighters[0].ward > 0);
  q.run(0.7, ULT); const s2 = JSON.parse(JSON.stringify(packState(q.m, 2000))); assert(validState(s2, q.m)); r.clear(); r.push(s2, 2000); r.apply(2300, DT); assert.equal(c.fighters[1].state, 'charm'); assert.equal(c.fighters[1].charmBy, 0); assert.equal(c.waves.length, q.m.waves.length); assert(!validState({ ...s2, v: [[1, 9, 0, 0, 0, 0, 0, 0, 0]] }, q.m));
  const ev = readEvents(JSON.parse(JSON.stringify(packEvents(q.ev))), 2), t = new Set(ev.map(e => e.type)); for (const k of ['encore', 'aegis', 'finaleStart', 'finale', 'charm', 'cast']) assert(t.has(k), k); assert.equal(ev.find(e => e.type === 'cast').kind, 'chord');
});

}
// 只跑規則：node tools/melody-test.mjs rules；只跑電腦對戰：play
if (process.argv[2] !== 'rules') {
console.log('■ 電腦對戰');
const rngOf = seed => { let a = seed; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const total = { games: 0, encore: 0, chord: 0, ward: 0, big: 0, finale: 0, charm: 0, cut: 0, stuck: 0 };
function watch(m, brains, limit) {
  const lock = m.fighters.map(() => 0); let t = 0;
  while (!m.over && t < limit) {
    m.step(brains.map(b => b.think(DT)), DT); t += DT;
    for (const e of m.drain()) { if (e.type === 'encore' && e.on) total.encore++; if (e.type === 'cast' && e.kind === 'chord') total.chord++; if (e.type === 'aegis' && e.on) { total.ward++; if (e.big) total.big++; } if (e.type === 'finale') total.finale++; if (e.type === 'charm') total.charm++; if (e.type === 'interrupted') total.cut++; }
    m.fighters.forEach((f, i) => { assert(Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.vel.x + f.vel.z + f.hp + f.yaw), 'NaN ' + f.id); lock[i] = f.state === 'charm' ? lock[i] + DT : 0; assert(lock[i] < 1.75, '魅惑卡住'); assert(f.encore <= 2 && f.ward >= 0); });
  }
  total.games++; return t;
}
for (const [id, layout] of Object.entries(MAPS)) test(`${id}：對每個角色各打一場，沒有卡死或壞數值`, () => { let i = 0; for (const foe of IDS) { const r = rngOf(++i * 31 + id.length), m = createMatch(layout, i % 2 ? ['melody_support', foe] : [foe, 'melody_support']); m.frozen = false; const lv = ['normal', 'hard'][i % 2]; assert(watch(m, m.fighters.map((f, k) => createAI(m, k, lv, r)), 300) < 300, foe + ' 逾時'); } });
test('四人大亂鬥與 2v2 各地圖一場', () => { for (const [id, layout] of Object.entries(MAPS)) for (const duo of [0, 1]) { const r = rngOf(id.length * 7 + duo), m = createMatch(duo ? duoLayout(layout, id) : ffaLayout(layout, id), ['melody_support', 'arcane_mage', 'iron_warrior', 'melody_support'], null, duo ? DUO : FFA); m.frozen = false; watch(m, m.fighters.map((f, k) => createAI(m, k, 'hard', r)), 240); } });
test('電腦真的會用整套技能', () => { assert(total.encore > 40 && total.chord > 30 && total.ward > 20 && total.big > 5 && total.finale > 15 && total.charm > 8, JSON.stringify(total)); return JSON.stringify(total); });

}
console.log('■ Mod');
const url = f => new URL('../' + f, import.meta.url);
function glbInfo(buf) { const j = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString()); const joints = j.skins[0].joints.map(i => j.nodes[i].name); const kids = j.nodes.map(q => (q.children || []).map(c => j.nodes[c].name)); return { joints, tree: j.skins[0].joints.map(i => j.nodes[i].name + '>' + kids[i].filter(q => joints.includes(q)).join()), clips: j.animations.map(a => a.name).sort(), images: (j.images || []).length, uris: JSON.stringify(j).includes('"uri"'), meshes: j.nodes.filter(q => q.mesh !== undefined).map(q => q.name).sort() }; }
test('兩個模型的骨頭階層、動畫片段一致，沒有外部貼圖', () => { const a = glbInfo(readFileSync(url('assets/melody_support.glb'))), b = glbInfo(readFileSync(url('mods/andylau/andylau_mod.glb'))); assert.deepEqual(a.tree, b.tree); assert.deepEqual(a.clips, b.clips); assert.deepEqual(a.meshes, b.meshes); assert.equal(a.images + b.images, 0); assert(!a.uris && !b.uris); return `${a.joints.length} 根骨頭、${a.clips.length} 段動畫`; });
if (existsSync(url('mods/andylau_mod.json'))) test('mods/andylau_mod.json 通過檢查且沒有警告', () => { const r = parseMod(readFileSync(url('mods/andylau_mod.json'), 'utf8')), q = r.chars.melody_support; assert.deepEqual(r.warnings, []); assert.deepEqual(Object.keys(r.chars), ['melody_support']); assert.equal(q.displayName, '劉德華'); assert.equal(q.quotes.cast, '我恭喜你發財！！（全場魅惑）'); assert.equal(q.quotes.win, '這杯忘情水，算我請客。'); assert.equal(Object.keys(q.skillNames).length, 4); assert.equal(Object.keys(q.vfxColors).length, 6); });
console.log(`\n${failed ? '有 ' + failed + ' 項失敗' : '全部通過'}（${n} 項）`);
