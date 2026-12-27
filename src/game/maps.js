// 切換地圖：場景、特效與小地圖
import { createTrainingStage } from '../training.js';
import { createSandStage } from '../stage-sand.js';
import { createRiftStage } from '../stage-rift.js';
import { createDomeStage } from '../stage-dome.js';
import { createShinjukuStage } from '../stage-shinjuku.js';
import { createStage } from '../stage.js';
import { createFX } from '../fx.js';
import { createMinimap } from '../minimap.js';
import { G, fields, LAYOUTS, gltfs, ui, renderer, camera, vms } from './core.js';
import { makeBoxLines } from './props.js';
import { modColors } from './assets.js';
import { resize } from './display.js';

// 目前地圖的場景、特效與小地圖；由 useMap 一起換
export let stage, fx, map = null, lasers = [], boxLines = [];
export let orbFx = [], shieldFx = [], wellFx = [], boltFx = [], guardFx = [], slashFx = [], fugaFx = [], shrineFx = [], mboltFx = [], runeFx = [], chantFx = [], bulwarkFx = [], noteFx = [], aegisFx = [], waveFx = [], charmFx = [], beatFx = [], tokenFx = [], policyFx = [], domainFx = [], muteFx = [], binSpinFx = [], binSunFx = [], leekFx = [], mikuBeatFx = [], mikuSonicFx = [], rockFx = [], ballFx = [], landingFx = [], mambaFx = [], spearFx = [], bladeFx = [], warFx = [];
// 切換地圖：每張地圖的場景、特效與小地圖第一次用到時才建立，之後重複使用
export function useMap(id) {
  if (G.map === id && stage) return;
  let q = fields[id];
  if (!q) {
    const lay = LAYOUTS[id], st = id === 'training' ? createTrainingStage() : id === 'sand_citadel' ? createSandStage(lay) : id === 'emerald_rift' ? createRiftStage(lay) : id === 'tokyo_dome_live' ? createDomeStage(lay) : id === 'shinjuku' ? createShinjukuStage(gltfs.shinjuku, lay) : createStage(gltfs.arena, lay), f = createFX(st.scene);
    stage = st;
    q = fields[id] = { stage: st, fx: f, lay, lasers: [f.makeLaser(), f.makeLaser()], orbs: [0, 1, 2, 3].map(() => f.makeOrb()), shields: [f.makeShield(), f.makeShield()], wells: [f.makeWell(), f.makeWell()], bolts: [0, 1, 2, 3].map(() => f.makeBolt()), guards: [f.makeGuards(), f.makeGuards()], slashes: [0, 1, 2, 3, 4, 5, 6, 7].map(() => f.makeSlash()), fugas: [f.makeFuga(), f.makeFuga()], shrines: [f.makeShrine(), f.makeShrine()], mbolts: [0, 1, 2, 3, 4, 5].map(() => f.makeMBolt()), runes: [0, 1, 2, 3].map(() => f.makeRune()), chants: [f.makeChant(), f.makeChant()], bulwarks: [0, 1, 2, 3].map(() => f.makeBulwark()), notes: [0, 1, 2, 3, 4, 5, 6, 7].map(() => f.makeNote()), aegis: [0, 1, 2, 3].map(() => f.makeAegis()), waves: [0, 1, 2, 3].map(() => f.makeWave()), charms: [0, 1, 2, 3].map(() => f.makeCharm()), beats: [0, 1, 2, 3].map(() => f.makeBeat()), tokens: Array.from({ length: 16 }, () => f.makeToken()), policies: [0, 1, 2, 3].map(() => f.makePolicy()), domains: [0, 1, 2, 3].map(() => f.makeDomain()), mutes: [0, 1, 2, 3].map(() => f.makeMute()), binSpins: [0, 1, 2, 3].map(() => f.makeBinSpin()), binSuns: [0, 1, 2, 3].map(() => f.makeBinSun()), leeks: Array.from({ length: 10 }, () => f.makeLeek()), mikuBeats: [0, 1, 2, 3].map(() => f.makeMikuBeat()), mikuSonics: [0, 1, 2, 3].map(() => f.makeMikuSonic()), rocks: [0, 1, 2, 3].map(() => f.makeRock()), ballsLao: Array.from({ length: 12 }, () => f.makeBall()), landings: [0, 1, 2, 3].map(() => f.makeLanding()), mambas: [0, 1, 2, 3].map(() => f.makeMamba()), spears: Array.from({ length: 12 }, () => f.makeSpear()), blades: [0, 1, 2, 3].map(() => f.makeBladeZone()), wars: [0, 1, 2, 3].map(() => f.makeWarMark()), boxes: [0, 1, 2, 3].map(makeBoxLines), map: createMinimap(lay, ui.el.querySelector('.hud')) };
    st.setQuality(ui.settings.quality !== 'low'); f.setQuality(ui.settings.quality !== 'low'); f.setColors(modColors());
    renderer.compile(st.scene, camera);
  }
  for (const o of Object.values(fields)) o.map.el.hidden = o !== q;
  G.map = id; G.camReset = true; stage = q.stage; fx = q.fx; lasers = q.lasers; orbFx = q.orbs; shieldFx = q.shields; wellFx = q.wells; boltFx = q.bolts; guardFx = q.guards; slashFx = q.slashes; fugaFx = q.fugas; shrineFx = q.shrines; mboltFx = q.mbolts; runeFx = q.runes; chantFx = q.chants; bulwarkFx = q.bulwarks; noteFx = q.notes; aegisFx = q.aegis; waveFx = q.waves; charmFx = q.charms; beatFx = q.beats; tokenFx = q.tokens; policyFx = q.policies; domainFx = q.domains; muteFx = q.mutes; binSpinFx = q.binSpins; binSunFx = q.binSuns; leekFx = q.leeks; mikuBeatFx = q.mikuBeats; mikuSonicFx = q.mikuSonics; rockFx = q.rocks; ballFx = q.ballsLao; landingFx = q.landings; mambaFx = q.mambas; spearFx = q.spears; bladeFx = q.blades; warFx = q.wars; boxLines = q.boxes; map = q.map;
  for (const v of Object.values(vms)) v.sun.position.copy(stage.sunDir);
  resize();
}
