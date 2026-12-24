// 介面小工具與本機儲存

// ───────────────────────── 小工具 ─────────────────────────
export const clamp01 = (v) => (v > 0 ? (v < 1 ? v : 1) : 0); // NaN 會變 0
export const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// 自選音檔存在 IndexedDB；任何一步失敗都只是不保存
export const idb = (mode, fn) => new Promise((ok, no) => {
  const r = indexedDB.open('lotus-duel', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onerror = r.onblocked = () => no(r.error);
  r.onsuccess = () => {
    const db = r.result, tx = db.transaction('kv', mode);
    let q;
    tx.oncomplete = () => { db.close(); ok(q.result); };
    tx.onerror = tx.onabort = () => { db.close(); no(tx.error); };
    try { q = fn(tx.objectStore('kv')); } catch (err) { no(err); tx.abort(); }
  };
});
