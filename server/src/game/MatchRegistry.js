// Tracks running matches in this process.
// Scaling note: to run several server instances, back this with Redis (match id → instance) and route
// players to the instance that owns their match. Callers only use this interface, so nothing else changes.
import { Match } from './Match.js';

export class MatchRegistry {
  constructor() { this.matches = new Map(); }

  /** @param {ConstructorParameters<typeof Match>[0]} hooks */
  create(hooks) {
    const m = new Match({
      ...hooks,
      onClose: (match, clients) => { this.matches.delete(match.id); hooks.onClose?.(match, clients); },
    });
    this.matches.set(m.id, m);
    return m;
  }

  get(id) { return this.matches.get(id); }
  list() { return [...this.matches.values()].filter((m) => !m.ended); }
  get size() { return this.matches.size; }

  closeAll() { for (const m of this.list()) m.finish('shutdown'); }
}
