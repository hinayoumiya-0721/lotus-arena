// 角色數值與共用常數（調平衡改這裡）

export const DT = 1 / 60;
export const GRAVITY = 22;
export const DEFS = {
  nailong: {
    name: '奶蛙', hp: 50, r: 0.52, h: 1.95, eye: 1.74, speed: 5.75, jump: 7.8, weight: 1.25, hide: 0.8, grit: 0.8,   // hide：花崗岩皮，常駐減傷；grit：越殘越痛，血量見底時傷害多多少
    cd: { primary: 2.6, secondary: 8, e: 10, g: 9 },
    rock: { windup: 0.22, speed: 19, r: 0.42, life: 1.3, damage: 6, push: 2, slow: 1, haste: 0.8, fast: 1.3 },      // 滾石：打中後對手變慢 slow 秒，自己加速 haste 秒（倍率 fast）
    pound: { at: 0.24, time: 0.5, radius: 4.2, damage: 8, push: 2.5, slow: 0.8 },
    charge: { windup: 0.14, time: 0.55, speed: 17, damage: 10, push: 10.5, up: 4.6 },
    slam: { up: 13.8, forward: 11.0, steer: 18, fall: 27, radius: 5, max: 14, min: 5, push: 9, lift: 7.5, recover: 0.45, high: 1.8, stun: 0.35 },   // high：震波打得到比落點高多少的人
  },
  kangshen: {
    name: '康神', hp: 100, r: 0.36, h: 1.78, eye: 1.66, speed: 6.4, jump: 8.6, weight: 1,
    cd: { primary: 0.95, secondary: 4.4, e: 10, g: 14 },
    shot: { chargeTime: 0.65, aimHold: 0.16, min: 24, max: 40, push: 9, up: 3, scopedSpeed: 0.56, parts: { head: 1.5, body: 1, limb: 0.65 },
      pierce: { base: 0.8, charge: 1.8, loss: 0.22, least: 0.4 } },      // 穿牆：能穿的總厚度（公尺）＝base＋charge×蓄力；每公尺少 loss 傷害，最少剩 least
    pistol: { damage: 6, every: 0.2, mag: 12, reload: 1.4, spread: 0.008, moveSpread: 0.022, near: 9, far: 24, farMult: 0.5, parts: { head: 1.7, body: 1, limb: 0.7 } },
    swap: 0.36,      // shot：真人不用蓄力，每槍都是 max；按住超過 aimHold 秒才開鏡，點一下就是腰射。電腦仍要蓄力
    flash: { windup: 0.16, busy: 0.4, speed: 12, up: 3, fuse: 0.75, range: 18, blind: 2.4, self: 0.6 },
    dash: { time: 0.16, speed: 28 },
    gesture: { time: 1.1, at: 0.7, mult: 1.6, last: 8 },
  },
  jiyue: {
    name: '五條悟', hp: 100, r: 0.36, h: 1.8, eye: 1.66, speed: 6.2, jump: 8.6, weight: 1,
    cd: { primary: 1.6, secondary: 5.5, e: 22, g: 9 },
    // window：上一拳收勢後這段時間內再按＝臨界重擊；early：提早這麼多按也算數；chase：連拳時多出的追身距離；finish：第三拳起的重擊收尾，傷害再乘上這個倍率並打飛
    punch: { range: 2.3, every: 0.42, window: 0.22, early: 0.22, chase: 0.8, damage: 9, crit: 2.2, push: 2.2, stun: 0.1, critStun: 0.3, heal: 4, finish: 1.3, finishPush: 10, finishUp: 4 },
    chain: { hold: 2.5, step: 0.12, max: 5 },   // 連段：hold 秒內接上下一招，傷害每段 +step；同一招（體術除外）連用不累積
    well: { range: 14, radius: 5.5, time: 1.4, pull: 6.5, busy: 0.3, damage: 8, stun: 0.45 },
    regen: { delay: 4, rate: 1.5 },
    orb: { speed: 34, r: 0.3, life: 2.2, damage: 10, push: 7, up: 4.2, stun: 0 },
    dash: { time: 0.1, speed: 52 }, shield: 1,
    hover: { time: 0.9, fall: 1.6 },
    tide: { time: 1.7, at: 0.45, beamAt: 1.15, radius: 12, slow: 2, stagger: 0.35, width: 0.4, damage: 34, push: 9, up: 4, stun: 0.35 },
  },
  niko: {
    name: 'NiKo', hp: 100, r: 0.36, h: 1.83, eye: 1.68, speed: 6.3, jump: 8.4, weight: 1,
    cd: { primary: 0, secondary: 2.6, e: 0 },
    ak: { damage: 5.5, every: 0.12, mag: 30, reload: 2, spread: 0.008, heatSpread: 0.03, moveSpread: 0.035, near: 16, far: 36, farMult: 0.7, crit: 2, still: 0.15, gap: 0.32, parts: { head: 1.8, body: 1, limb: 0.75 } },
    swap: 0.32,
    dash: { time: 0.16, speed: 26 }, steady: 0.8,
    deagle: { damage: 20, every: 0.42, mag: 7, reload: 1.65, spread: 0.012, heatSpread: 0.06, moveSpread: 0.055, near: 14, far: 34, farMult: 0.65, still: 0.15, gap: 0.52, push: 5.5, up: 1.8, stun: 0, headStun: 0.14, slapRange: 3.2, slapCd: 6, parts: { head: 2.0, body: 1, limb: 0.65 } },
    slap: { at: 0.12, time: 0.5, damage: 5, push: 12, up: 4, stun: 0.35 },
  },
  faker: {
    name: 'Faker', hp: 100, r: 0.36, h: 1.76, eye: 1.66, speed: 6.4, jump: 8.6, weight: 1,
    cd: { primary: 0.45, secondary: 3, e: 8, g: 1.6 },
    bolt: { windup: 0.08, speed: 52, r: 0.14, life: 1.1, damage: 14, parts: { head: 1.5, body: 1, limb: 0.75 } },   // 奧術脈衝：細而快，按住會連發
    dash: { time: 0.1, speed: 46 }, ghost: 0.3,   // ghost：閃現後完全無敵的秒數（攻擊會直接穿過去）
    // 禁軍之牆：先噓一聲，at 秒後推出；half 半寬、high 高度、range 推進距離
    wall: { time: 0.74, at: 0.42, speed: 13, range: 10, half: 1.9, high: 2.4, damage: 40, push: 16, up: 4.5, stun: 0.6 },
  },
  donk: {
    name: 'donk', hp: 100, r: 0.36, h: 1.8, eye: 1.66, speed: 6.7, jump: 8.6, weight: 1,
    cd: { primary: 0, secondary: 3, e: 13, g: 1.8 },
    // 跑打步槍：stand 站著不動時多出的散布（移動越快越準）、run 移動或滑步時的射擊間隔倍率、ramp 連續命中同一人的傷害遞增、chip 每發對可破壞掩體的耐久傷害（掩體耐久 2）
    ak: { damage: 3.7, every: 0.115, mag: 35, reload: 1.8, spread: 0.007, heatSpread: 0.014, stand: 0.026, airSpread: 0.012, moveSpread: 0, near: 10, far: 26, farMult: 0.5, run: 0.86, parts: { head: 1.5, body: 1, limb: 0.8 },
      ramp: { step: 0.06, max: 6, hold: 0.7 }, chip: 0.1, chipLight: 0.25 },
    slide: { time: 0.34, speed: 15, side: 0.18, duck: 0.45 },      // side：左右滑比前後多出的速度；duck：視線降低的高度
    flash: { windup: 0.15, busy: 0.3, speed: 17, up: 1.6, fuse: 0.38, prox: 2.4, range: 15, blind: 2, fall: 0.2, self: 0, slow: 0.7 },   // prox：飛到對手面前這個距離就提早引爆；fall：距離造成的衰減；slow：面向閃光的人減速秒數
    frenzy: { time: 3, speed: 1.1, spread: 0.5 },      // 破點狂熱
  },
  slash_fighter: {
    name: '兩面宿儺', hp: 100, r: 0.36, h: 1.8, eye: 1.66, speed: 6.3, jump: 8.6, weight: 1,
    cd: { primary: 0.48, secondary: 4.6, e: 23 },
    slash: { windup: 0.06, speed: 58, r: 0.18, life: 0.52, damage: 11, coverDmg: 2, pierceMult: 0.65, push: 2.2, parts: { head: 1.25, body: 1, limb: 0.8 } },
    dash: { time: 0.13, speed: 40 },
    cleave: { triggerRange: 2.6, range: 3.15, time: 0.52, hits: [0.08, 0.22, 0.36], damages: [7, 8, 12], push: 6.2, up: 2.3, stun: 0.25, coverRadius: 2.4 },
    shrine: { time: 2.6, at: 0.42, endAt: 1.87, tickEvery: 0.27, radius: 11, coverRadius: 8.5, tickDmg: 4, slow: 0.42, fugaDrawAt: 1.87, fugaAt: 2.22, fugaSpeed: 44, fugaR: 0.35, fugaLife: 1.3, fugaRadius: 4.8, fugaMax: 28, fugaMin: 14, fugaPush: 12, fugaUp: 4.8, fugaStun: 0.32 },
  },
  // 重裝鬥士：正面架拐硬推、蓄力撞飛打斷、破陣狂怒拆盾換攻（邏輯在 sim/iron.js）
  iron_warrior: {
    name: '卡桑帝', hp: 145, r: 0.46, h: 1.9, eye: 1.745, speed: 5.6, jump: 7.6, weight: 1.35,
    cd: { primary: 0.62, secondary: 4.4, e: 24 },
    smash: { windup: 0.22, damage: 14, range: 2.75, cos: 0.3, push: 4.5, stun: 0.08, coverRadius: 1.25, keep: 1.35 },
    quake: { at: 0.4, time: 0.72, every: 1.0, step: 5.2, range: 5.6, half: 0.95, damage: 18, push: 5.5, up: 6.4, stun: 0.45 },
    guard: { time: 1.2, min: 0.12, limit: 2.6, move: 0.55, cone: 0.34, cut: 0.68, resist: 0.5 },      // cone：正面約 ±70°；resist：擋得住的暈眩秒數上限
    ram: { time: [0.17, 0.42], speed: 15.5, damage: [12, 25], push: [9, 14.5], up: [3.6, 5], stun: [0.35, 0.6] },
    haul: { reach: 0.36, drag: 0.34, speed: 16.5, damage: 16, slam: 7, push: 13.5, up: 4.4, stun: 0.55 },
    rage: { at: 0.16, roar: 0.62, time: 6.5, taken: 1.25, speed: 1.3, weight: 1.05, every: 0.36, windup: 0.13, damage: 10, pure: 4, range: 2.65, cos: 0.3, push: 2.2, stun: 0.05, coverRadius: 1.2 },   // taken：受到的傷害倍率；pure：不吃任何減傷的附加傷害
  },
  // 音律輔助法師：左右鍵累積層數，滿 2 層後下一招變強化版；護罩吸傷加速；大招魅惑（邏輯在 sim/melody.js）
  melody_support: {
    name: '劉德華', hp: 100, r: 0.36, h: 1.8, eye: 1.66, speed: 6.2, jump: 8.6, weight: 1, encore: 2,
    cd: { primary: 0.62, secondary: 8, e: 24 },
    note: { windup: 0.1, speed: 42, r: 0.2, life: 0.72, damage: 13, push: 1.5, parts: { head: 1.25, body: 1, limb: 0.85 },
      blast: { radius: 2.7, damage: 10, cover: 0.55, push: 3, slow: 0.35 } },      // cover：隔著牆被震到時的傷害倍率
    aegis: { time: 2.5, absorb: 22, speed: 1.27, busy: 0.2, heal: 9, radius: 2.6, damage: 4, push: 7, up: 2.2 },
    finale: { at: 0.38, time: 0.95, speed: 27, range: 15, half: 0.44, high: 2.3, damage: 22, push: 1.5, charm: [1.2, 1.6], bigRange: 3, extend: 2.5, extendMax: 9 },   // half：扇形半角（弧度）；extend：每命中一人延長的公尺數
  },
  defense_dragon: {
    name: 'GPT娘（防禦龍）', hp: 120, r: 0.42, h: 1.82, eye: 1.66, speed: 5.7, jump: 8, weight: 1.35, armor: 0.15,      // armor：每次受傷固定減免的比例
    hover: { time: 1.1, fall: 1.5, drift: 1.12 },
    cd: { primary: 0.74, secondary: 6.5, e: 28 },
    token: { count: 3, windup: 0.05, gap: 0.07, speed: 46, r: 0.22, life: 0.95, damage: 5.5, push: 0.5, parts: { head: 1.3, body: 1, limb: 0.85 }, ctxSpeed: 0.05, ctxMax: 6, ctxHold: 2.5 },      // ctx：連續命中同一人累積的上下文層數，每層彈速 +5%
    refuse: { time: 1.3, cone: 0.2, cut: 0.85, quota: 24, heavy: 28, heal: [6, 8], tail: { at: 0.2, range: 2.7, damage: 15, push: 13, up: 4.2, stun: 0.3 } },      // cone：正面約 ±78°；quota／heavy：累計擋下多少或單次多重會回血
    think: { at: 0.9, time: 1.3, cut: 0.5, radius: 9, high: 3, damage: 24, cover: 0.6, coverRadius: 3.5, push: 6, up: 2.4, mute: 2 },
  },
  arcane_mage: {
    name: '惠惠', hp: 95, r: 0.42, h: 1.56, eye: 1.44, speed: 6.4, jump: 7.4, weight: 0.9,
    cd: { primary: 0.56, secondary: 5.5, e: 26, g: 0 },
    mbolt: { speed: 24, life: 1.9, r: 0.22, gravity: 3.4, arcUp: 0.06, homing: 2.6, homingMin: 2.5, homingMax: 22, damage: 15, parts: { head: 1.25, body: 1, limb: 0.85 }, windup: 0.12, push: 2.0, splash: { radius: 1.2, mult: 0.4 } },   // splash：炸開時波及旁邊的人（直接命中的人不會再吃一次）
    dash: { time: 0.17, speed: 22 },
    rune: { radius: 2.8, life: 3.4, slow: 0.55 },
    meteor: { chant: 1.5, lockAt: 0.85, range: 26, radius: 8.5, maxDmg: 78, minDmg: 32, push: 18, up: 9.5, stun: 0.65, collapse: 3.2, interruptPush: 7.5, interruptCd: 8 },
  },
  // 三角初華：高機動脆皮外圈風箏法核（莉莉亞跑速＋蹲滑路障＋復仇滾木 cos 睦）
  misumi_uika: {
    name: '三角初華', hp: 88, speed: 6.4, jump: 7.4, r: 0.42, h: 1.66, eye: 1.50, weight: 0.9,
    cd: { primary: 0.72, secondary: 4.5, e: 8.2, g: 0 },
    pace: { max: 4, bonus: 0.06, hold: 3.5 },
    dust: { duration: 3.5, tickEvery: 0.5, tickDmg: 1.5 },
    guitar: { windup: 0.11, range: 5.8, inner: 3.1, halfAngle: 1.08, innerDmg: 10, outerDmg: 18, push: 3.2, outerPush: 5.2, up: 1.4, coverDmg: 1, band: 2.1, tilt: 3.4 },
    barrier: { hp: 45, life: 7.0, max: 2, dist: 2.15, halfW: 1.12, halfD: 0.24, height: 1.18, slideTrigger: 1.05, slideDur: 0.34, boostDur: 1.1, boostMult: 1.24, slideSpeed: 10.6 },
    log: { windup: 0.16, time: 0.38, speed: 16.5, range: 24, radius: 0.72, halfW: 1.05, damage: 16, push: 13.5, up: 4.8, sleep: 1.35, wakeBonus: 16, wakeMinDmg: 14 },
  },
  // Bin（世一上）：路燈剪刀二刀流＋第三下「咚！」＋剛背背後 40% 減傷＋反擊風暴跳斬＋太陽升起致盲旋風
  bin_toplaner: {
    name: 'Bin', hp: 125, r: 0.40, h: 1.82, eye: 1.66, speed: 6.75, jump: 8.5, weight: 1.12,
    cd: { primary: 0.46, secondary: 6.5, e: 20, g: 0 },
    bristle: { backCut: 0.40 },
    lamp: { windup: 0.12, every: 0.48, range: 2.75, cos: 0.28, damage: 14, push: 5.8, up: 1.6, stun: 0.12, coverRadius: 1.55, bonkBonus: 14, hitHold: 4.0 },
    snip: { time: 0.44, every: 0.52, ticks: [0.09, 0.21, 0.35], dmg: [5, 5, 10], range: 3.35, finalRange: 3.75, cos: 0.42, centerCos: 0.88, centerBonus: 6, push: 1.6, finalPush: 4.2, up: 1.2, penBonus: 9 },
    counter: { dur: 1.1, speed: 1.24, leapTime: 0.24, leapSpeed: 21, leapUp: 5.2, leapMinT: 0.12, radius: 3.1, damage: 16, push: 7.2, up: 3.2, stun: 0.8, cone: -0.35, dodgeBonus: 0.20, dodgeMax: 5 },
    rising: { time: 0.72, dashSpeed: 15.5, ticks: [0.12, 0.30, 0.48, 0.64], tickDmg: 9, radius: 4.1, push: 8.5, up: 3.2, blindRadius: 11.5, blindDur: 0.6, blindCos: 0.25, buffDur: 5.0, buffDr: 0.20, buffAtk: 0.72 },
  },
  // 初音未來：高機動甩蔥游擊／音浪連射角（世界第一的節奏 4 命中加速、音階衝刺高跳、1.6s 超高速電子音浪）
  hatsune_miku: {
    name: '初音未來', hp: 95, r: 0.38, h: 1.66, eye: 1.50, speed: 6.75, jump: 8.6, weight: 0.92,
    cd: { primary: 0.42, secondary: 4.2, e: 20, g: 0 },
    rhythm: { hits: 4, dur: 2.5, hold: 5.0, speedMult: 1.14, projMult: 1.28, dmgMult: 1.20 },
    leek: { windup: 0.08, speed: 38, r: 0.20, life: 1.35, gravity: 2.2, arcUp: 0.025, damage: 12, push: 2.0, parts: { head: 1.3, body: 1, limb: 0.85 } },
    dash: { time: 0.17, speed: 26, hopDur: 1.5, hopMult: 1.28 },
    sonic: { dur: 1.6, startAt: 0.14, tickEvery: 0.16, range: 22, radius: 0.62, damage: 6, ampDamage: 7, push: 4.5, slow: 0.35, coverChip: 0.55 },
  },
  // 牢大：投籃沿拋物線（ball）、肘擊後喝冰紅茶（elbow）、升空墜擊（air）、半血以下強化（mamba）
  lao_da: {
    name: '牢大', hp: 115, r: 0.38, h: 1.90, eye: 1.74, speed: 6.5, jump: 9.8, weight: 1,
    cd: { primary: 0.85, secondary: 7, e: 22, g: 0 },
    ball: { windup: 0.14, speed: 17, gravity: 15, reach: 26, maxUp: 17, lift: 0.12, r: 0.24, life: 3.2, damage: 15, airMult: 1.25, airSpeed: 1.3, drift: 4.6, float: 1.2, push: 1.5 },
    elbow: { time: 0.26, speed: 16.5, range: 1.05, damage: 15, push: 9.5, up: 3, stun: 0.45, heal: 10, tea: 0.7, boost: 1.2, boostMult: 1.2 },
    air: { rise: 0.24, height: 5.4, ceil: 8, hang: 0.9, reach: 10, fall: 30, glide: 34, limit: 0.9, radius: 4.2, max: 36, min: 18, push: 6.5, lift: 7.2, stun: 0.7, recover: 0.42 },
    mamba: { at: 0.5, speed: 1.12, jump: 1.1 },
  },
  // TheShy（馬頭）：前進加速吸血（stride）、擲矛（spear）、外圈甜區重砸（darkin）、變身強化（god）
  theshy_top: {
    name: 'TheShy', hp: 95, r: 0.38, h: 1.84, eye: 1.66, speed: 6.6, jump: 8.6, weight: 1,
    cd: { primary: 0.75, secondary: 5.2, e: 22, g: 0 },
    stride: { cos: 0.35, fast: 1.15, slowed: 0.9, sap: 0.15, hold: 0.4 },
    spear: { windup: 0.14, speed: 38, life: 0.5, r: 0.18, damage: 16, push: 1.2, chill: 0.5 },
    darkin: { time: 0.62, at: 0.3, from: 0.08, lunge: 9.5, range: 3.7, sweet: 1.9, cos: 0.45, inner: 20, outer: 32, push: 6, nudge: 4, lift: 6.4, stun: 0.6 },
    god: { time: 5, roar: 0.5, swell: 0.22, size: 1.15, sap: 0.35, reach: 1.25, cdMult: 0.65, extend: 2 },
  },
};
export const SLOW = 0.4;                                        // 資訊過載減速時的速度倍率
export const CHILL = 0.78;                                       // TheShy 的矛造成的輕微減速
export const moveBlur = f => Math.min(1, Math.hypot(f.vel.x, f.vel.z) / f.def.speed + (f.onGround ? 0 : 0.6));   // 移動、騰空造成的失準 0~1
// 手上槍枝此刻的散布角（弧度）；開火與準星共用，準星才會跟實際彈著一致
export function spreadOf(f) {
  const s = f.def[f.weapon]; if (!s?.spread) return 0;
  if (s.stand) return (s.spread + s.heatSpread * f.heat + s.stand * (1 - runBlend(f)) + (f.onGround ? 0 : s.airSpread)) * (f.frenzy > 0 ? f.def.frenzy.spread : 1);   // 跑打：反過來，站著才不準
  if (s.gap && f.sinceShot >= s.gap && (f.steady > 0 || f.still >= s.still) && f.onGround) return f.weapon === 'ak' ? 0 : 0.002;
  return s.spread + (s.heatSpread || 0) * f.heat + s.moveSpread * moveBlur(f);
}
export const runBlend = f => f.state === 'slide' ? 1 : Math.min(1, Math.hypot(f.vel.x, f.vel.z) / (f.def.speed * 0.55));   // donk 的「有在跑」程度 0~1
// 滑步時視線壓低多少（公尺）；頭尾平滑，射線起點與鏡頭共用
export function duckOf(f) {
  if (f.state === 'collapse') return 1.05;
  if (f.uSlide > 0 && f.def.barrier) {
    const d = f.def.barrier.slideDur, p = 1 - Math.max(0, Math.min(1, f.uSlide / d));
    const k = Math.max(0, Math.min(1, p / 0.22, (1 - p) / 0.28));
    return 0.58 * k * k * (3 - 2 * k);
  }
  const s = f.def.slide; if (!s || f.state !== 'slide') return 0;
  const k = Math.max(0, Math.min(1, f.t / 0.08, (s.time - f.t) / 0.1)); return s.duck * k * k * (3 - 2 * k);
}
export const COYOTE = 0.09;                                            // 剛走出邊緣仍可起跳的時間
export const STEADY_STATES = { gesture: 0.35, tide: 0.3, slap: 0.3, wall: 0.3, cleave: 0.45, shrine: 0.2, guard: 0.55, finale: 0.35, refuse: 0.6, think: 0.3, log: 0.35, spin: 1.24, snip: 0.65, sonic: 0.42, descend: 0.55 };   // 施放中仍可緩步移動的狀態與速度倍率

export const emptyIntent = () => ({ mx: 0, my: 0, yaw: 0, pitch: 0, jump: false, primary: false, primaryPressed: false, primaryReleased: false, cancel: false, secondary: false, secondaryPressed: false, shiftPressed: false, ePressed: false, fPressed: false, gPressed: false, rPressed: false, swapPressed: false, slot: 0 });

export const forward = (yaw, pitch = 0) => ({ x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) });
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// ids: [玩家0角色, 玩家1角色]
// training：訓練場規則，沒有人會倒下（打空就補滿、掉落就回到起點）；{ noCd } 為玩家技能幾乎不用等
// ffa：大亂鬥規則 { lives, kills, wait, safe }（見 rules.js）；兩人對戰不傳
export const GATE_DAMAGE = 0.65;      // 穿過木門後剩下的傷害倍率
export const VEIL = { damage: 8, every: 0.6, touch: 0.12, push: 6 };      // 結界：每次扣血、間隔秒數、觸發距離、彈開速度
