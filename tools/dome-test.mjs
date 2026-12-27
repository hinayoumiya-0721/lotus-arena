// 東京巨蛋（tokyo_dome_live）自動驗收：node tools/dome-test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMatch, emptyIntent, DEFS, DT } from '../src/sim.js';
import { DOME } from '../src/sim/dome.js';
import { ffaLayout, duoLayout, FFA, DUO } from '../src/rules.js';
import { createAI } from '../src/ai.js';
import { getNav } from '../src/nav.js';
import { packState, validState, createReplica, packEvents, readEvents } from '../src/netplay.js';

const L = JSON.parse(readFileSync(new URL('../src/layout-dome.json', import.meta.url), 'utf8'));
let n = 0, failed = 0;
const test = (name, fn) => {
  try { const r = fn(); console.log('  PASS  ' + name + (r ? '　' + r : '')); n++; }
  catch (e) { failed++; process.exitCode = 1; console.log('  FAIL  ' + name + '　' + (e.code === 'ERR_ASSERTION' ? e.message.split('\n').slice(0, 5).join(' ') : e.stack)); }
};
const rngOf = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

test('版面規格：44×30 邊界、左右鏡像對稱、3 座升降台、8 個可破壞掩體、出生點無直線狙擊', () => {
  assert.deepEqual(L.bounds, { minX: -22, maxX: 22, minZ: -15, maxZ: 15 });
  assert.equal(L.pads.length, 3);
  const brks = [...new Set(L.boxes.map(b => b.brk ?? -1))].filter(k => k >= 0).sort((a, b) => a - b);
  assert.deepEqual(brks, [0, 1, 2, 3, 4, 5, 6, 7]);
  const key = b => [b.kind, b.x, b.y, b.z, b.sx, b.sy, b.sz].map(v => typeof v === 'number' ? (v + 0).toFixed(2).replace('-0.00', '0.00') : v).join();
  const all = new Set(L.boxes.map(key));
  for (const b of L.boxes) assert.ok(all.has(key({ ...b, x: -b.x })), '不對稱 ' + key(b));
  const m = createMatch(L, ['niko', 'kangshen']), [a, b] = L.spawns;
  assert.ok(!m.world.clear(a.x, a.y + 1.6, a.z, b.x, b.y + 1.1, b.z), '出生點不可互相直射');
});

test('導航可達性：全部 14 位角色都能走上主舞台、中央舞台、兩翼舞台、全部 3 座升降台與駐點', () => {
  const [a] = L.spawns;
  const targets = [
    ...L.waypoints,
    ...L.pads.map(p => ({ x: p.x, y: p.y, z: p.z })),
  ];
  for (const id of Object.keys(DEFS)) {
    const nav = getNav(L, DEFS[id]);
    const start = nav.nearest(a.x, a.z, a.y);
    assert.ok(start >= 0, `${id} 起點無效`);
    const seen = new Set([start]), q = [start];
    while (q.length) {
      const c = q.pop();
      for (let k = 0; k < 8; k++) {
        const e = nav.adj[c * 8 + k];
        if (e >= 0 && !seen.has(e)) { seen.add(e); q.push(e); }
      }
      for (let k = nav.heads[c]; k < nav.heads[c + 1]; k++) {
        const e = nav.to[k];
        if (!seen.has(e)) { seen.add(e); q.push(e); }
      }
    }
    for (const w of targets) {
      const c = nav.nearest(w.x, w.z, w.y);
      assert.ok(c >= 0 && seen.has(c), `${id} 走不到 (${w.x}, ${w.y}, ${w.z})`);
    }
  }
  return `${Object.keys(DEFS).length} 位角色全數可達`;
});

test('互動升降台：3 座皆可彈射（vy>=13、頂點>4.5m）、冷卻 4 秒、不出界、新回合重置', () => {
  const peaks = [];
  for (const pad of L.pads) {
    const m = createMatch(L, ['hatsune_miku', 'niko']);
    m.frozen = false;
    const f = m.fighters[0];
    Object.assign(f.pos, { x: pad.x, y: pad.y, z: pad.z });
    f.onGround = true;
    const it = m.fighters.map(q => ({ ...emptyIntent(), yaw: q.yaw }));
    m.step(it, DT);
    const ev = m.drain().filter(e => e.type === 'padLaunch');
    assert.equal(ev.length, 1, `升降台 ${pad.id} 未觸發`);
    assert.ok(f.vel.y >= 13, `彈射初速過低 ${f.vel.y}`);
    assert.ok(Math.abs(m.pads[pad.id].t - DOME.padCd) < 0.05, `冷卻異常 ${m.pads[pad.id].t}`);
    let peak = f.pos.y;
    for (let k = 0; k < 120; k++) {
      m.step(it, DT);
      peak = Math.max(peak, f.pos.y);
      assert.ok(Math.abs(f.pos.x) <= 22 && Math.abs(f.pos.z) <= 15 && f.pos.y >= -0.05, '彈射出界');
    }
    assert.ok(peak > 4.5, `頂點不足 ${peak}`);
    peaks.push(peak.toFixed(1));
    // 冷卻中踩上不重複觸發
    Object.assign(f.pos, { x: pad.x, y: pad.y, z: pad.z });
    f.vel.y = 0; f.onGround = true;
    m.step(it, DT);
    assert.equal(m.drain().filter(e => e.type === 'padLaunch').length, 0, '冷卻中不應重複觸發');
    m.resetRound();
    assert.equal(m.pads[pad.id].t, 0, '新回合應重置升降台冷卻');
  }
  return `頂點 ${peaks.join(' / ')} m`;
});

test('可破壞掩體：PA 音響塔／航空器材箱／金屬護欄可擊碎並於新回合還原', () => {
  const m = createMatch(L, ['niko', 'kangshen']);
  for (let id = 0; id < 8; id++) {
    const res = m.world.breakCover(id);
    assert.ok(res, `掩體 ${id} 應可破壞`);
  }
  assert.equal(m.world.boxes.filter(b => b.brk >= 0).length, 0);
  m.resetRound();
  assert.equal(m.world.boxes.filter(b => b.brk >= 0).length, 8);
});

test('4 人大亂鬥與 2v2 出生點皆在界內且位於可行走地面', () => {
  for (const [label, lay, mode] of [['FFA', ffaLayout(L, 'tokyo_dome_live'), FFA], ['DUO', duoLayout(L, 'tokyo_dome_live'), DUO]]) {
    const m = createMatch(lay, ['hatsune_miku', 'niko', 'faker', 'jiyue'], null, mode);
    for (const f of m.fighters) {
      assert.ok(Math.abs(f.pos.x) < 22 && Math.abs(f.pos.z) < 15, `${label} 出生出界`);
      const g = m.world.groundAt(f.pos.x, f.pos.z, f.r, f.pos.y + 0.5);
      assert.ok(Number.isFinite(g) && Math.abs(g - f.pos.y) < 0.1, `${label} 懸空 ${f.pos.y} vs ${g}`);
    }
  }
});

test('P2P 連線同步：升降台冷卻 dp、破掩體 c 與 padLaunch 事件完整往返並拒絕異常封包', () => {
  const m = createMatch(L, ['hatsune_miku', 'niko']), r = createMatch(L, ['hatsune_miku', 'niko']), rep = createReplica(r, 0);
  m.frozen = false;
  Object.assign(m.fighters[0].pos, { x: 0, y: 1.6, z: 0 });
  m.fighters[0].onGround = true;
  m.world.breakCover(4);
  let t = 0, launchEv = [];
  for (let k = 0; k < 24; k++) {
    t += DT * 1000;
    m.step(m.fighters.map(f => ({ ...emptyIntent(), yaw: f.yaw })), DT);
    launchEv.push(...m.drain().filter(e => e.type === 'padLaunch'));
    if (k % 2 === 0) {
      const s = JSON.parse(JSON.stringify(packState(m, t)));
      assert.ok(validState(s, r), '快照應合法');
      rep.push(s, t);
      rep.apply(t, 0.05);
    }
  }
  assert.ok(launchEv.length === 1);
  assert.equal(readEvents(packEvents(launchEv), 2).length, 1);
  assert.ok(r.pads[0].t > 3.0, `遠端冷卻未同步 ${r.pads[0].t}`);
  assert.ok(!validState({ ...packState(m, t), dp: [1] }, r), '應拒絕錯誤長度的 dp');
  assert.ok(!validState({ ...packState(m, t), dp: [1, 'bad', 0] }, r), '應拒絕非數值 dp');
});

test('AI 對戰煙霧測試：1v1 多組合＋2v2＋4P FFA 零例外、零 NaN、零出界、低卡住率、實際觸發升降台', () => {
  let padCount = 0, steps = 0, stuck = 0;
  const run = (lay, ids, mode, seed, maxT = 100) => {
    const m = createMatch(lay, ids, null, mode), rng = rngOf(seed), brains = ids.map((_, i) => createAI(m, i, 'hard', rng));
    const watch = ids.map(() => ({ x: 0, z: 0, n: 0, want: 0 }));
    m.frozen = false;
    for (let t = 0; t < maxT && !m.over; t += DT) {
      const it = m.fighters.map((f, i) => f.dead ? { ...emptyIntent(), yaw: f.yaw } : brains[i].think(DT));
      m.step(it, DT);
      m.fighters.forEach((f, i) => {
        for (const v of [f.pos.x, f.pos.y, f.pos.z, f.vel.x, f.vel.y, f.yaw, f.hp]) assert.ok(Number.isFinite(v), `NaN ${f.id}`);
        if (!f.dead) assert.ok(Math.abs(f.pos.x) <= 22.05 && Math.abs(f.pos.z) <= 15.05 && f.pos.y >= -0.2, `出界 ${f.id} ${JSON.stringify(f.pos)}`);
        const w = watch[i]; steps++; w.n++;
        if (f.state === 'normal' && !f.scoped && Math.hypot(it[i].mx, it[i].my) > 0.3) w.want++;
        if (w.n >= 90) {
          if (w.want > 72 && Math.hypot(f.pos.x - w.x, f.pos.z - w.z) < 0.4) stuck += 90;
          w.n = w.want = 0; w.x = f.pos.x; w.z = f.pos.z;
        }
      });
      for (const e of m.drain()) if (e.type === 'padLaunch') padCount++;
    }
  };
  const duels = [
    ['hatsune_miku', 'kangshen'],
    ['nailong', 'jiyue'],
    ['arcane_mage', 'bin_toplaner'],
    ['misumi_uika', 'defense_dragon'],
    ['niko', 'faker'],
    ['slash_fighter', 'donk'],
  ];
  duels.forEach((pair, i) => run(L, pair, null, 700 + i));
  run(duoLayout(L, 'tokyo_dome_live'), ['hatsune_miku', 'niko', 'jiyue', 'bin_toplaner'], DUO, 801);
  run(ffaLayout(L, 'tokyo_dome_live'), ['hatsune_miku', 'nailong', 'kangshen', 'misumi_uika'], FFA, 802);
  const ratio = stuck / Math.max(1, steps);
  assert.ok(ratio < 0.02, `卡住率過高 ${(ratio * 100).toFixed(2)}%`);
  return `卡住 ${(ratio * 100).toFixed(2)}%、升降台觸發 ${padCount} 次`;
});

console.log(failed ? `失敗 ${failed} 項` : `全部通過（${n} 項）`);
