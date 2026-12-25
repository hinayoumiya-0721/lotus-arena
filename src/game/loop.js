// 主迴圈、暫停與計時
import { newInput, takeInput } from '../netplay.js';
import { DT, emptyIntent } from '../sim.js';
import { G, input, ui, audio, live, camera, online, intents } from './core.js';
import { autoResolution } from './display.js';
import { placeMenuCamera, spinMenu, menuActors, MENU, still } from './menu.js';
import { fx, stage } from './maps.js';
import { draw } from './render.js';
import { vmVisible, present } from './view.js';
import { readInput, playerIntent } from './controls.js';
import { guestStep, hostSend } from './online-match.js';
import { phaseTick } from './match.js';
import { onEvent } from './events.js';

export function pause() {
  if (G.role) { G.menuOpen = true; input.setActive(false); input.unlock(); ui.showPause(true); return; }      // 線上不能暫停，只打開選單
  G.paused = true; input.setActive(false); input.unlock(); ui.showPause(true); audio.setPaused(true); live.laserSnd?.set({ gain: 0 }); }
export function resume() { if (G.mode !== 'play') return; G.paused = G.menuOpen = false; audio.setPaused(false); ui.showPause(false); input.setActive(true); input.lock(); }
export const later = (t, fn) => G.timers.push({ t, fn });

// ---------------------------------------------------------------- 主迴圈
let last = 0;
export function loop(now) {
  requestAnimationFrame(loop);
  const raw = (now - last) / 1000 || 0.016, dt = Math.min(0.1, raw); last = now; autoResolution(raw);
  if (!G.manual) frame(dt);
}
let pingT = 0;
// 線上時分頁切到背景，畫面會停更新：改用背景計時繼續推進，對手才不會卡住
export function runHidden() {
  if (!document.hidden || G.mode !== 'play' || G.manual) return;
  const n = performance.now(), dt = Math.min(0.3, (n - last) / 1000); last = n;
  for (let t = dt; t > 1e-4 && G.mode === 'play'; t -= 0.1) frame(Math.min(0.1, t));
}
export function frame(dt) {
  if (G.mode === 'select') {
    G.menuT += dt; G.menuPick = (G.menuPick || 0) + dt; const turn = spinMenu(dt); placeMenuCamera(Math.min(1, dt * 5));
    for (const m of menuActors) {
      const p = MENU[G.map];
      still.state = m.id === 'kangshen' && (G.menuPick % 5) < 1.15 && G.menuPick > 0.3 ? 'gesture' : 'normal';
      m.update(dt, still, p.x, p.y || 0, p.z, -Math.PI / 2 + 0.12 + turn, { won: m.id === 'nailong', select: true });
    }
    fx.update(dt, camera); stage.update(dt, null, camera); draw(false);
    return;
  }
  if (G.mode !== 'play') return;
  if (G.paused) { draw(vmVisible()); return; }
  readInput(dt);
  let sdt = dt * G.timeScale;
  if (G.hitstop > 0) { G.hitstop -= dt; sdt *= 0.06; }
  for (const t of G.timers) t.t -= dt;
  const due = G.timers.filter(t => t.t <= 0); G.timers = G.timers.filter(t => t.t > 0); for (const t of due) t.fn();
  const m = G.match;
  if (G.role && (pingT -= dt) <= 0) { pingT = 0.5; ui.match.ping(online.net.ping || null); }
  if (G.role === 'guest') { guestStep(dt); present(dt, sdt, 1); phaseTick(dt); return; }
  if (G.role) live.remotes.forEach((q, i) => { if (q.live && performance.now() - live.heard[i] > 600) live.remotes[i] = newInput(); });      // 對手的輸入斷了就先站著，不要一直往前跑
  G.acc += sdt; const sent = [];
  while (G.acc >= DT) {
    G.acc -= DT;
    playerIntent(intents[0]);
    for (const f of m.fighters) {
      const i = f.index; if (i === G.me) continue;
      if (G.people[i]) { if (live.remotes[i].live) takeInput(live.remotes[i], f, intents[i]); else Object.assign(intents[i], emptyIntent(), { yaw: f.yaw, pitch: f.pitch }); continue; }
      const a = m.frozen || m.over || f.dead ? null : G.brains[i]?.think(DT);
      if (a) Object.assign(intents[i], a); else Object.assign(intents[i], emptyIntent(), { yaw: f.yaw, pitch: f.pitch });
    }
    m.step(intents, DT);
    for (const e of m.drain()) { if (G.role) sent.push(e); onEvent(e); }
    G.pending = {};
  }
  if (G.role) hostSend(dt, sent);
  present(dt, sdt, G.acc / DT);
  phaseTick(dt);
}
