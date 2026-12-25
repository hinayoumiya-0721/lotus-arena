// 奶蛙的特效：滾石（實體石頭，會依移動距離轉動）、滾石碎裂、大地震擊的石環、加速時的腳邊塵土
import * as THREE from 'three';

export function frogFX({ addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, poly, rnd, clamp, qn, floorAt, puff, chips }) {
  const TAU = Math.PI * 2, UP = { x: 0, y: 1, z: 0 }, gold = new THREE.Color(0xffc21f), moss = new THREE.Color(0xb9854a);
  // 表面高低不平的石頭：同一個位置的頂點要用同一個偏移，面才不會裂開
  const geo = new THREE.IcosahedronGeometry(1, 2), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * 5.1 + y * 3.7) * 0.06 + Math.sin(y * 7.3 - z * 4.1) * 0.05 + Math.sin(z * 9.7 + x * 2.3) * 0.03;
    p.setXYZ(i, x * (1 + n), y * (1 + n), z * (1 + n));
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ name: 'fx-frog-rock', color: 0x8d8577, roughness: 0.95, flatShading: true, emissive: 0x3a2a08, emissiveIntensity: 0.5 });
  disposables.push(mat);
  const rocks = Array.from({ length: 4 }, () => { const m = addMesh(geo, mat, 0, 'fx-frog-rock'); m.matrixAutoUpdate = true; m.castShadow = true; m.visible = false; return { m, used: false, on: false, roll: 0, x: 0, z: 0 }; });

  return {
    makeRock() {
      const s = rocks.find(q => !q.used); if (!s) return { set() {} };
      s.used = true;
      return { set(on, pos, vel, r = 0.42) {
        if (!on || !pos) { s.on = s.m.visible = false; return; }
        if (!s.on) { s.on = s.m.visible = true; s.x = pos.x; s.z = pos.z; s.roll = rnd(TAU); s.m.scale.setScalar(r); s.m.rotation.order = 'YXZ'; }
        const go = Math.hypot(pos.x - s.x, pos.z - s.z); s.x = pos.x; s.z = pos.z; s.roll += go / r;
        s.m.position.set(pos.x, pos.y, pos.z); s.m.rotation.set(s.roll, Math.atan2(vel.x, vel.z), 0);
        if (go > 0.01) puff(pos.x + rnd(-0.2, 0.2), pos.y - r * 0.7, pos.z + rnd(-0.2, 0.2), -vel.x * 0.08, rnd(0.4, 1.1), -vel.z * 0.08, 0.22, rnd(0.6, 0.9), rnd(0.3, 0.5), PAL.dust, 0.7);
      } };
    },
    rockBreak(pos) {
      const { x, y, z } = pos, fl = floorAt(x, y, z);
      begin(T.STAR4, BILLBOARD, gold, 0.8); at(x, y, z); E.s0 = 0.3; E.s1 = 1.3; E.life = 0.14; E.rot = rnd(TAU); E.add = 0.6; emit();
      for (let i = 0, n = qn(16); i < n; i++) { const a = rnd(TAU), v = rnd(1.5, 5); chips.spawn(x, y, z, Math.cos(a) * v, rnd(1.5, 5), Math.sin(a) * v, rnd(0.06, 0.18), rnd(0.7, 1.2), 0, fl, 0, i % 3 ? PAL.stone : PAL.stoneDark, rnd(0.8, 1.15)); }
      for (let i = 0; i < 6; i++) { const a = rnd(TAU); puff(x, y, z, Math.cos(a) * 1.8, rnd(0.5, 1.6), Math.sin(a) * 1.8, 0.3, rnd(0.8, 1.3), rnd(0.4, 0.7), PAL.dust, 0.85); }
    },
    // 大地震擊：石環往外推，邊緣跳起石柱般的碎石
    frogPound(pos, radius) {
      const { x, y, z } = pos;
      for (let i = 0; i < 2; i++) poly(x, y + 0.08, z, UP, 0.5, radius * (1 - i * 0.18), 0.34, i ? moss : gold, { sides: 14, px: 5 - i * 1.5, delay: i * 0.05, film: 0.3 });
      for (let i = 0, n = qn(22); i < n; i++) {
        const a = (i / n) * TAU + rnd(0.2), d = radius * rnd(0.55, 0.95), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, f = floorAt(px, y, pz);
        if (f < y - 2) continue;
        chips.spawn(px, f + 0.05, pz, Math.cos(a) * 0.8, rnd(2.5, 5), Math.sin(a) * 0.8, rnd(0.1, 0.26), rnd(0.7, 1.2), 0.1, f, 0, i % 3 ? PAL.stone : PAL.stoneDark, rnd(0.8, 1.15));
      }
    },
    hasteDust(pos) { puff(pos.x + rnd(-0.3, 0.3), pos.y + 0.1, pos.z + rnd(-0.3, 0.3), 0, rnd(0.4, 1), 0, 0.2, rnd(0.5, 0.8), rnd(0.25, 0.45), gold, 0.45); },
  };
}
