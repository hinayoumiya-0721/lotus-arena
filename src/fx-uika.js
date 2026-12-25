// 三角初華專屬特效與程式化道具：
// 1. 失真吉他外圈甜區弧形波（內圈淡紫、外圈亮紫紅電流甜區）
// 2. 「小心初華的路障」（CanvasTexture 黃黑斜紋＋紅色驚嘆號三角＋粗體「小心初華」，A 型鐵架 Low-Poly）
// 3. 「復仇滾木（cos 睦）」（帶刺原木滾筒＋淺薄荷綠短髮雙鬢＋黃色淡漠表情＋迷你小黃瓜吊飾）
// 4. 焦躁舞步跑速拖尾、夢塵紫光、昏睡頭頂旋轉 Zzz / 音符、打醒爆發
import * as THREE from 'three';

const FLAT_VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
// u: 掃弦角度 0..1，v: 半徑正規化 0..1（甜區約 0.44..1.0）
const STRUM_FRAG = /* glsl */`
  uniform vec3 uIn, uOut, uRim;
  uniform float uK, uSweet0;
  varying vec2 vUv;
  void main() {
    float head = uK * 1.45;
    float d = head - vUv.x;
    float trail = step(0.0, d) * exp(-d * 3.8) * (1.0 - smoothstep(0.62, 1.0, uK));
    float sweet = smoothstep(uSweet0 - 0.04, uSweet0 + 0.03, vUv.y);
    float ringEdge = smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.92, 1.0, vUv.y));
    float divider = exp(-abs(vUv.y - uSweet0) * 32.0);
    float wave = 0.5 + 0.5 * sin(vUv.x * 46.0 - uK * 24.0 + vUv.y * 16.0);
    float outerBand = sweet * (0.55 + 0.45 * smoothstep(0.75, 0.96, vUv.y) + 0.25 * wave);
    float a = trail * ringEdge * mix(0.24, 0.92, sweet) + trail * divider * 0.6;
    if (a < 0.02) discard;
    vec3 col = mix(uIn, mix(uOut, uRim, smoothstep(0.80, 0.98, vUv.y) * 0.65), sweet);
    col += uRim * divider * 0.55;
    gl_FragColor = vec4(col * a * (0.85 + 0.35 * outerBand), clamp(a * 0.72, 0.0, 0.92));
  }
`;

function arcGeo(r0, r1, span, n = 34) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n - 0.5) * span, s = Math.sin(a), c = Math.cos(a);
    pos.push(s * r0, 0, c * r0, s * r1, 0, c * r1);
    uv.push(i / n, 0, i / n, 1);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function makeBarrierTex() {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  // 底色警示黃
  g.fillStyle = '#ffd230';
  g.fillRect(0, 0, 512, 256);
  // 上下黃黑斜紋邊
  g.fillStyle = '#18181c';
  for (let x = -64; x < 576; x += 48) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 24, 0); g.lineTo(x + 4, 42); g.lineTo(x - 20, 42); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(x, 214); g.lineTo(x + 24, 214); g.lineTo(x + 4, 256); g.lineTo(x - 20, 256); g.closePath(); g.fill();
  }
  // 細框線
  g.strokeStyle = '#18181c'; g.lineWidth = 8; g.strokeRect(4, 4, 504, 248);
  // 紅色警告三角與驚嘆號
  g.beginPath(); g.moveTo(92, 68); g.lineTo(148, 178); g.lineTo(36, 178); g.closePath();
  g.fillStyle = '#e02424'; g.fill();
  g.lineWidth = 8; g.strokeStyle = '#18181c'; g.stroke();
  g.fillStyle = '#fff'; g.font = 'bold 74px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('!', 92, 140);
  // 清晰粗體字：小心初華
  g.fillStyle = '#151418';
  g.font = '900 84px "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('小心初華', 322, 132);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeBarkTex() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#6f482b'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 42; i++) {
    const x = (i * 37) % 256;
    g.fillStyle = i % 2 ? '#59361e' : '#855836';
    g.fillRect(x, 0, 8 + (i % 7), 256);
    g.fillStyle = '#3d2413';
    g.fillRect(x + 2, (i * 53) % 200, 3, 28 + (i % 24));
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makeMutsumiFaceTex() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const g = cv.getContext('2d');
  // 淡黃色皮膚圓臉底
  g.fillStyle = '#f8e6be';
  g.fillRect(0, 0, 256, 256);
  // 淡漠垂眼（cos 睦經典死魚眼）
  g.fillStyle = '#383028';
  g.fillRect(60, 114, 48, 8);
  g.fillRect(148, 114, 48, 8);
  g.fillStyle = '#e5a448';
  g.beginPath(); g.ellipse(84, 134, 16, 13, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(172, 134, 16, 13, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2d2418';
  g.beginPath(); g.arc(84, 135, 7, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(172, 135, 7, 0, Math.PI * 2); g.fill();
  // 淡淡一字嘴
  g.strokeStyle = '#684e3c'; g.lineWidth = 5; g.lineCap = 'round';
  g.beginPath(); g.moveTo(114, 182); g.lineTo(142, 182); g.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeZzzTex(label) {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.font = '900 78px sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = '#2b1348'; g.strokeText(label, 64, 68);
  g.fillStyle = label === 'Zzz' ? '#d8b4ff' : '#ffd86b';
  g.fillText(label, 64, 68);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildBarrierMesh(signMat, metalMat, darkMat) {
  const g = new THREE.Group();
  g.name = 'fx-uika-barrier';
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.78, 0.14), [darkMat, darkMat, darkMat, darkMat, signMat, signMat]);
  board.position.y = 0.78;
  board.castShadow = board.receiveShadow = true;
  g.add(board);
  // A 型斜架金屬腿
  const legGeo = new THREE.BoxGeometry(0.08, 1.18, 0.08);
  for (const sx of [-0.92, 0.92]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, metalMat);
      leg.position.set(sx, 0.56, sz * 0.14);
      leg.rotation.x = sz * -0.22;
      leg.castShadow = true;
      g.add(leg);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.50), metalMat);
    bar.position.set(sx, 0.24, 0);
    g.add(bar);
  }
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(2.30, 0.07, 0.18), darkMat);
  topRail.position.y = 1.17;
  g.add(topRail);
  g.userData = { board, hitT: 0 };
  return g;
}

function buildLogMesh(barkMat, spikeMat, hairMat, faceMat, cucMat, twineMat) {
  const g = new THREE.Group();
  g.name = 'fx-uika-log';
  const spin = new THREE.Group();
  spin.position.y = 0.62;
  g.add(spin);
  // 橫向原木巨筒
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 2.04, 14), barkMat);
  cyl.rotation.z = Math.PI / 2;
  cyl.castShadow = true;
  spin.add(cyl);
  // 周身短刺
  const coneGeo = new THREE.ConeGeometry(0.11, 0.34, 5);
  for (const x of [-0.72, -0.24, 0.24, 0.72]) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (x > 0 ? 0.52 : 0);
      const sp = new THREE.Mesh(coneGeo, spikeMat);
      sp.position.set(x, Math.cos(a) * 0.64, Math.sin(a) * 0.64);
      sp.rotation.x = Math.PI / 2 - a;
      spin.add(sp);
    }
  }
  // cos 睦彩蛋：不隨滾筒轉到看不見，正面固定朝向觀眾／前方！
  const head = new THREE.Group();
  head.position.set(0, 0.64, 0.26);
  g.add(head);
  // 黃色淡漠臉貼片（正對滾出方向＋微向上，讓雙方都一眼看清）
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.10, 14), [hairMat, faceMat, hairMat]);
  face.rotation.x = Math.PI / 2 - 0.18;
  face.position.set(0, 0.04, 0.34);
  head.add(face);
  // 淺薄荷綠短髮圓帽＋雙側鬢髮造型塊
  const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.51, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
  hairTop.scale.set(1.04, 0.92, 0.92);
  hairTop.position.set(0, 0.14, 0.22);
  head.add(hairTop);
  const bangGeo = new THREE.BoxGeometry(0.16, 0.26, 0.12);
  for (const bx of [-0.26, -0.09, 0.09, 0.26]) {
    const b = new THREE.Mesh(bangGeo, hairMat);
    b.position.set(bx, 0.22, 0.44);
    b.rotation.x = -0.18;
    head.add(b);
  }
  const lockGeo = new THREE.BoxGeometry(0.18, 0.52, 0.22);
  for (const sx of [-1, 1]) {
    const lock = new THREE.Mesh(lockGeo, hairMat);
    lock.position.set(sx * 0.44, -0.02, 0.28);
    lock.rotation.z = sx * -0.18;
    head.add(lock);
  }
  // 迷你小黃瓜吊飾（綁在右側滾木邊）
  const charm = new THREE.Group();
  charm.position.set(0.86, 0.52, 0.38);
  g.add(charm);
  const twine = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 5), twineMat);
  twine.position.y = -0.08;
  charm.add(twine);
  const cuc = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.28, 4, 7), cucMat);
  cuc.position.set(0.04, -0.26, 0.08);
  cuc.rotation.z = 0.55;
  cuc.rotation.x = 0.3;
  charm.add(cuc);
  g.userData = { spin, charm };
  return g;
}

export function uikaFX(k) {
  const { root, shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PLANE, PAL, puff, spark, poly, rnd, clamp, qn, floorAt } = k;
  const TAU = Math.PI * 2;
  const own = o => { disposables.push(o); return o; };
  const cIn = new THREE.Color(0x6d35b8), cOut = new THREE.Color(0xd832ff), cRim = new THREE.Color(0xff4a8a), cGold = new THREE.Color(0xffd66b), cMint = new THREE.Color(0x8ce8c4);

  // ── 掃弦弧光池 ──
  const arcGeoObj = own(arcGeo(0.55, 5.82, 2.16));
  const arcs = Array.from({ length: 4 }, () => {
    const m = shader('fx-uika-strum', FLAT_VERT, STRUM_FRAG, {
      uIn: { value: cIn.clone() }, uOut: { value: cOut.clone() }, uRim: { value: cRim.clone() },
      uK: { value: 0 }, uSweet0: { value: (3.1 - 0.55) / (5.82 - 0.55) },
    }, { fog: false, side: THREE.DoubleSide });
    const mesh = addMesh(new THREE.Mesh(arcGeoObj, m), null, 14, 'fx-uika-strum');
    mesh.matrixAutoUpdate = true; mesh.visible = false; mesh.rotation.order = 'YXZ';
    return { mesh, u: m.uniforms, on: false, age: 0, dur: 0.28 };
  });

  // ── 路障與滾木共用材質與貼圖 ──
  const barTex = own(makeBarrierTex());
  const barkTex = own(makeBarkTex());
  const faceTex = own(makeMutsumiFaceTex());
  const signMatBase = own(new THREE.MeshLambertMaterial({ map: barTex }));
  const metalMat = own(new THREE.MeshLambertMaterial({ color: 0x3b3e48 }));
  const darkMat = own(new THREE.MeshLambertMaterial({ color: 0x1d1c22 }));
  const barkMat = own(new THREE.MeshLambertMaterial({ map: barkTex }));
  const spikeMat = own(new THREE.MeshLambertMaterial({ color: 0xb99a74 }));
  const hairMat = own(new THREE.MeshLambertMaterial({ color: 0x9fdac6 }));
  const faceMat = own(new THREE.MeshLambertMaterial({ map: faceTex }));
  const cucMat = own(new THREE.MeshLambertMaterial({ color: 0x38b44c }));
  const twineMat = own(new THREE.MeshLambertMaterial({ color: 0xd0b078 }));

  const barrierPool = new Map();
  const logPool = new Map();

  // ── 昏睡頭頂 Zzz 與音符 ──
  const zzzTex = own(makeZzzTex('Zzz'));
  const noteTex = own(makeZzzTex('♪'));
  const sleepMarkers = Array.from({ length: 4 }, () => {
    const grp = new THREE.Group();
    grp.visible = false;
    const zMat = own(new THREE.SpriteMaterial({ map: zzzTex, transparent: true, depthWrite: false }));
    const nMat = own(new THREE.SpriteMaterial({ map: noteTex, transparent: true, depthWrite: false }));
    const s1 = new THREE.Sprite(zMat); s1.scale.set(0.56, 0.56, 1); s1.position.set(0, 0.16, 0);
    const s2 = new THREE.Sprite(nMat); s2.scale.set(0.36, 0.36, 1); s2.position.set(0.38, 0.04, 0);
    const s3 = new THREE.Sprite(nMat); s3.scale.set(0.32, 0.32, 1); s3.position.set(-0.36, 0.24, 0);
    grp.add(s1, s2, s3);
    root.add(grp);
    return grp;
  });

  const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  let trailAcc = 0, dustAcc = 0, logTrailAcc = 0;

  function clearUika() {
    for (const m of barrierPool.values()) { root.remove(m); m.userData.board.material[4].dispose(); }
    barrierPool.clear();
    for (const m of logPool.values()) root.remove(m);
    logPool.clear();
    for (const s of sleepMarkers) s.visible = false;
    for (const a of arcs) { a.on = false; a.mesh.visible = false; }
  }

  return {
    uikaStrum(pos, yaw, step, outerHit, pitch = 0, follow = null) {      // follow(o)：每幀把角色目前的位置與視角寫進 o，回傳 false 就停在原地
      const s = arcs.find(o => !o.on) || arcs[0];
      s.on = true; s.age = 0; s.follow = follow; s.dur = outerHit ? 0.32 : 0.24;
      s.mesh.visible = true; s.u.uK.value = 0;
      s.mesh.position.set(pos.x, pos.y + 0.05, pos.z);
      s.mesh.rotation.set(-pitch, yaw, (step ? -1 : 1) * 0.08);
      s.mesh.scale.set(step ? -1 : 1, 1, 1);
      // 外圈暗紫紅電流火花
      const n = qn(outerHit ? 14 : 7);
      for (let i = 0; i < n; i++) {
        const a = yaw + rnd(-1.05, 1.05), r = rnd(3.3, 5.7);
        spark(pos.x + Math.sin(a) * r, pos.y + Math.sin(pitch) * r + rnd(-0.1, 0.25), pos.z + Math.cos(a) * r,
          Math.sin(a) * rnd(0.8, 2.2), rnd(0.6, 2.4), Math.cos(a) * rnd(0.8, 2.2),
          0.055, 6, rnd(0.16, 0.32), i % 2 ? cOut : cRim, -4);
      }
    },
    uikaBarrierPlace(pos, yaw) {
      poly(pos.x, pos.y + 0.12, pos.z, { x: 0, y: 1, z: 0 }, 0.4, 1.8, 0.28, cGold, { sides: 8, px: 3, film: 0.45 });
      for (let i = 0, n = qn(8); i < n; i++) puff(pos.x + rnd(-0.9, 0.9), pos.y + 0.15, pos.z + rnd(-0.3, 0.3), rnd(-1, 1), rnd(0.4, 1.4), rnd(-1, 1), 0.18, 0.45, 0.35, PAL.dust, 0.85, 0, 0.3);
    },
    uikaBarrierHit(id, pos) {
      const m = barrierPool.get(id);
      if (m) m.userData.hitT = 0.12;
      for (let i = 0, n = qn(6); i < n; i++) spark(pos.x, pos.y, pos.z, rnd(-3, 3), rnd(1, 4), rnd(-3, 3), 0.045, 5, 0.22, cGold, -12);
    },
    uikaBarrierBreak(pos, broken) {
      const n = qn(broken ? 14 : 6);
      for (let i = 0; i < n; i++) {
        puff(pos.x + rnd(-0.8, 0.8), pos.y + rnd(0.2, 1.0), pos.z + rnd(-0.3, 0.3), rnd(-3, 3), rnd(1, 4.5), rnd(-3, 3), 0.16, 0.48, rnd(0.28, 0.55), i % 2 ? cGold : PAL.concreteDark, 0.9, 0, 0.5);
      }
      if (broken) begin(T.STAR4, BILLBOARD, cGold, 0.9); at(pos.x, pos.y + 0.7, pos.z); E.s0 = 0.35; E.s1 = 1.8; E.life = 0.2; E.add = 0.6; emit();
    },
    uikaSlideFx(pos, dir) {
      for (let i = 0, n = qn(10); i < n; i++) {
        spark(pos.x + rnd(-0.25, 0.25), pos.y + rnd(0.08, 0.45), pos.z + rnd(-0.25, 0.25), -dir.x * rnd(2, 5) + rnd(-1, 1), rnd(0.5, 2.2), -dir.z * rnd(2, 5) + rnd(-1, 1), 0.05, 5, rnd(0.18, 0.32), i % 2 ? cOut : cGold, -4);
      }
    },
    uikaLogHit(pos) {
      begin(T.STAR4, BILLBOARD, cMint, 0.9); at(pos.x, pos.y, pos.z); E.s0 = 0.4; E.s1 = 2.0; E.life = 0.22; E.add = 0.5; emit();
      for (let i = 0, n = qn(10); i < n; i++) spark(pos.x, pos.y, pos.z, rnd(-4, 4), rnd(1.5, 5.5), rnd(-4, 4), 0.055, 6, rnd(0.22, 0.4), i % 2 ? cMint : cGold, -10);
    },
    uikaLogEnd(pos) {
      for (let i = 0, n = qn(14); i < n; i++) puff(pos.x + rnd(-0.7, 0.7), pos.y + rnd(0.2, 0.9), pos.z + rnd(-0.7, 0.7), rnd(-3.5, 3.5), rnd(1.5, 4.5), rnd(-3.5, 3.5), 0.22, 0.65, rnd(0.35, 0.65), i % 3 ? PAL.wood : cMint, 0.9, 0, 0.55);
    },
    uikaSleep(pos) {
      poly(pos.x, pos.y + 0.15, pos.z, { x: 0, y: 1, z: 0 }, 0.25, 1.3, 0.32, cOut, { sides: 10, px: 3, film: 0.4 });
    },
    uikaWakeup(pos, burst) {
      if (!burst) return;
      begin(T.STAR4, BILLBOARD, cGold, 1.0); at(pos.x, pos.y, pos.z); E.s0 = 0.5; E.s1 = 2.8; E.life = 0.24; E.rot = rnd(TAU); E.add = 0.8; emit();
      poly(pos.x, pos.y, pos.z, { x: 0, y: 1, z: 0 }, 0.3, 2.2, 0.24, cOut, { sides: 12, px: 4, film: 0.5 });
      for (let i = 0, n = qn(14); i < n; i++) spark(pos.x, pos.y, pos.z, rnd(-5, 5), rnd(2, 6.5), rnd(-5, 5), 0.06, 7, rnd(0.2, 0.38), i % 2 ? cGold : cRim, -10);
    },
    syncUika(match, dt) {
      const seenB = new Set();
      for (const b of match.barriers || []) {
        seenB.add(b.id);
        let m = barrierPool.get(b.id);
        if (!m) {
          const matCopy = signMatBase.clone();
          m = buildBarrierMesh(matCopy, metalMat, darkMat);
          root.add(m);
          barrierPool.set(b.id, m);
        }
        m.position.set(b.pos.x, b.pos.y, b.pos.z);
        m.rotation.y = b.yaw;
        const sm = m.userData.board.material[4];
        if (m.userData.hitT > 0) {
          m.userData.hitT = Math.max(0, m.userData.hitT - dt);
          sm.color.setHex(0xff9090);
        } else if (b.hp < b.maxHp * 0.5) {
          sm.color.setHex(0xd4b898);
        } else {
          sm.color.setHex(0xffffff);
        }
      }
      for (const [id, m] of barrierPool) if (!seenB.has(id)) { root.remove(m); m.userData.board.material[4].dispose(); barrierPool.delete(id); }

      const seenL = new Set();
      logTrailAcc += dt;
      const emitTrail = logTrailAcc > 0.05;
      if (emitTrail) logTrailAcc = 0;
      for (const lg of match.logs || []) {
        seenL.add(lg.id);
        let m = logPool.get(lg.id);
        if (!m) {
          m = buildLogMesh(barkMat, spikeMat, hairMat, faceMat, cucMat, twineMat);
          root.add(m);
          logPool.set(lg.id, m);
        }
        m.position.set(lg.pos.x, lg.pos.y, lg.pos.z);
        m.rotation.y = lg.yaw;
        m.userData.spin.rotation.x = lg.roll;
        m.userData.charm.rotation.z = Math.sin(lg.roll * 1.5) * 0.28;
        if (emitTrail) puff(lg.pos.x + rnd(-0.6, 0.6), lg.pos.y + 0.14, lg.pos.z + rnd(-0.6, 0.6), rnd(-0.8, 0.8), rnd(0.4, 1.2), rnd(-0.8, 0.8), 0.2, 0.55, 0.35, PAL.dust, 0.72, 0, 0.25);
      }
      for (const [id, m] of logPool) if (!seenL.has(id)) { root.remove(m); logPool.delete(id); }

      // 跑速拖尾、夢塵紫光、昏睡 Zzz
      trailAcc += dt; dustAcc += dt;
      const doTrail = trailAcc > 0.045, doDust = dustAcc > 0.14;
      if (doTrail) trailAcc = 0;
      if (doDust) dustAcc = 0;
      const now = performance.now() * 0.004;
      let smi = 0;
      for (const f of match.fighters) {
        const p = f.view || f.pos;
        if (!f.dead && (f.pace > 0 || f.uBoost > 0) && doTrail) {
          spark(p.x + rnd(-0.25, 0.25), p.y + 0.08, p.z + rnd(-0.25, 0.25), -f.vel.x * 0.2, rnd(0.3, 1.0), -f.vel.z * 0.2, 0.05 + f.pace * 0.012, 3.5, 0.26, f.uBoost > 0 ? cGold : cOut, 0);
        }
        if (!f.dead && f.dust > 0 && doDust) {
          const a = now + f.index * 1.7;
          spark(p.x + Math.cos(a) * 0.48, p.y + 0.8 + Math.sin(a * 1.6) * 0.45, p.z + Math.sin(a) * 0.48, 0, 0.5, 0, 0.055, 3, 0.34, cOut, 0);
        }
        if (!f.dead && f.state === 'sleep' && smi < sleepMarkers.length) {
          const sm = sleepMarkers[smi++];
          sm.visible = true;
          sm.position.set(p.x, p.y + f.h + 0.32 + Math.sin(now * 2) * 0.08, p.z);
          sm.rotation.y = now * 0.9;
        }
      }
      while (smi < sleepMarkers.length) sleepMarkers[smi++].visible = false;
    },
    _uikaStep(dt) {
      for (const s of arcs) {
        if (!s.on) continue;
        s.age += dt;
        if (s.age >= s.dur) { s.on = false; s.mesh.visible = false; continue; }
        if (s.follow && s.follow(pose)) { s.mesh.position.set(pose.x, pose.y + 0.05, pose.z); s.mesh.rotation.x = -pose.pitch; s.mesh.rotation.y = pose.yaw; } else s.follow = null;
        s.u.uK.value = s.age / s.dur;
      }
    },
    _uikaReset: clearUika,
  };
}
