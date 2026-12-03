// HTTP server: API routes first, then (optionally) the built client from ../dist for single-host deploys.
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRoutes } from './routes.js';
import { log } from '../../utils/logger.js';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../dist');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

function serveStatic(url, res) {
  let file = path.normalize(path.join(DIST, url === '/' ? 'index.html' : url));
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (!fs.existsSync(path.join(DIST, 'index.html'))) { res.writeHead(200); return res.end('Hardline game server running'); }
    file = path.join(DIST, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}

/** @param {import('../../lobby/Lobby.js').Lobby} lobby */
export function createHttpServer(lobby) {
  const routes = createRoutes(lobby);
  return http.createServer(async (req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    try {
      if (routes[url]) return await routes[url](req, res);
      serveStatic(url, res);
    } catch (e) {
      log.error(`HTTP ${url} failed`, e.message);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
}
