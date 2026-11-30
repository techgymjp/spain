'use strict';
(() => {
// ================= 定数 =================
const W = 960, H = 540;
const F = 520;              // 焦点距離(px)
const HZ = H * 0.40;        // 地平線
const STREET = 5;           // 通りの半幅(m) — ブニョールの細い通り
const WALK = STREET - 0.9;  // 歩道の内側
const LEN = 240;            // 通りの長さ(m)
const VIEW = 85;            // 描画距離
const MAX_AMMO = 15;
const FIRE_INTERVAL = 0.28; // 押しっぱなし連投の間隔
const PICK_R = 1.4;         // 自動で拾う距離
const COUNTDOWN = 3;
const BATTLE_DUR = 60;
const CEASE_DUR = 3.5;
const TAU = Math.PI * 2;
const FONT = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Hiragino Sans","Noto Sans JP",sans-serif';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let viewScale = 1;
function resize() {
  const s = Math.min(window.innerWidth / W, window.innerHeight / H);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.style.width = Math.floor(W * s) + 'px';
  canvas.style.height = Math.floor(H * s) + 'px';
  canvas.width = Math.floor(W * s * dpr);
  canvas.height = Math.floor(H * s * dpr);
  viewScale = s * dpr;
}
window.addEventListener('resize', resize);
resize();

// ================= ユーティリティ =================
const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const choice = (a) => a[Math.floor(Math.random() * a.length)];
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
const cam = { x: 0, z: 0, eye: 1.6 };
const NEAR = 0.3;
function proj(x, y, z) {
  let r = z - cam.z;
  if (r < 0.2) r = 0.2;
  const s = F / r;
  return { x: W / 2 + (x - cam.x) * s, y: HZ + (cam.eye - y) * s, s };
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
function genCity() {
  buildings = []; deco = []; spectators = [];
  for (const side of [-1, 1]) {
    let z = -14;
    while (z < LEN + 4) {
      const bays = choice([2, 2, 3, 3, 3, 4]), bw = rand(2.7, 3.3), len = bays * bw;
      const floors = choice([3, 3, 4, 4, 4, 5]);
      const r = Math.random();
      const plasticTop = r < 0.45 ? 3.7 : r < 0.85 ? 6.7 : 0;
      const b = { side, z1: z, z2: z + len, bays, bw, floors, h: 3.6 + (floors - 1) * 3 + 0.6,
        wall: choice(WALLS), plinth: choice(PLINTHS), shutter: choice(SHUTTERS), blind: choice(BLINDS), door: choice(DOORS),
        sign: choice(SIGNS), plasticTop, lamp: Math.random() < 0.4, ground: [], upper: [] };
      for (let k = 0; k < bays; k++) b.ground.push(choice(['door', 'door', 'shop', 'window', 'garage']));
      for (let f = 1; f < floors; f++) {
        const row = [], y0 = 3.6 + (f - 1) * 3;
        const balconyRow = Math.random() < 0.65;
        for (let k = 0; k < bays; k++) {
          const covered = plasticTop > y0;
          const el = { type: !covered && balconyRow ? 'balcony' : 'window', blind: Math.random() < 0.2 ? 0 : rand(0.15, 0.85),
            plant: Math.random() < 0.4, open: Math.random() < 0.7 };
          if (el.type === 'balcony' && f <= 2 && Math.random() < 0.3) {
            const zc = z + (k + 0.5) * bw;
            const p = makePerson(side * (STREET - 0.4), zc);
            p.spect = true; p.baseY = y0; p.waterT = rand(2, 9);
            el.spect = p; spectators.push(p);
          }
          row.push(el);
        }
        b.upper.push(row);
      }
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
function makePerson(x, z) {
  const female = Math.random() < 0.4;
  return {
    kind: 'person', x, z, homeX: x, homeZ: z, female, hgt: female ? rand(0.9, 0.99) : rand(0.97, 1.07),
    bob: rand(0, 6), bobSp: rand(4, 7), stain: rand(0, 0.12), blots: [], moving: false,
    throwT: rand(1, 6), throwAnim: 0, hitT: 0, wanderT: rand(1, 4), revenge: false,
    skin: choice(SKINS), hair: choice(HAIRS),
    hairStyle: female ? choice(['long', 'pony', 'bob', 'bun', 'long']) : choice(['short', 'short', 'buzz', 'curly', 'bald', 'short']),
    top: female ? choice(['tee', 'tank', 'tee']) : choice(['tee', 'tee', 'tank', 'none']),
    shirt: choice(SHIRTS), shorts: choice(SHORTS), shoes: choice(SHOES),
    goggles: Math.random() < 0.5, gog: choice(['#58c4ff', '#222222', '#9fe8ff', '#ffcc33']),
    head: Math.random() < 0.18 ? choice(['cap', 'bandana', 'swimcap']) : null, headC: choice(['#d42a1c', '#1f4e8c', '#f2f2f2', '#2e8b57', '#ffcc00']),
    beard: !female && Math.random() < 0.3,
  };
}
function newWorld() {
  genCity();
  G = {
    t: 0, elapsed: 0, timer: 0, hits: 0, received: 0, thrown: 0, fouls: 0, combo: 0, maxCombo: 0, comboT: 0,
    ammo: 0, holding: false, fireT: 0, throwAnim: 0, aim: { x: W / 2, y: H / 2 }, stun: 0, truckHits: 0, picked: 0, dist: 0,
    vel: { x: 0, z: 0 }, runPhase: 0, noAmmoT: 0,
    persons: [], projs: [], decals: [], wallDecals: [], heaps: [], fx: [], drops: [], floats: [], particles: [],
    trucks: [], truckPlan: [9, 20, 31, 42, 52], level: 0.1, msgs: [], shake: 0, flash: 0, hurt: 0, lastCount: -1,
  };
  cam.x = 0; cam.z = 0; cam.eye = 1.6;
  for (let i = 0; i < 125; i++) G.persons.push(makePerson(rand(-WALK + 0.3, WALK - 0.3), rand(4.5, LEN - 4)));
  for (let i = 0; i < 30; i++) G.persons.push(makePerson(rand(-WALK, WALK), rand(LEN - 25, LEN - 3)));
  for (let i = 0; i < 260; i++) addDecal(rand(-WALK, WALK), rand(-5, LEN), rand(0.2, 0.6));
  for (let i = 0; i < 5; i++) addHeap(rand(-3.2, 3.2), rand(5, 30), irand(2, 4));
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
  for (let i = 0; i < n * 3 + 3; i++) {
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
  stick.x = stick.y = 0; G.aim = { x: W / 2, y: H * 0.42 };
  setCrowd(0.05); musicOff();
  spawnTruck(62);
  cam.x = 2.4;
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
const stick = { x: 0, y: 0 };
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
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  if (!inPlay()) return;
  if (e.pointerType === 'touch') {
    // スマホ：右側のスワイプで照準を動かす
    aimPointer = e.pointerId; aimLast = { x: e.clientX, y: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    return;
  }
  G.aim = toLogical(e);
  throwPointer = e.pointerId;
  G.holding = true; G.fireT = 0;   // 押した瞬間に投げる（押しっぱなしで連投）
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
});
canvas.addEventListener('pointermove', (e) => {
  if (!G) return;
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
};
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);

// ---- スマホ：左側のバーチャルスティック ----
const zone = $('stickZone'), base = $('stickBase'), knob = $('stickKnob');
const STICK_R = 55;
zone.addEventListener('pointerdown', (e) => {
  e.preventDefault(); initAudio();
  stickPointer = e.pointerId; stickOrigin = { x: e.clientX, y: e.clientY };
  base.style.left = e.clientX + 'px'; base.style.top = e.clientY + 'px';
  base.classList.add('active'); knob.style.transform = 'translate(-50%,-50%)';
  try { zone.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
});
zone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stickPointer) return;
  let dx = e.clientX - stickOrigin.x, dy = e.clientY - stickOrigin.y;
  const d = Math.hypot(dx, dy);
  if (d > STICK_R) { dx *= STICK_R / d; dy *= STICK_R / d; }
  stick.x = dx / STICK_R; stick.y = dy / STICK_R;
  if (Math.hypot(stick.x, stick.y) < 0.15) stick.x = stick.y = 0;
  knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
});
const stickEnd = (e) => {
  if (e.pointerId !== stickPointer) return;
  stickPointer = null; stick.x = stick.y = 0;
  base.classList.remove('active'); knob.style.transform = 'translate(-50%,-50%)';
};
zone.addEventListener('pointerup', stickEnd);
zone.addEventListener('pointercancel', stickEnd);
// ---- スマホ：右下の投げるボタン ----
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
$('btnStart').addEventListener('click', startRules);
$('btnGo').addEventListener('click', startCountdown);
$('btnRetry').addEventListener('click', startCountdown);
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
    if (G.noAmmoT <= 0) { addMsg('トマトがない！ 道路のトマトの山に近づいて拾え！', '#fff', 1.6); G.noAmmoT = 1.2; }
    return;
  }
  G.ammo--; G.thrown++;
  G.throwAnim = 0.25;
  const foul = phase === 'cease';
  if (foul) { G.fouls++; sfx.foul(); addMsg('反則！ 号砲の後に投げた！', '#ffd54a', 2); }
  const target = pickTarget(G.aim.x, G.aim.y);
  const tp = target ? { x: target.x, y: 1.3, z: target.z } : rayWorld(G.aim.x, G.aim.y);
  const s = { x: cam.x + 0.35, y: cam.eye - 0.35, z: cam.z + 0.4 };
  const dist = Math.hypot(tp.x - s.x, tp.z - s.z);
  G.projs.push({ kind: 'player', sx: s.x, sy: s.y, sz: s.z, tx: tp.x, ty: tp.y, tz: tp.z, x: s.x, y: s.y, z: s.z,
    t: 0, dur: 0.2 + dist * 0.017, arc: 0.3 + dist * 0.035, target, whole: false, wall: tp.wall, spin: rand(0, 6), foul });
  sfx.throw();
}
function enemyThrow(fx, fy, fz) {
  const dist = Math.hypot(fx - cam.x, fz - cam.z);
  const dur = 0.65 + dist * 0.032;
  const lead = Math.random() < 0.55 ? rand(0.5, 1.0) : 0;
  const tx = clamp(cam.x + G.vel.x * dur * lead + rand(-0.55, 0.55), -WALK, WALK);
  const tz = cam.z + G.vel.z * dur * lead + rand(-0.5, 0.5);
  G.projs.push({ kind: 'enemy', sx: fx, sy: fy, sz: fz, tx, ty: 1.45, tz, x: fx, y: fy, z: fz,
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
  const P = proj(pr.x, pr.y, Math.max(pr.z, cam.z + 0.5));
  const ix = clamp(P.x, 160, W - 160), iy = clamp(P.y, 120, H - 160);
  for (let i = 0; i < 55; i++) {
    const a = rand(0, TAU), sp = rand(250, 1100);
    G.particles.push({ x: ix, y: iy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 150, g: 1400, life: rand(0.35, 0.7), r: rand(4, 16), c: choice(SPLASH) });
  }
  G.fx.push({ x: ix, y: iy, life: 0.45, max: 0.45, r: rand(110, 160), rot: rand(0, TAU), spikes: Array.from({ length: 12 }, () => rand(0.55, 1.25)) });
  for (let i = 0; i < 4; i++) {
    G.drops.push({ x: ix + rand(-200, 200), y: iy + rand(-120, 120), r: rand(10, 24), vy: rand(20, 70), life: rand(0.8, 1.4), max: 1.4 });
  }
  if (G.drops.length > 16) G.drops.splice(0, G.drops.length - 16);
  G.hurt = 1;
  G.shake = Math.max(G.shake, 0.35);
  sfx.hitme();
  G.floats = G.floats.filter((f) => !f.recv);
  G.floats.push({ x: W / 2, y: H / 2 + 70, t: `被弾！ ${G.received}`, color: '#ffb3a8', life: 1, recv: true });
  if (G.received % 10 === 0) addMsg(`${G.received}発 受けた！ 真っ赤だ！`, '#ffb3a8', 1.4);
}

// ================= 更新 =================
function update(dt) {
  if (!G) return;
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
  if (G.stun > 0) { G.stun -= dt; mx = mz = 0; }
  if (phase === 'countdown') mx = mz = 0;
  const vx = mx * 4.3;
  let vz = mz > 0 ? 5.8 * mz : mz * 3.8;
  // 群衆をかき分ける
  for (const p of G.persons) {
    const rel = p.z - cam.z;
    if (rel > -0.4 && rel < 1.0 && Math.abs(p.x - cam.x) < 0.55) {
      if (vz > 0 && rel > 0) vz *= 0.45;
      p.x += (p.x >= cam.x ? 1 : -1) * dt * 2.8; p.homeX = p.x;
    }
  }
  G.vel.x = lerp(G.vel.x, vx, Math.min(1, dt * 10));
  G.vel.z = lerp(G.vel.z, vz, Math.min(1, dt * 8));
  cam.x = clamp(cam.x + G.vel.x * dt, -WALK + 0.2, WALK - 0.2);
  const oz = cam.z;
  cam.z = clamp(cam.z + G.vel.z * dt, 0, LEN - 14);
  G.dist += Math.abs(cam.z - oz);
  const speed = Math.hypot(G.vel.x, G.vel.z);
  const prev = Math.sin(G.runPhase);
  G.runPhase += dt * speed * 2.1;
  if (speed > 1 && Math.sign(Math.sin(G.runPhase)) !== Math.sign(prev)) sfx.step();
  cam.eye = 1.6 + Math.sin(G.runPhase * 2) * 0.035 * Math.min(1, speed / 4);
  // 近くを通ったトマトの山を自動で拾う
  for (const h of G.heaps) {
    if (h.taken || G.ammo >= MAX_AMMO) continue;
    if (Math.hypot(h.x - cam.x, h.z - (cam.z + 0.5)) < PICK_R) {
      h.taken = true;
      const got = Math.min(h.n, MAX_AMMO - G.ammo);
      G.ammo += got; G.picked += got;
      sfx.pick();
      addFloat(180, isTouch ? 150 : H - 90, `+${got} トマト`, '#9cff8a');
    }
  }
  G.heaps = G.heaps.filter((h) => !h.taken && h.z > cam.z - 5);
  // 押しっぱなしで連投
  G.fireT -= dt; G.noAmmoT -= dt;
  if (G.throwAnim > 0) G.throwAnim -= dt;
  if (G.holding && inPlay() && G.fireT <= 0) { doThrow(); G.fireT = FIRE_INTERVAL; }
  if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; }
}
function updatePersons(dt) {
  const throwing = phase === 'battle';
  const prog = phase === 'battle' ? G.elapsed / BATTLE_DUR : 0;
  const passive = phase === 'title' || phase === 'rules' || phase === 'result';
  for (const p of G.persons) {
    const rel = p.z - cam.z;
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
      p.throwAnim = 0.35;
      const atMe = throwing && rel > 2.5 && rel < 28 && (p.revenge || Math.random() < 0.3 + prog * 0.25);
      p.revenge = false;
      if (atMe) enemyThrow(p.x + 0.3, 1.9, p.z); else if (rel > 0) ambientThrow(p);
    }
  }
}
function updateSpectators(dt) {
  for (const p of spectators) {
    const rel = p.z - cam.z;
    if (rel < 0 || rel > 60) continue;
    p.bob += dt * p.bobSp;
    p.cheer = Math.sin(G.t * 0.7 + p.bobSp) > 0.2;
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
  const z = Math.min(cam.z + ahead, LEN - 2);
  G.trucks.push({ kind: 'truck', x: rand(-0.6, 0.6), z, speed: 6.5, warned: false, dumpD: 0, throwT: 1, hitDone: false,
    riders: [makePerson(0, 0), makePerson(0, 0), makePerson(0, 0)] });
}
function updateTrucks(dt) {
  for (const t of G.trucks) {
    const move = t.speed * dt;
    t.z -= move;
    const rel = t.z - cam.z;
    if (!t.warned && rel < 50) { t.warned = true; sfx.horn(); if (inPlay()) addMsg('トマトのトラックが来たぞ！ 道に落ちたトマトを拾え！', '#ffe14d', 2.2); }
    // 荷台からトマトを道路にばらまく
    t.dumpD += move;
    if (t.dumpD > 3.6) {
      t.dumpD = 0;
      addHeap(t.x + choice([-1, 1]) * rand(0.9, 2.8), t.z + 9.4 + rand(0, 1.2), irand(2, 5));
      for (let i = 0; i < 3; i++) addDecal(t.x + rand(-1.6, 1.6), t.z + rand(8, 10), rand(0.4, 0.9));
      G.level = Math.min(1, G.level + 0.01);
    }
    t.riders.forEach((r, i) => { r.bob += dt * 6; r.throwAnim -= dt; r.x = t.x - 0.8 + i * 0.8; r.z = t.z + 4.5; });
    if (phase === 'battle' && rel < 30 && rel > 3) {
      t.throwT -= dt;
      if (t.throwT <= 0) { t.throwT = rand(0.6, 1.3); const r = choice(t.riders); r.throwAnim = 0.35; enemyThrow(r.x, 3.9, r.z); }
    }
    if (inPlay() && !t.hitDone && cam.z > t.z - 0.5 && cam.z < t.z + 9.3 && Math.abs(cam.x - t.x) < 1.75) {
      t.hitDone = true;
      G.truckHits++; G.stun = 2; G.shake = 1; sfx.bump();
      cam.x = clamp(t.x + (cam.x >= t.x ? 1 : -1) * 2.0, -WALK + 0.2, WALK - 0.2);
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
    if (inPlay() && Math.hypot(cam.x - pr.tx, cam.z - pr.tz) < 0.72) { getHit(pr); return; }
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
  list.sort((a, b) => b.z - a.z);
  for (const o of list) {
    if (o.kind === 'person') drawPerson(o, 0);
    else if (o.kind === 'truck') drawTruck(o);
    else if (o.kind === 'heap') drawHeap(o);
    else if (o.kind === 'bunting') drawBunting(o);
    else if (o.kind === 'cable') drawCable(o);
    else drawProj(o);
  }
  for (const p of G.particles) circle(p.x, p.y, p.r, p.c);
  ctx.restore();
  if (phase === 'title' || phase === 'rules' || phase === 'result') return;
  drawHand();
  drawHitFx();
  drawHUD();
  if (G.flash > 0) { ctx.fillStyle = `rgba(255,250,230,${G.flash * 0.8})`; ctx.fillRect(0, 0, W, H); }
}
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, HZ);
  g.addColorStop(0, '#3d8ad6'); g.addColorStop(0.7, '#a9d0ec'); g.addColorStop(1, '#dce8ee');
  ctx.fillStyle = g; ctx.fillRect(-40, -40, W + 80, HZ + 42);
  // 遠くの山並み（ブニョールを囲む山）
  const off = -cam.x * 3;
  ctx.fillStyle = '#a9b8b4';
  ctx.beginPath(); ctx.moveTo(-60, HZ + 2);
  for (let x = -60; x <= W + 60; x += 20) ctx.lineTo(x, HZ - 95 - 35 * Math.sin((x - off) * 0.008 + 1) - 14 * Math.sin((x - off) * 0.027));
  ctx.lineTo(W + 60, HZ + 2); ctx.fill();
  ctx.fillStyle = '#93a48a';
  ctx.beginPath(); ctx.moveTo(-60, HZ + 2);
  for (let x = -60; x <= W + 60; x += 16) ctx.lineTo(x, HZ - 62 - 22 * Math.sin((x - off * 1.4) * 0.012 + 2.4) - 9 * Math.sin((x - off) * 0.05));
  ctx.lineTo(W + 60, HZ + 2); ctx.fill();
  // 丘の上の城（ブニョール城）
  const cx = W * 0.7 + off * 1.4, cy = HZ - 62 - 22 * Math.sin((W * 0.7) * 0.012 + 2.4) - 18;
  ctx.fillStyle = '#b8a888';
  ctx.fillRect(cx - 40, cy, 80, 22);
  for (let i = 0; i < 9; i++) ctx.fillRect(cx - 40 + i * 9.5, cy - 5, 5, 5);
  ctx.fillRect(cx - 8, cy - 22, 18, 24);
  for (let i = 0; i < 3; i++) ctx.fillRect(cx - 8 + i * 7, cy - 27, 4, 5);
}
function drawFarEnd() {
  const rel = LEN + 4 - cam.z;
  if (rel > VIEW) {
    // 霞んだ通りの奥
    const z = cam.z + VIEW;
    const a = proj(-STREET, 0, z), b = proj(STREET, 13, z);
    ctx.fillStyle = col(HAZE); ctx.fillRect(a.x, b.y, b.x - a.x, a.y - b.y);
    return;
  }
  // 通りの終点：教会のある広場
  const fog = fogAt(rel), z = LEN + 4;
  const tz = z + 14, tf = fogAt(rel + 14);
  box3(1, 5, 0, 31, tz, tz + 4, col(hex('#c99d6d'), tf), null, null, null);
  const bel = [proj(1.6, 24, tz), proj(4.4, 27.5, tz)];
  ctx.fillStyle = col(hex('#3b2a20'), tf);
  for (let i = 0; i < 2; i++) { const w = (bel[1].x - bel[0].x) / 2; rrect(bel[0].x + i * w + w * 0.15, bel[1].y, w * 0.7, bel[0].y - bel[1].y, w * 0.35); ctx.fill(); }
  poly([proj(0.8, 31, tz), proj(5.2, 31, tz), proj(3, 35.5, tz)], col(TERRA, tf));
  const L = proj(-STREET - 6, 0, z), R = proj(STREET + 6, 14, z);
  ctx.fillStyle = col(hex('#e2cfac'), fog); ctx.fillRect(L.x, R.y, R.x - L.x, L.y - R.y);
  const d1 = proj(-1.2, 4.2, z), d2 = proj(1.2, 0, z);
  ctx.fillStyle = col(hex('#3e2c22'), fog); rrect(d1.x, d1.y, d2.x - d1.x, d2.y - d1.y, (d2.x - d1.x) * 0.5); ctx.fill();
  const rw = proj(0, 8.5, z); circle(rw.x, rw.y, rw.s * 1.1, col(hex('#7d5b45'), fog)); circle(rw.x, rw.y, rw.s * 0.8, col(hex('#5b6f86'), fog));
  for (let i = -4; i <= 4; i += 2) { if (Math.abs(i) < 2) continue; const w1 = proj(i - 0.5, 10.5, z), w2 = proj(i + 0.5, 8.5, z); ctx.fillStyle = col(DARKWIN, fog); ctx.fillRect(w1.x, w1.y, w2.x - w1.x, w2.y - w1.y); }
  const e1 = proj(-STREET - 6, 14.3, z), e2 = proj(STREET + 6, 13.7, z);
  ctx.fillStyle = col(TERRA, fog); ctx.fillRect(e1.x, e1.y, e2.x - e1.x, e2.y - e1.y);
}
function drawGround() {
  const n = cam.z + NEAR, f = cam.z + VIEW;
  const base = mixArr(PAVE, PULP, G.level * 0.85);
  const g = ctx.createLinearGradient(0, HZ, 0, H);
  g.addColorStop(0, col(HAZE)); g.addColorStop(0.06, col(base, 0.5)); g.addColorStop(0.3, col(base)); g.addColorStop(1, col(base, 0, 0.92));
  poly([proj(-WALK, 0, n), proj(WALK, 0, n), proj(WALK, 0, f), proj(-WALK, 0, f)], g);
  // 石畳の目地（走ると流れていく）
  ctx.strokeStyle = 'rgba(40,25,20,0.13)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let z = Math.ceil(cam.z / 0.9) * 0.9; z < cam.z + 30; z += 0.9) {
    if (z < n) continue;
    const a = proj(-WALK, 0, z), b = proj(WALK, 0, z);
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  }
  for (let x = -WALK + 1; x < WALK; x += 1.1) { const a = proj(x, 0, n), b = proj(x, 0, cam.z + 30); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
  ctx.stroke();
  // 歩道と縁石
  const sw = mixArr(SIDEW, PULP, G.level * 0.5);
  for (const sd of [-1, 1]) {
    const g2 = ctx.createLinearGradient(0, HZ, 0, H);
    g2.addColorStop(0, col(HAZE)); g2.addColorStop(0.08, col(sw, 0.4)); g2.addColorStop(1, col(sw));
    poly([proj(sd * WALK, 0.13, n), proj(sd * STREET, 0.13, n), proj(sd * STREET, 0.13, f), proj(sd * WALK, 0.13, f)], g2);
    wallRect(sd * WALK, 0, 0.13, n, f, col(hex('#6f675e')));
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
  // 手前側の妻壁（高さの違いが見える）
  if (rel1 > NEAR) poly([proj(x, 0, b.z1), proj(x, b.h, b.z1), proj(x + sd * 10, b.h, b.z1), proj(x + sd * 10, 0, b.z1)], C(b.wall, 0.8));
  wallRect(x, 0, b.h, b.z1, b.z2, C(b.wall));
  // 壁の汚れ（縦のしみ）
  if (rel1 < 40) for (let i = 0; i < b.bays; i++) wallRect(x, 0.9, b.h - 0.5, b.z1 + i * b.bw + 0.05, b.z1 + i * b.bw + 0.18, `rgba(90,70,50,${0.06 * (1 - fog)})`);
  wallRect(x, 0, 0.95, b.z1, b.z2, C(b.plinth));
  const detail = rel1 < 60, fine = rel1 < 28;
  const balconies = [];
  if (detail) {
    for (let f = 1; f < b.floors; f++) { const y = 3.6 + (f - 1) * 3; wallRect(x, y - 0.14, y + 0.04, b.z1, b.z2, C(b.wall, 0.86)); }
    // 1階
    for (let i = 0; i < b.bays; i++) {
      const zc = b.z1 + (i + 0.5) * b.bw;
      if (zc + 1.2 < cam.z + NEAR) continue;
      const t = b.ground[i];
      if (t === 'door') {
        wallRect(x, 0, 2.8, zc - 0.7, zc + 0.7, C(STONE));
        wallRect(x, 0, 2.6, zc - 0.56, zc + 0.56, C(b.door));
        if (fine) { wallRect(x, 0.3, 1.2, zc - 0.45, zc - 0.05, C(b.door, 0.8)); wallRect(x, 0.3, 1.2, zc + 0.05, zc + 0.45, C(b.door, 0.8)); wallRect(x, 1.45, 2.4, zc - 0.45, zc - 0.05, C(b.door, 0.8)); wallRect(x, 1.45, 2.4, zc + 0.05, zc + 0.45, C(b.door, 0.8)); }
      } else if (t === 'shop' || t === 'garage') {
        wallRect(x, 0, 2.95, zc - 1.2, zc + 1.2, C(STONE));
        wallRect(x, 0.02, 2.7, zc - 1.08, zc + 1.08, C(METAL, t === 'garage' ? 0.85 : 1));
        if (fine) { for (let y = 0.2; y < 2.7; y += 0.18) wallRect(x, y, y + 0.04, zc - 1.08, zc + 1.08, C(METAL, 0.75)); }
        if (t === 'shop') wallRect(x, 2.9, 3.35, zc - 1.1, zc + 1.1, C(b.sign));
      } else {
        wallRect(x, 0.95, 2.55, zc - 0.6, zc + 0.6, C(STONE));
        wallRect(x, 1.05, 2.45, zc - 0.5, zc + 0.5, C(DARKWIN));
        if (fine) { ctx.strokeStyle = C(IRON); ctx.lineWidth = Math.max(0.6, proj(x, 1, zc).s * 0.025); ctx.beginPath(); for (let zz = zc - 0.4; zz <= zc + 0.41; zz += 0.16) { if (zz < cam.z + NEAR) continue; const a = proj(x, 1.05, zz), c2 = proj(x, 2.45, zz); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y); } ctx.stroke(); }
      }
    }
    // 上階の窓
    for (let f = 1; f < b.floors; f++) {
      const y0 = 3.6 + (f - 1) * 3;
      for (let i = 0; i < b.bays; i++) {
        const el = b.upper[f - 1][i];
        const zc = b.z1 + (i + 0.5) * b.bw;
        if (zc + 1.2 < cam.z + NEAR) continue;
        const bal = el.type === 'balcony';
        const top = y0 + 2.35, bot = bal ? y0 + 0.02 : y0 + 0.95, hw = bal ? 0.52 : 0.46;
        wallRect(x, bot - 0.1, top + 0.14, zc - hw - 0.1, zc + hw + 0.1, C(TRIM));
        wallRect(x, bot, top, zc - hw, zc + hw, C(DARKWIN));
        if (fine) wallRect(x, bot + 0.1, top - 0.1, zc - hw + 0.05, zc - hw + 0.3, `rgba(170,200,220,${0.22 * (1 - fog)})`);
        const bl = el.blind * (top - bot);
        if (bl > 0) {
          wallRect(x, top - bl, top, zc - hw, zc + hw, C(b.blind));
          if (fine) for (let y = top - bl + 0.1; y < top; y += 0.14) wallRect(x, y, y + 0.03, zc - hw, zc + hw, C(b.blind, 0.82));
        }
        if (el.open) {
          wallRect(x, bot, top, zc - hw - 0.55, zc - hw - 0.1, C(b.shutter));
          wallRect(x, bot, top, zc + hw + 0.1, zc + hw + 0.55, C(b.shutter));
          if (fine) for (let y = bot + 0.15; y < top; y += 0.2) { wallRect(x, y, y + 0.05, zc - hw - 0.55, zc - hw - 0.1, C(b.shutter, 0.75)); wallRect(x, y, y + 0.05, zc + hw + 0.1, zc + hw + 0.55, C(b.shutter, 0.75)); }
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
        if (zz < cam.z + NEAR) continue;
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
    if (el.spect) drawPerson(el.spect, y0 + 0.02);
    if (fine) {
      const P0 = proj(xo, y0, zc);
      ctx.strokeStyle = C(IRON); ctx.lineWidth = Math.max(0.6, P0.s * 0.022); ctx.beginPath();
      for (let zz = z0; zz <= z1 + 0.01; zz += 0.14) {
        if (zz < cam.z + NEAR) continue;
        const a = proj(xo, y0, zz), c2 = proj(xo, y0 + 1.0, zz); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y);
      }
      for (const zz of [z0, z1]) {
        if (zz < cam.z + NEAR) continue;
        for (let t = 0; t <= 1.001; t += 0.25) { const xx = lerp(x, xo, t); const a = proj(xx, y0, zz), c2 = proj(xx, y0 + 1.0, zz); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y); }
      }
      ctx.stroke();
      ctx.lineWidth = Math.max(0.8, P0.s * 0.045); ctx.beginPath();
      const zs = Math.max(z0, cam.z + NEAR);
      let a = proj(x, y0 + 1.0, zs); ctx.moveTo(a.x, a.y);
      a = proj(xo, y0 + 1.0, zs); ctx.lineTo(a.x, a.y);
      a = proj(xo, y0 + 1.0, z1); ctx.lineTo(a.x, a.y);
      a = proj(x, y0 + 1.0, z1); ctx.lineTo(a.x, a.y);
      ctx.stroke();
      if (el.plant) {
        for (const dz of [-0.5, 0.45]) {
          if (zc + dz < cam.z + NEAR) continue;
          const p = proj(xo + sd * 0.05, y0 + 1.08, zc + dz);
          ellipse(p.x, p.y, p.s * 0.2, p.s * 0.12, C(hex('#3f7d3a')));
          for (let j = 0; j < 4; j++) circle(p.x + (j - 1.5) * p.s * 0.09, p.y - p.s * 0.08 + (j % 2) * p.s * 0.05, p.s * 0.04, C(hex('#e23b4e')));
          ctx.fillStyle = C(TERRA); ctx.fillRect(p.x - p.s * 0.12, p.y + p.s * 0.06, p.s * 0.24, p.s * 0.14);
        }
      }
    } else {
      wallRect(xo, y0, y0 + 1.0, z0, z1, `rgba(30,28,26,${0.35 * (1 - fog)})`);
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
  // 瓦の軒
  const xe = x - sd * 0.55;
  box3(Math.min(x, xe), Math.max(x, xe), b.h - 0.38, b.h - 0.12, b.z1, b.z2, C(TERRA), C(TERRA, 0.9), C(TERRA), C(TERRA_D));
  if (fine) {
    ctx.strokeStyle = C(TERRA_D); ctx.lineWidth = 1; ctx.beginPath();
    for (let zz = b.z1 + 0.2; zz < b.z2; zz += 0.25) {
      if (zz < cam.z + NEAR) continue;
      const a = proj(xe, b.h - 0.38, zz), c2 = proj(xe, b.h - 0.12, zz); ctx.moveTo(a.x, a.y); ctx.lineTo(c2.x, c2.y);
    }
    ctx.stroke();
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
function drawPerson(p, baseY) {
  const rel = p.z - cam.z;
  if (rel < 0.7 || rel > VIEW) return;
  const P = proj(p.x, baseY, p.z);
  const u = P.s * p.hgt;
  if (P.x < -u || P.x > W + u || P.y - 2 * u > H) return;
  const fog = fogAt(rel);
  const k = baseY === 0 && p.x > STREET - 3.0 ? 0.8 : 1;
  const c = (a, kk = 1) => col(a, fog, k * kk);
  const cheer = p.spect ? p.cheer : phase === 'cease' || phase === 'result';
  const t = p.bob, sw = Math.sin(t);
  const jump = (cheer ? Math.abs(Math.sin(t)) * 0.12 : Math.abs(sw) * (p.moving ? 0.05 : 0.02)) * u;
  const X = P.x + (p.hitT > 0 ? Math.sin(p.hitT * 40) * 0.03 * u : 0), Y = P.y - jump;
  const px = (dx) => X + dx * u, py = (dy) => Y - dy * u;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (baseY === 0) ellipse(P.x, P.y, 0.3 * u, 0.07 * u, `rgba(0,0,0,${0.22 * (1 - fog)})`);
  const skin = c(p.skin), skinD = c(p.skin, 0.8);
  const simple = u < 14;
  // 脚
  const stride = p.moving ? 1 : 0.35;
  for (const s of [-1, 1]) {
    const l = Math.max(0, s * sw) * 0.08 * stride;
    const kx = s * 0.095 + s * sw * 0.02, ax = s * 0.09;
    limb(px(s * 0.085), py(0.88), px(kx), py(0.5 + l), 0.125 * u, s > 0 ? skinD : skin);
    limb(px(kx), py(0.5 + l), px(ax), py(0.1 + l), 0.092 * u, s > 0 ? skinD : skin);
    if (!simple && u > 30) circle(px(kx), py(0.5 + l), 0.05 * u, s > 0 ? skinD : skin);
    ellipse(px(ax + s * 0.01), py(0.045 + l), 0.07 * u, 0.045 * u, c(p.shoes));
  }
  // ショートパンツ
  const sl = p.female ? 0.74 : 0.6;
  ctx.fillStyle = c(p.shorts); ctx.beginPath();
  ctx.moveTo(px(-0.155), py(1.04)); ctx.lineTo(px(0.155), py(1.04)); ctx.lineTo(px(0.18), py(sl)); ctx.lineTo(px(0.015), py(sl));
  ctx.lineTo(px(0), py(0.83)); ctx.lineTo(px(-0.015), py(sl)); ctx.lineTo(px(-0.18), py(sl)); ctx.closePath(); ctx.fill();
  if (!simple) { ctx.fillStyle = `rgba(0,0,0,${0.15 * (1 - fog)})`; ctx.fillRect(px(0.03), py(1.04), 0.15 * u, (1.04 - sl) * u); }
  // 後ろ髪
  if (p.hairStyle === 'long' || p.hairStyle === 'bob') {
    ctx.fillStyle = c(p.hair, 0.85); rrect(px(-0.11), py(1.68), 0.22 * u, (p.hairStyle === 'long' ? 0.38 : 0.22) * u, 0.05 * u); ctx.fill();
  }
  // 胴体
  const shw = p.female ? 0.17 : 0.2, wai = p.female ? 0.12 : 0.145, hip = p.female ? 0.165 : 0.155;
  const torso = () => {
    ctx.beginPath();
    ctx.moveTo(px(-shw), py(1.44)); ctx.quadraticCurveTo(px(0), py(1.48), px(shw), py(1.44));
    ctx.lineTo(px(shw - 0.025), py(1.3)); ctx.quadraticCurveTo(px(wai), py(1.13), px(hip), py(0.98));
    ctx.lineTo(px(-hip), py(0.98)); ctx.quadraticCurveTo(px(-wai), py(1.13), px(-shw + 0.025), py(1.3)); ctx.closePath();
  };
  const shirtC = p.top === 'none' ? p.skin : mixArr(p.shirt, STAIN, p.stain * 0.85);
  ctx.fillStyle = skinD; ctx.fillRect(px(-0.035), py(1.54), 0.07 * u, 0.12 * u);
  if (p.top === 'tank') {
    ctx.fillStyle = skin; torso(); ctx.fill();
    ctx.fillStyle = c(shirtC); ctx.beginPath();
    ctx.moveTo(px(-0.13), py(1.46)); ctx.lineTo(px(-0.08), py(1.46)); ctx.quadraticCurveTo(px(0), py(1.33), px(0.08), py(1.46)); ctx.lineTo(px(0.13), py(1.46));
    ctx.lineTo(px(shw - 0.035), py(1.28)); ctx.quadraticCurveTo(px(wai), py(1.13), px(hip), py(0.98)); ctx.lineTo(px(-hip), py(0.98));
    ctx.quadraticCurveTo(px(-wai), py(1.13), px(-shw + 0.035), py(1.28)); ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = c(shirtC); torso(); ctx.fill();
    if (p.top === 'tee') ellipse(px(0), py(1.45), 0.055 * u, 0.03 * u, skinD);
  }
  if (!simple) {
    ctx.save(); torso(); ctx.clip();
    ctx.fillStyle = `rgba(0,0,0,${0.14 * (1 - fog)})`; ctx.fillRect(px(0.05), py(1.5), 0.3 * u, 0.6 * u);
    if (p.top === 'none' && u > 30) {
      ctx.strokeStyle = skinD; ctx.lineWidth = Math.max(0.6, 0.012 * u);
      ctx.beginPath(); ctx.arc(px(-0.07), py(1.3), 0.07 * u, 0.2, Math.PI - 0.6); ctx.stroke();
      ctx.beginPath(); ctx.arc(px(0.07), py(1.3), 0.07 * u, 0.6, Math.PI - 0.2); ctx.stroke();
      limb(px(0), py(1.2), px(0), py(1.02), 0.01 * u, skinD);
    } else if (u > 40) {
      ctx.strokeStyle = `rgba(0,0,0,${0.08 * (1 - fog)})`; ctx.lineWidth = 0.01 * u;
      ctx.beginPath(); ctx.moveTo(px(-0.1), py(1.25)); ctx.quadraticCurveTo(px(0), py(1.18), px(0.08), py(1.12)); ctx.stroke();
    }
    for (const bl of p.blots) {
      circle(px(bl.dx), py(bl.dy), bl.r * u, `rgba(190,22,12,${0.85 * (1 - fog)})`);
      if (u > 30) circle(px(bl.dx + bl.r * 0.6), py(bl.dy - bl.r * 0.9), bl.r * u * 0.4, `rgba(190,22,12,${0.7 * (1 - fog)})`);
    }
    ctx.restore();
  }
  // 腕
  for (const s of [-1, 1]) {
    let a1, a2;
    if (cheer) { a1 = 2.5 + 0.25 * Math.sin(G.t * 4 + s + p.bobSp); a2 = a1 + 0.35; }
    else if (s === 1 && p.throwAnim > 0) { const q = p.throwAnim / 0.35; a1 = q > 0.45 ? 2.7 : 1.8; a2 = q > 0.45 ? 3.9 : 1.9; }
    else { const swing = s * sw * (p.moving ? 0.55 : 0.18); a1 = 0.12 + swing; a2 = 0.4 + swing * 1.4; }
    const sx = px(s * (shw - 0.025)), sy = py(1.42);
    const ex = sx + Math.sin(a1) * s * 0.29 * u, ey = sy + Math.cos(a1) * 0.29 * u;
    const hx = ex + Math.sin(a2) * s * 0.26 * u, hy = ey + Math.cos(a2) * 0.26 * u;
    const sk = s > 0 ? skinD : skin;
    limb(sx, sy, ex, ey, 0.085 * u, sk);
    limb(ex, ey, hx, hy, 0.07 * u, sk);
    circle(hx, hy, 0.048 * u, sk);
    if (p.top === 'tee') limb(sx, sy, lerp(sx, ex, 0.42), lerp(sy, ey, 0.42), 0.115 * u, c(shirtC, s > 0 ? 0.86 : 1));
    if (s === 1 && p.throwAnim > 0) circle(hx, hy - 0.03 * u, 0.065 * u, c(TOM));
  }
  // 頭
  const hx = px(0), hy = py(1.6), rx = 0.088 * u, ry = 0.112 * u;
  ellipse(hx - rx, hy + ry * 0.05, rx * 0.2, ry * 0.28, skinD);
  ellipse(hx + rx, hy + ry * 0.05, rx * 0.2, ry * 0.28, skinD);
  ellipse(hx, hy, rx, ry, skin);
  if (!simple) {
    ctx.save(); ctx.beginPath(); ctx.ellipse(hx, hy, rx, ry, 0, 0, TAU); ctx.clip();
    ctx.fillStyle = `rgba(0,0,0,${0.12 * (1 - fog)})`; ctx.fillRect(hx + rx * 0.35, hy - ry, rx, ry * 2);
    if (p.beard) { ctx.fillStyle = c(p.hair, 0.9); ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.ellipse(hx, hy + ry * 0.55, rx * 1.05, ry * 0.55, 0, 0, Math.PI); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.restore();
  }
  // 髪
  const hc = c(p.hair);
  const cap = () => { ctx.beginPath(); ctx.ellipse(hx, hy - ry * 0.18, rx * 1.07, ry * 0.88, 0, Math.PI, TAU); ctx.fill(); };
  ctx.fillStyle = hc;
  switch (p.hairStyle) {
    case 'short': cap(); ctx.fillRect(hx - rx * 1.07, hy - ry * 0.2, rx * 0.25, ry * 0.35); ctx.fillRect(hx + rx * 0.82, hy - ry * 0.2, rx * 0.25, ry * 0.35); break;
    case 'buzz': ctx.globalAlpha = 0.65; cap(); ctx.globalAlpha = 1; break;
    case 'curly': for (let i = 0; i <= 6; i++) { const a = Math.PI + (i / 6) * Math.PI; circle(hx + Math.cos(a) * rx * 0.95, hy - ry * 0.25 + Math.sin(a) * ry * 0.75, rx * 0.36, hc); } break;
    case 'bald': if (!simple) ellipse(hx - rx * 0.3, hy - ry * 0.6, rx * 0.3, ry * 0.15, 'rgba(255,255,255,0.25)'); break;
    case 'long': case 'bob':
      cap(); ctx.fillRect(hx - rx * 1.1, hy - ry * 0.3, rx * 0.3, ry * (p.hairStyle === 'long' ? 1.7 : 1.1)); ctx.fillRect(hx + rx * 0.8, hy - ry * 0.3, rx * 0.3, ry * (p.hairStyle === 'long' ? 1.7 : 1.1)); break;
    case 'pony': cap(); ellipse(hx + rx * 1.05, hy - ry * 0.1, rx * 0.28, ry * 0.6, hc, -0.3); break;
    case 'bun': cap(); circle(hx, hy - ry * 1.05, rx * 0.45, hc); break;
  }
  // 顔
  if (u > 22) {
    const ey = hy - ry * 0.05;
    if (!p.goggles) {
      for (const s of [-1, 1]) {
        ellipse(hx + s * rx * 0.4, ey, rx * 0.19, ry * 0.09, c(hex('#f4f1ea')));
        circle(hx + s * rx * 0.4 + rx * 0.03, ey, rx * 0.09, c(hex('#2b1d14')));
        limb(hx + s * rx * 0.22, ey - ry * 0.2, hx + s * rx * 0.6, ey - ry * 0.22 - (cheer ? ry * 0.05 : 0), Math.max(0.6, ry * 0.07), hc);
      }
    }
    limb(hx + rx * 0.02, ey + ry * 0.05, hx + rx * 0.1, hy + ry * 0.3, Math.max(0.6, rx * 0.07), skinD);
    if (p.throwAnim > 0 || cheer || p.hitT > 0) ellipse(hx, hy + ry * 0.55, rx * 0.26, ry * 0.15, c(hex('#5a1e1a')));
    else limb(hx - rx * 0.22, hy + ry * 0.55, hx + rx * 0.22, hy + ry * 0.53, Math.max(0.6, ry * 0.05), c(hex('#7a3a30')));
  }
  if (p.goggles) {
    ctx.fillStyle = c(hex('#1d1d1d')); ctx.fillRect(hx - rx * 1.05, hy - ry * 0.16, rx * 2.1, ry * 0.14);
    for (const s of [-1, 1]) {
      ellipse(hx + s * rx * 0.4, hy - ry * 0.08, rx * 0.3, ry * 0.18, c(hex(p.gog)));
      if (u > 18) ellipse(hx + s * rx * 0.4 - rx * 0.1, hy - ry * 0.13, rx * 0.08, ry * 0.05, 'rgba(255,255,255,0.7)');
    }
  }
  if (p.head) {
    const hcol = c(hex(p.headC));
    if (p.head === 'cap') { ctx.fillStyle = hcol; ctx.beginPath(); ctx.ellipse(hx, hy - ry * 0.3, rx * 1.1, ry * 0.85, 0, Math.PI, TAU); ctx.fill(); ellipse(hx, hy - ry * 0.32, rx * 1.15, ry * 0.15, hcol); }
    else if (p.head === 'bandana') { ctx.fillStyle = hcol; ctx.fillRect(hx - rx * 1.05, hy - ry * 0.55, rx * 2.1, ry * 0.22); ellipse(hx + rx * 1.1, hy - ry * 0.4, rx * 0.25, ry * 0.15, hcol); }
    else { ctx.fillStyle = hcol; ctx.beginPath(); ctx.ellipse(hx, hy - ry * 0.12, rx * 1.1, ry * 0.95, 0, Math.PI, TAU); ctx.fill(); }
  }
  if (p.stain > 0.45 && u > 12) {
    circle(hx - rx * 0.4, hy - ry * 0.7, rx * 0.25, c(TOM));
    circle(hx + rx * 0.5, hy + ry * 0.3, rx * 0.18, `rgba(200,30,18,${0.8 * (1 - fog)})`);
  }
}

// ================= 描画：トラック・トマト =================
function drawTruck(t) {
  const x = t.x, rel = t.z - cam.z;
  const fog = fogAt(Math.max(0, rel));
  box3(x - 1.3, x + 1.3, 0.75, 2.35, t.z + 2.3, t.z + 9.2, col(hex('#6b4a2e'), fog), col(hex('#7d5836'), fog), col(hex('#c3271a'), fog), col(hex('#3a2a1c'), fog));
  if (t.z + 2.3 > cam.z + NEAR) {
    const M = proj(x, 2.35, t.z + 2.5);
    ctx.beginPath(); ctx.ellipse(M.x, M.y, 1.35 * M.s, 0.5 * M.s, 0, Math.PI, TAU); ctx.fillStyle = col(TOM, fog); ctx.fill();
    for (let i = 0; i < 11; i++) circle(M.x + (i - 5) * 0.24 * M.s, M.y - Math.abs(Math.sin(i * 2.1)) * 0.32 * M.s, 0.11 * M.s, col(hex(i % 2 ? '#e8371f' : '#c81e12'), fog));
  }
  for (const r of t.riders) if (r.z - cam.z > 0.8) drawPerson(r, 2.35);
  // 運転席
  box3(x - 1.25, x + 1.25, 0.45, 2.85, t.z, t.z + 2.3, col(hex('#e9e9e6'), fog), col(hex('#c9c9c5'), fog), col(hex('#dcdcd8'), fog), col(hex('#333333'), fog));
  if (t.z > cam.z + NEAR) {
    const a = proj(x - 1.05, 2.65, t.z), b = proj(x + 1.05, 1.65, t.z);
    ctx.fillStyle = col(hex('#2d4a63'), fog); ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.fillStyle = `rgba(255,255,255,${0.2 * (1 - fog)})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + (b.x - a.x) * 0.3, a.y); ctx.lineTo(a.x, b.y); ctx.fill();
    const g1 = proj(x - 0.7, 1.25, t.z), g2 = proj(x + 0.7, 0.65, t.z);
    ctx.fillStyle = col(hex('#4a4a4a'), fog); ctx.fillRect(g1.x, g1.y, g2.x - g1.x, g2.y - g1.y);
    const bp1 = proj(x - 1.3, 0.6, t.z - 0.05), bp2 = proj(x + 1.3, 0.35, t.z - 0.05);
    ctx.fillStyle = col(hex('#222222'), fog); ctx.fillRect(bp1.x, bp1.y, bp2.x - bp1.x, bp2.y - bp1.y);
    for (const s of [-1, 1]) {
      const l = proj(x + s * 0.95, 1.0, t.z); circle(l.x, l.y, 0.16 * l.s, col(hex('#fff6b0'), fog));
    }
  }
  for (const s of [-1, 1]) for (const dz of [0.5, 6.5]) {
    const wz = t.z + dz;
    if (wz < cam.z + 2.5) continue;
    const w = proj(x + s * 1.15, 0.45, wz); ellipse(w.x, w.y, 0.18 * w.s, 0.45 * w.s, col(hex('#1d1d1d'), fog));
  }
}
function drawHeap(h) {
  const rel = h.z - cam.z;
  if (rel < 0.5) return;
  const fog = fogAt(rel);
  const P = proj(h.x, 0, h.z);
  ellipse(P.x, P.y, 0.65 * P.s, 0.65 * P.s * cam.eye / rel, col(PULP, fog, 0.85));
  for (const q of h.pts) {
    const Q = proj(h.x + q.dx, q.dy + 0.06, h.z + q.dz);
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
  const mk = 264 + 312 * clamp(cam.z / (LEN - 14), 0, 1);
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
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rrect(14, ay, 330, 48, 14); ctx.fill();
  for (let i = 0; i < MAX_AMMO; i++) {
    const x = 34 + i * 20.5, y = ay + 24;
    if (i < G.ammo) drawTomato(x, y, 8, 0); else circle(x, y, 7, 'rgba(255,255,255,.18)');
  }
  if (G.ammo === 0 && inPlay()) text('トマト切れ！ 道路のトマトの山（▼）に近づいて拾え！', 20, isTouch ? ay + 66 : ay - 20, 17, '#ffe14d', 'left');
  // 照準
  if (inPlay()) {
    const tgt = pickTarget(G.aim.x, G.aim.y);
    const c = tgt ? '#7dff6a' : 'rgba(255,255,255,.85)';
    ctx.strokeStyle = c; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(G.aim.x, G.aim.y, 16, 0, TAU); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(G.aim.x - 24, G.aim.y); ctx.lineTo(G.aim.x - 8, G.aim.y);
    ctx.moveTo(G.aim.x + 8, G.aim.y); ctx.lineTo(G.aim.x + 24, G.aim.y);
    ctx.moveTo(G.aim.x, G.aim.y - 24); ctx.lineTo(G.aim.x, G.aim.y - 8);
    ctx.moveTo(G.aim.x, G.aim.y + 8); ctx.lineTo(G.aim.x, G.aim.y + 24);
    ctx.stroke();
  }
  // トラック警告
  for (const t of G.trucks) {
    const rel = t.z - cam.z;
    if (rel < 35 && rel > -9 && inPlay() && Math.abs(cam.x - t.x) < 1.9) {
      if (Math.floor(G.t * 6) % 2 === 0) { ctx.fillStyle = 'rgba(255,40,20,.18)'; ctx.fillRect(0, 0, W, H); }
      text(`⚠ トラック！ ${t.x > cam.x ? '← 左' : '右 →'}へよけろ！`, W / 2, 140, 22, '#ffd54a');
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
    text(isTouch ? '左スティックで走る ・ 右側スワイプでねらう ・ 右下ボタンで投げる' : 'WASD / 矢印で走る ・ クリックで投げる（押しっぱなしで連投）', W / 2, H / 2 + 90, 18, '#fff');
    text('トマトは道路に落ちた山の近くを通ると自動で拾える！', W / 2, H / 2 + 120, 18, '#ffe14d');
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
