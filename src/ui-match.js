// 賽制演出與賽後介面：VS 橫幅、回合字卡、K.O.、回合圓點、大亂鬥計分、結算表、斷線視窗
export const MATCH_HTML = `<div class="show" aria-hidden="true">
  <div class="vsb"></div>
  <div class="rt"><b></b><small></small></div>
  <div class="note"></div>
  <div class="kills"></div>
  <div class="ping"><i></i><span></span></div>
  <div class="mate"><b>隊友</b><span></span><svg viewBox="0 0 20 12" focusable="false"><path d="M2 2h16l-8 8z"/></svg></div>
</div>`;
export const NOTICE_HTML = '<div class="notice" role="alertdialog" aria-modal="true" aria-labelledby="vs-nt" hidden><div class="nbox"><h2 id="vs-nt"></h2><p></p><button class="btn main" type="button" data-do="noticeok"><span>返回主選單</span></button></div></div>';
export const MID_HTML = '<div class="mid"><span class="pips me"></span><div class="clock"><span>0:00</span></div><span class="pips foe"></span><em class="rn"></em></div><div class="foes3"></div>';
export const STAT_HTML = '<table class="stat"><thead><tr><th scope="col"></th><th scope="col">總傷害</th><th scope="col">剩餘血量</th><th scope="col">擊殺數</th></tr></thead><tbody></tbody></table>';

export function createMatchUI({ $, root, over, chars, splash, esc, fmtClock, reduce }) {
  const vsb = $('.vsb'), rt = $('.rt'), note = $('.note'), kills = $('.kills'), ping = $('.ping'), foes3 = $('.foes3'), rn = $('.rn'), mate = $('.mate'), notice = $('.notice', over);
  const pips = { me: $('.pips.me'), foe: $('.pips.foe') };
  let rtT = 0, board = [], cache = {}, noticeFn = null;
  const set = (k, v, fn) => { if (cache[k] !== v) { cache[k] = v; fn(v); } };
  const replay = (el) => { el.classList.remove('on'); if (!reduce) void el.offsetWidth; el.classList.add('on'); };

  const m = {
    phase(p) { root.dataset.phase = p; if (p === 'SELECT' || p === 'FIGHT') vsb.classList.remove('on'); },

    // 開場橫幅：list 為 [{ id, tag }]，第一個是自己
    versus(list, team = false, meta = {}) {
      const cell = (q) => `<div class="vc" data-char="${q.id}"><u class="spwrap">${splash ? splash(q.id) : chars[q.id].face}</u><div class="vmeta"><span class="vtag">${esc(q.tag)}</span><b>${esc(chars[q.id].name)}</b><em class="vrole">${esc(chars[q.id].role || '')}</em></div></div>`;
      const fmt = [meta.map, meta.rule === 'ffa' ? 'FREE FOR ALL' : meta.rule === 'duo' ? '2V2 BO3' : '1V1 BO3'].filter(Boolean).join(' • ');
      const crest = (txt, cls = '') => `<strong class="vx${cls}">${fmt ? `<i>${esc(fmt)}</i>` : ''}<span>${txt}</span></strong>`;
      vsb.className = `vsb${list.length > 2 ? ' four' : ''}${team ? ' team' : ''}`;
      vsb.innerHTML = list.length > 2
        ? list.map(cell).join('') + crest(team ? 'VS' : 'FREE FOR ALL', team ? '' : ' ffa-hd')
        : `${cell(list[0])}${crest('VS')}${cell(list[1])}`;
      replay(vsb);
    },
    // 中央字卡；kind：round／fight／ko
    card(text, sub = '', kind = 'round', ms = 0) {
      clearTimeout(rtT);
      if (!text) { rt.classList.remove('on'); return; }
      vsb.classList.remove('on');
      rt.dataset.kind = kind; rt.firstElementChild.textContent = text; rt.lastElementChild.textContent = sub;
      replay(rt);
      if (ms) rtT = setTimeout(() => rt.classList.remove('on'), ms);
    },

    // 對戰開始時設定計分區。mode：duel／ffa／duo／train
    setup({ mode, meId, foeId, foes = [], wins = 2, goal = 3 }) {
      cache = {}; root.dataset.rule = mode; kills.replaceChildren(); m.note(''); m.card(''); m.mate(null);
      for (const [k, id] of [['me', meId], ['foe', foeId]]) { pips[k].dataset.char = id; pips[k].innerHTML = mode === 'duel' || mode === 'duo' ? '<i></i>'.repeat(wins) : ''; }
      rn.textContent = mode === 'ffa' ? `先拿 ${goal} 擊殺` : '';
      foes3.innerHTML = mode === 'ffa' || mode === 'duo' ? foes.map((f) => `<div class="f3${f.ally ? ' ally' : ''}" data-char="${f.id}"><u>${chars[f.id].face}</u><div class="fi"><span class="fn">${esc(chars[f.id].name)}</span><span class="hb"><i></i></span><span class="fk"></span></div></div>`).join('') : '';
      board = [...foes3.children].map((el) => ({ el, bar: el.querySelector('.hb i'), k: el.querySelector('.fk') }));
    },
    score(round, me, foe) {
      set('round', round, (v) => { rn.textContent = `第 ${v} 回合`; });
      set('sm', me, (v) => [...pips.me.children].forEach((e, i) => e.classList.toggle('on', i < v)));
      set('sf', foe, (v) => [...pips.foe.children].forEach((e, i) => e.classList.toggle('on', i < v)));
    },
    ffa(me, foes, goal) {
      set('mine', `擊殺 ${me.kills}/${goal}　剩 ${Math.max(0, me.lives)} 命`, (v) => { rn.textContent = v; });
      foes.forEach((f, i) => {
        const b = board[i]; if (!b) return;
        set(`h${i}`, Math.round(Math.max(0, f.hp / f.maxHp) * 60), (v) => { b.bar.style.transform = `scaleX(${v / 60})`; });
        set(`k${i}`, f.lives > 0 ? `殺 ${f.kills}・命 ${f.lives}` : `殺 ${f.kills}・淘汰`, (v) => { b.k.textContent = v; });
        set(`d${i}`, f.dead, (v) => b.el.classList.toggle('down', v));
        set(`s${i}`, !!f.unseen, (v) => b.el.classList.toggle('lost', v));
        set(`o${i}`, f.lives <= 0, (v) => b.el.classList.toggle('out', v));
      });
    },
    // 2v2：隊友與兩名對手的血量
    duo(list) {
      list.forEach((f, i) => {
        const b = board[i]; if (!b) return;
        set(`h${i}`, Math.round(Math.max(0, f.hp / f.maxHp) * 60), (v) => { b.bar.style.transform = `scaleX(${v / 60})`; });
        set(`k${i}`, `${b.el.classList.contains('ally') ? '隊友' : '對手'}・${f.dead ? '倒下' : Math.ceil(f.hp)}`, (v) => { b.k.textContent = v; });
        set(`d${i}`, f.dead, (v) => { b.el.classList.toggle('down', v); b.el.classList.toggle('out', v); });
      });
    },
    // 隊友頭上的標記；x、y 是畫面百分比
    mate(x, y, dist) {
      set('mt', x === null, (v) => mate.classList.toggle('on', !v)); if (x === null) return;
      mate.style.left = `${x.toFixed(2)}%`; mate.style.top = `${y.toFixed(2)}%`;
      set('md', Math.round(dist), (v) => { mate.children[1].textContent = `${v} m`; });
    },
    kill(by, victim, why, mine) {
      const p = document.createElement('p'); p.className = mine;
      p.innerHTML = by ? `<b data-char="${by}">${esc(chars[by].name)}</b><span>${why === 'fall' ? '打落' : '擊倒'}</span><b data-char="${victim}">${esc(chars[victim].name)}</b>` : `<b data-char="${victim}">${esc(chars[victim].name)}</b><span>${why === 'edge' ? '倒在結界前' : '掉下懸崖'}</span>`;
      kills.append(p); if (kills.children.length > 4) kills.firstChild.remove(); setTimeout(() => p.remove(), 5000);
    },
    note(text) { set('note', text, (v) => { note.textContent = v; note.classList.toggle('on', !!v); }); },
    ping(ms) { set('ping', ms === null ? '' : Math.round(ms), (v) => { ping.classList.toggle('on', v !== ''); ping.dataset.q = v === '' ? '' : v < 90 ? 'good' : v < 180 ? 'mid' : 'bad'; ping.lastElementChild.textContent = v === '' ? '' : `Ping ${v} ms`; }); },

    // rows：[{ id, tag, me, win, dealt, hp, maxHp, kills }]
    results(rows, score, time) {
      $('.stat tbody').innerHTML = rows.map((r) => `<tr class="${r.win ? 'w' : ''}${r.me ? ' mine' : ''}" data-char="${r.id}"><th scope="row"><u>${chars[r.id].face}</u>${esc(chars[r.id].name)}<em>${esc(r.tag)}</em></th><td>${Math.round(r.dealt)}</td><td>${Math.max(0, Math.ceil(r.hp))}<i> / ${r.maxHp}</i></td><td>${r.kills}</td></tr>`).join('');
      $('.why span').textContent = `${score ? `回合比數 ${score}　` : ''}對戰時間 ${fmtClock(time)}`;
    },

    notice(title, text, fn) { notice.querySelector('h2').textContent = title; notice.querySelector('p').textContent = text; notice.hidden = false; noticeFn = fn || null; notice.querySelector('button').focus({ preventScroll: true }); },
    get noticeOpen() { return !notice.hidden; },
    closeNotice() { notice.hidden = true; const f = noticeFn; noticeFn = null; f?.(); },
  };
  return m;
}
