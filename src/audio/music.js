// 配樂：選單、蓮華古城、新宿

export const st = (n) => Math.pow(2, n / 12);

// 主選單：散板；每步 0.5 秒。樂句為 [步數, 半音（相對 D4）, 力度]
const MENU_PHRASES = [
  [[0, 7, 0.9], [2, 9, 0.6], [3, 7, 0.7], [5, 4, 0.8]],
  [[0, 0, 0.8], [1, 2, 0.6], [2, 4, 0.9], [5, 7, 0.7]],
  [[0, 12, 0.7], [2, 9, 0.7], [3, 7, 0.6], [4, 4, 0.7], [6, 2, 0.8]],
  [[0, 4, 0.8], [1, 2, 0.6], [3, 0, 0.9]],
  [[0, 9, 0.7], [1, 11, 0.5], [2, 12, 0.8], [6, 7, 0.6]],
];
// 戰鬥：16 步一小節、每 8 小節一循環
const PERC = {
  taiko: ['x..... x...x.....', 'x.....x...x.....', 'x.....x...x.....', 'x.....x..x..x.x.'],
  dha: ['x..x....x..x....', 'x..x....x.x.x...', 'x..x....x..x....', 'x..x..x.x..x.xx.'],
  na: ['..x.x.xx..x.x.x.', '..x.x.xx..xxx.x.', '..x.x.xx..x.x.x.', '..x.xx..x.xx.xxx'],
  tik: ['.x.x.x...x.x.x.x', '.x.x.x...x...x.x', '.x.x.x...x.x.x.x', '.x.x..x..x..x...'],
};
for (const k of Object.keys(PERC)) PERC[k] = PERC[k].map((s) => s.replace(/ /g, ''));
const BASS = [0, 3, 6, 8, 11, 14], BASS_ROOT = [0, 0, 1, 0, 0, 0, -2, 1];
// D 弗里吉亞屬音階的短動機：[小節, 步, 半音（相對 D4）, 力度]
const MOTIF_A = [[0, 0, 0, 1], [0, 3, 1, 0.7], [0, 6, 4, 0.9], [0, 10, 5, 0.7], [0, 12, 4, 0.8], [1, 0, 1, 0.9], [1, 3, 0, 0.8]];
const MOTIF_B = [[4, 0, 7, 1], [4, 3, 8, 0.7], [4, 6, 7, 0.9], [4, 10, 5, 0.7], [4, 12, 4, 0.8], [5, 0, 5, 0.8], [5, 3, 4, 0.7], [5, 6, 1, 0.8], [5, 10, 0, 1]];
const BATTLE_STEP = 60 / 108 / 4;

/** 編排第 step 步。hit(樂器, 時間, 音量, 倍率, 左右, 滑音半音) 由呼叫端提供，正式播放與離線驗證共用。 */
export function musicStep(mode, st8, step, t, R, hit, x) {
  if (mode === 'shinjuku') return shinjukuStep(step, t, R, hit, x);
  if (mode === 'menu') {
    const cyc = step % 9;
    const tp = { 0: [st(7), 0.8], 2: [2, 0.7], 4: [2, 0.7], 6: [1, 1] }[cyc]; // 坦布拉琴四弦循環：Pa Sa Sa Sa
    if (tp) hit('tanpura', t, 0.55 * tp[1], tp[0], 0.25, 0);
    if (step >= (st8.next ?? 3)) {
      const p = MENU_PHRASES[Math.floor(R() * MENU_PHRASES.length)], oct = R() < 0.35 ? 0.5 : 1;
      for (const [s, n, v] of p) hit('sitarHigh', t + s * 0.5 + R() * 0.02, 0.62 * v, st(n) * oct, -0.2 + R() * 0.3, v > 0.75 ? -2 : 0);
      st8.next = step + p[p.length - 1][0] + 6 + Math.floor(R() * 6);
    }
    if (step % 28 === 14) hit('bowl', t, 0.6, R() < 0.5 ? 1 : 1.5, R() * 1.2 - 0.6, 0);
    return 0.5;
  }
  const s = step % 16, bar = Math.floor(step / 16), b8 = bar % 8, v4 = bar % 4, long = Math.floor(bar / 8) % 3;
  const human = () => (R() - 0.5) * 0.006;
  if (PERC.taiko[v4][s] === 'x') hit('taiko', t, s === 0 ? 0.95 : 0.7, s === 0 ? 1 : 1.06, 0, 0);
  if (bar > 0 || s >= 8) {
    if (PERC.dha[v4][s] === 'x') hit('dha', t + human(), 0.7 + R() * 0.15, 1, -0.25, 0);
    if (PERC.na[v4][s] === 'x') hit('na', t + human(), (s % 4 === 0 ? 0.62 : 0.42) + R() * 0.12, 1, 0.3, 0);
    if (PERC.tik[v4][s] === 'x') hit('tik', t + human(), 0.4 + R() * 0.2, 0.95 + R() * 0.12, 0.45, 0);
  }
  if (s % 2 === 0 && bar > 1) hit('bells', t + human(), s % 4 === 2 ? 0.8 : 0.4, 0.95 + R() * 0.1, -0.5, 0);
  if (BASS.includes(s)) hit('bass', t, s === 0 ? 0.85 : 0.6, st(BASS_ROOT[b8]), 0, 0);
  if (long !== 2 && bar > 1) for (const [b, q, n, v] of [...MOTIF_A, ...MOTIF_B]) if (b === b8 && q === s) { hit('sitarHigh', t, 0.6 * v, st(n), -0.15, v >= 0.9 ? -1 : 0); if (long === 1) hit('sitarLow', t, 0.42 * v, st(n), 0.2, 0); }
  if (b8 === 7 && s === 8) hit('bowl', t, 0.4, 1, 0.4, 0);
  return BATTLE_STEP;
}

// 和弦：[低音（相對 A1）, 和聲音（相對 A3）]。A 段低音由主音一路下行，借用降二級；B 段給鋪陳與間奏。
const SJ_A = [[0, [0, 3, 7, 14]], [-2, [-2, 3, 7, 10]], [-4, [0, 3, 7, 8]], [5, [0, 5, 8, 12]], [3, [0, 3, 7, 12]], [1, [0, 1, 5, 8]], [7, [2, 5, 7, 12]], [7, [2, 5, 7, 11]]];
const SJ_B = [[-4, [0, 3, 7, 8]], [7, [2, 7, 10, 14]], [5, [0, 3, 5, 8]], [0, [0, 3, 7, 12]], [1, [0, 5, 8, 13]], [5, [0, 5, 8, 12]], [7, [2, 5, 7, 12]], [7, [2, 5, 7, 11]]];
// 旋律：每小節 [16 分音符位置, 半音（相對 A4）, 力度]
const SJ_THEME = [
  [[0, 15, 1], [3, 14, 0.7], [6, 12, 0.85], [10, 7, 0.8], [13, 10, 0.6]],
  [[0, 14, 1], [6, 10, 0.8], [8, 7, 0.85], [14, 5, 0.6]],
  [[0, 8, 1], [3, 12, 0.75], [6, 15, 0.9], [10, 14, 0.75], [12, 12, 0.7]],
  [[0, 12, 0.95], [4, 8, 0.7], [6, 5, 0.75], [10, 8, 0.8]],
  [[0, 7, 0.95], [3, 12, 0.75], [6, 14, 0.8], [8, 15, 0.9], [12, 19, 0.9]],
  [[0, 17, 1], [4, 15, 0.7], [6, 13, 0.85], [10, 12, 0.8], [14, 13, 0.6]],
  [[0, 14, 1], [6, 12, 0.75], [8, 14, 0.8], [12, 17, 0.85]],
  [[0, 14, 0.95], [6, 11, 0.85], [12, 7, 0.7], [14, 11, 0.7]],
];
const SJ_THEME_2 = [ // 第二遍的變奏，結尾往上收
  [[0, 19, 1], [3, 15, 0.7], [6, 14, 0.85], [8, 12, 0.7], [12, 14, 0.8]],
  [[0, 10, 0.95], [3, 14, 0.75], [6, 15, 0.8], [10, 14, 0.7], [12, 10, 0.75]],
  SJ_THEME[2],
  [[0, 17, 1], [3, 15, 0.7], [6, 12, 0.85], [10, 8, 0.75], [13, 12, 0.6]],
  [[0, 15, 1], [6, 12, 0.8], [8, 14, 0.8], [11, 15, 0.7], [14, 19, 0.8]],
  [[0, 20, 1], [4, 17, 0.75], [6, 13, 0.8], [10, 17, 0.8]],
  [[0, 19, 1], [3, 17, 0.7], [6, 14, 0.85], [10, 12, 0.7], [12, 14, 0.75]],
  [[0, 11, 0.95], [4, 14, 0.75], [8, 17, 0.8], [12, 14, 0.7], [14, 11, 0.7]],
];
const SJ_SONG_B = [
  [[0, 12, 0.9], [8, 15, 0.8]], [[0, 14, 0.9], [6, 12, 0.7], [8, 10, 0.75]], [[0, 12, 0.85], [8, 8, 0.75], [12, 10, 0.7]], [[0, 7, 0.9]],
  [[0, 8, 0.8], [4, 12, 0.75], [8, 13, 0.85]], [[0, 12, 0.85], [6, 8, 0.7], [8, 17, 0.85]], [[0, 14, 0.9], [8, 12, 0.75]], [[0, 11, 0.85], [8, 14, 0.75]],
];
const SJ_ARP = [0, 2, 1, 3, 2, 1, 3, 2, 0, 3, 1, 2, 3, 1, 2, 3];
export const SJ_STEP = 60 / 128 / 4, SJ_BARS = 80;
export const stepLen = (mode) => (mode === 'menu' ? 0.5 : mode === 'shinjuku' ? SJ_STEP : BATTLE_STEP);

/** 前奏 8 → 鋪陳 8 → 高潮 16 → 過門 8 → 間奏 8 → 鋪陳 8 → 高潮二 16 → 尾奏 8 小節 */
function shinjukuStep(step, t, R, play, x) {
  const s = step % 16, bar = Math.floor(step / 16) % SJ_BARS, b8 = bar % 8;
  const sec = bar < 8 ? 'intro' : bar < 16 ? 'build' : bar < 32 ? 'drop' : bar < 40 ? 'groove' : bar < 48 ? 'break' : bar < 56 ? 'build' : bar < 72 ? 'drop' : 'outro';
  const drop = sec === 'drop', build = sec === 'build', second = bar >= 48;
  const lift = sec === 'intro' ? 1.45 : sec === 'break' ? 1.75 : sec === 'outro' ? 1.2 : 1; // 編制稀疏的段落補音量，戰鬥中仍聽得到
  const hit = (name, at, vol, rate, pan, bend) => play(name, at, vol * lift, rate, pan, bend);
  const [root, tones] = (build || sec === 'break' ? SJ_B : SJ_A)[b8];
  const low = (n, v, pan = 0) => hit('piano', t, v, st(n), pan, 0);                 // 半音相對 A3
  const high = (n, v, pan = 0, dt = 0) => hit('pianoHi', t + dt, v, st(n + 12) / 3, pan, 0); // 半音相對 A4（取樣為 660 Hz）
  const lead = (n, v, pan = 0, dt = 0) => hit('lead', t + dt, v, st(n + 12) / 3, pan, 0);
  const human = (R() - 0.5) * 0.006;

  // 鼓
  const rest = build && b8 === 7 && s >= 12;                                       // drop 前一拍全停
  const kick = drop || sec === 'groove' || (build && b8 < 6) || (sec === 'intro' && b8 >= 4) || (sec === 'outro' && b8 < 6);
  if (kick && s % 4 === 0) { hit('kick', t, drop ? 1 : sec === 'intro' ? 0.6 : 0.85, 1, 0, 0); x.pump(t, drop ? 0.32 : 0.5); }
  if ((drop || sec === 'groove' || (sec === 'outro' && b8 < 4)) && (s === 4 || s === 12)) hit('clap', t, drop ? 0.8 : 0.55, 1, 0.05, 0);
  if (drop && b8 === 7 && s >= 12) hit('clap', t, 0.3 + (s - 12) * 0.1, 1.15, -0.1, 0);
  if (kick && sec !== 'intro' && s % 4 === 2) hit('hatO', t, drop ? 0.8 : 0.5, 1, 0.2, 0);
  if ((drop || sec === 'groove') && s % 4 !== 2) hit('hatC', t + human, (s % 2 ? 0.45 : 0.7) * (drop ? 1 : 0.7), 0.97 + R() * 0.06, -0.25, 0);
  if (build && b8 >= 4 && !rest) { const div = b8 < 6 ? 4 : b8 === 6 ? 2 : 1; if (s % div === 0) hit('clap', t, 0.2 + 0.4 * ((b8 - 4) * 16 + s) / 60, 1 + 0.25 * ((b8 - 4) * 16 + s) / 60, 0, 0); }
  if (build && b8 === 4 && s === 0) hit('riser', t, 0.8, 1, 0, 0);
  if (s === 0 && (bar === 16 || bar === 24 || bar === 32 || bar === 56 || bar === 64 || bar === 72)) hit('crash', t, bar === 32 || bar === 72 ? 0.55 : 0.9, 1, 0, 0);

  // 離拍貝斯
  if ((drop || sec === 'groove' || (build && b8 < 6) || (sec === 'outro' && b8 < 6)) && s % 4 >= 2) {
    if (s % 4 === 2) hit('sub', t, drop ? 1 : 0.75, st(root), 0, 0); else if (drop) hit('sub', t, 0.55, st(root + (s === 15 ? 12 : 0)), 0, 0);
  }

  // 和聲鋪底：每小節四個長音，亮度隨段落變化
  if (s === 0) {
    const p = (b8 + 1) / 8, v = drop ? 0.62 : build ? 0.24 + 0.3 * p : sec === 'break' ? 0.34 : 0.26, cut = drop ? 4600 : build ? 500 * Math.pow(9, p) : sec === 'break' ? 1000 : 750;
    const len = build && b8 === 7 ? SJ_STEP * 12 : SJ_STEP * 16;
    tones.forEach((n, i) => x.hold('supersaw', t, len, v * lift * (i === 3 ? 0.8 : 1), st(n), cut));
  }

  // 撥弦琶音
  const arp = drop ? 0.42 : build ? 0.3 + 0.3 * (b8 / 7) : sec === 'groove' ? 0.4 : sec === 'intro' && b8 >= 4 ? 0.28 : sec === 'outro' ? 0.3 : 0;
  if (arp && !rest && (build ? b8 >= 4 || s % 2 === 0 : !(s % 8 === 1 || s % 8 === 5))) hit('synpluck', t + human, arp * (s % 4 === 0 ? 1 : 0.72), st(tones[SJ_ARP[s]] + (second && s % 8 === 6 ? 12 : 0)), s % 2 ? 0.45 : -0.45, 0);

  // 旋律
  const theme = drop && bar % 16 >= 8 ? SJ_THEME_2 : SJ_THEME;
  if (drop || sec === 'groove' || sec === 'intro' || sec === 'outro') {
    for (const [q, n, v] of theme[b8]) if (q === s) {
      if (drop) {
        lead(n, 0.72 * v); high(n, 0.42 * v, -0.15);
        lead(n, 0.2 * v, q % 2 ? 0.6 : -0.6, SJ_STEP * 3);                            // 附點八分回音
        if (second && v >= 0.85) lead(tones.map((m) => m + 12).filter((m) => m < n).pop() ?? n - 12, 0.32 * v, 0.35); // 第二次高潮加下方和聲
      } else if (sec === 'groove') { if (b8 % 4 < 2 || v >= 0.85) high(n, 0.55 * v, -0.1); }
      else if (v >= 0.85) { high(n, 0.75 * v, -0.1); high(n, 0.18 * v, 0.5, SJ_STEP * 6); } // 前奏、尾奏只留骨幹音
    }
  }
  if (sec === 'break' || build) for (const [q, n, v] of SJ_SONG_B[b8]) if (q === s && !rest) { high(n, (build ? 0.6 : 0.9) * v, -0.05); high(n, 0.2 * v, 0.55, SJ_STEP * 6); if (build && b8 >= 4) lead(n, 0.12 * b8 * v * 0.6); }
  // 左手鋼琴
  if (sec === 'intro' || sec === 'break' || sec === 'outro') { if (s === 0) low(root < 0 ? root : root - 12, 0.6, -0.2); if (s % 4 === 2 || s === 8 || s === 12) low(tones[(s >> 1) % 4], 0.3 + R() * 0.06, 0.15); }
  else if (sec === 'groove' && (s === 0 || s === 6 || s === 12)) for (const n of tones) low(n, 0.24, 0.1);
  return SJ_STEP;
}
