// 線上大廳：建房、加入、同步選角與準備、倒數。1v1 和四人大亂鬥共用；房主管座位，其他人照房主說的顯示。戰鬥中的封包轉交主程式
import { createNet, cleanCode, CODE_LEN } from './net.js';
import { fillFoes } from './rules.js';

export const VERSION = 11, COUNT = 3, HELLO = 8000;
const DIFF = ['easy', 'normal', 'hard'];
/* host: { chars, maps, difficulty(), paint(state), preload(chars, map), start({ role, size, seat, chars, people, map, difficulty }), message(m, 座位),
   back(文字), left(座位)：這個座位改由電腦接手, lost(文字, 是否在對戰中), inPlay(), toast(文字), beep() } */
export function createOnline(host, makeNet = createNet) {
  const okChar = c => host.chars.includes(c), okMap = m => host.maps.includes(m);
  // seats[k]：null 是空位；0 是房主。line：這一場的陣容（空位已補電腦），再來一局沿用
  const S = { stage: 'idle', role: null, code: '', error: '', size: 2, seat: 0, me: { char: host.chars[0], ready: false }, seats: [], map: host.maps[0], count: 0 };
  let timer = 0, load = 0, hello = new Map(), loaded = new Set(), votes = new Set(), line = null;
  const isHost = () => S.role === 'host', ffa = () => S.size > 2;
  const people = () => S.seats.map((q, i) => q ? i : -1).filter(i => i >= 0), rest = () => people().filter(i => i !== S.seat);
  const joined = () => rest().length > 0, allReady = () => joined() && people().every(i => i === 0 && ffa() || S.seats[i].ready);
  const view = () => ({
    stage: S.stage, role: S.role, code: S.code, error: S.error, size: S.size, seat: S.seat, map: S.map, count: S.count, me: { ...S.me },
    seats: S.seats.map(q => q && { ...q }), foe: S.size === 2 && S.seats[1 - S.seat] ? { ...S.seats[1 - S.seat] } : null,
    synced: joined(), canStart: allReady(), people: people().length, again: [votes.has(S.seat), rest().some(i => votes.has(i))], votes: votes.size,
  });
  const paint = () => host.paint(view());
  const stop = () => { clearTimeout(timer); load++; S.count = 0; loaded.clear(); };
  function reset(error = '') {
    stop(); for (const t of hello.values()) clearTimeout(t); hello.clear(); votes.clear(); line = null;
    Object.assign(S, { stage: 'idle', role: null, code: '', error, size: 2, seat: 0, seats: [] }); S.me.ready = false; paint();
  }
  const quit = error => { net.close(); reset(error); };
  const seatMe = () => { S.seats[S.seat] = S.me; };
  // 房主把整個房間的樣子告訴大家
  const tell = () => { for (const i of rest()) net.send({ t: 'room', size: S.size, map: S.map, you: i, seats: S.seats.map(q => q ? [q.char, q.ready ? 1 : 0] : 0) }, i); };
  const unready = () => { for (const q of S.seats) if (q) q.ready = false; };
  function readRoom(m) {
    if (![2, 4].includes(m.size) || !okMap(m.map) || !Array.isArray(m.seats) || m.seats.length !== m.size || !Number.isInteger(m.you) || m.you < 1 || m.you >= m.size) return false;
    if (!m.seats.every(q => q === 0 || (Array.isArray(q) && okChar(q[0]))) || !m.seats[0] || !m.seats[m.you]) return false;
    S.size = m.size; S.map = m.map; S.seat = m.you; S.me.ready = !!m.seats[m.you][1];
    S.seats = m.seats.map((q, i) => i === m.you ? S.me : q ? { char: q[0], ready: !!q[1] } : null);
    return true;
  }
  const waitHello = id => hello.set(id, setTimeout(() => { hello.delete(id); if (isHost()) net.kick(id); else quit('房主沒有回應，請再試一次'); }, HELLO));
  const greeted = id => { clearTimeout(hello.get(id)); hello.delete(id); };

  const net = makeNet({
    open(id) {
      waitHello(id);
      if (!isHost()) { S.stage = 'room'; S.seats = []; S.error = ''; net.send({ t: 'hi', v: VERSION, char: S.me.char }); paint(); }
    },
    lost(why, id) {
      greeted(id);
      const play = host.inPlay();
      if (!isHost() || !ffa()) { const room = S.stage === 'room'; if (isHost() && !S.seats[id]) return; net.close(); reset(); if (play || room) host.lost(why, play); return; }
      if (S.seats[id]) leave(id, play);
    },
    message(m, id) { if (isHost()) fromGuest(m, id); else fromHost(m); },
  });

  // 四人房有人離開：對戰中由電腦接手；大家都走了就回到房間等人
  function leave(id, play) {
    S.seats[id] = null; votes.delete(id); if (line) line.people[id] = false;
    if (!joined()) { S.stage = 'wait'; toRoom(); if (play) host.back('其他玩家都離開了，房間還開著'); else host.toast(`玩家 ${id + 1} 離開了`); return; }
    if (play) { net.send({ t: 'left', id }); host.left(id); paint(); tryAgain(); return; }
    if (S.count) { stop(); unready(); }      // 倒數中有人離開：取消，重新準備
    host.toast(`玩家 ${id + 1} 離開了`); tell(); paint();
  }

  function fromGuest(m, id) {
    if (m.t === 'hi') {
      if (S.seats[id]) return;
      greeted(id);
      if (m.v !== VERSION) { net.send({ t: 'hi', v: VERSION }, id); net.kick(id); host.toast('有人用不同版本的遊戲加入，已請對方更新'); return; }
      if (S.count || host.inPlay()) { net.send({ t: 'busy' }, id); net.kick(id); return; }
      S.seats[id] = { char: okChar(m.char) ? m.char : host.chars[0], ready: false }; S.stage = 'room'; tell(); paint(); return;
    }
    const q = S.seats[id]; if (!q) return;
    switch (m.t) {
      case 'pick': if (okChar(m.char) && !S.count && !q.ready) { q.char = m.char; tell(); paint(); } return;
      case 'ready': if (!S.count && !host.inPlay()) { q.ready = m.on === true; if (okChar(m.char)) q.char = m.char; tell(); paint(); if (!ffa()) tryCount(); } return;
      case 'loaded': if (S.count && m.n === load) { loaded.add(id); tryStart(); } return;
      case 'again': if (!host.inPlay()) return; votes.add(id); tellVotes(); tryAgain(); return;
      case 'lobby': unready(); toRoom(); if (host.inPlay()) host.back(ffa() ? `玩家 ${id + 1} 回到房間，大家一起回來了` : '對手回到房間'); return;
      default: host.message(m, id);
    }
  }
  function fromHost(m) {
    switch (m.t) {
      case 'full': quit('這個房間已經滿了'); return;
      case 'busy': quit('這個房間已經開打了，等他們打完再加入'); return;
      case 'hi': if (m.v !== VERSION) quit('雙方的遊戲版本不同，請重新整理網頁後再試'); return;
      case 'room':
        if (S.stage !== 'room' || !readRoom(m)) return;
        greeted(0); stop(); votes.clear(); paint(); if (host.inPlay()) host.back(ffa() ? '回到房間' : '對手回到房間'); return;
    }
    if (!joined()) return;
    switch (m.t) {
      // 房主宣布倒數，大家同時載入；都好了才開打
      case 'go':
        if (!okMap(m.map) || !Array.isArray(m.chars) || m.chars.length !== S.size || !m.chars.every(okChar) || !Array.isArray(m.people) || m.people.length !== S.size || !Number.isInteger(m.n)) return;
        S.map = m.map; line = { chars: m.chars, people: m.people.map(Boolean), difficulty: DIFF.includes(m.d) ? m.d : 'normal' };
        S.me.char = m.chars[S.seat]; S.seats.forEach((q, i) => { if (q) q.char = m.chars[i]; }); countdown(m.n); return;
      case 'start': if (line) begin(); return;
      case 'votes': if (Array.isArray(m.l)) { votes = new Set(m.l.filter(i => S.seats[i])); paint(); } return;
      case 'left': if (ffa() && m.id > 0 && m.id !== S.seat && S.seats[m.id]) { S.seats[m.id] = null; votes.delete(m.id); if (line) line.people[m.id] = false; if (host.inPlay()) host.left(m.id); paint(); } return;
      default: host.message(m, 0);
    }
  }

  function tryCount() {
    if (!isHost() || S.count || !allReady()) return;
    const have = S.seats.map(q => q?.char), bots = fillFoes(host.chars.filter(c => !have.includes(c)), null), d = host.difficulty?.();
    line = { chars: S.seats.map(q => q ? q.char : bots.pop()), people: S.seats.map(Boolean), difficulty: DIFF.includes(d) ? d : 'hard' };
    stop(); net.send({ t: 'go', chars: line.chars, people: line.people, map: S.map, d: line.difficulty, n: load }); countdown(load);
  }
  function countdown(n) {
    clearTimeout(timer); load = n; S.count = COUNT; for (const q of S.seats) if (q) q.ready = true; paint(); host.beep?.();
    const now = () => S.stage === 'room' && S.count && load === n;
    host.preload(line.chars, S.map).then(() => { if (!now()) return; if (isHost()) { loaded.add(0); tryStart(); } else net.send({ t: 'loaded', n }); }).catch(() => { if (now()) quit('角色或場地載入失敗，請再試一次'); });
    const step = () => { if (!now()) return; if (S.count > 1) { S.count--; paint(); host.beep?.(); timer = setTimeout(step, 1000); } else { S.count = -1; paint(); tryStart(); } };
    timer = setTimeout(step, 1000);
  }
  function tryStart() { if (isHost() && S.count === -1 && people().every(i => loaded.has(i))) { net.send({ t: 'start' }); begin(); } }
  function begin() { stop(); votes.clear(); unready(); paint(); host.start({ role: S.role, size: S.size, seat: S.seat, map: S.map, chars: [...line.chars], people: [...line.people], difficulty: line.difficulty }); }
  const tellVotes = () => { net.send({ t: 'votes', l: [...votes] }); paint(); };
  function tryAgain() { if (isHost() && line && joined() && people().every(i => votes.has(i))) { net.send({ t: 'start' }); begin(); } }
  function toRoom() { stop(); votes.clear(); if (isHost()) { unready(); tell(); } else S.me.ready = false; paint(); }

  return {
    net, state: S, paint, view,
    get connected() { return S.stage === 'room' && joined(); },
    async create(size = 2) {
      if (S.stage !== 'idle') return;
      Object.assign(S, { stage: 'opening', role: 'host', error: '', size: size === 4 ? 4 : 2, seat: 0, seats: Array(size === 4 ? 4 : 2).fill(null) }); seatMe(); paint();
      try { const code = await net.host(S.size - 1); if (!code || S.stage !== 'opening') return; S.code = code; S.stage = 'wait'; paint(); } catch (e) { quit(e.message); }
    },
    async join(text) {
      if (S.stage !== 'idle') return;
      const code = cleanCode(text); if (code.length !== CODE_LEN) { S.error = `房號是 ${CODE_LEN} 個英文或數字`; paint(); return; }
      S.stage = 'joining'; S.role = 'guest'; S.code = code; S.error = ''; paint();
      try { await net.join(code); } catch (e) { if (S.stage === 'joining') quit(e.message); }
    },
    leave() { quit(''); },
    pick(char) { if (!okChar(char) || S.count || S.me.ready) return false; if (S.me.char !== char) { S.me.char = char; if (isHost()) tell(); else net.send({ t: 'pick', char }); } return true; },
    setMap(map) { if (S.role === 'guest' || S.count || !okMap(map)) return false; if (S.map !== map) { S.map = map; unready(); if (isHost()) tell(); paint(); } return true; },
    // 四人房的房主沒有「準備」，按下去就是開始
    ready() {
      if (!joined() || S.count) return;
      if (isHost() && ffa()) { tryCount(); return; }
      S.me.ready = !S.me.ready; if (isHost()) { tell(); paint(); tryCount(); } else { net.send({ t: 'ready', on: S.me.ready, char: S.me.char }); paint(); }
    },
    again() { if (!joined() || votes.has(S.seat)) return; votes.add(S.seat); if (isHost()) { tellVotes(); tryAgain(); } else { net.send({ t: 'again' }); paint(); } },
    // midway：還沒打完就離開。四人房的客方直接退出，讓電腦接手，不打斷其他人
    backToRoom(midway = false) { if (isHost()) toRoom(); else if (midway && ffa()) quit(''); else { net.send({ t: 'lobby' }); toRoom(); } },
  };
}
