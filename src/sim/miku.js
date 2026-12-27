// 初音未來（hatsune_miku）：高機動甩蔥游擊／音浪連射角
// 被動（世界第一的節奏）：每累積 4 次普攻命中，下一次技能或普攻獲得微幅彈速、傷害與移速提升（2.5s）。
// 左鍵（甩蔥連射）：中高速投擲旋轉大蔥（直線微弧彈道、支援 Dust2 木門穿射 65%）。
// 右鍵／Shift（音階衝刺・高跳）：高速衝刺並獲得 1.5s 短暫高跳加成。
// E 鍵大招（初音未來的消失・超高速音浪）：持續 1.6s 向前方持續噴射高頻電子音浪並輕微擊退減速。
import { forward } from './defs.js';

export function createMiku({ match, world, emit, setState, hurt, nick, foesOf, uika, gateCross, aimHit }) {
  let orbId = 0;

  function clearStatuses(f) {
    f.mikuBeat = 0;
    f.mikuBeatT = 0;
    f.mikuRhythm = 0;
    f.mikuAmp = 0;
    f.mikuHop = 0;
    f.mikuTick = 0;
    f.mikuSonicAmp = false;
  }

  function control(f, it, wx, wz, sy, cy) {
    if (f.state !== 'normal') return;
    const def = f.def;
    if ((it.secondaryPressed || it.shiftPressed || it.slot === 2) && f.cd.secondary <= 0) {
      const l = Math.hypot(wx, wz), dx = l > 0.2 ? wx / l : sy, dz = l > 0.2 ? wz / l : cy;
      f.dir = { x: dx, z: dz };
      f.cd.secondary = def.cd.secondary;
      f.mikuHop = def.dash.hopDur;
      setState(f, 'dash');
      emit('dash', f, { dir: { ...f.dir }, pos: { ...f.pos } });
      emit('mikuDash', f, { dir: { ...f.dir }, pos: { ...f.pos }, hop: def.dash.hopDur });
    } else if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) {
      const amp = f.mikuAmp > 0;
      if (amp) f.mikuAmp = 0;
      f.mikuSonicAmp = amp;
      f.cd.e = def.cd.e;
      f.throwT = 0;
      f.mikuTick = def.sonic.startAt;
      setState(f, 'sonic');
      emit('mikuSonicStart', f, { pos: { ...f.pos }, yaw: f.yaw, pitch: f.pitch, dur: def.sonic.dur, amp });
    } else if ((it.primaryPressed || it.primary || it.slot === 1) && f.cd.primary <= 0 && f.throwT <= 0) {
      f.cd.primary = def.cd.primary;
      f.throwT = def.leek.windup;
      const step = (f.mikuStep++) % 2;
      emit('mikuThrow', f, { step });
    }
  }

  function castLeek(f) {
    const s = f.def.leek, rh = f.def.rhythm;
    const o = match.eyePos(f), d = forward(f.yaw, f.pitch);
    const w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 0.75);
    const k = w ? Math.max(0, w.t - s.r) : 0.48;
    const pos = { x: o.x + d.x * k, y: o.y + d.y * k - (w ? 0 : 0.05), z: o.z + d.z * k };
    const amp = f.mikuAmp > 0;
    if (amp) f.mikuAmp = 0;
    const sp = s.speed * (amp ? rh.projMult : f.mikuRhythm > 0 ? 1.12 : 1) * (f.boss ? 1.1 : 1);
    match.orbs.push({
      id: 8e5 + ++orbId,
      owner: f.index,
      kind: 'leek',
      amp,
      t: s.life,
      pos,
      vel: { x: d.x * sp, y: (d.y + s.arcUp) * sp, z: d.z * sp },
    });
    emit('cast', f, { kind: 'leek', amp, pos: { ...pos }, dir: d });
  }

  function landLeek(f, b, foe, h, w, d, wood) {
    const s = f.def.leek, rh = f.def.rhythm, pos = { ...b.pos };
    b.t = 0;
    if (!h && w) {
      emit('orbHit', f, { kind: 'leek', pos, n: { x: w.nx, y: w.ny, z: w.nz } });
      nick(w.brk, 0.85);
      return;
    }
    const open = foe.ghost <= 0 && foe.shield <= 0 && foe.safe <= 0;
    let triggered = false;
    if (open) {
      f.mikuBeat = (f.mikuBeat || 0) + 1;
      f.mikuBeatT = rh.hold;
      if (f.mikuBeat >= rh.hits) {
        f.mikuBeat = 0;
        f.mikuRhythm = rh.dur;
        f.mikuAmp = 1;
        triggered = true;
      }
    }
    emit('mikuLeekHit', f, { pos, hit: true, beat: f.mikuBeat, amp: !!b.amp });
    if (triggered) emit('mikuRhythm', f, { pos: { ...f.pos }, dur: rh.dur });
    hurt(foe, s.damage * (b.amp ? rh.dmgMult : 1) * s.parts[h.part] * wood, f, 'leek',
      { x: d.x * s.push, z: d.z * s.push, y: 0 }, h.part, pos, h.part === 'head', wood < 1);
  }

  function sonicTick(f) {
    const s = f.def.sonic;
    const o = match.eyePos(f), d = forward(f.yaw, f.pitch);
    const w0 = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, s.range, true);
    const bar = uika.raycastBarrier(o.x, o.y, o.z, d.x, d.y, d.z, w0 ? w0.t : s.range, f.index);
    const maxW = bar ? bar.t : w0 ? w0.t : s.range;
    const end = { x: o.x + d.x * maxW, y: o.y + d.y * maxW, z: o.z + d.z * maxW };
    const dmgBase = (f.mikuSonicAmp ? s.ampDamage : s.damage) * (f.boss ? 1.12 : 1);
    const wood = gateCross(f, o, d, maxW);
    let hitAny = false;
    for (const foe of foesOf(f)) {
      if (foe.dead) continue;
      // 檢查光束半徑內的所有對手（支援貫穿多人）
      const tx = foe.pos.x - o.x, ty = (foe.pos.y + foe.h * 0.56) - o.y, tz = foe.pos.z - o.z;
      const proj = tx * d.x + ty * d.y + tz * d.z;
      if (proj < 0 || proj > maxW + foe.r) continue;
      const px = o.x + d.x * proj, py = o.y + d.y * proj, pz = o.z + d.z * proj;
      const dist = Math.hypot(foe.pos.x - px, (foe.pos.y + foe.h * 0.56) - py, foe.pos.z - pz);
      if (dist > s.radius + foe.r) continue;
      if (!world.clear(o.x, o.y, o.z, foe.pos.x, foe.pos.y + foe.h * 0.56, foe.pos.z) && wood >= 1) continue;
      hitAny = true;
      if (foe.ghost <= 0 && foe.shield <= 0 && foe.safe <= 0) foe.slow = Math.max(foe.slow, s.slow);
      const hitPos = { x: px, y: py, z: pz };
      const gWood = gateCross(f, o, d, Math.min(maxW, proj));
      hurt(foe, dmgBase * gWood, f, 'sonic',
        { x: d.x * s.push, z: d.z * s.push, y: 0.6 }, 'body', hitPos, false, gWood < 1);
    }
    if (!hitAny && bar) {
      uika.damageBarrier(bar.barrier, dmgBase, f.index, 'sonic');
      match.barriers = match.barriers.filter(q => q.hp > 0);
    } else if (w0 && w0.brk >= 0 && !bar) {
      nick(w0.brk, s.coverChip);
    }
    emit('mikuSonicTick', f, { from: o, to: end, dir: d, amp: f.mikuSonicAmp, hit: hitAny });
  }

  function advance(f, dt) {
    if (!f.def.leek) return;
    if (f.mikuHop > 0) f.mikuHop = Math.max(0, f.mikuHop - dt);
    if (f.mikuRhythm > 0) f.mikuRhythm = Math.max(0, f.mikuRhythm - dt);
    const moving = Math.hypot(f.vel.x, f.vel.z) > 1.0 && !f.dead;
    if (f.mikuBeatT > 0) {
      f.mikuBeatT = moving ? Math.min(f.def.rhythm.hold, f.mikuBeatT - dt * 0.35) : f.mikuBeatT - dt;
      if (f.mikuBeatT <= 0) { f.mikuBeatT = 0; f.mikuBeat = 0; }
    }
    if (f.state === 'sonic') {
      const s = f.def.sonic;
      if (f.phase === 0 && f.t >= s.startAt) f.phase = 1;
      while (f.t < s.dur && f.t >= f.mikuTick) {
        sonicTick(f);
        f.mikuTick += s.tickEvery;
      }
      if (f.t >= s.dur) {
        f.mikuSonicAmp = false;
        setState(f, 'normal');
        emit('mikuSonicEnd', f);
      }
    }
  }

  return { control, castLeek, landLeek, advance, clearStatuses };
}
