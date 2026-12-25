// 線上大廳：建房、加入、同步選角與準備、倒數。戰鬥中的封包轉交主程式
import { createNet, cleanCode, CODE_LEN } from './net.js';

const VERSION = 10, COUNT = 3;
// host: { chars, maps, paint(state), preload(chars, map), start({ role, chars, map }), message(m), lost(文字), inPlay(), toast(文字) }
export function createOnline(host) {
  const okChar = c => host.chars.includes(c), okMap = m => host.maps.includes(m);
  const S = { stage: 'idle', role: null, code: '', error: '', me: { char: host.chars[0], ready: false }, foe: null, map: host.maps[0], count: 0 };
  let timer = 0, mine = false, theirs = false, again = [false, false], hello = 0;
  const paint = () => host.paint({ ...S, me: { ...S.me }, foe: S.foe && { ...S.foe }, again: [...again] });
  const stop = () => { clearTimeout(timer); S.count = 0; mine = theirs = false; };
  function reset(error = '') { stop(); clearTimeout(hello); Object.assign(S, { stage: 'idle', role: null, code: '', error, foe: null }); S.me.ready = false; again = [false, false]; paint(); }
  const greet = () => net.send({ t: 'hi', v: VERSION, char: S.me.char, ...(S.role === 'host' ? { map: S.map } : {}) });

  const net = createNet({
    open() { S.stage = 'room'; S.foe = null; S.error = ''; greet(); paint(); hello = setTimeout(() => { if (S.stage === 'room' && !S.foe) { net.close(); reset('對手沒有回應，請再試一次'); } }, 8000); },
    lost(why) { const play = host.inPlay(), room = S.stage === 'room'; reset(); if (play || room) host.lost(why, play); },
    message(m) {
      switch (m.t) {
        case 'full': net.close(); reset('這個房間已經有兩個人了'); return;
        case 'hi':
          if (S.stage !== 'room') return;
          if (m.v !== VERSION) { net.close(); reset('雙方的遊戲版本不同，請用同一份檔案'); return; }
          clearTimeout(hello); S.foe = { char: okChar(m.char) ? m.char : host.chars[0], ready: false }; if (S.role === 'guest' && okMap(m.map)) S.map = m.map; paint(); return;
      }
      if (!S.foe) return;
      switch (m.t) {
        case 'pick': if (okChar(m.char) && !S.count && !S.foe.ready) { S.foe.char = m.char; paint(); } return;
        case 'map': if (S.role === 'guest' && okMap(m.map) && !S.count) { S.map = m.map; S.me.ready = S.foe.ready = false; paint(); } return;
        case 'ready': if (!S.count) { S.foe.ready = m.on === true; if (okChar(m.char)) S.foe.char = m.char; paint(); tryCount(); } return;
        // 房主宣布倒數，兩邊同時載入；都好了才開打
        case 'go': if (S.role === 'guest' && okMap(m.map) && Array.isArray(m.chars) && m.chars.every(okChar) && m.chars.length === 2) { S.map = m.map; S.foe.char = m.chars[0]; S.me.char = m.chars[1]; countdown(); } return;
        case 'loaded': if (S.role === 'host' && S.count) { theirs = true; tryStart(); } return;
        case 'start': if (S.role === 'guest') begin(); return;
        case 'again': again[1] = true; paint(); tryAgain(); return;
        case 'lobby': toRoom(); if (host.inPlay()) host.back('對手回到房間'); return;
        default: host.message(m);
      }
    },
  });

  const chars = () => S.role === 'host' ? [S.me.char, S.foe.char] : [S.foe.char, S.me.char];
  function tryCount() { if (S.role === 'host' && S.foe?.ready && S.me.ready && !S.count) { net.send({ t: 'go', chars: chars(), map: S.map }); countdown(); } }
  function countdown() {
    stop(); S.count = COUNT; S.me.ready = S.foe.ready = true; paint(); host.beep?.();
    host.preload(chars(), S.map).then(() => { if (S.stage !== 'room' || !S.count) return; if (S.role === 'host') { mine = true; tryStart(); } else net.send({ t: 'loaded' }); }).catch(() => { net.close(); reset('角色或場地載入失敗，請再試一次'); });
    const step = () => { if (S.stage !== 'room' || !S.count) return; if (S.count > 1) { S.count--; paint(); host.beep?.(); timer = setTimeout(step, 1000); } else { S.count = -1; paint(); tryStart(); } };
    timer = setTimeout(step, 1000);
  }
  function tryStart() { if (S.role === 'host' && S.count === -1 && mine && theirs) { net.send({ t: 'start' }); begin(); } }
  function begin() { const c = chars(); stop(); again = [false, false]; S.me.ready = S.foe.ready = false; host.start({ role: S.role, chars: c, map: S.map }); }
  function tryAgain() { if (S.role === 'host' && again[0] && again[1]) { net.send({ t: 'start' }); begin(); } }
  function toRoom() { stop(); again = [false, false]; S.me.ready = false; if (S.foe) S.foe.ready = false; paint(); }

  return {
    net, state: S, paint,
    get connected() { return S.stage === 'room' && !!S.foe; },
    async create() {
      if (S.stage !== 'idle') return;
      S.stage = 'opening'; S.role = 'host'; S.error = ''; paint();
      try { const code = await net.host(); if (!code || S.stage !== 'opening') return; S.code = code; S.stage = 'wait'; paint(); } catch (e) { net.close(); reset(e.message); }
    },
    async join(text) {
      if (S.stage !== 'idle') return;
      const code = cleanCode(text); if (code.length !== CODE_LEN) { S.error = `房號是 ${CODE_LEN} 個英文或數字`; paint(); return; }
      S.stage = 'joining'; S.role = 'guest'; S.code = code; S.error = ''; paint();
      try { await net.join(code); } catch (e) { if (S.stage === 'joining') { net.close(); reset(e.message); } }
    },
    leave() { net.close(); reset(); },
    pick(char) { if (!okChar(char) || S.count || S.me.ready) return false; if (S.me.char !== char) { S.me.char = char; net.send({ t: 'pick', char }); } return true; },
    setMap(map) { if (S.role === 'guest' || S.count || !okMap(map)) return false; if (S.map !== map) { S.map = map; S.me.ready = false; if (S.foe) S.foe.ready = false; net.send({ t: 'map', map }); paint(); } return true; },
    ready() { if (!S.foe || S.count) return; S.me.ready = !S.me.ready; net.send({ t: 'ready', on: S.me.ready, char: S.me.char }); paint(); tryCount(); },
    again() { if (!S.foe || again[0]) return; again[0] = true; net.send({ t: 'again' }); paint(); tryAgain(); },
    backToRoom() { net.send({ t: 'lobby' }); toRoom(); },
  };
}
