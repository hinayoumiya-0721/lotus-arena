// 測試用：預覽視窗的背景分頁不會更新畫面，改用計時器推進遊戲，並用 window.__in 模擬輸入（見 HANDOFF.md 線上測試）
(() => {
  const g = window.g = window.__game, z = { moveX: 0, moveY: 0, lookX: 0, lookY: 0 }; window.__in = {}; window.errs = [];
  addEventListener('error', e => errs.push(e.message)); addEventListener('unhandledrejection', e => errs.push('rej ' + e.reason));
  g.G.manual = true; g.input.poll = () => { const o = { ...z, ...window.__in }; for (const k in window.__in) if (/Pressed|Released|slot/.test(k)) delete window.__in[k]; return o; };
  let last = performance.now(); setInterval(() => { const n = performance.now(); g.frame(Math.min(0.1, (n - last) / 1000)); last = n; }, 16);
  window.W = ms => new Promise(r => setTimeout(r, ms));
  window.mode = m => document.querySelector(`.modes [data-mode=${m}] input`).click(); window.char = c => document.querySelector(`.roster [data-char=${c}] input`).click();
  window.until = async (f, ms = 9000) => { const t = performance.now(); while (!f() && performance.now() - t < ms) await W(50); return !!f(); };
})();
