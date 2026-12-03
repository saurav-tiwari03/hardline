// Server-side hit validation. Pure functions: easy to unit test and to tighten later
// (e.g. replace with full server-side raycasts for stronger anti-cheat).
import { WEAPONS } from '../config/game.js';

/** Returns a reason string if the hit must be rejected, or null if it is allowed. */
export function rejectHit(shooter, target, weapon, now) {
  if (!shooter.alive) return 'shooter dead';
  if (!target || !target.alive) return 'target missing or dead';
  if (target === shooter) return 'self hit';
  if (!(weapon in WEAPONS.damage)) return 'unknown weapon';
  if (now < target.protectUntil) return 'spawn protected';
  if (now - shooter.lastHit[weapon] < WEAPONS.minIntervalMs[weapon]) return 'fire rate exceeded';
  if (Math.hypot(target.x - shooter.x, target.z - shooter.z) > WEAPONS.maxRange) return 'out of range';
  return null;
}

export const damageFor = (weapon, head) => WEAPONS.damage[weapon] * (head ? WEAPONS.headshotMultiplier : 1);
