// 離線合成工具與基礎波形

export const SR = 44100;
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const finite = (v, d) => (Number.isFinite(v) ? v : d);

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================ 基礎波形（只算一次）
let NOISE = null;
function noiseArrays() {
  if (NOISE) return NOISE;
  const n = SR * 2, R = mulberry(9);
  const white = new Float32Array(n), pink = new Float32Array(n), brown = new Float32Array(n), white2 = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, br = 0;
  for (let i = 0; i < n; i++) {
    const w = R() * 2 - 1;
    white[i] = w; white2[i] = R() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
    pink[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
    br = (br + 0.03 * w) / 1.03;
    brown[i] = br * 5;
  }
  // 頭尾交疊，循環時沒有接縫聲
  for (const a of [pink, brown]) for (let i = 0; i < 2000; i++) { const k = i / 2000; a[i] = a[i] * k + a[n - 2000 + i] * (1 - k); }
  NOISE = { white, white2, pink, brown };
  return NOISE;
}

// 撥弦（Karplus–Strong）；buzz 模擬西塔琴平橋的沙沙泛音
export function pluckData(freq, dur, { bright = 0.5, damp = 0.996, buzz = 0.4, seed = 1 } = {}) {
  const n = Math.floor(dur * SR), out = new Float32Array(n), R = mulberry(seed);
  for (const [ratio, gain, sd] of [[1, 0.75, 0], [1.0025, 0.45, 1], [2.001, 0.16 * bright, 2]]) {
    const period = SR / (freq * ratio), N = Math.floor(period - 0.5), frac = period - 0.5 - N, C = (1 - frac) / (1 + frac);
    const line = new Float32Array(N);
    let lp = 0;
    for (let i = 0; i < N; i++) { const w = R() * 2 - 1; lp += (w - lp) * (0.25 + 0.7 * bright); line[i] = lp * (i < N * 0.5 ? 1 : -0.6); }
    let idx = 0, prev = 0, apx = 0, apy = 0;
    const d = Math.pow(damp, 220 / Math.max(110, freq) + sd * 0.4);
    for (let i = 0; i < n; i++) {
      const x = line[idx], avg = (x + prev) * 0.5 * d;
      prev = x;
      const y = C * avg + apx - C * apy; // 全通內插，修正音準
      apx = avg; apy = y;
      line[idx] = y;
      if (++idx >= N) idx = 0;
      out[i] += x * gain;
    }
  }
  if (buzz > 0) {
    let hp = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, x = out[i], s = Math.tanh(x * 6) * Math.min(1, t * 9) * Math.exp(-t * 1.6);
      hp = 0.72 * (hp + s - last); last = s;
      out[i] = x + hp * buzz;
    }
  }
  for (let i = 0; i < 400 && i < n; i++) out[n - 1 - i] *= i / 400;
  return out;
}

// ============================================================ 離線合成工具
export class Kit {
  constructor(o, seed) {
    this.o = o;
    this.R = mulberry(seed);
    this.out = o.createGain();
    this.out.connect(o.destination);
    this.bufs = {};
  }
  rnd(a, b) { return a + this.R() * (b - a); }
  gain(v = 1, dest = this.out) { const g = this.o.createGain(); g.gain.value = v; g.connect(dest); return g; }
  // 音量包絡：上升走線性、下降走指數
  amp(param, pts, t0) {
    param.setValueAtTime(Math.max(pts[0][1], 0), t0 + pts[0][0]);
    if (pts[0][0] > 0 || t0 > 0) param.setValueAtTime(0, 0);
    for (let i = 1; i < pts.length; i++) {
      const [t, v] = pts[i], pv = pts[i - 1][1];
      if (v >= pv || pv <= 0) param.linearRampToValueAtTime(v, t0 + t);
      else { if (i === 1) param.setValueAtTime(pv, t0 + pts[0][0]); param.exponentialRampToValueAtTime(Math.max(v, 8e-4), t0 + t); if (v <= 0) param.linearRampToValueAtTime(0, t0 + t + 0.004); }
    }
  }
  sweep(param, pts, t0) {
    if (typeof pts === 'number') { param.setValueAtTime(pts, 0); return; }
    param.setValueAtTime(pts[0][1], t0 + pts[0][0]);
    for (let i = 1; i < pts.length; i++) param.exponentialRampToValueAtTime(Math.max(pts[i][1], 0.01), t0 + pts[i][0]);
  }
  filter(type, f, q, t0, dest) {
    const b = this.o.createBiquadFilter();
    b.type = type; b.Q.value = q ?? 0.707; this.sweep(b.frequency, f, t0); b.connect(dest);
    return b;
  }
  chain(filters, t0, dest) { let d = dest; for (const [type, f, q] of [...(filters || [])].reverse()) d = this.filter(type, f, q, t0, d); return d; }
  end(a) { return a[a.length - 1][0] + 0.02; }
  osc({ type = 'sine', f, a, t = 0, filters, dest = this.out, vib }) {
    const o = this.o.createOscillator(), g = this.gain(0, this.chain(filters, t, dest));
    o.type = type; this.sweep(o.frequency, f, t); this.amp(g.gain, a, t);
    if (vib) {
      const l = this.o.createOscillator(), lg = this.o.createGain();
      this.sweep(l.frequency, vib.f, t); this.sweep(lg.gain, vib.depth, t);
      l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + this.end(a));
    }
    o.connect(g); o.start(t); o.stop(t + this.end(a));
    return g;
  }
  noise({ color = 'white', a, t = 0, filters, dest = this.out, offset }) {
    if (!this.bufs[color]) { const d = noiseArrays()[color]; const b = this.o.createBuffer(1, d.length, SR); b.copyToChannel(d, 0); this.bufs[color] = b; }
    const s = this.o.createBufferSource(), g = this.gain(0, this.chain(filters, t, dest));
    s.buffer = this.bufs[color]; s.loop = true; this.amp(g.gain, a, t);
    s.connect(g); s.start(t, offset ?? this.R() * 1.5); s.stop(t + this.end(a));
    return g;
  }
  // 敲擊共振：多個指數衰減的正弦
  modal({ f, g = [], d, t = 0, gain = 1, dest = this.out }) {
    f.forEach((fr, i) => this.osc({ f: fr, a: [[0, gain * (g[i] ?? 1 / (i + 1))], [Array.isArray(d) ? d[i] : d / (1 + i * 0.35), 0]], t, dest }));
  }
  data(arr, { t = 0, gain = 1, rate = 1, dest = this.out, filters } = {}) {
    const b = this.o.createBuffer(1, arr.length, SR); b.copyToChannel(arr, 0);
    const s = this.o.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.connect(this.gain(gain, this.chain(filters, t, dest))); s.start(t);
  }
  drive(k, dest = this.out) {
    const w = this.o.createWaveShaper(), c = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * k; c[i] = Math.tanh(x) / Math.tanh(k); }
    w.curve = c; w.connect(dest);
    return w;
  }
  pan(p, dest = this.out) { if (!this.o.createStereoPanner) return dest; const n = this.o.createStereoPanner(); n.pan.value = p; n.connect(dest); return n; }
  // 不規則起伏的控制訊號（石頭卡頓感）
  jitter(param, dur, rateHz, lo, hi) {
    const n = Math.floor(dur * 200), b = this.o.createBuffer(1, n, 8000), d = b.getChannelData(0);
    let v = lo, target = hi, hold = 0;
    for (let i = 0; i < n; i++) { if (--hold <= 0) { target = lo + Math.pow(this.R(), 1.4) * (hi - lo); hold = (200 / rateHz) * (0.4 + this.R() * 1.2); } v += (target - v) * 0.22; d[i] = v; }
    const s = this.o.createBufferSource(); s.buffer = b; s.playbackRate.value = 200 / 8000; s.connect(param); s.start(0);
  }
  rubble(t0, t1, count, gain, fLo = 450, fHi = 2600) {
    for (let i = 0; i < count; i++) {
      const u = Math.pow(this.R(), 1.6), t = t0 + u * (t1 - t0), f = this.rnd(fLo, fHi), g = gain * (1 - u * 0.75) * this.rnd(0.4, 1);
      const p = this.pan(this.rnd(-0.7, 0.7));
      this.noise({ a: [[0, g * 2.2], [this.rnd(0.015, 0.05), 0]], t, filters: [['bandpass', f, 5]], dest: p });
      this.osc({ f: [[0, f * 0.55], [0.03, f * 0.4]], a: [[0, g * 0.35], [this.rnd(0.02, 0.05), 0]], t, dest: p });
    }
  }
}
