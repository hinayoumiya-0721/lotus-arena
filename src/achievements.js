// 成就與圖鑑的紀錄：純邏輯，不碰畫面（tools/achievement-test.mjs 會直接執行）
// 紀錄只存在這台裝置的瀏覽器；只統計打完的正式對戰，訓練場與中途離開不算場次
import { MEMES, createMemeWatch } from './memes.js';

export const STORE_KEY = 'lotus-record.v1';
const COUNTS = ['matches', 'wins', 'kills', 'heads', 'dealt', 'perfect', 'clutch', 'comeback', 'sweep', 'knock', 'fast', 'door', 'hard', 'shura', 'duo', 'ffa', 'online'];
export const CLUTCH_HP = 10, FAST = 60;

const many = (o, k) => Object.values(o).filter((c) => c[k] > 0).length;
// 每項成就：[代號, 名稱, 條件, 目標數, 目前進度]；c 是 { chars, maps, eggs } 的總數，加新角色或地圖時目標會自己跟上
const n = (k) => (s) => s.n[k];
const CAREER = [
  ['first', '次元開戰', '打完第一場對戰', 1, n('matches')],
  ['win1', '首勝', '贏得第一場對戰', 1, n('wins')],
  ['win10', '漸入佳境', '累計贏得 10 場', 10, n('wins')],
  ['win50', '次元霸主', '累計贏得 50 場', 50, n('wins')],
  ['kill100', '百人斬', '累計擊倒 100 名對手', 100, n('kills')],
  ['head50', '露頭就秒', '累計命中頭部 50 次', 50, n('heads')],
  ['dealt', '火力全開', '累計造成 10,000 點傷害', 10000, n('dealt')],
  ['perfect', '毫髮無傷', '整回合沒受傷就拿下回合', 1, n('perfect')],
  ['clutch', '絲血反殺', `剩 ${CLUTCH_HP} 點以下生命時拿下回合`, 1, n('clutch')],
  ['sweep', '乾淨俐落', '1v1 以 2 比 0 獲勝', 1, n('sweep')],
  ['comeback', '讓一追二', '先輸第一回合，再連贏兩回合', 1, n('comeback')],
  ['fast', '速戰速決', `1v1 整場戰鬥時間在 ${FAST} 秒內獲勝`, 1, n('fast')],
  ['knock', '下去吧你', '把對手打出場外', 1, n('knock')],
  ['door', '機關師', '在蓮華古城轉動石門 10 次', 10, n('door')],
  ['hard', '迎難而上', '在困難或修羅難度獲勝', 1, n('hard')],
  ['shura', '修羅場', '在修羅難度獲勝', 1, n('shura')],
  ['duo', '最佳拍檔', '贏得一場 2v2 組隊戰', 1, n('duo')],
  ['ffa', '四人之巔', '贏得一場 4 人大亂鬥', 1, n('ffa')],
  ['online', '以武會友', '贏得一場線上對戰', 1, n('online')],
  ['maps', '踏遍戰場', '在每張地圖都贏過', (c) => c.maps, (s) => Object.values(s.maps).filter((v) => v > 0).length],
  ['play', '百變玩家', '每個角色都用過', (c) => c.chars, (s) => many(s.chars, 'played')],
  ['master', '萬中選一', '用每個角色都贏過', (c) => c.chars, (s) => many(s.chars, 'won')],
  ['beat', '全員挑戰', '打敗過每個角色', (c) => c.chars, (s) => many(s.chars, 'beat')],
  ['egg1', '話中有話', '觸發一次對位彩蛋', 1, (s) => s.eggs.length],
  ['eggs', '彩蛋獵人', '找齊所有對位彩蛋', (c) => c.eggs, (s) => s.eggs.length],
].map(([id, name, desc, goal, of]) => ({ id, name, desc, goal, of }));
/** 名場面排前面，生涯累計排後面 */
export const ACHIEVEMENTS = [...MEMES.map((m) => ({ ...m, of: (s) => s.m[m.id] })), ...CAREER];

const num = (v) => (Number.isFinite(v) && v > 0 ? Math.min(1e9, Math.floor(v)) : 0);
const list = (v, ok) => (Array.isArray(v) ? [...new Set(v.filter((x) => ok.includes(x)))] : []);

/** ids：{ chars, maps, eggs } 代號清單；storage 可省略（無痕模式只在這次有效） */
export function createRecord(ids, storage) {
  // 讀回來的內容一律逐項檢查，壞掉的欄位當 0
  const clean = (o) => ({
    n: Object.fromEntries(COUNTS.map((k) => [k, num(o?.n?.[k])])),
    chars: Object.fromEntries(ids.chars.map((id) => { const c = o?.chars?.[id]; return [id, { met: num(c?.met), played: num(c?.played), won: num(c?.won), beat: num(c?.beat) }]; })),
    maps: Object.fromEntries(ids.maps.map((id) => [id, num(o?.maps?.[id])])),
    m: Object.fromEntries(MEMES.map(({ id }) => [id, num(o?.m?.[id])])),
    eggs: list(o?.eggs, ids.eggs), got: list(o?.got, ACHIEVEMENTS.map((a) => a.id)),
  });
  const total = { chars: ids.chars.length, maps: ids.maps.length, eggs: ids.eggs.length };
  const load = () => { try { const o = JSON.parse(storage?.getItem(STORE_KEY) || 'null'); return o && typeof o === 'object' ? o : null; } catch { return null; } };
  let s = clean(load()), cur = null, fresh = [];
  const goalOf = (a) => (typeof a.goal === 'function' ? a.goal(total) : a.goal);
  const save = () => { try { storage?.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* 存不進去就只在這次有效 */ } };
  // 解鎖過就一直算解鎖，之後增加角色也不會收回
  const settle = () => { for (const a of ACHIEVEMENTS) if (!s.got.includes(a.id) && a.of(s) >= goalOf(a)) { s.got.push(a.id); fresh.push(a); } save(); };
  const r = {
    get state() { return s; },
    /** 開始一場。o：{ me, chars: 每位的角色, allies: 同隊與否, rule, map, difficulty, online } */
    begin(o) { const saved = load(); if (saved) s = clean(saved); cur = o.rule === 'train' ? null : { ...o, hurt: false, lost: false, hitAt: {}, meme: createMemeWatch({ ...o, mine: o.chars[o.me] }, (id) => { s.m[id]++; }, (id, win) => { s.m[id] = win ? s.m[id] + 1 : 0; }) }; },      // 重讀：另一個分頁可能也在玩
    round() { if (cur) cur.hurt = false; },
    /** x：事件當下的狀態，見 memes.js */
    event(e, x = { t: 0 }) {
      if (!cur) return; const { me, allies } = cur; cur.meme.event(e, x);
      if (e.type === 'hurt' && e.by === me) cur.hitAt[e.f] = x.t;
      if (e.type === 'hurt') {
        if (e.f === me && e.amount > 0) cur.hurt = true;
        else if (e.by === me && !allies[e.f] && e.amount > 0 && e.part === 'head') s.n.heads++;
      } else if (e.type === 'death') { if (e.by === me && !allies[e.f]) { s.n.kills++; if ((e.reason === 'fall' || e.reason === 'edge') && x.t - cur.hitAt[e.f] <= 6) s.n.knock++; } }
      else if (e.type === 'door' && e.f === me) s.n.door++;
    },
    egg(id) { if (cur && ids.eggs.includes(id) && !s.eggs.includes(id)) { s.eggs.push(id); settle(); } },
    /** 一回合結束。o：{ win, hp, first }；大亂鬥只有一回合，不算回合類成就 */
    roundEnd({ win, hp, first }) {
      if (!cur) return; cur.meme.roundEnd(win, first);
      if (cur.rule !== 'ffa') { if (win && hp > 0) { if (!cur.hurt) s.n.perfect++; if (hp <= CLUTCH_HP) s.n.clutch++; } if (!win && first) cur.lost = true; }
      settle();
    },
    /** 整場結束。o：{ win, dealt, time, won, lost: 雙方各拿下幾回合 }；同一場只算一次 */
    matchEnd({ win, dealt, time, won, lost }) {
      if (!cur) return; const c = cur, mine = c.chars[c.me], foes = [...new Set(c.chars.filter((_, i) => !c.allies[i]))]; cur = null; c.meme.matchEnd(win, won, lost);
      s.n.matches++; s.n.dealt += num(dealt);
      for (const id of new Set(c.chars)) if (s.chars[id]) s.chars[id].met++;
      if (s.chars[mine]) s.chars[mine].played++;
      if (win) {
        s.n.wins++; if (s.chars[mine]) s.chars[mine].won++; for (const id of foes) if (s.chars[id]) s.chars[id].beat++;
        if (c.map in s.maps) s.maps[c.map]++;
        if (c.online) s.n.online++; else { if (c.difficulty === 'hard' || c.difficulty === 'shura') s.n.hard++; if (c.difficulty === 'shura') s.n.shura++; }
        if (c.rule === 'duo') s.n.duo++; if (c.rule === 'ffa') s.n.ffa++;
        if (c.rule === 'duel') { if (lost === 0) s.n.sweep++; if (time > 0 && time <= FAST) s.n.fast++; }
        if (c.rule !== 'ffa' && c.lost) s.n.comeback++;
      }
      settle();
    },
    /** 還沒告訴玩家的新成就，拿走就清空 */
    take() { const l = fresh; fresh = []; return l; },
    view: () => ACHIEVEMENTS.map((a) => { const goal = goalOf(a), done = s.got.includes(a.id); return { id: a.id, char: a.char, name: a.name, desc: a.desc, note: a.note, goal, now: done ? goal : Math.min(goal, a.of(s)), done }; }),
  };
  return r;
}
