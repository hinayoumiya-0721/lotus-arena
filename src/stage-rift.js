// 召喚峽谷（中路河道）：全部由程式產生，不需要模型檔。地形尺寸一律讀 layout-rift.json，這裡只負責外觀
import * as THREE from 'three';
import { Bucket, canvasTex, rng, speck } from './stage-sand.js';

const SUN = new THREE.Vector3(-0.5, 0.78, 0.38).normalize();
const HAZE = new THREE.Color(0xcfe9e6);
const FONT = '"Arial Black","Noto Sans TC","Microsoft JhengHei",sans-serif';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const C = { rock: 0x8f9a8c, rock2: 0x76836f, rockHi: 0xb9c2ab, moss: 0x5f9a45, grass: 0x6cc04a, grass2: 0x4fa03a, stone: 0xb6b7a4, stone2: 0x98a08f, trim: 0xd2ccae, dark: 0x7d8b78, trunk: 0x7c5636, leaf: 0x3f9a45, leaf2: 0x5bb84c, leaf3: 0x2f7f4d };

// 整張地圖的俯視貼圖：草地、石磚中路、河床、泥土岸邊
const groundTex = layout => canvasTex(2200, 1500, (g, w, h) => {
  const K = 50, r = rng(23), X = x => (x + 22) * K, Z = z => (z + 15) * K, R = layout.river, H = layout.half;
  const blob = (x, z, s, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(X(x), Z(z), s * K, s * K * (0.6 + r() * 0.5), r() * 3, 0, 7); g.fill(); };
  g.fillStyle = '#69b84a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 520; i++) blob(r() * 44 - 22, r() * 30 - 15, 0.4 + r() * 1.5, ['rgba(120,208,82,.16)', 'rgba(48,132,58,.15)', 'rgba(168,216,92,.13)'][i % 3]);
  for (let i = 0; i < 9000; i++) { const x = r() * w, y = r() * h; g.strokeStyle = r() < 0.5 ? 'rgba(36,108,44,.24)' : 'rgba(190,236,120,.24)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r() * 6 - 3, y - 5 - r() * 9); g.stroke(); }
  // 中路：泥土底、錯縫的深青苔石磚，邊緣不整齊
  g.fillStyle = 'rgba(122,104,70,.55)'; g.beginPath(); g.moveTo(0, Z(-3.1)); for (let x = -22; x <= 22; x += 0.5) g.lineTo(X(x), Z(-3.05 - r() * 0.5)); for (let x = 22; x >= -22; x -= 0.5) g.lineTo(X(x), Z(3.05 + r() * 0.5)); g.fill();
  for (let j = 0; j < 8; j++) for (let i = -1; i < 38; i++) {
    const x = -22 + i * 1.2 + (j % 2) * 0.6, z = -3 + j * 0.75; if ((j === 0 || j === 7) && r() < 0.3) continue;
    const v = 122 + r() * 38, m = r() < 0.34; g.fillStyle = m ? `rgb(${v - 32},${v + 2},${v - 44})` : `rgb(${v},${v + 3},${v - 16})`; g.fillRect(X(x) + 3, Z(z) + 3, 1.2 * K - 6, 0.75 * K - 6);
    g.fillStyle = 'rgba(255,255,235,.16)'; g.fillRect(X(x) + 3, Z(z) + 3, 1.2 * K - 6, 3); g.fillStyle = 'rgba(20,34,22,.24)'; g.fillRect(X(x) + 3, Z(z + 0.75) - 7, 1.2 * K - 6, 4);
  }
  for (let i = 0; i < 260; i++) blob(r() * 44 - 22, r() * 6 - 3, 0.05 + r() * 0.22, 'rgba(84,140,58,.38)');
  // 草叢底下的深色泥土
  for (const b of layout.brushes) for (let i = 0; i < 26; i++) blob(lerp(b.x0, b.x1, r()), lerp(b.z0, b.z1, r()), 0.5, 'rgba(34,76,38,.24)');
  // 河床：先畫泥岸，再畫砂石
  const band = (o, c) => { g.fillStyle = c; g.beginPath(); R.forEach(([z, x], i) => g[i ? 'lineTo' : 'moveTo'](X(x - H - o), Z(z))); [...R].reverse().forEach(([z, x]) => g.lineTo(X(x + H + o), Z(z))); g.fill(); };
  for (const [o, c] of [[0.75, 'rgba(126,104,66,.35)'], [0.4, 'rgba(142,118,78,.6)'], [0, '#a9a57f']]) { band(o, c); for (const s of [-1, 1]) { g.fillStyle = c; const a = layout.pit - 0.1, x0 = X(-5.4 - o), x1 = X(5.4 + o); if (s < 0) g.fillRect(x0, 0, x1 - x0, Z(-a)); else g.fillRect(x0, Z(a), x1 - x0, h); } }
  const inR = (x, z) => { if (Math.abs(z) > layout.pit) return Math.abs(x) < 5.3; const i = clamp((z + layout.pit) / layout.pit * 10, 0, 19.99), k = Math.floor(i), c = lerp(R[k][1], R[k + 1][1], i - k); return Math.abs(x - c) < H - 0.1; };
  for (let i = 0; i < 5200; i++) { const x = r() * 13 - 6.5, z = r() * 30 - 15; if (!inR(x, z)) continue; const v = 120 + r() * 95; blob(x, z, 0.04 + r() * 0.15, `rgba(${v},${v},${v - 26},.75)`); }
  // 兩座坑：北邊龍坑焦紅、南邊巴龍坑紫黑
  for (const [z, a, b] of [[-12.4, '150,62,34', '255,150,60'], [12.4, '74,54,128', '190,130,255']]) { const q = g.createRadialGradient(X(0), Z(z), 0, X(0), Z(z), 3.4 * K); q.addColorStop(0, `rgba(${a},.72)`); q.addColorStop(0.7, `rgba(${a},.42)`); q.addColorStop(1, `rgba(${a},0)`); g.fillStyle = q; g.fillRect(X(-5.3), Z(z - 3.4), 10.6 * K, 6.8 * K); g.strokeStyle = `rgba(${b},.75)`; g.lineWidth = 7; for (const s of [1.35, 1.75]) { g.beginPath(); g.arc(X(0), Z(z), s * K, 0, 7); g.stroke(); } for (let i = 0; i < 8; i++) { const t = i / 8 * 6.283; g.beginPath(); g.moveTo(X(Math.cos(t) * 1.4), Z(z + Math.sin(t) * 1.4)); g.lineTo(X(Math.cos(t) * 1.72), Z(z + Math.sin(t) * 1.72)); g.stroke(); } }
  speck(g, w, h, r, 9000, 0.1, 3);
});
const brickTex = () => canvasTex(512, 512, (g, w, h) => {            // 塔身與石階：青苔石磚
  const r = rng(9), H = h / 6; g.fillStyle = '#8c927f'; g.fillRect(0, 0, w, h);
  for (let j = 0; j < 6; j++) { const n = 4, off = j % 2 ? w / n / 2 : 0; for (let i = 0; i <= n; i++) { const v = 208 + r() * 40, x = i * w / n - off, m = r() < 0.22 ? 26 : 0; g.fillStyle = `rgb(${v - m},${v + 2},${v - 14 - m})`; for (const q of [x, x - w]) g.fillRect(q + 3, j * H + 3, w / n - 6, H - 6); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(x + 4, j * H + 4, w / n - 8, 3); } }
  speck(g, w, h, r, 2200, 0.12);
}, true);
const runeTex = () => canvasTex(256, 256, g => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 200px ${FONT}`; g.shadowColor = '#ffb300'; g.shadowBlur = 26; g.fillStyle = '#ffd21a'; g.fillText('?', 128, 138); g.fillStyle = '#fff3a0'; g.shadowBlur = 0; g.font = `900 188px ${FONT}`; g.fillText('?', 128, 138); });
const markTex = () => canvasTex(256, 256, g => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 210px ${FONT}`; g.lineJoin = 'round'; g.lineWidth = 34; g.strokeStyle = '#3a2600'; g.strokeText('?', 128, 138); g.fillStyle = '#ffe11f'; g.fillText('?', 128, 138); });
const glowTex = () => canvasTex(64, 64, g => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.4, 'rgba(255,255,255,.35)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); });

export function createRiftStage(layout) {
  const scene = new THREE.Scene(), own = [], keep = o => { own.push(o); return o; }, r = rng(71); scene.fog = new THREE.Fog(HAZE, 48, 230);
  const hemi = new THREE.HemisphereLight(0xdff2ff, 0x86a860, 1.9), sun = new THREE.DirectionalLight(0xfff1cf, 3.2), fill = new THREE.DirectionalLight(0xb7dcff, 0.6);
  sun.position.copy(SUN).multiplyScalar(60); fill.position.set(30, 18, -24); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -29, right: 29, top: 25, bottom: -25, near: 8, far: 115 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0007; sun.shadow.normalBias = 0.05;
  scene.add(hemi, sun, sun.target, fill);
  const uni = { t: { value: 0 }, sun: { value: SUN }, haze: { value: HAZE } }, HEAD = `float h(vec2 p){ p=fract(p*vec2(.1031,.103)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*43.); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }`;
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(600, 24, 16)), keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: uni,
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 sun, haze; uniform float t; ${HEAD}
      void main(){ vec3 q=normalize(d); float y=clamp(q.y,0.,1.); vec3 c=mix(haze, vec3(.46,.78,.98), smoothstep(0.,.25,y)); c=mix(c, vec3(.16,.50,.92), smoothstep(.2,1.,y));
        vec2 p=q.xz/(y+.22)*1.5+vec2(t*.01,0.); float f=.55*n(p)+.3*n(p*2.3+4.)+.15*n(p*5.+9.); c=mix(c, vec3(1.), smoothstep(.52,.70,f)*smoothstep(.04,.2,y)*.9);
        float s=max(dot(q,sun),0.); c+=vec3(1.,.9,.65)*(pow(s,9.)*.14+pow(s,900.)*3.); gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
 }` }))); sky.renderOrder = -10; scene.add(sky);
  const std = (map, o) => keep(new THREE.MeshStandardMaterial({ map: map && keep(map), vertexColors: true, roughness: 0.93, metalness: 0, ...o }));
  const M = { brick: std(brickTex()), flat: std(null, { flatShading: true }) }, Q = { brick: new Bucket(2.2), flat: new Bucket(1) }, F = { flat: new Bucket(1) };      // F：場外遠景，不投影
  const by = look => layout.boxes.filter(b => b.look === look), top = b => b.vis ?? b.y + b.sy / 2;

  // ---------- 地面：岸上一片、河床一片，共用同一張俯視貼圖
  const gmat = keep(new THREE.MeshStandardMaterial({ map: keep(groundTex(layout)), roughness: 1 })), pos = [], uv = [], nor = [];
  const vert = (x, y, z, n) => { pos.push(x, y, z); uv.push((x + 22) / 44, 1 - (z + 15) / 30); nor.push(...n); }, quad = (a, b, c, d, n = [0, 1, 0]) => { for (const p of [a, b, c, a, c, d]) vert(...p, n); };
  quad([-22, 0, 15], [22, 0, 15], [22, 0, -15], [-22, 0, -15]);
  const mid = z => { const R = layout.river, i = clamp((z + layout.pit) / layout.pit * 10, 0, 19.999), k = Math.floor(i); return lerp(R[k][1], R[k + 1][1], i - k); }, Lh = 0.4, H = layout.half, STEP = 0.65;
  for (let i = 0, n = Math.round(layout.pit * 2 / STEP), s = layout.pit * 2 / n; i < n; i++) {
    const z0 = -layout.pit + i * s, z1 = z0 + s, wob = z => Math.sin(z * 5.1) * 0.07;
    for (const d of [-1, 1]) {
      const a = mid(z0) + d * (H + 0.08) + wob(z0 * d), b = mid(z1) + d * (H + 0.08) + wob(z1 * d), e = 22 * d, q = [[a, Lh, z0], [b, Lh, z1], [e, Lh, z1], [e, Lh, z0]]; quad(...(d > 0 ? q : q.reverse()));
      const w = [[a - d * 0.24, 0, z0], [b - d * 0.24, 0, z1], [b, Lh, z1], [a, Lh, z0]]; quad(...(d > 0 ? w : w.reverse()), [-d * 0.75, 0.66, 0]);
    }
  }
  for (const d of [-1, 1]) for (const s of [-1, 1]) { const x0 = Math.min(5.4 * d, 22 * d), x1 = Math.max(5.4 * d, 22 * d), z0 = Math.min(layout.pit * s, 15 * s), z1 = Math.max(layout.pit * s, 15 * s); quad([x0, Lh, z1], [x1, Lh, z1], [x1, Lh, z0], [x0, Lh, z0]); const q = [[5.4 * d, 0, z0], [5.4 * d, 0, z1], [5.4 * d, Lh, z1], [5.4 * d, Lh, z0]]; quad(...(d > 0 ? q : q.reverse()), [-d, 0, 0]); }
  const gg = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['uv', uv, 2], ['normal', nor, 3]]) gg.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  const ground = new THREE.Mesh(gg, gmat); ground.receiveShadow = true; scene.add(ground);
  const plain = new THREE.Mesh(keep(new THREE.CircleGeometry(420, 48)), keep(new THREE.MeshLambertMaterial({ color: 0x5ea548 }))); plain.rotation.x = -Math.PI / 2; plain.position.y = -0.08; scene.add(plain);

  // ---------- 河水：半透明，波紋與岸邊的白沫都在著色器裡算
  const wp = [], wu = []; for (let i = 0, n = 40, a = 10.1; i < n; i++) { const z0 = -a + i * a * 2 / n, z1 = z0 + a * 2 / n, m0 = mid(z0), m1 = mid(z1), W = H + 0.05; for (const [x, z, u] of [[m0 - W, z0, -1], [m1 - W, z1, -1], [m1 + W, z1, 1], [m0 - W, z0, -1], [m1 + W, z1, 1], [m0 + W, z0, 1]]) { wp.push(x, 0.13, z); wu.push(u, z / a); } }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(wu, 2));
  const wmat = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: uni.t, sun: uni.sun },
    vertexShader: 'varying vec2 u; varying vec3 w; void main(){ u=uv; w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
    fragmentShader: `varying vec2 u; varying vec3 w; uniform vec3 sun; uniform float t; ${HEAD}
      float f(vec2 p){ return n(p*1.5+vec2(t*.10,t*.42))+.6*n(p*3.4+vec2(-t*.16,t*.6)); }
      void main(){ vec2 p=w.xz; float a=f(p), dx=f(p+vec2(.08,0.))-a, dz=f(p+vec2(0.,.08))-a; vec3 N=normalize(vec3(-dx*1.7,1.,-dz*1.7)), V=normalize(cameraPosition-w);
        float fr=pow(1.-max(dot(N,V),0.),3.), sp=pow(max(dot(N,normalize(V+sun)),0.),160.); float line=smoothstep(.035,0.,abs(fract(a*2.4)-.5)-.02)*.4;
        vec3 c=mix(vec3(.015,.27,.52),vec3(.04,.47,.68),a*.6); c=mix(c,vec3(.36,.70,.90),fr*.55); c+=line*vec3(.16,.30,.32)+sp*vec3(1.4,1.3,1.);
        float e=max(abs(u.x),smoothstep(.93,1.,abs(u.y))), foam=smoothstep(.90,.985,e+(n(p*4.+t*.5)-.5)*.09); c=mix(c,vec3(.93,.99,1.),foam*.85);
        gl_FragColor=vec4(c,mix(.62,.88,max(fr,foam*.8))*(1.-smoothstep(.985,1.,abs(u.y))));
#include <colorspace_fragment>
 }` })), water = new THREE.Mesh(wg, wmat); water.renderOrder = 1; scene.add(water);

  // ---------- 岩壁：把方塊切格後往內抖動，看得到的面永遠在碰撞範圍以內
  const _t = new THREE.Color(), hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
  const rockBox = (x0, x1, y0, y1, z0, z1, o = {}) => {
    const B = o.B || Q.flat, cell = o.cell || 1.15, J = o.jit ?? 0.42, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, n = [x1 - x0, y1 - y0, z1 - z0].map(v => Math.max(1, Math.round(v / cell))), rnd = v => Math.round(v * 100) / 100;
    const P = (x, y, z) => { const a = rnd(x), b = rnd(y), c = rnd(z), k = J * (0.35 + 0.65 * (y - y0) / (y1 - y0 || 1)); return [x + Math.sign(cx - x) * hash(a, b, c) * Math.min(k, (x1 - x0) * 0.4) * (Math.abs(x - cx) > (x1 - x0) / 2 - 0.01 ? 1 : 0.4), y >= y1 - 0.01 ? y - hash(c, a, b) * (o.top ?? 0.5) : y, z + Math.sign(cz - z) * hash(b, c, a) * Math.min(k, (z1 - z0) * 0.4) * (Math.abs(z - cz) > (z1 - z0) / 2 - 0.01 ? 1 : 0.4)]; };
    const col = (a, k) => { const t = (a - y0) / (y1 - y0), h2 = hash(k, a, x0); return t > 0.6 && h2 < 0.42 ? 0x86a266 : h2 < 0.1 ? 0x81936c : t > 0.72 && h2 > 0.6 ? C.rockHi : h2 > 0.62 ? C.rock2 : C.rock; };
    const X = i => x0 + (x1 - x0) * i / n[0], Y = j => y0 + (y1 - y0) * j / n[1], Z = k => z0 + (z1 - z0) * k / n[2], tri = (a, b, c, d, cc) => { const e = hash(a[0], c[1], a[2]) < 0.5; _t.set(cc).multiplyScalar(0.9 + hash(c[0], a[1], c[2]) * 0.2); if (e) { B.tri(a, b, c, _t.getHex()); B.tri(a, c, d, cc); } else { B.tri(a, b, d, cc); B.tri(b, c, d, _t.getHex()); } };
    for (let j = 0; j < n[1]; j++) {
      const a = Y(j), b = Y(j + 1), s = j ? 1 : 0.78;
      for (let i = 0; i < n[0]; i++) { const p = X(i), q = X(i + 1); if (!o.skipS) tri(P(p, a, z1), P(q, a, z1), P(q, b, z1), P(p, b, z1), col(a, i), s); if (!o.skipN) tri(P(q, a, z0), P(p, a, z0), P(p, b, z0), P(q, b, z0), col(a, i + 9), s); }
      for (let k = 0; k < n[2]; k++) { const p = Z(k), q = Z(k + 1); if (!o.skipE) tri(P(x1, a, q), P(x1, a, p), P(x1, b, p), P(x1, b, q), col(a, k + 20), s); if (!o.skipW) tri(P(x0, a, p), P(x0, a, q), P(x0, b, q), P(x0, b, p), col(a, k + 31), s); }
    }
    for (let i = 0; i < n[0]; i++) for (let k = 0; k < n[2]; k++) { B.quad([P(X(i), y1, Z(k + 1)), P(X(i + 1), y1, Z(k + 1)), P(X(i + 1), y1, Z(k)), P(X(i), y1, Z(k))], o.cap ?? (hash(i, k, x0) < 0.4 ? C.grass : C.grass2)); if (o.under) B.quad([P(X(i), y0, Z(k)), P(X(i + 1), y0, Z(k)), P(X(i + 1), y0, Z(k + 1)), P(X(i), y0, Z(k + 1))], C.dark); }
  };
  const tree = (x, z, y, k, B, kind = 0) => {
    const tall = B === Q, R0 = 0.3 * k, h = (tall ? 3.6 : 2.1) * k;      // 場內的樹幹較高，樹冠才不會壓到第三人稱鏡頭
    B.flat.lathe(x, z, [[y - (B === F ? 3.5 : 0), R0 * 1.25], [y + 0.35 * k, R0 * 0.85], [y + h, R0 * 0.6]], 6, C.trunk, { colors: [0x684528, C.trunk] });
    if (kind) for (let i = 0; i < 4; i++) { const yy = y + h * (tall ? 0.88 : 0.62) + i * 0.95 * k, q = (1.75 - i * 0.38) * k; B.flat.lathe(x + (r() - 0.5) * 0.2, z + (r() - 0.5) * 0.2, [[yy - 0.12 * k, 0], [yy, q], [yy + 1.35 * k, 0]], 7, C.leaf3, { colors: [0x24603c, i % 2 ? C.leaf3 : 0x3a9158] }); }
    else for (const [dx, dy, dz, q] of [[0, 1.0, 0, 1.45], [0.9, 0.45, 0.35, 0.95], [-0.75, 0.55, -0.45, 1.0], [0.1, 0.5, -0.95, 0.85], [-0.2, 1.75, 0.2, 0.95]]) { const s = q * k, yy = y + h + dy * k, X = x + dx * k, Z = z + dz * k; B.flat.lathe(X, Z, [[yy - s * 0.75, 0], [yy - s * 0.35, s * 0.86], [yy + s * 0.25, s], [yy + s * 0.75, s * 0.55], [yy + s * 0.92, 0]], 7, C.leaf, { colors: [0x2b7a3a, C.leaf, C.leaf2, 0x86d45e] }); }
  };

  // 外圍峽谷：內側貼著邊界，高低起伏，頂上一排排樹
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) { const x0 = -22.4 + i * 4.98, h = 4.6 + hash(i, s, 1) * 2.8, pit = Math.abs(x0 + 2.5) < 7.5; rockBox(x0, x0 + 5.02, -0.05, pit ? 7.2 : h, s > 0 ? 15 : -18.6, s > 0 ? 18.6 : -15, { cell: 1.45, jit: 0.8, [s > 0 ? 'skipS' : 'skipN']: true }); rockBox(x0 - 1, x0 + 5.6, h - 1, h + 3 + hash(i, s, 2) * 3, s > 0 ? 18 : -23, s > 0 ? 23 : -18, { cell: 2.3, jit: 1, B: F.flat, [s > 0 ? 'skipS' : 'skipN']: true }); }
    for (let i = 0; i < 7; i++) { const z0 = -17 + i * 4.86, h = 4.8 + hash(i, s, 3) * 2.8; rockBox(s > 0 ? 22 : -25.6, s > 0 ? 25.6 : -22, -0.05, h, z0, z0 + 4.9, { cell: 1.45, jit: 0.8, [s > 0 ? 'skipE' : 'skipW']: true }); rockBox(s > 0 ? 25 : -30, s > 0 ? 30 : -25, h - 1, h + 3 + hash(i, s, 4) * 3, z0 - 1, z0 + 5.6, { cell: 2.3, jit: 1, B: F.flat, [s > 0 ? 'skipE' : 'skipW']: true }); }
  }
  for (let i = 0; i < 64; i++) { const a = i / 64 * 6.283 + r() * 0.05, e = 1.18 + (i % 3) * 0.16, x = clamp(Math.cos(a) * 33, -24, 24) * e, z = clamp(Math.sin(a) * 26, -17.4, 17.4) * e; tree(x, z, 7.4 + (e - 1.18) * 9 - r(), 1.15 + r() * 0.75, F, r() < 0.45 ? 1 : 0); }
  for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, d = 95 + r() * 70, h = 26 + r() * 34, w = 22 + r() * 16; F.flat.lathe(Math.cos(a) * d, Math.sin(a) * d, [[-1, w], [h * 0.45, w * 0.62], [h * 0.8, w * 0.26], [h, 0]], 7, 0x86aa96, { colors: [0x6da473, 0x86aa96, 0xe6f0ee] }); }

  // ---------- 坑、岩脊、高台、石階
  for (const b of [...by('pit'), ...by('pitarch')]) { const y0 = b.y - b.sy / 2; rockBox(b.x - b.sx / 2, b.x + b.sx / 2, y0, top(b) + hash(b.x, b.z, 1) * 0.5, b.z - b.sz / 2, b.z + b.sz / 2, { under: b.look === 'pitarch', jit: b.look === 'pitarch' ? 0.22 : 0.36, cell: 0.95 }); }
  for (const b of by('ridge')) { rockBox(b.x - b.sx / 2, b.x + b.sx / 2, 0.38, top(b), b.z - b.sz / 2, b.z + b.sz / 2, { cell: 0.95, jit: 0.3 }); for (let i = 0; i < 9; i++) { const x = b.x + (r() - 0.5) * (b.sx - 1), z = b.z + (r() - 0.5) * 0.5, s = 0.3 + r() * 0.3; Q.flat.lathe(x, z, [[top(b) - 0.45, s * 0.7], [top(b) - 0.2, s], [top(b) + s * 0.55, 0]], 6, C.leaf2, { colors: [C.leaf, C.leaf2] }); } }
  for (const b of by('high')) { const t = top(b); rockBox(b.x - b.sx / 2 + 0.02, b.x + b.sx / 2 - 0.02, 0.38, t - 0.16, b.z - b.sz / 2 + 0.02, b.z + b.sz / 2 - 0.02, { cell: 0.9, jit: 0.2, top: 0.05 }); Q.brick.box(b.x, t - 0.11, b.z, b.sx, 0.22, b.sz, C.trim, { under: true }); }
  for (const b of by('step')) Q.brick.box(b.x, b.y, b.z, b.sx, b.sy, b.sz, b.step % 2 ? C.trim : C.stone, { low: 0.8 });
  for (const b of by('ford')) for (let i = 0; i < 5; i++) { const w = b.sz / 5; Q.brick.box(b.x + (r() - 0.5) * 0.06, 0.1, b.z - b.sz / 2 + (i + 0.5) * w, b.sx, 0.2, w - 0.05, i % 2 ? C.stone : C.stone2, { low: 0.75 }); }
  for (const b of by('rubble')) { const n = 4, w = b.sz / n; for (let i = 0; i < n; i++) { const h = b.sy - (i === (b.flip ? 0 : n - 1) ? 0.12 : hash(i, b.x, 3) * 0.06); Q.brick.box(b.x, 0.4 + h / 2, b.z - b.sz / 2 + (i + 0.5) * w, b.sx - 0.02, h, w - 0.03, i % 2 ? C.stone : C.stone2, { low: 0.72, cap: C.moss }); } }

  // ---------- 外塔廢墟：八角基座、收腰塔身、裂開的塔冠與黯淡的水晶
  const gems = [];
  for (const c of layout.cylinders) {
    if (c.kind === 'plinth') { Q.brick.lathe(c.x, c.z, [[c.y0 - 0.05, c.r], [c.y1 - 0.1, c.r], [c.y1, c.r - 0.08], [c.y1, 0]], 8, C.stone, { colors: [C.stone2, C.trim, C.stone] }); continue; }
    if (c.kind === 'rock') { const s = c.r; Q.flat.lathe(c.x, c.z, [[-0.05, s * 0.95], [0.4, s], [0.78, s * 0.7], [1, 0]], 7, C.rock, { colors: [C.rock2, C.rock, C.moss] }); continue; }
    if (c.kind === 'tree') { tree(c.x, c.z, c.y0, 1.05 + hash(c.x, 1, c.z) * 0.25, Q, hash(c.z, 2, c.x) < 0.35 ? 1 : 0); continue; }
    const blue = c.x < 0, R = c.r, x = c.x, z = c.z, col = blue ? 0x3f8fd6 : 0xd6503f, y = 0.8;
    Q.brick.lathe(x, z, [[y, R], [y + 0.35, R], [y + 0.5, R * 0.86], [y + 2.9, R * 0.7], [y + 3.1, R * 0.9], [y + 3.35, R * 0.9]], 8, C.stone, { colors: [C.trim, C.trim, C.stone, C.trim, C.stone2] });
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * 6.283, h = [1.5, 1.7, 1.1, 0.5, 0.35, 0.8, 1.35, 1.6][(i + (blue ? 0 : 4)) % 8], q = R * 0.72; Q.brick.m = new THREE.Matrix4().makeRotationY(a).setPosition(x + Math.sin(a) * q, y + 3.35 + h / 2, z + Math.cos(a) * q); Q.brick.box(0, 0, 0, 0.6, h, 0.28, i % 2 ? C.stone : C.stone2, { cap: C.moss }); Q.brick.m = null; }
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 8 * 3; Q.flat.m = new THREE.Matrix4().makeRotationY(a).setPosition(x + Math.sin(a) * R * 0.79, y + 1.75, z + Math.cos(a) * R * 0.79); Q.flat.box(0, 0, 0, 0.5, 1.5 - k * 0.2, 0.05, col, { low: 0.7 }); Q.flat.box(0, 0.8 - k * 0.1, 0.01, 0.6, 0.1, 0.09, 0xe0bd62); Q.flat.m = null; }
    const gem = new THREE.Mesh(keep(new THREE.OctahedronGeometry(0.42)), keep(new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.55, roughness: 0.3, flatShading: true }))); gem.scale.y = 1.6; gem.position.set(x, y + 4.1, z); scene.add(gem); gems.push(gem);
  }
  // 坑裡的裝飾：貼著後牆的水晶
  for (const s of [-1, 1]) { const c1 = s < 0 ? 0xff8a3c : 0xa56bff, c2 = s < 0 ? 0xffc36a : 0xd2b0ff; for (let i = 0; i < 7; i++) { const x = -4.6 + i * 1.5 + (r() - 0.5) * 0.4, h = 0.8 + r() * 1.5, w = 0.16 + r() * 0.16; Q.flat.lathe(x, s * (14.72 - r() * 0.1), [[0, w * 0.7], [h * 0.7, w], [h, 0]], 5, c1, { colors: [c1, c2] }); } }
  // 花、碎石、睡蓮
  const free = (x, z) => !layout.boxes.some(b => b.look !== 'bank' && b.kind !== 'floor' && Math.abs(b.x - x) < b.sx / 2 + 0.2 && Math.abs(b.z - z) < b.sz / 2 + 0.2) && !layout.cylinders.some(c => Math.hypot(c.x - x, c.z - z) < c.r + 0.2);
  for (let i = 0; i < 260; i++) { const x = r() * 43 - 21.5, z = r() * 29 - 14.5; if (Math.abs(x) < 6.2 || Math.abs(z) < 3.6 || !free(x, z)) continue; if (i % 3) { const c = [0xffe25a, 0xffffff, 0xff9ac0, 0x9fc8ff][i % 4]; Q.flat.lathe(x, z, [[0.4, 0.012], [0.62, 0.012]], 3, C.leaf); Q.flat.lathe(x, z, [[0.6, 0], [0.64, 0.075], [0.69, 0]], 5, c); } else { const s = 0.06 + r() * 0.12; Q.flat.lathe(x, z, [[0.4, s], [0.4 + s * 0.7, s * 0.7], [0.4 + s, 0]], 5, r() < 0.5 ? C.rock : C.rock2); } }
  for (let i = 0; i < 26; i++) { const z = (r() * 2 - 1) * 9.2; if (Math.abs(z) < 3.2) continue; const d = r() < 0.5 ? -1 : 1, x = mid(z) + d * (H - 0.35 - r() * 0.7), s = 0.16 + r() * 0.14; if (!free(x, z)) continue; Q.flat.lathe(x, z, [[0.142, s], [0.16, 0]], 7, i % 3 ? 0x4fb05a : 0x7fd06a); if (i % 4 === 0) Q.flat.lathe(x, z, [[0.16, 0.03], [0.25, 0.09], [0.25, 0]], 6, 0xffb3d2); }
  // 可以打碎的青苔石塊
  const blocks = [], debris = [];
  for (const b of layout.boxes.filter(q => q.brk >= 0).sort((p, q) => p.brk - q.brk)) {
    const w = new Bucket(2.2), { sx, sy, sz } = b; w.box(0, 0, 0, sx - 0.06, sy, sz - 0.06, C.stone, { low: 0.72, cap: C.moss }); for (const i of [-1, 1]) for (const j of [-1, 1]) w.box(i * (sx / 2 - 0.09), 0, j * (sz / 2 - 0.09), 0.18, sy + 0.05, 0.18, C.trim, { low: 0.75 }); w.box(0, -0.1, 0, sx + 0.02, 0.16, sz + 0.02, C.stone2, { under: true });
    const m = w.mesh(M.brick); m.position.set(b.x, b.y, b.z); scene.add(m); blocks[b.brk] = m;
    const s = new Bucket(1); for (let i = 0; i < 12; i++) { const q = 0.08 + r() * 0.14; s.lathe((r() - 0.5) * 1.4, (r() - 0.5) * 1.4, [[0, q], [q * 0.7, q * 0.75], [q, 0]], 5, i % 3 ? C.stone : C.moss); } const d = s.mesh(M.flat); d.position.set(b.x, b.y - b.sy / 2, b.z); d.visible = false; scene.add(d); debris[b.brk] = d;
  }
  for (const [k, q] of Object.entries(Q)) if (q.p.length) scene.add(q.mesh(M[k]));
  { const m = F.flat.mesh(M.flat, false); m.receiveShadow = false; scene.add(m); }

  // ---------- 草叢：會隨風搖；鏡頭在裡面時變透明，才看得到外面
  const brushes = layout.brushes.map(b => {
    const w = [], c = [], col = new THREE.Color(), n = Math.round((b.x1 - b.x0) * (b.z1 - b.z0) * 62);
    for (let i = 0; i < n; i++) {
      const x = lerp(b.x0 + 0.05, b.x1 - 0.05, r()), z = lerp(b.z0 + 0.05, b.z1 - 0.05, r()), a = r() * 6.283, h = 1.15 + r() * 0.75, t = 0.075 + r() * 0.055, lx = Math.cos(a) * t, lz = Math.sin(a) * t, bx = (r() - 0.5) * 0.7, bz = (r() - 0.5) * 0.7; col.set([0x3f9d3c, 0x57b944, 0x2f8a45, 0x7ccc4f][i % 4]);
      const p = (k, s) => [x + lx * s * (1 - k * 0.55) + bx * k * k, b.y + h * k, z + lz * s * (1 - k * 0.55) + bz * k * k], tip = [x + bx, b.y + h, z + bz], q = [p(0, -1), p(0, 1), p(0.55, 1), p(0, -1), p(0.55, 1), p(0.55, -1), p(0.55, -1), p(0.55, 1), tip];
      for (const v of q) { w.push(...v); const s = 0.5 + 0.62 * (v[1] - b.y) / h; c.push(col.r * s, col.g * s, col.b * s); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(w, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(w.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
    const m = keep(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true })); m.onBeforeCompile = s => { s.uniforms.t = uni.t; s.vertexShader = 'uniform float t;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n float k=max(0.,position.y-${b.y.toFixed(2)}); transformed.x+=sin(t*1.7+position.x*1.3+position.z)*.07*k*k; transformed.z+=cos(t*1.3+position.x+position.z*1.7)*.05*k*k;`); };
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; mesh.receiveShadow = true; mesh.renderOrder = 2; scene.add(mesh); return { b, m };
  });

  // ---------- 植物：爆裂球果（橘紅）、蜜糖果實（綠金）
  const glow = keep(glowTex()), lit = (c, e = 0.6) => keep(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: e, roughness: 0.5, flatShading: true })), sprite = (c, s, o = 0.5) => { const q = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glow, color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending }))); q.scale.setScalar(s); return q; };
  const orange = lit(0xff5a1f, 0.75), honey = lit(0xffc52e, 0.7), bulb = keep(new THREE.IcosahedronGeometry(1, 1));
  const plants = layout.plants.map(p => {
    const root = new THREE.Group(), grow = new THREE.Group(), w = new Bucket(1); root.position.set(p.x, p.y, p.z); const cone = p.kind === 'cone';
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, L = cone ? 0.75 : 0.6, x = Math.sin(a), z = Math.cos(a), s = 0.13, q = [[-z * s + x * 0.12, 0.05, x * s + z * 0.12], [z * s + x * 0.12, 0.05, -x * s + z * 0.12], [x * L + z * 0.05, 0.3, z * L - x * 0.05], [x * L - z * 0.05, 0.3, z * L + x * 0.05]]; const k = cone ? (i % 2 ? 0x7d3a2a : 0xa04a2c) : (i % 2 ? 0x46b04a : 0x74cf55); w.quad(q, k); w.quad([...q].reverse(), k, [0.7, 0.7, 0.7, 0.7]); }
    const leaves = w.mesh(M.flat); root.add(leaves, grow);
    if (cone) { for (const [x, y, z, s] of [[0, 0.52, 0, 0.36], [0.3, 0.3, 0.12, 0.2], [-0.24, 0.32, 0.2, 0.22], [0.02, 0.3, -0.32, 0.2]]) { const m = new THREE.Mesh(bulb, orange); m.position.set(x, y, z); m.scale.set(s, s * 1.25, s); m.castShadow = true; grow.add(m); } const g = sprite(0xff7a2a, 2.3, 0.55); g.position.y = 0.55; grow.add(g); }
    else { const st = new Bucket(1); st.lathe(0, 0, [[0, 0.07], [0.75, 0.05]], 5, 0x3f8f3e); grow.add(st.mesh(M.flat)); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283, m = new THREE.Mesh(bulb, honey); m.position.set(Math.sin(a) * 0.24, 0.62 + (i % 2) * 0.2, Math.cos(a) * 0.24); m.scale.setScalar(0.15); m.castShadow = true; grow.add(m); } const g = sprite(0xd8ff6a, 1.7, 0.42); g.position.y = 0.7; grow.add(g); }
    scene.add(root); return { grow, k: 1, on: true, cone };
  });
  const balls = Array.from({ length: 6 }, () => { const g = new THREE.Group(), m = new THREE.Mesh(bulb, lit(0x7dff5a, 0.9)); m.scale.setScalar(0.17); g.add(m, sprite(0x9dff6a, 1.1, 0.6)); g.visible = false; scene.add(g); return g; });

  // ---------- 符文石：河中央，按 F 打出問號
  { const q = layout.rune, st = new Bucket(2.2); st.lathe(0, 0, [[0, 1.05], [0.15, 1.0], [0.18, 0.9], [0.18, 0]], 10, C.stone, { colors: [C.stone2, C.trim, 0x7f8d86] }); const m = st.mesh(M.brick); m.position.set(q.x, 0, q.z); scene.add(m); }
  const qTex = keep(markTex()), rune = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.6, 1.6)), keep(new THREE.MeshBasicMaterial({ map: keep(runeTex()), toneMapped: false, transparent: true, depthWrite: false }))); rune.rotation.set(-Math.PI / 2, 0, -Math.PI / 2); rune.position.set(layout.rune.x, 0.2, layout.rune.z); rune.renderOrder = 2; scene.add(rune);
  const marks = [];

  // ---------- 河道迅捷蟹：只是散步，不參加戰鬥
  const crab = new THREE.Group(), legs = []; {
    const b = new Bucket(1), sh = 0x3f8f8a, bl = 0xc98d58; b.lathe(0, 0, [[0.24, 0.2], [0.34, 0.4], [0.5, 0.42], [0.66, 0.24], [0.72, 0]], 8, sh, { colors: [bl, 0x357a78, sh, 0x6fc2ae] }); for (const s of [-1, 1]) { b.box(s * 0.13, 0.66, 0.3, 0.05, 0.24, 0.05, bl); b.box(s * 0.13, 0.82, 0.31, 0.13, 0.13, 0.13, 0xfdfbe8); b.box(s * 0.13, 0.82, 0.38, 0.06, 0.08, 0.02, 0x1d2321); b.box(s * 0.34, 0.33, 0.36, 0.17, 0.15, 0.24, bl); } for (let i = 0; i < 4; i++) b.lathe(Math.sin(i * 1.7) * 0.22, Math.cos(i * 1.7) * 0.2 - 0.04, [[0.58, 0.06], [0.76, 0]], 5, 0x9fe0c4);
    const body = b.mesh(M.flat); crab.add(body); crab.userData.body = body;
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const l = new Bucket(1); l.box(s * 0.2, 0.05, 0, 0.4, 0.075, 0.075, bl, { under: true }); l.box(s * 0.4, -0.14, 0, 0.07, 0.36, 0.07, 0xa66f40, { under: true }); const m = l.mesh(M.flat); m.position.set(s * 0.26, 0.32, -0.2 + i * 0.2); crab.add(m); legs.push({ m, s, p: i * 2.1 + (s > 0 ? 0 : Math.PI) }); }
    scene.add(crab); }
  const avoid = [...layout.plants.filter(p => p.kind === 'fruit'), ...layout.cylinders.filter(c => c.kind === 'rock')];
  const walk = { z: 5.5, dir: -1, rest: 0, gait: 0, hurry: 0, side: 1.6, x: 0, yaw: 0 };

  // 飄著的光點與花瓣
  const N = 90, dust = keep(new THREE.BufferGeometry()), dp = new Float32Array(N * 3), seed = Array.from({ length: N }, () => [r() * 44, r() * 4.5, r() * 30 - 15, r() * 6, 0.5 + r()]); dust.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const motes = new THREE.Points(dust, keep(new THREE.PointsMaterial({ color: 0xf6ffc2, size: 0.05, transparent: true, opacity: 0.7, depthWrite: false }))); motes.frustumCulled = false; scene.add(motes);

  let time = 0;
  return {
    scene, sun, sunDir: SUN, doors: [], debrisKind: 'stone', crab,
    setBroken(i, on) { if (blocks[i]) { blocks[i].visible = !on; debris[i].visible = !!on; } },
    setQuality(high) { const s = high ? 2048 : 1024; if (sun.shadow.mapSize.x !== s) { sun.shadow.mapSize.set(s, s); sun.shadow.map?.dispose(); sun.shadow.map = null; } dust.setDrawRange(0, high ? N : 30); },
    // 每一幀把規則裡的植物、補血球與玩家位置帶進來；me：自己所在的草叢
    sync(m, me, dt) {
      m.plants.forEach((p, i) => { const q = plants[i]; q.on = p.t <= 0; q.k = clamp(q.k + (q.on ? dt * 2.2 : -dt * 9), 0, 1); });
      balls.forEach((g, i) => { const b = m.balls[i]; g.visible = !!b; if (b) g.position.set(b.x, b.y + 0.42 + Math.sin(time * 4 + b.id) * 0.08, b.z); });
      for (const [i, q] of brushes.entries()) { const a = me === i ? 0.13 : 1; q.m.opacity += (a - q.m.opacity) * Math.min(1, dt * 9); q.m.depthWrite = q.m.opacity > 0.9; }
      let near = 99; for (const f of m.fighters) if (!f.dead) near = Math.min(near, Math.hypot(f.pos.x - crab.position.x, f.pos.z - crab.position.z)); if (near < 1.8 && walk.hurry <= 0) { walk.hurry = 1.2; walk.rest = 0; const f = m.fighters.find(q => Math.hypot(q.pos.x - crab.position.x, q.pos.z - crab.position.z) < 1.9); if (f) walk.dir = Math.sign(crab.position.z - f.pos.z) || 1; }
    },
    // 頭上跳出黃色問號
    ping(f) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: qTex, transparent: true, depthTest: false, toneMapped: false })); s.renderOrder = 20; scene.add(s); marks.push({ s, f, t: 0 }); },
    reset() { for (const q of marks.splice(0)) { scene.remove(q.s); q.s.material.dispose(); } for (const q of plants) q.k = 1; for (const b of balls) b.visible = false; for (const q of brushes) q.m.opacity = 1; },
    update(dt, world, camera) {
      time += dt; uni.t.value = time; if (camera) sky.position.copy(camera.position);
      gems.forEach((g, i) => { g.rotation.y = time * 0.5 + i; g.position.y = 4.9 + Math.sin(time * 1.4 + i * 2) * 0.07; }); rune.material.opacity = 0.72 + Math.sin(time * 2.2) * 0.22;
      for (const [i, q] of plants.entries()) { const e = q.k * q.k * (3 - 2 * q.k), s = e * (1 + Math.sin(time * 2.6 + i) * 0.045); q.grow.scale.setScalar(Math.max(0.001, s)); q.grow.visible = q.k > 0.01; }
      for (let i = marks.length - 1; i >= 0; i--) { const q = marks[i]; q.t += dt; const v = q.f.view || q.f.pos, p = Math.min(1, q.t / 0.18), k = 0.85 * (p < 1 ? p * 1.35 : 1 + 0.35 * Math.max(0, 1 - (q.t - 0.18) / 0.12)); q.s.position.set(v.x, v.y + q.f.h + 0.75 + Math.sin(q.t * 7) * 0.04, v.z); q.s.scale.setScalar(k); q.s.material.opacity = clamp((1.7 - q.t) / 0.3, 0, 1); if (q.t > 1.7) { scene.remove(q.s); q.s.material.dispose(); marks.splice(i, 1); } }
      const w = walk; w.hurry -= dt; if ((w.rest -= dt) < 0) { const v = w.hurry > 0 ? 2.6 : 0.75; w.z += w.dir * v * dt; w.gait += dt * v * 9; if (Math.abs(w.z) > 8.4) { w.z = clamp(w.z, -8.4, 8.4); w.dir *= -1; w.rest = 1.2 + r() * 2; w.side = (r() < 0.5 ? -1 : 1) * (1.5 + r() * 0.8); } else if (r() < dt * 0.12 && w.hurry <= 0) w.rest = 0.8 + r() * 2.2; }
      let tx = mid(w.z) + w.side; for (const o of avoid) if (Math.abs(o.z - w.z) < 1.5 && Math.abs(tx - o.x) < 1.05) tx = o.x - Math.sign(o.x - mid(o.z)) * 1.1; w.x += (tx - w.x) * Math.min(1, dt * 1.2); const moving = w.rest < 0 ? 1 : 0; crab.position.set(w.x, Math.abs(Math.sin(w.gait)) * 0.03 * moving, w.z); crab.rotation.y = Math.PI / 2 + Math.sin(time * 0.4) * 0.25; crab.userData.body.rotation.z = Math.sin(w.gait) * 0.06 * moving;
      for (const l of legs) { l.m.rotation.z = l.s * Math.max(0, Math.sin(w.gait + l.p)) * 0.4 * moving; l.m.rotation.y = Math.cos(w.gait + l.p) * 0.2 * moving; }
      for (let i = 0; i < N; i++) { const s = seed[i]; dp[i * 3] = (s[0] + time * 0.35 * s[4]) % 44 - 22; dp[i * 3 + 1] = 0.6 + s[1] + Math.sin(time * 0.7 + s[3]) * 0.35; dp[i * 3 + 2] = s[2] + Math.sin(time * 0.4 + s[3]) * 0.9; } dust.attributes.position.needsUpdate = true;
    },
    dispose() { scene.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); for (const o of own) o.dispose(); sun.shadow.map?.dispose(); sun.shadow.map = null; scene.clear(); },
  };
}
