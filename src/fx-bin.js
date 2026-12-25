// Bin（世一上）的特效：路燈金光掃擊、大剪刀青藍十字斬、第三下「咚！」金環、剛背龜甲火花、反擊風暴金光環、太陽升起金色圓盤與旋風。
import * as THREE from 'three';

const VERT = /* glsl */`
  varying vec2 vUv; varying vec3 vN, vV;
  void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }
`;

const SPIN_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uT, uFlash;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0; float r = length(p);
    float ang = atan(p.y, p.x);
    float ring = smoothstep(0.09, 0.015, abs(r - 0.78));
    float sweep = smoothstep(-0.15, 0.88, cos(ang * 2.0 - uT * 26.0));
    float inner = smoothstep(0.055, 0.01, abs(r - 0.48)) * 0.65;
    float fill = smoothstep(0.84, 0.1, r) * (0.12 + 0.24 * sweep + uFlash * 0.45);
    float a = (ring * (0.34 + 0.66 * sweep) + inner + fill) * uLevel;
    if (a < 0.015) discard;
    vec3 c = mix(uA, uB, clamp(sweep + uFlash * 0.7, 0.0, 1.0));
    gl_FragColor = vec4(c * (1.0 + uFlash * 0.8) * a, a * 0.62);
  }
`;

const AURA_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uT, uFlash;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0; float r = length(p);
    float ang = atan(p.y, p.x);
    float edge = smoothstep(0.055, 0.008, abs(r - 0.94));
    float dash = 0.55 + 0.45 * cos(ang * 8.0 + uT * 6.0);
    float ring2 = smoothstep(0.04, 0.008, abs(r - 0.72)) * dash * 0.45;
    float tint = smoothstep(0.95, 0.2, r) * (0.08 + uFlash * 0.22);
    float a = (edge * (0.65 + 0.35 * dash) + ring2 + tint) * uLevel;
    if (a < 0.015) discard;
    vec3 c = mix(uA, uB, clamp(edge + uFlash * 0.6, 0.0, 1.0));
    gl_FragColor = vec4(c * (1.0 + uFlash * 0.6) * a, a * 0.55);
  }
`;

const SUN_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uT;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0; float r = length(p);
    float ang = atan(p.y, p.x);
    float rays = 0.5 + 0.5 * cos(ang * 12.0 + uT * 5.5);
    float ring = smoothstep(0.09, 0.02, abs(r - 0.64));
    float glow = exp(-r * r * 2.8) * 0.55;
    float flare = smoothstep(0.88, 0.35, r) * pow(rays, 3.0) * 0.65;
    float a = (ring + glow + flare) * uLevel;
    if (a < 0.015) discard;
    gl_FragColor = vec4(mix(uA, uB, clamp(glow + ring * 0.7, 0.0, 1.0)) * a, a * 0.65);
  }
`;

const C_GOLD = 0xffcb42, C_SUN = 0xffe994, C_CYAN = 0x45d8ff, C_BRASS = 0xd99b2a;

export function binFX(k) {
  const { shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, spark, poly, rnd, clamp, qn, floorAt } = k;
  const TAU = Math.PI * 2, UP = { x: 0, y: 1, z: 0 };
  const own = o => { disposables.push(o); return o; };
  const col = { gold: new THREE.Color(C_GOLD), sun: new THREE.Color(C_SUN), cyan: new THREE.Color(C_CYAN), brass: new THREE.Color(C_BRASS) };

  const planeGeo = own(new THREE.PlaneGeometry(2, 2));
  planeGeo.rotateX(-Math.PI / 2);

  const mkPool = (n, name, frag, order) => Array.from({ length: n }, () => {
    const m = shader(name, VERT, frag, { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uLevel: { value: 0 }, uT: { value: 0 }, uFlash: { value: 0 } }, { fog: false, side: THREE.DoubleSide });
    const mesh = addMesh(new THREE.Mesh(planeGeo, m), null, order, name);
    mesh.matrixAutoUpdate = true;
    mesh.visible = false;
    return { mesh, u: m.uniforms, used: false, want: false, lv: 0, age: 0, fl: 0 };
  });

  const spins = mkPool(4, 'fx-bin-spin', SPIN_FRAG, 15);
  const auras = mkPool(4, 'fx-bin-aura', AURA_FRAG, 8);
  const suns = mkPool(4, 'fx-bin-sun', SUN_FRAG, 9);
  const take = l => { const s = l.find(q => !q.used); if (s) s.used = true; return s; };

  return {
    makeBinSpin() {
      const s = take(spins), g = take(auras); if (!s) return { set() {}, flash() {} };
      return {
        set(on, pos, mine = false) {
          s.want = !!on; if (g) g.want = !!on;
          if (!on) return;
          s.mesh.visible = true;
          s.mesh.position.set(pos.x, pos.y + (mine ? 2.08 : 2.15), pos.z);
          s.mesh.scale.setScalar(mine ? 1.1 : 1.65);
          s.u.uA.value.copy(col.brass);
          s.u.uB.value.copy(col.sun);
          if (g) {
            g.mesh.visible = true;
            g.mesh.position.set(pos.x, floorAt(pos.x, pos.y + 0.4, pos.z) + 0.055, pos.z);
            g.mesh.scale.setScalar(3.1);
            g.u.uA.value.copy(col.gold);
            g.u.uB.value.copy(col.sun);
          }
          if (!mine && Math.random() < 0.55) {
            const a = rnd(TAU);
            spark(pos.x + Math.cos(a) * 1.45, pos.y + 2.15, pos.z + Math.sin(a) * 1.45, -Math.sin(a) * 5.5, rnd(-0.2, 0.4), Math.cos(a) * 5.5, 0.05, 8, 0.22, col.sun, 0, 2);
          }
        },
        flash() { s.fl = 1; if (g) g.fl = 1; },
      };
    },
    makeBinSun() {
      const s = take(suns); if (!s) return { set() {} };
      return {
        set(on, pos, spinning = false, mine = false) {
          s.want = !!on;
          if (!on) return;
          s.mesh.visible = true;
          s.mesh.position.set(pos.x, floorAt(pos.x, pos.y + 0.4, pos.z) + 0.045, pos.z);
          s.mesh.scale.setScalar(spinning ? 4.2 : 1.65);
          s.u.uA.value.copy(col.gold);
          s.u.uB.value.copy(col.sun);
          if (spinning && Math.random() < 0.7) {
            const a = rnd(TAU), r = rnd(1.0, 3.8);
            spark(pos.x + Math.cos(a) * r, pos.y + rnd(0.4, 1.8), pos.z + Math.sin(a) * r, -Math.sin(a) * 7, rnd(0.5, 2.5), Math.cos(a) * 7, 0.06, 8, 0.26, Math.random() < 0.5 ? col.sun : col.cyan, -2, 2);
          }
          if (!mine && !spinning && Math.random() < 0.14) {
            const a = rnd(TAU);
            spark(pos.x + Math.cos(a) * 0.9, pos.y + rnd(0.4, 1.9), pos.z + Math.sin(a) * 0.9, 0, rnd(0.8, 1.8), 0, 0.04, 5, 0.35, col.gold, 0, 1);
          }
        },
      };
    },
    binSwing(pos, yaw, kind, bonk) {
      if (kind === 'snip') return;
      const dx = Math.sin(yaw), dz = Math.cos(yaw), c = bonk ? col.sun : col.gold;
      const x = pos.x + dx * 1.55, y = pos.y + 1.12, z = pos.z + dz * 1.55;
      poly(x, y, z, UP, 0.35, 1.75, 0.22, c, { sides: 10, px: bonk ? 6 : 3.8, film: 0.28 });
      for (let i = 0, n = qn(6); i < n; i++) {
        const a = yaw + rnd(-0.85, 0.85);
        spark(x, y + rnd(-0.2, 0.2), z, Math.sin(a) * rnd(3, 7), rnd(-0.5, 2.0), Math.cos(a) * rnd(3, 7), 0.045, 7, 0.22, i % 2 ? PAL.white : c, -4, 2);
      }
    },
    binSnip(pos, yaw, step, final) {
      // Gwen Q 青藍交叉剪影＋末剪中線爆發
      const dx = Math.sin(yaw), dz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const dist = final ? 2.25 : 1.75 + step * 0.14;
      const x = pos.x + dx * dist, y = pos.y + 1.16, z = pos.z + dz * dist;
      const c = final ? PAL.white : col.cyan;
      begin(T.STAR4, BILLBOARD, c, final ? 1 : 0.85); at(x, y, z); E.s0 = final ? 0.55 : 0.32; E.s1 = final ? 1.85 : 1.05; E.life = final ? 0.22 : 0.14; E.rot = step * 0.5; E.add = 0.9; emit();
      poly(x, y, z, UP, 0.22, final ? 2.2 : 1.45, final ? 0.24 : 0.16, col.cyan, { sides: 8, px: final ? 6.5 : 3.8, film: 0.32 });
      for (const sd of [-1, 1]) {
        const px = pos.x + dx * 0.9 + rx * sd * (final ? 0.72 : 0.48), pz = pos.z + dz * 0.9 + rz * sd * (final ? 0.72 : 0.48);
        spark(px, y + sd * 0.08, pz, (dx * 11 - rx * sd * 3.8), rnd(-0.4, 0.4), (dz * 11 - rz * sd * 3.8), final ? 0.08 : 0.055, final ? 12 : 9, final ? 0.20 : 0.14, sd > 0 ? col.cyan : PAL.white, 0, 2);
      }
      if (final) {
        spark(pos.x + dx * 0.8, y, pos.z + dz * 0.8, dx * 18, 0, dz * 18, 0.09, 16, 0.22, PAL.white, 0, 2);
        for (let i = 0, n = qn(12); i < n; i++) {
          const a = yaw + rnd(-0.52, 0.52);
          spark(x, y + rnd(-0.18, 0.18), z, Math.sin(a) * rnd(5, 11), rnd(-1, 2.5), Math.cos(a) * rnd(5, 11), 0.05, 8, 0.24, i % 2 ? PAL.white : col.cyan, -6, 2);
        }
      }
    },
    binBonk(pos) {
      const { x, y, z } = pos;
      begin(T.STAR4, BILLBOARD, col.sun, 1); at(x, y, z); E.s0 = 0.5; E.s1 = 2.0; E.life = 0.20; E.rot = rnd(TAU); E.add = 0.85; emit();
      for (let i = 0; i < 2; i++) poly(x, y, z, UP, 0.25, 1.9 + i * 0.65, 0.32, i ? col.gold : col.sun, { sides: 12, px: 5.5 - i * 1.5, delay: i * 0.04, film: 0.35 });
      for (let i = 0, n = qn(16); i < n; i++) {
        const a = rnd(TAU), v = rnd(3, 8);
        spark(x, y, z, Math.cos(a) * v, rnd(1, 5), Math.sin(a) * v, 0.06, 7, 0.32, i % 2 ? col.sun : col.gold, -12, 2);
      }
    },
    binBristle(pos) {
      const { x, y, z } = pos;
      begin(T.STAR4, BILLBOARD, col.gold, 0.9); at(x, y, z); E.s0 = 0.25; E.s1 = 0.85; E.life = 0.14; E.rot = rnd(TAU); E.add = 0.8; emit();
      for (let i = 0, n = qn(10); i < n; i++) {
        const a = rnd(TAU), v = rnd(2, 6);
        spark(x, y, z, Math.cos(a) * v, rnd(0.5, 4), Math.sin(a) * v, 0.05, 6, 0.24, i % 2 ? col.sun : col.brass, -10, 2);
      }
    },
    binDeflect(pos) {
      const { x, y, z } = pos;
      begin(T.STAR4, BILLBOARD, col.sun, 1); at(x, y, z); E.s0 = 0.22; E.s1 = 0.95; E.life = 0.14; E.rot = rnd(TAU); E.add = 0.9; emit();
      poly(x, y, z, null, 0.1, 0.65, 0.16, col.gold, { sides: 8, px: 3.5 });
      for (let i = 0, n = qn(8); i < n; i++) {
        const a = rnd(TAU), v = rnd(2.5, 6);
        spark(x, y, z, Math.cos(a) * v, rnd(0.5, 3.5), Math.sin(a) * v, 0.04, 6, 0.2, col.sun, -8, 2);
      }
    },
    binCounterBurst(pos, radius) {
      const { x, z } = pos, y = floorAt(x, pos.y + 0.4, z);
      begin(T.GLOW, BILLBOARD, col.gold, 0.95); at(x, y + 0.9, z); E.s0 = 0.7; E.s1 = radius * 1.9; E.life = 0.28; E.add = 0.8; emit();
      for (let i = 0; i < 3; i++) poly(x, y + 0.2 + i * 0.45, z, UP, 0.35, radius * (1.05 - i * 0.15), 0.36, i % 2 ? col.sun : col.gold, { sides: 14, px: 6 - i, delay: i * 0.04, film: i ? 0 : 0.35 });
      for (let i = 0, n = qn(18); i < n; i++) {
        const a = rnd(TAU), v = rnd(4, 9);
        spark(x, y + 0.9, z, Math.cos(a) * v, rnd(1, 5), Math.sin(a) * v, 0.06, 7, 0.34, i % 2 ? col.sun : col.brass, -12, 2);
      }
    },
    binSunFlash(pos, radius) {
      const { x, z } = pos, y = floorAt(x, pos.y + 0.4, z);
      begin(T.GLOW, BILLBOARD, col.sun, 1); at(x, y + 1.2, z); E.s0 = 1.0; E.s1 = radius * 2.8; E.life = 0.38; E.add = 0.9; emit();
      for (let i = 0; i < 3; i++) {
        poly(x, y + 0.15 + i * 0.55, z, UP, 0.4, radius * (1.2 - i * 0.15), 0.45, i === 1 ? col.cyan : col.gold, { sides: 16, px: 7 - i, delay: i * 0.06, film: 0.4 });
      }
      for (let i = 0, n = qn(24); i < n; i++) {
        const a = rnd(TAU), v = rnd(4, 11);
        spark(x, y + rnd(0.5, 2.0), z, Math.cos(a) * v, rnd(1, 6), Math.sin(a) * v, 0.07, 9, 0.45, i % 3 === 0 ? col.cyan : col.sun, -8, 2);
      }
    },
    _binTick(dt) {
      for (const l of [spins, auras, suns]) {
        for (const s of l) {
          if (!s.mesh.visible) continue;
          s.age += dt;
          s.u.uT.value = (s.u.uT.value + dt) % 100;
          s.lv = clamp(s.lv + (s.want ? dt * 9 : -dt * 7), 0, 1);
          s.u.uLevel.value = s.lv;
          s.fl = Math.max(0, s.fl - dt * 6);
          if (s.u.uFlash) s.u.uFlash.value = s.fl;
          if (s.lv <= 0 && !s.want) s.mesh.visible = false;
        }
      }
    },
    _binReset() {
      for (const l of [spins, auras, suns]) {
        for (const s of l) { s.want = false; s.lv = 0; s.fl = 0; s.mesh.visible = false; }
      }
    },
    _binColors(c = {}) {
      col.gold.set(c.gold || C_GOLD);
      col.sun.set(c.sun || C_SUN);
      col.cyan.set(c.cyan || C_CYAN);
      col.brass.set(c.brass || C_BRASS);
    },
  };
}
