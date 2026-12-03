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

// ---------- audio ----------
let actx;
function audio() { return actx || (actx = new (window.AudioContext || window.webkitAudioContext)()); }
function noise(dur, vol, freq) {
  const a = audio(), n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const s = a.createBufferSource(); s.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = a.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(a.destination); s.start();
}
function tick(freq, dur = 0.07, vol = 0.12) {
  const a = audio(), o = a.createOscillator(), g = a.createGain();
  o.frequency.value = freq; o.type = 'square'; g.gain.setValueAtTime(vol, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + dur);
}
const sfx = {
  shot: (w) => noise(w.scope ? 0.35 : 0.12, w.scope ? 0.6 : 0.35, w.scope ? 1800 : 3500),
  botShot: () => noise(0.08, 0.1, 2500),
  hit: () => tick(900), head: () => tick(1500, 0.12, 0.18), hurt: () => noise(0.15, 0.4, 600),
  reload: () => { tick(300, 0.05); setTimeout(() => tick(450, 0.05), 400); },
};

// ---------- viewmodel ----------
const gun = new THREE.Group();
const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.5), new THREE.MeshStandardMaterial({ color: 0x2b2f3a }));
const gunBarrel = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.3), new THREE.MeshStandardMaterial({ color: 0x15171c }));
gunBarrel.position.set(0, 0.02, -0.35);
const flash = new THREE.PointLight(0xffc36b, 0, 6); flash.position.set(0, 0.02, -0.7);
gun.add(gunBody, gunBarrel, flash);
camera.add(gun);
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
  hud.score.innerHTML = `KILLS ${player.kills} &nbsp;·&nbsp; DEATHS ${player.deaths}`;
  hud.weapons.innerHTML = WEAPONS.map((w, i) => `<em class="${i === cur ? 'on' : ''}">${i + 1} ${w.name}</em>`).join('');
}
function feed(text, head) {
  const d = document.createElement('div'); d.innerHTML = text + (head ? ' <span class="hs">◎ HEADSHOT</span>' : '');
  hud.feed.prepend(d); setTimeout(() => d.remove(), 4000);
}
let hitTimer;
function hitmarker(head) {
  hud.hit.className = 'on' + (head ? ' head' : '');
  clearTimeout(hitTimer); hitTimer = setTimeout(() => (hud.hit.className = ''), 90);
}
function hurtFlash() { hud.vign.classList.add('hurt'); setTimeout(() => hud.vign.classList.remove('hurt'), 120); }

// ---------- bots ----------
const botMatBody = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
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
      sfx.botShot();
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
    player.dead = true; player.deaths++; player.respawnT = 2.5; hud.dead.style.display = 'flex';
    feed(`<b>${from.name}</b> eliminated you`);
    if (ads) ads = false;
  }
  updateHud();
}

// ---------- shooting ----------
const _dir = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3(), _origin = new THREE.Vector3();
function fire() {
  const w = WEAPONS[cur], st = weaponState[cur];
  if (fireCd > 0 || reloadT > 0 || player.dead) return;
  if (st.ammo <= 0) { startReload(); return; }
  st.ammo--; fireCd = w.rate; sfx.shot(w);
  const moving = Math.hypot(player.vel.x, player.vel.z) > 1;
  let spread = ads ? w.adsSpread : w.spread;
  if (moving) spread += 0.012; if (!player.grounded) spread += 0.05;

  camera.getWorldDirection(_dir);
  _right.crossVectors(_dir, camera.up).normalize(); _up.crossVectors(_right, _dir).normalize();
  _dir.addScaledVector(_right, (Math.random() - 0.5) * 2 * spread).addScaledVector(_up, (Math.random() - 0.5) * 2 * spread).normalize();
  camera.getWorldPosition(_origin);
  ray.set(_origin, _dir); ray.far = 150;
  const targets = [...wallMeshes];
  if (online) { for (const r of remotes.values()) if (r.alive) targets.push(...r.hitMeshes); }
  else for (const b of bots) if (b.alive) targets.push(...b.hitMeshes);
  const hits = ray.intersectObjects(targets, false);
  const muzzle = _origin.clone().addScaledVector(_dir, 0.8).add(new THREE.Vector3(0, -0.12, 0));
  if (hits.length) {
    const h = hits[0], bot = h.object.userData.bot;
    addTracer(ads ? _origin.clone().add(new THREE.Vector3(0, -0.05, 0)).addScaledVector(_dir, 0.6) : muzzle, h.point);
    if (bot && bot.isRemote) {
      const head = h.object.userData.head;
      hitmarker(head); head ? sfx.head() : sfx.hit();
      net({ t: 'hit', id: bot.id, w: cur, head });
    } else if (bot) {
      const head = h.object.userData.head;
      const dmg = w.dmg * (head ? 2 : 1);
      bot.hp -= dmg; hitmarker(head); head ? sfx.head() : sfx.hit();
      if (bot.hp <= 0) {
        bot.alive = false; bot.deathT = 0; bot.respawnT = 3; player.kills++;
        feed(`You ▸ <b>${bot.name}</b>`, head);
        if (player.kills >= WIN_KILLS) endGame();
      }
    } else impact(h.point, h.face.normal);
  } else addTracer(muzzle, _origin.clone().addScaledVector(_dir, 100));
  if (online) {
    const e = hits.length ? hits[0].point : _origin.clone().addScaledVector(_dir, 100);
    net({ t: 'shoot', w: cur, ex: +e.x.toFixed(2), ey: +e.y.toFixed(2), ez: +e.z.toFixed(2) });
  }

  kick = 1; recoilPitch += w.kick * (ads ? 0.6 : 1);
  player.pitch += w.kick * (ads ? 0.5 : 1);
  player.yaw += (Math.random() - 0.5) * w.kick * 0.5;
  flash.intensity = 6;
  if (st.ammo === 0) startReload();
  updateHud();
}
function startReload() {
  const w = WEAPONS[cur];
  if (reloadT > 0 || weaponState[cur].ammo === w.mag) return;
  reloadT = w.reload; ads = false; sfx.reload(); hud.reload.classList.add('on');
}
function switchWeapon(i) {
  if (i === cur || player.dead) return;
  cur = i; reloadT = 0; fireCd = 0.25; ads = false; hud.reload.classList.remove('on');
  gunBody.material.color.setHex(WEAPONS[i].color);
  gunBody.scale.z = WEAPONS[i].len / 0.5; gunBarrel.position.z = -0.1 - WEAPONS[i].len * 0.5;
  updateHud();
}
function endGame() {
  gameOver = true; document.exitPointerLock();
  hud.overlay.querySelector('h1').innerHTML = 'YOU <b>WIN</b>';
  hud.overlay.querySelector('p').innerHTML = `${player.kills} kills · ${player.deaths} deaths<br>Click to play again`;
  hud.overlay.querySelector('.btn').textContent = 'PLAY AGAIN';
}
function resetGame() {
  player.kills = player.deaths = 0; gameOver = false;
  for (const w of weaponState) w.ammo = WEAPONS[weaponState.indexOf(w)].mag;
  respawnPlayer(); bots.forEach(respawnBot); updateHud();
}
function respawnPlayer() {
  player.pos.copy(spawnPoint(null)); player.vel.set(0, 0, 0); player.hp = 100; player.dead = false;
  for (const b of bots) if (b.alive && Math.hypot(b.pos.x - player.pos.x, b.pos.z - player.pos.z) < 12) { respawnBot(b); }
  hud.dead.style.display = 'none'; updateHud();
}

// ---------- input ----------
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyR') startReload();
  if (e.code === 'Digit1') switchWeapon(0);
  if (e.code === 'Digit2') switchWeapon(1);
  if (e.code === 'Digit3') switchWeapon(2);
});
addEventListener('keyup', (e) => (keys[e.code] = false));
addEventListener('mousedown', (e) => {
  if (!locked) return;
  if (e.button === 0) { mouseDown = true; justPressed = true; }
  if (e.button === 2 && reloadT <= 0 && !player.dead) ads = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; if (e.button === 2) ads = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => { if (locked) switchWeapon((cur + (e.deltaY > 0 ? 1 : 2)) % 3); });
addEventListener('mousemove', (e) => {
  if (!locked) return;
  const sens = ads ? (WEAPONS[cur].scope ? 0.0006 : 0.0012) : 0.0022;
  player.yaw -= e.movementX * sens;
  player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * sens, -1.5, 1.5);
});
// ---------- networking ----------
const statusEl = $('status'), nameEl = $('name');
nameEl.value = localStorage.getItem('hardline-name') || '';
const WS_URL = import.meta.env.VITE_WS_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:8080`;
const HTTP_URL = WS_URL.replace(/^ws/, 'http');
async function loadLeaderboard() {
  try {
    const rows = await (await fetch(HTTP_URL + '/leaderboard')).json();
    if (!rows.length) { $('lb').innerHTML = ''; return; }
    const esc = (s) => String(s).replace(/[<>&"]/g, '');
    $('lb').innerHTML = '<h3>ALL-TIME TOP 10</h3>' + rows.map((r, i) => `<div><span>${i + 1}. ${esc(r.name)}</span><span>${r.kills || 0} K · ${r.headshots || 0} HS</span></div>`).join('');
  } catch { $('lb').innerHTML = ''; }
}
loadLeaderboard();
function net(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }

function addRemote(info) {
  if (remotes.has(info.id)) return;
  const r = makeBot(info.id); r.isRemote = true; r.name = info.name; r.id = info.id;
  r.alive = !!info.alive; r.group.visible = r.alive;
  r.pos.set(info.x || 0, info.y || 0, info.z || 0); r.t = r.pos.clone(); r.ty = info.yaw || 0;
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d'); g.font = 'bold 34px monospace'; g.textAlign = 'center';
  g.lineWidth = 6; g.strokeStyle = '#000'; g.strokeText(info.name, 128, 42); g.fillStyle = '#fff'; g.fillText(info.name, 128, 42);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
  sp.scale.set(1.6, 0.4, 1); sp.position.y = 2.3; r.group.add(sp);
  remotes.set(info.id, r);
}
function removeRemote(id) { const r = remotes.get(id); if (r) { scene.remove(r.group); remotes.delete(id); } }
function updateRemotes(dt) {
  const k = Math.min(1, dt * 14);
  for (const r of remotes.values()) {
    if (r.alive) {
      r.pos.lerp(r.t, k);
      let d = ((r.ty - r.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; r.yaw += d * k;
      r.group.rotation.set(0, r.yaw, 0);
    } else {
      r.deathT += dt; r.group.rotation.x = -Math.min(Math.PI / 2, r.deathT * 5);
      if (r.deathT > 1.2) r.group.visible = false;
    }
  }
}
function renderBoard() {
  const rows = [...board].sort((a, b) => b.k - a.k || a.d - b.d);
  $('board').innerHTML = '<table><tr><th>PLAYER</th><th>K</th><th>D</th></tr>' +
    rows.map(p => `<tr class="${p.id === myId ? 'me' : ''}"><td>${p.name.replace(/[<>&]/g, '')}</td><td>${p.k}</td><td>${p.d}</td></tr>`).join('') + '</table>';
  const me = board.find(p => p.id === myId);
  if (me) { player.kills = me.k; player.deaths = me.d; updateHud(); }
}
const nameOf = (id) => (id === myId ? 'You' : remotes.get(id)?.name || '???');
let bannerT;
function banner(text, ms) { hud.dead.textContent = text; hud.dead.style.display = 'flex'; clearTimeout(bannerT); bannerT = setTimeout(() => { if (!player.dead) hud.dead.style.display = 'none'; hud.dead.textContent = 'YOU DIED'; }, ms); }

function onMessage(m) {
  switch (m.t) {
    case 'welcome':
      myId = m.id; board = m.scores; m.players.forEach(addRemote); renderBoard();
      player.pos.set(m.spawn.x, 0, m.spawn.z); player.vel.set(0, 0, 0); player.hp = 100; player.dead = false; updateHud();
      statusEl.textContent = ''; break;
    case 'respawn':
      if (m.id === myId) {
        player.pos.set(m.x, 0, m.z); player.vel.set(0, 0, 0); player.hp = 100; player.dead = false; reloadT = 0;
        weaponState.forEach((s, i) => (s.ammo = WEAPONS[i].mag)); hud.reload.classList.remove('on');
        hud.dead.style.display = 'none'; updateHud();
      } else { const r = remotes.get(m.id); if (r) { r.alive = true; r.deathT = 0; r.group.visible = true; r.group.rotation.set(0, 0, 0); r.pos.set(m.x, 0, m.z); r.t.set(m.x, 0, m.z); } }
      break;
    case 'join': addRemote({ id: m.id, name: m.name, alive: true, x: m.x, z: m.z }); feed(`<b>${m.name}</b> joined`); break;
    case 'leave': { const r = remotes.get(m.id); if (r) feed(`<b>${r.name}</b> left`); removeRemote(m.id); break; }
    case 's':
      for (const [id, x, y, z, yaw] of m.p) { const r = remotes.get(id); if (r && r.alive) { r.t.set(x, y, z); r.ty = yaw; } }
      break;
    case 'shoot': {
      const r = remotes.get(m.id); if (!r) break;
      const from = new THREE.Vector3(r.pos.x, r.pos.y + 1.3, r.pos.z);
      addTracer(from, new THREE.Vector3(m.ex, m.ey, m.ez), 0xffb86b, 0.07);
      if (from.distanceTo(camera.position) < 40) (WEAPONS[m.w] || WEAPONS[0]).scope ? sfx.shot(WEAPONS[2]) : sfx.botShot();
      break;
    }
    case 'damage': player.hp = m.hp; hurtFlash(); sfx.hurt(); updateHud(); break;
    case 'kill': {
      feed(`<b>${nameOf(m.killer)}</b> ▸ <b>${nameOf(m.victim)}</b>`, m.head);
      if (m.victim === myId) { player.dead = true; player.hp = 0; ads = false; hud.dead.textContent = 'YOU DIED'; hud.dead.style.display = 'flex'; updateHud(); }
      else { const r = remotes.get(m.victim); if (r) { r.alive = false; r.deathT = 0; } }
      break;
    }
    case 'scores': board = m.s; renderBoard(); break;
    case 'round': banner(`${m.winner.toUpperCase()} WINS`, 5000); break;
    case 'full': statusEl.textContent = 'Server full'; break;
  }
}
function connect() {
  statusEl.textContent = 'Connecting…';
  ws = new WebSocket(WS_URL);
  ws.onopen = () => net({ t: 'join', name: nameEl.value.trim() || 'Player' });
  ws.onmessage = (e) => { try { onMessage(JSON.parse(e.data)); } catch (err) { console.error(err); } };
  ws.onclose = () => {
    if (!online) return;
    online = false; if (myId !== null) statusEl.textContent = 'Disconnected from server';
    locked = false; hud.overlay.style.display = 'flex'; document.exitPointerLock(); cleanupOnline();
  };
  ws.onerror = () => { statusEl.textContent = `Could not reach server (${WS_URL}). Run: npm run server`; };
  online = true;
}
function cleanupOnline() {
  for (const id of [...remotes.keys()]) removeRemote(id);
  ws = null; myId = null; board = []; hud.dead.style.display = 'none';
}
function goOffline() { if (ws) { const w = ws; online = false; w.close(); cleanupOnline(); } }

function lockPointer() {
  audio().resume();
  // Fallback for embedded/preview contexts where pointer lock is unavailable: play without it.
  const fallback = () => { locked = true; hud.overlay.style.display = 'none'; };
  try { Promise.resolve(renderer.domElement.requestPointerLock()).catch(fallback); } catch { fallback(); }
}
$('playOnline').addEventListener('click', () => {
  localStorage.setItem('hardline-name', nameEl.value.trim());
  bots.forEach(b => { b.alive = false; b.group.visible = false; });
  if (!online) { player.kills = player.deaths = 0; player.dead = false; player.hp = 100; connect(); updateHud(); }
  lockPointer();
});
$('playBots').addEventListener('click', () => {
  if (online || ws) { goOffline(); resetGame(); } else if (gameOver) resetGame();
  statusEl.textContent = '';
  lockPointer();
});
addEventListener('keydown', (e) => { if (e.code === 'Tab') { e.preventDefault(); if (online) { $('board').style.display = 'block'; } } });
addEventListener('keyup', (e) => { if (e.code === 'Tab') $('board').style.display = 'none'; });
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === renderer.domElement;
  hud.overlay.style.display = locked ? 'none' : 'flex';
  if (!locked) loadLeaderboard();
  if (!locked) { mouseDown = false; ads = false; for (const k in keys) keys[k] = false; }
});
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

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
  if (locked) { updatePlayer(dt); if (!online) updateBots(dt); }
  if (online) { updateRemotes(dt); sendT -= dt; if (sendT <= 0) { sendT = 0.05; if (!player.dead) net({ t: 'state', x: +player.pos.x.toFixed(2), y: +player.pos.y.toFixed(2), z: +player.pos.z.toFixed(2), yaw: +player.yaw.toFixed(3), pitch: +player.pitch.toFixed(3), w: cur }); } }

  const w = WEAPONS[cur];
  const targetFov = ads ? w.fov : 80;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 14); camera.updateProjectionMatrix();
  const scoped = ads && w.scope && camera.fov < 30;
  hud.scope.style.display = scoped ? 'block' : 'none';
  gun.visible = !scoped && !player.dead;
  document.getElementById('crosshair').style.display = scoped ? 'none' : 'block';

  bob += Math.hypot(player.vel.x, player.vel.z) * dt * 1.6;
  const walking = player.grounded && Math.hypot(player.vel.x, player.vel.z) > 1;
  camera.position.set(player.pos.x, player.pos.y + EYE + (walking ? Math.sin(bob * 2) * 0.03 : 0) - (player.dead ? 1.2 : 0), player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, player.dead ? 0.8 : 0);

  kick = Math.max(0, kick - dt * 9);
  const gp = ads ? GUN_ADS : GUN_HIP;
  gun.position.lerp(gp, Math.min(1, dt * 16));
  gun.position.z += kick * 0.05; gun.rotation.x = kick * 0.08 + (reloadT > 0 ? -0.6 : 0);
  gun.position.y += walking && !ads ? Math.sin(bob * 2) * 0.006 : 0;
  flash.intensity *= 0.6;

  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i]; t.life -= dt;
    const o = Math.max(0, t.life / t.max);
    if (t.line) t.line.material.opacity = o; else t.mesh.material.opacity = o;
    if (t.life <= 0) { const obj = t.line || t.mesh; scene.remove(obj); obj.geometry.dispose(); obj.material.dispose(); tracers.splice(i, 1); }
  }

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
switchWeapon(0); gunBody.scale.z = WEAPONS[0].len / 0.5;
updateHud();
frame();

// expose for debugging
window.__game = { player, bots, remotes, camera, WEAPONS, weaponState };
