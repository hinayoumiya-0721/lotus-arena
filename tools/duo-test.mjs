// 2v2 規則、同隊互動與兩人連招檢查：node tools/duo-test.mjs（可加 rules、combo 或 play 只跑其中一段，三段能同時跑）
import { readFileSync } from 'node:fs';
import { createMatch, emptyIntent, DT } from '../src/sim.js';
import { createAI } from '../src/ai.js';
import { createSeries, duoLayout, DUO, DUO_SPAWNS } from '../src/rules.js';
const load = n => JSON.parse(readFileSync(new URL(`../src/${n}.json`, import.meta.url)));
const MAPS = { lotus: load('layout'), shinjuku: load('layout-shinjuku'), sand_citadel: load('layout-sand'), emerald_rift: load('layout-rift'), tokyo_dome_live: load('layout-dome') };
const IDS = ['nailong', 'kangshen', 'jiyue', 'niko', 'faker', 'slash_fighter', 'donk', 'arcane_mage', 'iron_warrior', 'melody_support', 'defense_dragon'];
const part = process.argv[2] || 'all', on = p => part === 'all' || part === p;
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? '通過' : '失敗') + '  ' + n + (x !== '' ? '  ' + x : '')); };
const rng = s => () => ((s = Math.imul(s ^ s >>> 15, 1 | s) + 0x6d2b79f5 | 0), ((s ^ s >>> 14) >>> 0) / 4294967296);
const FLAT = { bounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, killY: -14, cylinders: [], doors: [], boxes: [{ kind: 'floor', x: 0, y: -0.5, z: 0, sx: 80, sy: 1, sz: 80 }],
  spawns: [{ x: -2, y: 0, z: -5, yaw: 0 }, { x: 2, y: 0, z: -5, yaw: 0 }, { x: 0, y: 0, z: 0, yaw: Math.PI }, { x: 0, y: 0, z: 38, yaw: Math.PI }] };
const make = (ids, layout = FLAT) => { const m = createMatch(layout, ids, null, DUO); m.frozen = false; return m; };
const idle = m => m.fighters.map(f => ({ ...emptyIntent(), yaw: f.yaw }));

if (on('rules')) {
  // ── 出生點 ──
  const wrong = [];
  for (const [id, lay] of Object.entries(MAPS)) {
    const m = make(IDS.slice(0, 4), duoLayout(lay, id)), at = m.fighters.map(f => ({ ...f.pos }));
    for (let i = 0; i < 90; i++) m.step(idle(m), DT);
    m.fighters.forEach((f, i) => { if (f.dead || !f.onGround || Math.hypot(f.pos.x - at[i].x, f.pos.z - at[i].z) > 0.15 || Math.abs(f.pos.y - at[i].y) > 0.1 || f.hp !== f.maxHp) wrong.push(`${id}#${i}`); });
  }
  ok('五張地圖的出生點都站得住、不卡牆、不重疊', !wrong.length && Object.keys(DUO_SPAWNS).length === 5, wrong.join(' '));

  // ── 勝負 ──
  const m = make(['niko', 'faker', 'donk', 'jiyue']), [a, b, c, d] = m.fighters;
  ok('foesOf 只有對手、最近的對手不會是隊友', m.foesOf(a).join() === [c, d].join() && [a, b].every(f => [c, d].includes(m.other(f))) && [c, d].every(f => [a, b].includes(m.other(f))));
  m.hurt(c, 999, a, 'ak'); const one = !m.over && c.dead; for (let i = 0; i < 600; i++) m.step(idle(m), DT);
  ok('倒下一人還沒結束，也不會復活', one && !m.over && c.dead); m.hurt(b, 999, d, 'punch'); const two = !m.over;
  m.hurt(d, 999, a, 'ak'); ok('對方兩人都倒下才拿下這回合', two && m.over && m.winner === 0 && m.loser === 3 && a.kills === 2);
  const s = createSeries(4, 2), first = s.finish(m); s.next(); ok('同隊一起得分', !first && s.score.join() === '1,1,0,0');
  m.resetRound(); ok('新回合四人都站回來', !m.over && m.loser === -1 && m.fighters.every(f => !f.dead && f.hp === f.maxHp && f.lives === 1)); m.frozen = false;
  m.hurt(a, 999, c, 'spray'); m.hurt(b, 999, c, 'spray'); ok('隊友也倒下就輸掉這回合', m.over && m.ally(m.fighters[m.winner], c)); s.finish(m); s.next();
  m.resetRound(); m.frozen = false; m.hurt(a, 999, c, 'spray'); m.hurt(c, 999, b, 'bolt'); m.hurt(d, 999, b, 'bolt'); ok('自己倒下但隊友收掉兩人，仍算我方贏', m.over && m.winner === 1 && s.finish(m) && s.score.join() === '2,2,1,1');
  const fall = make(['niko', 'faker', 'donk', 'jiyue'], { ...FLAT, spawns: FLAT.spawns.map((p, i) => i > 1 ? { ...p, x: 60 } : p) }); for (let i = 0; i < 400 && !fall.over; i++) fall.step(idle(fall), DT);
  ok('對手兩人掉下懸崖也會結束', fall.over && fall.ally(fall.fighters[fall.winner], fall.fighters[0]) && fall.reason === 'fall');

  // ── 不誤傷隊友：隊友站在兩人正中間，所有招式輪流放 ──
  const hits = [], blinds = [];
  for (const id of IDS) for (const key of ['primary', 'secondary', 'shift', 'e', 'g', 'f']) {
    const q = make([id, 'niko', 'donk', 'faker'], { ...FLAT, spawns: [{ x: 0, y: 0, z: -4, yaw: 0 }, { x: 0, y: 0, z: -2.2, yaw: Math.PI }, { x: 0, y: 0, z: 0, yaw: Math.PI }, FLAT.spawns[3]] });
    for (let i = 0; i < 300; i++) { const it = idle(q); const hold = i < 110, p = i === 5; Object.assign(it[0], { primary: key === 'primary' && hold && i >= 5, primaryPressed: key === 'primary' && i % 30 === 5, primaryReleased: key === 'primary' && i === 110, secondary: key === 'secondary' && hold, secondaryPressed: key === 'secondary' && p, [`${key}Pressed`]: p || (key === 'primary' && i % 30 === 5) }); q.step(it, DT);
      for (const e of q.drain()) { if (e.type === 'hurt' && e.f === 1 && e.by === 0) hits.push(`${id}:${key}`); if (e.type === 'blinded' && e.f === 1) blinds.push(`${id}:${key}`); } }
  }
  ok('所有角色的招式都不會傷到或閃到隊友', !hits.length && !blinds.length, [...new Set([...hits, ...blinds])].join(' '));
  const g = make(['niko', 'faker', 'donk', 'jiyue'], { ...FLAT, spawns: [{ x: 0, y: 0, z: -6, yaw: 0 }, { x: 0, y: 0, z: -3, yaw: 0 }, { x: 0, y: 0, z: 0, yaw: Math.PI }, FLAT.spawns[3]] });
  for (let i = 0; i < 60; i++) { const it = idle(g); Object.assign(it[0], { primary: true, primaryPressed: i === 0, pitch: Math.atan2(-0.45, 6) }); g.step(it, DT); } ok('子彈會穿過隊友打到後面的對手', g.fighters[1].hp === g.fighters[1].maxHp && g.fighters[2].hp < g.fighters[2].maxHp);
  const r = make(['niko', 'faker', 'donk', 'jiyue'], duoLayout(MAPS.emerald_rift, 'emerald_rift')), br = MAPS.emerald_rift.brushes[0], put = f => { f.pos.x = (br.x0 + br.x1) / 2; f.pos.z = (br.z0 + br.z1) / 2; };
  put(r.fighters[1]); for (let i = 0; i < 5; i++) r.step(idle(r), DT); ok('草叢裡的隊友看得到，對手看不到', !r.hidden(r.fighters[0], r.fighters[1]) && r.hidden(r.fighters[2], r.fighters[1]));
}

if (on('combo')) {
  // ── 兩人連招：控場接傷害 ──
  const lock = (m, f) => { let n = 0; while (f.state === 'stun' && n < 600) { m.step(idle(m), DT); n++; } return n * DT; }, stunned = (first, second, at) => {
    const m = make(['faker', 'jiyue', 'iron_warrior', 'niko']), [a, b, c] = m.fighters; m.hurt(c, 10, a, 'wall', { x: 0, z: 0, y: 0, stun: first }); for (let i = 0; i < Math.round(at / DT); i++) m.step(idle(m), DT); if (second !== null) m.hurt(c, 10, b, 'punch', { x: 0, z: 0, y: 0, stun: second }); return at + lock(m, c); };
  const solo = stunned(0.6, null, 0), weak = stunned(0.6, 0.1, 0.1), strong = stunned(0.6, 0.6, 0.3);
  ok('隊友的輕擊不會縮短你的暈眩', weak >= solo - 0.03, `單人 ${solo.toFixed(2)} 秒，隊友補一下後 ${weak.toFixed(2)} 秒`);
  ok('隊友接上第二個控場會延長暈眩', strong > solo + 0.2, `${strong.toFixed(2)} 秒`);
  { const m = make(['faker', 'jiyue', 'iron_warrior', 'niko']), [a, b, c] = m.fighters, hp = c.hp; m.hurt(c, 20, a, 'wall', { x: 0, z: 6, y: 5, stun: 0.6 }); const up = c.vel.y; for (let i = 0; i < 12; i++) m.step(idle(m), DT); const air = !c.onGround; m.hurt(c, 15, b, 'punch', { x: 0, z: 2, y: 0, stun: 0.1 });
    ok('打飛後在空中接傷害：兩人傷害都算', up > 0 && air && Math.abs(hp - c.hp - 35) <= 1 && Math.round(a.dealt) === 20 && Math.round(b.dealt) === 15, `扣 ${hp - c.hp}`);
    m.hurt(c, 999, b, 'punch'); ok('收尾的人拿到擊殺', b.kills === 1 && a.kills === 0); }
  { const m = make(['faker', 'jiyue', 'iron_warrior', 'niko']), [a, b, c] = m.fighters, hp = c.hp; m.hurt(c, 12, a, 'bolt'); m.hurt(c, 9, b, 'orb'); ok('同一瞬間兩人命中都算傷害', Math.abs(hp - c.hp - 21) <= 1); }
  { const m = make(['faker', 'jiyue', 'iron_warrior', 'niko']), [a, b, c] = m.fighters; let run = 0, max = 0; for (let i = 0; i < 1800; i++) { if (i % 15 === 0) m.hurt(c, 0.01, i % 30 ? a : b, 'wall', { x: 0, z: 0, y: 0, stun: 0.6 }); m.step(idle(m), DT); c.hp = c.maxHp; run = c.state === 'stun' ? run + DT : 0; max = Math.max(max, run); } ok('兩人不停輪流控場也不會永遠動不了', max < 2.2, `最長 ${max.toFixed(1)} 秒`); }

  // ── 36 組雙人組合實際出招打同一個目標（會走動、不還手）──
  const rows = []; let nan = 0, friendly = 0;
  const fight = (a, b, seed) => {
    const m = make([a, b || 'niko', 'iron_warrior', 'niko']), r = rng(seed), t = m.fighters[2]; m.fighters[3].dead = true; m.fighters[3].lives = 1; m.fighters[3].gone = true; if (!b) { m.fighters[1].dead = m.fighters[1].gone = true; }
    const ai = [0, 1].map(i => createAI(m, i, 'hard', r)); let dmg = 0, run = 0, max = 0, sum = 0, assist = 0, last = -1; t.maxHp = t.hp = 1e5;
    for (let i = 0; i < 12 / DT; i++) { const it = idle(m); it[0] = ai[0].think(DT); if (b) it[1] = ai[1].think(DT); Object.assign(it[2], { mx: Math.floor(i / 80) % 2 ? 1 : -1 }); const was = t.state === 'stun'; m.step(it, DT);
      for (const e of m.drain()) if (e.type === 'hurt') { if (e.f < 2 && e.by < 2) friendly++; if (e.f === 2) { dmg += e.amount; if (was && last >= 0 && last !== e.by) assist++; if (was || t.state === 'stun') last = e.by; } }
      run = t.state === 'stun' ? run + DT : 0; if (!run) last = -1; if (run) sum += DT; max = Math.max(max, run); for (const f of m.fighters) if (!Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.hp)) nan++; }
    return { dmg, max, sum: sum / 12, assist };
  };
  const single = Object.fromEntries(IDS.map(id => [id, (fight(id, null, 3).dmg + fight(id, null, 4).dmg) / 2]));
  for (let i = 0; i < IDS.length; i++) for (let j = i + 1; j < IDS.length; j++) { const q = [fight(IDS[i], IDS[j], 3), fight(IDS[j], IDS[i], 4)], avg = k => (q[0][k] + q[1][k]) / 2; rows.push({ p: `${IDS[i]}+${IDS[j]}`, k: avg('dmg') / (single[IDS[i]] + single[IDS[j]]), max: Math.max(q[0].max, q[1].max), sum: avg('sum'), assist: q[0].assist + q[1].assist }); }
  ok('36 組雙人組合沒有錯誤、沒有誤傷', !nan && !friendly, `NaN ${nan} 誤傷 ${friendly}`);
  const lo = rows.reduce((a, b) => a.k < b.k ? a : b), hold = rows.reduce((a, b) => a.max > b.max ? a : b), busy = rows.reduce((a, b) => a.sum > b.sum ? a : b);
  ok('兩人一起打不會互相礙事', lo.k > 0.6, `最低是單打相加的 ${(lo.k * 100).toFixed(0)}%（${lo.p}），平均 ${(rows.reduce((n, r) => n + r.k, 0) / rows.length * 100).toFixed(0)}%`);
  ok('單次連續暈眩 2.2 秒內、整體不超過一半時間', hold.max < 2.2 && busy.sum < 0.5, `最長 ${hold.max.toFixed(2)} 秒（${hold.p}），最高占比 ${(busy.sum * 100).toFixed(0)}%（${busy.p}）`);
  console.log(`      暈眩中由隊友接上傷害 ${rows.reduce((n, r) => n + r.assist, 0)} 次，${rows.filter(r => r.assist).length}／36 組有出現`);
}

if (on('play')) {
  // ── 電腦對打：每張地圖輪一遍角色 ──
  let nan = 0, open = 0, hurtPal = 0, wrong = 0, sum = 0, n = 0, focus = 0, left = 0;
  for (const [id, lay] of Object.entries(MAPS)) for (let k = 0; k < 6; k++) {
    const ids = [0, 2, 4, 7].map(q => IDS[(k + q) % IDS.length]), m = make(ids, duoLayout(lay, id)), r = rng(k + 11), ai = ids.map((_, i) => createAI(m, i, 'normal', r));
    while (!m.over && m.time < 900) { m.step(ai.map(a => a.think(DT)), DT); for (const e of m.drain()) if (e.type === 'hurt' && e.by !== e.f && m.ally(m.fighters[e.by], m.fighters[e.f])) hurtPal++; for (const f of m.fighters) if (!Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.hp)) nan++; }
    if (!m.over) { open++; continue; } sum += m.time; n++; if (m.winner < 2) left++;
    const w = m.fighters[m.winner]; if (w.dead || m.fighters.some(f => !m.ally(f, w) && !f.dead)) wrong++;
  }
  ok('24 場 2v2 都能分出勝負、沒有誤傷', !nan && !open && !hurtPal && !wrong, `NaN ${nan} 未結束 ${open} 誤傷 ${hurtPal} 勝者不符 ${wrong}；平均 ${(sum / n).toFixed(0)} 秒，左隊 ${left} 勝右隊 ${n - left} 勝`);
}
console.log(bad ? `${bad} 項失敗` : '全部通過'); process.exit(bad ? 1 : 0);
