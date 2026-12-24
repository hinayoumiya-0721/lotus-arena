// 音效配方：奶蛙、康神與共用
import { sniper } from './sounds-extra.js';
import { pluckData } from './synth.js';

// ============================================================ 音效配方
// dur 秒數、lv 目標響度（100ms 視窗最大 RMS，dBFS）、ch 聲道、rev 殘響量、vary 隨機音高幅度、duck 壓低音樂、pri 優先度
export const SOUNDS = {
  ui_hover: { dur: 0.09, lv: -33, rev: 0, vary: 0.01, build(k) { k.modal({ f: [1480, 2960], d: 0.045, g: [1, 0.3] }); } },
  ui_click: { dur: 0.2, lv: -25, rev: 0.05, vary: 0.01, build(k) {
    k.modal({ f: [784, 1590, 2710], d: 0.12, g: [1, 0.45, 0.2] });
    k.noise({ a: [[0, 0.5], [0.008, 0]], filters: [['highpass', 2500]] });
  } },
  count: { dur: 0.7, lv: -18, rev: 0.25, vary: 0, build(k) {
    k.modal({ f: [587, 1180, 1772, 2890], d: 0.5, g: [1, 0.4, 0.22, 0.1] });
    k.osc({ f: [[0, 190], [0.08, 95]], a: [[0, 0.9], [0.22, 0]] });
    k.noise({ a: [[0, 0.4], [0.015, 0]], filters: [['bandpass', 1800, 1]] });
  } },
  go: { dur: 2.2, lv: -12, ch: 2, rev: 0.3, vary: 0, duck: 0.6, build(k) {
    k.modal({ f: [147, 221, 297, 443, 591, 803, 1117, 1490], d: 2, g: [0.8, 0.5, 0.6, 0.5, 0.45, 0.3, 0.2, 0.12], gain: 0.5 });
    for (const [f, t] of [[587, 0], [881, 0.0], [1175, 0.06]]) k.osc({ type: 'sawtooth', f: [[0, f * 0.985], [0.05, f]], a: [[0, 0], [0.012, 0.22], [0.7, 0]], t, filters: [['lowpass', [[0, 5200], [0.6, 900]], 1]] });
    k.osc({ f: [[0, 170], [0.14, 58]], a: [[0, 1], [0.5, 0]] });
    for (const p of [-0.7, 0.7]) k.noise({ color: p < 0 ? 'white' : 'white2', a: [[0, 0.35], [0.9, 0]], filters: [['highpass', 5200]], dest: k.pan(p) });
  } },
  step_n: { dur: 0.32, lv: -25, rev: 0.12, vary: 0.09, build(k) {
    k.osc({ f: [[0, 112], [0.1, 50]], a: [[0, 0], [0.004, 1], [0.17, 0]] });
    k.noise({ color: 'brown', a: [[0, 0.8], [0.1, 0]], filters: [['lowpass', [[0, 620], [0.1, 170]]]] });
    // 蹼足離地的黏答答聲
    k.noise({ a: [[0, 0], [0.03, 0.5], [0.13, 0]], t: 0.06, filters: [['bandpass', [[0, 320], [0.07, 1050], [0.13, 480]], 5]] });
    k.osc({ f: [[0, 210], [0.07, 430]], a: [[0, 0], [0.02, 0.16], [0.08, 0]], t: 0.08 });
  } },
  step_k: { dur: 0.16, lv: -30, rev: 0.1, vary: 0.08, build(k) {
    k.noise({ a: [[0, 0.9], [0.022, 0]], filters: [['bandpass', 2700, 0.8]] });
    k.noise({ a: [[0, 0], [0.012, 0.35], [0.06, 0]], t: 0.018, filters: [['highpass', 3800]] });
    k.osc({ f: [[0, 215], [0.05, 95]], a: [[0, 0.8], [0.06, 0]] });
  } },
  jump: { dur: 0.42, lv: -23, rev: 0.12, vary: 0.05, build(k) {
    k.noise({ color: 'pink', a: [[0, 0], [0.07, 1], [0.34, 0]], filters: [['bandpass', [[0, 380], [0.2, 1700], [0.34, 900]], 1.1]] });
    k.osc({ type: 'triangle', f: [[0, 170], [0.2, 430]], a: [[0, 0], [0.02, 0.5], [0.28, 0]], vib: { f: 24, depth: 12 } });
    k.osc({ f: [[0, 120], [0.05, 70]], a: [[0, 0.6], [0.08, 0]] });
  } },
  land: { dur: 0.42, lv: -20, rev: 0.18, vary: 0.07, build(k) {
    k.osc({ f: [[0, 135], [0.13, 46]], a: [[0, 0], [0.003, 1], [0.26, 0]] });
    k.noise({ color: 'pink', a: [[0, 1], [0.2, 0]], filters: [['lowpass', [[0, 1500], [0.18, 220]]]] });
    k.noise({ a: [[0, 0.22], [0.09, 0]], t: 0.01, filters: [['highpass', 2600]] });
  } },
  charge: { dur: 1.0, lv: -16, rev: 0.12, vary: 0.03, pri: 1, build(k) {
    const am = k.gain(0.65, k.drive(2));
    const lfo = k.o.createOscillator(), lg = k.gain(0.35, am.gain);
    k.sweep(lfo.frequency, [[0, 11], [0.85, 34]], 0); lfo.connect(lg); lfo.start(0); lfo.stop(1);
    const env = [[0, 0], [0.1, 0.45], [0.82, 1], [0.97, 0]];
    k.osc({ type: 'sawtooth', f: [[0, 44], [0.85, 132]], a: env, filters: [['lowpass', [[0, 210], [0.85, 1300]], 4]], dest: am });
    k.osc({ f: [[0, 48], [0.85, 104]], a: env, dest: am });
    k.noise({ color: 'pink', a: [[0, 0], [0.82, 0.9], [0.97, 0]], filters: [['bandpass', [[0, 260], [0.85, 1900]], 1.4]] });
    for (let i = 0; i < 13; i++) { const f = k.rnd(150, 380) * (1 + i * 0.06); k.osc({ f: [[0, f], [0.05, f * 1.9]], a: [[0, 0], [0.012, 0.32], [0.055, 0]], t: 0.04 + i * 0.062 + k.rnd(0, 0.03) }); }
  } },
  belly_hit: { dur: 1.0, lv: -10, ch: 2, rev: 0.22, vary: 0.04, duck: 0.45, pri: 3, build(k) {
    const d = k.drive(1.8);
    k.noise({ a: [[0, 1], [0.04, 0]], filters: [['bandpass', 1250, 0.6]] });
    k.noise({ a: [[0, 0.5], [0.012, 0]], filters: [['highpass', 3000]] });
    k.osc({ f: [[0, 230], [0.11, 64], [0.4, 52]], a: [[0, 1.3], [0.5, 0]], dest: d });
    k.osc({ type: 'triangle', f: [[0, 360], [0.08, 128]], a: [[0, 0.5], [0.2, 0]], dest: d });
    // 果凍彈簧：頻率大幅抖動並逐漸平息
    for (const p of [-0.35, 0.35]) k.osc({ type: 'triangle', f: [[0, 128], [0.12, 205 + p * 12], [0.9, 150]], a: [[0, 0], [0.05, 0.5], [0.9, 0]], t: 0.02, vib: { f: [[0, 21], [0.85, 8]], depth: [[0, 95], [0.85, 5]] }, filters: [['peaking', 520, 1.5]], dest: k.pan(p) });
    k.osc({ f: [[0, 420], [0.09, 760], [0.3, 380]], a: [[0, 0], [0.03, 0.2], [0.32, 0]], t: 0.05, vib: { f: 17, depth: 120 } });
  } },
  slam_up: { dur: 0.7, lv: -18, rev: 0.15, vary: 0.03, build(k) {
    k.osc({ f: [[0, 150], [0.08, 58]], a: [[0, 1], [0.16, 0]] });
    k.osc({ type: 'triangle', f: [[0, 105], [0.5, 470]], a: [[0, 0], [0.05, 0.6], [0.55, 0]], vib: { f: [[0, 13], [0.5, 24]], depth: 34 } });
    k.noise({ color: 'pink', a: [[0, 0], [0.16, 1], [0.62, 0]], filters: [['bandpass', [[0, 260], [0.5, 2500]], 0.9]] });
  } },
  slam_land: { dur: 2.3, lv: -8, ch: 2, rev: 0.3, vary: 0.03, duck: 0.3, pri: 3, build(k) {
    const d = k.drive(2.2);
    k.osc({ f: [[0, 98], [0.1, 52], [0.9, 29]], a: [[0, 0], [0.004, 1.2], [1.2, 0]], dest: d });
    k.osc({ f: [[0, 210], [0.1, 62]], a: [[0, 1], [0.32, 0]], dest: d });
    for (const p of [-0.6, 0.6]) {
      const c = p < 0 ? 'white' : 'white2', q = k.pan(p);
      k.noise({ color: c, a: [[0, 0.9], [0.4, 0]], filters: [['lowpass', [[0, 7000], [0.06, 1800], [0.4, 240]]]], dest: q });
      k.noise({ color: c, a: [[0, 0], [0.05, 0.5], [1.7, 0]], filters: [['bandpass', [[0, 420], [1.6, 140]], 0.6]], dest: q });
    }
    k.noise({ color: 'brown', a: [[0, 1], [1.8, 0]], filters: [['lowpass', 150]] });
    k.noise({ a: [[0, 0.8], [0.02, 0]], filters: [['bandpass', 2400, 0.7]] });
    k.rubble(0.1, 1.9, 34, 0.42);
  } },
  scope: { dur: 0.3, lv: -24, rev: 0.05, vary: 0.02, build(k) {
    k.noise({ a: [[0, 0.8], [0.006, 0]], filters: [['highpass', 3500]] });
    k.modal({ f: [2350, 3720, 5480], d: 0.05, g: [0.6, 0.4, 0.2] });
    k.noise({ a: [[0, 0.7], [0.008, 0]], t: 0.075, filters: [['bandpass', 2600, 1]] });
    k.modal({ f: [1480, 2210, 3950], d: 0.07, g: [0.7, 0.35, 0.2], t: 0.075 });
    k.osc({ f: [[0, 1250], [0.12, 2300]], a: [[0, 0], [0.02, 0.14], [0.17, 0]], t: 0.08 });
  } },
  // 循環素材：所有頻率都是整數 Hz，多算一秒取後段，接縫完全連續
  laser_charge: { dur: 1, loop: true, lv: -22, rev: 0.04, vary: 0, pri: 2, build(k) {
    const am = k.gain(0.72), l = k.o.createOscillator(), lg = k.gain(0.28, am.gain);
    l.frequency.value = 16; l.connect(lg); l.start(0);
    const hold = (v) => [[0, v], [3, v * 0.999]];
    const lp = k.filter('lowpass', 2600, 2, 0, am);
    k.osc({ type: 'sawtooth', f: 330, a: hold(0.4), dest: lp });
    k.osc({ type: 'sawtooth', f: 333, a: hold(0.4), dest: lp });
    k.osc({ f: 990, a: hold(0.3), dest: am, vib: { f: 8, depth: 14 } });
    k.osc({ f: 1980, a: hold(0.1), dest: am });
    k.osc({ type: 'triangle', f: 110, a: hold(0.4) });
  } },
  shot: { dur: 1.9, lv: -8, ch: 2, rev: 0.35, vary: 0.025, duck: 0.4, pri: 3, build(k) { sniper(k, 1); } },
  shot_buffed: { dur: 2.5, lv: -6.5, ch: 2, rev: 0.4, vary: 0.02, duck: 0.25, pri: 4, build(k) {
    sniper(k, 1.25);
    k.osc({ f: [[0, 130], [0.12, 60], [1.0, 27]], a: [[0, 0], [0.01, 1.1], [1.3, 0]], dest: k.drive(2) });
    k.osc({ type: 'sawtooth', f: [[0, 4200], [0.24, 190]], a: [[0, 0.5], [0.26, 0]], filters: [['lowpass', 5200]] });
    k.osc({ type: 'square', f: [[0, 2100], [0.3, 95]], a: [[0, 0.22], [0.3, 0]], filters: [['lowpass', 3000]] });
    [587, 881, 1175, 1762, 2349].forEach((f, i) => k.osc({ f, a: [[0, 0], [0.03, 0.2 / (1 + i * 0.3)], [1.9, 0]], t: 0.05 + i * 0.03, vib: { f: 6 + i, depth: 5 }, dest: k.pan(i % 2 ? 0.6 : -0.6) }));
  } },
  pistol: { dur: 0.5, lv: -13, rev: 0.22, vary: 0.05, pri: 2, build(k) {
    k.noise({ a: [[0, 1], [0.05, 0.25], [0.16, 0]], filters: [['bandpass', [[0, 2600], [0.12, 900]], 0.7]], dest: k.drive(2) });
    k.noise({ a: [[0, 0.8], [0.012, 0]], filters: [['highpass', 4200]] });
    k.osc({ f: [[0, 330], [0.05, 95], [0.14, 55]], a: [[0, 1], [0.15, 0]] });
    k.modal({ f: [2100, 3300, 4700], d: 0.05, g: [0.3, 0.2, 0.1], t: 0.07 });
  } },
  swap: { dur: 0.36, lv: -24, rev: 0.06, vary: 0.03, build(k) {
    k.noise({ color: 'pink', a: [[0, 0], [0.05, 0.6], [0.15, 0]], filters: [['bandpass', [[0, 900], [0.14, 2300]], 1]] });
    k.modal({ f: [1250, 1980, 3120], d: 0.07, g: [0.8, 0.5, 0.25], t: 0.2 });
    k.noise({ a: [[0, 0.8], [0.01, 0]], t: 0.2, filters: [['bandpass', 2700, 0.9]] });
  } },
  reload: { dur: 1.35, lv: -21, rev: 0.08, vary: 0.02, build(k) {
    const click = (t, f, g) => { k.modal({ f: [f, f * 1.6, f * 2.5], d: 0.07, g: [0.8, 0.5, 0.25], t, gain: g }); k.noise({ a: [[0, g], [0.012, 0]], t, filters: [['bandpass', 2600, 0.8]] }); };
    click(0.14, 1450, 0.6); k.noise({ color: 'pink', a: [[0, 0], [0.06, 0.35], [0.16, 0]], t: 0.18, filters: [['bandpass', 1300, 1]] });
    click(0.98, 980, 1); k.osc({ f: [[0, 240], [0.03, 120]], a: [[0, 0.6], [0.05, 0]], t: 0.98 }); click(1.12, 1700, 0.7); click(1.19, 1220, 0.9);
  } },
  throw: { dur: 0.36, lv: -23, rev: 0.06, vary: 0.05, build(k) {
    k.modal({ f: [3300, 5100], d: 0.09, g: [0.5, 0.3] });
    k.noise({ color: 'pink', a: [[0, 0], [0.09, 1], [0.24, 0]], t: 0.1, filters: [['bandpass', [[0, 500], [0.1, 1900], [0.22, 800]], 1.2]] });
  } },
  bounce: { dur: 0.22, lv: -23, rev: 0.15, vary: 0.1, build(k) {
    k.modal({ f: [1830, 2960, 4420], d: 0.09, g: [0.8, 0.5, 0.3] });
    k.osc({ f: [[0, 300], [0.03, 140]], a: [[0, 0.5], [0.05, 0]] });
  } },
  flashbang: { dur: 1.6, lv: -9, ch: 2, rev: 0.35, vary: 0.02, duck: 0.35, pri: 3, build(k) {
    k.noise({ a: [[0, 1], [0.08, 0.4], [0.5, 0]], filters: [['lowpass', [[0, 9000], [0.4, 700]]]], dest: k.drive(2) });
    k.osc({ f: [[0, 210], [0.1, 58], [0.5, 34]], a: [[0, 1], [0.5, 0]] });
    for (const p of [-0.7, 0.7]) k.noise({ color: p < 0 ? 'white' : 'white2', a: [[0, 0.7], [0.03, 0.2], [0.9, 0]], filters: [['highpass', 3200]], dest: k.pan(p) });
  } },
  ringing: { dur: 2.4, lv: -27, rev: 0, vary: 0, duck: 0.45, pri: 3, build(k) {
    k.osc({ f: 3520, a: [[0, 0], [0.05, 0.5], [0.8, 0.35], [2.3, 0]] }); k.osc({ f: 3543, a: [[0, 0], [0.05, 0.3], [2.1, 0]] });
  } },
  headshot: { dur: 0.42, lv: -15, rev: 0.12, vary: 0.02, pri: 3, build(k) {
    k.modal({ f: [1760, 2640, 3960, 5280], d: 0.26, g: [1, 0.7, 0.4, 0.25] });
    k.noise({ a: [[0, 0.8], [0.014, 0]], filters: [['highpass', 3000]] });
  } },
  bolt: { dur: 0.62, lv: -21, rev: 0.12, vary: 0.02, build(k) {
    const clack = (t, f, g) => { k.modal({ f: [f, f * 1.52, f * 2.24, f * 3.31], d: 0.08, g: [0.8, 0.6, 0.45, 0.25], t, gain: g }); k.noise({ a: [[0, g], [0.014, 0]], t, filters: [['bandpass', 2900, 0.8]] }); k.osc({ f: [[0, 260], [0.03, 130]], a: [[0, g * 0.7], [0.045, 0]], t }); };
    clack(0, 1320, 0.7);
    k.noise({ a: [[0, 0], [0.05, 0.22], [0.1, 0]], t: 0.05, filters: [['bandpass', [[0, 2400], [0.1, 4200]], 1.5]] });
    clack(0.15, 1010, 0.8);
    k.noise({ a: [[0, 0], [0.05, 0.22], [0.09, 0]], t: 0.24, filters: [['bandpass', [[0, 4200], [0.09, 2200]], 1.5]] });
    clack(0.34, 860, 1);
    clack(0.41, 1690, 0.45);
  } },
  dash: { dur: 0.42, lv: -17, ch: 2, rev: 0.15, vary: 0.04, pri: 1, build(k) {
    for (const p of [-0.6, 0.6]) k.noise({ color: p < 0 ? 'white' : 'white2', a: [[0, 0], [0.05, 1], [0.36, 0]], filters: [['bandpass', [[0, 700], [0.09, 5600], [0.36, 1300]], 1.1]], dest: k.pan(p) });
    k.osc({ f: [[0, 480], [0.08, 2200], [0.3, 900]], a: [[0, 0], [0.03, 0.22], [0.28, 0]] });
    k.noise({ a: [[0, 0.6], [0.015, 0]], filters: [['highpass', 4500]] });
    k.osc({ f: [[0, 170], [0.07, 70]], a: [[0, 0.6], [0.1, 0]] });
  } },
  gesture: { dur: 1.7, lv: -14, ch: 2, rev: 0.4, vary: 0, duck: 0.55, pri: 2, build(k) {
    const sting = (f, t, len, g) => {
      k.modal({ f: [f, f * 2.003, f * 3.01, f * 4.17], d: len, g: [1, 0.5, 0.28, 0.14], t, gain: g });
      for (const p of [-0.5, 0.5]) k.osc({ type: 'sawtooth', f: f * (1 + p * 0.008), a: [[0, 0], [0.006, g * 0.4], [len * 0.6, 0]], t, filters: [['lowpass', [[0, 7500], [len * 0.5, 1100]], 1.2]], dest: k.pan(p) });
    };
    sting(659.3, 0, 0.35, 0.55); sting(987.8, 0, 0.35, 0.4);
    sting(987.8, 0.14, 1.1, 0.6); sting(1318.5, 0.14, 1.2, 0.55); sting(1661.2, 0.14, 1.1, 0.35);
    k.osc({ f: [[0, 220], [0.12, 82]], a: [[0, 0.8], [0.25, 0]], t: 0.14 });
    const S = [2637, 3322, 3951, 4978, 5274, 6645];
    for (let i = 0; i < 16; i++) k.osc({ f: S[Math.floor(k.R() * S.length)], a: [[0, 0], [0.004, 0.14 * (1 - i / 22)], [0.13, 0]], t: 0.2 + i * 0.055 + k.rnd(0, 0.03), dest: k.pan(k.rnd(-0.9, 0.9)) });
    k.noise({ a: [[0, 0], [0.12, 0.16], [0.7, 0]], t: 0.1, filters: [['highpass', 7000]] });
  } },
  hit_n: { dur: 0.45, lv: -14, rev: 0.15, vary: 0.08, pri: 2, build(k) {
    k.noise({ a: [[0, 0.7], [0.03, 0]], filters: [['bandpass', 1000, 0.8]] });
    k.osc({ f: [[0, 160], [0.1, 66]], a: [[0, 1], [0.2, 0]] });
    // 「呱嗚」：鋸齒聲帶加兩個移動的共振峰
    const v = [[0, 0], [0.02, 1], [0.12, 0.8], [0.36, 0]], f = [[0, 165], [0.05, 235], [0.36, 112]];
    k.osc({ type: 'sawtooth', f, a: v, t: 0.015, filters: [['bandpass', [[0, 420], [0.07, 820], [0.34, 380]], 4]], vib: { f: 27, depth: 16 } });
    k.osc({ type: 'sawtooth', f, a: [[0, 0], [0.02, 0.6], [0.3, 0]], t: 0.015, filters: [['bandpass', [[0, 900], [0.07, 1500], [0.34, 760]], 6]], vib: { f: 27, depth: 16 } });
  } },
  hit_k: { dur: 0.36, lv: -14, rev: 0.15, vary: 0.06, pri: 2, build(k) {
    k.noise({ a: [[0, 1], [0.035, 0]], filters: [['bandpass', 1900, 0.6]] });
    k.osc({ f: [[0, 220], [0.08, 72]], a: [[0, 1.1], [0.17, 0]], dest: k.drive(1.6) });
    k.modal({ f: [3150, 4720, 6100], d: 0.06, g: [0.22, 0.16, 0.08], t: 0.008 });
    const f = [[0, 190], [0.16, 128]];
    k.osc({ type: 'sawtooth', f, a: [[0, 0], [0.012, 0.8], [0.2, 0]], t: 0.02, filters: [['bandpass', [[0, 780], [0.18, 540]], 4]] });
    k.osc({ type: 'sawtooth', f, a: [[0, 0], [0.012, 0.4], [0.16, 0]], t: 0.02, filters: [['bandpass', 1350, 5]] });
  } },
  // 磨動約 3.1 秒，石門在 3.2 秒停止時剛好聽到落定的悶響，尾音再延續半秒
  door: { dur: 3.75, lv: -15, ch: 2, rev: 0.3, vary: 0.01, pri: 2, build(k) {
    const stick = k.gain(0), slow = k.gain(0);
    k.jitter(stick.gain, 3.3, 11, 0.12, 1); k.jitter(slow.gain, 3.3, 4, 0.5, 1);
    const E = (v) => [[0, 0], [0.25, v * 0.55], [1.3, v], [2.6, v * 0.8], [3.12, v * 0.25], [3.17, 0]];
    for (const p of [-0.45, 0.45]) {
      const q = k.pan(p, stick);
      k.noise({ color: p < 0 ? 'pink' : 'white2', a: E(p < 0 ? 1 : 0.3), filters: [['bandpass', [[0, 300], [1.4, 520], [3.1, 280]], 1.1]], dest: q });
      k.noise({ color: 'white', a: E(0.5), filters: [['bandpass', p < 0 ? 760 : 1130, 14]], dest: q });
    }
    k.noise({ color: 'brown', a: E(1.3), filters: [['lowpass', 170]], dest: slow });
    k.osc({ type: 'triangle', f: [[0, 34], [1.4, 47], [3.1, 33]], a: E(0.55), dest: slow });
    k.osc({ f: [[0, 95], [0.1, 52]], a: [[0, 0.9], [0.25, 0]] });
    k.noise({ color: 'pink', a: [[0, 0.7], [0.08, 0]], filters: [['lowpass', 900]] });
    k.rubble(0.2, 3.0, 26, 0.16, 600, 2400);
    const d = k.drive(1.8);
    k.osc({ f: [[0, 105], [0.12, 40]], a: [[0, 0], [0.004, 1.7], [0.5, 0]], t: 3.13, dest: d });
    k.noise({ color: 'pink', a: [[0, 1.5], [0.2, 0]], t: 3.13, filters: [['lowpass', [[0, 1600], [0.2, 180]]]] });
    k.rubble(3.18, 3.65, 9, 0.28);
  } },
  fall: { dur: 2.1, lv: -16, ch: 2, rev: 0.35, vary: 0.02, duck: 0.5, pri: 3, build(k) {
    k.osc({ f: [[0, 1650], [1.35, 210]], a: [[0, 0], [0.05, 0.6], [1.0, 0.35], [1.4, 0]], vib: { f: 9, depth: [[0, 45], [1.35, 12]] } });
    for (const p of [-0.6, 0.6]) k.noise({ color: p < 0 ? 'white' : 'white2', a: [[0, 0], [0.5, 0.6], [1.45, 0]], filters: [['bandpass', [[0, 1500], [1.4, 360]], 1.4]], dest: k.pan(p) });
    k.noise({ color: 'pink', a: [[0, 0], [0.03, 1.6], [0.6, 0]], t: 1.4, filters: [['lowpass', [[0, 1100], [0.5, 150]]]] });
    k.osc({ f: [[0, 90], [0.2, 42]], a: [[0, 0], [0.01, 0.9], [0.45, 0]], t: 1.4 });
  } },
  low_hp: { dur: 1.0, lv: -19, rev: 0.05, vary: 0, build(k) {
    for (const [t, g] of [[0, 1], [0.21, 0.72]]) { k.osc({ f: [[0, 88], [0.09, 44]], a: [[0, 0], [0.008, g], [0.2, 0]], t }); k.osc({ type: 'triangle', f: [[0, 170], [0.05, 80]], a: [[0, 0], [0.004, g * 0.35], [0.07, 0]], t }); k.noise({ color: 'brown', a: [[0, g * 0.5], [0.08, 0]], t, filters: [['lowpass', 260]] }); }
  } },
  win: { dur: 3.4, lv: -13, ch: 2, rev: 0.35, vary: 0, duck: 0.35, pri: 4, build(k) {
    const D = 294, seq = [[0, 1], [0.14, 1.25], [0.28, 1.5], [0.46, 2], [0.62, 2.25], [0.78, 2.5], [0.98, 3]];
    seq.forEach(([t, r], i) => { k.data(pluckData(D * r, 1.6, { bright: 0.75, buzz: 0.5, seed: 20 + i }), { t, gain: 0.55, dest: k.pan(i % 2 ? 0.35 : -0.35) }); });
    for (const [r, g] of [[1, 0.5], [1.5, 0.45], [2, 0.5], [2.5, 0.4], [3, 0.4], [4, 0.25]]) { k.modal({ f: [D * r, D * r * 2.004, D * r * 3.01], d: 2.1, g: [1, 0.35, 0.14], t: 1.16, gain: g * 0.55 }); k.osc({ type: 'sawtooth', f: D * r, a: [[0, 0], [0.02, g * 0.16], [1.5, 0]], t: 1.16, filters: [['lowpass', [[0, 3600], [1.4, 700]]]], dest: k.pan(r % 1 ? 0.5 : -0.5) }); }
    for (const t of [0, 0.46, 0.98, 1.16]) { const b = t > 1 ? 1.2 : 0.7; k.osc({ f: [[0, 175], [0.12, 60]], a: [[0, b], [0.4, 0]], t }); k.noise({ color: 'pink', a: [[0, b * 0.5], [0.06, 0]], t, filters: [['bandpass', 900, 0.7]] }); }
    k.noise({ a: [[0, 0], [0.02, 0.3], [1.4, 0]], t: 1.16, filters: [['highpass', 6000]] });
  } },
  lose: { dur: 3.2, lv: -16, ch: 2, rev: 0.4, vary: 0, duck: 0.35, pri: 4, build(k) {
    const D = 147;
    [[0, 3], [0.42, 2.378], [0.84, 2], [1.36, 1.5]].forEach(([t, r], i) => k.data(pluckData(D * r, 2.0, { bright: 0.35, buzz: 0.25, seed: 40 + i }), { t, gain: 0.6, dest: k.pan(i % 2 ? 0.25 : -0.25) }));
    for (const r of [0.5, 1, 1.189, 1.5]) k.osc({ type: 'sawtooth', f: [[0, D * r], [1.5, D * r * 0.985]], a: [[0, 0], [0.3, 0.16], [1.7, 0]], t: 1.36, filters: [['lowpass', [[0, 900], [1.6, 240]]]] });
    k.osc({ f: [[0, 82], [0.3, 46]], a: [[0, 0], [0.01, 0.9], [1.1, 0]], t: 1.36 });
    k.modal({ f: [98, 147, 233, 311], d: 1.7, g: [0.5, 0.4, 0.2, 0.12], t: 1.36, gain: 0.5 });
  } },
};
