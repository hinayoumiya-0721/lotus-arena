// 繁體／簡體切換。原始文字一律是繁體；選簡體時即時轉換畫面上的字，切回來就還原
import PAIRS from './i18n-chars.js';

const KEY = 'lotus-lang';
const CHAR = new Map();
for (let i = 0; i < PAIRS.length; i += 2) CHAR.set(PAIRS[i], PAIRS[i + 1]);
// 大陸慣用說法：先換整個詞，剩下的再逐字換
const WORDS = {
  滑鼠: '鼠标', 空白鍵: '空格键', 空白: '空格', 不能是空白: '不能为空', 音檔: '音频', 音樂檔: '音乐文件', 檔案: '文件', 檔頭: '文件头',
  載入: '加载', 線上: '在线', 線上對戰: '联机对战', 連線: '连接', 斷線: '掉线', 網路: '网络', 伺服器: '服务器', 元件: '组件', 逾時: '超时',
  資訊: '信息', 訊息: '消息', 畫質: '画质', 預設: '默认', 物件: '对象', 陣列: '数组', 欄位: '字段', 匯出: '导出', 貼圖: '贴图',
  重新整理: '刷新', 支援: '支持', 介面: '界面', 色碼: '颜色代码', 十六進位: '十六进制', 骨架: '骨骼', 頭像算圖: '头像渲染', 內建: '内置', 自選: '自定义',
  單機: '单机', 選角: '选人', 設定: '设置', 建立房間: '创建房间', 正在建立: '正在创建', 重設: '重置', 連線加入: '加入', 鈕: '键', 帳號: '账号', 橫放: '横过来', 橫向畫面: '横屏', 先直著玩: '先竖着玩', 竈: '灶', 乾: '干', 著: '着', 後: '后',
};
const ORDER = Object.keys(WORDS).sort((a, b) => b.length - a.length);
const RE = new RegExp(ORDER.join('|') + '|[\\u4e00-\\u9fff]', 'g'), CJK = /[\u4e00-\u9fff]/;
export const toHans = (s) => String(s).replace(RE, (m) => WORDS[m] ?? CHAR.get(m) ?? m);

const detect = () => {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'hans' || v === 'hant') return v;
  } catch { /* 無法使用 localStorage 時看瀏覽器語言 */ }
  for (const l of globalThis.navigator?.languages ?? []) {
    if (/^zh\b.*\b(hant|tw|hk|mo)\b/i.test(l)) return 'hant';
    if (/^zh\b/i.test(l)) return 'hans';
  }
  return 'hant';
};
let lang = detect();
const listeners = new Set();
export const getLang = () => lang;
export const t = (s) => (lang === 'hans' ? toHans(s) : s);
/** 切換語言時通知（語言鈕、貼圖上的字用） */
export const onLang = (f) => { listeners.add(f); return () => listeners.delete(f); };

const ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
const seen = new WeakMap();   // 節點 → { 欄位: [原文, 目前顯示] }
const roots = [];
function put(node, field, now, set) {
  const rec = seen.get(node) ?? {}, e = rec[field];
  // 目前的字和上次寫的一樣：只是切換語言；不一樣：遊戲寫了新的原文
  const src = e && now === e[1] ? e[0] : now;
  if (!src || !CJK.test(src)) { delete rec[field]; return; }
  const out = t(src);
  rec[field] = [src, out]; seen.set(node, rec);
  if (out !== now) set(out);
}
const text = (n) => put(n, 'text', n.data, (v) => { n.data = v; });
const attrs = (el) => { for (const a of ATTRS) if (el.hasAttribute(a)) put(el, a, el.getAttribute(a), (v) => el.setAttribute(a, v)); };
const raw = (n) => (n.nodeType === 1 ? n : n.parentElement)?.closest('[data-raw],style,script');
const visit = (n) => { if (raw(n)) return; if (n.nodeType === 3) text(n); else if (n.nodeType === 1) attrs(n); };
function walk(n) {
  visit(n);
  if (n.nodeType !== 1) return;
  const w = document.createTreeWalker(n, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  while (w.nextNode()) visit(w.currentNode);
}
const onMutate = (list) => {
  if (lang === 'hant') return;   // 繁體就是原文，不必動
  for (const m of list) { if (m.type === 'childList') m.addedNodes.forEach(walk); else visit(m.target); }
};
const mark = () => { document.documentElement.lang = lang === 'hans' ? 'zh-Hans' : 'zh-Hant'; };

/** 接管一塊畫面：現有與之後出現的字都跟著語言走 */
export function localize(root) {
  roots.push(root); mark(); walk(root);
  new MutationObserver(onMutate).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
export function setLang(v) {
  if (v === lang || (v !== 'hans' && v !== 'hant')) return;
  lang = v; mark(); roots.forEach(walk); listeners.forEach((f) => f(v));
  try { localStorage.setItem(KEY, v); } catch { /* 忽略 */ }
}
