// 訓練場：木人動作、重置與傷害統計
import { createAI } from '../ai.js';
import { emptyIntent } from '../sim.js';
import { G, foe, me, audio, ui } from './core.js';
import { stage } from './maps.js';
import { actionOf } from '../keys.js';

// ---------------------------------------------------------------- 訓練場
export const newStat = () => ({ last: 0, sum: 0, n: 0, best: 0, t0: 0, t1: -9 });
const DUMMY = { still: '站立', walk: '走動', jump: '跳躍', fight: '還手' };
export function dummyThink(dt) {
  const t = G.train, f = foe(), p = me(), time = G.match.time, yaw = Math.atan2(p.pos.x - f.pos.x, p.pos.z - f.pos.z);
  if (t.dummy === 'fight') { t.brain ??= createAI(G.match, 1, t.difficulty); return t.brain.think(dt); }
  t.brain = null;
  return { ...emptyIntent(), yaw, pitch: 0, mx: t.dummy === 'walk' ? (time % 3.2 < 1.6 ? 1 : -1) * 0.75 : 0, jump: t.dummy === 'jump' && time % 1.5 < 0.05 };
}
export function resetTraining() {
  const m = G.match; m.orbs.length = m.nades.length = m.wells.length = m.walls.length = m.runes.length = m.waves.length = 0;
  for (const id of m.world.mendCovers()) stage.setBroken?.(id, false);
  for (const f of m.fighters) m.respawn(f);
  m.resetPlants(); stage.reset?.();
  m.world.reset(); G.train.stat = newStat(); G.train.brain = null; G.buf = {}; G.dealt = 0; audio.play('ui_click');
}
export function trainHit(amount) {
  const s = G.train.stat, t = G.match.time;
  if (t - s.t1 > 2) { s.sum = s.n = 0; s.t0 = t; }
  s.t1 = t; s.last = amount; s.sum += amount; s.n++; s.best = Math.max(s.best, s.sum);
}
export function trainHud() {
  const s = G.train.stat; ui.paintTraining({ last: s.last, sum: s.sum, n: s.n, best: s.best, dps: s.sum / Math.max(1, s.t1 - s.t0), dist: Math.hypot(foe().pos.x - me().pos.x, foe().pos.z - me().pos.z), dummy: G.train.dummy, noCd: G.train.noCd });
}
addEventListener('keydown', e => {
  if (!G.train || G.mode !== 'play' || G.paused || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
  const act = actionOf(e.code);
  if (act === 'treset') resetTraining();
  else if (act === 'tdummy') { const k = Object.keys(DUMMY), n = k[(k.indexOf(G.train.dummy) + 1) % k.length]; ui.setTrain({ dummy: n }); audio.play('ui_click'); }
  else if (act === 'tcd') { ui.setTrain({ noCd: !G.train.noCd }); audio.play('ui_click'); }
});
