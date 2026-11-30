'use strict';
(() => {
// ================= 定数 =================
const W = 960, H = 540;
const F = 520;              // 焦点距離(px)
const HZ = H * 0.40;        // 地平線
const STREET = 6;           // 通りの半幅(m)
const FAR = 78;
const MAX_AMMO = 10;
const SQUASH_TIME = 0.35;
const COUNTDOWN = 3;
const BATTLE_DUR = 60;
const CEASE_DUR = 3.5;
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
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const choice = (a) => a[Math.floor(Math.random() * a.length)];
function hex(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
function mixRGB(A, B, t) { return `rgb(${Math.round(lerp(A[0], B[0], t))},${Math.round(lerp(A[1], B[1], t))},${Math.round(lerp(A[2], B[2], t))})`; }
const WHITE = hex('#f6f3ec'), STAIN = hex('#cf2a1b');
const PAVE = hex('#958b82'), PULP = hex('#b8261a');
const REDS = ['#d8261a', '#c81e12', '#e8371f', '#b81b10', '#e14a2a'];

function circle(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); }
function rrect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  else ctx.rect(x, y, w, h);
}
function text(str, x, y, size, color, align = 'center', stroke = 'rgba(0,0,0,.6)') {
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size / 6); ctx.strokeStyle = stroke; ctx.strokeText(str, x, y); }
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}

// ================= カメラ・投影 =================
const cam = { x: 0, eye: 1.6 };
function proj(x, y, z) {
  const zz = z < 0.2 ? 0.2 : z;
  const s = F / zz;
  return { x: W / 2 + (x - cam.x) * s, y: HZ + (cam.eye - y) * s, s };
}
function poly(pts, fill) {
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
const wallQuad = (x, y1, y2, z1, z2) => [proj(x, y1, z1), proj(x, y2, z1), proj(x, y2, z2), proj(x, y1, z2)];

// ================= サウンド =================
const A = { ctx: null, master: null, muted: false, noise: null, crowd: null, music: { on: false, next: 0, step: 0 } };
function initAudio() {
  if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
  try { A.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  A.master = A.ctx.createGain(); A.master.gain.value = A.muted ? 0 : 0.6; A.master.connect(A.ctx.destination);
  const len = A.ctx.sampleRate * 2, buf = A.ctx.createBuffer(1, len, A.ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  A.noise = buf;
  const src = A.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const f = A.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 750; f.Q.value = 0.6;
  A.crowd = A.ctx.createGain(); A.crowd.gain.value = 0;
  src.connect(f).connect(A.crowd).connect(A.master); src.start();
}
function setCrowd(v) { if (A.crowd) A.crowd.gain.setTargetAtTime(v, A.ctx.currentTime, 0.3); }
function noiseHit(dur, freq, vol, type = 'lowpass', q = 1, when = 0) {
  if (!A.ctx) return;
  const t = A.ctx.currentTime + when;
  const src = A.ctx.createBufferSource(); src.buffer = A.noise;
  const f = A.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = A.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(A.master); src.start(t, rand(0, 1.5)); src.stop(t + dur + 0.05);
}
function tone(freq, dur, vol, type = 'sine', slide = null, when = 0) {
  if (!A.ctx) return;
  const t = A.ctx.currentTime + when;
  const o = A.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  const g = A.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(A.master); o.start(t); o.stop(t + dur + 0.05);
}
const sfx = {
  splat(v = 1) { noiseHit(0.18, 1100, 0.5 * v); tone(170, 0.1, 0.25 * v, 'sine', 50); },
  throw() { noiseHit(0.15, 1800, 0.18, 'bandpass', 1.5); },
  whiz() { noiseHit(0.22, 3200, 0.1, 'bandpass', 4); },
  hitme() { noiseHit(0.3, 900, 0.8); tone(120, 0.2, 0.4, 'sine', 40); },
  cannon() { tone(80, 1.2, 1.0, 'sine', 25); noiseHit(1.4, 500, 1.0, 'lowpass', 0.5); noiseHit(0.15, 4000, 0.4, 'highpass'); },
  horn() { for (const w of [0, 0.45]) { tone(311, 0.35, 0.1, 'sawtooth', null, w); tone(392, 0.35, 0.1, 'sawtooth', null, w); } },
  foul() { tone(2600, 0.12, 0.12, 'square'); tone(2600, 0.3, 0.12, 'square', null, 0.16); },
  scoop() { noiseHit(0.08, 700, 0.25); },
  wipe() { noiseHit(0.3, 2500, 0.12, 'bandpass', 0.8); },
  beep(hi) { tone(hi ? 1320 : 880, hi ? 0.4 : 0.15, 0.15, 'square'); },
  bump() { tone(60, 0.5, 0.8, 'sine', 30); noiseHit(0.4, 300, 0.7); },
};
// スパニッシュ風の簡単なBGM（Am-G-F-E）
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const CHORDS = [[57, 60, 64], [55, 59, 62], [53, 57, 60], [52, 56, 59]];
function playStep(step, t) {
  const bar = Math.floor(step / 8) % 4, i = step % 8, ch = CHORDS[bar], when = t - A.ctx.currentTime;
  if (i === 0 || i === 4) tone(mtof(ch[0] - 12), 0.3, 0.12, 'triangle', null, when);
  if ([0, 2, 3, 5, 6].includes(i)) ch.forEach((n, k) => tone(mtof(n), 0.12, 0.025, 'sawtooth', null, when + k * 0.012));
  if (i % 2 === 1) noiseHit(0.03, 5000, 0.08, 'highpass', 1, when);
  if (step % 32 >= 24 && i % 2 === 0) tone(mtof(ch[2] + 12 - (i % 4)), 0.18, 0.04, 'square', null, when);
}
function updateMusic() {
  if (!A.ctx || !A.music.on) return;
  if (A.music.next < A.ctx.currentTime) A.music.next = A.ctx.currentTime + 0.05;
  while (A.music.next < A.ctx.currentTime + 0.15) { playStep(A.music.step++, A.music.next); A.music.next += 60 / 144 / 2; }
}

// ================= 街 =================
const PALETTE = ['#f2e3c6', '#ecd2a4', '#f6efe2', '#e7c49a', '#f0dcc0', '#dcb98c', '#f3e9d2', '#e9cfae'];
let buildings = [], buntings = [];
function genCity() {
  buildings = []; buntings = [];
  for (const side of [-1, 1]) {
    let z = 0.4;
    while (z < FAR) {
      const len = rand(5, 9);
      buildings.push({ side, z1: z, z2: Math.min(FAR, z + len), h: rand(9, 15), color: choice(PALETTE),
        shutter: choice(['#2f6b4f', '#3d5a80', '#7a4b2a', '#4f6d3a']), plastic: Math.random() < 0.8 });
      z += len;
    }
  }
  buildings.sort((a, b) => b.z1 - a.z1);
  for (let z = 9; z < FAR - 4; z += rand(9, 14)) buntings.push({ z, y: rand(7.5, 9), kind: 'bunting' });
}

// ================= ゲーム状態 =================
let G = null;
let phase = 'title';
function newWorld() {
  genCity();
  G = {
    t: 0, elapsed: 0, timer: 0, hits: 0, received: 0, thrown: 0, fouls: 0, combo: 0, maxCombo: 0, comboT: 0,
    ammo: 8, holding: false, squash: 0, aim: { x: W / 2, y: H / 2 }, wipe: 0, scoopT: 0, ducking: false,
    stun: 0, truckHits: 0, persons: [], projs: [], decals: [], wallDecals: [], splats: [], floats: [], particles: [],
    trucks: [], truckPlan: [7, 27, 46], level: 0.12, msgs: [], shake: 0, flash: 0, lastCount: -1,
  };
  cam.x = 0; cam.eye = 1.6;
  for (let i = 0; i < 40; i++) G.persons.push(makePerson(rand(-5.2, 5.2), rand(4.5, 58)));
  for (let i = 0; i < 60; i++) addDecal(rand(-5.8, 5.8), rand(1, 60), rand(0.2, 0.6));
}
function makePerson(x, z) {
  return {
    kind: 'person', x, z, homeX: x, bob: rand(0, 6), bobSp: rand(4, 7), stain: rand(0, 0.08), blots: [],
    throwT: rand(1, 6), throwAnim: 0, hitT: 0, wanderT: rand(1, 4), revenge: false,
    skin: choice(['#f1c9a5', '#e0ac85', '#c98c62', '#8d5a3b', '#f5d5b8']),
    hair: choice(['#2b1d14', '#4a2f1d', '#8a5a2b', '#d9b36c', '#111']),
    shorts: choice(['#2b4c7e', '#1f2a3a', '#6b8e23', '#444', '#3a6ea5', '#7a2e2e']),
    goggles: Math.random() < 0.45, cap: Math.random() < 0.15 ? choice(['#ffd23f', '#3bb3e0', '#fff']) : null,
    shirtless: Math.random() < 0.12,
  };
}
function addDecal(x, z, r) {
  G.decals.push({ x: clamp(x, -5.9, 5.9), z, r, c: choice(REDS) });
  if (G.decals.length > 320) G.decals.shift();
}
function addWallDecal(side, y, z, r) {
  G.wallDecals.push({ side, y, z, r, c: choice(REDS) });
  if (G.wallDecals.length > 120) G.wallDecals.shift();
}
function addMsg(t, color = '#fff', life = 1.8, big = false) {
  G.msgs = G.msgs.filter((m) => m.t !== t);
  G.msgs.unshift({ t, color, life, max: life, big });
  if (G.msgs.length > 4) G.msgs.pop();
}
function addFloat(x, y, t, color) { G.floats.push({ x, y, t, color, life: 1 }); }
function burst(x, y, n, size, colors, spread = 1) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), sp = rand(60, 260) * spread;
    G.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, life: rand(0.4, 0.8), r: rand(0.3, 1) * size, c: choice(colors) });
  }
  if (G.particles.length > 400) G.particles.splice(0, G.particles.length - 400);
}
function addSplat() {
  const s = { x: rand(90, W - 90), y: rand(70, H - 110), r: rand(35, 80), a: 0.9, blobs: [], seeds: [], drips: [] };
  for (let i = 0; i < 7; i++) s.blobs.push({ dx: rand(-0.8, 0.8), dy: rand(-0.8, 0.8), r: rand(0.25, 0.6) });
  for (let i = 0; i < 9; i++) s.seeds.push({ dx: rand(-0.7, 0.7), dy: rand(-0.7, 0.7) });
  for (let i = 0; i < 3; i++) s.drips.push({ dx: rand(-0.6, 0.6), len: 0, max: rand(30, 140), sp: rand(12, 35), w: rand(5, 12) });
  G.splats.push(s);
  if (G.splats.length > 16) G.splats.shift();
}

// ================= フェーズ遷移 =================
const $ = (id) => document.getElementById(id);
const screens = ['title', 'rules', 'result'];
function showScreen(id) { screens.forEach((s) => $(s).classList.toggle('hidden', s !== id)); }
const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

function startRules() { initAudio(); phase = 'rules'; showScreen('rules'); }
function startCountdown() {
  initAudio();
  newWorld();
  phase = 'countdown'; G.timer = 0;
  showScreen(null);
  $('touch').classList.toggle('hidden', !isTouch);
  setCrowd(0.05);
}
function startBattle() {
  phase = 'battle'; G.elapsed = 0; G.flash = 1; G.shake = 0.6;
  sfx.cannon();
  addMsg('11:00 号砲！ トマト合戦スタート！', '#ffe14d', 2.4, true);
  A.music.on = true; setCrowd(0.09);
}
function startCease() {
  phase = 'cease'; G.timer = 0; G.flash = 1; G.shake = 0.6; G.holding = false; G.squash = 0;
  sfx.cannon();
  addMsg('2発目の号砲！ 投げるのをやめろ！', '#ffe14d', 3, true);
  A.music.on = false; setCrowd(0.12);
}
function showResult() {
  phase = 'result';
  $('touch').classList.add('hidden');
  setCrowd(0.03);
  const total = G.hits + G.received;
  $('rHits').textContent = G.hits;
  $('rRecv').textContent = G.received;
  $('rTotal').textContent = total;
  $('rRank').textContent = '称号：' + rankOf(G.hits, G.received);
  const acc = G.thrown ? Math.round((G.hits / G.thrown) * 100) : 0;
  $('rDetail').textContent = `投げた数 ${G.thrown}／命中率 ${acc}%／最大コンボ ${G.maxCombo}／反則 ${G.fouls}／トラック衝突 ${G.truckHits}`;
  let best = null;
  try { best = JSON.parse(localStorage.getItem('tomatina-best') || 'null'); } catch (e) { /* noop */ }
  if (!best || total > best.total) {
    best = { total, hits: G.hits, received: G.received };
    try { localStorage.setItem('tomatina-best', JSON.stringify(best)); } catch (e) { /* noop */ }
    $('rRank').textContent += '　🎉自己ベスト！';
  }
  updateBest(best);
  const tv = TRIVIA.slice().sort(() => Math.random() - 0.5).slice(0, 3);
  $('rTrivia').innerHTML = tv.map((t) => `<li>${t}</li>`).join('');
  showScreen('result');
}
function rankOf(h, r) {
  const total = h + r;
  if (total < 15) return '見物の観光客 👀';
  if (h >= r * 2 && total >= 30) return '赤い狙撃手 🎯';
  if (r >= h * 2 && total >= 30) return 'トマトの受け皿 🥫';
  if (total < 30) return '赤シャツ見習い 👕';
  if (total < 50) return 'トマト戦士 ⚔️';
  if (total < 75) return 'ブニョールの英雄 🏅';
  return 'トマティーナの伝説 👑';
}
function updateBest(best) {
  if (best) $('best').textContent = `自己ベスト：合計 ${best.total}（当てた ${best.hits}／受けた ${best.received}）`;
}
const TRIVIA = [
  'ラ・トマティーナはスペイン・バレンシア州の町ブニョールで、毎年8月の最終水曜日に開かれます。',
  '始まりは1945年。パレード中のケンカで、若者たちが八百屋のトマトを投げ合ったのがきっかけと言われています。',
  '1950年代には一時禁止されましたが、住民がトマトを棺に入れて練り歩く「トマトのお葬式」で抗議し、1957年に復活しました。',
  '使われるトマトは毎年100トン以上。祭り用に育てられた、食用には向かないトマトです。',
  '2013年から参加はチケット制になり、参加者は約2万人に制限されています。',
  '合戦は号砲で始まり、約1時間後の2発目の号砲で終わります。',
  '祭りの後は消防車やホースの放水で街を洗い流します。トマトの酸で石畳がきれいになるとも言われます。',
  '合戦前には、石鹸を塗った柱の上のハムを取る「パロ・ハボン（Palo Jabón）」が行われます。',
  '沿道の建物は、トマトから守るために大きなビニールシートで覆われます。',
  '2002年、スペインの「国際観光祭（Fiesta de Interés Turístico Internacional）」に指定されました。',
];

// ================= 入力 =================
const keys = {};
const touchKeys = { left: false, right: false, duck: false };
let throwPointer = null;
const inPlay = () => phase === 'battle' || phase === 'cease';

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
  const first = !keys[k];
  keys[k] = true;
  if (!first) return;
  if (k === 'm') toggleMute();
  if (inPlay() && (k === 'w' || k === 'arrowup' || k === 'e')) wipe();
  if (k === 'enter') {
    if (phase === 'title') startRules();
    else if (phase === 'rules' || phase === 'result') startCountdown();
  }
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

function toLogical(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
}
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  if (!inPlay()) return;
  if (e.button === 2) { wipe(); return; }
  G.aim = toLogical(e);
  throwPointer = e.pointerId;
  G.holding = true; G.squash = 0;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
});
canvas.addEventListener('pointermove', (e) => {
  if (!G) return;
  if (e.pointerType === 'mouse' || e.pointerId === throwPointer) G.aim = toLogical(e);
});
window.addEventListener('pointerup', (e) => {
  if (e.pointerId === throwPointer) { throwPointer = null; releaseThrow(); }
});
window.addEventListener('pointercancel', (e) => {
  if (e.pointerId === throwPointer) { throwPointer = null; if (G) { G.holding = false; G.squash = 0; } }
});
document.querySelectorAll('#touch button').forEach((b) => {
  const k = b.dataset.k;
  const on = (e) => { e.preventDefault(); initAudio(); b.classList.add('on'); if (k === 'wipe') wipe(); else touchKeys[k] = true; };
  const off = () => { b.classList.remove('on'); if (k !== 'wipe') touchKeys[k] = false; };
  b.addEventListener('pointerdown', on);
  b.addEventListener('pointerup', off);
  b.addEventListener('pointercancel', off);
  b.addEventListener('pointerleave', off);
});
$('btnStart').addEventListener('click', startRules);
$('btnGo').addEventListener('click', startCountdown);
$('btnRetry').addEventListener('click', startCountdown);
$('btnShare').addEventListener('click', () => {
  const s = `🍅ラ・トマティーナ🍅 60秒で 当てた数${G.hits}／受けた数${G.received}（合計${G.hits + G.received}）！ ${location.href}`;
  const done = () => { $('btnShare').textContent = 'コピーしました！'; setTimeout(() => { $('btnShare').textContent = '結果をコピー'; }, 1500); };
  if (navigator.clipboard) navigator.clipboard.writeText(s).then(done, () => {});
});
function toggleMute() {
  A.muted = !A.muted;
  $('mute').textContent = A.muted ? '🔇' : '🔊';
  if (A.master) A.master.gain.value = A.muted ? 0 : 0.6;
}
$('mute').addEventListener('click', (e) => { e.stopPropagation(); initAudio(); toggleMute(); });

function wipe() {
  if (!G || G.wipe > 0) return;
  G.wipe = 0.45; G.holding = false; G.squash = 0;
  sfx.wipe();
}

// ================= 投げる =================
function pickTarget(sx, sy) {
  const list = G.persons.slice().sort((a, b) => a.z - b.z);
  for (const p of list) {
    const P = proj(p.x, 0, p.z);
    const u = P.s, hw = Math.max(9, 0.32 * u), top = P.y - 1.9 * u;
    if (sx > P.x - hw && sx < P.x + hw && sy > top - 6 && sy < P.y + 4) return p;
  }
  return null;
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
  return { x: wall ? wall * STREET : cam.x + dx * z, y: wall ? cam.eye + dy * z : 0, z, wall };
}
function releaseThrow() {
  if (!G || !G.holding) return;
  G.holding = false;
  if (!inPlay() || G.stun > 0) { G.squash = 0; return; }
  if (G.ammo <= 0) { G.squash = 0; addMsg('トマトがない！ しゃがんで拾え（S / ↓）', '#fff', 1.6); return; }
  const whole = G.squash < 1;
  G.ammo--; G.thrown++;
  if (phase === 'cease') { G.fouls++; sfx.foul(); addMsg('反則！ 号砲の後に投げた！', '#ffd54a', 2); }
  else if (whole) { G.fouls++; sfx.foul(); addMsg('反則！ 潰さずに投げた（ノーカウント）', '#ffd54a', 1.8); }
  const target = pickTarget(G.aim.x, G.aim.y);
  const tp = target ? { x: target.x, y: 1.3, z: target.z } : rayWorld(G.aim.x, G.aim.y);
  const s = { x: cam.x + 0.35, y: cam.eye - 0.35, z: 0.4 };
  const dist = Math.hypot(tp.x - s.x, tp.z - s.z);
  G.projs.push({ kind: 'player', sx: s.x, sy: s.y, sz: s.z, tx: tp.x, ty: tp.y, tz: tp.z, x: s.x, y: s.y, z: s.z,
    t: 0, dur: 0.2 + dist * 0.017, arc: 0.3 + dist * 0.035, target, whole, wall: tp.wall, spin: rand(0, 6), foul: whole || phase === 'cease' });
  G.squash = 0;
  sfx.throw();
}
function enemyThrow(fx, fy, fz) {
  const tx = cam.x + rand(-0.95, 0.95);
  G.projs.push({ kind: 'enemy', sx: fx, sy: fy, sz: fz, tx, ty: 1.45, tz: 0.25, x: fx, y: fy, z: fz,
    t: 0, dur: 0.7 + fz * 0.028, arc: 0.4 + fz * 0.04, spin: rand(0, 6), whole: false });
}
function ambientThrow(from) {
  const cands = G.persons.filter((p) => p !== from && Math.abs(p.z - from.z) < 15);
  if (!cands.length) return;
  const to = choice(cands);
  G.projs.push({ kind: 'amb', sx: from.x, sy: 1.9, sz: from.z, tx: to.x, ty: 1.3, tz: to.z, x: from.x, y: 1.9, z: from.z,
    t: 0, dur: 0.4 + Math.abs(to.z - from.z) * 0.03 + Math.abs(to.x - from.x) * 0.05, arc: 0.6, target: to, spin: rand(0, 6), whole: false });
}
function hitPerson(per, pr) {
  per.stain = Math.min(1, per.stain + 0.15);
  per.hitT = 0.5;
  per.blots.push({ dx: rand(-0.2, 0.2), dy: rand(-1.5, -1.05), r: rand(0.07, 0.13) });
  if (per.blots.length > 10) per.blots.shift();
  const sp = proj(per.x, 1.35, per.z);
  burst(sp.x, sp.y, pr.kind === 'player' ? 12 : 5, Math.max(2, sp.s * 0.06), REDS, Math.min(1.2, sp.s / 60));
  addDecal(per.x + rand(-0.4, 0.4), per.z + rand(-0.3, 0.3), rand(0.2, 0.45));
  if (pr.kind !== 'player') { if (per.z < 15) sfx.splat(0.15); return; }
  sfx.splat(clamp(1.3 - per.z / 40, 0.35, 1));
  if (pr.foul) { addFloat(sp.x, sp.y - 20, '反則', '#ffd54a'); return; }
  G.hits++;
  G.combo++; G.comboT = 2.6; G.maxCombo = Math.max(G.maxCombo, G.combo);
  addFloat(sp.x, sp.y - 20, G.combo > 1 ? `HIT! ×${G.combo}` : 'HIT!', '#fff');
  if (G.combo % 5 === 0) addMsg(`${G.combo}連続ヒット！ ¡Olé!`, '#ffe14d', 1.4);
  if (Math.random() < 0.55) { per.throwT = Math.min(per.throwT, rand(0.4, 1.1)); per.revenge = true; }
}
function getHit() {
  G.received++;
  addSplat(); if (Math.random() < 0.35) addSplat();
  G.shake = Math.max(G.shake, 0.3);
  sfx.hitme();
  G.floats = G.floats.filter((f) => !f.recv);
  G.floats.push({ x: W / 2, y: H / 2 + 60, t: `被弾 ${G.received}`, color: '#ffb3a8', life: 1, recv: true });
  if (G.received % 10 === 0) addMsg(`${G.received}発 受けた！ 真っ赤だ！`, '#ffb3a8', 1.4);
}

// ================= 更新 =================
function update(dt) {
  if (!G) return;
  G.t += dt;
  if (phase === 'countdown') {
    G.timer += dt;
    const c = Math.ceil(COUNTDOWN - G.timer);
    if (c !== G.lastCount && c > 0) { G.lastCount = c; sfx.beep(false); }
    if (G.timer >= COUNTDOWN) startBattle();
  } else if (phase === 'battle') {
    G.elapsed += dt;
    if (G.truckPlan.length && G.elapsed >= G.truckPlan[0]) { G.truckPlan.shift(); spawnTruck(); }
    if (G.elapsed >= BATTLE_DUR) startCease();
  } else if (phase === 'cease') {
    G.timer += dt;
    if (G.timer >= CEASE_DUR) showResult();
  }
  const playing = inPlay() || phase === 'countdown';
  if (playing) updatePlayer(dt);
  updatePersons(dt);
  updateTrucks(dt);
  updateProjs(dt);
  updateEffects(dt);
}
function updatePlayer(dt) {
  let mv = 0;
  if (keys.a || keys.arrowleft || touchKeys.left) mv -= 1;
  if (keys.d || keys.arrowright || touchKeys.right) mv += 1;
  if (G.stun > 0) { G.stun -= dt; mv = 0; }
  cam.x = clamp(cam.x + mv * 4.2 * dt, -4.8, 4.8);
  G.ducking = !!(keys.s || keys.arrowdown || touchKeys.duck) && G.stun <= 0;
  cam.eye += ((G.ducking ? 1.0 : 1.6) - cam.eye) * Math.min(1, dt * 12);
  if (G.ducking && G.ammo < MAX_AMMO && inPlay()) {
    G.scoopT += dt;
    if (G.scoopT > 0.25) { G.scoopT = 0; G.ammo++; sfx.scoop(); }
  } else G.scoopT = 0;
  if (G.holding && G.ammo > 0 && G.wipe <= 0) G.squash = Math.min(1, G.squash + dt / SQUASH_TIME);
  if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; }
  if (G.wipe > 0) G.wipe -= dt;
}
function updatePersons(dt) {
  const throwing = phase === 'battle';
  const prog = phase === 'battle' ? G.elapsed / BATTLE_DUR : 0;
  for (const p of G.persons) {
    p.bob += dt * p.bobSp;
    p.wanderT -= dt;
    if (p.wanderT <= 0) { p.wanderT = rand(1.5, 4); p.homeX = clamp(p.x + rand(-1.5, 1.5), -5.3, 5.3); }
    let tx = p.homeX;
    for (const t of G.trucks) {
      if (t.z > p.z - 4 && t.z < p.z + 16 && Math.abs(p.x - t.x) < 2.4) tx = (p.x >= t.x ? 1 : -1) * 3.4 + t.x * 0.3;
    }
    p.x += clamp(tx - p.x, -1, 1) * dt * 3;
    p.x = clamp(p.x, -5.6, 5.6);
    if (p.throwAnim > 0) p.throwAnim -= dt;
    if (p.hitT > 0) p.hitT -= dt;
    p.throwT -= dt * (phase === 'title' || phase === 'rules' || phase === 'result' ? 0.8 : 1 + prog * 1.3);
    if (p.throwT <= 0) {
      p.throwT = rand(3, 8);
      if (phase === 'cease' || phase === 'countdown') continue;
      p.throwAnim = 0.35;
      const atMe = throwing && p.z < 30 && (p.revenge || Math.random() < 0.28 + prog * 0.25);
      p.revenge = false;
      if (atMe) enemyThrow(p.x + 0.3, 1.9, p.z); else ambientThrow(p);
    }
  }
}
function spawnTruck() {
  G.trucks.push({ kind: 'truck', x: rand(-1, 1), z: 82, speed: 7.5, passed: false, warned: false, dumpT: 0, throwT: 1,
    riders: [makePerson(0, 0), makePerson(0, 0), makePerson(0, 0)] });
}
function updateTrucks(dt) {
  for (const t of G.trucks) {
    t.z -= t.speed * dt;
    if (!t.warned && t.z < 55) { t.warned = true; sfx.horn(); if (inPlay()) addMsg('トラックが来るぞ！ 道の端へよけろ！', '#ffe14d', 2.2); }
    t.dumpT -= dt;
    if (t.dumpT <= 0 && t.z > 0) {
      t.dumpT = 0.12;
      addDecal(t.x + rand(-1.4, 1.4), t.z + rand(2, 8), rand(0.5, 1.1));
      G.level = Math.min(1, G.level + 0.004);
    }
    t.riders.forEach((r, i) => { r.bob += dt * 6; r.throwAnim -= dt; r.x = t.x - 0.8 + i * 0.8; r.z = t.z + 4.5; });
    if (phase === 'battle' && t.z < 32 && t.z > 3) {
      t.throwT -= dt;
      if (t.throwT <= 0) { t.throwT = rand(0.5, 1.1); const r = choice(t.riders); r.throwAnim = 0.35; enemyThrow(r.x, 3.9, r.z); }
    }
    if (!t.passed && t.z < 1) {
      t.passed = true;
      if (inPlay()) {
        if (Math.abs(cam.x - t.x) < 2.0 && G.stun <= 0) {
          G.truckHits++; G.stun = 2.5; G.shake = 1; sfx.bump(); addSplat(); addSplat();
          addMsg('トラックにぶつかった！ 2.5秒動けない…', '#ff8a7a', 2.2);
        } else {
          G.ammo = MAX_AMMO; addMsg('トラックからトマトを補給！ 満タン！', '#9cff8a', 1.6); sfx.scoop();
        }
      }
    }
  }
  G.trucks = G.trucks.filter((t) => t.z > -10);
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
    if (inPlay() && Math.abs(cam.x - pr.tx) < 0.62 && cam.eye > 1.25) getHit();
    else if (inPlay()) sfx.whiz();
    return;
  }
  if (pr.target) { hitPerson(pr.target, pr); return; }
  if (pr.wall) {
    if (pr.y > 0 && pr.y < 15) addWallDecal(pr.wall, pr.y, pr.z, rand(0.25, 0.5));
  } else if (pr.z < 59) addDecal(pr.x, pr.z, rand(0.2, 0.45));
  const P = proj(pr.x, pr.y, pr.z);
  burst(P.x, P.y, 6, Math.max(2, P.s * 0.05), REDS, Math.min(1, P.s / 60));
  if (pr.kind === 'player') { sfx.splat(0.3); G.combo = 0; }
  G.level = Math.min(1, G.level + 0.0015);
}
function updateEffects(dt) {
  if (phase === 'battle') G.level = Math.min(1, G.level + dt * 0.004);
  for (const s of G.splats) {
    s.a -= dt * (G.wipe > 0 ? 2.6 : 0.07);
    for (const d of s.drips) d.len = Math.min(d.max, d.len + d.sp * dt);
  }
  G.splats = G.splats.filter((s) => s.a > 0.03);
  for (const p of G.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; p.life -= dt; }
  G.particles = G.particles.filter((p) => p.life > 0);
  for (const f of G.floats) { f.y -= 40 * dt; f.life -= dt; }
  G.floats = G.floats.filter((f) => f.life > 0);
  for (const m of G.msgs) m.life -= dt;
  G.msgs = G.msgs.filter((m) => m.life > 0);
  G.shake = Math.max(0, G.shake - dt);
  G.flash = Math.max(0, G.flash - dt * 1.5);
}

// ================= 描画 =================
function draw() {
  ctx.setTransform(viewScale, 0, 0, viewScale, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!G) return;
  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-1, 1) * G.shake * 14, rand(-1, 1) * G.shake * 10);
  drawSky(); drawFarEnd(); drawGround(); drawBuildings(); drawWallDecals();
  const list = [...G.persons, ...G.trucks, ...G.projs, ...buntings];
  list.sort((a, b) => b.z - a.z);
  for (const o of list) {
    if (o.kind === 'person') drawPerson(o, 0);
    else if (o.kind === 'truck') drawTruck(o);
    else if (o.kind === 'bunting') drawBunting(o);
    else drawProj(o);
  }
  for (const p of G.particles) circle(p.x, p.y, p.r, p.c);
  ctx.restore();
  if (phase === 'title' || phase === 'rules' || phase === 'result') return;
  drawHand();
  drawSplats();
  drawVignette();
  drawHUD();
  if (G.flash > 0) { ctx.fillStyle = `rgba(255,250,230,${G.flash * 0.8})`; ctx.fillRect(0, 0, W, H); }
}
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, HZ);
  g.addColorStop(0, '#4f9de6'); g.addColorStop(1, '#cfe8f7');
  ctx.fillStyle = g; ctx.fillRect(-40, -40, W + 80, HZ + 42);
}
function drawFarEnd() {
  const L = proj(-STREET, 0, FAR), R = proj(STREET, 16, FAR);
  ctx.fillStyle = '#e6d1ad'; ctx.fillRect(L.x, R.y, R.x - L.x, L.y - R.y);
  const tw = proj(1.5, 26, FAR), tb = proj(-1.5, 16, FAR);
  ctx.fillStyle = '#d9bf93'; ctx.fillRect(tb.x, tw.y, tw.x - tb.x, tb.y - tw.y);
  const top = proj(0, 29, FAR);
  ctx.beginPath(); ctx.moveTo(tb.x, tw.y); ctx.lineTo(top.x, top.y); ctx.lineTo(tw.x, tw.y); ctx.fillStyle = '#b5703f'; ctx.fill();
  const bell = proj(0, 23, FAR);
  ctx.fillStyle = '#4a3326'; rrect(bell.x - tw.s * 0.5, bell.y - tw.s * 0.8, tw.s, tw.s * 1.6, tw.s * 0.5); ctx.fill();
}
function drawGround() {
  poly([proj(-STREET, 0, 0.4), proj(STREET, 0, 0.4), proj(STREET, 0, FAR), proj(-STREET, 0, FAR)], mixRGB(PAVE, PULP, G.level * 0.85));
  for (const d of G.decals) {
    if (d.z < 0.5) continue;
    const P = proj(d.x, 0, d.z);
    const rx = d.r * P.s, ry = rx * cam.eye / d.z;
    ctx.beginPath(); ctx.ellipse(P.x, P.y, rx, Math.max(0.5, ry), 0, 0, Math.PI * 2); ctx.fillStyle = d.c; ctx.fill();
  }
  if (G.level > 0.35) {
    ctx.globalAlpha = (G.level - 0.35) * 0.6;
    for (let z = 2; z < 40; z += 3) {
      const P = proj(Math.sin(z * 1.7 + G.t * 0.5) * 3, 0, z);
      ctx.beginPath(); ctx.ellipse(P.x, P.y, P.s * 1.2, P.s * 0.08, 0, 0, Math.PI * 2); ctx.fillStyle = '#ff8a70'; ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
function drawBuildings() {
  for (const b of buildings) {
    const x = b.side * STREET, len = b.z2 - b.z1;
    poly(wallQuad(x, 0, b.h, b.z1, b.z2), b.color);
    if (b.side < 0) poly(wallQuad(x, 0, b.h, b.z1, b.z2), 'rgba(0,0,0,0.07)');
    poly(wallQuad(x, b.h - 0.45, b.h, b.z1, b.z2), 'rgba(90,50,20,0.35)');
    poly(wallQuad(x, b.h - 0.08, b.h, b.z1, b.z2 + 0.01), 'rgba(0,0,0,0.25)');
    if (b.z1 < 58) {
      const floors = Math.floor(b.h / 3), nw = Math.max(1, Math.floor(len / 2.8));
      for (let f = 1; f < floors; f++) {
        const y0 = f * 3 + 0.6;
        for (let k = 0; k < nw; k++) {
          const zc = b.z1 + (k + 0.5) * (len / nw);
          poly(wallQuad(x, y0, y0 + 1.9, zc - 0.42, zc + 0.42), '#3a2b24');
          poly(wallQuad(x, y0, y0 + 1.9, zc - 0.8, zc - 0.44), b.shutter);
          poly(wallQuad(x, y0, y0 + 1.9, zc + 0.44, zc + 0.8), b.shutter);
          poly(wallQuad(x, y0 - 0.12, y0, zc - 0.9, zc + 0.9), 'rgba(40,30,25,0.6)');
        }
      }
      const dz = b.z1 + len * 0.3;
      poly(wallQuad(x, 0, 2.5, dz, dz + 1.3), '#5a3b28');
    }
    poly(wallQuad(x, 0, Math.min(4, 0.6 + G.level * 3), b.z1, b.z2), `rgba(185,35,22,${0.25 + G.level * 0.4})`);
    if (b.plastic) poly(wallQuad(x, 0, 3.6, b.z1 + 0.15, b.z2 - 0.15), 'rgba(235,245,255,0.38)');
  }
}
function drawWallDecals() {
  for (const d of G.wallDecals) {
    const P = proj(d.side * STREET, d.y, d.z);
    const rx = d.r * P.s * clamp(Math.abs(d.side * STREET - cam.x) / d.z, 0.15, 1);
    ctx.beginPath(); ctx.ellipse(P.x, P.y, Math.max(0.5, rx), d.r * P.s, 0, 0, Math.PI * 2); ctx.fillStyle = d.c; ctx.fill();
  }
}
function drawBunting(b) {
  if (b.z < 1) return;
  const L = proj(-STREET, b.y, b.z), R = proj(STREET, b.y, b.z);
  const sag = 0.9 * L.s;
  ctx.strokeStyle = 'rgba(60,40,30,.7)'; ctx.lineWidth = Math.max(0.5, 0.03 * L.s);
  ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.quadraticCurveTo((L.x + R.x) / 2, L.y + sag * 2, R.x, R.y); ctx.stroke();
  const n = 18;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = lerp(L.x, R.x, t), y = L.y + sag * 4 * t * (1 - t);
    const s = 0.35 * L.s;
    ctx.beginPath(); ctx.moveTo(x - s / 2, y); ctx.lineTo(x + s / 2, y); ctx.lineTo(x, y + s * 1.2); ctx.closePath();
    ctx.fillStyle = i % 2 ? '#c60b1e' : '#ffc400'; ctx.fill();
  }
}
function drawPerson(p, baseY) {
  const P = proj(p.x, baseY, p.z);
  const u = P.s;
  if (P.x < -u || P.x > W + u || p.z < 0.8) return;
  const cheer = phase === 'cease' || phase === 'result';
  const jump = Math.abs(Math.sin(p.bob)) * (cheer ? 0.18 : 0.05) * u;
  const x = P.x, y = P.y - jump;
  const shirt = p.shirtless ? p.skin : mixRGB(WHITE, STAIN, p.stain);
  ctx.fillStyle = p.skin;
  ctx.fillRect(x - 0.17 * u, y - 0.9 * u, 0.13 * u, 0.9 * u);
  ctx.fillRect(x + 0.04 * u, y - 0.9 * u, 0.13 * u, 0.9 * u);
  ctx.fillStyle = '#2a2a2a';
  ctx.fillRect(x - 0.19 * u, y - 0.07 * u, 0.17 * u, 0.07 * u);
  ctx.fillRect(x + 0.02 * u, y - 0.07 * u, 0.17 * u, 0.07 * u);
  ctx.fillStyle = p.shorts; ctx.fillRect(x - 0.23 * u, y - 1.05 * u, 0.46 * u, 0.32 * u);
  // 腕
  const sh = y - 1.48 * u;
  ctx.strokeStyle = p.skin; ctx.lineWidth = Math.max(1, 0.1 * u); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 0.24 * u, sh);
  if (cheer) ctx.lineTo(x - 0.45 * u, sh - 0.5 * u); else ctx.lineTo(x - 0.34 * u, sh + 0.42 * u + Math.sin(p.bob) * 0.05 * u);
  ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 0.24 * u, sh);
  let hx, hy;
  if (p.throwAnim > 0) { hx = x + 0.38 * u; hy = sh - 0.55 * u; }
  else if (cheer) { hx = x + 0.45 * u; hy = sh - 0.5 * u; }
  else { hx = x + 0.4 * u; hy = sh - 0.2 * u - Math.sin(p.bob) * 0.15 * u; }
  ctx.lineTo(hx, hy); ctx.stroke();
  if (p.throwAnim > 0) circle(hx, hy, 0.07 * u, '#d8261a');
  // 胴体
  ctx.fillStyle = shirt; rrect(x - 0.25 * u, y - 1.56 * u, 0.5 * u, 0.56 * u, 0.08 * u); ctx.fill();
  if (p.blots.length && u > 10) {
    ctx.save(); rrect(x - 0.25 * u, y - 1.56 * u, 0.5 * u, 0.56 * u, 0.08 * u); ctx.clip();
    for (const b of p.blots) circle(x + b.dx * u, y + b.dy * u, b.r * u, 'rgba(200,24,12,0.85)');
    ctx.restore();
  }
  // 頭
  const hy0 = y - 1.72 * u, hr = 0.14 * u;
  circle(x, hy0, hr, p.skin);
  ctx.beginPath(); ctx.arc(x, hy0, hr * 1.03, Math.PI, Math.PI * 2); ctx.fillStyle = p.cap || p.hair; ctx.fill();
  if (p.goggles) {
    ctx.fillStyle = '#222'; ctx.fillRect(x - hr * 1.02, hy0 - hr * 0.3, hr * 2.04, hr * 0.32);
    circle(x - hr * 0.42, hy0 - hr * 0.14, hr * 0.3, '#7fd3ff');
    circle(x + hr * 0.42, hy0 - hr * 0.14, hr * 0.3, '#7fd3ff');
  } else if (u > 25) {
    circle(x - hr * 0.4, hy0 - hr * 0.05, hr * 0.1, '#222');
    circle(x + hr * 0.4, hy0 - hr * 0.05, hr * 0.1, '#222');
  }
  if (p.stain > 0.4 && u > 14) circle(x + hr * 0.3, hy0 + hr * 0.4, hr * 0.35, 'rgba(200,24,12,0.8)');
}
function drawBox(x0, x1, y0, y1, z0, z1, front, side, top) {
  const nz0 = Math.max(z0, 0.5);
  if (z1 <= 0.5) return;
  if (cam.x > x1) poly([proj(x1, y0, nz0), proj(x1, y1, nz0), proj(x1, y1, z1), proj(x1, y0, z1)], side);
  if (cam.x < x0) poly([proj(x0, y0, nz0), proj(x0, y1, nz0), proj(x0, y1, z1), proj(x0, y0, z1)], side);
  if (cam.eye > y1) poly([proj(x0, y1, nz0), proj(x1, y1, nz0), proj(x1, y1, z1), proj(x0, y1, z1)], top);
  if (z0 >= 0.5) poly([proj(x0, y0, z0), proj(x1, y0, z0), proj(x1, y1, z0), proj(x0, y1, z0)], front);
}
function drawTruck(t) {
  if (t.z + 9 < 0.5) return;
  const x = t.x;
  drawBox(x - 1.3, x + 1.3, 0.6, 2.3, t.z + 2.2, t.z + 9, '#6b4a2e', '#7d5836', '#c3271a');
  if (t.z + 2.2 > 0.5) {
    const M = proj(x, 2.3, t.z + 2.4);
    ctx.beginPath(); ctx.ellipse(M.x, M.y, 1.35 * M.s, 0.45 * M.s, 0, Math.PI, Math.PI * 2); ctx.fillStyle = '#d42a1c'; ctx.fill();
    for (let i = 0; i < 9; i++) circle(M.x + (i - 4) * 0.28 * M.s, M.y - Math.abs(Math.sin(i * 2.1)) * 0.3 * M.s, 0.12 * M.s, '#e8371f');
  }
  for (const r of t.riders) if (r.z > 0.8) drawPerson(r, 2.3);
  drawBox(x - 1.25, x + 1.25, 0.4, 2.8, t.z, t.z + 2.2, '#f2f2f2', '#d0d0d0', '#e0e0e0');
  if (t.z >= 0.5) {
    const a = proj(x - 1.05, 2.6, t.z), b = proj(x + 1.05, 1.6, t.z);
    ctx.fillStyle = '#2d4a63'; ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    const g1 = proj(x - 0.7, 1.2, t.z), g2 = proj(x + 0.7, 0.6, t.z);
    ctx.fillStyle = '#555'; ctx.fillRect(g1.x, g1.y, g2.x - g1.x, g2.y - g1.y);
    for (const s of [-1, 1]) {
      const l = proj(x + s * 0.95, 0.95, t.z); circle(l.x, l.y, 0.16 * l.s, '#fff6b0');
      const w = proj(x + s * 1.0, 0.4, t.z + 0.3); circle(w.x, w.y, 0.4 * w.s, '#1d1d1d');
    }
  }
}
function drawProj(pr) {
  if (pr.z < 0.3) return;
  const S = proj(pr.x, 0, pr.z);
  ctx.beginPath(); ctx.ellipse(S.x, S.y, Math.max(1, 0.06 * S.s), Math.max(0.5, 0.02 * S.s), 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fill();
  const P = proj(pr.x, pr.y, pr.z);
  const r = Math.min(150, Math.max(1.8, 0.065 * P.s));
  circle(P.x, P.y, r, '#d8261a');
  if (!pr.whole) {
    for (let i = 0; i < 4; i++) {
      const a = pr.spin + i * 1.6;
      circle(P.x + Math.cos(a) * r * 0.85, P.y + Math.sin(a) * r * 0.85, r * 0.38, '#c81e12');
    }
  } else {
    circle(P.x, P.y - r * 0.85, r * 0.3, '#3d8b37');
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
    for (let i = 0; i < 5; i++) { const a = i * 1.256; ctx.beginPath(); ctx.ellipse(Math.cos(a) * r * 0.2, -r * 0.88 + Math.sin(a) * r * 0.1, r * 0.22, r * 0.07, a, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
  if (squash > 0.4) {
    for (let i = 0; i < 6; i++) circle(x + Math.cos(i * 1.1 + G.t * 3) * r * sx, y + Math.sin(i * 1.1) * r * sy * 0.8, r * 0.18 * squash, '#c81e12');
  }
}
function drawHand() {
  if (!inPlay() && phase !== 'countdown') return;
  const duckOff = (1.6 - cam.eye) * 90;
  const hx = W - 130, hy = H - 40 + duckOff + (G.stun > 0 ? 40 : 0);
  ctx.fillStyle = '#e8b48f';
  ctx.beginPath(); ctx.moveTo(hx - 30, H + 20); ctx.lineTo(hx - 10, hy + 20); ctx.lineTo(hx + 50, hy + 25); ctx.lineTo(hx + 70, H + 20); ctx.fill();
  ctx.beginPath(); ctx.ellipse(hx + 20, hy + 18, 48, 24, -0.1, 0, Math.PI * 2); ctx.fill();
  if (G.ammo > 0) {
    drawTomato(hx + 20, hy - 14, 34, G.squash);
    if (G.holding) {
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.4)';
      ctx.beginPath(); ctx.arc(hx + 20, hy - 14, 50, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = G.squash >= 1 ? '#7dff6a' : '#ffd54a';
      ctx.beginPath(); ctx.arc(hx + 20, hy - 14, 50, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * G.squash); ctx.stroke();
      text(G.squash >= 1 ? '潰した！離して投げろ' : '潰し中…', hx + 10, hy - 80, 16, G.squash >= 1 ? '#7dff6a' : '#ffd54a');
    }
  }
  ctx.fillStyle = '#f0f0f0'; ctx.fillRect(hx - 40, H - 8 + duckOff, 120, 20);
}
function drawSplats() {
  for (const s of G.splats) {
    ctx.globalAlpha = s.a;
    for (const d of s.drips) {
      ctx.fillStyle = '#b91a0e';
      rrect(s.x + d.dx * s.r - d.w / 2, s.y, d.w, d.len + s.r * 0.5, d.w / 2); ctx.fill();
      circle(s.x + d.dx * s.r, s.y + d.len + s.r * 0.5, d.w * 0.7, '#b91a0e');
    }
    circle(s.x, s.y, s.r * 0.7, '#cc2012');
    for (const b of s.blobs) circle(s.x + b.dx * s.r, s.y + b.dy * s.r, b.r * s.r, '#d42a18');
    circle(s.x, s.y, s.r * 0.4, '#a8170b');
    for (const d of s.seeds) {
      ctx.beginPath(); ctx.ellipse(s.x + d.dx * s.r, s.y + d.dy * s.r, 4, 2.5, d.dx * 3, 0, Math.PI * 2); ctx.fillStyle = '#f1d48a'; ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (G.wipe > 0) {
    const t = 1 - G.wipe / 0.45;
    const x = lerp(-150, W + 150, t);
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(x - 60, 0, 120, H);
    ctx.fillStyle = 'rgba(80,120,200,.85)'; rrect(x - 25, H * 0.25, 50, H * 0.5, 20); ctx.fill();
  }
}
function drawVignette() {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.62);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(10,20,30,0.55)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function drawHUD() {
  // 時計
  const el = phase === 'battle' ? G.elapsed : phase === 'cease' ? BATTLE_DUR : 0;
  const remain = Math.max(0, BATTLE_DUR - el);
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rrect(14, 12, 210, 64, 14); ctx.fill();
  text('残り', 30, 34, 15, '#fff', 'left', null);
  text(remain.toFixed(1) + '秒', 120, 38, 30, remain < 10 ? '#ff7b6b' : '#fff', 'center', null);
  ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(26, 60, 186, 7);
  ctx.fillStyle = '#e8291c'; ctx.fillRect(26, 60, 186 * (el / BATTLE_DUR), 7);
  // スコア
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rrect(W - 330, 12, 270, 64, 14); ctx.fill();
  text('当てた', W - 300, 30, 14, '#fff', 'center', null);
  text(String(G.hits), W - 300, 56, 30, '#ffe14d', 'center', null);
  text('受けた', W - 210, 30, 14, '#fff', 'center', null);
  text(String(G.received), W - 210, 56, 30, '#ffb3a8', 'center', null);
  text('合計', W - 115, 30, 14, '#fff', 'center', null);
  text(String(G.hits + G.received), W - 115, 56, 30, '#fff', 'center', null);
  if (G.combo > 1) text(`コンボ ×${G.combo}`, W - 195, 96, 20, '#ffe14d');
  // 弾数
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rrect(14, H - 62, 300, 48, 14); ctx.fill();
  for (let i = 0; i < MAX_AMMO; i++) {
    const x = 38 + i * 27, y = H - 38;
    if (i < G.ammo) drawTomato(x, y, 10, 0); else circle(x, y, 9, 'rgba(255,255,255,.18)');
  }
  if (G.ammo === 0 && inPlay()) text('しゃがんで拾え！(S/↓)', 164, H - 80, 18, '#ffe14d');
  if (G.ducking && inPlay()) text('しゃがみ中：トマトを拾っている（当たらない）', W / 2, H - 30, 16, '#9cff8a');
  // 照準
  if (inPlay()) {
    const tgt = pickTarget(G.aim.x, G.aim.y);
    const c = tgt ? '#7dff6a' : 'rgba(255,255,255,.85)';
    ctx.strokeStyle = c; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(G.aim.x, G.aim.y, 16, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(G.aim.x - 24, G.aim.y); ctx.lineTo(G.aim.x - 8, G.aim.y);
    ctx.moveTo(G.aim.x + 8, G.aim.y); ctx.lineTo(G.aim.x + 24, G.aim.y);
    ctx.moveTo(G.aim.x, G.aim.y - 24); ctx.lineTo(G.aim.x, G.aim.y - 8);
    ctx.moveTo(G.aim.x, G.aim.y + 8); ctx.lineTo(G.aim.x, G.aim.y + 24);
    ctx.stroke();
  }
  // トラック警告
  for (const t of G.trucks) {
    if (t.z < 50 && t.z > 1 && inPlay()) {
      const danger = Math.abs(cam.x - t.x) < 2.0;
      if (danger && Math.floor(G.t * 6) % 2 === 0) {
        ctx.fillStyle = 'rgba(255,40,20,.25)'; ctx.fillRect(0, 0, W, H);
      }
      text(danger ? `⚠ トラック接近！ ${t.x > cam.x ? '← 左' : '右 →'}へよけろ！` : '✓ トラックをよけている', W / 2, 140, 22, danger ? '#ffd54a' : '#9cff8a');
    }
  }
  if (G.stun > 0) text('ふらふら…', W / 2, H / 2, 36, '#ffb3a8');
  // メッセージ
  G.msgs.forEach((m, i) => {
    ctx.globalAlpha = Math.min(1, m.life * 2);
    text(m.t, W / 2, 190 + i * 38, m.big && i === 0 ? 30 : 22, m.color);
    ctx.globalAlpha = 1;
  });
  for (const f of G.floats) { ctx.globalAlpha = Math.min(1, f.life * 2); text(f.t, f.x, f.y, 20, f.color); ctx.globalAlpha = 1; }
  // カウントダウン
  if (phase === 'countdown') {
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H);
    const c = Math.ceil(COUNTDOWN - G.timer);
    text('10:59 — 号砲を待て…', W / 2, H / 2 - 90, 28, '#fff');
    text(String(c), W / 2, H / 2, 110, '#ffe14d');
    text('長押しで潰す → 離して投げる／A・Dで移動／Sでしゃがむ／Wで拭く', W / 2, H / 2 + 90, 18, '#fff');
  }
  if (phase === 'battle' && G.elapsed < 5) text('長押しでトマトを潰してから投げよう！', W / 2, H - 100, 20, '#fff');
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
try { updateBest(JSON.parse(localStorage.getItem('tomatina-best') || 'null')); } catch (e) { /* noop */ }
requestAnimationFrame(loop);
// テスト用フック
window.__tomatina = { get G() { return G; }, get phase() { return phase; }, startCountdown };
})();
