// 線上對戰：房主計算、客方顯示
import { readInput as readRemote, validState, readEvents, packEvents, packState, mergeInput, packInput, newInput } from '../netplay.js';
import { PHASE, canGo, WINS } from '../rules.js';
import { DT } from '../sim.js';
import { G, live, DEBUG, online, intents } from './core.js';
import { onEvent } from './events.js';
import { newRound, setPhase } from './match.js';
import { playerIntent } from './controls.js';
import { stage } from './maps.js';

// ---------------------------------------------------------------- 線上：房主計算、客方顯示
export function onNet(m) {
  if (G.mode !== 'play' || !G.role) return;
  if (G.role === 'host') { if (m.t === 'i' && readRemote(m.v, live.remote)) live.heardT = performance.now(); return; }
  if (m.t === 's') { if (validState(m, G.match)) live.replica.push(m, performance.now()); }
  else if (m.t === 'e') { for (const e of readEvents(m.l, 2)) try { onEvent(e); } catch (x) { if (DEBUG) console.warn('事件略過', e.type, x); } }
  else if (m.t === 'ph') hostPhase(m);
}
const pair = (v, max) => Array.isArray(v) && v.length === 2 && v.every(n => Number.isFinite(n) && n >= 0 && n <= max);
function hostPhase(d) {
  const s = G.series, m = G.match; if (!Object.hasOwn(PHASE, d.p) || d.p === PHASE.SELECT || !canGo(G.phase, d.p)) return;
  if (Number.isInteger(d.round) && d.round > 0 && d.round < 10) s.round = d.round;
  if (pair(d.score, WINS)) s.score = d.score; if (pair(d.dealt, 1e5)) s.dealt = d.dealt; if (pair(d.kills, 99)) s.kills = d.kills; if (Number.isFinite(d.time)) s.time = d.time;
  if (d.p === PHASE.INTRO) newRound();
  if (d.p === PHASE.ROUND_END || d.p === PHASE.MATCH_END) { m.over = true; m.winner = d.w === 1 ? 1 : 0; m.reason = ['fall', 'edge'].includes(d.why) ? d.why : 'hp'; }
  setPhase(d.p);
}
export function hostSend(dt, events) {
  if (events.length) online.net.send({ t: 'e', l: packEvents(events) });
  if ((live.snapT += dt) >= 0.05) { live.snapT = Math.min(live.snapT - 0.05, 0.05); if (!online.net.busy) online.net.send(packState(G.match, performance.now())); }
}
export function guestStep(dt) {
  G.acc += dt;
  while (G.acc >= DT) { G.acc -= DT; playerIntent(intents[0]); mergeInput(live.outbox, intents[0]); G.pending = {}; live.sendT += DT; }
  if (live.outbox.fresh || live.sendT >= 1 / 30) { online.net.send({ t: 'i', v: packInput(live.outbox) }); live.outbox = newInput(); live.sendT = 0; }
  for (const [id, gone] of live.replica.apply(performance.now(), dt, G.timeScale)) { if (gone) G.match.world.breakCover(id); else G.match.world.mendCovers(); stage.setBroken?.(id, gone); }
}
