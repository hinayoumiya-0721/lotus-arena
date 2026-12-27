// 點歌：每張地圖有預設歌曲，隨時可以切換，各地圖記住自己上次選的
import ikumyo from '../../assets/ikumyo-bgm.mp3';
import gods from '../../assets/gods-bgm.mp3';
import shinjuku from '../../assets/shinjuku-bgm.mp3';
import lotus from '../../assets/lotus-bgm.mp3';
import nikandao from '../../assets/nikandao-bgm.mp3';
import { PHASE } from '../rules.js';
import { G, audio, ui } from './core.js';

// gain：把各首歌的響度拉到差不多；mode：沒有音檔、由程式即時演奏的內建曲
const file = (id, name, data, gain) => ({ id, name, gain, blob: data?.byteLength ? new Blob([data], { type: 'audio/mpeg' }) : null });
const FILES = [file('ikumyo', '育苗の小曲', ikumyo, 2.1), file('gods', 'GODS', gods, 1.13), file('gojo', '五條悟の小曲', shinjuku, 1), file('oldboy', '老男孩（DJ 版）', lotus, 1), file('nikandao', '你看到的我（DJ 版）', nikandao, 1.2)].filter(s => s.blob);
const BUILT = [{ id: 'temple', name: '內建配樂：古城', mode: 'battle' }, { id: 'neon', name: '內建配樂：新宿', mode: 'shinjuku' }, { id: 'calm', name: '內建配樂：輕音樂', mode: 'menu' }, { id: 'off', name: '關閉音樂', mode: 'off' }];
const DEFAULT = { lotus: ['ikumyo', 'temple'], shinjuku: ['gojo', 'neon'], sand_citadel: ['oldboy', 'temple'], emerald_rift: ['gods', 'temple'], tokyo_dome_live: ['nikandao', 'neon'], training: ['calm'] };
const STORE = 'lotus-songs';
let mine = null, loaded = null, picks = {}, fresh = true;
try { const o = JSON.parse(localStorage.getItem(STORE) || 'null'); if (o && typeof o === 'object') { picks = o; fresh = false; } } catch { /* 讀不到就用預設 */ }
const save = () => { fresh = false; try { localStorage.setItem(STORE, JSON.stringify(picks)); } catch { /* 無痕模式：只在這次有效 */ } };
const list = () => [...FILES, ...(mine ? [mine] : []), ...BUILT];
const keyNow = () => { if (G.mode === 'play') return G.train ? 'training' : G.map; const s = ui.selection; return s.mode === 'train' ? 'training' : s.map; };
const songOf = key => { const l = list(), find = id => l.find(s => s.id === id); for (const id of [picks[key], ...(DEFAULT[key] || DEFAULT.lotus)]) if (id && find(id)) return find(id); return BUILT[0]; };

function play(s) {
  if (!s.blob) { if (loaded) { audio.setCustomMusic(null, 'battle'); loaded = null; } audio.music(s.mode); return; }
  if (loaded !== s) {
    loaded = s;
    audio.setCustomMusic(s.blob, 'battle', s.gain).then(ok => { if (ok || loaded !== s) return; loaded = null; if (s !== mine) return; mine = null; for (const k in picks) if (picks[k] === 'mine') delete picks[k]; save(); ui.toast('這個音檔無法播放，改用原本的音樂'); ui.paintSong(); refresh(); });
  }
  audio.music('battle');
}
const live = () => G.mode === 'play' && G.phase !== PHASE.MATCH_END;
const refresh = () => { if (live()) play(songOf(keyNow())); };
/** 對戰開始：播這張地圖選的歌 */
export const playMapSong = () => play(songOf(keyNow()));
/** 設定面板要顯示的內容 */
export const songInfo = () => { if (!ui) return null; const l = list(), s = songOf(keyNow()); return { name: s.name, key: keyNow(), n: l.indexOf(s) + 1, total: l.length }; };
/** 切歌：1 下一首、-1 上一首。在選角畫面切歌會先試聽 */
export function stepSong(dir) {
  const key = keyNow(), l = list(), s = l[(l.indexOf(songOf(key)) + dir + l.length) % l.length];
  picks[key] = s.id; save(); if (G.mode !== 'play' || live()) play(s); ui.paintSong(); return s.name;
}
/** 關掉設定：選角畫面回到選單音樂 */
export const endPreview = () => { if (G.mode === 'select') audio.music('menu'); };
/** 加入自己的音檔；now：立刻套用到目前的地圖。old：舊版存檔曾經把它設成新宿的音樂 */
export function addSong(blob, name, now, old) {
  if (mine && loaded === mine) loaded = null;
  mine = { id: 'mine', name: name.replace(/\.[a-z0-9]{2,4}$/i, ''), blob, gain: 1 };
  if (now) { picks[keyNow()] = 'mine'; save(); if (G.mode !== 'play' || live()) play(mine); } else if (old && fresh) { picks.shinjuku = 'mine'; save(); }
  ui?.paintSong();
}
