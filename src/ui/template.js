// 介面的 HTML 範本
import shotLotus from '../../assets/map-lotus.webp';
import shotShinjuku from '../../assets/map-shinjuku.webp';
import shotSand from '../../assets/map-sand.webp';
import shotRift from '../../assets/map-rift.webp';
import shotTraining from '../../assets/map-training.webp';
import { MID_HTML, MATCH_HTML, STAT_HTML, NOTICE_HTML } from '../ui-match.js';
import { FEEDBACK_HTML } from '../ui-feedback.js';
import { CODEX_HTML } from '../ui-codex.js';
import { LOBBY_HTML } from '../ui-lobby.js';
import { ACTIONS, keyName } from '../keys.js';
import { ICONS, lotus } from './icons.js';
import { MODES, TRAITS, TRAIN_MAPS, DUMMIES, DIFFS, CHAR_IDS, CHARS, ROLES, ROLE_OF } from './content.js';

// ───────────────────────── 範本 ─────────────────────────
// data-k 記住預設鍵名，改鍵時只要重寫文字
export const kbd = (k) => `<kbd data-k="${k}">${keyName(k)}</kbd>`;
export const kbds = (keys) => `<span class="keys">${keys.map(kbd).join('')}</span>`;

// 地圖橫幅：遊戲場景的實拍縮圖
const domeThumb = `<svg class="i" viewBox="0 0 240 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="dmBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#141a32"/><stop offset=".55" stop-color="#0b0f22"/><stop offset="1" stop-color="#090c18"/></linearGradient>
    <linearGradient id="dmRf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dce4f5"/><stop offset="1" stop-color="#69758f"/></linearGradient>
    <linearGradient id="dmSc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#28f2ff"/><stop offset=".5" stop-color="#7c4dff"/><stop offset="1" stop-color="#ff3eb5"/></linearGradient>
    <linearGradient id="dmBm" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#28f2ff" stop-opacity=".95"/><stop offset="1" stop-color="#ffd24a" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="240" height="120" fill="url(#dmBg)"/>
  <path d="M0 0h240v28Q120 4 0 28Z" fill="url(#dmRf)"/>
  <g stroke="#39445c" stroke-width="1" opacity=".7"><path d="M0 24 34 0M36 22 72 0M76 18 112 0M116 16 152 0M156 18 192 0M196 22 232 0"/><path d="M240 24 206 0M204 22 168 0M164 18 128 0M124 16 88 0M84 18 48 0M44 22 8 0"/></g>
  <polygon points="40,14 20,76 62,76" fill="#28f2ff" opacity=".22"/><polygon points="88,12 58,82 106,82" fill="#a855ff" opacity=".22"/>
  <polygon points="152,12 134,82 182,82" fill="#ffd24a" opacity=".2"/><polygon points="200,14 178,76 220,76" fill="#ff3eb5" opacity=".22"/>
  <g fill="#28f2ff"><circle cx="14" cy="48" r="2"/><circle cx="24" cy="54" r="1.8"/><circle cx="216" cy="52" r="2"/><circle cx="228" cy="46" r="1.8"/><circle cx="32" cy="64" r="2"/><circle cx="204" cy="66" r="2"/></g>
  <g fill="#ff3eb5"><circle cx="18" cy="58" r="1.8"/><circle cx="28" cy="46" r="1.8"/><circle cx="208" cy="58" r="1.8"/><circle cx="222" cy="60" r="1.8"/></g>
  <g fill="#ffd24a"><circle cx="10" cy="60" r="1.7"/><circle cx="38" cy="52" r="1.7"/><circle cx="198" cy="48" r="1.7"/><circle cx="232" cy="56" r="1.7"/></g>
  <rect x="74" y="34" width="92" height="36" rx="2" fill="#090c1c" stroke="#28f2ff" stroke-width="1.6"/>
  <rect x="78" y="38" width="84" height="28" fill="url(#dmSc)" opacity=".45"/>
  <text x="120" y="54" fill="#fff" font-size="14" font-weight="900" text-anchor="middle" font-family="Arial,sans-serif">LIVE</text>
  <g fill="#1c2233" stroke="#28f2ff" stroke-width="1"><rect x="64" y="70" width="112" height="10"/><rect x="108" y="80" width="24" height="20"/><rect x="52" y="86" width="136" height="9" stroke="#e848ff"/></g>
  <ellipse cx="120" cy="91" rx="22" ry="8" fill="#252c40" stroke="#28f2ff" stroke-width="1.4"/>
  <ellipse cx="64" cy="90.5" rx="11" ry="4.5" fill="#252c40" stroke="#ffd24a" stroke-width="1.2"/>
  <ellipse cx="176" cy="90.5" rx="11" ry="4.5" fill="#252c40" stroke="#ffd24a" stroke-width="1.2"/>
  <rect x="107" y="65" width="26" height="26" fill="url(#dmBm)" opacity=".65"/>
  <rect x="57" y="70" width="14" height="20" fill="url(#dmBm)" opacity=".55"/>
  <rect x="169" y="70" width="14" height="20" fill="url(#dmBm)" opacity=".55"/>
  <g opacity=".85"><circle cx="24" cy="96" r="2" fill="#28f2ff"/><circle cx="38" cy="106" r="2" fill="#ff3eb5"/><circle cx="96" cy="110" r="2" fill="#ffd24a"/><circle cx="144" cy="108" r="2" fill="#28f2ff"/><circle cx="200" cy="106" r="2" fill="#a855ff"/><circle cx="218" cy="96" r="2" fill="#ffd24a"/></g>
</svg>`;
export const MAP_ART = { ...Object.fromEntries(Object.entries({ lotus: shotLotus, shinjuku: shotShinjuku, sand_citadel: shotSand, emerald_rift: shotRift, training: shotTraining }).map(([k, u]) => [k, `<img class="i" alt="" src="${u}">`])), tokyo_dome_live: domeThumb };
export const SIDES = [['char', '你'], ['foe', '電腦'], ['f1', '電腦'], ['f2', '電腦']];   // f1、f2 只用在大亂鬥與 2v2；2v2 時 f2 是隊友

const barHTML = (who) => `<div class="fighter ${who}"><div class="face"></div>
  <div class="info"><div class="line"><strong class="name"></strong><span class="tag"></span><span class="hpn"><b>0</b><i>/ 0</i></span></div>
  <div class="bar"><div class="trail"></div><div class="fill"></div><div class="seg"></div></div>
  <div class="states"><span class="st aim">瞄準中</span><span class="st buff">增傷</span><span class="st blinded">致盲</span><span class="st shield">護盾</span><span class="st slow">減速</span><span class="st steady">精準</span><span class="st frenzy">狂熱</span><span class="st safe">復活保護</span><span class="st hide">草叢隱身</span><span class="st lost">不見蹤影</span><span class="st chant">詠唱中</span><span class="st guard">舉盾</span><span class="st rage">全盛姿態</span><span class="st encore">返場就緒</span><span class="st aegis">巨星護盾</span><span class="st charm">魅惑</span><span class="st refuse">拒答盾</span><span class="st think">Thinking...</span><span class="st muted">已達使用上限</span><span class="st exhausted">魔力耗盡⋯⋯</span><span class="st dust">夢塵</span><span class="st sleep">昏睡 Zzz</span><span class="st uboost">蹲滑加速</span><span class="st binspin">反擊風暴</span><span class="st binsun">世一上強化</span><span class="st mikuhop">音階高跳</span><span class="st mikurhy">節奏加速</span><span class="st mamba">曼巴精神</span><span class="st tea">冰紅茶加速</span><span class="st god">天神下凡</span><span class="st press">進攻吸血</span></div></div></div>`;

export const TEMPLATE = `
<div class="hud" aria-hidden="true">
  <div class="low"></div>
  <div class="scope"><svg viewBox="-100 -100 200 200" focusable="false">
    <circle class="rim" r="98.500"/><circle class="track" r="91"/><circle class="prog" r="91" pathLength="100" transform="rotate(-90)"/>
    <g class="ticks">${Array.from({ length: 40 }, (_, k) => `<path d="M0-87v${k % 10 === 0 ? 7 : k % 5 === 0 ? 5 : 2.5}" transform="rotate(${k * 9})"/>`).join('')}</g>
    <path class="lines" d="M-98 0H-7M7 0H98M0-98V-7M0 7V98"/>
    <path class="mils" d="M-60-2v4M-45-2v4M-30-3v6M-15-2v4M15-2v4M30-3v6M45-2v4M60-2v4M-2 15h4M-3 30h6M-2 45h4M-3 60h6"/>
    <path class="lock" d="M-13-7v-6h6M13-7v-6h-6M-13 7v6h6M13 7v6h-6"/><circle class="dot" r="1.300"/></svg>
    <div class="full">蓄力全滿</div></div>
  <div class="aimer"><svg viewBox="-50 -50 100 100" focusable="false">
    <circle class="track" r="22"/><circle class="prog" r="22" pathLength="100" transform="rotate(-90)"/>
    <path class="br" d="M-10-5v-5h5M10-5v-5h-5M-10 5v5h5M10 5v5h-5"/><path class="x-jiyue" d="M-13.500-6.500A15 15 0 0 1 13.500-6.500M-13.500 6.500A15 15 0 0 0 13.500 6.500M0-19v-5M0 19v5"/><circle class="dot" r="2.200"/></svg><div class="xh"><i></i><i></i><i></i><i></i></div><span class="rel">換彈中</span></div>
  <div class="hits"><svg class="hm" viewBox="-50 -50 100 100" focusable="false"><path d="M-9-9l-11-11M9-9l11-11M-9 9l-11 11M9 9l11 11"/></svg><b class="dmg"></b><b class="dmg"></b><b class="dmg"></b><b class="dmg"></b></div>
  <div class="arcs">${'<svg class="arc" viewBox="-100 -100 200 200" focusable="false"><path d="M-46-80A92 92 0 0 1 46-80 130 130 0 0 0-46-80Z"/></svg>'.repeat(4)}</div>
  <div class="blind"></div>
  <div class="top">${barHTML('me')}${MID_HTML}${barHTML('foe')}</div>
  <div class="prompt">${kbd('F')}<span></span></div>
  <div class="lockhint">點一下畫面，鎖定滑鼠視角</div>
  <div class="dockhud"><div class="buffed">${ICONS.gesture}<span>下一發狙擊增傷</span></div><div class="slots"></div></div>
  <div class="skin"></div>
  <div class="tr"><p class="tt">訓練場</p>
    <div class="ts"><div class="big"><small>連段傷害</small><b data-t="sum">0</b></div><div><small>連擊</small><b data-t="n">0</b></div><div><small>最近一擊</small><b data-t="last">0</b></div><div><small>每秒傷害</small><b data-t="dps">0</b></div><div><small>最高連段</small><b data-t="best">0</b></div><div><small>距離</small><b data-t="dist">0</b></div></div>
    <ul><li>${kbd('X')}木樁<em data-t="dummy"></em></li><li>${kbd('C')}無限技能<em data-t="noCd"></em></li><li>${kbd('T')}重設位置</li></ul></div>
  <div class="hints"><span>${kbd('V')}切換視角</span><span><kbd>Esc</kbd>暫停</span></div>
</div>
${MATCH_HTML}
<section class="scr sel" aria-label="選擇角色與地圖">
  <div class="topbar">
    <div class="modes" role="radiogroup" aria-label="模式">${MODES.map(([v, n, x]) => `<label data-mode="${v}"><input type="radio" name="vs-mode" value="${v}"><span>${n}${x ? ` <small>${x}</small>` : ''}</span></label>`).join('')}</div>
    <div class="tools"><button class="lk langbtn" type="button" data-do="lang" data-raw></button><button class="lk" type="button" data-do="modpick">載入 Mod</button><button class="lk" type="button" data-do="modreset" disabled>還原預設</button>
    <button class="lk gearbtn" type="button" data-do="settings" aria-label="設定">${ICONS.gear}</button></div>
  </div>
  <input type="file" accept=".json,application/json" class="modfile" hidden>
  <div class="board">
  <div class="rp"><p class="role"></p><h2></h2>
    <dl class="traits">${TRAITS.map((n) => `<div><dt>${n}</dt><dd aria-label=""><i></i><i></i><i></i><i></i><i></i></dd></div>`).join('')}</dl>
    <div class="skills" role="tablist" aria-label="介紹與技能"></div>
    <div class="about" id="vs-about" role="tabpanel"><h3><b></b><span></span></h3><p class="say"></p><p></p></div></div>
  <div class="mt">
    <div class="duel" role="tablist" aria-label="選擇哪一邊">${SIDES.map(([v, n]) => `<button type="button" role="tab" id="vs-tab-${v}" aria-controls="vs-roster" data-side="${v}"><span class="fc"></span><span class="tx"><small>${n}</small><b></b></span></button>`).join('')}<i class="vs">VS</i></div>
    <button class="lk reroll" type="button" data-do="reroll">隨機換一批對手</button>
    ${LOBBY_HTML}
    <div class="opt"><p class="ol">場地</p><div class="maps" role="radiogroup" aria-label="地圖">${TRAIN_MAPS.map(([v, n]) => `<label data-map="${v}"><input type="radio" name="vs-map" value="${v}" aria-label="${n}"><span>${MAP_ART[v]}<b>${n.replace(/（(.+)）/, '<small>$1</small>')}</b></span></label>`).join('')}</div></div>
    <div class="opt o-dummy"><p class="ol">木樁</p><div class="seg3" role="radiogroup" aria-label="木樁動作"><div>${DUMMIES.map(([v, n]) => `<label><input type="radio" name="vs-dummy-a" value="${v}"><span>${n}</span></label>`).join('')}</div></div></div>
    <div class="opt o-diff"><p class="ol">難度</p><div class="seg3 diff" role="radiogroup" aria-label="電腦難度"><div>${DIFFS.map(([v, n]) => `<label><input type="radio" name="vs-diff" value="${v}"><span>${n}</span></label>`).join('')}</div></div></div>
    <button class="go start" type="button" data-do="start"><span></span><kbd>Enter</kbd></button>
  </div>
  <div class="lp">
    <div class="bn"><span class="ba"></span><span class="bt"><b></b><small></small></span></div>
    <div class="rf" role="radiogroup" aria-label="職業篩選">${ROLES.map(([v, n]) => `<label title="${n}"><input type="radio" name="vs-role" value="${v}" aria-label="${n}"${v === 'all' ? ' checked' : ''}><span>${ICONS[`role_${v}`]}</span></label>`).join('')}</div>
    <div class="roster" id="vs-roster" role="radiogroup">${CHAR_IDS.map((id) => `<label data-char="${id}" data-role="${ROLE_OF[id]}"><input type="radio" name="vs-char" value="${id}" aria-label="${CHARS[id].name}，${CHARS[id].role}"><span><u>${CHARS[id].face}</u><b>${CHARS[id].name}</b><i class="mk me">你</i><i class="mk foe"></i></span></label>`).join('')}</div>
  </div>
  <p class="kh">拖曳人物可旋轉<kbd>A</kbd><kbd>D</kbd>角色<kbd>Q</kbd>換邊<kbd>M</kbd>地圖<kbd>T</kbd>模式</p>
  <p class="fan">同人娛樂作品，與選手本人及官方無關<button class="fbbtn" type="button" data-do="codex">成就與圖鑑</button><button class="fbbtn" type="button" data-do="feedback">意見回饋</button></p>
  </div>
</section>
<section class="scr end" aria-label="對戰結果">
  <div class="slab"><div class="res"><strong></strong>${lotus(8)}</div>
    <div class="why"><b></b><q></q><span></span></div>${STAT_HTML}
    <div class="acts"><button class="btn main" type="button" data-do="again"><span>再來一局（Rematch）</span><kbd>R</kbd></button><button class="btn" type="button" data-do="menu"><span>返回選角</span></button></div></div>
</section>
<section class="scr pause" role="dialog" aria-modal="true" aria-labelledby="vs-pause-t"><div class="panel">
  <div class="col-a"><h2 id="vs-pause-t">暫停</h2>
    <div class="acts"><button class="btn main" type="button" data-do="resume"><span>繼續對戰</span></button><button class="btn" type="button" data-do="again"><span>重新開始</span></button><button class="btn" type="button" data-do="menu"><span>重新選角</span></button></div>
    <div class="set trset">
      <div class="seg3" role="radiogroup" aria-label="木樁動作"><span class="lab">木樁動作</span><div>${DUMMIES.map(([v, n]) => `<label><input type="radio" name="vs-dummy-b" value="${v}"><span>${n}</span></label>`).join('')}</div></div>
      <div class="seg3 tdiff" role="radiogroup" aria-label="還手強度"><span class="lab">還手強度</span><div>${DIFFS.map(([v, n]) => `<label><input type="radio" name="vs-tdiff" value="${v}"><span>${n}</span></label>`).join('')}</div></div>
      <div class="seg3" role="radiogroup" aria-label="技能冷卻"><span class="lab">技能冷卻</span><div><label><input type="radio" name="vs-cd" value="normal"><span>正常</span></label><label><input type="radio" name="vs-cd" value="none"><span>無限技能</span></label></div></div>
    </div>
    <div class="acts2"><button class="btn main" type="button" data-do="close"><span>完成</span></button></div>
    <div class="set">
      <label class="rng"><span>視角靈敏度</span><input type="range" data-set="sens" min="0.2" max="3" step="0.05"><output></output></label>
      <label class="rng"><span>音量</span><input type="range" data-set="volume" min="0" max="1" step="0.05"><output></output></label>
      <div class="seg3 qual" role="radiogroup" aria-label="畫質"><span class="lab">畫質</span><div><label><input type="radio" name="vs-qual" value="high"><span>高</span></label><label><input type="radio" name="vs-qual" value="low"><span>低</span></label></div></div>
      <div class="seg3 lang" role="radiogroup" aria-label="語言"><span class="lab">語言</span><div data-raw><label><input type="radio" name="vs-lang" value="hant"><span lang="zh-Hant">繁體</span></label><label><input type="radio" name="vs-lang" value="hans"><span lang="zh-Hans">简体</span></label></div></div>
      <div class="seg3 boxes" role="radiogroup" aria-label="碰撞箱"><span class="lab">碰撞箱</span><div><label><input type="radio" name="vs-boxes" value="on"><span>顯示</span></label><label><input type="radio" name="vs-boxes" value="off"><span>隱藏</span></label></div></div>
      <div class="song" role="group" aria-label="音樂"><span class="lab">音樂</span><button class="btn" type="button" data-do="songprev" aria-label="上一首"><span>◀</span></button><p role="status"><b></b><small></small></p><button class="btn" type="button" data-do="songnext" aria-label="下一首"><span>▶</span></button></div>
      <div class="mfile"><span></span><button class="btn" type="button" data-do="mpick"><span>加入自己的音檔</span></button></div>
      <input type="file" accept="audio/*" class="mpick" hidden>
      <div class="more"><button class="btn fbbtn" type="button" data-do="codex"><span>成就與圖鑑</span></button><button class="btn fbbtn" type="button" data-do="feedback"><span>意見回饋</span></button></div>
    </div></div>
  <div class="col-b"><div class="kh2"><h3><b>操控方式：<span class="kc"></span></b><b class="kt">自訂按鍵</b></h3><button class="btn" type="button" data-do="keys"><span>自訂按鍵</span></button><button class="btn kreset" type="button" data-do="kreset"><span>全部還原</span></button></div><table><tbody></tbody></table>
    <div class="keyed"><p class="kmsg" role="status"></p>${['移動', '戰鬥', '其他'].map((g) => `<h4>${g}</h4><div class="kg">${ACTIONS.filter((a) => a[3] === g).map(([id, n]) => `<div class="kr"><span>${n}</span><button type="button" class="kb" data-bind="${id}" aria-label="${n}"></button></div>`).join('')}</div>`).join('')}</div></div>
</div></section>
<section class="scr load" aria-label="載入中"><div class="bloom">${lotus(12)}</div><div class="lt"><b>0%</b><span role="status">載入中</span></div></section>`;
// 訊息與直向提示獨立一層，不被觸控鈕蓋住
export const OVER = `<div class="toast" role="status" aria-live="polite"><span></span></div>
<div class="line-say cut" role="status" aria-live="polite"><b></b><span></span></div>
<div class="rotate" role="note">${ICONS.phone}<div><b>請將手機橫放</b><span>橫向畫面才看得到完整戰場</span></div><button class="btn" type="button" data-do="rot"><span>先直著玩</span></button></div>${FEEDBACK_HTML}${CODEX_HTML}${NOTICE_HTML}`;
