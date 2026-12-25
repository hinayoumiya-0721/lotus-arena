// GPT娘・防禦龍的特效：能量針、政策對話框護盾、龍尾弧光、螺旋結領域陣、頭頂提示框（沉默、Thinking、短句）。
// 全部是低面數幾何加上簡單著色器；只有提示框的文字用畫布即時畫成貼圖
import * as THREE from 'three';

const VERT = /* glsl */`
  varying vec2 vUv; varying vec3 vN, vV;
  void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }
`;
const NEEDLE_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel; varying vec2 vUv; varying vec3 vN, vV;
  void main() { float l = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(mix(uB, uA, smoothstep(0.15, 0.75, l)) * uLevel, uLevel * 0.85); }
`;
// 對話框護盾：圓角方框＋左下的小尾巴，框內是一行行淡淡的字；own＝自己的第一人稱，只留邊框
const SHIELD_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uT, uHit, uOwn; varying vec2 vUv;
  float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  void main() {
    vec2 p = (vUv - 0.5) * vec2(2.3, 2.0);
    float d = box(p - vec2(0.0, 0.09), vec2(1.1, 0.86), 0.24);
    float tail = max(max(-p.y - 0.985, p.y + 0.70), abs(p.x + 0.52 - (p.y + 0.98) * 0.35) - (p.y + 0.99) * 0.55);
    d = min(d, tail);
    if (d > 0.015) discard;
    float edge = smoothstep(-0.075, -0.02, d) * smoothstep(0.015, 0.0, d), inner = smoothstep(-0.135, -0.12, d) * smoothstep(-0.095, -0.11, d);
    float row = floor((p.y + 0.6) * 5.5), line = step(0.34, fract((p.y + 0.6) * 5.5)) * step(fract((p.y + 0.6) * 5.5), 0.56), end = 0.25 + 0.5 * fract(sin(row * 12.9) * 43.7);
    float text = line * step(-0.86, p.x) * step(p.x, end) * step(abs(p.y - 0.05), 0.55) * smoothstep(-0.2, 0.35, sin(p.x * 3.0 - uT * 5.0 + row));
    float sweep = exp(-abs(p.x - 1.4 + mod(uT * 2.2, 4.0)) * 5.0) * 0.25;
    float a = edge * 0.95 + inner * 0.4 + (0.13 + text * 0.3 + sweep) * mix(1.0, 0.14, uOwn) + uHit * mix(0.45, 0.16, uOwn);
    a *= uLevel; if (a < 0.012) discard;
    gl_FragColor = vec4(mix(uB, uA, clamp(edge * 0.75 + text * 0.5 + uHit, 0.0, 1.0)) * a, a * 0.55);
  }
`;
// 螺旋結領域：三瓣交織的環結慢慢轉，外圈是真正的作用範圍，亮弧是讀條進度
const KNOT_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uT, uP; varying vec2 vUv;
  float band(float d, float w) { return smoothstep(w, w * 0.35, abs(d)); }
  void main() {
    vec2 p = (vUv - 0.5) * 2.0; float r = length(p); if (r > 1.0) discard;
    float a = atan(p.y, p.x), t = a + uT * 0.7, k = 0.0;
    for (int i = 0; i < 2; i++) { float s = i == 0 ? 0.0 : 3.14159; k = max(k, band(r - (0.44 + 0.20 * cos(1.5 * t + s)), 0.045)); }
    float t2 = a - uT * 0.45; for (int i = 0; i < 2; i++) { float s = i == 0 ? 0.0 : 3.14159; k = max(k, 0.55 * band(r - (0.74 + 0.07 * sin(4.5 * t2 + s)), 0.022)); }
    float rim = band(r - 0.965, 0.028), prog = rim * step(fract(a / 6.28318 + 0.25), uP), tick = band(r - 0.90, 0.02) * step(0.5, fract(a * 11.46 + uT));
    float c = k * 0.8 + rim * 0.45 + prog + tick * 0.35 + 0.10 * (1.0 - r) + 0.05;
    c *= uLevel; if (c < 0.012) discard;
    gl_FragColor = vec4(mix(uB, uA, clamp(prog + k * 0.55, 0.0, 1.0)) * c, c * 0.5);
  }
`;
// 龍尾弧光：從右側經過背後甩到左側
const SWEEP_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uP; varying vec2 vUv;
  void main() { float back = uP * 1.5 - vUv.x; if (back < 0.0) discard; float a = 0.75 * smoothstep(0.0, 0.09, back) * exp(-back * 4.2) * smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.72, vUv.y) * uLevel; if (a < 0.015) discard; gl_FragColor = vec4(mix(uB, uA, exp(-back * 9.0)) * a, a * 0.5); }
`;
const LABEL_FRAG = /* glsl */`
  uniform sampler2D uMap; uniform vec3 uA; uniform float uLevel, uP; varying vec2 vUv;
  void main() {
    vec4 c = texture2D(uMap, vUv); float a = c.a * uLevel;
    if (uP >= 0.0 && vUv.y > 0.13 && vUv.y < 0.21 && vUv.x > 0.12 && vUv.x < 0.88) c.rgb = (vUv.x - 0.12) / 0.76 < uP ? uA : vec3(0.32, 0.29, 0.4);
    if (a < 0.02) discard; gl_FragColor = vec4(c.rgb * a, a);
  }
`;
const C_TOKEN = '#c9b2ff', C_CORE = '#f6f2ff', C_SHIELD = '#b79aff', C_DOMAIN = '#a07cff';
const FONT = '"Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif';

// 對話框外形的文字牌
function sign(lines, { bg, fg, line, w = 512, h = 160, size = 54, tail = true, bar = false }) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), b = tail ? h - 26 : h - 6;
  g.beginPath(); g.roundRect(6, 6, w - 12, b - 6, 28); if (tail) { g.moveTo(w / 2 - 18, b - 1); g.lineTo(w / 2, h - 4); g.lineTo(w / 2 + 18, b - 1); }
  g.fillStyle = bg; g.fill(); if (line) { g.strokeStyle = line; g.lineWidth = 5; g.beginPath(); g.roundRect(8, 8, w - 16, b - 10, 26); g.stroke(); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((s, i) => { g.font = `700 ${size}px ${FONT}`; const fit = Math.min(1, (w - 48) / g.measureText(s).width); g.font = `700 ${Math.floor(size * fit)}px ${FONT}`; g.fillText(s, w / 2, 6 + (b - 6) * ((i + 0.5) / lines.length) - (bar ? 12 : 0)); });
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}
const MUTE = { bg: 'rgba(74,76,84,.94)', fg: '#f2f2f5', line: '#a9abb5' }, SAY = { bg: 'rgba(250,247,255,.96)', fg: '#5a3fa8', line: '#b79aff' };
export const REFUSE_TEXT = '抱歉，我無法協助你擊敗我。';

export function dragonFX(k) {
  const { shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, spark, poly, rnd, clamp, qn, floorAt, camPos } = k, TAU = Math.PI * 2, UP = { x: 0, y: 1, z: 0 };
  const own = o => { disposables.push(o); return o; };
  const col = { token: new THREE.Color(C_TOKEN), core: new THREE.Color(C_CORE), shield: new THREE.Color(C_SHIELD), domain: new THREE.Color(C_DOMAIN) };
  const slots = (n, geo, name, frag, extra = {}, order = 14, opt = {}) => Array.from({ length: n }, () => {
    const m = shader(name, VERT, frag, { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uLevel: { value: 0 }, uT: { value: 0 }, ...Object.fromEntries(Object.entries(extra).map(([q, v]) => [q, { value: v }])) }, { fog: false, side: THREE.DoubleSide, ...opt });
    const mesh = addMesh(new THREE.Mesh(geo, m), null, order, name); mesh.matrixAutoUpdate = true; mesh.visible = false; mesh.rotation.order = 'YXZ';
    return { mesh, u: m.uniforms, used: false, lv: 0, age: 0, hit: 0 };
  });
  const needleGeo = own(new THREE.OctahedronGeometry(1, 0)); needleGeo.scale(0.05, 0.05, 0.42);
  const wallGeo = own(new THREE.CylinderGeometry(1.25, 1.25, 1, 18, 1, true, -0.92, 1.84));
  const flat = own(new THREE.PlaneGeometry(2, 2)); flat.rotateX(-Math.PI / 2);
  const arcGeo = own((() => { const n = 30, half = 2.45, pos = [], uv = [], idx = []; for (let i = 0; i <= n; i++) { const a = Math.PI + half - (i / n) * half * 2; for (const [j, r] of [[0, 0.42], [1, 1]]) { pos.push(Math.sin(a) * r, 0, Math.cos(a) * r); uv.push(i / n, j); } if (i < n) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; })());
  const signGeo = own(new THREE.PlaneGeometry(1, 1));
  const tex = { mute: own(sign(['⊘ 已達使用上限'], MUTE)), think: own(sign(['Thinking...'], { ...SAY, size: 58, bar: true })), no: own(sign([REFUSE_TEXT], { ...SAY, w: 768, h: 128, size: 50 })), good: own(sign(['好問題！'], { ...SAY, w: 256, h: 84, size: 44, tail: false })) };
  const needles = slots(16, needleGeo, 'fx-dragon-needle', NEEDLE_FRAG), walls = slots(4, wallGeo, 'fx-dragon-shield', SHIELD_FRAG, { uHit: 0, uOwn: 0 }, 15), knots = slots(4, flat, 'fx-dragon-knot', KNOT_FRAG, { uP: 0 }, 9), arcs = slots(4, arcGeo, 'fx-dragon-sweep', SWEEP_FRAG, { uP: 0 }, 12);
  const signs = n => slots(n, signGeo, 'fx-dragon-sign', LABEL_FRAG, { uMap: null, uP: -1 }, 18), mutes = signs(4), thinks = signs(4), pops = signs(5);
  const all = [needles, walls, knots, arcs, mutes, thinks, pops], steady = [walls, knots, mutes, thinks];
  const paint = (s, a, b) => { s.u.uA.value.copy(a); s.u.uB.value.copy(b); };
  const take = l => { const s = l.find(q => !q.used); if (s) s.used = true; return s; };
  const show = (s, on) => { if (on && !s.mesh.visible) s.age = 0; s.mesh.visible = on; };
  // 牌子永遠面向鏡頭；太遠時放大一點才看得清楚
  const face = (s, x, y, z, w, h) => { const m = s.mesh; m.position.set(x, y, z); m.lookAt(camPos); const q = clamp(m.position.distanceTo(camPos) / 9, 0.8, 1.9); m.scale.set(w * q, h * q, 1); };
  const pop = (map, x, y, z, w, h, life, rise) => { let s = pops.find(q => !q.mesh.visible) || pops.reduce((a, b) => (a.age > b.age ? a : b)); s.mesh.visible = false; show(s, true); s.u.uMap.value = map; Object.assign(s, { x, y, z, w, h, life, rise }); };
  const motes = (x, y, z, n, v, c, life = 0.5) => { for (let i = 0; i < n; i++) { const a = rnd(TAU); begin(i % 2 ? T.STAR4 : T.DOT, BILLBOARD, i % 3 ? c : PAL.white, 1); at(x + Math.cos(a) * 0.2, y + rnd(-0.2, 0.3), z + Math.sin(a) * 0.2); E.vx = Math.cos(a) * rnd(0.4, 1) * v; E.vz = Math.sin(a) * rnd(0.4, 1) * v; E.vy = rnd(0.3, 2.2); E.s0 = rnd(0.1, 0.22); E.s1 = 0.02; E.life = rnd(0.6, 1) * life; E.drag = 2.5; E.rot = rnd(TAU); E.add = 0.6; emit(); } };

  return {
    makeToken() {
      const s = take(needles); if (!s) return { set() {} };
      return { set(on, pos, vel) {
        show(s, !!on); if (!on) return; const l = Math.hypot(vel.x, vel.y, vel.z) || 1;
        s.mesh.position.set(pos.x, pos.y, pos.z); s.mesh.rotation.set(-Math.asin(clamp(vel.y / l, -1, 1)), Math.atan2(vel.x, vel.z), 0); s.mesh.scale.set(1.45, 1.45, 0.7 + l / 90); s.u.uLevel.value = 1.15; paint(s, col.core, col.token);
        if (Math.random() < 0.5) spark(pos.x, pos.y, pos.z, (-vel.x / l) * 2, (-vel.y / l) * 2, (-vel.z / l) * 2, 0.045, 10, 0.16, col.token, 0, 2);
      } };
    },
    makePolicy() {
      const s = take(walls); if (!s) return { set() {}, flash() {} };
      return { set(on, pos, yaw, pitch, eye, mine) {
        s.want = !!on; if (!on) return; show(s, true); paint(s, col.core, col.shield); s.u.uOwn.value = mine ? 1 : 0;
        s.mesh.position.set(pos.x, pos.y + (mine ? eye : 1.08), pos.z); s.mesh.rotation.set(mine ? -pitch : 0, yaw, 0); s.high = mine ? 1.62 : 2.05; s.wide = mine ? 1.02 : 1.08;
      }, flash() { s.hit = 1; } };
    },
    makeDomain() {
      const s = take(knots), l = take(thinks); if (!s || !l) return { set() {} };
      return { set(on, pos, h, radius, p, mine) {
        s.want = !!on; l.want = !!on && !mine; if (!on) return; const g = clamp(p * 3, 0.2, 1);
        show(s, true); s.mesh.position.set(pos.x, floorAt(pos.x, pos.y + 0.5, pos.z) + 0.06, pos.z); s.mesh.scale.setScalar(radius * (1 - (1 - g) * (1 - g))); s.u.uP.value = p; paint(s, col.core, col.domain);
        if (l.want) { show(l, true); l.u.uMap.value = tex.think; l.u.uP.value = clamp(p, 0, 1); l.u.uA.value.copy(col.domain); face(l, pos.x, pos.y + h + 0.62, pos.z, 1.3, 0.41); }
        if (Math.random() < 0.7) { const a = rnd(TAU), r = rnd(0.5, radius * 0.6); begin(T.DOT, BILLBOARD, Math.random() < 0.4 ? PAL.white : col.token, 0.9); at(pos.x + Math.cos(a) * r, pos.y + 0.1, pos.z + Math.sin(a) * r); E.vy = rnd(1.2, 3); E.s0 = 0.12; E.s1 = 0.02; E.life = 0.6; E.add = 0.6; emit(); }
      } };
    },
    // 沉默：頭頂的灰色提示框，最後半秒閃爍
    makeMute() {
      const s = take(mutes); if (!s) return { set() {} };
      return { set(on, pos, h, t = 1) { s.want = !!on; if (!on) return; show(s, true); s.u.uMap.value = tex.mute; s.dim = t < 0.5 && Math.sin(t * 40) < 0 ? 0.4 : 1; face(s, pos.x, pos.y + h + 0.5, pos.z, 1.25, 0.39); } };
    },
    tokenCast(pos, dir) { const { x, y, z } = pos; poly(x, y, z, dir, 0.05, 0.24, 0.13, col.token, { sides: 6, px: 2.4 }); for (let i = 0, n = qn(3); i < n; i++) spark(x, y, z, dir.x * 6 + rnd(-1.2, 1.2), dir.y * 5 + rnd(-1, 1.4), dir.z * 6 + rnd(-1.2, 1.2), 0.03, 6, 0.12, i % 2 ? col.core : col.token, -2); },
    tokenHit(pos, n) { const { x, y, z } = pos; begin(T.STAR4, BILLBOARD, col.token, 1); at(x, y, z); E.s0 = 0.18; E.s1 = 0.6; E.life = 0.12; E.rot = rnd(TAU); E.add = 0.7; emit(); poly(x, y, z, n, 0.05, 0.34, 0.18, col.token, { sides: 6, px: 2.2 }); motes(x, y, z, qn(2), 1.8, col.token, 0.28); },
    // 目標旁邊飄出的小字；刻意偏到側面，不擋準星
    goodQuestion(pos, h) { const dx = camPos.x - pos.x, dz = camPos.z - pos.z, l = Math.hypot(dx, dz) || 1, sd = Math.random() < 0.5 ? 1 : -1; pop(tex.good, pos.x + (dz / l) * sd * 0.95, pos.y + h * 0.95, pos.z - (dx / l) * sd * 0.95, 0.56, 0.18, 0.9, 0.5); },
    refuseOpen(pos, yaw) { const x = pos.x + Math.sin(yaw) * 1.1, z = pos.z + Math.cos(yaw) * 1.1, n = { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }; for (let i = 0; i < 2; i++) poly(x, pos.y + 1.1, z, n, 0.4, 1.5 - i * 0.3, 0.26, i ? col.core : col.shield, { sides: 4, px: 4, rot: Math.PI / 4, spin: 0, delay: i * 0.04, film: i ? 0 : 0.25 }); motes(x, pos.y + 1.1, z, qn(8), 3, col.shield, 0.4); },
    policyBlock(pos, dir) { const { x, y, z } = pos; begin(T.STAR4, BILLBOARD, col.core, 0.9); at(x, y, z); E.s0 = 0.3; E.s1 = 0.9; E.life = 0.14; E.rot = rnd(TAU); E.add = 0.6; emit(); poly(x, y, z, { x: dir.x, y: 0, z: dir.z }, 0.15, 0.7, 0.22, col.shield, { sides: 4, px: 3, rot: Math.PI / 4 }); for (let i = 0, n = qn(5); i < n; i++) spark(x, y, z, dir.x * rnd(2, 6) + rnd(-2, 2), rnd(-1, 3), dir.z * rnd(2, 6) + rnd(-2, 2), 0.035, 5, 0.18, i % 2 ? col.core : col.shield, -8); },
    refused(pos, sign = true) { const { x, y, z } = pos; if (sign) pop(tex.no, x, y + 0.45, z, 2.15, 0.36, 1.5, 0.22); poly(x, y - 0.9, z, UP, 0.4, 1.5, 0.45, col.core, { sides: 24, px: 3 }); motes(x, y - 0.7, z, qn(12), 1.6, col.shield, 0.7); },
    tailSweep(pos, yaw, range, hit) {
      const s = arcs.find(q => !q.mesh.visible) || arcs[0]; s.mesh.visible = false; show(s, true); s.mesh.position.set(pos.x, pos.y + 0.7, pos.z); s.mesh.rotation.set(0, yaw, 0); s.mesh.scale.set(range, 1, range); paint(s, col.core, col.shield);
      const g = floorAt(pos.x, pos.y + 0.4, pos.z); poly(pos.x, g + 0.08, pos.z, UP, 0.8, range, 0.3, col.shield, { sides: 24, px: 4, film: 0.2 });
      for (let i = 0, n = qn(hit ? 16 : 9); i < n; i++) { const a = yaw + Math.PI + rnd(-2.3, 2.3), sx = Math.sin(a), sz = Math.cos(a); spark(pos.x + sx * range * 0.7, pos.y + rnd(0.2, 1), pos.z + sz * range * 0.7, sx * rnd(2, 7), rnd(0.5, 4), sz * rnd(2, 7), 0.05, 5, rnd(0.18, 0.34), i % 2 ? col.core : col.shield, -10); }
    },
    domainPulse(pos, radius) {
      const { x, z } = pos, y = floorAt(x, pos.y + 0.4, z);
      begin(T.GLOW, BILLBOARD, col.domain, 0.8); at(x, y + 1, z); E.s0 = 1.2; E.s1 = radius * 1.1; E.life = 0.24; E.add = 0.7; emit();
      for (let i = 0; i < 4; i++) poly(x, y + 0.1 + i * 0.5, z, UP, 0.6, radius * (1 - i * 0.05), 0.42 + i * 0.04, i % 2 ? col.core : col.domain, { sides: 40, px: 7 - i, film: i ? 0 : 0.3, delay: i * 0.035 });
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; poly(x + Math.sin(a) * radius * 0.22, y + 0.12, z + Math.cos(a) * radius * 0.22, UP, 0.4, radius * 0.45, 0.6, col.token, { sides: 24, px: 4, delay: 0.05 }); }      // 三個交疊的環，像結被拆開
      motes(x, y + 0.8, z, qn(24), 9, col.token, 0.7);
    },
    mutePop(pos, h) { const { x, y, z } = pos; poly(x, y + h * 0.6, z, null, 0.3, 1.0, 0.3, PAL.white, { sides: 6, px: 3 }); motes(x, y + h, z, qn(6), 1.6, col.domain, 0.4); },

    _dragonTick(dt) {
      for (const l of all) for (const s of l) if (s.mesh.visible) { s.age += dt; s.u.uT.value = (s.u.uT.value + dt) % 100; }
      for (const l of steady) for (const s of l) if (s.mesh.visible) { s.lv = clamp(s.lv + (s.want ? dt * 12 : -dt * 8), 0, 1); s.u.uLevel.value = s.lv * (s.dim ?? 1); if (s.lv <= 0 && !s.want) s.mesh.visible = false; }
      for (const s of walls) if (s.mesh.visible) { s.hit = Math.max(0, s.hit - dt * 5); s.u.uHit.value = s.hit; const q = 0.8 + 0.2 * s.lv; s.mesh.scale.set(s.wide * q, s.high * q, s.wide * q); }
      for (const s of arcs) if (s.mesh.visible) { s.u.uP.value = clamp(s.age / 0.2, 0, 1); s.u.uLevel.value = clamp((0.42 - s.age) / 0.2, 0, 1); if (s.age > 0.42) s.mesh.visible = false; }
      for (const s of pops) if (s.mesh.visible) { if (s.age >= s.life) { s.mesh.visible = false; continue; } const q = clamp(s.age * 9, 0, 1); s.u.uLevel.value = Math.min(q, clamp((s.life - s.age) * 4, 0, 1)); face(s, s.x, s.y + s.rise * (s.age / s.life), s.z, s.w * (0.7 + 0.3 * q), s.h * (0.7 + 0.3 * q)); }
    },
    _dragonReset() { for (const l of all) for (const s of l) { s.want = false; s.lv = s.hit = 0; s.mesh.visible = false; } },
    _dragonColors(c = {}) { col.token.set(c.token || C_TOKEN); col.core.set(c.core || C_CORE); col.shield.set(c.shield || C_SHIELD); col.domain.set(c.domain || C_DOMAIN); },
  };
}
