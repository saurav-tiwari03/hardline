import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { MongoClient } from 'mongodb';

const PORT = Number(process.env.PORT) || 8080;
const MAX_PLAYERS = 16;
const WIN_KILLS = 25;
const RESPAWN_MS = 2500;
const SPAWN_PROTECT_MS = 1500;
// Must match WEAPONS order in the client: rifle, pistol, sniper
const DMG = [22, 34, 105];
const MIN_INTERVAL_MS = [0.095, 0.2, 1.1].map((s) => s * 700);
const SPAWNS = [[-26, -26], [26, 26], [-26, 26], [26, -26], [0, -26], [0, 26], [-26, 0], [26, 0]];

// Optional: ALLOWED_ORIGINS="https://your-game.vercel.app,https://yourdomain.com" (comma-separated). Empty = allow all.
const ALLOWED = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

// ---- MongoDB (optional): lifetime stats + leaderboard. Game runs fine without MONGODB_URI. ----
let stats = null;
if (process.env.MONGODB_URI) {
  new MongoClient(process.env.MONGODB_URI).connect().then(async (client) => {
    stats = client.db(process.env.MONGODB_DB || 'hardline').collection('players');
    await stats.createIndex({ key: 1 }, { unique: true });
    await stats.createIndex({ kills: -1 });
    console.log('MongoDB connected');
  }).catch((e) => console.error('MongoDB connection failed:', e.message));
} else console.log('MONGODB_URI not set: stats disabled');
const statKey = (name) => name.toLowerCase();
function bump(name, inc) {
  if (!stats || name === 'Player') return; // anonymous players are not tracked
  stats.updateOne({ key: statKey(name) }, { $set: { name, updatedAt: new Date() }, $inc: inc }, { upsert: true }).catch((e) => console.error('stats write failed:', e.message));
}
let lbCache = { at: 0, data: [] };
async function leaderboard() {
  if (!stats) return [];
  if (Date.now() - lbCache.at < 10000) return lbCache.data;
  const rows = await stats.find({}, { projection: { _id: 0, name: 1, kills: 1, deaths: 1, headshots: 1, wins: 1 } }).sort({ kills: -1 }).limit(10).toArray();
  lbCache = { at: Date.now(), data: rows };
  return rows;
}

// ---- static hosting of the built client (npm run build) ----
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer(async (req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/leaderboard') {
    const origin = req.headers.origin;
    const ok = !ALLOWED.length || ALLOWED.includes(origin);
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=10' };
    if (ok) headers['Access-Control-Allow-Origin'] = origin || '*';
    res.writeHead(200, headers);
    try { return res.end(JSON.stringify(await leaderboard())); } catch { return res.end('[]'); }
  }
  let file = path.normalize(path.join(DIST, url === '/' ? 'index.html' : url));
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (!fs.existsSync(path.join(DIST, 'index.html'))) { res.writeHead(200); return res.end('Hardline game server running'); }
    file = path.join(DIST, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({
  server, maxPayload: 2048,
  verifyClient: ({ origin }) => !ALLOWED.length || ALLOWED.includes(origin),
});
const players = new Map(); // id -> player
let nextId = 1;

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const broadcast = (msg, except) => { const s = JSON.stringify(msg); for (const p of players.values()) if (p.ws !== except && p.ws.readyState === 1) p.ws.send(s); };
const num = (v, lim = 1000) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0);
const scores = () => [...players.values()].map((p) => ({ id: p.id, name: p.name, k: p.kills, d: p.deaths }));
const pickSpawn = (id) => {
  let best = SPAWNS[0], bestD = -1;
  for (const s of SPAWNS) {
    let d = Infinity;
    for (const o of players.values()) if (o.id !== id && o.alive) d = Math.min(d, Math.hypot(o.x - s[0], o.z - s[1]));
    d += Math.random() * 6;
    if (d > bestD) { bestD = d; best = s; }
  }
  return best;
};
function spawn(p) {
  const [x, z] = pickSpawn(p.id);
  Object.assign(p, { x, y: 0, z, hp: 100, alive: true, protectUntil: Date.now() + SPAWN_PROTECT_MS });
  broadcast({ t: 'respawn', id: p.id, x, z }); send(p.ws, { t: 'respawn', id: p.id, x, z });
}

wss.on('connection', (ws) => {
  if (players.size >= MAX_PLAYERS) { send(ws, { t: 'full' }); return ws.close(); }
  const p = { id: nextId++, ws, name: 'Player', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, w: 0, hp: 100, alive: false, kills: 0, deaths: 0, lastHit: [0, 0, 0], protectUntil: 0 };
  players.set(p.id, p);

  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    switch (m.t) {
      case 'join': {
        p.name = String(m.name || 'Player').replace(/[^\w \-]/g, '').slice(0, 14) || 'Player';
        spawn(p);
        send(ws, { t: 'welcome', id: p.id, spawn: { x: p.x, z: p.z }, players: [...players.values()].filter((o) => o.id !== p.id).map((o) => ({ id: o.id, name: o.name, alive: o.alive, x: o.x, y: o.y, z: o.z, yaw: o.yaw })), scores: scores() });
        broadcast({ t: 'join', id: p.id, name: p.name, x: p.x, z: p.z }, ws);
        broadcast({ t: 'scores', s: scores() });
        break;
      }
      case 'state': {
        if (!p.alive) break;
        p.x = num(m.x, 40); p.y = num(m.y, 20); p.z = num(m.z, 40); p.yaw = num(m.yaw, 100); p.pitch = num(m.pitch, 2);
        p.w = m.w | 0;
        break;
      }
      case 'shoot': {
        if (!p.alive) break;
        broadcast({ t: 'shoot', id: p.id, w: m.w | 0, ex: num(m.ex, 200), ey: num(m.ey, 200), ez: num(m.ez, 200) }, ws);
        break;
      }
      case 'hit': {
        const w = m.w | 0, target = players.get(m.id | 0), now = Date.now();
        if (!p.alive || !target || !target.alive || target === p || !(w in DMG)) break;
        if (now < target.protectUntil) break;
        if (now - p.lastHit[w] < MIN_INTERVAL_MS[w]) break; // rate limit
        if (Math.hypot(target.x - p.x, target.z - p.z) > 90) break;
        p.lastHit[w] = now;
        const head = !!m.head;
        target.hp -= DMG[w] * (head ? 2 : 1);
        if (target.hp > 0) { send(target.ws, { t: 'damage', hp: target.hp, from: p.id }); break; }
        target.hp = 0; target.alive = false; target.deaths++; p.kills++;
        bump(p.name, { kills: 1, headshots: head ? 1 : 0 }); bump(target.name, { deaths: 1 });
        broadcast({ t: 'kill', killer: p.id, victim: target.id, head }); send(ws, { t: 'kill', killer: p.id, victim: target.id, head });
        broadcast({ t: 'scores', s: scores() }); send(ws, { t: 'scores', s: scores() });
        if (p.kills >= WIN_KILLS) {
          bump(p.name, { wins: 1 });
          const msg = { t: 'round', winner: p.name };
          broadcast(msg); send(ws, msg);
          setTimeout(() => { for (const o of players.values()) { o.kills = o.deaths = 0; spawn(o); } broadcast({ t: 'scores', s: scores() }); }, 5000);
        } else {
          setTimeout(() => { if (players.has(target.id) && !target.alive) spawn(target); }, RESPAWN_MS);
        }
        break;
      }
    }
  });

  ws.on('close', () => { players.delete(p.id); broadcast({ t: 'leave', id: p.id }); broadcast({ t: 'scores', s: scores() }); });
  ws.on('error', () => ws.terminate());
});

// 20Hz snapshot of alive players
setInterval(() => {
  if (!players.size) return;
  const snap = [...players.values()].filter((p) => p.alive).map((p) => [p.id, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(3), +p.pitch.toFixed(3), p.w]);
  broadcast({ t: 's', p: snap });
}, 50);

server.listen(PORT, () => console.log(`Hardline server on :${PORT}`));
