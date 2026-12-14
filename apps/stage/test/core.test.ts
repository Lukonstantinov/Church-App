import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { apply, defaultLive, defaultShow, paramsAt, valuesAt } from '../src/common/reducer';
import { stageText, STAGE_LANGS } from '../src/common/i18n';
import {
  allowed,
  showSchema,
  type Command,
  type ServerMessage,
  type StateMessage,
} from '../src/common/show';
import { Auth, hashKey } from '../src/core/auth';
import { DmxMapper, parseArtnet, parseSacn } from '../src/core/dmx';
import { Core } from '../src/core/server';
import { Store } from '../src/core/store';

const tmp = () => mkdtempSync(join(tmpdir(), 'stage-'));

describe('show and reducer', () => {
  const show = defaultShow('ru');
  const live = defaultLive(show);

  it('the default show passes its own check', () => {
    expect(() => showSchema.parse(show)).not.toThrow();
  });

  it('GO fades into the next scene, gliding the fader values', () => {
    const r = apply(show, live, { c: 'go' }, 1000);
    expect(r.live.program).toBe('worship');
    expect(r.live.next).toBe('prayer');
    expect(r.live.fade).toMatchObject({ from: 'walkin', to: 'worship', dur: 3 });
    // Half-way the brightness is between the two scenes' values (70 → 90).
    const mid = valuesAt(r.live, 1000 + 1500).shade!;
    expect(mid).toBeGreaterThan(70);
    expect(mid).toBeLessThan(90);
    expect(valuesAt(r.live, 1000 + 3000).shade).toBe(90);
    // A later command drops the finished fade.
    const r2 = apply(r.show, r.live, { c: 'gm', v: 80 }, 5000);
    expect(r2.live.fade).toBeNull();
  });

  it('linked faders move together; a master moves its group', () => {
    let l = apply(show, live, { c: 'fader', id: 'hue', v: 60 }, 0).live;
    expect(l.values.hue).toBe(60);
    expect(l.values.sat).toBe(60); // 50 + 10
    l = apply(
      show,
      { ...l, link: { A: false, B: true } },
      { c: 'fader', id: 'hue', v: 70 },
      0,
    ).live;
    expect(l.values.sat).toBe(60);
    l = apply(show, l, { c: 'master', g: 'B', v: 40 }, 0).live;
    expect(l.values.blur).toBe(0); // clamped at 0 (0 − 10)
    expect(l.values.shade).toBe(60); // 70 − 10
  });

  it('the T-bar at the top takes the next scene', () => {
    const l = apply(show, live, { c: 'fader', id: 'xfade', v: 100 }, 0).live;
    expect(l.program).toBe('worship');
    expect(l.values.xfade).toBe(0);
    expect(l.fade).toBeNull();
  });

  it('panic goes to the calm scene and unfreezes; with none it blacks out', () => {
    const l = apply(show, { ...live, freeze: true }, { c: 'panic' }, 0).live;
    expect(l.program).toBe('sermon');
    expect(l.freeze).toBe(false);
    const s2 = { ...show, settings: { ...show.settings, panicScene: null } };
    expect(apply(s2, live, { c: 'panic' }, 0).live.blackout).toBe(true);
  });

  it('stores the live picture as a new scene; deleting fixes the pointers', () => {
    const r = apply(show, live, { c: 'sceneStore', name: 'Easter' }, 0);
    expect(r.showChanged).toBe(true);
    const s = r.show.scenes.at(-1)!;
    expect(s.id).toBe('easter');
    expect(s.values.shade).toBe(70);
    expect(s.values.xfade).toBeUndefined();
    const d = apply(
      r.show,
      { ...r.live, program: 'easter' },
      { c: 'sceneDelete', id: 'easter' },
      0,
    );
    expect(d.live.program).toBe('walkin');
    // The last scene can't be deleted.
    const one = { ...show, scenes: [show.scenes[0]!] };
    expect(apply(one, live, { c: 'sceneDelete', id: 'walkin' }, 0).show.scenes).toHaveLength(1);
  });

  it('a deleted clip leaves the layers that used it empty', () => {
    const withClip = {
      ...show,
      media: [
        { id: 'm1', name: 'a.mp4', file: 'm1.mp4', type: 'video' as const, bytes: 1, added: 0 },
      ],
      scenes: show.scenes.map((s, i) =>
        i === 0
          ? {
              ...s,
              layers: s.layers.map((l, j) =>
                j === 0 ? { ...l, source: { type: 'media' as const, id: 'm1' } } : l,
              ),
            }
          : s,
      ),
    };
    const r = apply(withClip, live, { c: 'mediaDelete', id: 'm1' }, 0);
    expect(r.show.media).toHaveLength(0);
    expect(r.show.scenes[0]!.layers[0]!.source.type).toBe('none');
  });

  it('settings come from the faders (rest values for the missing ones)', () => {
    const p = paramsAt(show, live, 0);
    expect(p.shade).toBe(70);
    expect(p.l1).toBe(100);
  });

  it('a helper may only play the show', () => {
    expect(allowed('helper', 'go')).toBe(true);
    expect(allowed('helper', 'panic')).toBe(true);
    expect(allowed('helper', 'fader')).toBe(false);
    expect(allowed('helper', 'sceneDelete')).toBe(false);
    expect(allowed('helper', 'approve')).toBe(false);
    expect(allowed('output', 'go')).toBe(false);
  });

  it('every language has every word', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === 'object' ? keys(v as object, `${p}${k}.`) : [`${p}${k}`],
      );
    const ref = keys(stageText('ru')).sort();
    for (const l of STAGE_LANGS) expect(keys(stageText(l)).sort()).toEqual(ref);
  });
});

describe('store', () => {
  it('saves, reloads, and falls back to a backup when the file is damaged', () => {
    const dir = tmp();
    const s = new Store(dir);
    const { show } = s.load();
    s.saveShow(
      { ...show, scenes: show.scenes.map((x, i) => (i === 0 ? { ...x, name: 'Renamed' } : x)) },
      true,
    );
    expect(new Store(dir).load().show.scenes[0]!.name).toBe('Renamed');
    writeFileSync(join(dir, 'show.json'), '{ half a fi');
    const logs: string[] = [];
    const back = new Store(dir, (m) => logs.push(m)).load().show;
    expect(back.scenes[0]!.name).toBe('Renamed');
    expect(logs.join(' ')).toMatch(/backup/);
  });

  it('restores the live picture after a restart', () => {
    const dir = tmp();
    const s = new Store(dir);
    const { show, live } = s.load();
    s.saveLive({ ...live, program: 'prayer', gm: 42 });
    s.flushLive();
    const again = new Store(dir).load();
    expect(again.live.program).toBe('prayer');
    expect(again.live.gm).toBe(42);
    expect(again.show.scenes).toHaveLength(show.scenes.length);
  });
});

describe('pairing', () => {
  it('a device asks, the operator approves, the device gets its key once', () => {
    const a = new Auth();
    const req = a.request('Tablet', '10.0.0.5', 0);
    if (req === 'busy') throw new Error('busy');
    expect(a.poll(req.id, 10)).toEqual({ status: 'pending', code: req.code });
    expect(a.requests(10)).toHaveLength(1);
    const dev = a.approve(req.code, 'helper', '', 20)!;
    expect(dev.role).toBe('helper');
    const got = a.poll(req.id, 30);
    if (got.status !== 'approved') throw new Error(got.status);
    expect(hashKey(got.key)).toBe(dev.keyHash);
    expect(a.poll(req.id, 40).status).toBe('expired'); // only once
    expect(a.identify(got.key, [dev])).toMatchObject({ role: 'helper' });
    expect(a.identify('nope', [dev])).toBeNull();
    expect(a.identify(a.localKey, [])).toMatchObject({ role: 'operator' });
  });

  it('limits requests and lets them expire', () => {
    const a = new Auth();
    expect(a.request('x', '1.1.1.1', 0)).not.toBe('busy');
    expect(a.request('x', '1.1.1.1', 1000)).toBe('busy');
    const r = a.request('y', '1.1.1.2', 0);
    if (r === 'busy') throw new Error('busy');
    expect(a.poll(r.id, 3 * 60_000).status).toBe('expired');
  });

  it('a denied device is told so', () => {
    const a = new Auth();
    const r = a.request('x', '1.1.1.1', 0);
    if (r === 'busy') throw new Error('busy');
    a.deny(r.code);
    expect(a.poll(r.id, 1).status).toBe('denied');
  });
});

function sacnPacket(universe: number, levels: number[], priority = 100, options = 0) {
  const b = Buffer.alloc(126 + levels.length);
  b.writeUInt16BE(0x0010, 0);
  Buffer.from('ASC-E1.17\0\0\0', 'latin1').copy(b, 4);
  b.writeUInt32BE(4, 18);
  b.writeUInt32BE(2, 40);
  b.write('grandMA2', 44, 'utf8');
  b[108] = priority;
  b[112] = options;
  b.writeUInt16BE(universe, 113);
  b[117] = 2;
  b.writeUInt16BE(levels.length + 1, 123);
  b[125] = 0;
  levels.forEach((v, i) => (b[126 + i] = v));
  return b;
}

describe('DMX', () => {
  it('reads sACN and Art-Net, ignores preview data and other packets', () => {
    const f = parseSacn(sacnPacket(12, [255, 0, 128]))!;
    expect(f).toMatchObject({ universe: 12, priority: 100, source: 'grandMA2' });
    expect([...f.data]).toEqual([255, 0, 128]);
    expect(parseSacn(sacnPacket(12, [1], 100, 0x80))).toBeNull();
    expect(parseSacn(Buffer.from('hello'))).toBeNull();
    const art = Buffer.alloc(18 + 4);
    Buffer.from('Art-Net\0', 'latin1').copy(art, 0);
    art.writeUInt16LE(0x5000, 8);
    art.writeUInt16LE(11, 14);
    art.writeUInt16BE(4, 16);
    art[18] = 51;
    expect(parseArtnet(art)).toMatchObject({ universe: 11 });
    expect(parseArtnet(art)!.data[0]).toBe(51);
  });

  it('latches on change: the first frame sets a baseline, then only moves count', () => {
    const show = defaultShow();
    const m = new DmxMapper();
    const frame = (o: Record<number, number>) => {
      const d = new Uint8Array(512);
      for (const [k, v] of Object.entries(o)) d[Number(k) - 1] = v;
      return d;
    };
    expect(m.map(frame({ 1: 200 }), show)).toEqual([]);
    expect(m.map(frame({ 1: 200 }), show)).toEqual([]);
    const cmds = m.map(frame({ 1: 255, 12: 3, 13: 255 }), show);
    expect(cmds).toContainEqual({ c: 'fader', id: 'hue', v: 100 });
    expect(cmds).toContainEqual({ c: 'scene', id: 'prayer' });
    expect(cmds).toContainEqual({ c: 'go' });
    // Holding GO doesn't repeat it.
    expect(m.map(frame({ 1: 255, 12: 3, 13: 255 }), show)).toEqual([]);
  });
});

describe('core server', () => {
  let core: Core | null = null;
  afterEach(async () => {
    await core?.stop();
    core = null;
  });

  async function boot() {
    const dir = tmp();
    const ui = tmp();
    writeFileSync(join(ui, 'index.html'), '<!doctype html><title>Stage</title>');
    core = new Core({
      dataDir: dir,
      uiDir: ui,
      port: 0,
      host: '127.0.0.1',
      dmx: false,
      quiet: true,
    });
    await core.start();
    return { core, base: `http://127.0.0.1:${core.port}`, dir };
  }

  function socket(base: string, key: string | null) {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`);
    const inbox: ServerMessage[] = [];
    const waiters: ((m: ServerMessage) => void)[] = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(String(raw)) as ServerMessage;
      inbox.push(m);
      waiters.splice(0).forEach((w) => w(m));
    });
    const next = (t: ServerMessage['t']) =>
      new Promise<ServerMessage>((ok) => {
        const found = inbox.find((m) => m.t === t);
        if (found) {
          inbox.splice(inbox.indexOf(found), 1);
          return ok(found);
        }
        const wait = (m: ServerMessage) => {
          if (m.t === t) {
            inbox.splice(inbox.indexOf(m), 1);
            ok(m);
          } else waiters.push(wait);
        };
        waiters.push(wait);
      });
    const open = new Promise<void>((ok) =>
      ws.on('open', () => (ws.send(JSON.stringify({ t: 'auth', key })), ok())),
    );
    return { ws, next, open, cmd: (cmd: Command) => ws.send(JSON.stringify({ t: 'cmd', cmd })) };
  }

  it('serves the page, the operator plays a scene, everyone sees it', async () => {
    const { core, base } = await boot();
    expect(await (await fetch(`${base}/console`)).text()).toContain('Stage');
    const op = socket(base, core.auth.localKey);
    await op.open;
    expect(await op.next('hello')).toMatchObject({ role: 'operator' });
    await op.next('state');
    op.cmd({ c: 'scene', id: 'altar' });
    const st = (await op.next('state')) as StateMessage;
    expect(st.live.program).toBe('altar');
    expect(core.live.program).toBe('altar');
  });

  it('pairs a tablet as helper; the helper can play but not edit', async () => {
    const { core, base } = await boot();
    const r = (await (
      await fetch(`${base}/api/pair`, { method: 'POST', body: JSON.stringify({ name: 'Tablet' }) })
    ).json()) as { id: string; code: string };
    expect(
      core.run({ c: 'approve', code: r.code, role: 'helper', name: 'Tablet' }, 'operator'),
    ).toBeNull();
    core.store.flush();
    const got = (await (await fetch(`${base}/api/pair/${r.id}`)).json()) as {
      status: string;
      key: string;
    };
    expect(got.status).toBe('approved');
    const saved = JSON.parse(readFileSync(join(core.store.dir, 'show.json'), 'utf8')) as {
      devices: { keyHash: string }[];
    };
    expect(saved.devices[0]!.keyHash).toBe(hashKey(got.key));
    expect(JSON.stringify(saved)).not.toContain(got.key);

    const h = socket(base, got.key);
    await h.open;
    expect(await h.next('hello')).toMatchObject({ role: 'helper' });
    const first = (await h.next('state')) as StateMessage;
    expect(first.show.devices).toEqual([]); // no key hashes for helpers
    h.cmd({ c: 'sceneDelete', id: 'altar' });
    expect(await h.next('error')).toMatchObject({ msg: 'forbidden' });
    h.cmd({ c: 'go' });
    await new Promise((ok) => setTimeout(ok, 80));
    expect(core.live.program).toBe('worship');

    // Tools: the same key in the header.
    const res = await fetch(`${base}/api/command`, {
      method: 'POST',
      headers: { authorization: `Bearer ${got.key}` },
      body: JSON.stringify({ c: 'blackout', on: true }),
    });
    expect(res.status).toBe(200);
    expect(core.live.blackout).toBe(true);
    // A cookie alone is not enough for commands.
    const sneaky = await fetch(`${base}/api/command`, {
      method: 'POST',
      headers: { cookie: `stage_key=${got.key}` },
      body: JSON.stringify({ c: 'go' }),
    });
    expect(sneaky.status).toBe(403);
  });

  it('refuses unknown devices and other sites; uploads are for operators only', async () => {
    const { core, base } = await boot();
    const bad = await fetch(`${base}/api/command`, {
      method: 'POST',
      headers: { authorization: 'Bearer nope' },
      body: '{"c":"go"}',
    });
    expect(bad.status).toBe(403);
    const cross = await fetch(`${base}/api/pair`, {
      method: 'POST',
      headers: { origin: 'http://evil.example' },
      body: '{}',
    });
    expect(cross.status).toBe(403);
    const up = await fetch(`${base}/api/media?name=loop.mp4`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${core.auth.localKey}` },
      body: Buffer.alloc(1000, 7),
    });
    expect(up.status).toBe(200);
    const item = (await up.json()) as { file: string; bytes: number };
    expect(item.bytes).toBe(1000);
    const part = await fetch(`${base}/media/${item.file}`, { headers: { range: 'bytes=10-19' } });
    expect(part.status).toBe(206);
    expect((await part.arrayBuffer()).byteLength).toBe(10);
    const exe = await fetch(`${base}/api/media?name=virus.exe`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${core.auth.localKey}` },
      body: 'x',
    });
    expect(exe.status).toBe(415);
    const traversal = await fetch(`${base}/..%2f..%2fshow.json`);
    expect(traversal.status).toBe(404);
  });
});
