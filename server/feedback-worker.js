// Cloudflare Worker：收玩家在遊戲裡寫的意見，存進 KV。遊戲只能寫入；讀取要有金鑰
// 設定：KV 綁定 FEEDBACK；Secret READ_KEY（讀取用金鑰，至少 24 字）
// 不存 IP、不存姓名；每則 180 天後自動刪除。每天最多收 PER_DAY 則，避免有人灌爆免費額度
const ALLOW = ['https://hinayoumiya-0721.github.io'];      // 只收這些網站送來的；自己架站的話改成你的網址
const KINDS = ['bug', 'balance', 'idea', 'other'], MIN = 5, MAX = 1000, MAX_BODY = 8000;
const PER_MIN = 3, PER_DAY = 200, KEEP = 180 * 86400, PAGE = 100, seen = new Map();

const clean = s => String(s).replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
const tag = v => (typeof v === 'string' && /^[a-z0-9_-]{1,24}$/i.test(v) ? v : '');
const digest = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
async function allowed(req, env) {      // 先雜湊再逐位元比對，花的時間和猜對幾個字無關
  if (!env.READ_KEY || env.READ_KEY.length < 24) return false;
  const [a, b] = await Promise.all([digest(req.headers.get('Authorization') || ''), digest(`Bearer ${env.READ_KEY}`)]);
  let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '', ok = ALLOW.includes(origin);
    const head = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Origin', ...(ok ? { 'Access-Control-Allow-Origin': origin } : {}) };
    const say = (status, o) => new Response(JSON.stringify(o), { status, headers: head });

    // 遊戲打開回饋視窗時問一聲：設定都好了才開放匿名送出
    if (req.method === 'GET' && new URL(req.url).searchParams.has('ping')) return ok ? say(200, { ok: !!(env.FEEDBACK && env.READ_KEY) }) : say(403, { error: 'origin' });

    // 讀取：GET /?cursor=…，一頁 100 則，舊的在前
    if (req.method === 'GET') {
      if (!await allowed(req, env)) return say(401, { error: 'key' });
      try {
        const cursor = new URL(req.url).searchParams.get('cursor') || undefined, l = await env.FEEDBACK.list({ prefix: 'f:', limit: PAGE, cursor });
        const items = await Promise.all(l.keys.map(async k => ({ id: k.name, ...await env.FEEDBACK.get(k.name, 'json') })));
        return say(200, { items, cursor: l.list_complete ? null : l.cursor });
      } catch (e) { console.error('讀取失敗', e.message); return say(503, { error: 'store' }); }
    }

    if (req.method !== 'POST') return say(405, { error: 'method' });
    if (!ok) return say(403, { error: 'origin' });
    const now = Date.now(), ip = req.headers.get('CF-Connecting-IP') || '?', hits = (seen.get(ip) || []).filter(t => now - t < 60000);
    if (hits.length >= PER_MIN) return say(429, { error: 'busy' });
    if (+(req.headers.get('Content-Length') || 0) > MAX_BODY) return say(413, { error: 'long' });
    let o; try { const s = await req.text(); if (s.length > MAX_BODY) return say(413, { error: 'long' }); o = JSON.parse(s); } catch { return say(400, { error: 'json' }); }
    const text = typeof o?.text === 'string' ? clean(o.text) : '', n = [...text].length;
    if (!KINDS.includes(o?.kind) || n < MIN) return say(400, { error: 'text' });
    if (n > MAX) return say(413, { error: 'long' });
    hits.push(now); if (seen.size > 5000) seen.clear(); seen.set(ip, hits);      // IP 只留在記憶體裡算次數，不寫進 KV
    const at = new Date(now).toISOString(), day = `n:${at.slice(0, 10)}`;
    try {
      const count = +(await env.FEEDBACK.get(day)) || 0; if (count >= PER_DAY) return say(429, { error: 'full' });
      await env.FEEDBACK.put(`f:${at}:${crypto.randomUUID().slice(0, 8)}`, JSON.stringify({ at, kind: o.kind, text, char: tag(o.char), map: tag(o.map), mode: tag(o.mode), touch: o.touch === true }), { expirationTtl: KEEP });
      await env.FEEDBACK.put(day, String(count + 1), { expirationTtl: 2 * 86400 }).catch(() => {});      // 計數失敗不影響已收到的意見
      return say(201, { ok: true });
    } catch (e) { console.error('寫入失敗', e.message); return say(503, { error: 'store' }); }
  },
};
