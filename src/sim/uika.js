// 三角初華（misumi_uika）：外圈失真掃弦、焦躁舞步、夢塵灼燒、小心初華路障＋自動蹲滑穿障、復仇滾木（cos 睦）昏睡打醒。
// 不更動 world.boxes，路障以 OBB 保存在 match.barriers，避免破壞導航與掩體同步。
import { refusing } from './dragon.js';
import { DEFS, wrap } from './defs.js';

export function createUika({ match, world, fighters, emit, setState, hurt, smash, plough, foesOf, ally }) {
  let barrierId = 0, logId = 0;

  function addPace(f) {
    const p = f.def.pace; if (!p) return;
    f.pace = Math.min(p.max, f.pace + 1);
    f.paceT = p.hold;
  }

  function applyDust(target, own) {
    const d = own.def.dust; if (!d || target.dead || target.safe > 0 || target.shield > 0 || target.ghost > 0) return;
    if (target.dust <= 0) target.dustTick = d.tickEvery;
    target.dust = d.duration;
    target.dustBy = own.index;
  }

  function clearStatuses(f) {
    f.pace = 0; f.paceT = 0;
    f.dust = 0; f.dustBy = -1; f.dustTick = 0;
    f.sleep = 0; f.sleepGrace = 0;
    f.uSlide = 0; f.uBoost = 0; f.uSlideId = 0;
  }

  // ── 路障 OBB 幾何 ──
  function toLocal(b, x, z) {
    const dx = x - b.pos.x, dz = z - b.pos.z;
    return {
      along: dx * b.nx + dz * b.nz,
      side: dx * b.rx + dz * b.rz,
    };
  }

  function damageBarrier(b, amount, by = -1, reason = 'hit') {
    if (!b || b.hp <= 0) return false;
    b.hp = Math.max(0, b.hp - amount);
    if (b.hp <= 0) {
      emit('barrierEnd', fighters[b.owner], { id: b.id, pos: { ...b.pos }, yaw: b.yaw, broken: true, reason, by });
      return true;
    }
    emit('barrierHit', fighters[b.owner], { id: b.id, pos: { x: b.pos.x, y: b.pos.y + b.height * 0.55, z: b.pos.z }, hp: b.hp, maxHp: b.maxHp, by });
    return false;
  }

  function crushBarriersNear(x, y, z, radius, by = -1, reason = 'crush') {
    let any = false;
    for (const b of match.barriers) {
      if (b.hp <= 0) continue;
      if (Math.hypot(b.pos.x - x, b.pos.z - z) <= radius + b.halfW * 0.7 && Math.abs(b.pos.y - y) < 3.2) {
        damageBarrier(b, b.hp + 1, by, reason);
        any = true;
      }
    }
    if (any) match.barriers = match.barriers.filter(b => b.hp > 0);
    return any;
  }

  // 射線對路障 OBB 求交（支援擋下敵人直射子彈／光束／飛行物）
  function raycastBarrier(ox, oy, oz, dx, dy, dz, maxT, shooterIndex = -1) {
    let best = null;
    for (const b of match.barriers) {
      if (b.hp <= 0) continue;
      if (shooterIndex >= 0 && ally(fighters[shooterIndex], fighters[b.owner])) continue;
      const rx = ox - b.pos.x, ry = oy - b.pos.y, rz = oz - b.pos.z;
      const oA = rx * b.nx + rz * b.nz, dA = dx * b.nx + dz * b.nz;
      const oS = rx * b.rx + rz * b.rz, dS = dx * b.rx + dz * b.rz;
      let t0 = 0, t1 = maxT, hitAxis = -1, hitSign = 0;
      const slab = (o, d, lo, hi, axis) => {
        if (Math.abs(d) < 1e-8) return o >= lo && o <= hi;
        let a = (lo - o) / d, c = (hi - o) / d, s = -1;
        if (a > c) { const tmp = a; a = c; c = tmp; s = 1; }
        if (a > t0) { t0 = a; hitAxis = axis; hitSign = s; }
        if (c < t1) t1 = c;
        return t0 <= t1;
      };
      if (!slab(oA, dA, -b.halfD, b.halfD, 0)) continue;
      if (!slab(oS, dS, -b.halfW, b.halfW, 1)) continue;
      if (!slab(ry, dy, 0, b.height, 2)) continue;
      if (t0 < 0 || t0 >= maxT || (best && t0 >= best.t)) continue;
      let nx = 0, ny = 0, nz = 0;
      if (hitAxis === 0) { nx = b.nx * hitSign; nz = b.nz * hitSign; }
      else if (hitAxis === 1) { nx = b.rx * hitSign; nz = b.rz * hitSign; }
      else ny = hitSign || 1;
      best = {
        barrier: b, t: t0,
        x: ox + dx * t0, y: oy + dy * t0, z: oz + dz * t0,
        nx, ny, nz, kind: 'barrier', brk: -1,
      };
    }
    return best;
  }

  // ── 左鍵：失真吉他・外圈掃弦 ──
  function castGuitar(f) {
    const g = f.def.guitar, fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    const step = f.strumStep++ % 2;
    let innerHit = false, outerHit = false;
    // 掃弦的平面跟著上下視角傾斜，只打得到平面上下 band 以內的人：微微抬頭低頭沒差，看天空或地板就掃不到
    const slope = Math.tan(Math.max(-1.1, Math.min(1.1, f.pitch))), lift = d => Math.max(-g.tilt, Math.min(g.tilt, slope * d));
    const level = (y, d, band) => { return Math.abs(y - f.pos.y - lift(d)) <= band; };
    const reach = q => world.clear(f.pos.x, f.pos.y + 1.05, f.pos.z, q.pos.x, q.pos.y + 1.05, q.pos.z)
      || (Math.abs(q.pos.y - f.pos.y) > 0.6 && world.clear(f.pos.x, f.pos.y + f.def.eye, f.pos.z, q.pos.x, q.pos.y + q.h * 0.85, q.pos.z));      // 高低差：從眼睛看得到就掃得到
    // 掃過敵方路障
    for (const b of match.barriers) {
      if (b.hp <= 0 || ally(f, fighters[b.owner])) continue;
      const dx = b.pos.x - f.pos.x, dz = b.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 0.01;
      if (d > g.range + b.halfW * 0.6 || !level(b.pos.y, d, g.band + 0.1)) continue;
      if (Math.abs(wrap(Math.atan2(dx, dz) - f.yaw)) > g.halfAngle + 0.25) continue;
      damageBarrier(b, d >= g.inner ? g.outerDmg : g.innerDmg, f.index, 'guitar');
    }
    match.barriers = match.barriers.filter(b => b.hp > 0);
    // 掃碎可破壞木箱
    for (const id of world.coversNear(f.pos.x + fx * (g.range * 0.65), f.pos.y + 0.9 + lift(g.range * 0.65), f.pos.z + fz * (g.range * 0.65), g.range * 0.52)) {
      if (world.isLight(id)) smash(id);
    }
    for (const foe of foesOf(f)) {
      if (foe.dead) continue;
      const dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 0.01;
      if (d > g.range + foe.r * 0.5 || !level(foe.pos.y, d, g.band)) continue;
      if (d > 0.7 && Math.abs(wrap(Math.atan2(dx, dz) - f.yaw)) > g.halfAngle) continue;
      if (!reach(foe)) continue;
      const sweet = d >= g.inner;
      const pos = { x: foe.pos.x - (dx / d) * foe.r, y: foe.pos.y + 1.05, z: foe.pos.z - (dz / d) * foe.r };
      const dmg = (sweet ? g.outerDmg : g.innerDmg) * (f.boss ? 1.1 : 1);
      const push = sweet ? g.outerPush : g.push;
      const open = foe.shield <= 0 && foe.ghost <= 0 && foe.safe <= 0;
      if (sweet) {
        outerHit = true;
        if (open) { addPace(f); if (!refusing(foe, f, 'guitarOuter')) applyDust(foe, f); }      // 防禦龍正面舉盾：不會沾上夢塵
      } else innerHit = true;
      hurt(foe, dmg, f, sweet ? 'guitarOuter' : 'guitarInner',
        { x: (dx / d) * push, z: (dz / d) * push, y: sweet ? g.up : 0.4, stun: 0 },
        'body', pos, sweet);
    }
    emit('strum', f, {
      pos: { x: f.pos.x, y: f.pos.y + 1.02, z: f.pos.z },
      yaw: f.yaw, pitch: Math.max(-1.1, Math.min(1.1, f.pitch)), step, inner: g.inner, range: g.range, halfAngle: g.halfAngle,
      innerHit, outerHit,
    });
  }

  // ── 右鍵／Shift：小心初華的路障 ──
  function placeBarrier(f) {
    const s = f.def.barrier, fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    const w = world.raycast(f.pos.x, f.pos.y + 0.7, f.pos.z, fx, 0, fz, s.dist + 0.35, true);
    const dist = w ? Math.max(0.95, w.t - 0.42) : s.dist;
    const x = f.pos.x + fx * dist, z = f.pos.z + fz * dist;
    const g = world.groundAt(x, z, 0.25, f.pos.y + 1.0);
    const y = Number.isFinite(g) && g > f.pos.y - 1.8 ? g : f.pos.y;
    const owned = match.barriers.filter(b => b.owner === f.index);
    if (owned.length >= s.max) {
      const oldest = owned[0];
      oldest.hp = 0;
      emit('barrierEnd', f, { id: oldest.id, pos: { ...oldest.pos }, yaw: oldest.yaw, broken: false, reason: 'replaced' });
      match.barriers = match.barriers.filter(b => b.hp > 0);
    }
    const b = {
      id: ++barrierId, owner: f.index,
      pos: { x, y, z }, yaw: f.yaw,
      nx: fx, nz: fz, rx: Math.cos(f.yaw), rz: -Math.sin(f.yaw),
      halfW: s.halfW, halfD: s.halfD, height: s.height,
      hp: s.hp, maxHp: s.hp, t: s.life,
    };
    match.barriers.push(b);
    emit('barrier', f, { id: b.id, pos: { ...b.pos }, yaw: b.yaw, hp: b.hp, maxHp: b.maxHp, life: s.life });
  }

  // ── 蹲滑穿障與路障碰撞 ──
  function stepSlide(f, dt) {
    if (f.uSlide <= 0) return;
    f.uSlide = Math.max(0, f.uSlide - dt);
    const s = f.def.barrier;
    if (s && f.state === 'normal') {
      f.vel.x = f.uSlideDir.x * s.slideSpeed;
      f.vel.z = f.uSlideDir.z * s.slideSpeed;
    }
  }

  function resolveBarriers(f, dt) {
    if (f.dead || match.barriers.length === 0) return;
    for (const b of match.barriers) {
      if (b.hp <= 0) continue;
      const ownUika = f.id === 'misumi_uika' && b.owner === f.index;
      const dy = f.pos.y - b.pos.y;
      if (dy < -f.h || dy > b.height - 0.16) continue;
      const loc = toLocal(b, f.pos.x, f.pos.z);
      const exD = b.halfD + f.r, exW = b.halfW + f.r;
      // 初華靠近自家路障且正在移動過去／重疊：自動低姿態蹲滑穿障＋加速
      if (ownUika) {
        if (f.uSlide <= 0 && f.state === 'normal' && Math.abs(dy) < 0.85 && Math.abs(loc.along) < exD + 0.45 && Math.abs(loc.side) < exW - 0.08) {
          const sign = loc.along >= 0 ? -1 : 1;
          const vToward = (f.vel.x * b.nx + f.vel.z * b.nz) * sign;
          const overlap = Math.abs(loc.along) < exD;
          if (vToward > 0.35 || overlap) {
            const s = f.def.barrier;
            f.uSlide = s.slideDur;
            f.uBoost = Math.max(f.uBoost, s.boostDur);
            f.uSlideId = b.id;
            const mvL = Math.hypot(f.vel.x, f.vel.z);
            let dx = b.nx * sign, dz = b.nz * sign;
            if (mvL > 0.5) {
              dx = dx * 0.72 + (f.vel.x / mvL) * 0.28;
              dz = dz * 0.72 + (f.vel.z / mvL) * 0.28;
              const nl = Math.hypot(dx, dz) || 1;
              dx /= nl; dz /= nl;
            }
            f.uSlideDir = { x: dx, z: dz };
            emit('uikaSlide', f, { id: b.id, pos: { ...f.pos }, dir: { ...f.uSlideDir } });
          }
        }
        if (f.uSlide > 0 && (f.uSlideId === b.id || Math.abs(loc.along) < exD + 0.2)) continue;
      }
      // 阻擋移動：推出路障 OBB（透過 world.move 避免擠進地圖厚牆）
      const penA = exD - Math.abs(loc.along), penS = exW - Math.abs(loc.side);
      if (penA > 0 && penS > 0) {
        let px = 0, pz = 0;
        if (penA <= penS) {
          const sg = loc.along >= 0 ? 1 : -1;
          px = b.nx * sg * (penA + 0.01);
          pz = b.nz * sg * (penA + 0.01);
        } else {
          const sg = loc.side >= 0 ? 1 : -1;
          px = b.rx * sg * (penS + 0.01);
          pz = b.rz * sg * (penS + 0.01);
        }
        const v = { ...f.vel }, g = f.onGround;
        f.vel.x = px / dt; f.vel.z = pz / dt; f.vel.y = 0;
        world.move(f, dt);
        f.onGround = g && f.onGround;
        f.vel.x = v.x; f.vel.y = v.y; f.vel.z = v.z;
        // 若速度朝路障推擠，消掉法線分量
        const pl = Math.hypot(px, pz) || 1, unx = px / pl, unz = pz / pl;
        const vn = f.vel.x * unx + f.vel.z * unz;
        if (vn < 0) { f.vel.x -= unx * vn; f.vel.z -= unz * vn; }
      }
    }
  }

  // ── E 鍵大招：復仇滾木（cos 睦）──
  function castLog(f) {
    const s = f.def.log, fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    const w = plough(f.pos.x, f.pos.y + 0.7, f.pos.z, { x: fx, y: 0, z: fz }, 1.15);
    const k = w ? Math.max(0.2, w.t - 0.35) : 0.9;
    const x = f.pos.x + fx * k, z = f.pos.z + fz * k;
    const g = world.groundAt(x, z, 0.2, f.pos.y + 0.8);
    const y = Number.isFinite(g) && g > f.pos.y - 1.5 ? g : f.pos.y;
    const lg = {
      id: ++logId, owner: f.index, yaw: f.yaw, dir: { x: fx, z: fz },
      pos: { x, y, z }, go: 0, roll: 0, airT: 0, struck: [], done: false,
    };
    match.logs.push(lg);
    emit('log', f, { id: lg.id, pos: { ...lg.pos }, yaw: lg.yaw });
  }

  function stepLogs(dt) {
    for (const lg of match.logs) {
      const f = fighters[lg.owner], s = f.def.log, L = s.speed * dt, d = lg.dir;
      const rx = Math.cos(lg.yaw), rz = -Math.sin(lg.yaw);
      // 輾碎路徑上的輕型可破壞掩體與敵我所有路障
      for (const k of [-0.7, 0, 0.7]) plough(lg.pos.x + rx * s.halfW * k, lg.pos.y + 0.65, lg.pos.z + rz * s.halfW * k, d, L + 0.45);
      crushBarriersNear(lg.pos.x + d.x * 0.45, lg.pos.y, lg.pos.z + d.z * 0.45, s.halfW + 0.2, f.index, 'log');
      const stop = plough(lg.pos.x, lg.pos.y + 0.65, lg.pos.z, d, L + 0.45);
      const go = stop ? Math.max(0, stop.t - 0.4) : L;
      lg.pos.x += d.x * go; lg.pos.z += d.z * go; lg.go += L; lg.roll += L / s.radius;
      const g = world.groundAt(lg.pos.x, lg.pos.z, 0.15, lg.pos.y + 0.7);
      if (Number.isFinite(g) && g > lg.pos.y - 2.2) {
        lg.pos.y = g > lg.pos.y ? g : Math.max(g, lg.pos.y - 8 * dt);
        lg.airT = 0;
      } else {
        lg.airT += dt;
      }
      for (const foe of foesOf(f)) {
        if (foe.dead || lg.struck.includes(foe.index)) continue;
        const dx = foe.pos.x - lg.pos.x, dz = foe.pos.z - lg.pos.z;
        const along = dx * d.x + dz * d.z, side = dx * rx + dz * rz;
        if (Math.abs(along) > s.radius + foe.r + 0.18 || Math.abs(side) > s.halfW + foe.r * 0.65) continue;
        if (foe.pos.y > lg.pos.y + s.radius * 2.1 || foe.pos.y + foe.h < lg.pos.y - 0.4) continue;
        if (!world.clear(lg.pos.x, lg.pos.y + 0.6, lg.pos.z, foe.pos.x, foe.pos.y + 0.9, foe.pos.z)) continue;
        lg.struck.push(foe.index);
        const open = foe.shield <= 0 && foe.ghost <= 0 && foe.safe <= 0;
        const hadDust = foe.dust > 0, held = refusing(foe, f, 'log');      // held：防禦龍正面舉盾，不沾夢塵、不位移、不昏睡
        const at = { x: foe.pos.x - d.x * foe.r, y: foe.pos.y + 0.9, z: foe.pos.z - d.z * foe.r };
        emit('logHit', f, { id: lg.id, on: foe.index, pos: at, dir: { ...d }, open });
        if (open) { addPace(f); if (!held) applyDust(foe, f); }
        hurt(foe, s.damage * (f.boss ? 1.1 : 1), f, 'log', { x: d.x * s.push, z: d.z * s.push, y: s.up, stun: 0 }, 'body', at);
        if (open && !held) foe.shoved = 0.7;
        // 若目標處於「夢塵」狀態（含剛被滾木附著），陷入失神／昏睡
        if (open && !held && !foe.dead && (hadDust || foe.dust > 0) && foe.tough <= 0 && foe.state !== 'charge' && foe.state !== 'ram' && foe.state !== 'haul' && foe.state !== 'roar') {
          if (foe.state === 'chant' || foe.state === 'gesture') emit('interrupted', foe);
          if (foe.state === 'chant') foe.cd.e = Math.min(foe.cd.e, foe.def.meteor.interruptCd);
          foe.scoped = false; foe.charge = 0;
          foe.sleep = s.sleep; foe.sleepGrace = 0.1;
          setState(foe, 'sleep');
          emit('sleep', foe, { by: f.index, time: s.sleep, pos: { x: foe.pos.x, y: foe.pos.y + foe.h, z: foe.pos.z } });
        }
      }
      if (stop || lg.go >= s.range || lg.airT > 0.16) {
        lg.done = true;
        emit('logEnd', f, { id: lg.id, pos: { ...lg.pos }, yaw: lg.yaw });
      }
    }
    if (match.logs.some(lg => lg.done)) match.logs = match.logs.filter(lg => !lg.done);
  }

  function stepBarriers(dt) {
    for (const b of match.barriers) {
      b.t -= dt;
      if (b.t <= 0) {
        b.hp = 0;
        emit('barrierEnd', fighters[b.owner], { id: b.id, pos: { ...b.pos }, yaw: b.yaw, broken: false, reason: 'expired' });
      }
    }
    if (match.barriers.some(b => b.hp <= 0 || b.t <= 0)) match.barriers = match.barriers.filter(b => b.hp > 0 && b.t > 0);
  }

  function stepStatuses(dt) {
    for (const f of fighters) {
      if (f.paceT > 0 && (f.paceT -= dt) <= 0) { f.paceT = 0; f.pace = 0; }
      if (f.uBoost > 0) f.uBoost = Math.max(0, f.uBoost - dt);
      if (f.sleepGrace > 0) f.sleepGrace = Math.max(0, f.sleepGrace - dt);
      if (f.dust > 0) {
        if (f.dead || match.over) { f.dust = 0; f.dustBy = -1; continue; }
        f.dust = Math.max(0, f.dust - dt);
        f.dustTick -= dt;
        if (f.dustTick <= 0 && f.dust > 0) {
          const own = fighters[f.dustBy] || f;
          const dCfg = DEFS.misumi_uika.dust;
          f.dustTick = dCfg.tickEvery;
          hurt(f, dCfg.tickDmg, own, 'dust', null, 'body', { x: f.pos.x, y: f.pos.y + 1.0, z: f.pos.z });
          emit('dustTick', f, { by: own.index, pos: { x: f.pos.x, y: f.pos.y + 1.0, z: f.pos.z } });
        }
        if (f.dust <= 0) f.dustBy = -1;
      }
    }
  }

  function control(f, it, wx, wz, sy, cy) {
    const def = f.def;
    if (f.state !== 'normal') return;
    if ((it.secondaryPressed || it.shiftPressed || it.slot === 2) && f.cd.secondary <= 0) {
      f.cd.secondary = def.cd.secondary;
      f.throwT = 0;
      placeBarrier(f);
    } else if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) {
      f.cd.e = def.cd.e;
      f.throwT = 0;
      setState(f, 'log');
      emit('logStart', f);
    } else if ((it.primaryPressed || it.primary || it.slot === 1) && f.cd.primary <= 0 && f.throwT <= 0) {
      f.cd.primary = def.cd.primary;
      f.throwT = def.guitar.windup;
      emit('strumStart', f, { step: f.strumStep % 2 });
    }
  }

  function advance(f, dt) {
    if (f.uSlide > 0) stepSlide(f, dt);
    if (f.state === 'sleep') {
      if (f.onGround) { const k = Math.max(0, 1 - 6 * dt); f.vel.x *= k; f.vel.z *= k; }
      f.sleep = Math.max(0, f.sleep - dt);
      if (f.sleep <= 0) {
        setState(f, 'normal');
        emit('wakeup', f, { burst: false, pos: { x: f.pos.x, y: f.pos.y + f.h, z: f.pos.z } });
      }
    } else if (f.state === 'log') {
      const s = f.def.log;
      if (f.phase === 0 && f.t >= s.windup) { f.phase = 1; castLog(f); }
      if (f.t >= s.time) setState(f, 'normal');
    }
  }

  function step(dt) {
    stepBarriers(dt);
    stepLogs(dt);
    stepStatuses(dt);
  }

  return {
    control, advance, step, castGuitar, resolveBarriers,
    raycastBarrier, damageBarrier, crushBarriersNear, clearStatuses,
  };
}
