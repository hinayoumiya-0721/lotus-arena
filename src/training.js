// 訓練場：程式產生的練習場地（不需要模型檔）。x 往東；木樁站在 x=8，東側 x=18 是懸崖
import * as THREE from 'three';

const DUMMY_X = 8, EDGE = 18;
const box = (kind, x, y, z, sx, sy, sz, brk) => ({ kind, x, y, z, sx, sy, sz, ...(brk === undefined ? {} : { brk }) });
const COVERS = [[2, -6.6], [2, 6.6], [12, -7], [12, 7]];
export const TRAINING_LAYOUT = {
  bounds: { minX: -22, maxX: 22, minZ: -15, maxZ: 15 }, killY: -14,
  boxes: [
    box('floor', -2, -0.75, 0, 40, 1.5, 30),
    box('wall', -22.5, 2.5, 0, 1, 5, 32), box('wall', -2, 2.5, -15.5, 40, 5, 1), box('wall', -2, 2.5, 15.5, 40, 5, 1),
    box('platform', -17, 0.8, -10.5, 6, 1.6, 5),
    ...[1.2, 0.8, 0.4].map((h, i) => box('stair', -13.55 + i * 0.9, h / 2, -10.5, 0.9, h, 5)),
    ...COVERS.map(([x, z], i) => box('concrete', x, 0.75, z, 0.9, 1.5, 2.4, i)),
  ],
  cylinders: [-11.5, 11.5].map(z => ({ kind: 'pillar', x: 16.6, z, y0: 0, y1: 5.4, r: 0.5 })),
  doors: [],
  spawns: [{ x: 0, y: 0, z: 0, yaw: Math.PI / 2 }, { x: DUMMY_X, y: 0, z: 0, yaw: -Math.PI / 2 }],
  perches: [{ x: -17, y: 1.6, z: -10.5 }],
};

const SUN = new THREE.Vector3(-0.52, 0.74, 0.42).normalize();
const FONT = '"Noto Sans TC","Microsoft JhengHei",sans-serif';
const canvasTex = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
};
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

function floorTexture() {
  const K = 50, W = 40 * K, H = 30 * K, r = rng(7), X = x => (x + 22) * K, Z = z => (z + 15) * K;
  return canvasTex(W, H, g => {
    g.fillStyle = '#b9b2a2'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 20; i++) for (let j = 0; j < 15; j++) { const v = 176 + r() * 14; g.fillStyle = `rgb(${v + 6},${v},${v - 14})`; g.fillRect(i * 2 * K + 2, j * 2 * K + 2, 2 * K - 4, 2 * K - 4); }
    // 中央練習道
    g.fillStyle = 'rgba(38,60,66,.9)'; g.fillRect(0, Z(-2.5), X(EDGE - 1), 5 * K);
    g.fillStyle = '#d8b26a'; for (const z of [-2.5, 2.5]) g.fillRect(0, Z(z) - 3, X(EDGE - 1), 6);
    g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 2; for (let x = -22; x < EDGE - 1; x++) { g.beginPath(); g.moveTo(X(x), Z(-2.5)); g.lineTo(X(x), Z(2.5)); g.stroke(); }
    // 與木樁的距離標線：從玩家視角看是正的
    const label = (x, z, s, size, col) => { g.save(); g.translate(X(x), Z(z)); g.rotate(Math.PI / 2); g.fillStyle = col; g.font = `900 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 0, 0); g.restore(); };
    for (const d of [5, 10, 15, 20, 25]) { const x = DUMMY_X - d; g.fillStyle = '#f3e6c6'; g.fillRect(X(x) - 3, Z(-2.5), 6, 5 * K); label(x + 0.62, 1.7, `${d} m`, 46, '#f3e6c6'); label(x + 0.62, -1.7, `${d} m`, 46, '#f3e6c6'); }
    // 木樁位置與近戰範圍
    g.strokeStyle = '#e2674a'; g.lineWidth = 7; g.beginPath(); g.arc(X(DUMMY_X), Z(0), 1.1 * K, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(243,230,198,.75)'; g.lineWidth = 4; g.setLineDash([26, 18]); g.beginPath(); g.arc(X(DUMMY_X), Z(0), 2.3 * K, 0, 7); g.stroke(); g.setLineDash([]);
    // 崖邊警示條
    g.fillStyle = '#e3b04b'; g.fillRect(X(EDGE - 1), 0, K, H); g.fillStyle = '#2a2622';
    for (let z = -K; z < H + K; z += K) { g.beginPath(); g.moveTo(X(EDGE - 1), z); g.lineTo(X(EDGE), z + K * 0.5); g.lineTo(X(EDGE), z + K); g.lineTo(X(EDGE - 1), z + K * 0.5); g.fill(); }
  });
}

export function createTrainingStage() {
  const scene = new THREE.Scene(), haze = new THREE.Color(0xdcd3c6); scene.fog = new THREE.Fog(haze, 45, 190);
  const own = [], add = m => { scene.add(m); return m; };
  const hemi = new THREE.HemisphereLight(0xcfe0f2, 0x9a8a74, 1.9), sun = new THREE.DirectionalLight(0xffe7c2, 3.4), fill = new THREE.DirectionalLight(0x9fb9e6, 0.7);
  sun.position.copy(SUN).multiplyScalar(60); fill.position.set(30, 14, -22); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 25, bottom: -25, near: 8, far: 115 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0007; sun.shadow.normalBias = 0.06;
  scene.add(hemi, sun, sun.target, fill);
  const mat = (color, o) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0, flatShading: true, ...o }); own.push(m); return m; };
  const M = { wall: mat(0x33474f), trim: mat(0xc79a52, { roughness: 0.5, metalness: 0.35 }), base: mat(0x202d33), stone: mat(0xb7ad9a), dark: mat(0x6f685c), wood: mat(0x8a5a38), cover: mat(0xd2c6ac), coverTop: mat(0xc2583a), rubble: mat(0xa89d86), hill: mat(0x4f7488), hill2: mat(0x6a8b98) };
  const cube = new THREE.BoxGeometry(1, 1, 1); own.push(cube);
  const put = (m, x, y, z, sx, sy, sz, parent = scene) => { const o = new THREE.Mesh(cube, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };

  // 天空與雲海
  const uni = { t: { value: 0 }, haze: { value: haze } };
  const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...uni, sun: { value: SUN } },
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 d; uniform vec3 haze, sun; void main(){ vec3 n=normalize(d); float h=clamp(n.y,0.,1.); vec3 c=mix(haze, vec3(.36,.58,.76), pow(h,.55)); c+=vec3(.5,.36,.18)*pow(max(dot(n,sun),0.),24.); gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n }' });
  const sky = add(new THREE.Mesh(new THREE.SphereGeometry(600, 24, 16), skyMat)); own.push(sky.geometry, skyMat);
  const seaMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: uni,
    vertexShader: 'varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: `varying vec3 w; uniform float t; uniform vec3 haze;
      float h(vec2 p){ p=fract(p*vec2(.1031,.103)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*43.); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 p=w.xz*.05+vec2(t*.02,t*.008); float f=.55*n(p)+.3*n(p*2.1+4.)+.15*n(p*4.3+9.); float far=smoothstep(30.,170.,length(w.xz));
        vec3 c=mix(vec3(.72,.80,.88), vec3(1.,.98,.95), smoothstep(.35,.7,f)); gl_FragColor=vec4(mix(c,haze,far), mix(smoothstep(.25,.5,f)*.95,1.,far));
#include <colorspace_fragment>
 }` });
  const sea = add(new THREE.Mesh(new THREE.PlaneGeometry(800, 800), seaMat)); sea.rotation.x = -Math.PI / 2; sea.position.y = -11; own.push(sea.geometry, seaMat);
  const r = rng(31), peaks = [0, 1, 2].map(() => {   // 稜線有起伏的遠山
    const g = new THREE.ConeGeometry(1, 1, 9, 5), p = g.attributes.position, seen = {};
    for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join(), y = p.getY(i) + 0.5, j = seen[k] ??= [0.72 + r() * 0.5, (r() - 0.5) * 0.13]; if (y < 0.99) { const w = (0.75 + 0.6 * (1 - y)) * j[0]; p.setXYZ(i, p.getX(i) * w, p.getY(i) + j[1] * y, p.getZ(i) * w); } }
    g.computeVertexNormals(); own.push(g); return g;
  });
  for (let i = 0; i < 16; i++) { const a = -1.1 + i * 0.147, d = 105 + r() * 60, h = 20 + r() * 22, o = new THREE.Mesh(peaks[i % 3], i % 2 ? M.hill : M.hill2); o.position.set(Math.cos(a) * d, h / 2 - 15, Math.sin(a) * d); o.scale.set(h * 1.15, h, h * 1.15); o.rotation.y = r() * 6; scene.add(o); }

  // 地板與懸崖
  const floorTex = floorTexture(), floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.92 }); own.push(floorTex, floorMat);
  const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(40, 30), floorMat)); floor.rotation.x = -Math.PI / 2; floor.position.set(-2, 0.002, 0); floor.receiveShadow = true; own.push(floor.geometry);
  put(M.stone, -2, -0.4, 0, 40, 0.79, 32); put(M.dark, -2.6, -3.4, 0, 38.8, 5.4, 30); put(M.base, -4.2, -9, 0, 35, 6.2, 27);

  // 圍牆：深色壁板、石基座、銅色壓條與立柱
  const wall = (x, z, len, alongX, face) => {
    const S = (m, off, y, h, t, l = len) => put(m, alongX ? x : x + off, y, alongX ? z + off : z, alongX ? l : t, h, alongX ? t : l);
    S(M.wall, 0, 2.5, 5, 1); S(M.base, face * 0.56, 0.35, 0.7, 0.16); S(M.trim, face * 0.55, 0.74, 0.07, 0.14); S(M.trim, face * 0.55, 4.45, 0.07, 0.14); S(M.stone, 0, 5.1, 0.24, 1.3);
    for (let i = 0, n = Math.round(len / 5); i <= n; i++) { const q = -len / 2 + i * len / n; put(M.base, alongX ? x + q : x + face * 0.58, 2.6, alongX ? z + face * 0.58 : z + q, alongX ? 0.36 : 0.2, 3.72, alongX ? 0.2 : 0.36); }
  };
  wall(-22.5, 0, 32, false, 1); wall(-2, -15.5, 40, true, 1); wall(-2, 15.5, 40, true, -1);

  // 五位角色的旗幟
  const cloth = new THREE.PlaneGeometry(2.5, 3.2, 1, 6); own.push(cloth); { const p = cloth.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getY(i) + 1.6) * 1.9) * 0.05); cloth.computeVertexNormals(); }
  [['奶', '#d99a16', '#5c3606'], ['康', '#c01d32', '#3d0711'], ['眼', '#12857c', '#062d2b'], ['N', '#2f7f49', '#0b2b17'], ['F', '#a5182a', '#1b0608']].forEach(([ch, c1, c2], i) => {
    const t = canvasTex(320, 410, (g, w, h) => {
      const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, c1); q.addColorStop(1, c2); g.fillStyle = q; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#e9cd8c'; g.lineWidth = 5; g.strokeRect(16, 16, w - 32, h - 32); g.lineWidth = 2; g.strokeRect(27, 27, w - 54, h - 54);
      g.fillStyle = '#fff4d8'; g.font = `900 176px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, w / 2, h * 0.47);
      g.fillStyle = '#e9cd8c'; for (const k of [-1, 0, 1]) { g.save(); g.translate(w / 2 + k * 34, h * 0.8); g.rotate(Math.PI / 4); g.fillRect(-7, -7, 14, 14); g.restore(); }
    }), m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }); own.push(t, m);
    for (const s of [-1, 1]) { const o = add(new THREE.Mesh(cloth, m)); o.position.set((s < 0 ? -10 + i * 5 : 10 - i * 5) + 0.5, 2.55, s * 14.72); if (s > 0) o.rotation.y = Math.PI; o.castShadow = true; put(M.trim, o.position.x, 4.2, s * 14.7, 2.75, 0.09, 0.09); }
  });

  // 西牆標靶
  const tgt = canvasTex(256, 256, g => { ['#f3ead2', '#22343b', '#f3ead2', '#c4452c', '#ffd27a'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(128, 128, 126 - i * 25, 0, 7); g.fill(); }); });
  const tm = new THREE.MeshStandardMaterial({ map: tgt, roughness: 0.9 }), tg = new THREE.CircleGeometry(0.95, 28); own.push(tgt, tm, tg);
  for (const [z, y, s] of [[-4.6, 2.3, 1], [0, 2.6, 1.25], [4.6, 2.3, 1], [8.6, 1.5, 0.7]]) { const o = add(new THREE.Mesh(tg, tm)); o.rotation.y = Math.PI / 2; o.position.set(-21.86, y, z); o.scale.setScalar(s); }

  // 高台、階梯、崖邊立柱
  put(M.stone, -17, 0.79, -10.5, 6, 1.58, 5); put(M.trim, -17, 1.5, -7.97, 6, 0.08, 0.06);
  [1.2, 0.8, 0.4].forEach((h, i) => put(i % 2 ? M.stone : M.cover, -13.55 + i * 0.9, h / 2, -10.5, 0.9, h, 5));
  const pil = new THREE.CylinderGeometry(0.46, 0.5, 5.4, 10); own.push(pil);
  for (const z of [-11.5, 11.5]) { const o = add(new THREE.Mesh(pil, M.wall)); o.position.set(16.6, 2.7, z); o.castShadow = o.receiveShadow = true; for (const [y, w, h, m] of [[0.25, 1.25, 0.5, M.base], [5.35, 1.3, 0.3, M.stone], [5.05, 1.1, 0.12, M.trim], [0.56, 1.12, 0.08, M.trim]]) put(m, 16.6, y, z, w, h, w); }

  // 可破壞掩體與碎塊
  const covers = COVERS.map(([x, z]) => { const g = new THREE.Group(); put(M.cover, x, 0.68, z, 0.86, 1.36, 2.36, g); put(M.coverTop, x, 1.43, z, 0.94, 0.14, 2.44, g); put(M.base, x, 0.1, z, 0.96, 0.2, 2.46, g); put(M.trim, x, 0.86, z, 0.9, 0.06, 2.4, g); scene.add(g); return g; });
  const debris = COVERS.map(([x, z]) => { const g = new THREE.Group(); for (let i = 0; i < 9; i++) { const o = put(i % 4 ? M.rubble : M.coverTop, x + (r() - 0.5) * 1.5, 0.07, z + (r() - 0.5) * 2.6, 0.16 + r() * 0.3, 0.14 + r() * 0.14, 0.16 + r() * 0.3, g); o.rotation.y = r() * 3; } g.visible = false; scene.add(g); return g; });

  return {
    scene, sun, sunDir: SUN, doors: [],
    setBroken(i, on) { if (covers[i]) { covers[i].visible = !on; debris[i].visible = !!on; } },
    setQuality(high) { const s = high ? 2048 : 1024; if (sun.shadow.mapSize.x !== s) { sun.shadow.mapSize.set(s, s); sun.shadow.map?.dispose(); sun.shadow.map = null; } },
    update(dt, world, camera) { uni.t.value += dt; if (camera) sky.position.copy(camera.position); },
    dispose() { for (const o of own) o.dispose(); sun.shadow.map?.dispose(); scene.clear(); },
  };
}
