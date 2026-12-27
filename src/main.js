// 遊戲入口：建立介面、操作與線上大廳，載入後進入選角。其餘流程在 game/ 資料夾
import { createUI, CHAR_IDS, MAPS } from './ui.js';
import { localize } from './i18n.js';
import { createOnline } from './online.js';
import { createInput } from './input.js';
import { PHASE } from './rules.js';
import { loadMods } from './mods.js';
import * as THREE from 'three';
import { setUI, uiRoot, G, audio, online, ui, setOnline, setInput, canvas, input, renderer, camera, DEBUG, live, intents, gltfs } from './game/core.js';
import { menuPose, toMenu, placeMenuCamera } from './game/menu.js';
import { startMatch } from './game/match.js';
import { resume, pause, frame, loop } from './game/loop.js';
import { resetTraining } from './game/practice.js';
import { loadModFile, resetMods, ensureGlb, mapKey, applyMods, warmRest, mods } from './game/assets.js';
import { applySettings, resize } from './game/display.js';
import { addSong, stepSong, songInfo, endPreview } from './game/songs.js';
import { onNet, seatLeft } from './game/online-match.js';
import { stage, fx, lasers, useMap } from './game/maps.js';

// ---------------------------------------------------------------- 載入
async function boot() {
  localize(uiRoot); localize(document.querySelector('title'));
  setUI(createUI(uiRoot, {
    onSelect: s => { if (G.mode === 'select') menuPose(s); },
    onStart: s => { audio.unlock(); startMatch(s.char, s.difficulty, s.foe, s.map, s.train, s.mode === 'ffa' ? { foes: s.foes } : s.mode === 'duo' ? { duo: true, foes: s.foes } : {}); },
    onRestart: () => { audio.unlock(); if (G.train) { resume(); resetTraining(); } else if (G.role) online.again(); else startMatch(G.char, G.difficulty, G.foe, G.map, null, G.opt); },
    onMenu: () => { if (G.role) online.backToRoom(!G.ended); toMenu(); },
    onLobby: (act, v) => { audio.unlock(); ({ create: online.create, join: online.join, leave: online.leave, pick: online.pick, map: online.setMap, ready: online.ready })[act](v); },
    onMusicFile: (b, name, now, old) => addSong(b, name, now, old), onSong: dir => { audio.unlock(); return stepSong(dir); }, songInfo: () => songInfo(), onSettingsClosed: () => endPreview(),
    onModFile: f => loadModFile(f), onModReset: () => resetMods(),
    onResume: () => resume(),
    onTrain: t => { if (G.train) { Object.assign(G.train, t); G.match.training.noCd = G.train.noCd; if (t.difficulty) G.train.brain = null; } },
    onSettings: s => applySettings(s),
    onSound: n => { audio.unlock(); audio.play(n); },
  }));
  ui.setLoading(0.1, '喚醒戰場');
  setOnline(createOnline({
    chars: CHAR_IDS, maps: MAPS.map(([m]) => m), paint: s => ui.setLobby(s), toast: t => ui.toast(t), inPlay: () => G.mode === 'play' && !!G.role, beep: () => audio.play('count'), difficulty: () => ui.difficulty,
    preload: (chars, m) => Promise.all([...chars.map(ensureGlb), ensureGlb(mapKey(m))]),
    start: ({ role, seat, chars, people, map: m, difficulty }) => startMatch(chars[seat], difficulty, chars[seat ? 0 : 1], m, null, { role, seat, chars, people }),
    message: (m, from) => onNet(m, from), left: i => seatLeft(i),
    back: t => { if (G.mode === 'play' && G.role) toMenu(); ui.toast(t); },
    lost: (why, play) => { if (G.mode === 'play' && G.role) toMenu(); ui.match.notice(/房主/.test(why) ? '房主已離開' : '對手已斷線', play ? `${why}，這場對戰已結束。` : `${why}，房間已關閉。`); },
  }));
  online.paint();
  setInput(createInput(canvas, ui, uiRoot));
  input.onLockLost = () => { if (G.mode === 'play' && !G.paused && G.phase !== PHASE.MATCH_END) pause(); };
  const tick = () => new Promise(r => setTimeout(r, 0));
  const sel = { char: 'nailong', foe: 'kangshen', map: 'lotus', ...ui.selection };
  await tick(); await ensureGlb(sel.char);
  ui.setLoading(0.5, '準備角色模型'); await tick();
  await ensureGlb(mapKey(sel.map));
  ui.setLoading(0.82, '開啟競技場'); await tick();
  // 上次套用的 Mod：讀不到或壞掉時用預設外觀，不影響開始遊戲
  let modNote = '';
  try {
    const saved = await loadMods();
    if (saved && Object.keys(saved).length) {
      await Promise.all(Object.keys(saved).map(id => ensureGlb(id)));
      await applyMods(saved);
      modNote = '已套用上次載入的 Mod';
    }
  } catch { modNote = '上次的 Mod 無法讀取，已改用預設外觀'; }
  ui.setLoading(1, '');            // 要在 toMenu 之前：setLoading 會切回載入畫面
  toMenu(sel);
  applySettings(ui.settings); placeMenuCamera(1); renderer.compile(stage.scene, camera);
  if (modNote) ui.toast(modNote);
  warmRest();
  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play' && !G.role && !G.paused && !G.match.over && !DEBUG) pause(); });

  if (DEBUG) window.__game = { G, camera, renderer, get match() { return G.match; }, get actors() { return live.actors; }, ui, input, get fx() { return fx; }, audio, startMatch, get stage() { return stage; }, get vm() { return live.vm; }, frame, THREE, intents, get online() { return online; }, get replica() { return live.replica; }, gltfs, get lasers() { return lasers; }, useMap, toMenu, loadModFile, resetMods, get mods() { return mods; }, ensureGlb };
  requestAnimationFrame(loop);
}
boot().catch(e => { console.error(e); ui?.setLoading?.(1, '載入失敗：' + e.message); });
