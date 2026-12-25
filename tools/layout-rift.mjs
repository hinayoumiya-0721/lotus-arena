// 產生 src/layout-rift.json：召喚峽谷（中路河道）。場景（stage-rift.js）與遊戲碰撞、AI 導航共用這一份。
// 座標：three.js（Y 向上，公尺）。x 往東、z 往南；整張圖以原點 180 度旋轉對稱：(x, z) ↔ (-x, -z)。
//   橫向是中路石磚，縱向是蜿蜒的淺河（河床 y=0，兩岸 y=0.4），河的兩端是龍坑（北）與巴龍坑（南）。
import { writeFileSync } from 'node:fs';
const boxes = [], cylinders = [], r3 = v => Math.round(v * 1000) / 1000;
const put = (kind, x0, x1, y0, y1, z0, z1, extra) => boxes.push({ kind, x: r3((x0 + x1) / 2), y: r3((y0 + y1) / 2), z: r3((z0 + z1) / 2), sx: r3(x1 - x0), sy: r3(y1 - y0), sz: r3(z1 - z0), ...extra });
// 每個物件都連同旋轉對稱的另一個一起放
const pair = (kind, x0, x1, y0, y1, z0, z1, extra = {}) => { put(kind, x0, x1, y0, y1, z0, z1, extra); put(kind, -x1, -x0, y0, y1, -z1, -z0, { ...extra, ...(extra.brk != null ? { brk: extra.brk + 1 } : {}), flip: true }); };
const cyl = (kind, x, z, y0, y1, r) => { cylinders.push({ kind, x, z, y0, y1, r }); cylinders.push({ kind, x: -x, z: -z, y0, y1, r }); };
const L = 0.4, HIGH = 2.4, PIT = 9.75, HALF = 3.4;                 // 岸、高台、坑口位置、河的半寬
const river = z => 1.5 * Math.sin(z * Math.PI / 15);                // 河道中心線

put('floor', -32, 32, -1.5, 0, -25, 25, {});
// 外圍峭壁：碰撞到 16 公尺，炸飛也出不去
put('wall', -23, -22, 0, 16, -16, 16, { look: 'outer' }); put('wall', 22, 23, 0, 16, -16, 16, { look: 'outer' });
put('wall', -22, 22, 0, 16, -16, -15, { look: 'outer' }); put('wall', -22, 22, 0, 16, 15, 16, { look: 'outer' });

// 兩岸：沿著河道一段一段排，西岸由旋轉對稱產生
const N = 13, S = PIT * 2 / N;
for (let i = 0; i < N; i++) { const z0 = -PIT + i * S, c = river(z0 + S / 2); pair('stair', c + HALF, 22, 0, L, z0, z0 + S, { look: 'bank' }); }
pair('stair', 5.4, 22, 0, L, -15, -PIT, { look: 'bank' }); pair('stair', -22, -5.4, 0, L, -15, -PIT, { look: 'bank' });
// 中路下河的石坡：中間多一階，走起來比較順
pair('stair', 2.5, 3.4, 0, 0.2, -2.7, 2.7, { look: 'ford' });

// 龍坑／巴龍坑：半開的拱形峭壁，正面對河、側面另有一個出口
pair('wall', -7, -5.4, 0, 9, -15, -PIT, { look: 'pit', vis: 5 });
pair('wall', 5.4, 7, 0, 9, -12.2, -PIT, { look: 'pit', vis: 5 }); pair('wall', 5.4, 7, 3.5, 9, -15, -12.2, { look: 'pitarch', vis: 5 });
pair('wall', -5.4, -3, 0, 9, -10.7, -9.4, { look: 'pit', vis: 4.7 }); pair('wall', 3, 5.4, 0, 9, -10.7, -9.4, { look: 'pit', vis: 4.7 });
pair('wall', -3, 3, 3.7, 9, -10.7, -9.4, { look: 'pitarch', vis: 5 });

// 隔開中路與野區的岩脊（西北、東南）；高台（東北、西南），東側有石階
pair('wall', -15.2, -8, L, 4.4, -7.2, -5.8, { look: 'ridge', vis: 3.7 });
pair('platform', 6.9, 12.4, 0, HIGH, -10.4, -6.4, { look: 'high' });
for (let i = 0, n = 9, w = 4.3 / n; i < n; i++) pair('ramp', 12.4 + i * w, 12.4 + (i + 1) * w, 0, r3(HIGH - (HIGH - L) * (i + 1) / (n + 1)), -9.6, -7.2, { step: i, look: 'step' });

// 外塔（廢墟，只當掩體）：低基座走得上去，塔身擋子彈
cyl('plinth', 12, -0.8, L, 0.8, 2); cyl('turret', 12, -0.8, L, 6.4, 1.25);
pair('low', 7.4, 8, L, 1.45, 0.6, 2.8, { look: 'rubble' }); pair('low', 15.8, 16.4, L, 1.45, -4.6, -2.4, { look: 'rubble' });
// 青苔石塊：打得碎，新回合還原
pair('concrete', 5.9, 7.1, L, L + 1.2, 3.5, 4.7, { look: 'light', brk: 0, light: true });
cyl('tree', -17.6, -10.2, L, 5, 0.4); cyl('tree', -13.2, -11.8, L, 5, 0.4); cyl('tree', -10.4, -9.6, L, 5, 0.4); cyl('tree', 18.4, -12.4, L, 5, 0.4); cyl('tree', 19, -6.4, L, 5, 0.4);
cyl('rock', 1.1, -4.4, 0, 1, 0.55);

const brush = (x0, x1, z0, z1) => ({ x0, x1, z0, z1, y: L });
const turn = b => brush(-b.x1, -b.x0, -b.z1, -b.z0);
const long = brush(4.6, 9.6, -5.3, -3.6), corner = brush(-7.7, -5.1, -9.3, -7.2);
const out = {
  bounds: { minX: -22, maxX: 22, minZ: -15, maxZ: 15 }, killY: -14, boxes, cylinders, doors: [],
  spawns: [{ x: -18.5, y: L, z: 0, yaw: Math.PI / 2 }, { x: 18.5, y: L, z: 0, yaw: -Math.PI / 2 }],
  brushes: [long, turn(long), corner, turn(corner)],
  plants: [{ kind: 'cone', x: 4.5, y: L, z: -7.9 }, { kind: 'cone', x: -4.5, y: L, z: 7.9 }, { kind: 'fruit', x: -2.3, y: 0, z: -5.4 }, { kind: 'fruit', x: 2.3, y: 0, z: 5.4 }],
  rune: { x: 0, y: 0, z: 0, r: 1.7 },                 // 河中央的符文石：按 F 打出問號
  river: Array.from({ length: 21 }, (_, i) => { const z = -PIT + i * PIT / 10; return [r3(z), r3(river(z))]; }), half: HALF, pit: PIT,
  // AI：駐點（遠程角選點加分）與路線（隨機偏好，讓走位不固定）
  waypoints: [
    { x: 9.4, y: HIGH, z: -8.4, w: 1.3, role: 'high' }, { x: -9.4, y: HIGH, z: 8.4, w: 1.3, role: 'high' }, { x: 14.6, y: L, z: 0.8, w: 1, role: 'turret' }, { x: -14.6, y: L, z: -0.8, w: 1, role: 'turret' },
    { x: 0.6, y: 0, z: -7.4, w: 0.8, role: 'river' }, { x: -0.6, y: 0, z: 7.4, w: 0.8, role: 'river' }, { x: 2, y: 0, z: -12.6, w: 0.5, role: 'pit' }, { x: -2, y: 0, z: 12.6, w: 0.5, role: 'pit' },
    { x: -6.4, y: L, z: -4, w: 0.8, role: 'lane' }, { x: 6.4, y: L, z: 5.6, w: 0.8, role: 'lane' },
  ],
  routes: [{ zone: 1, x0: -4, x1: 4, z0: -3, z1: 3 }, { zone: 4, x0: -5, x1: 5, z0: -9.4, z1: -3 }, { zone: 5, x0: -5, x1: 5, z0: 3, z1: 9.4 }, { zone: 2, x0: -5.4, x1: 7, z0: -15, z1: -9.4 }, { zone: 3, x0: -7, x1: 5.4, z0: 9.4, z1: 15 }],
};
writeFileSync(new URL('../src/layout-rift.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(boxes.length, 'boxes', cylinders.length, 'cylinders');
