// Decides which match a player goes into. Swap the strategy here (skill-based, regions, parties)
// without touching the lobby or the game.
export class Matchmaker {
  /** @param {{ registry: import('../game/MatchRegistry.js').MatchRegistry, createMatch: () => import('../game/Match.js').Match }} deps */
  constructor({ registry, createMatch }) {
    this.registry = registry;
    this.createMatch = createMatch;
  }

  /** Fill the fullest open match first so games start lively; open a new arena when all are full. */
  findOrCreate() {
    let best = null;
    for (const m of this.registry.list()) if (m.open && (!best || m.size > best.size)) best = m;
    return best || this.createMatch();
  }

  /** @returns the match, or null if it is full or gone */
  findJoinable(matchId) {
    const m = this.registry.get(matchId | 0);
    return m && m.open ? m : null;
  }
}
