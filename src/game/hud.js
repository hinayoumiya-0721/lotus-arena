// 把戰況送到 HUD、小地圖
import { FFA } from '../rules.js';
import { SLOW, CHILL, spreadOf } from '../sim.js';
import { G, V, ui, foes, others, mates, foe, me, camera, input, clamp } from './core.js';
import { spectated, unseen } from './view.js';
import { trainHud } from './practice.js';
import { map } from './maps.js';

const PLANT = { cone: 'F 引爆爆裂球果', fruit: 'F 摘下蜜糖果實', rune: 'F 打出問號' };
const radarOrbs = [], radarCovers = new Set();

const HS = { me: null, foe: null, view: 'fp', time: 0 };
const side = () => ({ id: '', hp: 0, maxHp: 1, cd: null, cdMax: null, charge: 0, scoped: false, buffed: false });
HS.me = side(); HS.foe = side();
export function hud(f) {
  const m = G.match;
  if (G.rule === 'ffa') { ui.match.ffa(f, foes(), FFA.kills); ui.match.note(m.over || !f.dead ? '' : f.lives > 0 ? `${Math.max(1, Math.ceil(f.respawnT))} 秒後復活，還有 ${f.lives} 條命` : `已淘汰，正在觀戰：${ui.charName(spectated().id)}`); }
  if (G.rule === 'duo') { ui.match.duo(others()); ui.match.note(m.over || !f.dead ? '' : `你倒下了，正在觀戰：${ui.charName(spectated().id)}`); mateMark(f, m); }
  for (const [o, p] of [[HS.me, f], [HS.foe, foe()]]) { o.id = p.id; o.hp = p.hp; o.maxHp = p.maxHp; o.cd = p.cd; o.cdMax = p.cdMax; o.charge = p.id === 'kangshen' ? 0 : p.charge; o.scoped = p.scoped; o.buffed = p.buff > 0; o.weapon = p.weapon; o.ammo = p.ammo; o.mags = p.mags; o.reload = p.reload; o.reloadMax = (p.def[p.weapon] || p.def.pistol || p.def.ak)?.reload || 1; o.mag = (p.def[p.weapon] || p.def.pistol || p.def.ak)?.mag || 0; o.blind = p.blind; o.blindGold = p.blindGold; o.shield = p.shield; o.maxShield = p.def.shield || 1; o.slow = p.slow; o.steady = p.steady; o.safe = p.safe; o.hide = p === f && p.brush >= 0 && p.reveal <= 0; o.lost = p !== f && unseen(m, p); o.frenzy = p.frenzy; o.still = p.still; o.state = p.state; o.t = p.t; o.chantMax = p.chantMax; o.collapseT = p.collapseT; o.rage = p.rage; o.encore = p.encore; o.aegis = p.aegis; o.ward = p.ward; o.mute = p.mute; o.ctx = p.ctx; o.soaked = p.soaked; o.pace = p.pace; o.paceT = p.paceT; o.dust = p.dust; o.sleep = p.sleep; o.uSlide = p.uSlide; o.uBoost = p.uBoost; o.sun = p.sun; o.binHits = p.binHits; o.mikuBeat = p.mikuBeat; o.mikuRhythm = p.mikuRhythm; o.mikuAmp = p.mikuAmp; o.mikuHop = p.mikuHop; o.haste = p.haste; o.tea = p.tea; o.hot = p.hot; o.god = p.god; o.stride = p.stride; o.press = p.press; o.chill = p.chill; }
  const M = HS.me, D0 = f.def; M.sinceHurt = f.sinceHurt; M.sincePunch = f.sincePunch; M.chain = f.chain; M.chainT = f.chainT; M.dealt = G.dealt; M.speed = D0.speed * (f.haste > 0 ? (D0.rock ? D0.rock.fast : D0.elbow ? D0.elbow.boostMult : 1) : 1) * (f.hot && D0.mamba ? D0.mamba.speed : 1) * (f.slow > 0 ? SLOW : f.chill > 0 ? CHILL : 1) * (D0.stride && f.stride ? (f.stride > 0 ? D0.stride.fast : D0.stride.slowed) : 1) * (f.rage > 0 ? D0.rage.speed : 1) * (f.aegis > 0 ? D0.aegis.speed : 1) * (f.pace > 0 && D0.pace ? 1 + f.pace * D0.pace.bonus : 1) * (f.uBoost > 0 && D0.barrier ? D0.barrier.boostMult : 1) * (f.mikuRhythm > 0 && D0.rhythm ? D0.rhythm.speedMult : 1) * (f.state === 'spin' ? 1.24 : 1) * (f.state === 'guard' ? D0.guard.move : f.state === 'refuse' ? 0.6 : f.state === 'think' ? 0.3 : 1); M.def = D0; M.ghost = f.ghost; M.held = f.weapon === 'sniper' ? null : f.weapon;
  M.gap = f.weapon && f.weapon !== 'sniper' ? Math.tan(spreadOf(f)) * innerHeight / 2 / Math.tan(camera.fov * Math.PI / 360) : 0;   // 散布角換算成畫面像素
  input.setHot(!!D0.encore && f.encore >= D0.encore && !f.dead);
  input.setMuted(f.mute > 0 && !f.dead);
  HS.map = G.map;
  if (f.id === 'donk') input.setWeapon('spray', f.reload > 0 ? '換彈中' : `連射 ${f.ammo}`);
  else if (f.weapon === 'ak') input.setWeapon('ak', f.reload > 0 ? '換彈中' : `AK ${f.ammo}`);
  else if (f.weapon === 'deagle') input.setWeapon('deagle', f.reload > 0 ? '換彈中' : `沙鷹 ${f.ammo}`);
  else if (f.weapon) input.setWeapon(f.weapon, f.weapon === 'pistol' ? (f.reload > 0 ? '換彈中' : `手槍 ${f.ammo}`) : '按住瞄準');
  ui.setBlind(m.over ? 0 : Math.min(1, f.blind / (f.blindMax * 0.45)) * Math.min(1, f.blindMax / 0.9), f.blindGold > 0);
  HS.view = G.view; HS.time = m.time; ui.updateHUD(HS); if (G.train) trainHud();
  ui.setScope(f.scoped && G.blend < 0.3 && G.scopeT > 0.045, 0);      // 真人不用蓄力，鏡上不畫蓄力圈
  const d = !m.over && !m.frozen && f.state === 'normal' ? m.world.nearestDoor(f.pos.x, f.pos.z, f.pos.y) : null;
  ui.setPrompt(f.state === 'collapse' ? `${ui.quote(f.id, 'exhausted')} ${Math.max(0.1, f.collapseT).toFixed(1)}s` : d && !d.turning ? 'F 轉動石門' : !m.over && !m.frozen && m.nearBomb(f) ? 'F 檢查 C4' : d === null && !m.over && !m.frozen && !f.dead ? PLANT[m.nearPlant(f)?.kind] || null : null);
}
// 隊友頭上的標記：隔著牆也看得到，才不會跟對手搞混
function mateMark(f, m) {
  const q = mates()[0]; if (!q || q.dead || q.gone || f.dead || m.over) { ui.match.mate(null); return; }
  const p = q.view || q.pos, s = V(p.x, p.y + q.h + 0.42, p.z).project(camera);
  if (s.z > 1 || Math.abs(s.x) > 0.97 || Math.abs(s.y) > 0.94) ui.match.mate(null); else ui.match.mate((s.x + 1) * 50, (1 - s.y) * 50, Math.hypot(p.x - f.pos.x, p.z - f.pos.z));
}
export function radar(dt, m, f) {
  const all = others(); for (const e of all) { const s = G.spots[e.index]; s.t += dt; s.shot = Math.max(0, s.shot - dt); }
  if (map.skin !== ui.hudSkin) map.setSkin(ui.hudSkin);
  if ((G.spotN -= dt) > 0) { if (map.round) drawRadar(m, f, all); return; } G.spotN = 0.05;   // 圓形雷達會跟著轉，每格都要畫
  // 只有看得到、聽得到（9 公尺內）或對方剛開槍時才標出，失明時不更新
  const o = m.eyePos(f);
  for (const e of all) {
  const s = G.spots[e.index], dx = e.pos.x - o.x, dz = e.pos.z - o.z, d = Math.hypot(dx, dz) || 1, front = (dx * Math.sin(G.yaw) + dz * Math.cos(G.yaw)) / d > 0.45;
  s.now = m.ally(e, f) || !(f.blind > 0.4) && !unseen(m, e) && (d < 9 || s.shot > 0 || (front && (m.world.clear(o.x, o.y, o.z, e.pos.x, e.pos.y + e.h * 0.6, e.pos.z) || m.world.clear(o.x, o.y, o.z, e.pos.x, e.pos.y + e.h * 0.92, e.pos.z))));
  if (s.now) { s.t = 0; s.x = e.pos.x; s.z = e.pos.z; }
  }
  radarOrbs.length = 0;
  for (const o of m.orbs) radarOrbs.push(o);
  for (const w of m.wells) radarOrbs.push(w);
  for (const b of m.balls) radarOrbs.push({ pos: b });
  radarCovers.clear();
  for (const b of m.world.boxes) if (b.brk != null) radarCovers.add(b.brk);
  drawRadar(m, f, all);
}
function drawRadar(m, f, all) {
  map.draw({ me: f, yaw: G.yaw, foes: all.map(e => { const s = G.spots[e.index]; return { id: e.id, ally: m.ally(e, f), x: s.x, z: s.z, now: s.now, a: e.gone || (e.dead && !m.over) ? 0 : clamp(1 - (s.t - 0.5) / 2.5, 0, 1) }; }), doors: m.world.doors, nades: m.nades, orbs: radarOrbs, covers: radarCovers });
}
