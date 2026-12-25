// 新宿廢墟路口：黃昏光線、陰雲天空、結界、飄灰與餘燼、閃爍招牌
import * as THREE from 'three';
import { addSurface, setSurface } from './surface.js';

const SUN_DIR = new THREE.Vector3(-0.60, 0.60, 0.42).normalize();
const HAZE = new THREE.Color(0xc7a996);
const WALL_H = 8, DOME_H = 21;                       // 結界：垂直牆高、穹頂頂點

const NOISE = `
  float hs(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*43.); }
  float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n2(p); p=p*2.03+7.1; a*=.5; } return s; }`;

export function createShinjukuStage(gltf, layout) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 38, 185);
  const hemi = new THREE.HemisphereLight(0xb9c4e2, 0x8f7a6c, 2.0);
  const sun = new THREE.DirectionalLight(0xffb878, 3.7);
  sun.position.copy(SUN_DIR).multiplyScalar(60); sun.castShadow = true;
  const sc = sun.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 25; sc.bottom = -25; sc.near = 8; sc.far = 115;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0007; sun.shadow.normalBias = 0.06;
  const fill = new THREE.DirectionalLight(0x93a8e0, 0.8); fill.position.set(30, 16, -24);
  scene.add(hemi, sun, sun.target, fill);

  // 天空：上方冷灰藍、地平線灰橘，雲底偏暗、向陽側有暖邊
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: SUN_DIR }, haze: { value: HAZE }, t: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 sunDir, haze; uniform float t; ${NOISE}
      void main(){ vec3 n=normalize(d); float h=n.y;
        vec2 sf=normalize(sunDir.xz); float side=dot(normalize(n.xz+1e-4), sf)*.5+.5;
        vec3 low=mix(haze*vec3(.86,.88,1.), vec3(1.0,.60,.34), side*side);
        vec3 c=mix(low, vec3(.56,.47,.53), smoothstep(.0,.26,h)); c=mix(c, vec3(.27,.32,.45), smoothstep(.18,.75,h));
        vec2 p=n.xz/(max(h,.0)+.22)*1.5+vec2(t*.006,t*.003);
        float w=fbm(p*1.1+3.), w2=fbm(p*1.1+3.+sf*.22);
        float cov=smoothstep(.36,.62,w)*smoothstep(.02,.16,h);
        vec3 cl=mix(vec3(.30,.29,.36), vec3(.98,.66,.46), clamp((w-w2)*3.2+.28+side*.22,0.,1.));
        c=mix(c, cl, cov*.82);
        float s=max(dot(n,sunDir),0.); c+=vec3(1.,.58,.28)*(pow(s,5.)*.22+pow(s,40.)*.35);
        c=mix(c, haze*.9, smoothstep(.02,-.12,h));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), skyMat);
  sky.renderOrder = -10; scene.add(sky);
  // 街區外的地面，一路淡入霧色
  const ground = new THREE.Mesh(new THREE.CircleGeometry(390, 40), new THREE.MeshLambertMaterial({ color: 0x77706e }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.08; scene.add(ground);

  // 場景模型
  const breaks = [], rubbles = [], rich = [], skin = {}, glows = {}, own = [];
  if (gltf) {
    const root = gltf.scene; scene.add(root);
    root.traverse(o => {
      if (!o.isMesh) return;
      const g = /Glow([ABC])/.exec(o.name), far = /^Scenery/.test(o.name);
      if (g) {                                       // 招牌、亮窗：不受光、由 update 控制明滅
        const key = (far ? 'far' : '') + g[1];
        o.material = glows[key] = new THREE.MeshBasicMaterial({ vertexColors: true }); own.push(o.material);
        o.castShadow = o.receiveShadow = false; return;
      }
      const kind = !far && { City: { grain: 0.30, blot: 0.42, crack: 0.6, wet: 1, bump: 0.02 }, Paint: { grain: 0.10, blot: 0.30, crack: 0, dirt: 0.9, bump: 0, scale: 1.4 } }[o.material.name];
      if (kind) { const n = o.material.name; if (!skin[n]) rich.push(skin[n] = addSurface(o.material.clone(), kind)); o.material = skin[n]; }      // 混凝土裂紋、柏油積水、車身泥塵
      o.castShadow = !far && o.name !== 'Arena_Floor' && !/^Rubble/.test(o.name); o.receiveShadow = !far;
    });
    for (let i = 0; i < 4; i++) { breaks.push(root.getObjectByName('Break_' + i)); rubbles.push(root.getObjectByName('Rubble_' + i)); }
  } else {
    const mat = new THREE.MeshStandardMaterial({ color: 0x9a9590, roughness: 0.95 });
    for (let i = 0; i < 4; i++) { const b = new THREE.Group(); breaks.push(b); rubbles.push(undefined); scene.add(b); }
    for (const b of layout.boxes) { if (b.kind === 'veil') continue; const m = new THREE.Mesh(new THREE.BoxGeometry(b.sx, b.sy, b.sz), mat); m.position.set(b.x, b.y, b.z); m.castShadow = m.receiveShadow = true; (b.brk == null ? scene : breaks[b.brk]).add(m); }
    for (const c of layout.cylinders) { const m = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, c.y1 - c.y0, 14), mat); m.position.set(c.x, (c.y0 + c.y1) / 2, c.z); m.castShadow = m.receiveShadow = true; scene.add(m); }
  }
  function setBroken(id, on) { if (breaks[id]) breaks[id].visible = !on; if (rubbles[id]) rubbles[id].visible = !!on; }
  for (let i = 0; i < 4; i++) setBroken(i, false);

  // 結界：沿 bounds 直立，上方收成穹頂。近看紋路清楚，遠看很淡，避免擋住對手
  const B = layout.bounds, cx = (B.minX + B.maxX) / 2, cz = (B.minZ + B.maxZ) / 2, hx = (B.maxX - B.minX) / 2 + 0.03, hz = (B.maxZ - B.minZ) / 2 + 0.03;
  const ring = [], nx = 22, nz = 15;
  for (let i = 0; i < nx; i++) ring.push([-hx + 2 * hx * i / nx, -hz]);
  for (let i = 0; i < nz; i++) ring.push([hx, -hz + 2 * hz * i / nz]);
  for (let i = 0; i < nx; i++) ring.push([hx - 2 * hx * i / nx, hz]);
  for (let i = 0; i < nz; i++) ring.push([-hx, hz - 2 * hz * i / nz]);
  ring.push(ring[0]);
  let per = 0; const arc = ring.map((p, i) => i ? (per += Math.hypot(p[0] - ring[i - 1][0], p[1] - ring[i - 1][1])) : 0);
  const rows = [[0, 1], [WALL_H / 2, 1], [WALL_H, 1]];
  for (let j = 1; j <= 10; j++) { const a = j / 10 * Math.PI / 2; rows.push([WALL_H + (DOME_H - WALL_H) * Math.sin(a), Math.cos(a)]); }
  const vp = [], vu = [], vi = [], W = ring.length;
  rows.forEach(([y, s], j) => ring.forEach((p, i) => { vp.push(cx + p[0] * s, y, cz + p[1] * s); vu.push(arc[i] / per, j < 3 ? y : WALL_H + (j - 2) * 1.9); if (j && i) { const a = j * W + i; vi.push(a, a - 1, a - W, a - 1, a - W - 1, a - W); } }));
  const veilGeo = new THREE.BufferGeometry(); veilGeo.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); veilGeo.setAttribute('uv', new THREE.Float32BufferAttribute(vu, 2)); veilGeo.setIndex(vi);
  const veilMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: { t: { value: 0 }, hit: { value: new THREE.Vector4(0, 0, 0, 9) } },
    vertexShader: 'varying vec2 u; varying float dist; varying vec3 w; void main(){ u=uv; w=position; vec4 v=modelViewMatrix*vec4(position,1.); dist=length(v.xyz); gl_Position=projectionMatrix*v; }',
    fragmentShader: `varying vec2 u; varying float dist; varying vec3 w; uniform float t; uniform vec4 hit; ${NOISE}
      float ribbon(float x, float w){ float q=abs(fract(x)-.5); float a=fwidth(x)*1.2; return 1.-smoothstep(w, w+a+.02, q); }
      void main(){ // u.x 繞一圈 0..1（接縫處以整數倍頻率對齊），u.y 約為公尺
        float ang=u.x*6.28318; vec2 c=vec2(cos(ang),sin(ang))*7.;
        float n=fbm(c+vec2(u.y*.22-t*.05, t*.04)), m=fbm(c*1.9+vec2(-t*.03, u.y*.34+t*.06));
        // 三組緩慢交織的流線，像絞紗；再疊一層往上飄的薄霧
        float a=ribbon(u.x*26.+u.y*.16+n*1.5-t*.018,.035), b=ribbon(u.x*26.-u.y*.16+m*1.5+t*.014,.028), k=ribbon(u.y*.30+n*1.8-t*.03,.022);
        float lines=max(max(a,b)*smoothstep(.30,.62,m), k*.7*smoothstep(.36,.62,n));
        float mist=smoothstep(.34,.72,n);
        float near=1.-smoothstep(4.,26.,dist), foot=exp(-u.y*.9), high=smoothstep(9.,24.,u.y);
        float alpha=.07+mist*.10+lines*mix(.13,.36,near)+foot*.30+high*.05;
        vec3 col=mix(vec3(.13,.05,.25), vec3(.30,.13,.50), mist); col=mix(col, vec3(.46,.17,.90), lines*.75+foot*.45);
        // 貼地的警示線：這道牆碰到會受傷
        float warn=(1.-smoothstep(.05,.16,u.y))*(.75+.25*sin(t*3.+u.x*180.)); col=mix(col, vec3(1.,.16,.34), warn); alpha=max(alpha, warn*.62);
        // 被碰到的地方：往外擴散的一圈波紋
        float hd=length(w-hit.xyz), ringw=(1.-smoothstep(0.,.28,abs(hd-hit.w*5.)))*max(0.,1.-hit.w*1.4)+(1.-smoothstep(0.,1.1,hd))*max(0.,1.-hit.w*3.); col=mix(col, vec3(1.,.42,.72), min(1.,ringw)); alpha=max(alpha, ringw*.6);
        gl_FragColor=vec4(col, min(alpha,.62));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const veil = new THREE.Mesh(veilGeo, veilMat); veil.renderOrder = 2; veil.frustumCulled = false; scene.add(veil);

  // 飄灰與餘燼
  const N = 150, E = 46;
  const ash = new THREE.InstancedMesh(new THREE.CircleGeometry(0.032, 5), new THREE.MeshLambertMaterial({ color: 0xb9b0aa, side: THREE.DoubleSide }), N);
  const ember = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.022), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.05, 0.25) }), E);
  const seed = n => Array.from({ length: n }, () => [Math.random() * 46 - 23, Math.random(), Math.random() * 32 - 16, Math.random() * 6.28, 0.5 + Math.random()]);
  const ashS = seed(N), emS = seed(E);
  ash.frustumCulled = ember.frustumCulled = false; scene.add(ash, ember);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3();
  const wrap = (x, h) => ((x + h) % (2 * h) + 2 * h) % (2 * h) - h;

  // 招牌明滅：多半亮著，偶爾連續抖動
  const flick = (t, k) => { const b = Math.sin(t * 0.71 + k * 5.1) + Math.sin(t * 1.13 + k * 2.3); return b > 1.35 ? (Math.sin(t * 47 + k) * Math.sin(t * 31 + k * 3) > 0 ? 1 : 0.32) : 0.94 + 0.06 * Math.sin(t * 9 + k); };
  let time = 0;
  return {
    scene, sun, sunDir: SUN_DIR, doors: [], setBroken,
    zap(p) { veilMat.uniforms.hit.value.set(p.x, p.y, p.z, 0); },
    setQuality(high) {
      const s = high ? 2048 : 1024;
      if (sun.shadow.mapSize.x !== s) { sun.shadow.mapSize.set(s, s); sun.shadow.map?.dispose(); sun.shadow.map = null; }
      setSurface(rich, high); ash.count = high ? N : 50; ember.count = high ? E : 18;
    },
    update(dt, world, camera) {
      time += dt; veilMat.uniforms.hit.value.w += dt; veilMat.uniforms.t.value = skyMat.uniforms.t.value = time;
      if (camera) sky.position.copy(camera.position);
      glows.A?.color.setScalar(1.25 * flick(time, 1)); glows.B?.color.setScalar(1.25 * flick(time, 4)); glows.C?.color.setScalar(1.1);
      glows.farA?.color.setScalar(1.1 * flick(time * 0.8, 7)); glows.farB?.color.setScalar(1.1 * flick(time * 0.8, 9));
      for (let i = 0; i < ash.count; i++) {
        const s = ashS[i], y = 9 * (1 - (s[1] + time * 0.028 * s[4]) % 1);
        v.set(wrap(s[0] + time * 0.35 * s[4] + Math.sin(time * 0.6 + s[3]) * 0.7, 21.8), y, wrap(s[2] + Math.cos(time * 0.5 + s[3]) * 0.8, 14.8));
        e.set(time * s[4] + s[3], time * 0.6 * s[4], s[3]); one.set(1, 0.7, 1).multiplyScalar(0.6 + s[4] * 0.5); ash.setMatrixAt(i, M.compose(v, q.setFromEuler(e), one));
      }
      for (let i = 0; i < ember.count; i++) {
        const s = emS[i], k = (s[1] + time * 0.07 * s[4]) % 1;
        v.set(wrap(s[0] + time * 0.5 * s[4] + Math.sin(time * 1.4 + s[3]) * 0.5, 21.8), 0.1 + k * 6, wrap(s[2] + Math.cos(time * 1.1 + s[3]) * 0.5, 14.8));
        ember.setMatrixAt(i, M.compose(v, q.identity(), one.setScalar(Math.sin(k * Math.PI) * (0.7 + 0.3 * Math.sin(time * 12 + s[3])))));
      }
      ash.instanceMatrix.needsUpdate = ember.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      scene.traverse(o => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) m.dispose(); } });
      ash.dispose(); ember.dispose(); sun.shadow.map?.dispose(); sun.shadow.map = null; scene.clear();
    },
  };
}
