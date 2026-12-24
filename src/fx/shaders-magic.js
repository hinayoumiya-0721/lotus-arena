// 特效著色器：眼罩老師的空間技能與新宿
import { FRAG_COMMON } from './shaders.js';

// ============================================================ 擴充版著色器（眼罩老師：空間擠壓與精準幾何）
// 每種效果有少量固定名額，各自一個網格；參數放 uniforms，時間由 update 累計。uLevel=0 時不畫任何東西。
// 配色集中在這裡：PULL 拉力＝墨青綠、PUSH 推力＝銅金、INK 坍縮＝近黑、LINE＝白。
export const SPACE = { PULL: [0.004, 0.165, 0.150], PULL_HI: [0.10, 0.66, 0.58], PUSH: [0.56, 0.155, 0.022], PUSH_HI: [0.86, 0.36, 0.085], INK: [0.004, 0.010, 0.012] };
const SPACE_GLSL = /* glsl */`
  uniform vec3 PULL, PULL_HI, PUSH, PUSH_HI, INK;
  const vec3 LINE = vec3(0.96, 0.98, 0.97);
  float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n2(vec2 x) {
    vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  vec4 over(vec4 top, vec4 under) { return top + under * (1.0 - top.a); }
  // 固定粗細（像素）的細線；d 為到線的距離，密到畫不下時自動淡掉
  float hair(float d, float px) { float w = max(fwidth(d), 1e-5); return (1.0 - smoothstep(px * 0.5, px * 0.5 + 1.0, abs(d) / w)); }
  float grid(float v, float px) { float w = max(fwidth(v), 1e-5), d = abs(fract(v - 0.5) - 0.5) / w; return (1.0 - smoothstep(px * 0.5, px * 0.5 + 1.0, d)) * (1.0 - smoothstep(0.25, 0.6, w)); }
`;

// ---- 多邊形壓力環（實例化，所有技能共用） ----
export const POLY_VERT = /* glsl */`
  attribute vec4 q0; // 位置、出生
  attribute vec4 q1; // 法線（零向量＝面向鏡頭）、壽命
  attribute vec4 q2; // 顏色、透明度
  attribute vec4 q3; // 起始半徑、結束半徑、角度、角速度
  attribute vec4 q4; // 邊數、線寬（像素）、沿法線移動速度、薄膜強度
  uniform float uTime;
  varying vec2 vP; varying vec4 vC; varying vec4 vF;
  #include <fog_pars_vertex>
  void main() {
    float age = uTime - q0.w, k = age / q1.w;
    vP = vec2(0.0); vC = vec4(0.0); vF = vec4(0.0);
    #ifdef USE_FOG
      vFogDepth = 0.0;
    #endif
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (k < 0.0 || k >= 1.0) return;
    float e = 1.0 - pow(1.0 - k, 3.0);
    if (q3.y < q3.x) e = k * k;                      // 向內收縮的環越縮越快
    float r = mix(q3.x, q3.y, e), a = q3.z + q3.w * age, c = cos(a), s = sin(a);
    vec2 o = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * 2.0 * r / 0.9;
    vec4 mv;
    if (dot(q1.xyz, q1.xyz) < 0.01) { mv = viewMatrix * vec4(q0.xyz, 1.0); mv.xy += o; }
    else {
      vec3 n = normalize(q1.xyz), t = normalize(abs(n.y) > 0.9 ? cross(n, vec3(0.0, 0.0, 1.0)) : cross(vec3(0.0, 1.0, 0.0), n));
      mv = viewMatrix * vec4(q0.xyz + n * (0.02 + q4.z * age) + t * o.x + cross(n, t) * o.y, 1.0);
    }
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
    gl_Position = projectionMatrix * mv;
    vP = position.xy * 2.0; vC = q2; vF = vec4(q4.x, q4.y, q4.w, k);
  }
`;
export const POLY_FRAG = /* glsl */`
  varying vec2 vP; varying vec4 vC; varying vec4 vF;
  ${FRAG_COMMON}
  ${SPACE_GLSL}
  void main() {
    float seg = 6.2831853 / max(vF.x, 3.0), a = atan(vP.y, vP.x), r = length(vP);
    float d = cos(floor(0.5 + a / seg) * seg - a) * r / cos(seg * 0.5) ;   // 頂點在半徑 1 的正多邊形
    float fade = 1.0 - vF.w * vF.w, x = d - 0.9;
    float line = hair(x, vF.y), inner = hair(d - 0.80, 1.0) * 0.45;
    // 折射感薄膜：環內側一段漸層，兩側明暗相反
    float film = smoothstep(0.52, 0.90, d) * (1.0 - smoothstep(0.90, 0.915, d)) * vF.z;
    vec4 o = emitColor(mix(vC.rgb, LINE, smoothstep(-0.7, 0.7, vP.y - vP.x) * 0.6), film * 0.5 * vC.a * fade, 0.0);
    o = over(emitColor(vC.rgb, max(line, inner) * vC.a * fade, 0.05), o);
    if (o.a < 0.004) discard;
    gl_FragColor = o;
  }
`;

// ---- 斥力衝擊：往前飛的彎曲壓力面 ----
export const ORB_VERT = /* glsl */`
  uniform vec3 uPos, uDir;
  uniform float uLevel, uSize, uT;
  attribute vec3 info;  // 層（0 鼓面、1~3 六角環）、六角距離 0..1、邊上的位置
  varying vec3 vI, vN, vV;
  varying float vGrow;
  #include <fog_pars_vertex>
  void main() {
    vec3 n = normalize(uDir), t = normalize(abs(n.y) > 0.9 ? cross(n, vec3(0.0, 0.0, 1.0)) : cross(vec3(0.0, 1.0, 0.0), n)), b = cross(n, t);
    float L = info.x, near = clamp(dot(uPos - cameraPosition, uPos - cameraPosition) / 9.0, 0.0, 1.0);
    float size = uSize * mix(0.45, 1.0, near);            // 剛離手時就在眼前，先小後大
    float an = L * 0.18 * sin(uT * 5.0 + L) , c = cos(an), s = sin(an);
    vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * (1.0 + 0.05 * sin(uT * 38.0 - L * 1.6));
    float r2 = dot(q, q);
    float push = L < 0.5 ? 0.06 * sin(sqrt(r2) * 16.0 - uT * 60.0) * (1.0 - r2) : -0.30 * (L - 1.0);
    vec3 p = uPos + (t * q.x + b * q.y + n * (0.30 - 0.42 * r2 + push)) * size;   // 中央往前鼓、邊緣往後彎
    vI = info; vGrow = r2;
    vN = normalize(n + (t * q.x + b * q.y) * 0.84); vV = cameraPosition - p;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
    gl_Position = uLevel > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
  }
`;
export const ORB_FRAG = /* glsl */`
  uniform float uT;
  varying vec3 vI, vN, vV;
  varying float vGrow;
  ${FRAG_COMMON}
  ${SPACE_GLSL}
  void main() {
    vec4 o;
    if (vI.x < 0.5) {
      // 鼓面：幾乎透明，靠明暗相反的波紋與邊緣表現折射
      float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
      float w = sin(vI.y * 20.0 - uT * 60.0);
      o = emitColor(mix(INK, LINE, step(0.0, w)), 0.05 + 0.15 * abs(w) + 0.35 * f * f, 0.0);
      o = over(emitColor(LINE, grid(vI.y * 4.0 - uT * 8.0, 1.3) * 0.75, 0.05), o);
    } else {
      float L = vI.x - 1.0;                                  // 前環近白、後環銅金
      float e = min(vI.y, 1.0 - vI.y);
      float edge = 1.0 - smoothstep(0.10, 0.22, e);
      vec3 c = mix(LINE, mix(PUSH_HI, PUSH, L * 0.5), smoothstep(0.0, 0.6, L));
      float a = mix(0.38, 1.0, edge) * (1.0 - 0.18 * L);
      o = emitColor(c, a, 0.04);
      o = over(emitColor(INK, (1.0 - smoothstep(0.08 - fwidth(e), 0.08 + fwidth(e), e)) * 0.8 * (1.0 - smoothstep(0.12, 0.35, fwidth(e))), 0.0), o);   // 深色細邊，亮背景上也看得清
    }
    if (o.a < 0.004) discard;
    gl_FragColor = o;
  }
`;

// ---- 緩衝場 ----
export const SHIELD_VERT = /* glsl */`
  uniform vec3 uPos;
  uniform float uLevel, uSize, uT;
  uniform vec4 uHit;       // 受擊方向、經過秒數
  attribute vec3 center;   // 所屬六角格的中心方向（也是該格法線）
  attribute vec2 info;     // 到格邊的比例（0 中心 1 邊）、亂數
  varying vec3 vN, vV, vI; // vI：邊緣、亂數、受擊強度
  varying float vZ, vShow;
  #include <fog_pars_vertex>
  void main() {
    float order = (1.0 - abs(center.y)) * 0.45 + info.y * 0.15;   // 由上下兩極往腰線合攏
    float open = clamp((uLevel - order) / 0.4, 0.0, 1.0);
    open = open * open * (3.0 - 2.0 * open);
    float d = acos(clamp(dot(center, uHit.xyz), -1.0, 1.0));
    float q = (d - uHit.w * 2.6) * 3.6;                            // 漣漪走得慢：力道在場內被拖住
    float hit = uHit.w < 0.95 ? exp(-q * q) * (1.0 - uHit.w / 0.95) : 0.0;
    vec3 p = center + (position - center) * open * (1.0 - 0.30 * hit);
    p = uPos + p * (1.0 - 0.13 * hit + 0.18 * (1.0 - open)) * uSize;
    vN = center; vI = vec3(info, hit); vShow = open;
    vV = cameraPosition - p;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    vZ = -mv.z / max(length(mv.xyz), 1e-4);  // 與視線正前方的夾角餘弦
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
    gl_Position = uLevel > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
  }
`;
export const SHIELD_FRAG = /* glsl */`
  uniform float uT, uFp;
  varying vec3 vN, vV, vI;
  varying float vZ, vShow;
  ${FRAG_COMMON}
  ${SPACE_GLSL}
  void main() {
    float aa = fwidth(vI.x) * 1.5;
    float rim = smoothstep(0.93 - aa, 0.95, vI.x);
    float echo = hair(fract(vI.x * 0.999 + uT * 0.35 + vI.y) - 0.5, 1.0);   // 每格內緩慢外擴的同心六角
    vec4 o;
    if (uFp > 0.5) {
      // 第一人稱：只在視野邊緣留淡淡格線，正中央透明
      float edge = 1.0 - smoothstep(0.62, 0.86, vZ);
      float a = edge * (0.03 + 0.26 * rim + 0.08 * echo) + vI.z * (0.05 + 0.32 * rim) * (1.0 - smoothstep(0.90, 0.985, vZ));
      o = emitColor(mix(PULL_HI, LINE, clamp(rim * 0.6 + vI.z, 0.0, 1.0)), min(a, 0.32) * vShow, 0.1);
    } else {
      float f = 1.0 - abs(dot(normalize(vN), normalize(vV))), back = gl_FrontFacing ? 1.0 : 0.35;
      float fres = pow(f, 2.2);
      o = emitColor(mix(PULL_HI, LINE, 0.25 + 0.5 * vI.z), (0.05 + 0.05 * vI.y + 0.42 * fres + 0.16 * vI.z) * back * vShow, 0.05);
      o = over(emitColor(PULL, rim * (0.25 + 0.45 * fres) * back * vShow, 0.0), o);
      o = over(emitColor(LINE, clamp((echo * (0.16 + 0.5 * fres) + smoothstep(0.965 - aa, 0.975, vI.x) * (0.45 + 0.4 * f) + rim * vI.z) * back, 0.0, 1.0) * vShow, 0.05), o);
    }
    if (max(o.a, o.g) < 0.004) discard;
    gl_FragColor = o;
  }
`;

// ---- 資訊過載：等高線與刻度網格 ----
export const TIDE_VERT = /* glsl */`
  uniform vec3 uPos;
  uniform float uLevel, uSize, uR;   // uR：目前展開比例 0..1
  attribute float part;  // 0 地面圓盤 1~3 直立刻度圈
  varying vec3 vQ;       // 圓盤：xz 比例；刻度圈：角度、高度公尺
  varying vec2 vW;       // part、該圈半徑公尺
  #include <fog_pars_vertex>
  void main() {
    vec3 p = uPos;
    vW = vec2(part, 0.0);
    if (part < 0.5) {
      p += vec3(position.x * uSize, 0.045, position.z * uSize); vQ = vec3(position.x, position.z, 0.0);
    } else {
      float r = uSize * uR * (part < 1.5 ? 1.0 : part < 2.5 ? 0.62 : 0.28), h = (part < 1.5 ? 1.15 : part < 2.5 ? 0.55 : 0.32) * min(uR * 1.6, 1.0);
      p += vec3(position.x * r, 0.03 + position.y * h, position.z * r);
      vQ = vec3(atan(position.z, position.x), position.y * h, position.y); vW.y = r;
    }
    vec4 mv = viewMatrix * vec4(p, 1.0);
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
    gl_Position = uLevel > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
  }
`;
export const TIDE_FRAG = /* glsl */`
  uniform float uT, uLevel, uSize, uR, uQ;
  varying vec3 vQ;
  varying vec2 vW;
  ${FRAG_COMMON}
  ${SPACE_GLSL}
  // 3×5 點陣數字
  float digit(vec2 p, float n) {
    if (p.x < 0.0 || p.x >= 1.0 || p.y < 0.0 || p.y >= 1.0) return 0.0;
    int k = int(n), m = k == 0 ? 31599 : k == 1 ? 11415 : k == 2 ? 29671 : k == 3 ? 29647 : k == 4 ? 23497 : k == 5 ? 31183 : k == 6 ? 31215 : k == 7 ? 29257 : k == 8 ? 31727 : 31695;
    int i = 14 - (int((1.0 - p.y) * 5.0) * 3 + int(p.x * 3.0));
    return float((m >> i) & 1);
  }
  void main() {
    vec4 o;
    if (vW.x < 0.5) {
      float r = length(vQ.xy), m = r * uSize, a = atan(vQ.y, vQ.x);
      if (r > uR || uR <= 0.0) discard;
      vec2 p = vQ.xy * uSize;
      float squeeze = r / uR;                                          // 網格隨邊界一起被撐開、擠回
      vec2 g = p / mix(1.0, uR, 0.75);
      o = emitColor(vec3(0.80, 0.86, 0.84), 0.46 * (1.0 - 0.45 * squeeze), 0.0);
      // 地形等高線：每五條一條粗線
      float hgt = n2(p * 0.42 + uT * 0.10) * 5.0 + (uQ > 0.5 ? n2(p * 1.05 - uT * 0.13) * 1.6 : 0.0) + squeeze * 2.5 - uT * 0.9;
      float ct = max(grid(hgt * 1.0, 1.2) * 0.75, grid(hgt * 0.2, 2.2));
      o = over(emitColor(PULL, ct * 0.95, 0.0), o);
      // 方格與刻度
      float gl = max(grid(g.x * 0.5, 1.0), grid(g.y * 0.5, 1.0));
      o = over(emitColor(LINE, gl * 0.65, 0.0), o);
      vec2 dg = g * 1.7, cell = floor(dg), q = fract(dg); q.y = 1.0 - q.y;
      float lit = step(0.74, h2(cell + 3.0)), d = digit((q - vec2(0.12, 0.16)) * vec2(3.4, 2.2), floor(h2(cell + floor(uT * 4.0 + h2(cell) * 4.0) * 7.0) * 9.99))
        + digit((q - vec2(0.50, 0.16)) * vec2(3.4, 2.2), floor(h2(cell + 50.0 + floor(uT * 7.0) * 3.0) * 9.99));
      o = over(emitColor(INK, d * lit * 0.7 * (1.0 - smoothstep(0.10, 0.35, fwidth(dg.x) * 3.0)), 0.0), o);
      o = over(emitColor(LINE, 1.0 - smoothstep(0.0, 0.10, abs(m - uSize * uR + 0.08)), 0.1), o);
    } else {
      // 直立的刻度尺：短、中、長刻線，沒有底色，不遮對手
      float n = vW.x < 1.5 ? 180.0 : vW.x < 2.5 ? 120.0 : 60.0, dirn = vW.x > 1.5 && vW.x < 2.5 ? -1.0 : 1.0;
      float u = (vQ.x / 6.2831853 + 0.5 + dirn * uT * 0.015) * n, id = floor(u + 0.5);
      float len = mod(id, 10.0) < 0.5 ? 1.0 : mod(id, 5.0) < 0.5 ? 0.62 : 0.30;
      float tick = grid(u, 1.6) * step(vQ.z, len), base = hair(vQ.y - 0.03, 2.0);
      o = emitColor(mod(id, 10.0) < 0.5 ? LINE : mix(PULL_HI, LINE, 0.55), max(tick * 0.85, base), 0.05);
      o = over(emitColor(LINE, 0.05 * (1.0 - vQ.z), 0.0), o);
    }
    o *= uLevel;
    if (o.a < 0.004) discard;
    gl_FragColor = o;
  }
`;

// ---- 坍縮波：多角柱光束 ----
export const MOON_VERT = /* glsl */`
  uniform vec3 uFrom, uTo;
  uniform float uLevel, uT, uK;
  attribute vec4 info;   // 0 內柱／1 外框／2 起點封面、面上位置 0..1、角度、沿線比例
  varying vec4 vP;       // 種類、面上位置、沿線公尺、封面半徑
  varying vec3 vN, vV;
  #include <fog_pars_vertex>
  void main() {
    vP = vec4(0.0); vN = vec3(0.0, 1.0, 0.0); vV = vN;
    #ifdef USE_FOG
      vFogDepth = 0.0;
    #endif
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vec3 ax = uTo - uFrom;
    float len = length(ax);
    if (uLevel <= 0.0 || len < 0.01) return;
    ax /= len;
    vec3 u = normalize(abs(ax.y) > 0.95 ? cross(ax, vec3(1.0, 0.0, 0.0)) : cross(ax, vec3(0.0, 1.0, 0.0))), w = cross(ax, u);
    float y = info.w * len;
    float d = max(length(uFrom + ax * y - cameraPosition), 0.05), f = d / projectionMatrix[1][1];
    float grow = smoothstep(0.0, 0.10, uK), thin = 1.0 - smoothstep(0.45, 1.0, uK);
    // 內柱突然成形後坍縮成一線；外框由外往內壓縮
    float r = info.x > 0.5 && info.x < 1.5 ? mix(1.25, 0.46, 1.0 - pow(1.0 - min(uK * 1.6, 1.0), 2.0)) * grow * mix(0.35, 1.0, thin) : 0.52 * grow * pow(thin, 0.7);
    r = clamp(r, 0.0, (info.x > 0.5 && info.x < 1.5 ? 0.42 : 0.25) * f);   // 第一人稱時起點就在眼前，限制寬度
    float an = info.z + y * 0.09 * (info.x > 0.5 ? -1.0 : 1.0) + uK * (info.x > 0.5 && info.x < 1.5 ? -1.6 : 1.1);
    vec3 n = u * cos(an) + w * sin(an);
    vec3 p = uFrom + ax * y + n * r * (info.x > 1.5 ? length(position.xy) : 1.0);
    vP = vec4(info.x, info.y, y, length(position.xy)); vN = n; vV = cameraPosition - p;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
    gl_Position = projectionMatrix * mv;
  }
`;
export const MOON_FRAG = /* glsl */`
  uniform float uT, uLevel, uK;   // uK：0 出現 → 1 消失
  varying vec4 vP;
  varying vec3 vN, vV;
  ${FRAG_COMMON}
  ${SPACE_GLSL}
  void main() {
    if (vP.z > 25.0 + uK * 900.0) discard;
    float life = 1.0 - smoothstep(0.72, 1.0, uK), u = vP.y;
    vec4 o = vec4(0.0);
    if (vP.x > 1.5) {
      // 起點封面：黑色六角、白邊、錯位色邊
      o = emitColor(INK, 0.96, 0.0);
      o = over(emitColor(PULL_HI, step(0.74, vP.w) * step(vP.w, 0.82), 0.05), o);
      o = over(emitColor(PUSH_HI, step(0.82, vP.w) * step(vP.w, 0.90), 0.05), o);
      o = over(emitColor(LINE, step(0.90, vP.w), 0.05), o);
    } else if (vP.x > 0.5) {
      // 外框：只有稜線與被壓縮的橫向框線
      float e = max(hair(u, 2.0), hair(u - 1.0, 2.0)), ring = grid(vP.z * 0.55 - uK * 5.0, 1.8);
      o = emitColor(mix(LINE, PUSH_HI, ring * 0.8), max(e * 0.5, ring * 0.7) * smoothstep(1.4, 3.2, length(vV)), 0.05);
    } else {
      float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
      o = emitColor(INK, 0.95, 0.0);
      // 稜線：白色主線，左右各錯開一道青綠與銅金
      o = over(emitColor(PULL_HI, smoothstep(0.78, 0.81, u) * (1.0 - smoothstep(0.90, 0.92, u)), 0.05), o);
      o = over(emitColor(PUSH_HI, smoothstep(0.08, 0.10, u) * (1.0 - smoothstep(0.19, 0.22, u)), 0.05), o);
      o = over(emitColor(LINE, max(1.0 - smoothstep(0.05, 0.07, u), smoothstep(0.93, 0.95, u)), 0.05), o);
      o = over(emitColor(LINE, smoothstep(0.86, 0.98, f) * 0.7, 0.05), o);
    }
    o *= life * uLevel;
    if (o.a < 0.004) discard;
    gl_FragColor = o;
  }
`;

// ---- 引力點 ----
export const WELL_VERT = /* glsl */`
  uniform vec3 uPos;
  uniform float uLevel, uSize, uT, uK;
  attribute vec3 bary;
  attribute vec4 info;   // 種類（0 核心 1 線框殼 2 吸入線）、相位、亂數、—
  varying vec3 vB, vN, vV; varying vec4 vI;
  #include <fog_pars_vertex>
  vec3 spin(vec3 p, float a, float b) { float c = cos(a), s = sin(a); p.xz = vec2(p.x * c - p.z * s, p.x * s + p.z * c); c = cos(b); s = sin(b); p.xy = vec2(p.x * c - p.y * s, p.x * s + p.y * c); return p; }
  void main() {
    vB = bary; vN = vec3(0.0, 1.0, 0.0); vV = vN; vI = vec4(info.xyz, 1.0);
    float close = 1.0 - 0.55 * smoothstep(0.82, 1.0, uK);
    vec3 p; vec4 mv;
    if (info.x < 1.5) {
      float w = info.x < 0.5 ? 0.0 : fract(uT * 0.75 + info.y), s = info.x < 0.5 ? 0.30 + 0.02 * sin(uT * 14.0) : mix(1.0, 0.26, w * w);
      vI.w = info.x < 0.5 ? 1.0 : smoothstep(0.0, 0.2, w) * (1.0 - smoothstep(0.85, 1.0, w));
      float dirn = info.y > 0.3 && info.y < 0.6 ? -1.0 : 1.0;
      vec3 l = spin(position, dirn * (uT * 1.4 + w * w * 4.0 + info.y * 9.0), uT * 0.7 * dirn + w * 2.0);
      p = uPos + l * s * uSize * close; vN = l; vV = cameraPosition - p;
      mv = viewMatrix * vec4(p, 1.0);
    } else {
      // 周圍的直線沿旋入路徑加速被吸進中心
      float w = fract(uT * (0.8 + 0.5 * info.z) + info.y), y = position.y;
      float r1 = mix(2.1, 0.30, w * w), r = r1 + y * (0.18 + 0.75 * w) ;
      float el = (info.z * 2.0 - 1.0) * 0.9, an = info.y * 57.0 + (2.1 - r) * 0.9 * 1.3;
      vec3 l = vec3(cos(an) * cos(el), sin(el), sin(an) * cos(el));
      p = uPos + l * r * uSize * close;
      vec3 side = normalize(cross(l, cameraPosition - p) + vec3(1e-6));
      p += side * position.x * max(0.010, 0.0016 * length(cameraPosition - p));
      vI.w = smoothstep(0.0, 0.25, w) * (1.0 - smoothstep(0.9, 1.0, w)) * (1.0 - 0.8 * y);
      mv = viewMatrix * vec4(p, 1.0);
    }
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
    gl_Position = uLevel > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
  }
`;
export const WELL_FRAG = /* glsl */`
  uniform float uLevel;
  varying vec3 vB, vN, vV; varying vec4 vI;
  ${FRAG_COMMON}
  ${SPACE_GLSL}
  void main() {
    vec4 o;
    if (vI.x > 1.5) o = emitColor(mix(PULL, LINE, step(0.55, vI.z)), vI.w * 0.9, 0.0);
    else {
      float e = min(vB.x, min(vB.y, vB.z)), w = fwidth(e);
      float line = 1.0 - smoothstep(1.0, 2.0, e / w), f = 1.0 - abs(dot(normalize(vN), normalize(vV))), back = gl_FrontFacing ? 1.0 : 0.45;
      if (vI.x < 0.5) { o = emitColor(INK, 0.95, 0.0); o = over(emitColor(LINE, line, 0.05), o); }
      else {
        o = emitColor(PULL, (0.04 + 0.26 * f * f) * vI.w * back, 0.0);
        o = over(emitColor(PULL, (1.0 - smoothstep(2.5, 3.5, e / w)) * vI.w * back * 0.95, 0.0), o);
        o = over(emitColor(mix(PULL_HI, LINE, 0.35), line * vI.w * back, 0.05), o);
      }
    }
    o *= uLevel;
    if (o.a < 0.004) discard;
    gl_FragColor = o;
  }
`;
