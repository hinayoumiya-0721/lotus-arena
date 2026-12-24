// 導航（純邏輯）：高度格點、跳躍／落下連結、分批 A* 與距離場、路徑跟隨、穿越旋轉石門。
import { createWorld, STEP_UP } from './world.js';
import { GRAVITY, DT } from './sim.js';

const CELL = 0.5;          // 細格邊長
const PAD = 16;            // 場外延伸格數（給「離邊緣多遠」使用）
const EDGE_MIN = 0.55;     // 路徑離深淵的最小距離
const COARSE = 4;          // 粗格 = 4 細格（2 m），用於可視性與選點
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const terrains = new WeakMap(), navs = new WeakMap();

// 與角色無關的地形：到深淵的帶號距離（場內為正）
function getTerrain(layout) {
  let t = terrains.get(layout);
  if (t) return t;
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const nx = Math.round((maxX - minX) / CELL), nz = Math.round((maxZ - minZ) / CELL);
  const px = nx + PAD * 2, pz = nz + PAD * 2, ox = minX - PAD * CELL, oz = minZ - PAD * CELL;
  const land = new Uint8Array(px * pz), edge = new Float32Array(px * pz), world = createWorld(layout);
  for (let j = 0; j < pz; j++) for (let i = 0; i < px; i++) {
    if (world.groundAt(ox + (i + 0.5) * CELL, oz + (j + 0.5) * CELL, 0.01, 100) > -1) land[j * px + i] = 1;
  }
  const rims = [[], []];
  for (let j = 1; j < pz - 1; j++) for (let i = 1; i < px - 1; i++) {
    const k = j * px + i, v = land[k];
    if (land[k - 1] !== v || land[k + 1] !== v || land[k - px] !== v || land[k + px] !== v) rims[v].push(i, j);
  }
  for (let j = 0; j < pz; j++) for (let i = 0; i < px; i++) {
    const k = j * px + i, rim = rims[1 - land[k]];
    let best = 1e9;
    for (let q = 0; q < rim.length; q += 2) {
      const dx = Math.max(0, Math.abs(i - rim[q]) - 0.5), dz = Math.max(0, Math.abs(j - rim[q + 1]) - 0.5), d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    edge[k] = Math.sqrt(best) * CELL * (land[k] ? 1 : -1);
  }
  t = {
    nx, nz, minX, minZ, world,
    edgeAt(x, z) {
      const u = (x - ox) / CELL - 0.5, v = (z - oz) / CELL - 0.5;
      if (!(u >= 0 && v >= 0 && u < px - 1 && v < pz - 1)) return -8;
      const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * px + i;
      return (edge[k] * (1 - a) + edge[k + 1] * a) * (1 - b) + (edge[k + px] * (1 - a) + edge[k + px + 1] * a) * b;
    },
    // 往場內的單位方向，寫入 out
    inward(x, z, out) {
      let gx = t.edgeAt(x + 0.6, z) - t.edgeAt(x - 0.6, z), gz = t.edgeAt(x, z + 0.6) - t.edgeAt(x, z - 0.6), l = Math.hypot(gx, gz);
      if (l < 0.05) { gx = -x; gz = -z; l = Math.hypot(gx, gz) || 1; }
      out.x = gx / l; out.z = gz / l;
      return out;
    },
  };
  terrains.set(layout, t);
  return t;
}

// gone：已碎掉的掩體編號（由小到大）。每種組合各有一份導航，由前一份局部更新，不必整張重算
export function getNav(layout, def, gone = []) {
  let m = navs.get(layout);
  if (!m) navs.set(layout, m = new Map());
  const key = `${def.r}|${def.h}|${def.jump}|${gone.join()}`;
  if (!m.has(key)) m.set(key, gone.length ? buildNav(layout, def, gone, getNav(layout, def, gone.slice(0, -1))) : buildNav(layout, def));
  return m.get(key);
}
// 目前場上已碎掉的掩體編號
export function brokenCovers(world) {
  const left = new Set(world.boxes.map(b => b.brk));
  return [...new Set(world.layout.boxes.map(b => b.brk ?? -1))].filter(k => k >= 0 && !left.has(k)).sort((a, b) => a - b);
}

// 每個平面格最多兩層（例如天橋下與橋面）：節點編號 = 格 + 層 × nc
function buildNav(full, def, gone = [], prev = null) {
  const veil = full.boxes.some(b => b.kind === 'veil');
  const T = getTerrain(full), { nx, nz, minX, minZ, edgeAt } = T, nc = nx * nz, { r, h } = def;
  const lost = b => b.brk != null && gone.includes(b.brk), layout = gone.length ? { ...full, boxes: full.boxes.filter(b => !lost(b)) } : full;
  const world = gone.length ? createWorld(layout) : T.world;
  const n = nc * 2, y = new Float32Array(n).fill(NaN), edge = new Float32Array(n), base = new Float32Array(n).fill(1);
  const doorOf = new Uint8Array(n), zone = new Uint8Array(n), adj = new Int32Array(n * 8).fill(-1);
  const X = new Float32Array(n), Z = new Float32Array(n);
  // 局部更新：只重算剛碎掉的掩體附近
  const cut = prev ? full.boxes.filter(b => b.brk === gone[gone.length - 1]) : [];
  const near = (i, m) => !prev || cut.some(b => Math.abs(X[i] - b.x) < b.sx / 2 + m && Math.abs(Z[i] - b.z) < b.sz / 2 + m);
  const jumpRise = def.jump * def.jump / (2 * GRAVITY) - def.jump * DT / 2 + 0.12 - 0.14;

  // 水平距離 q 內、與 [lo,hi] 高度重疊的牆體
  const walled = (x, z, lo, hi, q) => {
    for (const b of layout.boxes) {
      if (b.y + b.sy / 2 <= lo || b.y - b.sy / 2 >= hi) continue;
      const dx = Math.max(0, Math.abs(x - b.x) - b.sx / 2), dz = Math.max(0, Math.abs(z - b.z) - b.sz / 2);
      if (dx * dx + dz * dz < q * q) return true;
    }
    for (const c of layout.cylinders) if (c.y1 > lo && c.y0 < hi && Math.hypot(x - c.x, z - c.z) < q + c.r) return true;
    return false;
  };

  const tops = [];
  for (const b of layout.boxes) if (b.kind !== 'rail' && b.kind !== 'veil') tops.push(b.y + b.sy / 2);
  for (const c of layout.cylinders) tops.push(c.y1);
  tops.sort((a, b) => a - b);
  for (let i = 0; i < nc; i++) {
    const x = X[i] = X[i + nc] = minX + (i % nx + 0.5) * CELL, z = Z[i] = Z[i + nc] = minZ + (Math.floor(i / nx) + 0.5) * CELL;
    edge[i] = edge[i + nc] = edgeAt(x, z);
    if (!near(i, 1.5)) { for (const k of [i, i + nc]) { y[k] = prev.raw.y[k]; base[k] = prev.raw.base[k]; doorOf[k] = prev.doorOf[k]; zone[k] = prev.zone[k]; } continue; }
    if (edge[i] < EDGE_MIN) continue;
    let last = -Infinity;
    for (const t of tops) {
      if (y[i] === y[i] && t < y[i] + h) continue;
      if (t - last < 1e-4) continue;
      last = t;
      if (Math.abs(world.groundAt(x, z, r * 0.45, t + STEP_UP) - t) > 1e-3) continue;
      if (world.groundAt(x, z, 0.01, t + STEP_UP) < t - 0.35) continue;   // 圓心懸空，容易滑落
      if (walled(x, z, t + STEP_UP, t + h, r + 0.04)) continue;
      if (y[i] !== y[i]) { y[i] = t; continue; }
      y[i + nc] = t;
      break;
    }
    if (y[i + nc] === y[i + nc] && walled(x, z, y[i + nc] + STEP_UP, y[i + nc] + h, r + 0.4)) base[i + nc] += 0.35;
    if (Number.isNaN(y[i])) continue;
    if (walled(x, z, y[i] + STEP_UP, y[i] + h, r + 0.4)) base[i] += 0.35;
    if (edge[i] < 2.4) base[i] += (2.4 - edge[i]) * 0.7;
    if (veil) { const g = Math.min(nx * CELL / 2 - Math.abs(x - minX - nx * CELL / 2), nz * CELL / 2 - Math.abs(z - minZ - nz * CELL / 2)) - r; if (g < 1) base[i] += (1 - g) * 2.5; }      // 結界會扣血，走遠一點
    for (const q of layout.hot || []) if (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1) base[i] += q.w;      // 容易被架槍的火線，走遠一點
    for (const d of layout.doors) {
      if (Math.abs(x - d.x) < d.t / 2 + r + 0.06 && Math.abs(z - d.z) < d.r) doorOf[i] = d.id + 1;
      if (Math.abs(x - d.x) < 1.2 && Math.abs(z - d.z) < d.r) zone[i] = 2 + d.id;
    }
    if (layout.routes) zone[i] = layout.routes.find(q => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1)?.zone || 0;
    else if (!zone[i] && Math.abs(x) < 3) zone[i] = Math.abs(z) < 3.6 ? 1 : z > 10 ? 4 : z < -10 ? 5 : 0;
  }

  // 不可站立的格子：附近障礙的頂高（區分「真的有牆」與「只是台階邊緣」）
  const raw = { y: y.slice(), base: base.slice() }, wallTop = new Float32Array(nc).fill(-9);
  for (let i = 0; i < nc; i++) {
    if (!near(i, 1.5)) { wallTop[i] = prev.raw.wallTop[i]; continue; }
    if (!Number.isNaN(y[i])) continue;
    for (const b of layout.boxes) if (b.y - b.sy / 2 < 3 && Math.hypot(Math.max(0, Math.abs(X[i] - b.x) - b.sx / 2), Math.max(0, Math.abs(Z[i] - b.z) - b.sz / 2)) < r * 0.9) wallTop[i] = Math.max(wallTop[i], b.y + b.sy / 2);
    for (const c of layout.cylinders) if (Math.hypot(X[i] - c.x, Z[i] - c.z) < r * 0.9 + c.r) wallTop[i] = Math.max(wallTop[i], c.y1);
  }

  const ok = i => i >= 0 && !Number.isNaN(y[i]);
  const at = (cx, cz) => (cx < 0 || cz < 0 || cx >= nx || cz >= nz ? -1 : cz * nx + cx);
  // 兩格高差超過一階時，沿途取樣確認是不是連續樓梯
  const stairs = (a, b) => {
    if (Math.abs(y[a] - y[b]) > 0.8) return false;
    let g = y[a];
    for (let s = 1; s <= 6; s++) { const v = world.groundAt(X[a] + ((X[b] - X[a]) * s) / 6, Z[a] + ((Z[b] - Z[a]) * s) / 6, r * 0.45, g + STEP_UP); if (Math.abs(v - g) > STEP_UP - 0.1) return false; g = v; }
    return Math.abs(g - y[b]) < 0.05;
  };
  const stepOK = (a, b) => ok(b) && (Math.abs(y[a] - y[b]) <= STEP_UP - 0.01 || stairs(a, b));
  const stepTo = (a, cx, cz) => { const c = at(cx, cz); return c < 0 ? -1 : stepOK(a, c) ? c : stepOK(a, c + nc) ? c + nc : -1; };
  for (let i = 0; i < n; i++) {
    if (!near(i, 2.5)) { base[i] = prev.base[i]; for (let k = i * 8; k < i * 8 + 8; k++) adj[k] = prev.adj[k]; continue; }
    if (!ok(i)) continue;
    const cx = i % nx, cz = Math.floor((i % nc) / nx);
    for (let k = 0; k < 8; k++) {
      const b = stepTo(i, cx + DIRS[k][0], cz + DIRS[k][1]);
      if (b < 0) continue;
      if (k > 3 && (stepTo(i, cx + DIRS[k][0], cz) < 0 || stepTo(i, cx, cz + DIRS[k][1]) < 0)) continue;
      adj[i * 8 + k] = b;
    }
    // 台階側邊與高台邊緣容易滑落，走中間比較自然
    if (y[i] > 0.1) for (let k = 0; k < 4; k++) if (adj[i * 8 + k] < 0) { base[i] += 0.6; break; }
  }

  // 連結：1 = 往上跳、2 = 往下跳
  const heads = new Int32Array(n + 1), to = [], type = [], cost = [];
  for (let i = 0; i < n; i++) {
    heads[i] = to.length;
    if (!near(i, 3.7)) { const p = prev.raw; for (let k = p.heads[i]; k < p.heads[i + 1]; k++) { to.push(p.to[k]); type.push(p.type[k]); cost.push(p.cost[k]); } continue; }
    if (!ok(i)) continue;
    const cx = i % nx, cz = Math.floor((i % nc) / nx);
    for (let k = 0; k < 8; k++) {
      if (adj[i * 8 + k] >= 0) continue;
      const len = k > 3 ? CELL * Math.SQRT2 : CELL;
      for (let s = 1; s * len <= 3; s++) {
        let b = at(cx + DIRS[k][0] * s, cz + DIRS[k][1] * s);
        if (b < 0 || edgeAt(X[b], Z[b]) < 0.3) break;
        if (ok(b + nc) && y[b + nc] - y[i] <= jumpRise) b += nc;
        if (!ok(b)) continue;
        const dy = y[b] - y[i], top = Math.max(y[i], y[b]);
        if (Math.abs(dy) <= STEP_UP || dy > jumpRise || (dy < 0 && edge[b] < 1.6)) break;
        let free = true;
        for (let q = 0; q <= s * len && free; q += 0.2) free = !walled(X[i] + (DIRS[k][0] * q * CELL) / len, Z[i] + (DIRS[k][1] * q * CELL) / len, top + 0.1, top + h, r + 0.02);
        if (free) { to.push(b); type.push(dy > 0 ? 1 : 2); cost.push(s * len + (dy > 0 ? 1.4 : 0.4)); }
        break;
      }
    }
  }
  heads[n] = to.length;

  // 只留下從出生點走得到的格子
  const seen = new Uint8Array(n), stack = [];
  for (const s of layout.spawns) { const i = at(Math.floor((s.x - minX) / CELL), Math.floor((s.z - minZ) / CELL)); if (ok(i)) { seen[i] = 1; stack.push(i); } }
  while (stack.length) {
    const i = stack.pop();
    for (let k = 0; k < 8; k++) { const b = adj[i * 8 + k]; if (b >= 0 && !seen[b]) { seen[b] = 1; stack.push(b); } }
    for (let k = heads[i]; k < heads[i + 1]; k++) if (!seen[to[k]]) { seen[to[k]] = 1; stack.push(to[k]); }
  }
  for (let i = 0; i < n; i++) if (!seen[i]) y[i] = NaN;
  const upper = y.subarray(nc).some(v => v === v);

  // 粗格代表點與可視表（石門視為關閉），逐列延遲計算
  const mx = Math.ceil(nx / COARSE), mz = Math.ceil(nz / COARSE), coarse = new Uint16Array(n), nr = mx * mz * (upper ? 2 : 1), rep = new Int32Array(nr).fill(-1);
  const repD = new Float32Array(nr).fill(1e9);
  for (let i = 0; i < n; i++) {
    if (i >= nc && !upper) break;
    const cx = i % nx, cz = Math.floor((i % nc) / nx), c = coarse[i] = Math.floor(cz / COARSE) * mx + Math.floor(cx / COARSE) + (i >= nc ? mx * mz : 0);
    if (!ok(i) || doorOf[i]) continue;
    const d = Math.hypot(cx % COARSE - 1.5, cz % COARSE - 1.5);
    if (d < repD[c]) { repD[c] = d; rep[c] = i; }
  }
  const rows = new Array(nr).fill(null), none = new Uint8Array(nr);

  const nav = {
    n, nx, nz, X, Z, y, edge, base, doorOf, zone, adj, heads, to: Int32Array.from(to), type: Uint8Array.from(type), cost: Float32Array.from(cost),
    coarse, rep, mx, mz, edgeAt, inward: T.inward, def, upper,
    raw: { y: raw.y, base: raw.base, wallTop, heads, to, type, cost },
    // py：有上下兩層時用來選高度最接近的一層
    cellAt(x, z, py) {
      const cx = Math.floor((x - minX) / CELL), cz = Math.floor((z - minZ) / CELL);
      if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) return -1;
      const i = cz * nx + cx;
      return upper && py !== undefined && nav.valid(i + nc) && (!nav.valid(i) || Math.abs(y[i + nc] - py) < Math.abs(y[i] - py)) ? i + nc : i;
    },
    // a、b 是否為相鄰且走得過去的格子
    linked(a, b) { for (let k = 0; k < 8; k++) if (adj[a * 8 + k] === b) return true; return false; },
    valid: i => i >= 0 && y[i] === y[i],
    // 最近的可站立格；偏好高度接近 py 的
    nearest(x, z, py = 0, range = 8) {
      const i0 = nav.cellAt(x, z, py);
      if (nav.valid(i0) && Math.abs(y[i0] - py) < 0.6) return i0;
      const cx = Math.floor((x - minX) / CELL), cz = Math.floor((z - minZ) / CELL);
      let best = -1, bd = 1e9;
      for (let b = Math.max(0, cz - range); b <= Math.min(nz - 1, cz + range); b++) for (let a = Math.max(0, cx - range); a <= Math.min(nx - 1, cx + range); a++) {
       for (let i = b * nx + a; i < n; i += nc) {
        if (y[i] !== y[i]) continue;
        const d = Math.hypot(X[i] - x, Z[i] - z) + Math.max(0, Math.abs(y[i] - py) - 0.3) * 1.5;
        if (d < bd) { bd = d; best = i; }
       }
      }
      return best;
    },
    // 直線可否步行（不經過石門、不跳躍）
    walkLine(x0, z0, y0, x1, z1) {
      const L = Math.hypot(x1 - x0, z1 - z0), k = Math.max(1, Math.ceil(L / 0.22));
      let h0 = y0, prev = -1;
      for (let s = 0; s <= k; s++) {
        const i = nav.cellAt(x0 + ((x1 - x0) * s) / k, z0 + ((z1 - z0) * s) / k, h0), was = prev;
        if (i === prev) continue;
        prev = i;
        if (s * 0.22 < 0.4 && !nav.valid(i)) continue;   // 起點可能貼牆
        if (!nav.valid(i) || doorOf[i] || (Math.abs(y[i] - h0) > STEP_UP && !(was >= 0 && nav.linked(was, i)))) return false;
        h0 = y[i];
      }
      return true;
    },
    // 沿方向直衝：回傳可跑距離；out.void 表示盡頭是深淵
    run(x0, z0, y0, dx, dz, max, out) {
      let h0 = y0;
      out.void = false;
      for (let s = 0.3; s <= max; s += 0.3) {
        const x = x0 + dx * s, z = z0 + dz * s;
        if (edgeAt(x, z) < 0.1) { out.void = true; return s; }
        const i = nav.cellAt(x, z, h0);
        if (!nav.valid(i)) { if (s < 0.5 || wallTop[i % nc] - h0 <= STEP_UP) continue; return s; }
        if (doorOf[i] || y[i] - h0 > STEP_UP) return s;
        h0 = y[i];
      }
      return max;
    },
    // 從粗格 c 的眼睛高度看得到哪些粗格
    visRow(c) {
      if (c < 0 || rep[c] < 0) return none;
      if (rows[c]) return rows[c];
      const row = rows[c] = new Uint8Array(mx * mz), a = rep[c];
      for (let k = 0; k < row.length; k++) if (rep[k] >= 0) row[k] = world.clear(X[a], y[a] + 1.6, Z[a], X[rep[k]], y[rep[k]] + 1.15, Z[rep[k]]) ? 1 : 0;
      return row;
    },
  };
  // 地圖指定的駐點（高處、掩體旁）：遠程電腦選落腳點時會另外考慮
  nav.spots = (full.waypoints || []).map(q => ({ i: nav.nearest(q.x, q.z, q.y, 2), w: q.w, role: q.role })).filter(q => q.i >= 0);
  nav.danger = i => { let s = 0; for (const q of full.hot || []) if (X[i] > q.x0 && X[i] < q.x1 && Z[i] > q.z0 && Z[i] < q.z1) s += q.w; return s; };
  return nav;
}

// zone：0 一般、1 中央高台、2/3 石門、4/5 側邊窄道
export const navOptions = () => ({ zoneW: [1, 1, 1, 1, 1, 1], doorCost: [6, 6], noDoors: false, expRow: null, expW: 0, avoidX: 0, avoidZ: 0, avoidR: 0, avoidW: 0, edgeW: 0 });

// 分批搜尋；goal = -1 時算出整張距離場
export function createSearch(nav) {
  const { n, X, Z, adj, heads, to, type, cost, base, zone, doorOf, coarse, edge } = nav;
  const g = new Float32Array(n), f = new Float32Array(n), from = new Int32Array(n), via = new Uint8Array(n), mark = new Uint32Array(n), pos = new Int32Array(n), heap = new Int32Array(n);
  let size = 0, gen = 0, goal = -1, o = null;
  const up = i => {
    const v = heap[i], fv = f[v];
    while (i > 0) { const p = (i - 1) >> 1, w = heap[p]; if (f[w] <= fv) break; heap[i] = w; pos[w] = i; i = p; }
    heap[i] = v; pos[v] = i;
  };
  const down = i => {
    const v = heap[i], fv = f[v];
    for (;;) {
      let c = i * 2 + 1;
      if (c >= size) break;
      if (c + 1 < size && f[heap[c + 1]] < f[heap[c]]) c++;
      if (f[heap[c]] >= fv) break;
      heap[i] = heap[c]; pos[heap[i]] = i; i = c;
    }
    heap[i] = v; pos[v] = i;
  };
  const hEst = i => {
    if (goal < 0) return 0;
    const a = Math.abs(X[i] - X[goal]), b = Math.abs(Z[i] - Z[goal]);
    return a > b ? a + b * 0.4142 : b + a * 0.4142;
  };
  function relax(a, b, len, kind) {
    if (mark[b] === gen + 1) return;
    let c = base[b] * o.zoneW[zone[b]];
    if (o.expW && o.expRow && o.expRow[coarse[b]]) c += o.expW;
    if (o.edgeW && edge[b] < 5) c += (5 - edge[b]) * o.edgeW;
    if (o.avoidR) {
      const dx = X[b] - o.avoidX, dz = Z[b] - o.avoidZ, q = dx * dx + dz * dz;
      if (q < o.avoidR * o.avoidR) c += o.avoidW * (1 - Math.sqrt(q) / o.avoidR);
    }
    let v = g[a] + len * c;
    if (doorOf[b] && !doorOf[a]) { if (o.noDoors) return; v += o.doorCost[doorOf[b] - 1]; }
    if (mark[b] === gen) { if (v >= g[b]) return; } else { mark[b] = gen; pos[b] = size; heap[size++] = b; }
    g[b] = v; f[b] = v + hEst(b); from[b] = a; via[b] = kind; up(pos[b]);
  }
  const s = {
    active: false, g,
    reached: i => mark[i] === gen + 1,
    begin(start, target, opts) {
      gen += 2; size = 0; goal = target; o = opts; s.active = start >= 0;
      if (!s.active) return;
      g[start] = 0; f[start] = hEst(start); from[start] = -1; via[start] = 0; mark[start] = gen; heap[size++] = start; pos[start] = 0;
    },
    // 回傳 0 進行中、1 完成、-1 找不到
    run(budget) {
      while (budget-- > 0) {
        if (!size) { s.active = false; return goal < 0 ? 1 : -1; }
        const a = heap[0];
        if (--size) { heap[0] = heap[size]; down(0); }
        mark[a] = gen + 1;
        if (a === goal) { s.active = false; return 1; }
        for (let k = 0, q = a * 8; k < 8; k++, q++) if (adj[q] >= 0) relax(a, adj[q], k > 3 ? 0.7071 : 0.5, 0);
        for (let k = heads[a]; k < heads[a + 1]; k++) relax(a, to[k], cost[k], type[k]);
      }
      return 0;
    },
    // 取出 start→i 的路徑；kind[j] 為進入第 j 格的方式
    extract(i, path, kind) {
      let len = 0;
      for (let q = i; q >= 0; q = from[q]) len++;
      if (len > path.length) return 0;
      for (let q = i, j = len - 1; q >= 0; q = from[q], j--) { path[j] = q; kind[j] = via[q]; }
      return len;
    },
  };
  return s;
}

// 路徑跟隨：每步輸出世界方向 dx,dz 與 jump、f
export function createMover(nav, match, me, opts) {
  const search = createSearch(nav), path = new Int32Array(700), kind = new Uint8Array(700), { X, Z, y, doorOf } = nav;
  let len = 0, ptr = 0, tgt = 0, age = 99, goal = -1, pending = -1, tick = 0, linkT = 0, linking = false;
  let door = null, side = 1, doorT = 0, press = 0, ban = 0, lost = 0;
  const locked = () => linking || (door !== null && Math.abs(me.pos.x - door.x) < 1.7);
  const m = {
    dx: 0, dz: 0, jump: false, f: false, arrived: true, crossing: false, aheadX: 0, aheadZ: 0,
    get busy() { return locked(); },
    get linking() { return linking; },
    get has() { return len > 0; },
    stop() { len = 0; goal = -1; search.active = false; door = null; linking = false; m.dx = m.dz = 0; m.arrived = true; m.crossing = false; },
    // 目標沒變時沿用舊路徑，超過 maxAge 秒才重算
    goTo(x, z, py, maxAge = 0.8) {
      if (search.active || locked()) return;
      const c = nav.nearest(x, z, py);
      if (c < 0 || (len && age < maxAge) || (c === goal && age < maxAge * 3)) return;
      const st = nav.nearest(me.pos.x, me.pos.z, me.pos.y);
      if (st < 0) return;
      opts.noDoors = ban > 0; pending = c; search.begin(st, c, opts);
    },
    // 直接採用距離場搜尋的結果
    take(field, c) {
      if (locked()) return false;
      const l = field.extract(c, path, kind);
      if (!l) return false;
      search.active = false; adopt(c, l);
      return true;
    },
    replan() { age = 99; goal = -1; door = null; linking = false; m.crossing = false; len = 0; },
    update(dt) {
      m.jump = m.f = false; age += dt; press -= dt; ban -= dt;
      if (search.active) {
        const q = search.run(260);
        if (q === 1) { if (!locked()) adopt(pending, search.extract(pending, path, kind)); } else if (q < 0) { age = 0; goal = -1; }
      }
      if (!len) { m.dx = m.dz = 0; m.arrived = true; return; }
      if (door) { passDoor(dt); return; }
      if (linking) { followLink(dt); return; }
      const px = me.pos.x, pz = me.pos.z;
      if (tick-- <= 0) {
        tick = 5;
        // 指標先推進到離自己最近的路點（不回頭），再找最遠的直線可達路點
        for (let j = ptr, bd = 1e9; j <= tgt; j++) { const q = (X[path[j]] - px) ** 2 + (Z[path[j]] - pz) ** 2; if (q <= bd) { bd = q; ptr = j; } }
        let far = -1;
        for (let j = ptr; j < Math.min(len, ptr + 30); j++) {
          if ((j > ptr && kind[j]) || doorOf[path[j]]) break;
          const last = j === len - 1 || kind[j + 1] || doorOf[path[j + 1]];
          if (j - ptr > 3 && (j - ptr) % 2 && !last) continue;
          if (nav.walkLine(px, pz, me.pos.y, X[path[j]], Z[path[j]])) far = j; else if (far >= 0 && j > far + 4) break;
        }
        if (far >= 0) { tgt = far; lost = 0; }
        else { tgt = ptr + 1 < len && !kind[ptr + 1] && !doorOf[path[ptr + 1]] ? ptr + 1 : ptr; if (++lost > 2 && me.onGround) { lost = 0; m.replan(); return; } }   // 滑下台階或被撞開
      }
      let c = path[tgt], dx = X[c] - px, dz = Z[c] - pz, d = Math.hypot(dx, dz);
      const next = tgt + 1 < len ? path[tgt + 1] : -1;
      if (next >= 0 && doorOf[next]) {
        door = match.world.doors[doorOf[next] - 1]; side = px >= door.x ? 1 : -1; doorT = 0;
        passDoor(dt); return;
      }
      if (next >= 0 && kind[tgt + 1] && d < 0.32) { ptr = tgt = tgt + 1; linking = true; linkT = 0; followLink(dt); return; }
      if (d < 0.45) {
        if (tgt >= len - 1) { if (d < 0.35) { len = 0; m.dx = m.dz = 0; m.arrived = true; return; } }
        else if (!kind[tgt + 1]) { ptr = ++tgt; c = path[tgt]; dx = X[c] - px; dz = Z[c] - pz; d = Math.hypot(dx, dz); tick = 0; }
      }
      const a = path[Math.min(len - 1, tgt + 5)];
      m.aheadX = X[a]; m.aheadZ = Z[a]; m.arrived = false;
      if (d > 1e-3) { m.dx = dx / d; m.dz = dz / d; }
    },
  };
  function adopt(c, l) { len = l; ptr = tgt = 0; tick = 0; goal = c; age = 0; door = null; linking = false; m.arrived = false; m.crossing = false; }
  function followLink(dt) {
    const c = path[ptr], dx = X[c] - me.pos.x, dz = Z[c] - me.pos.z, d = Math.hypot(dx, dz) || 1e-3;
    linkT += dt; m.dx = dx / d; m.dz = dz / d; m.aheadX = X[c]; m.aheadZ = Z[c]; m.arrived = false;
    if (kind[ptr] === 1 && me.onGround && y[c] - me.pos.y > STEP_UP) m.jump = true;
    if (me.onGround && Math.abs(me.pos.y - y[c]) < 0.35 && d < 0.8) { linking = false; tick = 0; }
    else if (linkT > 1.4) { linking = false; age = 99; goal = -1; }
  }
  // 石門像旋轉門：跟著往外轉開的那半邊走過去
  function passDoor(dt) {
    const rx = (me.pos.x - door.x) * side, rz = me.pos.z - door.z, r = me.r;
    doorT += dt; m.crossing = true;
    if (rx < -(door.t / 2 + r + 0.45)) {
      while (ptr < len - 1 && (doorOf[path[ptr]] || (X[path[ptr]] - door.x) * side > -0.6)) ptr++;
      tgt = ptr; tick = 0; door = null; m.crossing = false;
      return;
    }
    let lane = rz >= 0 ? 1 : -1, tx = 1.45;
    if (door.turning) {
      lane = door.dir * side;
      const t = door.time;
      if (rx < 0.75 || (t > 0.75 && t < 1.95)) tx = -1.8;   // 已在門洞內就走完，否則趁空檔進入
      else if (t >= 1.95) tx = 2.9;                         // 來不及，退開等下一輪
    } else if (Math.hypot(rx, rz) < 4 && Math.abs(me.pos.y - door.floorY) < 1.1 && press <= 0) { m.f = true; press = 0.4; }
    const lz = door.z + lane * 1.16, ez = lz - me.pos.z;
    let ex = door.x + side * tx - me.pos.x;
    if (tx < 0 && rx > 0.9 && Math.abs(ez) > 0.35) ex *= 0.15;   // 先對準通道
    const d = Math.hypot(ex, ez);
    if (d > 0.12) { m.dx = ex / d; m.dz = ez / d; } else m.dx = m.dz = 0;
    m.aheadX = door.x - side * 3; m.aheadZ = lz; m.arrived = false;
    if (doorT > 5.5) { m.replan(); ban = 6; }
  }
  return m;
}
