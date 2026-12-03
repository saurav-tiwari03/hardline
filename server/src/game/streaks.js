// Kill streaks (kills without dying) and multi-kills (kills in quick succession).
// Server-authoritative: clients only display what this reports.
import { MATCH } from '../config/game.js';

export const newStreakState = () => ({ streak: 0, bestStreak: 0, multi: 0, lastKillAt: 0 });

/**
 * Update shooter and victim after a kill.
 * @returns {{ streak: number, multi: number, ended: number }} shooter's streak, shooter's multi-kill count,
 *          and the victim's streak that this kill ended (0 if none)
 */
export function registerKill(shooter, victim, now) {
  shooter.multi = now - shooter.lastKillAt <= MATCH.multiKillWindowMs ? shooter.multi + 1 : 1;
  shooter.lastKillAt = now;
  shooter.streak += 1;
  shooter.bestStreak = Math.max(shooter.bestStreak, shooter.streak);
  const ended = victim.streak;
  victim.streak = 0;
  victim.multi = 0;
  return { streak: shooter.streak, multi: shooter.multi, ended };
}
