// 小地圖：固定方向的俯視圖。靜態地形只畫一次，之後每次只畫石門、角色與閃光彈。
const M = 1.2;                                   // 地圖外圍留白（公尺）
const COL = { nailong: '#ffc21f', kangshen: '#ff4456', jiyue: '#38d6c0', niko: '#4ccf6a', faker: '#ffb52e', slash_fighter: '#ff1e3c', donk: '#dfe8f8', arcane_mage: '#ff4422', iron_warrior: '#e8b04a', melody_support: '#ff4a2e', defense_dragon: '#c3aaff', misumi_uika: '#c06aff', bin_toplaner: '#38d8ff', hatsune_miku: '#39c5bb', lao_da: '#a45cff', theshy_top: '#ff4a58' };

// 配色：地面、高處、矮牆、牆、可破壞掩體、外框線
const PAL = {
  '': ['#8f8a6a', '#d3c697', '#5c6552', '#39423a', '#e08a3c', null],
  cs: ['#4a5552', '#8b9893', '#2a3331', '#161c1b', '#b98a4a', 'rgba(214,228,222,.5)'],
  lol: ['#27443f', '#5f8272', '#17302d', '#0a1716', '#a5773a', 'rgba(222,190,120,.42)'],
};
const mix = (a, b, t) => { const c = (h, i) => parseInt(h.slice(i, i + 2), 16); return `rgb(${[1, 3, 5].map(i => Math.round(c(a, i) + (c(b, i) - c(a, i)) * t)).join(',')})`; };

export function createMinimap(layout, parent) {
  const b = layout.bounds, W = b.maxX - b.minX + M * 2, H = b.maxZ - b.minZ + M * 2;
  const el = document.createElement('div'); el.className = 'minimap';
  const cv = document.createElement('canvas'), base = document.createElement('canvas');
  el.append(cv); parent.append(el);
  const g = cv.getContext('2d');
  let k = 0;                                     // 每公尺像素
  let round = false; const R = 15;               // round：圓形雷達，自己在中央、面向朝上，顯示半徑 R 公尺
  const X = x => (x - b.minX + M) * k, Z = z => (z - b.minZ + M) * k;

  function resize() {
    const w = Math.round((el.clientWidth || 180) * Math.min(2, devicePixelRatio || 1));
    if (k && Math.abs(w - cv.width) < 2) return;
    k = round ? w / (2 * R) : w / W; cv.width = w; cv.height = round ? w : Math.round(H * k); base.width = Math.round(W * k); base.height = Math.round(H * k);
    const s = base.getContext('2d'), P = PAL[self.skin] || PAL[''], line = q => { if (P[5]) { s.strokeStyle = P[5]; s.lineWidth = Math.max(1, w / 260); s.strokeRect(X(q.x - q.sx / 2), Z(q.z - q.sz / 2), q.sx * k, q.sz * k); } }, rect = (q, c, pad = 0) => { s.fillStyle = c; s.fillRect(X(q.x - q.sx / 2) - pad, Z(q.z - q.sz / 2) - pad, q.sx * k + pad * 2, q.sz * k + pad * 2); };
    const of = (...n) => layout.boxes.filter(q => n.includes(q.kind));
    for (const q of of('floor')) { rect(q, P[0]); }
    if (P[5]) { s.strokeStyle = P[5]; s.lineWidth = Math.max(1.5, w / 170); s.strokeRect(X(b.minX), Z(b.minZ), (b.maxX - b.minX) * k, (b.maxZ - b.minZ) * k); }
    for (const q of of('stair').sort((p, r) => p.y + p.sy / 2 - r.y - r.sy / 2)) { const t = (q.y + q.sy / 2) / 1.8; rect(q, mix(P[0], P[1], 0.2 + 0.7 * Math.min(1, t))); }
    // 召喚峽谷：河水與草叢
    if (layout.brushes) {
      const R = layout.river, w2 = layout.half; s.fillStyle = self.skin === 'lol' ? '#2c7f92' : '#4aa9c4'; s.beginPath(); R.forEach(([z, x], i) => s[i ? 'lineTo' : 'moveTo'](X(x - w2), Z(z))); [...R].reverse().forEach(([z, x]) => s.lineTo(X(x + w2), Z(z))); s.fill();
      s.fillStyle = self.skin === 'cs' ? '#5f7f4a' : '#3f7f3c'; for (const q of layout.brushes) s.fillRect(X(q.x0), Z(q.z0), (q.x1 - q.x0) * k, (q.z1 - q.z0) * k);
    }
    for (const q of of('platform', 'bridge')) { rect(q, P[1]); line(q); }
    for (const q of of('ramp').sort((p, r) => p.y + p.sy / 2 - r.y - r.sy / 2)) { const t = (q.y + q.sy / 2) / 2.8; rect(q, mix(P[0], P[1], 0.2 + 0.7 * Math.min(1, t))); }
    for (const q of of('parapet', 'low', 'rail')) rect(q, P[2], 0.5);
    for (const q of of('wall', 'rubble', 'doorframe', 'car', 'concrete', 'vending', 'metal')) { rect(q, P[3], 0.5); line(q); }
    for (const q of of('gate')) rect({ ...q, sx: Math.max(q.sx, 0.5) }, '#9a6334');
    for (const c of layout.cylinders) { s.beginPath(); s.arc(X(c.x), Z(c.z), Math.max(c.kind === 'lamp' ? 1 : 2, c.r * k), 0, 7); s.fillStyle = c.kind === 'altar' ? '#c2542c' : c.kind === 'stage' ? P[1] : P[3]; s.fill(); if (P[5]) { s.strokeStyle = P[5]; s.lineWidth = Math.max(1, w / 260); s.stroke(); } }
    if (layout.pads?.length) for (const p of layout.pads) {
      s.beginPath(); s.arc(X(p.x), Z(p.z), Math.max(3, p.r * k), 0, 7);
      s.strokeStyle = '#2ef6ff'; s.lineWidth = Math.max(1.5, w / 120); s.stroke();
      s.beginPath(); s.arc(X(p.x), Z(p.z), Math.max(1.6, p.r * 0.42 * k), 0, 7);
      s.fillStyle = '#ffd452'; s.fill();
    }
  }

  // 可破壞掩體會消失，所以即時畫
  const covers = layout.boxes.filter(q => q.brk >= 0);
  const dot = (x, z, r) => { g.beginPath(); g.arc(X(x), Z(z), r, 0, 7); };
  const self = {
    el, resize, skin: '',
    // 外觀：'cs' 圓形雷達，其餘為固定方向全圖；換外觀後尺寸不同，要重畫底圖
    setSkin(s) { this.skin = s; round = s === 'cs'; el.classList.toggle('round', round); k = 0; },
    get round() { return round; },
    // s: { me, foes: [{ id, x, z, now, a（0~1 顯示強度）}], doors, nades, orbs, covers }
    draw(s) {
      if (!k) resize(); if (!k) return;
      const u = Math.max(1, cv.width / 180);
      const p = s.me.view || s.me.pos, a = Math.atan2(Math.cos(s.yaw), Math.sin(s.yaw)), x = X(p.x), z = Z(p.z);
      const foes = s.foes.map(f => ({ ...f, fx: X(f.x), fz: Z(f.z) }));
      g.clearRect(0, 0, cv.width, cv.height); g.save();
      if (round) {
        const c = cv.width / 2; g.translate(c, c); g.rotate(-Math.PI / 2 - a); g.translate(-x, -z);
        for (const f of foes) { const d = Math.hypot(f.fx - x, f.fz - z), m = c - 8 * u; if (d > m) { f.fx = x + (f.fx - x) * m / d; f.fz = z + (f.fz - z) * m / d; } }   // 超出範圍的對手貼在邊緣
      }
      g.drawImage(base, 0, 0);
      if (covers.length) { g.fillStyle = (PAL[self.skin] || PAL[''])[4]; for (const q of covers) if (s.covers.has(q.brk)) g.fillRect(X(q.x - q.sx / 2), Z(q.z - q.sz / 2), q.sx * k, q.sz * k); }
      g.lineCap = 'round'; g.lineWidth = Math.max(2.5 * u, 0.5 * k); g.strokeStyle = '#2ee0b4';
      for (const d of s.doors) { const x = Math.sin(d.angle) * d.r, z = Math.cos(d.angle) * d.r; g.beginPath(); g.moveTo(X(d.x - x), Z(d.z - z)); g.lineTo(X(d.x + x), Z(d.z + z)); g.stroke(); }
      const gr = g.createRadialGradient(x, z, 0, x, z, 9 * k); gr.addColorStop(0, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(x, z); g.arc(x, z, 9 * k, a - 0.62, a + 0.62); g.fill();
      for (const n of s.orbs) { dot(n.pos.x, n.pos.z, 2.8 * u); g.fillStyle = '#efe3c8'; g.fill(); }
      for (const n of s.nades) { dot(n.pos.x, n.pos.z, 2.6 * u); g.fillStyle = '#fff'; g.fill(); }
      for (const f of foes) if (f.a > 0.02) {
        g.globalAlpha = f.a; g.beginPath(); g.arc(f.fx, f.fz, 4.6 * u, 0, 7); g.lineWidth = 1.6 * u; g.strokeStyle = '#1a120d'; g.fillStyle = COL[f.id];
        if (f.now) g.fill(); else { g.strokeStyle = COL[f.id]; }
        if (f.id === s.me.id && f.now) g.strokeStyle = '#fff'; if (f.ally) { g.strokeStyle = '#7dffd0'; g.lineWidth = 2.4 * u; }
        g.stroke(); g.globalAlpha = 1;
      }
      g.save(); g.translate(x, z); g.rotate(a); g.beginPath(); g.moveTo(7.5 * u, 0); g.lineTo(-5 * u, 5 * u); g.lineTo(-2.4 * u, 0); g.lineTo(-5 * u, -5 * u); g.closePath();
      g.fillStyle = COL[s.me.id]; g.strokeStyle = '#1a120d'; g.lineWidth = 1.6 * u; g.lineJoin = 'round'; g.fill(); g.stroke(); g.restore(); g.restore();
    },
  };
  return self;
}
