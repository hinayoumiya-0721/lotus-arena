// 特效與音效測試場（只供開發使用，不會打包進遊戲）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createFX } from '../src/fx.js';

const $ = (id) => document.getElementById(id);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.info.autoReset = false;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf3d9b0);
scene.fog = new THREE.Fog(0xf3d9b0, 40, 120);
scene.add(new THREE.HemisphereLight(0xffedd2, 0x9a7a58, 1.3));
const sun = new THREE.DirectionalLight(0xffe2b0, 3.2);
sun.position.set(9, 15, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, far: 50 });
scene.add(sun);

// 地面：砂岩石板
const box = (x, y, z, sx, sy, sz, color) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshStandardMaterial({ color, roughness: 0.95 }));
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m;
};
for (let i = -5; i < 5; i++) for (let j = -5; j < 5; j++) box(i * 2.5 + 1.25, -0.5, j * 2.5 + 1.25, 2.46, 1, 2.46, [0xd8b98a, 0xcfae7e, 0xdcc096][(i * 3 + j * 5 + 40) % 3]);
box(-6, 1.5, -5, 3, 3, 0.8, 0xc9a878);
box(6.5, 0.9, -6, 5, 1.8, 3, 0xc4a375);

const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
const controls = new OrbitControls(camera, canvas);
const CAMS = {
  近側: [[3.4, 1.9, 4.2], [0, 1, 0]], 正面: [[0, 1.6, 5], [0, 1.1, 0]], 遠景: [[7, 5.5, 10], [0, 0.5, 0]],
  第一人稱: [[0, 1.62, 0], [0, 1.5, -8]], 被瞄準: [[0.25, 1.6, 6], [-0.6, 1.4, -5]], 槍口: [[-1.2, 1.7, 3.2], [-1, 1.35, 0]], 側面: [[0.1, 1.7, 8], [0, 1.4, 0]],
};
function setCam(name) { const [p, t] = CAMS[name]; camera.position.set(...p); controls.target.set(...t); controls.update(); }

const fx = createFX(scene);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
let frog = null, mixer = null, clips = {}, action = null, aura = null, laser = fx.makeLaser();
const state = { laser: false, laserSide: true, aura: false, paused: false, dashT: 0, dashDir: 1 };

const EFFECTS = {
  dust: () => fx.dust(V(0, 0, 0), { count: 10, radius: 0.6, up: 1 }),
  hit_small: () => fx.hitSpark(V(0, 1.2, 0.6), 0.15),
  hit_big: () => fx.hitSpark(V(0, 1.2, 0.6), 1),
  shockwave: () => { fx.shockwave(V(0, 0, 0), 5); fx.shake(0.8); },
  muzzle: () => fx.muzzle(V(-2, 1.4, 0), V(1, 0, 0), false),
  muzzle_buffed: () => fx.muzzle(V(-2, 1.4, 0), V(1, 0, 0), true),
  muzzle_fp: () => fx.muzzle(V(0.22, 1.45, -1), V(-0.02, 0, -1), false),
  tracer: () => fx.tracer(V(-5, 1.4, 0), V(5, 1.2, -1.5), false),
  tracer_buffed: () => fx.tracer(V(-5, 1.4, 0), V(5, 1.2, -1.5), true),
  tracer_fp: () => { fx.muzzle(V(0.22, 1.45, -1), V(-0.02, 0, -1), true); fx.tracer(V(0.22, 1.45, -1), V(0, 1.5, -12), true); },
  impact_wall: () => fx.impact(V(-6, 1.6, -4.6), V(0, 0, 1)),
  impact_floor: () => fx.impact(V(1.5, 0, 1.5), UP),
  dash: () => { state.dashT = 0.3; state.dashDir *= -1; if (frog) { frog.position.x = -state.dashDir * 2.6; fx.afterimage(frog, { color: 0xff2b44, count: 5 }); } fx.speedlines(V(frog ? frog.position.x : 0, 1, 0), V(state.dashDir, 0, 0)); },
  afterimage: () => frog && fx.afterimage(frog, { color: 0xff2b44, count: 1, life: 0.6 }),
  speedlines: () => fx.speedlines(V(0, 1, 0), V(1, 0, 0)),
  speedlines_fp: () => fx.speedlines(camera.position, V(1, 0, 0)),
  gesture: () => fx.gestureFlash(V(0, 1.5, 0.9), camera),
  gesture_fp: () => { const p = V(0, -0.08, -0.55).applyQuaternion(camera.quaternion).add(camera.position); fx.gestureFlash(p, camera); },
  abyss: () => fx.abyss(V(0, 0.2, 0)),
  shake: () => fx.shake(0.6),
  laser: () => { state.laser = !state.laser; },
  laser_dir: () => { state.laserSide = !state.laserSide; },
  aura: () => { state.aura = !state.aura; aura?.set(state.aura); },
  // ---- 擴充版 ----
  orb_cast: () => fx.orbCast(V(-3, 1.4, 0), V(1, 0, 0)),
  orb_fly: () => { state.orb = { p: V(-6, 1.4, 0.4), v: V(34, 0, 0), t: 0.34 }; },
  orb_slow: () => { state.orb = { p: V(-3, 1.5, 0.4), v: V(6, 0, 0), t: 1 }; },
  orb_fp: () => { fx.orbCast(V(0.28, 1.4, -0.7), V(0, 0, -1)); state.orb = { p: V(0.28, 1.4, -0.7), v: V(-0.5, 0, -34), t: 0.6 }; },
  orb_burst: () => fx.orbBurst(V(0, 1.2, 0.6)),
  orb_burst_floor: () => fx.orbBurst(V(1.5, 0, 1.5), UP),
  shield: () => { state.shield = state.shield === 'tp' ? null : 'tp'; },
  shield_fp: () => { state.shield = state.shield === 'fp' ? null : 'fp'; },
  shield_block: () => { const n = V(0.75, 0.2, 0.63).normalize(); fx.shieldBlock(V(0, 1, 0).addScaledVector(n, 1.25), n.negate()); },
  shield_block_fp: () => { const n = V(0.35, 0.05, -0.93).normalize(); fx.shieldBlock(V(0, 1, 0).addScaledVector(n, 1.25), n.negate()); },
  tide: () => fx.tide(V(0, 0, 0), 12, 2),
  tide_fp: () => fx.tide(V(camera.position.x, 0, camera.position.z), 12, 2),
  beam: () => { fx.moonBeam(V(-5, 1.35, 0), V(6, 1.3, -2)); fx.shake(0.4); },
  beam_fp: () => { fx.moonBeam(V(0.05, 1.4, -0.75), V(0, 1.4, -14)); fx.shake(0.4); },
  well: () => { state.well = { p: V(0.9, 1.3, 1), t: 0, d: 1.6 }; },
  well_burst: () => fx.wellBurst(V(0.9, 1.3, 1)),
  punch_hit: () => fx.punchHit(V(0, 1.3, 0.6), V(0, 0, -1)),
  crit_hit: () => fx.critHit(V(0, 1.3, 0.6), V(0, 0, -1)),
  crit_fp: () => fx.critHit(V(0, 1.45, -1.5), V(0, 0, -1)),
  heal: () => fx.heal(V(0, 0, 0)),
  slap: () => fx.slap(V(-1, 1.3, 1.2), V(1, 0, 0.2)),
  slap_fp: () => fx.slap(V(0, 1.45, -0.8), V(0, 0, -1)),
  steady: () => fx.steady(V(1.4, 0, 1.4)),
  shatter: () => fx.shatter(V(1.5, 0.6, 1), { x: 2, y: 1.2, z: 1.2 }),
  all_new: () => { for (const k of ['orb_fly', 'orb_burst', 'well', 'well_burst', 'crit_hit', 'heal', 'shield_block', 'tide', 'beam', 'slap', 'steady', 'shatter']) EFFECTS[k](); state.shield = 'tp'; },
  dark: () => { state.dark = !state.dark; setDark(state.dark); },
  reset: () => { fx.reset(); state.orb = state.shield = state.well = null; state.laser = state.aura = false; },
};

const well = fx.makeWell(), orb = fx.makeOrb(), shield = fx.makeShield(), shieldAt = V(0, 0, 0);
const hemi = scene.children.find((o) => o.isHemisphereLight), BG = { light: new THREE.Color(0xf3d9b0), dark: new THREE.Color(0x2a2230) };
function setDark(on) { // 暗背景：近似新宿黃昏後的亮度
  scene.background.copy(on ? BG.dark : BG.light); scene.fog.color.copy(scene.background); hemi.intensity = on ? 0.45 : 1.3; sun.intensity = on ? 0.7 : 3.2;
}
function play(name) { if (!clips[name]) return; action?.stop(); action = mixer.clipAction(clips[name]).reset().play(); }

const lf = V(0, 0, 0), lt = V(0, 0, 0);
function step(dt) {
  mixer?.update(dt);
  if (state.dashT > 0 && frog) { state.dashT -= dt; frog.position.x += state.dashDir * 5.2 * (dt / 0.3); if (state.dashT <= 0) frog.position.x = 0; }
  if (state.laser) {
    if (state.laserSide) { lf.set(-5, 1.4, 0.5); lt.set(4.6, 1.1, -4.5); } else { lf.set(-0.6, 1.4, -5); lt.set(0.1, 1.3, 5.2); }
    laser.set(true, lf, lt, +$('charge').value);
  } else laser.set(false);
  if (state.orb) {
    const o = state.orb; o.p.addScaledVector(o.v, dt); o.t -= dt; orb.set(o.t > 0, o.p, o.v); if (o.t <= 0) state.orb = null;
  } else orb.set(false);
  if (state.well) { const w = state.well; w.t += dt; well.set(w.t < w.d, w.p, w.t / w.d); if (w.t >= w.d) { fx.wellBurst(w.p); state.well = null; } } else well.set(false);
  if (state.shield === 'fp') shieldAt.set(camera.position.x, camera.position.y - 0.66, camera.position.z); else shieldAt.set(0, 1, 0);
  shield.set(!!state.shield, shieldAt, 1, state.shield === 'fp');
  fx.update(dt, camera);
}
function render() {
  const { shakeOffset: o, shakeRoll: r } = fx;
  camera.position.add(o); camera.rotateZ(r); camera.updateMatrixWorld();
  renderer.info.reset();
  renderer.render(scene, camera);
  camera.position.sub(o); camera.rotateZ(-r); camera.updateMatrixWorld();
}
function resize() {
  const w = canvas.parentElement.clientWidth, h = canvas.parentElement.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize(); setCam('近側');

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - last) / 1000, 0.1) * +$('speed').value; last = now;
  if (demo.manual) return;
  if (!state.paused) step(dt);
  render();
  const i = renderer.info;
  $('info').textContent = `draw ${i.render.calls}  tri ${i.render.triangles}\nprog ${i.programs.length}  geo ${i.memory.geometries}  tex ${i.memory.textures}\nt ${fx.debug.time.toFixed(2)}  trauma ${fx.debug.trauma.toFixed(2)}`;
}

const btn = (parent, label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = () => fn(b); $(parent).append(b); return b; };
btn('time', '暫停', (b) => { state.paused = !state.paused; b.classList.toggle('on', state.paused); });
btn('time', '前進 1/60', () => { state.paused = true; step(1 / 60); });
btn('time', '前進 0.1', () => { state.paused = true; step(0.1); });
for (const n of Object.keys(CAMS)) btn('cams', n, () => setCam(n));
for (const n of Object.keys(EFFECTS)) btn('effects', n, EFFECTS[n]);
addEventListener('keydown', (e) => { if (e.code === 'Space') { state.paused = !state.paused; e.preventDefault(); } if (e.code === 'ArrowRight') { state.paused = true; step(1 / 60); } });

const demo = { THREE, renderer, scene, camera, controls, fx, EFFECTS, CAMS, setCam, step, render, state, play, manual: false, get frog() { return frog; }, get audio() { return audio; },
  /** 連拍：觸發特效後在指定秒數各算一張，拼成一張圖送到伺服器 */
  async sheet(file, { charge, frog: showFrog = true, laserSide = true, anim, effect, cam = '近側', times = [0.03, 0.1, 0.2, 0.35, 0.6, 1], w = 640, h = 400, cols = 3, before, keep = false, crop } = {}) {
    demo.manual = true;
    if (!keep) { EFFECTS.reset(); laser.set(false); step(0); }
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    setCam(cam); if (frog) frog.visible = showFrog; if (charge !== undefined) $('charge').value = charge; state.laserSide = laserSide; if (anim) play(anim); before?.(); step(0);
    for (const e of [].concat(effect)) EFFECTS[e]();
    const out = document.createElement('canvas'); out.width = cols * w; out.height = Math.ceil(times.length / cols) * h;
    const g = out.getContext('2d'); let t = 0;
    times.forEach((tt, i) => {
      while (t < tt - 1e-6) { const d = Math.min(1 / 60, tt - t); step(d); t += d; }
      render();
      g.drawImage(canvas, (i % cols) * w, Math.floor(i / cols) * h);
      g.fillStyle = '#000'; g.font = '16px monospace'; g.fillText(`${[].concat(effect).join('+')} ${tt.toFixed(2)}s`, (i % cols) * w + 8, Math.floor(i / cols) * h + 20);
    });
    demo.manual = false; resize(); if (frog) frog.visible = true;
    return file ? demo.post(file, out) : out;
  },
  /** 把連拍結果蓋在頁面上方便截圖；show(null) 關閉 */
  show(cv) { document.getElementById('sheet')?.remove(); if (!cv) return; cv.id = 'sheet'; cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;background:#000;z-index:9'; document.body.append(cv); },
  async rows(list) {
    const cs = []; for (const r of list) cs.push(await demo.sheet(null, { w: 480, h: 300, cols: 4, times: [0.05, 0.12, 0.25, 0.45], ...r }));
    const c = document.createElement('canvas'); c.width = Math.max(...cs.map((k) => k.width)); c.height = cs.reduce((a, k) => a + k.height, 0);
    let y = 0; for (const k of cs) { c.getContext('2d').drawImage(k, 0, y); y += k.height; }
    demo.show(c); return [c.width, c.height];
  },
  async post(file, cv) { const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.9)); await fetch(`/shot?name=${file}`, { method: 'POST', body: blob }); return blob.size; },
  /** 多組連拍直向合併成一張 */
  async multi(file, rows) {
    const cs = []; for (const r of rows) cs.push(await demo.sheet(null, { w: 600, h: 375, ...r }));
    const c = document.createElement('canvas'); c.width = Math.max(...cs.map((k) => k.width)); c.height = cs.reduce((a, k) => a + k.height, 0);
    let y = 0; for (const k of cs) { c.getContext('2d').drawImage(k, 0, y); y += k.height; }
    return demo.post(file, c);
  },
};
window.demo = demo;

new GLTFLoader().load('/assets/nailong.glb', (g) => {
  frog = g.scene; frog.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  scene.add(frog);
  mixer = new THREE.AnimationMixer(frog);
  for (const c of g.animations) { clips[c.name] = c; btn('anims', c.name, () => play(c.name)); }
  play('idle');
  aura = fx.aura(frog);
  fx.prepareAfterimage(frog);
  demo.ready = true;
});

// ---- 音效（模組可能尚未完成，載入失敗時仍可測試特效） ----
let audio = null;
import('../src/audio.js').then(({ createAudio }) => {
  audio = createAudio();
  const NAMES = 'step_n step_k jump land charge belly_hit slam_up slam_land scope laser_charge shot shot_buffed bolt dash gesture hit_n hit_k door ui_hover ui_click count go win lose fall low_hp orb_cast orb_hit blink shield_on shield_block tide beam punch crit_punch well well_end heal ak ak_crit ak_reload strafe deagle slap shatter'.split(' ');
  let loopH = null;
  for (const n of NAMES) btn('sounds', n, (b) => {
    audio.unlock();
    if (n === 'laser_charge') { if (loopH) { loopH.stop(0.1); loopH = null; } else { loopH = audio.loop(n, { gain: 1 }); let r = 0; const id = setInterval(() => { if (!loopH || r > 1) return clearInterval(id); loopH.set({ rate: 1 + r }); r += 0.05; }, 45); } b.classList.toggle('on', !!loopH); } else audio.play(n);
  });
  for (const m of ['menu', 'battle', 'shinjuku', 'off']) btn('music', m, () => { audio.unlock(); audio.music(m); });
  const pick = document.createElement('input'); pick.type = 'file'; pick.accept = 'audio/*'; pick.title = '新宿自選曲';
  pick.onchange = () => { audio.unlock(); audio.setCustomMusic(pick.files[0] || null); }; $('music').append(pick);
  btn('music', '清除自選曲', () => { pick.value = ''; audio.setCustomMusic(null); });
  let held = false; btn('music', '暫停音樂', (b) => { held = !held; audio.setPaused(held); b.classList.toggle('on', held); });
  $('volume').oninput = () => audio.setVolume(+$('volume').value);
}).catch((e) => console.warn('音效模組尚未就緒', e.message));

requestAnimationFrame(loop);
