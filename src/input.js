// 輸入層：鍵盤＋滑鼠（指標鎖定，不可用時改為拖曳視角）與觸控（浮動搖桿、按鈕、滑動視角）。
import { icon } from './ui.js';
import { actionOf, keyText } from './keys.js';

const MOUSE_K = 0.0022;    // 鎖定時每像素弧度（再乘靈敏度）
const DRAG_K = 0.0042;     // 未鎖定、按住拖曳時
const TOUCH_K = 0.0052;    // 觸控滑動
const ARROW_K = 2.1;       // 方向鍵轉視角，弧度／秒
const TAP_PX = 7;          // 位移小於此值算點擊
const STICK_R = 54;        // 搖桿半徑（px）
const DEAD = 0.14;

const FIXED = new Set(['Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);      // 固定用途的鍵；其餘看 keys.js 的對照表

// 各角色的觸控鈕：[圖示, 標籤]；沒列出的鈕會隱藏。hold＝按住有意義（蓄力、連射），拖曳模式下一按就算
const TOUCH = {
  nailong: { primary: ['charge', '衝撞'], secondary: ['slam', '壓頂'], e: ['pound', '震擊'], g: ['rock', '滾石'] },
  kangshen: { hold: true, primary: ['sniper', '按住瞄準'], secondary: ['dash', '瞬移'], e: ['gesture', '手勢'], g: ['flash', '閃光彈'], swap: ['pistol', '換槍'] },
  jiyue: { primary: ['push', '赫'], secondary: ['buffer', '無下限'], e: ['collapse', '茈'], g: ['well', '蒼'] },
  faker: { hold: true, primary: ['arc', '脈衝'], secondary: ['gflash', '閃現'], e: ['guards', '禁軍牆'], g: ['hush', '噓'] },
  slash_fighter: { hold: true, primary: ['dismantle', '解'], secondary: ['cleave', '捌'], e: ['shrine', '領域'] },
  donk: { hold: true, primary: ['spray', '連射'], secondary: ['slide', '滑步'], e: ['pop', '瞬閃'], g: ['roar', '咆哮'] },
  niko: { hold: true, primary: ['ak', 'AK'], secondary: ['strafe', '急停'], swap: ['deagle', '換槍'] },
  iron_warrior: { hold: true, hold2: true, primary: ['smash', '打擊'], secondary: ['bulwark', '開闢'], e: ['rampage', '全盛'] },
  melody_support: { hold: true, primary: ['note', '忘情音波'], secondary: ['aegis', '巨星護盾'], e: ['finale', '恭喜發財'] },
  defense_dragon: { hold: true, primary: ['token', '吐字'], secondary: ['policy', '拒答盾'], e: ['quota', '思考'] },
  arcane_mage: { hold: true, primary: ['mbolt', '魔彈'], secondary: ['blink', '閃爍'], e: ['meteor', '爆裂'] },
  misumi_uika: { hold: true, primary: ['guitar', '掃弦'], secondary: ['barrier', '路障'], e: ['log', '滾木'] },
  bin_toplaner: { hold: true, primary: ['lamp', '二刀流'], secondary: ['counter', '開轉'], e: ['risingsun', '太陽升起'] },
  hatsune_miku: { hold: true, primary: ['leek', '甩蔥'], secondary: ['notedash', '音階衝'], e: ['sonicbeam', '音浪'] },
  lao_da: { hold: true, primary: ['fadeaway', '跳投'], secondary: ['elbow', '肘擊'], e: ['airdunk', '墜擊'] },
  theshy_top: { hold: true, primary: ['soulspear', '擲矛'], secondary: ['darkin', '重砸'], e: ['godfall', '下凡'] },
};

export function createInput(canvas, ui, touchRootEl) {
  // ── 觸控層 ──
  const layer = document.createElement('div');
  layer.className = 'vs-touch';
  const btn = (act, ic, label, cd) => `<div class="tb tb-${act}" data-act="${act}" role="button" aria-label="${label}">${icon(ic)}${cd ? `<div class="cd"></div><b class="cdt"></b><div class="flash"></div><small>${label}</small>` : ''}</div>`;
  layer.innerHTML = `<div class="stick"><i class="ring"></i><i class="knob"></i></div>
    ${btn('primary', 'charge', '衝撞', true)}${btn('secondary', 'slam', '壓頂', true)}${btn('e', 'gesture', '手勢', true)}${btn('jump', 'jump', '跳躍')}
    ${btn('g', 'flash', '閃光彈', true)}${btn('swap', 'pistol', '換槍')}
    ${btn('view', 'view', '切換視角')}${btn('pause', 'pause', '暫停')}
    <div class="tb tb-f" data-act="f" role="button">${icon('door')}<span>轉動石門</span></div>`;
  (touchRootEl || document.body).appendChild(layer);
  const $ = (s) => layer.querySelector(s);
  const stickEl = $('.stick'), knobEl = $('.knob'), fBtn = $('.tb-f'), fTxt = $('.tb-f span');
  const btnEl = {};
  let muted = false;
  layer.querySelectorAll('.tb').forEach((b) => { btnEl[b.dataset.act] = b; });
  ui.setSkillViews?.({ primary: btnEl.primary, secondary: btnEl.secondary, e: btnEl.e, g: btnEl.g });
  canvas.style.touchAction = 'none';

  // ── 狀態 ──
  let active = false;
  let char = 'nailong';
  let touchMode = !!globalThis.matchMedia?.('(pointer: coarse)').matches;
  let lastTouch = -1e9;
  let lookX = 0, lookY = 0;
  let hintOn = false;
  let second = false;                     // 右鍵／技能鈕按住中（舉盾用）
  const held = Object.create(null);       // 沒綁動作的方向鍵：e.code → bool
  const downs = Object.create(null);      // 按住中的鍵或滑鼠鍵 → 動作
  // 按住類：down 為實際狀態；press／release 為待回報的邊緣；shown 表示「按下」已回報
  const mkHold = () => ({ down: false, press: false, release: false, shown: false });
  const primary = mkHold(), jump = mkHold();
  const edge = { secondary: false, shift: false, e: false, f: false, v: false, esc: false, g: false, r: false, h: false, swap: false, slot: 0, song: 0 };
  const drag = [0, 1, 2].map(() => ({ on: false, x: 0, y: 0, moved: 0, swallow: false, live: false }));
  const touches = new Map();              // pointerId → { act, x, y, look }
  const stick = { id: -1, ox: 0, oy: 0, x: 0, y: 0 };

  const press = (h) => { if (!h.down) { h.down = true; h.press = true; } };
  const release = (h) => { if (h.down) { h.down = false; h.release = true; } };
  const holding = (id) => { for (const k in downs) if (downs[k] === id) return true; return false; };
  // 動作按下、放開：鍵盤和滑鼠共用
  const EDGE = { dash: 'shift', alt: 'secondary', e: 'e', use: 'f', view: 'v', g: 'g', r: 'r', boxes: 'h', swap: 'swap' };
  const actDown = (code, id) => {
    downs[code] = id;
    if (id === 'jump') press(jump); else if (id === 'fire') press(primary); else if (id === 'song' || id === 'songb') edge.song = id === 'song' ? 1 : -1; else if (id[0] === 's' && id.length === 2) edge.slot = +id[1]; else if (EDGE[id]) edge[EDGE[id]] = true;
  };
  const actUp = (code) => {
    const id = downs[code]; delete downs[code];
    if (id === 'jump' && !holding('jump')) release(jump); else if (id === 'fire' && !holding('fire')) release(primary);
    return id;
  };
  const cancel = (h) => { h.down = h.press = h.release = h.shown = false; };

  // 全部放開且不回報 primaryReleased：主程式據此取消蓄力而不是開槍
  const clearAll = () => {
    for (const k in held) held[k] = false;
    for (const k in downs) delete downs[k];
    cancel(primary); cancel(jump); second = false;
    edge.secondary = edge.shift = edge.e = edge.f = edge.v = edge.esc = edge.g = edge.r = edge.h = edge.swap = false; edge.slot = edge.song = 0;
    lookX = lookY = 0;
    for (const d of drag) d.on = false;
    for (const p of touches.values()) if (p.act) btnEl[p.act].classList.remove('down');
    touches.clear();
    stick.id = -1; stick.x = stick.y = 0;
    showStick(false);
  };

  // ── 指標鎖定 ──
  // idle：可鎖定但目前沒鎖；pending：請求中（含 Esc 後的安靜重試）；locked；drag：環境不支援，改用拖曳
  const canLock = typeof canvas.requestPointerLock === 'function';
  let lock = canLock ? 'idle' : 'drag';
  let hardFail = !canLock;    // 確定不支援（沒有 API 或 iframe 沙箱），不再嘗試
  let want = false;
  let tries = 0, retryT = 0, reqAt = -1e9, reqId = 0, failedId = 0, lockedAt = 0;
  let toldDrag = false, notified = false;
  let raw = true;             // 先要求不經系統加速的原始位移，不支援再退回

  const isLocked = () => document.pointerLockElement === canvas;
  const lost = () => {
    if (notified) return;
    notified = true;
    want = false;
    clearTimeout(retryT);
    clearAll();
    input.onLockLost?.();
  };
  const goDrag = (hard) => {
    clearTimeout(retryT);
    lock = 'drag';
    hardFail = hardFail || hard;
    if (!toldDrag && !touchMode) { toldDrag = true; ui.toast?.(keyText('這裡無法鎖定滑鼠：按住拖曳轉視角，點一下左鍵攻擊')); }
  };
  const fail = (id, err) => {
    if (id !== reqId || id === failedId || !want || lock !== 'pending' || isLocked()) return;
    failedId = id;
    if (raw && err?.name === 'NotSupportedError') { raw = false; request(); return; }
    if (/sandbox/i.test(err?.message || '')) { goDrag(true); return; }
    clearTimeout(retryT);
    // 沒有使用者操作就不能鎖定（例如用 Esc 關閉暫停）：等玩家點畫面，不當成不支援
    if (navigator.userActivation && !navigator.userActivation.isActive) { lock = 'idle'; return; }
    // Esc 解除後約 1.3 秒內瀏覽器會拒絕，安靜重試到約 2.6 秒
    // WrongDocumentError 是內嵌檢視不支援鎖定，試兩次就改用拖曳，之後點畫面仍會再試
    if (++tries < (err?.name === 'WrongDocumentError' ? 2 : 7)) retryT = setTimeout(() => { if (want && !isLocked()) request(); }, 380);
    else goDrag(false);
  };
  function request() {
    if (hardFail || touchMode) return;
    lock = 'pending';
    const id = ++reqId;
    reqAt = performance.now();
    clearTimeout(retryT);
    retryT = setTimeout(() => fail(id, null), 1500);     // 有些環境既不成功也不回報失敗
    try {
      const p = raw ? canvas.requestPointerLock({ unadjustedMovement: true }) : canvas.requestPointerLock();
      if (p && p.catch) p.catch((err) => fail(id, err));
    } catch (err) { fail(id, err); }
  }
  // 事件不帶原因，稍等一下讓帶原因的 Promise 先處理
  document.addEventListener('pointerlockerror', () => { const id = reqId; setTimeout(() => fail(id, null), 60); });
  document.addEventListener('pointerlockchange', () => {
    if (isLocked()) {
      if (!want || touchMode) { document.exitPointerLock(); return; }
      clearTimeout(retryT);
      lock = 'locked';
      lockedAt = performance.now();
      tries = 0;
      notified = false;
      smooth = 0; suspect = false;
      for (const d of drag) d.on = false;
    } else if (lock === 'locked') {
      lock = 'idle';
      if (want) lost(); else clearAll();
    }
  });
  // 之前鎖定失敗但原因不明時，玩家點畫面就再試一次，失敗也不打擾
  const retryQuietly = () => {
    if (performance.now() - reqAt < 3000) return;
    reqAt = performance.now();
    try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* 維持拖曳模式 */ }
  };

  // ── 滑鼠 ──
  // 部分瀏覽器在鎖定時偶爾送出一次性的大跳動：遠大於近期幅度的單一事件先丟棄，連續兩次才視為真的甩動
  let smooth = 0, suspect = false;
  const onLockedMove = (e) => {
    const mx = e.movementX || 0, my = e.movementY || 0;
    const mag = Math.abs(mx) + Math.abs(my);
    if (performance.now() - lockedAt < 60 && mag > 40) return;
    if (mag > 180 && mag > smooth * 6 + 90 && !suspect) { suspect = true; return; }
    suspect = false;
    smooth += (mag - smooth) * 0.35;
    const k = MOUSE_K * (ui.settings?.sens || 1);
    lookX += mx * k;
    lookY -= my * k;
  };
  const fromTouch = (e) => performance.now() - lastTouch < 900 || !!e.sourceCapabilities?.firesTouchEvents;
  // 介面容器會蓋住 canvas，所以只排除真正的控制項
  const onField = (t) => !t?.closest?.('button, input, label, a');

  addEventListener('mousedown', (e) => {
    if (!active || fromTouch(e)) return;
    const code = 'Mouse' + e.button, id = actionOf(code);
    if (lock === 'locked') {
      e.preventDefault();
      if (id) actDown(code, id);
      return;
    }
    if (!onField(e.target)) return;
    e.preventDefault();             // 避免選取、拖曳與中鍵自動捲動
    if (touchMode) setTouch(false);
    if (e.button !== 0 && e.button !== 2) return;
    const d = drag[e.button];
    d.on = true; d.x = e.clientX; d.y = e.clientY; d.moved = 0; d.live = false;
    d.swallow = lock !== 'drag';    // 這一下是用來鎖定滑鼠的，不出招
    if (!hardFail) {
      want = true;
      if (lock === 'drag') retryQuietly();
      else { if (lock !== 'pending') tries = 0; request(); }
    }
    if (!d.swallow && ((id === 'fire' && TOUCH[char].hold) || (id === 'alt' && TOUCH[char].hold2))) { d.live = true; actDown(code, id); }
  });
  addEventListener('mousemove', (e) => {
    if (!active) return;
    if (lock === 'locked') { onLockedMove(e); return; }
    let used = false;
    for (const d of drag) {
      if (!d.on) continue;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      const past = d.live || d.moved > TAP_PX;
      d.x = e.clientX; d.y = e.clientY;
      d.moved += Math.abs(dx) + Math.abs(dy);
      if (used || !past) continue;  // 兩鍵同時按住時位移只算一次
      used = true;
      const k = DRAG_K * (ui.settings?.sens || 1);
      lookX += dx * k;
      lookY -= dy * k;
    }
  });
  addEventListener('mouseup', (e) => {
    if (active && e.button > 2) e.preventDefault();   // 滑鼠側鍵不要觸發上一頁
    const code = 'Mouse' + e.button, was = actUp(code);
    if (was && lock === 'locked') return;
    const d = drag[e.button];
    if (!d?.on) return;
    d.on = false;
    if (!active) return;
    if (!d.live && !d.swallow && d.moved <= TAP_PX) { const id = actionOf(code); if (id) { actDown(code, id); actUp(code); } }
  });
  // 混合裝置：滑鼠真的動了就換回滑鼠版面
  let mouseTravel = 0;
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !touchMode) return;
    mouseTravel += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
    if (mouseTravel > 24 && performance.now() - lastTouch > 900) setTouch(false);
  });
  for (const t of ['contextmenu', 'auxclick', 'dragstart']) addEventListener(t, (e) => { if (active) e.preventDefault(); });

  // 滾輪換槍；觸控板一次滑動會送出很多事件，隔一小段時間才算下一次
  let wheelAt = 0;
  addEventListener('wheel', (e) => {
    if (!active) return;
    if (e.cancelable) e.preventDefault();
    const now = performance.now();
    if (Math.abs(e.deltaY) > 3 && now - wheelAt > 260) { wheelAt = now; edge.swap = true; }
  }, { passive: false });

  // ── 鍵盤 ──
  addEventListener('keydown', (e) => {
    // macOS 按住 Cmd 時收不到其他鍵的放開
    if (e.code === 'MetaLeft' || e.code === 'MetaRight') { for (const k in held) held[k] = false; for (const k in downs) if (!k.startsWith('Mouse')) actUp(k); return; }
    if (!active || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
    const id = actionOf(e.code);
    if (!id && !FIXED.has(e.code)) return;
    e.preventDefault();
    if (e.repeat || held[e.code] || downs[e.code]) return;
    if (id) { actDown(e.code, id); return; }
    held[e.code] = true;
    if (e.code === 'Escape') edge.esc = true;
  });
  addEventListener('keyup', (e) => {
    held[e.code] = false;
    if (actUp(e.code) && active) e.preventDefault();
  });

  // ── 失焦 ──
  addEventListener('blur', clearAll);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    if (active) lost(); else clearAll();
  });

  // ── 觸控 ──
  const scale = () => (innerWidth >= 900 && innerHeight >= 600 ? 1.25 : 1);   // 與 style.css 的 --k 相同
  function showStick(live, x = 0, y = 0) {
    stickEl.classList.toggle('live', live);
    stickEl.style.transform = live ? `translate(${x}px, ${y}px)` : '';
    knobEl.style.transform = '';
  }

  const beginTouch = (e) => {
    const act = e.target.closest?.('.vs-touch [data-act]')?.dataset.act || null;
    const p = { act, x: e.clientX, y: e.clientY, look: true };
    touches.set(e.pointerId, p);
    try { layer.setPointerCapture(e.pointerId); } catch { /* 合成事件或已結束的指標 */ }
    if (act) {
      btnEl[act].classList.add('down');
      if (act === 'primary') press(primary);
      else if (act === 'jump') press(jump);
      else if (act === 'secondary') edge.secondary = second = true;
      else if (act === 'e') edge.e = true;
      else if (act === 'f') edge.f = true;
      else if (act === 'g') edge.g = true;
      else if (act === 'swap') edge.swap = true;
      else if (act === 'view') edge.v = true;
      else if (act === 'pause') edge.esc = true;
    } else if (e.clientX < innerWidth * 0.44 && stick.id < 0) {
      p.look = false;
      stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.x = stick.y = 0;
      showStick(true, e.clientX, e.clientY);
    }
  };
  const moveTouch = (e) => {
    const p = touches.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (p.look) {                  // 空白處滑動，或按著按鈕拖曳瞄準
      const k = TOUCH_K * (ui.settings?.sens || 1);
      lookX += dx * k;
      lookY -= dy * k;
      return;
    }
    const r = STICK_R * scale();
    let sx = e.clientX - stick.ox, sy = e.clientY - stick.oy;
    const len = Math.hypot(sx, sy);
    if (len > r * 1.35) {          // 拖出太遠時底座跟著走，反向時不必拉很遠
      const f = 1 - (r * 1.35) / len;
      stick.ox += sx * f; stick.oy += sy * f;
      sx -= sx * f; sy -= sy * f;
      stickEl.style.transform = `translate(${stick.ox}px, ${stick.oy}px)`;
    }
    const l = Math.hypot(sx, sy) || 1;
    const m = Math.min(1, l / r);
    const mag = m <= DEAD ? 0 : (m - DEAD) / (1 - DEAD);
    stick.x = (sx / l) * mag;
    stick.y = (-sy / l) * mag;
    knobEl.style.transform = `translate(${(sx / l) * m * r}px, ${(sy / l) * m * r}px)`;
  };
  const endTouch = (e, cancelled) => {
    const p = touches.get(e.pointerId);
    if (!p) return;
    touches.delete(e.pointerId);
    if (p.act) {
      btnEl[p.act].classList.remove('down');
      if (p.act === 'primary') { if (cancelled) cancel(primary); else release(primary); }
      else if (p.act === 'jump') release(jump);
      else if (p.act === 'secondary') second = false;
    }
    if (e.pointerId === stick.id) { stick.id = -1; stick.x = stick.y = 0; showStick(false); }
  };

  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    lastTouch = performance.now();
    if (!touchMode) setTouch(true);
    if (!active || !onField(e.target)) return;
    e.preventDefault();             // 不再產生相容滑鼠事件
    beginTouch(e);
  }, { passive: false });
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' && active) { lastTouch = performance.now(); moveTouch(e); } });
  addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') { lastTouch = performance.now(); endTouch(e, false); } });
  addEventListener('pointercancel', (e) => { if (e.pointerType !== 'mouse') endTouch(e, true); });
  // iOS Safari：擋掉捲動、縮放與長按選取
  const block = (e) => { if (active && e.cancelable && onField(e.target)) e.preventDefault(); };
  for (const t of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, block, { passive: false });

  const applyLayer = () => layer.classList.toggle('on', active && touchMode);
  function setTouch(on) {
    touchMode = on;
    mouseTravel = 0;
    ui.setTouch?.(on);
    if (on) {
      want = false;
      clearTimeout(retryT);
      if (lock !== 'drag') lock = 'idle';     // 先改狀態，之後的 pointerlockchange 就不會清掉這次觸控
      if (isLocked()) document.exitPointerLock();
    }
    clearAll();
    applyLayer();
  }

  // ui.setPrompt 改變時顯示或隱藏石門鈕
  ui.onPrompt = (label) => {
    fBtn.classList.toggle('on', !!label);
    if (label && fTxt.src !== label) fTxt.textContent = fTxt.src = label;   // 比對原文：畫面上的字可能已轉成簡體
  };

  // ── 每幀輪詢（回傳同一個物件，不配置記憶體）──
  const out = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, primary: false, primaryPressed: false, primaryReleased: false, secondary: false, secondaryPressed: false, shiftPressed: false, jump: false, ePressed: false, fPressed: false, vPressed: false, escPressed: false, gPressed: false, rPressed: false, hPressed: false, swapPressed: false, slot: 0 };
  let lastPoll = 0;
  // 兩幀之間的快速點擊會先回報「按下」，下一次輪詢才回報「放開」，兩者都不會漏。1＝按下、2＝放開
  const readHold = (h) => {
    if (h.press && !h.shown) { h.press = false; h.shown = true; return 1; }
    if (h.release) { h.release = false; h.shown = false; return 2; }
    return 0;
  };

  const input = {
    onLockLost: null,
    get isTouch() { return touchMode; },
    get lockState() { return lock; },

    poll() {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastPoll) / 1000);
      lastPoll = now;

      let mx = (holding('right') ? 1 : 0) - (holding('left') ? 1 : 0) + stick.x;
      let my = (holding('fwd') ? 1 : 0) - (holding('back') ? 1 : 0) + stick.y;
      const l = Math.hypot(mx, my);
      if (l > 1) { mx /= l; my /= l; }
      out.moveX = mx; out.moveY = my;

      const ak = ARROW_K * dt;
      out.lookX = lookX + ((held.ArrowRight ? 1 : 0) - (held.ArrowLeft ? 1 : 0)) * ak;
      out.lookY = lookY + ((held.ArrowUp ? 1 : 0) - (held.ArrowDown ? 1 : 0)) * ak;
      lookX = lookY = 0;

      if (primary.press && primary.release && !primary.shown) {
        primary.press = primary.release = false;
        out.primaryPressed = true;
        out.primaryReleased = true;
        out.primary = false;
      } else {
        const p = readHold(primary);
        out.primaryPressed = p === 1;
        out.primaryReleased = p === 2;
        out.primary = p === 1 || (p === 0 && primary.down);
      }
      const j = readHold(jump);
      out.jump = j === 1 || (j === 0 && jump.down);

      out.secondary = second || holding('alt') || holding('dash'); out.secondaryPressed = edge.secondary; out.shiftPressed = edge.shift;
      out.ePressed = edge.e; out.fPressed = edge.f; out.vPressed = edge.v; out.escPressed = edge.esc;
      edge.secondary = edge.shift = edge.e = edge.f = edge.v = edge.esc = false;
      out.gPressed = edge.g; out.rPressed = edge.r; out.hPressed = edge.h; out.swapPressed = edge.swap; out.slot = edge.slot;
      out.song = edge.song; edge.g = edge.r = edge.h = edge.swap = false; edge.slot = edge.song = 0;

      const hint = active && !touchMode && lock === 'idle';
      if (hint !== hintOn) { hintOn = hint; ui.setLockHint?.(hint); }
      return out;
    },

    refreshLabels() { const c = char; char = null; this.setCharacter(c); },
    setCharacter(c) {
      if (!TOUCH[c] || (c === char && layer.dataset.char)) return;
      char = c;
      layer.dataset.char = c; delete layer.dataset.weapon;
      for (const act of ['primary', 'secondary', 'e', 'g', 'swap']) {
        const el = btnEl[act], b = TOUCH[c][act];
        el.hidden = !b;
        if (!b) continue;
        el.firstElementChild.outerHTML = icon(b[0]);
        const name = ui.shortName?.(c, act === 'swap' ? (c === 'niko' ? 'e' : 'pistol') : act) || b[1];     // Mod 改過的技能名
        el.setAttribute('aria-label', name);
        const s = el.querySelector('small');
        if (s) s.textContent = s.src = name;
      }
    },

    // 觸控攻擊鈕顯示手上的武器，換槍鈕顯示另一把
    setMuted(on) { if (on !== muted) layer.classList.toggle('muted', muted = on); },      // 被沉默：技能鈕鎖住變灰
    setHot(on) { layer.classList.toggle('hot', !!on); },      // 旋律歌者滿層：技能鈕發亮
    setWeapon(w, text = TOUCH[char].primary[1]) {
      if (w !== layer.dataset.weapon) {
        layer.dataset.weapon = w;
        btnEl.primary.firstElementChild.outerHTML = icon(w);
        if (char === 'kangshen') btnEl.swap.firstElementChild.outerHTML = icon(w === 'pistol' ? 'sniper' : 'pistol');
        else if (char === 'niko') btnEl.swap.firstElementChild.outerHTML = icon(w === 'deagle' ? 'ak' : 'deagle');
      }
      const s = btnEl.primary.querySelector('small');
      if (s.src !== text) s.textContent = s.src = text;
    },

    setActive(on) {
      on = !!on;
      if (on === active) return;
      active = on;
      if (on) notified = false;
      clearAll();
      applyLayer();
      if (!on) { hintOn = false; ui.setLockHint?.(false); }
    },

    // 需在使用者點擊的處理函式內呼叫（瀏覽器規定）
    lock() {
      if (touchMode) return;
      if (hardFail) { goDrag(true); return; }
      want = true;
      if (isLocked()) return;
      tries = 0;
      request();
    },
    unlock() {
      want = false;
      clearTimeout(retryT);
      if (lock === 'pending') lock = 'idle';
      if (isLocked()) document.exitPointerLock();
    },
  };
  input.setCharacter('nailong');
  return input;
}
