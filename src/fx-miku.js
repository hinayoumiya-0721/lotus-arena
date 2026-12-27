// 初音未來的特效：高速旋轉大蔥飛彈、腳下青色音符節奏微光環、超高速電子音浪光束。
// 全部是低面數純幾何加上簡單著色器，不用貼圖。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const VERT = /* glsl */`
  varying vec2 vUv; varying vec3 vN, vV, vP;
  void main() { vUv = uv; vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }
`;
const SOLID_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel;
  varying vec3 vN, vV;
  void main() {
    vec3 n = normalize(cross(dFdx(vV), dFdy(vV))); float l = abs(n.z), up = 0.5 + 0.5 * n.y;
    vec3 c = mix(uA, uB, clamp(up * 0.55 + pow(1.0 - l, 2.0) * 0.75, 0.0, 1.0));
    gl_FragColor = vec4(c * (0.8 + 0.45 * l) * uLevel, 0.96 * uLevel);
  }
`;
// 腳下節奏微光環：1~3 層亮對應扇區；滿 4 層（或加速中）整圈發光並往外擴散青色波紋
const BEAT_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uN, uFull, uT;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0; float r = length(p), g = atan(p.y, p.x) / 6.28318 + 0.5;
    float q = floor(g * 4.0) / 4.0;
    float lit = max(uFull, step(q + 0.01, uN / 4.0));
    float gap = smoothstep(0.0, 0.025, abs(fract(g * 4.0) - 0.5) * -1.0 + 0.5);
    float band = smoothstep(0.055, 0.018, abs(r - 0.72)) * lit * gap;
    float wave = smoothstep(0.05, 0.0, abs(r - mix(0.72, 1.0, fract(uT * 1.8)))) * (1.0 - fract(uT * 1.8)) * uFull;
    float eq = smoothstep(0.03, 0.01, abs(r - 0.56)) * step(0.45, fract(g * 16.0 + uT * 0.8)) * (0.35 + 0.65 * uFull);
    float a = (band * (0.58 + 0.42 * uFull) + wave * 0.85 + eq * 0.65 + uFull * exp(-r * r * 5.2) * 0.22) * uLevel;
    if (a < 0.015) discard;
    gl_FragColor = vec4(mix(uA, uB, uFull * 0.55 + wave * 0.35) * a, a * 0.5);
  }
`;
// 超高速電子音浪外鞘：高頻等化條紋＋前衝能量波
const BEAM_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uT, uAmp;
  varying vec2 vUv; varying vec3 vN, vV;
  void main() {
    float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.4);
    float wave = 0.5 + 0.5 * sin(vUv.y * 42.0 - uT * 38.0);
    float stripe = smoothstep(0.25, 0.85, sin(vUv.x * 24.0 + uT * 12.0));
    float endFade = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
    float a = (0.35 + 0.48 * wave + 0.32 * fr + 0.25 * stripe) * endFade * uLevel;
    if (a < 0.015) discard;
    vec3 col = mix(uA, uB, clamp(wave * 0.65 + fr * 0.3 + uAmp * 0.25, 0.0, 1.0));
    gl_FragColor = vec4(col * (1.2 + uAmp * 0.5) * a, a * 0.65);
  }
`;
const C_CYAN = 0x39c5bb, C_HI = 0xa8fff8, C_GREEN = 0x58ba4c, C_WHITE = 0xf4fff6, C_NOTE = 0x4ef0e4;

function leekProjectileGeo() {
  // 低面數大蔥：白根＋綠葉分叉，沿 Z 軸對齊方便高速滾轉
  const stalk = new THREE.CylinderGeometry(0.046, 0.040, 0.62, 6);
  stalk.rotateX(Math.PI / 2);
  stalk.translate(0, 0, -0.08);
  const f1 = new THREE.CylinderGeometry(0.026, 0.036, 0.42, 5);
  f1.rotateX(Math.PI / 2); f1.rotateY(0.32); f1.translate(0.08, 0.02, 0.34);
  const f2 = new THREE.CylinderGeometry(0.028, 0.038, 0.46, 5);
  f2.rotateX(Math.PI / 2); f2.rotateY(-0.04); f2.translate(0.0, 0.04, 0.36);
  const f3 = new THREE.CylinderGeometry(0.024, 0.034, 0.39, 5);
  f3.rotateX(Math.PI / 2); f3.rotateY(-0.34); f3.translate(-0.08, -0.02, 0.32);
  return mergeGeometries([stalk.toNonIndexed(), f1.toNonIndexed(), f2.toNonIndexed(), f3.toNonIndexed()]);
}

export function mikuFX(k) {
  const { shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, spark, poly, rnd, clamp, floorAt } = k;
  const TAU = Math.PI * 2, UP = { x: 0, y: 1, z: 0 }, _dir = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();
  const own = o => { disposables.push(o); return o; };
  const col = { cyan: new THREE.Color(C_CYAN), hi: new THREE.Color(C_HI), green: new THREE.Color(C_GREEN), white: new THREE.Color(C_WHITE), note: new THREE.Color(C_NOTE) };

  const slots = (n, geo, name, frag, extra = {}, order = 14) => Array.from({ length: n }, () => {
    const m = shader(name, VERT, frag, { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uLevel: { value: 0 }, uT: { value: 0 }, ...Object.fromEntries(Object.entries(extra).map(([q, v]) => [q, { value: v }])) }, { fog: false, side: THREE.DoubleSide });
    const mesh = addMesh(new THREE.Mesh(geo, m), null, order, name);
    mesh.matrixAutoUpdate = true; mesh.visible = false; mesh.rotation.order = 'YXZ';
    return { mesh, u: m.uniforms, used: false, lv: 0, age: 0 };
  });

  const leeks = slots(10, own(leekProjectileGeo()), 'fx-miku-leek', SOLID_FRAG);
  const beatGeo = own(new THREE.PlaneGeometry(2.1, 2.1)); beatGeo.rotateX(-Math.PI / 2);
  const beats = slots(4, beatGeo, 'fx-miku-beat', BEAT_FRAG, { uN: 0, uFull: 0 }, 9);
  const beamOuterGeo = own(new THREE.CylinderGeometry(0.46, 0.24, 1, 12, 1, true)); beamOuterGeo.translate(0, 0.5, 0);
  const beamCoreGeo = own(new THREE.CylinderGeometry(0.16, 0.10, 1, 8, 1, true)); beamCoreGeo.translate(0, 0.5, 0);
  const sonicOut = slots(4, beamOuterGeo, 'fx-miku-sonic-out', BEAM_FRAG, { uAmp: 0 }, 15);
  const sonicCore = slots(4, beamCoreGeo, 'fx-miku-sonic-core', BEAM_FRAG, { uAmp: 0 }, 16);
  const all = [leeks, beats, sonicOut, sonicCore];
  const take = l => { const s = l.find(q => !q.used); if (s) s.used = true; return s; };
  const paint = (s, a, b) => { s.u.uA.value.copy(a); s.u.uB.value.copy(b); };
  const show = (s, on) => { if (on && !s.mesh.visible) s.age = 0; s.mesh.visible = on; };

  const noteSpark = (x, y, z, n, v, c, life = 0.45) => {
    for (let i = 0; i < n; i++) {
      const a = rnd(TAU);
      begin(i % 2 ? T.STAR4 : T.DOT, BILLBOARD, i % 3 ? c : PAL.white, 1);
      at(x + Math.cos(a) * 0.16, y + rnd(-0.18, 0.24), z + Math.sin(a) * 0.16);
      E.vx = Math.cos(a) * rnd(0.4, 1) * v; E.vz = Math.sin(a) * rnd(0.4, 1) * v; E.vy = rnd(0.5, 2.2);
      E.s0 = rnd(0.11, 0.22); E.s1 = 0.02; E.life = rnd(0.55, 1) * life; E.drag = 2.6; E.rot = rnd(TAU); E.spin = rnd(-4, 4); E.add = 0.65;
      emit();
    }
  };

  return {
    makeLeek() {
      const s = take(leeks); if (!s) return { set() {} };
      return {
        set(on, pos, vel, amp = false) {
          show(s, !!on); if (!on) return;
          s.mesh.position.set(pos.x, pos.y, pos.z);
          const yaw = Math.atan2(vel.x, vel.z);
          const horiz = Math.hypot(vel.x, vel.z) || 0.01;
          const pitch = -Math.atan2(vel.y, horiz);
          s.mesh.rotation.set(pitch, yaw, s.age * 28);   // 高速旋轉大蔥
          s.mesh.scale.setScalar((amp ? 1.28 : 1.0) * clamp(0.6 + s.age * 8, 0, 1));
          s.u.uLevel.value = 1;
          paint(s, amp ? col.hi : col.white, amp ? col.cyan : col.green);
          const l = Math.hypot(vel.x, vel.y, vel.z) || 1;
          spark(pos.x + rnd(-0.08, 0.08), pos.y + rnd(-0.08, 0.08), pos.z + rnd(-0.08, 0.08),
            (-vel.x / l) * 3.5, (-vel.y / l) * 3.5 + rnd(-0.4, 0.4), (-vel.z / l) * 3.5,
            amp ? 0.068 : 0.048, 8, 0.22, Math.random() < (amp ? 0.75 : 0.5) ? col.hi : col.cyan, 0, 2);
        },
      };
    },
    makeMikuBeat() {
      const s = take(beats); if (!s) return { set() {} };
      return {
        set(on, pos, n = 0, full = false) {
          s.want = !!on && (n > 0 || full); if (!s.want) return;
          show(s, true);
          s.mesh.position.set(pos.x, floorAt(pos.x, pos.y + 0.4, pos.z) + 0.035, pos.z);
          s.u.uN.value = n; s.u.uFull.value = full ? 1 : 0;
          paint(s, col.cyan, col.hi);
        },
      };
    },
    makeMikuSonic() {
      const o = take(sonicOut), c = take(sonicCore);
      if (!o || !c) return { set() {} };
      return {
        set(on, from, to, amp = false) {
          show(o, !!on); show(c, !!on); if (!on) return;
          _dir.set(to.x - from.x, to.y - from.y, to.z - from.z);
          const len = Math.max(0.5, _dir.length());
          _dir.divideScalar(len);
          _q.setFromUnitVectors(_up, _dir);
          for (const [s, sc] of [[o, amp ? 1.24 : 1.0], [c, amp ? 1.18 : 1.0]]) {
            s.mesh.position.set(from.x, from.y, from.z);
            s.mesh.quaternion.copy(_q);
            s.mesh.scale.set(sc, len, sc);
            s.u.uLevel.value = 1;
            s.u.uAmp.value = amp ? 1 : 0;
            paint(s, s === c ? col.white : col.cyan, col.hi);
          }
          // 沿著音浪軸線噴射高頻音符與閃星粒子
          if (Math.random() < 0.9) {
            const k = rnd(0.08, 0.92);
            const px = from.x + _dir.x * len * k, py = from.y + _dir.y * len * k, pz = from.z + _dir.z * len * k;
            spark(px + rnd(-0.22, 0.22), py + rnd(-0.22, 0.22), pz + rnd(-0.22, 0.22),
              _dir.x * 8 + rnd(-1.5, 1.5), _dir.y * 8 + rnd(-1.2, 1.2), _dir.z * 8 + rnd(-1.5, 1.5),
              0.06, 6, 0.22, Math.random() < 0.5 ? col.hi : col.cyan, 0, 2);
          }
        },
      };
    },
    mikuCast(pos, dir, amp = false) {
      const { x, y, z } = pos;
      poly(x, y, z, dir, 0.08, amp ? 0.65 : 0.36, 0.18, amp ? col.hi : col.cyan, { sides: 8, px: amp ? 4 : 2.6 });
      noteSpark(x, y, z, amp ? 6 : 3, 2.8, col.cyan, 0.3);
    },
    mikuLeekHit(pos, amp = false) {
      const { x, y, z } = pos;
      begin(T.STAR4, BILLBOARD, amp ? col.hi : col.cyan, 1); at(x, y, z); E.s0 = 0.28; E.s1 = amp ? 1.15 : 0.85; E.life = 0.16; E.rot = rnd(TAU); E.add = 0.8; emit();
      poly(x, y, z, null, 0.1, amp ? 0.82 : 0.58, 0.22, col.cyan, { sides: 8, px: 3.2 });
      noteSpark(x, y, z, amp ? 9 : 5, 3.2, col.hi, 0.42);
    },
    mikuDashTrail(pos, dir) {
      const { x, y, z } = pos;
      for (let i = 0; i < 3; i++) {
        poly(x + dir.x * (i * 0.45), y + 0.85, z + dir.z * (i * 0.45), dir, 0.15, 0.72 + i * 0.15, 0.28, i % 2 ? col.hi : col.cyan, { sides: 10, px: 3, delay: i * 0.04 });
      }
      noteSpark(x, y + 0.9, z, 12, 4.2, col.note, 0.55);
    },
    mikuRhythmBurst(pos) {
      const { x, z } = pos, y = floorAt(x, pos.y + 0.4, z);
      for (let i = 0; i < 2; i++) poly(x, y + 0.15 + i * 0.45, z, UP, 0.3, 1.45, 0.38, i ? col.hi : col.cyan, { sides: 12, px: 4.5, move: 1.4, delay: i * 0.06 });
      noteSpark(x, y + 1.0, z, 10, 3.2, col.hi, 0.58);
    },
    mikuSonicRing(from, dir, amp = false) {
      const { x, y, z } = from;
      poly(x + dir.x * 0.6, y + dir.y * 0.6, z + dir.z * 0.6, dir, 0.22, amp ? 1.45 : 1.15, 0.34, amp ? col.hi : col.cyan, { sides: 12, px: 4, move: 22 });
    },
    _mikuTick(dt) {
      for (const l of all) for (const s of l) if (s.mesh.visible) { s.age += dt; s.u.uT.value = (s.u.uT.value + dt) % 100; }
      for (const s of beats) if (s.mesh.visible) {
        s.lv = clamp(s.lv + (s.want ? dt * 6 : -dt * 8), 0, 1);
        s.u.uLevel.value = s.lv;
        if (s.lv <= 0 && !s.want) s.mesh.visible = false;
      }
    },
    _mikuReset() { for (const l of all) for (const s of l) { s.want = false; s.lv = 0; s.mesh.visible = false; } },
    _mikuColors(c = {}) { col.cyan.set(c.cyan || C_CYAN); col.hi.set(c.hi || C_HI); col.green.set(c.green || C_GREEN); col.note.set(c.note || C_NOTE); },
  };
}
