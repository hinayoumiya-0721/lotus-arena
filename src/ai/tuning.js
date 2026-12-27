// 電腦的難度參數與強弱係數（調電腦強弱改這裡）

/* 共用：react 反應秒數、lead 延遲補償、noise/noiseMove 瞄準誤差（弧度／隨目標角速度）、turn 最大轉速、
   respond 對威脅有反應的機率、recover 掉出場外時自救機率、pause 停頓間隔、sound 聽音誤差（公尺） */
export const SKILL = {
  // smiteP／godP：每秒交暗裔利刃／天神下凡的積極度；range：劍還沒好時想維持的距離
  theshy_top: {
    easy: { react: 0.56, lead: 0.2, noise: 0.095, noiseMove: 0.11, turn: 2.3, respond: 0.18, recover: 0.36, pause: 2.2, sound: 4.5, tol: 1.65, aimDelay: 0.9, near: 2.6, flee: 0, regain: 3.5, edgeFear: 0.2, range: 6.5, avert: 0.05, smiteP: 1, godP: 0.25 },
    normal: { react: 0.32, lead: 0.56, noise: 0.044, noiseMove: 0.054, turn: 4.2, respond: 0.55, recover: 0.76, pause: 4.4, sound: 2.6, tol: 1.2, aimDelay: 0.35, near: 2.6, flee: 0, regain: 3.5, edgeFear: 0.45, range: 6, avert: 0.28, smiteP: 5, godP: 1 },
    hard: { react: 0.17, lead: 0.91, noise: 0.02, noiseMove: 0.026, turn: 6.9, respond: 0.93, recover: 0.95, pause: 10, sound: 1.35, tol: 1, aimDelay: 0.09, near: 2.6, flee: 0, regain: 3.5, edgeFear: 0.65, range: 5.6, avert: 0.65, smiteP: 11, godP: 2 },
    shura: { react: 0.115, lead: 0.965, noise: 0.011, noiseMove: 0.015, turn: 8.5, respond: 0.98, recover: 0.98, pause: 16, sound: 0.88, tol: 0.85, aimDelay: 0.04, near: 2.6, flee: 0, regain: 3.5, edgeFear: 0.75, range: 5.4, avert: 0.85, smiteP: 14, godP: 2.6 },
  },
  // jumpP 投籃前先跳起來（後仰增傷）的機率、elbowP／dunkP 每秒交肘擊／墜擊的積極度
  lao_da: {
    easy: { react: 0.56, lead: 0.2, noise: 0.09, noiseMove: 0.1, turn: 2.3, respond: 0.15, recover: 0.35, pause: 2.4, sound: 4.5, tol: 1.75, aimDelay: 1.1, near: 2.4, flee: 4.5, regain: 8, edgeFear: 0.15, range: 10, avert: 0.05, jumpP: 0.35, elbowP: 0.5, dunkP: 0.12 },
    normal: { react: 0.33, lead: 0.55, noise: 0.042, noiseMove: 0.052, turn: 4, respond: 0.48, recover: 0.75, pause: 4.8, sound: 2.7, tol: 1.25, aimDelay: 0.4, near: 3, flee: 5.5, regain: 9.5, edgeFear: 0.45, range: 9.5, avert: 0.28, jumpP: 0.65, elbowP: 1.8, dunkP: 0.45 },
    hard: { react: 0.17, lead: 0.92, noise: 0.02, noiseMove: 0.026, turn: 6.6, respond: 0.92, recover: 0.95, pause: 11, sound: 1.4, tol: 1, aimDelay: 0.1, near: 3.8, flee: 5.5, regain: 10, edgeFear: 0.7, range: 9, avert: 0.65, jumpP: 0.9, elbowP: 5, dunkP: 1.3 },
    shura: { react: 0.12, lead: 0.97, noise: 0.011, noiseMove: 0.015, turn: 8.2, respond: 0.97, recover: 0.98, pause: 16, sound: 0.9, tol: 0.85, aimDelay: 0.04, near: 4.2, flee: 5.5, regain: 10, edgeFear: 0.75, range: 9, avert: 0.85, jumpP: 0.95, elbowP: 8, dunkP: 2.2 },
  },
  nailong: {
    easy: { react: 0.56, lead: 0.2, noise: 0.095, noiseMove: 0.068, turn: 2.4, respond: 0.15, recover: 0.35, pause: 2.4, sound: 4.5, chargeR: 4.8, chargeP: 0.12, slamP: 0.03, slamMiss: 3.6, zig: 1.1, zigAmp: 0.25, cover: 0, expose: 0, edgeIQ: 0, combo: 0.05, avert: 0.05 },
    normal: { react: 0.33, lead: 0.55, noise: 0.042, noiseMove: 0.036, turn: 4.0, respond: 0.48, recover: 0.72, pause: 4.8, sound: 2.7, chargeR: 6.4, chargeP: 0.28, slamP: 0.1, slamMiss: 2.9, zig: 0.7, zigAmp: 0.6, cover: 0.35, expose: 0.5, edgeIQ: 0.4, combo: 0.4, avert: 0.25 },
    hard: { react: 0.18, lead: 0.9, noise: 0.02, noiseMove: 0.018, turn: 7, respond: 0.9, recover: 0.95, pause: 11, sound: 1.4, chargeR: 7.6, chargeP: 0.6, slamP: 0.22, slamMiss: 2.2, zig: 0.42, zigAmp: 1, cover: 0.7, expose: 1.1, edgeIQ: 0.9, combo: 0.85, avert: 0.6 },
    shura: { react: 0.12, lead: 0.96, noise: 0.012, noiseMove: 0.01, turn: 8.5, respond: 0.96, recover: 0.98, pause: 16, sound: 0.9, chargeR: 8.4, chargeP: 0.85, slamP: 0.35, slamMiss: 1.8, zig: 0.35, zigAmp: 1.1, cover: 0.8, expose: 1.2, edgeIQ: 0.95, combo: 0.95, avert: 0.8 },
  },
  // holdMin/holdVar 雷射最短照射與隨機延長、settle 對準後再等多久、trigger 手指延遲、tol 可接受的偏差倍率、near 近身警戒距離、flee/quick 對手也是遠程時縮短蓄力的倍率、regain 開始拉開與拉開到的距離、edgeFear 避開場邊的程度
  kangshen: {
    easy: { react: 0.56, lead: 0.2, noise: 0.074, noiseMove: 0.135, turn: 2.2, respond: 0.15, recover: 0.35, pause: 2.4, sound: 4.5, holdMin: 1.95, holdVar: 1.1, trigger: 0.4, settle: 0.36, tol: 1.7, minCharge: 0.95, near: 2.4, minShoot: 5.5, flee: 5.5, regain: 10, gest: 9, aimDelay: 1.8, edgeFear: 0.15, range: 15, avert: 0.05, quick: 0.75, pistolIn: 5.5, tap: 0.52, flashP: 0.12, wallP: 0.08 },
    normal: { react: 0.33, lead: 0.55, noise: 0.038, noiseMove: 0.066, turn: 3.8, respond: 0.48, recover: 0.72, pause: 4.8, sound: 2.7, holdMin: 1.38, holdVar: 0.72, trigger: 0.23, settle: 0.27, tol: 1.15, minCharge: 0.9, near: 3.2, minShoot: 8, flee: 8, regain: 13, gest: 10, aimDelay: 1.35, edgeFear: 0.4, range: 15, avert: 0.25, quick: 0.65, pistolIn: 7, tap: 0.38, flashP: 0.5, wallP: 0.28 },
    hard: { react: 0.18, lead: 0.92, noise: 0.018, noiseMove: 0.032, turn: 6.2, respond: 0.9, recover: 0.95, pause: 11, sound: 1.4, holdMin: 1.0, holdVar: 0.35, trigger: 0.11, settle: 0.14, tol: 0.8, minCharge: 0.8, near: 4, minShoot: 8.5, flee: 8.5, regain: 14, gest: 10.5, aimDelay: 0.75, edgeFear: 0.6, range: 15, avert: 0.6, quick: 0.55, pistolIn: 8, tap: 0.25, flashP: 1.2, wallP: 0.6 },
    shura: { react: 0.12, lead: 0.97, noise: 0.01, noiseMove: 0.018, turn: 7.8, respond: 0.96, recover: 0.98, pause: 16, sound: 0.9, holdMin: 0.65, holdVar: 0.2, trigger: 0.06, settle: 0.08, tol: 0.65, minCharge: 0.7, near: 4.5, minShoot: 8, flee: 8.5, regain: 14, gest: 9.5, aimDelay: 0.35, edgeFear: 0.7, range: 15, avert: 0.85, quick: 0.5, pistolIn: 8.5, tap: 0.18, flashP: 1.7, wallP: 0.85 },
  },
  // aimDelay 冷卻好之後再拖多久、guard 被瞄準或連射時開護盾的積極度、tideP／wellP 每秒施放結界／引力點的機率、brawlP 每輪決定貼身的機率、critP 抓準臨界重擊時機的機率、tap 沒抓準時多拖多久、range 偏好的交戰距離
  jiyue: {
    easy: { react: 0.56, lead: 0.2, noise: 0.1, noiseMove: 0.12, turn: 2.3, respond: 0.15, recover: 0.35, pause: 2.4, sound: 4.5, tol: 1.75, aimDelay: 1.35, near: 2.4, flee: 5, regain: 9, edgeFear: 0.15, range: 12, avert: 0.05, guard: 0.6, tideP: 0.22, brawlP: 0.28, critP: 0.05, wellP: 0.18, tap: 0.38 },
    normal: { react: 0.33, lead: 0.55, noise: 0.048, noiseMove: 0.06, turn: 3.9, respond: 0.48, recover: 0.72, pause: 4.8, sound: 2.7, tol: 1.3, aimDelay: 0.52, near: 3.0, flee: 6.5, regain: 11, edgeFear: 0.4, range: 12, avert: 0.25, guard: 2.2, tideP: 0.72, brawlP: 0.5, critP: 0.25, wellP: 0.6, tap: 0.22 },
    hard: { react: 0.18, lead: 0.9, noise: 0.022, noiseMove: 0.028, turn: 6.2, respond: 0.9, recover: 0.95, pause: 11, sound: 1.4, tol: 1, aimDelay: 0.15, near: 3.8, flee: 7, regain: 12, edgeFear: 0.6, range: 12, avert: 0.6, guard: 7, tideP: 2, brawlP: 0.7, critP: 0.65, wellP: 1.6, tap: 0.1 },
    shura: { react: 0.12, lead: 0.96, noise: 0.012, noiseMove: 0.016, turn: 7.8, respond: 0.96, recover: 0.98, pause: 16, sound: 0.9, tol: 0.85, aimDelay: 0.05, near: 4.2, flee: 7, regain: 12, edgeFear: 0.7, range: 11, avert: 0.85, guard: 11, tideP: 3.0, brawlP: 0.82, critP: 0.88, wellP: 2.3, tap: 0.05 },
  },
  // trigger 停穩後的手指延遲、taps 每次停步點射幾發、runMin/runVar 兩次停步之間的移動時間、spray 連射距離、deagleP 平時用沙鷹的機率（殘血、貼臉另計）
  niko: {
    easy: { react: 0.56, lead: 0.2, noise: 0.082, noiseMove: 0.12, turn: 2.3, respond: 0.15, recover: 0.35, pause: 2.4, sound: 4.5, tol: 1.75, trigger: 0.42, taps: 1, runMin: 0.8, runVar: 1.2, spray: 5.5, near: 2.4, flee: 4.5, regain: 9, edgeFear: 0.15, range: 13, avert: 0.05, headP: 0.02, deagleP: 0.1, peekP: 0.2 },
    normal: { react: 0.33, lead: 0.55, noise: 0.041, noiseMove: 0.06, turn: 3.9, respond: 0.48, recover: 0.72, pause: 4.8, sound: 2.7, tol: 1.2, trigger: 0.2, taps: 2, runMin: 0.48, runVar: 0.8, spray: 7.5, near: 3.0, flee: 6, regain: 11, edgeFear: 0.4, range: 14, avert: 0.25, headP: 0.1, deagleP: 0.25, peekP: 0.65 },
    hard: { react: 0.18, lead: 0.92, noise: 0.018, noiseMove: 0.03, turn: 6.2, respond: 0.9, recover: 0.95, pause: 11, sound: 1.4, tol: 0.9, trigger: 0.08, taps: 2, runMin: 0.3, runVar: 0.5, spray: 9, near: 3.8, flee: 6.5, regain: 12, edgeFear: 0.6, range: 14, avert: 0.6, headP: 0.3, deagleP: 0.5, peekP: 1.4 },
    shura: { react: 0.12, lead: 0.97, noise: 0.01, noiseMove: 0.016, turn: 7.8, respond: 0.96, recover: 0.98, pause: 16, sound: 0.9, tol: 0.75, trigger: 0.04, taps: 3, runMin: 0.22, runVar: 0.35, spray: 9.5, near: 4.2, flee: 6.5, regain: 12, edgeFear: 0.7, range: 14, avert: 0.85, headP: 0.55, deagleP: 0.65, peekP: 2.0 },
  },
  // reflex 閃現躲雷射與來襲彈道的積極度、wallP 每秒開禁軍之牆的機率（崖邊、殘血、貼身另有加成）、headP 瞄頭機率
  faker: {
    easy: { react: 0.56, lead: 0.2, noise: 0.095, noiseMove: 0.108, turn: 2.3, respond: 0.15, recover: 0.35, pause: 2.4, sound: 4.5, tol: 1.75, aimDelay: 1.1, near: 2.4, flee: 5, regain: 9, edgeFear: 0.15, range: 11, avert: 0.05, reflex: 0.4, wallP: 0.16, headP: 0.02 },
    normal: { react: 0.33, lead: 0.55, noise: 0.044, noiseMove: 0.054, turn: 4.0, respond: 0.48, recover: 0.75, pause: 4.8, sound: 2.7, tol: 1.25, aimDelay: 0.48, near: 3.0, flee: 6.5, regain: 11, edgeFear: 0.45, range: 11, avert: 0.28, reflex: 2.2, wallP: 0.5, headP: 0.14 },
    hard: { react: 0.16, lead: 0.92, noise: 0.02, noiseMove: 0.026, turn: 6.6, respond: 0.95, recover: 0.95, pause: 11, sound: 1.4, tol: 1, aimDelay: 0.12, near: 3.8, flee: 7, regain: 12, edgeFear: 0.7, range: 11, avert: 0.7, reflex: 8, wallP: 1.5, headP: 0.4 },
    shura: { react: 0.11, lead: 0.97, noise: 0.011, noiseMove: 0.015, turn: 8.2, respond: 0.98, recover: 0.98, pause: 16, sound: 0.9, tol: 0.85, aimDelay: 0.04, near: 4.2, flee: 7, regain: 12, edgeFear: 0.75, range: 11, avert: 0.85, reflex: 12, wallP: 2.3, headP: 0.65 },
  },
  // 極端侵略破點型：popP 每次檢查時丟貼臉瞬閃的積極度、swingP 滑步拉槍的積極度、burst／rest 連射與停火的秒數、zig AD 扭槍的換邊間隔、range 想貼到的距離、keep 面對近戰角色時保持的距離
  donk: {
    easy: { react: 0.56, lead: 0.2, noise: 0.055, noiseMove: 0.07, turn: 2.4, respond: 0.15, recover: 0.35, pause: 2.4, sound: 4.5, tol: 1.75, near: 2.4, flee: 3.5, regain: 6, edgeFear: 0.15, range: 5, keep: 7.5, avert: 0.05, headP: 0.02, popP: 0.12, swingP: 0.15, burst: 0.7, rest: 0.45, zig: 0.9 },
    normal: { react: 0.33, lead: 0.55, noise: 0.05, noiseMove: 0.062, turn: 4.1, respond: 0.48, recover: 0.75, pause: 5.5, sound: 2.7, tol: 1.35, near: 3, flee: 3.5, regain: 6, edgeFear: 0.45, range: 4, keep: 8, avert: 0.25, headP: 0.12, popP: 0.5, swingP: 0.6, burst: 0.8, rest: 0.35, zig: 0.55 },
    hard: { react: 0.18, lead: 0.92, noise: 0.022, noiseMove: 0.03, turn: 6.6, respond: 0.9, recover: 0.95, pause: 13, sound: 1.4, tol: 1.05, near: 3.8, flee: 3.5, regain: 6, edgeFear: 0.7, range: 3.5, keep: 8.5, avert: 0.6, headP: 0.35, popP: 1.2, swingP: 1.5, burst: 1.4, rest: 0.12, zig: 0.38 },
    shura: { react: 0.12, lead: 0.97, noise: 0.012, noiseMove: 0.016, turn: 8.2, respond: 0.97, recover: 0.98, pause: 18, sound: 0.9, tol: 0.9, near: 4.2, flee: 3.5, regain: 6, edgeFear: 0.75, range: 3, keep: 8.5, avert: 0.85, headP: 0.6, popP: 2, swingP: 2.4, burst: 2.2, rest: 0.05, zig: 0.32 },
  },
  // 高壓侵略型斬擊者：dashP 瞬步突進積極度、slashDelay 斬擊間隔、shrineP 開領域意願
  slash_fighter: {
    easy: { react: 0.56, lead: 0.2, noise: 0.108, noiseMove: 0.128, turn: 2.3, respond: 0.15, recover: 0.35, pause: 2.4, sound: 4.5, tol: 1.75, aimDelay: 1.25, near: 2.4, flee: 3.5, regain: 6, edgeFear: 0.15, range: 7.5, avert: 0.05, dashP: 0.16, shrineP: 0.12 },
    normal: { react: 0.33, lead: 0.55, noise: 0.05, noiseMove: 0.066, turn: 4.0, respond: 0.48, recover: 0.72, pause: 4.8, sound: 2.7, tol: 1.3, aimDelay: 0.56, near: 3.0, flee: 3.5, regain: 6, edgeFear: 0.4, range: 6.5, avert: 0.25, dashP: 0.42, shrineP: 0.35 },
    hard: { react: 0.18, lead: 0.9, noise: 0.024, noiseMove: 0.032, turn: 6.2, respond: 0.9, recover: 0.95, pause: 11, sound: 1.4, tol: 1.0, aimDelay: 0.18, near: 3.8, flee: 3.5, regain: 6, edgeFear: 0.65, range: 5.5, avert: 0.6, dashP: 1.0, shrineP: 0.85 },
    shura: { react: 0.12, lead: 0.96, noise: 0.013, noiseMove: 0.018, turn: 8.0, respond: 0.96, recover: 0.98, pause: 16, sound: 0.9, tol: 0.85, aimDelay: 0.05, near: 4.2, flee: 3.5, regain: 6, edgeFear: 0.7, range: 5.5, avert: 0.8, dashP: 1.8, shrineP: 1.5 },
  },
  // 風箏＋控場反打：aegisP 開護罩的積極度、finaleP 放謝幕曲的積極度、headP 瞄頭機率
  melody_support: {
    easy: { react: 0.56, lead: 0.2, noise: 0.095, noiseMove: 0.108, turn: 2.3, respond: 0.15, recover: 0.35, pause: 2.4, sound: 4.5, tol: 1.75, aimDelay: 1.1, near: 2.4, flee: 5, regain: 9, edgeFear: 0.15, range: 9.5, avert: 0.05, headP: 0.02, aegisP: 0.5, finaleP: 0.14 },
    normal: { react: 0.33, lead: 0.55, noise: 0.044, noiseMove: 0.054, turn: 4.0, respond: 0.48, recover: 0.75, pause: 4.8, sound: 2.7, tol: 1.25, aimDelay: 0.48, near: 3.0, flee: 6.5, regain: 11, edgeFear: 0.45, range: 9.5, avert: 0.28, headP: 0.12, aegisP: 1.6, finaleP: 0.4 },
    hard: { react: 0.17, lead: 0.92, noise: 0.02, noiseMove: 0.026, turn: 6.6, respond: 0.95, recover: 0.95, pause: 11, sound: 1.4, tol: 1, aimDelay: 0.12, near: 3.8, flee: 7, regain: 12, edgeFear: 0.7, range: 9.5, avert: 0.7, headP: 0.35, aegisP: 5, finaleP: 1.2 },
    shura: { react: 0.11, lead: 0.97, noise: 0.011, noiseMove: 0.015, turn: 8.2, respond: 0.98, recover: 0.98, pause: 16, sound: 0.9, tol: 0.85, aimDelay: 0.04, near: 4.2, flee: 7, regain: 12, edgeFear: 0.75, range: 9.5, avert: 0.85, headP: 0.6, aegisP: 9, finaleP: 2 },
  },
  // 防守反打：policyP 交拒答盾的反應、quotaP 開領域的積極度、headP 瞄頭機率
  defense_dragon: {
    easy: { react: 0.56, lead: 0.2, noise: 0.095, noiseMove: 0.105, turn: 2.3, respond: 0.15, recover: 0.35, pause: 2.4, sound: 4.5, tol: 1.75, aimDelay: 1.0, near: 2.4, flee: 3.5, regain: 6, edgeFear: 0.15, range: 7.5, avert: 0.05, headP: 0.02, policyP: 0.5, quotaP: 0.14 },
    normal: { react: 0.33, lead: 0.55, noise: 0.044, noiseMove: 0.054, turn: 4.0, respond: 0.48, recover: 0.75, pause: 4.8, sound: 2.7, tol: 1.25, aimDelay: 0.42, near: 3.0, flee: 3.5, regain: 6, edgeFear: 0.45, range: 7, avert: 0.28, headP: 0.12, policyP: 1.5, quotaP: 0.4 },
    hard: { react: 0.17, lead: 0.92, noise: 0.021, noiseMove: 0.027, turn: 6.5, respond: 0.92, recover: 0.95, pause: 11, sound: 1.4, tol: 1, aimDelay: 0.1, near: 3.6, flee: 3.5, regain: 6, edgeFear: 0.7, range: 7, avert: 0.65, headP: 0.3, policyP: 4.5, quotaP: 1.2 },
    shura: { react: 0.11, lead: 0.97, noise: 0.011, noiseMove: 0.015, turn: 8.2, respond: 0.97, recover: 0.98, pause: 16, sound: 0.9, tol: 0.85, aimDelay: 0.03, near: 4, flee: 3.5, regain: 6, edgeFear: 0.75, range: 7, avert: 0.85, headP: 0.55, policyP: 8, quotaP: 2 },
  },
  // 重裝鬥士：guardP 舉盾的積極度、ramC 至少蓄到多少才撞、eP 每秒開狂怒的意願、eReach 多近才開
  iron_warrior: {
    easy: { react: 0.56, lead: 0.2, noise: 0.095, noiseMove: 0.1, turn: 2.4, respond: 0.15, recover: 0.35, pause: 2.4, sound: 4.5, tol: 1.75, aimDelay: 0.95, near: 2.4, flee: 3.5, regain: 6, edgeFear: 0.15, range: 4, avert: 0.05, guardP: 0.35, ramC: 0.2, eP: 0.12, eReach: 5 },
    normal: { react: 0.33, lead: 0.55, noise: 0.045, noiseMove: 0.055, turn: 4.0, respond: 0.48, recover: 0.75, pause: 4.8, sound: 2.7, tol: 1.3, aimDelay: 0.4, near: 3, flee: 3.5, regain: 6, edgeFear: 0.4, range: 3.5, avert: 0.25, guardP: 0.8, ramC: 0.35, eP: 0.4, eReach: 5.6 },
    hard: { react: 0.18, lead: 0.9, noise: 0.022, noiseMove: 0.028, turn: 6.6, respond: 0.9, recover: 0.95, pause: 11, sound: 1.4, tol: 1.05, aimDelay: 0.1, near: 3.8, flee: 3.5, regain: 6, edgeFear: 0.6, range: 3, avert: 0.55, guardP: 1.6, ramC: 0.45, eP: 1, eReach: 6 },
    shura: { react: 0.12, lead: 0.96, noise: 0.012, noiseMove: 0.016, turn: 8.2, respond: 0.96, recover: 0.98, pause: 16, sound: 0.9, tol: 0.95, aimDelay: 0.03, near: 4.2, flee: 3.5, regain: 6, edgeFear: 0.7, range: 3, avert: 0.8, guardP: 2.4, ramC: 0.5, eP: 1.8, eReach: 6.2 },
  },
  // 奧術法師：中遠距離風箏騷擾、防禦閃爍、安全處詠唱核爆（blinkP 被貼身閃爍機率、meteorP 每秒嘗試詠唱意願）
  arcane_mage: {
    easy: { react: 0.56, lead: 0.22, noise: 0.095, noiseMove: 0.115, turn: 2.3, respond: 0.18, recover: 0.35, pause: 2.4, sound: 4.5, tol: 1.7, aimDelay: 1.2, near: 4.5, flee: 7.5, regain: 12, edgeFear: 0.2, range: 14, avert: 0.05, blinkP: 0.3, meteorP: 0.25 },
    normal: { react: 0.33, lead: 0.58, noise: 0.044, noiseMove: 0.055, turn: 4.0, respond: 0.5, recover: 0.75, pause: 4.8, sound: 2.7, tol: 1.25, aimDelay: 0.52, near: 5.2, flee: 8.5, regain: 13.5, edgeFear: 0.45, range: 14.5, avert: 0.28, blinkP: 0.65, meteorP: 0.55 },
    hard: { react: 0.18, lead: 0.9, noise: 0.02, noiseMove: 0.026, turn: 6.4, respond: 0.9, recover: 0.95, pause: 11, sound: 1.4, tol: 1.0, aimDelay: 0.15, near: 6.0, flee: 9.5, regain: 14.5, edgeFear: 0.65, range: 15, avert: 0.65, blinkP: 0.9, meteorP: 1.1 },
    shura: { react: 0.12, lead: 0.96, noise: 0.011, noiseMove: 0.015, turn: 8.0, respond: 0.96, recover: 0.98, pause: 16, sound: 0.9, tol: 0.85, aimDelay: 0.04, near: 6.5, flee: 9.5, regain: 15, edgeFear: 0.75, range: 15, avert: 0.85, blinkP: 0.96, meteorP: 1.65 },
  },
  // 三角初華：外圈甜區風箏型（控距 4.8m、疊跑速拉打、危險時架路障蹲滑、夢塵/讀條/崖邊丟滾木接打醒爆發）
  misumi_uika: {
    easy: { react: 0.56, lead: 0.22, noise: 0.095, noiseMove: 0.11, turn: 2.4, respond: 0.2, recover: 0.38, pause: 2.2, sound: 4.5, tol: 1.6, aimDelay: 0.55, near: 3.0, flee: 3.6, regain: 5.5, edgeFear: 0.25, range: 4.9, avert: 0.05, barrierP: 0.22, logP: 0.35 },
    normal: { react: 0.32, lead: 0.58, noise: 0.042, noiseMove: 0.055, turn: 4.3, respond: 0.55, recover: 0.75, pause: 4.2, sound: 2.6, tol: 1.25, aimDelay: 0.25, near: 3.2, flee: 3.8, regain: 5.8, edgeFear: 0.48, range: 4.8, avert: 0.28, barrierP: 0.58, logP: 0.85 },
    hard: { react: 0.18, lead: 0.9, noise: 0.02, noiseMove: 0.026, turn: 6.8, respond: 0.92, recover: 0.95, pause: 10, sound: 1.4, tol: 1.0, aimDelay: 0.08, near: 3.4, flee: 4.0, regain: 5.8, edgeFear: 0.68, range: 4.8, avert: 0.65, barrierP: 0.9, logP: 1.4 },
    shura: { react: 0.12, lead: 0.96, noise: 0.011, noiseMove: 0.015, turn: 8.4, respond: 0.97, recover: 0.98, pause: 15, sound: 0.9, tol: 0.85, aimDelay: 0.03, near: 3.5, flee: 4.1, regain: 5.9, edgeFear: 0.75, range: 4.8, avert: 0.85, barrierP: 1.3, logP: 2.0 },
  },
  // Bin（世一上）：強勢貼臉單帶型（逼近、開轉反制槍線並跳斬暈人、殘血或讀條背對觸發剛背、混戰開太陽升起）
  bin_toplaner: {
    easy: { react: 0.56, lead: 0.2, noise: 0.1, noiseMove: 0.12, turn: 2.3, respond: 0.22, recover: 0.38, pause: 2.2, sound: 4.5, tol: 1.6, aimDelay: 0.5, near: 2.6, flee: 0, regain: 3.5, edgeFear: 0.25, range: 2.2, avert: 0.05, spinP: 0.4, leapP: 0.35, sunP: 0.4, backP: 0.25 },
    normal: { react: 0.32, lead: 0.58, noise: 0.045, noiseMove: 0.055, turn: 4.4, respond: 0.62, recover: 0.78, pause: 4.4, sound: 2.5, tol: 1.2, aimDelay: 0.22, near: 2.6, flee: 0, regain: 3.5, edgeFear: 0.45, range: 2.1, avert: 0.28, spinP: 0.9, leapP: 0.8, sunP: 0.9, backP: 0.65 },
    hard: { react: 0.17, lead: 0.9, noise: 0.02, noiseMove: 0.025, turn: 7.2, respond: 0.94, recover: 0.95, pause: 10, sound: 1.3, tol: 1.0, aimDelay: 0.07, near: 2.6, flee: 0, regain: 3.5, edgeFear: 0.65, range: 2.0, avert: 0.65, spinP: 1.5, leapP: 1.4, sunP: 1.5, backP: 0.9 },
    shura: { react: 0.11, lead: 0.96, noise: 0.011, noiseMove: 0.015, turn: 8.8, respond: 0.98, recover: 0.98, pause: 16, sound: 0.85, tol: 0.85, aimDelay: 0.03, near: 2.6, flee: 0, regain: 3.5, edgeFear: 0.75, range: 2.0, avert: 0.85, spinP: 2.1, leapP: 2.0, sunP: 2.2, backP: 0.96 },
  },
  // 初音未來：高機動甩蔥游擊型（中距繞圈連擲大蔥、音階衝刺躲招上跳、超高速電子音浪掃射）
  hatsune_miku: {
    easy: { react: 0.56, lead: 0.22, noise: 0.095, noiseMove: 0.11, turn: 2.4, respond: 0.2, recover: 0.38, pause: 2.2, sound: 4.5, tol: 1.6, aimDelay: 0.42, near: 4.0, flee: 6.0, regain: 10.5, edgeFear: 0.25, range: 10.5, avert: 0.08, dashP: 0.4, sonicP: 0.28, headP: 0.05 },
    normal: { react: 0.32, lead: 0.58, noise: 0.042, noiseMove: 0.052, turn: 4.5, respond: 0.58, recover: 0.78, pause: 4.2, sound: 2.5, tol: 1.2, aimDelay: 0.18, near: 4.8, flee: 6.8, regain: 11.2, edgeFear: 0.48, range: 10.5, avert: 0.3, dashP: 0.9, sonicP: 0.65, headP: 0.18 },
    hard: { react: 0.17, lead: 0.9, noise: 0.019, noiseMove: 0.025, turn: 7.2, respond: 0.92, recover: 0.95, pause: 10, sound: 1.3, tol: 1.0, aimDelay: 0.06, near: 5.5, flee: 7.2, regain: 11.8, edgeFear: 0.68, range: 10.5, avert: 0.65, dashP: 1.5, sonicP: 1.2, headP: 0.4 },
    shura: { react: 0.11, lead: 0.96, noise: 0.011, noiseMove: 0.015, turn: 8.6, respond: 0.97, recover: 0.98, pause: 16, sound: 0.85, tol: 0.85, aimDelay: 0.02, near: 6.0, flee: 7.6, regain: 12.2, edgeFear: 0.75, range: 10.0, avert: 0.85, dashP: 2.2, sonicP: 1.8, headP: 0.6 },
  },
};
/* 對戰係數：遠程角色面對某個對手時，失準與出手間隔的倍率（越大越弱、越慢；1 = 照 SKILL 原值）。
   HANDICAP[地圖類型][難度][自己][對手]；沒列到的組合是 1；edge 有懸崖（蓮華古城）、flat 沒有懸崖（新宿）。由 tools/ai-sim.mjs 反覆對戰調出，讓同難度勝率接近五五波 */
export const HANDICAP = {
  edge: {
    easy: { kangshen: { nailong: 1, jiyue: 1, niko: 1, faker: 1, donk: 1 }, jiyue: { nailong: 1.42, kangshen: 6, niko: 3.3, faker: 3, donk: 1.5 }, niko: { nailong: 1, kangshen: 1.5, jiyue: 1, faker: 0.6, donk: 1 }, faker: { nailong: 2.2, kangshen: 4.2, jiyue: 1.6, niko: 3.5, donk: 2.6 }, slash_fighter: { donk: 1.8 }, donk: { nailong: 1, kangshen: 2.6, jiyue: 1, niko: 1.7, faker: 1, slash_fighter: 1 } },
    normal: { kangshen: { nailong: 1.25, jiyue: 1, niko: 1.2, faker: 1.25, donk: 1 }, jiyue: { nailong: 1.4, kangshen: 5, niko: 2.2, faker: 2.3, donk: 3.3 }, niko: { nailong: 1.7, kangshen: 1, jiyue: 1, faker: 1, donk: 1 }, faker: { nailong: 3.4, kangshen: 3.6, jiyue: 2.3, niko: 3.2, donk: 1.9 }, slash_fighter: { donk: 2 }, donk: { nailong: 1, kangshen: 3.3, jiyue: 1, niko: 1.5, faker: 1, slash_fighter: 1 } },
    hard: { kangshen: { nailong: 3, jiyue: 1, niko: 1.8, faker: 1.2, donk: 1 }, jiyue: { nailong: 3.5, kangshen: 3.7, niko: 1.9, faker: 2.9, donk: 2.7 }, niko: { nailong: 3, kangshen: 1, jiyue: 1, faker: 1, donk: 1 }, faker: { nailong: 9, kangshen: 2.4, jiyue: 3.4, niko: 2.5, donk: 1.2 }, slash_fighter: { donk: 1 }, donk: { nailong: 3.3, kangshen: 5, jiyue: 1, niko: 3, faker: 1, slash_fighter: 1 } },
    shura: { kangshen: { donk: 1 }, jiyue: { donk: 2.35 }, niko: { donk: 1 }, faker: { donk: 1 }, slash_fighter: { donk: 1 }, donk: { nailong: 6, kangshen: 6.5, jiyue: 1, niko: 3.7, faker: 2.6, slash_fighter: 2.9 } },
  },
  flat: {
    easy: { kangshen: { nailong: 1.15, jiyue: 1, niko: 1, faker: 1, donk: 1 }, jiyue: { nailong: 1.8, kangshen: 5, niko: 3, faker: 3, donk: 1.8 }, niko: { nailong: 1.7, kangshen: 1.3, jiyue: 1, faker: 0.6, donk: 1 }, faker: { nailong: 2.6, kangshen: 3.3, jiyue: 1.65, niko: 3, donk: 1.9 }, slash_fighter: { donk: 1.35 }, donk: { nailong: 1, kangshen: 2.5, jiyue: 1, niko: 1.8, faker: 1, slash_fighter: 1 } },
    normal: { kangshen: { nailong: 1.8, jiyue: 1, niko: 1.35, faker: 1.5, donk: 1 }, jiyue: { nailong: 2.0, kangshen: 3, niko: 1.8, faker: 1.6, donk: 2.4 }, niko: { nailong: 2.0, kangshen: 1.25, jiyue: 1.3, faker: 1, donk: 1 }, faker: { nailong: 4.4, kangshen: 2.8, jiyue: 2.5, niko: 2.6, donk: 2.1 }, slash_fighter: { donk: 2.3 }, donk: { nailong: 1.2, kangshen: 3.1, jiyue: 1, niko: 1.75, faker: 1, slash_fighter: 1 } },
    hard: { kangshen: { nailong: 6, jiyue: 1, niko: 1.5, faker: 2.4, donk: 1 }, jiyue: { nailong: 6, kangshen: 1.1, niko: 2.1, faker: 2, donk: 1.5 }, niko: { nailong: 3.8, kangshen: 1, jiyue: 1.7, faker: 1.9, donk: 1 }, faker: { nailong: 12, kangshen: 1.9, jiyue: 3, niko: 2.2, donk: 1 }, slash_fighter: { donk: 1 }, donk: { nailong: 3.6, kangshen: 4, jiyue: 1, niko: 2.95, faker: 1, slash_fighter: 1.4 } },
    shura: { kangshen: { donk: 1 }, jiyue: { donk: 1.8 }, niko: { donk: 1 }, faker: { donk: 1 }, slash_fighter: { donk: 1 }, donk: { nailong: 6, kangshen: 5.5, jiyue: 1, niko: 3.3, faker: 3.2, slash_fighter: 3.3 } },
  },
  // 只給 Dust2（sand_citadel）：蓋過 flat 的同名項目
  sand: {
    easy: { jiyue: { nailong: 2, kangshen: 7, niko: 6 }, niko: { nailong: 1.25 }, faker: { nailong: 1.6, slash_fighter: 1.35 }, slash_fighter: { kangshen: 4, niko: 2.4 } },
    normal: { kangshen: { nailong: 0.65 }, jiyue: { kangshen: 5, niko: 3, faker: 3 }, faker: { kangshen: 4.7, niko: 3.7 }, slash_fighter: { nailong: 0.45, kangshen: 6, jiyue: 1.25, niko: 3.2 } },
    hard: { kangshen: { nailong: 2 }, jiyue: { nailong: 3.5, kangshen: 3.2, niko: 3.4 }, niko: { nailong: 3.2 }, faker: { slash_fighter: 2.5 }, slash_fighter: { kangshen: 6, niko: 1.9 } },
  },
  // 只給召喚峽谷（emerald_rift）：九個角色兩兩獨立調過，全部列出（含 1），不沿用 flat；修羅沒列，沿用 flat
  rift: {
    easy: { iron_warrior: { nailong: 1, kangshen: 4.48, jiyue: 1, niko: 1.45, faker: 1, slash_fighter: 3.59, donk: 1.49, arcane_mage: 1 }, nailong: { iron_warrior: 12.18, kangshen: 1, jiyue: 1, niko: 2.36, faker: 1, slash_fighter: 12.18, donk: 1, arcane_mage: 1 }, kangshen: { iron_warrior: 1, nailong: 1, jiyue: 1, niko: 1, faker: 1, slash_fighter: 1, donk: 1, arcane_mage: 1 }, jiyue: { iron_warrior: 1.77, nailong: 1.27, kangshen: 1.82, niko: 2.72, faker: 1, slash_fighter: 1, donk: 2.12, arcane_mage: 1 }, niko: { iron_warrior: 1, nailong: 1, kangshen: 1.65, jiyue: 1, faker: 1, slash_fighter: 1, donk: 1, arcane_mage: 1 }, faker: { iron_warrior: 1.9, nailong: 2.01, kangshen: 1.82, jiyue: 1, niko: 1.82, slash_fighter: 1.52, donk: 3.7, arcane_mage: 1 }, slash_fighter: { iron_warrior: 1, nailong: 1, kangshen: 4.77, jiyue: 1, niko: 2.28, faker: 1, donk: 1.25, arcane_mage: 1 }, donk: { iron_warrior: 1, nailong: 1, kangshen: 2.52, jiyue: 1, niko: 1.76, faker: 1, slash_fighter: 1, arcane_mage: 1 }, arcane_mage: { iron_warrior: 4.62, nailong: 3.32, kangshen: 3, jiyue: 2.3, niko: 3, faker: 2.72, slash_fighter: 2.55, donk: 4.31 } },
    normal: { iron_warrior: { nailong: 1, kangshen: 2.4, jiyue: 1, niko: 1, faker: 1, slash_fighter: 4.31, donk: 3.49, arcane_mage: 1 }, nailong: { iron_warrior: 12.18, kangshen: 3, jiyue: 1, niko: 1, faker: 1, slash_fighter: 12.18, donk: 1, arcane_mage: 1 }, kangshen: { iron_warrior: 1, nailong: 1, jiyue: 1, niko: 1, faker: 1, slash_fighter: 1, donk: 1, arcane_mage: 1 }, jiyue: { iron_warrior: 1.82, nailong: 1.54, kangshen: 6.8, niko: 2.72, faker: 1, slash_fighter: 1.17, donk: 2.04, arcane_mage: 1 }, niko: { iron_warrior: 1.87, nailong: 1.28, kangshen: 1.1, jiyue: 1, faker: 1, slash_fighter: 1, donk: 1, arcane_mage: 1 }, faker: { iron_warrior: 3.79, nailong: 3.32, kangshen: 4.77, jiyue: 2.01, niko: 5.08, slash_fighter: 1.95, donk: 3.26, arcane_mage: 1 }, slash_fighter: { iron_warrior: 1, nailong: 1, kangshen: 9.03, jiyue: 1, niko: 1.65, faker: 1, donk: 1.73, arcane_mage: 1 }, donk: { iron_warrior: 1, nailong: 1.49, kangshen: 3.11, jiyue: 1, niko: 1.28, faker: 1, slash_fighter: 1, arcane_mage: 1 }, arcane_mage: { iron_warrior: 8.52, nailong: 7.81, kangshen: 6.69, jiyue: 1.58, niko: 12.18, faker: 1.15, slash_fighter: 2.94, donk: 3.57 } },
    hard: { iron_warrior: { nailong: 1, kangshen: 1, jiyue: 1, niko: 1, faker: 1, slash_fighter: 6.05, donk: 4.28, arcane_mage: 1 }, nailong: { iron_warrior: 10.31, kangshen: 1, jiyue: 1, niko: 1, faker: 1, slash_fighter: 12.18, donk: 1, arcane_mage: 1 }, kangshen: { iron_warrior: 1.32, nailong: 1.79, jiyue: 1, niko: 1, faker: 1, slash_fighter: 1, donk: 1, arcane_mage: 1.7 }, jiyue: { iron_warrior: 2.12, nailong: 3.89, kangshen: 4.95, niko: 1.58, faker: 1, slash_fighter: 1, donk: 1.71, arcane_mage: 2.07 }, niko: { iron_warrior: 2.09, nailong: 3.96, kangshen: 1, jiyue: 1, faker: 1, slash_fighter: 1, donk: 1, arcane_mage: 1 }, faker: { iron_warrior: 4.81, nailong: 9.15, kangshen: 3.14, jiyue: 2.43, niko: 2.98, slash_fighter: 3.96, donk: 1, arcane_mage: 3.79 }, slash_fighter: { iron_warrior: 1, nailong: 1, kangshen: 7.39, jiyue: 1.2, niko: 1.95, faker: 1, donk: 1, arcane_mage: 1 }, donk: { iron_warrior: 1, nailong: 3.28, kangshen: 5.41, jiyue: 1, niko: 2.72, faker: 1.17, slash_fighter: 1.11, arcane_mage: 1.89 }, arcane_mage: { iron_warrior: 10.31, nailong: 12.18, kangshen: 1, jiyue: 1, niko: 1.95, faker: 1, slash_fighter: 1, donk: 1 } },
    shura: {},
  },
};

/* 鋼鐵戰士對每個對手的微調：正數 = 鋼鐵戰士的倍率、負數 = 對手的倍率（都是越大越弱）。用同一套對戰抽樣調出，載入時併進 HANDICAP */
const IRON = {
  edge: {
    easy: { kangshen: 5.75, jiyue: 1.28, niko: 2.72, slash_fighter: 4.48, donk: 2.12, arcane_mage: -2.72 },
    normal: { kangshen: 5.75, jiyue: -1.65, faker: -1.65, slash_fighter: 5.08, donk: 4.48, arcane_mage: -4.48 },
    hard: { nailong: 1.65, kangshen: 4.48, jiyue: -2.12, niko: -2.12, faker: -2.72, slash_fighter: 6.52, donk: 5.75 }, shura: {},
  },
  flat: {
    easy: { nailong: -4.48, kangshen: 5.75, jiyue: -1.13, niko: 2.72, slash_fighter: 3.49, donk: 2.12, arcane_mage: -3.49 },
    normal: { nailong: -6.52, niko: -2.4, faker: -2.12, slash_fighter: 3.49, donk: 3.49, arcane_mage: -6.52 },
    hard: { kangshen: -1.65, jiyue: -2.12, niko: -2.72, faker: -4.48, slash_fighter: 6.52, donk: 4.48 }, shura: {},
  },
  sand: {
    easy: { nailong: -4.48, kangshen: 3.96, niko: 1.65, slash_fighter: 3.49, donk: 1.65, arcane_mage: -5.08 },
    normal: { nailong: -6.52, kangshen: 1.87, niko: -2.4, faker: -2.72, slash_fighter: 4.48, donk: 3.49, arcane_mage: -6.52 },
    hard: { nailong: -2.72, kangshen: -1.65, jiyue: -2.72, niko: -2.4, faker: -6.52, slash_fighter: 5.75, donk: 4.48, arcane_mage: -6.52 },
  },
};
for (const [k, levels] of Object.entries(IRON)) for (const [lv, foes] of Object.entries(levels)) for (const id of k === 'sand' ? Object.keys(foes) : Object.keys(SKILL)) {
  if (id === 'iron_warrior') continue;
  const v = foes[id] ?? 1, H = HANDICAP[k][lv] ??= {};
  (H.iron_warrior ??= {})[id] = Math.max(1, v); (H[id] ??= {}).iron_warrior = Math.max(1, -v);
}

/* 旋律歌者對每個對手的微調：0 = 照 SKILL 原值，正數越大旋律歌者越弱、對手越準，負數相反（倍率是 e 的次方，見下方）。用同一套對戰抽樣調出，載入時併進 HANDICAP；修羅不調。簡單與普通難度對 NiKo、康神刻意不調到五五波：再弱化會拖到五分鐘打不完 */
const MELODY = {
  edge: {
    easy: { nailong: 0, kangshen: 1.35, jiyue: 0.09, niko: 1, faker: 0.55, slash_fighter: 0.44, donk: 0.82, arcane_mage: -0.41, iron_warrior: 0.28 },
    normal: { nailong: 0.08, kangshen: 1.7, jiyue: 0.4, niko: 1.65, faker: 0.82, slash_fighter: 0.55, donk: 0.82, arcane_mage: 0.28, iron_warrior: 0.55 },
    hard: { nailong: 0.55, kangshen: 1.25, jiyue: -0.28, niko: 1.86, faker: 1.03, slash_fighter: 0.48, donk: 0.4, arcane_mage: 1.25, iron_warrior: 0 },
  },
  flat: {
    easy: { nailong: 0.55, kangshen: 1.4, jiyue: 0.23, niko: 1.3, faker: 0.55, slash_fighter: 0.41, donk: 0.72, arcane_mage: -0.48, iron_warrior: 0.55 },
    normal: { nailong: 0.95, kangshen: 1.55, jiyue: 0.55, niko: 1.93, faker: 0.72, slash_fighter: 0.63, donk: 0.55, arcane_mage: 0.44, iron_warrior: 0.82 },
    hard: { nailong: 1.1, kangshen: 0.82, jiyue: 0, niko: 1.93, faker: 0.96, slash_fighter: 0.69, donk: 0.41, arcane_mage: 1.4, iron_warrior: 0.55 },
  },
  sand: {
    easy: { nailong: 0.48, kangshen: 1.5, jiyue: 0.26, niko: 1, faker: 0.55, slash_fighter: 0.41, donk: 0.74, arcane_mage: -0.41, iron_warrior: 0.53 },
    normal: { nailong: 0.82, kangshen: 1.64, jiyue: 0.35, niko: 1.7, faker: 0.66, slash_fighter: 0.41, donk: 0.82, arcane_mage: 0.41, iron_warrior: 0.82 },
    hard: { nailong: 1.1, kangshen: 1.1, jiyue: 0, niko: 1.85, faker: 0.82, slash_fighter: 0.74, donk: 0, arcane_mage: 1.25, iron_warrior: 0.82 },
  },
  rift: {
    easy: { nailong: 0.6, kangshen: 0.9, jiyue: 0.28, niko: 0.9, faker: 0.41, slash_fighter: 0.55, donk: 0.94, arcane_mage: -0.45, iron_warrior: 0.82 },
    normal: { nailong: 1.1, kangshen: 1.4, jiyue: 0.55, niko: 1.6, faker: 0.82, slash_fighter: 0.82, donk: 0.82, arcane_mage: 0.94, iron_warrior: 0.96 },
    hard: { nailong: 1.4, kangshen: 0.96, jiyue: 0.41, niko: 2.15, faker: 0.82, slash_fighter: 0.92, donk: 0, arcane_mage: 1.9, iron_warrior: 0.55 },
  },
};
for (const [k, levels] of Object.entries(MELODY)) for (const [lv, foes] of Object.entries(levels)) for (const [id, x] of Object.entries(foes)) {
  const H = HANDICAP[k][lv] ??= {}, weak = Math.exp(Math.abs(x)), keen = Math.max(0.4, Math.exp(-0.45 * Math.abs(x)));      // weak：變弱的一方、keen：變準的一方
  (H.melody_support ??= {})[id] = x > 0 ? weak : keen; (H[id] ??= {}).melody_support = x < 0 ? weak : keen;
}

/* 防禦龍對每個對手的微調：寫法同旋律歌者（正數越大防禦龍越弱、對手越準，負數相反）；修羅不調 */
const DRAGON = {
  edge: {
    easy: { nailong: 0.6, kangshen: 1.8, jiyue: 0.28, niko: 1.27, faker: 0.43, slash_fighter: 0.95, donk: 2.4, arcane_mage: -0.15, iron_warrior: 0.08, melody_support: -0.04 },
    normal: { nailong: 0.67, kangshen: 1.57, jiyue: 0.17, niko: 1.04, faker: 0.22, slash_fighter: 0.8, donk: 2.4, arcane_mage: -0.64, iron_warrior: -0.57, melody_support: -0.4 },
    hard: { nailong: 0.8, kangshen: 0.97, jiyue: -0.09, niko: 0.88, faker: 0.4, slash_fighter: 0.86, donk: 2.32, arcane_mage: 0.69, iron_warrior: -1.33, melody_support: -0.35 },
  },
  flat: {
    easy: { nailong: 0.62, kangshen: 1.56, jiyue: 0.27, niko: 1.1, faker: 0.47, slash_fighter: 0.87, donk: 1.96, arcane_mage: -0.37, iron_warrior: 0.28, melody_support: -0.04 },
    normal: { nailong: 0.8, kangshen: 1.24, jiyue: 0.27, niko: 0.91, faker: 0.29, slash_fighter: 0.63, donk: 2.4, arcane_mage: -0.18, iron_warrior: 0.04, melody_support: -0.4 },
    hard: { nailong: 0.8, kangshen: 0.36, jiyue: 0.35, niko: 0.63, faker: 0.15, slash_fighter: 0.89, donk: 1.2, arcane_mage: 0.84, iron_warrior: -0.33, melody_support: -0.33 },
  },
  sand: {
    easy: { nailong: 0.48, kangshen: 1.53, jiyue: 0.13, niko: 1.16, faker: 0.43, slash_fighter: 0.89, donk: 1.92, arcane_mage: -0.33, iron_warrior: 0.3, melody_support: -0.1 },
    normal: { nailong: 0.68, kangshen: 1.36, jiyue: 0.09, niko: 1.13, faker: 0.27, slash_fighter: 0.8, donk: 2.4, arcane_mage: -0.4, iron_warrior: -0.27, melody_support: -0.33 },
    hard: { nailong: 0.8, kangshen: 0.8, jiyue: 0.2, niko: 0.95, faker: 0.3, slash_fighter: 0.89, donk: 1.69, arcane_mage: 0.84, iron_warrior: -0.96, melody_support: -0.36 },
  },
  rift: {
    easy: { nailong: 0.58, kangshen: 1.6, jiyue: 0.37, niko: 1.16, faker: 0.4, slash_fighter: 0.91, donk: 1.82, arcane_mage: -0.35, iron_warrior: 0.36, melody_support: -0.2 },
    normal: { nailong: 0.75, kangshen: 1.64, jiyue: 0.22, niko: 1.16, faker: 0.2, slash_fighter: 0.8, donk: 2.13, arcane_mage: 0, iron_warrior: 0, melody_support: -0.52 },
    hard: { nailong: 0.92, kangshen: 0.86, jiyue: 0.2, niko: 0.89, faker: 0.11, slash_fighter: 0.77, donk: 1.3, arcane_mage: 1.07, iron_warrior: -0.25, melody_support: -0.49 },
  },
};
for (const [k, levels] of Object.entries(DRAGON)) for (const [lv, foes] of Object.entries(levels)) for (const [id, x] of Object.entries(foes)) {
  const H = HANDICAP[k][lv] ??= {}, weak = Math.exp(Math.abs(x)), keen = Math.max(0.4, Math.exp(-0.45 * Math.abs(x)));
  (H.defense_dragon ??= {})[id] = x > 0 ? weak : keen; (H[id] ??= {}).defense_dragon = x < 0 ? weak : keen;
}
