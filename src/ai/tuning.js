// 電腦的難度參數與強弱係數（調電腦強弱改這裡）

/* 共用：react 反應秒數、lead 延遲補償、noise/noiseMove 瞄準誤差（弧度／隨目標角速度）、turn 最大轉速、
   respond 對威脅有反應的機率、recover 掉出場外時自救機率、pause 停頓間隔、sound 聽音誤差（公尺） */
export const SKILL = {
  nailong: {
    easy: { react: 0.42, lead: 0.35, noise: 0.07, noiseMove: 0.05, turn: 3.2, respond: 0.3, recover: 0.5, pause: 3.5, sound: 3.5, chargeR: 5.5, chargeP: 0.16, slamP: 0.05, slamMiss: 3.4, zig: 0.9, zigAmp: 0.35, cover: 0, expose: 0, edgeIQ: 0, combo: 0.1, avert: 0.1 },
    normal: { react: 0.26, lead: 0.7, noise: 0.035, noiseMove: 0.03, turn: 5, respond: 0.65, recover: 0.8, pause: 6, sound: 2.2, chargeR: 6.8, chargeP: 0.35, slamP: 0.12, slamMiss: 2.7, zig: 0.55, zigAmp: 0.75, cover: 0.45, expose: 0.6, edgeIQ: 0.5, combo: 0.5, avert: 0.35 },
    hard: { react: 0.18, lead: 0.9, noise: 0.02, noiseMove: 0.018, turn: 7, respond: 0.9, recover: 0.95, pause: 11, sound: 1.4, chargeR: 7.6, chargeP: 0.6, slamP: 0.22, slamMiss: 2.2, zig: 0.42, zigAmp: 1, cover: 0.7, expose: 1.1, edgeIQ: 0.9, combo: 0.85, avert: 0.6 },
  },
  // holdMin/holdVar 雷射最短照射與隨機延長、settle 對準後再等多久、trigger 手指延遲、tol 可接受的偏差倍率、near 近身警戒距離、flee/quick 對手也是遠程時縮短蓄力的倍率、regain 開始拉開與拉開到的距離、edgeFear 避開場邊的程度
  kangshen: {
    easy: { react: 0.42, lead: 0.4, noise: 0.055, noiseMove: 0.1, turn: 2.8, respond: 0.3, recover: 0.5, pause: 3.5, sound: 3.5, holdMin: 1.45, holdVar: 0.9, trigger: 0.3, settle: 0.28, tol: 1.5, minCharge: 0.9, near: 2.6, minShoot: 5.5, flee: 5.5, regain: 10, gest: 9, aimDelay: 1.35, edgeFear: 0.15, range: 15, avert: 0.1, quick: 0.7, pistolIn: 6, tap: 0.42, flashP: 0.25, wallP: 0.12 },
    normal: { react: 0.26, lead: 0.75, noise: 0.032, noiseMove: 0.055, turn: 4.4, respond: 0.65, recover: 0.8, pause: 6, sound: 2.2, holdMin: 1.15, holdVar: 0.6, trigger: 0.18, settle: 0.22, tol: 1, minCharge: 0.9, near: 3.4, minShoot: 8, flee: 8, regain: 13, gest: 10, aimDelay: 1.1, edgeFear: 0.45, range: 15, avert: 0.35, quick: 0.6, pistolIn: 7.5, tap: 0.32, flashP: 0.7, wallP: 0.35 },
    hard: { react: 0.18, lead: 0.92, noise: 0.018, noiseMove: 0.032, turn: 6.2, respond: 0.9, recover: 0.95, pause: 11, sound: 1.4, holdMin: 1.0, holdVar: 0.35, trigger: 0.11, settle: 0.14, tol: 0.8, minCharge: 0.8, near: 4, minShoot: 8.5, flee: 8.5, regain: 14, gest: 10.5, aimDelay: 0.75, edgeFear: 0.6, range: 15, avert: 0.6, quick: 0.55, pistolIn: 8, tap: 0.25, flashP: 1.2, wallP: 0.6 },
  },
  // aimDelay 冷卻好之後再拖多久、guard 被瞄準或連射時開護盾的積極度、tideP／wellP 每秒施放結界／引力點的機率、brawlP 每輪決定貼身的機率、critP 抓準臨界重擊時機的機率、tap 沒抓準時多拖多久、range 偏好的交戰距離
  jiyue: {
    easy: { react: 0.42, lead: 0.35, noise: 0.075, noiseMove: 0.09, turn: 2.8, respond: 0.3, recover: 0.5, pause: 3.5, sound: 3.5, tol: 1.6, aimDelay: 1, near: 2.6, flee: 5, regain: 9, edgeFear: 0.15, range: 12, avert: 0.1, guard: 1, tideP: 0.4, brawlP: 0.35, critP: 0.1, wellP: 0.3, tap: 0.3 },
    normal: { react: 0.26, lead: 0.7, noise: 0.04, noiseMove: 0.05, turn: 4.4, respond: 0.65, recover: 0.8, pause: 6, sound: 2.2, tol: 1.2, aimDelay: 0.4, near: 3.2, flee: 6.5, regain: 11, edgeFear: 0.45, range: 12, avert: 0.35, guard: 3, tideP: 1, brawlP: 0.55, critP: 0.35, wellP: 0.8, tap: 0.18 },
    hard: { react: 0.18, lead: 0.9, noise: 0.022, noiseMove: 0.028, turn: 6.2, respond: 0.9, recover: 0.95, pause: 11, sound: 1.4, tol: 1, aimDelay: 0.15, near: 3.8, flee: 7, regain: 12, edgeFear: 0.6, range: 12, avert: 0.6, guard: 7, tideP: 2, brawlP: 0.7, critP: 0.65, wellP: 1.6, tap: 0.1 },
  },
  // trigger 停穩後的手指延遲、taps 每次停步點射幾發、runMin/runVar 兩次停步之間的移動時間、spray 連射距離、deagleP 平時用沙鷹的機率（殘血、貼臉另計）
  niko: {
    easy: { react: 0.42, lead: 0.4, noise: 0.06, noiseMove: 0.09, turn: 2.8, respond: 0.3, recover: 0.5, pause: 3.5, sound: 3.5, tol: 1.6, trigger: 0.3, taps: 1, runMin: 0.6, runVar: 1, spray: 6, near: 2.6, flee: 4.5, regain: 9, edgeFear: 0.15, range: 13, avert: 0.1, headP: 0.05, deagleP: 0.15, peekP: 0.3 },
    normal: { react: 0.26, lead: 0.75, noise: 0.034, noiseMove: 0.05, turn: 4.4, respond: 0.65, recover: 0.8, pause: 6, sound: 2.2, tol: 1.1, trigger: 0.15, taps: 2, runMin: 0.4, runVar: 0.7, spray: 8, near: 3.2, flee: 6, regain: 11, edgeFear: 0.45, range: 14, avert: 0.35, headP: 0.15, deagleP: 0.3, peekP: 0.8 },
    hard: { react: 0.18, lead: 0.92, noise: 0.018, noiseMove: 0.03, turn: 6.2, respond: 0.9, recover: 0.95, pause: 11, sound: 1.4, tol: 0.9, trigger: 0.08, taps: 2, runMin: 0.3, runVar: 0.5, spray: 9, near: 3.8, flee: 6.5, regain: 12, edgeFear: 0.6, range: 14, avert: 0.6, headP: 0.3, deagleP: 0.5, peekP: 1.4 },
  },
  // reflex 閃現躲雷射與來襲彈道的積極度、wallP 每秒開禁軍之牆的機率（崖邊、殘血、貼身另有加成）、headP 瞄頭機率
  faker: {
    easy: { react: 0.42, lead: 0.35, noise: 0.07, noiseMove: 0.08, turn: 2.8, respond: 0.3, recover: 0.5, pause: 3.5, sound: 3.5, tol: 1.6, aimDelay: 0.8, near: 2.6, flee: 5, regain: 9, edgeFear: 0.15, range: 11, avert: 0.1, reflex: 0.8, wallP: 0.25, headP: 0.05 },
    normal: { react: 0.25, lead: 0.7, noise: 0.036, noiseMove: 0.045, turn: 4.6, respond: 0.7, recover: 0.85, pause: 6, sound: 2.2, tol: 1.15, aimDelay: 0.35, near: 3.2, flee: 6.5, regain: 11, edgeFear: 0.5, range: 11, avert: 0.4, reflex: 3, wallP: 0.7, headP: 0.2 },
    hard: { react: 0.16, lead: 0.92, noise: 0.02, noiseMove: 0.026, turn: 6.6, respond: 0.95, recover: 0.95, pause: 11, sound: 1.4, tol: 1, aimDelay: 0.12, near: 3.8, flee: 7, regain: 12, edgeFear: 0.7, range: 11, avert: 0.7, reflex: 8, wallP: 1.5, headP: 0.4 },
  },
  // 高壓侵略型斬擊者：dashP 瞬步突進積極度、slashDelay 斬擊間隔、shrineP 開領域意願
  slash_fighter: {
    easy: { react: 0.42, lead: 0.35, noise: 0.08, noiseMove: 0.095, turn: 2.8, respond: 0.3, recover: 0.5, pause: 3.5, sound: 3.5, tol: 1.6, aimDelay: 0.9, near: 2.6, flee: 3.5, regain: 6, edgeFear: 0.2, range: 7.5, avert: 0.1, dashP: 0.28, shrineP: 0.2 },
    normal: { react: 0.26, lead: 0.7, noise: 0.042, noiseMove: 0.055, turn: 4.4, respond: 0.65, recover: 0.8, pause: 6, sound: 2.2, tol: 1.2, aimDelay: 0.45, near: 3.2, flee: 3.5, regain: 6, edgeFear: 0.45, range: 6.5, avert: 0.35, dashP: 0.55, shrineP: 0.45 },
    hard: { react: 0.18, lead: 0.9, noise: 0.024, noiseMove: 0.032, turn: 6.2, respond: 0.9, recover: 0.95, pause: 11, sound: 1.4, tol: 1.0, aimDelay: 0.18, near: 3.8, flee: 3.5, regain: 6, edgeFear: 0.65, range: 5.5, avert: 0.6, dashP: 1.0, shrineP: 0.85 },
  },
};
/* 對戰係數：遠程角色面對某個對手時，失準與出手間隔的倍率（越大越弱、越慢；1 = 照 SKILL 原值）。
   HANDICAP[地圖類型][難度][自己][對手]；edge 有懸崖（蓮華古城）、flat 沒有懸崖（新宿）。由 tools/ai-sim.mjs 反覆對戰調出，讓同難度勝率接近五五波 */
export const HANDICAP = {
  edge: {
    easy: { kangshen: { nailong: 1, jiyue: 1, niko: 1, faker: 1 }, jiyue: { nailong: 1.42, kangshen: 6, niko: 3.3, faker: 3 }, niko: { nailong: 1, kangshen: 1.5, jiyue: 1, faker: 0.6 }, faker: { nailong: 2.2, kangshen: 4.2, jiyue: 1.6, niko: 3.5 } },
    normal: { kangshen: { nailong: 1.75, jiyue: 1, niko: 1.2, faker: 1.25 }, jiyue: { nailong: 2, kangshen: 5, niko: 2.2, faker: 2.3 }, niko: { nailong: 2.4, kangshen: 1, jiyue: 1, faker: 1 }, faker: { nailong: 5.2, kangshen: 3.6, jiyue: 2.3, niko: 3.2 } },
    hard: { kangshen: { nailong: 3, jiyue: 1, niko: 1.8, faker: 1.2 }, jiyue: { nailong: 3.5, kangshen: 3.7, niko: 1.9, faker: 2.9 }, niko: { nailong: 3, kangshen: 1, jiyue: 1, faker: 1 }, faker: { nailong: 9, kangshen: 2.4, jiyue: 3.4, niko: 2.5 } },
  },
  flat: {
    easy: { kangshen: { nailong: 1.15, jiyue: 1, niko: 1, faker: 1 }, jiyue: { nailong: 1.8, kangshen: 5, niko: 3, faker: 3 }, niko: { nailong: 1.7, kangshen: 1.3, jiyue: 1, faker: 0.6 }, faker: { nailong: 2.6, kangshen: 3.3, jiyue: 1.65, niko: 3 } },
    normal: { kangshen: { nailong: 2.8, jiyue: 1, niko: 1.35, faker: 1.5 }, jiyue: { nailong: 3, kangshen: 3, niko: 1.8, faker: 1.6 }, niko: { nailong: 2.95, kangshen: 1.25, jiyue: 1.3, faker: 1 }, faker: { nailong: 6.7, kangshen: 2.8, jiyue: 2.5, niko: 2.6 } },
    hard: { kangshen: { nailong: 6, jiyue: 1, niko: 1.5, faker: 2.4 }, jiyue: { nailong: 6, kangshen: 1.1, niko: 2.1, faker: 2 }, niko: { nailong: 3.8, kangshen: 1, jiyue: 1.7, faker: 1.9 }, faker: { nailong: 12, kangshen: 1.9, jiyue: 3, niko: 2.2 } },
  },
};
