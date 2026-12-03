// HTTP routes. Add REST endpoints (profiles, match history) here as `'/path': handler`.
import { originAllowed } from '../../config/env.js';
import { statsService } from '../../services/statsService.js';

const json = (req, res, status, body, extra = {}) => {
  const headers = { 'Content-Type': 'application/json', ...extra };
  const origin = req.headers.origin;
  if (originAllowed(origin)) headers['Access-Control-Allow-Origin'] = origin || '*';
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
};

/** @param {import('../../lobby/Lobby.js').Lobby} lobby */
export const createRoutes = (lobby) => ({
  '/health': (req, res) => json(req, res, 200, { ok: true, online: lobby.clients.size, matches: lobby.registry.size }),
  '/leaderboard': async (req, res) => json(req, res, 200, await statsService.leaderboard(), { 'Cache-Control': 'public, max-age=10' }),
});
