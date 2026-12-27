// 音效配方：其餘角色與新宿

// ============================================================ 擴充版音效（眼罩老師、NiKo、新宿）；排在既有音色之後計算，不影響原本的亂數
export const SOUNDS_V2 = {
  // 斥力衝擊離手：先抽一口氣，再是低頻氣壓往前推
  orb_cast: { dur: 0.7, lv: -15, rev: 0.16, vary: 0.04, pri: 2, build(k) {
    k.noise({ color: 'brown', a: [[0, 0], [0.05, 0.9], [0.07, 0]], filters: [['bandpass', [[0, 180], [0.06, 620]], 1.4]] });
    k.osc({ f: [[0, 58], [0.05, 118], [0.45, 44]], a: [[0, 0], [0.03, 1.2], [0.5, 0]], t: 0.05, dest: k.drive(1.8) });
    k.noise({ color: 'pink', a: [[0, 0], [0.02, 1], [0.34, 0]], t: 0.055, filters: [['bandpass', [[0, 700], [0.3, 210]], 1]] });
    k.osc({ type: 'triangle', f: [[0, 240], [0.18, 122]], a: [[0, 0], [0.015, 0.4], [0.22, 0]], t: 0.055, vib: { f: 31, depth: 22 } });
  } },
  orb_hit: { dur: 1.0, lv: -11, ch: 2, rev: 0.24, vary: 0.04, duck: 0.45, pri: 3, build(k) {
    const d = k.drive(2.2);
    k.osc({ f: [[0, 150], [0.07, 56], [0.6, 33]], a: [[0, 0], [0.003, 1.3], [0.7, 0]], dest: d });
    k.osc({ type: 'triangle', f: [[0, 300], [0.08, 96]], a: [[0, 0.8], [0.18, 0]], dest: d });
    for (const p of [-0.6, 0.6]) k.noise({ color: 'pink', offset: p < 0 ? 0.1 : 0.9, a: [[0, 0.9], [0.09, 0.45], [0.75, 0]], filters: [['lowpass', [[0, 1500], [0.15, 520], [0.7, 140]], 1.1]], dest: k.pan(p) });
    k.noise({ a: [[0, 0.4], [0.02, 0]], filters: [['bandpass', 950, 0.8]] });
  } },
  // 緩衝閃現：空間摺起又彈平
  blink: { dur: 0.4, lv: -18, rev: 0.14, vary: 0.04, pri: 1, build(k) {
    k.noise({ color: 'pink', a: [[0, 0], [0.09, 1], [0.1, 0.05], [0.13, 0.8], [0.3, 0]], filters: [['bandpass', [[0, 300], [0.09, 2400], [0.13, 1500], [0.3, 260]], 1.3]] });
    k.osc({ f: [[0, 70], [0.09, 260], [0.1, 150], [0.26, 52]], a: [[0, 0], [0.08, 0.7], [0.3, 0]] });
    k.noise({ a: [[0, 0.5], [0.007, 0]], t: 0.095, filters: [['bandpass', 1800, 1]] });
  } },
  shield_on: { dur: 0.8, lv: -21, ch: 2, rev: 0.14, vary: 0.01, pri: 2, build(k) {
    for (const [f, p] of [[98, -0.4], [98.8, 0.4], [196, 0], [294, 0.3]]) k.osc({ type: 'triangle', f: [[0, f * 0.7], [0.16, f]], a: [[0, 0], [0.12, 0.5], [0.75, 0]], filters: [['lowpass', [[0, 300], [0.18, 1400], [0.7, 380]], 1]], dest: k.pan(p) });
    for (let i = 0; i < 9; i++) k.noise({ a: [[0, 0.35], [0.006, 0]], t: 0.01 + i * 0.021, filters: [['bandpass', 1500 + i * 130, 4]], dest: k.pan((i % 2 ? 1 : -1) * 0.5) }); // 六角格逐一扣上
  } },
  // 攻擊陷進場內：聲音像被放慢，音高一路下沉
  shield_block: { dur: 0.8, lv: -15, rev: 0.14, vary: 0.04, duck: 0.7, pri: 3, build(k) {
    k.osc({ f: [[0, 520], [0.5, 62]], a: [[0, 0], [0.006, 0.8], [0.6, 0]], vib: { f: [[0, 34], [0.5, 7]], depth: [[0, 60], [0.5, 6]] } });
    k.osc({ f: [[0, 170], [0.1, 66]], a: [[0, 1.1], [0.26, 0]], dest: k.drive(1.6) });
    k.noise({ color: 'pink', a: [[0, 0.9], [0.5, 0]], filters: [['bandpass', [[0, 2100], [0.45, 190]], 2]] });
  } },
  // 資訊過載：密集讀數聲往外鋪開，低頻壓住全場，最後向內收
  tide: { dur: 2.7, lv: -17, ch: 2, rev: 0.16, vary: 0, duck: 0.4, pri: 3, build(k) {
    k.osc({ f: [[0, 40], [0.4, 74], [2.0, 58], [2.6, 34]], a: [[0, 0], [0.3, 1.1], [2.0, 0.7], [2.6, 0]], dest: k.drive(1.5) });
    for (const [f, p] of [[233, -0.6], [247, 0.6], [349, -0.3], [370, 0.3]]) k.osc({ type: 'triangle', f: [[0, f * 0.5], [0.45, f], [2.2, f], [2.6, f * 0.45]], a: [[0, 0], [0.4, 0.22], [2.1, 0.16], [2.6, 0]], filters: [['lowpass', 1500, 0.8]], dest: k.pan(p) });
    for (let i = 0; i < 70; i++) { // 刻度與讀數：短促純音，先疏後密
      const u = Math.pow(i / 70, 0.75), f = [620, 830, 1110, 1480, 1980][Math.floor(k.R() * 5)];
      k.osc({ type: i % 3 ? 'sine' : 'square', f, a: [[0, 0], [0.002, (i % 3 ? 0.2 : 0.07) * (1 - u * 0.4)], [0.026, 0]], t: 0.03 + u * 2.15, dest: k.pan(k.rnd(-0.9, 0.9)) });
    }
    k.noise({ color: 'pink', a: [[0, 0], [0.35, 0.7], [1.2, 0]], filters: [['bandpass', [[0, 260], [0.4, 1100], [1.2, 500]], 0.8]] });
    k.noise({ color: 'pink', a: [[0, 0], [0.42, 0.7], [0.46, 0]], t: 2.15, filters: [['bandpass', [[0, 400], [0.42, 1700]], 1.2]] });
  } },
  // 坍縮波：瞬間抽空，接著極低頻與乾淨的不協和長音
  beam: { dur: 1.8, lv: -9, ch: 2, rev: 0.22, vary: 0.01, duck: 0.25, pri: 4, build(k) {
    const d = k.drive(2.4);
    k.noise({ color: 'pink', a: [[0, 0], [0.045, 1], [0.05, 0]], filters: [['bandpass', [[0, 300], [0.045, 2600]], 1]] });
    k.osc({ f: [[0, 175], [0.1, 58], [1.1, 28]], a: [[0, 0], [0.004, 1.5], [1.2, 0]], t: 0.05, dest: d });
    k.noise({ a: [[0, 1], [0.05, 0.35], [0.4, 0]], t: 0.05, filters: [['lowpass', [[0, 4200], [0.35, 300]], 0.9]], dest: d });
    for (const p of [-0.6, 0.6]) {
      const q = k.pan(p);
      for (const [f, g] of [[82, 0.5], [116, 0.4], [164, 0.32], [233, 0.22]]) k.osc({ type: 'sawtooth', f: [[0, f * (1 + p * 0.01)], [0.6, f * (1 + p * 0.01)], [1.2, f * 0.5]], a: [[0, 0], [0.01, g], [0.6, g * 0.6], [1.2, 0]], t: 0.05, filters: [['lowpass', [[0, 3400], [1.1, 260]], 1.4]], dest: q });
      k.noise({ color: 'pink', offset: p < 0 ? 0.2 : 1.1, a: [[0, 0], [0.02, 0.7], [1.4, 0]], t: 0.05, filters: [['bandpass', [[0, 1300], [1.3, 180]], 0.8]], dest: q });
    }
  } },
  punch: { dur: 0.3, lv: -16, rev: 0.1, vary: 0.07, pri: 1, build(k) {
    k.noise({ color: 'pink', a: [[0, 1], [0.045, 0.3], [0.12, 0]], filters: [['bandpass', [[0, 1500], [0.1, 420]], 0.7]] });
    k.osc({ f: [[0, 205], [0.07, 68]], a: [[0, 1.1], [0.16, 0]], dest: k.drive(1.6) });
  } },
  // 臨界重擊：薄板裂開的脆響加重低音
  crit_punch: { dur: 0.95, lv: -11, ch: 2, rev: 0.2, vary: 0.03, duck: 0.5, pri: 3, build(k) {
    const d = k.drive(2.4);
    k.osc({ f: [[0, 240], [0.08, 60], [0.5, 36]], a: [[0, 1.4], [0.55, 0]], dest: d });
    k.noise({ a: [[0, 1.1], [0.03, 0.3], [0.16, 0]], filters: [['bandpass', [[0, 2400], [0.14, 700]], 0.6]], dest: d });
    for (let i = 0; i < 9; i++) { const f = k.rnd(900, 2600), t = 0.012 + i * 0.017 + k.rnd(0, 0.01), q = k.pan(k.rnd(-0.8, 0.8)); k.noise({ a: [[0, 0.7 * (1 - i / 12)], [0.016, 0]], t, filters: [['bandpass', f, 3]], dest: q }); k.modal({ f: [f, f * 1.47], d: 0.05, g: [0.25, 0.15], t, dest: q }); }
    for (const p of [-0.6, 0.6]) k.noise({ color: 'pink', offset: p < 0 ? 0.3 : 1.2, a: [[0, 0], [0.03, 0.5], [0.75, 0]], filters: [['bandpass', [[0, 900], [0.7, 180]], 0.8]], dest: k.pan(p) });
  } },
  // 引力點：越轉越緊的低頻漩入
  well: { dur: 1.7, lv: -19, ch: 2, rev: 0.16, vary: 0.02, duck: 0.7, pri: 2, build(k) {
    const am = k.gain(0.6), l = k.o.createOscillator(), lg = k.gain(0.4, am.gain);
    k.sweep(l.frequency, [[0, 5], [1.55, 22]], 0); l.connect(lg); l.start(0); l.stop(1.7);
    k.osc({ f: [[0, 128], [1.55, 46]], a: [[0, 0], [0.12, 1], [1.4, 0.9], [1.66, 0]], dest: am });
    k.osc({ type: 'triangle', f: [[0, 192], [1.55, 69]], a: [[0, 0], [0.2, 0.5], [1.4, 0.4], [1.66, 0]], dest: am });
    for (const p of [-0.7, 0.7]) k.noise({ color: 'pink', offset: p < 0 ? 0 : 0.8, a: [[0, 0], [0.2, 0.5], [1.5, 1], [1.66, 0]], filters: [['bandpass', [[0, 340], [1.55, 1500]], 2.4]], dest: k.pan(p, am) });
  } },
  well_end: { dur: 0.75, lv: -14, rev: 0.18, vary: 0.03, duck: 0.6, pri: 2, build(k) {
    k.noise({ color: 'pink', a: [[0, 0], [0.1, 1], [0.108, 0]], filters: [['bandpass', [[0, 350], [0.1, 2100]], 1.3]] });
    k.osc({ f: [[0, 190], [0.09, 52], [0.4, 36]], a: [[0, 1.2], [0.5, 0]], t: 0.105, dest: k.drive(2) });
    k.noise({ color: 'pink', a: [[0, 0.8], [0.25, 0]], t: 0.105, filters: [['lowpass', [[0, 1700], [0.2, 260]]]] });
  } },
  heal: { dur: 0.9, lv: -23, rev: 0.16, vary: 0.01, build(k) {
    for (const [f, t] of [[196, 0], [294, 0.11], [392, 0.22]]) k.osc({ f: [[0, f * 0.94], [0.12, f]], a: [[0, 0], [0.08, 0.5], [0.5, 0]], t });
    k.noise({ color: 'pink', a: [[0, 0], [0.3, 0.25], [0.75, 0]], filters: [['bandpass', [[0, 300], [0.6, 900]], 1.6]] });
  } },
  ak: { dur: 0.42, lv: -13.5, rev: 0.2, vary: 0.04, pri: 2, build(k) {
    const d = k.drive(2.4);
    k.noise({ a: [[0, 1.2], [0.035, 0.35], [0.2, 0]], filters: [['lowpass', [[0, 7500], [0.05, 2600], [0.2, 500]]]], dest: d });
    k.noise({ a: [[0, 0.8], [0.008, 0]], filters: [['highpass', 3200]] });
    k.osc({ f: [[0, 260], [0.05, 92], [0.16, 58]], a: [[0, 1.1], [0.17, 0]], dest: d });
    k.modal({ f: [1140, 1890, 2750], d: 0.05, g: [0.25, 0.18, 0.1], t: 0.045 }); // 槍機往復
  } },
  // 金屬爆頭：不成整數倍的泛音，清脆短亮
  ak_crit: { dur: 0.7, lv: -13, rev: 0.16, vary: 0.015, pri: 3, build(k) {
    k.noise({ a: [[0, 1], [0.006, 0]], filters: [['highpass', 3500]] });
    k.modal({ f: [2093, 2118, 3391, 4738, 6270], d: [0.5, 0.42, 0.3, 0.16, 0.09], g: [0.8, 0.4, 0.55, 0.3, 0.16] });
    k.osc({ f: [[0, 620], [0.04, 310]], a: [[0, 0.7], [0.05, 0]] });
  } },
  ak_reload: { dur: 2.0, lv: -21, rev: 0.08, vary: 0.01, build(k) {
    const clack = (t, f, g) => { k.modal({ f: [f, f * 1.57, f * 2.38], d: 0.08, g: [0.8, 0.5, 0.25], t, gain: g }); k.noise({ a: [[0, g], [0.013, 0]], t, filters: [['bandpass', 2300, 0.8]] }); k.osc({ f: [[0, 230], [0.03, 110]], a: [[0, g * 0.7], [0.05, 0]], t }); };
    const slide = (t, len, f0, f1, g) => k.noise({ color: 'pink', a: [[0, 0], [len * 0.4, g], [len, 0]], t, filters: [['bandpass', [[0, f0], [len, f1]], 1.3]] });
    clack(0.22, 1180, 0.6); slide(0.26, 0.22, 1700, 900, 0.4);       // 退彈匣
    slide(0.84, 0.18, 800, 1500, 0.35); clack(1.04, 820, 1);          // 裝上
    clack(1.46, 1320, 0.7); slide(1.48, 0.13, 1500, 2600, 0.45); clack(1.66, 940, 1); // 拉放槍機
  } },
  strafe: { dur: 0.32, lv: -21, rev: 0.08, vary: 0.06, build(k) {
    k.noise({ color: 'pink', a: [[0, 0], [0.04, 1], [0.2, 0]], filters: [['bandpass', [[0, 700], [0.08, 2100], [0.2, 900]], 1]] });
    k.noise({ a: [[0, 0], [0.01, 0.5], [0.08, 0]], t: 0.15, filters: [['bandpass', [[0, 2600], [0.08, 1700]], 2.5]] }); // 鞋底煞停
    k.osc({ f: [[0, 150], [0.05, 75]], a: [[0, 0.7], [0.07, 0]], t: 0.14 });
  } },
  deagle: { dur: 1.2, lv: -9, ch: 2, rev: 0.32, vary: 0.02, duck: 0.45, pri: 3, build(k) {
    const d = k.drive(2.8);
    k.noise({ a: [[0, 1.4], [0.012, 0]], filters: [['highpass', 1800]] });
    k.noise({ a: [[0, 1.3], [0.07, 0.45], [0.32, 0]], filters: [['lowpass', [[0, 8000], [0.07, 2100], [0.32, 330]]]], dest: d });
    k.osc({ f: [[0, 215], [0.07, 66], [0.4, 38]], a: [[0, 1.5], [0.5, 0]], dest: d });
    k.osc({ type: 'triangle', f: [[0, 420], [0.05, 130]], a: [[0, 0.7], [0.12, 0]], dest: d });
    for (const p of [-0.7, 0.7]) k.noise({ color: p < 0 ? 'white' : 'white2', a: [[0, 0], [0.02, 0.45], [0.95, 0]], filters: [['bandpass', [[0, 1100], [0.9, 280]], 0.6]], dest: k.pan(p) });
    k.modal({ f: [1480, 2230, 3610], d: 0.09, g: [0.3, 0.2, 0.1], t: 0.09 });
  } },
  slap: { dur: 0.55, lv: -13, rev: 0.22, vary: 0.05, duck: 0.7, pri: 2, build(k) {
    for (const t of [0, 0.011]) k.noise({ a: [[0, 1], [0.02, 0.3], [0.07, 0]], t, filters: [['bandpass', 1350, 0.6]] });
    k.osc({ f: [[0, 240], [0.09, 68]], a: [[0, 1], [0.24, 0]], dest: k.drive(1.6) });
    k.noise({ color: 'pink', a: [[0, 0], [0.05, 0.9], [0.42, 0]], t: 0.02, filters: [['bandpass', [[0, 1700], [0.4, 260]], 0.8]] });
  } },
  shatter: { dur: 1.9, lv: -11, ch: 2, rev: 0.28, vary: 0.04, duck: 0.5, pri: 3, build(k) {
    const d = k.drive(2);
    k.noise({ a: [[0, 1], [0.03, 0.4], [0.22, 0]], filters: [['bandpass', [[0, 2600], [0.2, 600]], 0.6]], dest: d });
    k.osc({ f: [[0, 150], [0.1, 58], [0.5, 40]], a: [[0, 1.1], [0.5, 0]], dest: d });
    for (const t of [0.03, 0.07, 0.13]) k.noise({ a: [[0, 0.8], [0.02, 0]], t, filters: [['bandpass', k.rnd(1100, 2400), 1.2]] });
    for (const p of [-0.6, 0.6]) k.noise({ color: p < 0 ? 'pink' : 'white2', a: [[0, 0], [0.06, 0.45], [1.2, 0]], filters: [['bandpass', [[0, 800], [1.1, 240]], 0.6]], dest: k.pan(p) });
    k.rubble(0.08, 1.6, 40, 0.5, 380, 2400);
  } },
  // ── Faker ──
  // 奧術脈衝：清亮的短促撥弦加一點氣流
  arc_cast: { dur: 0.42, lv: -18, rev: 0.16, vary: 0.05, pri: 1, build(k) {
    k.osc({ f: [[0, 520], [0.05, 1180], [0.26, 640]], a: [[0, 0], [0.006, 0.7], [0.3, 0]] });
    k.osc({ type: 'triangle', f: [[0, 260], [0.05, 590], [0.2, 300]], a: [[0, 0], [0.006, 0.6], [0.22, 0]] });
    k.noise({ color: 'pink', a: [[0, 0], [0.012, 0.9], [0.16, 0]], filters: [['bandpass', [[0, 3200], [0.14, 900]], 1.1]] });
  } },
  arc_hit: { dur: 0.6, lv: -15, rev: 0.2, vary: 0.05, pri: 2, build(k) {
    k.osc({ f: [[0, 210], [0.07, 74]], a: [[0, 1], [0.2, 0]], dest: k.drive(1.7) });
    k.noise({ a: [[0, 0.9], [0.05, 0]], filters: [['bandpass', [[0, 2600], [0.05, 1100]], 0.8]] });
    k.modal({ f: [1176, 1760, 2637], d: 0.3, g: [0.35, 0.25, 0.14] });
  } },
  // 極限閃現：一聲脆響後迅速上揚
  gold_flash: { dur: 0.7, lv: -14, ch: 2, rev: 0.24, vary: 0.02, pri: 2, build(k) {
    k.noise({ a: [[0, 1.1], [0.02, 0.25], [0.2, 0]], filters: [['bandpass', [[0, 1200], [0.12, 4600]], 0.9]] });
    k.osc({ f: [[0, 130], [0.08, 420], [0.2, 180]], a: [[0, 0.9], [0.24, 0]], dest: k.drive(1.5) });
    for (const [f, t, p] of [[784, 0.02, -0.5], [1175, 0.05, 0.5], [1568, 0.08, 0]]) k.osc({ f, a: [[0, 0], [0.006, 0.3], [0.5, 0]], t, dest: k.pan(p) });
  } },
  // 噓：純粹用噪聲做的氣音，不模仿任何人的聲音
  shh: { dur: 0.95, lv: -13, rev: 0.1, vary: 0, duck: 0.4, pri: 4, build(k) {
    k.noise({ a: [[0, 0], [0.07, 1], [0.45, 0.8], [0.78, 0]], filters: [['bandpass', [[0, 2500], [0.12, 3300], [0.75, 2900]], 1.2]] });
    k.noise({ color: 'white2', a: [[0, 0], [0.09, 0.5], [0.42, 0.4], [0.7, 0]], filters: [['bandpass', 5600, 1]] });
  } },
  // 禁軍之牆：盾牌齊聲落地，低沉地往前推
  guards: { dur: 1.7, lv: -10, ch: 2, rev: 0.26, vary: 0.01, duck: 0.35, pri: 4, build(k) {
    const d = k.drive(2.1);
    k.osc({ f: [[0, 170], [0.1, 60], [1.1, 38]], a: [[0, 0], [0.004, 1.4], [1.3, 0]], dest: d });
    for (let i = 0; i < 5; i++) { const q = k.pan((i - 2) * 0.35), t = i * 0.016; k.modal({ f: [310 + i * 22, 742 + i * 31, 1480 + i * 47], d: 0.55, g: [0.5, 0.34, 0.16], t, dest: q }); k.noise({ a: [[0, 0.8], [0.03, 0]], t, filters: [['bandpass', 1500, 0.9]], dest: q }); }
    for (const p of [-0.6, 0.6]) k.noise({ color: 'pink', offset: p < 0 ? 0.2 : 1, a: [[0, 0], [0.08, 0.9], [0.8, 0.6], [1.5, 0]], filters: [['bandpass', [[0, 260], [0.7, 700], [1.5, 200]], 0.8]], dest: k.pan(p) });
    for (const f of [147, 220.5, 294]) k.osc({ type: 'sawtooth', f, a: [[0, 0], [0.03, 0.16], [1.1, 0]], filters: [['lowpass', [[0, 1800], [1, 400]], 0.8]] });
  } },
  guards_hit: { dur: 1.1, lv: -8, ch: 2, rev: 0.24, vary: 0.02, duck: 0.4, pri: 4, build(k) {
    const d = k.drive(2.6);
    k.osc({ f: [[0, 230], [0.08, 58], [0.6, 34]], a: [[0, 1.5], [0.7, 0]], dest: d });
    k.noise({ a: [[0, 1.2], [0.04, 0.4], [0.24, 0]], filters: [['lowpass', [[0, 5200], [0.2, 500]], 0.9]], dest: d });
    k.modal({ f: [440, 1046, 1568, 2349], d: 0.7, g: [0.5, 0.36, 0.24, 0.14] });
  } },
  // ── 斬擊者／兩面宿儺 ──
  slash_cast: { dur: 0.32, lv: -13, rev: 0.16, vary: 0.06, pri: 2, build(k) {
    k.noise({ a: [[0, 0], [0.015, 1.3], [0.16, 0]], filters: [['bandpass', [[0, 5800], [0.12, 1400]], 1.4]] });
    k.osc({ type: 'sawtooth', f: [[0, 1280], [0.09, 260]], a: [[0, 0.45], [0.11, 0]], filters: [['bandpass', 2400, 1.2]] });
  } },
  slash_hit: { dur: 0.36, lv: -11, rev: 0.18, vary: 0.06, pri: 2, build(k) {
    k.noise({ a: [[0, 1.4], [0.03, 0.4], [0.18, 0]], filters: [['highpass', 1800]] });
    k.osc({ f: [[0, 240], [0.06, 82]], a: [[0, 1.1], [0.16, 0]], dest: k.drive(2.0) });
  } },
  cleave: { dur: 0.42, lv: -9, ch: 2, rev: 0.2, vary: 0.04, pri: 3, build(k) {
    const d = k.drive(2.4);
    k.noise({ a: [[0, 1.5], [0.04, 0.5], [0.22, 0]], filters: [['bandpass', [[0, 6200], [0.14, 1100]], 1.0]], dest: d });
    k.osc({ type: 'sawtooth', f: [[0, 420], [0.08, 92]], a: [[0, 1.0], [0.22, 0]], dest: d });
    k.modal({ f: [980, 1960, 2820], d: 0.24, g: [0.35, 0.25, 0.16] });
  } },
  shrine_open: { dur: 1.9, lv: -8, ch: 2, rev: 0.32, vary: 0.01, duck: 0.45, pri: 5, build(k) {
    const d = k.drive(2.2);
    k.osc({ f: [[0, 110], [0.18, 52], [1.6, 36]], a: [[0, 0], [0.04, 1.5], [1.7, 0]], dest: d });
    k.modal({ f: [185, 370, 554, 932], d: 1.4, g: [0.6, 0.4, 0.28, 0.16] });
    for (const p of [-0.65, 0.65]) k.noise({ color: 'pink', a: [[0, 0], [0.12, 0.9], [1.4, 0]], filters: [['bandpass', [[0, 240], [0.9, 620], [1.6, 180]], 0.7]], dest: k.pan(p) });
  } },
  shrine_cut: { dur: 0.26, lv: -12, rev: 0.14, vary: 0.12, pri: 2, build(k) {
    k.noise({ a: [[0, 1.2], [0.02, 0]], filters: [['bandpass', k.rnd(2800, 5200), 1.6]] });
    k.osc({ type: 'sawtooth', f: [[0, k.rnd(900, 1600)], [0.06, 220]], a: [[0, 0.5], [0.08, 0]] });
  } },
  fuga_charge: { dur: 0.55, lv: -11, rev: 0.22, vary: 0.02, pri: 3, build(k) {
    k.noise({ color: 'pink', a: [[0, 0], [0.15, 0.9], [0.48, 0]], filters: [['bandpass', [[0, 400], [0.35, 2200]], 0.9]] });
    k.osc({ f: [[0, 220], [0.38, 660]], a: [[0, 0], [0.1, 0.6], [0.45, 0]] });
  } },
  fuga_fire: { dur: 0.7, lv: -9, ch: 2, rev: 0.24, vary: 0.02, pri: 4, build(k) {
    const d = k.drive(2.2);
    k.noise({ a: [[0, 1.5], [0.1, 0.7], [0.55, 0]], filters: [['bandpass', [[0, 1600], [0.4, 480]], 0.7]], dest: d });
    k.osc({ f: [[0, 320], [0.14, 78]], a: [[0, 1.2], [0.45, 0]], dest: d });
  } },
  fuga_blast: { dur: 1.5, lv: -6, ch: 2, rev: 0.3, vary: 0.02, duck: 0.5, pri: 5, build(k) {
    const d = k.drive(3.0);
    k.osc({ f: [[0, 180], [0.12, 46], [1.1, 28]], a: [[0, 1.8], [1.3, 0]], dest: d });
    k.noise({ color: 'brown', a: [[0, 1.8], [0.25, 1.1], [1.3, 0]], filters: [['lowpass', [[0, 4800], [0.25, 1100], [1.2, 240]], 0.8]], dest: d });
    k.rubble(0.05, 1.3, 30, 0.5, 360, 2200);
  } },
  // ── 奧術法師／惠惠 ──
  mbolt_cast: { dur: 0.42, lv: -15, rev: 0.16, vary: 0.05, pri: 2, build(k) {
    k.osc({ type: 'triangle', f: [[0, 340], [0.06, 860], [0.28, 320]], a: [[0, 0], [0.015, 0.75], [0.3, 0]] });
    k.noise({ color: 'pink', a: [[0, 0], [0.02, 0.9], [0.22, 0]], filters: [['bandpass', [[0, 1800], [0.2, 620]], 1.2]] });
  } },
  mbolt_hit: { dur: 0.55, lv: -12, rev: 0.18, vary: 0.05, pri: 2, build(k) {
    k.osc({ f: [[0, 210], [0.08, 68]], a: [[0, 1.2], [0.22, 0]], dest: k.drive(1.9) });
    k.noise({ a: [[0, 1.0], [0.05, 0.4], [0.24, 0]], filters: [['lowpass', [[0, 3400], [0.2, 420]]]] });
  } },
  mage_blink: { dur: 0.46, lv: -15, rev: 0.18, vary: 0.04, pri: 2, build(k) {
    k.noise({ color: 'pink', a: [[0, 0], [0.06, 1.0], [0.26, 0]], filters: [['bandpass', [[0, 480], [0.08, 2800], [0.26, 540]], 1.4]] });
    k.modal({ f: [660, 990, 1320], d: 0.25, g: [0.35, 0.24, 0.16] });
  } },
  chant_build: { dur: 1.55, lv: -11, ch: 2, rev: 0.3, vary: 0.01, duck: 0.45, pri: 5, build(k) {
    k.osc({ f: [[0, 92], [1.45, 290]], a: [[0, 0], [0.25, 0.75], [1.42, 1.25], [1.52, 0]], dest: k.drive(1.7) });
    for (const [f, p] of [[220, -0.6], [330, 0.6], [440, 0]]) k.osc({ type: 'triangle', f: [[0, f * 0.75], [1.48, f * 1.5]], a: [[0, 0], [0.4, 0.28], [1.42, 0.42], [1.52, 0]], dest: k.pan(p) });
    k.noise({ color: 'pink', a: [[0, 0], [1.3, 1.1], [1.5, 0]], filters: [['bandpass', [[0, 320], [1.45, 3200]], 1.1]] });
  } },
  chant_break: { dur: 0.45, lv: -12, rev: 0.18, vary: 0.04, pri: 3, build(k) {
    k.osc({ type: 'sawtooth', f: [[0, 620], [0.18, 110]], a: [[0, 0.8], [0.26, 0]], dest: k.drive(1.8) });
    k.noise({ a: [[0, 0.9], [0.06, 0]], filters: [['highpass', 1800]] });
  } },
  explosion: { dur: 2.3, lv: -4, ch: 2, rev: 0.36, vary: 0.02, duck: 0.35, pri: 5, build(k) {
    const d = k.drive(3.4);
    k.osc({ f: [[0, 165], [0.14, 42], [1.6, 24]], a: [[0, 2.2], [1.9, 0]], dest: d });
    k.noise({ color: 'brown', a: [[0, 2.2], [0.4, 1.4], [1.95, 0]], filters: [['lowpass', [[0, 6200], [0.35, 1200], [1.8, 180]], 0.7]], dest: d });
    k.noise({ a: [[0, 1.4], [0.05, 0.4], [0.35, 0]], filters: [['highpass', 1400]], dest: d });
    k.rubble(0.08, 1.9, 44, 0.65, 280, 2400);
  } },
  // ── 鋼鐵戰士 ──
  iron_swing: { dur: 0.42, lv: -17, rev: 0.12, vary: 0.06, pri: 1, build(k) {
    k.noise({ color: 'pink', a: [[0, 0], [0.12, 1], [0.3, 0]], filters: [['bandpass', [[0, 260], [0.13, 980], [0.3, 300]], 1.1]] });
    k.osc({ f: [[0, 90], [0.12, 150], [0.28, 70]], a: [[0, 0], [0.1, 0.5], [0.28, 0]] });
  } },
  iron_hit: { dur: 0.5, lv: -10, rev: 0.16, vary: 0.05, duck: 0.65, pri: 3, build(k) {
    k.osc({ f: [[0, 190], [0.06, 62], [0.3, 40]], a: [[0, 1.3], [0.32, 0]], dest: k.drive(2.2) });
    k.noise({ a: [[0, 1], [0.03, 0.35], [0.16, 0]], filters: [['lowpass', [[0, 3600], [0.14, 500]], 0.9]] });
    k.modal({ f: [410, 733, 1190], d: 0.16, g: [0.35, 0.22, 0.12] });
  } },
  iron_cut: { dur: 0.36, lv: -12, rev: 0.12, vary: 0.07, pri: 2, build(k) {
    k.noise({ a: [[0, 0.9], [0.05, 0.3], [0.16, 0]], filters: [['bandpass', [[0, 3400], [0.14, 1100]], 1]] });
    k.osc({ f: [[0, 230], [0.05, 84]], a: [[0, 0.9], [0.14, 0]], dest: k.drive(1.8) });
    k.modal({ f: [1480, 2210, 3170], d: 0.14, g: [0.2, 0.14, 0.08] });
  } },
  iron_guard: { dur: 0.4, lv: -15, rev: 0.12, vary: 0.04, pri: 2, build(k) {
    k.modal({ f: [310, 522, 845, 1330], d: 0.24, g: [0.5, 0.34, 0.22, 0.12] });
    k.noise({ a: [[0, 0.8], [0.02, 0]], filters: [['bandpass', 1500, 1]] });
    k.osc({ f: [[0, 150], [0.07, 70]], a: [[0, 0.8], [0.14, 0]] });
  } },
  iron_block: { dur: 0.42, lv: -13, rev: 0.12, vary: 0.08, pri: 2, build(k) {
    k.modal({ f: [640, 1065, 1790, 2680], d: 0.2, g: [0.42, 0.3, 0.2, 0.1] });
    k.noise({ a: [[0, 1], [0.012, 0.2], [0.06, 0]], filters: [['bandpass', 2300, 0.9]] });
    k.osc({ f: [[0, 170], [0.05, 80]], a: [[0, 0.7], [0.1, 0]] });
  } },
  iron_ram: { dur: 0.7, lv: -11, rev: 0.16, vary: 0.04, pri: 3, build(k) {
    k.noise({ color: 'brown', a: [[0, 0], [0.05, 1.2], [0.5, 0]], filters: [['bandpass', [[0, 200], [0.1, 760], [0.5, 180]], 0.8]] });
    k.osc({ f: [[0, 64], [0.08, 112], [0.5, 46]], a: [[0, 0], [0.04, 1.1], [0.5, 0]], dest: k.drive(1.9) });
  } },
  iron_clang: { dur: 0.95, lv: -8, ch: 2, rev: 0.22, vary: 0.04, duck: 0.45, pri: 4, build(k) {
    const d = k.drive(2.4);
    k.osc({ f: [[0, 175], [0.08, 52], [0.6, 34]], a: [[0, 1.5], [0.6, 0]], dest: d });
    k.noise({ a: [[0, 1.2], [0.04, 0.4], [0.3, 0]], filters: [['lowpass', [[0, 5200], [0.25, 480]], 0.8]], dest: d });
    k.modal({ f: [262, 431, 706, 1124, 1693], d: 0.42, g: [0.55, 0.42, 0.28, 0.16, 0.09] });
  } },
  iron_quake: { dur: 1.2, lv: -8, ch: 2, rev: 0.22, vary: 0.04, duck: 0.45, pri: 4, build(k) {
    const d = k.drive(2.4);
    k.osc({ f: [[0, 130], [0.1, 44], [0.9, 28]], a: [[0, 1.6], [0.95, 0]], dest: d });
    k.noise({ color: 'brown', a: [[0, 1.5], [0.12, 0.8], [0.9, 0]], filters: [['lowpass', [[0, 2600], [0.2, 700], [0.9, 160]], 0.9]], dest: d });
    k.rubble(0.04, 0.9, 22, 0.5, 320, 1900);
  } },
  iron_roar: { dur: 1.15, lv: -9, ch: 2, rev: 0.26, vary: 0.02, duck: 0.4, pri: 5, build(k) {
    k.modal({ f: [350, 588, 921, 1502], d: 0.3, g: [0.6, 0.42, 0.26, 0.14], t: 0.12 });
    const d = k.drive(2.8);
    for (const [f, p] of [[86, -0.4], [91, 0.4], [129, 0]]) k.osc({ type: 'sawtooth', f: [[0, f * 0.8], [0.28, f * 1.35], [0.95, f * 0.72]], a: [[0, 0], [0.2, 0.55], [0.55, 0.45], [1.0, 0]], filters: [['lowpass', [[0, 420], [0.3, 1350], [1.0, 360]], 2.2]], dest: d });
    k.noise({ color: 'pink', a: [[0, 0], [0.3, 0.9], [0.95, 0]], filters: [['bandpass', [[0, 420], [0.32, 1500], [0.95, 380]], 1.2]], dest: k.pan(0) });
  } },
  collapse_flop: { dur: 0.38, lv: -14, rev: 0.12, vary: 0.06, pri: 2, build(k) {
    k.osc({ f: [[0, 130], [0.08, 52]], a: [[0, 1.1], [0.18, 0]] });
    k.noise({ color: 'brown', a: [[0, 0.9], [0.05, 0.35], [0.16, 0]], filters: [['lowpass', 620]] });
  } },
  // ── 三角初華：失真電吉他掃弦、警示路障、蹲滑、復仇滾木（cos 睦）、昏睡／打醒 ──
  uika_strum_in: { dur: 0.34, lv: -15, rev: 0.16, vary: 0.05, pri: 2, build(k) {
    const d = k.drive(3.0);
    for (const f of [196, 294, 392]) k.osc({ type: 'sawtooth', f, a: [[0, 0], [0.006, 0.36], [0.24, 0]], filters: [['lowpass', [[0, 3200], [0.22, 650]], 1.4]], dest: d });
    k.noise({ a: [[0, 0.7], [0.015, 0]], filters: [['bandpass', 2600, 1.2]] });
  } },
  uika_strum_out: { dur: 0.44, lv: -11, ch: 2, rev: 0.2, vary: 0.04, pri: 3, build(k) {
    const d = k.drive(4.2);
    for (const [f, p] of [[147, -0.35], [220, 0], [294, 0.35], [440, 0.2]]) k.osc({ type: 'sawtooth', f: [[0, f * 1.03], [0.04, f], [0.34, f * 0.98]], a: [[0, 0], [0.004, 0.55], [0.34, 0]], filters: [['bandpass', [[0, 2600], [0.28, 1200]], 0.9]], dest: k.pan(p, d) });
    k.noise({ a: [[0, 1.0], [0.016, 0.2], [0.08, 0]], filters: [['bandpass', 3100, 1.0]] });
  } },
  uika_barrier: { dur: 0.42, lv: -13, rev: 0.16, vary: 0.04, pri: 2, build(k) {
    k.modal({ f: [410, 725, 1180], d: 0.22, g: [0.65, 0.42, 0.22] });
    k.osc({ f: [[0, 145], [0.07, 56]], a: [[0, 1.1], [0.16, 0]] });
    k.noise({ a: [[0, 0.9], [0.04, 0]], filters: [['bandpass', 1400, 1.1]] });
  } },
  uika_barrier_hit: { dur: 0.24, lv: -15, rev: 0.1, vary: 0.08, pri: 2, build(k) {
    k.modal({ f: [560, 980, 1620], d: 0.14, g: [0.45, 0.28, 0.16] });
    k.noise({ a: [[0, 0.8], [0.025, 0]], filters: [['bandpass', 2100, 1.3]] });
  } },
  uika_barrier_break: { dur: 0.65, lv: -11, rev: 0.18, vary: 0.04, pri: 3, build(k) {
    k.modal({ f: [340, 610, 990, 1520], d: 0.28, g: [0.6, 0.4, 0.28, 0.16] });
    k.noise({ color: 'pink', a: [[0, 1.2], [0.06, 0.4], [0.35, 0]], filters: [['bandpass', [[0, 2600], [0.3, 480]], 0.9]] });
    k.rubble(0.03, 0.45, 14, 0.4, 420, 2100);
  } },
  uika_slide: { dur: 0.38, lv: -15, rev: 0.12, vary: 0.05, pri: 2, build(k) {
    k.noise({ color: 'pink', a: [[0, 0], [0.04, 1.0], [0.28, 0]], filters: [['bandpass', [[0, 900], [0.1, 2400], [0.28, 520]], 1.2]] });
    k.osc({ type: 'triangle', f: [[0, 260], [0.24, 520]], a: [[0, 0], [0.05, 0.25], [0.28, 0]] });
  } },
  uika_log_cast: { dur: 0.65, lv: -11, ch: 2, rev: 0.18, vary: 0.04, pri: 3, build(k) {
    k.osc({ f: [[0, 120], [0.18, 58], [0.55, 42]], a: [[0, 0], [0.04, 1.2], [0.55, 0]], dest: k.drive(2.0) });
    k.noise({ color: 'brown', a: [[0, 0], [0.06, 1.1], [0.52, 0]], filters: [['lowpass', [[0, 1100], [0.45, 320]], 1.1]] });
  } },
  uika_log_hit: { dur: 0.55, lv: -9, rev: 0.2, vary: 0.04, duck: 0.5, pri: 4, build(k) {
    const d = k.drive(2.3);
    k.osc({ f: [[0, 175], [0.09, 52]], a: [[0, 1.4], [0.35, 0]], dest: d });
    k.noise({ a: [[0, 1.1], [0.06, 0.3], [0.22, 0]], filters: [['bandpass', 980, 0.8]], dest: d });
    k.modal({ f: [280, 512, 840], d: 0.2, g: [0.5, 0.3, 0.18] });
  } },
  uika_sleep: { dur: 0.9, lv: -15, ch: 2, rev: 0.28, vary: 0.02, pri: 3, build(k) {
    for (const [f, t, p] of [[784, 0, -0.35], [659, 0.12, 0.35], [523, 0.24, 0]]) k.osc({ f, a: [[0, 0], [0.015, 0.55], [0.55, 0]], t, dest: k.pan(p) });
  } },
  uika_wakeup: { dur: 0.52, lv: -10, ch: 2, rev: 0.22, vary: 0.02, pri: 4, build(k) {
    const d = k.drive(2.6);
    for (const [f, p] of [[523, -0.4], [659, 0], [784, 0.4], [1046, 0]]) k.osc({ type: 'triangle', f, a: [[0, 0], [0.005, 0.55], [0.42, 0]], dest: k.pan(p, d) });
    k.noise({ a: [[0, 0.8], [0.018, 0]], filters: [['highpass', 2400]] });
  } },
  // Bin（世一上）：路燈敲擊、大剪刀「咔嚓」、第三下「咚！」、剛背減傷、反擊風暴與太陽升起
  bin_lamp: { dur: 0.34, lv: -13, rev: 0.16, vary: 0.05, pri: 2, build(k) {
    k.noise({ color: 'pink', a: [[0, 0.9], [0.06, 0.25], [0.16, 0]], filters: [['bandpass', [[0, 1200], [0.12, 340]], 0.9]] });
    k.modal({ f: [340, 620, 1080], d: 0.18, g: [0.55, 0.32, 0.16] });
    k.osc({ f: [[0, 185], [0.08, 62]], a: [[0, 1.0], [0.16, 0]], dest: k.drive(1.8) });
  } },
  bin_snip: { dur: 0.22, lv: -12, rev: 0.14, vary: 0.04, pri: 2, build(k) {
    k.noise({ a: [[0, 1.0], [0.012, 0.28], [0.06, 0]], filters: [['highpass', 2800]] });
    k.modal({ f: [1520, 2860, 4420], d: 0.09, g: [0.6, 0.44, 0.28] });
    k.osc({ type: 'triangle', f: [[0, 1080], [0.045, 480]], a: [[0, 0.45], [0.055, 0]] });
  } },
  bin_snip_final: { dur: 0.42, lv: -9, ch: 2, rev: 0.22, vary: 0.03, duck: 0.55, pri: 3, build(k) {
    const d = k.drive(1.8);
    k.noise({ a: [[0, 1.3], [0.015, 0.35], [0.11, 0]], filters: [['highpass', 2500]], dest: d });
    k.modal({ f: [1320, 2640, 3960, 5280], d: [0.24, 0.2, 0.14, 0.1], g: [0.75, 0.55, 0.35, 0.2], dest: d });
    k.osc({ f: [[0, 320], [0.06, 98]], a: [[0, 0.9], [0.14, 0]] });
  } },
  bin_bonk: { dur: 0.62, lv: -8, ch: 2, rev: 0.24, vary: 0.02, duck: 0.45, pri: 4, build(k) {
    // 清脆厚重的 Jax 路燈第三下「咚！」
    const d = k.drive(2.5);
    k.osc({ f: [[0, 265], [0.06, 98], [0.42, 62]], a: [[0, 1.5], [0.5, 0]], dest: d });
    k.modal({ f: [392, 784, 1188, 1980], d: [0.36, 0.28, 0.18, 0.12], g: [0.9, 0.55, 0.38, 0.2], dest: d });
    k.noise({ a: [[0, 1.1], [0.02, 0.25], [0.1, 0]], filters: [['bandpass', 1800, 0.9]] });
  } },
  bin_bristle: { dur: 0.28, lv: -14, rev: 0.12, vary: 0.06, pri: 2, build(k) {
    k.modal({ f: [620, 1080, 1740], d: 0.16, g: [0.5, 0.35, 0.2] });
    k.osc({ f: [[0, 140], [0.06, 68]], a: [[0, 0.85], [0.12, 0]] });
  } },
  bin_spin: { dur: 1.08, lv: -12, ch: 2, rev: 0.18, vary: 0.02, pri: 3, build(k) {
    // 頭頂高速直升機旋轉路燈「呼—呼—呼—呼」
    for (let i = 0; i < 8; i++) k.noise({ color: 'pink', a: [[0, 0], [0.032, 0.85], [0.11, 0]], t: i * 0.13, filters: [['bandpass', [[0, 520], [0.065, 2200]], 1.5]], dest: k.pan(i % 2 ? 0.65 : -0.65) });
    k.osc({ type: 'triangle', f: [[0, 175], [1.0, 360]], a: [[0, 0], [0.1, 0.42], [0.96, 0]] });
  } },
  bin_deflect: { dur: 0.26, lv: -13, rev: 0.14, vary: 0.08, pri: 3, build(k) {
    k.modal({ f: [1580, 2490, 3840], d: 0.14, g: [0.65, 0.42, 0.22] });
    k.noise({ a: [[0, 0.8], [0.014, 0]], filters: [['highpass', 3000]] });
  } },
  bin_counter: { dur: 0.56, lv: -9, ch: 2, rev: 0.24, vary: 0.03, duck: 0.45, pri: 4, build(k) {
    const d = k.drive(2.4);
    k.osc({ f: [[0, 220], [0.08, 66], [0.42, 42]], a: [[0, 1.4], [0.48, 0]], dest: d });
    k.modal({ f: [440, 880, 1340], d: 0.26, g: [0.7, 0.45, 0.25], dest: d });
    k.noise({ color: 'pink', a: [[0, 1.1], [0.08, 0.3], [0.3, 0]], filters: [['bandpass', 1100, 0.9]] });
  } },
  bin_sun: { dur: 1.15, lv: -8, ch: 2, rev: 0.32, vary: 0.01, duck: 0.35, pri: 4, build(k) {
    // 高亢日光嗡鳴＋金屬重斬
    const d = k.drive(2.2);
    for (const [f, p] of [[293.66, -0.5], [440, 0], [587.33, 0.5], [880, 0]]) k.osc({ type: 'sawtooth', f: [[0, f * 0.82], [0.16, f], [0.95, f * 1.04]], a: [[0, 0], [0.08, 0.34], [0.72, 0.26], [1.1, 0]], filters: [['lowpass', [[0, 1400], [0.22, 4200], [1.0, 1800]], 1.2]], dest: k.pan(p, d) });
    for (let i = 0; i < 3; i++) k.noise({ color: 'pink', a: [[0, 0], [0.04, 0.9], [0.18, 0]], t: 0.1 + i * 0.18, filters: [['bandpass', 2200, 1.1]] });
    k.modal({ f: [523, 1046, 1568], d: 0.42, g: [0.6, 0.38, 0.22], t: 0.06 });
  } },
  // 初音未來：甩蔥、清脆電子節拍命中、音階衝刺、四連節奏加速、超高速電子音浪
  miku_throw: { dur: 0.22, lv: -13, rev: 0.12, vary: 0.06, pri: 2, build(k) {
    k.noise({ color: 'pink', a: [[0, 0.75], [0.05, 0.2], [0.12, 0]], filters: [['bandpass', [[0, 900], [0.11, 2600]], 1.2]] });
    k.osc({ type: 'triangle', f: [[0, 587], [0.06, 880]], a: [[0, 0.42], [0.12, 0]] });
  } },
  miku_leek_hit: { dur: 0.24, lv: -11, rev: 0.14, vary: 0.04, pri: 3, build(k) {
    // 清脆電子節拍叮響
    k.osc({ type: 'triangle', f: [[0, 1046.5], [0.05, 1318.5]], a: [[0, 0], [0.004, 0.7], [0.18, 0]] });
    k.osc({ type: 'sine', f: 1568, a: [[0, 0], [0.006, 0.4], [0.14, 0]], t: 0.025 });
    k.noise({ a: [[0, 0.7], [0.015, 0]], filters: [['highpass', 3200]] });
  } },
  miku_dash: { dur: 0.34, lv: -12, rev: 0.16, vary: 0.04, pri: 3, build(k) {
    k.noise({ color: 'pink', a: [[0, 0.8], [0.08, 0.3], [0.24, 0]], filters: [['bandpass', [[0, 650], [0.18, 3400]], 1.3]] });
    [[523.25, 0], [659.25, 0.04], [783.99, 0.08], [1046.5, 0.12]].forEach(([f, t]) =>
      k.osc({ type: 'triangle', f, a: [[0, 0], [0.008, 0.42], [0.14, 0]], t })
    );
  } },
  miku_rhythm: { dur: 0.52, lv: -10, rev: 0.22, vary: 0.02, pri: 3, build(k) {
    [[523.25, -0.35], [659.25, -0.1], [783.99, 0.15], [1046.5, 0.35]].forEach(([f, p], i) =>
      k.osc({ type: 'triangle', f, a: [[0, 0], [0.01, 0.5], [0.36, 0]], t: i * 0.035, dest: k.pan(p) })
    );
  } },
  miku_sonic_start: { dur: 1.45, lv: -9, ch: 2, rev: 0.28, vary: 0.01, duck: 0.35, pri: 4, build(k) {
    const d = k.drive(1.9);
    for (const [f, p] of [[523.25, -0.5], [783.99, 0], [1046.5, 0.5]]) {
      k.osc({ type: 'sawtooth', f: [[0, f * 0.5], [0.12, f], [1.2, f * 1.02]], a: [[0, 0], [0.08, 0.3], [1.1, 0.22], [1.4, 0]], filters: [['bandpass', [[0, 1200], [0.18, 3600], [1.3, 2400]], 1.4]], dest: k.pan(p, d) });
    }
    k.noise({ color: 'pink', a: [[0, 0], [0.1, 0.5], [1.2, 0.32], [1.4, 0]], filters: [['highpass', 2200]] });
  } },
  miku_sonic_tick: { dur: 0.14, lv: -16, rev: 0.08, vary: 0.06, pri: 2, build(k) {
    k.osc({ type: 'square', f: [[0, 1396], [0.06, 987]], a: [[0, 0.25], [0.1, 0]], filters: [['bandpass', 2600, 1.5]] });
  } },
  dome_lift: { dur: 0.56, lv: -9, rev: 0.22, vary: 0.04, pri: 3, build(k) {
    // 舞台彈射升降台：氣壓低頻衝擊＋上升青金合成音
    k.osc({ f: [[0, 165], [0.08, 62], [0.34, 46]], a: [[0, 1.2], [0.34, 0]] });
    k.noise({ color: 'pink', a: [[0, 0], [0.04, 0.9], [0.32, 0]], filters: [['bandpass', [[0, 420], [0.3, 3200]], 1.2]] });
    [[392, 0], [523.25, 0.045], [659.25, 0.09], [1046.5, 0.14]].forEach(([f, t]) =>
      k.osc({ type: 'triangle', f, a: [[0, 0], [0.01, 0.42], [0.22, 0]], t })
    );
  } },
};

// 大狙：超音速裂響 → 爆風 → 低頻身體 → 遺跡間的回聲
export function sniper(k, w) {
  const d = k.drive(2.6);
  k.noise({ a: [[0, 1.6], [0.014, 0]], filters: [['highpass', 1500]] });
  k.osc({ type: 'square', f: [[0, 2800], [0.012, 240]], a: [[0, 0.9], [0.014, 0]] });
  k.noise({ a: [[0, 1.4], [0.09, 0.4], [0.3 * w, 0]], filters: [['lowpass', [[0, 9500], [0.09, 2400], [0.3, 420]], 0.8]], dest: d });
  k.osc({ f: [[0, 235], [0.07, 74], [0.35, 41]], a: [[0, 1.5], [0.45 * w, 0]], dest: d });
  k.osc({ type: 'triangle', f: [[0, 120], [0.18, 46]], a: [[0, 0.9], [0.32, 0]], dest: d });
  k.modal({ f: [1730, 2640, 4130], d: 0.12, g: [0.3, 0.2, 0.12], t: 0.004 });
  for (const p of [-0.8, 0.8]) {
    const c = p < 0 ? 'white' : 'white2', q = k.pan(p);
    k.noise({ color: c, a: [[0, 0], [0.03, 0.5], [1.55 * w, 0]], filters: [['bandpass', [[0, 1300], [1.5, 260]], 0.5]], dest: q });
    for (const [t, g] of p < 0 ? [[0.12, 0.7], [0.29, 0.4], [0.52, 0.2]] : [[0.17, 0.6], [0.38, 0.32], [0.64, 0.16]]) k.noise({ color: c, a: [[0, 0], [0.006, g], [0.16, 0]], t, filters: [['bandpass', 760, 0.7]], dest: q });
  }
}
