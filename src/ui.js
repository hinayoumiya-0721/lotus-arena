// 遊戲介面：載入、選角、戰鬥 HUD、暫停、結算。樣式在 style.css，由主程式自行注入。
import { createRoster } from './ui-roster.js';
import { fillFoes } from './rules.js';
import { createMatchUI } from './ui-match.js';
import { createFeedbackUI } from './ui-feedback.js';
import { createCodexUI } from './ui-codex.js';
import { createRecord } from './achievements.js';
import { createLobbyUI } from './ui-lobby.js';
import { TEMPLATE, OVER, MAP_ART, kbd, kbds, SIDES } from './ui/template.js';
import { bindOf, codeName, keyName, keyList, keyText, setBind, resetBinds, isDefault, onKeys, allowed } from './keys.js';
import { CHAR_IDS, CHARS, MODES, TRAIN_MAPS, MAPS, STORE, DIFFS, DUMMIES, MOVE_T, KEYS_TOUCH, TAIL_T, MOVE_D, KEYS_DESKTOP, TAIL_D, esc, RATE, DEFAULT_TEXT, SKILL_KEYS } from './ui/content.js';
import { DIALOGUE_BANK, EGGS, isAndy, isLoud, holdMs } from './ui/dialogue.js';
import { getLang, setLang, onLang } from './i18n.js';
import { idb, clamp01, fmtClock } from './ui/util.js';
import { SKIN, ICONS, HP_ICON, GUNS, ART_DEFS, ART, KIND_SKILL } from './ui/icons.js';
import { SPLASH, FACE_ART } from './splash.js';
export { icon } from './ui/icons.js';
export { CHARS, CHAR_IDS, MAPS } from './ui/content.js';

export function createUI(rootEl, handlers = {}) {
  const reduce = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const root = document.createElement('div');
  root.className = 'vs-ui';
  root.dataset.screen = 'none';
  root.innerHTML = TEMPLATE;
  const over = document.createElement('div');
  over.className = 'vs-ui vs-over';
  over.innerHTML = OVER;
  rootEl.append(root, over);
  const $ = (s, el = root) => el.querySelector(s);
  const $$ = (s, el = root) => [...el.querySelectorAll(s)];
  const sound = (n) => handlers.onSound?.(n);
  // 立繪裁成的頭像：一開始就換上，不必等模型載入
  for (const [id, url] of Object.entries(FACE_ART)) { CHARS[id].face = `<img class="i" alt="" src="${url}">`; const i = $(`.roster [data-char=${id}] .i`); if (i) i.outerHTML = CHARS[id].face; }

  // 預先建立、可重複播放的動畫，播放時不配置記憶體也不強制重排
  const fx = (el, frames, reduced, opts) => {
    if (!el.animate) return { play() {}, stop() {} };
    const a = el.animate(reduce ? reduced : frames, { fill: 'none', ...opts });
    a.cancel();
    return { play() { a.cancel(); a.play(); }, stop() { a.cancel(); } };
  };
  const FADE = [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }];

  // ── 設定 ──
  const coarse = !!globalThis.matchMedia?.('(pointer: coarse)').matches;
  const settings = { sens: 1, volume: 0.7, quality: coarse ? 'low' : 'high', boxes: false };
  let difficulty = 'normal';
  const pick = { char: 'nailong', foe: 'kangshen', f1: 'jiyue', f2: 'niko', map: 'lotus', mode: 'duel', tmap: 'training' };   // 目前選擇，會記住；tmap 是訓練模式的場地
  const train = { dummy: 'still', noCd: false };
  const lob = () => (pick.mode === 'online' ? ui.lobby.state : null);
  const curMap = () => (pick.mode === 'train' ? pick.tmap : lob()?.stage === 'room' ? lob().map : pick.map);
  const quad = () => (lob()?.stage !== 'idle' && lob()?.size > 2);      // 線上四人房
  // 線上時這一格坐的是誰；沒有人就是 undefined
  const seatOf = (k) => { const L = lob(); if (k === 'char') return { ...L.me, seat: L.seat }; if (!quad()) return k === 'foe' ? L.foe : null; const i = L.seats.map((_, n) => n).filter((n) => n !== L.seat)[SIDES.findIndex(([s]) => s === k) - 1]; return L.seats[i] && { ...L.seats[i], seat: i }; };
  const idOf = (k) => (k !== 'char' && lob() ? seatOf(k)?.char || null : pick[k]);      // 線上時對手由對方決定，還沒加入就是 null
  const chosen = () => ({ char: pick.char, foe: pick.foe, foes: pick.mode === 'duo' ? [pick.f2, pick.foe, pick.f1] : [pick.foe, pick.f1, pick.f2], map: curMap(), mode: pick.mode });
  const FOUR = ['char', 'foe', 'f1', 'f2'], TEAM = ['char', 'f2', 'foe', 'f1'];      // TEAM：2v2 的顯示順序，f2 是隊友
  const four = () => pick.mode === 'ffa' || pick.mode === 'duo', isMate = (k) => pick.mode === 'duo' && k === 'f2';
  // 大亂鬥四個角色不重複：選到別人用的就互換
  const spread = (was, o) => {
    for (const k of FOUR) if (o?.[k]) { const j = FOUR.find((q) => q !== k && pick[q] === pick[k]); if (j) pick[j] = was[k]; }
    [pick.foe, pick.f1, pick.f2] = fillFoes(CHAR_IDS, pick.char, [pick.foe, pick.f1, pick.f2]);
  };
  const setPick = (o) => {
    if (CHARS[o?.char]) pick.char = o.char;
    for (const k of ['foe', 'f1', 'f2']) if (CHARS[o?.[k]]) pick[k] = o[k];
    if (MODES.some(([v]) => v === o?.mode)) pick.mode = o.mode;
    if (TRAIN_MAPS.some(([v]) => v === o?.tmap)) pick.tmap = o.tmap;
    if (MAPS.some(([v]) => v === o?.map)) pick.map = o.map;
  };
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s) {
      if (s.sens >= 0.2 && s.sens <= 3) settings.sens = +s.sens;
      if (s.volume >= 0 && s.volume <= 1) settings.volume = +s.volume;
      if (s.quality === 'high' || s.quality === 'low') settings.quality = s.quality;
      settings.boxes = s.boxes === true;
      if (DIFFS.some(([v]) => v === s.difficulty)) difficulty = s.difficulty;
      setPick(s);
      if (DUMMIES.some(([v]) => v === s.dummy)) train.dummy = s.dummy;
      train.noCd = s.noCd === true;
    }
  } catch { /* 無法使用 localStorage 時用預設值 */ }
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ ...settings, difficulty, ...pick, ...train })); } catch { /* 忽略 */ } };

  // 語言鈕寫的是「按下去會變成的語言」
  const showLang = () => {
    const hans = getLang() === 'hans', b = $('.langbtn');
    b.textContent = hans ? '繁體中文' : '简体中文'; b.lang = hans ? 'zh-Hant' : 'zh-Hans';
    $$('input[name=vs-lang]').forEach((r) => { r.checked = r.value === getLang(); });
  };
  showLang(); onLang(showLang);

  const ranges = $$('input[type=range]');
  const showRange = (r) => {
    const v = settings[r.dataset.set];
    r.value = v;
    r.style.setProperty('--f', `${((v - r.min) / (r.max - r.min)) * 100}%`);
    r.nextElementSibling.textContent = r.dataset.set === 'sens' ? v.toFixed(2) : `${Math.round(v * 100)}%`;
  };
  const showTrain = () => {
    $$('input[name=vs-diff], input[name=vs-tdiff]').forEach((r) => { r.checked = r.value === difficulty; });
    $$('input[name^=vs-dummy]').forEach((r) => { r.checked = r.value === train.dummy; });
    $$('input[name=vs-cd]').forEach((r) => { r.checked = (r.value === 'none') === train.noCd; });
    root.dataset.dummy = train.dummy;
  };
  const showSettings = () => {
    ranges.forEach(showRange);
    $$('input[name=vs-qual]').forEach((r) => { r.checked = r.value === settings.quality; });
    $$('input[name=vs-boxes]').forEach((r) => { r.checked = (r.value === 'on') === settings.boxes; });
    showTrain();
    showMusic();
  };
  root.addEventListener('input', (e) => {
    const key = e.target.dataset?.set;
    if (!key) return;
    settings[key] = +e.target.value;
    showRange(e.target);
    save();
    handlers.onSettings?.({ ...settings });
  });
  root.addEventListener('change', (e) => {
    if (e.target.name === 'vs-qual') { settings.quality = e.target.value; handlers.onSettings?.({ ...settings }); }
    else if (e.target.name === 'vs-lang') setLang(e.target.value);
    else if (e.target.name === 'vs-boxes') { settings.boxes = e.target.value === 'on'; handlers.onSettings?.({ ...settings }); }
    else if (e.target.name === 'vs-diff' || e.target.name === 'vs-tdiff') { difficulty = e.target.value; showTrain(); paintPick(); handlers.onTrain?.({ ...train, difficulty }); }
    else if (e.target.name === 'vs-dummy-a' || e.target.name === 'vs-dummy-b') ui.setTrain({ dummy: e.target.value });
    else if (e.target.name === 'vs-cd') ui.setTrain({ noCd: e.target.value === 'none' });
    else if (e.target.name === 'vs-mode') choose({ mode: e.target.value });
    else if (e.target.name === 'vs-char') { skill = 0; choose({ [side]: e.target.value }); }
    else if (e.target.name === 'vs-map') choose({ [mapKey()]: e.target.value });
    else return;
    save();
    sound('ui_click');
  });

  // ── 音樂：每張地圖各自選歌，也可以加入自己的音檔 ──
  const pickFile = $('.mpick');
  let ownSong = false;
  function showMusic() {
    const s = handlers.songInfo?.(); if (!s) return;
    $('.song b').textContent = s.name;
    $('.song small').textContent = `${TRAIN_MAPS.find(([m]) => m === s.key)?.[1] || ''}・${s.n} / ${s.total}`;
    $('.mfile .btn span').textContent = ownSong ? '換一個自己的音檔' : '加入自己的音檔';
  }
  pickFile.addEventListener('change', (e) => {
    e.stopPropagation();
    const f = pickFile.files[0];
    pickFile.value = '';
    if (!f) return;
    if (f.type && !/^(audio|video)\/|ogg/.test(f.type)) { ui.toast('請選擇音樂檔'); return; }
    ownSong = true; handlers.onMusicFile?.(f, f.name, true);
    idb('readwrite', (s) => { s.put(f, 'music'); return s.put(f.name, 'musicName'); }).then(() => ui.toast('已加入你的音檔'), () => ui.toast('已加入你的音檔，但無法保存，只用於這次'));
  });
  Promise.all(['music', 'musicName', 'musicOn'].map((k) => idb('readonly', (s) => s.get(k)))).then(([blob, name, on]) => {
    if (!blob || ownSong) return;
    ownSong = true; handlers.onMusicFile?.(blob, name || '自選音檔', false, !!on);
  }).catch(() => {});

  const markTouch = () => { for (const el of [root, over]) el.classList.toggle('is-touch', touch); applySkin(); };
  const applySkin = () => { ui.hudSkin = touch ? '' : SKIN[meChar] || ''; root.dataset.hud = ui.hudSkin; };

  // ── 畫面切換 ──
  let screen = 'none';
  let paused = false;      // 暫停面板開著（含選角畫面的設定模式）
  let shownAt = 0;
  let meChar = pick.char;
  let touch = coarse;
  const setScreen = (s) => {
    screen = s;
    shownAt = performance.now();
    root.dataset.screen = s;
    if (root.contains(document.activeElement)) document.activeElement.blur();
  };
  const focusBtn = (sel) => { if (!touch) $(sel).focus({ preventScroll: true }); };

  const tbody = $('.pause tbody');
  const buildKeys = () => {
    const c = screen === 'hud' ? meChar : pick.char, here = curMap();
    $('.kc').textContent = CHARS[c].name;
    const rows = touch ? [...MOVE_T, ...KEYS_TOUCH[c], ...TAIL_T] : [...MOVE_D, ...KEYS_DESKTOP[c], ...TAIL_D];
    if (root.dataset.train && !touch) rows.splice(-1, 0, ['X', '切換木樁動作'], ['C', '無限技能開關'], ['T', '重設位置與掩體']);
    tbody.innerHTML = rows.filter((r) => !r[2] || r[2] === here).map(([k, a]) => `<tr><th scope="row"><kbd>${touch ? k : keyList(k)}</kbd></th><td>${esc(touch ? ui.skillText(c, a) : keyText(ui.skillText(c, a)))}</td></tr>`).join('');
  };
  const openPanel = (mode) => {
    paused = true;
    buildKeys();
    for (const s of ['.sel', '.end']) $(s).inert = true;   // 面板開著時，Tab 不會跑到後面的畫面
    shownAt = performance.now();
    root.dataset.panel = root.dataset.mode = mode;
    $('#vs-pause-t').textContent = mode === 'settings' ? '設定' : '暫停';
    showSettings();
    editKeys(false);
    focusBtn(mode === 'settings' ? '[data-do=close]' : '[data-do=resume]');
  };
  // ── 自訂按鍵：點一列，再按想用的鍵或滑鼠鍵 ──
  const keyBox = $('.col-b'), kmsg = $('.kmsg'), KHINT = '點一個動作，再按想用的按鍵或滑鼠鍵。';
  let waiting = null, eatClick = 0;      // waiting：等待新按鍵的動作
  const paintKeys = () => {
    for (const b of $$('.kb')) { const on = waiting === b.dataset.bind; b.classList.toggle('wait', on); b.textContent = on ? '請按鍵⋯' : codeName(bindOf(b.dataset.bind)); }
    $('.kreset').disabled = isDefault();
    for (const k of $$('kbd[data-k]')) k.textContent = keyName(k.dataset.k);
    buildKeys(); if (screen === 'select') showSkill(skill);
  };
  const editKeys = (on) => { waiting = null; keyBox.classList.toggle('editing', on); $('[data-do=keys] span').textContent = on ? '看操控表' : '自訂按鍵'; kmsg.textContent = KHINT; paintKeys(); };
  const take = (code) => {
    const id = waiting, n = $(`.kb[data-bind=${id}]`).getAttribute('aria-label');
    if (!allowed(code)) { kmsg.textContent = '這個鍵保留給瀏覽器或選單，請換一個。'; return; }
    waiting = null; const other = setBind(id, code);
    kmsg.textContent = other ? `「${n}」改成 ${codeName(code)}；「${other}」原本用這個鍵，已和它互換。` : `「${n}」改成 ${codeName(code)}。`;
    paintKeys(); sound('ui_click');
  };
  onKeys(() => paintKeys());
  addEventListener('keydown', (e) => {
    if (!waiting) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return;
    if (e.code === 'Escape') { waiting = null; shownAt = performance.now(); kmsg.textContent = KHINT; paintKeys(); } else take(e.code);
  }, true);
  addEventListener('mousedown', (e) => {
    if (!waiting) return;
    e.preventDefault(); e.stopImmediatePropagation(); eatClick = performance.now(); take('Mouse' + e.button);
  }, true);
  // 剛才那一下是用來設定按鍵的，不要又按到底下的按鈕，也不要觸發上一頁
  for (const t of ['mouseup', 'click', 'auxclick', 'contextmenu']) addEventListener(t, (e) => { if (eatClick && performance.now() - eatClick < 700) { e.preventDefault(); e.stopImmediatePropagation(); if (t !== 'mouseup') eatClick = 0; } }, true);
  const closePanel = () => {
    waiting = null;
    if (root.dataset.panel) handlers.onSettingsClosed?.();
    paused = false;
    for (const s of ['.sel', '.end']) $(s).inert = false;
    delete root.dataset.panel;
    if ($('.pause').contains(document.activeElement)) document.activeElement.blur();
  };

  // ── 選角與選圖 ──
  let side = 'char';       // 目前分頁：正在選你或電腦
  let skill = 0;           // 右側分頁：0＝介紹，其餘為技能
  const rp = $('.rp'), skillsEl = $('.rp .skills'), roster = $('.roster'), rosterBar = createRoster($('.lp'), () => sound('ui_click'));
  const showSkill = (i) => {
    const c = CHARS[pick[side]], s = c.skills[i - 1];
    $('.about h3 b').textContent = s ? s.name : '角色介紹';
    $('.about h3 span').innerHTML = s ? kbds(s.keys) : '';
    $('.about .say').textContent = !s && c.select ? `「${c.select}」` : '';
    $('.about p:not(.say)').textContent = keyText(ui.skillText(pick[side], s ? s.desc : c.intro));
    [...skillsEl.children].forEach((b, k) => { b.classList.toggle('peek', k === i); });
  };
  const setSkill = (i) => {
    skill = i;
    [...skillsEl.children].forEach((b, k) => { b.setAttribute('aria-selected', k === i); b.tabIndex = k === i ? 0 : -1; });
    showSkill(i);
  };
  const selEl = $('.sel');
  const swapFx = fx(rp, [{ opacity: 0, transform: 'translateX(-18px)' }, { opacity: 1, transform: 'none' }], [{ opacity: 0.4 }, { opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
  const paintPick = () => {
    const id = pick[side], c = CHARS[id], L = lob(), room = L?.stage === 'room' && !!L.synced, boss = quad() && L.role === 'host';
    root.dataset.side = side;
    root.dataset.pmode = pick.mode;
    selEl.dataset.char = id;
    const foeTag = L ? '對手' : pick.mode === 'train' ? '木樁' : difficulty === 'shura' ? '修羅' : '電腦';
    $('.start span').textContent = L ? (L.count > 0 ? `${L.count} 秒後開戰` : boss ? '開始對戰' : L.me.ready ? '取消準備' : '準備（Ready）') : { train: '進入訓練場', duo: '開始組隊戰', ffa: '開始大亂鬥' }[pick.mode] || '開始對決';
    $('.start').disabled = !!L && (!!L.count || (boss && !L.canStart)); root.classList.toggle('picklock', room && (L.me.ready || !!L.count)); root.classList.toggle('maplock', room && L.role === 'guest');
    $$('input[name=vs-mode]').forEach((r) => { r.checked = r.value === pick.mode; });
    for (const [k] of SIDES) {
      const pid = idOf(k), p = CHARS[pid] || { name: quad() ? '電腦補位' : '等待加入', face: '' }, q = L ? seatOf(k) : null, tag = k === 'char' ? '你' : isMate(k) ? '隊友' : quad() ? (!q ? '空位' : q.seat ? `玩家 ${q.seat + 1}` : '房主') : foeTag;
      for (const b of $$(`.sel [data-side=${k}]`)) {
        b.dataset.char = pid || ''; b.disabled = !!L; $('small', b).textContent = room && q && !(quad() && !q.seat) ? `${tag}　${q.ready ? '已準備' : '選角中'}` : tag; b.classList.toggle('rdy', !!(room && q?.ready));
        b.classList.toggle('on', k === side || !!L);
        $('b', b).textContent = p.name;
        const f = $('.fc', b);
        f.innerHTML = pid ? splashOf(pid) : ''; b.setAttribute('aria-label', `${tag}：${p.name}${L ? '' : '，點選更換'}`);
        b.setAttribute('aria-selected', k === side); b.tabIndex = k === side ? 0 : -1;
      }
    }
    roster.setAttribute('aria-label', side === 'char' ? '選擇你的角色' : `選擇${isMate(side) ? '隊友' : foeTag}`);
    for (const l of roster.children) {
      const v = l.dataset.char;
      $('input', l).checked = v === id;
      l.classList.toggle('is-me', v === pick.char);
      l.classList.toggle('is-foe', v === idOf('foe') || (quad() && (v === idOf('f1') || v === idOf('f2'))) || (four() && (v === pick.f1 || v === pick.f2)));
      const pal = pick.mode === 'duo' && v === pick.f2; l.classList.toggle('is-mate', pal);
      $('.mk.foe', l).textContent = pal ? '隊友' : foeTag;
    }
    rosterBar.show(id);
    const bn = $('.bn'), mk = curMap();
    if (bn.dataset.map !== mk) { bn.dataset.map = mk; $('.ba', bn).innerHTML = MAP_ART[mk] || ''; $('b', bn).textContent = (TRAIN_MAPS.find(([v]) => v === mk)?.[1] || '').replace(/（.+）/, ''); }
    $('small', bn).textContent = MODES.find(([v]) => v === pick.mode)[1];
    $('.reroll').textContent = pick.mode === 'duo' ? '隨機換隊友和對手' : '隨機換一批對手';
    $$('input[name=vs-map]').forEach((r) => { r.checked = r.value === curMap(); });
    if (rp.dataset.char !== id) {
      rp.dataset.char = id;
      $('.role', rp).textContent = c.role;
      $('h2', rp).textContent = c.name;
      const wide = [...c.name].reduce((n, k) => n + (k.charCodeAt(0) < 256 ? 0.6 : 1), 0);
      $('h2', rp).style.zoom = wide > 4.1 ? Math.max(0.28, 4.1 / wide) : '';     // 長名字縮小，不截斷
      $$('.traits dd').forEach((d, i) => { const n = RATE[id][i]; d.setAttribute('aria-label', `${n}／5`); [...d.children].forEach((p, k) => p.classList.toggle('on', k < n)); });
      swapFx.play();
      skillsEl.innerHTML = [{ icon: 'info', name: '角色介紹', keys: ['介紹'] }, ...c.skills].map((s, i) => `<button type="button" role="tab" aria-controls="vs-about" data-skill="${i}" aria-label="${esc(s.name)}">${ICONS[s.icon]}<b>${s.keys[0]}</b></button>`).join('');
    }
    setSkill(Math.min(skill, c.skills.length));
  };
  const choose = (o) => {
    const was = { ...pick };
    if (lob()?.stage === 'room' && ((o?.char && root.classList.contains('picklock')) || (o?.map && (lob().role === 'guest' || lob().count)))) { paintPick(); return; }
    setPick(o);
    if (pick.mode !== was.mode && was.mode === 'online') handlers.onLobby?.('leave');
    if (four()) spread(was, o);
    if (FOUR.includes(o?.side)) side = o.side;
    if (pick.mode === 'online' || (!four() && side.length === 2)) side = 'char';
    if (pick.mode === 'online') { handlers.onLobby?.('pick', pick.char); if (o?.map || lob().stage !== 'room') handlers.onLobby?.('map', pick.map); }
    paintPick();
    handlers.onSelect?.({ ...chosen(), show: pick[side] });
  };
  const mapKey = () => (pick.mode === 'train' ? 'tmap' : 'map');
  const setSide = (s) => { if (s === side) return; skill = 0; choose({ side: s }); sound('ui_click'); };
  const step = (key, list, d) => {
    if (key === side) skill = 0;
    if (key === 'map') key = mapKey();
    choose({ [key]: list[(list.indexOf(pick[key]) + d + list.length) % list.length] });
    save();
    sound('ui_click');
  };
  const stepChar = (d, row) => { const to = rosterBar.step(pick[side], d, row); if (to && to !== pick[side]) { skill = 0; choose({ [side]: to }); save(); sound('ui_click'); } };
  const mouseIn = (el, fn) => el.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') fn(e); });
  for (const l of roster.children) l.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') sound('ui_hover'); });
  mouseIn(skillsEl, (e) => { const b = e.target.closest('[data-skill]'); if (b) showSkill(+b.dataset.skill); });
  skillsEl.addEventListener('pointerleave', () => showSkill(skill));
  $('.sel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-side], [data-skill]');
    if (!b) return;
    if (b.dataset.side) setSide(b.dataset.side); else { setSkill(+b.dataset.skill); sound('ui_click'); }
  });
  const start = () => { if (modBusy) return; if (pick.mode === 'online') { if (lob().stage === 'room') { sound('ui_click'); handlers.onLobby?.('ready'); } return; } sound('ui_click'); save(); handlers.onStart?.({ ...chosen(), difficulty, train: pick.mode === 'train' ? { ...train, difficulty } : null }); };

  // ── 外觀與文字 Mod ──
  let modBusy = false, modText = {};           // modText：角色 → { 預設文字: 新文字 }
  const modFile = $('.modfile');
  const modRun = async (fn) => {
    if (modBusy) return;
    modBusy = true; $('.sel').inert = true; root.classList.add('modbusy');
    try { ui.toast(await fn()); } catch (err) { ui.toast(`Mod 沒有套用：${err?.message || '檔案無法讀取'}`); }
    modBusy = false; root.classList.remove('modbusy'); if (!paused) $('.sel').inert = false;
  };
  modFile.addEventListener('change', (e) => {
    e.stopPropagation();
    const f = modFile.files[0]; modFile.value = '';
    if (f) modRun(() => handlers.onModFile(f));
  });

  // ── 按鈕 ──
  const actions = {
    lang: () => { sound('ui_click'); setLang(getLang() === 'hans' ? 'hant' : 'hans'); },
    modpick: () => { sound('ui_click'); modFile.click(); },
    modreset: () => { sound('ui_click'); modRun(() => handlers.onModReset()); },
    start,
    settings: () => { sound('ui_click'); openPanel('settings'); },
    close: () => { sound('ui_click'); closePanel(); },
    songprev: () => handlers.onSong?.(-1),
    songnext: () => handlers.onSong?.(1),
    resume: () => { sound('ui_click'); handlers.onResume?.(); },
    again: () => { sound('ui_click'); handlers.onRestart?.(); },
    menu: () => { sound('ui_click'); handlers.onMenu?.(); },
    mpick: () => pickFile.click(),
    reroll: () => { sound('ui_click'); const f = fillFoes(CHAR_IDS, pick.char); side = 'char'; choose({ foe: f[0], f1: f[1], f2: f[2] }); save(); },
    onew: () => { sound('ui_click'); handlers.onLobby?.('pick', pick.char); handlers.onLobby?.('map', pick.map); handlers.onLobby?.('create', 2); },
    onew4: () => { sound('ui_click'); handlers.onLobby?.('pick', pick.char); handlers.onLobby?.('map', pick.map); handlers.onLobby?.('create', 4); },
    oleave: () => { sound('ui_click'); handlers.onLobby?.('leave'); },
    ocopy: () => { sound('ui_click'); ui.lobby.copy(); },
    feedback: () => { sound('ui_click'); ui.feedback.open(); },
    fbclose: () => { sound('ui_click'); ui.feedback.close(); },
    codex: () => { sound('ui_click'); ui.codex.open(screen === 'select' ? chosen().char : meChar); },
    cxclose: () => { sound('ui_click'); ui.codex.close(); },
    noticeok: () => { sound('ui_click'); ui.match.closeNotice(); },
    rot: () => { over.classList.add('rot-ok'); },
    keys: () => { sound('ui_click'); editKeys(!keyBox.classList.contains('editing')); },
    kreset: () => { sound('ui_click'); waiting = null; resetBinds(); kmsg.textContent = '已全部還原成預設按鍵。'; },
  };
  const onClick = (e) => {
    const kb = e.target.closest?.('button.kb');
    if (kb) { waiting = waiting === kb.dataset.bind ? null : kb.dataset.bind; kmsg.textContent = waiting ? `按下「${kb.getAttribute('aria-label')}」要用的鍵；Esc 取消。` : KHINT; paintKeys(); return; }
    const b = e.target.closest?.('button[data-do]');
    if (b && !b.disabled) actions[b.dataset.do]();
  };
  root.addEventListener('click', onClick);
  over.addEventListener('click', onClick);
  for (const b of $$('button')) b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') sound('ui_hover'); });
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  // ── 選單鍵盤操作（戰鬥中的按鍵由 input.js 處理）──
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    const used = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    const t = e.target;
    if (ui.match.noticeOpen) { if (e.code === 'Enter' || e.code === 'Escape') { used(); actions.noticeok(); } return; }
    for (const w of [ui.codex, ui.feedback]) if (w.isOpen) { if (e.code === 'Escape') { used(); w.close(); } return; }      // 視窗開著時，選單快捷鍵停用
    if (t.type === 'text') return;      // 正在輸入房號
    if (paused) {
      if (e.code === 'Escape' && performance.now() - shownAt > 250) {
        used();
        if (root.dataset.panel === 'settings') actions.close(); else actions.resume();
      }
    } else if (screen === 'end') {
      if (e.code === 'KeyR') { used(); actions.again(); }
    } else if (screen === 'select') {
      const dir = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.code];
      const arrows = t.tagName !== 'INPUT' || t.name === 'vs-char';      // 其他單選鈕自己處理方向鍵
      if (dir && t.getAttribute?.('role') === 'tab') {      // 分頁列：方向鍵在分頁間移動
        used();
        const tabs = [...t.parentNode.children].filter((q) => q.getAttribute('role') === 'tab'), n = tabs[(tabs.indexOf(t) + dir + tabs.length) % tabs.length];
        n.click();
        n.focus({ preventScroll: true });
      } else if (e.code === 'KeyA' || (arrows && dir === -1)) { used(); stepChar(-1, e.code === 'ArrowUp'); }
      else if (e.code === 'KeyD' || (arrows && dir === 1)) { used(); stepChar(1, e.code === 'ArrowDown'); }
      else if (e.code === 'KeyQ') { used(); if (four()) { const l = pick.mode === 'duo' ? TEAM : FOUR; setSide(l[(l.indexOf(side) + 1) % 4]); } else if (pick.mode !== 'online') setSide(side === 'char' ? 'foe' : 'char'); }
      else if (e.code === 'KeyM') { used(); step('map', (pick.mode === 'train' ? TRAIN_MAPS : MAPS).map(([v]) => v), 1); }
      else if (e.code === 'KeyT') { used(); step('mode', MODES.map(([v]) => v), 1); }
      else if (e.code === 'Enter' && t.tagName !== 'BUTTON') { used(); start(); }
    }
  });

  // ── HUD ──
  const hud = $('.hud');
  const slotsEl = $('.slots');
  const mkFighter = (sel) => {
    const el = $(sel);
    return { el, face: $('.face', el), name: $('.name', el), tag: $('.tag', el), num: $('.hpn b', el), max: $('.hpn i', el), fill: $('.fill', el), trail: $('.trail', el), seg: $('.seg', el), id: '', hp: -1, mx: -1, q: -1 };
  };
  const F = { me: mkFighter('.fighter.me'), foe: mkFighter('.fighter.foe') };
  F.me.tag.textContent = '你';
  const clockEl = $('.clock span');
  const lowEl = $('.low');
  const blindEl = $('.blind');
  const aimer = $('.aimer');
  const aimProg = $('.aimer .prog');
  const scopeEl = $('.scope');
  const scopeProg = $('.scope .prog');
  const buffEl = $('.buffed');

  const FLASH = [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1)', offset: 0.25 }, { opacity: 0, transform: 'scale(1.35)' }];
  const views = { primary: [], secondary: [], e: [], g: [], pistol: [] };   // 每個技能的顯示元件（HUD 與觸控鈕各一）
  let hudViews = {};
  let slotEls = {}, ammoEls = {};
  const mkView = (el) => ({ el, cd: $('.cd', el), txt: $('.cdt', el), flash: fx($('.flash', el), FLASH, FADE, { duration: 520, easing: 'ease-out' }), q: 0, t: 0, busy: false });
  const paintCd = (v, cd, max) => {
    const on = cd > 0.001;
    const q = on ? Math.ceil(clamp01(cd / (max || 1)) * 180) : 0;
    if (q !== v.q) { v.q = q; v.cd.style.setProperty('--p', q / 180); }
    const t = !on ? 0 : cd >= 1 ? Math.ceil(cd) * 10 : Math.ceil(cd * 10);
    if (t !== v.t) { v.t = t; v.txt.textContent = t === 0 ? '' : t >= 10 ? String(t / 10) : `0.${t}`; }
    if (on !== v.busy) { v.busy = on; v.el.classList.toggle('busy', on); if (!on) v.flash.play(); }
  };
  const paintSlot = (slot, me) => {
    const list = views[slot];
    if (!me.cd) return;
    const rl = slot === 'pistol' || (slot === 'primary' && me.weapon === 'ak') || (slot === 'e' && me.weapon === 'deagle');   // 有彈匣的武器顯示換彈，不顯示射速
    const cd = rl ? me.reload || 0 : me.cd[slot] || 0;
    const mx = rl ? me.reloadMax : me.cdMax ? me.cdMax[slot] || 1 : 1;
    if (hudViews[slot]) paintCd(hudViews[slot], cd, mx);
    if (skinViews[slot]) paintCd(skinViews[slot], cd, mx);
    // 觸控攻擊鈕：拿手槍／沙鷹／AK 時顯示換彈進度
    const pi = slot === 'primary' && (me.weapon === 'pistol' || me.weapon === 'deagle' || me.weapon === 'ak');
    for (let i = 0; i < list.length; i++) paintCd(list[i], pi ? me.reload : cd, pi ? me.reloadMax : mx);
  };

  // ── 角色專屬佈局 ──
  const skinEl = $('.skin');
  let skinViews = {}, K = {}, kv = {};
  const put = (key, v, fn) => { if (kv[key] !== v) { kv[key] = v; fn(v); } };      // 值有變才寫入 DOM
  const BOX = '<div class="cd"></div><b class="cdt"></b><div class="flash"></div>';
  const STATES = $('.fighter.me .states').outerHTML;
  const buildSkin = () => {
    const c = CHARS[meChar], kind = SKIN[meChar];
    skinViews = {}; K = {}; kv = {}; feedRows.length = 0; F.me.el2 = null;
    skinEl.className = `skin ${kind || ''}`;
    if (!kind) { skinEl.innerHTML = ''; return; }
    const by = Object.fromEntries(c.slots.map((s) => [s.slot, s])), key = (s) => kbd(s.keys[0]);
    if (kind === 'cs') {
      const [arms, util] = { niko: [['primary', 'e'], ['secondary']], donk: [['primary'], ['secondary', 'e', 'g']] }[meChar] || [['primary', 'pistol'], ['g', 'secondary', 'e']];
      skinEl.innerHTML = `<div class="cs-mid"><div class="cs-hp">${HP_ICON}<div><b>100</b><div class="ub"><i></i></div></div></div><div class="cs-em">${c.face}</div>
        <div class="cs-am"><div><b></b><span></span></div><div class="ub"><i></i></div></div>${STATES}</div>
        <div class="cs-arms">${arms.map((k) => `<div class="gun v-${k}"><div class="gi">${gunHTML(by[k].icon, GUNS[by[k].icon])}<span class="sn">${esc(by[k].name)}</span></div>${key(by[k])}<div class="rl"><div class="cd"></div><b class="cdt"></b><div class="flash"></div></div></div>`).join('')}
        <div class="util">${util.map((k) => `<div class="ut v-${k}"><div class="ub2">${gunHTML(by[k].icon, ICONS[by[k].icon])}${BOX}</div>${kbd(k === 'secondary' ? 'Shift' : by[k].keys[0])}</div>`).join('')}</div></div>
        <div class="cs-low"><div class="feed"></div><div class="cs-dmg"><small>造成傷害</small><b>0</b></div></div><div class="cs-place"></div>`;
      for (const k of [...arms, ...util]) skinViews[k] = mkView($(`.v-${k}`, skinEl));
      K = { hp: $('.cs-hp b', skinEl), hpBox: $('.cs-hp', skinEl), hpBar: $('.cs-hp i', skinEl), am: $('.cs-am b', skinEl), amBox: $('.cs-am', skinEl), mag: $('.cs-am span', skinEl), amBar: $('.cs-am i', skinEl), dmg: $('.cs-dmg b', skinEl), place: $('.cs-place', skinEl), guns: { sniper: $('.v-primary', skinEl), ak: $('.v-primary', skinEl), pistol: $('.v-pistol', skinEl), deagle: $('.v-e', skinEl) } };
      F.me.el2 = $('.cs-mid', skinEl);
    } else {
      const fk = meChar === 'faker', sl = meChar === 'slash_fighter', am = meChar === 'arcane_mage', iw = meChar === 'iron_warrior', ms = meChar === 'melody_support', gd = meChar === 'defense_dragon', ui_ = meChar === 'misumi_uika', bn_ = meChar === 'bin_toplaner', mk_ = meChar === 'hatsune_miku', ld = meChar === 'lao_da', ts = meChar === 'theshy_top', ab = c.slots.filter((s) => s.slot !== 'jump').map((s) => s.slot), sk = (i) => c.skills[i], pas = (fk || sl || am || iw || ms || gd || ui_ || bn_ || mk_ || ld || ts) ? [] : ['pas'];
      const labels = ts ? [['擲矛', 'atk'], ['劍尖', 'crit'], ['移速', 'spd'], ['吸血', 'reg']] : ld ? [['投籃', 'atk'], ['後仰', 'crit'], ['移速', 'spd'], ['墜擊', 'reg']] : mk_ ? [['甩蔥', 'atk'], ['音浪', 'crit'], ['移速', 'spd'], ['節奏', 'reg']] : bn_ ? [['路燈', 'atk'], ['剪刀', 'crit'], ['移速', 'spd'], ['減傷', 'reg']] : ui_ ? [['外圈', 'atk'], ['內圈', 'crit'], ['移速', 'spd'], ['層數', 'reg']] : gd ? [['吐字', 'atk'], ['甩尾', 'crit'], ['移速', 'spd'], ['減傷', 'reg']] : ms ? [['音律', 'atk'], ['和弦', 'crit'], ['移速', 'spd'], ['護罩', 'reg']] : iw ? [['重擊', 'atk'], ['震波', 'crit'], ['移速', 'spd'], ['減傷', 'reg']] : am ? [['魔彈', 'atk'], ['爆裂', 'crit'], ['移速', 'spd'], ['詠唱', 'reg']] : sl ? [['斬擊', 'atk'], ['連斬', 'crit'], ['移速', 'spd'], ['爆破', 'reg']] : [[fk ? '脈衝' : '體術', 'atk'], [fk ? '爆頭' : '臨界', 'crit'], ['移速', 'spd'], [fk ? '推力' : '回復', 'reg']];
      skinEl.innerHTML = `${ART_DEFS}<div class="lo">${STATES}<div class="lo-stats">${labels.map(([n, k]) => `<span>${n}</span><b class="q-${k}"></b>`).join('')}</div>
        <div class="lo-face">${c.face}</div>
        <div class="lo-main"><div class="lo-ab">${pas.map(() => `<div class="ab pas v-pas" >${ART[sk(4).icon]}${BOX}</div>`).join('')}${ab.map((k) => `<div class="ab v-${k}${k === 'e' ? ' ult' : ''}">${ART[by[k].icon]}${BOX}${kbd(by[k].keys[0])}<span class="sn">${esc(by[k].name.replace(/(\S)\s+[\x20-\x7e]+$/, "$1").replace(/(\S)《.+》$/, "$1"))}</span></div>`).join('')}</div>
          <div class="lb hpb"><s></s><i></i><q></q><b></b><em></em></div><div class="lb rhy"><i></i><u></u><b>${ts ? '進攻本能' : ld ? '曼巴精神' : mk_ ? '節奏 0/4' : bn_ ? '宗師之威 0/3' : ui_ ? '焦躁舞步 0 層' : gd ? '上下文' : ms ? '天王返場' : iw ? '開闢蓄力' : am ? '魔力蓄能' : sl ? '瞬步・捌' : fk ? '極限閃現' : '黑閃節奏'}</b></div><div class="chain"><b></b><span></span><i></i></div></div>
        <div class="lo-items"><div class="ab v-pun">${ts ? ART.soulspear : ld ? ART.fadeaway : mk_ ? ART.leek : bn_ ? ART.lamp : ui_ ? ART.guitar : gd ? ART.token : ms ? ART.note : iw ? ART.smash : am ? ART.mbolt : sl ? ART.dismantle : fk ? ART.arc : ART.critical}${BOX}${kbd('左鍵')}</div><div class="ab">${ART.jump}${kbd('空白')}</div></div></div>`;
      for (const k of [...ab, ...pas, 'pun']) skinViews[k] = mkView($(`.v-${k}`, skinEl));
      K = { atk: $('.q-atk', skinEl), crit: $('.q-crit', skinEl), spd: $('.q-spd', skinEl), reg: $('.q-reg', skinEl), hpBar: $('.hpb i', skinEl), hpLag: $('.hpb s', skinEl), hp: $('.hpb b', skinEl), hpr: $('.hpb em', skinEl), hpBox: $('.hpb', skinEl), rhy: $('.rhy', skinEl), chain: $('.chain', skinEl), chainN: $('.chain b', skinEl), chainX: $('.chain span', skinEl), chainBar: $('.chain i', skinEl), rhyBar: $('.rhy i', skinEl), zone: $('.rhy u', skinEl), pun: $('.v-pun', skinEl) };
      F.me.el2 = $('.lo', skinEl);
    }
    F.me.el2.classList.add('me');
  };
  const paintSkin = (me, s) => {
    if (!ui.hudSkin || !me.def || !K.hp) return;
    const hp = me.hp > 0 ? Math.max(1, Math.round(me.hp)) : 0, mx = me.maxHp;
    put('hpw', Math.round(clamp01(me.hp / mx) * 200), (v) => { K.hpBar.style.transform = `scaleX(${v / 200})`; if (K.hpLag) K.hpLag.style.transform = `scaleX(${v / 200})`; });
    put('low', hp <= mx * 0.3, (v) => K.hpBox.classList.toggle('few', v));
    if (ui.hudSkin === 'cs') {
      put('hp', hp, (v) => { K.hp.textContent = v; });
      const sn = me.weapon === 'sniper', n = sn ? (me.cd.primary > 0 ? 0 : 1) : me.ammo, mag = sn ? 1 : me.mag, rl = me.reload > 0;
      put('am', n, (v) => { K.am.textContent = v; });
      put('mag', sn ? '/ ∞' : `/ ${mag}`, (v) => { K.mag.textContent = v; });
      put('amw', Math.round(clamp01(rl ? 1 - me.reload / (me.reloadMax || 1) : sn ? 1 - me.cd.primary / (me.cdMax.primary || 1) : n / (mag || 1)) * 100), (v) => { K.amBar.style.transform = `scaleX(${v / 100})`; });
      put('amf', !sn && n <= mag * 0.25, (v) => K.amBox.classList.toggle('few', v));
      put('arm', me.weapon, (v) => { for (const g of new Set(Object.values(K.guns))) g?.classList.toggle('held', g === K.guns[v]); });
      put('dmg', Math.round(me.dealt || 0), (v) => { K.dmg.textContent = v; });
      put('map', s.map, (v) => { K.place.textContent = TRAIN_MAPS.find(([m]) => m === v)?.[1] || ''; });
    } else if (me.def.leek) {      // 初音未來：節奏條顯示世界第一的節奏 0/4 與音浪狀態
      const d = me.def, bt = me.mikuBeat || 0, rh = me.mikuRhythm || 0, amp = me.mikuAmp > 0, sonic = me.state === 'sonic';
      put('atk', d.leek.damage, (v) => { K.atk.textContent = v; });
      put('crit', `${d.sonic.damage}/段`, (v) => { K.crit.textContent = v; });
      put('spd', me.speed.toFixed(1), (v) => { K.spd.textContent = v; });
      put('slow', me.slow > 0 || me.state === 'stun', (v) => K.spd.classList.toggle('few', v));
      put('reg', amp ? '強化!' : `${bt}/${d.rhythm.hits}`, (v) => { K.reg.textContent = v; });
      put('hp', `${hp} / ${mx}`, (v) => { K.hp.textContent = v; });
      put('zone', 1, () => { K.zone.style.display = 'none'; });
      put('rhyT', sonic ? '超高速音浪中' : rh > 0 ? `世界第一節奏 ${rh.toFixed(1)}s` : amp ? '下擊強化！' : `節奏 ${bt}/${d.rhythm.hits}`, (v) => { $('b', K.rhy).textContent = v; });
      put('rhy', Math.round(clamp01(sonic ? 1 - (me.t || 0) / d.sonic.dur : rh > 0 ? rh / d.rhythm.dur : bt / d.rhythm.hits) * 100), (v) => { K.rhyBar.style.transform = `scaleX(${v / 100})`; });
      put('hot', sonic || rh > 0 || amp, (v) => K.rhy.classList.toggle('hot', v));
      paintCd(skinViews.pun, me.cd.primary || 0, me.cdMax?.primary || 1);
    } else if (me.def.bristle) {      // Bin（世一上）：節奏條顯示宗師之威 0/3、反擊風暴或世一上強化
      const d = me.def, hits = me.binHits || 0, sun = me.sun > 0, spin = me.state === 'spin';
      put('atk', d.lamp.damage, (v) => { K.atk.textContent = v; });
      put('crit', `${d.snip.damage}+${d.snip.penBonus}`, (v) => { K.crit.textContent = v; });
      put('spd', me.speed.toFixed(1), (v) => { K.spd.textContent = v; });
      put('slow', me.slow > 0 || me.state === 'stun', (v) => K.spd.classList.toggle('few', v));
      put('reg', sun ? `${Math.round(d.rising.buffDr * 100)}%/40%` : '背40%', (v) => { K.reg.textContent = v; });
      put('hp', `${hp} / ${mx}`, (v) => { K.hp.textContent = v; });
      put('zone', 1, () => { K.zone.style.display = 'none'; });
      put('rhyT', sun ? `世一上強化 ${me.sun.toFixed(1)}s` : spin ? '反擊風暴・跳斬' : `宗師之威 ${hits}/3`, (v) => { $('b', K.rhy).textContent = v; });
      put('rhy', Math.round(clamp01(sun ? me.sun / d.rising.buffDur : spin ? 1 - (me.t || 0) / d.counter.dur : hits / 3) * 100), (v) => { K.rhyBar.style.transform = `scaleX(${v / 100})`; });
      put('hot', sun || spin || hits === 2, (v) => K.rhy.classList.toggle('hot', v));
      paintCd(skinViews.pun, me.cd.primary || 0, me.cdMax?.primary || 1);
    } else if (me.def.god) {      // TheShy：節奏條平時顯示前進或後退，開大時倒數剩餘秒數
      const d = me.def, god = me.god || 0, st = me.stride || 0, on = me.press > 0;
      put('atk', d.spear.damage, (v) => { K.atk.textContent = v; });
      put('crit', d.darkin.outer, (v) => { K.crit.textContent = v; });
      put('spd', me.speed.toFixed(1), (v) => { K.spd.textContent = v; });
      put('slow', me.slow > 0 || me.chill > 0 || st < 0 || me.state === 'stun', (v) => K.spd.classList.toggle('few', v));
      put('reg', `${Math.round((god > 0 ? d.god.sap : on ? d.stride.sap : 0) * 100)}%`, (v) => { K.reg.textContent = v; });
      put('hp', `${hp} / ${mx}`, (v) => { K.hp.textContent = v; });
      put('zone', 1, () => { K.zone.style.display = 'none'; });
      put('rhyT', god > 0 ? `天神下凡 ${god.toFixed(1)} 秒` : st > 0 ? '壓上：加速並吸血' : st < 0 ? '後退：移速降低' : '朝敵人前進會加速吸血', (v) => { $('b', K.rhy).textContent = v; });
      put('rhy', Math.round(clamp01(god > 0 ? god / d.god.time : on ? me.press / d.stride.hold : 0) * 100), (v) => { K.rhyBar.style.transform = `scaleX(${v / 100})`; });
      put('hot', god > 0, (v) => K.rhy.classList.toggle('hot', v));
      paintCd(skinViews.pun, me.cd.primary || 0, me.cdMax?.primary || 1);
    } else if (me.def.ball) {      // 牢大：節奏條顯示離曼巴精神還差多少血，或滯空剩餘時間
      const d = me.def, up = me.state === 'soar', hot = !!me.hot, full = d.air.rise + d.air.hang;
      put('atk', d.ball.damage, (v) => { K.atk.textContent = v; });
      put('crit', Math.round(d.ball.damage * d.ball.airMult), (v) => { K.crit.textContent = v; });
      put('spd', me.speed.toFixed(1), (v) => { K.spd.textContent = v; });
      put('slow', me.slow > 0 || me.state === 'stun', (v) => K.spd.classList.toggle('few', v));
      put('reg', d.air.max, (v) => { K.reg.textContent = v; });
      put('hp', `${hp} / ${mx}`, (v) => { K.hp.textContent = v; });
      put('zone', 1, () => { K.zone.style.display = 'none'; });
      put('rhyT', up ? '制空權：選擇落點' : hot ? '曼巴精神・凌晨四點' : me.haste > 0 ? '冰紅茶加速中' : '半血以下啟動曼巴精神', (v) => { $('b', K.rhy).textContent = v; });
      put('rhy', Math.round(clamp01(up ? 1 - (me.t || 0) / full : hot ? 1 : me.haste > 0 ? me.haste / d.elbow.boost : (1 - me.hp / mx) / (1 - d.mamba.at)) * 100), (v) => { K.rhyBar.style.transform = `scaleX(${v / 100})`; });
      put('hot', up || hot, (v) => K.rhy.classList.toggle('hot', v));
      paintCd(skinViews.pun, me.cd.primary || 0, me.cdMax?.primary || 1);
    } else if (me.def.guitar) {      // 三角初華：節奏條顯示焦躁舞步跑速層數（0-4 層）與剩餘時間
      const d = me.def, pc = me.pace || 0, pt = me.paceT || 0, mxP = d.pace.max;
      put('atk', d.guitar.outerDmg, (v) => { K.atk.textContent = v; });
      put('crit', d.guitar.innerDmg, (v) => { K.crit.textContent = v; });
      put('spd', me.speed.toFixed(1), (v) => { K.spd.textContent = v; });
      put('slow', me.slow > 0 || me.state === 'sleep', (v) => K.spd.classList.toggle('few', v));
      put('reg', `${pc}/${mxP}`, (v) => { K.reg.textContent = v; });
      put('hp', `${hp} / ${mx}`, (v) => { K.hp.textContent = v; });
      put('zone', 1, () => { K.zone.style.display = 'none'; });
      put('rhyT', pc > 0 ? `焦躁舞步 ${pc} 層（+${Math.round(pc * d.pace.bonus * 100)}%）` : me.uBoost > 0 ? '蹲滑加速中' : '焦躁舞步 0 層', (v) => { $('b', K.rhy).textContent = v; });
      put('rhy', Math.round(clamp01(pc > 0 ? pt / d.pace.hold : me.uBoost > 0 ? me.uBoost / d.barrier.boostDur : 0) * 100), (v) => { K.rhyBar.style.transform = `scaleX(${v / 100})`; });
      put('hot', pc >= mxP || me.uBoost > 0, (v) => K.rhy.classList.toggle('hot', v));
    } else if (me.def.note) {      // 劉德華：節奏條顯示層數，分成兩格；減傷欄改成護罩剩餘量
      const d = me.def, full = me.encore >= d.encore;
      put('atk', d.note.damage, (v) => { K.atk.textContent = v; });
      put('crit', d.note.damage + d.note.blast.damage, (v) => { K.crit.textContent = v; });
      put('spd', me.speed.toFixed(1), (v) => { K.spd.textContent = v; });
      put('slow', me.slow > 0, (v) => K.spd.classList.toggle('few', v));
      put('reg', Math.ceil(me.ward || 0), (v) => { K.reg.textContent = v; });
      put('hp', `${hp} / ${mx}`, (v) => { K.hp.textContent = v; });
      put('zone', 1, () => { K.zone.style.cssText = 'left:50%;right:auto;width:2px'; });
      put('rhyT', full ? '返場就緒' : `${CHARS.melody_support.skills[3].name} ${me.encore} / ${d.encore}`, (v) => { $('b', K.rhy).textContent = v; });
      put('rhy', Math.round(clamp01(me.encore / d.encore) * 100), (v) => { K.rhyBar.style.transform = `scaleX(${v / 100})`; });
      put('hot', full, (v) => { K.rhy.classList.toggle('hot', v); F.me.el2.classList.toggle('charged', v); });
      paintCd(skinViews.pun, me.cd.primary || 0, me.cdMax?.primary || 1);
    } else if (me.def.token) {      // 防禦龍：平常顯示上下文層數；舉盾時是已擋傷害，讀條時是思考進度
      const d = me.def, up = me.state === 'refuse', th = me.state === 'think' && me.t < d.think.at;
      put('atk', `${d.token.damage}×${d.token.count}`, (v) => { K.atk.textContent = v; });
      put('crit', d.refuse.tail.damage, (v) => { K.crit.textContent = v; });
      put('spd', me.speed.toFixed(1), (v) => { K.spd.textContent = v; });
      put('slow', me.slow > 0 || up || th, (v) => K.spd.classList.toggle('few', v));
      put('reg', `${Math.round((up ? 1 - (1 - d.armor) * (1 - d.refuse.cut) : th ? 1 - (1 - d.armor) * (1 - d.think.cut) : d.armor) * 100)}%`, (v) => { K.reg.textContent = v; });
      put('hp', `${hp} / ${mx}`, (v) => { K.hp.textContent = v; });
      put('zone', 1, () => { K.zone.style.display = 'none'; });
      put('rhyT', th ? 'Thinking...' : up ? '已擋下傷害' : `上下文 ${me.ctx} / ${d.token.ctxMax}`, (v) => { $('b', K.rhy).textContent = v; });
      put('rhy', Math.round(clamp01(th ? me.t / d.think.at : up ? me.soaked / d.refuse.quota : me.ctx / d.token.ctxMax) * 100), (v) => { K.rhyBar.style.transform = `scaleX(${v / 100})`; });
      put('hot', th || (up ? me.soaked >= d.refuse.quota : me.ctx >= d.token.ctxMax), (v) => K.rhy.classList.toggle('hot', v));
      paintCd(skinViews.pun, me.cd.primary || 0, me.cdMax?.primary || 1);
    } else if (me.def.guard) {      // 鋼鐵戰士：節奏條顯示舉盾蓄力；狂怒時改為剩餘時間
      const d = me.def, rg = me.rage > 0, up = me.state === 'guard', cd = me.cd.secondary || 0;
      put('atk', rg ? d.rage.damage + d.rage.pure : d.smash.damage, (v) => { K.atk.textContent = v; });
      put('crit', d.quake.damage, (v) => { K.crit.textContent = v; });
      put('spd', me.speed.toFixed(1), (v) => { K.spd.textContent = v; });
      put('slow', me.slow > 0 || up, (v) => K.spd.classList.toggle('few', v));
      put('reg', up ? `${Math.round(d.guard.cut * 100)}%` : rg ? `-${Math.round((d.rage.taken - 1) * 100)}%` : '0%', (v) => { K.reg.textContent = v; });
      put('regf', rg, (v) => K.reg.classList.toggle('few', v));
      put('hp', `${hp} / ${mx}`, (v) => { K.hp.textContent = v; });
      put('zone', 1, () => { K.zone.style.display = 'none'; });
      put('rhyT', rg ? '全盛姿態' : up ? '開闢蓄力' : cd > 0 ? '開闢冷卻' : '開闢就緒', (v) => { $('b', K.rhy).textContent = v; });
      put('rhy', Math.round(clamp01(rg ? me.rage / d.rage.time : up ? me.charge : 1 - cd / (me.cdMax?.secondary || 1)) * 100), (v) => { K.rhyBar.style.transform = `scaleX(${v / 100})`; });
      put('hot', rg || (up && me.charge >= 1), (v) => K.rhy.classList.toggle('hot', v));
      paintCd(skinViews.pun, me.cd.primary || 0, me.cdMax?.primary || 1);
    } else if (me.def.meteor) {      // 奧術法師：節奏條顯示詠唱／硬直／大招充能
      const d = me.def, ch = me.state === 'chant', ex = me.state === 'collapse', cd = me.cd.e || 0;
      put('atk', d.mbolt.damage, (v) => { K.atk.textContent = v; });
      put('crit', d.meteor.maxDmg, (v) => { K.crit.textContent = v; });
      put('spd', ex ? '0.0' : me.speed.toFixed(1), (v) => { K.spd.textContent = v; });
      put('slow', ex || me.slow > 0, (v) => K.spd.classList.toggle('few', v));
      put('reg', `${d.meteor.chant.toFixed(1)}s`, (v) => { K.reg.textContent = v; });
      put('hp', `${hp} / ${mx}`, (v) => { K.hp.textContent = v; });
      put('zone', 1, () => { K.zone.style.display = 'none'; });
      const bar = ch ? clamp01(me.t / (me.chantMax || d.meteor.chant)) : ex ? clamp01(me.collapseT / d.meteor.collapse) : clamp01(1 - cd / (me.cdMax?.e || 1));
      put('rhy', Math.round(bar * 100), (v) => { K.rhyBar.style.transform = `scaleX(${v / 100})`; });
      put('hot', ch || cd <= 0, (v) => K.rhy.classList.toggle('hot', v));
      paintCd(skinViews.pun, me.cd.primary || 0, me.cdMax?.primary || 1);
    } else if (me.def.slash) {      // 斬擊者：節奏條改為瞬步連斬充能
      const d = me.def, cd = me.cd.secondary || 0;
      put('atk', d.slash.damage, (v) => { K.atk.textContent = v; });
      put('crit', d.cleave.damages.reduce((a, b) => a + b, 0), (v) => { K.crit.textContent = v; });
      put('spd', me.speed.toFixed(1), (v) => { K.spd.textContent = v; });
      put('slow', me.slow > 0, (v) => K.spd.classList.toggle('few', v));
      put('reg', d.shrine.fugaMax, (v) => { K.reg.textContent = v; });
      put('hp', `${hp} / ${mx}`, (v) => { K.hp.textContent = v; });
      put('zone', 1, () => { K.zone.style.display = 'none'; });
      put('rhy', Math.round(clamp01(1 - cd / (me.cdMax?.secondary || 1)) * 100), (v) => { K.rhyBar.style.transform = `scaleX(${v / 100})`; });
      put('hot', cd <= 0, (v) => K.rhy.classList.toggle('hot', v));
      paintCd(skinViews.pun, me.cd.primary || 0, me.cdMax?.primary || 1);
    } else if (me.def.bolt) {      // Faker：節奏條改為閃現的充能與無敵時間
      const d = me.def, gh = me.ghost > 0, cd = me.cd.secondary || 0;
      put('atk', d.bolt.damage, (v) => { K.atk.textContent = v; });
      put('crit', d.bolt.parts.head, (v) => { K.crit.textContent = `×${v}`; });
      put('spd', me.speed.toFixed(1), (v) => { K.spd.textContent = v; });
      put('slow', me.slow > 0, (v) => K.spd.classList.toggle('few', v));
      put('reg', d.wall.push, (v) => { K.reg.textContent = v; });
      put('hp', `${hp} / ${mx}`, (v) => { K.hp.textContent = v; });
      put('zone', 1, () => { K.zone.style.display = 'none'; });
      put('rhy', Math.round(clamp01(gh ? me.ghost / d.ghost : 1 - cd / (me.cdMax?.secondary || 1)) * 100), (v) => { K.rhyBar.style.transform = `scaleX(${v / 100})`; });
      put('hot', gh, (v) => K.rhy.classList.toggle('hot', v));
      paintCd(skinViews.pun, me.cd.primary || 0, me.cdMax?.primary || 1);
    } else {
      const d = me.def, p = d.punch, end = p.every + p.window, t = me.sincePunch, wait = Math.max(0, d.regen.delay - me.sinceHurt), hot = t >= p.every && t <= end;
      put('atk', p.damage, (v) => { K.atk.textContent = v; });
      put('crit', p.crit, (v) => { K.crit.textContent = `×${v}`; });
      put('spd', me.speed.toFixed(1), (v) => { K.spd.textContent = v; });
      put('slow', me.slow > 0, (v) => K.spd.classList.toggle('few', v));
      const reg = wait <= 0 ? `+${d.regen.rate}` : '0';
      put('reg', reg, (v) => { K.reg.textContent = v; });
      put('hp', `${hp} / ${mx}`, (v) => { K.hp.textContent = v; });
      put('hpr', wait <= 0 && hp < mx ? reg : '', (v) => { K.hpr.textContent = v; });
      put('zone', p.every / end, (v) => { K.zone.style.left = `${v * 100}%`; });
      put('rhy', t < end ? Math.round((t / end) * 100) : 0, (v) => { K.rhyBar.style.transform = `scaleX(${v / 100})`; });
      put('hot', hot, (v) => { K.rhy.classList.toggle('hot', v); K.pun.classList.toggle('hot', v); });
      const n = me.chainT > 0 ? me.chain : 0;
      put('chain', n, (v) => { K.chain.classList.toggle('on', v > 0); if (v) { K.chainN.textContent = `${v} 連段`; K.chainX.textContent = `下一招 +${Math.round(Math.min(v, d.chain.max) * d.chain.step * 100)}%`; } });
      put('chainT', n ? Math.round(me.chainT / d.chain.hold * 100) : 0, (v) => { K.chainBar.style.transform = `scaleX(${v / 100})`; });
      paintCd(skinViews.pas, wait, d.regen.delay);
    }
  };
  const feedRows = [], gunArt = {};
  const gunHTML = (n, fallback) => (gunArt[n] ? `<img class="i" alt="" src="${gunArt[n].url}" style="aspect-ratio:${gunArt[n].ratio.toFixed(3)}">` : fallback);

  const setFighterId = (f, id) => {
    if (f.id === id || !CHARS[id]) return;
    f.id = id;
    f.el.dataset.char = id;
    f.face.innerHTML = CHARS[id].face;
    f.name.textContent = CHARS[id].name;
  };
  const paintFighter = (f, d) => {
    if (f.id !== d.id) setFighterId(f, d.id);
    if (d.maxHp !== f.mx) {
      f.mx = d.maxHp;
      f.max.textContent = `/ ${Math.round(d.maxHp)}`;
      f.seg.style.setProperty('--n', Math.max(1, d.maxHp / 25));
    }
    if (d.hp !== f.hp) {
      const hp = d.hp > 0 ? Math.max(1, Math.round(d.hp)) : 0;
      f.num.textContent = hp;
      const q = clamp01(d.hp / (d.maxHp || 1));
      const heal = q > f.q;
      f.trail.classList.toggle('snap', heal);
      f.fill.style.transform = f.trail.style.transform = `scaleX(${q.toFixed(4)})`;
      f.hp = d.hp;
      f.q = q;
      f.el.classList.toggle('danger', q > 0 && q <= 0.3);
    }
  };

  const setStatus = (f, d) => {
    const flag = (k, on) => { if (on !== !!f[k]) { f[k] = on; f.el.classList.toggle(`is-${k}`, on); f.el2?.classList.toggle(`is-${k}`, on); } };
    flag('aim', !!d.scoped);
    flag('buff', !!d.buffed);
    flag('blind', d.blind > 0);
    flag('shield', d.shield > 0);
    flag('slow', d.slow > 0 || d.chill > 0);
    flag('steady', d.steady > 0);
    flag('safe', d.safe > 0);
    flag('hide', !!d.hide);
    flag('lost', !!d.lost);
    flag('frenzy', d.frenzy > 0);
    flag('chant', d.state === 'chant');
    flag('guard', d.state === 'guard');
    flag('rage', d.rage > 0);
    flag('encore', d.encore >= 2);
    flag('aegis', d.aegis > 0);
    flag('charm', d.state === 'charm');
    flag('refuse', d.state === 'refuse');
    flag('think', d.state === 'think');
    if (f === F.me && (d.mute > 0) !== !!f.muted) root.classList.toggle('muted', d.mute > 0);
    flag('muted', d.mute > 0);
    flag('exhausted', d.state === 'collapse');
    flag('dust', d.dust > 0);
    flag('sleep', d.state === 'sleep');
    flag('uboost', d.uBoost > 0);
    flag('binspin', d.state === 'spin' || d.state === 'leap');
    flag('binsun', d.state === 'sun' || d.sun > 0);
    flag('mikuhop', d.mikuHop > 0);
    flag('mikurhy', d.mikuRhythm > 0 || d.mikuAmp > 0);
    flag('mamba', !!d.hot);
    flag('tea', d.haste > 0 && d.id === 'lao_da');
    flag('god', d.god > 0);
    flag('press', d.press > 0 && !(d.god > 0));
    flag('warlust', d.god > 0 || d.state === 'darkin');
    if (f === F.me) {
      if ((d.state === 'spin' || d.state === 'leap') !== !!f._hSpin) { f._hSpin = d.state === 'spin' || d.state === 'leap'; hud.classList.toggle('is-binspin', f._hSpin); }
      if (!!f.warlust !== !!f._hWar) { f._hWar = !!f.warlust; hud.classList.toggle('is-warlust', f._hWar); }
      if ((d.state === 'sun' || d.sun > 0) !== !!f._hSun) { f._hSun = d.state === 'sun' || d.sun > 0; hud.classList.toggle('is-binsun', f._hSun); }
    }
    if (d.state === 'collapse') { const ex = f.el.querySelector('.st.exhausted'); if (ex) ex.textContent = ui.quote(d.id, 'exhausted'); }
  };

  // HUD 上次寫入的值；-1／null 代表尚未寫入
  const last = { sec: -1, low: false, aim: false, aq: -1, afull: false, buff: false, view: '', scope: false, sq: -1, sfull: false };

  const hitFx = fx($('.hm'), [{ opacity: 1, transform: 'scale(1.5)' }, { opacity: 1, transform: 'scale(1)', offset: 0.35 }, { opacity: 0, transform: 'scale(.95)' }], FADE, { duration: 340, easing: 'ease-out' });
  const hm = $('.hm');
  const pool = (sel, frames, opts) => $$(sel).map((el) => ({ el, fx: fx(el, frames, FADE, opts) }));
  const dmgs = pool('.dmg', [{ opacity: 0, translate: '0 .4em' }, { opacity: 1, translate: '0 0', offset: 0.12 }, { opacity: 1, translate: '0 -.7em', offset: 0.6 }, { opacity: 0, translate: '0 -1.300em' }], { duration: 800, easing: 'ease-out' });
  const arcs = pool('.arc', [{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 0.9, offset: 0.5 }, { opacity: 0 }], { duration: 1100, easing: 'linear' });
  let dmgI = 0, arcI = 0;

  const promptEl = $('.prompt');
  const toastEl = $('.toast', over);
  let toastT = 0;
  const lineEl = $('.line-say', over);
  let lineT = 0;

  // ── 載入 ──
  const petals = $$('.load .front path');
  const loadPct = $('.lt b');
  const loadTxt = $('.lt span');
  let lit = -1, pct = -1;

  const trLast = {}, trEl = Object.fromEntries($$('.tr [data-t]').map((e) => [e.dataset.t, e]));

  const ui = {
    settings,
    el: root,

    setLoading(p, text) {
      if (screen !== 'loading') { closePanel(); setScreen('loading'); }
      p = clamp01(p);
      const n = Math.round(p * petals.length);
      if (n !== lit) { lit = n; petals.forEach((el, i) => el.classList.toggle('on', i < n)); }
      const q = Math.round(p * 100);
      if (q !== pct) { pct = q; loadPct.textContent = `${q}%`; }
      if (text !== undefined && text !== loadTxt.textContent) loadTxt.textContent = text;
    },

    // 套用 Mod 的名稱：{ 角色: { displayName, skillNames, quotes } }；沒列出的一律回到預設文字
    setMods(mods = {}) {
      modText = {};
      for (const id of CHAR_IDS) {
        const c = CHARS[id], d = DEFAULT_TEXT[id], m = mods[id] || {}, sk = m.skillNames || {}, q = { ...(id === 'melody_support' && isAndy(m.displayName) ? DIALOGUE_BANK.andylau : null), ...m.quotes }, map = {};
        c.name = m.displayName || d.name;
        c.win = q.win || d.win; c.lose = q.lose || d.lose; c.cast = q.cast || d.cast; c.select = q.select || d.select; c.exhausted = q.exhausted || d.exhausted;
        c.skills.forEach((s, i) => { const v = sk[SKILL_KEYS[id][i]]; s.name = v || d.skills[i]; if (v) map[d.skills[i]] = v; });
        c.slots.forEach((s, i) => { const v = sk[s.slot]; s.name = v || d.slots[i]; if (v) map[d.slots[i]] ??= v; });
        if (m.displayName) map[d.name] = m.displayName;
        modText[id] = { map, names: sk, re: Object.keys(map).length ? new RegExp(Object.keys(map).sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g') : null };
        const l = $(`.roster [data-char=${id}]`);
        $('b', l).textContent = c.name; $('input', l).setAttribute('aria-label', `${c.name}，${c.role}`);
      }
      delete rp.dataset.char; delete slotsEl.dataset.for; F.me.id = F.foe.id = '';
      $('[data-do=modreset]').disabled = !Object.keys(mods).length;
      if (screen === 'select') choose({ side });
    },
    quote: (id, key) => CHARS[id]?.[key] || DEFAULT_TEXT[id]?.[key] || '',
    // 主程式算好的 3D 頭像、武器圖與電競立繪
    setArt({ faces = {}, guns = {}, splashes = {} }) {
      Object.assign(gunArt, guns);
      for (const [id, url] of Object.entries(faces)) {
        CHARS[id].face = `<img class="i" alt="" src="${url}">`;
        $(`.roster [data-char=${id}] .i`).outerHTML = CHARS[id].face;
      }
      F.me.id = F.foe.id = '';
      if (screen === 'select' && (Object.keys(faces).length || Object.keys(splashes).length)) paintPick();
    },
    charName: (id) => CHARS[id]?.name || '',
    // 句子裡的預設技能名換成 Mod 的名稱
    skillText: (id, s) => { const t = modText[id]; return t?.re ? s.replace(t.re, (k) => t.map[k]) : s; },
    shortName: (id, key) => { const v = modText[id]?.names[key]; return v ? [...v].slice(0, [...v].length === 5 ? 5 : 4).join('') : ''; },

    // 目前（或上次記住的）選擇，建立後即可讀
    get selection() { return chosen(); },
    get difficulty() { return difficulty; },
    paintSong: () => showMusic(),

    // 訓練選項：介面與快捷鍵共用
    setTrain(o) { Object.assign(train, o); showTrain(); save(); handlers.onTrain?.({ ...train, difficulty }); },
    paintTraining(v) {
      const w = (k, t) => { if (trLast[k] !== t) { trLast[k] = t; trEl[k].textContent = t; } };
      for (const k of ['sum', 'n', 'last', 'best']) w(k, String(Math.round(v[k])));
      w('dps', String(Math.round(v.dps))); w('dist', `${v.dist.toFixed(1)} m`);
      w('dummy', DUMMIES.find(([k]) => k === v.dummy)?.[1] || ''); w('noCd', v.noCd ? '開' : '關');
    },

    // 省略的欄位沿用上次選擇；顯示後會呼叫一次 onSelect 讓背景同步
    showSelect(o) {
      closePanel();
      delete root.dataset.train;
      showSettings();
      setScreen('select'); ui.match.phase('SELECT'); ui.match.ping(null);
      skill = 0;
      choose({ side: 'char' });
    },

    // opt：{ mode: 'duel'|'ffa'|'duo'|'train', foes: [{ id, ally }], online }
    showHUD(char, foe, tr = null, opt = {}) {
      closePanel();
      if (tr) root.dataset.train = '1'; else delete root.dataset.train;
      F.foe.tag.textContent = tr ? (tr.dummy === 'fight' && difficulty === 'shura' ? '修羅' : '木樁') : opt.online ? '對手' : opt.boss ? '修羅' : '電腦';
      root.classList.toggle('online', !!opt.online);
      $('.pause [data-do=resume] span').textContent = tr ? '繼續訓練' : '繼續對戰';
      $('.pause [data-do=again] span').textContent = tr ? '重設位置' : '重新開始';
      $('.pause [data-do=menu] span').textContent = opt.online ? '離開對戰' : '返回選角';
      if (CHARS[char]) meChar = char;
      setScreen('hud');
      root.dataset.me = meChar;
      if (slotsEl.dataset.for !== meChar) {
        slotsEl.dataset.for = meChar;
        slotsEl.innerHTML = CHARS[meChar].slots.map((s) => `<div class="slot s-${s.slot}"><div class="box">${ICONS[s.icon]}<div class="cd"></div><b class="cdt"></b><div class="flash"></div>${s.ammo ? '<b class="ammo"></b>' : ''}</div>${kbds(s.keys)}<span class="sn">${esc(s.name)}</span></div>`).join('');
        hudViews = {}; slotEls = {}; ammoEls = {}; last.ammo = last.ammoE = last.weapon = null;
        for (const s of CHARS[meChar].slots) {
          slotEls[s.slot] = $(`.s-${s.slot}`, slotsEl);
          if (s.slot !== 'jump') hudViews[s.slot] = mkView(slotEls[s.slot]);
          if (s.ammo) ammoEls[s.slot] = $('.ammo', slotEls[s.slot]);
        }
      }
      buildSkin(); applySkin();
      ui.match.setup({ mode: opt.mode || 'duel', meId: meChar, foeId: CHARS[foe] ? foe : pick.foe, foes: opt.foes, wins: opt.wins, goal: opt.goal });
      for (const k of ['aim', 'buff', 'blind', 'shield', 'slow', 'steady', 'safe', 'frenzy', 'guard', 'rage', 'hide', 'lost']) { F.me[k] = false; F.me.el.classList.remove(`is-${k}`); }
      setFighterId(F.me, meChar);
      setFighterId(F.foe, CHARS[foe] ? foe : pick.foe);
      ui.setPrompt(null);
      ui.setScope(false, 0);
      ui.setBlind(0);
      ui.setLockHint(false);
      hitFx.stop();
      for (const d of dmgs) d.fx.stop();
      for (const a of arcs) a.fx.stop();
    },

    showPause(on) {
      if (on) openPanel('pause'); else closePanel();
    },

    // rows：結算表的每一列；title 大字；why 一句說明；score 回合比數
    showEnd({ win, title, why, char, time, rows, score, online } = {}) {
      closePanel();
      if (CHARS[char]) meChar = char;
      setScreen('end'); ui.setRematch(false, false);
      root.dataset.me = meChar;
      root.dataset.win = win ? '1' : '0';
      $('.res strong').textContent = title || (win ? '勝利' : '落敗');
      $('.why b').textContent = why;
      ui.match.results(rows, score, time > 0 ? time : 0);
      root.classList.toggle('online', !!online);
      $('.why q').textContent = CHARS[meChar][win ? 'win' : 'lose'];
      focusBtn('.end [data-do=again]');
    },
    clearFeed() { for (const r of feedRows) { clearTimeout(r.t); r.el.remove(); } feedRows.length = 0; },
    // 線上再來一局要雙方同意
    setRematch(me, foe, s) {
      const b = $('.end [data-do=again]'); b.disabled = !!me;
      $('span', b).textContent = s?.size > 2 && (me || foe) ? `${me ? '等其他人同意' : '有人想再來一局'}（${s.votes}/${s.people}）` : me ? '等待對手同意…' : foe ? '對手想再來一局' : '再來一局（Rematch）';
    },
    // 大廳狀態改變
    setLobby(s) { ui.lobby.paint(s); if (screen === 'end') ui.setRematch(s.again[0], s.again[1], s); if (screen === 'select' && pick.mode === 'online') { if (s.me.char !== pick.char) setPick({ char: s.me.char }); paintPick(); if (s.stage === 'room') handlers.onSelect?.({ ...chosen(), show: pick.char }); } },
    setMode(mode) { setPick({ mode }); },

    // 每幀呼叫：只有數值真的改變時才寫入 DOM
    updateHUD(s) {
      const me = s.me, foe = s.foe;
      if (me) {
        paintFighter(F.me, me);
        paintSlot('primary', me);
        paintSlot('secondary', me);
        paintSlot('e', me);
        paintSlot('g', me);
        setStatus(F.me, me);
        paintSkin(me, s);
        put('gap', me.weapon === 'sniper' ? 3 : me.held ? Math.min(90, Math.round(me.gap * 2) / 2) : -1, (v) => { aimer.classList.toggle('gun', v >= 0); if (v >= 0) aimer.style.setProperty('--gap', `${v + 3}px`); });
        const prec = me.id === 'donk' ? me.frenzy > 0 : me.steady > 0 || me.still >= 0.15;
        if (prec !== last.prec) { last.prec = prec; aimer.classList.toggle('prec', prec); }
        const rel = me.reload > 0;
        if (rel !== last.rel) { last.rel = rel; aimer.classList.toggle('reloading', rel); }
        if (me.weapon) {
          if (hudViews.pistol) paintSlot('pistol', me);
          if (me.weapon !== last.weapon) {
            last.weapon = me.weapon;
            slotEls.primary?.classList.toggle('held', me.weapon === 'sniper' || me.weapon === 'ak');
            slotEls.pistol?.classList.toggle('held', me.weapon === 'pistol');
            slotEls.e?.classList.toggle('held', me.weapon === 'deagle');
          }
          if (ammoEls.pistol && me.ammo !== last.ammo) { last.ammo = me.ammo; ammoEls.pistol.textContent = me.ammo; ammoEls.pistol.classList.toggle('few', me.ammo <= 12 * 0.25); }
          if (ammoEls.primary) {
            const ak = me.mags?.ak ?? me.ammo;
            if (ak !== last.ammo) { last.ammo = ak; ammoEls.primary.textContent = ak; ammoEls.primary.classList.toggle('few', ak <= 30 * 0.25); }
          }
          if (ammoEls.e) {
            const dg = me.mags?.deagle ?? me.ammo;
            if (dg !== last.ammoE) { last.ammoE = dg; ammoEls.e.textContent = dg; ammoEls.e.classList.toggle('few', dg <= 7 * 0.25); }
          }
        }
        const low = me.hp > 0 && me.hp <= me.maxHp * 0.3;
        if (low !== last.low) { last.low = low; lowEl.classList.toggle('on', low); }
        const aim = !!me.scoped;
        if (aim !== last.aim) { last.aim = aim; aimer.classList.toggle('on', aim); }
        const q = Math.round(clamp01(rel ? 1 - me.reload / (me.reloadMax || 1) : me.charge) * 100);
        if (q !== last.aq) { last.aq = q; aimProg.style.strokeDashoffset = 100 - q; }
        const full = aim && q >= 100;
        if (full !== last.afull) { last.afull = full; aimer.classList.toggle('fullc', full); }
        const buff = !!me.buffed;
        if (buff !== last.buff) { last.buff = buff; buffEl.classList.toggle('on', buff); hud.classList.toggle('has-buff', buff); }
      }
      if (foe) { paintFighter(F.foe, foe); setStatus(F.foe, foe); }
      const sec = s.time > 0 ? Math.floor(s.time) : 0;
      if (sec !== last.sec) { last.sec = sec; clockEl.textContent = fmtClock(sec); }
      if (s.view !== last.view) { last.view = s.view; hud.dataset.view = s.view || 'fp'; }
    },

    // 技能還在冷卻時按下：圖示晃一下
    deny(slot) {
      for (const v of [hudViews[slot], skinViews[slot], ...(views[slot] || [])]) if (v && !reduce) v.el.animate?.([{ translate: '0' }, { translate: '-4px' }, { translate: '4px' }, { translate: '-2px' }, { translate: '0' }], { duration: 200 });
    },
    // 左下角戰況：同一招短時間內連續命中會合併成一列
    feed({ by, mine, kind, amount, head, through }) {
      const box = $('.feed', skinEl);
      if (!box) return;
      const now = performance.now(), prev = feedRows.at(-1), i = SKILL_KEYS[by].indexOf(KIND_SKILL[kind]);
      const merge = prev && prev.mine === mine && prev.kind === kind && now - prev.at < 1500, r = merge ? prev : { el: document.createElement('p'), mine, kind, sum: 0, n: 0, head: false, through: false };
      r.at = now; r.sum += amount; r.n++; r.head ||= !!head; r.through ||= !!through;
      if (!merge) { r.el.className = mine ? 'mine' : 'foe'; feedRows.push(r); box.append(r.el); if (feedRows.length > 4) feedRows.shift().el.remove(); }
      r.el.innerHTML = `<b>${mine ? '你' : esc(CHARS[by].name)}</b> ${esc(CHARS[by].skills[i]?.name || '')}${r.n > 1 ? ` ×${r.n}` : ''}${r.through ? ' 穿牆' : ''}${r.head ? ' 爆頭' : ''} <em>-${r.sum}</em>`;
      clearTimeout(r.t); r.t = setTimeout(() => { const k = feedRows.indexOf(r); if (k >= 0) feedRows.splice(k, 1); r.el.remove(); }, 5000);
    },

    setPrompt(text) {
      const str = text || null;
      if (str === ui.promptText) return;
      ui.promptText = str;
      promptEl.classList.toggle('on', !!str);
      if (str) {
        // 「F 轉動石門」「按 F 轉動石門」「轉動石門」都可以
        const m = /^\s*按?\s*([A-Za-z])\s*[：:]?\s+?(.+)$|^\s*按?\s*([A-Za-z])(?=[^\x00-\x7f])(.+)$/.exec(str);
        const key = (m && (m[1] || m[3])) || 'F';
        const label = ((m && (m[2] || m[4])) || str).trim();
        promptEl.firstElementChild.dataset.k = key.toUpperCase(); promptEl.firstElementChild.textContent = keyName(key.toUpperCase());
        promptEl.lastElementChild.textContent = label;
        ui.promptLabel = label;
      }
      ui.onPrompt?.(str ? ui.promptLabel : null);
    },

    // 角色台詞字幕，回傳停留毫秒數；不給文字就立刻清掉
    say(id, text) {
      clearTimeout(lineT);
      lineEl.classList.remove('on', 'loud');
      if (!text) { lineEl.classList.add('cut'); return 0; }
      const ms = holdMs(text);
      lineEl.dataset.char = id;
      lineEl.firstElementChild.textContent = CHARS[id]?.name || '';
      lineEl.lastElementChild.textContent = text;
      void lineEl.offsetWidth;      // 重新播放進場動畫
      lineEl.classList.remove('cut');
      lineEl.classList.add('on');
      lineEl.classList.toggle('loud', isLoud(text));
      lineT = setTimeout(() => lineEl.classList.remove('on', 'loud'), ms - 250);
      return ms;
    },
    toast(text) {
      clearTimeout(toastT);
      if (!text) { toastEl.classList.remove('on'); return; }
      toastEl.firstElementChild.textContent = text;
      toastEl.classList.add('on');
      toastT = setTimeout(() => toastEl.classList.remove('on'), Math.min(6000, 1800 + text.length * 110));
    },

    damageTaken({ angle = 0, amount = 0 } = {}) {
      const a = arcs[arcI = (arcI + 1) % arcs.length];
      a.el.style.transform = `rotate(${angle.toFixed(3)}rad)`;
      a.el.style.setProperty('--w', (0.55 + clamp01(amount / 40) * 0.45).toFixed(2));
      a.fx.play();
    },

    // 閃光彈／日光致盲：k 為 0~1 的遮幕強度，gold=true 時為暖金日光暈
    setBlind(k, gold = false) {
      const q = Math.round(clamp01(k) * 50) / 50;
      if (q !== last.blind) { last.blind = q; blindEl.style.opacity = q; }
      if (!!gold !== !!last.blindGold) { last.blindGold = !!gold; blindEl.classList.toggle('gold', !!gold); }
    },
    toggleBoxes() { settings.boxes = !settings.boxes; save(); showSettings(); handlers.onSettings?.({ ...settings }); return settings.boxes; },

    hitMarker({ amount, big, part, crit } = {}) {
      hm.classList.toggle('head', part === 'head');
      hm.classList.toggle('big', !!big);
      hm.classList.toggle('crit', !!crit);
      hitFx.play();
      if (amount > 0) {
        const d = dmgs[dmgI = (dmgI + 1) % dmgs.length];
        d.el.textContent = Math.round(amount);      // 只留數字，要害用顏色與大小區分；連射時四個位置輪流，不會疊字
        d.el.classList.toggle('head', part === 'head');
        d.el.classList.toggle('big', !!big);
        d.el.classList.toggle('crit', !!crit);
        d.el.style.marginLeft = `${[1.6, 3.1, 2.2, 3.8][dmgI]}em`; d.el.style.marginBottom = `${[0, 0.9, 1.9, 2.6][dmgI]}em`;
        d.fx.play();
      }
    },

    setScope(on, charge = 0) {
      on = !!on;
      if (on !== last.scope) { last.scope = on; hud.classList.toggle('scoping', on); }
      const q = on ? Math.round(clamp01(charge) * 100) : 0;
      if (q !== last.sq) { last.sq = q; scopeProg.style.strokeDashoffset = 100 - q; }
      const full = q >= 100;
      if (full !== last.sfull) { last.sfull = full; scopeEl.classList.toggle('fullc', full); }
    },

    // ── 以下供 input.js 使用 ──
    promptText: null,
    promptLabel: '',
    onPrompt: null,
    setTouch(on) {
      if (on === touch) return;
      touch = on;
      markTouch();
      buildKeys();
    },
    setLockHint(on) { root.classList.toggle('need-lock', !!on); },
    // 讓觸控鈕共用冷卻顯示；el 內需有 .cd、.cdt、.flash
    setSkillViews(map) { for (const k of ['primary', 'secondary', 'e', 'g']) views[k] = map[k] ? [mkView(map[k])] : []; },
  };

  ui.feedback = createFeedbackUI({ $, root, over, sound, onOpen: () => { waiting = null; }, context: () => { const s = chosen(); return { char: screen === 'select' ? s.char : meChar, map: s.map, mode: s.mode, touch }; } });
  let store = null; try { store = localStorage; } catch { /* 無法使用時只在這次有效 */ }
  ui.record = createRecord({ chars: CHAR_IDS, maps: MAPS.map(([v]) => v), eggs: EGGS.map((g) => g.id) }, store);
  ui.codex = createCodexUI({ $, root, over, sound, record: ui.record, quote: ui.quote, mapArt: MAP_ART, onOpen: () => { waiting = null; } });
  const splashOf = (id) => (SPLASH[id] ? `<img class="i sp" alt="" src="${SPLASH[id]}">` : (CHARS[id]?.face || ''));
  ui.match = createMatchUI({ $, root, over, chars: CHARS, splash: splashOf, esc, fmtClock, reduce });
  ui.lobby = createLobbyUI({ $, root, toast: (t) => ui.toast(t), handlers });
  markTouch();
  buildKeys();
  showSettings();
  return ui;
}
