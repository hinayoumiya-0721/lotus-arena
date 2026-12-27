// 對戰模擬（純邏輯，固定步長）。畫面與音效只讀取狀態與 events。
import { createWorld } from './world.js';
import { createFighter } from './sim/fighter.js';
import { hitPart } from './sim/hitbox.js';
import { createIron, blocks } from './sim/iron.js';
import { createUika } from './sim/uika.js';
import { createFrog, grit, harden } from './sim/frog.js';
import { createBin, isBackHit, deflects } from './sim/bin.js';
import { createMiku } from './sim/miku.js';
import { createLao, aloft, mamba } from './sim/lao.js';
import { createShy, strideMult } from './sim/shy.js';
import { createMelody } from './sim/melody.js';
import { createDragon, refusing, thinking } from './sim/dragon.js';
import { createRift } from './sim/rift.js';
import { createDome } from './sim/dome.js';
import { forward, DEFS, VEIL, GATE_DAMAGE, spreadOf, GRAVITY, wrap, STEADY_STATES, SLOW, CHILL, COYOTE, DT, runBlend, duckOf } from './sim/defs.js';
export { DT, GRAVITY, DEFS, SLOW, CHILL, moveBlur, duckOf, spreadOf, emptyIntent, forward, VEIL } from './sim/defs.js';
export { hitboxes, hitPart } from './sim/hitbox.js';

export function createMatch(layout, ids, training = null, ffa = null, bossIdx = null) {
  const world = createWorld(layout); let bombAt = 0, nadeId = 0, orbId = 0, wellId = 0, wallId = 0, runeId = 0;
  const bosses = new Set(bossIdx || []);
  const applyBoss = f => { if (!bosses.has(f.index)) return; f.boss = true; f.maxHp = f.hp = Math.round(f.def.hp * 1.3); };
  const fighters = ids.map((id, i) => createFighter(id, i, layout.spawns[i])), duo = fighters.length === 2;
  fighters.forEach(applyBoss);
  if (ffa) for (const f of fighters) f.lives = ffa.lives;
  const hasVeil = layout.boxes.some(b => b.kind === 'veil');
  const only = fighters.map(f => [fighters[1 - f.index]]);
  const teams = ffa?.teams, ally = (a, b) => a === b || (!!teams && teams[a.index] === teams[b.index]);      // 2v2 的同隊；其他模式只有自己
  const foesOf = f => duo ? only[f.index] : fighters.filter(q => !ally(q, f) && !q.dead);
  // 最近的活著的對手；沒有就隨便一個
  function nearest(f) { let b = null, bd = 1e9; for (const q of fighters) if (!ally(q, f) && !q.dead) { const d = Math.hypot(q.pos.x - f.pos.x, q.pos.z - f.pos.z) + Math.abs(q.pos.y - f.pos.y); if (d < bd) { bd = d; b = q; } } return b || fighters.find(q => !ally(q, f)); }
  const match = {
    world, fighters, training, ffa, respawn, resetRound, time: 0, over: false, winner: -1, reason: null, events: [], frozen: true, nades: [], orbs: [], wells: [], walls: [], runes: [], waves: [], barriers: [], logs: [],
    other: f => duo ? fighters[1 - f.index] : nearest(f), foesOf, ally, loser: -1,
    eyePos: f => ({ x: f.pos.x, y: f.pos.y + f.def.eye - duckOf(f), z: f.pos.z }),
    nearBomb: f => !!layout.bomb && Math.hypot(f.pos.x - layout.bomb.x, f.pos.z - layout.bomb.z) < layout.bomb.r && Math.abs(f.pos.y - layout.bomb.y) < 1.2,
    hidden: () => false, nearPlant: () => null, resetPlants() { rift?.reset(); }, plants: [], balls: [], pads: [],
    drain() { const e = match.events; match.events = []; return e; },
    step,
  };
  const emit = (type, f, data) => match.events.push({ type, f: f ? f.index : -1, ...data });

  const BULLET = { shot: 1, pistol: 1, ak: 1, deagle: 1, spray: 1 };
  function setState(f, s) { f.state = s; f.t = 0; f.phase = 0; f.hitDone = false; }

  function hurt(target, amount, from, kind, push, part, at, crit, through) {
    if (target.dead || match.over || target.safe > 0) return;
    if (target.ghost > 0 && from !== target) return emit('evaded', target, { kind, by: from.index });   // 極限閃現：攻擊直接穿過
    if (target.shield > 0) return emit('blocked', target, { kind, by: from.index, pos: at || { x: target.pos.x, y: target.pos.y + 1, z: target.pos.z } });
    if (aloft(target, from, kind)) return emit('evaded', target, { kind, by: from.index });      // 牢大升空中：地面的近身攻擊構不到
    if (deflects(target, from, kind, push)) { target.binDodged = Math.min(target.def.counter?.dodgeMax || 5, (target.binDodged || 0) + 1); return emit('binDeflect', target, { kind, by: from.index, dodged: target.binDodged, pos: at || { x: target.pos.x, y: target.pos.y + 1.2, z: target.pos.z } }); }   // Bin 反擊風暴：免疫正面與側面遠程子彈普攻並疊加反擊增傷
    // 昏睡打醒爆發：受到初華外圈吉他或高傷攻擊立即醒來並觸發額外傷害
    let woke = false, wakeBonus = 0;
    if (target.state === 'sleep' && kind !== 'dust' && target.sleepGrace <= 0) {
      target.sleep = 0;
      setState(target, 'normal');
      woke = true;
      const wCfg = DEFS.misumi_uika.log;
      if (kind === 'guitarOuter' || amount >= wCfg.wakeMinDmg) {
        wakeBonus = wCfg.wakeBonus;
        crit = true;
      }
      emit('wakeup', target, { burst: wakeBonus > 0, bonus: wakeBonus, by: from.index, pos: at || { x: target.pos.x, y: target.pos.y + target.h * 0.65, z: target.pos.z } });
    }
    const block = blocks(target, from, kind, push);      // 舉盾：正面減傷並擋掉輕微控場
    const wall = refusing(target, from, kind, push), firm = wall || thinking(target);      // 防禦龍：正面拒答盾、讀條霸體，完全不會被推動
    const bristle = isBackHit(target, from, kind, push);      // Bin 剛背裝甲：背後半球減傷 40%
    const sunDr = target.sun > 0 && target.def.rising ? 1 - target.def.rising.buffDr : 1;      // Bin 太陽升起：全向減傷 20%
    const shredBonus = kind === 'snip' && from.def.snip && (target.ward > 0 || target.state === 'guard' || target.state === 'ram' || target.state === 'refuse' || target.state === 'think' || target.def.armor > 0 || target.def.hide > 0 || target.sun > 0) ? (push?.final ? from.def.snip.penBonus : Math.round(from.def.snip.penBonus * 0.35)) : 0;      // Bin 大剪刀破盾穿透（末剪完整加成）
    const armored = firm || target.state === 'charge' || target.state === 'slamFall' || target.state === 'slamUp' || target.state === 'ram' || target.state === 'haul' || target.state === 'roar' || (block && (push?.stun || 0) <= target.def.guard.resist);
    const link = from !== target && from.def.chain;
    if (link) {
      const same = kind === from.chainKind && kind !== 'punch', n = from.chainT > 0 && !same ? from.chain : 0;
      amount *= 1 + link.step * Math.min(n, link.max); from.chain = n + 1; from.chainT = link.hold; from.chainKind = kind;
    }
    if (from !== target) amount *= grit(from);
    const raw = amount * (armored && !target.def.hide && !block && !firm && (BULLET[kind] || target.boss) ? (target.boss ? 0.55 : 1) : 1) * (block ? 1 - target.def.guard.cut : 1) * (target.rage > 0 ? target.def.rage.taken : 1) * (bristle ? 1 - target.def.bristle.backCut : 1) * sunDr + (kind === 'chop' ? from.def.rage.pure : 0) + shredBonus + wakeBonus;
    amount = target.def.armor ? dragon.guard(target, raw, from, kind, wall) : target.def.hide ? harden(target, raw) : Math.round(raw);
    if (target.ward > 0) {      // 安可護罩先吃掉傷害；整下都擋住就沒有暈眩，擊退減半
      amount = melody.soak(target, amount, from, kind, at);
      if (amount <= 0) { target.lastFrom = from.index; if (push) { target.vel.x += (push.x || 0) * 0.5; target.vel.z += (push.z || 0) * 0.5; } return; }
    }
    from.dealt += Math.min(target.hp, amount); target.lastFrom = from.index;
    if (from.def.stride && from !== target) shy.leech(from, Math.min(target.hp, amount));      // TheShy：進攻吸血
    target.hp = Math.max(0, target.hp - amount); target.sinceHurt = 0;
    target.lastHitBy = kind;
    const w = target.rage > 0 ? target.def.rage.weight : target.def.weight;
    if (push) {
      const k = firm ? 0 : block ? 0.2 : armored ? 0.35 : 1;
      target.vel.x = target.vel.x * (armored ? 1 : 0.2) + (push.x * k) / w;
      target.vel.z = target.vel.z * (armored ? 1 : 0.2) + (push.z * k) / w;
      if (!armored && push.y > 0) { target.vel.y = Math.max(target.vel.y, push.y / Math.sqrt(w)); target.onGround = false; }
    }
    const ko = training && target.hp <= 0; if (ko) target.hp = target.maxHp;
    emit('hurt', target, { by: from.index, amount, kind, part, at, crit: !!crit, from: { x: from.pos.x, y: from.pos.y, z: from.pos.z }, armored, ...(block || wall ? { block: true } : {}), ...(bristle ? { bristle: true } : {}), ...(shredBonus > 0 ? { shred: true } : {}), ...(through ? { through: true } : {}) });
    if (ko) emit('ko', target);
    if (target.hp <= 0) return kill(target, 'hp', from);
    if (wall) dragon.answer(target);
    if (!armored && push) {
      const heavyPush = Math.hypot(push.x || 0, push.z || 0) >= (target.def.meteor?.interruptPush ?? 99) || (push.y || 0) >= 6;
      if (target.state === 'chant' && (push.stun || heavyPush)) {
        emit('interrupted', target);
        target.cd.e = Math.min(target.cd.e, target.def.meteor.interruptCd);
        target.stun = Math.max(push.stun || 0, 0.4); target.scoped = false; target.charge = 0; setState(target, 'stun');
      } else if (push.stun && target.state !== 'collapse' && target.tough <= 0) {
        if (target.state === 'gesture' && target.t < target.def.gesture.at || (kind === 'ram' && target.scoped)) emit('interrupted', target);
        target.stun = Math.max(push.stun, teams && (target.state === 'stun' || target.state === 'charm') ? target.stun - target.t : 0); target.scoped = false;      // 2v2：隊友的輕擊不會縮短剩下的暈眩
        target.charge = 0; setState(target, 'stun');
      }
    }
  }

  // 訓練場：回到起點並清掉所有狀態
  function respawn(f, spawn = layout.spawns[f.index]) {
    const n = createFighter(f.id, f.index, spawn); for (const k of ['def', 'view', 'dealt', 'kills', 'lives', 'bot']) delete n[k];
    Object.assign(f, n, { falling: false, gone: false });
    applyBoss(f);
    emit('respawn', f, { yaw: f.yaw });
  }

  // 新回合：所有人回到出生點，清空場上物件，石門與掩體還原。回傳還原了哪些掩體
  function resetRound() {
    match.nades.length = match.orbs.length = match.wells.length = match.walls.length = match.runes.length = match.waves.length = match.barriers.length = match.logs.length = 0;
    const mended = world.mendCovers(); world.reset(); bombAt = 0;
    for (const f of fighters) { respawn(f); f.dealt = f.kills = 0; f.lives = ffa ? ffa.lives : 1; f.view = null; }
    rift?.reset();
    dome?.reset();
    Object.assign(match, { time: 0, over: false, winner: -1, loser: -1, reason: null, frozen: true, events: [] });
    return mended;
  }

  // 大亂鬥：離其他人最遠的出生點
  function farSpawn(f) { let b = layout.spawns[0], bd = -1; for (const s of layout.spawns) { const d = Math.min(...foesOf(f).map(q => Math.hypot(q.pos.x - s.x, q.pos.z - s.z))); if (d > bd) { bd = d; b = s; } } return b; }

  function kill(f, reason, by = null) {
    if (match.over) return;
    if (!by && f.lastFrom >= 0 && f.sinceHurt < 6) by = fighters[f.lastFrom];      // 被打下懸崖也算對方的擊殺
    if (duo) by = fighters[1 - f.index];
    if (by) by.kills++;
    if (by?.def.god && by !== f) shy.reap(by);      // TheShy：天神下凡期間擊殺延長時間
    f.dead = true; f.hp = 0; f.scoped = false; f.shield = f.ghost = f.slow = f.frenzy = f.rage = f.charge = f.aegis = f.ward = f.encore = f.mute = f.burst = f.ctx = f.haste = f.tea = f.blind = 0; f.big = false; f.charmBy = -1;
    uika.clearStatuses(f);
    bin.clearStatuses(f);
    miku.clearStatuses(f);
    shy.clearStatuses(f);
    setState(f, 'dead');
    if (ffa) {
      f.lives--; const left = fighters.filter(q => q.lives > 0);
      if (teams) { if (left.every(q => ally(q, left[0]))) match.winner = (left.includes(by) ? by : left[0]).index; }
      else if (by && by.kills >= ffa.kills) match.winner = by.index; else if (left.length === 1) match.winner = left[0].index;
      if (match.winner < 0) { if (f.lives > 0) f.respawnT = ffa.wait; return emit('death', f, { reason, by: by ? by.index : -1, lives: f.lives }); }
    } else match.winner = 1 - f.index;
    match.over = true; match.reason = reason; match.loser = f.index;
    if (fighters[match.winner].dead) respawn(fighters[match.winner], farSpawn(fighters[match.winner]));   // 等待復活時就贏了：直接站回場上
    emit('death', f, { reason, by: by ? by.index : -1, lives: 0 });
  }

  function touching(a, b, extra) {
    const d = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
    return d < a.r + b.r + extra && a.pos.y < b.pos.y + b.h && b.pos.y < a.pos.y + a.h;
  }

  // 射線打到的第一個對手；沒打到時 h 為 null
  function aimHit(f, o, d, max, pad = 0) {
    if (duo) { const foe = fighters[1 - f.index]; return { foe, h: hitPart(o, d, foe, max, pad) }; }
    let foe = null, h = null; for (const q of foesOf(f)) { const k = hitPart(o, d, q, h ? h.t : max, pad); if (k) { h = k; foe = q; } }
    return { foe: foe || nearest(f), h };
  }

  // 彈道在 len 之前若穿過木門：噴木屑並回傳傷害倍率（沒有木門的地圖直接回傳 1）
  function gateCross(f, o, d, len) {
    const g = world.hasGate ? world.gateHit(o.x, o.y, o.z, d.x, d.y, d.z, len) : null; if (!g) return 1;
    const at = t => ({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t }), dir = v => ({ x: v[0], y: v[1], z: v[2] });
    emit('gate', f, { pos: at(g.t0), n: dir(g.a), out: at(g.t1), m: dir(g.b) }); return GATE_DAMAGE;
  }
  // 輕型木箱：連小口徑子彈也能慢慢打壞（耐久 2）
  function nick(id, dmg) { if (!world.isLight(id)) return; const q = world.damageCover(id, dmg); if (q) emit('break', null, { id, ...q }); }

  function fire(f) {
    const s = f.def.shot, buffed = f.buff > 0, power = f.bot ? f.charge : 1, hip = !f.scoped;
    const o = match.eyePos(f), d = forward(f.yaw, f.pitch);
    const { max: maxW, wall: wallW, spans } = pierceLine(o, d, power, s.pierce);
    const bar = uika.raycastBarrier(o.x, o.y, o.z, d.x, d.y, d.z, maxW, f.index);
    const max = bar ? bar.t : maxW, wall = bar ? bar : wallW;
    const { foe, h } = aimHit(f, o, d, max), t = h ? h.t : null;
    const len = t ?? max;
    const end = { x: o.x + d.x * len, y: o.y + d.y * len, z: o.z + d.z * len };
    f.cd.primary = f.def.cd.primary; f.buff = 0; f.scoped = false; f.charge = 0; f.shotT = 0;
    const wood = gateCross(f, o, d, len), crossed = spans.filter(q => q.t1 < len), thick = crossed.reduce((n, q) => n + q.t1 - q.t0, 0), holes = {};
    crossed.slice(0, 3).forEach((q, i) => { for (const [k, at, n] of [['a', q.t0, q.a], ['b', q.t1, q.b]]) holes[k + i] = { x: o.x + d.x * at, y: o.y + d.y * at, z: o.z + d.z * at, nx: n[0], ny: n[1], nz: n[2] }; });
    emit('shot', f, { from: o, to: end, dir: d, power, hip, buffed, hit: t !== null, part: h?.part, ...(crossed.length ? { holes } : {}), wall: t === null && wall ? { nx: wall.nx, ny: wall.ny, nz: wall.nz, kind: wall.kind } : null });
    if (t === null && bar) { uika.damageBarrier(bar.barrier, s.min + (s.max - s.min) * power, f.index, 'shot'); match.barriers = match.barriers.filter(b => b.hp > 0); }
    else if (t === null && wall && (power >= 0.6 || world.isLight(wall.brk))) smash(wall.brk);
    if (power >= 0.6) for (const id of new Set(crossed.flatMap(q => q.parts.map(p => p.brk)))) smash(id);
    if (t !== null) {
      const k = 0.45 + 0.55 * power, m = buffed ? 1.3 : 1;
      hurt(foe, (s.min + (s.max - s.min) * power) * (buffed ? f.def.gesture.mult : 1) * s.parts[h.part] * (thick ? Math.max(s.pierce.least, 1 - s.pierce.loss * thick) : 1) * wood, f, 'shot',
        { x: d.x * s.push * k * m, z: d.z * s.push * k * m, y: s.up * k * m, stun: power > 0.6 ? 0.22 : 0.1 }, h.part, end, undefined, thick > 0 || wood < 1);
    }
  }
  // 大狙的彈道：穿過夠薄的牆，停在地板、結界或太厚的東西前
  function pierceLine(o, d, power, p) {
    const spans = world.spans(o.x, o.y, o.z, d.x, d.y, d.z, 120, true); let left = p.base + p.charge * power;
    for (const q of spans) {
      left -= q.t1 - q.t0;
      if (left < 0 || q.parts.some(b => b.kind === 'veil' || b.kind === 'floor')) return { spans, max: q.t0, wall: { nx: q.a[0], ny: q.a[1], nz: q.a[2], kind: q.kind, brk: q.brk } };
    }
    return { spans, max: 120, wall: null };
  }
  match.canPierce = (o, x, y, z, power) => { const dx = x - o.x, dy = y - o.y, dz = z - o.z, l = Math.hypot(dx, dy, dz) || 1; return pierceLine(o, { x: dx / l, y: dy / l, z: dz / l }, power, DEFS.kangshen.shot.pierce).max >= l - 0.3; };

  // 新宿的結界：碰到就扣血並往場內彈，貼著會一直扣
  function veil(f, dt) {
    f.edgeT = Math.max(0, f.edgeT - dt); if (f.dead || match.over || match.frozen || f.edgeT > 0 || f.ghost > 0 || f.shield > 0 || f.safe > 0) return;
    const b = world.bounds, p = f.pos, gx = Math.min(p.x - b.minX, b.maxX - p.x), gz = Math.min(p.z - b.minZ, b.maxZ - p.z); if (Math.min(gx, gz) - f.r > VEIL.touch) return;
    const nx = gx <= gz ? (p.x > 0 ? -1 : 1) : 0, nz = gx <= gz ? 0 : p.z > 0 ? -1 : 1; f.edgeT = VEIL.every;
    if (f.sinceHurt >= 6) f.lastFrom = -1;      // 太久以前打過的人不算擊殺
    f.hp = Math.max(0, f.hp - VEIL.damage); f.sinceHurt = 0; const ko = training && f.hp <= 0; if (ko) f.hp = f.maxHp;
    emit('edge', f, { amount: VEIL.damage, pos: { x: p.x - nx * f.r, y: p.y + 1, z: p.z - nz * f.r }, n: { x: nx, y: 0, z: nz } });
    if (ko) emit('ko', f); else if (f.hp <= 0) return kill(f, 'edge');
    if (f.state === 'normal' || f.state === 'stun') { if (nx) f.vel.x = nx * VEIL.push; else f.vel.z = nz * VEIL.push; }
  }

  // 重擊打碎掩體
  function smash(id) { const q = world.breakCover(id); if (q) emit('break', null, { id, ...q }); return !!q; }

  // ── NiKo：AK 與沙漠之鷹 ──
  function bullet(f, kind, spec, d, max, o) {
    const wall0 = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, max, true);
    const bar = uika.raycastBarrier(o.x, o.y, o.z, d.x, d.y, d.z, wall0 ? wall0.t : max, f.index);
    const wall = bar || wall0, len0 = wall ? wall.t : max, { foe, h } = aimHit(f, o, d, len0), len = h ? h.t : len0;
    return { foe, h, wood: gateCross(f, o, d, len), wall: h ? null : wall, barrier: !h && bar ? bar.barrier : null, to: { x: o.x + d.x * len, y: o.y + d.y * len, z: o.z + d.z * len } };
  }
  const wallInfo = w => w ? { nx: w.nx, ny: w.ny, nz: w.nz, kind: w.kind } : null;
  function fireAK(f) {
    const a = f.def.ak, sp = spreadOf(f), crit = f.sinceShot >= a.gap && (f.steady > 0 || f.still >= a.still) && f.onGround;
    f.shots++; f.ammo--; if (f.mags) f.mags[f.weapon] = f.ammo; f.cd.p = a.every; f.sinceShot = 0;
    const q = f.shots * 2.399963, r = sp * Math.sqrt((f.shots * 0.618034) % 1), d = forward(f.yaw + Math.cos(q) * r, f.pitch + Math.sin(q) * r), o = match.eyePos(f);
    f.heat = Math.min(1, f.heat + 0.17);
    const b = bullet(f, 'ak', a, d, 80, o);
    emit('ak', f, { from: o, to: b.to, dir: d, hit: !!b.h, part: b.h?.part, crit, wall: wallInfo(b.wall) });
    if (b.h) hurt(b.foe, a.damage * (f.boss ? 1.12 : 1) * a.parts[b.h.part] * (crit ? a.crit : 1) * (1 - (1 - a.farMult) * Math.max(0, Math.min(1, (b.h.t - a.near) / (a.far - a.near)))) * b.wood, f, 'ak', null, b.h.part, b.to, crit, b.wood < 1);
    else if (b.barrier) { uika.damageBarrier(b.barrier, a.damage * (f.boss ? 1.12 : 1), f.index, 'ak'); match.barriers = match.barriers.filter(q => q.hp > 0); }
    else if (b.wall) nick(b.wall.brk, 0.34);
    if (f.ammo <= 0) reload(f);
  }
  // ── donk：跑打連射、滑步拉槍 ──
  function fireSpray(f) {
    const a = f.def.ak, sp = spreadOf(f), R = a.ramp;
    f.shots++; f.ammo--; if (f.mags) f.mags.ak = f.ammo; f.cd.p = a.every * (runBlend(f) > 0.8 ? a.run : 1); f.sinceShot = 0;
    const q = f.shots * 2.399963, r = sp * Math.sqrt((f.shots * 0.618034) % 1), d = forward(f.yaw + Math.cos(q) * r, f.pitch + Math.sin(q) * r), o = match.eyePos(f);
    f.heat = Math.min(1, f.heat + 0.12);
    const b = bullet(f, 'spray', a, d, 80, o);
    emit('spray', f, { from: o, to: b.to, dir: d, hit: !!b.h, part: b.h?.part, wall: wallInfo(b.wall) });
    if (b.h) {
      if (f.rampOn !== b.foe.index || f.rampT <= 0) f.ramp = 0;      // 換人或斷掉太久就重新累積
      const far = Math.max(0, Math.min(1, (b.h.t - a.near) / (a.far - a.near))), open = b.foe.shield <= 0 && b.foe.ghost <= 0;
      hurt(b.foe, a.damage * (f.boss ? 1.12 : 1) * a.parts[b.h.part] * (1 + R.step * f.ramp) * (1 - (1 - a.farMult) * far) * b.wood, f, 'spray', null, b.h.part, b.to, undefined, b.wood < 1);
      if (open) { f.ramp = Math.min(R.max, f.ramp + 1); f.rampOn = b.foe.index; f.rampT = R.hold; }
    } else if (b.barrier) { uika.damageBarrier(b.barrier, a.damage * (f.boss ? 1.12 : 1), f.index, 'spray'); match.barriers = match.barriers.filter(q => q.hp > 0); }
    else if (b.wall && b.wall.brk >= 0) { const c = world.damageCover(b.wall.brk, world.isLight(b.wall.brk) ? a.chipLight : a.chip); if (c) emit('break', null, { id: b.wall.brk, ...c }); }
    if (f.ammo <= 0) reload(f);
  }
  function startSlide(f, wx, wz, sy, cy) {
    const s = f.def.slide, l = Math.hypot(wx, wz), dx = l > 0.2 ? wx / l : sy, dz = l > 0.2 ? wz / l : cy;      // 沒按方向就往前
    f.dir = { x: dx, z: dz }; f.glide = s.speed * (1 + s.side * Math.abs(-dx * cy + dz * sy)); f.cd.secondary = f.def.cd.secondary; setState(f, 'slide');
    emit('slide', f, { dir: { ...f.dir }, pos: { ...f.pos } });
  }
  function fireDeagle(f) {
    const s = f.def.deagle, sp = spreadOf(f);
    f.shots++; f.ammo--; if (f.mags) f.mags.deagle = f.ammo; f.cd.p = s.every; f.sinceShot = 0;
    f.heat = Math.min(1, f.heat + 0.45);
    const q = f.shots * 2.399963, r = sp * Math.sqrt((f.shots * 0.618034) % 1), d = forward(f.yaw + Math.cos(q) * r, f.pitch + Math.sin(q) * r), o = match.eyePos(f);
    const b = bullet(f, 'deagle', s, d, 80, o), head = b.h?.part === 'head';
    emit('deagle', f, { from: o, to: b.to, dir: d, hit: !!b.h, part: b.h?.part, crit: head, wall: wallInfo(b.wall) });
    if (b.barrier) { uika.damageBarrier(b.barrier, s.damage * (f.boss ? 1.12 : 1), f.index, 'deagle'); match.barriers = match.barriers.filter(q => q.hp > 0); }
    else if (b.wall) smash(b.wall.brk);
    if (b.h) {
      const falloff = 1 - (1 - s.farMult) * Math.max(0, Math.min(1, (b.h.t - s.near) / (s.far - s.near)));
      hurt(b.foe, s.damage * (f.boss ? 1.12 : 1) * s.parts[b.h.part] * falloff * b.wood, f, 'deagle', { x: d.x * s.push * (head ? 1.35 : 1), z: d.z * s.push * (head ? 1.35 : 1), y: s.up, stun: head ? s.headStun : s.stun }, b.h.part, b.to, head, b.wood < 1);
    } else if (f.slapCd <= 0 && !b.foe.dead && Math.hypot(b.foe.pos.x - f.pos.x, b.foe.pos.z - f.pos.z) < s.slapRange && Math.abs(b.foe.pos.y - f.pos.y) < 1.6) {
      // 貼臉空槍：怒拍空氣（有冷卻）
      f.slapCd = s.slapCd; setState(f, 'slap');
    }
    if (f.ammo <= 0 && f.state === 'normal') reload(f);
  }
  function slapHit(f) {
    const s = f.def.slap, foe = match.other(f), dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 1;
    const hit = !foe.dead && d < f.def.deagle.slapRange + 0.4 && Math.abs(foe.pos.y - f.pos.y) < 1.8 && world.clear(f.pos.x, f.pos.y + 1, f.pos.z, foe.pos.x, foe.pos.y + 1, foe.pos.z);
    emit('slap', f, { pos: { x: f.pos.x + Math.sin(f.yaw) * 0.7, y: f.pos.y + 1.1, z: f.pos.z + Math.cos(f.yaw) * 0.7 }, hit });
    if (hit) hurt(foe, s.damage, f, 'slap', { x: (dx / d) * s.push, z: (dz / d) * s.push, y: s.up, stun: s.stun });
  }

  // ── 眼罩老師：體術、引力點、斥力衝擊、過載結界、坍縮波 ──
  function heal(f, n) { const was = f.hp; f.hp = Math.min(f.maxHp, f.hp + n); if (f.hp > was) emit('heal', f, { amount: f.hp - was }); }
  function inReach(f, r) {
    for (const foe of foesOf(f)) {
      const dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z, d = Math.hypot(dx, dz);
      if (!foe.dead && d < r && Math.abs(foe.pos.y - f.pos.y) < 1.3 && (dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw)) / (d || 1) > 0.5 && world.clear(f.pos.x, f.pos.y + 1.1, f.pos.z, foe.pos.x, foe.pos.y + 1.1, foe.pos.z)) { f.mark = foe.index; return true; }
    }
    return false;
  }
  function punch(f, timed) {
    const p = f.def.punch, foe = fighters[f.mark], crit = timed && f.sincePunch <= p.every + p.window, dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 1;
    f.rush = f.sincePunch < 1 ? f.rush + 1 : 1; const end = crit && f.rush >= 3, push = end ? p.finishPush : p.push;
    f.sincePunch = 0; f.cd.p = p.every; f.combo++; f.punchBuf = 0;
    const pos = { x: foe.pos.x - (dx / d) * foe.r, y: foe.pos.y + 1.15, z: foe.pos.z - (dz / d) * foe.r }, open = foe.shield <= 0 && foe.ghost <= 0;
    emit('punch', f, { pos, crit, end, side: f.combo % 2 });
    hurt(foe, p.damage * (crit ? p.crit : 1) * (end ? p.finish : 1), f, 'punch', { x: (dx / d) * push, z: (dz / d) * push, y: end ? p.finishUp : 0, stun: crit ? p.critStun : p.stun }, 'body', pos, crit);
    if (end) { f.rush = 0; f.sincePunch = 9; }   // 收尾後重新起手
    if (crit && open) heal(f, p.heal);
  }
  function openWell(f) {
    const s = f.def.well, o = match.eyePos(f), d = forward(f.yaw, f.pitch), w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, s.range), { h } = aimHit(f, o, d, w ? w.t : s.range), t = h ? h.t : w ? Math.max(0.4, w.t - 0.7) : s.range;
    const pos = { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
    match.wells.push({ id: ++wellId, owner: f.index, t: s.time, pos }); emit('well', f, { id: wellId, pos: { ...pos }, radius: s.radius, time: s.time });
  }
  function stepWells(dt) {
    for (const w of match.wells) {
      const own = fighters[w.owner], s = own.def.well, caught = [];
      w.t -= dt;
      for (const foe of foesOf(own)) {
      const dx = w.pos.x - foe.pos.x, dz = w.pos.z - foe.pos.z, d = Math.hypot(dx, dz), near = d < s.radius && Math.abs(w.pos.y - foe.pos.y - 1) < 3.5;
      if (foe.dead || foe.shield > 0 || foe.ghost > 0 || !near || !world.clear(w.pos.x, w.pos.y, w.pos.z, foe.pos.x, foe.pos.y + 1, foe.pos.z)) continue;
      if (d > 0.3) {   // 額外位移，不改對手原本的速度
        const v = { ...foe.vel }, g = foe.onGround, sp = Math.min(s.pull * (1 - 0.45 * d / s.radius), d / dt);
        foe.vel.x = (dx / d) * sp; foe.vel.z = (dz / d) * sp; foe.vel.y = 0; world.move(foe, dt); foe.onGround = g && foe.onGround; Object.assign(foe.vel, v);
      }
      caught.push(foe);
      }
      if (w.t <= 0) { emit('wellEnd', own, { id: w.id, pos: { ...w.pos }, hit: caught.length > 0 }); for (const foe of caught) hurt(foe, s.damage, own, 'well', { x: 0, z: 0, y: 0, stun: s.stun }, undefined, { ...w.pos }); }
    }
    if (match.wells.some(w => w.t <= 0)) match.wells = match.wells.filter(w => w.t > 0);
  }
  function castOrb(f) {
    const s = f.def.orb, o = match.eyePos(f), d = forward(f.yaw, f.pitch), w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 0.8), k = w ? Math.max(0, w.t - s.r) : 0.5;
    const pos = { x: o.x + d.x * k, y: o.y + d.y * k - (w ? 0 : 0.08), z: o.z + d.z * k };
    match.orbs.push({ id: ++orbId, owner: f.index, t: s.life, pos, vel: { x: d.x * s.speed, y: d.y * s.speed, z: d.z * s.speed } });
    emit('cast', f, { pos: { ...pos }, dir: d });
  }
  // ── Faker：奧術脈衝、禁軍之牆 ──
  function castBolt(f) {
    const s = f.def.bolt, o = match.eyePos(f), d = forward(f.yaw, f.pitch), w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 0.7), k = w ? Math.max(0, w.t - s.r) : 0.45;
    const pos = { x: o.x + d.x * k, y: o.y + d.y * k, z: o.z + d.z * k };
    const bs = s.speed * (f.boss ? 1.15 : 1);
    match.orbs.push({ id: ++orbId, owner: f.index, kind: 'bolt', t: s.life, pos, vel: { x: d.x * bs, y: d.y * bs, z: d.z * bs } });
    emit('cast', f, { kind: 'bolt', pos: { ...pos }, dir: d });
  }
  // 撞到牆前先把可破壞的掩體打碎；回傳擋住去路的實心物
  function plough(x, y, z, d, len) {
    let w = world.raycast(x, y, z, d.x, 0, d.z, len);
    while (w && w.brk >= 0 && smash(w.brk)) w = world.raycast(x, y, z, d.x, 0, d.z, len);
    return w;
  }
  function openWall(f) {
    const d = forward(f.yaw), w = plough(f.pos.x, f.pos.y + 1, f.pos.z, d, 1.2), k = w ? Math.max(0, w.t - 0.3) : 0.9;
    const b = { id: ++wallId, owner: f.index, yaw: f.yaw, dir: d, go: 0, struck: [], done: false, pos: { x: f.pos.x + d.x * k, y: f.pos.y, z: f.pos.z + d.z * k } };
    match.walls.push(b); emit('wall', f, { id: b.id, pos: { ...b.pos }, yaw: b.yaw });
  }
  function stepWalls(dt) {
    for (const b of match.walls) {
      const f = fighters[b.owner], s = f.def.wall, L = s.speed * dt, d = b.dir, rx = -Math.cos(b.yaw), rz = Math.sin(b.yaw);
      for (const k of [-0.8, 0.8]) plough(b.pos.x + rx * s.half * k, b.pos.y + 0.7, b.pos.z + rz * s.half * k, d, L + 0.4);
      const stop = plough(b.pos.x, b.pos.y + 0.7, b.pos.z, d, L + 0.4), go = stop ? Math.max(0, stop.t - 0.4) : L;
      b.pos.x += d.x * go; b.pos.z += d.z * go; b.go += L;
      const g = world.groundAt(b.pos.x, b.pos.z, 0.1, b.pos.y + 0.6);       // 沿著地面起伏；懸崖外維持原高度
      if (Number.isFinite(g) && g > -1) b.pos.y = g > b.pos.y ? g : Math.max(g, b.pos.y - 7 * dt);
      for (const foe of foesOf(f)) if (!foe.dead && !b.struck.includes(foe.index)) {
        const x = foe.pos.x - b.pos.x, z = foe.pos.z - b.pos.z, along = x * d.x + z * d.z, side = x * rx + z * rz;
        if (along > -0.7 && along < 0.45 + foe.r && Math.abs(side) < s.half + foe.r * 0.6 && foe.pos.y < b.pos.y + s.high && foe.pos.y + foe.h > b.pos.y && foe.ghost <= 0
          && world.clear(b.pos.x, b.pos.y + 1, b.pos.z, foe.pos.x, foe.pos.y + 1, foe.pos.z)) {
          b.struck.push(foe.index); const open = foe.shield <= 0, at = { x: foe.pos.x - d.x * foe.r, y: foe.pos.y + 1.1, z: foe.pos.z - d.z * foe.r };
          emit('wallHit', f, { pos: at, dir: d, open });
          hurt(foe, s.damage, f, 'wall', { x: d.x * s.push, z: d.z * s.push, y: s.up, stun: s.stun }, 'body', at);
          if (open) foe.shoved = 0.7;      // 被推飛途中會撞碎掩體
        }
      }
      if (stop || b.go >= s.range) { b.done = true; emit('wallEnd', f, { id: b.id, pos: { ...b.pos }, yaw: b.yaw }); }
    }
    if (match.walls.some(b => b.done)) match.walls = match.walls.filter(b => !b.done);
  }
  // ── 斬擊者：解（雙倍拆掩體）、瞬步貼臉捌（三連斬）、領域展開＋火焰箭 ──
  function castSlash(f) {
    const s = f.def.slash, o = match.eyePos(f), d = forward(f.yaw, f.pitch), w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 0.8), k = w ? Math.max(0, w.t - s.r) : 0.55;
    const pos = { x: o.x + d.x * k, y: o.y + d.y * k - (w ? 0 : 0.06), z: o.z + d.z * k };
    const tilt = ((f.slashStep++ % 2) ? 0.55 : -0.55);
    const ss = s.speed * (f.boss ? 1.12 : 1);
    match.orbs.push({ id: ++orbId, owner: f.index, kind: 'slash', t: s.life, tilt, pierced: false, pos, vel: { x: d.x * ss, y: d.y * ss, z: d.z * ss } });
    emit('slash', f, { pos: { ...pos }, dir: d, tilt });
  }
  function castFuga(f) {
    const s = f.def.shrine, o = match.eyePos(f), d = forward(f.yaw, f.pitch), w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 0.9), k = w ? Math.max(0, w.t - s.fugaR) : 0.65;
    const pos = { x: o.x + d.x * k, y: o.y + d.y * k - (w ? 0 : 0.05), z: o.z + d.z * k };
    match.orbs.push({ id: ++orbId, owner: f.index, kind: 'fuga', t: s.fugaLife, pos, vel: { x: d.x * s.fugaSpeed, y: d.y * s.fugaSpeed, z: d.z * s.fugaSpeed } });
    emit('fuga', f, { pos: { ...pos }, dir: d });
  }
  function fugaExplode(own, pos, wood = 1) {
    const s = own.def.shrine;
    emit('fugaHit', own, { pos: { ...pos }, radius: s.fugaRadius });
    for (const id of world.coversNear(pos.x, pos.y, pos.z, s.fugaRadius * 0.72)) smash(id);
    uika.crushBarriersNear(pos.x, pos.y, pos.z, s.fugaRadius * 0.78, own.index, 'fuga');
    for (const foe of foesOf(own)) {
      if (foe.dead) continue;
      const dx = foe.pos.x - pos.x, dy = (foe.pos.y + 1.0) - pos.y, dz = foe.pos.z - pos.z, d = Math.hypot(dx, dy, dz);
      if (d > s.fugaRadius + foe.r) continue;
      const k = 1 - Math.max(0, d - 0.8) / s.fugaRadius, hl = Math.hypot(dx, dz) || 1;
      hurt(foe, (s.fugaMin + (s.fugaMax - s.fugaMin) * Math.max(0, k)) * wood, own, 'fuga',
        { x: (dx / hl) * s.fugaPush, z: (dz / hl) * s.fugaPush, y: s.fugaUp * (0.65 + 0.35 * k), stun: s.fugaStun }, 'body', { ...pos });
    }
  }
  function cleaveStrike(f, step) {
    const c = f.def.cleave, dmg = c.damages[step], fin = step === c.hits.length - 1;
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    if (fin) for (const id of world.coversNear(f.pos.x + fx * 1.4, f.pos.y + 0.8, f.pos.z + fz * 1.4, c.coverRadius)) smash(id);
    if (fin) uika.crushBarriersNear(f.pos.x + fx * 1.4, f.pos.y + 0.8, f.pos.z + fz * 1.4, c.coverRadius, f.index, 'cleave');
    let hitPos = { x: f.pos.x + fx * 1.5, y: f.pos.y + 1.15, z: f.pos.z + fz * 1.5 }, hitAny = false;
    for (const foe of foesOf(f)) {
      if (foe.dead) continue;
      const dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z, d = Math.hypot(dx, dz);
      if (d > c.range + foe.r || Math.abs(foe.pos.y - f.pos.y) > 1.8) continue;
      if (d > 0.6 && (dx * fx + dz * fz) / d < 0.25) continue;
      if (!world.clear(f.pos.x, f.pos.y + 1.1, f.pos.z, foe.pos.x, foe.pos.y + 1.1, foe.pos.z)) continue;
      hitAny = true; hitPos = { x: foe.pos.x - (dx / (d || 1)) * foe.r, y: foe.pos.y + 1.15, z: foe.pos.z - (dz / (d || 1)) * foe.r };
      hurt(foe, dmg, f, 'cleave', fin ? { x: (dx / (d || 1)) * c.push, z: (dz / (d || 1)) * c.push, y: c.up, stun: c.stun } : { x: (dx / (d || 1)) * 1.5, z: (dz / (d || 1)) * 1.5, y: 0, stun: 0.07 }, 'body', hitPos, fin);
    }
    emit('cleaveHit', f, { pos: hitPos, dir: { x: fx, y: 0, z: fz }, step, hit: hitAny });
  }
  function nearCleaveTarget(f) {
    const r = f.def.cleave.triggerRange;
    for (const foe of foesOf(f)) {
      if (foe.dead) continue;
      const dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z, d = Math.hypot(dx, dz);
      if (d < r + foe.r && Math.abs(foe.pos.y - f.pos.y) < 1.6 && world.clear(f.pos.x, f.pos.y + 1.1, f.pos.z, foe.pos.x, foe.pos.y + 1.1, foe.pos.z)) return foe;
    }
    return null;
  }

  // ── 奧術法師：奧術飛彈（弧線＋輕微追蹤＋木門 65%）、相位閃爍（滯留減速符文）、隕石墜落（可打斷詠唱＋破掩體＋趴地硬直） ──
  function aimGround(f, maxRange) {
    const o = match.eyePos(f), d = forward(f.yaw, f.pitch);
    const w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, maxRange, false);
    let tx = o.x + d.x * (w ? Math.max(0.5, w.t - 0.15) : maxRange);
    let tz = o.z + d.z * (w ? Math.max(0.5, w.t - 0.15) : maxRange);
    let ty = o.y + d.y * (w ? w.t : maxRange);
    const b = world.bounds;
    tx = Math.max(b.minX + 1.0, Math.min(b.maxX - 1.0, tx));
    tz = Math.max(b.minZ + 1.0, Math.min(b.maxZ - 1.0, tz));
    const g = world.groundAt(tx, tz, 0.1, ty + 3.0);
    return { x: tx, y: Number.isFinite(g) && g > -1 ? g : Math.max(0, f.pos.y), z: tz };
  }
  function castMBolt(f) {
    const s = f.def.mbolt, o = match.eyePos(f), d = forward(f.yaw, f.pitch), w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 0.7), k = w ? Math.max(0, w.t - s.r) : 0.5;
    const pos = { x: o.x + d.x * k, y: o.y + d.y * k - (w ? 0 : 0.06), z: o.z + d.z * k };
    const sp = s.speed * (f.boss ? 1.12 : 1);
    match.orbs.push({ id: ++orbId, owner: f.index, kind: 'mbolt', t: s.life, pos, vel: { x: d.x * sp, y: (d.y + s.arcUp) * sp, z: d.z * sp } });
    emit('cast', f, { kind: 'mbolt', pos: { ...pos }, dir: d });
  }
  function dropRune(f) {
    const s = f.def.rune, pos = { x: f.pos.x, y: f.pos.y, z: f.pos.z };
    match.runes.push({ id: ++runeId, owner: f.index, t: s.life, pos, radius: s.radius });
    emit('rune', f, { id: runeId, pos: { ...pos }, radius: s.radius, time: s.life });
  }
  function stepRunes(dt) {
    for (const r of match.runes) {
      r.t -= dt;
      const own = fighters[r.owner], s = own.def.rune;
      for (const foe of foesOf(own)) {
        if (foe.dead || foe.safe > 0 || foe.shield > 0 || foe.ghost > 0) continue;
        if (Math.hypot(foe.pos.x - r.pos.x, foe.pos.z - r.pos.z) <= r.radius && Math.abs(foe.pos.y - r.pos.y) < 1.8) {
          foe.slow = Math.max(foe.slow, s.slow);
        }
      }
      if (r.t <= 0) emit('runeEnd', own, { id: r.id, pos: { ...r.pos } });
    }
    if (match.runes.some(r => r.t <= 0)) match.runes = match.runes.filter(r => r.t > 0);
  }
  function detonateMeteor(f) {
    const s = f.def.meteor, rad = s.radius + (f.boss ? 1.2 : 0), pos = { ...f.castPos };
    emit('explosion', f, { pos, radius: rad });
    for (const id of world.coversNear(pos.x, pos.y + 0.8, pos.z, rad)) smash(id);
    uika.crushBarriersNear(pos.x, pos.y + 0.8, pos.z, rad, f.index, 'meteor');
    for (const foe of foesOf(f)) {
      if (foe.dead) continue;
      const dx = foe.pos.x - pos.x, dy = (foe.pos.y + 0.9) - pos.y, dz = foe.pos.z - pos.z, d = Math.hypot(dx, dz);
      if (d > rad + foe.r || Math.abs(dy) > 6.5) continue;
      const k = Math.max(0, 1 - d / rad), hl = d || 1;
      const dmg = (s.minDmg + (s.maxDmg - s.minDmg) * k) * (f.boss ? 1.1 : 1);
      hurt(foe, dmg, f, 'meteor',
        { x: (dx / hl) * s.push * (0.55 + 0.45 * k), z: (dz / hl) * s.push * (0.55 + 0.45 * k), y: s.up * (0.55 + 0.45 * k), stun: s.stun },
        'body', { x: foe.pos.x, y: foe.pos.y + 1.0, z: foe.pos.z }, k > 0.65);
    }
  }

  function stepOrbs(dt) {
    for (const b of match.orbs) {
      if (b.kind === 'rock') { frog.roll(fighters[b.owner], b, dt); continue; }
      if (b.kind === 'spear') { shy.fly(fighters[b.owner], b, dt); continue; }
      if (b.kind === 'ball') { lao.fly(fighters[b.owner], b, dt); continue; }
      const f = fighters[b.owner], tune = b.kind === 'note' || b.kind === 'chord', token = b.kind === 'token', bolt = b.kind === 'bolt', slash = b.kind === 'slash', fuga = b.kind === 'fuga', mbolt = b.kind === 'mbolt', leek = b.kind === 'leek';
      const s = token ? f.def.token : tune ? f.def.note : bolt ? f.def.bolt : slash ? f.def.slash : fuga ? { r: f.def.shrine.fugaR } : mbolt ? f.def.mbolt : leek ? f.def.leek : f.def.orb;
      if (leek) b.vel.y -= s.gravity * dt;
      if (mbolt) {
        b.vel.y -= s.gravity * dt;
        const sp0 = Math.hypot(b.vel.x, b.vel.y, b.vel.z) || 1;
        let dx0 = b.vel.x / sp0, dy0 = b.vel.y / sp0, dz0 = b.vel.z / sp0;
        let best = null, bd = 1e9;
        for (const q of foesOf(f)) {
          if (q.dead) continue;
          const tx = q.pos.x - b.pos.x, ty = (q.pos.y + q.h * 0.55) - b.pos.y, tz = q.pos.z - b.pos.z, dist = Math.hypot(tx, ty, tz);
          if (dist < s.homingMin || dist > s.homingMax) continue;
          const dot = (tx * dx0 + ty * dy0 + tz * dz0) / dist;
          if (dot > 0.92 && dist < bd && world.clear(b.pos.x, b.pos.y, b.pos.z, q.pos.x, q.pos.y + q.h * 0.55, q.pos.z)) { bd = dist; best = { x: tx / dist, y: ty / dist, z: tz / dist }; }
        }
        if (best) {
          const turn = Math.min(1, s.homing * dt);
          dx0 += (best.x - dx0) * turn; dy0 += (best.y - dy0) * turn; dz0 += (best.z - dz0) * turn;
          const l = Math.hypot(dx0, dy0, dz0) || 1;
          b.vel.x = (dx0 / l) * sp0; b.vel.y = (dy0 / l) * sp0; b.vel.z = (dz0 / l) * sp0;
        }
      }
      const v = Math.hypot(b.vel.x, b.vel.y, b.vel.z), d = { x: b.vel.x / v, y: b.vel.y / v, z: b.vel.z / v }, L = v * dt;
      const w0 = world.raycast(b.pos.x, b.pos.y, b.pos.z, d.x, d.y, d.z, L + s.r * 0.4, true);
      const bar = uika.raycastBarrier(b.pos.x, b.pos.y, b.pos.z, d.x, d.y, d.z, w0 ? w0.t : L + s.r * 0.4, f.index);
      const w = bar || w0, { foe, h: h0 } = aimHit(f, b.pos, d, w ? w.t : L, s.r), h = foe.dead ? null : h0, go = h ? h.t : w ? Math.max(0, w.t - s.r * 0.4) : L;
      if (!b.wood && gateCross(f, b.pos, d, go) < 1) b.wood = true;
      const wood = b.wood ? GATE_DAMAGE : 1;
      b.pos.x += d.x * go; b.pos.y += d.y * go; b.pos.z += d.z * go; b.t -= dt;
      if (token) { if (h || w) dragon.land(f, b, foe, h, w, d, wood); continue; }
      if (tune) { if (h || w || (b.t <= 0 && b.kind === 'chord')) melody.land(f, b, foe, h, w, d, wood); continue; }
      if (leek) {
        if (h || w) {
          if (!h && bar) { uika.damageBarrier(bar.barrier, s.damage * (b.amp ? f.def.rhythm.dmgMult : 1), f.index, 'leek'); match.barriers = match.barriers.filter(q => q.hp > 0); }
          miku.landLeek(f, b, foe, h, w, d, wood);
        }
        continue;
      }
      if (fuga && (h || w || b.t <= 0)) { b.t = 0; fugaExplode(f, b.pos, wood); continue; }
      if (!h && bar) {
        b.t = 0;
        uika.damageBarrier(bar.barrier, bolt ? s.damage : mbolt ? s.damage : slash ? s.damage * 1.4 : s.damage, f.index, b.kind || 'orb');
        match.barriers = match.barriers.filter(q => q.hp > 0);
        emit('orbHit', f, { kind: b.kind, pos: { ...b.pos }, n: { x: bar.nx, y: bar.ny, z: bar.nz } });
        if (mbolt) mboltSplash(f, b.pos, null, wood);
        continue;
      }
      if (slash && !h && w && w.brk >= 0) {
        const q = world.damageCover(w.brk, s.coverDmg);
        if (q) emit('break', null, { id: w.brk, ...q });
        emit('orbHit', f, { kind: 'slash', pos: { ...b.pos }, n: { x: w.nx, y: w.ny, z: w.nz } });
        if (!b.pierced) { b.pierced = true; b.pos.x += d.x * 0.35; b.pos.y += d.y * 0.35; b.pos.z += d.z * 0.35; continue; }
        b.t = 0; continue;
      }
      if (h || w) {
        b.t = 0; emit('orbHit', f, { kind: b.kind, pos: { ...b.pos }, n: h ? null : { x: w.nx, y: w.ny, z: w.nz } });
        if (h && bolt) hurt(foe, s.damage * s.parts[h.part] * wood, f, 'bolt', null, h.part, { ...b.pos }, h.part === 'head', wood < 1);
        else if (h && mbolt) hurt(foe, s.damage * s.parts[h.part] * wood, f, 'mbolt', { x: d.x * s.push, z: d.z * s.push, y: 0 }, h.part, { ...b.pos }, h.part === 'head', wood < 1);
        else if (h && slash) hurt(foe, s.damage * s.parts[h.part] * (b.pierced ? s.pierceMult : 1) * wood, f, 'slash', { x: d.x * s.push, z: d.z * s.push, y: 0 }, h.part, { ...b.pos }, h.part === 'head', wood < 1);
        else if (h) hurt(foe, s.damage * wood, f, 'orb', { x: d.x * s.push, z: d.z * s.push, y: s.up, stun: s.stun }, h.part, { ...b.pos }, undefined, wood < 1);
        else nick(w.brk, bolt ? 1 : mbolt ? 0.8 : 2);
        if (mbolt) mboltSplash(f, b.pos, h ? foe : null, wood);
      }
    }
    if (match.orbs.some(b => b.t <= 0)) match.orbs = match.orbs.filter(b => b.t > 0);
  }
  // 惠惠的魔彈炸開：波及爆點旁邊的人；牆和路障擋得住
  function mboltSplash(f, at, direct, wood) {
    const s = f.def.mbolt;
    for (const q of foesOf(f)) {
      if (q === direct || q.dead) continue;
      const y = Math.max(q.pos.y, Math.min(q.pos.y + q.h, at.y)), dx = q.pos.x - at.x, dz = q.pos.z - at.z, flat = Math.hypot(dx, dz) || 0.01;
      if (Math.hypot(Math.max(0, flat - q.r), y - at.y) > s.splash.radius || !world.clear(at.x, at.y, at.z, q.pos.x, q.pos.y + q.h * 0.55, q.pos.z)) continue;
      const vy = q.pos.y + q.h * 0.55 - at.y, L = Math.hypot(dx, vy, dz) || 0.01;
      if (uika.raycastBarrier(at.x, at.y, at.z, dx / L, vy / L, dz / L, L, f.index)) continue;
      hurt(q, s.damage * s.splash.mult * wood, f, 'mbolt', { x: dx / flat * s.push * 0.5, z: dz / flat * s.push * 0.5, y: 0 }, 'body', { x: q.pos.x - dx / flat * q.r, y, z: q.pos.z - dz / flat * q.r }, false, wood < 1);
    }
  }
  function fireBeam(f) {
    const s = f.def.tide, o = match.eyePos(f), d = forward(f.yaw, f.pitch);
    let w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 70, true);
    while (w && w.brk >= 0 && smash(w.brk)) w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 70, true);   // 貫穿可破壞掩體
    const bar = uika.raycastBarrier(o.x, o.y, o.z, d.x, d.y, d.z, w ? w.t : 70, f.index);
    const len = bar ? bar.t : w ? w.t : 70, { foe, h: h0 } = aimHit(f, o, d, len, s.width), h = foe.dead ? null : h0;
    if (!h && bar) { uika.damageBarrier(bar.barrier, s.damage, f.index, 'beam'); match.barriers = match.barriers.filter(q => q.hp > 0); }
    emit('beam', f, { from: o, to: { x: o.x + d.x * len, y: o.y + d.y * len, z: o.z + d.z * len }, dir: d, hit: !!h });
    const wood = gateCross(f, o, d, h ? h.t : len);
    if (h) hurt(foe, s.damage * wood, f, 'beam', { x: d.x * s.push, z: d.z * s.push, y: s.up, stun: s.stun }, h.part, { x: o.x + d.x * h.t, y: o.y + d.y * h.t, z: o.z + d.z * h.t }, undefined, wood < 1);
  }

  // ── 副手手槍 ──
  function firePistol(f) {
    const p = f.def.pistol, o = match.eyePos(f);
    f.shots++; f.ammo--; if (f.mags) f.mags[f.weapon] = f.ammo; f.cd.p = p.every;
    // 移動或騰空時準度下降；散布由射擊序號決定，模擬可重現
    const sp = spreadOf(f), a = f.shots * 2.399963, r = sp * Math.sqrt((f.shots * 0.618034) % 1), d = forward(f.yaw + Math.cos(a) * r, f.pitch + Math.sin(a) * r);
    const wall0 = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 60, true);
    const bar = uika.raycastBarrier(o.x, o.y, o.z, d.x, d.y, d.z, wall0 ? wall0.t : 60, f.index);
    const wall = bar || wall0, max = wall ? wall.t : 60, { foe, h } = aimHit(f, o, d, max), len = h ? h.t : max, wood = gateCross(f, o, d, len);
    emit('pistol', f, { from: o, to: { x: o.x + d.x * len, y: o.y + d.y * len, z: o.z + d.z * len }, dir: d, hit: !!h, part: h?.part, wall: !h && wall ? { nx: wall.nx, ny: wall.ny, nz: wall.nz, kind: wall.kind } : null });
    if (h) {
      const at = { x: o.x + d.x * h.t, y: o.y + d.y * h.t, z: o.z + d.z * h.t };
      const far = Math.max(0, Math.min(1, (h.t - p.near) / (p.far - p.near)));
      hurt(foe, p.damage * p.parts[h.part] * (1 - (1 - p.farMult) * far) * wood, f, 'pistol', null, h.part, at, undefined, wood < 1);
    } else if (bar) { uika.damageBarrier(bar.barrier, p.damage, f.index, 'pistol'); match.barriers = match.barriers.filter(q => q.hp > 0); }
    else if (wall) nick(wall.brk, 0.4);
    if (f.ammo <= 0) reload(f);
  }
  const gun = f => f.def[f.weapon] || f.def.pistol || f.def.ak;
  function reload(f) { if (f.reload > 0 || f.ammo >= gun(f).mag) return; f.reload = gun(f).reload; emit('reload', f); }
  function swap(f, to) {
    if (f.weapon === to) return;
    if (f.scoped) emit('scope', f, { on: false });
    if (f.mags && f.weapon in f.mags) f.mags[f.weapon] = f.ammo;
    f.weapon = to;
    if (f.mags && to in f.mags) f.ammo = f.mags[to];
    f.swapT = f.def.swap; f.scoped = false; f.charge = 0; f.fireBuf = 0; f.pBuf = 0; f.cd.p = 0; f.reload = 0; f.heat = 0; emit('swap', f, { weapon: to });
  }

  // ── 閃光彈 ──
  function throwFlash(f) {
    const s = f.def.flash, o = match.eyePos(f), d = forward(f.yaw, f.pitch), rx = -Math.cos(f.yaw), rz = Math.sin(f.yaw);
    // 從左手邊丟出；貼牆時改從眼前丟，不會穿牆
    const w = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 0.7), k = w ? Math.max(0, w.t - 0.15) : 0.5, l = w ? 0 : -0.25;
    match.nades.push({ id: ++nadeId, owner: f.index, t: s.fuse, pos: { x: o.x + d.x * k + rx * l, y: o.y + d.y * k - (w ? 0 : 0.12), z: o.z + d.z * k + rz * l }, vel: { x: d.x * s.speed + f.vel.x * 0.4, y: d.y * s.speed + s.up, z: d.z * s.speed + f.vel.z * 0.4 } });
    emit('throw', f, { id: nadeId });
  }
  function stepNades(dt) {
    for (const n of match.nades) {
      n.t -= dt; n.vel.y -= GRAVITY * 0.8 * dt;
      let left = dt;
      for (let i = 0; i < 3 && left > 1e-5; i++) {
        const v = Math.hypot(n.vel.x, n.vel.y, n.vel.z); if (v < 0.05) break;
        const dx = n.vel.x / v, dy = n.vel.y / v, dz = n.vel.z / v, R = 0.06, h = world.raycast(n.pos.x, n.pos.y, n.pos.z, dx, dy, dz, v * left + R);
        const go = h ? Math.max(0, h.t - R) : v * left;
        n.pos.x += dx * go; n.pos.y += dy * go; n.pos.z += dz * go;
        if (!h) break;
        left -= go / v;
        const vn = n.vel.x * h.nx + n.vel.y * h.ny + n.vel.z * h.nz, fr = h.ny > 0.5 ? 0.72 : 0.85;
        n.vel.x = (n.vel.x - h.nx * vn) * fr - h.nx * vn * 0.42; n.vel.y = (n.vel.y - h.ny * vn) * fr - h.ny * vn * 0.42; n.vel.z = (n.vel.z - h.nz * vn) * fr - h.nz * vn * 0.42;
        if (vn < -1.5) emit('bounce', fighters[n.owner], { pos: { ...n.pos }, speed: -vn });
      }
      const near = fighters[n.owner].def.flash.prox;      // 貼臉瞬閃：飛到人面前就炸，不會飛過頭
      if (near && n.t > 0 && foesOf(fighters[n.owner]).some(q => !q.dead && Math.hypot(q.pos.x - n.pos.x, q.pos.z - n.pos.z) < near && Math.abs(q.pos.y + q.def.eye - n.pos.y) < 1.6 && world.clear(n.pos.x, n.pos.y, n.pos.z, q.pos.x, q.pos.y + q.def.eye, q.pos.z))) n.t = 0;
      if (n.t <= 0) detonate(n);
    }
    if (match.nades.some(n => n.t <= 0)) match.nades = match.nades.filter(n => n.t > 0);
  }
  function detonate(n) {
    const own = fighters[n.owner], s = own.def.flash;
    emit('flashbang', own, { pos: { ...n.pos } });
    if (match.over) return;
    if (own.def.frenzy && !own.dead) { own.frenzy = own.def.frenzy.time * (own.boss ? 1.3 : 1); emit('frenzy', own); }
    for (const f of fighters) {
      if (f.dead || (f !== own && ally(f, own))) continue;      // 不會閃到隊友
      const e = match.eyePos(f), dx = n.pos.x - e.x, dy = n.pos.y - e.y, dz = n.pos.z - e.z, d = Math.hypot(dx, dy, dz) || 0.01;
      if (d > s.range || !world.clear(n.pos.x, n.pos.y + 0.05, n.pos.z, e.x, e.y, e.z)) continue;
      // 看著它最亮，背對幾乎沒事
      const v = forward(f.yaw, f.pitch), dot = (v.x * dx + v.y * dy + v.z * dz) / d;
      if (s.slow && f !== own && dot > 0.2 && f.shield <= 0 && f.ghost <= 0 && f.safe <= 0) f.slow = Math.max(f.slow, s.slow);
      const face = dot > 0.5 ? 1 : dot > -0.2 ? 0.35 + 0.65 * (dot + 0.2) / 0.7 : 0.2, k = face * (1 - (s.fall ?? 0.6) * d / s.range) * (f === own ? s.self : 1), t = s.blind * k;
      if (t < 0.25 || t <= f.blind) continue;
      f.blind = f.blindMax = t; emit('blinded', f, { by: own.index, time: t });
    }
  }

  match.hurt = hurt;      // 測試用
  const rift = layout.brushes ? createRift({ match, world, layout, fighters, emit, setState }) : null;      // 召喚峽谷：草叢與植物
const dome = layout.pads?.length ? createDome({ match, world, layout, fighters, emit }) : null;      // 東京巨蛋：舞台彈射升降台
  const uika = createUika({ match, world, fighters, emit, setState, hurt, smash, plough, foesOf, ally });
  const frog = createFrog({ match, world, emit, setState, hurt, smash, nick, foesOf, aimHit, barrierHit: uika.raycastBarrier, crush: uika.crushBarriersNear });
  const lao = createLao({ match, world, emit, setState, hurt, heal, smash, nick, foesOf, aimHit, gateCross, barrierHit: uika.raycastBarrier, crush: uika.crushBarriersNear });
  const shy = createShy({ match, world, emit, setState, hurt, smash, nick, foesOf, aimHit, gateCross, barrierHit: uika.raycastBarrier, crush: uika.crushBarriersNear });
  const bin = createBin({ match, world, fighters, emit, setState, hurt, smash, foesOf, crushBarriers: uika.crushBarriersNear });
  const miku = createMiku({ match, world, emit, setState, hurt, nick, foesOf, uika, gateCross, aimHit });
  const iron = createIron({ match, world, fighters, emit, setState, hurt, smash, plough, foesOf, touching, crushBarriers: uika.crushBarriersNear });
  const melody = createMelody({ match, world, fighters, emit, setState, hurt, heal, smash, nick, foesOf });
  const dragon = createDragon({ match, world, fighters, emit, setState, hurt, heal, smash, nick, foesOf });
  match.silence = dragon.silence;      // 測試用
  match.charm = melody.charm;      // 測試用

  function shockwave(f) {
    const s = f.def.slam;
    emit('slamLand', f, { pos: { ...f.pos }, radius: s.radius });
    for (const id of world.coversNear(f.pos.x, f.pos.y + 0.3, f.pos.z, 3)) smash(id);
    uika.crushBarriersNear(f.pos.x, f.pos.y + 0.3, f.pos.z, 3.2, f.index, 'slam');
    for (const foe of foesOf(f)) {
    const dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z, d = Math.hypot(dx, dz), dy = foe.pos.y - f.pos.y;
    if (d > s.radius + foe.r || dy > s.high || dy < -2.2 || foe.state === 'dash') continue;
    if (!world.clear(f.pos.x, f.pos.y + 0.6, f.pos.z, foe.pos.x, foe.pos.y + 0.9, foe.pos.z)) continue;
    const k = 1 - Math.max(0, d - 1) / s.radius, n = d > 0.01 ? { x: dx / d, z: dz / d } : { x: Math.sin(f.yaw), z: Math.cos(f.yaw) };
    hurt(foe, s.min + (s.max - s.min) * Math.max(0, k), f, 'slam', { x: n.x * s.push, z: n.z * s.push, y: s.lift * (0.6 + 0.4 * k), stun: s.stun });
    }
  }

  function control(f, it, dt) {
    const def = f.def; if (f.mute > 0) it = dragon.gag(f, it);
    f.yaw = wrap(it.yaw); f.pitch = Math.max(-1.45, Math.min(1.45, it.pitch));
    let mx = it.mx, my = it.my; const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    f.move.x = mx; f.move.y = my;
    // 右方 = 前方順時針 90 度：(−cos yaw, sin yaw)
    const sy = Math.sin(f.yaw), cy = Math.cos(f.yaw);
    let wx = sy * my - cy * mx, wz = cy * my + sy * mx;
    let speed = def.speed;
    const free = f.state === 'normal' || f.state === 'gesture';
    const nl = f.id === 'nailong', ks = f.id === 'kangshen', drift = STEADY_STATES[f.state];

    if (free && it.fPressed) {
      const d = world.nearestDoor(f.pos.x, f.pos.z, f.pos.y);
      if (d) {
        // 站在圓心哪一側就讓那側遠離玩家
        const side = (f.pos.x - d.x) * (f.pos.z - d.z) >= 0 ? 1 : -1;
        if (world.turnDoor(d.id, side)) emit('door', f, { id: d.id, pos: { x: d.x, y: d.y, z: d.z } });
      } else if (match.nearBomb(f) && match.time >= bombAt) { bombAt = match.time + 1.1; emit('bomb', f, { pos: { x: layout.bomb.x, y: layout.bomb.y, z: layout.bomb.z } }); }   // 裝飾用 C4：只有聲音
      else rift?.use(f);
    }
    if (nl && f.state === 'normal') {
      if ((it.primaryPressed || it.shiftPressed) && f.cd.primary <= 0) {
        setState(f, 'charge'); f.hitDone = false; f.dir = { x: sy, z: cy }; f.cd.primary = def.cd.primary; emit('charge', f);
      } else if (it.secondaryPressed && f.cd.secondary <= 0) {
        setState(f, 'slamUp'); f.cd.secondary = def.cd.secondary; f.vel.y = def.slam.up; f.onGround = false;
        const l = Math.hypot(wx, wz), dx = l > 0.2 ? wx / l : sy, dz = l > 0.2 ? wz / l : cy;
        f.dir = { x: dx, z: dz }; f.vel.x = dx * def.slam.forward; f.vel.z = dz * def.slam.forward; emit('slamUp', f);
      }
    }
    if (nl) frog.control(f, it);
    if (nl && f.state === 'slamUp') {
      const s = def.slam;
      if (ml > 0.1) {
        const tx = wx * s.forward, tz = wz * s.forward, dx = tx - f.vel.x, dz = tz - f.vel.z, d = Math.hypot(dx, dz), k = (s.steer || 18) * dt;
        if (d <= k) { f.vel.x = tx; f.vel.z = tz; } else { f.vel.x += (dx / d) * k; f.vel.z += (dz / d) * k; }
        const v = Math.hypot(f.vel.x, f.vel.z);
        if (v > 0.2) { f.dir.x = f.vel.x / v; f.dir.z = f.vel.z / v; }
      } else {
        const k = Math.max(0, 1 - 2.2 * dt);
        f.vel.x *= k; f.vel.z *= k;
      }
    }
    if (ks && f.weapon === 'sniper' && f.state === 'dash' && ((it.primaryPressed && !it.primary) || it.primaryReleased)) {
      f.fireBuf = 0.22;
    }
    if (f.id === 'jiyue' && f.state === 'normal') {
      const pReach = def.punch.range + (f.sincePunch <= def.punch.every + def.punch.window + 0.1 ? def.punch.chase : 0);
      if (it.primaryPressed && f.cd.p > 0 && f.cd.p <= def.punch.early) f.punchBuf = def.punch.early + dt;   // 稍微早按：收勢後立刻出拳
      if ((it.secondaryPressed || it.shiftPressed || it.slot === 2) && f.cd.secondary <= 0) { dodge(f, wx, wz, sy, cy); f.shield = def.shield + (f.boss ? 0.35 : 0) + def.dash.time; emit('shield', f, { on: true }); }
      else if ((it.ePressed || it.slot === 4) && f.cd.e <= 0) { f.cd.e = def.cd.e; setState(f, 'tide'); emit('tideStart', f); }
      else if ((it.gPressed || it.slot === 3) && f.cd.g <= 0 && f.throwT <= 0) { f.cd.g = def.cd.g; f.busy = def.well.busy; openWell(f); }
      else if (it.slot === 1 && f.cd.primary <= 0 && f.throwT <= 0) { f.cd.primary = def.cd.primary; f.throwT = 0.14; emit('castStart', f); }   // 不論遠近都直接推出斥力衝擊
      // 按住左鍵會自動連拳，但節奏刻意避開臨界時機：臨界重擊只給抓準時間點按的人
      else if ((it.primaryPressed || f.punchBuf > 0 || (it.primary && f.sincePunch > def.punch.every + 0.13)) && f.cd.p <= 0 && f.throwT <= 0 && inReach(f, pReach)) punch(f, it.primaryPressed || f.punchBuf > 0);
      else if (((it.primaryPressed && f.sincePunch >= def.punch.every) || (it.primary && f.sincePunch > 0.7)) && f.cd.primary <= 0 && f.throwT <= 0 && !inReach(f, pReach)) { f.cd.primary = def.cd.primary; f.throwT = 0.14; emit('castStart', f); }
    }
    if (f.id === 'faker' && f.state === 'normal') {
      if ((it.secondaryPressed || it.shiftPressed || it.slot === 2) && f.cd.secondary <= 0) { dodge(f, wx, wz, sy, cy); f.ghost = def.ghost + (f.boss ? 0.15 : 0); }
      else if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) { f.cd.e = def.cd.e; f.throwT = 0; setState(f, 'wall'); emit('wallStart', f); }
      else if ((it.primaryPressed || it.primary || it.slot === 1) && f.cd.primary <= 0 && f.throwT <= 0) { f.cd.primary = def.cd.primary; f.throwT = def.bolt.windup; emit('castStart', f); }
      else if ((it.gPressed || it.slot === 4) && f.cd.g <= 0 && f.throwT <= 0) { f.cd.g = def.cd.g; emit('taunt', f); }   // 純表演，不影響任何數值
    }
    if (f.id === 'slash_fighter' && f.state === 'normal') {
      if ((it.secondaryPressed || it.shiftPressed || it.slot === 2) && f.cd.secondary <= 0) {
        f.cd.secondary = def.cd.secondary; f.throwT = 0;
        const near = nearCleaveTarget(f);
        if (near) { f.yaw = Math.atan2(near.pos.x - f.pos.x, near.pos.z - f.pos.z); setState(f, 'cleave'); }
        else {
          const l = Math.hypot(wx, wz), dx = l > 0.2 ? wx / l : sy, dz = l > 0.2 ? wz / l : cy;
          f.dir = { x: dx, z: dz }; f.dashCleave = true; setState(f, 'dash');
          emit('dash', f, { dir: { ...f.dir }, pos: { ...f.pos } });
        }
      } else if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) { f.cd.e = def.cd.e; f.throwT = 0; f.shrineTick = 0; setState(f, 'shrine'); emit('shrineStart', f); }
      else if ((it.primaryPressed || it.primary || it.slot === 1) && f.cd.primary <= 0 && f.throwT <= 0) { f.cd.primary = def.cd.primary; f.throwT = def.slash.windup; emit('slashStart', f, { step: f.slashStep % 2 }); }
    }
    if (f.id === 'arcane_mage' && f.state === 'normal') {
      if ((it.secondaryPressed || it.shiftPressed || it.slot === 2) && f.cd.secondary <= 0) { dropRune(f); dodge(f, wx, wz, sy, cy); }
      else if ((it.ePressed || it.slot === 3) && f.cd.e <= 0) {
        f.cd.e = def.cd.e; f.throwT = 0; f.castPos = aimGround(f, def.meteor.range);
        f.chantMax = def.meteor.chant * (f.boss ? 0.84 : 1);
        setState(f, 'chant'); emit('chantStart', f, { pos: { ...f.castPos }, radius: def.meteor.radius + (f.boss ? 1.2 : 0), time: f.chantMax });
      }
      else if ((it.primaryPressed || it.primary || it.slot === 1) && f.cd.primary <= 0 && f.throwT <= 0) { f.cd.primary = def.cd.primary; f.throwT = def.mbolt.windup; emit('castStart', f); }
    }
    if (f.id === 'iron_warrior') { iron.control(f, it, dt); }
    if (f.id === 'misumi_uika') { uika.control(f, it, wx, wz, sy, cy); }
    if (f.id === 'bin_toplaner') { bin.control(f, it); }
    if (f.id === 'hatsune_miku') { miku.control(f, it, wx, wz, sy, cy); }
    if (f.id === 'lao_da') lao.control(f, it);
    if (def.stride) { shy.face(f, wx, wz); shy.control(f, it); speed *= strideMult(f); }
    if (f.id === 'melody_support') melody.control(f, it);
    if (f.id === 'defense_dragon') dragon.control(f, it);
    if (f.id === 'niko' && f.state === 'normal') {
      if ((it.secondaryPressed || it.shiftPressed) && f.cd.secondary <= 0) { f.reload = 0; f.pBuf = 0; dodge(f, wx, wz, sy, cy, true); emit('strafe', f); }
      else if (f.swapT <= 0 && (it.ePressed || it.swapPressed)) swap(f, f.weapon === 'ak' ? 'deagle' : 'ak');
      else if (f.swapT <= 0 && it.slot === 1) swap(f, 'ak');
      else if (f.swapT <= 0 && it.slot === 2) swap(f, 'deagle');
      else if (f.swapT > 0) {
        // 換槍中不能開火或換彈
      } else if (it.rPressed) reload(f);
      else if (f.weapon === 'ak') {
        if ((it.primaryPressed || it.primary) && f.reload <= 0 && f.cd.p <= 0 && f.ammo > 0) fireAK(f);
      } else {
        if (it.primaryPressed) f.pBuf = 0.08;
        if (f.pBuf > 0 && f.reload <= 0 && f.cd.p <= 0 && f.ammo > 0) { f.pBuf = 0; fireDeagle(f); }
      }
    }
    if (f.id === 'donk' && (f.state === 'normal' || f.state === 'slide')) {
      if ((it.secondaryPressed || it.shiftPressed) && f.cd.secondary <= 0 && f.state === 'normal') startSlide(f, wx, wz, sy, cy);
      if ((it.ePressed || it.slot === 3) && f.cd.e <= 0 && f.throwT <= 0) { f.cd.e = def.cd.e; f.busy = def.flash.busy; f.throwT = def.flash.windup; emit('windup', f); }
      else if ((it.gPressed || it.slot === 4) && f.cd.g <= 0 && f.throwT <= 0 && f.state === 'normal') { f.cd.g = def.cd.g; emit('taunt', f); }   // 純表演
      else if (f.busy <= 0) {
        if (it.rPressed) reload(f);
        if ((it.primaryPressed || it.primary) && f.reload <= 0 && f.cd.p <= 0 && f.ammo > 0) fireSpray(f);      // 滑步中照樣開火
      }
    }
    if (ks && free) {
      if ((it.secondaryPressed || it.shiftPressed) && f.cd.secondary <= 0) {
        const l = Math.hypot(wx, wz), dx = l > 0.2 ? wx / l : -sy, dz = l > 0.2 ? wz / l : -cy;
        f.dir = { x: dx, z: dz }; f.scoped = false; f.charge = 0; f.fireBuf = 0; f.pBuf = 0; f.reload = 0; f.cd.secondary = def.cd.secondary; setState(f, 'dash');
        emit('dash', f, { dir: { ...f.dir }, pos: { ...f.pos } });
      } else if (f.state === 'normal') {
        if (it.ePressed && f.cd.e <= 0 && f.onGround) {
          setState(f, 'gesture'); f.scoped = false; f.charge = 0; f.fireBuf = 0; f.pBuf = 0; f.reload = 0; f.cd.e = def.cd.e; emit('gesture', f);
        } else if (f.swapT <= 0 && (it.swapPressed || ((it.slot === 1 || it.slot === 2) && it.slot !== (f.weapon === 'sniper' ? 1 : 2)))) {
          swap(f, f.weapon === 'sniper' ? 'pistol' : 'sniper');
        } else if ((it.gPressed || it.slot === 4) && f.cd.g <= 0 && f.busy <= 0) {
          if (f.scoped) emit('scope', f, { on: false });
          f.scoped = false; f.charge = 0; f.fireBuf = 0; f.pBuf = 0; f.reload = 0; f.cd.g = def.cd.g; f.busy = def.flash.busy; f.throwT = def.flash.windup; emit('windup', f);
        } else if (f.swapT > 0 || f.busy > 0) {
          // 換槍、投擲中不能開火
        } else if (f.weapon === 'pistol') {
          if (it.rPressed) reload(f);
          if (it.primaryPressed) f.pBuf = 0.08;
          if (f.pBuf > 0 && f.reload <= 0 && f.cd.p <= 0 && f.ammo > 0) { f.pBuf = 0; firePistol(f); }
        } else if (f.fireBuf > 0 && f.cd.primary <= 0) {
          f.fireBuf = 0; fire(f);
        } else if (it.primaryPressed && !it.primary) {
          // 瞬狙：同幀點放不漏發，冷卻快好則自動預輸入
          if (f.cd.primary <= 0) { f.scoped = false; f.charge = 0; fire(f); }
          else if (f.cd.primary <= 0.28) { f.fireBuf = 0.28; }
        } else if (it.primary) {
          // 拉栓期間不提前開鏡降速，等快完成才俐落入鏡
          f.aimT += dt;
          if (!f.scoped && f.cd.primary <= 0.12 && (f.bot || f.aimT >= def.shot.aimHold)) { f.scoped = true; f.charge = 0; emit('scope', f, { on: true }); }
          if (f.scoped && !f.bot) f.charge = 1;
          else if (f.scoped && f.cd.primary <= 0) { const was = f.charge; f.charge = Math.min(1, f.charge + dt / (def.shot.chargeTime * (f.boss ? 0.75 : 1))); if (was < 1 && f.charge >= 1) emit('charged', f); }
        } else if (f.scoped) {
          // cancel：失焦、暫停或觸控中斷時收槍，不開火
          if (it.cancel) { f.scoped = false; f.charge = 0; emit('scope', f, { on: false }); }
          else if (f.cd.primary <= 0) { fire(f); }
          else if (f.cd.primary <= 0.28) { f.scoped = false; f.charge = 0; f.fireBuf = 0.28; emit('scope', f, { on: false }); }
          else { f.scoped = false; f.charge = 0; emit('scope', f, { on: false }); }
        } else if (it.primaryReleased && !it.cancel && f.cd.primary <= 0.28) {      // 沒開鏡就放開：腰射
          if (f.cd.primary <= 0) fire(f);
          else f.fireBuf = 0.28;
        }
      }
    }
    if (!it.primary) f.aimT = 0;
    if (f.scoped) speed *= def.shot.scopedSpeed;
    if (drift) speed *= drift;
    if (f.slow > 0) speed *= SLOW; else if (f.chill > 0) speed *= CHILL;
    if (f.haste > 0) speed *= def.rock ? def.rock.fast : def.elbow.boostMult;
    const hot = mamba(f); if (hot) speed *= def.mamba.speed;
    if (f.frenzy > 0) speed *= def.frenzy.speed;
    if (f.rage > 0) speed *= def.rage.speed;
    if (f.aegis > 0) speed *= def.aegis.speed;
    if (f.gliding && def.hover.drift) speed *= def.hover.drift;
    if (f.pace > 0 && def.pace) speed *= 1 + f.pace * def.pace.bonus;
    if (f.uBoost > 0 && def.barrier) speed *= def.barrier.boostMult;
    if (f.mikuRhythm > 0 && def.rhythm) speed *= def.rhythm.speedMult;
    f.gliding = !!def.hover && f.state === 'normal' && it.jump && !f.onGround && f.vel.y < 0 && f.hover > 0;
    if (free && it.jump && (f.onGround || (f.air > 0 && f.air < COYOTE && f.vel.y <= 0))) { f.vel.y = def.jump * (hot ? def.mamba.jump : 1) * (f.mikuHop > 0 && def.dash?.hopMult ? def.dash.hopMult : 1); f.onGround = false; emit('jump', f); }

    if (free || drift) {
      const over = Math.hypot(f.vel.x, f.vel.z) > speed * 1.15;       // 被擊飛後的餘速
      const acc = f.onGround ? (over ? 26 : ml < 0.1 ? 85 : 60) : (over ? 8 : 22), k = acc * dt;
      const tx = wx * speed, tz = wz * speed, dx = tx - f.vel.x, dz = tz - f.vel.z, d = Math.hypot(dx, dz);
      if (d <= k) { f.vel.x = tx; f.vel.z = tz; } else { f.vel.x += (dx / d) * k; f.vel.z += (dz / d) * k; }
    }
  }

  // 短距離閃身；side 為 true 時只往左右
  function dodge(f, wx, wz, sy, cy, side) {
    let dx, dz;
    if (side) { const k = -wx * cy + wz * sy >= 0 ? 1 : -1; dx = -cy * k; dz = sy * k; if (Math.hypot(wx, wz) < 0.2 && f.shots % 2) { dx = -dx; dz = -dz; } }
    else { const l = Math.hypot(wx, wz); dx = l > 0.2 ? wx / l : -sy; dz = l > 0.2 ? wz / l : -cy; }
    f.dir = { x: dx, z: dz }; f.cd.secondary = f.def.cd.secondary; setState(f, 'dash');
    emit('dash', f, { dir: { ...f.dir }, pos: { ...f.pos } });
  }

  function advance(f, dt) {
    const def = f.def; f.t += dt;
    const cdStep = dt * (f.boss ? 1.25 : 1);
    for (const k in f.cd) f.cd[k] = Math.max(0, f.cd[k] - cdStep);
    if (f.swapT > 0) f.swapT = Math.max(0, f.swapT - dt);
    if (f.busy > 0) f.busy = Math.max(0, f.busy - dt);
    if (f.blind > 0) f.blind = Math.max(0, f.blind - dt);
    if (f.throwT > 0) { if (f.dead || f.state === 'stun' || f.state === 'sleep' || f.state === 'collapse' || f.state === 'chant' || f.state === 'charm') f.throwT = 0; else if ((f.throwT -= dt) <= 0) { f.throwT = 0; if (f.def.rock) frog.toss(f); else if (f.def.ball) lao.shoot(f); else if (f.def.spear) shy.cast(f); else if (f.def.bristle) bin.strike(f); else if (f.def.leek) miku.castLeek(f); else if (f.def.guitar) uika.castGuitar(f); else if (f.def.smash) iron.strike(f); else if (f.def.note) melody.sing(f); else if (f.def.mbolt) castMBolt(f); else if (f.def.slash) castSlash(f); else if (f.def.bolt) castBolt(f); else if (f.def.orb) castOrb(f); else throwFlash(f); } }
    if (f.shield > 0 && (f.shield -= dt) <= 0) { f.shield = 0; emit('shield', f, { on: false }); }
    if (f.safe > 0) f.safe = Math.max(0, f.safe - dt);
    if (f.ghost > 0) f.ghost = Math.max(0, f.ghost - dt);
    if (f.shoved > 0) f.shoved = Math.max(0, f.shoved - dt);
    if (f.slow > 0) f.slow = Math.max(0, f.slow - dt);
    if (f.steady > 0) f.steady = Math.max(0, f.steady - dt);
    if (f.frenzy > 0) f.frenzy = Math.max(0, f.frenzy - dt);
    if (f.rampT > 0 && (f.rampT -= dt) <= 0) { f.rampT = 0; f.ramp = 0; }
    f.heat = Math.max(0, f.heat - dt * 1.9 * (f.sinceShot > 0.15 ? 1 : 0)); f.sinceShot += dt; f.sincePunch += dt; f.sinceHurt += dt;
    if (def.regen && !f.dead && !match.over && f.sinceHurt > def.regen.delay) f.hp = Math.min(f.maxHp, f.hp + def.regen.rate * (f.boss ? 2 : 1) * dt);
    if (training) {
      if (f.sinceHurt > 2 && f.hp < f.maxHp) f.hp = f.maxHp;
      if (training.noCd && f.index === 0) for (const k of f.id === 'niko' || f.id === 'kangshen' || f.id === 'donk' ? ['secondary', 'e', 'g'] : ['primary', 'secondary', 'e', 'g']) f.cd[k] = Math.min(f.cd[k], f.id === 'faker' && k === 'primary' ? 9 : 0.25);
    }
    f.still = f.onGround && f.state === 'normal' && Math.hypot(f.vel.x, f.vel.z) < 0.5 ? f.still + dt : 0;
    if (f.onGround) f.hover = def.hover?.time ?? 0; else if (f.gliding) f.hover -= dt;
    if (f.weapon && f.weapon !== 'sniper' && f.swapT <= 0 && f.ammo <= 0 && f.reload <= 0 && f.state === 'normal' && !f.dead) reload(f);
    if (f.reload > 0 && (f.reload -= dt) <= 0) { f.reload = 0; f.ammo = gun(f).mag; if (f.mags && f.weapon in f.mags) f.mags[f.weapon] = f.ammo; emit('reloaded', f); }
    if (f.fireBuf > 0) f.fireBuf = Math.max(0, f.fireBuf - dt);
    if (f.pBuf > 0) f.pBuf = Math.max(0, f.pBuf - dt);
    if (f.punchBuf > 0) f.punchBuf = Math.max(0, f.punchBuf - dt);
    if (f.chainT > 0 && (f.chainT -= dt) <= 0) { f.chainT = 0; f.chain = 0; }
    if (f.slapCd > 0) f.slapCd = Math.max(0, f.slapCd - dt);
    if (f.buff > 0) { f.buff = Math.max(0, f.buff - dt); if (!f.buff) emit('buffEnd', f); }
    f.stepUp = 0;
    let g = GRAVITY;
    const foe = match.other(f);
    switch (f.state) {
      case 'charge': {
        const c = def.charge;
        if (f.t < c.windup) { f.vel.x *= 0.8; f.vel.z *= 0.8; }
        else {
          f.stepUp = 0.85;
          // 可小幅修正方向
          const want = f.yaw, cur = Math.atan2(f.dir.x, f.dir.z), turn = Math.max(-1.6 * dt, Math.min(1.6 * dt, wrap(want - cur)));
          f.dir.x = Math.sin(cur + turn); f.dir.z = Math.cos(cur + turn);
          const sp = c.speed * (f.boss ? 1.12 : 1) * (f.slow > 0 ? 0.6 : 1) * (f.t > c.windup + c.time * 0.8 ? 0.75 : 1);
          f.vel.x = f.dir.x * sp; f.vel.z = f.dir.z * sp;
          if (f.t >= c.windup + c.time) { f.vel.x *= 0.4; f.vel.z *= 0.4; setState(f, 'normal'); }
        }
        break;
      }
      case 'slamUp':
        if (f.vel.y < 0.8) { setState(f, 'slamFall'); f.vel.y = -def.slam.fall; f.vel.x *= 0.25; f.vel.z *= 0.25; emit('slamFall', f); }
        break;
      case 'slamFall': f.vel.y = -def.slam.fall; g = 0; break;
      case 'slamLand': f.vel.x *= 0.7; f.vel.z *= 0.7; if (f.t > def.slam.recover) setState(f, 'normal'); break;
      case 'dash': {
        const d = def.dash; f.vel.x = f.dir.x * d.speed; f.vel.z = f.dir.z * d.speed; f.vel.y = 0; g = 0;
        if (f.dashCleave) {
          const hitFoe = nearCleaveTarget(f);
          if (hitFoe) { f.dashCleave = false; f.vel.x *= 0.15; f.vel.z *= 0.15; f.yaw = Math.atan2(hitFoe.pos.x - f.pos.x, hitFoe.pos.z - f.pos.z); setState(f, 'cleave'); break; }
        }
        if (f.t >= d.time) { f.dashCleave = false; f.vel.x *= 0.2; f.vel.z *= 0.2; setState(f, 'normal'); if (def.steady) { f.vel.x = f.vel.z = 0; f.steady = def.steady * (f.boss ? 1.6 : 1); f.sinceShot = 9; emit('steady', f); } }
        break;
      }
      case 'slide': {      // 貼地滑行：前段最快、尾段收成跑速；仍受重力影響
        const s = def.slide, k = Math.min(1, f.t / s.time), v = (f.glide || s.speed) * (1 - 0.45 * k * k) * (f.slow > 0 ? 0.7 : 1);
        f.vel.x = f.dir.x * v; f.vel.z = f.dir.z * v;
        if (f.t >= s.time) { f.vel.x = f.dir.x * def.speed; f.vel.z = f.dir.z * def.speed; setState(f, 'normal'); }
        break;
      }
      case 'gesture':
        if (!f.hitDone && f.t >= def.gesture.at) { f.hitDone = true; f.buff = def.gesture.last; emit('buff', f); }
        if (f.t >= def.gesture.time) setState(f, 'normal');
        break;
      case 'tide': {
        const s = def.tide;
        if (f.phase === 0 && f.t >= s.at) {
          f.phase = 1; emit('tide', f, { pos: { ...f.pos }, radius: s.radius });
          for (const foe of foesOf(f)) if (!foe.dead && foe.safe <= 0 && foe.shield <= 0 && foe.ghost <= 0 && Math.hypot(foe.pos.x - f.pos.x, foe.pos.z - f.pos.z) < s.radius) { foe.slow = s.slow; if (foe.state === 'gesture' || foe.state === 'chant') { emit('interrupted', foe); if (foe.state === 'chant') foe.cd.e = Math.min(foe.cd.e, foe.def.meteor.interruptCd); } const hold = foe.state === 'haul' || foe.state === 'roar' || foe.state === 'ram' || blocks(foe, f, 'tide') || refusing(foe, f, 'tide') || thinking(foe); foe.scoped = false; if (!hold) foe.charge = 0; if (!hold && foe.state !== 'slamUp' && foe.state !== 'slamFall' && foe.state !== 'collapse') { foe.stun = s.stagger; setState(foe, 'stun'); } emit('tideHit', foe, { by: f.index, time: s.slow }); }
        }
        if (f.phase === 1 && f.t >= s.beamAt) { f.phase = 2; fireBeam(f); }
        if (f.t >= s.time) setState(f, 'normal');
        break;
      }
      case 'wall':
        if (f.phase === 0 && f.t >= def.wall.at) { f.phase = 1; openWall(f); }
        if (f.t >= def.wall.time) setState(f, 'normal');
        break;
      case 'cleave': {
        const c = def.cleave;
        while (f.phase < c.hits.length && f.t >= c.hits[f.phase]) { cleaveStrike(f, f.phase); f.phase++; }
        if (f.t >= c.time) setState(f, 'normal');
        break;
      }
      case 'shrine': {
        const s = def.shrine, rad = s.radius + (f.boss ? 1.5 : 0);
        if (f.phase === 0 && f.t >= s.at) {
          f.phase = 1; f.shrineTick = s.at;
          emit('shrine', f, { pos: { ...f.pos }, yaw: f.yaw, radius: rad, time: s.endAt - s.at });
          for (const id of world.coversNear(f.pos.x, f.pos.y + 0.8, f.pos.z, s.coverRadius)) smash(id);
          uika.crushBarriersNear(f.pos.x, f.pos.y + 0.8, f.pos.z, s.coverRadius, f.index, 'shrine');
        }
        if (f.phase === 1 && f.t < s.endAt && f.t >= f.shrineTick) {
          f.shrineTick += s.tickEvery;
          for (const foe of foesOf(f)) {
            if (foe.dead || foe.safe > 0 || foe.shield > 0 || foe.ghost > 0) continue;
            if (Math.hypot(foe.pos.x - f.pos.x, foe.pos.z - f.pos.z) > rad) continue;
            foe.slow = Math.max(foe.slow, s.slow);
            hurt(foe, s.tickDmg, f, 'shrine', null, 'body', { x: foe.pos.x, y: foe.pos.y + 1.0, z: foe.pos.z });
            emit('shrineCut', foe, { by: f.index, pos: { ...foe.pos } });
          }
        }
        if (f.phase === 1 && f.t >= s.fugaDrawAt) { f.phase = 2; emit('fugaDraw', f, { pos: { ...f.pos }, dir: forward(f.yaw, f.pitch) }); }
        if (f.phase === 2 && f.t >= s.fugaAt) { f.phase = 3; castFuga(f); }
        if (f.t >= s.time) setState(f, 'normal');
        break;
      }
      case 'slap':
        if (f.phase === 0 && f.t >= def.slap.at) { f.phase = 1; slapHit(f); }
        if (f.t >= def.slap.time) setState(f, 'normal');
        break;
      case 'chant':
        if (f.onGround) { f.vel.x *= 0.65; f.vel.z *= 0.65; }
        if (f.t < def.meteor.lockAt) {
          const tgt = aimGround(f, def.meteor.range), k = Math.min(1, dt * 8);
          f.castPos.x += (tgt.x - f.castPos.x) * k; f.castPos.y = tgt.y; f.castPos.z += (tgt.z - f.castPos.z) * k;
        }
        if (f.t >= f.chantMax) {
          detonateMeteor(f);
          f.collapseT = def.meteor.collapse;
          setState(f, 'collapse');
          emit('collapse', f, { time: def.meteor.collapse });
        }
        break;
      case 'collapse':
        if (f.onGround) { f.vel.x *= 0.72; f.vel.z *= 0.72; }
        f.collapseT = Math.max(0, def.meteor.collapse - f.t);
        if (f.t >= def.meteor.collapse) { f.collapseT = 0; setState(f, 'normal'); }
        break;
      case 'guard': case 'quake': case 'ram': case 'haul': case 'roar': break;      // 見 sim/iron.js
      case 'finale': case 'charm': break;      // 見 sim/melody.js
      case 'refuse': case 'think': break;      // 見 sim/dragon.js
      case 'log': case 'sleep': break;      // 見 sim/uika.js
      case 'elbow': case 'soar': case 'plunge': case 'crash': break;      // 見 sim/lao.js
      case 'darkin': case 'descend': break;      // 見 sim/shy.js
      case 'pound': break;      // 見 sim/frog.js
      case 'spin': case 'leap': case 'sun': case 'snip': break;      // 見 sim/bin.js
      case 'sonic': break;      // 見 sim/miku.js
      case 'stun': case 'dead': {
        if (f.onGround) { const k = Math.max(0, 1 - 6 * dt); f.vel.x *= k; f.vel.z *= k; }
        if (f.state === 'stun' && f.t >= f.stun) setState(f, 'normal');
        break;
      }
    }
    if (f.def.smash) iron.advance(f, dt);
    uika.advance(f, dt);
    if (f.def.rock) frog.advance(f, dt);
    bin.advance(f, dt);
    miku.advance(f, dt);
    melody.advance(f, dt);
    dragon.advance(f, dt);
    shy.advance(f, dt);
    if (f.def.ball && lao.advance(f, dt)) g = 0;
    if (f.gliding && f.state === 'normal') { f.vel.y = Math.max(f.vel.y, -def.hover.fall); g = 0; }
    f.vel.y -= g * dt;
    if (f.vel.y < -32) f.vel.y = -32;
    if (f.state === 'charge' && f.t >= def.charge.windup) {
      for (const id of world.coversNear(f.pos.x + f.dir.x * 0.65, f.pos.y + 0.7, f.pos.z + f.dir.z * 0.65, f.r + 0.45)) smash(id);
      uika.crushBarriersNear(f.pos.x + f.dir.x * 0.65, f.pos.y + 0.7, f.pos.z + f.dir.z * 0.65, f.r + 0.65, f.index, 'charge');
    }
    const air = !f.onGround, res = world.move(f, dt);
    uika.resolveBarriers(f, dt);
    f.air = f.onGround ? 0 : f.air + dt;
    if (f.shoved > 0 && res.hitWall && res.hitWall.speed > 5) for (const id of world.coversNear(f.pos.x, f.pos.y + 0.7, f.pos.z, f.r + 0.3)) smash(id);
    if (air && f.onGround) {
      if (f.state === 'slamFall') { setState(f, 'slamLand'); f.vel.x = f.vel.z = 0; shockwave(f); }
      else if (f.state === 'plunge') lao.land(f);
      else if (res.landed > 3) emit('land', f, { speed: res.landed });
    }
    if (f.state === 'charge' && f.t >= def.charge.windup) {
      const c = def.charge;
      if (!f.hitDone && !foe.dead && foe.state !== 'dash' && foe.ghost <= 0 && touching(f, foe, 0.35)) {
        const dx = foe.pos.x - f.pos.x, dz = foe.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 1;
        if ((dx * f.dir.x + dz * f.dir.z) / d > 0.1) {
          f.hitDone = true;
          if (foe.shield > 0) {   // 撞上護盾：自己被彈開
            hurt(foe, c.damage, f, 'charge');
            f.vel.x = -(dx / d) * 8; f.vel.z = -(dz / d) * 8; f.vel.y = 3; f.onGround = false; f.stun = 0.45; return setState(f, 'stun');
          }
          const nx = f.dir.x * 0.75 + (dx / d) * 0.25, nz = f.dir.z * 0.75 + (dz / d) * 0.25;
          emit('bellyHit', f, { on: foe.index, pos: { x: f.pos.x + (dx / d) * f.r, y: f.pos.y + 1.05, z: f.pos.z + (dz / d) * f.r } });
          hurt(foe, c.damage, f, 'charge', { x: nx * c.push, z: nz * c.push, y: c.up, stun: 0.45 });
          f.vel.x = -f.dir.x * 3; f.vel.z = -f.dir.z * 3; setState(f, 'normal');
        }
      } else if (res.hitWall && res.hitWall.speed > 9) {
        emit('bonk', f, { pos: { x: f.pos.x - res.hitWall.nx * f.r, y: f.pos.y + 1, z: f.pos.z - res.hitWall.nz * f.r }, n: { x: res.hitWall.nx, y: 0, z: res.hitWall.nz } });
        f.vel.x = res.hitWall.nx * 3.5; f.vel.z = res.hitWall.nz * 3.5; f.vel.y = 2.0; f.onGround = false; f.stun = 0.2; setState(f, 'stun');
      }
    }
    if (f.def.smash) iron.after(f, dt, res);
    if (f.pos.y < -2.5 && !f.falling) { f.falling = true; emit('falling', f); }
    if (f.pos.y < world.killY) { emit('abyss', f, { pos: { ...f.pos } }); if (training) return respawn(f); if (!f.dead) kill(f, 'fall'); f.gone = true; f.vel.x = f.vel.y = f.vel.z = 0; }
  }

  // 兩人互相推開
  function separate(dt) { for (let i = 0; i < fighters.length; i++) for (let j = i + 1; j < fighters.length; j++) part(fighters[i], fighters[j], dt); }
  function part(a, b, dt) {
    if (a.dead || b.dead || a.state === 'dash' || b.state === 'dash' || a.state === 'haul' || b.state === 'haul') return;
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz) || 0.001, m = a.r + b.r;
    if (d >= m || a.pos.y >= b.pos.y + b.h * 0.9 || b.pos.y >= a.pos.y + a.h * 0.9) return;
    const p = Math.min((m - d) / 2, 3 * dt), nx = dx / d, nz = dz / d;
    for (const [f, s] of [[a, -1], [b, 1]]) {
      const v = { ...f.vel };
      f.vel.x = (nx * s * p) / dt; f.vel.z = (nz * s * p) / dt; f.vel.y = 0;
      const g = f.onGround; world.move(f, dt); f.onGround = g && f.onGround; f.vel.x = v.x; f.vel.y = v.y; f.vel.z = v.z;
    }
  }

  function step(intents, dt = DT) {
    const from = match.events.length;
    for (const f of fighters) { f.prev.x = f.pos.x; f.prev.y = f.pos.y; f.prev.z = f.pos.z; }
    if (!match.over && !match.frozen) match.time += dt;
    world.update(dt);
    for (let i = 0; i < fighters.length; i++) {
      const f = fighters[i];
      if (f.respawnT > 0 && !match.over && (f.respawnT -= dt) <= 0) { f.respawnT = 0; respawn(f, farSpawn(f)); f.safe = ffa.safe; }
      if (f.gone) continue;
      if (teams && !match.frozen) {      // 2v2：連續被控太久會暫時免疫暈眩，傷害照吃
        f.tough = Math.max(0, f.tough - dt); f.locked = f.state === 'stun' || f.state === 'charm' ? f.locked + dt : Math.max(0, f.locked - dt);
        if (f.locked >= ffa.hold) { f.locked = 0; f.tough = ffa.tough; f.stun = Math.min(f.stun, f.t); }
      }
      if (match.frozen) { f.yaw = wrap(intents[i].yaw); f.pitch = intents[i].pitch; f.move.x = f.move.y = 0; f.vel.x = f.vel.z = 0; }
      else if (!f.dead) control(f, intents[i], dt);
      advance(f, dt);
    }
    separate(dt);
    if (hasVeil) for (const f of fighters) veil(f, dt);
    stepNades(dt); stepOrbs(dt); stepWells(dt); stepWalls(dt); stepRunes(dt); melody.stepWaves(dt); uika.step(dt);
    rift?.step(dt, from);
    dome?.step(dt);
  }
  return match;
}
