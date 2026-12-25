// 鋼鐵戰士的特效：揮擊弧光、直線地裂震波、舉盾光牆、衝撞與狂怒爆發、刀刃火花。
import * as THREE from 'three';

const FLAT_VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
// 弧光：u 是揮過的角度、v 是半徑；前緣亮、後面拖尾
const ARC_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uK;
  varying vec2 vUv;
  void main() {
    float head = uK * 1.5, d = head - vUv.x;
    float trail = step(0.0, d) * exp(-d * 3.6) * (1.0 - smoothstep(0.62, 1.0, uK));
    float edge = smoothstep(0.0, 0.3, vUv.y) * (1.0 - smoothstep(0.86, 1.0, vUv.y));
    float rim = smoothstep(0.62, 0.92, vUv.y);
    float a = trail * edge * (0.28 + 0.72 * rim);
    if (a < 0.015) discard;
    gl_FragColor = vec4(mix(uA, uB, rim * 0.7) * a, a * 0.55);
  }
`;
// 地裂：沿著 v 往前竄的裂縫，兩側有碎光
const RIFT_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uK, uLen;
  varying vec2 vUv;
  float h(float n) { return fract(sin(n * 91.7) * 4375.5); }
  void main() {
    float z = vUv.y * uLen, go = smoothstep(0.0, 0.26, uK) * uLen, x = (vUv.x - 0.5) * 2.0;
    float i = floor(z * 2.2), f = fract(z * 2.2);
    float mid = mix(h(i) - 0.5, h(i + 1.0) - 0.5, f) * 0.55;
    float w = (0.05 + 0.11 * h(i + 7.0)) * (1.0 - 0.45 * vUv.y);
    float crack = 1.0 - smoothstep(w, w + 0.06, abs(x - mid));
    float glow = exp(-abs(x - mid) * 5.0) * 0.5;
    float show = step(z, go) * (1.0 - smoothstep(0.3, 1.0, uK));
    float front = exp(-abs(z - go) * 2.4) * (1.0 - smoothstep(0.2, 0.34, uK)) * (1.0 - smoothstep(0.7, 1.0, abs(x)));
    float a = max(crack, glow) * show + front;
    if (a < 0.02) discard;
    gl_FragColor = vec4(mix(uA, uB, clamp(crack + front, 0.0, 1.0)) * a, clamp(a * 0.7, 0.0, 0.9));
  }
`;
// 舉盾時身前的弧形光牆：平時很淡，挨打時亮起來
const WALL_VERT = /* glsl */`
  varying vec2 vUv; varying vec3 vN, vV;
  void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }
`;
const WALL_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uT, uCharge, uHit, uOwn;
  varying vec2 vUv; varying vec3 vN, vV;
  void main() {
    vec2 q = vec2(vUv.x * 9.0, vUv.y * 5.0); q.x += mod(floor(q.y), 2.0) * 0.5;
    vec2 c = abs(fract(q) - 0.5);
    float line = smoothstep(0.42, 0.5, max(c.x, c.y));
    float rim = smoothstep(0.36, 0.5, abs(vUv.x - 0.5)) + smoothstep(0.4, 0.5, abs(vUv.y - 0.5));
    float sweep = exp(-abs(vUv.y - fract(uT * 0.9)) * 14.0) * 0.4;
    float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
    float side = 1.0 - smoothstep(0.46, 0.5, abs(vUv.x - 0.5));
    float a = (line * 0.3 + rim * 0.28 + sweep * line + fr * 0.2 + 0.05) * (0.55 + 0.6 * uCharge) + uHit * (0.5 + 0.5 * line);
    a *= uLevel * side * mix(1.0, 0.42, uOwn);
    if (a < 0.01) discard;
    gl_FragColor = vec4(mix(uA, uB, clamp(uCharge * 0.8 + uHit, 0.0, 1.0)) * a, a * 0.3);
  }
`;
const C_BLADE = 0x38e0d0, C_IMPACT = 0xffe0a0, C_SHOCK = 0xe8b04a, C_GUARD = 0x6fe6da;

function arcGeometry(r0, r1, span, n = 26) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n - 0.5) * span, s = Math.sin(a), c = Math.cos(a);
    pos.push(s * r0, 0, c * r0, s * r1, 0, c * r1); uv.push(i / n, 0, i / n, 1);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}

export function ironFX(k) {
  const { shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, puff, spark, poly, rnd, clamp, qn, floorAt } = k, TAU = Math.PI * 2;
  const own = o => { disposables.push(o); return o; };
  const col = { blade: new THREE.Color(C_BLADE), impact: new THREE.Color(C_IMPACT), shock: new THREE.Color(C_SHOCK), guard: new THREE.Color(C_GUARD) };
  const slots = (n, geo, name, vert, frag, extra, order = 14) => Array.from({ length: n }, () => {
    const m = shader(name, vert, frag, { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, ...extra() }, { fog: false, side: THREE.DoubleSide });
    const mesh = addMesh(new THREE.Mesh(geo, m), null, order, name); mesh.matrixAutoUpdate = true; mesh.visible = false; mesh.rotation.order = 'YXZ';
    return { mesh, u: m.uniforms, on: false, used: false, age: 0, dur: 1 };
  });
  const arcs = slots(6, own(arcGeometry(0.75, 2.55, 2.5)), 'fx-iron-arc', FLAT_VERT, ARC_FRAG, () => ({ uK: { value: 0 } }));
  const riftGeo = own(new THREE.PlaneGeometry(1.9, 1)); riftGeo.rotateX(-Math.PI / 2); riftGeo.scale(1, 1, -1); riftGeo.translate(0, 0, 0.5);
  const rifts = slots(3, riftGeo, 'fx-iron-rift', FLAT_VERT, RIFT_FRAG, () => ({ uK: { value: 0 }, uLen: { value: 5 } }), 10);
  const wallGeo = own(new THREE.CylinderGeometry(0.98, 0.98, 1.62, 20, 1, true, -1.06, 2.12));
  const walls = slots(4, wallGeo, 'fx-iron-wall', WALL_VERT, WALL_FRAG, () => ({ uLevel: { value: 0 }, uT: { value: 0 }, uCharge: { value: 0 }, uHit: { value: 0 }, uOwn: { value: 0 } }), 15);
  const free = l => l.find(s => !s.on) || l.reduce((a, b) => (b.age > a.age ? b : a));
  const start = (l, dur) => { const s = free(l); s.on = true; s.age = 0; s.dur = dur; s.mesh.visible = true; s.u.uK.value = 0; return s; };
  const paint = (s, a, b) => { s.u.uA.value.copy(a); s.u.uB.value.copy(b); };

  return {
    // 舉盾光牆：每格更新；own＝自己的第一人稱（調淡）
    makeBulwark() {
      const s = walls.find(o => !o.used); if (!s) return { set() {}, flash() {} };
      s.used = true; s.lv = 0;
      return { set(on, pos, yaw, charge = 0, mine = false) {
        s.want = !!on;
        if (on) { if (!s.on) { s.on = true; s.mesh.visible = true; } s.mesh.position.set(pos.x, pos.y + 1.02, pos.z); s.mesh.rotation.y = yaw; s.u.uCharge.value = charge; s.u.uOwn.value = mine ? 1 : 0; paint(s, col.guard, col.impact); }
      }, flash() { s.hit = 1; } };
    },
    ironArc(pos, yaw, side, rage) {
      const s = start(arcs, rage ? 0.2 : 0.27); s.mesh.position.set(pos.x, pos.y + (rage ? 1.12 : 1.04), pos.z);
      s.mesh.rotation.set(rage ? 0.1 : -0.05, yaw, (side ? -1 : 1) * (rage ? 0.55 : 0.2)); s.mesh.scale.set(side ? -1 : 1, 1, 1);
      paint(s, rage ? col.blade : PAL.steel, rage ? PAL.white : col.impact);
    },
    ironHit(pos, dir, big = 1, rage = false) {
      const { x, y, z } = pos, c = rage ? col.blade : col.impact;
      begin(T.STAR4, BILLBOARD, c, 1); at(x, y, z); E.s0 = 0.4 * big; E.s1 = 1.5 * big; E.life = 0.16; E.rot = rnd(TAU); E.add = 0.7; emit();
      poly(x, y, z, { x: dir.x, y: 0, z: dir.z }, 0.15, 0.95 * big, 0.2, c, { sides: 8, px: 4, film: 0.4 });
      for (let i = 0, n = qn(8 + 8 * big); i < n; i++) { const v = rnd(2, 8) * big; spark(x, y, z, dir.x * v + rnd(-3, 3), rnd(0, 6), dir.z * v + rnd(-3, 3), 0.05, 8, rnd(0.16, 0.36), i % 3 ? c : PAL.white, -14); }
    },
    guardBlock(pos, dir) {
      const { x, y, z } = pos;
      begin(T.GLOW, BILLBOARD, col.guard, 0.8); at(x, y, z); E.s0 = 0.3; E.s1 = 1.1; E.life = 0.16; E.add = 0.7; emit();
      for (let i = 0, n = qn(9); i < n; i++) spark(x, y, z, dir.x * rnd(2, 6) + rnd(-3, 3), rnd(0, 5), dir.z * rnd(2, 6) + rnd(-3, 3), 0.045, 8, rnd(0.14, 0.3), i % 2 ? PAL.steel : col.impact, -16);
    },
    // 直線震波：裂縫往前竄，碎石與塵土依序噴起
    quakeWave(pos, dir, yaw, len) {
      const y0 = floorAt(pos.x, pos.y + 0.4, pos.z), y = y0 > pos.y - 1 ? y0 : pos.y, s = start(rifts, 0.95);
      s.mesh.position.set(pos.x, y + 0.045, pos.z); s.mesh.rotation.y = yaw; s.mesh.scale.set(1, 1, len); s.u.uLen.value = len; paint(s, col.shock, col.impact);
      poly(pos.x, y + 0.08, pos.z, { x: 0, y: 1, z: 0 }, 0.3, 2.1, 0.32, col.impact, { sides: 12, px: 4, film: 0.4 });
      const rx = -dir.z, rz = dir.x;
      for (let i = 0, n = Math.ceil(len / 0.6); i < n; i++) {
        const d = 0.4 + i * 0.6, x = pos.x + dir.x * d, z = pos.z + dir.z * d, gy = Math.max(y - 0.6, floorAt(x, y + 0.6, z)), delay = i * 0.024;
        if (gy < y - 1.2) break;
        for (const k of [-1, 1]) puff(x + rx * 0.35 * k, gy + 0.12, z + rz * 0.35 * k, rx * k * rnd(0.8, 2.2), rnd(1.4, 3.4), rz * k * rnd(0.8, 2.2), 0.28, rnd(0.8, 1.3), rnd(0.4, 0.65), i % 2 ? PAL.dust : PAL.dustDark, 0.75, delay);
        for (let j = 0, m = qn(3); j < m; j++) spark(x + rnd(-0.4, 0.4), gy + 0.1, z + rnd(-0.4, 0.4), dir.x * 2 + rnd(-2, 2), rnd(4, 9), dir.z * 2 + rnd(-2, 2), 0.06, 6, rnd(0.22, 0.42), j % 2 ? col.shock : col.impact, -16, 1.6, delay);
      }
    },
    // 碎甲怒吼：一圈氣浪加往上竄的火花
    rageBurst(pos) {
      const { x, z } = pos, y = pos.y;
      begin(T.GLOW, BILLBOARD, col.blade, 0.9); at(x, y + 1.1, z); E.s0 = 0.8; E.s1 = 4.2; E.life = 0.34; E.add = 0.75; emit();
      for (let i = 0; i < 3; i++) poly(x, y + 0.1 + i * 0.5, z, { x: 0, y: 1, z: 0 }, 0.4, 3.2 - i * 0.6, 0.36 + i * 0.08, i % 2 ? col.impact : col.blade, { sides: 14, px: 5 - i, film: 0.4, delay: i * 0.04 });
      for (let i = 0, n = qn(26); i < n; i++) { const a = rnd(TAU), v = rnd(2, 8); spark(x + Math.cos(a) * 0.4, y + rnd(0.3, 1.5), z + Math.sin(a) * 0.4, Math.cos(a) * v, rnd(2, 10), Math.sin(a) * v, 0.06, 8, rnd(0.3, 0.6), i % 3 ? col.blade : col.impact, -10); }
      for (let i = 0, n = qn(10); i < n; i++) { const a = (i / n) * TAU; puff(x + Math.cos(a) * 0.5, y + 0.15, z + Math.sin(a) * 0.5, Math.cos(a) * 4, rnd(0.4, 1.4), Math.sin(a) * 4, 0.35, 1.2, 0.5, PAL.dust, 0.7); }
    },
    // 狂怒期間刀刃邊緣飄落的火花
    bladeEmber(p) { spark(p.x, p.y, p.z, rnd(-0.7, 0.7), rnd(0.2, 1.8), rnd(-0.7, 0.7), 0.035, 5, rnd(0.18, 0.34), Math.random() < 0.3 ? PAL.white : col.blade, -4, 1.5); },

    _ironTick(dt) {
      for (const l of [arcs, rifts]) for (const s of l) if (s.on) { s.age += dt; s.u.uK.value = clamp(s.age / s.dur, 0, 1); if (s.age >= s.dur) { s.on = false; s.mesh.visible = false; } }
      for (const s of walls) if (s.on) {
        s.lv = clamp((s.lv || 0) + (s.want ? dt * 9 : -dt * 8), 0, 1); s.hit = Math.max(0, (s.hit || 0) - dt * 5);
        s.u.uLevel.value = s.lv; s.u.uHit.value = s.hit; s.u.uT.value = (s.u.uT.value + dt) % 100;
        if (s.lv <= 0 && !s.want) { s.on = false; s.mesh.visible = false; }
      }
    },
    _ironReset() { for (const l of [arcs, rifts, walls]) for (const s of l) { s.on = s.want = false; s.lv = s.hit = 0; s.mesh.visible = false; } },
    _ironColors(c = {}) { col.blade.set(c.blade || C_BLADE); col.impact.set(c.impact || C_IMPACT); col.shock.set(c.shock || C_SHOCK); col.guard.set(c.guard || C_GUARD); },
  };
}
