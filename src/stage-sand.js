// Dust2（烈日沙城）：全部由程式產生，不需要模型檔。地形尺寸一律讀 layout-sand.json，這裡只負責外觀
import * as THREE from 'three';

const SUN = new THREE.Vector3(-0.46, 0.76, 0.46).normalize();
const HAZE = new THREE.Color(0xe9d9bb);
const FONT = '"Arial Black","Noto Sans TC","Microsoft JhengHei",sans-serif';
export const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const canvasTex = (w, h, draw, repeat) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
};
export const speck = (g, w, h, r, n, a, s = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.5 ? `rgba(70,45,20,${r() * a})` : `rgba(255,250,235,${r() * a})`; const q = 0.6 + r() * s; g.fillRect(r() * w, r() * h, q, q); } };

// ---------------------------------------------------------------- 貼圖：接近灰階，顏色由頂點色決定
const blocksTex = () => canvasTex(512, 512, (g, w, h) => {          // 砂岩磚：一張是 2.4 公尺見方、六層
  const r = rng(5), H = h / 6; g.fillStyle = '#b3a48c'; g.fillRect(0, 0, w, h);
  for (let j = 0; j < 6; j++) { const n = 4, off = j % 2 ? w / n / 2 : 0; for (let i = 0; i <= n; i++) { const v = 218 + r() * 34, x = i * w / n - off; g.fillStyle = `rgb(${v},${v - 3},${v - 9})`; for (const q of [x, x - w]) g.fillRect(q + 2, j * H + 2, w / n - 4, H - 4); g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x + 3, j * H + 3, w / n - 6, 3); g.fillStyle = 'rgba(80,50,20,.16)'; g.fillRect(x + 3, j * H + H - 7, w / n - 6, 4); } }
  speck(g, w, h, r, 2600, 0.12);
}, true);
const plasterTex = () => canvasTex(512, 512, (g, w, h) => {         // 灰泥牆：斑駁與幾處露磚
  const r = rng(17); g.fillStyle = '#f1ece2'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h, q = 30 + r() * 90, a = g.createRadialGradient(x, y, 0, x, y, q); a.addColorStop(0, `rgba(${r() < 0.5 ? '120,88,50' : '255,255,255'},.10)`); a.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = a; g.fillRect(0, 0, w, h); }
  for (const [x, y, n] of [[96, 130, 3], [350, 330, 4], [420, 70, 2]]) for (let j = 0; j < n; j++) for (let i = 0; i < n - (j % 2); i++) { g.fillStyle = `rgba(${150 + r() * 25},${112 + r() * 18},72,.75)`; g.fillRect(x + i * 30 + (j % 2) * 15, y + j * 15, 27, 12); }
  speck(g, w, h, r, 3000, 0.1);
}, true);
const woodTex = () => canvasTex(512, 512, (g, w, h) => {            // 直向木板：八片
  const r = rng(29), W = w / 8;
  for (let i = 0; i < 8; i++) { const v = 205 + r() * 44; g.fillStyle = `rgb(${v},${v - 6},${v - 14})`; g.fillRect(i * W, 0, W, h); for (let k = 0; k < 9; k++) { g.strokeStyle = `rgba(70,38,12,${0.08 + r() * 0.16})`; g.lineWidth = 1 + r() * 1.6; const x = i * W + 5 + r() * (W - 10); g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + r() * 8 - 4, h * 0.3, x + r() * 8 - 4, h * 0.7, x, h); g.stroke(); } g.fillStyle = 'rgba(40,20,6,.62)'; g.fillRect(i * W, 0, 3, h); }
}, true);
function groundTex(layout) {
  const K = 46, B = layout.bounds, W = 44 * K, H = 30 * K, r = rng(41), X = x => (x - B.minX) * K, Z = z => (z - B.minZ) * K;
  return canvasTex(W, H, g => {
    g.fillStyle = '#dcc191'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) { const x = r() * W, y = r() * H, q = 60 + r() * 200, a = g.createRadialGradient(x, y, 0, x, y, q); a.addColorStop(0, r() < 0.5 ? 'rgba(160,118,66,.13)' : 'rgba(255,240,205,.16)'); a.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = a; g.fillRect(x - q, y - q, q * 2, q * 2); }
    // 中路與拱門下的舊石板，邊緣被沙蓋住
    const slab = (x0, x1, z0, z1, s) => { for (let x = x0; x < x1; x += s) for (let z = z0; z < z1; z += s) { const e = Math.min(x - x0, x1 - x, z - z0, z1 - z) / s; if (r() < (e < 1.1 ? 0.5 : 0.08)) continue; const v = 188 + r() * 26; g.fillStyle = `rgba(${v + 10},${v - 12},${v - 52},.85)`; g.fillRect(X(x) + 2, Z(z) + 2, s * K - 4, s * K - 4); g.fillStyle = 'rgba(90,60,28,.25)'; g.fillRect(X(x) + 2, Z(z) + s * K - 5, s * K - 4, 3); } };
    slab(-9.6, 9.6, 5.1, 9.9, 0.8); slab(-3.2, 3.2, 12.3, 14.7, 0.8);
    g.strokeStyle = 'rgba(120,84,42,.16)'; g.lineWidth = 9;       // 車轍
    for (const o of [-0.7, 0.7]) { g.beginPath(); g.moveTo(X(-21), Z(3 + o)); g.bezierCurveTo(X(-14), Z(2 + o), X(-12), Z(8 + o), X(-4), Z(7.5 + o)); g.moveTo(X(21), Z(1 + o)); g.bezierCurveTo(X(15), Z(2 + o), X(12), Z(8 + o), X(4), Z(7.5 + o)); g.stroke(); }
    for (const b of [...layout.boxes.filter(q => q.kind !== 'floor' && q.y - q.sy / 2 < 0.1), ...layout.cylinders.map(c => ({ x: c.x, z: c.z, sx: c.r * 2, sz: c.r * 2 }))]) for (let i = 3; i > 0; i--) { g.fillStyle = 'rgba(96,62,26,.10)'; g.fillRect(X(b.x - b.sx / 2) - i * 6, Z(b.z - b.sz / 2) - i * 6, b.sx * K + i * 12, b.sz * K + i * 12); }   // 牆腳壓暗
    speck(g, W, H, r, 16000, 0.2, 3);
  });
}
const siteTex = () => canvasTex(1100, 1000, (g, w, h) => {          // A 點平台（11×10 公尺）：石板與紅色包點框線
  const K = 100, r = rng(61), X = x => (x - 2) * K, Z = z => (z + 15) * K; g.fillStyle = '#a98f66'; g.fillRect(0, 0, w, h);
  for (let j = 0; j < 10; j++) for (let i = -1; i < 11; i++) { const v = 208 + r() * 26, x = i * K + (j % 2) * 50; g.fillStyle = `rgb(${v},${v - 26},${v - 68})`; g.fillRect(x + 2, j * K + 2, K - 4, K - 4); }
  speck(g, w, h, r, 7000, 0.18, 3);
  g.save(); g.strokeStyle = '#c3221c'; g.lineWidth = 17; g.strokeRect(X(6), Z(-12.2), 4.6 * K, 3.6 * K); g.lineWidth = 5; g.strokeRect(X(6) + 24, Z(-12.2) + 24, 4.6 * K - 48, 3.6 * K - 48);
  g.translate(X(8.3), Z(-10.4)); g.rotate(Math.PI / 2); g.fillStyle = '#c3221c'; g.font = `900 210px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('A', 0, 8); g.restore();
  g.fillStyle = 'rgba(205,176,126,.6)'; for (let i = 0; i < 420; i++) g.fillRect(X(5.8) + r() * 5 * K, Z(-12.4) + r() * 4 * K, 2 + r() * 9, 2 + r() * 4);   // 漆面磨損
});
// 大白鵝：側面剪影，像用噴漆模板噴上去的
const gooseTex = () => canvasTex(512, 640, (g, w, h) => {
  const r = rng(77); g.clearRect(0, 0, w, h); g.fillStyle = '#fbf8ef'; g.beginPath();
  g.moveTo(78, 452); g.bezierCurveTo(40, 420, 30, 392, 22, 372); g.bezierCurveTo(70, 384, 108, 372, 150, 350); g.bezierCurveTo(196, 326, 244, 322, 282, 330); g.bezierCurveTo(300, 296, 296, 246, 292, 196); g.bezierCurveTo(288, 132, 308, 78, 366, 72); g.bezierCurveTo(402, 70, 422, 92, 430, 112); g.lineTo(492, 134); g.lineTo(430, 146); g.bezierCurveTo(414, 164, 380, 164, 366, 176); g.bezierCurveTo(350, 214, 372, 270, 388, 330); g.bezierCurveTo(410, 420, 356, 512, 236, 516); g.bezierCurveTo(166, 518, 110, 492, 78, 452); g.fill();
  g.lineWidth = 15; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#fbf8ef'; for (const x of [212, 272]) { g.beginPath(); g.moveTo(x, 508); g.lineTo(x + 4, 584); g.lineTo(x + 44, 588); g.moveTo(x + 4, 584); g.lineTo(x - 18, 592); g.stroke(); }
  g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(388, 108, 9, 0, 7); g.fill(); g.lineWidth = 9; g.beginPath(); g.moveTo(140, 420); g.bezierCurveTo(190, 470, 262, 470, 306, 404); g.stroke();
  for (let i = 0; i < 700; i++) { g.globalAlpha = r() * 0.5; g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 2); }
});

// ---------------------------------------------------------------- 合併幾何：同材質的面全部收進同一個桶
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color();
export class Bucket {
  constructor(scale) { this.k = 1 / scale; this.p = []; this.n = []; this.u = []; this.c = []; this.m = null; }
  // 四個角（逆時針）；low 是下緣兩點的明暗，用來做牆腳陰影
  quad(q, color, shade = [1, 1, 1, 1], turn = false) {
    _n.subVectors(_a.set(...q[1]), _b.set(...q[0])).cross(_v.set(...q[2]).sub(_b)).normalize();
    const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z), k = this.k; _c.set(color); const { r, g, b } = _c;
    if (this.m) _n.transformDirection(this.m); const N = [_n.x, _n.y, _n.z];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [x, y, z] = q[i]; _v.set(x, y, z); if (this.m) _v.applyMatrix4(this.m);
      this.p.push(_v.x, _v.y, _v.z); this.n.push(...N); const s = shade[i]; this.c.push(r * s, g * s, b * s);
      const [u, v] = ay > ax && ay > az ? [x, -z] : ax > az ? [z, y] : [x, y]; this.u.push((turn ? v : u) * k, (turn ? u : v) * k);
    }
  }
  box(x, y, z, sx, sy, sz, color, o = {}) {
    const a = x - sx / 2, b = x + sx / 2, c = y - sy / 2, d = y + sy / 2, e = z - sz / 2, f = z + sz / 2, l = o.low ?? 1, t = o.top ?? 1, S = [l, l, t, t], T = o.turn;
    this.quad([[a, c, f], [b, c, f], [b, d, f], [a, d, f]], color, S, T); this.quad([[b, c, e], [a, c, e], [a, d, e], [b, d, e]], color, S, T);
    this.quad([[b, c, f], [b, c, e], [b, d, e], [b, d, f]], color, S, T); this.quad([[a, c, e], [a, c, f], [a, d, f], [a, d, e]], color, S, T);
    this.quad([[a, d, f], [b, d, f], [b, d, e], [a, d, e]], o.cap ?? color, [t, t, t, t], T); if (o.under) this.quad([[a, c, e], [b, c, e], [b, c, f], [a, c, f]], color, [l, l, l, l], T);
  }
  // 圓柱／圓錐／圓頂：一圈圈半徑
  lathe(x, z, rings, n, color, o = {}) {
    for (let j = 1; j < rings.length; j++) for (let i = 0; i < n; i++) {
      const [y0, r0, dx0 = 0, dz0 = 0] = rings[j - 1], [y1, r1, dx1 = 0, dz1 = 0] = rings[j], p = (y, r, k, dx, dz) => { const a = k / n * Math.PI * 2; return [x + dx + Math.sin(a) * r, y, z + dz + Math.cos(a) * r]; };
      const q = [p(y0, r0, i, dx0, dz0), p(y0, r0, i + 1, dx0, dz0), p(y1, r1, i + 1, dx1, dz1), p(y1, r1, i, dx1, dz1)];
      if (r1 < 1e-4) { q[2] = q[3]; this.tri(q[0], q[1], q[2], o.colors?.[j - 1] ?? color); } else if (r0 < 1e-4) this.tri(q[0], q[2], q[3], o.colors?.[j - 1] ?? color); else this.quad(q, o.colors?.[j - 1] ?? color);
    }
  }
  tri(a, b, c, color) { this.quad([a, b, c, c], color); this.p.length -= 9; this.n.length -= 9; this.c.length -= 9; this.u.length -= 6; }
  mesh(mat, cast = true) {
    const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; return m;
  }
}

export function createSandStage(layout) {
  const scene = new THREE.Scene(), own = [], keep = o => { own.push(o); return o; }, r = rng(97); scene.fog = new THREE.Fog(HAZE, 55, 260);
  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0xc9a878, 1.75), sun = new THREE.DirectionalLight(0xfff0d2, 3.5), fill = new THREE.DirectionalLight(0xbcd6ff, 0.55);
  sun.position.copy(SUN).multiplyScalar(60); fill.position.set(30, 16, -24); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 25, bottom: -25, near: 8, far: 115 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0007; sun.shadow.normalBias = 0.05;
  scene.add(hemi, sun, sun.target, fill);

  // 天空：淺藍、幾朵薄雲，地平線泛黃
  const uni = { t: { value: 0 }, sun: { value: SUN }, haze: { value: HAZE } };
  const skyMat = keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: uni,
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 sun, haze; uniform float t;
      float h(vec2 p){ p=fract(p*vec2(.1031,.103)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*43.); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec3 q=normalize(d); float y=clamp(q.y,0.,1.); vec3 c=mix(haze, vec3(.50,.76,.95), smoothstep(0.,.22,y)); c=mix(c, vec3(.20,.50,.86), smoothstep(.15,.95,y));
        vec2 p=q.xz/(y+.18)*vec2(1.1,2.)+vec2(t*.008,0.); float f=.55*n(p*1.3)+.3*n(p*2.9+4.)+.15*n(p*6.1+9.); c=mix(c, vec3(1.,.985,.95), smoothstep(.56,.80,f)*smoothstep(.04,.2,y)*.75);
        float s=max(dot(q,sun),0.); c+=vec3(1.,.86,.6)*(pow(s,9.)*.16+pow(s,900.)*3.); gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
 }` }));
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(600, 24, 16)), skyMat); sky.renderOrder = -10; scene.add(sky);

  const std = (map, o) => keep(new THREE.MeshStandardMaterial({ map: map && keep(map), vertexColors: true, roughness: 0.94, metalness: 0, ...o }));
  const M = { block: std(blocksTex()), plaster: std(plasterTex()), wood: std(woodTex(), { roughness: 0.82 }), flat: std(null, { flatShading: true }), metal: std(null, { roughness: 0.55, metalness: 0.45 }) };
  const Q = { block: new Bucket(2.4), plaster: new Bucket(4), wood: new Bucket(1.2), flat: new Bucket(1), metal: new Bucket(1) }, F = { block: new Bucket(2.4), plaster: new Bucket(4), flat: new Bucket(1) };   // F：場外遠景，不投影
  const C = { wall: 0xe2be86, wall2: 0xd6ab70, light: 0xf0d6a6, trim: 0xc79a62, dark: 0x9c7446, stone: 0xb9b2a2, door: 0x9a6334, door2: 0x86522a, iron: 0x3f3a36, teal: 0x4f9a94, blue: 0x5d8fb5, hole: 0x3b2a1c };
  const by = look => layout.boxes.filter(b => b.look === look), top = b => b.vis ?? b.y + b.sy / 2;

  // 牆面小物件：dir 是牆面朝向（0:+z 1:+x 2:-z 3:-x），p 是牆面上的點
  const face = (dir, x, y, z, fn, B = Q) => { const m = new THREE.Matrix4().makeRotationY(dir * Math.PI / 2).setPosition(x, y, z); for (const k of Object.values(B)) k.m = m; fn(B); for (const k of Object.values(B)) k.m = null; };
  const windowAt = (dir, x, y, z, w, h, color, B = Q) => face(dir, x, y, z, b => {
    b.flat.box(0, 0, 0.01, w, h, 0.06, C.hole); b.block.box(0, -h / 2 - 0.09, 0.08, w + 0.4, 0.16, 0.26, C.light); b.block.box(0, h / 2 + 0.1, 0.06, w + 0.34, 0.2, 0.2, C.trim);
    for (const s of [-1, 1]) b.block.box(s * (w / 2 + 0.08), 0, 0.05, 0.16, h, 0.16, C.trim);
    if (color) { (b.wood || b.flat).box(-w / 4, 0, 0.05, w / 2 - 0.03, h - 0.04, 0.06, color); if (r() < 0.6) (b.wood || b.flat).box(w / 4, 0, 0.05, w / 2 - 0.03, h - 0.04, 0.06, color); } else for (let i = 1; i < 4; i++) b.flat.box(-w / 2 + i * w / 4, 0, 0.06, 0.05, h, 0.05, C.iron);
  }, B);
  const awning = (dir, x, y, z, w, d, c1, c2) => face(dir, x, y, z, b => { const n = Math.round(w / 0.45), s = w / n; for (let i = 0; i < n; i++) { const a = -w / 2 + i * s, c = i % 2 ? c1 : c2, q = [[a, -0.55, d], [a + s, -0.55, d], [a + s, 0, 0], [a, 0, 0]]; b.flat.quad(q, c); b.flat.quad([q[1], q[0], q[3], q[2]], c, [0.7, 0.7, 0.7, 0.7]); b.flat.quad([[a, -0.78, d], [a + s, -0.78, d], [a + s, -0.55, d], [a, -0.55, d]], c); } for (const q of [-1, 1]) b.wood.box(q * (w / 2 - 0.05), -0.3, d / 2, 0.06, 0.06, d, C.door); });
  // 牆頂：壓條加城垛
  const cap = (x, y, z, sx, sz, B = Q, merlon = true) => { B.block.box(x, y + 0.1, z, sx + 0.2, 0.2, sz + 0.2, C.light, { under: true }); if (!merlon) return; const al = sx > sz, L = al ? sx : sz, n = Math.max(1, Math.round(L / 1.3)); for (let i = 0; i < n; i++) { const o = (i + 0.5) / n * L - L / 2; B.block.box(x + (al ? o : 0), y + 0.45, z + (al ? 0 : o), al ? 0.68 : sx + 0.02, 0.5, al ? sz + 0.02 : 0.68, C.wall); } };

  // ---------- 地面
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(44, 30)), keep(new THREE.MeshStandardMaterial({ map: keep(groundTex(layout)), roughness: 1 }))); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const desert = new THREE.Mesh(keep(new THREE.CircleGeometry(420, 48)), keep(new THREE.MeshLambertMaterial({ color: 0xdcbf8a }))); desert.rotation.x = -Math.PI / 2; desert.position.y = -0.06; scene.add(desert);

  // ---------- 外牆：高低不一的砂岩牆，牆後露出屋舍、圓頂與高塔
  const OUT = [[0, 1, 0, 44], [2, 1, 0, 44], [1, 0, 1, 30], [3, 0, 1, 30]];
  for (const [dir, ax, , L] of OUT) {
    const n = L / (L > 40 ? 11 : 7.5), s = L / n;
    for (let i = 0; i < n; i++) {
      const o = (i + 0.5) * s - L / 2, h = 5.6 + ((i * 7 + dir * 3) % 4) * 0.55, pl = (i + dir) % 2 === 0, x = ax ? o : dir === 1 ? -22.45 : 22.45, z = ax ? (dir === 0 ? -15.45 : 15.45) : o, sx = ax ? s : 0.9, sz = ax ? 0.9 : s;
      Q[pl ? 'plaster' : 'block'].box(x, h / 2, z, sx, h, sz, pl ? C.light : C.wall, { low: 0.86 }); cap(x, h, z, sx, sz, Q, !pl);
      const f = ax ? [x, dir === 0 ? -15 : 15] : [dir === 1 ? -22 : 22, z], fx = f[0], fz = f[1], nx = Math.round(Math.sin(dir * Math.PI / 2)), nz = Math.round(Math.cos(dir * Math.PI / 2));
      Q.block.box(fx + nx * 0.04, 0.35, fz + nz * 0.04, ax ? s : 0.14, 0.7, ax ? 0.14 : s, C.trim, { low: 0.8 });
      if (pl) for (const q of [-s / 4, s / 4]) windowAt(dir, fx + (ax ? q : 0), 3.7, fz + (ax ? 0 : q), 1, 1.35, r() < 0.7 ? (r() < 0.5 ? C.teal : C.blue) : 0);
      else Q.block.box(fx + nx * 0.03, 4.3, fz + nz * 0.03, ax ? s : 0.12, 0.22, ax ? 0.12 : s, C.light, { under: true });
    }
  }
  awning(0, -11, 3.35, -15, 3.6, 1.1, 0xc8553a, 0xf0dfba); awning(2, 11, 3.3, 15, 4.2, 1.2, 0x3f8c88, 0xf0dfba); awning(3, 22, 3.3, 5, 3.6, 1.1, 0xc8553a, 0xf0dfba); awning(1, -22, 3.4, -6, 3.6, 1.1, 0x3f8c88, 0xf0dfba);
  for (let i = 0; i < 46; i++) {      // 場外屋舍
    const a = i / 46 * Math.PI * 2 + r() * 0.1, d = 1 + r() * 0.9, x = Math.sin(a) * (27 + d * 9), z = Math.cos(a) * (20 + d * 9), w = 4 + r() * 5, h = 5 + r() * 6.5, q = 4 + r() * 5, B = r() < 0.5 ? F.plaster : F.block; if (Math.abs(x) < 23.2 + w / 2 && Math.abs(z) < 16.2 + q / 2) continue;
    B.box(x, h / 2, z, w, h, q, [C.wall, C.light, C.wall2][i % 3], { low: 0.85 }); F.block.box(x, h + 0.12, z, w + 0.3, 0.24, q + 0.3, C.light);
    if (i % 5 === 0) { const R = Math.min(w, q) * 0.42; F.flat.lathe(x, z, [[h, R], [h + 0.5, R], [h + 0.5 + R * 0.55, R * 0.9], [h + 0.5 + R * 0.95, R * 0.55], [h + 0.5 + R * 1.2, 0]], 12, i % 2 ? 0x5a9d98 : 0xe9cf9d); F.flat.lathe(x, z, [[h + 0.5 + R * 1.15, 0.06], [h + 1.3 + R * 1.2, 0.02]], 5, C.dark); }
  }
  for (const [x, z, h] of [[-30, -25, 21], [33, 22, 18]]) { F.block.lathe(x, z, [[0, 1.7], [h * 0.72, 1.35], [h * 0.72, 1.9], [h * 0.77, 1.9], [h * 0.77, 1.1], [h * 0.93, 1.0]], 10, C.light); F.flat.lathe(x, z, [[h * 0.93, 1.25], [h * 0.98, 0.9], [h * 1.1, 0]], 10, 0x5a9d98); }
  { const n = 64, ring = [[95, 0], [135, 9], [190, 17], [260, 0]], hh = Array.from({ length: n }, () => 0.35 + r() * 0.9), P = (i, j) => { const a = i / n * Math.PI * 2, k = hh[(i + j * 7) % n]; return [Math.sin(a) * ring[j][0], ring[j][1] * k - 1, Math.cos(a) * ring[j][0]]; };   // 遠方沙丘
    for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) F.flat.quad([P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j)].reverse(), j === 0 ? 0xe0c08a : j === 1 ? 0xd2ab72 : 0xc99f66); }

  // ---------- 屋舍（A 小道後方）與大白鵝塗鴉
  for (const b of by('house')) {
    const h = top(b), x0 = b.x - b.sx / 2, zs = b.z + b.sz / 2, zn = b.z - b.sz / 2;
    Q.plaster.box(b.x, h / 2, b.z, b.sx, h, b.sz, C.light, { low: 0.88 }); cap(b.x, h, b.z, b.sx, b.sz);
    for (const [z, s] of [[zs, 1], [zn, -1]]) { Q.block.box(b.x, 0.4, z + s * 0.03, b.sx, 0.8, 0.12, C.trim, { low: 0.8 }); for (let x = x0 + 0.25; x < x0 + b.sx; x += b.sx / 4 - 0.12) Q.block.box(x, h / 2, z + s * 0.03, 0.5, h, 0.12, C.wall, { low: 0.85 }); }
    Q.block.box(x0 - 0.03, 0.4, b.z, 0.12, 0.8, b.sz, C.trim, { low: 0.8 });
    for (const x of [-12.6, -9]) windowAt(0, x, 2.6, zs, 1, 1.4, C.teal); windowAt(0, -4.6, 3.9, zs, 0.9, 1.1, C.blue); windowAt(0, -0.4, 3.9, zs, 0.9, 1.1, C.blue);
    for (const x of [-12, -7.6]) windowAt(2, x, 3, zn, 1, 1.4, C.blue); windowAt(3, x0, 3, b.z, 1, 1.4, 0); awning(3, x0, 3, b.z, 2.6, 0.9, 0xc8553a, 0xf0dfba);
    // 封住的木門
    face(0, -10.8, 0, zs, q => { q.wood.box(0, 1.1, 0.02, 1.3, 2.2, 0.1, C.door2); q.block.box(0, 2.32, 0.05, 1.8, 0.26, 0.2, C.trim); for (const s of [-1, 1]) q.block.box(s * 0.76, 1.1, 0.05, 0.22, 2.2, 0.18, C.trim); });
    const goose = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.24, 2.8)), keep(new THREE.MeshStandardMaterial({ map: keep(gooseTex()), transparent: true, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.28, polygonOffset: true, polygonOffsetFactor: -2 }))); goose.rotation.y = Math.PI / 2; goose.position.set(b.x + b.sx / 2 + 0.012, 3.2, b.z); goose.receiveShadow = true; scene.add(goose);
  }

  // ---------- 中門隔牆、門楣、雙開木門
  for (const b of by('gatewall')) { const h = top(b); Q.block.box(b.x, h / 2, b.z, b.sx, h, b.sz, C.wall, { low: 0.86 }); }
  for (const b of by('lintel')) {
    const h = top(b), y0 = b.y - b.sy / 2; Q.block.box(b.x, (h + y0) / 2, b.z, b.sx, h - y0, b.sz, C.wall, { under: true });
    const L = b.sz, zc = b.z, n = 7, R = Math.min(0.75, L / 3); if (b.z > 11) for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI / 2, w = R * (1 - Math.cos(a)), d = R * (1 - Math.sin(i / n * Math.PI / 2)); Q.block.box(b.x, y0 - d / 2, zc + s * (L - w) / 2, b.sx, d, w, C.wall, { under: true }); }   // 拱門圓角
    Q.block.box(b.x, y0 + 0.14, zc, b.sx + 0.16, 0.28, L + 0.5, C.light, { under: true });
  }
  cap(0, 5.4, 6.2, 0.9, 17.6);
  Q.block.box(0, 0.35, 1.35, 1.04, 0.7, 7.9, C.trim, { low: 0.8 }); Q.block.box(0, 0.35, 10.9, 1.04, 0.7, 2.4, C.trim, { low: 0.8 });
  for (const z of [5.3, 9.7]) Q.block.box(0, 1.6, z + (z < 7 ? -0.16 : 0.16), 1.12, 3.2, 0.34, C.light, { low: 0.85 });
  for (const g of layout.boxes.filter(b => b.kind === 'gate')) {
    const h = g.sy, s = g.leaf ? 1 : -1, inner = g.z - s * g.sz / 2, n = 5, w = g.sz / n; for (let i = 0; i < n; i++) Q.wood.box(0, h / 2 - 0.02, g.z - g.sz / 2 + (i + 0.5) * w, g.sx - (i % 2 ? 0.03 : 0), h - 0.04, w - 0.015, i % 2 ? C.door : C.door2, { low: 0.8, under: true });
    for (const y of [0.45, 1.65, 2.8]) { Q.metal.box(0, y, g.z, g.sx + 0.05, 0.15, g.sz - 0.04, C.iron, { under: true }); for (let i = 0; i < 5; i++) Q.metal.box(0, y, g.z - g.sz / 2 + (i + 0.5) * w, g.sx + 0.09, 0.06, 0.06, 0x8b8078); }
    Q.metal.box(0, 1.3, inner + s * 0.24, g.sx + 0.16, 0.36, 0.06, 0xb08a4a); Q.wood.box(0, h / 2, inner + s * 0.05, g.sx + 0.03, h - 0.06, 0.1, C.door2, { low: 0.8 });
  }

  // ---------- A 點平台、斜坡、小道
  const site = by('site')[0], st = top(site); Q.block.box(site.x, st / 2, site.z, site.sx, st, site.sz, C.wall2, { low: 0.84 });
  const sitePlane = new THREE.Mesh(keep(new THREE.PlaneGeometry(site.sx, site.sz)), keep(new THREE.MeshStandardMaterial({ map: keep(siteTex()), roughness: 0.95 }))); sitePlane.rotation.x = -Math.PI / 2; sitePlane.position.set(site.x, st + 0.004, site.z); sitePlane.receiveShadow = true; scene.add(sitePlane);
  Q.block.box(site.x, st - 0.1, site.z + site.sz / 2 + 0.03, site.sx, 0.2, 0.1, C.light, { under: true }); Q.block.box(site.x + site.sx / 2 + 0.03, st - 0.1, -7.5, 0.1, 0.2, 5, C.light, { under: true });
  for (const dir of [1, -1]) {      // 碰撞是細階梯，外觀做成平滑斜面
    const s = by('step').filter(b => Math.sign(b.x - 7.5) === -dir), e = dir > 0 ? [Math.min(...s.map(b => b.x - b.sx / 2)), 2] : [Math.max(...s.map(b => b.x + b.sx / 2)), 13], z0 = s[0].z - s[0].sz / 2, z1 = s[0].z + s[0].sz / 2, [a, b] = e, h = 1.5, q = [[a, 0.01, z1], [b, h, z1], [b, h, z0], [a, 0.01, z0]];
    Q.block.quad(dir > 0 ? q : q.reverse(), C.light); for (const [z, k] of [[z1, dir], [z0, -dir]]) { const t = [[a, 0, z], [b, 0, z], [b, h, z]]; Q.block.tri(...(k > 0 ? t : t.reverse()), C.wall2); }
    if (dir < 0) for (const z of [z0 + 0.06, z1 - 0.06]) { const w = 0.07, y = 0.09, c = C.trim, t = (x, yy, zz) => [x, yy, zz]; Q.block.quad([t(a, y, z - w), t(a, y, z + w), t(b, h + y, z + w), t(b, h + y, z - w)], c); Q.block.quad([t(b, h, z + w), t(b, h + y, z + w), t(a, y, z + w), t(a, 0, z + w)], c); Q.block.quad([t(a, 0, z - w), t(a, y, z - w), t(b, h + y, z - w), t(b, h, z - w)], c); }
  }
  for (const b of by('cat')) { const h = top(b); Q.block.box(b.x, h / 2, b.z, b.sx, h, b.sz, C.wall, { low: 0.82, cap: C.light }); Q.block.box(b.x, h - 0.1, b.z + b.sz / 2 + 0.03, b.sx, 0.2, 0.1, C.light, { under: true }); Q.block.box(b.x - b.sx / 2 - 0.03, h - 0.1, b.z, 0.1, 0.2, b.sz, C.light, { under: true }); for (let x = b.x - b.sx / 2 + 0.9; x < 6.4; x += 2.3) Q.block.box(x, h / 2, b.z + b.sz / 2 + 0.05, 0.42, h, 0.12, C.wall2, { low: 0.82 }); }
  for (const b of layout.boxes.filter(q => q.kind === 'stair')) Q.block.box(b.x, b.y, b.z, b.sx, b.sy, b.sz, C.light);
  for (const b of layout.boxes.filter(q => q.kind === 'low')) { const h = b.sy, y = b.y - h / 2; Q.block.box(b.x, y + (h - 0.12) / 2, b.z, b.sx, h - 0.12, b.sz, C.wall2, { low: 0.82 }); Q.block.box(b.x, y + h - 0.06, b.z, b.sx + 0.08, 0.12, b.sz + 0.08, C.light, { under: true }); }
  for (const b of by('ruin')) { const al = b.sx > b.sz, L = al ? b.sx : b.sz, n = Math.round(L / 0.6); for (let i = 0; i < n; i++) { const o = (i + 0.5) / n * L - L / 2, h = 2.18 + r() * 0.34, w = L / n + 0.001; Q.block.box(b.x + (al ? o : 0), h / 2, b.z + (al ? 0 : o), al ? w : b.sx, h, al ? b.sz : w, i % 2 ? C.wall : C.wall2, { low: 0.82, cap: C.light }); } Q.block.box(b.x, 0.22, b.z, b.sx + 0.14, 0.44, b.sz + 0.14, C.trim, { low: 0.8 }); }

  // ---------- 掩體：灰色厚重石箱、墨綠 Xbox 貨箱、亮色輕木箱
  for (const b of by('crate')) {
    const { x, z, sx, sy, sz } = b, y = b.y - sy / 2, t = 0.13; Q.block.box(x, b.y, z, sx - 0.08, sy - 0.04, sz - 0.08, 0xa7a198, { low: 0.78, top: 0.98 });
    for (const yy of [y + t / 2, y + sy - t / 2]) Q.flat.box(x, yy, z, sx, t, sz, 0x8d877d, { under: true }); for (const i of [-1, 1]) for (const j of [-1, 1]) Q.flat.box(x + i * (sx - t) / 2, b.y, z + j * (sz - t) / 2, t, sy, t, 0x8d877d);
    Q.metal.box(x, b.y, z, sx + 0.02, 0.1, sz + 0.02, C.iron, { under: true });
  }
  for (const b of by('xbox')) {
    const { x, z, sx, sy, sz } = b, c = 0x55663f, d = 0x3d4b2e, t = 0.12; Q.metal.box(x, sy / 2, z, sx - 0.08, sy - 0.03, sz - 0.08, c, { low: 0.75 });
    for (const y of [t / 2, sy - t / 2]) Q.metal.box(x, y, z, sx, t, sz, d, { under: true }); for (const i of [-1, 1]) for (const j of [-1, 1]) Q.metal.box(x + i * (sx - t) / 2, sy / 2, z + j * (sz - t) / 2, t, sy, t, d);
    for (let k = 0; k < 4; k++) face(k, x + Math.sin(k * Math.PI / 2) * (sx / 2 - 0.03), sy / 2, z + Math.cos(k * Math.PI / 2) * (sz / 2 - 0.03), q => { const base = q.metal.m, L = Math.hypot(sx - 0.3, sy - 0.26), an = Math.atan2(sy - 0.26, sx - 0.3); for (const s of [-1, 1]) { q.metal.m = base.clone().multiply(new THREE.Matrix4().makeRotationZ(s * an)); q.metal.box(0, 0, 0.012, L, 0.13, 0.03, 0xd9dcc4); } q.metal.m = base; });
  }
  const crates = [], debris = [];
  for (const b of layout.boxes.filter(q => q.brk >= 0).sort((p, q) => p.brk - q.brk)) {
    const w = new Bucket(1.2), { sx, sy, sz } = b, y0 = -sy / 2, c = 0xf6c873, d = 0xd99a42, t = 0.13; w.box(0, 0, 0, sx - 0.07, sy - 0.03, sz - 0.07, c, { low: 0.85 });
    for (const y of [y0 + t / 2, -y0 - t / 2]) w.box(0, y, 0, sx, t, sz, d, { under: true, turn: true }); for (const i of [-1, 1]) for (const j of [-1, 1]) w.box(i * (sx - t) / 2, 0, j * (sz - t) / 2, t, sy, t, d);
    for (let k = 0; k < 4; k++) { w.m = new THREE.Matrix4().makeRotationY(k * Math.PI / 2).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 4)); w.box(0, 0, sx / 2 - 0.02, (sx - 0.26) * 1.41, 0.13, 0.03, d, { turn: true }); } w.m = null;
    const m = w.mesh(M.wood); m.position.set(b.x, b.y, b.z); scene.add(m); crates[b.brk] = m;
    const s = new Bucket(1.2); for (let i = 0; i < 13; i++) { s.m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((r() - 0.5) * 0.3, r() * 6, (r() - 0.5) * 0.3)).setPosition((r() - 0.5) * 1.5, 0.04 + r() * 0.05, (r() - 0.5) * 1.5); s.box(0, 0, 0, 0.3 + r() * 0.5, 0.04, 0.1 + r() * 0.08, i % 3 ? c : d, { turn: true, under: true }); }
    const q = s.mesh(M.wood); q.position.set(b.x, b.y - b.sy / 2, b.z); q.visible = false; scene.add(q); debris[b.brk] = q;
  }

  // ---------- 棕櫚、油桶、碎石
  const palm = (x, z, h, k, B) => {
    const bend = r() * 6, off = t => t * t * 0.35 * k, at = t => [Math.sin(bend) * off(t), Math.cos(bend) * off(t)], rings = []; for (let i = 0; i <= 7; i++) { const t = i / 7, [dx, dz] = at(t); rings.push([h * t, (0.21 - 0.08 * t) * k, dx, dz]); if (i < 7) rings.push([h * (t + 0.12), (0.17 - 0.07 * t) * k, dx, dz]); }
    B.lathe(x, z, rings, 7, 0x9a7446, { colors: rings.map((_, i) => i % 2 ? 0x7d5a33 : 0xa07b4b) }); const [dx, dz] = at(1), T = [x + dx, h, z + dz];
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28 + r() * 0.3, L = (1.7 + r() * 0.6) * k, up = 0.35 + (i % 3) * 0.22, S = [0, 0.35, 0.7, 1].map(t => [T[0] + Math.sin(a) * L * t, T[1] + (up * Math.sin(t * 2.2) - t * t * 1.0) * k, T[2] + Math.cos(a) * L * t]), W = [0.05, 0.3, 0.24, 0.02].map(v => v * k), sx = Math.cos(a), sz = -Math.sin(a), g = i % 2 ? 0x6f9a3c : 0x588530;
      for (let j = 0; j < 3; j++) for (const s of [-1, 1]) { const p = [S[j], [S[j][0] + sx * W[j] * s, S[j][1] - W[j] * 0.45, S[j][2] + sz * W[j] * s], [S[j + 1][0] + sx * W[j + 1] * s, S[j + 1][1] - W[j + 1] * 0.45, S[j + 1][2] + sz * W[j + 1] * s], S[j + 1]]; B.quad(p, g); B.quad([...p].reverse(), g, [0.75, 0.75, 0.75, 0.75]); } }
  };
  for (const c of layout.cylinders) {
    if (c.kind === 'palm') { palm(c.x, c.z, c.y1, 1, Q.flat); Q.block.lathe(c.x, c.z, [[0, 0.62], [0.28, 0.62], [0.28, 0.45]], 8, C.trim); }
    else { const k = c.x < -13.5 ? 0xa8492e : c.x < 0 ? 0x3f7f86 : 0xa8492e, h = c.y1, R = c.r; Q.metal.lathe(c.x, c.z, [[0, R], [0.04, R], [0.3, R * 0.95], [0.33, R], [0.37, R], [0.4, R * 0.95], [0.62, R * 0.95], [0.65, R], [0.69, R], [0.72, R * 0.95], [h - 0.04, R], [h, R], [h, R * 0.88], [h - 0.04, R * 0.86], [h - 0.04, 0]], 12, k); }
  }
  for (const [x, z, k] of [[-28, 9, 1.7], [-27, -19, 1.9], [27.5, -9, 1.8], [29, 12, 1.6], [8, 20.5, 1.8], [-9, 21, 1.9], [-3, -21, 1.8], [17, -21, 1.7]]) palm(x, z, 5.5 * k * 0.75, k, F.flat);
  for (let i = 0; i < 90; i++) { const x = r() * 43 - 21.5, z = r() * 29 - 14.5, s = 0.04 + r() * r() * 0.13; if (layout.boxes.some(b => b.kind !== 'floor' && Math.abs(b.x - x) < b.sx / 2 + 0.1 && Math.abs(b.z - z) < b.sz / 2 + 0.1)) continue; Q.flat.lathe(x, z, [[0, s], [s * 0.7, s * 0.7], [s * 0.95, 0]], 5, r() < 0.5 ? 0xc6a672 : 0xa9875a); }

  // ---------- C4：炸藥磚、電線、鍵盤與閃燈
  const lamp = keep(new THREE.MeshBasicMaterial({ color: 0x5a0a08 })), led = new THREE.Mesh(keep(new THREE.SphereGeometry(0.02, 8, 6)), lamp), halo = keep(new THREE.SpriteMaterial({ map: keep(canvasTex(64, 64, g => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,90,70,1)'); q.addColorStop(1, 'rgba(255,30,20,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); })), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })), glow = new THREE.Sprite(halo);
  { const { x, y, z } = layout.bomb, m = new THREE.Matrix4().makeRotationY(0.5).setPosition(x, y, z); Q.flat.m = Q.metal.m = m;
    for (const i of [-1, 0, 1]) Q.flat.box(i * 0.125, 0.06, 0, 0.115, 0.12, 0.34, 0xd8c08a, { low: 0.8 }); for (const q of [-0.1, 0.1]) Q.flat.box(0, 0.062, q, 0.385, 0.128, 0.035, 0x2b2a28);
    Q.metal.box(-0.04, 0.145, 0, 0.21, 0.05, 0.17, 0x3a4038); Q.flat.box(-0.04, 0.172, -0.045, 0.17, 0.006, 0.05, 0x9fce5a); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Q.flat.box(-0.09 + i * 0.05, 0.173, 0.005 + j * 0.028, 0.034, 0.008, 0.02, 0xd9d6cc);
    for (const [q, c] of [[-0.05, 0xc22a22], [0, 0x2f63b8], [0.05, 0xe0b52c]]) { Q.flat.box(0.115, 0.135, q, 0.12, 0.014, 0.014, c); Q.flat.box(0.17, 0.125, q, 0.014, 0.03, 0.014, c); }
    Q.flat.m = Q.metal.m = null; led.position.set(-0.115, 0.182, -0.045).applyMatrix4(m); glow.position.copy(led.position).y += 0.02; glow.scale.setScalar(0.5); scene.add(led, glow); }

  for (const [k, q] of Object.entries(Q)) if (q.p.length) scene.add(q.mesh(M[k]));
  for (const [k, q] of Object.entries(F)) if (q.p.length) { const m = q.mesh(M[k], false); m.receiveShadow = false; scene.add(m); }

  // 飄沙
  const N = 110, dust = keep(new THREE.BufferGeometry()), dp = new Float32Array(N * 3), seed = Array.from({ length: N }, () => [r() * 44, r() * 5, r() * 30 - 15, r() * 6, 0.5 + r()]); dust.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const motes = new THREE.Points(dust, keep(new THREE.PointsMaterial({ color: 0xfff2d2, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false }))); motes.frustumCulled = false; scene.add(motes);

  let time = 0, beepT = 9;
  const api = {
    scene, sun, sunDir: SUN, doors: [], debrisKind: 'wood',
    setBroken(i, on) { if (crates[i]) { crates[i].visible = !on; debris[i].visible = !!on; } },
    beep() { beepT = 0; },                                // 三聲倒數：和音效同一組間隔
    get lamp() { return halo.opacity; },
    setQuality(high) { const s = high ? 2048 : 1024; if (sun.shadow.mapSize.x !== s) { sun.shadow.mapSize.set(s, s); sun.shadow.map?.dispose(); sun.shadow.map = null; } dust.setDrawRange(0, high ? N : 40); },
    update(dt, world, camera) {
      time += dt; beepT += dt; uni.t.value = time; if (camera) sky.position.copy(camera.position);
      const on = beepT < 0.75 ? (beepT % 0.24 < 0.13 ? 1 : 0) : clamp(1 - (time % 2.4) / 0.18, 0, 1) * 0.45; halo.opacity = on; lamp.color.setRGB(0.25 + on * 3, 0.03 + on * 0.3, 0.02 + on * 0.2);
      for (let i = 0; i < N; i++) { const s = seed[i]; dp[i * 3] = (s[0] + time * 0.55 * s[4]) % 44 - 22; dp[i * 3 + 1] = 0.2 + s[1] + Math.sin(time * 0.5 + s[3]) * 0.3; dp[i * 3 + 2] = s[2] + Math.sin(time * 0.35 + s[3]) * 0.8; } dust.attributes.position.needsUpdate = true;
    },
    dispose() { scene.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); for (const o of own) o.dispose(); sun.shadow.map?.dispose(); sun.shadow.map = null; scene.clear(); },
  };
  return api;
}
