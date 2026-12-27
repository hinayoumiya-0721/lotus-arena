// 牢大的特效：會旋轉的籃球（後仰時帶紫金尾焰）、籃網水花、神肘衝擊、冰紅茶、墜擊落點警示圈、紫金烈焰升空與落地、曼巴氣場
import * as THREE from 'three';

const C_PURPLE = 0x9a4dff, C_GOLD = 0xffc53a, C_BALL = 0xff8a2c, C_TEA = 0xffa43a;
const VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
// 警示圈：外框、會轉的刻度、往內收的時間圈；uAura 為腳下的曼巴氣場
const RING_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uT, uProg, uAura;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0; float r = length(p), g = atan(p.y, p.x);
    float edge = smoothstep(0.045, 0.008, abs(r - 0.95));
    float tick = smoothstep(0.05, 0.02, abs(r - 0.84)) * step(0.35, fract(g * 1.9098 + uT * 0.8));
    float close = smoothstep(0.05, 0.01, abs(r - mix(0.92, 0.12, uProg)));
    float cross_ = (smoothstep(0.022, 0.006, abs(p.x)) + smoothstep(0.022, 0.006, abs(p.y))) * smoothstep(0.24, 0.1, r);
    float fill = smoothstep(1.0, 0.2, r) * (0.1 + 0.22 * uProg);
    float mark = edge + tick * 0.8 + close + cross_ + fill;
    float swirl = pow(0.5 + 0.5 * cos(g * 5.0 + r * 7.0 - uT * 5.0), 3.0) * smoothstep(1.0, 0.55, r) * smoothstep(0.12, 0.5, r);
    float a = mix(mark, swirl * 0.75 + smoothstep(0.05, 0.01, abs(r - 0.9)) * 0.4, uAura) * uLevel;
    if (a < 0.015 || r > 1.0) discard;
    vec3 c = mix(uA, uB, clamp(mix(close + edge * 0.35, swirl, uAura), 0.0, 1.0));
    gl_FragColor = vec4(c * a, a * 0.6);
  }
`;
// 程式畫的籃球貼圖：橘皮、顆粒與縫線
function ballTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#e8762a'; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 1500; i++) { x.fillStyle = i % 2 ? 'rgba(120,48,10,.28)' : 'rgba(255,190,120,.22)'; x.fillRect(Math.random() * 256, Math.random() * 128, 1.6, 1.6); }
  x.strokeStyle = '#2a1408'; x.lineWidth = 4.5; x.beginPath(); x.moveTo(0, 64); x.lineTo(256, 64);
  for (const u of [0, 64, 128, 192, 256]) { x.moveTo(u, 0); x.lineTo(u, 128); }
  x.stroke();
  for (const u of [32, 160]) { x.beginPath(); x.ellipse(u, 64, 19, 40, 0, 0, 6.3); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function laoFX({ shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, spark, puff, chips, poly, rnd, clamp, qn, floorAt }) {
  const TAU = Math.PI * 2, UP = { x: 0, y: 1, z: 0 };
  const own = o => { disposables.push(o); return o; };
  const col = { purple: new THREE.Color(C_PURPLE), gold: new THREE.Color(C_GOLD), ball: new THREE.Color(C_BALL), tea: new THREE.Color(C_TEA) };
  const map = own(ballTexture()), ballGeo = own(new THREE.SphereGeometry(1, 20, 14)), disc = own(new THREE.PlaneGeometry(2, 2)); disc.rotateX(-Math.PI / 2);
  const ballMat = own(new THREE.MeshStandardMaterial({ name: 'fx-lao-ball', map, roughness: 0.62, emissive: 0xff7a22, emissiveMap: map, emissiveIntensity: 0.55 }));
  const balls = Array.from({ length: 12 }, () => { const m = addMesh(ballGeo, ballMat, 0, 'fx-lao-ball'); m.matrixAutoUpdate = true; m.castShadow = true; m.visible = false; return { m, used: false, on: false }; });
  const rings = Array.from({ length: 8 }, () => {
    const m = shader('fx-lao-ring', VERT, RING_FRAG, { uA: { value: col.purple }, uB: { value: col.gold }, uLevel: { value: 0 }, uT: { value: 0 }, uProg: { value: 0 }, uAura: { value: 0 } }, { fog: false });
    const mesh = addMesh(new THREE.Mesh(disc, m), null, 9, 'fx-lao-ring'); mesh.matrixAutoUpdate = true; mesh.visible = false; return { mesh, u: m.uniforms, used: false };
  });
  const take = l => { const s = l.find(q => !q.used); if (s) s.used = true; return s; };
  const flare = (x, y, z, c, s0, s1, life) => { begin(T.GLOW, BILLBOARD, c, 0.95); at(x, y, z); E.s0 = s0; E.s1 = s1; E.life = life; E.add = 0.75; emit(); };

  return {
    makeBall() {
      const s = take(balls); if (!s) return { set() {} };
      return { set(on, pos, vel, air, r = 0.17) {
        if (!on || !pos) { s.on = s.m.visible = false; return; }
        if (!s.on) { s.on = s.m.visible = true; s.m.scale.setScalar(r); s.m.rotation.set(rnd(TAU), 0, 0); s.m.rotation.order = 'YXZ'; }
        s.m.position.set(pos.x, pos.y, pos.z); s.m.rotation.y = Math.atan2(vel.x, vel.z); s.m.rotation.x -= 0.22;      // 後旋
        const n = air ? 2 : Math.random() < 0.4 ? 1 : 0;
        for (let i = 0; i < n; i++) spark(pos.x + rnd(-0.08, 0.08), pos.y + rnd(-0.08, 0.08), pos.z + rnd(-0.08, 0.08), -vel.x * 0.12 + rnd(-0.6, 0.6), rnd(-0.3, 0.9), -vel.z * 0.12 + rnd(-0.6, 0.6), air ? 0.07 : 0.045, 5, air ? 0.36 : 0.2, air ? (i ? col.purple : col.gold) : col.ball, 0, 2);
      } };
    },
    makeLanding() {
      const s = take(rings); if (!s) return { set() {} };
      return { set(on, pos, radius, prog, dt = 1 / 60) {
        s.mesh.visible = !!on; if (!on) { s.u.uLevel.value = 0; return; }
        s.u.uT.value += dt; s.u.uAura.value = 0; s.u.uProg.value = clamp(prog, 0, 1); s.u.uLevel.value = Math.min(1, s.u.uLevel.value + dt * 9);
        s.mesh.position.set(pos.x, pos.y + 0.07, pos.z); s.mesh.scale.setScalar(radius);
        if (Math.random() < 0.6) { const a = rnd(TAU); spark(pos.x + Math.cos(a) * radius, pos.y + 0.1, pos.z + Math.sin(a) * radius, 0, rnd(1.5, 4), 0, 0.05, 6, 0.3, Math.random() < 0.5 ? col.purple : col.gold, 0, 1.5); }
      } };
    },
    makeMamba() {
      const s = take(rings); if (!s) return { set() {} };
      return { set(on, pos, mine, dt = 1 / 60) {
        s.u.uLevel.value = clamp(s.u.uLevel.value + (on ? dt * 3 : -dt * 6), 0, mine ? 0.5 : 0.8); s.mesh.visible = s.u.uLevel.value > 0.01; if (!on || !pos) return;
        s.u.uT.value += dt; s.u.uAura.value = 1; s.mesh.position.set(pos.x, floorAt(pos.x, pos.y + 0.3, pos.z) + 0.05, pos.z); s.mesh.scale.setScalar(0.95);
        if (!mine && Math.random() < 0.3) { const a = rnd(TAU); spark(pos.x + Math.cos(a) * 0.5, pos.y + rnd(0.1, 1.2), pos.z + Math.sin(a) * 0.5, 0, rnd(0.6, 1.6), 0, 0.045, 5, 0.45, Math.random() < 0.6 ? col.purple : col.gold, 0, 1); }
      } };
    },
    ballCast(pos, air) { flare(pos.x, pos.y, pos.z, air ? col.purple : col.ball, 0.12, air ? 0.8 : 0.45, 0.16); if (air) for (let i = 0, n = qn(8); i < n; i++) spark(pos.x, pos.y, pos.z, rnd(-3, 3), rnd(-1, 3), rnd(-3, 3), 0.05, 6, 0.26, i % 2 ? col.gold : col.purple, -4, 2); },
    // 命中：籃網般往下翻的白線
    ballHit(pos, air, hit) {
      const { x, y, z } = pos; flare(x, y, z, air ? col.gold : col.ball, 0.2, hit ? 1.3 : 0.7, 0.18);
      poly(x, y, z, UP, 0.12, hit ? 0.75 : 0.45, 0.24, air ? col.purple : col.ball, { sides: 10, px: 4, film: 0.3 });
      if (hit) for (let i = 0, n = qn(14); i < n; i++) { const a = (i / n) * TAU; spark(x + Math.cos(a) * 0.24, y + 0.1, z + Math.sin(a) * 0.24, -Math.cos(a) * 0.5, rnd(-3.6, -2), -Math.sin(a) * 0.5, 0.045, 9, 0.24, PAL.white, 0, 1); }
      for (let i = 0, n = qn(air ? 14 : 7); i < n; i++) { const a = rnd(TAU), v = rnd(2, air ? 6 : 4); spark(x, y, z, Math.cos(a) * v, rnd(0, 4), Math.sin(a) * v, 0.05, 6, 0.28, i % 2 ? col.gold : air ? col.purple : col.ball, -10, 2); }
    },
    elbowHit(pos, dir) {
      const { x, y, z } = pos;
      begin(T.STAR4, BILLBOARD, col.gold, 1); at(x, y, z); E.s0 = 0.4; E.s1 = 1.9; E.life = 0.16; E.rot = rnd(TAU); E.add = 0.8; emit();
      poly(x, y, z, dir, 0.15, 1.15, 0.22, col.purple, { sides: 8, px: 5, film: 0.35 });
      for (let i = 0, n = qn(16); i < n; i++) spark(x, y, z, dir.x * rnd(3, 10) + rnd(-3, 3), rnd(-1, 4), dir.z * rnd(3, 10) + rnd(-3, 3), 0.06, 8, 0.26, i % 2 ? col.gold : PAL.white, -8, 2);
    },
    // 冰紅茶：琥珀色水珠與往上升的冰涼氣泡
    teaSip(pos) {
      const { x, y, z } = pos; poly(x, y + 0.08, z, UP, 0.2, 1, 0.4, col.tea, { sides: 12, px: 3.5, film: 0.35 });
      for (let i = 0, n = qn(14); i < n; i++) { const a = rnd(TAU), r = rnd(0.25, 0.55); spark(x + Math.cos(a) * r, y + rnd(0.3, 1.5), z + Math.sin(a) * r, 0, rnd(0.8, 2), 0, 0.055, 4, rnd(0.4, 0.65), i % 3 ? col.tea : PAL.white, 0, 1); }
    },
    // 紫金烈焰升空
    soarUp(pos) {
      const { x, y, z } = pos; flare(x, y + 0.5, z, col.purple, 0.6, 3, 0.3);
      for (let i = 0; i < 2; i++) poly(x, y + 0.08, z, UP, 0.3, 2.1 - i * 0.6, 0.32, i ? col.gold : col.purple, { sides: 14, px: 5, delay: i * 0.05, film: 0.35 });
      for (let i = 0, n = qn(26); i < n; i++) { const a = rnd(TAU), v = rnd(0.3, 1.6); spark(x + Math.cos(a) * 0.3, y + 0.1, z + Math.sin(a) * 0.3, Math.cos(a) * v, rnd(6, 16), Math.sin(a) * v, 0.08, 10, rnd(0.3, 0.5), i % 2 ? col.purple : col.gold, 0, 2); }
      for (let i = 0; i < 6; i++) { const a = rnd(TAU); puff(x, y + 0.1, z, Math.cos(a) * 2, 0.5, Math.sin(a) * 2, 0.3, 0.9, 0.45, PAL.dust, 0.7); }
    },
    soarTrail(pos, down) { for (let i = 0; i < 2; i++) spark(pos.x + rnd(-0.3, 0.3), pos.y + (down ? rnd(0.5, 1.9) : rnd(0, 0.4)), pos.z + rnd(-0.3, 0.3), rnd(-0.5, 0.5), down ? rnd(4, 9) : rnd(-3, -1), rnd(-0.5, 0.5), down ? 0.1 : 0.07, 8, 0.32, i ? col.purple : col.gold, 0, 2); },
    dunkBlast(pos, radius) {
      const { x, y, z } = pos; flare(x, y + 0.6, z, col.gold, 1, radius * 1.7, 0.3); flare(x, y + 0.3, z, col.purple, 0.8, radius * 2.1, 0.42);
      for (let i = 0; i < 3; i++) poly(x, y + 0.08, z, UP, 0.5, radius * (1 - i * 0.2), 0.42, i % 2 ? col.gold : col.purple, { sides: 18, px: 6 - i * 1.4, delay: i * 0.05, film: 0.35 });
      for (let i = 0, n = qn(34); i < n; i++) { const a = rnd(TAU), v = rnd(3, 10); spark(x, y + 0.2, z, Math.cos(a) * v, rnd(3, 11), Math.sin(a) * v, 0.08, 9, rnd(0.35, 0.6), i % 2 ? col.purple : col.gold, -14, 2); }
      for (let i = 0, n = qn(20); i < n; i++) { const a = rnd(TAU), d = radius * rnd(0.2, 0.8), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, f = floorAt(px, y + 0.3, pz); if (f < y - 2) continue; chips.spawn(px, f + 0.05, pz, Math.cos(a) * 2, rnd(2.5, 6), Math.sin(a) * 2, rnd(0.06, 0.2), rnd(0.7, 1.2), 0.05, f, 0, i % 3 ? PAL.stone : PAL.stoneDark, rnd(0.8, 1.15)); }
    },
    _laoColors(c = {}) { col.purple.set(c.purple || C_PURPLE); col.gold.set(c.gold || C_GOLD); col.ball.set(c.ball || C_BALL); col.tea.set(c.tea || C_TEA); },
  };
}
