// 召喚峽谷的互動：草叢隱身、爆裂球果、蜜糖果實、符文石問號。只有版面帶 brushes 的地圖才會建立
export const RIFT = {
  reveal: 1.25,                                                                             // 在草叢裡出手、挨打或被貼近後，現形多久
  cone: { radius: 4.4, push: 10.5, up: 12, stun: 0.34, reach: 2, respawn: 13 },              // 高 3.3 公尺、遠約 9 公尺的拋物線
  fruit: { balls: 3, heal: 7, spread: 1.25, reach: 1.9, pick: 0.95, life: 12, respawn: 15 },
  ping: 2,
};
// 這些狀態本身就會暴露位置（詠唱、舉盾、衝撞等）；一般走路、被暈、招牌手勢不算
const QUIET = new Set(['normal', 'stun', 'dead', 'gesture', 'collapse']);
// 會打到植物的招式：直線類看線段，範圍類看半徑
const LINES = new Set(['shot', 'pistol', 'ak', 'deagle', 'spray', 'beam']), AREAS = { slamLand: 0, pound: 0, explosion: 0, fugaHit: 0, orbHit: 0.9, smash: 1.2, cleaveHit: 1.5, punch: 0.9, slap: 1, wellEnd: 1.5, haulHit: 1.2 };

export function inBrush(layout, p) {
  const l = layout.brushes; if (!l) return -1;
  for (let i = 0; i < l.length; i++) { const b = l[i]; if (p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1 && p.y > b.y - 0.5 && p.y < b.y + 1.1) return i; }
  return -1;
}

export function createRift({ match, world, layout, fighters, emit, setState }) {
  const plants = match.plants = layout.plants.map((p, id) => ({ id, kind: p.kind, x: p.x, y: p.y, z: p.z, t: 0 }));      // t：重新長出來還要幾秒
  const was = fighters.map(() => 0), pings = fighters.map(() => 0); let ballId = 0;
  match.balls = [];
  const ready = (p, f, r) => p.t <= 0 && Math.hypot(p.x - f.pos.x, p.z - f.pos.z) < r && Math.abs(p.y - f.pos.y) < 1.6;

  function trigger(p, by) {
    if (p.t > 0 || match.over) return;
    const at = { x: p.x, y: p.y, z: p.z };
    if (p.kind === 'fruit') {
      p.t = RIFT.fruit.respawn; emit('fruit', by, { pos: at, id: p.id });
      for (let i = 0; i < RIFT.fruit.balls; i++) {
        const a = i / RIFT.fruit.balls * Math.PI * 2 + 0.5, x = p.x + Math.sin(a) * RIFT.fruit.spread, z = p.z + Math.cos(a) * RIFT.fruit.spread, g = world.groundAt(x, z, 0.1, p.y + 0.7);
        match.balls.push({ id: ++ballId, x, y: g > -1 ? g : p.y, z, t: RIFT.fruit.life });
      }
      return;
    }
    const c = RIFT.cone; p.t = c.respawn; emit('cone', by, { pos: at, id: p.id, radius: c.radius });
    for (const f of fighters) {
      if (f.dead || f.shield > 0 || f.ghost > 0 || f.safe > 0) continue;
      const dx = f.pos.x - p.x, dz = f.pos.z - p.z, d = Math.hypot(dx, dz); if (d > c.radius || Math.abs(f.pos.y - p.y) > 2.6) continue;
      const nx = d > 0.2 ? dx / d : -Math.sin(f.yaw), nz = d > 0.2 ? dz / d : -Math.cos(f.yaw);
      if (f.state === 'chant' || f.scoped || (f.state === 'gesture' && f.t < f.def.gesture.at)) { emit('interrupted', f); if (f.state === 'chant') f.cd.e = Math.min(f.cd.e, f.def.meteor.interruptCd); }
      f.vel.x = nx * c.push; f.vel.z = nz * c.push; f.vel.y = c.up; f.onGround = false; f.scoped = false; f.charge = 0; f.throwT = 0; f.fireBuf = 0; f.reveal = RIFT.reveal;
      f.fling = { x: f.vel.x, z: f.vel.z, t: 0 }; f.stun = c.stun; setState(f, 'stun'); emit('launch', f, { pos: { ...f.pos } });
    }
  }

  // 對手看不看得到：同一叢草、或目標正在現形，就看得到
  match.hidden = (viewer, f) => !match.ally(f, viewer) && f.reveal <= 0 && !f.dead && f.brush >= 0 && f.brush !== viewer.brush;
  match.nearPlant = f => plants.find(p => ready(p, f, RIFT[p.kind].reach)) || (Math.hypot(f.pos.x - layout.rune.x, f.pos.z - layout.rune.z) < layout.rune.r && f.pos.y < 0.8 ? { kind: 'rune' } : null);

  return {
    trigger,
    reset() { for (const p of plants) p.t = 0; match.balls.length = 0; pings.fill(0); was.fill(0); for (const f of fighters) { f.reveal = 0; f.fling = null; f.brush = inBrush(layout, f.pos); } },
    use(f) {
      const p = match.nearPlant(f); if (!p) return false;
      if (p.kind !== 'rune') { trigger(p, f); f.reveal = RIFT.reveal; return true; }
      if (match.time < pings[f.index]) return false;
      pings[f.index] = match.time + RIFT.ping; emit('ping', f, { pos: { ...f.pos } }); return true;
    },
    // 每一格最後呼叫；from：這一格開始時事件清單的長度
    step(dt, from) {
      const live = !match.over && !match.frozen;
      if (live) for (const e of match.events.slice(from)) {
        if (e.f < 0) continue; const f = fighters[e.f];
        if (LINES.has(e.type)) for (const p of plants) { if (p.t <= 0 && segment(e.from, e.to, p) < 0.6) trigger(p, f); }
        else if (e.type in AREAS && e.pos) for (const p of plants) if (p.t <= 0 && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < (e.radius || AREAS[e.type]) + 0.4 && Math.abs(e.pos.y - p.y) < 2.2) trigger(p, f);
      }
      if (live) for (const b of match.orbs) for (const p of plants) if (p.t <= 0 && Math.hypot(b.pos.x - p.x, b.pos.z - p.z) < 0.75 && Math.abs(b.pos.y - p.y - 0.6) < 1) trigger(p, fighters[b.owner]);
      for (const p of plants) if (p.t > 0 && live && (p.t -= dt) <= 0) { p.t = 0; emit('sprout', null, { pos: { x: p.x, y: p.y, z: p.z }, id: p.id }); }
      for (const f of fighters) {
        // 被炸飛的途中撞到岩壁：推力不消失，身體高過邊緣就翻上去
        const g = f.fling; if (g) { g.t += dt; if (f.dead || g.t > 1.1 || (f.onGround && g.t > 0.1) || (f.state !== 'stun' && f.state !== 'normal')) f.fling = null; else if (Math.hypot(f.vel.x, f.vel.z) < 3) { f.vel.x = g.x * 0.45; f.vel.z = g.z * 0.45; } }
        f.brush = f.dead ? -1 : inBrush(layout, f.pos); f.reveal = Math.max(0, f.reveal - dt);
        // 衝撞類招式直接撞上植物
        if (live && !QUIET.has(f.state) && f.state !== 'chant') for (const p of plants) if (ready(p, f, 1)) trigger(p, f);
        const cd = f.cd.primary + f.cd.secondary + f.cd.e + f.cd.g + f.cd.p, acted = cd > was[f.index] + 1e-6 || f.scoped || f.charge > 0 || f.throwT > 0 || !QUIET.has(f.state);
        if (f.brush >= 0 && (acted || f.sinceHurt < 0.05)) f.reveal = RIFT.reveal;
        was[f.index] = cd;
      }
      for (const a of fighters) if (a.brush >= 0) for (const b of fighters) if (!match.ally(a, b) && b.brush === a.brush) a.reveal = b.reveal = RIFT.reveal;      // 走進同一叢：雙方現形
      for (let i = match.balls.length - 1; i >= 0; i--) {
        const b = match.balls[i]; b.t -= dt;
        const f = b.t < RIFT.fruit.life - 0.35 && live ? fighters.find(q => !q.dead && q.hp < q.maxHp && Math.hypot(q.pos.x - b.x, q.pos.z - b.z) < RIFT.fruit.pick + q.r * 0.4 && Math.abs(q.pos.y - b.y) < 1.3) : null;
        if (f) { const h = f.hp; f.hp = Math.min(f.maxHp, f.hp + RIFT.fruit.heal); emit('heal', f, { amount: f.hp - h, fruit: true, pos: { x: b.x, y: b.y, z: b.z } }); }
        if (f || b.t <= 0) match.balls.splice(i, 1);
      }
    },
  };
}
// 線段到植物（離地 0.6 公尺）的最短距離
function segment(a, b, p) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, px = p.x - a.x, py = p.y + 0.6 - a.y, pz = p.z - a.z, t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz || 1)));
  return Math.hypot(px - dx * t, py - dy * t, pz - dz * t);
}
