// 角色在場上的初始狀態
import { DEFS } from './defs.js';

export function createFighter(id, index, spawn) {
  const def = DEFS[id];
  return {
    id, index, def, r: def.r, h: def.h,
    pos: { x: spawn.x, y: spawn.y, z: spawn.z }, prev: { x: spawn.x, y: spawn.y, z: spawn.z }, vel: { x: 0, y: 0, z: 0 },
    yaw: spawn.yaw, pitch: 0, onGround: true,
    hp: def.hp, maxHp: def.hp, dead: false,
    state: 'normal', t: 0,          // normal charge slamUp slamFall slamLand dash gesture stun dead
    cd: { primary: 0, secondary: 0, e: 0, g: 0, p: 0 }, cdMax: def.cd,
    charge: 0, scoped: false, aimT: 0, bot: false, buff: 0, fireBuf: 0, dir: { x: 0, z: 1 }, hitDone: false, stun: 0, air: 0, move: { x: 0, y: 0 }, lastHitBy: null,
    weapon: id === 'kangshen' ? 'sniper' : id === 'niko' || id === 'donk' ? 'ak' : null, ammo: (def.pistol || def.ak)?.mag ?? 0, mags: id === 'niko' ? { ak: def.ak.mag, deagle: def.deagle.mag } : id === 'kangshen' ? { pistol: def.pistol.mag } : id === 'donk' ? { ak: def.ak.mag } : null, reload: 0, swapT: 0, busy: 0, throwT: 0, blind: 0, blindMax: 1, shots: 0, pBuf: 0, slapCd: 0,
    shield: 0, ghost: 0, shoved: 0, slow: 0, steady: 0, still: 0, heat: 0, sinceShot: 9, hover: def.hover?.time ?? 0, gliding: false, phase: 0, sincePunch: 9, sinceHurt: 9, combo: 0, rush: 0, punchBuf: 0, chain: 0, chainT: 0, chainKind: '', slashStep: 0, shrineTick: 0, dashCleave: false, frenzy: 0, ramp: 0, rampT: 0, rampOn: -1,
    castPos: { x: 0, y: 0, z: 0 }, chantMax: def.meteor?.chant ?? 1.5, collapseT: 0,
    haste: 0,      // 奶蛙：滾石打中後的加速剩餘秒數
    step: 0, stepT: 0, rage: 0, struck: [],      // 鋼鐵戰士：三連斬第幾下、接續時間、狂怒剩餘秒數
    encore: 0, big: false, aegis: 0, ward: 0, charmBy: -1,      // 劉德華：層數、這一招是不是強化版、護罩秒數與剩餘吸收量；charmBy：被誰魅惑
    mute: 0, burst: 0, burstT: 0, ctx: 0, ctxT: 0, ctxOn: -1, soaked: 0, heavy: false, refused: false, frac: 0.5,      // mute：沉默秒數（任何人都可能有）；其餘為防禦龍：連射剩幾發、上下文層數、盾已擋下的傷害、減傷的小數
    pace: 0, paceT: 0, dust: 0, dustBy: -1, dustTick: 0, sleep: 0, sleepGrace: 0, uSlide: 0, uBoost: 0, uSlideDir: { x: 0, z: 1 }, uSlideId: 0, strumStep: 0,      // 三角初華：焦躁舞步、夢塵、昏睡、蹲滑穿障
    binStep: 0, binHits: 0, binHitT: 0, binKind: 'lamp', binBonk: false, binTick: 0, binLeaped: false, binSnipTick: 0, binSnipHit: false, binDodged: 0, sun: 0, blindGold: 0,      // Bin：二刀流、咚！計數、Gwen 連剪、反擊跳斬閃避層數、太陽強化、暖金致盲
    mikuBeat: 0, mikuBeatT: 0, mikuRhythm: 0, mikuAmp: 0, mikuHop: 0, mikuTick: 0, mikuStep: 0, mikuSonicAmp: false,      // 初音未來：節奏累積、加速時間、強化大蔥、高跳加成、音浪計時
    tea: 0, hot: false, fade: false,      // 牢大：喝冰紅茶的動作秒數、曼巴精神是否生效、這一球是不是後仰
    stride: 0, press: 0, sapped: 0, god: 0, grow: 0, chill: 0,      // TheShy：前進 1／後退 -1、進攻吸血剩餘秒數、吸血小數、天神下凡秒數、變大程度 0~1；chill：被矛減速的秒數（任何人都可能有）
    dealt: 0, kills: 0, lives: 1, respawnT: 0, safe: 0, brush: -1, reveal: 0, edgeT: 0, locked: 0, tough: 0, lastFrom: -1, mark: -1,   // 本回合數據；safe：復活後的保護時間
  };
}
