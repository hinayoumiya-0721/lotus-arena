// 無畫面對戰統計。
//   node tools/ai-sim.mjs --a nailong:hard --b niko:hard --map shinjuku --n 40 --seed 1     （同角色內戰也可以；左右側每場交替）
//   node tools/ai-sim.mjs --suite matrix --n 200 [--maps lotus,shinjuku] [--levels easy,normal,hard] [--chars a,b,…] [--jobs 4]   六種組合總表（--mirror 加上內戰、--only <角色> 只跑有它的組合）
//   node tools/ai-sim.mjs --suite pairs|scripts --n 40      奶蛙對康神的難度交叉／腳本玩家（蓮華古城）
//   --set nailong.charge.damage=24    執行期覆寫 DEFS，不改 sim.js
//   --ai kangshen.normal.noise=0.05   執行期覆寫 ai.js 的 SKILL；對戰係數用 --ai flat.hard.niko.nailong=2（HANDICAP）
// 控制者：easy normal hard（電腦）、still strafe camp hide edge（腳本，路線以蓮華古城為準）
// 舊寫法仍可用：--nailong ai:normal --kangshen ai:normal
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMatch, emptyIntent, DEFS, DT } from '../src/sim.js';

const NAMES = { nailong: '奶蛙', kangshen: '康神', jiyue: '五條悟', niko: 'NiKo', faker: 'Faker', slash_fighter: '兩面宿儺', donk: 'donk', arcane_mage: '惠惠', iron_warrior: '卡桑帝', melody_support: '劉德華', defense_dragon: '防禦龍', misumi_uika: '三角初華', bin_toplaner: 'Bin', hatsune_miku: '初音未來', lao_da: '牢大', theshy_top: 'TheShy' }, MAPS = { lotus: ['layout.json', '蓮華古城'], shinjuku: ['layout-shinjuku.json', '新宿'], sand_citadel: ['layout-sand.json', 'Dust2'], emerald_rift: ['layout-rift.json', '召喚峽谷'], tokyo_dome_live: ['layout-dome.json', '東京巨蛋'] }, LEVELS = ['easy', 'normal', 'hard', 'shura'];
const args = { a: 'nailong:normal', b: 'kangshen:normal', map: 'lotus', n: '20', seed: '1', jobs: '4', set: [], ai: [] };
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i].replace(/^--/, '');
  if (k === 'json' || k === 'mirror' || k === 'brief') args[k] = true;
  else if (k === 'set' || k === 'ai') args[k].push(process.argv[++i]);
  else if (k === 'nailong' || k === 'kangshen') args[k === 'nailong' ? 'a' : 'b'] = k + ':' + process.argv[++i].replace(/^ai:/, '');
  else args[k] = process.argv[++i];
}
const MAX_TIME = 300;

function rngFrom(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ── 腳本玩家：路點以左側出生點為準，右側取點對稱 ──
const ROUTES = {
  camp: [[-11.6, -2.6], [-11.3, -7.5], [-10.8, -11.3], [-16.5, -11]],
  hide: [[-11, 3], [-7.3, 5.5], [-1.4, 5.2]],
  edge: [[-20.6, 6]],
};
function createScript(match, index, name, rng) {
  const it = emptyIntent(), me = match.fighters[index], foe = match.fighters[1 - index], s = index ? -1 : 1;
  const route = (ROUTES[name] || []).map(([x, z]) => [x * s, z * s]);
  let leg = 0, orbit = rng() < 0.5 ? 1 : -1, flip = 2, hold = 0, ex = 0, ey = 0;
  it.yaw = me.yaw;
  return {
    think(dt) {
      it.mx = it.my = 0; it.jump = it.primaryPressed = it.secondaryPressed = it.shiftPressed = it.ePressed = it.fPressed = false;
      const dx = foe.pos.x - me.pos.x, dz = foe.pos.z - me.pos.z, d = Math.hypot(dx, dz) || 1, dy = foe.pos.y + 1 - me.pos.y - me.def.eye;
      it.yaw = Math.atan2(dx, dz) + ex; it.pitch = Math.atan2(dy, d) + ey;
      if (name === 'still') return it;
      const eye = match.eyePos(me), sees = match.world.clear(eye.x, eye.y, eye.z, foe.pos.x, foe.pos.y + 1, foe.pos.z);
      let wx = 0, wz = 0;
      if (route.length) {
        const [gx, gz] = route[leg], q = Math.hypot(gx - me.pos.x, gz - me.pos.z);
        if (q < 0.5 && leg < route.length - 1) leg++;
        if (q > 0.4) { wx = (gx - me.pos.x) / q; wz = (gz - me.pos.z) / q; }
      } else { // 繞圈平移
        if ((flip -= dt) < 0) { flip = 1.5 + rng() * 2.5; orbit = -orbit; }
        const want = me.id === 'nailong' ? 3.5 : 11, r = Math.max(-1, Math.min(1, (d - want) / 3));
        wx = (dx / d) * r - (dz / d) * orbit; wz = (dz / d) * r + (dx / d) * orbit;
        const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l;
        // 前方沒有地面就往場中央走
        if (match.world.groundAt(me.pos.x + wx * 1.6, me.pos.z + wz * 1.6, 0.1, me.pos.y + 0.5) < -1) { const c = Math.hypot(me.pos.x, me.pos.z) || 1; wx = -me.pos.x / c; wz = -me.pos.z / c; orbit = -orbit; }
      }
      const sy = Math.sin(it.yaw), cy = Math.cos(it.yaw);
      it.my = wx * sy + wz * cy; it.mx = -wx * cy + wz * sy;
      if (me.id === 'nailong') {
        if (sees && d < 6 && Math.abs(foe.pos.y - me.pos.y) < 0.8 && rng() < 0.05) it.primaryPressed = true;
        else if (d > 2 && d < 7.5 && rng() < 0.02) { it.secondaryPressed = true; it.mx = 0; it.my = 1; }
      } else {
        const was = it.primary;
        if (hold > 0) { hold -= dt; it.primary = true; if (hold <= 0 || (d < 4 && me.charge > 0.4)) { it.primary = false; hold = 0; } }
        else if (sees && me.cd.primary <= 0 && rng() < 0.08) { hold = 0.9 + rng() * 0.5; ex = (rng() - 0.5) * 0.05; ey = (rng() - 0.5) * 0.03; it.primary = true; }
        it.primaryReleased = was && !it.primary;
        if (d < 4.5 && rng() < 0.06) { it.shiftPressed = true; it.mx = 0; it.my = -1; }
        if (d > 12 && me.cd.e <= 0 && !hold && rng() < 0.02) it.ePressed = true;
      }
      return it;
    },
  };
}

function applySets(list, root) {
  for (const s of list) {
    const [p, v] = s.split('='), keys = p.split('.'), last = keys.pop();
    let o = root; for (const k of keys) o = /^(edge|flat|sand|rift)$/.test(keys[0]) ? o[k] ??= {} : o?.[k];      // 對戰係數只列微調過的組合，可以新增
    if (!o || !(last in o || /^(edge|flat|sand|rift)$/.test(keys[0])) || Number.isNaN(+v)) throw new Error('無效的覆寫：' + s);
    o[last] = +v;
  }
}

// 每種角色「出手」與「命中」對應的事件；格式 [顯示名, 出手事件, 傷害 kind]
const MOVES = {
  nailong: [['衝撞', 'charge', 'charge'], ['壓頂', 'slamUp', 'slam'], ['滾石', 'rock', 'rock'], ['震擊', 'pound', 'pound']],
  kangshen: [['狙擊', 'shot', 'shot'], ['手槍', 'pistol', 'pistol'], ['閃光彈', 'throw', 'flash'], ['瞬移', 'dash'], ['手勢', 'buff']],
  jiyue: [['出拳', 'punch', 'punch'], ['臨界', 'punchcrit', 'punchcrit'], ['推擊', 'cast', 'orb'], ['引力點', 'well', 'well'], ['光束', 'beam', 'beam'], ['閃現', 'dash'], ['擋下', 'blocks']],
  faker: [['脈衝', 'cast', 'bolt'], ['禁軍牆', 'wall', 'wall'], ['閃現', 'dash'], ['閃過', 'evaded'], ['噓', 'taunt']],
  niko: [['AK', 'ak', 'ak'], ['暴擊彈', 'akcrit', 'akcrit'], ['沙鷹', 'deagle', 'deagle'], ['怒拍', 'slap', 'slap'], ['橫移', 'dash'], ['換彈', 'reload']],
  donk: [['連射', 'spray', 'spray'], ['滑步', 'slide'], ['瞬閃', 'throw'], ['狂熱', 'frenzy'], ['換彈', 'reload']],
  slash_fighter: [['解', 'slash', 'slash'], ['捌', 'cleaveHit', 'cleave'], ['領域', 'shrine', 'shrine'], ['竈・開', 'fuga', 'fuga'], ['瞬步', 'dash']],
  misumi_uika: [['掃弦', 'strum'], ['外圈', 'guitarOuter', 'guitarOuter'], ['路障', 'barrier'], ['滾木', 'log', 'log']],
  bin_toplaner: [['二刀流', 'binSwing'], ['咚！', 'binBonk'], ['開轉', 'binSpin'], ['跳斬', 'binLeap'], ['太陽升起', 'binSun']],
  lao_da: [['投籃', 'castball', 'ball'], ['肘擊', 'elbow', 'elbow'], ['墜擊', 'soar', 'dunk']],
  hatsune_miku: [['甩蔥', 'mikuThrow', 'leek'], ['衝刺', 'mikuDash'], ['音浪', 'mikuSonicStart', 'sonic']],
  theshy_top: [['擲矛', 'castspear', 'spear'], ['利刃', 'darkin', 'darkin'], ['下凡', 'godStart']],
  arcane_mage: [['魔彈', 'cast', 'mbolt'], ['閃爍', 'rune'], ['爆裂', 'explosion', 'meteor'], ['趴地', 'collapse']],
  iron_warrior: [['重擊', 'swing', 'smash'], ['震波', 'quake', 'quake'], ['連斬', 'smash', 'chop'], ['舉盾', 'guard'], ['衝撞', 'ram', 'ram'], ['狂怒', 'haul', 'haul']],
  melody_support: [['音律彈', 'cast', 'note'], ['強化彈', 'castchord', 'chord'], ['護罩', 'aegison'], ['強化護罩', 'aegisbig', 'encore'], ['謝幕曲', 'finale', 'finale'], ['魅惑', 'charmed']],
  defense_dragon: [['吐字', 'cast', 'token'], ['拒答盾', 'refuse', 'tail'], ['回血', 'refused'], ['領域', 'pulse', 'pulse'], ['沉默', 'silenced']],
};
const COUNT = new Set(['refuse', 'refused', 'pulse', 'shot', 'charge', 'slamUp', 'dash', 'buff', 'door', 'bonk', 'jump', 'pistol', 'throw', 'cast', 'beam', 'punch', 'well', 'ak', 'deagle', 'slap', 'reload', 'swap', 'break', 'tideHit', 'wall', 'evaded', 'taunt', 'slash', 'cleaveHit', 'shrine', 'fuga', 'spray', 'slide', 'frenzy', 'rune', 'explosion', 'collapse', 'interrupted', 'cone', 'fruit', 'swing', 'smash', 'quake', 'guard', 'ram', 'haul', 'finale', 'elbow', 'soar', 'darkin', 'godStart', 'mikuThrow', 'mikuDash', 'mikuSonicStart']);

// 統計以 A／B 兩個位置為準（同角色內戰也分得開）；side[i] = 場上第 i 位屬於 A(0) 或 B(1)
function playMatch(layout, ids, ctrl, createAI, seed, st) {
  const rng = rngFrom(seed * 7919 + 17), side = seed % 2 === 1 ? [1, 0] : [0, 1];
  const bossIdx = side.map((s, i) => ctrl[s] === 'shura' ? i : -1).filter(i => i >= 0);
  const match = createMatch(layout, side.map(s => ids[s]), null, null, bossIdx); match.frozen = false;
  const ctl = side.map((s, i) => LEVELS.includes(ctrl[s]) ? createAI(match, i, ctrl[s], rng) : createScript(match, i, ctrl[s], rng));
  const intents = [null, null], lastHurt = [-99, -99], win = [0, 1].map(() => ({ x: 0, z: 0, t: 0, want: 0 }));
  let engage = 0, worst = 0;
  const count = (i, k, v = 1) => { const c = st.c[side[i]]; c[k] = (c[k] || 0) + v; };
  while (!match.over && match.time < MAX_TIME) {
    for (let i = 0; i < 2; i++) {
      const isAI = LEVELS.includes(ctrl[side[i]]), t0 = isAI ? performance.now() : 0;
      intents[i] = ctl[i].think(DT);
      if (isAI) { const ms = performance.now() - t0; st.think += ms; st.thinks++; st.thinkMax = Math.max(st.thinkMax, ms); if (ms > 3) st.spikes++; }
      const q = intents[i];
      if (![q.mx, q.my, q.yaw, q.pitch].every(Number.isFinite)) st.nan++;
    }
    match.step(intents, DT);
    for (const e of match.drain()) {
      if (e.type === 'hurt') {
        lastHurt[e.f] = match.time; count(1 - e.f, 'hit_' + e.kind); count(1 - e.f, 'dmg_' + e.kind, e.amount);
        if (e.kind === 'ak' && e.crit) count(1 - e.f, 'hit_akcrit');
        if (e.kind === 'punch' && e.crit) count(1 - e.f, 'hit_punchcrit');
        worst = Math.max(worst, match.time - engage); engage = match.time;
      } else if (e.type === 'blocked') count(e.f, 'blocks');
      else if (e.type === 'blinded') count(1 - e.f, 'hit_flash');
      else if (e.type === 'death') count(e.f, 'death_' + (e.reason === 'hp' ? 'hp' : match.time - lastHurt[e.f] < 3 ? 'knocked' : 'self'));
      else if (e.type === 'charm') count(1 - e.f, 'charmed');
      else if (e.type === 'muted') count(1 - e.f, 'silenced');
      else if (e.type === 'aegis') { if (e.on) { count(e.f, 'aegison'); if (e.big) count(e.f, 'aegisbig'); } }
      else if (COUNT.has(e.type)) { if (e.f >= 0) count(e.f, e.type); else st.breaks++; if (e.type === 'cast' && (e.kind === 'chord' || e.kind === 'ball' || e.kind === 'spear')) count(e.f, 'cast' + e.kind); if ((e.type === 'ak' || e.type === 'punch') && e.crit) count(e.f, e.type + 'crit'); }
    }
    match.fighters.forEach((f, i) => {
      if (!Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.vel.x + f.yaw)) st.nan++;
      // 卡住：1.5 秒內幾乎都想移動，淨位移卻不到 0.4 m
      const q = intents[i], w = win[i], wants = f.state === 'normal' && !f.scoped && Math.hypot(q.mx, q.my) > 0.3, s = side[i];
      st.steps[s]++; w.t++; if (wants) w.want++;
      if (w.t >= 90) {
        if (w.want > 72 && Math.hypot(f.pos.x - w.x, f.pos.z - w.z) < 0.4) st.stuck[s] += 90;
        w.t = w.want = 0; w.x = f.pos.x; w.z = f.pos.z;
      }
    });
  }
  st.noEngage.push(Math.max(worst, match.time - engage));
  st.times.push(match.time);
  if (match.over) { st.wins[side[match.winner]]++; if (match.winner === 0) st.left++; } else st.none++;
}

async function runBatch() {
  applySets(args.set, DEFS);
  const pa = args.a.split(':'), pb = args.b.split(':'), ids = [pa[0], pb[0]], ctrl = [pa[1] || 'normal', pb[1] || 'normal'];
  for (const id of ids) if (!DEFS[id]) throw new Error('沒有這個角色：' + id);
  if (!MAPS[args.map]) throw new Error('沒有這張地圖：' + args.map);
  const layout = JSON.parse(readFileSync(new URL('../src/' + MAPS[args.map][0], import.meta.url), 'utf8'));
  const ai = ctrl.some(c => LEVELS.includes(c)) ? await import('../src/ai.js') : null;
  if (ai) { applySets(args.ai.filter(s => !/^(edge|flat|sand|rift)\./.test(s)), ai.SKILL); applySets(args.ai.filter(s => /^(edge|flat|sand|rift)\./.test(s)), ai.HANDICAP); }
  const st = { ids, ctrl, map: args.map, wins: [0, 0], none: 0, left: 0, times: [], noEngage: [], c: [{}, {}], steps: [0, 0], stuck: [0, 0], breaks: 0, nan: 0, think: 0, thinks: 0, thinkMax: 0, spikes: 0 };
  for (let k = 0; k < +args.n; k++) playMatch(layout, ids, ctrl, ai && ai.createAI, +args.seed + k, st);
  return st;
}

const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) : '0') + '%';
const names = st => st.ids[0] === st.ids[1] ? st.ids.map((id, i) => NAMES[id] + '甲乙'[i]) : st.ids.map(id => NAMES[id]);
function report(st) {
  const n = st.times.length, t = [...st.times].sort((a, b) => a - b), q = p => t[Math.min(n - 1, Math.floor(p * n))].toFixed(0), nm = names(st), avg = t.reduce((a, b) => a + b, 0) / n;
  console.log(`\n■ ${nm[0]} ${st.ctrl[0]} vs ${nm[1]} ${st.ctrl[1]}｜${MAPS[st.map][1]}（${n} 場）`);
  console.log(`  勝率 ${nm[0]} ${pct(st.wins[0], n)} ${nm[1]} ${pct(st.wins[1], n)} 逾時 ${st.none}（左側勝 ${pct(st.left, n)}）｜長度 平均 ${avg.toFixed(0)}、p10/中位/p90/最長 ${q(0.1)}/${q(0.5)}/${q(0.9)}/${t[n - 1].toFixed(0)} s｜最久無交戰 ${Math.max(...st.noEngage).toFixed(0)} s`);
  for (let i = 0; i < 2; i++) {
    const g = k => st.c[i][k] || 0, per = k => (g(k) / n).toFixed(1);
    console.log(`  ${nm[i]}死因 血量 ${g('death_hp')} 擊落 ${g('death_knocked')} 自己掉落 ${g('death_self')}｜卡住 ${pct(st.stuck[i], st.steps[i])}` + (st.map === 'lotus' ? `｜石門 ${per('door')}/場` : ''));
    console.log('    ' + MOVES[st.ids[i]].map(([l, ev, hit]) => `${l} ${per(ev)}/場` + (hit ? ` 命中 ${pct(g('hit_' + hit), g(ev))}` + (g('dmg_' + hit) ? ` 傷害 ${per('dmg_' + hit)}` : '') : '')).join('｜') + (st.ids[i] === 'nailong' ? `｜撞牆 ${per('bonk')}` : ''));
  }
  console.log(`  碎掩體 ${(st.breaks / n).toFixed(1)}/場｜NaN ${st.nan}｜think 平均 ${st.thinks ? (st.think / st.thinks).toFixed(4) : '-'} ms 最大 ${st.thinkMax.toFixed(2)} ms 超過 3 ms ${st.spikes} 次`);
}

function run(a, b, map) {
  const extra = [...args.set.flatMap(s => ['--set', s]), ...args.ai.flatMap(s => ['--ai', s])];
  return new Promise((done, fail) => {
    let out = '';
    const p = spawn(process.execPath, [fileURLToPath(import.meta.url), '--a', a, '--b', b, '--map', map, '--n', args.n, '--seed', args.seed, '--json', ...extra], { stdio: ['ignore', 'pipe', 'inherit'] });
    p.stdout.on('data', d => { out += d; });
    p.on('close', code => { if (code) fail(new Error(`${a} vs ${b} 失敗`)); else done(JSON.parse(out)); });
  });
}
async function pool(jobs, each) {
  const res = new Array(jobs.length); let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, +args.jobs) }, async () => { while (next < jobs.length) { const i = next++; res[i] = await run(...jobs[i]); each?.(res[i]); } }));
  return res;
}

if (args.suite === 'matrix') {
  const chars = (args.chars || 'nailong,kangshen,jiyue,niko,faker').split(','), maps = (args.maps || 'lotus,shinjuku').split(','), levels = (args.levels || 'easy,normal,hard').split(','), jobs = [];
  for (let i = 0; i < chars.length; i++) for (let j = args.mirror ? i : i + 1; j < chars.length; j++) if (!args.only || chars[i] === args.only || chars[j] === args.only) for (const m of maps) for (const l of levels) jobs.push([`${chars[i]}:${l}`, `${chars[j]}:${l}`, m]);
  const res = await pool(jobs, args.brief ? null : report);
  console.log(`\n每格 ${args.n} 場：前者勝率／平均秒數；* 超出 38–62%`);
  const seen = new Set();
  for (const r of res) {
    const key = r.ids.join() + r.map; if (seen.has(key)) continue; seen.add(key);
    console.log(names(r).join(' vs ').padEnd(16) + MAPS[r.map][1].padEnd(6, '　') + levels.map(l => { const x = res.find(q => q.ids.join() + q.map === key && q.ctrl[0] === l), n = x.times.length, w = (100 * x.wins[0]) / n; return `${l} ${w.toFixed(1)}%${w < 38 || w > 62 ? '*' : ' '} ${(x.times.reduce((a, b) => a + b, 0) / n).toFixed(0)}s`; }).join('  '));
  }
  const sum = f => res.reduce((a, r) => a + f(r), 0), games = sum(r => r.times.length);
  console.log(`共 ${games} 場｜逾時 ${sum(r => r.none)}｜NaN ${sum(r => r.nan)}｜卡住 ${pct(sum(r => r.stuck[0] + r.stuck[1]), sum(r => r.steps[0] + r.steps[1]))}（最高一組 ${Math.max(...res.flatMap(r => r.stuck.map((v, i) => (100 * v) / r.steps[i]))).toFixed(1)}%）｜自己掉落 ${sum(r => (r.c[0].death_self || 0) + (r.c[1].death_self || 0))}｜think 平均 ${(sum(r => r.think) / sum(r => r.thinks)).toFixed(4)} ms、最大 ${Math.max(...res.map(r => r.thinkMax)).toFixed(1)} ms`);
} else if (args.suite) {
  const jobs = [];
  if (args.suite === 'pairs') for (const a of LEVELS) for (const b of LEVELS) jobs.push(['nailong:' + a, 'kangshen:' + b, args.map]);
  else for (const s of ['still', 'strafe', 'camp', 'hide', 'edge']) jobs.push(['nailong:normal', 'kangshen:' + s, 'lotus'], ['nailong:' + s, 'kangshen:normal', 'lotus']);
  await pool(jobs, report);
} else {
  const st = await runBatch();
  if (args.json) process.stdout.write(JSON.stringify(st)); else report(st);
}
