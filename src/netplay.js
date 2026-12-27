// 線上對戰的封包：房主把戰況壓成快照，客方驗證後還原並插值。純資料處理，不碰畫面
import { DEFS, emptyIntent } from './sim.js';
import { inBrush } from './sim/rift.js';

const r3 = v => Math.round(v * 1000) / 1000, isNum = v => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const STATES = ['normal', 'charge', 'slamUp', 'slamFall', 'slamLand', 'dash', 'gesture', 'stun', 'dead', 'slap', 'tide', 'wall', 'cleave', 'shrine', 'slide', 'chant', 'collapse', 'guard', 'ram', 'quake', 'haul', 'roar', 'finale', 'charm', 'refuse', 'think', 'log', 'sleep', 'spin', 'leap', 'sun', 'snip', 'pound', 'elbow', 'soar', 'plunge', 'crash', 'darkin', 'descend', 'sonic'];
const NUMS = ['hp', 't', 'charge', 'buff', 'fireBuf', 'stun', 'air', 'ammo', 'reload', 'swapT', 'busy', 'throwT', 'blind', 'blindMax', 'slapCd', 'shield', 'ghost', 'slow', 'steady', 'still', 'heat', 'sinceShot', 'sincePunch', 'sinceHurt', 'chain', 'chainT', 'dealt', 'kills', 'lives', 'safe', 'frenzy', 'ramp', 'rampT', 'collapseT', 'chantMax', 'step', 'rage', 'reveal', 'encore', 'aegis', 'ward', 'charmBy', 'mute', 'burst', 'ctx', 'soaked', 'pace', 'paceT', 'dust', 'sleep', 'uSlide', 'uBoost', 'binHits', 'sun', 'blindGold', 'respawnT', 'haste', 'tea', 'stride', 'press', 'god', 'grow', 'chill', 'mikuBeat', 'mikuRhythm', 'mikuAmp', 'mikuHop'];
const FLAGS = ['onGround', 'dead', 'scoped', 'falling', 'gone', 'gliding'];
const CDS = ['primary', 'secondary', 'e', 'g', 'p'];
const weaponsOf = f => f.id === 'kangshen' ? ['sniper', 'pistol'] : f.id === 'niko' ? ['ak', 'deagle'] : f.id === 'donk' ? ['ak'] : [null];

// ── 輸入（客方 → 房主）──
const EDGE = ['primaryPressed', 'primaryReleased', 'secondaryPressed', 'shiftPressed', 'ePressed', 'fPressed', 'gPressed', 'rPressed', 'swapPressed'];
const HOLD2 = 4 << EDGE.length;      // 次要鍵按住中
export const newInput = () => ({ ...emptyIntent(), fresh: false, live: false });      // live：收到過對手的輸入
// 把一格的操作併進待送的封包；按下、放開這類瞬間動作不會因為降低傳送頻率而漏掉
export function mergeInput(out, it) {
  out.mx = it.mx; out.my = it.my; out.yaw = it.yaw; out.pitch = it.pitch; out.primary = it.primary; out.secondary = it.secondary; out.jump = out.jump || it.jump;
  for (const k of EDGE) if (it[k]) { out[k] = true; out.fresh = true; }
  if (it.slot) { out.slot = it.slot; out.fresh = true; }
}
export function packInput(i) { let bits = (i.jump ? 1 : 0) | (i.primary ? 2 : 0); EDGE.forEach((k, n) => { if (i[k]) bits |= 4 << n; }); if (i.secondary) bits |= HOLD2; return [r3(i.mx), r3(i.my), r3(i.yaw), r3(i.pitch), bits, i.slot | 0]; }
export function readInput(v, into) {
  if (!Array.isArray(v) || v.length !== 6 || !v.every(isNum)) return false;
  let [mx, my, yaw, pitch, bits, slot] = v; const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
  into.live = true; into.mx = mx; into.my = my; into.yaw = wrap(yaw); into.pitch = clamp(pitch, -1.5, 1.5); into.primary = !!(bits & 2); into.secondary = !!(bits & HOLD2);
  into.jump = into.jump || !!(bits & 1); into.held = !!(bits & 1);
  EDGE.forEach((k, n) => { if (bits & (4 << n)) into[k] = true; });
  if (Number.isInteger(slot) && slot >= 1 && slot <= 4) into.slot = slot;
  return true;
}
// 房主每一格取用一次，用完清掉瞬間動作
export function takeInput(q, f, it) {
  for (const k in it) it[k] = q[k];
  it.cancel = f.scoped && !it.primary && !it.primaryReleased && f.fireBuf <= 0;
  for (const k of EDGE) q[k] = false; q.slot = 0; q.jump = !!q.held;
}

// ── 快照（房主 → 客方）──
const xyz = p => [r3(p.x), r3(p.y), r3(p.z)];
export function packState(m, now) {
  const gone = new Set(m.world.layout.boxes.map(b => b.brk).filter(b => b >= 0)); for (const b of m.world.boxes) gone.delete(b.brk);
  return {
    t: 's', k: Math.round(now), tm: r3(m.time),
    f: m.fighters.map(f => [...xyz(f.pos), ...xyz(f.vel), r3(f.yaw), r3(f.pitch), STATES.indexOf(f.state), FLAGS.reduce((b, k, i) => b | (f[k] ? 1 << i : 0), 0), Math.max(0, weaponsOf(f).indexOf(f.weapon)), ...CDS.map(k => r3(f.cd[k])), ...NUMS.map(k => r3(f[k] || 0)), ...(f.mags ? Object.values(f.mags) : [])]),
    o: m.orbs.map(b => [b.id, b.owner, b.kind === 'bolt' ? 1 : b.kind === 'slash' ? 2 : b.kind === 'fuga' ? 3 : b.kind === 'mbolt' ? 4 : b.kind === 'note' ? 5 : b.kind === 'chord' ? 6 : b.kind === 'token' ? 7 : b.kind === 'rock' ? 8 : b.kind === 'ball' ? 9 : b.kind === 'spear' ? 10 : b.kind === 'leek' ? 11 : 0, ...xyz(b.pos), ...xyz(b.vel)]),
    n: m.nades.map(b => [b.id, b.owner, 0, ...xyz(b.pos), ...xyz(b.vel)]),
    w: m.wells.map(b => [b.id, b.owner, r3(b.t), ...xyz(b.pos)]),
    b: m.walls.map(b => [b.id, b.owner, r3(b.go), ...xyz(b.pos), r3(b.yaw)]),
    r: (m.runes || []).map(b => [b.id, b.owner, r3(b.t), ...xyz(b.pos), r3(b.radius)]),
    ub: (m.barriers || []).map(b => [b.id, b.owner, r3(b.hp), r3(b.maxHp), ...xyz(b.pos), r3(b.yaw), r3(b.t)]),
    ul: (m.logs || []).map(lg => [lg.id, lg.owner, r3(lg.roll), ...xyz(lg.pos), r3(lg.yaw)]),
    v: (m.waves || []).map(b => [b.id, b.owner, r3(b.go), ...xyz(b.pos), r3(b.yaw), r3(b.range), b.big ? 1 : 0]),
    cp: m.fighters.map(f => xyz(f.castPos || f.pos)),
    d: m.world.doors.map(d => [r3(d.angle), d.turning ? 1 : 0]), c: [...gone],
    ...(m.plants.length ? { pl: m.plants.map(p => r3(p.t)), hb: m.balls.map(b => [b.id, r3(b.x), r3(b.y), r3(b.z), r3(b.t)]) } : {}),
    ...(m.pads?.length ? { dp: m.pads.map(p => r3(p.t)) } : {}),
  };
}
const rows = (v, n, max) => Array.isArray(v) && v.length <= max && v.every(q => Array.isArray(q) && q.length === n && q.every(isNum));
const OWN = 11 + CDS.length;
export function validState(s, m) {
  return isNum(s.k) && isNum(s.tm) && Array.isArray(s.f) && s.f.length === m.fighters.length && s.f.every((q, i) => Array.isArray(q) && q.length === OWN + NUMS.length + Object.keys(m.fighters[i].mags || {}).length && q.every(isNum) && STATES[q[8]])
    && rows(s.o, 9, 80) && rows(s.n, 9, 40) && rows(s.w, 6, 24) && rows(s.b, 7, 24) && [s.o, s.n, s.w, s.b].every(l => l.every(q => m.fighters[q[1]]))
    && (!s.r || (rows(s.r, 7, 24) && s.r.every(q => m.fighters[q[1]])))
    && (!s.ub || (rows(s.ub, 9, 24) && s.ub.every(q => m.fighters[q[1]])))
    && (!s.ul || (rows(s.ul, 7, 24) && s.ul.every(q => m.fighters[q[1]])))
    && (!s.v || (rows(s.v, 9, 24) && s.v.every(q => m.fighters[q[1]])))
    && (!s.cp || (rows(s.cp, 3, 4) && s.cp.length === m.fighters.length))
    && (!m.plants.length ? s.pl === undefined : Array.isArray(s.pl) && s.pl.length === m.plants.length && s.pl.every(isNum) && rows(s.hb, 5, 24))
    && (!m.pads?.length ? s.dp === undefined : Array.isArray(s.dp) && s.dp.length === m.pads.length && s.dp.every(isNum))
    && rows(s.d, 2, 8) && s.d.length === m.world.doors.length && Array.isArray(s.c) && s.c.length <= 16 && s.c.every(Number.isInteger);
}

const LAG = 100, AHEAD = 0.08, JUMP = 4.5;      // 對手延後 0.1 秒顯示以便插值；自己最多往前推 0.08 秒；差太多就直接移過去
export function createReplica(match, mine) {
  const snaps = []; let shift = null, own = null;
  const lerp = (a, b, t) => a + (b - a) * t;
  function fill(f, q, cd) {
    f.vel.x = q[3]; f.vel.y = q[4]; f.vel.z = q[5]; f.pitch = q[7]; f.state = STATES[q[8]];
    FLAGS.forEach((k, i) => { f[k] = !!(q[9] & 1 << i); }); f.weapon = weaponsOf(f)[q[10]] ?? weaponsOf(f)[0];
    CDS.forEach((k, i) => { f.cd[k] = Math.max(0, q[11 + i] - cd); }); NUMS.forEach((k, i) => { f[k] = q[OWN + i]; });
    if (f.mags) Object.keys(f.mags).forEach((k, i) => { f.mags[k] = q[OWN + NUMS.length + i]; });
  }
  const put = (f, x, y, z) => { f.pos.x = f.prev.x = x; f.pos.y = f.prev.y = y; f.pos.z = f.prev.z = z; };
  const moving = (la, lb, t, make) => lb.map(b => { const a = la.find(q => q[0] === b[0]) || b; return make(b, { x: lerp(a[3], b[3], t), y: lerp(a[4], b[4], t), z: lerp(a[5], b[5], t) }); });
  return {
    get size() { return snaps.length; },
    clear() { snaps.length = 0; own = null; },
    push(s, now) {
      if (snaps.length && s.k <= snaps.at(-1).k) return;
      const d = now - s.k; shift = shift === null || d < shift ? d : shift + (d - shift) * 0.02;   // 以最順暢的封包為準，慢慢跟上時鐘漂移
      snaps.push(s); if (snaps.length > 40) snaps.shift();
    },
    /** 還原到畫面用的狀態；回傳掩體的變化 [編號, 是否碎掉] */
    apply(now, dt, scale = 1) {
      if (!snaps.length) return [];
      const at = now - shift - LAG; while (snaps.length > 2 && snaps[1].k <= at) snaps.shift();
      const a = snaps[0], b = snaps[1] || a, t = b === a ? 1 : clamp((at - a.k) / (b.k - a.k), 0, 1), last = snaps.at(-1), age = clamp((now - shift - last.k) / 1000, 0, 0.3);
      match.time = last.tm;
      match.fighters.forEach((f, i) => {
        if (i === mine) {
          const q = last.f[i], go = Math.min(age, AHEAD) * scale; fill(f, q, age * scale);
          const x = q[0] + q[3] * go, y = f.onGround ? q[1] : q[1] + q[4] * go, z = q[2] + q[5] * go;
          if (!own || Math.hypot(own.x - x, own.y - y, own.z - z) > JUMP * 0.7) own = { x, y, z };
          const k = 1 - Math.exp(-dt * 22); own.x += (x - own.x) * k; own.y += (y - own.y) * k; own.z += (z - own.z) * k;
          put(f, own.x, own.y, own.z); f.yaw = q[6]; return;
        }
        const p = a.f[i], q = b.f[i], far = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) > JUMP, u = far ? 1 : t;
        fill(f, t < 1 ? p : q, 0); f.hp = last.f[i][OWN];
        put(f, lerp(p[0], q[0], u), lerp(p[1], q[1], u), lerp(p[2], q[2], u)); f.yaw = wrap(p[6] + wrap(q[6] - p[6]) * u); f.pitch = lerp(p[7], q[7], u);
      });
      const vel = q => ({ x: q[6], y: q[7], z: q[8] });
      match.orbs = moving(a.o, b.o, t, (q, pos) => ({ id: q[0], owner: q[1], kind: q[2] === 1 ? 'bolt' : q[2] === 2 ? 'slash' : q[2] === 3 ? 'fuga' : q[2] === 4 ? 'mbolt' : q[2] === 5 ? 'note' : q[2] === 6 ? 'chord' : q[2] === 7 ? 'token' : q[2] === 8 ? 'rock' : q[2] === 9 ? 'ball' : q[2] === 10 ? 'spear' : q[2] === 11 ? 'leek' : undefined, pos, vel: vel(q) }));
      match.nades = moving(a.n, b.n, t, (q, pos) => ({ id: q[0], owner: q[1], pos, vel: vel(q) }));
      match.wells = b.w.filter(q => DEFS[match.fighters[q[1]].id].well).map(q => ({ id: q[0], owner: q[1], t: q[2], pos: { x: q[3], y: q[4], z: q[5] } }));
      match.walls = moving(a.b, b.b, t, (q, pos) => ({ id: q[0], owner: q[1], go: q[2], pos, yaw: q[6] })).filter(q => DEFS[match.fighters[q.owner].id].wall);
      if (b.r) match.runes = b.r.filter(q => DEFS[match.fighters[q[1]].id].rune).map(q => ({ id: q[0], owner: q[1], t: q[2], pos: { x: q[3], y: q[4], z: q[5] }, radius: q[6] }));
      if (b.ub) match.barriers = b.ub.map(q => ({ id: q[0], owner: q[1], hp: q[2], maxHp: q[3], pos: { x: q[4], y: q[5], z: q[6] }, yaw: q[7], t: q[8] }));
      if (b.ul) match.logs = moving(a.ul || [], b.ul, t, (q, pos) => ({ id: q[0], owner: q[1], roll: q[2], pos, yaw: q[6] }));
      if (b.v) match.waves = b.v.filter(q => DEFS[match.fighters[q[1]].id].finale).map(q => { const p = (a.v || []).find(w => w[0] === q[0]) || q; return { id: q[0], owner: q[1], go: lerp(p[2], q[2], t), pos: { x: q[3], y: q[4], z: q[5] }, yaw: q[6], range: q[7], big: !!q[8] }; });
      if (b.cp) b.cp.forEach((cp, i) => { const f = match.fighters[i]; if (f) { f.castPos.x = cp[0]; f.castPos.y = cp[1]; f.castPos.z = cp[2]; } });
      if (b.pl) { b.pl.forEach((t2, i) => { match.plants[i].t = t2; }); match.balls = b.hb.map(q => ({ id: q[0], x: q[1], y: q[2], z: q[3], t: q[4] })); }
      if (b.dp && match.pads) b.dp.forEach((t2, i) => { if (match.pads[i]) match.pads[i].t = t2; });
      if (match.world.layout.brushes) for (const f of match.fighters) f.brush = f.dead ? -1 : inBrush(match.world.layout, f.pos);
      match.world.doors.forEach((d, i) => { d.angle = a.d[i][0] + wrap(b.d[i][0] - a.d[i][0]) * t; d.turning = !!b.d[i][1]; });
      const have = new Set(match.world.boxes.map(q => q.brk)), all = new Set(match.world.layout.boxes.map(q => q.brk).filter(q => q >= 0)), diff = [];
      for (const id of all) if (last.c.includes(id) === have.has(id)) diff.push([id, last.c.includes(id)]);
      return diff;
    },
  };
}

// ── 事件：只放行已知種類，數值與字串都重新整理過 ──
const EVENTS = new Set(['hurl', 'darkinStart', 'darkinHit', 'darkin', 'godStart', 'godMore', 'godEnd', 'sap', 'shoot', 'elbow', 'elbowHit', 'tea', 'mamba', 'soar', 'plunge', 'dunk', 'refuse', 'refuseEnd', 'refused', 'tail', 'think', 'pulse', 'muted', 'unmuted', 'encore', 'aegis', 'wardHit', 'finaleStart', 'finale', 'finaleEnd', 'charm', 'charmEnd', 'jump', 'land', 'charge', 'bellyHit', 'bonk', 'slamUp', 'slamLand', 'scope', 'charged', 'shot', 'pistol', 'swap', 'reload', 'windup', 'bounce', 'flashbang', 'blinded', 'castStart', 'cast', 'orbHit', 'shield', 'blocked', 'tideStart', 'punch', 'well', 'wellEnd', 'heal', 'tide', 'tideHit', 'edge', 'beam', 'taunt', 'wallStart', 'wall', 'wallHit', 'wallEnd', 'evaded', 'ak', 'deagle', 'strafe', 'steady', 'deagleDraw', 'slap', 'break', 'dash', 'gesture', 'buff', 'buffEnd', 'door', 'hurt', 'falling', 'abyss', 'death', 'slashStart', 'slash', 'cleaveHit', 'shrineStart', 'shrine', 'shrineCut', 'fugaDraw', 'fuga', 'fugaHit', 'gate', 'bomb', 'spray', 'slide', 'frenzy', 'rune', 'runeEnd', 'chantStart', 'interrupted', 'explosion', 'collapse', 'swing', 'smash', 'quake', 'guard', 'guardFull', 'ram', 'ramHit', 'ramWall', 'haul', 'grab', 'haulHit', 'roar', 'rage', 'rageEnd', 'cone', 'fruit', 'launch', 'sprout', 'ping', 'strumStart', 'strum', 'barrier', 'barrierHit', 'barrierEnd', 'uikaSlide', 'logStart', 'log', 'logHit', 'logEnd', 'sleep', 'wakeup', 'dustTick', 'binSwing', 'binSnip', 'binBonk', 'binSpin', 'binLeap', 'binDeflect', 'binCounter', 'binSun', 'binSunEnd', 'respawn', 'poundStart', 'pound', 'rockStart', 'rock', 'mikuThrow', 'mikuLeekHit', 'mikuDash', 'mikuRhythm', 'mikuSonicStart', 'mikuSonicTick', 'mikuSonicEnd', 'padLaunch']);
export const packEvents = list => list.filter(e => EVENTS.has(e.type)).map(e => JSON.parse(JSON.stringify(e, (k, v) => typeof v === 'number' ? (Number.isFinite(v) ? r3(v) : 0) : v)));
function tidy(v, depth = 0) {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? clamp(v, -1e4, 1e4) : 0;
  if (typeof v === 'string') return /^[A-Za-z_]{1,16}$/.test(v) ? v : '';
  if (typeof v !== 'object' || Array.isArray(v) || depth > 2) return undefined;
  const o = {}; for (const k of Object.keys(v).slice(0, 16)) if (/^[A-Za-z0-9_]{1,12}$/.test(k)) o[k] = tidy(v[k], depth + 1); return o;
}
export function readEvents(list, n) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 60).map(e => tidy(e)).filter(e => e && EVENTS.has(e.type) && Number.isInteger(e.f) && e.f >= -1 && e.f < n && (e.by === undefined || e.by === -1 || (Number.isInteger(e.by) && e.by >= 0 && e.by < n)) && (e.amount === undefined || isNum(e.amount)));
}
