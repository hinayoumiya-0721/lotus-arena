// GPT娘・防禦龍（defense_dragon）的自動驗收：減傷、拒答盾與繞背、龍尾、沉默與各種解除、滑翔、連線封包、全角色對戰
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMatch, emptyIntent, DEFS, DT } from '../src/sim.js';
import { ffaLayout, FFA, duoLayout, DUO } from '../src/rules.js';
import { createAI } from '../src/ai.js';
import { packState, validState, createReplica, packEvents, readEvents } from '../src/netplay.js';

const load = f => JSON.parse(readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'));
const MAPS = { lotus: load('layout.json'), shinjuku: load('layout-shinjuku.json'), sand_citadel: load('layout-sand.json'), emerald_rift: load('layout-rift.json') };
const D = DEFS.defense_dragon, IDS = Object.keys(DEFS); let n = 0, failed = 0;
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
  const m = createMatch(layout, ['defense_dragon', foe], training); m.frozen = false; const [a, b] = m.fighters, o = open(m, gap);
  Object.assign(a.pos, { x: o.x, y: o.y, z: o.z }); Object.assign(b.pos, { x: o.x + o.dx * gap, y: o.y, z: o.z + o.dz * gap }); a.yaw = o.a; b.yaw = Math.atan2(-o.dx, -o.dz);
  const q = { m, a, b, o, ev: [], ia: { ...emptyIntent(), yaw: a.yaw, pitch: -0.06 }, ib: { ...emptyIntent(), yaw: b.yaw },
    run(t, ia = {}, ib = {}) { let first = true; for (let i = 0; i < Math.max(1, Math.round(t / DT)); i++) { m.step([{ ...q.ia, ...(first ? ia : {}) }, { ...q.ib, ...ib }], DT); q.ev.push(...m.drain()); first = false; for (const f of m.fighters) assert(Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.vel.x + f.vel.y + f.hp + f.t), 'NaN'); } return q; },
    seen: (t, f = () => true) => q.ev.filter(e => e.type === t && f(e)) };
  return q;
}
const FIRE = { primaryPressed: true }, SHIELD = { shiftPressed: true }, ULT = { ePressed: true };
const at = (f, x, z) => Object.assign(f.pos, { x, z });

if (process.argv[2] !== 'play') {
console.log('■ 體質');
test('120 HP、任何攻擊固定減免 15%', () => {
  const q = duel(); assert.equal(q.a.hp, 120); q.m.hurt(q.a, 100, q.b, 'ak'); assert.equal(q.a.hp, 35); q.m.hurt(q.a, 20, q.b, 'punch'); assert.equal(q.a.hp, 18);
  const p = duel(); for (let i = 0; i < 40; i++) p.m.hurt(p.a, 2, p.b, 'spray'); assert.equal(120 - p.a.hp, 68, '連續小傷害也要剛好 85%'); return '100 → 85、40 下 2 點 → 68';
});
test('空中按住跳躍會滑翔：落得比較慢、放開就恢復', () => {
  const air = hold => { const q = duel(); q.run(DT, { jump: true }); let t = 0; while (!q.a.onGround && t < 5) { q.run(DT, { jump: hold, mx: 0.5 }); if (hold && q.a.gliding) q.g = true; t += DT; } return [t, q.g]; };
  const [t0] = air(false), [t1, g] = air(true); assert(g && t1 > t0 + 0.3 && t1 < t0 + 1.4, `${t0} ${t1}`); return `${t0.toFixed(2)} → ${t1.toFixed(2)} 秒`;
});

console.log('■ 串流吐字');
test('一次三發直線能量針；連續命中會疊層數、彈速變快', () => {
  const q = duel('nailong', 10); q.run(0.5, FIRE); assert.deepEqual(q.seen('cast').map(e => e.kind), ['token', 'token', 'token']); assert.equal(q.seen('hurt', e => e.f === 1 && e.kind === 'token').length, 3); assert.equal(q.a.ctx, 3);
  q.run(0.3); q.run(0.08, FIRE); const o = q.m.orbs[0], v = Math.hypot(o.vel.x, o.vel.y, o.vel.z); assert(Math.abs(v - D.token.speed * 1.15) < 0.1, v); for (let i = 0; i < 6; i++) { q.b.hp = q.b.maxHp; q.run(0.8, FIRE); } assert.equal(q.a.ctx, D.token.ctxMax); q.run(3); assert.equal(q.a.ctx, 0); return `${D.token.speed} → ${(D.token.speed * (1 + D.token.ctxSpeed * D.token.ctxMax)).toFixed(0)} m/s`;
});
test('按住會連續吐字；被打暈就中斷', () => { const q = duel('niko', 10); q.ia.primary = true; q.run(2.9); assert(q.seen('cast').length >= 11); const p = duel('niko', 10); p.run(0.09, FIRE); p.m.hurt(p.a, 1, p.b, 'x', { x: 0, z: 0, y: 0, stun: 0.4 }); p.run(0.4); assert.equal(p.seen('cast').length, 1); });
test('穿過 Dust2 中門木門剩 65% 傷害', () => {
  const g = flat.boxes.find(b => b.kind === 'gate'), sum = wood => { const m = createMatch(flat, ['defense_dragon', 'nailong']); m.frozen = false; const [a, b] = m.fighters; let n = 0;
    if (wood) { at(a, g.x - 3, g.z); at(b, g.x + 3, g.z); a.yaw = Math.PI / 2; } else { const o = open(m, 6); Object.assign(a.pos, { x: o.x, y: o.y, z: o.z }); Object.assign(b.pos, { x: o.x + o.dx * 6, y: o.y, z: o.z + o.dz * 6 }); a.yaw = o.a; }
    for (let i = 0; i < 260; i++) { m.step([{ ...emptyIntent(), yaw: a.yaw, pitch: -0.1, primary: true }, { ...emptyIntent(), yaw: 0 }], DT); b.hp = b.maxHp; Object.assign(b.vel, { x: 0, z: 0 }); for (const e of m.drain()) if (e.type === 'hurt' && e.f === 1) { n++; assert(!!e.through === wood); assert.equal(e.amount, Math.round(D.token.damage * D.token.parts[e.part] * (wood ? 0.65 : 1))); } } return n; };
  const hide = DEFS.nailong.hide; DEFS.nailong.hide = 0; let direct, wood; try { direct = sum(false); wood = sum(true); } finally { DEFS.nailong.hide = hide; }      // 這裡只看木門，先拿掉奶蛙的減傷 assert(wood > 3 && direct > 3, `${wood} ${direct}`); return `穿門命中 ${wood} 發`;
});

console.log('■ 政策拒答盾');
const shielded = (foe = 'niko', gap = 6) => { const q = duel(foe, gap); q.run(0.3, SHIELD); assert.equal(q.a.state, 'refuse'); return q; };
test('正面盾擋下初華的外圈掃弦與滾木：減傷、不沾夢塵、不昏睡；背後與內圈照樣吃', () => {
  const go = (ib, gap, shield, back) => { const q = duel('misumi_uika', gap); if (back) q.ia.yaw += Math.PI; if (shield) q.run(0.02, SHIELD); let slept = false; q.m.step([{ ...q.ia }, { ...q.ib, ...ib }], DT); for (let i = 0; i < 50; i++) { q.m.step([{ ...q.ia }, { ...q.ib }], DT); slept ||= q.a.state === 'sleep'; } return { hurt: 120 - q.a.hp, dust: q.a.dust > 0, slept }; };
  const G = { primaryPressed: true }, L = { ePressed: true }, a = go(G, 4.6, true), b = go(L, 4.6, true), c = go(L, 4.6, true, true), d = go(L, 4.6, false), e = go(G, 2.2, true);
  assert(a.hurt <= 3 && !a.dust, JSON.stringify(a)); assert(b.hurt <= 3 && !b.dust && !b.slept, JSON.stringify(b)); assert(c.hurt >= 13 && c.slept, JSON.stringify(c)); assert(d.slept); assert(e.hurt >= 8, JSON.stringify(e));
  return `掃弦 ${a.hurt}、滾木 ${b.hurt}、背後滾木 ${c.hurt}、內圈 ${e.hurt}`;
});
test('按下去的同一格就生效，1.3 秒後結束', () => { const q = duel(); q.run(DT, SHIELD); assert.equal(q.a.state, 'refuse'); q.m.hurt(q.a, 40, q.b, 'shot'); assert(120 - q.a.hp <= 6); q.run(1.25); assert.equal(q.a.state, 'refuse'); q.run(0.1); assert.equal(q.a.state, 'normal'); });
test('正面遠程減 85%（再乘固定減傷）；近身只擋擊退；側背照常受傷', () => {
  let q = shielded(); q.m.hurt(q.a, 20, q.b, 'ak'); const front = 120 - q.a.hp; assert(front >= 2 && front <= 3, front);
  q = shielded('nailong', 3.2); q.b.hp = q.b.maxHp; q.a.vel.x = q.a.vel.z = 0; q.m.hurt(q.a, 40, q.b, 'charge', { x: 14, z: 14, y: 6, stun: 0.5 }); assert.equal(120 - q.a.hp, 34); assert.equal(q.a.state, 'refuse'); assert(Math.hypot(q.a.vel.x, q.a.vel.z) < 0.01 && q.a.onGround);
  q = shielded(); q.ia.yaw += Math.PI; q.run(DT); q.m.hurt(q.a, 40, q.b, 'ak', { x: 5, z: 0, y: 0, stun: 0.3 }); assert.equal(120 - q.a.hp, 34); assert.equal(q.a.state, 'stun');
  q = shielded(); q.ia.yaw += Math.PI / 2 + 0.1; q.run(DT); q.m.hurt(q.a, 40, q.b, 'ak'); assert.equal(120 - q.a.hp, 34); return `正面 20 → ${front}、背後 40 → 34`;
});
test('擋下高傷技能回 8、累計夠多回 6，一面盾一次，不超過上限', () => {
  let q = shielded(); q.a.hp = 80; q.m.hurt(q.a, 60, q.b, 'beam'); q.run(DT); let r = q.seen('refused'); assert.equal(r.length, 1); assert.equal(r[0].amount, 8); q.m.hurt(q.a, 60, q.b, 'beam'); q.run(DT); assert.equal(q.seen('refused').length, 1);
  q = shielded(); q.a.hp = 80; for (let i = 0; i < 3; i++) q.m.hurt(q.a, 10, q.b, 'ak'); q.run(DT); r = q.seen('refused'); assert.equal(r.length, 1); assert.equal(r[0].amount, 6);
  q = shielded(); q.m.hurt(q.a, 30, q.b, 'shot'); assert.equal(q.a.hp, 120); q = shielded(); q.a.hp = 80; q.m.hurt(q.a, 60, q.b, 'slam'); q.run(DT); assert.equal(q.seen('refused').length, 0, '近身傷害不算');
  q = shielded(); q.a.hp = 80; q.m.hurt(q.a, 60, q.b, 'beam'); q.run(1.2); q.a.cd.secondary = 0; q.run(0.3, SHIELD); q.m.hurt(q.a, 5, q.b, 'punch'); q.run(DT); assert.equal(q.seen('refused').length, 1, '上一面盾的紀錄要清掉');
});
test('龍尾把四周的人往外推開；太遠或隔牆不會', () => {
  const got = []; for (const turn of [0, Math.PI / 2, Math.PI]) { const q = duel('niko', 1.8); q.ia.yaw += turn; const d = () => Math.hypot(q.b.pos.x - q.a.pos.x, q.b.pos.z - q.a.pos.z), d0 = d(); q.run(1, SHIELD); assert.equal(q.seen('hurt', e => e.kind === 'tail' && e.f === 1).length, 1); assert(d() > d0 + 2, d()); got.push(d() - d0); }
  const far = duel('niko', 5); far.run(1, SHIELD); assert.equal(far.seen('hurt').length, 0); return `推開 ${got.map(v => v.toFixed(1)).join('／')} m`;
});
test('正面擋住卡桑帝抓取、旋律歌者魅惑與脈衝；背後照樣中招', () => {
  let q = duel('iron_warrior', 2.2); q.run(0.05, SHIELD); q.run(0.4, {}, { ePressed: true }); assert.equal(q.seen('grab').length, 0); assert.notEqual(q.a.state, 'stun');
  for (const [back, want] of [[0, false], [Math.PI, true]]) { q = duel('melody_support', 5); q.ia.yaw += back; q.ib.ePressed = true; q.run(0.3); q.ib.ePressed = false; q.run(0.6, SHIELD); assert.equal(q.a.state === 'charm', want); }
});

console.log('■ 深度思考與沉默');
test('讀條 0.9 秒：減傷一半、不會被打斷或推動，之後脈衝造成傷害與 2 秒沉默', () => {
  const q = duel('niko', 6); q.run(0.4, ULT); q.m.hurt(q.a, 40, q.b, 'shot', { x: 20, z: 0, y: 8, stun: 0.6 }); assert.equal(q.a.state, 'think'); assert.equal(120 - q.a.hp, 17); assert(Math.hypot(q.a.vel.x, q.a.vel.z) < 0.5); assert.equal(q.b.mute, 0); q.run(0.55); const h = q.seen('hurt', e => e.kind === 'pulse')[0]; assert(h); assert(Math.abs(q.seen('muted')[0].time - 2) < 0.01 && q.b.mute > 1.8); return `傷害 ${h.amount}`;
});
const SKILLS = { nailong: ['slamUp'], kangshen: ['dash', 'gesture'], jiyue: ['dash', 'tideStart'], niko: ['dash', 'swap', 'strafe'], faker: ['dash', 'wallStart'], slash_fighter: ['dash', 'shrineStart'], donk: ['slide', 'windup'], arcane_mage: ['dash', 'chantStart'], iron_warrior: ['guard', 'haul'], melody_support: ['aegis', 'finaleStart'], defense_dragon: ['refuse', 'think'], misumi_uika: ['barrier', 'logStart'], bin_toplaner: ['binSpin', 'binSun'], hatsune_miku: ['dash', 'mikuSonicStart'], lao_da: ['elbow', 'soar'], theshy_top: ['darkinStart', 'godStart'] };
test('十二個角色：沉默中右鍵與大招（含數字鍵）放不出來，普攻、移動、跳躍照常；2 秒後恢復', () => {
  for (const id of IDS) {
    const q = duel(id, 14); q.run(0.1); q.m.silence(q.b, q.a, 2); q.ib.mx = 1; const n0 = q.ev.length, p0 = { ...q.b.pos }; const keys = id === 'nailong' ? { secondaryPressed: true, ePressed: true } : { secondaryPressed: true, shiftPressed: true, secondary: true, ePressed: true };
    for (let i = 0; i < 20; i++) q.run(0.05, {}, { ...keys, slot: [2, 3, 4][i % 3] }); const bad = q.ev.slice(n0).filter(e => e.f === 1 && SKILLS[id].includes(e.type) && !(id === 'kangshen' && e.type === 'swap')); assert(!bad.length, id + ' 放出 ' + bad.map(e => e.type)); assert(Math.hypot(q.b.pos.x - p0.x, q.b.pos.z - p0.z) > 1, id + ' 走不動');
    q.ib.mx = 0; if (q.b.weapon === 'pistol') q.b.weapon = 'sniper'; q.b.swapT = 0; q.b.busy = 0; const n1 = q.ev.length; q.run(0.1, {}, { jump: true }); q.run(0.6, {}, { primary: true, primaryPressed: true }); q.run(0.1, {}, { primaryReleased: true }); const did = q.ev.slice(n1).filter(e => e.f === 1).map(e => e.type); assert(did.includes('jump'), id + ' 跳不起來'); assert(did.some(t => ['charge', 'shot', 'punch', 'castStart', 'ak', 'spray', 'slashStart', 'swing', 'strumStart', 'binSwing', 'mikuThrow', 'shoot', 'hurl'].includes(t)), id + ' 不能普攻 ' + did);
    q.run(0.9); assert.equal(q.b.mute, 0, id); assert.equal(q.seen('unmuted', e => e.f === 1).length, 1); if (q.b.state !== 'normal') { q.b.state = 'normal'; } for (const k in q.b.cd) q.b.cd[k] = 0; q.b.onGround = true; q.b.throwT = q.b.busy = q.b.swapT = 0; const n2 = q.ev.length; q.run(0.05, {}, { ePressed: true, secondaryPressed: true, secondary: true }); assert(q.ev.slice(n2).some(e => e.f === 1 && SKILLS[id].includes(e.type)), id + ' 沒有解鎖');
  }
});
test('打斷蓄力：惠惠詠唱、康神開鏡、卡桑帝舉盾、極樂潮汐、歌者謝幕曲', () => {
  for (const [id, it, bad] of [['arcane_mage', { ePressed: true }, 'chant'], ['kangshen', { primary: true }, null], ['iron_warrior', { secondary: true, secondaryPressed: true }, 'guard'], ['jiyue', { ePressed: true }, 'tide'], ['melody_support', { ePressed: true }, 'finale']]) {
    const q = duel(id, 7); if (id === 'kangshen') q.run(0.3, {}, it); else { q.m.step([q.ia, { ...q.ib, ...it }], DT); q.run(0.05, {}, id === 'iron_warrior' ? { secondary: true } : {}); } assert(id === 'kangshen' ? q.b.scoped : q.b.state === bad, id + ' 沒進入蓄力 ' + q.b.state); q.m.silence(q.b, q.a, 2); q.run(DT); assert.equal(q.b.state, 'normal', id); assert(!q.b.scoped && q.b.charge === 0); assert(q.seen('interrupted', e => e.f === 1).length === 1, id); assert(Number.isFinite(q.b.cd.e) && q.b.cd.e <= q.b.def.cd.e);
  }
});
test('死亡、回合重置、比賽結束都立刻解除沉默；大亂鬥復活不殘留', () => {
  let q = duel('niko', 6); q.m.silence(q.b, q.a, 2); q.m.hurt(q.b, 999, q.a, 'token'); assert.equal(q.b.mute, 0); q = duel('niko', 6); q.m.silence(q.b, q.a, 2); q.m.resetRound(); assert.equal(q.b.mute, 0); q.m.frozen = false; const n = q.ev.length; q.run(0.1, {}, { shiftPressed: true }); assert(q.ev.slice(n).some(e => e.f === 1 && e.type === 'dash'));
  q = duel('niko', 6); q.m.silence(q.b, q.a, 2); q.m.hurt(q.a, 999, q.b, 'ak'); q.run(DT * 2); assert.equal(q.b.mute, 0);
  const m = createMatch(ffaLayout(MAPS.lotus, 'lotus'), ['defense_dragon', 'niko', 'faker', 'donk'], null, FFA); m.frozen = false; const [a, b, c] = m.fighters, idle = () => m.fighters.map(f => ({ ...emptyIntent(), yaw: f.yaw })); m.silence(b, a, 2); m.hurt(b, 999, c, 'bolt'); assert.equal(b.mute, 0); for (let i = 0; i < 400; i++) m.step(idle(), DT); assert(!b.dead && b.mute === 0);
});
test('閃避、護盾、復活保護不會被沉默；2v2 不影響隊友', () => {
  for (const [id, k] of [['faker', 'ghost'], ['jiyue', 'shield'], ['niko', 'safe']]) { const q = duel(id, 5); q.b[k] = 2; q.run(1.1, ULT); assert.equal(q.b.mute, 0, id); assert.equal(q.b.hp, q.b.maxHp); }
  const m = createMatch(duoLayout(MAPS.lotus, 'lotus'), ['defense_dragon', 'niko', 'faker', 'donk'], null, DUO); m.frozen = false; const a = m.fighters[0], ally = m.fighters.find(f => f !== a && m.ally(a, f)); at(ally, a.pos.x + Math.sin(a.yaw) * 2, a.pos.z + Math.cos(a.yaw) * 2); for (let i = 0; i < 80; i++) m.step(m.fighters.map((f, k) => ({ ...emptyIntent(), yaw: f.yaw, ePressed: k === 0 && i === 0 })), DT); assert.equal(ally.mute, 0); assert.equal(ally.hp, ally.maxHp);
});
test('脈衝震碎領域內的輕型木箱；大亂鬥一次沉默三個人', () => {
  const c = flat.boxes.find(b => b.light), q = duel(); let ok = false; for (let a = 0; a < 6.28 && !ok; a += 0.4) { const x = c.x + Math.cos(a) * 5, z = c.z + Math.sin(a) * 5, y = q.m.world.groundAt(x, z, 0.3, 1); if (!(Math.abs(y) < 0.3)) continue; const p = duel(); Object.assign(p.a.pos, { x, y, z }); p.run(1, ULT); ok = p.seen('break').length > 0; } assert(ok);
  const m = createMatch(ffaLayout(MAPS.sand_citadel, 'sand_citadel'), ['defense_dragon', 'niko', 'faker', 'donk'], null, FFA); m.frozen = false; const o = open(m, 6); m.fighters.forEach((f, i) => { Object.assign(f.pos, { x: o.x + o.dx * i * 2, y: o.y, z: o.z + o.dz * i * 2 }); f.safe = 0; }); for (let i = 0; i < 58; i++) m.step(m.fighters.map((f, k) => ({ ...emptyIntent(), yaw: f.yaw, ePressed: k === 0 && i === 0 })), DT); assert.equal(m.fighters.filter(f => f.mute > 0).length, 3);
});

console.log('■ 連線');
test('快照與事件：盾、讀條、沉默、層數與能量針都能還原', () => {
  const q = duel('niko', 8); q.run(0.15, FIRE); const get = k => { const s = JSON.parse(JSON.stringify(packState(q.m, k))); assert(validState(s, q.m)); return s; }, c = createMatch(flat, ['defense_dragon', 'niko']), r = createReplica(c, 1); r.push(get(1000), 1000); r.apply(1200, DT); assert(c.orbs.some(o => o.kind === 'token'));
  q.run(0.6); q.run(0.3, SHIELD); q.m.hurt(q.a, 60, q.b, 'beam'); r.clear(); r.push(get(2000), 2000); r.apply(2300, DT); assert.equal(c.fighters[0].state, 'refuse'); assert.equal(c.fighters[0].ctx, q.a.ctx); q.run(1.2); q.run(1.0, ULT); r.clear(); r.push(get(3000), 3000); r.apply(3300, DT); assert(c.fighters[1].mute > 1.5);
  const t = new Set(readEvents(JSON.parse(JSON.stringify(packEvents(q.ev))), 2).map(e => e.type)); for (const k of ['cast', 'refuse', 'tail', 'refuseEnd', 'refused', 'think', 'pulse', 'muted']) assert(t.has(k), k);
});

}
// 只跑規則：node tools/dragon-test.mjs rules；只跑電腦對戰：play
if (process.argv[2] !== 'rules') {
console.log('■ 電腦對戰');
const rngOf = seed => { let a = seed; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const total = { games: 0, token: 0, refuse: 0, refused: 0, tail: 0, think: 0, muted: 0, cut: 0, glide: 0 };
function watch(m, brains, limit) {
  let t = 0; while (!m.over && t < limit) {
    m.step(brains.map(b => b.think(DT)), DT); t += DT;
    for (const e of m.drain()) { if (e.type === 'cast' && e.kind === 'token') total.token++; if (e.type === 'tail') { if (e.hit) total.tail++; } else if (e.type === 'interrupted') total.cut++; else if (['refuse', 'refused', 'think', 'muted'].includes(e.type)) total[e.type]++; }
    m.fighters.forEach(f => { assert(Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.vel.x + f.vel.z + f.hp + f.yaw + f.mute + f.frac), 'NaN ' + f.id); assert(f.hp <= f.maxHp && f.mute <= 2 && f.ctx <= 6 && !(f.dead && f.mute > 0)); if (f.gliding && f.id === 'defense_dragon') total.glide++; });
  }
  total.games++; return t;
}
for (const [id, layout] of Object.entries(MAPS)) test(`${id}：對每個角色各打一場，沒有卡死或壞數值`, () => { let i = 0; for (const foe of IDS) { const r = rngOf(++i * 31 + id.length), m = createMatch(layout, i % 2 ? ['defense_dragon', foe] : [foe, 'defense_dragon']); m.frozen = false; const lv = ['normal', 'hard'][i % 2]; assert(watch(m, m.fighters.map((f, k) => createAI(m, k, lv, r)), 300) < 300, foe + ' 逾時'); } });
test('四人大亂鬥與 2v2 各地圖一場', () => { for (const [id, layout] of Object.entries(MAPS)) for (const duo of [0, 1]) { const r = rngOf(id.length * 7 + duo), m = createMatch(duo ? duoLayout(layout, id) : ffaLayout(layout, id), ['defense_dragon', 'arcane_mage', 'kangshen', 'defense_dragon'], null, duo ? DUO : FFA); m.frozen = false; watch(m, m.fighters.map((f, k) => createAI(m, k, 'hard', r)), 240); } });
test('電腦真的會用整套技能', () => { assert(total.token > 500 && total.refuse > 60 && total.refused > 10 && total.tail > 20 && total.think > 25 && total.muted > 20, JSON.stringify(total)); return JSON.stringify(total); });

}
console.log('■ 模型');
test('模型沒有外部貼圖，動畫片段齊全，尾巴五節', () => { const buf = readFileSync(new URL('../assets/defense_dragon.glb', import.meta.url)), j = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString()), clips = new Set(j.animations.map(a => a.name)); assert(!(j.images || []).length && !JSON.stringify(j).includes('"uri"')); for (const k of ['idle', 'select', 'win', 'run', 'jump', 'glide', 'cast', 'refuse', 'think', 'hit', 'lose', 'fp_idle', 'fp_run', 'fp_cast', 'fp_refuse', 'fp_think']) assert(clips.has(k), k); const names = j.nodes.map(n => n.name); for (let i = 1; i < 6; i++) assert(names.includes('tail' + i)); return `${clips.size} 段動畫`; });
console.log(`\n${failed ? '有 ' + failed + ' 項失敗' : '全部通過'}（${n} 項）`);
