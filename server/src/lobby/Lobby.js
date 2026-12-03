// The lobby: every player lands here first and only enters an arena after START MATCH.
// It owns presence (who is online), coordinates matchmaking and chat, and returns players after a match.
//
//   connect ─hello─▶ Lobby ─play / joinMatch─▶ Match ─matchEnd / leaveMatch─▶ Lobby
import { LOBBY } from '../config/game.js';
import { S } from '../shared/protocol.js';
import { MatchRegistry } from '../game/MatchRegistry.js';
import { Matchmaker } from './Matchmaker.js';
import { Chat } from './Chat.js';
import { statsService } from '../services/statsService.js';

export class Lobby {
  constructor({ stats = statsService } = {}) {
    this.stats = stats;
    this.clients = new Map(); // id -> client
    this.chat = new Chat();
    this.registry = new MatchRegistry();
    this.matchmaker = new Matchmaker({ registry: this.registry, createMatch: () => this.createMatch() });
    this.dirty = false;
    this.timer = setInterval(() => this.flush(), LOBBY.broadcastMs);
  }

  // ---- presence ----
  async enter(client) {
    this.clients.set(client.id, client);
    const [profile, leaderboard] = await Promise.all([this.stats.profile(client.name), this.stats.leaderboard()]);
    client.send({ t: S.HELLO, id: client.id, name: client.name, chat: this.chat.history, profile, leaderboard });
    client.send(this.state());
    this.markDirty();
  }

  leave(client) {
    client.match?.remove(client);
    this.clients.delete(client.id);
    this.markDirty();
  }

  // ---- match flow ----
  startMatch(client) {
    if (client.match) return;
    this.matchmaker.findOrCreate().add(client);
    this.markDirty();
  }

  joinMatch(client, matchId) {
    if (client.match) return;
    const m = this.matchmaker.findJoinable(matchId);
    if (!m) return client.send({ t: S.ERROR, message: 'That match is full or has ended.' });
    m.add(client);
    this.markDirty();
  }

  leaveMatch(client) {
    if (!client.match) return;
    client.match.remove(client);
    this.returnToLobby(client);
  }

  createMatch() {
    let saved = Promise.resolve();
    return this.registry.create({
      onKill: (e) => this.stats.onKill(e),
      onFinish: (summary) => { saved = this.stats.onMatchEnd(summary); },
      // wait for results to be written so the lobby shows up-to-date profiles
      onClose: async (_match, clients) => { this.markDirty(); await saved; for (const c of clients) this.returnToLobby(c); },
    });
  }

  async returnToLobby(client) {
    if (!this.clients.has(client.id)) return; // disconnected meanwhile
    const [profile, leaderboard] = await Promise.all([this.stats.profile(client.name), this.stats.leaderboard()]);
    client.send({ t: S.LOBBY_RETURN, profile, leaderboard });
    client.send(this.state());
    this.markDirty();
  }

  // ---- chat ----
  say(client, text) {
    if (client.match) return; // chat is lobby-only
    const msg = this.chat.post(client, text);
    if (!msg) return;
    const s = JSON.stringify({ t: S.CHAT, ...msg });
    for (const c of this.clients.values()) if (!c.match) c.raw(s);
  }

  // ---- broadcasting ----
  state() {
    return {
      t: S.LOBBY,
      online: [...this.clients.values()].map((c) => ({ name: c.name, inMatch: !!c.match })),
      matches: this.registry.list().map((m) => m.summary()),
    };
  }

  markDirty() { this.dirty = true; }

  /** Batched: at most one lobby update per interval. Also refreshes while matches run (their clocks tick down). */
  flush() {
    if (!this.dirty && !this.registry.size) return;
    this.dirty = false;
    const s = JSON.stringify(this.state());
    for (const c of this.clients.values()) if (!c.match) c.raw(s);
  }

  shutdown() {
    clearInterval(this.timer);
    this.registry.closeAll();
  }
}
