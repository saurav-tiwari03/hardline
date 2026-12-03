// Gameplay rules. Weapon arrays must match WEAPONS order in the client (src/main.js): rifle, pistol, sniper, shotgun.
import { env } from './env.js';

export const MATCH = {
  maxPlayers: env.matchMaxPlayers,
  killLimit: env.matchKillLimit,
  durationMs: env.matchMinutes * 60 * 1000,
  respawnMs: 2500,
  spawnProtectMs: 1500,
  tickMs: 50, // 20Hz snapshots
  multiKillWindowMs: 4000, // kills this close together count as a multi-kill
};

export const WEAPONS = {
  damage: [22, 34, 105, 12], // per pellet
  pellets: [1, 1, 1, 8],     // projectiles per shot
  minIntervalMs: [0.095, 0.2, 1.1, 0.85].map((s) => s * 700), // 70% of fire rate: tolerates network jitter
  range: [90, 90, 90, 30],
  headshotMultiplier: 2,
  volleyMs: 120, // hits from one shotgun blast (several targets) arrive within this window
};

export const ARENA = { half: 30, maxY: 20 };

export const SPAWNS = [[-26, -26], [26, 26], [-26, 26], [26, -26], [0, -26], [0, 26], [-26, 0], [26, 0]];

export const LOBBY = { chatHistory: 30, chatMaxLen: 120, chatCooldownMs: 800, broadcastMs: 500 };
