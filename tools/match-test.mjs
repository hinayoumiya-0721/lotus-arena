// 賽制、四人大亂鬥、線上封包的規則檢查：node tools/match-test.mjs（可加 rules 或 net 只跑一半，兩半能同時跑）
import { readFileSync } from 'node:fs';
import { createMatch, emptyIntent, DT } from '../src/sim.js';
import { createAI } from '../src/ai.js';
import { createSeries, canGo, fillFoes, ffaLayout, FFA, PHASE } from '../src/rules.js';
import { newInput, mergeInput, packInput, readInput, takeInput, packState, validState, createReplica, packEvents, readEvents } from '../src/netplay.js';
const load = n => JSON.parse(readFileSync(new URL(`../src/${n}.json`, import.meta.url)));
const MAPS = { lotus: load('layout'), shinjuku: load('layout-shinjuku'), sand_citadel: load('layout-sand'), emerald_rift: load('layout-rift') }, IDS = ['nailong', 'kangshen', 'jiyue', 'niko', 'faker', 'slash_fighter', 'donk', 'arcane_mage', 'iron_warrior', 'melody_support', 'defense_dragon'];
const part = process.argv[2] || 'all', RULES = part !== 'net', NET = part !== 'rules';
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? '通過' : '失敗') + '  ' + n + (x !== '' ? '  ' + x : '')); };
const rng = s => () => ((s = Math.imul(s ^ s >>> 15, 1 | s) + 0x6d2b79f5 | 0), ((s ^ s >>> 14) >>> 0) / 4294967296);
const wire = o => JSON.parse(JSON.stringify(o));

// ── 階段與 BO3 ──
ok('階段順序', canGo('SELECT', 'INTRO') && canGo('INTRO', 'FIGHT') && canGo('FIGHT', 'ROUND_END') && canGo('ROUND_END', 'INTRO') && canGo('ROUND_END', 'MATCH_END') && canGo('FIGHT', 'SELECT') && !canGo('INTRO', 'MATCH_END') && !canGo('FIGHT', 'INTRO') && Object.keys(PHASE).length === 5);
{ const s = createSeries(2), m = w => ({ winner: w, time: 10, fighters: [{ dealt: 5, kills: 1 }, { dealt: 3, kills: 0 }] });
  const a = s.finish(m(0)); s.next(); const b = s.finish(m(1)); s.next(); const c = s.finish(m(1)); ok('先贏兩回合才結束，累計傷害', !a && !b && c && s.winner === 1 && s.round === 3 && s.dealt[0] === 15 && s.score.join() === '1,2'); }

// ── 回合重置 ──
{
  const m = createMatch(MAPS.shinjuku, ['kangshen', 'jiyue']), boxes = m.world.boxes.length, brk = [...new Set(MAPS.shinjuku.boxes.map(b => b.brk).filter(b => b >= 0))]; m.frozen = false;
  for (const id of brk) m.world.breakCover(id); const broken = m.world.boxes.length;
  const f = m.fighters[0]; Object.assign(f, { hp: 3, state: 'stun', blind: 2, dead: true }); f.pos.x = 5; for (const k in f.cd) f.cd[k] = 9; for (const l of ['orbs', 'nades', 'wells', 'walls']) m[l].push({ id: 1, owner: 0, pos: { x: 0, y: 1, z: 0 }, vel: { x: 0, y: 0, z: 0 } }); m.over = true; m.winner = 1; m.time = 50;
  m.resetRound(); const g = m.fighters[0];
  ok('掩體全數打碎後，新回合完整還原', brk.length > 0 && broken < boxes && m.world.boxes.length === boxes, `${brk.length} 組，方塊 ${boxes}→${broken}→${m.world.boxes.length}`);
  ok('新回合清空血量、位置、冷卻、狀態與投射物', g.hp === g.maxHp && !g.dead && g.state === 'normal' && !g.blind && g.pos.x === MAPS.shinjuku.spawns[0].x && Object.values(g.cd).every(v => v === 0) && !(m.orbs.length + m.nades.length + m.wells.length + m.walls.length) && !m.over && m.winner === -1 && m.time === 0);
}

// ── 新宿結界與大狙穿牆 ──
{
  const m = createMatch(MAPS.shinjuku, ['kangshen', 'niko']), f = m.fighters[1]; m.frozen = false; const ev = []; const run = (n, it = {}) => { for (let i = 0; i < n; i++) { m.step([emptyIntent(), { ...emptyIntent(), yaw: Math.PI / 2, ...it }], DT); ev.push(...m.drain()); } };
  f.pos.x = 20; f.pos.z = 2; run(30); const calm = f.hp; run(20, { my: 1 }); const one = f.hp; run(150, { my: 1 }); const n = ev.filter(e => e.type === 'edge').length;
  ok('碰到結界扣血、貼著持續扣，離開就停', calm === 100 && one === 92 && n >= 4 && n <= 6 && f.hp === 100 - n * 8, `${n} 次，剩 ${f.hp}`);
  const hp = f.hp; f.pos.x = 15; f.pos.z = 2; run(60); ok('離開結界後不再扣血', f.hp === hp); f.hp = 5; f.pos.x = 21.4; run(40, { my: 1 }); ok('被結界扣到 0 會落敗', m.over && m.winner === 0 && m.reason === 'edge');
  const l = createMatch(MAPS.lotus, ['kangshen', 'niko']); l.frozen = false; l.fighters[1].pos.x = 21.4; for (let i = 0; i < 60; i++) l.step([emptyIntent(), emptyIntent()], DT); ok('蓮華古城沒有結界傷害', l.fighters[1].hp === 100);
}
{
  const flat = { bounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, killY: -14, cylinders: [], doors: [], spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 0, y: 0, z: 12, yaw: Math.PI }] }, floor = { kind: 'floor', x: 0, y: -0.5, z: 0, sx: 80, sy: 1, sz: 80 };
  const shot = (thick, hold = 60, kind = 'wall', extra = {}) => { const m = createMatch({ ...flat, ...extra, boxes: thick ? [floor, { kind, x: 0, y: 1.5, z: 6, sx: 6, sy: 3, sz: thick, ...(kind === 'breakable' ? { brk: 0 } : {}) }] : [floor] }, ['kangshen', 'niko']); m.frozen = false; m.fighters[0].bot = !!extra.bot; const ev = []; const a = { pitch: Math.atan2(1.1 - 1.66, 12) };
    for (let i = 0; i < hold + 10; i++) { m.step([{ ...emptyIntent(), ...a, primary: i < hold, primaryPressed: i === 0, primaryReleased: i === hold }, { ...emptyIntent(), yaw: Math.PI }], DT); ev.push(...m.drain()); } return { dmg: 100 - m.fighters[1].hp, ev, boxes: m.world.boxes.length }; };
  const open = shot(0).dmg, thin = shot(0.4), mid = shot(1.5), fat = shot(3), weak = shot(1.5, 12, 'wall', { bot: true }), tap = shot(1.5, 4), veil = shot(0.4, 60, 'veil'), brk = shot(1.5, 60, 'breakable');
  ok('大狙穿牆：越厚傷害越低，太厚擋住', open > thin.dmg && thin.dmg > mid.dmg && mid.dmg > 0 && fat.dmg === 0, `無牆 ${open}、0.4 m ${thin.dmg}、1.5 m ${mid.dmg}、3 m ${fat.dmg}`);
  ok('電腦蓄力不足穿不過厚牆、結界不能穿', weak.dmg === 0 && veil.dmg === 0); ok('真人腰射的穿牆與開鏡相同', tap.dmg === mid.dmg, `${tap.dmg} ${mid.dmg}`); ok('穿過可破壞掩體時會打碎它', brk.dmg > 0 && brk.boxes === 1); ok('穿牆事件帶進出兩面', Object.keys(thin.ev.find(e => e.type === 'shot').holes).length === 2 && thin.ev.some(e => e.type === 'hurt' && e.through));
  const pil = shot(0, 60, '', { cylinders: [{ kind: 'pillar', x: 0, z: 6, r: 0.6, y0: 0, y1: 4 }] }).dmg, door = shot(0, 60, '', { doors: [{ id: 0, x: 0, y: 1.9, z: 6, r: 2.5, t: 0.5, floorY: 0 }] }); ok('柱子可穿', pil > 0 && pil < open, pil); ok('石門側面太厚不可穿', door.dmg === 0, door.dmg);
}

// ── 四人大亂鬥 ──
{ const r = rng(5); let good = true; const N = IDS.length; for (let i = 0; i < 200; i++) { const l = fillFoes(IDS, IDS[i % N], [IDS[i % N], IDS[(i + 1) % N]], r); if (new Set([...l, IDS[i % N]]).size !== 4) good = false; } ok('隨機補滿三名不重複的對手', good); }
if (RULES) {
  let nan = 0, stuck = 0, wrong = 0, by = 0, sum = 0, n = 0; const wins = {};
  for (const map of Object.keys(MAPS)) for (let k = 0; k < 7; k++) {
    const ids = [0, 1, 3, 5].map(q => IDS[(k + q) % IDS.length]), m = createMatch(ffaLayout(MAPS[map], map), ids, null, FFA), r = rng(k + 1), ai = ids.map((_, i) => createAI(m, i, 'normal', r)); m.frozen = false;
    while (!m.over && m.time < 420) { m.step(ai.map(a => a.think(DT)), DT); for (const e of m.drain()) if (e.type === 'hurt' && !(Number.isInteger(e.by) && e.by < 4)) by++; for (const f of m.fighters) if (!Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.hp)) nan++; }
    if (!m.over) { stuck++; continue; }
    const w = m.fighters[m.winner], alive = m.fighters.filter(f => !f.dead || f.lives > 0); if (w.kills < FFA.kills && !(alive.length === 1 && alive[0] === w)) wrong++;
    sum += m.time; n++; wins[w.id] = (wins[w.id] || 0) + 1;
  }
  ok('四張地圖的四方混戰都能分出勝負，勝者符合規則', !nan && !stuck && !wrong && !by, `NaN ${nan} 未結束 ${stuck} 勝者不符 ${wrong} 無來源傷害 ${by}；平均 ${(sum / n).toFixed(0)} 秒；勝場 ${JSON.stringify(wins)}`);
}

// ── 線上封包 ──
{ const out = newInput(), it = { ...emptyIntent(), mx: 1, my: 1, yaw: 9, pitch: 4, primary: true, primaryPressed: true, slot: 3 }; mergeInput(out, it); mergeInput(out, { ...emptyIntent(), yaw: 9 }); const q = newInput(), good = readInput(wire(packInput(out)), q), f = { scoped: false, fireBuf: 0 }, t = emptyIntent(); takeInput(q, f, t); const t2 = emptyIntent(); takeInput(q, f, t2);
  ok('輸入封包：瞬間按鍵不遺漏、只觸發一次', good && t.primaryPressed && t.slot === 3 && !t2.primaryPressed && !t2.slot && Math.abs(q.pitch) <= 1.5);
  ok('拒收不合法的輸入', ![null, [], [1, 2, 3], ['a', 0, 0, 0, 0, 0], [NaN, 0, 0, 0, 0, 0], { length: 6 }].some(v => readInput(v, newInput()))); }
if (NET) {
  let miss = [], off = 0, size = 0;
  for (const a of IDS) for (const b of IDS) {
    const host = createMatch(MAPS.shinjuku, [a, b]), guest = createMatch(MAPS.shinjuku, [a, b]), rep = createReplica(guest, 1), r = rng(3), ai = [0, 1].map(i => createAI(host, i, 'normal', r)); host.frozen = false; host.world.breakCover(1);
    let t = 0, lastT = 0; for (let i = 0; i < 1500 && !host.over; i++) { host.step(ai.map(q => q.think(DT)), DT); host.drain(); t += DT * 1000; if (i % 3 === 0) { const s = wire(packState(host, t)); size = Math.max(size, JSON.stringify(s).length); if (!validState(s, guest)) { miss.push(`${a}/${b}`); break; } rep.push(s, t + 30); lastT = t; } for (const [id, gone] of rep.apply(t + 30, DT)) if (gone) guest.world.breakCover(id); else guest.world.mendCovers(); }
    for (let i = 1; i <= 90; i++) { host.step([emptyIntent(), emptyIntent()], DT); host.drain(); t += DT * 1000; if (i % 3) continue; const s = wire(packState(host, t)); if (validState(s, guest)) rep.push(s, t + 30); lastT = t; for (const [id, gone] of rep.apply(t + 30, 3 * DT)) if (gone) guest.world.breakCover(id); else guest.world.mendCovers(); }      // 擊倒後房主仍會繼續送
    for (let i = 0; i < 60; i++) for (const [id, gone] of rep.apply(lastT + 500 + i * 16, DT)) if (gone) guest.world.breakCover(id); else guest.world.mendCovers();      // 停下來後應該收斂到同一個狀態
    const last = host.fighters.map((f, i) => { const g = guest.fighters[i]; return Math.hypot(f.pos.x - g.pos.x, f.pos.z - g.pos.z) > 1 || Math.abs(f.hp - g.hp) > 0.01; }); if (last.some(Boolean)) { off++; console.log('  ', a, b, host.fighters.map((f, i) => [f.pos, guest.fighters[i].pos, f.hp, guest.fighters[i].hp])); }
    if (guest.world.boxes.length !== host.world.boxes.length) off++;
  }
  ok('49 種組合的快照都通過驗證', !miss.length, miss.join(' ')); ok('客方還原後的位置、血量、掩體一致', !off, `不一致 ${off}`); ok('快照夠精簡（最大 < 2 KB）', size < 2048, `${size} 位元組`);
}
{
  const m = createMatch(MAPS.lotus, ['kangshen', 'faker']), s = () => wire(packState(m, 5)), bads = [x => { x.f.pop(); }, x => { x.f[0][3] = null; }, x => { x.f[0].pop(); }, x => { x.f[0][8] = 99; }, x => { x.o = Array(500).fill([1, 0, 0, 0, 0, 0, 0, 0, 0]); }, x => { x.o = [[1, 7, 0, 0, 0, 0, 0, 0, 0]]; }, x => { x.d = 'x'; }, x => { x.c = ['<b>']; }];
  ok('拒收被竄改的快照', validState(s(), m) && bads.every(f => { const x = s(); f(x); return !validState(x, m); }));
  const ev = readEvents(wire([...packEvents([{ type: 'hurt', f: 1, by: 0, amount: 12.34567, pos: { x: 1, y: 2, z: 3 } }]), { type: 'evil', f: 0 }, { type: 'hurt', f: 9 }, { type: 'taunt', f: 0, text: '<img src=x>' }]), 2);
  ok('事件只放行已知種類並清理字串', ev.length === 2 && ev[0].amount === 12.346 && ev[1].text === '' && readEvents('x', 2).length === 0);
}
console.log(bad ? `有 ${bad} 項失敗` : '全部通過'); process.exitCode = bad ? 1 : 0;
