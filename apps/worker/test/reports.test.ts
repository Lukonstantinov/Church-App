import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addDays,
  DOWNLOAD_CHUNK_BYTES,
  localDate,
  type AttendanceExport,
  type GroupDetail,
  type GroupStatistics,
  type MeetingRow,
  type RollResponse,
  type TreasuryExport,
} from '@church/shared';
import { env } from 'cloudflare:workers';
import { getDb } from '../src/db/client';
import { downloadStream, storeDownload } from '../src/lib/downloads';
import { ADMIN, api, apiJson, callsTo, fakeUser, mockTelegram, type TgCall } from './helpers';

let calls: TgCall[];
beforeEach(() => {
  calls = mockTelegram();
});
afterEach(() => vi.unstubAllGlobals());

async function createGroup(name: string) {
  const { id } = await apiJson<{ id: number }>('/api/groups', {
    method: 'POST',
    user: ADMIN,
    json: { name },
  });
  return (await apiJson<GroupDetail>(`/api/groups/${id}`, { user: ADMIN })).id;
}

const post = <T>(path: string, json: unknown) =>
  apiJson<T>(path, { method: 'POST', user: ADMIN, json });

describe('report data', () => {
  it('treasury export: the year’s entries with opening and closing balance', async () => {
    const g = await createGroup('Отчёт');
    const year = new Date().getUTCFullYear();
    await post(`/api/groups/${g}/transactions`, {
      kind: 'income',
      amountCents: 1000,
      occurredOn: `${year - 1}-12-31`,
    });
    await post(`/api/groups/${g}/transactions`, {
      kind: 'expense',
      amountCents: 300,
      occurredOn: `${year}-02-01`,
    });
    await post(`/api/groups/${g}/transactions`, {
      kind: 'income',
      amountCents: 500,
      occurredOn: `${year}-03-01`,
    });
    const r = await apiJson<TreasuryExport>(`/api/groups/${g}/treasury/export?year=${year}`, {
      user: ADMIN,
    });
    expect(r).toMatchObject({ year, openingCents: 1000, closingCents: 1200, currency: 'EUR' });
    expect(r.transactions.map((t) => t.amountCents)).toEqual([300, 500]);
    expect(
      (await api(`/api/groups/${g}/treasury/export`, { user: fakeUser('Посторонний') })).status,
    ).toBe(403);
  });

  it('attendance export: members × held meetings', async () => {
    const g = await createGroup('Посещаемость отчёт');
    const { userId } = await apiJson<{ userId: number }>(`/api/groups/${g}/members`, {
      method: 'POST',
      user: ADMIN,
      json: { firstName: 'Олег' },
    });
    const today = localDate(Date.now(), 'Europe/Riga');
    const m = await post<MeetingRow>(`/api/groups/${g}/meetings`, {
      date: today,
      startTime: '00:00',
      title: 'Встреча',
      durationMin: 15,
    });
    await apiJson(`/api/meetings/${m.id}/roll`, {
      method: 'PUT',
      user: ADMIN,
      json: { entries: [{ userId, status: 'late' }], guestCount: 2 },
    });
    const r = await apiJson<AttendanceExport>(
      `/api/groups/${g}/attendance/export?year=${today.slice(0, 4)}`,
      { user: ADMIN },
    );
    expect(r.meetings).toHaveLength(1);
    expect(r.meetings[0]).toMatchObject({ title: 'Встреча', guestCount: 2 });
    expect(r.rows).toEqual([
      { member: { id: userId, firstName: 'Олег', lastName: null }, statuses: ['late'] },
    ]);
  });
});

describe('report periods', () => {
  it('a month or a from..to range limits the entries and moves the opening balance', async () => {
    const g = await createGroup('Период');
    const year = new Date().getUTCFullYear();
    const put = (occurredOn: string, kind: 'income' | 'expense', amountCents: number) =>
      post(`/api/groups/${g}/transactions`, { kind, amountCents, occurredOn });
    await put(`${year}-01-10`, 'income', 1000);
    await put(`${year}-02-05`, 'expense', 200);
    await put(`${year}-02-20`, 'income', 400);
    await put(`${year}-03-01`, 'income', 50);
    const get = (q: string) =>
      apiJson<TreasuryExport>(`/api/groups/${g}/treasury/export?${q}`, { user: ADMIN });

    const feb = await get(`from=${year}-02-01&to=${year}-02-28`);
    expect(feb.transactions).toHaveLength(2);
    expect(feb.openingCents).toBe(1000);
    expect(feb.closingCents).toBe(1200);
    expect(feb.from).toBe(`${year}-02-01`);

    // The end day counts, the day after doesn't.
    const range = await get(`from=${year}-02-05&to=${year}-02-20`);
    expect(range.transactions).toHaveLength(2);
    expect((await get(`from=${year}-02-05&to=${year}-02-19`)).transactions).toHaveLength(1);

    // A broken range falls back to the whole year.
    const whole = await get(`from=${year}-03-01&to=${year}-02-01&year=${year}`);
    expect(whole.transactions).toHaveLength(4);
    expect(whole.to).toBe(`${year}-12-31`);

    const att = await apiJson<AttendanceExport>(
      `/api/groups/${g}/attendance/export?from=${year}-02-01&to=${year}-02-28`,
      { user: ADMIN },
    );
    expect(att).toMatchObject({ from: `${year}-02-01`, to: `${year}-02-28` });
  });
});

describe('sending a report to the chat', () => {
  const pdf = new TextEncoder().encode('%PDF-1.4\n%fake\n');
  const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
  const send = (name: string, body: Uint8Array) =>
    api(`/api/me/document?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      user: ADMIN,
      body,
    });

  it('the bot sends a PDF or XLSX to the requester', async () => {
    expect((await send('Касса 2026 — Молодёжь.pdf', pdf)).status).toBe(200);
    expect((await send('Посещаемость 2026.xlsx', zip)).status).toBe(200);
    expect(callsTo(calls, 'sendDocument')).toHaveLength(2);
  });

  it('rejects other files and odd names', async () => {
    expect((await send('x.pdf', zip)).status).toBe(415);
    expect((await send('x.exe', pdf)).status).toBe(400);
    expect((await send('../../etc.pdf', pdf)).status).toBe(400);
    expect(callsTo(calls, 'sendDocument')).toHaveLength(0);
  });
});

describe('sending a picture to the chat', () => {
  it('sends PNG/JPEG as a photo or a file; refuses anything else', async () => {
    const calls = mockTelegram();
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const send = (body: Uint8Array, q = '') =>
      api(`/api/me/photo${q}`, { method: 'POST', user: ADMIN, body });
    expect((await send(png)).status).toBe(200);
    expect(callsTo(calls, 'sendPhoto')).toHaveLength(1);
    expect((await send(png, '?as=file&name=Афиша')).status).toBe(200);
    expect(callsTo(calls, 'sendDocument')).toHaveLength(1);
    expect((await send(Uint8Array.from([1, 2, 3, 4]))).status).toBe(415);
    expect((await send(new Uint8Array())).status).toBe(400);
  });
});

describe('sending a recorded moving poster to the chat', () => {
  it('sends an MP4 or a GIF as an animation with its caption; refuses anything else', async () => {
    const calls = mockTelegram();
    const mp4 = Uint8Array.from([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    const gif = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0]);
    const send = (body: Uint8Array) =>
      api('/api/me/animation?name=Постер', { method: 'POST', user: ADMIN, body });
    expect((await send(mp4)).status).toBe(200);
    expect(callsTo(calls, 'sendAnimation')).toHaveLength(1);
    expect((await send(gif)).status).toBe(200);
    expect(callsTo(calls, 'sendAnimation')).toHaveLength(2);
    expect(callsTo(calls, 'sendDocument')).toHaveLength(0);
    expect((await send(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]))).status).toBe(415);
    expect((await send(new Uint8Array())).status).toBe(400);
  });

  it('sends it as a file to save (only to the person themself)', async () => {
    const calls = mockTelegram();
    const mp4 = Uint8Array.from([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    const send = (q: string) =>
      api(`/api/me/animation?name=Постер&${q}`, { method: 'POST', user: ADMIN, body: mp4 });
    expect((await send('as=file')).status).toBe(200);
    expect(callsTo(calls, 'sendDocument')).toHaveLength(1);
    expect(callsTo(calls, 'sendAnimation')).toHaveLength(0);
    expect((await send('as=file&to=group&kind=event&id=1')).status).toBe(400);
  });
});

describe('saving a recorded poster on the device', () => {
  it('keeps the file a day behind a signed link that downloads it; refuses other files', async () => {
    const mp4 = Uint8Array.from([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    const keep = (body: Uint8Array) =>
      api('/api/me/download?name=Постер', { method: 'POST', user: ADMIN, body });
    const res = await keep(mp4);
    expect(res.status).toBe(200);
    const { url, name } = (await res.json()) as { url: string; name: string };
    expect(name).toBe('Постер.mp4');
    const path = new URL(url).pathname + new URL(url).search;
    const file = await api(path);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-disposition')).toContain('attachment');
    expect(file.headers.get('access-control-allow-origin')).toBe('*');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(mp4);
    // A changed signature opens nothing.
    // (Its first character swapped for another: a fixed one would sometimes be the same.)
    expect(
      (await api(path.replace(/s=([0-9a-f])/, (_, c) => `s=${c === '0' ? '1' : '0'}`))).status,
    ).toBe(403);
    expect((await keep(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]))).status).toBe(415);
    expect((await keep(new Uint8Array())).status).toBe(400);
  });

  it('sends a file of several parts whole, with its length ahead (Telegram Desktop needs it)', async () => {
    // About 4 MB: three stored parts. Without the length Telegram Desktop kept only the first chunk.
    const big = new Uint8Array(4_200_000);
    for (let i = 0; i < big.length; i++) big[i] = (i * 31) & 255;
    big.set([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70], 0);
    const res = await api('/api/me/download?name=big', { method: 'POST', user: ADMIN, body: big });
    const { url } = (await res.json()) as { url: string };
    const file = await api(new URL(url).pathname + new URL(url).search);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-length')).toBe(String(big.length));
    expect(file.headers.get('cache-control')).toContain('no-transform');
    const back = new Uint8Array(await file.arrayBuffer());
    expect(back.length).toBe(big.length);
    let differ = 0;
    for (let i = 0; i < big.length; i++) if (back[i] !== big[i]) differ++;
    expect(differ).toBe(0);
  }, 30_000);

  // A file of several pieces, each its own request (a 30 MB video in one failed at the last step).
  const bigFile = (n: number) => {
    const b = new Uint8Array(n);
    for (let i = 0; i < b.length; i++) b[i] = (i * 7 + (i >> 12)) & 255;
    b.set([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70], 0);
    return b;
  };
  const sameBytes = (a: Uint8Array, b: Uint8Array) => {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  };
  const sendInPieces = async (big: Uint8Array, user = ADMIN) => {
    const piece = (i: number) =>
      big.subarray(i * DOWNLOAD_CHUNK_BYTES, (i + 1) * DOWNLOAD_CHUNK_BYTES);
    const kept = await apiJson<{ id: number; url: string }>(
      `/api/me/download?name=big&size=${big.length}`,
      { method: 'POST', user, body: piece(0) },
    );
    for (let i = 1; i * DOWNLOAD_CHUNK_BYTES < big.length; i++)
      expect(
        (await api(`/api/me/download/${kept.id}/${i}`, { method: 'POST', user, body: piece(i) }))
          .status,
      ).toBe(200);
    return kept;
  };

  it('takes a big file in pieces and gives it back whole from the file store', async () => {
    const big = bigFile(DOWNLOAD_CHUNK_BYTES * 2 + 12_345);
    const kept = await sendInPieces(big);
    const file = await api(new URL(kept.url).pathname + new URL(kept.url).search);
    expect(file.headers.get('content-length')).toBe(String(big.length));
    expect(sameBytes(new Uint8Array(await file.arrayBuffer()), big)).toBe(true);
    // Kept in the key-value store, not in D1.
    expect(await env.FILES!.get(`dl:${kept.id}:2`, 'arrayBuffer')).not.toBeNull();
    // Only its owner adds to it; a piece of the wrong size is refused.
    const piece = big.subarray(DOWNLOAD_CHUNK_BYTES, DOWNLOAD_CHUNK_BYTES * 2);
    const other = fakeUser('Чужой');
    expect(
      (await api(`/api/me/download/${kept.id}/1`, { method: 'POST', user: other, body: piece }))
        .status,
    ).toBe(404);
    expect(
      (
        await api(`/api/me/download/${kept.id}/1`, {
          method: 'POST',
          user: ADMIN,
          body: piece.subarray(1),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api(`/api/me/download?name=x&size=50000000`, {
          method: 'POST',
          user: ADMIN,
          body: big.subarray(0, DOWNLOAD_CHUNK_BYTES),
        })
      ).status,
    ).toBe(413);
  }, 60_000);

  it('keeps it in D1 as text when there is no file store', async () => {
    const big = bigFile(DOWNLOAD_CHUNK_BYTES + 1_000_000);
    const db = getDb(env.DB);
    const owner = await apiJson<{ id: number }>('/api/me/download?name=small', {
      method: 'POST',
      user: ADMIN,
      body: big.subarray(0, 100),
    });
    const row = await db.query.downloads.findFirst();
    const store = { db };
    const kept = await storeDownload(store, row!.userId, 'd1', big);
    expect(kept.id).toBeGreaterThan(owner.id);
    const back = await downloadStream(store, kept.id);
    expect(sameBytes(new Uint8Array(await new Response(back!.body).arrayBuffer()), big)).toBe(true);
    const stored = await env.DB.prepare(
      'SELECT typeof(data) AS t FROM download_parts WHERE download_id = ? LIMIT 1',
    )
      .bind(kept.id)
      .first<{ t: string }>();
    expect(stored?.t).toBe('text');
  }, 60_000);

  it('the bot sends a file sent in pieces (as a file to save)', async () => {
    const big = bigFile(DOWNLOAD_CHUNK_BYTES + 500);
    const kept = await sendInPieces(big);
    const calls = mockTelegram();
    const res = await api(`/api/me/animation?name=Фон&from=${kept.id}&as=file`, {
      method: 'POST',
      user: ADMIN,
    });
    expect(res.status).toBe(200);
    expect(callsTo(calls, 'sendDocument')).toHaveLength(1);
    expect(callsTo(calls, 'sendDocument')[0]!.body.document).toEqual({ upload: true });
    // Someone else's file isn't sent.
    expect(
      (
        await api(`/api/me/animation?name=x&from=${kept.id}`, {
          method: 'POST',
          user: fakeUser('Чужой'),
        })
      ).status,
    ).toBe(404);
  }, 60_000);
});

describe('statistics', () => {
  it('totals, per person, per meeting and per event for a period; leaders only', async () => {
    const g = await createGroup('Статистика');
    const add = async (firstName: string) =>
      (
        await apiJson<{ userId: number }>(`/api/groups/${g}/members`, {
          method: 'POST',
          user: ADMIN,
          json: { firstName },
        })
      ).userId;
    const anna = await add('Анна');
    const boris = await add('Борис');
    const today = localDate(Date.now(), 'Europe/Riga');
    const meeting = async (
      title: string,
      roll: { userId: number; status: string }[],
      guestNames: string[] = [],
    ) => {
      const m = await post<MeetingRow>(`/api/groups/${g}/meetings`, {
        date: today,
        startTime: '00:00',
        title,
        durationMin: 15,
      });
      await apiJson(`/api/meetings/${m.id}/roll`, {
        method: 'PUT',
        user: ADMIN,
        json: { entries: roll, guestCount: 1, guestNames },
      });
    };
    await meeting(
      'Первая',
      [
        { userId: anna, status: 'present' },
        { userId: boris, status: 'absent' },
      ],
      ['Илья'],
    );
    // Two names with a count of 1: the count follows the names; «илья» is the same guest.
    await meeting(
      'Вторая',
      [
        { userId: anna, status: 'late' },
        { userId: boris, status: 'absent' },
      ],
      ['илья', 'Ольга'],
    );
    await meeting('Третья', [
      { userId: anna, status: 'present' },
      { userId: boris, status: 'absent' },
    ]);

    const s = await apiJson<GroupStatistics>(
      `/api/groups/${g}/statistics?from=${today}&to=${today}`,
      { user: ADMIN },
    );
    expect(s.summary).toMatchObject({
      meetingsHeld: 3,
      averageRate: 50,
      guests: 4,
      totalCame: 7,
      membersCame: 3,
      namedGuests: 2,
      late: 1,
      faithful: 1,
      atRisk: 1,
    });
    expect(s.series).toHaveLength(3);
    const a = s.people.find((p) => p.userId === anna)!;
    const b = s.people.find((p) => p.userId === boris)!;
    expect(a).toMatchObject({ present: 2, late: 1, percent: 100, streak: 0 });
    expect(b).toMatchObject({ absent: 3, percent: 0, streak: 3, lastSeen: null });
    expect(s.meetings.map((m) => m.rate)).toEqual([50, 50, 50]);
    expect(s.meetings.map((m) => m.guestNames)).toEqual([['Илья'], ['илья', 'Ольга'], []]);
    expect(s.guests.map((x) => [x.name, x.visits])).toEqual([
      ['илья', 2],
      ['Ольга', 1],
    ]);
    // The roll call offers guests named at the ministry's other meetings.
    const third = s.meetings[2]!.id;
    const r = await apiJson<RollResponse>(`/api/meetings/${third}/roll`, { user: ADMIN });
    expect(r.guestNames).toEqual([]);
    expect(r.knownGuests).toEqual(['илья', 'Ольга']);
    // People per day by kind: 2, 3 and 2 came (members + guests); best day 3.
    expect(s.kinds).toEqual([
      expect.objectContaining({ kind: null, meetings: 3, days: 3, people: 7, averagePeople: 2.3 }),
    ]);
    expect(s.kinds[0]!.best?.people).toBe(3);

    // A meeting where nobody came is left out of people per day (not counted as 0).
    const empty0 = await post<MeetingRow>(`/api/groups/${g}/meetings`, {
      date: today,
      startTime: '00:00',
      title: 'Пустая',
      durationMin: 15,
    });
    await apiJson(`/api/meetings/${empty0.id}/roll`, {
      method: 'PUT',
      user: ADMIN,
      json: { entries: [], guestCount: 0 },
    });
    const s2 = await apiJson<GroupStatistics>(
      `/api/groups/${g}/statistics?from=${today}&to=${today}`,
      { user: ADMIN },
    );
    expect(s2.kinds[0]).toMatchObject({ meetings: 4, days: 3, people: 7, averagePeople: 2.3 });
    expect(s2.summary.averagePeople).toBe(2.3);

    // Outside the period: nothing held.
    const before = addDays(today, -40);
    const empty = await apiJson<GroupStatistics>(
      `/api/groups/${g}/statistics?from=${before}&to=${addDays(before, 5)}`,
      { user: ADMIN },
    );
    expect(empty.summary.meetingsHeld).toBe(0);
    expect(
      (await api(`/api/groups/${g}/statistics`, { user: fakeUser('Посторонний') })).status,
    ).toBe(403);
  });

  it('narrows to one repeating meeting (same weekday and time)', async () => {
    const g = await createGroup('Статистика по встрече');
    const { userId: anna } = await apiJson<{ userId: number }>(`/api/groups/${g}/members`, {
      method: 'POST',
      user: ADMIN,
      json: { firstName: 'Анна' },
    });
    const today = localDate(Date.now(), 'Europe/Riga');
    const held = async (startTime: string, title: string) => {
      const m = await post<MeetingRow>(`/api/groups/${g}/meetings`, {
        date: today,
        startTime,
        title,
        durationMin: 15,
      });
      await apiJson(`/api/meetings/${m.id}/roll`, {
        method: 'PUT',
        user: ADMIN,
        json: { entries: [{ userId: anna, status: 'present' }], guestCount: 0 },
      });
    };
    await held('00:00', 'Молитва');
    await held('00:00', 'Молитва');
    await held('00:10', 'Хор');
    await held('00:10', 'Хор');
    await held('00:10', 'Хор');
    const url = `/api/groups/${g}/statistics?from=${today}&to=${today}`;
    const all = await apiJson<GroupStatistics>(url, { user: ADMIN });
    expect(all.only).toBeNull();
    expect(all.summary.meetingsHeld).toBe(5);
    expect(all.sources.map((x) => [x.time, x.title, x.meetings])).toEqual([
      ['00:10', 'Хор', 3],
      ['00:00', 'Молитва', 2],
    ]);
    const key = all.sources.find((x) => x.time === '00:00')!.key;
    const one = await apiJson<GroupStatistics>(`${url}&only=${encodeURIComponent(key)}`, {
      user: ADMIN,
    });
    expect(one.only).toBe(key);
    expect(one.summary.meetingsHeld).toBe(2);
    expect(one.meetings.every((m) => m.title === 'Молитва')).toBe(true);
    // An unknown key counts everything.
    const none = await apiJson<GroupStatistics>(`${url}&only=w9-99:99`, { user: ADMIN });
    expect(none.only).toBeNull();
    expect(none.summary.meetingsHeld).toBe(5);
  });
});
