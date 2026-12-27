// 每一幀的角色呈現與攝影機
import { PHASE } from '../rules.js';
import { forward, hitPart, duckOf } from '../sim.js';
import { V, G, me, clamp, lerp, live, damp, wrap, camera, audio, foes, mates } from './core.js';
import { introTime } from './match.js';
import { still } from './menu.js';
import { lasers, fx, stage } from './maps.js';
import { P, Q, D, dist2me } from './events.js';
import { drawNades, drawMagic, drawBoxes } from './props.js';
import { radar, hud } from './hud.js';
import { draw } from './render.js';

// ---------------------------------------------------------------- 畫面
const eyeP = V(), tpP = V(), fwd = V(), right = V(), pivot = V(), UP = V(0, 1, 0), end = V();
const intro = () => G.phase === PHASE.INTRO && G.phaseT < introTime() - 0.5;      // 角色特寫；最後半秒回到自己的視角
export const vmVisible = () => G.match && !G.match.over && !intro() && !me().dead && me().id !== 'nailong' && G.blend < 0.25 && !(me().scoped && G.scopeT > 0.045) && !me().falling;
// 對手躲在草叢裡，自己看不到（結束或陣亡觀戰時全部顯示）
export const unseen = (m, p) => p.index !== G.me && !m.over && !me().dead && m.hidden(me(), p);
// 惠惠放完爆裂趴在地上：第一人稱的眼睛會落在自己身體裡，所以拉到身後看爆炸，起身前再回到眼睛
const flopped = f => f.state === 'collapse' && f.collapseT > 0.34;
export function present(dt, sdt, al) {
  const m = G.match, f = me();
  const tgt = G.view === 'tp' || m.over || f.dead || flopped(f) ? 1 : 0, show = intro(), posing = show || (G.phase === PHASE.MATCH_END);
  G.blend = clamp(G.blend + Math.sign(tgt - G.blend) * dt / 0.28, 0, 1); if (Math.abs(G.blend - tgt) < 0.02) G.blend = tgt;
  G.scopeT = f.scoped ? (G.scopeT || 0) + dt : 0;
  m.fighters.forEach((p, i) => {
    const x = lerp(p.prev.x, p.pos.x, al), y = lerp(p.prev.y, p.pos.y, al), z = lerp(p.prev.z, p.pos.z, al), a = live.actors[i];
    p.view = p.view || { x, y, z }; p.view.x = x; p.view.z = z; p.view.y = p.onGround && Math.abs(y - p.view.y) < 0.6 ? damp(p.view.y, y, 26, dt) : y;
    if (i === G.me) a.setFirstPerson(G.blend < 0.3 && !show);
    // 開場：擺出選角時的招牌姿勢
    if (show) { Object.assign(still, { state: p.id === 'kangshen' && G.phaseT > 0.15 ? 'gesture' : 'normal' }); a.update(sdt, still, p.view.x, p.view.y, p.view.z, p.yaw, { won: p.id === 'nailong', select: true }); return; }
    a.update(sdt, p, p.view.x, p.view.y, p.view.z, i === G.me && !m.over ? G.yaw : (a.yawS = a.yawS === undefined ? p.yaw : a.yawS + wrap(p.yaw - a.yawS) * Math.min(1, dt * 18)), { won: posing && m.winner === i });
    if (stage.sync) { p.unseen = unseen(m, p); a.root.visible = !p.unseen; if (i === G.me) a.fade(p.brush >= 0 && !p.dead && !m.over); if (p.unseen) return; }      // 草叢：對手整個藏起來，自己變半透明
    footsteps(p, a, i, sdt);
    if (p.def.frenzy && !p.boss) live.auras[i]?.set(p.frenzy > 0 && !p.dead);      // 狂熱的光環跟著剩餘時間亮滅
  });
  updateCamera(dt, sdt, f);
  stage.sync?.(m, f.dead ? -1 : f.brush, sdt);
  // 瞄準反光（只有一個小亮點，不畫光束）
  let anyLaser = -1;
  let li = 0; m.fighters.forEach((p, i) => {
    if (p.id !== 'kangshen') return; const L = lasers[li++];
    if (p.scoped && !m.over) {
      anyLaser = i; const o = m.eyePos(p), d = forward(p.yaw, p.pitch), w = m.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 90); let t = w ? w.t : 90;
      for (const q of m.fighters) if (q !== p && !q.dead) { const hp = hitPart(o, d, q, t); if (hp) t = hp.t; }
      end.set(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
      if (i === G.me && G.blend < 0.5) { right.set(-Math.cos(G.yaw), 0, Math.sin(G.yaw)); P.copy(camera.position).addScaledVector(right, 0.12).add(Q.set(0, -0.14, 0)).addScaledVector(camera.getWorldDirection(D), 0.35); } else live.actors[i].boneWorld('muzzle', P);
      L.set(true, P, end, p.charge);
    } else L.set(false);
  });
  if (anyLaser >= 0 && anyLaser !== G.me) { const p = m.fighters[anyLaser]; live.laserSnd = live.laserSnd || audio.loop('laser_charge', { pos: p.pos, gain: 0 }); live.laserSnd?.set({ gain: 0.1 + 0.3 * p.charge, rate: 0.8 + 0.7 * p.charge, pos: anyLaser === G.me ? camera.position : p.pos }); }
  else if (live.laserSnd) { live.laserSnd.stop(0.08); live.laserSnd = null; }
  if (G.doorDust) { const d = G.doorDust, w = m.world.doors[d.id]; d.t -= sdt; d.n -= sdt; if (d.n <= 0) { d.n = 0.12; const s = Math.random() < 0.5 ? -1 : 1, r = 2 * Math.random(); fx.dust(P.set(w.x + Math.sin(w.angle) * r * s, 0.05, w.z + Math.cos(w.angle) * r * s), { count: 2, radius: 0.2, up: 0.3 }); } if (d.t <= 0) { G.doorDust = null; fx.dust(P.set(w.x, 0.1, w.z), { count: 18, radius: 2, up: 0.5 }); } }
  fx.update(sdt, camera); stage.update(sdt, m.world, camera);
  audio.setListener(camera.position, Math.atan2(camera.getWorldDirection(D).x, D.z));
  drawNades(sdt); drawMagic(m, sdt); drawBoxes(m, f); radar(dt, m, f);
  hud(f);
  if (f.id !== 'nailong') live.vm.update(sdt, f, camera, G.look);
  draw(vmVisible());
}
function footsteps(p, a, i, dt) {
  const s = Math.hypot(p.vel.x, p.vel.z); if (!p.onGround || p.state !== 'normal' || s < 1.5) return;
  const nl = p.id === 'nailong'; a.stepDist += s * dt; const L = nl ? 1.74 : 1.92;
  if (i === G.me) G.walk += (s * dt / L) * Math.PI;
  if (a.stepDist > L) { a.stepDist -= L; audio.play(nl ? 'step_n' : 'step_k', { pos: p.pos, gain: i === G.me ? 0.5 : 0.8 }); if (nl) { fx.dust(p.pos, { count: 3, radius: 0.3, up: 0.25 }); if (i !== G.me) fx.shake(0.05 * clamp(1 - dist2me(p.pos) / 9, 0, 1)); } }
}

function updateCamera(dt, sdt, f) {
  const nl = f.id === 'nailong', m = G.match, v = f.view, spd = f.onGround && f.state === 'normal' ? clamp(Math.hypot(f.vel.x, f.vel.z) / f.def.speed, 0, 1.2) : 0;
  G.bobA = damp(G.bobA || 0, spd * (f.scoped ? 0.25 : 1), 9, dt);
  // 落地下沉彈簧
  G.dipV += (-G.dip * 170 - G.dipV * 17) * dt; G.dip += G.dipV * dt; G.dip = clamp(G.dip, -0.5, 0.3);
  G.kick = damp(G.kick, 0, 14, dt);
  const w = G.walk, bob = G.bobA, wob = nl ? 1 : 0.45;
  const yaw = G.yaw, pitch = clamp(G.pitch + G.kick, -1.5, 1.5);
  fwd.set(Math.sin(yaw), 0, Math.cos(yaw)); right.set(-Math.cos(yaw), 0, Math.sin(yaw));
  const down = Math.max(0, Math.sin(-pitch));
  eyeP.set(v.x, v.y + f.def.eye - (G.duck = damp(G.duck || 0, f.state === 'collapse' ? 0 : duckOf(f), 45, dt)) + G.dip - Math.abs(Math.cos(w)) * 0.055 * bob * wob, v.z).addScaledVector(fwd, 0.06 + (nl ? 0.20 : 0.12) * down).addScaledVector(right, Math.sin(w) * 0.05 * bob * wob);
  if (f.state === 'slamLand' || f.state === 'slamFall') eyeP.y += 0.12;
  G.lean = damp(G.lean || 0, f.def.ball && !f.onGround && f.state === 'normal' && (f.throwT > 0 || f.cd.primary > f.def.cd.primary - 0.3) ? 1 : 0, 12, dt); eyeP.addScaledVector(fwd, -0.16 * G.lean); eyeP.y += 0.12 * G.lean;      // 牢大滯空投籃：鏡頭往後上方拉一點
  G.lunge = damp(G.lunge || 0, f.state === 'charge' ? 1 : 0, 14, dt); eyeP.y += 0.30 * G.lunge * (nl ? 1 : 0);
  // 第三人稱
  let dist = nl ? 5.0 : 4.0, side = nl ? 0.45 : 0.62, high = nl ? 1.5 : 1.45;
  if (f.scoped) { dist = 1.9; side = 0.6; }
  // 收尾時的主角：K.O. 看倒下的人（掉下去就看贏家），整場結束看贏家；大亂鬥被擊倒時跟著擊倒自己的人
  const wn = m.over ? m.fighters[m.winner] : null, end = m.over && G.phase !== PHASE.FIGHT, watch = !m.over && f.dead ? spectated() : null;
  if (m.over) { const last = m.fighters[m.loser], l = G.rule === 'duo' && last && !last.gone && !last.falling ? last : m.fighters.find(q => q.dead && !m.ally(q, wn) && !q.gone && !q.falling), g = G.phase === PHASE.MATCH_END || !l ? wn : l, p = g.view || g.pos; pivot.set(p.x, Math.max(p.y, 0) + (G.phase === PHASE.MATCH_END ? 0.55 : 0.75), p.z); }
  else if (watch) pivot.set(watch.view.x, watch.view.y + 1.45, watch.view.z);
  else pivot.set(v.x, v.y + high + G.dip * 0.4 - G.duck * 0.4, v.z);
  G.tpDist = damp(G.tpDist || dist, dist, 10, dt); G.tpSide = damp(G.tpSide ?? side, side, 10, dt);
  const cp = Math.cos(pitch), dx = fwd.x * cp, dy = Math.sin(pitch), dz = fwd.z * cp;
  if (intro()) { introCam(m); return; }
  if (m.over) {
    if (end && !G.endCam) G.endYaw = G.phase === PHASE.MATCH_END ? clearYaw(m.world, wn.yaw + Math.PI - 0.35, 4.3) : Math.atan2(pivot.x - camera.position.x, pivot.z - camera.position.z);
    const a = G.endYaw = (G.endYaw ?? yaw) + dt * (G.phase === PHASE.MATCH_END ? 0.12 : 0.3), r = (G.phase === PHASE.MATCH_END ? 3.9 : 3.5) * (camera.aspect < 1 ? 1.35 : 1);
    tpP.set(pivot.x - Math.sin(a) * r, pivot.y + 0.75, pivot.z - Math.cos(a) * r); clipCam(m.world, pivot, tpP);
    G.endCam = G.endCam || camera.position.clone(); G.endCam.lerp(tpP, 1 - Math.exp(-(G.phase === PHASE.MATCH_END ? 7 : 5) * dt));
    camera.position.copy(G.endCam); camera.up.set(0, 1, 0); camera.lookAt(pivot.x, pivot.y - (G.phase === PHASE.MATCH_END ? 0 : 1.1), pivot.z); G.fov = damp(G.fov, 55, 3, dt);
    camera.fov = G.fov; camera.updateProjectionMatrix(); camera.position.add(fx.shakeOffset); return;
  }
  G.endCam = null; G.endYaw = undefined;
  Q.copy(pivot).addScaledVector(right, G.tpSide); clipCam(m.world, pivot, Q, 0.2);
  tpP.set(Q.x - dx * G.tpDist, Q.y - dy * G.tpDist + 0.15, Q.z - dz * G.tpDist); clipCam(m.world, Q, tpP);
  const b = G.blend * G.blend * (3 - 2 * G.blend);
  camera.position.lerpVectors(eyeP, tpP, b);
  G.roll = damp(G.roll, (nl ? 0.042 : 0.008) * Math.sin(w) * bob * (1 - b) - (G.in?.moveX || 0) * (nl ? 0.012 : 0.018) * (1 - b), 12, dt);
  camera.rotation.set(pitch, yaw + Math.PI, G.roll + fx.shakeRoll * (0.6 + 0.4 * (1 - b)), 'YXZ');
  camera.position.addScaledVector(fx.shakeOffset, 0.6 + 0.4 * b);
  let fov = lerp(78, 64, b);
  if (f.scoped) fov = b > 0.5 ? lerp(50, 40, f.charge) : G.scopeT > 0.02 ? lerp(34, 24, f.charge) : 48;
  fov += 5 * (G.lean || 0); if (f.state === 'charge' || f.state === 'dash' || f.state === 'elbow' || f.state === 'plunge') fov += 13; else if (f.state === 'darkin' && f.t < f.def.darkin.at) fov += 8; else if (f.god > 0) fov += 4; else if (f.state === 'soar') fov += 8; else if (f.state === 'slide' || f.uSlide > 0) fov += 9;
  if (camera.aspect < 1) fov = Math.min(100, fov * 1.25);
  G.fov = damp(G.fov, fov, f.scoped ? 38 : 22, dt); camera.fov = G.fov; camera.updateProjectionMatrix();
}
// 倒地等待復活或觀戰時看的對象
export function spectated() {
  const pal = mates().find(q => !q.dead); if (pal) return pal;      // 2v2：看隊友
  const k = G.match.fighters[G.killer]; if (k && !k.dead && k !== me()) return k;
  return G.match.fighters.find(q => q !== me() && !q.dead) || me();
}
// 開場特寫：先對手、最後自己；每一鏡緩慢推近
function introCam(m) {
  const list = [...foes(), ...mates(), me()].slice(G.series.round > 1 ? -1 : 0), T = introTime() - 0.5, n = list.length, k = Math.min(n - 1, Math.floor(G.phaseT / T * n)), t = clamp(G.phaseT / T * n - k, 0, 1), f = list[k], p = f.view || f.pos;
  const big = f.id === 'nailong' ? 1.12 : 1, tall = camera.aspect < 1 ? 1.5 : 1, e = 1 - (1 - t) ** 2, a = f.yaw + (k % 2 ? 1 : -1) * lerp(0.62, 0.3, e), r = lerp(3.5, 2.75, e) * big * tall;
  pivot.set(p.x, p.y + 0.72 * big, p.z); tpP.set(p.x + Math.sin(a) * r, p.y + 1.15, p.z + Math.cos(a) * r); clipCam(m.world, pivot, tpP);
  camera.position.copy(tpP); camera.up.set(0, 1, 0); camera.lookAt(pivot); camera.fov = 46; camera.updateProjectionMatrix(); G.fov = 75;
}
// 結算鏡頭：贏家正面被牆或掩體擋住時，往兩側找第一個沒有遮擋的角度（鏡頭會慢慢往增加的方向轉，兩端都要淨空）
function clearYaw(world, yaw, r) {
  const room = a => { D.set(-Math.sin(a) * r, 0.75, -Math.cos(a) * r).normalize(); return world.raycast(pivot.x, pivot.y, pivot.z, D.x, D.y, D.z, r)?.t ?? r; };
  let best = yaw, far = 0;
  for (const o of [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8, 2.4, -2.4, 3.1]) { const t = Math.min(room(yaw + o), room(yaw + o + 0.4)); if (t >= r) return yaw + o; if (t > far) { far = t; best = yaw + o; } }
  return best;
}
function clipCam(world, from, to, pad = 0.25) {
  D.copy(to).sub(from); const L = D.length(); if (L < 1e-3) return; D.divideScalar(L);
  const h = world.raycast(from.x, from.y, from.z, D.x, D.y, D.z, L + pad); if (h) to.copy(from).addScaledVector(D, Math.max(0.05, h.t - pad));
}
