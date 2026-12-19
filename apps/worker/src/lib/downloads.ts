import { and, eq, inArray, lt } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import type { Db } from '../db/client';
import { downloadParts, downloads } from '../db/schema';
import { hmacHex } from './media';
import { DOWNLOAD_CHUNK_BYTES } from '@church/shared';

/** As much as the moving posters sent through the bot (lib/recorder.ts makes them). */
export const DOWNLOAD_MAX_BYTES = 45_000_000;
/**
 * A part in D1: 1.4 MB, base64 text of 1.87 MB under D1's 2 MB a value. (Real BLOBs came
 * back as lists of numbers: a 29 MB video took seconds to store — see textBytesColumn.)
 */
const PART_BYTES = 1_400_000;
const PARTS_PER_CHUNK = DOWNLOAD_CHUNK_BYTES / PART_BYTES;
const DAY_MS = 86_400_000;
/** The key-value store forgets a piece by itself after two days (the link lasts one). */
const KV_TTL_SECONDS = 2 * 86_400;
const kvKey = (id: number, idx: number) => `dl:${id}:${idx}`;

type Store = { db: Db; kv?: KVNamespace };

/** What may be saved: the poster maker's own files, told by their first bytes. */
function kindOf(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70)
    return { mime: 'video/mp4', ext: 'mp4' };
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38)
    return { mime: 'image/gif', ext: 'gif' };
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return { mime: 'image/png', ext: 'png' };
  return null;
}

const chunksOf = (bytes: number) => Math.ceil(bytes / DOWNLOAD_CHUNK_BYTES);

/**
 * Starts keeping a file of `size` bytes whose first piece is `first` (the whole file when
 * it is one piece); the rest come with putChunk. Returns its row.
 */
export async function beginDownload(
  store: Store,
  userId: number,
  rawName: string,
  size: number,
  first: Uint8Array,
) {
  if (first.length === 0) throw new HTTPException(400, { message: 'empty' });
  if (!Number.isSafeInteger(size) || size < first.length)
    throw new HTTPException(400, { message: 'size' });
  if (size > DOWNLOAD_MAX_BYTES) throw new HTTPException(413, { message: 'too_large' });
  const kind = kindOf(first);
  if (!kind) throw new HTTPException(415, { message: 'unsupported_file' });
  const base = rawName.replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 60) || 'poster';
  const [row] = await store.db
    .insert(downloads)
    .values({
      userId,
      name: `${base}.${kind.ext}`,
      mime: kind.mime,
      bytes: size,
      parts: chunksOf(size),
    })
    .returning();
  await putChunk(store, row!, 0, first);
  return row!;
}

/** Stores piece `idx` of a file (sent again after a dropped connection: replaced). */
export async function putChunk(
  { db, kv }: Store,
  row: { id: number; bytes: number },
  idx: number,
  bytes: Uint8Array,
) {
  const last = chunksOf(row.bytes) - 1;
  if (!Number.isSafeInteger(idx) || idx < 0 || idx > last)
    throw new HTTPException(400, { message: 'chunk' });
  const want = idx < last ? DOWNLOAD_CHUNK_BYTES : row.bytes - last * DOWNLOAD_CHUNK_BYTES;
  if (bytes.length !== want) throw new HTTPException(400, { message: 'chunk_size' });
  if (kv) {
    await kv.put(kvKey(row.id, idx), bytes, { expirationTtl: KV_TTL_SECONDS });
    return;
  }
  for (let j = 0; j * PART_BYTES < bytes.length; j++)
    await db
      .insert(downloadParts)
      .values({
        downloadId: row.id,
        idx: idx * PARTS_PER_CHUNK + j,
        data: bytes.subarray(j * PART_BYTES, (j + 1) * PART_BYTES),
      })
      .onConflictDoUpdate({
        target: [downloadParts.downloadId, downloadParts.idx],
        set: { data: bytes.subarray(j * PART_BYTES, (j + 1) * PART_BYTES) },
      });
}

/** Keeps a whole file for a day (one request) and returns its row. */
export async function storeDownload(
  store: Store,
  userId: number,
  rawName: string,
  bytes: Uint8Array,
) {
  if (bytes.length > DOWNLOAD_MAX_BYTES) throw new HTTPException(413, { message: 'too_large' });
  const row = await beginDownload(
    store,
    userId,
    rawName,
    bytes.length,
    bytes.subarray(0, DOWNLOAD_CHUNK_BYTES),
  );
  for (let i = 1; i < chunksOf(bytes.length); i++)
    await putChunk(
      store,
      row,
      i,
      bytes.subarray(i * DOWNLOAD_CHUNK_BYTES, (i + 1) * DOWNLOAD_CHUNK_BYTES),
    );
  return row;
}

/** A link to it that works for a day (signed: the id alone opens nothing). */
export async function signedDownloadUrl(secret: string, id: number, now = Date.now()) {
  const exp = Math.floor((now + DAY_MS) / 1000);
  return `/media/d/${id}?e=${exp}&s=${await hmacHex(secret, `download:${id}.${exp}`)}`;
}

export async function verifyDownloadSignature(
  secret: string,
  id: number,
  exp: number,
  sig: string,
  now = Date.now(),
): Promise<boolean> {
  if (!Number.isSafeInteger(exp) || exp * 1000 < now) return false;
  return sig === (await hmacHex(secret, `download:${id}.${exp}`));
}

/**
 * The file as a stream of its pieces: from the key-value store, passed through as it comes
 * (no copying, whatever the size), or from D1 part by part (older files: real BLOBs).
 */
export async function downloadStream({ db, kv }: Store, id: number) {
  const meta = await db.query.downloads.findFirst({ where: eq(downloads.id, id) });
  if (!meta) return null;
  const first = kv ? await kv.get(kvKey(id, 0), 'stream') : null;
  if (first) {
    const chunks = chunksOf(meta.bytes);
    let idx = 0;
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = first.getReader();
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        for (;;) {
          if (!reader) {
            if (++idx >= chunks) return controller.close();
            const next = await kv!.get(kvKey(id, idx), 'stream');
            if (!next) return controller.error(new Error('missing part'));
            reader = next.getReader();
          }
          const { done, value } = await reader.read();
          if (!done) return controller.enqueue(value);
          reader = null;
        }
      },
    });
    return { meta, body };
  }
  let idx = 0;
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (sent >= meta.bytes) return controller.close();
      const part = await db.query.downloadParts.findFirst({
        where: and(eq(downloadParts.downloadId, id), eq(downloadParts.idx, idx)),
      });
      idx++;
      if (!part) return controller.error(new Error('missing part'));
      sent += part.data.length;
      controller.enqueue(part.data);
    },
  });
  return { meta, body };
}

/** Files older than a day are gone (their links have run out anyway). */
export async function pruneDownloads(db: Db, now: Date) {
  const cutoff = new Date(now.getTime() - DAY_MS).toISOString();
  const old = await db
    .select({ id: downloads.id })
    .from(downloads)
    .where(lt(downloads.createdAt, cutoff));
  if (old.length === 0) return;
  const ids = old.map((r) => r.id);
  await db.delete(downloadParts).where(inArray(downloadParts.downloadId, ids));
  await db.delete(downloads).where(inArray(downloads.id, ids));
}

/** A person's waiting files, for when the person themself is removed (their rows block it). */
export function forgetDownloadsOf(db: Db, userIds: number[]) {
  const theirs = db
    .select({ id: downloads.id })
    .from(downloads)
    .where(inArray(downloads.userId, userIds));
  return [
    db.delete(downloadParts).where(inArray(downloadParts.downloadId, theirs)),
    db.delete(downloads).where(inArray(downloads.userId, userIds)),
  ] as const;
}
