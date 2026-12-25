// 讀取玩家意見：node tools/feedback.mjs [--days=1]　輸出 JSON。金鑰放在使用者資料夾，不在專案裡
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { FEEDBACK_URL } from '../src/feedback.js';

const file = path.join(homedir(), '.lotus-feedback-key'), days = +(process.argv.find(a => a.startsWith('--days='))?.slice(7) ?? 1);
let key; try { key = readFileSync(file, 'utf8').replace(/^\ufeff/, '').trim(); } catch { console.error(`找不到金鑰檔 ${file}`); process.exit(1); }
const since = new Date(Date.now() - days * 864e5).toISOString(), items = []; let cursor = null;
do {
  const r = await fetch(FEEDBACK_URL + (cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''), { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) { console.error(r.status === 401 ? '金鑰不對' : `讀取失敗（${r.status}）`); process.exit(1); }
  const o = await r.json(); items.push(...o.items.filter(q => q.at >= since)); cursor = o.cursor;
} while (cursor);
console.log(JSON.stringify({ since, count: items.length, items }, null, 1));
