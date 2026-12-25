// 旋律歌者（melody_support）的戰鬥邏輯：三重奏（層數）、音律彈、安可護罩、盛大謝幕曲與魅惑。
// createMatch 把共用工具傳進來，這裡只讀寫角色狀態與發出 events
import { forward, GATE_DAMAGE } from './defs.js';
import { blocks } from './iron.js';
import { refusing, thinking } from './dragon.js';

const HOLD = { charge: 1, slamUp: 1, slamFall: 1, ram: 1, haul: 1, roar: 1, collapse: 1, dead: 1 };      // 霸體或已經倒地：吃傷害，不會被魅惑

export function createMelody({ match, world, fighters, emit, setState, hurt, heal, smash, nick, foesOf }) {
  let orbId = 0, waveId = 0;
  // 聲音過得去嗎：木門擋不住
  const heard = (a, y, b) => { const dx = b.pos.x - a.x, dy = b.pos.y + y - a.y, dz = b.pos.z - a.z, l = Math.hypot(dx, dy, dz) || 0.01; return !world.raycast(a.x, a.y, a.z, dx / l, dy / l, dz / l, l - 0.02, true); };

  // 三重奏：滿 2 層後，下一招變成返場強化版並清空；大招只消耗、不累積
  function encore(f, gain) {
    if (f.encore >= f.def.encore) { f.encore = 0; emit('encore', f, { on: false }); return true; }
    if (gain && ++f.encore >= f.def.encore) emit('encore', f, { on: true });
    return false;
  }

  function control(f, it) {
    if (f.state !== 'normal') return;
    const def = f.def;
    if ((it.secondaryPressed || it.shiftPressed || it.slot === 2) && f.cd.secondary <= 0) aegis(f);
    else if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) {
      f.cd.e = def.cd.e; f.throwT = 0; f.big = encore(f, false); setState(f, 'finale'); emit('finaleStart', f, { big: f.big });
    } else if ((it.primaryPressed || it.primary || it.slot === 1) && f.cd.primary <= 0 && f.throwT <= 0) {
      f.cd.primary = def.cd.primary; f.throwT = def.note.windup; f.big = encore(f, true); emit('castStart', f, { big: f.big });
    }
  }

  // 音律彈：起手結束才送出
  function sing(f) {
    const s = f.def.note, o = match.eyePos(f), d = forward(f.yaw, f.pitch), w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 0.7), k = w ? Math.max(0, w.t - s.r) : 0.45;
    const pos = { x: o.x + d.x * k, y: o.y + d.y * k, z: o.z + d.z * k }, v = s.speed * (f.boss ? 1.12 : 1), kind = f.big ? 'chord' : 'note';
    f.big = false;
    match.orbs.push({ id: 5e5 + ++orbId, owner: f.index, kind, t: s.life, pos, vel: { x: d.x * v, y: d.y * v, z: d.z * v } });
    emit('cast', f, { kind, pos: { ...pos }, dir: d });
  }
  // 音律彈停下來：直擊傷害；強化版再炸開一圈和弦震波，躲在掩體後也會被波及
  function land(f, b, foe, h, w, d, wood) {
    const s = f.def.note, big = b.kind === 'chord', pos = { ...b.pos };
    b.t = 0;
    emit('orbHit', f, { kind: b.kind, pos, n: w && !h ? { x: w.nx, y: w.ny, z: w.nz } : null });
    if (h) hurt(foe, (s.damage + (big ? s.blast.damage : 0)) * s.parts[h.part] * wood, f, big ? 'chord' : 'note', { x: d.x * s.push, z: d.z * s.push, y: 0 }, h.part, pos, h.part === 'head', wood < 1);
    else if (w) nick(w.brk, big ? 2 : 0.8);
    if (!big) return;
    const from = { x: pos.x - d.x * 0.3, y: pos.y - d.y * 0.3 + 0.1, z: pos.z - d.z * 0.3 };
    for (const q of foesOf(f)) {
      if (q.dead) continue;
      const dx = q.pos.x - pos.x, dy = q.pos.y + 0.95 - pos.y, dz = q.pos.z - pos.z, l = Math.hypot(dx, dy, dz), hl = Math.hypot(dx, dz) || 1;
      if (l > s.blast.radius + q.r) continue;
      const seen = heard(from, 1, q);
      if (!(h && q === foe)) hurt(q, s.blast.damage * (seen ? 1 : s.blast.cover) * wood, f, 'chord', { x: (dx / hl) * s.blast.push, z: (dz / hl) * s.blast.push, y: 0 }, 'body', { x: q.pos.x, y: q.pos.y + 1, z: q.pos.z }, undefined, wood < 1);
      if (!q.dead && q.shield <= 0 && q.ghost <= 0 && q.safe <= 0) q.slow = Math.max(q.slow, s.blast.slow);
    }
  }

  // 安可護罩：吸收傷害並加速；強化版多回血，並推開貼身的人
  function aegis(f) {
    const s = f.def.aegis, big = encore(f, true);
    f.cd.secondary = f.def.cd.secondary; f.throwT = 0; f.busy = s.busy; f.aegis = s.time + (f.boss ? 0.5 : 0); f.ward = s.absorb * (f.boss ? 1.3 : 1);
    emit('aegis', f, { on: true, big, pos: { ...f.pos } });
    if (!big) return;
    heal(f, s.heal);
    for (const q of foesOf(f)) {
      const dx = q.pos.x - f.pos.x, dz = q.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 0.01;
      if (q.dead || d > s.radius + q.r || Math.abs(q.pos.y - f.pos.y) > 1.6 || !world.clear(f.pos.x, f.pos.y + 1, f.pos.z, q.pos.x, q.pos.y + 1, q.pos.z)) continue;
      hurt(q, s.damage, f, 'encore', { x: (dx / d) * s.push, z: (dz / d) * s.push, y: s.up }, 'body', { x: q.pos.x - (dx / d) * q.r, y: q.pos.y + 1.1, z: q.pos.z - (dz / d) * q.r });
    }
  }
  function dropAegis(f, broke) { f.aegis = f.ward = 0; emit('aegis', f, { on: false, broke }); }
  // 護罩先吃傷害；回傳剩下要扣的血量
  function soak(f, amount, from, kind, at) {
    if (!(f.ward > 0) || amount <= 0) return amount;
    const used = Math.min(f.ward, amount); f.ward -= used; f.sinceHurt = 0;
    emit('wardHit', f, { by: from.index, kind, amount: Math.round(used), pos: at || { x: f.pos.x, y: f.pos.y + 1, z: f.pos.z } });
    if (f.ward <= 0) dropAegis(f, true);
    return amount - used;
  }

  // 盛大謝幕曲：從施放位置往前推的扇形音浪
  function release(f) {
    const s = f.def.finale, w = { id: ++waveId, owner: f.index, yaw: f.yaw, go: 0.4, range: s.range + (f.big ? s.bigRange : 0) + (f.boss ? 2 : 0), big: f.big, struck: [], pos: { x: f.pos.x, y: f.pos.y, z: f.pos.z } };
    match.waves.push(w); f.big = false;
    emit('finale', f, { id: w.id, pos: { ...w.pos }, yaw: w.yaw, range: w.range, big: w.big });
  }
  function stepWaves(dt) {
    for (const w of match.waves) {
      const f = fighters[w.owner], s = f.def.finale, was = w.go; w.go = Math.min(w.range, w.go + s.speed * dt);
      // 前緣掃過的可破壞掩體先碎掉，後面的人才照得到
      for (const k of [-0.8, -0.4, 0, 0.4, 0.8]) { const d = forward(w.yaw + k * s.half); for (const id of world.coversNear(w.pos.x + d.x * w.go, w.pos.y + 0.7, w.pos.z + d.z * w.go, 0.55)) smash(id); }
      for (const q of foesOf(f)) {
        if (q.dead || w.struck.includes(q.index)) continue;
        const dx = q.pos.x - w.pos.x, dz = q.pos.z - w.pos.z, d = Math.hypot(dx, dz) || 0.01, side = Math.atan2(dx, dz) - w.yaw, a = Math.abs(Math.atan2(Math.sin(side), Math.cos(side)));
        if (d > w.go + q.r + 0.2 || d < was - 1.6 || (d > 1 && a > s.half + Math.atan(q.r / d)) || q.pos.y > w.pos.y + s.high || q.pos.y + q.h < w.pos.y - 1.4) continue;
        if (!heard({ x: w.pos.x, y: w.pos.y + 1.2, z: w.pos.z }, 1.2, q)) continue;
        const g = world.hasGate && world.gateHit(w.pos.x, w.pos.y + 1.2, w.pos.z, dx / d, (q.pos.y - w.pos.y) / d, dz / d, d) ? GATE_DAMAGE : 1;
        const time = Math.min(s.charm[1], s.charm[0] + (w.big ? 0.2 : 0) + 0.15 * w.struck.length), hold = blocks(q, f, 'finale') || refusing(q, f, 'finale') || thinking(q), open = q.ghost <= 0 && q.shield <= 0 && q.safe <= 0;
        w.struck.push(q.index); if (open) w.range = Math.min(s.range + s.extendMax, w.range + s.extend);      // 每命中一人，音浪多走一段
        hurt(q, s.damage * g * (f.boss ? 1.1 : 1), f, 'finale', { x: (dx / d) * s.push, z: (dz / d) * s.push, y: 0 }, 'body', { x: q.pos.x - (dx / d) * q.r, y: q.pos.y + 1.15, z: q.pos.z - (dz / d) * q.r }, undefined, g < 1);
        if (open && !hold) charm(q, f, time);
      }
      w.done = w.go >= w.range;
      if (w.done) emit('finaleEnd', f, { id: w.id });
    }
    if (match.waves.some(w => w.done)) match.waves = match.waves.filter(w => !w.done);
  }

  // 魅惑：不能出招，慢慢走向施放者
  function charm(q, by, time) {
    if (q.dead || match.over || q.safe > 0 || q.ghost > 0 || q.shield > 0 || q.tough > 0 || HOLD[q.state]) return false;
    if (q.state === 'chant') { emit('interrupted', q); q.cd.e = Math.min(q.cd.e, q.def.meteor.interruptCd); }
    else if ((q.state === 'gesture' && q.t < q.def.gesture.at) || q.scoped) emit('interrupted', q);
    q.scoped = false; q.gliding = false; q.dashCleave = false; q.throwT = q.charge = q.fireBuf = q.pBuf = q.punchBuf = 0; q.charmBy = by.index; q.stun = time;
    setState(q, 'charm'); emit('charm', q, { by: by.index, time }); return true;
  }
  function endCharm(f) { f.charmBy = -1; f.stun = 0; setState(f, 'normal'); emit('charmEnd', f); }

  // 每格推進；所有角色都會經過這裡（任何人都可能被魅惑）
  function advance(f, dt) {
    if (f.aegis > 0 && (f.aegis -= dt) <= 0) dropAegis(f, false);
    if (f.state === 'finale') {
      const s = f.def.finale;
      if (f.phase === 0 && f.t >= s.at) { f.phase = 1; release(f); }
      if (f.t >= s.time) setState(f, 'normal');
    } else if (f.state === 'charm') {
      const by = fighters[f.charmBy];
      if (!by || by.dead || by.gone || match.over || f.dead || f.t >= f.stun) return endCharm(f);
      if (match.frozen) return;
      const dx = by.pos.x - f.pos.x, dz = by.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 0.01, nx = dx / d, nz = dz / d;
      const g = world.groundAt(f.pos.x + nx * 0.7, f.pos.z + nz * 0.7, 0.1, f.pos.y + 0.7), safe = Number.isFinite(g) && g > f.pos.y - 1.2;      // 前面沒有地板就停下，不會自己走下懸崖
      const v = safe && d > by.r + f.r + 0.35 ? f.def.speed * (f.slow > 0 ? 0.3 : 0.45) : 0, k = Math.min(1, dt * (f.onGround ? 14 : 2));
      f.vel.x += (nx * v - f.vel.x) * k; f.vel.z += (nz * v - f.vel.z) * k;
    } else if (f.charmBy >= 0) f.charmBy = -1;
  }

  return { control, sing, land, advance, soak, stepWaves, charm };
}
