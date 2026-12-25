// 意見回饋，玩家可選兩種送法：GitHub Issue（公開、要帳號）或匿名送到收件程式（server/feedback-worker.js，沒部署時自動停用）
export const FEEDBACK_URL = 'https://lotus-feedback.tomori-yukihina.workers.dev/';
export const ISSUE_URL = 'https://github.com/hinayoumiya-0721/lotus-arena/issues/new';
export const KINDS = [['bug', '遇到錯誤'], ['balance', '平衡'], ['idea', '想要的功能'], ['other', '其他']], MIN = 5, MAX = 1000, MAX_ISSUE = 600;      // 內容放在網址裡，太長 GitHub 會拒收
const WHY = { busy: '送得太快了，請一分鐘後再試。', full: '今天的意見箱滿了，請明天再送。', long: `最多 ${MAX} 字，請縮短一點。`, text: `請至少寫 ${MIN} 個字。`, origin: '請從線上試玩網址開啟遊戲再送出。' };

let ready = null;
/** 匿名收件開放了嗎；開放後記住，還沒開放就下次再問 */
export async function inboxReady() {
  if (ready || !FEEDBACK_URL) return !!ready;
  try { const r = await fetch(FEEDBACK_URL + '?ping', { signal: AbortSignal.timeout(5000) }); ready = r.ok && (await r.json()).ok === true; } catch { ready = false; }
  return ready;
}
/** 已填好內容的 GitHub Issue 網址；玩家要在 GitHub 上自己按送出 */
export function issueUrl({ kind, text, char, map, mode, touch }) {
  const k = KINDS.find(([v]) => v === kind)?.[1] || '其他', head = [...text.replace(/\s+/g, ' ')].slice(0, 30).join('');
  return ISSUE_URL + '?' + new URLSearchParams({ title: `[${k}] ${head}`, body: `${text}\n\n---\n角色 ${char}｜地圖 ${map}｜模式 ${mode}｜${touch ? '觸控' : '電腦'}` });
}
/** 送出一則意見；失敗時丟出可直接顯示的訊息 */
export async function sendFeedback(o) {
  let r, why;
  // text/plain：不必先送一次詢問請求
  try { r = await fetch(FEEDBACK_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(o), signal: AbortSignal.timeout(10000) }); }
  catch { throw Error(location.protocol === 'file:' ? WHY.origin : '送不出去，請確認網路後再試一次。'); }
  if (r.ok) return;
  try { why = (await r.json()).error; } catch { /* 不是預期的回應 */ }
  throw Error(Object.hasOwn(WHY, why) ? WHY[why] : '意見箱暫時沒有回應，請稍後再試。');
}
