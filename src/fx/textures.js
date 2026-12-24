// 特效貼圖：全部由程式畫出
import * as THREE from 'three';
import { TAU, T } from './palette.js';

// ============================================================ 程序貼圖
// 畫在不透明黑底上：R=形狀（或高度場）、G=白熱核心。避免 canvas 的預乘透明度造成誤差。
function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeAtlas() {
  const S = 256, N = 4;
  const canvas = makeCanvas(S * N);
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, S * N, S * N);
  const R = mulberry(77);

  const tile = (i, fn) => {
    g.save();
    g.beginPath();
    g.rect((i % N) * S, Math.floor(i / N) * S, S, S);
    g.clip();
    g.translate((i % N) * S + S / 2, Math.floor(i / N) * S + S / 2);
    g.scale(S / 2, S / 2); // 每格座標 -1..1，y 向下
    g.globalCompositeOperation = 'lighter';
    fn();
    g.restore();
  };
  const radial = (x, y, r, stops, op) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    for (const [o, col] of stops) gr.addColorStop(o, col);
    if (op) g.globalCompositeOperation = op;
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  };
  const star = (n, ro, ri, rot, jitter, col) => {
    g.fillStyle = col;
    g.beginPath();
    for (let k = 0; k < n * 2; k++) {
      const r = (k % 2 ? ri : ro) * (1 - (jitter ? R() * jitter : 0));
      const a = rot + (k / (n * 2)) * TAU;
      g[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  };

  // 0~2 塵團：以「取最大值」疊起來的圓錐高度場，著色器用臨界值侵蝕
  for (let v = 0; v < 3; v++) {
    tile(v, () => {
      const lobes = [[0, 0, 0.66]];
      const n = 6 + v;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + R() * 0.7;
        const d = 0.36 + R() * 0.12;
        lobes.push([Math.cos(a) * d, Math.sin(a) * d, 0.34 + R() * 0.14]);
      }
      for (const [x, y, r] of lobes) {
        const peak = Math.round(150 + r * 155);
        radial(x, y, r, [[0, `rgb(${peak},0,0)`], [0.55, `rgb(${Math.round(peak * 0.66)},0,0)`], [1, 'rgb(0,0,0)']], 'lighten');
      }
    });
  }
  // 3 柔光
  tile(T.GLOW, () => radial(0, 0, 0.98, [[0, 'rgb(230,60,0)'], [0.18, 'rgb(165,20,0)'], [0.45, 'rgb(66,0,0)'], [0.75, 'rgb(18,0,0)'], [1, 'rgb(0,0,0)']]));
  // 4 四芒星
  tile(T.STAR4, () => {
    radial(0, 0, 0.5, [[0, 'rgb(255,255,0)'], [0.3, 'rgb(120,70,0)'], [1, 'rgb(0,0,0)']]);
    for (const [len, w, rot] of [[0.97, 0.11, 0], [0.97, 0.11, Math.PI / 2], [0.55, 0.07, Math.PI / 4], [0.55, 0.07, -Math.PI / 4]]) {
      g.save();
      g.rotate(rot);
      for (const [k, col] of [[1, 'rgb(190,0,0)'], [0.6, 'rgb(90,200,0)']]) {
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(-len * k, 0); g.quadraticCurveTo(0, -w * k * 0.4, 0, -w * k * 1.6); g.quadraticCurveTo(0, -w * k * 0.4, len * k, 0);
        g.quadraticCurveTo(0, w * k * 0.4, 0, w * k * 1.6); g.quadraticCurveTo(0, w * k * 0.4, -len * k, 0);
        g.fill();
      }
      g.restore();
    }
  });
  // 5、15 漫畫式爆星（外形 R、白熱內星 G）
  tile(T.BURST, () => { star(9, 0.96, 0.46, 0.2, 0.26, 'rgb(255,0,0)'); star(9, 0.6, 0.3, 0.2, 0.2, 'rgb(0,255,0)'); });
  tile(T.BURST2, () => { star(12, 0.96, 0.34, 0, 0.4, 'rgb(255,0,0)'); star(12, 0.52, 0.2, 0, 0.3, 'rgb(0,255,0)'); });
  // 6 圓環
  tile(T.RING, () => radial(0, 0, 0.98, [[0, 'rgb(0,0,0)'], [0.6, 'rgb(0,0,0)'], [0.82, 'rgb(70,0,0)'], [0.885, 'rgb(230,40,0)'], [0.91, 'rgb(255,190,0)'], [0.935, 'rgb(230,40,0)'], [0.965, 'rgb(40,0,0)'], [1, 'rgb(0,0,0)']]));
  // 7 光條（沿 y 軸，頭在上）
  tile(T.STREAK, () => {
    for (const [w, h, col] of [[0.42, 0.95, 'rgb(150,0,0)'], [0.22, 0.72, 'rgb(105,170,0)']]) {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, -h); g.quadraticCurveTo(w, -h * 0.45, 0, h); g.quadraticCurveTo(-w, -h * 0.45, 0, -h);
      g.fill();
    }
  });
  // 8 卡通五角星
  tile(T.STAR5, () => {
    g.lineJoin = 'round';
    g.strokeStyle = 'rgb(255,0,0)'; g.lineWidth = 0.22;
    star(5, 0.78, 0.38, -Math.PI / 2, 0, 'rgb(255,0,0)'); g.stroke();
    star(5, 0.56, 0.27, -Math.PI / 2, 0, 'rgb(0,150,0)');
  });
  // 9 彈孔裂紋
  tile(T.HOLE, () => {
    // 崩落的石坑：外圈淺、內圈深、中央黑洞，外加幾道直裂紋
    star(6, 0.52, 0.4, 0.3, 0.3, 'rgb(62,0,0)');
    star(5, 0.36, 0.27, 1.1, 0.25, 'rgb(60,0,0)');
    g.lineCap = 'butt';
    for (const [an, len] of [[0.35, 0.92], [1.5, 0.6], [2.35, 0.8], [3.7, 0.95], [4.55, 0.58], [5.6, 0.72]]) {
      const m = len * 0.62, k = an + 0.16;
      for (const [x0, y0, x1, y1, w] of [[0, 0, Math.cos(an) * m, Math.sin(an) * m, 0.034], [Math.cos(an) * m, Math.sin(an) * m, Math.cos(k) * len, Math.sin(k) * len, 0.02]]) {
        g.strokeStyle = 'rgb(140,0,0)'; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      }
    }
    star(5, 0.17, 0.13, 0.5, 0.15, 'rgb(255,0,0)');
  });
  // 10 蓮花紋環
  tile(T.SIGIL, () => {
    g.strokeStyle = 'rgb(255,40,0)';
    for (const [r, w] of [[0.95, 0.045], [0.6, 0.032], [0.28, 0.03]]) { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r - w, 0, TAU); g.stroke(); }
    for (let k = 0; k < 10; k++) {
      g.save(); g.rotate((k / 10) * TAU); g.lineWidth = 0.034;
      g.beginPath(); g.moveTo(0, -0.58); g.quadraticCurveTo(0.24, -0.72, 0, -0.9); g.quadraticCurveTo(-0.24, -0.72, 0, -0.58); g.stroke();
      if (k % 2 === 0) { g.beginPath(); g.moveTo(0, -0.25); g.quadraticCurveTo(0.22, -0.4, 0, -0.57); g.quadraticCurveTo(-0.22, -0.4, 0, -0.25); g.stroke(); }
      g.restore();
    }
  });
  // 11 槍口焰（底在下、尖端在上）
  tile(T.FLAME, () => {
    const prof = [[0.94, 0.1], [0.62, 0.46], [0.42, 0.36], [0.02, 0.78], [0.06, 0.46], [-0.42, 0.52], [-0.3, 0.27], [-0.96, 0]];
    for (const [w, h, col] of [[1, 1, 'rgb(255,0,0)'], [0.56, 0.66, 'rgb(0,255,0)']]) {
      g.fillStyle = col;
      g.beginPath();
      prof.forEach(([y, x], i) => g[i ? 'lineTo' : 'moveTo'](x * w, 0.94 - (0.94 - y) * h));
      [...prof].reverse().forEach(([y, x], i) => g.lineTo(-x * w * (i % 2 ? 0.92 : 1.05), 0.94 - (0.94 - y) * h * (i % 2 ? 0.94 : 1)));
      g.closePath(); g.fill();
    }
  });
  // 12 橫向鏡頭光
  tile(T.LENS, () => {
    g.save(); g.scale(1, 0.09);
    radial(0, 0, 0.98, [[0, 'rgb(255,255,0)'], [0.25, 'rgb(180,110,0)'], [0.6, 'rgb(60,10,0)'], [1, 'rgb(0,0,0)']]);
    g.restore();
  });
  // 13 雷射光點
  tile(T.DOT, () => radial(0, 0, 0.98, [[0, 'rgb(255,255,0)'], [0.2, 'rgb(255,255,0)'], [0.27, 'rgb(255,60,0)'], [0.4, 'rgb(170,0,0)'], [0.62, 'rgb(50,0,0)'], [1, 'rgb(0,0,0)']]));
  // 14 碎片
  tile(T.SHARD, () => { g.fillStyle = 'rgb(255,60,0)'; g.beginPath(); g.moveTo(-0.5, 0.7); g.lineTo(0.7, 0.35); g.lineTo(-0.1, -0.85); g.closePath(); g.fill(); });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

// 地裂貼圖：R=裂縫、G=裂縫周圍熱光、B=石板明暗
export function makeCrackTexture() {
  const S = 512;
  const canvas = makeCanvas(S);
  const g = canvas.getContext('2d');
  const R = mulberry(2024);
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2); g.scale(S / 2, S / 2);
  const spokes = 13, radii = [0.13, 0.32, 0.55, 0.78, 1.0];
  const pts = [];
  for (let s = 0; s < spokes; s++) {
    const a0 = (s / spokes) * TAU + (R() - 0.5) * 0.24;
    pts.push(radii.map((r, i) => {
      const a = a0 + (R() - 0.5) * 0.26 * (i > 0 ? 1 : 0);
      const rr = Math.min(0.985, r * (1 + (R() - 0.5) * 0.22));
      return [Math.cos(a) * rr, Math.sin(a) * rr];
    }));
  }
  g.globalCompositeOperation = 'lighter';
  for (let s = 0; s < spokes; s++) {
    const A = pts[s], B = pts[(s + 1) % spokes];
    for (let i = 0; i < radii.length - 1; i++) {
      const split = R() > 0.45;
      const cells = split ? [[A[i], A[i + 1], B[i + 1]], [A[i], B[i + 1], B[i]]] : [[A[i], A[i + 1], B[i + 1], B[i]]];
      for (const poly of cells) {
        g.fillStyle = `rgb(0,0,${Math.round(40 + R() * 215)})`;
        g.beginPath(); poly.forEach((p, k) => g[k ? 'lineTo' : 'moveTo'](p[0], p[1])); g.closePath(); g.fill();
      }
      if (split && i < 3) line(A[i], B[i + 1], 0.012 * (1 - i * 0.2));
    }
  }
  function line(p, q, w) {
    g.lineCap = 'round';
    for (const [k, col] of [[6, 'rgb(0,34,0)'], [3.4, 'rgb(0,70,0)'], [1, 'rgb(255,120,0)']]) {
      g.strokeStyle = col; g.lineWidth = w * k; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
    }
  }
  for (let s = 0; s < spokes; s++) {
    const reach = 3 + (R() > 0.4 ? 1 : 0);
    line([0, 0], pts[s][0], 0.03);
    for (let i = 0; i < reach; i++) line(pts[s][i], pts[s][i + 1], 0.03 * (1 - i / 4.6));
    for (let i = 0; i < 4; i++) if (R() > 0.28 + i * 0.12) line(pts[s][i], pts[(s + 1) % spokes][i], 0.016 * (1 - i / 6));
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  return tex;
}
