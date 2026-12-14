import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { Device, PairRequest, Role } from '../common/show';

/**
 * Who may use the console. The PC itself gets a key made fresh at every start (handed to
 * its own windows); any other device pairs once: it asks, the operator approves it at the
 * PC with a role, and it receives a random key that only it keeps — the show stores the
 * key's SHA-256, so a copied show file opens nothing.
 */

const PAIR_TTL_MS = 2 * 60_000;
const MAX_PENDING = 5;
const PER_IP_GAP_MS = 10_000;

export const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');
export const newKey = () => randomBytes(32).toString('base64url');

interface Pending extends PairRequest {
  id: string;
  /** Set when approved: handed to the device once, then forgotten. */
  key?: string;
  role?: Role;
  denied?: boolean;
}

export interface Identity {
  role: Role;
  name: string;
  deviceId: string | null;
}

export type PollResult =
  | { status: 'pending'; code: string }
  | { status: 'denied' | 'expired' }
  | { status: 'approved'; key: string; role: Role };

export class Auth {
  readonly localKey = newKey();
  private pending = new Map<string, Pending>();
  private lastByIp = new Map<string, number>();

  private prune(now: number) {
    for (const [id, p] of this.pending) if (now - p.created > PAIR_TTL_MS) this.pending.delete(id);
  }

  requests(now: number): PairRequest[] {
    this.prune(now);
    return [...this.pending.values()]
      .filter((p) => !p.key && !p.denied)
      .map(({ code, name, ip, created }) => ({ code, name, ip, created }));
  }

  request(name: string, ip: string, now: number): { id: string; code: string } | 'busy' {
    this.prune(now);
    const last = this.lastByIp.get(ip);
    if ((last !== undefined && now - last < PER_IP_GAP_MS) || this.pending.size >= MAX_PENDING)
      return 'busy';
    for (const [k, t] of this.lastByIp) if (now - t > PER_IP_GAP_MS) this.lastByIp.delete(k);
    this.lastByIp.set(ip, now);
    let code: string;
    do code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    while ([...this.pending.values()].some((p) => p.code === code));
    const id = randomBytes(16).toString('hex');
    this.pending.set(id, { id, code, name: name.slice(0, 60) || '?', ip, created: now });
    return { id, code };
  }

  poll(id: string, now: number): PollResult {
    this.prune(now);
    const p = this.pending.get(id);
    if (!p) return { status: 'expired' };
    if (p.denied) {
      this.pending.delete(id);
      return { status: 'denied' };
    }
    if (p.key && p.role) {
      this.pending.delete(id);
      return { status: 'approved', key: p.key, role: p.role };
    }
    return { status: 'pending', code: p.code };
  }

  /** The operator said yes: the new device (its key waits for the device to collect it). */
  approve(code: string, role: Role, name: string, now: number): Device | null {
    this.prune(now);
    const p = [...this.pending.values()].find((x) => x.code === code && !x.key && !x.denied);
    if (!p) return null;
    p.key = newKey();
    p.role = role;
    // The device must collect it within the same two minutes.
    p.created = now;
    return {
      id: randomBytes(8).toString('hex'),
      name: (name || p.name).slice(0, 60),
      role,
      keyHash: hashKey(p.key),
      added: now,
      lastSeen: null,
    };
  }

  deny(code: string) {
    for (const p of this.pending.values()) if (p.code === code) p.denied = true;
  }

  /** Who a key belongs to (or null). Compared in constant time. */
  identify(key: string | null | undefined, devices: Device[]): Identity | null {
    if (!key || key.length > 200) return null;
    if (safeEqual(key, this.localKey)) return { role: 'operator', name: '', deviceId: null };
    const h = Buffer.from(hashKey(key), 'hex');
    for (const d of devices)
      if (timingSafeEqual(h, Buffer.from(d.keyHash, 'hex')))
        return { role: d.role, name: d.name, deviceId: d.id };
    return null;
  }
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
