// 算圖後處理與輸出總線
import { SR, TAU, mulberry } from './synth.js';

// ============================================================ 算圖後處理：響度校正與柔性限幅
export function finalize(channels, lv, loop) {
  const n = channels[0].length, win = Math.floor(SR * 0.1);
  for (const d of channels) for (let i = 0; i < n; i++) if (!Number.isFinite(d[i])) d[i] = 0;
  // 以 90 Hz 高通近似聽感（超低頻不該主導響度），取 100ms 視窗最大 RMS
  let best = 0;
  const cum = new Float64Array(n + 1), a = Math.exp((-TAU * 90) / SR);
  const hp = channels.map(() => [0, 0]);
  for (let i = 0; i < n; i++) {
    let e = 0;
    channels.forEach((d, c) => { const h = hp[c]; h[1] = a * (h[1] + d[i] - h[0]); h[0] = d[i]; e += h[1] * h[1]; });
    cum[i + 1] = cum[i] + e / channels.length;
  }
  for (let i = 0; i < n; i += 220) { const j = Math.min(n, i + win); best = Math.max(best, (cum[j] - cum[i]) / win); }
  const g = best > 0 ? Math.pow(10, lv / 20) / Math.sqrt(best) : 0;
  const K = 0.72, H = 0.24;
  for (const d of channels) for (let i = 0; i < n; i++) {
    const x = d[i] * g, m = Math.abs(x);
    d[i] = m <= K ? x : Math.sign(x) * (K + H * Math.tanh((m - K) / H));
  }
  if (!loop) { const f = Math.min(500, n >> 2); for (const d of channels) for (let i = 0; i < f; i++) d[n - 1 - i] *= i / f; }
}

function impulse(ctx) {
  const n = Math.floor(ctx.sampleRate * 1.35), b = ctx.createBuffer(2, n, ctx.sampleRate), R = mulberry(4);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n, w = (R() * 2 - 1) * Math.pow(1 - t, 2.2) * Math.exp(-t * 3.4);
      lp += (w - lp) * (0.62 - 0.5 * t); // 石室：高頻先衰減
      d[i] = i < 300 ? 0 : lp;
    }
    for (const [ms, g] of c ? [[17, 0.5], [31, 0.36], [53, 0.25]] : [[13, 0.5], [37, 0.36], [47, 0.25]]) d[Math.floor(ms * ctx.sampleRate / 1000)] += g;
  }
  return b;
}

// 主輸出鏈：音效／音樂／殘響 → 壓縮 → 限幅 → 音量
export const MUSIC_LEVEL = 0.42;
export function buildMaster(ctx, dest) {
  const make = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const comp = ctx.createDynamicsCompressor(), lim = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 14; comp.ratio.value = 3; comp.attack.value = 0.006; comp.release.value = 0.2;
  lim.threshold.value = -5; lim.knee.value = 2; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.09;
  const pre = make(0.8), trim = make(0.95), volume = make(1), sfx = make(1), music = make(MUSIC_LEVEL), duck = make(1), send = make(0.55);
  const conv = ctx.createConvolver(); conv.normalize = true; conv.buffer = impulse(ctx);
  // 最後一道保險：瞬間峰值超過 1 時以柔性曲線收住
  const clip = ctx.createWaveShaper(), curve = new Float32Array(2049);
  for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, m = Math.abs(x); curve[i] = m < 0.8 ? x : Math.sign(x) * (0.8 + 0.17 * Math.tanh((m - 0.8) / 0.17)); }
  clip.curve = curve;
  sfx.connect(pre); music.connect(duck).connect(pre); send.connect(conv).connect(pre);
  pre.connect(comp).connect(lim).connect(trim).connect(clip).connect(volume).connect(dest);
  return { sfx, music, duck, send, volume };
}
