// 表面質感：在頂點色模型上疊一層程式產生的石紋、裂紋、苔痕與水漬。
// 只用一張開機時算出來的 256×256 可拼接雜訊圖，不增加檔案大小；低畫質時整段關閉。
import * as THREE from 'three';

let noise = null;

// 可拼接雜訊：R 細顆粒、G 大塊斑駁、B 裂縫（越小越靠近裂縫）、A 中等起伏
function noiseTexture() {
  if (noise) return noise;
  const N = 256, data = new Uint8Array(N * N * 4);
  let s = 20261225; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const lattice = p => Float32Array.from({ length: p * p }, rnd);
  const value = (g, p, u, v) => {
    const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y); let fx = x - i, fy = y - j; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = g[(j % p) * p + i % p], b = g[(j % p) * p + (i + 1) % p], c = g[((j + 1) % p) * p + i % p], d = g[((j + 1) % p) * p + (i + 1) % p];
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  };
  const fbm = ps => { const gs = ps.map(lattice); return (u, v) => { let k = 0.5, r = 0, w = 0; gs.forEach((g, i) => { r += k * value(g, ps[i], u, v); w += k; k *= 0.55; }); return r / w; }; };
  const fine = fbm([32, 64, 128]), blot = fbm([4, 8, 16, 32]), mid = fbm([12, 24, 48]), warp = fbm([8, 16]);
  const P = 5, pts = Array.from({ length: P * P }, () => [rnd(), rnd()]);
  const cell = (u, v) => {
    const x = u * P, y = v * P, i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const q = pts[((j + dj + P) % P) * P + (i + di + P) % P], d = Math.hypot(i + di + q[0] - x, j + dj + q[1] - y);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return b - a;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, w = warp(u, v), k = (y * N + x) * 4, wrap = t => ((t % 1) + 1) % 1;
    data[k] = fine(u, v) * 255; data[k + 1] = blot(u, v) * 255;
    data[k + 2] = Math.min(1, cell(wrap(u + w * 0.10), wrap(v + w * 0.10 + 0.05)) * 2.6) * 255; data[k + 3] = mid(u, v) * 255;
  }
  noise = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.generateMipmaps = true; noise.anisotropy = 4; noise.needsUpdate = true;
  return noise;
}

const VERT_HEAD = 'varying vec3 vSp;\n';
const FRAG_HEAD = `varying vec3 vSp; uniform sampler2D surfN; uniform vec4 surfA; uniform vec4 surfB; uniform vec3 surfMoss; uniform vec3 surfSky;
  float surfH = 0., surfWet = 0.;
  vec4 surfTri(vec3 p, vec3 w){ return texture2D(surfN, p.zy)*w.x + texture2D(surfN, p.xz)*w.y + texture2D(surfN, p.xy)*w.z; }\n`;
// surfA：顆粒、斑駁、裂縫、凹凸；surfB：苔、牆腳髒污、水窪、紋理密度
const FRAG_COLOR = `
  {
    vec3 sn = normalize(cross(dFdx(vSp), dFdy(vSp))), sw = pow(abs(sn), vec3(6.)); sw /= sw.x + sw.y + sw.z;
    vec4 nd = surfTri(vSp * .62 * surfB.w, sw), nm = surfTri(vSp * .105 * surfB.w + .37, sw);
    float sfar = 1. - smoothstep(9., 34., length(vViewPosition)), up = smoothstep(.55, .9, sn.y);
    float ck = (1. - smoothstep(.0, .15, nd.b)) * smoothstep(.58, .70, nm.a) * surfA.z * (1. - smoothstep(.0, .06, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)));
    float g = .10 + (nd.r - .5) * surfA.x * (.35 + .65 * sfar) + (nm.g - .5) * surfA.y + (nd.a - .5) * surfA.x * .8;
    diffuseColor.rgb *= clamp(1. + g, .45, 1.6);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 1., .93), clamp((nm.a - .5) * 3., -1., 1.) * surfA.y);
    diffuseColor.rgb *= 1. - ck * (.30 + .25 * sfar);
    // 雨痕：直立面上由上往下的深色長條；牆腳積塵
    float side = 1. - smoothstep(.25, .6, abs(sn.y));
    float streak = texture2D(surfN, vec2((sw.x > sw.z ? vSp.z : vSp.x) * .9, vSp.y * .06)).g;
    diffuseColor.rgb *= 1. - side * surfB.y * (smoothstep(.52, .74, streak) * .30 + (1. - smoothstep(0., .8, vSp.y)) * .22);
    // 苔：長在朝上的面與裂縫旁
    float ms = smoothstep(.54, .70, nm.g + nd.a * .16 - .06 + ck * .2) * (.30 + .70 * up) * surfB.x;
    diffuseColor.rgb = mix(diffuseColor.rgb, surfMoss * (.65 + nd.r * .8), ms);
    // 水窪：只在平地
    #ifdef SURF_WET
      float pool = smoothstep(.565, .60, nm.g + (nd.a - .5) * .05) * smoothstep(.96, .995, sn.y) * (1. - smoothstep(.12, .3, abs(vSp.y)));
      surfWet = pool * surfB.z; diffuseColor.rgb *= 1. - smoothstep(.50, .60, nm.g) * step(.9, sn.y) * .22 * surfB.z - surfWet * .46;
    #endif
    surfH = ((nd.r - .5) * .55 + (nd.a - .5) * .8 - ck * .55 + ms * .35) * surfA.w * sfar * (1. - surfWet);
  }`;
const FRAG_NORMAL = `
  {
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
    float det = dot(px, r1); vec3 gr = sign(det) * (dFdx(surfH) * r1 + dFdy(surfH) * r2);
    normal = normalize(abs(det) * normal - gr);
  }`;
// 水窪反光：以視線角度混入天色，加上往太陽方向的亮痕
const FRAG_WET = `
  #ifdef SURF_WET
  if (surfWet > .01) {
    vec3 V = normalize(vViewPosition), Nw = normalize(nonPerturbedNormal); float f = pow(1. - max(dot(V, Nw), 0.), 3.);
    vec3 rf = reflect(-V, Nw); float glint = 0.;
    #if NUM_DIR_LIGHTS > 0
      glint = pow(max(dot(rf, directionalLights[0].direction), 0.), 60.);
    #endif
    outgoingLight = mix(outgoingLight, surfSky * (.55 + .6 * max(rf.y, 0.)), surfWet * (.06 + .52 * f)) + vec3(1., .62, .34) * glint * surfWet * 1.2;
  }
  #endif`;

/** 替標準材質加上質感。opt：grain 顆粒、blot 斑駁、crack 裂縫、bump 凹凸、moss 苔、dirt 雨痕牆腳、wet 水窪、scale 紋理密度 */
export function addSurface(mat, opt = {}) {
  const o = { grain: 0.34, blot: 0.5, crack: 0.8, bump: 0.03, moss: 0, dirt: 0.8, wet: 0, scale: 1, mossColor: 0x5f7a3c, sky: 0x8d7f96, ...opt };
  const u = {
    surfN: { value: noiseTexture() }, surfA: { value: new THREE.Vector4(o.grain, o.blot, o.crack, o.bump) }, surfB: { value: new THREE.Vector4(o.moss, o.dirt, o.wet, o.scale) },
    surfMoss: { value: new THREE.Color(o.mossColor) }, surfSky: { value: new THREE.Color(o.sky) },
  };
  mat.onBeforeCompile = sh => {
    if (mat.userData.surfOff) return;
    Object.assign(sh.uniforms, u);
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n vSp = position;');
    sh.fragmentShader = (o.wet ? '#define SURF_WET\n' : '') + FRAG_HEAD + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NORMAL)
      .replace('#include <opaque_fragment>', FRAG_WET + '\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => (mat.userData.surfOff ? 'surf-off' : 'surf' + (o.wet ? '-wet' : ''));
  mat.needsUpdate = true;
  return mat;
}
/** 低畫質時關掉（重新編譯成一般材質） */
export function setSurface(mats, on) {
  for (const m of mats) if (!!m.userData.surfOff === on) { m.userData.surfOff = !on; m.needsUpdate = true; }
}
