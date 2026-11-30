'use strict';
(() => {
// ================= 定数 =================
let W = 960; const H = 540;
const F = 520;              // 焦点距離(px)
const HZ = H * 0.40;        // 地平線
const STREET = 5;           // 通りの半幅(m) — ブニョールの細い通り
const WALK = STREET - 0.9;  // 歩道の内側
const LEN = 240;            // 通りの長さ(m)
const VIEW = 85;            // 描画距離
const MAX_AMMO = 1;          // トマトは1個しか持てない
const FIRE_INTERVAL = 0.28; // 押しっぱなし連投の間隔
const PICK_R = 1.1;
const CROUCH_TIME = 0.5;     // しゃがんで拾う時間         // 自動で拾う距離
const COUNTDOWN = 3;
const BATTLE_DUR = 60;
const CEASE_DUR = 3.5;
const TAU = Math.PI * 2;
const FONT = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Hiragino Sans","Noto Sans JP",sans-serif';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let viewScale = 1;
let SAFE_L = 0, SAFE_R = 0;
function resize() {
  const vv = window.visualViewport;
  const vw = vv ? vv.width : window.innerWidth, vh = vv ? vv.height : window.innerHeight;
  // 横長の画面（スマホ横向き）では描画範囲を横に広げて全画面にする
  W = Math.round(clamp(H * vw / vh, 960, 1300));
  const s = Math.min(vw / W, vh / H);
  const dpr = Math.min(window.devicePixelRatio || 1, window.matchMedia('(pointer: coarse)').matches ? 1.5 : 2);
  canvas.style.width = Math.round(W * s) + 'px';
  canvas.style.height = Math.round(H * s) + 'px';
  canvas.width = Math.floor(W * s * dpr);
  canvas.height = Math.floor(H * s * dpr);
  viewScale = s * dpr;
  const cs = getComputedStyle(document.getElementById('safe'));
  SAFE_L = (parseFloat(cs.paddingLeft) || 0) / s;
  SAFE_R = (parseFloat(cs.paddingRight) || 0) / s;
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);

// ================= ユーティリティ =================
const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const choice = (a) => a[Math.floor(Math.random() * a.length)];
resize();
function hex(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
const mixArr = (A, B, t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
const HAZE = hex('#cfdbe2');
function fogAt(rel) { const f = clamp((rel - 8) / (VIEW - 8), 0, 1); return f * f * (3 - 2 * f) * 0.97; }
function col(c, fog = 0, k = 1) {
  return `rgb(${(c[0] * k * (1 - fog) + HAZE[0] * fog) | 0},${(c[1] * k * (1 - fog) + HAZE[1] * fog) | 0},${(c[2] * k * (1 - fog) + HAZE[2] * fog) | 0})`;
}
const STAIN = hex('#c92a1a'), TOM = hex('#d8261a');
const PAVE = hex('#8f877f'), SIDEW = hex('#b8ad9f'), PULP = hex('#a8231a');
const REDS = ['#d8261a', '#c81e12', '#e8371f', '#b81b10', '#e14a2a'];
const SPLASH = ['#d8261a', '#c81e12', '#e8371f', '#f05a3a', '#b81b10', '#f1d48a'];

function circle(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, Math.max(0.4, r), 0, TAU); ctx.fillStyle = fill; ctx.fill(); }
function ellipse(x, y, rx, ry, fill, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.3, rx), Math.max(0.3, ry), rot, 0, TAU); ctx.fillStyle = fill; ctx.fill(); }
function rrect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)));
  else ctx.rect(x, y, w, h);
}
function limb(ax, ay, bx, by, w, c) { ctx.strokeStyle = c; ctx.lineWidth = Math.max(0.6, w); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
function text(str, x, y, size, color, align = 'center', stroke = 'rgba(0,0,0,.6)') {
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size / 6); ctx.strokeStyle = stroke; ctx.strokeText(str, x, y); }
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}

// ================= カメラ・投影 =================
const cam = { x: 0, z: 0, eye: 1.6, cx: 0, cd: 0, ey: 0, ed: 0 };
// プレイヤーの位置（カメラはその斜め後ろから追う：nazka と同じ肩越し視点）
const pl = { x: 0, z: 0 };
const CAM_BACK = 3.4, CAM_SIDE = 0.9, CAM_H = 1.95;
function followCam() {
  cam.z = pl.z - CAM_BACK;
  cam.x = clamp(pl.x + CAM_SIDE, -STREET + 0.4, STREET - 0.4);
  cam.eye = CAM_H + Math.sin(G.runPhase * 2) * 0.03 * Math.min(1, Math.hypot(G.vel.x, G.vel.z) / 4);
}
const NEAR = 0.3;
// 通りのカーブと起伏（ブニョールの街は谷あいの坂の町）
const curveX = (z) => 7 * Math.sin(z / 60) + 1.5 * Math.sin(z / 23 + 1.3);
const curveD = (z) => (7 / 60) * Math.cos(z / 60) + (1.5 / 23) * Math.cos(z / 23 + 1.3);
const elev = (z) => 2.8 * Math.sin(z / 75 + 0.6) + 0.8 * Math.sin(z / 31);
const elevD = (z) => (2.8 / 75) * Math.cos(z / 75 + 0.6) + (0.8 / 31) * Math.cos(z / 31);
function camSync() { cam.cx = curveX(cam.z); cam.cd = curveD(cam.z); cam.ey = elev(cam.z); cam.ed = elevD(cam.z); }
function proj(x, y, z) {
  let r = z - cam.z;
  if (r < 0.2) r = 0.2;
  const s = F / r, zz = cam.z + r;
  const ox = curveX(zz) - cam.cx - cam.cd * r, oy = elev(zz) - cam.ey - cam.ed * r;
  return { x: W / 2 + (x + ox - cam.x) * s, y: HZ + (cam.eye - y - oy) * s, s };
}
// 奥行き方向に分割して描く（カーブに沿わせるため）
function strips(z0, z1, fn) {
  let z = z0;
  while (z < z1) {
    const nz = Math.min(z1, z + 1.5 + (z - cam.z) * 0.12);
    fn(z, Math.min(z1, nz + 0.25));
    z = nz;
  }
}
const hsh = (i) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
// 壁面に文字を貼る（看板・通り名プレート）
function wallText(sd, x, y0, y1, z0, z1, str, fg, weight = 800) {
  if (Math.min(z0, z1) < cam.z + NEAR + 0.3) return;
  const zl = sd < 0 ? z0 : z1, zr = sd < 0 ? z1 : z0;
  const TL = proj(x, y1, zl), TR = proj(x, y1, zr), BL = proj(x, y0, zl);
  if (Math.abs(TR.x - TL.x) < 10) return;
  ctx.save();
  ctx.transform(TR.x - TL.x, TR.y - TL.y, BL.x - TL.x, BL.y - TL.y, TL.x, TL.y);
  ctx.scale(1 / 200, 1 / 40);
  ctx.font = `${weight} 28px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(str).width;
  ctx.translate(100, 21); ctx.scale(Math.min(1, 184 / w), 1);
  ctx.fillStyle = fg; ctx.fillText(str, 0, 0);
  ctx.restore();
}
function poly(pts, fill) {
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
// 壁面(x=一定)の矩形
function wallRect(x, y1, y2, z1, z2, fill) {
  const n = cam.z + NEAR;
  if (z2 <= n) return;
  if (z1 < n) z1 = n;
  poly([proj(x, y1, z1), proj(x, y2, z1), proj(x, y2, z2), proj(x, y1, z2)], fill);
}
// 直方体（見えている面のみ）
function box3(x0, x1, y0, y1, z0, z1, cf, cs, ct, cb) {
  const n = cam.z + NEAR;
  if (z1 <= n) return;
  const nz0 = Math.max(z0, n);
  if (cam.x > x1 && cs) poly([proj(x1, y0, nz0), proj(x1, y1, nz0), proj(x1, y1, z1), proj(x1, y0, z1)], cs);
  if (cam.x < x0 && cs) poly([proj(x0, y0, nz0), proj(x0, y1, nz0), proj(x0, y1, z1), proj(x0, y0, z1)], cs);
  if (cam.eye > y1 && ct) poly([proj(x0, y1, nz0), proj(x1, y1, nz0), proj(x1, y1, z1), proj(x0, y1, z1)], ct);
  if (cam.eye < y0 && cb) poly([proj(x0, y0, nz0), proj(x1, y0, nz0), proj(x1, y0, z1), proj(x0, y0, z1)], cb);
  if (z0 >= n && cf) poly([proj(x0, y0, z0), proj(x1, y0, z0), proj(x1, y1, z0), proj(x0, y1, z0)], cf);
}

// ================= サウンド =================
const A = { ctx: null, master: null, music: null, muted: false, noise: null, crowd: null, song: { on: false, next: 0, step: 0 } };
function initAudio() {
  if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
  try { A.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  A.master = A.ctx.createGain(); A.master.gain.value = A.muted ? 0 : 0.7; A.master.connect(A.ctx.destination);
  A.music = A.ctx.createGain(); A.music.gain.value = 0.5; A.music.connect(A.master);
  const len = A.ctx.sampleRate * 2, buf = A.ctx.createBuffer(1, len, A.ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  A.noise = buf;
  const src = A.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const f = A.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 750; f.Q.value = 0.6;
  A.crowd = A.ctx.createGain(); A.crowd.gain.value = 0;
  src.connect(f).connect(A.crowd).connect(A.master); src.start();
}
function setCrowd(v) { if (A.crowd) A.crowd.gain.setTargetAtTime(v, A.ctx.currentTime, 0.3); }
function noiseHit(dur, freq, vol, type = 'lowpass', q = 1, when = 0, out = null) {
  if (!A.ctx) return;
  const t = A.ctx.currentTime + Math.max(0, when);
  const src = A.ctx.createBufferSource(); src.buffer = A.noise;
  const f = A.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = A.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out || A.master); src.start(t, rand(0, 1.5)); src.stop(t + dur + 0.05);
}
function tone(freq, dur, vol, type = 'sine', slide = null, when = 0, out = null) {
  if (!A.ctx) return;
  const t = A.ctx.currentTime + Math.max(0, when);
  const o = A.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  const g = A.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out || A.master); o.start(t); o.stop(t + dur + 0.05);
}
const sfx = {
  splat(v = 1) { noiseHit(0.18, 1100, 0.5 * v); tone(170, 0.1, 0.25 * v, 'sine', 50); },
  throw() { noiseHit(0.12, 900, 0.2); noiseHit(0.15, 1800, 0.16, 'bandpass', 1.5, 0.03); },
  whiz() { noiseHit(0.22, 3200, 0.08, 'bandpass', 4); },
  hitme() { noiseHit(0.35, 900, 0.9); noiseHit(0.25, 2500, 0.3, 'bandpass', 1); tone(120, 0.2, 0.45, 'sine', 40); },
  cannon() { tone(80, 1.2, 1.0, 'sine', 25); noiseHit(1.4, 500, 1.0, 'lowpass', 0.5); noiseHit(0.15, 4000, 0.4, 'highpass'); },
  horn() { for (const w of [0, 0.45]) { tone(311, 0.35, 0.1, 'sawtooth', null, w); tone(392, 0.35, 0.1, 'sawtooth', null, w); } },
  foul() { tone(2600, 0.12, 0.12, 'square'); tone(2600, 0.3, 0.12, 'square', null, 0.16); },
  pick() { noiseHit(0.1, 700, 0.3); tone(660, 0.08, 0.08, 'triangle'); tone(990, 0.1, 0.08, 'triangle', null, 0.06); },
  step() { noiseHit(0.06, 500, 0.07); },
  beep() { tone(880, 0.15, 0.15, 'square'); },
  bump() { tone(60, 0.5, 0.8, 'sine', 30); noiseHit(0.4, 300, 0.7); },
};

// ---- BGM：パソドブレ風ブラスバンド（オリジナル曲） ----
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const CH = { Am: [57, 60, 64], E: [56, 59, 64], E7: [56, 59, 62], Dm: [57, 62, 65], A: [57, 61, 64], D: [57, 62, 66] };
const ROOT = { Am: 45, E: 40, E7: 40, Dm: 38, A: 45, D: 38 };
const _ = '-';
const SONG_A = {
  ch: ['Am', 'Am', 'E', 'E', 'E', 'E', 'Am', 'Am', 'Dm', 'Dm', 'Am', 'Am', 'E', 'E', 'Am', 'Am'],
  mel: [[76, _, 81, 83], [84, 83, 81, 80], [83, _, _, 81], [80, 77, 76, _], [74, 76, 77, 80], [83, 81, 80, 77], [76, _, 72, 76], [81, _, _, _],
    [77, _, 74, 77], [81, 79, 77, 76], [76, _, 72, 76], [81, _, 80, 81], [83, _, _, 80], [77, 76, 74, 71], [72, 71, 69, _], [69, _, _, _]],
};
const SONG_B = {
  ch: ['A', 'A', 'E', 'E', 'E', 'E7', 'A', 'A', 'D', 'D', 'A', 'A', 'E', 'E7', 'A', 'A'],
  mel: [[73, _, 76, 81], [85, _, 83, 81], [83, _, 80, 76], [83, _, _, _], [74, 76, 80, 83], [86, _, 83, 80], [81, _, 76, 73], [81, _, _, _],
    [78, _, 81, 86], [86, 85, 83, 81], [81, _, 76, 73], [76, _, 78, 80], [83, _, 81, 80], [78, _, 76, 74], [73, 76, 81, 85], [81, _, _, _]],
};
const EIGHTH = 60 / 124 / 2;
function brass(freq, dur, vol, when) {
  const t = A.ctx.currentTime + Math.max(0, when);
  const f = A.ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 1.2;
  f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(2800, t + 0.05); f.frequency.exponentialRampToValueAtTime(1600, t + dur);
  const g = A.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.03);
  g.gain.setValueAtTime(vol * 0.8, t + Math.max(0.05, dur - 0.06)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);
  const lfo = A.ctx.createOscillator(); lfo.frequency.value = 5.5;
  const lg = A.ctx.createGain(); lg.gain.value = dur > 0.4 ? 9 : 0;
  lfo.connect(lg);
  for (const det of [-7, 7]) {
    const o = A.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = det;
    lg.connect(o.detune); o.connect(f); o.start(t); o.stop(t + dur + 0.1);
  }
  lfo.start(t); lfo.stop(t + dur + 0.1);
  f.connect(g).connect(A.music);
}
function playStep(step, t) {
  const when = t - A.ctx.currentTime;
  const bar = Math.floor(step / 4) % 32, e = step % 4;
  const sec = bar < 16 ? SONG_A : SONG_B, b = bar % 16;
  const chName = sec.ch[b], ch = CH[chName], root = ROOT[chName];
  // チューバ（オン・パ）
  if (e === 0) tone(mtof(root), 0.28, 0.32, 'triangle', null, when, A.music);
  if (e === 2) tone(mtof(root + 7 > 47 ? root - 5 : root + 7), 0.28, 0.28, 'triangle', null, when, A.music);
  if (e === 0 || e === 2) tone(110, 0.12, 0.25, 'sine', 45, when, A.music);
  // 裏拍のブラス刻み＋スネア
  if (e === 1 || e === 3) {
    ch.forEach((n) => tone(mtof(n), 0.1, 0.035, 'square', null, when, A.music));
    noiseHit(0.08, 2200, 0.16, 'bandpass', 0.8, when, A.music);
  }
  // カスタネット（Bセクション）
  if (bar >= 16) { noiseHit(0.025, 4200, 0.12, 'bandpass', 6, when, A.music); if (e % 2) noiseHit(0.02, 4200, 0.08, 'bandpass', 6, when + EIGHTH / 2, A.music); }
  // シンバル
  if (e === 0 && (b === 0 || b === 8)) noiseHit(1.2, 6000, 0.12, 'highpass', 0.5, when, A.music);
  // スネアロール
  if (b === 15 && e >= 2) for (let i = 0; i < 4; i++) noiseHit(0.05, 2200, 0.1 + i * 0.02, 'bandpass', 0.8, when + i * EIGHTH / 4, A.music);
  // メロディ（トランペット）＋ハーモニー
  const m = sec.mel[b][e];
  if (typeof m === 'number') {
    let len = 1;
    while (e + len < 4 && sec.mel[b][e + len] === _) len++;
    const dur = len * EIGHTH * 0.95;
    brass(mtof(m), dur, 0.07, when);
    const pool = [];
    for (let o = -24; o <= 12; o += 12) ch.forEach((n) => pool.push(n + o));
    const harm = Math.max(...pool.filter((n) => n <= m - 3));
    brass(mtof(harm), dur, 0.04, when);
  }
}
function updateMusic() {
  if (!A.ctx || !A.song.on) return;
  if (A.song.next < A.ctx.currentTime) A.song.next = A.ctx.currentTime + 0.05;
  while (A.song.next < A.ctx.currentTime + 0.2) { playStep(A.song.step++, A.song.next); A.song.next += EIGHTH; }
}
function musicOn(restart = true) { if (!A.ctx) return; if (restart || !A.song.on) { A.song.step = 0; A.song.next = 0; } A.song.on = true; }
function musicOff() { A.song.on = false; }

// ================= 街の生成 =================
const WALLS = ['#f4ecdc', '#efe3c8', '#f7f3ea', '#e9d5b0', '#f2dfc4', '#e5cca6', '#eee8dc', '#f1dab8', '#ead9c9', '#f3e6d0', '#e8c9a8'].map(hex);
const PLINTHS = ['#9c9080', '#b1a48f', '#857b6f', '#a68a70', '#8f8a84', '#7d6e60'].map(hex);
const SHUTTERS = ['#3f6b4b', '#2f5d50', '#6b4a2f', '#5b6f3a', '#8a6a45', '#3d5a72', '#7b3a2a'].map(hex);
const BLINDS = ['#d9c9a3', '#cfc2a8', '#b9c4a8', '#e0d6c0', '#c8b08a', '#9fb59a'].map(hex);
const DOORS = ['#5a3b28', '#6e4a2e', '#3e3a36', '#4b3424', '#2f4a3a'].map(hex);
const SIGNS = ['#b33a2a', '#2b5a8a', '#2e7a4b', '#d9a43a'].map(hex);
const STONE = hex('#cdbfa6'), TRIM = hex('#f6f1e7'), DARKWIN = hex('#2a221d'), IRON = hex('#24221f');
const TERRA = hex('#b0603a'), TERRA_D = hex('#6e3b25'), METAL = hex('#8d9196');
let buildings = [], deco = [], spectators = [];
const SHOPS = [['BAR', '#b33a2a'], ['FARMACIA', '#2e8b57'], ['PANADERÍA', '#b5762a'], ['ESTANCO', '#6b4a2a'], ['CAFETERÍA', '#2b5a8a'],
  ['FERRETERÍA', '#555a60'], ['CARNICERÍA', '#9b2c2c'], ['PELUQUERÍA', '#7b4a8a'], ['FRUTERÍA', '#3f7d3a'], ['BAR', '#2b5a8a'],
  ['HELADERÍA', '#3a9ab5'], ['KIOSKO', '#c0392b'], ['TABERNA', '#7a3a20'], ['ULTRAMARINOS', '#5a6b3a']];
const BRICKS = ['#b5653f', '#a85a3a', '#c47a52', '#9c5b3e', '#b8704a'].map(hex);
const TILES = ['#cfe0e6', '#d8e3d2', '#e6dcc8', '#d5dde8'].map(hex);
const CLOTHES = ['#ffffff', '#3a6ea5', '#e05050', '#f2d24a', '#6abf69', '#f4a3c0', '#333333'];
function genCity() {
  buildings = []; deco = []; spectators = [];
  for (const side of [-1, 1]) {
    let z = -14;
    while (z < LEN + 4) {
      const bays = choice([2, 2, 3, 3, 3, 4]), bw = rand(2.7, 3.3), len = bays * bw;
      const r0 = Math.random();
      const facade = r0 < 0.24 ? 'brick' : r0 < 0.32 ? 'tile' : 'stucco';
      const floors = facade === 'brick' ? choice([4, 5, 5, 6]) : choice([3, 3, 4, 4, 4, 5]);
      const r = Math.random();
      const plasticTop = r < 0.45 ? 3.7 : r < 0.85 ? 6.7 : 0;
      const b = { side, z1: z, z2: z + len, bays, bw, floors, h: 3.6 + (floors - 1) * 3 + 0.6, facade,
        wall: facade === 'brick' ? choice(BRICKS) : facade === 'tile' ? choice(TILES) : choice(WALLS),
        plinth: choice(PLINTHS), shutter: choice(SHUTTERS), blind: choice(BLINDS), door: choice(DOORS),
        azulejo: Math.random() < 0.3, plasticTop, lamp: Math.random() < 0.4, ground: [], upper: [], antennas: [],
        plate: Math.random() < 0.3 };
      for (let k = 0; k < bays; k++) {
        const t = choice(['door', 'door', 'shop', 'shop', 'window', 'garage']);
        const shop = choice(SHOPS);
        b.ground.push({ t, label: shop[0], col: hex(shop[1]), num: irand(1, 120) });
      }
      for (let f = 1; f < floors; f++) {
        const row = [], y0 = 3.6 + (f - 1) * 3;
        const balconyRow = Math.random() < 0.65;
        for (let k = 0; k < bays; k++) {
          const covered = plasticTop > y0;
          const bal = !covered && balconyRow;
          const el = { type: bal ? 'balcony' : 'window', blind: Math.random() < 0.2 ? 0 : rand(0.15, 0.85),
            plant: Math.random() < 0.4, open: Math.random() < 0.7, ac: Math.random() < 0.2,
            flag: bal && Math.random() < 0.2 ? choice(['es', 'val', 'es', 'val', 'tomato']) : null,
            laundry: bal && Math.random() < 0.14 ? Array.from({ length: irand(3, 5) }, () => ({ c: choice(CLOTHES), w: rand(0.18, 0.32), h: rand(0.3, 0.6) })) : null };
          if (bal && f <= 2 && Math.random() < 0.32) {
            const zc = z + (k + 0.5) * bw;
            const p = makePerson(side * (STREET - 0.4), zc);
            p.spect = true; p.baseY = y0; p.waterT = rand(2, 9); p.hose = Math.random() < 0.4; p.hoseT = rand(0, 6);
            el.spect = p; spectators.push(p);
          }
          row.push(el);
        }
        b.upper.push(row);
      }
      for (let i = 0; i < irand(0, 3); i++) b.antennas.push({ z: z + rand(0.5, len - 0.5), dish: Math.random() < 0.4, d: rand(1, 3) });
      buildings.push(b);
      z += len;
    }
  }
  buildings.sort((a, b) => b.z1 - a.z1);
  for (let z = 6; z < LEN; z += rand(10, 15)) deco.push({ kind: 'bunting', z, y: rand(7.2, 8.6) });
  for (let z = 12; z < LEN; z += rand(14, 22)) deco.push({ kind: 'cable', z, y: rand(6, 7.5), dz: rand(-2, 2) });
}
// ================= ゲーム状態 =================
let G = null;
let phase = 'title';
const SKINS = ['#f1c9a5', '#e8b996', '#e0ac85', '#c98c62', '#a86d4a', '#8d5a3b', '#f5d5b8'].map(hex);
const HAIRS = ['#2b1d14', '#3b2618', '#4a2f1d', '#8a5a2b', '#c9a066', '#1a1410', '#6b4a35'].map(hex);
const SHORTS = ['#2b4c7e', '#1f2a3a', '#5f7d3a', '#3c3c3c', '#3a6ea5', '#7a2e2e', '#8a7a5a', '#25466b'].map(hex);
const SHIRTS = ['#f7f5ef', '#f7f5ef', '#f7f5ef', '#ffffff', '#eef1f5', '#f2efe4', '#f7f5ef'].map(hex);
const SHOES = ['#eeeeee', '#333333', '#5a6b7d', '#c0392b', '#d9d2c5'].map(hex);
// ================= 人物スプライト（高精細な体をあらかじめ描いてキャッシュ） =================
const COARSE = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
const SPR_U = COARSE ? 84 : 104;
const sprRGB = (a, k = 1) => `rgb(${clamp(a[0] * k, 0, 255) | 0},${clamp(a[1] * k, 0, 255) | 0},${clamp(a[2] * k, 0, 255) | 0})`;
const sprRGBA = (a, al, k = 1) => `rgba(${clamp(a[0] * k, 0, 255) | 0},${clamp(a[1] * k, 0, 255) | 0},${clamp(a[2] * k, 0, 255) | 0},${al})`;
// 筋肉のふくらみに沿った手足（円柱状の陰影つき）
function sLimb(g, ax, ay, bx, by, ws, base, lightK = 1.1) {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, n = ws.length - 1;
  const Lp = [], Rp = [];
  for (let i = 0; i <= n; i++) { const t = i / n, x = ax + dx * t, y = ay + dy * t, w = ws[i] / 2; Lp.push([x + nx * w, y + ny * w]); Rp.push([x - nx * w, y - ny * w]); }
  g.beginPath(); g.moveTo(Lp[0][0], Lp[0][1]);
  for (let i = 1; i < n; i++) g.quadraticCurveTo(Lp[i][0], Lp[i][1], (Lp[i][0] + Lp[i + 1][0]) / 2, (Lp[i][1] + Lp[i + 1][1]) / 2);
  g.lineTo(Lp[n][0], Lp[n][1]);
  const th = Math.atan2(ny, nx);
  g.arc(bx, by, ws[n] / 2, th, th - Math.PI, true);
  for (let i = n - 1; i > 0; i--) g.quadraticCurveTo(Rp[i][0], Rp[i][1], (Rp[i][0] + Rp[i - 1][0]) / 2, (Rp[i][1] + Rp[i - 1][1]) / 2);
  g.lineTo(Rp[0][0], Rp[0][1]);
  g.arc(ax, ay, ws[0] / 2, th - Math.PI, th - 2 * Math.PI, true);
  g.closePath();
  const wm = Math.max(...ws) / 2, mx = (ax + bx) / 2, my = (ay + by) / 2;
  let x1 = mx + nx * wm, y1 = my + ny * wm, x2 = mx - nx * wm, y2 = my - ny * wm;
  if (x1 > x2) { [x1, x2] = [x2, x1]; [y1, y2] = [y2, y1]; }
  const gr = g.createLinearGradient(x1, y1, x2, y2);
  gr.addColorStop(0, sprRGB(base, 0.88)); gr.addColorStop(0.24, sprRGB(base, lightK)); gr.addColorStop(0.55, sprRGB(base, 0.97)); gr.addColorStop(1, sprRGB(base, 0.64));
  g.fillStyle = gr; g.fill();
}
// 胴体の輪郭（スプライトと実行時の染みの両方で使う）
function torsoPath(g, X, Y, lk, d = 0) {
  const B = lk.build, f = lk.female;
  const sw = (f ? 0.17 : 0.2) * B, ch = (f ? 0.165 : 0.188) * B, wa = (f ? 0.12 : 0.145) * B, hp = (f ? 0.168 : 0.155) * B;
  const y = (v) => Y(v - d);
  g.beginPath();
  g.moveTo(X(-0.06), y(1.53));
  g.quadraticCurveTo(X(-sw * 0.7), y(1.5), X(-sw), y(1.43));
  g.quadraticCurveTo(X(-sw - 0.015), y(1.36), X(-ch), y(1.29));
  g.quadraticCurveTo(X(-wa * 0.98), y(1.15), X(-wa), y(1.08));
  g.quadraticCurveTo(X(-hp), y(1.02), X(-hp), y(0.96));
  g.lineTo(X(hp), y(0.96));
  g.quadraticCurveTo(X(hp), y(1.02), X(wa), y(1.08));
  g.quadraticCurveTo(X(wa * 0.98), y(1.15), X(ch), y(1.29));
  g.quadraticCurveTo(X(sw + 0.015), y(1.36), X(sw), y(1.43));
  g.quadraticCurveTo(X(sw * 0.7), y(1.5), X(0.06), y(1.53));
  g.closePath();
}
function poseOf(frame, lk) {
  const B = lk.build, sw = (lk.female ? 0.17 : 0.2) * B;
  const kind = frame.replace(/\d+$/, ''), idx = +(frame.match(/\d+$/) || [0])[0];
  const runN = lk.runN || 4;
  const legs = {}, arms = {};
  for (const s of [-1, 1]) {
    let fw = 0, bk = 0;
    if (kind === 'run') { const q = Math.sin((idx / runN) * TAU + (s > 0 ? 0 : Math.PI)); fw = Math.max(0, q); bk = Math.max(0, -q); }
    let hip = [s * 0.085 * B, 0.9], knee = [s * (0.095 * B + fw * 0.01), 0.5 + fw * 0.15 + bk * 0.02], ank = [s * 0.09, 0.08 + fw * 0.05 + bk * 0.3];
    if (kind === 'crouch') { hip = [s * 0.1 * B, 0.5]; knee = [s * 0.21 * B, 0.47]; ank = [s * 0.13, 0.08]; }
    legs[s] = { hip, knee, ank, bk };
    let a1, a2;
    if (kind === 'cheer') { a1 = idx ? 2.7 : 2.4; a2 = a1 + (idx ? 0.25 : 0.45); }
    else if (kind === 'throw' && s === 1) { a1 = idx ? 2.15 : 2.8; a2 = idx ? 2.25 : 3.85; }
    else if (kind === 'throw') { a1 = 0.5; a2 = 0.85; }
    else if (kind === 'crouch') { a1 = s > 0 ? 0.28 : 0.55; a2 = s > 0 ? 0.12 : 1.0; }
    else if (kind === 'run') { const swg = Math.sin((idx / runN) * TAU + (s > 0 ? Math.PI : 0)) * 0.5; a1 = 0.15 + swg * 0.7; a2 = 0.85 + Math.max(0, swg) * 1.3; }
    else { a1 = 0.13 + idx * 0.05; a2 = 0.4 + idx * 0.08; }
    const sh = [s * (sw - 0.025), 1.42];
    const el = [sh[0] + Math.sin(a1) * s * 0.29, sh[1] - Math.cos(a1) * 0.29];
    const hd = [el[0] + Math.sin(a2) * s * 0.26, el[1] - Math.cos(a2) * 0.26];
    arms[s] = { sh, el, hd };
  }
  return { legs, arms, drop: kind === 'crouch' ? 0.42 : 0, sw };
}
function shoe(g, x, y, u, c, back, sole) {
  const w = 0.088 * u, h = 0.062 * u;
  if (sole) {
    // 後ろに蹴り上げた足の靴底
    g.fillStyle = sprRGB(c, 0.9); g.beginPath(); g.ellipse(x, y + h * 0.2, w * 0.5, h * 0.85, 0, 0, TAU); g.fill();
    g.fillStyle = sprRGB([232, 230, 224]); g.beginPath(); g.ellipse(x, y + h * 0.35, w * 0.42, h * 0.72, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(120,120,120,.6)'; g.lineWidth = Math.max(1, u * 0.004);
    for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(x - w * 0.3, y + h * (0.35 + i * 0.2)); g.lineTo(x + w * 0.3, y + h * (0.35 + i * 0.2)); g.stroke(); }
    return;
  }
  g.fillStyle = sprRGB([236, 236, 232]);
  g.beginPath(); g.ellipse(x, y + h * 0.5, w * 0.58, h * 0.28, 0, 0, TAU); g.fill();
  const gr = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  gr.addColorStop(0, sprRGB(c, 1.08)); gr.addColorStop(0.5, sprRGB(c)); gr.addColorStop(1, sprRGB(c, 0.68));
  g.fillStyle = gr; g.beginPath();
  g.moveTo(x - w * 0.52, y + h * 0.5); g.quadraticCurveTo(x - w * 0.55, y - h * 0.35, x, y - h * 0.4); g.quadraticCurveTo(x + w * 0.55, y - h * 0.35, x + w * 0.52, y + h * 0.5); g.closePath(); g.fill();
  if (back) {
    g.fillStyle = sprRGB(c, 0.75); g.fillRect(x - w * 0.12, y - h * 0.45, w * 0.24, h * 0.35);
  } else {
    g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(x, y + h * 0.28, w * 0.3, h * 0.16, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = Math.max(1, u * 0.006);
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(x - w * 0.14, y - h * 0.2 + i * h * 0.17); g.lineTo(x + w * 0.14, y - h * 0.2 + i * h * 0.17); g.stroke(); }
  }
}
function hand(g, ex, ey, hx, hy, u, skin) {
  const a = Math.atan2(hy - ey, hx - ex);
  const cx = hx + Math.cos(a) * 0.03 * u, cy = hy + Math.sin(a) * 0.03 * u;
  g.fillStyle = sprRGB(skin, 0.95); g.beginPath(); g.ellipse(cx, cy, 0.052 * u, 0.036 * u, a, 0, TAU); g.fill();
  g.fillStyle = sprRGB(skin, 0.85); g.beginPath(); g.ellipse(cx + Math.cos(a) * 0.035 * u, cy + Math.sin(a) * 0.035 * u, 0.03 * u, 0.032 * u, a, 0, TAU); g.fill();
  g.fillStyle = sprRGB(skin, 1.05); g.beginPath(); g.ellipse(cx - Math.sin(a) * 0.028 * u, cy + Math.cos(a) * 0.028 * u, 0.022 * u, 0.012 * u, a + 0.6, 0, TAU); g.fill();
}
function paintBody(g, lk, frame, u, cx, fy, back) {
  const X = (x) => cx + x * u, Y = (y) => fy - y * u;
  const ps = poseOf(frame, lk), B = lk.build, d = ps.drop, sB = Math.sqrt(B);
  const skin = lk.skin;
  g.lineCap = 'round'; g.lineJoin = 'round';
  // ---- 脚（後ろに蹴った脚から描く） ----
  const order = [-1, 1].sort((a, b) => ps.legs[b].bk - ps.legs[a].bk);
  for (const s of order) {
    const L = ps.legs[s];
    const kick = L.bk > 0.3;
    if (kick && !back) shoe(g, X(L.ank[0]), Y(L.ank[1]), u, lk.shoes, false, false);
    sLimb(g, X(L.hip[0]), Y(L.hip[1]), X(L.knee[0]), Y(L.knee[1]), [0.165, 0.16, 0.148, 0.128, 0.106].map((w) => w * u * sB), skin);
    sLimb(g, X(L.knee[0]), Y(L.knee[1]), X(L.ank[0]), Y(L.ank[1]), (back ? [0.104, 0.128, 0.118, 0.086, 0.062] : [0.102, 0.112, 0.1, 0.076, 0.058]).map((w) => w * u * sB), skin);
    if (!back) {
      g.fillStyle = sprRGBA([255, 235, 220], 0.25); g.beginPath(); g.ellipse(X(L.knee[0]) - 0.01 * u, Y(L.knee[1]) + 0.005 * u, 0.035 * u, 0.028 * u, 0, 0, TAU); g.fill();
      g.fillStyle = sprRGBA([150, 80, 70], 0.12); g.beginPath(); g.ellipse(X(L.knee[0]), Y(L.knee[1]) + 0.03 * u, 0.04 * u, 0.015 * u, 0, 0, TAU); g.fill();
    }
    if (lk.socks) sLimb(g, X(L.ank[0]), Y(L.ank[1] + 0.06), X(L.ank[0]), Y(L.ank[1] + 0.005), [0.066 * u, 0.064 * u, 0.062 * u], [240, 240, 236]);
    if (back) shoe(g, X(L.ank[0]), Y(L.ank[1]), u, lk.shoes, true, kick);
    else if (!kick) shoe(g, X(L.ank[0]), Y(L.ank[1]), u, lk.shoes, false, false);
  }
  // ---- ショートパンツ ----
  const wa = (lk.female ? 0.122 : 0.15) * B, hp = (lk.female ? 0.172 : 0.162) * B;
  const hemT = lk.female ? 0.22 : 0.42;
  const hem = {};
  for (const s of [-1, 1]) {
    const L = ps.legs[s];
    const c = [lerp(L.hip[0], L.knee[0], hemT), lerp(L.hip[1], L.knee[1], hemT)];
    const tw = 0.165 * sB * 0.5 + 0.012;
    hem[s] = { o: [c[0] + s * tw, c[1]], i: [c[0] - s * tw, c[1] - 0.01] };
  }
  const shortsPath = () => {
    g.beginPath();
    g.moveTo(X(-wa), Y(1.06 - d));
    g.quadraticCurveTo(X(-hp - 0.01), Y(1.0 - d), X(hem[-1].o[0]), Y(hem[-1].o[1]));
    g.lineTo(X(hem[-1].i[0]), Y(hem[-1].i[1]));
    g.quadraticCurveTo(X(0), Y(ps.legs[1].hip[1] - 0.03), X(hem[1].i[0]), Y(hem[1].i[1]));
    g.lineTo(X(hem[1].o[0]), Y(hem[1].o[1]));
    g.quadraticCurveTo(X(hp + 0.01), Y(1.0 - d), X(wa), Y(1.06 - d));
    g.closePath();
  };
  shortsPath();
  let gr = g.createLinearGradient(X(-hp), 0, X(hp), 0);
  gr.addColorStop(0, sprRGB(lk.shorts, 0.95)); gr.addColorStop(0.3, sprRGB(lk.shorts, 1.12)); gr.addColorStop(0.65, sprRGB(lk.shorts)); gr.addColorStop(1, sprRGB(lk.shorts, 0.66));
  g.fillStyle = gr; g.fill();
  g.save(); shortsPath(); g.clip();
  g.fillStyle = sprRGB(lk.shorts, 0.72); g.fillRect(X(-hp - 0.05), Y(1.07 - d), (hp + 0.05) * 2 * u, 0.045 * u);
  g.strokeStyle = sprRGBA(lk.shorts, 0.9, 0.6); g.lineWidth = Math.max(1, 0.006 * u);
  g.beginPath(); g.moveTo(X(0), Y(1.02 - d)); g.lineTo(X(0), Y(ps.legs[1].hip[1] - 0.04)); g.stroke();
  if (back) { for (const s of [-1, 1]) { g.strokeRect(X(s > 0 ? 0.035 : -0.135), Y(1.0 - d), 0.1 * u, 0.1 * u); } }
  else {
    g.strokeStyle = sprRGBA([240, 240, 235], 0.9); g.lineWidth = Math.max(1, 0.006 * u);
    g.beginPath(); g.moveTo(X(-0.02), Y(1.04 - d)); g.lineTo(X(-0.035), Y(0.97 - d)); g.moveTo(X(0.02), Y(1.04 - d)); g.lineTo(X(0.03), Y(0.96 - d)); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = Math.max(1, 0.008 * u);
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X(s * 0.03), Y(0.88 - d * 0.5)); g.quadraticCurveTo(X(s * 0.08), Y(0.82 - d * 0.5), X(s * 0.06), Y(0.76 - d * 0.5)); g.stroke(); }
  }
  if (lk.stripe) { g.fillStyle = 'rgba(245,245,240,.9)'; for (const s of [-1, 1]) g.fillRect(X(s * (hp - 0.005)) - 0.012 * u, Y(1.0 - d), 0.024 * u, 0.4 * u); }
  g.restore();
  // ---- 胴体 ----
  const shirt = lk.top === 'none' ? skin : mixArr(lk.shirt, skin, 0.08);   // 濡れて少し肌が透ける
  const sw = ps.sw;
  if (lk.top === 'tank' || lk.top === 'none') {
    torsoPath(g, X, Y, lk, d);
    gr = g.createLinearGradient(X(-sw), 0, X(sw), 0);
    gr.addColorStop(0, sprRGB(skin, 0.9)); gr.addColorStop(0.28, sprRGB(skin, 1.08)); gr.addColorStop(0.62, sprRGB(skin, 0.96)); gr.addColorStop(1, sprRGB(skin, 0.68));
    g.fillStyle = gr; g.fill();
  }
  const tankPath = () => {
    g.beginPath();
    const y = (v) => Y(v - d);
    g.moveTo(X(-0.13 * B), y(1.47)); g.lineTo(X(-0.085 * B), y(1.47));
    g.quadraticCurveTo(X(0), y(back ? 1.42 : 1.34), X(0.085 * B), y(1.47)); g.lineTo(X(0.13 * B), y(1.47));
    g.quadraticCurveTo(X(sw - 0.05), y(1.38), X(sw - 0.045), y(1.27));
    g.quadraticCurveTo(X(0.145 * B), y(1.12), X(0.158 * B), y(0.96)); g.lineTo(X(-0.158 * B), y(0.96));
    g.quadraticCurveTo(X(-0.145 * B), y(1.12), X(-sw + 0.045), y(1.27));
    g.quadraticCurveTo(X(-sw + 0.05), y(1.38), X(-0.13 * B), y(1.47));
    g.closePath();
  };
  if (lk.top !== 'none') {
    const path = lk.top === 'tank' ? tankPath : () => torsoPath(g, X, Y, lk, d);
    path();
    gr = g.createLinearGradient(X(-sw), 0, X(sw), 0);
    gr.addColorStop(0, sprRGB(shirt, 0.92)); gr.addColorStop(0.27, sprRGB(shirt, 1.05)); gr.addColorStop(0.62, sprRGB(shirt, 0.95)); gr.addColorStop(1, sprRGB(shirt, 0.7));
    g.fillStyle = gr; g.fill();
  }
  // 胴体の陰影・しわ
  g.save(); torsoPath(g, X, Y, lk, d); g.clip();
  gr = g.createLinearGradient(0, Y(1.5 - d), 0, Y(0.96 - d));
  gr.addColorStop(0, 'rgba(0,0,0,0.06)'); gr.addColorStop(0.15, 'rgba(0,0,0,0)'); gr.addColorStop(0.8, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.2)');
  g.fillStyle = gr; g.fillRect(X(-0.4), Y(1.6 - d), 0.8 * u, 0.7 * u);
  if (lk.top === 'none') {
    for (const s of [-1, 1]) {
      const r = g.createRadialGradient(X(s * 0.08 * B), Y(1.27 - d), 0, X(s * 0.08 * B), Y(1.27 - d), 0.1 * u);
      r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(0.75, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,0.16)');
      g.fillStyle = r; g.beginPath(); g.ellipse(X(s * 0.08 * B), Y(1.31 - d), 0.1 * u, 0.07 * u, 0, 0, Math.PI); g.fill();
      g.fillStyle = sprRGB(skin, 0.6); g.beginPath(); g.arc(X(s * 0.085 * B), Y(1.31 - d), 0.008 * u, 0, TAU); g.fill();
    }
    if (!back) {
      g.strokeStyle = sprRGBA(skin, 0.6, 0.78); g.lineWidth = Math.max(1, 0.007 * u);
      g.beginPath(); g.moveTo(X(0), Y(1.22 - d)); g.lineTo(X(0), Y(1.02 - d));
      for (const yy of [1.17, 1.11, 1.05]) { g.moveTo(X(-0.05), Y(yy - d)); g.quadraticCurveTo(X(0), Y(yy - d + 0.01), X(0.05), Y(yy - d)); }
      g.stroke();
      g.fillStyle = sprRGB(skin, 0.65); g.beginPath(); g.ellipse(X(0), Y(1.03 - d), 0.008 * u, 0.012 * u, 0, 0, TAU); g.fill();
    } else {
      g.strokeStyle = sprRGBA(skin, 0.5, 0.72); g.lineWidth = Math.max(1, 0.01 * u);
      g.beginPath(); g.moveTo(X(0), Y(1.45 - d)); g.lineTo(X(0), Y(1.0 - d)); g.stroke();
    }
  } else {
    g.lineWidth = Math.max(1, 0.009 * u);
    const folds = back
      ? [[-0.13, 1.36, -0.06, 1.27, -0.02, 1.31], [0.13, 1.36, 0.06, 1.27, 0.02, 1.31], [-0.12, 1.12, 0, 1.06, 0.13, 1.1], [0.0, 1.42, 0.01, 1.25, 0.0, 1.08]]
      : [[-0.13, 1.27, -0.02, 1.2, 0.1, 1.14], [-0.1, 1.1, 0, 1.05, 0.12, 1.02], [0.06, 1.38, 0.1, 1.3, 0.07, 1.22], [-0.12, 1.02, -0.06, 1.0, -0.02, 1.03]];
    for (const f of folds) {
      g.strokeStyle = 'rgba(0,0,0,0.12)';
      g.beginPath(); g.moveTo(X(f[0] * B), Y(f[1] - d)); g.quadraticCurveTo(X(f[2] * B), Y(f[3] - d), X(f[4] * B), Y(f[5] - d)); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.22)';
      g.beginPath(); g.moveTo(X(f[0] * B), Y(f[1] - d + 0.012)); g.quadraticCurveTo(X(f[2] * B), Y(f[3] - d + 0.012), X(f[4] * B), Y(f[5] - d + 0.012)); g.stroke();
    }
    if (lk.female && !back) {
      for (const s of [-1, 1]) { const r = g.createRadialGradient(X(s * 0.065), Y(1.29 - d), 0, X(s * 0.065), Y(1.29 - d), 0.075 * u); r.addColorStop(0, 'rgba(255,255,255,0.14)'); r.addColorStop(1, 'rgba(0,0,0,0.0)'); g.fillStyle = r; g.fillRect(X(s * 0.065) - 0.08 * u, Y(1.29 - d) - 0.08 * u, 0.16 * u, 0.16 * u); }
      g.strokeStyle = 'rgba(0,0,0,0.12)'; g.beginPath(); g.moveTo(X(-0.12), Y(1.22 - d)); g.quadraticCurveTo(X(0), Y(1.19 - d), X(0.12), Y(1.22 - d)); g.stroke();
    }
    if (lk.top === 'tee' && !back) {
      g.fillStyle = sprRGB(skin, 0.85); g.beginPath(); g.ellipse(X(0), Y(1.5 - d), 0.062 * u * sB, 0.04 * u, 0, 0, Math.PI); g.fill();
      g.strokeStyle = sprRGB(shirt, 0.8); g.lineWidth = Math.max(1, 0.012 * u);
      g.beginPath(); g.ellipse(X(0), Y(1.5 - d), 0.064 * u * sB, 0.042 * u, 0, 0.1, Math.PI - 0.1); g.stroke();
    }
  }
  g.restore();
  // ---- 腕 ----
  const hands = {};
  for (const s of [-1, 1]) {
    const A = ps.arms[s];
    const sh = [A.sh[0], A.sh[1] - d], el = [A.el[0], A.el[1] - d], hd = [A.hd[0], A.hd[1] - d];
    sLimb(g, X(sh[0]), Y(sh[1]), X(el[0]), Y(el[1]), [0.108, 0.104, 0.09, 0.076].map((w) => w * u * sB), skin);
    sLimb(g, X(el[0]), Y(el[1]), X(hd[0]), Y(hd[1]), [0.078, 0.074, 0.062, 0.05].map((w) => w * u * sB), skin);
    hand(g, X(el[0]), Y(el[1]), X(hd[0]), Y(hd[1]), u, skin);
    if (lk.top === 'tee') {
      const m = [lerp(sh[0], el[0], 0.45), lerp(sh[1], el[1], 0.45)];
      sLimb(g, X(sh[0]), Y(sh[1]), X(m[0]), Y(m[1]), [0.15, 0.142, 0.132].map((w) => w * u * sB), shirt, 1.04);
      g.strokeStyle = sprRGB(shirt, 0.72); g.lineWidth = Math.max(1, 0.008 * u);
      const dx = el[0] - sh[0], dy = el[1] - sh[1], L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
      g.beginPath(); g.moveTo(X(m[0] + nx * 0.065), Y(m[1] + ny * 0.065)); g.lineTo(X(m[0] - nx * 0.065), Y(m[1] - ny * 0.065)); g.stroke();
    }
    hands[s] = hd;
  }
  // ---- 首 ----
  sLimb(g, X(0), Y(1.45 - d), X(0), Y(1.6 - d), [0.092, 0.086, 0.08].map((w) => w * u * sB), skin);
  if (!back) { g.fillStyle = 'rgba(0,0,0,0.14)'; g.beginPath(); g.ellipse(X(0), Y(1.585 - d), 0.045 * u, 0.018 * u, 0, 0, TAU); g.fill(); }
  return hands;
}
function getSprite(lk, frame) {
  let spr = lk.cache[frame];
  if (spr) return spr;
  const u = lk.u;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(1.5 * u); cv.height = Math.ceil(2.35 * u);
  const g = cv.getContext('2d');
  const cx = cv.width / 2, fy = cv.height - 0.05 * u;
  const hands = paintBody(g, lk, frame, u, cx, fy, !!lk.back);
  spr = { cv, cx, fy, u, hands, drop: poseOf(frame, lk).drop };
  lk.cache[frame] = spr;
  return spr;
}
// 見た目のバリエーション（同じ見た目の人は体のスプライトを共有）
const LOOK_FIELDS = ['female', 'skin', 'hair', 'hairStyle', 'top', 'shirt', 'shorts', 'shoes', 'goggles', 'gog', 'head', 'headC', 'beard', 'build', 'socks', 'stripe', 'eye', 'lip'];
function makeLook() {
  const female = Math.random() < 0.4;
  return {
    female, skin: choice(SKINS), hair: choice(HAIRS),
    hairStyle: female ? choice(['long', 'pony', 'bob', 'bun', 'long']) : choice(['short', 'short', 'buzz', 'curly', 'bald', 'short']),
    top: female ? choice(['tee', 'tank', 'tee']) : choice(['tee', 'tee', 'tank', 'none']),
    shirt: choice(SHIRTS), shorts: choice(SHORTS), shoes: choice(SHOES),
    goggles: Math.random() < 0.5, gog: choice(['#58c4ff', '#222222', '#9fe8ff', '#ffcc33']),
    head: Math.random() < 0.18 ? choice(['cap', 'bandana', 'swimcap']) : null, headC: choice(['#d42a1c', '#1f4e8c', '#f2f2f2', '#2e8b57', '#ffcc00']),
    beard: !female && Math.random() < 0.35 ? (Math.random() < 0.4 ? 2 : 1) : 0,
    build: female ? rand(0.9, 1.08) : rand(0.92, 1.22), socks: Math.random() < 0.45, stripe: Math.random() < 0.3,
    eye: choice([hex('#5a3b22'), hex('#3b2a1a'), hex('#4f6b3a'), hex('#3d6a8f'), hex('#6b4a2a')]),
    lip: female ? choice([hex('#c4605a'), hex('#b04a4a'), hex('#c77a6a')]) : mixArr(choice(SKINS), hex('#a05050'), 0.4),
    u: SPR_U, cache: {},
  };
}
const LOOKS = Array.from({ length: COARSE ? 22 : 32 }, makeLook);
const PLAYER_LOOK = { female: false, skin: hex('#e8b996'), hair: hex('#3b2618'), top: 'tee', shirt: hex('#f7f5ef'), shorts: hex('#25466b'), shoes: hex('#d9d2c5'),
  build: 1.05, socks: true, stripe: true, u: COARSE ? 110 : 130, runN: 8, back: true, cache: {} };
const PERSON_FRAMES = ['stand0', 'stand1', 'run0', 'run1', 'run2', 'run3', 'throw0', 'throw1', 'cheer0', 'cheer1', 'crouch0'];
const bakeQueue = [];
for (const f of ['stand0', 'run0', 'run1', 'run2', 'run3', 'run4', 'run5', 'run6', 'run7', 'throw0', 'throw1', 'crouch0']) bakeQueue.push([PLAYER_LOOK, f]);
for (const f of PERSON_FRAMES) for (const lk of LOOKS) bakeQueue.push([lk, f]);
function bakeSome(n) { for (let i = 0; i < n && bakeQueue.length; i++) { const [lk, f] = bakeQueue.shift(); getSprite(lk, f); } }
function makePerson(x, z) {
  const lk = choice(LOOKS);
  const p = {
    kind: 'person', x, z, homeX: x, homeZ: z, hgt: lk.female ? rand(0.9, 0.99) : rand(0.97, 1.07),
    bob: rand(0, 6), bobSp: rand(4, 7), stain: rand(0, 0.12), blots: [], moving: false,
    throwT: rand(1, 6), throwAnim: 0, crouchT: 0, pending: null, hitT: 0, wanderT: rand(1, 4), revenge: false, look: lk,
  };
  for (const f of LOOK_FIELDS) p[f] = lk[f];
  return p;
}
function newWorld() {
  genCity();
  G = {
    t: 0, elapsed: 0, timer: 0, hits: 0, received: 0, thrown: 0, fouls: 0, combo: 0, maxCombo: 0, comboT: 0,
    ammo: 0, crouch: 0, crouchGot: false, crouchHeap: null, holding: false, fireT: 0, throwAnim: 0, aim: { x: W / 2, y: H / 2 }, stun: 0, truckHits: 0, picked: 0, dist: 0,
    vel: { x: 0, z: 0 }, runPhase: 0, noAmmoT: 0,
    persons: [], projs: [], decals: [], wallDecals: [], heaps: [], fx: [], drops: [], floats: [], particles: [],
    trucks: [], truckPlan: [9, 20, 31, 42, 52], level: 0.1, msgs: [], shake: 0, flash: 0, hurt: 0, lastCount: -1,
  };
  cam.x = 0; cam.z = 0; cam.eye = 1.6;
  pl.x = 0; pl.z = 4;
  G.me = { kind: 'me', x: 0, z: 4, skin: hex('#e8b996'), hair: hex('#3b2618'), shorts: hex('#25466b'), shoes: hex('#d9d2c5'), shirt: hex('#f7f5ef'), stain: 0, blots: [] };
  for (let i = 0; i < 125; i++) G.persons.push(makePerson(rand(-WALK + 0.3, WALK - 0.3), rand(4.5, LEN - 4)));
  for (let i = 0; i < 30; i++) G.persons.push(makePerson(rand(-WALK, WALK), rand(LEN - 25, LEN - 3)));
  for (let i = 0; i < 260; i++) addDecal(rand(-WALK, WALK), rand(-5, LEN), rand(0.2, 0.6));
  for (let i = 0; i < 7; i++) addHeap(rand(-3.2, 3.2), rand(6, 34), irand(4, 9));
  // 遠景の群衆（約2万人が集まる祭りの密度を表現）
  G.crowd = [];
  for (let i = 0; i < 480; i++) {
    const st = Math.random();
    G.crowd.push({ kind: 'filler', x: rand(-WALK + 0.2, WALK - 0.2), z: rand(10, LEN), h: rand(0.9, 1.06), sp: rand(3, 7), ph: rand(0, 6), arm: Math.random() < 0.35,
      skin: choice(SKINS), hair: choice(HAIRS), shorts: choice(SHORTS), shirt: mixArr(choice(SHIRTS), STAIN, st < 0.5 ? st : st * 0.6) });
  }
}
function addDecal(x, z, r) {
  G.decals.push({ x: clamp(x, -WALK, WALK), z, r, c: choice(REDS), rot: rand(0, 3) });
  if (G.decals.length > 520) G.decals.shift();
}
function addWallDecal(side, y, z, r) {
  G.wallDecals.push({ side, y, z, r, c: choice(REDS) });
  if (G.wallDecals.length > 150) G.wallDecals.shift();
}
function addHeap(x, z, n) {
  const pts = [];
  for (let i = 0; i < n * 2 + 2; i++) {
    const a = rand(0, TAU), r = Math.sqrt(Math.random()) * 0.42;
    pts.push({ dx: Math.cos(a) * r, dz: Math.sin(a) * r * 0.7, dy: (0.42 - r) * 0.45 + rand(0, 0.05) });
  }
  pts.sort((a, b) => b.dz - a.dz || a.dy - b.dy);
  G.heaps.push({ kind: 'heap', x: clamp(x, -WALK + 0.4, WALK - 0.4), z, n, pts, bob: rand(0, 6) });
  if (G.heaps.length > 60) G.heaps.shift();
}
function addMsg(t, color = '#fff', life = 1.8, big = false) {
  G.msgs = G.msgs.filter((m) => m.t !== t);
  G.msgs.unshift({ t, color, life, max: life, big });
  if (G.msgs.length > 4) G.msgs.pop();
}
function addFloat(x, y, t, color) { G.floats.push({ x, y, t, color, life: 1 }); }
function burst(x, y, n, size, colors, spread = 1, grav = 600) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), sp = rand(60, 260) * spread;
    G.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80 * spread, g: grav, life: rand(0.4, 0.8), r: rand(0.3, 1) * size, c: choice(colors) });
  }
  if (G.particles.length > 600) G.particles.splice(0, G.particles.length - 600);
}

// ================= フェーズ遷移 =================
const $ = (id) => document.getElementById(id);
const screens = ['title', 'rules', 'result'];
function showScreen(id) { screens.forEach((s) => $(s).classList.toggle('hidden', s !== id)); }
const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
const score = () => G.hits + G.received;

function startRules() { initAudio(); phase = 'rules'; showScreen('rules'); musicOn(false); }
function startCountdown() {
  initAudio();
  newWorld();
  phase = 'countdown'; G.timer = 0;
  showScreen(null);
  $('touch').classList.toggle('hidden', !isTouch);
  stick.x = stick.y = stick.mag = 0; G.aim = { x: W / 2, y: H * 0.42 };
  setCrowd(0.05); musicOff();
  spawnTruck(62);
  pl.x = 2.4; pl.z = 4; followCam();
}
function startBattle() {
  phase = 'battle'; G.elapsed = 0; G.flash = 1; G.shake = 0.6;
  sfx.cannon();
  addMsg('11:00 号砲！ トマト合戦スタート！', '#ffe14d', 2.4, true);
  musicOn(true); setCrowd(0.09);
}
function startCease() {
  phase = 'cease'; G.timer = 0; G.flash = 1; G.shake = 0.6; G.holding = false;
  sfx.cannon();
  addMsg('2発目の号砲！ 投げるのをやめろ！', '#ffe14d', 3, true);
  musicOff(); setCrowd(0.12);
}
function showResult() {
  phase = 'result';
  G.holding = false;
  $('touch').classList.add('hidden');
  setCrowd(0.03); musicOn(true);
  const sc = score();
  $('rHits').textContent = G.hits;
  $('rRecv').textContent = G.received;
  $('rTotal').textContent = sc;
  $('rRank').textContent = '称号：' + rankOf(G.hits, G.received);
  const acc = G.thrown ? Math.round((G.hits / G.thrown) * 100) : 0;
  $('rDetail').textContent = `投げた数 ${G.thrown}／命中率 ${acc}%／拾ったトマト ${G.picked}／走った距離 ${Math.round(G.dist)}m／最大コンボ ${G.maxCombo}／反則 ${G.fouls}／トラック衝突 ${G.truckHits}`;
  let best = null;
  try { best = JSON.parse(localStorage.getItem('tomatina-best3') || 'null'); } catch (e) { /* noop */ }
  if (!best || sc > best.score) {
    best = { score: sc, hits: G.hits, received: G.received };
    try { localStorage.setItem('tomatina-best3', JSON.stringify(best)); } catch (e) { /* noop */ }
    $('rRank').textContent += '　🎉自己ベスト！';
  }
  updateBest(best);
  const tv = TRIVIA.slice().sort(() => Math.random() - 0.5).slice(0, 3);
  $('rTrivia').innerHTML = tv.map((t) => `<li>${t}</li>`).join('');
  showScreen('result');
}
function rankOf(h, r) {
  const s = h + r;
  if (s < 10) return '見物の観光客 👀';
  if (s >= 25 && h >= r * 2) return '赤い狙撃手 🎯';
  if (s >= 25 && r >= h * 2) return 'トマトの受け皿 🥫';
  if (s < 25) return '赤シャツ見習い 👕';
  if (s < 40) return 'トマト戦士 ⚔️';
  if (s < 60) return 'ブニョールの英雄 🏅';
  return 'トマティーナの伝説 👑';
}
function updateBest(best) {
  if (best) $('best').textContent = `自己ベスト：合計 ${best.score}（当てた ${best.hits}／受けた ${best.received}）`;
}
const TRIVIA = [
  'ラ・トマティーナはスペイン・バレンシア州の町ブニョールで、毎年8月の最終水曜日に開かれます。',
  '始まりは1945年。パレード中のケンカで、若者たちが八百屋のトマトを投げ合ったのがきっかけと言われています。',
  '1950年代には一時禁止されましたが、住民がトマトを棺に入れて練り歩く「トマトのお葬式」で抗議し、1957年に復活しました。',
  '使われるトマトは毎年100トン以上。祭り用に育てられた、食用には向かないトマトです。',
  'トマトはトラックで運ばれ、荷台から通りに直接ばらまかれます。参加者はそれを拾って投げ合います。',
  '安全のため、トマトは投げる前に潰すのが祭りのルールです。',
  '2013年から参加はチケット制になり、参加者は約2万人に制限されています。',
  '合戦は号砲で始まり、約1時間後の2発目の号砲で終わります。',
  '祭りの後は消防車やホースの放水で街を洗い流します。トマトの酸で石畳がきれいになるとも言われます。',
  '合戦前には、石鹸を塗った柱の上のハムを取る「パロ・ハボン（Palo Jabón）」が行われます。',
  '沿道の建物は、トマトから守るために大きなビニールシートで覆われます。',
  '2002年、スペインの「国際観光祭（Fiesta de Interés Turístico Internacional）」に指定されました。',
];

// ================= 入力 =================
const keys = {};
const stick = { x: 0, y: 0, mag: 0 };
const AIM_SENS = 1.5;
let throwPointer = null, aimPointer = null, aimLast = { x: 0, y: 0 };
let stickPointer = null, stickOrigin = { x: 0, y: 0 }, firePointer = null;
const inPlay = () => phase === 'battle' || phase === 'cease';

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
  const first = !keys[k];
  keys[k] = true;
  if (!first) return;
  if (k === 'm') toggleMute();
  if (k === 'enter') {
    if (phase === 'title') startRules();
    else if (phase === 'rules' || phase === 'result') startCountdown();
  }
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (G) G.holding = false; });

function toLogical(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
}
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// ---- 入力（PC：マウス／スマホ：nazka と同じく 左45%＝移動スティック、右＝スワイプで照準、右下＝投げるボタン） ----
const joyEl = $('joy'), knob = $('knob');
const STICK_R = 55;
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  if (e.pointerType === 'touch') {
    if (!inPlay() && phase !== 'countdown') return;
    e.preventDefault();
    if (e.clientX < window.innerWidth * 0.45 && stickPointer === null) {
      stickPointer = e.pointerId; stickOrigin = { x: e.clientX, y: e.clientY };
      joyEl.style.left = e.clientX + 'px'; joyEl.style.top = e.clientY + 'px'; joyEl.classList.add('on');
    } else if (aimPointer === null) {
      aimPointer = e.pointerId; aimLast = { x: e.clientX, y: e.clientY };
    }
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    return;
  }
  if (!inPlay()) return;
  G.aim = toLogical(e);
  throwPointer = e.pointerId;
  G.holding = true; G.fireT = 0;   // 押した瞬間に投げる（押しっぱなしで連投）
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
});
canvas.addEventListener('pointermove', (e) => {
  if (!G) return;
  if (e.pointerId === stickPointer) {
    let dx = (e.clientX - stickOrigin.x) / STICK_R, dy = (e.clientY - stickOrigin.y) / STICK_R;
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    stick.x = dx; stick.y = dy; stick.mag = Math.min(1, m);
    knob.style.transform = `translate(${dx * 40}px,${dy * 40}px)`;
    return;
  }
  if (e.pointerId === aimPointer) {
    const r = canvas.getBoundingClientRect();
    const k = (W / r.width) * AIM_SENS;
    G.aim.x = clamp(G.aim.x + (e.clientX - aimLast.x) * k, 20, W - 20);
    G.aim.y = clamp(G.aim.y + (e.clientY - aimLast.y) * k, 20, H - 20);
    aimLast = { x: e.clientX, y: e.clientY };
    return;
  }
  if (e.pointerType === 'mouse' || e.pointerId === throwPointer) G.aim = toLogical(e);
});
const endPointer = (e) => {
  if (e.pointerId === throwPointer) { throwPointer = null; if (G) G.holding = false; }
  if (e.pointerId === aimPointer) aimPointer = null;
  if (e.pointerId === stickPointer) {
    stickPointer = null; stick.x = stick.y = stick.mag = 0;
    knob.style.transform = ''; joyEl.classList.remove('on');
  }
};
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);
// ---- 右下の投げるボタン ----
const fireBtn = $('fireBtn');
fireBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault(); initAudio();
  firePointer = e.pointerId; fireBtn.classList.add('on');
  if (G && inPlay()) { G.holding = true; G.fireT = 0; }
  try { fireBtn.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
});
const fireEnd = (e) => {
  if (e.pointerId !== firePointer) return;
  firePointer = null; fireBtn.classList.remove('on'); if (G) G.holding = false;
};
fireBtn.addEventListener('pointerup', fireEnd);
fireBtn.addEventListener('pointercancel', fireEnd);
// ---- 全画面・横画面 ----
function goFullscreen() {
  if (!isTouch) return;
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (req && !document.fullscreenElement) {
    try {
      const pr = req.call(el, { navigationUI: 'hide' });
      if (pr && pr.then) pr.then(() => { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); }).catch(() => {});
    } catch (err) { /* noop */ }
  }
}
$('btnStart').addEventListener('click', () => { goFullscreen(); startRules(); });
$('btnGo').addEventListener('click', () => { goFullscreen(); startCountdown(); });
$('btnRetry').addEventListener('click', () => { goFullscreen(); startCountdown(); });
$('btnShare').addEventListener('click', () => {
  const s = `🍅ラ・トマティーナ🍅 60秒で 当てた${G.hits}／受けた${G.received}（合計${score()}）！ ${location.href}`;
  const done = () => { $('btnShare').textContent = 'コピーしました！'; setTimeout(() => { $('btnShare').textContent = '結果をコピー'; }, 1500); };
  if (navigator.clipboard) navigator.clipboard.writeText(s).then(done, () => {});
});
function toggleMute() {
  A.muted = !A.muted;
  $('mute').textContent = A.muted ? '🔇' : '🔊';
  if (A.master) A.master.gain.value = A.muted ? 0 : 0.7;
}
$('mute').addEventListener('click', (e) => { e.stopPropagation(); initAudio(); toggleMute(); });

// ================= 投げる =================
function pickTarget(sx, sy) {
  let best = null, bestRel = 1e9;
  for (const p of G.persons) {
    const rel = p.z - cam.z;
    if (rel < 0.8 || rel > 60 || rel > bestRel) continue;
    const P = proj(p.x, 0, p.z);
    const u = P.s * p.hgt, hw = Math.max(9, 0.3 * u), top = P.y - 1.85 * u;
    if (sx > P.x - hw && sx < P.x + hw && sy > top - 6 && sy < P.y + 4) { best = p; bestRel = rel; }
  }
  return best;
}
function rayWorld(sx, sy) {
  const dx = (sx - W / 2) / F, dy = (HZ - sy) / F;
  let z = 60, wall = 0;
  if (dy < 0) z = Math.min(z, -cam.eye / dy);
  if (Math.abs(dx) > 1e-4) {
    const side = dx > 0 ? 1 : -1;
    const zw = (side * STREET - cam.x) / dx;
    if (zw > 0 && zw < z) { z = zw; wall = side; }
  }
  return { x: wall ? wall * STREET : cam.x + dx * z, y: wall ? cam.eye + dy * z : 0, z: cam.z + z, wall };
}
// トマトは自動で潰してから投げる
function doThrow() {
  if (G.stun > 0) return;
  if (G.ammo <= 0) {
    if (G.noAmmoT <= 0) { addMsg('トマトがない！ トマトの山に近づくとしゃがんで拾える', '#fff', 1.6); G.noAmmoT = 1.2; }
    return;
  }
  G.ammo--; G.thrown++;
  G.throwAnim = 0.25;
  const foul = phase === 'cease';
  if (foul) { G.fouls++; sfx.foul(); addMsg('反則！ 号砲の後に投げた！', '#ffd54a', 2); }
  const target = pickTarget(G.aim.x, G.aim.y);
  const tp = target ? { x: target.x, y: 1.3, z: target.z } : rayWorld(G.aim.x, G.aim.y);
  const s = { x: pl.x + 0.3, y: 1.85, z: pl.z + 0.2 };
  const dist = Math.hypot(tp.x - s.x, tp.z - s.z);
  G.projs.push({ kind: 'player', sx: s.x, sy: s.y, sz: s.z, tx: tp.x, ty: tp.y, tz: tp.z, x: s.x, y: s.y, z: s.z,
    t: 0, dur: 0.2 + dist * 0.017, arc: 0.3 + dist * 0.035, target, whole: false, wall: tp.wall, spin: rand(0, 6), foul });
  sfx.throw();
}
function enemyThrow(fx, fy, fz) {
  const dist = Math.hypot(fx - pl.x, fz - pl.z);
  const dur = 0.65 + dist * 0.032;
  const lead = Math.random() < 0.55 ? rand(0.5, 1.0) : 0;
  const tx = clamp(pl.x + G.vel.x * dur * lead + rand(-0.55, 0.55), -WALK, WALK);
  const tz = pl.z + G.vel.z * dur * lead + rand(-0.5, 0.5);
  G.projs.push({ kind: 'enemy', sx: fx, sy: fy, sz: fz, tx, ty: 1.3, tz, x: fx, y: fy, z: fz,
    t: 0, dur, arc: 0.4 + dist * 0.04, spin: rand(0, 6), whole: false });
}
function ambientThrow(from) {
  const cands = G.persons.filter((p) => p !== from && Math.abs(p.z - from.z) < 14 && p.z - cam.z > 0.8);
  if (!cands.length) return;
  const to = choice(cands);
  G.projs.push({ kind: 'amb', sx: from.x, sy: 1.9, sz: from.z, tx: to.x, ty: 1.3, tz: to.z, x: from.x, y: 1.9, z: from.z,
    t: 0, dur: 0.4 + Math.abs(to.z - from.z) * 0.03 + Math.abs(to.x - from.x) * 0.05, arc: 0.6, target: to, spin: rand(0, 6), whole: false });
}
function hitPerson(per, pr) {
  per.stain = Math.min(1, per.stain + 0.15);
  per.hitT = 0.5;
  per.blots.push({ dx: rand(-0.17, 0.17), dy: rand(1.02, 1.42), r: rand(0.06, 0.12) });
  if (per.blots.length > 10) per.blots.shift();
  const rel = per.z - cam.z;
  const sp = proj(per.x, 1.35, per.z);
  if (rel > 0.5) burst(sp.x, sp.y, pr.kind === 'player' ? 14 : 5, Math.max(2, sp.s * 0.06), SPLASH, Math.min(1.2, sp.s / 60));
  addDecal(per.x + rand(-0.4, 0.4), per.z + rand(-0.3, 0.3), rand(0.2, 0.45));
  if (pr.kind !== 'player') { if (rel < 15 && rel > 0) sfx.splat(0.12); return; }
  sfx.splat(clamp(1.3 - rel / 40, 0.35, 1));
  if (pr.foul) { addFloat(sp.x, sp.y - 20, '反則', '#ffd54a'); return; }
  G.hits++;
  G.combo++; G.comboT = 2.6; G.maxCombo = Math.max(G.maxCombo, G.combo);
  addFloat(sp.x, sp.y - 20, G.combo > 1 ? `HIT! ×${G.combo}` : 'HIT!', '#fff');
  if (G.combo % 5 === 0) addMsg(`${G.combo}連続ヒット！ ¡Olé!`, '#ffe14d', 1.4);
  if (Math.random() < 0.6) { per.throwT = Math.min(per.throwT, rand(0.4, 1.1)); per.revenge = true; }
}
// 被弾：画面に飛沫が飛び散る
function getHit(pr) {
  G.received++;
  const me = G.me;
  me.stain = Math.min(1, me.stain + 0.06);
  me.blots.push({ dx: rand(-0.16, 0.16), dy: rand(1.02, 1.42), r: rand(0.05, 0.1) });
  if (me.blots.length > 14) me.blots.shift();
  const P = proj(pl.x + rand(-0.1, 0.1), rand(1.2, 1.7), pl.z);
  const ix = P.x, iy = P.y;
  for (let i = 0; i < 45; i++) {
    const a = rand(0, TAU), sp = rand(150, 700);
    const seed = Math.random() < 0.15;
    G.particles.push({ x: ix, y: iy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 200, g: 1300, life: rand(0.35, 0.7), r: seed ? rand(1.5, 3) : rand(3, 10), c: seed ? '#f1d48a' : choice(REDS) });
  }
  G.fx.push({ x: ix, y: iy, life: 0.4, max: 0.4, r: rand(55, 80), rot: rand(0, TAU), spikes: Array.from({ length: 12 }, () => rand(0.55, 1.25)) });
  for (let i = 0; i < 2; i++) {
    G.drops.push({ x: rand(60, W - 60), y: rand(60, H - 120), r: rand(8, 16), vy: rand(20, 70), life: rand(0.6, 1.0), max: 1.0 });
  }
  if (G.drops.length > 10) G.drops.splice(0, G.drops.length - 10);
  G.hurt = 1;
  G.shake = Math.max(G.shake, 0.35);
  sfx.hitme();
  G.floats = G.floats.filter((f) => !f.recv);
  G.floats.push({ x: ix, y: iy - 90, t: `被弾！ ${G.received}`, color: '#ffb3a8', life: 1, recv: true });
  if (G.received % 10 === 0) addMsg(`${G.received}発 受けた！ 真っ赤だ！`, '#ffb3a8', 1.4);
}

// ================= 更新 =================
function update(dt) {
  if (!G) return;
  camSync();
  G.t += dt;
  if (phase === 'countdown') {
    G.timer += dt;
    const c = Math.ceil(COUNTDOWN - G.timer);
    if (c !== G.lastCount && c > 0) { G.lastCount = c; sfx.beep(); }
    if (G.timer >= COUNTDOWN) startBattle();
  } else if (phase === 'battle') {
    G.elapsed += dt;
    if (G.truckPlan.length && G.elapsed >= G.truckPlan[0]) { G.truckPlan.shift(); spawnTruck(rand(60, 75)); }
    if (G.elapsed >= BATTLE_DUR) startCease();
  } else if (phase === 'cease') {
    G.timer += dt;
    if (G.timer >= CEASE_DUR) showResult();
  }
  if (inPlay() || phase === 'countdown') updatePlayer(dt);
  else idleCamera(dt);
  updatePersons(dt);
  updateSpectators(dt);
  updateTrucks(dt);
  updateProjs(dt);
  updateEffects(dt);
}
function idleCamera(dt) {
  // タイトル画面ではゆっくり通りを進む
  cam.z += dt * 1.2;
  if (cam.z > LEN - 60) cam.z = 0;
  cam.x = Math.sin(G.t * 0.2) * 1.2;
  cam.eye = 1.6 + Math.sin(G.t * 2) * 0.01;
}
function updatePlayer(dt) {
  let mx = 0, mz = 0;
  if (keys.a || keys.arrowleft) mx -= 1;
  if (keys.d || keys.arrowright) mx += 1;
  if (keys.w || keys.arrowup) mz += 1;
  if (keys.s || keys.arrowdown) mz -= 1;
  mx = clamp(mx + stick.x, -1, 1); mz = clamp(mz - stick.y, -1, 1);
  const dash = stick.mag > 0.92 || keys.shift ? 1.3 : 1;
  if (G.stun > 0) { G.stun -= dt; mx = mz = 0; }
  if (phase === 'countdown' || G.crouch > 0) mx = mz = 0;
  const vx = mx * 4.3 * dash;
  let vz = (mz > 0 ? 5.8 * mz : mz * 3.8) * dash;
  // 群衆をかき分ける
  for (const p of G.persons) {
    const rel = p.z - pl.z;
    if (rel > -0.5 && rel < 1.0 && Math.abs(p.x - pl.x) < 0.6) {
      if (vz > 0 && rel > 0) vz *= 0.45;
      p.x += (p.x >= pl.x ? 1 : -1) * dt * 2.8; p.homeX = p.x;
    }
    // カメラとプレイヤーの間に入った人はよける
    if (rel > -CAM_BACK - 0.5 && rel <= -0.5 && Math.abs(p.x - lerp(pl.x, cam.x, -rel / CAM_BACK)) < 0.7) {
      p.x += (p.x >= pl.x ? 1 : -1) * dt * 2.2; p.homeX = p.x;
    }
  }
  G.vel.x = lerp(G.vel.x, vx, Math.min(1, dt * 10));
  G.vel.z = lerp(G.vel.z, vz, Math.min(1, dt * 8));
  pl.x = clamp(pl.x + G.vel.x * dt, -WALK + 0.2, WALK - 0.2);
  const oz = pl.z;
  pl.z = clamp(pl.z + G.vel.z * dt, 3.5, LEN - 10);
  G.dist += Math.abs(pl.z - oz);
  G.me.x = pl.x; G.me.z = pl.z;
  const speed = Math.hypot(G.vel.x, G.vel.z);
  const prev = Math.sin(G.runPhase);
  G.runPhase += dt * speed * 2.1;
  if (speed > 1 && Math.sign(Math.sin(G.runPhase)) !== Math.sign(prev)) sfx.step();
  followCam();
  // トマトの山に近づくと、しゃがんで1個だけ拾う
  if (G.crouch > 0) {
    G.crouch -= dt;
    const h = G.crouchHeap;
    if (!G.crouchGot && G.crouch < CROUCH_TIME * 0.45) {
      G.crouchGot = true;
      if (h && h.n > 0) {
        h.n--; G.ammo = 1; G.picked++;
        sfx.pick();
        const Q = proj(pl.x, 2.0, pl.z); addFloat(Q.x, Q.y, '拾った！', '#9cff8a');
      }
    }
  } else if (G.ammo < MAX_AMMO && G.stun <= 0 && inPlay()) {
    for (const h of G.heaps) {
      if (h.n > 0 && Math.hypot(h.x - pl.x, h.z - (pl.z + 0.3)) < PICK_R) {
        G.crouch = CROUCH_TIME; G.crouchGot = false; G.crouchHeap = h; G.holding = G.holding && true;
        break;
      }
    }
  }
  G.heaps = G.heaps.filter((h) => h.n > 0 && h.z > cam.z - 2);
  // 押しっぱなしで連投
  G.fireT -= dt; G.noAmmoT -= dt;
  if (G.throwAnim > 0) G.throwAnim -= dt;
  if (G.holding && inPlay() && G.fireT <= 0 && G.crouch <= 0) { doThrow(); G.fireT = FIRE_INTERVAL; }
  if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; }
}
function updatePersons(dt) {
  const throwing = phase === 'battle';
  const prog = phase === 'battle' ? G.elapsed / BATTLE_DUR : 0;
  const passive = phase === 'title' || phase === 'rules' || phase === 'result';
  for (const p of G.persons) {
    const rel = p.z - pl.z;
    p.wanderT -= dt;
    if (p.wanderT <= 0) {
      p.wanderT = rand(1.5, 4.5);
      p.homeX = clamp(p.x + rand(-1.6, 1.6), -WALK + 0.2, WALK - 0.2);
      p.homeZ = p.z + rand(-1.5, 1.5);
    }
    let tx = p.homeX;
    for (const t of G.trucks) {
      if (t.z < p.z + 6 && t.z + 10 > p.z - 4 && Math.abs(p.x - t.x) < 2.3) tx = t.x + (p.x >= t.x ? 1 : -1) * 2.6;
    }
    tx = clamp(tx, -WALK + 0.1, WALK - 0.1);
    const dx = clamp(tx - p.x, -1, 1) * dt * 3, dz = clamp(p.homeZ - p.z, -1, 1) * dt * 1.2;
    p.x += dx; p.z += dz;
    p.moving = Math.abs(dx) + Math.abs(dz) > dt * 0.6;
    p.bob += dt * p.bobSp * (p.moving ? 1.4 : 1);
    if (p.throwAnim > 0) p.throwAnim -= dt;
    if (p.hitT > 0) p.hitT -= dt;
    if (rel < -8 || rel > 75) continue;
    p.throwT -= dt * (passive ? 0.8 : 1 + prog * 1.3);
    if (p.throwT <= 0) {
      p.throwT = rand(2.5, 6.5);
      if (phase === 'cease' || phase === 'countdown') continue;
      // 足元のトマトをしゃがんで拾ってから投げる
      const atMe = throwing && rel > 2.5 && rel < 28 && (p.revenge || Math.random() < 0.3 + prog * 0.25);
      p.revenge = false;
      p.crouchT = 0.45; p.pending = atMe ? 'me' : 'amb';
    }
    if (p.crouchT > 0) {
      p.crouchT -= dt;
      if (p.crouchT <= 0) {
        p.throwAnim = 0.35;
        if (p.pending === 'me' && inPlay()) enemyThrow(p.x + 0.3, 1.9, p.z);
        else if (p.z - cam.z > 0) ambientThrow(p);
        p.pending = null;
      }
    }
  }
}
function updateSpectators(dt) {
  for (const p of spectators) {
    const rel = p.z - cam.z;
    if (rel < 0 || rel > 60) continue;
    p.bob += dt * p.bobSp;
    p.cheer = Math.sin(G.t * 0.7 + p.bobSp) > 0.2;
    // ホースで通りに水をまく住民
    if (p.hose && rel < 45) {
      p.hoseT += dt;
      if (p.hoseT % 7 < 3.2) {
        const sd = Math.sign(p.x);
        const P = proj(p.x - sd * 0.9, p.baseY + 1.2, p.z);
        for (let i = 0; i < 2; i++) {
          G.particles.push({ x: P.x, y: P.y, vx: -sd * rand(0.9, 1.6) * P.s * 2.2 + rand(-10, 10), vy: rand(-0.4, 0.1) * P.s * 2, g: P.s * 9,
            life: rand(0.5, 0.8), r: rand(0.8, 1.6) * Math.max(1, P.s * 0.03), c: choice(['rgba(190,230,255,.75)', 'rgba(220,244,255,.85)']) });
        }
      }
    }
    p.waterT -= dt;
    if (p.waterT <= 0) {
      p.waterT = rand(4, 10);
      // バルコニーから水をかける
      const P = proj(p.x - Math.sign(p.x) * 0.6, p.baseY + 1.3, p.z);
      for (let i = 0; i < 24; i++) {
        G.particles.push({ x: P.x, y: P.y, vx: -Math.sign(p.x) * rand(20, 120) * P.s / 30 + rand(-20, 20), vy: rand(-60, 20), g: 500,
          life: rand(0.6, 1.1), r: rand(0.6, 1.6) * Math.max(1, P.s * 0.04), c: choice(['rgba(190,230,255,.8)', 'rgba(150,210,250,.7)', 'rgba(230,248,255,.85)']) });
      }
    }
  }
}
function spawnTruck(ahead) {
  const z = Math.min(pl.z + ahead, LEN - 2);
  G.trucks.push({ kind: 'truck', x: rand(-0.6, 0.6), z, speed: 6.5, box: choice(['#d8792a', '#e0a92a', '#2c5f9e', '#c43c2c', '#6d7a84']), cab: choice(['#f2f2ef', '#c8322a', '#2a5ea8', '#e8e2d0']),
    plate: `${irand(1000, 9999)} ${choice(['BCD', 'FGH', 'KLM', 'JNP', 'HTR', 'GZX'])}`, warned: false, dumpD: 0, throwT: 1, hitDone: false,
    riders: [makePerson(0, 0), makePerson(0, 0), makePerson(0, 0)] });
}
function updateTrucks(dt) {
  for (const t of G.trucks) {
    const move = t.speed * dt;
    t.z -= move;
    const rel = t.z - pl.z;
    if (!t.warned && rel < 50) { t.warned = true; sfx.horn(); if (inPlay()) addMsg('トマトのトラックが来たぞ！ 道に落ちたトマトを拾え！', '#ffe14d', 2.2); }
    // 荷台からトマトを道路にばらまく
    t.dumpD += move;
    if (t.dumpD > 3.6) {
      t.dumpD = 0;
      addHeap(t.x + choice([-1, 1]) * rand(0.9, 2.8), t.z + 9.4 + rand(0, 1.2), irand(4, 10));
      for (let i = 0; i < 3; i++) addDecal(t.x + rand(-1.6, 1.6), t.z + rand(8, 10), rand(0.4, 0.9));
      G.level = Math.min(1, G.level + 0.01);
    }
    t.riders.forEach((r, i) => { r.bob += dt * 6; r.throwAnim -= dt; r.x = t.x - 0.8 + i * 0.8; r.z = t.z + 4.5; r.goggles = true; });
    if (phase === 'battle' && rel < 30 && rel > 3) {
      t.throwT -= dt;
      if (t.throwT <= 0) { t.throwT = rand(0.6, 1.3); const r = choice(t.riders); r.throwAnim = 0.35; enemyThrow(r.x, 4.3, r.z); }
    }
    if (inPlay() && !t.hitDone && pl.z > t.z - 0.5 && pl.z < t.z + 9.3 && Math.abs(pl.x - t.x) < 1.75) {
      t.hitDone = true;
      G.truckHits++; G.stun = 2; G.shake = 1; sfx.bump();
      pl.x = clamp(t.x + (pl.x >= t.x ? 1 : -1) * 2.0, -WALK + 0.2, WALK - 0.2);
      addMsg('トラックにぶつかった！ 2秒動けない…', '#ff8a7a', 2.2);
    }
  }
  G.trucks = G.trucks.filter((t) => t.z + 10 > cam.z - 6 && t.z > -30);
}
function updateProjs(dt) {
  for (const pr of G.projs) {
    pr.t += dt / pr.dur;
    if (pr.target) { pr.tx = pr.target.x; pr.tz = pr.target.z; }
    const t = Math.min(1, pr.t);
    pr.x = lerp(pr.sx, pr.tx, t);
    pr.z = lerp(pr.sz, pr.tz, t);
    pr.y = lerp(pr.sy, pr.ty, t) + pr.arc * 4 * t * (1 - t);
    pr.spin += dt * 8;
    if (pr.t >= 1) land(pr);
  }
  G.projs = G.projs.filter((p) => p.t < 1);
}
function land(pr) {
  if (pr.kind === 'enemy') {
    if (inPlay() && Math.hypot(pl.x - pr.tx, pl.z - pr.tz) < 0.72) { getHit(pr); return; }
    addDecal(pr.tx, pr.tz + 0.3, rand(0.2, 0.4));
    if (inPlay()) sfx.whiz();
    return;
  }
  if (pr.target) { hitPerson(pr.target, pr); return; }
  if (pr.wall) {
    if (pr.y > 0 && pr.y < 15) addWallDecal(pr.wall, pr.y, pr.z, rand(0.25, 0.5));
  } else addDecal(pr.x, pr.z, rand(0.2, 0.45));
  const P = proj(pr.x, pr.y, pr.z);
  if (pr.z - cam.z > 0.5) burst(P.x, P.y, 6, Math.max(2, P.s * 0.05), SPLASH, Math.min(1, P.s / 60));
  if (pr.kind === 'player') { sfx.splat(0.3); G.combo = 0; }
  G.level = Math.min(1, G.level + 0.0015);
}
function updateEffects(dt) {
  if (phase === 'battle') G.level = Math.min(1, G.level + dt * 0.005);
  for (const p of G.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.g || 600) * dt; p.life -= dt; }
  G.particles = G.particles.filter((p) => p.life > 0);
  for (const f of G.fx) f.life -= dt;
  G.fx = G.fx.filter((f) => f.life > 0);
  for (const d of G.drops) { d.y += d.vy * dt; d.life -= dt; }
  G.drops = G.drops.filter((d) => d.life > 0);
  for (const f of G.floats) { f.y -= 40 * dt; f.life -= dt; }
  G.floats = G.floats.filter((f) => f.life > 0);
  for (const m of G.msgs) m.life -= dt;
  G.msgs = G.msgs.filter((m) => m.life > 0);
  G.shake = Math.max(0, G.shake - dt);
  G.flash = Math.max(0, G.flash - dt * 1.5);
  G.hurt = Math.max(0, G.hurt - dt * 2.2);
}

// ================= 描画：背景 =================
function draw() {
  ctx.setTransform(viewScale, 0, 0, viewScale, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!G) return;
  camSync();
  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-1, 1) * G.shake * 14, rand(-1, 1) * G.shake * 10);
  drawSky();
  drawFarEnd();
  drawGround();
  drawBuildings();
  drawWallDecals();
  const lo = cam.z + 0.2, hi = cam.z + VIEW;
  const list = [];
  for (const p of G.persons) if (p.z > lo && p.z < hi) list.push(p);
  for (const h of G.heaps) if (h.z > lo && h.z < hi) list.push(h);
  for (const t of G.trucks) if (t.z + 10 > lo && t.z < hi) list.push(t);
  for (const p of G.projs) if (p.z > lo) list.push(p);
  for (const d of deco) if (d.z > lo && d.z < hi) list.push(d);
  for (const f of G.crowd) if (f.z > cam.z + 28 && f.z < hi) list.push(f);
  if (phase !== 'title' && phase !== 'rules' && phase !== 'result') list.push(G.me);
  list.sort((a, b) => b.z - a.z);
  for (const o of list) {
    if (o.kind === 'person') drawPerson(o, 0);
    else if (o.kind === 'truck') drawTruck(o);
    else if (o.kind === 'heap') drawHeap(o);
    else if (o.kind === 'bunting') drawBunting(o);
    else if (o.kind === 'cable') drawCable(o);
    else if (o.kind === 'filler') drawFiller(o);
    else if (o.kind === 'me') drawPlayer(o);
    else drawProj(o);
  }
  for (const p of G.particles) circle(p.x, p.y, p.r, p.c);
  ctx.restore();
  if (phase === 'title' || phase === 'rules' || phase === 'result') return;
  drawHitFx();
  const fullW = W;
  ctx.save(); ctx.translate(SAFE_L, 0); W = fullW - SAFE_L - SAFE_R;
  drawHUD();
  W = fullW; ctx.restore();
  if (G.flash > 0) { ctx.fillStyle = `rgba(255,250,230,${G.flash * 0.8})`; ctx.fillRect(0, 0, W, H); }
}
function ridge(layer, x) {
  if (layer === 0) return 150 + 30 * Math.sin(x * 0.006 + 1) + 14 * Math.sin(x * 0.021) + 6 * Math.sin(x * 0.07);
  if (layer === 1) return 105 + 26 * Math.sin(x * 0.009 + 2.1) + 10 * Math.sin(x * 0.033 + 1) + 4 * Math.sin(x * 0.11);
  return 64 + 22 * Math.sin(x * 0.012 + 2.4) + 9 * Math.sin(x * 0.05) + 3 * Math.sin(x * 0.17);
}
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, HZ);
  g.addColorStop(0, '#2f7fd0'); g.addColorStop(0.65, '#9fcaea'); g.addColorStop(1, '#e2ecef');
  ctx.fillStyle = g; ctx.fillRect(-40, -40, W + 80, HZ + 42);
  const off = -cam.cd * F - cam.x * 2, vo = cam.ed * F;
  // 薄い雲
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 6; i++) {
    const x = ((i * 233 + off * 0.3 + G.t * 3) % (W + 400) + W + 400) % (W + 400) - 200;
    ellipse(x, 40 + i * 13, 90 + i * 12, 7, 'rgba(255,255,255,0.35)');
    ellipse(x + 50, 44 + i * 13, 60, 5, 'rgba(255,255,255,0.25)');
  }
  const layers = [['#a7b6bf', 0.5], ['#b5a27c', 0.8], ['#8c8f5e', 1.0]];
  for (let L = 0; L < 3; L++) {
    const o = off * layers[L][1];
    ctx.fillStyle = layers[L][0];
    ctx.beginPath(); ctx.moveTo(-60, HZ + 60);
    for (let x = -60; x <= W + 60; x += 12) ctx.lineTo(x, HZ + vo - ridge(L, x - o));
    ctx.lineTo(W + 60, HZ + 60); ctx.fill();
    if (L === 1) {
      // 乾いた山肌の段々畑
      ctx.strokeStyle = 'rgba(120,95,60,0.35)'; ctx.lineWidth = 1;
      for (let k = 1; k < 7; k++) {
        ctx.beginPath();
        for (let x = -60; x <= W + 60; x += 16) { const y = HZ + vo - ridge(L, x - o) + k * 11 + Math.sin(x * 0.05 + k) * 2; if (x === -60) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        ctx.stroke();
      }
      // セメント工場（サイロと煙突）
      const fx = W * 0.2 + o, fy = HZ + vo - ridge(L, W * 0.2) + 26;
      ctx.fillStyle = '#c9c4ba';
      for (let i = 0; i < 4; i++) ctx.fillRect(fx + i * 13, fy - 30, 10, 32);
      ctx.fillStyle = '#b3aea4'; ctx.fillRect(fx - 24, fy - 14, 24, 16); ctx.fillRect(fx + 54, fy - 18, 30, 20);
      ctx.fillStyle = '#d7d2c8'; ctx.fillRect(fx + 90, fy - 62, 6, 64);
      ctx.fillStyle = '#c0392b'; ctx.fillRect(fx + 90, fy - 62, 6, 4);
      for (let i = 0; i < 5; i++) { const t = (G.t * 0.15 + i / 5) % 1; ellipse(fx + 93 + t * 60, fy - 66 - t * 30, 6 + t * 16, 4 + t * 8, `rgba(235,235,235,${0.5 * (1 - t)})`); }
    }
    if (L === 2) {
      // 松と低木
      for (let i = 0; i < 90; i++) {
        const x = ((hsh(i) * (W + 200) + o) % (W + 200) + W + 200) % (W + 200) - 100;
        const y = HZ + vo - ridge(L, x - o) + 4 + hsh(i + 50) * 34;
        circle(x, y, 2 + hsh(i + 9) * 3, hsh(i + 3) < 0.5 ? '#4e6a3a' : '#5f7a44');
      }
      // ブニョール城（城壁と主塔）
      const cx = W * 0.66 + o, cy = HZ + vo - ridge(L, W * 0.66) - 2;
      ctx.fillStyle = '#c4b291';
      ctx.fillRect(cx - 52, cy - 14, 104, 16);
      for (let i = 0; i < 11; i++) ctx.fillRect(cx - 52 + i * 9.8, cy - 19, 5, 5);
      ctx.fillRect(cx - 60, cy - 24, 14, 26); ctx.fillRect(cx + 46, cy - 22, 14, 24);
      ctx.fillStyle = '#bba887'; ctx.fillRect(cx - 12, cy - 44, 24, 46);
      for (let i = 0; i < 4; i++) ctx.fillRect(cx - 12 + i * 6.5, cy - 49, 4, 5);
      ctx.fillStyle = '#5a4a3a'; ctx.fillRect(cx - 3, cy - 34, 5, 8); ctx.fillRect(cx - 54, cy - 15, 3, 5);
      // 白い家並み（斜面の集落）
      for (let i = 0; i < 26; i++) {
        const x = cx - 220 + hsh(i + 200) * 180, y = HZ + vo - ridge(L, x - o) + 8 + hsh(i + 300) * 22;
        ctx.fillStyle = hsh(i + 400) < 0.7 ? '#efe7d8' : '#e2c9a0'; ctx.fillRect(x, y, 9 + hsh(i) * 8, 7);
        ctx.fillStyle = '#b0603a'; ctx.fillRect(x - 1, y - 2, 11 + hsh(i) * 8, 2.5);
      }
    }
  }
}
function drawPalm(x, z, h, fog) {
  const B = proj(x, 0, z), T = proj(x + 0.5, h, z);
  ctx.strokeStyle = col(hex('#7a6248'), fog); ctx.lineWidth = Math.max(1, 0.3 * B.s);
  ctx.beginPath(); ctx.moveTo(B.x, B.y); ctx.quadraticCurveTo(B.x, (B.y + T.y) / 2, T.x, T.y); ctx.stroke();
  ctx.strokeStyle = col(hex('#4f7a3a'), fog); ctx.lineWidth = Math.max(1, 0.12 * B.s);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.3, L = 2.4 * T.s;
    const ex = T.x + Math.cos(a) * L, ey = T.y + Math.sin(a) * L * 0.4 + L * 0.35;
    ctx.beginPath(); ctx.moveTo(T.x, T.y); ctx.quadraticCurveTo((T.x + ex) / 2, T.y - L * 0.25, ex, ey); ctx.stroke();
  }
}
function drawFarEnd() {
  const rel = LEN + 4 - cam.z;
  if (rel > VIEW) {
    const z = cam.z + VIEW;
    const a = proj(-STREET - 4, -1, z), b = proj(STREET + 4, 13, z);
    ctx.fillStyle = col(HAZE); ctx.fillRect(a.x, b.y, b.x - a.x, a.y - b.y);
    return;
  }
  // 通りの終点：サン・ペドロ教会のある広場（青タイルのドームはバレンシア地方の教会の特徴）
  const z = LEN + 4, fog = fogAt(rel), tf = fogAt(rel + 12);
  // ドーム
  const dz = z + 12;
  box3(-5.5, -0.5, 0, 17, dz, dz + 6, col(hex('#d8c3a0'), tf), null, null, null);
  const D = proj(-3, 17, dz);
  ctx.beginPath(); ctx.ellipse(D.x, D.y, 2.6 * D.s, 3.0 * D.s, 0, Math.PI, TAU); ctx.fillStyle = col(hex('#2f6fb3'), tf); ctx.fill();
  ctx.strokeStyle = col(hex('#9cc4ea'), tf); ctx.lineWidth = Math.max(0.6, 0.06 * D.s);
  for (let i = 1; i < 8; i++) { const a = Math.PI + (i / 8) * Math.PI; ctx.beginPath(); ctx.moveTo(D.x, D.y - 3.0 * D.s); ctx.quadraticCurveTo(D.x + Math.cos(a) * 2.6 * D.s, D.y - 1.6 * D.s, D.x + Math.cos(a) * 2.6 * D.s, D.y); ctx.stroke(); }
  for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.ellipse(D.x, D.y, 2.6 * D.s * Math.cos(k * 0.38), 3.0 * D.s * Math.sin(Math.PI / 2 - k * 0.38) * 0 + 3.0 * D.s * (1 - k * 0.25), 0, Math.PI, TAU); ctx.stroke(); }
  const Lt = proj(-3, 20, dz); ctx.fillStyle = col(hex('#e8dcc0'), tf); ctx.fillRect(Lt.x - 0.4 * Lt.s, Lt.y, 0.8 * Lt.s, 1 * Lt.s);
  // 鐘楼
  const tz = z + 8;
  box3(1.5, 5.3, 0, 22, tz, tz + 4, col(hex('#cfa978'), tf), null, null, null);
  box3(1.9, 4.9, 22, 28, tz, tz + 3.6, col(hex('#d8b88a'), tf), null, null, null);
  const bel1 = proj(2.3, 27, tz), bel2 = proj(4.5, 23.2, tz);
  ctx.fillStyle = col(hex('#3b2a20'), tf);
  for (let i = 0; i < 2; i++) { const w = (bel2.x - bel1.x) / 2; rrect(bel1.x + i * w + w * 0.15, bel1.y, w * 0.7, bel2.y - bel1.y, w * 0.35); ctx.fill(); }
  const cp = proj(3.4, 28, tz);
  ctx.beginPath(); ctx.ellipse(cp.x, cp.y, 1.4 * cp.s, 1.8 * cp.s, 0, Math.PI, TAU); ctx.fillStyle = col(hex('#2f6fb3'), tf); ctx.fill();
  const cr = proj(3.4, 30.8, tz); ctx.strokeStyle = col(IRON, tf); ctx.lineWidth = Math.max(0.6, 0.08 * cr.s);
  ctx.beginPath(); ctx.moveTo(cr.x, cr.y); ctx.lineTo(cr.x, cr.y - 1.2 * cr.s); ctx.moveTo(cr.x - 0.4 * cr.s, cr.y - 0.8 * cr.s); ctx.lineTo(cr.x + 0.4 * cr.s, cr.y - 0.8 * cr.s); ctx.stroke();
  // 広場を囲む建物
  for (const [x0, x1, h, c] of [[-16, -3.2, 13, '#efe2c8'], [3.2, 16, 12, '#e8d2b0']]) {
    box3(x0, x1, -1, h, z, z + 6, col(hex(c), fog), null, null, null);
    for (let fl = 1; fl < 4; fl++) for (let xx = x0 + 1.2; xx < x1 - 0.8; xx += 2.4) {
      const a = proj(xx, fl * 3.1 + 2.2, z), b = proj(xx + 1, fl * 3.1 + 0.4, z);
      ctx.fillStyle = col(DARKWIN, fog); ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.fillStyle = col(hex('#3f6b4b'), fog); ctx.fillRect(a.x - (b.x - a.x) * 0.35, a.y, (b.x - a.x) * 0.3, b.y - a.y); ctx.fillRect(b.x + (b.x - a.x) * 0.05, a.y, (b.x - a.x) * 0.3, b.y - a.y);
    }
    const e1 = proj(x0, h + 0.3, z), e2 = proj(x1, h - 0.2, z);
    ctx.fillStyle = col(TERRA, fog); ctx.fillRect(e1.x, e1.y, e2.x - e1.x, e2.y - e1.y);
  }
  // 教会の正面（バロック風の石造りファサード）
  const cz = z + 2;
  box3(-3.2, 3.2, -1, 15, cz, cz + 4, col(hex('#dcc6a0'), fogAt(rel + 2)), null, null, null);
  const f2 = fogAt(rel + 2);
  poly([proj(-3.4, 15, cz), proj(3.4, 15, cz), proj(0, 18, cz)], col(hex('#d2ba92'), f2));
  for (const xx of [-2.6, 2.2]) { const a = proj(xx, 14, cz), b = proj(xx + 0.4, 0, cz); ctx.fillStyle = col(hex('#c4ab82'), f2); ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); }
  const d1 = proj(-1.2, 4.5, cz), d2 = proj(1.2, 0, cz);
  ctx.fillStyle = col(hex('#4a3020'), f2); rrect(d1.x, d1.y, d2.x - d1.x, d2.y - d1.y, (d2.x - d1.x) * 0.5); ctx.fill();
  const rw = proj(0, 9.5, cz); circle(rw.x, rw.y, rw.s * 1.0, col(hex('#a88a62'), f2)); circle(rw.x, rw.y, rw.s * 0.72, col(hex('#4e6a8a'), f2));
  const ni = proj(0, 12.8, cz); ctx.fillStyle = col(hex('#8a7050'), f2); rrect(ni.x - 0.5 * ni.s, ni.y - 0.9 * ni.s, ni.s, 1.8 * ni.s, 0.5 * ni.s); ctx.fill();
  // ヤシの木
  drawPalm(-4.3, z - 3, 8, fog);
  drawPalm(4.4, z - 2, 9, fog);
}
function drawGround() {
  const n = cam.z + NEAR, f = cam.z + VIEW;
  const base = mixArr(PAVE, PULP, G.level * 0.85);
  const g = ctx.createLinearGradient(0, HZ - 40, 0, H);
  g.addColorStop(0, col(HAZE)); g.addColorStop(0.12, col(base, 0.5)); g.addColorStop(0.35, col(base)); g.addColorStop(1, col(base, 0, 0.92));
  strips(n, f, (a, b) => poly([proj(-WALK, 0, a), proj(WALK, 0, a), proj(WALK, 0, b), proj(-WALK, 0, b)], g));
  // 石畳の目地（走ると流れていく）
  ctx.strokeStyle = 'rgba(40,25,20,0.13)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let z = Math.ceil(cam.z / 0.9) * 0.9; z < cam.z + 30; z += 0.9) {
    if (z < n) continue;
    const a = proj(-WALK, 0, z), b = proj(WALK, 0, z);
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  }
  for (let x = -WALK + 1; x < WALK; x += 1.1) {
    let first = true;
    for (let z = n; z < cam.z + 30; z += 2) { const a = proj(x, 0, z); if (first) { ctx.moveTo(a.x, a.y); first = false; } else ctx.lineTo(a.x, a.y); }
  }
  ctx.stroke();
  // マンホール
  for (let z = Math.ceil(cam.z / 23) * 23 + 7; z < cam.z + 40; z += 23) {
    if (z < n + 1) continue;
    const P = proj(1.2, 0.01, z), rel = z - cam.z;
    ellipse(P.x, P.y, 0.35 * P.s, 0.35 * P.s * cam.eye / rel, col(hex('#4a4440'), fogAt(rel)));
  }
  // 歩道と縁石
  const sw = mixArr(SIDEW, PULP, G.level * 0.5);
  const g2 = ctx.createLinearGradient(0, HZ - 40, 0, H);
  g2.addColorStop(0, col(HAZE)); g2.addColorStop(0.15, col(sw, 0.4)); g2.addColorStop(1, col(sw));
  const curb = col(hex('#6f675e'));
  for (const sd of [-1, 1]) {
    strips(n, f, (a, b) => {
      poly([proj(sd * WALK, 0.13, a), proj(sd * STREET, 0.13, a), proj(sd * STREET, 0.13, b), proj(sd * WALK, 0.13, b)], g2);
      wallRect(sd * WALK, 0, 0.13, a, b, curb);
    });
    ctx.strokeStyle = 'rgba(40,25,20,0.12)'; ctx.beginPath();
    for (let z = Math.ceil(cam.z / 0.6) * 0.6; z < cam.z + 22; z += 0.6) {
      if (z < n) continue;
      const a = proj(sd * WALK, 0.13, z), b = proj(sd * STREET, 0.13, z);
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
  }
  // トマトの跡
  for (const d of G.decals) {
    const rel = d.z - cam.z;
    if (rel < 0.5 || rel > VIEW) continue;
    const P = proj(d.x, 0, d.z);
    const rx = d.r * P.s, ry = rx * cam.eye / rel;
    ellipse(P.x, P.y, rx, ry, d.c);
    if (rel < 15) ellipse(P.x + rx * 0.4, P.y - ry * 0.2, rx * 0.35, ry * 0.4, d.c, d.rot);
  }
  // 建物の影（右側の建物が通りに影を落とす）
  for (const b of buildings) {
    if (b.side < 0 || b.z2 < n || b.z1 > f) continue;
    const swd = clamp(b.h * 0.27, 2.2, 4.2);
    const z1 = Math.max(b.z1, n);
    const fog = fogAt(z1 - cam.z);
    poly([proj(STREET, 0.01, z1), proj(STREET - swd, 0.01, z1), proj(STREET - swd, 0.01, b.z2), proj(STREET, 0.01, b.z2)], `rgba(20,30,70,${0.2 * (1 - fog)})`);
  }
  // トマトの川
  if (G.level > 0.3) {
    ctx.globalAlpha = (G.level - 0.3) * 0.55;
    for (let z = Math.ceil(cam.z / 3) * 3 + 2; z < cam.z + 40; z += 3) {
      const P = proj(Math.sin(z * 1.7) * 2.5, 0, z);
      ellipse(P.x, P.y, P.s * 1.2, P.s * 0.08, '#ff8a70');
    }
    ctx.globalAlpha = 1;
  }
}
// ================= 描画：建物 =================
function drawBuildings() {
  for (const b of buildings) {
    if (b.z2 < cam.z + NEAR || b.z1 > cam.z + VIEW) continue;
    drawBuilding(b);
  }
}
function drawBuilding(b) {
  const sd = b.side, x = sd * STREET;
  const rel1 = b.z1 - cam.z;
  const fog = fogAt(Math.max(rel1, 1) + (b.z2 - b.z1) * 0.5);
  const k = sd > 0 ? 0.8 : 1.0;   // 右側は日陰
  const C = (a, kk = 1) => col(a, fog, k * kk);
  const len = b.z2 - b.z1;
  const N = cam.z + NEAR;
  // 手前側の妻壁（高さの違いが見える）
  if (rel1 > NEAR) poly([proj(x, 0, b.z1), proj(x, b.h, b.z1), proj(x + sd * 10, b.h, b.z1), proj(x + sd * 10, 0, b.z1)], C(b.wall, 0.8));
  wallRect(x, 0, b.h, b.z1, b.z2, C(b.wall));
  const detail = rel1 < 60, fine = rel1 < 28;
  // 外壁の質感
  if (fine && b.facade === 'brick') {
    ctx.strokeStyle = `rgba(245,225,200,${0.22 * (1 - fog)})`; ctx.lineWidth = 1; ctx.beginPath();
    for (let y = 1.2; y < b.h - 0.4; y += 0.3) { const a = proj(x, y, Math.max(b.z1, N)), c2 = proj(x, y, b.z2); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y); }
    ctx.stroke();
  } else if (fine && b.facade === 'tile') {
    ctx.strokeStyle = `rgba(255,255,255,${0.35 * (1 - fog)})`; ctx.lineWidth = 1; ctx.beginPath();
    for (let y = 1.2; y < b.h - 0.4; y += 0.4) { const a = proj(x, y, Math.max(b.z1, N)), c2 = proj(x, y, b.z2); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y); }
    for (let z = b.z1 + 0.4; z < b.z2; z += 0.4) { if (z < N) continue; const a = proj(x, 1.0, z), c2 = proj(x, b.h - 0.4, z); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y); }
    ctx.stroke();
  } else if (rel1 < 40) {
    for (let i = 0; i < b.bays; i++) wallRect(x, 0.9, b.h - 0.5, b.z1 + i * b.bw + 0.05, b.z1 + i * b.bw + 0.18, `rgba(90,70,50,${0.06 * (1 - fog)})`);
  }
  // 建物の角の石積み（隅石）
  if (detail && b.facade === 'stucco') for (let y = 0.95; y < b.h - 0.5; y += 0.6) wallRect(x, y, y + 0.48, b.z1, b.z1 + (Math.round(y / 0.6) % 2 ? 0.45 : 0.3), C(STONE, 0.95));
  // 腰壁（タイル張りの家も多い）
  wallRect(x, 0, 0.95, b.z1, b.z2, C(b.azulejo ? hex('#e8eef2') : b.plinth));
  if (b.azulejo && fine) {
    ctx.strokeStyle = C(hex('#2f5fa0')); ctx.lineWidth = 1; ctx.beginPath();
    for (const y of [0.25, 0.5, 0.75, 0.93]) { const a = proj(x, y, Math.max(b.z1, N)), c2 = proj(x, y, b.z2); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y); }
    for (let z = b.z1 + 0.25; z < b.z2; z += 0.25) { if (z < N) continue; const a = proj(x, 0.02, z), c2 = proj(x, 0.93, z); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y); }
    ctx.stroke();
    wallRect(x, 0.78, 0.9, b.z1, b.z2, C(hex('#2f5fa0'), 0.9));
  }
  wallRect(x, 0.95, 2.0, b.z1, b.z2, `rgba(60,45,35,${0.08 * (1 - fog)})`);
  const balconies = [];
  if (detail) {
    for (let f = 1; f < b.floors; f++) { const y = 3.6 + (f - 1) * 3; wallRect(x, y - 0.14, y + 0.04, b.z1, b.z2, C(b.wall, 0.86)); }
    // 1階（店・玄関・ガレージ）
    for (let i = 0; i < b.bays; i++) {
      const zc = b.z1 + (i + 0.5) * b.bw;
      if (zc + 1.2 < N) continue;
      const gd = b.ground[i], t = gd.t;
      if (t === 'door') {
        wallRect(x, 0, 2.8, zc - 0.7, zc + 0.7, C(STONE));
        wallRect(x, 0, 2.6, zc - 0.56, zc + 0.56, C(b.door));
        if (fine) {
          wallRect(x, 0.3, 1.2, zc - 0.45, zc - 0.05, C(b.door, 0.8)); wallRect(x, 0.3, 1.2, zc + 0.05, zc + 0.45, C(b.door, 0.8));
          wallRect(x, 1.45, 2.4, zc - 0.45, zc - 0.05, C(b.door, 0.8)); wallRect(x, 1.45, 2.4, zc + 0.05, zc + 0.45, C(b.door, 0.8));
          wallRect(x, 2.85, 3.1, zc - 0.25, zc + 0.25, C(hex('#f4f0e6')));
          wallText(sd, x - sd * 0.01, 2.85, 3.1, zc - 0.25, zc + 0.25, String(gd.num), C(hex('#2f5fa0')));
        }
      } else if (t === 'shop' || t === 'garage') {
        wallRect(x, 0, 2.95, zc - 1.2, zc + 1.2, C(STONE));
        wallRect(x, 0.02, 2.7, zc - 1.08, zc + 1.08, C(METAL, t === 'garage' ? 0.85 : 1));
        if (fine) { for (let y = 0.2; y < 2.7; y += 0.18) wallRect(x, y, y + 0.04, zc - 1.08, zc + 1.08, C(METAL, 0.75)); }
        if (t === 'shop') {
          wallRect(x, 2.9, 3.4, zc - 1.15, zc + 1.15, C(gd.col));
          if (rel1 < 45) wallText(sd, x - sd * 0.01, 2.92, 3.38, zc - 1.1, zc + 1.1, gd.label, C(hex('#fff8e8')));
          if (gd.label === 'FARMACIA' && detail) {
            // 緑十字の突き出し看板
            const xo = x - sd * 0.7;
            box3(Math.min(x - sd * 0.15, xo), Math.max(x - sd * 0.15, xo), 3.5, 4.2, zc - 1.0, zc - 0.92, C(hex('#2fb34f')), C(hex('#238a3c')), null, null);
            if (zc - 1.0 > N) {
              const P = proj(lerp(x, xo, 0.55), 3.85, zc - 1.0);
              ctx.fillStyle = 'rgba(235,255,235,0.95)';
              ctx.fillRect(P.x - 0.08 * P.s, P.y - 0.25 * P.s, 0.16 * P.s, 0.5 * P.s); ctx.fillRect(P.x - 0.22 * P.s, P.y - 0.08 * P.s, 0.44 * P.s, 0.16 * P.s);
            }
          }
          if (gd.label === 'ESTANCO' && detail && zc - 0.9 > N) {
            const xo = x - sd * 0.6;
            box3(Math.min(x - sd * 0.15, xo), Math.max(x - sd * 0.15, xo), 3.5, 4.1, zc - 0.98, zc - 0.9, C(hex('#7a4b26')), C(hex('#5e3a1d')), null, null);
            const P = proj(lerp(x, xo, 0.55), 3.8, zc - 0.98);
            ctx.font = `800 ${Math.max(6, 0.45 * P.s)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffd34a'; ctx.fillText('T', P.x, P.y);
          }
        }
      } else {
        wallRect(x, 0.95, 2.55, zc - 0.6, zc + 0.6, C(STONE));
        wallRect(x, 1.05, 2.45, zc - 0.5, zc + 0.5, C(DARKWIN));
        if (fine) { ctx.strokeStyle = C(IRON); ctx.lineWidth = Math.max(0.6, proj(x, 1, zc).s * 0.025); ctx.beginPath(); for (let zz = zc - 0.4; zz <= zc + 0.41; zz += 0.16) { if (zz < N) continue; const a = proj(x, 1.05, zz), c2 = proj(x, 2.45, zz); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y); } ctx.stroke(); }
      }
    }
    // 通り名プレート（陶板）
    if (b.plate && rel1 < 35 && b.z1 + 0.3 > N) {
      wallRect(x - sd * 0.01, 3.0, 3.45, b.z1 + 0.3, b.z1 + 1.3, C(hex('#f4f0e6')));
      wallRect(x - sd * 0.015, 3.0, 3.06, b.z1 + 0.3, b.z1 + 1.3, C(hex('#2f5fa0')));
      wallRect(x - sd * 0.015, 3.39, 3.45, b.z1 + 0.3, b.z1 + 1.3, C(hex('#2f5fa0')));
      wallText(sd, x - sd * 0.02, 3.06, 3.39, b.z1 + 0.35, b.z1 + 1.25, 'C/ del Cid', C(hex('#1f3f80')));
    }
    // 上階の窓
    for (let f = 1; f < b.floors; f++) {
      const y0 = 3.6 + (f - 1) * 3;
      for (let i = 0; i < b.bays; i++) {
        const el = b.upper[f - 1][i];
        const zc = b.z1 + (i + 0.5) * b.bw;
        if (zc + 1.2 < N) continue;
        const bal = el.type === 'balcony';
        const top = y0 + 2.35, bot = bal ? y0 + 0.02 : y0 + 0.95, hw = bal ? 0.52 : 0.46;
        wallRect(x, bot - 0.1, top + 0.14, zc - hw - 0.1, zc + hw + 0.1, C(b.facade === 'brick' ? STONE : TRIM));
        wallRect(x, bot, top, zc - hw, zc + hw, C(DARKWIN));
        if (fine) wallRect(x, bot + 0.1, top - 0.1, zc - hw + 0.05, zc - hw + 0.3, `rgba(170,200,220,${0.22 * (1 - fog)})`);
        const bl = el.blind * (top - bot);
        if (bl > 0) {
          wallRect(x, top - bl, top, zc - hw, zc + hw, C(b.blind));
          if (fine) for (let y = top - bl + 0.1; y < top; y += 0.14) wallRect(x, y, y + 0.03, zc - hw, zc + hw, C(b.blind, 0.82));
        }
        if (el.open && b.facade !== 'brick') {
          wallRect(x, bot, top, zc - hw - 0.55, zc - hw - 0.1, C(b.shutter));
          wallRect(x, bot, top, zc + hw + 0.1, zc + hw + 0.55, C(b.shutter));
          if (fine) for (let y = bot + 0.15; y < top; y += 0.2) { wallRect(x, y, y + 0.05, zc - hw - 0.55, zc - hw - 0.1, C(b.shutter, 0.75)); wallRect(x, y, y + 0.05, zc + hw + 0.1, zc + hw + 0.55, C(b.shutter, 0.75)); }
        }
        // エアコンの室外機
        if (el.ac && fine) {
          const z0 = zc + hw + (el.open && b.facade !== 'brick' ? 0.65 : 0.2);
          if (z0 + 0.8 < b.z2) {
            box3(Math.min(x, x - sd * 0.3), Math.max(x, x - sd * 0.3), y0 + 0.2, y0 + 0.75, z0, z0 + 0.8, C(hex('#dededa')), C(hex('#c4c4c0')), C(hex('#e8e8e4')), C(hex('#aaaaa6')));
            if (z0 > N) { const P = proj(x - sd * 0.3, y0 + 0.48, z0 + 0.4); circle(P.x, P.y, 0.17 * P.s, C(hex('#8a8a86'))); }
          }
        }
        if (bal) balconies.push({ y0, zc, el });
      }
    }
  }
  // トマトの跡（壁の下部）
  wallRect(x, 0, Math.min(4, 0.6 + G.level * 3), b.z1, b.z2, `rgba(185,35,22,${(0.22 + G.level * 0.4) * (1 - fog)})`);
  // ビニールシート
  if (b.plasticTop) {
    const px = x - sd * 0.04;
    wallRect(px, 0, b.plasticTop, b.z1 + 0.05, b.z2 - 0.05, `rgba(232,240,248,${0.42 * (1 - fog * 0.5)})`);
    if (fine) {
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let zz = b.z1 + 0.4; zz < b.z2; zz += 0.55) {
        if (zz < N) continue;
        const a = proj(px, 0.1, zz), c2 = proj(px, b.plasticTop - 0.2, zz + 0.12);
        ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y);
      }
      ctx.stroke();
    }
    wallRect(px - sd * 0.01, b.plasticTop - 0.14, b.plasticTop, b.z1, b.z2, `rgba(165,135,85,${0.8 * (1 - fog)})`);
  }
  // バルコニー
  for (const bc of balconies) {
    const { y0, zc, el } = bc;
    const xo = x - sd * 0.78;
    const z0 = zc - 0.88, z1 = zc + 0.88;
    box3(Math.min(x, xo), Math.max(x, xo), y0 - 0.14, y0 + 0.02, z0, z1, C(STONE), C(STONE, 0.9), C(STONE, 1.05), C(STONE, 0.65));
    // 洗濯物
    if (el.laundry && fine) {
      const lx = x - sd * 0.3;
      let zz = zc - 0.7;
      const a = proj(lx, y0 + 1.9, Math.max(zc - 0.75, N)), c2 = proj(lx, y0 + 1.9, zc + 0.75);
      limb(a.x, a.y, c2.x, c2.y, 1, C(hex('#dddddd')));
      for (const cl of el.laundry) { wallRect(lx, y0 + 1.9 - cl.h, y0 + 1.9, zz, zz + cl.w, C(hex(cl.c))); zz += cl.w + 0.06; }
    }
    if (el.spect) drawPerson(el.spect, y0 + 0.02);
    if (fine) {
      const P0 = proj(xo, y0, zc);
      ctx.strokeStyle = C(IRON); ctx.lineWidth = Math.max(0.6, P0.s * 0.022); ctx.beginPath();
      for (let zz = z0; zz <= z1 + 0.01; zz += 0.14) {
        if (zz < N) continue;
        const a = proj(xo, y0, zz), c2 = proj(xo, y0 + 1.0, zz); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y);
      }
      for (const zz of [z0, z1]) {
        if (zz < N) continue;
        for (let t = 0; t <= 1.001; t += 0.25) { const xx = lerp(x, xo, t); const a = proj(xx, y0, zz), c2 = proj(xx, y0 + 1.0, zz); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y); }
      }
      ctx.stroke();
      ctx.lineWidth = Math.max(0.8, P0.s * 0.045); ctx.beginPath();
      const zs = Math.max(z0, N);
      let a = proj(x, y0 + 1.0, zs); ctx.moveTo(a.x, a.y);
      a = proj(xo, y0 + 1.0, zs); ctx.lineTo(a.x, a.y);
      a = proj(xo, y0 + 1.0, z1); ctx.lineTo(a.x, a.y);
      a = proj(x, y0 + 1.0, z1); ctx.lineTo(a.x, a.y);
      ctx.stroke();
      if (el.plant) {
        for (const dz of [-0.5, 0.45]) {
          if (zc + dz < N) continue;
          const p = proj(xo + sd * 0.05, y0 + 1.08, zc + dz);
          ellipse(p.x, p.y, p.s * 0.2, p.s * 0.12, C(hex('#3f7d3a')));
          for (let j = 0; j < 4; j++) circle(p.x + (j - 1.5) * p.s * 0.09, p.y - p.s * 0.08 + (j % 2) * p.s * 0.05, p.s * 0.04, C(hex('#e23b4e')));
          ctx.fillStyle = C(TERRA); ctx.fillRect(p.x - p.s * 0.12, p.y + p.s * 0.06, p.s * 0.24, p.s * 0.14);
        }
      }
    } else {
      wallRect(xo, y0, y0 + 1.0, z0, z1, `rgba(30,28,26,${0.35 * (1 - fog)})`);
    }
    // 手すりに掛けた旗（スペイン国旗・バレンシア州旗）
    if (el.flag && detail) {
      const fx = xo - sd * 0.03, ya = y0 + 1.0, yb = y0 - 0.55, za = zc - 0.62, zb = zc + 0.62;
      const wave = Math.sin(G.t * 2 + zc) * 0.05;
      if (el.flag === 'es') {
        wallRect(fx, ya - 0.39, ya, za, zb, C(hex('#c60b1e')));
        wallRect(fx, yb + 0.39, ya - 0.39, za, zb + wave, C(hex('#ffc400')));
        wallRect(fx, yb, yb + 0.39, za, zb + wave, C(hex('#c60b1e')));
      } else if (el.flag === 'val') {
        wallRect(fx, yb, ya, za, zb + wave, C(hex('#fcdd09')));
        for (let s = 0; s < 4; s++) { const zz = za + 0.14 + s * 0.28; wallRect(fx - sd * 0.005, yb, ya - 0.3, zz, zz + 0.14, C(hex('#da121a'))); }
        wallRect(fx - sd * 0.006, ya - 0.3, ya, za, zb + wave, C(hex('#0f47af')));
      } else {
        wallRect(fx, yb, ya, za, zb + wave, C(hex('#f6f3ec')));
        if (zc > N + 1) { const P = proj(fx, (ya + yb) / 2, zc); circle(P.x, P.y, 0.35 * P.s, C(TOM)); circle(P.x, P.y - 0.33 * P.s, 0.1 * P.s, C(hex('#3d8b37'))); }
      }
    }
  }
  // 街灯
  if (b.lamp && detail) {
    const zl = b.z1 + len * 0.5;
    if (zl > cam.z + 0.8) {
      const a = proj(x, 4.9, zl), c2 = proj(x - sd * 0.6, 4.9, zl);
      limb(a.x, a.y, c2.x, c2.y, Math.max(0.8, a.s * 0.04), C(IRON));
      box3(Math.min(x - sd * 0.48, x - sd * 0.72), Math.max(x - sd * 0.48, x - sd * 0.72), 4.3, 4.85, zl - 0.12, zl + 0.12, C(hex('#f2e2a0')), C(hex('#d8c98a')), C(IRON), C(IRON));
      const tp = proj(x - sd * 0.6, 5.0, zl); ellipse(tp.x, tp.y, tp.s * 0.16, tp.s * 0.06, C(IRON));
    }
  }
  // 軒（瓦）／レンガの建物は平らな屋上の手すり
  const xe = x - sd * (b.facade === 'brick' ? 0.15 : 0.55);
  if (b.facade === 'brick') box3(Math.min(x, xe), Math.max(x, xe), b.h - 0.6, b.h, b.z1, b.z2, C(b.wall, 0.9), C(b.wall, 0.8), C(b.wall), C(b.wall, 0.6));
  else box3(Math.min(x, xe), Math.max(x, xe), b.h - 0.38, b.h - 0.12, b.z1, b.z2, C(TERRA), C(TERRA, 0.9), C(TERRA), C(TERRA_D));
  if (fine && b.facade !== 'brick') {
    ctx.strokeStyle = C(TERRA_D); ctx.lineWidth = 1; ctx.beginPath();
    for (let zz = b.z1 + 0.2; zz < b.z2; zz += 0.25) {
      if (zz < N) continue;
      const a = proj(xe, b.h - 0.38, zz), c2 = proj(xe, b.h - 0.12, zz); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y);
    }
    ctx.stroke();
  }
  // 屋上のアンテナとパラボラ
  if (detail) for (const an of b.antennas) {
    if (an.z < N + 1) continue;
    const ax = x + sd * an.d;
    const a = proj(ax, b.h, an.z), t = proj(ax, b.h + 1.8, an.z);
    ctx.strokeStyle = `rgba(60,60,60,${0.8 * (1 - fog)})`; ctx.lineWidth = Math.max(0.5, 0.03 * a.s);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(t.x, t.y);
    for (let i = 0; i < 3; i++) { const yy = t.y + i * 0.25 * a.s, w = (0.6 - i * 0.12) * a.s; ctx.moveTo(t.x - w, yy); ctx.lineTo(t.x + w, yy); }
    ctx.stroke();
    if (an.dish) { const d = proj(ax - sd * 0.6, b.h + 0.6, an.z + 0.4); ellipse(d.x, d.y, 0.22 * d.s, 0.32 * d.s, C(hex('#e4e4e0')), -0.3 * sd); }
  }
}
function drawWallDecals() {
  for (const d of G.wallDecals) {
    const rel = d.z - cam.z;
    if (rel < 0.5 || rel > VIEW) continue;
    const P = proj(d.side * STREET - d.side * 0.05, d.y, d.z);
    const rx = d.r * P.s * clamp(Math.abs(d.side * STREET - cam.x) / rel, 0.15, 1);
    ellipse(P.x, P.y, rx, d.r * P.s, d.c);
    ctx.fillStyle = d.c; ctx.fillRect(P.x - rx * 0.15, P.y, rx * 0.3, d.r * P.s * 1.6);
  }
}
function drawBunting(b) {
  const rel = b.z - cam.z;
  if (rel < 1) return;
  const fog = fogAt(rel);
  const L = proj(-STREET, b.y, b.z), R = proj(STREET, b.y, b.z);
  const sag = 0.9 * L.s;
  ctx.strokeStyle = col(hex('#3c2c22'), fog); ctx.lineWidth = Math.max(0.5, 0.03 * L.s);
  ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.quadraticCurveTo((L.x + R.x) / 2, L.y + sag * 2, R.x, R.y); ctx.stroke();
  const n = 16, red = col(hex('#c60b1e'), fog), yel = col(hex('#ffc400'), fog);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = lerp(L.x, R.x, t), y = L.y + sag * 4 * t * (1 - t);
    const s = 0.35 * L.s;
    ctx.beginPath(); ctx.moveTo(x - s / 2, y); ctx.lineTo(x + s / 2, y); ctx.lineTo(x + Math.sin(G.t * 3 + i) * s * 0.1, y + s * 1.2); ctx.closePath();
    ctx.fillStyle = i % 2 ? red : yel; ctx.fill();
  }
}
function drawCable(c) {
  const rel = c.z - cam.z;
  if (rel < 1) return;
  const L = proj(-STREET, c.y, c.z), R = proj(STREET, c.y - 0.3, c.z + c.dz);
  ctx.strokeStyle = `rgba(25,25,25,${0.7 * (1 - fogAt(rel))})`; ctx.lineWidth = Math.max(0.5, 0.02 * L.s);
  ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.quadraticCurveTo((L.x + R.x) / 2, (L.y + R.y) / 2 + L.s * 0.6, R.x, R.y); ctx.stroke();
}

// ================= 描画：人物 =================
// 付け根から先へ細くなる手足
function taper(ax, ay, bx, by, w1, w2, c) {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  ctx.fillStyle = c; ctx.beginPath();
  ctx.moveTo(ax + nx * w1 / 2, ay + ny * w1 / 2); ctx.lineTo(bx + nx * w2 / 2, by + ny * w2 / 2);
  ctx.lineTo(bx - nx * w2 / 2, by - ny * w2 / 2); ctx.lineTo(ax - nx * w1 / 2, ay - ny * w1 / 2); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(ax, ay, Math.max(0.3, w1 / 2), 0, TAU); ctx.moveTo(bx + w2 / 2, by); ctx.arc(bx, by, Math.max(0.3, w2 / 2), 0, TAU); ctx.fill();
}
function drawPerson(p, baseY) {
  const rel = p.z - cam.z;
  if (rel < 0.7 || rel > VIEW) return;
  if (baseY === 0 && rel < 2.2 && inPlay()) return;   // カメラ直前の人は描かない（視界をふさがないように）
  const P = proj(p.x, baseY, p.z);
  const u = P.s * p.hgt;
  if (P.x < -u || P.x > W + u || P.y - 2 * u > H) return;
  const fog = fogAt(rel);
  const k = 1;
  const c = (a, kk = 1) => col(a, fog, k * kk);
  const cheer = p.spect ? p.cheer : phase === 'cease' || phase === 'result';
  const t = p.bob, sw = Math.sin(t);
  const jump = (cheer ? Math.abs(Math.sin(t)) * 0.12 : Math.abs(sw) * (p.moving ? 0.05 : 0.02)) * u;
  const X = P.x + (p.hitT > 0 ? Math.sin(p.hitT * 40) * 0.03 * u : 0), Y = P.y - jump;
  const px = (dx) => X + dx * u, py = (dy) => Y - dy * u;
  const B = p.build, sB = Math.sqrt(B);
  const skinA = p.skin, skin = c(skinA), skinD = c(skinA, 0.78);
  const shirtC = p.top === 'none' ? p.skin : mixArr(p.shirt, STAIN, p.stain * 0.85);
  if (baseY === 0) ellipse(P.x, P.y, 0.3 * u * sB, 0.07 * u, `rgba(0,0,0,${0.22 * (1 - fog)})`);
  // ---- 遠景：簡略描画 ----
  if (u < 14) {
    ctx.fillStyle = skin; ctx.fillRect(px(-0.15 * B), py(0.9), 0.3 * B * u, 0.9 * u);
    ctx.fillStyle = c(p.shorts); ctx.fillRect(px(-0.17 * B), py(1.04), 0.34 * B * u, 0.4 * u);
    ctx.fillStyle = c(shirtC); ctx.fillRect(px(-0.2 * B), py(1.46), 0.4 * B * u, 0.48 * u);
    if (cheer || p.throwAnim > 0) { ctx.fillStyle = skin; ctx.fillRect(px(0.16 * B), py(1.95), 0.07 * u, 0.5 * u); }
    circle(px(0), py(1.62), 0.11 * u, skin);
    ctx.fillStyle = c(p.hair); ctx.fillRect(px(-0.11), py(1.74), 0.22 * u, 0.06 * u);
    return;
  }
  const near = u > 42, mid = u > 22;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // ---- 体（キャッシュ済みの高精細スプライト） ----
  const frame = p.crouchT > 0 ? 'crouch0'
    : cheer ? (Math.sin(G.t * 4 + p.bobSp) > 0 ? 'cheer0' : 'cheer1')
    : p.throwAnim > 0 ? (p.throwAnim > 0.17 ? 'throw0' : 'throw1')
    : p.moving ? 'run' + (Math.floor((((p.bob / TAU) % 1) + 1) % 1 * 4) % 4)
    : 'stand' + (Math.sin(p.bob * 0.4) > 0 ? 0 : 1);
  const spr = getSprite(p.look, frame);
  const sc = u / spr.u, d = spr.drop;
  // 後ろ髪（体の奥）
  if (p.hairStyle === 'long' || p.hairStyle === 'bob') {
    ctx.fillStyle = c(p.hair, 0.8); rrect(px(-0.115), py(1.72 - d), 0.23 * u, (p.hairStyle === 'long' ? 0.42 : 0.24) * u, 0.07 * u); ctx.fill();
  }
  ctx.globalAlpha = 1 - fog * 0.8;
  ctx.drawImage(spr.cv, X - spr.cx * sc, Y - spr.fy * sc, spr.cv.width * sc, spr.cv.height * sc);
  ctx.globalAlpha = 1;
  // トマトの染み（当たるほど赤くなる）
  if (p.stain > 0.04 || p.blots.length) {
    ctx.save(); torsoPath(ctx, px, py, p, d); ctx.clip();
    ctx.fillStyle = `rgba(200,30,18,${Math.min(0.7, p.stain * 0.75) * (1 - fog)})`; ctx.fillRect(px(-0.4), py(1.6 - d), 0.8 * u, 0.7 * u);
    for (const bl of p.blots) {
      circle(px(bl.dx * B), py(bl.dy - d), bl.r * u, `rgba(190,22,12,${0.85 * (1 - fog)})`);
      if (mid) {
        circle(px(bl.dx * B + bl.r * 0.6), py(bl.dy - d - bl.r * 0.9), bl.r * u * 0.4, `rgba(190,22,12,${0.7 * (1 - fog)})`);
        ctx.fillStyle = `rgba(175,20,10,${0.55 * (1 - fog)})`; ctx.fillRect(px(bl.dx * B) - bl.r * u * 0.15, py(bl.dy - d), bl.r * u * 0.3, bl.r * u * 1.8);
      }
    }
    ctx.restore();
  }
  if (frame === 'throw0' || frame === 'crouch0') {
    const h = spr.hands[1];
    circle(px(h[0]), py(h[1]) - 0.03 * u, 0.065 * u, c(TOM));
    if (mid) circle(px(h[0]) - 0.02 * u, py(h[1]) - 0.05 * u, 0.02 * u, 'rgba(255,255,255,.35)');
  }
  // ---- 頭 ----
  const hx = px(0), hy = py(1.62 - d), rx = 0.087 * u, ry = 0.112 * u;
  const headPath = () => {
    ctx.beginPath();
    ctx.ellipse(hx, hy - ry * 0.1, rx, ry * 0.9, 0, Math.PI, TAU);
    ctx.quadraticCurveTo(hx + rx * 1.02, hy + ry * 0.4, hx + rx * 0.68, hy + ry * 0.78);
    ctx.quadraticCurveTo(hx + rx * 0.35, hy + ry * 1.02, hx, hy + ry * 1.02);
    ctx.quadraticCurveTo(hx - rx * 0.35, hy + ry * 1.02, hx - rx * 0.68, hy + ry * 0.78);
    ctx.quadraticCurveTo(hx - rx * 1.02, hy + ry * 0.4, hx - rx, hy - ry * 0.1);
    ctx.closePath();
  };
  // 耳
  for (const s of [-1, 1]) {
    ellipse(hx + s * rx * 0.98, hy + ry * 0.08, rx * 0.17, ry * 0.25, s > 0 ? skinD : skin);
    if (near) ellipse(hx + s * rx * 0.98, hy + ry * 0.08, rx * 0.07, ry * 0.13, c(skinA, 0.75));
  }
  const hg = ctx.createLinearGradient(hx - rx, 0, hx + rx, 0);
  hg.addColorStop(0, c(skinA, 1.05)); hg.addColorStop(0.55, skin); hg.addColorStop(1, c(skinA, 0.8));
  ctx.fillStyle = hg; headPath(); ctx.fill();
  if (mid) {
    ctx.save(); headPath(); ctx.clip();
    if (p.beard) { ctx.fillStyle = c(p.hair, 0.95); ctx.globalAlpha = p.beard === 2 ? 0.85 : 0.35; ctx.beginPath(); ctx.ellipse(hx, hy + ry * 0.62, rx * 1.05, ry * 0.5, 0, 0, Math.PI); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.fillStyle = `rgba(0,0,0,${0.1 * (1 - fog)})`; ctx.beginPath(); ctx.ellipse(hx, hy + ry * 1.05, rx * 0.8, ry * 0.2, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  // ---- 髪 ----
  const hc = c(p.hair), hcL = c(p.hair, 1.35);
  const cap = (sc = 1) => { ctx.beginPath(); ctx.ellipse(hx, hy - ry * 0.2, rx * 1.07 * sc, ry * 0.86 * sc, 0, Math.PI, TAU); ctx.quadraticCurveTo(hx + rx * 0.5, hy - ry * 0.48, hx, hy - ry * 0.42); ctx.quadraticCurveTo(hx - rx * 0.6, hy - ry * 0.5, hx - rx * 1.07 * sc, hy - ry * 0.2); ctx.fill(); };
  ctx.fillStyle = hc;
  switch (p.hairStyle) {
    case 'short': cap(); ctx.fillRect(hx - rx * 1.06, hy - ry * 0.25, rx * 0.22, ry * 0.42); ctx.fillRect(hx + rx * 0.84, hy - ry * 0.25, rx * 0.22, ry * 0.42); break;
    case 'buzz': ctx.globalAlpha = 0.6; cap(0.98); ctx.globalAlpha = 1; break;
    case 'curly': for (let i = 0; i <= 7; i++) { const a = Math.PI + (i / 7) * Math.PI; circle(hx + Math.cos(a) * rx * 0.95, hy - ry * 0.25 + Math.sin(a) * ry * 0.78, rx * 0.34, hc); } break;
    case 'bald': if (mid) ellipse(hx - rx * 0.3, hy - ry * 0.65, rx * 0.3, ry * 0.14, 'rgba(255,255,255,0.28)'); break;
    case 'long': case 'bob': {
      cap(1.03);
      const hl = p.hairStyle === 'long' ? 1.85 : 1.15;
      ctx.beginPath(); ctx.moveTo(hx - rx * 1.1, hy - ry * 0.3); ctx.quadraticCurveTo(hx - rx * 1.2, hy + ry * hl * 0.5, hx - rx * 0.95, hy + ry * hl); ctx.lineTo(hx - rx * 0.78, hy + ry * hl * 0.7); ctx.quadraticCurveTo(hx - rx * 0.85, hy, hx - rx * 0.6, hy - ry * 0.45); ctx.fill();
      ctx.beginPath(); ctx.moveTo(hx + rx * 1.1, hy - ry * 0.3); ctx.quadraticCurveTo(hx + rx * 1.2, hy + ry * hl * 0.5, hx + rx * 0.95, hy + ry * hl); ctx.lineTo(hx + rx * 0.78, hy + ry * hl * 0.7); ctx.quadraticCurveTo(hx + rx * 0.85, hy, hx + rx * 0.6, hy - ry * 0.45); ctx.fill();
      break;
    }
    case 'pony': cap(); ctx.beginPath(); ctx.ellipse(hx + rx * 1.0, hy + ry * 0.1, rx * 0.25, ry * 0.65, -0.35, 0, TAU); ctx.fill(); break;
    case 'bun': cap(); circle(hx, hy - ry * 1.02, rx * 0.42, hc); break;
  }
  if (mid && p.hairStyle !== 'bald' && p.hairStyle !== 'buzz') {
    ctx.strokeStyle = hcL; ctx.lineWidth = Math.max(0.6, 0.012 * u); ctx.globalAlpha = 0.5;
    ctx.beginPath(); ctx.ellipse(hx - rx * 0.1, hy - ry * 0.55, rx * 0.6, ry * 0.3, -0.2, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // ---- 顔 ----
  const ey = hy - ry * 0.02;
  if (near) {
    if (!p.goggles) {
      for (const s of [-1, 1]) {
        const ex = hx + s * rx * 0.4;
        ctx.fillStyle = c(hex('#f6f2ea'));
        ctx.beginPath(); ctx.moveTo(ex - rx * 0.2, ey); ctx.quadraticCurveTo(ex, ey - ry * 0.11, ex + rx * 0.2, ey); ctx.quadraticCurveTo(ex, ey + ry * 0.08, ex - rx * 0.2, ey); ctx.fill();
        circle(ex + rx * 0.02, ey, rx * 0.085, c(p.eye));
        circle(ex + rx * 0.02, ey, rx * 0.042, c(hex('#111111')));
        circle(ex - rx * 0.01, ey - ry * 0.025, rx * 0.025, 'rgba(255,255,255,.8)');
        ctx.strokeStyle = c(skinA, 0.55); ctx.lineWidth = Math.max(0.6, 0.006 * u);
        ctx.beginPath(); ctx.moveTo(ex - rx * 0.21, ey); ctx.quadraticCurveTo(ex, ey - ry * 0.12, ex + rx * 0.21, ey); ctx.stroke();
        ctx.strokeStyle = c(p.hair, 0.9); ctx.lineWidth = Math.max(0.8, ry * 0.065);
        ctx.beginPath(); ctx.moveTo(ex - s * rx * 0.2 - rx * 0.02 * s, ey - ry * 0.2); ctx.quadraticCurveTo(ex, ey - ry * (cheer ? 0.33 : 0.29), ex + s * rx * 0.24, ey - ry * 0.21); ctx.stroke();
      }
    }
    // 鼻
    ctx.fillStyle = c(skinA, 0.8);
    ctx.beginPath(); ctx.moveTo(hx + rx * 0.02, ey + ry * 0.02); ctx.lineTo(hx + rx * 0.16, hy + ry * 0.34); ctx.lineTo(hx - rx * 0.02, hy + ry * 0.38); ctx.closePath(); ctx.fill();
    circle(hx - rx * 0.09, hy + ry * 0.37, rx * 0.04, c(skinA, 0.6)); circle(hx + rx * 0.11, hy + ry * 0.37, rx * 0.04, c(skinA, 0.6));
    // 頬
    ellipse(hx - rx * 0.5, hy + ry * 0.25, rx * 0.2, ry * 0.1, `rgba(220,90,80,${0.15 * (1 - fog)})`);
    ellipse(hx + rx * 0.5, hy + ry * 0.25, rx * 0.2, ry * 0.1, `rgba(220,90,80,${0.12 * (1 - fog)})`);
    // 口
    const shout = p.throwAnim > 0 || cheer || p.hitT > 0;
    if (shout) {
      ctx.fillStyle = c(hex('#4a1512')); ctx.beginPath(); ctx.ellipse(hx, hy + ry * 0.6, rx * 0.27, ry * 0.17, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = c(hex('#f4f0e6')); ctx.fillRect(hx - rx * 0.2, hy + ry * 0.46, rx * 0.4, ry * 0.06);
      ellipse(hx, hy + ry * 0.7, rx * 0.15, ry * 0.05, c(hex('#c0504a')));
    } else {
      ctx.fillStyle = c(p.lip);
      ctx.beginPath(); ctx.moveTo(hx - rx * 0.26, hy + ry * 0.58); ctx.quadraticCurveTo(hx - rx * 0.1, hy + ry * 0.5, hx, hy + ry * 0.55); ctx.quadraticCurveTo(hx + rx * 0.1, hy + ry * 0.5, hx + rx * 0.26, hy + ry * 0.58); ctx.quadraticCurveTo(hx, hy + ry * 0.7, hx - rx * 0.26, hy + ry * 0.58); ctx.fill();
      limb(hx - rx * 0.24, hy + ry * 0.58, hx + rx * 0.24, hy + ry * 0.58, Math.max(0.6, 0.005 * u), c(p.lip, 0.6));
    }
  } else if (mid) {
    if (!p.goggles) for (const s of [-1, 1]) {
      ellipse(hx + s * rx * 0.4, ey, rx * 0.18, ry * 0.08, c(hex('#f4f1ea')));
      circle(hx + s * rx * 0.4 + rx * 0.02, ey, rx * 0.08, c(hex('#2b1d14')));
      limb(hx + s * rx * 0.22, ey - ry * 0.2, hx + s * rx * 0.6, ey - ry * 0.22, Math.max(0.6, ry * 0.07), hc);
    }
    limb(hx + rx * 0.02, ey + ry * 0.05, hx + rx * 0.1, hy + ry * 0.32, Math.max(0.6, rx * 0.07), skinD);
    if (p.throwAnim > 0 || cheer || p.hitT > 0) ellipse(hx, hy + ry * 0.6, rx * 0.26, ry * 0.15, c(hex('#5a1e1a')));
    else limb(hx - rx * 0.22, hy + ry * 0.58, hx + rx * 0.22, hy + ry * 0.56, Math.max(0.6, ry * 0.05), c(p.lip, 0.8));
  }
  // 水泳ゴーグル
  if (p.goggles) {
    ctx.fillStyle = c(hex('#1d1d1d')); ctx.fillRect(hx - rx * 1.06, ey - ry * 0.12, rx * 2.12, ry * 0.11);
    for (const s of [-1, 1]) {
      ellipse(hx + s * rx * 0.4, ey - ry * 0.05, rx * 0.31, ry * 0.19, c(hex('#1d1d1d')));
      ellipse(hx + s * rx * 0.4, ey - ry * 0.05, rx * 0.25, ry * 0.14, c(hex(p.gog)));
      if (u > 18) ellipse(hx + s * rx * 0.4 - rx * 0.09, ey - ry * 0.1, rx * 0.08, ry * 0.04, 'rgba(255,255,255,0.75)');
    }
    limb(hx - rx * 0.12, ey - ry * 0.05, hx + rx * 0.12, ey - ry * 0.05, Math.max(0.6, ry * 0.04), c(hex('#1d1d1d')));
  }
  if (p.head) {
    const hcol = c(hex(p.headC));
    if (p.head === 'cap') {
      ctx.fillStyle = hcol; ctx.beginPath(); ctx.ellipse(hx, hy - ry * 0.32, rx * 1.1, ry * 0.85, 0, Math.PI, TAU); ctx.fill();
      ellipse(hx, hy - ry * 0.32, rx * 1.2, ry * 0.14, c(hex(p.headC), 0.8));
      if (mid) circle(hx, hy - ry * 1.15, rx * 0.08, c(hex(p.headC), 0.7));
    } else if (p.head === 'bandana') {
      ctx.fillStyle = hcol; ctx.fillRect(hx - rx * 1.05, hy - ry * 0.55, rx * 2.1, ry * 0.2);
      ellipse(hx + rx * 1.12, hy - ry * 0.42, rx * 0.22, ry * 0.12, hcol, 0.4); ellipse(hx + rx * 1.2, hy - ry * 0.3, rx * 0.12, ry * 0.2, hcol, 0.2);
    } else { ctx.fillStyle = hcol; ctx.beginPath(); ctx.ellipse(hx, hy - ry * 0.14, rx * 1.1, ry * 0.95, 0, Math.PI, TAU); ctx.fill(); if (mid) ellipse(hx - rx * 0.3, hy - ry * 0.75, rx * 0.25, ry * 0.08, 'rgba(255,255,255,0.35)'); }
  }
  // トマトまみれ
  if (p.stain > 0.4) {
    circle(hx - rx * 0.4, hy - ry * 0.75, rx * 0.25, c(TOM));
    circle(hx + rx * 0.55, hy + ry * 0.25, rx * 0.17, `rgba(200,30,18,${0.8 * (1 - fog)})`);
    if (p.stain > 0.7) { circle(hx + rx * 0.2, hy - ry * 0.55, rx * 0.2, c(TOM)); ctx.fillStyle = `rgba(190,22,12,${0.7 * (1 - fog)})`; ctx.fillRect(hx + rx * 0.5, hy + ry * 0.25, rx * 0.08, ry * 0.5); }
  }
}
// プレイヤー（後ろ姿・三人称視点）
function drawPlayer(p) {
  const rel = p.z - cam.z;
  if (rel < 0.5) return;
  const P = proj(p.x, 0, p.z);
  const u = P.s;
  const run = Math.min(1, Math.hypot(G.vel.x, G.vel.z) / 4);
  const frame = G.crouch > 0 ? 'crouch0'
    : G.throwAnim > 0 ? (G.throwAnim > 0.12 ? 'throw0' : 'throw1')
    : run > 0.15 ? 'run' + (Math.floor((((G.runPhase / TAU) % 1) + 1) % 1 * 8) % 8) : 'stand0';
  const spr = getSprite(PLAYER_LOOK, frame);
  const bounce = (frame.startsWith('run') ? Math.abs(Math.sin(G.runPhase)) * 0.05 * run * u : 0) + (G.stun > 0 ? Math.sin(G.t * 9) * 0.02 * u : 0);
  const X = P.x, Y = P.y - bounce;
  const px = (dx) => X + dx * u, py = (dy) => Y - dy * u;
  const c = (a, kk = 1) => col(a, 0, kk);
  ellipse(P.x, P.y, 0.32 * u, 0.08 * u, 'rgba(0,0,0,0.28)');
  const sc = u / spr.u, d = spr.drop;
  ctx.drawImage(spr.cv, X - spr.cx * sc, Y - spr.fy * sc, spr.cv.width * sc, spr.cv.height * sc);
  // 背中のトマトの染み
  if (p.stain > 0.02 || p.blots.length) {
    ctx.save(); torsoPath(ctx, px, py, PLAYER_LOOK, d); ctx.clip();
    ctx.fillStyle = `rgba(200,30,18,${Math.min(0.75, p.stain * 0.8)})`; ctx.fillRect(px(-0.4), py(1.6 - d), 0.8 * u, 0.7 * u);
    for (const bl of p.blots) {
      circle(px(bl.dx), py(bl.dy - d), bl.r * u, 'rgba(190,22,12,0.85)');
      circle(px(bl.dx + bl.r * 0.6), py(bl.dy - d - bl.r * 0.9), bl.r * u * 0.4, 'rgba(190,22,12,0.7)');
      ctx.fillStyle = 'rgba(175,20,10,0.55)'; ctx.fillRect(px(bl.dx) - bl.r * u * 0.15, py(bl.dy - d), bl.r * u * 0.3, bl.r * u * 1.8);
    }
    ctx.restore();
  }
  // 手に持ったトマト
  const h = spr.hands[1];
  if ((G.ammo > 0 && frame !== 'throw1') || (frame === 'crouch0' && G.crouchGot)) {
    circle(px(h[0]), py(h[1]) - 0.02 * u, 0.065 * u, c(TOM));
    circle(px(h[0]) - 0.02 * u, py(h[1]) - 0.04 * u, 0.02 * u, 'rgba(255,255,255,.4)');
  }
  // 後頭部
  const hx = px(0), hy = py(1.62 - d), rx = 0.09 * u, ry = 0.115 * u;
  const skinA = PLAYER_LOOK.skin, skin = c(skinA), skinD = c(skinA, 0.8);
  for (const s of [-1, 1]) ellipse(hx + s * rx * 0.97, hy + ry * 0.05, rx * 0.17, ry * 0.26, s > 0 ? skinD : skin);
  const hg = ctx.createRadialGradient(hx - rx * 0.3, hy - ry * 0.3, 0, hx, hy, rx * 1.2);
  hg.addColorStop(0, c(skinA, 1.05)); hg.addColorStop(1, c(skinA, 0.8));
  ellipse(hx, hy, rx, ry, hg);
  ctx.fillStyle = c(PLAYER_LOOK.hair);
  ctx.beginPath(); ctx.ellipse(hx, hy - ry * 0.08, rx * 1.04, ry * 0.98, 0, Math.PI * 0.92, Math.PI * 2.08); ctx.quadraticCurveTo(hx, hy + ry * 0.95, hx - rx * 1.0, hy + ry * 0.3); ctx.fill();
  ctx.strokeStyle = c(PLAYER_LOOK.hair, 1.6); ctx.lineWidth = Math.max(1, 0.006 * u); ctx.globalAlpha = 0.45;
  for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.moveTo(hx + (i - 3) * rx * 0.22, hy - ry * 0.8); ctx.quadraticCurveTo(hx + (i - 3) * rx * 0.3, hy - ry * 0.1, hx + (i - 3) * rx * 0.25, hy + ry * 0.55); ctx.stroke(); }
  ctx.globalAlpha = 1;
  ctx.fillStyle = c(hex('#1d1d1d')); ctx.fillRect(hx - rx * 1.05, hy - ry * 0.06, rx * 2.1, ry * 0.08);
  const fl = Math.sin(G.t * 12) * 0.03 * u * (0.4 + run);
  ctx.fillStyle = c(hex('#d42a1c'));
  ctx.beginPath(); ctx.ellipse(hx, hy - ry * 0.42, rx * 1.06, ry * 0.14, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(hx + rx * 0.1, hy - ry * 0.4); ctx.lineTo(hx + rx * 0.55 + fl, hy + ry * 0.35); ctx.lineTo(hx + rx * 0.3 + fl, hy + ry * 0.4); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(hx - rx * 0.05, hy - ry * 0.4); ctx.lineTo(hx - rx * 0.4 - fl, hy + ry * 0.3); ctx.lineTo(hx - rx * 0.15 - fl, hy + ry * 0.38); ctx.closePath(); ctx.fill();
  circle(hx, hy - ry * 0.38, rx * 0.14, c(hex('#b01e12')));
  if (p.stain > 0.3) circle(hx - rx * 0.3, hy - ry * 0.6, rx * 0.22, c(TOM));
  if (p.stain > 0.6) circle(hx + rx * 0.4, hy - ry * 0.1, rx * 0.18, c(TOM));
}
// ================= 描画：トラック・トマト =================
function drawTruck(t) {
  const x = t.x, rel = t.z - cam.z;
  const fog = fogAt(Math.max(0, rel));
  const bc = hex(t.box), cc = hex(t.cab);
  // ダンプの荷台（金属製）
  box3(x - 1.3, x + 1.3, 0.85, 2.7, t.z + 2.3, t.z + 9.2, col(bc, fog), col(bc, fog, 0.82), col(hex('#c3271a'), fog), col(hex('#2a2a2a'), fog));
  if (rel < 40) {
    const side = cam.x > x + 1.3 ? 1 : cam.x < x - 1.3 ? -1 : 0;
    if (side) {
      ctx.strokeStyle = col(bc, fog, 0.62); ctx.lineWidth = 1.5; ctx.beginPath();
      for (let zz = t.z + 3; zz < t.z + 9.2; zz += 1.1) { if (zz < cam.z + NEAR) continue; const a = proj(x + side * 1.3, 0.85, zz), c2 = proj(x + side * 1.3, 2.7, zz); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y); }
      ctx.stroke();
    }
  }
  if (t.z + 2.3 > cam.z + NEAR) {
    const M = proj(x, 2.7, t.z + 2.5);
    ctx.beginPath(); ctx.ellipse(M.x, M.y, 1.35 * M.s, 0.55 * M.s, 0, Math.PI, TAU); ctx.fillStyle = col(TOM, fog); ctx.fill();
    for (let i = 0; i < 11; i++) circle(M.x + (i - 5) * 0.24 * M.s, M.y - Math.abs(Math.sin(i * 2.1)) * 0.36 * M.s, 0.11 * M.s, col(hex(i % 2 ? '#e8371f' : '#c81e12'), fog));
  }
  for (const r of t.riders) if (r.z - cam.z > 0.8) drawPerson(r, 2.7);
  // 運転席
  box3(x - 1.25, x + 1.25, 0.5, 3.0, t.z, t.z + 2.3, col(cc, fog), col(cc, fog, 0.82), col(cc, fog, 1.05), col(hex('#333333'), fog));
  if (t.z > cam.z + NEAR) {
    const a = proj(x - 1.05, 2.8, t.z), b = proj(x + 1.05, 1.75, t.z);
    ctx.fillStyle = col(hex('#2d4a63'), fog); ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.fillStyle = `rgba(255,255,255,${0.2 * (1 - fog)})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + (b.x - a.x) * 0.3, a.y); ctx.lineTo(a.x, b.y); ctx.fill();
    const g1 = proj(x - 0.75, 1.4, t.z), g2 = proj(x + 0.75, 0.7, t.z);
    ctx.fillStyle = col(hex('#3a3a3a'), fog); ctx.fillRect(g1.x, g1.y, g2.x - g1.x, g2.y - g1.y);
    ctx.strokeStyle = col(hex('#777777'), fog); ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 1; i < 5; i++) { const yy = g1.y + (g2.y - g1.y) * i / 5; ctx.moveTo(g1.x, yy); ctx.lineTo(g2.x, yy); }
    ctx.stroke();
    const bp1 = proj(x - 1.3, 0.62, t.z - 0.05), bp2 = proj(x + 1.3, 0.35, t.z - 0.05);
    ctx.fillStyle = col(hex('#222222'), fog); ctx.fillRect(bp1.x, bp1.y, bp2.x - bp1.x, bp2.y - bp1.y);
    // スペインのナンバープレート
    const p1 = proj(x - 0.26, 0.6, t.z - 0.06), p2 = proj(x + 0.26, 0.48, t.z - 0.06);
    ctx.fillStyle = col(hex('#f4f4f4'), fog); ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
    ctx.fillStyle = col(hex('#1f3f9f'), fog); ctx.fillRect(p1.x, p1.y, (p2.x - p1.x) * 0.12, p2.y - p1.y);
    if (p2.x - p1.x > 30) { ctx.font = `800 ${(p2.y - p1.y) * 0.8}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#111'; ctx.fillText(t.plate, (p1.x + p2.x) / 2 + (p2.x - p1.x) * 0.06, (p1.y + p2.y) / 2); }
    for (const s of [-1, 1]) {
      const l = proj(x + s * 0.95, 1.05, t.z); circle(l.x, l.y, 0.16 * l.s, col(hex('#fff6b0'), fog));
      const m = proj(x + s * 1.45, 2.3, t.z + 0.3); ctx.fillStyle = col(hex('#222222'), fog); ctx.fillRect(m.x - 0.08 * m.s, m.y - 0.25 * m.s, 0.16 * m.s, 0.5 * m.s);
    }
    // 回転灯
    const on = Math.floor(G.t * 5) % 2 === 0;
    const bcn = proj(x, 3.15, t.z + 0.8);
    ellipse(bcn.x, bcn.y, 0.2 * bcn.s, 0.14 * bcn.s, on ? '#ffb020' : col(hex('#a86a10'), fog));
    if (on) ellipse(bcn.x, bcn.y, 0.5 * bcn.s, 0.3 * bcn.s, `rgba(255,190,40,${0.3 * (1 - fog)})`);
  }
  for (const s of [-1, 1]) for (const dz of [0.6, 6.0, 7.4]) {
    const wz = t.z + dz;
    if (wz < cam.z + 2.5) continue;
    const w = proj(x + s * 1.15, 0.5, wz); ellipse(w.x, w.y, 0.2 * w.s, 0.5 * w.s, col(hex('#1d1d1d'), fog));
  }
}
function drawFiller(f) {
  const rel = f.z - cam.z;
  if (rel < 28 || rel > VIEW) return;
  let fx = f.x;
  for (const t of G.trucks) if (f.z > t.z - 3 && f.z < t.z + 12 && Math.abs(fx - t.x) < 2.2) fx = t.x + (fx >= t.x ? 1 : -1) * 2.4;
  const P = proj(fx, 0, f.z), u = P.s * f.h, fog = fogAt(rel);
  const y = P.y - Math.abs(Math.sin(G.t * f.sp + f.ph)) * 0.06 * u;
  ctx.fillStyle = col(f.skin, fog); ctx.fillRect(P.x - 0.15 * u, y - 0.9 * u, 0.3 * u, 0.9 * u);
  ctx.fillStyle = col(f.shorts, fog); ctx.fillRect(P.x - 0.19 * u, y - 1.05 * u, 0.38 * u, 0.35 * u);
  ctx.fillStyle = col(f.shirt, fog); ctx.fillRect(P.x - 0.22 * u, y - 1.52 * u, 0.44 * u, 0.5 * u);
  if (f.arm) { ctx.fillStyle = col(f.skin, fog); ctx.fillRect(P.x + 0.16 * u, y - 2.0 * u + Math.sin(G.t * 4 + f.ph) * 0.1 * u, 0.08 * u, 0.55 * u); }
  circle(P.x, y - 1.66 * u, 0.12 * u, col(f.skin, fog));
  ctx.fillStyle = col(f.hair, fog); ctx.fillRect(P.x - 0.12 * u, y - 1.8 * u, 0.24 * u, 0.08 * u);
}
function drawHeap(h) {
  const rel = h.z - cam.z;
  if (rel < 0.5) return;
  const fog = fogAt(rel);
  const P = proj(h.x, 0, h.z);
  ellipse(P.x, P.y, 0.65 * P.s, 0.65 * P.s * cam.eye / rel, col(PULP, fog, 0.85));
  const show = Math.min(h.pts.length, h.n * 2 + 1);
  for (let i = h.pts.length - show; i < h.pts.length; i++) {
    const q = h.pts[i];
    const Q = proj(h.x + q.dx, q.dy * Math.min(1, h.n / 5) + 0.06, h.z + q.dz);
    const r = Math.max(1, 0.075 * Q.s);
    circle(Q.x, Q.y, r, col(hex('#d8261a'), fog));
    if (r > 3) circle(Q.x - r * 0.3, Q.y - r * 0.35, r * 0.28, `rgba(255,255,255,${0.35 * (1 - fog)})`);
  }
  if (inPlay() && rel < 30 && G.ammo < MAX_AMMO) {
    const top = proj(h.x, 0.9 + Math.sin(G.t * 5 + h.bob) * 0.08, h.z);
    const s = Math.max(5, top.s * 0.18);
    ctx.fillStyle = 'rgba(255,225,77,0.9)';
    ctx.beginPath(); ctx.moveTo(top.x - s, top.y - s); ctx.lineTo(top.x + s, top.y - s); ctx.lineTo(top.x, top.y); ctx.fill();
  }
}
function drawProj(pr) {
  if (pr.z - cam.z < 0.3) return;
  const S = proj(pr.x, 0, pr.z);
  ellipse(S.x, S.y, Math.max(1, 0.06 * S.s), Math.max(0.5, 0.02 * S.s), 'rgba(0,0,0,.25)');
  const P = proj(pr.x, pr.y, pr.z);
  const r = Math.min(150, Math.max(1.8, 0.065 * P.s));
  circle(P.x, P.y, r, '#d8261a');
  for (let i = 0; i < 4; i++) {
    const a = pr.spin + i * 1.6;
    circle(P.x + Math.cos(a) * r * 0.85, P.y + Math.sin(a) * r * 0.85, r * 0.38, '#c81e12');
  }
  circle(P.x - r * 0.3, P.y - r * 0.3, r * 0.25, 'rgba(255,255,255,.35)');
}
function drawTomato(x, y, r, squash) {
  const sx = 1 + 0.35 * squash, sy = 1 - 0.4 * squash;
  ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy);
  circle(0, 0, r, '#e0281b');
  circle(-r * 0.35, -r * 0.35, r * 0.28, 'rgba(255,255,255,.4)');
  if (squash < 0.5) {
    ctx.fillStyle = '#3d8b37';
    for (let i = 0; i < 5; i++) { const a = i * 1.256; ctx.beginPath(); ctx.ellipse(Math.cos(a) * r * 0.2, -r * 0.88 + Math.sin(a) * r * 0.1, r * 0.22, r * 0.07, a, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
  if (squash > 0.4) {
    for (let i = 0; i < 6; i++) circle(x + Math.cos(i * 1.1) * r * sx, y + Math.sin(i * 1.1) * r * sy * 0.8, r * 0.18 * squash, '#c81e12');
  }
}

// ================= 描画：HUD =================
function drawHand() {
  const speed = Math.hypot(G.vel.x, G.vel.z);
  const bob = Math.sin(G.runPhase) * 10 * Math.min(1, speed / 4);
  const fling = G.throwAnim > 0 ? (G.throwAnim / 0.25) : 0;
  const hx = W - 130 + Math.cos(G.runPhase) * 5 * Math.min(1, speed / 4) - fling * 40;
  const hy = H - 40 + Math.abs(bob) + (G.stun > 0 ? 40 : 0) - fling * 50;
  ctx.fillStyle = '#e8b48f';
  ctx.beginPath(); ctx.moveTo(hx - 30, H + 20); ctx.lineTo(hx - 10, hy + 20); ctx.lineTo(hx + 50, hy + 25); ctx.lineTo(hx + 70, H + 20); ctx.fill();
  ctx.beginPath(); ctx.ellipse(hx + 20, hy + 18, 48, 24, -0.1, 0, TAU); ctx.fill();
  if (G.ammo > 0 && fling < 0.5) drawTomato(hx + 20, hy - 10, 32, 0.75);   // 自動で潰したトマト
  ctx.fillStyle = '#f0f0f0'; ctx.fillRect(hx - 40, H - 8 - fling * 50, 120, 30);
}
function drawHitFx() {
  // 被弾の飛沫（はじける形）
  for (const f of G.fx) {
    const q = 1 - f.life / f.max;
    const r = f.r * (0.4 + q * 0.9);
    ctx.globalAlpha = Math.min(1, f.life / f.max * 1.6);
    ctx.fillStyle = '#d42a18';
    ctx.beginPath();
    const n = f.spikes.length;
    for (let i = 0; i <= n * 2; i++) {
      const a = f.rot + (i / (n * 2)) * TAU;
      const rr = i % 2 === 0 ? r * f.spikes[(i / 2) % n] : r * 0.45;
      const x = f.x + Math.cos(a) * rr, y = f.y + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.fill();
    circle(f.x, f.y, r * 0.38, '#b3170c');
    for (let i = 0; i < 6; i++) { const a = f.rot + i; ellipse(f.x + Math.cos(a) * r * 0.25, f.y + Math.sin(a) * r * 0.25, 5, 3, '#f1d48a', a); }
    ctx.globalAlpha = 1;
  }
  // 画面を伝う雫
  for (const d of G.drops) {
    ctx.globalAlpha = Math.min(1, d.life / d.max * 1.5) * 0.85;
    ctx.fillStyle = '#c51e10';
    rrect(d.x - d.r * 0.25, d.y - d.r * 2.5, d.r * 0.5, d.r * 2.5, d.r * 0.25); ctx.fill();
    circle(d.x, d.y, d.r * 0.55, '#c51e10');
    circle(d.x - d.r * 0.15, d.y - d.r * 0.15, d.r * 0.15, 'rgba(255,255,255,.5)');
    ctx.globalAlpha = 1;
  }
  if (G.hurt > 0) {
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.65);
    g.addColorStop(0, 'rgba(200,20,10,0)'); g.addColorStop(1, `rgba(200,20,10,${G.hurt * 0.55})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
}
function drawHUD() {
  const el = phase === 'battle' ? G.elapsed : phase === 'cease' ? BATTLE_DUR : 0;
  const remain = Math.max(0, BATTLE_DUR - el);
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rrect(14, 12, 210, 64, 14); ctx.fill();
  text('残り', 30, 34, 15, '#fff', 'left', null);
  text(remain.toFixed(1) + '秒', 120, 38, 30, remain < 10 ? '#ff7b6b' : '#fff', 'center', null);
  ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(26, 60, 186, 7);
  ctx.fillStyle = '#e8291c'; ctx.fillRect(26, 60, 186 * (el / BATTLE_DUR), 7);
  // 通りの現在地
  ctx.fillStyle = 'rgba(0,0,0,.4)'; rrect(250, 18, 340, 40, 12); ctx.fill();
  text('Calle del Cid', 262, 30, 12, '#fff', 'left', null);
  text('Plaza ⛪', 578, 30, 12, '#fff', 'right', null);
  ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(264, 44, 312, 5);
  const mk = 264 + 312 * clamp(pl.z / (LEN - 10), 0, 1);
  ctx.fillStyle = '#e8291c'; ctx.fillRect(264, 44, mk - 264, 5);
  circle(mk, 46.5, 7, '#ffe14d');
  // スコア
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rrect(W - 330, 12, 270, 64, 14); ctx.fill();
  text('当てた', W - 300, 30, 14, '#fff', 'center', null);
  text(String(G.hits), W - 300, 56, 30, '#ffe14d', 'center', null);
  text('受けた', W - 210, 30, 14, '#fff', 'center', null);
  text(String(G.received), W - 210, 56, 30, '#ffb3a8', 'center', null);
  text('合計', W - 115, 30, 14, '#fff', 'center', null);
  text(String(score()), W - 115, 56, 30, '#fff', 'center', null);
  if (G.combo > 1) text(`コンボ ×${G.combo}`, W - 195, 96, 20, '#ffe14d');
  // 弾数
  const ay = isTouch ? 84 : H - 62;
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rrect(14, ay, 250, 48, 14); ctx.fill();
  if (G.ammo > 0) { drawTomato(42, ay + 24, 15, 0.6); text('トマトを持っている！ 投げろ', 66, ay + 24, 16, '#fff', 'left', null); }
  else if (G.crouch > 0) { text('しゃがんで拾い中…', 28, ay + 24, 16, '#9cff8a', 'left', null); }
  else { circle(42, ay + 24, 14, 'rgba(255,255,255,.15)'); text('手ぶら：トマトの山へ！', 66, ay + 24, 16, '#ffe14d', 'left', null); }
  // 照準
  if (inPlay()) {
    const tgt = pickTarget(G.aim.x, G.aim.y);
    const ax = G.aim.x - SAFE_L, ay = G.aim.y;
    const c = tgt ? '#7dff6a' : 'rgba(255,255,255,.85)';
    ctx.strokeStyle = c; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(ax, ay, 16, 0, TAU); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ax - 24, ay); ctx.lineTo(ax - 8, ay);
    ctx.moveTo(ax + 8, ay); ctx.lineTo(ax + 24, ay);
    ctx.moveTo(ax, ay - 24); ctx.lineTo(ax, ay - 8);
    ctx.moveTo(ax, ay + 8); ctx.lineTo(ax, ay + 24);
    ctx.stroke();
  }
  // トラック警告
  for (const t of G.trucks) {
    const rel = t.z - pl.z;
    if (rel < 35 && rel > -9 && inPlay() && Math.abs(pl.x - t.x) < 1.9) {
      if (Math.floor(G.t * 6) % 2 === 0) { ctx.fillStyle = 'rgba(255,40,20,.18)'; ctx.fillRect(0, 0, W, H); }
      text(`⚠ トラック！ ${t.x > pl.x ? '← 左' : '右 →'}へよけろ！`, W / 2, 140, 22, '#ffd54a');
    }
  }
  if (G.stun > 0) text('ふらふら…', W / 2, H / 2, 36, '#ffb3a8');
  G.msgs.forEach((m, i) => {
    ctx.globalAlpha = Math.min(1, m.life * 2);
    text(m.t, W / 2, 190 + i * 38, m.big && i === 0 ? 30 : 22, m.color);
    ctx.globalAlpha = 1;
  });
  for (const f of G.floats) { ctx.globalAlpha = Math.min(1, f.life * 2); text(f.t, f.x, f.y, 20, f.color); ctx.globalAlpha = 1; }
  if (phase === 'countdown') {
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H);
    const c = Math.ceil(COUNTDOWN - G.timer);
    text('10:59 — 号砲を待て…', W / 2, H / 2 - 90, 28, '#fff');
    text(String(c), W / 2, H / 2, 110, '#ffe14d');
    text(isTouch ? '左側をスワイプで走る ・ 右側スワイプでねらう ・ 右下ボタンで投げる' : 'WASD / 矢印で走る ・ クリックで投げる（押しっぱなしで連投）', W / 2, H / 2 + 90, 18, '#fff');
    text('トマトは1個だけ持てる。トマトの山に近づくとしゃがんで拾う！', W / 2, H / 2 + 120, 18, '#ffe14d');
  }
  if (phase === 'battle' && G.elapsed < 5) text('走ってトマトの山を拾い、投げまくれ！ 受けた数も得点！', W / 2, H - 110, 20, '#fff');
  if (phase === 'battle' && remain <= 5 && remain > 0) text(String(Math.ceil(remain)), W / 2, H / 2 - 40, 90, 'rgba(255,225,77,.85)');
  if (phase === 'cease') text('¡Se acabó!', W / 2, H / 2 - 40, 72, '#ffe14d');
}

// ================= メインループ =================
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  updateMusic();
  bakeSome(phase === 'battle' || phase === 'cease' ? 1 : 4);
  draw();
  requestAnimationFrame(loop);
}
newWorld();
cam.z = 2;
try { updateBest(JSON.parse(localStorage.getItem('tomatina-best3') || 'null')); } catch (e) { /* noop */ }
requestAnimationFrame(loop);
// テスト用フック
window.__tomatina = { get G() { return G; }, get phase() { return phase; }, cam, startCountdown };
})();
