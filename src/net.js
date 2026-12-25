// 點對點連線（PeerJS）：房號配對、訊息收送、延遲量測、斷線偵測。不含任何遊戲規則
const SRC = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js', SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
export const CODE_LEN = 6, ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';     // 去掉容易看錯的 I L O 0 1
const PREFIX = 'lotusduel-v1-', PING = 1000, DEAD = 8000, JOIN_WAIT = 15000;
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);
export const makeCode = () => { const r = crypto.getRandomValues(new Uint32Array(CODE_LEN)); return Array.from(r, v => ABC[v % ABC.length]).join(''); };

// 直連不成時改走中繼。向發碼服務（server/turn-worker.js）拿短效通行碼；拿不到就只試直連，不擋住遊戲
const ICE_URL = 'https://summer-king-f968.tomori-yukihina.workers.dev/', STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }], ICE_KEEP = 3600e3;
let ice = null, iceAt = 0;
async function getIce() {
  if (ice && performance.now() - iceAt < ICE_KEEP) return ice;
  if (!ICE_URL) return STUN;
  try {
    const r = await fetch(ICE_URL, { signal: AbortSignal.timeout(5000) }), list = r.ok && (await r.json()).iceServers;
    if (Array.isArray(list) && list.length) { ice = list; iceAt = performance.now(); return ice; }
  } catch { /* 發碼服務沒有回應 */ }
  return STUN;
}

// 只在進入線上模式時才載入；失敗可以再試，不影響單機
let lib = null;
function loadPeer() {
  if (globalThis.Peer) return Promise.resolve(globalThis.Peer);
  return lib ||= new Promise((ok, no) => {
    const s = document.createElement('script'), fail = () => { clearTimeout(t); s.remove(); lib = null; no(Error('連線元件載入失敗，請確認網路後再試（單機模式不受影響）')); };
    const t = setTimeout(fail, 12000);
    s.src = SRC; s.integrity = SRI; s.crossOrigin = 'anonymous'; s.async = true;
    s.onload = () => { clearTimeout(t); globalThis.Peer ? ok(globalThis.Peer) : fail(); }; s.onerror = fail;
    document.head.appendChild(s);
  });
}

const WHY = {
  'peer-unavailable': '找不到這個房間，請確認房號，並請房主保持房間開啟', 'browser-incompatible': '這個瀏覽器不支援點對點連線',
  network: '連不上配對伺服器，請檢查網路', 'server-error': '配對伺服器暫時沒有回應，請稍後再試', 'socket-error': '配對伺服器連線中斷，請再試一次', 'socket-closed': '配對伺服器連線中斷，請再試一次', webrtc: '無法建立點對點連線，可能被網路環境擋下',
};

// 背景分頁的計時器會被瀏覽器放慢，改由 Worker 計時
export function createTicker(ms, fn) {
  let w = null, id = 0;
  try { const u = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' })); w = new Worker(u); URL.revokeObjectURL(u); w.onmessage = fn; w.onerror = () => { w = null; id ||= setInterval(fn, ms); }; }
  catch { id = setInterval(fn, ms); }
  return { stop() { if (w) { w.onmessage = null; w.terminate(); w = null; } clearInterval(id); id = -1; } };
}

// 房主可以同時接多位朋友：每位朋友一個座位編號（1 起算）；客方只連房主，房主的編號是 0
// on: { open(座位), message(obj, 座位), lost(文字, 座位) }
export function createNet(on) {
  const conns = new Map();      // 座位 → { c, opened, heard, ping, tick, kick }
  let peer = null, gen = 0, seats = 1, shut = '';
  const say = (c, o) => { if (c?.open) try { c.send(o); } catch { /* 即將觸發斷線處理 */ } };
  const live = () => [...conns.values()].filter(q => q.opened);
  const net = {
    role: null, code: '',
    get connected() { return live().length > 0; },
    get ping() { return Math.max(0, ...live().map(q => q.ping)); },      // 房主看到的是最慢的那一位
    set shut(why) { shut = why; },      // 不接新的人時填原因（例如已經開打）

    async host(max = 1) {
      net.close(); const me = ++gen; net.role = 'host'; seats = max; shut = '';
      const [Peer, servers] = await Promise.all([loadPeer(), getIce()]); if (me !== gen) return null;
      for (let k = 0; k < 5; k++) {
        const code = makeCode();
        try { await openPeer(Peer, PREFIX + code, me, servers); } catch (e) { if (e.type === 'unavailable-id') continue; throw e; }
        if (me !== gen) return null;
        net.code = code;
        peer.on('connection', c => {
          if (me !== gen) { c.close(); return; }
          let id = 1; while (conns.has(id)) id++;
          // 上一次還沒連成就換新的，朋友才能馬上重試；已經連上的才算滿
          if (id > seats) { const old = [...conns].find(([, q]) => !q.opened); if (old) { id = old[0]; drop(id); } }
          if (shut || id > seats) { const t = shut || 'full'; c.on('open', () => { say(c, { t }); setTimeout(() => c.close(), 400); }); return; }
          attach(c, me, id);
        });
        return code;
      }
      throw Error('房號產生失敗，請再試一次');
    },

    async join(code) {
      net.close(); const me = ++gen; net.role = 'guest'; net.code = code;
      const [Peer, servers] = await Promise.all([loadPeer(), getIce()]); if (me !== gen) return;
      await openPeer(Peer, undefined, me, servers); if (me !== gen) return;
      await new Promise((ok, no) => {
        const t = setTimeout(() => no(Error('連線逾時：對方沒有回應，或網路環境擋下了點對點連線')), JOIN_WAIT);
        peer.on('error', e => { clearTimeout(t); no(Error(WHY[e.type] || '連線失敗，請再試一次')); });
        attach(peer.connect(PREFIX + code, { reliable: true, serialization: 'json' }), me, 0, () => { clearTimeout(t); ok(); });
      });
    },

    // 不指定座位就送給所有人；light：可以略過的訊息（快照），對方來不及收時就不送
    send(o, id, light = false) { for (const [k, q] of conns) if (q.opened && (id === undefined || id === k) && !(light && (q.c.dataChannel?.bufferedAmount || 0) > 48000)) say(q.c, o); },
    // 請某一位離開；先留時間讓最後一則訊息送出去
    kick(id) { drop(id, 400); },

    close() {
      gen++; const list = [...conns.values()], p = peer, open = list.some(q => q.c.open);
      for (const q of list) { q.tick?.stop(); clearTimeout(q.wait); say(q.c, { t: 'bye' }); }
      conns.clear(); peer = null; net.role = null; net.code = '';
      // 留一點時間讓道別送出去
      if (list.length || p) setTimeout(() => { for (const q of list) try { q.c.close(); } catch { /* 已關閉 */ } try { p?.destroy(); } catch { /* 已關閉 */ } }, open ? 120 : 0);
    },
  };
  function drop(id, wait = 0) {
    const q = conns.get(id); if (!q) return; conns.delete(id); q.tick?.stop(); clearTimeout(q.wait);
    setTimeout(() => { try { q.c.close(); } catch { /* 已關閉 */ } }, wait); revive(gen);
  }
  // 還有空位時，和配對伺服器斷線就重連；客方連上房主後就不再需要它
  const wanted = () => net.role === 'host' ? live().length < seats : !conns.size;
  function revive(me) { const p = peer; if (me === gen && p?.disconnected && !p.destroyed && wanted()) try { p.reconnect(); } catch { /* 下次再試 */ } }

  function openPeer(Peer, id, me, iceServers) {
    return new Promise((ok, no) => {
      const p = peer = new Peer(id, { debug: 0, config: { iceServers } }), t = setTimeout(() => bad(Error(WHY['server-error'])), 12000);
      const bad = e => { clearTimeout(t); try { p.destroy(); } catch { /* 已關閉 */ } if (peer === p) peer = null; const x = Error(WHY[e.type] || e.message || '連線失敗'); x.type = e.type; no(x); };
      p.once('open', () => { clearTimeout(t); p.off('error', bad); p.on('error', () => {}); ok(); });
      p.on('error', bad);
      p.on('disconnected', () => { if (me === gen && wanted() && !p.destroyed) setTimeout(() => revive(me), 1500); });
    });
  }

  function attach(c, me, id, ready) {
    const q = { c, opened: false, heard: 0, ping: 0, tick: null, wait: 0 }; conns.set(id, q);
    const mine = () => me === gen && conns.get(id) === q;
    const lost = why => { if (!mine()) return; const was = q.opened; if (net.role === 'host') drop(id); else net.close(); if (was) on.lost(why, id); };
    q.wait = setTimeout(() => { if (!q.opened && mine() && net.role === 'host') drop(id); }, JOIN_WAIT);
    c.on('open', () => {
      if (!mine()) { c.close(); return; }
      clearTimeout(q.wait); q.opened = true; q.heard = performance.now(); let sent = 0, woke = q.heard;
      q.tick = createTicker(PING / 2, () => {
        const now = performance.now();
        // 自己的分頁剛被瀏覽器凍結過：先收完排隊的訊息，不要立刻判定對方斷線
        if (now - woke > 2500) q.heard = Math.max(q.heard, now - DEAD / 2);
        woke = now;
        if (now - q.heard > DEAD) { lost('連線中斷'); return; }
        if (now - sent >= PING - 50) { sent = now; say(c, { t: 'p', n: Math.round(now) }); }
      });
      ready?.(); on.open(id);
    });
    c.on('data', m => {
      if (!mine() || !m || typeof m !== 'object') return;
      q.heard = performance.now();
      if (m.t === 'p') say(c, { t: 'q', n: m.n });
      else if (m.t === 'q') { const v = q.heard - m.n; if (v >= 0 && v < 20000) q.ping = q.ping ? q.ping * 0.7 + v * 0.3 : v; }
      else if (m.t === 'bye') lost(id ? '對手離開了' : '房主離開了');
      else on.message(m, id);
    });
    c.on('close', () => lost('連線中斷')); c.on('error', () => lost('連線中斷'));
  }

  addEventListener('pagehide', () => { if (conns.size || peer) try { for (const q of conns.values()) { say(q.c, { t: 'bye' }); q.c.close(); } peer?.destroy(); } catch { /* 正在離開 */ } });
  return net;
}
