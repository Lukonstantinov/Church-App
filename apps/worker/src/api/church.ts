import { downloadStream, verifyDownloadSignature } from '../lib/downloads';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { eq } from 'drizzle-orm';
import {
  BAKE_PARTS,
  LOGO_MAX_BYTES,
  LOOP_MAX_BYTES,
  MEDIA_MAX_BYTES,
  loopUrl,
  updateChurchSchema,
  churchStudioSchema,
  updateMeSchema,
} from '@church/shared';
import { isDeveloper, type Env } from '../env';
import { requireTelegramAuth, type AuthVariables } from '../auth/middleware';
import { getDb } from '../db/client';
import { churchSettings, groups, media, users } from '../db/schema';
import { audit } from '../lib/audit';
import { getChurch, isValidTimezone } from '../lib/church';
import { fileStream } from '../lib/files';
import {
  assertLoop,
  fromBase64,
  readImageUpload,
  readLoopUpload,
  storeMedia,
  toBase64,
  verifyFileSignature,
  verifyMediaSignature,
} from '../lib/media';
import { syncTelegramBirthdays } from '../lib/birthdays';
import { botApi } from '../lib/telegram';
import { loadMe } from '../lib/users';
import { parseBody } from './util';

type App = { Bindings: Env; Variables: AuthVariables };

/** PATCH /api/me — the user's own preferences (language). */
export const meRoutes = new Hono<App>();

meRoutes.patch('/', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const { locale } = await parseBody(c, updateMeSchema);
  await db.update(users).set({ locale }).where(eq(users.id, user.id));
  return c.json(await loadMe(db, { ...user, locale }, isDeveloper(c.env, user)));
});

/** /api/church — settings. Everyone can read; only admins change them. */
export const churchRoutes = new Hono<App>();

function requireAdmin(c: { get: (k: 'user') => AuthVariables['user'] }) {
  if (!c.get('user').isAdmin) throw new HTTPException(403, { message: 'forbidden' });
}

churchRoutes.get('/', async (c) => c.json(await getChurch(c.get('db'))));

/** A main-page part recorded as a looping video (Design studio); church admins only. */
churchRoutes.post('/loops', async (c) => {
  requireAdmin(c);
  const bytes = await readLoopUpload(c.req, LOOP_MAX_BYTES);
  const id = await storeMedia(c.get('db'), {
    groupId: null,
    kind: 'event',
    bytes,
    mime: 'video/mp4',
    createdBy: c.get('user').id,
  });
  return c.json({ id, url: loopUrl(id) }, 201);
});

/** The Design studio saves the main page (its parts and background); church admins only. */
churchRoutes.put('/studio', async (c) => {
  requireAdmin(c);
  const db = c.get('db');
  const input = await parseBody(c, churchStudioSchema);
  // The main page's icon animations use the church logo or an emoji (no uploaded pictures).
  for (const part of Object.values(input.screenLook ?? {}))
    if (part) {
      if (part.icon) part.icon = { emoji: part.icon.emoji ?? null };
      // No uploaded pictures on the main page (they belong to a ministry).
      delete part.photo;
      delete part.photo2;
    }
  for (const [key, part] of Object.entries(input.screenLook ?? {}))
    if (part?.baked) {
      if (!(BAKE_PARTS as readonly string[]).includes(key)) part.baked = null;
      else await assertLoop(db, null, part.baked.mediaId);
    }
  const patch: Partial<typeof churchSettings.$inferInsert> = {};
  if (input.screenLook !== undefined) patch.screenLook = input.screenLook;
  if (input.appBackground !== undefined) patch.appBackground = input.appBackground;
  if (Object.keys(patch).length > 0)
    await db.update(churchSettings).set(patch).where(eq(churchSettings.id, 1));
  // One background for the whole app: every ministry's pages get it too.
  if (input.everywhere && input.appBackground !== undefined)
    await db.update(groups).set({ pageBackground: input.appBackground });
  return c.json(await getChurch(db));
});

churchRoutes.patch('/', async (c) => {
  requireAdmin(c);
  const db = c.get('db');
  const input = await parseBody(c, updateChurchSchema);
  if (input.timezone !== undefined && !isValidTimezone(input.timezone)) {
    throw new HTTPException(400, { message: 'invalid_timezone' });
  }
  if (Object.keys(input).length > 0) {
    await db.update(churchSettings).set(input).where(eq(churchSettings.id, 1));
    await audit(db, {
      actorUserId: c.get('user').id,
      action: 'church_updated',
      entity: 'group',
      entityId: 0,
      data: input,
    });
  }
  return c.json(await getChurch(db));
});

churchRoutes.put('/logo', async (c) => {
  requireAdmin(c);
  const db = c.get('db');
  const { bytes, mime } = await readImageUpload(c.req, LOGO_MAX_BYTES);
  await db
    .update(churchSettings)
    .set({ logoData: toBase64(bytes), logoMime: mime, logoUpdatedAt: new Date().toISOString() })
    .where(eq(churchSettings.id, 1));
  await audit(db, {
    actorUserId: c.get('user').id,
    action: 'logo_updated',
    entity: 'group',
    entityId: 0,
  });
  return c.json(await getChurch(db));
});

/**
 * The bot's own profile photo, which Telegram also uses as the icon of the app's phone
 * shortcut. Body: a square JPEG (made in the browser). Sent straight to Telegram.
 */
churchRoutes.put('/bot-photo', async (c) => {
  requireAdmin(c);
  const { bytes, mime } = await readImageUpload(c.req, MEDIA_MAX_BYTES);
  if (mime !== 'image/jpeg') throw new HTTPException(400, { message: 'jpeg_only' });
  const form = new FormData();
  form.append('photo', JSON.stringify({ type: 'static', photo: 'attach://file' }));
  form.append('file', new Blob([bytes], { type: 'image/jpeg' }), 'photo.jpg');
  const res = await fetch(`https://api.telegram.org/bot${c.env.BOT_TOKEN}/setMyProfilePhoto`, {
    method: 'POST',
    body: form,
  });
  const out = (await res.json().catch(() => ({ ok: false }))) as { ok: boolean };
  if (!out.ok) throw new HTTPException(502, { message: 'telegram_failed' });
  await audit(c.get('db'), {
    actorUserId: c.get('user').id,
    action: 'bot_photo_updated',
    entity: 'group',
    entityId: 0,
  });
  return c.json({ ok: true });
});

/**
 * POST /api/church/birthdays/sync — looks up the birthdays people show on their Telegram
 * profile (those without one in the app) and fills them in. Church admins; also done
 * before each birthday list goes out.
 */
churchRoutes.post('/birthdays/sync', async (c) => {
  requireAdmin(c);
  const out = await syncTelegramBirthdays(c.get('db'), botApi(c.env));
  return c.json(out);
});

churchRoutes.delete('/logo', async (c) => {
  requireAdmin(c);
  const db = c.get('db');
  await db
    .update(churchSettings)
    .set({ logoData: null, logoMime: null, logoUpdatedAt: null })
    .where(eq(churchSettings.id, 1));
  return c.json(await getChurch(db));
});

/** GET /media/logo — public, cacheable (the URL carries a version). */
export const mediaRoutes = new Hono<{ Bindings: Env }>();

mediaRoutes.get('/logo', async (c) => {
  const row = await getDb(c.env.DB).query.churchSettings.findFirst({
    columns: { logoData: true, logoMime: true },
  });
  if (!row?.logoData || !row.logoMime) return c.body(null, 404);
  return c.body(fromBase64(row.logoData), 200, {
    'Content-Type': row.logoMime,
    'Cache-Control': c.req.query('v')
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff',
  });
});

/**
 * Free on-phone models the app downloads once (Google MediaPipe, Apache 2.0), relayed
 * through here: their own host doesn't let other sites' pages read them. Cached at the
 * edge and on the phone for a month; only these names, nothing else is fetched.
 */
const MODELS: Record<string, string> = {
  'selfie-multiclass':
    'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite',
  // Animals and everyday objects (cat, dog, horse, bird, car, bottle, chair… — 20 kinds):
  // used with the people model, and on its own where a photo has no people.
  deeplab:
    'https://storage.googleapis.com/mediapipe-models/image_segmenter/deeplab_v3/float32/1/deeplab_v3.tflite',
  // "Tap what to keep": finds the whole thing under a tap (any object, not only people).
  'magic-touch':
    'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite',
};

/** GET /media/model/:name — a model file for the phone (background removal). */
mediaRoutes.get('/model/:name', async (c) => {
  const url = MODELS[c.req.param('name')];
  if (!url) return c.body(null, 404);
  const res = await fetch(url, { cf: { cacheEverything: true, cacheTtl: 2_592_000 } });
  if (!res.ok || !res.body) return c.body(null, 502);
  return new Response(res.body, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'public, max-age=2592000, immutable',
      'X-Content-Type-Options': 'nosniff',
      ...(res.headers.get('content-length')
        ? { 'Content-Length': res.headers.get('content-length')! }
        : {}),
    },
  });
});

/** GET /media/m/:id?e=&s= — uploaded images (receipts, event photos) behind a signed URL. */
mediaRoutes.get('/m/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const exp = Number(c.req.query('e'));
  const sig = c.req.query('s') ?? '';
  if (!Number.isSafeInteger(id) || id <= 0) return c.body(null, 404);
  if (!(await verifyMediaSignature(c.env.WEBHOOK_SECRET, id, exp, sig))) return c.body(null, 403);
  const row = await getDb(c.env.DB).query.media.findFirst({
    columns: { data: true, mime: true },
    where: eq(media.id, id),
  });
  if (!row) return c.body(null, 404);
  return c.body(fromBase64(row.data), 200, {
    'Content-Type': row.mime,
    'Cache-Control': 'private, max-age=86400, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
});

/**
 * GET /media/v/:id — a recorded looping video (a part's animation or a moving poster).
 * Signed-in members only: posters can show people's photos and names. iPhones play a video only from a server that
 * answers byte ranges, so ranges are honoured.
 */
mediaRoutes.get('/v/:id', requireTelegramAuth, async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isSafeInteger(id) || id <= 0) return c.body(null, 404);
  const row = await getDb(c.env.DB).query.media.findFirst({
    columns: { data: true, mime: true },
    where: eq(media.id, id),
  });
  if (!row || row.mime !== 'video/mp4') return c.body(null, 404);
  const bytes = fromBase64(row.data);
  const headers = {
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('range') ?? '');
  if (!range) return c.body(bytes, 200, headers);
  const size = bytes.length;
  let start = range[1] ? Number(range[1]) : size - Number(range[2]);
  let end = range[1] && range[2] ? Number(range[2]) : size - 1;
  start = Math.max(0, start);
  end = Math.min(size - 1, end);
  if (start > end) return c.body(null, 416, { 'Content-Range': `bytes */${size}` });
  return c.body(bytes.slice(start, end + 1), 206, {
    ...headers,
    'Content-Range': `bytes ${start}-${end}/${size}`,
  });
});

/**
 * A streamed file with its length sent ahead. A Worker drops the Content-Length of a plain
 * stream (it goes out in chunks of unknown total), and Telegram Desktop's «download file»
 * then takes the first chunk for the whole file: a 3 KB "video" that Windows' player refuses
 * (0xC00D36C4). A FixedLengthStream keeps the length, so every downloader knows when it's done.
 */
function withLength(body: ReadableStream<Uint8Array>, bytes: number): ReadableStream<Uint8Array> {
  const fixed = new FixedLengthStream(bytes);
  void body.pipeTo(fixed.writable).catch(() => undefined);
  return fixed.readable;
}

/**
 * GET /media/d/:id?e=&s= — a recorded poster kept to be saved on the device (see
 * /me/download): sent as an attachment so phones and computers save it, readable from
 * Telegram's own pages (its «download file» fetches it there).
 */
mediaRoutes.get('/d/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const exp = Number(c.req.query('e'));
  const sig = c.req.query('s') ?? '';
  if (!Number.isSafeInteger(id) || id <= 0) return c.body(null, 404);
  if (!(await verifyDownloadSignature(c.env.WEBHOOK_SECRET, id, exp, sig)))
    return c.body(null, 403);
  const file = await downloadStream({ db: getDb(c.env.DB), kv: c.env.FILES }, id);
  if (!file) return c.body(null, 404);
  const { meta, body } = file;
  const ascii = meta.name.replace(/[^\x20-\x7e]/g, '_');
  return new Response(withLength(body, meta.bytes), {
    headers: {
      'Content-Type': meta.mime,
      'Content-Length': String(meta.bytes),
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(meta.name)}`,
      'Access-Control-Allow-Origin': '*',
      // no-transform: never compressed on the way (that would hide the length again).
      'Cache-Control': 'private, max-age=86400, no-transform',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

/** GET /media/g/:id/logo — an environment's logo (public like the church logo). */
mediaRoutes.get('/g/:id/logo', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isSafeInteger(id) || id <= 0) return c.body(null, 404);
  const db = getDb(c.env.DB);
  const group = await db.query.groups.findFirst({
    columns: { logoMediaId: true },
    where: eq(groups.id, id),
  });
  if (!group?.logoMediaId) return c.body(null, 404);
  const row = await db.query.media.findFirst({
    columns: { data: true, mime: true },
    where: eq(media.id, group.logoMediaId),
  });
  if (!row) return c.body(null, 404);
  return c.body(fromBase64(row.data), 200, {
    'Content-Type': row.mime,
    'Cache-Control': c.req.query('v')
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff',
  });
});

/** GET /media/f/:id?e=&s= — a post attachment behind a signed URL, streamed in parts. */
mediaRoutes.get('/f/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const exp = Number(c.req.query('e'));
  const sig = c.req.query('s') ?? '';
  if (!Number.isSafeInteger(id) || id <= 0) return c.body(null, 404);
  if (!(await verifyFileSignature(c.env.WEBHOOK_SECRET, id, exp, sig))) return c.body(null, 403);
  const file = await fileStream(getDb(c.env.DB), id);
  if (!file) return c.body(null, 404);
  const { meta, body } = file;
  // PDFs and pictures open in the viewer; other documents download.
  const inline = meta.mime === 'application/pdf' || meta.mime.startsWith('image/');
  const ascii = meta.name.replace(/[^\x20-\x7e]/g, '_');
  return new Response(withLength(body, meta.bytes), {
    headers: {
      'Content-Type': meta.mime,
      'Content-Length': String(meta.bytes),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(meta.name)}`,
      'Cache-Control': 'private, max-age=86400, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
    },
  });
});
