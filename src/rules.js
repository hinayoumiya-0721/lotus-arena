// 賽制（純邏輯）：對戰階段、BO3 計分、四人大亂鬥規則。畫面與流程在 main.js
export const PHASE = { SELECT: 'SELECT', INTRO: 'INTRO', FIGHT: 'FIGHT', ROUND_END: 'ROUND_END', MATCH_END: 'MATCH_END' };
const NEXT = { SELECT: ['INTRO', 'FIGHT'], INTRO: ['FIGHT'], FIGHT: ['ROUND_END'], ROUND_END: ['INTRO', 'MATCH_END'], MATCH_END: ['INTRO'] };   // 任何階段都能回 SELECT；SELECT→FIGHT 是訓練場
export const canGo = (from, to) => to === 'SELECT' || !!NEXT[from]?.includes(to);

export const INTRO_TIME = 2.2, INTRO_AGAIN = 1.5;      // 第一回合有角色特寫與 VS，之後縮短
export const KO_TIME = 1.8, KO_SCALE = 0.25;           // 回合結束的慢動作：真實秒數、時間倍率
export const WINS = 2;
export const FFA = { lives: 2, kills: 3, wait: 3, safe: 1.6 };   // 每人兩條命；先拿 3 擊殺或最後存活者獲勝
export const FFA_SPAWNS = {
  lotus: [[-18.5, 0], [18.5, 0], [-5, 11], [5, -11]],
  shinjuku: [[-18.5, 0], [18.5, 0], [-3, -10], [3, 10]],
  sand_citadel: [[-18.5, 9.5], [19, -12], [-18.5, -12], [18.5, 9.5]],
  emerald_rift: [[-18.5, 0, 0.4], [18.5, 0, 0.4], [16.6, -13, 0.4], [-16.6, 13, 0.4]],      // 第三個數字：地面高度
  tokyo_dome_live: [[-18.5, 7.5, 0], [18.5, 7.5, 0], [-18.5, -7.5, 0], [18.5, -7.5, 0]],
};
// 2v2：同隊不互傷，每回合一條命，對方兩人都倒下就拿下這回合；先贏兩回合獲勝。順序是 [你, 隊友, 對手, 對手]
export const DUO = { lives: 1, kills: Infinity, wait: 0, safe: 0, teams: [0, 0, 1, 1], hold: 1.6, tough: 1.2 };      // 連續暈眩累積 hold 秒後，免疫暈眩 tough 秒
export const DUO_SPAWNS = {
  lotus: [[-18.5, -1.6], [-18.5, 1.6], [18.5, -1.6], [18.5, 1.6]],
  shinjuku: [[-18.5, -1.6], [-18.5, 1.6], [18.5, -1.6], [18.5, 1.6]],
  sand_citadel: [[-18.5, 0.6], [-18.5, 3.6], [18.5, 0.6], [18.5, 3.6]],
  emerald_rift: [[-18.5, -1.6, 0.4], [-18.5, 1.6, 0.4], [18.5, -1.6, 0.4], [18.5, 1.6, 0.4]],
  tokyo_dome_live: [[-18.8, 5.8, 0], [-18.8, 9.2, 0], [18.8, 5.8, 0], [18.8, 9.2, 0]],
};
export const duoLayout = (layout, id) => ffaLayout(layout, id, DUO_SPAWNS);
export const ffaLayout = (layout, id, table = FFA_SPAWNS) => ({ ...layout, spawns: table[id].map(([x, z, y = 0]) => ({ x, y, z, yaw: Math.atan2(-x, -z) })) });

// 一場對戰的比分與累計數據；wins：先拿幾回合獲勝
export function createSeries(n, wins = WINS) {
  const s = {
    round: 1, wins, score: Array(n).fill(0), dealt: Array(n).fill(0), kills: Array(n).fill(0), time: 0, winner: -1,
    // 回合結束時呼叫一次；回傳是否已分出整場勝負
    finish(match) {
      match.fighters.forEach((f, i) => { s.dealt[i] += f.dealt; s.kills[i] += f.kills; });
      s.time += match.time; const w = match.fighters[match.winner];
      match.fighters.forEach((f, i) => { if (i === match.winner || match.ally?.(f, w)) s.score[i]++; });      // 同隊一起加分
      if (s.score[match.winner] >= wins) s.winner = match.winner;
      return s.winner >= 0;
    },
    next() { s.round++; },
  };
  return s;
}

// 大亂鬥補滿三名對手：都不重複，也不會和玩家同角色
export function fillFoes(all, me, picks = [], rng = Math.random) {
  const out = []; for (const id of picks) if (all.includes(id) && id !== me && !out.includes(id) && out.length < 3) out.push(id);
  const rest = all.filter(id => id !== me && !out.includes(id));
  while (out.length < 3 && rest.length) out.push(rest.splice(Math.floor(rng() * rest.length), 1)[0]);
  return out;
}
