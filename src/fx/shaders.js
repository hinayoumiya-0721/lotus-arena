// 特效著色器：粒子、光束、震波、殘影

// ============================================================ 著色器
export const FRAG_COMMON = /* glsl */`
  #include <fog_pars_fragment>
  float fogKeep() {
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        return exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        return 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
      #endif
    #else
      return 1.0;
    #endif
  }
  // 輸出：先轉成螢幕色彩再預乘；add 越大越接近純加亮（也越不受色調映射去飽和）
  vec4 emitColor(vec3 col, float a, float add) {
    vec3 c = col;
    #ifdef TONE_MAPPING
      c = mix(toneMapping(col), col, step(0.05, add));
    #endif
    c = linearToOutputTexel(vec4(clamp(c, 0.0, 1.0), 1.0)).rgb;
    a = clamp(a, 0.0, 1.0) * fogKeep();
    return vec4(c * a, a * (1.0 - add));
  }
`;

export const PARTICLE_VERT = /* glsl */`
  attribute vec4 a0; // 位置、出生時間
  attribute vec4 a1; // 速度（PLANE 模式為法線）、壽命
  attribute vec4 a2; // 顏色、透明度
  attribute vec4 a3; // 起始大小、結束大小、角度、角速度
  attribute vec4 a4; // 圖格、模式、加亮比例、阻力
  attribute vec4 a5; // 垂直加速度、長寬比（BILLBOARD 為朝鏡頭偏移）、淡入比例、侵蝕量
  uniform float uTime;
  varying vec2 vUv;
  varying vec2 vScr;
  varying vec4 vCol;
  varying vec3 vFx; // 加亮、侵蝕臨界、是否為塵團
  #include <fog_pars_vertex>
  void main() {
    float age = uTime - a0.w;
    float k = age / a1.w;
    vUv = vec2(0.0); vScr = vec2(0.0); vCol = vec4(0.0); vFx = vec3(0.0);
    #ifdef USE_FOG
      vFogDepth = 0.0;
    #endif
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (k < 0.0 || k >= 1.0) return;

    float mode = a4.y, drag = a4.w;
    float ease = 1.0 - pow(1.0 - k, 3.0);
    float s = mix(a3.x, a3.y, ease);
    float rot = a3.z + a3.w * (drag > 0.0 ? (1.0 - exp(-drag * age)) / drag : age);
    float cr = cos(rot), sr = sin(rot);
    vec2 c = position.xy;                       // -0.5..0.5
    vec2 rc = vec2(c.x * cr - c.y * sr, c.x * sr + c.y * cr);
    vec3 p = a0.xyz;
    float nearFade = 1.0;
    vec4 mv;

    if (mode > 1.5) {
      vec3 n = normalize(a1.xyz);
      vec3 t = normalize(abs(n.y) > 0.9 ? cross(n, vec3(0.0, 0.0, 1.0)) : cross(vec3(0.0, 1.0, 0.0), n));
      vec3 b = cross(n, t);
      p += n * 0.02 + (t * rc.x + b * rc.y) * s;
      mv = viewMatrix * vec4(p, 1.0);
    } else {
      float e = drag > 0.0 ? exp(-drag * age) : 1.0;
      p += a1.xyz * (drag > 0.0 ? (1.0 - e) / drag : age);
      p.y += 0.5 * a5.x * age * age;
      if (mode > 0.5) {
        vec3 vel = a1.xyz * e; vel.y += a5.x * age;
        vec3 ax = normalize(vel + vec3(1e-5, 2e-5, 1e-5));
        vec3 side = cross(ax, cameraPosition - p);
        side = normalize(side + vec3(1e-6));
        float d = max(-(viewMatrix * vec4(p, 1.0)).z, 0.05);
        s = max(s, d * 0.0035);                 // 遠處仍看得到細光條
        s = min(s, d * 0.35);
        p += side * (c.x * s) + ax * (c.y * s * a5.y);
        mv = viewMatrix * vec4(p, 1.0);
      } else {
        vec3 toCam = cameraPosition - p;
        p += toCam * min(a5.y / max(length(toCam), 0.001), 0.5);
        mv = viewMatrix * vec4(p, 1.0);
        float d = max(-mv.z, 0.0);
        if (a5.w > 0.0) nearFade = smoothstep(0.35, 1.5, d); // 塵團貼臉時淡出，避免整個畫面被遮住
        else s = min(s, d * 1.1);
        mv.xy += rc * s;
      }
    }
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
    gl_Position = projectionMatrix * mv;
    if (mode < 0.5) {
      // 只把深度往鏡頭推近，避免大張圖片插進地面時出現直線切口
      float bias = min(s * (a5.w > 0.0 ? 0.45 : 0.8), 1.8);
      float near = projectionMatrix[3][2] / (projectionMatrix[2][2] - 1.0);
      vec4 q = projectionMatrix * vec4(mv.xy, min(mv.z + bias, max(mv.z, -near * 1.1)), 1.0);
      gl_Position.z = q.z / q.w * gl_Position.w;
    }

    vec2 cell = vec2(mod(a4.x, 4.0), floor(a4.x / 4.0));
    vUv = (cell + vec2(c.x + 0.5, 0.5 - c.y) * 0.984 + 0.008) * 0.25;
    vScr = rc * 2.0;
    float fin = a5.z > 0.0 ? smoothstep(0.0, a5.z, k) : 1.0;
    float fout = a5.w > 0.0 ? 1.0 - smoothstep(0.75, 1.0, k) : (mode > 1.5 && a4.z < 0.05 ? 1.0 - smoothstep(0.6, 1.0, k) : 1.0 - k * k);
    vCol = vec4(a2.rgb, a2.a * fin * fout * nearFade);
    vFx = vec3(a4.z, mix(0.12, 0.8, k * k) * step(0.001, a5.w), step(0.001, a5.w));
  }
`;

export const PARTICLE_FRAG = /* glsl */`
  uniform sampler2D uMap;
  uniform vec3 uSunView;
  varying vec2 vUv;
  varying vec2 vScr;
  varying vec4 vCol;
  varying vec3 vFx;
  ${FRAG_COMMON}
  void main() {
    vec4 t = texture2D(uMap, vUv);
    vec3 col; float a;
    if (vFx.z > 0.5) {
      // 塵團：高度場侵蝕 + 假球面三段明暗
      float body = smoothstep(vFx.y, vFx.y + 0.1, t.r);
      a = body * vCol.a;
      float r2 = min(dot(vScr, vScr) * 1.5, 1.0);
      vec3 n = normalize(vec3(vScr * 1.25, sqrt(1.0 - r2 * 0.92)));
      float lit = dot(n, uSunView) * 0.55 + 0.45 + (t.r - 0.55) * 0.55;
      float band = 0.5 * smoothstep(0.30, 0.42, lit) + 0.5 * smoothstep(0.62, 0.74, lit);
      vec3 sh = vCol.rgb * vec3(0.66, 0.55, 0.52);
      col = mix(sh, vCol.rgb * 1.32, band);
    } else {
      a = t.r * vCol.a;
      col = mix(vCol.rgb, vec3(1.0, 0.985, 0.93), clamp(t.g, 0.0, 1.0) * step(0.05, vFx.x));
      a = max(a, t.g * vCol.a * step(0.05, vFx.x));
    }
    if (a < 0.004) discard;
    gl_FragColor = emitColor(col, a, vFx.x);
  }
`;

export const BEAM_VERT = /* glsl */`
  attribute vec4 b0; // 起點、出生
  attribute vec4 b1; // 終點、壽命
  attribute vec4 b2; // 顏色、透明度
  attribute vec4 b3; // 半寬、種類（1 光痕 2 煙線 3 螺旋 4 彈頭）、相位、蓄力
  uniform float uTime;
  varying vec4 vP;   // 橫向、沿線距離、壽命比例、種類
  varying vec4 vCol;
  varying vec4 vQ;   // 相位、蓄力、沿線比例、半寬
  #include <fog_pars_vertex>
  void main() {
    float age = uTime - b0.w, k = age / b1.w;
    vP = vec4(0.0); vCol = vec4(0.0); vQ = vec4(0.0);
    #ifdef USE_FOG
      vFogDepth = 0.0;
    #endif
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (k < 0.0 || k >= 1.0) return;
    vec3 ax = b1.xyz - b0.xyz;
    float len = length(ax);
    if (len < 0.001) return;
    ax /= len;
    vec3 p = mix(b0.xyz, b1.xyz, position.y);
    vec3 side = cross(ax, cameraPosition - b0.xyz);
    float sl = length(side);
    side = sl > 1e-4 ? side / sl : vec3(1.0, 0.0, 0.0);
    float d = max(-(viewMatrix * vec4(p, 1.0)).z, 0.05);
    float f = d / projectionMatrix[1][1];       // 該深度下半個畫面高的公尺數
    float w = b3.x;
    float kind = b3.y;
    if (kind > 1.5 && kind < 2.5) w *= 1.0 + 2.2 * k;
    float mn = kind < 0.5 ? 0.020 + 0.012 * b3.w : (kind < 1.5 ? 0.022 : 0.010);
    float mx = kind < 0.5 ? 0.055 : (kind < 1.5 ? 0.16 : 0.12);
    if (kind > 3.5) { mn = 0.0022; mx = 0.012; } else if (kind > 1.5 && kind < 2.5) { mn = 0.0025; mx = 0.05; }
    w = clamp(w, mn * f, mx * f);
    p += side * position.x * w;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
    gl_Position = projectionMatrix * mv;
    vP = vec4(position.x * w, position.y * len, k, kind); // 寬度沿線變化，須在片段著色器除以半寬才不會出現鋸齒扭曲
    vCol = b2;
    vQ = vec4(b3.z, b3.w, position.y, w);
  }
`;

export const BEAM_FRAG = /* glsl */`
  varying vec4 vP;
  varying vec4 vCol;
  varying vec4 vQ;
  ${FRAG_COMMON}
  void main() {
    float sx = vP.x / max(vQ.w, 1e-5);
    float x = abs(sx), k = vP.z, a, add;
    vec3 col = vCol.rgb;
    float edge = 1.0 - smoothstep(0.75, 1.0, x);
    if (vP.w < 0.5) {
      a = 0.0; add = 0.0;
    } else if (vP.w < 1.5) {
      // 彈道：粗白芯迅速變細，尾端先消失
      float thin = pow(1.0 - k, 1.4);
      float core = 1.0 - smoothstep(0.26 * thin, 0.26 * thin + 0.07, x);
      float glow = exp(-x * x * mix(2.2, 7.0, k)) * edge;
      float tail = smoothstep(k * 1.5 - 0.55, k * 1.5 - 0.1, vQ.z + 0.02);
      a = max(core * thin * 1.3, glow * 0.95 * (1.0 - k)) * tail;
      col = mix(col, vec3(1.0, 0.97, 0.88), core * (1.0 - k * 0.6));
      add = mix(0.22, 0.15, core);
    } else if (vP.w < 2.5) {
      // 煙線
      float n = sin(vP.y * 2.1 + vQ.x) * 0.5 + sin(vP.y * 5.3 + vQ.x * 2.3 + k * 3.0) * 0.3;
      float w = 0.55 + 0.35 * n;
      float body = 1.0 - smoothstep(w * 0.5, w, abs(sx + n * 0.35 * k));
      a = body * 0.55 * (1.0 - k) * smoothstep(0.0, 0.1, k) * smoothstep(-0.15, 0.25, n + 1.0 - k * 1.7);
      add = 0.0;
    } else if (vP.w > 3.5) {
      // 彈頭：一小段亮痕從槍口飛到落點，經過後就沒有東西擋住人物
      float back = k * vQ.y - vP.y;
      float s = 1.0 - clamp(back / vQ.x, 0.0, 1.0);
      float seg = step(0.0, back) * step(back, vQ.x);
      a = seg * s * s * (1.0 - smoothstep(0.25 + 0.6 * s, 0.4 + 0.6 * s, x));
      col = mix(col, vec3(1.0, 0.98, 0.92), smoothstep(0.55, 1.0, s));
      add = 0.2;
    } else {
      // 強化彈的雙螺旋金線
      float ph = vP.y * 3.4 - k * 16.0;
      float amp = 0.62 + 0.2 * k;
      float l1 = 1.0 - smoothstep(0.05, 0.15, abs(sx - sin(ph) * amp));
      float l2 = 1.0 - smoothstep(0.05, 0.15, abs(sx + sin(ph) * amp));
      a = max(l1, l2) * pow(1.0 - k, 1.2) * (1.0 - smoothstep(0.3, 0.8, fwidth(ph))); // 沿視線看時螺旋會擠成雜紋，淡掉
      add = 0.35;
    }
    a *= vCol.a;
    if (a < 0.004) discard;
    gl_FragColor = emitColor(col, a, add);
  }
`;

export const SHOCK_VERT = /* glsl */`
  attribute float part;  // 0 地面 1 塵牆
  attribute vec4 s0;     // 中心、出生
  attribute vec4 s1;     // 半徑、壽命、角度、塵牆高度
  uniform float uTime;
  varying vec3 vL;       // 地面：xz 比例；塵牆：角度、高度
  varying vec3 vK;       // 壽命秒數、波前比例、part
  #include <fog_pars_vertex>
  void main() {
    float age = uTime - s0.w;
    vL = vec3(0.0); vK = vec3(0.0);
    #ifdef USE_FOG
      vFogDepth = 0.0;
    #endif
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (age < 0.0 || age >= s1.y) return;
    float w = clamp(age / 0.55, 0.0, 1.0);
    float front = 1.0 - pow(1.0 - w, 2.4);
    vec3 p = s0.xyz;
    if (part < 0.5) {
      float c = cos(s1.z), s = sin(s1.z);
      vec2 q = position.xz * 1.08;
      p.xz += vec2(q.x * c - q.y * s, q.x * s + q.y * c) * s1.x;
      p.y += 0.03;
      vL = vec3(q, 0.0);
    } else {
      if (w >= 1.0) return;
      float h = s1.w * sin(min(w * 1.25 + 0.12, 1.0) * 3.14159) ;
      float r = s1.x * (front * 0.97 + position.y * 0.05 * (1.0 + w));
      p += vec3(position.x * r, position.y * h, position.z * r);
      vL = vec3(atan(position.z, position.x), position.y, 0.0);
    }
    vec4 mv = viewMatrix * vec4(p, 1.0);
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
    gl_Position = projectionMatrix * mv;
    vK = vec3(age, front, part);
  }
`;

export const SHOCK_FRAG = /* glsl */`
  uniform sampler2D uCrack;
  uniform vec3 uHeat, uRing; uniform vec3 uDust;
  varying vec3 vL;
  varying vec3 vK;
  ${FRAG_COMMON}
  void main() {
    float age = vK.x, front = vK.y;
    float w = clamp(age / 0.55, 0.0, 1.0);
    if (vK.z > 0.5) {
      float an = vL.x, y = vL.y;
      float teeth = 0.62 + 0.20 * abs(fract(an * 3.5014 + 0.3) * 2.0 - 1.0) + 0.16 * abs(fract(an * 8.276 + age * 0.8) * 2.0 - 1.0);
      float body = 1.0 - smoothstep(teeth - 0.05, teeth, y);
      float a = body * mix(0.95, 0.3, y / teeth) * (1.0 - smoothstep(0.45, 1.0, w));
      vec3 c = mix(uDust * 0.7, uDust * 1.3, smoothstep(0.1, 0.75, y / teeth));
      if (a < 0.004) discard;
      gl_FragColor = emitColor(c, a, 0.0);
      return;
    }
    float r = length(vL.xy);
    if (r > 1.06) discard;
    vec3 t = texture2D(uCrack, vL.xy * 0.5 + 0.5).rgb;
    float passed = 1.0 - smoothstep(front - 0.02, front + 0.01, r);
    float fade = 1.0 - smoothstep(0.75, 1.6, age + r * 0.35);
    float edge = 1.0 - smoothstep(0.86, 1.0, r);
    // 裂縫（暗）、石板明暗、熱光
    float crack = smoothstep(0.35, 0.6, t.r) * passed * edge * fade;
    float heat = t.g * passed * edge * (1.0 - smoothstep(0.12, 0.75, age - r * 0.12));
    float slab = (t.b - 0.5) * passed * edge * fade;
    // 波前光環
    float ringA = (1.0 - smoothstep(0.0, 0.05, abs(r - front))) * (1.0 - w * w);
    float trail = smoothstep(front - 0.32, front, r) * step(r, front) * (1.0 - w);
    vec4 o = vec4(0.0);
    vec4 dark = emitColor(vec3(0.045, 0.026, 0.016), crack * 0.92, 0.0);
    vec4 sl = emitColor(slab > 0.0 ? vec3(1.0, 0.86, 0.62) : vec3(0.16, 0.10, 0.07), abs(slab) * 0.42, 0.0);
    vec4 ht = emitColor(uHeat, heat * 0.95, 0.55);
    vec4 rg = emitColor(mix(uRing, vec3(1.0, 0.95, 0.8), ringA), max(ringA, trail * 0.5), 0.35);
    o = sl;
    o = dark + o * (1.0 - dark.a);
    o = ht + o * (1.0 - ht.a);
    o = rg + o * (1.0 - rg.a);
    if (max(o.a, max(o.r, o.g)) < 0.004) discard;
    gl_FragColor = o;
  }
`;

export const GHOST_VERT = /* glsl */`
  #include <common>
  #include <skinning_pars_vertex>
  varying vec3 vN;
  varying vec3 vV;
  varying float vWY;
  #include <fog_pars_vertex>
  void main() {
    #include <beginnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    vec4 wp = modelMatrix * vec4(transformed, 1.0);
    vec4 mvPosition = viewMatrix * wp;
    vN = normalize(normalMatrix * objectNormal);
    vV = -mvPosition.xyz;
    vWY = wp.y;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

export const GHOST_FRAG = /* glsl */`
  uniform vec3 uColor;
  uniform float uK;      // 0 剛出現 → 1 消失
  uniform float uAlpha;
  varying vec3 vN;
  varying vec3 vV;
  varying float vWY;
  ${FRAG_COMMON}
  void main() {
    vec3 v = normalize(vV);
    float f = pow(1.0 - abs(dot(normalize(vN), v)), 1.7);
    // 由下往上的橫條逐漸變細，呈現數位殘影
    float band = abs(fract(vWY * 9.0) * 2.0 - 1.0);
    float cut = smoothstep(uK * 1.15 - 0.2, uK * 1.15, band + 0.02);
    float a = (0.40 + 0.75 * f) * (1.0 - uK * uK) * cut * uAlpha;
    if (a < 0.004) discard;
    vec3 c = mix(uColor, vec3(1.0), f * f * 0.55);
    gl_FragColor = emitColor(c, a, 0.18);
  }
`;
