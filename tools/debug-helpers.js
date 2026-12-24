// 測試用：在 dev.html#debug 的主控台貼上（或用 fetch + eval 載入），可逐格操作與繞著角色看
(() => {
  const g = window.__game; g.G.manual = true;
  g.input.poll = () => Object.assign({ moveX: 0, moveY: 0, lookX: 0, lookY: 0 }, window.__in);
  window.g = g;
  window.start = (c, v, ai) => { g.startMatch(c, 'normal'); g.G.view = v; g.G.phaseT = 9; g.frame(1e-4); if (!ai) g.G.brains = []; };
  window.st = (n, i) => { for (let k = 0; k < n; k++) { window.__in = { ...(i || {}) }; if (k) for (const q in window.__in) if (/Pressed|Released/.test(q)) window.__in[q] = 0; g.frame(1 / 60); } };
  // 從四個方向看角色 i，拼成一張圖：sheet([[標籤, 動作函式], ...])
  window.sheet = (rows, who = 0, angles = [0.5, 2.6], r = 3.6) => {
    document.getElementById('sheet')?.remove();
    const W = 256, H = 300, cv = document.createElement('canvas'), cols = Math.min(rows.length, 5), cam = new g.THREE.PerspectiveCamera(42, W / H, 0.05, 900);
    cv.id = 'sheet'; cv.width = W * cols; cv.height = H * angles.length * Math.ceil(rows.length / 5); cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;background:#222;z-index:99999';
    const x = cv.getContext('2d'), size = g.renderer.getSize(new g.THREE.Vector2());
    rows.forEach(([name, fn], n) => {
      fn(); const p = g.match.fighters[who], a = g.actors[who], hid = a.fp, vis = a.root.visible; a.setFirstPerson(false); a.root.visible = true;
      const yaw = a.root.rotation.y, q = a.root.position;
      angles.forEach((an, k) => {
        cam.position.set(q.x + Math.sin(yaw + an) * r, q.y + 1.5, q.z + Math.cos(yaw + an) * r); cam.lookAt(q.x, q.y + 0.95, q.z);
        g.renderer.setSize(W, H, false); g.renderer.clear(); g.renderer.render(g.stage.scene, cam);
        const X = (n % 5) * W, Y = (Math.floor(n / 5) * angles.length + k) * H; x.drawImage(g.renderer.domElement, X, Y, W, H);
        if (!k) { x.fillStyle = '#fff'; x.font = '18px sans-serif'; x.fillText(name, X + 8, Y + 22); }
      });
      a.setFirstPerson(hid); a.root.visible = vis;
    });
    g.renderer.setSize(size.x, size.y, false); document.body.appendChild(cv);
  };
})();
// 從多個攝影機位置拼圖：views([[[x,y,z],[看向 x,y,z]], ...])，回傳每個視角的繪製次數與三角形數
window.views = vs => {
  document.getElementById('sheet')?.remove(); const g = window.g, W = 640, H = 360, cv = document.createElement('canvas');
  cv.id = 'sheet'; cv.width = W * 2; cv.height = H * Math.ceil(vs.length / 2); cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;background:#222;z-index:99999';
  const x = cv.getContext('2d'), c = new g.THREE.PerspectiveCamera(65, W / H, .05, 900), s = g.renderer.getSize(new g.THREE.Vector2()); g.renderer.setSize(W, H, false);
  const info = vs.map((v, i) => { c.position.set(...v[0]); c.lookAt(...v[1]); g.stage.update(0, g.match.world, c); g.renderer.clear(); g.renderer.render(g.stage.scene, c); const r = [g.renderer.info.render.calls, g.renderer.info.render.triangles]; x.drawImage(g.renderer.domElement, (i % 2) * W, (i >> 1) * H, W, H); return r; });
  g.renderer.setSize(s.x, s.y, false); document.body.appendChild(cv); return info;
};
// 自動打一場：playMatch('kangshen', 'fp')，玩家由簡單腳本操作、對手用真正的 AI；回傳結果並檢查骨頭是否異常
window.playMatch = (c, v, maxS = 150) => {
  start(c, v, true); const g = window.g, m = g.match, nl = c === 'nailong', log = { shots: 0, hits: 0, bad: 0, maxTwist: 0 }; let k = 0, hold = 0, lastHp = [m.fighters[0].hp, m.fighters[1].hp];
  const q = new g.THREE.Quaternion();
  while (!m.over && k < maxS * 60) {
    const me = m.fighters[0], fo = m.fighters[1], dx = fo.pos.x - me.pos.x, dz = fo.pos.z - me.pos.z, d = Math.hypot(dx, dz), i = {};
    g.G.yaw = Math.atan2(dx, dz); g.G.pitch = Math.atan2(fo.pos.y + 1 - me.pos.y - 1.55, d);
    i.moveY = nl ? 1 : d < 8 ? -0.6 : 0; i.moveX = Math.sin(k / 70);
    if (nl) { if (d < 7 && k % 40 === 0) i.primaryPressed = 1; if (d < 4 && k % 90 === 20) i.secondaryPressed = 1; }
    else { hold = (hold + 1) % 90; if (hold === 1) i.primaryPressed = 1; if (hold >= 1 && hold < 60) i.primary = 1; if (hold === 60) { i.primaryReleased = 1; log.shots++; } if (d < 5 && k % 60 === 0) i.shiftPressed = 1; if (k % 500 === 80) i.ePressed = 1; }
    if (k % 200 === 0) i.jump = 1;
    window.__in = i; g.frame(1 / 60); k++;
    for (const a of g.actors) for (const n of ['spine', 'chest']) { const b = a.bones[n]; const w = 2 * Math.acos(Math.min(1, Math.abs(b.quaternion.w))) * 57.3; if (!(w < 75)) log.bad++; else log.maxTwist = Math.max(log.maxTwist, w); }
  }
  log.time = +(k / 60).toFixed(1); log.hp = m.fighters.map(f => Math.round(f.hp)); log.winner = m.over ? m.fighters[m.winner].id : null; log.reason = m.reason; window.__in = {};
  return log;
};
// 量測角色在目前姿勢下，各部位頂點在「角色朝向」座標的範圍：[左右, 高度, 前後] 的 3%～97%
window.partBounds = i => {
  const a = g.actors[i], f = g.match.fighters[i], T = g.THREE, v = new T.Vector3(), out = {};
  const part = n => /head|neck|eye/.test(n) ? 'head' : /thigh|shin|foot/.test(n) ? 'legs' : /arm|hand|finger|thumb|weapon|muzzle|clav/.test(n) ? 'arms' : 'body';
  const s = Math.sin(f.yaw), c = Math.cos(f.yaw); a.root.updateMatrixWorld(true);
  for (const m of a.meshes) { if (/Gun|Pistol/.test(m.userData.part)) continue; const p = m.geometry.attributes.position, si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight; m.skeleton.update();
    for (let k = 0; k < p.count; k += 3) { let b = 0, w = -1; for (let j = 0; j < 4; j++) { const q = sw.getComponent(k, j); if (q > w) { w = q; b = si.getComponent(k, j); } }
      v.fromBufferAttribute(p, k); m.applyBoneTransform(k, v); v.applyMatrix4(m.matrixWorld); const x = v.x - f.pos.x, y = v.y - f.pos.y, z = v.z - f.pos.z; (out[part(m.skeleton.bones[b].name)] ??= [[], [], []]).forEach((l, j) => l.push(j === 0 ? -x * c + z * s : j === 1 ? y : x * s + z * c)); } }
  const r = {}; for (const k in out) r[k] = out[k].map(l => { l.sort((p, q) => p - q); return [l[Math.floor(l.length * .03)], l[Math.floor(l.length * .97)]].map(n => +n.toFixed(2)).join('~'); }).join(' | '); return r;
};
