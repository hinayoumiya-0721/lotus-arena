// 戰鬥事件 → 特效、音效與介面回饋
import { forward } from '../sim.js';
import { blade } from '../sim/shy.js';
import { V, G, camera, live, me, audio, clamp, ui } from './core.js';
import { fx, stage, bulwarkFx, aegisFx, policyFx, binSpinFx } from './maps.js';
import { later } from './loop.js';
import { mods } from './assets.js';
import { trainHit } from './practice.js';
import { REFUSE_TEXT } from '../fx-dragon.js';
import { voice, justEgg } from './voice.js';
import { record } from './record.js';
import { CAST_ON } from '../ui/dialogue.js';
import { GLOW_COL } from './menu.js';

// ---------------------------------------------------------------- 事件
export const P = V(), Q = V(), D = V();
function muzzlePos(i, out) {
  if (i === G.me && G.blend < 0.5) { camera.getWorldDirection(D); return out.copy(camera.position).addScaledVector(D, 0.9).add(P.set(0, -0.16, 0)); }
  const p = G.match.fighters[i];
  return live.actors[i].boneWorld(p.id === 'jiyue' || p.id === 'faker' || p.id === 'slash_fighter' || p.id === 'arcane_mage' || p.id === 'iron_warrior' || p.id === 'melody_support' || p.id === 'defense_dragon' || p.id === 'hatsune_miku' ? 'palm' : p.weapon === 'deagle' ? 'muzzleD' : p.weapon === 'pistol' ? 'muzzleP' : 'muzzle', out);
}
// 對手開槍或施法時，小地圖短暫標出位置
const heard = (i, s) => { if (G.spots[i]) G.spots[i].shot = s; };
export const dist2me = p => Math.hypot(p.x - me().pos.x, p.y - me().pos.y, p.z - me().pos.z);
export function onEvent(e) {
  const f = e.f >= 0 ? G.match.fighters[e.f] : null, a = e.f >= 0 ? live.actors[e.f] : null, mine = e.f === G.me, nl = f?.id === 'nailong';
  const pos = f ? f.pos : null, byMe = e.by === G.me, near = mine || byMe || e.on === G.me || G.match.fighters.length === 2;   // near：和自己有關，才停格
  fx.owner = f ? (e.type === 'hurt' ? G.match.fighters[e.by].id : f.id) : null;
  voice(e); record.event(e);
  if (stage.setLed) {
    if (f && CAST_ON[f.id] === e.type) stage.setLed(ui.charName(f.id), ui.quote(f.id, 'cast'), GLOW_COL[f.id], 'ult', f.id);
    else if (e.type === 'death') {
      const killer = e.by >= 0 ? G.match.fighters[e.by] : null;
      if (killer && killer !== f) stage.setLed(`${ui.charName(killer.id)} K.O.!`, ui.quote(killer.id, 'win'), GLOW_COL[killer.id], 'kill', killer.id);
      else if (f) stage.setLed(`${ui.charName(f.id)} DOWN`, ui.quote(f.id, 'lose'), GLOW_COL[f.id], 'kill', f.id);
    }
  }
  switch (e.type) {
    case 'jump': audio.play('jump', { pos, rate: nl ? 0.75 : 1.1 }); a.jolt(nl ? 3.6 : 1.2); fx.dust(pos, { count: nl ? 10 : 5, radius: 0.5, up: 0.6 }); break;
    case 'land': audio.play('land', { pos, gain: clamp(e.speed / 12, 0.3, 1), rate: nl ? 0.8 : 1.15 }); a.jolt(-(nl ? 0.42 : 0.14) * e.speed); fx.dust(pos, { count: nl ? 14 : 6, radius: 0.6, up: 0.5 }); if (mine) G.dipV -= e.speed * (nl ? 0.16 : 0.09); if (nl) fx.shake(0.12 * clamp(1 - dist2me(pos) / 14, 0, 1)); break;
    case 'charge': audio.play('charge', { pos }); a.jolt(-1.5, 2.6); fx.dust(pos, { count: 16, radius: 0.7, up: 0.8 }); break;
    case 'bellyHit': audio.play('belly_hit', { pos: e.pos }); fx.hitSpark(e.pos, 1); if (near) { fx.shake(0.75); G.hitstop = 0.08; } a.jolt(2.2, -9); a.once('bump', 0.55); live.actors[e.on].jolt(-4, -3); a.jx.v += 6; break;
    case 'bonk': audio.play('belly_hit', { pos: e.pos, rate: 0.7, gain: 0.8 }); audio.play('land', { pos: e.pos }); fx.impact(e.pos, e.n); fx.dust(e.pos, { count: 14, radius: 0.6, up: 0.6 }); a.jolt(3, -9); fx.shake(mine ? 0.5 : 0.2); break;
    case 'rockStart': a.once('bump', 0.45); a.jolt(-2, 3); audio.play('slam_up', { pos, gain: 0.5, rate: 1.4 }); break;
    case 'rock': audio.play('charge', { pos, gain: 0.7, rate: 0.7 }); fx.dust(pos, { count: 8, radius: 0.5, up: 0.6 }); break;
    case 'poundStart': a.jolt(3.5); audio.play('slam_up', { pos, gain: 0.7, rate: 1.2 }); break;
    case 'pound': { const p = V(e.pos.x, e.pos.y, e.pos.z); audio.play('iron_quake', { pos: e.pos }); fx.shockwave(p, e.radius); fx.frogPound(p, e.radius); fx.shake(mine ? 0.55 : 0.6 * clamp(1.2 - dist2me(e.pos) / 14, 0, 1)); a.jolt(-7); if (mine) G.dipV -= 3; break; }
    case 'slamUp': audio.play('slam_up', { pos }); a.jolt(4.5); fx.dust(pos, { count: 18, radius: 0.8, up: 0.5 }); break;
    case 'slamLand': audio.play('slam_land', { pos }); fx.shockwave(V(e.pos.x, e.pos.y, e.pos.z), e.radius); fx.shake(mine ? 0.8 : 0.9 * clamp(1.2 - dist2me(e.pos) / 16, 0, 1)); a.jolt(-9); if (mine) G.dipV -= 5; break;
    case 'scope': audio.play('scope', { pos, gain: mine ? 1 : 0.5, rate: e.on ? 1 : 0.8 }); break;
    case 'charged': if (mine) audio.play('scope', { rate: 1.6, gain: 0.6 }); break;
    case 'shot': {
      if (!mine) heard(e.f, 1.2);
      const m = muzzlePos(e.f, Q).clone(), to = V(e.to.x, e.to.y, e.to.z);
      fx.muzzle(m, e.dir, e.buffed); fx.tracer(m, to, e.buffed); if (e.wall) fx.impact(to, { x: e.wall.nx, y: e.wall.ny, z: e.wall.nz });
      for (const h of Object.values(e.holes || {})) fx.impact(V(h.x, h.y, h.z), { x: h.nx, y: h.ny, z: h.nz });      // 穿牆：進出兩面都噴碎屑
      audio.play(e.buffed ? 'shot_buffed' : 'shot', { pos, gain: 0.7 + 0.3 * e.power }); later(0.32, () => audio.play('bolt', { pos, gain: mine ? 0.8 : 0.4 }));
      a.once('shoot', 0.45); if (mine) { if (e.hip) live.vm.recoil(); else live.vm.once('fp_shoot', 0.35); G.kick += 0.05 + 0.05 * e.power; } fx.shake(mine ? 0.35 : 0.12);
      break;
    }
    case 'pistol': {
      const m = muzzlePos(e.f, Q).clone(), to = V(e.to.x, e.to.y, e.to.z);
      fx.muzzle(m, e.dir, false, 0.45); fx.tracer(m, to, false); if (e.wall) fx.impact(to, { x: e.wall.nx, y: e.wall.ny, z: e.wall.nz }, 0.5);
      audio.play('pistol', { pos }); a.once('pshoot', 0.2); if (mine) { live.vm.once('fp_pshoot', 0.2); G.kick += 0.014; } else heard(e.f, 1.2);
      break;
    }
    case 'swap': audio.play('swap', { pos, gain: mine ? 1 : 0.5 }); break;
    case 'reload': audio.play(f.weapon === 'ak' ? 'ak_reload' : 'reload', { pos, gain: mine ? 1 : 0.6 }); break;
    case 'windup': audio.play('throw', { pos }); { const t = f.id === 'donk' ? 0.4 : 0.5; a.once('throw', t); if (mine) live.vm.once('fp_throw', t); } break;
    case 'bounce': audio.play('bounce', { pos: e.pos, gain: clamp(e.speed / 9, 0.3, 1) }); break;
    case 'flashbang': fx.flashbang(V(e.pos.x, e.pos.y, e.pos.z)); audio.play('flashbang', { pos: e.pos }); fx.shake(0.3 * clamp(1.2 - dist2me(e.pos) / 14, 0, 1)); break;
    case 'blinded': if (mine) audio.play('ringing', { gain: clamp(e.time / 2, 0.3, 1) * (e.gold ? 0.55 : 1) }); else if (byMe) ui.toast(`${e.gold ? '日光致盲' : '閃光命中'}：${ui.charName(f.id)}失明 ${e.time.toFixed(1)} 秒`); break;
    // 眼罩老師
    case 'castStart': { const t = f.def.note || f.def.token ? 0.36 : 0.45; a.once('cast', t); if (mine) live.vm.once('fp_cast', t); break; }
    case 'cast': { const m = muzzlePos(e.f, Q).clone(); if (e.kind === 'leek') { fx.mikuCast(m, e.dir, e.amp); audio.play('miku_throw', { pos, rate: e.amp ? 1.18 : 1 }); if (mine) G.kick += e.amp ? 0.018 : 0.01; else heard(e.f, 0.9); break; } if (e.kind === 'spear') { fx.spearCast(m); if (mine) G.kick += 0.012; else heard(e.f, 1.2); break; } if (e.kind === 'ball') { fx.ballCast(m, e.air); audio.play(e.air ? 'ball_fade' : 'ball_shoot', { pos }); if (mine) G.kick += e.air ? 0.045 : 0.012; else heard(e.f, 1.2); break; } if (e.kind === 'token') { fx.tokenCast(m, e.dir); audio.play('token_cast', { pos, rate: 1 + 0.06 * e.n }); if (mine) G.kick += 0.006; else heard(e.f, 1.2); break; } if (e.kind === 'note' || e.kind === 'chord') { const big = e.kind === 'chord'; fx.noteCast(m, e.dir, big); audio.play('note_cast', { pos, rate: big ? 0.8 : 1 }); if (mine) G.kick += big ? 0.02 : 0.012; else heard(e.f, 1.2); break; } if (e.kind === 'mbolt') { fx.mboltCast(m, e.dir); audio.play('mbolt_cast', { pos }); if (mine) G.kick += 0.015; else heard(e.f, 1.2); break; } if (e.kind === 'bolt') { fx.boltCast(m, e.dir); audio.play('arc_cast', { pos }); if (mine) G.kick += 0.012; else heard(e.f, 1.2); break; } fx.orbCast(m, e.dir); audio.play('orb_cast', { pos }); if (mine) G.kick += 0.02; else heard(e.f, 1.2); break; }
    case 'orbHit': if (e.kind === 'leek') { fx.mikuLeekHit(V(e.pos.x, e.pos.y, e.pos.z), false); audio.play('miku_leek_hit', { pos: e.pos, gain: 0.55, rate: 0.85 }); break; } if (e.kind === 'spear') { fx.spearHit(V(e.pos.x, e.pos.y, e.pos.z), e.hit); audio.play('shy_spear_hit', { pos: e.pos, gain: e.hit ? 1 : 0.5 }); break; } if (e.kind === 'ball') { fx.ballHit(V(e.pos.x, e.pos.y, e.pos.z), e.air, e.hit); audio.play(e.hit ? 'ball_swish' : 'ball_bounce', { pos: e.pos }); break; } if (e.kind === 'rock') { fx.rockBreak(V(e.pos.x, e.pos.y, e.pos.z)); audio.play('belly_hit', { pos: e.pos, rate: 1.25, gain: 0.8 }); fx.shake(0.2 * clamp(1.2 - dist2me(e.pos) / 12, 0, 1)); break; } if (e.kind === 'token') { fx.tokenHit(V(e.pos.x, e.pos.y, e.pos.z), e.n); audio.play('token_hit', { pos: e.pos }); break; } if (e.kind === 'note') { fx.noteHit(V(e.pos.x, e.pos.y, e.pos.z), e.n); audio.play('note_hit', { pos: e.pos }); break; } if (e.kind === 'chord') { fx.chordBurst(V(e.pos.x, e.pos.y, e.pos.z), f.def.note.blast.radius); audio.play('chord_burst', { pos: e.pos }); fx.shake(0.32 * clamp(1.3 - dist2me(e.pos) / 14, 0, 1)); break; } if (e.kind === 'mbolt') { fx.mboltHit(V(e.pos.x, e.pos.y, e.pos.z), e.n); audio.play('mbolt_hit', { pos: e.pos }); break; } if (e.kind === 'bolt') { fx.boltHit(V(e.pos.x, e.pos.y, e.pos.z), e.n); audio.play('arc_hit', { pos: e.pos }); break; } if (e.kind === 'slash') { fx.slashHit(V(e.pos.x, e.pos.y, e.pos.z), null, e.n); audio.play('slash_hit', { pos: e.pos }); break; } fx.orbBurst(V(e.pos.x, e.pos.y, e.pos.z), e.n); audio.play('orb_hit', { pos: e.pos }); fx.shake(0.3 * clamp(1.2 - dist2me(e.pos) / 12, 0, 1)); break;
    case 'shield': if (e.on) audio.play('shield_on', { pos }); break;
    case 'blocked': {
      const c = V(pos.x, pos.y + 1, pos.z), n = V(e.pos.x, e.pos.y, e.pos.z).sub(c); if (n.lengthSq() < 0.01) n.set(Math.sin(f.yaw), 0, Math.cos(f.yaw)); n.normalize();
      fx.shieldBlock(c.addScaledVector(n, 1.25), n); audio.play('shield_block', { pos }); if (byMe) ui.toast('被護盾擋下'); fx.shake(mine ? 0.25 : 0.1); break;
    }
    case 'tideStart': audio.play('well', { pos, gain: 0.7, rate: 1.3 }); break;
    case 'punch': {
      const n = e.side ? 'punch' : 'punch2', p = V(e.pos.x, e.pos.y, e.pos.z);
      a.once(n, 0.4); if (mine) { live.vm.once('fp_' + n, 0.4); G.kick += e.crit ? 0.03 : 0.01; }
      if (!e.crit) fx.punchHit(p, forward(f.yaw, 0));
      if (e.crit) { fx.critHit(p, forward(f.yaw, 0)); if (near) { G.hitstop = 0.07; fx.shake(0.55); } if (mine) ui.toast(ui.skillText('jiyue', '臨界重擊') + (e.end ? '・收尾' : '')); }
      audio.play(e.crit ? 'crit_punch' : 'punch', { pos }); break;
    }
    case 'well': a.once('well', 0.5); if (mine) live.vm.once('fp_well', 0.5); audio.play('well', { pos: e.pos }); break;
    case 'wellEnd': fx.wellBurst(V(e.pos.x, e.pos.y, e.pos.z)); audio.play('well_end', { pos: e.pos }); break;
    case 'heal': fx.heal(V(pos.x, pos.y, pos.z)); audio.play('heal', { pos, gain: mine ? 1 : 0.5 }); break;
    case 'tide': fx.tide(V(e.pos.x, e.pos.y, e.pos.z), e.radius, 2.2); audio.play('tide', { pos }); break;
    case 'tideHit': if (mine) ui.toast(ui.skillText('jiyue', '資訊過載：動作變慢，小心貫穿波')); break;
    case 'beam': { const m = muzzlePos(e.f, Q).clone(); if (!(mine && G.blend < 0.5)) live.actors[e.f].boneWorld('sign', m); fx.moonBeam(m, V(e.to.x, e.to.y, e.to.z)); audio.play('beam', { pos }); fx.shake(mine ? 0.7 : 0.45); if (mine) G.kick += 0.05; else heard(e.f, 1.5); break; }
    // Faker
    case 'taunt': if (f.id === 'donk') { a.once('taunt', 1.4); if (mine) live.vm.once('fp_taunt', 1.4); audio.play('roar', { pos }); break; } a.once('taunt', 1.25); if (mine) live.vm.once('fp_taunt', 1.25); audio.play('shh', { pos }); fx.hush(V(pos.x, pos.y, pos.z), e.f, mine && G.blend < 0.5); break;
    case 'wallStart': audio.play('shh', { pos }); fx.hush(V(pos.x, pos.y, pos.z), e.f, mine && G.blend < 0.5); if (!mine) { heard(e.f, 1.5); ui.toast(ui.skillText('faker', '噓…禁軍之牆要來了，往旁邊閃')); } break;
    case 'wall': fx.guardsRise(V(e.pos.x, e.pos.y, e.pos.z), e.yaw); audio.play('guards', { pos }); fx.shake(mine ? 0.6 : 0.5 * clamp(1.3 - dist2me(e.pos) / 14, 0, 1)); if (mine) G.kick += 0.03; break;
    case 'wallHit': fx.guardsHit(V(e.pos.x, e.pos.y, e.pos.z), e.dir); if (e.open) { audio.play('guards_hit', { pos: e.pos }); if (mine || G.match.fighters.length === 2) { G.hitstop = 0.08; fx.shake(0.8); } } break;
    case 'wallEnd': fx.guardsEnd(V(e.pos.x, e.pos.y, e.pos.z), e.yaw); break;
    case 'evaded': fx.evade(V(pos.x, pos.y, pos.z)); if (mine || byMe) ui.toast(mine ? '極限閃避' : `${ui.charName(f.id)}閃開了`); break;
    // 斬擊者／兩面宿儺
    case 'slashStart': { const n = e.step ? 'slash2' : 'slash'; a.once(n, 0.34); if (mine) live.vm.once('fp_' + n, 0.34); break; }
    case 'slash': { const m = muzzlePos(e.f, Q).clone(); fx.slashCast(m, e.dir, e.tilt); audio.play('slash_cast', { pos }); if (mine) G.kick += 0.015; else heard(e.f, 1.2); break; }
    case 'cleaveHit': fx.cleaveHit(V(e.pos.x, e.pos.y, e.pos.z), e.dir, e.step); audio.play('cleave', { pos: e.pos, rate: 0.92 + e.step * 0.14 }); if (near && e.hit) { fx.shake(e.step === 2 ? 0.55 : 0.25); if (e.step === 2) G.hitstop = 0.055; } break;
    case 'shrineStart': audio.play('shrine_open', { pos }); if (!mine) { heard(e.f, 2.0); ui.toast(ui.skillText('slash_fighter', '領域展開！快拉開距離')); } break;
    case 'shrine': fx.shrineOpen(V(e.pos.x, e.pos.y, e.pos.z), e.yaw, e.radius); fx.shake(mine ? 0.55 : 0.45 * clamp(1.3 - dist2me(e.pos) / 16, 0, 1)); break;
    case 'shrineCut': fx.shrineCut(V(e.pos.x, e.pos.y, e.pos.z)); audio.play('shrine_cut', { pos: e.pos }); break;
    case 'fugaDraw': fx.fugaCharge(muzzlePos(e.f, Q).clone(), e.dir); audio.play('fuga_charge', { pos }); break;
    case 'fuga': audio.play('fuga_fire', { pos }); fx.shake(mine ? 0.45 : 0.25); if (mine) G.kick += 0.04; break;
    case 'fugaHit': fx.fugaBlast(V(e.pos.x, e.pos.y, e.pos.z), e.radius); audio.play('fuga_blast', { pos: e.pos }); fx.shake(0.85 * clamp(1.3 - dist2me(e.pos) / 18, 0, 1)); break;
    // 奧術法師／惠惠
    case 'rune': fx.blinkBurst(V(e.pos.x, e.pos.y, e.pos.z), f.dir); audio.play('mage_blink', { pos: e.pos }); break;
    // 三角初華
    case 'strumStart': { const n = e.step ? 'strum2' : 'strum'; a.once(n, 0.38); if (mine) live.vm.once('fp_' + n, 0.38); break; }
    case 'strum':
      fx.uikaStrum(V(e.pos.x, e.pos.y, e.pos.z), e.yaw, e.step, e.outerHit, e.pitch, o => {
        const m = G.match, p = m && m.fighters[e.f]; if (!p || p.dead || m.over) return false;
        o.x = p.view.x; o.y = p.view.y + 1.02; o.z = p.view.z; o.yaw = mine ? G.yaw : p.yaw; o.pitch = clamp(mine ? G.pitch : p.pitch, -1.1, 1.1); return true;
      });
      audio.play(e.outerHit ? 'uika_strum_out' : 'uika_strum_in', { pos: e.pos });
      if (mine) { G.kick += e.outerHit ? 0.025 : 0.012; if (e.outerHit) fx.shake(0.22); } else heard(e.f, 0.9);
      break;
    case 'barrier':
      a.once('barrier', 0.4); if (mine) live.vm.once('fp_barrier', 0.4);
      fx.uikaBarrierPlace(V(e.pos.x, e.pos.y, e.pos.z), e.yaw);
      audio.play('uika_barrier', { pos: e.pos });
      if (mine || dist2me(e.pos) < 12) ui.toast('「小心初華！」');
      break;
    case 'barrierHit':
      fx.uikaBarrierHit(e.id, V(e.pos.x, e.pos.y, e.pos.z));
      audio.play('uika_barrier_hit', { pos: e.pos });
      break;
    case 'barrierEnd':
      fx.uikaBarrierBreak(V(e.pos.x, e.pos.y, e.pos.z), e.broken);
      if (e.broken) audio.play('uika_barrier_break', { pos: e.pos });
      break;
    case 'uikaSlide':
      a.once('slide', 0.34); if (mine) live.vm.once('fp_slide', 0.34);
      fx.uikaSlideFx(V(e.pos.x, e.pos.y, e.pos.z), e.dir);
      audio.play('uika_slide', { pos: e.pos });
      break;
    case 'logStart':
      a.once('log', 0.38); if (mine) live.vm.once('fp_log', 0.38);
      break;
    case 'log':
      audio.play('uika_log_cast', { pos: e.pos });
      if (mine) G.kick += 0.03; else heard(e.f, 1.4);
      break;
    case 'logHit':
      fx.uikaLogHit(V(e.pos.x, e.pos.y, e.pos.z));
      audio.play('uika_log_hit', { pos: e.pos });
      if (near) { fx.shake(0.5); G.hitstop = 0.045; }
      break;
    case 'logEnd':
      fx.uikaLogEnd(V(e.pos.x, e.pos.y, e.pos.z));
      audio.play('crate_break', { pos: e.pos, gain: 0.85 });
      break;
    case 'sleep':
      fx.uikaSleep(V(e.pos.x, e.pos.y, e.pos.z));
      audio.play('uika_sleep', { pos: e.pos });
      if (mine) ui.toast('失神昏睡 Zzz…');
      break;
    case 'wakeup':
      fx.uikaWakeup(V(e.pos.x, e.pos.y, e.pos.z), e.burst);
      if (e.burst) {
        audio.play('uika_wakeup', { pos: e.pos });
        if (near) { fx.shake(0.45); G.hitstop = 0.055; }
        if (byMe) ui.toast('打醒爆發！');
      }
      break;
    case 'chantStart': audio.play('chant_build', { pos }); heard(e.f, 2.0); break;
    // TheShy
    case 'hurl': a.once('throw', 0.42); if (mine) live.vm.once('fp_throw', 0.42); audio.play('shy_hurl', { pos }); break;
    case 'darkinStart': audio.play('shy_swing', { pos }); fx.speedlines(V(pos.x, pos.y + 1.1, pos.z), { x: f.dir.x, y: 0, z: f.dir.z }, true); if (!mine) heard(e.f, 1.2); break;
    case 'darkin': { const z = blade(f); fx.darkinSlam(V(e.pos.x, e.pos.y, e.pos.z), e.dir, e.radius, z.sweet, e.edge); audio.play('shy_slam', { pos: e.pos }); fx.shake(mine ? 0.5 : 0.55 * clamp(1.2 - dist2me(e.pos) / 13, 0, 1)); if (mine) G.dipV -= 2.2; break; }
    case 'darkinHit': if (e.tip) { fx.darkinTip(V(e.pos.x, e.pos.y, e.pos.z)); audio.play('shy_tip', { pos: e.pos }); if (near) { fx.shake(0.4); G.hitstop = 0.06; } } break;
    case 'godStart': fx.godDescend(V(e.pos.x, e.pos.y, e.pos.z), mine && G.blend < 0.5); audio.play('shy_god', { pos: mine ? undefined : pos }); fx.shake(mine ? 0.7 : 0.6 * clamp(1.2 - dist2me(e.pos) / 16, 0, 1)); if (mine) ui.toast('天神下凡：暗裔利刃已重置'); else heard(e.f, 2); break;
    case 'godMore': if (mine && !G.match.over) ui.toast('擊殺！天神下凡延長 2 秒'); break;
    case 'godEnd': fx.godFade(V(e.pos.x, e.pos.y, e.pos.z)); audio.play('shy_god_end', { pos }); break;
    case 'sap': if (!(mine && G.blend < 0.5)) fx.sap(V(pos.x, pos.y, pos.z)); break;
    // 牢大
    case 'shoot': { const n = e.air ? 'fadeair' : 'fade', t = e.air ? 0.48 : 0.42; a.once(n, t); if (mine) live.vm.once('fp_' + n, t); break; }
    case 'elbow': audio.play('lao_elbow', { pos }); fx.speedlines(V(pos.x, pos.y + 1.1, pos.z), e.dir, true); fx.dust(pos, { count: 10, radius: 0.4, up: 0.4 }); if (!(mine && G.blend < 0.5)) fx.afterimage(a.root, { color: mods.lao_da?.vfxColors?.afterimage || 0x9a4dff, life: 0.34, count: 4, interval: 0.05 }); if (!mine) heard(e.f, 1); break;
    case 'elbowHit': fx.elbowHit(V(e.pos.x, e.pos.y, e.pos.z), e.dir); audio.play('lao_elbow_hit', { pos: e.pos }); if (near) { fx.shake(0.45); G.hitstop = 0.05; } break;
    case 'tea': a.once('tea', f.def.elbow.tea); if (mine) live.vm.once('fp_tea', f.def.elbow.tea); fx.teaSip(V(pos.x, pos.y, pos.z)); audio.play('lao_tea', { pos, gain: mine ? 1 : 0.7 }); break;
    case 'mamba': audio.play('encore_ready', { pos: mine ? undefined : pos, rate: 0.8 }); if (mine) ui.toast('曼巴精神・凌晨四點：跑更快、跳更高'); break;
    case 'soar': if (mine) G.soar = { ...f.castPos, pitch: clamp(G.pitch, -0.25, 0.2) }; fx.soarUp(V(e.pos.x, e.pos.y, e.pos.z)); audio.play('lao_soar', { pos }); a.jolt(3); if (mine) ui.toast('移動準星選落點，左鍵或 E 提早墜下'); else heard(e.f, 1.8); break;
    case 'plunge': audio.play('lao_plunge', { pos }); break;
    case 'dunk': fx.dunkBlast(V(e.pos.x, e.pos.y, e.pos.z), e.radius); audio.play('lao_dunk', { pos: e.pos }); fx.shake(mine ? 0.85 : 0.9 * clamp(1.25 - dist2me(e.pos) / 16, 0, 1)); a.jolt(-4); if (mine) G.dipV -= 4; break;
    // Bin（世一上）
    case 'binSwing': {
      if (e.kind === 'snip') break;
      const n = e.bonk ? 'bonk' : 'lamp';
      a.once(n, 0.38); if (mine) live.vm.once('fp_' + n, 0.38);
      fx.binSwing(V(e.pos.x, e.pos.y, e.pos.z), e.yaw, e.kind, e.bonk);
      audio.play('bin_lamp', { pos: e.pos });
      if (mine) G.kick += e.bonk ? 0.025 : 0.012; else heard(e.f, 0.9);
      break;
    }
    case 'binSnip':
      fx.binSnip(V(e.pos.x, e.pos.y, e.pos.z), e.yaw, e.step, e.final);
      audio.play(e.final ? 'bin_snip_final' : 'bin_snip', { pos: e.pos, rate: 0.96 + e.step * 0.14 });
      if (mine) G.kick += e.final ? 0.028 : 0.01;
      if (near && e.final) { fx.shake(0.32); G.hitstop = 0.032; }
      else if (!mine) heard(e.f, 0.8);
      break;
    case 'binBonk':
      fx.binBonk(V(e.pos.x, e.pos.y, e.pos.z));
      audio.play('bin_bonk', { pos: e.pos });
      if (near) { fx.shake(0.5); G.hitstop = 0.05; }
      break;
    case 'binSpin':
      audio.play('bin_spin', { pos: e.pos });
      if (mine || dist2me(e.pos) < 12) ui.toast('「這也能打中我？開轉！」');
      else heard(e.f, 1.1);
      break;
    case 'binLeap':
      a.once('leap', 0.36); if (mine) live.vm.once('fp_leap', 0.36);
      fx.speedlines(V(e.pos.x, e.pos.y + 1, e.pos.z), { x: e.dir.x, y: 0, z: e.dir.z }, true);
      fx.dust(e.pos, { count: 10, radius: 0.5, up: 0.5 });
      break;
    case 'binDeflect': {
      fx.binDeflect(V(e.pos.x, e.pos.y, e.pos.z));
      audio.play('bin_deflect', { pos: e.pos });
      const bi = G.match.fighters.filter(q => q.def.bristle).indexOf(f);
      if (bi >= 0) binSpinFx[bi]?.flash?.();
      if (byMe && !mine) ui.toast('反擊風暴彈開了攻擊！');
      break;
    }
    case 'binCounter':
      fx.binCounterBurst(V(e.pos.x, e.pos.y, e.pos.z), e.radius);
      audio.play('bin_counter', { pos: e.pos });
      if (near && e.hit) { fx.shake(0.45); G.hitstop = 0.045; }
      break;
    case 'binSun':
      a.once('sun', 0.56); if (mine) live.vm.once('fp_sun', 0.56);
      fx.binSunFlash(V(e.pos.x, e.pos.y, e.pos.z), e.radius);
      audio.play('bin_sun', { pos: e.pos });
      fx.shake(mine ? 0.55 : 0.45 * clamp(1.3 - dist2me(e.pos) / 14, 0, 1));
      if (!mine) heard(e.f, 1.8);
      break;
    case 'binSunEnd':
      if (mine) ui.toast('「世一上」強化結束');
      break;
    // 初音未來
    case 'mikuThrow': {
      const n = e.step ? 'throw2' : 'throw';
      a.once(n, 0.34); if (mine) live.vm.once('fp_' + n, 0.34);
      break;
    }
    case 'mikuLeekHit':
      fx.mikuLeekHit(V(e.pos.x, e.pos.y, e.pos.z), e.amp);
      audio.play('miku_leek_hit', { pos: e.pos, rate: 0.94 + (e.beat || 0) * 0.08 + (e.amp ? 0.14 : 0) });
      if (mine && e.amp) fx.shake(0.16);
      break;
    case 'mikuDash':
      fx.mikuDashTrail(V(e.pos.x, e.pos.y, e.pos.z), e.dir);
      if (mine) ui.toast('音階衝刺・高跳！');
      break;
    case 'mikuRhythm':
      fx.mikuRhythmBurst(V(e.pos.x, e.pos.y, e.pos.z));
      audio.play('miku_rhythm', { pos: e.pos });
      if (mine) ui.toast('世界第一的節奏！加速＋強化大蔥');
      break;
    case 'mikuSonicStart':
      audio.play('miku_sonic_start', { pos: e.pos });
      fx.shake(mine ? 0.35 : 0.28 * clamp(1.3 - dist2me(e.pos) / 16, 0, 1));
      if (!mine) heard(e.f, 1.8);
      break;
    case 'mikuSonicTick': {
      const m = muzzlePos(e.f, Q).clone();
      fx.mikuSonicRing(m, e.dir, e.amp);
      audio.play('miku_sonic_tick', { pos: e.from, gain: e.hit ? 0.9 : 0.55, rate: e.amp ? 1.15 : 1 });
      if (mine) G.kick += 0.008;
      break;
    }
    case 'mikuSonicEnd':
      break;
    case 'interrupted': if (f.id === 'arcane_mage') { audio.play('chant_break', { pos }); ui.toast('詠唱被打斷！'); } else if (f.id === 'kangshen') { audio.play('chant_break', { pos, gain: 0.7 }); if (mine || G.match.fighters.length === 2) ui.toast(mine ? '瞄準被打斷！' : `${ui.charName(f.id)}的瞄準被打斷！`); } break;
    // 旋律歌者
    case 'encore': if (e.on) { if (!(mine && G.blend < 0.5)) fx.encoreReady(V(pos.x, pos.y, pos.z)); if (mine) audio.play('encore_ready'); } break;
    case 'aegis':
      if (e.on) { a.once('aegis', 0.55); if (mine) live.vm.once('fp_aegis', 0.55); fx.aegisOpen(V(e.pos.x, e.pos.y, e.pos.z), e.big, f.def.aegis.radius); audio.play('aegis_on', { pos }); if (e.big) audio.play('chord_burst', { pos, gain: 0.55, rate: 1.25 }); }
      else if (e.broke) { fx.aegisBreak(V(pos.x, pos.y, pos.z)); audio.play('aegis_break', { pos }); if (mine) ui.toast('護罩被打破了'); }
      break;
    case 'wardHit': fx.wardHit(V(e.pos.x, e.pos.y, e.pos.z)); audio.play('ward_hit', { pos }); aegisFx[e.f]?.flash(); if (byMe) ui.hitMarker({ amount: 0 }); break;
    case 'finaleStart': if (!mine) heard(e.f, 1.6); audio.play('finale', { pos }); break;
    case 'finale': fx.finaleOpen(V(e.pos.x, e.pos.y, e.pos.z), e.yaw, e.big); fx.shake(mine ? 0.5 : 0.45 * clamp(1.3 - dist2me(e.pos) / 14, 0, 1)); if (mine) G.kick += 0.03; break;
    case 'finaleEnd': break;
    case 'charm': fx.charmPop(V(pos.x, pos.y, pos.z), f.h); audio.play('charm_on', { pos: mine ? undefined : pos }); if (mine) { ui.toast(`被魅惑了：${e.time.toFixed(1)} 秒內不能出招`); ui.setScope(false, 0); } else if (byMe) ui.toast(`魅惑命中：${ui.charName(f.id)} ${e.time.toFixed(1)} 秒`); break;
    case 'charmEnd': break;
    // GPT娘・防禦龍
    case 'refuse': fx.refuseOpen(V(e.pos.x, e.pos.y, e.pos.z), e.yaw); audio.play('policy_on', { pos }); if (!mine) heard(e.f, 1); break;
    case 'refuseEnd': break;
    case 'tail': fx.tailSweep(V(e.pos.x, e.pos.y, e.pos.z), e.yaw, f.def.refuse.tail.range, e.hit); audio.play('tail_sweep', { pos }); if (e.hit) { audio.play('belly_hit', { pos, gain: 0.7, rate: 0.85 }); if (near) { fx.shake(0.5); G.hitstop = 0.05; } } else if (mine) fx.shake(0.12); break;
    case 'refused': { const p = V(e.pos.x, e.pos.y, e.pos.z); const egg = justEgg(); if (!(mine && G.blend < 0.5)) fx.refused(p, !egg); audio.play('policy_heal', { pos }); if (egg) { if (mine && e.amount) ui.toast(`拒答成功（＋${e.amount}）`); } else if (mine || byMe || G.match.fighters.length === 2) ui.toast(`${REFUSE_TEXT}${mine && e.amount ? `（＋${e.amount}）` : ''}`); break; }
    case 'think': if (!mine) heard(e.f, 2); audio.play('think', { pos }); break;
    case 'pulse': fx.domainPulse(V(e.pos.x, e.pos.y, e.pos.z), e.radius); audio.play('quota_pulse', { pos: e.pos }); fx.shake(mine ? 0.6 : 0.7 * clamp(1.3 - dist2me(e.pos) / 16, 0, 1)); if (mine) G.kick += 0.02; break;
    case 'muted': fx.mutePop(V(pos.x, pos.y, pos.z), f.h); audio.play('muted', { pos: mine ? undefined : pos }); if (mine) { ui.toast(`已達使用上限：${e.time.toFixed(1)} 秒內不能用右鍵技能和 E`); ui.setScope(false, 0); } else if (byMe) ui.toast(`沉默命中：${ui.charName(f.id)} ${e.time.toFixed(1)} 秒`); break;
    case 'unmuted': if (mine) audio.play('encore_ready', { gain: 0.6 }); break;
    // 鋼鐵戰士
    case 'swing': { const n = e.rage ? (e.step ? 'chop2' : 'chop') : e.step === 2 ? null : e.step ? 'swing2' : 'swing'; if (n) { a.once(n, e.rage ? 0.3 : 0.5); if (mine) live.vm.once('fp_' + n, e.rage ? 0.3 : 0.5); } audio.play('iron_swing', { pos, rate: e.rage ? 1.3 : e.step === 2 ? 0.8 : 1, gain: 0.8 }); break; }
    case 'smash': {
      fx.ironArc(V(pos.x, pos.y, pos.z), f.yaw, e.side, e.rage);
      if (e.hit) { fx.ironHit(V(e.pos.x, e.pos.y, e.pos.z), e.dir, e.rage ? 0.8 : 1, e.rage); audio.play(e.rage ? 'iron_cut' : 'iron_hit', { pos: e.pos }); if (near) { fx.shake(e.rage ? 0.2 : 0.3); if (!e.rage) G.hitstop = 0.035; } }
      if (mine) G.kick += e.rage ? 0.008 : 0.016; else heard(e.f, 0.6); break;
    }
    case 'quake': fx.quakeWave(V(e.pos.x, e.pos.y, e.pos.z), e.dir, e.yaw, e.len); audio.play('iron_quake', { pos: e.pos }); fx.shake(mine ? 0.5 : 0.5 * clamp(1.3 - dist2me(e.pos) / 12, 0, 1)); if (mine) G.dipV -= 1.6; else heard(e.f, 1.2); break;
    case 'guard': audio.play('iron_guard', { pos }); a.jolt(-0.8, 0.6); break;
    case 'guardFull': if (mine) audio.play('scope', { rate: 1.5, gain: 0.7 }); break;
    case 'ram': case 'haul': {
      const d = { x: e.dir.x, y: 0, z: e.dir.z }, big = e.type === 'haul';
      audio.play('iron_ram', { pos, rate: big ? 0.86 : 1.08 - 0.12 * e.power }); fx.speedlines(V(pos.x, pos.y + 1, pos.z), d, true); fx.dust(pos, { count: big ? 18 : 12, radius: 0.6, up: 0.6 }); a.jolt(-1, 1.8);
      if (!(mine && G.blend < 0.5)) fx.afterimage(a.root, { color: mods.iron_warrior?.vfxColors?.afterimage || 0x4fd8cc, life: 0.36, count: big ? 5 : 3, interval: 0.05 });
      if (!mine) heard(e.f, 1); break;
    }
    case 'ramHit': fx.ironHit(V(e.pos.x, e.pos.y, e.pos.z), e.dir, 1.2 + 0.5 * e.power); audio.play('iron_clang', { pos: e.pos, gain: 0.8 + 0.2 * e.power }); if (near) { fx.shake(0.4 + 0.35 * e.power); G.hitstop = 0.04 + 0.04 * e.power; } break;
    case 'ramWall': fx.dust(V(e.pos.x, e.pos.y - 0.8, e.pos.z), { count: 12, radius: 0.5, up: 0.7 }); fx.impact(e.pos, e.n); audio.play('land', { pos: e.pos }); a.jolt(1, -4); if (mine) fx.shake(0.35); break;
    case 'grab': fx.ironHit(V(e.pos.x, e.pos.y, e.pos.z), forward(f.yaw, 0), 1.3); audio.play('iron_clang', { pos: e.pos, rate: 0.8 }); if (near) { fx.shake(0.45); G.hitstop = 0.05; } break;
    case 'haulHit': fx.ironHit(V(e.pos.x, e.pos.y, e.pos.z), e.dir, e.slam ? 2 : 1.6, true); fx.dust(V(e.pos.x, e.pos.y - 0.9, e.pos.z), { count: 18, radius: 0.8, up: 0.7 }); audio.play('iron_quake', { pos: e.pos, rate: 1.15 }); if (near) { fx.shake(e.slam ? 0.85 : 0.6); G.hitstop = 0.06; } break;
    case 'roar': audio.play('iron_roar', { pos }); break;
    case 'rage': fx.rageBurst(V(e.pos.x, e.pos.y, e.pos.z)); fx.shake(mine ? 0.45 : 0.4 * clamp(1.3 - dist2me(e.pos) / 14, 0, 1)); break;
    case 'rageEnd': audio.play('iron_guard', { pos, rate: 0.8 }); if (mine) ui.toast('全盛姿態結束，重新架起恩托浮'); break;
    case 'explosion': fx.explosionBlast(V(e.pos.x, e.pos.y, e.pos.z), e.radius); audio.play('explosion', { pos: e.pos }); fx.shake(clamp(1.3 - dist2me(e.pos) / 28, 0.35, 1.0)); if (near) G.hitstop = 0.06; break;
    case 'collapse': fx.collapseDust(V(pos.x, pos.y, pos.z)); audio.play('collapse_flop', { pos }); if (mine) ui.toast(ui.quote(f.id, 'exhausted')); break;
    // NiKo
    case 'ak': case 'deagle': {
      const dg = e.type === 'deagle', m = muzzlePos(e.f, Q).clone(), to = V(e.to.x, e.to.y, e.to.z);
      fx.muzzle(m, e.dir, false, dg ? 0.9 : 0.6); fx.tracer(m, to, false); if (e.wall) fx.impact(to, { x: e.wall.nx, y: e.wall.ny, z: e.wall.nz }, dg ? 0.6 : 0.4);
      audio.play(e.type, { pos }); a.once(dg ? 'pshoot' : 'shoot', dg ? 0.28 : 0.18); if (mine) live.vm.once(dg ? 'fp_pshoot' : 'fp_shoot', dg ? 0.28 : 0.18);
      if (mine) { G.kick += dg ? 0.06 : e.crit ? 0.016 : 0.011; fx.shake(dg ? 0.3 : 0.05); } else heard(e.f, 1.2);
      break;
    }
    // donk
    case 'spray': {
      const m = muzzlePos(e.f, Q).clone(), to = V(e.to.x, e.to.y, e.to.z), hot = f.frenzy > 0;
      fx.muzzle(m, e.dir, false, 0.5, f.vel.x, f.vel.z); fx.tracer(m, to, false); if (e.wall) fx.impact(to, { x: e.wall.nx, y: e.wall.ny, z: e.wall.nz }, 0.4);
      audio.play('spray', { pos, rate: 1 + 0.012 * (f.ramp || 0) }); a.once('shoot', 0.13);
      if (mine) { live.vm.once('fp_shoot', 0.13); G.kick += hot ? 0.004 : 0.008; fx.shake(hot ? 0.025 : 0.045); } else heard(e.f, 1.2);
      break;
    }
    case 'slide': {
      audio.play('slide', { pos }); const d = { x: e.dir.x, y: 0, z: e.dir.z };
      if (!(mine && G.blend < 0.5)) fx.afterimage(a.root, { color: mods.donk?.vfxColors?.afterimage || 0xb9d2ea, life: 0.42, count: 6, interval: 0.05 });
      fx.speedlines(V(pos.x, pos.y + 0.7, pos.z), d, true); fx.dust(pos, { count: 14, radius: 0.5, up: 0.5 }); a.jolt(-1.2, 1.6); break;
    }
    case 'frenzy': audio.play('roar', { pos, gain: mine ? 0.85 : 1 }); if (mine) ui.toast(ui.skillText('donk', '破點狂熱：跑得更快、槍口更穩')); break;
    case 'strafe': audio.play('strafe', { pos }); break;
    case 'steady': fx.steady(V(pos.x, pos.y, pos.z)); break;
    case 'deagleDraw': audio.play('swap', { pos }); break;
    case 'slap': fx.slap(V(e.pos.x, e.pos.y, e.pos.z), forward(f.yaw, 0)); audio.play('slap', { pos }); fx.shake(mine || e.hit ? 0.5 : 0.15); break;
    case 'break': stage.setBroken?.(e.id, true); fx.shatter(V(e.pos.x, e.pos.y, e.pos.z), e.size, stage.debrisKind); audio.play(stage.debrisKind === 'wood' ? 'crate_break' : 'shatter', { pos: e.pos }); fx.shake(0.5 * clamp(1.3 - dist2me(e.pos) / 14, 0, 1)); break;
    case 'gate': fx.splinter(V(e.pos.x, e.pos.y, e.pos.z), e.n); fx.splinter(V(e.out.x, e.out.y, e.out.z), e.m); audio.play('wood_hit', { pos: e.pos }); break;      // 穿過木門：進出兩面都噴木屑
    case 'cone': audio.play('cone_burst', { pos: e.pos }); fx.shockwave(V(e.pos.x, e.pos.y, e.pos.z), e.radius); fx.critHit(V(e.pos.x, e.pos.y + 0.6, e.pos.z), { x: 0, y: 1, z: 0 }); fx.dust(e.pos, { count: 22, radius: 1.2, up: 1.6 }); fx.shake(0.75 * clamp(1.3 - dist2me(e.pos) / 14, 0, 1)); break;
    case 'launch': audio.play('jump', { pos, rate: 0.7 }); a.jolt(6); if (mine) { G.dipV -= 3; ui.setScope(false, 0); } break;
    case 'padLaunch': stage.padPop?.(e.id); audio.play('dome_lift', { pos: e.pos }); fx.shockwave(V(e.pos.x, e.pos.y + 0.08, e.pos.z), 2.1); a.jolt(5.5); if (mine) { G.dipV -= 2.6; ui.setScope(false, 0); } break;
    case 'fruit': audio.play('fruit_pop', { pos: e.pos }); fx.steady(V(e.pos.x, e.pos.y, e.pos.z)); break;
    case 'sprout': audio.play('leaf_grow', { pos: e.pos }); break;
    case 'ping': stage.ping?.(f); if (mine && G.blend < 0.5) ui.toast('？'); audio.play('ping_what', { pos: mine ? undefined : pos }); break;
    case 'bomb': stage.beep?.(); audio.play('c4_beep', { pos: e.pos }); break;
    case 'dash': if (f.id === 'faker') fx.goldFlash(V(pos.x, pos.y, pos.z), e.dir, mine && G.blend < 0.5); audio.play({ jiyue: 'blink', faker: 'gold_flash', arcane_mage: 'mage_blink', misumi_uika: 'uika_slide', hatsune_miku: 'miku_dash' }[f.id] || 'dash', { pos, gain: f.id === 'niko' ? 0.6 : 1 }); if (!(mine && G.blend < 0.5)) fx.afterimage(a.root, { color: mods[f.id]?.vfxColors?.afterimage || { jiyue: 0x3fe0cc, niko: 0x54d878, faker: 0xffb52e, slash_fighter: 0xff1e3c, arcane_mage: 0xff2a3c, misumi_uika: 0xc864ff, hatsune_miku: 0x39c5bb }[f.id] || 0xff3344, life: 0.45, count: 4 }); fx.speedlines(V(pos.x, pos.y + 1, pos.z), { x: e.dir.x, y: 0, z: e.dir.z }); fx.dust(pos, { count: 8, radius: 0.4, up: 0.4 }); break;
    case 'gesture': audio.play('gesture', { pos }); later(0.38, () => { if (f.state !== 'gesture') return; if (mine && G.blend < 0.5) { camera.getWorldDirection(D); fx.gestureFlash(V().copy(camera.position).addScaledVector(D, 1.6), camera); } else fx.gestureFlash(V(f.pos.x + Math.sin(f.yaw) * 0.7, f.pos.y + 1.35, f.pos.z + Math.cos(f.yaw) * 0.7), camera); }); break;
    case 'buff': live.auras[e.f]?.set(true); if (mine) ui.toast(ui.skillText('kangshen', '招牌手勢：下一槍傷害提升')); break;
    case 'buffEnd': if (!f.boss) live.auras[e.f]?.set(false); break;
    case 'door': audio.play('door', { pos: e.pos }); G.doorDust = { id: e.id, t: 3.2, n: 0 }; fx.shake(0.12 * clamp(1.4 - dist2me(e.pos) / 10, 0, 1)); break;
    case 'hurt': {
      if (byMe) { G.dealt += e.amount; if (G.train) trainHit(e.amount); }
      if (mine || byMe) ui.feed({ by: G.match.fighters[e.by].id, mine: byMe, kind: e.kind, amount: e.amount, head: e.part === 'head', through: e.through });
      a.flash = e.block ? 0.35 : 1;
      if (e.kind === 'token' && Math.random() < 0.09 && !(mine && G.blend < 0.5)) fx.goodQuestion(V(pos.x, pos.y, pos.z), f.h);      // 純裝飾，只在自己的畫面上
      if (e.block && f.def.refuse) {      // 拒答盾：對話框亮一下
        const x = Math.sin(f.yaw), z = Math.cos(f.yaw); fx.policyBlock(V(pos.x + x * 1.25, pos.y + 1.15, pos.z + z * 1.25), { x, z }); audio.play('policy_hit', { pos });
        policyFx[G.match.fighters.filter(q => q.def.refuse).indexOf(f)]?.flash(); if (byMe && !mine) ui.toast('正面被對話框擋住，繞到側面或背後');
      } else if (e.block) {      // 被盾擋下：火花噴在盾面，聲音換成金屬悶響
        const x = Math.sin(f.yaw), z = Math.cos(f.yaw); fx.guardBlock(V(pos.x + x * 0.95, pos.y + 1.1, pos.z + z * 0.95), { x, z }); audio.play('iron_block', { pos });
        const w = bulwarkFx[G.match.fighters.filter(q => q.def.guard).indexOf(f)]; w?.flash(); if (byMe && !mine) ui.toast('正面被盾擋住，繞到側面或背後');
      } else if (e.bristle) {      // Bin 剛背裝甲：背後龜甲閃出金色火花
        const x = Math.sin(f.yaw), z = Math.cos(f.yaw); fx.binBristle(V(pos.x - x * 0.45, pos.y + 1.22, pos.z - z * 0.45)); audio.play('bin_bristle', { pos });
      } else audio.play(nl ? 'hit_n' : 'hit_k', { pos });
      if (e.block) { /* 已播格擋音效 */ } else if (e.kind === 'ak' && e.crit) audio.play('ak_crit', { pos }); else if (e.part === 'head' && e.kind !== 'orb' && e.kind !== 'beam' && e.kind !== 'punch') audio.play('headshot', { pos, gain: e.kind === 'shot' ? 1 : 0.6 });
      if (e.kind === 'pistol' || e.kind === 'ak' || e.kind === 'spray') { fx.bulletHit(e.at ? V(e.at.x, e.at.y, e.at.z) : V(pos.x, pos.y + f.h * 0.6, pos.z), 0.12); a.jolt(0.3, -0.8); }
      if (e.kind === 'shot' || e.kind === 'deagle') { fx.bulletHit(e.at ? V(e.at.x, e.at.y, e.at.z) : V(pos.x, pos.y + f.h * 0.62, pos.z), clamp(e.amount / 45, 0.35, 1)); a.jolt(1.2, -4 * clamp(e.amount / 40, 0.3, 1)); }
      if (e.kind === 'beam') { fx.orbBurst(V(e.at.x, e.at.y, e.at.z), null, 'beam'); a.jolt(1.2, -4); }
      if (e.kind === 'slam') fx.hitSpark(V(pos.x, pos.y + 0.7, pos.z), 0.6);
      if (mine) {
        const dx = e.from.x - pos.x, dz = e.from.z - pos.z, s = Math.sin(G.yaw), c = Math.cos(G.yaw);
        ui.damageTaken({ angle: Math.atan2(-dx * c + dz * s, dx * s + dz * c), amount: e.amount }); fx.shake(clamp(e.amount / 45, 0.25, 0.8));
        if (f.hp > 0 && f.hp / f.maxHp < 0.3) audio.play('low_hp');
      } else if (byMe) ui.hitMarker({ amount: e.amount, big: e.amount >= 25, part: ['orb', 'beam', 'punch', 'well', 'wall', 'cleave', 'shrine', 'fuga', 'mbolt', 'meteor', 'smash', 'quake', 'chop', 'ram', 'haul', 'chord', 'encore', 'finale', 'tail', 'pulse', 'guitarInner', 'guitarOuter', 'log', 'dust', 'lamp', 'snip', 'counter', 'sun', 'sonic', 'elbow', 'dunk', 'spear', 'darkin'].includes(e.kind) ? undefined : e.part, crit: e.crit });
      break;
    }
    case 'edge': {
      const p = V(e.pos.x, e.pos.y, e.pos.z); stage.zap?.(p); if (!mine || G.blend > 0.5) fx.bulletHit(p, 0.4); a.flash = 1; a.jolt(1, -3); audio.play('arc_hit', { pos: e.pos, rate: 0.7 });
      if (!mine) break;
      const s = Math.sin(G.yaw), c = Math.cos(G.yaw), dx = -e.n.x, dz = -e.n.z; ui.damageTaken({ angle: Math.atan2(-dx * c + dz * s, dx * s + dz * c), amount: e.amount }); fx.shake(0.35);
      if ((G.zapT ?? -9) < performance.now() - 6000) ui.toast('別碰結界，貼著會一直扣血'); G.zapT = performance.now();
      if (f.hp > 0 && f.hp / f.maxHp < 0.3) audio.play('low_hp');
      break;
    }
    case 'falling': audio.play('fall', { pos }); break;
    case 'ko': fx.shake(0.3); if (!mine) ui.toast('擊倒！血量已補滿'); break;
    case 'respawn': a.root.visible = true; if (mine) { G.yaw = e.yaw; G.pitch = 0; } if (!f.boss) live.auras[e.f]?.set(false); break;
    case 'abyss': fx.abyss(V(e.pos.x, -12.5, e.pos.z)); live.actors[e.f].root.visible = false; break;
    case 'death':
      if (near) fx.shake(0.6);
      if (G.rule === 'ffa' || G.rule === 'duo') { const by = e.by >= 0 ? G.match.fighters[e.by].id : null; ui.match.kill(by, f.id, e.reason, byMe ? 'mine' : G.match.ally(f, G.match.fighters[G.me]) ? 'foe' : ''); if (mine) G.killer = e.by; }
      break;
  }
}
