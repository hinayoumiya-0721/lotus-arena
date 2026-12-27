// 台詞總表、對位彩蛋與 Mod 台詞的自動驗收
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createMatch, emptyIntent, DEFS, DT } from '../src/sim.js';
import { packEvents, readEvents } from '../src/netplay.js';
import { parseMod } from '../src/mods.js';
import { DIALOGUE_BANK as B, CAST_ON, EGGS, lineFor, linesOf, isAndy, isLoud, holdMs } from '../src/ui/dialogue.js';

const url = p => new URL('../' + p, import.meta.url), read = p => readFileSync(url(p), 'utf8');
let n = 0, failed = 0;
const test = (name, fn) => { try { const r = fn(); n++; console.log('  PASS  ' + name + (r ? '　' + r : '')); } catch (e) { failed++; process.exitCode = 1; console.log('  FAIL  ' + name + '　' + e.message); } };
const team = (...ids) => ids.map((id, index) => ({ id, index, hp: 100 }));
const ctx = (ids, o = {}) => ({ fighters: team(...ids), me: 0, map: 'lotus', andy: false, near: () => true, ...o });
const said = q => q && (q.text || q.key);

test('每個已實裝角色四種台詞都有字、不超過 60 字', () => { for (const id of Object.keys(DEFS)) for (const k of ['select', 'cast', 'win', 'lose']) { const s = linesOf(id)[k]; assert.ok(s, `${id}.${k}`); assert.ok([...s].length <= 60); } return `${Object.keys(DEFS).length} 位`; });
test('康神勝利台詞一字不差', () => assert.equal(B.kangshen.win, '康神開播了 真假的'));
test('劉德華已設為旋律歌者原裝預設', () => { assert.deepEqual(B.melody_support, B.andylau); });
test('不認得的角色：不報錯、不說話', () => {
  for (const id of ['nobody', 'constructor', '__proto__', undefined]) assert.equal(linesOf(id).win, '');
  for (const type of ['log', 'slide', 'death', 'hurt', 'charm', 'constructor']) { lineFor({ type, f: 0, by: 1 }, ctx(['nobody', 'constructor'])); lineFor({ type, f: 9, by: 9 }, ctx(['niko', 'faker'])); lineFor({ type, f: -1 }, ctx(['niko', 'faker'])); }
  assert.ok(B.misumi_uika.select && CAST_ON.misumi_uika);
});
test('字幕停留 2.2～2.8 秒', () => { for (const s of [...Object.values(B).flatMap(o => Object.values(o)), ...EGGS.map(g => g.text)]) { const t = holdMs(s); assert.ok(t >= 2200 && t <= 2800); } });
test('喔喔喔會震動、平靜台詞不會', () => { assert.ok(isLoud(B.niko.cast) && isLoud(B.niko.win) && isLoud(EGGS[0].text)); assert.ok(!isLoud(B.kangshen.win) && !isLoud(B.faker.cast)); });

test('彩蛋 1：NiKo 擊殺 Faker', () => { const d = { type: 'death', f: 1, by: 0 }; assert.match(lineFor(d, ctx(['niko', 'faker'])).text, /跨界奪冠/); assert.equal(said(lineFor({ ...d, f: 0, by: 1 }, ctx(['niko', 'faker']))), 'win'); assert.equal(said(lineFor(d, ctx(['niko', 'donk']))), 'win'); });
test('彩蛋 2：宿儺擊殺五條悟只在新宿', () => { const d = { type: 'death', f: 1, by: 0 }; assert.equal(lineFor(d, ctx(['slash_fighter', 'jiyue'], { map: 'shinjuku' })).text, '恭喜，現在是 2.5 條悟了。'); assert.equal(said(lineFor(d, ctx(['slash_fighter', 'jiyue']))), 'win'); });
test('彩蛋 3：護盾擋下惠惠大招，由 GPT娘開口', () => {
  const c = ctx(['arcane_mage', 'defense_dragon']), h = { type: 'hurt', f: 1, by: 0, kind: 'meteor', block: true }, q = lineFor(h, c);
  assert.equal(q.who, 1); assert.match(q.text, /引爆本戰場/); assert.equal(lineFor({ ...h, block: undefined }, c), null); assert.equal(lineFor({ ...h, kind: 'mbolt' }, c), null); c.fighters[1].hp = 0; assert.equal(lineFor(h, c), null);
});
test('彩蛋 4：劉德華外觀才觸發，中性歌者不會', () => { const e = { type: 'charm', f: 1, by: 0 }, ids = ['melody_support', 'iron_warrior']; assert.match(lineFor(e, ctx(ids, { andy: true })).text, /恭喜發財/); assert.equal(lineFor(e, ctx(ids)), null); assert.ok(isAndy('劉德華') && !isAndy('旋律歌者') && !isAndy(undefined)); });
test('彩蛋 5：初華滾木撞到任何人（預留）', () => { assert.match(lineFor({ type: 'hurt', kind: 'log', f: 1, by: 0 }, ctx(['misumi_uika', 'nailong'])).text, /睦/); });
test('彩蛋 6：Bin 單殺 Faker 覆蓋勝利台詞', () => {
  const d = { type: 'death', f: 1, by: 0 };
  assert.equal(lineFor(d, ctx(['bin_toplaner', 'faker'])).text, '這波我單殺飛科，世一上含金量拉滿！');
  assert.equal(said(lineFor(d, ctx(['bin_toplaner', 'niko']))), 'win');
  assert.equal(B.bin_toplaner.select, '我是世一上，沒意見吧？');
  assert.equal(B.bin_toplaner.cast, '當太陽升起，就把昨天忘掉！！');
  assert.equal(B.bin_toplaner.win, '對面打野不來抓？那這把直接結束。');
  assert.equal(B.bin_toplaner.lose, '只是手還沒熱，明天太陽還是會升起的。');
});
test('多人模式：彩蛋一律顯示；無關的擊殺不說；自己倒下說敗北台詞；墜崖由本人說', () => {
  const ids = ['donk', 'niko', 'faker', 'kangshen'], far = { near: () => false };
  assert.match(lineFor({ type: 'death', f: 2, by: 1 }, ctx(ids, far)).text, /跨界/); assert.equal(lineFor({ type: 'death', f: 3, by: 1 }, ctx(ids, far)), null);
  assert.deepEqual(lineFor({ type: 'death', f: 0, by: 1 }, ctx(ids)), { who: 0, key: 'lose', rank: 2 }); assert.deepEqual(lineFor({ type: 'death', f: 1, by: -1 }, ctx(ids.slice(0, 2))), { who: 1, key: 'lose', rank: 2 });
});

const layout = JSON.parse(read('src/layout-sand.json'));
test('每位角色實際放招都會送出台詞事件，且連線封包保留', () => {
  for (const id of Object.keys(DEFS)) {
    const m = createMatch(layout, [id, 'kangshen'], { noCd: true }), it = [emptyIntent(), emptyIntent()]; m.frozen = false; let hit = null;
    for (let k = 0; k < 360 && !hit; k++) {
      for (const f of m.fighters) { it[f.index].yaw = f.yaw; it[f.index].pitch = 0; }
      const p = k % 60 === 5; it[0].ePressed = p; it[0].secondaryPressed = k % 60 === 45; it[0].moveY = 0;
      m.step(it, DT); for (const e of m.drain()) if (e.f === 0 && e.type === CAST_ON[id]) hit = e;
    }
    assert.ok(hit, `${id} 沒有送出 ${CAST_ON[id]}`); const [r] = readEvents(packEvents([hit]), 2); assert.equal(lineFor(r, ctx([id, 'kangshen'])).key, 'cast');
  }
});

test('mods/*.json 全部通過、沒有警告，台詞與總表一致', () => {
  const who = { andylau: 'andylau', gojo: 'jiyue', ksante: 'iron_warrior', megumin: 'arcane_mage', sukuna: 'slash_fighter' }, list = readdirSync(url('mods/')).filter(f => f.endsWith('.json'));
  for (const f of list) {
    const r = parseMod(read('mods/' + f)); assert.deepEqual(r.warnings, [], f); const k = f.replace('_mod.json', ''); if (!who[k]) continue;
    assert.deepEqual(Object.values(r.chars)[0].quotes, B[who[k]], f); const py = read(`mods/${k}/pack_mod.py`); for (const s of Object.values(B[who[k]])) assert.ok(py.includes(`'${s}'`), `${k}/pack_mod.py`);
  }
  return `${list.length} 個檔案`;
});
console.log(`\n${n} 項通過，${failed} 項失敗`);
