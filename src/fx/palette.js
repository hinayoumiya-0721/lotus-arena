// 特效共用：小工具、粒子格子與模式、調色盤、Mod 配色
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const NOOP = () => {};

// ---- 圖集格子 ----
export const T = { PUFF0: 0, PUFF1: 1, PUFF2: 2, GLOW: 3, STAR4: 4, BURST: 5, RING: 6, STREAK: 7, STAR5: 8, HOLE: 9, SIGIL: 10, FLAME: 11, LENS: 12, DOT: 13, SHARD: 14, BURST2: 15 };
// ---- 粒子模式 ----
export const BILLBOARD = 0, STRETCH = 1, PLANE = 2;

export const PAL = {
  dust: new THREE.Color(0xdcb77c), dustDark: new THREE.Color(0xc39a62), stone: new THREE.Color(0xcdb185), stoneDark: new THREE.Color(0x9c8260),
  smoke: new THREE.Color(0xe9e2d6), cloud: new THREE.Color(0xf4f3f6), cloudWarm: new THREE.Color(0xffe9cf),
  white: new THREE.Color(0xffffff), yellow: new THREE.Color(0xffd23a), orange: new THREE.Color(0xff8a1e), hot: new THREE.Color(0xffb84a),
  red: new THREE.Color(0xff1f2e), crimson: new THREE.Color(0xe01030), gold: new THREE.Color(0xffc53a), goldRed: new THREE.Color(0xff5a1c),
  petal: new THREE.Color(0xff9cc4), petalPale: new THREE.Color(0xffd9e6), petalHot: new THREE.Color(0xf2579b),
  hole: new THREE.Color(0x2c2018),
  // 擴充版：推力＝銅金、拉力＝青綠／墨青綠、坍縮＝近黑、混凝土（著色器內的同組配色在 SPACE_GLSL）
  copper: new THREE.Color(0xc8702a), teal: new THREE.Color(0x3fb5a6), inkTeal: new THREE.Color(0x0c4a45), ink: new THREE.Color(0x0a1012),
  wood: new THREE.Color(0xc98d4c), woodDark: new THREE.Color(0x8a5a30), woodPale: new THREE.Color(0xf0c27a), sawdust: new THREE.Color(0xdcbc8a),
  concrete: new THREE.Color(0x9a9a9c), concreteDark: new THREE.Color(0x66676c), concreteDust: new THREE.Color(0xb4b0aa), steel: new THREE.Color(0xe8f0f4),
};

// ---- 外部配色（Mod）：依角色與特效暫時換掉調色盤，畫完立刻還原 ----
export const MODCOL = {};                               // 角色 → 特效 → { 調色盤名稱: 顏色 }
const same = (c, ...n) => Object.fromEntries(n.map((k) => [k, c])), dim = (c, k) => c.clone().multiplyScalar(k);
export const TINT = {
  pull: (c) => ({ teal: c, inkTeal: dim(c, 0.25) }), push: (c) => ({ copper: c }), beam: (c) => ({ teal: c, copper: c }), beamCore: (c) => ({ ink: c }),
  steady: (c) => ({ white: c }), laser: (c) => ({ red: c }), shock: (c) => ({ hot: c }),
  tracer: (c) => ({ gold: c, crimson: c, goldRed: dim(c, 0.55) }), aura: (c) => ({ gold: c, crimson: c, red: c, goldRed: dim(c, 0.55) }),
  muzzle: (c) => ({ yellow: c, orange: c, hot: c, gold: c, goldRed: dim(c, 0.55) }), afterimage: () => ({}),
};
TINT.bolt = TINT.flash = TINT.wall = (c) => ({ gold: c, goldRed: dim(c, 0.55), crimson: dim(c, 0.55) });
TINT.slash = TINT.cleave = TINT.domain = TINT.fire = () => ({});
TINT.blink = TINT.circle = TINT.explosion = TINT.gold = () => ({});
TINT.token = TINT.core = TINT.note = TINT.aegis = TINT.finale = TINT.charm = () => ({});
TINT.shield = TINT.field = TINT.heal = TINT.pull; TINT.crit = TINT.push; TINT.hit = TINT.slap = TINT.muzzle;
export function tinted(id, keys, fn) {
  const m = MODCOL[id]; if (!m) return fn();
  const old = {};
  for (const k of keys) for (const n in m[k]) { if (!(n in old)) old[n] = PAL[n]; PAL[n] = m[k][n]; }
  try { return fn(); } finally { Object.assign(PAL, old); }
}
