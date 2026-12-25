// Cloudflare Worker：發給遊戲短效的中繼（TURN）通行碼。金鑰只放在 Worker 的 Secrets，不會出現在遊戲或這個檔案裡
// 需要四個 Secret：
//   TURN_KEY_ID、TURN_KEY_API_TOKEN   中繼金鑰
//   CF_ACCOUNT_ID、CF_USAGE_TOKEN     查用量用；權杖只需要「Account Analytics：Read」
// 免費額度每月 1,000 GB。最近 31 天用到 LIMIT_GB 就不再發通行碼，查不到用量時也不發，避免產生費用；遊戲會自動改成只試直接連線
const ALLOW = ['https://hinayoumiya-0721.github.io'];      // 只有這些網站可以拿；自己架站的話改成你的網址
const TTL = 4 * 3600, PER_MIN = 20, seen = new Map();
const LIMIT_GB = 800, FRESH = 5 * 60e3, STALE = 60 * 60e3;      // 用量每 5 分鐘查一次；一時查不到時，1 小時內的舊數字還能用
let used = null, usedAt = 0;

// 整個帳號最近 31 天的中繼流量（GB）；計費只算 Cloudflare 送出去的部分
async function usage(env) {
  const now = Date.now(), day = t => new Date(t).toISOString().slice(0, 10);
  if (used !== null && now - usedAt < FRESH) return used;
  try {
    const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST', headers: { Authorization: `Bearer ${env.CF_USAGE_TOKEN}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(3000),
      body: JSON.stringify({ query: 'query($a: string!, $from: Date!, $to: Date!) { viewer { accounts(filter: { accountTag: $a }) { callsTurnUsageAdaptiveGroups(limit: 1, filter: { date_geq: $from, date_leq: $to }) { sum { egressBytes } } } } }', variables: { a: env.CF_ACCOUNT_ID, from: day(now - 30 * 864e5), to: day(now) } }),
    });
    const o = await r.json(), rows = o.data?.viewer?.accounts?.[0]?.callsTurnUsageAdaptiveGroups;
    if (!r.ok || o.errors?.length || !Array.isArray(rows)) throw new Error(o.errors?.[0]?.message || `status ${r.status}`);
    const bytes = rows.length ? rows[0].sum?.egressBytes : 0; if (!Number.isFinite(bytes)) throw new Error('bad usage');
    used = bytes / 1e9; usedAt = now; return used;
  } catch (e) {
    console.error('查不到用量', e.message);      // 只會出現在 Cloudflare 後台的記錄
    return used !== null && now - usedAt < STALE ? used : null;
  }
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '', ok = ALLOW.includes(origin);
    const head = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin', ...(ok ? { 'Access-Control-Allow-Origin': origin } : {}) };
    const say = (status, o) => new Response(JSON.stringify(o), { status, headers: head });
    if (!ok) return say(403, { error: 'origin' });
    if (req.method !== 'GET') return say(405, { error: 'method' });
    // 同一個 IP 每分鐘的次數上限（每個機房各自計算，只擋得住單純的狂刷）
    const now = Date.now(), ip = req.headers.get('CF-Connecting-IP') || '?', hits = (seen.get(ip) || []).filter(t => now - t < 60000);
    if (hits.length >= PER_MIN) return say(429, { error: 'busy' });
    hits.push(now); seen.set(ip, hits); if (seen.size > 5000) seen.clear();
    const gb = await usage(env);
    if (gb === null) return say(503, { error: 'usage' });
    if (gb >= LIMIT_GB) return say(503, { error: 'quota' });
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
        method: 'POST', headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: TTL }),
      });
      if (!r.ok) return say(502, { error: 'upstream', status: r.status });
      return say(200, { iceServers: (await r.json()).iceServers });
    } catch { return say(502, { error: 'upstream' }); }
  },
};
