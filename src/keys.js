// 自訂鍵位：每個動作綁一個鍵盤鍵或滑鼠鍵，存在瀏覽器裡。這裡只管對照表，不碰畫面，也不直接讀鍵盤
export const ACTIONS = [      // [動作, 說明, 預設鍵, 分組]
  ['fwd', '前進', 'KeyW', '移動'], ['back', '後退', 'KeyS', '移動'], ['left', '向左', 'KeyA', '移動'], ['right', '向右', 'KeyD', '移動'], ['jump', '跳躍', 'Space', '移動'], ['dash', '瞬移、舉盾、衝撞', 'ShiftLeft', '移動'],
  ['fire', '主要攻擊', 'Mouse0', '戰鬥'], ['alt', '次要技能', 'Mouse2', '戰鬥'], ['s1', '技能 1', 'Digit1', '戰鬥'], ['s2', '技能 2', 'Digit2', '戰鬥'], ['s3', '技能 3', 'Digit3', '戰鬥'], ['s4', '技能 4', 'Digit4', '戰鬥'],
  ['e', '特殊技能', 'KeyE', '戰鬥'], ['g', '投擲、嘲諷', 'KeyG', '戰鬥'], ['r', '換彈', 'KeyR', '戰鬥'], ['swap', '換武器', 'KeyQ', '戰鬥'],
  ['use', '互動', 'KeyF', '其他'], ['view', '切換視角', 'KeyV', '其他'], ['song', '下一首歌', 'KeyM', '其他'], ['songb', '上一首歌', 'KeyN', '其他'], ['boxes', '顯示碰撞箱', 'KeyH', '其他'], ['tdummy', '訓練場：木樁動作', 'KeyX', '其他'], ['tcd', '訓練場：無限技能', 'KeyC', '其他'], ['treset', '訓練場：重設', 'KeyT', '其他'],
];
const ADDED = new Set(['song', 'songb']), has = o => ACTIONS.every(([id]) => ADDED.has(id) || typeof o[id] === 'string');
const STORE = 'lotus-keys', DEFAULTS = Object.fromEntries(ACTIONS.map(([id, , code]) => [id, code]));
// 沒有另外指定時，右 Shift 和數字鍵盤等同主鍵
const ALIAS = { ShiftRight: 'ShiftLeft', Numpad1: 'Digit1', Numpad2: 'Digit2', Numpad3: 'Digit3', Numpad4: 'Digit4' };
const NAMES = { Mouse0: '左鍵', Mouse1: '中鍵', Mouse2: '右鍵', Mouse3: '側鍵1', Mouse4: '側鍵2', Space: '空白鍵', ShiftLeft: 'Shift', ShiftRight: '右Shift', Enter: 'Enter', Backspace: '退格', CapsLock: 'Caps', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`', IntlBackslash: '\\', Delete: 'Del', Insert: 'Ins', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn', NumpadAdd: '數+', NumpadSubtract: '數-', NumpadMultiply: '數*', NumpadDivide: '數/', NumpadDecimal: '數.', NumpadEnter: '數Enter' };
export const codeName = c => (Object.hasOwn(NAMES, c) && NAMES[c]) || (/^Key([A-Z])$/.exec(c) || /^Digit(\d)$/.exec(c))?.[1] || (/^Numpad(\d)$/.test(c) ? `數${c.at(-1)}` : c);
// Ctrl、Alt、Win 會觸發瀏覽器快速鍵（例如 Ctrl+W 關掉分頁），功能鍵與 Esc 也留給瀏覽器和選單
export const allowed = c => Object.hasOwn(NAMES, c) || /^(Key[A-Z]|Digit\d|Numpad\d)$/.test(c);

let binds = { ...DEFAULTS }, map = {};
const listeners = new Set(), index = () => { map = Object.fromEntries(Object.entries(binds).map(([id, c]) => [c, id])); };
export const valid = o => !!o && typeof o === 'object' && ACTIONS.every(([id]) => typeof o[id] === 'string' && allowed(o[id])) && new Set(ACTIONS.map(([id]) => o[id])).size === ACTIONS.length;
// 舊存檔沒有後來新增的動作：補上預設鍵，被用掉了就找一個空的字母鍵
function fill(o) { const used = new Set(Object.values(o)); if (!has(o)) return; for (const [id, , code] of ACTIONS) if (ADDED.has(id) && o[id] === undefined) { const c = !used.has(code) ? code : [...'BJKLPOIUYZMN'].map(k => 'Key' + k).find(k => !used.has(k)); if (c) { o[id] = c; used.add(c); } } }
try { const o = JSON.parse(globalThis.localStorage?.getItem(STORE) || 'null'); if (o && typeof o === 'object') fill(o); if (valid(o)) binds = Object.fromEntries(ACTIONS.map(([id]) => [id, o[id]])); } catch { /* 讀不到就用預設鍵 */ }
index();
const changed = () => { index(); try { if (isDefault()) globalThis.localStorage?.removeItem(STORE); else globalThis.localStorage?.setItem(STORE, JSON.stringify(binds)); } catch { /* 無痕模式：只在這次有效 */ } for (const f of listeners) f(); };

export const onKeys = f => { listeners.add(f); };
export const bindOf = id => binds[id];
export const isDefault = () => ACTIONS.every(([id]) => binds[id] === DEFAULTS[id]);
/** 這個鍵對應哪個動作；沒有就是 undefined */
export const actionOf = code => map[code] ?? map[ALIAS[code]];
/** 改鍵。新鍵已經被別的動作用掉時兩邊互換；回傳被換掉的動作名稱（沒有就是 ''），不能用的鍵回傳 null */
export function setBind(id, code) {
  if (!(id in DEFAULTS) || !allowed(code)) return null;
  const other = map[code]; if (other === id) return '';
  if (other) binds[other] = binds[id];
  binds[id] = code; changed();
  return other ? ACTIONS.find(([a]) => a === other)[1] : '';
}
export function resetBinds() { binds = { ...DEFAULTS }; changed(); }

// 畫面文字：把說明裡的預設鍵名換成目前的鍵名
const LABEL = Object.fromEntries(ACTIONS.map(([id, , code]) => [codeName(code), id])); LABEL['空白'] = 'jump';
export const keyName = k => { if (k === 'WASD') { const n = ['fwd', 'left', 'back', 'right'].map(i => codeName(binds[i])); return n.every(q => q.length === 1) ? n.join('') : n.join(' '); } const id = LABEL[k]; return !id ? k : binds[id] === DEFAULTS[id] ? k : codeName(binds[id]); };
export const keyList = s => s.replace(/WASD|左鍵|右鍵|空白鍵|Shift|[A-Z1-4](?![A-Za-z0-9])/g, keyName);      // 「2、右鍵、Shift」這種清單
export const keyText = s => isDefault() ? s : s.replace(/左鍵|右鍵/g, keyName).replace(/按 ?([A-Z1-4])(?![A-Za-z0-9])/g, (m, k) => m.replace(k, keyName(k)));      // 句子裡提到的鍵
