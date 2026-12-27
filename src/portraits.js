// 介面用圖：把遊戲裡的 3D 模型算成頭像與武器圖，套用 Mod 後也會是新的樣子
import * as THREE from 'three';
import { Actor } from './actor.js';

const S = 384;
// 頭像取景：[看向高度, 畫面涵蓋高度, 鏡頭水平角, 背景亮色, 背景暗色, 輪廓光, 頭往前伸的距離]
const SHOT = {
  nailong: [1.5, 1.12, 0.2, '#c98a1e', '#3a2206', 0xffe08a],
  kangshen: [1.6, 0.5, 0.24, '#9c2233', '#1d070c', 0xff6a78],
  jiyue: [1.63, 0.5, -0.2, '#0b5ed7', '#060c24', 0x66ccff],
  faker: [1.63, 0.5, 0.22, '#a81c2c', '#1a0508', 0xffd27a],
  slash_fighter: [1.63, 0.5, -0.22, '#8e1424', '#160206', 0xff3b54],
  donk: [1.45, 0.6, 0.24, '#7d879c', '#0b0d13', 0xf2f6ff, 0.42],
  niko: [1.63, 0.5, 0.24, '#3b7d4c', '#08190e', 0xa8ffb8],
  iron_warrior: [1.68, 0.62, 0.24, '#8a6a48', '#120d0a', 0xffc48a, 0.04],
  melody_support: [1.6, 0.52, 0.22, '#9e2024', '#1a0608', 0xffd25a],
  defense_dragon: [1.62, 0.6, 0.2, '#6a55a8', '#120d22', 0xd9c8ff],
  arcane_mage: [1.46, 0.64, 0.18, '#b82a2a', '#1c0810', 0xff9a52],
  misumi_uika: [1.46, 0.62, -0.22, '#6d44b8', '#181028', 0xe2b8ff],
  bin_toplaner: [1.62, 0.56, 0.2, '#226c8c', '#0b1922', 0xffe08a],
  lao_da: [1.71, 0.56, 0.22, '#6a35b0', '#150a26', 0xffc53a],
  theshy_top: [1.63, 0.54, 0.22, '#a01828', '#16060a', 0x7df0ff],
};
// 武器：[網格名稱, 轉正角度, 輸出寬高比]
const GUN = { sniper: ['K_Gun', 0], pistol: ['K_Pistol', 0], flash: ['K_Flash', 2], ak: ['N_AK', 0], deagle: ['N_Deagle', 1], spray: ['D_AK', 0], pop: ['D_Flash', 2] };
export const GUNS_OF = { kangshen: ['sniper', 'pistol', 'flash'], niko: ['ak', 'deagle'], donk: ['spray', 'pop'] };
const pose = { vel: { x: 0, y: 0, z: 0 }, state: 'normal', onGround: true, scoped: false, pitch: 0, air: 0, pos: { x: 0, y: 0, z: 0 } };

function shoot(renderer, scene, cam, w, h) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.clear(); renderer.render(scene, cam);
  cv.getContext('2d').drawImage(renderer.domElement, 0, 0, w, h);
  return cv;
}

export function renderFace(renderer, gltf, id) {
  const [y, span, ang, hi, lo, rimC, fwd = 0] = SHOT[id], scene = new THREE.Scene(), a = new Actor(gltf, id);
  for (let i = 0; i < 20; i++) a.update(1 / 30, pose, 0, 0, 0, 0, { select: id !== 'theshy_top' });      // TheShy 選角時在推眼鏡，手會擋住臉
  for (const m of a.meshes) { if (/Gun|Pistol|Flash|AK|Deagle|Tonfa|Shield|Blade|Mic|Spear|Sword|Core|Wings/.test(m.userData.part)) m.visible = false; m.castShadow = m.receiveShadow = false; }
  scene.add(a.root);
  const bg = document.createElement('canvas'); bg.width = bg.height = 128;
  const g = bg.getContext('2d'), r = g.createRadialGradient(44, 38, 4, 64, 64, 96); r.addColorStop(0, hi); r.addColorStop(1, lo); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(bg); tex.colorSpace = THREE.SRGBColorSpace; scene.background = tex;
  const light = (c, k, x, ly, z) => { const l = new THREE.DirectionalLight(c, k); l.position.set(x, ly, z); scene.add(l); };
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x8a6a55, 1.7));
  const s = Math.sign(ang);
  light(0xfff0d8, 3.6, 1.8 * s, 2.6, 3.4); light(rimC, 3.6, -3 * s, 2.4, -2.2); light(rimC, 1.2, 3 * s, 1.6, -2.4);
  const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 20), d = span / 2 / Math.tan(10 * Math.PI / 180);
  cam.position.set(Math.sin(ang) * d, y + 0.03, Math.cos(ang) * d + fwd); cam.lookAt(0, y, fwd);
  const cv = shoot(renderer, scene, cam, S, S);
  a.dispose(); tex.dispose();
  return cv.toDataURL('image/webp', 0.92);
}

// 側視圖、槍口朝右；以亮度當透明度，得到帶明暗的白色武器圖
export function renderGun(renderer, gltf, key) {
  const [name, tilt] = GUN[key], src = []; gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o => { if (o.isMesh && (o.name.startsWith(name) || o.parent?.name === name)) src.push(o); });
  if (!src.length) return null;
  const scene = new THREE.Scene(), grp = new THREE.Group(); scene.background = new THREE.Color(0);
  const mats = [];
  for (const m of src) { const L = m.material.color ? m.material.color.getHSL({}).l : 0.3, t = new THREE.MeshLambertMaterial({ color: new THREE.Color().setScalar(0.62 + 0.38 * Math.min(1, L * 2)), side: THREE.DoubleSide, flatShading: true }); mats.push(t); grp.add(new THREE.Mesh(m.geometry, t)); }
  if (tilt === 2) grp.rotation.x = -Math.PI / 2;
  if (tilt === 1) {   // 沙鷹綁在手上，靜止姿勢時槍口朝下：依槍管最長邊轉回水平
    const p = src[0].geometry.attributes.position; let sy = 0, sz = 0, n = p.count, yy = 0, zz = 0, yz = 0;
    for (let i = 0; i < n; i++) { sy += p.getY(i); sz += p.getZ(i); } sy /= n; sz /= n;
    for (let i = 0; i < n; i++) { const a = p.getY(i) - sy, b = p.getZ(i) - sz; yy += a * a; zz += b * b; yz += a * b; }
    grp.rotation.x = 0.5 * Math.atan2(2 * yz, zz - yy);
  }
  scene.add(grp); grp.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(grp, true), c = b.getCenter(new THREE.Vector3()), W = (b.max.z - b.min.z) * 1.04, H = (b.max.y - b.min.y) * 1.08;
  scene.add(new THREE.AmbientLight(0xffffff, 1.5)); const l = new THREE.DirectionalLight(0xffffff, 1.9); l.position.set(-3, 4, 1.5); scene.add(l);
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 0.01, 20); cam.position.set(c.x - 5, c.y, c.z); cam.lookAt(c);
  const k = Math.min(420 / W, 200 / H), tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
  const cv = shoot(renderer, scene, cam, Math.round(W * k), Math.round(H * k)); renderer.toneMapping = tone;
  const g = cv.getContext('2d'), im = g.getImageData(0, 0, cv.width, cv.height), q = im.data;
  for (let i = 0; i < q.length; i += 4) { const v = Math.max(q[i], q[i + 1], q[i + 2]); q[i] = q[i + 1] = q[i + 2] = Math.min(255, 70 + v * 0.8); q[i + 3] = Math.min(255, v * 3); }
  g.putImageData(im, 0, 0); for (const t of mats) t.dispose();
  return { url: cv.toDataURL('image/png'), ratio: cv.width / cv.height };
}
