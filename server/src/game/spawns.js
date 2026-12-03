import { SPAWNS } from '../config/game.js';

/** Pick the spawn point farthest from living enemies, with a little randomness. */
export function pickSpawn(players, self) {
  let best = SPAWNS[0], bestScore = -1;
  for (const s of SPAWNS) {
    let nearest = 1e9;
    for (const o of players) if (o !== self && o.alive) nearest = Math.min(nearest, Math.hypot(o.x - s[0], o.z - s[1]));
    const score = nearest + Math.random() * 6;
    if (score > bestScore) { bestScore = score; best = s; }
  }
  return { x: best[0], z: best[1] };
}
