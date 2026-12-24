// Cloudflare Worker：發給遊戲短效的中繼（TURN）通行碼。金鑰只放在 Worker 的 Secrets，不會出現在遊戲或這個檔案裡
// 需要兩個 Secret：TURN_KEY_ID、TURN_KEY_API_TOKEN
const ALLOW = ['https://hinayoumiya-0721.github.io'];      // 只有這些網站可以拿；自己架站的話改成你的網址
const TTL = 4 * 3600, PER_MIN = 20, seen = new Map();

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
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
        method: 'POST', headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: TTL }),
      });
      if (!r.ok) return say(502, { error: 'upstream', status: r.status });
      return say(200, { iceServers: (await r.json()).iceServers });
    } catch { return say(502, { error: 'upstream' }); }
  },
};
