// 牢大（lao_da）：無解後仰跳投、神肘開路＋冰紅茶、制空權墜擊、曼巴精神。
// createMatch 把共用工具傳進來，這裡只讀寫角色狀態與發出 events
import { forward } from './defs.js';

const clear = q => q.shield <= 0 && q.ghost <= 0 && q.safe <= 0;
// 飛在空中時，站在地面揮的近身攻擊構不到
const MELEE = { punch: 1, slap: 1, cleave: 1, lamp: 1, snip: 1, counter: 1, sun: 1, smash: 1, chop: 1, ram: 1, haul: 1, quake: 1, tail: 1, guitar: 1, guitarOuter: 1, charge: 1, slam: 1, pound: 1, elbow: 1, dunk: 1, darkin: 1 };
export const flying = f => f.state === 'soar' || f.state === 'plunge';
export const aloft = (f, from, kind) => flying(f) && from !== f && !!MELEE[kind] && !flying(from) && from.pos.y < f.pos.y - 1;
// 曼巴精神：半血以下跑更快、跳更高
export const mamba = f => !!f.def.mamba && !f.dead && f.hp < f.maxHp * f.def.mamba.at;
// 肘擊能打斷的蓄力（惠惠的詠唱與康神的手勢由 hurt 處理）
const WINDUP = { tide: 1, wall: 1, shrine: 1, finale: 1 };

export function createLao({ match, world, emit, setState, hurt, heal, smash, nick, foesOf, aimHit, gateCross, barrierHit, crush }) {
  let id = 0;

  function control(f, it) {
    const def = f.def;
    if (f.state === 'soar') { if (f.t > def.air.rise + 0.2 && (it.primaryPressed || it.ePressed || it.slot === 3)) plunge(f); return; }      // 提早下墜
    if (f.state !== 'normal') return;
    if ((it.secondaryPressed || it.shiftPressed || it.slot === 2) && f.cd.secondary <= 0) {
      f.cd.secondary = def.cd.secondary; f.throwT = 0; f.dir = { x: Math.sin(f.yaw), z: Math.cos(f.yaw) }; f.struck = []; setState(f, 'elbow'); emit('elbow', f, { pos: { ...f.pos }, dir: { x: f.dir.x, y: 0, z: f.dir.z } });
    } else if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) {
      f.cd.e = def.cd.e; f.throwT = 0; f.onGround = false; f.castPos = spot(f); setState(f, 'soar'); emit('soar', f, { pos: { ...f.pos }, radius: def.air.radius });
    } else if ((it.primaryPressed || it.primary || it.slot === 1) && f.cd.primary <= 0 && f.throwT <= 0) {
      f.cd.primary = def.cd.primary; f.throwT = def.ball.windup; f.fade = !f.onGround; emit('shoot', f, { air: f.fade });
    }
  }

  // 投籃：從準星指到的位置反推拋物線，越遠弧度越高
  function shoot(f) {
    const s = f.def.ball, air = f.fade || !f.onGround, o = match.eyePos(f), d = forward(f.yaw, f.pitch), v = s.speed * (air ? s.airSpeed : 1) * (f.boss ? 1.1 : 1);
    const w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, s.reach), { h } = aimHit(f, o, d, w ? w.t : s.reach, 0.1); let t = h ? h.t : w ? w.t : s.reach;
    if (!h) for (const q of foesOf(f)) {      // 沒瞄準身上也用他的距離算弧度，稍微偏一點不會變成大麵包
      if (q.dead || match.hidden(f, q)) continue;
      const x = q.pos.x - o.x, y = q.pos.y + q.h * 0.55 - o.y, z = q.pos.z - o.z, k = x * d.x + y * d.y + z * d.z;
      if (k > 1 && k < t && Math.hypot(x - d.x * k, y - d.y * k, z - d.z * k) < 1.6) t = k;
    }
    const wall = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 0.7), k = wall ? Math.max(0, wall.t - s.r) : 0.5, pos = { x: o.x + d.x * k, y: o.y + d.y * k + (wall ? 0 : s.lift), z: o.z + d.z * k };
    const tx = o.x + d.x * t - pos.x, ty = o.y + d.y * t - pos.y, tz = o.z + d.z * t - pos.z, flat = Math.hypot(tx, tz), time = Math.max(0.12, flat / v);
    const vy = Math.min(s.maxUp, ty / time + 0.5 * s.gravity * time), hx = flat > 0.05 ? tx / flat : 0, hz = flat > 0.05 ? tz / flat : 0, hv = Math.min(v, flat / time);
    match.orbs.push({ id: 9e5 + ++id, owner: f.index, kind: 'ball', t: s.life, air, pos, vel: { x: hx * hv, y: vy, z: hz * hv } });
    if (air) { f.vel.x -= Math.sin(f.yaw) * s.drift; f.vel.z -= Math.cos(f.yaw) * s.drift; if (f.vel.y < s.float) f.vel.y = s.float; }      // 美如畫後仰：輕輕往後飄
    f.fade = false; emit('cast', f, { kind: 'ball', air, pos: { ...pos }, dir: d });
  }
  function fly(f, b, dt) {
    const s = f.def.ball; b.vel.y -= s.gravity * dt; b.t -= dt;
    const v = Math.hypot(b.vel.x, b.vel.y, b.vel.z) || 1, d = { x: b.vel.x / v, y: b.vel.y / v, z: b.vel.z / v }, L = v * dt;
    const w0 = world.raycast(b.pos.x, b.pos.y, b.pos.z, d.x, d.y, d.z, L + s.r * 0.5, true), bar = barrierHit(b.pos.x, b.pos.y, b.pos.z, d.x, d.y, d.z, w0 ? w0.t : L + s.r * 0.5, f.index), w = bar || w0;
    const { foe, h: h0 } = aimHit(f, b.pos, d, w ? w.t : L, s.r), h = foe.dead ? null : h0, go = h ? h.t : w ? Math.max(0, w.t - s.r * 0.5) : L;
    if (!b.wood && gateCross(f, b.pos, d, go) < 1) b.wood = true;
    b.pos.x += d.x * go; b.pos.y += d.y * go; b.pos.z += d.z * go;
    if (b.pos.y < world.killY) b.t = 0;
    if (!h && !w) return;
    b.t = 0; emit('orbHit', f, { kind: 'ball', air: !!b.air, hit: !!h, pos: { ...b.pos }, n: h ? null : { x: w.nx, y: w.ny, z: w.nz } });
    const l = Math.hypot(b.vel.x, b.vel.z) || 1, wood = b.wood ? 0.65 : 1, dmg = s.damage * (b.air ? s.airMult : 1) * wood;
    if (h) hurt(foe, dmg, f, 'ball', { x: (b.vel.x / l) * s.push, z: (b.vel.z / l) * s.push, y: 0 }, h.part, { ...b.pos }, !!b.air, wood < 1);
    else if (bar) crush(b.pos.x, b.pos.y, b.pos.z, s.r + 0.4, f.index, 'ball');
    else nick(w.brk, 1);
  }

  // 神肘：往前衝，碰到第一個人就重擊並打斷
  function jab(f) {
    const s = f.def.elbow;
    for (const q of foesOf(f)) {
      if (q.dead || f.struck.includes(q.index) || q.state === 'dash') continue;
      const x = q.pos.x - f.pos.x, z = q.pos.z - f.pos.z, d = Math.hypot(x, z) || 0.01;
      if (d > s.range + q.r || Math.abs(q.pos.y - f.pos.y) > 1.6 || (d > 0.5 && (x * f.dir.x + z * f.dir.z) / d < 0.35) || !world.clear(f.pos.x, f.pos.y + 1.1, f.pos.z, q.pos.x, q.pos.y + 1.1, q.pos.z)) continue;
      f.struck.push(q.index); const at = { x: q.pos.x - (x / d) * q.r, y: q.pos.y + 1.2, z: q.pos.z - (z / d) * q.r };
      if (clear(q) && WINDUP[q.state] && q.phase === 0) emit('interrupted', q);
      emit('elbowHit', f, { on: q.index, pos: at, dir: { x: f.dir.x, y: 0, z: f.dir.z } });
      hurt(q, s.damage * (f.boss ? 1.1 : 1), f, 'elbow', { x: f.dir.x * s.push, z: f.dir.z * s.push, y: s.up, stun: s.stun }, 'body', at);
      return true;
    }
    return false;
  }
  function sip(f) { const s = f.def.elbow; setState(f, 'normal'); f.vel.x *= 0.3; f.vel.z *= 0.3; f.tea = s.tea; f.haste = s.boost; heal(f, s.heal); emit('tea', f, { pos: { ...f.pos } }); }

  // 準星指到的落點；指到場外或空中就往自己這邊收，直到腳下有地
  function spot(f) {
    const s = f.def.air, o = match.eyePos(f), d = forward(f.yaw, f.pitch), b = world.bounds, w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 60), t = w ? w.t : 60, far = Math.hypot(d.x, d.z) * t, k = far > s.reach ? s.reach / far : 1;
    const nx = w && w.ny < 0.5 && k === 1 ? w.nx * f.r : 0, nz = w && w.ny < 0.5 && k === 1 ? w.nz * f.r : 0;
    for (let i = 10; i >= 0; i--) {
      const x = Math.max(b.minX + 1, Math.min(b.maxX - 1, f.pos.x + (d.x * t * k + nx) * i / 10)), z = Math.max(b.minZ + 1, Math.min(b.maxZ - 1, f.pos.z + (d.z * t * k + nz) * i / 10)), g = world.groundAt(x, z, f.r * 0.6, f.pos.y + 0.6);
      if (Number.isFinite(g) && g > -1.5) return { x, y: g, z };
    }
    return { x: f.pos.x, y: Math.max(0, f.pos.y), z: f.pos.z };
  }
  function plunge(f) { setState(f, 'plunge'); f.castPos = spot(f); f.onGround = false; emit('plunge', f, { pos: { ...f.castPos }, radius: f.def.air.radius }); }
  function land(f) {
    const s = f.def.air, p = { ...f.pos }; f.vel.x = f.vel.y = f.vel.z = 0; setState(f, 'crash'); emit('dunk', f, { pos: p, radius: s.radius });
    for (const c of world.coversNear(p.x, p.y + 0.4, p.z, s.radius * 0.8)) if (world.isLight(c)) smash(c);
    crush(p.x, p.y + 0.4, p.z, s.radius * 0.8, f.index, 'dunk');
    for (const q of foesOf(f)) {
      const x = q.pos.x - p.x, z = q.pos.z - p.z, d = Math.hypot(x, z), y = q.pos.y - p.y;
      if (q.dead || d > s.radius + q.r || y > 2.4 || y < -2 || !(world.clear(p.x, p.y + 0.7, p.z, q.pos.x, q.pos.y + 0.9, q.pos.z) || world.clear(p.x, p.y + 1.6, p.z, q.pos.x, q.pos.y + 1.5, q.pos.z))) continue;      // 矮掩體擋不住衝擊，高牆才擋得住
      const k = 1 - Math.max(0, d - 1) / s.radius, n = d > 0.01 ? { x: x / d, z: z / d } : { x: Math.sin(f.yaw), z: Math.cos(f.yaw) };
      hurt(q, (s.min + (s.max - s.min) * Math.max(0, k)) * (f.boss ? 1.1 : 1), f, 'dunk', { x: n.x * s.push, z: n.z * s.push, y: s.lift, stun: s.stun }, 'body', { x: q.pos.x, y: q.pos.y + 0.8, z: q.pos.z }, k > 0.8);
    }
  }

  // 回傳 true：這一格不受重力影響
  function advance(f, dt) {
    if (f.haste > 0) f.haste = Math.max(0, f.haste - dt);
    if (f.tea > 0) f.tea = Math.max(0, f.tea - dt);
    const hot = mamba(f); if (hot !== f.hot) { f.hot = hot; if (hot) emit('mamba', f); }
    const s = f.def.air;
    if (f.state === 'elbow') {
      const e = f.def.elbow, v = e.speed * (f.slow > 0 ? 0.6 : 1); f.stepUp = 0.6; f.vel.x = f.dir.x * v; f.vel.z = f.dir.z * v; f.vel.y = 0;
      if (jab(f) || f.t >= e.time) sip(f);
      return true;
    }
    if (f.state === 'soar') {
      f.vel.x *= 0.8; f.vel.z *= 0.8; f.vel.y = f.t < s.rise ? s.height / s.rise * 1.5 * (1 - (f.t / s.rise) * (2 / 3)) : 0; if (f.pos.y + f.vel.y * dt > s.ceil) f.vel.y = Math.min(0, (s.ceil - f.pos.y) / dt * 0.2); f.onGround = false;
      const p = spot(f), k = Math.min(1, dt * 14); f.castPos.x += (p.x - f.castPos.x) * k; f.castPos.z += (p.z - f.castPos.z) * k; f.castPos.y = p.y;
      if (f.t >= s.rise + s.hang) plunge(f);
      return true;
    }
    if (f.state === 'plunge') {
      const x = f.castPos.x - f.pos.x, z = f.castPos.z - f.pos.z, l = Math.hypot(x, z), dy = Math.max(0, f.pos.y - f.castPos.y), left = Math.max(dt, dy / s.fall, l / s.glide), v = Math.min(s.glide, l / (left * 0.7));      // 水平先到位再落下，瞄掩體頂端才不會撞到側面
      f.vel.y = l > 0.35 ? -Math.max(10, Math.min(s.fall, (dy - 0.6) / left)) : -s.fall; f.vel.x = l > 0.01 ? (x / l) * v : 0; f.vel.z = l > 0.01 ? (z / l) * v : 0;
      if (f.t > s.limit) { f.vel.x = f.vel.z = 0; setState(f, 'normal'); }      // 保險：怎樣都落不了地就交還重力，不會卡在空中
      return true;
    }
    if (f.state === 'crash') { f.vel.x *= 0.7; f.vel.z *= 0.7; if (f.t >= s.recover) setState(f, 'normal'); }
    return false;
  }
  return { control, shoot, fly, land, advance };
}
