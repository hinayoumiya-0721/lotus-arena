// 打包成單一 index.html（three、模型、樣式全部內嵌，雙擊即可開啟）
import { build } from 'esbuild';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const missing = { name: 'missing-assets', setup(b) {
  b.onLoad({ filter: /\.(glb|mp3)$/ }, a => existsSync(a.path) ? undefined : { contents: new Uint8Array(0), loader: 'binary' });
  b.onResolve({ filter: /\.(glb|mp3)$/ }, a => ({ path: path.join(a.resolveDir, a.path) }));
} };
// --stubs：用替身模組單獨測試畫面
const stubs = process.argv.includes('--stubs');
const fake = { name: 'stubs', setup(b) {
  if (!stubs) return;
  b.onResolve({ filter: /^\.\.?\/(ui|input|fx|audio|ai|style\/index)\.js$/ }, a => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, a => a.path.includes('style/') ? { contents: 'export default "";' } : { resolveDir: path.join(root, 'src'), contents: `
    import * as THREE from 'three'; import { emptyIntent } from './sim.js';
    const nop = () => new Proxy(function(){}, { get: (t, k) => k === 'then' ? undefined : k === 'settings' ? {} : k === 'shakeOffset' ? new THREE.Vector3() : k === 'shakeRoll' ? 0 : nop(), apply: () => nop(), set: () => true });
    export const createUI = nop, createFX = nop, createAudio = nop;
    export const createAI = (m, i) => { const it = emptyIntent(); return { think: () => { it.yaw = m.fighters[i].yaw; Object.assign(it, window.__ai || {}); return it; } }; };
    export const createInput = () => ({ ...nop, poll: () => { const i = Object.assign({ moveX: 0, moveY: 0, lookX: 0, lookY: 0 }, window.__in || {}); window.__in = { ...window.__in, ...Object.fromEntries(Object.keys(i).filter(k => /Pressed|look/.test(k)).map(k => [k, 0])) }; return i; }, setActive() {}, lock() {}, unlock() {}, setCharacter() {} });` });
} };
const out = process.argv.find(a => a.startsWith('--out='))?.slice(6) || 'index.html';
const r = await build({ entryPoints: [path.join(root, 'src/main.js')], bundle: true, minify: !process.argv.includes('--dev'), format: 'iife', target: 'es2022', write: false,
  loader: { '.glb': 'binary', '.mp3': 'binary', '.css': 'text', '.json': 'json', '.webp': 'dataurl' }, plugins: [fake, missing], legalComments: 'none', logLevel: 'warning' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const html = readFileSync(path.join(root, 'src/index.html'), 'utf8').replace('<!--BUNDLE-->', () => '<script>' + js + '</script>');
writeFileSync(path.join(root, out), html);
console.log(out, (html.length / 1e6).toFixed(2), 'MB');
