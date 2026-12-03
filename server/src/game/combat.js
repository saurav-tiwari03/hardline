// Server-side hit validation. Pure functions: easy to unit test and to tighten later
// (e.g. replace with full server-side raycasts for stronger anti-cheat).
// A hit message covers one target: `body` and `head` count the pellets that struck it (1 total for single-shot guns).
// One shotgun blast can hit several targets, so hits inside the same volley share its pellet budget
// instead of tripping the fire-rate check.
import { WEAPONS } from '../config/game.js';

export const newHitState = () => ({ lastHit: WEAPONS.damage.map(() => 0), volley: null });

function sameVolley(shooter, weapon, now, pellets) {
  const v = shooter.volley;
  return !!v && v.w === weapon && now - v.at <= WEAPONS.volleyMs && v.used + pellets <= WEAPONS.pellets[weapon];
}

/** Returns a reason string if the hit must be rejected, or null if it is allowed. */
export function rejectHit(shooter, target, weapon, now, body, head) {
  if (!shooter.alive) return 'shooter dead';
  if (!target || !target.alive) return 'target missing or dead';
  if (target === shooter) return 'self hit';
  if (!(weapon in WEAPONS.damage)) return 'unknown weapon';
  const pellets = body + head;
  if (pellets < 1 || pellets > WEAPONS.pellets[weapon]) return 'bad pellet count';
  if (now < target.protectUntil) return 'spawn protected';
  if (!sameVolley(shooter, weapon, now, pellets) && now - shooter.lastHit[weapon] < WEAPONS.minIntervalMs[weapon]) return 'fire rate exceeded';
  if (Math.hypot(target.x - shooter.x, target.z - shooter.z) > WEAPONS.range[weapon]) return 'out of range';
  return null;
}

/** Call after an accepted hit. */
export function recordHit(shooter, weapon, now, pellets) {
  if (sameVolley(shooter, weapon, now, pellets)) shooter.volley.used += pellets;
  else { shooter.volley = { w: weapon, at: now, used: pellets }; shooter.lastHit[weapon] = now; }
}

export const damageFor = (weapon, body, head) => WEAPONS.damage[weapon] * (body + head * WEAPONS.headshotMultiplier);

/** Normalise a client hit message into pellet counts. Old clients send only `head` (one pellet). */
export function pelletsOf(m) {
  if (m.n === undefined && m.hn === undefined) return m.head ? [0, 1] : [1, 0];
  return [Math.max(0, m.n | 0), Math.max(0, m.hn | 0)];
}
