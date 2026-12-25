// 鋼鐵戰士（iron_warrior）的戰鬥邏輯：重擊三連斬、舉盾衝撞、破陣狂怒。
// createMatch 把共用工具傳進來，這裡只讀寫角色狀態與發出 events
import { forward, wrap } from './defs.js';

const PUSHED = { meteor: 1, fuga: 1, well: 1 };      // 爆炸類：來向看爆心（擊退的反方向），不看施放者站哪
const FIELD = { shrine: 1 };                         // 範圍領域的切割擋不住

// 傷害是不是從盾的正面來
export function facing(f, from, kind, push, cone = f.def.guard.cone) {
  let x = from.pos.x - f.pos.x, z = from.pos.z - f.pos.z;
  if (PUSHED[kind] && push && Math.hypot(push.x, push.z) > 0.01) { x = -push.x; z = -push.z; }
  const l = Math.hypot(x, z); if (l < 0.05) return true;
  return (x * Math.sin(f.yaw) + z * Math.cos(f.yaw)) / l > cone;
}
export const guarding = f => f.state === 'guard' || f.state === 'ram';
export const blocks = (f, from, kind, push) => !!f.def.guard && guarding(f) && from !== f && !FIELD[kind] && facing(f, from, kind, push);

export function createIron({ match, world, fighters, emit, setState, hurt, smash, plough, foesOf, touching, crushBarriers }) {
  const at = (f, k, y) => ({ x: f.pos.x + Math.sin(f.yaw) * k, y: f.pos.y + y, z: f.pos.z + Math.cos(f.yaw) * k });
  const open = foe => foe.shield <= 0 && foe.ghost <= 0 && foe.safe <= 0;

  // 面前扇形內的每個對手
  function sweep(f, range, cos, fn) {
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw); let any = false;
    for (const foe of foesOf(f)) {
      if (foe.dead || Math.abs(foe.pos.y - f.pos.y) > 1.7) continue;
      const dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 0.01;
      if (d > range + foe.r || (d > 0.7 && (dx * fx + dz * fz) / d < cos)) continue;
      if (!world.clear(f.pos.x, f.pos.y + 1.1, f.pos.z, foe.pos.x, foe.pos.y + 1.1, foe.pos.z)) continue;
      any = true; fn(foe, dx / d, dz / d, { x: foe.pos.x - (dx / d) * foe.r, y: foe.pos.y + 1.15, z: foe.pos.z - (dz / d) * foe.r });
    }
    return any;
  }

  // 前兩下橫掃；全盛時是雙刀快斬
  function strike(f) {
    const rage = f.rage > 0, s = rage ? f.def.rage : f.def.smash, kind = rage ? 'chop' : 'smash';
    const c = at(f, 1.25, 0.8);
    for (const id of world.coversNear(c.x, c.y, c.z, s.coverRadius)) smash(id);
    let pos = at(f, 1.6, 1.15);
    const hit = sweep(f, s.range, s.cos, (foe, nx, nz, p) => { pos = p; hurt(foe, s.damage * (f.boss ? 1.1 : 1), f, kind, { x: nx * s.push, z: nz * s.push, y: 0, stun: s.stun }, 'body', p); });
    emit('smash', f, { pos, dir: forward(f.yaw), side: f.combo % 2, rage, hit });
  }
  // 第三下：踏步砸地，往前推出一道直線震波
  function quake(f) {
    const q = f.def.quake, d = forward(f.yaw), w = plough(f.pos.x, f.pos.y + 0.7, f.pos.z, d, q.range), len = w ? Math.max(0.8, w.t) : q.range, rx = -Math.cos(f.yaw), rz = Math.sin(f.yaw);
    for (let k = 0.8; k <= len; k += 1.1) for (const id of world.coversNear(f.pos.x + d.x * k, f.pos.y + 0.5, f.pos.z + d.z * k, 0.9)) smash(id);
    emit('quake', f, { pos: at(f, 0.9, 0), dir: d, yaw: f.yaw, len });
    for (const foe of foesOf(f)) {
      if (foe.dead || foe.pos.y - f.pos.y > 1.0 || foe.pos.y - f.pos.y < -1.6) continue;
      const x = foe.pos.x - f.pos.x, z = foe.pos.z - f.pos.z, along = x * d.x + z * d.z, side = x * rx + z * rz;
      if (along < -0.2 || along > len + foe.r || Math.abs(side) > q.half + foe.r * 0.7) continue;
      if (!world.clear(f.pos.x, f.pos.y + 0.8, f.pos.z, foe.pos.x, foe.pos.y + 0.9, foe.pos.z)) continue;
      hurt(foe, q.damage * (f.boss ? 1.1 : 1), f, 'quake', { x: d.x * q.push, z: d.z * q.push, y: q.up, stun: q.stun }, 'body', { x: foe.pos.x, y: foe.pos.y + 0.6, z: foe.pos.z });
    }
  }

  function release(f) {
    f.cd.secondary = f.def.cd.secondary; f.dir = { x: Math.sin(f.yaw), z: Math.cos(f.yaw) }; f.struck = [];
    setState(f, 'ram'); emit('ram', f, { power: f.charge, dir: { ...f.dir }, pos: { ...f.pos } });
  }

  function control(f, it, dt) {
    const def = f.def, press = it.secondaryPressed || it.shiftPressed || it.slot === 2;
    if (f.state === 'guard') {
      f.charge = Math.min(1, f.charge + dt / def.guard.time);
      if (f.charge >= 1 && !f.hitDone) { f.hitDone = true; emit('guardFull', f); }
      if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) { f.cd.secondary = def.cd.secondary * 0.5; return haul(f); }
      if (it.cancel) { f.charge = 0; f.cd.secondary = def.cd.secondary * 0.4; return setState(f, 'normal'); }
      if ((!it.secondary && f.t >= def.guard.min) || f.t >= def.guard.limit) release(f);
      return;
    }
    if (f.state !== 'normal') return;
    if (press && f.cd.secondary <= 0) { f.throwT = 0; f.charge = 0; setState(f, 'guard'); emit('guard', f); }
    else if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) haul(f);
    else if ((it.primaryPressed || it.primary || it.slot === 1) && f.cd.primary <= 0 && f.throwT <= 0) {
      if (f.rage > 0) { const r = def.rage; f.combo++; f.cd.primary = r.every; f.throwT = r.windup; emit('swing', f, { step: f.combo % 2, rage: true }); }
      else {
        const s = def.smash; f.step = f.stepT > 0 ? (f.step + 1) % 3 : 0; f.stepT = s.keep; f.combo = f.step;
        if (f.step === 2) { f.cd.primary = def.quake.every; f.stepT = 0; setState(f, 'quake'); }
        else { f.cd.primary = def.cd.primary; f.throwT = s.windup; }
        emit('swing', f, { step: f.step, rage: false });
      }
    }
  }

  // 破陣狂怒：短突進 → 抓到就一路拖行摔出去 → 碎甲怒吼
  function haul(f) {
    f.cd.e = f.def.cd.e; f.throwT = 0; f.charge = 0; f.mark = -1; f.struck = []; f.dir = { x: Math.sin(f.yaw), z: Math.cos(f.yaw) };
    setState(f, 'haul'); emit('haul', f, { dir: { ...f.dir }, pos: { ...f.pos } });
  }
  const breakFront = (f, r) => {
    for (const id of world.coversNear(f.pos.x + f.dir.x * 0.7, f.pos.y + 0.7, f.pos.z + f.dir.z * 0.7, f.r + r)) smash(id);
    crushBarriers?.(f.pos.x + f.dir.x * 0.7, f.pos.y + 0.7, f.pos.z + f.dir.z * 0.7, f.r + r + 0.25, f.index, 'ram');
  };
  const floorAhead = (f, k) => world.groundAt(f.pos.x + f.dir.x * k, f.pos.z + f.dir.z * k, 0.25, f.pos.y + 0.7) > f.pos.y - 3;

  function toss(f, foe, slam) {
    const h = f.def.haul, p = { x: foe.pos.x, y: foe.pos.y + 1, z: foe.pos.z };
    emit('haulHit', f, { on: foe.index, pos: p, dir: { ...f.dir }, slam });
    hurt(foe, (h.damage + (slam ? h.slam : 0)) * (f.boss ? 1.1 : 1), f, 'haul', { x: f.dir.x * h.push, z: f.dir.z * h.push, y: h.up, stun: h.stun }, 'body', p);
    foe.shoved = 0.8;
  }
  function roar(f) { f.vel.x *= 0.2; f.vel.z *= 0.2; f.mark = -1; setState(f, 'roar'); emit('roar', f, { pos: { ...f.pos } }); }

  // 狀態機的一格；移動由 createMatch 接著處理
  function advance(f, dt) {
    const def = f.def;
    if (f.stepT > 0) f.stepT = Math.max(0, f.stepT - dt);
    if (f.rage > 0 && !f.dead && (f.rage -= dt) <= 0) { f.rage = 0; f.step = 0; f.stepT = 0; emit('rageEnd', f, { pos: { ...f.pos } }); }
    switch (f.state) {
      case 'quake': {
        const q = def.quake;
        if (f.t < q.at) { const v = f.t < q.at * 0.35 || !floorAhead(f, 0.9) ? 0 : q.step; f.vel.x = Math.sin(f.yaw) * v; f.vel.z = Math.cos(f.yaw) * v; } else { f.vel.x *= 0.7; f.vel.z *= 0.7; }
        if (f.phase === 0 && f.t >= q.at) { f.phase = 1; quake(f); }
        if (f.t >= q.time) setState(f, 'normal');
        break;
      }
      case 'ram': {
        const r = def.ram, len = r.time[0] + (r.time[1] - r.time[0]) * f.charge, turn = Math.max(-1.4 * dt, Math.min(1.4 * dt, wrap(f.yaw - Math.atan2(f.dir.x, f.dir.z)))), a = Math.atan2(f.dir.x, f.dir.z) + turn;
        f.dir.x = Math.sin(a); f.dir.z = Math.cos(a); f.stepUp = 0.6;
        const v = r.speed * (f.slow > 0 ? 0.7 : 1) * (f.t > len * 0.8 ? 0.7 : 1);
        f.vel.x = f.dir.x * v; f.vel.z = f.dir.z * v; breakFront(f, 0.35);
        if (f.t >= len) endRam(f);
        break;
      }
      case 'haul': {
        const h = def.haul, foe = f.mark >= 0 ? fighters[f.mark] : null; f.stepUp = 0.6;
        const v = h.speed * (f.slow > 0 ? 0.75 : 1); f.vel.x = f.dir.x * v; f.vel.z = f.dir.z * v; breakFront(f, 0.5);
        if (!foe) { if (f.t >= h.reach) roar(f); break; }
        if (foe.dead || foe.gone) { roar(f); break; }
        if (!floorAhead(f, 1.1)) { f.vel.x = f.vel.z = 0; toss(f, foe, false); roar(f); break; }      // 拖到懸崖邊：自己煞住，把人丟出去
        if (f.t >= h.drag) { toss(f, foe, false); roar(f); }
        break;
      }
      case 'roar':
        f.vel.x *= 0.7; f.vel.z *= 0.7;
        if (f.phase === 0 && f.t >= def.rage.at) { f.phase = 1; f.rage = def.rage.time * (f.boss ? 1.2 : 1); f.combo = 0; f.cd.primary = 0; emit('rage', f, { time: f.rage, pos: { ...f.pos } }); }
        if (f.t >= def.rage.roar) setState(f, 'normal');
        break;
    }
  }
  function endRam(f) { f.vel.x *= 0.35; f.vel.z *= 0.35; f.charge = 0; setState(f, 'normal'); }

  // 移動後：撞人、撞牆
  function after(f, dt, res) {
    if (f.state === 'ram') {
      const r = f.def.ram, k = f.charge, L = (a) => a[0] + (a[1] - a[0]) * k;
      for (const foe of foesOf(f)) {
        if (foe.dead || f.struck.includes(foe.index) || foe.ghost > 0 || foe.state === 'dash' || !touching(f, foe, 0.45)) continue;
        const dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 1;
        if ((dx * f.dir.x + dz * f.dir.z) / d < 0.05) continue;
        f.struck.push(foe.index); const p = { x: f.pos.x + (dx / d) * f.r, y: f.pos.y + 1.15, z: f.pos.z + (dz / d) * f.r }, was = foe.shield > 0;
        emit('ramHit', f, { on: foe.index, pos: p, dir: { ...f.dir }, power: k });
        const nx = f.dir.x * 0.8 + (dx / d) * 0.2, nz = f.dir.z * 0.8 + (dz / d) * 0.2, P = L(r.push);
        hurt(foe, L(r.damage) * (f.boss ? 1.1 : 1), f, 'ram', { x: nx * P, z: nz * P, y: L(r.up), stun: L(r.stun) }, 'body', p);
        if (was) { f.vel.x = -f.dir.x * 5; f.vel.z = -f.dir.z * 5; f.charge = 0; setState(f, 'normal'); return; }      // 頂到護盾：彈回來
        foe.shoved = 0.7;
      }
      if (f.state === 'ram' && res.hitWall && res.hitWall.speed > 8) { emit('ramWall', f, { pos: { x: f.pos.x - res.hitWall.nx * f.r, y: f.pos.y + 1, z: f.pos.z - res.hitWall.nz * f.r }, n: { x: res.hitWall.nx, y: 0, z: res.hitWall.nz } }); endRam(f); }
    } else if (f.state === 'haul') {
      const h = f.def.haul;
      if (f.mark < 0) {
        for (const foe of foesOf(f)) {
          if (foe.dead || !open(foe) || foe.state === 'dash' || !touching(f, foe, 0.55)) continue;
          if (foe.def.armor && ((foe.state === 'think' && foe.phase === 0) || (foe.state === 'refuse' && facing(foe, f, 'haul', null, foe.def.refuse.cone)))) { roar(f); return; }      // 防禦龍的盾或讀條：抓不動
          const dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 1; if ((dx * f.dir.x + dz * f.dir.z) / d < 0.1) continue;
          f.mark = foe.index; f.t = 0; emit('grab', f, { on: foe.index, pos: { x: foe.pos.x, y: foe.pos.y + 1, z: foe.pos.z } });
          if (foe.state === 'chant' || foe.state === 'gesture' || foe.scoped) emit('interrupted', foe);
          if (foe.state === 'chant') foe.cd.e = Math.min(foe.cd.e, foe.def.meteor.interruptCd);
          foe.scoped = false; foe.charge = 0; foe.stun = 0.5; setState(foe, 'stun'); break;
        }
        if (f.mark < 0 && res.hitWall && res.hitWall.speed > 8) roar(f);
      } else {      // 把抓到的人頂在身前一起走
        const foe = fighters[f.mark], k = f.r + foe.r + 0.12, v = { x: (f.pos.x + f.dir.x * k - foe.pos.x) / dt, y: 0, z: (f.pos.z + f.dir.z * k - foe.pos.z) / dt }, sp = Math.hypot(v.x, v.z), max = 30;
        if (sp > max) { v.x *= max / sp; v.z *= max / sp; }
        foe.vel.x = v.x; foe.vel.y = Math.max(0, (f.pos.y - foe.pos.y) / dt * 0.5); foe.vel.z = v.z; foe.shoved = 0.2; foe.stun = Math.max(foe.stun, 0.3); if (foe.state !== 'stun') setState(foe, 'stun'); foe.t = 0;
        for (const id of world.coversNear(foe.pos.x, foe.pos.y + 0.7, foe.pos.z, foe.r + 0.35)) smash(id);
        const hit = world.move(foe, dt); foe.vel.x = f.vel.x; foe.vel.z = f.vel.z; foe.vel.y = 0;
        if (hit.hitWall && hit.hitWall.speed > 7) { toss(f, foe, true); roar(f); }      // 頂上實心牆：額外砸傷
      }
    }
  }
  return { control, advance, after, strike };
}
