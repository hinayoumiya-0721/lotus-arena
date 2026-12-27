// 擴充角色與新宿地圖的規則檢查：node tools/combat-test2.mjs
import { readFileSync } from 'node:fs';
import { createMatch, emptyIntent, DT, DEFS } from '../src/sim.js';
import { TRAINING_LAYOUT } from '../src/training.js';
const L = JSON.parse(readFileSync(new URL('../src/layout-shinjuku.json', import.meta.url)));
const flat = { bounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, killY: -14, boxes: [{ kind: 'floor', x: 0, y: -0.5, z: 0, sx: 80, sy: 1, sz: 80 }], cylinders: [], doors: [], spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 0, y: 0, z: 10, yaw: Math.PI }] };
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? '通過' : '失敗') + '  ' + n + (x !== '' ? '  ' + x : '')); };
const mk = (a, b, d = 10, extra = []) => {
  const m = createMatch({ ...flat, boxes: [...flat.boxes, ...extra], spawns: [flat.spawns[0], { x: 0, y: 0, z: d, yaw: Math.PI }] }, [a, b]); m.frozen = false; m.ev = [];
  m.run = (n, x = {}, y = {}) => { for (let i = 0; i < n; i++) { const e = { ...emptyIntent(), yaw: 0, ...(typeof x === 'function' ? x(i) : x) }; m.step([e, { ...emptyIntent(), yaw: Math.PI, ...y }], DT); m.ev.push(...m.drain()); } };
  m.has = t => m.ev.filter(e => e.type === t); return m;
};
const pitch = (eye, y, d) => Math.atan2(y - eye, d);
{ const m = mk('jiyue', 'kangshen'); m.run(1, { primaryPressed: true, pitch: -0.05 }); m.run(60, { pitch: -0.05 }); const f = m.fighters[1]; ok('斥力衝擊命中扣血並擊退', f.hp === 100 - DEFS.jiyue.orb.damage && f.pos.z > 11, `hp ${f.hp} z ${f.pos.z.toFixed(1)}`); ok('飛行球會消失', !m.orbs.length); }
{ const m = mk('niko', 'jiyue'); m.run(1, {}, { shiftPressed: true, mx: 1 }); m.run(12); const f = m.fighters[1]; ok('閃現位移 3.5–6.5 m 並有護盾', Math.hypot(f.pos.x, f.pos.z - 10) > 3.5 && Math.hypot(f.pos.x, f.pos.z - 10) < 6.5 && f.shield > 0.8, Math.hypot(f.pos.x, f.pos.z - 10).toFixed(2));
  const aim = () => ({ yaw: Math.atan2(f.pos.x, f.pos.z), pitch: pitch(1.68, 1.2, Math.hypot(f.pos.x, f.pos.z)) }); m.run(1, { ...aim(), primaryPressed: true }); ok('護盾擋下 AK', f.hp === 100 && m.has('blocked').length === 1); m.run(66, aim()); ok('護盾約 1 秒後消失', f.shield === 0); m.run(1, { ...aim(), primaryPressed: true }); ok('護盾消失後會受傷', f.hp < 100, f.hp); }
{ const m = mk('nailong', 'jiyue', 5); m.fighters[1].shield = 1; m.run(40, i => ({ primaryPressed: i === 0 })); ok('奶蛙衝撞被護盾彈開', m.fighters[1].hp === 100 && m.has('blocked').length === 1 && m.fighters[0].pos.z < 4, m.fighters[0].pos.z.toFixed(1)); }
{ const m = mk('jiyue', 'niko', 9); m.run(1, { ePressed: true, pitch: -0.05 }); m.run(40, { pitch: -0.05 }); ok('過載結界：硬直並減速', m.fighters[1].slow > 1.5 && m.has('tideHit').length === 1); m.run(70, { pitch: -0.05 }); ok('坍縮波命中', m.fighters[1].hp === 100 - DEFS.jiyue.tide.damage, m.fighters[1].hp); }
{ const m = mk('jiyue', 'kangshen', 1.6); m.run(1, { primaryPressed: true }); const h1 = 100 - m.fighters[1].hp; m.fighters[0].hp = 50; m.fighters[1].pos.z = m.fighters[0].pos.z + 1.6; m.run(27); m.fighters[1].pos.z = m.fighters[0].pos.z + 1.6; m.run(1, { primaryPressed: true }); ok('近身改用拳擊，抓準時機重擊並回血', h1 === 9 && m.has('punch')[1]?.crit === true && 100 - m.fighters[1].hp === 31 && Math.floor(m.fighters[0].hp) === 54, `${h1} ${100 - m.fighters[1].hp} ${m.fighters[0].hp}`); }
{ const m = mk('jiyue', 'nailong', 1.6); m.run(1, { primaryPressed: true }); m.fighters[1].pos.z = 1.6; m.run(45); m.fighters[1].pos.z = 1.6; m.run(1, { primaryPressed: true }); ok('太慢出拳不算重擊', m.has('punch')[1]?.crit === false); }
{ const m = mk('jiyue', 'kangshen', 9); const p = pitch(1.66, 1, 6); m.fighters[1].pos.x = 3; m.run(1, { gPressed: true, pitch: -0.27 }); m.run(90); const w = m.has('well')[0], f = m.fighters[1]; ok('引力點把對手拉近並在結束時造成傷害', Math.hypot(f.pos.x - w.pos.x, f.pos.z - w.pos.z) < 1 && f.hp === 100 - DEFS.jiyue.well.damage && !m.wells.length, `${Math.hypot(f.pos.x - w.pos.x, f.pos.z - w.pos.z).toFixed(2)} ${f.hp}`); }
{
  for (const [n, g] of [['提早 0.1 秒', 19], ['剛好', 26], ['晚 0.15 秒', 34]]) { const m = mk('jiyue', 'kangshen', 1.6); m.run(1, { primaryPressed: true }); m.run(g); m.run(1, { primaryPressed: true }); m.run(26 - g > 0 ? 26 - g : 0); const c1 = m.has('punch')[1]?.crit; const from = m.has('punch').length; m.run(g); m.run(1, { primaryPressed: true }); m.run(12); const p = m.has('punch'); ok('三拳連招不靠走位也接得上：' + n, c1 && p[from]?.crit && p[from]?.end && m.fighters[1].hp <= 40, m.fighters[1].hp); } }
{ const m = mk('jiyue', 'kangshen', 1.6); m.run(120, i => ({ primary: true, primaryPressed: i === 0 })); ok('按住只有普通拳，不會自動重擊', m.has('punch').length > 2 && m.has('punch').every(e => !e.crit)); }
{ const m = mk('jiyue', 'kangshen', 10); const a = { pitch: -0.05 }; for (let k = 0; k < 2; k++) { m.fighters[1].pos.z = 10; m.fighters[1].pos.y = 0; m.run(1, { slot: 1, ...a }); m.run(100, a); } ok('只用斥力衝擊不會累積連段', m.has('hurt').length === 2 && m.has('hurt').every(e => e.amount === 10)); }
{ const m = mk('jiyue', 'niko', 20); m.fighters[0].hp = 40; m.run(360); ok('脫戰 4 秒後緩慢自癒', m.fighters[0].hp > 40 && m.fighters[0].hp < 50, m.fighters[0].hp.toFixed(1)); }
{ const s = (o) => { const m = mk('niko', 'kangshen'); m.run(20); m.run(1, { primaryPressed: true, ...o }); return [100 - m.fighters[1].hp, m.has('ak')[0]?.crit]; }; const p = y => ({ pitch: pitch(1.68, y, 10) });
  ok('站定第一發暴擊：頭 / 身 / 腳', JSON.stringify([s(p(1.65)), s(p(1.2)), s(p(0.4))]) === JSON.stringify([1.8, 1, 0.75].map(k => [Math.round(DEFS.niko.ak.damage * DEFS.niko.ak.crit * k), true])), JSON.stringify([s(p(1.65)), s(p(1.2)), s(p(0.4))])); }
{ const m = mk('niko', 'kangshen'); m.run(30, { mx: 1 }); m.run(1, { mx: 1, primaryPressed: true }); ok('走動中不暴擊', m.has('ak')[0].crit === false); m.run(1, { mx: 1, shiftPressed: true }); m.run(11, { mx: 1 }); ok('急停後 0.8 秒精準', m.fighters[0].steady > 0.7); m.run(1, { mx: 1, primaryPressed: true }); ok('急停後第一發暴擊', m.has('ak')[1]?.crit === true); }
{ const m = mk('niko', 'nailong', 60); m.run(300, { primary: true, yaw: 1 }); ok('連射 30 發後自動換彈', m.has('ak').length === 30 && m.has('reload').length === 1, m.has('ak').length); m.run(120); ok('換彈完成', m.fighters[0].ammo === 30); }
{ const m = mk('niko', 'kangshen'); m.run(1, { ePressed: true }); ok('E 切換沙鷹', m.fighters[0].weapon === 'deagle' && m.fighters[0].swapT > 0);
  m.run(1, { primaryPressed: true, pitch: pitch(1.68, 1.2, 10) }); ok('換槍中不能開火', m.fighters[0].ammo === 7 && m.fighters[1].hp === 100);
  m.run(22); m.run(1, { primaryPressed: true, pitch: pitch(1.68, 1.2, 10) }); ok('沙鷹身體 20', m.fighters[1].hp === 80 && m.fighters[0].ammo === 6, m.fighters[1].hp);
  m.run(40); m.run(1, { primaryPressed: true, pitch: pitch(1.68, 1.65, 10) }); ok('沙鷹爆頭 40', m.fighters[1].hp === 40 && m.fighters[0].ammo === 5, m.fighters[1].hp);
  m.run(1, { ePressed: true }); m.run(22); ok('E 切回 AK 並保留彈匣', m.fighters[0].weapon === 'ak' && m.fighters[0].ammo === 30 && m.fighters[0].mags.deagle === 5);
  m.run(1, { primaryPressed: true, pitch: pitch(1.68, 1.2, 10) }); m.run(1, { slot: 2 }); m.run(22); ok('2 切沙鷹保留各自彈量', m.fighters[0].weapon === 'deagle' && m.fighters[0].ammo === 5 && m.fighters[0].mags.ak === 29);
  m.run(1, { swapPressed: true }); m.run(22); ok('Q 切回 AK', m.fighters[0].weapon === 'ak' && m.fighters[0].ammo === 29); }
{ const m = mk('niko', 'nailong', 2.5); m.run(1, { ePressed: true }); m.run(22); m.run(1, { primaryPressed: true, pitch: 1.2 }); m.run(40, { pitch: 1.2 }); ok('貼臉空槍觸發怒拍並彈開', m.has('slap')[0]?.hit === true && m.fighters[1].pos.z > 4 && m.fighters[0].slapCd > 0, m.fighters[1].pos.z.toFixed(1));
  m.fighters[1].pos.z = m.fighters[0].pos.z + 2.5; m.run(1, { primaryPressed: true, pitch: 1.2 }); ok('怒拍冷卻中不重複觸發', m.has('slap').length === 1); }
const cover = { kind: 'breakable', brk: 0, x: 0, y: 0.8, z: 5, sx: 2, sy: 1.6, sz: 1 }, low = pitch(1.68, 0.9, 10);
{ const m = mk('niko', 'kangshen', 10, [cover]); m.run(20); m.run(60, { primary: true, pitch: low }); ok('AK 打不碎掩體也不穿牆', m.fighters[1].hp === 100 && !m.has('break').length); m.run(1, { ePressed: true }); m.run(22); m.run(1, { primaryPressed: true, pitch: low }); m.run(10, { pitch: low }); ok('沙鷹打碎掩體', m.has('break').length === 1 && m.fighters[1].hp === 100); m.run(1, { slot: 1 }); m.run(22); m.run(1, { primaryPressed: true, pitch: low }); ok('碎掉後子彈可通過', m.fighters[1].hp < 100); }
{ const m = mk('kangshen', 'niko', 10, [cover]); m.run(50, { primary: true, pitch: low }); m.run(1, { primaryReleased: true, pitch: low }); ok('蓄滿大狙打碎掩體', m.has('break').length === 1); }
{ const m = mk('jiyue', 'niko', 10, [cover]); m.run(1, { ePressed: true, pitch: low }); m.run(80, { pitch: low }); ok('坍縮波貫穿掩體並命中', m.has('break').length === 1 && m.fighters[1].hp === 100 - DEFS.jiyue.tide.damage); }
{ const m = mk('nailong', 'niko', 14, [cover]); m.run(80, i => ({ secondaryPressed: i === 0, my: 1 })); ok('泰山壓頂打碎掩體', m.has('break').length === 1); }
// ── Faker ──
const FK = DEFS.faker;
{ const m = mk('faker', 'niko', 10); m.run(1, { primaryPressed: true, pitch: pitch(1.66, 1.1, 10) }); m.run(40, { pitch: pitch(1.66, 1.1, 10) }); ok('脈衝命中身體', m.fighters[1].hp === 100 - FK.bolt.damage && m.has('cast')[0].kind === 'bolt', m.fighters[1].hp); }
{ const m = mk('faker', 'niko', 10); m.run(1, { slot: 1, pitch: pitch(1.66, 1.68, 10) }); m.run(40); ok('脈衝爆頭加成', m.fighters[1].hp === 100 - Math.round(FK.bolt.damage * FK.bolt.parts.head), m.fighters[1].hp); }
{ const m = mk('faker', 'niko', 30); m.run(121, { primary: true }); const n = m.has('cast').length; ok('按住連發且受冷卻限制', n === Math.ceil(121 / 60 / FK.cd.primary), n); }
{ const m = mk('faker', 'niko', 10); const x = m.fighters[0].pos.x; m.run(1, { shiftPressed: true, mx: 1 }); m.run(12, { mx: 0 }); const l = Math.abs(m.fighters[0].pos.x - x); ok('閃現距離', l > 3.8 && l < 6, l.toFixed(2)); m.run(1, { shiftPressed: true, mx: 1 }); ok('閃現冷卻中不能再用', m.has('dash').length === 1); }
for (const [n, foe, act] of [['AK', 'niko', { primary: true }], ['沙鷹', 'niko', null], ['手槍', 'kangshen', null], ['大狙', 'kangshen', null]]) {
  const m = mk('faker', foe, 5), f = m.fighters[0]; f.ghost = 0.3; f.hp = 100;
  if (n === '沙鷹' || n === '手槍') { m.fighters[1].weapon = n === '沙鷹' ? 'deagle' : 'pistol'; m.fighters[1].ammo = 7; }
  const y = n === '大狙' ? null : { primary: true, primaryPressed: true, pitch: pitch(1.65, 1.1, 5) };
  if (y) m.run(8, {}, y); else { m.run(50, {}, { primary: true, pitch: pitch(1.65, 1.1, 5) }); f.ghost = 0.3; m.run(1, {}, { primaryReleased: true, pitch: pitch(1.65, 1.1, 5) }); m.run(2); }
  ok('無敵時間躲過' + n, f.hp === 100 && m.has('evaded').length > 0, m.has('evaded').length); }
{ const m = mk('faker', 'nailong', 3), f = m.fighters[0]; m.run(9, {}, { primaryPressed: true, my: 1 }); f.ghost = 0.3; m.run(17); ok('無敵時間奶蛙衝撞直接穿過', f.hp === 100 && !m.has('bellyHit').length); }
{ const m = mk('faker', 'niko', 5); m.run(1, { slot: 3 }); m.run(Math.round(FK.wall.at * 60) - 3); ok('推牆前先噓', m.has('wallStart').length === 1 && !m.has('wall').length); m.run(40); const e = m.fighters[1]; ok('禁軍之牆傷害與擊退', e.hp === 100 - FK.wall.damage && e.pos.z > 8, e.hp + ' z ' + e.pos.z.toFixed(1)); m.run(60); ok('只打中一次、推完消失', m.has('wallHit').length === 1 && m.has('wallEnd').length === 1 && !m.walls.length); }
{ let bad = 0; for (let k = 0; k < 40; k++) { const m = mk('faker', 'niko', 9); m.run(60, i => ({ primary: true, ePressed: i === k })); if (m.has('wallStart').length !== 1) bad++; } ok('連發中任何時刻按 E 都會推牆', !bad, bad); }
{ const m = mk('faker', 'niko', 5); m.fighters[1].pos.x = 3; m.run(1, { ePressed: true }); m.run(90); ok('站在側邊不會被牆打到', m.fighters[1].hp === 100); }
{ const m = mk('faker', 'jiyue', 5); m.run(20); m.run(1, { ePressed: true }, {}); m.run(24); m.run(1, {}, { secondaryPressed: true }); m.run(60); ok('緩衝場擋下禁軍之牆', m.fighters[1].hp === 100 && m.has('blocked').length === 1); }
{ const m = mk('faker', 'kangshen', 6.5, [{ ...cover, z: 3.5 }]); m.run(1, { ePressed: true }); m.run(90); ok('禁軍之牆撞碎掩體並繼續推進', m.has('break').length === 1 && m.fighters[1].hp === 100 - FK.wall.damage); }
{ const m = mk('faker', 'kangshen', 4, [{ ...cover, z: 9 }]); m.run(1, { ePressed: true }); m.run(110); ok('被推飛的人撞碎掩體', m.has('break').length === 1, m.fighters[1].pos.z.toFixed(1)); }
{ const m = mk('faker', 'kangshen', 6.5, [{ kind: 'wall', x: 0, y: 1.5, z: 3.5, sx: 9, sy: 3, sz: 0.5 }]); m.run(1, { ePressed: true }); m.run(90); ok('實牆擋住禁軍之牆', m.fighters[1].hp === 100 && !m.walls.length); }
{ const A = JSON.parse(readFileSync(new URL('../src/layout.json', import.meta.url))), m = createMatch({ ...A, spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 0, y: 0, z: 0, yaw: 0 }] }, ['faker', 'niko']); m.frozen = false;
  const s = m.world, g = (x, z) => s.groundAt(x, z, 0.3, 1); let spot = null;      // 找一處面向懸崖的平地
  for (let x = A.bounds.minX; x < A.bounds.maxX && !spot; x += 0.5) for (let z = A.bounds.minZ; z < A.bounds.maxZ && !spot; z += 0.5) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if ([0, 1, 2, 3].every(k => Math.abs(g(x + dx * k, z + dz * k)) < 0.05) && [5, 6, 7, 8, 9, 10, 12].every(k => !(g(x + dx * k, z + dz * k) > -5)) && s.clear(x, 1, z, x + dx * 10, 1, z + dz * 10)) { spot = [x, z, dx, dz]; break; }
  const [x, z, dx, dz] = spot, yaw = Math.atan2(dx, dz), [f, e] = m.fighters; Object.assign(f.pos, { x, y: 0, z }); Object.assign(e.pos, { x: x + dx * 2.5, y: 0, z: z + dz * 2.5 }); let fell = false;
  for (let i = 0; i < 400 && !m.over; i++) { m.step([{ ...emptyIntent(), yaw, ePressed: i === 0 }, { ...emptyIntent(), yaw }], DT); for (const v of m.drain()) if (v.type === 'death' && v.f === 1 && v.reason !== 'hp') fell = true; }
  ok('古城可把對手推下懸崖', fell, spot.join()); }
{ const m = mk('faker', 'niko', 8); m.run(1, { gPressed: true }); m.run(1, { shiftPressed: true, mx: 1 }); ok('噓不影響移動與施法', m.has('taunt').length === 1 && m.has('dash').length === 1 && m.fighters[1].hp === 100); }
{ // 五角色在新宿亂跑亂放：不掉出、無 NaN、彈道不穿牆
  let out = 0, nan = 0, through = 0, s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, ids = ['nailong', 'kangshen', 'jiyue', 'niko', 'faker'];
  for (const a of ids) for (const b of ids) { const m = createMatch(L, [a, b]); m.frozen = false; const it = [emptyIntent(), emptyIntent()];
    for (let i = 0; i < 3000 && !m.over; i++) { for (const q of it) { if (r() < 0.05) { q.mx = r() * 2 - 1; q.my = r() * 2 - 1; q.yaw = r() * 6.28; q.pitch = r() - 0.5; q.jump = r() < 0.5; } for (const k of ['primaryPressed', 'secondaryPressed', 'shiftPressed', 'ePressed', 'gPressed']) q[k] = r() < 0.03; q.primary = r() < 0.5; }
      m.step(it, DT); for (const e of m.drain()) if (e.type === 'ak' || e.type === 'deagle' || e.type === 'shot') { const d = Math.hypot(e.to.x - e.from.x, e.to.y - e.from.y, e.to.z - e.from.z) - 0.05; const w = e.type === 'ak' && m.world.raycast(e.from.x, e.from.y, e.from.z, e.dir.x, e.dir.y, e.dir.z, d); if (w) through++; }
      for (const f of m.fighters) { if (!Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.vel.y)) nan++; if (Math.abs(f.pos.x) > 22 || Math.abs(f.pos.z) > 15 || f.pos.y < -0.1) out++; } } }
  ok('25 種對戰組合：不出界、無 NaN、不穿牆', !out && !nan && !through, `出界 ${out} NaN ${nan} 穿牆 ${through}`); }
// ── 訓練場 ──
{
  const tr = (ids, o = {}) => { const m = createMatch(TRAINING_LAYOUT, ids, o); m.frozen = false; m.ev = []; m.run = (n, x = {}) => { for (let i = 0; i < n; i++) { m.step([{ ...emptyIntent(), yaw: Math.PI / 2, ...x }, emptyIntent()], DT); m.ev.push(...m.events); m.events.length = 0; } }; return m; };
  { const m = tr(['faker', 'kangshen']); m.fighters[1].hp = 5; m.fighters[1].sinceHurt = 0; m.run(40, { primary: true, pitch: -0.05 }); ok('訓練場：打空血補滿、不結束', !m.over && m.fighters[1].hp > 50 && m.ev.some(e => e.type === 'ko'), m.fighters[1].hp); m.run(150); ok('訓練場：停手後回滿血', m.fighters[1].hp === 100); }
  for (const i of [0, 1]) { const m = tr(['nailong', 'niko']); m.fighters[i].pos.x = 22; m.run(240); ok('訓練場：掉落回到起點 ' + i, !m.over && m.ev.some(e => e.type === 'respawn') && Math.abs(m.fighters[i].pos.x - TRAINING_LAYOUT.spawns[i].x) < 1, m.fighters[i].pos.x.toFixed(1)); }
  { const m = tr(['faker', 'niko'], { noCd: true }); m.run(1, { slot: 3 }); m.run(2); ok('訓練場：無限技能', m.fighters[0].cd.e <= 0.25); }
}
console.log(bad ? `有 ${bad} 項失敗` : '全部通過'); process.exitCode = bad ? 1 : 0;
