// 奶蛙（nailong）的坦克技能：花崗岩皮（常駐減傷）、越殘越痛、滾石、大地震擊。衝撞與泰山壓頂在 sim.js
// createMatch 把共用工具傳進來，這裡只讀寫角色狀態與發出 events
const clear = q => q.shield <= 0 && q.ghost <= 0 && q.safe <= 0;

// 越殘越痛：滿血 1 倍，血量歸零前最多 1 + grit 倍
export const grit = f => f.def.grit ? 1 + f.def.grit * (1 - Math.max(0, f.hp) / f.maxHp) : 1;
// 常駐減傷。小數留到下一次，連續小傷害才不會被四捨五入吃掉或多算
export function harden(f, amount) { const exact = amount * (1 - f.def.hide) + f.frac, n = Math.floor(exact + 1e-9); f.frac = exact - n; return n; }

export function createFrog({ match, world, emit, setState, hurt, smash, nick, foesOf, aimHit, barrierHit, crush }) {
  let id = 0;

  function control(f, it) {
    if (f.state !== 'normal') return;
    if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) { f.cd.e = f.def.cd.e; setState(f, 'pound'); emit('poundStart', f); }
    else if ((it.gPressed || it.slot === 4) && f.cd.g <= 0 && f.throwT <= 0) { f.cd.g = f.def.cd.g; f.throwT = f.def.rock.windup; emit('rockStart', f); }
  }

  // 滾石：貼著地面往前滾，碰到人或牆就碎
  function toss(f) {
    const s = f.def.rock, d = { x: Math.sin(f.yaw), z: Math.cos(f.yaw) }, pos = { x: f.pos.x + d.x * 0.7, y: f.pos.y + s.r, z: f.pos.z + d.z * 0.7 };
    match.orbs.push({ id: 8e5 + ++id, owner: f.index, kind: 'rock', t: s.life, pos, vel: { x: d.x * s.speed, y: 0, z: d.z * s.speed } });
    emit('rock', f, { pos: { ...pos }, dir: { x: d.x, y: 0, z: d.z } });
  }
  function roll(f, b, dt) {
    const s = f.def.rock, v = Math.hypot(b.vel.x, b.vel.z) || 1, d = { x: b.vel.x / v, y: 0, z: b.vel.z / v }, L = v * dt;
    // 低矮的台階滾得上去，所以從球心偏上的高度找牆
    const o = { x: b.pos.x, y: b.pos.y + 0.35, z: b.pos.z }, w0 = world.raycast(o.x, o.y, o.z, d.x, 0, d.z, L + s.r, true), bar = barrierHit(o.x, o.y, o.z, d.x, 0, d.z, w0 ? w0.t : L + s.r, f.index), w = bar || w0;
    const { foe, h } = aimHit(f, o, d, w ? w.t : L, s.r), go = h ? h.t : w ? Math.max(0, w.t - s.r) : L;
    b.pos.x += d.x * go; b.pos.z += d.z * go; b.t -= dt;
    const g = world.groundAt(b.pos.x, b.pos.z, 0.1, b.pos.y + 0.75);
    if (Number.isFinite(g) && b.pos.y - s.r - g < 0.35) { b.pos.y = g + s.r; b.vel.y = 0; }
    else { b.vel.y -= 22 * dt; b.pos.y += b.vel.y * dt; if (Number.isFinite(g) && b.pos.y < g + s.r) { b.pos.y = g + s.r; b.vel.y = 0; } if (b.pos.y < world.killY) b.t = 0; }
    if (!h && !w && b.t > 0) return;
    b.t = 0; emit('orbHit', f, { kind: 'rock', pos: { ...b.pos }, n: w && !h ? { x: w.nx, y: w.ny, z: w.nz } : null });
    if (h && !foe.dead) {
      const open = clear(foe); hurt(foe, s.damage, f, 'rock', { x: d.x * s.push, z: d.z * s.push, y: 0 }, 'body', { ...b.pos });
      if (open) { if (!foe.dead) foe.slow = Math.max(foe.slow, s.slow); f.haste = s.haste; }      // 打中：對手變慢、自己變快
    } else if (bar) crush(b.pos.x, b.pos.y, b.pos.z, s.r + 0.4, f.index, 'rock');
    else if (w) nick(w.brk, 2);
  }

  // 大地震擊：原地重踏，身邊一圈受傷並變慢
  function pound(f) {
    const s = f.def.pound; emit('pound', f, { pos: { ...f.pos }, radius: s.radius });
    for (const c of world.coversNear(f.pos.x, f.pos.y + 0.3, f.pos.z, 2.4)) smash(c);
    crush(f.pos.x, f.pos.y + 0.3, f.pos.z, 2.6, f.index, 'pound');
    for (const q of foesOf(f)) {
      const dx = q.pos.x - f.pos.x, dz = q.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 0.01, dy = q.pos.y - f.pos.y;
      if (q.dead || d > s.radius + q.r || dy > 1.5 || dy < -2 || q.state === 'dash' || !world.clear(f.pos.x, f.pos.y + 0.6, f.pos.z, q.pos.x, q.pos.y + 0.9, q.pos.z)) continue;
      const open = clear(q); hurt(q, s.damage, f, 'pound', { x: (dx / d) * s.push, z: (dz / d) * s.push, y: 0 }, 'body', { x: q.pos.x, y: q.pos.y + 0.6, z: q.pos.z });
      if (open && !q.dead) q.slow = Math.max(q.slow, s.slow);
    }
  }

  function advance(f, dt) {
    if (f.haste > 0) f.haste = Math.max(0, f.haste - dt);
    if (f.state !== 'pound') return;
    const s = f.def.pound; f.vel.x *= 0.8; f.vel.z *= 0.8;
    if (f.phase === 0 && f.t >= s.at) { f.phase = 1; pound(f); }
    if (f.t >= s.time) setState(f, 'normal');
  }
  return { control, toss, roll, advance };
}
