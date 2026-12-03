// One arena instance: owns health, kills, respawns and the clock for the players inside it.
// It has no knowledge of the database or the lobby: it reports through hooks.
import { MATCH, ARENA } from '../config/game.js';
import { S, C } from '../shared/protocol.js';
import { clampNum } from '../utils/sanitize.js';
import { pickSpawn } from './spawns.js';
import { rejectHit, recordHit, damageFor, pelletsOf, newHitState } from './combat.js';
import { newStreakState, registerKill } from './streaks.js';

let nextMatchId = 1;

export class Match {
  /**
   * @param {object} hooks
   * @param {(e:{killer:string,victim:string,head:boolean}) => void} [hooks.onKill]
   * @param {(summary:object) => void} [hooks.onFinish]   match completed normally (kill limit or time)
   * @param {(match:Match, clients:object[]) => void} [hooks.onClose]  match is gone; clients go back to the lobby
   */
  constructor(hooks = {}) {
    this.id = nextMatchId++;
    this.hooks = hooks;
    this.players = new Map(); // client.id -> PlayerState
    this.startedAt = Date.now();
    this.endsAt = this.startedAt + MATCH.durationMs;
    this.ended = false;
    this.timer = setInterval(() => this.tick(), MATCH.tickMs);
  }

  get open() { return !this.ended && this.players.size < MATCH.maxPlayers; }
  get size() { return this.players.size; }

  summary() {
    return { id: this.id, players: this.players.size, max: MATCH.maxPlayers, msLeft: Math.max(0, this.endsAt - Date.now()), leader: this.leader()?.client.name || null };
  }

  // ---- membership ----
  add(client) {
    const p = { client, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, w: 0, hp: 100, alive: false, kills: 0, deaths: 0, headshots: 0, ...newStreakState(), ...newHitState(), protectUntil: 0, respawnTimer: null };
    this.players.set(client.id, p);
    client.match = this;
    this.place(p);
    client.send({
      t: S.MATCH_START, matchId: this.id, id: client.id, spawn: { x: p.x, z: p.z },
      msLeft: this.endsAt - Date.now(), killLimit: MATCH.killLimit,
      players: [...this.players.values()].filter((o) => o !== p).map((o) => ({ id: o.client.id, name: o.client.name, alive: o.alive, hp: Math.max(0, Math.round(o.hp)), x: o.x, y: o.y, z: o.z, yaw: o.yaw })),
      scores: this.scores(),
    });
    this.broadcast({ t: S.JOIN, id: client.id, name: client.name, x: p.x, z: p.z }, client);
    this.broadcast({ t: S.SCORES, s: this.scores() });
  }

  remove(client) {
    const p = this.players.get(client.id);
    if (!p) return;
    clearTimeout(p.respawnTimer);
    this.players.delete(client.id);
    client.match = null;
    this.broadcast({ t: S.LEAVE, id: client.id });
    this.broadcast({ t: S.SCORES, s: this.scores() });
    if (!this.players.size) this.close([]); // empty arena: close without recording a result
  }

  // ---- input ----
  handle(client, m) {
    const p = this.players.get(client.id);
    if (!p || this.ended) return;
    switch (m.t) {
      case C.STATE:
        if (!p.alive) return;
        p.x = clampNum(m.x, ARENA.half); p.y = clampNum(m.y, ARENA.maxY); p.z = clampNum(m.z, ARENA.half);
        p.yaw = clampNum(m.yaw, 1000); p.pitch = clampNum(m.pitch, 2); p.w = m.w | 0;
        return;
      case C.SHOOT:
        if (!p.alive) return;
        this.broadcast({ t: S.SHOOT, id: client.id, w: m.w | 0, ex: clampNum(m.ex, 200), ey: clampNum(m.ey, 200), ez: clampNum(m.ez, 200) }, client);
        return;
      case C.HIT:
        return this.hit(p, this.players.get(m.id | 0), m.w | 0, ...pelletsOf(m));
    }
  }

  hit(shooter, target, weapon, bodyPellets, headPellets) {
    const now = Date.now();
    if (rejectHit(shooter, target, weapon, now, bodyPellets, headPellets)) return;
    recordHit(shooter, weapon, now, bodyPellets + headPellets);
    target.hp -= damageFor(weapon, bodyPellets, headPellets);
    const head = headPellets > 0;
    if (target.hp > 0) return target.client.send({ t: S.DAMAGE, hp: target.hp, from: shooter.client.id });

    target.hp = 0; target.alive = false; target.deaths++;
    shooter.kills++; if (head) shooter.headshots++;
    const { streak, multi, ended } = registerKill(shooter, target, now);
    this.hooks.onKill?.({ killer: shooter.client.name, victim: target.client.name, head, streak });
    this.broadcast({ t: S.KILL, killer: shooter.client.id, victim: target.client.id, head, w: weapon, streak, multi, ended });
    this.broadcast({ t: S.SCORES, s: this.scores() });
    if (shooter.kills >= MATCH.killLimit) return this.finish('kills');
    target.respawnTimer = setTimeout(() => this.respawn(target), MATCH.respawnMs);
  }

  // ---- lifecycle ----
  place(p) {
    const { x, z } = pickSpawn(this.players.values(), p);
    Object.assign(p, { x, y: 0, z, hp: 100, alive: true, protectUntil: Date.now() + MATCH.spawnProtectMs });
  }

  respawn(p) {
    if (this.ended || !this.players.has(p.client.id)) return;
    this.place(p);
    this.broadcast({ t: S.RESPAWN, id: p.client.id, x: p.x, z: p.z });
  }

  tick() {
    if (this.ended) return;
    if (Date.now() >= this.endsAt) return this.finish('time');
    const snap = [];
    for (const p of this.players.values()) if (p.alive) snap.push([p.client.id, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(3), +p.pitch.toFixed(3), p.w, Math.max(0, Math.round(p.hp))]);
    this.broadcast({ t: S.SNAPSHOT, p: snap });
  }

  finish(reason) {
    if (this.ended) return;
    const winner = this.leader()?.client.name || null;
    const results = [...this.players.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
      .map((p) => ({ name: p.client.name, kills: p.kills, deaths: p.deaths, headshots: p.headshots, bestStreak: p.bestStreak }));
    this.broadcast({ t: S.MATCH_END, reason, winner, results });
    this.hooks.onFinish?.({ matchId: this.id, startedAt: new Date(this.startedAt), endedAt: new Date(), reason, winner, players: results });
    const clients = [...this.players.values()].map((p) => p.client);
    for (const p of this.players.values()) { clearTimeout(p.respawnTimer); p.client.match = null; }
    this.players.clear();
    this.close(clients);
  }

  /** Stop the arena and hand remaining clients back (runs once). */
  close(clients) {
    if (this.closed) return;
    this.closed = this.ended = true;
    clearInterval(this.timer);
    this.hooks.onClose?.(this, clients);
  }

  // ---- helpers ----
  leader() {
    let best = null;
    for (const p of this.players.values()) if (!best || p.kills > best.kills || (p.kills === best.kills && p.deaths < best.deaths)) best = p;
    return best;
  }

  scores() {
    return [...this.players.values()].map((p) => ({ id: p.client.id, name: p.client.name, k: p.kills, d: p.deaths }));
  }

  broadcast(msg, except) {
    const s = JSON.stringify(msg);
    for (const p of this.players.values()) if (p.client !== except) p.client.raw(s);
  }
}
