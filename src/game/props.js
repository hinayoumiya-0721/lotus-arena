// 場上物件：閃光彈、法術、碰撞箱線框
import * as THREE from 'three';
import { hitboxes } from '../sim.js';
import { forward } from '../sim.js';
import { blade } from '../sim/shy.js';
import { gltfs, G, nadeMeshes, ui, live, camera } from './core.js';
import { stage, boltFx, slashFx, fugaFx, shrineFx, guardFx, orbFx, wellFx, shieldFx, mboltFx, runeFx, chantFx, bulwarkFx, noteFx, aegisFx, waveFx, charmFx, beatFx, tokenFx, policyFx, domainFx, muteFx, binSpinFx, binSunFx, leekFx, mikuBeatFx, mikuSonicFx, rockFx, ballFx, landingFx, mambaFx, spearFx, bladeFx, warFx, fx, boxLines } from './maps.js';
import { P } from './events.js';

// ---------------------------------------------------------------- 閃光彈、碰撞箱、小地圖
export let nadeGeo = null, nadeMat = null;
export function buildNade(id = 'kangshen') {
  gltfs[id].scene.traverse(o => {
    if (nadeGeo || !o.isMesh || !/[KD]_Flash/.test(o.name + ' ' + (o.parent?.name || ''))) return;
    nadeGeo = o.geometry.clone(); for (const n of ['skinIndex', 'skinWeight']) nadeGeo.deleteAttribute(n);
    nadeGeo.center(); nadeMat = o.material.clone();
  });
}
export function drawNades(dt) {
  const seen = new Set();
  for (const n of G.match.nades) {
    seen.add(n.id); let m = nadeMeshes.get(n.id);
    if (!m) { m = new THREE.Mesh(nadeGeo, nadeMat); m.castShadow = true; m.scale.setScalar(1.35); stage.scene.add(m); nadeMeshes.set(n.id, m); }
    m.position.set(n.pos.x, n.pos.y, n.pos.z); const v = Math.hypot(n.vel.x, n.vel.y, n.vel.z); m.rotation.x += v * dt * 1.3; m.rotation.z += v * dt * 0.7;
  }
  for (const [id, m] of nadeMeshes) if (!seen.has(id)) { stage.scene.remove(m); nadeMeshes.delete(id); }
}
export function drawMagic(m, dt = 1 / 60) {
  // 鋼鐵戰士：舉盾光牆、狂怒時刀刃飄火花
  let bn = 0; m.fighters.forEach((f, i) => {
    if (!f.def.guard) return;
    const mine = i === G.me && G.blend < 0.5;
    if (bn < bulwarkFx.length) bulwarkFx[bn++].set((f.state === 'guard' || f.state === 'ram') && !f.dead, f.view, f.yaw, f.charge, mine);
    if (f.rage > 0 && !f.dead && !mine && Math.random() < 0.5) fx.bladeEmber(live.actors[i].boneWorld(Math.random() < 0.5 ? 'tip_L' : 'tip_R', P));
  });
  while (bn < bulwarkFx.length) bulwarkFx[bn++].set(false);
  // 旋律歌者：音符、護罩、音浪、節奏圈；魅惑標記任何人頭上都可能出現
  const notes = m.orbs.filter(b => b.kind === 'note' || b.kind === 'chord');
  for (let i = 0; i < noteFx.length; i++) { const b = notes[i]; noteFx[i].set(!!b, b?.pos, b?.vel, b?.kind === 'chord'); }
  for (let i = 0; i < waveFx.length; i++) { const w = m.waves?.[i]; waveFx[i].set(!!w, w?.pos, w?.yaw, w?.go, w?.range, w?.big); }
  for (let i = 0; i < charmFx.length; i++) {
    const f = m.fighters[i], out = !f || f.dead || f.gone, mine = i === G.me && G.blend < 0.5, sing = !out && !!f.def.note;
    charmFx[i].set(!out && f.state === 'charm' && !mine, f?.view, f?.h);
    aegisFx[i].set(sing && f.aegis > 0, f?.view, sing ? f.ward / f.def.aegis.absorb : 1, mine);
    beatFx[i].set(sing && !f.unseen && f.pos.y > -3, f?.view, f?.encore);
  }
  // 防禦龍：能量針、對話框護盾、領域陣；沉默提示框任何人頭上都可能出現
  const tokens = m.orbs.filter(b => b.kind === 'token');
  for (let i = 0; i < tokenFx.length; i++) { const b = tokens[i]; tokenFx[i].set(!!b, b?.pos, b?.vel); }
  // 奶蛙：滾石、加速時腳邊揚塵
  const stones = m.orbs.filter(b => b.kind === 'rock');
  for (let i = 0; i < rockFx.length; i++) { const b = stones[i]; rockFx[i].set(!!b, b?.pos, b?.vel); }
  for (const f of m.fighters) if (f.haste > 0 && f.def.rock && f.onGround && !f.dead && Math.random() < 0.5) fx.hasteDust(f.view);
  let pn = 0; m.fighters.forEach((f, i) => {
    const mine = i === G.me && G.blend < 0.5, up = !f.dead && !f.gone && f.pos.y > -3;
    muteFx[i]?.set(up && f.mute > 0 && !mine && !f.unseen, f.view, f.h, f.mute);
    if (!f.def.refuse || pn >= policyFx.length) return;
    policyFx[pn].set(up && f.state === 'refuse', f.view, f.yaw, f.pitch, f.def.eye, mine);
    domainFx[pn++].set(up && f.state === 'think' && f.t < f.def.think.at + 0.12, f.view, f.h, f.def.think.radius + (f.boss ? 1.5 : 0), f.t / f.def.think.at, mine);
  });
  while (pn < policyFx.length) { policyFx[pn].set(false); domainFx[pn++].set(false); }
  for (let i = m.fighters.length; i < muteFx.length; i++) muteFx[i].set(false);
  const orbs = m.orbs.filter(b => !b.kind), bolts = m.orbs.filter(b => b.kind === 'bolt'), slashes = m.orbs.filter(b => b.kind === 'slash'), fugas = m.orbs.filter(b => b.kind === 'fuga'), mbolts = m.orbs.filter(b => b.kind === 'mbolt');
  for (let i = 0; i < boltFx.length; i++) { const b = bolts[i]; boltFx[i].set(!!b, b?.pos, b?.vel); }
  for (let i = 0; i < slashFx.length; i++) { const b = slashes[i]; slashFx[i].set(!!b, b?.pos, b?.vel, b?.tilt || 0); }
  for (let i = 0; i < fugaFx.length; i++) { const b = fugas[i]; fugaFx[i].set(!!b, b?.pos, b?.vel); }
  for (let i = 0; i < mboltFx.length; i++) { const b = mbolts[i]; mboltFx[i].set(!!b, b?.pos, b?.vel); }
  for (let i = 0; i < runeFx.length; i++) { const r = m.runes?.[i]; runeFx[i].set(!!r, r?.pos, r?.radius, r?.t); }
  let cn = 0; m.fighters.forEach((f) => { if (f.def.meteor && f.state === 'chant' && cn < chantFx.length) chantFx[cn++].set(true, f.castPos, f.def.meteor.radius + (f.boss ? 1.2 : 0), f.t / (f.chantMax || f.def.meteor.chant)); });
  while (cn < chantFx.length) chantFx[cn++].set(false);
  let sn = 0; m.fighters.forEach((f) => { if (f.def.shrine && f.state === 'shrine' && f.t >= f.def.shrine.at && f.t < f.def.shrine.endAt && sn < shrineFx.length) shrineFx[sn++].set(true, f.view, f.yaw, f.def.shrine.endAt - f.t, f.def.shrine.radius, f.index === G.me && G.blend < 0.45); });
  while (sn < shrineFx.length) shrineFx[sn++].set(false);
  for (let i = 0; i < guardFx.length; i++) { const w = m.walls[i], s = w && m.fighters[w.owner].def.wall; guardFx[i].set(!!w, w?.pos, w?.yaw, w ? (s.range - w.go) / s.speed : 0, w?.owner === G.me && G.blend < 0.5); }
  for (let i = 0; i < orbFx.length; i++) { const b = orbs[i]; orbFx[i].set(!!b, b?.pos, b?.vel); }
  for (let i = 0; i < wellFx.length; i++) { const w = m.wells[i]; wellFx[i].set(!!w, w?.pos, w ? 1 - w.t / m.fighters[w.owner].def.well.time : 0); }
  let n = 0; m.fighters.forEach((f, i) => { if (f.def.shield) shieldFx[n++].set(f.shield > 0, P.set(f.view.x, f.view.y + 0.95, f.view.z), 1, i === G.me && G.blend < 0.4); });
  let spn = 0, ssn = 0; m.fighters.forEach((f, i) => {
    if (!f.def.bristle) return;
    const mine = i === G.me && G.blend < 0.5, alive = !f.dead && !f.gone;
    if (spn < binSpinFx.length) binSpinFx[spn++].set(alive && (f.state === 'spin' || f.state === 'leap'), f.view, mine);
    if (ssn < binSunFx.length) binSunFx[ssn++].set(alive && (f.state === 'sun' || f.sun > 0), f.view, f.state === 'sun', mine);
  });
  while (spn < binSpinFx.length) binSpinFx[spn++].set(false);
  while (ssn < binSunFx.length) binSunFx[ssn++].set(false);
  // 初音未來：高速旋轉大蔥、腳下青色音符節奏環、超高速電子音浪
  const leeks = m.orbs.filter(b => b.kind === 'leek');
  for (let i = 0; i < leekFx.length; i++) { const b = leeks[i]; leekFx[i].set(!!b, b?.pos, b?.vel, !!b?.amp); }
  let mbn = 0, msn = 0;
  m.fighters.forEach((f, i) => {
    if (!f.def.leek) return;
    const mine = i === G.me && G.blend < 0.5, alive = !f.dead && !f.gone;
    if (mbn < mikuBeatFx.length) mikuBeatFx[mbn++].set(alive && !f.unseen && f.pos.y > -3, f.view, f.mikuBeat || 0, f.mikuRhythm > 0 || f.mikuAmp > 0);
    if (msn < mikuSonicFx.length) {
      const on = alive && f.state === 'sonic';
      if (on) {
        const d = forward(mine ? G.yaw : f.yaw, mine ? G.pitch : f.pitch);
        const o = mine ? { x: camera.position.x + d.x * 0.55, y: camera.position.y + d.y * 0.55 - 0.14, z: camera.position.z + d.z * 0.55 } : m.eyePos(f);
        const w = m.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, f.def.sonic.range, true);
        const len = w ? w.t : f.def.sonic.range;
        mikuSonicFx[msn++].set(true, o, { x: o.x + d.x * len, y: o.y + d.y * len, z: o.z + d.z * len }, !!f.mikuSonicAmp);
      } else mikuSonicFx[msn++].set(false);
    }
  });
  while (mbn < mikuBeatFx.length) mikuBeatFx[mbn++].set(false);
  while (msn < mikuSonicFx.length) mikuSonicFx[msn++].set(false);
  // 牢大：籃球、墜擊落點、曼巴氣場
  const hoops = m.orbs.filter(b => b.kind === 'ball');
  for (let i = 0; i < ballFx.length; i++) { const b = hoops[i]; ballFx[i].set(!!b, b?.pos, b?.vel, b?.air); }
  for (let i = 0; i < landingFx.length; i++) {
    const f = m.fighters[i], s = f?.def.air, up = !!s && !f.dead && !f.gone && (f.state === 'soar' || f.state === 'plunge');
    landingFx[i].set(up && !!f.castPos, f?.castPos, s?.radius, up ? (f.state === 'plunge' ? 1 : f.t / (s.rise + s.hang)) : 0, dt);
    if (up && !(i === G.me && G.blend < 0.5)) fx.soarTrail(f.view, f.state === 'plunge');
    mambaFx[i].set(!!f?.hot && !f.dead && !f.gone && !f.unseen && f.pos.y > -3, f?.view, i === G.me && G.blend < 0.5, dt);
  }
  // TheShy：長矛、暗裔利刃甜區、腳下戰痕
  const lances = m.orbs.filter(b => b.kind === 'spear');
  for (let i = 0; i < spearFx.length; i++) { const b = lances[i]; spearFx[i].set(!!b, b?.pos, b?.vel); }
  for (let i = 0; i < bladeFx.length; i++) {
    const f = m.fighters[i], s = f?.def.darkin, up = !!s && !f.dead && !f.gone && !f.unseen, z = s && blade(f);
    bladeFx[i].set(up && f.state === 'darkin' && f.t < s.at + 0.06, f?.view, f?.yaw, z?.range, z?.sweet, s?.cos, s ? f.t / s.at : 0);
    warFx[i].set(up && f.god > 0 && f.pos.y > -3, f?.view, i === G.me && G.blend < 0.5, dt);
  }
  fx.syncUika?.(m, dt);
}
const PART_COL = { head: [1, 0.12, 0.16], body: [1, 0.78, 0.1], limb: [0.2, 0.65, 1] };
const EDGE = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];   // 八個角的十二條邊
export function makeBoxLines() {
  const g = new THREE.BufferGeometry(), n = 8 * 24;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, toneMapped: false })); l.frustumCulled = false; l.visible = false; stage.scene.add(l); return l;
}
export function drawBoxes(m, me) {
  m.fighters.forEach((f, i) => {
    const l = boxLines[i]; l.visible = ui.settings.boxes && !f.gone && !f.dead && !f.unseen && !(f === me && G.blend < 0.5); if (!l.visible) return;
    const p = l.geometry.attributes.position, c = l.geometry.attributes.color; let k = 0;
    for (const b of hitboxes(f)) for (const e of EDGE) { p.setXYZ(k, b[1 + (e & 1)], b[3 + ((e >> 1) & 1)], b[5 + ((e >> 2) & 1)]); c.setXYZ(k++, ...PART_COL[b[0]]); }
    l.geometry.setDrawRange(0, k); p.needsUpdate = c.needsUpdate = true;
    // 碰撞箱的 x 是角色右方（模型 -X），所以鏡射 x
    l.position.set(f.view.x, f.view.y, f.view.z); l.rotation.y = f.yaw; l.scale.x = -1;
  });
}
