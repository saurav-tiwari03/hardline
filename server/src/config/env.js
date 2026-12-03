// Environment-driven settings. All process.env access lives here.
const list = (v) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);

export const env = {
  port: Number(process.env.PORT) || 8080,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGODB_URI || '',
  mongoDb: process.env.MONGODB_DB || 'hardline',
  allowedOrigins: list(process.env.ALLOWED_ORIGINS), // empty = allow all
  maxConnections: Number(process.env.MAX_CONNECTIONS) || 300,
  matchKillLimit: Number(process.env.MATCH_KILL_LIMIT) || 25,
  matchMinutes: Number(process.env.MATCH_MINUTES) || 8,
  matchMaxPlayers: Number(process.env.MATCH_MAX_PLAYERS) || 8,
};

export const originAllowed = (origin) => !env.allowedOrigins.length || env.allowedOrigins.includes(origin);
