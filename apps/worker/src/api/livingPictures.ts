import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { desc, eq } from 'drizzle-orm';
import {
  LIVING_PICTURE_MAX_BYTES,
  livingPictureInputSchema,
  type LivingPictureDoc,
  type SavedLivingPicture,
} from '@church/shared';
import type { Env } from '../env';
import type { AuthVariables } from '../auth/middleware';
import { livingPictures, media } from '../db/schema';
import { readImageUpload, signedMediaUrl, storeMedia } from '../lib/media';
import { canDesign } from './announcements';
import { idParam, parseBody } from './util';

type App = { Bindings: Env; Variables: AuthVariables };

/**
 * /api/living-pictures — saved living pictures (a still picture with looping motion, for the
 * stage screen), church-wide: the same people who design posters make, open and share them;
 * the maker or a church admin changes or deletes one. The video itself is rendered on the
 * person's own phone or computer.
 */
export const livingPictureRoutes = new Hono<App>();

async function read(
  row: typeof livingPictures.$inferSelect,
  secret: string,
  userId: number,
): Promise<SavedLivingPicture | null> {
  let raw: unknown = null;
  try {
    raw = JSON.parse(row.doc);
  } catch {
    // Unreadable: left out of the list.
  }
  const doc = livingPictureInputSchema.safeParse({ ...(raw as object), name: row.name });
  if (!doc.success) return null;
  return {
    ...doc.data,
    id: row.id,
    pictureUrl: doc.data.pictureId ? await signedMediaUrl(secret, doc.data.pictureId) : null,
    mine: row.createdBy === userId,
  };
}

async function assertPicture(db: AuthVariables['db'], doc: LivingPictureDoc) {
  if (!doc.pictureId) return;
  const found = await db.query.media.findFirst({
    columns: { id: true },
    where: eq(media.id, doc.pictureId),
  });
  if (!found) throw new HTTPException(400, { message: 'invalid_media' });
}

async function assertMayChange(c: { get: (k: 'db' | 'user') => unknown }, id: number) {
  const db = c.get('db') as AuthVariables['db'];
  const user = c.get('user') as AuthVariables['user'];
  const row = await db.query.livingPictures.findFirst({ where: eq(livingPictures.id, id) });
  if (!row) throw new HTTPException(404, { message: 'not_found' });
  if (row.createdBy !== user.id && !user.isAdmin)
    throw new HTTPException(403, { message: 'forbidden' });
  return row;
}

livingPictureRoutes.get('/', async (c) => {
  if (!(await canDesign(c))) throw new HTTPException(403, { message: 'forbidden' });
  const rows = await c.get('db').select().from(livingPictures).orderBy(desc(livingPictures.id));
  const user = c.get('user');
  const out = await Promise.all(rows.map((r) => read(r, c.env.WEBHOOK_SECRET, user.id)));
  return c.json(out.filter((x): x is SavedLivingPicture => x !== null));
});

/**
 * The picture, kept sharp: up to 1.4 MB (other uploads are squeezed to 600 KB, too soft for
 * a stage screen). Raw image body; answers its id and a link.
 */
livingPictureRoutes.post('/picture', async (c) => {
  if (!(await canDesign(c))) throw new HTTPException(403, { message: 'forbidden' });
  const { bytes, mime } = await readImageUpload(c.req, LIVING_PICTURE_MAX_BYTES);
  const id = await storeMedia(c.get('db'), {
    groupId: null,
    kind: 'event',
    bytes,
    mime,
    createdBy: c.get('user').id,
  });
  return c.json({ id, url: await signedMediaUrl(c.env.WEBHOOK_SECRET, id) }, 201);
});

livingPictureRoutes.post('/', async (c) => {
  if (!(await canDesign(c))) throw new HTTPException(403, { message: 'forbidden' });
  const db = c.get('db');
  const user = c.get('user');
  const { name, ...doc } = await parseBody(c, livingPictureInputSchema);
  await assertPicture(db, { name, ...doc });
  const [row] = await db
    .insert(livingPictures)
    .values({ name, doc: JSON.stringify(doc), createdBy: user.id })
    .returning();
  return c.json(await read(row!, c.env.WEBHOOK_SECRET, user.id), 201);
});

livingPictureRoutes.put('/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const row = await assertMayChange(c, idParam(c));
  const { name, ...doc } = await parseBody(c, livingPictureInputSchema);
  await assertPicture(db, { name, ...doc });
  const [next] = await db
    .update(livingPictures)
    .set({ name, doc: JSON.stringify(doc) })
    .where(eq(livingPictures.id, row.id))
    .returning();
  return c.json(await read(next!, c.env.WEBHOOK_SECRET, user.id));
});

livingPictureRoutes.delete('/:id', async (c) => {
  const row = await assertMayChange(c, idParam(c));
  await c.get('db').delete(livingPictures).where(eq(livingPictures.id, row.id));
  return c.json({ ok: true });
});
