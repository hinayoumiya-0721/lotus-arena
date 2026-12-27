// 東京巨蛋（LIVE 演唱會模式）：全部由程式產生，零外部貼圖與模型檔。
// 5 萬人看台以合併 Bucket、螢光棒燈海以單一 THREE.Points、金銀彩帶以單一 InstancedMesh 渲染，維持流暢 60 FPS。
import * as THREE from 'three';
import { Bucket, canvasTex, rng, speck } from './stage-sand.js';
import { splashImg } from './splash.js';

const SUN = new THREE.Vector3(0.32, 0.86, 0.40).normalize();
const FOG_COL = new THREE.Color(0x0a0d1c);
const FONT = '"Arial Black","Noto Sans TC","Microsoft JhengHei",sans-serif';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PAD_CD = 4.0;
const N_PEN = 8500, N_PEN_LOW = 4000;
const N_CONF = 220, N_CONF_LOW = 90;

// 東京巨蛋白色菱格紋充氣拱頂貼圖
const roofTex = () => {
  const t = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#aeb9ce';
    g.fillRect(0, 0, w, h);
    const cells = 4, s = w / cells;
    for (let j = -1; j <= cells; j++) {
      for (let i = -1; i <= cells; i++) {
        const cx = (i + 0.5) * s, cy = (j + 0.5) * s;
        const gr = g.createRadialGradient(cx, cy, s * 0.08, cx, cy, s * 0.58);
        gr.addColorStop(0, '#eef3ff');
        gr.addColorStop(0.68, '#ccd5e8');
        gr.addColorStop(1, '#8490a8');
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(cx, cy - s * 0.5);
        g.lineTo(cx + s * 0.5, cy);
        g.lineTo(cx, cy + s * 0.5);
        g.lineTo(cx - s * 0.5, cy);
        g.closePath();
        g.fill();
      }
    }
    // 結構鋼索斜交網格
    g.strokeStyle = '#333b4d';
    g.lineWidth = 7;
    for (let k = -cells; k <= cells * 2; k++) {
      g.beginPath(); g.moveTo(k * s, 0); g.lineTo(k * s + h, h); g.stroke();
      g.beginPath(); g.moveTo(k * s, 0); g.lineTo(k * s - h, h); g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 2;
    for (let k = -cells; k <= cells * 2; k++) {
      g.beginPath(); g.moveTo(k * s + 5, 0); g.lineTo(k * s + h + 5, h); g.stroke();
    }
  }, true);
  t.repeat.set(5, 4);
  return t;
};

// 搖滾區深色霧面地板
const floorTex = () => {
  const t = canvasTex(512, 512, (g, w, h) => {
    const r = rng(101);
    g.fillStyle = '#1b1f29';
    g.fillRect(0, 0, w, h);
    const step = 64;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const v = 26 + Math.floor(r() * 9);
        g.fillStyle = `rgb(${v},${v + 3},${v + 12})`;
        g.fillRect(x + 2, y + 2, step - 4, step - 4);
        g.strokeStyle = 'rgba(90,120,160,0.08)';
        g.strokeRect(x + 1, y + 1, step - 2, step - 2);
      }
    }
    speck(g, w, h, r, 2400, 0.08, 2);
  }, true);
  t.repeat.set(5.5, 3.75);
  return t;
};

// 黑色反光舞台台面
const deckTex = () => {
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#12151f';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(130,210,255,0.13)';
    g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      const p = i * (w / 4);
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.stroke();
      g.beginPath(); g.moveTo(0, p); g.lineTo(w, p); g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.03)';
    g.fillRect(0, 0, w, 10);
  }, true);
  t.repeat.set(3, 3);
  return t;
};

// 動態 LED 主螢幕繪製工具
function hexStr(c) {
  if (typeof c === 'string') return c;
  return '#' + (c >>> 0).toString(16).padStart(6, '0');
}

function wrapLines(g, text, maxW, maxLines = 2) {
  const chars = [...String(text || '')];
  const lines = [];
  let cur = '';
  for (const ch of chars) {
    const next = cur + ch;
    if (cur && g.measureText(next).width > maxW) {
      lines.push(cur);
      cur = ch;
      if (lines.length === maxLines - 1) {
        const rest = chars.slice(lines.join('').length).join('');
        lines.push(rest.length > 26 ? rest.slice(0, 25) + '…' : rest);
        return lines;
      }
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

export function createDomeStage(layout) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070a14);
  scene.fog = new THREE.Fog(FOG_COL, 44, 145);

  const own = [];
  const keep = o => { own.push(o); return o; };
  const r = rng(2026);

  // ── 燈光：暗場演唱會對比＋確保角色剪影清晰易讀
  const hemi = new THREE.HemisphereLight(0x9bc2ff, 0x3b2a58, 1.48);
  const sun = new THREE.DirectionalLight(0xf0f6ff, 2.75);
  sun.position.copy(SUN).multiplyScalar(55);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 24, bottom: -24, near: 6, far: 110 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0007;
  sun.shadow.normalBias = 0.05;
  const rim = new THREE.DirectionalLight(0xc47bff, 1.15);
  rim.position.set(-26, 18, -30);
  const warm = new THREE.DirectionalLight(0xffd28c, 0.8);
  warm.position.set(28, 16, -24);
  scene.add(hemi, sun, sun.target, rim, warm);

  // 共用材質與幾何桶
  const M = {
    floor: keep(new THREE.MeshStandardMaterial({ map: keep(floorTex()), roughness: 0.88, metalness: 0.14 })),
    deck: keep(new THREE.MeshStandardMaterial({ map: keep(deckTex()), vertexColors: true, roughness: 0.24, metalness: 0.56 })),
    metal: keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.44, metalness: 0.68 })),
    matte: keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.12 })),
    neon: keep(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })),
    stand: keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.08 })),
  };
  const Q = {
    deck: new Bucket(4.0),
    metal: new Bucket(2.0),
    matte: new Bucket(2.0),
    neon: new Bucket(1.0),
    stand: new Bucket(6.0),
  };

  // ── 1. 東京巨蛋標誌性白色菱格紋充氣拱頂（單一 Draw Call）
  {
    const segX = 28, segZ = 24, W = 132, D = 116;
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= segZ; j++) {
      const vz = j / segZ, v = vz * 2 - 1, z = v * (D / 2);
      for (let i = 0; i <= segX; i++) {
        const ux = i / segX, u = ux * 2 - 1, x = u * (W / 2);
        const y = 21.8 + 16.5 * Math.max(0, 1 - u * u * 0.92) * Math.max(0, 1 - v * v * 0.92);
        pos.push(x, y, z);
        uv.push(ux, vz);
      }
    }
    const row = segX + 1;
    for (let j = 0; j < segZ; j++) {
      for (let i = 0; i < segX; i++) {
        const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const domeRoof = new THREE.Mesh(g, keep(new THREE.MeshStandardMaterial({
      map: keep(roofTex()),
      side: THREE.BackSide,
      roughness: 0.72,
      metalness: 0.08,
      emissive: 0x202b48,
      emissiveIntensity: 0.36,
    })));
    scene.add(domeRoof);
  }
  // 巨蛋外圈封閉暗牆（無虛空破口）
  {
    const g = keep(new THREE.CylinderGeometry(64, 62, 24, 32, 1, true));
    const m = new THREE.Mesh(g, keep(new THREE.MeshBasicMaterial({ color: 0x0b0f1d, side: THREE.BackSide })));
    m.position.y = 11.5;
    scene.add(m);
  }

  // ── 2. 地面搖滾區與外圍金屬護欄
  {
    const f = layout.boxes.find(b => b.kind === 'floor');
    const g = keep(new THREE.PlaneGeometry(f.sx, f.sz));
    const floor = new THREE.Mesh(g, M.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    // 外圍延伸底板
    const skirt = new THREE.Mesh(keep(new THREE.CircleGeometry(65, 36)), keep(new THREE.MeshBasicMaterial({ color: 0x0d1019 })));
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.y = -0.06;
    scene.add(skirt);
  }
  // 空氣牆內側低矮金屬護欄（視覺明確標示可移動邊界）
  {
    const B = layout.bounds, railY = 0.92;
    for (let x = B.minX + 1; x < B.maxX; x += 2.2) {
      Q.metal.box(x, 0.48, B.maxZ - 0.14, 0.07, 0.96, 0.07, 0x738299, { low: 0.65 });
      if (Math.abs(x) > 14.5) Q.metal.box(x, 0.48, B.minZ + 0.14, 0.07, 0.96, 0.07, 0x738299, { low: 0.65 });
    }
    Q.metal.box(0, railY, B.maxZ - 0.14, B.maxX - B.minX, 0.08, 0.08, 0x9aa8bf);
    Q.metal.box(0, 0.48, B.maxZ - 0.14, B.maxX - B.minX, 0.06, 0.06, 0x627087);
    for (const s of [-1, 1]) {
      const px = s * (B.maxX - 0.14);
      for (let z = B.minZ + 1; z < B.maxZ; z += 2.2) Q.metal.box(px, 0.48, z, 0.07, 0.96, 0.07, 0x738299, { low: 0.65 });
      Q.metal.box(px, railY, 0, 0.08, 0.08, B.maxZ - B.minZ, 0x9aa8bf);
      Q.metal.box(px, 0.48, 0, 0.06, 0.06, B.maxZ - B.minZ, 0x627087);
    }
    // 搖滾區邊緣低調霓虹導引條
    Q.neon.box(0, 0.05, B.maxZ - 0.12, B.maxX - B.minX - 0.2, 0.05, 0.08, 0x25c8e8);
    Q.neon.box(B.minX + 0.12, 0.05, 0, 0.08, 0.05, B.maxZ - B.minZ - 0.2, 0x8b48ff);
    Q.neon.box(B.maxX - 0.12, 0.05, 0, 0.08, 0.05, B.maxZ - B.minZ - 0.2, 0x25e8ff);
  }

  // ── 3. 主舞台、十字花道、兩翼舞台、中央圓形舞台與斜坡
  const NEON_CYAN = 0x28f2ff, NEON_MAG = 0xe848ff, NEON_GOLD = 0xffcf4a;
  for (const b of layout.boxes) {
    if (b.look === 'stage' || b.look === 'catwalk' || b.look === 'wing') {
      Q.deck.box(b.x, b.y, b.z, b.sx, b.sy, b.sz, 0x222634, { low: 0.45, top: 1.0, cap: 0x2f3548 });
      // 舞台側裙霓虹光條
      const hy = b.y + b.sy / 2 - 0.06;
      if (b.look === 'stage') {
        Q.neon.box(b.x, hy, b.z + b.sz / 2 + 0.02, b.sx, 0.11, 0.07, NEON_CYAN);
        Q.neon.box(b.x, hy - 0.36, b.z + b.sz / 2 + 0.01, b.sx, 0.05, 0.05, NEON_MAG);
      } else if (b.look === 'catwalk') {
        if (b.sz > b.sx) {
          Q.neon.box(b.x - b.sx / 2 - 0.01, hy, b.z, 0.07, 0.11, b.sz, NEON_CYAN);
          Q.neon.box(b.x + b.sx / 2 + 0.01, hy, b.z, 0.07, 0.11, b.sz, NEON_MAG);
        } else if (b.sx > 2) {
          Q.neon.box(b.x, hy, b.z - b.sz / 2 - 0.01, b.sx, 0.11, 0.07, NEON_CYAN);
          Q.neon.box(b.x, hy, b.z + b.sz / 2 + 0.01, b.sx, 0.11, 0.07, NEON_MAG);
        }
      } else if (b.look === 'wing') {
        Q.neon.box(b.x, hy, b.z + b.sz / 2 + 0.02, b.sx, 0.11, 0.07, NEON_CYAN);
        Q.neon.box(b.x, hy, b.z - b.sz / 2 - 0.02, b.sx, 0.11, 0.07, NEON_MAG);
        const sx = b.x < 0 ? -1 : 1;
        Q.neon.box(b.x + sx * (b.sx / 2 + 0.02), hy, b.z, 0.07, 0.11, b.sz, NEON_GOLD);
      }
    } else if (b.look === 'truss') {
      // 主舞台兩側實體桁架塔柱與堆疊音箱
      Q.metal.box(b.x, b.y, b.z, b.sx, b.sy, b.sz, 0x383f52, { low: 0.6 });
      for (let k = 0; k < 4; k++) {
        const y = b.y - b.sy / 2 + 0.55 + k * 1.05;
        Q.neon.box(b.x, y, b.z + b.sz / 2 + 0.03, b.sx * 0.72, 0.08, 0.06, k % 2 ? NEON_CYAN : NEON_MAG);
      }
    }
  }
  // 中央圓形舞台
  for (const c of layout.cylinders) {
    if (c.kind !== 'stage') continue;
    Q.deck.lathe(c.x, c.z, [[c.y0, c.r], [c.y1, c.r], [c.y1, 0]], 24, 0x222634, { colors: [0x242938, 0x31384d] });
    // 外圈發光霓虹環
    const ringGeo = keep(new THREE.TorusGeometry(c.r + 0.02, 0.075, 6, 36));
    const ring = new THREE.Mesh(ringGeo, keep(new THREE.MeshBasicMaterial({ color: NEON_CYAN, toneMapped: false })));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(c.x, c.y1 - 0.05, c.z);
    scene.add(ring);
    const ring2 = new THREE.Mesh(keep(new THREE.TorusGeometry(c.r * 0.72, 0.045, 6, 32)), keep(new THREE.MeshBasicMaterial({ color: NEON_MAG, toneMapped: false })));
    ring2.rotation.x = Math.PI / 2;
    ring2.position.set(c.x, c.y1 + 0.015, c.z);
    scene.add(ring2);
  }
  // 7 座流線斜坡（覆蓋階梯碰撞塊，視覺俐落且附霓虹側邊）
  for (const rp of layout.ramps || []) {
    const cx = (rp.x0 + rp.x1) / 2, cz = (rp.z0 + rp.z1) / 2, sx = rp.x1 - rp.x0, sz = rp.z1 - rp.z0, h = rp.highY;
    const isZ = rp.highEdge === 'n' || rp.highEdge === 's';
    const len = isZ ? sz : sx, slopeLen = Math.hypot(len, h), ang = Math.atan2(h, len);
    const g = keep(new THREE.BoxGeometry(isZ ? sx : slopeLen, 0.14, isZ ? slopeLen : sz));
    const mesh = new THREE.Mesh(g, keep(new THREE.MeshStandardMaterial({ color: 0x2b3145, roughness: 0.34, metalness: 0.45 })));
    mesh.position.set(cx, h / 2 - 0.04, cz);
    if (rp.highEdge === 'n') mesh.rotation.x = ang;
    else if (rp.highEdge === 's') mesh.rotation.x = -ang;
    else if (rp.highEdge === 'w') mesh.rotation.z = -ang;
    else mesh.rotation.z = ang;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    scene.add(mesh);
    // 霓虹側邊燈條
    const railMat = keep(new THREE.MeshBasicMaterial({ color: isZ ? NEON_CYAN : NEON_MAG, toneMapped: false }));
    for (const side of [-1, 1]) {
      const rg = keep(new THREE.BoxGeometry(isZ ? 0.07 : slopeLen, 0.09, isZ ? slopeLen : 0.07));
      const rail = new THREE.Mesh(rg, railMat);
      rail.position.copy(mesh.position);
      rail.position.y += 0.06;
      if (isZ) rail.position.x += side * (sx / 2 - 0.03);
      else rail.position.z += side * (sz / 2 - 0.03);
      rail.rotation.copy(mesh.rotation);
      scene.add(rail);
    }
  }

  // ── 4. 主舞台後方巨型動態 LED 螢幕（GPU 即時 VJ 著色器背景＋多主題輪播透明前景 Canvas）
  const ledCanvas = document.createElement('canvas');
  ledCanvas.width = 1024;
  ledCanvas.height = 512;
  const ledCtx = ledCanvas.getContext('2d');
  const ledTex = keep(new THREE.CanvasTexture(ledCanvas));
  ledTex.colorSpace = THREE.SRGBColorSpace;
  ledTex.minFilter = THREE.LinearFilter;

  const VJ_THEMES = [
    [new THREE.Color(0x26f2ff), new THREE.Color(0xff3eb5), new THREE.Color(0x8c52ff)], // 賽博電子青粉紫
    [new THREE.Color(0xffd24a), new THREE.Color(0xff4d6d), new THREE.Color(0x28f2ff)], // 超新星金紅青
    [new THREE.Color(0xa855ff), new THREE.Color(0x39e8bb), new THREE.Color(0xffcc44)], // 電光稜鏡紫碧金
  ];
  const ledUni = {
    uTime: { value: 0 },
    uOverlay: { value: ledTex },
    uColA: { value: VJ_THEMES[0][0].clone() },
    uColB: { value: VJ_THEMES[0][1].clone() },
    uColC: { value: VJ_THEMES[0][2].clone() },
    uPulse: { value: 0 },
    uMode: { value: 0 },
  };
  let roster = [];
  let rosterRule = 'duel';
  let lastDrawArgs = ['idle', '', '', 0x28f2ff, 0, ''];
  let ledState = { key: '', timer: 0, lock: 0, mode: 'idle', slide: 0, slideT: 0, themeIdx: 0, themeT: 0 };
  const redrawLed = () => { ledState.key = ''; drawLed(...lastDrawArgs); };
  const drawPortraitCard = (g, entry, x, y, w, h, flipX, skew, showMeta = true) => {
    const col = hexStr(entry?.color ?? 0x28f2ff);
    const poly = () => {
      g.beginPath();
      g.moveTo(x + Math.max(0, skew), y);
      g.lineTo(x + w + Math.min(0, skew), y);
      g.lineTo(x + w - Math.max(0, skew), y + h);
      g.lineTo(x - Math.min(0, skew), y + h);
      g.closePath();
    };
    g.save();
    poly();
    const bg = g.createLinearGradient(x, y, x, y + h);
    bg.addColorStop(0, '#10162c');
    bg.addColorStop(1, '#070a14');
    g.fillStyle = bg;
    g.fill();
    g.clip();

    const img = entry?.id ? splashImg(entry.id, redrawLed) : null;
    if (img) {
      const iw = img.naturalWidth || 480, ih = img.naturalHeight || 640;
      const sc = Math.min((w * 0.96) / iw, (h * 0.94) / ih);
      const dw = iw * sc, dh = ih * sc;
      const dx = x + (w - dw) * 0.5;
      const dy = y + h - dh - (showMeta ? h * 0.05 : h * 0.02);
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.68)';
      g.shadowBlur = 16;
      g.shadowOffsetY = 5;
      if (flipX) {
        g.translate(x + w * 0.5, 0);
        g.scale(-1, 1);
        g.translate(-(x + w * 0.5), 0);
      }
      g.drawImage(img, dx, dy, dw, dh);
      g.restore();
    } else {
      const rg = g.createRadialGradient(x + w * 0.5, y + h * 0.42, 12, x + w * 0.5, y + h * 0.42, w * 0.72);
      rg.addColorStop(0, col + '99');
      rg.addColorStop(1, 'rgba(7,10,20,0)');
      g.fillStyle = rg;
      g.fillRect(x, y, w, h);
    }

    if (showMeta && entry) {
      const scrim = g.createLinearGradient(0, y + h * 0.62, 0, y + h);
      scrim.addColorStop(0, 'rgba(6,8,18,0)');
      scrim.addColorStop(1, 'rgba(6,8,18,0.92)');
      g.fillStyle = scrim;
      g.fillRect(x - 40, y + h * 0.58, w + 80, h * 0.46);
      const cx = x + w * 0.5;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = col;
      g.fillRect(x - 10, y + h - 6, w + 20, 6);
      if (entry.role) {
        g.font = `800 ${w > 280 ? 22 : 16}px ${FONT}`;
        g.fillStyle = col;
        g.fillText(entry.role, cx, y + h - (w > 280 ? 74 : 52), w - 40);
      }
      g.font = `900 ${w > 280 ? 46 : 28}px ${FONT}`;
      g.lineJoin = 'round';
      g.lineWidth = 9;
      g.strokeStyle = '#070a18';
      g.strokeText(entry.name || '', cx, y + h - (w > 280 ? 34 : 24), w - 34);
      g.fillStyle = '#ffffff';
      g.shadowColor = col;
      g.shadowBlur = 16;
      g.fillText(entry.name || '', cx, y + h - (w > 280 ? 34 : 24), w - 34);
      g.shadowBlur = 0;
    }
    g.restore();

    // 霓虹外框線
    g.save();
    poly();
    g.strokeStyle = col;
    g.lineWidth = 5;
    g.shadowColor = col;
    g.shadowBlur = 14;
    g.stroke();
    g.restore();
  };

  const starPath = (g, cx, cy, rOut, rIn, pts = 4, rot = 0) => {
    g.beginPath();
    for (let i = 0; i < pts * 2; i++) {
      const a = rot + (i * Math.PI) / pts;
      const rad = i % 2 ? rIn : rOut;
      const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath();
  };
  const drawNote = (g, x, y, s, col) => {
    g.save();
    g.fillStyle = col;
    g.strokeStyle = col;
    g.lineWidth = Math.max(2, s * 0.16);
    g.beginPath(); g.ellipse(x, y, s * 0.34, s * 0.24, -0.35, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(x + s * 0.28, y - s * 0.05); g.lineTo(x + s * 0.28, y - s * 1.15); g.stroke();
    g.beginPath(); g.moveTo(x + s * 0.28, y - s * 1.15); g.quadraticCurveTo(x + s * 0.9, y - s * 0.92, x + s * 0.72, y - s * 0.52); g.stroke();
    g.restore();
  };
  const drawFrame = (g, w, h, acc, acc2) => {
    g.save();
    // 四角俐落霓虹轉角框
    g.strokeStyle = acc;
    g.lineWidth = 8;
    const L = 58, P = 20;
    for (const [cx, cy, dx, dy] of [[P, P, 1, 1], [w - P, P, -1, 1], [P, h - P, 1, -1], [w - P, h - P, -1, -1]]) {
      g.beginPath(); g.moveTo(cx, cy + dy * L); g.lineTo(cx, cy); g.lineTo(cx + dx * L, cy); g.stroke();
    }
    // 左右霓虹斜箭頭
    g.globalAlpha = 0.85;
    g.lineWidth = 7;
    for (let i = 0; i < 2; i++) {
      const o = 36 + i * 24;
      g.strokeStyle = i === 0 ? acc : acc2;
      g.beginPath(); g.moveTo(o, h * 0.5); g.lineTo(o + 54, 72); g.moveTo(o, h * 0.5); g.lineTo(o + 54, h - 72); g.stroke();
      g.beginPath(); g.moveTo(w - o, h * 0.5); g.lineTo(w - o - 54, 72); g.moveTo(w - o, h * 0.5); g.lineTo(w - o - 54, h - 72); g.stroke();
    }
    // 頂部直播狀態列
    g.globalAlpha = 0.72;
    g.fillStyle = '#070a18';
    g.fillRect(0, 0, w, 46);
    g.globalAlpha = 1;
    g.fillStyle = '#ff365f';
    g.beginPath(); g.arc(46, 23, 8, 0, Math.PI * 2); g.fill();
    g.font = `800 21px ${FONT}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffff';
    g.fillText('ON AIR   TOKYO DOME 55,000 LIVE ARENA', 66, 24);
    g.textAlign = 'right';
    g.fillStyle = acc;
    g.fillText('BPM 128  ★  4K JUMBOTRON', w - 38, 24);
    g.restore();
  };

  function drawLed(mode, title = '', subtitle = '', color = 0x28f2ff, slide = 0, charId = '') {
    lastDrawArgs = [mode, title, subtitle, color, slide, charId];
    const rKey = mode === 'idle' && slide === 0 ? `${rosterRule}:${roster.map(r => `${r.id}=${r.name}`).join(',')}` : '';
    const key = `${mode}|${slide}|${title}|${subtitle}|${color}|${charId}|${rKey}`;
    if (key === ledState.key) return;
    ledState.key = key;
    ledState.mode = mode;

    const g = ledCtx, w = 1024, h = 512;
    g.clearRect(0, 0, w, h);

    const acc = mode === 'idle' ? ['#28f2ff', '#ff5cc8', '#ffd24a'][slide % 3] : hexStr(color);
    const acc2 = mode === 'idle' ? ['#ff3eb5', '#28f2ff', '#28f2ff'][slide % 3] : (mode === 'kill' ? '#ffd95c' : '#ffffff');

    // 中央文字保護暗角（半透明，讓 GPU VJ 動態背景穿透出來）
    const scrim = g.createRadialGradient(w / 2, h * 0.52, 60, w / 2, h * 0.52, 460);
    scrim.addColorStop(0, mode === 'idle' ? 'rgba(6,8,24,0.46)' : 'rgba(6,6,22,0.68)');
    scrim.addColorStop(1, 'rgba(6,8,24,0.0)');
    g.fillStyle = scrim;
    g.fillRect(0, 0, w, h);

    drawFrame(g, w, h, acc, acc2);

    g.textAlign = 'center';
    g.textBaseline = 'middle';

    if (mode === 'idle') {
      const showVs = slide === 0 && roster.length >= 2;
      if (showVs) {
        // Slide 0：電競賽事立繪 VS 轉播牆（即時顯示參戰角色 Nano Banana / 3D 棚拍立繪）
        if (roster.length <= 2) {
          drawPortraitCard(g, roster[0], 34, 62, 404, 412, false, -26, true);
          drawPortraitCard(g, roster[1], 586, 62, 404, 412, true, 26, true);
          // 閃電斜線與中心 VS 徽章
          g.save();
          g.strokeStyle = '#ffd95c'; g.lineWidth = 6; g.shadowColor = '#ffd95c'; g.shadowBlur = 18;
          g.beginPath(); g.moveTo(w / 2 + 26, 70); g.lineTo(w / 2 - 26, 466); g.stroke();
          g.restore();
          starPath(g, w / 2, 262, 86, 48, 8, 0.2);
          g.fillStyle = '#090c18'; g.fill();
          g.lineWidth = 6; g.strokeStyle = '#ffd95c'; g.stroke();
          g.font = `900 72px ${FONT}`;
          g.lineJoin = 'round';
          g.lineWidth = 12; g.strokeStyle = '#070a18';
          g.strokeText('VS', w / 2, 266);
          const vg = g.createLinearGradient(0, 224, 0, 304);
          vg.addColorStop(0, '#fff9c4'); vg.addColorStop(0.55, '#ffd24a'); vg.addColorStop(1, '#ff5cc8');
          g.fillStyle = vg; g.fillText('VS', w / 2, 266);
          g.save();
          g.translate(w / 2, 444);
          g.transform(1, 0, -0.2, 1, 0, 0);
          g.fillStyle = '#090c18'; g.fillRect(-150, -18, 300, 36);
          g.strokeStyle = '#28f2ff'; g.lineWidth = 3; g.strokeRect(-150, -18, 300, 36);
          g.fillStyle = '#aef7ff'; g.font = `900 20px ${FONT}`;
          g.fillText('TOKYO DOME CHAMPIONSHIP', 0, 1);
          g.restore();
        } else {
          const pw = 224, gap = 22, sx = (w - (pw * 4 + gap * 3)) / 2;
          for (let i = 0; i < 4; i++) {
            const x = sx + i * (pw + gap) + (rosterRule === 'duo' && i >= 2 ? 12 : rosterRule === 'duo' ? -12 : 0);
            drawPortraitCard(g, roster[i], x, 92, pw, 376, i >= 2, i < 2 ? -14 : 14, true);
          }
          g.save();
          g.fillStyle = rosterRule === 'duo' ? '#ffd24a' : '#ff3eb5';
          g.fillRect(w / 2 - 200, 52, 400, 34);
          g.fillStyle = '#090c18'; g.font = `900 22px ${FONT}`;
          g.fillText(rosterRule === 'duo' ? '★ 2V2 TEAM BATTLE ★' : '★ 4P FREE FOR ALL ★', w / 2, 70);
          g.restore();
          if (rosterRule === 'duo') {
            starPath(g, w / 2, 280, 54, 30, 8, 0.2);
            g.fillStyle = '#ffd24a'; g.fill();
            g.lineWidth = 5; g.strokeStyle = '#070a18'; g.stroke();
            g.font = `900 44px ${FONT}`; g.lineWidth = 8; g.strokeText('VS', w / 2, 283);
            g.fillStyle = '#fff'; g.fillText('VS', w / 2, 283);
          }
        }
      } else if (slide === 1 || (slide === 0 && !showVs)) {
        // Slide 1：主海報 — 東京巨蛋拱頂剪影＋芒星＋音符＋金屬漸層立體字
        g.save();
        g.globalAlpha = 0.5;
        g.strokeStyle = acc;
        g.lineWidth = 4;
        g.beginPath(); g.ellipse(w / 2, 270, 290, 145, 0, Math.PI, 0); g.stroke();
        g.strokeStyle = acc2;
        g.lineWidth = 2.5;
        for (let i = -3; i <= 3; i++) {
          const x0 = w / 2 + i * 74;
          g.beginPath(); g.moveTo(x0, 270); g.quadraticCurveTo(w / 2 + i * 48, 128, w / 2, 125); g.stroke();
        }
        g.restore();

        // 浮動閃爍芒星與音符
        starPath(g, 198, 142, 26, 7, 4, 0.2); g.fillStyle = '#ffd95c'; g.fill();
        starPath(g, 834, 154, 22, 6, 4, -0.3); g.fillStyle = '#28f2ff'; g.fill();
        starPath(g, 796, 358, 18, 5, 4, 0.4); g.fillStyle = '#ff5cc8'; g.fill();
        drawNote(g, 178, 344, 34, '#28f2ff');
        drawNote(g, 856, 264, 30, '#ffd95c');
        drawNote(g, 240, 210, 22, '#ff5cc8');

        // 雙描邊金屬漸層主標題
        g.font = `900 94px ${FONT}`;
        g.lineJoin = 'round';
        g.lineWidth = 14;
        g.strokeStyle = '#090b1d';
        g.strokeText('LIVE IN', w / 2, 190);
        const lg1 = g.createLinearGradient(0, 140, 0, 235);
        lg1.addColorStop(0, '#ffffff');
        lg1.addColorStop(1, '#bfefff');
        g.shadowColor = '#ff3eb5'; g.shadowBlur = 26;
        g.fillStyle = lg1;
        g.fillText('LIVE IN', w / 2, 190);

        g.font = `900 124px ${FONT}`;
        g.lineWidth = 18;
        g.strokeStyle = '#090b1d';
        g.strokeText('TOKYO DOME', w / 2, 314);
        const lg2 = g.createLinearGradient(0, 250, 0, 368);
        lg2.addColorStop(0, '#ffffff');
        lg2.addColorStop(0.55, '#6bf7ff');
        lg2.addColorStop(1, '#ff73d0');
        g.shadowColor = '#28f2ff'; g.shadowBlur = 32;
        g.fillStyle = lg2;
        g.fillText('TOKYO DOME', w / 2, 314);
        g.shadowBlur = 0;

        // 斜切霓虹副標徽章
        g.save();
        g.translate(w / 2, 412);
        g.transform(1, 0, -0.22, 1, 0, 0);
        g.fillStyle = '#ff3eb5';
        g.fillRect(-210, -24, 420, 48);
        g.strokeStyle = '#ffffff';
        g.lineWidth = 3;
        g.strokeRect(-210, -24, 420, 48);
        g.fillStyle = '#ffffff';
        g.font = `900 28px ${FONT}`;
        g.fillText('★ SUPER LIVE STAGE ★', 0, 2);
        g.restore();
      } else {
        // Slide 2：普普安可視覺 — 黑膠唱片環＋雙正弦波＋ENCORE!!
        g.save();
        g.strokeStyle = '#ffd24a'; g.lineWidth = 5;
        g.beginPath(); g.arc(w / 2, 260, 178, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = '#28f2ff'; g.lineWidth = 3; g.setLineDash([20, 12]);
        g.beginPath(); g.arc(w / 2, 260, 206, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
        // 雙正弦示波線
        for (const [col, ph, amp] of [['#28f2ff', 0, 28], ['#ff3eb5', 1.4, 22]]) {
          g.strokeStyle = col; g.lineWidth = 5; g.beginPath();
          for (let x = 72; x <= w - 72; x += 12) {
            const y = 260 + Math.sin(x * 0.028 + ph) * amp * Math.sin(((x - 72) / (w - 144)) * Math.PI);
            if (x === 72) g.moveTo(x, y); else g.lineTo(x, y);
          }
          g.stroke();
        }
        g.restore();

        starPath(g, 210, 160, 28, 7, 4, 0.1); g.fillStyle = '#ffd95c'; g.fill();
        starPath(g, 818, 176, 26, 7, 4, -0.2); g.fillStyle = '#28f2ff'; g.fill();
        drawNote(g, 196, 360, 34, '#ff5cc8');
        drawNote(g, 832, 356, 32, '#ffd95c');

        g.font = `900 128px ${FONT}`;
        g.lineJoin = 'round';
        g.lineWidth = 18; g.strokeStyle = '#090b1d';
        g.strokeText('ENCORE!!', w / 2, 232);
        const eg = g.createLinearGradient(0, 165, 0, 290);
        eg.addColorStop(0, '#fff7a8'); eg.addColorStop(0.5, '#ffd24a'); eg.addColorStop(1, '#ff4d8d');
        g.shadowColor = '#ffd24a'; g.shadowBlur = 30;
        g.fillStyle = eg;
        g.fillText('ENCORE!!', w / 2, 232);
        g.shadowBlur = 0;

        g.font = `900 44px ${FONT}`;
        g.lineWidth = 10; g.strokeText('CLAP YOUR HANDS  ♪', w / 2, 346);
        g.fillStyle = '#ffffff'; g.fillText('CLAP YOUR HANDS  ♪', w / 2, 346);
        g.font = `800 24px ${FONT}`;
        g.fillStyle = '#7bf7ff';
        g.fillText('LIVE IN TOKYO DOME ★ SUPER CONCERT', w / 2, 418);
      }
    } else {
      // 大招 / 擊殺高能演出：徑向速度線＋徽章＋雙描邊大字＋招牌梗台詞
      g.save();
      g.strokeStyle = acc;
      g.globalAlpha = 0.42;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const r0 = i % 2 ? 250 : 285, r1 = 580;
        g.lineWidth = i % 3 ? 4 : 9;
        g.beginPath();
        g.moveTo(w / 2 + Math.cos(a) * r0, h / 2 + Math.sin(a) * r0);
        g.lineTo(w / 2 + Math.cos(a) * r1, h / 2 + Math.sin(a) * r1);
        g.stroke();
      }
      g.restore();

      const hasCutIn = !!charId;
      const cx = hasCutIn ? 690 : w / 2;
      const maxTW = hasCutIn ? 540 : w - 220;
      const maxSW = hasCutIn ? 520 : w - 230;
      if (hasCutIn) {
        drawPortraitCard(g, { id: charId, name: '', role: '', color }, 40, 62, 336, 412, false, -20, false);
      }

      const badge = mode === 'kill' ? '★ K.O. ENCORE!! ★' : '⚡ ULTIMATE SHOWTIME ⚡';
      g.save();
      g.translate(cx, 114);
      g.transform(1, 0, -0.2, 1, 0, 0);
      const bw = hasCutIn ? 480 : 520;
      g.fillStyle = mode === 'kill' ? '#ffd24a' : acc;
      g.fillRect(-bw / 2, -28, bw, 56);
      g.strokeStyle = '#ffffff'; g.lineWidth = 4;
      g.strokeRect(-bw / 2, -28, bw, 56);
      g.fillStyle = '#0b0e1f';
      g.font = `900 ${hasCutIn ? 30 : 34}px ${FONT}`;
      g.fillText(badge, 0, 2);
      g.restore();

      if (!hasCutIn) {
        starPath(g, 150, 232, 34, 10, mode === 'kill' ? 6 : 4, 0.2); g.fillStyle = acc2; g.fill();
        starPath(g, w - 150, 232, 34, 10, mode === 'kill' ? 6 : 4, -0.2); g.fillStyle = acc2; g.fill();
      } else {
        starPath(g, 434, 240, 26, 8, mode === 'kill' ? 6 : 4, 0.2); g.fillStyle = acc2; g.fill();
      }

      g.font = `900 ${hasCutIn ? 88 : 98}px ${FONT}`;
      g.lineJoin = 'round';
      g.lineWidth = 16; g.strokeStyle = '#080b18';
      const tText = String(title || '').slice(0, 14);
      g.strokeText(tText, cx, 242, maxTW);
      g.fillStyle = '#ffffff';
      g.shadowColor = acc; g.shadowBlur = 32;
      g.fillText(tText, cx, 242, maxTW);
      g.shadowBlur = 0;

      g.fillStyle = mode === 'kill' ? '#fff4b8' : '#eef8ff';
      g.font = `800 ${hasCutIn ? 38 : 42}px ${FONT}`;
      g.lineWidth = 9; g.strokeStyle = '#080b18';
      const lines = wrapLines(g, subtitle, maxSW, 2);
      if (lines.length === 1) {
        g.strokeText(lines[0], cx, 368, maxSW);
        g.fillText(lines[0], cx, 368, maxSW);
      } else if (lines.length >= 2) {
        g.strokeText(lines[0], cx, 342, maxSW);
        g.fillText(lines[0], cx, 342, maxSW);
        g.strokeText(lines[1], cx, 396, maxSW);
        g.fillText(lines[1], cx, 396, maxSW);
      }
    }

    ledTex.needsUpdate = true;
  }
  drawLed('idle', '', '', 0x28f2ff, 0);

  const ledMat = keep(new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: ledUni,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime, uPulse, uMode;
      uniform sampler2D uOverlay;
      uniform vec3 uColA, uColB, uColC;

      float hash(float n){ return fract(sin(n * 127.1) * 43758.5453123); }

      void main(){
        vec2 uv = vUv;
        vec2 c = (uv - vec2(0.5, 0.56)) * vec2(2.15, 1.0);
        float dist = length(c);
        float ang = atan(c.y, c.x);
        float beat = pow(0.5 + 0.5 * sin(uTime * 13.4), 3.0);

        // 1) 深海暗紫演唱會漸層底色
        vec3 vj = mix(vec3(0.03, 0.04, 0.14), vec3(0.11, 0.04, 0.24), smoothstep(0.0, 0.9, uv.y));
        vj += uColC * 0.28 * exp(-dist * 1.45);

        // 2) 節拍旋轉芒星射線（Kaleidoscope Starburst）
        float rays = pow(0.5 + 0.5 * sin(ang * 12.0 + uTime * (0.9 + uMode * 0.8) + sin(uTime * 0.7) * 1.2), 5.0);
        vj += mix(uColA, uColB, 0.5 + 0.5 * sin(ang * 3.0 - uTime * 0.6)) * rays * smoothstep(1.35, 0.15, dist) * (0.34 + 0.28 * beat + 0.35 * uPulse);

        // 3) 擴散節拍脈衝環
        float ringWave = abs(fract(dist * 2.2 - uTime * (0.85 + uMode * 0.6)) - 0.5);
        float rings = smoothstep(0.09, 0.0, ringWave) * smoothstep(1.35, 0.1, dist);
        vj += mix(uColB, uColA, clamp(dist, 0.0, 1.0)) * rings * (0.32 + 0.28 * uPulse);

        // 4) 下半部 3D 透視地平線合成波網格（Synthwave Grid）
        if (uv.y < 0.44) {
          float py = (0.44 - uv.y) + 0.065;
          vec2 gp = vec2((uv.x - 0.5) * 1.4 / py, 0.38 / py + uTime * 2.4);
          vec2 gf = abs(fract(gp) - 0.5);
          float line = max(smoothstep(0.055, 0.0, gf.x), smoothstep(0.065, 0.0, gf.y));
          float fade = smoothstep(0.0, 0.34, uv.y) * smoothstep(0.44, 0.36, uv.y);
          vj += mix(uColB, uColA, uv.y * 2.1) * line * (0.38 + 0.55 * (0.44 - uv.y)) * (0.75 + 0.35 * beat);
          // 地平線光暈
          vj += uColB * exp(-abs(uv.y - 0.44) * 38.0) * (0.55 + 0.35 * beat);
          vj += fade * vec3(0.02, 0.01, 0.04);
        }

        // 5) 32 條即時音頻等化器頻譜（底部為主、頂部微弱鏡像）
        float nBar = 32.0;
        float bIdx = floor(uv.x * nBar);
        float bx = fract(uv.x * nBar);
        float barMask = smoothstep(0.14, 0.22, bx) * smoothstep(0.86, 0.78, bx);
        float sym = abs(bIdx / nBar - 0.5) * 2.0;
        float hRaw = 0.08 + 0.28 * (1.0 - sym * 0.42) * (0.42 + 0.35 * sin(uTime * 6.8 + bIdx * 0.55) + 0.23 * cos(uTime * 11.2 + hash(bIdx) * 6.283));
        float hBot = clamp(hRaw + beat * 0.07 + uPulse * 0.14, 0.04, 0.42);
        if (uv.y < hBot) {
          float q = uv.y / hBot;
          vec3 eCol = mix(uColA, uColB, q);
          float seg = smoothstep(0.15, 0.25, fract(uv.y * 24.0));
          vj += eCol * barMask * seg * (0.52 + 0.42 * q);
        }
        float hTop = hBot * 0.38;
        if (uv.y > 1.0 - hTop) {
          float q = (1.0 - uv.y) / hTop;
          vj += mix(uColB, uColC, q) * barMask * 0.32;
        }

        // 6) 掃描斜向雷射線與浮動散景光斑
        float sweep1 = exp(-abs(uv.x - uv.y * 0.45 - fract(uTime * 0.22) * 1.6 + 0.4) * 32.0);
        float sweep2 = exp(-abs(uv.x + uv.y * 0.45 - (1.4 - fract(uTime * 0.17 + 0.5) * 1.6)) * 32.0);
        vj += uColA * sweep1 * 0.22 + uColB * sweep2 * 0.22;
        for (int i = 0; i < 6; i++) {
          float fi = float(i);
          vec2 bp = vec2(fract(hash(fi * 3.1) + uTime * (0.04 + 0.02 * fi)), fract(hash(fi * 7.3) + uTime * (0.07 + 0.015 * fi)));
          float bd = length((uv - bp) * vec2(2.2, 1.0));
          vj += mix(uColA, uColB, mod(fi, 2.0)) * smoothstep(0.08, 0.01, bd) * 0.36;
        }

        // 7) 疊合前景 Canvas 文字與海報層
        vec4 ov = texture2D(uOverlay, uv);
        vec3 col = mix(vj, ov.rgb * (1.0 + uPulse * 0.28), ov.a);

        // 8) 微型 LED 點陣與斜掃光澤
        float ledX = 0.88 + 0.12 * sin(uv.x * 640.0);
        float ledY = 0.84 + 0.16 * sin(uv.y * 320.0);
        float shine = exp(-abs(uv.x + uv.y * 0.2 - fract(uTime * 0.14) * 2.4 + 0.6) * 18.0) * 0.12;
        col = col * ledX * ledY + vec3(shine);

        gl_FragColor = vec4(col, 1.0);
      }`,
  }));

  const ledMesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(16.8, 7.2)), ledMat);
  ledMesh.position.set(0, 5.9, -14.42);
  scene.add(ledMesh);

  // LED 螢幕外框桁架與左右動態 GPU 霓虹翼板
  Q.metal.box(0, 9.75, -14.55, 17.8, 0.55, 0.65, 0x2d3345);
  Q.metal.box(0, 2.1, -14.55, 17.8, 0.65, 0.65, 0x2d3345);
  Q.metal.box(-8.65, 5.9, -14.55, 0.6, 8.2, 0.65, 0x2d3345);
  Q.metal.box(8.65, 5.9, -14.55, 0.6, 8.2, 0.65, 0x2d3345);
  for (const s of [-1, 1]) {
    const wingMat = keep(new THREE.ShaderMaterial({
      toneMapped: false,
      uniforms: {
        uTime: ledUni.uTime,
        uColA: ledUni.uColA,
        uColB: ledUni.uColB,
        uPulse: ledUni.uPulse,
        uSide: { value: s },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime, uPulse, uSide;
        uniform vec3 uColA, uColB;
        float hash(float n){ return fract(sin(n * 91.7) * 43758.5453); }
        void main(){
          vec2 uv = vUv;
          vec3 col = mix(vec3(0.03, 0.04, 0.14), vec3(0.09, 0.04, 0.22), uv.y);
          // 流動霓虹能量箭頭
          float sx = uSide < 0.0 ? uv.x : 1.0 - uv.x;
          float chev = sx * 2.4 + abs(uv.y - 0.5) * 1.9;
          float arrow = smoothstep(0.18, 0.0, abs(fract(chev + uTime * 1.15) - 0.5));
          col += mix(uColA, uColB, step(0.5, fract(chev * 0.5 + uTime * 0.575))) * arrow * (0.65 + 0.35 * uPulse);
          // 脈衝目標圓環
          float r = length((uv - 0.5) * vec2(1.0, 1.2));
          col += uColB * smoothstep(0.035, 0.0, abs(r - (0.28 + 0.06 * sin(uTime * 4.5)))) * 0.6;
          // 底部 10 條 VU 動態等化器
          float nb = 10.0, bi = floor(uv.x * nb), bx = fract(uv.x * nb);
          float bm = smoothstep(0.15, 0.25, bx) * smoothstep(0.85, 0.75, bx);
          float bh = 0.08 + 0.34 * (0.5 + 0.5 * sin(uTime * 7.4 + hash(bi) * 6.283 + uSide));
          if (uv.y < bh) col += mix(uColA, uColB, uv.y / bh) * bm * 0.85;
          // 外框與點陣
          float rim = max(smoothstep(0.04, 0.0, min(uv.x, 1.0 - uv.x)), smoothstep(0.03, 0.0, min(uv.y, 1.0 - uv.y)));
          col += uColA * rim * 0.85;
          col *= 0.88 + 0.12 * sin(uv.y * 180.0);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }));
    const wp = new THREE.Mesh(keep(new THREE.PlaneGeometry(3.6, 4.4)), wingMat);
    wp.position.set(s * 10.9, 5.3, -14.1);
    wp.rotation.y = -s * 0.28;
    scene.add(wp);
  }

  // 上方懸吊燈架橫樑
  for (const z of [-6.5, 4.8]) {
    Q.metal.box(0, 19.6, z, 28, 0.5, 0.5, 0x3b4459);
    for (const x of [-11, -4, 4, 11]) {
      Q.metal.box(x, 19.05, z, 0.55, 0.55, 0.55, 0x222836);
      Q.neon.box(x, 18.75, z, 0.4, 0.08, 0.4, x < 0 ? NEON_CYAN : NEON_GOLD);
    }
  }

  // ── 5. 掃描式彩色雷射聚光燈束（Additive Shader）
  const beamGeo = keep(new THREE.ConeGeometry(3.6, 29, 14, 1, true));
  beamGeo.translate(0, -14.5, 0);
  const beams = [];
  const beamCols = [0x26f0ff, 0xa94eff, 0xffce4a, 0xff3eb5, 0x26f0ff, 0xffce4a, 0xa94eff, 0xff3eb5];
  const beamPos = [
    [-12, 19.3, -6.5], [-4.5, 19.3, -6.5], [4.5, 19.3, -6.5], [12, 19.3, -6.5],
    [-10, 19.3, 4.8], [-3.5, 19.3, 4.8], [3.5, 19.3, 4.8], [10, 19.3, 4.8],
  ];
  for (let i = 0; i < beamPos.length; i++) {
    const mat = keep(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { col: { value: new THREE.Color(beamCols[i]) }, amp: { value: 0.19 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vec4 wp=modelMatrix*vec4(position,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-wp.xyz); gl_Position=projectionMatrix*viewMatrix*wp; }',
      fragmentShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform vec3 col; uniform float amp; void main(){ float edge=pow(abs(dot(vN,vV)),1.35); float fade=smoothstep(0.,.55,vUv.y)*smoothstep(1.,.86,vUv.y); gl_FragColor=vec4(col*amp*edge*fade, 1.); }',
    }));
    const m = new THREE.Mesh(beamGeo, mat);
    m.position.set(...beamPos[i]);
    scene.add(m);
    beams.push({ m, i, baseX: (i % 4 - 1.5) * 0.25 });
  }

  // ── 6. 5 萬人階層看台（視覺背景，無精細碰撞，合併單一 Mesh）
  {
    const addRingTier = (rx0, rz0, rx1, rz1, y0, y1, col) => {
      const seg = 32;
      for (let i = 0; i < seg; i++) {
        const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
        const p00 = [Math.cos(a0) * rx0, y0, Math.sin(a0) * rz0];
        const p10 = [Math.cos(a1) * rx0, y0, Math.sin(a1) * rz0];
        const p11 = [Math.cos(a1) * rx1, y1, Math.sin(a1) * rz1];
        const p01 = [Math.cos(a0) * rx1, y1, Math.sin(a0) * rz1];
        Q.stand.quad([p00, p10, p11, p01], col);
      }
    };
    // 下層看台與上層看台階梯
    for (let t = 0; t < 5; t++) {
      addRingTier(24.5 + t * 3.1, 18.0 + t * 2.7, 27.6 + t * 3.1, 20.7 + t * 2.7, 0.4 + t * 1.9, 2.3 + t * 1.9, t % 2 ? 0x161b2a : 0x1c2235);
    }
    for (let t = 0; t < 4; t++) {
      addRingTier(39.2 + t * 3.4, 30.8 + t * 2.8, 42.6 + t * 3.4, 33.6 + t * 2.8, 11.4 + t * 2.3, 13.7 + t * 2.3, t % 2 ? 0x131724 : 0x191f31);
    }
    // 看台白光照明燈帶（環場）
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * Math.PI * 2;
      const x = Math.cos(a) * 49.5, z = Math.sin(a) * 40.5;
      Q.neon.m = new THREE.Matrix4().makeRotationY(-a).setPosition(x, 21.4, z);
      Q.neon.box(0, 0, 0, 0.35, 0.42, 4.6, 0xd8e8ff);
      Q.neon.m = null;
    }
  }

  // ── 7. 螢光棒燈海（單一 THREE.Points Draw Call）
  const penPos = new Float32Array(N_PEN * 3);
  const penCol = new Float32Array(N_PEN * 3);
  const penPhase = new Float32Array(N_PEN);
  const penSize = new Float32Array(N_PEN);
  const penPalette = [
    new THREE.Color(0x28f2ff),
    new THREE.Color(0xa658ff),
    new THREE.Color(0xffd24a),
    new THREE.Color(0xff3eb5),
    new THREE.Color(0x64ffb8),
  ];
  let pi = 0, guard = 0;
  while (pi < N_PEN && guard++ < N_PEN * 4) {
    const a = r() * Math.PI * 2;
    const upper = pi % 5 < 2;
    const u = r();
    const rx = upper ? 40.0 + u * 12.2 : 25.4 + u * 14.2;
    const rz = upper ? 31.6 + u * 10.2 : 18.8 + u * 12.4;
    const x = Math.cos(a) * rx, z = Math.sin(a) * rz;
    // 主螢幕正後方保留暗區，視覺焦點更集中
    if (Math.abs(x) < 16 && z < -17.5) continue;
    // 簡單走道留縫
    if (Math.abs(Math.sin(a * 8)) < 0.08) continue;
    const y = (upper ? 12.2 + u * 8.6 : 1.4 + u * 9.0) + (r() - 0.5) * 0.25;
    const c = penPalette[Math.floor(r() * penPalette.length)];
    penPos[pi * 3] = x; penPos[pi * 3 + 1] = y; penPos[pi * 3 + 2] = z;
    penCol[pi * 3] = c.r; penCol[pi * 3 + 1] = c.g; penCol[pi * 3 + 2] = c.b;
    penPhase[pi] = r() * Math.PI * 2;
    penSize[pi] = upper ? 24 + r() * 14 : 30 + r() * 18;
    pi++;
  }
  const penGeo = keep(new THREE.BufferGeometry());
  penGeo.setAttribute('position', new THREE.BufferAttribute(penPos, 3));
  penGeo.setAttribute('aColor', new THREE.BufferAttribute(penCol, 3));
  penGeo.setAttribute('aPhase', new THREE.BufferAttribute(penPhase, 1));
  penGeo.setAttribute('aSize', new THREE.BufferAttribute(penSize, 1));
  penGeo.setDrawRange(0, N_PEN);
  const penUniforms = { uTime: { value: 0 }, uDpr: { value: Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1) } };
  const penMat = keep(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: penUniforms,
    vertexShader: `
      attribute vec3 aColor;
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      uniform float uDpr;
      varying vec3 vCol;
      varying float vTw;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 3.8 + aPhase) * 0.16;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = max(12.0, -mv.z);
        gl_PointSize = clamp(aSize * uDpr * (22.0 / dist), 1.5, 11.0);
        vCol = aColor;
        vTw = 0.72 + 0.28 * sin(uTime * 5.2 + aPhase * 1.7);
      }`,
    fragmentShader: `
      varying vec3 vCol;
      varying float vTw;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.08, d);
        float core = smoothstep(0.22, 0.0, d) * 0.65;
        gl_FragColor = vec4((vCol * glow + vec3(core)) * vTw, glow);
      }`,
  }));
  const penlights = new THREE.Points(penGeo, penMat);
  penlights.frustumCulled = false;
  scene.add(penlights);

  // ── 8. 金銀彩帶噴射（單一 InstancedMesh Draw Call）
  const confGeo = keep(new THREE.PlaneGeometry(0.14, 0.42));
  const confMat = keep(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }));
  const confetti = new THREE.InstancedMesh(confGeo, confMat, N_CONF);
  confetti.frustumCulled = false;
  const confData = [];
  const dummy = new THREE.Object3D();
  const cGold = [new THREE.Color(0xffd95c), new THREE.Color(0xffbe33)];
  const cSilv = [new THREE.Color(0xeef7ff), new THREE.Color(0xc4e3ff)];
  const spawnConf = (d, stagger = false) => {
    const s = d.side;
    d.x = s * (10.6 + (r() - 0.5) * 1.6);
    d.y = 2.1 + r() * 0.8;
    d.z = -12.6 + (r() - 0.5) * 1.2;
    d.vx = s * (1.2 + r() * 3.8) + (r() - 0.5) * 2.0;
    d.vy = 6.5 + r() * 5.8;
    d.vz = 3.2 + r() * 5.5;
    d.rx = r() * 6.28; d.ry = r() * 6.28; d.rz = r() * 6.28;
    d.vrx = (r() - 0.5) * 9; d.vry = (r() - 0.5) * 9;
    d.life = 2.6 + r() * 2.4;
    d.t = stagger ? r() * d.life : 0;
  };
  for (let i = 0; i < N_CONF; i++) {
    const d = { side: i % 2 ? 1 : -1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, life: 3, t: 0 };
    spawnConf(d, true);
    confData.push(d);
    const pal = i % 2 ? cGold : cSilv;
    confetti.setColorAt(i, pal[i % pal.length]);
  }
  confetti.instanceColor.needsUpdate = true;
  scene.add(confetti);

  // ── 9. 可破壞搖滾區掩體（PA 音響塔、發光航空器材箱、金屬護欄）
  const blocks = [], debris = [];
  for (const b of layout.boxes.filter(q => q.brk >= 0).sort((p, q) => p.brk - q.brk)) {
    const g = new THREE.Group();
    g.position.set(b.x, b.y, b.z);
    if (b.look === 'speaker') {
      const m = new Bucket(1.5), n = new Bucket(1.0);
      m.box(0, 0, 0, b.sx, b.sy, b.sz, 0x1b1e28, { low: 0.55 });
      for (const sy of [-0.62, 0.25, 0.85]) {
        m.box(0, sy, b.sz / 2 + 0.02, b.sx * 0.78, 0.58, 0.08, 0x2c3242);
        n.box(0, sy, b.sz / 2 + 0.07, b.sx * 0.54, 0.06, 0.04, NEON_CYAN);
      }
      g.add(m.mesh(M.matte), n.mesh(M.neon, false));
    } else if (b.look === 'case') {
      const m = new Bucket(1.5), mt = new Bucket(1.5), n = new Bucket(1.0);
      m.box(0, 0, 0, b.sx, b.sy, b.sz, 0x242a3a, { low: 0.65 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        mt.box(sx * (b.sx / 2 - 0.04), 0, sz * (b.sz / 2 - 0.04), 0.12, b.sy + 0.04, 0.12, 0xa8b6cc);
      }
      n.box(0, b.sy * 0.22, b.sz / 2 + 0.02, b.sx * 0.86, 0.1, 0.05, NEON_MAG);
      n.box(0, b.sy * 0.22, -b.sz / 2 - 0.02, b.sx * 0.86, 0.1, 0.05, NEON_CYAN);
      g.add(m.mesh(M.matte), mt.mesh(M.metal), n.mesh(M.neon, false));
    } else {
      const mt = new Bucket(1.5), n = new Bucket(1.0);
      for (let i = -3; i <= 3; i++) mt.box(i * (b.sx / 7), 0, 0, 0.07, b.sy, 0.07, 0x9aa8bf, { low: 0.7 });
      mt.box(0, b.sy / 2 - 0.06, 0, b.sx, 0.09, 0.11, 0xc3d0e6);
      mt.box(0, -b.sy / 2 + 0.08, 0, b.sx, 0.08, 0.22, 0x627087);
      n.box(0, b.sy / 2 - 0.06, 0.065, b.sx * 0.9, 0.05, 0.04, NEON_GOLD);
      g.add(mt.mesh(M.metal), n.mesh(M.neon, false));
    }
    scene.add(g);
    blocks[b.brk] = g;

    const s = new Bucket(1);
    for (let i = 0; i < 10; i++) {
      const q = 0.09 + r() * 0.15;
      s.box((r() - 0.5) * b.sx * 0.8, q * 0.4, (r() - 0.5) * b.sz * 0.8, q * 1.4, q * 0.6, q, i % 3 ? 0x2d3345 : 0x738299);
    }
    const d = s.mesh(M.matte, false);
    d.position.set(b.x, b.y - b.sy / 2, b.z);
    d.visible = false;
    scene.add(d);
    debris[b.brk] = d;
  }

  // 合併靜態幾何
  for (const [k, q] of Object.entries(Q)) {
    if (!q.p.length) continue;
    const cast = k !== 'stand' && k !== 'neon';
    const mesh = q.mesh(M[k], cast);
    if (k === 'stand' || k === 'neon') mesh.receiveShadow = false;
    scene.add(mesh);
  }

  // ── 10. 三座發光圓形彈射升降台（青金光環＋上升全息光柱）
  const padVisuals = (layout.pads || []).map((p, idx) => {
    const grp = new THREE.Group();
    grp.position.set(p.x, p.y + 0.015, p.z);
    const outer = new THREE.Mesh(
      keep(new THREE.RingGeometry(p.r * 0.82, p.r, 28)),
      keep(new THREE.MeshBasicMaterial({ color: 0x2ef6ff, side: THREE.DoubleSide, toneMapped: false, transparent: true, opacity: 0.92 }))
    );
    outer.rotation.x = -Math.PI / 2;
    const inner = new THREE.Mesh(
      keep(new THREE.RingGeometry(p.r * 0.45, p.r * 0.62, 24)),
      keep(new THREE.MeshBasicMaterial({ color: 0xffd654, side: THREE.DoubleSide, toneMapped: false, transparent: true, opacity: 0.92 }))
    );
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.008;
    const colUni = { uTime: { value: 0 }, uReady: { value: 1 }, uPop: { value: 0 } };
    const colMesh = new THREE.Mesh(
      keep(new THREE.CylinderGeometry(p.r * 0.84, p.r * 0.92, 2.5, 22, 1, true)),
      keep(new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: colUni,
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `
          varying vec2 vUv;
          uniform float uTime, uReady, uPop;
          void main(){
            float y = vUv.y;
            float band = smoothstep(0.0, 0.35, sin((y * 5.0 - uTime * 3.4) * 6.2831));
            float fade = (1.0 - y) * (0.45 + 0.55 * band);
            vec3 c = mix(vec3(0.18, 0.96, 1.0), vec3(1.0, 0.84, 0.33), y * 0.55 + uPop * 0.45);
            float a = fade * (0.14 + 0.42 * uReady + 0.7 * uPop);
            gl_FragColor = vec4(c * a, 1.0);
          }`,
      }))
    );
    colMesh.position.y = 1.25;
    const pulseRing = new THREE.Mesh(
      keep(new THREE.TorusGeometry(p.r * 0.88, 0.045, 6, 28)),
      keep(new THREE.MeshBasicMaterial({ color: 0xffd95c, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
    );
    pulseRing.rotation.x = Math.PI / 2;
    grp.add(outer, inner, colMesh, pulseRing);
    scene.add(grp);
    return { id: idx, outer, inner, colMesh, colUni, pulseRing, ready: 1, pop: 0 };
  });

  let time = 0, confBoost = 0;

  return {
    scene, sun, sunDir: SUN, doors: [], debrisKind: 'concrete',
    setBroken(i, on) {
      if (blocks[i]) {
        blocks[i].visible = !on;
        debris[i].visible = !!on;
      }
    },
    setQuality(high) {
      const s = high ? 2048 : 1024;
      if (sun.shadow.mapSize.x !== s) {
        sun.shadow.mapSize.set(s, s);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
      penGeo.setDrawRange(0, high ? N_PEN : N_PEN_LOW);
      confetti.count = high ? N_CONF : N_CONF_LOW;
    },
    setRoster(entries, rule = 'duel') {
      if (Array.isArray(entries) && entries.length) {
        rosterRule = rule;
        roster = entries.slice(0, 4).map(e => typeof e === 'string'
          ? { id: '', name: e, role: '', color: 0x28f2ff }
          : { id: e.id || '', name: String(e.name || ''), role: String(e.role || ''), color: e.color ?? 0x28f2ff });
        if (ledState.timer <= 0 && ledState.slide === 0) drawLed('idle', '', '', 0x28f2ff, 0);
      }
    },
    refreshLed: redrawLed,
    setLed(title, subtitle, color, kind = 'ult', charId = '') {
      if (kind === 'ult' && ledState.lock > 0) return;
      drawLed(kind, title, subtitle, color, 0, charId);
      ledState.timer = 4.2;
      if (kind === 'kill') ledState.lock = 1.8;
      ledUni.uColA.value.set(color);
      ledUni.uColB.value.set(kind === 'kill' ? 0xffd95c : 0xffffff);
      ledUni.uColC.value.set(color).multiplyScalar(0.75);
      ledUni.uPulse.value = 1.0;
      ledUni.uMode.value = kind === 'kill' ? 2.0 : 1.0;
      confBoost = kind === 'kill' ? 1.8 : 1.5;
    },
    padPop(id) {
      const v = padVisuals[id];
      if (v) v.pop = 1.0;
    },
    sync(m, me, dt) {
      if (!m?.pads) return;
      for (let i = 0; i < padVisuals.length; i++) {
        const p = m.pads[i], v = padVisuals[i];
        if (!p || !v) continue;
        const target = clamp(1 - p.t / PAD_CD, 0, 1);
        v.ready += (target - v.ready) * Math.min(1, dt * 10);
      }
    },
    reset() {
      ledState.timer = 0;
      ledState.lock = 0;
      ledState.slide = 0;
      ledState.slideT = 0;
      ledUni.uMode.value = 0;
      ledUni.uPulse.value = 0;
      const th = VJ_THEMES[ledState.themeIdx];
      ledUni.uColA.value.copy(th[0]);
      ledUni.uColB.value.copy(th[1]);
      ledUni.uColC.value.copy(th[2]);
      confBoost = 0;
      drawLed('idle', '', '', 0x28f2ff, 0);
      for (const v of padVisuals) { v.ready = 1; v.pop = 0; }
    },
    update(dt) {
      time += dt;
      penUniforms.uTime.value = time;
      ledUni.uTime.value = time;
      ledUni.uPulse.value = Math.max(0, ledUni.uPulse.value - dt * 1.4);
      if (confBoost > 0) confBoost = Math.max(0, confBoost - dt);
      if (ledState.lock > 0) ledState.lock = Math.max(0, ledState.lock - dt);
      if (ledState.timer > 0) {
        ledState.timer -= dt;
        if (ledState.timer <= 0) {
          ledUni.uMode.value = 0;
          ledState.slide = 0;
          ledState.slideT = 0;
          drawLed('idle', '', '', 0x28f2ff, 0);
        }
      } else {
        // 待機時自動輪播 3 組演唱會主螢幕畫面與 3 組配色主題
        ledState.slideT += dt;
        if (ledState.slideT >= 5.5) {
          ledState.slideT = 0;
          ledState.slide = (ledState.slide + 1) % 3;
          drawLed('idle', '', '', 0x28f2ff, ledState.slide);
        }
        ledState.themeT += dt;
        if (ledState.themeT >= 8.0) {
          ledState.themeT = 0;
          ledState.themeIdx = (ledState.themeIdx + 1) % VJ_THEMES.length;
        }
        const th = VJ_THEMES[ledState.themeIdx];
        const lk = Math.min(1, dt * 1.6);
        ledUni.uColA.value.lerp(th[0], lk);
        ledUni.uColB.value.lerp(th[1], lk);
        ledUni.uColC.value.lerp(th[2], lk);
      }

      // 掃描彩色雷射光束
      for (const b of beams) {
        b.m.rotation.z = b.baseX + Math.sin(time * 0.65 + b.i * 1.3) * 0.42;
        b.m.rotation.x = Math.cos(time * 0.48 + b.i * 0.9) * 0.28 + (b.i < 4 ? 0.22 : -0.18);
      }

      // 升降台光環與光柱動畫
      for (const v of padVisuals) {
        v.pop = Math.max(0, v.pop - dt * 2.2);
        v.colUni.uTime.value = time;
        v.colUni.uReady.value = v.ready;
        v.colUni.uPop.value = v.pop;
        v.outer.material.opacity = 0.25 + 0.67 * v.ready + 0.3 * v.pop;
        v.inner.material.opacity = 0.2 + 0.72 * v.ready + 0.3 * v.pop;
        const p = (time * (0.9 + v.ready * 0.7) + v.id * 0.33) % 1;
        v.pulseRing.position.y = 0.08 + p * (2.1 + v.pop * 1.5);
        v.pulseRing.scale.setScalar(0.88 + p * 0.28 + v.pop * 0.22);
        v.pulseRing.material.opacity = (1 - p) * (0.2 + 0.58 * v.ready + 0.4 * v.pop);
      }

      // 彩帶飄落
      const activeN = confetti.count;
      const gScale = confBoost > 0 ? 1.35 : 1.0;
      for (let i = 0; i < activeN; i++) {
        const d = confData[i];
        d.t += dt * gScale;
        if (d.t > d.life) spawnConf(d, false);
        const t = d.t;
        const sway = Math.sin(time * 3.8 + i) * 0.45;
        const y = d.y + d.vy * t - 2.35 * t * t;
        if (y < 0.08 && t > 0.3) { spawnConf(d, false); continue; }
        dummy.position.set(d.x + d.vx * t + sway, y, d.z + d.vz * t);
        dummy.rotation.set(d.rx + d.vrx * t, d.ry + d.vry * t, d.rz + t * 2.1);
        const sc = 0.85 + 0.25 * Math.sin(t * 7 + i);
        dummy.scale.set(sc, sc, 1);
        dummy.updateMatrix();
        confetti.setMatrixAt(i, dummy.matrix);
      }
      confetti.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      scene.traverse(o => { if (o.isMesh || o.isPoints) o.geometry?.dispose(); });
      for (const o of own) o.dispose();
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      scene.clear();
    },
  };
}
