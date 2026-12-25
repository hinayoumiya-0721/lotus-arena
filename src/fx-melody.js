// 旋律歌者的特效：音符飛彈、和弦震波、安可護罩、謝幕曲音浪、魅惑標記與腳下的節奏圈。
// 全部是低面數幾何加上簡單著色器，不用貼圖。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const VERT = /* glsl */`
  varying vec2 vUv; varying vec3 vN, vV, vP;
  void main() { vUv = uv; vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }
`;
// 實心的低面數小物（音符、愛心）：依面的方向分出明暗，邊緣一圈亮
const SOLID_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel;
  varying vec3 vN, vV;
  void main() {
    vec3 n = normalize(cross(dFdx(vV), dFdy(vV))); float l = abs(n.z), up = 0.5 + 0.5 * n.y;
    vec3 c = mix(uA, uB, clamp(up * 0.55 + pow(1.0 - l, 2.0) * 0.8, 0.0, 1.0));
    gl_FragColor = vec4(c * (0.75 + 0.5 * l) * uLevel, 0.94 * uLevel);
  }
`;
// 護罩：六角格＋往上掃的聲波紋；own＝自己的第一人稱，調淡
const DOME_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uT, uHit, uOwn, uFull;
  varying vec2 vUv; varying vec3 vN, vV, vP;
  void main() {
    float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
    float y = vP.y * 0.5 + 0.5, band = smoothstep(0.42, 0.5, abs(fract(y * 5.0 - uT * 0.9) - 0.5));
    float a = fr * 0.5 + band * (0.16 + 0.3 * fr) + uHit * (0.25 + 0.5 * band);
    a *= uLevel * mix(1.0, 0.3, uOwn) * (0.6 + 0.4 * uFull);
    if (a < 0.012) discard;
    gl_FragColor = vec4(mix(uA, uB, clamp(band * 0.6 + uHit, 0.0, 1.0)) * a, a * 0.3);
  }
`;
// 扇形音浪：地面是一圈圈往外的波紋，直立的弧面是聲波前緣
const FAN_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uGo, uT;
  varying vec2 vUv;
  void main() {
    float r = vUv.y * uGo, back = uGo - r, side = abs(vUv.x - 0.5) * 2.0;
    float ring = smoothstep(0.3, 0.5, abs(fract(r * 0.62 - uT * 1.6) - 0.5));
    float a = exp(-back * 0.42) * (0.16 + 0.55 * ring) + exp(-back * 3.0) * 0.9 + smoothstep(0.93, 1.0, side) * exp(-back * 0.3) * 0.5;
    a *= uLevel * smoothstep(0.0, 0.8, r);
    if (a < 0.015) discard;
    gl_FragColor = vec4(mix(uA, uB, clamp(ring * 0.7 + exp(-back * 2.0), 0.0, 1.0)) * a, a * 0.5);
  }
`;
const FRONT_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uT;
  varying vec2 vUv;
  void main() {
    float n = floor(vUv.x * 22.0), h = 0.45 + 0.5 * abs(sin(n * 1.7 + uT * 9.0) * cos(n * 0.6 - uT * 5.0));      // 像音量表一樣高低起伏的柱子
    float gap = smoothstep(0.06, 0.14, abs(fract(vUv.x * 22.0) - 0.5) * -1.0 + 0.5), on = step(vUv.y, h);
    float a = on * gap * (0.35 + 0.65 * vUv.y / h) + on * exp(-(h - vUv.y) * 16.0) * gap * 0.6;
    a *= uLevel;
    if (a < 0.015) discard;
    gl_FragColor = vec4(mix(uA, uB, vUv.y / h) * a, a * 0.6);
  }
`;
// 腳下的節奏圈：每一層亮半圈，滿層整圈亮並往外擴散
const BEAT_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uN, uT;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0; float r = length(p), g = atan(p.y, p.x) / 6.28318 + 0.5, full = step(1.5, uN);
    float half2 = mod(floor(g * 2.0), 2.0), lit = max(full, step(0.5, uN) * step(half2, 0.5)), gap = smoothstep(0.0, 0.03, abs(fract(g * 2.0) - 0.5) * -1.0 + 0.5);
    float band = smoothstep(0.05, 0.02, abs(r - 0.72)) * lit * gap, wave = smoothstep(0.05, 0.0, abs(r - mix(0.72, 1.0, fract(uT * 1.3)))) * (1.0 - fract(uT * 1.3)) * full;
    float dash = smoothstep(0.03, 0.01, abs(r - 0.58)) * step(0.4, fract(g * 12.0 + uT * 0.3)) * full;
    float a = (band * (0.55 + 0.45 * full) + wave * 0.8 + dash * 0.7 + full * exp(-r * r * 5.0) * 0.16) * uLevel;
    if (a < 0.015) discard;
    gl_FragColor = vec4(mix(uA, uB, full * 0.7) * a, a * 0.45);
  }
`;
const C_NOTE = 0x2fc6e8, C_GOLD = 0xe8f6ff, C_AEGIS = 0x5fd8f0, C_WAVE = 0x3fb8ff, C_CHARM = 0xff7ab8;

function noteGeometry() {
  const box = (w, h, d, x, y, z, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateZ(rz); g.translate(x, y, z); return g.toNonIndexed(); };
  const head = x => { const g = new THREE.OctahedronGeometry(0.13, 0); g.scale(1.15, 0.85, 0.7); g.rotateZ(0.35); g.translate(x, -0.2, 0); return g; };
  const g = mergeGeometries([head(-0.17), head(0.17), box(0.04, 0.42, 0.05, -0.055, 0.02, 0), box(0.04, 0.42, 0.05, 0.285, 0.08, 0), box(0.4, 0.1, 0.055, 0.115, 0.255, 0, 0.17)]);
  return g;
}
function heartGeometry() {
  const s = new THREE.Shape(); s.moveTo(0, -0.24); s.lineTo(-0.24, 0.02); s.lineTo(-0.23, 0.16); s.lineTo(-0.12, 0.23); s.lineTo(0, 0.13); s.lineTo(0.12, 0.23); s.lineTo(0.23, 0.16); s.lineTo(0.24, 0.02); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.035, bevelSegments: 1, steps: 1 }); g.translate(0, 0, -0.035); return g;
}
function fanGeometry(half, n = 20) {      // 單位扇形：u 是角度、v 是半徑
  const pos = [], uv = [], idx = [], rows = 6;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) { const a = (i / n - 0.5) * 2 * half, r = j / rows; pos.push(Math.sin(a) * r, 0, Math.cos(a) * r); uv.push(i / n, r); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i; idx.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function melodyFX(k) {
  const { shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, spark, poly, rnd, clamp, qn, floorAt, camPos } = k, TAU = Math.PI * 2, HALF = 0.44, UP = { x: 0, y: 1, z: 0 };
  const own = o => { disposables.push(o); return o; };
  const col = { note: new THREE.Color(C_NOTE), gold: new THREE.Color(C_GOLD), aegis: new THREE.Color(C_AEGIS), finale: new THREE.Color(C_WAVE), charm: new THREE.Color(C_CHARM) };
  const slots = (n, geo, name, frag, extra = {}, order = 14) => Array.from({ length: n }, () => {
    const m = shader(name, VERT, frag, { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uLevel: { value: 0 }, uT: { value: 0 }, ...Object.fromEntries(Object.entries(extra).map(([q, v]) => [q, { value: v }])) }, { fog: false, side: THREE.DoubleSide });
    const mesh = addMesh(new THREE.Mesh(geo, m), null, order, name); mesh.matrixAutoUpdate = true; mesh.visible = false; mesh.rotation.order = 'YXZ';
    return { mesh, u: m.uniforms, used: false, lv: 0, age: 0 };
  });
  const noteGeo = own(noteGeometry());
  const notes = slots(8, noteGeo, 'fx-melody-note', SOLID_FRAG);
  const domes = slots(4, own(new THREE.IcosahedronGeometry(1, 2)), 'fx-melody-dome', DOME_FRAG, { uHit: 0, uOwn: 0, uFull: 1 }, 15);
  const fans = slots(4, own(fanGeometry(HALF)), 'fx-melody-fan', FAN_FRAG, { uGo: 1 }, 10);
  const fronts = slots(4, own(new THREE.CylinderGeometry(1, 1, 1, 22, 1, true, -HALF, HALF * 2)), 'fx-melody-front', FRONT_FRAG);
  const hearts = slots(4, own(heartGeometry()), 'fx-melody-heart', SOLID_FRAG, {}, 16);
  const beatGeo = own(new THREE.PlaneGeometry(2, 2)); beatGeo.rotateX(-Math.PI / 2);
  const beats = slots(4, beatGeo, 'fx-melody-beat', BEAT_FRAG, { uN: 0 }, 9);
  const all = [notes, domes, fans, fronts, hearts, beats];
  const paint = (s, a, b) => { s.u.uA.value.copy(a); s.u.uB.value.copy(b); };
  const take = l => { const s = l.find(q => !q.used); if (s) s.used = true; return s; };
  const show = (s, on) => { if (on && !s.mesh.visible) s.age = 0; s.mesh.visible = on; };
  // 飄出去的小音符：用星形粒子帶一點旋轉
  const twinkle = (x, y, z, n, v, c, life = 0.5) => { for (let i = 0; i < n; i++) { const a = rnd(TAU); begin(i % 2 ? T.STAR4 : T.DOT, BILLBOARD, i % 3 ? c : PAL.white, 1); at(x + Math.cos(a) * 0.2, y + rnd(-0.2, 0.3), z + Math.sin(a) * 0.2); E.vx = Math.cos(a) * rnd(0.4, 1) * v; E.vz = Math.sin(a) * rnd(0.4, 1) * v; E.vy = rnd(0.4, 2.4); E.s0 = rnd(0.12, 0.26); E.s1 = 0.02; E.life = rnd(0.6, 1) * life; E.drag = 2.5; E.rot = rnd(TAU); E.spin = rnd(-3, 3); E.add = 0.6; emit(); } };

  return {
    makeNote() {
      const s = take(notes); if (!s) return { set() {} };
      return { set(on, pos, vel, big = false) {
        show(s, !!on); if (!on) return;
        s.mesh.position.set(pos.x, pos.y, pos.z); s.mesh.rotation.set(0, Math.atan2(vel.x, vel.z) + Math.sin(s.age * 16) * 0.5, Math.sin(s.age * 22) * 0.25); s.mesh.scale.setScalar((big ? 1.35 : 0.95) * clamp(0.5 + s.age * 10, 0, 1));
        s.u.uLevel.value = 1; paint(s, big ? col.gold : col.note, big ? PAL.white : col.gold);
        const l = Math.hypot(vel.x, vel.y, vel.z) || 1, k0 = big ? 1.5 : 1;
        for (let i = 0; i < (big ? 2 : 1); i++) spark(pos.x + rnd(-0.06, 0.06), pos.y + rnd(-0.06, 0.06), pos.z + rnd(-0.06, 0.06), (-vel.x / l) * 3, (-vel.y / l) * 3 + rnd(-0.4, 0.4), (-vel.z / l) * 3, 0.055 * k0, 9, 0.2 * k0, Math.random() < 0.6 ? col.gold : col.note, 0, 2);
      } };
    },
    makeAegis() {
      const s = take(domes); if (!s) return { set() {}, flash() {} };
      return { set(on, pos, full = 1, mine = false) {
        s.want = !!on; if (!on) return; show(s, true);
        s.mesh.position.set(pos.x, pos.y + 0.98, pos.z); s.u.uFull.value = full; s.u.uOwn.value = mine ? 1 : 0; paint(s, col.aegis, col.gold);
        if (!mine && Math.random() < 0.12) { const a = rnd(TAU); twinkle(pos.x + Math.cos(a) * 0.9, pos.y + rnd(0.2, 1.7), pos.z + Math.sin(a) * 0.9, 1, 0.3, col.gold); }
      }, flash() { s.hit = 1; } };
    },
    makeWave() {
      const s = take(fans), f = take(fronts); if (!s || !f) return { set() {} };
      return { set(on, pos, yaw, go, range, big) {
        show(s, !!on); show(f, !!on); if (!on) return;
        const y = floorAt(pos.x, pos.y + 0.4, pos.z), g = y > pos.y - 1.5 ? y : pos.y, fade = clamp((range - go) / 2.2, 0.25, 1), h = (big ? 2.7 : 2.3) * clamp(go / 3, 0.35, 1);
        s.mesh.position.set(pos.x, g + 0.06, pos.z); s.mesh.rotation.y = yaw; s.mesh.scale.set(go, 1, go); s.u.uGo.value = go; s.u.uLevel.value = fade; paint(s, col.finale, col.gold);
        f.mesh.position.set(pos.x, g + h / 2, pos.z); f.mesh.rotation.y = yaw; f.mesh.scale.set(go, h, go); f.u.uLevel.value = fade; paint(f, col.finale, col.gold);
        if (Math.random() < 0.8) { const a = yaw + rnd(-HALF, HALF), x = pos.x + Math.sin(a) * go, z = pos.z + Math.cos(a) * go; spark(x, g + rnd(0.3, 2), z, Math.sin(a) * 5, rnd(0, 3), Math.cos(a) * 5, 0.06, 6, 0.3, Math.random() < 0.5 ? col.gold : col.finale, -2, 2); }
      } };
    },
    // 頭頂的愛心與繞著轉的音符
    makeCharm() {
      const s = take(hearts); if (!s) return { set() {} };
      return { set(on, pos, h = 1.8) {
        show(s, !!on); if (!on) return;
        const pop = clamp(s.age * 7, 0, 1), beat = 1 + 0.12 * Math.max(0, Math.sin(s.age * 9));
        s.mesh.position.set(pos.x, pos.y + h + 0.42 + Math.sin(s.age * 4) * 0.04, pos.z); s.mesh.rotation.y = Math.atan2(camPos.x - pos.x, camPos.z - pos.z) + Math.sin(s.age * 3.4) * 0.7; s.mesh.scale.setScalar(pop * beat * 1.15); s.u.uLevel.value = 1; paint(s, col.charm, PAL.white);
        if (Math.random() < 0.3) { const a = s.age * 5; begin(T.STAR4, BILLBOARD, Math.random() < 0.5 ? col.charm : col.gold, 1); at(pos.x + Math.cos(a) * 0.45, pos.y + h + 0.35, pos.z + Math.sin(a) * 0.45); E.vy = 0.7; E.s0 = 0.2; E.s1 = 0.03; E.life = 0.5; E.rot = rnd(TAU); E.add = 0.5; emit(); }
      } };
    },
    makeBeat() {
      const s = take(beats); if (!s) return { set() {} };
      return { set(on, pos, n = 0) { s.want = !!on && n > 0; if (!s.want) return; show(s, true); s.mesh.position.set(pos.x, floorAt(pos.x, pos.y + 0.4, pos.z) + 0.035, pos.z); s.mesh.scale.setScalar(0.95); s.u.uN.value = n; paint(s, col.note, col.gold); } };
    },
    noteCast(pos, dir, big) {
      const { x, y, z } = pos;
      poly(x, y, z, dir, 0.08, big ? 0.6 : 0.34, 0.2, col.gold, { sides: 8, px: big ? 4 : 2.6 }); if (big) poly(x, y, z, dir, 0.1, 0.9, 0.26, col.note, { sides: 8, px: 2.4, delay: 0.04 });
      for (let i = 0, n = qn(big ? 8 : 4); i < n; i++) spark(x, y, z, dir.x * rnd(3, 8) + rnd(-1.6, 1.6), dir.y * 5 + rnd(-1, 2), dir.z * rnd(3, 8) + rnd(-1.6, 1.6), 0.04, 6, rnd(0.12, 0.24), i % 2 ? col.gold : col.note, -3);
    },
    noteHit(pos, n) {
      const { x, y, z } = pos;
      begin(T.STAR4, BILLBOARD, col.gold, 1); at(x, y, z); E.s0 = 0.3; E.s1 = 0.95; E.life = 0.15; E.rot = rnd(TAU); E.add = 0.7; emit();
      poly(x, y, z, n, 0.1, 0.62, 0.22, col.note, { sides: 8, px: 3, film: 0.3 }); twinkle(x, y, z, qn(5), 2.6, col.gold, 0.4);
    },
    // 強化版的和弦震波：三圈低面數音波環
    chordBurst(pos, radius) {
      const { x, y, z } = pos;
      begin(T.GLOW, BILLBOARD, col.gold, 0.9); at(x, y, z); E.s0 = 0.6; E.s1 = radius * 1.5; E.life = 0.24; E.add = 0.75; emit();
      for (let i = 0; i < 3; i++) { poly(x, y, z, UP, 0.3, radius * (1 - i * 0.16), 0.36 + i * 0.05, i % 2 ? col.note : col.gold, { sides: 12, px: 5 - i, film: i ? 0 : 0.35, delay: i * 0.05 }); poly(x, y, z, null, 0.2, radius * (0.9 - i * 0.2), 0.3, i % 2 ? col.gold : col.note, { sides: 12, px: 3, delay: i * 0.05 }); }
      twinkle(x, y, z, qn(14), 6, col.gold, 0.6);
    },
    aegisOpen(pos, big, radius) {
      const { x, z } = pos, y = floorAt(x, pos.y + 0.4, z);
      for (let i = 0; i < 3; i++) poly(x, y + 0.12 + i * 0.55, z, UP, 0.4, 1.35, 0.4, i % 2 ? col.gold : col.aegis, { sides: 10, px: 3, move: 0.6, delay: i * 0.06 });
      if (!big) return;
      for (let i = 0; i < 2; i++) poly(x, y + 0.5 + i * 0.6, z, UP, 0.6, radius, 0.3, col.gold, { sides: 12, px: 6 - i * 2, film: 0.5, delay: i * 0.05 }); twinkle(x, y + 1, z, qn(16), 6, col.gold, 0.6);
    },
    aegisBreak(pos) { const { x, y, z } = pos; for (let i = 0, n = qn(14); i < n; i++) { const a = rnd(TAU), v = rnd(2, 5); spark(x + Math.cos(a) * 0.8, y + rnd(0.2, 1.8), z + Math.sin(a) * 0.8, Math.cos(a) * v, rnd(0, 3), Math.sin(a) * v, 0.06, 4, rnd(0.2, 0.4), i % 2 ? col.aegis : col.gold, -10); } poly(x, y + 1, z, null, 0.8, 1.5, 0.25, col.aegis, { sides: 10, px: 3 }); },
    wardHit(pos) { const { x, y, z } = pos; begin(T.STAR4, BILLBOARD, col.gold, 0.9); at(x, y, z); E.s0 = 0.25; E.s1 = 0.8; E.life = 0.14; E.rot = rnd(TAU); E.add = 0.7; emit(); poly(x, y, z, null, 0.1, 0.5, 0.2, col.aegis, { sides: 8, px: 3 }); },
    finaleOpen(pos, yaw, big) {
      const { x, z } = pos, y = floorAt(x, pos.y + 0.4, z), dx = Math.sin(yaw), dz = Math.cos(yaw);
      for (let i = 0; i < 4; i++) poly(x + dx * 0.6, y + 1.2, z + dz * 0.6, { x: dx, y: 0, z: dz }, 0.3, 1.8 + i * 0.5, 0.36, i % 2 ? col.gold : col.finale, { sides: 12, px: 5 - i * 0.8, move: 7, delay: i * 0.05, film: i ? 0 : 0.3 });
      poly(x, y + 0.08, z, UP, 0.4, big ? 3 : 2.3, 0.5, col.gold, { sides: 16, px: 4 }); twinkle(x + dx, y + 1.3, z + dz, qn(20), 6, col.gold, 0.7);
    },
    charmPop(pos, h) { const { x, y, z } = pos; poly(x, y + h * 0.6, z, null, 0.2, 1.1, 0.3, col.charm, { sides: 8, px: 4 }); twinkle(x, y + h, z, qn(12), 2.6, col.charm, 0.6); },
    encoreReady(pos) { const { x, y, z } = pos; for (let i = 0; i < 2; i++) poly(x, floorAt(x, y + 0.4, z) + 0.1 + i * 0.4, z, UP, 0.3, 1.05, 0.4, col.gold, { sides: 12, px: 4, move: 1.2, delay: i * 0.08 }); twinkle(x, y + 1, z, qn(8), 1.6, col.gold, 0.6); },

    _melodyTick(dt) {
      for (const l of all) for (const s of l) if (s.mesh.visible) { s.age += dt; s.u.uT.value = (s.u.uT.value + dt) % 100; }
      for (const s of domes) if (s.mesh.visible) { s.lv = clamp(s.lv + (s.want ? dt * 8 : -dt * 6), 0, 1); s.hit = Math.max(0, (s.hit || 0) - dt * 5); s.u.uHit.value = s.hit; s.u.uLevel.value = s.lv; s.mesh.scale.set(1.02, 1.12, 1.02).multiplyScalar(0.7 + 0.3 * s.lv); s.mesh.rotation.y += dt * 0.7; if (s.lv <= 0 && !s.want) s.mesh.visible = false; }
      for (const s of beats) if (s.mesh.visible) { s.lv = clamp(s.lv + (s.want ? dt * 6 : -dt * 8), 0, 1); s.u.uLevel.value = s.lv; if (s.lv <= 0 && !s.want) s.mesh.visible = false; }
    },
    _melodyReset() { for (const l of all) for (const s of l) { s.want = false; s.lv = s.hit = 0; s.mesh.visible = false; } },
    _melodyColors(c = {}) { col.note.set(c.note || C_NOTE); col.gold.set(c.gold || C_GOLD); col.aegis.set(c.aegis || C_AEGIS); col.finale.set(c.finale || C_WAVE); col.charm.set(c.charm || C_CHARM); },
  };
}
