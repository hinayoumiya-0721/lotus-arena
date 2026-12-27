// GPT娘・防禦龍（defense_dragon）的戰鬥邏輯：串流吐字、政策拒答盾與龍尾橫掃、額度已滿領域與沉默。
// createMatch 把共用工具傳進來，這裡只讀寫角色狀態與發出 events
import { forward } from './defs.js';
import { facing } from './iron.js';

const FIELD = { shrine: 1 };      // 範圍領域的切割擋不住
// 拒答盾擋得掉傷害的遠程與直射攻擊；近身攻擊只擋擊退與打斷。爆炸類看爆心在哪一側（見 iron.js 的 PUSHED）
const RANGED = { shot: 1, pistol: 1, ak: 1, deagle: 1, spray: 1, orb: 1, beam: 1, well: 1, bolt: 1, wall: 1, slash: 1, fuga: 1, mbolt: 1, meteor: 1, note: 1, chord: 1, finale: 1, token: 1, guitarOuter: 1, log: 1, ball: 1, spear: 1, leek: 1, sonic: 1 };
export const refusing = (f, from, kind, push) => f.state === 'refuse' && from !== f && !FIELD[kind] && facing(f, from, kind, push, f.def.refuse.cone);
export const thinking = f => f.state === 'think' && f.phase === 0;
// 還沒放出來的蓄力：會被脈衝打斷，對應的技能冷卻退一半
const WINDUP = { gesture: 'e', tide: 'e', wall: 'e', shrine: 'e', finale: 'e', guard: 'secondary', spin: 'secondary', sonic: 'e' };
const pending = q => q.state === 'gesture' ? q.t < q.def.gesture.at : q.state === 'guard' || q.state === 'spin' || q.phase === 0;

export function createDragon({ match, world, fighters, emit, setState, hurt, heal, smash, nick, foesOf }) {
  let orbId = 0;

  function control(f, it) {
    if (f.state !== 'normal') return;
    const def = f.def;
    if ((it.secondaryPressed || it.shiftPressed || it.slot === 2) && f.cd.secondary <= 0) {
      f.cd.secondary = def.cd.secondary; f.burst = 0; f.soaked = 0; f.heavy = f.refused = false; setState(f, 'refuse'); emit('refuse', f, { pos: { ...f.pos }, yaw: f.yaw });
    } else if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) {
      f.cd.e = def.cd.e; f.burst = 0; setState(f, 'think'); emit('think', f, { pos: { ...f.pos }, radius: reach(f), time: def.think.at });
    } else if ((it.primaryPressed || it.primary || it.slot === 1) && f.cd.primary <= 0 && f.burst <= 0) {
      f.cd.primary = def.cd.primary; f.burst = def.token.count; f.burstT = def.token.windup; emit('castStart', f);
    }
  }
  const reach = f => f.def.think.radius + (f.boss ? 1.5 : 0);

  // 能量針：直線飛行，上下文層數越高越快
  function speak(f) {
    const s = f.def.token, o = match.eyePos(f), d = forward(f.yaw, f.pitch), w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 0.7), k = w ? Math.max(0, w.t - s.r) : 0.45;
    const pos = { x: o.x + d.x * k, y: o.y + d.y * k, z: o.z + d.z * k }, v = s.speed * (1 + s.ctxSpeed * f.ctx) * (f.boss ? 1.12 : 1);
    match.orbs.push({ id: 7e5 + ++orbId, owner: f.index, kind: 'token', t: s.life, pos, vel: { x: d.x * v, y: d.y * v, z: d.z * v } });
    emit('cast', f, { kind: 'token', n: s.count - f.burst, pos: { ...pos }, dir: d });
  }
  function land(f, b, foe, h, w, d, wood) {
    const s = f.def.token, pos = { ...b.pos }; b.t = 0;
    emit('orbHit', f, { kind: 'token', pos, n: w && !h ? { x: w.nx, y: w.ny, z: w.nz } : null });
    if (!h) { if (w) nick(w.brk, 0.35); return; }
    if (foe.ghost <= 0 && foe.shield <= 0 && foe.safe <= 0) { f.ctx = f.ctxOn === foe.index && f.ctxT > 0 ? Math.min(s.ctxMax, f.ctx + 1) : 1; f.ctxOn = foe.index; f.ctxT = s.ctxHold; }
    hurt(foe, s.damage * s.parts[h.part] * wood, f, 'token', { x: d.x * s.push, z: d.z * s.push, y: 0 }, h.part, pos, h.part === 'head', wood < 1);
  }

  // 受傷結算前：固定減傷、拒答盾、讀條減傷。小數留到下一次，連續小傷害才不會被四捨五入吃掉減免
  function guard(f, amount, from, kind, wall) {
    const r = f.def.refuse, cut = wall && RANGED[kind] ? r.cut : 0, exact = amount * (1 - f.def.armor) * (1 - cut) * (thinking(f) ? 1 - f.def.think.cut : 1) + f.frac, n = Math.floor(exact + 1e-9);
    f.frac = exact - n;
    if (cut) { f.soaked += amount * cut; f.heavy = amount >= r.heavy; }
    return n;
  }
  // 結算後還站著：擋下高傷技能或累積夠多就回血，一面盾最多一次
  function answer(f) {
    const r = f.def.refuse; if (f.state !== 'refuse' || f.refused || f.dead || (!f.heavy && f.soaked < r.quota)) return;
    f.refused = true; const n = f.heavy ? r.heal[1] : r.heal[0], was = f.hp; heal(f, n);
    emit('refused', f, { amount: Math.round(f.hp - was), pos: { x: f.pos.x, y: f.pos.y + f.h, z: f.pos.z } });
  }

  // 龍尾橫掃：身邊一圈都掃得到
  function sweep(f) {
    const s = f.def.refuse.tail; let hit = false;
    for (const id of world.coversNear(f.pos.x, f.pos.y + 0.6, f.pos.z, s.range * 0.75)) if (world.isLight(id)) smash(id);
    for (const q of foesOf(f)) {
      const dx = q.pos.x - f.pos.x, dz = q.pos.z - f.pos.z, d = Math.hypot(dx, dz), nx = d > 0.05 ? dx / d : Math.sin(f.yaw), nz = d > 0.05 ? dz / d : Math.cos(f.yaw);
      if (q.dead || d > s.range + q.r || Math.abs(q.pos.y - f.pos.y) > 1.6 || !world.clear(f.pos.x, f.pos.y + 1, f.pos.z, q.pos.x, q.pos.y + 1, q.pos.z)) continue;
      hit = true; hurt(q, s.damage * (f.boss ? 1.1 : 1), f, 'tail', { x: nx * s.push, z: nz * s.push, y: s.up, stun: s.stun }, 'body', { x: q.pos.x - nx * q.r, y: q.pos.y + 0.9, z: q.pos.z - nz * q.r }); q.shoved = 0.7;
    }
    emit('tail', f, { pos: { ...f.pos }, yaw: f.yaw, hit });
  }

  // 額度已滿：全向脈衝，傷害、碎輕型掩體、打斷蓄力、沉默
  function pulse(f) {
    const s = f.def.think, rad = reach(f), at = { ...f.pos };
    emit('pulse', f, { pos: at, radius: rad });
    for (const id of world.coversNear(at.x, at.y + 0.8, at.z, rad)) if (world.isLight(id)) smash(id);      // 輕型木箱：整個領域內都震碎
    for (const id of world.coversNear(at.x, at.y + 0.8, at.z, s.coverRadius)) smash(id);                 // 一般可破壞掩體：要夠近
    for (const q of foesOf(f)) {
      const dx = q.pos.x - at.x, dz = q.pos.z - at.z, d = Math.hypot(dx, dz) || 0.01;
      if (q.dead || d > rad + q.r || Math.abs(q.pos.y - at.y) > s.high) continue;
      const open = q.ghost <= 0 && q.shield <= 0 && q.safe <= 0, seen = world.clear(at.x, at.y + 1.1, at.z, q.pos.x, q.pos.y + 1.1, q.pos.z);
      hurt(q, s.damage * (seen ? 1 : s.cover) * (f.boss ? 1.1 : 1), f, 'pulse', { x: (dx / d) * s.push, z: (dz / d) * s.push, y: s.up }, 'body', { x: q.pos.x - (dx / d) * q.r, y: q.pos.y + 1.1, z: q.pos.z - (dz / d) * q.r });
      if (open) silence(q, f, s.mute);
    }
  }
  function silence(q, by, time) {
    if (q.dead || match.over || q.safe > 0 || q.ghost > 0 || q.shield > 0) return false;
    const key = WINDUP[q.state];
    if (q.state === 'chant') { emit('interrupted', q); q.cd.e = Math.min(q.cd.e, q.def.meteor.interruptCd); setState(q, 'normal'); }
    else if (key && pending(q)) { emit('interrupted', q); q.cd[key] = Math.min(Math.max(q.cd[key], q.def.cd[key] * 0.4), q.def.cd[key] * 0.5); setState(q, 'normal'); }
    else if (q.scoped) { emit('interrupted', q); emit('scope', q, { on: false }); }
    if (q.scoped || q.state === 'normal') q.charge = 0;
    q.scoped = false; q.fireBuf = 0;
    q.mute = Math.max(q.mute, time); emit('muted', q, { by: by.index, time }); return true;
  }

  // 沉默中：右鍵技能與 E 不受理；移動、跳躍、普攻、換彈、互動照常。各角色的數字鍵對應不同，一起擋
  const SLOTS = { jiyue: [2, 4], niko: [2], kangshen: [], nailong: [3] };
  function gag(f, it) {
    const lock = SLOTS[f.id] || [2, 3], out = { ...it, secondaryPressed: false, ePressed: false };
    if (f.id !== 'nailong') out.shiftPressed = false;      // 奶龍的 Shift 是普攻衝撞
    if (f.id === 'niko') out.swapPressed = false;          // NiKo 的 E 就是換沙鷹
    if (lock.includes(it.slot)) out.slot = 0;
    return out;
  }

  // 每格推進；所有角色都會經過這裡（任何人都可能被沉默）
  function advance(f, dt) {
    if (f.mute > 0 && (f.mute = match.over ? 0 : Math.max(0, f.mute - dt)) <= 0 && !f.dead) emit('unmuted', f);
    if (!f.def.token) return;
    if (f.ctxT > 0 && (f.ctxT -= dt) <= 0) { f.ctxT = 0; f.ctx = 0; f.ctxOn = -1; }
    if (f.burst > 0) {
      if (f.dead || f.state !== 'normal' || match.over) f.burst = 0;
      else if ((f.burstT -= dt) <= 0) { f.burst--; f.burstT += f.def.token.gap; speak(f); }
    }
    if (f.state === 'refuse') {
      const s = f.def.refuse;
      if (f.phase === 0 && f.t >= s.tail.at) { f.phase = 1; sweep(f); }
      if (f.t >= s.time + (f.boss ? 0.3 : 0)) { setState(f, 'normal'); emit('refuseEnd', f); }
    } else if (f.state === 'think') {
      const s = f.def.think;
      if (f.phase === 0 && f.t >= s.at) { f.phase = 1; pulse(f); }
      if (f.t >= s.time) setState(f, 'normal');
    }
  }
  return { control, land, guard, answer, silence, gag, advance };
}
