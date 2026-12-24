// 線上大廳面板（放在選角畫面右側）：建立房間、加入房間、等待、準備
export const LOBBY_HTML = `<div class="lob">
  <div class="l-idle"><button class="go l-new" type="button" data-do="onew"><span>建立房間</span></button>
    <p class="l-or"><span>或加入朋友的房間</span></p>
    <form class="l-join"><input class="l-code" type="text" inputmode="text" maxlength="6" placeholder="輸入房號" aria-label="房號" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"><button type="submit" class="l-go">連線加入</button></form></div>
  <div class="l-wait"><p class="l-t">房號</p><div class="l-num" aria-live="polite"></div><button class="l-copy" type="button" data-do="ocopy">複製房號</button></div>
  <p class="l-msg" role="status" aria-live="polite"></p>
  <button class="lk l-leave" type="button" data-do="oleave">取消</button></div>`;

export function createLobbyUI({ $, root, toast, handlers }) {
  const box = $('.lob'), msg = $('.l-msg'), num = $('.l-num'), code = $('.l-code'), leave = $('.l-leave');
  let last = { stage: 'idle', me: {}, foe: null };
  $('.l-join').addEventListener('submit', (e) => { e.preventDefault(); handlers.onLobby?.('join', code.value); });
  code.addEventListener('input', () => { code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  return {
    get state() { return last; },
    get inRoom() { return last.stage === 'room' && !!last.foe; },
    async copy() {
      const t = last.code;
      try { await navigator.clipboard.writeText(t); }
      catch {      // 用檔案直接開啟時可能沒有剪貼簿權限，改用舊方法
        const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select();
        const ok = document.execCommand?.('copy'); a.remove(); if (!ok) { toast(`無法自動複製，房號是 ${t}`); return; }
      }
      toast('房號已複製，傳給朋友就能加入');
    },
    paint(s) {
      last = s; root.dataset.lobby = s.stage; box.dataset.role = s.role || '';
      num.innerHTML = [...s.code].map((c) => `<i>${/[A-Z0-9]/.test(c) ? c : ''}</i>`).join('');
      const foe = s.foe;
      msg.textContent = s.error || { idle: '兩個人各自開啟同一份遊戲，用房號連線。', opening: '正在建立房間…', wait: '等待對手加入…', joining: `正在連線到 ${s.code}…`, room: !foe ? '已連線，正在同步…' : s.count > 0 ? `${s.count}` : s.count < 0 ? '等待雙方載入…' : foe.ready && !s.me.ready ? '對手準備好了，就等你' : s.me.ready ? '已準備，等待對手…' : s.role === 'host' ? '選好角色和場地就按準備' : '場地由房主決定，選好角色就按準備' }[s.stage];
      box.classList.toggle('err', !!s.error); box.classList.toggle('count', s.count > 0); box.classList.toggle('busy', ['opening', 'joining', 'wait'].includes(s.stage));
      leave.textContent = s.stage === 'room' ? '離開房間' : '取消';
    },
  };
}
