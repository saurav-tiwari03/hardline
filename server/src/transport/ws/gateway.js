// WebSocket gateway: accepts connections, parses messages, dispatches to handlers, keeps connections healthy.
import { WebSocketServer } from 'ws';
import { env, originAllowed } from '../../config/env.js';
import { C, S } from '../../shared/protocol.js';
import { Client } from './Client.js';
import { createHandlers } from './handlers.js';

const HEARTBEAT_MS = 15_000;

/** @param {import('http').Server} server @param {import('../../lobby/Lobby.js').Lobby} lobby */
export function attachGateway(server, lobby) {
  const wss = new WebSocketServer({ server, maxPayload: 2048, verifyClient: ({ origin }) => originAllowed(origin) });
  const handlers = createHandlers(lobby);

  wss.on('connection', (ws) => {
    const client = new Client(ws);
    ws.client = client;
    if (wss.clients.size > env.maxConnections) { client.send({ t: S.ERROR, message: 'Server full' }); return ws.close(); }

    ws.on('message', (data) => {
      let m;
      try { m = JSON.parse(data); } catch { return; }
      if (!m || typeof m.t !== 'string') return;
      if (!client.ready && m.t !== C.HELLO) return; // must say hello first
      handlers[m.t]?.(client, m);
    });
    ws.on('pong', () => { client.alive = true; });
    ws.on('close', () => { if (client.ready) lobby.leave(client); });
    ws.on('error', () => ws.terminate());
  });

  // Drop dead connections (closed laptops, lost wifi) so they don't linger in matches.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.client.alive) { ws.terminate(); continue; }
      ws.client.alive = false;
      ws.ping();
    }
  }, HEARTBEAT_MS);

  return {
    wss,
    close() { clearInterval(heartbeat); for (const ws of wss.clients) ws.close(1001, 'server restarting'); wss.close(); },
  };
}
