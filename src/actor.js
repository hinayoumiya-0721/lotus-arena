// 角色外觀：動畫分層、朝向修正、果凍擠壓、第一人稱時的隱藏處理
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { bulk } from './sim/shy.js';

const LOWER = /^(root|hips|thigh|shin|foot|sk[FB]_)/, TAIL = /^(tail|wing)/;      // 裙片跟著腿；龍尾與龍翼自成一層
const ONCE = new Set(['bump', 'slam_up', 'slam_land', 'hit', 'lose', 'shoot', 'dash', 'gesture', 'fp_shoot', 'fp_dash', 'fp_gesture', 'pshoot', 'preload', 'throw', 'fp_pshoot', 'fp_reload', 'fp_preload', 'fp_throw', 'cast', 'punch', 'punch2', 'well', 'fp_punch', 'fp_punch2', 'fp_well', 'tide', 'deagle', 'slap', 'reload', 'fp_cast', 'fp_tide', 'fp_deagle', 'fp_slap', 'taunt', 'wall', 'fp_taunt', 'fp_wall', 'slash', 'slash2', 'cleave', 'shrine', 'fp_slash', 'fp_slash2', 'fp_cleave', 'fp_shrine', 'slide', 'fp_slide', 'chant', 'collapse', 'fp_chant', 'fp_collapse', 'strum', 'strum2', 'barrier', 'log', 'fp_strum', 'fp_strum2', 'fp_barrier', 'fp_log', ...['swing', 'swing2', 'quake', 'ram', 'drag', 'roar', 'chop', 'chop2', 'lamp', 'snip', 'bonk', 'leap', 'sun'].flatMap(n => [n, 'fp_' + n]), 'aegis', 'finale', 'fp_aegis', 'fp_finale', 'refuse', 'think', 'fp_refuse', 'fp_think', 'throw2', 'fp_throw2', 'sonic', 'fp_sonic', ...['fade', 'fadeair', 'elbow', 'tea', 'soar', 'crash'].flatMap(n => [n, 'fp_' + n])]);
const CUT = { nailong: 1.33, kangshen: 1.40, jiyue: 1.40, niko: 1.43, faker: 1.42, slash_fighter: 1.40, donk: 1.43, arcane_mage: 1.24, iron_warrior: 1.47, melody_support: 1.42, defense_dragon: 1.42, misumi_uika: 1.34, bin_toplaner: 1.44, hatsune_miku: 1.34, lao_da: 1.54, theshy_top: 1.43 };
// 依角色與狀態決定哪些可切換的網格要顯示
function shown(part, f, ctx, alt) {
  switch (part) {
    case 'K_Gun': return !alt; case 'K_Pistol': return alt; case 'K_Flash': return f.throwT > 0;
    case 'N_AK': return !alt && f.state !== 'slap' && !ctx.won && !ctx.select; case 'N_Deagle': return alt && f.state !== 'slap' && !ctx.won && !ctx.select;
    case 'J_Mark': return f.state === 'tide' || !!ctx.won;
    case 'D_Flash': return f.throwT > 0; case 'D_Calm': return !roars(f, ctx); case 'D_Roar': return roars(f, ctx);
    case 'S_Mark': return f.state === 'shrine' || !!ctx.won;
    case 'A_Eyepatch': return f.state !== 'chant';
    case 'I_Shield': return !(f.rage > 0); case 'I_Blade': return f.rage > 0;      // 狂怒：拆盾換刃
    case 'L_Ball': return !(f.throwT <= 0 && f.cd?.primary > f.def?.cd.primary - 0.36);      // 出手後短暫空手，下一顆才回到手上
    case 'L_Tea': return f.tea > 0 || !!ctx.won;
    // TheShy：平時拿矛，重砸與天神下凡換成巨劍；開大時丟矛會短暫把矛叫回手上
    case 'T_Spear': return !darkArm(f) && (f.throwT > 0 || !(f.cd?.primary > f.def?.cd.primary - 0.4)); case 'T_Sword': case 'T_Core': return darkArm(f); case 'T_Wings': return f.god > 0;
    default: return null;
  }
}
const darkArm = f => f.state === 'darkin' || (f.god > 0 && !(f.throwT > 0));
// donk 張口怒吼的時機：選角、勝利、嘲諷，以及進入狂熱的前 0.9 秒
const roars = (f, ctx) => !!(ctx.won || ctx.select || ctx.roar || (f.frenzy > 0 && f.frenzy > f.def.frenzy.time - 0.9));
// 換槍過半時才真的換成另一把
const holdsAlt = f => !!f.weapon && (f.weapon === 'pistol' || f.weapon === 'deagle') === !(f.swapT > (f.def?.swap ?? 0) * 0.5);
const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _pi = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _c = new THREE.Quaternion(), _t = new THREE.Quaternion(), _h = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

const _g = new THREE.Color(), micGlow = f => (f.encore >= 2 ? 4.2 + 1.6 * Math.sin(performance.now() * 0.012) : f.state === 'finale' || f.aegis > 0 ? 3 : 1);      // 麥克風：滿層時明顯發亮
const knotGlow = f => (f.state === 'think' ? 3.4 + 1.2 * Math.sin(performance.now() * 0.02) : f.state === 'refuse' ? 2.4 : f.burst > 0 ? 1.8 : 1);      // 螺旋結徽章與掌心法陣
const sunGlow = f => (f.state === 'sun' ? 3.8 + 1.4 * Math.sin(performance.now() * 0.03) : f.sun > 0 ? 2.2 : f.state === 'spin' ? 1.8 : 1);      // Bin：太陽升起光環與黃銅路燈
const mikuGlow = f => (f.state === 'sonic' ? 3.8 + 1.4 * Math.sin(performance.now() * 0.028) : f.mikuRhythm > 0 || f.mikuAmp > 0 ? 2.6 + 0.8 * Math.sin(performance.now() * 0.015) : 1.2);      // 初音：左腕青色音頻環
const ballGlow = f => (f.state === 'soar' || f.state === 'plunge' ? 2.6 : f.hot ? 1.7 : 1);      // 籃球：大招與曼巴精神時更亮
const darkGlow = f => (f.god > 0 || f.state === 'darkin' ? 1.9 : 1.1);      // TheShy：巨劍裂紋、巨翼與長矛
const GLOW = { melody_support: micGlow, defense_dragon: knotGlow, bin_toplaner: sunGlow, hatsune_miku: mikuGlow, lao_da: ballGlow, theshy_top: darkGlow };
class Layer {
  constructor(mixer, clips, filter, suffix) {
    this.actions = {};
    for (const c of clips) {
      const tracks = filter ? c.tracks.filter(t => filter(t.name.split('.')[0])) : c.tracks;
      if (!tracks.length) continue;
      const a = mixer.clipAction(new THREE.AnimationClip(c.name + suffix, c.duration, tracks));
      if (ONCE.has(c.name)) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
      this.actions[c.name] = a;
    }
    this.cur = null; this.name = ''; this.w = new Map(); this.fade = 0;
  }
  // 權重由 tick 統一管理、總和恆為 1：快速切換動作時不會閃回綁定姿勢
  play(name, fade = 0.14, rate = 1, restart = false) {
    const a = this.actions[name];
    if (!a) return;
    if (this.name !== name || restart) {
      if (!this.w.has(a) || restart || a.loop === THREE.LoopOnce) a.reset();
      a.enabled = true; a.play();
      if (!this.w.has(a)) this.w.set(a, 0);
      this.cur = a; this.name = name; this.fade = fade;
      if (fade <= 0) this.tick(1);
    }
    a.timeScale = rate;
  }
  tick(dt) {
    if (!this.cur) return;
    const w0 = this.w.get(this.cur), w1 = this.fade > 0 ? Math.min(1, w0 + dt / this.fade) : 1;
    const k = w0 < 1 ? (1 - w1) / (1 - w0) : 0;
    for (const [a, w] of this.w) {
      const n = a === this.cur ? w1 : w * k;
      if (a !== this.cur && n < 1e-3) { a.stop(); this.w.delete(a); } else { this.w.set(a, n); a.setEffectiveWeight(n); }
    }
  }
}

const IRON = { darkin: 'slash', descend: 'roar', elbow: 'elbow', soar: 'soar', plunge: 'plunge', crash: 'crash', ram: 'ram', quake: 'quake', haul: 'drag', roar: 'roar' };      // 狀態 → 全身動作

class Spring {
  constructor(k, c) { this.x = 0; this.v = 0; this.k = k; this.c = c; }
  step(dt, target = 0) {
    for (let n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n, i = 0; i < n; i++) { this.v += ((target - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; }
    return this.x;
  }
}

// 第一人稱時把頭部頂點壓平在肩線上：不留破洞，影子仍保有頭部
function headCut(material, uniform, hideAll) {
  material.onBeforeCompile = s => {
    s.uniforms.uCut = uniform;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uCut;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n if(uCut>0.) objectNormal = normalize(mix(objectNormal, vec3(0.,1.,0.), .8*smoothstep(uCut-.22, uCut+.04, position.y)));')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n if(uCut>0. && position.y>uCut) { ' + (hideAll ? 'transformed = vec3(0.,1.,0.);' : 'transformed.y = uCut + (position.y-uCut)*.06;') + ' }');
  };
  material.customProgramCacheKey = () => 'cut' + (hideAll ? 1 : 0);
}

export class Actor {
  constructor(gltf, id) {
    this.id = id;
    this.root = new THREE.Group();
    this.squash = new THREE.Group();
    this.model = cloneSkinned(gltf.scene);
    this.squash.add(this.model); this.root.add(this.squash);
    this.uCut = { value: 0 };
    this.cutY = CUT[id];
    this.bones = {}; this.meshes = [];
    this.model.traverse(o => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isMesh) {
        o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
        o.material = o.material.clone();
        o.userData.part = /^([KJNFSDAIMGUBHLT]_\w+?|Body|Face)(_\d+)?$/.exec(o.name)?.[1] || /^([KJNFSDAIMGUBHLT]_\w+?|Body|Face)(_\d+)?$/.exec(o.parent?.name || '')?.[1] || o.name;
        if (o.material.map) { o.material.map.generateMipmaps = false; o.material.map.minFilter = THREE.LinearFilter; }
        o.userData.ghost = /[KJNFSDAIMGUBHLT]_(Head|Arms|Gun|Pistol|Flash|Mark|AK|Deagle|Calm|Roar|Staff|Orb|Eyepatch|Tonfa|Shield|Blade|Mic|Knot|Rune|Guitar|Lamp|LampGlow|Scissors|Shell|Sun|Leek|Ring|Ball|Tea|Spear|Sword|Core|Wings)/.test(o.userData.part);
        if ((o.userData.part.startsWith('I_') || o.userData.part === 'M_MicGlow' || o.userData.part.startsWith('G_') || o.userData.part === 'B_Sun' || o.userData.part === 'B_LampGlow' || o.userData.part === 'H_Ring' || o.userData.part === 'L_Ball' || /^T_(Core|Spear)$/.test(o.userData.part)) && o.material.emissive) o.userData.glow = o.material.emissive.clone();      // 刀刃自己會發光，受擊閃白之後要還原
        if (!o.userData.ghost) headCut(o.material, this.uCut, o.userData.part === 'Face');
        this.meshes.push(o);
      }
    });
    this.arm({ state: 'normal', throwT: 0 }, {}, false);
    this.mixer = new THREE.AnimationMixer(this.model);
    const clips = gltf.animations.filter(c => !c.name.startsWith('fp_'));
    // 上半身動畫是連同自己的骨盆方向一起做的：另存一份骨盆方向，讓上身不受腿的方向影響
    this.hipsRef = new THREE.Object3D(); this.hipsRef.name = 'refHips'; this.model.add(this.hipsRef);
    this.lower = new Layer(this.mixer, clips, n => LOWER.test(n), '_lo');
    this.upper = new Layer(this.mixer, clips.map(c => new THREE.AnimationClip(c.name, c.duration, c.tracks.flatMap(t => { if (t.name !== 'hips.quaternion') return [t]; const k = t.clone(); k.name = 'refHips.quaternion'; return [t, k]; }))), n => !LOWER.test(n) && (!this.bones.tail1 || !TAIL.test(n)), '_up');
    this.tail = this.bones.tail1 ? new Layer(this.mixer, clips, n => TAIL.test(n), '_tl') : null;
    // 程式額外旋轉過的骨頭：每格先還原再播動畫（數值沒變時 Three.js 不會重設骨頭，否則旋轉會無限累積）
    this.touched = ['hips', 'spine', 'chest', 'neck', 'head', 'belly', 'sun'].map(n => this.bones[n]).filter(Boolean).map(b => ({ b, q: b.quaternion.clone(), s: b.scale.clone() }));
    this.legYaw = 0; this.pitch = 0; this.oneShot = null; this.oneT = 0;
    this.sy = new Spring(230, 11); this.sf = new Spring(260, 10); this.jx = new Spring(150, 7); this.jy = new Spring(150, 7);
    this.lastV = new THREE.Vector3(); this.stepDist = 0; this.fp = false; this.flash = 0;
    this.play('idle', 0);
    this.animate(0);
  }
  animate(dt) {
    for (const t of this.touched) { t.b.quaternion.copy(t.q); t.b.scale.copy(t.s); }
    this.lower.tick(dt); this.upper.tick(dt); this.tail?.tick(dt); this.mixer.update(dt);
    for (const t of this.touched) { t.q.copy(t.b.quaternion); t.s.copy(t.b.scale); }
  }
  // 腿轉向移動方向，上身維持原方向；扭轉由脊椎和胸口各分一半
  twist() {
    const { hips, spine, chest } = this.bones;
    if (Math.abs(this.legYaw) > 0.001) this.spin('hips', Y, -this.legYaw);
    if (!hips || !spine) return;
    const c = _c.copy(hips.quaternion).invert().multiply(this.hipsRef.quaternion);
    if (!chest || chest.parent !== spine) { spine.quaternion.premultiply(c); return; }
    _t.copy(c).multiply(spine.quaternion).multiply(chest.quaternion);
    spine.quaternion.premultiply(_h.identity().slerp(c, 0.5));
    chest.quaternion.copy(spine.quaternion).invert().multiply(_t);
  }
  // 顯示手上拿的武器
  arm(f, ctx, alt) { for (const m of this.meshes) { const v = shown(m.userData.part, f, ctx, alt); if (v !== null) m.visible = v; } }
  dispose() {
    this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.model);
    for (const m of this.meshes) m.material.dispose();
  }
  play(name, fade, rate, restart) { this.lower.play(name, fade, rate, restart); this.upper.play(name, fade, rate, restart); this.tail?.play(name, fade, rate, restart); }
  once(name, time) { this.oneShot = name; this.oneT = time; this.oneNew = true; }
  setFirstPerson(on) {
    if (on === this.fp) return;
    this.fp = on; this.uCut.value = on ? this.cutY : 0;
    for (const m of this.meshes) m.receiveShadow = !on;
    for (const m of this.meshes) if (m.userData.ghost) { m.material.colorWrite = !on; m.material.depthWrite = !on; }
  }
  // 躲在草叢裡時自己變半透明
  fade(on) {
    if (on === !!this.faded) return; this.faded = on;
    for (const { material: m, userData: u } of this.meshes) { u.solid ??= { t: m.transparent, o: m.opacity }; m.transparent = on || u.solid.t; m.opacity = on ? u.solid.o * 0.68 : u.solid.o; m.needsUpdate = true; }
  }
  // 垂直擠壓（負=壓扁）、前後擠壓
  jolt(up, fwd = 0) { this.sy.v += up; this.sf.v += fwd; }

  // 在模型座標軸下旋轉骨頭
  spin(name, axis, ang) {
    const b = this.bones[name];
    if (!b || !ang) return;
    _p.identity();
    for (let o = b.parent; o && o !== this.model; o = o.parent) _p.premultiply(o.quaternion);
    _pi.copy(_p).invert();
    _q.setFromAxisAngle(axis, ang).premultiply(_pi).multiply(_p);
    b.quaternion.premultiply(_q);
  }

  update(dt, f, x, y, z, yaw, ctx) {
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;
    if (this.id === 'theshy_top') this.root.scale.setScalar(f.def?.god ? bulk(f) : 1);      // 天神下凡：身體變大
    const spd = Math.hypot(f.vel.x, f.vel.z), nl = this.id === 'nailong';
    if (this.oneShot) { this.oneT -= dt; if (this.oneT <= 0) this.oneShot = null; }
    // 移動方向相對朝向
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const fw = f.vel.x * s + f.vel.z * c, rt = -f.vel.x * c + f.vel.z * s;
    const moving = spd > 0.7 && f.onGround;
    let off = 0, back = false;
    if (moving && (f.state === 'normal' || f.state === 'gesture' || f.state === 'finale' || f.state === 'charm' || f.state === 'refuse' || f.state === 'think' || f.state === 'snip' || f.state === 'sonic')) { off = Math.atan2(rt, fw); if (Math.abs(off) > 1.75) { back = true; off += off > 0 ? -Math.PI : Math.PI; } const lim = nl ? 0.6 : 1.1; off = Math.max(-lim, Math.min(lim, off)); }
    const sliding = f.state === 'slide' || f.uSlide > 0; if (sliding) off = Math.max(-1.5, Math.min(1.5, Math.atan2(rt, fw)));      // 滑步：下半身轉向滑的方向，上身照樣瞄準
    this.legYaw += (off - this.legYaw) * Math.min(1, dt * (sliding ? 26 : 12));

    const ks = this.id === 'kangshen', nk = this.id === 'niko', dk = this.id === 'donk', alt = (ks || nk) && holdsAlt(f); if (dk) ctx.roar = this.oneShot === 'taunt'; if (!nl) this.arm(f, ctx, alt);
    const hasClip = n => !!this.upper.actions[n];
    const gd = f.god > 0 && hasClip('idled'), base = nl ? 'walk' : gd ? 'rund' : 'run', rate = Math.max(0.55, spd / (nl ? 5.6 : 6.4)) * (back ? -1 : 1);
    let lo, up, r = 1, fade = 0.14, restart = false;
    if (f.state === 'dead') lo = up = f.falling || !f.onGround && f.pos.y < -0.5 ? 'jump' : 'lose';
    else if (ctx.won) lo = up = 'win';
    else if (ctx.select && hasClip('select')) lo = up = 'select';
    else if (nl && f.state === 'charge') { lo = up = 'charge'; fade = 0.08; }
    else if (f.state === 'pound') { lo = up = f.t < 0.24 ? 'slam_up' : 'slam_land'; fade = 0.05; r = 1.3; }
    else if (f.state === 'slamUp') { lo = up = 'slam_up'; fade = 0.06; r = 1.1; }
    else if (f.state === 'slamFall') { lo = up = 'slam_fall'; fade = 0.1; }
    else if (f.state === 'slamLand') { lo = up = 'slam_land'; fade = 0.03; }
    else if (f.state === 'dash') { lo = up = 'dash'; fade = 0.04; r = 1.6; }
    else if (f.state === 'collapse') { lo = up = 'collapse'; fade = 0.06; }
    else if (f.state === 'chant') { lo = up = 'chant'; fade = 0.08; }
    else if (IRON[f.state]) { lo = up = IRON[f.state]; fade = 0.05; }
    else if (f.state === 'stun') { lo = up = 'hit'; fade = 0.05; }
    else if (f.state === 'charm') { lo = up = moving ? base : 'idle'; r = moving ? rate * 0.8 : 1; }      // 被魅惑：恍神地走過去
    else if (f.state === 'sleep') { lo = up = 'idle'; fade = 0.14; r = 0.45; }
    else if (f.state === 'log') { lo = up = 'log'; fade = 0.05; }
    else if (f.state === 'spin' || f.state === 'leap' || f.state === 'sun' || f.state === 'snip' || f.state === 'sonic') { lo = up = f.state; fade = 0.05; }
    else if (sliding) { lo = up = 'slide'; fade = 0.05; if (this.oneShot && this.oneShot !== 'taunt') { up = this.oneShot; restart = this.oneNew; } }
    else {
      lo = f.gliding && hasClip('glide') ? 'glide' : !f.onGround && f.air > 0.09 ? 'jump' : moving ? base : 'idle';
      if (gd && (lo === 'idle' || lo === 'jump')) lo += 'd';      // 拿巨劍時的站姿與跳躍
      if (lo === base) r = rate;
      up = lo;
      if (f.state === 'gesture' || f.state === 'tide' || f.state === 'slap' || f.state === 'wall' || f.state === 'cleave' || f.state === 'shrine' || f.state === 'guard' || f.state === 'finale' || f.state === 'refuse' || f.state === 'think' || f.state === 'sonic') up = f.state;
      else if (this.oneShot) { up = this.oneShot; if (nl && !moving) lo = up; if (!nl && !moving && f.onGround) lo = up; restart = this.oneNew; }
      else if (f.reload > 0) { up = alt && hasClip('preload') ? 'preload' : 'reload'; restart = this.upper.name !== up; }
      else if (alt && hasClip('pistol')) up = 'pistol';
      else if (f.scoped) up = 'aim';
      if ((up === 'aim' || up === 'pistol') && lo === 'idle') lo = up;
      if (up === f.state && lo === 'idle') lo = up;
    }
    if (alt && hasClip('pistol') && (f.state === 'dash' || f.state === 'stun')) up = 'pistol';
    this.oneNew = false;
    const locked = lo !== base;
    this.lower.play(lo, fade, locked ? r : r, restart && lo === this.oneShot);
    this.upper.play(up, fade, up === lo ? r : 1, restart && (up === this.oneShot || up === 'preload' || up === 'reload'));
    if (this.tail) { const t = f.state === 'refuse' || f.state === 'think' ? f.state : lo; this.tail.play(t, t === 'refuse' ? 0.06 : 0.16, t === base ? r : 1); }      // 龍尾：平常跟著腳步，橫掃與展陣時做自己的動作
    this.animate(dt);
    if (nk && alt && this.bones.weaponD && this.bones.weaponD.scale.x < 0.5) this.bones.weaponD.scale.set(1, 1, 1);

    if (f.state !== 'collapse') this.twist();
    const aimW = !nl && (f.scoped || this.oneShot === 'shoot' || (alt && !(f.reload > 0)) || (nk && !(f.reload > 0) && f.state !== 'slap' && !ctx.select) || (dk && !(f.reload > 0) && !ctx.select && !ctx.won && !f.dead && this.oneShot !== 'taunt' && this.oneShot !== 'throw') || this.oneShot === 'cast' || (this.id === 'theshy_top' && this.oneShot === 'throw') || (this.id === 'hatsune_miku' && (this.oneShot === 'throw' || this.oneShot === 'throw2')) || this.oneShot === 'fade' || this.oneShot === 'fadeair' || this.oneShot === 'punch' || this.oneShot === 'punch2' || this.oneShot === 'slash' || this.oneShot === 'slash2' || f.state === 'tide' || f.state === 'cleave' || f.state === 'shrine' || f.state === 'chant' || f.state === 'finale' || f.state === 'snip' || f.state === 'sonic') ? 1 : 0;
    this.aimW = (this.aimW || 0) + (aimW - (this.aimW || 0)) * Math.min(1, dt * 14);
    if (f.state === 'normal' || f.state === 'gesture' || f.state === 'tide' || f.state === 'shrine' || f.state === 'finale' || f.state === 'refuse' || f.state === 'think' || f.state === 'sonic' || sliding) {
      const p = -f.pitch;
      if (nl) { this.spin('head', X, p * 0.55); }
      else { this.spin('spine', X, p * 0.5 * this.aimW); this.spin('chest', X, p * 0.5 * this.aimW); this.spin('neck', X, p * 0.3 * (1 - this.aimW)); this.spin('head', X, p * 0.4 * (1 - this.aimW)); }
    }
    if (nl) {
      // 肚子慣性晃動
      const ax = (f.vel.x - this.lastV.x) / Math.max(dt, 1e-3), ay = (f.vel.y - this.lastV.y) / Math.max(dt, 1e-3), az = (f.vel.z - this.lastV.z) / Math.max(dt, 1e-3);
      if (dt > 0) {
        const cl = v => Math.max(-90, Math.min(90, v));
        this.jx.v += cl(ay) * 0.030 * dt * 60 * 0.12; this.jy.v += cl(-ax * c + az * s) * 0.026 * dt * 60 * 0.12;
      }
      this.lastV.set(f.vel.x, f.vel.y, f.vel.z);
      this.jx.step(dt); this.jy.step(dt);
      const lim = this.fp ? 0.10 : 0.32;
      this.spin('belly', X, Math.max(-lim, Math.min(lim, this.jx.x)));
      this.spin('belly', Y, Math.max(-lim, Math.min(lim, this.jy.x)));
      if (this.fp && this.bones.belly) { const k = f.state === 'charge' ? 0.98 : 1.3; this.fpBelly = (this.fpBelly || k) + (k - (this.fpBelly || k)) * Math.min(1, dt * 12); this.bones.belly.scale.multiplyScalar(this.fpBelly); }
    }
    if (this.id === 'bin_toplaner' && this.bones.sun) {
      const k = f.state === 'sun' ? 1.55 : f.sun > 0 ? 1.24 + 0.06 * Math.sin(performance.now() * 0.015) : 1;
      this.bones.sun.scale.setScalar(k);
      this.spin('sun', Z, (f.state === 'sun' ? 8.5 : f.sun > 0 ? 2.8 : 0.7) * (performance.now() * 0.001));
    }
    const soft = this.fp ? 0.3 : 1;   // 第一人稱時減弱，避免身體頂到相機
    const a = soft * Math.max(-0.45, Math.min(0.5, this.sy.step(dt))), b = soft * Math.max(-0.45, Math.min(0.5, this.sf.step(dt)));
    const vy = 1 + a, vf = 1 + b, side = 1 / Math.sqrt(Math.max(0.3, vy * vf));
    this.squash.scale.set(side * (b < 0 ? 1 : 1), vy * (1 - b * 0.35), vf * (1 - a * 0.5));
    // 受擊泛白
    this.flash = Math.max(0, this.flash - dt * 6);
    for (const m of this.meshes) if (m.material.emissive) m.material.emissive.setScalar(this.flash * 0.55);
    for (const m of this.meshes) if (m.userData.glow) m.material.emissive.add(_g.copy(m.userData.glow).multiplyScalar(GLOW[this.id]?.(f) ?? 1));
  }
  boneWorld(name, out) { const b = this.bones[name]; if (!b) return out.copy(this.root.position); this.root.updateMatrixWorld(true); return out.setFromMatrixPosition(b.matrixWorld); }
}

// 第一人稱手臂與武器：獨立場景，疊在主畫面上
export class ViewModel {
  constructor(gltf, id) {
    this.id = id;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.02, 10);
    this.scene.add(this.camera);
    this.pivot = new THREE.Group(); this.scene.add(this.pivot);
    this.model = cloneSkinned(gltf.scene);
    this.pivot.add(this.model);
    this.bones = {};
    this.model.traverse(o => { if (o.isBone) this.bones[o.name] = o; if (o.isMesh) { o.frustumCulled = false; const n = o.name + ' ' + (o.parent?.name || ''); const p = /[KJNFSDAIMGUBHLT]_(Arms|Gun|Pistol|Flash|AK|Deagle|Mark|Staff|Orb|Tonfa|Shield|Blade|MicGlow|Mic|Rune|Guitar|Lamp|LampGlow|Scissors|Leek|Ring|Ball|Tea|Spear|Sword|Core)/.exec(n)?.[0]; o.visible = !!p; if (p) (this.parts ??= []).push([p, o]); } });
    this.pistol = false;
    this.eye = new THREE.Vector3(0, 1.66, 0.1);
    this.model.updateMatrixWorld(true);
    if (this.bones.eye) this.eye.setFromMatrixPosition(this.bones.eye.matrixWorld);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.layer = new Layer(this.mixer, gltf.animations.filter(c => c.name.startsWith('fp_')), null, '');
    this.layer.play('fp_idle', 0);
    this.sway = new THREE.Vector2(); this.oneT = 0; this.one = null; this.visible = true; this.bob = 0;
    this.hemi = new THREE.HemisphereLight(0xcfe0ff, 0xb98d5c, 1.5); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffe2b0, 2.6); this.scene.add(this.sun, this.sun.target);
  }
  once(name, t) { this.one = name; this.oneT = t; this.fresh = true; }
  recoil() { this.hip = 1; }      // 腰射：槍留在右下後座一下，不舉到眼前擋住準星
  update(dt, f, cam, look) {
    this.hip = Math.max(0, (this.hip || 0) - dt / 0.3); const hk = this.hip * this.hip;
    if (this.one) { this.oneT -= dt; if (this.oneT <= 0) this.one = null; }
    const moving = Math.hypot(f.vel.x, f.vel.z) > 1 && f.onGround;
    const alt = (this.id === 'kangshen' || this.id === 'niko') && holdsAlt(f), changed = alt !== this.pistol; this.pistol = alt;
    if (changed) this.one = null;
    const has = n => !!this.layer.actions[n];
    for (const [p, m] of this.parts) { const v = shown(p, f, {}, alt); if (v !== null) m.visible = v; }
    let n;
    if (this.id === 'kangshen') {
      n = f.state === 'gesture' ? 'fp_gesture' : f.state === 'dash' ? (alt ? 'fp_prun' : 'fp_dash') : this.one || (f.reload > 0 ? 'fp_reload' : alt ? (moving ? 'fp_prun' : 'fp_pistol') : f.scoped ? 'fp_aim' : moving ? 'fp_run' : 'fp_idle');
    } else if (this.id === 'niko') {
      if (f.state === 'slap') n = 'fp_slap';
      else if (f.state === 'dash') n = alt && has('fp_prun') ? 'fp_prun' : 'fp_dash';
      else if (this.one) n = this.one;
      else if (f.reload > 0) n = alt && has('fp_preload') ? 'fp_preload' : 'fp_reload';
      else if (alt && has('fp_pistol')) n = moving && has('fp_prun') ? 'fp_prun' : 'fp_pistol';
      else n = moving ? 'fp_run' : 'fp_idle';
    } else if (this.id === 'donk') n = this.one || (f.state === 'slide' ? 'fp_slide' : f.reload > 0 ? 'fp_reload' : moving ? 'fp_run' : 'fp_idle');
    else {
      n = f.state === 'finale' || f.state === 'refuse' || f.state === 'think' || f.state === 'spin' || f.state === 'leap' || f.state === 'sun' || f.state === 'snip' || f.state === 'sonic' ? 'fp_' + f.state : IRON[f.state] ? 'fp_' + IRON[f.state] : f.state === 'guard' ? 'fp_guard' : f.state === 'tide' ? 'fp_tide' : f.state === 'wall' ? 'fp_wall' : f.state === 'cleave' ? 'fp_cleave' : f.state === 'shrine' ? 'fp_shrine' : f.state === 'chant' ? 'fp_chant' : f.state === 'collapse' ? 'fp_collapse' : f.state === 'dash' ? 'fp_dash' : f.uSlide > 0 ? 'fp_slide' : f.state === 'log' ? 'fp_log' : this.one || (f.reload > 0 ? 'fp_reload' : moving ? 'fp_run' : 'fp_idle');
    }
    if (f.god > 0 && this.id === 'theshy_top' && (n === 'fp_idle' || n === 'fp_run')) n += 'd';
    this.layer.play(n, changed ? 0 : n === 'fp_aim' ? 0.04 : 0.07, 1, (this.fresh && n === this.one) || ((n === 'fp_reload' || n === 'fp_preload') && this.layer.name !== n)); this.fresh = false;
    if (this.ballQ) this.bones.ball.quaternion.copy(this.ballQ);
    this.layer.tick(dt); this.mixer.update(dt);
    if (this.id === 'lao_da') {      // 平時籃球在手上慢慢轉，並抬高一點避開技能欄
      const rest = n === 'fp_idle' || n === 'fp_run'; this.lift = (this.lift || 0) + ((rest ? 1 : 0) - (this.lift || 0)) * Math.min(1, dt * 14); this.model.position.set(-0.02 * this.lift, 0.055 * this.lift, 0.12 * this.lift);
      (this.ballQ ??= new THREE.Quaternion()).copy(this.bones.ball.quaternion); if (rest) this.ballSpin = (this.ballSpin || 0) + dt * 2.6; this.bones.ball.quaternion.premultiply(_q.setFromAxisAngle(Y, (this.ballSpin || 0) % (Math.PI * 2)));
    }
    if (this.id === 'niko' && alt && this.bones.weaponD && this.bones.weaponD.scale.x < 0.5) this.bones.weaponD.scale.set(1, 1, 1);
    if (this.id === 'donk') this.tilt = (this.tilt || 0) + ((f.state === 'slide' ? 0.17 : 0) - (this.tilt || 0)) * Math.min(1, dt * 16);      // 滑步拉槍：連開火時槍身也斜著
    if (this.id === 'melody_support') for (const [p, m] of this.parts) if (p === 'M_MicGlow') m.material.emissiveIntensity = micGlow(f);
    if (this.id === 'defense_dragon') for (const [p, m] of this.parts) if (p === 'G_Rune') m.material.emissiveIntensity = knotGlow(f) * 1.4;
    if (this.id === 'arcane_mage') for (const [p, m] of this.parts) if (p === 'A_Orb' && m.material.emissiveIntensity !== undefined) m.material.emissiveIntensity = f.state === 'chant' ? 1.8 + 1.8 * Math.sin(performance.now() * 0.025) : 1.0;
    if (this.id === 'bin_toplaner') for (const [p, m] of this.parts) if (p === 'B_LampGlow' && m.material.emissiveIntensity !== undefined) m.material.emissiveIntensity = f.state === 'spin' || f.state === 'sun' ? 3.2 : f.sun > 0 ? 2.4 : 1.6;
    if (this.id === 'hatsune_miku') for (const [p, m] of this.parts) if (p === 'H_Ring' && m.material.emissiveIntensity !== undefined) m.material.emissiveIntensity = mikuGlow(f);
    this.sway.x += (Math.max(-0.05, Math.min(0.05, look.x * 0.9)) - this.sway.x) * Math.min(1, dt * 10);
    this.sway.y += (Math.max(-0.05, Math.min(0.05, look.y * 0.9)) - this.sway.y) * Math.min(1, dt * 10);
    this.camera.quaternion.copy(cam.quaternion);
    this.camera.aspect = cam.aspect; this.camera.fov = cam.aspect < 1 ? 92 : cam.aspect < 1.5 ? 74 : 68; this.camera.updateProjectionMatrix();
    _e.set(this.sway.y + (f.onGround ? 0 : Math.max(-0.06, Math.min(0.06, f.vel.y * 0.006))) - 0.1 * hk, Math.PI + this.sway.x, this.tilt || 0, 'YXZ');
    this.pivot.quaternion.copy(cam.quaternion).multiply(_q.setFromEuler(_e));
    // 持槍時往右下讓開，準星附近保持淨空；開鏡與手勢時回到正中
    const lowT = n === 'fp_aim' || n === 'fp_shoot' || n === 'fp_gesture' || alt || this.id !== 'kangshen' ? 0 : 1; this.low = (this.low ?? 1) + (lowT - (this.low ?? 1)) * Math.min(1, dt * 16);
    this.camera.position.set(-0.035 * this.low, 0.045 * this.low, -0.07 * hk).applyQuaternion(cam.quaternion);
    // 換槍：先放下再舉起
    const sw = f.swapT > 0 ? Math.sin(Math.PI * Math.min(1, f.swapT / f.def.swap)) : 0;
    this.pivot.position.copy(_v.copy(this.eye).multiplyScalar(-1).add(_v2.set(0, -0.34 * sw, 0)).applyQuaternion(this.pivot.quaternion));
  }
}
export { X, Y, Z };
