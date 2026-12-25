// 音效配方：GPT娘・防禦龍。清脆的「叮咚」提示音、低沉龍鳴與玻璃質感的護盾，全部即時合成
const bell = (k, f, t, g, d = 0.6, dest = k.out) => { for (const [m, v, q] of [[1, 1, 1], [2.01, 0.34, 0.6], [3.98, 0.14, 0.35], [5.4, 0.07, 0.2]]) k.osc({ f: f * m, a: [[0, 0], [0.003, g * v], [d * q, 0]], t, dest }); };
// 龍鳴：低沉的泛音疊在一起，先往上揚再慢慢沉下去
const growl = (k, t, g, d) => { for (const [f, v, p] of [[46, 1, 0], [69.5, 0.7, -0.35], [92.6, 0.6, 0.35], [139, 0.32, -0.2], [185, 0.2, 0.2]]) k.osc({ type: 'sawtooth', f: [[0, f * 0.8], [d * 0.3, f * 1.12], [d, f * 0.74]], a: [[0, 0], [d * 0.22, g * v], [d * 0.6, g * v * 0.7], [d, 0]], t, filters: [['lowpass', [[0, 260], [d * 0.35, 900], [d, 200]], 1.2]], vib: { f: 21, depth: 30 }, dest: k.pan(p) }); };

export const SOUNDS_DRAGON = {
  token_cast: { dur: 0.16, lv: -19, rev: 0.1, vary: 0.05, pri: 2, build(k) {
    k.osc({ type: 'triangle', f: [[0, 1900], [0.06, 1150]], a: [[0, 0], [0.002, 0.7], [0.09, 0]] }); k.osc({ f: [[0, 3100], [0.03, 2300]], a: [[0, 0.3], [0.05, 0]] }); k.noise({ a: [[0, 0.4], [0.025, 0]], filters: [['highpass', 3600]] });
  } },
  token_hit: { dur: 0.18, lv: -18, rev: 0.1, vary: 0.08, pri: 2, build(k) { k.modal({ f: [1240, 2110, 3480], d: 0.08, g: [0.6, 0.35, 0.18] }); k.osc({ f: [[0, 320], [0.05, 140]], a: [[0, 0.8], [0.08, 0]] }); } },
  policy_on: { dur: 0.7, lv: -13, ch: 2, rev: 0.22, vary: 0.01, pri: 3, build(k) {
    bell(k, 587.33, 0, 0.45, 0.4, k.pan(-0.3)); bell(k, 440, 0.07, 0.5, 0.5, k.pan(0.3));      // 下行兩音：「不行」
    for (const [f, p] of [[220, -0.4], [330, 0.4]]) k.osc({ type: 'triangle', f: [[0, f * 0.7], [0.1, f]], a: [[0, 0], [0.08, 0.4], [0.6, 0]], filters: [['lowpass', 1400, 0.8]], dest: k.pan(p) });
  } },
  policy_hit: { dur: 0.35, lv: -14, rev: 0.16, vary: 0.05, pri: 3, build(k) { k.modal({ f: [660, 1170, 1905, 2760], d: 0.2, g: [0.6, 0.4, 0.25, 0.12] }); k.noise({ a: [[0, 0.8], [0.03, 0]], filters: [['bandpass', 1700, 1]] }); } },
  policy_heal: { dur: 0.7, lv: -15, rev: 0.22, vary: 0, pri: 3, build(k) { [659.25, 880, 1318.5].forEach((f, i) => bell(k, f, i * 0.07, 0.5, 0.45)); } },
  tail_sweep: { dur: 0.55, lv: -11, ch: 2, rev: 0.14, vary: 0.04, pri: 3, build(k) {
    k.noise({ color: 'pink', a: [[0, 0], [0.09, 1.3], [0.3, 0]], filters: [['bandpass', [[0, 260], [0.12, 1100], [0.3, 300]], 1.1]], dest: k.pan(0.2) });
    k.osc({ f: [[0, 130], [0.12, 62], [0.3, 40]], a: [[0, 0], [0.08, 1.1], [0.38, 0]], dest: k.drive(1.7) }); k.noise({ a: [[0, 0.5], [0.16, 0]], t: 0.1, filters: [['highpass', 1900]] });      // 尾鱗刮過地面
  } },
  // 深度思考：叮、咚，底下壓著一聲長龍鳴
  think: { dur: 1.7, lv: -9, ch: 2, rev: 0.26, vary: 0, duck: 0.35, pri: 5, build(k) {
    bell(k, 1318.5, 0, 0.62, 0.7, k.pan(-0.2)); bell(k, 1046.5, 0.17, 0.66, 1.0, k.pan(0.2)); growl(k, 0.08, 0.5, 1.5);
    for (let i = 0; i < 6; i++) k.osc({ f: 1568 + i * 90, a: [[0, 0], [0.004, 0.12], [0.06, 0]], t: 0.38 + i * 0.09, dest: k.pan(i % 2 ? 0.5 : -0.5) });
  } },
  quota_pulse: { dur: 1.3, lv: -8, ch: 2, rev: 0.26, vary: 0, duck: 0.3, pri: 5, build(k) {
    k.osc({ f: [[0, 150], [0.1, 52], [0.6, 34]], a: [[0, 1.4], [0.7, 0]], dest: k.drive(2) }); k.noise({ color: 'pink', a: [[0, 1], [0.45, 0]], filters: [['lowpass', [[0, 5200], [0.45, 380]], 0.8]] });
    for (const [f, p] of [[523.25, -0.4], [622.25, 0.4], [783.99, 0]]) bell(k, f, 0.01, 0.4, 1.0, k.pan(p)); growl(k, 0, 0.4, 1.1);
  } },
  muted: { dur: 0.4, lv: -14, rev: 0.12, vary: 0.02, pri: 3, build(k) { for (const [f, t] of [[392, 0], [311, 0.11]]) k.osc({ type: 'square', f, a: [[0, 0], [0.006, 0.4], [0.1, 0.3], [0.13, 0]], t, filters: [['lowpass', 1500, 0.8]] }); } },
};
