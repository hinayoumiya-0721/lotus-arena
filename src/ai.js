// 電腦對手（純邏輯）。只根據「延遲後的觀察」與概略聲音推測對手，瞄準有轉速、延遲與誤差。
import { navOptions, getNav, brokenCovers, createMover, createSearch } from './nav.js';
import { emptyIntent, DT, GRAVITY } from './sim.js';
import { SKILL, HANDICAP } from './ai/tuning.js';
export { SKILL, HANDICAP } from './ai/tuning.js';

const CODE = { normal: 0, charge: 1, slamUp: 2, slamFall: 3, slamLand: 4, dash: 5, gesture: 6, stun: 7, dead: 8, tide: 9, deagle: 10, slap: 11, wall: 12, cleave: 13, shrine: 14, slide: 15, chant: 16, collapse: 17, guard: 18, ram: 19, quake: 20, haul: 21, roar: 22, finale: 23, charm: 24, refuse: 25, think: 26, log: 27, sleep: 28, spin: 29, leap: 30, sun: 31, snip: 32, pound: 33, elbow: 34, soar: 35, plunge: 36, crash: 37, darkin: 38, descend: 39, sonic: 40 };
const wrap = a => (a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const HN = 64;

export function createAI(match, index, difficulty = 'normal', rng = Math.random) {
  const me = match.fighters[index], world = match.world, def = me.def, crowd = match.fighters.length > 2, hasVeil = world.layout.boxes.some(q => q.kind === 'veil');
  me.bot = true;      // 電腦操作的康神維持蓄力制；真人不用蓄力（見 sim.js 的 fire）
  const friend = i => match.ally(me, match.fighters[i]);
  let foe = crowd ? match.other(me) : match.fighters[1 - index], pickT = 0;
  const sk = SKILL[me.id][difficulty] || SKILL[me.id].normal, isFrog = me.id === 'nailong', isSniper = me.id === 'kangshen', isBrawler = me.id === 'jiyue', isMage = me.id === 'faker', isSlasher = me.id === 'slash_fighter', isRusher = me.id === 'donk', isArcane = me.id === 'arcane_mage', isIron = me.id === 'iron_warrior', isSinger = me.id === 'melody_support', isWarden = me.id === 'defense_dragon', isUika = me.id === 'misumi_uika', isBin = me.id === 'bin_toplaner', isMiku = me.id === 'hatsune_miku', isLao = me.id === 'lao_da', isShy = me.id === 'theshy_top';
  let melee, flee, regain, quick, ez = 1;
  // 依目前對手決定距離與失準；大亂鬥換目標時重算
  function study() {
  melee = foe.id === 'nailong' || foe.id === 'slash_fighter' || foe.id === 'iron_warrior' || foe.id === 'bin_toplaner' || foe.id === 'theshy_top' || ((isMage || isRusher || isSinger || isWarden) && foe.id === 'jiyue'); flee = melee ? sk.flee : sk.flee * 0.5; regain = melee ? sk.regain : sk.flee * 0.5 + 3;   // 對手也是遠程時不必一直逃
  quick = melee ? 1 : sk.quick;
  if (nav) ez = (world.layout.brushes ? HANDICAP.rift[difficulty]?.[me.id]?.[foe.id] : world.layout.bomb ? HANDICAP.sand[difficulty]?.[me.id]?.[foe.id] : undefined) ?? HANDICAP[flat ? 'flat' : 'edge'][difficulty]?.[me.id]?.[foe.id] ?? 1;   // Dust2 有自己的微調，沒列到的沿用 flat
  }
  let nav, mover, field = null, foeField = null, coverN = -1, flat = false;
  study();
  const dashLen = isFrog || isSinger || isWarden || isUika || isLao || isShy ? 0 : isBin ? def.counter.leapSpeed * def.counter.leapTime : isIron ? def.haul.reach * def.haul.speed : isRusher ? def.slide.time * def.slide.speed * 0.85 : def.dash.time * def.dash.speed, sideOnly = me.id === 'niko';
  const opts = navOptions(), fieldOpts = navOptions(), foeOpts = navOptions();
  // 掩體碎掉後換用對應的導航
  function loadNav() {
    coverN = world.boxes.length; nav = getNav(world.layout, def, brokenCovers(world)); mover = createMover(nav, match, me, opts); opts.expRow = null;
    if (!isFrog) { field = createSearch(nav); foeField = createSearch(nav); }
  }
  loadNav();
  for (const k of new Set(world.layout.boxes.map(b => b.brk ?? -1))) if (k >= 0) getNav(world.layout, def, [k]);   // 先備好，掩體碎掉時才不會頓一下
  flat = nav.edgeAt(world.bounds.minX + 0.5, 0) > 5; study();
  const it = emptyIntent(), rand = (a, b) => a + (b - a) * rng();
  const H = {}; for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'state', 'scoped', 'charge', 'shield', 'shots']) H[k] = new Float64Array(HN);
  const lag = clamp(Math.round(sk.react / DT), 1, HN - 2);

  // 觀察到的對手（延遲）、推測位置、暫存向量
  const p = { x: foe.pos.x, y: 0, z: foe.pos.z, vx: 0, vy: 0, vz: 0, svx: 0, svz: 0, yaw: 0, state: 0, scoped: false, charge: 0, shield: false };
  const b = { x: foe.pos.x, y: foe.pos.y, z: foe.pos.z }, q = { x: 0, y: 0, z: 0 }, v2 = { x: 0, z: 0 }, hit = { void: false };
  let hid = false, probe = [], probeN = 0, probeShot = false, errand = null, errandT = 0, errandCD = 1;
  let head = 0, clock = 0, losT = 0, raw = false, seenT = 0, visible = false, lastSeen = -9, aimH = 1, soundT = 0, sx = b.x, sz = b.z, lastState = 0;
  let sinceCharge = 9, sinceSlam = 9, sinceDash = 9, laser = false, d = 20, ux = 0, uz = 1;
  // 輸出
  let range = sk.range, mvx = 0, mvz = 0, lockMove = false, yaw = me.yaw, pitch = me.pitch, yawV = 0, pitchV = 0, wantYaw = yaw, wantPitch = 0, n1 = 0, n2 = 0, t1 = 0, t2 = 0, noiseT = 0;
  // 行為計時
  let tick = Math.floor(rng() * 5), strafe = rng() < 0.5 ? 1 : -1, strafeT = 1, strafeOK = 0, pauseT = rand(2, sk.pause), holdStill = 0, styleT = 0, direct = false;
  let coverT = 0, coverCD = 0, coverX = 0, coverZ = 0, hurtT = 9, wasStun = false, saveRoll = true, wasAir = false;
  let stuckX = me.pos.x, stuckZ = me.pos.z, stuckT = 0, stuckWant = 0, freeT = 0, freeX = 0, freeZ = 0;
  let kiteT = 0, kiteCD = 0, evadeT = 0, evadeKind = 0, evadeAge = 0, nearRoll = 0;
  let scoping = false, trigger = -1, holdT = 0, holdNeed = 1, okT = 0, lostAim = 0, wallShot = false, peek = 1, aimWait = 0.4, planT = 0, hide = false, wasHeld = false;
  let shieldT = 9, foeShots = 0, heardShot = 9, lastHp = me.hp, bulletT = 9, bulletN = 0, avertT = 0, avertX = 0, avertZ = 0, avertId = 0, dodgeId = 0, dodgeT = 0, dodgeX = 0, dodgeZ = 0;
  let flashT = 0, flashId = 0, foeBlindT = 0, tapT = 0, runT = 0.5, taps = 0, headAim = false, sprayT = 0, glide = false, pistolRoll = 0, guardHeat = 0, wellId = 0, wallSeen = 0, brawl = false, brawlT = 0, punchAt = 0.1, deagleShots = 0, deagleCD = 0;

  // ── 大亂鬥：鎖定最近或血最少的對手，隔一段時間重選；差不多時維持原目標 ──
  function retarget(dt) {
    if ((pickT -= dt) > 0 && !foe.dead) return;
    pickT = 0.6; let best = null, bs = 1e9;
    for (const q of match.fighters) {
      if (match.ally(me, q) || q.dead || (q !== foe && match.hidden(me, q))) continue;
      const s = Math.hypot(q.pos.x - me.pos.x, q.pos.z - me.pos.z) + 12 * (q.hp / q.maxHp) + (q.safe > 0 ? 8 : 0) - (q === foe ? 3 : 0) - (q.index === me.lastFrom && me.sinceHurt < 2 ? 4 : 0)
        - (match.ffa.teams ? (q.state === 'stun' || q.state === 'charm' ? 4 : 0) + (q.sinceHurt < 1.5 && q.lastFrom >= 0 && q.lastFrom !== index && friend(q.lastFrom) ? 4 : 0) : 0);      // 2v2：跟著隊友集火、接暈眩
      if (s < bs) { bs = s; best = q; }
    }
    if (!best || best === foe) return;
    foe = best; study();
    for (let i = 0; i < HN; i++) { H.x[i] = foe.pos.x; H.y[i] = foe.pos.y; H.z[i] = foe.pos.z; H.vx[i] = H.vy[i] = H.vz[i] = 0; H.yaw[i] = foe.yaw; H.state[i] = H.scoped[i] = H.charge[i] = H.shield[i] = 0; H.shots[i] = foe.shots; }
    Object.assign(p, { x: foe.pos.x, y: foe.pos.y, z: foe.pos.z, vx: 0, vy: 0, vz: 0, svx: 0, svz: 0, state: 0, scoped: false, charge: 0, shield: false });
    b.x = sx = foe.pos.x; b.y = foe.pos.y; b.z = sz = foe.pos.z; losT = 0; seenT = 0; raw = visible = laser = false; lastState = 0; foeShots = foe.shots; planT = 0;
  }

  // ── 感知 ──
  function sense(dt) {
    clock += dt; head = (head + 1) % HN; hurtT += dt; sinceCharge += dt; sinceSlam += dt; sinceDash += dt;
    H.x[head] = foe.pos.x; H.y[head] = foe.pos.y; H.z[head] = foe.pos.z; H.vx[head] = foe.vel.x; H.vy[head] = foe.vel.y; H.vz[head] = foe.vel.z;
    H.yaw[head] = foe.yaw; H.state[head] = CODE[foe.state] || 0; H.scoped[head] = foe.scoped ? 1 : 0; H.charge[head] = foe.charge; H.shield[head] = foe.shield > 0 || (foe.state === 'refuse' && sk.respond > 0.6) ? 1 : 0; H.shots[head] = foe.shots;
    shieldT += dt; heardShot += dt; bulletT += dt; foeBlindT -= dt; guardHeat = Math.max(0, guardHeat - dt * 0.8);
    if (me.hp < lastHp) { if (me.lastHitBy === 'ak' || me.lastHitBy === 'pistol' || me.lastHitBy === 'spray') { bulletN = bulletT < 1 ? bulletN + 1 : 1; bulletT = 0; guardHeat += 0.5; } lastHp = me.hp; }
    const real = Math.hypot(foe.pos.x - me.pos.x, foe.pos.z - me.pos.z);
    if (--losT <= 0) {
      losT = 5;
      const off = Math.abs(wrap(Math.atan2(foe.pos.x - me.pos.x, foe.pos.z - me.pos.z) - yaw)), ey = me.pos.y + def.eye;
      raw = false;
      if (me.blind < 0.3 && (off < 1.15 || real < 4)) {
        aimH = foe.h * 0.58; raw = world.clear(me.pos.x, ey, me.pos.z, foe.pos.x, foe.pos.y + aimH, foe.pos.z);
        if (!raw) { aimH = foe.h * 0.9; raw = world.clear(me.pos.x, ey, me.pos.z, foe.pos.x, foe.pos.y + aimH, foe.pos.z); }
      }
    }
    const was = hid; hid = match.hidden(me, foe); if (hid) raw = false; if (hid && !was) lostBrush();      // 草叢裡的對手：看不到也聽不到，只記得最後的位置
    if (me.blind >= 0.3) raw = false;      // 被閃光致盲：什麼都看不到，只剩聲音
    seenT = raw ? seenT + dt : 0;
    visible = seenT > sk.react * 0.7;
    const h = clock < sk.react ? 1 : (head - lag + HN) % HN;
    if (visible || (real < 9 && !hid)) {      // 近距離的動作聽得到
      p.state = H.state[h]; p.scoped = visible && H.scoped[h] > 0; p.charge = H.charge[h];
      if (p.state !== lastState) { lastState = p.state; onFoeAction(p.state, h); }
    } else { p.scoped = false; lastState = 0; }
    if (visible) { const on = H.shield[h] > 0; if (on && !p.shield) shieldT = 0; p.shield = on; } else if (shieldT > 1.1) p.shield = false;
    if (H.shots[h] !== foeShots) { foeShots = H.shots[h]; if (real < 30) heardShot = 0; }
    watchThreats(dt, real);
    if (visible) {
      lastSeen = clock;
      p.x = H.x[h]; p.y = H.y[h]; p.z = H.z[h]; p.vx = H.vx[h]; p.vy = H.vy[h]; p.vz = H.vz[h]; p.yaw = H.yaw[h];
      const k = Math.min(1, dt / 0.09);
      p.svx += (p.vx - p.svx) * k; p.svz += (p.vz - p.svz) * k;
      const c = sk.react * sk.lead;
      b.x = p.x + p.svx * c; b.z = p.z + p.svz * c;
      b.y = Math.abs(p.vy) > 0.5 ? Math.max(floorAt(b.x, b.z, p.y), p.y + p.vy * c - 0.5 * GRAVITY * c * c) : p.y;
      soundT = rand(0.5, 1); sx = b.x; sz = b.z;
    } else if (!hid) {
      if ((soundT -= dt) <= 0) {
        soundT = rand(0.7, 1.2);
        const a = rng() * Math.PI * 2, e = rng() * sk.sound * (real > 15 ? 1.5 : 1);
        sx = H.x[h] + Math.cos(a) * e; sz = H.z[h] + Math.sin(a) * e; b.y = Math.max(0, H.y[h]);
        if (me.blind >= 0.3) { sx += rand(-2, 2); sz += rand(-2, 2); }
      }
      const k = Math.min(1, dt * 4); b.x += (sx - b.x) * k; b.z += (sz - b.z) * k;
    }
    const dx = b.x - me.pos.x, dz = b.z - me.pos.z;
    d = Math.hypot(dx, dz) || 0.01; ux = dx / d; uz = dz / d;
    laser = p.scoped && Math.abs(wrap(Math.atan2(-ux, -uz) - p.yaw)) < 0.22;
    if (me.state === 'stun' && !wasStun) hurtT = 0;
    wasStun = me.state === 'stun';
  }

  const floorAt = (x, z, y) => { const g = world.groundAt(x, z, 0.1, y + 0.4); return g > -1 ? g : y > -0.1 ? 0 : -9; };

  // 看得到的飛行物：斥力衝擊側閃、閃光彈轉頭避開。每一顆只判斷一次有沒有反應過來
  function watchThreats(dt, real) {
    dodgeT -= dt; avertT -= dt;
    if (me.blind >= 0.3) return;
    for (const o of match.orbs) {
      const oDef = match.fighters[o.owner].def;
      const oLife = o.kind === 'bolt' ? oDef.bolt.life : o.kind === 'slash' ? oDef.slash.life : o.kind === 'fuga' ? oDef.shrine.fugaLife : o.kind === 'mbolt' ? oDef.mbolt.life : o.kind === 'note' || o.kind === 'chord' ? oDef.note.life : o.kind === 'token' ? oDef.token.life : o.kind === 'rock' ? oDef.rock.life : o.kind === 'ball' ? oDef.ball.life : o.kind === 'spear' ? oDef.spear.life : o.kind === 'leek' ? oDef.leek.life : oDef.orb.life;
      if (friend(o.owner) || o.id === dodgeId || oLife - o.t < sk.react * 0.8) continue;
      const rx = me.pos.x - o.pos.x, rz = me.pos.z - o.pos.z, v = Math.hypot(o.vel.x, o.vel.z) || 1, fx = o.vel.x / v, fz = o.vel.z / v, along = rx * fx + rz * fz, side = rx * fz - rz * fx;
      if (along < 0 || along > 26 || Math.abs(side) > 1.4) continue;
      dodgeId = o.id;
      const note = o.kind === 'note' || o.kind === 'chord' || o.kind === 'token';      // 音律彈又快又密：每發都躲就沒空還手
      if (!raw && real > 6) continue;
      if (rng() < sk.respond * (o.kind === 'token' ? 0.15 : note ? 0.35 : 1)) { const k = side >= 0 ? 1 : -1; dodgeT = Math.min(note ? 0.2 : 0.5, along / v + 0.05); dodgeX = fz * k; dodgeZ = -fx * k; guardHeat += 0.6; }
    }
    for (const w of match.walls) {      // 禁軍之牆：往側邊跑出推進範圍
      if (friend(w.owner) || w.id === wallSeen) continue;
      const rx = me.pos.x - w.pos.x, rz = me.pos.z - w.pos.z, along = rx * w.dir.x + rz * w.dir.z, side = rx * w.dir.z - rz * w.dir.x;
      wallSeen = w.id;
      if (along > 1 && along < 11 && Math.abs(side) < 2.8 && (raw || real < 6) && rng() < sk.respond) { const k = side >= 0 ? 1 : -1; dodgeT = 0.7; dodgeX = w.dir.z * k; dodgeZ = -w.dir.x * k; }
    }
    for (const lg of match.logs || []) {      // 復仇滾木：側閃避開
      if (friend(lg.owner) || lg.id === dodgeId) continue;
      const rx = me.pos.x - lg.pos.x, rz = me.pos.z - lg.pos.z, along = rx * lg.dir.x + rz * lg.dir.z, side = rx * lg.dir.z - rz * lg.dir.x;
      if (along > 0 && along < 18 && Math.abs(side) < 2.1 && (raw || real < 7) && rng() < sk.respond) { dodgeId = lg.id; const k = side >= 0 ? 1 : -1; dodgeT = 0.6; dodgeX = lg.dir.z * k; dodgeZ = -lg.dir.x * k; }
    }
    for (const w of match.wells) {      // 引力點：反應過來就往外跑
      if (friend(w.owner)) continue;
      const s = match.fighters[w.owner].def.well, dx = me.pos.x - w.pos.x, dz = me.pos.z - w.pos.z, l = Math.hypot(dx, dz) || 0.1;
      if (l > s.radius + 0.4 || s.time - w.t < sk.react) continue;
      if (w.id !== Math.abs(wellId)) wellId = rng() < sk.respond ? w.id : -w.id;
      if (wellId > 0) { dodgeT = 0.1; dodgeX = dx / l; dodgeZ = dz / l; if (!isFrog && me.cd.secondary <= 0 && l < 3) { evadeT = 0.2; evadeKind = 3; } }
    }
    for (const g of match.nades) {
      if (friend(g.owner) || g.id === avertId || match.fighters[g.owner].def.flash.fuse - g.t < sk.react) continue;
      const dx = g.pos.x - me.pos.x, dz = g.pos.z - me.pos.z;
      if (Math.hypot(dx, dz) > 15 || Math.abs(wrap(Math.atan2(dx, dz) - yaw)) > 1.1) continue;
      avertId = g.id;
      if (rng() < sk.avert) { avertT = g.t + 0.08; avertX = me.pos.x - dx; avertZ = me.pos.z - dz; }
    }
  }

  function onFoeAction(s, h) {
    if (s === CODE.dash) sinceDash = 0;
    if (s === CODE.tide && d < 13 && rng() < sk.respond) { evadeT = 1.1; evadeKind = 4; evadeAge = 0; }
    if (s === CODE.shrine && d < 10.5 && rng() < sk.respond) { evadeT = 1.2; evadeKind = 4; evadeAge = 0; }
    if (s === CODE.think && d < 11 && rng() < sk.respond) { evadeT = 1; evadeKind = 4; evadeAge = 0; }      // 額度已滿要展開了：跑出領域
    if (s === CODE.chant && rng() < sk.respond) {
      const cp = foe.castPos || b;
      const cd = Math.hypot(me.pos.x - cp.x, me.pos.z - cp.z);
      if (cd < (foe.def.meteor?.radius || 8.5) + 1.5) { evadeT = 1.25; evadeKind = 4; evadeAge = 0; }
    }
    if (s === CODE.darkin && d < foe.def.darkin.range * 1.25 + 1.6 && rng() < sk.respond * 0.7) { evadeT = 0.4; evadeKind = 1; evadeAge = 0; }      // 巨劍要砸下來了：往外或往旁邊躲
    if ((s === CODE.soar || s === CODE.plunge) && foe.castPos && Math.hypot(me.pos.x - foe.castPos.x, me.pos.z - foe.castPos.z) < foe.def.air.radius + 2.5 && rng() < sk.respond) { evadeT = 0.9; evadeKind = 4; evadeAge = 0; }      // 頭上有人要灌下來：離開警示圈
    if (s === CODE.finale && d < 17 && rng() < sk.respond) { evadeT = 0.6; evadeKind = 1; evadeAge = 0; }      // 謝幕曲要推出來了：往旁邊離開扇形
    if (s === CODE.wall && d < 11 && rng() < sk.respond) { evadeT = 0.5; evadeKind = 1; evadeAge = 0; }      // 聽到「噓」就準備閃開
    if (s === CODE.sonic && d < 20 && rng() < sk.respond) { evadeT = 0.85; evadeKind = 1; evadeAge = 0; }      // 聽到音浪就側閃
    if (s === CODE.charge || s === CODE.ram || s === CODE.haul) {
      sinceCharge = 0;
      const fx = Math.sin(H.yaw[h]), fz = Math.cos(H.yaw[h]), rx = me.pos.x - H.x[h], rz = me.pos.z - H.z[h];
      const along = rx * fx + rz * fz, side = Math.abs(rx * fz - rz * fx);
      if (along > -1 && along < 10.5 && side < 2.6 && rng() < sk.respond) { evadeT = 0.5; evadeKind = 1; evadeAge = 0; }
    } else if (s === CODE.slamUp) {
      sinceSlam = 0;
      const l = Math.hypot(H.vx[h], H.vz[h]) || 1;
      q.x = H.x[h] + (H.vx[h] / l) * 4; q.z = H.z[h] + (H.vz[h] / l) * 4;
      if (Math.hypot(me.pos.x - q.x, me.pos.z - q.z) < 6.2 && rng() < sk.respond) { evadeT = 0.55; evadeKind = 2; evadeAge = 0; }
    }
  }

  // t 秒後對手可能的位置
  function predict(t, out) {
    let k;
    if (p.state === CODE.stun || p.y > 0.4) {
      const fall = (p.vy + Math.sqrt(Math.max(0, p.vy * p.vy + 2 * GRAVITY * Math.max(0, p.y)))) / GRAVITY, w = Math.min(t + sk.react, fall);
      k = w + (t + sk.react - w) * 0.2;
      out.x = p.x + p.vx * k; out.z = p.z + p.vz * k; out.y = Math.max(0, floorAt(out.x, out.z, p.y));
      if (p.y > 0.4 && Math.abs(p.vy) < 0.5) out.y = p.y;
    } else {
      const l = Math.hypot(p.svx, p.svz), m = l > 7 ? 7 / l : 1; k = t * sk.lead * 0.75 * m;
      out.x = b.x + p.svx * k; out.z = b.z + p.svz * k; out.y = b.y;
    }
    return out;
  }

  // ── 視線 ──
  function lookAt(x, y, z, noisy) {
    const dx = x - me.pos.x, dz = z - me.pos.z, l = Math.hypot(dx, dz);
    if (l < 0.3) return;
    wantYaw = Math.atan2(dx, dz) + (noisy ? n1 : 0);
    wantPitch = Math.atan2(y - me.pos.y - def.eye, l) + (noisy ? n2 * 0.6 : 0);
  }
  function turnHead(dt) {
    if ((noiseT -= dt) <= 0) {
      noiseT = rand(0.22, 0.5);
      const ang = Math.abs(p.svx * uz - p.svz * ux) / Math.max(2, d), a = (sk.noise * (1 + 1.4 * Math.exp(-seenT * 2)) + sk.noiseMove * Math.min(2.5, ang * 2)) * ez;
      t1 = (rng() * 2 - 1) * a; t2 = (rng() * 2 - 1) * a;
    }
    const s = Math.min(1, dt / 0.13); n1 += (t1 - n1) * s; n2 += (t2 - n2) * s;
    const ease = 11, acc = sk.turn * 13;
    yawV += clamp(clamp(wrap(wantYaw - yaw) * ease, -sk.turn, sk.turn) - yawV, -acc * dt, acc * dt);
    pitchV += clamp(clamp((clamp(wantPitch, -1.2, 1.2) - pitch) * ease, -sk.turn, sk.turn) - pitchV, -acc * dt, acc * dt);
    yaw = wrap(yaw + yawV * dt); pitch += pitchV * dt;
  }
  // 沒看到人時看著前進方向，靠近時偏向聲音來源
  function lookTravel() {
    if (visible || clock - lastSeen < 0.8 || d < 8 || !mover.has) lookAt(b.x, b.y + 1.1, b.z, false);
    else lookAt(mover.aheadX, me.pos.y + def.eye * 0.92, mover.aheadZ, false);
  }

  // ── 移動工具 ──
  const move = (x, z) => { mvx = x; mvz = z; };
  function follow(dt) { mover.update(dt); mvx = mover.dx; mvz = mover.dz; if (mover.jump) it.jump = true; if (mover.f) it.fPressed = true; }
  function updateStrafe(dt, period) {
    if ((strafeT -= dt) <= 0) { strafeT = period * rand(0.55, 1.5); if (rng() < 0.75) strafe = -strafe; }
    if (--strafeOK <= 0) {      // 側移方向會撞牆或太靠邊就換邊
      strafeOK = 6;
      if (nav.run(me.pos.x, me.pos.z, me.pos.y, -uz * strafe, ux * strafe, 1.8, hit) < 1.6 || nav.edgeAt(me.pos.x - uz * strafe * 1.6, me.pos.z + ux * strafe * 1.6) < 1.1) strafe = -strafe;
      else if (!isFrog && nav.edgeAt(me.pos.x, me.pos.z) < 4 && nav.edgeAt(me.pos.x - uz * strafe, me.pos.z + ux * strafe) < nav.edgeAt(me.pos.x + uz * strafe, me.pos.z - ux * strafe) - 0.3) strafe = -strafe;
    }
  }
  function restyle(dt) {          // 每隔幾秒換一條偏好的路線，讓走位不固定
    if ((styleT -= dt) > 0) return;
    styleT = rand(4, 8);
    for (let i = 1; i < 6; i++) opts.zoneW[i] = fieldOpts.zoneW[i] = 1 + rng() * 1.8;
    for (let i = 0; i < 2; i++) opts.doorCost[i] = fieldOpts.doorCost[i] = rand(0.5, 9);
  }

  // ── 奶蛙 ──
  let rockT = 0;
  function frog(dt) {
    if (me.state === 'charge') {  // 衝刺中小幅修正；前方是深淵就往內轉
      const left = Math.max(1, (def.charge.windup + def.charge.time - me.t) * def.charge.speed + 1.2);
      nav.run(me.pos.x, me.pos.z, me.pos.y, me.dir.x, me.dir.z, left, hit);
      if (hit.void && !(visible && d < 1.7)) {
        const c = Math.atan2(me.dir.x, me.dir.z), a = nav.run(me.pos.x, me.pos.z, me.pos.y, Math.sin(c + 0.6), Math.cos(c + 0.6), 9, hit), e = nav.run(me.pos.x, me.pos.z, me.pos.y, Math.sin(c - 0.6), Math.cos(c - 0.6), 9, hit);
        wantYaw = c + (a > e ? 1 : -1);
      } else lookAt(b.x, b.y + 1, b.z, false);
      return;
    }
    const cd1 = me.cd.primary, cd2 = me.cd.secondary, shot = !laser && ((bulletT < 0.7 && bulletN > 1) || (visible && (p.state === CODE.tide || p.state === CODE.wall)) || me.slow > 0.3), threat = laser || shot;
    if (visible && cd1 < 0.4 && d < sk.chargeR + 3) { predict(def.charge.windup + Math.max(0, d - 1.1) / def.charge.speed, q); lookAt(q.x, q.y + 1.1, q.z, true); }
    else if (visible) lookAt(b.x, b.y + 1.1, b.z, true); else lookTravel();
    if (me.state === 'slamUp') {
      if (nav.edgeAt(me.pos.x + ux * 2.5, me.pos.z + uz * 2.5) > 0.8) move(ux, uz);
      else { nav.inward(me.pos.x, me.pos.z, v2); move(v2.x, v2.z); }
      return;
    }
    if (me.state !== 'normal') { move(ux, uz); return; }
    // 滾石：先轉向預測點，對準了才丟
    if (rockT > 0) {
      rockT -= dt; predict(def.rock.windup + d / def.rock.speed, q); lookAt(q.x, q.y + 1.1, q.z, true);
      if (Math.abs(wrap(Math.atan2(q.x - me.pos.x, q.z - me.pos.z) - yaw)) < 0.06) { it.gPressed = true; rockT = 0; }
    }

    if (tick === 0) {
      direct = visible && d < 11 && nav.walkLine(me.pos.x, me.pos.z, me.pos.y, b.x, b.z);
      if (me.cd.e <= 0 && d < def.pound.radius - 0.4 && Math.abs(b.y - me.pos.y) < 1.2 && !shielded() && rng() < sk.slamP * 3) { it.ePressed = true; return; }
      if (me.cd.g <= 0 && visible && me.throwT <= 0 && d > 3 && d < 17 && Math.abs(b.y - me.pos.y) < 1.2 && !shielded() && rng() < sk.chargeP * 0.8) rockT = 0.35;
      if (cd2 <= 0 && trySlam()) return;
      if (cd1 <= 0 && visible && tryCharge()) return;
    }
    restyle(dt);
    updateStrafe(dt, threat ? sk.zig : 1.1);
    coverCD -= dt; coverT -= dt;
    // 被雷射鎖定：找附近掩體或左右閃
    if (threat && d > (shot ? 5 : 6.5) && coverCD <= 0 && !mover.busy) {
      coverCD = rand(2.5, 5);
      if (rng() < sk.cover && findCover()) coverT = rand(0.8, 1.5);
    }
    if (coverT > 0) {
      const cx = coverX - me.pos.x, cz = coverZ - me.pos.z, l = Math.hypot(cx, cz);
      if (!p.scoped && !shot && clock - lastSeen < 0.3) coverT = Math.min(coverT, 0.25);
      if (l > 0.3) { move(cx / l, cz / l); return; }
      if (d < 7) coverT = 0; else { move(0, 0); return; }
    }
    if ((pauseT -= dt) <= 0) { pauseT = sk.pause * rand(0.6, 1.5); if (!laser && d > 5) holdStill = rand(0.12, 0.4); }
    if (direct && !mover.busy) {
      mover.stop();
      const ready = cd1 < 0.3 || cd2 < 0.3;
      let f = 1, s = threat ? sk.zigAmp : ready ? 0.22 : 0.45;
      if (p.shield && d < 5.5) { f = d < 3.5 ? -0.5 : 0.1; s = 0.9; }   // 等護盾消失
      else if (!ready && foe.def.punch && d < 5) { f = d < 3.8 ? -0.8 : 0; s = 0.7; }   // 冷卻時退到拳頭打不到的距離
      else if (!ready && d < 4) { f = d < 2.4 ? -0.25 : 0.25; s = 0.9; }   // 冷卻時繞著對手
      else if (ready && d < 2.2 && cd1 <= 0 && cd2 <= 0) { f = -0.55; s = 0.7; }   // 貼身沒出手時稍退拉開距離
      // 站到靠場內的一側，讓衝撞把對手推向邊緣
      if (sk.edgeIQ && !laser && d > 2.5 && nav.edgeAt(b.x, b.z) < 7) {
        nav.inward(b.x, b.z, v2);
        const want = -uz * v2.x + ux * v2.z;
        if (Math.abs(want) > 0.35) { strafe = want > 0 ? 1 : -1; s = Math.max(s, sk.edgeIQ * 0.7); }
      }
      const x = ux * f - uz * strafe * s, z = uz * f + ux * strafe * s, l = Math.hypot(x, z) || 1;
      move(x / l, z / l);
    } else {
      opts.expW = d > 8 ? sk.expose : 0; opts.expRow = opts.expW ? nav.visRow(nav.coarse[Math.max(0, nav.nearest(b.x, b.z, b.y))]) : null;
      mover.goTo(b.x, b.z, b.y, d > 12 ? 1.1 : 0.5);
      follow(dt);
      if (threat && !mover.busy) { mvx -= uz * strafe * sk.zigAmp; mvz += ux * strafe * sk.zigAmp; const l = Math.hypot(mvx, mvz) || 1; mvx /= l; mvz /= l; }
    }
    if (holdStill > 0) { holdStill -= dt; if (!mover.busy) move(mvx * 0.15, mvz * 0.15); }
    if (laser && p.charge > 0.75 && rng() < sk.respond * 1.4 * dt) it.jump = true;
    else if (!laser && d > 7 && rng() < 0.12 * dt) it.jump = true;
  }

  const shielded = () => p.shield && shieldT + sk.react < 1.05;      // 護盾約一秒，快消失時就能出手
  function tryCharge() {
    if (shielded()) return false;
    if (d > sk.chargeR || d < 0.7 || Math.abs(b.y - me.pos.y) > 0.75) return false;
    predict(def.charge.windup + Math.max(0, d - 1.1) / def.charge.speed, q);
    const dx = q.x - me.pos.x, dz = q.z - me.pos.z, l = Math.hypot(dx, dz) || 1, a = Math.atan2(dx, dz);
    if (Math.abs(wrap(a - yaw)) > Math.atan(0.75 / l) + 0.04) return false;
    const free = nav.run(me.pos.x, me.pos.z, me.pos.y, dx / l, dz / l, 10.2, hit);
    if (free < l - 0.9) return false;
    const nearSafe = l < 3.4 && free > l - 0.3 && Math.hypot(p.svx, p.svz) < 0.8 && Math.abs(wrap(a - yaw)) < 0.14;
    if (!hit.void && free < 10 && nav.edgeAt(me.pos.x, me.pos.z) < 2.2 && !nearSafe) return false;   // 撞牆反彈會掉下去
    // 前方是深淵：若目標幾乎靜止且夠近（撞到會向後彈開），或留著壓頂可救回時才出手
    if (hit.void && free < 10.2 && !nearSafe && !(me.cd.secondary <= 0 && free > Math.max(5.5, l + 2.5) && rng() < sk.edgeIQ)) return false;
    const chance = sk.chargeP * (sinceDash < 2.4 ? 1.6 : 1) * (l < 4.2 ? 1.4 : 0.8) * (laser ? 1.3 : 1);
    if (rng() > chance) return false;
    it.primaryPressed = it.primary = true; return true;
  }

  function trySlam() {
    if (shielded() || d > 11 || (!visible && (d > 7 || rng() > 0.3))) return false;
    predict(0.64, q);
    const dx = q.x - me.pos.x, dz = q.z - me.pos.z, l = Math.hypot(dx, dz) || 0.01, reach = 4.05 * def.slam.forward / 8, miss = Math.abs(reach - l);
    const edgePin = l < 2.6 && Math.hypot(p.svx, p.svz) < 1.2 && nav.edgeAt(q.x, q.z) < 1.2;
    if (!edgePin && miss > sk.slamMiss) return false;
    if (nav.edgeAt(q.x, q.z) < -1.5) return false;
    let lx = dx / l, lz = dz / l, x = me.pos.x + lx * reach, z = me.pos.z + lz * reach, c = -1;
    if (nav.upper && !world.clear(me.pos.x, me.pos.y + 1, me.pos.z, me.pos.x, me.pos.y + 5, me.pos.z)) return false;   // 頭上有橋面
    const safeCell = (tx, tz) => {
      const cc = nav.cellAt(tx, tz, me.pos.y);
      if (nav.edgeAt(tx, tz) < 1 || !nav.valid(cc)) return -1;
      const gy = nav.y[cc], dy = Math.max(q.y, 0) - gy;
      if (dy > 1 || dy < -2) return -1;
      const ex = q.x - tx, ey = Math.max(q.y, 0) + 0.3 - gy, ez = q.z - tz, el = Math.hypot(ex, ey, ez) || 1, w = world.raycast(tx, gy + 0.6, tz, ex / el, ey / el, ez / el, el - 0.02);
      if (w && !(w.brk >= 0 && w.t < 2.5)) return -1;      // 可破壞掩體會被震波打碎
      return cc;
    };
    c = edgePin ? -1 : safeCell(x, z);
    if (c < 0) {
      // 正前方不安全（靠崖）：改挑內側或側斜方向，只要震波半徑 5m 仍能掃到目標
      const baseA = Math.atan2(lx, lz);
      nav.inward(me.pos.x, me.pos.z, v2);
      const dirs = [baseA + 0.6, baseA - 0.6, baseA + 1.2, baseA - 1.2, Math.atan2(v2.x, v2.z)];
      for (const ang of dirs) {
        const ax = Math.sin(ang), az = Math.cos(ang), tx = me.pos.x + ax * reach, tz = me.pos.z + az * reach;
        if (Math.hypot(tx - q.x, tz - q.z) >= 4.1) continue;
        const cc = safeCell(tx, tz);
        if (cc >= 0) { lx = ax; lz = az; x = tx; z = tz; c = cc; break; }
      }
      if (c < 0) return false;
    }
    let chance = sk.slamP;
    if (p.state === CODE.stun) chance = sk.combo;                  // 接在擊飛後的落點
    else if (!direct) chance *= 2.5;                              // 越過掩體
    else if (laser) chance *= 2;
    else if (me.cd.primary <= 0 && l < 5) chance *= 0.5;
    if (rng() > chance) return false;
    it.secondaryPressed = true; move(lx, lz); lockMove = true; return true;
  }

  function findCover() {
    const ex = p.x, ey = p.y + foe.def.eye, ez = p.z, a0 = rng() * 6.28;
    let best = 9;
    for (let i = 0; i < 12; i++) {
      const a = a0 + i * 0.5236, r = i % 2 ? 1.7 : 3, x = me.pos.x + Math.sin(a) * r, z = me.pos.z + Math.cos(a) * r, c = nav.cellAt(x, z, me.pos.y);
      if (!nav.valid(c) || nav.edge[c] < 1.2) continue;
      const s = r - (Math.sin(a) * ux + Math.cos(a) * uz) * 1.2;
      if (s >= best || !nav.walkLine(me.pos.x, me.pos.z, me.pos.y, x, z) || world.clear(ex, ey, ez, x, nav.y[c] + 1.2, z)) continue;
      best = s; coverX = x; coverZ = z;
    }
    return best < 9;
  }

  // ── 康神 ──
  function sniper(dt) {
    const free = me.state === 'normal' || me.state === 'gesture';
    if (visible || scoping) lookAt(b.x, b.y + aimH, b.z, true); else lookTravel();
    if (!free) { scoping = false; move(-ux, -uz); return; }
    restyle(dt);
    evadeAge += dt;
    // 近身警戒
    if (visible && d < (melee ? sk.near : 2) && evadeT <= 0 && p.state !== CODE.stun && (nearRoll -= dt) <= 0) { nearRoll = 0.3; if (rng() < sk.respond * 0.8) { evadeT = 0.35; evadeKind = 3; evadeAge = 0; } }
    if (evadeT > 0) {
      evadeT -= dt;
      if (me.cd.secondary <= 0 && dashAway()) { evadeT = 0; planT = 0; scoping = false; return; }
      if (evadeKind === 2 && me.onGround && evadeAge > 0.3 - Math.min(0.2, sk.react * 0.5)) it.jump = true;
      if (!scoping) { strafe = (me.pos.x - p.x) * -uz + (me.pos.z - p.z) * ux >= 0 ? 1 : -1; const s = evadeKind === 1 ? 1 : 0.4; const x = -ux * 0.7 - uz * strafe * s, z = -uz * 0.7 + ux * strafe * s, l = Math.hypot(x, z); mover.stop(); move(x / l, z / l); return; }
    }
    if (flashT > 0) {      // 閃光彈出手後轉身避開，順便拉開
      flashT -= dt;
      if (flashT < 0.72 && foeBlindT <= 0) { const n = match.nades.find(o => o.owner === index); if (n) { avertT = 0.06; avertX = me.pos.x * 2 - n.pos.x; avertZ = me.pos.z * 2 - n.pos.z; } }
      if (flashT <= 0 && clock - lastSeen < 1.2 && d < 13) foeBlindT = 1.3;
    }
    if (me.state === 'gesture') { move(visible ? -ux : 0, visible ? -uz : 0); return; }
    if ((laser && p.charge > 0.75 || (bulletT < 0.6 && bulletN > 2)) && !scoping && me.cd.secondary <= 0 && rng() < sk.respond * 2 * dt) { evadeKind = 1; if (dashAway()) return; }

    const foeSpent = sinceCharge < 2.3 || p.state === CODE.stun || p.state === CODE.slamLand, minD = !melee || foeSpent || foeBlindT > 0 ? 4.5 : sk.minShoot;
    const unseen = clock - lastSeen;
    const myC = nav.cellAt(me.pos.x, me.pos.z, me.pos.y);
    const pathD = myC >= 0 && foeField.reached(myC) ? foeField.g[myC] : d;
    const effD = visible && !nav.walkLine(b.x, b.z, b.y, me.pos.x, me.pos.z) ? Math.max(d, Math.min(d * 1.75, pathD)) : d;
    aimWait -= dt; kiteT -= dt; kiteCD -= dt;
    // 被逼近就先拉開距離（若中間隔牆或石門，改用沿路徑距離判斷）；拉開、跑太久或對手剛用掉衝撞才停
    if (kiteT <= 0 && kiteCD <= 0 && effD < (foeSpent ? 4.5 : flee) && !(scoping && me.charge > 0.55)) {
      kiteT = rand(2.2, 4); planT = 0;
      if (scoping) { scoping = false; it.cancel = true; }
    }
    if (kiteT > 0 && (effD > regain || (foeSpent && effD > 6.5))) { kiteT = 0; kiteCD = 1.5; }
    const armed = me.weapon === 'sniper' && me.swapT <= 0 && me.busy <= 0;
    // 閃光彈：對手逼近又看得到時丟
    if (visible && me.cd.g <= 0 && me.busy <= 0 && me.swapT <= 0 && !p.shield && d > 4.5 && d < 10.5 && !(scoping && me.charge > 0.5) && rng() < sk.flashP * (melee ? 1 : 0.7) * dt) {
      if (scoping) { scoping = false; it.primary = false; }
      it.gPressed = true; flashT = def.flash.windup + def.flash.fuse + 0.06; foeBlindT = 0; kiteT = Math.max(kiteT, 1.4); planT = 0; mover.stop(); move(-ux, -uz); return;
    }
    if (scoping) return aim(dt, minD);
    sidearm(dt, foeSpent);
    if (me.cd.e <= 0 && armed && !me.buff && me.onGround && !laser && unseen < 3.5 && (effD > sk.gest || (!visible && effD > 7.5)) && !mover.busy && rng() < 3 * dt) { it.ePressed = true; mover.stop(); return; }
    const expect = unseen < 1.1 && d > 9 && peek > 0.6;
    if (armed && me.cd.primary <= 0 && aimWait <= 0 && !(p.shield && shieldT < 0.5) && (visible || expect) && effD > minD && kiteT <= 0 && !mover.busy) {
      scoping = true; trigger = -1; holdT = okT = lostAim = 0; holdNeed = (sk.holdMin + rng() * sk.holdVar) * quick; peek = rng(); it.primary = true; updateStrafe(dt, 0.9);
      return;
    }
    plan(dt);
    follow(dt);
    if (!mover.has) { updateStrafe(dt, 0.9); if (visible) { const f = effD < flee ? -1 : 0; const x = ux * f - uz * strafe * 0.7, z = uz * f + ux * strafe * 0.7, l = Math.max(1, Math.hypot(x, z)); move(x / l, z / l); } }
    if ((pauseT -= dt) <= 0) { pauseT = sk.pause * rand(0.6, 1.5); if (d > 9) holdStill = rand(0.12, 0.4); }
    if (holdStill > 0) { holdStill -= dt; if (!mover.busy && d > 7) move(mvx * 0.15, mvz * 0.15); }
    if (visible && !mover.busy && rng() < 0.16 * dt) it.jump = true;
  }

  // 副手手槍：近身或狙擊還在拉栓時連點，拉開後換回大狙
  function sidearm(dt, foeSpent) {
    tapT -= dt;
    if (me.swapT > 0 || me.busy > 0 || flashT > 0) return;
    if (me.weapon === 'sniper') {
      if (!visible || p.shield || (pistolRoll -= dt) > 0) return;
      const close = d < sk.pistolIn && (melee || d < sk.pistolIn * 0.75);
      if (close || (me.cd.primary > 0.6 && d < sk.pistolIn + 2)) { pistolRoll = 0.4; if (rng() < sk.respond) { it.swapPressed = true; tapT = def.swap + 0.05; } }
      return;
    }
    if ((visible && d > sk.pistolIn + 2.5 && !(foeSpent && d < sk.pistolIn + 1)) || clock - lastSeen > 1.4) { it.swapPressed = true; pistolRoll = 0.8; return; }
    if (visible && tapT <= 0 && me.reload <= 0 && !p.shield && aimed(1.3)) { it.primary = true; tapT = sk.tap * rand(0.85, 1.3) * Math.max(0.8, ez); }
    else if (!visible && me.ammo < 5 && me.reload <= 0) it.rPressed = true;
  }

  // 準星是否落在身上
  function aimed(k, wide = 0) {
    const ey = Math.abs(wrap(wantYaw - n1 - yaw)), ep = Math.abs(wantPitch - n2 * 0.6 - pitch);
    return ey < Math.atan((foe.r + 0.08 + wide) / d) * sk.tol * k && ep < Math.atan((0.6 + wide) / d) * sk.tol * k;
  }
  // 有木門的地圖：對手剛躲到門後，隔著門補槍（子彈穿得過木門）
  let woodT = 0, woodOn = false;
  function behindGate(dt) {
    if (!world.hasGate || visible || clock - lastSeen > 1.6 || d > 24 || me.blind >= 0.3) return false;
    if ((woodT -= dt) <= 0) {
      woodT = 0.5; const o = match.eyePos(me), x = b.x - o.x, y = b.y + 1.1 - o.y, z = b.z - o.z, l = Math.hypot(x, y, z) || 1;
      woodOn = rng() < sk.respond * 0.7 && !!world.gateHit(o.x, o.y, o.z, x / l, y / l, z / l, l) && !world.raycast(o.x, o.y, o.z, x / l, y / l, z / l, l - 0.3, true);
    }
    if (woodOn) lookAt(b.x, b.y + 1.1, b.z, true);
    return woodOn;
  }
  // 遠程角色共用的走位：選點、跟隨路徑、看得到時側移
  function roam(dt, effD) {
    plan(dt); follow(dt);
    if (!mover.has) { updateStrafe(dt, 0.8); if (visible) { const f = effD < flee ? -1 : d > range + 4 ? 0.5 : 0, x = ux * f - uz * strafe * 0.85, z = uz * f + ux * strafe * 0.85, l = Math.max(1, Math.hypot(x, z)); move(x / l, z / l); } }
    if ((pauseT -= dt) <= 0) { pauseT = sk.pause * rand(0.6, 1.5); if (d > 9) holdStill = rand(0.12, 0.35); }
    if (holdStill > 0) { holdStill -= dt; if (!mover.busy && d > 7) move(mvx * 0.15, mvz * 0.15); }
  }
  const pathDist = () => { const c = nav.cellAt(me.pos.x, me.pos.z, me.pos.y), g = c >= 0 && foeField.reached(c) ? foeField.g[c] : d; return visible && !nav.walkLine(b.x, b.z, b.y, me.pos.x, me.pos.z) ? Math.max(d, Math.min(d * 1.75, g)) : d; };
  function kite(dt, effD, spent) {
    kiteT -= dt; kiteCD -= dt;
    if (kiteT <= 0 && kiteCD <= 0 && (effD < (spent ? 3.5 : flee) || (me.slow > 0.3 && effD < flee + 4))) { kiteT = rand(1.8, 3.2); planT = 0; }
    if (kiteT > 0 && (effD > regain || (spent && effD > 5.5))) { kiteT = 0; kiteCD = 1.5; }
  }

  // ── 眼罩老師：近戰／中距離格鬥。引力點或閃現貼近、連拳，再用斥力推開 ──
  function fighter(dt) {
    if (me.state === 'tide') {      // 結界展開後把光束對準對手
      if (visible) lookAt(b.x, b.y + aimH, b.z, true);
      updateStrafe(dt, 0.6); move(-uz * strafe, ux * strafe); return;
    }
    const reach = def.punch.range, close = d < reach + 0.8;
    if (visible) { predict(close ? 0.05 : 0.14 + d / def.orb.speed, q); lookAt(q.x, q.y + Math.min(aimH, foe.h * 0.6), q.z, true); } else lookTravel();
    if (me.state !== 'normal') { move(-ux, -uz); return; }
    restyle(dt); evadeAge += dt; aimWait -= dt; brawlT -= dt;
    if (me.onGround) glide = rng() < 0.5; else if (glide && !brawl && me.vel.y < 0 && !mover.linking && b.y < me.pos.y + 0.5) it.jump = true;
    const spent = melee && (sinceCharge < 2.3 || p.state === CODE.stun || p.state === CODE.slamLand), effD = pathDist(), combo = me.sincePunch < 0.7;
    const pulled = match.wells.some(w => friend(w.owner)), armor = me.shield > 0.25;
    // 受威脅時先開緩衝場
    if (visible && !combo && d < (melee ? sk.near : 0) && evadeT <= 0 && !spent && (nearRoll -= dt) <= 0) { nearRoll = 0.3; if (rng() < sk.respond * 0.5) { evadeT = 0.35; evadeKind = 3; evadeAge = 0; } }
    if (me.cd.secondary <= 0 && me.shield <= 0) {
      const aimedAt = (laser && p.charge > 0.5 ? 1 : 0) + Math.min(1.5, guardHeat);
      if (evadeT <= 0 && aimedAt > 0.45 && rng() < (sk.guard / ez) * aimedAt * dt) { evadeT = 0.2; evadeKind = 1; }
      if (evadeT > 0 && (brawl && !melee && closeIn() || dashAway())) { evadeT = 0; planT = 0; return; }
      if (brawl && visible && d > 5 && d < 9 && !p.shield && rng() < sk.brawlP * 1.5 * dt && closeIn()) return;
    }
    if (evadeT > 0) { evadeT -= dt; if (evadeKind === 2 && me.onGround && me.shield <= 0 && evadeAge > 0.3 - Math.min(0.2, sk.react * 0.5)) it.jump = true; }
    // 每隔一陣子決定要不要貼身；對近戰對手只在他剛出完招時搶攻
    if (brawlT <= 0) { brawlT = rand(1.6, 3); brawl = rng() < sk.brawlP * (melee ? 0.45 : 1) && me.hp > 25; planT = 0; }
    if (pulled && d < 9) brawl = true;
    const press = (brawl && (!melee || spent || pulled || armor)) || (spent && d < 6 && (brawl || ez < 1.5));
    // 引力點：拉近後接拳
    if (visible && me.cd.g <= 0 && !p.shield && d > 2.5 && d < 12 && aimed(1.8) && rng() < (sk.wellP / ez) * (press ? 1.6 : 0.6) * dt) { it.gPressed = true; brawl = true; brawlT = 2; return; }
    if (visible && me.cd.e <= 0 && d < 11 && d > (melee && !spent ? 3 : 1) && !p.shield && !(laser && me.shield <= 0) && aimed(1.6) && rng() < (sk.tideP / ez) * (spent || armor || pulled ? 2 : 1) * dt) { it.ePressed = true; mover.stop(); return; }
    // 連拳：下一拳的時機先決定好，抓準就是臨界重擊
    if (visible && d < reach - 0.05 && !p.shield && me.sincePunch >= punchAt && aimed(1.4)) {
      it.primary = !wasHeld;
      punchAt = rng() < sk.critP / Math.max(1, ez) ? def.punch.every + 0.02 + rng() * (def.punch.window - 0.05) : def.punch.every + def.punch.window + 0.02 + rng() * sk.tap + Math.max(0, ez - 1) * rand(0.05, 0.25);
    } else if (visible && !combo && d > reach + 0.4 && me.cd.primary <= 0 && aimWait <= 0 && !shielded() && d < 34 && aimed(1.1, 0.2)) { it.primary = true; aimWait = def.cd.primary + rand(0.2, 1) * sk.aimDelay * ez + Math.max(0, ez - 1) * 0.8; }
    if (evadeT > 0 && evadeKind !== 3) { strafe = (me.pos.x - p.x) * -uz + (me.pos.z - p.z) * ux >= 0 ? 1 : -1; mover.stop(); move(-ux * 0.6 - uz * strafe * 0.8, -uz * 0.6 + ux * strafe * 0.8); return; }
    if (press) {
      kiteT = 0;
      if (visible && !mover.busy && nav.walkLine(me.pos.x, me.pos.z, me.pos.y, b.x, b.z)) {
        mover.stop(); updateStrafe(dt, laser ? 0.5 : 0.9);
        const f = d < 1.2 ? 0 : 1, s = d < 3 ? 0.35 : 0.65, x = ux * f - uz * strafe * s, z = uz * f + ux * strafe * s, l = Math.max(1, Math.hypot(x, z)); move(x / l, z / l);
      } else {
        opts.expW = d > 8 ? 1 : 0; opts.expRow = opts.expW ? nav.visRow(nav.coarse[Math.max(0, nav.nearest(b.x, b.z, b.y))]) : null;
        mover.goTo(b.x, b.z, b.y, 0.7); follow(dt);
      }
      return;
    }
    kite(dt, effD, spent);
    roam(dt, effD);
    if (visible && !mover.busy && me.onGround && rng() < 0.2 * dt) it.jump = true;
  }
  // 帶著緩衝場往對手身邊閃
  function closeIn() {
    if (d < 3.5 || nav.run(me.pos.x, me.pos.z, me.pos.y, ux, uz, Math.min(dashLen + 0.8, d), hit) < Math.min(dashLen, d) - 0.6 || hit.void) return false;
    it.shiftPressed = true; move(ux, uz); lockMove = true; mover.stop(); brawl = true; brawlT = 2; return true;
  }

  // ── Faker：中距離拉扯，極限反應。看到致命攻擊才閃現，接著立刻反打；崖邊與殘血時果斷推牆 ──
  function mage(dt) {
    if (visible) { const push = me.state === 'wall'; predict(push ? 0.2 + d / def.wall.speed * 0.6 : def.bolt.windup + d / def.bolt.speed, q); lookAt(q.x, q.y + (headAim ? foe.h * 0.88 : aimH), q.z, true); } else lookTravel();
    if (me.state !== 'normal') { if (me.state === 'wall') { updateStrafe(dt, 0.6); move(-uz * strafe * 0.6, ux * strafe * 0.6); } else move(-ux, -uz); return; }
    restyle(dt); evadeAge += dt; aimWait -= dt;
    const spent = melee && (sinceCharge < 2.3 || p.state === CODE.stun || p.state === CODE.slamLand), effD = pathDist(), slip = me.cd.secondary <= 0;
    if (visible && d < (melee ? sk.near : 1.9) && evadeT <= 0 && !spent && (nearRoll -= dt) <= 0) { nearRoll = 0.3; if (rng() < sk.respond * 0.7) { evadeT = 0.3; evadeKind = 3; evadeAge = 0; } }
    if (slip && evadeT <= 0) {
      const danger = (laser && p.charge > 0.55 ? 1.6 : 0) + Math.min(1.5, guardHeat) + (visible && heardShot < 0.35 ? (foe.weapon === 'deagle' ? 0.7 : 0.3) : 0) + (visible && p.state === CODE.tide ? 0.6 : 0);
      if (danger > 0.45 && rng() < (sk.reflex / ez) * danger * dt) { evadeT = 0.2; evadeKind = 1; evadeAge = 0; }
    }
    if (evadeT > 0) {
      evadeT -= dt;
      if (slip && (evadeKind !== 4 || evadeAge > 0.4) && dashAway()) { evadeT = 0; planT = 0; aimWait = 0; guardHeat = 0; headAim = rng() < sk.headP * 1.5; return; }      // 閃完立刻反打
      if (evadeKind === 2 && me.onGround && evadeAge > 0.3 - Math.min(0.2, sk.react * 0.5)) it.jump = true;
    }
    if (visible && me.cd.e <= 0 && me.throwT <= 0 && d < def.wall.range - 2.5 && !p.shield && Math.abs(b.y - me.pos.y) < 1.2 && aimed(2, 0.5)) {
      nav.run(b.x, b.z, b.y, ux, uz, 9, hit);
      const cliff = hit.void, low = foe.hp <= def.wall.damage + 8, want = 0.25 + (cliff ? 3 : 0) + (low ? 3 : 0) + (d < 3.5 ? 1.2 : 0) + (me.hp < 35 ? 0.8 : 0) + (p.state === CODE.stun || p.state === CODE.slamLand ? 1.5 : 0);
      if (rng() < (sk.wallP / Math.min(2, ez)) * (want + (sinceDash < 3 ? 1.2 : 0)) * (d > 5 && !cliff && !low ? 0.3 : 1) * dt) { it.ePressed = true; mover.stop(); return; }
    }
    if (visible && me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0 && !shielded() && d < 32 && aimed(1.1, 0.04)) { it.primary = true; aimWait = def.cd.primary * Math.max(1, ez * 0.8) + rand(0, 1) * sk.aimDelay * ez; headAim = rng() < sk.headP; }
    if (me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0 && behindGate(dt) && aimed(1.6)) { it.primary = true; aimWait = def.cd.primary + rand(0.1, 0.1 + sk.aimDelay * ez); }
    if (visible && p.state === CODE.stun && d > 6 && me.cd.g <= 0 && me.throwT <= 0 && rng() < 0.25 * dt) it.gPressed = true;
    if (evadeT > 0 && evadeKind !== 3) { strafe = (me.pos.x - p.x) * -uz + (me.pos.z - p.z) * ux >= 0 ? 1 : -1; mover.stop(); move(-ux * 0.5 - uz * strafe * 0.85, -uz * 0.5 + ux * strafe * 0.85); return; }
    // 對手也是遠程時，牆一好就壓近到推得到的距離
    if ((brawlT -= dt) <= 0) { brawlT = rand(3, 6); range = !melee && me.cd.e < 1 && me.hp > 30 && rng() < 0.75 ? 5.5 : sk.range; planT = 0; }
    if (me.cd.e > 1) range = sk.range;
    kite(dt, effD, spent);
    roam(dt, effD);
    if (visible && !mover.busy && me.onGround && rng() < 0.12 * dt) it.jump = true;
  }

  // ── 斬擊者（高壓侵略型）：拆新宿掩體、主動瞬步貼臉三連斬、殘血／貼身果斷開領域 ──
  function slasher(dt) {
    aimWait -= dt;
    if (visible) lookAt(b.x, b.y + aimH, b.z, true);
    else if (clock - lastSeen < 2.2) lookAt(b.x, b.y + 1.0, b.z, false);
    else lookTravel();
    if (me.state === 'shrine') {
      // 領域期間持續貼近並鎖定對手，確保收尾火焰箭命中
      lookAt(b.x, b.y + 1.0, b.z, true);
      if (d > 4.5) move(ux, uz); else move(-uz * strafe * 0.5, ux * strafe * 0.5);
      return;
    }
    if (me.state !== 'normal') { move(ux, uz); return; }
    if (me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0 && behindGate(dt) && aimed(1.6)) { it.primary = true; aimWait = def.cd.primary + rand(0.1, 0.1 + sk.aimDelay * ez); }
    // 對手躲在可破壞掩體後時，優先用「解」直接拆牆
    const o = { x: me.pos.x, y: me.pos.y + def.eye, z: me.pos.z };
    const dx = b.x - o.x, dy = (b.y + 1.0) - o.y, dz = b.z - o.z, L = Math.hypot(dx, dy, dz) || 1;
    const hitCover = !visible && d < 22 ? world.raycast(o.x, o.y, o.z, dx / L, dy / L, dz / L, L) : null;
    if (hitCover && hitCover.brk >= 0) {
      lookAt(hitCover.x, hitCover.y, hitCover.z, true);
      if (me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0) { it.primary = true; aimWait = def.cd.primary + rand(0, sk.aimDelay * ez); }
      move(ux * 0.6 - uz * strafe * 0.5, uz * 0.6 + ux * strafe * 0.5);
      return;
    }
    // 殘血或貼身纏鬥時依機率開領域收頭
    if (visible && me.cd.e <= 0 && !shielded() && d < def.shrine.radius * 0.88 && rng() < (sk.shrineP / ez) * (foe.hp <= foe.maxHp * 0.5 ? 1.5 : d < 5.0 ? 0.7 : 0.2) * dt) {
      it.ePressed = true; mover.stop(); return;
    }
    // 主動瞬步貼臉觸發「捌」三連壓迫（確保前方無懸崖／結界）
    if (visible && me.cd.secondary <= 0 && d > 2.2 && d < 11.5 && !shielded() && rng() < (sk.dashP / ez) * (d < 7.0 ? 1.8 : 0.9) * dt) {
      const fLen = nav.run(me.pos.x, me.pos.z, me.pos.y, ux, uz, Math.min(d, dashLen + 1.2), hit);
      if (!(hit.void && fLen < 4) && (!hasVeil || Math.min(world.bounds.maxX - Math.abs(me.pos.x + ux * 5), world.bounds.maxZ - Math.abs(me.pos.z + uz * 5)) > me.r + 0.5)) {
        it.shiftPressed = true; move(ux, uz); lockMove = true; mover.stop(); return;
      }
    }
    // 中近距離以「解」壓制
    if (visible && me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0 && !shielded() && d < 23 && aimed(1.25, 0.05)) {
      it.primary = true; aimWait = def.cd.primary + rand(0, sk.aimDelay * ez);
    }
    updateStrafe(dt, 0.55);
    if (visible) {
      if (d > 2.8) move(ux * 0.92 - uz * strafe * 0.35, uz * 0.92 + ux * strafe * 0.35);
      else move(-uz * strafe * 0.85, ux * strafe * 0.85);
      if (!mover.busy && me.onGround && rng() < 0.14 * dt) it.jump = true;
    } else {
      roam(dt, pathDist());
    }
  }

  // ── 奧術法師／惠惠：中遠距離風箏騷擾、被貼身閃爍拉開、躲掩體或大亂鬥扎堆時遠處詠唱爆裂魔法 ──
  let meteorTgt = { x: 0, y: 0, z: 0 };
  function findMeteorTarget() {
    const rad = def.meteor.radius * 0.85, maxR = def.meteor.range - 1.5;
    if (crowd) {
      let best = null, bn = 1;
      const foes = match.foesOf(me).filter(q => !q.dead);
      for (const a of foes) {
        const da = Math.hypot(a.pos.x - me.pos.x, a.pos.z - me.pos.z);
        if (da < 6.5 || da > maxR) continue;
        let sx = 0, sz = 0, n = 0;
        for (const o of foes) if (Math.hypot(o.pos.x - a.pos.x, o.pos.z - a.pos.z) <= rad) { sx += o.pos.x; sz += o.pos.z; n++; }
        if (n > bn) { bn = n; best = { x: sx / n, y: a.pos.y, z: sz / n, cluster: true }; }
      }
      if (best) return best;
    }
    if (d < 7.5 || d > maxR || shielded()) return null;
    const o = { x: me.pos.x, y: me.pos.y + def.eye, z: me.pos.z };
    const dx = b.x - o.x, dy = (b.y + 1.0) - o.y, dz = b.z - o.z, L = Math.hypot(dx, dy, dz) || 1;
    const hitCover = !visible ? world.raycast(o.x, o.y, o.z, dx / L, dy / L, dz / L, L) : null;
    const behindCover = !!(hitCover && hitCover.brk >= 0);
    if (behindCover || (visible && !laser && (foe.slow > 0 || p.state === CODE.stun || p.state === CODE.collapse || rng() < 0.35))) {
      return { x: b.x, y: b.y, z: b.z, cluster: behindCover };
    }
    return null;
  }
  function arcane(dt) {
    if (me.state === 'collapse') { move(0, 0); return; }
    if (me.state === 'chant') {
      lookAt(meteorTgt.x, meteorTgt.y + 0.1, meteorTgt.z, false);
      move(0, 0);
      return;
    }
    if (visible) { predict(def.mbolt.windup + d / def.mbolt.speed, q); lookAt(q.x, q.y + aimH, q.z, true); }
    else if (clock - lastSeen < 2.2) lookAt(b.x, b.y + 1.0, b.z, false);
    else lookTravel();
    if (me.state !== 'normal') { move(-ux, -uz); return; }
    restyle(dt); evadeAge += dt; aimWait -= dt;
    const spent = melee && (sinceCharge < 2.3 || p.state === CODE.stun || p.state === CODE.slamLand), effD = pathDist(), slip = me.cd.secondary <= 0;
    // 被貼身或遇上致命威脅時交閃爍拉開（並留下減速法陣）
    if (visible && d < (melee ? sk.near : 4.2) && evadeT <= 0 && !spent && (nearRoll -= dt) <= 0) {
      nearRoll = 0.25;
      if (rng() < sk.blinkP) { evadeT = 0.3; evadeKind = 3; evadeAge = 0; }
    }
    if (slip && evadeT <= 0 && ((laser && p.charge > 0.5) || (bulletT < 0.4 && bulletN > 1)) && rng() < sk.respond * 2.5 * dt) {
      evadeT = 0.2; evadeKind = 1; evadeAge = 0;
    }
    if (evadeT > 0) {
      evadeT -= dt;
      if (slip && dashAway()) { evadeT = 0; planT = 0; return; }
      if (evadeKind === 2 && me.onGround && evadeAge > 0.3 - Math.min(0.2, sk.react * 0.5)) it.jump = true;
    }
    // 詠唱爆裂魔法：躲掩體後、大亂鬥多人扎堆或安全中遠距離時施放
    if (me.cd.e <= 0 && me.throwT <= 0 && !laser && rng() < (sk.meteorP / ez) * dt) {
      const mt = findMeteorTarget();
      if (mt && (mt.cluster || rng() < 0.65)) {
        meteorTgt = { x: mt.x, y: mt.y, z: mt.z };
        lookAt(mt.x, mt.y + 0.1, mt.z, false);
        it.yaw = wantYaw; it.pitch = wantPitch;
        it.ePressed = true; mover.stop(); return;
      }
    }
    // 奧術飛彈中遠距騷擾（含穿 Dust2 木門）
    if (me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0 && !shielded()) {
      if ((visible && d < 28 && aimed(1.2, 0.1)) || (behindGate(dt) && aimed(1.6))) {
        it.primary = true; aimWait = def.cd.primary + rand(0, 0.5) * sk.aimDelay * ez;
      }
    }
    kite(dt, effD, spent);
    roam(dt, effD);
    if (visible && !mover.busy && me.onGround && rng() < 0.12 * dt) it.jump = true;
  }

  // ── 旋律歌者：中距離音律彈騷擾，被逼近或鎖定就開護罩拉開，看到原地蓄力或人多就放謝幕曲 ──
  let coverShot = 0;
  // 謝幕曲從這個角度放出去會掃到幾個人（牆擋住的不算，可破壞掩體會被推碎）
  function crowdIn(a) {
    const s = def.finale; let n = 0;
    for (const q of match.foesOf(me)) {
      if (q.dead || q.safe > 0 || q.shield > 0 || q.ghost > 0 || (q !== foe && match.hidden(me, q))) continue;
      const dx = q.pos.x - me.pos.x, dz = q.pos.z - me.pos.z, l = Math.hypot(dx, dz) || 0.1; if (l > s.range - 1 || Math.abs(q.pos.y - me.pos.y) > 1.4 || Math.abs(wrap(Math.atan2(dx, dz) - a)) > s.half * 0.8) continue;
      const w = world.raycast(me.pos.x, me.pos.y + 1.2, me.pos.z, dx / l, 0, dz / l, l - 0.3); if (!w || w.brk >= 0) n++;
    }
    return n;
  }
  function singer(dt) {
    const s = def.finale, full = me.encore >= def.encore;
    if (visible) { predict(me.state === 'finale' ? 0.15 : def.note.windup + d / def.note.speed, q); lookAt(q.x, q.y + aimH, q.z, true); }
    else if (clock - lastSeen < 2.2) lookAt(b.x, b.y + 1.0, b.z, false); else lookTravel();
    if (me.state !== 'normal') { move(-ux, -uz); return; }
    restyle(dt); evadeAge += dt; aimWait -= dt; coverShot -= dt;
    const spent = melee && (sinceCharge < 2.3 || p.state === CODE.stun || p.state === CODE.slamLand), effD = pathDist(), slip = me.cd.secondary <= 0;
    const caster = p.state === CODE.chant || p.state === CODE.gesture || p.state === CODE.shrine || p.state === CODE.tide || p.state === CODE.wall || (p.scoped && p.charge > 0.4);
    // 謝幕曲：打斷原地蓄力、一次掃到兩人以上、對手貼臉或殘血時果斷交出
    if (me.cd.e <= 0 && me.throwT <= 0 && d < s.range - 1.5 && !shielded() && !p.shield && (visible || p.state === CODE.chant)) {
      if (p.state === CODE.chant) lookAt(b.x, b.y + 1, b.z, false);
      const lined = Math.abs(wrap(Math.atan2(b.x - me.pos.x, b.z - me.pos.z) - yaw)) < s.half * 0.6, n = lined ? crowdIn(yaw) : 0;
      if (n > 0) {
        const want = 0.3 + (caster ? 9 : 0) + (n > 1 ? 5 : 0) + (d < 5 ? 1.2 : 0) + (foe.hp < 40 ? 0.8 : 0) + (me.hp < 40 ? 0.8 : 0) + (sinceDash < 1.5 ? 0.6 : 0);
        if (rng() < (sk.finaleP / Math.min(2.5, ez)) * want * dt) { it.ePressed = true; mover.stop(); return; }
      }
    }
    // 護罩：貼身、雷射鎖定、被連射或血量偏低時
    if (slip) {
      const danger = (visible && d < (melee ? sk.near + 1 : 3.4) && !spent ? 1.4 : 0) + (laser && p.charge > 0.45 ? 1.6 : 0) + (sinceCharge < 0.3 && d < 9 ? 1.2 : 0) + Math.min(1.4, guardHeat) + (bulletT < 0.4 && bulletN > 1 ? 0.9 : 0)
        + (visible && me.hp < 45 ? 0.5 : 0) + (full && me.hp < me.maxHp - def.aegis.heal ? 0.35 : 0) + (evadeT > 0 && evadeKind !== 2 ? 0.8 : 0);
      if (danger > 0.3 && rng() < (sk.aegisP / Math.max(1, ez * 0.6)) * danger * dt) { it.shiftPressed = true; guardHeat = 0; if (d < flee + 2) { kiteT = Math.max(kiteT, 1.6); kiteCD = 0; planT = 0; } return; }
    }
    if (evadeT > 0) { evadeT -= dt; if (evadeKind === 2 && me.onGround && evadeAge > 0.3 - Math.min(0.2, sk.react * 0.5)) it.jump = true; }
    if (visible && me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0 && !shielded() && d < 27 && aimed(1.2, 0.06)) { it.primary = true; aimWait = def.cd.primary * Math.max(1, ez * 0.8) + rand(0, 1) * sk.aimDelay * ez; headAim = rng() < sk.headP; }
    else if (me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0 && behindGate(dt) && aimed(1.6)) { it.primary = true; aimWait = def.cd.primary + rand(0.1, 0.1 + sk.aimDelay * ez); }
    // 剛躲進掩體：用強化版的震波炸掩體邊緣
    else if (full && !visible && clock - lastSeen < 1.4 && d < 20 && coverShot <= 0 && me.cd.primary <= 0 && me.throwT <= 0 && aimed(1.6)) { coverShot = 1.5; if (rng() < sk.respond) { it.primary = true; aimWait = def.cd.primary + rand(0, sk.aimDelay * ez); } }
    if (evadeT > 0 && evadeKind !== 3) { strafe = (me.pos.x - p.x) * -uz + (me.pos.z - p.z) * ux >= 0 ? 1 : -1; mover.stop(); move(-ux * 0.5 - uz * strafe * 0.85, -uz * 0.5 + ux * strafe * 0.85); return; }
    kite(dt, effD, spent);
    roam(dt, effD);
    if (visible && !mover.busy && me.onGround && rng() < 0.12 * dt) it.jump = true;
  }

  // ── 防禦龍：吐字壓進中場；看到重招、連射或突臉才交盾，多人混戰或對手貼身開大就展開領域 ──
  let chantT = 0, tideT = 0;
  const HEAVY = new Set([CODE.tide, CODE.shrine, CODE.wall, CODE.finale]), RUSH = new Set([CODE.charge, CODE.ram, CODE.haul, CODE.slamUp, CODE.slamFall, CODE.cleave, CODE.quake]);
  function warden(dt) {
    const s = def.think, cast = foe.castPos, chant = p.state === CODE.chant && foe.def.meteor && cast;
    chantT = chant ? chantT + dt : 0; tideT = HEAVY.has(p.state) ? tideT + dt : 0;
    if (chant && chantT > 0.35 && Math.hypot(cast.x - me.pos.x, cast.z - me.pos.z) < foe.def.meteor.radius + 1) lookAt(cast.x, cast.y + 1, cast.z, false);      // 盾要對著爆心
    else if (visible) { predict(def.token.windup + d / def.token.speed, q); lookAt(q.x, q.y + (headAim ? foe.h * 0.87 : aimH), q.z, true); }
    else if (clock - lastSeen < 2.2) lookAt(b.x, b.y + 1.0, b.z, false); else lookTravel();
    if (me.state === 'think') { move(ux * 0.6, uz * 0.6); return; }
    if (me.state === 'refuse') { if (d < 5) move(ux * 0.5, uz * 0.5); else move(-uz * strafe, ux * strafe); return; }
    if (me.state !== 'normal') { move(-ux, -uz); return; }
    restyle(dt); evadeAge += dt; aimWait -= dt;
    // 額度已滿：打斷身邊的蓄力、掃到兩人以上，或對手貼臉時
    if (me.cd.e <= 0 && !p.shield && (visible || d < 6)) {
      let n = 0; for (const t of match.foesOf(me)) if (!t.dead && t.safe <= 0 && t.shield <= 0 && t.ghost <= 0 && (t === foe || !match.hidden(me, t)) && Math.hypot(t.pos.x - me.pos.x, t.pos.z - me.pos.z) < s.radius - 1.5 && Math.abs(t.pos.y - me.pos.y) < s.high - 0.5) n++;
      const caster = d < s.radius - 0.5 && ((chant && chantT < 0.5) || p.state === CODE.gesture || p.state === CODE.shrine || p.state === CODE.guard || (p.scoped && p.charge > 0.2) || foe.rage > 0 || foe.frenzy > 0);
      if (n > 0) {
        const want = 0.25 + (caster ? 5 : 0) + (n > 1 ? 5 : 0) + (d < 4.5 ? 1.2 : 0) + (foe.hp < 40 ? 0.8 : 0) + (me.hp < 50 ? 0.8 : 0) + (sinceDash < 1 ? 0.5 : 0);
        if (rng() < (sk.quotaP / Math.min(2.5, ez)) * want * dt) { it.ePressed = true; mover.stop(); return; }
      }
    }
    // 拒答盾：雷射鎖定、爆裂魔法快落下、被連射，或有人衝到臉上
    if (me.cd.secondary <= 0) {
      const danger = (laser && p.charge > 0.5 ? 2.2 : 0) + (chant && chantT > 0.55 && Math.hypot(cast.x - me.pos.x, cast.z - me.pos.z) < foe.def.meteor.radius + 0.6 ? 5 : 0) + (tideT > 0.15 && d < 14 ? 2.2 : 0) + (bulletT < 0.4 && bulletN > 1 ? 1.6 : 0) + Math.min(1.2, guardHeat * 0.8)
        + (visible && foe.def.guitar ? (p.state === CODE.log ? 2.2 : 0) + (d > foe.def.guitar.inner && d < foe.def.guitar.range + 0.3 ? 0.8 : 0) : 0)      // 初華：推滾木或站在外圈甜區
        + (RUSH.has(p.state) && d < 8 ? 1.8 : 0) + (visible && d < def.refuse.tail.range + foe.r - 0.2 ? 1.5 + (sinceDash < 0.8 ? 1 : 0) : 0);
      if (danger > 0.5 && !(shielded() && d < 3) && rng() < (sk.policyP / Math.max(1, ez * 0.6)) * danger * dt) { it.shiftPressed = true; guardHeat = 0; mover.stop(); return; }
    }
    if (evadeT > 0) { evadeT -= dt; if (evadeKind === 2 && me.onGround && evadeAge > 0.3 - Math.min(0.2, sk.react * 0.5)) it.jump = true; }
    // 串流吐字
    if (me.cd.primary <= 0 && me.burst <= 0 && aimWait <= 0 && !shielded()) {
      if ((visible && d < 34 && aimed(1.4, 0.06)) || (behindGate(dt) && aimed(1.6))) { it.primary = true; aimWait = def.cd.primary * Math.max(1, ez * 0.8) + rand(0, 1) * sk.aimDelay * ez; headAim = rng() < sk.headP; }
    }
    if (me.onGround) glide = rng() < 0.5; else if (glide && me.vel.y < 0 && !mover.linking && b.y < me.pos.y + 0.5) it.jump = true;
    if (evadeT > 0 && evadeKind !== 3 && me.cd.secondary > 0.2) { strafe = (me.pos.x - p.x) * -uz + (me.pos.z - p.z) * ux >= 0 ? 1 : -1; mover.stop(); move(-ux * 0.4 - uz * strafe * 0.9, -uz * 0.4 + ux * strafe * 0.9); return; }
    // 陣地推進：看得到就邊側移邊往前壓，盾還沒好又被近戰貼上才退一步
    if (visible && !mover.busy && nav.walkLine(me.pos.x, me.pos.z, me.pos.y, b.x, b.z)) {
      mover.stop(); updateStrafe(dt, 0.85);
      const bare = melee && me.cd.secondary > 0.5 && d < sk.near + 1.5, f = bare ? -0.95 : d > range + 1.5 ? 0.75 : d < range - 2 ? -0.35 : 0.1, k = bare ? 0.55 : 0.85, x = ux * f - uz * strafe * k, z = uz * f + ux * strafe * k, l = Math.hypot(x, z) || 1;
      move(x / l, z / l); if (me.onGround && rng() < 0.12 * dt) it.jump = true;
      return;
    }
    mover.goTo(b.x, b.z, b.y, d > 12 ? 1.1 : 0.6); follow(dt);
  }

  // ── 鋼鐵戰士：對槍手架盾推進、看到原地詠唱就撞斷、崖邊或殘血果斷開狂怒 ──
  let guardWant = 1, eRoll = 0;
  // 沿 (x, z) 衝 len 公尺會不會掉下去
  const pitAhead = (x, z, len) => { const l = nav.run(me.pos.x, me.pos.z, me.pos.y, x, z, len, hit); return hit.void && l < len; };
  function bruiser(dt) {
    aimWait -= dt; eRoll -= dt;
    const rage = me.rage > 0, caster = p.state === CODE.chant || p.state === CODE.gesture || p.state === CODE.shrine || p.state === CODE.tide || p.state === CODE.wall || (p.scoped && p.charge > 0.2);
    const fast = me.state === 'guard' ? def.ram.speed : def.haul.speed;
    if (visible) { predict(d < 3 ? def.smash.windup : Math.max(0.1, (d - 1) / fast), q); lookAt(q.x, q.y + 1.0, q.z, true); }
    else if (clock - lastSeen < 2.2) lookAt(b.x, b.y + 1.0, b.z, false); else lookTravel();
    if (me.state === 'guard') {
      const fx = Math.sin(yaw), fz = Math.cos(yaw), reach = def.ram.speed * (def.ram.time[0] + (def.ram.time[1] - def.ram.time[0]) * me.charge) + 0.8;
      const pit = pitAhead(fx, fz, reach + 0.6), lined = visible && aimed(2.2, 0.08), close = d < reach + (caster ? 0.3 : -0.4);
      let go = lined && close && !shielded() && (me.charge >= guardWant || caster || d < 2.6 && me.charge > 0.25);
      if (go && pit && !(d < 2.4)) go = false;
      if (me.t > def.guard.limit - 0.12) { if (pit) it.cancel = true; else go = true; }      // 舉太久會自己撞出去：前面是懸崖就先收盾
      if (!visible && clock - lastSeen > 1.2) it.cancel = true;
      it.secondary = !go;
      move(ux - uz * strafe * 0.25, uz + ux * strafe * 0.25);
      if (!visible) roam(dt, pathDist());
      return;
    }
    if (me.state !== 'normal') { move(ux, uz); return; }
    restyle(dt);
    const cover = !visible && d < 3 ? world.raycast(me.pos.x, me.pos.y + 1, me.pos.z, ux, 0, uz, 2.6) : null;
    if (cover && cover.brk >= 0) { lookAt(cover.x, cover.y, cover.z, false); if (me.cd.primary <= 0) it.primary = true; move(ux * 0.4, uz * 0.4); return; }      // 對手貼在掩體後面：直接砸碎
    // 破陣狂怒：對手身後是懸崖、殘血，或正在原地施法時更果斷
    if (visible && !rage && me.cd.e <= 0 && !shielded() && d < sk.eReach && d > 1.2 && eRoll <= 0 && aimed(1.5, 0.05)) {
      eRoll = 0.12;
      const far = d + def.haul.drag * def.haul.speed + 4, ledge = !flat && nav.edgeAt(b.x + ux * (far - d), b.z + uz * (far - d)) < 0.5, low = foe.hp <= foe.maxHp * 0.45, safe = !pitAhead(ux, uz, Math.max(1, d - 0.6));
      if (safe && rng() < sk.eP * 0.12 / ez * (ledge ? 5 : 1) * (low ? 3 : 1) * (caster ? 4 : 1) * (d < 4 ? 1.3 : 0.7)) { it.ePressed = true; mover.stop(); return; }
    }
    // 舉盾：對手是槍手、被雷射鎖定，或有人在原地詠唱
    if (visible && !rage && me.cd.secondary <= 0 && me.throwT <= 0) {
      const gunner = foe.def.pistol || foe.def.ak || foe.def.bolt || foe.def.mbolt || foe.def.orb, hot = laser || heardShot < 0.5 || bulletT < 0.7 || dodgeT > 0;
      const want = (caster && d < 9.5 ? 6 : 0) + (gunner && d > 3 && d < 24 ? (hot ? 3 : 0.8) : 0) + (d > 2.6 && d < 7 ? 0.7 : 0);
      if (want && rng() < sk.guardP * want / ez * dt) { it.shiftPressed = it.secondary = true; guardWant = caster ? 0.05 : rand(sk.ramC, 1); mover.stop(); move(ux, uz); return; }
    }
    if (visible && d < (rage ? def.rage.range : def.smash.range) + foe.r - 0.25 && me.throwT <= 0 && me.cd.primary <= 0 && aimWait <= 0 && !shielded() && Math.abs(b.y - me.pos.y) < 1.5 && aimed(3, 0.25)) {
      it.primary = true; aimWait = (rage ? def.rage.every : def.cd.primary) + rand(0, sk.aimDelay) * ez * (rage ? 0.4 : 1);
    }
    updateStrafe(dt, 0.7);
    if (visible && nav.walkLine(me.pos.x, me.pos.z, me.pos.y, b.x, b.z)) {
      mover.stop();
      const threat = laser || bulletT < 0.6, s = threat ? 0.75 : d > 6 ? 0.35 : 0.5;
      if (d > 2.1) move(ux - uz * strafe * s, uz + ux * strafe * s);
      else if (me.hp < me.maxHp * 0.25 && !rage && me.cd.primary > 0.2) move(-ux * 0.6 - uz * strafe, -uz * 0.6 + ux * strafe);
      else move(-uz * strafe * 0.8 + ux * 0.15, ux * strafe * 0.8 + uz * 0.15);
      if (me.onGround && rng() < (threat ? 0.5 : 0.1) * dt) it.jump = true;
    } else { mover.goTo(b.x, b.z, b.y, d > 12 ? 1.1 : 0.6); follow(dt); }
  }

  // ── NiKo：急停點射＋沙鷹切換 ──
  function rifle(dt) {
    if (visible) lookAt(b.x, b.y + (me.state === 'normal' && headAim ? foe.h * 0.87 : aimH), b.z, true); else lookTravel();
    if (me.state !== 'normal') { move(-ux, -uz); return; }
    restyle(dt); evadeAge += dt; runT -= dt; sprayT -= dt; deagleCD -= dt;
    const spent = melee && (sinceCharge < 2.3 || p.state === CODE.stun || p.state === CODE.slamLand), effD = pathDist(), slip = me.cd.secondary <= 0;
    if (visible && d < (melee ? sk.near : 1.8) && evadeT <= 0 && !spent && (nearRoll -= dt) <= 0) { nearRoll = 0.3; if (rng() < sk.respond * 0.7) { evadeT = 0.3; evadeKind = 3; evadeAge = 0; } }
    if (slip && evadeT <= 0 && ((laser && p.charge > 0.6) || (bulletT < 0.4 && bulletN > 1)) && rng() < sk.respond * 4 * dt) { evadeT = 0.2; evadeKind = 1; evadeAge = 0; }
    if (evadeT > 0) {
      evadeT -= dt;
      if (slip && dashAway()) { evadeT = 0; runT = 0; taps = 0; return; }
      if (evadeKind === 2 && me.onGround && evadeAge > 0.3 - Math.min(0.2, sk.react * 0.5)) it.jump = true;
      if (evadeKind !== 3) { strafe = (me.pos.x - p.x) * -uz + (me.pos.z - p.z) * ux >= 0 ? 1 : -1; mover.stop(); move(-ux * 0.5 - uz * strafe * 0.85, -uz * 0.5 + ux * strafe * 0.85); return; }
    }
    kite(dt, effD, spent);
    const dg = me.weapon === 'deagle', akAmmo = me.mags?.ak ?? 0, dgAmmo = me.mags?.deagle ?? 0;
    // 武器切換：AK 彈空／收頭／偶爾掏沙鷹；沙鷹打空或被貼近就切回 AK
    if (me.swapT <= 0) {
      if (!dg && dgAmmo > 0) {
        const akEmpty = me.ammo <= 0 && visible && !shielded() && d < 22;
        const kill = visible && !shielded() && foe.hp <= def.deagle.damage * (headAim ? 2 : 1) && d < 24;
        const poke = visible && !shielded() && !laser && d > 8 && d < 20 && deagleCD <= 0 && rng() < (sk.deagleP / ez) * 0.4 * dt;
        if (akEmpty || (kill && rng() < sk.respond * 4 * dt) || poke) { it.ePressed = true; deagleShots = 0; deagleCD = 4; trigger = -1; return; }
      } else if (dg) {
        const dgEmpty = me.ammo <= 0 && akAmmo > 0;
        const wantAK = dgEmpty || (deagleShots >= 3 && akAmmo > 5) || (visible && d < sk.spray && foe.hp > def.deagle.damage && akAmmo > 5);
        if (wantAK) { it.ePressed = true; trigger = -1; return; }
      }
    } else {
      roam(dt, effD); return;
    }
    // 換彈：打空自動換；彈匣見底又沒看到人就先換，並找掩體
    if (dg) {
      if (me.reload <= 0 && me.ammo < 4 && !visible && clock - lastSeen > 0.5) { it.rPressed = true; hide = true; planT = 0; }
    } else if (me.reload <= 0 && me.ammo < 12 && (!visible || (me.ammo < 4 && d > 8)) && clock - lastSeen > (visible ? -1 : 0.5)) { it.rPressed = true; hide = true; planT = 0; }
    if (me.reload <= 0 && me.ammo > 0 && behindGate(dt) && aimed(1.6)) it.primary = dg ? !wasHeld : true;
    const ready = visible && me.reload <= 0 && me.ammo > 0 && !shielded();
    if (ready && dg) {
      if (d < 5 && me.cd.p <= 0 && aimed(1.4)) { it.primary = !wasHeld; deagleShots++; }
      else if (runT <= 0 && kiteT <= 0 && !mover.busy && me.onGround) {
        if (trigger < 0 && (me.still >= def.deagle.still || me.steady > 0) && me.sinceShot >= def.deagle.gap && aimed(1)) trigger = sk.trigger * rand(0.6, 1.4);
        if (trigger >= 0 && (trigger -= dt) <= 0) {
          trigger = -1; it.primary = !wasHeld; deagleShots++;
          runT = (sk.runMin + rng() * sk.runVar * 0.7) * ez; headAim = rng() < Math.max(0.25, sk.headP); strafe = rng() < 0.6 ? -strafe : strafe;
        }
        if (runT < -1.4) runT = 0.35;
        if (mover.has) mover.stop();
        move(0, 0); return;
      } else trigger = -1;
    } else if (ready && d < sk.spray) {      // 中近距離連射，邊打邊橫移
      if (sprayT <= -0.25 * ez * ez) sprayT = rand(0.5, 1.1);
      if (sprayT > 0 && aimed(1.6)) it.primary = true;
    } else if (ready && runT <= 0 && kiteT <= 0 && !mover.busy && me.onGround) {
      // 急停點射：停穩、準星到位、過了手指延遲才扣扳機
      if (trigger < 0 && (me.still >= def.ak.still || me.steady > 0) && me.sinceShot >= def.ak.gap && aimed(1)) trigger = sk.trigger * rand(0.6, 1.5);
      if (trigger >= 0 && (trigger -= dt) <= 0) {
        trigger = -1; it.primary = !wasHeld;
        if (++taps >= sk.taps + (rng() < 0.4 ? 1 : 0)) {
          taps = 0; runT = (sk.runMin + rng() * sk.runVar) * ez; headAim = rng() < sk.headP; hide = rng() < 0.4; if (hide) planT = Math.min(planT, 0.2); strafe = rng() < 0.6 ? -strafe : strafe;
          if (slip && rng() < sk.peekP * 0.35) { evadeKind = 1; if (dashAway()) { runT = 0; hide = false; } }   // 橫移拉槍，停步接下一發
        }
      }
      if (runT < -1.6) runT = 0.4;      // 對不準就再移動一下
      if (mover.has) mover.stop();
      move(0, 0); return;
    } else trigger = -1;
    roam(dt, effD);
    if (visible && !mover.busy && rng() < 0.08 * dt) it.jump = true;
  }

  // ── donk：開場就壓上去。轉角前先丟瞬閃，再滑步橫切出去，全程 AD 扭槍跑打貼臉 ──
  let popYaw = 0, popPitch = 0, popT = 0, popRoll = 0, swingT = 0, restT = 0;
  function rusher(dt) {
    popT -= dt; swingT -= dt; popRoll -= dt; sprayT -= dt; restT -= dt; evadeAge += dt;
    if (popT > 0) { wantYaw = popYaw; wantPitch = popPitch; }
    else if (visible) lookAt(b.x, b.y + (headAim ? foe.h * 0.87 : aimH), b.z, true);
    else if (clock - lastSeen < 1.6) lookAt(b.x, b.y + 1.1, b.z, false); else lookTravel();
    const canShoot = me.reload <= 0 && me.ammo > 0 && me.busy <= 0, sliding = me.state === 'slide';
    // 開火：滑步、跑動中都照打；一串打完只停一下手
    if (canShoot && popT <= 0) {
      if (visible && !shielded() && d < 30 && aimed(1.5)) {
        if (sprayT <= 0 && restT <= 0) { sprayT = sk.burst * rand(0.7, 1.4); restT = sprayT + sk.rest * rand(0.6, 1.4) * ez * ez; headAim = rng() < sk.headP; }
        if (sprayT > 0) it.primary = true;
      } else if (behindGate(dt) && aimed(1.6)) it.primary = true;
    }
    if (sliding) return;
    if (me.state !== 'normal') { move(-ux, -uz); return; }
    restyle(dt);
    if (me.reload <= 0 && me.ammo < 14 && !visible && clock - lastSeen > 0.5) it.rPressed = true;
    // 保命：雷射鎖定、近戰衝過來就橫滑
    const slip = me.cd.secondary <= 0, spent = melee && (sinceCharge < 2.3 || p.state === CODE.stun || p.state === CODE.slamLand);
    if (visible && melee && d < sk.near && evadeT <= 0 && !spent && (nearRoll -= dt) <= 0) { nearRoll = 0.3; if (rng() < sk.respond * 0.6) { evadeT = 0.3; evadeKind = 3; evadeAge = 0; } }
    if (slip && evadeT <= 0 && laser && p.charge > 0.55 && rng() < sk.respond * 4 * dt) { evadeT = 0.2; evadeKind = 1; evadeAge = 0; }
    if (evadeT > 0) {
      evadeT -= dt;
      if (slip && dashAway()) { evadeT = 0; return; }
      if (evadeKind === 2 && me.onGround && evadeAge > 0.3 - Math.min(0.2, sk.react * 0.5)) it.jump = true;
      if (evadeKind !== 3) { strafe = (me.pos.x - p.x) * -uz + (me.pos.z - p.z) * ux >= 0 ? 1 : -1; mover.stop(); move(-ux * 0.3 - uz * strafe * 0.95, -uz * 0.3 + ux * strafe * 0.95); return; }
    }
    // 貼臉瞬閃：先轉向炸點，準了再丟
    if (popT > 0) { if (Math.abs(wrap(popYaw - yaw)) < 0.14 && Math.abs(popPitch - pitch) < 0.2) { it.ePressed = true; popT = 0; swingT = 1.3; } }
    else if (me.cd.e <= 0 && me.throwT <= 0 && popRoll <= 0 && d > 3.5 && d < 17 && !p.shield) {
      popRoll = 0.25;
      if (rng() < sk.popP * (visible ? 0.35 : 1) * (d < 13 ? 1 : 0.4) && popSpot()) popT = 0.6;
    }
    const direct = visible && !mover.busy && nav.walkLine(me.pos.x, me.pos.z, me.pos.y, b.x, b.z);
    if (direct) {
      mover.stop(); updateStrafe(dt, sk.zig * Math.max(1, ez * 0.7));
      if (slip && d > 4.5 && d < 20 && rng() < sk.swingP * (swingT > 0 ? 3 : 1) * (d > 8 ? 1.4 : 0.7) / ez * dt && swing()) return;
      const want = melee && !spent ? sk.keep : sk.range, f = d > want + 1.5 ? 0.75 : d < want - 1.2 ? (melee && !spent ? -0.9 : -0.3) : 0.1;
      const x = ux * f - uz * strafe, z = uz * f + ux * strafe, l = Math.hypot(x, z) || 1; move(x / l, z / l);
      if (me.onGround && rng() < 0.1 * dt) it.jump = true;
      return;
    }
    // 看不到人：直接走最短的路壓過去；快到轉角時滑出去
    if (mover.goTo(b.x, b.z, b.y, d > 12 ? 1.1 : 0.6), follow(dt), slip && !mover.busy && mover.has && Math.hypot(mvx, mvz) > 0.5 && d < 15 && rng() < sk.swingP * (swingT > 0 ? 4 : 0.35) * dt) {
      const go = nav.run(me.pos.x, me.pos.z, me.pos.y, mvx, mvz, dashLen + 0.8, hit);
      if (!hit.void && go > dashLen * 0.7) { it.shiftPressed = true; lockMove = true; swingT = 0; }
    }
    if (visible && !mover.busy) { updateStrafe(dt, sk.zig); mvx -= uz * strafe * 0.9; mvz += ux * strafe * 0.9; const l = Math.hypot(mvx, mvz) || 1; mvx /= l; mvz /= l; }
  }
  // 斜前方左右擇一滑出去：不撞牆、不掉落
  function swing() {
    let bx = 0, bz = 0, bs = -1;
    for (const k of [strafe, -strafe]) for (const f of [0.45, 0.9]) {
      const x = ux * f - uz * k, z = uz * f + ux * k, l = Math.hypot(x, z), go = nav.run(me.pos.x, me.pos.z, me.pos.y, x / l, z / l, dashLen + 0.8, hit);
      if (hit.void || go < dashLen * 0.75 || nav.edgeAt(me.pos.x + x / l * dashLen, me.pos.z + z / l * dashLen) < 1.2) continue;
      const s = go + (k === strafe ? 1 : 0) + rng(); if (s > bs) { bs = s; bx = x / l; bz = z / l; }
    }
    if (bs < 0) return false;
    it.shiftPressed = true; move(bx, bz); lockMove = true; swingT = 0; return true;
  }
  // 找一個丟出去後「炸點看得到對手」的方向：先試對手方向，再往兩側轉角偏
  function popSpot() {
    const s = def.flash, ex = me.pos.x, ey = me.pos.y + def.eye, ez0 = me.pos.z, R = Math.min(s.speed * s.fuse * 0.92, Math.max(2.5, d - 1.5)), a0 = Math.atan2(b.x - ex, b.z - ez0);
    for (const o of [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95]) {
      const a = a0 + o, x = Math.sin(a), z = Math.cos(a), w = world.raycast(ex, ey, ez0, x, 0.03, z, R), go = w ? w.t - 0.25 : R;
      if (go < 2.2 || !world.clear(ex + x * go, ey, ez0 + z * go, b.x, b.y + 1.5, b.z)) continue;
      popYaw = wrap(a); popPitch = 0.05; return true;
    }
    return false;
  }

  function aim(dt, minD) {
    holdT += dt; it.primary = true;
    const ey = Math.abs(wrap(Math.atan2(b.x - me.pos.x, b.z - me.pos.z) - yaw)), ep = Math.abs(Math.atan2(b.y + aimH - me.pos.y - def.eye, d) - pitch);
    const ok = ey < Math.atan((foe.r + 0.08) / d) * sk.tol && ep < Math.atan(0.7 / d) * sk.tol;
    if (visible) { lostAim = 0; okT = ok ? okT + dt : 0; }
    else { if (!lostAim) wallShot = rng() < sk.wallP; lostAim += dt; okT = 0; }
    let fire = false;
    // 對手剛躲到掩體後：牆夠薄就直接隔牆補一槍
    if (!visible && wallShot && lostAim > sk.react * 0.5 && lostAim < 0.8 && me.charge >= 0.8 && ok) { wallShot = false; if (match.canPierce(match.eyePos(me), b.x, b.y + aimH, b.z, me.charge)) fire = true; }
    if (visible && ok) {
      if (d < 5 && me.charge > 0.35) fire = true;                       // 被逼近時搶先開槍
      else if (holdT > holdNeed && me.charge >= sk.minCharge * quick && okT > sk.settle) fire = true;
    }
    if (visible && holdT > holdNeed + 1.6 && me.charge > 0.5) fire = true;
    // 決定開槍到放開按鍵之間有手指延遲，期間目標變向就會落空
    if (fire && trigger < 0) trigger = sk.trigger * rand(0.7, 1.4);
    if (trigger >= 0 && (trigger -= dt) <= 0) { trigger = -1; it.primary = false; scoping = false; aimWait = rand(0.5, 1.5) * sk.aimDelay * ez * quick; planT = 0; hide = rng() < 0.4; }
    else if (lostAim > 0.5 + peek * 1.6 || (!visible && d < 5)) { it.primary = false; it.cancel = true; scoping = false; aimWait = 0.2; planT = 0; hide = false; }
    // 瞄準時慢速側移；太近就後退
    updateStrafe(dt, 0.8);
    const f = d < 9 ? -1 : 0, s = d < 9 ? 0.4 : 0.6, l = Math.max(1, Math.hypot(f, s));
    move((ux * f - uz * strafe * s) / l, (uz * f + ux * strafe * s) / l);
    if (mover.has) mover.stop();
  }

  // ── 三角初華：外圈甜區風箏＋小心初華路障蹲滑＋復仇滾木（cos 睦）接打醒爆發 ──
  function uika(dt) {
    if (me.state === 'sleep') return;
    if (visible) lookAt(b.x, b.y + 1.0, b.z, true); else lookTravel();
    if (me.state !== 'normal') { move(-ux * 0.35 - uz * strafe * 0.7, -uz * 0.35 + ux * strafe * 0.7); return; }
    restyle(dt); aimWait -= dt;
    const g = def.guitar, sweetMid = (g.inner + g.range) * 0.5, effD = pathDist();
    // 優先：如果對方昏睡中且接近甜區，立刻揮吉他打醒爆發！
    const foeSleep = visible && p.state === CODE.sleep;
    // E 鍵復仇滾木：夢塵中、讀條詠唱、貼近蓮華古城懸崖或中距抓人
    if (visible && me.cd.e <= 0 && d > 2.2 && d < 18 && !p.shield && Math.abs(b.y - me.pos.y) < 1.8 && aimed(1.8, 0.4)) {
      nav.run(b.x, b.z, b.y, ux, uz, 8, hit);
      const cliff = hit.void, chanting = p.state === CODE.chant || p.state === CODE.gesture, dusty = foe.dust > 0.3;
      const want = 0.35 + (dusty ? 2.4 : 0) + (chanting ? 3.5 : 0) + (cliff ? 2.8 : 0) + (d < 8 ? 0.6 : 0);
      if (rng() < (sk.logP / Math.min(2, ez)) * want * dt) { it.ePressed = true; mover.stop(); return; }
    }
    // 右鍵／Shift 小心初華的路障：被遠程鎖定、殘血或被近戰貼近時架路障並順勢穿障蹲滑
    const underFire = laser || bulletT < 0.75 || heardShot < 0.45;
    if (visible && me.cd.secondary <= 0 && (underFire || me.hp < me.maxHp * 0.56 || (melee && d < 4.6))) {
      const urg = (underFire ? 1.8 : 0) + (me.hp < me.maxHp * 0.56 ? 1.2 : 0) + (melee && d < 4.6 ? 1.6 : 0);
      if (rng() < sk.barrierP * urg * dt) { it.secondaryPressed = true; kiteT = Math.max(kiteT, 1.3); return; }
    }
    // 左鍵外圈掃弦：優先等甜區；貼身或昏睡也直接掃弦
    if (visible && me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0 && d <= g.range + 0.5 && aimed(2.2, 0.6)) {
      if (foeSleep || d >= g.inner - 0.1 || d < 2.2) {
        it.primary = true;
        aimWait = def.cd.primary * (foeSleep ? 0.4 : 1) + rand(0, 0.4) * sk.aimDelay * ez;
      }
    }
    // 走位：主動維持在外圈甜區（~4.8m）橫移風箏；疊高跑速後繞著近戰拉打
    const direct = visible && !mover.busy && nav.walkLine(me.pos.x, me.pos.z, me.pos.y, b.x, b.z);
    if (direct) {
      mover.stop(); updateStrafe(dt, me.pace >= 2 ? 0.55 : 0.8);
      const want = foeSleep ? sweetMid : melee ? Math.max(sweetMid, 4.9) : sweetMid;
      const f = d < want - 0.8 ? -0.95 : d > want + 0.9 ? 0.82 : 0.0;
      const x = ux * f - uz * strafe * 0.95, z = uz * f + ux * strafe * 0.95, l = Math.hypot(x, z) || 1;
      move(x / l, z / l);
      if (me.onGround && me.uSlide <= 0 && rng() < 0.14 * dt) it.jump = true;
      return;
    }
    kite(dt, effD, p.state === CODE.stun || p.state === CODE.sleep);
    roam(dt, effD);
  }

  // ── 初音未來：高機動甩蔥游擊型（中距繞圈連擲大蔥、音階衝刺＋高跳閃避、超高速電子音浪掃射）──
  function miku(dt) {
    aimWait -= dt;
    if (me.state === 'sonic') {
      if (visible) { predict(0.06, q); lookAt(q.x, q.y + aimH, q.z, true); }
      else if (clock - lastSeen < 2.0) lookAt(b.x, b.y + 1.0, b.z, false);
      updateStrafe(dt, 0.55);
      move(-uz * strafe * 0.7, ux * strafe * 0.7);
      return;
    }
    if (visible) {
      const sp = def.leek.speed * (me.mikuAmp > 0 ? def.rhythm.projMult : me.mikuRhythm > 0 ? 1.12 : 1);
      const flight = Math.min(0.65, d / sp);
      predict(def.leek.windup + flight, q);
      const dropComp = 0.5 * def.leek.gravity * flight * flight;
      lookAt(q.x, q.y + (headAim ? foe.h * 0.88 : aimH) + dropComp, q.z, true);
    } else if (clock - lastSeen < 2.2) lookAt(b.x, b.y + 1.0, b.z, false);
    else lookTravel();
    if (me.state !== 'normal') { move(-ux, -uz); return; }
    restyle(dt); evadeAge += dt;
    const spent = melee && (sinceCharge < 2.3 || p.state === CODE.stun || p.state === CODE.slamLand || p.state === CODE.sleep);
    const effD = pathDist();
    // 音階衝刺・高跳：遇近戰逼近、雷射鎖定、地面控場或法陣時拉開並高跳
    if (me.cd.secondary <= 0 && me.throwT <= 0) {
      const danger = (visible && melee && d < sk.near ? 2.4 : 0) + (laser && p.charge > 0.45 ? 3.8 : 0) + (bulletT < 0.45 && bulletN >= 2 ? 1.6 : 0) + (evadeT > 0 ? 3.0 : 0);
      if (danger > 0 && rng() < (sk.dashP / Math.max(0.85, ez * 0.8)) * danger * dt) {
        if (dashAway()) { evadeT = 0; planT = 0; return; }
      }
    }
    if (evadeT > 0) {
      evadeT -= dt;
      if (evadeKind === 2 && me.onGround && me.mikuHop > 0) it.jump = true;
    }
    // 超高速電子音浪（E）：中距離露頭、殘血、被控或多人混戰時釋放
    if (visible && me.cd.e <= 0 && me.throwT <= 0 && !shielded() && d < def.sonic.range * 0.82 && d > 2.2 && aimed(1.5, 0.25)) {
      let nearFoes = 0;
      for (const f2 of match.foesOf(me)) if (!f2.dead && Math.hypot(f2.pos.x - me.pos.x, f2.pos.z - me.pos.z) < def.sonic.range * 0.85) nearFoes++;
      const want = (nearFoes >= 2 ? 2.4 : 0) + (foe.hp <= foe.maxHp * 0.5 ? 1.6 : 0.65) + (p.state === CODE.stun || p.state === CODE.sleep ? 2.0 : 0) + (me.mikuAmp > 0 ? 1.4 : 0);
      if (rng() < (sk.sonicP / Math.min(2.0, ez)) * want * dt) { it.ePressed = true; mover.stop(); return; }
    }
    // 甩蔥連射（含隔木門補射）
    if (visible && me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0 && !shielded() && d < 30 && aimed(1.25, 0.08)) {
      it.primary = true;
      aimWait = def.cd.primary * Math.max(0.9, ez * 0.8) + rand(0, sk.aimDelay) * ez * 0.5;
      headAim = rng() < sk.headP;
    } else if (me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0 && behindGate(dt) && aimed(1.6)) {
      it.primary = true;
      aimWait = def.cd.primary + rand(0.08, 0.08 + sk.aimDelay * ez);
    }
    // 游擊走位：中距離繞圈，有高跳 BUFF 時更愛跳躍躲招
    kite(dt, effD, spent);
    const direct = visible && !mover.busy && nav.walkLine(me.pos.x, me.pos.z, me.pos.y, b.x, b.z);
    if (direct) {
      mover.stop(); updateStrafe(dt, me.mikuRhythm > 0 ? 0.5 : 0.72);
      const want = melee ? Math.max(range, 8.5) : range;
      const f = d < want - 1.5 ? -0.9 : d > want + 2.5 ? 0.75 : 0;
      const x = ux * f - uz * strafe * 0.92, z = uz * f + ux * strafe * 0.92, l = Math.hypot(x, z) || 1;
      move(x / l, z / l);
      if (me.onGround && rng() < (me.mikuHop > 0 ? 1.4 : laser ? 0.6 : 0.22) * dt) it.jump = true;
      return;
    }
    roam(dt, effD);
  }

  // ── Bin（世一上）：強勢貼臉單帶型（開轉擋子彈跳斬暈人、背對觸發剛背減傷、混戰/貼臉交太陽升起）──
  function toplaner(dt) {
    aimWait -= dt;
    if (me.state === 'snip') {
      if (visible) lookAt(b.x, b.y + 1.0, b.z, true);
      move(ux * 0.5, uz * 0.5);
      return;
    }
    if (me.state === 'sun') {
      if (visible) lookAt(b.x, b.y + 1.0, b.z, false); else lookTravel();
      move(ux, uz);
      return;
    }
    if (me.state === 'leap') {
      if (visible) lookAt(b.x, b.y + 1.0, b.z, false);
      move(ux, uz);
      return;
    }
    if (me.state === 'spin') {
      if (visible) lookAt(b.x, b.y + 1.0, b.z, true); else lookTravel();
      restyle(dt);
      move(ux - uz * strafe * 0.25, uz + ux * strafe * 0.25);
      const leapDist = def.counter.leapSpeed * def.counter.leapTime;
      if (visible && !me.binLeaped && me.t >= def.counter.leapMinT && d > 2.2 && d < leapDist + 2.2 && !pitAhead(ux, uz, Math.min(d, leapDist)) && rng() < sk.leapP * 3 * dt) {
        it.secondaryPressed = true;
      }
      return;
    }
    if (me.state !== 'normal') { move(ux, uz); return; }
    restyle(dt);
    // 剛背減傷：面對惠惠爆裂魔法讀條，或殘血且開轉冷卻中被遠程鎖定時，刻意背對敵人
    const chantNear = p.state === CODE.chant && foe.def.meteor && foe.castPos && Math.hypot(foe.castPos.x - me.pos.x, foe.castPos.z - me.pos.z) < foe.def.meteor.radius + 1.5;
    const lowRetreat = me.hp < me.maxHp * 0.28 && me.cd.secondary > 0.5 && d > 4.5 && (laser || bulletT < 0.6);
    if ((chantNear || lowRetreat) && rng() < sk.backP) {
      lookAt(me.pos.x - ux * 6, me.pos.y + def.eye, me.pos.z - uz * 6, false);
      if (lowRetreat) move(-ux * 0.8 - uz * strafe * 0.4, -uz * 0.8 + ux * strafe * 0.4);
      else move(-ux * 0.35, -uz * 0.35);
      return;
    }
    if (visible) { predict(d < 3.5 ? 0.14 : Math.max(0.1, (d - 1) / def.speed), q); lookAt(q.x, q.y + 1.0, q.z, true); }
    else if (clock - lastSeen < 2.2) lookAt(b.x, b.y + 1.0, b.z, false); else lookTravel();
    // 掩體擋路：直接敲碎
    const cover = !visible && d < 3 ? world.raycast(me.pos.x, me.pos.y + 1, me.pos.z, ux, 0, uz, 2.6) : null;
    if (cover && cover.brk >= 0) {
      lookAt(cover.x, cover.y, cover.z, false);
      if (me.cd.primary <= 0) it.primary = true;
      move(ux * 0.4, uz * 0.4);
      return;
    }
    // 太陽升起（E）：多人混戰、殘血貼臉收割或距離適合突進時交出
    const sunDash = def.rising.dashSpeed * def.rising.time * 0.85;
    if (visible && me.cd.e <= 0 && !shielded() && d < sunDash + def.rising.radius * 0.7 && !pitAhead(ux, uz, Math.min(d, sunDash))) {
      let nearFoes = 0;
      for (const f2 of match.foesOf(me)) if (!f2.dead && Math.hypot(f2.pos.x - me.pos.x, f2.pos.z - me.pos.z) < sunDash + def.rising.radius) nearFoes++;
      const want = (nearFoes >= 2 ? 4 : 0) + (d < 6.5 ? 1.4 : 0.6) + (foe.hp < foe.maxHp * 0.45 ? 1.5 : 0);
      if (rng() < (sk.sunP / Math.min(2.2, ez)) * want * dt) { it.ePressed = true; mover.stop(); return; }
    }
    // 反擊風暴（右鍵/Shift）：偵測到遠程開火、大狙雷射鎖定或中距逼近射手時開啟
    if (me.cd.secondary <= 0 && me.throwT <= 0) {
      const shooter = foe.def.pistol || foe.def.ak || foe.def.token;
      const want = (laser && p.charge > 0.3 ? 6 : 0) + (bulletT < 0.55 || heardShot < 0.45 ? 2.6 : 0) + (visible && shooter && d > 3.2 && d < 12 ? 1.4 : 0);
      if (want > 0 && rng() < (sk.spinP / Math.max(0.9, ez * 0.8)) * want * dt) { it.secondaryPressed = true; return; }
    }
    // 二刀流普攻
    const isSnip = me.binStep % 2 === 1, spec = isSnip ? def.snip : def.lamp;
    const reach = (isSnip ? spec.finalRange : spec.range) + foe.r;
    if (visible && d < reach && me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0 && Math.abs(b.y - me.pos.y) < 1.6 && aimed(3, 0.3)) {
      it.primary = true;
      aimWait = spec.every * (me.sun > 0 ? def.rising.buffAtk : 1) + rand(0, sk.aimDelay) * ez * 0.5;
    }
    updateStrafe(dt, 0.65);
    if (visible && nav.walkLine(me.pos.x, me.pos.z, me.pos.y, b.x, b.z)) {
      mover.stop();
      const s = laser || bulletT < 0.6 ? 0.72 : d > 5.5 ? 0.35 : 0.55;
      if (d > 2.0) move(ux - uz * strafe * s, uz + ux * strafe * s);
      else move(-uz * strafe * 0.85 + ux * 0.15, ux * strafe * 0.85 + uz * 0.15);
      if (me.onGround && rng() < (laser || bulletT < 0.6 ? 0.45 : 0.12) * dt) it.jump = true;
    } else {
      mover.goTo(b.x, b.z, b.y, d > 12 ? 1.1 : 0.6);
      follow(dt);
    }
  }

  // ── TheShy：幾乎不後退，丟矛壓血、抓到甜區距離就砸；半血或混戰開大硬換 ──
  let lurkT = 0, ambush = 0;
  function lancer(dt) {
    aimWait -= dt; evadeAge += dt;
    const S = def.darkin, k = me.god > 0 ? def.god.reach : 1, dash = S.lunge * (S.at - S.from), far = S.range * k + dash, sweet = S.sweet * k;      // 出手到落劍之間會往前滑
    const caster = p.state === CODE.chant || p.state === CODE.gesture || p.state === CODE.shrine || p.state === CODE.tide || p.state === CODE.wall || p.state === CODE.finale || (p.scoped && p.charge > 0.3);
    const smash = visible && me.cd.secondary <= 0.35 && d < far + 4;
    if (visible) { predict(smash && d < far + 1 ? S.at : def.spear.windup + d / def.spear.speed, q); lookAt(q.x, q.y + (smash && d < far ? 1.0 : aimH), q.z, true); }
    else if (clock - lastSeen < 2.2) lookAt(b.x, b.y + 1.0, b.z, false); else lookTravel();
    if (me.state !== 'normal') { move(ux, uz); return; }
    restyle(dt);
    const cover = !visible && d < 3 ? world.raycast(me.pos.x, me.pos.y + 1, me.pos.z, ux, 0, uz, 2.6) : null;
    if (cover && cover.brk >= 0) { lookAt(cover.x, cover.y, cover.z, false); if (me.cd.secondary <= 0) it.secondaryPressed = true; else if (me.cd.primary <= 0) it.primary = true; move(ux * 0.4, uz * 0.4); return; }
    // 天神下凡：半血硬換、多人混戰，或剛砸完想立刻再砸一次
    if (visible && me.cd.e <= 0 && me.throwT <= 0 && !shielded() && d < 9) {
      let n = 0; for (const t of match.foesOf(me)) if (!t.dead && Math.hypot(t.pos.x - me.pos.x, t.pos.z - me.pos.z) < 9) n++;
      const want = (me.hp < me.maxHp * 0.55 ? 2.4 : 0) + (n > 1 ? 2.4 : 0) + (foe.hp < foe.maxHp * 0.5 ? 0.9 : 0) + (me.cd.secondary > 2.5 && d < 5 ? (p.state === CODE.stun ? 7 : 1.2) : 0) + (melee && d < 4.5 ? 0.9 : 0) + 0.06;
      if (rng() < (sk.godP / Math.min(2.2, ez)) * want * dt) { it.ePressed = true; return; }
    }
    // 暗裔利刃：最想用劍尖打到；看到讀條就算不在甜區也先砸
    if (visible && me.cd.secondary <= 0 && me.throwT <= 0 && !shielded() && Math.abs(b.y - me.pos.y) < 1.5) {
      const l = Math.hypot(q.x - me.pos.x, q.z - me.pos.z), tip = l > sweet + 0.1 && l < far + foe.r - 0.25, hug = l <= sweet + 0.1;
      if ((tip || hug) && aimed(2.2, 0.35) && !pitAhead(ux, uz, dash + 0.7) && rng() < (sk.smiteP / Math.min(2.2, ez)) * ((tip ? 1 : melee ? 0.9 : 0.35) + (caster ? 2 : 0) + (me.god > 0 ? 2 : 0)) * dt) { it.secondaryPressed = true; mover.stop(); return; }
    }
    if (visible && me.cd.primary <= 0 && me.throwT <= 0 && aimWait <= 0 && !shielded() && d < def.spear.speed * def.spear.life && aimed(d < 4 ? 1.6 : 1.15, d < 4 ? 0.25 : 0.06)) { it.primary = true; aimWait = def.cd.primary * 0.6 + rand(0, 1) * sk.aimDelay * ez; }
    if (evadeT > 0) {
      evadeT -= dt; if (evadeKind === 2 && me.onGround && evadeAge > 0.3 - Math.min(0.2, sk.react * 0.5)) it.jump = true;
      const c = evadeKind === 4 && foe.castPos && (p.state === CODE.soar || p.state === CODE.plunge) ? foe.castPos : null;
      if (c) { const x = me.pos.x - c.x, z = me.pos.z - c.z, l = Math.hypot(x, z) || 1; mover.stop(); move(x / l, z / l); return; }
      strafe = (me.pos.x - p.x) * -uz + (me.pos.z - p.z) * ux >= 0 ? 1 : -1; mover.stop(); move(ux * 0.25 - uz * strafe, uz * 0.25 + ux * strafe); return;      // 往旁邊閃，不往後退
    }
    updateStrafe(dt, 0.6);
    if (visible && nav.walkLine(me.pos.x, me.pos.z, me.pos.y, b.x, b.z)) {
      mover.stop();
      // 劍好了就維持在劍尖距離，否則保持丟矛的中距離；前進永遠是第一選擇
      const hold = me.cd.secondary < 0.8 || me.god > 0 ? sweet + 1.2 : melee && me.hp < me.maxHp * 0.5 ? sk.range + 1.5 : sk.range, s = laser || bulletT < 0.6 ? 0.8 : 0.5;
      if (d > hold) move(ux - uz * strafe * s, uz + ux * strafe * s); else if (d > hold - 1.6 || me.god > 0) move(ux * 0.45 - uz * strafe * 0.9, uz * 0.45 + ux * strafe * 0.9); else move(-ux * 0.2 - uz * strafe, -uz * 0.2 + ux * strafe);
      if (me.onGround && rng() < (laser || bulletT < 0.6 ? 0.5 : 0.12) * dt) it.jump = true;
    } else {
      // 隔著石台互相追著繞圈時誰都看不到誰：停一下，等對方自己轉出來
      lurkT = !visible && d < 8 ? lurkT + dt : 0; ambush -= dt;
      if (lurkT > 1.6) { lurkT = 0; ambush = rand(0.9, 2.2); }
      if (ambush > 0) { mover.stop(); move(0, 0); } else { mover.goTo(b.x, b.z, b.y, d > 12 ? 1.1 : 0.6); follow(dt); }
    }
  }

  // ── 牢大：邊跳邊投消耗，貼臉或看到讀條就交肘擊，對手殘血或多人扎堆時升空墜擊 ──
  let fadeOn = false, fadeT = 0;
  function hooper(dt) {
    if (me.state === 'soar' || me.state === 'plunge') { predict(0.3, q); lookAt(q.x, q.y, q.z, false); return; }
    if (visible) { predict(def.ball.windup + d / (def.ball.speed * (me.onGround ? 1 : def.ball.airSpeed)), q); lookAt(q.x, q.y + aimH, q.z, true); }
    else if (clock - lastSeen < 2.2) lookAt(b.x, b.y + 1.0, b.z, false); else lookTravel();
    if (me.state !== 'normal') { move(-ux, -uz); return; }
    restyle(dt); evadeAge += dt; aimWait -= dt; fadeT -= dt;
    const spent = melee && (sinceCharge < 2.3 || p.state === CODE.stun || p.state === CODE.slamLand), effD = pathDist(), E = def.elbow, reach = E.speed * E.time + E.range, fx = Math.sin(yaw), fz = Math.cos(yaw);
    const caster = p.state === CODE.chant || p.state === CODE.gesture || p.state === CODE.shrine || p.state === CODE.tide || p.state === CODE.wall || p.state === CODE.finale || (p.scoped && p.charge > 0.3);
    // 神肘：剋讀條與貼臉；沒人看著又缺血時，拿來喝一口冰紅茶
    if (me.cd.secondary <= 0) {
      if (visible && !shielded() && d < reach + foe.r - 0.4 && Math.abs(b.y - me.pos.y) < 1.2 && aimed(2.4, 0.1) && !pitAhead(fx, fz, Math.min(reach, d) + 0.6)) {
        const want = (caster ? 8 : 0) + (d < 3 ? 1.6 : 0.25) + (me.hp < me.maxHp - E.heal ? 0.4 : 0);
        if (rng() < (sk.elbowP / Math.min(2.5, ez)) * want * dt) { it.secondaryPressed = true; mover.stop(); return; }
      } else if (!visible && d > 12 && me.hp < me.maxHp * 0.7 && me.onGround && !mover.busy && rng() < sk.respond * dt && nav.run(me.pos.x, me.pos.z, me.pos.y, fx, fz, reach + 0.5, hit) >= reach) { it.secondaryPressed = true; return; }
    }
    // 制空權墜擊：收割殘血、砸多人，或打斷蓄力
    if (me.cd.e <= 0 && me.throwT <= 0 && visible && !shielded() && d < def.air.reach && world.clear(me.pos.x, me.pos.y + 1, me.pos.z, me.pos.x, me.pos.y + 6, me.pos.z)) {
      let n = 0; for (const t of match.foesOf(me)) if (!t.dead && t.safe <= 0 && !match.hidden(me, t) && Math.hypot(t.pos.x - b.x, t.pos.z - b.z) < def.air.radius) n++;
      const want = 0.2 + (foe.hp < 42 ? 3 : foe.hp < foe.maxHp * 0.5 ? 1 : 0) + (n > 1 ? 4 : 0) + (caster ? 1.5 : 0) + (p.state === CODE.stun ? 2.5 : 0) + (d < 3 && melee ? 0.8 : 0);
      if (rng() < (sk.dunkP / Math.min(2.5, ez)) * want * dt) { it.ePressed = true; mover.stop(); return; }
    }
    if (evadeT > 0) { evadeT -= dt; if (evadeKind === 2 && me.onGround && evadeAge > 0.3 - Math.min(0.2, sk.react * 0.5)) it.jump = true; }
    // 後仰跳投：冷卻快好時先起跳，接近最高點出手
    if (visible && me.throwT <= 0 && aimWait <= 0 && !shielded() && d < 22) {
      if (me.onGround && me.cd.primary <= 0.22 && fadeT <= 0) { fadeT = 0.6; fadeOn = rng() < sk.jumpP; if (fadeOn) it.jump = true; }
      if (me.cd.primary <= 0 && (!fadeOn || !me.onGround ? !fadeOn || me.vel.y < 5 : fadeT <= 0.3) && aimed(1.3, 0.08)) { it.primary = true; fadeOn = false; aimWait = def.cd.primary * 0.7 + rand(0, 1) * sk.aimDelay * ez; }
    }
    if (evadeT > 0 && evadeKind !== 3) {
      const c = evadeKind === 4 && (p.state === CODE.soar || p.state === CODE.plunge) && foe.castPos, x = c ? me.pos.x - c.x : -ux, z = c ? me.pos.z - c.z : -uz, l = Math.hypot(x, z) || 1;
      strafe = (me.pos.x - p.x) * -uz + (me.pos.z - p.z) * ux >= 0 ? 1 : -1; mover.stop(); move(x / l * 0.7 - uz * strafe * 0.6, z / l * 0.7 + ux * strafe * 0.6); return;
    }
    kite(dt, effD, spent);
    roam(dt, effD);
  }

  // 用距離場挑選下一個落腳點
  function plan(dt) {
    planT -= dt;
    // 先算對手走到各處要多久，再算自己；分散在多個步驟
    if (foeField.active) { if (foeField.run(380)) { const s = nav.nearest(me.pos.x, me.pos.z, me.pos.y); if (s >= 0) field.begin(s, -1, fieldOpts); } return; }
    if (field.active) { if (field.run(380)) pickSpot(); return; }
    if (planT > 0 && (mover.has || (planT > 0.9 && kiteT <= 0))) return;
    if (mover.busy) return;
    const s = nav.nearest(me.pos.x, me.pos.z, me.pos.y);
    if (s < 0) return;
    const hunting = !visible && clock - lastSeen > 3.5;
    fieldOpts.avoidX = b.x; fieldOpts.avoidZ = b.z; fieldOpts.avoidR = 7;
    fieldOpts.avoidW = hunting ? 1.5 : 5;
    fieldOpts.doorCost[0] = hunting ? Math.min(opts.doorCost[0], 3) : opts.doorCost[0];
    fieldOpts.doorCost[1] = hunting ? Math.min(opts.doorCost[1], 3) : opts.doorCost[1];
    fieldOpts.edgeW = sk.edgeFear;
    planT = rand(1.4, 2.6); foeField.begin(nav.nearest(b.x, b.z, b.y), -1, foeOpts);
  }
  function pickSpot() {
    const hunting = !visible && clock - lastSeen > 3.5;
    const row = nav.visRow(nav.coarse[Math.max(0, nav.nearest(b.x, b.z, b.y))]), danger = !hunting && (kiteT > 0 || d < flee + 1);
    const wantHide = !hunting && (hide || me.reload > 0.6 && (me.weapon === 'ak' || me.weapon === 'deagle') || me.slow > 0.3 || (isSniper && me.cd.e <= 0 && !me.buff && d > 7));
    const minF = hunting || range < 8 ? 4 : 6, maxT = hunting ? 14 : 6;
    let best = -1, bs = -1e9;
    for (let k = 0; k < nav.rep.length + nav.spots.length; k++) {
      const sp = nav.spots[k - nav.rep.length], i = sp ? sp.i : nav.rep[k], c = i < 0 ? -1 : nav.coarse[i];
      if (i < 0 || !field.reached(i)) continue;
      const t = field.g[i] / def.speed, f = Math.hypot(nav.X[i] - b.x, nav.Z[i] - b.z), e = nav.edge[i];
      if (f < minF || t > maxT) continue;
      const lead = clamp((foeField.reached(i) ? foeField.g[i] : f) / foe.def.speed - t, -1, 4);   // 比對手早到幾秒
      let s = rng() * 1.3 - Math.abs(f - range) * (range < 8 ? 0.4 : 0.16) - t * (danger ? 0.55 : hunting ? 0.3 : 0.75) + (nav.y[i] - b.y) * 0.5;
      s += hunting ? (row[c] ? 5.0 : -1.5) : (row[c] ? (wantHide ? -1.2 : 2.4) : (wantHide ? 1.5 : 0));
      if (e < 6.5) s -= (6.5 - e) * sk.edgeFear;
      if (sp) s += sp.w; if (nav.spots.length) s -= nav.danger(i);
      s += lead * (danger ? 1.1 : 0.55);
      if (danger) {         // 逃離：離對手遠、而且不是迎面跑過去
        s += Math.min(f, 18) * 0.15;
        s -= clamp(((nav.X[i] - me.pos.x) * ux + (nav.Z[i] - me.pos.z) * uz) / Math.max(1, f), -0.5, 1) * 1.5;
      }
      if (s > bs) { bs = s; best = i; }
    }
    hide = false;
    if (hunting && (best < 0 || !row[nav.coarse[best]])) {
      mover.goTo(b.x, b.z, b.y, 1.0);
      return;
    }
    if (best >= 0) mover.take(field, best);
  }

  // 選安全的瞬移方向：不掉落、不撞牆
  function dashAway() {
    const a0 = sideOnly ? yaw + Math.PI / 2 : rng() * 0.39, turn = sideOnly ? Math.PI : 0.3927, reach = dashLen + 1, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    let best = -1e9, bx = 0, bz = 0;
    for (let i = 0; i < (sideOnly ? 2 : 16); i++) {
      const a = a0 + i * turn, x = Math.sin(a), z = Math.cos(a), free = nav.run(me.pos.x, me.pos.z, me.pos.y, x, z, reach, hit);
      if ((hit.void && free < reach) || free < Math.min(3, reach * 0.6)) continue;
      const l = Math.min(dashLen, free - 0.4), ex = me.pos.x + x * l, ez = me.pos.z + z * l, e = nav.edgeAt(ex, ez);
      if (e < (free < reach ? 2.4 : 1.2)) continue;             // 撞牆會沿牆滑行，靠邊時不冒險
      if (hasVeil && Math.min(world.bounds.maxX - Math.abs(ex), world.bounds.maxZ - Math.abs(ez)) < me.r + 0.4) continue;
      let s = Math.min(e, 7) * sk.edgeFear * 0.7 + rng() * 0.5 + l * 0.12;
      if (evadeKind === 1) s += Math.abs(x * fz - z * fx) * 2.2 + (x * -ux + z * -uz) * 0.5;
      else s += (x * -ux + z * -uz) * 1.7 + Math.hypot(ex - b.x, ez - b.z) * 0.1;
      if (s > best) { best = s; bx = x; bz = z; }
    }
    if (best < -1e8) return false;
    it.shiftPressed = true; move(bx, bz); lockMove = true; mover.stop(); return true;
  }

  // ── 召喚峽谷：找躲進草叢的人、撿蜜果、躲草叢；東京巨蛋：利用升降台脫身或空戰轉移 ──
  const rift = world.layout.brushes ? world.layout : null, dome = world.layout.pads?.length ? world.layout : null, mid = q => ({ x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2, y: q.y });
  // 對手剛消失：從最後看到的位置，由近到遠排出要搜的草叢（不看真正的位置）
  function lostBrush() { probe = rift.brushes.map(mid).sort((m, n) => Math.hypot(m.x - b.x, m.z - b.z) - Math.hypot(n.x - b.x, n.z - b.z)); probeN = 0; probeShot = rng() < sk.respond; scoping = false; }
  function search(dt) {
    if (me.scoped) it.cancel = true;
    const g = probe[probeN % probe.length], l = Math.hypot(g.x - me.pos.x, g.z - me.pos.z);
    b.x = g.x; b.z = g.z; b.y = g.y; lookAt(g.x, g.y + 0.9, g.z, false);
    if (l < 1.1) probeN++;
    // 先朝那叢草試探幾發
    if (probeShot && clock - lastSeen < 2.4 && l < 13 && (def.ak || def.bolt || def.mbolt || def.slash || def.note || def.token || def.leek) && me.throwT <= 0 && Math.abs(wrap(wantYaw - yaw)) < 0.06 && world.clear(me.pos.x, me.pos.y + def.eye, me.pos.z, g.x, g.y + 0.9, g.z)) { it.primary = true; move(-uz * strafe * 0.5, ux * strafe * 0.5); return; }
    mover.goTo(g.x, g.z, g.y, 0.8); follow(dt); if (!mover.has && l > 1) move((g.x - me.pos.x) / l, (g.z - me.pos.z) / l);
  }
  function runErrand(dt) {
    const e = errand; errandT -= dt;
    const l = Math.hypot(e.x - me.pos.x, e.z - me.pos.z), gone = e.pad != null ? (!match.pads[e.pad] || match.pads[e.pad].t > 0 || !me.onGround) : e.ball ? !match.balls.some(q => q.id === e.ball) : e.plant ? e.plant.t > 0 : false;
    if (errandT <= 0 || gone || me.state !== 'normal' || (e.hide && visible && d < 5) || (!e.hide && e.pad == null && visible && d < 2.4)) { errand = null; errandCD = gone ? 0 : rand(2.5, 5); mover.stop(); return false; }
    if (visible) lookAt(b.x, b.y + aimH, b.z, true); else if (e.hide && l < 1) lookAt(b.x, b.y + 1, b.z, false); else lookTravel();
    if (visible && (def.ak || def.bolt || def.mbolt || def.note || def.token || def.leek) && !e.hide && me.cd.primary <= 0 && me.throwT <= 0 && aimed(1.6)) it.primary = true;
    if (e.plant && l < 1.5) it.fPressed = true;
    if (l > (e.hide ? 0.6 : 0.2)) { mover.goTo(e.x, e.z, e.y, 0.9); follow(dt); if (!mover.has) move((e.x - me.pos.x) / l, (e.z - me.pos.z) / l); }
    return true;
  }
  function domeSense(dt) {
    if ((errandCD -= dt) > 0 || errand || me.state !== 'normal' || me.scoped || scoping || !me.onGround) return;
    errandCD = 0.45;
    let best = null, bd = 5.2;
    for (const pad of match.pads || []) {
      if (pad.t > 0 || Math.abs(pad.y - me.pos.y) >= 0.6) continue;
      const dist = Math.hypot(pad.x - me.pos.x, pad.z - me.pos.z);
      if (dist < bd) { bd = dist; best = pad; }
    }
    if (!best) return;
    const lowEsc = me.hp / me.maxHp < 0.45 && visible && d < 5.5;
    const aoeThreat = visible && (p.state === CODE.chant || p.state === CODE.wall || p.state === CODE.slamFall || p.state === CODE.log);
    const agileHop = d > 7 && rng() < sk.respond * 0.14;
    if (lowEsc || aoeThreat || agileHop) {
      errand = { x: best.x, y: best.y, z: best.z, pad: best.id };
      errandT = 2.4;
      mover.stop();
    }
  }
  function riftSense(dt) {
    if ((errandCD -= dt) > 0 || errand || me.state !== 'normal' || me.scoped || scoping || !me.onGround) return;
    errandCD = 0.4;
    // 被近身時踩著爆裂球果脫身
    const c = match.plants.find(q => q.kind === 'cone' && q.t <= 0 && Math.hypot(q.x - me.pos.x, q.z - me.pos.z) < 1.9);
    if (c && visible && melee && !isFrog && !isIron && d < 3.2 && rng() < sk.respond * 0.6) { it.fPressed = true; return; }
    const k = me.hp / me.maxHp; if (k > 0.55) return;
    let best = null, bs = visible ? 9 : 24;
    for (const q of [...match.balls.map(q => ({ x: q.x, y: q.y, z: q.z, ball: q.id })), ...match.plants.filter(q => q.kind === 'fruit' && q.t <= 0).map(q => ({ x: q.x, y: q.y, z: q.z, plant: q }))]) { const s = Math.hypot(q.x - me.pos.x, q.z - me.pos.z) - (q.ball ? 2 : 0); if (s < bs && !(visible && Math.hypot(q.x - b.x, q.z - b.z) < 2.5)) { bs = s; best = q; } }
    if (best && rng() < 0.35 + sk.respond * 0.6) { errand = best; errandT = 6; mover.stop(); return; }
    if (k < 0.35 && !visible && clock - lastSeen < 5 && rng() < sk.respond * 0.3) {
      let g = null, gs = 9; for (const q of rift.brushes.map(mid)) { const s = Math.hypot(q.x - me.pos.x, q.z - me.pos.z); if (s < gs && Math.hypot(q.x - b.x, q.z - b.z) > 4) { gs = s; g = q; } }
      if (g) { errand = { ...g, hide: true }; errandT = rand(3, 5.5); mover.stop(); }
    }
  }

  // ── 安全層：不走出邊緣、被擊飛後自救 ──
  // 新宿：別貼到會扣血的結界
  function keepOff() {
    const B = world.bounds, g = 0.75 + me.r, x = me.pos.x + me.vel.x * 0.1, z = me.pos.z + me.vel.z * 0.1;
    if (x > B.maxX - g) mvx = Math.min(mvx, x > B.maxX - g + 0.4 ? -0.6 : 0); else if (x < B.minX + g) mvx = Math.max(mvx, x < B.minX + g - 0.4 ? 0.6 : 0);
    if (z > B.maxZ - g) mvz = Math.min(mvz, z > B.maxZ - g + 0.4 ? -0.6 : 0); else if (z < B.minZ + g) mvz = Math.max(mvz, z < B.minZ + g - 0.4 ? 0.6 : 0);
  }
  function guard() {
    if (hasVeil && me.onGround) keepOff();
    const P = me.pos, V = me.vel, free = me.state === 'normal' || me.state === 'gesture';
    if (me.onGround) {
      wasAir = false;
      const e = nav.edgeAt(P.x + V.x * 0.12 + mvx * 0.5, P.z + V.z * 0.12 + mvz * 0.5);
      if (e < 0.9) {
        nav.inward(P.x, P.z, v2);
        const out = -(mvx * v2.x + mvz * v2.z);
        if (out > 0) { mvx += v2.x * out; mvz += v2.z * out; }
        if (e < 0.5) { mvx += v2.x * 0.9; mvz += v2.z * 0.9; }
      }
      if (it.jump && !mover.linking && nav.edgeAt(P.x + V.x * 0.8, P.z + V.z * 0.8) < 1) it.jump = false;
      return;
    }
    const y = Math.max(0, P.y), fall = (V.y + Math.sqrt(Math.max(0, V.y * V.y + 2 * GRAVITY * y))) / GRAVITY, e = nav.edgeAt(P.x + V.x * fall, P.z + V.z * fall);
    if (!wasAir) { wasAir = true; saveRoll = hurtT > 2 || rng() < sk.recover; }
    if (e > 0.6 && P.y > -0.1) return;
    nav.inward(P.x, P.z, v2);
    mvx = v2.x; mvz = v2.z;
    if (!free || hurtT < sk.react * 1.2 || !saveRoll) return;
    const here = nav.edgeAt(P.x, P.z), a = Math.hypot(V.x, V.z) > def.speed * 1.15 ? 8 : 20, can = 0.5 * a * fall * fall;
    if (e > 0.1 - can && P.y > 0) return;                       // 空中轉向就回得來
    if (isFrog) { if (me.cd.secondary <= 0 && here < 1.5 && V.y < 3) it.secondaryPressed = true; }
    else if (isIron) {      // 先轉向場內，再用突進飛回來
      lookAt(P.x + v2.x * 5, P.y + def.eye, P.z + v2.z * 5, false);
      if (Math.abs(wrap(Math.atan2(v2.x, v2.z) - yaw)) < 0.5 && here > -6.2) { if (me.cd.e <= 0) it.ePressed = true; else if (me.cd.secondary <= 0) it.shiftPressed = true; }
    }
    else if (isBin) {      // 先轉向場內，再用太陽升起或跳斬回場
      lookAt(P.x + v2.x * 5, P.y + def.eye, P.z + v2.z * 5, false);
      if (Math.abs(wrap(Math.atan2(v2.x, v2.z) - yaw)) < 0.5 && here > -6.2) { if (me.cd.e <= 0) it.ePressed = true; else if (me.cd.secondary <= 0) it.secondaryPressed = true; }
    }
    else if (isShy) {      // 靠跳躍與突進重砸回場
      lookAt(P.x + v2.x * 5, P.y + def.eye, P.z + v2.z * 5, false);
      if (me.cd.secondary <= 0 && here > -4 && Math.abs(wrap(Math.atan2(v2.x, v2.z) - yaw)) < 0.5) it.shiftPressed = true;
    }
    else if (isLao) {      // 升空會自動挑有地面的落點；沒有就先轉向場內再用肘擊衝回來
      lookAt(P.x + v2.x * 5, P.y + def.eye - 4, P.z + v2.z * 5, false);
      if (me.cd.e <= 0 && here > -8) it.ePressed = true; else if (me.cd.secondary <= 0 && here > -4 && Math.abs(wrap(Math.atan2(v2.x, v2.z) - yaw)) < 0.5) it.shiftPressed = true;
    }
    else if (isWarden) it.jump = V.y < 0;      // 展翼滑翔回場內
    else if (!isSinger && me.cd.secondary <= 0 && here > -6.2) { it.shiftPressed = true; }
  }

  function unstick(dt) {
    if (freeT > 0) { freeT -= dt; mvx = freeX; mvz = freeZ; if (freeT < 0.25 && me.onGround) it.jump = true; return; }
    stuckT += dt;
    if (me.state === 'normal' && !scoping && Math.hypot(mvx, mvz) > 0.5) stuckWant += dt;
    if (stuckT < 0.6) return;
    if (stuckWant > 0.5 && Math.hypot(me.pos.x - stuckX, me.pos.z - stuckZ) < 0.28 && !mover.crossing) {
      let best = -1; const a0 = rng() * 6.28;
      for (let i = 0; i < 8; i++) { const a = a0 + i * 0.785, l = nav.run(me.pos.x, me.pos.z, me.pos.y, Math.sin(a), Math.cos(a), 2.5, hit) * (hit.void ? 0.2 : 1) + rng(); if (l > best) { best = l; freeX = Math.sin(a); freeZ = Math.cos(a); } }
      freeT = 0.4; mover.replan(); planT = 0;
    }
    stuckT = stuckWant = 0; stuckX = me.pos.x; stuckZ = me.pos.z;
  }

  function act(dt) {
      it.jump = it.primary = it.primaryPressed = it.primaryReleased = it.cancel = it.secondary = it.secondaryPressed = it.shiftPressed = it.ePressed = it.fPressed = it.gPressed = it.rPressed = it.swapPressed = false;
      it.mx = it.my = 0; mvx = mvz = 0; lockMove = false;
      if (crowd && !me.dead && !match.over) retarget(dt);
      if (me.dead || foe.dead || match.over) { it.yaw = me.yaw; it.pitch = me.pitch; return it; }
      if (world.boxes.length !== coverN) loadNav();
      sense(dt);
      if (match.frozen) lookAt(foe.pos.x, foe.pos.y + 1, foe.pos.z, false);
      else {
        tick = (tick + 1) % 5;
        if (rift) riftSense(dt);
        if (dome) domeSense(dt);
        if (errand && runErrand(dt)) { /* 撿補品或躲草叢 */ } else if (hid && clock - lastSeen > 0.35 && me.state === 'normal' && me.onGround) search(dt);
        else if (isFrog) frog(dt); else if (isSniper) sniper(dt); else if (isBrawler) fighter(dt); else if (isMage) mage(dt); else if (isSlasher) slasher(dt); else if (isRusher) rusher(dt); else if (isArcane) arcane(dt); else if (isIron) bruiser(dt); else if (isSinger) singer(dt); else if (isWarden) warden(dt); else if (isUika) uika(dt); else if (isBin) toplaner(dt); else if (isMiku) miku(dt); else if (isLao) hooper(dt); else if (isShy) lancer(dt); else rifle(dt);
        if (dodgeT > 0 && !lockMove && !mover.busy && me.state === 'normal') { mvx = dodgeX; mvz = dodgeZ; }
        if (avertT > 0 && me.state !== 'charge') lookAt(avertX, me.pos.y + def.eye, avertZ, false);
        if (!lockMove) { unstick(dt); guard(); }
      }
      turnHead(dt);
      if (!isFrog) { it.primaryPressed = it.primary && !wasHeld; it.primaryReleased = wasHeld && !it.primary; wasHeld = it.primary; }
      const l = Math.hypot(mvx, mvz), k = l > 1 ? 1 / l : 1, s = Math.sin(yaw), c = Math.cos(yaw);
      it.my = (mvx * s + mvz * c) * k; it.mx = (mvz * s - mvx * c) * k;
      it.yaw = yaw; it.pitch = pitch;
      return it;
  }
  return {
    // 被沉默時右鍵技能與 E 用不了：思考期間當成還在冷卻，才不會一直白按、忘了走位和普攻
    think(dt) {
      if (!(me.mute > 0)) return act(dt);
      const { secondary, e } = me.cd; me.cd.secondary = Math.max(secondary, me.mute + 0.1); me.cd.e = Math.max(e, me.mute + 0.1);
      try { return act(dt); } finally { me.cd.secondary = secondary; me.cd.e = e; }
    },
  };
}
