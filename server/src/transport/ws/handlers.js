// Message routing table: one entry per client message type. Add new features by adding an entry.
import { C } from '../../shared/protocol.js';
import { cleanName } from '../../utils/sanitize.js';

/** @param {import('../../lobby/Lobby.js').Lobby} lobby */
export function createHandlers(lobby) {
  const inMatch = (client, m) => client.match?.handle(client, m);
  return {
    [C.HELLO]: (client, m) => { if (client.ready) return; client.name = cleanName(m.name); lobby.enter(client); },
    [C.PLAY]: (client) => lobby.startMatch(client),
    [C.JOIN_MATCH]: (client, m) => lobby.joinMatch(client, m.matchId),
    [C.LEAVE_MATCH]: (client) => lobby.leaveMatch(client),
    [C.CHAT]: (client, m) => lobby.say(client, m.text),
    [C.STATE]: inMatch,
    [C.SHOOT]: inMatch,
    [C.HIT]: inMatch,
  };
}
