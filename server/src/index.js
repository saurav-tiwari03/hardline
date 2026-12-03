// Hardline game server: composition root. Wires config → database → domain (lobby, matches) → transport.
import { env } from './config/env.js';
import { connectMongo, closeMongo } from './db/mongo.js';
import { statsService } from './services/statsService.js';
import { Lobby } from './lobby/Lobby.js';
import { createHttpServer } from './transport/http/server.js';
import { attachGateway } from './transport/ws/gateway.js';
import { log } from './utils/logger.js';

await connectMongo();
await statsService.init();

const lobby = new Lobby();
const server = createHttpServer(lobby);
const gateway = attachGateway(server, lobby);

server.listen(env.port, () => log.info(`Hardline server listening on :${env.port} (${env.nodeEnv})`));

// Graceful shutdown: Railway sends SIGTERM on every redeploy.
let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  log.info(`${signal} received, shutting down`);
  lobby.shutdown(); // finishes running matches so results are saved
  gateway.close();
  server.close();
  setTimeout(async () => { await closeMongo(); process.exit(0); }, 1000); // let final writes flush
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
