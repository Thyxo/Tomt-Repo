/* Vægtløs: ikonerne fra et screenshot svæver rundt og følger telefonens bevægelser. */

const MENU_OPEN = { method: 'taps', taps: 5, tapWindowMs: 2500 };
const KEY = 'vaegtloes:v1';
const DEFAULTS = { mode: 'tilt', grav: 1, bounce: 0.55, drag: 0.01, spin: 0.15, tol: 40, merge: true, invert: false };

const $ = (s) => document.querySelector(s);
const canvas = $('#stage');
const ctx = canvas.getContext('2d');
const world = new Physics.World();

let state = { ...DEFAULTS };
try { state = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) {}
const saveState = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };

let source = null;        // ImageData af screenshot
let bgColor = '#000';
let running = false;
let motion = { on: false, gx: 0, gy: 0, ax: 0, ay: 0, last: 0 };
let W = 0, H = 0, dpr = 1;

/* ---------- toast ---------- */
let toastT;
function toast(msg, ms = 2200) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- canvas-størrelse ---------- */
function resize() {
  dpr = Math.min(3, window.devicePixelRatio || 1);
  W = canvas.clientWidth; H = canvas.clientHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  world.W = W; world.H = H;
}

/* ---------- bevægelse ---------- */
async function enableMotion() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const r = await DeviceMotionEvent.requestPermission();
      if (r !== 'granted') { toast('Bevægelse blev afvist. Tillad det i Safari-indstillinger.'); return; }
    }
    if (!motion.on) window.addEventListener('devicemotion', onMotion);
    motion.on = true;
    $('#motion-state').textContent = 'til';
  } catch (e) { toast('Bevægelse er ikke tilgængelig her'); }
}

function screenAngle() {
  return (screen.orientation && screen.orientation.angle) || window.orientation || 0;
}

// Enhedens akser → skærmens akser (y nedad).
function toScreen(x, y) {
  const s = state.invert ? -1 : 1;
  let sx = x * s, sy = -y * s;
  const a = screenAngle() * Math.PI / 180;
  const c = Math.cos(a), n = Math.sin(a);
  return [sx * c + sy * n, -sx * n + sy * c];
}

function onMotion(e) {
  const g = e.accelerationIncludingGravity, a = e.acceleration;
  motion.last = performance.now();
  if (g && g.x != null) {
    const [x, y] = toScreen(g.x, g.y);
    motion.gx += (x - motion.gx) * 0.5; motion.gy += (y - motion.gy) * 0.5;
  }
  if (a && a.x != null) {
    const [x, y] = toScreen(a.x, a.y);
    motion.ax = x; motion.ay = y;
    const mag = Math.hypot(a.x, a.y, a.z || 0);
    // Hårdt ryst: alle ikoner flyver hjem og står fast igen.
    if (mag > 25 && running && !frozen && performance.now() - releasedAt > 1500) freeze();
  }
}

function shake(power = 1) {
  for (const b of world.bodies) {
    b.vx += (Math.random() - 0.5) * 1400 * power;
    b.vy += (Math.random() - 0.5) * 1400 * power;
    b.va += (Math.random() - 0.5) * 12 * state.spin;
  }
}

function applyGravity() {
  const k = 260 * state.grav;   // px/s² pr. m/s²
  world.bounce = state.bounce; world.drag = state.drag; world.spin = state.spin;
  const live = motion.on && performance.now() - motion.last < 1000;
  if (state.mode === 'zero') { world.gx = 0; world.gy = 0; }
  else if (state.mode === 'down' || !live) { world.gx = 0; world.gy = 9.8 * k; }
  else { world.gx = motion.gx * k; world.gy = motion.gy * k; }
  // Inerti: flyttes telefonen, bliver ikonerne hængende bagud.
  world.ax = live ? -motion.ax * k * 1.4 : 0;
  world.ay = live ? -motion.ay * k * 1.4 : 0;
}

/* ---------- indlæs screenshot ---------- */
function loadImageFile(file) {
  toast('Skærer ikonerne ud …', 4000);
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => setTimeout(() => { try { useImage(img); } catch (e) { toast('Fejl: ' + e.message, 5000); } }, 30);
    img.onerror = () => toast('Kunne ikke læse billedet (prøv PNG/JPG)', 4000);
    img.src = reader.result;
  };
  reader.onerror = () => toast('Kunne ikke læse filen', 4000);
  reader.readAsDataURL(file);
}

function useImage(img) {
  const max = 1290;
  const sc = Math.min(1, max / img.naturalWidth);
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  source = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  build();
}

function build() {
  if (!source) return;
  resize();
  const res = Segment.segment(source, { tol: state.tol, merge: state.merge });
  const [r, g, b] = res.bg.map(Math.round);
  bgColor = `rgb(${r},${g},${b})`;
  document.documentElement.style.setProperty('--bg', bgColor);
  document.querySelector('meta[name=theme-color]').content = bgColor;

  const s = Math.min(W / source.width, H / source.height);
  const ox = (W - source.width * s) / 2, oy = (H - source.height * s) / 2;
  world.bodies = [];
  for (const p of res.pieces) {
    const w = p.w * s, h = p.h * s;
    const r0 = Math.sqrt(w * h) / 2 * 0.95;
    const r = Math.max(Math.min(w, h) / 2, Math.min(Math.max(w, h) / 2, r0));
    const x = ox + (p.x + p.w / 2) * s, y = oy + (p.y + p.h / 2) * s;
    world.add({ x, y, hx: x, hy: y, r, w, h, sprite: p.canvas });
  }
  $('#intro').classList.add('hidden');
  if (!res.pieces.length) toast('Fandt ingen ikoner. Prøv en højere farvetolerance.');
  // Kort pause med ikonerne på plads, så slipper tyngdekraften.
  // Ikonerne står fast, indtil man trykker på et af dem.
  world.home = true; frozen = true;
  if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); }
  updateDiag();
}

/* ---------- demo-hjemmeskærm ---------- */
function demo() {
  const c = document.createElement('canvas');
  c.width = 1170; c.height = 2532;
  const g = c.getContext('2d');
  g.fillStyle = '#2d4a6b'; g.fillRect(0, 0, c.width, c.height);
  const apps = [
    ['Kalender', '#ff3b30', '📅'], ['Fotos', '#ffffff', '🌸'], ['Kamera', '#8e8e93', '📷'], ['Vejr', '#0a84ff', '⛅'],
    ['Ur', '#1c1c1e', '⏰'], ['Kort', '#30d158', '🗺️'], ['Noter', '#ffd60a', '📝'], ['Musik', '#ff375f', '🎵'],
    ['Rejseplan', '#5e5ce6', '🚆'], ['MitID', '#0a3d91', '🔐'], ['DR TV', '#e5383b', '📺'], ['Netto', '#ffcc00', '🛒'],
    ['MobilePay', '#5a78ff', '💸'], ['Lectio', '#3a86ff', '🎒'], ['Podcasts', '#bf5af2', '🎙️'], ['Bøger', '#ff9f0a', '📚'],
  ];
  const size = 192, gapX = (c.width - size * 4) / 5;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const icon = (x, y, col, emo) => {
    g.fillStyle = col; g.beginPath(); g.roundRect(x, y, size, size, 44); g.fill();
    g.font = '110px system-ui, "Apple Color Emoji", "Noto Color Emoji"'; g.fillText(emo, x + size / 2, y + size / 2 + 6);
  };
  apps.forEach(([name, col, emo], i) => {
    const x = gapX + (i % 4) * (size + gapX), y = 230 + Math.floor(i / 4) * 330;
    icon(x, y, col, emo);
    g.fillStyle = '#fff'; g.font = '500 36px system-ui'; g.fillText(name, x + size / 2, y + size + 40);
  });
  g.fillStyle = '#ffffff'; g.font = '600 50px system-ui'; g.fillText('9:41', 190, 85);
  g.fillStyle = 'rgba(255,255,255,0.28)'; g.beginPath(); g.roundRect(30, 2200, c.width - 60, 270, 80); g.fill();
  [['#30d158', '📞'], ['#0a84ff', '🧭'], ['#30d158', '💬'], ['#ff2d55', '🎧']].forEach(([col, emo], i) => icon(gapX + i * (size + gapX), 2240, col, emo));
  const img = new Image();
  img.onload = () => useImage(img);
  img.src = c.toDataURL();
}

/* ---------- fast / løs ---------- */
let frozen = true, releasedAt = 0;
function unfreeze() {
  if (!motion.on) enableMotion();   // kaldes fra et tryk, så iOS tillader det
  frozen = false; world.home = false; releasedAt = performance.now();
  if (state.mode === 'zero') shake(0.25);
}
function freeze() {
  frozen = true; world.home = true;
  if (navigator.vibrate) navigator.vibrate(30);
}

/* ---------- træk og kast ---------- */
const drag = { b: null, id: null, px: 0, py: 0, vx: 0, vy: 0, t: 0 };
canvas.addEventListener('pointerdown', (e) => {
  const b = world.pick(e.clientX, e.clientY);
  if (!b) return;
  if (frozen) { unfreeze(); return; }
  canvas.setPointerCapture(e.pointerId);
  world.bodies.splice(world.bodies.indexOf(b), 1); world.bodies.push(b); // øverst
  Object.assign(drag, { b, id: e.pointerId, px: e.clientX, py: e.clientY, vx: 0, vy: 0, t: performance.now() });
  b.held = true; b.vx = b.vy = 0;
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag.b || e.pointerId !== drag.id) return;
  const now = performance.now(), dt = Math.max(1, now - drag.t) / 1000;
  const dx = e.clientX - drag.px, dy = e.clientY - drag.py;
  drag.vx = drag.vx * 0.5 + dx / dt * 0.5; drag.vy = drag.vy * 0.5 + dy / dt * 0.5;
  drag.b.x += dx; drag.b.y += dy;
  drag.px = e.clientX; drag.py = e.clientY; drag.t = now;
});
const release = (e) => {
  if (!drag.b || e.pointerId !== drag.id) return;
  const fresh = performance.now() - drag.t < 80;
  drag.b.vx = fresh ? drag.vx : 0; drag.b.vy = fresh ? drag.vy : 0;
  drag.b.held = false; drag.b = null;
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

/* ---------- løkke ---------- */
let last = 0;
function loop(now) {
  const dt = Math.min(1 / 30, (now - last) / 1000 || 0);
  last = now;
  applyGravity();
  world.step(dt);
  draw();
  requestAnimationFrame(loop);
}

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = bgColor; ctx.fillRect(0, 0, W, H);
  for (const b of world.bodies) {
    ctx.save();
    ctx.translate(b.x, b.y); ctx.rotate(b.a);
    if (b.held) { ctx.scale(1.08, 1.08); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8; }
    ctx.drawImage(b.sprite, -b.w / 2, -b.h / 2, b.w, b.h);
    ctx.restore();
  }
}

/* ---------- hemmelig menu ---------- */
const menu = $('#menu');
let menuOpenedAt = 0, taps = [];
$('#zone').addEventListener('pointerdown', () => {
  const now = Date.now();
  taps = taps.filter((t) => now - t < MENU_OPEN.tapWindowMs); taps.push(now);
  if (taps.length >= MENU_OPEN.taps) { taps = []; openMenu(); }
});
function openMenu() { menuOpenedAt = Date.now(); applyState(); menu.classList.add('open'); menu.setAttribute('aria-hidden', 'false'); updateDiag(); }
function closeMenu() { if (Date.now() - menuOpenedAt < 1000) return; menu.classList.remove('open'); menu.setAttribute('aria-hidden', 'true'); }
$('#done').onclick = closeMenu;
$('.scrim').onclick = closeMenu;

// Træk arket ned for at lukke.
(() => {
  const sheet = $('.sheet'); let y0 = null, dy = 0;
  $('.grabber').parentElement.querySelector('.sheet-head').addEventListener('pointerdown', (e) => { y0 = e.clientY; sheet.classList.add('dragging'); });
  window.addEventListener('pointermove', (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); sheet.style.transform = `translateY(${dy}px)`; });
  window.addEventListener('pointerup', () => {
    if (y0 == null) return; sheet.classList.remove('dragging'); sheet.style.transform = '';
    if (dy > 120) { menuOpenedAt = 0; closeMenu(); } y0 = null; dy = 0;
  });
})();

function applyState() {
  document.querySelectorAll('#seg-mode button').forEach((b) => b.classList.toggle('on', b.dataset.v === state.mode));
  $('#r-grav').value = state.grav; $('#r-bounce').value = state.bounce; $('#r-drag').value = state.drag; $('#r-spin').value = state.spin;
  $('#r-tol').value = state.tol; $('#c-merge').checked = state.merge; $('#c-invert').checked = state.invert;
}
document.querySelectorAll('#seg-mode button').forEach((b) => b.onclick = () => { state.mode = b.dataset.v; saveState(); applyState(); if (state.mode === 'zero') shake(0.3); });
const bind = (sel, key, rebuild) => $(sel).addEventListener('change', (e) => {
  state[key] = e.target.type === 'checkbox' ? e.target.checked : parseFloat(e.target.value);
  saveState(); if (rebuild) build();
});
bind('#r-grav', 'grav'); bind('#r-bounce', 'bounce'); bind('#r-drag', 'drag'); bind('#r-spin', 'spin');
bind('#r-tol', 'tol', true); bind('#c-merge', 'merge', true); bind('#c-invert', 'invert');
$('#c-zone').onchange = (e) => $('#zone').classList.toggle('visible', e.target.checked);
$('#m-motion').onclick = enableMotion;
$('#m-reset').onclick = () => { freeze(); menuOpenedAt = 0; closeMenu(); };
$('#m-new').onclick = () => $('#file').click();

$('#file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) { menuOpenedAt = 0; closeMenu(); loadImageFile(f); } e.target.value = ''; });
$('#demo').addEventListener('click', () => { enableMotion(); loadDefault(); });
// Tilladelse til bevægelse beder vi om ved første tryk på scenen (ikke i filvælgeren, det afbryder den på iOS).

function loadDefault() {
  const img = new Image();
  img.onload = () => useImage(img);
  img.onerror = demo;
  img.src = 'default.png';
}

function updateDiag() {
  const st = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  $('#diag').textContent = `skærm ${screen.width}×${screen.height} · vindue ${innerWidth}×${innerHeight} · h ${viewportInfo.used || '?'} · ${st ? 'hjemmeskærm' : 'browser'} · ${world.bodies.length} ikoner · bevægelse ${motion.on ? 'til' : 'fra'}`;
}

/* ---------- vindueshøjde (iOS 26-PWA), fra Thyxo/guides/skabeloner/viewport-fix.js ---------- */
const lvhProbe = document.createElement('div');
lvhProbe.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:100lvh;visibility:hidden;pointer-events:none';
document.body.appendChild(lvhProbe);
let viewportInfo = {};
function statusBarHeight(h) { if (h === 874 || h === 956) return 62; if (h === 852 || h === 932) return 59; return 47; }
function fitViewport() {
  const vv = window.visualViewport;
  const cand = { inner: innerHeight, client: document.documentElement.clientHeight, vv: vv ? Math.round(vv.height + vv.offsetTop) : 0, lvh: lvhProbe.offsetHeight };
  let height = Math.max(...Object.values(cand));
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  let full = 0;
  if (standalone && screen.height > screen.width) {
    full = screen.height - statusBarHeight(screen.height);
    const missing = full - height;
    if (missing > 20 && missing < 90) height = full;
  }
  document.documentElement.style.setProperty('--app-h', `${height}px`);
  viewportInfo = { ...cand, used: height, standalone };
  const oldW = W, oldH = H;
  resize();
  if (oldW && oldH) for (const b of world.bodies) { b.x *= W / oldW; b.y *= H / oldH; b.hx *= W / oldW; b.hy *= H / oldH; }
}
fitViewport();
['resize', 'orientationchange', 'pageshow'].forEach((t) => addEventListener(t, () => setTimeout(fitViewport, 0)));
window.visualViewport?.addEventListener('resize', fitViewport);
document.addEventListener('visibilitychange', () => setTimeout(fitViewport, 100));

applyState();
/* ---------- automatisk opdatering ----------
   Vercel skriver commit-id i version.json ved hvert deploy. Ved opstart og hver gang
   appen kommer i forgrunden tjekkes den; er der en ny version, genindlæses siden. */
let appVersion = null;
async function checkUpdate() {
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const { v } = await r.json();
    if (appVersion === null) { appVersion = v; return; }
    if (v !== appVersion) {
      const regs = await navigator.serviceWorker?.getRegistrations?.() || [];
      await Promise.all(regs.map((g) => g.update().catch(() => {})));
      if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
      location.reload();
    }
  } catch (e) {}
}
checkUpdate();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
addEventListener('pageshow', checkUpdate);
setInterval(checkUpdate, 5 * 60 * 1000);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
}
