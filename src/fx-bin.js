// Bin（世一上）的特效：路燈金光掃擊、大剪刀青藍十字斬、第三下「咚！」金環、剛背龜甲火花、反擊風暴金光環、太陽升起金色圓盤與旋風。
import * as THREE from 'three';

const VERT = /* glsl */`
  varying vec2 vUv; varying vec3 vN, vV;
  void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }
`;

const SPIN_FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uT;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0; float r = length(p);
    float ang = atan(p.y, p.x);
    float ring = smoothstep(0.08, 0.015, abs(r - 0.72));
    float sweep = smoothstep(-0.2, 0.85, cos(ang * 2.0 - uT * 18.0));
    float inner = smoothstep(0.05, 0.01, abs(r - 0.44)) * 0.55;
    float a = (ring * (0.28 + 0.72 * sweep) + inner) * uLevel;
    if (a < 0.015) discard;
    gl_FragColor = vec4(mix(uA, uB, sweep) * a, a * 0.55);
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
    const m = shader(name, VERT, frag, { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uLevel: { value: 0 }, uT: { value: 0 } }, { fog: false, side: THREE.DoubleSide });
    const mesh = addMesh(new THREE.Mesh(planeGeo, m), null, order, name);
    mesh.matrixAutoUpdate = true;
    mesh.visible = false;
    return { mesh, u: m.uniforms, used: false, want: false, lv: 0, age: 0 };
  });

  const spins = mkPool(4, 'fx-bin-spin', SPIN_FRAG, 15);
  const suns = mkPool(4, 'fx-bin-sun', SUN_FRAG, 9);
  const take = l => { const s = l.find(q => !q.used); if (s) s.used = true; return s; };

  return {
    makeBinSpin() {
      const s = take(spins); if (!s) return { set() {} };
      return {
        set(on, pos, mine = false) {
          s.want = !!on;
          if (!on) return;
          s.mesh.visible = true;
          s.mesh.position.set(pos.x, pos.y + (mine ? 2.02 : 2.18), pos.z);
          s.mesh.scale.setScalar(mine ? 0.9 : 1.35);
          s.u.uA.value.copy(col.brass);
          s.u.uB.value.copy(col.sun);
          if (!mine && Math.random() < 0.35) {
            const a = rnd(TAU);
            spark(pos.x + Math.cos(a) * 1.15, pos.y + 2.1, pos.z + Math.sin(a) * 1.15, -Math.sin(a) * 4, rnd(-0.3, 0.5), Math.cos(a) * 4, 0.045, 7, 0.22, col.sun, 0, 2);
          }
        },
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
      const dx = Math.sin(yaw), dz = Math.cos(yaw), c = kind === 'snip' ? col.cyan : bonk ? col.sun : col.gold;
      const x = pos.x + dx * (kind === 'snip' ? 1.85 : 1.55), y = pos.y + 1.12, z = pos.z + dz * (kind === 'snip' ? 1.85 : 1.55);
      poly(x, y, z, UP, 0.35, kind === 'snip' ? 2.1 : 1.75, 0.22, c, { sides: 10, px: bonk ? 6 : 3.8, film: 0.28 });
      for (let i = 0, n = qn(kind === 'snip' ? 8 : 6); i < n; i++) {
        const a = yaw + rnd(-0.85, 0.85);
        spark(x, y + rnd(-0.2, 0.2), z, Math.sin(a) * rnd(3, 7), rnd(-0.5, 2.0), Math.cos(a) * rnd(3, 7), 0.045, 7, 0.22, i % 2 ? PAL.white : c, -4, 2);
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
      for (const l of [spins, suns]) {
        for (const s of l) {
          if (!s.mesh.visible) continue;
          s.age += dt;
          s.u.uT.value = (s.u.uT.value + dt) % 100;
          s.lv = clamp(s.lv + (s.want ? dt * 9 : -dt * 7), 0, 1);
          s.u.uLevel.value = s.lv;
          if (s.lv <= 0 && !s.want) s.mesh.visible = false;
        }
      }
    },
    _binReset() {
      for (const l of [spins, suns]) {
        for (const s of l) { s.want = false; s.lv = 0; s.mesh.visible = false; }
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
