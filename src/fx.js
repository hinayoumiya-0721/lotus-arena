// 奶蛙 vs. 康神 — 戰鬥特效
//
// 設計原則
// - 全部物件池化：建立時就配置好所有緩衝區與材質，遊玩時只寫入 TypedArray。
// - 粒子為「無狀態」GPU 粒子：生成時寫入初始條件，位置／大小／透明度由頂點著色器依時間計算。
// - 用預乘透明度混合（One, OneMinusSrcAlpha），同一個 draw call 內可同時有「加亮」與「一般」粒子；
//   add=1 為純加亮，add=0 為一般覆蓋。明亮的砂岩背景上純加亮的紅色看不清楚，所以多數閃光用 0.4~0.8。
// - 平常固定 5 個 draw call（粒子、光束、震波、碎石、花瓣），殘影另計。
import * as THREE from 'three';
import { fakerFX } from './fx-faker.js';
import { slashFX } from './fx-slash.js';
import { mageFX } from './fx-mage.js';
import { ironFX } from './fx-iron.js';
import { melodyFX } from './fx-melody.js';
import { dragonFX } from './fx-dragon.js';
import { uikaFX } from './fx-uika.js';
import { binFX } from './fx-bin.js';
import { mikuFX } from './fx-miku.js';
import { frogFX } from './fx-frog.js';
import { laoFX } from './fx-lao.js';
import { shyFX } from './fx-shy.js';
import { makeAtlas, makeCrackTexture } from './fx/textures.js';
import { SPACE, ORB_VERT, ORB_FRAG, SHIELD_VERT, SHIELD_FRAG, TIDE_VERT, TIDE_FRAG, MOON_VERT, MOON_FRAG, WELL_VERT, WELL_FRAG, POLY_VERT, POLY_FRAG } from './fx/shaders-magic.js';
import { NOOP, TAU, PAL, rnd, T, BILLBOARD, clamp, smooth, STRETCH, PLANE, tinted, MODCOL, TINT } from './fx/palette.js';
import { InstancePool, RigidPool } from './fx/pools.js';
import { PARTICLE_VERT, PARTICLE_FRAG, BEAM_VERT, BEAM_FRAG, SHOCK_VERT, SHOCK_FRAG, GHOST_VERT, GHOST_FRAG } from './fx/shaders.js';
import { chipGeometry, petalGeometry, orbGeometry, shieldGeometry, tideGeometry, moonGeometry, wellGeometry } from './fx/geometry.js';

// ============================================================ 主體
const MAX_PARTICLES = 900, RESERVED = 36, MAX_BEAMS = 28, MAX_LASERS = 6, MAX_AURAS = 4, MAX_SHOCKS = 4;
const GHOSTS_PER_ROOT = 6, MAX_GHOST_ROOTS = 4;
const MAX_ORBS = 4, MAX_SHIELDS = 2, MAX_TIDES = 2, MAX_MOONS = 2, MAX_WELLS = 2, MAX_POLYS = 64, MOON_LIFE = 0.62;
const FOREVER = 1e7;

export function createFX(scene) {
  const root = new THREE.Group();
  root.name = 'FX';
  scene.add(root);

  const uTime = { value: 0 };
  const sunWorld = new THREE.Vector3(0.45, 0.8, 0.35).normalize();
  const uSunView = { value: new THREE.Vector3(0.4, 0.7, 0.5) };
  const atlas = makeAtlas();
  const crackTex = makeCrackTexture();
  const disposables = [atlas, crackTex];

  const blend = {
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, fog: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  };
  const shader = (name, vertexShader, fragmentShader, uniforms, extra) => {
    const m = new THREE.ShaderMaterial({ name, vertexShader, fragmentShader, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms }, ...blend, ...extra });
    disposables.push(m);
    return m;
  };
  const space = () => Object.fromEntries(Object.entries(SPACE).map(([k, v]) => [k, { value: new THREE.Color(...v) }]));
  const heat = { uHeat: { value: new THREE.Color(1, 0.42, 0.10) }, uRing: { value: new THREE.Color(1, 0.66, 0.24) } };
  const addMesh = (geo, mat, order, name) => {
    const m = geo.isMesh ? geo : new THREE.Mesh(geo, mat);
    m.name = name; m.frustumCulled = false; m.renderOrder = order; m.raycast = NOOP; m.castShadow = m.receiveShadow = false;
    m.matrixAutoUpdate = false;
    root.add(m);
    disposables.push(m.geometry);
    return m;
  };

  // ---- 粒子 ----
  const P = new InstancePool(MAX_PARTICLES, 6);
  const pGeo = new THREE.InstancedBufferGeometry();
  pGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  pGeo.setIndex([0, 1, 2, 0, 2, 3]);
  P.attach(pGeo, 'a');
  pGeo.instanceCount = 1;
  addMesh(pGeo, shader('fx-particles', PARTICLE_VERT, PARTICLE_FRAG, { uTime, uMap: { value: atlas }, uSunView }), 12, 'fx-particles');
  let pNext = RESERVED, pDeath = 0, reservedUsed = 0;

  // ---- 光束 ----
  const B = new InstancePool(MAX_BEAMS, 4);
  const bGeo = new THREE.InstancedBufferGeometry();
  {
    const seg = 18, pos = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const s = 0.5 - 0.5 * Math.cos((i / seg) * Math.PI); // 兩端較密，近鏡頭的寬度限制才準
      pos.push(-1, s, 0, 1, s, 0);
      if (i < seg) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bGeo.setIndex(idx);
  }
  B.attach(bGeo, 'b');
  bGeo.instanceCount = MAX_BEAMS;
  addMesh(bGeo, shader('fx-beams', BEAM_VERT, BEAM_FRAG, { uTime }), 13, 'fx-beams');
  let bNext = MAX_LASERS, bDeath = 0;

  // ---- 震波 ----
  const S = new InstancePool(MAX_SHOCKS, 2);
  const sGeo = new THREE.InstancedBufferGeometry();
  {
    const seg = 56, pos = [-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], part = [0, 0, 0, 0], idx = [0, 2, 1, 0, 3, 2];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU, c = Math.cos(a), s = Math.sin(a), b = pos.length / 3;
      pos.push(c, 0, s, c, 1, s); part.push(1, 1);
      if (i < seg) idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
    sGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sGeo.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
    sGeo.setIndex(idx);
  }
  S.attach(sGeo, 's');
  sGeo.instanceCount = 1;
  addMesh(sGeo, shader('fx-shock', SHOCK_VERT, SHOCK_FRAG, { uTime, uCrack: { value: crackTex }, uDust: { value: PAL.dust.clone() }, ...heat }), 10, 'fx-shock');
  let sNext = 0, sDeath = 0;

  // ---- 碎石與花瓣 ----
  const chipMat = new THREE.MeshLambertMaterial({ name: 'fx-chips', flatShading: true });
  const petalMat = new THREE.MeshLambertMaterial({ name: 'fx-petals', vertexColors: true, side: THREE.DoubleSide, emissive: 0xff8fba, emissiveIntensity: 0.55 });
  disposables.push(chipMat, petalMat);
  const chips = new RigidPool(150, chipGeometry(), chipMat);
  const petals = new RigidPool(84, petalGeometry(), petalMat);
  addMesh(chips.mesh, null, 0, 'fx-chips');
  addMesh(petals.mesh, null, 0, 'fx-petals');

  // ---- 擴充版效果的固定名額 ----
  // 第一個名額在首次繪製時就會畫一次（uLevel=0 看不見），讓著色器在載入時編譯完；其餘名額共用同一支程式。
  function makeSlots(n, geo, name, vert, frag, order, uniforms) {
    const list = [];
    for (let i = 0; i < n; i++) {
      const mat = shader(name, vert, frag, { uT: { value: 0 }, uLevel: { value: 0 }, uSize: { value: 1 }, ...space(), ...uniforms() });
      const slot = { mesh: addMesh(new THREE.Mesh(geo, mat), null, order, name), u: mat.uniforms, used: false, on: false, warm: i > 0, age: 0, level: 0, want: false };
      slot.mesh.visible = i === 0;
      slot.mesh.onAfterRender = () => { slot.warm = true; if (!slot.on) slot.mesh.visible = false; };
      list.push(slot);
    }
    return list;
  }
  function showSlot(s, on) { s.on = on; if (!on) s.u.uLevel.value = 0; if (on || s.warm) s.mesh.visible = on; }
  const vec = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
  const orbs = makeSlots(MAX_ORBS, orbGeometry(), 'fx-orb', ORB_VERT, ORB_FRAG, 14, () => ({ uPos: vec(), uDir: vec(0, 0, 1) }));
  const shields = makeSlots(MAX_SHIELDS, shieldGeometry(), 'fx-shield', SHIELD_VERT, SHIELD_FRAG, 15, () => ({ uPos: vec(), uFp: { value: 0 }, uHit: { value: new THREE.Vector4(0, 1, 0, 9) } }));
  const tides = makeSlots(MAX_TIDES, tideGeometry(), 'fx-tide', TIDE_VERT, TIDE_FRAG, 9, () => ({ uPos: vec(), uR: { value: 0 }, uQ: { value: 1 } }));
  const moons = makeSlots(MAX_MOONS, moonGeometry(), 'fx-moonbeam', MOON_VERT, MOON_FRAG, 13, () => ({ uFrom: vec(), uTo: vec(), uK: { value: 0 } }));
  const wells = makeSlots(MAX_WELLS, wellGeometry(), 'fx-well', WELL_VERT, WELL_FRAG, 13, () => ({ uPos: vec(), uK: { value: 0 } }));
  const allSlots = [orbs, shields, tides, moons, wells];
  // 多邊形環：與粒子相同的無狀態實例，一個 draw call
  const Q = new InstancePool(MAX_POLYS, 5), qGeo = new THREE.InstancedBufferGeometry();
  qGeo.setAttribute('position', pGeo.getAttribute('position')); qGeo.setIndex(pGeo.index); Q.attach(qGeo, 'q'); qGeo.instanceCount = 1;
  addMesh(qGeo, shader('fx-poly', POLY_VERT, POLY_FRAG, { uTime, ...space() }), 13, 'fx-poly');
  let qNext = 0, qDeath = 0;
  /** n 為法線（null＝面向鏡頭）；r0>r1 為向內收縮；film＝折射感薄膜強度 */
  function poly(x, y, z, n, r0, r1, life, c, { a = 1, sides = 6, px = 2, rot = rnd(TAU), spin = 0, move = 0, film = 0, delay = 0 } = {}) {
    const d = Q.array, o = qNext * 20;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = uTime.value + delay; d[o + 4] = n ? n.x : 0; d[o + 5] = n ? n.y : 0; d[o + 6] = n ? n.z : 0; d[o + 7] = life;
    d[o + 8] = c.r; d[o + 9] = c.g; d[o + 10] = c.b; d[o + 11] = a; d[o + 12] = r0; d[o + 13] = r1; d[o + 14] = rot; d[o + 15] = spin; d[o + 16] = sides; d[o + 17] = px; d[o + 18] = move; d[o + 19] = film;
    Q.touch(qNext); qNext = (qNext + 1) % MAX_POLYS; qDeath = Math.max(qDeath, uTime.value + delay + life); qGeo.instanceCount = MAX_POLYS;
  }
  const UP = { x: 0, y: 1, z: 0 };
  // 平面碎角：不發光的三角薄片
  function shard(x, y, z, vx, vy, vz, size, life, c, grav = -5, drag = 1.8) {
    begin(T.SHARD, BILLBOARD, c, 1); at(x, y, z); E.vx = vx; E.vy = vy; E.vz = vz; E.s0 = size; E.s1 = size * 0.5; E.life = life; E.grav = grav; E.drag = drag; E.rot = rnd(TAU); E.spin = rnd(-9, 9); E.add = 0; emit();
  }
  const freeSlot = (list) => list.find((s) => !s.on) || list.reduce((a, b) => (b.age > a.age ? b : a)); // 名額用完時取代最舊的
  // 大面積閃光的亮度：系統設定「減少動態效果」時再減半
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.5 : 1;
  let quality = 1;
  const HOLE_LIFE = 4.5, holes = []; // 牆上還看得到的彈痕，舊的在前
  const qn = (n) => Math.max(1, Math.round(n * quality)); // 低畫質時擴充版特效的粒子數打折
  function updateSlots(dt) {
    for (const list of allSlots) for (const s of list) if (s.on) { s.u.uT.value = (s.u.uT.value + dt) % 600; s.age += dt; }
    for (const s of shields) if (s.on) {
      s.level = clamp(s.level + (s.want ? dt * 5 : -dt * 4), 0, 1);
      s.u.uLevel.value = s.level; s.u.uHit.value.w += dt;
      if (s.level <= 0 && !s.want) showSlot(s, false);
    }
    for (const s of tides) if (s.on) {
      const back = clamp((s.age - s.time) / 0.5, 0, 1); // 展開 0.45 秒，時間到再往內收回
      s.u.uR.value = (1 - Math.pow(1 - clamp(s.age / 0.45, 0, 1), 3)) * (1 - back * back); s.u.uLevel.value = 1 - smooth(0.7, 1, back);
      if (s.age >= s.time + 0.5) showSlot(s, false);
    }
    for (const s of moons) if (s.on) { s.u.uK.value = s.age / MOON_LIFE; if (s.age >= MOON_LIFE) showSlot(s, false); }
  }

  // ============================ 粒子生成：重複使用同一個描述物件，不產生垃圾
  const E = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, delay: 0, life: 1, tile: 0, mode: 0, r: 1, g: 1, b: 1, a: 1, s0: 1, s1: 1, rot: 0, spin: 0, add: 0.6, drag: 0, grav: 0, stretch: 0, fadeIn: 0, erode: 0 };
  function begin(tile, mode, color, a) {
    E.tile = tile; E.mode = mode; E.r = color.r; E.g = color.g; E.b = color.b; E.a = a;
    E.vx = E.vy = E.vz = E.delay = E.rot = E.spin = E.drag = E.grav = E.stretch = E.fadeIn = E.erode = 0;
    E.add = 0.6; E.life = 1; E.s0 = E.s1 = 1;
    return E;
  }
  function at(x, y, z) { E.x = x; E.y = y; E.z = z; }
  function writeParticle(i) {
    const d = P.array, o = i * 24;
    d[o] = E.x; d[o + 1] = E.y; d[o + 2] = E.z; d[o + 3] = uTime.value + E.delay;
    d[o + 4] = E.vx; d[o + 5] = E.vy; d[o + 6] = E.vz; d[o + 7] = E.life;
    d[o + 8] = E.r; d[o + 9] = E.g; d[o + 10] = E.b; d[o + 11] = E.a;
    d[o + 12] = E.s0; d[o + 13] = E.s1; d[o + 14] = E.rot; d[o + 15] = E.spin;
    d[o + 16] = E.tile; d[o + 17] = E.mode; d[o + 18] = E.add; d[o + 19] = E.drag;
    d[o + 20] = E.grav; d[o + 21] = E.stretch; d[o + 22] = E.fadeIn; d[o + 23] = E.erode;
    P.touch(i);
  }
  function emit() {
    writeParticle(pNext);
    pNext = pNext + 1 >= MAX_PARTICLES ? RESERVED : pNext + 1;
    pDeath = Math.max(pDeath, uTime.value + E.delay + E.life);
    pGeo.instanceCount = MAX_PARTICLES;
  }
  // 常駐粒子（雷射光點、光環）使用保留區
  function killReserved(i) { P.array[i * 24 + 3] = -1e6; P.array[i * 24 + 7] = 0.001; P.touch(i); }
  function pin(i) { E.life = FOREVER; E.delay = 0; writeParticle(i); if (i + 1 > reservedUsed) reservedUsed = i + 1; if (pGeo.instanceCount < reservedUsed) pGeo.instanceCount = reservedUsed; }

  function puff(x, y, z, vx, vy, vz, s0, s1, life, color, a, delay = 0, grav = 0.4) {
    begin(Math.floor(rnd(3)), BILLBOARD, color, a);
    at(x, y, z);
    const v = rnd(0.88, 1.08);
    E.r *= v; E.g *= v; E.b *= v;
    E.vx = vx; E.vy = vy; E.vz = vz; E.s0 = s0; E.s1 = s1; E.life = life; E.delay = delay; E.grav = grav;
    E.add = 0; E.drag = 3.4; E.rot = rnd(TAU); E.spin = rnd(-1.6, 1.6); E.erode = 1; E.fadeIn = 0.06;
    emit();
  }
  function spark(x, y, z, vx, vy, vz, width, stretch, life, color, grav = -9, drag = 2.2, delay = 0) {
    begin(T.STREAK, STRETCH, color, 1);
    at(x, y, z);
    E.vx = vx; E.vy = vy; E.vz = vz; E.s0 = width; E.s1 = width * 0.35; E.stretch = stretch; E.life = life; E.grav = grav; E.drag = drag; E.delay = delay; E.add = 0.35;
    emit();
  }

  // ---- 共用暫存 ----
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), camPos = new THREE.Vector3(0, 1e4, 0), color = new THREE.Color();
  // 取得與 (x,y,z) 垂直的兩個單位向量 → v2、v3；v1 為正規化後的方向
  function basis(dir) {
    v1.set(dir.x, dir.y, dir.z);
    if (v1.lengthSq() < 1e-8) v1.set(0, 1, 0);
    v1.normalize();
    v2.set(0, 1, 0);
    if (Math.abs(v1.y) > 0.95) v2.set(1, 0, 0);
    v2.cross(v1).normalize();
    v3.crossVectors(v1, v2);
  }
  const floorAt = (x, y, z) => {
    if (!fx.groundY) return y;
    const g = fx.groundY(x, y, z);
    return typeof g === 'number' && Number.isFinite(g) ? g : y - 30;
  };

  // ============================ 相機震動
  let trauma = 0, shakeT = 0;
  const NOISE = [[1.0, 0.0, 2.31, 1.7], [1.13, 4.1, 2.03, 0.4], [0.91, 2.2, 1.87, 5.3], [1.21, 1.3, 2.57, 3.1]];
  const noise = (i) => { const n = NOISE[i]; return Math.sin(shakeT * 21 * n[0] + n[1]) * 0.68 + Math.sin(shakeT * 21 * n[2] + n[3]) * 0.32; };

  // ============================ 殘影
  const ghostRoots = new Map();
  const ghostProto = new THREE.ShaderMaterial({ name: 'fx-ghost', vertexShader: GHOST_VERT, fragmentShader: GHOST_FRAG, uniforms: {}, ...blend, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  disposables.push(ghostProto);
  const ghostMaterial = () => {
    const m = ghostProto.clone();
    m.uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uColor: { value: new THREE.Color(1, 0.2, 0.2) }, uK: { value: 0 }, uAlpha: { value: 1 } };
    return m;
  };

  const attached = (o) => { while (o.parent) o = o.parent; return o === scene; };
  function pruneGhosts() { for (const t of [...ghostRoots.keys()]) if (!attached(t)) disposeGhosts(t); }
  function buildGhosts(target) {
    pruneGhosts();
    if (ghostRoots.size >= MAX_GHOST_ROOTS) disposeGhosts(ghostRoots.keys().next().value);
    const sources = [];
    target.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry) sources.push(o); });
    const set = { target, slots: [], next: 0, left: 0, timer: 0, interval: 0.05, life: 0.35, color: new THREE.Color(), hidden: false };
    for (let g = 0; g < GHOSTS_PER_ROOT; g++) {
      const group = new THREE.Group();
      group.visible = false; group.matrixAutoUpdate = false;
      const material = ghostMaterial();
      const skeletons = [], parts = [];
      for (const src of sources) {
        let mesh;
        if (src.isSkinnedMesh) {
          mesh = new THREE.SkinnedMesh(src.geometry, material);
          // 同一骨架的多個網格共用一份凍結骨架
          let sk = skeletons.find((s) => s.bones.length === src.skeleton.bones.length && s.bones[0] === src.skeleton.bones[0] && s.boneInverses[0].equals(src.skeleton.boneInverses[0]) && s.boneInverses[s.bones.length - 1].equals(src.skeleton.boneInverses[s.bones.length - 1]));
          if (!sk) {
            sk = new THREE.Skeleton(src.skeleton.bones, src.skeleton.boneInverses);
            sk.computeBoneTexture();
            sk.capture = THREE.Skeleton.prototype.update; // 只在快照時更新
            sk.update = NOOP;
            skeletons.push(sk);
          }
          mesh.skeleton = sk;
          mesh.bindMatrix.copy(src.bindMatrix);
          mesh.bindMatrixInverse.identity(); // 骨骼矩陣已是世界座標，網格保持單位矩陣
        } else {
          mesh = new THREE.Mesh(src.geometry, material);
        }
        mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; mesh.raycast = NOOP; mesh.renderOrder = 11;
        group.add(mesh);
        parts.push({ src, mesh });
      }
      root.add(group);
      set.slots.push({ group, material, skeletons, parts, age: 1, life: 0 });
    }
    ghostRoots.set(target, set);
    return set;
  }
  function disposeGhosts(target) {
    const set = ghostRoots.get(target);
    if (!set) return;
    for (const s of set.slots) { root.remove(s.group); s.material.dispose(); for (const k of s.skeletons) k.dispose(); }
    ghostRoots.delete(target);
  }
  const drawable = (o, top) => {
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.visible === false || m.colorWrite === false || m.opacity === 0) return false;
    for (let p = o; p; p = p.parent) { if (!p.visible) return false; if (p === top) break; }
    return true;
  };
  function snapshot(set) {
    const slot = set.slots[set.next];
    let any = false;
    for (const p of slot.parts) { p.mesh.visible = set.hidden || drawable(p.src, set.target); any = any || p.mesh.visible; }
    if (!any) return;
    set.next = (set.next + 1) % set.slots.length;
    set.target.updateWorldMatrix(true, true);
    for (const k of slot.skeletons) k.capture();
    for (const p of slot.parts) if (!p.mesh.isSkinnedMesh) { p.mesh.matrix.copy(p.src.matrixWorld); p.mesh.matrixWorldNeedsUpdate = true; }
    slot.age = 0; slot.life = set.life;
    slot.material.uniforms.uColor.value.copy(set.color);
    slot.material.uniforms.uK.value = 0;
    slot.group.visible = true;
  }

  // 預熱：極小的蒙皮網格與一般網格各畫一次，讓殘影著色器在載入時就編譯完
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(6), 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(12), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    disposables.push(g);
    const mat = ghostMaterial();
    disposables.push(mat);
    const bone = new THREE.Bone();
    const sm = new THREE.SkinnedMesh(g, mat);
    sm.add(bone);
    sm.bind(new THREE.Skeleton([bone]));
    disposables.push(sm.skeleton);
    for (const m of [sm, new THREE.Mesh(g, mat)]) {
      m.frustumCulled = false; m.raycast = NOOP; m.name = 'fx-warmup';
      m.onAfterRender = () => { m.visible = false; };
      root.add(m);
    }
  }

  // ============================ 雷射與光環的登記表
  const lasers = new Array(MAX_LASERS).fill(null);
  const auras = new Array(MAX_AURAS).fill(null);
  const laserSlot = (i) => i * 3;                   // 保留粒子 0~17：槍口閃點、終點、終點光暈
  const auraSlot = (i) => MAX_LASERS * 3 + i * 2;   // 18~25：蓮紋、地面光

  function writeBeam(i, ax, ay, az, bx, by, bz, birth, life, c, a, half, kind, phase, charge) {
    const d = B.array, o = i * 16;
    d[o] = ax; d[o + 1] = ay; d[o + 2] = az; d[o + 3] = birth;
    d[o + 4] = bx; d[o + 5] = by; d[o + 6] = bz; d[o + 7] = life;
    d[o + 8] = c.r; d[o + 9] = c.g; d[o + 10] = c.b; d[o + 11] = a;
    d[o + 12] = half; d[o + 13] = kind; d[o + 14] = phase; d[o + 15] = charge;
    B.touch(i);
  }
  function addBeam(from, to, life, c, a, half, kind, phase, extra = 0) {
    writeBeam(bNext, from.x, from.y, from.z, to.x, to.y, to.z, uTime.value, life, c, a, half, kind, phase, extra);
    bNext = bNext + 1 >= MAX_BEAMS ? MAX_LASERS : bNext + 1;
    bDeath = Math.max(bDeath, uTime.value + life);
  }
  // 彈頭：約每秒 260 公尺的一小段亮痕
  function bulletStreak(from, to, c, seg, half) {
    const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), total = len + seg;
    addBeam(from, to, clamp(total / 260, 0.05, 0.3), c, 1, half, 4, seg, total);
  }
  // 瞄準時只在槍口留一顆小小的鏡片反光，不畫光束，才看得到人物
  function drawLaser(L) {
    const i = L.index, ch = L.charge, f = L.from, t = L.to;
    if (!L.visible) { if (L.drawn) { killReserved(laserSlot(i)); L.drawn = false; } return; }
    L.drawn = true;
    const pulse = 0.5 + 0.5 * Math.sin(L.phase), dFrom = camPos.distanceTo(f);
    v1.subVectors(t, f).normalize(); v2.subVectors(camPos, f).normalize();
    const facing = Math.pow(Math.max(0, v1.dot(v2)), 6), vis = smooth(1.5, 4, dFrom) * (0.15 + 0.85 * facing) * (0.5 + 0.5 * ch);   // 自己持槍時不顯示
    begin(T.STAR4, BILLBOARD, PAL.red, vis); at(f.x, f.y, f.z);
    E.s0 = E.s1 = clamp(dFrom * 0.03, 0.16, 0.8) * (0.8 + 0.2 * ch) * (0.9 + 0.2 * pulse); E.rot = 0.35; E.add = 0.2; E.stretch = 0.12;
    pin(laserSlot(i));
  }
  function drawAura(A, dt) {
    if (!A.on && A.level <= 0) return;
    A.level = clamp(A.level + (A.on ? dt * 5 : -dt * 4), 0, 1);
    if (A.level <= 0) { killReserved(auraSlot(A.index)); killReserved(auraSlot(A.index) + 1); return; }
    A.phase += dt;
    A.object.updateWorldMatrix(true, false);
    const p = A.pos.setFromMatrixPosition(A.object.matrixWorld);
    const s = 2.7 * (0.6 + 0.4 * A.level) * (1 + 0.04 * Math.sin(A.phase * 7));
    begin(T.GLOW, PLANE, PAL.gold, (0.55 + 0.15 * Math.sin(A.phase * 9)) * A.level); at(p.x, p.y + 0.02, p.z); E.vy = 1; E.s0 = E.s1 = s * 1.2; E.add = 0.4; pin(auraSlot(A.index));
    begin(T.SIGIL, PLANE, PAL.crimson, A.level); at(p.x, p.y + 0.03, p.z); E.vy = 1; E.s0 = E.s1 = s; E.rot = A.phase * 1.3; E.add = 0.08; pin(auraSlot(A.index) + 1);
    if (!A.on) return;
    const own = Math.hypot(camPos.x - p.x, camPos.z - p.z) < 0.7; // 第一人稱：推遠並減量，避免擋住準星
    A.emit += Math.min(dt, 0.1) * (own ? 22 : 46);
    while (A.emit >= 1) {
      A.emit -= 1;
      const a = rnd(TAU), r = own ? rnd(1.1, 1.6) : rnd(0.6, 0.95), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, pick = Math.random();
      if (pick < 0.42) { // 火舌
        begin(T.FLAME, STRETCH, Math.random() < 0.55 ? PAL.goldRed : PAL.gold, 0.9); at(x, p.y + rnd(0.05, 0.5), z);
        E.vx = -Math.sin(a) * 0.25; E.vz = Math.cos(a) * 0.25; E.vy = rnd(1.4, 2.6); E.s0 = rnd(0.3, 0.46); E.s1 = 0.12; E.stretch = rnd(1.9, 2.7); E.life = rnd(0.35, 0.55); E.fadeIn = 0.15; E.add = 0.08; emit();
      } else if (pick < 0.86) {
        spark(x, p.y + rnd(0, 0.9), z, -Math.sin(a) * 0.6, rnd(1.4, 2.8), Math.cos(a) * 0.6, rnd(0.11, 0.17), rnd(3, 5), rnd(0.4, 0.8), Math.random() < 0.5 ? PAL.gold : PAL.red, 0, 0);
      } else {
        begin(T.STAR4, BILLBOARD, PAL.gold, 1); at(x, p.y + rnd(0.2, 1.8), z);
        E.vy = 0.5; E.s0 = 0.05; E.s1 = rnd(0.35, 0.55); E.life = rnd(0.25, 0.4); E.add = 0.3; E.rot = rnd(0.5); emit();
      }
    }
  }

  let sunFound = false;
  function findSun() {
    let best = null;
    scene.traverse((o) => { if (o.isDirectionalLight && (!best || o.intensity > best.intensity)) best = o; });
    if (!best) return;
    best.updateWorldMatrix(true, false); best.target.updateWorldMatrix(true, false);
    sunWorld.setFromMatrixPosition(best.matrixWorld).sub(v1.setFromMatrixPosition(best.target.matrixWorld)).normalize();
    sunFound = true;
  }

  const fx = {
    root,
    shakeOffset: new THREE.Vector3(),
    shakeRoll: 0,
    owner: null,          // 目前事件的施放者，決定外部配色
    /** 選用：(x, y, z) => 該處地面高度或 null，讓碎石在石階與邊緣正確落地。未設定時以特效座標的 y 為地面。 */
    groundY: null,
    /** 選用：手動指定陽光方向（指向太陽的向量）。未呼叫時自動尋找場景中最亮的 DirectionalLight。 */
    setSun(dir) { sunWorld.set(dir.x, dir.y, dir.z).normalize(); sunFound = true; },

    update(dt, camera) {
      dt = Number.isFinite(dt) && dt > 0 ? dt : 0;
      uTime.value += dt;
      const t = uTime.value;
      if (camera) {
        camera.updateWorldMatrix(true, false);
        camPos.setFromMatrixPosition(camera.matrixWorld);
        if (!sunFound) findSun();
        v1.copy(sunWorld).transformDirection(camera.matrixWorldInverse.copy(camera.matrixWorld).invert());
        uSunView.value.copy(v1);
      }
      // 震動：強度為 trauma 平方，平滑噪聲
      if (dt > 0) { trauma = Math.max(0, trauma - dt * 1.55); shakeT += Math.min(dt, 0.1); if (shakeT > 1000) shakeT -= 1000; }
      const k = trauma * trauma;
      fx.shakeOffset.set(noise(0) * 0.28 * k, noise(1) * 0.24 * k, noise(2) * 0.20 * k);
      fx.shakeRoll = noise(3) * 0.055 * k;

      fx._fakerTick(dt);
      fx._slashTick(dt);
      fx._mageTick(dt); fx._ironTick(dt); fx._melodyTick(dt); fx._dragonTick(dt); fx._uikaStep(dt); fx._binTick(dt); fx._mikuTick(dt);
      chips.update(dt, 15, t);
      petals.update(dt, 4, t);

      for (const L of lasers) if (L) { L.phase = (L.phase + dt * (7 + 34 * L.charge * L.charge)) % (TAU * 100); if (L.visible || L.drawn) tinted('kangshen', ['laser'], () => drawLaser(L)); }
      for (const A of auras) if (A) { if (!A.look) { tinted('kangshen', ['aura'], () => drawAura(A, dt)); continue; } const old = {}; for (const k in A.look) { old[k] = PAL[k]; PAL[k] = A.look[k]; } drawAura(A, dt); Object.assign(PAL, old); }

      for (const set of ghostRoots.values()) {
        for (const s of set.slots) {
          if (!s.group.visible) continue;
          s.age += dt;
          if (s.age >= s.life) s.group.visible = false;
          else s.material.uniforms.uK.value = s.age / s.life;
        }
        if (set.left > 0 && dt > 0) {
          set.timer -= dt;
          if (set.timer <= 0) { set.left--; set.timer += set.interval; if (set.timer < 0) set.timer = 0; snapshot(set); }
        }
      }

      updateSlots(dt);
      qGeo.instanceCount = t > qDeath ? 1 : MAX_POLYS;

      // 沒有存活粒子時縮到最小繪製量；保留 1 個實例讓著色器在第一次繪製就編譯
      if (t > pDeath) { pGeo.instanceCount = Math.max(1, reservedUsed); pNext = RESERVED; }
      sGeo.instanceCount = t > sDeath ? 1 : MAX_SHOCKS;
      bGeo.instanceCount = t > bDeath ? MAX_LASERS : MAX_BEAMS;
      // 閒置時把時間歸零，避免長時間遊玩後的浮點誤差
      if (t > 600 && t > pDeath && t > bDeath && t > sDeath && t > qDeath) rebase();
    },

    shake(amount = 0.4) { if (Number.isFinite(amount)) trauma = clamp(trauma + amount, 0, 1); },

    dust(pos, { count = 8, radius = 0.5, up = 0.8, color: col } = {}) {
      const c = col === undefined || col === null ? PAL.dust : color.set(col);
      count = Math.min(count, 60);
      const sz = clamp(0.32 + radius * 0.3, 0.3, 1.1);
      for (let i = 0; i < count; i++) {
        const a = ((i + rnd(0.8)) / count) * TAU, r = radius * rnd(0.35, 1), v = rnd(0.9, 2.1) * (0.6 + radius * 0.8);
        const s = sz * rnd(0.7, 1.25);
        puff(pos.x + Math.cos(a) * r, pos.y + s * 0.28 + rnd(0.08), pos.z + Math.sin(a) * r, Math.cos(a) * v, up * rnd(0.4, 1.4), Math.sin(a) * v, s * 0.45, s * 1.35, rnd(0.45, 0.85), c, 0.92);
      }
    },

    /** 子彈命中：小而快，不蓋住被打中的人。 */
    bulletHit(pos, power = 0.3) {
      const p = clamp(power, 0, 1), { x, y, z } = pos, rot = rnd(TAU);
      begin(T.BURST, BILLBOARD, PAL.yellow, 1); at(x, y, z); E.s0 = 0.2 + 0.15 * p; E.s1 = 0.42 + 0.5 * p; E.life = 0.09 + 0.05 * p; E.rot = rot; E.add = 0.15; E.stretch = 0.12; emit();
      begin(T.GLOW, BILLBOARD, PAL.hot, 0.5); at(x, y, z); E.s0 = 0.4; E.s1 = 0.8 + 0.6 * p; E.life = 0.12; E.add = 0.6; E.stretch = 0.12; emit();
      for (let i = 0, n = 5 + Math.round(9 * p); i < n; i++) {
        const u = rnd(-0.6, 1), a = rnd(TAU), h = Math.sqrt(1 - u * u), v = rnd(4, 8) + 4 * p;
        spark(x, y, z, Math.cos(a) * h * v, u * v + 1.2, Math.sin(a) * h * v, rnd(0.03, 0.055), rnd(4, 7), rnd(0.18, 0.36), i % 3 ? PAL.yellow : PAL.orange, -12, 2.4);
      }
    },

    hitSpark(pos, power = 0.5) {
      const p = clamp(power, 0, 1), rot = rnd(TAU);
      const { x, y, z } = pos;
      const q = 4 + Math.round(4 * p); // 塵團先畫，墊在爆星下層
      for (let i = 0; i < q; i++) { const a = ((i + rnd(0.6)) / q) * TAU, v = rnd(3, 5.5) + 3 * p; puff(x, y, z, Math.cos(a) * v, rnd(-0.6, 2), Math.sin(a) * v, 0.2, rnd(0.55, 0.85) * (1 + 0.4 * p), rnd(0.4, 0.65), PAL.dust, 0.85, 0.02); }
      // 外層橘紅爆星、內層黃白爆星
      begin(T.BURST2, BILLBOARD, PAL.orange, 1); at(x, y, z); E.s0 = 0.7 + 0.5 * p; E.s1 = 1.9 + 2.3 * p; E.life = 0.2 + 0.12 * p; E.rot = rot; E.spin = 1.5; E.add = 0.12; E.stretch = 0.3; emit();
      begin(T.BURST, BILLBOARD, PAL.yellow, 1); at(x, y, z); E.s0 = 0.7 + 0.4 * p; E.s1 = 1.35 + 1.6 * p; E.life = 0.16 + 0.1 * p; E.rot = rot + 0.5; E.spin = -2; E.add = 0.1; E.stretch = 0.36; emit();
      begin(T.GLOW, BILLBOARD, PAL.hot, 0.85); at(x, y, z); E.s0 = 1.6 + p; E.s1 = 3 + 3 * p; E.life = 0.2; E.add = 0.7; E.stretch = 0.25; emit();
      begin(T.RING, BILLBOARD, PAL.hot, 0.95); at(x, y, z); E.s0 = 0.5; E.s1 = 2.0 + 2.4 * p; E.life = 0.28 + 0.08 * p; E.add = 0.3; E.stretch = 0.2; emit();
      const n = 9 + Math.round(13 * p);
      for (let i = 0; i < n; i++) {
        const u = rnd(-0.7, 1), a = rnd(TAU), h = Math.sqrt(1 - u * u), v = rnd(5, 9) + 7 * p * Math.random();
        spark(x, y, z, Math.cos(a) * h * v, u * v + 1.5, Math.sin(a) * h * v, rnd(0.07, 0.12) * (1 + 0.5 * p), rnd(4, 7), rnd(0.28, 0.55), i % 3 ? PAL.yellow : PAL.orange, -12, 2.4);
      }
      const m = 2 + Math.round(5 * p);
      for (let i = 0; i < m; i++) {
        const a = rnd(TAU), v = rnd(2.2, 4.2) + 2 * p;
        begin(T.STAR5, BILLBOARD, i % 2 ? PAL.yellow : PAL.hot, 1); at(x, y + 0.1, z);
        E.vx = Math.cos(a) * v; E.vz = Math.sin(a) * v; E.vy = rnd(2, 5); E.grav = -10; E.drag = 1; E.s0 = rnd(0.32, 0.5) * (0.85 + 0.5 * p); E.s1 = E.s0 * 0.6; E.life = rnd(0.5, 0.8); E.rot = rnd(TAU); E.spin = rnd(-9, 9); E.add = 0.06; emit();
      }
    },

    shockwave(pos, radius = 5) {
      const R = clamp(radius, 0.5, 20), { x, y, z } = pos;
      const o = sNext * 8, d = S.array;
      d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = uTime.value; d[o + 4] = R; d[o + 5] = 1.65; d[o + 6] = rnd(TAU); d[o + 7] = R * 0.17 + 0.25;
      S.touch(sNext);
      sNext = (sNext + 1) % MAX_SHOCKS;
      sDeath = Math.max(sDeath, uTime.value + 1.65);
      sGeo.instanceCount = MAX_SHOCKS;
      begin(T.GLOW, PLANE, PAL.hot, 1); at(x, y + 0.05, z); E.vy = 1; E.s0 = R * 0.7; E.s1 = R * 1.5; E.life = 0.26; E.add = 0.6; emit();
      begin(T.BURST, PLANE, PAL.hot, 0.95); at(x, y + 0.07, z); E.vy = 1; E.s0 = R * 0.3; E.s1 = R * 0.95; E.life = 0.2; E.rot = rnd(TAU); E.add = 0.3; emit();
      // 隨波前向外滾的塵團
      const n = Math.round(clamp(12 + R * 3.4, 12, 34));
      for (let i = 0; i < n; i++) {
        const a = ((i + rnd(0.7)) / n) * TAU, ca = Math.cos(a), sa = Math.sin(a), v = R * rnd(2.3, 3.1), s = (0.45 + R * 0.09) * rnd(0.75, 1.3);
        const gx = x + ca * R * 0.8, gz = z + sa * R * 0.8;
        if (fx.groundY && floorAt(gx, y, gz) < y - 2) continue; // 平台外沒有地面就不揚塵
        puff(x + ca * R * 0.12, y + s * 0.3, z + sa * R * 0.12, ca * v, rnd(0.6, 1.8), sa * v, s * 0.5, s * 1.7, rnd(0.6, 1.0), i % 3 ? PAL.dust : PAL.dustDark, 0.95, rnd(0.03));
      }
      // 中央塵柱
      for (let i = 0; i < 7; i++) { const a = rnd(TAU); puff(x + Math.cos(a) * 0.4, y + 0.3, z + Math.sin(a) * 0.4, Math.cos(a) * 1.6, rnd(2, 5.5), Math.sin(a) * 1.6, 0.4, rnd(1.0, 1.7), rnd(0.55, 0.9), PAL.dust, 0.9); }
      // 波前經過時跳起的石屑
      const m = Math.round(clamp(10 + R * 4.4, 10, 40));
      for (let i = 0; i < m; i++) {
        const a = rnd(TAU), r = Math.sqrt(Math.random()) * 0.92, rr = r * R, v = rnd(0.6, 2.4), px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
        const f = floorAt(px, y, pz);
        if (f < y - 2) continue;
        chips.spawn(px, f + 0.05, pz, Math.cos(a) * v, rnd(2.6, 6.4) * (1.15 - r * 0.45), Math.sin(a) * v, rnd(0.06, 0.2) * (0.75 + R * 0.06), rnd(0.9, 1.6), 0.55 * (1 - Math.pow(1 - r, 0.42)), f, 0, i % 3 ? PAL.stone : PAL.stoneDark, rnd(0.8, 1.15));
      }
    },

    flashbang(pos) {
      const { x, y, z } = pos, r0 = rnd(TAU);
      begin(T.GLOW, BILLBOARD, PAL.white, 1); at(x, y, z); E.s0 = 5; E.s1 = 15; E.life = 0.34; E.add = 0.9; E.stretch = 0.3; emit();
      begin(T.BURST2, BILLBOARD, PAL.white, 1); at(x, y, z); E.s0 = 1.2; E.s1 = 4.6; E.life = 0.22; E.rot = r0; E.spin = 1.5; E.add = 0.4; emit();
      begin(T.STAR4, BILLBOARD, PAL.white, 1); at(x, y, z); E.s0 = 2.4; E.s1 = 9; E.life = 0.3; E.rot = 0.1; E.add = 0.5; emit();
      begin(T.RING, BILLBOARD, PAL.white, 0.9); at(x, y, z); E.s0 = 0.6; E.s1 = 7; E.life = 0.36; E.add = 0.4; emit();
      for (let i = 0; i < 16; i++) { const a = rnd(TAU), u = rnd(-0.3, 1), h = Math.sqrt(1 - u * u), v = rnd(6, 13); spark(x, y, z, Math.cos(a) * h * v, u * v + 1, Math.sin(a) * h * v, rnd(0.05, 0.09), rnd(5, 8), rnd(0.25, 0.5), i % 3 ? PAL.white : PAL.yellow, -10, 2.2); }
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, v = rnd(1, 2.6); puff(x, y + 0.1, z, Math.cos(a) * v, rnd(0.3, 1.4), Math.sin(a) * v, 0.3, rnd(0.8, 1.3), rnd(0.8, 1.4), PAL.smoke, 0.7, 0.05, 0.8); }
    },

    muzzle(pos, dir, buffed = false, size = 1, mvx = 0, mvz = 0) {   // mvx、mvz：開槍的人的速度，火光跟著走
      basis(dir);
      const dx = v1.x, dy = v1.y, dz = v1.z, rx = v2.x, ry = v2.y, rz = v2.z, ux = v3.x, uy = v3.y, uz = v3.z;
      const near = clamp(camPos.distanceTo(pos) / 3.8, 0.2, 1); // 第一人稱時槍口就在眼前，縮小避免糊滿畫面
      const k = (buffed ? 1.55 : 1) * near * size, c = buffed ? PAL.gold : PAL.hot, c2 = buffed ? PAL.goldRed : PAL.orange;
      const { x, y, z } = pos;
      const flame = (ax, ay, az, w, len, col, life) => {
        begin(T.FLAME, STRETCH, col, 1);
        at(x + ax * len * 0.46, y + ay * len * 0.46, z + az * len * 0.46);
        E.vx = ax * 0.4 + mvx; E.vy = ay * 0.4; E.vz = az * 0.4 + mvz; E.s0 = w * 0.75; E.s1 = w; E.stretch = len / w; E.life = life; E.add = 0.1; emit();
      };
      begin(T.GLOW, BILLBOARD, c2, 0.8); at(x + dx * 0.2, y + dy * 0.2, z + dz * 0.2); E.vx = mvx; E.vz = mvz; E.s0 = 1.6 * k; E.s1 = 2.8 * k; E.life = 0.15; E.add = 0.55; emit();
      flame(dx, dy, dz, 0.8 * k, 2.0 * k, c2, 0.11);
      flame(dx, dy, dz, 0.46 * k, 1.35 * k, c, 0.13);
      for (const s of [-1, 1]) flame(rx * s * 0.85 + dx * 0.5, ry * s * 0.85 + dy * 0.5, rz * s * 0.85 + dz * 0.5, 0.42 * k, 0.95 * k, c, 0.095);
      begin(T.BURST2, BILLBOARD, c, 1); at(x + dx * 0.1, y + dy * 0.1, z + dz * 0.1); E.vx = mvx; E.vz = mvz; E.s0 = 0.6 * k; E.s1 = 1.15 * k; E.life = 0.1; E.rot = rnd(TAU); E.add = 0.25; emit();
      if (buffed) for (let i = 0; i < 2; i++) {
        begin(T.RING, PLANE, i ? PAL.gold : PAL.goldRed, 1); at(x + dx * (0.5 + i * 0.7) * near, y + dy * (0.5 + i * 0.7) * near, z + dz * (0.5 + i * 0.7) * near); E.vx = dx; E.vy = dy; E.vz = dz; E.s0 = 0.3 * near; E.s1 = (2.1 - i * 0.7) * near; E.life = 0.26 + i * 0.06; E.delay = i * 0.03; E.add = 0.35; emit();
      }
      const n = buffed ? 14 : 8;
      for (let i = 0; i < n; i++) {
        const a = rnd(TAU), r = rnd(0.05, 0.34), v = rnd(7, 16) * near, q = Math.cos(a) * r, w = Math.sin(a) * r;
        spark(x, y, z, (dx + rx * q + ux * w) * v, (dy + ry * q + uy * w) * v, (dz + rz * q + uz * w) * v, rnd(0.03, 0.055) * k, rnd(6, 10), rnd(0.12, 0.26), i % 2 ? c : c2, -6, 3);
      }
      if (near > 0.3) for (let i = 0; i < 6; i++) {   // 第一人稱不冒煙，免得擋住準星後面的人
        const v = rnd(1.2, 4.5) * near, s = rnd(0.28, 0.5) * k;
        puff(x + dx * 0.2, y + dy * 0.2, z + dz * 0.2, dx * v + rx * rnd(-0.6, 0.6), dy * v + rnd(0, 0.5), dz * v + rz * rnd(-0.6, 0.6), s * 0.4, s * 1.4, rnd(0.4, 0.75), PAL.smoke, 0.5, 0.09, 0.8);
      }
    },

    tracer(from, to, buffed = false) {
      const ph = rnd(100);
      if (buffed) {
        addBeam(from, to, 0.7, PAL.smoke, 0.45, 0.04, 2, ph);
        bulletStreak(from, to, PAL.gold, 5, 0.06);
        // 沿線飄散的金色火花
        for (let i = 0; i < 12; i++) {
          const s = Math.pow(Math.random(), 0.8);
          spark(from.x + (to.x - from.x) * s, from.y + (to.y - from.y) * s, from.z + (to.z - from.z) * s, rnd(-1.4, 1.4), rnd(-0.4, 1.8), rnd(-1.4, 1.4), rnd(0.05, 0.08), 4, rnd(0.35, 0.7), i % 2 ? PAL.gold : PAL.goldRed, -2, 1.5, 0.04);
        }
      } else {
        addBeam(from, to, 0.45, PAL.smoke, 0.32, 0.025, 2, ph);
        bulletStreak(from, to, PAL.hot, 3.2, 0.04);
      }
    },

    /** 子彈打中牆面。size 是彈痕大小（大狙為 1）；連射打在同一點時不重複疊彈痕，免得貼牆時整片變黑 */
    impact(pos, normal, size = 1) {
      basis(normal || { x: 0, y: 1, z: 0 });
      const nx = v1.x, ny = v1.y, nz = v1.z, rx = v2.x, ry = v2.y, rz = v2.z, ux = v3.x, uy = v3.y, uz = v3.z;
      const { x, y, z } = pos;
      const now = uTime.value, s = rnd(0.62, 0.85) * size;
      while (holes.length && holes[0].end <= now) holes.shift();
      if (!holes.some((h) => h.s >= s * 0.7 && Math.hypot(h.x - x, h.y - y, h.z - z) < h.s * 0.5)) {
        holes.push({ x, y, z, s, end: now + HOLE_LIFE });
        begin(T.HOLE, PLANE, PAL.hole, 0.95); at(x, y, z); E.vx = nx; E.vy = ny; E.vz = nz; E.s0 = E.s1 = s; E.rot = rnd(TAU); E.life = HOLE_LIFE; E.add = 0; emit();
      }
      begin(T.GLOW, PLANE, PAL.orange, 1); at(x, y, z); E.vx = nx; E.vy = ny; E.vz = nz; E.s0 = 0.35; E.s1 = 0.7; E.life = 0.45; E.add = 0.6; emit();
      begin(T.BURST, BILLBOARD, PAL.hot, 1); at(x + nx * 0.1, y + ny * 0.1, z + nz * 0.1); E.s0 = 0.35; E.s1 = 0.95; E.life = 0.1; E.rot = rnd(TAU); E.add = 0.25; emit();
      const spread = (s) => { const a = rnd(TAU), r = Math.sqrt(Math.random()) * s, q = Math.cos(a) * r, w = Math.sin(a) * r; E.dx = nx + rx * q + ux * w; E.dy = ny + ry * q + uy * w; E.dz = nz + rz * q + uz * w; };
      const floor = floorAt(x + nx * 0.4, y, z + nz * 0.4), fl = fx.groundY ? floor : ny > 0.5 ? y : y - 30;
      for (let i = 0; i < 9; i++) { spread(0.9); const v = rnd(2, 5.5); chips.spawn(x + nx * 0.06, y + ny * 0.06, z + nz * 0.06, E.dx * v, E.dy * v + rnd(0.6, 2), E.dz * v, rnd(0.03, 0.09), rnd(0.55, 1.0), 0, fl, 0, i % 3 ? PAL.stone : PAL.stoneDark, rnd(0.85, 1.15)); }
      for (let i = 0; i < 7; i++) { spread(0.7); const v = rnd(1, 4), s = rnd(0.3, 0.55), px = E.dx * v, py = E.dy * v, pz = E.dz * v; puff(x + nx * 0.12, y + ny * 0.12, z + nz * 0.12, px, py + 0.3, pz, s * 0.4, s * 1.5, rnd(0.4, 0.8), PAL.dust, 0.92); }
      for (let i = 0; i < 6; i++) { spread(1); const v = rnd(4, 9), px = E.dx * v, py = E.dy * v, pz = E.dz * v; spark(x, y, z, px, py, pz, rnd(0.035, 0.06), 6, rnd(0.15, 0.32), i % 2 ? PAL.yellow : PAL.orange); }
    },

    makeLaser() {
      const index = lasers.indexOf(null);
      if (index < 0) { console.warn('[fx] 雷射數量已達上限'); return { set: NOOP, dispose: NOOP }; }
      const L = { index, visible: false, drawn: false, from: new THREE.Vector3(), to: new THREE.Vector3(), charge: 0, phase: 0 };
      lasers[index] = L;
      return {
        set(visible, from, to, charge = 0) {
          if (lasers[index] !== L) return;
          L.visible = !!visible && !!from && !!to;
          if (L.visible) { L.from.copy(from); L.to.copy(to); L.charge = clamp(charge || 0, 0, 1); }
          tinted('kangshen', ['laser'], () => drawLaser(L)); // 立即寫入，與槍口同一幀更新
        },
        dispose() { if (lasers[index] !== L) return; L.visible = false; drawLaser(L); lasers[index] = null; },
      };
    },

    /**
     * 殘影。立即留下一個，其餘 count-1 個在接下來的 update 中每隔 interval 秒留下一個（適合衝刺開始時呼叫一次）。
     * 隱藏或 colorWrite=false 的網格會略過；includeHidden:true 可強制包含。
     */
    afterimage(target, { color: col = 0xff3346, life = 0.36, count = 4, interval = 0.055, includeHidden = false } = {}) {
      if (!target) return;
      const set = ghostRoots.get(target) || buildGhosts(target);
      set.color.set(col); set.life = Math.max(0.05, life); set.hidden = includeHidden;
      set.left = clamp(Math.round(count), 1, GHOSTS_PER_ROOT) - 1; set.interval = interval; set.timer = interval;
      snapshot(set);
    },
    /** 選用：載入角色後先建立殘影池，避免第一次衝刺時才配置。 */
    prepareAfterimage(target) { if (target && !ghostRoots.has(target)) buildGhosts(target); },

    speedlines(pos, dir, plain = false) {   // plain：只用白色
      basis(dir);
      const dx = v1.x, dy = v1.y, dz = v1.z, rx = v2.x, ry = v2.y, rz = v2.z, ux = v3.x, uy = v3.y, uz = v3.z;
      const n = 34;
      for (let i = 0; i < n; i++) {
        const a = ((i + rnd(0.8)) / n) * TAU, r = rnd(0.55, 1.6), q = Math.cos(a) * r, w = Math.sin(a) * r * 0.9, b = rnd(-1.8, 1.4), v = rnd(5, 10), kind = i % 5;
        begin(T.STREAK, STRETCH, plain || kind < 2 ? PAL.white : kind < 4 ? PAL.red : PAL.crimson, 0.95);
        at(pos.x + rx * q + ux * w + dx * b, pos.y + ry * q + uy * w + dy * b, pos.z + rz * q + uz * w + dz * b);
        // 光條相對世界往後掠過
        E.vx = -dx * v; E.vy = -dy * v; E.vz = -dz * v; E.s0 = rnd(0.08, 0.14); E.s1 = 0.03; E.stretch = rnd(14, 26); E.life = rnd(0.18, 0.34); E.delay = rnd(0.12); E.drag = 3; E.add = 0.1; E.fadeIn = 0.15; emit();
      }
    },

    gestureFlash(pos, camera) {
      if (camera) { camera.updateWorldMatrix(true, false); camPos.setFromMatrixPosition(camera.matrixWorld); }
      const dist = camPos.distanceTo(pos), k = clamp(dist / 3.4, 0.16, 1.25), { x, y, z } = pos;
      const layer = (tile, c, a, s0, s1, life, delay, rot, spin, add) => { begin(tile, BILLBOARD, c, a); at(x, y, z); E.s0 = s0 * k; E.s1 = s1 * k; E.life = life; E.delay = delay; E.rot = rot; E.spin = spin; E.add = add; E.stretch = 0.22 * k; emit(); };
      layer(T.GLOW, PAL.goldRed, 1, 1.2, 3.6, 0.45, 0, 0, 0, 0.6);
      layer(T.BURST2, PAL.gold, 1, 0.3, 1.7, 0.2, 0, rnd(TAU), 2, 0.25);
      layer(T.RING, PAL.gold, 1, 0.3, 3.0, 0.42, 0.03, 0, 0, 0.35);
      layer(T.STAR4, PAL.gold, 1, 0.8, 3.7, 0.46, 0, 0.12, 0.5, 0.3);
      layer(T.LENS, PAL.red, 1, 2.0, 5.4, 0.36, 0, 0, 0, 0.35);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + rnd(0.5), v = rnd(1.4, 3) * k;
        begin(T.STAR4, BILLBOARD, i % 2 ? PAL.gold : PAL.white, 1); at(x, y, z); E.vx = Math.cos(a) * v; E.vy = Math.sin(a) * v; E.vz = Math.sin(a * 1.7 + 1) * v; E.drag = 2.5; E.s0 = 0.08 * k; E.s1 = rnd(0.35, 0.6) * k; E.life = rnd(0.3, 0.55); E.delay = 0.08 + rnd(0.22); E.rot = rnd(0.6); E.add = 0.3; emit();
      }
      // 蓮花瓣沿面向鏡頭的平面綻開
      v1.subVectors(camPos, pos); if (v1.lengthSq() < 1e-6) v1.set(0, 0, 1);
      basis(v1);
      for (let i = 0; i < 20; i++) {
        const a = ((i + rnd(0.5)) / 20) * TAU, v = rnd(2.6, 5.2) * k, o = rnd(-0.2, 0.9) * k, q = Math.cos(a), w = Math.sin(a);
        petals.spawn(x + (v2.x * q + v3.x * w) * 0.15 * k, y + (v2.y * q + v3.y * w) * 0.15 * k, z + (v2.z * q + v3.z * w) * 0.15 * k,
          (v2.x * q + v3.x * w) * v + v1.x * o, (v2.y * q + v3.y * w) * v + v1.y * o + 1.1 * k, (v2.z * q + v3.z * w) * v + v1.z * o,
          rnd(0.17, 0.3) * k, rnd(0.8, 1.5), rnd(0.04), y - 30, k, i % 4 ? PAL.white : PAL.petalPale, rnd(0.9, 1.1));
      }
    },

    aura(object3D, color) {   // color：不用康神的紅金色時指定
      const index = auras.indexOf(null);
      if (index < 0) { console.warn('[fx] 光環數量已達上限'); return { set: NOOP, dispose: NOOP }; }
      const A = { index, object: object3D, on: false, level: 0, phase: 0, emit: 0, pos: new THREE.Vector3(), look: color === undefined ? null : TINT.aura(new THREE.Color(color)) };
      auras[index] = A;
      return {
        set(on) { A.on = !!on; },
        dispose() { if (auras[index] !== A) return; killReserved(auraSlot(index)); killReserved(auraSlot(index) + 1); auras[index] = null; },
      };
    },

    abyss(pos) {
      const { x, y, z } = pos;
      begin(T.RING, PLANE, PAL.cloud, 0.8); at(x, y + 0.4, z); E.vy = 1; E.s0 = 2; E.s1 = 17; E.life = 0.95; E.add = 0.2; emit();
      begin(T.GLOW, BILLBOARD, PAL.cloudWarm, 0.8); at(x, y + 1, z); E.s0 = 4; E.s1 = 10; E.life = 0.45; E.add = 0.6; emit();
      for (let i = 0; i < 16; i++) { // 皇冠狀外圈，拋起後落回
        const a = ((i + rnd(0.6)) / 16) * TAU, v = rnd(4.5, 7), s = rnd(1.3, 2.1);
        puff(x + Math.cos(a) * 0.8, y, z + Math.sin(a) * 0.8, Math.cos(a) * v, rnd(8, 13), Math.sin(a) * v, s * 0.5, s * 1.7, rnd(1.0, 1.5), i % 4 ? PAL.cloud : PAL.cloudWarm, 0.95, rnd(0.06), -4.5);
      }
      for (let i = 0; i < 9; i++) { const a = rnd(TAU), v = rnd(0, 2), s = rnd(1.4, 2.4); puff(x, y, z, Math.cos(a) * v, rnd(13, 22), Math.sin(a) * v, s * 0.5, s * 1.6, rnd(1.0, 1.6), PAL.cloud, 0.95, rnd(0.12), -5); }
      for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + rnd(0.3), v = rnd(12, 17), s = rnd(1.4, 2.4); puff(x, y - 0.3, z, Math.cos(a) * v, rnd(0, 1.4), Math.sin(a) * v, s * 0.6, s * 2, rnd(1.1, 1.8), PAL.cloud, 0.85, 0.05); }
    },

    // ======================== 擴充版：眼罩老師、NiKo、新宿
    /** 選用：低畫質時減少擴充版特效的粒子與等高線細節。 */
    setQuality(high) { quality = high ? 1 : 0.6; for (const s of tides) s.u.uQ.value = high ? 1 : 0; },

    /** 斥力衝擊波：每幀呼叫 set(true, pos, dir)；省略 dir 時由移動方向推算。飛過之處留下漸散的六角框。 */
    makeOrb() {
      const s = orbs.find((o) => !o.used);
      if (!s) { console.warn('[fx] 衝擊波數量已達上限'); return { set: NOOP, dispose: NOOP }; }
      const token = {}; s.used = token;
      const last = new THREE.Vector3(); let carry = 0;
      return {
        set(visible, pos, dir) {
          if (s.used !== token) return;
          if (!visible || !pos) { if (s.on) showSlot(s, false); return; }
          const p = s.u.uPos.value, d = s.u.uDir.value;
          if (!s.on) { showSlot(s, true); s.age = 0; last.set(pos.x, pos.y, pos.z); s.u.uSize.value = 0.75; s.u.uLevel.value = 1; carry = 1.2; }
          p.set(pos.x, pos.y, pos.z);
          v1.subVectors(p, last);
          const moved = v1.length();
          if (dir && dir.x * dir.x + dir.y * dir.y + dir.z * dir.z > 1e-6) d.set(dir.x, dir.y, dir.z).normalize(); else if (moved > 1e-3) d.copy(v1).divideScalar(moved);
          const gap = 2.2 / quality;
          for (carry += Math.min(moved, 6); carry > gap; carry -= gap) { const b = carry - gap; poly(p.x - d.x * b, p.y - d.y * b, p.z - d.z * b, d, 0.55, 1.15, 0.3, MODCOL.jiyue?.push?.copper || PAL.copper, { a: 0.7, px: 1.5, film: 0.35 }); }
          last.copy(p);
        },
        dispose() { if (s.used !== token) return; showSlot(s, false); s.used = false; },
      };
    },

    orbCast(pos, dir) {
      basis(dir);
      const d = { x: v1.x, y: v1.y, z: v1.z }, { x, y, z } = pos, k = clamp(camPos.distanceTo(pos) / 2.6, 0.36, 1);
      poly(x, y, z, d, 1.1 * k, 0.12 * k, 0.12, PAL.white, { a: 0.8, px: 1.5 });                     // 先吸一口氣
      for (let i = 0; i < 3; i++) poly(x + d.x * 0.35 * i * k, y + d.y * 0.35 * i * k, z + d.z * 0.35 * i * k, d, 0.15 * k, (1.5 - i * 0.35) * k, 0.26 + i * 0.05, i ? PAL.copper : PAL.white, { px: 3 - i * 0.6, film: 0.7, delay: 0.03 + i * 0.03, spin: i % 2 ? 2 : -2, move: 1.5 * k });
      const g = fx.groundY ? floorAt(x, y, z) : y - 1.4;
      if (y - g < 2.2) for (let i = 0, n = qn(7); i < n; i++) { const a = rnd(-0.9, 0.9), c = Math.cos(a), s = Math.sin(a), v = rnd(2.5, 4.5), h = Math.hypot(d.x, d.z) || 1, vx = (d.x * c - d.z * s) / h, vz = (d.z * c + d.x * s) / h; puff(x + vx * 0.5, g + 0.12, z + vz * 0.5, vx * v, rnd(0.2, 0.6), vz * v, 0.16, rnd(0.4, 0.65), rnd(0.35, 0.55), PAL.concreteDust, 0.6); }
    },

    orbBurst(pos, normal) {
      const { x, y, z } = pos;
      for (let i = 0, n = qn(12); i < n; i++) { const a = ((i + rnd(0.6)) / n) * TAU, v = rnd(5, 8.5); puff(x, y, z, Math.cos(a) * v, rnd(-0.4, 1.4), Math.sin(a) * v, 0.22, rnd(0.7, 1.15), rnd(0.35, 0.6), i % 3 ? PAL.concreteDust : PAL.concrete, 0.7, 0.02); }
      for (let i = 0; i < 4; i++) poly(x, y, z, null, 0.2, 1.7 - i * 0.35, 0.28 + i * 0.04, i % 2 ? PAL.copper : PAL.white, { px: 4 - i * 0.7, film: i ? 0.45 : 0.9, delay: i * 0.03, spin: i % 2 ? 1.6 : -1.6 });
      if (normal) { basis(normal); const n = { x: v1.x, y: v1.y, z: v1.z }; for (let i = 0; i < 2; i++) poly(x, y, z, n, 0.3, 2.6 - i * 0.8, 0.45, i ? PAL.white : PAL.copper, { px: 2.5, film: 0.6, delay: i * 0.05 }); }
      for (let i = 0, n = qn(14); i < n; i++) { const u = rnd(-0.5, 1), a = rnd(TAU), h = Math.sqrt(1 - u * u), v = rnd(5, 10); shard(x, y, z, Math.cos(a) * h * v, u * v, Math.sin(a) * h * v, rnd(0.1, 0.24), rnd(0.25, 0.45), i % 2 ? PAL.white : PAL.copper, -6, 3); }
    },

    /** 緩衝場。pos＝身體中心；fp=true 時相機在球內，只在視野邊緣顯示。 */
    makeShield() {
      const s = shields.find((o) => !o.used);
      if (!s) { console.warn('[fx] 緩衝場數量已達上限'); return { set: NOOP, dispose: NOOP }; }
      const token = {}; s.used = token; s.want = false; s.level = 0;
      return {
        set(on, pos, scale = 1, fp = false) {
          if (s.used !== token) return;
          if (pos) s.u.uPos.value.set(pos.x, pos.y, pos.z);
          s.u.uSize.value = 1.25 * scale; s.u.uFp.value = fp ? 1 : 0;
          if (on && !s.on) { s.age = 0; s.level = 0; s.u.uHit.value.w = 9; showSlot(s, true); }
          s.want = !!on;
        },
        dispose() { if (s.used !== token) return; s.want = false; s.level = 0; showSlot(s, false); s.used = false; },
      };
    },

    /** 攻擊停在緩衝場上：一顆定住的碎片與層層疊起的六角漣漪。 */
    shieldBlock(pos, dir) {
      const { x, y, z } = pos;
      let best = null, bd = 9;
      for (const s of shields) if (s.on) { const d = s.u.uPos.value.distanceToSquared(v1.set(x, y, z)); if (d < bd) { bd = d; best = s; } }
      const fp = best && best.u.uFp.value > 0.5;
      if (best) v1.set(x, y, z).sub(best.u.uPos.value); else v1.set(0, 0, 0);
      if (v1.lengthSq() < 0.01) { if (dir) v1.set(-dir.x, -dir.y, -dir.z); else v1.subVectors(camPos, pos); }
      basis(v1); // 朝外的方向
      const n = { x: v1.x, y: v1.y, z: v1.z }, rx = v2.x, ry = v2.y, rz = v2.z, ux = v3.x, uy = v3.y, uz = v3.z;
      if (best) best.u.uHit.value.set(n.x, n.y, n.z, 0);
      const k = fp ? 0.3 : 1, a0 = fp ? 0.6 : 1; // 自己在球內時縮小，避免擋住視線
      for (let i = 0; i < 4; i++) { const o = 0.05 + i * 0.13 * k; poly(x + n.x * o, y + n.y * o, z + n.z * o, n, 0.10 * k, (1.05 - i * 0.2) * k, 0.62 - i * 0.05, i % 2 ? PAL.inkTeal : PAL.white, { a: a0, px: 2.4 - i * 0.3, film: i ? 0.2 : 0.6, delay: i * 0.05, rot: 0.2 }); }
      for (let i = 0, m = qn(9); i < m; i++) { const a = rnd(TAU), r = rnd(0.2, 1), v = rnd(5, 9) * k, q = Math.cos(a) * r, w = Math.sin(a) * r; shard(x + n.x * 0.1, y + n.y * 0.1, z + n.z * 0.1, (n.x * 0.6 + rx * q + ux * w) * v, (n.y * 0.6 + ry * q + uy * w) * v, (n.z * 0.6 + rz * q + uz * w) * v, rnd(0.07, 0.15) * k, rnd(0.45, 0.7), i % 2 ? PAL.steel : PAL.teal, 0, 14); } // 阻力極大：飛出一點就懸停
    },

    /** 資訊過載：radius 公尺的刻度網格往外展開，time 秒後 0.5 秒內向中心收回。全部貼近地面，不遮住對手。 */
    tide(pos, radius = 12, time = 2) {
      const s = freeSlot(tides), { x, y, z } = pos;
      let g = floorAt(x, y + 0.1, z); if (y - g > 4 || g > y + 0.5) g = y;
      const R = Math.max(1, radius), sides = 32;
      s.u.uPos.value.set(x, g, z); s.u.uSize.value = R; s.u.uR.value = 0; s.time = Math.max(0.6, time); s.age = 0; s.u.uLevel.value = 1; showSlot(s, true);
      for (let i = 0; i < 3; i++) poly(x, g + 0.08 + i * 0.4, z, UP, 0.5, R * (0.95 - i * 0.25), 0.5, i ? PAL.teal : PAL.white, { sides, px: 2.5, film: i ? 0 : 0.35, delay: i * 0.07 });
      for (let i = 0; i < 2; i++) poly(x, g + 0.1 + i * 0.5, z, UP, R * (1 - i * 0.3), 0.3, 0.5, PAL.white, { sides, px: 2, delay: s.time + i * 0.05 }); // 收回
    },

    /** 坍縮波：約 0.6 秒的多角柱光束，黑色核心、白色稜線、青綠與銅金錯位邊。 */
    moonBeam(from, to) {
      const s = freeSlot(moons);
      s.u.uFrom.value.set(from.x, from.y, from.z); s.u.uTo.value.set(to.x, to.y, to.z); s.age = 0; s.u.uK.value = 0; s.u.uLevel.value = 1; showSlot(s, true);
      v3.subVectors(s.u.uTo.value, s.u.uFrom.value);
      const len = v3.length();
      basis(v3);
      const d = { x: v1.x, y: v1.y, z: v1.z }, rx = v2.x, ry = v2.y, rz = v2.z, ux = v3.x, uy = v3.y, uz = v3.z;
      const k = clamp(camPos.distanceTo(from) / 3, 0.28, 1), { x, y, z } = from;
      poly(x, y, z, d, 2.2 * k, 0.2 * k, 0.16, PAL.teal, { px: 2.5, film: 0.3 });
      for (let i = 0; i < 6; i++) { const o = Math.min(len * 0.95, 0.4 + i * 2.1); poly(x + d.x * o, y + d.y * o, z + d.z * o, d, i ? 0.5 : 0.3 * k, i ? 2.3 - i * 0.18 : 1.5 * k, 0.4, [PAL.white, PAL.copper, PAL.teal][i % 3], { px: 2.5, film: 0.4, delay: 0.02 + i * 0.03, spin: i % 2 ? 2 : -2 }); }
      for (let i = 0, n = qn(24); i < n; i++) { // 沿線被震開的平面碎角
        const o = rnd(0.8, len), a = rnd(TAU), v = rnd(2, 5), q = Math.cos(a), w = Math.sin(a), ox = rx * q + ux * w, oy = ry * q + uy * w, oz = rz * q + uz * w;
        shard(x + d.x * o + ox * 0.45, y + d.y * o + oy * 0.45, z + d.z * o + oz * 0.45, ox * v, oy * v, oz * v, rnd(0.08, 0.2), rnd(0.3, 0.6), [PAL.white, PAL.copper, PAL.teal][i % 3], -1, 3);
      }
      const e = to;
      for (let i = 0, n = qn(10); i < n; i++) { const a = (i / n) * TAU, v = rnd(3.5, 6.5), q = Math.cos(a) * v, w = Math.sin(a) * v; puff(e.x - d.x * 0.2, e.y - d.y * 0.2, e.z - d.z * 0.2, rx * q + ux * w - d.x * 1.5, ry * q + uy * w + 0.6, rz * q + uz * w - d.z * 1.5, 0.3, rnd(0.8, 1.3), rnd(0.45, 0.75), i % 2 ? PAL.concrete : PAL.concreteDust, 0.75, 0.05); }
      poly(e.x, e.y, e.z, null, 2.6, 0.3, 0.16, PAL.ink, { px: 4, film: 0.8 });
      for (let i = 0; i < 4; i++) poly(e.x, e.y, e.z, null, 0.3, 3.8 - i * 0.7, 0.42 + i * 0.04, [PAL.white, PAL.teal, PAL.copper, PAL.ink][i], { px: 4 - i * 0.6, film: i ? 0.2 : 0.8, delay: 0.1 + i * 0.03, spin: i % 2 ? 1.5 : -1.5 });
    },

    /** 引力點：每幀呼叫 set(true, pos, k01)，k01＝壽命進度。 */
    makeWell() {
      const s = wells.find((o) => !o.used);
      if (!s) { console.warn('[fx] 引力點數量已達上限'); return { set: NOOP, dispose: NOOP }; }
      const token = {}; s.used = token;
      return {
        set(visible, pos, k01 = 0) {
          if (s.used !== token) return;
          if (!visible || !pos) { if (s.on) showSlot(s, false); return; }
          if (!s.on) { showSlot(s, true); s.age = 0; s.u.uT.value = 0; s.u.uSize.value = 1; }
          s.u.uPos.value.set(pos.x, pos.y, pos.z); s.u.uK.value = clamp(k01 || 0, 0, 1);
          s.u.uLevel.value = clamp(0.15 + s.age / 0.18, 0, 1);
        },
        dispose() { if (s.used !== token) return; showSlot(s, false); s.used = false; },
      };
    },

    wellBurst(pos) {
      const { x, y, z } = pos;
      for (let i = 0; i < 4; i++) poly(x, y, z, null, 3.2 - i * 0.5, 0.12, 0.2 + i * 0.03, i % 2 ? PAL.inkTeal : PAL.teal, { px: 3, film: 0.35, delay: i * 0.025, spin: i % 2 ? 6 : -6 });
      for (let i = 0; i < 2; i++) poly(x, y, z, null, 0.15, 1.9 - i * 0.6, 0.32, i ? PAL.teal : PAL.white, { px: 3, film: 0.5, delay: 0.2 + i * 0.03 });
      for (let i = 0, n = qn(12); i < n; i++) { const u = rnd(-0.6, 1), a = rnd(TAU), h = Math.sqrt(1 - u * u), v = rnd(3, 6); shard(x, y, z, Math.cos(a) * h * v, u * v, Math.sin(a) * h * v, rnd(0.09, 0.2), rnd(0.3, 0.55), i % 2 ? PAL.teal : PAL.white, -5, 3); }
    },

    /** 一般拳擊命中：小六角壓力環與微塵。 */
    punchHit(pos, dir) {
      const { x, y, z } = pos; basis(dir || { x: camPos.x - x, y: camPos.y - y, z: camPos.z - z });
      const n = { x: v1.x, y: v1.y, z: v1.z };
      for (let i = 0; i < 2; i++) poly(x, y, z, i ? n : null, 0.12, 1.0 - i * 0.2, 0.22, i ? PAL.copper : PAL.white, { px: 3, film: 0.6, delay: i * 0.02 });
      for (let i = 0; i < 5; i++) { const a = rnd(TAU), v = rnd(2, 3.5); puff(x, y, z, Math.cos(a) * v, rnd(0, 1), Math.sin(a) * v, 0.12, rnd(0.3, 0.45), rnd(0.25, 0.4), PAL.concreteDust, 0.6); }
    },

    /** 臨界重擊：空間像薄板一樣裂開，白與銅金的平面稜角。 */
    critHit(pos, dir) {
      basis(dir || { x: 0, y: 0, z: 1 });
      const { x, y, z } = pos, n = { x: v1.x, y: v1.y, z: v1.z }, rx = v2.x, ry = v2.y, rz = v2.z, ux = v3.x, uy = v3.y, uz = v3.z, r0 = rnd(TAU);
      const k = clamp(camPos.distanceTo(pos) / 2.4, 0.45, 1);
      for (let i = 0; i < 4; i++) poly(x, y, z, null, 0.2 * k, (2.5 - i * 0.5) * k, 0.3 + i * 0.05, i % 2 ? PAL.copper : PAL.white, { sides: i < 2 ? 3 : 4, px: 5 - i, film: 0.9 - i * 0.2, rot: r0 + i * 0.55, delay: i * 0.025 });
      poly(x + n.x * 0.3, y + n.y * 0.3, z + n.z * 0.3, n, 0.3 * k, 2.2 * k, 0.36, PAL.white, { px: 3.5, film: 0.5 });
      for (let i = 0, m = qn(22); i < m; i++) { // 大而扁的裂片，沿出拳方向炸開
        const a = (i / m) * TAU + rnd(0.2), r = rnd(0.5, 1.2), v = rnd(4, 9) * k, q = Math.cos(a) * r, w = Math.sin(a) * r, s = i % 4 ? rnd(0.14, 0.3) : rnd(0.4, 0.6);
        shard(x, y, z, (n.x * 0.7 + rx * q + ux * w) * v, (n.y * 0.7 + ry * q + uy * w) * v, (n.z * 0.7 + rz * q + uz * w) * v, s * k, rnd(0.3, 0.5), i % 2 ? PAL.white : PAL.copper, -3, 4);
      }
    },

    /** 逆流自癒：青綠細環繞身上升。pos＝腳底 */
    heal(pos) {
      const { x, y, z } = pos;
      for (let i = 0; i < 4; i++) poly(x, y + 0.08, z, UP, 0.72, 0.46, 0.75, i % 2 ? PAL.white : PAL.teal, { a: 0.9, sides: 32, px: 2.2, move: 2.3, delay: i * 0.11 });
    },

    /** NiKo 怒拍空氣的震波 */
    slap(pos, dir) {
      basis(dir);
      const dx = v1.x, dy = v1.y, dz = v1.z, rx = v2.x, ry = v2.y, rz = v2.z, ux = v3.x, uy = v3.y, uz = v3.z, { x, y, z } = pos;
      const k = clamp(camPos.distanceTo(pos) / 2.4, 0.4, 1), a0 = k < 0.7 ? 0.65 : 1;
      begin(T.BURST, BILLBOARD, PAL.yellow, a0); at(x, y, z); E.s0 = 0.4 * k; E.s1 = 1.3 * k; E.life = 0.14; E.rot = rnd(TAU); E.add = 0.15; E.stretch = 0.05; emit();
      for (let i = 0; i < 3; i++) { const o = (0.15 + i * 0.55) * k; begin(T.RING, PLANE, i === 1 ? PAL.steel : PAL.white, a0); at(x + dx * o, y + dy * o, z + dz * o); E.vx = dx; E.vy = dy; E.vz = dz; E.s0 = (0.3 + i * 0.2) * k; E.s1 = (1.8 + i) * k; E.life = 0.26 + i * 0.05; E.delay = i * 0.035; E.add = 0.12; emit(); }
      for (let i = 0, n = qn(16); i < n; i++) { const a = ((i + rnd(0.6)) / n) * TAU, r = rnd(0.45, 0.85), v = rnd(7, 12), q = Math.cos(a) * r, w = Math.sin(a) * r; spark(x + (rx * q + ux * w) * 0.4 * k, y + (ry * q + uy * w) * 0.4 * k, z + (rz * q + uz * w) * 0.4 * k, (dx + rx * q + ux * w) * v, (dy + ry * q + uy * w) * v, (dz + rz * q + uz * w) * v, rnd(0.05, 0.08) * k, rnd(7, 12), rnd(0.14, 0.26), PAL.white, 0, 5); }
      for (let i = 0, n = qn(8); i < n; i++) { const a = (i / n) * TAU, v = rnd(2, 4), q = Math.cos(a) * 0.8, w = Math.sin(a) * 0.8; puff(x + dx * 0.4, y + dy * 0.4, z + dz * 0.4, (dx + rx * q + ux * w) * v, (dy + ry * q + uy * w) * v, (dz + rz * q + uz * w) * v, 0.15 * k, rnd(0.45, 0.75) * k, rnd(0.3, 0.5), PAL.smoke, 0.6, 0.03); }
    },

    /** NiKo 急停：腳邊小揚塵與白色弧光。pos＝腳底 */
    steady(pos) {
      const { x, y, z } = pos, a0 = rnd(TAU);
      for (let i = 0; i < 5; i++) { const a = a0 + (i / 5) * TAU, v = rnd(1.2, 2.2); puff(x + Math.cos(a) * 0.25, y + 0.1, z + Math.sin(a) * 0.25, Math.cos(a) * v, rnd(0.2, 0.6), Math.sin(a) * v, 0.12, rnd(0.3, 0.45), rnd(0.3, 0.45), PAL.concreteDust, 0.75); }
      begin(T.RING, PLANE, PAL.white, 0.9); at(x, y + 0.04, z); E.vy = 1; E.s0 = 1.9; E.s1 = 0.9; E.life = 0.24; E.add = 0.3; emit();
      for (let i = 0; i < 9; i++) { const a = a0 + (i / 8) * Math.PI * 0.9, r = 0.62; spark(x + Math.cos(a) * r, y + 0.12 + 0.02 * i, z + Math.sin(a) * r, -Math.sin(a) * 2.6, 0.25, Math.cos(a) * 2.6, 0.055, 6, 0.16 + 0.012 * i, PAL.white, 0, 3, i * 0.008); }
    },

    /** 木屑：子彈或斬波打穿木門。pos＝命中點、n＝噴出方向 */
    splinter(pos, n) {
      const { x, y, z } = pos, fl = floorAt(x + n.x * 0.4, y, z + n.z * 0.4);
      for (let i = 0, m = qn(15); i < m; i++) { const v = rnd(2, 6.5), s = 1.7; chips.spawn(x + n.x * 0.06, y + n.y * 0.06, z + n.z * 0.06, n.x * v + rnd(-s, s), n.y * v + rnd(-0.4, 2.6), n.z * v + rnd(-s, s), rnd(0.035, 0.1), rnd(0.6, 1.15), 0, fl, 0, [PAL.wood, PAL.woodPale, PAL.woodDark][i % 3], rnd(0.85, 1.2)); }
      for (let i = 0, m = qn(5); i < m; i++) { const v = rnd(0.8, 2.6); puff(x + n.x * 0.1, y + n.y * 0.1, z + n.z * 0.1, n.x * v + rnd(-0.5, 0.5), rnd(0, 0.8), n.z * v + rnd(-0.5, 0.5), 0.1, rnd(0.3, 0.55), rnd(0.35, 0.6), PAL.sawdust, 0.8, 0.02, 0.4); }
    },

    /** 混凝土或木箱（kind 為 'wood'）碎裂。pos＝方塊中心、size＝全尺寸 {x,y,z} */
    shatter(pos, size, kind) {
      const wood = kind === 'wood', cA = wood ? PAL.woodPale : PAL.concrete, cB = wood ? PAL.wood : PAL.concreteDark, dust = wood ? PAL.sawdust : PAL.concreteDust;
      const { x, y, z } = pos, sx = size?.x || 1.5, sy = size?.y || 1.2, sz = size?.z || 1.5, vol = Math.cbrt(sx * sy * sz), low = y - sy / 2;
      const n = qn(clamp(20 + vol * 18, 22, 56)), big = clamp(vol * 0.12, 0.08, 0.22);
      for (let i = 0; i < n; i++) {
        const ox = rnd(-0.5, 0.5), oy = rnd(-0.5, 0.5), oz = rnd(-0.5, 0.5), px = x + ox * sx, pz = z + oz * sz, v = rnd(2.5, 6.5);
        const f = fx.groundY ? floorAt(px + ox * 2, low + 0.2, pz + oz * 2) : low;
        chips.spawn(px, y + oy * sy, pz, ox * v * 1.7, rnd(1.8, 6) * (0.7 + oy), oz * v * 1.7, big * (i % 4 ? rnd(0.25, 0.6) : rnd(0.7, 1.15)), rnd(1.1, 2.0), rnd(0.03), f, 0, i % 3 ? cA : cB, rnd(0.8, 1.2));
      }
      for (let i = 0, m = qn(clamp(12 + vol * 7, 14, 26)); i < m; i++) {
        const ox = rnd(-0.5, 0.5), oy = rnd(-0.5, 0.4), oz = rnd(-0.5, 0.5), v = rnd(2, 4.5), s = clamp(vol * 0.55, 0.4, 1.1) * rnd(0.7, 1.3);
        puff(x + ox * sx, y + oy * sy, z + oz * sz, ox * v * 2, rnd(0.5, 2.6), oz * v * 2, s * 0.5, s * 1.7, rnd(0.7, 1.3), i % 3 ? dust : cA, 0.92, rnd(0.05), 0.6);
      }
      begin(T.BURST2, BILLBOARD, PAL.white, 0.85 * calm); at(x, y, z); E.s0 = vol * 0.6; E.s1 = vol * 2; E.life = 0.14; E.rot = rnd(TAU); E.add = 0.2; E.stretch = 0.5; emit();
      for (let i = 0, m = qn(12); i < m; i++) { const a = rnd(TAU), v = rnd(5, 10); spark(x, y, z, Math.cos(a) * v, rnd(1, 7), Math.sin(a) * v, rnd(0.04, 0.07), rnd(5, 8), rnd(0.2, 0.4), i % 2 ? PAL.hot : PAL.steel, -12, 2.5); }
    },

    reset() {
      P.clear(); B.clear(); S.clear(); chips.clear(); petals.clear(); fx._fakerReset(); fx._slashReset(); fx._mageReset(); fx._ironReset(); fx._melodyReset(); fx._dragonReset(); fx._uikaReset(); fx._binReset(); fx._mikuReset();
      pDeath = bDeath = sDeath = 0; pNext = RESERVED; bNext = MAX_LASERS; sNext = 0;
      uTime.value = 1; holes.length = 0;
      trauma = 0; fx.shakeOffset.set(0, 0, 0); fx.shakeRoll = 0;
      for (const L of lasers) if (L) { L.visible = false; L.drawn = false; }
      for (const A of auras) if (A) { A.on = false; A.level = 0; A.emit = 0; }
      for (const list of allSlots) for (const s of list) { s.want = false; s.level = 0; s.age = 0; showSlot(s, false); }
      Q.clear(); qNext = 0; qDeath = 0;
      pruneGhosts();
      for (const set of ghostRoots.values()) { set.left = 0; for (const s of set.slots) s.group.visible = false; }
    },

    dispose() {
      for (const t of [...ghostRoots.keys()]) disposeGhosts(t);
      lasers.fill(null); auras.fill(null);
      chips.mesh.dispose(); petals.mesh.dispose();
      for (const d of disposables) d.dispose();
      scene.remove(root);
    },

    /** 開發用統計 */
    debug: { get time() { return uTime.value; }, get trauma() { return trauma; }, get ghostRoots() { return ghostRoots.size; },
      /** 目前存活的粒子數、使用中的擴充效果名額 */
      get alive() { const t = uTime.value, d = P.array; let n = 0; for (let i = 0; i < MAX_PARTICLES; i++) { const a = t - d[i * 24 + 3]; if (a < d[i * 24 + 7] && a > -3) n++; } return n; },
      get slots() { return allSlots.map((l) => l.filter((s) => s.on).length); } },
  };

  // Faker 的特效放在 fx-faker.js，共用這裡的粒子與多邊形環
  Object.assign(fx, fakerFX({ root, shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PLANE, PAL, puff, spark, poly, rnd, clamp, basis, v1, v2, v3, camPos, qn, floorAt }));
  Object.assign(fx, slashFX({ root, shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PLANE, PAL, puff, spark, poly, rnd, clamp, basis, v1, v2, v3, camPos, qn, floorAt }));
  Object.assign(fx, ironFX({ shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, puff, spark, poly, rnd, clamp, qn, floorAt }));
  Object.assign(fx, melodyFX({ shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, spark, poly, rnd, clamp, qn, floorAt, camPos }));
  Object.assign(fx, dragonFX({ shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, spark, poly, rnd, clamp, qn, floorAt, camPos }));
  Object.assign(fx, mageFX({ root, shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PLANE, PAL, puff, spark, poly, rnd, clamp, basis, v1, v2, v3, camPos, qn, floorAt }));
  Object.assign(fx, uikaFX({ root, shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PLANE, PAL, puff, spark, poly, rnd, clamp, qn, floorAt }));
  Object.assign(fx, frogFX({ addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, poly, rnd, clamp, qn, floorAt, puff, chips }));
  Object.assign(fx, binFX({ shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, spark, poly, rnd, clamp, qn, floorAt }));
  Object.assign(fx, mikuFX({ shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, spark, poly, rnd, clamp, floorAt }));
  Object.assign(fx, laoFX({ shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, spark, puff, chips, poly, rnd, clamp, qn, floorAt }));
  Object.assign(fx, shyFX({ shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, spark, puff, chips, poly, rnd, clamp, qn, floorAt }));

  // 依角色套用外部配色。沒有主人的特效由 fx.owner 指明是誰放的
  const paint = (name, id, key) => { const raw = fx[name]; fx[name] = (...a) => tinted(id || fx.owner, key(a), () => raw.apply(fx, a)); };
  for (const [name, id, ...keys] of [['orbCast', 'jiyue', 'push'], ['shieldBlock', 'jiyue', 'shield'], ['tide', 'jiyue', 'field'], ['moonBeam', 'jiyue', 'beam', 'beamCore'], ['wellBurst', 'jiyue', 'pull'], ['punchHit', 'jiyue', 'push'], ['critHit', 'jiyue', 'crit'], ['heal', 'jiyue', 'heal'],
    ['boltCast', 'faker', 'bolt'], ['boltHit', 'faker', 'bolt'], ['goldFlash', 'faker', 'flash'], ['evade', 'faker', 'flash'], ['hush', 'faker', 'wall'], ['guardsRise', 'faker', 'wall'], ['guardsHit', 'faker', 'wall'], ['guardsEnd', 'faker', 'wall'],
    ['gestureFlash', 'kangshen', 'aura'], ['shockwave', 'nailong', 'shock'], ['slap', 'niko', 'slap'], ['steady', 'niko', 'steady'], ['muzzle', null, 'muzzle'], ['tracer', null, 'tracer'], ['hitSpark', null, 'hit'], ['bulletHit', null, 'hit']]) paint(name, id, () => keys);
  paint('orbBurst', 'jiyue', (a) => [a[2] === 'beam' ? 'beam' : 'push']);
  /** 外部配色：{ 角色: { 特效: '#rrggbb' } }；傳空物件即還原 */
  fx.setColors = (map = {}) => {
    for (const k of Object.keys(MODCOL)) delete MODCOL[k];
    for (const [id, m] of Object.entries(map)) { MODCOL[id] = {}; for (const [k, v] of Object.entries(m)) if (TINT[k]) MODCOL[id][k] = TINT[k](new THREE.Color(v)); }
    fx._fakerColors(map.faker);
    fx._slashColors(map.slash_fighter);
    fx._mageColors(map.arcane_mage);
    fx._ironColors(map.iron_warrior);
    fx._melodyColors(map.melody_support);
    fx._dragonColors(map.defense_dragon);
    fx._binColors(map.bin_toplaner);
    fx._mikuColors(map.hatsune_miku);
    fx._laoColors(map.lao_da);
    fx._shyColors(map.theshy_top);
    const j = map.jiyue || {}, set = (u, k, v, m = 1) => { if (v) u[k].value.set(v).multiplyScalar(m); else u[k].value.setRGB(...SPACE[k]); };
    const two = (list, pull, push, ink) => { for (const s of list) { set(s.u, 'PULL', pull, 0.28); set(s.u, 'PULL_HI', pull); set(s.u, 'PUSH', push, 0.65); set(s.u, 'PUSH_HI', push); set(s.u, 'INK', ink); } };
    two(orbs, null, j.push); two(shields, j.shield); two(tides, j.field); two(moons, j.beam, j.beam, j.beamCore); two(wells, j.pull);
    const h = map.nailong?.shock; if (h) { heat.uHeat.value.set(h); heat.uRing.value.set(h); } else { heat.uHeat.value.setRGB(1, 0.42, 0.10); heat.uRing.value.setRGB(1, 0.66, 0.24); }
  };

  function rebase() {
    P.clear(); B.clear(); S.clear(); Q.clear();
    pDeath = bDeath = sDeath = qDeath = 0;
    uTime.value = 1; holes.length = 0;
    for (const L of lasers) if (L && L.visible) drawLaser(L);
  }

  P.clear(); B.clear(); S.clear(); Q.clear();
  uTime.value = 1; holes.length = 0;
  return fx;
}
