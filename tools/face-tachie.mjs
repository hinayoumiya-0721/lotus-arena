// 從立繪原圖裁出頭像：node tools/face-tachie.mjs（需要 ffmpeg；原圖放在 assets/raw-tachie/，不進版本庫）
// 裁切後去白底，疊上各角色的底色，輸出 assets/face-<id>.webp
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const OUT = 320, SS = 2, N = OUT * SS;
// [中心 x, 中心 y, 邊長]（原圖 1530×2720 的像素）, 底色亮, 底色暗
const CROP = {
  nailong: [610, 570, 800, '#c98a1e', '#3a2206'], kangshen: [775, 375, 570, '#9c2233', '#1d070c'], jiyue: [775, 380, 580, '#0b5ed7', '#060c24'],
  niko: [775, 385, 560, '#3b7d4c', '#08190e'], faker: [770, 360, 560, '#a81c2c', '#1a0508'], slash_fighter: [760, 380, 570, '#8e1424', '#160206'],
  donk: [775, 490, 620, '#7d879c', '#0b0d13'], arcane_mage: [790, 710, 700, '#b82a2a', '#1c0810'], iron_warrior: [775, 500, 600, '#8a6a48', '#120d0a'],
  melody_support: [757, 460, 560, '#9e2024', '#1a0608'], defense_dragon: [698, 460, 680, '#6a55a8', '#120d22'], misumi_uika: [775, 510, 640, '#6d44b8', '#181028'],
  bin_toplaner: [755, 490, 560, '#226c8c', '#0b1922'], hatsune_miku: [738, 570, 680, '#1f8f8a', '#06201f'],
  lao_da: [765, 400, 560, '#5b2a9e', '#150a26'], theshy_top: [775, 470, 560, '#a3202e', '#16060a'],
};
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

for (const [id, [cx, cy, size, hi, lo]] of Object.entries(CROP)) {
  const src = `assets/raw-tachie/${id}.jpeg`; if (!existsSync(src)) { console.log('略過（沒有原圖）', id); continue; }
  const px = execFileSync('ffmpeg', ['-v', 'error', '-i', src, '-vf', `pad=iw+800:ih+800:400:400:white,crop=${size}:${size}:${Math.round(cx - size / 2) + 400}:${Math.round(cy - size / 2) + 400},scale=${N}:${N}:flags=lanczos`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1e9 });
  // 從上、左、右邊往內填，連到邊緣的白色才算背景
  const bg = new Uint8Array(N * N), q = [], white = i => { const r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2], m = Math.min(r, g, b); return m >= 238 && Math.max(r, g, b) - m <= 16; };
  const push = i => { if (!bg[i] && white(i)) { bg[i] = 1; q.push(i); } };
  for (let i = 0; i < N; i++) { push(i); push(i * N); push(i * N + N - 1); }
  while (q.length) { const i = q.pop(), x = i % N; if (x) push(i - 1); if (x < N - 1) push(i + 1); if (i >= N) push(i - N); if (i < N * (N - 1)) push(i + N); }
  // 被頭髮、手臂或武器圍住的背景：夠大塊的純白也算（白衣服沒有這麼白；GPT娘的盔甲是純白，所以跳過）
  const seen = new Uint8Array(N * N), pure = i => { const r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2], m = Math.min(r, g, b); return m >= 249 && Math.max(r, g, b) - m <= 10; };
  for (let s = 0; id !== 'defense_dragon' && s < N * N; s++) {
    if (bg[s] || seen[s] || !pure(s)) continue;
    const c = [s]; seen[s] = 1;
    for (let k = 0; k < c.length; k++) { const i = c[k], x = i % N; for (const j of [x ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) if (j >= 0 && j < N * N && !bg[j] && !seen[j] && pure(j)) { seen[j] = 1; c.push(j); } }
    if (c.length < 240) continue;
    for (const i of c) bg[i] = 1;
    // 往外吃幾格，清掉邊緣的 JPEG 雜點
    for (let step = 0, from = 0; step < 10; step++) for (const end = c.length; from < end; from++) for (const j of [c[from] - 1, c[from] + 1, c[from] - N, c[from] + N]) if (j >= 0 && j < N * N && !bg[j] && Math.min(px[j * 3], px[j * 3 + 1], px[j * 3 + 2]) >= 222) { bg[j] = 1; c.push(j); }
  }
  // 邊緣柔化：離背景 3 格內的亮像素依白的程度變透明，並扣掉混進去的白
  let near = bg; const depth = new Uint8Array(N * N);
  for (let k = 1; k <= 3; k++) { const next = near.slice(); for (let i = N; i < N * (N - 1); i++) if (!near[i] && (near[i - 1] || near[i + 1] || near[i - N] || near[i + N])) { next[i] = 1; depth[i] = k; } near = next; }
  const H = hex(hi), L = hex(lo), out = Buffer.alloc(N * N * 3);
  for (let i = 0; i < N * N; i++) {
    const t = Math.min(1, Math.hypot(i % N - N * 0.34, Math.floor(i / N) - N * 0.3) / (N * 0.75)), m = Math.min(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]);
    const a = bg[i] ? 0 : depth[i] ? Math.max(0, Math.min(1, (250 - m) / 110)) : 1;
    for (let c = 0; c < 3; c++) { const base = H[c] + (L[c] - H[c]) * t, v = a > 0.02 ? Math.max(0, Math.min(255, (px[i * 3 + c] - 255 * (1 - a)) / a)) : 0; out[i * 3 + c] = Math.round(v * a + base * (1 - a)); }
  }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${N}x${N}`, '-i', '-', '-vf', `scale=${OUT}:${OUT}:flags=area`, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '86', `assets/face-${id}.webp`], { input: out });
  console.log('完成', id);
}
