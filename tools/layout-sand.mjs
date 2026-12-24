// 產生 src/layout-sand.json：Dust2（烈日沙城）。場景（stage-sand.js）與遊戲碰撞、AI 導航共用這一份。
// 座標：three.js（Y 向上，公尺）。x 往東、z 往南；西側是 T 方出生點，東側是 CT 方出生點。
//   北：A 長道 → A 斜坡 → A 點平台 → CT 坡道    中：Xbox → A 小道 → A 點平台    南：中門（木門只留窄縫）與旁邊的拱門
import { writeFileSync } from 'node:fs';
const boxes = [], cylinders = [], r3 = v => Math.round(v * 1000) / 1000;
// look：場景外觀用的標記；vis：看得到的高度（碰撞比外觀高，避免翻上牆頂）
const box = (kind, x0, x1, y0, y1, z0, z1, extra = {}) => boxes.push({ kind, x: r3((x0 + x1) / 2), y: r3((y0 + y1) / 2), z: r3((z0 + z1) / 2), sx: r3(x1 - x0), sy: r3(y1 - y0), sz: r3(z1 - z0), ...extra });
const cyl = (kind, x, z, y0, y1, r) => cylinders.push({ kind, x, z, y0, y1, r });
const TALL = 9, TOP = 5.4, A = 1.5, CAT = 2.2;

box('floor', -32, 32, -1.5, 0, -25, 25);
// 外圍高牆：碰撞到 14 公尺，任何招式都翻不出去
box('wall', -23, -22, 0, 14, -16, 16, { look: 'outer' }); box('wall', 22, 23, 0, 14, -16, 16, { look: 'outer' });
box('wall', -22, 22, 0, 14, -16, -15, { look: 'outer' }); box('wall', -22, 22, 0, 14, 15, 16, { look: 'outer' });

// 隔開 A 長道與中路的屋舍；東面的牆就是大白鵝塗鴉的位置
box('wall', -15, 2, 0, TALL, -8.7, -5, { look: 'house', vis: TOP });

// ── 中門：隔牆、兩扇木門（中央窄縫 0.34 公尺，人過不去）、門楣、南側拱門 ──
box('wall', -0.45, 0.45, 0, TALL, -2.6, 5.3, { look: 'gatewall', vis: TOP });
box('wall', -0.45, 0.45, 0, TALL, 9.7, 12.1, { look: 'gatewall', vis: TOP });
box('wall', -0.45, 0.45, 3.2, TALL, 5.3, 9.7, { look: 'lintel', vis: TOP });
box('wall', -0.45, 0.45, 3.3, TALL, 12.1, 15, { look: 'lintel', vis: TOP });
box('gate', -0.11, 0.11, 0, 3.2, 5.3, 7.33, { leaf: 0 });
box('gate', -0.11, 0.11, 0, 3.2, 7.67, 9.7, { leaf: 1 });

// ── A 點平台、A 斜坡（西）、CT 坡道（東） ──
box('platform', 2, 13, 0, A, -15, -5, { look: 'site' });
for (let i = 0, n = 14, w = 7.2 / n; i < n; i++) box('ramp', -5.2 + i * w, -5.2 + (i + 1) * w, 0, r3(A * (i + 1) / (n + 1)), -15, -8.7, { step: i, look: 'step' });
for (let i = 0, n = 10, w = 4.5 / n; i < n; i++) box('ramp', 17.5 - (i + 1) * w, 17.5 - i * w, 0, r3(A * (i + 1) / (n + 1)), -14.2, -10, { step: i, look: 'step' });
box('low', 12.75, 13, A, A + 0.9, -9.6, -6.4); box('low', 7.6, 11, A, A + 0.9, -5.25, -5);

// ── A 小道：從 Xbox 上去，往東接 A 點 ──
box('platform', -7, 6.5, 0, CAT, -5, -2.6, { look: 'cat' });
box('stair', 2.6, 6.5, A, A + 0.35, -5.75, -5);
box('low', -1.5, 3, CAT, CAT + 0.85, -2.8, -2.6);
box('concrete', -6.7, -4.9, 0, 1.1, -2.6, -0.8, { look: 'xbox' });

// ── 不可破壞的石箱與矮牆 ──
const stone = (x0, x1, z0, z1, h, y = 0) => box('concrete', x0, x1, y, y + h, z0, z1, { look: 'crate' });
stone(-11.6, -9.8, 3.9, 5.7, 1.7); stone(-9.8, -8.7, 4.4, 5.5, 1);           // T 方中路
stone(9, 10.8, 9.2, 11, 1.7); stone(10.8, 11.9, 9.6, 10.7, 1);               // CT 方中路
stone(-13.2, -11.6, -11.6, -10, 1.6);                                         // A 長道
stone(10.6, 12.4, -14.9, -13.1, 1.7, A); stone(9.1, 10.6, -14.9, -13.5, 1, A); stone(11.1, 12.4, -8.9, -7.6, 1.1, A);   // A 點
stone(18.6, 20.1, -8, -6.5, 1.2);
box('wall', -12, -7.4, 0, 2.3, 10.6, 11.3, { look: 'ruin' }); box('wall', 14.4, 15.1, 0, 2.3, -4.2, -0.6, { look: 'ruin' });
box('low', -20.6, -18, 0, 1, -3.6, -3); box('low', 17.6, 20.4, 0, 1, 6.4, 7); box('low', 7.6, 8.2, 0, 1.1, 1.4, 5.2); box('low', 4.4, 7.4, 0, 1.1, 11.4, 12);
box('low', -9.2, -8.6, 0, 1.1, -15, -12.6); box('low', 4.2, 4.8, A, A + 1.1, -12.8, -10);

// ── 輕型木箱：任何攻擊都打得壞，新回合還原 ──
box('concrete', -3.6, -2.4, 0, 1.2, 10.4, 11.6, { look: 'light', brk: 0, light: true });
box('concrete', 2.7, 3.9, 0, 1.2, 3.1, 4.3, { look: 'light', brk: 1, light: true });
box('concrete', 7.2, 8.4, A, A + 1.2, -7.7, -6.5, { look: 'light', brk: 2, light: true });

cyl('palm', -17.4, 12, 0, 4.2, 0.2); cyl('palm', 18.4, 12.2, 0, 4.2, 0.2);
cyl('barrel', -13.8, -4.4, 0, 1, 0.38); cyl('barrel', -12.9, -4.3, 0, 1, 0.38); cyl('barrel', 20.9, -3.6, 0, 1, 0.38);

const out = {
  bounds: { minX: -22, maxX: 22, minZ: -15, maxZ: 15 }, killY: -14, boxes, cylinders, doors: [],
  spawns: [{ x: -18.5, y: 0, z: 2, yaw: Math.PI / 2 }, { x: 18.5, y: 0, z: 2, yaw: -Math.PI / 2 }],
  bomb: { x: 9.9, y: A, z: -9.2, r: 1.9 },                                   // 裝飾用 C4，靠近按 F
  // AI：駐點（遠程角選點時加分）、三條路線（隨機偏好，讓走位不固定）、中門窄縫的火線（走遠一點）
  waypoints: [
    { x: -5.8, y: 1.1, z: -1.7, w: 0.6, role: 'xbox' }, { x: -3.2, y: CAT, z: -3.8, w: 1.4, role: 'catwalk' }, { x: 4.8, y: CAT, z: -3.8, w: 1.4, role: 'catwalk' },
    { x: 3.2, y: A, z: -11.4, w: 1.1, role: 'a-ramp' }, { x: 9.8, y: A, z: -11.6, w: 1, role: 'a-site' }, { x: 9.2, y: A, z: -6, w: 1.1, role: 'a-edge' },
    { x: -10.4, y: 0, z: -12.4, w: 0.8, role: 'a-long' }, { x: -7.8, y: 0, z: 3, w: 0.8, role: 't-mid' }, { x: 6.6, y: 0, z: 3.2, w: 0.8, role: 'ct-mid' }, { x: -5.4, y: 0, z: 13.2, w: 0.7, role: 'arch' }, { x: 5.8, y: 0, z: 13.4, w: 0.7, role: 'arch' },
  ],
  routes: [{ zone: 1, x0: -7, x1: 6.5, z0: -5, z1: -2.6 }, { zone: 4, x0: -2.5, x1: 2.5, z0: 12.1, z1: 15 }, { zone: 5, x0: -5.2, x1: 2, z0: -15, z1: -8.7 }],
  hot: [{ x0: -12, x1: 12, z0: 6.7, z1: 8.3, w: 1.6 }],
};
writeFileSync(new URL('../src/layout-sand.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(boxes.length, 'boxes', cylinders.length, 'cylinders');
