// Lobby chat with short history and per-player rate limiting.
import { LOBBY } from '../config/game.js';
import { cleanChat } from '../utils/sanitize.js';

export class Chat {
  constructor() { this.history = []; }

  /** @returns the stored message, or null if rejected (empty or too fast) */
  post(client, rawText) {
    const now = Date.now();
    const text = cleanChat(rawText, LOBBY.chatMaxLen);
    if (!text || now - (client.chatAt || 0) < LOBBY.chatCooldownMs) return null;
    client.chatAt = now;
    const msg = { name: client.name, text, at: now };
    this.history.push(msg);
    if (this.history.length > LOBBY.chatHistory) this.history.shift();
    return msg;
  }
}
