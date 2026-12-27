// TheShy（theshy_top）：進攻本能（前進加速＋吸血、後退變慢）、擲矛、暗裔利刃、天神下凡。
// createMatch 把共用工具傳進來，這裡只讀寫角色狀態與發出 events
import { forward } from './defs.js';

const clear = q => q.shield <= 0 && q.ghost <= 0 && q.safe <= 0;
// 甜區能打斷的蓄力（惠惠的詠唱與康神的手勢由 hurt 處理）
const WINDUP = { tide: 1, wall: 1, shrine: 1, finale: 1 };
// 天神下凡期間身體放大，被打中的範圍跟著變大；推擠與卡位用的半徑不變，才不會變身瞬間卡進牆裡
export const bulk = f => 1 + (f.def.god ? (f.def.god.size - 1) * f.grow : 0);
// 暗裔利刃此刻的距離：甜區是最外圈那一段
export const blade = f => { const s = f.def.darkin, k = f.god > 0 ? f.def.god.reach : 1; return { range: s.range * k, sweet: s.sweet * k }; };
export const strideMult = f => { const s = f.def.stride; return !s || !f.stride ? 1 : f.stride > 0 ? s.fast : s.slowed; };

export function createShy({ match, world, emit, setState, hurt, smash, nick, foesOf, aimHit, gateCross, barrierHit, crush }) {
  let id = 0;

  // 移動方向與「指向最近敵人」的點積決定前進或後退；沒在動、重疊或看不到人時一律算中立，不會除以零
  function face(f, wx, wz) {
    const s = f.def.stride, l = Math.hypot(wx, wz); let near = null, bd = 1e9;
    if (l > 0.1) for (const q of foesOf(f)) { if (q.dead || q.gone || match.hidden(f, q)) continue; const d = Math.hypot(q.pos.x - f.pos.x, q.pos.z - f.pos.z); if (d < bd) { bd = d; near = q; } }
    const dot = near && bd > 0.05 ? (wx * (near.pos.x - f.pos.x) + wz * (near.pos.z - f.pos.z)) / (l * bd) : 0;
    f.stride = dot > s.cos ? 1 : dot < -s.cos ? -1 : 0;
    if (f.stride > 0) f.press = s.hold;
  }
  // 吸血：照實際扣掉的血量算，小數累積到整數才補
  function leech(f, amount) {
    if (f.dead || !(amount > 0)) return;
    const k = f.god > 0 ? f.def.god.sap : f.press > 0 ? f.def.stride.sap : 0; if (!k) return;
    f.sapped += amount * k; const n = Math.floor(f.sapped + 1e-6); f.sapped -= n;
    if (n > 0 && f.hp < f.maxHp) { const was = f.hp; f.hp = Math.min(f.maxHp, was + n); emit('sap', f, { amount: f.hp - was }); }
  }

  function control(f, it) {
    const def = f.def, roaring = f.state === 'descend'; if (f.state !== 'normal' && !(roaring && f.t > 0.2)) return;      // 咆哮到一半就能接重砸
    if ((it.secondaryPressed || it.shiftPressed || it.slot === 2) && f.cd.secondary <= 0) {
      f.cd.secondary = def.cd.secondary * (f.god > 0 ? def.god.cdMult : 1); f.throwT = 0; f.dir = { x: Math.sin(f.yaw), z: Math.cos(f.yaw) };
      if (f.stride >= 0) f.press = Math.max(f.press, def.darkin.at + 0.1);      // 往前砸也算前進
      setState(f, 'darkin'); const b = blade(f); emit('darkinStart', f, { pos: { ...f.pos }, radius: b.range });
    } else if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) {
      f.cd.e = def.cd.e; f.throwT = 0; f.god = def.god.time; f.cd.secondary = 0; setState(f, 'descend');
      emit('godStart', f, { pos: { ...f.pos }, time: def.god.time });
    } else if ((it.primaryPressed || it.primary || it.slot === 1) && f.cd.primary <= 0 && f.throwT <= 0) {
      f.cd.primary = def.cd.primary; f.throwT = def.spear.windup; emit('hurl', f);
    }
  }

  function cast(f) {
    const s = f.def.spear, o = match.eyePos(f), d = forward(f.yaw, f.pitch), w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 0.7), k = w ? Math.max(0, w.t - s.r) : 0.5, pos = { x: o.x + d.x * k, y: o.y + d.y * k - (w ? 0 : 0.05), z: o.z + d.z * k };
    match.orbs.push({ id: 7e5 + ++id, owner: f.index, kind: 'spear', t: s.life, pos, vel: { x: d.x * s.speed, y: d.y * s.speed + (w ? 0 : 0.05 / s.life), z: d.z * s.speed } });
    emit('cast', f, { kind: 'spear', pos: { ...pos }, dir: d });
  }
  function fly(f, b, dt) {
    const s = f.def.spear, v = Math.hypot(b.vel.x, b.vel.y, b.vel.z) || 1, d = { x: b.vel.x / v, y: b.vel.y / v, z: b.vel.z / v }, L = v * Math.min(dt, Math.max(0, b.t)); b.t -= dt;
    const w0 = world.raycast(b.pos.x, b.pos.y, b.pos.z, d.x, d.y, d.z, L + s.r * 0.5, true), bar = barrierHit(b.pos.x, b.pos.y, b.pos.z, d.x, d.y, d.z, w0 ? w0.t : L + s.r * 0.5, f.index), w = bar || w0;
    const { foe, h: h0 } = aimHit(f, b.pos, d, w ? w.t : L, s.r), h = foe.dead ? null : h0, go = h ? h.t : w ? Math.max(0, w.t - s.r * 0.5) : L;
    if (!b.wood && gateCross(f, b.pos, d, go) < 1) b.wood = true;
    b.pos.x += d.x * go; b.pos.y += d.y * go; b.pos.z += d.z * go;
    if (!h && !w) return;
    b.t = 0; emit('orbHit', f, { kind: 'spear', hit: !!h, pos: { ...b.pos }, n: h ? null : { x: w.nx, y: w.ny, z: w.nz } });
    if (h) {
      const was = foe.hp; hurt(foe, s.damage * (b.wood ? 0.65 : 1), f, 'spear', { x: d.x * s.push, z: d.z * s.push, y: 0 }, h.part, { ...b.pos }, false, !!b.wood);
      if (foe.hp < was && !foe.dead) foe.chill = Math.max(foe.chill, s.chill);
    } else if (bar) crush(b.pos.x, b.pos.y, b.pos.z, s.r + 0.4, f.index, 'spear'); else nick(w.brk, 1);
  }

  // 突進到敵人面前就停住，不會從身上滑過去砸到空氣
  function held(f) {
    const stop = blade(f).sweet + 0.3;
    for (const q of foesOf(f)) { if (q.dead || q.state === 'dash' || Math.abs(q.pos.y - f.pos.y) > 1.9) continue; const x = q.pos.x - f.pos.x, z = q.pos.z - f.pos.z, d = Math.hypot(x, z); if (d < stop && (d < 0.5 || (x * f.dir.x + z * f.dir.z) / d > 0.3)) return true; }
    return false;
  }
  // 暗裔利刃落地：內圈普通傷害，劍鋒外圈是甜區
  function smite(f) {
    const s = f.def.darkin, { range, sweet } = blade(f), p = f.pos, m = (sweet + range) / 2, at = { x: p.x + f.dir.x * m, y: p.y, z: p.z + f.dir.z * m }; let edge = false;
    for (const c of world.coversNear(at.x, at.y + 0.6, at.z, 1.3)) if (world.isLight(c)) smash(c);
    crush(at.x, at.y + 0.6, at.z, 1.4, f.index, 'darkin');
    for (const q of foesOf(f)) {
      const x = q.pos.x - p.x, z = q.pos.z - p.z, d = Math.hypot(x, z) || 0.01, y = q.pos.y - p.y;
      if (q.dead || d > range + q.r || Math.abs(y) > 1.9 || (d > 0.7 && (x * f.dir.x + z * f.dir.z) / d < s.cos) || !world.clear(p.x, p.y + 1.1, p.z, q.pos.x, q.pos.y + 1.1, q.pos.z)) continue;
      const tip = d >= sweet, n = d > 0.05 ? { x: x / d, z: z / d } : f.dir, hitAt = { x: q.pos.x - n.x * q.r * 0.7, y: q.pos.y + 1, z: q.pos.z - n.z * q.r * 0.7 };
      if (tip) { edge = true; if (clear(q) && WINDUP[q.state] && q.phase === 0) emit('interrupted', q); }
      emit('darkinHit', f, { on: q.index, tip, pos: hitAt });
      hurt(q, (tip ? s.outer : s.inner) * (f.boss ? 1.1 : 1), f, 'darkin', tip ? { x: n.x * s.push, z: n.z * s.push, y: s.lift, stun: s.stun } : { x: n.x * s.nudge, z: n.z * s.nudge, y: 0 }, 'body', hitAt, tip);
    }
    emit('darkin', f, { pos: { ...p }, dir: { x: f.dir.x, y: 0, z: f.dir.z }, radius: range, edge });
  }

  function calm(f) { if (f.god > 0) { f.god = 0; emit('godEnd', f, { pos: { ...f.pos } }); } }
  // 擊殺延長天神下凡
  function reap(f) { if (f.god > 0 && !f.dead) { f.god += f.def.god.extend; emit('godMore', f, { time: f.god }); } }
  // 陣亡：立刻收起巨翼、還原體型與吸血
  function clearStatuses(f) { f.chill = 0; if (f.def.god) { calm(f); f.grow = 0; f.stride = 0; f.press = 0; f.sapped = 0; } }

  function advance(f, dt) {
    if (f.chill > 0) f.chill = Math.max(0, f.chill - dt);
    const def = f.def; if (!def.god) return;
    if (f.press > 0) f.press = Math.max(0, f.press - dt);
    if (match.over) calm(f); else if (f.god > 0 && f.god - dt <= 0) calm(f); else if (f.god > 0) f.god -= dt;
    f.grow = Math.max(0, Math.min(1, f.grow + (f.god > 0 ? 1 : -1) * dt / def.god.swell));
    if (f.state === 'darkin') {
      const s = def.darkin;
      if (f.t < s.at) {
        f.dir.x = Math.sin(f.yaw); f.dir.z = Math.cos(f.yaw);
        const v = held(f) ? 0 : f.t > s.from ? s.lunge * (f.slow > 0 ? 0.5 : 1) : 1.5; f.vel.x = f.dir.x * v; f.vel.z = f.dir.z * v; f.stepUp = 0.6;
      } else {
        if (!f.hitDone) { f.hitDone = true; smite(f); }
        f.vel.x *= 0.72; f.vel.z *= 0.72;
      }
      if (f.t >= s.time) setState(f, 'normal');
    } else if (f.state === 'descend' && f.t >= def.god.roar) setState(f, 'normal');
  }
  return { control, face, leech, cast, fly, advance, reap, clearStatuses };
}
