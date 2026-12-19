import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { InputFile } from 'grammy';
import { and, asc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import {
  DOCUMENT_MAX_BYTES,
  DOWNLOAD_CHUNK_BYTES,
  IMAGE_SEND_MAX_BYTES,
  POSTER_AUDIENCES,
  addDays,
  zonedToUtc,
  type PosterAudience,
  type AttendanceExport,
  type TreasuryExport,
} from '@church/shared';
import type { Env } from '../env';
import type { AuthVariables } from '../auth/middleware';
import {
  attendance,
  downloads,
  events,
  meetings,
  memberships,
  transactions,
  users,
  type EventRow,
  type Meeting,
} from '../db/schema';
import { assertCan } from '../lib/access';
import { audit } from '../lib/audit';
import { getChurch } from '../lib/church';
import { recordNotification } from '../lib/notifications';
import {
  beginDownload,
  DOWNLOAD_MAX_BYTES,
  downloadStream,
  putChunk,
  signedDownloadUrl,
  storeDownload,
} from '../lib/downloads';
import { drainOutbox, enqueue } from '../lib/outbox';
import { posterRecipients } from '../lib/posterSend';
import { mayPublish } from '../lib/publishRequests';
import { botApi, isUnreachableError } from '../lib/telegram';
import { groupStatistics } from '../lib/statistics';
import { toTransactionRows } from '../lib/treasury';
import { idParam } from './util';

type App = { Bindings: Env; Variables: AuthVariables };

const OUT = sql`${transactions.kind} IN ('expense', 'event_expense')`;
const signed = sql<number>`coalesce(sum(case when ${OUT} then -${transactions.amountCents} else ${transactions.amountCents} end), 0)`;

function yearParam(raw: string | undefined): number {
  const y = Number(raw);
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : new Date().getUTCFullYear();
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The period asked for: `from`..`to` (inclusive local dates), else the whole `year`. */
function periodParam(c: { req: { query: (k: string) => string | undefined } }) {
  const from = c.req.query('from');
  const to = c.req.query('to');
  if (
    from &&
    to &&
    DAY.test(from) &&
    DAY.test(to) &&
    from <= to &&
    from >= '2000-01-01' &&
    to <= '2100-12-31'
  )
    return { from, to, year: Number(from.slice(0, 4)) };
  const year = yearParam(c.req.query('year'));
  return { from: `${year}-01-01`, to: `${year}-12-31`, year };
}

/** Data for reports, built on the phone (the Worker's CPU budget is too small for PDF/Excel). */
export const groupReportRoutes = new Hono<App>();

/** GET /groups/:id/statistics?from=&to=&only= — everything the statistics screen shows. */
groupReportRoutes.get('/:id/statistics', async (c) => {
  const db = c.get('db');
  const group = await assertCan(db, c.get('user'), idParam(c), 'people.view');
  const { from, to } = periodParam(c);
  const { timezone } = await getChurch(db);
  // Only one repeating meeting (a schedule, a series or a weekday + time), when asked.
  const only = c.req.query('only');
  return c.json(
    await groupStatistics(
      db,
      group,
      { from, to },
      timezone,
      only && /^[srw][\w:-]{1,40}$/.test(only) ? only : null,
    ),
  );
});

groupReportRoutes.get('/:id/treasury/export', async (c) => {
  const db = c.get('db');
  const group = await assertCan(db, c.get('user'), idParam(c), 'reports');
  const { from, to, year } = periodParam(c);
  const church = await getChurch(db);
  const live = and(eq(transactions.groupId, group.id), isNull(transactions.voidedAt));
  const [rows, [opening], [closing]] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(
        and(live, gte(transactions.occurredOn, from), lt(transactions.occurredOn, addDays(to, 1))),
      )
      .orderBy(asc(transactions.occurredOn), asc(transactions.id))
      .limit(10_000),
    db
      .select({ total: signed })
      .from(transactions)
      .where(and(live, lt(transactions.occurredOn, from))),
    db
      .select({ total: signed })
      .from(transactions)
      .where(and(live, lt(transactions.occurredOn, addDays(to, 1)))),
  ]);
  const body: TreasuryExport = {
    year,
    from,
    to,
    groupName: group.name,
    currency: church.currency,
    openingCents: Number(opening?.total ?? 0),
    closingCents: Number(closing?.total ?? 0),
    transactions: await toTransactionRows(db, c.env.WEBHOOK_SECRET, rows),
  };
  return c.json(body);
});

groupReportRoutes.get('/:id/attendance/export', async (c) => {
  const db = c.get('db');
  const group = await assertCan(db, c.get('user'), idParam(c), 'reports');
  const period = periodParam(c);
  const { year } = period;
  const { timezone } = await getChurch(db);
  const from = zonedToUtc(period.from, '00:00', timezone).toISOString();
  const to = zonedToUtc(addDays(period.to, 1), '00:00', timezone).toISOString();
  const held = await db
    .select({
      id: meetings.id,
      startsAt: meetings.startsAt,
      title: meetings.title,
      guestCount: meetings.guestCount,
    })
    .from(meetings)
    .where(
      and(
        eq(meetings.groupId, group.id),
        eq(meetings.status, 'done'),
        gte(meetings.startsAt, from),
        lt(meetings.startsAt, to),
      ),
    )
    .orderBy(asc(meetings.startsAt))
    .limit(400);
  const ids = held.map((m) => m.id);
  const marks = ids.length
    ? await db
        .select({
          meetingId: attendance.meetingId,
          userId: attendance.userId,
          status: attendance.status,
        })
        .from(attendance)
        .where(inArray(attendance.meetingId, ids))
    : [];
  // Current members, plus anyone who was marked this year but has since left.
  const active = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.groupId, group.id), eq(memberships.status, 'active')));
  const everyone = [...new Set([...active.map((a) => a.userId), ...marks.map((m) => m.userId)])];
  const people = everyone.length
    ? await db
        .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
        .from(users)
        .where(inArray(users.id, everyone))
        .orderBy(users.firstName, users.lastName)
    : [];
  const byKey = new Map(marks.map((m) => [`${m.meetingId}:${m.userId}`, m.status]));
  const body: AttendanceExport = {
    year,
    from: period.from,
    to: period.to,
    groupName: group.name,
    meetings: held,
    rows: people.map((p) => ({
      member: p,
      statuses: held.map((m) => byKey.get(`${m.id}:${p.id}`) ?? null),
    })),
  };
  return c.json(body);
});

/**
 * POST /api/me/document?name=report.xlsx — the bot sends the uploaded file to the user's
 * own chat. Telegram's in-app browser can't reliably save downloads, a chat file can.
 */
export const documentRoutes = new Hono<App>();

const SAFE_NAME = /^[\p{L}\p{N} ._()«»–—-]{1,80}\.(pdf|xlsx)$/u;

documentRoutes.post('/', async (c) => {
  const user = c.get('user');
  if (!user.telegramId) throw new HTTPException(400, { message: 'no_telegram' });
  const name = c.req.query('name') ?? '';
  if (!SAFE_NAME.test(name)) throw new HTTPException(400, { message: 'bad_name' });
  const declared = Number(c.req.header('content-length') ?? 0);
  if (declared > DOCUMENT_MAX_BYTES) throw new HTTPException(413, { message: 'too_large' });
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.length === 0) throw new HTTPException(400, { message: 'empty' });
  if (bytes.length > DOCUMENT_MAX_BYTES) throw new HTTPException(413, { message: 'too_large' });
  // Only our two formats: PDF ("%PDF") or XLSX (a ZIP, "PK\x03\x04").
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  if (!(name.endsWith('.pdf') ? isPdf : isZip)) {
    throw new HTTPException(415, { message: 'unsupported_file' });
  }
  try {
    await botApi(c.env).sendDocument(user.telegramId, new InputFile(bytes, name));
  } catch (err) {
    if (isUnreachableError(err)) throw new HTTPException(409, { message: 'bot_blocked' });
    throw err;
  }
  return c.json({ ok: true });
});

/** A recorded poster loop: up to ~30 MB for a large GIF (Telegram takes 50 MB). */
const ANIMATION_MAX_BYTES = 45_000_000;

/**
 * The person's own picture (an event poster, built on the phone) to their chat with the
 * bot: as a photo (easy to forward) or as a file (full quality). PNG or JPEG only.
 */
export const photoRoutes = new Hono<App>();

photoRoutes.post('/', async (c) => {
  const user = c.get('user');
  if (!user.telegramId) throw new HTTPException(400, { message: 'no_telegram' });
  const asFile = c.req.query('as') === 'file';
  // A photo is squeezed by Telegram (10 MB at most); a file keeps a big own-size poster whole.
  const max = asFile ? ANIMATION_MAX_BYTES : IMAGE_SEND_MAX_BYTES;
  const declared = Number(c.req.header('content-length') ?? 0);
  if (declared > max) throw new HTTPException(413, { message: 'too_large' });
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.length === 0) throw new HTTPException(400, { message: 'empty' });
  if (bytes.length > max) throw new HTTPException(413, { message: 'too_large' });
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!png && !jpg) throw new HTTPException(415, { message: 'unsupported_file' });
  const raw = (c.req.query('name') ?? 'poster').replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 60);
  const file = new InputFile(bytes, `${raw || 'poster'}.${png ? 'png' : 'jpg'}`);
  const caption = (c.req.query('caption') ?? '').slice(0, 200) || undefined;
  try {
    if (asFile) await botApi(c.env).sendDocument(user.telegramId, file, { caption });
    else await botApi(c.env).sendPhoto(user.telegramId, file, { caption });
  } catch (err) {
    if (isUnreachableError(err)) throw new HTTPException(409, { message: 'bot_blocked' });
    throw err;
  }
  return c.json({ ok: true });
});

/**
 * A moving poster recorded on the phone (lib/recorder.ts) to the person's own chat, with
 * what / when / where under it: an MP4 or a GIF, both sent as an animation so they play in
 * the chat (long-press to save to the phone or forward to WhatsApp). `?as=file` sends it
 * as a file instead (the exact file, any size the poster was made in, to download).
 *
 * `?to=` sends it on to others as well (`people` with `users=1,2`, `group`, `church`,
 * `serving`) for the event or meeting `kind` + `id`: those who may publish there (church
 * admins for the whole church). The sender gets it first; the others get the very same
 * file through the outbox, so it is uploaded only once.
 */
export const animationRoutes = new Hono<App>();

/** A stream read piece by piece, as the Telegram library takes a file to pass on. */
async function* streamed(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    yield value;
  }
}

/**
 * POST /me/download?name= — a recorded poster or picture (MP4, GIF, PNG) kept for a day
 * to be saved on the person's own phone or computer: answers a signed link, which the app
 * hands to Telegram's «download file» (the device's own save dialog).
 */
export const downloadRoutes = new Hono<App>();

downloadRoutes.post('/', async (c) => {
  const user = c.get('user');
  if (Number(c.req.header('content-length') ?? 0) > DOWNLOAD_MAX_BYTES)
    throw new HTTPException(413, { message: 'too_large' });
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const store = { db: c.get('db'), kv: c.env.FILES };
  const name = c.req.query('name') ?? 'poster';
  // `size`: the whole file's size, this the first of its pieces (the rest follow below).
  const size = c.req.query('size');
  const row = size
    ? await beginDownload(store, user.id, name, Number(size), bytes)
    : await storeDownload(store, user.id, name, bytes);
  const url = new URL(await signedDownloadUrl(c.env.WEBHOOK_SECRET, row.id), c.req.url);
  return c.json({ id: row.id, url: url.toString(), name: row.name });
});

/** POST /me/download/:id/:idx — the next piece of a file begun above (the person's own). */
downloadRoutes.post('/:id/:idx', async (c) => {
  const user = c.get('user');
  const db = c.get('db');
  const id = Number(c.req.param('id'));
  const row = Number.isSafeInteger(id)
    ? await db.query.downloads.findFirst({ where: eq(downloads.id, id) })
    : undefined;
  if (!row || row.userId !== user.id) throw new HTTPException(404, { message: 'not_found' });
  if (Number(c.req.header('content-length') ?? 0) > DOWNLOAD_CHUNK_BYTES)
    throw new HTTPException(413, { message: 'too_large' });
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  await putChunk({ db, kv: c.env.FILES }, row, Number(c.req.param('idx')), bytes);
  return c.json({ ok: true });
});

animationRoutes.post('/', async (c) => {
  const user = c.get('user');
  if (!user.telegramId) throw new HTTPException(400, { message: 'no_telegram' });
  const db = c.get('db');
  const raw = (c.req.query('name') ?? 'poster').replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 60);
  let file: InputFile;
  // `from`: a file already sent in pieces (POST /me/download), handed to Telegram as a
  // stream — a big video read whole here took longer than a request may work.
  const from = c.req.query('from');
  if (from) {
    const id = Number(from);
    const row = Number.isSafeInteger(id)
      ? await db.query.downloads.findFirst({ where: eq(downloads.id, id) })
      : undefined;
    if (!row || row.userId !== user.id) throw new HTTPException(404, { message: 'not_found' });
    if (row.mime !== 'video/mp4' && row.mime !== 'image/gif')
      throw new HTTPException(415, { message: 'unsupported_file' });
    const kept = await downloadStream({ db, kv: c.env.FILES }, id);
    if (!kept) throw new HTTPException(404, { message: 'not_found' });
    file = new InputFile(
      streamed(kept.body),
      `${raw || 'poster'}.${row.mime === 'video/mp4' ? 'mp4' : 'gif'}`,
    );
  } else {
    const declared = Number(c.req.header('content-length') ?? 0);
    if (declared > ANIMATION_MAX_BYTES) throw new HTTPException(413, { message: 'too_large' });
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (bytes.length === 0) throw new HTTPException(400, { message: 'empty' });
    if (bytes.length > ANIMATION_MAX_BYTES) throw new HTTPException(413, { message: 'too_large' });
    // An MP4 has "ftyp" at byte 4; a GIF starts with "GIF8".
    const mp4 = bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
    const gif = bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38;
    if (!mp4 && !gif) throw new HTTPException(415, { message: 'unsupported_file' });
    file = new InputFile(bytes, `${raw || 'poster'}.${mp4 ? 'mp4' : 'gif'}`);
  }
  const caption = (c.req.query('caption') ?? '').slice(0, 1024) || undefined;
  const to = (c.req.query('to') ?? 'me') as PosterAudience;
  if (!POSTER_AUDIENCES.includes(to)) throw new HTTPException(400, { message: 'audience' });
  // A file to save goes only to the person themself.
  if (c.req.query('as') === 'file' && to !== 'me')
    throw new HTTPException(400, { message: 'audience' });
  // Others too: check first, so nothing is sent when it isn't allowed.
  let target: { kind: 'event' | 'meeting'; item: EventRow | Meeting } | null = null;
  if (to !== 'me') {
    const kind = c.req.query('kind') === 'meeting' ? 'meeting' : 'event';
    const id = Number(c.req.query('id'));
    const item = Number.isSafeInteger(id)
      ? kind === 'meeting'
        ? await db.query.meetings.findFirst({ where: eq(meetings.id, id) })
        : await db.query.events.findFirst({ where: eq(events.id, id) })
      : undefined;
    if (!item) throw new HTTPException(404, { message: 'not_found' });
    if (!(await mayPublish(db, user, item.groupId, kind)) || (to === 'church' && !user.isAdmin))
      throw new HTTPException(403, { message: 'forbidden' });
    target = { kind, item };
  }
  // «As a file»: the very file made on the phone, to save (Telegram plays an animation
  // smaller and may turn it into its own video). Only to the person themself.
  if (c.req.query('as') === 'file') {
    try {
      await botApi(c.env).sendDocument(user.telegramId, file, { caption });
    } catch (err) {
      if (isUnreachableError(err)) throw new HTTPException(409, { message: 'bot_blocked' });
      throw err;
    }
    return c.json({ ok: true, sent: 0 });
  }
  let sent;
  try {
    sent = await botApi(c.env).sendAnimation(user.telegramId, file, { caption });
  } catch (err) {
    if (isUnreachableError(err)) throw new HTTPException(409, { message: 'bot_blocked' });
    throw err;
  }
  if (!target) return c.json({ ok: true, sent: 0 });

  // The file Telegram now keeps (an animation, or a video/document it turned it into).
  const kept = sent as typeof sent & { video?: { file_id: string } };
  const fileId = kept.animation?.file_id ?? kept.video?.file_id ?? kept.document?.file_id;
  if (!fileId) throw new HTTPException(502, { message: 'no_file' });
  const chosen = (c.req.query('users') ?? '')
    .split(',')
    .map(Number)
    .filter((n) => Number.isSafeInteger(n) && n > 0)
    .slice(0, 500);
  const recipients = await posterRecipients(db, {
    audience: to as Exclude<PosterAudience, 'me'>,
    kind: target.kind,
    item: target.item,
    userIds: chosen,
    senderId: user.id,
    senderChatId: user.telegramId,
  });
  const batch = `${sent.message_id}:${user.telegramId}`;
  for (const r of recipients) {
    await enqueue(db, {
      chatId: r.chatId,
      method: 'sendAnimation',
      payload: { chat_id: r.chatId, animation: fileId, ...(caption ? { caption } : {}) },
      dedupeKey: `poster:${batch}:${r.chatId}`,
    });
    await recordNotification(db, {
      userId: r.userId,
      kind: target.kind === 'event' ? 'event_reminder' : 'meeting_announce',
      title: target.item.title,
      body: caption ?? '',
      link:
        target.kind === 'event'
          ? { type: 'event', eventId: target.item.id }
          : { type: 'task', meetingId: target.item.id },
    });
  }
  await audit(db, {
    actorUserId: user.id,
    action: 'poster_sent',
    entity: target.kind === 'event' ? 'event' : 'group',
    entityId: target.kind === 'event' ? target.item.id : target.item.groupId,
    groupId: target.item.groupId,
    data: { to, kind: target.kind, refId: target.item.id, sent: recipients.length },
  });
  c.executionCtx.waitUntil(
    drainOutbox(db, botApi(c.env), { limit: 100 }).catch((err) =>
      console.error('poster drain', err),
    ),
  );
  return c.json({ ok: true, sent: recipients.length });
});
