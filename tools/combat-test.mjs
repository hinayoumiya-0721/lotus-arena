// 戰鬥規則檢查：部位傷害、手槍、換彈、換槍、閃光彈。node tools/combat-test.mjs
import { readFileSync } from 'node:fs';
import { createMatch, emptyIntent, DT, hitboxes, hitPart, forward } from '../src/sim.js';
const L = JSON.parse(readFileSync(new URL('../src/layout.json', import.meta.url), 'utf8'));
let bad = 0; const ok = (n, c, x = '') => { console.log(c ? '通過' : '失敗', n, x); if (!c) bad++; };
const setup = (dist = 9) => { const m = createMatch(L, ['nailong', 'kangshen']); m.frozen = false; const [n, k] = m.fighters; Object.assign(n.pos, { x: -7 - dist, y: 0, z: 0 }); Object.assign(k.pos, { x: -7, y: 0, z: 0 }); const a = emptyIntent(), b = emptyIntent(); a.yaw = Math.PI / 2; b.yaw = -Math.PI / 2; return { m, n, k, a, b, ev: [], step(c = 1) { while (c--) { m.step([a, b], DT); this.ev.push(...m.drain()); for (const q in b) if (/Pressed|Released/.test(q)) a[q] = b[q] = false; b.slot = 0; } } }; };
const aim = (s, h) => { s.b.pitch = Math.atan2(h - s.k.pos.y - s.k.def.eye, Math.hypot(s.k.pos.x - s.n.pos.x, s.k.pos.z - s.n.pos.z)); };
const snipe = (h, side) => { const s = setup(); s.step(5); aim(s, h); if (side) s.a.yaw = 0; const hp = s.n.hp; s.b.primary = s.b.primaryPressed = true; s.step(60); s.b.primary = false; s.b.primaryReleased = true; s.step(3); return [hp - s.n.hp, s.ev.find(e => e.type === 'hurt')?.part]; };
for (const [h, p, d] of [[1.75, 'head', 60], [1, 'body', 40], [0.2, 'limb', 26]]) { const r = snipe(h); ok('狙擊 ' + p, r[1] === p && r[0] === d, r.join(' ')); }
// 真人不用蓄力：點一下腰射、剛開鏡就放、開鏡很久，傷害都一樣；電腦（bot）仍照蓄力算
{ const shot = (hold, bot) => { const s = setup(); s.k.bot = !!bot; s.step(5); aim(s, 1); const hp = s.n.hp; let scoped = false; s.b.primary = s.b.primaryPressed = true; for (let i = 0; i < hold; i++) { s.step(1); scoped ||= s.k.scoped; } s.b.primary = false; s.b.primaryReleased = true; s.step(3); return [hp - s.n.hp, scoped]; };
  const tap = shot(4), quick = shot(14), full = shot(90), b0 = shot(4, true), b1 = shot(90, true);
  ok('點一下是腰射，不會開鏡', tap[0] === 40 && !tap[1], tap.join(' ')); ok('按住才開鏡，傷害都一樣', quick[0] === 40 && quick[1] && full[0] === 40, quick.join(' ') + ' ' + full.join(' ')); ok('電腦仍要蓄力', b0[0] < 30 && b1[0] === 40, b0[0] + ' ' + b1[0]);
  const s = setup(); s.step(5); aim(s, 1); s.b.primary = s.b.primaryPressed = true; s.step(20); s.b.primary = false; s.b.cancel = true; s.step(3); ok('開鏡中被中斷不會開槍', !s.ev.some(e => e.type === 'shot') && !s.k.scoped);
  const r = setup(); r.k.bot = true; r.m.resetRound(); ok('換回合後電腦身分還在', r.m.fighters[1].bot === true); }
ok('側面打肚子不被手擋', snipe(1, true)[1] === 'body');
ok('打過頭頂不中', snipe(2.3)[0] === 0);
{ const s = setup(6); s.step(5); aim(s, 1); s.b.slot = 2; s.step(1); ok('按 2 換手槍', s.k.weapon === 'pistol'); s.b.primaryPressed = true; s.step(1); ok('換槍中不能開火', s.k.ammo === 12); s.step(30);
  const hp = s.n.hp; for (let i = 0; i < 12; i++) { s.b.primaryPressed = true; s.step(13); } ok('手槍 12 發打完', s.ev.filter(e => e.type === 'pistol').length === 12, `傷害 ${hp - s.n.hp}`); ok('自動換彈', s.k.reload > 0); s.step(90); ok('換彈完成', s.k.ammo === 12 && s.k.reload === 0); s.b.swapPressed = true; s.step(30); ok('Q 換回大狙', s.k.weapon === 'sniper'); }
const flash = (yaw, dist = 12) => { const s = setup(dist); s.step(5); s.a.yaw = yaw; s.b.pitch = 0.05; s.b.gPressed = true; s.step(2); let b = 0; for (let i = 0; i < 120; i++) { s.step(1); b = Math.max(b, s.n.blind); } return [b, s]; };
{ const [f, s] = flash(Math.PI / 2), [r] = flash(-Math.PI / 2); ok('看著閃光彈會致盲', f > 1.2, f.toFixed(2) + ' 秒'); ok('背對影響很小', r < f * 0.4, r.toFixed(2) + ' 秒'); ok('閃光彈只爆一次並移除', s.ev.filter(e => e.type === 'flashbang').length === 1 && !s.m.nades.length); ok('冷卻中不能再丟', s.k.cd.g > 10); s.step(200); ok('致盲會結束', s.n.blind === 0); }
{ const s = setup(3); s.k.pos.x = 7; s.n.pos.x = -7; s.n.pos.z = s.k.pos.z = 0; s.step(5); s.b.pitch = -0.3; s.b.gPressed = true; s.step(140); ok('隔著祭壇不致盲', s.n.blind === 0, '奶蛙 ' + s.n.blind); }
{ let worst = 0; for (let i = 0; i < 400; i++) { const s = setup(); s.k.pos.x = -20 + (i % 20) * 2; s.k.pos.z = -13 + Math.floor(i / 20) * 1.3; s.k.pos.y = Math.max(0, s.m.world.groundAt(s.k.pos.x, s.k.pos.z, 0.3, 4)); s.b.yaw = i * 1.7; s.b.gPressed = true; s.step(100); if (s.m.nades.length) worst++; for (const e of s.ev) if (e.type === 'flashbang' && !Number.isFinite(e.pos.x + e.pos.y + e.pos.z)) worst++; } ok('400 個位置丟閃光彈都正常引爆', worst === 0, worst); }
// 奶蛙重砸：打得到高 1.6 公尺的人、打不到高 2.1 公尺的人；落地後 0.9 秒內少受 30% 傷害
{ const slam = y => { const s = setup(3); s.n.pos.z = s.k.pos.z = 10.5; s.step(5); const hp = s.k.hp; Object.assign(s.n, { state: 'slamFall', t: 0, onGround: false }); s.n.pos.y = 1; s.n.vel.y = -27; for (let i = 0; i < 12; i++) { if (s.k.hp === hp) { s.k.pos.y = y; s.k.vel.y = 0; } s.step(1); } return [hp - s.k.hp, s]; };
  ok('重砸打得到跳起來的人', slam(1.6)[0] > 0, slam(1.6)[0]); ok('跳得夠高仍躲得掉重砸', slam(2.1)[0] === 0);
  const s = slam(2.1)[1], take = () => { const hp = s.n.hp; s.m.hurt(s.n, 20, s.k, 'orb', null); return hp - s.n.hp; }; ok('重砸落地後減傷 30%', s.n.brace > 0 && take() === 14, s.n.brace); s.step(60); ok('0.9 秒後減傷結束', s.n.brace === 0 && take() === 20); }
if (bad) process.exit(1);
