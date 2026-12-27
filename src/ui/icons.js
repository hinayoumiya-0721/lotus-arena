// 介面圖示：全部手繪 SVG

// ───────────────────────── 圖示（全部手繪 SVG） ─────────────────────────
// 主色用 currentColor，點綴色用 --i2，深色分隔線用 --i3。
const svg = (body, vb = '0 0 48 48') => `<svg class="i" viewBox="${vb}" aria-hidden="true" focusable="false">${body}</svg>`;

const RUNNER = '<circle cx="31" cy="8.5" r="4.6" fill="currentColor" stroke="none"/><path d="M28 16 22.5 27M27.5 17.5 35 23l5-4.500M26.500 17.500 17 18l-4 6M22.500 27l8.500 4-1 10M22.500 27 16 34.500l-9-.5"/>';

export const ICONS = {
  // 音律彈：連音符＋尾跡
  token: svg(`<path d="M2 13h14M6 24h14M2 35h14" stroke="var(--i2)" stroke-width="2.800" stroke-linecap="round"/><path d="M18 8l22 5-22 5 4-5ZM22 19l24 5-24 5 4-5ZM18 30l22 5-22 5 4-5Z" fill="currentColor"/>`),
  policy: svg(`<path d="M9 5h30a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H22l-9 9v-9H9a6 6 0 0 1-6-6V11a6 6 0 0 1 6-6Z" fill="currentColor"/><circle cx="24" cy="20" r="9.500" fill="none" stroke="var(--i3)" stroke-width="3.600"/><path d="M17.500 26.500l13-13" stroke="var(--i3)" stroke-width="3.600"/>`),
  quota: svg(`<ellipse cx="24" cy="24" rx="19" ry="7.9799999999999995" transform="rotate(0 24 24)" fill="none" stroke="currentColor" stroke-width="3"/><ellipse cx="24" cy="24" rx="19" ry="7.9799999999999995" transform="rotate(60 24 24)" fill="none" stroke="currentColor" stroke-width="3"/><ellipse cx="24" cy="24" rx="19" ry="7.9799999999999995" transform="rotate(120 24 24)" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="24" cy="24" r="4.500" fill="var(--i2)"/><circle cx="24" cy="24" r="22" fill="none" stroke="var(--i2)" stroke-width="2.200" stroke-dasharray="9 5"/>`),
  guardrail: svg(`<path d="M24 4l17 6v13c0 10-7 17-17 21C14 40 7 33 7 23V10Z" fill="currentColor"/><ellipse cx="24" cy="24" rx="10.5" ry="4.41" transform="rotate(0 24 24)" fill="none" stroke="var(--i3)" stroke-width="2.4"/><ellipse cx="24" cy="24" rx="10.5" ry="4.41" transform="rotate(60 24 24)" fill="none" stroke="var(--i3)" stroke-width="2.4"/><ellipse cx="24" cy="24" rx="10.5" ry="4.41" transform="rotate(120 24 24)" fill="none" stroke="var(--i3)" stroke-width="2.4"/>`),
  note: svg(`<path d="M1 33l10-4M0 24l8-3M4 42l8-4" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" opacity=".6"/><path d="M19 10l22-6v25h-4.500V13.500L23.500 17v20H19Z" fill="currentColor"/><ellipse cx="17.500" cy="37" rx="6.500" ry="5" fill="var(--i2)"/><ellipse cx="35" cy="29.500" rx="6.500" ry="5" fill="var(--i2)"/>`),
  // 安可護罩：麥克風外一圈音波
  aegis: svg(`<circle cx="24" cy="24" r="20.500" fill="none" stroke="currentColor" stroke-width="2.800"/><circle cx="24" cy="24" r="14.800" fill="none" stroke="var(--i2)" stroke-width="2.200" stroke-dasharray="8 4.500"/><circle cx="24" cy="18.500" r="6" fill="currentColor"/><path d="M19.500 25h9l-2.300 12h-4.400Z" fill="var(--i2)"/><path d="M19 18.500h10" stroke="var(--i3)" stroke-width="1.500"/>`),
  // 盛大謝幕曲：往前推開的三道音浪＋愛心
  finale: svg(`<g fill="none" stroke-linecap="round"><path d="M12 17c4.500 4 4.500 10 0 14" stroke="var(--i2)" stroke-width="3.200"/><path d="M20 11c9 7.500 9 18.500 0 26" stroke="currentColor" stroke-width="3.600"/><path d="M29 5c14 11 14 27 0 38" stroke="currentColor" stroke-width="4"/></g><circle cx="5" cy="24" r="3.600" fill="var(--i2)"/><path d="M40 8.500c-1.300-2.800-5.500-1.500-4.800 1.800.6 2.400 2.700 3.700 4.800 5.500 2.100-1.800 4.200-3.100 4.800-5.500.700-3.300-3.500-4.600-4.800-1.800Z" fill="var(--i2)"/>`),
  // 三重奏（被動）：三顆音符組成的星
  trio: svg(`<path d="M24 3l5.500 12.500L43 17l-10 9 3 14-12-7-12 7 3-14-10-9 13.500-1.500Z" fill="currentColor"/><path d="M21.500 17l8-2.300v11h-2.500v-7l-3 .9V28h-2.500Z" fill="var(--i3)"/><circle cx="21" cy="28" r="2.600" fill="var(--i3)"/><circle cx="27" cy="26" r="2.600" fill="var(--i3)"/>`),
  // 大肚衝撞：前傾的大肚身形＋速度線＋撞擊弧
  charge: svg(`<path d="M2 17h9M0 25h9M3 33h9" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" opacity=".6"/>
    <path d="M30 3.500c5.200 0 8 3.600 7.800 8 3.800 3.200 5.200 8 4 13.500C40.300 32.500 34.500 37 27 37c-8.500 0-14-5.500-14-12.500 0-6 3.600-9.600 7.600-12.200C22 7 25 3.500 30 3.500Z" fill="currentColor"/>
    <path d="M37.500 14.500c3 3 3.800 7 2.800 11.200-1.200 5-4.600 8-8.300 8-4.200 0-6-4-5.200-9.200.8-5.400 5-10.500 10.700-10Z" fill="var(--i2)"/>
    <circle cx="34.200" cy="8.800" r="1.900" fill="var(--i3)"/>
    <path d="M19 36l-3 7h7M30 36.500l1 6.500h6" fill="none" stroke="currentColor" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M44.500 11c3 7.500 3 15.500 0 23" fill="none" stroke="var(--i2)" stroke-width="2.600" stroke-linecap="round"/>`),
  // 泰山壓頂：從上方落下＋地面震波
  slam: svg(`<path d="M9 5v9M39 5v9M14 2v6M34 2v6" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" opacity=".55"/>
    <path d="M24 3c4.400 0 7 2.800 7.200 6.500C35.500 12 38 15.800 38 20c0 7-6 11.500-14 11.500S10 27 10 20c0-4.200 2.500-8 6.800-10.500C17 5.800 19.600 3 24 3Z" fill="currentColor"/>
    <ellipse cx="24" cy="22" rx="9.500" ry="7.600" fill="var(--i2)"/>
    <circle cx="20.300" cy="8.600" r="1.700" fill="var(--i3)"/><circle cx="27.700" cy="8.600" r="1.700" fill="var(--i3)"/>
    <path d="M13 37.500c-5 .7-9 2-11 3.800M35 37.500c5 .7 9 2 11 3.800" fill="none" stroke="var(--i2)" stroke-width="2.800" stroke-linecap="round"/>
    <path d="M24 35l-3 4.500 5 1.500-3 5M15 41l-4 5M33 41l4 5" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>`),
  // 滾石：帶裂紋的圓石＋速度線
  rock: svg(`<path d="M2 15h9M0 25h8M3 35h8" stroke="var(--i2)" stroke-width="3" stroke-linecap="round" opacity=".8"/><path d="m24 7 13 2 9 11-2 13-11 9-14-2-7-11 2-13Z" fill="currentColor"/><path d="m27 9-4 10 8 6-3 14M31 25l12-3M23 19l-8 2" fill="none" stroke="var(--i3)" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>`),
  // 大地震擊：腳掌踏地＋兩側裂起的石塊
  pound: svg(`<path d="M17 3h14v13l5 6v6H12v-6l5-6Z" fill="currentColor"/><path d="M3 40l4-11 6 11ZM35 40l6-11 4 11Z" fill="var(--i2)"/><path d="M3 44h42" stroke="var(--i2)" stroke-width="3" stroke-linecap="round"/><path d="m24 31-3 5 6 2-3 6" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>`),
  // 厚肚皮（被動）
  belly: svg(`<path d="M24 3c5 0 8 3.200 8.200 7.600C38.500 14 42 20 42 27c0 10-8 17-18 17S6 37 6 27c0-7 3.500-13 9.800-16.400C16 6.200 19 3 24 3Z" fill="currentColor"/>
    <ellipse cx="24" cy="28.500" rx="12.500" ry="11.500" fill="var(--i2)"/>
    <circle cx="20" cy="9.800" r="2" fill="var(--i3)"/><circle cx="28" cy="9.800" r="2" fill="var(--i3)"/>
    <path d="M24 22.500v12M18 28.500h12" stroke="var(--i3)" stroke-width="3.200" stroke-linecap="round"/>`),
  // 大狙：長槍身、瞄準鏡、紅雷射
  sniper: svg(`<g transform="rotate(-27 24 24)"><path d="M0 21.500 12.500 20H27v2.200h15V20.500h5v5.600h-5V24.800H27V27h-1.200v6h-5.400v-6h-2.200l-2.600 7.500h-4.200L13 27H9.500l-3.200 4.500H0Z" fill="currentColor"/>
    <path d="M13 13.200c0-.7.500-1.200 1.200-1.200h3.300l1.500 1h6l1.500-1h2.300c.7 0 1.200.5 1.200 1.200v4c0 .7-.5 1.200-1.200 1.200h-2.300l-1.500-1h-6l-1.500 1h-3.300c-.7 0-1.200-.5-1.200-1.200ZM18 17h2v4h-2ZM24 17h2v4h-2Z" fill="currentColor"/></g>
    <path d="M44.500 13.500 47 12.200" stroke="var(--i2)" stroke-width="2"/><circle cx="41.500" cy="38.500" r="3" fill="var(--i2)"/><path d="M41.500 31.500v3M41.500 42.500v3M34.500 38.500h3M45.500 38.500h2.500" stroke="var(--i2)" stroke-width="2" stroke-linecap="round"/>`),
  // 手槍、閃光彈、換彈
  pistol: svg(`<path d="M4 12h36l3 3v7H25l-2 4h-4l-1 14H7l3-17-6-3Z" fill="currentColor"/><path d="M16 16h20v3H16Z" fill="var(--i2)"/><path d="M6 40h13v4H6Z" fill="var(--i2)"/><path d="M25 22v4c0 2-1 3-3 3" fill="none" stroke="currentColor" stroke-width="2.400"/><path d="M8 9h4v3H8ZM37 9h3v3h-3Z" fill="currentColor"/>`),
  flash: svg(`<path d="M17 16h14l2 4v20l-3 4H18l-3-4V20Z" fill="currentColor"/><path d="M15 25h18v5H15Z" fill="var(--i2)"/><path d="M20 11h8v5h-8Z" fill="currentColor"/><path d="M28 12c5 0 7 3 7 8v7" fill="none" stroke="currentColor" stroke-width="2.600"/><path d="M10 8 6 4M7 15H2M14 5V1M38 8l4-4M41 15h5M34 5V1" stroke="var(--i2)" stroke-width="2.600" stroke-linecap="round"/>`),
  // 側向瞬移：奔跑身影＋殘影
  dash: svg(`<g fill="none" stroke="currentColor" stroke-width="4.200" stroke-linecap="round" stroke-linejoin="round">
    <g transform="translate(-6 0)" style="color:var(--i2)" opacity=".5">${RUNNER}</g><g transform="translate(5 0)">${RUNNER}</g></g>
    <path d="M1 12h8M0 43h12" stroke="var(--i2)" stroke-width="2.400" stroke-linecap="round"/>`),
  // 招牌手勢：左手兩指向下、右手兩指向上
  gesture: svg(`<g stroke="var(--i3)" stroke-width="1.300" stroke-linejoin="round">
    <path d="M1 9.500 8 7.500v9L1 16Z" fill="var(--i2)" stroke="none"/>
    <rect x="9.200" y="17" width="5.200" height="24" rx="2.600" fill="currentColor"/><rect x="14.800" y="17" width="5.200" height="26" rx="2.600" fill="currentColor"/>
    <path d="M8 9.500C9.500 7 13 6 17 6.500c3.800.5 5.500 3 5.500 6.500v6c0 2.800-1.800 4.500-4.500 4.500h-6C9 23.500 7.200 21.500 7.200 18.500Z" fill="currentColor"/>
    <path d="M22 13.500c1.600.8 2 2.800 1.200 4.800l-1.700 4.200" fill="none" stroke="currentColor" stroke-width="3.200" stroke-linecap="round"/>
    <path d="M47 41.500 40 43.500v-9l7 .5Z" fill="var(--i2)" stroke="none"/>
    <rect x="28" y="5" width="5.200" height="26" rx="2.600" fill="currentColor"/><rect x="33.600" y="7" width="5.200" height="24" rx="2.600" fill="currentColor"/>
    <path d="M40.800 41c-1.500 2.500-5 3.200-9 2.800-3.800-.5-5.800-3-5.800-6.500V31c0-2.800 1.800-4.500 4.500-4.500h6c3 0 5 2 5 5Z" fill="currentColor"/>
    <path d="M27.500 36.500c3.500 1 6.500.2 9-2.700" fill="none" stroke-width="1.600" stroke-linecap="round"/></g>`),
  // 斥力衝擊：往前推的同心六角壓力面
  push: svg(`<path d="M2 17h8M0 24h11M2 31h8" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".7"/><g fill="none" stroke-linejoin="round"><path d="m17 15 5 9-5 9" stroke="currentColor" stroke-width="3.600"/><path d="m25 9 8 15-8 15" stroke="#e0a055" stroke-width="3.600"/><path d="m34 3 11 21-11 21" stroke="#f6d7a4" stroke-width="3.600"/></g>`),
  // 緩衝閃現：六角緩衝場＋位移箭頭
  buffer: svg(`<path d="m29 6 15.500 9v18L29 42l-15.500-9V15Z" fill="var(--i2)" fill-opacity=".22" stroke="var(--i2)" stroke-width="3" stroke-linejoin="round"/><path d="m21 17 8 7-8 7M31 17l8 7-8 7" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M2 18h7M0 24h9M2 30h7" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" opacity=".6"/>`),
  // 引力點：向內收縮的多面體線框
  well: svg(`<g fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="m24 12 10.500 6v12L24 36l-10.500-6V18Z" stroke="var(--i2)" stroke-width="3"/><path d="M24 12v24M13.500 18l21 12M34.500 18l-21 12" stroke="var(--i2)" stroke-width="1.600" opacity=".7"/><path d="M3 4l8 8M12 6v6H6M45 4l-8 8M36 6v6h6M3 44l8-8M12 42v-6H6M45 44l-8-8M36 42v-6h6" stroke="currentColor" stroke-width="2.800"/></g><path d="m24 20 4 4-4 4-4-4Z" fill="currentColor"/>`),
  // 坍縮波：等高線被壓向中央，射出多角光束
  collapse: svg(`<g fill="none" stroke="var(--i2)" stroke-width="2.200" stroke-linejoin="round"><path d="M2 6 14 18 26 6M2 42l12-12 12 12M2 14l7 7M2 34l7-7"/></g><path d="M8 24l10-7h22l8 7-8 7H18Z" fill="#0d1413" stroke="currentColor" stroke-width="2.600" stroke-linejoin="round"/><path d="M20 21h19" stroke="var(--i2)" stroke-width="2"/><path d="M20 27h19" stroke="#e0a055" stroke-width="2"/>`),
  // 逆流自癒：上升的環與加號
  mend: svg(`<g fill="none" stroke="var(--i2)" stroke-width="3" stroke-linejoin="round"><path d="m6 36 9 7h18l9-7"/><path d="m9 28 7 5h16l7-5" opacity=".7"/></g><path d="M24 4v20M14 14h20" stroke="currentColor" stroke-width="5.500"/>`),
  // 臨界重擊：拳面與碎裂的平面稜角
  critical: svg(`<path d="M3 17h17l5 4v10l-5 4H3Z" fill="currentColor"/><path d="M8 17v7M14 17v7M20 18v6" stroke="var(--i3)" stroke-width="2"/><path d="m29 20 8-14 1 11ZM31 25l16-4-9 8ZM29 31l13 11-13-5Z" fill="#e0a055"/><path d="m28 14 2-10 3 8ZM30 40l2 7 3-6Z" fill="var(--i2)"/>`),
  // 奧術脈衝：帶尾跡的能量彈
  arc: svg(`<path d="M2 15h17M0 24h20M2 33h17" stroke="var(--i2)" stroke-width="3" stroke-linecap="round" opacity=".75"/><path d="M18 11c14-3 26 4 28 13-2 9-14 16-28 13 5-8 5-18 0-26Z" fill="currentColor"/><path d="M32.0 16.0L34.0 21.3L39.6 21.5L35.2 25.0L36.7 30.5L32.0 27.4L27.3 30.5L28.8 25.0L24.4 21.5L30.0 21.3Z" fill="var(--i2)"/>`),
  // 極限閃現：閃電箭頭＋星
  gflash: svg(`<path d="M29 2 9 27h12l-5 19 23-27H26Z" fill="currentColor"/><path d="M39.0 30.0L41.0 35.3L46.6 35.5L42.2 39.0L43.7 44.5L39.0 41.4L34.3 44.5L35.8 39.0L31.4 35.5L37.0 35.3Z" fill="var(--i2)"/><path d="M1 14h9M0 36h9" stroke="var(--i2)" stroke-width="2.800" stroke-linecap="round"/>`),
  // 禁軍之牆：並排的盾
  guards: svg(`<path d="M1.9000000000000004 8.5h16.2v12.6c0 8.1-3.6 12.6-8.1 16.2-4.5-3.6-8.1-8.1-8.1-16.2ZM29.9 8.5h16.2v12.6c0 8.1-3.6 12.6-8.1 16.2-4.5-3.6-8.1-8.1-8.1-16.2Z" fill="currentColor" opacity=".7"/><path d="M12.75 5.25h22.5v17.5c0 11.25-5 17.5-11.25 22.5-6.25-5-11.25-11.25-11.25-22.5Z" fill="currentColor" stroke="var(--i3)" stroke-width="2"/><path d="M24.0 12.0L26.0 17.3L31.6 17.5L27.2 21.0L28.7 26.5L24.0 23.4L19.3 26.5L20.8 21.0L16.4 17.5L22.0 17.3Z" fill="var(--i2)"/>`),
  // 噓：唇前一指
  hush: svg(`<path d="M8 33c7-6 12-7 16-5 4-2 9-1 16 5-6 7-11 9-16 9s-10-2-16-9Z" fill="var(--i2)"/><path d="M10 33h28" stroke="var(--i3)" stroke-width="2"/><rect x="19.500" y="5" width="9" height="34" rx="4.500" fill="currentColor" stroke="var(--i3)" stroke-width="1.600"/><path d="M21.500 9.500c1-2 4-2 5 0" fill="none" stroke="var(--i3)" stroke-width="1.400"/>`),
  // 解：銳利弧形斬擊波
  dismantle: svg(`<path d="M5 39C14 14 28 7 43 6c-8 8-14 16-18 28-6 1-13 2-20 5Z" fill="currentColor"/><path d="M11 41c7-12 16-21 30-28-9 9-15 18-19 29Z" fill="var(--i2)"/><path d="M4 26l14-8M26 42l14-12" stroke="var(--i2)" stroke-width="2.6" stroke-linecap="round"/>`),
  // 捌：三連交叉黑紅重斬
  cleave: svg(`<path d="M7 9l34 30M41 9L7 39" stroke="currentColor" stroke-width="5.2" stroke-linecap="round"/><path d="M13 6l22 36" stroke="var(--i2)" stroke-width="3.6" stroke-linecap="round"/>`),
  // 領域：神龕剪影與火焰
  shrine: svg(`<path d="M6 21h36l-4-6H10ZM12 24h24v16H12ZM18 29h12v11H18Z" fill="currentColor"/><path d="M3 16c9-3 14-5 21-8 7 3 12 5 21 8-7 2-14 2-21 0-7 2-14 2-21 0Z" fill="var(--i2)"/><path d="M10 42h28" stroke="var(--i2)" stroke-width="3.2" stroke-linecap="round"/>`),
  // 奧術法師：飛彈、閃爍符文、隕石核爆
  smash: svg(`<path d="M9 6l9-3 15 27-9 5Z" fill="currentColor"/><path d="M24 35l9-5 5 9-9 5Z" fill="var(--i2)"/><path d="M28 6c7 2 12 7 14 14M31 13c3 1 5 3 6 6" fill="none" stroke="var(--i2)" stroke-width="3" stroke-linecap="round"/><path d="M4 43h16" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>`),
  bulwark: svg(`<path d="M6 6l14 4v34C10 39 6 31 6 20ZM42 6l-14 4v34c10-5 14-13 14-24Z" fill="currentColor"/><path d="M11 13l5 1.500v18c-4-4-5-8-5-13ZM37 13l-5 1.500v18c4-4 5-8 5-13Z" fill="var(--i2)"/>`),
  rampage: svg(`<path d="M7 42C5 27 9 13 20 4c-1 9 0 14 3 20l-7 20ZM41 42c2-15-2-29-13-38 1 9 0 14-3 20l7 20Z" fill="var(--i2)"/><path d="M12 38c-1-10 1-18 5-25M36 38c1-10-1-18-5-25" fill="none" stroke="currentColor" stroke-width="2.800" stroke-linecap="round"/><path d="M19 27l5-6 5 6-5 16Z" fill="currentColor"/>`),
  ironbody: svg(`<path d="M24 4l17 7v12c0 10-7 17-17 21C14 40 7 33 7 23V11Z" fill="currentColor"/><path d="M24 12l10 4v8c0 6-4 10-10 13-6-3-10-7-10-13v-8Z" fill="var(--i2)"/><path d="M18 22h12M24 17v13" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>`),
  mbolt: svg(`<path d="M8 38c6-12 16-22 30-26-4 14-14 24-26 30Z" fill="currentColor"/><circle cx="34" cy="14" r="6.5" fill="var(--i2)"/><path d="M6 24l12-4M24 42l4-12" stroke="var(--i2)" stroke-width="2.6" stroke-linecap="round"/>`),
  // 三角初華：電吉他、警示路障、復仇滾木（cos 睦）、焦躁舞步
  guitar: svg(`<g transform="rotate(-38 24 24)"><path d="M18 2h12v14h-4v14h7l3 8-4 8H16l-4-8 3-8h7V16h-4Z" fill="currentColor"/><path d="M19 30h10v10H19Z" fill="var(--i2)"/></g><path d="M6 26c6-12 14-16 20-16M28 40c8-2 14-8 16-16" fill="none" stroke="var(--i2)" stroke-width="2.8" stroke-linecap="round"/>`),
  barrier: svg(`<rect x="5" y="12" width="38" height="22" rx="2" fill="var(--i2)" stroke="currentColor" stroke-width="2.5"/><path d="M10 34l-3 10M38 34l3 10M11 12l5 22M21 12l5 22M31 12l5 22" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M18 27l6-11 6 11Z" fill="var(--i3)"/>`),
  log: svg(`<rect x="4" y="16" width="40" height="18" rx="9" fill="currentColor"/><path d="M12 16l2-7 3 7M24 16l1-7 3 7M34 34l2 7 3-7M18 34l-2 7-3-7" fill="var(--i2)"/><circle cx="14" cy="25" r="7" fill="#9fdac6"/><circle cx="12" cy="24" r="1.4" fill="var(--i3)"/><circle cx="16.5" cy="24" r="1.4" fill="var(--i3)"/><path d="M36 27c3 0 5 3 5 6s-2 5-4 5-3-2-3-5Z" fill="#38b44c"/>`),
  pace: svg(`<path d="M6 16h14M2 24h22M8 32h14" stroke="var(--i2)" stroke-width="3" stroke-linecap="round"/><path d="M27 10c9 3 15 10 15 14s-6 11-15 14c3-5 4-9 4-14s-1-9-4-14Z" fill="currentColor"/>`),
  // TheShy：靈魂長矛、暗裔利刃、天神下凡、進攻本能
  soulspear: svg('<path d="M44 4L31 9l3 5 5 3Z" fill="var(--i2)"/><path d="M34 14L7 41" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M4 24l9-9M16 44l10-10M20 12l6-6" stroke="var(--i2)" stroke-width="3" stroke-linecap="round"/>'),
  darkin: svg('<path d="M40 4L22 16l-9 15 5 5 16-9Z" fill="currentColor"/><path d="M36 9L17 32" stroke="var(--i3)" stroke-width="2.4"/><path d="M10 28l11 11M14 35l-8 8" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M28 43c8-1 14-7 16-15" fill="none" stroke="var(--i2)" stroke-width="4" stroke-linecap="round"/>'),
  godfall: svg('<path d="M22 20C16 8 9 5 2 6c4 4 3 8 5 12-2 0-3 0-4 1 4 3 6 8 11 10-1 1-2 2-2 3 5 1 8-2 10-5ZM26 20C32 8 39 5 46 6c-4 4-3 8-5 12 2 0 3 0 4 1-4 3-6 8-11 10 1 1 2 2 2 3-5 1-8-2-10-5Z" fill="currentColor"/><path d="M24 12l4 5-2 18h-4l-2-18Z" fill="var(--i2)"/><path d="M18 35h12M24 35v9" stroke="var(--i2)" stroke-width="3.4" stroke-linecap="round"/>'),
  bloodlust: svg('<path d="M24 5c8 10 13 16 13 24a13 13 0 0 1-26 0c0-8 5-14 13-24Z" fill="currentColor"/><path d="M16 27h13M24 21l7 6-7 6" fill="none" stroke="var(--i3)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  // 牢大：後仰跳投、神肘、曼巴灌籃、曼巴精神
  fadeaway: svg('<circle cx="33" cy="14" r="10" fill="var(--i2)"/><path d="M23 14h20M33 4v20M26 7c4 4 4 10 0 14M40 7c-4 4-4 10 0 14" fill="none" stroke="var(--i3)" stroke-width="1.8"/><path d="M5 43C8 30 14 22 22 18" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 6"/><path d="M20 42h22M23 42l4 -8h12l4 8" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/>'),
  elbow: svg('<path d="M6 12l15 3 9 13-6 6L8 24Z" fill="currentColor"/><path d="M24 34l6-6 4 14-9 2Z" fill="currentColor"/><path d="M33 18l12-6M36 25h11M33 32l10 7" stroke="var(--i2)" stroke-width="4" stroke-linecap="round"/>'),
  airdunk: svg('<circle cx="24" cy="11" r="8" fill="var(--i2)"/><path d="M16 11h16M24 3v16" stroke="var(--i3)" stroke-width="1.8"/><path d="M24 40l-10-13h6v-5h8v5h6Z" fill="currentColor"/><path d="M4 42c6 4 34 4 40 0M11 36l-5-3M37 36l5-3" fill="none" stroke="var(--i2)" stroke-width="3.4" stroke-linecap="round"/>'),
  mamba: svg('<path d="M24 4c10 8 14 15 14 24a14 14 0 0 1-28 0c0-6 3-10 6-13 1 4 2 6 5 7-1-7 0-12 3-18Z" fill="currentColor"/><circle cx="24" cy="30" r="8" fill="var(--i3)"/><path d="M24 25v5l4 3" fill="none" stroke="var(--i2)" stroke-width="2.8" stroke-linecap="round"/>'),
  // Bin（世一上）：路燈、反擊風暴、太陽升起、剛背龜甲
  lamp: svg(`<path d="M22 44V19h4v25Z" fill="currentColor"/><path d="M16 10l8-6 8 6-2 9H18Z" fill="var(--i2)"/><circle cx="24" cy="14" r="4.5" fill="#fff7d4"/><path d="M13 38l22-14M13 24l22 14" stroke="var(--i2)" stroke-width="2.4" stroke-linecap="round"/>`),
  counter: svg(`<circle cx="24" cy="24" r="17" fill="none" stroke="var(--i2)" stroke-width="3" stroke-dasharray="12 6"/><path d="M24 6l4 7h-8ZM42 24l-7 4v-8ZM24 42l-4-7h8ZM6 24l7-4v8Z" fill="currentColor"/><path d="M18 30l12-12" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>`),
  risingsun: svg(`<circle cx="24" cy="24" r="10" fill="var(--i2)"/><path d="M24 3v7M24 38v7M3 24h7M38 24h7M9 9l5 5M34 34l5 5M39 9l-5 5M14 34l-5 5" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>`),
  bristle: svg(`<path d="M24 5l16 8v15c0 9-7 15-16 18-9-3-16-9-16-18V13Z" fill="currentColor"/><path d="M24 5l-5-3M40 13l5-2M40 28l6 3M8 13L3 11M8 28l-6 3" stroke="var(--i2)" stroke-width="3.2" stroke-linecap="round"/><path d="M18 18h12v12H18Z" fill="var(--i3)"/>`),
  // 初音未來：大蔥、音階衝刺、超高速音浪、節奏
  leek: svg(`<path d="M12 40L24 28l6 6L18 46Z" fill="#f4fff2"/><path d="M24 28l10-10 6 6-10 10Z" fill="#9ed878"/><path d="M32 18L36 6M34 20l10-6M36 22l8 4" stroke="var(--i2)" stroke-width="4.2" stroke-linecap="round"/><circle cx="15" cy="43" r="3" fill="#e6ffe0"/>`),
  notedash: svg(`<path d="M4 18h14M2 26h18M6 34h12" stroke="var(--i2)" stroke-width="3" stroke-linecap="round"/><circle cx="28" cy="33" r="5" fill="currentColor"/><circle cx="40" cy="29" r="5" fill="currentColor"/><path d="M32 33V14l12-4v19" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/>`),
  sonicbeam: svg(`<circle cx="12" cy="24" r="5" fill="#d8fffc"/><path d="M17 20L46 10M17 24h29M17 28l29 10" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><path d="M24 14c4 6 4 14 0 20M34 10c5 9 5 19 0 28" fill="none" stroke="var(--i2)" stroke-width="2.8" stroke-linecap="round"/>`),
  rhythm: svg(`<path d="M6 26h6l4-12 6 24 6-18 5 12 4-6h5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="38" cy="12" r="3.5" fill="var(--i2)"/>`),
  blink: svg(`<circle cx="24" cy="24" r="15" fill="none" stroke="var(--i2)" stroke-width="3" stroke-dasharray="6 4"/><path d="m14 17 10 7-10 7M26 17l10 7-10 7" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`),
  meteor: svg(`<circle cx="24" cy="24" r="10" fill="var(--i2)"/><path d="M24 2v8M24 38v8M2 24h8M38 24h8M8 8l6 6M34 34l6 6M40 8l-6 6M14 34l-6 6" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>`),
  // 步槍
  ak: svg(`<g transform="rotate(-24 24 24)"><path d="M0 20h9l3-2h16v2h9v-3h3v3h8v3h-8v1H28v2h-3c0 6 2 10 5 14l-6 3c-4-5-6-10-6-17h-2l-3 8H8l2-8-5 1-5 4Z" fill="currentColor"/><path d="M29 17h8v2h-8ZM10 21.500h10v2H10Z" fill="var(--i2)"/></g>`),
  // 急停橫移：左右箭頭＋停止線
  strafe: svg(`<path d="M15 14 5 24l10 10M33 14l10 10-10 10M6 24h12M30 24h12" fill="none" stroke="currentColor" stroke-width="4.400" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 8v32" stroke="var(--i2)" stroke-width="4.400" stroke-linecap="round"/>`),
  // 重型手槍＋槍口火光
  deagle: svg(`<path d="M2 17h30v9H19l-2 4h-3l-2 13H3l2.500-15L2 26Z" fill="currentColor"/><path d="M5 20h20v2.500H5Z" fill="var(--i2)"/><path d="m35 21.500 5-2-2-5 5 3 4-4-1 6 2 2-2 2 1 6-4-4-5 3 2-5Z" fill="#ffc94d"/>`),
  // 怒拍：手掌＋震波
  slap: svg(`<path d="M13 41c-5-3-7-8-7-13v-9a2.500 2.500 0 0 1 5 0v6-14a2.500 2.500 0 0 1 5 0v11-13a2.500 2.500 0 0 1 5 0v13-10a2.500 2.500 0 0 1 5 0v17c0 6-3 10-6 12Z" fill="currentColor"/><path d="M31 14c4 6 4 14 0 20M37 9c7 9 7 21 0 30" fill="none" stroke="var(--i2)" stroke-width="3.200" stroke-linecap="round"/>`),
  // 跳躍
  // donk：滑步（低身人影＋風壓）、瞬閃、咆哮、跑打
  slide: svg(`<path d="M2 14h13M5 22h9M2 30h8" stroke="var(--i2)" stroke-width="2.800" stroke-linecap="round"/><circle cx="26" cy="12" r="5" fill="currentColor"/><path d="M24 19 19 31l12 3 13 7M31 34l-9 7H10M25 21l8 5 11-4" fill="none" stroke="currentColor" stroke-width="4.200" stroke-linecap="round" stroke-linejoin="round"/>`),
  pop: svg(`<path d="M17 22h14v19l-3 4h-8l-3-4Z" fill="currentColor"/><path d="M15 28h18v5H15Z" fill="var(--i3)"/><path d="M20 17h8v5h-8Z" fill="currentColor"/><path d="m24 1 2.500 8 7-5-3 8 8 1-8 3M24 1l-2.500 8-7-5 3 8-8 1 8 3" fill="none" stroke="var(--i2)" stroke-width="2.600" stroke-linejoin="round" stroke-linecap="round"/>`),
  roar: svg(`<path d="M8 20C8 9 15 4 24 4s16 5 16 16v8c0 9-7 16-16 16S8 37 8 28Z" fill="currentColor"/><path d="m13 17 8 4M35 17l-8 4" stroke="var(--i3)" stroke-width="3.200" stroke-linecap="round"/><path d="M16 27h16c0 8-3 12-8 12s-8-4-8-12Z" fill="var(--i3)"/><path d="M18 27h12v3H18Z" fill="#fff"/><path d="M3 12 0 9M3 24H-1M45 12l3-3M45 24h4M4 35l-3 3M44 35l3 3" stroke="var(--i2)" stroke-width="2.600" stroke-linecap="round"/>`),
  runner: svg(`<g fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${RUNNER}</g><path d="M3 9h11M2 15h7M35 38h11M39 44h7" stroke="var(--i2)" stroke-width="2.600" stroke-linecap="round"/>`),
  jump: svg(`<path d="M24 5 38 20h-8v11H18V20h-8Z" fill="currentColor"/><path d="M10 37h28M15 43h18" stroke="var(--i2)" stroke-width="3" stroke-linecap="round"/>`),
  // 旋轉石門
  door: svg(`<circle cx="24" cy="24" r="13.500" fill="currentColor"/><g fill="var(--i3)">${[0, 60, 120, 180, 240, 300].map((a) => `<path d="M24 22.500c-3-2.600-3-6 0-9 3 3 3 6.400 0 9Z" transform="rotate(${a} 24 24)"/>`).join('')}</g>
    <path d="M5.500 28A19 19 0 0 1 14 7.800M42.500 20A19 19 0 0 1 34 40.200" fill="none" stroke="var(--i2)" stroke-width="3" stroke-linecap="round"/><path d="M9.500 5.800 17 5.400l-3 6.800ZM38.500 42.200l-7.500.4 3-6.800Z" fill="var(--i2)"/>`),
  view: svg(`<path d="M3 24C9 14 16 10 24 10s15 4 21 14c-6 10-13 14-21 14S9 34 3 24Z" fill="none" stroke="currentColor" stroke-width="3.400" stroke-linejoin="round"/><circle cx="24" cy="24" r="6.500" fill="currentColor"/>`),
  info: svg('<path d="M10 6h28v36H10Z" fill="none" stroke="currentColor" stroke-width="3.400"/><circle cx="24" cy="17" r="4.500" fill="var(--i2)"/><path d="M16 28h16M16 34h16" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'),
  pause: svg('<path d="M13 9h8v30h-8ZM27 9h8v30h-8Z" fill="currentColor"/>'),
  // 選角的職業篩選
  role_all: svg(`<g fill="currentColor">${[9, 20, 31].flatMap((y) => [9, 20, 31].map((x) => `<rect x="${x}" y="${y}" width="8" height="8"/>`)).join('')}</g>`),
  role_duel: svg('<path d="M8 8h6l22 22-6 6L8 14ZM40 8h-6l-8 8 6 6 8-8ZM12 30l6 6-8 6-4-4ZM22 26l-6 6-4-4M36 30l-6 6 8 6 4-4Z" fill="currentColor"/>'),
  role_range: svg('<circle cx="24" cy="24" r="12.500" fill="none" stroke="currentColor" stroke-width="4"/><path d="M24 5v12M24 31v12M5 24h12M31 24h12" stroke="currentColor" stroke-width="4"/>'),
  role_mage: svg('<path d="M24 5l5 14 14 5-14 5-5 14-5-14-14-5 14-5Z" fill="currentColor"/>'),
  role_tank: svg('<path d="M24 5l16 6v12c0 10-6.500 16.500-16 20C14.500 39.500 8 33 8 23V11Z" fill="currentColor"/>'),
  gear: svg(`<g fill="currentColor">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M20.500 3h7l1.200 8h-9.400Z" transform="rotate(${a} 24 24)"/>`).join('')}</g><circle cx="24" cy="24" r="11" fill="none" stroke="currentColor" stroke-width="7"/>`),
  phone: svg(`<rect x="4" y="15" width="40" height="22" rx="4" fill="none" stroke="currentColor" stroke-width="3"/><path d="M38.500 23v6" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/><path d="M14 9A14 14 0 0 1 32 7.500" fill="none" stroke="var(--i2)" stroke-width="2.600" stroke-linecap="round"/><path d="m29 3 7 5-7.500 3.500Z" fill="var(--i2)"/>`),
};

export const FACES = {
  nailong: svg(`<rect width="64" height="64" fill="#b9770b"/><path d="M0 64V46l64-22v40Z" fill="#a3650a"/>
    <path d="M10 66C7 38 14 9 32 8c18 1 25 30 22 58Z" fill="#ffc21f"/><path d="M32 8c18 1 25 30 22 58h-9C50 40 46 16 32 8Z" fill="#eda30f"/>
    <ellipse cx="32" cy="68" rx="17" ry="13" fill="#f4e4c4"/>
    <g><circle cx="19" cy="27" r="7.600" fill="#1f5d1c"/><circle cx="19" cy="27" r="6.200" fill="#49b63c"/><circle cx="19.800" cy="27" r="3.500" fill="#14110d"/><circle cx="21.200" cy="25.200" r="1.300" fill="#fff"/>
    <circle cx="45" cy="27" r="7.600" fill="#1f5d1c"/><circle cx="45" cy="27" r="6.200" fill="#49b63c"/><circle cx="44.200" cy="27" r="3.500" fill="#14110d"/><circle cx="45.600" cy="25.200" r="1.300" fill="#fff"/></g>
    <path d="M22 40.500c6 4.600 14 4.600 20 0" fill="none" stroke="#5a3506" stroke-width="2.400" stroke-linecap="round"/>`, '0 0 64 64'),
  kangshen: svg(`<rect width="64" height="64" fill="#7d0d1c"/><path d="M0 0h40L18 64H0Z" fill="#a3142a"/>
    <path d="M4 66c1-9 8-13 18-15h20c10 2 17 6 18 15Z" fill="#17161a"/><path d="M12 53l7 13M52 53l-7 13" stroke="#d81f33" stroke-width="2.400"/>
    <path d="M25 44h14v9c-4 4-10 4-14 0Z" fill="#cf9b75"/>
    <path d="M17 22c0-7 6-10 15-10s15 3 15 10v10c0 9-7 17-15 17S17 41 17 32Z" fill="#edc19c"/><path d="M40 14c5 1.500 7 4 7 8v10c0 9-7 17-15 17 7-4 11-11 11-19Z" fill="#dba981"/>
    <path d="M14.500 30 14 17c0-8 7-13 18-13s18 5 18 13l-.5 13-3-1V21l-4-3.500H21.500l-4 3.500v8Z" fill="#17120f"/><path d="M18 10 28 5h9l9 5-2 4H20Z" fill="#2b221d"/>
    <path d="M21 24.500l8-.8M35 23.700l8 .8" stroke="#17120f" stroke-width="2.200" stroke-linecap="round"/>
    <g fill="#fff" fill-opacity=".28" stroke="#0e0c0d" stroke-width="2.300"><rect x="18.500" y="27" width="12" height="8.600" rx="2.600"/><rect x="33.500" y="27" width="12" height="8.600" rx="2.600"/><path d="M30.500 30h3" fill="none"/></g>
    <circle cx="24.700" cy="31.300" r="1.700" fill="#17120f"/><circle cx="39.300" cy="31.300" r="1.700" fill="#17120f"/>
    <path d="M27.500 42h9" stroke="#9a5f45" stroke-width="2" stroke-linecap="round"/>
    <path d="M13 50c3 8 10 11 19 11s16-3 19-11" fill="none" stroke="#2c2a30" stroke-width="5"/><rect x="8.500" y="43" width="9.500" height="13" rx="4" fill="#0f0e11" transform="rotate(-16 13 49)"/><rect x="46" y="43" width="9.500" height="13" rx="4" fill="#0f0e11" transform="rotate(16 51 49)"/><path d="M12.500 46.500l2.200 6.500M51.500 46.500 49.300 53" stroke="#d81f33" stroke-width="1.800" stroke-linecap="round"/>`, '0 0 64 64'),
  // 眼罩老師（原創角色）：墨綠黑短髻、兩側推短、左眼銅製月牙眼罩、象牙白斜襟外套與朱紅滾邊
  jiyue: svg(`<rect width="64" height="64" fill="#0f6f66"/><path d="M0 0h40L18 64H0Z" fill="#1a8f82"/>
    <circle cx="39" cy="7" r="5.500" fill="#12302a"/>
    <path d="M4 66c1-11 9-15 19-17h18c10 2 18 6 19 17Z" fill="#f3ead4"/><path d="M25 45h14v7l-7 8-7-8Z" fill="#c08a63"/><path d="M22 48l16 18M42 48 31 60" fill="none" stroke="#c93a26" stroke-width="3.200"/>
    <path d="M17 22c0-8 6-12 15-12s15 4 15 12v10c0 6-4 10-8 14-4 3-10 3-14 0-4-4-8-8-8-14Z" fill="#dba67d"/>
    <path d="M17 30v-9l3-4v11ZM47 30v-9l-3-4v11Z" fill="#3c5a50"/><path d="M17 21C17 10 23 5 32 5s15 5 15 16c-3-5-8-7-15-7s-12 2-15 7Z" fill="#173b33"/><path d="M23 12c4-3 9-4 15-3M22 15c5-3 12-3 18-1" fill="none" stroke="#2f6a5c" stroke-width="1.500" stroke-linecap="round"/>
    <path d="M17 24 47 30" stroke="#5a3a1e" stroke-width="1.700"/>
    <path d="M21.500 26.500l8 .8" stroke="#12302a" stroke-width="2.500" stroke-linecap="round"/><ellipse cx="25.800" cy="31" rx="2.500" ry="2" fill="#d98a1c"/><circle cx="25.800" cy="31" r="1.200" fill="#22140a"/><path d="M22.500 29.800c2-1.200 5-1.200 6.800 0" fill="none" stroke="#22140a" stroke-width="1.500"/>
    <path d="M43 24.500a7 7 0 1 0 1.500 11.500A6.200 6.200 0 0 1 43 24.500Z" fill="#c47a35" stroke="#6b3d16" stroke-width="1.200"/><circle cx="41" cy="30.500" r="3.300" fill="#8a5122"/>
    <path d="M31.500 32l-1.500 5h3" fill="none" stroke="#a87148" stroke-width="1.500"/><path d="M27.500 41.500h8" stroke="#7d4a30" stroke-width="2" stroke-linecap="round"/>`, '0 0 64 64'),
  // Faker：黑褐瀏海、細圓框眼鏡、黑紅金立領（算圖失敗時的備用圖）
  faker: svg(`<rect width="64" height="64" fill="#7a1020"/><path d="M0 0h40L18 64H0Z" fill="#a01a2c"/>
    <path d="M4 66c1-10 9-14 19-16h18c10 2 18 6 19 16Z" fill="#17161a"/><path d="M22 48c6 5 14 5 20 0v6c-6 5-14 5-20 0Z" fill="#17161a" stroke="#e0a52c" stroke-width="2"/><path d="M25 42h14v8c-4 4-10 4-14 0Z" fill="#dba981"/>
    <path d="M17 21c0-7 6-11 15-11s15 4 15 11v9c0 9-8 17-15 17s-15-8-15-17Z" fill="#edc6a4"/>
    <path d="M14 30c-2-15 5-24 18-24s20 9 18 24l-4-1-1-7-4 2-4-3-5 3-5-3-5 3-4-2-1 7Z" fill="#2a1d18"/><path d="M20 12c6-4 16-5 24 1" fill="none" stroke="#4a352b" stroke-width="2"/>
    <g fill="#fff" fill-opacity=".18" stroke="#c9a868" stroke-width="1.500"><circle cx="25" cy="30" r="5.800"/><circle cx="39" cy="30" r="5.800"/><path d="M30.800 29.500h2.400M19 29l-3-1M45 29l3-1" fill="none"/></g>
    <circle cx="25" cy="30.500" r="1.700" fill="#1a1210"/><circle cx="39" cy="30.500" r="1.700" fill="#1a1210"/><path d="M28 41h8" stroke="#a8604f" stroke-width="2" stroke-linecap="round"/>`, '0 0 64 64'),
  // 斬擊者（算圖失敗時的備用圖）
  slash_fighter: svg(`<rect width="64" height="64" fill="#420610"/><path d="M0 0h40L18 64H0Z" fill="#7a0e20"/>
    <path d="M4 66c1-11 9-15 19-17h18c10 2 18 6 19 17Z" fill="#2a2b34"/><path d="M22 48l10 14 10-14" fill="none" stroke="#c81e34" stroke-width="3"/>
    <path d="M17 21c0-7 6-11 15-11s15 4 15 11v10c0 9-8 16-15 16s-15-7-15-16Z" fill="#e4bea2"/>
    <path d="M14 25c-2-14 6-22 18-22s20 8 18 22l-4-2-4-7-5 5-5-6-5 6-5-5-4 7Z" fill="#1a1c22"/>
    <path d="M20 28l9 2M44 28l-9 2" stroke="#181214" stroke-width="2.2"/><circle cx="25" cy="32" r="2.2" fill="#b81a28"/><circle cx="39" cy="32" r="2.2" fill="#b81a28"/>
    <path d="M26 42q6 3 12 0" fill="none" stroke="#8a4a44" stroke-width="2" stroke-linecap="round"/>`, '0 0 64 64'),
  // 卡桑帝（算圖失敗時的備用圖）
  iron_warrior: svg(`<rect width="64" height="64" fill="#2a1c12"/><path d="M0 0h40L18 64H0Z" fill="#6a4a30"/>
    <path d="M2 66c2-13 12-19 30-19s28 6 30 19Z" fill="#59616e"/><path d="M4 60l14-12 4 18H4ZM60 60L46 48l-4 18h18Z" fill="#d08a3a"/>
    <path d="M17 24c0-8 6-12 15-12s15 4 15 12v9c0 10-7 18-15 18s-15-8-15-18Z" fill="#7a4d33"/>
    <path d="M17 34c3 3 6 2 9 1h12c3 1 6 2 9-1 0 11-6 19-15 19s-15-8-15-19Z" fill="#1c1310"/><path d="M15 26C13 11 21 5 32 5s19 6 17 21l-5-7H20Z" fill="#1c1310"/>
    <path d="M20 28l9 2M44 28l-9 2" stroke="#1c1310" stroke-width="2.4"/><circle cx="25.500" cy="32" r="1.900" fill="#ffd9a0"/><circle cx="38.500" cy="32" r="1.900" fill="#ffd9a0"/>`, '0 0 64 64'),
  // 防禦龍（算圖失敗時的備用圖）
  defense_dragon: svg(`<rect width="64" height="64" fill="#1c1533"/><path d="M0 0h40L18 64H0Z" fill="#4a3a80"/>
    <path d="M12 14C6 34 6 52 10 66h44c4-14 4-32-2-52-6-10-34-10-40 0Z" fill="#dcdcea"/><path d="M20 12C12 10 10 4 12 0c2 5 7 6 13 9ZM44 12c8-2 10-8 8-12-2 5-7 6-13 9Z" fill="#f7f3ff" stroke="#a98cf5" stroke-width="1"/>
    <path d="M19 25c0-7 5-11 13-11s13 4 13 11v8c0 9-7 16-13 16s-13-7-13-16Z" fill="#f6ddd2"/><path d="M16 32C13 15 22 8 32 8s19 7 16 24l-5-12-6-3-5 4-5-4-6 3Z" fill="#f0f0f8"/>
    <path d="M22 32h7M42 32h-7" stroke="#4a4060" stroke-width="1.600"/><circle cx="25.500" cy="34" r="2.300" fill="#9a7ae8"/><circle cx="38.500" cy="34" r="2.300" fill="#9a7ae8"/><path d="M28 43q4 2.500 8 0" fill="none" stroke="#b06a72" stroke-width="1.600" stroke-linecap="round"/>`, '0 0 64 64'),
  // 劉德華（算圖失敗時的備用圖）
  melody_support: svg(`<rect width="64" height="64" fill="#6b1116"/><path d="M0 0h40L18 64H0Z" fill="#a82026"/>
    <path d="M4 66c1-12 10-17 28-17s27 5 28 17Z" fill="#9c1b22"/><path d="M25 49h14l-7 14Z" fill="#f7e2a8"/><path d="M18 50l14 16 14-16" fill="none" stroke="#ffd25a" stroke-width="2.4"/>
    <path d="M18 23c0-7 6-11 14-11s14 4 14 11v9c0 10-7 17-14 17s-14-7-14-17Z" fill="#ecc7a8"/>
    <path d="M15 27C12 13 21 6 33 6s19 8 16 21l-4-9c-8 1-15-1-20-4-2 4-5 6-7 7Z" fill="#231c18"/>
    <path d="M21 28l8 1M43 28l-8 1" stroke="#231c18" stroke-width="2"/><circle cx="25.500" cy="32" r="1.900" fill="#1d1816"/><circle cx="38.500" cy="32" r="1.900" fill="#1d1816"/><path d="M27 41q5 3.500 10 0" fill="none" stroke="#a85a50" stroke-width="2" stroke-linecap="round"/>
    <circle cx="50" cy="46" r="6" fill="#ffd25a"/><path d="M47 51l-6 12 5 2 5-12Z" fill="#a82026"/>`, '0 0 64 64'),
  // 惠惠（算圖失敗時的備用圖）
  arcane_mage: svg(`<rect width="64" height="64" fill="#4a1018"/><path d="M0 0h40L18 64H0Z" fill="#7c1824"/>
    <path d="M8 66c2-11 10-15 24-15s22 4 24 15Z" fill="#b82a2a"/>
    <path d="M17 26c0-7 6-10 15-10s15 3 15 10v10c0 8-7 14-15 14s-15-6-15-14Z" fill="#f8d6c0"/>
    <path d="M4 25L32 4l28 21Z" fill="#ba2c2c" stroke="#e2ac3a" stroke-width="2.2"/>
    <circle cx="25" cy="33" r="3" fill="#de2230"/><ellipse cx="39" cy="33" rx="4.5" ry="3.8" fill="#18161a"/>
    <path d="M27 42q5 3 10 0" fill="none" stroke="#9e5a54" stroke-width="2" stroke-linecap="round"/>`, '0 0 64 64'),
  // 三角初華（算圖失敗時的備用圖）
  misumi_uika: svg(`<rect width="64" height="64" fill="#1e152c"/><path d="M0 0h40L18 64H0Z" fill="#4d2e84"/>
    <path d="M10 66c2-12 10-16 22-16s20 4 22 16Z" fill="#221c28"/><path d="M18 52h28l-4 14H22Z" fill="#b8b0b0"/>
    <path d="M13 28C12 12 20 6 32 6s20 6 19 22l2 22-8-3-2-19H21l-2 19-8 3Z" fill="#ecd8c2"/>
    <path d="M18 26c0-7 6-10 14-10s14 3 14 10v9c0 8-6 14-14 14s-14-6-14-14Z" fill="#f8e0d2"/>
    <circle cx="25" cy="32" r="3.2" fill="#8e62da"/><circle cx="39" cy="32" r="3.2" fill="#8e62da"/>
    <path d="M27 41q5 3 10 0" fill="none" stroke="#a66462" stroke-width="2" stroke-linecap="round"/>`, '0 0 64 64'),
  // TheShy（算圖失敗時的備用圖）
  theshy_top: svg('<rect width="64" height="64" fill="#2a0a10"/><path d="M0 0h38L16 64H0Z" fill="#8a1424"/><path d="M8 66c2-12 10-16 24-16s22 4 24 16Z" fill="#17181d"/><path d="M27 50l5 8 5-8" fill="#f1f3f6"/><path d="M18 26c0-10 5-14 14-14s14 4 14 14v9c0 9-6 15-14 15s-14-6-14-15Z" fill="#f0c9a8"/><path d="M16 29c-1-13 5-20 16-20s17 7 16 20c-3-5-5-8-8-10-6 3-14 3-19 1-2 2-4 5-5 9Z" fill="#2c1a14"/><g fill="none" stroke="#22252c" stroke-width="1.600"><rect x="20" y="29" width="10" height="7" rx="2"/><rect x="34" y="29" width="10" height="7" rx="2"/><path d="M30 32h4"/></g><circle cx="25" cy="32.500" r="1.600" fill="#1c100c"/><circle cx="39" cy="32.500" r="1.600" fill="#1c100c"/><path d="M27 43c3 2 7 2 10-1" fill="none" stroke="#9a5a44" stroke-width="2" stroke-linecap="round"/>', '0 0 64 64'),
  // 牢大（算圖失敗時的備用圖）
  lao_da: svg('<rect width="64" height="64" fill="#3d1c6c"/><path d="M0 0h40L18 64H0Z" fill="#6a35b0"/><path d="M8 66c2-12 10-16 24-16s22 4 24 16Z" fill="#6a2fb8"/><path d="M21 51c3 6 19 6 22 0" fill="none" stroke="#ffc53a" stroke-width="3"/><path d="M17 24c0-10 6-15 15-15s15 5 15 15v11c0 9-7 15-15 15s-15-6-15-15Z" fill="#7d4a2e"/><path d="M20 27l8 2M44 27l-8 2" stroke="#2b140a" stroke-width="2.4" stroke-linecap="round"/><circle cx="25.500" cy="32" r="1.900" fill="#160a05"/><circle cx="38.500" cy="32" r="1.900" fill="#160a05"/><path d="M26 42c4 2 8 2 12 0" fill="none" stroke="#3a1a10" stroke-width="2.200" stroke-linecap="round"/>', '0 0 64 64'),
  // Bin（世一上，算圖失敗時的備用圖）
  bin_toplaner: svg(`<rect width="64" height="64" fill="#133a4e"/><path d="M0 0h40L18 64H0Z" fill="#2580a6"/>
    <circle cx="32" cy="32" r="26" fill="none" stroke="#ffd864" stroke-width="3" stroke-dasharray="6 4"/>
    <path d="M8 66c2-12 10-16 24-16s22 4 24 16Z" fill="#eef3f8"/><path d="M20 50l12 16 12-16" fill="none" stroke="#38c6e8" stroke-width="3"/>
    <path d="M17 24c0-7 6-11 15-11s15 4 15 11v10c0 9-7 16-15 16s-15-7-15-16Z" fill="#f2ceb2"/>
    <path d="M14 27C13 13 21 7 32 7s19 6 18 20l-4-2-3-5H21l-3 5Z" fill="#18161a"/>
    <rect x="11" y="24" width="6" height="12" rx="3" fill="#1a1c22"/><rect x="47" y="24" width="6" height="12" rx="3" fill="#1a1c22"/>
    <circle cx="25.5" cy="32" r="1.9" fill="#1a1614"/><circle cx="38.5" cy="32" r="1.9" fill="#1a1614"/>
    <path d="M27 42h10" stroke="#965c52" stroke-width="2" stroke-linecap="round"/>`, '0 0 64 64'),
  // 初音未來（算圖失敗時的備用圖）
  hatsune_miku: svg(`<rect width="64" height="64" fill="#103638"/><path d="M0 0h38L18 64H0Z" fill="#1c7a78"/>
    <path d="M6 24C2 32 0 46 3 60l10-3C10 44 12 32 16 26ZM58 24c4 8 6 22 3 36l-10-3c3-13 1-25-3-31Z" fill="#46dad0"/>
    <rect x="11" y="13" width="7" height="10" rx="1" fill="#20222a" stroke="#e03c74" stroke-width="1.8"/><rect x="46" y="13" width="7" height="10" rx="1" fill="#20222a" stroke="#e03c74" stroke-width="1.8"/>
    <path d="M16 26c0-9 7-14 16-14s16 5 16 14v9c0 8-7 14-16 14s-16-6-16-14Z" fill="#fae2d4"/>
    <path d="M14 27C14 14 22 10 32 10s18 4 18 17l-6-4-4 3-4-4-4 4-4-4-4 4-4-3Z" fill="#4ad8ce"/>
    <circle cx="25" cy="33" r="3.2" fill="#2cbab8"/><circle cx="39" cy="33" r="3.2" fill="#2cbab8"/>
    <path d="M27 42q5 3 10 0" fill="none" stroke="#c06c70" stroke-width="2" stroke-linecap="round"/>`, '0 0 64 64'),
  // NiKo：自製徽章（準星＋像素方塊），不使用真實隊徽
  niko: svg(`<rect width="64" height="64" fill="#14502f"/><path d="M0 0h40L18 64H0Z" fill="#1d6b40"/>
    <path d="M48 0h16v16h-8V8h-8ZM40 8h8v8h-8ZM0 48h8v8h8v8H0ZM16 48h8v8h-8Z" fill="#69cf92" opacity=".75"/>
    <circle cx="32" cy="32" r="16" fill="#0d331e" stroke="#f3f7ea" stroke-width="4"/><path d="M32 7v15M32 42v15M7 32h15M42 32h15" stroke="#f3f7ea" stroke-width="4.500"/><circle cx="32" cy="32" r="4.500" fill="#ffc94d"/>`, '0 0 64 64'),
};

ICONS.spray = ICONS.ak.replace('</svg>', '<path d="M6 40h13M12 45h16M30 8h12M36 3h10" stroke="var(--i2)" stroke-width="2.600" stroke-linecap="round"/></svg>');
FACES.donk = svg(`<rect width="64" height="64" fill="#1b202b"/><path d="M0 0h40L18 64H0Z" fill="#3a4458"/><path d="M4 66c1-11 9-15 19-17h18c10 2 18 6 19 17Z" fill="#15171c"/><path d="M4 66c1-11 9-15 17-16l-6 16ZM60 66c-1-11-9-15-17-16l6 16Z" fill="#eef1f6"/><path d="M11 28C10 12 20 4 32 4s22 8 21 24l3 28-9 3-4-9H21l-4 9-9-3Z" fill="#8e6a42"/><path d="M17 22c0-8 6-12 15-12s15 4 15 12v10c0 9-8 17-15 17s-15-8-15-17Z" fill="#eec4a0"/><path d="M11 32C9 14 20 5 32 5s23 9 21 27l1 24-6-5-2-26-7-8-4-3-3 6-3-6-4 3-7 8-2 26-6 5Z" fill="#b48a5a"/><path d="m21 26 8 3M43 26l-8 3" stroke="#6b4a2b" stroke-width="2.400" stroke-linecap="round"/><circle cx="26" cy="32" r="1.800" fill="#33506a"/><circle cx="38" cy="32" r="1.800" fill="#33506a"/><path d="M26 38h12c0 6-2 9-6 9s-6-3-6-9Z" fill="#401418"/><path d="M27 38h10v2H27Z" fill="#fff"/>`, '0 0 64 64');

// 蓮花：載入進度、倒數、結算共用
const PETAL = 'M0-21C15-40 13-68 0-90-13-68-15-40 0-21Z';
export const lotus = (n, cls = '') => `<svg class="lotus ${cls}" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">
  <g class="back">${Array.from({ length: n }, (_, k) => `<path d="${PETAL}" transform="rotate(${(k + 0.5) * 360 / n}) scale(.96)"/>`).join('')}</g>
  <g class="front">${Array.from({ length: n }, (_, k) => `<path d="${PETAL}" transform="rotate(${k * 360 / n})"/>`).join('')}</g>
  <circle r="15"/><circle class="core" r="8"/></svg>`;

// 射擊角色 HUD 用的橫放槍枝剪影：沿用同一組路徑，去掉傾斜與裝飾
const flat = (s, vb) => s.replace(/ transform="rotate\([^"]*\)"/, '').replace('0 0 48 48', vb);
export const GUNS = { ak: flat(ICONS.ak, '0 12 48 27'), spray: flat(ICONS.ak, '0 12 48 27'), sniper: flat(ICONS.sniper, '0 10 48 26').replace(/<\/g>[\s\S]*$/, '</g></svg>'), pistol: flat(ICONS.pistol, '-14 10 62 36'), deagle: flat(ICONS.deagle, '-8 8 58 38') };
// 眼罩老師的技能圖示：共用漸層與光暈定義在 ART_DEFS，圖示本身是分層的光影，不是單色線稿
export const ART_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="a-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffbe6"/><stop offset=".45" stop-color="#ffc766"/><stop offset="1" stop-color="#b8601c"/></linearGradient>
  <linearGradient id="a-teal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2fffb"/><stop offset=".45" stop-color="#63e6d2"/><stop offset="1" stop-color="#0d7a72"/></linearGradient>
  <linearGradient id="a-fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffd48a" stop-opacity="0"/><stop offset="1" stop-color="#fff2d0"/></linearGradient>
  <linearGradient id="a-skin" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#ffe3c2"/><stop offset=".55" stop-color="#cf9265"/><stop offset="1" stop-color="#5e3219"/></linearGradient>
  <radialGradient id="b-gold" cx=".62" cy=".45" r=".8"><stop offset="0" stop-color="#c26a22"/><stop offset=".5" stop-color="#5a2810"/><stop offset="1" stop-color="#150804"/></radialGradient>
  <radialGradient id="b-teal" cx=".5" cy=".42" r=".78"><stop offset="0" stop-color="#1f9288"/><stop offset=".5" stop-color="#0c403f"/><stop offset="1" stop-color="#031211"/></radialGradient>
  <radialGradient id="b-dark" cx=".3" cy=".7" r=".95"><stop offset="0" stop-color="#7d8d89"/><stop offset=".4" stop-color="#26383a"/><stop offset="1" stop-color="#05090a"/></radialGradient>
  <radialGradient id="b-green" cx=".5" cy=".6" r=".75"><stop offset="0" stop-color="#3fa86c"/><stop offset=".55" stop-color="#12472f"/><stop offset="1" stop-color="#04120c"/></radialGradient>
  <radialGradient id="a-core"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <linearGradient id="a-red" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff6a5c"/><stop offset=".5" stop-color="#c81a2c"/><stop offset="1" stop-color="#4a0610"/></linearGradient>
  <radialGradient id="b-red" cx=".5" cy=".42" r=".8"><stop offset="0" stop-color="#a81c2c"/><stop offset=".5" stop-color="#4c0a14"/><stop offset="1" stop-color="#120306"/></radialGradient>
  <linearGradient id="a-vio" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#cdb8ff"/><stop offset="1" stop-color="#7a5fd0"/></linearGradient>
  <radialGradient id="b-vio" cx=".5" cy=".42" r=".8"><stop offset="0" stop-color="#6a52b8"/><stop offset=".5" stop-color="#2c2058"/><stop offset="1" stop-color="#0b0718"/></radialGradient>
  <filter id="a-glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs></svg>`;
const art = (bg, body) => svg(`<rect width="64" height="64" fill="url(#${bg})"/>${body}`, '0 0 64 64');
const spiral = (a0, r0, r1, turn) => { let d = ''; for (let i = 0; i <= 18; i++) { const t = i / 18, r = r0 + (r1 - r0) * t, a = a0 + turn * t; d += `${i ? 'L' : 'M'}${(32 + Math.cos(a) * r).toFixed(1)} ${(32 + Math.sin(a) * r).toFixed(1)}`; } return d; };
const hex = (r, cx = 32, cy = 32) => 'M' + [0, 1, 2, 3, 4, 5].map((k) => `${(cx + r * Math.sin(k * Math.PI / 3)).toFixed(1)} ${(cy - r * Math.cos(k * Math.PI / 3)).toFixed(1)}`).join('L') + 'Z';
export const ART = {
  token: art('b-vio', `<g filter="url(#a-glow)"><path d="M4 18h16M2 32h18M4 46h16" stroke="#a98cf5" stroke-width="2.400" stroke-linecap="round" opacity=".7"/><path d="M22 12l30 6-30 6 5-6ZM26 26l34 6-34 6 5-6ZM22 40l30 6-30 6 5-6Z" fill="url(#a-vio)"/></g>`),
  policy: art('b-vio', `<g filter="url(#a-glow)"><path d="M14 9h36a7 7 0 0 1 7 7v22a7 7 0 0 1-7 7H31L20 56V45h-6a7 7 0 0 1-7-7V16a7 7 0 0 1 7-7Z" fill="#cdb8ff" fill-opacity=".28" stroke="url(#a-vio)" stroke-width="2.800"/></g><circle cx="32" cy="27" r="11" fill="none" stroke="#fff" stroke-width="4"/><path d="M24.500 34.500l15-15" stroke="#fff" stroke-width="4"/>`),
  quota: art('b-vio', `<g filter="url(#a-glow)" fill="none" stroke="url(#a-vio)"><ellipse cx="32" cy="32" rx="23" ry="9.66" transform="rotate(0 32 32)" stroke-width="3"/><ellipse cx="32" cy="32" rx="23" ry="9.66" transform="rotate(60 32 32)" stroke-width="3"/><ellipse cx="32" cy="32" rx="23" ry="9.66" transform="rotate(120 32 32)" stroke-width="3"/><circle cx="32" cy="32" r="28" stroke-width="1.800" stroke-dasharray="11 6"/></g><circle cx="32" cy="32" r="9" fill="url(#a-core)"/>`),
  guardrail: art('b-dark', `<g filter="url(#a-glow)"><path d="M32 7l21 7v16c0 13-9 22-21 27-12-5-21-14-21-27V14Z" fill="url(#a-vio)"/></g><g fill="none" stroke="#3a2a70"><ellipse cx="32" cy="32" rx="13" ry="5.46" transform="rotate(0 32 32)" stroke-width="2.4"/><ellipse cx="32" cy="32" rx="13" ry="5.46" transform="rotate(60 32 32)" stroke-width="2.4"/><ellipse cx="32" cy="32" rx="13" ry="5.46" transform="rotate(120 32 32)" stroke-width="2.4"/></g>`),
  note: art('b-red', `<g filter="url(#a-glow)"><path d="M2 46l16-7M0 34l14-5M6 57l12-6" stroke="url(#a-fade)" stroke-width="3" stroke-linecap="round"/><path d="M27 14l27-7v32h-5V18l-17 4.500V46h-5Z" fill="url(#a-gold)"/><ellipse cx="25" cy="47" rx="8" ry="6" fill="url(#a-gold)"/><ellipse cx="47" cy="40" rx="8" ry="6" fill="url(#a-gold)"/></g><path d="M29 16l23-6v4l-23 6Z" fill="#fff8e4"/>`),
  aegis: art('b-gold', `<g filter="url(#a-glow)" fill="none" stroke="url(#a-gold)"><circle cx="32" cy="32" r="25" stroke-width="3"/><circle cx="32" cy="32" r="18.500" stroke-width="2" stroke-dasharray="9 5"/></g><g filter="url(#a-glow)"><circle cx="32" cy="24" r="8" fill="#fff3d0"/><path d="M26 32h12l-3 18h-6Z" fill="url(#a-gold)"/></g><path d="M25 23h14M27 19h10M27 27h10" stroke="#a8641c" stroke-width="1.200"/>`),
  finale: art('b-red', `<g filter="url(#a-glow)" fill="none" stroke="url(#a-gold)" stroke-linecap="round"><path d="M20 24c6 5 6 11 0 16" stroke-width="4"/><path d="M30 16c12 9 12 23 0 32" stroke-width="4.600"/><path d="M41 8c18 13 18 35 0 48" stroke-width="5.200"/></g><circle cx="10" cy="32" r="8" fill="url(#a-core)"/><path d="M50 27c-2-4-8-2-7 2.500 1 3.500 4 5.500 7 8 3-2.500 6-4.500 7-8 1-4.500-5-6.500-7-2.500Z" fill="#fff3d8"/>`),
  trio: art('b-dark', `<g filter="url(#a-glow)"><path d="M32 6l7 15 16 2-12 11 4 17-15-9-15 9 4-17L9 23l16-2Z" fill="url(#a-gold)"/></g><path d="M29 25l10-3v14h-3v-9l-4 1.200V39h-3Z" fill="#3a1408"/>`),
  push: art('b-gold', `<g filter="url(#a-glow)"><path d="M2 20 30 28M0 32h30M2 44l28-8" stroke="url(#a-fade)" stroke-width="2.2"/><path d="M27 14c9 10 9 26 0 36 4-11 4-25 0-36Z" fill="url(#a-gold)" opacity=".7"/><path d="M35 8c13 14 13 34 0 48 6-15 6-33 0-48Z" fill="url(#a-gold)" opacity=".9"/><path d="M44 3c18 17 18 41 0 58 9-18 9-40 0-58Z" fill="#fff6dc"/></g><circle cx="24" cy="32" r="13" fill="url(#a-core)"/><path d="m55 12 5-4-2 6ZM58 50l5 5-7-2ZM50 5l2-4 1 5Z" fill="#ffd48a"/>`),
  buffer: art('b-teal', `<g filter="url(#a-glow)"><path d="${hex(26)}" fill="#45d3c1" fill-opacity=".16" stroke="url(#a-teal)" stroke-width="2.2"/></g><path d="M32 6v52M9.500 19l45 26M54.500 19l-45 26" stroke="#bffcf0" stroke-width=".7" opacity=".5"/><path d="M32 6 54.500 19 32 32 9.500 19Z" fill="#fff" opacity=".13"/>
    <g transform="translate(-9 0)" fill="#63e6d2" opacity=".28"><circle cx="37" cy="18" r="4.600"/><path d="m34 23 7 5 7-2 1 3-9 4-4-2-2 7 8 5-2 11-4-1 1-8-9-5-6 7-9 1v-4l7-1 6-9 2-8-5 2-3 6-3-1 3-8Z"/></g><g filter="url(#a-glow)"><circle cx="37" cy="18" r="4.600" fill="#f4fffc"/><path d="m34 23 7 5 7-2 1 3-9 4-4-2-2 7 8 5-2 11-4-1 1-8-9-5-6 7-9 1v-4l7-1 6-9 2-8-5 2-3 6-3-1 3-8Z" fill="url(#a-teal)"/></g>`),
  well: art('b-teal', `<g filter="url(#a-glow)" fill="none" stroke-linecap="round">${[0, 1, 2, 3, 4].map((k) => `<path d="${spiral(k * 1.2566, 34, 11, 2.1)}" stroke="url(#a-teal)" stroke-width="${k % 2 ? 1.6 : 3}" opacity="${k % 2 ? 0.7 : 1}"/>`).join('')}</g><circle cx="32" cy="32" r="16" fill="url(#a-core)" opacity=".6"/><circle cx="32" cy="32" r="9.500" fill="#020807" stroke="#eafffb" stroke-width="1.800"/><path d="M24.500 28.500a8.500 8.500 0 0 1 12-3.500" fill="none" stroke="#ffc766" stroke-width="1.600"/><path d="m9 14 3-1-1 3ZM53 50l3 2-4 1ZM52 11l2 2-3 1ZM12 50l1 3-3-1Z" fill="#f2fffb"/>`),
  collapse: art('b-dark', `<path d="M12 52 66-4 72 8 20 60Z" fill="#fff" opacity=".1"/><g filter="url(#a-glow)"><path d="M11 49 58-2l4 3-47 53Z" fill="#45d3c1"/><path d="M15 54 65 5l3 5-48 49Z" fill="#f0a24a"/></g><path d="M12 51 62 0l6 7-51 50Z" fill="#050808" stroke="#fff" stroke-width="1.600"/><path d="M17 50 64 3" stroke="#fff" stroke-width="1.300" opacity=".85"/><circle cx="16" cy="51" r="17" fill="url(#a-core)"/><g filter="url(#a-glow)" fill="none" stroke="#eafffb"><path d="${hex(9, 16, 51)}" stroke-width="1.800"/><path d="M4 34l5 6M33 60l-6-4M2 58l5-3" stroke-width="1.500"/></g><path d="m40 13 2-9 3 5ZM50 28l10 1-6 4Z" fill="#cfe"/>`),
  mend: art('b-green', `<g filter="url(#a-glow)" fill="none" stroke="#9dffc4"><ellipse cx="32" cy="50" rx="22" ry="6" stroke-width="2.200"/><ellipse cx="32" cy="40" rx="17" ry="4.600" stroke-width="1.500" opacity=".65"/></g><g filter="url(#a-glow)"><path d="M27 9h10v10h10v10H37v11H27V29H17V19h10Z" fill="url(#a-teal)"/></g><path d="M29 11h3v17H19v-7h10Z" fill="#fff" opacity=".55"/>`),
  critical: art('b-gold', `<g filter="url(#a-glow)"><path d="m42 30 21-17-13 19 14 3-15 4 9 14-16-12-6 14-1-16Z" fill="url(#a-gold)"/></g><path d="M2 24h12l3-5c2-3 6-4 9-3l12 3c4 1 6 4 6 8v11c0 5-3 8-8 8H20l-6-4H2Z" fill="url(#a-skin)"/><path d="M27 17v11M33 18.500v10M38.500 20v9" stroke="#6b3a1e" stroke-width="1.500"/><path d="M25 28h18v5H25Z" fill="#c47a35" stroke="#ffe0a0" stroke-width=".8"/><path d="M2 22h11v22H2Z" fill="#39413f"/><path d="M4 22v22M8 22v22" stroke="#6d7a76" stroke-width="1.200"/>`),
  arc: art('b-red', `<g filter="url(#a-glow)"><path d="M0 22 30 27M-2 32h34M0 42l30-5" stroke="url(#a-fade)" stroke-width="3"/><path d="M26 19c16-5 32 2 35 13-3 11-19 18-35 13 6-8 6-18 0-26Z" fill="url(#a-gold)"/></g><circle cx="44" cy="32" r="12" fill="url(#a-core)" opacity=".8"/><path d="M44.0 23.0L46.2 28.9L52.6 29.2L47.6 33.2L49.3 39.3L44.0 35.8L38.7 39.3L40.4 33.2L35.4 29.2L41.8 28.9Z" fill="#fff8e0"/><path d="m56 12 5-3-3 5ZM54 53l5 3-6-1ZM18 12l3 1-3 1Z" fill="#ffd48a"/>`),
  gflash: art('b-gold', `<g opacity=".4" transform="translate(-13 2)"><path d="M41 4 17 35h13l-6 25 27-34H36Z" fill="#e0182c"/></g><g filter="url(#a-glow)"><path d="M41 4 17 35h13l-6 25 27-34H36Z" fill="url(#a-gold)"/></g><path d="M41 4 17 35h7L38 14Z" fill="#fff" opacity=".45"/><path d="M52.0 43.0L53.7 47.6L58.7 47.8L54.8 50.9L56.1 55.7L52.0 52.9L47.9 55.7L49.2 50.9L45.3 47.8L50.3 47.6ZM11.0 8.0L12.2 11.3L15.8 11.5L13.0 13.6L13.9 17.0L11.0 15.1L8.1 17.0L9.0 13.6L6.2 11.5L9.8 11.3ZM56.0 10.0L57.0 12.6L59.8 12.8L57.6 14.5L58.4 17.2L56.0 15.7L53.6 17.2L54.4 14.5L52.2 12.8L55.0 12.6Z" fill="#fff2c4"/><path d="M0 28h11M0 44h14" stroke="url(#a-fade)" stroke-width="2.200"/>`),
  guards: art('b-red', `<g opacity=".75"><path d="M1.549999999999999 13.25h18.900000000000002v14.700000000000001c0 9.450000000000001-4.2 14.700000000000001-9.450000000000001 18.900000000000002-5.25-4.2-9.450000000000001-9.450000000000001-9.450000000000001-18.900000000000002ZM43.55 13.25h18.900000000000002v14.700000000000001c0 9.450000000000001-4.2 14.700000000000001-9.450000000000001 18.900000000000002-5.25-4.2-9.450000000000001-9.450000000000001-9.450000000000001-18.900000000000002Z" fill="url(#a-red)" stroke="#ffc766" stroke-width="1.400"/><path d="M4 3v56M60 3v56" stroke="#ffc766" stroke-width="1.600"/><path d="m4-1 3 8H1ZM60-1l3 8h-6Z" fill="#fff2c4"/></g><g filter="url(#a-glow)"><path d="M17.6 6h28.8v22.400000000000002c0 14.4-6.4 22.400000000000002-14.4 28.8-8-6.4-14.4-14.4-14.4-28.8Z" fill="url(#a-red)" stroke="url(#a-gold)" stroke-width="3"/></g><path d="M18 7h14v49C24 50 18 42 18 28Z" fill="#fff" opacity=".12"/><path d="M32.0 16.0L34.7 23.3L42.5 23.6L36.4 28.4L38.5 35.9L32.0 31.6L25.5 35.9L27.6 28.4L21.5 23.6L29.3 23.3Z" fill="url(#a-gold)" stroke="#fff6dc" stroke-width=".8"/>`),
  hush: art('b-dark', `<path d="M9 40c9-9 17-10 23-6 6-4 14-3 23 6-8 10-16 13-23 13S17 50 9 40Z" fill="url(#a-red)"/><path d="M11 40c8-1 14-3 21-1 7-2 13 0 21 1" fill="none" stroke="#2a0408" stroke-width="2"/><g filter="url(#a-glow)"><path d="M26 13a6 6 0 0 1 12 0v36H26Z" fill="url(#a-skin)"/></g><path d="M28.500 13c0-4 7-4 7 0v5h-7Z" fill="#ffeeda" opacity=".85"/><path d="M27 30h10M27 41h10" stroke="#7a4526" stroke-width="1"/><path d="M12.0 6.8L12.8 9.0L15.2 9.1L13.4 10.6L14.0 13.0L12.0 11.6L10.0 13.0L10.6 10.6L8.8 9.1L11.2 9.0ZM22.0 5.2L22.8 7.4L25.2 7.5L23.4 9.0L24.0 11.4L22.0 10.0L20.0 11.4L20.6 9.0L18.8 7.5L21.2 7.4ZM32.0 3.6L32.8 5.8L35.2 5.9L33.4 7.4L34.0 9.8L32.0 8.4L30.0 9.8L30.6 7.4L28.8 5.9L31.2 5.8ZM42.0 5.2L42.8 7.4L45.2 7.5L43.4 9.0L44.0 11.4L42.0 10.0L40.0 11.4L40.6 9.0L38.8 7.5L41.2 7.4ZM52.0 6.8L52.8 9.0L55.2 9.1L53.4 10.6L54.0 13.0L52.0 11.6L50.0 13.0L50.6 10.6L48.8 9.1L51.2 9.0Z" fill="url(#a-gold)"/>`),
  jump: art('b-teal', `<g filter="url(#a-glow)" fill="none" stroke="#8ff0dd"><ellipse cx="32" cy="53" rx="20" ry="5" stroke-width="2"/><ellipse cx="32" cy="46" rx="13" ry="3.400" stroke-width="1.400" opacity=".7"/></g><g filter="url(#a-glow)"><path d="M32 6 49 25H38v15H26V25H15Z" fill="url(#a-teal)"/></g><path d="M32 6v34h-6V25H15Z" fill="#fff" opacity=".28"/>`),
  dismantle: art('b-red', `<g filter="url(#a-glow)"><path d="M6 52C18 18 36 9 58 7c-10 10-18 22-24 38-8 1-17 3-28 7Z" fill="url(#a-red)"/><path d="M10 54c9-18 22-30 42-40-12 12-21 24-27 40Z" fill="#ffe6ea"/></g><path d="M4 34l20-12M36 56l20-16" stroke="#ff5c72" stroke-width="2.6" stroke-linecap="round"/>`),
  cleave: art('b-dark', `<g filter="url(#a-glow)"><path d="M8 12l48 40M56 12L8 52" stroke="url(#a-red)" stroke-width="7.5" stroke-linecap="round"/><path d="M18 8l28 48" stroke="#ff4058" stroke-width="4.2" stroke-linecap="round"/></g><path d="M8 12l48 40M56 12L8 52" stroke="#180004" stroke-width="2.6" stroke-linecap="round"/>`),
  shrine: art('b-red', `<g filter="url(#a-glow)"><path d="M6 21c12-4 19-6 26-10 7 4 14 6 26 10-9 3-17 3-26 0-9 3-17 3-26 0Z" fill="#ff3b52"/></g><path d="M12 24h40l-4 4H16ZM16 28h32v22H16Z" fill="#180206" stroke="#ff223d" stroke-width="2"/><path d="M24 33h16v17H24Z" fill="url(#a-red)"/><path d="M8 54h48" stroke="#ff7a24" stroke-width="3.2" stroke-linecap="round"/>`),
  smash: art('b-dark', `<g filter="url(#a-glow)"><path d="M12 8l13-3 18 34-13 7Z" fill="url(#a-gold)"/><path d="M36 7c10 3 17 10 20 20M40 17c4 1 7 4 8 8" fill="none" stroke="#ffb45a" stroke-width="3.600" stroke-linecap="round"/></g><path d="M30 46l13-7 6 11-13 7Z" fill="#fff3d8"/><path d="M6 57h22" stroke="#ffb45a" stroke-width="3" stroke-linecap="round"/>`),
  bulwark: art('b-teal', `<g filter="url(#a-glow)"><path d="M8 8l20 6v44C14 51 8 41 8 27ZM56 8l-20 6v44c14-7 20-17 20-31Z" fill="url(#a-gold)"/></g><path d="M14 17l8 2.500v26c-6-6-8-11-8-19ZM50 17l-8 2.500v26c6-6 8-11 8-19Z" fill="#2a1c12"/>`),
  rampage: art('b-red', `<g filter="url(#a-glow)"><path d="M9 57C6 36 12 17 27 5c-2 12 0 19 4 27l-9 27ZM55 57c3-21-3-40-18-52 2 12 0 19-4 27l9 27Z" fill="url(#a-gold)"/></g><path d="M16 50c-1-13 1-23 6-32M48 50c1-13-1-23-6-32" fill="none" stroke="#fff8e4" stroke-width="2.800" stroke-linecap="round"/><path d="M26 37l6-8 6 8-6 21Z" fill="#fff3d8"/>`),
  mbolt: art('b-teal', `<g filter="url(#a-glow)"><path d="M10 50c8-18 22-32 42-38-6 20-20 34-38 42Z" fill="url(#a-gold)"/><circle cx="46" cy="18" r="9" fill="#ff5a2a"/></g><circle cx="46" cy="18" r="5" fill="#fff6dc"/>`),
  blink: art('b-dark', `<g filter="url(#a-glow)" fill="none" stroke="url(#a-teal)"><circle cx="32" cy="32" r="21" stroke-width="2.5" stroke-dasharray="8 5"/><path d="m18 22 14 10-14 10M32 22l14 10-14 10" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>`),
  meteor: art('b-red', `<g filter="url(#a-glow)"><circle cx="32" cy="32" r="16" fill="url(#a-gold)"/><path d="M32 4v12M32 48v12M4 32h12M48 32h12M12 12l8 8M44 44l8 8M52 12l-8 8M20 44l-8 8" stroke="#ffd26a" stroke-width="3.8" stroke-linecap="round"/></g><circle cx="32" cy="32" r="9" fill="#fff8e4"/>`),
  guitar: art('b-dark', `<g filter="url(#a-glow)"><path d="M14 42c6-16 18-26 36-30-6 18-16 30-32 36Z" fill="#c85cff"/><path d="M16 46l30-30" stroke="url(#a-gold)" stroke-width="5" stroke-linecap="round"/></g><circle cx="24" cy="40" r="8" fill="#22182d" stroke="url(#a-gold)" stroke-width="2.5"/>`),
  barrier: art('b-gold', `<rect x="8" y="16" width="48" height="28" rx="3" fill="#ffd230" stroke="#18181c" stroke-width="3"/><path d="M14 16l8 28M28 16l8 28M42 16l8 28" stroke="#18181c" stroke-width="4"/><path d="M15 44l-4 14M49 44l4 14" stroke="#2c2e38" stroke-width="4" stroke-linecap="round"/><path d="M22 36l10-16 10 16Z" fill="#e02424" stroke="#18181c" stroke-width="2"/>`),
  log: art('b-green', `<g filter="url(#a-glow)"><rect x="8" y="20" width="48" height="24" rx="11" fill="#704628" stroke="#d0a46c" stroke-width="2"/></g><circle cx="21" cy="32" r="10" fill="#9fdac6"/><circle cx="18" cy="31" r="1.8" fill="#2d2418"/><circle cx="24" cy="31" r="1.8" fill="#2d2418"/><path d="M46 34c4 0 6 4 6 8s-2 7-5 7-4-3-4-7Z" fill="#38b44c"/>`),
  soulspear: art('b-vio', `<g filter="url(#a-glow)"><path d="M58 5L41 12l4 7 7 4Z" fill="#d4fbff"/><path d="M46 18L9 55" stroke="#7df0ff" stroke-width="5" stroke-linecap="round"/><path d="M6 34l12-12M24 58l14-14M28 16l8-8" stroke="#eafdff" stroke-width="3" stroke-linecap="round"/></g>`),
  darkin: art('b-gold', `<g filter="url(#a-glow)"><path d="M54 5L30 21 17 42l6 6 22-13Z" fill="#a01828"/><path d="M48 13L22 43" stroke="#ff8a4a" stroke-width="3"/><path d="M13 37l15 15M18 47L8 57" stroke="#3a0a12" stroke-width="6" stroke-linecap="round"/><path d="M36 58c11-1 20-10 22-21" fill="none" stroke="#ff4a3c" stroke-width="5" stroke-linecap="round"/></g>`),
  godfall: art('b-gold', `<g filter="url(#a-glow)"><path d="M29 27C21 10 12 7 2 8c6 6 4 11 7 16-2 0-4 1-5 2 5 4 8 10 15 13-1 2-2 3-3 4 7 1 11-3 13-7ZM35 27C43 10 52 7 62 8c-6 6-4 11-7 16 2 0 4 1 5 2-5 4-8 10-15 13 1 2 2 3 3 4-7 1-11-3-13-7Z" fill="#c01c30"/><path d="M32 14l6 8-3 26h-6l-3-26Z" fill="url(#a-gold)"/><path d="M23 48h18M32 48v12" stroke="#ff8a4a" stroke-width="4" stroke-linecap="round"/></g>`),
  bloodlust: art('b-gold', `<g filter="url(#a-glow)"><path d="M32 5c11 14 18 22 18 33a18 18 0 0 1-36 0c0-11 7-19 18-33Z" fill="#c01c30"/><path d="M21 37h19M33 28l10 9-10 9" fill="none" stroke="#ffe9e6" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/></g>`),
  fadeaway: art('b-vio', `<g filter="url(#a-glow)"><path d="M4 58C8 38 18 26 32 20" fill="none" stroke="url(#a-vio)" stroke-width="5" stroke-dasharray="8 6"/><circle cx="42" cy="20" r="15" fill="#e8762a" stroke="url(#a-gold)" stroke-width="2.500"/><path d="M27 20h30M42 5v30M32 9c6 6 6 16 0 22M52 9c-6 6-6 16 0 22" fill="none" stroke="#2a1408" stroke-width="2"/></g>`),
  elbow: art('b-gold', `<g filter="url(#a-glow)"><path d="M4 14l24 4 14 20-9 9L8 32Z" fill="url(#a-vio)"/><path d="M33 47l9-9 6 20-13 3Z" fill="#7d4a2e"/><path d="M44 24l16-9M48 34h14M45 44l14 8" stroke="url(#a-gold)" stroke-width="4.500" stroke-linecap="round"/></g>`),
  airdunk: art('b-vio', `<g filter="url(#a-glow)"><path d="M32 52L18 34h8V20h12v14h8Z" fill="url(#a-gold)"/><circle cx="32" cy="14" r="10" fill="#e8762a"/><path d="M22 14h20M32 4v20" stroke="#2a1408" stroke-width="2"/><ellipse cx="32" cy="54" rx="26" ry="6" fill="none" stroke="url(#a-vio)" stroke-width="3.500"/></g>`),
  mamba: art('b-vio', `<g filter="url(#a-glow)"><path d="M32 4c13 11 19 20 19 32a19 19 0 0 1-38 0c0-8 4-14 8-18 1 6 3 9 7 10-1-10 0-16 4-24Z" fill="url(#a-gold)"/><circle cx="32" cy="38" r="10" fill="#1c0e34"/><path d="M32 31v7l5 4" fill="none" stroke="#fff1c4" stroke-width="3" stroke-linecap="round"/></g>`),
  lamp: art('b-gold', `<g filter="url(#a-glow)"><path d="M29 56V22h6v34Z" fill="#8c6239"/><path d="M18 14l14-9 14 9-3 12H21Z" fill="url(#a-gold)"/><circle cx="32" cy="18" r="7" fill="#fff6cf"/></g><path d="M10 46L52 16" stroke="url(#a-teal)" stroke-width="4" stroke-linecap="round" opacity=".8"/>`),
  counter: art('b-teal', `<g filter="url(#a-glow)" fill="none" stroke="url(#a-gold)" stroke-width="4" stroke-dasharray="14 7"><circle cx="32" cy="32" r="22"/></g><path d="M20 44L44 20" stroke="#fff6d0" stroke-width="5" stroke-linecap="round"/><circle cx="44" cy="20" r="6" fill="url(#a-core)"/>`),
  risingsun: art('b-gold', `<g filter="url(#a-glow)"><circle cx="32" cy="32" r="14" fill="#fff6cf" stroke="url(#a-gold)" stroke-width="4"/><path d="M32 3v11M32 50v11M3 32h11M50 32h11M11 11l8 8M45 45l8 8M53 11l-8 8M19 45l-8 8" stroke="url(#a-gold)" stroke-width="4.5" stroke-linecap="round"/></g>`),
  leek: art('b-green', `<g filter="url(#a-glow)"><path d="M14 52L34 32l8 8L22 60Z" fill="#f4fff2"/><path d="M30 34l12-12 8 8-12 12Z" fill="#7ad258"/></g><path d="M41 21l6-14M44 23l14-8M46 26l12 6" stroke="#39c5bb" stroke-width="5" stroke-linecap="round"/>`),
  notedash: art('b-teal', `<g filter="url(#a-glow)"><path d="M4 22h16M2 32h20M6 42h14" stroke="#8ff8f0" stroke-width="3.4" stroke-linecap="round"/><circle cx="34" cy="44" r="7" fill="#fff"/><circle cx="50" cy="38" r="7" fill="#fff"/><path d="M40 44V16l16-6v28" fill="none" stroke="url(#a-teal)" stroke-width="5" stroke-linejoin="round"/></g>`),
  sonicbeam: art('b-teal', `<g filter="url(#a-glow)"><circle cx="14" cy="32" r="7" fill="#fff"/><path d="M20 26L60 12M20 32h40M20 38l40 14" stroke="url(#a-teal)" stroke-width="4.5" stroke-linecap="round"/></g><path d="M30 18c6 9 6 19 0 28M44 12c7 12 7 28 0 40" fill="none" stroke="#d8fffc" stroke-width="3.2" stroke-linecap="round"/>`),
};
export const HP_ICON = svg('<path d="M17 4h14v13h13v14H31v13H17V31H4V17h13Z" fill="currentColor"/>');
// 電腦版 HUD 佈局：cs＝射擊遊戲式，lol＝MOBA 式；沒列出的角色與觸控裝置用原本的佈局
export const SKIN = { kangshen: 'cs', niko: 'cs', donk: 'cs', jiyue: 'lol', faker: 'lol', slash_fighter: 'lol', arcane_mage: 'lol', iron_warrior: 'lol', melody_support: 'lol', defense_dragon: 'lol', misumi_uika: 'lol', bin_toplaner: 'lol', hatsune_miku: 'lol', lao_da: 'lol', theshy_top: 'lol' };
export const KIND_SKILL = { shot: 'primary', pistol: 'pistol', ak: 'primary', spray: 'primary', deagle: 'e', slap: 'passive', charge: 'primary', slam: 'secondary', rock: 'g', pound: 'e', punch: 'primary', orb: 'primary', beam: 'e', well: 'g', bolt: 'primary', wall: 'e', slash: 'primary', cleave: 'secondary', shrine: 'e', fuga: 'e', mbolt: 'primary', meteor: 'e', smash: 'primary', quake: 'primary', chop: 'primary', ram: 'secondary', haul: 'e', note: 'primary', chord: 'primary', encore: 'secondary', finale: 'e', token: 'primary', tail: 'secondary', pulse: 'e', guitarInner: 'primary', guitarOuter: 'primary', log: 'e', dust: 'passive', lamp: 'primary', snip: 'primary', counter: 'secondary', sun: 'e', leek: 'primary', sonic: 'e', ball: 'primary', elbow: 'secondary', dunk: 'e', spear: 'primary', darkin: 'secondary' };

export const icon = (name) => ICONS[name] || '';
