# Hardline

A fast-paced browser FPS built with Three.js. Play solo against bots or online against other players.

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
| 1 / 2 / 3 / scroll | Rifle / Pistol / Sniper |
| Tab | Scoreboard (online) |

Headshots do double damage. First to 25 kills wins the round.

## Run locally

```bash
npm install
npm run dev:all      # game server on :8080 + client on :5173
```

Open http://localhost:5173 in two tabs and click **Play Online**. **Practice vs Bots** needs no server.

Locally the client connects to `ws://localhost:8080` automatically, so no env file is needed.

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

   Add `ALLOWED_ORIGINS` after you know the Vercel URL. While it is empty, any website can connect to your server.
4. Check it: open `https://hardline-production.up.railway.app/`. You should see `Dead Aim game server running`, or `Hardline game server running` on the latest build.

Keep the service at **one replica**. Game state lives in memory, so two replicas would split players into separate games.

### MongoDB Atlas (stats + leaderboard)

Optional. Without `MONGODB_URI` the game works and stats are simply off.

1. Atlas → create a free cluster → **Database Access**: add a user with read/write access.
2. **Network Access**: Railway has no fixed IP, so add `0.0.0.0/0` (protected by the user password).
3. **Connect → Drivers**: copy the connection string, replace `<password>`, and set it in Railway as `MONGODB_URI`.

The server writes lifetime kills, deaths, headshots and round wins per player name on each kill, and serves the top 10 at `/leaderboard`, which the menu shows. Names are not accounts, so anyone can use any name. Players called `Player` (no name entered) are not tracked.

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

The server owns health, kills, deaths, respawns and scores. Clients send their position about 20 times a second and report hits. The server checks that you are alive, in range and not firing faster than the weapon allows.

Hit detection runs on the shooter's client, so a modified client could cheat. Server-side hit checks would be needed for a public game.

## Project layout

```
src/main.js     game client (rendering, input, bots, networking)
index.html      HUD and menu
server/index.js WebSocket game server
Dockerfile      backend image (Railway)
vercel.json     frontend build config (Vercel)
```
