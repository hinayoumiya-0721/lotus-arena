// 意見回饋視窗：開關、字數、送出狀態。送不出去時保留已寫的內容
import { KINDS, MIN, MAX, MAX_ISSUE, sendFeedback, inboxReady, issueUrl } from './feedback.js';

export const FEEDBACK_HTML = `<div class="notice fb" role="dialog" aria-modal="true" aria-labelledby="vs-fb-t" hidden><form class="nbox" novalidate>
  <h2 id="vs-fb-t">意見回饋</h2>
  <div class="fbk" role="radiogroup" aria-label="類型">${KINDS.map(([v, n], i) => `<label><input type="radio" name="vs-fb" value="${v}"${i ? '' : ' checked'}><span>${n}</span></label>`).join('')}</div>
  <div class="fbk fbv" role="radiogroup" aria-label="送出方式"><label><input type="radio" name="vs-fbv" value="github" checked><span>GitHub Issue</span></label><label><input type="radio" name="vs-fbv" value="inbox" disabled><span>匿名送出（尚未開放）</span></label></div>
  <textarea maxlength="${MAX}" rows="5" aria-label="意見內容" placeholder="發生了什麼事，或想要什麼？"></textarea>
  <p class="fbn"><span></span><output></output></p>
  <p class="fbs" role="status"></p>
  <div class="fba"><button class="btn" type="button" data-do="fbclose"><span>取消</span></button><button class="btn main" type="submit"><span>送出</span></button></div>
</form></div>`;

export function createFeedbackUI({ $, root, over, sound, context, onOpen }) {
  const box = $('.fb', over), form = $('form', box), area = $('textarea', box), count = $('output', box), note = $('.fbn span', box), inbox = $('[value=inbox]', box), goText = $('[type=submit] span', box), status = $('.fbs', box), go = $('[type=submit]', box), cancel = $('[data-do=fbclose] span', box);
  let busy = false, back = null, picked = false;      // picked：玩家自己選過送出方式
  const git = () => form.elements['vs-fbv'].value === 'github', max = () => (git() ? MAX_ISSUE : MAX);
  const len = () => [...area.value.trim()].length;
  const paint = () => { count.textContent = `${len()} / ${max()}`; go.disabled = busy || len() < MIN || len() > max();
    note.textContent = git() ? '會在 GitHub 公開，要有帳號。會附上角色、地圖、模式和裝置類型，請不要寫個人資料。' : '不用帳號，內容不公開。會附上角色、地圖、模式和裝置類型，不會存下 IP。';
    goText.textContent = git() ? '到 GitHub 送出' : '送出'; };
  const check = async () => {
    const ok = await inboxReady(); if (busy) return;
    inbox.disabled = !ok; inbox.nextElementSibling.textContent = ok ? '匿名送出' : '匿名送出（尚未開放）';
    if (ok && !picked) inbox.checked = true;
    paint();
  };
  const f = {
    get isOpen() { return !box.hidden; },
    open() { onOpen?.(); back = document.activeElement; box.hidden = false; root.inert = true; status.textContent = ''; cancel.textContent = '取消'; paint(); area.focus({ preventScroll: true }); check(); },
    close() { if (box.hidden) return; box.hidden = true; root.inert = false; back?.focus?.({ preventScroll: true }); back = null; },
  };
  area.addEventListener('input', () => { if (!busy) { status.textContent = ''; cancel.textContent = '取消'; } paint(); });
  for (const r of form.elements['vs-fbv']) r.addEventListener('change', () => { picked = true; status.textContent = ''; paint(); });
  // 打字時按鍵不要傳到遊戲或選單
  box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.code === 'Escape' && !e.isComposing) { e.preventDefault(); f.close(); } });
  box.addEventListener('contextmenu', (e) => e.stopPropagation());
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy || len() < MIN || len() > max()) return;
    sound('ui_click'); const o = { kind: form.elements['vs-fb'].value, text: area.value.trim(), ...context() };
    if (git()) {      // 內容留著：玩家可能在 GitHub 那邊沒送出
      const w = open(issueUrl(o), '_blank'); if (w) w.opener = null;
      status.textContent = w ? '已開啟 GitHub，要在那邊按送出才算完成。' : '瀏覽器擋下了新視窗，請允許後再按一次。'; if (w) cancel.textContent = '關閉'; return;
    }
    busy = true; status.textContent = '送出中⋯'; area.readOnly = true; paint();
    try { await sendFeedback(o); area.value = ''; status.textContent = '收到了，謝謝你的意見。'; cancel.textContent = '關閉'; }
    catch (err) { status.textContent = err.message; }
    busy = false; area.readOnly = false; paint();
  });
  return f;
}
