// 三角初華（misumi_uika）專屬機制檢查：內外圈甜區、跑速疊層、夢塵、路障 45HP/限2/擋彈/蹲滑穿障、復仇滾木/昏睡/打醒爆發/重置、P2P 快照往返。
// 執行：node tools/uika-test.mjs
import { readFileSync } from 'node:fs';
import { createMatch, emptyIntent, DT, DEFS, duckOf, hitboxes } from '../src/sim.js';
import { packState, validState, createReplica } from '../src/netplay.js';

const L = JSON.parse(readFileSync(new URL('../src/layout.json', import.meta.url), 'utf8'));
let bad = 0;
const ok = (n, c, x = '') => { console.log(c ? '通過' : '失敗', n, x); if (!c) bad++; };

const setup = (foeId = 'iron_warrior', dist = 4.6) => {
  const m = createMatch(L, ['misumi_uika', foeId]);
  m.frozen = false;
  const [u, f] = m.fighters;
  Object.assign(u.pos, { x: -8, y: 0, z: 10.5 });
  Object.assign(f.pos, { x: -8 + dist, y: 0, z: 10.5 });
  const a = emptyIntent(), b = emptyIntent();
  a.yaw = Math.PI / 2; b.yaw = -Math.PI / 2;
  return {
    m, u, f, a, b, ev: [],
    step(c = 1) {
      while (c--) {
        m.step([a, b], DT);
        this.ev.push(...m.drain());
        for (const q in a) if (/Pressed|Released/.test(q)) a[q] = b[q] = false;
        a.slot = b.slot = 0;
      }
    },
  };
};

// 1. 基礎體質
ok('內建角色且血量 85~90', DEFS.misumi_uika && DEFS.misumi_uika.hp === 88, DEFS.misumi_uika?.hp);

// 2. 內圈 vs 外圈甜區 + 跑速疊層與夢塵 + 衰減
{
  const sIn = setup('iron_warrior', 2.0);
  const hp0 = sIn.f.hp;
  sIn.a.primaryPressed = true; sIn.step(12);
  ok('內圈掃弦傷害溫和且不疊層/不上夢塵', hp0 - sIn.f.hp === 10 && sIn.u.pace === 0 && sIn.f.dust === 0, `dmg=${hp0 - sIn.f.hp} pace=${sIn.u.pace} dust=${sIn.f.dust}`);

  const sOut = setup('iron_warrior', 4.6);
  const hp1 = sOut.f.hp;
  sOut.a.primaryPressed = true; sOut.step(12);
  ok('外圈甜區高傷、疊 1 層跑速、上夢塵', hp1 - sOut.f.hp === 18 && sOut.u.pace === 1 && sOut.f.dust > 3.0, `dmg=${hp1 - sOut.f.hp} pace=${sOut.u.pace} dust=${sOut.f.dust.toFixed(2)}`);

  // 高打低：站在 3 公尺高處，往下看才掃得到；低頭一點點不影響平地命中
  const drop = (pitch, y = 3) => { const q = setup('iron_warrior', 4.6), hp = q.f.hp; q.a.pitch = pitch; q.a.primaryPressed = true; for (let i = 0; i < 12; i++) { q.u.pos.y = y; q.u.vel.y = 0; q.step(1); } return hp - q.f.hp; };
  ok('高處平視掃不到、往下看掃得到', drop(0) === 0 && drop(-0.55) > 0, `平視=${drop(0)} 往下=${drop(-0.55)}`);
  ok('高處往上看掃不到下面的人', drop(0.55) === 0, drop(0.55));
  ok('平地微微低頭仍打得到', drop(-0.25, 0) === 18 && drop(0.2, 0) === 18, `${drop(-0.25, 0)} ${drop(0.2, 0)}`);

  ok('平地看天空或看地板都掃不到', drop(-1, 0) === 0 && drop(1, 0) === 0, `${drop(-1, 0)} ${drop(1, 0)}`);
  // 對準身體中段：各種高低差與距離都掃得到
  const aim = (y, d) => { const q = setup('iron_warrior', d), hp = q.f.hp; q.a.pitch = Math.atan2(0.95 - q.u.def.eye - y, d); q.a.primaryPressed = true; for (let i = 0; i < 12; i++) { q.u.pos.y = y; q.u.vel.y = 0; q.step(1); } return hp - q.f.hp; };
  const missed = [0, 1, 2, 3, 4].flatMap(y => [2, 3.5, 4.6, 5.6].filter(d => !(aim(y, d) > 0)).map(d => `高${y}距${d}`));
  ok('對準敵人時高低差 4 公尺內都掃得到', !missed.length, missed.join(' '));

  // 連續外圈命中疊滿 4 層封頂
  for (let i = 0; i < 6; i++) {
    sOut.u.cd.primary = 0;
    Object.assign(sOut.f.pos, { x: sOut.u.pos.x + 4.6, y: 0, z: sOut.u.pos.z });
    sOut.a.primaryPressed = true; sOut.step(12);
    sOut.f.hp = sOut.f.maxHp;
  }
  ok('焦躁舞步上限 4 層', sOut.u.pace === 4, sOut.u.pace);
  sOut.step(230); // > 3.5s
  ok('焦躁舞步超過 3.5s 歸零且夢塵結束', sOut.u.pace === 0 && sOut.f.dust === 0, `pace=${sOut.u.pace} dust=${sOut.f.dust}`);
}

// 3. 路障：45 HP、限 2 塊、擋子彈、耐久破壞、到期清除、初華自動蹲滑穿障
{
  const s = setup('niko', 8.0);
  s.a.secondaryPressed = true; s.step(2);
  ok('放置路障 45 HP', s.m.barriers.length === 1 && s.m.barriers[0].hp === 45, s.m.barriers.length);

  // 敵人平射軀幹高度會被路障擋下並扣路障耐久
  const uHp = s.u.hp;
  s.b.yaw = -Math.PI / 2; s.b.pitch = -0.12;
  for (let i = 0; i < 6; i++) { s.b.primary = true; s.b.primaryPressed = true; s.step(9); }
  ok('路障擋下敵方子彈並承受耐久傷害', s.u.hp === uHp && (s.m.barriers.length === 0 || s.m.barriers[0].hp < 45), `uHp=${s.u.hp} bar=${s.m.barriers[0]?.hp ?? 0}`);

  // 放置 3 塊時只留最新 2 塊
  const sMax = setup('iron_warrior', 10.0);
  for (let i = 0; i < 3; i++) { sMax.u.cd.secondary = 0; sMax.a.secondaryPressed = true; sMax.step(2); }
  ok('場上同時最多 2 塊路障', sMax.m.barriers.length === 2, sMax.m.barriers.length);

  // 初華靠近自家路障觸發蹲滑穿障與視角/碰撞箱降低
  const s2 = setup('iron_warrior', 10.0);
  s2.a.secondaryPressed = true; s2.step(2);
  const bx = s2.m.barriers[0].pos.x;
  let slid = false, ducked = 0, lowBox = false;
  s2.a.my = 1; // 往前走進路障
  for (let i = 0; i < 45; i++) {
    s2.step(1);
    if (s2.u.uSlide > 0) {
      slid = true;
      ducked = Math.max(ducked, duckOf(s2.u));
      if (hitboxes(s2.u)[0][4] < 1.2) lowBox = true;
    }
  }
  ok('初華自動蹲滑穿障＋壓低視角/碰撞箱＋加速', slid && ducked > 0.3 && lowBox && s2.u.pos.x > bx + 0.3 && s2.u.uBoost > 0, `slid=${slid} duck=${ducked.toFixed(2)} lowBox=${lowBox} uX=${s2.u.pos.x.toFixed(2)} bX=${bx.toFixed(2)}`);

  s2.a.my = 0; s2.step(40);
  ok('蹲滑結束後視角/碰撞箱安全還原', s2.u.uSlide === 0 && duckOf(s2.u) === 0 && hitboxes(s2.u)[0][4] > 1.5, `duck=${duckOf(s2.u)}`);

  // 敵人會被路障阻擋（不能穿過）
  const s3 = setup('iron_warrior', 4.5);
  s3.a.secondaryPressed = true; s3.step(2);
  const b3x = s3.m.barriers[0].pos.x;
  s3.b.my = 1; s3.step(60);
  ok('敵人無法穿過小心初華路障', s3.f.pos.x > b3x + 0.15, `foeX=${s3.f.pos.x.toFixed(2)} bX=${b3x.toFixed(2)}`);

  // 7 秒到期清除
  s3.step(440);
  ok('路障 7 秒後自動移除', s3.m.barriers.length === 0, s3.m.barriers.length);
}

// 4. 復仇滾木：碾碎路障、擊退、昏睡、夢塵不打醒、外圈打醒爆發、狀態重置
{
  const s = setup('iron_warrior', 5.2);
  // 自己先架路障，驗證滾木也會碾碎路障
  s.a.secondaryPressed = true; s.step(2);
  ok('前置路障就緒', s.m.barriers.length === 1);
  s.a.ePressed = true; s.step(30);
  ok('復仇滾木碾碎路障並使目標昏睡', s.m.barriers.length === 0 && s.f.state === 'sleep' && s.f.sleep > 0.5 && s.f.dust > 0, `bar=${s.m.barriers.length} st=${s.f.state} slp=${s.f.sleep.toFixed(2)} dust=${s.f.dust.toFixed(2)}`);

  // 確認夢塵跳傷不會提早打醒昏睡
  const fBefore = s.f.sleep;
  s.step(10);
  ok('昏睡受夢塵持續傷害不會被意外打醒', s.f.state === 'sleep' && s.f.sleep < fBefore, s.f.state);

  // 外圈掃弦打醒觸發額外爆發傷害 (+16)
  Object.assign(s.f.pos, { x: s.u.pos.x + 4.8, y: 0, z: s.u.pos.z });
  s.f.sleepGrace = 0; s.u.cd.primary = 0;
  const hpPre = s.f.hp;
  s.a.primaryPressed = true; s.step(12);
  const dmgWake = hpPre - s.f.hp;
  ok('外圈掃弦打醒觸發爆發 (18+16=34)', s.f.state === 'normal' && s.f.sleep === 0 && dmgWake >= 34, `st=${s.f.state} dmg=${dmgWake}`);

  // 滾木自然昏睡到期清除
  const sExp = setup('iron_warrior', 4.5);
  sExp.a.ePressed = true; sExp.step(30);
  ok('再次昏睡成功', sExp.f.state === 'sleep');
  sExp.step(95);
  ok('昏睡時間到自動解除', sExp.f.state === 'normal' && sExp.f.sleep === 0, `st=${sExp.f.state}`);

  // BO3 resetRound 清空路障、滾木、夢塵、層數、昏睡
  sExp.u.cd.secondary = sExp.u.cd.e = 0;
  sExp.a.secondaryPressed = true; sExp.step(2);
  sExp.a.ePressed = true; sExp.step(12);
  sExp.m.resetRound();
  ok('BO3 回合重置徹底清除路障、滾木與狀態',
    sExp.m.barriers.length === 0 && sExp.m.logs.length === 0 && sExp.u.pace === 0 && sExp.f.dust === 0 && sExp.f.sleep === 0 && sExp.f.state === 'normal');
}

// 5. P2P 快照往返驗證
{
  const s = setup('iron_warrior', 12.0);
  s.a.yaw = -Math.PI / 2; s.a.secondaryPressed = true; s.step(2); // 背後放一塊不被滾木輾到的路障
  s.a.yaw = Math.PI / 2; s.a.ePressed = true; s.step(14);
  const snap = packState(s.m, 1000);
  const valid = validState(snap, s.m);
  ok('P2P 快照 packState / validState 通過', valid && snap.ub.length === 1 && snap.ul.length >= 1, `valid=${valid} ub=${snap.ub?.length} ul=${snap.ul?.length}`);
  const guest = createMatch(L, ['misumi_uika', 'iron_warrior']);
  const rep = createReplica(guest, 1);
  rep.push(snap, 1000);
  rep.apply(1050, DT, 1);
  ok('P2P 客方 Replica 同步路障與滾木無 NaN', guest.barriers.length === 1 && Number.isFinite(guest.fighters[0].pos.x) && Number.isFinite(guest.fighters[1].pos.x));
}

if (bad) process.exit(1);
console.log('ALL UIKA TESTS PASSED');
