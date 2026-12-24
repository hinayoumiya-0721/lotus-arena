// 產生 src/layout.json：Blender 場景與遊戲碰撞共用的地圖資料。
// 座標：three.js（Y 向上，公尺）。整張地圖對原點點對稱 (x,z)->(-x,-z)。
import { writeFileSync } from 'node:fs';
const boxes = [], cylinders = [];
const r3 = v => Math.round(v * 1000) / 1000;
function box(kind, x0, x1, y0, y1, z0, z1, sym = true, extra = {}) {
  const put = (a, b, c, d, m) => boxes.push({ kind, x: r3((a + b) / 2), y: r3((y0 + y1) / 2), z: r3((c + d) / 2), sx: r3(b - a), sy: r3(y1 - y0), sz: r3(d - c), ...extra, ...(m ? { mirrored: true } : {}) });
  put(x0, x1, z0, z1);
  if (sym) put(-x1, -x0, -z1, -z0, true);
}
function cyl(kind, x, z, y0, y1, r, sym = true) {
  cylinders.push({ kind, x, z, y0, y1, r });
  if (sym) cylinders.push({ kind, x: -x, z: -z, y0, y1, r, mirrored: true });
}
// 地板（頂面 y=0），中段兩側內縮成窄道
box('floor', -22, 22, -1.5, 0, -13, 13, false);
box('floor', -22, -2.5, -1.5, 0, -15, -13);
box('floor', 2.5, 22, -1.5, 0, -15, -13);
// 中央高台 + 雙向石階 + 蓮花祭壇
box('platform', -3, 3, 0, 1.8, -3.2, 3.2, false);
for (let i = 0; i < 5; i++) box('stair', -3 - (5 - i) * 0.55, -3 - (4 - i) * 0.55, 0, 0.3 * (i + 1), -1.6, 1.6, true, { step: i });
cyl('altar', 0, 0, 1.8, 2.6, 0.95, false);
// 中央牆與兩座圓形石門
const doors = [];
const R = 2.6, CY = 1.9, WT = 0.5, WH = 5.2;
for (const s of [1, -1]) {
  const cz = 7 * s;
  doors.push({ id: doors.length, x: 0, y: CY, z: cz, r: 2.5, t: 0.5, floorY: 0 });
  const bands = 9, top = CY + R;
  for (let i = 0; i < bands; i++) {
    const y0 = (top * i) / bands, y1 = (top * (i + 1)) / bands, ym = (y0 + y1) / 2;
    const hw = Math.sqrt(R * R - (ym - CY) ** 2);
    box('doorframe', -WT, WT, y0, y1, 7 - 3.8, 7 - hw, false, { door: s > 0 ? 0 : 1 });
    box('doorframe', -WT, WT, y0, y1, 7 + hw, 7 + 3.8, false, { door: s > 0 ? 0 : 1 });
    if (s < 0) for (const b of boxes.slice(-2)) b.z = -b.z;
  }
  box('lintel', -WT, WT, top, WH, s > 0 ? 3.2 : -10.8, s > 0 ? 10.8 : -3.2, false, { door: s > 0 ? 0 : 1 });
}
// 對角狙擊平台
box('platform', -20.5, -14, 0, 1.5, -14, -8.5);
for (let i = 0; i < 4; i++) box('stair', -14 + (3 - i) * 0.55, -14 + (4 - i) * 0.55, 0, 0.3 * (i + 1), -12.6, -10, true, { step: i });
box('low', -19.2, -15.4, 1.5, 2.45, -8.9, -8.5);
box('low', -14.4, -14, 1.5, 2.45, -14, -12.6);
// 另一對角的斷牆
box('wall', -17, -13, 0, 3, 9.1, 9.9);
box('wall', -13.8, -13, 0, 2.6, 9.9, 12.6);
// 庭院掩體
box('low', -10, -9.2, 0, 1.1, -1.8, 1.8);
box('wall', -10, -7, 0, 2.8, -6.4, -5.6);
box('rubble', -9.6, -8, 0, 1.2, 6.4, 8);
box('rubble', -17.4, -16.2, 0, 0.95, 3.6, 4.8);
cyl('pillar', -5.4, 4, 0, 6, 0.6);
cyl('pillar', -5.4, -4, 0, 6, 0.6);
cyl('pillar', -12.6, 4.4, 0, 6, 0.6);
cyl('pillar_broken', -13.2, -4.6, 0, 2.6, 0.6);
// 邊緣矮護欄，留缺口可被擊落
box('parapet', -21, -14.5, 0, 0.8, 14.5, 15);
box('parapet', -9.5, -4, 0, 0.8, 14.5, 15);
box('parapet', -12, -6, 0, 0.8, -15, -14.5);
box('parapet', -22, -21.5, 0, 0.8, -4, 4);
const out = {
  bounds: { minX: -22, maxX: 22, minZ: -15, maxZ: 15 }, killY: -14,
  boxes, cylinders, doors,
  spawns: [{ x: -18.5, y: 0, z: 0, yaw: Math.PI / 2 }, { x: 18.5, y: 0, z: 0, yaw: -Math.PI / 2 }],
  perches: [{ x: -16.5, y: 1.5, z: -10 }, { x: 16.5, y: 1.5, z: 10 }, { x: -1.8, y: 1.8, z: 2.2 }, { x: 1.8, y: 1.8, z: -2.2 }, { x: -15, y: 0, z: 11.5 }, { x: 15, y: 0, z: -11.5 }],
};
writeFileSync(new URL('../src/layout.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(boxes.length, 'boxes', cylinders.length, 'cylinders', doors.length, 'doors');
