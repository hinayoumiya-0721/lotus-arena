// 奧術法師／惠惠的特效：奧術飛彈（赤紅魔彈）、撤步閃爍減速符文陣、巨型多層旋轉詠唱魔法陣、核爆炎柱與衝擊波。
import * as THREE from 'three';

const BOLT_VERT = /* glsl */`
  varying vec3 vN, vV; varying float vZ;
  void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vZ = position.z; gl_Position = projectionMatrix * mv; }
`;
const BOLT_FRAG = /* glsl */`
  uniform vec3 uBolt, uGold; uniform float uLevel, uT;
  varying vec3 vN, vV; varying float vZ;
  void main() {
    float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
    float core = smoothstep(-0.6, 0.25, vZ);
    vec3 c = mix(uBolt, uGold, (1.0 - f * 0.7) * core * 0.9);
    float a = uLevel * (0.45 + 0.55 * core) * (0.85 + 0.15 * sin(uT * 42.0));
    gl_FragColor = vec4(c * a, clamp(a, 0.0, 0.95));
  }
`;

const CIRCLE_VERT = /* glsl */`
  varying vec2 vXZ;
  void main() { vXZ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const CIRCLE_FRAG = /* glsl */`
  uniform vec3 uCircle, uGold; uniform float uLevel, uT, uProg, uDense;
  varying vec2 vXZ;
  void main() {
    float r = length(vXZ);
    if (r > 1.02) discard;
    float ang = atan(vXZ.y, vXZ.x);
    float spin1 = ang + uT * (0.8 + uProg * 2.2);
    float spin2 = ang - uT * (1.1 + uProg * 2.8);
    float ring1 = 1.0 - smoothstep(0.015, 0.042, abs(r - 0.96));
    float ring2 = 1.0 - smoothstep(0.012, 0.036, abs(r - 0.76));
    float ring3 = 1.0 - smoothstep(0.012, 0.032, abs(r - 0.48)) * uDense;
    // 六芒／八芒幾何陣線
    float star1 = 1.0 - smoothstep(0.022, 0.055, abs(r - (0.72 + 0.12 * cos(spin1 * 6.0)))) * uDense;
    float star2 = 1.0 - smoothstep(0.018, 0.048, abs(r - (0.46 + 0.09 * cos(spin2 * 4.0)))) * uDense;
    // 刻度符文
    float runes = step(0.45, fract(spin1 * 3.8197)) * (1.0 - smoothstep(0.04, 0.06, abs(r - 0.86)));
    float fill = (1.0 - smoothstep(0.0, 1.0, r)) * (0.14 + 0.18 * uProg + 0.08 * sin(r * 16.0 - uT * 7.0));
    float mask = max(max(ring1, ring2 * 0.9), max(max(ring3 * 0.8, runes * 0.75), max(star1 * 0.85, star2 * 0.75)));
    vec3 c = mix(uCircle, uGold, clamp(ring1 * 0.55 + star2 * 0.7 + uProg * 0.35, 0.0, 1.0));
    float a = max(mask, fill) * uLevel * (0.85 + 0.15 * sin(uT * 18.0));
    if (a < 0.02) discard;
    gl_FragColor = vec4(c * a, clamp(a * 0.88, 0.0, 0.94));
  }
`;

const PILLAR_VERT = /* glsl */`
  varying vec2 vUv; varying vec3 vN, vV;
  void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }
`;
const PILLAR_FRAG = /* glsl */`
  uniform vec3 uExpl, uGold; uniform float uK;
  varying vec2 vUv; varying vec3 vN, vV;
  void main() {
    float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
    float fade = smoothstep(0.0, 0.12, uK) * (1.0 - smoothstep(0.32, 1.0, uK));
    float heightFade = 1.0 - smoothstep(0.7, 1.0, vUv.y);
    float core = pow(1.0 - rim, 1.5);
    float bands = 0.78 + 0.22 * sin(vUv.y * 28.0 - uK * 24.0);
    vec3 c = mix(uExpl, uGold, core * 0.85);
    c = mix(c, vec3(1.0, 0.97, 0.88), core * (1.0 - uK * 0.6));
    float a = fade * heightFade * bands * (0.55 + 0.45 * core);
    if (a < 0.02) discard;
    gl_FragColor = vec4(c * a, clamp(a, 0.0, 0.95));
  }
`;

const C_BOLT = 0xff4418, C_BLINK = 0xff2244, C_CIRCLE = 0xff2a1a, C_EXPL = 0xff6600, C_GOLD = 0xffd24c;

function boltGeometry() {
  const g = new THREE.LatheGeometry([
    [0, 0.28], [0.14, 0.18], [0.22, 0.0], [0.16, -0.22], [0.06, -0.58], [0, -0.82],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 8);
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function discGeometry() {
  const g = new THREE.PlaneGeometry(2, 2, 1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
}

function pillarGeometry() {
  const g = new THREE.CylinderGeometry(0.65, 1.0, 18, 16, 1, true);
  g.translate(0, 9, 0);
  return g;
}

export function mageFX(k) {
  const { shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, puff, spark, poly, rnd, clamp, basis, v1, camPos, qn } = k, TAU = Math.PI * 2;
  const own = (obj) => { disposables.push(obj); return obj; };
  const col = { bolt: new THREE.Color(C_BOLT), blink: new THREE.Color(C_BLINK), circle: new THREE.Color(C_CIRCLE), expl: new THREE.Color(C_EXPL), gold: new THREE.Color(C_GOLD) };

  const mkSlots = (n, geo, name, vert, frag, extra) => Array.from({ length: n }, () => {
    const m = shader(name, vert, frag, { uBolt: { value: col.bolt.clone() }, uCircle: { value: col.circle.clone() }, uExpl: { value: col.expl.clone() }, uGold: { value: col.gold.clone() }, uLevel: { value: 0 }, uT: { value: 0 }, ...extra?.() }, { fog: false, side: THREE.DoubleSide });
    const mesh = addMesh(new THREE.Mesh(geo, m), null, 15, name);
    mesh.matrixAutoUpdate = true; mesh.visible = false;
    return { mesh, u: m.uniforms, used: false, on: false, age: 0, dur: 1 };
  });

  const bolts = mkSlots(6, own(boltGeometry()), 'fx-mbolt', BOLT_VERT, BOLT_FRAG);
  const runes = mkSlots(4, own(discGeometry()), 'fx-rune', CIRCLE_VERT, CIRCLE_FRAG, () => ({ uProg: { value: 0 }, uDense: { value: 0 } }));
  const chants = mkSlots(2, own(discGeometry()), 'fx-chant', CIRCLE_VERT, CIRCLE_FRAG, () => ({ uProg: { value: 0 }, uDense: { value: 1 } }));
  const pillars = mkSlots(2, own(pillarGeometry()), 'fx-pillar', PILLAR_VERT, PILLAR_FRAG, () => ({ uK: { value: 0 } }));

  const handle = (list, show) => {
    const s = list.find((o) => !o.used); if (!s) return { set() {} };
    s.used = true;
    return { set(on, ...a) { if (!on || !a[0]) { if (s.on) { s.on = false; s.mesh.visible = false; } return; } const fresh = !s.on; if (fresh) { s.on = true; s.age = 0; s.mesh.visible = true; } show(s, fresh, ...a); } };
  };

  return {
    makeMBolt: () => handle(bolts, (s, fresh, pos, vel) => {
      s.mesh.position.set(pos.x, pos.y, pos.z);
      v1.set(pos.x + vel.x, pos.y + vel.y, pos.z + vel.z); s.mesh.lookAt(v1);
      s.u.uLevel.value = clamp(0.5 + s.age * 16, 0, 1);
      if (!fresh && Math.random() < 0.65) spark(pos.x, pos.y, pos.z, rnd(-2, 2), rnd(-1, 2), rnd(-2, 2), 0.04, 6, 0.16, Math.random() < 0.5 ? col.bolt : col.gold, 0, 4);
    }),
    makeRune: () => handle(runes, (s, fresh, pos, radius, left) => {
      s.mesh.position.set(pos.x, pos.y + 0.06, pos.z);
      s.mesh.scale.setScalar(radius || 2.8);
      s.u.uCircle.value.copy(col.blink);
      s.u.uProg.value = 0.2;
      s.u.uLevel.value = clamp(Math.min(1, s.age / 0.15, (left ?? 1) * 2), 0, 1);
    }),
    makeChant: () => handle(chants, (s, fresh, pos, radius, prog) => {
      s.mesh.position.set(pos.x, pos.y + 0.09, pos.z);
      const R = radius || 8.5, p = clamp(prog || 0, 0, 1);
      s.mesh.scale.setScalar(R * (0.65 + 0.35 * Math.min(1, p * 1.4)));
      s.u.uCircle.value.copy(col.circle);
      s.u.uProg.value = p;
      s.u.uLevel.value = clamp(Math.min(1, p * 3.5), 0, 1);
      if (Math.random() < 0.45 + p * 0.4) {
        const a = rnd(TAU), rr = rnd(0.25, R * 0.92);
        spark(pos.x + Math.cos(a) * rr, pos.y + 0.2, pos.z + Math.sin(a) * rr, -Math.cos(a) * 1.2, rnd(3, 9 + p * 8), -Math.sin(a) * 1.2, 0.06 + p * 0.04, 8, 0.32, Math.random() < 0.4 ? col.gold : col.circle, 0, 1.5);
      }
    }),

    mboltCast(pos, dir) {
      basis(dir);
      const k = clamp(camPos.distanceTo(pos) / 2.8, 0.35, 1);
      begin(T.GLOW, BILLBOARD, col.bolt, 0.9); at(pos.x, pos.y, pos.z); E.s0 = 0.22 * k; E.s1 = 0.85 * k; E.life = 0.16; E.add = 0.7; emit();
      for (let i = 0; i < 6; i++) spark(pos.x, pos.y, pos.z, v1.x * 5 + rnd(-2, 2), v1.y * 5 + rnd(-2, 2), v1.z * 5 + rnd(-2, 2), 0.04, 6, 0.18, i % 2 ? col.bolt : col.gold);
    },
    mboltHit(pos, normal) {
      const { x, y, z } = pos;
      begin(T.GLOW, BILLBOARD, col.gold, 0.95); at(x, y, z); E.s0 = 0.4; E.s1 = 2.5; E.life = 0.24; E.add = 0.75; emit();
      begin(T.GLOW, BILLBOARD, col.bolt, 0.8); at(x, y, z); E.s0 = 0.9; E.s1 = 2.9; E.life = 0.34; E.add = 0.6; emit();
      poly(x, y, z, normal, 0.2, 1.2, 0.28, col.bolt, { sides: 8, px: 4, film: 0.4, spin: 4 });
      for (let i = 0, n = qn(18); i < n; i++) {
        const a = rnd(TAU), v = rnd(3, 8);
        spark(x, y, z, Math.cos(a) * v, rnd(-1, 5), Math.sin(a) * v, 0.045, 7, rnd(0.18, 0.32), i % 2 ? col.bolt : col.gold);
      }
    },
    blinkBurst(pos, dir) {
      const { x, y, z } = pos;
      poly(x, y + 0.1, z, { x: 0, y: 1, z: 0 }, 0.4, 2.8, 0.36, col.blink, { sides: 8, px: 3.5, film: 0.45, spin: 3 });
      for (let i = 0, n = qn(10); i < n; i++) {
        const a = rnd(TAU), v = rnd(2, 6);
        spark(x, y + 0.6, z, Math.cos(a) * v + (dir?.x || 0) * 2, rnd(1, 5), Math.sin(a) * v + (dir?.z || 0) * 2, 0.045, 7, 0.26, i % 2 ? col.blink : col.gold);
      }
    },
    explosionBlast(pos, radius = 8.5) {
      const { x, y, z } = pos, R = radius;
      const pil = pillars.find((p) => !p.on) || pillars[0];
      pil.on = true; pil.age = 0; pil.dur = 1.25; pil.mesh.visible = true;
      pil.mesh.position.set(x, y, z); pil.mesh.scale.set(R * 0.62, 1.5, R * 0.62);
      pil.u.uK.value = 0;
      // 巨型核心閃光與多層赤金衝擊波
      begin(T.GLOW, BILLBOARD, PAL.white, 1); at(x, y + 2.2, z); E.s0 = 3; E.s1 = R * 2.8; E.life = 0.55; E.add = 0.9; emit();
      begin(T.BURST2, BILLBOARD, col.gold, 1); at(x, y + 1.5, z); E.s0 = 2.0; E.s1 = R * 2.4; E.life = 0.42; E.rot = rnd(TAU); E.spin = 1.2; E.add = 0.5; emit();
      for (let i = 0; i < 4; i++) {
        poly(x, y + 0.2 + i * 0.7, z, { x: 0, y: 1, z: 0 }, 0.8, R * (1.2 + i * 0.22), 0.65 + i * 0.14, i % 2 ? col.gold : col.expl, { sides: 16, px: 7 - i, film: 0.45, delay: i * 0.05, spin: i % 2 ? 1.5 : -1.5 });
      }
      for (let i = 0, n = qn(36); i < n; i++) {
        const a = rnd(TAU), v = rnd(5, 19);
        spark(x + Math.cos(a) * rnd(0.5, R * 0.4), y + rnd(0.4, 2.5), z + Math.sin(a) * rnd(0.5, R * 0.4), Math.cos(a) * v, rnd(4, 18), Math.sin(a) * v, rnd(0.08, 0.16), 10, rnd(0.45, 0.95), i % 3 ? col.expl : col.gold, -9, 1.8);
      }
      for (let i = 0, n = qn(28); i < n; i++) {
        const a = rnd(TAU), rr = rnd(0.6, R * 0.75);
        puff(x + Math.cos(a) * rr, y + rnd(0.5, 2.2), z + Math.sin(a) * rr, Math.cos(a) * rnd(2, 7), rnd(3, 12), Math.sin(a) * rnd(2, 7), 0.9, rnd(2.2, 4.2), rnd(0.7, 1.3), i % 3 ? col.expl : PAL.dustDark, 0.9);
      }
    },
    collapseDust(pos) {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU;
        puff(pos.x + Math.cos(a) * 0.35, pos.y + 0.12, pos.z + Math.sin(a) * 0.35, Math.cos(a) * 1.4, rnd(0.2, 0.8), Math.sin(a) * 1.4, 0.25, 0.65, 0.48, PAL.dust, 0.72);
      }
    },

    _mageTick(dt) {
      for (const l of [bolts, runes, chants]) for (const s of l) if (s.on) { s.age += dt; s.u.uT.value += dt; }
      for (const p of pillars) if (p.on) {
        p.age += dt; p.u.uK.value = clamp(p.age / p.dur, 0, 1);
        if (p.age >= p.dur) { p.on = false; p.mesh.visible = false; }
      }
    },
    _mageReset() {
      for (const l of [bolts, runes, chants, pillars]) for (const s of l) { s.on = false; s.mesh.visible = false; }
    },
    _mageColors(c = {}) {
      col.bolt.set(c.bolt || C_BOLT);
      col.blink.set(c.blink || C_BLINK);
      col.circle.set(c.circle || C_CIRCLE);
      col.expl.set(c.explosion || C_EXPL);
      col.gold.set(c.gold || C_GOLD);
      for (const l of [bolts, runes, chants, pillars]) for (const s of l) {
        if (s.u.uBolt) s.u.uBolt.value.copy(col.bolt);
        if (s.u.uCircle) s.u.uCircle.value.copy(col.circle);
        if (s.u.uExpl) s.u.uExpl.value.copy(col.expl);
        if (s.u.uGold) s.u.uGold.value.copy(col.gold);
      }
    },
  };
}
