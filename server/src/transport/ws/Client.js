// One connected socket. The rest of the server only sees this small interface (id, name, match, send, raw).
let nextId = 1;

export class Client {
  constructor(ws) {
    this.id = nextId++;
    this.ws = ws;
    this.name = null; // set by hello
    this.match = null; // set by Match.add / cleared on leave
    this.chatAt = 0;
    this.alive = true; // heartbeat flag
  }

  get ready() { return this.name !== null; }
  raw(s) { if (this.ws.readyState === 1) this.ws.send(s); }
  send(msg) { this.raw(JSON.stringify(msg)); }
}
