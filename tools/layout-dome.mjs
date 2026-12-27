// 產生 src/layout-dome.json：東京巨蛋（LIVE 演唱會模式）。場景（stage-dome.js）與碰撞、AI 導航共用這一份。
import { writeFileSync } from 'node:fs';

const r = v => Math.round(v * 1000) / 1000;
const boxes = [];
const box = (kind, x, y, z, sx, sy, sz, o = {}) => boxes.push({ kind, x: r(x), y: r(y), z: r(z), sx: r(sx), sy: r(sy), sz: r(sz), ...o });
const cylinders = [];
const ramps = [];

// 4 段階梯斜坡：每階高 0.32 m (< STEP_UP 0.46 m)、深 0.85 m (> nav CELL 0.5 m)
function ramp(x0, x1, z0, z1, highEdge, highY = 1.6) {
  const n = 4, dx = x1 - x0, dz = z1 - z0;
  const alongZ = highEdge === 'n' || highEdge === 's';
  for (let i = 0; i < n; i++) {
    const h = highY * (n - i) / (n + 1);
    if (alongZ) {
      const t0 = i / n, t1 = (i + 1) / n;
      const za = highEdge === 'n' ? z0 + dz * t0 : z1 - dz * t1;
      const zb = highEdge === 'n' ? z0 + dz * t1 : z1 - dz * t0;
      box('ramp', (x0 + x1) / 2, h / 2, (za + zb) / 2, dx, h, zb - za, { step: i, look: 'step' });
    } else {
      const t0 = i / n, t1 = (i + 1) / n;
      const xa = highEdge === 'w' ? x0 + dx * t0 : x1 - dx * t1;
      const xb = highEdge === 'w' ? x0 + dx * t1 : x1 - dx * t0;
      box('ramp', (xa + xb) / 2, h / 2, (z0 + z1) / 2, xb - xa, h, dz, { step: i, look: 'step' });
    }
  }
  ramps.push({ x0: r(x0), x1: r(x1), z0: r(z0), z1: r(z1), highEdge, highY: r(highY) });
}

// ── 基礎地板與外圍空氣牆（44 × 30 m，等同蓮華／Dust2／峽谷）
box('floor', 0, -0.5, 0, 44, 1, 30, { look: 'floor' });
box('wall', 0, 9, -15.5, 46, 18, 1, { look: 'outer' });
box('wall', 0, 9, 15.5, 46, 18, 1, { look: 'outer' });
box('wall', -22.5, 9, 0, 1, 18, 32, { look: 'outer' });
box('wall', 22.5, 9, 0, 1, 18, 32, { look: 'outer' });

// ── 高地舞台群（統一高度 H = 1.6 m）
const H = 1.6;
// 北側主舞台
box('platform', 0, H / 2, -12.0, 28.0, H, 6.0, { look: 'stage' });
// 主舞台兩翼燈架／音柱底座（實體）
box('wall', -13.1, 3.8, -14.1, 1.8, 4.4, 1.8, { look: 'truss' });
box('wall', 13.1, 3.8, -14.1, 1.8, 4.4, 1.8, { look: 'truss' });

// 十字花道
box('platform', 0, H / 2, -5.6, 3.6, H, 6.8, { look: 'catwalk' });      // 北→中
box('platform', -6.8, H / 2, 0, 6.4, H, 3.0, { look: 'catwalk' });      // 西花道
box('platform', 6.8, H / 2, 0, 6.4, H, 3.0, { look: 'catwalk' });       // 東花道

// 中央圓形舞台＋南側銜接領
cylinders.push({ kind: 'stage', x: 0, z: 0, r: 3.8, y0: 0, y1: H });
box('platform', 0, H / 2, 3.3, 3.2, H, 1.0, { look: 'catwalk' });

// 東西兩側翼舞台
box('platform', -12.6, H / 2, 0, 5.2, H, 5.2, { look: 'wing' });
box('platform', 12.6, H / 2, 0, 5.2, H, 5.2, { look: 'wing' });

// ── 7 座斜坡連接高地與搖滾區地面（0 ↔ 1.6 m）
ramp(-1.6, 1.6, 3.8, 7.2, 'n', H);         // 中央舞台南斜坡
ramp(-14.1, -11.1, 2.6, 6.0, 'n', H);      // 西翼南斜坡
ramp(-14.1, -11.1, -6.0, -2.6, 's', H);    // 西翼北斜坡
ramp(11.1, 14.1, 2.6, 6.0, 'n', H);        // 東翼南斜坡
ramp(11.1, 14.1, -6.0, -2.6, 's', H);      // 東翼北斜坡
ramp(-17.4, -14.0, -13.4, -10.4, 'e', H);  // 主舞台西斜坡
ramp(14.0, 17.4, -13.4, -10.4, 'w', H);    // 主舞台東斜坡

// ── 8 個搖滾區可破壞掩體（重型 PA 音響塔、輕型航空器材箱、輕型金屬護欄）
box('wall', -7.2, 1.25, -5.8, 1.6, 2.5, 1.6, { brk: 0, look: 'speaker' });
box('wall', 7.2, 1.25, -5.8, 1.6, 2.5, 1.6, { brk: 1, look: 'speaker' });
box('wall', -7.0, 1.25, 7.6, 1.6, 2.5, 1.6, { brk: 2, look: 'speaker' });
box('wall', 7.0, 1.25, 7.6, 1.6, 2.5, 1.6, { brk: 3, look: 'speaker' });
box('low', -15.5, 0.625, 8.8, 2.0, 1.25, 1.3, { brk: 4, light: true, look: 'case' });
box('low', 15.5, 0.625, 8.8, 2.0, 1.25, 1.3, { brk: 5, light: true, look: 'case' });
box('low', -4.2, 0.55, 11.4, 3.4, 1.1, 0.45, { brk: 6, light: true, look: 'fence' });
box('low', 4.2, 0.55, 11.4, 3.4, 1.1, 0.45, { brk: 7, light: true, look: 'fence' });

// ── 3 座互動圓形彈射升降台（中央舞台＋左右翼舞台）
const pads = [
  { id: 0, x: 0, y: H, z: 0, r: 1.38 },
  { id: 1, x: -12.6, y: H, z: 0, r: 1.38 },
  { id: 2, x: 12.6, y: H, z: 0, r: 1.38 },
];

// ── 1v1 出生點（西南／東南搖滾區，由音響塔擋住直線狙擊視線）
const spawns = [
  { x: -18.5, y: 0, z: 7.5, yaw: r(Math.atan2(18.5, -7.5)) },
  { x: 18.5, y: 0, z: 7.5, yaw: r(Math.atan2(-18.5, -7.5)) },
];

// ── AI 駐點、路線分區與交火線
const waypoints = [
  { x: 0, y: H, z: -11.5, w: 2.0, role: 'range' },
  { x: -8.5, y: H, z: -11.5, w: 1.6, role: 'range' },
  { x: 8.5, y: H, z: -11.5, w: 1.6, role: 'range' },
  { x: 0, y: H, z: -2.5, w: 1.8, role: 'all' },
  { x: 0, y: H, z: 2.5, w: 1.5, role: 'all' },
  { x: -12.6, y: H, z: 1.8, w: 1.5, role: 'all' },
  { x: 12.6, y: H, z: 1.8, w: 1.5, role: 'all' },
  { x: -9.5, y: 0, z: 7.6, w: 1.2, role: 'all' },
  { x: 9.5, y: 0, z: 7.6, w: 1.2, role: 'all' },
  { x: -9.5, y: 0, z: -5.8, w: 1.1, role: 'all' },
  { x: 9.5, y: 0, z: -5.8, w: 1.1, role: 'all' },
  { x: 0, y: 0, z: 11.2, w: 1.0, role: 'all' },
];

const routes = [
  { x0: -14.5, z0: -15, x1: 14.5, z1: -9.0, zone: 2 },
  { x0: -15.5, z0: -3.8, x1: 15.5, z1: 3.8, zone: 1 },
  { x0: -22, z0: 7.2, x1: 22, z1: 15, zone: 4 },
  { x0: -22, z0: -9.0, x1: -15.5, z1: 7.2, zone: 5 },
  { x0: 15.5, z0: -9.0, x1: 22, z1: 7.2, zone: 5 },
];

const hot = [
  { x0: -2.2, z0: -9.0, x1: 2.2, z1: 3.5, w: 0.4 },
];

const out = {
  bounds: { minX: -22, maxX: 22, minZ: -15, maxZ: 15 },
  killY: -14,
  boxes,
  cylinders,
  doors: [],
  ramps,
  pads,
  spawns,
  waypoints,
  routes,
  hot,
};

writeFileSync(new URL('../src/layout-dome.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(`layout-dome.json 已產生：${boxes.length} 方塊、${cylinders.length} 圓柱、${ramps.length} 斜坡、${pads.length} 升降台`);
