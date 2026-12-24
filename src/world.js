// 地圖碰撞與射線（純邏輯，不依賴 three 或 DOM）
export const STEP_UP = 0.46;
const DOOR_TIME = 3.2;
const EPS = 1e-6;

export function createWorld(layout) {
  const boxes = layout.boxes.map(b => ({
    kind: b.kind, brk: b.brk ?? -1, light: !!b.light,
    x0: b.x - b.sx / 2, x1: b.x + b.sx / 2,
    y0: b.y - b.sy / 2, y1: b.y + b.sy / 2,
    z0: b.z - b.sz / 2, z1: b.z + b.sz / 2,
  }));
  const whole = boxes.filter(b => b.brk >= 0).map(b => ({ ...b }));
  const coverHp = {}, gates = boxes.filter(b => b.kind === 'gate');      // gate：木門，人過不去但子彈與直線技能穿得過
  const resetCoverHp = () => { for (const b of whole) coverHp[b.brk] = 2; };
  resetCoverHp();
  const cyls = layout.cylinders.map(c => ({ ...c }));
  const doors = layout.doors.map(d => ({ ...d, angle: 0, from: 0, to: 0, time: 0, turning: false, dir: 1 }));

  const world = {
    layout, boxes, cyls, doors, bounds: layout.bounds, killY: layout.killY, DOOR_TIME,

    // 打碎編號 id 的掩體；回傳 { pos, size }（中心與尺寸），已碎或不存在則 null
    breakCover(id) {
      const q = boxes.filter(b => b.brk === id); if (id < 0 || !q.length) return null;
      coverHp[id] = 0;
      const lo = k => Math.min(...q.map(b => b[k])), hi = k => Math.max(...q.map(b => b[k]));
      const x0 = lo('x0'), x1 = hi('x1'), y0 = lo('y0'), y1 = hi('y1'), z0 = lo('z0'), z1 = hi('z1');
      for (const b of q) boxes.splice(boxes.indexOf(b), 1);
      return { pos: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 }, size: { x: x1 - x0, y: y1 - y0, z: z1 - z0 } };
    },
    // 對可破壞掩體造成耐久傷害（預設 2 點耐久；dmg=2 可一發強拆）
    damageCover(id, dmg = 1) {
      if (id < 0 || !(id in coverHp) || coverHp[id] <= 0) return null;
      coverHp[id] = Math.max(0, coverHp[id] - dmg);
      return coverHp[id] <= 0 ? world.breakCover(id) : null;
    },
    isLight: id => id >= 0 && whole.some(b => b.brk === id && b.light),      // 輕型木箱：任何攻擊都打得壞
    // 訓練場重設：把打碎的掩體補回來，回傳補回的編號
    mendCovers() {
      resetCoverHp();
      const have = new Set(boxes.map(b => b.brk)), back = whole.filter(b => !have.has(b.brk));
      boxes.push(...back.map(b => ({ ...b }))); return [...new Set(back.map(b => b.brk))];
    },
    // 離 (x,y,z) 不超過 r 的完整掩體編號
    coversNear(x, y, z, r) {
      const c = (v, a, b) => Math.max(a, Math.min(b, v)), out = new Set();
      for (const b of boxes) if (b.brk >= 0 && Math.hypot(x - c(x, b.x0, b.x1), y - c(y, b.y0, b.y1), z - c(z, b.z0, b.z1)) <= r) out.add(b.brk);
      return [...out];
    },

    reset() {
      for (const d of doors) { d.angle = d.from = d.to = d.time = 0; d.turning = false; }
    },

    update(dt) {
      for (const d of doors) {
        if (!d.turning) continue;
        d.time = Math.min(DOOR_TIME, d.time + dt);
        const t = d.time / DOOR_TIME;
        d.angle = d.from + (d.to - d.from) * (t * t * (3 - 2 * t));
        if (d.time >= DOOR_TIME) { d.turning = false; d.angle = d.to = ((d.to % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); }
      }
    },

    // 觸發石門旋轉 180 度；dir 決定旋轉方向（讓近側從玩家面前轉開）
    turnDoor(id, dir = 1) {
      const d = doors[id];
      if (!d || d.turning) return false;
      d.turning = true; d.time = 0; d.dir = dir; d.from = d.angle; d.to = d.angle + Math.PI * dir;
      return true;
    },

    nearestDoor(x, z, y = 0, range = 4.2) {
      let best = null, bd = range;
      for (const d of doors) {
        const q = Math.hypot(d.x - x, d.z - z);
        if (q < bd && Math.abs(y - d.floorY) < 1.2) { bd = q; best = d; }
      }
      return best;
    },

    // (x,z) 半徑 r 的腳印下方、不高於 yMax 的最高地面；沒有則 -Infinity
    groundAt(x, z, r, yMax) {
      let g = -Infinity;
      for (const b of boxes) {
        if (b.y1 > yMax || b.y1 <= g) continue;
        const dx = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0;
        const dz = z < b.z0 ? b.z0 - z : z > b.z1 ? z - b.z1 : 0;
        if (dx * dx + dz * dz <= r * r + EPS) g = b.y1;
      }
      for (const c of cyls) {
        if (c.y1 > yMax || c.y1 <= g) continue;
        const q = c.r + r;
        if ((x - c.x) ** 2 + (z - c.z) ** 2 <= q * q) g = c.y1;
      }
      return g;
    },

    // a: { pos, vel, r, h, onGround }；依速度移動並處理碰撞。
    // 回傳 { hitWall:{nx,nz,speed}|null, landed:落地速度|0 }
    move(a, dt) {
      const res = { hitWall: null, landed: 0 };
      const dist = Math.hypot(a.vel.x, a.vel.y, a.vel.z) * dt;
      const n = Math.min(24, Math.max(1, Math.ceil(dist / 0.14)));
      const h = dt / n;
      for (let i = 0; i < n; i++) step(a, h, res);
      return res;
    },

    // 射線；方向需為單位向量。回傳 { t, x, y, z, nx, ny, nz, kind } 或 null
    // thru：略過木門
    raycast(ox, oy, oz, dx, dy, dz, max = 200, thru = false) {
      let best = max, nx = 0, ny = 0, nz = 0, kind = null, brk = -1;
      const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
      for (const b of boxes) {
        if (thru && b.kind === 'gate') continue;
        let a0 = (b.x0 - ox) * ix, a1 = (b.x1 - ox) * ix, s = -1; if (a0 > a1) { const q = a0; a0 = a1; a1 = q; s = 1; }
        let t0 = a0, t1 = a1, ax = 0, sg = s;
        a0 = (b.y0 - oy) * iy; a1 = (b.y1 - oy) * iy; s = -1; if (a0 > a1) { const q = a0; a0 = a1; a1 = q; s = 1; }
        if (a0 > t0) { t0 = a0; ax = 1; sg = s; } if (a1 < t1) t1 = a1;
        a0 = (b.z0 - oz) * iz; a1 = (b.z1 - oz) * iz; s = -1; if (a0 > a1) { const q = a0; a0 = a1; a1 = q; s = 1; }
        if (a0 > t0) { t0 = a0; ax = 2; sg = s; } if (a1 < t1) t1 = a1;
        if (t0 <= t1 && t0 >= 0 && t0 < best) { best = t0; nx = ax === 0 ? sg : 0; ny = ax === 1 ? sg : 0; nz = ax === 2 ? sg : 0; kind = b.kind; brk = b.brk; }
      }
      for (const c of cyls) {
        const px = ox - c.x, pz = oz - c.z, A = dx * dx + dz * dz;
        if (A > 1e-9) {
          const B = px * dx + pz * dz, C = px * px + pz * pz - c.r * c.r, D = B * B - A * C;
          if (D >= 0) {
            const t = (-B - Math.sqrt(D)) / A, y = oy + dy * t;
            if (t >= 0 && t < best && y >= c.y0 && y <= c.y1) { best = t; nx = (px + dx * t) / c.r; ny = 0; nz = (pz + dz * t) / c.r; kind = c.kind; brk = -1; }
          }
        }
        if (dy < 0) {
          const t = (c.y1 - oy) / dy, qx = px + dx * t, qz = pz + dz * t;
          if (t >= 0 && t < best && qx * qx + qz * qz <= c.r * c.r) { best = t; nx = 0; ny = 1; nz = 0; kind = c.kind; brk = -1; }
        }
      }
      for (const d of doors) {
        const cs = Math.cos(d.angle), sn = Math.sin(d.angle);
        const rx = ox - d.x, rz = oz - d.z, ry = oy - d.y;
        const lx = rx * cs - rz * sn, lz = rx * sn + rz * cs, mx = dx * cs - dz * sn, mz = dx * sn + dz * cs;
        // 平板 |lx|<=t/2 與圓柱 y²+z²<=r² 的交集
        const im = 1 / (mx || 1e-12);
        let s0 = (-d.t / 2 - lx) * im, s1 = (d.t / 2 - lx) * im, face = -1; if (s0 > s1) { const q = s0; s0 = s1; s1 = q; face = 1; }
        const A = dy * dy + mz * mz, B = ry * dy + lz * mz, C = ry * ry + lz * lz - d.r * d.r;
        let c0 = -Infinity, c1 = Infinity;
        if (A > 1e-9) { const D = B * B - A * C; if (D < 0) continue; const q = Math.sqrt(D); c0 = (-B - q) / A; c1 = (-B + q) / A; } else if (C > 0) continue;
        const t0 = Math.max(s0, c0), t1 = Math.min(s1, c1);
        if (t0 <= t1 && t0 >= 0 && t0 < best) {
          best = t0; kind = 'door'; brk = -1;
          if (s0 >= c0) { nx = face * cs; ny = 0; nz = -face * sn; }
          else { const ey = (ry + dy * t0) / d.r, ez = (lz + mz * t0) / d.r; nx = ez * sn; ny = ey; nz = ez * cs; }
        }
      }
      return kind ? { t: best, x: ox + dx * best, y: oy + dy * best, z: oz + dz * best, nx, ny, nz, kind, brk } : null;
    },

    hasGate: gates.length > 0,
    // 射線在 max 之前穿過的第一扇木門：{ t0, t1, 進出兩面的法線 a、b } 或 null
    gateHit(ox, oy, oz, dx, dy, dz, max) {
      let best = null;
      for (const g of gates) {
        let t0 = -Infinity, t1 = Infinity, a = null, b = null;
        for (const [o, d, lo, hi, n] of [[ox, dx, g.x0, g.x1, [1, 0, 0]], [oy, dy, g.y0, g.y1, [0, 1, 0]], [oz, dz, g.z0, g.z1, [0, 0, 1]]]) {
          if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) t1 = -Infinity; continue; }
          const p = (lo - o) / d, q = (hi - o) / d, s = d > 0 ? -1 : 1;
          if (Math.min(p, q) > t0) { t0 = Math.min(p, q); a = n.map(v => v * s); }
          if (Math.max(p, q) < t1) { t1 = Math.max(p, q); b = n.map(v => -v * s); }
        }
        if (t0 < t1 && t0 >= 0 && t0 < max && (!best || t0 < best.t0)) best = { t0, t1, a, b };
      }
      return best;
    },

    // 射線穿過的每一段實體，由近到遠：{ t0, t1, kind, brk, 進出兩面的法線 }，重疊的合併成一段（給穿牆用）
    spans(ox, oy, oz, dx, dy, dz, max, thru = false) {
      const list = [], add = (t0, t1, a, b, kind, brk) => { if (t1 > Math.max(t0, 0) + 1e-4 && t0 < max) list.push({ t0: Math.max(0, t0), t1, a, b, kind, brk: brk ?? -1 }); };
      const slab = (o, d, lo, hi, r, n) => {      // 依序收緊區間，記住是哪一面
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) r.t1 = -1; return; }
        let p = (lo - o) / d, q = (hi - o) / d, s = -1; if (p > q) { const k = p; p = q; q = k; s = 1; }
        if (p > r.t0) { r.t0 = p; r.a = n.map(v => v * s); } if (q < r.t1) { r.t1 = q; r.b = n.map(v => -v * s); }
      };
      const fresh = () => ({ t0: -Infinity, t1: Infinity, a: [0, 1, 0], b: [0, 1, 0] });
      for (const b of boxes) { if (thru && b.kind === 'gate') continue; const r = fresh(); slab(ox, dx, b.x0, b.x1, r, [1, 0, 0]); slab(oy, dy, b.y0, b.y1, r, [0, 1, 0]); slab(oz, dz, b.z0, b.z1, r, [0, 0, 1]); add(r.t0, r.t1, r.a, r.b, b.kind, b.brk); }
      const round = (px, pz, mx, mz, rad, r, side) => {
        const A = mx * mx + mz * mz, B = px * mx + pz * mz, C = px * px + pz * pz - rad * rad;
        if (A < 1e-9) { if (C > 0) r.t1 = -1; return; }
        const D = B * B - A * C; if (D < 0) { r.t1 = -1; return; }
        const q = Math.sqrt(D), p0 = (-B - q) / A, p1 = (-B + q) / A;
        if (p0 > r.t0) { r.t0 = p0; r.a = side((px + mx * p0) / rad, (pz + mz * p0) / rad); } if (p1 < r.t1) { r.t1 = p1; r.b = side((px + mx * p1) / rad, (pz + mz * p1) / rad); }
      };
      for (const c of cyls) { const r = fresh(); slab(oy, dy, c.y0, c.y1, r, [0, 1, 0]); round(ox - c.x, oz - c.z, dx, dz, c.r, r, (x, z) => [x, 0, z]); add(r.t0, r.t1, r.a, r.b, c.kind); }
      for (const d of doors) {
        const cs = Math.cos(d.angle), sn = Math.sin(d.angle), rx = ox - d.x, rz = oz - d.z, r = fresh();
        slab(rx * cs - rz * sn, dx * cs - dz * sn, -d.t / 2, d.t / 2, r, [cs, 0, -sn]); round(oy - d.y, rx * sn + rz * cs, dy, dx * sn + dz * cs, d.r, r, (y, z) => [z * sn, y, z * cs]); add(r.t0, r.t1, r.a, r.b, 'door');
      }
      list.sort((p, q) => p.t0 - q.t0); const out = [];
      for (const s of list) { const l = out.at(-1); if (l && s.t0 <= l.t1 + 0.02) { if (s.t1 > l.t1) { l.t1 = s.t1; l.b = s.b; } l.parts.push(s); } else out.push({ ...s, parts: [s] }); }
      return out;
    },

    // 兩點間是否無遮擋
    clear(ax, ay, az, bx, by, bz) {
      const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz);
      if (L < 1e-4) return true;
      return !world.raycast(ax, ay, az, dx / L, dy / L, dz / L, L - 0.02);
    },
  };

  function blockWall(a, nx, nz, depth, res) {
    a.pos.x += nx * depth; a.pos.z += nz * depth;
    const vn = a.vel.x * nx + a.vel.z * nz;
    if (vn < 0) {
      if (!res.hitWall || -vn > res.hitWall.speed) res.hitWall = { nx, nz, speed: -vn };
      a.vel.x -= nx * vn; a.vel.z -= nz * vn;
    }
  }

  function step(a, dt, res) {
    const { pos, vel, r, h } = a;
    pos.x += vel.x * dt; pos.z += vel.z * dt;
    const stepH = a.stepUp || STEP_UP;
    const climb = pos.y + (a.onGround ? stepH : 0.12), head = pos.y + h;
    // 牆面推擠做兩輪，處理夾角
    for (let pass = 0; pass < 2; pass++) {
      for (const b of boxes) {
        if (b.y1 <= climb || b.y0 >= head) continue;
        const cx = pos.x < b.x0 ? b.x0 : pos.x > b.x1 ? b.x1 : pos.x, cz = pos.z < b.z0 ? b.z0 : pos.z > b.z1 ? b.z1 : pos.z;
        const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > EPS) { const d = Math.sqrt(d2); blockWall(a, dx / d, dz / d, r - d, res); }
        else { // 圓心在方塊內：往最近邊推出
          const e = [pos.x - b.x0, b.x1 - pos.x, pos.z - b.z0, b.z1 - pos.z], k = e.indexOf(Math.min(...e));
          blockWall(a, k === 0 ? -1 : k === 1 ? 1 : 0, k === 2 ? -1 : k === 3 ? 1 : 0, e[k] + r, res);
        }
      }
      for (const c of cyls) {
        if (c.y1 <= climb || c.y0 >= head) continue;
        const dx = pos.x - c.x, dz = pos.z - c.z, q = c.r + r, d2 = dx * dx + dz * dz;
        if (d2 < q * q) { const d = Math.sqrt(d2) || EPS; blockWall(a, dx / d, dz / d, q - d, res); }
      }
      for (const d of doors) {
        if (pos.y > d.y + d.r || head < d.floorY) continue;
        const cs = Math.cos(d.angle), sn = Math.sin(d.angle), px = pos.x - d.x, pz = pos.z - d.z;
        const lx = px * cs - pz * sn, lz = px * sn + pz * cs;
        const lowY = Math.max(0, pos.y - d.y), hw = Math.sqrt(Math.max(0, d.r * d.r - lowY * lowY)), ht = d.t / 2;
        const cx = Math.max(-ht, Math.min(ht, lx)), cz = Math.max(-hw, Math.min(hw, lz));
        const ex = lx - cx, ez = lz - cz, d2 = ex * ex + ez * ez;
        if (d2 >= r * r) continue;
        let nx, nz, dep;
        if (d2 > EPS) { const q = Math.sqrt(d2); nx = ex / q; nz = ez / q; dep = r - q; }
        else { nx = lx < 0 ? -1 : 1; nz = 0; dep = ht - Math.abs(lx) + r; }
        blockWall(a, nx * cs + nz * sn, -nx * sn + nz * cs, dep, res);
      }
    }
    // 垂直
    const y0 = pos.y;
    pos.y += vel.y * dt;
    if (vel.y > 0) {
      for (const b of boxes) {
        if (b.y0 < y0 + h - 0.05 || b.y0 > pos.y + h) continue;
        if (pos.x > b.x0 - r * 0.7 && pos.x < b.x1 + r * 0.7 && pos.z > b.z0 - r * 0.7 && pos.z < b.z1 + r * 0.7) { pos.y = b.y0 - h; vel.y = 0; }
      }
      a.onGround = false;
    } else {
      const g = world.groundAt(pos.x, pos.z, r * 0.45, y0 + (a.onGround ? stepH : 0.12));
      if (pos.y <= g || (a.onGround && y0 - g < stepH && g > -Infinity)) {
        if (!a.onGround) res.landed = Math.max(res.landed, -vel.y);
        pos.y = g; vel.y = 0; a.onGround = true;
      } else a.onGround = false;
    }
  }
  return world;
}
