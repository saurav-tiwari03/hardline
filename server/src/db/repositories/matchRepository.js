// `matches` collection: one document per finished match.
// { startedAt, endedAt, reason, winner, players: [{ name, kills, deaths, headshots }] }
import { getDb } from '../mongo.js';
import { log } from '../../utils/logger.js';

const col = () => getDb()?.collection('matches');

export const matchRepository = {
  async init() {
    await col()?.createIndex({ endedAt: -1 });
  },

  save(summary) {
    return col()?.insertOne(summary).catch((e) => log.error('match write failed', e.message));
  },
};
