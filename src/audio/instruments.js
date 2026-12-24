// 音樂用的樂器單音
import { pluckData } from './synth.js';

// ============================================================ 音樂樂器
// 以 D 為主音；D2 取 73.5 Hz 讓長音循環剛好整數週期
const D2 = 73.5;
export const INSTRUMENTS = {
  sitarLow: { base: D2 * 2, data: () => pluckData(D2 * 2, 2.6, { bright: 0.5, buzz: 0.55, damp: 0.997, seed: 3 }), lv: -18 },
  sitarHigh: { base: D2 * 4, data: () => pluckData(D2 * 4, 2.2, { bright: 0.6, buzz: 0.5, damp: 0.9972, seed: 5 }), lv: -18 },
  tanpura: { base: D2 * 2, data: () => pluckData(D2 * 2, 3.4, { bright: 0.28, buzz: 0.75, damp: 0.9985, seed: 8 }), lv: -22 },
  pad: { dur: 4, loop: true, lv: -24, ch: 2, build(k) {
    const hold = (v) => [[0, v], [6, v * 0.999]];
    for (const [f, g, p] of [[73.5, 0.5, 0], [73.75, 0.3, -0.5], [110.25, 0.32, 0.5], [147, 0.3, -0.4], [147.25, 0.25, 0.4], [220.5, 0.1, 0.6], [294, 0.07, -0.6]]) k.osc({ type: 'sawtooth', f, a: hold(g), filters: [['lowpass', 420, 0.8]], dest: k.pan(p) });
  } },
  taiko: { dur: 1.0, lv: -14, build(k) {
    k.osc({ f: [[0, 128], [0.07, 68], [0.6, 55]], a: [[0, 0], [0.003, 1.2], [0.8, 0]], dest: k.drive(1.5) });
    k.osc({ f: [[0, 205], [0.05, 118]], a: [[0, 0.5], [0.2, 0]] });
    k.noise({ color: 'pink', a: [[0, 0.9], [0.05, 0]], filters: [['lowpass', 1300]] });
  } },
  dha: { dur: 0.55, lv: -18, build(k) { // 左手低音鼓，手掌滑壓讓音高上揚
    k.osc({ f: [[0, 92], [0.05, 78], [0.3, 122]], a: [[0, 0], [0.004, 1], [0.45, 0]] });
    k.modal({ f: [441, 660, 882], d: 0.22, g: [0.35, 0.16, 0.1] });
    k.noise({ a: [[0, 0.3], [0.012, 0]], filters: [['bandpass', 1500, 0.8]] });
  } },
  na: { dur: 0.36, lv: -22, build(k) {
    k.modal({ f: [588, 882, 1176, 1764], d: 0.26, g: [0.5, 0.7, 0.35, 0.2] });
    k.noise({ a: [[0, 0.8], [0.01, 0]], filters: [['bandpass', 2600, 0.9]] });
  } },
  tik: { dur: 0.09, lv: -28, build(k) { k.noise({ a: [[0, 1], [0.018, 0]], filters: [['bandpass', 1900, 1.4]] }); k.modal({ f: [740, 1310], d: 0.035, g: [0.6, 0.3] }); } },
  bells: { dur: 0.16, lv: -32, build(k) { for (let i = 0; i < 6; i++) k.osc({ f: k.rnd(5200, 9200), a: [[0, 0], [0.002, 0.3], [k.rnd(0.03, 0.1), 0]], t: k.rnd(0, 0.03) }); k.noise({ a: [[0, 0], [0.01, 0.4], [0.05, 0]], filters: [['highpass', 7000]] }); } },
  bass: { base: D2, dur: 0.6, lv: -17, build(k) {
    k.osc({ type: 'sawtooth', f: D2, a: [[0, 0], [0.006, 0.8], [0.5, 0]], filters: [['lowpass', [[0, 900], [0.2, 190]], 3]] });
    k.osc({ f: D2, a: [[0, 0], [0.006, 1], [0.52, 0]] });
  } },
  bowl: { base: D2 * 8, dur: 3.2, lv: -24, build(k) { k.modal({ f: [588, 589.6, 1602, 3080], d: [3, 2.8, 1.6, 0.7], g: [0.6, 0.5, 0.25, 0.1] }); } },
};

// ============================================================ 新宿戰鬥曲《雨夜霓虹》：原創，A 小調、128 BPM、80 小節（150 秒）一循環
const A3 = 220;
export const INSTRUMENTS_V2 = {
  piano: { base: A3, dur: 2.6, lv: -19, build: (k) => pianoTone(k, A3, 2.4) },
  pianoHi: { base: A3 * 3, dur: 2.0, lv: -20, build: (k) => pianoTone(k, A3 * 3, 1.8) },
  synpluck: { base: A3 * 2, dur: 0.5, lv: -21, build(k) {
    for (const c of [0.996, 1.004]) k.osc({ type: 'sawtooth', f: 440 * c, a: [[0, 0], [0.003, 0.5], [0.42, 0]], filters: [['lowpass', [[0, 5200], [0.16, 900], [0.4, 500]], 2.5]] });
    k.osc({ f: 880, a: [[0, 0], [0.003, 0.25], [0.2, 0]] });
  } },
  lead: { base: A3 * 3, dur: 0.95, ch: 2, lv: -19, build(k) {
    for (const [c, p] of [[0.991, -0.7], [0.996, -0.3], [1, 0], [1.004, 0.3], [1.009, 0.7]]) k.osc({ type: 'sawtooth', f: 660 * c, a: [[0, 0], [0.008, 0.4], [0.35, 0.24], [0.9, 0]], filters: [['lowpass', [[0, 5600], [0.5, 2200]], 0.9]], dest: k.pan(p) });
    k.osc({ type: 'triangle', f: 330, a: [[0, 0], [0.008, 0.5], [0.8, 0]] });
  } },
  // 循環 2 秒：所有頻率都是 0.5 Hz 的整數倍，接縫連續
  supersaw: { base: A3, dur: 2, loop: true, ch: 2, lv: -22, build(k) {
    const hold = (v) => [[0, v], [4, v * 0.999]];
    for (const [f, p] of [[218, -0.8], [219, -0.4], [220, 0], [221.5, 0.4], [222.5, 0.8]]) k.osc({ type: 'sawtooth', f, a: hold(0.3), dest: k.pan(p) });
  } },
  sub: { base: 55, dur: 0.36, lv: -17, build(k) {
    k.osc({ type: 'sawtooth', f: 55, a: [[0, 0], [0.005, 0.7], [0.2, 0.45], [0.33, 0]], filters: [['lowpass', [[0, 1500], [0.2, 420]], 2.2]] });
    k.osc({ f: 55, a: [[0, 0], [0.005, 1], [0.33, 0]] });
    k.osc({ f: 110, a: [[0, 0], [0.005, 0.35], [0.3, 0]] });
  } },
  kick: { dur: 0.42, lv: -14, build(k) {
    k.osc({ f: [[0, 210], [0.035, 82], [0.3, 47]], a: [[0, 1.3], [0.36, 0]], dest: k.drive(1.8) });
    k.noise({ a: [[0, 0.5], [0.006, 0]], filters: [['bandpass', 3000, 0.7]] });
  } },
  clap: { dur: 0.34, lv: -20, build(k) { for (const [t, g] of [[0, 0.5], [0.011, 0.6], [0.023, 1]]) k.noise({ a: [[0, g], [t > 0.02 ? 0.2 : 0.012, 0]], t, filters: [['bandpass', 1500, 0.8], ['highpass', 600]] }); } },
  hatC: { dur: 0.07, lv: -31, build(k) { k.noise({ a: [[0, 1], [0.04, 0]], filters: [['highpass', 7500]] }); } },
  hatO: { dur: 0.26, lv: -28, build(k) { k.noise({ a: [[0, 1], [0.05, 0.5], [0.2, 0]], filters: [['highpass', 6200], ['lowpass', 13000]] }); } },
  crash: { dur: 2.4, ch: 2, lv: -24, build(k) { for (const p of [-0.6, 0.6]) k.noise({ color: p < 0 ? 'white' : 'white2', a: [[0, 0.9], [0.3, 0.4], [2.3, 0]], filters: [['highpass', 3800], ['lowpass', [[0, 14000], [2, 6000]]]], dest: k.pan(p) }); k.osc({ f: [[0, 120], [0.2, 45]], a: [[0, 0.9], [0.7, 0]] }); } },
  rain: { dur: 4, loop: true, ch: 2, lv: -35, build(k) {
    const hold = (v) => [[0, v], [6, v * 0.999]];
    for (const p of [-0.8, 0.8]) k.noise({ color: 'pink', a: hold(0.5), filters: [['bandpass', p < 0 ? 2300 : 3100, 0.5]], dest: k.pan(p), offset: p < 0 ? 0 : 0.7 });
    for (let i = 0; i < 46; i++) { const f = k.rnd(1500, 4200); k.osc({ f: [[0, f], [0.02, f * 1.25]], a: [[0, 0], [0.002, k.rnd(0.05, 0.22)], [0.035, 0]], t: 1.05 + k.R() * 3.85, dest: k.pan(k.rnd(-0.9, 0.9)) }); } // 雨滴：避開循環接縫
  } },
  riser: { dur: 7.5, ch: 2, lv: -24, build(k) { // 四小節的上升音，正好落在 drop 前一刻
    for (const p of [-0.6, 0.6]) k.noise({ color: p < 0 ? 'white' : 'white2', a: [[0, 0], [7.3, 1], [7.45, 0]], filters: [['bandpass', [[0, 500], [7.3, 6500]], 1.3]], dest: k.pan(p) });
    k.osc({ type: 'sawtooth', f: [[0, 110], [7.3, 440]], a: [[0, 0], [7.2, 0.28], [7.45, 0]], filters: [['lowpass', [[0, 300], [7.3, 2600]], 1.5]] });
  } },
};
function pianoTone(k, f, len) {
  for (let n = 1; n <= 9; n++) {
    const fr = f * n * Math.sqrt(1 + 0.0004 * n * n);
    if (fr > 9000) break;
    for (const c of n < 5 ? [0.9994, 1.0006] : [1]) k.osc({ f: fr * c, a: [[0, 0], [0.003, 0.5 / Math.pow(n, 1.25)], [len / (1 + n * 0.32), 0]] });
  }
  k.noise({ color: 'pink', a: [[0, 0.18], [0.03, 0]], filters: [['bandpass', Math.min(f * 4, 2600), 0.8]] });
}
