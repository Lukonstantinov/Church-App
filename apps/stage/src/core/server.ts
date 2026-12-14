import { randomBytes } from 'node:crypto';
import {
  appendFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { apply, settle } from '../common/reducer';
import {
  allowed,
  commandSchema,
  type ClientMessage,
  type Command,
  type Live,
  type Media,
  type Role,
  type ServerMessage,
  type Show,
  type StateMessage,
  type Status,
} from '../common/show';
import { Auth, type Identity } from './auth';
import { DmxInput, DmxMapper } from './dmx';
import { Store } from './store';

/**
 * The heart of Stage: holds the show and the live state (the one source of truth), checks
 * and applies commands, saves, and sends the new state to every connected page. Runs in
 * Electron's main process, or alone under Node (`serve.ts`) as the fallback.
 */

export const DEFAULT_PORT = 7340;
const MAX_UPLOAD = 500 * 1024 * 1024;
const MEDIA_TYPES: Record<string, Media['type']> = {
  '.mp4': 'video',
  '.webm': 'video',
  '.mov': 'video',
  '.m4v': 'video',
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.webp': 'image',
};
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.map': 'application/json',
};

export interface CoreOptions {
  dataDir: string;
  /** The built pages (dist/ui). */
  uiDir: string;
  port?: number;
  host?: string;
  version?: string;
  /** Start listening to grandMA2 (off in tests). */
  dmx?: boolean;
  quiet?: boolean;
}

interface Client {
  ws: WebSocket;
  ip: string;
  local: boolean;
  who: Identity | null;
  alive: boolean;
}

const isLoopback = (ip: string) => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';

function cookie(req: IncomingMessage, name: string): string | null {
  const m = (req.headers.cookie ?? '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]!) : null;
}
/** A key sent on purpose, in the header (tools, uploads, starting a session). */
function headerKey(req: IncomingMessage): string | null {
  const h = req.headers.authorization ?? '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : null;
}
/** Or the session cookie: only for loading pictures and videos (never for commands). */
function anyKey(req: IncomingMessage): string | null {
  return headerKey(req) ?? cookie(req, 'stage_key');
}
/** A page from another site must not reach the console through the operator's browser. */
function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}
function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
async function readBody(req: IncomingMessage, limit = 64 * 1024): Promise<string> {
  let size = 0;
  const parts: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new Error('too_big');
    parts.push(chunk as Buffer);
  }
  return Buffer.concat(parts).toString('utf8');
}

/** This PC's addresses on the local network, for "open on the tablet: http://…". */
export function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces()))
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}

export class Core {
  show!: Show;
  live!: Live;
  readonly auth = new Auth();
  readonly store: Store;
  readonly dmx = new DmxInput();
  private mapper = new DmxMapper();
  private server: Server | null = null;
  private wss: WebSocketServer | null = null;
  private clients = new Set<Client>();
  private sendTimer: ReturnType<typeof setTimeout> | null = null;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private dmxKey = '';
  /** The wall: frames a second the output reports, when it last did, how often it was restarted. */
  output = { fps: 0, lastBeat: null as number | null, reloads: 0 };
  port = 0;

  constructor(readonly opts: CoreOptions) {
    this.store = new Store(opts.dataDir, (m) => this.log(m));
  }

  log(msg: string) {
    const line = `${new Date().toISOString()} ${msg}`;
    if (!this.opts.quiet) console.log(`[stage] ${msg}`);
    try {
      const file = join(this.opts.dataDir, 'stage.log');
      if (existsSync(file) && statSync(file).size > 2_000_000) renameSync(file, `${file}.1`);
      appendFileSync(file, `${line}\n`);
    } catch {
      // logging must never stop the show
    }
  }

  async start(): Promise<void> {
    const loaded = this.store.load();
    this.show = loaded.show;
    this.live = loaded.live;
    this.server = createServer((req, res) => {
      this.http(req, res).catch((e: Error) => {
        this.log(`http error: ${e.message}`);
        if (!res.headersSent) send(res, 500, { error: 'server' });
        else res.end();
      });
    });
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
    this.server.on('upgrade', (req, socket, head) => {
      if (!req.url?.startsWith('/ws') || !sameOrigin(req)) return socket.destroy();
      this.wss!.handleUpgrade(req, socket, head, (ws) => this.connect(ws, req));
    });
    this.dmx.on('frame', (f) => {
      for (const cmd of this.mapper.map(f.data, this.show)) this.run(cmd, 'operator');
    });
    this.dmx.on('status', () => this.queueSend());
    this.restartDmx();
    // Tablets that vanish (Wi-Fi off) are dropped after 20 s without an answer.
    this.pingTimer = setInterval(() => {
      for (const c of this.clients) {
        if (!c.alive) {
          c.ws.terminate();
          continue;
        }
        c.alive = false;
        c.ws.ping();
      }
      // grandMA2 gone quiet for 3 s: the next frame only sets a new baseline (nothing jumps).
      if (this.dmx.status.lastPacket && Date.now() - this.dmx.status.lastPacket > 3000)
        this.mapper.reset();
    }, 10_000);
    await new Promise<void>((ok, fail) => {
      this.server!.once('error', fail);
      this.server!.listen(this.opts.port ?? DEFAULT_PORT, this.opts.host ?? '0.0.0.0', () => ok());
    });
    const addr = this.server.address();
    this.port = typeof addr === 'object' && addr ? addr.port : 0;
    this.log(`listening on port ${this.port} (${lanAddresses().join(', ') || 'no network'})`);
  }

  async stop() {
    this.store.flush();
    this.dmx.stop();
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.fadeTimer) clearTimeout(this.fadeTimer);
    if (this.sendTimer) clearTimeout(this.sendTimer);
    for (const c of this.clients) c.ws.terminate();
    this.wss?.close();
    await new Promise<void>((ok) => (this.server ? this.server.close(() => ok()) : ok()));
  }

  private restartDmx() {
    if (this.opts.dmx === false) return;
    const d = this.show.settings.dmx;
    const key = d.enabled ? `${d.sacnUniverse}/${d.artnetUniverse}` : 'off';
    if (key === this.dmxKey) return;
    this.dmxKey = key;
    this.mapper.reset();
    if (d.enabled) this.dmx.start(d.sacnUniverse, d.artnetUniverse);
    else this.dmx.stop();
  }

  /** Applies a command from someone with `role`. Returns an error code, or null when done. */
  run(cmd: Command, role: Role): string | null {
    if (!allowed(role, cmd.c)) return 'forbidden';
    const now = Date.now();
    if (cmd.c === 'approve') {
      const device = this.auth.approve(cmd.code, cmd.role, cmd.name, now);
      if (!device) return 'no_request';
      this.show = { ...this.show, devices: [...this.show.devices, device] };
      this.store.saveShow(this.show, true);
      this.log(`device approved: ${device.name} as ${device.role}`);
      this.queueSend();
      return null;
    }
    if (cmd.c === 'deny') {
      this.auth.deny(cmd.code);
      this.queueSend();
      return null;
    }
    if (cmd.c === 'mediaDelete') {
      const m = this.show.media.find((x) => x.id === cmd.id);
      if (m) rmSync(join(this.store.mediaDir, m.file), { force: true });
    }
    if (cmd.c === 'deviceRemove') {
      // A removed device loses its connection at once.
      for (const c of this.clients) if (c.who?.deviceId === cmd.id) c.ws.close(4001, 'removed');
    }
    const r = apply(this.show, this.live, cmd, now);
    this.live = r.live;
    if (r.showChanged) {
      this.show = r.show;
      this.store.saveShow(this.show);
      if (cmd.c === 'settings') this.restartDmx();
    }
    this.store.saveLive(this.live);
    if (this.live.fade) {
      if (this.fadeTimer) clearTimeout(this.fadeTimer);
      const left = this.live.fade.start + this.live.fade.dur * 1000 - now;
      this.fadeTimer = setTimeout(() => {
        this.live = settle(this.live, Date.now());
        this.store.saveLive(this.live);
        this.queueSend();
      }, left + 20);
    }
    this.queueSend();
    return null;
  }

  status(): Status {
    return {
      dmx: this.dmx.status,
      output: this.output,
      clients: [...this.clients]
        .filter((c) => c.who)
        .map((c) => ({
          role: c.who!.role,
          name: c.who!.name,
          ip: c.ip,
          deviceId: c.who!.deviceId,
        })),
      urls: lanAddresses().map((a) => `http://${a}:${this.port}/pair`),
      version: this.opts.version ?? 'dev',
    };
  }

  private stateFor(c: Client, now: number): StateMessage {
    const op = c.who?.role === 'operator';
    return {
      t: 'state',
      // Device keys' hashes and pairing codes are for operators only.
      show: op ? this.show : { ...this.show, devices: [] },
      live: this.live,
      status: this.status(),
      pairs: op ? this.auth.requests(now) : [],
      now,
    };
  }

  /** Faders send many changes a second: the state goes out at most ~40 times a second. */
  queueSend() {
    if (this.sendTimer) return;
    this.sendTimer = setTimeout(() => {
      this.sendTimer = null;
      const now = Date.now();
      for (const c of this.clients) if (c.who) this.push(c, this.stateFor(c, now));
    }, 25);
  }

  private push(c: Client, msg: ServerMessage) {
    if (c.ws.readyState === c.ws.OPEN) c.ws.send(JSON.stringify(msg));
  }

  private connect(ws: WebSocket, req: IncomingMessage) {
    const ip = req.socket.remoteAddress ?? '';
    const c: Client = { ws, ip, local: isLoopback(ip), who: null, alive: true };
    this.clients.add(c);
    ws.on('pong', () => (c.alive = true));
    const timeout = setTimeout(() => !c.who && ws.close(4000, 'auth'), 5000);
    ws.on('close', () => {
      clearTimeout(timeout);
      this.clients.delete(c);
      this.queueSend();
    });
    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientMessage;
      } catch {
        return;
      }
      if (!c.who) {
        if (msg.t !== 'auth') return;
        const key = msg.key ?? cookie(req, 'stage_key');
        let who = this.auth.identify(key, this.show.devices);
        // The PC itself may always watch the picture (OBS's Browser Source has no key).
        if (!who && c.local) who = { role: 'output', name: '', deviceId: null };
        if (!who) {
          this.push(c, { t: 'denied' });
          ws.close(4003, 'denied');
          return;
        }
        c.who = who;
        if (who.deviceId) this.touchDevice(who.deviceId);
        this.push(c, { t: 'hello', role: who.role, name: who.name, local: c.local });
        this.push(c, this.stateFor(c, Date.now()));
        this.queueSend();
        return;
      }
      if (msg.t === 'beat') {
        this.output = {
          ...this.output,
          fps: Math.round(Number(msg.fps) || 0),
          lastBeat: Date.now(),
        };
        // The consoles' "wall running" light follows the heartbeat.
        this.queueSend();
        return;
      }
      if (msg.t === 'cmd') {
        const parsed = commandSchema.safeParse(msg.cmd);
        if (!parsed.success) return this.push(c, { t: 'error', msg: 'bad_command' });
        const err = this.run(parsed.data, c.who.role);
        if (err) this.push(c, { t: 'error', msg: err });
      }
    });
  }

  private touchDevice(id: string) {
    this.show = {
      ...this.show,
      devices: this.show.devices.map((d) => (d.id === id ? { ...d, lastSeen: Date.now() } : d)),
    };
    this.store.saveShow(this.show);
  }

  private who(req: IncomingMessage, cookieToo = false): Identity | null {
    return this.auth.identify(cookieToo ? anyKey(req) : headerKey(req), this.show.devices);
  }

  private async http(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://stage');
    if (req.method !== 'GET' && req.method !== 'HEAD' && !sameOrigin(req))
      return send(res, 403, { error: 'origin' });
    const path = url.pathname;
    const ip = req.socket.remoteAddress ?? '';
    const now = Date.now();

    if (path === '/api/health')
      return send(res, 200, { ok: true, version: this.opts.version ?? 'dev' });

    if (path === '/api/pair' && req.method === 'POST') {
      let name: string;
      try {
        name = String((JSON.parse(await readBody(req, 2048)) as { name?: unknown }).name ?? '');
      } catch {
        return send(res, 400, { error: 'bad' });
      }
      const r = this.auth.request(name, ip, now);
      if (r === 'busy') return send(res, 429, { error: 'busy' });
      this.log(`pairing requested by ${name || '?'} (${ip})`);
      this.queueSend();
      return send(res, 200, r);
    }
    const poll = path.match(/^\/api\/pair\/([0-9a-f]{32})$/);
    if (poll && req.method === 'GET') return send(res, 200, this.auth.poll(poll[1]!, now));

    if (path === '/api/session' && req.method === 'POST') {
      const key = headerKey(req);
      if (!this.auth.identify(key, this.show.devices)) return send(res, 403, { error: 'denied' });
      // The pictures and videos are loaded by the page itself (no header): a cookie carries the key.
      res.setHeader(
        'set-cookie',
        `stage_key=${encodeURIComponent(key!)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`,
      );
      return send(res, 200, { ok: true });
    }

    if (path === '/api/command' && req.method === 'POST') {
      // Stream Deck (Bitfocus Companion) and other tools: a paired key in the header.
      const who = this.who(req);
      if (!who) return send(res, 403, { error: 'denied' });
      let body: unknown;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        return send(res, 400, { error: 'bad' });
      }
      const parsed = commandSchema.safeParse(body);
      if (!parsed.success) return send(res, 400, { error: 'bad_command' });
      const err = this.run(parsed.data, who.role);
      return send(res, err ? 403 : 200, err ? { error: err } : { ok: true });
    }

    if (path === '/api/media' && req.method === 'PUT') return this.upload(req, res, url);

    const media = path.match(/^\/media\/([\w-]+\.[a-z0-9]+)$/);
    if (media && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!isLoopback(ip) && !this.who(req, true)) return send(res, 403, { error: 'denied' });
      return this.file(req, res, join(this.store.mediaDir, media[1]!), true);
    }

    if (req.method !== 'GET' && req.method !== 'HEAD')
      return send(res, 404, { error: 'not_found' });
    // The pages: files from the build; any page address gets index.html (the page routes itself).
    const root = resolve(this.opts.uiDir);
    const file = normalize(join(root, decodeURIComponent(path)));
    if (file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile())
      return this.file(req, res, file);
    if (/^\/(console|output|pair)?\/?$/.test(path))
      return this.file(req, res, join(root, 'index.html'));
    return send(res, 404, { error: 'not_found' });
  }

  private file(req: IncomingMessage, res: ServerResponse, file: string, ranges = false) {
    if (!existsSync(file)) return send(res, 404, { error: 'not_found' });
    const size = statSync(file).size;
    const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
    const headers: Record<string, string | number> = {
      'content-type': type,
      'cache-control': file.endsWith('index.html') ? 'no-store' : 'max-age=3600',
      'x-content-type-options': 'nosniff',
    };
    const range = ranges ? req.headers.range?.match(/^bytes=(\d*)-(\d*)$/) : null;
    if (range && size > 0) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
      if (start > end || start >= size) {
        res.writeHead(416, { 'content-range': `bytes */${size}` });
        return res.end();
      }
      res.writeHead(206, {
        ...headers,
        'accept-ranges': 'bytes',
        'content-range': `bytes ${start}-${end}/${size}`,
        'content-length': end - start + 1,
      });
      if (req.method === 'HEAD') return res.end();
      return createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, {
      ...headers,
      'content-length': size,
      ...(ranges ? { 'accept-ranges': 'bytes' } : {}),
    });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).pipe(res);
  }

  private async upload(req: IncomingMessage, res: ServerResponse, url: URL) {
    const who = this.who(req);
    if (who?.role !== 'operator') return send(res, 403, { error: 'denied' });
    const name = (url.searchParams.get('name') ?? '').slice(0, 120);
    const ext = extname(name).toLowerCase();
    const type = MEDIA_TYPES[ext];
    if (!type) return send(res, 415, { error: 'type' });
    if (Number(req.headers['content-length'] ?? 0) > MAX_UPLOAD)
      return send(res, 413, { error: 'too_big' });
    if (this.show.media.length >= 500) return send(res, 409, { error: 'full' });
    const id = randomBytes(8).toString('hex');
    const file = `${id}${ext === '.jpeg' ? '.jpg' : ext}`;
    const dest = join(this.store.mediaDir, file);
    const tmp = `${dest}.part`;
    let bytes = 0;
    try {
      await new Promise<void>((ok, fail) => {
        const out = createWriteStream(tmp);
        req.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > MAX_UPLOAD) {
            req.destroy();
            out.destroy();
            fail(new Error('too_big'));
          }
        });
        req.on('error', fail);
        out.on('error', fail);
        out.on('finish', () => ok());
        req.pipe(out);
      });
      renameSync(tmp, dest);
    } catch (e) {
      rmSync(tmp, { force: true });
      return send(res, 400, { error: (e as Error).message === 'too_big' ? 'too_big' : 'failed' });
    }
    const item: Media = { id, name: name || file, file, type, bytes, added: Date.now() };
    this.show = { ...this.show, media: [...this.show.media, item] };
    this.store.saveShow(this.show);
    this.log(`media added: ${item.name} (${Math.round(bytes / 1024)} KB)`);
    this.queueSend();
    return send(res, 200, item);
  }
}
