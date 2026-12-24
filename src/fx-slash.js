// 斬擊者／兩面宿儺的特效：解（薄片斬擊波）、捌（三連黑紅重斬）、領域展開・伏魔御廚子（紅黑神龕剪影＋亂斬）、竈・開（火焰箭＋爆炸）。
import * as THREE from 'three';

const SLASH_VERT = /* glsl */`
  varying vec2 vUv; varying float vA;
  void main() { vUv = uv; vA = position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const SLASH_FRAG = /* glsl */`
  uniform vec3 uSlash, uDark; uniform float uLevel, uT;
  varying vec2 vUv; varying float vA;
  void main() {
    float x = abs(vUv.x - 0.5) * 2.0, y = vUv.y;
    float edge = smoothstep(0.55, 0.94, y) * (1.0 - x * x * 0.72);
    float trail = pow(clamp(y, 0.0, 1.0), 1.8) * (1.0 - smoothstep(0.55, 1.0, x));
    float blade = smoothstep(0.84, 0.98, y) * (1.0 - x * x * 0.65);
    float flick = 0.85 + 0.15 * sin(uT * 75.0 + vUv.x * 20.0);
    vec3 c = mix(uDark, uSlash, smoothstep(0.15, 0.82, y));
    c = mix(c, vec3(1.0, 0.92, 0.94), blade * 0.9);
    float a = max(trail * 0.72, edge * 1.15) * uLevel * flick;
    if (a < 0.02) discard;
    gl_FragColor = vec4(c * a, clamp(a, 0.0, 0.92));
  }
`;

const FUGA_VERT = /* glsl */`
  varying vec3 vN, vV; varying float vZ;
  void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vZ = position.z; gl_Position = projectionMatrix * mv; }
`;
const FUGA_FRAG = /* glsl */`
  uniform vec3 uFire, uDark; uniform float uLevel, uT;
  varying vec3 vN, vV; varying float vZ;
  void main() {
    float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
    float tail = smoothstep(-2.4, 0.35, vZ);
    float wave = 0.82 + 0.18 * sin(uT * 50.0 + vZ * 12.0);
    vec3 c = mix(uDark, uFire, smoothstep(0.0, 0.55, tail));
    c = mix(c, vec3(1.0, 0.96, 0.76), (1.0 - f * 0.65) * smoothstep(0.55, 1.0, tail));
    float a = uLevel * tail * wave;
    gl_FragColor = vec4(c * a, clamp(a * 0.9, 0.0, 0.95));
  }
`;

const SHRINE_VERT = /* glsl */`
  attribute float aKind; // 0=黑骨結構, 1=暗紅屋簷/飾邊, 2=發光核心, 3=地面領域陣
  uniform float uRise;
  varying float vKind, vY; varying vec2 vXZ;
  void main() {
    vKind = aKind; vXZ = position.xz;
    vec3 p = position;
    if (aKind < 2.5) p.y *= uRise;
    vY = p.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const SHRINE_FRAG = /* glsl */`
  uniform vec3 uDomain, uSlash, uDark; uniform float uLevel, uT, uFp;
  varying float vKind, vY; varying vec2 vXZ;
  void main() {
    float pulse = 0.75 + 0.25 * sin(uT * 9.0 + vY * 2.0);
    vec3 c = uDark; float a = 0.9;
    if (vKind > 2.5) {
      float r = length(vXZ);
      float ring1 = 1.0 - smoothstep(0.02, 0.08, abs(r - 0.96));
      float ring2 = 1.0 - smoothstep(0.015, 0.05, abs(r - 0.72));
      float fill = (1.0 - smoothstep(0.15, 1.0, r)) * (0.18 + 0.08 * sin(r * 18.0 - uT * 6.0));
      c = mix(uDomain, uSlash, max(ring1, ring2) * 0.85);
      a = max(max(ring1 * 0.9, ring2 * 0.55), fill) * (1.0 - smoothstep(0.98, 1.0, r));
    } else if (vKind > 1.5) {
      c = mix(uSlash, vec3(1.0, 0.45, 0.35), 0.35 * pulse);
      a = 0.85 * pulse;
    } else if (vKind > 0.5) {
      c = mix(uDomain, uSlash, 0.48 + 0.2 * pulse);
      a = 0.92;
    } else {
      c = mix(vec3(0.03, 0.005, 0.01), uDomain, 0.45);
      a = 0.94;
    }
    a *= uLevel * mix(1.0, 0.72, uFp);
    if (a < 0.01) discard;
    gl_FragColor = vec4(c * a, a * 0.86);
  }
`;

const C_SLASH = 0xff1e3c, C_DARK = 0x1a0005, C_DOMAIN = 0x4a000e, C_FIRE = 0xff6a00;

function slashGeometry() {
  // 薄片彎月弧刃，面向 +Z 飛行
  const g = new THREE.BufferGeometry(), seg = 10, pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const u = i / seg, x = (u - 0.5) * 1.35, curve = Math.cos((u - 0.5) * Math.PI) * 0.45;
    pos.push(x, 0, curve - 0.75); uv.push(u, 0);
    pos.push(x * 1.08, 0, curve + 0.14); uv.push(u, 1);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function fugaGeometry() {
  const g = new THREE.LatheGeometry([
    [0, 0.55], [0.08, 0.34], [0.22, 0.22], [0.11, 0.12], [0.10, -0.9], [0.26, -1.35], [0.08, -1.45], [0, -2.5],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 8);
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function shrineGeometry() {
  // Low-Poly 紅黑神龕剪影（放在後方 z=-2.6）+ 地面圓形領域陣
  const pos = [], kind = [], idx = [];
  const box = (cx, cy, cz, sx, sy, sz, k) => {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2, b = pos.length / 3;
    for (const [x, y, z] of [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]) {
      pos.push(x, y, z); kind.push(k);
    }
    for (const [a, b1, c, d] of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) {
      idx.push(b + a, b + b1, b + c, b + a, b + c, b + d);
    }
  };
  const z0 = -2.6;
  // 基座台階
  box(0, 0.35, z0, 4.6, 0.7, 3.2, 0);
  box(0, 0.85, z0, 3.8, 0.4, 2.6, 1);
  // 四根主柱
  for (const sx of [-1.4, 1.4]) for (const sz of [-0.9, 0.9]) box(sx, 2.6, z0 + sz, 0.34, 3.2, 0.34, 0);
  // 中央暗紅核心（口／龕洞）
  box(0, 2.35, z0, 1.9, 2.3, 1.1, 2);
  // 兩側彎角暗紅屋簷（下層＋上層）
  box(0, 4.0, z0, 5.4, 0.38, 3.5, 1);
  for (const s of [-1, 1]) {
    box(s * 2.85, 4.25, z0, 0.9, 0.24, 3.1, 0);
    box(s * 3.25, 4.52, z0, 0.55, 0.22, 2.3, 1);
  }
  box(0, 4.8, z0, 3.4, 1.1, 2.1, 0);
  box(0, 5.55, z0, 6.2, 0.42, 3.8, 1);
  for (const s of [-1, 1]) {
    box(s * 3.25, 5.88, z0, 1.0, 0.26, 3.2, 0);
    box(s * 3.7, 6.22, z0, 0.65, 0.24, 2.2, 1);
  }
  box(0, 6.25, z0, 3.6, 0.55, 1.0, 0);
  box(0, 6.75, z0, 0.55, 0.85, 0.55, 1);
  // 地面單位半徑領域陣（執行時縮放為 radius）
  const seg = 24, b = pos.length / 3;
  pos.push(0, 0.06, 0); kind.push(3);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pos.push(Math.cos(a), 0.06, Math.sin(a)); kind.push(3);
  }
  for (let i = 1; i <= seg; i++) idx.push(b, b + i, b + i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function slashFX(k) {
  const { root, shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PLANE, PAL, puff, spark, poly, rnd, clamp, basis, v1, v2, v3, camPos, qn } = k, TAU = Math.PI * 2;
  const own = (obj) => { disposables.push(obj); return obj; };
  const colors = () => ({ uSlash: { value: new THREE.Color(C_SLASH) }, uDark: { value: new THREE.Color(C_DARK) }, uDomain: { value: new THREE.Color(C_DOMAIN) }, uFire: { value: new THREE.Color(C_FIRE) }, uLevel: { value: 0 }, uT: { value: 0 } });
  const slots = (n, geo, name, vert, frag, extra, side = THREE.DoubleSide) => Array.from({ length: n }, () => {
    const m = shader(name, vert, frag, { ...colors(), ...extra?.() }, { fog: false, side });
    const mesh = addMesh(new THREE.Mesh(geo, m), null, 15, name);
    mesh.matrixAutoUpdate = true; mesh.visible = false;
    return { mesh, u: m.uniforms, used: false, on: false, age: 0, cutT: 0 };
  });
  const slashes = slots(8, own(slashGeometry()), 'fx-slash', SLASH_VERT, SLASH_FRAG);
  const fugas = slots(2, own(fugaGeometry()), 'fx-fuga', FUGA_VERT, FUGA_FRAG);
  const shrines = slots(2, own(shrineGeometry()), 'fx-shrine', SHRINE_VERT, SHRINE_FRAG, () => ({ uRise: { value: 1 }, uFp: { value: 0 } }));
  const col = { slash: new THREE.Color(C_SLASH), dark: new THREE.Color(C_DARK), domain: new THREE.Color(C_DOMAIN), fire: new THREE.Color(C_FIRE) };
  const handle = (list, show) => {
    const s = list.find((o) => !o.used); if (!s) return { set() {} };
    s.used = true;
    return { set(on, ...a) { if (!on || !a[0]) { if (s.on) { s.on = false; s.mesh.visible = false; } return; } const fresh = !s.on; if (fresh) { s.on = true; s.age = 0; s.cutT = 0; s.mesh.visible = true; } show(s, fresh, ...a); } };
  };

  // 在空間位置劃出一道銳利黑紅斬痕
  function slashLine(x, y, z, len, life, c1, c2, roll = null) {
    const a = roll ?? rnd(TAU), d = { x: Math.cos(a), y: Math.sin(a) * 0.7, z: rnd(-0.6, 0.6) };
    const l = Math.hypot(d.x, d.y, d.z) || 1;
    begin(T.STREAK, BILLBOARD, c1, 1); at(x, y, z);
    E.s0 = len * 0.25; E.s1 = len; E.life = life; E.rot = a; E.stretch = 10; E.add = 0.6; E.fadeIn = 0.05; emit();
    begin(T.STREAK, BILLBOARD, c2, 0.9); at(x, y, z);
    E.s0 = len * 0.35; E.s1 = len * 1.15; E.life = life * 1.2; E.rot = a; E.stretch = 7; E.add = 0.05; E.fadeIn = 0.05; emit();
    spark(x, y, z, d.x / l * 6, d.y / l * 6, d.z / l * 6, 0.035, 8, life * 1.1, c1, 0, 4);
  }

  // 把地面陣環切開放大成 domain 半徑（神龕本身保持比例）
  const shrinkShrine = (s, radius) => {
    const g = s.mesh.geometry;
    if (!g.userData.base) g.userData.base = new Float32Array(g.attributes.position.array);
    if (s.mesh.userData.r === radius) return;
    s.mesh.userData.r = radius;
    const base = g.userData.base, arr = g.attributes.position.array, k = g.attributes.aKind.array;
    for (let i = 0; i < k.length; i++) if (k[i] > 2.5) { arr[i * 3] = base[i * 3] * radius; arr[i * 3 + 2] = base[i * 3 + 2] * radius; }
    g.attributes.position.needsUpdate = true;
  };

  return {
    makeSlash: () => handle(slashes, (s, fresh, pos, vel, tilt = 0) => {
      s.mesh.position.set(pos.x, pos.y, pos.z);
      v1.set(pos.x + vel.x, pos.y + vel.y, pos.z + vel.z); s.mesh.lookAt(v1); s.mesh.rotateZ(tilt);
      s.u.uLevel.value = clamp(0.4 + s.age * 16, 0, 1);
      if (!fresh && Math.random() < 0.65) spark(pos.x, pos.y, pos.z, rnd(-2, 2), rnd(-1.5, 1.5), rnd(-2, 2), 0.03, 6, 0.14, col.slash, 0, 5);
    }),
    makeFuga: () => handle(fugas, (s, fresh, pos, vel) => {
      s.mesh.position.set(pos.x, pos.y, pos.z);
      v1.set(pos.x + vel.x, pos.y + vel.y, pos.z + vel.z); s.mesh.lookAt(v1);
      s.u.uLevel.value = clamp(0.5 + s.age * 14, 0, 1);
      for (let i = 0; i < 2; i++) spark(pos.x + rnd(-0.2, 0.2), pos.y + rnd(-0.2, 0.2), pos.z + rnd(-0.2, 0.2), -vel.x * 0.15 + rnd(-3, 3), rnd(-1, 3), -vel.z * 0.15 + rnd(-3, 3), 0.06, 8, 0.24, i ? col.fire : PAL.yellow, -3, 3);
      if (Math.random() < 0.5) puff(pos.x, pos.y, pos.z, 0, rnd(0.5, 2), 0, 0.35, 0.85, 0.3, col.fire, 0.55);
    }),
    makeShrine: () => handle(shrines, (s, fresh, pos, yaw, left, radius, fp) => {
      s.mesh.position.set(pos.x, pos.y, pos.z); s.mesh.rotation.y = yaw;
      shrinkShrine(s, radius || 13);
      const e = clamp(s.age / 0.28, 0, 1);
      s.u.uRise.value = 1 - Math.pow(1 - e, 3);
      s.u.uLevel.value = clamp(Math.min(1, e * 1.4, left * 2.4 + 0.1), 0, 1);
      s.u.uFp.value = fp ? 1 : 0;
      if ((s.cutT -= 1 / 60) <= 0) {
        s.cutT = 0.06;
        const a = rnd(TAU), rr = rnd(1.5, (radius || 13) * 0.92);
        slashLine(pos.x + Math.cos(a) * rr, pos.y + rnd(0.6, 3.0), pos.z + Math.sin(a) * rr, rnd(1.2, 2.8), 0.16, col.slash, col.dark);
      }
    }),

    slashCast(pos, dir, tilt = 0) {
      basis(dir);
      const q = clamp(camPos.distanceTo(pos) / 2.6, 0.35, 1);
      slashLine(pos.x + v1.x * 0.3 * q, pos.y + v1.y * 0.3 * q, pos.z + v1.z * 0.3 * q, 1.0 * q, 0.15, col.slash, col.dark, tilt);
    },
    slashHit(pos, dir, normal) {
      const { x, y, z } = pos;
      slashLine(x, y, z, 1.35, 0.18, col.slash, col.dark);
      poly(x, y, z, normal || dir, 0.1, 0.7, 0.18, col.slash, { sides: 4, px: 3.2, film: 0.4, spin: 5 });
      for (let i = 0, n = qn(8); i < n; i++) {
        const a = rnd(TAU), u = rnd(-0.5, 1), v = rnd(4, 9);
        spark(x, y, z, Math.cos(a) * v, u * v, Math.sin(a) * v, 0.04, 7, rnd(0.14, 0.28), i % 2 ? col.slash : col.dark);
      }
    },
    cleaveHit(pos, dir, step = 0) {
      const { x, y, z } = pos, q = step === 2 ? 1.55 : 1.1;
      slashLine(x, y, z, 1.8 * q, 0.22, col.slash, col.dark, step === 0 ? -0.6 : step === 1 ? 0.6 : 0.78);
      if (step === 2) slashLine(x, y, z, 1.8 * q, 0.22, col.slash, col.dark, -0.78);
      poly(x, y, z, dir, 0.2, 1.45 * q, 0.24, step === 2 ? col.dark : col.slash, { sides: 4, px: 4.5, film: 0.45, spin: step % 2 ? 4 : -4 });
      for (let i = 0, n = qn(step === 2 ? 18 : 10); i < n; i++) {
        const a = rnd(TAU), v = rnd(5, 11);
        spark(x, y, z, Math.cos(a) * v, rnd(-2, 5), Math.sin(a) * v, 0.055, 8, rnd(0.18, 0.34), i % 3 ? col.slash : col.dark);
      }
    },
    shrineOpen(pos, yaw, radius) {
      const { x, y, z } = pos;
      poly(x, y + 0.12, z, { x: 0, y: 1, z: 0 }, 0.8, radius * 0.95, 0.55, col.slash, { sides: 8, px: 5, film: 0.35, spin: 0.5 });
      poly(x, y + 1.1, z, { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, 0.4, 3.6, 0.45, col.dark, { sides: 6, px: 4, film: 0.4 });
      for (let i = 0, n = qn(24); i < n; i++) {
        const a = (i / n) * TAU, r = rnd(2, radius * 0.7);
        puff(x + Math.cos(a) * r, y + 0.25, z + Math.sin(a) * r, Math.cos(a) * 2, rnd(1, 3.5), Math.sin(a) * 2, 0.4, 1.4, rnd(0.5, 0.9), col.domain, 0.72);
      }
    },
    shrineCut(pos) {
      const { x, y, z } = pos;
      for (let i = 0; i < 3; i++) slashLine(x + rnd(-0.45, 0.45), y + rnd(0.4, 1.65), z + rnd(-0.45, 0.45), rnd(1.0, 1.8), 0.16, col.slash, col.dark);
      for (let i = 0; i < 5; i++) spark(x, y + 1.0, z, rnd(-6, 6), rnd(-1, 5), rnd(-6, 6), 0.045, 7, 0.2, i % 2 ? col.slash : col.dark);
    },
    fugaCharge(pos, dir) {
      const { x, y, z } = pos;
      begin(T.GLOW, BILLBOARD, col.fire, 0.9); at(x, y, z); E.s0 = 0.2; E.s1 = 1.35; E.life = 0.36; E.add = 0.75; emit();
      for (let i = 0; i < 12; i++) {
        const a = rnd(TAU);
        spark(x + Math.cos(a) * 0.45, y + rnd(-0.25, 0.35), z + Math.sin(a) * 0.45, dir.x * 2 - Math.cos(a) * 2, rnd(-0.5, 2), dir.z * 2 - Math.sin(a) * 2, 0.045, 6, 0.28, i % 3 ? col.fire : PAL.yellow, 0, 3);
      }
    },
    fugaBlast(pos, radius = 5.5) {
      const { x, y, z } = pos;
      begin(T.GLOW, BILLBOARD, col.fire, 1); at(x, y + 0.6, z); E.s0 = 1.2; E.s1 = radius * 1.9; E.life = 0.38; E.add = 0.85; emit();
      poly(x, y + 0.18, z, { x: 0, y: 1, z: 0 }, 0.6, radius * 1.25, 0.48, col.fire, { sides: 8, px: 6, film: 0.45, spin: 1.4 });
      poly(x, y + 0.4, z, { x: 0, y: 1, z: 0 }, 0.4, radius * 0.85, 0.62, PAL.yellow, { sides: 6, px: 4, film: 0.5, spin: -2 });
      for (let i = 0, n = qn(28); i < n; i++) {
        const a = rnd(TAU), v = rnd(4, 15);
        spark(x, y + 0.5, z, Math.cos(a) * v, rnd(3, 14), Math.sin(a) * v, rnd(0.06, 0.11), 9, rnd(0.35, 0.72), i % 3 ? col.fire : PAL.yellow, -8, 2);
      }
      for (let i = 0, n = qn(18); i < n; i++) {
        const a = rnd(TAU), r = rnd(0.5, radius * 0.55);
        puff(x + Math.cos(a) * r, y + 0.4, z + Math.sin(a) * r, Math.cos(a) * 3, rnd(3, 11), Math.sin(a) * 3, 0.6, rnd(1.8, 3.2), rnd(0.5, 1.0), i % 3 ? col.fire : col.dark, 0.85);
      }
    },

    _slashTick(dt) {
      for (const l of [slashes, fugas, shrines]) for (const s of l) if (s.on) { s.age += dt; s.u.uT.value += dt; }
    },
    _slashReset() {
      for (const l of [slashes, fugas, shrines]) for (const s of l) { s.on = false; s.mesh.visible = false; }
    },
    _slashColors(c = {}) {
      col.slash.set(c.slash || C_SLASH);
      col.dark.set(c.cleave || C_DARK);
      col.domain.set(c.domain || C_DOMAIN);
      col.fire.set(c.fire || C_FIRE);
      for (const l of [slashes, fugas, shrines]) for (const s of l) {
        s.u.uSlash.value.copy(col.slash);
        s.u.uDark.value.copy(col.dark);
        s.u.uDomain.value.copy(col.domain);
        s.u.uFire.value.copy(col.fire);
      }
    },
  };
}
