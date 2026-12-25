// 成就與圖鑑視窗，以及結算時的解鎖通知
import { DEFS } from './sim.js';
import { CHARS, CHAR_IDS, MAPS, esc } from './ui/content.js';
import { EGGS } from './ui/dialogue.js';

const TABS = [['ach', '成就'], ['who', '角色'], ['egg', '彩蛋與地圖']];
export const CODEX_HTML = `<div class="unlock" role="status" aria-live="polite"><small></small><b></b></div>
<div class="notice cx" role="dialog" aria-modal="true" aria-labelledby="vs-cx-t" hidden><div class="nbox" tabindex="-1">
  <header><h2 id="vs-cx-t">成就與圖鑑</h2><div class="fbk cxt" role="radiogroup" aria-label="分頁">${TABS.map(([v, n], i) => `<label><input type="radio" name="vs-cx" value="${v}"${i ? '' : ' checked'}><span>${n}</span></label>`).join('')}</div><button class="btn" type="button" data-do="cxclose"><span>關閉</span></button></header>
  <div class="cxb" tabindex="0" role="region" aria-label="內容"></div>
  <p class="cxn">紀錄存在這台裝置的瀏覽器裡，清除網站資料就會消失。訓練場不列入。</p>
</div></div>`;

export function createCodexUI({ $, root, over, sound, record, quote, mapArt, onOpen }) {
  const box = $('.cx', over), panel = $('.nbox', box), body = $('.cxb', box), pop = $('.unlock', over), tab = () => $('[name=vs-cx]:checked', box).value;
  let back = null, who = null, popT = 0;
  const card = (a) => `<li class="${a.done ? 'done' : ''}"><b>${a.name}</b><span>${a.char ? `<u>${esc(CHARS[a.char].name)}</u>` : ''}${a.desc}</span>${a.done && a.note ? `<q>${a.note}</q>` : ''}<i style="--p:${a.now / a.goal}"></i><em>${a.done ? '已解鎖' : `${a.now.toLocaleString('en')} / ${a.goal.toLocaleString('en')}`}</em></li>`;
  const pages = {
    ach() {
      const l = record.view(), got = l.filter((a) => a.done).length;
      return `<p class="cxs"><b>${got}</b> / ${l.length} 個成就</p>${[['名場面', '用指定角色做到，解鎖後看梗的由來', (a) => a.char], ['生涯', '', (a) => !a.char]].map(([t, h, ok]) => `<h3>${t}${h ? `<small>${h}</small>` : ''}</h3><ul class="cxa">${l.filter(ok).map(card).join('')}</ul>`).join('')}`;
    },
    who() {
      const s = record.state.chars, c = CHARS[who], v = s[who], line = (k, n, ok, how) => `<li class="${ok ? '' : 'no'}"><small>${n}</small>${ok ? `「${esc(quote(who, k))}」` : how}</li>`;
      return `<div class="cxw"><div class="cxr" role="radiogroup" aria-label="角色">${CHAR_IDS.map((id) => `<label class="${s[id].met ? '' : 'no'}"><input type="radio" name="vs-cxw" value="${id}" aria-label="${esc(CHARS[id].name)}"${id === who ? ' checked' : ''}><span>${CHARS[id].face}<b>${esc(CHARS[id].name)}</b></span></label>`).join('')}</div>
        <article><h3>${esc(c.name)}<small>${esc(c.role)}</small></h3><p>${esc(c.intro)}</p>
        <dl><div><dt>生命</dt><dd>${DEFS[who].hp}</dd></div><div><dt>使用</dt><dd>${v.played}</dd></div><div><dt>獲勝</dt><dd>${v.won}</dd></div><div><dt>打敗對方</dt><dd>${v.beat}</dd></div></dl>
        <h4>台詞</h4><ul class="cxq">${line('select', '登場', v.met, '和這個角色打過一場後解鎖')}${line('cast', '招牌技', v.played, '用這個角色打完一場後解鎖')}${line('win', '勝利', v.won, '用這個角色贏一場後解鎖')}${line('lose', '落敗', v.beat, '打敗這個角色後解鎖')}</ul>
        <h4>技能</h4><ul class="cxk">${c.skills.map((k) => `<li><b>${esc(k.name)}</b>${esc(k.desc)}</li>`).join('')}</ul></article></div>`;
    },
    egg() {
      const { eggs, maps } = record.state;
      return `<p class="cxs"><b>${eggs.length}</b> / ${EGGS.length} 個對位彩蛋</p><ul class="cxa cxe">${EGGS.map((g) => { const ok = eggs.includes(g.id); return `<li class="${ok ? 'done' : ''}"><b>${ok ? `「${g.text}」` : '？？？'}</b><span>${g.hint}</span></li>`; }).join('')}</ul>
        <p class="cxs">地圖</p><div class="cxm">${MAPS.map(([id, name]) => `<figure class="${maps[id] ? '' : 'no'}">${mapArt[id]}<figcaption><b>${name}</b>${maps[id] ? `贏過 ${maps[id]} 場` : '還沒贏過'}</figcaption></figure>`).join('')}</div>`;
    },
  };
  const paint = () => { body.innerHTML = pages[tab()](); body.scrollTop = 0; };
  const c = {
    get isOpen() { return !box.hidden; },
    open(char) { onOpen?.(); back = document.activeElement; who = char; box.hidden = false; root.inert = true; paint(); panel.focus({ preventScroll: true }); },
    close() { if (box.hidden) return; box.hidden = true; root.inert = false; body.textContent = ''; back?.focus?.({ preventScroll: true }); back = null; },
    unlocked(list) {
      if (!list.length) return;
      $('small', pop).textContent = list.length > 1 ? `解鎖 ${list.length} 個成就` : '解鎖成就';
      $('b', pop).textContent = list.map((a) => a.name).join('、');
      pop.classList.add('on'); clearTimeout(popT); popT = setTimeout(c.hush, 4500 + list.length * 500); sound('ui_click');
    },
    hush() { clearTimeout(popT); pop.classList.remove('on'); },
  };
  box.addEventListener('change', (e) => {
    sound('ui_click');
    if (e.target.name !== 'vs-cxw') { paint(); return; }
    who = e.target.value; const top = $('.cxr', body).scrollTop, left = $('.cxr', body).scrollLeft; paint();
    Object.assign($('.cxr', body), { scrollTop: top, scrollLeft: left }); $('.cxr :checked', body).focus({ preventScroll: true });
  });
  // 按鍵不要傳到底下的選單
  box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.code === 'Escape') { e.preventDefault(); c.close(); } });
  return c;
}
