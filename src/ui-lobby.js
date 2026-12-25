// 線上大廳面板（放在選角畫面右側）：建立房間、加入房間、等待、準備
export const LOBBY_HTML = `<div class="lob">
  <div class="l-idle"><div class="l-mk"><button class="go l-new" type="button" data-do="onew"><span>開 1v1 房</span></button><button class="go l-new l-new4" type="button" data-do="onew4"><span>開四人大亂鬥</span></button></div>
    <p class="l-or"><span>或加入朋友的房間</span></p>
    <form class="l-join"><input class="l-code" type="text" inputmode="text" maxlength="6" placeholder="輸入房號" aria-label="房號" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"><button type="submit" class="l-go">連線加入</button></form></div>
  <div class="l-wait"><p class="l-t">房號</p><div class="l-num" aria-live="polite"></div><button class="l-copy" type="button" data-do="ocopy">複製房號</button></div>
  <p class="l-msg" role="status" aria-live="polite"></p>
  <button class="lk l-leave" type="button" data-do="oleave">取消</button></div>`;

export function createLobbyUI({ $, root, toast, handlers }) {
  const box = $('.lob'), msg = $('.l-msg'), num = $('.l-num'), code = $('.l-code'), leave = $('.l-leave');
  let last = { stage: 'idle', size: 2, me: {}, foe: null, seats: [] };
  $('.l-join').addEventListener('submit', (e) => { e.preventDefault(); handlers.onLobby?.('join', code.value); });
  code.addEventListener('input', () => { code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  return {
    get state() { return last; },
    get inRoom() { return last.stage === 'room' && !!last.synced; },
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
      last = s; root.dataset.lobby = s.stage; root.toggleAttribute('data-quad', s.size > 2 && s.stage !== 'idle'); box.dataset.role = s.role || '';
      num.innerHTML = [...s.code].map((c) => `<i>${/[A-Z0-9]/.test(c) ? c : ''}</i>`).join('');
      const foe = s.foe, four = s.size > 2, wait = `目前 ${s.people} 人`;
      msg.textContent = s.error || { idle: '四人房沒滿也能開，空位由電腦補。', opening: '正在建立房間…', wait: four ? '等朋友加入，兩個人以上就能開始…' : '等待對手加入…', joining: `正在連線到 ${s.code}…`, room: !s.synced ? '已連線，正在同步…' : s.count > 0 ? `${s.count}` : s.count < 0 ? '等待大家載入…' : four ? (s.role === 'host' ? (s.canStart ? `${wait}，大家都準備好了` : `${wait}，等大家按準備`) : s.me.ready ? `${wait}，等房主開始` : `${wait}，選好角色就按準備`) : foe.ready && !s.me.ready ? '對手準備好了，就等你' : s.me.ready ? '已準備，等待對手…' : s.role === 'host' ? '選好角色和場地就按準備' : '場地由房主決定，選好角色就按準備' }[s.stage];
      box.classList.toggle('err', !!s.error); box.classList.toggle('count', s.count > 0); box.classList.toggle('busy', ['opening', 'joining', 'wait'].includes(s.stage));
      leave.textContent = s.stage === 'room' ? '離開房間' : '取消';
    },
  };
}
