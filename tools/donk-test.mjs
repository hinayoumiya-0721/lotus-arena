// donk 的規則檢查：node tools/donk-test.mjs
import { readFileSync } from 'node:fs';
import { createMatch, emptyIntent, DEFS, DT, spreadOf } from '../src/sim.js';
import { packEvents, readEvents, packState, validState, createReplica } from '../src/netplay.js';
Object.assign(DEFS.nailong, { hide: 0, hp: 150 });      // 這裡拿奶蛙當沙包量 donk 的傷害，先拿掉牠的減傷（減傷見 frog-test）
const D = DEFS.donk, read = f => JSON.parse(readFileSync(new URL('../src/' + f, import.meta.url)));
const flat = { bounds: { minX: -60, maxX: 60, minZ: -60, maxZ: 60 }, killY: -14, boxes: [{ kind: 'floor', x: 0, y: -0.5, z: 0, sx: 120, sy: 1, sz: 120 }], cylinders: [], doors: [], spawns: [] };
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? '通過' : '失敗') + '  ' + n + (x !== '' ? '  ' + x : '')); };
const mk = (foe, d = 8, extra = [], me = 'donk') => {
  const m = createMatch({ ...flat, boxes: [...flat.boxes, ...extra], spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 0, y: 0, z: d, yaw: Math.PI }] }, [me, foe]); m.frozen = false; m.ev = [];
  m.run = (n, x = {}, y = {}) => { for (let i = 0; i < n; i++) { m.step([{ ...emptyIntent(), ...(typeof x === 'function' ? x(i) : x) }, { ...emptyIntent(), yaw: Math.PI, ...y }], DT); m.ev.push(...m.drain()); } return m; };
  m.has = t => m.ev.filter(e => e.type === t); [m.a, m.b] = m.fighters; return m;
};
const at = (m, y = 1.15) => ({ yaw: Math.atan2(m.b.pos.x - m.a.pos.x, m.b.pos.z - m.a.pos.z), pitch: Math.atan2(m.b.pos.y + y - m.a.pos.y - D.eye, Math.hypot(m.b.pos.x - m.a.pos.x, m.b.pos.z - m.a.pos.z)) });
// 一直左右橫移、準星跟著人
const strafe = m => i => { const a = at(m), k = Math.floor(i / 24) % 2 ? 1 : -1; return { ...a, mx: k, primary: true }; };

// 被動：跑打比站著準，跑著射得也比較快；NiKo 相反
{ const s = mk('nailong'), r = mk('nailong'); s.run(40); r.run(40, { mx: 1 }); ok('站著不動散布大、橫移幾乎不散', spreadOf(s.a) > spreadOf(r.a) * 3, `${(spreadOf(s.a) * 57.3).toFixed(2)}° / ${(spreadOf(r.a) * 57.3).toFixed(2)}°`);
  const n = mk('nailong', 8, [], 'niko'); n.run(40, { mx: 1 }); ok('跑動中的散布遠小於 NiKo', spreadOf(r.a) < spreadOf(n.a) * 0.3); }
{ const s = mk('nailong', 50), r = mk('nailong', 50); s.run(120, { primary: true, yaw: 1 }); r.run(120, i => ({ primary: true, yaw: 1, mx: Math.floor(i / 60) % 2 ? 1 : -1 })); ok('跑動中射速較快', r.has('spray').length > s.has('spray').length, `2 秒 站 ${s.has('spray').length}、跑 ${r.has('spray').length} 發`); }
{ const m = mk('nailong', 7); m.run(150, strafe(m)); const h = m.has('hurt').filter(e => e.kind === 'spray'); ok('橫移掃射命中率高', h.length / m.has('spray').length > 0.85, `${h.length}/${m.has('spray').length}`); }
{ const m = mk('nailong', 7); m.a.hp = 100; m.run(75, i => ({ ...at(m), primary: true, mx: i % 40 < 20 ? 1 : -1 })); const h = m.has('hurt').filter(e => e.part === 'body').map(e => e.amount); ok('連續命中傷害遞增', h.at(-1) > h[0] && m.a.ramp === D.ak.ramp.max, h.join(' ')); m.run(60); ok('停火一下就歸零', m.a.ramp === 0); }
{ const near = mk('nailong', 8), far = mk('nailong', 30), nk = mk('nailong', 30, [], 'niko'); near.run(30, i => ({ ...at(near), mx: i % 20 < 10 ? 1 : -1, primary: true })); far.run(100, i => ({ ...at(far), mx: i % 20 < 10 ? 1 : -1, primary: true })); nk.run(30); nk.run(1, { ...at(nk), primary: true });
  const b = m => m.has('hurt').find(e => e.part === 'body')?.amount ?? 0; ok('遠距離傷害明顯降低且低於 NiKo', b(far) < b(near) && b(far) < b(nk), `近 ${b(near)}、遠 ${b(far)}、NiKo 遠 ${b(nk)}`); }
{ const m = mk('nailong', 50); m.run(280, { primary: true, yaw: 1, mx: 1 }); ok('35 發打完自動換彈', m.has('reload').length === 1 && m.has('spray').length >= D.ak.mag, m.has('spray').length); }
// 滑步
const slide = (it, n = 21) => { const m = mk('nailong', 40); m.run(1, { shiftPressed: true, ...it }); m.run(n, it); return m; };
{ const l = slide({ mx: 1 }), f = slide({ my: 1 }), o = slide({}), b = slide({ my: -1 }), dl = Math.abs(l.a.pos.x), df = f.a.pos.z; ok('滑步距離：左右比前後遠', dl > df + 0.3 && df > 3 && dl < 7, `左右 ${dl.toFixed(2)}、前 ${df.toFixed(2)}`); ok('沒按方向就往前、按後就往後', o.a.pos.z > 3 && b.a.pos.z < -3); ok('滑步只發生一次並進入冷卻', l.has('slide').length === 1 && l.a.cd.secondary > 2); }
{ const m = mk('nailong', 8); let n = 0, low = 9; m.run(1, { ...at(m), shiftPressed: true, mx: 1, primary: true }); for (let i = 0; i < 20; i++) { const c = m.has('spray').length; m.run(1, { ...at(m), mx: 1, primary: true }); if (m.a.state === 'slide') { n += m.has('spray').length - c; low = Math.min(low, m.eyePos(m.a).y); } } ok('滑步中不中斷射擊並能命中', n >= 3 && m.has('hurt').length >= 3, `${n} 發`); ok('滑步視線壓低，結束後回復', low < D.eye - D.slide.duck * 0.95 && Math.abs(m.eyePos(m.a).y - D.eye) < 0.02, low.toFixed(2)); }
{ const m = mk('nailong', 8); m.a.ammo = 5; m.run(1, { rPressed: true }); m.run(1, { shiftPressed: true, mx: 1 }); m.run(30, { mx: 1 }); ok('滑步不打斷換彈', m.a.reload > 0 && m.a.reload < D.ak.reload - 0.4); }
{ const s = mk('kangshen', 12), t = mk('kangshen', 12); for (const [m, sl] of [[s, false], [t, true]]) { m.run(48, {}, { primary: true, pitch: Math.atan2(1.62 - 1.66, 12) }); if (sl) m.run(1, { shiftPressed: true, mx: 1 }); m.run(sl ? 6 : 7, sl ? { mx: 1 } : {}, { primary: true, pitch: -0.003 }); m.run(1, {}, { primaryReleased: true, pitch: -0.003 }); } ok('滑步能閃開已瞄準頭部的大狙', s.a.hp < 100 && t.a.hp === 100, `${s.a.hp} / ${t.a.hp}`); }
// 瞬閃
const pop = (d, foeYaw, extra = []) => { const m = mk('niko', d, extra); m.run(1, { ePressed: true, pitch: 0 }, { yaw: foeYaw }); m.run(50, { pitch: 0 }, { yaw: foeYaw }); return m; };
{ const r = [5, 8, 12, 16].map(d => pop(d, Math.PI).b.blindMax); ok('正面被閃 1.6～2.0 秒', r.every(t => t >= 1.6 && t <= 2.01), r.map(t => t.toFixed(2)).join(' ')); const m = pop(9, Math.PI); ok('正面被閃會短暫減速', m.b.slow > 0 && m.has('blinded').some(e => e.f === 1)); ok('自己不會被閃', m.a.blind === 0); ok('引爆後進入狂熱約 3 秒', m.a.frenzy > 2 && m.has('frenzy').length === 1); m.run(200); ok('狂熱會結束', m.a.frenzy === 0); }
{ const m = pop(10, 0); ok('背對時效果大減、不減速', m.b.blindMax * (m.has('blinded').some(e => e.f === 1) ? 1 : 0) < 0.5 && m.b.slow === 0, m.has('blinded')[0]?.time.toFixed(2)); }
{ const m = pop(9, Math.PI, [{ kind: 'wall', x: 0, y: 1.5, z: 8, sx: 8, sy: 3, sz: 0.6 }]); ok('躲在厚牆後不會被閃', !m.has('blinded').length && m.b.slow === 0 && m.has('flashbang').length === 1); }
{ const m = mk('niko', 9); const v = () => Math.hypot(m.a.vel.x, m.a.vel.z); m.run(30, { mx: 1 }); const v0 = v(); m.a.frenzy = 3; const sp0 = spreadOf(m.a); m.run(30, { mx: -1 }); ok('狂熱：微幅加速、槍口更穩', v() > v0 * 1.05 && v() < v0 * 1.2, `${v0.toFixed(1)} → ${v().toFixed(1)}`); m.a.frenzy = 0; ok('狂熱散布較小', sp0 < spreadOf(m.a)); }
// 掩體與木門
{ const L = read('layout-shinjuku.json'), cov = { ...L.boxes.find(b => b.brk >= 0), x: 0, y: 0.8, z: 4, sx: 2, sy: 1.6, sz: 1 }, m = mk('nailong', 9, [cov]); m.run(170, { primary: true, pitch: -0.12 }); ok('連射能打碎新宿掩體', m.has('break').length === 1, `${m.has('spray').length} 發內`); }
// 線上
{ const m = mk('niko', 8); m.run(30, i => ({ ...at(m), primary: true, mx: 1, shiftPressed: i === 2, ePressed: i === 1 })); const s = JSON.parse(JSON.stringify(packState(m, 1000))); ok('線上快照通過驗證', validState(s, m)); const q = mk('niko', 8), r = createReplica(q, 1); r.push(s, 1000); r.apply(1200, 0.1); ok('客方還原狀態與彈藥', q.a.ammo === m.a.ammo && q.a.weapon === 'ak' && Math.abs(q.a.frenzy - m.a.frenzy) < 0.01 && q.a.state === m.a.state, q.a.state);
  const seen = new Set(readEvents(JSON.parse(JSON.stringify(packEvents(m.ev))), 2).map(e => e.type)); ok('線上事件會同步', ['spray', 'slide', 'windup'].every(t => seen.has(t)), [...seen].join()); }
console.log(bad ? `有 ${bad} 項失敗` : '全部通過'); process.exitCode = bad ? 1 : 0;
