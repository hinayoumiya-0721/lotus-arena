// 奶蛙 vs. 康神 — 音效與音樂（全部以 WebAudio 即時合成，不載入外部檔）
//
// - 音效在背景用 OfflineAudioContext 逐一預先算成 AudioBuffer，播放時只需一個音源節點。
// - 尚未算好、瀏覽器不支援或尚未解鎖時，所有函式都安靜地不做事。
// - 音樂由預算好的樂器單音即時編排；時間以 AudioContext 時鐘為準，分頁隱藏時整個音訊暫停，不會堆積或漂移。
import { SOUNDS } from './audio/sounds.js';
import { SOUNDS_V2 } from './audio/sounds-extra.js';
import { SOUNDS_V3 } from './audio/sounds-sand.js';
import { SOUNDS_RIFT } from './audio/sounds-rift.js';
import { SOUNDS_MELODY } from './audio/sounds-melody.js';
import { SOUNDS_DRAGON } from './audio/sounds-dragon.js';
import { SOUNDS_LAO } from './audio/sounds-lao.js';
import { SOUNDS_SHY } from './audio/sounds-shy.js';
import { INSTRUMENTS, INSTRUMENTS_V2 } from './audio/instruments.js';
import { SR, Kit, finite, clamp, mulberry } from './audio/synth.js';
import { finalize, buildMaster, MUSIC_LEVEL } from './audio/master.js';
import { st, stepLen, musicStep, SJ_STEP, SJ_BARS } from './audio/music.js';

// ============================================================ 對外介面
const MAX_VOICES = 24;

const ALL_SOUNDS = { ...SOUNDS, ...SOUNDS_V2, ...SOUNDS_V3, ...SOUNDS_RIFT, ...SOUNDS_MELODY, ...SOUNDS_DRAGON, ...SOUNDS_LAO, ...SOUNDS_SHY };
const PUMPED = new Set(['supersaw', 'sub', 'synpluck', 'lead', 'piano', 'pianoHi']); // 隨大鼓起伏的樂器
// 每種音樂需要的最後一個樂器算好後才開始
const MUSIC_READY = { menu: 'bowl', battle: 'bowl', shinjuku: 'riser' };
const MUSIC_MIX = { menu: { gain: 2, fade: 1.6, wet: 0.5, bed: 'pad', bedGain: 0.75 }, battle: { gain: 0.9, fade: 0.25, wet: 0.16, bed: 'pad', bedGain: 0.5 }, shinjuku: { gain: 0.76, fade: 0.25, wet: 0.2, bed: 'rain', bedGain: 0.8 } };

export function createAudio() {
  const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : undefined;
  const OAC = typeof window !== 'undefined' ? window.OfflineAudioContext || window.webkitOfflineAudioContext : undefined;

  let ctx = null, bus = null, volume = 0.8, wantMusic = 'off', session = null, timer = 0, dead = false, paused = false;
  const buffers = new Map(), voices = [], loops = new Set(), lastPlayed = new Map();
  const listener = { x: 0, y: 0, z: 0, yaw: 0 };
  const jobs = [...Object.entries(SOUNDS), ...Object.entries(INSTRUMENTS), ...Object.entries(SOUNDS_V2), ...Object.entries(INSTRUMENTS_V2), ...Object.entries(SOUNDS_V3), ...Object.entries(SOUNDS_RIFT), ...Object.entries(SOUNDS_MELODY), ...Object.entries(SOUNDS_DRAGON), ...Object.entries(SOUNDS_LAO), ...Object.entries(SOUNDS_SHY)];
  const total = jobs.length;

  // ---- 背景預算 ----
  async function render(name, spec, seed) {
    const ch = spec.ch || 1;
    let chans;
    if (spec.data) chans = [spec.data()];
    else {
      const pre = spec.loop ? 1 : 0, n = Math.round(spec.dur * SR);
      const o = new OAC(ch, n + pre * SR, SR);
      spec.build(new Kit(o, seed));
      const b = await o.startRendering();
      chans = [];
      for (let c = 0; c < ch; c++) chans.push(b.getChannelData(c).slice(pre * SR, pre * SR + n));
    }
    finalize(chans, spec.lv, spec.loop);
    const out = new AudioBuffer({ numberOfChannels: chans.length, length: chans[0].length, sampleRate: SR });
    chans.forEach((d, c) => out.copyToChannel(d, c));
    buffers.set(name, out);
  }
  const ready = (async () => {
    if (!OAC || typeof AudioBuffer === 'undefined') return false;
    let seed = 100;
    for (const [name, spec] of jobs) {
      if (dead) return false;
      try { await render(name, spec, seed++); } catch (e) { console.warn(`[audio] ${name} 合成失敗`, e); }
      await new Promise((r) => setTimeout(r, 0)); // 讓出主執行緒
    }
    return true;
  })();

  const running = () => ctx && ctx.state === 'running';

  // ---- 空間定位 ----
  const sp = { gain: 1, pan: 0, cut: 20000, wet: 1 };
  function spatial(pos) {
    sp.gain = 1; sp.pan = 0; sp.cut = 20000; sp.wet = 1;
    if (!pos) return sp;
    const dx = finite(pos.x, listener.x) - listener.x, dy = finite(pos.y, listener.y) - listener.y, dz = finite(pos.z, listener.z) - listener.z;
    const d = Math.hypot(dx, dy, dz);
    sp.gain = 1 / (1 + Math.pow(Math.max(0, d - 2) / 11, 1.35));
    if (d > 0.3) {
      const s = Math.sin(listener.yaw), c = Math.cos(listener.yaw), flat = Math.hypot(dx, dz) || 1;
      const right = (dx * -c + dz * s) / flat, front = (dx * s + dz * c) / flat;
      sp.pan = clamp(right * 0.8 * Math.min(1, d / 2.5), -1, 1);
      sp.cut = 20000 / (1 + Math.pow(d / 24, 1.5) * 3) * (front < -0.2 && d > 1.5 ? 0.45 : 1); // 遠處與背後較悶
      sp.wet = 1 + Math.min(1.6, d / 14);
    }
    return sp;
  }

  function duck(depth, hold = 0.12) {
    const g = bus.duck.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t); g.setTargetAtTime(depth, t, 0.015); g.setTargetAtTime(1, t + hold, 0.35);
  }

  function release(v) {
    const i = voices.indexOf(v);
    if (i >= 0) voices.splice(i, 1);
    for (const n of v.nodes) { try { n.disconnect(); } catch { /* 已中斷 */ } }
  }

  function connectVoice(src, spec, pos, gain, withFilter) {
    const s = spatial(pos), g = ctx.createGain(), nodes = [src, g];
    let head = src, filter = null, pan = null;
    if (withFilter || s.cut < 14000) { filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = 0.5; filter.frequency.value = s.cut; head.connect(filter); head = filter; nodes.push(filter); }
    g.gain.value = gain * s.gain;
    head.connect(g);
    if (ctx.createStereoPanner && pos) { pan = ctx.createStereoPanner(); pan.pan.value = s.pan; g.connect(pan).connect(bus.sfx); nodes.push(pan); } else g.connect(bus.sfx);
    const wet = (spec.rev ?? 0.1) * s.wet;
    if (wet > 0.01) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w).connect(bus.send); nodes.push(w); }
    return { g, filter, pan, nodes };
  }

  // ---- 循環音 ----
  function startLoop(L) {
    if (L.stopped || L.src || !running()) return;
    const buffer = buffers.get(L.name);
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true; src.playbackRate.value = L.rate;
    const c = connectVoice(src, ALL_SOUNDS[L.name], L.pos, 0, true);
    Object.assign(L, c, { src });
    L.g.gain.setTargetAtTime(L.gain * spatial(L.pos).gain, ctx.currentTime, 0.02);
    src.onended = () => { for (const n of L.nodes) n.disconnect(); };
    src.start();
  }
  function applyLoop(L) {
    if (!L.src || !ctx) return;
    const s = spatial(L.pos), t = ctx.currentTime;
    L.g.gain.setTargetAtTime(L.gain * s.gain, t, 0.03);
    L.src.playbackRate.setTargetAtTime(L.rate, t, 0.03);
    L.filter?.frequency.setTargetAtTime(s.cut, t, 0.05);
    L.pan?.pan.setTargetAtTime(s.pan, t, 0.05);
  }

  // ---- 音樂 ----
  function hitter(c, dest, send, pump) {
    return (name, t, vol, rate, pan, bend) => {
      const buffer = buffers.get(name);
      if (!buffer) return;
      const src = c.createBufferSource(), g = c.createGain();
      src.buffer = buffer;
      if (bend) { src.playbackRate.setValueAtTime(rate * st(bend), t); src.playbackRate.setTargetAtTime(rate, t + 0.03, 0.035); } else src.playbackRate.value = rate;
      g.gain.value = vol;
      src.connect(g);
      let tail = g;
      if (c.createStereoPanner && pan) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); tail = p; }
      tail.connect(pump && PUMPED.has(name) ? pump : dest);
      if (send && /sitar|bowl|tanpura|na|piano|lead|synpluck|clap/.test(name)) tail.connect(send);
      src.onended = () => { src.disconnect(); g.disconnect(); tail.disconnect(); };
      src.start(t);
    };
  }
  // 新宿曲專用：側鏈起伏與長音和聲
  function musicExtras(c, pump) {
    return {
      pump(t, depth) { pump.gain.setTargetAtTime(depth, t, 0.006); pump.gain.setTargetAtTime(1, t + 0.07, 0.1); },
      hold(name, t, len, vol, rate, cut) {
        const buffer = buffers.get(name);
        if (!buffer) return;
        const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
        src.buffer = buffer; src.loop = true; src.playbackRate.value = rate;
        f.type = 'lowpass'; f.Q.value = 0.6; f.frequency.value = cut;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.setValueAtTime(vol, t + len - 0.03); g.gain.linearRampToValueAtTime(0, t + len + 0.09);
        src.connect(f).connect(g).connect(pump);
        src.onended = () => { src.disconnect(); f.disconnect(); g.disconnect(); };
        src.start(t, (rate * 0.37) % 1.9); src.stop(t + len + 0.1);
      },
    };
  }
  function openSession(c, master, mode, t) {
    const mix = MUSIC_MIX[mode];
    const out = c.createGain(), wet = c.createGain();
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(mix.gain, t + mix.fade); // 選單音樂編制稀疏，需補音量
    wet.gain.value = mix.wet;
    out.connect(master.music); wet.connect(master.send);
    const s = { mode, out, wet, step: 0, next: t + 0.1, mem: {}, R: mulberry((Math.random() * 1e9) | 0), hit: null, pad: null, extras: null };
    let pump = null;
    if (mode === 'shinjuku') { pump = c.createGain(); pump.connect(out); s.extras = musicExtras(c, pump); }
    s.hit = hitter(c, out, wet, pump);
    const pb = buffers.get(mix.bed);
    if (pb) {
      s.pad = c.createBufferSource(); s.pad.buffer = pb; s.pad.loop = true;
      const pg = c.createGain(); pg.gain.value = mix.bedGain; s.pad.connect(pg).connect(out); s.pad.start(t);
    }
    return s;
  }
  function closeSession(s, fade = 0.7) {
    const t = ctx.currentTime;
    s.out.gain.cancelScheduledValues(t); s.out.gain.setTargetAtTime(0, t, fade / 4); s.wet.gain.setTargetAtTime(0, t, fade / 4);
    try { s.pad?.stop(t + fade + 0.2); } catch { /* 尚未開始 */ }
    setTimeout(() => { s.out.disconnect(); s.wet.disconnect(); }, (fade + 0.4) * 1000);
  }
  function syncMusic() {
    if (!running()) return;
    const active = customTracks[wantMusic];
    const want = active && !active.failed ? 'off' : wantMusic; // 自選／預設音檔播放時內建曲讓位
    if (session && session.mode !== want) { closeSession(session, want === 'battle' || want === 'shinjuku' ? 0.4 : 0.9); session = null; }
    if (!session && !paused && want !== 'off' && buffers.has(MUSIC_READY[want])) session = openSession(ctx, bus, want, ctx.currentTime);
  }
  // ---- 自選／地圖預設音檔（依 mode 分別取代對應戰鬥曲） ----
  // 直接用 HTMLAudioElement 播放 objectURL：file:// 下可用，也不必把整首歌解碼進記憶體。
  const CUSTOM_GAIN = 0.32; // 市售歌曲響度高，壓到與內建曲相近
  const customTracks = {};  // { [mode]: { el, url, level, failed, blocked, settle } }
  const oldTracks = new Set();
  const trackOn = (mode, c) => !!c && !c.failed && wantMusic === mode && !paused && running() && !document.hidden;
  const applyCustomVolume = (c) => { c.el.volume = clamp(Math.pow(volume, 1.5) * CUSTOM_GAIN * c.gain * c.level, 0, 1); };
  function dropTrack(c) {
    oldTracks.delete(c); c.dropped = true; c.settle(false);
    try { c.el.pause(); c.el.removeAttribute('src'); c.el.load(); } catch { /* 已釋放 */ }
    URL.revokeObjectURL(c.url);
  }
  function playCustom(c) {
    if (c.pending || c.blocked || !c.el.paused) return;
    c.pending = true;
    let p; try { p = c.el.play(); } catch (e) { p = Promise.reject(e); }
    Promise.resolve(p).then(() => { c.pending = false; }, (e) => {
      c.pending = false;
      if (c.dropped || e?.name === 'AbortError') return;
      if (e?.name === 'NotAllowedError') { c.blocked = true; return; } // 等下一次使用者手勢再試
      failCustom(c);
    });
  }
  function failCustom(c) {
    if (c.dropped || c.failed) return;
    c.failed = true; c.settle(false);
    console.warn('[audio] 自選音樂無法播放，改用內建曲');
    safe(syncMusic)();
  }
  function tickCustom(dt) {
    for (const c of [...oldTracks]) { c.level -= dt / 0.6; if (c.level <= 0 || document.hidden) dropTrack(c); else applyCustomVolume(c); }
    for (const [mode, c] of Object.entries(customTracks)) {
      if (!c || c.failed) continue;
      const on = trackOn(mode, c);
      if (on) playCustom(c);
      c.level = clamp(c.level + (on ? (c.el.paused ? 0 : dt / 0.9) : -dt / 0.5), 0, 1);
      applyCustomVolume(c);
      if (!on && !c.el.paused && c.level <= 0) c.el.pause();
      if (wantMusic === 'menu' && c.el.paused && c.el.currentTime > 0) c.el.currentTime = 0; // 回到選單後，下一場從頭播
    }
  }

  let lastTick = 0;
  function tick() {
    const wall = performance.now(), dt = Math.min((wall - lastTick) / 1000, 0.2); lastTick = wall;
    tickCustom(dt);
    if (!running()) return;
    for (const L of loops) if (!L.src) startLoop(L);
    syncMusic();
    if (!session || paused) return;
    const now = ctx.currentTime;
    // 計時器被瀏覽器延遲時直接跳到目前時間，不補播漏掉的音
    if (session.next < now - 0.02) {
      const len = stepLen(session.mode), miss = Math.ceil((now + 0.05 - session.next) / len);
      session.step += miss; session.next += miss * len;
    }
    let guard = 0;
    while (session.next < now + 0.28 && guard++ < 32) session.next += musicStep(session.mode, session.mem, session.step++, session.next, session.R, session.hit, session.extras);
  }

  function onVisibility() {
    if (!ctx) return;
    if (document.hidden) { for (const c of Object.values(customTracks)) c.el.pause(); for (const c of [...oldTracks]) dropTrack(c); ctx.suspend?.().catch(() => {}); }
    else if (unlocked) ctx.resume?.().catch(() => {});
  }
  let unlocked = false;
  const nudge = () => {
    for (const [mode, c] of Object.entries(customTracks)) if (c.blocked) { c.blocked = false; if (trackOn(mode, c)) playCustom(c); }
    if (unlocked && ctx && ctx.state !== 'running' && !document.hidden) ctx.resume?.().catch(() => {});
  };

  // 任何音訊錯誤都不可影響遊戲
  const safe = (fn, fallback) => (...args) => { try { return fn(...args); } catch (e) { console.warn('[audio]', e); return fallback; } };
  const DUMMY_LOOP = { set() {}, stop() {} };

  const audio = {
    /** 必須在使用者手勢中呼叫；可重複呼叫。 */
    unlock: safe(() => {
      if (!AC || dead) return;
      if (!ctx) {
        ctx = new AC({ latencyHint: 'interactive' });
        bus = buildMaster(ctx, ctx.destination);
        bus.volume.gain.value = Math.pow(volume, 1.5);
        timer = setInterval(safe(tick), 60);
        document.addEventListener('visibilitychange', onVisibility);
        for (const e of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(e, nudge, { passive: true, capture: true });
        // iOS 需要在手勢中實際播放一次
        const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start(0);
      }
      unlocked = true;
      if (ctx.state !== 'running' && !document.hidden) ctx.resume?.().catch(() => {});
    }),

    setVolume: safe((v) => {
      volume = clamp(finite(v, 0.8), 0, 1);
      if (bus) bus.volume.gain.setTargetAtTime(Math.pow(volume, 1.5), ctx.currentTime, 0.03);
      for (const c of Object.values(customTracks)) applyCustomVolume(c);
    }),

    setListener(pos, yaw) {
      if (pos) { listener.x = finite(pos.x, 0); listener.y = finite(pos.y, 0); listener.z = finite(pos.z, 0); }
      listener.yaw = finite(yaw, listener.yaw);
    },

    play: safe((name, { pos, gain = 1, rate = 1 } = {}) => {
      if (!running()) return;
      const buffer = buffers.get(name), spec = ALL_SOUNDS[name];
      if (!buffer || !spec) return;
      const now = ctx.currentTime;
      if (now - (lastPlayed.get(name) ?? -1) < 0.03) return; // 同一瞬間重複觸發只播一次
      lastPlayed.set(name, now);
      if (voices.length >= MAX_VOICES) {
        let v = voices[0];
        for (const q of voices) if (q.pri < v.pri || (q.pri === v.pri && q.t < v.t)) v = q;
        if (v.pri > (spec.pri || 0)) return;
        v.g.gain.setTargetAtTime(0, now, 0.006); try { v.src.stop(now + 0.04); } catch { /* 已停止 */ }
        voices.splice(voices.indexOf(v), 1);
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = clamp(finite(rate, 1), 0.1, 8) * (1 + (Math.random() * 2 - 1) * (spec.vary || 0));
      const v = connectVoice(src, spec, pos, Math.max(0, finite(gain, 1)), false);
      v.src = src; v.pri = spec.pri || 0; v.t = now;
      voices.push(v);
      src.onended = () => release(v);
      src.start();
      if (spec.duck) duck(1 - (1 - spec.duck) * clamp(spatial(pos).gain * gain, 0, 1));
    }),

    loop: safe((name, { pos, gain = 1, rate = 1 } = {}) => {
      if (!ALL_SOUNDS[name] || !AC) return DUMMY_LOOP;
      const L = { name, pos: pos ? { x: pos.x, y: pos.y, z: pos.z } : null, gain: Math.max(0, finite(gain, 1)), rate: clamp(finite(rate, 1), 0.1, 8), stopped: false, src: null };
      loops.add(L);
      startLoop(L);
      return {
        set: safe((o = {}) => {
          if (L.stopped) return;
          if (o.gain !== undefined) L.gain = Math.max(0, finite(o.gain, L.gain));
          if (o.rate !== undefined) L.rate = clamp(finite(o.rate, L.rate), 0.1, 8);
          if (o.pos) { if (!L.pos) L.pos = { x: 0, y: 0, z: 0 }; L.pos.x = o.pos.x; L.pos.y = o.pos.y; L.pos.z = o.pos.z; }
          if (L.src) applyLoop(L); else startLoop(L);
        }),
        stop: safe((fade = 0.08) => {
          if (L.stopped) return;
          L.stopped = true; loops.delete(L);
          if (!L.src || !ctx) return;
          const t = ctx.currentTime, f = Math.max(0.01, finite(fade, 0.08));
          L.g.gain.cancelScheduledValues(t); L.g.gain.setTargetAtTime(0, t, f / 4); L.src.stop(t + f + 0.05);
        }),
      };
    }, DUMMY_LOOP),

    music: safe((mode) => { wantMusic = MUSIC_MIX[mode] ? mode : 'off'; syncMusic(); }),

    /**
     * 指定戰鬥曲改播音檔（預設取代新宿 'shinjuku'，也可傳 'battle' 取代蓮華古城）；null 回到內建曲。
     * gain：這首歌的響度補正。
     * 回傳 Promise<boolean>：檔案能播放為 true，不能播放為 false（自動退回內建曲，不會拋錯）。
     */
    setCustomMusic: safe((blob, mode = 'shinjuku', gain = 1) => {
      const prev = customTracks[mode];
      if (prev) { delete customTracks[mode]; if (prev.el.paused || prev.failed) dropTrack(prev); else oldTracks.add(prev); }
      if (!blob || dead) { syncMusic(); return Promise.resolve(false); }
      const el = new Audio(), url = URL.createObjectURL(blob);
      const c = customTracks[mode] = { el, url, gain, level: 0, failed: false, blocked: false, pending: false, dropped: false, settle: null };
      const done = new Promise((r) => { c.settle = r; });
      el.loop = true; el.preload = 'auto'; el.volume = 0;
      el.addEventListener('canplay', () => c.settle(true), { once: true });
      el.addEventListener('error', () => failCustom(c));
      el.src = url;
      syncMusic();
      return done;
    }, Promise.resolve(false)),

    /** 選用：遊戲暫停時停住音樂（內建曲與自選曲），恢復時由原處接續。音效不受影響。 */
    setPaused: safe((on) => {
      if (paused === !!on) return;
      paused = !!on;
      if (!ctx) return;
      bus.music.gain.cancelScheduledValues(ctx.currentTime);
      bus.music.gain.setTargetAtTime(paused ? 0 : MUSIC_LEVEL, ctx.currentTime, 0.08);
      if (!paused && session) session.next = Math.max(session.next, ctx.currentTime + 0.05);
    }),

    /** 選用：全部音效算好後完成的 Promise（失敗時為 false，不會拋錯）。 */
    ready,
    get progress() { return buffers.size / total; },

    dispose: safe(() => {
      dead = true; clearInterval(timer);
      for (const mode of Object.keys(customTracks)) { dropTrack(customTracks[mode]); delete customTracks[mode]; } for (const c of [...oldTracks]) dropTrack(c);
      document.removeEventListener('visibilitychange', onVisibility);
      for (const e of ['pointerdown', 'touchend', 'keydown']) window.removeEventListener(e, nudge, { capture: true });
      ctx?.close?.(); ctx = null; buffers.clear();
    }),

    /** 開發用：數值驗證 */
    debug: {
      buffers, SOUNDS: ALL_SOUNDS, INSTRUMENTS: { ...INSTRUMENTS, ...INSTRUMENTS_V2 }, SHINJUKU: { step: SJ_STEP, bars: SJ_BARS },
      get state() { return ctx ? ctx.state : 'none'; },
      get voices() { return voices.length; },
      get session() { return session && { mode: session.mode, step: session.step, ahead: session.next - ctx.currentTime }; },
      get custom() { const c = customTracks[wantMusic] || customTracks.shinjuku || customTracks.battle; return c && { level: c.level, paused: c.el.paused, time: c.el.currentTime, volume: c.el.volume, failed: c.failed, blocked: c.blocked, old: oldTracks.size }; },
      /** 用正式的主輸出鏈離線算出一段混音：events 為 [時間, 音效名, 音量]，music 為音樂模式 */
      async renderMix({ seconds = 4, events = [], music = null, from = 0 } = {}) {
        const o = new OAC(2, Math.round(seconds * SR), SR), m = buildMaster(o, o.destination);
        for (const [t, name, gain = 1] of events) {
          const s = o.createBufferSource(), g = o.createGain(), w = o.createGain();
          s.buffer = buffers.get(name); g.gain.value = gain; w.gain.value = ALL_SOUNDS[name].rev ?? 0.1;
          s.connect(g).connect(m.sfx); g.connect(w).connect(m.send); s.start(t);
        }
        if (music) { const s = openSession(o, m, music, 0); s.step = from; while (s.next < seconds) s.next += musicStep(music, s.mem, s.step++, s.next, s.R, s.hit, s.extras); }
        return o.startRendering();
      },
    },
  };
  return audio;
}
