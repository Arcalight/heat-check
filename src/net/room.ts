// Phone-to-phone connection. A public PeerJS server only introduces the two phones;
// the match itself goes directly between them.
import type { DataConnection, Peer } from 'peerjs';
import { CHARACTERS } from '../sim/data';
import { cleanProfile, type Profile } from '../profile';
import type { GameEvent, GameState, Input } from '../sim/types';

const PREFIX = 'heat-check-v1-';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O

export type ToHost = { t: 'hi'; char: number; who: Profile } | { t: 'in'; i: Input } | { t: 'again' } | { t: 'menu'; on: boolean };
export type ToGuest = { t: 'start'; who: Profile } | { t: 's'; at: number; s: GameState; ev: GameEvent[] } | { t: 'full' } | { t: 'bye' } | { t: 'again' } | { t: 'menu'; on: boolean };

export interface RoomHandlers<T> {
  open?: () => void;
  waiting?: () => void;
  message: (m: T) => void;
  closed: () => void;
  failed: (why: string) => void;
}

async function newPeer(id?: string): Promise<Peer> {
  const { Peer } = await import('peerjs');
  const local = import.meta.env.VITE_PEER_HOST as string | undefined; // tests use a server on this machine
  const opts = local ? { host: local, port: 9000, path: '/', secure: false } : {};
  return id ? new Peer(id, opts) : new Peer(opts);
}

const explain = (type: string) =>
  type === 'peer-unavailable' ? 'No game with that code. Ask your friend for a new link.'
    : type === 'browser-incompatible' ? 'This browser cannot play online. Try Safari or Chrome.'
      : 'Could not connect. Check the internet on both phones and try again.';

export class Host {
  code = '';
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private dead = false;

  constructor(private on: RoomHandlers<ToHost>, private ready: (code: string) => void) { void this.start(0); }

  private async start(tries: number) {
    const code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
    try {
      const peer = await newPeer(PREFIX + code);
      if (this.dead) return peer.destroy();
      this.peer = peer;
      peer.on('open', () => { if (!this.code) { this.code = code; this.ready(code); } });
      peer.on('error', (e) => {
        // Once the code is out, ride out network trouble instead of killing the link.
        if (this.dead || this.code) return;
        if (e.type === 'unavailable-id' && tries < 4) { peer.destroy(); void this.start(tries + 1); }
        else if (!this.conn) this.on.failed(explain(e.type));
      });
      const back = () => { if (!this.dead && !peer.destroyed && peer.disconnected) peer.reconnect(); };
      peer.on('disconnected', () => setTimeout(back, 1500));
      document.addEventListener('visibilitychange', () => { if (!document.hidden) back(); });
      peer.on('connection', (c) => {
        if (this.conn) { c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 500); }); return; }
        this.conn = c;
        c.on('data', (d) => { const m = cleanToHost(d); if (m) this.on.message(m); });
        c.on('close', () => this.drop());
        c.on('error', () => this.drop());
      });
    } catch { if (!this.dead) this.on.failed(explain('')); }
  }
  private drop() {
    if (!this.conn) return;
    this.conn = null;
    if (!this.dead) this.on.closed();
  }
  /** False when the link is backed up, so the caller can skip a frame. */
  get clear() { return !this.conn?.dataChannel || this.conn.dataChannel.bufferedAmount < 48_000; }
  send(m: ToGuest) { if (this.conn?.open) void this.conn.send(m); }
  /** Give up on a silent guest but keep the room. */
  kick() { this.conn?.close(); this.drop(); }
  close() {
    this.send({ t: 'bye' });
    this.dead = true;
    const p = this.peer;
    setTimeout(() => p?.destroy(), 200);
  }
}

export class Guest {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private dead = false;
  private timer = 0;

  private since = performance.now();

  constructor(code: string, private on: RoomHandlers<ToGuest>) { void this.start(code); }

  private async start(code: string) {
    this.limit();
    try {
      const peer = await newPeer();
      if (this.dead) return peer.destroy();
      this.peer = peer;
      peer.on('error', (e) => {
        // The host's phone drops off the lobby server while they are in their messages app
        // sending the link, so keep knocking for a while before giving up.
        if (e.type === 'peer-unavailable' && performance.now() - this.since < 90_000) {
          clearTimeout(this.timer);
          this.on.waiting?.();
          this.timer = window.setTimeout(() => this.dial(code), 2500);
        } else this.fail(explain(e.type));
      });
      peer.on('open', () => this.dial(code));
    } catch { this.fail(explain('')); }
  }
  private limit() {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.fail(explain('')), 20_000);
  }
  private dial(code: string) {
    if (this.dead || !this.peer) return;
    this.limit();
    const c = (this.conn = this.peer.connect(PREFIX + code, { reliable: true, serialization: 'json' }));
    c.on('open', () => { clearTimeout(this.timer); this.on.open?.(); });
    c.on('data', (d) => this.on.message(d as ToGuest));
    c.on('close', () => { if (!this.dead && c === this.conn) { this.dead = true; this.on.closed(); } });
  }
  private fail(why: string) {
    if (this.dead || this.conn?.open) return;
    this.close();
    this.on.failed(why);
  }
  send(m: ToHost) { if (this.conn?.open) void this.conn.send(m); }
  close() {
    this.dead = true;
    clearTimeout(this.timer);
    this.peer?.destroy();
  }
}

const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);

/** Never let a malformed message from the other phone into the simulation. */
const opt = (v: unknown, lo: number, hi: number) => (typeof v === 'number' ? num(v, lo, hi) : undefined);

export function cleanToHost(d: unknown): ToHost | null {
  if (!d || typeof d !== 'object') return null;
  const m = d as Record<string, unknown>;
  if (m.t === 'hi') return { t: 'hi', char: Math.floor(num(m.char, 0, CHARACTERS.length - 1)), who: cleanProfile(m.who) };
  if (m.t === 'again') return { t: 'again' };
  if (m.t === 'menu') return { t: 'menu', on: !!m.on };
  if (m.t === 'in' && m.i && typeof m.i === 'object') {
    const i = m.i as Record<string, unknown>;
    return { t: 'in', i: { mx: num(i.mx, -1, 1), mz: num(i.mz, -1, 1), t: !!i.t, a: !!i.a, b: !!i.b, dx: opt(i.dx, -1, 1), dz: opt(i.dz, -1, 1), rel: opt(i.rel, 0, 1) } };
  }
  return null;
}
