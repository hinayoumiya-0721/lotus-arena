// 對戰流程與賽制階段
import { createMatch } from '../sim.js';
import { ffaLayout, duoLayout, FFA, DUO, createSeries, WINS, PHASE, INTRO_TIME, INTRO_AGAIN, canGo, KO_SCALE, KO_TIME } from '../rules.js';
import { createReplica, newInput } from '../netplay.js';
import { createTicker } from '../net.js';
import { Actor } from '../actor.js';
import { createAI } from '../ai.js';
import { audio, G, live, nadeMeshes, ui, LAYOUTS, vms, gltfs, input, foes, mates, others, me, online } from './core.js';
import { stage, orbFx, shieldFx, wellFx, boltFx, guardFx, slashFx, fugaFx, shrineFx, mboltFx, runeFx, chantFx, bulwarkFx, noteFx, aegisFx, waveFx, charmFx, beatFx, tokenFx, policyFx, domainFx, muteFx, rockFx, ballFx, landingFx, mambaFx, spearFx, bladeFx, warFx, leekFx, mikuBeatFx, mikuSonicFx, lasers, boxLines, fx, useMap } from './maps.js';
import { mapKey, ensureGlb, makeArt } from './assets.js';
import { menuGlow, menuActors, GLOW_COL } from './menu.js';
import { CHARS, TRAIN_MAPS } from '../ui/content.js';
import { newStat, dummyThink } from './practice.js';
import { playMapSong } from './songs.js';
import { runHidden, later } from './loop.js';
import { greet, hush } from './voice.js';
import { record } from './record.js';

// ---------------------------------------------------------------- 對戰
let starting = false;
export function clearMatch() {
  audio.setPaused(false);
  if (!stage) return;
  for (const o of orbFx) o.set(false); for (const s of shieldFx) s.set(false); for (const w of [...wellFx, ...boltFx, ...guardFx, ...slashFx, ...fugaFx, ...shrineFx, ...mboltFx, ...runeFx, ...chantFx, ...bulwarkFx, ...noteFx, ...waveFx, ...charmFx, ...aegisFx, ...beatFx, ...tokenFx, ...policyFx, ...domainFx, ...muteFx, ...leekFx, ...mikuBeatFx, ...mikuSonicFx, ...rockFx, ...ballFx, ...landingFx, ...spearFx, ...bladeFx]) w.set(false); for (const w of [...mambaFx, ...warFx]) w.set(false, null, false, 1); if (G.match && stage.setBroken) for (const id of new Set(G.match.world.layout.boxes.map(b => b.brk ?? -1))) if (id >= 0) stage.setBroken(id, false);
  for (const a of live.actors) { stage.scene.remove(a.root); a.dispose(); }
  for (const a of live.auras) a?.dispose();
  live.actors = []; live.auras = []; for (const l of lasers) l.set(false); live.laserSnd?.stop(0.05); live.laserSnd = null;
  for (const m of nadeMeshes.values()) stage.scene.remove(m); nadeMeshes.clear(); for (const l of boxLines) l.visible = false;
  fx.reset?.(); stage.reset?.(); ui.setBlind(0); ui.setScope(false, 0); ui.setPrompt(null); hush(); G.match = null;
}
export async function startMatch(char, difficulty, foeId = char === 'nailong' ? 'kangshen' : 'nailong', mapId = G.map || 'lotus', train = null, opt = {}) {
  // opt：{ foes: 大亂鬥的三名對手 }、{ duo: true, foes: [隊友, 對手, 對手] } 或 { role: 'host'｜'guest', seat, chars, people }（線上，四人就是大亂鬥）；都沒有就是單機 BO3
  if (starting) return;
  starting = true;
  try {
    const need = [char, foeId, ...(opt.foes || opt.chars || []), mapKey(mapId)].map(ensureGlb);
    await Promise.all(need);
  } catch (e) { ui.toast('載入失敗：' + e.message); return; }
  finally { starting = false; }
  menuGlow.hide(); clearMatch(); useMap(mapId); G.foe = foeId; makeArt([char, foeId, ...(opt.foes || opt.chars || [])]);
  for (const a of menuActors) a.root.visible = false;
  Object.assign(G, { mode: 'play', char, difficulty, paused: false, opt, role: opt.role || null, rule: train ? 'train' : opt.duo ? 'duo' : opt.foes || opt.chars?.length > 2 ? 'ffa' : 'duel', timers: [], jumpWas: false });
  G.me = opt.role ? opt.seat : 0; G.people = opt.role ? opt.people : [];      // people：哪些座位是真人
  const ids = opt.role ? opt.chars : opt.foes ? [char, ...opt.foes] : [char, foeId], ffa = G.rule === 'ffa', duo = G.rule === 'duo';
  stage.setRoster?.(ids.map(id => ({ id, name: ui.charName(id), role: CHARS[id]?.role || '', color: GLOW_COL[id] || 0x28f2ff })), G.rule);
  G.train = train ? { ...train, brain: null, stat: newStat() } : null;
  const bossIdx = !opt.role && difficulty === 'shura' && (!train || train.dummy === 'fight')
    ? ids.map((_, i) => i).filter(i => i !== G.me && !(duo && DUO.teams[i] === DUO.teams[G.me])) : null;
  G.match = createMatch(ffa ? ffaLayout(LAYOUTS[mapId], mapId) : duo ? duoLayout(LAYOUTS[mapId], mapId) : LAYOUTS[mapId], ids, train ? { noCd: train.noCd } : null, ffa ? FFA : duo ? DUO : null, bossIdx);
  G.series = createSeries(ids.length, ffa || train ? 1 : WINS); resetView();
  live.replica = opt.role === 'guest' ? createReplica(G.match, G.me) : null; clearRemotes(); live.sendT = live.snapT = 0;
  record.begin(); ui.codex.hush();
  if (vms[char]) live.vm = vms[char];
  makeBrains(); if (opt.role) live.bgTick ||= createTicker(33, runHidden);
  live.actors = ids.map(id => { const a = new Actor(gltfs[id], id); stage.scene.add(a.root); return a; });
  live.actors.forEach((a, i) => { if (ids[i] !== 'nailong') fx.prepareAfterimage(a.root); });
  fx.groundY = (x, y, z) => { const g = G.match?.world.groundAt(x, z, 0.1, y + 0.5); return Number.isFinite(g) ? g : null; };
  live.auras = live.actors.map((a, i) => { const au = ids[i] === 'kangshen' || ids[i] === 'donk' || G.match.fighters[i].boss ? fx.aura(a.root, ids[i] === 'donk' && !G.match.fighters[i].boss ? 0x5fb4ff : undefined) : null; if (au && G.match.fighters[i].boss) au.set(true); return au; });
  input.setCharacter(char); input.setActive(true); input.lock();
  ui.showPause(false); ui.showHUD(char, foeId, G.train, { mode: G.rule, foes: others().map(f => ({ id: f.id, ally: G.match.ally(f, me()) })), wins: WINS, goal: FFA.kills, online: !!G.role, boss: !!bossIdx?.length });
  playMapSong();
  setPhase(PHASE.SELECT); setPhase(train ? PHASE.FIGHT : PHASE.INTRO);
}

// ---------------------------------------------------------------- 賽制：INTRO → FIGHT → ROUND_END →（下一回合 INTRO）→ MATCH_END
function makeBrains() {
  const m = G.match;
  if (G.rule === 'train') G.brains = [null, { think: dummyThink }];
  else if (G.role) G.brains = m.fighters.map((f, i) => G.role === 'guest' || G.people[i] ? null : createAI(m, i, G.difficulty));      // 空位的電腦由房主計算
  else G.brains = m.fighters.map((f, i) => i === G.me ? null : createAI(m, i, G.difficulty === 'shura' && m.ally(f, me()) ? 'hard' : G.difficulty));      // 修羅只強化對手
}
const clearRemotes = () => { live.remotes = G.match.fighters.map(newInput); live.heard = live.remotes.map(() => performance.now()); live.outbox = newInput(); };
// 每回合開始時，玩家視角與暫存操作都回到初始狀態
function resetView() {
  const f = me();
  Object.assign(G, { ended: false, acc: 0, timeScale: 1, hitstop: 0, buf: {}, jumpBuf: 0, pending: {}, dealt: 0, dip: 0, dipV: 0, kick: 0, roll: 0, fov: 75, walk: 0, scopeT: 0, endCam: null, doorDust: null, killer: -1, blend: G.view === 'tp' ? 1 : 0, yaw: f.yaw, pitch: 0, timers: [],
    spots: G.match.fighters.map(() => ({ x: 0, z: 0, t: 99, shot: 0, now: false })), spotN: 0 });
}
// 新回合：規則、場上物件、掩體、石門、特效全部還原
export function newRound() {
  for (const id of new Set(G.match.world.layout.boxes.map(b => b.brk ?? -1))) if (id >= 0) stage.setBroken?.(id, false);
  G.match.resetRound(); record.round(); fx.reset(); stage.reset?.(); live.laserSnd?.stop(0.05); live.laserSnd = null;
  live.auras.forEach((a, i) => a?.set(!!G.match.fighters[i]?.boss));
  for (const a of live.actors) { a.root.visible = true; a.oneShot = null; a.yawS = undefined; }
  resetView(); makeBrains(); clearRemotes(); live.replica?.clear();
  ui.setBlind(0); ui.setScope(false, 0); ui.toast(''); hush(); ui.clearFeed();
}
const foeScore = () => G.series.score[foes()[0].index], ours = () => G.match.ally(G.match.fighters[G.match.winner], me());
const tagOf = i => i === G.me ? '你' : G.match.ally(G.match.fighters[i], me()) ? '隊友' : G.role ? (!G.people[i] ? '電腦' : G.rule === 'ffa' ? `玩家 ${i + 1}` : '對手') : G.difficulty === 'shura' ? '修羅' : '電腦';
export const introTime = () => G.series.round === 1 ? INTRO_TIME : INTRO_AGAIN;
export function setPhase(p) {
  if (!canGo(G.phase, p)) { console.warn('階段順序錯誤', G.phase, p); return; }
  const m = G.match, s = G.series; G.phase = p; G.phaseT = 0; G.cue = 0; ui.match.phase(p);
  if (p === PHASE.ROUND_END && G.role !== 'guest') s.finish(m);      // 先計分再通知對手，兩邊的圓點才會同時亮
  if (G.role === 'host' && p !== PHASE.SELECT && !(p === PHASE.INTRO && s.round === 1)) online.net.send({ t: 'ph', p, round: s.round, w: m.winner, why: m.reason, score: s.score, dealt: s.dealt.map(Math.round), kills: s.kills, time: s.time });
  if (p === PHASE.INTRO) {
    m.frozen = true; paintScore();
    if (s.round === 1) { ui.match.versus([m.fighters[G.me], ...mates(), ...foes()].map(f => ({ id: f.id, tag: tagOf(f.index) })), G.rule === 'duo', { map: TRAIN_MAPS.find(([k]) => k === G.map)?.[1] || '', rule: G.rule }); audio.play('slam_up'); later((INTRO_TIME - 0.5) * (1 - 1 / m.fighters.length), greet); }      // 鏡頭轉到自己時才開口
  } else if (p === PHASE.FIGHT) {
    m.frozen = false; G.pending = {};
    if (G.rule !== 'train') { audio.play('go'); later(0.45, () => ui.match.card('')); }
  } else if (p === PHASE.ROUND_END) {
    G.timeScale = KO_SCALE; G.hitstop = 0; live.laserSnd?.stop(0.1); live.laserSnd = null; ui.match.note(''); paintScore();
    const w = m.fighters[m.winner], l = m.fighters.length === 2 ? m.fighters[1 - m.winner] : m.fighters.find(f => f.dead && f.index !== m.winner);
    ui.match.card('K.O.!', G.rule === 'ffa' ? `${ui.charName(w.id)} 稱霸全場` : G.rule === 'duo' ? `${ours() ? '我方' : '敵方'}拿下這一回合　${s.score[G.me]} : ${foeScore()}` : `${ui.charName(w.id)} ${m.reason === 'fall' ? '把對手打落懸崖' : m.reason === 'edge' ? `獲勝，${ui.charName(l?.id)} 倒在結界前` : `擊倒 ${ui.charName(l?.id)}`}　${s.score[G.me]} : ${s.score[1 - G.me]}`, 'ko'); audio.play('slam_land', { rate: 0.6 });
    record.roundEnd(ours());
  } else if (p === PHASE.MATCH_END) { G.timeScale = 1; ui.match.card(''); G.endCam = null; audio.music('off'); audio.play(ours() ? 'win' : 'lose'); if (G.menuOpen) { G.menuOpen = false; ui.showPause(false); } }
}
function paintScore() { if (G.rule === 'duel' || G.rule === 'duo') ui.match.score(G.series.round, G.series.score[G.me], foeScore()); }
// 每一幀推進階段；線上時由房主決定何時換階段，客方只負責演出
export function phaseTick(dt) {
  G.phaseT += dt; const s = G.series, lead = G.role !== 'guest';
  if (G.phase === PHASE.INTRO) {
    const T = introTime();
    if (!G.cue && G.phaseT > T - (s.round === 1 ? 0.9 : 1.3)) { G.cue = 1; ui.match.card(G.rule === 'ffa' ? 'FREE FOR ALL' : `ROUND ${s.round}`, 'FIGHT!'); audio.play('count'); }
    if (lead && G.phaseT >= T) setPhase(PHASE.FIGHT);
  } else if (G.phase === PHASE.FIGHT) { if (lead && G.match.over) setPhase(PHASE.ROUND_END); }
  else if (G.phase === PHASE.ROUND_END) {
    if (lead && G.phaseT >= KO_TIME) { if (s.winner >= 0) setPhase(PHASE.MATCH_END); else { s.next(); newRound(); setPhase(PHASE.INTRO); } }
  } else if (G.phase === PHASE.MATCH_END && G.phaseT > 0.9 && !G.ended) { G.ended = true; showResult(); }
}
function showResult() {
  const m = G.match, s = G.series, win = ours(), ffa = G.rule === 'ffa', duo = G.rule === 'duo', w = m.fighters[m.winner], mirror = !ffa && !duo && G.char === G.foe;
  input.setActive(false); input.unlock();
  const rows = m.fighters.map((f, i) => ({ id: f.id, tag: tagOf(i), me: i === G.me, win: m.ally(f, w), dealt: s.dealt[i], hp: f.hp, maxHp: f.maxHp, kills: s.kills[i] })).sort((a, b) => b.win - a.win || b.kills - a.kills || b.dealt - a.dealt);
  const who = duo ? (win ? '我方' : '敵方') : `${mirror ? tagOf(w.index) + '的' : ''}${ui.charName(w.id)}`;
  ui.showEnd({ win, title: ffa && !win ? `第 ${rows.findIndex(r => r.me) + 1} 名` : '', why: ffa ? `${who}${s.kills[w.index] >= FFA.kills ? `先拿下 ${FFA.kills} 次擊殺` : '撐到最後'}` : `${who}先拿下 ${s.wins} 回合`, char: G.char, time: s.time, rows, score: ffa ? '' : `${s.score[G.me]} : ${foeScore()}`, online: !!G.role }); if (G.role) online.paint();
  record.matchEnd(win, ffa ? 0 : foeScore());
}
