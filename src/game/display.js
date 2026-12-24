// 畫面設定：解析度自動調整與視窗縮放
import { DEBUG, G, renderer, audio, fields, camera } from './core.js';
import { map } from './maps.js';

// 自動解析度：連續偏慢就降一級（最低 55%），維持流暢
export let baseRatio = 1, resScale = 1, slowT = 0, slowN = 0, resTry = null, resLock = false;
export function autoResolution(raw) {
  if (DEBUG || document.hidden || G.mode !== 'play' || G.paused || raw > 0.25) { slowT = slowN = 0; return; }
  slowT += raw; slowN++;
  if (slowT < 1.5) return;
  const avg = slowT / slowN, set = k => { resScale = k; renderer.setPixelRatio(baseRatio * k); };
  if (resTry && avg > resTry.avg * 0.92) { set(resTry.scale); resLock = true; }   // 降了也沒變快：瓶頸不在解析度，還原並停止嘗試
  else if (!resLock && avg > 1 / 42 && resScale > 0.56) { resTry = { avg, scale: resScale }; set(Math.max(0.55, resScale * 0.82)); }
  else resTry = null;
  if (resLock) resTry = null;
  slowT = slowN = 0;
}
export function applySettings(s) {
  audio.setVolume(s.volume ?? 0.8);
  const high = s.quality !== 'low';
  baseRatio = Math.min(devicePixelRatio || 1, high ? 2 : 1); resScale = 1; resTry = null; resLock = false; renderer.setPixelRatio(baseRatio);
  for (const q of Object.values(fields)) { q.stage.setQuality(high); q.fx.setQuality(high); } if (camera) resize();
}
export function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); map?.resize();
}
