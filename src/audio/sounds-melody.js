// 音效配方：旋律歌者。銅鑼、五聲音階與和弦都是即時算出來的原創短音型，不含任何現成歌曲
const N = { C4: 261.63, D4: 293.66, E4: 329.63, G4: 392, A4: 440, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5 };
// 彈撥音：三角波加兩個泛音
const pluck = (k, f, t, g, d = 0.3, dest = k.out) => { k.osc({ type: 'triangle', f, a: [[0, 0], [0.004, g], [d, 0]], t, dest }); k.osc({ f: f * 2.003, a: [[0, g * 0.4], [d * 0.6, 0]], t, dest }); k.osc({ f: f * 3.01, a: [[0, g * 0.16], [d * 0.35, 0]], t, dest }); };
// 銅鑼：不成倍數的泛音慢慢散開，音高往下沉一點
const gong = (k, t, g, d = 1.6) => { for (const [f, v, p] of [[147, 1, 0], [212, 0.7, -0.4], [297, 0.55, 0.4], [391, 0.4, -0.2], [538, 0.3, 0.3], [742, 0.2, 0]]) k.osc({ f: [[0, f * 1.035], [0.25, f], [d, f * 0.985]], a: [[0, 0], [0.012, g * v], [d * (0.55 + 0.45 * v), 0]], t, dest: k.pan(p) }); k.noise({ a: [[0, g * 1.2], [0.05, g * 0.35], [d * 0.5, 0]], t, filters: [['bandpass', [[0, 2600], [d * 0.5, 1100]], 0.8]] }); };

export const SOUNDS_MELODY = {
  note_cast: { dur: 0.34, lv: -16, rev: 0.16, vary: 0.02, pri: 2, build(k) {
    pluck(k, N.G5, 0, 0.7, 0.18); pluck(k, N.C6, 0.045, 0.6, 0.24);
    k.noise({ a: [[0, 0.5], [0.06, 0]], filters: [['bandpass', [[0, 1800], [0.06, 4200]], 1.4]] });
  } },
  note_hit: { dur: 0.34, lv: -15, rev: 0.16, vary: 0.05, pri: 2, build(k) {
    pluck(k, N.E5, 0, 0.8, 0.2); k.osc({ f: [[0, 260], [0.07, 110]], a: [[0, 0.8], [0.12, 0]] }); k.noise({ a: [[0, 0.6], [0.04, 0]], filters: [['bandpass', 2400, 1]] });
  } },
  chord_burst: { dur: 1.0, lv: -11, ch: 2, rev: 0.26, vary: 0.02, pri: 3, build(k) {
    for (const [f, p] of [[N.C4, 0], [N.G4, -0.4], [N.C5, 0.4], [N.E5, -0.2], [N.A5, 0.2]]) pluck(k, f, 0, 0.5, 0.7, k.pan(p));
    k.osc({ f: [[0, 190], [0.1, 58], [0.4, 40]], a: [[0, 1.2], [0.42, 0]], dest: k.drive(1.8) }); k.noise({ color: 'pink', a: [[0, 0.9], [0.3, 0]], filters: [['lowpass', [[0, 4200], [0.3, 500]], 0.8]] });
  } },
  encore_ready: { dur: 0.5, lv: -18, rev: 0.2, vary: 0, pri: 2, build(k) { pluck(k, N.D5, 0, 0.5, 0.2); pluck(k, N.G5, 0.07, 0.5, 0.2); pluck(k, N.C6, 0.14, 0.6, 0.32); } },
  aegis_on: { dur: 0.8, lv: -15, ch: 2, rev: 0.22, vary: 0.01, pri: 3, build(k) {
    [N.C5, N.D5, N.G5, N.A5].forEach((f, i) => pluck(k, f, i * 0.04, 0.45, 0.45, k.pan(i % 2 ? 0.5 : -0.5)));
    for (const [f, p] of [[N.C4, -0.4], [N.C4 * 1.004, 0.4], [N.G4, 0]]) k.osc({ type: 'triangle', f: [[0, f * 0.7], [0.15, f]], a: [[0, 0], [0.12, 0.35], [0.7, 0]], filters: [['lowpass', 1500, 0.8]], dest: k.pan(p) });
  } },
  aegis_break: { dur: 0.5, lv: -14, rev: 0.16, vary: 0.04, pri: 2, build(k) { pluck(k, N.G5, 0, 0.5, 0.16); pluck(k, N.D5, 0.05, 0.5, 0.18); pluck(k, N.A4, 0.1, 0.5, 0.24); k.noise({ a: [[0, 0.8], [0.12, 0]], filters: [['highpass', 2600]] }); } },
  ward_hit: { dur: 0.3, lv: -16, rev: 0.14, vary: 0.06, pri: 2, build(k) { k.modal({ f: [784, 1318, 2093], d: 0.18, g: [0.5, 0.3, 0.16] }); k.noise({ a: [[0, 0.7], [0.02, 0]], filters: [['bandpass', 2000, 1]] }); } },
  // 謝幕曲：先一聲銅鑼，接五聲音階往上跑，最後落在大和弦
  finale: { dur: 2.2, lv: -8, ch: 2, rev: 0.26, vary: 0, duck: 0.4, pri: 5, build(k) {
    gong(k, 0, 0.75, 1.9); k.osc({ f: [[0, 96], [0.12, 60], [0.5, 44]], a: [[0, 1.2], [0.5, 0]], dest: k.drive(1.6) });
    [N.C5, N.E5, N.D5, N.G5, N.A5, N.C6].forEach((f, i) => pluck(k, f, 0.1 + i * 0.075, 0.55, 0.3, k.pan(i % 2 ? 0.35 : -0.35)));
    for (const [f, p] of [[N.C4, 0], [N.G4, -0.5], [N.C5, 0.5], [N.E5, -0.25], [N.A5, 0.25]]) pluck(k, f, 0.6, 0.48, 1.1, k.pan(p));
    gong(k, 0.6, 0.28, 1.2);
  } },
  charm_on: { dur: 0.8, lv: -14, rev: 0.24, vary: 0.02, pri: 3, build(k) { [N.E5, N.A5, N.G5].forEach((f, i) => k.osc({ f: [[0, f * 0.96], [0.08, f]], a: [[0, 0], [0.03, 0.5], [0.34, 0]], t: i * 0.11, vib: { f: 7, depth: 9 } })); } },
};
