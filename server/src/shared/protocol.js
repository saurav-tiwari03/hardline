// Wire protocol: every message is JSON with a `t` (type) field. Keep in sync with the client.

/** Client → server */
export const C = {
  HELLO: 'hello',            // { name }            first message, enters the lobby
  PLAY: 'play',              //                     quick play: matchmaking
  JOIN_MATCH: 'joinMatch',   // { matchId }
  LEAVE_MATCH: 'leaveMatch', //                     back to lobby
  CHAT: 'chat',              // { text }            lobby only
  STATE: 'state',            // { x,y,z,yaw,pitch,w } in match, ~20Hz
  SHOOT: 'shoot',            // { w, ex,ey,ez }     cosmetic tracer for others
  HIT: 'hit',                // { id, w, head, n?, hn? }  client-detected hit (n/hn = body/head pellets), validated by server
};

/** Server → client */
export const S = {
  HELLO: 'hello',                 // { id, name, chat[], profile, leaderboard[] }
  LOBBY: 'lobby',                 // { online[], matches[] }
  CHAT: 'chat',                   // { name, text, at }
  LOBBY_RETURN: 'lobbyReturn',    // { profile, leaderboard[] }
  ERROR: 'error',                 // { message }
  MATCH_START: 'matchStart',      // { matchId, id, spawn, msLeft, killLimit, players[], scores[] }
  MATCH_END: 'matchEnd',          // { reason, winner, results[] }
  JOIN: 'join', LEAVE: 'leave',   // { id, name?, x?, z? }
  SNAPSHOT: 's',                  // { p: [[id,x,y,z,yaw,pitch,w,hp], ...] }
  KILL: 'kill',                   // { killer, victim, head, w, streak, multi, ended }
  SHOOT: 'shoot', DAMAGE: 'damage', RESPAWN: 'respawn', SCORES: 'scores',
};
