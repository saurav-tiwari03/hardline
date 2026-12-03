// Business rules for stats: what gets recorded and how the leaderboard is cached.
// Game code reports events here; it never talks to the database directly.
import { playerRepository } from '../db/repositories/playerRepository.js';
import { matchRepository } from '../db/repositories/matchRepository.js';
import { log } from '../utils/logger.js';

const ANON = 'Player'; // players who did not enter a name are not tracked
const tracked = (name) => name && name !== ANON;
const LEADERBOARD_TTL_MS = 10_000;
let cache = { at: 0, rows: [] };

export const statsService = {
  async init() {
    try { await Promise.all([playerRepository.init(), matchRepository.init()]); }
    catch (e) { log.error('index creation failed', e.message); }
  },

  onKill({ killer, victim, head, streak = 0 }) {
    if (tracked(killer)) playerRepository.increment(killer, { kills: 1, headshots: head ? 1 : 0 }, { bestStreak: streak });
    if (tracked(victim)) playerRepository.increment(victim, { deaths: 1 });
  },

  /** @returns a promise that settles once results are written (never rejects) */
  async onMatchEnd(summary) {
    const writes = summary.players.filter((p) => tracked(p.name))
      .map((p) => playerRepository.increment(p.name, { matches: 1, wins: p.name === summary.winner ? 1 : 0 }));
    if (summary.players.length) writes.push(matchRepository.save(summary));
    await Promise.allSettled(writes);
    cache.at = 0; // results changed: refresh leaderboard next read
  },

  profile: (name) => (tracked(name) ? playerRepository.findByName(name) : Promise.resolve(null)),

  async leaderboard() {
    if (Date.now() - cache.at < LEADERBOARD_TTL_MS) return cache.rows;
    try { cache = { at: Date.now(), rows: await playerRepository.top(10) }; }
    catch (e) { log.error('leaderboard read failed', e.message); }
    return cache.rows;
  },
};
