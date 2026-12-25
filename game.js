import * as THREE from 'three';
// ============================================================
//  ラ・トマティーナ（three.js 3D版）
// ============================================================
const V3 = THREE.Vector3;
// ================= 定数 =================
let W = 960; const H = 540;
const STREET = 5;           // 通りの半幅(m) — ブニョールの細い通り
const WALK = STREET - 0.9;  // 歩道の内側
const LEN = 240;            // 通りの長さ(m)
const PZ0 = LEN, PZ1 = LEN + 30, PX = 15;   // 通りの先の広場（奥行き30m・幅30m）
const limX = (z) => (z > LEN + 0.6 ? PX - 1.2 : WALK - 0.2);   // その位置で動ける横幅
const VIEW = 90;            // 描画距離の目安
const MAX_AMMO = 2;         // トマトは2個まで持てる（一度に2個拾う）
const FIRE_INTERVAL = 0.28;
const PICK_R = 1.1;
const CROUCH_TIME = 0.5;    // しゃがんで拾う時間
const THROW_T = 0.62;        // 投げる動作の長さ（振りかぶり→リリース→振り抜き）
const RELEASE = 0.55;        // 動作のこの割合でトマトが手から離れる
const COUNTDOWN = 3;
const BATTLE_DUR = 60;
const CEASE_DUR = 3.5;
const TAU = Math.PI * 2;
const FONT = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Hiragino Sans","Noto Sans JP",sans-serif';
// 画面の文字（HUD）は表示中の言語に合ったフォントを使う（style.css の --font）
let HUD_FONT = FONT;
const syncHudFont = () => { const f = getComputedStyle(document.documentElement).getPropertyValue('--font').trim(); HUD_FONT = f || FONT; };
const tr = (k, v) => window.I18N.t(k, v);
const COARSE = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

// ================= ユーティリティ =================
const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const choice = (a) => a[Math.floor(Math.random() * a.length)];
function hex(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
const mixArr = (A, B, t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
const css = (a, k = 1) => `rgb(${clamp(a[0] * k, 0, 255) | 0},${clamp(a[1] * k, 0, 255) | 0},${clamp(a[2] * k, 0, 255) | 0})`;
const hsh = (i) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const tcol = (a, k = 1) => new THREE.Color().setRGB(clamp(a[0] * k / 255, 0, 1), clamp(a[1] * k / 255, 0, 1), clamp(a[2] * k / 255, 0, 1), THREE.SRGBColorSpace);
const STAIN = hex('#c92a1a'), TOM = hex('#d8261a');
const REDS = ['#d8261a', '#c81e12', '#e8371f', '#b81b10', '#e14a2a'];
const SPLASH = ['#d8261a', '#c81e12', '#e8371f', '#f05a3a', '#b81b10', '#f1d48a'];

// ================= 通りの形（カーブと起伏） =================
const curveX = (z) => 7 * Math.sin(z / 60) + 1.5 * Math.sin(z / 23 + 1.3);
const curveD = (z) => (7 / 60) * Math.cos(z / 60) + (1.5 / 23) * Math.cos(z / 23 + 1.3);
const elev = (z) => 2.8 * Math.sin(z / 75 + 0.6) + 0.8 * Math.sin(z / 31);
const elevD = (z) => (2.8 / 75) * Math.cos(z / 75 + 0.6) + (0.8 / 31) * Math.cos(z / 31);
// 通りの座標（x:横, y:高さ, z:通りに沿った距離）→ three.js の座標
const M = (x, y, z, out = new V3()) => out.set(curveX(z) + x, elev(z) + y, -z);
const fwdAt = (z, out = new V3()) => out.set(curveD(z), elevD(z), -1).normalize();

// ================= レンダラ =================
const sceneCanvas = document.getElementById('scene');
const hudCanvas = document.getElementById('game');
const canvas = hudCanvas;           // 入力は HUD キャンバスで受ける
const ctx = hudCanvas.getContext('2d');
const renderer = new THREE.WebGLRenderer({ canvas: sceneCanvas, antialias: !COARSE, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, COARSE ? 1.25 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const MAXANI = renderer.capabilities.getMaxAnisotropy();
const scene = new THREE.Scene();
const HAZE = new THREE.Color('#d2dfe6');
scene.fog = new THREE.Fog(HAZE, 28, 150);
const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 900);
// 光：真夏のスペインの強い日差し
const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x9a7a62, 1.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
const SUN_DIR = new V3(-0.55, 0.78, 0.3).normalize();
sun.castShadow = true;
sun.shadow.mapSize.set(COARSE ? 1024 : 2048, COARSE ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 140 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun); scene.add(sun.target);

let viewScale = 1, SAFE_L = 0, SAFE_R = 0;
function resize() {
  const vv = window.visualViewport;
  const vw = vv ? vv.width : window.innerWidth, vh = vv ? vv.height : window.innerHeight;
  W = Math.round(clamp(H * vw / vh, 960, 1300));
  const s = Math.min(vw / W, vh / H);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = Math.round(W * s), ch = Math.round(H * s);
  for (const c of [sceneCanvas, hudCanvas]) { c.style.width = cw + 'px'; c.style.height = ch + 'px'; }
  renderer.setSize(cw, ch, false);
  hudCanvas.width = Math.floor(cw * dpr); hudCanvas.height = Math.floor(ch * dpr);
  viewScale = s * dpr;
  camera.aspect = W / H; camera.updateProjectionMatrix();
  const cs = getComputedStyle(document.getElementById('safe'));
  SAFE_L = (parseFloat(cs.paddingLeft) || 0) / s;
  SAFE_R = (parseFloat(cs.paddingRight) || 0) / s;
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
resize();

// ================= テクスチャ（すべてコードで描画） =================
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANI;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
function speckle(g, w, h, n, a, dark = true) {
  for (let i = 0; i < n; i++) { g.fillStyle = dark ? `rgba(0,0,0,${Math.random() * a})` : `rgba(255,255,255,${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); }
}
// 石畳（2m四方）
const cobbleTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#5e5650'; g.fillRect(0, 0, w, h);
  const rowH = 22;
  for (let r = 0; r * rowH < h; r++) {
    let x = (r % 2) * -14;
    while (x < w) {
      const cw = 26 + Math.random() * 10;
      const v = 0.85 + Math.random() * 0.3, base = [138, 128, 118].map((c) => c * v);
      const gr = g.createLinearGradient(0, r * rowH, 0, r * rowH + rowH);
      gr.addColorStop(0, css(base, 1.12)); gr.addColorStop(1, css(base, 0.85));
      g.fillStyle = gr;
      g.beginPath(); if (g.roundRect) g.roundRect(x + 1.5, r * rowH + 1.5, cw - 3, rowH - 3, 5); else g.rect(x + 1.5, r * rowH + 1.5, cw - 3, rowH - 3); g.fill();
      x += cw;
    }
  }
  speckle(g, w, h, 2500, 0.15);
});
const sidewalkTex = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#b9ae9f'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = 0.93 + Math.random() * 0.12; g.fillStyle = css([188, 178, 163], v); g.fillRect(i * 32 + 1, j * 32 + 1, 30, 30); }
  speckle(g, w, h, 600, 0.12);
});
// 外壁の色・様式のプリセット
const WALLS = ['#f4ecdc', '#efe3c8', '#f7f3ea', '#e9d5b0', '#f2dfc4', '#e5cca6', '#eee8dc', '#f1dab8', '#ead9c9', '#f3e6d0', '#e8c9a8'].map(hex);
const BRICKS = ['#b5653f', '#a85a3a', '#c47a52', '#9c5b3e'].map(hex);
const TILES = ['#cfe0e6', '#d8e3d2', '#e6dcc8', '#d5dde8'].map(hex);
const SHUTTERS = ['#3f6b4b', '#2f5d50', '#6b4a2f', '#5b6f3a', '#8a6a45', '#3d5a72', '#7b3a2a'].map(hex);
const BLINDS = ['#d9c9a3', '#cfc2a8', '#b9c4a8', '#e0d6c0', '#c8b08a', '#9fb59a'].map(hex);
const DOORS = ['#5a3b28', '#6e4a2e', '#3e3a36', '#4b3424', '#2f4a3a'].map(hex);
const SHOPS = [['BAR', '#b33a2a'], ['FARMACIA', '#2e8b57'], ['PANADERÍA', '#b5762a'], ['ESTANCO', '#6b4a2a'], ['CAFETERÍA', '#2b5a8a'],
  ['FERRETERÍA', '#555a60'], ['CARNICERÍA', '#9b2c2c'], ['PELUQUERÍA', '#7b4a8a'], ['FRUTERÍA', '#3f7d3a'], ['HELADERÍA', '#3a9ab5'],
  ['KIOSKO', '#c0392b'], ['TABERNA', '#7a3a20'], ['ULTRAMARINOS', '#5a6b3a']];
const PRESETS = [];
for (let i = 0; i < 18; i++) {
  const r = Math.random();
  const facade = i < 4 ? 'brick' : i < 6 ? 'tile' : 'stucco';
  PRESETS.push({ id: i, facade, wall: facade === 'brick' ? choice(BRICKS) : facade === 'tile' ? choice(TILES) : choice(WALLS),
    shutter: choice(SHUTTERS), blind: choice(BLINDS), blindAmt: rand(0.15, 0.7), open: facade !== 'brick' && r < 0.75,
    door: choice(DOORS), azulejo: Math.random() < 0.35 });
}
function wallFill(g, w, h, P, ppm) {
  g.fillStyle = css(P.wall); g.fillRect(0, 0, w, h);
  if (P.facade === 'brick') {
    const bh = 0.075 * ppm, bw = 0.24 * ppm;
    for (let r = 0; r * bh < h; r++) for (let x = (r % 2) * -bw / 2; x < w; x += bw) { g.fillStyle = css(P.wall, 0.86 + Math.random() * 0.22); g.fillRect(x + 1, r * bh + 1, bw - 2, bh - 2); }
  } else if (P.facade === 'tile') {
    const s = 0.2 * ppm;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { g.fillStyle = css(P.wall, 0.95 + Math.random() * 0.1); g.fillRect(x + 1, y + 1, s - 2, s - 2); }
  } else {
    speckle(g, w, h, w * h / 60, 0.06); speckle(g, w, h, w * h / 120, 0.08, false);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(60,40,20,0.08)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
}
function windowArt(g, P, x0, y0, x1, y1, ppm, door) {
  const fr = 0.08 * ppm;
  g.fillStyle = P.facade === 'brick' ? '#d8cdb8' : '#f6f1e7'; g.fillRect(x0 - fr, y0 - fr, x1 - x0 + fr * 2, y1 - y0 + fr * 1.6);
  const gl = g.createLinearGradient(x0, y0, x1, y1);
  gl.addColorStop(0, '#5b6d78'); gl.addColorStop(0.45, '#28323a'); gl.addColorStop(1, '#1c2228');
  g.fillStyle = gl; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.fillStyle = 'rgba(200,225,240,0.25)'; g.beginPath(); g.moveTo(x0, y0 + (y1 - y0) * 0.5); g.lineTo(x0 + (x1 - x0) * 0.5, y0); g.lineTo(x0 + (x1 - x0) * 0.75, y0); g.lineTo(x0, y0 + (y1 - y0) * 0.85); g.fill();
  g.fillStyle = '#e9e3d6'; g.fillRect((x0 + x1) / 2 - 2, y0, 4, y1 - y0);
  // 巻き上げブラインド（persiana）
  const bl = (y1 - y0) * P.blindAmt;
  g.fillStyle = css(P.blind); g.fillRect(x0, y0, x1 - x0, bl);
  g.fillStyle = css(P.blind, 0.8); for (let y = y0 + 4; y < y0 + bl; y += 7) g.fillRect(x0, y, x1 - x0, 1.5);
  g.fillStyle = css(P.blind, 0.65); g.fillRect(x0 - 2, y0 - 6, x1 - x0 + 4, 7);
  if (P.open) {
    for (const sx of [x0 - fr - 0.46 * ppm, x1 + fr + 0.01 * ppm]) {
      g.fillStyle = css(P.shutter); g.fillRect(sx, y0 - 2, 0.45 * ppm, y1 - y0 + 4);
      g.fillStyle = css(P.shutter, 0.72); for (let y = y0 + 3; y < y1; y += 6) g.fillRect(sx + 3, y, 0.45 * ppm - 6, 2);
    }
  }
  if (!door) { g.fillStyle = '#ddd2bf'; g.fillRect(x0 - fr * 1.4, y1 + fr * 0.4, x1 - x0 + fr * 2.8, fr * 0.9); }
}
const facadeTexCache = {};
function facadeTex(P, kind) {
  const key = P.id + kind;
  if (facadeTexCache[key]) return facadeTexCache[key];
  const t = canvasTex(256, 256, (g, w, h) => {
    const ppm = w / 3;
    wallFill(g, w, h, P, ppm);
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, h - 0.16 * ppm, w, 0.16 * ppm);
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(0, h - 0.18 * ppm, w, 0.03 * ppm);
    if (kind === 'bal') windowArt(g, P, 0.98 * ppm, h - 2.35 * ppm, 2.02 * ppm, h - 0.08 * ppm, ppm, true);
    else if (kind === 'win') windowArt(g, P, 1.04 * ppm, h - 2.35 * ppm, 1.96 * ppm, h - 0.95 * ppm, ppm, false);
  });
  facadeTexCache[key] = t; return t;
}
const groundTexCache = {};
function groundTex(P, kind, label, sc) {
  const key = `${P.id}|${kind}|${label}`;
  if (groundTexCache[key]) return groundTexCache[key];
  const t = canvasTex(256, 320, (g, w, h) => {
    const ppm = w / 3;
    wallFill(g, w, h, P, ppm);
    const Y = (m) => h - m * ppm;
    // 腰壁（石 or アズレージョ）
    if (P.azulejo) {
      g.fillStyle = '#eef2f5'; g.fillRect(0, Y(0.95), w, 0.95 * ppm);
      const s = 0.19 * ppm;
      for (let y = Y(0.95); y < h; y += s) for (let x = 0; x < w; x += s) {
        g.strokeStyle = '#2f5fa0'; g.lineWidth = 1.5; g.strokeRect(x + 1, y + 1, s - 2, s - 2);
        g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.25, 0, TAU); g.stroke();
      }
      g.fillStyle = '#2f5fa0'; g.fillRect(0, Y(0.97), w, 0.05 * ppm);
    } else {
      g.fillStyle = '#9a8e7e'; g.fillRect(0, Y(0.95), w, 0.95 * ppm); speckle(g, w, 0, 0, 0);
      for (let x = 0; x < w; x += 0.5 * ppm) { g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(x, Y(0.95), 1.5, 0.95 * ppm); }
    }
    if (kind === 'door') {
      g.fillStyle = '#cdbfa6'; g.fillRect(0.8 * ppm, Y(2.8), 1.4 * ppm, 2.8 * ppm);
      const dg = g.createLinearGradient(0.94 * ppm, 0, 2.06 * ppm, 0); dg.addColorStop(0, css(P.door, 1.15)); dg.addColorStop(1, css(P.door, 0.75));
      g.fillStyle = dg; g.fillRect(0.94 * ppm, Y(2.6), 1.12 * ppm, 2.6 * ppm);
      g.strokeStyle = css(P.door, 0.6); g.lineWidth = 3;
      for (const [x, y, ww, hh] of [[1.02, 2.45, 0.42, 0.95], [1.56, 2.45, 0.42, 0.95], [1.02, 1.3, 0.42, 1.0], [1.56, 1.3, 0.42, 1.0]]) g.strokeRect(x * ppm, Y(y), ww * ppm, hh * ppm);
      g.fillStyle = '#c9a54a'; g.beginPath(); g.arc(1.47 * ppm, Y(1.15), 4, 0, TAU); g.fill();
      g.fillStyle = '#f4f0e6'; g.fillRect(1.32 * ppm, Y(3.12), 0.36 * ppm, 0.24 * ppm);
      g.fillStyle = '#2f5fa0'; g.font = `800 ${0.18 * ppm}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(irand(1, 99)), 1.5 * ppm, Y(3.0));
    } else if (kind === 'shop' || kind === 'garage') {
      g.fillStyle = '#cdbfa6'; g.fillRect(0.25 * ppm, Y(2.95), 2.5 * ppm, 2.95 * ppm);
      const mg = g.createLinearGradient(0, Y(2.7), 0, h); mg.addColorStop(0, '#9da2a7'); mg.addColorStop(1, '#7a7f84');
      g.fillStyle = mg; g.fillRect(0.38 * ppm, Y(2.7), 2.24 * ppm, 2.7 * ppm);
      g.fillStyle = 'rgba(0,0,0,0.22)'; for (let y = Y(2.6); y < h; y += 7) g.fillRect(0.38 * ppm, y, 2.24 * ppm, 2);
      if (kind === 'shop') {
        g.fillStyle = sc; g.fillRect(0.3 * ppm, Y(3.45), 2.4 * ppm, 0.5 * ppm);
        g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0.3 * ppm, Y(3.45), 2.4 * ppm, 0.08 * ppm);
        g.fillStyle = '#fff8e8'; g.font = `800 ${0.3 * ppm}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const tw = g.measureText(label).width; g.save(); g.translate(1.5 * ppm, Y(3.2)); g.scale(Math.min(1, 2.2 * ppm / tw), 1); g.fillText(label, 0, 0); g.restore();
      }
    } else {
      g.fillStyle = '#cdbfa6'; g.fillRect(0.9 * ppm, Y(2.55), 1.2 * ppm, 1.6 * ppm);
      g.fillStyle = '#2a221d'; g.fillRect(1.0 * ppm, Y(2.45), 1.0 * ppm, 1.4 * ppm);
      g.fillStyle = '#26231f'; for (let x = 1.06; x < 2.0; x += 0.16) g.fillRect(x * ppm, Y(2.45), 3, 1.4 * ppm);
      g.fillRect(1.0 * ppm, Y(1.85), 1.0 * ppm, 3);
    }
    g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(0, 0, w, 0.12 * ppm);
  });
  groundTexCache[key] = t; return t;
}
const railTex = canvasTex(128, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#1f1d1b';
  g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5); g.fillRect(0, h * 0.82, w, 3);
  for (let x = 2; x < w; x += 9) g.fillRect(x, 0, 2.5, h);
  g.strokeStyle = '#1f1d1b'; g.lineWidth = 2;
  for (let x = 6; x < w; x += 18) { g.beginPath(); g.arc(x + 4, h * 0.25, 4, 0, TAU); g.stroke(); }
});
const flagTex = {
  es: canvasTex(128, 96, (g, w, h) => { g.fillStyle = '#c60b1e'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffc400'; g.fillRect(0, h * 0.25, w, h * 0.5); g.fillStyle = '#a0301e'; g.fillRect(w * 0.25, h * 0.36, w * 0.12, h * 0.28); }, false),
  val: canvasTex(128, 96, (g, w, h) => { g.fillStyle = '#fcdd09'; g.fillRect(0, 0, w, h); g.fillStyle = '#da121a'; for (let i = 0; i < 4; i++) g.fillRect(w * (0.11 + i * 0.22), 0, w * 0.11, h); g.fillStyle = '#0f47af'; g.fillRect(0, 0, w, h * 0.22); g.fillStyle = '#da121a'; g.fillRect(w * 0.04, h * 0.05, w * 0.06, h * 0.12); }, false),
  tom: canvasTex(128, 96, (g, w, h) => { g.fillStyle = '#f6f3ec'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8261a'; g.beginPath(); g.arc(w / 2, h / 2, h * 0.32, 0, TAU); g.fill(); g.fillStyle = '#3d8b37'; g.beginPath(); g.arc(w / 2, h * 0.2, h * 0.08, 0, TAU); g.fill(); }, false),
};
const plasticTex = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = 'rgba(240,246,252,0.55)'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) { const x = Math.random() * w; g.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.4})`; g.fillRect(x, 0, 1 + Math.random() * 3, h); }
});
const plateTex = canvasTex(128, 48, (g, w, h) => {
  g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2f5fa0'; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6);
  g.fillStyle = '#1f3f80'; g.font = `800 20px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('C/ del Cid', w / 2, h / 2 + 1);
}, false);
// 空と山並み
scene.background = canvasTex(4, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#2c78cc'); gr.addColorStop(0.55, '#8fc2ea'); gr.addColorStop(0.75, '#d6e6ee'); gr.addColorStop(1, '#d6e2e8');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, false);
function ridgeY(layer, x, w) {
  const t = (x / w) * TAU;
  if (layer === 0) return 0.32 + 0.1 * Math.sin(t * 3 + 1) + 0.05 * Math.sin(t * 11) + 0.02 * Math.sin(t * 29);
  if (layer === 1) return 0.5 + 0.09 * Math.sin(t * 4 + 2.1) + 0.04 * Math.sin(t * 13 + 1) + 0.015 * Math.sin(t * 37);
  return 0.66 + 0.07 * Math.sin(t * 5 + 2.4) + 0.03 * Math.sin(t * 17) + 0.01 * Math.sin(t * 53);
}
const mountainTex = canvasTex(4096, 512, (g, w, h) => {
  const cols = ['#a9b8c0', '#b7a37c', '#8a8e5c'];
  for (let L = 0; L < 3; L++) {
    g.fillStyle = cols[L]; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, ridgeY(L, x, w) * h);
    g.lineTo(w, h); g.fill();
    if (L === 1) {
      g.strokeStyle = 'rgba(120,95,60,0.35)'; g.lineWidth = 2;
      for (let k = 1; k < 10; k++) { g.beginPath(); for (let x = 0; x <= w; x += 16) { const y = ridgeY(L, x, w) * h + k * 14 + Math.sin(x * 0.02 + k) * 3; if (x === 0) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
      for (let i = 0; i < 3; i++) {
        const fx = w * (0.12 + i * 0.33), fy = ridgeY(L, fx, w) * h + 40;
        g.fillStyle = '#cac5bb'; for (let k = 0; k < 4; k++) g.fillRect(fx + k * 18, fy - 44, 14, 46);
        g.fillStyle = '#b4afa5'; g.fillRect(fx - 34, fy - 20, 34, 22); g.fillRect(fx + 76, fy - 26, 44, 28);
        g.fillStyle = '#d8d3c9'; g.fillRect(fx + 130, fy - 96, 9, 98); g.fillStyle = '#c0392b'; g.fillRect(fx + 130, fy - 96, 9, 6);
      }
    }
    if (L === 2) {
      for (let i = 0; i < 900; i++) { const x = Math.random() * w, y = ridgeY(L, x, w) * h + 6 + Math.random() * 70; g.fillStyle = Math.random() < 0.5 ? '#4e6a3a' : '#5f7a44'; g.beginPath(); g.arc(x, y, 2.5 + Math.random() * 4, 0, TAU); g.fill(); }
      for (let i = 0; i < 4; i++) {
        const cx = w * (0.07 + i * 0.25), cy = ridgeY(L, cx, w) * h - 2;
        g.fillStyle = '#c4b291'; g.fillRect(cx - 70, cy - 20, 140, 22);
        for (let k = 0; k < 14; k++) g.fillRect(cx - 70 + k * 10.4, cy - 27, 6, 7);
        g.fillRect(cx - 80, cy - 34, 18, 36); g.fillRect(cx + 62, cy - 30, 18, 32);
        g.fillStyle = '#bba887'; g.fillRect(cx - 16, cy - 62, 32, 64); for (let k = 0; k < 4; k++) g.fillRect(cx - 16 + k * 9, cy - 69, 5, 7);
        for (let k = 0; k < 30; k++) { const x = cx - 300 + Math.random() * 240, y = ridgeY(L, x, w) * h + 10 + Math.random() * 30; g.fillStyle = Math.random() < 0.7 ? '#efe7d8' : '#e2c9a0'; g.fillRect(x, y, 12 + Math.random() * 10, 9); g.fillStyle = '#b0603a'; g.fillRect(x - 1, y - 3, 14 + Math.random() * 10, 3); }
      }
    }
  }
}, false);
mountainTex.wrapS = THREE.RepeatWrapping;
{
  const geo = new THREE.CylinderGeometry(520, 520, 190, 64, 1, true);
  const mat = new THREE.MeshBasicMaterial({ map: mountainTex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(curveX(120), elev(120) + 40, -120);
  m.renderOrder = -1;
  scene.add(m);
}
// ================= 街の3Dモデル（同じ素材の面はまとめて1つのメッシュに） =================
class Batch {
  constructor() { this.g = new Map(); }
  grp(key) { let g = this.g.get(key); if (!g) { g = { pos: [], nor: [], uv: [], col: [], idx: [] }; this.g.set(key, g); } return g; }
  // a,b,c,d：左下・右下・右上・左上（表から見て反時計回り）
  quad(key, a, b, c, d, uv = [0, 0, 1, 0, 1, 1, 0, 1], color = null) {
    const g = this.grp(key), base = g.pos.length / 3;
    const n = new V3().subVectors(b, a).cross(new V3().subVectors(d, a)).normalize();
    for (const p of [a, b, c, d]) { g.pos.push(p.x, p.y, p.z); g.nor.push(n.x, n.y, n.z); }
    g.uv.push(...uv);
    const cc = color || WHITE_C;
    for (let i = 0; i < 4; i++) g.col.push(cc.r, cc.g, cc.b);
    g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  build(mats, opts = {}) {
    const out = [];
    for (const [key, g] of this.g) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3));
      geo.setIndex(g.idx);
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, mats(key));
      m.castShadow = opts.cast !== false; m.receiveShadow = true;
      m.frustumCulled = false;
      scene.add(m); out.push(m);
    }
    return out;
  }
}
const WHITE_C = new THREE.Color(1, 1, 1);
const P_ = (x, y, z) => M(x, y, z, new V3());
// 横向きの壁面（x 一定）。side=-1 は左側の壁（通りの中央を向く）
function wallQuad(B, key, side, x, y0, y1, z0, z1, u0 = 0, u1 = 1, v0 = 0, v1 = 1, color = null) {
  if (side < 0) B.quad(key, P_(x, y0, z0), P_(x, y0, z1), P_(x, y1, z1), P_(x, y1, z0), [u0, v0, u1, v0, u1, v1, u0, v1], color);
  else B.quad(key, P_(x, y0, z1), P_(x, y0, z0), P_(x, y1, z0), P_(x, y1, z1), [u0, v0, u1, v0, u1, v1, u0, v1], color);
}
// 通りの座標での直方体
function boxQ(B, key, x0, x1, y0, y1, z0, z1, color, skip = {}) {
  const p = (x, y, z) => P_(x, y, z);
  const c = (k) => color ? color.clone().multiplyScalar(k) : null;
  if (!skip.top) B.quad(key, p(x0, y1, z0), p(x1, y1, z0), p(x1, y1, z1), p(x0, y1, z1), undefined, c(1.05));
  if (!skip.bottom) B.quad(key, p(x0, y0, z1), p(x1, y0, z1), p(x1, y0, z0), p(x0, y0, z0), undefined, c(0.6));
  if (!skip.near) B.quad(key, p(x0, y0, z0), p(x1, y0, z0), p(x1, y1, z0), p(x0, y1, z0), undefined, c(0.92));
  if (!skip.far) B.quad(key, p(x1, y0, z1), p(x0, y0, z1), p(x0, y1, z1), p(x1, y1, z1), undefined, c(0.92));
  if (!skip.left) B.quad(key, p(x0, y0, z1), p(x0, y0, z0), p(x0, y1, z0), p(x0, y1, z1), undefined, c(0.85));
  if (!skip.right) B.quad(key, p(x1, y0, z0), p(x1, y0, z1), p(x1, y1, z1), p(x1, y1, z0), undefined, c(0.85));
}
let buildings = [], spectators = [];
const TERRA = hex('#b0603a'), STONE = hex('#cdbfa6');
function genCity() {
  const B = new Batch();
  // ---- 通り・歩道・縁石 ----
  for (let z = -30; z < LEN; z += 2) {
    const z2 = Math.min(LEN, z + 2);
    B.quad('street', P_(-WALK, 0, z), P_(WALK, 0, z), P_(WALK, 0, z2), P_(-WALK, 0, z2), [-WALK / 2, z / 2, WALK / 2, z / 2, WALK / 2, z2 / 2, -WALK / 2, z2 / 2]);
    for (const s of [-1, 1]) {
      const xa = s < 0 ? -STREET : WALK, xb = s < 0 ? -WALK : STREET;
      B.quad('sidewalk', P_(xa, 0.13, z), P_(xb, 0.13, z), P_(xb, 0.13, z2), P_(xa, 0.13, z2), [xa, z, xb, z, xb, z2, xa, z2]);
      wallQuad(B, 'vc', -s, s * WALK, 0, 0.13, z, z2, 0, 1, 0, 1, tcol([110, 103, 94]));
    }
  }
  // ---- 建物 ----
  buildings = []; spectators = [];
  for (const side of [-1, 1]) {
    let z = -26;
    while (z < LEN - 2) {
      const P = choice(PRESETS);
      let bays = choice([2, 2, 3, 3, 3, 4]), bw = rand(2.8, 3.2), len = bays * bw;
      if (z + len > LEN - 2) { len = LEN - z; bays = Math.max(1, Math.round(len / 3)); bw = len / bays; }
      const floors = P.facade === 'brick' ? choice([4, 5, 5, 6]) : choice([3, 3, 4, 4, 4, 5]);
      const top = 3.6 + (floors - 1) * 3, h = top + 0.6;
      const r = Math.random();
      const plasticTop = r < 0.45 ? 3.7 : r < 0.85 ? 6.7 : 0;
      const b = { side, z1: z, z2: z + len, h };
      buildings.push(b);
      const x = side * STREET, xo = side * (STREET + 9);
      const wc = tcol(P.wall);
      // 本体（妻壁・屋上）
      boxQ(B, 'vc', Math.min(x, xo), Math.max(x, xo), -1, h, z, z + len, wc, side < 0 ? { right: true, bottom: true } : { left: true, bottom: true });
      // 1階
      for (let k = 0; k < bays; k++) {
        const kind = choice(['door', 'door', 'shop', 'shop', 'window', 'garage']);
        const shop = choice(SHOPS);
        const key = `g|${P.id}|${kind}|${kind === 'shop' ? shop[0] : ''}`;
        if (!GROUND_KEYS[key]) GROUND_KEYS[key] = groundTex(P, kind, shop[0], shop[1]);
        wallQuad(B, key, side, x, -0.6, 3.6, z + k * bw, z + (k + 1) * bw, 0, 1, -0.6 / 3.6 * 0.0, 1);
        if (shop[0] === 'FARMACIA' && kind === 'shop') {
          const zc = z + k * bw + 0.4;
          boxQ(B, 'pharm', Math.min(x, x - side * 0.7), Math.max(x, x - side * 0.7), 3.5, 4.2, zc, zc + 0.08, null);
        }
      }
      // 上の階
      for (let f = 1; f < floors; f++) {
        const y0 = 3.6 + (f - 1) * 3;
        const bal = plasticTop <= y0 && Math.random() < 0.65;
        const key = `f|${P.id}|${bal ? 'bal' : 'win'}`;
        if (!FACADE_KEYS[key]) FACADE_KEYS[key] = facadeTex(P, bal ? 'bal' : 'win');
        wallQuad(B, key, side, x, y0, y0 + 3, z, z + len, 0, bays * (bw / 3) * (3 / bw), 0, 1);
        for (let k = 0; k < bays; k++) {
          const zc = z + (k + 0.5) * bw;
          if (Math.random() < 0.18) boxQ(B, 'vc', Math.min(x, x - side * 0.3), Math.max(x, x - side * 0.3), y0 + 0.2, y0 + 0.75, zc + 0.75, zc + 1.4, tcol([222, 222, 218]));
          if (!bal) continue;
          const bx = x - side * 0.78;
          boxQ(B, 'vc', Math.min(x, bx), Math.max(x, bx), y0 - 0.14, y0 + 0.03, zc - 0.88, zc + 0.88, tcol(STONE));
          wallQuad(B, 'rail', side, bx, y0, y0 + 1.0, zc - 0.88, zc + 0.88, 0, 2.5, 0, 1);
          for (const zz of [zc - 0.88, zc + 0.88]) {
            const xs = [x, bx].sort((a, b) => a - b);
            B.quad('rail', P_(xs[0], y0, zz), P_(xs[1], y0, zz), P_(xs[1], y0 + 1, zz), P_(xs[0], y0 + 1, zz), [0, 0, 1, 0, 1, 1, 0, 1]);
          }
          if (Math.random() < 0.4) {
            for (const dz of [-0.5, 0.45]) {
              boxQ(B, 'vc', Math.min(bx, bx + side * 0.25), Math.max(bx, bx + side * 0.25), y0 + 1.0, y0 + 1.16, zc + dz - 0.13, zc + dz + 0.13, tcol(TERRA));
              boxQ(B, 'vc', Math.min(bx, bx + side * 0.25), Math.max(bx, bx + side * 0.25), y0 + 1.16, y0 + 1.36, zc + dz - 0.16, zc + dz + 0.16, tcol([70, 120, 60]));
              boxQ(B, 'vc', Math.min(bx, bx + side * 0.2), Math.max(bx, bx + side * 0.2), y0 + 1.36, y0 + 1.42, zc + dz - 0.1, zc + dz + 0.1, tcol([226, 59, 78]));
            }
          }
          const fl = Math.random();
          if (fl < 0.2) wallQuad(B, fl < 0.08 ? 'flag_es' : fl < 0.17 ? 'flag_val' : 'flag_tom', side, bx - side * 0.03, y0 - 0.5, y0 + 0.98, zc - 0.6, zc + 0.6);
          if (f <= 2 && Math.random() < 0.32) spectators.push({ side, x: side * (STREET - 0.4), z: zc, baseY: y0, hose: Math.random() < 0.4, hoseT: rand(0, 6), waterT: rand(2, 9) });
        }
      }
      // 軒（瓦）または屋上の手すり壁
      const xe = x - side * (P.facade === 'brick' ? 0.15 : 0.55);
      if (P.facade === 'brick') boxQ(B, 'vc', Math.min(x, xe), Math.max(x, xe), top, h, z, z + len, tcol(P.wall, 0.9));
      else {
        wallQuad(B, 'vc', side, x, top, h, z, z + len, 0, 1, 0, 1, wc);
        boxQ(B, 'vc', Math.min(x, xe), Math.max(x, xe), h - 0.38, h - 0.12, z, z + len, tcol(TERRA));
      }
      // ビニールシート
      if (plasticTop) {
        wallQuad(B, 'plastic', side, x - side * 0.05, 0, plasticTop, z + 0.05, z + len - 0.05, 0, len / 2, 0, 1);
        wallQuad(B, 'vc', side, x - side * 0.06, plasticTop - 0.14, plasticTop, z, z + len, 0, 1, 0, 1, tcol([165, 135, 85]));
      }
      // 街灯
      if (Math.random() < 0.4) {
        const zl = z + len / 2;
        boxQ(B, 'vc', Math.min(x, x - side * 0.6), Math.max(x, x - side * 0.6), 4.85, 4.92, zl - 0.03, zl + 0.03, tcol([36, 34, 31]));
        boxQ(B, 'lamp', Math.min(x - side * 0.48, x - side * 0.72), Math.max(x - side * 0.48, x - side * 0.72), 4.3, 4.85, zl - 0.12, zl + 0.12, null);
      }
      // 通り名プレート
      if (Math.random() < 0.3) wallQuad(B, 'plate', side, x - side * 0.02, 3.0, 3.42, z + 0.3, z + 1.45);
      // 屋上のアンテナ
      for (let i = 0; i < irand(0, 2); i++) {
        const az = z + rand(0.5, len - 0.5), ax = x + side * rand(1, 3);
        boxQ(B, 'vc', ax - 0.02, ax + 0.02, h, h + 1.8, az - 0.02, az + 0.02, tcol([60, 60, 60]));
        boxQ(B, 'vc', ax - 0.5, ax + 0.5, h + 1.6, h + 1.63, az - 0.02, az + 0.02, tcol([60, 60, 60]));
      }
      z += len;
    }
  }
  // ---- 通りの先の広場（建物に囲まれ、奥に教会、中央に噴水） ----
  const segQuad = (key, ax, az, bx, bz, y0, y1, u0 = 0, u1 = 1, v0 = 0, v1 = 1, color = null) =>
    B.quad(key, P_(ax, y0, az), P_(bx, y0, bz), P_(bx, y1, bz), P_(ax, y1, az), [u0, v0, u1, v0, u1, v1, u0, v1], color);
  for (let z = PZ0; z < PZ1; z += 2) B.quad('plaza', P_(-PX, 0.01, z), P_(PX, 0.01, z), P_(PX, 0.01, z + 2), P_(-PX, 0.01, z + 2), [-PX / 2, z / 2, PX / 2, z / 2, PX / 2, (z + 2) / 2, -PX / 2, (z + 2) / 2]);
  // 広場を囲む建物の正面（a=見る人の左下、b=右下）
  const plazaFacade = (ax, az, bx, bz, floors) => {
    const P = choice(PRESETS.filter((p) => p.facade !== 'brick'));
    const L = Math.hypot(bx - ax, bz - az), bays = Math.max(1, Math.round(L / 3));
    const lerpP = (t) => [lerp(ax, bx, t), lerp(az, bz, t)];
    for (let k = 0; k < bays; k++) {
      const kind = choice(['door', 'shop', 'shop', 'window']);
      const shop = choice(SHOPS);
      const key = `g|${P.id}|${kind}|${kind === 'shop' ? shop[0] : ''}`;
      if (!GROUND_KEYS[key]) GROUND_KEYS[key] = groundTex(P, kind, shop[0], shop[1]);
      const [x0, z0] = lerpP(k / bays), [x1, z1] = lerpP((k + 1) / bays);
      segQuad(key, x0, z0, x1, z1, 0, 3.6, 0, 1, 0, 0.96);
    }
    for (let f = 1; f < floors; f++) {
      const y0 = 3.6 + (f - 1) * 3, kind = Math.random() < 0.6 ? 'bal' : 'win';
      const key = `f|${P.id}|${kind}`;
      if (!FACADE_KEYS[key]) FACADE_KEYS[key] = facadeTex(P, kind);
      segQuad(key, ax, az, bx, bz, y0, y0 + 3, 0, bays);
    }
    const top = 3.6 + (floors - 1) * 3;
    segQuad('vc', ax, az, bx, bz, top, top + 0.6, 0, 1, 0, 1, tcol(P.wall));
    segQuad('vc', ax, az, bx, bz, top + 0.25, top + 0.55, 0, 1, 0, 1, tcol(TERRA));
    return top + 0.6;
  };
  // 左右の列
  plazaFacade(-PX, PZ0, -PX, PZ1, 4); boxQ(B, 'vc', -PX - 10, -PX, -1, 13.2, PZ0, PZ1, tcol([232, 216, 190]), { right: true, bottom: true });
  plazaFacade(PX, PZ1, PX, PZ0, 4); boxQ(B, 'vc', PX, PX + 10, -1, 13.2, PZ0, PZ1, tcol([236, 222, 196]), { left: true, bottom: true });
  // 通り側の角の建物（広場の方を向く面）
  plazaFacade(-STREET, PZ0 + 0.03, -PX, PZ0 + 0.03, 4);
  plazaFacade(PX, PZ0 + 0.03, STREET, PZ0 + 0.03, 4);
  boxQ(B, 'vc', -PX - 10, -STREET, -1, 13.2, PZ0 - 9, PZ0, tcol([230, 214, 188]), { bottom: true });
  boxQ(B, 'vc', STREET, PX + 10, -1, 13.2, PZ0 - 9, PZ0, tcol([230, 214, 188]), { bottom: true });
  // 奥の列と教会
  plazaFacade(-PX, PZ1 - 0.03, -4.5, PZ1 - 0.03, 4);
  plazaFacade(4.5, PZ1 - 0.03, PX, PZ1 - 0.03, 4);
  boxQ(B, 'vc', -PX - 10, PX + 10, -1, 13.2, PZ1, PZ1 + 12, tcol([228, 212, 186]), { bottom: true, near: true });
  boxQ(B, 'vc', -4.5, 4.5, -1, 16, PZ1, PZ1 + 16, tcol([214, 192, 156]), { bottom: true, near: true });
  segQuad('church', -4.5, PZ1 - 0.05, 4.5, PZ1 - 0.05, 0, 19);
  boxQ(B, 'vc', 2.8, 6.8, -1, 24, PZ1 + 6, PZ1 + 10, tcol([207, 169, 120]));
  boxQ(B, 'vc', 3.2, 6.4, 24, 30, PZ1 + 6.4, PZ1 + 9.6, tcol([216, 184, 138]));
  for (const xx of [3.6, 5.2]) boxQ(B, 'vc', xx, xx + 0.9, 25.5, 28.5, PZ1 + 6.38, PZ1 + 6.4, tcol([59, 42, 32]));
  // 噴水
  const fz = (PZ0 + PZ1) / 2;
  const stoneM = new THREE.MeshStandardMaterial({ color: 0xcdbfa6, roughness: 0.85 });
  const waterM = new THREE.MeshStandardMaterial({ color: 0x6fa8c8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 });
  const fAdd = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.copy(M(0, y, fz)); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
  fAdd(new THREE.CylinderGeometry(2.5, 2.6, 0.6, 32), stoneM, 0.3);
  fAdd(new THREE.CylinderGeometry(2.25, 2.25, 0.05, 32), waterM, 0.56);
  fAdd(new THREE.CylinderGeometry(0.22, 0.3, 1.8, 12), stoneM, 1.4);
  fAdd(new THREE.CylinderGeometry(0.95, 0.5, 0.3, 20), stoneM, 2.35);
  fAdd(new THREE.CylinderGeometry(0.85, 0.85, 0.04, 20), waterM, 2.48);
  FOUNTAIN.z = fz;
  const mats = {};
  const mat = (key) => {
    if (mats[key]) return mats[key];
    let m;
    if (key === 'street') { m = new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.85 }); STREET_MAT = m; }
    else if (key === 'sidewalk') m = new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.9 });
    else if (key === 'plaza') m = new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.85, color: 0xe8ddd0 });
    else if (key === 'church') m = new THREE.MeshStandardMaterial({ map: churchTex(), roughness: 0.85 });
    else if (key === 'vc') m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    else if (key === 'rail') m = new THREE.MeshStandardMaterial({ map: railTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 });
    else if (key === 'plastic') m = new THREE.MeshStandardMaterial({ map: plasticTex, transparent: true, opacity: 0.55, roughness: 0.15, depthWrite: false, side: THREE.DoubleSide });
    else if (key === 'pharm') m = new THREE.MeshStandardMaterial({ color: 0x2fb34f, emissive: 0x1f8a3c, emissiveIntensity: 0.6 });
    else if (key === 'lamp') m = new THREE.MeshStandardMaterial({ color: 0xf2e2a0, emissive: 0x806a30, emissiveIntensity: 0.3 });
    else if (key === 'plate') m = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.4 });
    else if (key.startsWith('flag_')) m = new THREE.MeshStandardMaterial({ map: flagTex[key.slice(5)], side: THREE.DoubleSide, roughness: 0.9 });
    else if (key.startsWith('g|')) m = new THREE.MeshStandardMaterial({ map: GROUND_KEYS[key], roughness: 0.85 });
    else m = new THREE.MeshStandardMaterial({ map: FACADE_KEYS[key], roughness: 0.85 });
    mats[key] = m; return m;
  };
  const meshes = B.build(mat);
  for (const m of meshes) if (m.material === mats.street || m.material === mats.sidewalk || m.material === mats.plastic || m.material === mats.plaza) m.castShadow = false;
  // 教会のドームと鐘楼の屋根（バレンシア地方らしい青いタイル）
  const blue = new THREE.MeshStandardMaterial({ color: 0x2f6fb3, roughness: 0.25, metalness: 0.2 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.8, 24, 12, 0, TAU, 0, Math.PI / 2), blue);
  dome.position.copy(M(-1, 17.5, PZ1 + 10)); dome.castShadow = true; scene.add(dome);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 3, 24), new THREE.MeshStandardMaterial({ color: 0xd8c3a0, roughness: 0.9 }));
  drum.position.copy(M(-1, 16, PZ1 + 10)); scene.add(drum);
  const cup = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 10, 0, TAU, 0, Math.PI / 2), blue);
  cup.position.copy(M(4.8, 30, PZ1 + 8)); scene.add(cup);
  const bells = new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.9 });
  
  // ヤシの木
  const trunkM = new THREE.MeshStandardMaterial({ color: 0x7a6248, roughness: 1 });
  const frondM = new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 0.8, side: THREE.DoubleSide });
  for (const [xx, zz] of [[-12, PZ0 + 3.5], [12, PZ0 + 3.5], [-12, PZ1 - 3.5], [12, PZ1 - 3.5]]) {
    const base = M(xx, 0, zz);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 8, 8), trunkM); tr.position.copy(base).add(new V3(0, 4, 0)); tr.castShadow = true; scene.add(tr);
    for (let i = 0; i < 9; i++) {
      const fr = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 3), frondM);
      fr.position.copy(base).add(new V3(0, 8, 0));
      fr.rotation.set(-1.0, (i / 9) * TAU, 0, 'YXZ'); fr.translateY(1.4); fr.castShadow = true; scene.add(fr);
    }
  }
  // 旗飾りと電線
  const flagM = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
  const lineM = new THREE.LineBasicMaterial({ color: 0x2a2420 });
  for (let z = 6; z < LEN; z += rand(10, 15)) {
    const y = rand(7.2, 8.6), pts = [], pos = [], colA = [];
    for (let i = 0; i <= 20; i++) { const t = i / 20, x = lerp(-STREET, STREET, t), yy = y - Math.sin(t * Math.PI) * 0.9; pts.push(M(x, yy, z)); }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineM));
    for (let i = 1; i < 20; i++) {
      const a = pts[i], ax = lerp(-STREET, STREET, i / 20);
      const c = i % 2 ? tcol([198, 11, 30]) : tcol([255, 196, 0]);
      const p1 = a.clone().add(new V3(-0.17, 0, 0)), p2 = a.clone().add(new V3(0.17, 0, 0)), p3 = a.clone().add(new V3(0, -0.42, 0));
      pos.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
      for (let k = 0; k < 3; k++) colA.push(c.r, c.g, c.b);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(colA, 3)); geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, flagM));
  }
  for (const z of [PZ0 + 7, PZ0 + 15, PZ0 + 23]) {
    const pts = [], pos = [], colA = [];
    for (let i = 0; i <= 30; i++) { const t = i / 30; pts.push(M(lerp(-PX, PX, t), 9 - Math.sin(t * Math.PI) * 1.4, z)); }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineM));
    for (let i = 1; i < 30; i++) {
      const a = pts[i], c = i % 2 ? tcol([198, 11, 30]) : tcol([255, 196, 0]);
      const p1 = a.clone().add(new V3(-0.17, 0, 0)), p2 = a.clone().add(new V3(0.17, 0, 0)), p3 = a.clone().add(new V3(0, -0.42, 0));
      pos.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
      for (let k = 0; k < 3; k++) colA.push(c.r, c.g, c.b);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(colA, 3)); geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, flagM));
  }
  for (let z = 12; z < LEN; z += rand(14, 22)) {
    const y = rand(6, 7.5), pts = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(M(lerp(-STREET, STREET, t), y - Math.sin(t * Math.PI) * 0.6, z + t * rand(-0.1, 0.1))); }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineM));
  }
}
const GROUND_KEYS = {}, FACADE_KEYS = {};
const FOUNTAIN = { x: 0, z: 0, r: 2.75 };
// 教会の正面（石造りのバロック風：柱・アーチの入口・バラ窓・ペディメント）
function churchTex() {
  return canvasTex(512, 1080, (g, w, h) => {
    const ppm = w / 9, Y = (m) => h - m * ppm;
    g.fillStyle = '#dcc6a0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(90,70,40,${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    for (let y = 0.5; y < 16; y += 0.5) { g.fillStyle = 'rgba(120,95,60,0.18)'; g.fillRect(0, Y(y), w, 1.5); }
    g.clearRect(0, 0, w, Y(19)); g.fillStyle = '#d2ba92';
    g.beginPath(); g.moveTo(0, Y(16)); g.lineTo(w / 2, Y(19)); g.lineTo(w, Y(16)); g.fill();
    g.fillStyle = '#c4ab82'; g.fillRect(0, Y(16.3), w, 0.35 * ppm); g.fillRect(0, Y(8.3), w, 0.3 * ppm);
    for (const x of [0.6, 2.3, 6.3, 8.0]) { g.fillStyle = '#c9b089'; g.fillRect(x * ppm, Y(16), 0.45 * ppm, 16 * ppm); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect((x + 0.35) * ppm, Y(16), 0.1 * ppm, 16 * ppm); }
    g.fillStyle = '#b89d74'; g.beginPath(); g.moveTo(2.9 * ppm, Y(0)); g.lineTo(2.9 * ppm, Y(4.6)); g.arc(4.5 * ppm, Y(4.6), 1.6 * ppm, Math.PI, 0); g.lineTo(6.1 * ppm, Y(0)); g.fill();
    g.fillStyle = '#4a3020'; g.beginPath(); g.moveTo(3.2 * ppm, Y(0)); g.lineTo(3.2 * ppm, Y(4.5)); g.arc(4.5 * ppm, Y(4.5), 1.3 * ppm, Math.PI, 0); g.lineTo(5.8 * ppm, Y(0)); g.fill();
    g.strokeStyle = '#2e1d12'; g.lineWidth = 3; g.beginPath(); g.moveTo(4.5 * ppm, Y(0)); g.lineTo(4.5 * ppm, Y(5.7)); g.stroke();
    for (const [x, y] of [[3.5, 1.2], [3.5, 3.0], [4.8, 1.2], [4.8, 3.0]]) { g.strokeStyle = '#6a4a30'; g.strokeRect(x * ppm, Y(y + 1.4), 0.9 * ppm, 1.4 * ppm); }
    const cx = 4.5 * ppm, cy = Y(11);
    g.fillStyle = '#b89d74'; g.beginPath(); g.arc(cx, cy, 1.5 * ppm, 0, TAU); g.fill();
    g.fillStyle = '#41607e'; g.beginPath(); g.arc(cx, cy, 1.2 * ppm, 0, TAU); g.fill();
    g.strokeStyle = '#b89d74'; g.lineWidth = 4; for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 1.2 * ppm, cy + Math.sin(a) * 1.2 * ppm); g.stroke(); }
    g.fillStyle = '#c98a3a'; g.beginPath(); g.arc(cx, cy, 0.3 * ppm, 0, TAU); g.fill();
    g.fillStyle = '#8a7050'; g.beginPath(); g.moveTo(3.9 * ppm, Y(14.8)); g.lineTo(3.9 * ppm, Y(13.2)); g.lineTo(5.1 * ppm, Y(13.2)); g.lineTo(5.1 * ppm, Y(14.8)); g.arc(4.5 * ppm, Y(14.8), 0.6 * ppm, 0, Math.PI, true); g.fill();
    g.fillStyle = '#3b2a20'; g.fillRect(4.47 * ppm, Y(18.7), 0.06 * ppm, 0.9 * ppm); g.fillRect(4.25 * ppm, Y(18.4), 0.5 * ppm, 0.06 * ppm);
    for (const x of [1.2, 7.0]) { g.fillStyle = '#2a221d'; g.beginPath(); g.moveTo(x * ppm, Y(10)); g.lineTo(x * ppm, Y(12)); g.arc((x + 0.4) * ppm, Y(12), 0.4 * ppm, Math.PI, 0); g.lineTo((x + 0.8) * ppm, Y(10)); g.fill(); }
  }, false);
}
let STREET_MAT = null;
// ================= 人物（関節つき3Dモデル） =================
const SKINS = ['#f1c9a5', '#e8b996', '#e0ac85', '#c98c62', '#a86d4a', '#8d5a3b', '#f5d5b8'].map(hex);
const HAIRS = ['#2b1d14', '#3b2618', '#4a2f1d', '#8a5a2b', '#c9a066', '#1a1410', '#6b4a35'].map(hex);
const SHORTS = ['#2b4c7e', '#1f2a3a', '#5f7d3a', '#3c3c3c', '#3a6ea5', '#7a2e2e', '#8a7a5a', '#25466b'].map(hex);
const SHIRTS = ['#f7f5ef', '#f7f5ef', '#f7f5ef', '#ffffff', '#eef1f5', '#f2efe4', '#f7f5ef'].map(hex);
const SHOES = ['#eeeeee', '#333333', '#5a6b7d', '#c0392b', '#d9d2c5'].map(hex);
const GEO = {
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10, 1),
  taper: new THREE.CylinderGeometry(1, 0.72, 1, 10, 1),
  sph: new THREE.SphereGeometry(1, 14, 10),
  sphLo: new THREE.SphereGeometry(1, 8, 6),
  cap: new THREE.CapsuleGeometry(1, 1, 4, 12),
  cap2: new THREE.CapsuleGeometry(0.5, 1, 3, 8),
  box: new THREE.BoxGeometry(1, 1, 1),
  hairCap: new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI * 0.55),
  hairBack: new THREE.SphereGeometry(1, 16, 12, Math.PI * 0.15, Math.PI * 1.7, 0, Math.PI * 0.8),
};
const matCache = {};
function stdMat(arr, rough = 0.85, extra = {}) {
  const key = arr.map((v) => v | 0).join(',') + rough + JSON.stringify(extra);
  if (!matCache[key]) matCache[key] = new THREE.MeshStandardMaterial({ color: tcol(arr), roughness: rough, ...extra });
  return matCache[key];
}
function faceTexture(lk) {
  return canvasTex(256, 128, (g, w, h) => {
    const base = lk.skin;
    g.fillStyle = css(base); g.fillRect(0, 0, w, h);
    const cx = w * 0.25, ey = h * 0.47;
    const rg = g.createRadialGradient(cx - 8, h * 0.4, 4, cx, h * 0.5, 60);
    rg.addColorStop(0, css(base, 1.06)); rg.addColorStop(1, css(base, 0.92)); g.fillStyle = rg; g.fillRect(0, 0, w, h);
    // 頬
    for (const s of [-1, 1]) { g.fillStyle = 'rgba(220,90,80,0.12)'; g.beginPath(); g.ellipse(cx + s * 17, h * 0.6, 9, 6, 0, 0, TAU); g.fill(); }
    // 眉
    g.strokeStyle = css(lk.hair, 0.9); g.lineWidth = 2.6; g.lineCap = 'round';
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * 6, ey - 9); g.quadraticCurveTo(cx + s * 13, ey - 12, cx + s * 20, ey - 8); g.stroke(); }
    // 目
    for (const s of [-1, 1]) {
      const ex = cx + s * 12.5;
      g.fillStyle = '#f6f2ea'; g.beginPath(); g.moveTo(ex - 6, ey); g.quadraticCurveTo(ex, ey - 4.5, ex + 6, ey); g.quadraticCurveTo(ex, ey + 3.5, ex - 6, ey); g.fill();
      g.fillStyle = css(lk.eye); g.beginPath(); g.arc(ex, ey - 0.3, 2.8, 0, TAU); g.fill();
      g.fillStyle = '#111'; g.beginPath(); g.arc(ex, ey - 0.3, 1.4, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(ex - 0.8, ey - 1.2, 0.7, 0, TAU); g.fill();
      g.strokeStyle = css(base, 0.5); g.lineWidth = 1.3; g.beginPath(); g.moveTo(ex - 6.5, ey); g.quadraticCurveTo(ex, ey - 5, ex + 6.5, ey); g.stroke();
    }
    // 鼻の影
    g.fillStyle = css(base, 0.82); g.beginPath(); g.moveTo(cx - 1, ey + 2); g.lineTo(cx + 4, ey + 14); g.lineTo(cx - 3, ey + 15); g.fill();
    g.fillStyle = css(base, 0.6); g.beginPath(); g.arc(cx - 3, ey + 15, 1.3, 0, TAU); g.arc(cx + 3, ey + 15, 1.3, 0, TAU); g.fill();
    // 口
    g.fillStyle = css(lk.lip); g.beginPath(); g.moveTo(cx - 8, ey + 22); g.quadraticCurveTo(cx - 3, ey + 19, cx, ey + 21); g.quadraticCurveTo(cx + 3, ey + 19, cx + 8, ey + 22); g.quadraticCurveTo(cx, ey + 27, cx - 8, ey + 22); g.fill();
    g.strokeStyle = css(lk.lip, 0.6); g.lineWidth = 1; g.beginPath(); g.moveTo(cx - 7.5, ey + 22); g.lineTo(cx + 7.5, ey + 22); g.stroke();
    // ひげ
    if (lk.beard) { g.fillStyle = css(lk.hair, 1); g.globalAlpha = lk.beard === 2 ? 0.75 : 0.3; g.beginPath(); g.ellipse(cx, ey + 26, 22, 14, 0, 0, TAU); g.fill(); g.globalAlpha = 1; g.fillStyle = css(lk.lip); g.beginPath(); g.ellipse(cx, ey + 22.5, 6, 2, 0, 0, TAU); g.fill(); }
  }, false);
}
const LOOK_FIELDS = ['female', 'skin', 'hair', 'hairStyle', 'top', 'shirt', 'shorts', 'shoes', 'goggles', 'gog', 'head', 'headC', 'beard', 'build', 'socks', 'stripe', 'eye', 'lip'];
function makeLook() {
  const female = Math.random() < 0.4;
  const lk = {
    female, skin: choice(SKINS), hair: choice(HAIRS),
    hairStyle: female ? choice(['long', 'pony', 'bob', 'bun', 'long']) : choice(['short', 'short', 'buzz', 'curly', 'bald', 'short']),
    top: female ? choice(['tee', 'tank', 'tee']) : choice(['tee', 'tee', 'tank', 'none']),
    shirt: choice(SHIRTS), shorts: choice(SHORTS), shoes: choice(SHOES),
    goggles: Math.random() < 0.5, gog: hex(choice(['#58c4ff', '#222222', '#9fe8ff', '#ffcc33'])),
    head: Math.random() < 0.18 ? choice(['cap', 'bandana', 'swimcap']) : null, headC: hex(choice(['#d42a1c', '#1f4e8c', '#f2f2f2', '#2e8b57', '#ffcc00'])),
    beard: !female && Math.random() < 0.35 ? (Math.random() < 0.4 ? 2 : 1) : 0,
    build: female ? rand(0.9, 1.05) : rand(0.95, 1.2), socks: Math.random() < 0.45, stripe: Math.random() < 0.3,
    eye: choice([hex('#5a3b22'), hex('#3b2a1a'), hex('#4f6b3a'), hex('#3d6a8f'), hex('#6b4a2a')]),
    lip: female ? choice([hex('#c4605a'), hex('#b04a4a'), hex('#c77a6a')]) : mixArr(choice(SKINS), hex('#a05050'), 0.4),
  };
  lk.faceMat = new THREE.MeshStandardMaterial({ map: faceTexture(lk), roughness: 0.6 });
  return lk;
}
const LOOKS = Array.from({ length: COARSE ? 18 : 28 }, makeLook);
const PLAYER_LOOK = { female: false, skin: hex('#e8b996'), hair: hex('#3b2618'), hairStyle: 'short', top: 'tee', shirt: hex('#f7f5ef'), shorts: hex('#25466b'),
  shoes: hex('#d9d2c5'), goggles: true, gog: hex('#58c4ff'), head: 'bandana', headC: hex('#d42a1c'), beard: 0, build: 1.05, socks: true, stripe: true, eye: hex('#5a3b22'), lip: hex('#b07060') };
PLAYER_LOOK.faceMat = new THREE.MeshStandardMaterial({ map: faceTexture(PLAYER_LOOK), roughness: 0.6 });
function buildHuman(lk) {
  const B = lk.build, f = lk.female;
  const skin = stdMat(lk.skin, 0.62), hair = stdMat(lk.hair, 0.75);
  const shirtMat = new THREE.MeshStandardMaterial({ color: tcol(lk.shirt), roughness: 0.72 });
  const shortsM = stdMat(lk.shorts, 0.9), shoeM = stdMat(lk.shoes, 0.7), soleM = stdMat([236, 236, 230], 0.8);
  const add = (parent, geo, mat, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const pelvis = new THREE.Group(); pelvis.position.set(0, 0.93, 0); body.add(pelvis);
  // 腰（ショートパンツ）
  add(pelvis, GEO.cap, shortsM, 0, 0.03, 0, (f ? 0.16 : 0.155) * B, 0.07, 0.11 * B).rotation.z = Math.PI / 2;
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.09 * B, 0, 0); pelvis.add(hip);
    add(hip, GEO.taper, skin, 0, -0.21, 0, 0.078 * B, 0.44, 0.08 * B);
    add(hip, GEO.taper, shortsM, 0, f ? -0.07 : -0.13, 0, 0.094 * B, f ? 0.16 : 0.28, 0.096 * B);
    if (lk.stripe) add(hip, GEO.box, stdMat([240, 240, 236]), s * 0.093 * B, f ? -0.07 : -0.13, 0, 0.008, f ? 0.15 : 0.27, 0.03);
    const knee = new THREE.Group(); knee.position.set(0, -0.43, 0); hip.add(knee);
    add(knee, GEO.sph, skin, 0, 0, 0.005, 0.052, 0.055, 0.055);
    add(knee, GEO.taper, skin, 0, -0.2, 0, 0.052, 0.4, 0.055);
    add(knee, GEO.sph, skin, 0, -0.12, -0.018, 0.056, 0.12, 0.055);
    const foot = new THREE.Group(); foot.position.set(0, -0.41, 0); knee.add(foot);
    if (lk.socks) add(foot, GEO.cyl, stdMat([242, 242, 238]), 0, 0.03, 0, 0.042, 0.07, 0.042);
    const shoe = add(foot, GEO.cap2, shoeM, 0, -0.03, 0.04, 0.095, 0.17, 0.1); shoe.rotation.x = Math.PI / 2;
    add(foot, GEO.box, soleM, 0, -0.075, 0.04, 0.1, 0.025, 0.27);
    legs.push({ hip, knee, foot });
  }
  // 胴体
  const spine = new THREE.Group(); spine.position.set(0, 0.05, 0); pelvis.add(spine);
  const tW = (f ? 0.15 : 0.172) * B;
  const torsoMat = lk.top === 'none' ? skin : shirtMat;
  if (lk.top === 'tank') add(spine, GEO.cap, skin, 0, 0.3, 0, tW * 0.98, 0.16, tW * 0.62);
  const torso = add(spine, GEO.cap, torsoMat, 0, 0.29, 0, tW * (lk.top === 'tank' ? 0.92 : 1.0), 0.17, tW * 0.66);
  add(spine, GEO.cap, torsoMat, 0, 0.1, 0, tW * 0.86, 0.09, tW * 0.62);
  if (f) for (const s of [-1, 1]) add(spine, GEO.sph, torsoMat, s * 0.055, 0.33, 0.07, 0.065, 0.06, 0.05);
  if (lk.top === 'none') { // 胸と腹筋の陰影代わりの盛り上がり
    for (const s of [-1, 1]) add(spine, GEO.sph, skin, s * 0.065 * B, 0.36, tW * 0.5, 0.075 * B, 0.05, 0.035);
  }
  // 首・頭
  add(spine, GEO.cyl, skin, 0, 0.53, 0.0, 0.048, 0.12, 0.05);
  const head = new THREE.Group(); head.position.set(0, 0.68, 0.01); spine.add(head);
  const face = add(head, GEO.sph, lk.faceMat, 0, 0, 0, 0.092, 0.115, 0.1);
  face.rotation.y = 0;
  add(head, GEO.sph, skin, 0, -0.005, 0.098, 0.016, 0.028, 0.02);        // 鼻
  for (const s of [-1, 1]) add(head, GEO.sph, skin, s * 0.09, 0, -0.005, 0.016, 0.03, 0.022);   // 耳
  const hs = lk.hairStyle;
  if (hs !== 'bald') {
    const hc = add(head, GEO.hairCap, hair, 0, 0.01, -0.006, 0.098, hs === 'buzz' ? 0.118 : 0.124, 0.108);
    hc.rotation.x = -0.25;
    if (hs === 'curly') for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; add(head, GEO.sphLo, hair, Math.cos(a) * 0.07, 0.07 + Math.sin(i * 1.7) * 0.01, Math.sin(a) * 0.06, 0.04, 0.04, 0.04); }
    if (hs === 'long') add(head, GEO.cap, hair, 0, -0.1, -0.045, 0.09, 0.11, 0.05);
    if (hs === 'bob') add(head, GEO.cap, hair, 0, -0.04, -0.035, 0.1, 0.05, 0.07);
    if (hs === 'pony') { const t = add(head, GEO.cap, hair, 0, -0.04, -0.12, 0.03, 0.07, 0.03); t.rotation.x = 0.5; }
    if (hs === 'bun') add(head, GEO.sph, hair, 0, 0.1, -0.07, 0.05, 0.05, 0.05);
    if (hs === 'short' || hs === 'curly') add(head, GEO.sph, hair, 0, 0.02, -0.03, 0.095, 0.1, 0.085);
  }
  if (lk.goggles) {
    add(head, GEO.cyl, stdMat([28, 28, 28], 0.5), 0, 0.015, 0, 0.1, 0.022, 0.108);
    for (const s of [-1, 1]) add(head, GEO.sph, stdMat(lk.gog, 0.1, { metalness: 0.3 }), s * 0.035, 0.015, 0.093, 0.027, 0.018, 0.015);
  }
  if (lk.head === 'cap') { add(head, GEO.hairCap, stdMat(lk.headC), 0, 0.03, 0, 0.104, 0.12, 0.11); add(head, GEO.box, stdMat(lk.headC, 0.85), 0, 0.045, 0.11, 0.17, 0.012, 0.1); }
  if (lk.head === 'bandana') add(head, GEO.cyl, stdMat(lk.headC), 0, 0.055, -0.005, 0.1, 0.035, 0.108);
  if (lk.head === 'swimcap') add(head, GEO.hairCap, stdMat(lk.headC, 0.3), 0, 0.012, -0.004, 0.1, 0.128, 0.11);
  // 腕
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * (tW + 0.025), 0.44, 0); spine.add(sh);
    add(sh, GEO.sph, lk.top === 'tee' ? shirtMat : skin, 0, 0, 0, 0.06 * B, 0.06, 0.058);
    add(sh, GEO.taper, skin, 0, -0.14, 0, 0.046 * B, 0.28, 0.046 * B);
    if (lk.top === 'tee') add(sh, GEO.taper, shirtMat, 0, -0.06, 0, 0.062 * B, 0.15, 0.062 * B);
    const el = new THREE.Group(); el.position.set(0, -0.28, 0); sh.add(el);
    add(el, GEO.taper, skin, 0, -0.125, 0, 0.038, 0.26, 0.038);
    add(el, GEO.sph, skin, 0, -0.29, 0.01, 0.037, 0.06, 0.024);
    const tomato = add(el, GEO.sph, TOMATO_MAT, 0, -0.32, 0.03, 0.055, 0.05, 0.055); tomato.visible = false;
    arms.push({ sh, el, tomato });
  }
  const blots = new THREE.Group(); spine.add(blots);
  // 関節ごとに部品を1つにまとめて描画を軽くする（色は頂点カラー）
  const keep = new Set([face, ...arms.map((a) => a.tomato)]);
  const merged = [];
  for (const g of [pelvis, spine, head, ...legs.flatMap((l) => [l.hip, l.knee, l.foot]), ...arms.flatMap((a) => [a.sh, a.el])]) {
    const r = mergeChildren(g, keep, shirtMat);
    if (r) merged.push(r);
  }
  return { root, body, pelvis, spine, head, legs, arms, shirtMat, merged, blots, torsoZ: tW * 0.66, baseShirt: lk.top === 'none' ? null : lk.shirt };
}
const VC_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
const _mv = new V3(), _mn = new V3(), _nm = new THREE.Matrix3();
function mergeChildren(group, keep, shirtMat) {
  const parts = group.children.filter((o) => o.isMesh && !keep.has(o));
  if (!parts.length) return null;
  const pos = [], nor = [], col = [], idx = [], shirt = [];
  let base = 0;
  for (const m of parts) {
    m.updateMatrix();
    _nm.getNormalMatrix(m.matrix);
    const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, c = m.material.color;
    for (let i = 0; i < P.count; i++) {
      _mv.fromBufferAttribute(P, i).applyMatrix4(m.matrix); pos.push(_mv.x, _mv.y, _mv.z);
      _mn.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize(); nor.push(_mn.x, _mn.y, _mn.z);
      col.push(c.r, c.g, c.b);
    }
    if (m.material === shirtMat) shirt.push([base, P.count]);
    const I = g.index;
    for (let j = 0; j < I.count; j++) idx.push(I.getX(j) + base);
    base += P.count;
    group.remove(m);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, VC_MAT);
  mesh.castShadow = true; mesh.receiveShadow = true;
  group.add(mesh);
  return { geo, shirt };
}
function setShirtColor(h, c) {
  for (const m of h.merged) {
    if (!m.shirt.length) continue;
    const A = m.geo.attributes.color;
    for (const [b, n] of m.shirt) for (let i = b; i < b + n; i++) A.setXYZ(i, c.r, c.g, c.b);
    A.needsUpdate = true;
  }
}
const TOMATO_MAT = new THREE.MeshStandardMaterial({ color: 0xd8261a, roughness: 0.32 });
// 当たった跡：平たい飛び散り形の染み＋垂れる筋。数秒で垂れながら薄れて消え、シャツ全体の赤みとして残る
const SPLAT_GEOS = Array.from({ length: 5 }, () => {
  const sh = new THREE.Shape(), n = 14;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, r = i % 2 ? rand(0.45, 0.7) : rand(0.85, 1.3);
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
  }
  return new THREE.ShapeGeometry(sh);
});
const DRIP_GEO = new THREE.PlaneGeometry(0.22, 1).translate(0, -0.5, 0);
const ACTIVE_BLOTS = [];
function addBlot(h, back = false) {
  while (h.blots.children.length > 5) h.blots.remove(h.blots.children[0]);
  const mat = new THREE.MeshStandardMaterial({ color: 0xb01a0e, roughness: 0.22, transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide });
  const g = new THREE.Group();
  g.add(new THREE.Mesh(choice(SPLAT_GEOS), mat));
  const drips = [];
  for (let k = 0; k < irand(1, 3); k++) { const d = new THREE.Mesh(DRIP_GEO, mat); d.position.set(rand(-0.5, 0.5), -0.3, 0); d.scale.set(rand(0.5, 1), 0.2, 1); g.add(d); drips.push({ d, len: rand(1.2, 2.6) }); }
  const sc = rand(0.03, 0.05);
  g.scale.set(sc, sc, sc);
  const tW = h.torsoZ / 0.66, x = rand(-0.07, 0.07);
  const z = h.torsoZ * Math.sqrt(Math.max(0, 1 - (x / tW) ** 2)) + 0.006;
  g.position.set(x, rand(0.14, 0.42), back ? -z : z);
  g.rotation.y = (back ? Math.PI : 0) + Math.asin(clamp(x / tW, -0.9, 0.9)) * (back ? -1 : 1);
  h.blots.add(g);
  ACTIVE_BLOTS.push({ g, mat, drips, age: 0, h });
}
function updateBlots(dt) {
  for (const b of ACTIVE_BLOTS) {
    b.age += dt;
    for (const d of b.drips) d.d.scale.y = Math.min(d.len, 0.2 + b.age * 1.4);
    b.g.position.y -= dt * 0.012;
    b.mat.opacity = b.age < 1.2 ? 0.95 : Math.max(0, 0.95 - (b.age - 1.2) / 2.6);
    if (b.mat.opacity <= 0) { b.g.parent && b.g.parent.remove(b.g); b.mat.dispose(); b.dead = true; }
  }
  for (let i = ACTIVE_BLOTS.length - 1; i >= 0; i--) if (ACTIVE_BLOTS[i].dead) ACTIVE_BLOTS.splice(i, 1);
}
// 腕の向きを方向ベクトルで指定する（肩と肘のクォータニオンを計算）
const DOWN = new V3(0, -1, 0), _qi = new THREE.Quaternion(), _vf = new V3();
const dv = (x, y, z) => new V3(x, y, z).normalize();
const ARM_REST_U = dv(-0.08, -1, 0.05), ARM_REST_F = dv(-0.05, -0.95, 0.3);
const R_WIND_U = dv(-0.85, 0.3, -0.45), R_WIND_F = dv(-0.2, 0.85, -0.55);    // 振りかぶり：肘を張って前腕を立てる
const R_TOP_U = dv(-0.45, 0.9, -0.05), R_TOP_F = dv(-0.25, 0.75, 0.6);        // 頭上を通過
const R_REL_U = dv(-0.2, 0.45, 0.87), R_REL_F = dv(-0.1, 0.2, 0.97);          // リリース：前へ腕を伸ばす
const R_FOL_U = dv(0.35, -0.55, 0.75), R_FOL_F = dv(0.55, -0.7, 0.45);        // 振り抜き：体の前を斜め下へ
const L_REST_U = dv(0.08, -1, 0.05), L_REST_F = dv(0.05, -0.95, 0.3);
const L_WIND_U = dv(0.25, 0.2, 0.95), L_WIND_F = dv(0.2, 0.25, 0.95);         // 左腕で目標を指す
const L_REL_U = dv(0.45, -0.8, -0.25), L_REL_F = dv(0.3, -0.5, 0.75);         // 投げる瞬間に引き付ける
const blendDir = (a, b, t) => new V3().copy(a).lerp(b, t).normalize();
function aimArm(a, u, f) {
  a.sh.quaternion.setFromUnitVectors(DOWN, u);
  _qi.copy(a.sh.quaternion).invert();
  _vf.copy(f).applyQuaternion(_qi).normalize();
  a.el.quaternion.setFromUnitVectors(DOWN, _vf);
}
// ポーズ：kind = stand / run / throw / cheer / crouch
function poseHuman(h, kind, t, amt = 1, sub = 0) {
  const L = h.legs, A = h.arms;
  h.body.position.y = 0; h.spine.rotation.set(0, 0, 0); h.pelvis.rotation.set(0, 0, 0);
  for (const l of L) { l.hip.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); l.foot.rotation.set(0, 0, 0); }
  for (const a of A) { a.sh.rotation.set(0, 0, 0); a.el.rotation.set(0, 0, 0); }
  if (kind === 'run') {
    for (let i = 0; i < 2; i++) {
      const ph = t + (i ? Math.PI : 0), s = Math.sin(ph);
      L[i].hip.rotation.x = -s * 0.75 * amt;
      L[i].knee.rotation.x = Math.max(0, Math.sin(ph - 1.2)) * 1.5 * amt + 0.1;
      L[i].foot.rotation.x = -0.2 * amt;
      A[i].sh.rotation.x = s * 0.7 * amt;
      A[i].el.rotation.x = -0.5 - amt * 0.9;
      A[i].sh.rotation.z = (i ? 1 : -1) * 0.12;
    }
    h.body.position.y = Math.abs(Math.cos(t)) * 0.05 * amt;
    h.spine.rotation.x = 0.12 * amt;
  } else if (kind === 'crouch') {
    h.body.position.y = -0.38;
    for (let i = 0; i < 2; i++) { L[i].hip.rotation.x = -1.35; L[i].hip.rotation.z = (i ? 1 : -1) * 0.25; L[i].knee.rotation.x = 2.1; L[i].foot.rotation.x = -0.7; }
    h.spine.rotation.x = 0.55;
    A[0].sh.rotation.x = -0.55; A[0].el.rotation.x = -0.15;
    A[1].sh.rotation.x = -0.2; A[1].el.rotation.x = -0.9;
  } else {
    // 立ち（体重移動の揺れ）
    const sway = Math.sin(t * 0.8) * 0.04;
    h.pelvis.rotation.z = sway;
    for (let i = 0; i < 2; i++) {
      L[i].hip.rotation.z = (i ? 1 : -1) * 0.04;
      A[i].sh.rotation.z = (i ? 1 : -1) * (0.1 + Math.sin(t * 1.3 + i) * 0.03);
      A[i].sh.rotation.x = Math.sin(t * 1.1 + i * 2) * 0.08;
      A[i].el.rotation.x = -0.25;
    }
    h.body.position.y = Math.abs(Math.sin(t * 2)) * 0.015;
    if (kind === 'cheer') {
      for (let i = 0; i < 2; i++) { A[i].sh.rotation.z = (i ? 1 : -1) * (2.5 + Math.sin(t * 5 + i) * 0.25); A[i].el.rotation.z = (i ? 1 : -1) * 0.3; }
      h.body.position.y = Math.abs(Math.sin(t * 4)) * 0.12;
    }
    if (kind === 'throw') {
      // 右投げのオーバーハンド：振りかぶり(0〜0.45) → 腕を振り下ろしてリリース(〜0.75) → 振り抜き
      const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
      const w = sm(0, 0.45, sub), r = sm(0.45, 0.72, sub), f = sm(0.72, 1, sub);
      const R = A[0], Lh = A[1];   // A[0] が右腕（体の -X 側）
      // 上腕・前腕の向きをキーポーズで指定して補間（体の座標：-X=右、+Y=上、+Z=前）
      const m = sm(0.45, 0.6, sub), r2 = sm(0.6, 0.72, sub);
      let u, fa;
      if (sub < 0.45) { u = blendDir(ARM_REST_U, R_WIND_U, w); fa = blendDir(ARM_REST_F, R_WIND_F, w); }
      else if (sub < 0.6) { u = blendDir(R_WIND_U, R_TOP_U, m); fa = blendDir(R_WIND_F, R_TOP_F, m); }
      else if (sub < 0.72) { u = blendDir(R_TOP_U, R_REL_U, r2); fa = blendDir(R_TOP_F, R_REL_F, r2); }
      else { u = blendDir(R_REL_U, R_FOL_U, f); fa = blendDir(R_REL_F, R_FOL_F, f); }
      aimArm(R, u, fa);
      if (sub < 0.45) aimArm(Lh, blendDir(L_REST_U, L_WIND_U, w), blendDir(L_REST_F, L_WIND_F, w));
      else aimArm(Lh, blendDir(L_WIND_U, L_REL_U, r), blendDir(L_WIND_F, L_REL_F, r));
      h.spine.rotation.y = lerp(0, -0.65, w) + 1.15 * r * 0.95;
      h.spine.rotation.x = -0.12 * w * (1 - r) + 0.42 * r - 0.12 * f;
      h.pelvis.rotation.y = -0.25 * w * (1 - r) + 0.3 * r;
      L[1].hip.rotation.x = lerp(0, -0.55, Math.max(w * 0.6, r)); L[1].knee.rotation.x = 0.25 * r;
      L[0].hip.rotation.x = 0.35 * r; L[0].knee.rotation.x = 0.35 * w + 0.15 * r;
      h.body.position.y = -0.04 * r;
    }
  }
}
// ================= カメラ（通りの座標で管理） =================
const cam = { x: 0, z: 0, eye: 1.6 };
// yaw：プレイヤーの向き（0＝通りの奥、正＝右へ回る）。nazka と同じく、右側のスワイプで向きを変える
const pl = { x: 0, z: 0, yaw: 0 };
const CAM_BACK = 3.6, CAM_SIDE = 0.85, CAM_H = 2.05;
// カメラの向き（タイトル画面などでは通りの奥向き）
const camDir = { s: 0, c: 1 };
// カメラから見た前方向の距離（後ろはマイナス）
const viewRel = (x, z) => (x - cam.x) * camDir.s + (z - cam.z) * camDir.c;
function followCam() {
  const S = Math.sin(pl.yaw), C = Math.cos(pl.yaw);
  camDir.s = S; camDir.c = C;
  cam.z = clamp(pl.z - C * CAM_BACK - S * CAM_SIDE, 0.5, PZ1 - 0.6);
  { const lim = cam.z > LEN ? PX - 0.5 : STREET - 0.4; cam.x = clamp(pl.x - S * CAM_BACK + C * CAM_SIDE, -lim, lim); }
  cam.eye = CAM_H + Math.sin(G.runPhase * 2) * 0.03 * Math.min(1, Math.hypot(G.vel.x, G.vel.z) / 4);
}
const _v1 = new V3(), _v2 = new V3(), _v3 = new V3();
function placeCamera() {
  M(cam.x, cam.eye, cam.z, camera.position);
  if (G && G.shake > 0) camera.position.add(_v1.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(G.shake * 0.12));
  M(cam.x + camDir.s * 12, cam.eye - 1.35, cam.z + camDir.c * 12, _v3);
  if (G && G.shake > 0) _v3.add(_v1);
  camera.lookAt(_v3);
  camera.updateMatrixWorld();
}
// 画面座標（HUD 用の論理座標）へ
function toScreen(x, y, z) {
  const p = M(x, y, z, _v1);
  const d = p.distanceTo(camera.position);
  p.project(camera);
  if (p.z > 1 || p.z < -1) return null;
  return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H, s: (H / 2) / Math.tan(camera.fov * Math.PI / 360) / Math.max(0.3, d) };
}
// 投影できないときの代替（画面外）
const toScreenSafe = (x, y, z) => toScreen(x, y, z) || { x: -999, y: -999, s: 1 };

// ================= ゲーム状態 =================
let G = null;
let phase = 'title';
function makePerson(x, z) {
  const lk = choice(LOOKS);
  const p = {
    kind: 'person', x, z, homeX: x, homeZ: z, hgt: lk.female ? rand(0.92, 1.0) : rand(0.97, 1.07),
    bob: rand(0, 6), bobSp: rand(4, 7), stain: rand(0, 0.12), blots: [], moving: false,
    throwT: rand(1, 6), throwAnim: 0, crouchT: 0, pending: null, hitT: 0, wanderT: rand(1, 4), revenge: false, look: lk, h: null, lastStain: -1,
  };
  for (const f of LOOK_FIELDS) p[f] = lk[f];
  return p;
}
// ---- インスタンス描画：トマトの跡 ----
// ---- トマトの汁あと（不規則な形・果肉・種・濡れたつや。地面用4種＋壁用2種） ----
function splatTexture(seed, wall) {
  return canvasTex(256, 256, (g, w, h) => {
    const cx = w / 2, cy = wall ? h * 0.36 : h / 2, R = w * (wall ? 0.26 : 0.3);
    // 外へ飛んだ雫ととげ
    for (let i = 0; i < 22; i++) {
      const a = rand(0, TAU), d = R * rand(1.05, 1.75), r = rand(1.5, 6);
      g.fillStyle = `rgba(${170 + rand(-20, 30) | 0},${20 + rand(0, 25) | 0},12,${rand(0.55, 0.9)})`;
      g.beginPath(); g.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * rand(1, 2.2), r, a, 0, TAU); g.fill();
      if (Math.random() < 0.5) { g.strokeStyle = 'rgba(175,28,14,0.7)'; g.lineWidth = rand(1.5, 4); g.lineCap = 'round'; g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.8, cy + Math.sin(a) * R * 0.8); g.lineTo(cx + Math.cos(a) * d * 0.95, cy + Math.sin(a) * d * 0.95); g.stroke(); }
    }
    // 本体：ゆがんだ輪郭
    const pts = [], n = 40;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; const k = 1 + 0.22 * Math.sin(a * 3 + seed) + 0.12 * Math.sin(a * 7 + seed * 2) + rand(-0.08, 0.12); pts.push([cx + Math.cos(a) * R * k, cy + Math.sin(a) * R * k * (wall ? 0.85 : 1)]); }
    const path = () => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i <= n; i++) { const p = pts[i % n], q = pts[(i + 1) % n]; g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); } g.closePath(); };
    const rg = g.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.3);
    rg.addColorStop(0, 'rgba(150,14,8,0.95)'); rg.addColorStop(0.55, 'rgba(196,30,14,0.9)'); rg.addColorStop(1, 'rgba(228,72,42,0.5)');
    path(); g.fillStyle = rg; g.fill();
    g.strokeStyle = 'rgba(110,8,4,0.45)'; g.lineWidth = 3; path(); g.stroke();
    // 壁：下へ垂れる筋
    if (wall) for (let i = 0; i < 6; i++) {
      const x = cx + rand(-R * 0.8, R * 0.8), y0 = cy + R * rand(0.3, 0.7), L = rand(h * 0.15, h * 0.55), wd = rand(3, 8);
      const lg = g.createLinearGradient(0, y0, 0, y0 + L); lg.addColorStop(0, 'rgba(180,24,12,0.9)'); lg.addColorStop(1, 'rgba(180,24,12,0.2)');
      g.fillStyle = lg; g.beginPath(); if (g.roundRect) g.roundRect(x - wd / 2, y0, wd, L, wd / 2); else g.rect(x - wd / 2, y0, wd, L); g.fill();
      g.fillStyle = 'rgba(170,20,10,0.85)'; g.beginPath(); g.arc(x, y0 + L, wd * 0.7, 0, TAU); g.fill();
    }
    // 果肉のかたまり・皮のかけら・種
    for (let i = 0; i < 14; i++) {
      const a = rand(0, TAU), d = rand(0, R * 0.8);
      g.fillStyle = `rgba(${225 + rand(0, 30) | 0},${60 + rand(0, 50) | 0},${30 + rand(0, 30) | 0},${rand(0.5, 0.85)})`;
      g.beginPath(); g.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rand(4, 12), rand(3, 8), rand(0, 3), 0, TAU); g.fill();
    }
    for (let i = 0; i < 6; i++) {
      const a = rand(0, TAU), d = rand(0, R * 0.9);
      g.strokeStyle = 'rgba(205,30,18,0.95)'; g.lineWidth = rand(2, 4);
      g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rand(6, 14), rand(0, 3), rand(3, 5)); g.stroke();
    }
    for (let i = 0; i < 26; i++) {
      const a = rand(0, TAU), d = rand(0, R * 0.85);
      g.fillStyle = `rgba(240,215,140,${rand(0.6, 0.9)})`;
      g.beginPath(); g.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2.6, 1.6, rand(0, 3), 0, TAU); g.fill();
    }
    // 濡れたつや
    for (let i = 0; i < 5; i++) {
      const a = rand(0, TAU), d = rand(0, R * 0.6);
      g.strokeStyle = 'rgba(255,235,225,0.35)'; g.lineWidth = rand(1.5, 3); g.lineCap = 'round';
      g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rand(5, 12), -2.4, -1.2); g.stroke();
    }
  }, false);
}
const DECAL_N = 280;
const decalGeo = new THREE.PlaneGeometry(2, 2);
const DECAL_SETS = [];
for (let i = 0; i < 6; i++) {
  const wall = i >= 4;
  const mat = new THREE.MeshStandardMaterial({ map: splatTexture(i * 1.7, wall), transparent: true, depthWrite: false, roughness: 0.18, metalness: 0.05,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const m = new THREE.InstancedMesh(decalGeo, mat, wall ? 90 : DECAL_N);
  m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = 1;
  const m0 = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let k = 0; k < m.count; k++) { m.setMatrixAt(k, m0); m.setColorAt(k, new THREE.Color(1, 1, 1)); }
  scene.add(m);
  DECAL_SETS.push({ m, i: 0, wall });
}
const _q = new THREE.Quaternion(), _m4 = new THREE.Matrix4(), _s = new V3(), ZAXIS = new V3(0, 0, 1);
const _dc = new THREE.Color();
function placeDecal(pos, normal, r, wall, sy = 1) {
  const set = DECAL_SETS[wall ? 4 + irand(0, 1) : irand(0, 3)];
  _q.setFromUnitVectors(ZAXIS, normal);
  if (!wall) _q.multiply(new THREE.Quaternion().setFromAxisAngle(ZAXIS, rand(0, TAU)));
  _s.set(r, r * sy, 1);
  _m4.compose(pos, _q, _s);
  set.m.setMatrixAt(set.i, _m4);
  const k = rand(0.82, 1.08);
  set.m.setColorAt(set.i, _dc.setRGB(k, k * rand(0.9, 1), k * rand(0.9, 1)));
  set.i = (set.i + 1) % set.m.count;
  set.m.instanceMatrix.needsUpdate = true; set.m.instanceColor.needsUpdate = true;
}
function addDecal(x, z, r) {
  const xl = z > LEN ? PX - 0.2 : STREET - 0.1;
  x = clamp(x, -xl, xl);
  const y = Math.abs(x) > WALK && z < LEN ? 0.145 : 0.025;
  const n = new V3(0, 1, elevD(z)).normalize();
  placeDecal(M(x, y, z), n, r * rand(0.9, 1.4), false, rand(0.75, 1));
}
function addWallDecal(side, y, z, r) {
  const wx = z > LEN ? PX : STREET;
  placeDecal(M(side * (wx - 0.06), y, z), new V3(-side, 0, 0), r * 1.3, true, 1);
}
// ---- インスタンス描画：トマトの山 ----
const HEAP_N = 1800;
const HEAPS = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 5), TOMATO_MAT, HEAP_N);
HEAPS.castShadow = true; HEAPS.receiveShadow = true; HEAPS.frustumCulled = false;
scene.add(HEAPS);
function addHeap(x, z, n) {
  const pts = [];
  for (let i = 0; i < n * 2 + 2; i++) {
    const a = rand(0, TAU), r = Math.sqrt(Math.random()) * 0.45;
    pts.push({ dx: Math.cos(a) * r, dz: Math.sin(a) * r, dy: (0.45 - r) * 0.5 + rand(0, 0.05), s: rand(0.055, 0.075) });
  }
  pts.sort((a, b) => a.dy - b.dy);
  const h = { kind: 'heap', x: clamp(x, -limX(z) + 0.2, limX(z) - 0.2), z, n, pts, bob: rand(0, 6) };
  G.heaps.push(h);
  if (G.heaps.length > 60) G.heaps.shift();
  addDecal(h.x, z, 0.75);
  G.heapDirty = true;
}
function rebuildHeaps() {
  let k = 0;
  for (const h of G.heaps) {
    const show = Math.min(h.pts.length, h.n * 2 + 1);
    for (let i = 0; i < show && k < HEAP_N; i++) {
      const q = h.pts[i];
      M(h.x + q.dx, q.dy * Math.min(1, h.n / 5) + q.s * 0.8, h.z + q.dz, _v1);
      _m4.compose(_v1, _q.set(0, 0, 0, 1), _s.set(q.s, q.s * 0.9, q.s));
      HEAPS.setMatrixAt(k++, _m4);
    }
  }
  HEAPS.count = k;
  HEAPS.instanceMatrix.needsUpdate = true;
  G.heapDirty = false;
}
// ---- 飛んでいるトマト ----
const PROJ_POOL = [];
for (let i = 0; i < 90; i++) { const m = new THREE.Mesh(GEO.sphLo, TOMATO_MAT); m.scale.setScalar(0.07); m.visible = false; m.castShadow = true; scene.add(m); PROJ_POOL.push(m); }
// ---- 遠くの群衆（インスタンス描画） ----
const FILL_N = COARSE ? 320 : 520;
const fillMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
const FILL_BODY = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.19, 0.55, 3, 8), fillMat, FILL_N);
const FILL_LEGS = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.13, 0.55, 3, 6), fillMat, FILL_N);
const FILL_HEAD = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 10, 8), fillMat, FILL_N);
for (const m of [FILL_BODY, FILL_LEGS, FILL_HEAD]) { m.castShadow = true; m.frustumCulled = false; scene.add(m); }
const FILLERS = [];
for (let i = 0; i < FILL_N; i++) {
  const st = Math.random();
  const f = { x: rand(-WALK + 0.2, WALK - 0.2), z: rand(8, LEN), h: rand(0.92, 1.06), sp: rand(3, 7), ph: rand(0, 6) };
  FILLERS.push(f);
  FILL_BODY.setColorAt(i, tcol(mixArr(choice(SHIRTS), STAIN, st < 0.5 ? st * 0.8 : st * 0.5)));
  FILL_LEGS.setColorAt(i, tcol(Math.random() < 0.6 ? choice(SKINS) : choice(SHORTS)));
  FILL_HEAD.setColorAt(i, tcol(choice(SKINS)));
}
function syncFillers() {
  const lo = Math.max(cam.z + 24, pl.z + 20), hi = cam.z + 140;
  for (let i = 0; i < FILL_N; i++) {
    const f = FILLERS[i];
    let x = f.x;
    if (G) for (const t of G.trucks) if (f.z > t.z - 3 && f.z < t.z + 12 && Math.abs(x - t.x) < 2.2) x = t.x + (x >= t.x ? 1 : -1) * 2.4;
    if (f.z < lo || f.z > hi) { _m4.makeScale(0, 0, 0); FILL_BODY.setMatrixAt(i, _m4); FILL_LEGS.setMatrixAt(i, _m4); FILL_HEAD.setMatrixAt(i, _m4); continue; }
    const b = Math.abs(Math.sin(performance.now() / 1000 * f.sp + f.ph)) * 0.06;
    _s.set(1, f.h, 1); _q.set(0, 0, 0, 1);
    _m4.compose(M(x, 0.45 * f.h + b, f.z, _v1), _q, _s); FILL_LEGS.setMatrixAt(i, _m4);
    _m4.compose(M(x, 1.22 * f.h + b, f.z, _v1), _q, _s); FILL_BODY.setMatrixAt(i, _m4);
    _m4.compose(M(x, 1.66 * f.h + b, f.z, _v1), _q, _s.set(1, 1, 1)); FILL_HEAD.setMatrixAt(i, _m4);
  }
  for (const m of [FILL_BODY, FILL_LEGS, FILL_HEAD]) m.instanceMatrix.needsUpdate = true;
}
// ---- 中距離の人（関節なしの簡易モデルをまとめて描画） ----
const MID_N = 240;
const MID = ['legs', 'shorts', 'body', 'head', 'hair'].map((k) => {
  const geo = k === 'legs' ? new THREE.CapsuleGeometry(0.12, 0.5, 3, 6) : k === 'shorts' ? new THREE.CapsuleGeometry(0.17, 0.12, 3, 8)
    : k === 'body' ? new THREE.CapsuleGeometry(0.18, 0.4, 3, 8) : k === 'head' ? new THREE.SphereGeometry(0.105, 10, 8) : new THREE.SphereGeometry(0.11, 10, 6, 0, TAU, 0, Math.PI * 0.55);
  const m = new THREE.InstancedMesh(geo, fillMat, MID_N); m.castShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m);
  return m;
});
const MID_Y = [0.45, 0.88, 1.22, 1.66, 1.68];
let midCount = 0;
function midBegin() { midCount = 0; }
function midAdd(p, baseY) {
  if (midCount >= MID_N) return;
  const b = Math.abs(Math.sin(p.bob)) * (p.moving ? 0.05 : 0.02);
  const cols = [p.skin, p.shorts, p.top === 'none' ? p.skin : mixArr(p.shirt, STAIN, Math.min(0.85, p.stain * 0.9)), p.skin, p.head ? p.headC : p.hair];
  for (let k = 0; k < 5; k++) {
    if (k === 4 && p.hairStyle === 'bald' && !p.head) { _m4.makeScale(0, 0, 0); MID[k].setMatrixAt(midCount, _m4); continue; }
    _m4.compose(M(p.x, (MID_Y[k] + b) * p.hgt + baseY, p.z, _v1), _q.set(0, 0, 0, 1), _s.set(p.build, p.hgt, p.build * 0.8));
    MID[k].setMatrixAt(midCount, _m4);
    if (p.midCol !== midCount || k === 2) MID[k].setColorAt(midCount, tcol(cols[k]));
  }
  midCount++;
}
function midEnd() {
  for (const m of MID) { m.count = midCount; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
}
// ---- トラック（ダンプ） ----
// トラックの荷台側面：縦の補強材・汚れ・さび・垂れたトマトの汁・文字
const truckTexCache = {};
function truckSideTex(colHex) {
  if (truckTexCache[colHex]) return truckTexCache[colHex];
  const c = hex(colHex);
  const t = canvasTex(512, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, css(c, 1.12)); gr.addColorStop(1, css(c, 0.8));
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let x = 18; x < w; x += 62) { g.fillStyle = css(c, 0.7); g.fillRect(x, 0, 9, h); g.fillStyle = css(c, 1.25); g.fillRect(x - 2, 0, 2, h); }
    g.fillStyle = css(c, 0.65); g.fillRect(0, 0, w, 8); g.fillRect(0, h - 10, w, 10);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(60,40,20,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 1 + Math.random() * 3); }
    for (let i = 0; i < 18; i++) { const x = Math.random() * w; g.fillStyle = 'rgba(120,60,30,0.25)'; g.fillRect(x, h * 0.6 + Math.random() * 20, 3 + Math.random() * 6, h * 0.4); }
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.font = `800 34px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('TOMATES · BUÑOL', w / 2, h * 0.45);
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * w, L = 10 + Math.random() * 60;
      g.fillStyle = `rgba(${170 + Math.random() * 50 | 0},20,12,0.85)`; g.fillRect(x, 0, 3 + Math.random() * 4, L);
      g.beginPath(); g.arc(x + 2.5, L, 3.5, 0, TAU); g.fill();
    }
  }, false);
  truckTexCache[colHex] = t; return t;
}
function buildTruck(t) {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  const boxM = new THREE.MeshStandardMaterial({ map: truckSideTex(t.box), roughness: 0.75 });
  const cabM = new THREE.MeshStandardMaterial({ color: t.cab, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x2d4a63, roughness: 0.05, metalness: 0.6 });
  // 運転席
  add(GEO.box, cabM, 0, 1.75, -1.15, 2.5, 2.3, 2.3);
  // 運転席の横の窓とドア
  for (const s of [-1, 1]) {
    add(GEO.box, glass, s * 1.255, 2.2, -0.95, 0.02, 0.8, 1.2);
    add(GEO.box, dark, s * 1.256, 1.35, -0.32, 0.02, 1.6, 0.04);
    add(GEO.box, dark, s * 1.256, 1.55, -1.2, 0.02, 0.06, 0.25);
    add(GEO.box, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), s * 1.256, 1.05, -1.2, 0.02, 0.35, 1.6).material.color.setHex(0x222222);
  }
  add(GEO.box, glass, 0, 2.25, -0.01, 2.2, 0.95, 0.05);
  add(GEO.box, dark, 0, 1.0, 0.01, 1.5, 0.6, 0.05);
  add(GEO.box, dark, 0, 0.5, 0.05, 2.6, 0.28, 0.12);
  const plate = new THREE.MeshStandardMaterial({ map: canvasTex(128, 32, (gg, w, h) => { gg.fillStyle = '#f4f4f4'; gg.fillRect(0, 0, w, h); gg.fillStyle = '#1f3f9f'; gg.fillRect(0, 0, 14, h); gg.fillStyle = '#111'; gg.font = `800 22px ${FONT}`; gg.textAlign = 'center'; gg.textBaseline = 'middle'; gg.fillText(t.plate, 70, 17); }, false) });
  add(GEO.box, plate, 0, 0.55, 0.12, 0.52, 0.12, 0.02);
  const lightM = new THREE.MeshStandardMaterial({ color: 0xfff6b0, emissive: 0xfff0a0, emissiveIntensity: 0.6 });
  for (const s of [-1, 1]) { add(GEO.cyl, lightM, s * 0.95, 1.0, 0.02, 0.16, 0.05, 0.16).rotation.x = Math.PI / 2; add(GEO.box, dark, s * 1.42, 2.3, -0.3, 0.08, 0.45, 0.16); }
  t.beacon = new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xff9000, emissiveIntensity: 1 });
  add(GEO.sph, t.beacon, 0, 3.0, -0.8, 0.18, 0.13, 0.18);
  // 荷台（金属の箱）
  add(GEO.box, boxM, 0, 0.95, -5.7, 2.6, 0.2, 6.9);
  add(GEO.box, boxM, -1.25, 1.8, -5.7, 0.1, 1.7, 6.9); add(GEO.box, boxM, 1.25, 1.8, -5.7, 0.1, 1.7, 6.9);
  add(GEO.box, boxM, 0, 1.8, -2.3, 2.6, 1.7, 0.1); add(GEO.box, boxM, 0, 1.8, -9.15, 2.6, 1.7, 0.1);
  for (let z = -3; z > -9; z -= 1.1) for (const s of [-1, 1]) add(GEO.box, boxM, s * 1.31, 1.8, z, 0.04, 1.7, 0.1);
  // 山盛りのトマト
  const mound = add(GEO.sph, TOMATO_MAT, 0, 2.55, -5.7, 1.15, 0.45, 3.2);
  for (let i = 0; i < 26; i++) add(GEO.sphLo, TOMATO_MAT, rand(-1, 1), 2.6 + rand(0, 0.3), -5.7 + rand(-2.8, 2.8), 0.12, 0.11, 0.12);
  // タイヤ
  t.wheels = [];
  for (const s of [-1, 1]) for (const z of [-0.8, -6.2, -7.6]) { const w = add(GEO.cyl, dark, s * 1.2, 0.5, z, 0.5, 0.3, 0.5); w.rotation.z = Math.PI / 2; t.wheels.push(w); }
  scene.add(g);
  return g;
}
// ================= 世界の初期化 =================
let SPECT = [];
let PLAYER_H = null;
function initWorldOnce() {
  genCity();
  SPECT = spectators.map((s) => Object.assign(makePerson(s.x, s.z), { spect: true, baseY: s.baseY, side: s.side, hose: s.hose, hoseT: s.hoseT, waterT: s.waterT }));
  PLAYER_H = buildHuman(PLAYER_LOOK);
  scene.add(PLAYER_H.root);
  PLAYER_H.root.visible = false;
}
function newWorld() {
  if (G) {
    for (const p of G.persons) if (p.h) scene.remove(p.h.root);
    for (const t of G.trucks) { if (t.g) scene.remove(t.g); for (const r of t.riders) if (r.h) scene.remove(r.h.root); }
  }
  G = {
    t: 0, elapsed: 0, timer: 0, hits: 0, received: 0, thrown: 0, fouls: 0, combo: 0, maxCombo: 0, comboT: 0,
    ammo: 0, crouch: 0, crouchGot: false, crouchHeap: null, holding: false, fireT: 0, throwAnim: 0, aim: { x: W / 2, y: H * 0.42 }, stun: 0, truckHits: 0, picked: 0, dist: 0,
    vel: { x: 0, z: 0 }, runPhase: 0, noAmmoT: 0,
    persons: [], projs: [], heaps: [], fx: [], drops: [], floats: [], particles: [], heapDirty: true,
    trucks: [], truckPlan: [9, 20, 31, 42, 52], level: 0.1, msgs: [], shake: 0, flash: 0, hurt: 0, lastCount: -1,
  };
  cam.x = 0; cam.z = 0; cam.eye = 1.6; pl.yaw = 0; camDir.s = 0; camDir.c = 1;
  pl.x = 0; pl.z = 4;
  G.me = { kind: 'me', x: 0, z: 4, stain: 0, blots: [] };
  PLAYER_H.blots.clear(); for (const b of ACTIVE_BLOTS) b.dead = true; ACTIVE_BLOTS.length = 0;
  for (let i = 0; i < (COARSE ? 95 : 125); i++) G.persons.push(makePerson(rand(-WALK + 0.3, WALK - 0.3), rand(4.5, LEN - 4)));
  for (let i = 0; i < 30; i++) {
    let x, z; do { x = rand(-PX + 1.5, PX - 1.5); z = rand(PZ0 + 1.5, PZ1 - 2); } while (Math.hypot(x, z - FOUNTAIN.z) < 3.4);
    G.persons.push(makePerson(x, z));
  }
  for (let i = 0; i < 5; i++) addHeap(rand(-11, 11), rand(PZ0 + 3, PZ1 - 4), irand(6, 10));
  for (let i = 0; i < 300; i++) addDecal(rand(-WALK, WALK), rand(-5, LEN), rand(0.2, 0.6));
  for (let i = 0; i < 7; i++) addHeap(rand(-3.2, 3.2), rand(6, 34), irand(4, 9));
}
function addMsg(t, color = '#fff', life = 1.8, big = false) {
  G.msgs = G.msgs.filter((m) => m.t !== t);
  G.msgs.unshift({ t, color, life, max: life, big });
  if (G.msgs.length > 4) G.msgs.pop();
}
function addFloat(x, y, t, color) { G.floats.push({ x, y, t, color, life: 1 }); }
// ---- 光る飛沫（3D）：はじける閃光・光る粒・周りを照らす一瞬の光 ----
const glowTex = canvasTex(64, 64, (g, w, h) => {
  const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.85)'); r.addColorStop(0.6, 'rgba(255,255,255,0.25)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
}, false);
const SPLASH_COLS = [0xff3a18, 0xff5226, 0xff6a30, 0xe82a14, 0xffa060, 0xffd8a8];
const DROPS = [], FLASHES = [], LIGHTS = [];
for (let i = 0; i < 260; i++) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff4020, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  sp.visible = false; scene.add(sp); DROPS.push({ sp, v: new V3(), life: 0, max: 1, size: 0.1 });
}
for (let i = 0; i < 14; i++) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffb070, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  sp.visible = false; scene.add(sp); FLASHES.push({ sp, life: 0, max: 0.3, size: 1 });
}
for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xff6a30, 0, 9, 2); scene.add(l); LIGHTS.push({ l, life: 0, power: 0 }); }
let dropI = 0, flashI = 0, lightI = 0;
function splashFX(x, y, z, power = 1, withLight = true) {
  const base = M(x, y, z, new V3());
  const f = FLASHES[flashI = (flashI + 1) % FLASHES.length];
  f.life = f.max = 0.3; f.size = 1.8 * power; f.sp.visible = true; f.sp.position.copy(base); f.sp.material.opacity = 1;
  const n = Math.round(42 * power);
  for (let i = 0; i < n; i++) {
    const d = DROPS[dropI = (dropI + 1) % DROPS.length];
    const a = rand(0, TAU), up = rand(0.15, 1), sp = rand(2.2, 6.5) * Math.sqrt(power);
    d.v.set(Math.cos(a) * sp * (1 - up * 0.5), up * sp * 0.9 + 1, Math.sin(a) * sp * (1 - up * 0.5));
    d.life = d.max = rand(0.45, 0.85); d.size = rand(0.08, 0.24) * (0.6 + power * 0.5);
    d.sp.position.copy(base); d.sp.visible = true;
    d.sp.material.color.setHex(choice(SPLASH_COLS));
  }
  if (withLight) {
    const L = LIGHTS[lightI = (lightI + 1) % LIGHTS.length];
    L.l.position.copy(base).add(_v3.set(0, 0.3, 0)); L.life = 0.3; L.power = 22 * power; L.l.color.setHex(0xff6a30);
  }
}
function updateSplashFX(dt) {
  for (const f of FLASHES) {
    if (f.life <= 0) continue;
    f.life -= dt;
    const k = 1 - Math.max(0, f.life) / f.max;
    f.sp.scale.setScalar(f.size * (0.5 + k * 1.4)); f.sp.material.opacity = Math.max(0, 1 - k);
    if (f.life <= 0) f.sp.visible = false;
  }
  for (const d of DROPS) {
    if (d.life <= 0) continue;
    d.life -= dt;
    d.v.y -= 9.8 * dt;
    d.sp.position.addScaledVector(d.v, dt);
    const k = Math.max(0, d.life / d.max);
    d.sp.scale.setScalar(d.size * (0.5 + 0.5 * k)); d.sp.material.opacity = Math.min(1, k * 1.6);
    if (d.life <= 0) d.sp.visible = false;
  }
  for (const L of LIGHTS) {
    if (L.life <= 0) { L.l.intensity = 0; continue; }
    L.life -= dt;
    L.l.intensity = L.power * Math.max(0, L.life / 0.3) ** 1.5;
  }
}
// ---- 花火（自分のトマトが命中したとき、その人の頭上に上がる） ----
const FW_COLS = [0xff2020, 0xffcc00, 0xffffff, 0x22e05a, 0x2a8cff, 0xff4fc0, 0xff8a00, 0xb05cff];
const SPARKS = [];
for (let i = 0; i < 700; i++) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, depthWrite: false, fog: false }));
  sp.visible = false; scene.add(sp); SPARKS.push({ sp, v: new V3(), life: 0, max: 1, size: 0.1, tw: 0 });
}
let sparkI = 0;
const ROCKETS = [];
function spark(pos, vel, color, life, size, tw = 0) {
  const s = SPARKS[sparkI = (sparkI + 1) % SPARKS.length];
  s.sp.position.copy(pos); s.v.copy(vel); s.life = s.max = life; s.size = size; s.tw = tw;
  s.sp.material.color.setHex(color); s.sp.visible = true;
}
function launchFirework(x, y, z) {
  ROCKETS.push({ pos: M(x, y, z, new V3()), vel: new V3(rand(-0.4, 0.4), 6.2, rand(-0.4, 0.4)), t: 0, fuse: 0.42, cols: [choice(FW_COLS), choice(FW_COLS), choice(FW_COLS)] });
  sfx.fwLaunch(0.8);
}
function burstFirework(r) {
  // 外側の大きな輪（2色）＋内側の輪＋中心のきらめき
  for (let i = 0; i < 110; i++) {
    const u = rand(-1, 1), a = rand(0, TAU), k = Math.sqrt(1 - u * u);
    const sp = rand(5.5, 7.2);
    spark(r.pos, _v1.set(k * Math.cos(a) * sp, u * sp, k * Math.sin(a) * sp), i % 2 ? r.cols[0] : r.cols[1], rand(1.1, 1.6), rand(0.26, 0.38), 1);
  }
  for (let i = 0; i < 50; i++) {
    const u = rand(-1, 1), a = rand(0, TAU), k = Math.sqrt(1 - u * u);
    const sp = rand(2.6, 3.4);
    spark(r.pos, _v1.set(k * Math.cos(a) * sp, u * sp, k * Math.sin(a) * sp), r.cols[2], rand(0.8, 1.1), rand(0.22, 0.3), 1);
  }
  for (let i = 0; i < 24; i++) spark(r.pos, _v1.set(rand(-1.5, 1.5), rand(-1.5, 1.5), rand(-1.5, 1.5)), 0xffffff, rand(0.25, 0.45), 0.5, 0);
  const f = FLASHES[flashI = (flashI + 1) % FLASHES.length];
  f.life = f.max = 0.4; f.size = 5; f.sp.visible = true; f.sp.position.copy(r.pos); f.sp.material.color.setHex(r.cols[0]);
  const L = LIGHTS[lightI = (lightI + 1) % LIGHTS.length];
  L.l.position.copy(r.pos); L.life = 0.3; L.power = 35; L.l.color.setHex(r.cols[0]);
  const d = r.pos.distanceTo(camera.position);
  sfx.fwBang(clamp(1.4 - d / 40, 0.35, 1));
}
function updateFireworks(dt) {
  for (const r of ROCKETS) {
    r.t += dt;
    r.vel.y -= 4 * dt;
    r.pos.addScaledVector(r.vel, dt);
    spark(r.pos, _v1.set(rand(-0.3, 0.3), rand(-1, -0.3), rand(-0.3, 0.3)), 0xffb050, 0.4, 0.2);
    if (r.t >= r.fuse) { burstFirework(r); r.done = true; }
  }
  for (let i = ROCKETS.length - 1; i >= 0; i--) if (ROCKETS[i].done) ROCKETS.splice(i, 1);
  for (const s of SPARKS) {
    if (s.life <= 0) continue;
    s.life -= dt;
    s.v.multiplyScalar(1 - 1.6 * dt); s.v.y -= 2.4 * dt;
    s.sp.position.addScaledVector(s.v, dt);
    const k = Math.max(0, s.life / s.max);
    let o = Math.min(1, k * 1.8);
    if (s.tw && k < 0.45) o *= 0.4 + 0.6 * (Math.sin(s.life * 60) > 0 ? 1 : 0);   // 消える前にきらめく
    s.sp.material.opacity = o; s.sp.scale.setScalar(s.size * (0.6 + 0.4 * k));
    if (s.life <= 0) s.sp.visible = false;
  }
}
function burst(x, y, n, size, colors, spread = 1, grav = 600) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), sp = rand(60, 260) * spread;
    G.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80 * spread, g: grav, life: rand(0.4, 0.8), r: rand(0.3, 1) * size, c: choice(colors) });
  }
  if (G.particles.length > 600) G.particles.splice(0, G.particles.length - 600);
}

// ================= 3D表示の更新 =================
const PP = new V3();
function personPose(p, h) {
  const cheer = p.spect ? p.cheer : phase === 'cease' || phase === 'result';
  let kind = 'stand', t = p.bob, amt = 1, sub = 0;
  if (p.crouchT > 0) kind = 'crouch';
  else if (cheer) kind = 'cheer';
  else if (p.throwAnim > 0) { kind = 'throw'; sub = clamp(1 - p.throwAnim / THROW_T, 0, 1); }
  else if (p.moving) { kind = 'run'; t = p.bob * 1.3; amt = 0.7; }
  poseHuman(h, kind, t, amt, sub);
  if (p.hitT > 0) { h.spine.rotation.x -= Math.sin(p.hitT * 12) * 0.25; }
  h.arms[0].tomato.visible = (kind === 'throw' && sub < RELEASE) || (kind === 'crouch' && p.crouchT < 0.2);
  h.arms[1].tomato.visible = false;
}
function syncPerson(p, baseY, show, full = true) {
  if (!show || !full) { if (p.h) p.h.root.visible = false; if (show) midAdd(p, baseY); return; }
  if (!p.h) { p.h = buildHuman(p.look); scene.add(p.h.root); }
  const h = p.h;
  h.root.visible = true;
  M(p.x, baseY, p.z, h.root.position);
  h.root.scale.setScalar(p.hgt);
  const dx = PP.x - h.root.position.x, dz = PP.z - h.root.position.z;
  h.root.rotation.y = p.spect ? (p.side < 0 ? Math.PI / 2 : -Math.PI / 2) + Math.sin(p.bob * 0.2) * 0.3 : Math.atan2(dx, dz);
  personPose(p, h);
  if (h.baseShirt && Math.abs(p.stain - p.lastStain) > 0.02) {
    p.lastStain = p.stain;
    setShirtColor(h, tcol(mixArr(h.baseShirt, STAIN, Math.min(0.85, p.stain * 0.9))));
  }
}
function syncScene() {
  M(pl.x, 0, pl.z, PP);
  const inGame = phase !== 'title' && phase !== 'rules' && phase !== 'result';
  // プレイヤー
  const H_ = PLAYER_H;
  H_.root.visible = inGame;
  if (inGame) {
    H_.root.position.copy(PP);
    H_.root.rotation.y = Math.atan2(curveD(pl.z), -1) - pl.yaw + (G.vel.x * Math.cos(pl.yaw) - G.vel.z * Math.sin(pl.yaw)) * -0.04;
    const speed = Math.hypot(G.vel.x, G.vel.z), run = Math.min(1, speed / 4);
    if (G.crouch > 0) poseHuman(H_, 'crouch', G.t);
    else if (G.throwAnim > 0) poseHuman(H_, 'throw', G.t, 1, clamp(1 - G.throwAnim / THROW_T, 0, 1));
    else if (run > 0.15) poseHuman(H_, 'run', G.runPhase, run);
    else poseHuman(H_, phase === 'cease' ? 'cheer' : 'stand', G.t);
    if (G.stun > 0) H_.spine.rotation.z = Math.sin(G.t * 9) * 0.2;
    H_.arms[0].tomato.visible = G.ammo > 0 || (G.throwAnim > 0 && 1 - G.throwAnim / THROW_T < RELEASE);
    H_.arms[1].tomato.visible = G.ammo >= 2 || (G.ammo >= 1 && G.throwAnim > 0 && 1 - G.throwAnim / THROW_T < RELEASE && G.ammoBefore >= 2);
    if (Math.abs(G.me.stain - (G.me.lastStain || -1)) > 0.02) { G.me.lastStain = G.me.stain; setShirtColor(H_, tcol(mixArr(PLAYER_LOOK.shirt, STAIN, Math.min(0.85, G.me.stain)))); }
  }
  // 群衆
  midBegin();
  for (const p of G.persons) { const r = viewRel(p.x, p.z); syncPerson(p, 0, r > 1.0 && r < 75, r < 24); }
  for (const p of SPECT) { const r = viewRel(p.x, p.z); syncPerson(p, p.baseY, r > -1 && r < 60, r < 30); }
  midEnd();
  syncFillers();
  // トラック
  for (const t of G.trucks) {
    if (!t.g) t.g = buildTruck(t);
    M(t.x, 0, t.z, t.g.position);
    t.g.rotation.y = Math.atan2(-curveD(t.z), 1);
    t.g.rotation.x = Math.atan(elevD(t.z)) * -1;
    for (const w of t.wheels) w.rotation.x -= t.speed * 0.016 / 0.5;
    t.beacon.emissiveIntensity = Math.floor(G.t * 5) % 2 ? 0.1 : 1.6;
    for (const r of t.riders) syncPerson(r, 2.65, true);
  }
  // 飛んでいるトマト
  let k = 0;
  for (const pr of G.projs) {
    if (k >= PROJ_POOL.length) break;
    const m = PROJ_POOL[k++];
    m.visible = true; M(pr.x, pr.y, pr.z, m.position);
    m.rotation.set(pr.spin, pr.spin * 0.7, 0);
    m.scale.set(0.075, 0.065, 0.08);
  }
  for (; k < PROJ_POOL.length; k++) PROJ_POOL[k].visible = false;
  if (G.heapDirty) rebuildHeaps();
  // 通りが赤く染まっていく
  if (STREET_MAT) { const lv = G.level; STREET_MAT.color.setRGB(1, 1 - 0.3 * lv, 1 - 0.34 * lv); }
  // 太陽と影の範囲をプレイヤーに追従
  sun.position.copy(PP).addScaledVector(SUN_DIR, 70);
  sun.target.position.copy(PP).add(_v2.set(0, 0, -10));
  placeCamera();
}

// ================= 描画 =================
function draw() {
  syncScene();
  renderer.render(scene, camera);
  ctx.setTransform(viewScale, 0, 0, viewScale, 0, 0);
  ctx.clearRect(0, 0, W, H);
  drawTrails();
  for (const p of G.particles) circle(p.x, p.y, p.r, p.c);
  if (phase === 'title' || phase === 'rules' || phase === 'result') return;
  drawHitFx();
  const fullW = W;
  ctx.save(); ctx.translate(SAFE_L, 0); W = fullW - SAFE_L - SAFE_R;
  drawHUD();
  W = fullW; ctx.restore();
  if (G.flash > 0) { ctx.fillStyle = `rgba(255,250,230,${G.flash * 0.8})`; ctx.fillRect(0, 0, W, H); }
}
// 自分のトマトの光る軌跡（画面上に太く描く）
const _tp = new V3();
function drawTrails() {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const tr of TRAILS) {
    const a = Math.max(0, tr.life / 0.8);
    if (a <= 0 || tr.pts.length < 2) continue;
    const sp = [];
    for (const v of tr.pts) {
      _tp.copy(v).project(camera);
      if (_tp.z > 1) continue;
      sp.push([(_tp.x + 1) / 2 * W, (1 - _tp.y) / 2 * H]);
    }
    const n = sp.length;
    for (const [w, c] of [[16, '255,80,30'], [7, '255,150,90'], [2.5, '255,245,225']]) {
      for (let i = 1; i < n; i++) {
        const k = i / (n - 1);
        ctx.strokeStyle = `rgba(${c},${(w > 10 ? 0.22 : w > 5 ? 0.5 : 0.95) * a * (0.25 + 0.75 * k)})`;
        ctx.lineWidth = w * (0.4 + 0.6 * k);
        ctx.beginPath(); ctx.moveTo(sp[i - 1][0], sp[i - 1][1]); ctx.lineTo(sp[i][0], sp[i][1]); ctx.stroke();
      }
    }
  }
}
function drawHeapMarks() {
  if (!inPlay() || G.ammo >= MAX_AMMO) return;
  for (const h of G.heaps) {
    const rel = h.z - pl.z;
    if (rel < -2 || rel > 32) continue;
    const S = toScreen(h.x, 0.9 + Math.sin(G.t * 5 + h.bob) * 0.08, h.z);
    if (!S) continue;
    const s = clamp(S.s * 0.16, 5, 18), x = S.x - SAFE_L;
    ctx.fillStyle = 'rgba(255,225,77,0.92)';
    ctx.beginPath(); ctx.moveTo(x - s, S.y - s); ctx.lineTo(x + s, S.y - s); ctx.lineTo(x, S.y); ctx.fill();
  }
}
function circle(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, Math.max(0.4, r), 0, TAU); ctx.fillStyle = fill; ctx.fill(); }
function ellipse(x, y, rx, ry, fill, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.3, rx), Math.max(0.3, ry), rot, 0, TAU); ctx.fillStyle = fill; ctx.fill(); }
function rrect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)));
  else ctx.rect(x, y, w, h);
}
function limb(ax, ay, bx, by, w, c) { ctx.strokeStyle = c; ctx.lineWidth = Math.max(0.6, w); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
function text(str, x, y, size, color, align = 'center', stroke = 'rgba(0,0,0,.6)', maxW) {
  ctx.font = `800 ${size}px ${HUD_FONT}`;
  if (maxW) { const w = ctx.measureText(str).width; if (w > maxW) { size = Math.max(9, size * maxW / w); ctx.font = `800 ${size}px ${HUD_FONT}`; } }
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  // アラビア文字を含む文だけ右から左に（¡Se acabó! などの記号の位置が崩れないように）
  ctx.direction = /[\u0590-\u08ff]/.test(str) ? 'rtl' : 'ltr';
  if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size / 6); ctx.strokeStyle = stroke; ctx.strokeText(str, x, y); }
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}


// ================= サウンド =================
const A = { ctx: null, master: null, music: null, muted: false, noise: null, crowd: null, song: { on: false, next: 0, step: 0 } };
function initAudio() {
  if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
  try { A.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  A.master = A.ctx.createGain(); A.master.gain.value = A.muted ? 0 : 0.7; A.master.connect(A.ctx.destination);
  A.music = A.ctx.createGain(); A.music.gain.value = 0.5; A.music.connect(A.master);
  const buf = A.noise = makeNoiseBuffer();
  // iOS のロック解除用に無音を一度鳴らす
  try { const sb = A.ctx.createBufferSource(); sb.buffer = A.ctx.createBuffer(1, 1, 22050); sb.connect(A.ctx.destination); sb.start(); } catch (e) { /* noop */ }
  const src = A.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const f = A.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 750; f.Q.value = 0.6;
  A.crowd = A.ctx.createGain(); A.crowd.gain.value = 0;
  src.connect(f).connect(A.crowd).connect(A.master); src.start();
}
const SR = 44100;
let NOISE_BUF = null;
function makeNoiseBuffer() {
  if (NOISE_BUF) return NOISE_BUF;
  const len = SR * 2;
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const buf = new OAC(1, 1, SR).createBuffer(1, len, SR);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return (NOISE_BUF = buf);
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
// フィルターの周波数を動かすノイズ（風切り音）
function noiseSweep(dur, f0, f1, vol, q = 1.2, when = 0, type = 'bandpass') {
  if (!A.ctx) return;
  const t = A.ctx.currentTime + Math.max(0, when);
  const src = A.ctx.createBufferSource(); src.buffer = A.noise;
  const f = A.ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = A.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(A.master); src.start(t, rand(0, 1.5)); src.stop(t + dur + 0.05);
}
// 当たったときの音の芯：ドン（低音）＋ベチャッ（湿った音）＋シャーッ（飛び散り）＋雫のパラパラ
function splatCore(v) {
  tone(95, 0.2, 0.9 * v, 'sine', 36);
  noiseHit(0.28, 1500, 0.95 * v, 'lowpass', 0.8);
  noiseHit(0.12, 600, 0.6 * v, 'lowpass', 2, 0.01);
  noiseSweep(0.38, 4600, 650, 0.5 * v, 1.2, 0.01, 'bandpass');
  for (let i = 0; i < 7; i++) noiseHit(0.035, rand(2500, 6500), 0.2 * v * rand(0.5, 1), 'bandpass', 3, 0.06 + rand(0, 0.35));
}
const SYNTH = {
  fwLaunch() { tone(520, 0.55, 0.09, 'sine', 2400); noiseSweep(0.55, 1200, 6000, 0.09, 6); },
  fwBang() {
    tone(68, 0.7, 0.85, 'sine', 28);
    noiseHit(1.0, 900, 0.9, 'lowpass', 0.7);
    noiseHit(0.25, 3000, 0.35, 'bandpass', 0.8);
    for (let i = 0; i < 18; i++) noiseHit(0.03, rand(3000, 7500), rand(0.08, 0.2), 'bandpass', 4, 0.25 + rand(0, 0.9));
  },
  windup() { noiseSweep(0.3, 500, 1400, 0.12, 0.9); noiseHit(0.08, 300, 0.08, 'lowpass', 1, 0.12); },
  splat(v = 0.6) { splatCore(v); },
  hit() {
    // 自分のトマトが命中：派手なベチャッ＋きらっ
    splatCore(1);
    tone(1568, 0.25, 0.08, 'triangle', null, 0.03); tone(2093, 0.32, 0.07, 'triangle', null, 0.08); tone(2637, 0.35, 0.05, 'triangle', null, 0.13);
  },
  throw() {
    // 腕を振り抜く「ビュンッ」
    noiseSweep(0.32, 380, 3200, 0.55, 1.6);
    noiseSweep(0.22, 900, 5200, 0.22, 3, 0.04, 'bandpass');
    tone(150, 0.12, 0.3, 'sine', 70);
    // マトリックス風の余韻（低く沈む残響）
    tone(820, 0.6, 0.06, 'sine', 180, 0.05);
    noiseSweep(0.5, 2400, 600, 0.12, 4, 0.12);
  },
  whiz() { noiseHit(0.22, 3200, 0.08, 'bandpass', 4); },
  hitme() {
    // 自分に命中：重い衝撃＋ベチャッ
    splatCore(1.15);
    tone(62, 0.4, 0.7, 'sine', 30);
    noiseSweep(0.3, 300, 2200, 0.3, 1, 0, 'bandpass');
  },
  cannon() { tone(80, 1.2, 1.0, 'sine', 25); noiseHit(1.4, 500, 1.0, 'lowpass', 0.5); noiseHit(0.15, 4000, 0.4, 'highpass'); },
  horn() { for (const w of [0, 0.45]) { tone(311, 0.35, 0.1, 'sawtooth', null, w); tone(392, 0.35, 0.1, 'sawtooth', null, w); } },
  foul() { tone(2600, 0.12, 0.12, 'square'); tone(2600, 0.3, 0.12, 'square', null, 0.16); },
  pick() {
    // コインのような「チャリーン」：短い音のあとに高い音が伸びる
    tone(988, 0.09, 0.22, 'square');
    tone(988, 0.09, 0.12, 'triangle');
    tone(1319, 0.42, 0.2, 'square', null, 0.075);
    tone(1319, 0.5, 0.14, 'triangle', null, 0.075);
    tone(2637, 0.3, 0.03, 'sine', null, 0.08);
  },
  step() { noiseHit(0.06, 500, 0.07); },
  beep() { tone(880, 0.15, 0.15, 'square'); },
  bump() { tone(60, 0.5, 0.8, 'sine', 30); noiseHit(0.4, 300, 0.7); },
};

// ---- 効果音とBGMはゲーム開始前に音声データにしておく（スマホで途切れないように） ----
const SND = {};
const SFX_LIST = { fwLaunch: 0.6, fwBang: 1.4, windup: 0.45, pick: 0.65, throw: 0.75, splat: 0.55, hit: 0.6, whiz: 0.3, hitme: 0.7, cannon: 1.6, horn: 0.9, foul: 0.5, step: 0.1, beep: 0.2, bump: 0.6 };
let soundReady = false;
async function renderOffline(dur, fn, musicBus = false) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const off = new OAC(1, Math.ceil(SR * dur), SR);
  const save = { ctx: A.ctx, master: A.master, music: A.music, noise: A.noise };
  A.ctx = off; A.master = off.destination; A.music = off.destination; A.noise = makeNoiseBuffer();
  try { fn(); } finally { A.ctx = save.ctx; A.master = save.master; A.music = save.music; A.noise = save.noise; }
  return off.startRendering();
}
const SONG_STEPS = 128;
async function preloadSounds(onProgress) {
  const names = Object.keys(SFX_LIST);
  let done = 0;
  const total = names.length;
  for (const n of names) {
    SND[n] = await renderOffline(SFX_LIST[n], () => SYNTH[n]());
    onProgress(++done / total);
  }
  onProgress(1);
  soundReady = true;
  // BGM は裏で作っておき、できたら（必要なら）すぐ流す
  renderOffline(SONG_STEPS * EIGHTH + 1.2, () => { for (let i = 0; i < SONG_STEPS; i++) playStep(i, i * EIGHTH + 0.02); }, true)
    .then((buf) => { SND.song = buf; if (A.song.wanted) musicOn(true); }, (e) => console.warn('music render failed', e));
}
function playBuf(name, vol = 1, out = null, when = 0, rate = 1) {
  if (!A.ctx || !SND[name]) return null;
  const src = A.ctx.createBufferSource(); src.buffer = SND[name];
  src.playbackRate.value = rate;
  const g = A.ctx.createGain(); g.gain.value = vol;
  src.connect(g).connect(out || A.master); src.start(A.ctx.currentTime + when);
  return src;
}
const sfx = {};
for (const n of Object.keys(SFX_LIST)) sfx[n] = (v = 1, when = 0, rate = 1) => playBuf(n, v, null, when, rate);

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
  const when = t - A.ctx.currentTime;   // 事前レンダリング時は currentTime=0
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
function updateMusic() { /* BGM は事前レンダリングした音声をループ再生 */ }
function musicOn(restart = true) {
  A.song.wanted = true;
  if (!A.ctx || !SND.song) return;
  if (A.song.src && !restart) return;
  musicOff();
  const src = A.ctx.createBufferSource(); src.buffer = SND.song;
  src.loop = true; src.loopStart = 0.02; src.loopEnd = 0.02 + SONG_STEPS * EIGHTH;
  src.connect(A.music); src.start();
  A.song.src = src; A.song.on = true;
}
function musicOff() { A.song.wanted = false; if (A.song.src) { try { A.song.src.stop(); } catch (e) { /* noop */ } A.song.src = null; } A.song.on = false; }

// ================= フェーズ遷移 =================
const $ = (id) => document.getElementById(id);
const screens = ['title', 'rules', 'result', 'pause', 'extend'];
function showScreen(id) { screens.forEach((s) => $(s).classList.toggle('hidden', s !== id)); fitScreen(); }
// 文の長い言語でもカードが画面に収まるように少し縮める（縮めすぎる場合はスクロール）
function fitScreen() {
  for (const s of screens) {
    const el = $(s); if (!el || el.classList.contains('hidden')) continue;
    const card = el.querySelector('.card'); if (!card) continue;
    card.style.zoom = '';
    const cs = getComputedStyle(el);
    const avail = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const h = card.offsetHeight;
    if (h > avail) card.style.zoom = String(Math.max(0.7, avail / h));
  }
}
addEventListener('resize', () => fitScreen());
// Android アプリ（Capacitor）で動いているか。Web 版では Capacitor がないので何もしない
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const plugin = (name) => (NATIVE && window.Capacitor.Plugins ? window.Capacitor.Plugins[name] : null);
const Ads = window.Ads;
const isTouch = NATIVE || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const score = () => G.hits + G.received;

function startRules() { initAudio(); phase = 'rules'; showScreen('rules'); musicOn(false); Ads.setBanner(true); }
// トップ画面へ戻る
function goTop() {
  setPaused(false);
  newWorld();
  phase = 'title'; cam.z = 2; cam.eye = 2.2; pl.yaw = 0; camDir.s = 0; camDir.c = 1;
  showScreen('title');
  $('touch').classList.add('hidden'); $('pauseBtn').classList.add('hidden');
  setCrowd(0.03); musicOn(false);
  Ads.setBanner(true);
}
// ---- ポーズ（⏸ボタン・戻るボタン・別アプリに切り替えたとき） ----
let PAUSED = false;
function setPaused(on) {
  if (on && !(inPlay() || phase === 'countdown')) return;
  if (PAUSED === on) return;
  PAUSED = on;
  if (G) G.holding = false;
  if (on) { showScreen('pause'); $('touch').classList.add('hidden'); $('pauseBtn').classList.add('hidden'); Ads.setBanner(true); if (A.ctx) A.ctx.suspend(); }
  else if (G) { showScreen(null); $('touch').classList.toggle('hidden', !isTouch); $('pauseBtn').classList.remove('hidden'); Ads.setBanner(false); if (A.ctx) A.ctx.resume(); last = performance.now(); }
}
window.Sfx = { suspend: () => { if (A.ctx) A.ctx.suspend(); }, resume: () => { if (A.ctx && !PAUSED) A.ctx.resume(); } };
// ---- 時間切れのあと、広告を見て15秒延長（1ゲーム1回。見るかどうかは遊ぶ人が選ぶ） ----
const EXT_SEC = 15, EXT_WAIT = 6;
let extTimer = null, extBusy = false;
const canExtend = () => !G.extended && Ads.rewardAvailable;
function showExtend() {
  phase = 'extend'; extBusy = false;
  $('btnExtWatch').disabled = false; $('btnExtWatch').textContent = tr('btn.extWatch'); $('extNote').textContent = '';
  $('touch').classList.add('hidden'); $('pauseBtn').classList.add('hidden');
  showScreen('extend');
  const bar = $('extBar'); bar.style.transition = 'none'; bar.style.width = '100%';
  requestAnimationFrame(() => { bar.style.transition = `width ${EXT_WAIT}s linear`; bar.style.width = '0%'; });
  clearTimeout(extTimer);
  extTimer = setTimeout(() => { if (phase === 'extend' && !extBusy) showResult(); }, EXT_WAIT * 1000);
}
async function watchExtend() {
  if (phase !== 'extend' || extBusy) return;
  extBusy = true; clearTimeout(extTimer);
  $('btnExtWatch').disabled = true; $('btnExtWatch').textContent = tr('ext.loading');
  const r = await Ads.showRewarded();
  if (phase !== 'extend') return;
  if (r === 'unavailable') { $('extNote').textContent = tr('ext.fail'); setTimeout(() => { if (phase === 'extend') showResult(); }, 2000); return; }
  if (r !== 'rewarded') { showResult(); return; }
  // 最後まで見たときだけ延長
  G.extended = (G.extended || 0) + 1;
  G.elapsed = BATTLE_DUR - EXT_SEC;
  phase = 'battle';
  showScreen(null);
  $('touch').classList.toggle('hidden', !isTouch); $('pauseBtn').classList.remove('hidden');
  Ads.setBanner(false);
  addMsg(tr('msg.extended'), '#ffe14d', 2.4, true);
  musicOn(true); setCrowd(0.09);
}
function startCountdown() {
  initAudio();
  newWorld();
  phase = 'countdown'; G.timer = 0;
  showScreen(null);
  $('touch').classList.toggle('hidden', !isTouch);
  $('pauseBtn').classList.remove('hidden');
  Ads.setBanner(false);
  stick.x = stick.y = stick.mag = 0; G.aim = { x: W / 2, y: H * 0.42 };
  setCrowd(0.05); musicOff();
  spawnTruck(62);
  pl.x = 2.4; pl.z = 4; followCam();
}
function startBattle() {
  phase = 'battle'; G.elapsed = 0; G.flash = 1; G.shake = 0.6;
  sfx.cannon();
  addMsg(tr('msg.start'), '#ffe14d', 2.4, true);
  musicOn(true); setCrowd(0.09);
}
function startCease() {
  phase = 'cease'; G.timer = 0; G.flash = 1; G.shake = 0.6; G.holding = false;
  sfx.cannon();
  G.msgs = []; G.floats = [];
  musicOff(); setCrowd(0.12);
}
function showResult() {
  phase = 'result';
  clearTimeout(extTimer);
  G.holding = false;
  $('touch').classList.add('hidden'); $('pauseBtn').classList.add('hidden');
  Ads.setBanner(true);
  setCrowd(0.03); musicOn(true);
  const sc = score();
  $('rHits').textContent = G.hits;
  $('rRecv').textContent = G.received;
  $('rTotal').textContent = sc;
  $('rRank').textContent = tr('res.rank', { r: rankOf(G.hits, G.received) });
  const acc = G.thrown ? Math.round((G.hits / G.thrown) * 100) : 0;
  $('rDetail').textContent = tr('res.detail', { thrown: G.thrown, acc, picked: G.picked, dist: Math.round(G.dist), combo: G.maxCombo, fouls: G.fouls, truck: G.truckHits })
    + (G.extended ? tr('res.extended', { n: G.extended }) : '');
  let best = null;
  try { best = JSON.parse(localStorage.getItem('tomatina-best3') || 'null'); } catch (e) { /* noop */ }
  if (!best || sc > best.score) {
    best = { score: sc, hits: G.hits, received: G.received };
    try { localStorage.setItem('tomatina-best3', JSON.stringify(best)); } catch (e) { /* noop */ }
    $('rRank').textContent += tr('res.newbest');
  }
  updateBest(best);
  const tv = tr('trivia').slice().sort(() => Math.random() - 0.5).slice(0, 3);
  $('rTrivia').innerHTML = tv.map((t) => `<li>${t}</li>`).join('');
  showScreen('result');
}
function rankOf(h, r) {
  const s = h + r;
  const R = tr('rank');
  if (s < 10) return R[0];
  if (s >= 25 && h >= r * 2) return R[1];
  if (s >= 25 && r >= h * 2) return R[2];
  if (s < 25) return R[3];
  if (s < 40) return R[4];
  if (s < 60) return R[5];
  return R[6];
}
let LAST_BEST = null;
function updateBest(best) {
  LAST_BEST = best || LAST_BEST;
  if (LAST_BEST) $('best').textContent = tr('best', { s: LAST_BEST.score, h: LAST_BEST.hits, r: LAST_BEST.received });
}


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
  if (k === 'p' || k === 'escape') { if (PAUSED) setPaused(false); else setPaused(true); }
  if (k === 'enter') {
    if (phase === 'title' || phase === 'rules' || phase === 'result') afterAd(startCountdown)();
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
const TURN_SWIPE = 0.006;   // 横スワイプ 1px あたりの回転（ラジアン）
const TURN_SPEED = 2.4;     // キー・画面端での回転の速さ（ラジアン/秒）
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
    // 横のスワイプはプレイヤーごと向きを変える（nazka と同じ）。縦は照準の上下
    if (inPlay() && G.stun <= 0 && G.crouch <= 0) pl.yaw += (e.clientX - aimLast.x) * TURN_SWIPE;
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
// 全画面広告（アプリのみ）を出してから次へ進む：プレイ開始・トップへ戻る・再開・もう一度 のたびに毎回
let adBusy = false;
const afterAd = (fn) => async () => {
  if (adBusy) return;
  adBusy = true; initAudio(); goFullscreen();
  Ads.setBanner(false);
  await Ads.showInterstitial();
  adBusy = false;
  fn();
};
$('btnStart').addEventListener('click', afterAd(startCountdown));
$('btnHow').addEventListener('click', () => startRules());
$('btnGo').addEventListener('click', afterAd(startCountdown));
$('btnRulesTop').addEventListener('click', afterAd(goTop));
$('btnRetry').addEventListener('click', afterAd(startCountdown));
$('btnResTop').addEventListener('click', afterAd(goTop));
$('btnResume').addEventListener('click', afterAd(() => setPaused(false)));
$('btnPauseTop').addEventListener('click', afterAd(goTop));
$('pauseBtn').addEventListener('click', () => setPaused(true));
$('btnExtWatch').addEventListener('click', watchExtend);
$('btnExtSkip').addEventListener('click', () => { if (phase === 'extend' && !extBusy) showResult(); });
// アプリが裏に回ったら一時停止して音を止める
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { setPaused(true); window.Sfx.suspend(); }
  else window.Sfx.resume();
});
// Android の戻るボタン：プレイ中はポーズ、ポーズ中は再開、あそびかたはトップへ、トップと結果画面ではアプリを閉じる
if (plugin('App')) {
  plugin('App').addListener('backButton', () => {
    if (adBusy) return;
    if (phase === 'title' || phase === 'result') plugin('App').exitApp();
    else if (phase === 'rules') afterAd(goTop)();
    else if (phase === 'extend') { if (!extBusy) showResult(); }
    else if (PAUSED) afterAd(() => setPaused(false))();
    else setPaused(true);
  });
}
// どのビルドが入っているか分かるよう、アプリ版はトップ画面にバージョンを出す
if (window.APP_VERSION && window.APP_VERSION !== 'dev') $('buildInfo').textContent = window.APP_VERSION + ' ｜';
// EU など同意が必要な地域では、トップ画面から広告の同意内容を変更できるようにする
Ads.initDone.then(() => { if (Ads.privacyOptionsRequired) $('adPrivacy').classList.remove('hidden'); });
$('adPrivacyLink').addEventListener('click', (e) => { e.preventDefault(); Ads.showPrivacyOptions(); });
Ads.setBanner(true);   // トップ画面ではバナーを出す（アプリのみ。プレイ中は出さない）
// ---- 結果のシェア ----
const GAME_URL = 'https://techgymjp.github.io/spain/';   // シェアで紹介するページ（Web 版のゲーム）
const SHARE_TAG = '#techgym';   // 共有文に付けるハッシュタグ（X は hashtags パラメータで付けるので本文には入れない）
const shareText = (tag = true) => (tr('share', { h: G.hits, r: G.received, s: score(), rank: rankOf(G.hits, G.received), url: '' }).trim() + (G.extended ? tr('share.ext', { n: G.extended }) : '') + (tag ? ' ' + SHARE_TAG : ''));
const xIntent = () => `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText(false))}&url=${encodeURIComponent(GAME_URL)}&hashtags=LaTomatina,techgym`;
function openShare(url) { window.open(url, '_blank', 'noopener,noreferrer,width=600,height=560'); }
$('btnShareNative').addEventListener('click', async () => {
  const text = shareText();
  const nativeShare = plugin('Share');
  if (nativeShare) {
    try { await nativeShare.share({ title: tr('doc.title'), text, url: GAME_URL, dialogTitle: tr('share.h') }); } catch (e) { /* キャンセル */ }
  } else if (navigator.share) {
    try { await navigator.share({ title: tr('doc.title'), text, url: GAME_URL }); } catch (e) { /* キャンセル */ }
  } else openShare(xIntent());
});
$('shareX').addEventListener('click', () => openShare(xIntent()));
$('shareLine').addEventListener('click', () => openShare(`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(GAME_URL)}&text=${encodeURIComponent(shareText())}`));
$('shareFb').addEventListener('click', () => openShare(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(GAME_URL)}`));
$('btnShare').addEventListener('click', () => {
  const s = shareText() + ' ' + GAME_URL;
  const done = () => { $('btnShare').textContent = tr('btn.copied'); setTimeout(() => { $('btnShare').textContent = tr('btn.share'); }, 1500); };
  if (navigator.clipboard) navigator.clipboard.writeText(s).then(done, () => {});
});
function toggleMute() {
  A.muted = !A.muted;
  $('mute').textContent = A.muted ? '🔇' : '🔊';
  if (A.master) A.master.gain.value = A.muted ? 0 : 0.7;
}
$('mute').addEventListener('click', (e) => { e.stopPropagation(); initAudio(); toggleMute(); });

// ================= 投げる =================
const raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2(), _pa = new V3(), _pb = new V3(), _pr = new V3(), _ps = new V3();
function aimRay(sx, sy) { _ndc.set(sx / W * 2 - 1, -(sy / H * 2 - 1)); raycaster.setFromCamera(_ndc, camera); return raycaster.ray; }
function pickTarget(sx, sy) {
  const ray = aimRay(sx, sy);
  let best = null, bestT = 1e9;
  for (const p of G.persons) {
    const rel = viewRel(p.x, p.z);
    if (rel < 1.2 || rel > 60) continue;
    M(p.x, 0.1, p.z, _pa); M(p.x, 1.85 * p.hgt, p.z, _pb);
    const d2 = ray.distanceSqToSegment(_pa, _pb, _pr, _ps);
    if (d2 < 0.36 * 0.36) { const t = _pr.distanceTo(ray.origin); if (t < bestT) { bestT = t; best = p; } }
  }
  return best;
}
function rayWorld(sx, sy) {
  const ray = aimRay(sx, sy);
  for (let t = 0.5; t < 70; t += 0.35) {
    ray.at(t, _pr);
    const z = -_pr.z, x = _pr.x - curveX(z), y = _pr.y - elev(z);
    if (y <= 0) return { x: clamp(x, -STREET, STREET), y: 0, z, wall: 0 };
    if (z >= PZ1) return { x, y: 0, z: PZ1 - 0.3, wall: 0 };
    if (z <= 0.5) return { x, y: 0, z: 0.8, wall: 0 };
    const wx = z > LEN ? PX : STREET;
    if (Math.abs(x) >= wx) return { x: Math.sign(x) * wx, y, z, wall: Math.sign(x) };
  }
  ray.at(70, _pr);
  return { x: _pr.x - curveX(-_pr.z), y: 0, z: -_pr.z, wall: 0 };
}
// トマトは自動で潰してから投げる
function doThrow() {
  if (G.stun > 0) return;
  if (G.ammo <= 0) {
    if (G.noAmmoT <= 0) G.noAmmoT = 1.2;
    return;
  }
  if (G.throwAnim > 0) return;
  G.ammoBefore = G.ammo;
  G.ammo--; G.thrown++;
  G.throwAnim = THROW_T; G.releasePending = true;
  sfx.windup();
}
// 腕を振り下ろした瞬間にトマトが手から離れる
function releaseThrow() {
  G.releasePending = false;
  const foul = phase === 'cease';
  if (foul) { G.fouls++; sfx.foul(); addMsg(tr('msg.foulAfter'), '#ffd54a', 2); }
  const target = pickTarget(G.aim.x, G.aim.y);
  const tp = target ? { x: target.x, y: 1.3, z: target.z } : rayWorld(G.aim.x, G.aim.y);
  const S = Math.sin(pl.yaw), C = Math.cos(pl.yaw);
  const s = { x: pl.x + 0.22 * C + 0.35 * S, y: 2.05, z: pl.z - 0.22 * S + 0.35 * C };
  const dist = Math.hypot(tp.x - s.x, tp.z - s.z);
  G.projs.push({ kind: 'player', sx: s.x, sy: s.y, sz: s.z, tx: tp.x, ty: tp.y, tz: tp.z, x: s.x, y: s.y, z: s.z,
    t: 0, dur: 0.2 + dist * 0.017, arc: 0.3 + dist * 0.035, target, whole: false, wall: tp.wall, spin: rand(0, 6), foul });
  sfx.throw();
  G.slowT = 0.32;   // 一瞬だけスローモーション
}
function enemyThrow(fx, fy, fz) {
  const dist = Math.hypot(fx - pl.x, fz - pl.z);
  const dur = 0.65 + dist * 0.032;
  const lead = Math.random() < 0.55 ? rand(0.5, 1.0) : 0;
  const tx = clamp(pl.x + G.vel.x * dur * lead + rand(-0.55, 0.55), -limX(pl.z), limX(pl.z));
  const tz = pl.z + G.vel.z * dur * lead + rand(-0.5, 0.5);
  G.projs.push({ kind: 'enemy', sx: fx, sy: fy, sz: fz, tx, ty: 1.3, tz, x: fx, y: fy, z: fz,
    t: 0, dur, arc: 0.4 + dist * 0.04, spin: rand(0, 6), whole: false });
}
function ambientThrow(from) {
  const cands = G.persons.filter((p) => p !== from && Math.abs(p.z - from.z) < 14 && viewRel(p.x, p.z) > 0.8);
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
  const rel = viewRel(per.x, per.z);
  const sp = toScreenSafe(per.x, 1.35 * per.hgt, per.z);
  if (per.h) addBlot(per.h);
  if (rel > 0.5 && rel < 60) splashFX(per.x, 1.35 * per.hgt, per.z, pr.kind === 'player' ? 1.25 : 0.45, pr.kind === 'player');
  addDecal(per.x + rand(-0.4, 0.4), per.z + rand(-0.3, 0.3), rand(0.2, 0.45));
  if (pr.kind !== 'player') { if (rel < 15 && rel > 0) sfx.splat(0.15); return; }
  sfx.hit(clamp(1.4 - rel / 40, 0.45, 1));
  if (pr.foul) { addFloat(sp.x, sp.y - 20, tr('float.foul'), '#ffd54a'); return; }
  G.hits++;
  launchFirework(per.x, 2.0 * per.hgt, per.z);
  G.combo++; G.comboT = 2.6; G.maxCombo = Math.max(G.maxCombo, G.combo);
  addFloat(sp.x, sp.y - 20, G.combo > 1 ? `HIT! ×${G.combo}` : 'HIT!', '#fff');
  if (Math.random() < 0.6) { per.throwT = Math.min(per.throwT, rand(0.4, 1.1)); per.revenge = true; }
}
// 被弾：画面に飛沫が飛び散る
function getHit(pr) {
  G.received++;
  const me = G.me;
  me.stain = Math.min(1, me.stain + 0.06);
  me.blots.push({ dx: rand(-0.16, 0.16), dy: rand(1.02, 1.42), r: rand(0.05, 0.1) });
  if (me.blots.length > 14) me.blots.shift();
  const P = toScreenSafe(pl.x + rand(-0.1, 0.1), rand(1.2, 1.7), pl.z);
  addBlot(PLAYER_H, true);
  splashFX(pl.x, 1.45, pl.z - 0.05, 1.6, true);
  const ix = P.x, iy = P.y;   // 被弾の表示は3Dの飛沫に統一（2Dの飛び散り模様・雫は使わない）
  G.hurt = 1;
  G.shake = Math.max(G.shake, 0.35);
  sfx.hitme();
  G.floats = G.floats.filter((f) => !f.recv);
  G.floats.push({ x: ix, y: iy - 90, t: tr('float.hitme', { n: G.received }), color: '#ffb3a8', life: 1, recv: true });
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
    if (G.timer >= CEASE_DUR) { if (canExtend()) showExtend(); else showResult(); }
  }
  if (inPlay() || phase === 'countdown' || phase === 'extend') updatePlayer(dt);
  else idleCamera(dt);
  updatePersons(dt);
  updateSpectators(dt);
  updateTrucks(dt);
  updateProjs(dt);
  updateEffects(dt);
  updateBlots(dt);
  updateSplashFX(dt);
  updateFireworks(dt);
}
function idleCamera(dt) {
  // タイトル画面ではゆっくり通りを進む
  camDir.s = 0; camDir.c = 1;
  cam.z += dt * 1.2;
  if (cam.z > LEN - 60) cam.z = 0;
  cam.x = Math.sin(G.t * 0.2) * 1.2;
  cam.eye = 2.2 + Math.sin(G.t * 2) * 0.01;
}
function updatePlayer(dt) {
  let mx = 0, mz = 0;
  if (keys.a) mx -= 1;
  if (keys.d) mx += 1;
  // 向きを変える：PC は ←→ キー、またはマウスの照準を画面の端に寄せる（スマホは右側の横スワイプ）
  let turn = (keys.arrowright || keys.e ? 1 : 0) - (keys.arrowleft || keys.q ? 1 : 0);
  if (!isTouch && inPlay()) { const e = G.aim.x / W; if (e < 0.12) turn -= (0.12 - e) / 0.12; else if (e > 0.88) turn += (e - 0.88) / 0.12; }
  if (G.stun <= 0 && G.crouch <= 0 && phase !== 'countdown') pl.yaw += clamp(turn, -1, 1) * TURN_SPEED * dt;
  if (keys.w || keys.arrowup) mz += 1;
  if (keys.s || keys.arrowdown) mz -= 1;
  mx = clamp(mx + stick.x, -1, 1); mz = clamp(mz - stick.y, -1, 1);
  const dash = stick.mag > 0.92 || keys.shift ? 1.3 : 1;
  if (G.stun > 0) { G.stun -= dt; mx = mz = 0; }
  if (phase === 'countdown' || phase === 'extend' || G.crouch > 0) mx = mz = 0;
  // スティックはプレイヤーの向きが基準（前後＝向いている方向、左右＝横歩き）
  const S = Math.sin(pl.yaw), C = Math.cos(pl.yaw);
  const side = mx * 4.3 * dash;
  let fwd = (mz > 0 ? 5.8 * mz : mz * 3.8) * dash;
  // 群衆をかき分ける（向いている方向の前後・左右で判定）
  for (const p of G.persons) {
    const dx = p.x - pl.x, dz = p.z - pl.z;
    const rel = dx * S + dz * C, lat = dx * C - dz * S;
    const push = (k) => { const sg = lat >= 0 ? 1 : -1; p.x += sg * C * dt * k; p.z -= sg * S * dt * k; p.homeX = p.x; p.homeZ = p.z; };
    if (rel > -0.5 && rel < 1.0 && Math.abs(lat) < 0.6) {
      if (fwd > 0 && rel > 0) fwd *= 0.45;
      push(2.8);
    }
    // カメラとプレイヤーの間に入った人はよける
    if (rel > -CAM_BACK - 0.5 && rel <= -0.5 && Math.abs(lat - CAM_SIDE * -rel / CAM_BACK) < 0.7) push(2.2);
  }
  const vx = side * C + fwd * S, vz = -side * S + fwd * C;
  G.vel.x = lerp(G.vel.x, vx, Math.min(1, dt * 10));
  G.vel.z = lerp(G.vel.z, vz, Math.min(1, dt * 10));
  const oz = pl.z;
  let nz = clamp(pl.z + G.vel.z * dt, 3.5, PZ1 - 3);
  // 広場から通りへ戻るときは、通りの幅の中からしか入れない
  if (nz < LEN + 0.6 && Math.abs(pl.x) > WALK - 0.2) nz = Math.max(nz, LEN + 0.6);
  pl.z = nz;
  pl.x = clamp(pl.x + G.vel.x * dt, -limX(pl.z), limX(pl.z));
  // 噴水にはぶつかる
  { const dx = pl.x - FOUNTAIN.x, dz = pl.z - FOUNTAIN.z, d = Math.hypot(dx, dz); if (d < FOUNTAIN.r) { pl.x = FOUNTAIN.x + dx / (d || 1) * FOUNTAIN.r; pl.z = FOUNTAIN.z + dz / (d || 1) * FOUNTAIN.r; } }
  G.dist += Math.abs(pl.z - oz);
  G.me.x = pl.x; G.me.z = pl.z;
  const speed = Math.hypot(G.vel.x, G.vel.z);
  const prev = Math.sin(G.runPhase);
  G.runPhase += dt * speed * 2.1;
  if (speed > 1 && Math.sign(Math.sin(G.runPhase)) !== Math.sign(prev)) sfx.step();
  followCam();
  // トマトの山に近づくと、しゃがんで2個まとめて拾う
  if (G.crouch > 0) {
    G.crouch -= dt;
    const h = G.crouchHeap;
    if (!G.crouchGot && G.crouch < CROUCH_TIME * 0.45) {
      G.crouchGot = true;
      if (h && h.n > 0) {
        const got = Math.min(2, h.n, MAX_AMMO - G.ammo);
        if (got > 0) {
          h.n -= got; G.ammo += got; G.picked += got;
          for (let i = 0; i < got; i++) sfx.pick(0.9, i * 0.2, 1 + i * 0.19);   // 拾った個数だけ「チャリーン」（2個目は少し高く）
          const Q = toScreenSafe(pl.x, 2.0, pl.z); addFloat(Q.x, Q.y, tr('float.picked', { n: got }), '#9cff8a'); G.heapDirty = true;
        }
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
  { const nh = G.heaps.filter((h) => h.n > 0 && h.z > pl.z - 30); if (nh.length !== G.heaps.length) G.heapDirty = true; G.heaps = nh; }
  // 押しっぱなしで連投
  G.fireT -= dt; G.noAmmoT -= dt;
  if (G.throwAnim > 0) { G.throwAnim -= dt; if (G.releasePending && 1 - G.throwAnim / THROW_T >= RELEASE) releaseThrow(); }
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
      p.homeX = clamp(p.x + rand(-1.6, 1.6), -limX(p.z), limX(p.z));
      p.homeZ = p.z + rand(-1.5, 1.5);
    }
    let tx = p.homeX;
    for (const t of G.trucks) {
      if (t.z < p.z + 6 && t.z + 10 > p.z - 4 && Math.abs(p.x - t.x) < 2.3) tx = t.x + (p.x >= t.x ? 1 : -1) * 2.6;
    }
    tx = clamp(tx, -limX(p.z), limX(p.z));
    const dx = clamp(tx - p.x, -1, 1) * dt * 3, dz = clamp(p.homeZ - p.z, -1, 1) * dt * 1.2;
    p.x += dx; p.z += dz;
    p.moving = Math.abs(dx) + Math.abs(dz) > dt * 0.6;
    p.bob += dt * p.bobSp * (p.moving ? 1.4 : 1);
    if (p.throwAnim > 0) {
      p.throwAnim -= dt;
      if (p.release && 1 - p.throwAnim / THROW_T >= RELEASE) {
        if (p.release === 'me' && inPlay()) enemyThrow(p.x - 0.2, 2.0, p.z - 0.2);
        else if (viewRel(p.x, p.z) > 0) ambientThrow(p);
        p.release = null;
      }
    }
    if (p.hitT > 0) p.hitT -= dt;
    if (rel < -30 || rel > 75) continue;
    p.throwT -= dt * (passive ? 0.8 : 1 + prog * 1.3);
    if (p.throwT <= 0) {
      p.throwT = rand(2.5, 6.5);
      if (phase === 'cease' || phase === 'countdown') continue;
      // 足元のトマトをしゃがんで拾ってから投げる
      const dMe = Math.hypot(p.x - pl.x, rel);
      const atMe = throwing && dMe > 2.5 && dMe < 28 && (p.revenge || Math.random() < 0.3 + prog * 0.25);
      p.revenge = false;
      p.crouchT = 0.45; p.pending = atMe ? 'me' : 'amb';
    }
    if (p.crouchT > 0) {
      p.crouchT -= dt;
      if (p.crouchT <= 0) {
        p.throwAnim = THROW_T; p.release = p.pending;
        p.pending = null;
      }
    }
  }
}
function updateSpectators(dt) {
  for (const p of SPECT) {
    const rel = p.z - pl.z;
    if (rel < -40 || rel > 60) continue;
    p.bob += dt * p.bobSp;
    p.cheer = Math.sin(G.t * 0.7 + p.bobSp) > 0.2;
    // ホースで通りに水をまく住民
    if (p.hose && rel < 45) {
      p.hoseT += dt;
      if (p.hoseT % 7 < 3.2) {
        const sd = Math.sign(p.x);
        const P = toScreen(p.x - sd * 0.9, p.baseY + 1.2, p.z); if (!P) continue;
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
      const P = toScreen(p.x - Math.sign(p.x) * 0.6, p.baseY + 1.3, p.z); if (!P) continue;
      for (let i = 0; i < 24; i++) {
        G.particles.push({ x: P.x, y: P.y, vx: -Math.sign(p.x) * rand(20, 120) * P.s / 30 + rand(-20, 20), vy: rand(-60, 20), g: 500,
          life: rand(0.6, 1.1), r: rand(0.6, 1.6) * Math.max(1, P.s * 0.04), c: choice(['rgba(190,230,255,.8)', 'rgba(150,210,250,.7)', 'rgba(230,248,255,.85)']) });
      }
    }
  }
}
function spawnTruck(ahead) {
  if (G && pl.z > LEN - 30) {
    // 広場ではトラックの代わりにトマトの山が追加される
    for (let i = 0; i < 4; i++) addHeap(rand(-11, 11), rand(PZ0 + 3, PZ1 - 4), irand(6, 10));
    return;
  }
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
    if (!t.warned && rel < 50) { t.warned = true; sfx.horn();  }
    // 荷台からトマトを道路にばらまく
    t.dumpD += move;
    if (t.dumpD > 3.6) {
      t.dumpD = 0;
      addHeap(t.x + choice([-1, 1]) * rand(0.9, 2.8), t.z + 9.4 + rand(0, 1.2), irand(4, 10));
      for (let i = 0; i < 3; i++) addDecal(t.x + rand(-1.6, 1.6), t.z + rand(8, 10), rand(0.4, 0.9));
      G.level = Math.min(1, G.level + 0.01);
    }
    t.riders.forEach((r, i) => { r.bob += dt * 6; if (r.throwAnim > 0) { r.throwAnim -= dt; if (r.release && 1 - r.throwAnim / THROW_T >= RELEASE) { if (phase === 'battle') enemyThrow(r.x, 4.6, r.z); r.release = null; } } r.x = t.x - 0.8 + i * 0.8; r.z = t.z + 4.5; r.goggles = true; });
    if (phase === 'battle' && rel < 30 && rel > 3) {
      t.throwT -= dt;
      if (t.throwT <= 0) { t.throwT = rand(0.6, 1.3); const r = choice(t.riders); if (!(r.throwAnim > 0)) { r.throwAnim = THROW_T; r.release = 'truck'; } }
    }
    if (inPlay() && !t.hitDone && pl.z > t.z - 0.5 && pl.z < t.z + 9.3 && Math.abs(pl.x - t.x) < 1.75) {
      t.hitDone = true;
      G.truckHits++; G.stun = 2; G.shake = 1; sfx.bump();
      pl.x = clamp(t.x + (pl.x >= t.x ? 1 : -1) * 2.0, -WALK + 0.2, WALK - 0.2);
    }
  }
  G.trucks = G.trucks.filter((t) => t.z + 10 > pl.z - 30 && t.z > -30);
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
    if (pr.kind === 'player') {
      pr.trailT = (pr.trailT || 0) - dt;
      if (pr.trailT <= 0 && pr.t < 0.98) {
        pr.trailT = 0.018;
        pr.n = (pr.n || 0) + 1;
        spawnGhost(pr.x, pr.y, pr.z);
        if (pr.n % 3 === 1 && pr.lx !== undefined) spawnRipple(pr.x, pr.y, pr.z, pr.lx, pr.ly, pr.lz);
        trailPush(pr);
      }
      pr.lx = pr.x; pr.ly = pr.y; pr.lz = pr.z;
    }
    if (pr.t >= 1) land(pr);
  }
  G.projs = G.projs.filter((p) => p.t < 1);
  updateTrailFx(dt);
}
// ---- 自分のトマトの軌跡（マトリックス風：残像・空気の波紋・光の筋） ----
const GHOSTS = [], RIPPLES = [], TRAILS = [];
const ghostGeo = new THREE.SphereGeometry(1, 10, 8), rippleGeo = new THREE.TorusGeometry(1, 0.05, 6, 32);
for (let i = 0; i < 70; i++) { const m = new THREE.Mesh(ghostGeo, new THREE.MeshBasicMaterial({ color: 0xff6a40, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.visible = false; scene.add(m); GHOSTS.push({ m, life: 0 }); }
for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(rippleGeo, new THREE.MeshBasicMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.visible = false; scene.add(m); RIPPLES.push({ m, life: 0 }); }
let ghostI = 0, rippleI = 0;
function spawnGhost(x, y, z) {
  const g = GHOSTS[ghostI = (ghostI + 1) % GHOSTS.length];
  g.life = 0.45; g.m.visible = true; M(x, y, z, g.m.position); g.m.scale.setScalar(0.095);
}
function spawnRipple(x, y, z, lx, ly, lz) {
  const r = RIPPLES[rippleI = (rippleI + 1) % RIPPLES.length];
  r.life = 0.5; r.m.visible = true; M(x, y, z, r.m.position);
  const d = M(x, y, z, new V3()).sub(M(lx, ly, lz, new V3()));
  if (d.lengthSq() > 1e-8) r.m.quaternion.setFromUnitVectors(ZAXIS, d.normalize());
  r.m.scale.setScalar(0.06);
}
const trailMat = new THREE.LineBasicMaterial({ color: 0xffd0a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
function trailPush(pr) {
  if (!pr.trail) {
    pr.trail = { pts: [], line: new THREE.Line(new THREE.BufferGeometry(), trailMat.clone()), life: 0.8 };
    TRAILS.push(pr.trail);
  }
  pr.trail.pts.push(M(pr.x, pr.y, pr.z, new V3()));
}
function updateTrailFx(dt) {
  for (const g of GHOSTS) {
    if (g.life <= 0) continue;
    g.life -= dt;
    const k = Math.max(0, g.life / 0.45);
    g.m.material.opacity = 0.7 * k; g.m.scale.setScalar(0.095 * (0.5 + 0.5 * k));
    if (g.life <= 0) g.m.visible = false;
  }
  for (const r of RIPPLES) {
    if (r.life <= 0) continue;
    r.life -= dt;
    const k = 1 - Math.max(0, r.life / 0.5);
    r.m.scale.setScalar(0.08 + k * 0.5); r.m.material.opacity = 0.9 * (1 - k);
    if (r.life <= 0) r.m.visible = false;
  }
  for (const tr of TRAILS) {
    tr.life -= dt * (tr.done ? 1 : 0.25);
    tr.line.material.opacity = Math.max(0, tr.life / 0.8) * 0.9;
    if (tr.life <= 0) { tr.line.geometry.dispose(); tr.line.material.dispose(); tr.dead = true; }
  }
  for (let i = TRAILS.length - 1; i >= 0; i--) if (TRAILS[i].dead) TRAILS.splice(i, 1);
}
function land(pr) {
  if (pr.trail) pr.trail.done = true;
  if (pr.kind === 'enemy') {
    if (inPlay() && Math.hypot(pl.x - pr.tx, pl.z - pr.tz) < 0.72) { getHit(pr); return; }
    addDecal(pr.tx, pr.tz + 0.3, rand(0.2, 0.4));
    splashFX(pr.tx, 0.1, pr.tz + 0.3, 0.45, false);
    if (inPlay()) sfx.whiz();
    return;
  }
  if (pr.target) { hitPerson(pr.target, pr); return; }
  if (pr.wall) {
    if (pr.y > 0 && pr.y < 15) addWallDecal(pr.wall, pr.y, pr.z, rand(0.25, 0.5));
  } else addDecal(pr.x, pr.z, rand(0.2, 0.45));
  const P = toScreenSafe(pr.x, pr.y, pr.z);
  if (viewRel(pr.x, pr.z) > 0.5 && viewRel(pr.x, pr.z) < 60) splashFX(pr.x, Math.max(0.1, pr.y), pr.z, pr.kind === 'player' ? 0.8 : 0.35, pr.kind === 'player');
  if (pr.kind === 'player') { sfx.splat(0.55); G.combo = 0; }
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
  text(tr('hud.left'), 30, 34, 15, '#fff', 'left', null, 92);
  text(remain.toFixed(1) + tr('hud.sec'), 212, 38, 30, remain < 10 ? '#ff7b6b' : '#fff', 'right', null);
  ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(26, 60, 186, 7);
  ctx.fillStyle = '#e8291c'; ctx.fillRect(26, 60, 186 * (el / BATTLE_DUR), 7);
  // 通りの現在地（右上のスコアの下に小さく）
  {
    const x0 = W - 330, y0 = 82, w = 270;
    ctx.fillStyle = 'rgba(0,0,0,.35)'; rrect(x0, y0, w, 22, 11); ctx.fill();
    text(tr('hud.where'), x0 + 10, y0 + 11, 11, '#fff', 'left', null, 62);
    text('⛪', x0 + w - 10, y0 + 11, 12, '#fff', 'right', null);
    const bx = x0 + 78, bw = w - 108;
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(bx, y0 + 9, bw, 4);
    const mk = bx + bw * clamp(pl.z / (PZ1 - 3), 0, 1);
    ctx.fillStyle = '#e8291c'; ctx.fillRect(bx, y0 + 9, mk - bx, 4);
    circle(mk, y0 + 11, 5, '#ffe14d');
  }
  // スコア
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rrect(W - 330, 12, 270, 64, 14); ctx.fill();
  text(tr('hud.hits'), W - 300, 30, 14, '#fff', 'center', null, 84);
  text(String(G.hits), W - 300, 56, 30, '#ffe14d', 'center', null);
  text(tr('hud.recv'), W - 210, 30, 14, '#fff', 'center', null, 84);
  text(String(G.received), W - 210, 56, 30, '#ffb3a8', 'center', null);
  text(tr('hud.total'), W - 115, 30, 14, '#fff', 'center', null, 84);
  text(String(score()), W - 115, 56, 30, '#fff', 'center', null);
  if (G.combo > 1) text(tr('hud.combo', { n: G.combo }), W - 195, 124, 20, '#ffe14d', 'center', 'rgba(0,0,0,.6)', 260);
  // 弾数
  const ay = isTouch ? 84 : H - 62;
  // 文字は出さず、手持ちのトマトの数だけ表示（空のまま投げようとすると赤く点滅）
  ctx.fillStyle = G.noAmmoT > 0 && Math.floor(G.t * 8) % 2 === 0 ? 'rgba(200,30,20,.6)' : 'rgba(0,0,0,.45)'; rrect(14, ay, 76, 48, 14); ctx.fill();
  for (let i = 0; i < 2; i++) { if (G.ammo > i) drawTomato(38 + i * 28, ay + 24, 13, 0.6); else circle(38 + i * 28, ay + 24, 12, 'rgba(255,255,255,.18)'); }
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
      text(t.x > pl.x ? '⚠ ←' : '⚠ →', W / 2, 132, 30, '#ffd54a');
    }
  }
  if (G.stun > 0) text(tr('hud.stun'), W / 2, H / 2, 36, '#ffb3a8', 'center', 'rgba(0,0,0,.6)', W - 40);
  // 通知は画面上寄りに最大3行（終了中は出さない：¡Se acabó! と重ならないように）
  if (phase !== 'cease') G.msgs.slice(0, 3).forEach((m, i) => {
    ctx.globalAlpha = Math.min(1, m.life * 2);
    text(m.t, W / 2, 168 + i * 32, m.big && i === 0 ? 26 : 20, m.color, 'center', 'rgba(0,0,0,.6)', W - 40);
    ctx.globalAlpha = 1;
  });
  for (const f of G.floats) { ctx.globalAlpha = Math.min(1, f.life * 2); text(f.t, f.x, f.y, 20, f.color); ctx.globalAlpha = 1; }
  if (phase === 'countdown') {
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H);
    const c = Math.ceil(COUNTDOWN - G.timer);
    text(tr('cd.wait'), W / 2, H / 2 - 90, 28, '#fff', 'center', 'rgba(0,0,0,.6)', W - 40);
    text(String(c), W / 2, H / 2, 110, '#ffe14d');
  }
  if (phase === 'battle' && remain <= 5 && remain > 0) text(String(Math.ceil(remain)), W / 2, H / 2 + 40, 84, 'rgba(255,225,77,.85)');
  if (phase === 'cease') {
    // 終了の号砲：¡Se acabó! と、その下に説明を1行だけ
    text('¡Se acabó!', W / 2, H / 2 - 30, 68, '#ffe14d');
    text(tr('msg.cease'), W / 2, H / 2 + 32, 22, '#fff');
  }
}

// ================= メインループ =================
initWorldOnce();
newWorld();
// サウンドを先に準備してからスタートできるようにする
{
  const btn = $('btnStart');
  let prog = 0;
  const label = () => { btn.textContent = btn.disabled ? tr('loading', { p: Math.round(prog * 100) }) : tr('btn.play'); };
  btn.disabled = true; label();
  syncHudFont();
  window.I18N.onChange(() => { syncHudFont(); label(); updateBest(null); fitScreen(); });
  const finish = () => { btn.disabled = false; label(); };
  preloadSounds((r) => { prog = r; label(); })
    .then(finish, (e) => { console.warn('sound preload failed', e); soundReady = true; finish(); });
}
cam.z = 2; cam.eye = 2.2;
try { updateBest(JSON.parse(localStorage.getItem('tomatina-best3') || 'null')); } catch (e) { /* noop */ }
const TEST = { paused: false };
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  let ts = 1;
  if (G && G.slowT > 0) { G.slowT -= dt; ts = 0.4; }
  if (!TEST.paused && !PAUSED) update(dt * ts);
  updateMusic();
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
window.__tomatina = { get G() { return G; }, get phase() { return phase; }, cam, pl, startCountdown, toScreen, renderer, scene, keys, TEST, THROW_T, get PLAYER_H() { return PLAYER_H; }, step(sec) { for (let t = 0; t < sec; t += 1 / 30) update(1 / 30); }, bench(n = 30) { const t0 = performance.now(); for (let i = 0; i < n; i++) { update(1 / 60); syncScene(); } return (performance.now() - t0) / n; } }; // @web-only（スクリーンショット撮影・動作確認用。アプリ用のビルドでは取り除く）
