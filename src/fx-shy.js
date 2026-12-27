// TheShy 的特效：青白靈魂長矛、暗裔利刃的甜區提示與重砸、天神下凡的赤紅光柱與腳下戰痕、進攻吸血
import * as THREE from 'three';

const C_SPEAR = 0x7df0ff, C_BLOOD = 0xff2a3c, C_EMBER = 0xff8a4a;
const VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
// uMode 0：地上的扇形甜區（uIn 為內緣比例、uCos 為半角餘弦）；1：腳下的戰痕氣場
const FRAG = /* glsl */`
  uniform vec3 uA, uB; uniform float uLevel, uT, uIn, uCos, uProg, uMode;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0; float r = length(p), g = atan(p.y, p.x), a; vec3 c;
    if (r > 1.0) discard;
    if (uMode < 0.5) {
      float side = smoothstep(uCos, uCos + 0.05, -p.y / max(r, 0.001)), band = smoothstep(uIn - 0.02, uIn + 0.03, r);
      float rim = smoothstep(0.05, 0.01, abs(r - 0.97)) + smoothstep(0.035, 0.008, abs(r - uIn)) * 0.7;
      float sweep = smoothstep(0.16, 0.0, abs(r - mix(0.1, 1.0, uProg)));
      a = side * (band * (0.10 + 0.20 * uProg) + rim * 0.9 + sweep * 0.35) * uLevel; c = mix(uA, uB, clamp(rim * 0.6 + sweep * 0.5, 0.0, 1.0));
    } else {
      float claw = pow(0.5 + 0.5 * cos(g * 7.0 + sin(r * 9.0 - uT * 3.0) * 1.1), 6.0) * smoothstep(1.0, 0.45, r) * smoothstep(0.15, 0.4, r), ring = smoothstep(0.05, 0.01, abs(r - 0.9 - 0.03 * sin(uT * 7.0)));
      a = (claw * 0.9 + ring * 0.6 + smoothstep(1.0, 0.0, r) * 0.14) * uLevel; c = mix(uA, uB, claw * 0.7);
    }
    if (a < 0.015) discard;
    gl_FragColor = vec4(c * a, a * 0.6);
  }
`;

export function shyFX({ shader, addMesh, disposables, begin, at, E, emit, T, BILLBOARD, PAL, spark, puff, chips, poly, rnd, clamp, qn, floorAt }) {
  const TAU = Math.PI * 2, UP = { x: 0, y: 1, z: 0 };
  const own = o => { disposables.push(o); return o; };
  const col = { spear: new THREE.Color(C_SPEAR), blood: new THREE.Color(C_BLOOD), ember: new THREE.Color(C_EMBER) };
  // 長矛：細長菱形矛身加寬矛頭，尖端朝 +Z
  const spearGeo = own(new THREE.LatheGeometry([[0, -0.95], [0.018, -0.85], [0.02, 0.35], [0.075, 0.42], [0.045, 0.62], [0, 0.95]].map(([x, y]) => new THREE.Vector2(x, y)), 6)); spearGeo.rotateX(Math.PI / 2);
  const spearMat = own(new THREE.MeshBasicMaterial({ name: 'fx-shy-spear', color: 0xd4fbff, toneMapped: false }));
  const spears = Array.from({ length: 12 }, () => { const m = addMesh(spearGeo, spearMat, 0, 'fx-shy-spear'); m.matrixAutoUpdate = true; m.visible = false; return { m, used: false }; });
  const disc = own(new THREE.PlaneGeometry(2, 2)); disc.rotateX(-Math.PI / 2);
  const marks = Array.from({ length: 8 }, () => {
    const m = shader('fx-shy-mark', VERT, FRAG, { uA: { value: col.blood }, uB: { value: col.ember }, uLevel: { value: 0 }, uT: { value: 0 }, uIn: { value: 0.5 }, uCos: { value: 0.5 }, uProg: { value: 0 }, uMode: { value: 0 } }, { fog: false });
    const mesh = addMesh(new THREE.Mesh(disc, m), null, 9, 'fx-shy-mark'); mesh.matrixAutoUpdate = true; mesh.visible = false; return { mesh, u: m.uniforms, used: false };
  });
  const take = l => { const s = l.find(q => !q.used); if (s) s.used = true; return s; };
  const flare = (x, y, z, c, s0, s1, life) => { begin(T.GLOW, BILLBOARD, c, 0.95); at(x, y, z); E.s0 = s0; E.s1 = s1; E.life = life; E.add = 0.75; emit(); };

  return {
    makeSpear() {
      const s = take(spears); if (!s) return { set() {} };
      return { set(on, pos, vel) {
        s.m.visible = !!on; if (!on) return;
        s.m.position.set(pos.x, pos.y, pos.z); s.m.rotation.order = 'YXZ'; s.m.rotation.set(-Math.atan2(vel.y, Math.hypot(vel.x, vel.z)), Math.atan2(vel.x, vel.z), 0);
        for (let i = 0; i < 2; i++) spark(pos.x + rnd(-0.06, 0.06), pos.y + rnd(-0.06, 0.06), pos.z + rnd(-0.06, 0.06), -vel.x * 0.1, rnd(-0.3, 0.3), -vel.z * 0.1, 0.055, 9, 0.22, i ? col.spear : PAL.white, 0, 2);
      } };
    },
    makeBladeZone() {
      const s = take(marks); if (!s) return { set() {} };
      return { set(on, pos, yaw, range, sweet, cos, prog) {
        s.mesh.visible = !!on; if (!on) { s.u.uLevel.value = 0; return; }
        s.u.uMode.value = 0; s.u.uLevel.value = Math.min(1, s.u.uLevel.value + 0.2); s.u.uIn.value = sweet / range; s.u.uCos.value = cos; s.u.uProg.value = clamp(prog, 0, 1);
        s.mesh.position.set(pos.x, floorAt(pos.x, pos.y + 0.3, pos.z) + 0.06, pos.z); s.mesh.rotation.y = yaw; s.mesh.scale.setScalar(range);
      } };
    },
    makeWarMark() {
      const s = take(marks); if (!s) return { set() {} };
      return { set(on, pos, mine, dt = 1 / 60) {
        s.u.uLevel.value = clamp(s.u.uLevel.value + (on ? dt * 4 : -dt * 7), 0, mine ? 0.5 : 0.9); s.mesh.visible = s.u.uLevel.value > 0.01; if (!on || !pos) return;
        s.u.uT.value += dt; s.u.uMode.value = 1; s.mesh.position.set(pos.x, floorAt(pos.x, pos.y + 0.3, pos.z) + 0.05, pos.z); s.mesh.scale.setScalar(1.25);
        if (!mine && Math.random() < 0.55) { const a = rnd(TAU), r = rnd(0.3, 0.7); spark(pos.x + Math.cos(a) * r, pos.y + rnd(0.1, 1.7), pos.z + Math.sin(a) * r, 0, rnd(0.8, 2.6), 0, 0.055, 6, 0.42, Math.random() < 0.6 ? col.blood : col.ember, 0, 1); }
      } };
    },
    spearCast(pos) { flare(pos.x, pos.y, pos.z, col.spear, 0.1, 0.55, 0.13); },
    spearHit(pos, hit) {
      const { x, y, z } = pos; flare(x, y, z, col.spear, 0.2, hit ? 1.1 : 0.6, 0.16); poly(x, y, z, UP, 0.1, hit ? 0.6 : 0.35, 0.2, col.spear, { sides: 6, px: 3.5, film: 0.3 });
      for (let i = 0, n = qn(hit ? 14 : 7); i < n; i++) { const a = rnd(TAU), v = rnd(2, 6); spark(x, y, z, Math.cos(a) * v, rnd(-1, 4), Math.sin(a) * v, 0.045, 8, 0.24, i % 3 ? col.spear : PAL.white, -6, 2); }
    },
    // 暗裔利刃落地：劍尖那一圈裂開噴火
    darkinSlam(pos, dir, range, sweet, edge) {
      const yaw = Math.atan2(dir.x, dir.z), y = pos.y, m = (sweet + range) / 2;
      flare(pos.x + dir.x * m, y + 0.5, pos.z + dir.z * m, edge ? col.ember : col.blood, 0.6, edge ? 3.6 : 2.4, 0.24);
      for (let i = 0, n = qn(34); i < n; i++) {
        const a = yaw + rnd(-0.95, 0.95), r = i % 4 ? rnd(sweet, range) : rnd(0.8, sweet), px = pos.x + Math.sin(a) * r, pz = pos.z + Math.cos(a) * r, f = floorAt(px, y + 0.4, pz); if (f < y - 1.6) continue;
        spark(px, f + 0.05, pz, Math.sin(a) * rnd(0.5, 2.5), rnd(3, edge ? 11 : 7), Math.cos(a) * rnd(0.5, 2.5), 0.075, 8, rnd(0.25, 0.45), i % 2 ? col.blood : col.ember, -14, 2);
        if (i % 3 === 0) chips.spawn(px, f + 0.05, pz, Math.sin(a) * 2, rnd(2.5, 5.5), Math.cos(a) * 2, rnd(0.06, 0.18), rnd(0.6, 1), 0.05, f, 0, i % 2 ? PAL.stone : PAL.stoneDark, rnd(0.8, 1.15));
        if (i % 6 === 0) puff(px, f + 0.1, pz, Math.sin(a), 0.6, Math.cos(a), 0.25, 0.8, 0.4, PAL.dust, 0.6);
      }
    },
    darkinTip(pos) {
      const { x, y, z } = pos; begin(T.STAR4, BILLBOARD, col.ember, 1); at(x, y, z); E.s0 = 0.5; E.s1 = 2.4; E.life = 0.18; E.rot = rnd(TAU); E.add = 0.85; emit();
      for (let i = 0; i < 2; i++) poly(x, y, z, UP, 0.15, 1.3 - i * 0.4, 0.26, i ? col.ember : col.blood, { sides: 8, px: 5, delay: i * 0.03, film: 0.35 });
      for (let i = 0, n = qn(18); i < n; i++) { const a = rnd(TAU), v = rnd(3, 9); spark(x, y, z, Math.cos(a) * v, rnd(2, 8), Math.sin(a) * v, 0.065, 9, 0.3, i % 2 ? col.blood : PAL.white, -10, 2); }
    },
    godDescend(pos, mine) {
      const { x, y, z } = pos; if (!mine) { flare(x, y + 1.2, z, col.blood, 0.8, 4.2, 0.4); flare(x, y + 1.2, z, col.ember, 0.4, 2, 0.22); }
      for (let i = 0; i < 3; i++) poly(x, y + 0.08, z, UP, 0.4, 3.2 - i * 0.8, 0.42, i % 2 ? col.ember : col.blood, { sides: 9, px: 5.5 - i, delay: i * 0.06, film: 0.35 });
      for (let i = 0, n = qn(36); i < n; i++) { const a = rnd(TAU), r = rnd(0.5, 1.3); spark(x + Math.cos(a) * r, y + rnd(0, 0.6), z + Math.sin(a) * r, -Math.cos(a) * 0.6, rnd(5, 15), -Math.sin(a) * 0.6, 0.08, 11, rnd(0.3, 0.6), i % 3 ? col.blood : col.ember, 0, 2); }
    },
    godFade(pos) { for (let i = 0, n = qn(16); i < n; i++) { const a = rnd(TAU); spark(pos.x + Math.cos(a) * 0.5, pos.y + rnd(0.4, 1.9), pos.z + Math.sin(a) * 0.5, Math.cos(a) * 1.4, rnd(-0.5, 1.2), Math.sin(a) * 1.4, 0.06, 4, rnd(0.35, 0.6), i % 2 ? col.blood : PAL.stoneDark, -2, 2); } },
    sap(pos) { for (let i = 0, n = qn(5); i < n; i++) { const a = rnd(TAU); spark(pos.x + Math.cos(a) * 0.7, pos.y + rnd(0.7, 1.5), pos.z + Math.sin(a) * 0.7, -Math.cos(a) * 2.4, 0.4, -Math.sin(a) * 2.4, 0.055, 4, 0.28, col.blood, 0, 1); } },
    _shyColors(c = {}) { col.spear.set(c.spear || C_SPEAR); col.blood.set(c.blood || C_BLOOD); col.ember.set(c.ember || C_EMBER); },
  };
}
