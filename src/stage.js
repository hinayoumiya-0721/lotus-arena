// 場景：光、天空、雲海、石門、漂浮花瓣
import * as THREE from 'three';
import { addSurface, setSurface } from './surface.js';

export const SUN_DIR = new THREE.Vector3(-0.52, 0.62, 0.42).normalize();
const HAZE = new THREE.Color(0xc9dcdc);

export function createStage(gltf, layout) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 45, 210);
  const hemi = new THREE.HemisphereLight(0xb4dcea, 0x9a9a72, 1.75);
  const sun = new THREE.DirectionalLight(0xffdca4, 3.3);
  sun.position.copy(SUN_DIR).multiplyScalar(60); sun.castShadow = true;
  const sc = sun.shadow.camera; sc.left = -27; sc.right = 27; sc.top = 24; sc.bottom = -24; sc.near = 10; sc.far = 110;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035;
  const fill = new THREE.DirectionalLight(0xa9d6d0, 0.75); fill.position.set(30, 12, -30);
  scene.add(hemi, sun, sun.target, fill);

  // 天空
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: SUN_DIR }, haze: { value: HAZE } },
    vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 sunDir, haze;
      float hs(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n2(p); p=p*2.03+7.1; a*=.5; } return s; }
      void main(){ vec3 n=normalize(d); float h=n.y;
        vec3 top=vec3(.17,.40,.68), mid=vec3(.42,.68,.88);
        vec3 c=mix(haze, mid, smoothstep(-.02,.22,h)); c=mix(c, top, smoothstep(.16,.8,h));
        vec2 p=n.xz/(max(h,.02)+.25)*2.2; float w=fbm(p+3.); c=mix(c, vec3(.97,.98,.98), smoothstep(.50,.68,w)*smoothstep(.04,.2,h)*.85);
        float s=max(dot(n,sunDir),0.); c+=vec3(1.,.72,.40)*(pow(s,6.)*.22+pow(s,48.)*.45)+vec3(1.,.93,.75)*smoothstep(.9990,.9996,s)*2.;
        c=mix(c, haze*.92, smoothstep(0.,-.35,h));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -10; scene.add(sky);

  // 遠山：三層起伏的山稜，越遠越淡
  const hills = new THREE.Group();
  [[150, 30, 0x6d8f7c, 1.3], [215, 52, 0x7097a0, 4.1], [285, 78, 0x9fbfca, 7.7]].forEach(([r, h, color, k], j) => {
    const n = 160, pos = [], idx = [], col = [], top = new THREE.Color(color), low = top.clone().lerp(HAZE, 0.85);
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2;
      const y = h * (0.42 + 0.24 * Math.sin(a * 3 + k) + 0.16 * Math.sin(a * 7 + k * 2) + 0.09 * Math.sin(a * 17 + k * 3) + 0.04 * Math.sin(a * 41 + k));
      pos.push(Math.sin(a) * r, -40, Math.cos(a) * r, Math.sin(a) * r, y, Math.cos(a) * r);
      col.push(low.r, low.g, low.b, top.r, top.g, top.b);
      if (i < n) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false })); m.renderOrder = -8 - j * 0.5; hills.add(m);
  });
  scene.add(hills);

  // 雲海
  const cloudMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, haze: { value: HAZE }, k: { value: 1 } },
    vertexShader: 'varying vec2 u; void main(){ vec4 w=modelMatrix*vec4(position,1.); u=w.xz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec2 u; uniform float t; uniform vec3 haze;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+7.1; a*=.5; } return s; }
      void main(){ float r=length(u); float f=fbm(u*.045+vec2(t*.020,t*.011)+fbm(u*.03-t*.012)); float a=smoothstep(.34,.60,f); float g=fbm((u+vec2(-6.,5.))*.045+vec2(t*.020,t*.011)+fbm(u*.03-t*.012)); // 朝光源偏移取樣，做出立體明暗
        vec3 c=mix(vec3(.55,.66,.72), vec3(1.,.98,.93), smoothstep(-.10,.16,f-g+(f-.5)*.35)); c=mix(c, haze, smoothstep(60.,190.,r)*.8);
        gl_FragColor=vec4(c, a*.92*(1.-smoothstep(150.,260.,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const clouds = new THREE.Group();
  for (const y of [-13, -17, -23]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(560, 560), cloudMat); m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = -5; clouds.add(m); }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: 0xa9c0c4 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -34; floor.renderOrder = -9; clouds.add(floor);
  scene.add(clouds);

  // 場景模型
  const doors = [], rich = [];
  if (gltf) {
    const root = gltf.scene; scene.add(root);
    root.traverse(o => {
      if (!o.isMesh) return;
      let far = false; for (let p = o; p; p = p.parent) if (/Scenery/.test(p.name)) far = true;
      o.castShadow = o.receiveShadow = !far;
      if (o.material && !(o.material.metalness > 0.15) && !(o.material.emissiveIntensity > 0)) { o.material.roughness = Math.max(0.75, o.material.roughness ?? 1); }
    });
    // 近處的石材加上石紋、裂紋、苔痕；遠山只加大塊的草與岩色變化
    let stone = null;
    root.traverse(o => { if (o.isMesh && o.castShadow && o.material.name === 'Stone') { if (!stone) { stone = addSurface(o.material.clone(), { moss: 0.5, bump: 0.032, crack: 0.6 }); rich.push(stone); } o.material = stone; }
      else if (/^Scenery_Rocks/.test(o.name)) { o.material = addSurface(o.material.clone(), { scale: 0.16, grain: 0.5, blot: 0.45, crack: 0.35, bump: 0, dirt: 0, moss: 0.75, mossColor: 0x86a077 }); rich.push(o.material); } });
    for (const d of layout.doors) doors.push(root.getObjectByName('Door_' + d.id));
  } else {
    const mat = new THREE.MeshStandardMaterial({ color: 0xd9b884, roughness: 0.95 });
    for (const b of layout.boxes) { const m = new THREE.Mesh(new THREE.BoxGeometry(b.sx, b.sy, b.sz), mat); m.position.set(b.x, b.y, b.z); m.castShadow = m.receiveShadow = true; scene.add(m); }
    for (const c of layout.cylinders) { const m = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, c.y1 - c.y0, 14), mat); m.position.set(c.x, (c.y0 + c.y1) / 2, c.z); m.castShadow = m.receiveShadow = true; scene.add(m); }
    for (const d of layout.doors) { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.CylinderGeometry(d.r, d.r, d.t, 28), new THREE.MeshStandardMaterial({ color: 0x7f9f92 })); m.rotation.z = Math.PI / 2; m.castShadow = true; g.add(m); g.position.set(d.x, d.y, d.z); scene.add(g); doors.push(g); }
  }

  // 漂浮花瓣與塵埃
  const N = 130, petals = new THREE.InstancedMesh(new THREE.CircleGeometry(0.055, 5), new THREE.MeshStandardMaterial({ color: 0xe8909a, side: THREE.DoubleSide, roughness: 0.8 }), N);
  petals.frustumCulled = false; const seeds = Array.from({ length: N }, () => [Math.random() * 50 - 25, Math.random() * 9, Math.random() * 36 - 18, Math.random() * 6.28, 0.5 + Math.random()]);
  scene.add(petals);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 0.62, 1);
  let time = 0;
  return {
    scene, sun, sunDir: SUN_DIR, doors,
    setQuality(high) { const s = high ? 2048 : 1024; if (sun.shadow.mapSize.x !== s) { sun.shadow.mapSize.set(s, s); sun.shadow.map?.dispose(); sun.shadow.map = null; } petals.count = high ? N : 50; setSurface(rich, high); },
    update(dt, world, camera) {
      time += dt; cloudMat.uniforms.t.value = time; sky.position.copy(camera.position);
      if (world) world.doors.forEach((d, i) => { if (doors[i]) doors[i].rotation.y = d.angle; });
      for (let i = 0; i < petals.count; i++) {
        const s = seeds[i], y = 9 - ((9 - s[1] + time * 0.35 * s[4]) % 9);
        v.set(((s[0] + time * 0.5 * s[4] + 25) % 50) - 25 + Math.sin(time * 0.8 + s[3]) * 0.6, y, s[2] + Math.cos(time * 0.6 + s[3]) * 0.7);
        e.set(time * s[4] + s[3], time * 0.7 * s[4], s[3]); q.setFromEuler(e); petals.setMatrixAt(i, M.compose(v, q, one));
      }
      petals.instanceMatrix.needsUpdate = true;
    },
  };
}
