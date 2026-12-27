// 東京巨蛋（LIVE 演唱會模式）的互動規則：三座發光圓形彈射升降台（純邏輯，不依賴 three 或 DOM）
export const DOME = { padCd: 4.0, padVy: 13.6, padHoriz: 2.8, padR: 1.38 };

export function createDome({ match, layout, fighters, emit }) {
  const pads = (layout.pads || []).map((p, i) => ({
    id: i,
    x: p.x,
    y: p.y,
    z: p.z,
    r: p.r ?? DOME.padR,
    t: 0,
  }));
  match.pads = pads;

  return {
    reset() {
      for (const p of pads) p.t = 0;
    },
    step(dt) {
      for (const p of pads) {
        if (p.t > 0) p.t = Math.max(0, p.t - dt);
      }
      if (match.frozen || match.over) return;
      for (const p of pads) {
        if (p.t > 0) continue;
        const hits = [];
        for (const f of fighters) {
          if (f.dead || f.gone || f.state === 'dead' || f.state === 'collapse' || f.state === 'haul') continue;
          if (f.vel.y > 3.0) continue;
          if (Math.abs(f.pos.y - p.y) >= 0.45) continue;
          if (Math.hypot(f.pos.x - p.x, f.pos.z - p.z) <= p.r + f.r * 0.25) hits.push(f);
        }
        if (!hits.length) continue;
        p.t = DOME.padCd;
        for (const f of hits) {
          f.vel.y = Math.max(f.vel.y, DOME.padVy);
          f.onGround = false;
          if (f.scoped) {
            f.scoped = false;
            f.charge = 0;
            emit('scope', f, { on: false });
          }
          const hs = Math.hypot(f.vel.x, f.vel.z);
          if (hs > 1.0) {
            const ns = Math.min(Math.max(12.5, hs), hs + DOME.padHoriz);
            f.vel.x = (f.vel.x / hs) * ns;
            f.vel.z = (f.vel.z / hs) * ns;
          }
          emit('padLaunch', f, { id: p.id, pos: { x: p.x, y: p.y, z: p.z } });
        }
      }
    },
  };
}
