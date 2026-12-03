# Hardline

A fast-paced browser FPS built with Three.js. Play solo against bots, or go online: players meet in a lobby, chat, and press **START MATCH** to be matched into an arena.

- **Frontend:** Vite + Three.js, deployed on Vercel
- **Backend:** Node WebSocket server (`server/`), deployed on Railway via Docker

## Controls

| Key | Action |
| --- | --- |
| W A S D | Move |
| Shift | Sprint |
| Space | Jump |
| Left click | Shoot |
| Right click | Aim / scope |
| R | Reload |
| 1 / 2 / 3 / 4 / scroll | Rifle / Pistol / Sniper / Shotgun |
| V | Toggle first / third person |
| Tab | Scoreboard (online) |

Headshots do double damage. A match ends at 25 kills or after 8 minutes, then everyone returns to the lobby.

## Run locally

```bash
npm install
npm run dev:all      # game server on :8080 + client on :5173
```

Open http://localhost:5173 in two tabs, click **Play Online**, then **START MATCH** in each. **Practice vs Bots** needs no server.

The client connects to `ws://localhost:8080` automatically. The server reads secrets from `server/.env` (git-ignored); copy `.env.example` to create it. Without it the game still runs, with stats off.

For quick testing, shorten matches: `MATCH_KILL_LIMIT=3 MATCH_MINUTES=2 npm run server`.

## Deploy

### 1. Backend on Railway

1. Railway → **New Project → Deploy from GitHub repo** → pick this repo. Railway detects the `Dockerfile` in the root.
2. **Settings → Networking → Generate Domain**. Yours is:
   `hardline-production.up.railway.app`
3. Variables (Railway sets `PORT` for you, don't add it):

   | Variable | Value | Required |
   | --- | --- | --- |
   | `MONGODB_URI` | your Atlas connection string (see below) | For stats/leaderboard |
   | `MONGODB_DB` | database name, default `hardline` | No |
   | `ALLOWED_ORIGINS` | `https://<your-vercel-domain>` (comma-separate several) | Recommended |
   | `MATCH_KILL_LIMIT` / `MATCH_MINUTES` / `MATCH_MAX_PLAYERS` | defaults `25` / `8` / `8` | No |

   Add `ALLOWED_ORIGINS` after you know the Vercel URL. While it is empty, any website can connect to your server.
4. Check it: open `https://hardline-production.up.railway.app/`. You should see `Hardline game server running`. `/health` returns how many players are online and how many matches are running.

Keep the service at **one replica** for now. Lobby and match state live in memory; see [Scaling](#scaling) for the path to several instances.

### MongoDB Atlas (stats + leaderboard)

Optional. Without `MONGODB_URI` the game works and stats are simply off.

1. Atlas → create a free cluster → **Database Access**: add a user with read/write access.
2. **Network Access**: Railway has no fixed IP, so add `0.0.0.0/0` (protected by the user password).
3. **Connect → Drivers**: copy the connection string, replace `<password>`, and set it in Railway as `MONGODB_URI`.

The server writes lifetime kills, deaths and headshots on each kill, plus matches played and wins when a match ends (`players` collection). Each finished match is stored in the `matches` collection. The top 10 is served at `/leaderboard` and shown in the lobby and the leaderboard popup. Names are not accounts, so anyone can use any name. Players called `Player` (no name entered) are not tracked.

### 2. Frontend on Vercel

1. Vercel → **Add New Project** → import this repo. `vercel.json` already sets the framework (Vite) and output folder (`dist`).
2. **Settings → Environment Variables**, add:

   | Variable | Value |
   | --- | --- |
   | `VITE_WS_URL` | `wss://hardline-production.up.railway.app` |

   - Use `wss://` (not `ws://` or `https://`).
   - No trailing slash and no port.
   - Vite bakes this in at build time, so **redeploy** after changing it.
3. Deploy, then copy the Vercel URL into Railway's `ALLOWED_ORIGINS` (for example `https://hardline.vercel.app`).

### Environment summary

| Where | Variable | Value |
| --- | --- | --- |
| Vercel | `VITE_WS_URL` | `wss://hardline-production.up.railway.app` |
| Railway | `MONGODB_URI` | Atlas connection string |
| Railway | `ALLOWED_ORIGINS` | `https://<your-vercel-domain>` |
| Railway | `PORT` | set automatically |

See `.env.example`.

## Troubleshooting

- **"Could not reach server"** on the menu: `VITE_WS_URL` is missing or wrong. Fix it and redeploy the Vercel project.
- **Connects locally but not in production:** the frontend is on `https`, so the socket must be `wss://`.
- **Connection closes immediately:** your Vercel domain is not in `ALLOWED_ORIGINS`. Include the exact origin with `https://` and no trailing slash. Preview deployments have different URLs.

## How multiplayer works

```
connect ──hello──▶ LOBBY ──START MATCH / JOIN──▶ ARENA ──match ends / leave──▶ LOBBY
```

1. **Lobby.** Every player lands here first. It shows who is online, live arenas, lobby chat, your lifetime stats and the leaderboard.
2. **Matchmaking.** START MATCH puts you in the fullest open arena (max 8 players), or opens a new one. You can also join a specific arena from the list.
3. **Arena.** The server owns health, kills, respawns and the match clock. Clients send their position 20 times a second and report hits. The server checks each hit (alive, in range, not faster than the weapon can fire, not spawn-protected).
4. **Match end.** At the kill limit or when time runs out, results are saved to MongoDB and everyone gets a results screen, then returns to the lobby.

Hit detection runs on the shooter's client, so a modified client could cheat. `server/src/game/combat.js` is the place to add server-side raycasts for a public launch.

## Project layout

```
index.html                 menus (title, lobby, pause, results) and in-game HUD
src/main.js                game client: rendering, input, bots, networking, screens
src/style.css              UI styles
vercel.json                frontend build config (Vercel)
Dockerfile                 backend image (Railway)

server/src/
  index.js                 composition root: config → db → lobby → transport, graceful shutdown
  config/env.js            all environment variables
  config/game.js           gameplay rules: weapons, match limits, spawns
  shared/protocol.js       message types between client and server
  transport/http/          HTTP server and routes (/health, /leaderboard)
  transport/ws/            WebSocket gateway, client wrapper, message handlers
  lobby/                   Lobby (presence, flow), Matchmaker, Chat
  game/                    Match (one arena), MatchRegistry, combat rules, spawn picking
  services/statsService.js stats rules and leaderboard cache
  db/                      Mongo connection and repositories (players, matches)
  utils/                   logger, input sanitising
```

Each layer only talks to the one below it. Matches report kills and results through hooks and never touch the database. HTTP and WebSocket code only call the lobby. New features slot in as a new entry in `transport/ws/handlers.js`, a new route in `transport/http/routes.js`, or a new repository.

## Scaling

One instance comfortably handles many concurrent arenas, since each match is a small in-memory object ticking at 20 Hz. To go beyond one instance:

1. Put a Redis-backed implementation behind `MatchRegistry` (match id → instance) and route each player's socket to the instance that owns their match.
2. Move lobby presence and chat to Redis pub/sub so every instance sees the same lobby.
3. Keep MongoDB as the shared store for stats and history. It already is.

Nothing outside those classes needs to change.
