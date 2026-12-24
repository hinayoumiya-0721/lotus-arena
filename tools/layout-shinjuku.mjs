// 產生 src/layout-shinjuku.json：新宿地圖，Blender 場景與遊戲碰撞共用。
// 座標：three.js（Y 向上，公尺）。整張地圖對原點點對稱 (x,z)->(-x,-z)。
// 只寫西半邊，box/cyl 會自動放上對稱的另一半。
import { writeFileSync } from 'node:fs';
const boxes = [], cylinders = [];
const r3 = v => Math.round(v * 1000) / 1000;
function box(kind, x0, x1, y0, y1, z0, z1, extra = {}, sym = true) {
  const { brk, ...rest } = extra;
  const put = (a, b, c, d, m) => boxes.push({ kind, x: r3((a + b) / 2), y: r3((y0 + y1) / 2), z: r3((c + d) / 2), sx: r3(b - a), sy: r3(y1 - y0), sz: r3(d - c), ...rest, ...(brk == null ? {} : { brk: brk + (m ? 1 : 0) }), ...(m ? { mirrored: true } : {}) });
  put(x0, x1, z0, z1);
  if (sym) put(-x1, -x0, -z1, -z0, true);
}
function cyl(kind, x, z, y0, y1, r, extra = {}) {
  cylinders.push({ kind, x, z, y0, y1, r, ...extra });
  cylinders.push({ kind, x: -x, z: -z, y0, y1, r, ...extra, mirrored: true });
}
// 地板：比活動範圍每邊多 10 m，頂面 y=0
box('floor', -32, 32, -1.5, 0, -25, 25, {}, false);
// 結界：隱形氣牆，內側面貼齊 bounds
box('veil', -23, -22, 0, 14, -16, 16);
box('veil', -22, 22, 0, 14, -16, -15);

// 低樓商店平台（西北／東南），兩端階梯
box('platform', -14, -6, 0, 1.65, -15, -10.6);
for (let i = 0; i < 6; i++) {
  box('stair', -14 - (6 - i) * 0.36, -14 - (5 - i) * 0.36, 0, r3(0.275 * (i + 1)), -15, -13, { step: i });
  box('stair', -6 + (5 - i) * 0.36, -6 + (6 - i) * 0.36, 0, r3(0.275 * (i + 1)), -15, -13, { step: i });
}
box('low', -12.6, -9.4, 1.65, 2.6, -10.95, -10.6);
box('vending', -10.6, -9.5, 1.65, 3.55, -15, -14.2);

// 塌陷天橋（西南／東北）：橋面 2.75 m，東端塌成斜坡，西端是樓梯，橋下可通行
const D = 2.75;
box('bridge', -16, -8.5, D - 0.35, D, 9.4, 12.4);
for (let i = 0; i < 18; i++) box('ramp', -8.5 + (17 - i) * 0.36, -8.5 + (18 - i) * 0.36, 0, r3(D * (i + 1) / 18), 9.4, 12.4, { step: i });
for (let i = 0; i < 10; i++) box('stair', -16 - (10 - i) * 0.32, -16 - (9 - i) * 0.32, 0, r3(D * (i + 1) / 11), 9.4, 12.4, { step: i });
box('rail', -16, -8.5, D, D + 0.95, 12.25, 12.4);
box('rail', -15.6, -12.6, D, D + 0.95, 9.4, 9.55);
cyl('pillar', -14.2, 10.9, 0, D - 0.35, 0.45);
cyl('pillar', -10.6, 10.9, 0, D - 0.35, 0.45);

// 車輛：出生點前的轎車（車身＋車艙）、側翻廂型車
box('car', -14.4, -12.6, 0, 0.95, -2.2, 2.2, { car: 'sedan' });
box('car', -14.3, -12.7, 0.95, 1.45, -1.0, 1.3, { car: 'sedan', part: 'cabin' });
box('car', -4, 0.6, 0, 1.8, 6.2, 8, { car: 'van' });

// 可破壞：0/1 混凝土塊，2/3 計程車
box('breakable', -9, -7.4, 0, 1.5, 2, 4.2, { brk: 0 });
box('breakable', -10.6, -6.2, 0, 0.95, -6.4, -4.6, { brk: 2, car: 'taxi' });
box('breakable', -9.4, -7.1, 0.95, 1.45, -6.3, -4.7, { brk: 2, car: 'taxi', part: 'cabin' });

// 混凝土掩體與護欄
box('concrete', -14.4, -12.4, 0, 1.7, -8.2, -7);
box('concrete', -20.2, -18.4, 0, 1.5, 5, 6.4);
box('low', -20.6, -17.8, 0, 1, -6.5, -5.9);
box('low', -13.5, -12.9, 0, 1, 4.8, 7.4);
box('concrete', -0.2, 1.3, 0, 1.3, 13.2, 15);
box('metal', -12.2, -10.4, 0, 1.25, 13.9, 15);
// 路燈、紅綠燈（碰撞只到 2.6 m，上段是彎折的細桿外觀）
cyl('lamp', -16.4, -9.6, 0, 2.6, 0.13, { type: 'lamp' });
cyl('lamp', -6.3, 5.8, 0, 2.6, 0.13, { type: 'signal' });

const sp = (x, z, y = 0) => [{ x, y, z }, { x: -x, y, z: -z }];
const out = {
  bounds: { minX: -22, maxX: 22, minZ: -15, maxZ: 15 }, killY: -14,
  boxes, cylinders, doors: [],
  spawns: [{ x: -18.5, y: 0, z: 0, yaw: Math.PI / 2 }, { x: 18.5, y: 0, z: 0, yaw: -Math.PI / 2 }],
  perches: [...sp(-13.8, 10.4, D), ...sp(-10.8, -11.7, 1.65), ...sp(-10.2, 3.1), ...sp(-15.4, -7.6)],
};
writeFileSync(new URL('../src/layout-shinjuku.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(boxes.length, 'boxes', cylinders.length, 'cylinders');
