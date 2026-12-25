// 共用核心：畫布、算圖器、攝影機、音效與對戰狀態（其他檔案都從這裡取用，這裡不引用它們）
import css from '../style/index.js';
import * as THREE from 'three';
import { createAudio } from '../audio.js';
import shinjukuBgm from '../../assets/shinjuku-bgm.mp3';
import lotusBgm from '../../assets/lotus-bgm.mp3';
import { PHASE } from '../rules.js';
import layout from '../layout.json';
import layoutShinjuku from '../layout-shinjuku.json';
import layoutSand from '../layout-sand.json';
import layoutRift from '../layout-rift.json';
import { TRAINING_LAYOUT } from '../training.js';
import { emptyIntent } from '../sim.js';
import { newInput } from '../netplay.js';

export const DEBUG = location.hash.includes('debug');
document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
export const canvas = document.getElementById('game'), uiRoot = document.getElementById('ui');
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { uiRoot.innerHTML = '<p style="color:#fff;font:18px sans-serif;padding:2em">這個瀏覽器無法啟用 WebGL，請改用新版 Chrome、Edge 或 Safari。</p>'; throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.autoClear = false;
export const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 900);
export const audio = createAudio();
export const defaultShinjukuBgm = shinjukuBgm?.byteLength ? new Blob([shinjukuBgm], { type: 'audio/mpeg' }) : null;
if (defaultShinjukuBgm) audio.setCustomMusic(defaultShinjukuBgm, 'shinjuku');
export const defaultLotusBgm = lotusBgm?.byteLength ? new Blob([lotusBgm], { type: 'audio/mpeg' }) : null;
if (defaultLotusBgm) audio.setCustomMusic(defaultLotusBgm, 'battle');

export const G = { mode: 'loading', phase: PHASE.SELECT, phaseT: 0, rule: 'duel', role: null, series: null, brains: [], spots: [], match: null, me: 0, char: 'nailong', difficulty: 'normal', view: 'fp', blend: 0, yaw: 0, pitch: 0, acc: 0, timeScale: 1, hitstop: 0, paused: false, ended: false, fov: 75, dip: 0, dipV: 0, roll: 0, walk: 0, kick: 0, pending: {}, look: { x: 0, y: 0 }, freeCam: null };
export const gltfs = {};
export const EDGES = ['primaryPressed', 'primaryReleased', 'secondaryPressed', 'shiftPressed', 'ePressed', 'fPressed', 'gPressed', 'rPressed', 'swapPressed', 'slot'];
export const LAYOUTS = { lotus: layout, shinjuku: layoutShinjuku, sand_citadel: layoutSand, emerald_rift: layoutRift, training: TRAINING_LAYOUT }, fields = {}, vms = {}, menuPool = {};
export const nadeMeshes = new Map();
export const intents = [0, 1, 2, 3].map(emptyIntent);
export const me = () => G.match.fighters[G.me], foe = () => G.match.other(me()), others = () => G.match.fighters.filter(f => f.index !== G.me),
  foes = () => others().filter(f => !G.match.ally(f, me())), mates = () => others().filter(f => G.match.ally(f, me()));      // mates：2v2 的隊友
// 會被多個檔案改寫的狀態集中放這裡
export const live = { actors: [], auras: [], vm: null, laserSnd: null, bgTick: null, remote: newInput(), outbox: newInput(), replica: null, sendT: 0, snapT: 0, heardT: 0 };   // remote 以後為線上：對手的輸入、待送的輸入、客方的戰況
export let ui = null, input = null, online = null;                      // 介面、操作、線上大廳：開機時由 main.js 建立一次
export const setUI = v => { ui = v; }, setInput = v => { input = v; }, setOnline = v => { online = v; };
