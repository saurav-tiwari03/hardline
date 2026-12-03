// Minimal structured logger. Swap for pino/winston later without touching callers.
const out = (level, msg, extra) => {
  const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${msg}`;
  (level === 'error' ? console.error : console.log)(extra === undefined ? line : `${line} ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`);
};

export const log = {
  info: (msg, extra) => out('info', msg, extra),
  warn: (msg, extra) => out('warn', msg, extra),
  error: (msg, extra) => out('error', msg, extra),
};
