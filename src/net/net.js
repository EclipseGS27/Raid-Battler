// Networking over the artifact `room` capability: every client publishes its own state as
// presence (~15 Hz) and reads everyone else's. No server and no authority: each client owns
// its own character, the host (lobby leader) also owns the bots. When the room is not
// available (local dev, signed-out viewers) the game runs offline with bots only.
import { NET_HZ } from '../config.js';

const ROOM_TIMEOUT = 25000;

export class Net {
  constructor() {
    this.lobby = null;      // the artifact room namespace
    this.room = null;       // named room for this party
    this.code = null;
    this.available = null;  // null = unknown yet, true/false once known
    this.listeners = new Set();
    this.pending = {};
    this.lastSend = 0;
    this.clockSamples = new Map(); // peer -> min(updatedAt - ck)
    this._unsub = null;
  }

  async init() {
    try {
      if (!window.claude?.use) throw new Error('no claude runtime');
      const r = await Promise.race([window.claude.use('room'), new Promise((res) => setTimeout(() => res(null), ROOM_TIMEOUT))]);
      this.lobby = r;
      this.available = !!r;
    } catch (e) {
      this.available = false;
    }
    this.emit();
    return this.available;
  }

  async join(code) {
    if (!this.lobby) throw new Error('Online play is not available here');
    await this.leave();
    const name = ('callit-' + code.toLowerCase().replace(/[^a-z0-9_.-]/g, '')).slice(0, 48);
    this.room = await this.lobby.join(name);
    this.code = code;
    this._unsub = this.room.onPeers((change) => {
      for (const p of change.peers) this._clock(p);
      this.emit();
    });
    this.emit();
  }

  async leave() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
    if (this.room) { try { await this.room.leave(); } catch (e) { /* ignore */ } }
    this.room = null; this.code = null; this.pending = {}; this.clockSamples.clear();
    this.emit();
  }

  get online() { return !!this.room; }

  peers() { return this.room ? this.room.peers() : []; }
  me() { return this.peers().find((p) => p.isMe && p.sameTab); }
  myId() { return this.me()?.peer ?? 'local'; }

  // queue a presence patch; flushed at NET_HZ (or immediately with force)
  set(patch, force = false) {
    Object.assign(this.pending, patch);
    const now = performance.now();
    if (force || now - this.lastSend > 1000 / NET_HZ) this.flush();
  }
  flush() {
    if (!this.room || !Object.keys(this.pending).length) return;
    const patch = { ...this.pending, ck: Date.now() };
    this.pending = {};
    this.lastSend = performance.now();
    this.room.presence(patch).catch(() => {});
  }

  // offset of a peer's clock vs mine (ms to ADD to their timestamps to get my clock)
  _clock(p) {
    const ck = p.presence?.ck;
    if (typeof ck !== 'number' || p.isMe) return;
    const sample = p.updatedAt - ck;
    const prev = this.clockSamples.get(p.peer);
    if (prev == null || sample < prev) this.clockSamples.set(p.peer, sample);
  }
  clockOffset(peer) { return this.clockSamples.get(peer) ?? 0; }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const f of this.listeners) { try { f(); } catch (e) { console.error(e); } } }
}

export const net = new Net();
