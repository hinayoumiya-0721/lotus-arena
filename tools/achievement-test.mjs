// 成就與圖鑑紀錄的自動驗收
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRecord, ACHIEVEMENTS, STORE_KEY } from '../src/achievements.js';
import { MEMES } from '../src/memes.js';
import { createMatch, emptyIntent, DEFS } from '../src/sim.js';
import { EGGS } from '../src/ui/dialogue.js';
let n = 0;
const test = (name, fn) => { try { fn(); n++; console.log('  PASS  ' + name); } catch (e) { process.exitCode = 1; console.log('  FAIL  ' + name + '　' + e.message); } };
const ids = { chars: Object.keys(DEFS), maps: ['lotus', 'shinjuku', 'sand_citadel', 'emerald_rift', 'tokyo_dome_live'], eggs: EGGS.map(g => g.id) };
const mem = (v) => { const m = new Map(v === undefined ? [] : [[STORE_KEY, v]]); return { getItem: k => m.get(k) ?? null, setItem: (k, x) => m.set(k, x) }; };
const duel = (o = {}) => ({ me: 0, chars: ['niko', 'faker'], allies: [true, false], rule: 'duel', map: 'lotus', difficulty: 'normal', online: false, ...o });
const end = (o = {}) => ({ win: true, dealt: 100, time: 90, won: 2, lost: 0, ...o });
const got = r => r.state.got, has = (r, id) => got(r).includes(id);

test('成就代號與名稱不重複、條件文字齊全、一開始全未解鎖', () => {
  for (const k of ['id', 'name']) assert.equal(new Set(ACHIEVEMENTS.map(a => a[k])).size, ACHIEVEMENTS.length);
  const v = createRecord(ids).view(); assert.ok(v.every(a => a.desc && a.goal > 0 && a.now === 0 && !a.done));
});
test('彩蛋都有不重複代號與提示', () => { assert.equal(new Set(ids.eggs).size, EGGS.length); assert.ok(EGGS.every(g => g.id && g.hint)); });
test('首勝：場次、角色、地圖都記到，只通知一次', () => {
  const r = createRecord(ids, mem()); r.begin(duel()); r.matchEnd(end()); r.matchEnd(end());
  assert.equal(r.state.n.matches, 1); assert.deepEqual(r.state.chars.niko, { met: 1, played: 1, won: 1, beat: 0 }); assert.deepEqual(r.state.chars.faker, { met: 1, played: 0, won: 0, beat: 1 }); assert.equal(r.state.maps.lotus, 1);
  assert.deepEqual(r.take().map(a => a.id), ['zdjd', 'first', 'win1', 'sweep']); assert.equal(r.take().length, 0); r.begin(duel()); r.matchEnd(end()); assert.equal(r.take().length, 0);
});
test('輸了不算勝場，也不算打敗對手', () => { const r = createRecord(ids); r.begin(duel()); r.matchEnd(end({ win: false, lost: 2 })); assert.equal(r.state.n.wins, 0); assert.equal(r.state.chars.faker.beat, 0); assert.deepEqual(got(r), ['first']); });
test('對手自己掉下去不算「打出場外」，打中後 6 秒內才算', () => { const r = createRecord(ids); r.begin(duel()); r.event({ type: 'death', f: 1, by: 0, reason: 'fall' }, { t: 5 }); assert.equal(r.state.n.knock, 0); r.event({ type: 'hurt', f: 1, by: 0, amount: 5 }, { t: 10 }); r.event({ type: 'death', f: 1, by: 0, reason: 'fall' }, { t: 17 }); assert.equal(r.state.n.knock, 0); r.event({ type: 'hurt', f: 1, by: 0, amount: 5 }, { t: 20 }); r.event({ type: 'death', f: 1, by: 0, reason: 'fall' }, { t: 22 }); assert.equal(r.state.n.knock, 1); });
test('訓練場完全不計', () => { const r = createRecord(ids); r.begin(duel({ rule: 'train' })); r.event({ type: 'death', f: 1, by: 0, reason: 'fall' }); r.egg('major'); r.roundEnd({ win: true, hp: 5, first: true }); r.matchEnd(end()); assert.deepEqual(r.state, createRecord(ids).state); });
test('毫髮無傷與絲血；受傷只影響當回合', () => {
  const r = createRecord(ids); r.begin(duel()); r.event({ type: 'hurt', f: 0, by: 1, amount: 90 }); r.roundEnd({ win: true, hp: 10, first: true }); assert.ok(has(r, 'clutch') && !has(r, 'perfect'));
  r.round(); r.event({ type: 'hurt', f: 0, by: 1, amount: 0 }); r.roundEnd({ win: true, hp: 100 }); assert.ok(has(r, 'perfect')); assert.equal(r.state.n.clutch, 1);
});
test('2v2 自己倒下、隊友獲勝，不算毫髮無傷或絲血', () => { const r = createRecord(ids); r.begin(duel({ rule: 'duo', chars: ['niko', 'donk', 'faker', 'jiyue'], allies: [true, true, false, false] })); r.roundEnd({ win: true, hp: 0, first: true }); assert.equal(r.state.n.perfect + r.state.n.clutch, 0); });
test('讓一追二要先輸第一回合', () => {
  const run = (...w) => { const r = createRecord(ids); r.begin(duel()); w.forEach((win, i) => { r.round(); r.roundEnd({ win, hp: 50, first: !i }); }); r.matchEnd(end({ lost: 1 })); return has(r, 'comeback'); };
  assert.ok(run(false, true, true)); assert.ok(!run(true, false, true));
});
test('擊倒、爆頭、打出場外：只算自己打到對手', () => {
  const r = createRecord(ids); r.begin(duel({ rule: 'duo', chars: ['niko', 'donk', 'faker', 'jiyue'], allies: [true, true, false, false] }));
  for (const [f, by] of [[2, 0], [1, 0], [0, 2], [2, 1], [2, -1]]) { r.event({ type: 'hurt', f, by, part: 'head', amount: 9 }); r.event({ type: 'death', f, by, reason: 'fall' }); }
  r.event({ type: 'death', f: 3, by: 0, reason: 'hp' }); r.event({ type: 'hurt', f: 3, by: 0, part: 'body', amount: 9 }); assert.deepEqual([r.state.n.kills, r.state.n.knock, r.state.n.heads], [2, 1, 1]);
});
test('難度、模式、線上各自計算；線上不算難度', () => {
  const r = createRecord(ids); r.begin(duel({ online: true, difficulty: 'shura' })); r.matchEnd(end({ time: 30 })); assert.ok(has(r, 'online') && has(r, 'fast') && !has(r, 'shura') && !has(r, 'hard'));
  r.begin(duel({ difficulty: 'shura' })); r.matchEnd(end()); assert.ok(has(r, 'shura') && has(r, 'hard'));
  r.begin(duel({ rule: 'ffa', chars: ['niko', 'faker', 'donk', 'jiyue'], allies: [true, false, false, false] })); r.matchEnd(end()); assert.ok(has(r, 'ffa')); assert.equal(r.state.n.sweep, 2); assert.equal(r.state.chars.donk.beat, 1);
});
test('全角色、全地圖、全彩蛋都能達成', () => {
  const r = createRecord(ids), k = ids.chars.length; ids.chars.forEach((id, i) => { r.begin(duel({ chars: [id, ids.chars[(i + 1) % k]], map: ids.maps[i % ids.maps.length] })); r.matchEnd(end()); });
  assert.ok(['maps', 'play', 'master', 'beat'].every(id => has(r, id))); r.begin(duel()); for (const e of ids.eggs) { r.egg(e); r.egg(e); } r.egg('nope'); assert.ok(has(r, 'eggs')); assert.equal(r.state.eggs.length, EGGS.length);
});
test('重新整理後紀錄還在；之後增加角色不會收回成就', () => {
  const s = mem(), r = createRecord(ids, s); ids.chars.forEach((id) => { r.begin(duel({ chars: [id, 'faker'] })); r.matchEnd(end()); });
  assert.deepEqual(createRecord(ids, s).state, r.state); const more = createRecord({ ...ids, chars: [...ids.chars, 'newbie'] }, s); assert.ok(has(more, 'play')); assert.ok(more.view().find(a => a.id === 'play').done); assert.equal(more.take().length, 0);
});
test('兩個分頁輪流玩，不會蓋掉彼此的紀錄', () => { const s = mem(), a = createRecord(ids, s), b = createRecord(ids, s); for (const r of [a, b, a]) { r.begin(duel()); r.matchEnd(end()); } assert.equal(createRecord(ids, s).state.n.wins, 3); });
test('壞掉的存檔、不能存取時不會出錯', () => {
  for (const v of ['{', 'null', '[]', '5', '{"n":{"wins":"x","kills":-3,"heads":1e999},"chars":[],"eggs":["<b>","major","major"],"got":[1]}']) { const r = createRecord(ids, mem(v)); assert.equal(r.state.n.wins + r.state.n.kills + r.state.n.heads, 0); r.begin(duel()); r.matchEnd(end()); assert.equal(r.state.n.wins, 1); }
  const bad = { getItem() { throw Error('x'); }, setItem() { throw Error('x'); } }, r = createRecord(ids, bad); r.begin(duel()); r.matchEnd(end()); r.begin(duel()); r.matchEnd(end()); assert.equal(r.state.n.wins, 2);
});
test('真的對戰：電腦打完一回合，擊倒與掉落的事件對得上紀錄', () => {
  const layout = JSON.parse(readFileSync(new URL('../src/layout.json', import.meta.url), 'utf8')), r = createRecord(ids);
  const m = createMatch(layout, ['niko', 'nailong']), [a, b] = m.fighters; r.begin(duel({ chars: ['niko', 'nailong'] })); m.frozen = false;
  b.hp = 1; a.weapon = 'ak'; Object.assign(b.pos, { x: a.pos.x + 4 * Math.sin(a.yaw), y: a.pos.y, z: a.pos.z + 4 * Math.cos(a.yaw) });
  let kill = null; for (let i = 0; i < 600 && !m.over; i++) { const q = emptyIntent(); q.yaw = Math.atan2(b.pos.x - a.pos.x, b.pos.z - a.pos.z); q.primary = q.fire = true; for (const e of m.step([q, { ...emptyIntent(), yaw: b.yaw }]) ?? m.events) { r.event(e); if (e.type === 'death') kill = e; } }
  assert.ok(kill, '沒有分出勝負'); assert.equal(kill.by, 0); assert.equal(r.state.n.kills, 1); r.roundEnd({ win: m.winner === 0, hp: a.hp, first: true }); assert.ok(has(r, 'perfect'));
});

// 名場面：每一項都要「做到就解鎖」、「換一個條件就不解鎖」
const X = (t, o = {}) => ({ t, hp: 100, air: false, rage: false, back: false, ...o });
const kill = (r, kind, o = {}, x = {}, t = 10, f = 1) => { r.event({ type: 'hurt', f, by: 0, amount: 50, kind, ...o }, X(t, x)); r.event({ type: 'death', f, by: 0, reason: 'hp' }, X(t, x)); };
const play = (chars, act, o = {}) => { const r = createRecord(ids); r.begin(duel({ chars, allies: chars.map((_, i) => i === 0 || (o.rule === 'duo' && i === 1)), ...o })); act?.(r); return r; };
const fin = (...rounds) => (r) => { rounds.forEach((win, i) => r.roundEnd({ win, hp: 50, first: !i })); const won = rounds.filter(Boolean).length; r.matchEnd(end({ win: rounds.at(-1), won, lost: rounds.length - won })); };
const rep = (n, e, x) => (r) => { for (let i = 0; i < n; i++) r.event(e, X(i, x)); r.roundEnd({ win: true, hp: 50 }); };
const K = (...a) => (r) => { kill(r, ...a); r.roundEnd({ win: true, hp: 50 }); };
const after = (e, dt, kind = 'spray') => (r) => { r.event(e, X(10)); kill(r, kind, {}, {}, 10 + dt); r.roundEnd({ win: true, hp: 50 }); };
const push = (z, dt) => (r) => { r.event({ type: 'dash', f: 0, dir: { x: 0, z: 1 } }, X(1)); r.event({ type: 'wallHit', f: 0, open: true, dir: { x: 0, z } }, X(1 + dt)); r.roundEnd({ win: true, hp: 50 }); };
const miss = { type: 'deagle', f: 0, hit: false }, quad = { rule: 'ffa' }, SJ = { map: 'shinjuku' };
const CASES = {
  back3: [[['niko', 'faker'], rep(3, miss, { back: true })], [['niko', 'faker'], rep(3, miss)], [['niko', 'faker'], rep(3, { ...miss, hit: true }, { back: true })], [['niko', 'faker'], rep(2, miss, { back: true })]],
  boston: [[['niko', 'donk'], fin(true, false, false)], [['niko', 'donk'], fin(false, false)], [['niko', 'donk'], fin(true, false, true)]],
  table: [[['niko', 'donk'], rep(3, { type: 'slap', f: 0, hit: true })], [['niko', 'donk'], rep(3, { type: 'slap', f: 0, hit: false })], [['niko', 'niko'], rep(3, { type: 'slap', f: 1, hit: true })]],
  zdjd: [[['niko', 'faker'], fin(true, true)], [['niko', 'faker'], fin(true, false, true)], [['faker', 'niko'], fin(true, true)]],
  ruler: [[['faker', 'niko'], push(-1, 1)], [['faker', 'niko'], push(1, 1)], [['faker', 'niko'], push(-1, 4)]],
  ryu: [[['faker', 'faker'], K('bolt', {}, { hp: 25 })], [['faker', 'faker'], K('bolt', {}, { hp: 26 })], [['faker', 'niko'], K('bolt', {}, { hp: 5 })]],
  threepeat: [[['faker', 'niko'], (r) => { for (let i = 0; i < 3; i++) { r.begin(duel({ chars: ['faker', 'niko'] })); fin(true, true)(r); } }], [['faker', 'niko'], (r) => { for (const w of [true, true, false, true, true]) { r.begin(duel({ chars: ['faker', 'niko'] })); fin(w, w)(r); } }]],
  nahwin: [[['jiyue', 'slash_fighter'], fin(false, false)], [['jiyue', 'slash_fighter'], fin(true, true)], [['slash_fighter', 'jiyue'], fin(false, false)]],
  reallywin: [[['jiyue', 'slash_fighter'], fin(true, true), SJ], [['jiyue', 'slash_fighter'], fin(true, true)]],
  purple: [[['jiyue', 'niko'], K('beam')], [['jiyue', 'niko'], K('punch')]],
  flash3: [[['jiyue', 'niko'], rep(3, { type: 'punch', f: 0, crit: true })], [['jiyue', 'niko'], rep(2, { type: 'punch', f: 0, crit: true })]],
  cut: [[['slash_fighter', 'jiyue'], K('slash'), SJ], [['slash_fighter', 'jiyue'], K('slash')], [['slash_fighter', 'jiyue'], K('fuga'), SJ]],
  fuga: [[['slash_fighter', 'niko'], K('fuga')], [['slash_fighter', 'niko'], K('slash')]],
  strong: [[['slash_fighter', 'niko'], fin(true, false, true)], [['slash_fighter', 'niko'], fin(true, true)]],
  jumpshot: [[['kangshen', 'niko'], K('shot', {}, { air: true })], [['kangshen', 'niko'], K('shot')], [['kangshen', 'niko'], K('pistol', {}, { air: true })]],
  mid: [[['kangshen', 'niko'], K('shot', { part: 'head' }), { map: 'sand_citadel' }], [['kangshen', 'niko'], K('shot', { part: 'head' })], [['kangshen', 'niko'], K('shot', { part: 'body' }), { map: 'sand_citadel' }]],
  wallbang: [[['kangshen', 'niko'], K('shot', { through: true })], [['kangshen', 'niko'], K('shot')]],
  offwork: [[['kangshen', 'niko'], fin(false, false)], [['kangshen', 'niko'], fin(true, false, false)]],
  major17: [[['donk', 'niko'], fin(true, true), { difficulty: 'hard' }], [['donk', 'niko'], fin(true, true)], [['donk', 'niko'], fin(true, true), { difficulty: 'hard', online: true }]],
  nostop: [[['donk', 'niko'], after({ type: 'slide', f: 0 }, 0.3)], [['donk', 'niko'], after({ type: 'slide', f: 0 }, 1)], [['donk', 'niko'], after({ type: 'slide', f: 1 }, 0.3)]],
  yell: [[['donk', 'niko'], after({ type: 'taunt', f: 0 }, 5)], [['donk', 'niko'], after({ type: 'taunt', f: 0 }, 7)]],
  realone: [[['nailong', 'nailong'], fin(true, true)], [['nailong', 'niko'], fin(true, true)]],
  sit: [[['nailong', 'niko'], K('slam')], [['nailong', 'niko'], K('charge')]],
  boom: [[['arcane_mage', 'niko'], K('meteor')], [['arcane_mage', 'niko'], K('mbolt')]],
  carry: [[['arcane_mage', 'niko'], (r) => { r.event({ type: 'collapse', f: 0, time: 2 }, X(1)); r.event({ type: 'death', f: 0, by: 1, reason: 'hp' }, X(2)); r.roundEnd({ win: false, hp: 0 }); }], [['arcane_mage', 'niko'], (r) => { r.event({ type: 'collapse', f: 0, time: 2 }, X(1)); r.event({ type: 'death', f: 0, by: 1, reason: 'hp' }, X(4)); r.roundEnd({ win: false, hp: 0 }); }]],
  armor: [[['iron_warrior', 'niko'], (r) => { r.event({ type: 'hurt', f: 0, by: 1, amount: 201 }, X(1)); fin(true, true)(r); }], [['iron_warrior', 'niko'], (r) => { r.event({ type: 'hurt', f: 0, by: 1, amount: 200 }, X(1)); fin(true, true)(r); }]],
  allout: [[['iron_warrior', 'niko'], K('chop', {}, { rage: true })], [['iron_warrior', 'niko'], K('chop')]],
  fish: [[['melody_support', 'niko'], (r) => { for (let i = 0; i < 10; i++) kill(r, 'note', {}, {}, i); r.roundEnd({ win: true, hp: 50 }); }], [['melody_support', 'niko'], K('note')]],
  newyear: [[['melody_support', 'niko', 'donk', 'faker'], (r) => { for (const f of [1, 2]) r.event({ type: 'charm', f, by: 0 }, X(1)); r.roundEnd({ win: true, hp: 50 }); }, quad], [['melody_support', 'niko', 'donk', 'faker'], (r) => { for (const f of [1, 2]) r.event({ type: 'charm', f, by: 0 }, X(f * 5)); r.roundEnd({ win: true, hp: 50 }); }, quad]],
  sorry: [[['defense_dragon', 'niko'], rep(3, { type: 'refused', f: 0 })], [['defense_dragon', 'defense_dragon'], rep(3, { type: 'refused', f: 1 })]],
  quota: [[['defense_dragon', 'niko'], rep(5, { type: 'muted', f: 1, by: 0 })], [['defense_dragon', 'niko'], rep(4, { type: 'muted', f: 1, by: 0 })]],
  nap: [[['misumi_uika', 'niko'], after({ type: 'sleep', f: 1, by: 0 }, 3, 'guitarOuter')], [['misumi_uika', 'niko'], after({ type: 'sleep', f: 1, by: 0 }, 5, 'guitarOuter')]],
  band: [[['misumi_uika', 'niko', 'donk', 'faker'], fin(true, true), { rule: 'duo' }], [['misumi_uika', 'niko'], fin(true, true)]],
  risingsun: [[['bin_toplaner', 'niko'], after({ type: 'blinded', f: 1, by: 0, gold: true }, 2, 'sun')], [['bin_toplaner', 'niko'], after({ type: 'blinded', f: 1, by: 0, gold: true }, 4, 'sun')], [['bin_toplaner', 'niko'], after({ type: 'blinded', f: 1, by: 0 }, 2, 'sun')]],
  dong3: [[['bin_toplaner', 'niko'], rep(3, { type: 'binBonk', f: 0 })], [['bin_toplaner', 'niko'], rep(2, { type: 'binBonk', f: 0 })]],
  fadeaway: [[['lao_da', 'niko'], K('ball', { crit: true })], [['lao_da', 'niko'], K('ball')]],
  fouram: [[['lao_da', 'niko'], K('ball', {}, { hp: 30 })], [['lao_da', 'niko'], K('ball', {}, { hp: 31 })], [['lao_da', 'niko'], K('elbow', {}, { hp: 5 })]],
  myelbow: [[['lao_da', 'niko'], K('elbow')], [['lao_da', 'niko'], K('dunk')]],
  icetea: [[['lao_da', 'niko'], rep(10, { type: 'tea', f: 0 })], [['lao_da', 'niko'], rep(9, { type: 'tea', f: 0 })]],
  longhand: [[['theshy_top', 'niko'], K('spear')], [['theshy_top', 'niko'], K('darkin')]],
  riverblade: [[['theshy_top', 'niko'], K('darkin', { crit: true })], [['theshy_top', 'niko'], K('darkin')]],
  onehammer: [[['theshy_top', 'niko'], rep(4, { type: 'godMore', f: 0 })], [['theshy_top', 'niko'], rep(3, { type: 'godMore', f: 0 })], [['theshy_top', 'theshy_top'], rep(4, { type: 'godMore', f: 1 })]],
  zerofive: [[['theshy_top', 'niko'], K('spear', {}, { hp: 15 })], [['theshy_top', 'niko'], K('spear', {}, { hp: 16 })]],
  toprival: [[['theshy_top', 'bin_toplaner'], K('spear')], [['theshy_top', 'niko'], K('spear')], [['lao_da', 'bin_toplaner'], K('ball')]],
  tianshen: [
    [['bin_toplaner', 'niko', 'donk', 'faker'], (r) => { for (const f of [1, 2, 3]) kill(r, 'lamp', {}, {}, f, f); r.roundEnd({ win: true, hp: 60 }); }, quad],
    [['bin_toplaner', 'niko', 'donk', 'faker'], (r) => { kill(r, 'lamp', {}, {}, 1, 1); kill(r, 'lamp', {}, {}, 2, 2); r.event({ type: 'death', f: 0, by: 3, reason: 'hp' }, X(3)); kill(r, 'lamp', {}, {}, 4, 3); r.roundEnd({ win: true, hp: 60 }); }, quad],
    [['bin_toplaner', 'niko', 'donk', 'faker'], (r) => { kill(r, 'lamp', {}, {}, 1, 1); kill(r, 'lamp', {}, {}, 2, 2); r.roundEnd({ win: true, hp: 60 }); }, quad],
    [['bin_toplaner', 'niko', 'donk', 'faker'], (r) => { for (const f of [2, 3]) kill(r, 'lamp', {}, {}, f, f); kill(r, 'lamp', {}, {}, 4, 2); r.roundEnd({ win: true, hp: 60 }); }, { rule: 'duo' }],
  ],
  leekspin: [[['hatsune_miku', 'niko'], rep(3, { type: 'mikuRhythm', f: 0 })], [['hatsune_miku', 'niko'], rep(2, { type: 'mikuRhythm', f: 0 })]],
  disappear: [[['hatsune_miku', 'niko'], K('sonic')], [['hatsune_miku', 'niko'], K('leek')]],
};
test('名場面：每項都有測試、每個角色都有、文字齊全', () => { assert.deepEqual(Object.keys(CASES).sort(), MEMES.map(m => m.id).sort()); for (const id of ids.chars) assert.ok(MEMES.some(m => m.char === id), id); assert.ok(MEMES.every(m => m.name && m.desc && m.note)); });
for (const m of MEMES) test(`名場面「${m.name}」：做到才解鎖`, () => { const [yes, ...no] = CASES[m.id]; assert.ok(has(play(...yes), m.id), '做到了卻沒解鎖'); no.forEach((c, i) => assert.ok(!has(play(...c), m.id), `反例 ${i + 1} 被誤判`)); if (m.id !== 'threepeat') assert.ok(!has(play([m.char === 'donk' ? 'niko' : 'donk', ...yes[0].slice(1)], yes[1], yes[2]), m.id), '換角色也解鎖了'); });
test('名場面的判定名稱都是遊戲真的會送出的', () => {
  const src = ['src/sim.js', 'src/sim/dragon.js', 'src/sim/iron.js', 'src/sim/melody.js', 'src/sim/uika.js', 'src/sim/bin.js', 'src/sim/miku.js', 'src/sim/lao.js', 'src/sim/shy.js'].map(p => readFileSync(new URL('../' + p, import.meta.url), 'utf8')).join('\n'), own = readFileSync(new URL('../src/memes.js', import.meta.url), 'utf8');
  for (const [, t] of own.matchAll(/case '(\w+)'/g)) assert.ok(src.includes(`emit('${t}'`), t); for (const [, k] of own.matchAll(/k\.kind === '(\w+)'/g)) assert.ok(src.includes(`'${k}'`), k);
});
console.log(`${n} 項通過`);
