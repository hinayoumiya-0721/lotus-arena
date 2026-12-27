// 選角畫面的角色與鏡頭
import * as THREE from 'three';
import { Actor } from '../actor.js';
import { PHASE } from '../rules.js';
import { G, menuPool, gltfs, ui, live, input, audio, camera, lerp } from './core.js';
import { stage, useMap } from './maps.js';
import { mapKey, ensureGlb } from './assets.js';
import { clearMatch, setPhase } from './match.js';
import { CHARS } from '../ui/content.js';

// ---------------------------------------------------------------- 選角
// 選角時只顯示正在選的那一位，站在畫面正中央
export let menuActors = [], menuSeq = 0;
export const MENU = { lotus: { x: -13.6, z: 0 }, shinjuku: { x: -3, z: 0 }, sand_citadel: { x: -5.4, z: 7.5 }, emerald_rift: { x: -4.1, z: 1.3, y: 0.4 }, tokyo_dome_live: { x: 0, z: 0, y: 1.6 }, training: { x: 1, z: 0 } };
// 角色腳下的光環與身後的柔光：顏色跟著角色換，讓主角從背景跳出來
export const GLOW_COL = { nailong: 0xffc21f, kangshen: 0xff2d44, jiyue: 0x0088ff, niko: 0x55d873, faker: 0xffa62e, slash_fighter: 0xff1e3c, donk: 0xdfe9ff, arcane_mage: 0xff4422, iron_warrior: 0x38e0d0, melody_support: 0xffc23d, defense_dragon: 0xb79aff, misumi_uika: 0xb05cff, bin_toplaner: 0x38d8ff, hatsune_miku: 0x39c5bb, lao_da: 0x9a4dff, theshy_top: 0xff2a3c };
export const menuGlow = (() => {
  const col = { value: new THREE.Color() }, k = { value: 0 }, t = { value: 0 }, grp = new THREE.Group(); grp.visible = false;
  const mk = (geo, frag) => new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, uniforms: { col, k, t },
    vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform vec3 col; uniform float k,t; void main(){ float r=length(u), a=0.; ' + frag + ' gl_FragColor=vec4(col*a,1.); }' }));
  const ring = mk(new THREE.PlaneGeometry(3.4, 3.4), 'float g=atan(u.y,u.x); float R=mix(.5,.86,k); a=(1.-smoothstep(0.,.035,abs(r-R)))*.9+(1.-smoothstep(0.,.016,abs(r-R*.88)))*step(.35,fract(g*3.8197+t*.12))*.7+exp(-r*r*7.)*.35; a*=k*(1.-smoothstep(.93,1.,r));');
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.025;
  const back = mk(new THREE.PlaneGeometry(5.4, 4.6), 'a=pow(max(0.,1.-r),1.8)*.34*k;'); back.rotation.y = -Math.PI / 2; back.position.set(0.95, 1.15, 0);
  grp.add(ring, back); let last = null;
  return { hide() { grp.visible = false; }, update(p, time, id) {
    if (G.mode !== 'select' || !id) { grp.visible = false; return; }
    if (grp.parent !== stage.scene) stage.scene.add(grp);
    grp.visible = true; grp.position.set(p.x, p.y || 0, p.z); if (last !== id) { last = id; col.value.set(GLOW_COL[id]); }
    t.value = time; const q = Math.min(1, time / 0.45); k.value = 1 - (1 - q) ** 3;
  } };
})();
export const still = { vel: { x: 0, y: 0, z: 0 }, state: 'normal', onGround: true, scoped: false, pitch: 0, air: 0, pos: { x: 0, y: 0, z: 0 } };
function syncMenuLed(char, foe) {
  stage?.setRoster?.([char, foe].filter(Boolean).map(cid => ({ id: cid, name: ui.charName(cid), role: CHARS[cid]?.role || '', color: GLOW_COL[cid] || 0x28f2ff })), 'duel');
}
function applyMenuActor(id, m) {
  if (id !== menuActors[0]?.id) G.menuPick = 0;
  for (const a of menuActors) a.root.visible = false;
  useMap(m);
  const a = menuPool[id] ??= new Actor(gltfs[id], id); a.root.visible = true; stage.scene.add(a.root); menuActors = [a];
  syncMenuLed(G.char, G.foe);
}
export function menuPose({ char, foe, map: m, show }) {
  const id = show || char, mk = mapKey(m), seq = ++menuSeq;
  G.char = char; G.foe = foe;
  if (gltfs[id] && gltfs[mk]) { applyMenuActor(id, m); return; }
  Promise.all([ensureGlb(id), ensureGlb(mk)]).then(() => {
    if (seq === menuSeq && G.mode === 'select') applyMenuActor(id, m);
  }).catch(e => { if (seq === menuSeq) ui.toast('載入失敗：' + e.message); });
}
export function toMenu(sel = ui.selection) {
  clearMatch(); setPhase(PHASE.SELECT); G.train = null; G.role = null; live.replica = null; live.bgTick?.stop(); live.bgTick = null; G.mode = 'select'; G.paused = false; G.menuT = 0;
  menuPose(sel); input.setActive(false); input.unlock(); ui.showPause(false); ui.showSelect(sel); audio.music('menu');
}
// 在人物旁邊的空白處按住左右拖曳，可以轉動人物；放開後帶一點慣性，點兩下轉回正面
export const spin = { yaw: 0, v: 0, x: 0, id: -1 };
export function spinMenu(dt) {
  if (spin.id < 0 && spin.v) { spin.yaw += spin.v * dt; spin.v *= Math.exp(-4 * dt); if (Math.abs(spin.v) < 0.02) spin.v = 0; }
  return spin.yaw;
}
const onStage = e => G.mode === 'select' && (e.target?.id === 'ui' || e.target?.id === 'game');
addEventListener('pointerdown', e => { if (!onStage(e) || !e.isPrimary || e.button > 0) return; Object.assign(spin, { id: e.pointerId, x: e.clientX, at: e.timeStamp, v: 0 }); });
addEventListener('pointermove', e => {
  if (e.pointerId !== spin.id) return; if (G.mode !== 'select' || (e.pointerType === 'mouse' && !(e.buttons & 1))) { spin.id = -1; spin.v = 0; return; }
  const d = (e.clientX - spin.x) * 0.011, t = Math.max(0.008, (e.timeStamp - spin.at) / 1000); spin.x = e.clientX; spin.at = e.timeStamp; spin.yaw += d; spin.v = Math.max(-9, Math.min(9, spin.v * 0.6 + d / t * 0.4));
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (e.pointerId !== spin.id) return; spin.id = -1; if (e.timeStamp - spin.at > 80) spin.v = 0; });
addEventListener('dblclick', e => { if (onStage(e)) spin.yaw = spin.v = 0; });
export function placeMenuCamera(k) {
  if (G.camReset) { G.camReset = false; k = 1; }
  const t = G.menuT || 0, asp = camera.aspect, tall = asp < 1, big = menuActors[0]?.id === 'nailong' ? 1.18 : 1, p = MENU[G.map], gy = p.y || 0;
  const back = (tall ? 4.6 : 4.5) * big, px = p.x - back + Math.sin(t * 0.25) * 0.06, side = tall ? 0 : 0.26 * camera.aspect * big, pz = p.z - side + Math.sin(t * 0.2) * 0.12;      // 橫向時左側有選角面板與介紹，人物往右站一點
  camera.position.set(lerp(camera.position.x, px, k), gy + (tall ? 0.9 * big : 1.25), lerp(camera.position.z, pz, k));
  // 直向時角色放在上半部，下半部留給選單
  camera.up.set(0, 1, 0); camera.lookAt(p.x, gy + (tall ? 0.42 * big : 0.7 * big), p.z - side);
  menuGlow.update(p, G.menuPick || 0, menuActors[0]?.id);
  camera.fov = 36; camera.updateProjectionMatrix();
}
