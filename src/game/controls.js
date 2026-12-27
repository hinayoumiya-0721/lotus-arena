// 玩家操作：讀取輸入、預先輸入、輔助瞄準
import { PHASE } from '../rules.js';
import { DT } from '../sim.js';
import { input, me, G, lerp, wrap, clamp, EDGES, ui, audio, V, camera, foes } from './core.js';
import { pause } from './loop.js';
import { stepSong } from './songs.js';

export function readInput(dt) {
  const i = input.poll(), f = me();
  G.in = i;
  const zoom = f.scoped ? lerp(0.68, 0.48, f.charge) : 1;
  G.look.x = i.lookX; G.look.y = i.lookY;
  if (!G.match.over && !G.match.frozen) { G.yaw = wrap(G.yaw - i.lookX * zoom); G.pitch = clamp(G.pitch + i.lookY * zoom, -1.42, 1.35); }
  if (G.soar && f.state === 'soar' && f.t < f.def.air.rise + 0.08) { const o = G.match.eyePos(f), d = Math.max(1.4, Math.hypot(G.soar.x - o.x, G.soar.z - o.z)); G.pitch = lerp(G.pitch, clamp(Math.atan2(G.soar.y - o.y, d), -1.3, 0), Math.min(1, dt * 13)); }      // 升空時自動俯瞰起跳前瞄的落點，到頂後交還滑鼠
  else if (G.soar && f.state === 'crash') G.pitch = lerp(G.pitch, G.soar.pitch, Math.min(1, dt * 11));      // 落地後把視線抬回來
  for (const k of EDGES) if (i[k]) G.pending[k] = i[k];
  if (i.jump && !G.jumpWas) G.jumpBuf = 0.14; G.jumpWas = i.jump;
  if (i.hPressed) ui.toast(ui.toggleBoxes() ? '碰撞箱：紅＝頭、黃＝身體、藍＝手腳' : '碰撞箱已隱藏');
  if (i.song) ui.toast('♪ ' + stepSong(i.song));
  if (i.vPressed && G.phase === PHASE.FIGHT) { G.view = G.view === 'fp' ? 'tp' : 'fp'; audio.play('ui_hover'); }
  if (i.escPressed && G.phase !== PHASE.MATCH_END) pause();
}
// 預先輸入：技能差一點才能用時先記住，條件一到就放出來；冷卻還很久則回饋「還不能用」
const BUFFER = 0.2, dodgeKey = i => i.secondaryPressed || i.shiftPressed;
const SKILLS = {   // 技能欄: [是否按下, 送出方式]
  nailong: { primary: [i => i.primaryPressed || i.shiftPressed, 'primaryPressed'], secondary: [i => i.secondaryPressed, 'secondaryPressed'], e: [i => i.ePressed || i.slot === 3, 'ePressed'], g: [i => i.gPressed || i.slot === 4, 'gPressed'] },
  kangshen: { secondary: [dodgeKey, 'secondaryPressed'], g: [i => i.gPressed || i.slot === 4, 'gPressed'], e: [i => i.ePressed, 'ePressed'] },
  jiyue: { primary: [i => i.slot === 1, 1], secondary: [i => dodgeKey(i) || i.slot === 2, 2], g: [i => i.gPressed || i.slot === 3, 3], e: [i => i.ePressed || i.slot === 4, 4] },
  niko: { secondary: [dodgeKey, 'secondaryPressed'] },
  donk: { secondary: [dodgeKey, 'secondaryPressed'], e: [i => i.ePressed || i.slot === 3, 'ePressed'], g: [i => i.gPressed || i.slot === 4, 'gPressed'] },
  faker: { secondary: [i => dodgeKey(i) || i.slot === 2, 2], e: [i => i.ePressed || i.slot === 3, 3], g: [i => i.gPressed || i.slot === 4, 4] },
  slash_fighter: { secondary: [i => dodgeKey(i) || i.slot === 2, 2], e: [i => i.ePressed || i.slot === 3, 3] },
  iron_warrior: { secondary: [i => dodgeKey(i) || i.slot === 2, 2], e: [i => i.ePressed || i.slot === 3, 3] },
  melody_support: { secondary: [i => dodgeKey(i) || i.slot === 2, 2], e: [i => i.ePressed || i.slot === 3, 3] },
  defense_dragon: { secondary: [i => dodgeKey(i) || i.slot === 2, 2], e: [i => i.ePressed || i.slot === 3, 3] },
  arcane_mage: { secondary: [i => dodgeKey(i) || i.slot === 2, 2], e: [i => i.ePressed || i.slot === 3, 3] },
  misumi_uika: { secondary: [i => dodgeKey(i) || i.slot === 2, 2], e: [i => i.ePressed || i.slot === 3, 3] },
  bin_toplaner: { secondary: [i => dodgeKey(i) || i.slot === 2, 2], e: [i => i.ePressed || i.slot === 3, 3] },
  hatsune_miku: { secondary: [i => dodgeKey(i) || i.slot === 2, 2], e: [i => i.ePressed || i.slot === 3, 3] },
  lao_da: { secondary: [i => dodgeKey(i) || i.slot === 2, 2], e: [i => i.ePressed || i.slot === 3, 3] },
  theshy_top: { secondary: [i => dodgeKey(i) || i.slot === 2, 2], e: [i => i.ePressed || i.slot === 3, 3] },
};
const canUse = (f, k) => f.cd[k] <= 0 && (f.state === 'normal' || (f.id === 'kangshen' && k === 'secondary' && f.state === 'gesture') || (f.id === 'donk' && k === 'e' && f.state === 'slide') || (f.id === 'iron_warrior' && k === 'e' && f.state === 'guard') || (f.id === 'bin_toplaner' && k === 'e' && f.state === 'spin') || (k === 'secondary' && f.state === 'descend' && f.t > 0.2))
  && (f.id === 'kangshen' ? (k !== 'g' || f.busy <= 0) && (k !== 'e' || f.onGround) : f.throwT <= 0 || k === 'secondary' || k === 'e');
function bufferSkills(it, f) {
  if (G.match.frozen || f.dead) return;
  for (const [k, [pressed, send]] of Object.entries(SKILLS[f.id])) {
    if (f.mute > 0 && (k === 'secondary' || k === 'e')) { G.buf[k] = 0; if (pressed(it)) { ui.deny(k); audio.play('muted', { gain: 0.6 }); ui.toast(`已達使用上限：再等 ${f.mute.toFixed(1)} 秒`); } continue; }      // 沉默中
    if (k === 'e' && f.state === 'soar') { G.buf[k] = 0; continue; }      // 牢大在空中再按一次：提早墜下
    if (pressed(it)) {
      if (canUse(f, k)) G.buf[k] = 0;
      else if (f.cd[k] > BUFFER) { G.buf[k] = 0; ui.deny(k); audio.play('ui_hover', { gain: 0.5, rate: 0.6 }); }
      else G.buf[k] = BUFFER;
    } else if (G.buf[k] > 0) {
      G.buf[k] -= DT;
      if (canUse(f, k)) { G.buf[k] = 0; if (typeof send === 'number') it.slot = send; else it[send] = true; }
    }
  }
}
const aimDir = V(), camDir = V();
export function playerIntent(it) {
  const i = G.in, f = me();
  it.mx = i.moveX; it.my = i.moveY; it.jump = i.jump; it.primary = i.primary; it.secondary = i.secondary; it.yaw = G.yaw; it.pitch = G.pitch;
  for (const k of EDGES) it[k] = k === 'slot' ? G.pending.slot || 0 : !!G.pending[k];
  bufferSkills(it, f);
  if (G.jumpBuf > 0) { G.jumpBuf -= DT; if (f.onGround) { it.jump = true; G.jumpBuf = 0; } }   // 落地前一刻按跳也算
  it.cancel = f.scoped && !i.primary && !it.primaryReleased && !G.pending.primaryReleased && f.fireBuf <= 0;
  // 第三人稱狙擊／投擲／技能：讓彈道或技能落在準星指向的位置
  if ((f.id !== 'nailong' || f.throwT > 0 || it.gPressed || it.slot === 4) && (i.primary || f.throwT > 0 || f.state === 'tide' || f.state === 'wall' || f.state === 'shrine' || f.state === 'chant' || f.state === 'finale' || f.burst > 0 || f.state === 'refuse' || f.state === 'log' || f.state === 'spin' || f.state === 'sun' || f.state === 'sonic' || f.state === 'soar' || f.state === 'plunge' || f.state === 'darkin' || f.scoped || it.primaryPressed || it.primaryReleased || f.fireBuf > 0 || ((f.id === 'jiyue' || f.id === 'faker' || f.id === 'slash_fighter' || f.id === 'arcane_mage' || f.id === 'iron_warrior' || f.id === 'melody_support' || f.id === 'defense_dragon' || f.id === 'misumi_uika' || f.id === 'bin_toplaner' || f.id === 'hatsune_miku' || f.id === 'lao_da' || f.id === 'theshy_top' || f.id === 'nailong') && (it.gPressed || it.slot))) && G.blend > 0.5) {
    camera.getWorldDirection(camDir); const o = camera.position, w = G.match.world.raycast(o.x, o.y, o.z, camDir.x, camDir.y, camDir.z, 90);
    let t = w ? w.t : 90;
    for (const e of foes()) { if (e.dead || G.match.hidden(f, e)) continue; const tx = e.pos.x - o.x, ty = e.pos.y + 1 - o.y, tz = e.pos.z - o.z, along = tx * camDir.x + ty * camDir.y + tz * camDir.z;
    if (along > 2 && along < t) { const mx = o.x + camDir.x * along - e.pos.x, mz = o.z + camDir.z * along - e.pos.z, my = o.y + camDir.y * along - e.pos.y; if (Math.hypot(mx, mz) < e.r + 0.15 && my > -0.1 && my < e.h + 0.1) t = along; } }
    if (t > 3.2) {
      const p = G.match.eyePos(f); aimDir.copy(camDir).multiplyScalar(t).add(o).sub(p).normalize();
      it.yaw = Math.atan2(aimDir.x, aimDir.z); it.pitch = Math.asin(clamp(aimDir.y, -1, 1));
    }
  }
}
