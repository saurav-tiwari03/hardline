import * as THREE from 'three';

// ---------- config ----------
const WIN_KILLS = 25;
const BOT_COUNT = 6;
const ARENA = 30; // half-size
const PLAYER_R = 0.4, EYE = 1.6, GRAVITY = 24, JUMP = 8.5;

const WEAPONS = [
  { name: 'RIFLE',  dmg: 22, rate: 0.095, mag: 30, reload: 1.7, auto: true,  spread: 0.014, adsSpread: 0.004, kick: 0.012, fov: 55, color: 0x2b2f3a, len: 0.65 },
  { name: 'PISTOL', dmg: 34, rate: 0.2,   mag: 12, reload: 1.1, auto: false, spread: 0.006, adsSpread: 0.002, kick: 0.02,  fov: 60, color: 0x3a3a3a, len: 0.35 },
  { name: 'SNIPER', dmg: 105, rate: 1.1,  mag: 5,  reload: 2.4, auto: false, spread: 0.09,  adsSpread: 0.0,   kick: 0.05,  fov: 14, color: 0x1f3a2b, len: 0.95, scope: true },
  // dmg is per pellet; range must match the server's WEAPONS.range
  { name: 'SHOTGUN', dmg: 12, pellets: 8, range: 30, rate: 0.85, mag: 6, reload: 2.2, auto: false, spread: 0.075, adsSpread: 0.055, kick: 0.075, fov: 62, color: 0x5a3b24, len: 0.6, bore: 1.6 },
];

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fc3ff);
scene.fog = new THREE.Fog(0x8fc3ff, 35, 90);
const camera = new THREE.PerspectiveCamera(80, innerWidth / innerHeight, 0.05, 200);
camera.rotation.order = 'YXZ';
scene.add(camera);

scene.add(new THREE.HemisphereLight(0xdfeeff, 0x445566, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(25, 40, 15);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 120 });
scene.add(sun);

function gridTexture(base, line) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = line; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- map ----------
const floorTex = gridTexture('#d9dde3', '#aab1bc'); floorTex.repeat.set(ARENA * 2 / 2, ARENA * 2 / 2);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA * 2, ARENA * 2), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 1 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

const boxes = [];      // collision AABBs {minX,maxX,minZ,maxZ,top}
const wallMeshes = []; // raycast targets
const palette = [0x5b6b86, 0x7a5b86, 0x865b5b, 0x5b8672, 0x86805b];
function addBox(x, z, w, h, d, color, y0 = 0) {
  const tex = gridTexture('#ffffff', '#00000033'); tex.repeat.set(Math.max(1, w / 2), Math.max(1, h / 2));
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, map: tex, roughness: 0.9 }));
  m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true;
  scene.add(m); wallMeshes.push(m);
  boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top: y0 + h });
}
const T = ARENA, WT = 1;
addBox(0, -T, T * 2 + 2, 7, WT, 0x39414f); addBox(0, T, T * 2 + 2, 7, WT, 0x39414f);
addBox(-T, 0, WT, 7, T * 2 + 2, 0x39414f); addBox(T, 0, WT, 7, T * 2 + 2, 0x39414f);
// cover layout: [x, z, w, h, d]
[
  [0, 0, 6, 1.4, 6], [0, 0, 2.5, 3.2, 2.5],
  [-12, -8, 8, 2.2, 1.2], [12, 8, 8, 2.2, 1.2], [-12, 10, 1.2, 2.2, 8], [12, -10, 1.2, 2.2, 8],
  [-20, 0, 3, 3, 3], [20, 0, 3, 3, 3], [0, -20, 3, 3, 3], [0, 20, 3, 3, 3],
  [-7, 18, 4, 1.2, 2], [7, -18, 4, 1.2, 2], [-22, -20, 5, 2, 5], [22, 20, 5, 2, 5],
  [-22, 20, 2, 4, 2], [22, -20, 2, 4, 2], [-6, -9, 1.5, 1.5, 1.5], [6, 9, 1.5, 1.5, 1.5],
].forEach((b, i) => addBox(b[0], b[1], b[2], b[3], b[4], palette[i % palette.length]));

// ---------- collision ----------
function overlaps(b, x, z, r) { return x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ; }
function blocked(x, z, feetY, r) {
  for (const b of boxes) if (b.top - feetY > 0.4 && overlaps(b, x, z, r)) return true;
  return false;
}
function groundAt(x, z, feetY, r) {
  let g = 0;
  for (const b of boxes) if (b.top <= feetY + 0.45 && overlaps(b, x, z, r - 0.05) && b.top > g) g = b.top;
  return g;
}
function moveWithCollision(p, dx, dz, r) {
  if (!blocked(p.x + dx, p.z, p.y, r)) p.x += dx;
  if (!blocked(p.x, p.z + dz, p.y, r)) p.z += dz;
}

// ---------- settings ----------
const settings = Object.assign({ sens: 1, fov: 80, vol: 0.7, dmgNumbers: true }, (() => { try { return JSON.parse(localStorage.getItem('hardline-settings')) || {}; } catch { return {}; } })());
function saveSettings() { try { localStorage.setItem('hardline-settings', JSON.stringify(settings)); } catch {} if (masterGain) masterGain.gain.value = settings.vol; }

// ---------- audio ----------
let actx, masterGain;
function out() { const a = audio(); if (!masterGain) { masterGain = a.createGain(); masterGain.gain.value = settings.vol; masterGain.connect(a.destination); } return masterGain; }
function audio() { return actx || (actx = new (window.AudioContext || window.webkitAudioContext)()); }
function noise(dur, vol, freq) {
  const a = audio(), n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const s = a.createBufferSource(); s.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = a.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(out()); s.start();
}
function tick(freq, dur = 0.07, vol = 0.12) {
  const a = audio(), o = a.createOscillator(), g = a.createGain();
  o.frequency.value = freq; o.type = 'square'; g.gain.setValueAtTime(vol, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  o.connect(g); g.connect(out()); o.start(); o.stop(a.currentTime + dur);
}
const sfx = {
  shot: (w) => (w.pellets ? (noise(0.3, 0.75, 1300), noise(0.08, 0.3, 4000))
    : noise(w.scope ? 0.35 : 0.12, w.scope ? 0.6 : 0.35, w.scope ? 1800 : 3500)),
  pump: () => { tick(180, 0.05, 0.1); setTimeout(() => tick(260, 0.05, 0.1), 140); },
  equip: () => { tick(240, 0.04, 0.07); setTimeout(() => tick(520, 0.05, 0.08), 70); },
  botShot: () => noise(0.08, 0.1, 2500),
  hit: () => tick(900), head: () => tick(1500, 0.12, 0.18), hurt: () => noise(0.15, 0.4, 600),
  death: () => {
    noise(0.45, 0.55, 380);
    const a = audio(), o = a.createOscillator(), g = a.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(320, a.currentTime); o.frequency.exponentialRampToValueAtTime(45, a.currentTime + 0.7);
    g.gain.setValueAtTime(0.12, a.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.75);
    o.connect(g); g.connect(out()); o.start(); o.stop(a.currentTime + 0.8);
  },
  reload: () => { tick(300, 0.05); setTimeout(() => tick(450, 0.05), 400); },
  // rising arpeggio: longer and higher for bigger streaks (tier 0..2)
  streak: (tier) => {
    const notes = [[523, 659, 784], [523, 659, 784, 1047], [523, 659, 784, 1047, 1319]][tier];
    notes.forEach((f, i) => setTimeout(() => tick(f, 0.12, 0.09), i * 70));
  },
};

// ---------- viewmodel ----------
const gun = new THREE.Group();
const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.5), new THREE.MeshStandardMaterial({ color: 0x2b2f3a }));
const gunBarrel = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.3), new THREE.MeshStandardMaterial({ color: 0x15171c }));
gunBarrel.position.set(0, 0.02, -0.35);
// shotgun pump: slides back and forward after each shot
const pump = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.055, 0.17), new THREE.MeshStandardMaterial({ color: 0x3b2716 }));
pump.position.set(0, -0.04, -0.32); pump.visible = false;
const flash = new THREE.PointLight(0xffc36b, 0, 6); flash.position.set(0, 0.02, -0.7);
gun.add(gunBody, gunBarrel, pump, flash);
// gunRig carries the weapon-switch motion; gun itself keeps aim/recoil/bob, so the two never fight
const gunRig = new THREE.Group();
gunRig.add(gun);
camera.add(gunRig);
let shownModel = 0, gunLower = 0, pumpT = 9;
const SWITCH_DOWN = 0.14, SWITCH_UP = 0.24; // seconds to lower the old gun / raise the new one
function applyModel(i) {
  const w = WEAPONS[i]; shownModel = i;
  gunBody.material.color.setHex(w.color);
  gunBody.scale.z = w.len / 0.5; gunBarrel.position.z = -0.1 - w.len * 0.5;
  const bore = w.bore || 1; gunBarrel.scale.set(bore, bore, 1);
  pump.visible = !!w.pellets; pumpT = 9;
}
const GUN_HIP = new THREE.Vector3(0.24, -0.22, -0.45), GUN_ADS = new THREE.Vector3(0, -0.12, -0.4);
gun.position.copy(GUN_HIP);

// ---------- state ----------
const player = {
  pos: new THREE.Vector3(0, 0, 24), vel: new THREE.Vector3(), yaw: Math.PI, pitch: 0,
  hp: 100, grounded: true, kills: 0, deaths: 0, dead: false, respawnT: 0,
};
const weaponState = WEAPONS.map(w => ({ ammo: w.mag }));
let cur = 0, fireCd = 0, reloadT = 0, kick = 0, ads = false, recoilPitch = 0;
const keys = {};
let mouseDown = false, justPressed = false, locked = false, gameOver = false;
const bots = [];
const tracers = [];
let online = false, ws = null, myId = null, board = [], sendT = 0;
const remotes = new Map(); // id -> bot-like remote player

// ---------- HUD ----------
const $ = (id) => document.getElementById(id);
const hud = { hp: $('hp'), hpfill: $('hpfill'), mag: $('mag'), res: $('res'), wname: $('wname'), score: $('score'), feed: $('feed'),
  hit: $('hit'), vign: $('vignette'), scope: $('scope'), reload: $('reload'), dead: $('dead'), overlay: $('overlay'), weapons: $('weapons') };
function updateHud() {
  hud.hp.textContent = Math.max(0, Math.ceil(player.hp));
  hud.hpfill.style.width = Math.max(0, player.hp) + '%';
  hud.hpfill.style.background = player.hp > 50 ? '#3dff8b' : player.hp > 25 ? '#ffd23d' : '#ff3b4e';
  hud.mag.textContent = weaponState[cur].ammo;
  hud.wname.textContent = WEAPONS[cur].name;
  $('sK').textContent = player.kills; $('sD').textContent = player.deaths;
  hud.weapons.innerHTML = WEAPONS.map((w, i) => `<em class="${i === cur ? 'on' : ''}">${i + 1} ${w.name}</em>`).join('');
}
// ---------- minimap (top left) ----------
// North-up radar. Enemies show only while in your line of sight, or briefly after they fire.
const MINI = { size: 180, pad: 8, revealMs: 2000, everyMs: 50 };
const miniCanvas = document.getElementById('minimap');
const mini = miniCanvas.getContext('2d');
const miniDpr = Math.min(devicePixelRatio, 2);
miniCanvas.width = miniCanvas.height = MINI.size * miniDpr;
const miniStatic = document.createElement('canvas');
miniStatic.width = miniStatic.height = MINI.size * miniDpr;
const toMini = (v) => MINI.pad + ((v + ARENA) / (ARENA * 2)) * (MINI.size - MINI.pad * 2);
function drawMiniStatic() {
  const g = miniStatic.getContext('2d');
  g.setTransform(miniDpr, 0, 0, miniDpr, 0, 0);
  g.clearRect(0, 0, MINI.size, MINI.size);
  g.fillStyle = 'rgba(255,255,255,0.05)';
  g.fillRect(toMini(-ARENA), toMini(-ARENA), toMini(ARENA) - toMini(-ARENA), toMini(ARENA) - toMini(-ARENA));
  for (const b of boxes) {
    const tall = b.top > 2.5;
    g.fillStyle = tall ? 'rgba(210,216,228,0.75)' : 'rgba(150,158,172,0.5)';
    g.fillRect(toMini(b.minX), toMini(b.minZ), Math.max(1, toMini(b.maxX) - toMini(b.minX)), Math.max(1, toMini(b.maxZ) - toMini(b.minZ)));
  }
}
drawMiniStatic();
let miniT = 0;
const _miniEye = new THREE.Vector3(), _miniTgt = new THREE.Vector3();
function enemyVisible(e, now) {
  if (now - (e.firedAt || 0) < MINI.revealMs) return true;
  _miniEye.set(player.pos.x, player.pos.y + EYE, player.pos.z);
  _miniTgt.set(e.pos.x, e.pos.y + 1.5, e.pos.z);
  return _miniEye.distanceTo(_miniTgt) < 60 && lineOfSight(_miniEye, _miniTgt);
}
function drawMinimap(now) {
  if (now - miniT < MINI.everyMs) return;
  miniT = now;
  const g = mini;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, miniCanvas.width, miniCanvas.height);
  g.drawImage(miniStatic, 0, 0);
  g.setTransform(miniDpr, 0, 0, miniDpr, 0, 0);
  // enemies
  const enemies = mode === 'match' ? remotes.values() : mode === 'bots' ? bots : [];
  for (const e of enemies) {
    if (!e.alive || !enemyVisible(e, now)) continue;
    const fired = now - (e.firedAt || 0) < 400;
    g.fillStyle = '#ff2e44';
    g.shadowColor = '#ff2e44'; g.shadowBlur = fired ? 10 : 4;
    g.beginPath(); g.arc(toMini(e.pos.x), toMini(e.pos.z), fired ? 4.5 : 3.5, 0, Math.PI * 2); g.fill();
  }
  g.shadowBlur = 0;
  // you: view cone + arrow
  const px = toMini(player.pos.x), pz = toMini(player.pos.z);
  const ang = Math.atan2(-Math.cos(player.yaw), -Math.sin(player.yaw)); // forward (-sin yaw, -cos yaw) in screen space
  const half = THREE.MathUtils.degToRad(camera.fov * camera.aspect * 0.5);
  const cone = g.createRadialGradient(px, pz, 0, px, pz, 46);
  cone.addColorStop(0, 'rgba(255,255,255,0.28)'); cone.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = cone;
  g.beginPath(); g.moveTo(px, pz); g.arc(px, pz, 46, ang - Math.min(half, 1.2), ang + Math.min(half, 1.2)); g.closePath(); g.fill();
  g.save(); g.translate(px, pz); g.rotate(ang);
  g.fillStyle = player.dead ? '#777' : '#ffffff';
  g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(7, 0); g.lineTo(-5, 4.5); g.lineTo(-2.5, 0); g.lineTo(-5, -4.5); g.closePath(); g.stroke(); g.fill();
  g.restore();
}

// ---------- damage numbers ----------
// Pop out of the hit point, drift up and sideways, fade. Positions are re-projected every frame so they stay attached to the world.
const dmgLayer = document.getElementById('dmgLayer');
const dmgNums = [];
const _dmgProj = new THREE.Vector3();
function spawnDamage(point, amount, head) {
  if (!settings.dmgNumbers) return;
  const el = document.createElement('div');
  el.className = 'dmg' + (head ? ' head' : '');
  el.textContent = Math.round(amount);
  dmgLayer.append(el);
  dmgNums.push({ el, pos: point.clone(), t: 0, life: head ? 0.95 : 0.8, dx: (Math.random() - 0.5) * 50, rise: 38 + Math.random() * 18 });
  if (dmgNums.length > 24) dmgNums.shift().el.remove();
}
function updateDamageNumbers(dt) {
  for (let i = dmgNums.length - 1; i >= 0; i--) {
    const d = dmgNums[i];
    d.t += dt;
    const k = d.t / d.life;
    if (k >= 1) { d.el.remove(); dmgNums.splice(i, 1); continue; }
    _dmgProj.copy(d.pos).project(camera);
    if (_dmgProj.z > 1) { d.el.style.opacity = 0; continue; } // behind the camera
    const e = 1 - Math.pow(1 - k, 3);
    const x = (_dmgProj.x * 0.5 + 0.5) * innerWidth + d.dx * e;
    const y = (-_dmgProj.y * 0.5 + 0.5) * innerHeight - d.rise * e;
    const pop = k < 0.12 ? 1.6 - (k / 0.12) * 0.6 : 1; // punch in, settle to 1
    d.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${pop})`;
    d.el.style.opacity = k > 0.55 ? 1 - (k - 0.55) / 0.45 : 1;
  }
}
function clearDamageNumbers() { for (const d of dmgNums) d.el.remove(); dmgNums.length = 0; }

// ---------- kill feed (top right) ----------
const FEED_MAX = 6, FEED_MS = 6000;
const WEAPON_ICONS = [
  // rifle
  '<svg viewBox="0 0 64 20"><path d="M2 7h40l4-3h12v5h4v3h-8l-2 2H34l-3 6h-7l2-6H14l-4 4H4l2-4H2Z" fill="currentColor"/></svg>',
  // pistol
  '<svg viewBox="0 0 40 20"><path d="M3 4h32v6h-17l-2 2h-3l-3 7H4l3-8H3Z" fill="currentColor"/></svg>',
  // sniper
  '<svg viewBox="0 0 80 20"><path d="M2 8h52l3-2h20v3h-20v3H40l-4 7h-6l2-7H16l-5 5H5l2-5H2Z M22 3h14v3H22Z" fill="currentColor"/></svg>',
  // shotgun
  '<svg viewBox="0 0 64 20"><path d="M2 6h46v4H2Z M30 11h16v4H30Z M8 10h18l-2 3h-6l-4 6H8l3-6H8Z M48 6h12v3H48Z" fill="currentColor"/></svg>',
];
const HEADSHOT_ICON = '<svg class="hs" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="10" cy="10" r="2.4" fill="currentColor"/><path d="M10 0v5M10 15v5M0 10h5M15 10h5" stroke="currentColor" stroke-width="2"/></svg>';
function pushFeed(el) {
  hud.feed.prepend(el);
  while (hud.feed.children.length > FEED_MAX) hud.feed.lastChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, FEED_MS);
}
/** killer/victim are display names; mine: 'killer' | 'victim' | null highlights your own kills and deaths */
function killFeed({ killer, victim, w = 0, head = false, mine = null }) {
  const el = document.createElement('div');
  el.className = 'kill' + (mine ? ` mine ${mine}` : '');
  el.innerHTML = `<span class="who${mine === 'killer' ? ' you' : ''}">${esc(killer)}</span>` +
    `<span class="weapon">${WEAPON_ICONS[w] || WEAPON_ICONS[0]}</span>${head ? HEADSHOT_ICON : ''}` +
    `<span class="who${mine === 'victim' ? ' you' : ''}">${esc(victim)}</span>`;
  pushFeed(el);
}
// ---------- killstreaks ----------
// The server is authoritative online (it sends streak/multi/ended with each kill); Practice tracks the same numbers locally.
const MULTI_WINDOW = 4; // seconds, matches MATCH.multiKillWindowMs on the server
const MULTI_NAMES = { 2: 'DOUBLE KILL', 3: 'TRIPLE KILL', 4: 'QUAD KILL' };
const STREAK_NAMES = { 3: 'KILLING SPREE', 5: 'RAMPAGE', 7: 'DOMINATING', 10: 'UNSTOPPABLE', 15: 'GODLIKE' };
const multiName = (n) => (n >= 5 ? 'MEGA KILL' : MULTI_NAMES[n]);
const streakName = (n) => STREAK_NAMES[n] || (n > 15 && n % 5 === 0 ? 'LEGENDARY' : null);
const streakTier = (n) => (n >= 10 ? 2 : n >= 5 ? 1 : 0);
const local = { streak: 0, multi: 0, lastKillAt: -99 }; // Practice mode only

const annEl = $('announce');
let annQueue = [], annBusy = false;
function announce(title, sub, tier) {
  annQueue.push({ title, sub, tier });
  if (annQueue.length > 3) annQueue.shift(); // don't fall far behind a frantic fight
  if (!annBusy) nextAnnouncement();
}
function nextAnnouncement() {
  const a = annQueue.shift();
  if (!a) { annBusy = false; return; }
  annBusy = true;
  annEl.className = ''; void annEl.offsetWidth; // restart the CSS animation
  annEl.innerHTML = `<div class="a-title">${a.title}</div>${a.sub ? `<div class="a-sub">${a.sub}</div>` : ''}`;
  annEl.className = 'on t' + a.tier;
  sfx.streak(a.tier);
  setTimeout(nextAnnouncement, 1500);
}
function clearAnnouncements() { annQueue = []; annBusy = false; annEl.className = ''; local.streak = local.multi = 0; local.lastKillAt = -99; }

/** One kill, from either mode. streak/multi belong to the killer; ended is the victim's lost streak. */
function onStreakKill({ killer, victim, streak, multi, ended, mine }) {
  if (mine === 'killer') {
    const m = multi >= 2 ? multiName(multi) : null, st = streakName(streak);
    if (ended >= 3) announce('SHUTDOWN', `You ended ${esc(victim)}'s ${ended}-kill streak`, 1);
    if (m && st) announce(m, `${st} · ${streak} kills`, Math.max(streakTier(streak), multi >= 3 ? 1 : 0));
    else if (m) announce(m, '', multi >= 4 ? 2 : multi >= 3 ? 1 : 0);
    else if (st) announce(st, `${streak} kills in a row`, streakTier(streak));
  } else {
    const st = streakName(streak);
    if (st) feed(`<b>${esc(killer)}</b> is on a <span class="streak">${st}</span> (${streak})`);
    if (multi >= 3) feed(`<b>${esc(killer)}</b> got a <span class="streak">${multiName(multi)}</span>`);
  }
  if (ended >= 3 && mine !== 'killer') feed(`<b>${esc(killer)}</b> ended ${mine === 'victim' ? 'your' : `<b>${esc(victim)}</b>'s`} ${ended}-kill streak`);
}

function feed(text) {
  const el = document.createElement('div'); el.className = 'sys'; el.innerHTML = text;
  pushFeed(el);
}
let hitTimer;
function hitmarker(head) {
  hud.hit.className = 'on' + (head ? ' head' : '');
  clearTimeout(hitTimer); hitTimer = setTimeout(() => (hud.hit.className = ''), 90);
}
function hurtFlash() { hud.vign.classList.add('hurt'); setTimeout(() => hud.vign.classList.remove('hurt'), 120); }

// ---------- bots ----------
const botMatBody = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
// ---------- enemy name + health tags ----------
// A sprite above each enemy's head. It's part of the 3D scene, so walls hide it like they hide the enemy.
// The bar animates: the red/green fill snaps down quickly, a white "ghost" chunk drains after it.
const TAG_W = 256, TAG_H = 80;
function makeTag(name) {
  const canvas = document.createElement('canvas');
  canvas.width = TAG_W; canvas.height = TAG_H;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(1.5, 1.5 * TAG_H / TAG_W, 1);
  sprite.position.y = 2.25;
  const tag = { sprite, canvas, ctx: canvas.getContext('2d'), tex, name, hp: 100, shown: 100, ghost: 100, ghostHold: 0 };
  drawTag(tag);
  return tag;
}
function drawTag(tag) {
  const g = tag.ctx, W = TAG_W;
  g.clearRect(0, 0, W, TAG_H);
  g.font = '700 26px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(tag.name, W / 2, 30);
  g.fillStyle = '#fff'; g.fillText(tag.name, W / 2, 30);
  const bx = 28, by = 44, bw = W - 56, bh = 16;
  g.fillStyle = 'rgba(8,10,14,.75)'; g.fillRect(bx - 3, by - 3, bw + 6, bh + 6);
  g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(bx, by, bw, bh);
  // recent-damage trail: dim red, so it never reads as health
  g.fillStyle = 'rgba(255,46,68,.35)'; g.fillRect(bx, by, bw * Math.max(0, tag.ghost) / 100, bh);
  const pct = Math.max(0, tag.shown) / 100, real = tag.hp / 100;
  const color = real > 0.6 ? '#3dff8b' : real > 0.3 ? '#ffd23d' : '#ff2e44';
  g.fillStyle = color; g.fillRect(bx, by, bw * pct, bh);
  g.fillStyle = 'rgba(0,0,0,.35)'; // segment ticks every 25 hp
  for (let i = 1; i < 4; i++) g.fillRect(bx + (bw * i) / 4 - 1, by, 2, bh);
  g.font = '800 15px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
  g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.9)'; g.strokeText(Math.ceil(tag.hp), W / 2, by + bh / 2 + 1);
  g.fillStyle = '#fff'; g.fillText(Math.ceil(tag.hp), W / 2, by + bh / 2 + 1);
  tag.tex.needsUpdate = true;
}
function setTagName(tag, name) { tag.name = name; drawTag(tag); }
function updateTag(tag, hp, dt) {
  hp = Math.max(0, Math.min(100, hp));
  const changed = hp !== tag.hp;
  if (hp > tag.hp) { tag.shown = tag.ghost = hp; } // respawned: jump up
  else if (hp < tag.hp) tag.ghostHold = 0.35;        // took damage: hold the trail briefly
  tag.hp = hp;
  if (changed) drawTag(tag);
  const before = tag.shown + tag.ghost * 1000;
  tag.shown += (hp - tag.shown) * Math.min(1, dt * 18);
  if (tag.ghostHold > 0) tag.ghostHold -= dt;
  else tag.ghost += (tag.shown - tag.ghost) * Math.min(1, dt * 5);
  if (Math.abs(tag.shown - hp) < 0.2) tag.shown = hp;
  if (Math.abs(tag.ghost - tag.shown) < 0.2) tag.ghost = tag.shown;
  if (tag.shown + tag.ghost * 1000 !== before) drawTag(tag);
}
function updateEnemyTags(dt) {
  const enemies = mode === 'match' ? remotes.values() : mode === 'bots' ? bots : [];
  for (const e of enemies) {
    e.tag.sprite.visible = e.alive;
    if (e.alive) updateTag(e.tag, e.hp, dt);
  }
}

const FIGURE_COLORS = [0xd9473f, 0xd98a3f, 0xb43fd9, 0x3fa3d9, 0x3fd98a, 0xd9d03f];
function makeBot(i) {
  const g = new THREE.Group();
  const color = FIGURE_COLORS[i % 6];
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, 0.3), botMatBody(0x222831)); legs.position.y = 0.4;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.75, 0.38), botMatBody(color)); body.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), botMatBody(0xf2c9a0)); head.position.y = 1.7;
  const gunM = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.5), botMatBody(0x15171c)); gunM.position.set(0.3, 1.2, -0.3);
  [legs, body, head, gunM].forEach(m => (m.castShadow = true));
  body.userData = { head: false }; head.userData = { head: true }; legs.userData = { head: false };
  g.add(legs, body, head, gunM);
  scene.add(g);
  const bot = { id: i, group: g, hitMeshes: [legs, body, head], pos: g.position, hp: 100, alive: true, yaw: 0, strafe: 1, strafeT: 0, shootCd: 1 + Math.random(), respawnT: 0, deathT: 0, name: 'BOT-' + (i + 1) };
  [legs, body, head].forEach(m => (m.userData.bot = bot));
  bot.tag = makeTag(bot.name);
  g.add(bot.tag.sprite);
  return bot;
}
function spawnPoint(avoid) {
  for (let tries = 0; tries < 50; tries++) {
    const x = (Math.random() * 2 - 1) * (ARENA - 3), z = (Math.random() * 2 - 1) * (ARENA - 3);
    if (blocked(x, z, 0, 0.8)) continue;
    if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < 18) continue;
    return new THREE.Vector3(x, 0, z);
  }
  return new THREE.Vector3(0, 0, -24);
}
function respawnBot(b) {
  b.pos.copy(spawnPoint(player.pos)); b.hp = 100; b.alive = true; b.group.visible = true;
  b.group.rotation.set(0, 0, 0); b.shootCd = 1 + Math.random();
}
for (let i = 0; i < BOT_COUNT; i++) { const b = makeBot(i); bots.push(b); respawnBot(b); }

const ray = new THREE.Raycaster();
function lineOfSight(from, to) {
  const dir = to.clone().sub(from); const dist = dir.length(); dir.normalize();
  ray.set(from, dir); ray.far = dist;
  return ray.intersectObjects(wallMeshes, false).length === 0;
}
function addTracer(a, b, color = 0xffe9a0, life = 0.07) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true }));
  scene.add(line); tracers.push({ line, life, max: life });
}
function impact(p, n) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true }));
  m.position.copy(p).addScaledVector(n, 0.02); scene.add(m); tracers.push({ mesh: m, life: 0.25, max: 0.25 });
}

const _eye = new THREE.Vector3(), _tgt = new THREE.Vector3();
function updateBots(dt) {
  for (const b of bots) {
    if (!b.alive) {
      b.deathT += dt;
      b.group.rotation.x = Math.min(Math.PI / 2, b.deathT * 5) * -1;
      b.respawnT -= dt;
      if (b.deathT > 1.2) b.group.visible = false;
      if (b.respawnT <= 0 && !gameOver) respawnBot(b);
      continue;
    }
    if (player.dead) { b.group.rotation.y += dt * 0.5; continue; }
    const dx = player.pos.x - b.pos.x, dz = player.pos.z - b.pos.z, dist = Math.hypot(dx, dz);
    _eye.set(b.pos.x, 1.6, b.pos.z); _tgt.set(player.pos.x, player.pos.y + 1.3, player.pos.z);
    const los = dist < 45 && lineOfSight(_eye, _tgt);
    const want = Math.atan2(-dx, -dz);
    let diff = ((want - b.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    b.yaw += diff * Math.min(1, dt * 7);
    b.group.rotation.y = b.yaw;

    b.strafeT -= dt; if (b.strafeT <= 0) { b.strafe = Math.random() < 0.5 ? -1 : 1; b.strafeT = 0.8 + Math.random() * 1.6; }
    const sp = 3.6;
    let fx = 0, fz = 0; // movement dir
    const nx = dx / (dist || 1), nz = dz / (dist || 1);
    if (!los || dist > 14) { fx += nx; fz += nz; }
    else if (dist < 7) { fx -= nx * 0.6; fz -= nz * 0.6; }
    if (los) { fx += -nz * b.strafe * 0.9; fz += nx * b.strafe * 0.9; }
    const fl = Math.hypot(fx, fz) || 1;
    const sx = (fx / fl) * sp * dt, sz = (fz / fl) * sp * dt;
    const px = b.pos.x, pz = b.pos.z;
    moveWithCollision(b.pos, sx, sz, 0.45);
    if (Math.abs(b.pos.x - px) + Math.abs(b.pos.z - pz) < Math.abs(sx) + Math.abs(sz) - 0.001) b.strafe *= -1; // bumped: flip direction
    // separate from other bots
    for (const o of bots) if (o !== b && o.alive) {
      const ox = b.pos.x - o.pos.x, oz = b.pos.z - o.pos.z, od = Math.hypot(ox, oz);
      if (od < 1 && od > 0.001) moveWithCollision(b.pos, (ox / od) * dt * 2, (oz / od) * dt * 2, 0.45);
    }

    b.shootCd -= dt;
    if (los && dist < 40 && b.shootCd <= 0) {
      b.shootCd = 0.55 + Math.random() * 0.5;
      sfx.botShot(); b.firedAt = performance.now();
      const chance = Math.max(0.12, 0.5 - dist * 0.012);
      const hit = Math.random() < chance;
      const end = _tgt.clone();
      if (!hit) end.add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 2));
      addTracer(new THREE.Vector3(b.pos.x, 1.3, b.pos.z), end, 0xff6b6b, 0.08);
      if (hit) damagePlayer(9 + Math.random() * 4, b);
    }
  }
}

function damagePlayer(amount, from) {
  if (player.dead || gameOver) return;
  player.hp -= amount; hurtFlash(); sfx.hurt();
  if (player.hp <= 0) {
    player.dead = true; player.deaths++; player.respawnT = RESPAWN_SECONDS; showDead(from.name, from);
    killFeed({ killer: from.name, victim: 'You', w: 0, mine: 'victim' });
    from.streak = (from.streak || 0) + 1;
    onStreakKill({ killer: from.name, victim: 'You', streak: from.streak, multi: 1, ended: local.streak, mine: 'victim' });
    local.streak = local.multi = 0;
    if (ads) ads = false;
  }
  updateHud();
}

// ---------- shooting ----------
const _dir = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3(), _origin = new THREE.Vector3();
const _aim = new THREE.Vector3();
function fire() {
  const w = WEAPONS[cur], st = weaponState[cur];
  if (fireCd > 0 || reloadT > 0 || player.dead || gunLower > 0.05) return;
  if (st.ammo <= 0) { startReload(); return; }
  st.ammo--; fireCd = w.rate; sfx.shot(w);
  const moving = Math.hypot(player.vel.x, player.vel.z) > 1;
  let spread = ads ? w.adsSpread : w.spread;
  if (moving) spread += 0.012; if (!player.grounded) spread += 0.05;

  camera.getWorldDirection(_aim);
  _right.crossVectors(_aim, camera.up).normalize(); _up.crossVectors(_right, _aim).normalize();
  camera.getWorldPosition(_origin);
  const targets = [...wallMeshes];
  if (online) { for (const r of remotes.values()) if (r.alive) targets.push(...r.hitMeshes); }
  else for (const b of bots) if (b.alive) targets.push(...b.hitMeshes);
  const muzzle = _origin.clone().addScaledVector(_aim, 0.8).add(new THREE.Vector3(0, -0.12, 0));
  const tracerFrom = ads ? _origin.clone().add(new THREE.Vector3(0, -0.05, 0)).addScaledVector(_aim, 0.6) : muzzle;
  const pellets = w.pellets || 1, range = w.range || 150;
  const struck = new Map(); // enemy -> { body, head, point }: one hit message per enemy per shot
  let firstEnd = null;
  for (let i = 0; i < pellets; i++) {
    const a = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * spread; // even spread over a disc
    _dir.copy(_aim).addScaledVector(_right, Math.cos(a) * rad).addScaledVector(_up, Math.sin(a) * rad).normalize();
    ray.set(_origin, _dir); ray.far = range;
    const h = ray.intersectObjects(targets, false)[0];
    const end = h ? h.point : _origin.clone().addScaledVector(_dir, Math.min(range, 100));
    firstEnd ??= end;
    addTracer(tracerFrom, end, 0xffe9a0, pellets > 1 ? 0.05 : 0.07);
    if (!h) continue;
    const enemy = h.object.userData.bot;
    if (!enemy) { impact(h.point, h.face.normal); continue; }
    const hit = struck.get(enemy) || { body: 0, head: 0, point: h.point };
    if (h.object.userData.head) hit.head++; else hit.body++;
    struck.set(enemy, hit);
  }
  for (const [enemy, hit] of struck) {
    const head = hit.head > 0, dmg = w.dmg * (hit.body + hit.head * 2); // same formula the server applies
    hitmarker(head); head ? sfx.head() : sfx.hit();
    spawnDamage(hit.point, dmg, head);
    if (enemy.isRemote) net({ t: 'hit', id: enemy.id, w: cur, head, n: hit.body, hn: hit.head });
    else damageBot(enemy, dmg, head);
  }
  if (online) net({ t: 'shoot', w: cur, ex: +firstEnd.x.toFixed(2), ey: +firstEnd.y.toFixed(2), ez: +firstEnd.z.toFixed(2) });

  kick = 1; recoilPitch += w.kick * (ads ? 0.6 : 1);
  player.pitch += w.kick * (ads ? 0.5 : 1);
  player.yaw += (Math.random() - 0.5) * w.kick * 0.5;
  flash.intensity = w.pellets ? 9 : 6;
  if (w.pellets && st.ammo > 0) { pumpT = 0; setTimeout(sfx.pump, 160); }
  if (st.ammo === 0) startReload();
  updateHud();
}
function damageBot(bot, dmg, head) {
  bot.hp -= dmg;
  if (bot.hp > 0) return;
  bot.hp = 0; bot.alive = false; bot.deathT = 0; bot.respawnT = 3; player.kills++;
  killFeed({ killer: 'You', victim: bot.name, w: cur, head, mine: 'killer' });
  const now = performance.now() / 1000;
  local.multi = now - local.lastKillAt <= MULTI_WINDOW ? local.multi + 1 : 1; local.lastKillAt = now; local.streak++;
  const ended = bot.streak || 0; bot.streak = 0;
  onStreakKill({ killer: 'You', victim: bot.name, streak: local.streak, multi: local.multi, ended, mine: 'killer' });
  if (player.kills >= WIN_KILLS) endGame();
}
function startReload() {
  const w = WEAPONS[cur];
  if (reloadT > 0 || weaponState[cur].ammo === w.mag) return;
  reloadT = w.reload; ads = false; sfx.reload(); hud.reload.classList.add('on');
}
function switchWeapon(i) {
  if (i === cur || player.dead) return;
  cur = i; reloadT = 0; ads = false; hud.reload.classList.remove('on');
  updateHud(); // the model swaps when the old gun is fully lowered (see frame)
}
function endGame() {
  gameOver = true;
  resultsActions = { primary: startBots, secondary: () => { mode = 'menu'; show('menu'); } };
  const rows = [{ name: me.name || 'You', kills: player.kills, deaths: player.deaths }, ...bots.map((b) => ({ name: b.name, kills: '–', deaths: '–' }))];
  showResults({ eyebrow: 'PRACTICE COMPLETE', title: 'VICTORY', win: true, sub: `You reached ${WIN_KILLS} kills`, rows, primary: 'PLAY AGAIN', secondary: 'MAIN MENU' });
}
function refillAmmo() {
  weaponState.forEach((s, i) => (s.ammo = WEAPONS[i].mag));
  reloadT = 0; fireCd = 0; ads = false; hud.reload.classList.remove('on');
}
function resetGame() {
  player.kills = player.deaths = 0; gameOver = false;
  clearAnnouncements(); bots.forEach((b) => (b.streak = 0));
  respawnPlayer(); bots.forEach(respawnBot); updateHud();
}
function respawnPlayer() {
  player.pos.copy(spawnPoint(null)); player.vel.set(0, 0, 0); player.hp = 100; player.dead = false;
  refillAmmo();
  // move bots that are camping the spawn, but keep their health: moving must never heal them
  for (const b of bots) if (b.alive && Math.hypot(b.pos.x - player.pos.x, b.pos.z - player.pos.z) < 12) b.pos.copy(spawnPoint(player.pos));
  hideDead(); updateHud();
}

// ---------- input ----------
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  keys[e.code] = true;
  if (e.code === 'KeyR') startReload();
  if (e.code === 'Digit1') switchWeapon(0);
  if (e.code === 'Digit2') switchWeapon(1);
  if (e.code === 'Digit3') switchWeapon(2);
  if (e.code === 'Digit4') switchWeapon(3);
});
addEventListener('keyup', (e) => (keys[e.code] = false));
addEventListener('mousedown', (e) => {
  if (!locked) return;
  if (e.button === 0) { mouseDown = true; justPressed = true; }
  if (e.button === 2 && reloadT <= 0 && !player.dead) ads = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; if (e.button === 2) ads = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => { if (locked) switchWeapon((cur + (e.deltaY > 0 ? 1 : WEAPONS.length - 1)) % WEAPONS.length); });
addEventListener('mousemove', (e) => {
  if (!locked) return;
  const sens = (ads ? (WEAPONS[cur].scope ? 0.0006 : 0.0012) : 0.0022) * settings.sens;
  player.yaw -= e.movementX * sens;
  player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * sens, -1.5, 1.5);
});
// ---------- screens ----------
// mode: menu | lobby | joining | match | bots | results
let mode = 'menu', fallbackLock = false;
const SCREENS = { menu: 'scrMenu', lobby: 'scrLobby', joining: 'scrJoining', pause: 'scrPause', results: 'scrResults' };
const playing = () => mode === 'match' || mode === 'bots';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function show(screen) {
  for (const [k, id] of Object.entries(SCREENS)) $(id).classList.toggle('on', k === screen);
  hud.overlay.style.display = screen ? 'flex' : 'none';
  hud.overlay.classList.toggle('clear', screen === 'pause');
  $('hud').style.display = screen && screen !== 'pause' ? 'none' : 'block'; // HUD only in-game
}
// ---------- death sequence ----------
// Fall with a bounce, roll to the side, then turn to face the killer while the world fades to grey.
const RESPAWN_SECONDS = 2.5;
const death = { t: 0, roll: 0.6, killer: null, startYaw: 0, startPitch: 0 };
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
function easeOutBounce(x) {
  const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
}
const angleLerp = (a, b, t) => a + ((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI) * t;

/** @param {string} by killer's name  @param {{pos: THREE.Vector3}|null} killer entity to look at */
function showDead(by, killer = null) {
  Object.assign(death, { t: 0, killer, roll: Math.random() < 0.5 ? -0.55 : 0.55, startYaw: player.yaw, startPitch: player.pitch });
  $('deadBy').innerHTML = by ? `Eliminated by <b>${esc(by)}</b>` : '';
  hud.dead.style.setProperty('--respawn', RESPAWN_SECONDS + 's');
  hud.dead.classList.remove('on'); void hud.dead.offsetWidth; // restart CSS animations
  hud.dead.classList.add('on');
  document.body.classList.add('is-dead');
  hurtFlash(); sfx.death();
}
function hideDead({ fade = true } = {}) {
  const wasDead = hud.dead.classList.contains('on');
  hud.dead.classList.remove('on');
  document.body.classList.remove('is-dead');
  if (fade && wasDead) { const f = $('spawnFade'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }
}
/** Camera pose while dead; returns null when alive. */
function deathCamera(dt) {
  if (!player.dead) return null;
  death.t += dt;
  const t = death.t;
  const fall = easeOutBounce(Math.min(1, t / 0.75));
  const drop = (EYE - 0.32) * fall;
  const roll = death.roll * easeOutCubic(Math.min(1, t / 0.6));
  let yaw = death.startYaw, pitch = death.startPitch + (-0.15 - death.startPitch) * easeOutCubic(Math.min(1, t / 0.6));
  const k = death.killer;
  if (k && k.pos) { // kill cam: after the fall, turn towards the killer and keep tracking them
    const turn = easeInOut(Math.min(1, Math.max(0, (t - 0.45) / 0.9)));
    const dx = k.pos.x - player.pos.x, dz = k.pos.z - player.pos.z;
    const wantYaw = Math.atan2(-dx, -dz);
    const camY = player.pos.y + EYE - drop;
    const wantPitch = Math.atan2(k.pos.y + 1.5 - camY, Math.hypot(dx, dz) || 1);
    yaw = angleLerp(death.startYaw, wantYaw, turn);
    pitch = pitch + (wantPitch - pitch) * turn;
  }
  return { drop, roll, yaw, pitch };
}

// ---------- pointer lock ----------
function lockPointer() {
  audio().resume();
  // Fallback for embedded/preview contexts where pointer lock is unavailable: play without it (Esc pauses).
  const fallback = () => { fallbackLock = true; locked = true; onLockChange(); };
  try { Promise.resolve(renderer.domElement.requestPointerLock()).catch(fallback); } catch { fallback(); }
}
function onLockChange() {
  if (locked) { if (playing()) show(null); return; }
  mouseDown = false; ads = false; for (const k in keys) keys[k] = false;
  if (playing()) { $('quit').textContent = mode === 'match' ? 'LEAVE MATCH' : 'QUIT TO MENU'; $('pauseNote').hidden = mode !== 'match'; show('pause'); }
}
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === renderer.domElement; fallbackLock = false; onLockChange(); });
addEventListener('keydown', (e) => { if (e.code === 'Escape' && fallbackLock && locked) { fallbackLock = false; locked = false; onLockChange(); } });

// ---------- networking ----------
const statusEl = $('status'), nameEl = $('name');
nameEl.value = localStorage.getItem('hardline-name') || '';
const WS_URL = import.meta.env.VITE_WS_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:8080`;
const HTTP_URL = WS_URL.replace(/^ws/, 'http');
let me = { name: '', profile: null }, lobbyState = { online: [], matches: [] }, matchEndsAt = 0, closingOnPurpose = false;
function net(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }

function connect() {
  statusEl.textContent = 'Connecting…';
  closingOnPurpose = false;
  ws = new WebSocket(WS_URL);
  ws.onopen = () => net({ t: 'hello', name: nameEl.value.trim() || 'Player' });
  ws.onmessage = (e) => { try { onMessage(JSON.parse(e.data)); } catch (err) { console.error(err); } };
  ws.onerror = () => { statusEl.textContent = `Could not reach the game server. Try again in a moment.`; };
  ws.onclose = () => {
    const wasIn = myId !== null;
    ws = null; myId = null; cleanupMatch();
    if (closingOnPurpose) return;
    if (mode !== 'bots' && mode !== 'menu') { mode = 'menu'; document.exitPointerLock(); show('menu'); }
    if (wasIn) statusEl.textContent = 'Disconnected from server.';
  };
}
function disconnect() { if (ws) { closingOnPurpose = true; ws.close(); } }

function cleanupMatch() {
  online = false;
  for (const id of [...remotes.keys()]) removeRemote(id);
  board = []; hideDead({ fade: false }); clearDamageNumbers(); $('board').style.display = 'none';
}

function onMessage(m) {
  const inMatch = mode === 'match';
  switch (m.t) {
    case 'hello':
      myId = m.id; me.name = m.name; me.profile = m.profile;
      $('chatLog').innerHTML = ''; m.chat.forEach(addChat);
      renderProfile(); statusEl.textContent = '';
      if (mode === 'menu') { mode = 'lobby'; show('lobby'); }
      break;
    case 'lobby': lobbyState = m; renderLobby(); break;
    case 'chat': addChat(m); break;
    case 'lobbyReturn': me.profile = m.profile; renderProfile(); break;
    case 'error':
      addChat({ text: m.message, sys: true });
      if (mode === 'menu') statusEl.textContent = m.message;
      if (mode === 'joining') { mode = 'lobby'; document.exitPointerLock(); show('lobby'); }
      break;
    case 'matchStart': startOnlineMatch(m); break;
    case 'matchEnd': if (inMatch) showOnlineResults(m); break;
    default: if (inMatch) onMatchMessage(m);
  }
}

function startOnlineMatch(m) {
  cleanupMatch();
  mode = 'match'; online = true; myId = m.id; clearAnnouncements();
  bots.forEach((b) => { b.alive = false; b.group.visible = false; });
  m.players.forEach(addRemote);
  board = m.scores; renderBoard();
  player.pos.set(m.spawn.x, 0, m.spawn.z); player.vel.set(0, 0, 0); player.hp = 100; player.dead = false; hideDead({ fade: false });
  player.yaw = Math.atan2(m.spawn.x, m.spawn.z); player.pitch = 0; // face the centre
  refillAmmo();
  matchEndsAt = Date.now() + m.msLeft;
  hud.score.classList.remove('bots');
  updateHud();
  if (locked) show(null); else onLockChange();
}

function onMatchMessage(m) {
  switch (m.t) {
    case 'respawn':
      if (m.id === myId) {
        player.pos.set(m.x, 0, m.z); player.vel.set(0, 0, 0); player.hp = 100; player.dead = false;
        refillAmmo();
        hideDead(); updateHud();
      } else { const r = remotes.get(m.id); if (r) { r.alive = true; r.deathT = 0; r.hp = 100; r.group.visible = true; r.group.rotation.set(0, 0, 0); r.pos.set(m.x, 0, m.z); r.t.set(m.x, 0, m.z); } }
      break;
    case 'join': addRemote({ id: m.id, name: m.name, alive: true, x: m.x, z: m.z }); feed(`<b>${esc(m.name)}</b> joined`); break;
    case 'leave': { const r = remotes.get(m.id); if (r) feed(`<b>${esc(r.name)}</b> left`); removeRemote(m.id); break; }
    case 's':
      for (const [id, x, y, z, yaw, , , hp] of m.p) { const r = remotes.get(id); if (r && r.alive) { r.t.set(x, y, z); r.ty = yaw; if (hp !== undefined) r.hp = hp; } }
      break;
    case 'shoot': {
      const r = remotes.get(m.id); if (!r) break;
      r.firedAt = performance.now();
      const from = new THREE.Vector3(r.pos.x, r.pos.y + 1.3, r.pos.z);
      addTracer(from, new THREE.Vector3(m.ex, m.ey, m.ez), 0xffb86b, 0.07);
      if (from.distanceTo(camera.position) < 40) { const rw = WEAPONS[m.w] || WEAPONS[0]; rw.scope || rw.pellets ? sfx.shot(rw) : sfx.botShot(); }
      break;
    }
    case 'damage': player.hp = m.hp; hurtFlash(); sfx.hurt(); updateHud(); break;
    case 'kill': {
      const mine = m.killer === myId ? 'killer' : m.victim === myId ? 'victim' : null;
      killFeed({ killer: nameOf(m.killer), victim: nameOf(m.victim), w: m.w, head: m.head, mine });
      onStreakKill({ killer: nameOf(m.killer), victim: nameOf(m.victim), streak: m.streak || 0, multi: m.multi || 0, ended: m.ended || 0, mine });
      if (m.victim === myId) { player.dead = true; player.hp = 0; ads = false; showDead(nameOf(m.killer), remotes.get(m.killer)); updateHud(); }
      else { const r = remotes.get(m.victim); if (r) { r.alive = false; r.deathT = 0; r.hp = 0; } }
      break;
    }
    case 'scores': board = m.s; renderBoard(); break;
  }
}

// ---------- remote players ----------
function addRemote(info) {
  if (remotes.has(info.id)) return;
  const r = makeBot(info.id); r.isRemote = true; r.name = info.name; r.id = info.id;
  r.alive = !!info.alive; r.group.visible = r.alive;
  r.pos.set(info.x || 0, info.y || 0, info.z || 0); r.t = r.pos.clone(); r.ty = info.yaw || 0;
  r.hp = info.hp ?? 100;
  setTagName(r.tag, info.name);
  remotes.set(info.id, r);
}
function removeRemote(id) { const r = remotes.get(id); if (r) { scene.remove(r.group); remotes.delete(id); } }
function updateRemotes(dt) {
  const k = Math.min(1, dt * 14);
  for (const r of remotes.values()) {
    if (r.alive) {
      r.pos.lerp(r.t, k);
      const d = ((r.ty - r.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; r.yaw += d * k;
      r.group.rotation.set(0, r.yaw, 0);
    } else {
      r.deathT += dt; r.group.rotation.x = -Math.min(Math.PI / 2, r.deathT * 5);
      if (r.deathT > 1.2) r.group.visible = false;
    }
  }
}
const nameOf = (id) => (id === myId ? 'You' : remotes.get(id)?.name || '???');

// ---------- rendering of menus ----------
function renderBoard() {
  const rows = [...board].sort((a, b) => b.k - a.k || a.d - b.d);
  $('board').innerHTML = '<h3>SCOREBOARD</h3><table><tr><th>#</th><th>PLAYER</th><th>K</th><th>D</th></tr>' +
    rows.map((p, i) => `<tr class="${p.id === myId ? 'me' : ''}"><td>${i + 1}</td><td>${esc(p.name)}</td><td>${p.k}</td><td>${p.d}</td></tr>`).join('') + '</table>';
  const mine = board.find((p) => p.id === myId);
  if (mine) { player.kills = mine.k; player.deaths = mine.d; updateHud(); }
}
function renderProfile() {
  const p = me.profile || {};
  const k = p.kills || 0, d = p.deaths || 0;
  $('tK').textContent = k; $('tD').textContent = d;
  const stats = [['KILLS', k], ['DEATHS', d], ['K/D', d ? (k / d).toFixed(2) : k.toFixed(2)], ['HEADSHOTS', p.headshots || 0], ['WINS', p.wins || 0], ['BEST STREAK', p.bestStreak || 0]];
  $('myStats').innerHTML = stats.map(([l, v]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('') +
    (me.name === 'Player' ? '<p class="muted" style="grid-column:1/-1;font-size:13px">Enter a name on the main menu to save your stats.</p>' : '');
}
function renderLobby() {
  const { online: list, matches } = lobbyState;
  $('onlineCount').textContent = list.length;
  $('onlineList').innerHTML = list.map((p) => `<li class="${p.name === me.name ? 'me' : ''}"><span class="dot ${p.inMatch ? 'busy' : ''}"></span>${esc(p.name)}<span class="tag">${p.inMatch ? 'IN MATCH' : 'LOBBY'}</span></li>`).join('');
  $('matchCount').textContent = matches.length;
  $('matchList').innerHTML = matches.length
    ? matches.map((m) => `<div class="match"><div class="info"><div class="name">ARENA #${m.id}</div>
        <div class="meta">${m.players}/${m.max} players · ${fmtTime(m.msLeft)} left${m.leader ? ` · leader ${esc(m.leader)}` : ''}</div>
        <div class="bar"><i style="width:${(m.players / m.max) * 100}%"></i></div></div>
        <button class="btn small" data-join="${m.id}" ${m.players >= m.max ? 'disabled' : ''}>JOIN</button></div>`).join('')
    : '<div class="empty">No matches running. Hit START MATCH to open an arena.</div>';
  $('lobbyWho').textContent = `Playing as ${me.name}`;
}
function addChat(m) {
  const log = $('chatLog'), d = document.createElement('div');
  d.className = 'm' + (m.sys ? ' sys' : '');
  if (!m.sys) { const b = document.createElement('b'); b.textContent = m.name; d.append(b); }
  d.append(document.createTextNode(m.text));
  log.append(d);
  while (log.children.length > 100) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
}

function showOnlineResults(m) {
  resultsActions = { primary: goLobby };
  const won = m.winner && m.winner === me.name;
  showResults({
    eyebrow: { kills: 'KILL LIMIT REACHED', time: 'TIME UP', shutdown: 'SERVER RESTARTING' }[m.reason] || 'MATCH OVER',
    title: won ? 'VICTORY' : 'MATCH OVER', win: won,
    sub: m.winner ? `${m.winner} wins the match` : 'No winner',
    rows: m.results, primary: 'BACK TO LOBBY', secondary: null,
  });
}
let resultsActions = {};
function showResults({ eyebrow, title, win, sub, rows, primary, secondary }) {
  cleanupMatch();
  mode = 'results';
  document.exitPointerLock();
  $('resReason').textContent = eyebrow;
  $('resTitle').textContent = title; $('resTitle').className = win ? 'win' : '';
  $('resWinner').textContent = sub;
  $('resTable').innerHTML = '<tr><th>#</th><th>PLAYER</th><th>K</th><th>D</th><th>HS</th></tr>' +
    rows.map((r, i) => `<tr class="${r.name === me.name ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.kills}</td><td>${r.deaths}</td><td>${r.headshots ?? '–'}</td></tr>`).join('');
  $('resPrimary').textContent = primary;
  $('resSecondary').hidden = !secondary; if (secondary) $('resSecondary').textContent = secondary;
  show('results');
}

// ---------- menu actions ----------
function goMenu() { disconnect(); cleanupMatch(); mode = 'menu'; document.exitPointerLock(); show('menu'); }
function goLobby() { mode = 'lobby'; document.exitPointerLock(); renderLobby(); show('lobby'); }
function enterMatch(matchId) {
  lockPointer();
  mode = 'joining'; show('joining');
  net(matchId ? { t: 'joinMatch', matchId } : { t: 'play' });
}
function startBots() {
  disconnect(); cleanupMatch();
  mode = 'bots'; me.name = nameEl.value.trim() || 'You';
  hud.score.classList.add('bots');
  resetGame(); lockPointer();
}

$('playOnline').addEventListener('click', () => {
  localStorage.setItem('hardline-name', nameEl.value.trim());
  if (ws && ws.readyState === 1) return goLobby();
  connect();
});
nameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('playOnline').click(); });
$('playBots').addEventListener('click', startBots);
$('leaveLobby').addEventListener('click', goMenu);
$('startMatch').addEventListener('click', () => enterMatch(null));
$('matchList').addEventListener('click', (e) => { const b = e.target.closest('[data-join]'); if (b && !b.disabled) enterMatch(+b.dataset.join); });
$('chatForm').addEventListener('submit', (e) => { e.preventDefault(); const v = $('chatInput').value.trim(); if (v) net({ t: 'chat', text: v }); $('chatInput').value = ''; });
$('resume').addEventListener('click', lockPointer);
$('quit').addEventListener('click', () => {
  if (mode === 'match') { net({ t: 'leaveMatch' }); cleanupMatch(); goLobby(); }
  else { hideDead({ fade: false }); player.dead = false; mode = 'menu'; show('menu'); }
});
$('resPrimary').addEventListener('click', () => { if (resultsActions.primary) resultsActions.primary(); else if (ws) goLobby(); else { mode = 'menu'; show('menu'); } });
$('resSecondary').addEventListener('click', () => resultsActions.secondary?.());

// top bar: leaderboard, settings, fullscreen
function openModal(id) { $(id).hidden = false; }
document.querySelectorAll('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) m.hidden = true; }));
$('btnLeaderboard').addEventListener('click', async () => {
  openModal('mdlLeaderboard');
  const t = $('lbTable'); t.innerHTML = '<tr><td class="muted">Loading…</td></tr>';
  try {
    const rows = await (await fetch(HTTP_URL + '/leaderboard')).json();
    t.innerHTML = rows.length
      ? '<tr><th>#</th><th>PLAYER</th><th>K</th><th>D</th><th>HS</th><th>W</th></tr>' + rows.map((r, i) => `<tr class="${r.name === me.name ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.kills || 0}</td><td>${r.deaths || 0}</td><td>${r.headshots || 0}</td><td>${r.wins || 0}</td></tr>`).join('')
      : '<tr><td class="muted">No games recorded yet.</td></tr>';
  } catch { t.innerHTML = '<tr><td class="muted">Leaderboard unavailable (server offline).</td></tr>'; }
});
$('btnSettings').addEventListener('click', () => openModal('mdlSettings'));
$('btnFullscreen').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()));
for (const [id, key, fmt] of [['setSens', 'sens', (v) => v.toFixed(2) + '×'], ['setFov', 'fov', (v) => v + '°'], ['setVol', 'vol', (v) => Math.round(v * 100) + '%']]) {
  const input = $(id), out = $('o' + id.slice(3));
  input.value = settings[key]; out.textContent = fmt(settings[key]);
  input.addEventListener('input', () => { settings[key] = +input.value; out.textContent = fmt(settings[key]); saveSettings(); });
}

$('setDmg').checked = settings.dmgNumbers;
$('setDmg').addEventListener('change', () => { settings.dmgNumbers = $('setDmg').checked; saveSettings(); if (!settings.dmgNumbers) clearDamageNumbers(); });

addEventListener('keydown', (e) => { if (e.code === 'Tab' && mode === 'match') { e.preventDefault(); $('board').style.display = 'block'; } });
addEventListener('keyup', (e) => { if (e.code === 'Tab') $('board').style.display = 'none'; });
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
show('menu');

// ---------- player update ----------
function updatePlayer(dt) {
  if (player.dead) {
    if (!online) { player.respawnT -= dt; if (player.respawnT <= 0) respawnPlayer(); }
    return;
  }
  const w = WEAPONS[cur];
  const fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), side = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const sprint = keys.ShiftLeft && fwd > 0 && !ads;
  const speed = (sprint ? 9.5 : 6.5) * (ads ? (w.scope ? 0.4 : 0.6) : 1);
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  let wx = -sin * fwd + cos * side, wz = -cos * fwd - sin * side;
  const wl = Math.hypot(wx, wz); if (wl > 0) { wx /= wl; wz /= wl; }
  const accel = player.grounded ? 14 : 3;
  player.vel.x += (wx * speed - player.vel.x) * Math.min(1, accel * dt);
  player.vel.z += (wz * speed - player.vel.z) * Math.min(1, accel * dt);
  if (keys.Space && player.grounded) { player.vel.y = JUMP; player.grounded = false; }
  player.vel.y -= GRAVITY * dt;

  moveWithCollision(player.pos, player.vel.x * dt, player.vel.z * dt, PLAYER_R);
  player.pos.y += player.vel.y * dt;
  const g = groundAt(player.pos.x, player.pos.z, player.pos.y - player.vel.y * dt, PLAYER_R);
  if (player.pos.y <= g) { player.pos.y = g; player.vel.y = 0; player.grounded = true; } else player.grounded = false;
  player.pos.x = THREE.MathUtils.clamp(player.pos.x, -ARENA + 1, ARENA - 1);
  player.pos.z = THREE.MathUtils.clamp(player.pos.z, -ARENA + 1, ARENA - 1);

  // weapons
  fireCd -= dt;
  if (reloadT > 0) { reloadT -= dt; if (reloadT <= 0) { weaponState[cur].ammo = w.mag; hud.reload.classList.remove('on'); updateHud(); } }
  if (locked && (w.auto ? mouseDown : justPressed)) fire();
  justPressed = false;
  recoilPitch *= Math.pow(0.0005, dt);
}

// ---------- main loop ----------
const clock = new THREE.Clock();
let bob = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (locked && playing()) { updatePlayer(dt); if (mode === 'bots') updateBots(dt); }
  if (online) { updateRemotes(dt); sendT -= dt; if (sendT <= 0) { sendT = 0.05; if (!player.dead) net({ t: 'state', x: +player.pos.x.toFixed(2), y: +player.pos.y.toFixed(2), z: +player.pos.z.toFixed(2), yaw: +player.yaw.toFixed(3), pitch: +player.pitch.toFixed(3), w: cur }); } }

  const w = WEAPONS[cur];
  const targetFov = ads ? w.fov : settings.fov;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 14); camera.updateProjectionMatrix();
  const scoped = ads && w.scope && camera.fov < 30;
  hud.scope.style.display = scoped ? 'block' : 'none';
  gun.visible = !scoped && (!player.dead || death.t < 0.5);
  document.getElementById('crosshair').style.display = scoped || player.dead ? 'none' : 'block';

  if (mode === 'match') { const ms = matchEndsAt - Date.now(); const el = $('sTime'); el.textContent = fmtTime(ms); el.classList.toggle('low', ms < 60000); }
  if (!playing()) { // menus: slow orbit over the arena
    const t = performance.now() / 1000 * 0.06;
    camera.position.set(Math.sin(t) * 40, 17, Math.cos(t) * 40); camera.lookAt(0, 1, 0);
    gun.visible = false;
    renderer.render(scene, camera); requestAnimationFrame(frame); return;
  }
  bob += Math.hypot(player.vel.x, player.vel.z) * dt * 1.6;
  const walking = player.grounded && Math.hypot(player.vel.x, player.vel.z) > 1;
  const dc = deathCamera(dt);
  if (dc) {
    camera.position.set(player.pos.x, player.pos.y + EYE - dc.drop, player.pos.z);
    camera.rotation.set(dc.pitch, dc.yaw, dc.roll);
  } else {
    camera.position.set(player.pos.x, player.pos.y + EYE + (walking ? Math.sin(bob * 2) * 0.03 : 0), player.pos.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
  }

  kick = Math.max(0, kick - dt * 9);
  const gp = ads ? GUN_ADS : GUN_HIP;
  gun.position.lerp(gp, Math.min(1, dt * 16));
  gun.position.z += kick * 0.05; gun.rotation.x = kick * 0.08 + (reloadT > 0 ? -0.6 : 0);
  gun.position.y += walking && !ads ? Math.sin(bob * 2) * 0.006 : 0;
  if (player.dead) { const d = easeOutCubic(Math.min(1, death.t / 0.5)); gun.position.y -= d * 0.45; gun.rotation.x -= d * 0.9; gun.rotation.z = d * 0.6; }
  else gun.rotation.z = 0;

  // weapon switch: lower the old gun, swap the model out of sight, raise the new one
  const swapping = shownModel !== cur;
  gunLower = swapping ? Math.min(1, gunLower + dt / SWITCH_DOWN) : Math.max(0, gunLower - dt / SWITCH_UP);
  if (swapping && gunLower >= 1) { applyModel(cur); sfx.equip(); }
  const e = swapping ? easeInOut(gunLower) : easeOutCubic(gunLower); // raise decelerates into place
  gunRig.position.set(0.04 * e, -0.3 * e, 0.05 * e);
  gunRig.rotation.set(-0.55 * e, 0.15 * e, 0.35 * e);

  // shotgun pump: back then forward, 0.15s after the shot
  pumpT += dt;
  const pk = pumpT > 0.15 && pumpT < 0.5 ? Math.sin(((pumpT - 0.15) / 0.35) * Math.PI) : 0;
  pump.position.z = -0.32 + pk * 0.09; gun.rotation.z += pk * 0.08;
  flash.intensity *= 0.6;

  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i]; t.life -= dt;
    const o = Math.max(0, t.life / t.max);
    if (t.line) t.line.material.opacity = o; else t.mesh.material.opacity = o;
    if (t.life <= 0) { const obj = t.line || t.mesh; scene.remove(obj); obj.geometry.dispose(); obj.material.dispose(); tracers.splice(i, 1); }
  }

  updateEnemyTags(dt);
  updateDamageNumbers(dt);
  drawMinimap(performance.now());
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
applyModel(0);
updateHud();
frame();

// expose for debugging
window.__game = { player, bots, remotes, camera, WEAPONS, weaponState };
