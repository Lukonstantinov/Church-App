import { createSocket, type Socket } from 'node:dgram';
import { networkInterfaces } from 'node:os';
import { EventEmitter } from 'node:events';
import type { Command, Show } from '../common/show';

/**
 * grandMA2 → the console, over the network. The background is patched in grandMA2 as a
 * fixture of plain channels; grandMA2 sends them as sACN (E1.31) or Art-Net, both read here.
 * Values become commands with "latch on change": a channel moves a fader only when its
 * value changes, so the console's own faders keep working, and nothing jumps when
 * grandMA2 starts, stops or restarts.
 */

export const SACN_PORT = 5568;
export const ARTNET_PORT = 6454;
const ACN_ID = Buffer.from('ASC-E1.17\0\0\0', 'latin1');
const ARTNET_ID = Buffer.from('Art-Net\0', 'latin1');

export interface DmxFrame {
  universe: number;
  data: Uint8Array;
  priority: number;
  source: string;
}

/** An E1.31 data packet, or null (anything else: discovery, sync, preview data, garbage). */
export function parseSacn(buf: Buffer): DmxFrame | null {
  if (buf.length < 126) return null;
  if (buf.readUInt16BE(0) !== 0x0010 || !buf.subarray(4, 16).equals(ACN_ID)) return null;
  if (buf.readUInt32BE(18) !== 0x00000004 || buf.readUInt32BE(40) !== 0x00000002) return null;
  if (buf[117] !== 0x02) return null;
  const options = buf[112]!;
  // Preview data (for visualisers) and "stream terminated" are not live levels.
  if (options & 0x80 || options & 0x40) return null;
  if (buf[125] !== 0) return null; // start code 0 = dimmer levels
  const count = buf.readUInt16BE(123) - 1;
  if (count < 0 || 126 + count > buf.length) return null;
  const source = buf.subarray(44, 108).toString('utf8').replace(/\0.*$/s, '');
  return {
    universe: buf.readUInt16BE(113),
    priority: buf[108]!,
    data: new Uint8Array(buf.subarray(126, 126 + Math.min(count, 512))),
    source: source || 'sACN',
  };
}

export function parseArtnet(buf: Buffer, from = 'Art-Net'): DmxFrame | null {
  if (buf.length < 18 || !buf.subarray(0, 8).equals(ARTNET_ID)) return null;
  if (buf.readUInt16LE(8) !== 0x5000) return null; // ArtDmx
  const universe = buf.readUInt16LE(14) & 0x7fff;
  const len = buf.readUInt16BE(16);
  if (len < 2 || len > 512 || 18 + len > buf.length) return null;
  return {
    universe,
    data: new Uint8Array(buf.subarray(18, 18 + len)),
    priority: 100,
    source: from,
  };
}

/** sACN multicast group of a universe: 239.255.hi.lo. */
export const sacnGroup = (u: number) => `239.255.${(u >> 8) & 0xff}.${u & 0xff}`;

export interface DmxStatus {
  listening: boolean;
  error: string | null;
  lastPacket: number | null;
  source: string | null;
}

/** Listens for both protocols; emits 'frame' with the levels of the chosen universe. */
export class DmxInput extends EventEmitter<{ frame: [DmxFrame]; status: [] }> {
  status: DmxStatus = { listening: false, error: null, lastPacket: null, source: null };
  private sockets: Socket[] = [];
  private sacnU = 0;
  private artU = 0;
  /** Recent senders' priorities: when two send, the higher sACN priority wins. */
  private senders = new Map<string, { priority: number; at: number }>();

  start(sacnUniverse: number, artnetUniverse: number) {
    this.stop();
    this.sacnU = sacnUniverse;
    this.artU = artnetUniverse;
    const errors: string[] = [];
    const open = (port: number, onMsg: (b: Buffer, from: string) => void, join?: string) => {
      const s = createSocket({ type: 'udp4', reuseAddr: true });
      s.on('error', (e) => {
        errors.push(`${port}: ${e.message}`);
        this.status = { ...this.status, error: errors.join('; ') };
        this.emit('status');
      });
      s.on('message', (b, r) => onMsg(b, r.address));
      s.bind(port, () => {
        // Joined on every network card: with no interface named, Windows picks one (often the
        // Wi-Fi) and sACN arriving on the lighting cable would be missed.
        if (join) {
          let joined = 0;
          const fails: string[] = [];
          for (const addr of lanIPv4()) {
            try {
              s.addMembership(join, addr);
              joined++;
            } catch (e) {
              fails.push(`${addr}: ${(e as Error).message}`);
            }
          }
          if (!joined)
            try {
              s.addMembership(join);
              joined++;
            } catch (e) {
              fails.push((e as Error).message);
            }
          // Unicast sACN still arrives; say why multicast didn't.
          if (!joined) errors.push(`multicast: ${fails.join(', ')}`);
        }
        this.status = { ...this.status, listening: true, error: errors.join('; ') || null };
        this.emit('status');
      });
      this.sockets.push(s);
    };
    open(SACN_PORT, (b) => this.take(parseSacn(b), this.sacnU), sacnGroup(sacnUniverse));
    open(ARTNET_PORT, (b, from) => this.take(parseArtnet(b, `Art-Net ${from}`), this.artU));
  }

  private take(f: DmxFrame | null, universe: number) {
    if (!f || f.universe !== universe) return;
    const now = Date.now();
    this.senders.set(f.source, { priority: f.priority, at: now });
    let top = 0;
    for (const [k, s] of this.senders) {
      if (now - s.at > 3000) this.senders.delete(k);
      else top = Math.max(top, s.priority);
    }
    if (f.priority < top) return;
    this.status = { ...this.status, lastPacket: now, source: f.source };
    this.emit('frame', f);
  }

  stop() {
    for (const s of this.sockets)
      try {
        s.close();
      } catch {
        // already closed
      }
    this.sockets = [];
    this.status = {
      listening: false,
      error: null,
      lastPacket: this.status.lastPacket,
      source: this.status.source,
    };
  }
}

/**
 * Turns levels into commands, latching on change. The first frame after a start (or a lost
 * signal) only sets the baseline: grandMA2's faders take over when they are moved.
 */
export class DmxMapper {
  private prev: Uint8Array | null = null;

  reset() {
    this.prev = null;
  }

  map(data: Uint8Array, show: Show): Command[] {
    const prev = this.prev;
    this.prev = new Uint8Array(512);
    this.prev.set(data.subarray(0, 512));
    if (!prev) return [];
    const at = (ch: number) => (ch >= 1 && ch <= data.length ? data[ch - 1]! : 0);
    const was = (ch: number) => (ch >= 1 && ch <= 512 ? prev[ch - 1]! : 0);
    const changed = (ch: number) => ch >= 1 && at(ch) !== was(ch);
    const rising = (ch: number) => ch >= 1 && at(ch) >= 128 && was(ch) < 128;
    const out: Command[] = [];
    for (const f of show.faders)
      if (f.dmx && changed(f.dmx))
        out.push({ c: 'fader', id: f.id, v: Math.round((at(f.dmx) / 255) * 1000) / 10 });
    const d = show.settings.dmx;
    if (changed(d.scene) && at(d.scene) > 0) {
      const s = show.scenes[at(d.scene) - 1];
      if (s) out.push({ c: 'scene', id: s.id });
    }
    if (rising(d.go)) out.push({ c: 'go' });
    if (changed(d.blackout)) out.push({ c: 'blackout', on: at(d.blackout) >= 128 });
    if (changed(d.freeze)) out.push({ c: 'freeze', on: at(d.freeze) >= 128 });
    if (rising(d.panic)) out.push({ c: 'panic' });
    return out;
  }
}

/** This computer's IPv4 addresses on real networks (not the loopback). */
function lanIPv4(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces()))
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}
