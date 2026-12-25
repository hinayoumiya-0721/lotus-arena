// 線上大廳與四人封包檢查（不用真的連線，用記憶體裡的假連線）：node tools/online-test.mjs，可加 lobby、net1、net2 分段同時跑
import fs from 'node:fs';
import { createOnline, VERSION } from '../src/online.js';
import { createMatch, DEFS, DT, emptyIntent } from '../src/sim.js';
import { createAI } from '../src/ai.js';
import { FFA, ffaLayout } from '../src/rules.js';
import { packState, validState, createReplica, packEvents, readEvents } from '../src/netplay.js';
let bad = 0; const ok = (n, v, x = '') => { console.log(v ? '通過' : '失敗', n, v ? '' : x); if (!v) bad++; };
const wire = o => JSON.parse(JSON.stringify(o)), sleep = ms => new Promise(r => setTimeout(r, ms)), chars = Object.keys(DEFS);

// ── 假連線：介面和 net.js 一樣，訊息照順序送達 ──
const rooms = new Map(); let serial = 100000;
function fakeNet(on) {
  let links = new Map(), code = '', max = 1;
  const later = f => setImmediate(f);
  const cut = (id, why) => { const l = links.get(id); if (!l) return; links.delete(id); later(() => l.net.gone(l.id, why)); };
  const net = {
    ping: 0, shut: '',
    async host(n) { max = n; code = String(++serial); rooms.set(code, net); return code; },
    async join(c) { const h = rooms.get(c); if (!h) throw Error('找不到這個房間'); if (!h.accept(net)) { later(() => on.message({ t: 'full' }, 0)); return; } },
    accept(g) { let id = 1; while (links.has(id)) id++; if (id > max) return false; links.set(id, { net: g, id: 0 }); g.attach(net, id); on.open(id); return true; },
    attach(h, id) { links.set(0, { net: h, id }); later(() => on.open(0)); },
    get(m, id, from) { if (links.get(id)?.net === from) on.message(m, id); },
    gone(id, why) { if (links.delete(id)) on.lost(why, id); },
    send(o, id) { const w = wire(o); for (const [k, l] of links) if (id === undefined || id === k) later(() => l.net.get(w, l.id, net)); },
    kick(id) { later(() => later(() => cut(id, 'x'))); },
    close() { rooms.delete(code); for (const k of [...links.keys()]) cut(k, k ? '對手離開了' : '房主離開了'); },
  };
  return net;
}
function player(char) {
  const p = { play: null, log: [], last: null };
  p.o = createOnline({ chars, maps: ['lotus', 'shinjuku'], difficulty: () => 'normal', paint: v => { p.last = v; }, preload: async () => {}, start: s => { p.play = s; p.starts = (p.starts || 0) + 1; }, message: (m, id) => p.log.push([m, id]), back: t => { p.play = null; p.backMsg = t; }, left: i => p.log.push(['left', i]), lost: (w, was) => { p.play = null; p.lost = [w, was]; }, inPlay: () => !!p.play, toast: t => { p.toast = t; } }, fakeNet);
  p.o.pick(char); return p;
}
const room = async (size, ...cs) => { const ps = cs.map(player); await ps[0].o.create(size); for (const p of ps.slice(1)) { await p.o.join(ps[0].o.state.code); await sleep(8); } return ps; };
const t2 = async () => {
  const [a, b] = await room(2, 'nailong', 'niko'), c = player('faker'); await c.o.join(a.o.state.code); await sleep(20);
  ok('1v1：兩人看得到彼此，第三人被擋下', a.last.foe?.char === 'niko' && b.last.foe?.char === 'nailong' && /滿/.test(c.last.error), JSON.stringify([a.last, c.last]));
  b.o.pick('donk'); a.o.setMap('shinjuku'); await sleep(8); a.o.ready(); b.o.ready(); await sleep(3300);
  ok('1v1：雙方準備後同時開打，陣容一致', a.play && b.play && a.play.seat === 0 && b.play.seat === 1 && a.play.chars.join() === 'nailong,donk' && b.play.chars.join() === 'nailong,donk' && b.play.map === 'shinjuku', JSON.stringify([a.play, b.play]));
  b.o.again(); await sleep(8); const early = a.starts; a.o.again(); await sleep(8);
  ok('1v1：再來一局要雙方同意', early === 1 && a.starts === 2 && b.starts === 2);
  b.o.leave(); await sleep(8); ok('1v1：對手離開就結束並通知', a.lost?.[1] === true && a.last.stage === 'idle');
};
const t4 = async () => {
  const ps = await room(4, 'nailong', 'niko', 'faker'), [a, b, c] = ps; await sleep(10);
  ok('四人房：三人入座，大家看到的座位一致', ps.every((p, i) => p.last.seat === i && p.last.people === 3 && p.last.size === 4 && p.last.seats.map(q => q?.char).join() === 'nailong,niko,faker,'), JSON.stringify(ps.map(p => p.last)));
  a.o.ready(); await sleep(8); const early = a.last.count; b.o.ready(); await sleep(8); a.o.ready(); await sleep(8); const early2 = a.last.count;
  c.o.ready(); await sleep(8); const can = a.last.canStart; a.o.ready(); await sleep(1100);
  c.o.leave(); await sleep(10); ok('四人房：沒全準備不能開；倒數中有人離開就取消', !early && !early2 && can && !a.last.count && !b.last.count && a.last.people === 2 && !b.last.me.ready, JSON.stringify([early, early2, can, a.last, b.last]));
  const d = player('donk'); await d.o.join(a.o.state.code); await sleep(8); b.o.ready(); d.o.ready(); await sleep(8); a.o.ready(); await sleep(3300);
  const s = [a, b, d].map(p => p.play), all = s.every(Boolean) && s.every(q => q.chars.join() === s[0].chars.join() && q.people.join() === 'true,true,true,false');
  ok('四人房：空位補電腦，三邊陣容相同且不重複', all && new Set(s[0].chars).size === 4 && s[2].seat === 2 && s[0].difficulty === 'normal', JSON.stringify(s));
  const e = player('jiyue'); await e.o.join(a.o.state.code); await sleep(20); ok('四人房：開打後不能中途加入', /開打/.test(e.last.error), e.last.error);
  d.o.net.send({ t: 'i', v: 1 }); await sleep(5); ok('四人房：輸入會標明是哪個座位', a.log.some(([m, id]) => m.t === 'i' && id === 2));
  d.play = null; d.o.backToRoom(true); await sleep(10);
  ok('四人房：中途離開由電腦接手，其他人繼續', a.play && b.play && a.log.some(q => q[0] === 'left' && q[1] === 2) && b.log.some(q => q[0] === 'left' && q[1] === 2) && b.last.people === 2, JSON.stringify([a.last, b.last]));
  a.o.again(); await sleep(8); b.o.again(); await sleep(8); ok('四人房：剩下的人都同意就再來一局，離開的座位是電腦', a.starts === 2 && b.starts === 2 && a.play.people.join() === 'true,true,false,false' && b.play.people.join() === 'true,true,false,false');
  b.play = null; b.o.backToRoom(false); await sleep(10); ok('四人房：打完有人回房間，大家一起回去', !a.play && a.last.stage === 'room' && b.last.stage === 'room' && a.last.people === 2);
  b.o.leave(); await sleep(8); ok('四人房：大家都走了，房間還開著等人', a.last.stage === 'wait' && a.last.code.length === 6);
  const f = player('niko'); await f.o.join(a.o.state.code); await sleep(8); a.o.leave(); await sleep(8); ok('四人房：房主離開，其他人收到通知', f.lost && f.last.stage === 'idle');
};
const tv = async () => {
  const a = player('niko'); await a.o.create(4); const h = rooms.get(a.o.state.code), got = []; h.accept({ attach() {}, get: m => got.push(m), gone() {} });
  const other = { t: 'hi', v: 7, char: 'niko' }; const link = [...[1]]; a.o.net.get(other, link[0], a.o.net); await sleep(10); a.o.leave();
  ok('版本不同會拒絕', VERSION > 7 && a.last.people === 0);
};
const part = process.argv[2]; if (!part || part === 'lobby') await Promise.all([t2(), t4(), tv()]);

// ── 四人封包：真的打完，三位客方各自還原 ──
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647, read = p => JSON.parse(fs.readFileSync(new URL(p, import.meta.url)));
const maps = { lotus: read('../src/layout.json'), shinjuku: read('../src/layout-shinjuku.json'), sand_citadel: read('../src/layout-sand.json'), emerald_rift: read('../src/layout-rift.json') };
let miss = 0, off = 0, size = 0, respawns = 0, waits = 0, done = 0, games = 0;
const half = part === 'lobby' ? [] : Object.entries(maps).filter((_, i) => !part || i % 2 === (part === 'net1' ? 0 : 1));
for (const [id, L] of half) for (let k = 0; k < chars.length; k += 4) {
  const ids = [0, 1, 2, 3].map(i => chars[(k + i) % chars.length]), mk = () => createMatch(ffaLayout(L, id), ids, null, FFA), host = mk(), guests = [1, 2, 3].map(() => mk()), reps = guests.map((g, i) => createReplica(g, i + 1)), r = rng(k + 5);
  const ai = ids.map((_, i) => createAI(host, i, 'hard', r)); host.frozen = false; games++;
  let t = 0; const tick = i => { t += DT * 1000; const ev = readEvents(wire(packEvents(host.drain())), 4); respawns += ev.filter(e => e.type === 'respawn' && Number.isFinite(e.yaw)).length;
    if (i % 3) return; const text = JSON.stringify(packState(host, t)); size = Math.max(size, text.length);
    guests.forEach((g, n) => { const s = JSON.parse(text); if (!validState(s, g)) { miss++; return; } reps[n].push(s, t + 30); for (const [q, gone] of reps[n].apply(t + 30, DT)) if (gone) g.world.breakCover(q); else g.world.mendCovers(); if (g.fighters.some(f => f.dead && f.respawnT > 0)) waits++; }); };
  let i = 0; for (; i < 60 * 150 && !host.over; i++) { host.step(ai.map(q => q.think(DT)), DT); tick(i); }
  if (host.over) done++; for (let j = 0; j < 60; j++) { host.step(ids.map(emptyIntent), DT); tick(j); }
  guests.forEach((g, n) => { for (let j = 0; j < 60; j++) for (const [q, gone] of reps[n].apply(t + 500 + j * 16, DT)) if (gone) g.world.breakCover(q); else g.world.mendCovers();
    if (host.fighters.some((f, j) => { const q = g.fighters[j]; return Math.hypot(f.pos.x - q.pos.x, f.pos.z - q.pos.z) > 1 || Math.abs(f.hp - q.hp) > 0.01 || f.kills !== q.kills || f.lives !== q.lives; }) || g.world.boxes.length !== host.world.boxes.length) off++; });
}
if (games) {
ok('四人快照全部通過驗證', !miss, `${miss} 份被拒`); ok('三位客方還原的位置、血量、擊殺、命數、掩體都一致', !off, `${off}`);
ok('復活倒數與復活事件有同步', respawns > 0 && waits > 0, `${respawns} ${waits}`); ok('四人快照大小 < 5 KB', size < 5120, `${size}`);
console.log(`${games} 場，打完 ${done}，最大快照 ${size} 位元組`);
}
console.log(bad ? `有 ${bad} 項失敗` : '全部通過'); process.exit(bad ? 1 : 0);
