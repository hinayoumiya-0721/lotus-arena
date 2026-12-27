// 把對戰過程記進成就紀錄。只讀遊戲狀態，不影響勝負，也不佔連線封包
import { G, me, ui } from './core.js';
const allies = () => G.match.fighters.map((f) => f.index === G.me || G.match.ally(f, me()));
// 沙鷹朝著對手的方向開，而對手正背對自己
const turned = (f, d) => G.match.fighters.some((q) => {
  if (q === f || q.dead || G.match.ally(q, f)) return false;
  const x = q.pos.x - f.pos.x, z = q.pos.z - f.pos.z, l = Math.hypot(x, z) || 1;
  return l < 40 && (x * d.x + z * d.z) / l > 0.9 * Math.hypot(d.x, d.z) && (x * Math.sin(q.yaw) + z * Math.cos(q.yaw)) / l > 0.3;
});
export const record = {
  begin: () => ui.record.begin({ me: G.me, chars: G.match.fighters.map((f) => f.id), allies: allies(), rule: G.rule, map: G.map, difficulty: G.difficulty, online: !!G.role }),
  round: () => ui.record.round(),
  event(e) { const f = me(); ui.record.event(e, { t: performance.now() / 1000, hp: f.hp, air: !f.onGround, rage: f.rage > 0, sun: f.sun > 0, mikuHop: f.mikuHop > 0, back: e.type === 'deagle' && e.f === G.me && turned(f, e.dir) }); },
  egg: (id) => ui.record.egg(id),
  roundEnd: (win) => ui.record.roundEnd({ win, hp: me().dead ? 0 : me().hp, first: G.series.round === 1 }),
  matchEnd(win, lost) { ui.record.matchEnd({ win, lost, won: G.series.score[G.me], dealt: G.series.dealt[G.me], time: G.series.time }); ui.codex.unlocked(ui.record.take()); },
};
