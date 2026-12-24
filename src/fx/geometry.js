// 特效幾何：碎石、花瓣與各技能外形
import * as THREE from 'three';
import { mulberry } from './textures.js';
import { TAU } from './palette.js';

export function chipGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 0); // 無索引，天然硬邊
  const p = g.attributes.position, R = mulberry(5), seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!seen.has(key)) seen.set(key, 0.68 + R() * 0.5);
    const k = seen.get(key);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.62, p.getZ(i) * k * 0.85);
  }
  g.computeVertexNormals();
  g.deleteAttribute('uv');
  return g;
}

// 斥力衝擊：六角鼓面＋三層六角環
export function orbGeometry() {
  const pos = [], info = [], hex = (r, k) => [Math.cos((k / 6) * TAU) * r, Math.sin((k / 6) * TAU) * r];
  const quad = (r0, r1, k, L, h0, h1) => {
    const a = hex(r0, k), b = hex(r1, k), c = hex(r1, k + 1), d = hex(r0, k + 1);
    for (const [p, h, e] of [[a, h0, 0], [b, h1, 0], [c, h1, 1], [a, h0, 0], [c, h1, 1], [d, h0, 1]]) { pos.push(p[0], p[1], 0); info.push(L, h, e); }
  };
  for (const L of [3, 2, 1]) { const r = [0, 0.62, 0.86, 1.08][L]; for (let k = 0; k < 6; k++) quad(r - 0.13, r, k, L, 0, 1); }
  for (let i = 0; i < 6; i++) for (let k = 0; k < 6; k++) quad((i / 6) * 0.6, ((i + 1) / 6) * 0.6, k, 0, i / 6, (i + 1) / 6);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('info', new THREE.Float32BufferAttribute(info, 3));
  return g;
}
// 緩衝場：球面三角網格的對偶＝92 片平整的六角格（其中 12 片為五角），格與格之間留縫
export function shieldGeometry() {
  const ico = new THREE.IcosahedronGeometry(1, 2), p = ico.attributes.position, cells = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const mid = new THREE.Vector3().add(a).add(b).add(c).normalize();
    for (const v of [a, b, c]) { const key = [v.x, v.y, v.z].map((t) => Math.round(t * 1000) + 0).join(); if (!cells.has(key)) cells.set(key, { n: v.clone().normalize(), ring: [] }); cells.get(key).ring.push(mid); }
  }
  ico.dispose();
  const pos = [], center = [], info = [], R = mulberry(31), u = new THREE.Vector3(), w = new THREE.Vector3();
  for (const { n, ring } of cells.values()) {
    u.crossVectors(Math.abs(n.y) > 0.9 ? w.set(1, 0, 0) : w.set(0, 1, 0), n).normalize(); w.crossVectors(n, u);
    const pts = ring.map((m) => ({ x: m.dot(u), y: m.dot(w) })).sort((s, t) => Math.atan2(s.y, s.x) - Math.atan2(t.y, t.x));
    const seed = R(), push = (x, y, e) => { pos.push(n.x + u.x * x + w.x * y, n.y + u.y * x + w.y * y, n.z + u.z * x + w.z * y); center.push(n.x, n.y, n.z); info.push(e, seed); };
    pts.forEach((s, i) => { const t = pts[(i + 1) % pts.length]; push(0, 0, 0); push(s.x * 0.94, s.y * 0.94, 1); push(t.x * 0.94, t.y * 0.94, 1); });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('center', new THREE.Float32BufferAttribute(center, 3));
  g.setAttribute('info', new THREE.Float32BufferAttribute(info, 2));
  return g;
}
// 資訊過載：地面圓盤＋三圈直立刻度
export function tideGeometry() {
  const pos = [-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], part = [0, 0, 0, 0], idx = [0, 2, 1, 0, 3, 2], seg = 72;
  for (let k = 1; k <= 3; k++) for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * TAU - Math.PI, c = Math.cos(a), s = i === 0 ? -1e-6 : i === seg ? 1e-6 : Math.sin(a), b = pos.length / 3;
    pos.push(c, 0, s, c, 1, s); part.push(k, k);
    if (i < seg) idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  return g;
}
// 坍縮波：外框六角柱、內柱、起點封面
export function moonGeometry() {
  const pos = [], info = [], N = 6, seg = 24;
  const at = (i) => Math.pow(i / seg, 1.6); // 起點較密，近鏡頭的寬度限制才準
  for (const kind of [0, 1]) for (let i = 0; i < seg; i++) for (let k = 0; k < N; k++)
    for (const [e, y] of [[0, i], [1, i], [1, i + 1], [0, i], [1, i + 1], [0, i + 1]]) { pos.push(1, 0, 0); info.push(kind, e, ((k + e) / N) * TAU, at(y)); }
  for (let k = 0; k < N; k++) for (const [r, e] of [[0, 0], [1, 0], [1, 1]]) { pos.push(r, 0, 0); info.push(2, e, ((k + e) / N) * TAU, 0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4));
  return g;
}
// 引力點：三層二十面體線框、八面體核心、36 條吸入線
export function wellGeometry() {
  const pos = [], bary = [], info = [], R = mulberry(17), B = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const solid = (geo, kind, phase) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); bary.push(...B[i % 3]); info.push(kind, phase, 0, 0); } geo.dispose(); };
  for (let i = 0; i < 36; i++) { const ph = R(), rd = R(); for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { pos.push(x, y, 0); bary.push(1, 1, 1); info.push(2, ph, rd, 0); } }
  for (let k = 0; k < 3; k++) solid(new THREE.IcosahedronGeometry(1, 0), 1, k / 3);
  solid(new THREE.OctahedronGeometry(1, 0), 0, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('bary', new THREE.Float32BufferAttribute(bary, 3));
  g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4));
  return g;
}

export function petalGeometry() {
  // 蓮花瓣：兩排三角面、微彎、尖端；頂點色由基部深粉到尖端淡粉
  const rows = [[0, 0.12, 0], [0.35, 0.36, 0.13], [0.72, 0.3, 0.1], [1, 0, -0.06]];
  const pos = [], col = [];
  const tip = new THREE.Color(0xfff2f6), base = new THREE.Color(0xff86b5), c = new THREE.Color();
  const v = (r, side) => {
    const [y, w, z] = rows[r];
    pos.push(side * w, y - 0.5, z + Math.abs(side) * -0.12 * (w / 0.36));
    c.copy(base).lerp(tip, y); col.push(c.r, c.g, c.b);
  };
  for (let r = 0; r < 3; r++) for (const s of [-1, 1]) {
    const A = [r, 0], B = [r + 1, 0], C = [r + 1, s], D = [r, s];
    for (const q of s > 0 ? [A, C, B, A, D, C] : [A, B, C, A, C, D]) v(q[0], q[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
