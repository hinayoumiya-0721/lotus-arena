// Faker 的特效：奧術脈衝、極限閃現、禁軍之牆、「噓」。由 fx.js 傳入共用的粒子工具後組成方法。
import { t, onLang } from './i18n.js';
import * as THREE from 'three';

const BOLT_VERT = /* glsl */`
  varying vec3 vN, vV; varying float vA;
  void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vA = position.z; gl_Position = projectionMatrix * mv; }
`;
const BOLT_FRAG = /* glsl */`
  uniform vec3 uGold, uRed; uniform float uLevel, uT;
  varying vec3 vN, vV; varying float vA;
  void main() {
    float f = 1.0 - abs(dot(normalize(vN), normalize(vV))), tail = smoothstep(-1.5, 0.1, vA);
    vec3 c = mix(vec3(1.0, 0.97, 0.82), uGold, smoothstep(0.05, 0.5, f)); c = mix(c, uRed, smoothstep(0.55, 1.0, f) * 0.9); c = mix(uRed, c, tail);
    float a = uLevel * tail * tail * (0.85 + 0.15 * sin(uT * 60.0 + vA * 18.0));
    gl_FragColor = vec4(c * a, a * 0.72);
  }
`;
// 五名持盾禁軍：盾面、長矛與胸前的星，全部在著色器裡畫
const WALL_VERT = /* glsl */`
  attribute vec3 cell; // 盾面座標（公尺）、第幾名
  uniform float uRise;
  varying vec3 vC;
  void main() { vC = cell; vec3 p = position; p.y *= uRise; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }
`;
const WALL_FRAG = /* glsl */`
  uniform vec3 uGold, uRed; uniform float uLevel, uT, uFp;
  varying vec3 vC;
  float star(vec2 p, float r) { float a = atan(p.x, p.y), k = 1.2566371, w = abs(mod(a + k * 0.5, k) - k * 0.5); vec2 q = length(p) * vec2(sin(w), cos(w)); vec2 A = vec2(0.0, r), B = r * 0.44 * vec2(sin(k * 0.5), cos(k * 0.5)), e = B - A, n = normalize(vec2(-e.y, e.x)); return -dot(q - A, n) * sign(dot(-A, n)); }
  void main() {
    vec2 p = vC.xy;
    float hw = 0.37 * sqrt(clamp((p.y - 0.06) / 0.62, 0.0, 1.0)), d = max(abs(p.x) - hw, p.y - 1.62);
    float inside = 1.0 - smoothstep(-0.012, 0.004, d), rim = inside * smoothstep(-0.075, -0.035, d), line = inside * smoothstep(-0.13, -0.12, d) * (1.0 - smoothstep(-0.105, -0.095, d));
    float hd = max(length((p - vec2(0.0, 1.70)) * vec2(1.0, 0.72)) - 0.17, 1.655 - p.y), helm = 1.0 - smoothstep(-0.01, 0.005, hd), crest = (1.0 - smoothstep(-0.008, 0.004, max(abs(length((p - vec2(0.0, 1.72)) * vec2(1.0, 0.8)) - 0.21) - 0.028, max(1.86 - p.y, abs(p.x) - 0.13))));
    float visor = (1.0 - smoothstep(0.014, 0.022, abs(p.y - 1.675))) * step(abs(p.x), 0.205), face = helm * max(step(abs(p.x), 0.018) * step(p.y, 1.82), step(abs(p.y - 1.80), 0.016) * step(abs(p.x), 0.10));
    float pole = (1.0 - smoothstep(0.012, 0.022, abs(p.x - 0.415))) * step(p.y, 2.25), tip = 1.0 - smoothstep(-0.004, 0.006, abs(p.x - 0.415) - 0.055 * clamp((2.42 - p.y) / 0.2, 0.0, 1.0)); tip *= step(2.22, p.y);
    float st = 1.0 - smoothstep(-0.006, 0.006, star(p - vec2(0.0, 1.06), 0.20));
    float scan = 0.5 + 0.5 * sin(p.y * 26.0 - uT * 16.0), h = clamp(p.y / 1.7, 0.0, 1.0);
    vec3 c = mix(uRed, uGold, h * h * 0.75 + 0.12 * scan); float a = inside * (0.40 + 0.10 * scan);
    c = mix(c, uGold * 1.1, line * 0.7); a = max(a, line * 0.7);
    c = mix(c, mix(uGold, vec3(1.0, 0.96, 0.8), 0.45), rim); a = max(a, rim * 0.95);
    c = mix(c, uRed * 0.7, helm * 0.8 * (1.0 - inside)); a = max(a, helm * 0.75);
    c = mix(c, vec3(0.10, 0.01, 0.015), face); a = max(a, face * 0.9);
    c = mix(c, uGold, max(crest, max(pole, tip))); a = max(a, max(crest, max(pole, tip)) * 0.92);
    c = mix(c, vec3(1.0, 0.95, 0.75), max(st, visor)); a = max(a, max(st, visor));
    a *= uLevel * mix(1.0, 0.72, uFp); if (a < 0.01) discard;
    gl_FragColor = vec4(c * a, a * 0.82);
  }
`;
const GOLD = 0xffc23c, RED = 0xe0182c;

function boltGeometry() {   // 前端圓鈍、尾端拉長的多面體，朝 +Z 飛
  const g = new THREE.LatheGeometry([[0, 0.16], [0.075, 0.10], [0.1, 0.0], [0.082, -0.2], [0.045, -0.75], [0, -1.5]].map(([r, y]) => new THREE.Vector2(r, y)), 8);
  g.rotateX(Math.PI / 2); g.computeVertexNormals(); return g;
}
function wallGeometry() {   // 五片微弧排開；local +Z 為推進方向
  const pos = [], cell = [], idx = [];
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.13, cx = Math.sin(a) * 6.0, cz = Math.cos(a) * 6.0 - 6.0 + (i % 2 ? -0.10 : 0), n = pos.length / 3;
    for (const [u, y] of [[-0.48, 0], [0.48, 0], [0.48, 2.45], [-0.48, 2.45]]) { pos.push(cx + Math.cos(a) * u, y, cz - Math.sin(a) * u); cell.push(u, y, i); }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('cell', new THREE.Float32BufferAttribute(cell, 3)); g.setIndex(idx); return g;
}
function hushTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  const draw = () => {
    const word = t('噓…'); g.clearRect(0, 0, 256, 128);
    g.font = '900 88px "Noto Sans TC","Noto Sans SC","PingFang TC","Microsoft JhengHei","Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 16; g.strokeStyle = '#5a0712'; g.strokeText(word, 128, 66); g.fillStyle = '#ffd775'; g.fillText(word, 128, 66);
  };
  draw();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  tex.addEventListener('dispose', onLang(() => { draw(); tex.needsUpdate = true; }));   // 換語言時重畫，貼圖釋放時一併取消
  return tex;
}

export function fakerFX(k) {
  const { root, shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PLANE, PAL, puff, spark, poly, rnd, clamp, basis, v1, v2, v3, camPos, qn, floorAt } = k, TAU = Math.PI * 2;
  const own = (obj) => { disposables.push(obj); return obj; };
  const colors = () => ({ uGold: { value: new THREE.Color(GOLD) }, uRed: { value: new THREE.Color(RED) }, uLevel: { value: 0 }, uT: { value: 0 } });
  const slots = (n, geo, name, vert, frag, extra) => Array.from({ length: n }, () => { const m = shader(name, vert, frag, { ...colors(), ...extra?.() }, { fog: false }), mesh = addMesh(new THREE.Mesh(geo, m), null, 14, name); mesh.matrixAutoUpdate = true; mesh.visible = false; return { mesh, u: m.uniforms, used: false, on: false, age: 0 }; });
  const bolts = slots(4, own(boltGeometry()), 'fx-bolt', BOLT_VERT, BOLT_FRAG), walls = slots(2, own(wallGeometry()), 'fx-guards', WALL_VERT, WALL_FRAG, () => ({ uRise: { value: 1 }, uFp: { value: 0 } }));
  const tex = own(hushTexture()), hush = [0, 1].map(() => { const m = own(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })), s = new THREE.Sprite(m); s.visible = false; s.renderOrder = 20; s.raycast = () => {}; root.add(s); return { s, age: 9, x: 0, y: 0, z: 0, k: 1 }; });

  function star(x, y, z, size, life, c, { vx = 0, vy = 0, vz = 0, delay = 0, rot = 0, spin = 0, grav = 0, grow = 1, add = 0.15 } = {}) {
    begin(T.STAR5, BILLBOARD, c, 1); at(x, y, z); E.vx = vx; E.vy = vy; E.vz = vz; E.s0 = size; E.s1 = size * grow; E.life = life; E.delay = delay; E.rot = rot; E.spin = spin; E.grav = grav; E.drag = 1.6; E.add = add; E.fadeIn = 0.1; emit();
  }
  function glow(x, y, z, a, b, life, c, delay = 0) { begin(T.GLOW, BILLBOARD, c, 0.8); at(x, y, z); E.s0 = a; E.s1 = b; E.life = life; E.delay = delay; E.add = 0.5; emit(); }
  // 固定名額的持續物件；set(true, …) 每幀呼叫
  const handle = (list, show) => { const s = list.find((o) => !o.used); if (!s) return { set() {} }; s.used = true; return { set(on, ...a) { if (!on || !a[0]) { if (s.on) { s.on = false; s.mesh.visible = false; } return; } const fresh = !s.on; if (fresh) { s.on = true; s.age = 0; s.mesh.visible = true; } show(s, fresh, ...a); } }; };

  return {
    makeBolt: () => handle(bolts, (s, fresh, pos, vel) => {
      s.mesh.position.set(pos.x, pos.y, pos.z); v1.set(pos.x + vel.x, pos.y + vel.y, pos.z + vel.z); s.mesh.lookAt(v1);
      s.u.uLevel.value = clamp(0.3 + s.age * 14, 0, 1); s.mesh.scale.set(1, 1, clamp(s.age * 9, 0.15, 1));
      if (fresh) { s.last = { x: pos.x, y: pos.y, z: pos.z }; return; }
      const d = Math.hypot(pos.x - s.last.x, pos.y - s.last.y, pos.z - s.last.z);
      if (d > 1.6) { s.last.x = pos.x; s.last.y = pos.y; s.last.z = pos.z; star(pos.x, pos.y, pos.z, 0.13, 0.3, PAL.gold, { vx: rnd(-0.6, 0.6), vy: rnd(-0.4, 0.8), vz: rnd(-0.6, 0.6), spin: rnd(-5, 5), grow: 0.3 }); }
    }),
    makeGuards: () => handle(walls, (s, fresh, pos, yaw, left, fp) => {
      s.mesh.position.set(pos.x, pos.y, pos.z); s.mesh.rotation.y = yaw; const e = clamp(s.age / 0.13, 0, 1);
      s.u.uRise.value = 1 - Math.pow(1 - e, 3); s.u.uLevel.value = Math.min(1, 0.4 + e, left * 5 + 0.2); s.u.uFp.value = fp ? 1 : 0;
      if (Math.random() < 0.5) { const a = rnd(-1.8, 1.8); puff(pos.x - Math.cos(yaw) * a, pos.y + 0.12, pos.z + Math.sin(yaw) * a, 0, rnd(0.4, 1), 0, 0.2, rnd(0.5, 0.9), rnd(0.3, 0.5), PAL.dust, 0.55); }
    }),

    boltCast(pos, dir) {
      basis(dir); const d = { x: v1.x, y: v1.y, z: v1.z }, { x, y, z } = pos, q = clamp(camPos.distanceTo(pos) / 2.6, 0.32, 1);
      for (let i = 0; i < 2; i++) poly(x + d.x * 0.25 * i * q, y + d.y * 0.25 * i * q, z + d.z * 0.25 * i * q, d, 0.08 * q, (0.55 - i * 0.18) * q, 0.18 + i * 0.05, i ? PAL.goldRed : PAL.gold, { sides: 5, px: 2.6, film: 0.4, spin: i ? 5 : -5 });
      for (let i = 0; i < 5; i++) spark(x, y, z, d.x * 5 + rnd(-2, 2), d.y * 5 + rnd(-2, 2), d.z * 5 + rnd(-2, 2), 0.035 * q, 6, 0.14, PAL.gold, 0, 5);
    },
    boltHit(pos, normal) {
      const { x, y, z } = pos; glow(x, y, z, 0.25, 0.5, 0.1, PAL.gold);
      for (let i = 0; i < 2; i++) poly(x, y, z, normal && i ? normal : null, 0.06, 0.4 - i * 0.1, 0.15 + i * 0.04, i ? PAL.goldRed : PAL.gold, { sides: 5, px: 3, film: 0.4, spin: i ? 3 : -3 });
      for (let i = 0, n = qn(9); i < n; i++) { const u = rnd(-0.6, 1), a = rnd(TAU), h = Math.sqrt(1 - u * u), v = rnd(4, 8); spark(x, y, z, Math.cos(a) * h * v, u * v, Math.sin(a) * h * v, 0.05, 7, rnd(0.15, 0.3), i % 3 ? PAL.gold : PAL.crimson); }
      for (let i = 0; i < 3; i++) { const a = rnd(TAU); star(x, y, z, 0.11, 0.3, PAL.gold, { vx: Math.cos(a) * 3, vy: rnd(0.8, 2.6), vz: Math.sin(a) * 3, spin: rnd(-6, 6), grow: 0.4 }); }
    },
    /** 極限閃現：原地留下金色星芒，光屑沿位移方向拖出去。pos＝腳底 */
    goldFlash(pos, dir, fp) {
      const { x, y, z } = pos, a0 = fp ? 0.45 : 1;
      if (!fp) glow(x, y + 1, z, 1.6, 0.5, 0.2, PAL.gold);
      poly(x, y + 0.06, z, { x: 0, y: 1, z: 0 }, 0.3, 1.5, 0.36, PAL.gold, { a: a0, sides: 5, px: 3, film: 0.3, spin: 3 });
      for (let i = 0, n = qn(fp ? 10 : 20); i < n; i++) { const v = rnd(6, 24); spark(x + rnd(-0.35, 0.35), y + rnd(0.2, 1.7), z + rnd(-0.35, 0.35), dir.x * v, 0, dir.z * v, 0.05, 9, rnd(0.16, 0.32), i % 4 ? PAL.gold : PAL.crimson, 0, 5); }
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; star(x + Math.cos(a) * 0.5, y + (fp ? 0.3 : 1), z + Math.sin(a) * 0.5, 0.2, 0.5, PAL.gold, { vx: Math.cos(a) * 1.6, vy: 1.2, vz: Math.sin(a) * 1.6, spin: 4, grow: 0.35 }); }
    },
    /** 攻擊穿過無敵中的身體 */
    evade(pos) { const { x, y, z } = pos; poly(x, y + 1, z, null, 0.35, 1.3, 0.24, PAL.gold, { a: 0.7, sides: 5, px: 2, spin: 4 }); },
    /** 「噓」：頭頂五顆金星依序亮起＋字樣。pos＝腳底 */
    hush(pos, i = 0, fp = false) {
      const { x, y, z } = pos, h = hush[i & 1];
      if (!fp) { h.age = 0; h.x = x; h.y = y + 2.32; h.z = z; }
      v1.subVectors(camPos, pos); v1.y = 0; basis(v1);
      for (let s = 0; s < 5; s++) { const a = (s - 2) * 0.42, r = fp ? 0.9 : 0.62; star(x + v2.x * Math.sin(a) * r, y + (fp ? 2.3 : 1.72) + Math.cos(a) * r * 0.5, z + v2.z * Math.sin(a) * r, 0.05, 0.75 - s * 0.05, PAL.gold, { delay: s * 0.045, vy: 0.25, grow: 5 }); }
    },
    guardsRise(pos, yaw) {
      const q = clamp((Math.hypot(camPos.x - pos.x, camPos.z - pos.z) - 0.4) / 3, 0.22, 1), rx = -Math.cos(yaw), rz = Math.sin(yaw), f = { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, { x, y, z } = pos;
      poly(x, y + 1.2, z, f, 0.4, 2.8, 0.34, PAL.gold, { sides: 5, px: 4, film: 0.4 }); poly(x, y + 0.08, z, { x: 0, y: 1, z: 0 }, 0.5, 3, 0.45, PAL.goldRed, { sides: 5, px: 3, film: 0.3 });
      for (let i = 0; i < 5; i++) { const o = (i - 2) * 0.78; glow(x + rx * o, y + 1.1, z + rz * o, 0.5 * q, 1.5 * q, 0.22, PAL.gold, i * 0.015); star(x + rx * o, y + 1.4, z + rz * o, 0.3 * q, 0.6, PAL.gold, { vy: 2.4, vx: f.x * 5, vz: f.z * 5, grow: 1.6, delay: i * 0.03 }); }
      for (let i = 0, n = qn(16); i < n; i++) { const o = rnd(-1.9, 1.9); puff(x + rx * o, y + 0.1, z + rz * o, f.x * rnd(1, 4), rnd(0.4, 1.8), f.z * rnd(1, 4), 0.25, rnd(0.7, 1.2), rnd(0.4, 0.7), PAL.dust, 0.75); }
    },
    guardsHit(pos, dir) {
      basis(dir); const d = { x: v1.x, y: v1.y, z: v1.z }, { x, y, z } = pos, q = clamp(camPos.distanceTo(pos) / 2.4, 0.45, 1);
      glow(x, y, z, 1 * q, 2.6 * q, 0.2, PAL.gold);
      for (let i = 0; i < 4; i++) poly(x, y, z, i % 2 ? d : null, 0.2 * q, (2.6 - i * 0.45) * q, 0.34 + i * 0.05, i % 2 ? PAL.goldRed : PAL.gold, { sides: 5, px: 5 - i, film: 0.5, delay: i * 0.025, spin: i % 2 ? 2 : -2 });
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU - Math.PI / 2, v = 4.5 * q, c = Math.cos(a) * v, s = -Math.sin(a) * v; star(x, y, z, 0.32 * q, 0.75, PAL.gold, { vx: v2.x * c + v3.x * s + d.x * 2, vy: v2.y * c + v3.y * s + 0.8, vz: v2.z * c + v3.z * s + d.z * 2, spin: 5, grow: 1.5, grav: -2 }); }
      for (let i = 0, n = qn(22); i < n; i++) { const a = rnd(TAU), r = rnd(0.3, 1), v = rnd(6, 13), c = Math.cos(a) * r, s = Math.sin(a) * r; spark(x, y, z, (d.x + v2.x * c + v3.x * s) * v, (d.y + v2.y * c + v3.y * s) * v, (d.z + v2.z * c + v3.z * s) * v, 0.07 * q, 8, rnd(0.2, 0.42), i % 3 ? PAL.gold : PAL.crimson); }
    },
    guardsEnd(pos, yaw) {
      const rx = -Math.cos(yaw), rz = Math.sin(yaw), { x, y, z } = pos;
      for (let i = 0, n = qn(20); i < n; i++) { const o = rnd(-1.9, 1.9); spark(x + rx * o, y + rnd(0.1, 2.1), z + rz * o, Math.sin(yaw) * rnd(1, 5), rnd(0.5, 3), Math.cos(yaw) * rnd(1, 5), 0.05, 6, rnd(0.25, 0.5), i % 3 ? PAL.gold : PAL.crimson); }
      for (let i = 0; i < 5; i++) star(x + rx * (i - 2) * 0.78, y + 1.1, z + rz * (i - 2) * 0.78, 0.34, 0.5, PAL.gold, { vy: 1.4, spin: 3, grow: 0.2 });
    },
    _fakerTick(dt) {
      for (const l of [bolts, walls]) for (const s of l) if (s.on) { s.age += dt; s.u.uT.value += dt; }
      for (const h of hush) { const on = h.age < 1; h.s.visible = on; if (!on) continue; h.age += dt; const e = clamp(h.age / 0.12, 0, 1); h.s.position.set(h.x, h.y + h.age * 0.18, h.z); h.s.scale.set(1.1 * (1.5 - 0.5 * e), 0.55 * (1.5 - 0.5 * e), 1); h.s.material.opacity = e * clamp((1 - h.age) * 4, 0, 1); }
    },
    _fakerReset() { for (const l of [bolts, walls]) for (const s of l) { s.on = false; s.mesh.visible = false; } for (const h of hush) { h.age = 9; h.s.visible = false; } },
    _fakerColors(c = {}) { for (const [l, v] of [[bolts, c.bolt], [walls, c.wall]]) for (const s of l) { s.u.uGold.value.set(v || GOLD); if (v) s.u.uRed.value.set(v).multiplyScalar(0.45); else s.u.uRed.value.set(RED); } },
  };
}
