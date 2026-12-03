// `players` collection: lifetime stats keyed by lower-cased name.
// { key, name, kills, deaths, headshots, wins, matches, bestStreak, updatedAt }
import { getDb } from '../mongo.js';
import { log } from '../../utils/logger.js';

const col = () => getDb()?.collection('players');
const key = (name) => name.toLowerCase();

export const playerRepository = {
  async init() {
    await col()?.createIndexes([{ key: { key: 1 }, unique: true }, { key: { kills: -1 } }]);
  },

  /** $inc counters, and optionally $max fields such as bestStreak */
  increment(name, inc, max) {
    const c = col();
    if (!c) return Promise.resolve();
    const update = { $set: { name, updatedAt: new Date() }, $inc: inc };
    if (max) update.$max = max;
    return c.updateOne({ key: key(name) }, update, { upsert: true })
      .catch((e) => log.error('player stats write failed', e.message));
  },

  async findByName(name) {
    try { return (await col()?.findOne({ key: key(name) }, { projection: { _id: 0, key: 0 } })) || null; }
    catch { return null; }
  },

  async top(limit = 10) {
    const c = col();
    if (!c) return [];
    return c.find({}, { projection: { _id: 0, name: 1, kills: 1, deaths: 1, headshots: 1, wins: 1 } }).sort({ kills: -1 }).limit(limit).toArray();
  },
};
