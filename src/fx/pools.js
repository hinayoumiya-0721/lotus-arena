// 特效物件池：實例緩衝與剛體碎片
import * as THREE from 'three';
import { TAU, rnd, smooth } from './palette.js';

// ============================================================ 動態實例緩衝
export class InstancePool {
  constructor(capacity, vec4s) {
    this.capacity = capacity;
    this.stride = vec4s * 4;
    this.array = new Float32Array(capacity * this.stride);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.array, this.stride, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.range = { start: 0, count: 0 };
    this.lo = 0;
    this.hi = -1;
  }
  attach(geometry, prefix) {
    for (let i = 0; i < this.stride / 4; i++) geometry.setAttribute(prefix + i, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4));
  }
  // 標記第 i 筆需要上傳；three 上傳後會清空 updateRanges，藉此得知要重新累計
  touch(i, n = 1) {
    const b = this.buffer;
    if (b.updateRanges.length === 0) { this.lo = i; this.hi = i + n; b.updateRanges.push(this.range); }
    else { if (i < this.lo) this.lo = i; if (i + n > this.hi) this.hi = i + n; }
    this.range.start = this.lo * this.stride;
    this.range.count = (this.hi - this.lo) * this.stride;
    b.needsUpdate = true;
  }
  // 將出生時間設為極早，等同全部消失
  clear() {
    for (let i = 0; i < this.capacity; i++) { this.array[i * this.stride + 3] = -1e6; this.array[i * this.stride + 7] = 0.001; }
    this.touch(0, this.capacity);
  }
}

// 碎石／花瓣：CPU 模擬的實例網格
export class RigidPool {
  constructor(capacity, geometry, material) {
    this.capacity = capacity;
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceMatrix.array.fill(0);
    this.F = 16; // px py pz vx vy vz ax ay az(轉軸) ang spin size age life floor flutter
    this.d = new Float32Array(capacity * this.F);
    this.next = 0;
    this.high = 0;
    this.mesh.count = 1;
  }
  spawn(px, py, pz, vx, vy, vz, size, life, delay, floor, flutter, color, tint) {
    const i = this.next;
    this.next = (i + 1) % this.capacity;
    const d = this.d, o = i * this.F;
    d[o] = px; d[o + 1] = py; d[o + 2] = pz; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz;
    let ax = Math.random() - 0.5, ay = Math.random() - 0.5, az = Math.random() - 0.5;
    const l = Math.hypot(ax, ay, az) || 1;
    d[o + 6] = ax / l; d[o + 7] = ay / l; d[o + 8] = az / l;
    d[o + 9] = Math.random() * TAU; d[o + 10] = (flutter ? rnd(3, 8) : rnd(8, 20)) * (Math.random() < 0.5 ? -1 : 1);
    d[o + 11] = size; d[o + 12] = -delay; d[o + 13] = life; d[o + 14] = floor; d[o + 15] = flutter;
    const c = this.mesh.instanceColor.array;
    c[i * 3] = color.r * tint; c[i * 3 + 1] = color.g * tint; c[i * 3 + 2] = color.b * tint;
    this.mesh.instanceColor.needsUpdate = true;
    if (i + 1 > this.high) this.high = i + 1;
  }
  update(dt, gravity, time) {
    if (this.high === 0) return;
    const d = this.d, m = this.mesh.instanceMatrix.array, h = Math.min(dt, 0.05);
    let high = 0;
    for (let i = 0; i < this.high; i++) {
      const o = i * this.F, q = i * 16;
      const life = d[o + 13];
      if (life <= 0) continue;
      const age = (d[o + 12] += dt);
      if (age >= life) { d[o + 13] = 0; m.fill(0, q, q + 16); continue; }
      high = i + 1;
      if (age < 0) { m.fill(0, q, q + 16); continue; }
      const fl = d[o + 15];
      if (fl > 0) {
        const k = Math.exp(-2.6 * h);
        d[o + 3] *= k; d[o + 4] = d[o + 4] * k - 1.5 * fl * h; d[o + 5] *= k;
        d[o] += (d[o + 3] + Math.sin(time * 5 + i * 1.7) * 0.35 * fl) * h;
        d[o + 2] += (d[o + 5] + Math.cos(time * 4.3 + i * 2.3) * 0.35 * fl) * h;
      } else {
        d[o + 4] -= gravity * h;
        d[o] += d[o + 3] * h; d[o + 2] += d[o + 5] * h;
      }
      d[o + 1] += d[o + 4] * h;
      d[o + 9] += d[o + 10] * h;
      const fy = d[o + 14] + d[o + 11] * 0.4;
      if (d[o + 1] < fy && d[o + 4] < 0) {
        d[o + 1] = fy;
        if (fl > 0 || d[o + 4] > -1.4) { d[o + 4] = 0; d[o + 3] *= 0.6; d[o + 5] *= 0.6; d[o + 10] *= 0.4; }
        else { d[o + 4] *= -0.42; d[o + 3] *= 0.66; d[o + 5] *= 0.66; d[o + 10] *= 0.7; }
      }
      // 由軸角直接寫出矩陣，避免配置
      const s = d[o + 11] * Math.min(1, age * 22 + 0.25) * smooth(life, life - 0.28, age);
      const a = d[o + 9], c = Math.cos(a), sn = Math.sin(a), t = 1 - c;
      const x = d[o + 6], y = d[o + 7], z = d[o + 8];
      m[q] = (t * x * x + c) * s; m[q + 1] = (t * x * y + sn * z) * s; m[q + 2] = (t * x * z - sn * y) * s; m[q + 3] = 0;
      m[q + 4] = (t * x * y - sn * z) * s; m[q + 5] = (t * y * y + c) * s; m[q + 6] = (t * y * z + sn * x) * s; m[q + 7] = 0;
      m[q + 8] = (t * x * z + sn * y) * s; m[q + 9] = (t * y * z - sn * x) * s; m[q + 10] = (t * z * z + c) * s; m[q + 11] = 0;
      m[q + 12] = d[o]; m[q + 13] = d[o + 1]; m[q + 14] = d[o + 2]; m[q + 15] = 1;
    }
    this.high = high;
    this.mesh.count = Math.max(1, high);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() {
    this.d.fill(0);
    this.mesh.instanceMatrix.array.fill(0);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.high = 0; this.next = 0; this.mesh.count = 1;
  }
}
