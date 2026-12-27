// Dust2（sand_citadel）的規則檢查：node tools/sand-test.mjs（可加 rules 或 play 只跑一半，兩半能同時跑）
import { readFileSync } from 'node:fs';
import { createMatch, emptyIntent, DEFS, DT } from '../src/sim.js';
import { getNav, createSearch, navOptions } from '../src/nav.js';
import { createAI } from '../src/ai.js';
import { ffaLayout, FFA } from '../src/rules.js';
import { packEvents, readEvents } from '../src/netplay.js';
const L = JSON.parse(readFileSync(new URL('../src/layout-sand.json', import.meta.url))), IDS = Object.keys(DEFS), part = process.argv[2] || 'all';
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? '通過' : '失敗') + '  ' + n + (x !== '' ? '  ' + x : '')); };
const rng = s => { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// a 在門西、b 在門東；open：拿掉木門當對照
function mk(a, b, { open = false, x = 3, z = 6.3, boxes = L.boxes } = {}) {
  const m = createMatch({ ...L, boxes: open ? boxes.filter(q => q.kind !== 'gate') : boxes }, [a, b]); m.frozen = false; m.ev = [];
  const [f, e] = m.fighters; Object.assign(f.pos, { x: -x, y: 0, z }); Object.assign(e.pos, { x, y: 0, z }); f.yaw = Math.PI / 2; e.yaw = -Math.PI / 2;
  const aim = { yaw: Math.PI / 2, pitch: Math.atan2(1.15 - f.def.eye, 2 * x) };
  m.run = (n, it = {}) => { for (let i = 0; i < n; i++) { m.step([{ ...emptyIntent(), ...aim, ...(typeof it === 'function' ? it(i) : it) }, { ...emptyIntent(), yaw: -Math.PI / 2 }], DT); m.ev.push(...m.drain()); } return m; };
  m.first = k => m.ev.find(q => q.type === 'hurt' && q.kind === k)?.amount ?? 0; m.has = k => m.ev.filter(q => q.type === k); return m;
}
if (part !== 'play') {
  const SHOTS = {      // 角色、傷害種類、操作
    'NiKo AK': ['niko', 'ak', { primary: true }, 20], 'NiKo 沙鷹': ['niko', 'deagle', i => ({ slot: i === 0 ? 2 : 0, primaryPressed: i === 40 }), 60],
    '康神 大狙': ['kangshen', 'shot', i => ({ primary: i < 60, primaryPressed: i === 0, primaryReleased: i === 60 }), 70], '康神 手槍': ['kangshen', 'pistol', i => ({ slot: i === 0 ? 2 : 0, primaryPressed: i === 40 }), 60],
    '宿儺 解': ['slash_fighter', 'slash', i => ({ primaryPressed: i === 0 }), 40], 'Faker 脈衝': ['faker', 'bolt', i => ({ primaryPressed: i === 0 }), 40], '五條悟 赫': ['jiyue', 'orb', i => ({ slot: 1 }), 50], '五條悟 茈': ['jiyue', 'beam', i => ({ slot: i === 0 ? 4 : 0 }), 100], '奧術法師 飛彈': ['arcane_mage', 'mbolt', i => ({ primaryPressed: i === 0 }), 60], '旋律歌者 音律彈': ['melody_support', 'note', i => ({ primaryPressed: i === 0 }), 60], '防禦龍 吐字': ['defense_dragon', 'token', i => ({ primaryPressed: i === 0 }), 60], '初音未來 甩蔥': ['hatsune_miku', 'leek', i => ({ primaryPressed: i === 0 }), 60],
  };
  for (const [n, [id, kind, it, t]] of Object.entries(SHOTS)) { if (!DEFS[id]) continue; const a = mk(id, 'niko', { open: true }).run(t, it).first(kind), g = mk(id, 'niko').run(t, it), b = g.first(kind); ok(`穿射 ${n}：門後傷害 65%、有木屑事件`, a > 0 && Math.abs(b - a * 0.65) <= 1 && g.has('gate').length > 0 && g.ev.find(q => q.type === 'hurt').through === true, `無門 ${a}、隔門 ${b}（${(b / a * 100).toFixed(0)}%）`); }
  { const m = mk('niko', 'kangshen', { x: 2 }); m.run(200, { my: 1 }); ok('人走不過木門', m.fighters[0].pos.x < -0.4, m.fighters[0].pos.x.toFixed(2)); const s = mk('faker', 'kangshen', { x: 2, z: 7.5 }); s.run(200, { my: 1 }); ok('窄縫只能看不能過', s.fighters[0].pos.x < -0.3 && s.world.clear(-3, 1.6, 7.5, 3, 1.2, 7.5) && !s.world.clear(-3, 1.6, 6.3, 3, 1.2, 6.3), s.fighters[0].pos.x.toFixed(2)); }
  { const m = mk('kangshen', 'niko', { x: 3 }); m.run(1, { gPressed: true }); m.run(90); ok('木門擋住閃光彈的致盲', !m.has('blinded').some(e => e.f === 1)); }
  // 木箱：各種攻擊都打得壞，新回合還原
  const crate = L.boxes.find(q => q.brk === 0), at = (id, it, n) => { const m = createMatch(L, [id, 'niko']); m.frozen = false; const f = m.fighters[0]; f.pos.x = crate.x; f.pos.z = crate.z - 2.6; m.fighters[1].pos.x = 18; const ev = []; for (let i = 0; i < n; i++) { m.step([{ ...emptyIntent(), yaw: 0, pitch: Math.atan2(0.7 - f.def.eye, 2), ...(typeof it === 'function' ? it(i) : it) }, emptyIntent()], DT); ev.push(...m.drain()); } return ev.some(e => e.type === 'break' && e.id === 0); };
  const how = { nailong: [{ primaryPressed: true }, 60], kangshen: [i => ({ primary: i < 30, primaryPressed: i === 0, primaryReleased: i === 30 }), 50], jiyue: [{ slot: 1 }, 60], niko: [{ primary: true }, 90], faker: [{ primary: true }, 90], slash_fighter: [{ primary: true }, 60], donk: [{ primary: true }, 90], arcane_mage: [{ primary: true }, 140], iron_warrior: [i => ({ primary: true, my: i < 14 ? 1 : 0 }), 90], melody_support: [{ primary: true, primaryPressed: true }, 160], defense_dragon: [{ primary: true, primaryPressed: true }, 200], misumi_uika: [{ ePressed: true }, 90], bin_toplaner: [i => ({ primary: true, my: i < 14 ? 1 : 0 }), 100], hatsune_miku: [{ primary: true, primaryPressed: true }, 120], lao_da: [{ primary: true }, 160], theshy_top: [{ primary: true, my: 0 }, 160] };
  for (const id of IDS) ok(`木箱打得壞：${DEFS[id].name}`, at(id, ...how[id]));
  ok('厚重石箱打不壞', L.boxes.filter(q => q.look === 'crate').every(q => q.brk === undefined) && new Set(L.boxes.map(q => q.brk).filter(q => q >= 0)).size === 3);
  { const m = createMatch(L, ['niko', 'faker']), n = m.world.boxes.length; for (const id of [0, 1, 2]) m.world.breakCover(id); const k = m.world.boxes.length; m.resetRound(); ok('新回合還原三個木箱', k === n - 3 && m.world.boxes.length === n && [0, 1, 2].every(id => m.world.damageCover(id, 1) === null && m.world.damageCover(id, 1))); }
  { const m = createMatch(L, ['niko', 'faker']); m.frozen = false; Object.assign(m.fighters[0].pos, { x: L.bomb.x, y: L.bomb.y, z: L.bomb.z + 1 }); const go = n => { let c = 0; for (let i = 0; i < n; i++) { m.step([{ ...emptyIntent(), fPressed: true }, emptyIntent()], DT); c += m.drain().filter(e => e.type === 'bomb').length; } return c; }; const near = go(120); m.fighters[0].pos.x = -10; m.fighters[0].pos.y = 0; ok('C4：靠近按 F 才會響，而且不會連響', near >= 1 && near <= 2 && go(60) === 0, `2 秒按到底響 ${near} 次`); }
  { const ev = readEvents(JSON.parse(JSON.stringify(packEvents([{ type: 'gate', f: 0, pos: { x: 1, y: 1, z: 1 }, n: { x: 1, y: 0, z: 0 }, out: { x: 1, y: 1, z: 1 }, m: { x: 1, y: 0, z: 0 } }, { type: 'bomb', f: 0, pos: { x: 1, y: 1, z: 1 } }]))), 2); ok('線上：木屑與 C4 事件會同步', ev.length === 2 && ev[0].out.x === 1 && ev[1].type === 'bomb'); }
  // 導航：每個角色都走得到所有駐點；從 Xbox 跳上小道
  for (const id of ['nailong', 'kangshen', 'niko']) {
    const nav = getNav(L, DEFS[id]), s = createSearch(nav), o = navOptions(), P = new Int32Array(900), K = new Uint8Array(900), miss = [];
    for (const from of L.spawns) for (const w of L.waypoints) { const g = nav.nearest(w.x, w.z, w.y, 2); s.begin(nav.nearest(from.x, from.z, 0), g, o); let r; while (!(r = s.run(9999))); if (r < 0 || g < 0 || Math.abs(nav.y[g] - w.y) > 0.2) miss.push(w.role); }
    s.begin(nav.nearest(-8, 0, 0), nav.nearest(-3.2, -3.8, 2.2), o); while (!s.run(9999)); const n = s.extract(nav.nearest(-3.2, -3.8, 2.2), P, K), jumps = [...K.slice(0, n)].filter(k => k === 1).length, xbox = [...P.slice(0, n)].some(i => Math.abs(nav.y[i] - 1.1) < 0.01);
    ok(`${DEFS[id].name}：兩側都走得到所有駐點，並踩 Xbox 跳上小道`, !miss.length && xbox && jumps === 2, `${miss.join()} 跳 ${jumps} 次`);
  }
  ok('開場兩邊看不到彼此', (() => { const m = createMatch(L, ['niko', 'niko']), [a, b] = m.fighters; return !m.world.clear(a.pos.x, 1.6, a.pos.z, b.pos.x, 1.6, b.pos.z); })());
}
if (part !== 'rules') {
  { // 亂跑亂放：不出界、無 NaN、不會掉進場內實體
    let out = 0, nan = 0, s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, B = L.bounds;
    for (const a of IDS) for (const b of IDS) { const m = createMatch(L, [a, b], { noCd: true }); m.frozen = false; const it = [emptyIntent(), emptyIntent()];
      for (let i = 0; i < 1500; i++) { for (const q of it) { if (r() < 0.05) { q.mx = r() * 2 - 1; q.my = r() * 2 - 1; q.yaw = r() * 6.28; q.pitch = r() - 0.5; q.jump = r() < 0.5; } for (const k of ['primaryPressed', 'secondaryPressed', 'shiftPressed', 'ePressed', 'gPressed']) q[k] = r() < 0.03; q.primary = r() < 0.5; }
        m.step(it, DT); m.drain(); for (const f of m.fighters) { if (!Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.vel.y)) nan++; if (f.pos.x < B.minX || f.pos.x > B.maxX || f.pos.z < B.minZ || f.pos.z > B.maxZ || f.pos.y < -0.1 || f.pos.y > 8.5) out++; } } }
    ok(`${IDS.length ** 2} 種組合亂跑亂放：不出界、無 NaN`, !out && !nan, `出界 ${out} NaN ${nan}`); }
  { let nan = 0, stuck = 0, none = 0, sum = 0, n = 0; const T = ffaLayout(L, 'sand_citadel');
    for (let k = 0; k < 21; k++) { const ids = [0, 1, 2, 3].map(i => IDS[(k + i * (1 + k % 2)) % IDS.length]); if (new Set(ids).size < 4) continue; const m = createMatch(T, ids, null, FFA), r = rng(k + 1), ai = ids.map((_, i) => createAI(m, i, 'normal', r)), fresh = f => ({ x0: f.pos.x, x1: f.pos.x, z0: f.pos.z, z1: f.pos.z, want: 0 }), w = m.fighters.map(fresh); m.frozen = false; let step = 0;
      while (!m.over && m.time < 300) { const its = ai.map(a => a.think(DT)); m.step(its, DT); m.drain(); step++; m.fighters.forEach((f, i) => { if (!Number.isFinite(f.pos.x + f.hp)) nan++; if (!f.dead && f.state === 'normal' && !f.scoped && Math.hypot(its[i].mx, its[i].my) > 0.3) w[i].want++; const q = w[i]; q.x0 = Math.min(q.x0, f.pos.x); q.x1 = Math.max(q.x1, f.pos.x); q.z0 = Math.min(q.z0, f.pos.z); q.z1 = Math.max(q.z1, f.pos.z); if (step % 180 === 0) { if (q.want > 150 && Math.hypot(q.x1 - q.x0, q.z1 - q.z0) < 1) stuck++; w[i] = fresh(f); } }); }      // 3 秒內一直想走，活動範圍卻不到 1 公尺
      if (!m.over) none++; sum += m.time; n++; }
    ok('四人大亂鬥都能分出勝負、沒有人卡住', !nan && !none && stuck <= 1, `${n} 場，平均 ${(sum / n).toFixed(0)} 秒，卡住 3 秒 ${stuck} 次`); }
}
console.log(bad ? `有 ${bad} 項失敗` : '全部通過'); process.exitCode = bad ? 1 : 0;
