// 意見收件程式的自動驗收（用假的 KV，不會連網）
import assert from 'node:assert/strict';
import worker from '../server/feedback-worker.js';
import * as F from '../src/feedback.js';
const SITE = 'https://hinayoumiya-0721.github.io', KEY = 'k'.repeat(32);
let n = 0, ipN = 0;
const test = async (name, fn) => { try { await fn(); n++; console.log('  PASS  ' + name); } catch (e) { process.exitCode = 1; console.log('  FAIL  ' + name + '　' + e.message); } };
const store = () => { const m = new Map(), opts = new Map(); return { m, opts, get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v, o) => { m.set(k, v); opts.set(k, o); }, list: async ({ prefix, limit, cursor }) => { const a = [...m.keys()].filter(k => k.startsWith(prefix)).sort(), i = +(cursor || 0); return { keys: a.slice(i, i + limit).map(name => ({ name })), list_complete: i + limit >= a.length, cursor: String(i + limit) }; } }; };
const env = () => ({ FEEDBACK: store(), READ_KEY: KEY });
const post = (e, body, h = {}) => worker.fetch(new Request('https://w/', { method: 'POST', headers: { Origin: SITE, 'CF-Connecting-IP': `9.9.9.${ipN++}`, ...h }, body: typeof body === 'string' ? body : JSON.stringify(body) }), e);
const read = (e, key = KEY, q = '') => worker.fetch(new Request('https://w/' + q, { headers: key === null ? {} : { Authorization: `Bearer ${key}` } }), e);
const good = { kind: 'bug', text: '康神的大狙會卡住', char: 'kangshen', map: 'lotus', mode: 'duel', touch: false };

await test('收下意見、讀得回來，且不含 IP', async () => { const e = env(), r = await post(e, good); assert.equal(r.status, 201); assert.equal(r.headers.get('Access-Control-Allow-Origin'), SITE); const o = await (await read(e)).json(); assert.equal(o.items[0].text, good.text); assert.equal(o.items[0].char, 'kangshen'); assert.ok(![...e.FEEDBACK.m].join().includes('9.9.9.')); assert.ok(e.FEEDBACK.opts.get(o.items[0].id).expirationTtl > 0); });
await test('沒有金鑰、金鑰錯誤、金鑰沒設定或太短都讀不到', async () => { const e = env(); for (const k of [null, '', 'x', KEY + 'x']) assert.equal((await read(e, k)).status, 401); assert.equal((await read({ ...e, READ_KEY: undefined }, 'undefined')).status, 401); assert.equal((await read({ ...e, READ_KEY: 'short' }, 'short')).status, 401); });
await test('其他網站、其他方法、壞內容、太短、太長都拒收', async () => {
  const e = env(); assert.equal((await post(e, good, { Origin: 'https://evil.example' })).status, 403); assert.equal((await worker.fetch(new Request('https://w/', { method: 'DELETE' }), e)).status, 405);
  for (const b of ['{', 'null', '[]', { ...good, kind: 'x' }, { ...good, text: 5 }, { ...good, text: '  嗨  ' }]) assert.equal((await post(e, b)).status, 400); assert.equal((await post(e, { ...good, text: '字'.repeat(1001) })).status, 413); assert.equal((await post(e, 'a'.repeat(9000))).status, 413); assert.equal(e.FEEDBACK.m.size, 0);
});
await test('控制字元清掉、附帶欄位只收代號', async () => { const e = env(); await post(e, { ...good, text: '前\u202e\u0000後面\n還有字', char: '<b>x', extra: 1 }); const q = (await (await read(e)).json()).items[0]; assert.equal(q.text, '前  後面\n還有字'); assert.equal(q.char, ''); assert.ok(!('extra' in q)); });
await test('同一人每分鐘 3 則、全部每天 200 則', async () => { const e = env(), h = { 'CF-Connecting-IP': '1.1.1.1' }; for (let i = 0; i < 3; i++) assert.equal((await post(e, good, h)).status, 201); assert.equal((await post(e, good, h)).status, 429); await e.FEEDBACK.put(`n:${new Date().toISOString().slice(0, 10)}`, '200'); assert.equal((await (await post(e, good)).json()).error, 'full'); });
await test('超過一頁可以接著讀', async () => { const e = env(); for (let i = 0; i < 130; i++) await e.FEEDBACK.put(`f:${i}`, '{}'); const a = await (await read(e)).json(), b = await (await read(e, KEY, `?cursor=${a.cursor}`)).json(); assert.equal(a.items.length + b.items.length, 130); assert.equal(b.cursor, null); });
await test('存取失敗回報錯誤，不假裝成功', async () => { const e = env(); e.FEEDBACK.put = async () => { throw Error('x'); }; const l = console.error; console.error = () => {}; assert.equal((await post(e, good)).status, 503); console.error = l; });
await test('開放詢問：設定齊全才開放，其他網站問不到', async () => {
  const e = env(), ping = (v, o = SITE) => worker.fetch(new Request('https://w/?ping', { headers: { Origin: o } }), v);
  assert.equal((await (await ping(e)).json()).ok, true); assert.equal((await (await ping({})).json()).ok, false); assert.equal((await ping(e, 'https://evil.example')).status, 403);
});
await test('GitHub 網址：內容正確、特殊字元不會跑掉、最長也不超過 8000 字元', () => {
  const o = { ...good, text: 'A&B #1\n第二行？' }, u = new URL(F.issueUrl(o)); assert.equal(u.origin + u.pathname, F.ISSUE_URL); assert.ok(u.searchParams.get('body').startsWith(o.text)); assert.ok(u.searchParams.get('title').startsWith('[遇到錯誤] A&B #1 第二行'));
  assert.ok(F.issueUrl({ ...o, text: '😀'.repeat(F.MAX_ISSUE), char: 'defense_dragon', map: 'emerald_rift' }).length < 8000);
});
await test('遊戲端的類型與上限和收件程式一致', async () => { const e = env(); for (const [k] of F.KINDS) assert.equal((await post(e, { ...good, kind: k, text: '字'.repeat(F.MAX) })).status, 201); assert.equal((await post(e, { ...good, text: '字'.repeat(F.MIN) })).status, 201); });
console.log(`\n${n} 項通過`);
