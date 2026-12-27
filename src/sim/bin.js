// Bin（世一上，bin_toplaner）：剛背裝甲背後 40% 減傷、路燈剪刀二刀流＋第三下「咚！」、
// 右鍵反擊風暴（1.1s 免疫正側遠程彈道＋跳斬＋0.8s 暈眩）、E 鍵太陽升起（雙武旋風＋0.6s 正面致盲＋5s 世一上強化）。
import { wrap } from './defs.js';

const PUSHED = { meteor: 1, fuga: 1, well: 1 };
const COUNTER_RANGED = { shot: 1, pistol: 1, ak: 1, deagle: 1, spray: 1, bolt: 1, orb: 1, slash: 1, mbolt: 1, note: 1, chord: 1, token: 1, ball: 1, spear: 1, leek: 1 };

// 向量夾角（防 NaN）：回傳攻擊來源相對於角色正面的 cos 值（< 0 為背後半球）
function hitDot(f, from, kind, push) {
  let x = (from?.pos?.x ?? 0) - f.pos.x;
  let z = (from?.pos?.z ?? 0) - f.pos.z;
  if (PUSHED[kind] && push) {
    const px = Number(push.x) || 0, pz = Number(push.z) || 0;
    if (Math.hypot(px, pz) > 0.01) { x = -px; z = -pz; }
  }
  const l = Math.hypot(x, z);
  if (!Number.isFinite(l) || l < 0.05) return 1;
  const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
  const dot = (x * fx + z * fz) / l;
  return Number.isFinite(dot) ? dot : 1;
}

// 剛背裝甲：背後半球（180°）所有傷害減免 40%
export const isBackHit = (f, from, kind, push) =>
  !!f?.def?.bristle && from !== f && hitDot(f, from, kind, push) < 0;

// 反擊風暴：旋轉期間免疫正面與側面的遠程子彈普攻
export const deflects = (f, from, kind, push) =>
  !!f?.def?.counter && f.state === 'spin' && from !== f && !!COUNTER_RANGED[kind] && hitDot(f, from, kind, push) >= f.def.counter.cone;

export function createBin({ match, world, emit, setState, hurt, smash, foesOf, crushBarriers }) {
  const open = foe => foe.shield <= 0 && foe.ghost <= 0 && foe.safe <= 0;

  function clearStatuses(f) {
    f.sun = 0;
    f.binHits = 0;
    f.binHitT = 0;
    f.binLeaped = false;
    f.binTick = 0;
    f.binSnipTick = 0;
    f.binSnipHit = false;
    f.binDodged = 0;
    f.blindGold = 0;
  }

  function sweep(f, range, cos, fn) {
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    let any = false;
    for (const foe of foesOf(f)) {
      if (foe.dead || Math.abs(foe.pos.y - f.pos.y) > 1.9) continue;
      const dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d > range + foe.r) continue;
      if (d > 0.65 && (dx * fx + dz * fz) / d < cos) continue;
      if (!world.clear(f.pos.x, f.pos.y + 1.05, f.pos.z, foe.pos.x, foe.pos.y + 1.05, foe.pos.z)) continue;
      any = true;
      fn(foe, dx / d, dz / d, { x: foe.pos.x - (dx / d) * foe.r, y: foe.pos.y + 1.15, z: foe.pos.z - (dz / d) * foe.r });
    }
    return any;
  }

  function startLeap(f) {
    const c = f.def.counter;
    f.binLeaped = true;
    f.dir = { x: Math.sin(f.yaw), z: Math.cos(f.yaw) };
    f.vel.y = c.leapUp;
    f.onGround = false;
    setState(f, 'leap');
    emit('binLeap', f, { pos: { ...f.pos }, dir: { ...f.dir } });
  }

  function startSun(f) {
    const def = f.def;
    f.cd.e = def.cd.e;
    f.throwT = 0;
    f.binTick = 0;
    f.dir = { x: Math.sin(f.yaw), z: Math.cos(f.yaw) };
    setState(f, 'sun');
    emit('binSun', f, { pos: { ...f.pos }, dir: { ...f.dir }, radius: def.rising.radius });
  }

  function control(f, it) {
    const def = f.def;
    if (f.state === 'spin') {
      if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) return startSun(f);
      if (f.t >= def.counter.leapMinT && !f.binLeaped && (it.primaryPressed || it.secondaryPressed || it.shiftPressed || it.slot === 2)) {
        startLeap(f);
      }
      return;
    }
    if (f.state === 'snip') {
      if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) return startSun(f);
      if ((it.secondaryPressed || it.shiftPressed || it.slot === 2) && f.cd.secondary <= 0) {
        f.cd.secondary = def.cd.secondary;
        f.throwT = 0;
        f.binLeaped = false;
        f.binDodged = 0;
        setState(f, 'spin');
        emit('binSpin', f, { pos: { ...f.pos }, dur: def.counter.dur });
      }
      return;
    }
    if (f.state !== 'normal') return;
    if ((it.secondaryPressed || it.shiftPressed || it.slot === 2) && f.cd.secondary <= 0) {
      f.cd.secondary = def.cd.secondary;
      f.throwT = 0;
      f.binLeaped = false;
      f.binDodged = 0;
      setState(f, 'spin');
      emit('binSpin', f, { pos: { ...f.pos }, dur: def.counter.dur });
    } else if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) {
      startSun(f);
    } else if ((it.primaryPressed || it.primary || it.slot === 1) && f.cd.primary <= 0 && f.throwT <= 0) {
      const isSnip = f.binStep % 2 === 1;
      const spec = isSnip ? def.snip : def.lamp;
      const mul = f.sun > 0 ? def.rising.buffAtk : 1;
      f.binKind = isSnip ? 'snip' : 'lamp';
      f.binStep++;
      f.cd.primary = spec.every * mul;
      if (isSnip) {
        f.binBonk = false;
        f.binSnipTick = 0;
        f.binSnipHit = false;
        f.throwT = 0;
        setState(f, 'snip');
        emit('binSwing', f, { kind: 'snip', bonk: false, pos: { ...f.pos }, yaw: f.yaw });
      } else {
        const bonk = f.binHits >= 2;
        f.binBonk = bonk;
        f.throwT = spec.windup * mul;
        emit('binSwing', f, { kind: 'lamp', bonk, pos: { ...f.pos }, yaw: f.yaw });
      }
    }
  }

  // 左鍵路燈揮擊結算：敲碎木箱微擊退，第 3 下命中觸發「咚！」
  function strike(f) {
    const def = f.def;
    const spec = def.lamp;
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    const cx = f.pos.x + fx * 1.4, cz = f.pos.z + fz * 1.4;
    for (const id of world.coversNear(cx, f.pos.y + 0.8, cz, spec.coverRadius)) smash(id);
    crushBarriers?.(cx, f.pos.y + 0.8, cz, spec.coverRadius * 0.85, f.index, 'lamp');
    let hitAny = false;
    let didBonk = false;
    sweep(f, spec.range, spec.cos, (foe, nx, nz, p) => {
      hitAny = true;
      let dmg = spec.damage * (f.boss ? 1.1 : 1);
      let crit = false;
      if (open(foe)) {
        f.binHits++;
        f.binHitT = def.lamp.hitHold;
        if (f.binHits >= 3) {
          f.binHits = 0;
          dmg += def.lamp.bonkBonus;
          crit = true;
          didBonk = true;
          emit('binBonk', f, { on: foe.index, pos: p });
        }
      }
      hurt(foe, dmg, f, 'lamp',
        { x: nx * spec.push, z: nz * spec.push, y: spec.up, stun: spec.stun },
        'body', p, crit);
    });
    if (hitAny && !didBonk && f.binHits === 0) f.binHitT = 0;
  }

  // Gwen Q 三連剪結算：前兩剪快剪、第三剪中線重傷＋破木箱＋破盾穿透
  function snipStrike(f, step) {
    const def = f.def;
    const spec = def.snip;
    const final = step === spec.ticks.length - 1;
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    emit('binSnip', f, { step, final, pos: { ...f.pos }, yaw: f.yaw });
    if (final) {
      const cx = f.pos.x + fx * 1.9, cz = f.pos.z + fz * 1.9;
      for (const id of world.coversNear(cx, f.pos.y + 0.8, cz, 1.55)) if (world.isLight(id)) smash(id);
      crushBarriers?.(cx, f.pos.y + 0.8, cz, 1.4, f.index, 'snip');
    }
    const range = final ? spec.finalRange : spec.range;
    const pushPow = final ? spec.finalPush : spec.push;
    sweep(f, range, spec.cos, (foe, nx, nz, p) => {
      const dot = nx * fx + nz * fz;
      const center = dot >= spec.centerCos;
      let dmg = spec.dmg[step] * (f.boss ? 1.1 : 1);
      let crit = false;
      if (final && center) {
        dmg += spec.centerBonus;
        crit = true;
      }
      if (!f.binSnipHit && open(foe)) {
        f.binSnipHit = true;
        f.binHits++;
        f.binHitT = def.lamp.hitHold;
        if (f.binHits >= 3) {
          f.binHits = 0;
          dmg += def.lamp.bonkBonus;
          crit = true;
          emit('binBonk', f, { on: foe.index, pos: p });
        }
      }
      hurt(foe, dmg, f, 'snip',
        { x: nx * pushPow, z: nz * pushPow, y: final ? spec.up : 0.3, stun: 0, final },
        'body', p, crit);
    });
  }

  // 反擊風暴／跳斬結束：周圍小範圍傷害（每閃避一發遠程彈道增傷 20%）+ 0.8s 暈眩
  function counterBurst(f) {
    const c = f.def.counter;
    const dodged = f.binDodged || 0;
    const dmgMul = 1 + dodged * (c.dodgeBonus || 0);
    const at = { ...f.pos };
    for (const id of world.coversNear(at.x, at.y + 0.8, at.z, c.radius * 0.85)) if (world.isLight(id)) smash(id);
    crushBarriers?.(at.x, at.y + 0.8, at.z, c.radius * 0.75, f.index, 'counter');
    let hit = false;
    for (const foe of foesOf(f)) {
      if (foe.dead || Math.abs(foe.pos.y - at.y) > 2.0) continue;
      const dx = foe.pos.x - at.x, dz = foe.pos.z - at.z;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d > c.radius + foe.r) continue;
      if (!world.clear(at.x, at.y + 1.0, at.z, foe.pos.x, foe.pos.y + 1.0, foe.pos.z)) continue;
      hit = true;
      hurt(foe, c.damage * dmgMul * (f.boss ? 1.1 : 1), f, 'counter',
        { x: (dx / d) * c.push, z: (dz / d) * c.push, y: c.up, stun: c.stun },
        'body', { x: foe.pos.x, y: foe.pos.y + 1.0, z: foe.pos.z });
    }
    f.binLeaped = false;
    f.binDodged = 0;
    setState(f, 'normal');
    emit('binCounter', f, { pos: at, radius: c.radius, hit, dodged });
  }

  // 太陽升起：0.6s 暖金正面致盲
  function sunFlash(f) {
    const r = f.def.rising;
    const at = { ...f.pos };
    for (const foe of foesOf(f)) {
      if (foe.dead || !open(foe)) continue;
      const dx = at.x - foe.pos.x, dz = at.z - foe.pos.z;
      const d = Math.hypot(dx, dz);
      if (!Number.isFinite(d) || d > r.blindRadius || Math.abs(foe.pos.y - at.y) > 3.5) continue;
      if (d > 0.2) {
        const dot = (dx * Math.sin(foe.yaw) + dz * Math.cos(foe.yaw)) / d;
        if (!Number.isFinite(dot) || dot < r.blindCos) continue;
      }
      if (!world.clear(at.x, at.y + 1.2, at.z, foe.pos.x, foe.pos.y + foe.def.eye, foe.pos.z)) continue;
      foe.blind = Math.max(foe.blind, r.blindDur);
      foe.blindMax = Math.max(foe.blindMax, r.blindDur);
      foe.blindGold = Math.max(foe.blindGold, r.blindDur);
      emit('blinded', foe, { by: f.index, time: r.blindDur, gold: true });
    }
  }

  function advance(f, dt) {
    if (f.blindGold > 0) f.blindGold = match.over ? 0 : Math.max(0, f.blindGold - dt);
    if (!f.def.bristle) return;
    if (f.binHitT > 0 && (f.binHitT -= dt) <= 0) { f.binHitT = 0; f.binHits = 0; }
    if (f.sun > 0 && (f.sun -= dt) <= 0) { f.sun = 0; if (!f.dead) emit('binSunEnd', f); }

    const def = f.def;
    if (f.state === 'snip') {
      const spec = def.snip;
      const mul = f.sun > 0 ? def.rising.buffAtk : 1;
      while (f.binSnipTick < spec.ticks.length && f.t >= spec.ticks[f.binSnipTick] * mul) {
        const step = f.binSnipTick++;
        snipStrike(f, step);
      }
      if (f.t >= spec.time * mul) setState(f, 'normal');
    } else if (f.state === 'spin') {
      if (f.t >= def.counter.dur) counterBurst(f);
    } else if (f.state === 'leap') {
      const c = def.counter;
      f.stepUp = 0.6;
      f.vel.x = f.dir.x * c.leapSpeed;
      f.vel.z = f.dir.z * c.leapSpeed;
      if (f.t >= c.leapTime || (f.t >= 0.12 && f.onGround)) counterBurst(f);
    } else if (f.state === 'sun') {
      const r = def.rising;
      const k = Math.min(1, f.t / r.time);
      const sp = r.dashSpeed * (1 - 0.35 * k) * (f.slow > 0 ? 0.7 : 1);
      f.stepUp = 0.65;
      f.vel.x = f.dir.x * sp;
      f.vel.z = f.dir.z * sp;
      if (f.phase === 0 && f.t >= 0.08) {
        f.phase = 1;
        f.sun = r.buffDur * (f.boss ? 1.15 : 1);
        sunFlash(f);
      }
      for (const id of world.coversNear(f.pos.x, f.pos.y + 0.9, f.pos.z, r.radius * 0.78)) if (world.isLight(id)) smash(id);
      crushBarriers?.(f.pos.x, f.pos.y + 0.9, f.pos.z, r.radius * 0.7, f.index, 'sun');
      while (f.binTick < r.ticks.length && f.t >= r.ticks[f.binTick]) {
        const last = f.binTick === r.ticks.length - 1;
        f.binTick++;
        for (const foe of foesOf(f)) {
          if (foe.dead || Math.abs(foe.pos.y - f.pos.y) > 2.3) continue;
          const dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z;
          const d = Math.hypot(dx, dz) || 0.01;
          if (d > r.radius + foe.r) continue;
          if (!world.clear(f.pos.x, f.pos.y + 1.0, f.pos.z, foe.pos.x, foe.pos.y + 1.0, foe.pos.z)) continue;
          hurt(foe, r.tickDmg * (f.boss ? 1.1 : 1), f, 'sun',
            last ? { x: (dx / d) * r.push, z: (dz / d) * r.push, y: r.up, stun: 0.25 } : { x: (dx / d) * 2.5, z: (dz / d) * 2.5, y: 0.4, stun: 0 },
            'body', { x: foe.pos.x, y: foe.pos.y + 1.0, z: foe.pos.z });
        }
      }
      if (f.t >= r.time) { f.vel.x *= 0.4; f.vel.z *= 0.4; setState(f, 'normal'); }
    }
  }

  return { control, strike, advance, clearStatuses };
}
