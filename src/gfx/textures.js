// Procedural textures drawn on canvases: no image assets to download.
import * as THREE from 'three';

let maxAniso = 4;
export const setMaxAnisotropy = (n) => { maxAniso = n; };

function canvas(size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  return [c, c.getContext('2d')];
}
function toTexture(c, { repeat = true, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}
// deterministic noise so the map looks the same for everyone
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }
function speckle(g, size, rand, count, alpha, light = false) {
  for (let i = 0; i < count; i++) {
    const v = light ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${rand() * alpha})`;
    const s = rand() * 2.2 + 0.5;
    g.fillRect(rand() * size, rand() * size, s, s);
  }
}
function blotches(g, size, rand, count, alpha, radius) {
  for (let i = 0; i < count; i++) {
    const x = rand() * size, y = rand() * size, r = radius * (0.4 + rand());
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = rand() > 0.5;
    grd.addColorStop(0, dark ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha * 0.6})`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

/** Polished concrete slabs, 4 tiles per texture (one texture = 16 m). */
export function concreteFloor() {
  const S = 1024, [c, g] = canvas(S), rand = rng(7);
  g.fillStyle = '#7d828a'; g.fillRect(0, 0, S, S);
  blotches(g, S, rand, 90, 0.09, 140);
  speckle(g, S, rand, 26000, 0.18);
  speckle(g, S, rand, 9000, 0.12, true);
  const T = S / 4;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { // per-slab tone variation
    g.fillStyle = `rgba(${rand() > 0.5 ? '255,255,255' : '0,0,0'},${rand() * 0.05})`;
    g.fillRect(i * T, j * T, T, T);
  }
  g.fillStyle = 'rgba(20,22,26,.75)'; // expansion joints
  for (let i = 0; i <= 4; i++) { g.fillRect(i * T - 2, 0, 4, S); g.fillRect(0, i * T - 2, S, 4); }
  g.fillStyle = 'rgba(255,255,255,.08)';
  for (let i = 0; i <= 4; i++) { g.fillRect(i * T + 2, 0, 1, S); g.fillRect(0, i * T + 2, S, 1); }
  return toTexture(c);
}

/** Painted arena markings, drawn once over the whole floor (not repeated). */
export function floorMarkings(arenaHalf) {
  const S = 2048, [c, g] = canvas(S), m = S / (arenaHalf * 2), cx = S / 2;
  const at = (v) => cx + v * m;
  g.lineCap = 'butt';
  // centre ring around the platform
  g.strokeStyle = 'rgba(255,46,68,.85)'; g.lineWidth = 0.35 * m;
  g.beginPath(); g.arc(cx, cx, 5.2 * m, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 0.12 * m;
  g.beginPath(); g.arc(cx, cx, 6 * m, 0, Math.PI * 2); g.stroke();
  // lanes
  g.setLineDash([1.5 * m, 1 * m]); g.lineWidth = 0.15 * m; g.strokeStyle = 'rgba(255,255,255,.45)';
  for (const [x1, y1, x2, y2] of [[0, -6, 0, -arenaHalf + 2], [0, 6, 0, arenaHalf - 2], [-6, 0, -arenaHalf + 2, 0], [6, 0, arenaHalf - 2, 0]]) {
    g.beginPath(); g.moveTo(at(x1), at(y1)); g.lineTo(at(x2), at(y2)); g.stroke();
  }
  g.setLineDash([]);
  // boundary stripe
  g.strokeStyle = 'rgba(255,200,40,.7)'; g.lineWidth = 0.25 * m;
  const b = arenaHalf - 1.4; g.strokeRect(at(-b), at(-b), 2 * b * m, 2 * b * m);
  // hatched corner zones
  g.save();
  for (const [sx, sy] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) {
    const x = at(sx * (arenaHalf - 5)), y = at(sy * (arenaHalf - 5)), r = 3.2 * m;
    g.beginPath(); g.rect(x - r, y - r, r * 2, r * 2); g.save(); g.clip();
    g.strokeStyle = 'rgba(255,200,40,.35)'; g.lineWidth = 0.3 * m;
    for (let k = -2 * r; k < 2 * r; k += 0.9 * m) { g.beginPath(); g.moveTo(x + k - r, y - r); g.lineTo(x + k + r, y + r); g.stroke(); }
    g.restore();
    g.strokeStyle = 'rgba(255,200,40,.6)'; g.lineWidth = 0.1 * m; g.strokeRect(x - r, y - r, r * 2, r * 2);
  }
  g.restore();
  // wear: erase paint in random spots
  const rand = rng(31);
  g.globalCompositeOperation = 'destination-out';
  speckle(g, S, rand, 40000, 0.6);
  blotches(g, S, rand, 60, 0.5, 60);
  g.globalCompositeOperation = 'source-over';
  return toTexture(c, { repeat: false });
}

/** Steel wall panels (one texture = 4 m), used with world-scaled UVs. */
export function metalPanels() {
  const S = 512, [c, g] = canvas(S), rand = rng(13);
  g.fillStyle = '#8b9099'; g.fillRect(0, 0, S, S);
  blotches(g, S, rand, 40, 0.08, 90);
  speckle(g, S, rand, 9000, 0.12);
  const pw = S / 4, ph = S / 2;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    const x = i * pw, y = j * ph;
    const grd = g.createLinearGradient(x, y, x, y + ph);
    grd.addColorStop(0, 'rgba(255,255,255,.07)'); grd.addColorStop(1, 'rgba(0,0,0,.12)');
    g.fillStyle = grd; g.fillRect(x, y, pw, ph);
    g.fillStyle = 'rgba(15,17,20,.8)'; g.fillRect(x, y, 3, ph); g.fillRect(x, y, pw, 3);
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 3, y + 3, 1, ph - 3); g.fillRect(x + 3, y + 3, pw - 3, 1);
    g.fillStyle = 'rgba(20,22,26,.7)'; // rivets
    for (const [rx, ry] of [[10, 10], [pw - 10, 10], [10, ph - 10], [pw - 10, ph - 10], [pw / 2, 10], [pw / 2, ph - 10]]) {
      g.beginPath(); g.arc(x + rx, y + ry, 2.6, 0, Math.PI * 2); g.fill();
    }
  }
  // rust streaks
  for (let i = 0; i < 18; i++) {
    const x = rand() * S, y = rand() * S, h = 40 + rand() * 120;
    const grd = g.createLinearGradient(x, y, x, y + h);
    grd.addColorStop(0, 'rgba(110,60,30,.25)'); grd.addColorStop(1, 'rgba(110,60,30,0)');
    g.fillStyle = grd; g.fillRect(x, y, 2 + rand() * 4, h);
  }
  return toTexture(c);
}

/** Cast concrete barriers (one texture = 2 m), tinted by material colour. */
export function concreteBlock() {
  const S = 512, [c, g] = canvas(S), rand = rng(21);
  g.fillStyle = '#c9c9c6'; g.fillRect(0, 0, S, S);
  blotches(g, S, rand, 50, 0.1, 80);
  speckle(g, S, rand, 16000, 0.2);
  speckle(g, S, rand, 5000, 0.15, true);
  for (let i = 0; i < 24; i++) { // form-tie holes
    const x = (i % 4) * (S / 4) + S / 8, y = Math.floor(i / 4) * (S / 6) + S / 12;
    if (rand() > 0.5) continue;
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, 0, S, 3); g.fillRect(0, 0, 3, S);
  return toTexture(c);
}

/** Cargo crate face: frame, corrugation and a stencil. Uses per-face 0..1 UVs. */
export function crateFace() {
  const S = 512, [c, g] = canvas(S), rand = rng(5);
  g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 24) { // corrugated ribs
    const grd = g.createLinearGradient(x, 0, x + 24, 0);
    grd.addColorStop(0, 'rgba(0,0,0,.18)'); grd.addColorStop(0.5, 'rgba(255,255,255,.12)'); grd.addColorStop(1, 'rgba(0,0,0,.18)');
    g.fillStyle = grd; g.fillRect(x, 0, 24, S);
  }
  speckle(g, S, rand, 6000, 0.2);
  blotches(g, S, rand, 25, 0.12, 70);
  const f = 34; // frame
  g.fillStyle = '#5a5d63'; g.fillRect(0, 0, S, f); g.fillRect(0, S - f, S, f); g.fillRect(0, 0, f, S); g.fillRect(S - f, 0, f, S);
  g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, f - 3, S, 3); g.fillRect(f - 3, 0, 3, S);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, S - f, S, 3); g.fillRect(S - f, 0, 3, S);
  g.font = '900 54px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.55)';
  g.fillText('HL-' + (100 + Math.floor(rand() * 899)), S / 2, S / 2 + 18);
  g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(S / 2 - 90, S / 2 + 36, 180, 6);
  return toTexture(c, { repeat: false });
}

/** Yellow/black hazard stripes. */
export function hazardStripes() {
  const W = 256, H = 32, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#e6b422'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#16171a';
  for (let x = -H; x < W + H; x += 32) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + 16, H); g.lineTo(x + 16 + H, 0); g.lineTo(x + H, 0); g.fill(); }
  const rand = rng(3); speckle(g, W, rand, 1500, 0.35);
  return toTexture(c);
}

/** Night-time windows for the distant skyline. */
export function windows() {
  const S = 256, [c, g] = canvas(S), rand = rng(17);
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  for (let y = 4; y < S; y += 16) for (let x = 4; x < S; x += 12) {
    if (rand() > 0.32) continue;
    const warm = rand() > 0.3;
    g.fillStyle = warm ? `rgba(255,${190 + rand() * 50},${120 + rand() * 60},${0.5 + rand() * 0.5})` : `rgba(150,200,255,${0.4 + rand() * 0.4})`;
    g.fillRect(x, y, 7, 9);
  }
  return toTexture(c);
}

/** Soft radial glow / star used for muzzle flashes and sparks. */
export function flashSprite() {
  const S = 128, [c, g] = canvas(S);
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(255,255,240,1)'); grd.addColorStop(0.2, 'rgba(255,210,120,.9)');
  grd.addColorStop(0.5, 'rgba(255,120,40,.35)'); grd.addColorStop(1, 'rgba(255,80,20,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(255,230,170,.8)';
  for (let i = 0; i < 6; i++) { // star spikes
    g.save(); g.translate(S / 2, S / 2); g.rotate((i / 6) * Math.PI * 2);
    g.beginPath(); g.moveTo(0, -4); g.lineTo(S / 2, 0); g.lineTo(0, 4); g.fill(); g.restore();
  }
  return toTexture(c, { repeat: false });
}

/** Bullet hole decal. */
export function bulletHole() {
  const S = 64, [c, g] = canvas(S);
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(5,5,5,1)'); grd.addColorStop(0.25, 'rgba(20,18,16,.95)');
  grd.addColorStop(0.45, 'rgba(60,55,50,.5)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  return toTexture(c, { repeat: false });
}
