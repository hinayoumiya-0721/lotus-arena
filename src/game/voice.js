// 戰鬥中的角色台詞：由事件決定誰說什麼，再交給介面顯示。雙方各自依事件演出，不佔連線封包
import { G, me, ui } from './core.js';
import { record } from './record.js';
import { lineFor, isAndy } from '../ui/dialogue.js';

const CAST_GAP = 8000, NEAR = 16;      // 同一人的招牌技台詞至少隔 8 秒，免得連續滑步一直喊
let now = { rank: 0, until: 0 }, lastCast = [], lastEgg = 0;
const near = f => G.match.fighters.length === 2 || f.index === G.me || Math.hypot(f.pos.x - me().pos.x, f.pos.y - me().pos.y, f.pos.z - me().pos.z) < NEAR;

function say(id, text, rank) {
  const t = performance.now(); if (!text || (t < now.until && rank < now.rank)) return false;
  now = { rank, until: t + ui.say(id, text) }; return true;
}
export function voice(e) {
  const m = G.match, q = lineFor(e, { fighters: m.fighters, me: G.me, map: G.map, andy: isAndy(ui.charName('melody_support')), near }); if (!q) return;
  if (q.egg) record.egg(q.id);
  const t = performance.now(), id = m.fighters[q.who].id;
  if (q.key === 'cast') { if (t - (lastCast[q.who] ?? -1e9) < CAST_GAP) return; if (say(id, ui.quote(id, 'cast'), q.rank)) lastCast[q.who] = t; return; }
  if (say(id, q.text || ui.quote(id, q.key), q.rank) && q.egg) lastEgg = t;
}
/** 開場：自己的角色說選角台詞 */
export const greet = () => say(me().id, ui.quote(me().id, 'select'), 1);
/** 剛說過彩蛋：同一件事的一般台詞就不要再跳出來 */
export const justEgg = () => performance.now() - lastEgg < 250;
export function hush() { now = { rank: 0, until: 0 }; lastCast = []; lastEgg = 0; ui.say(); }
