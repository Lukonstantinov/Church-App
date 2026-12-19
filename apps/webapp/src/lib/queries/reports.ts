import { useQuery } from '@tanstack/react-query';
import { DOWNLOAD_CHUNK_BYTES, type PosterAudience } from '@church/shared';
import type { GroupStatistics } from '@church/shared';
import type { AttendanceExport, TreasuryExport, DuesSheet } from '@church/shared';
import { ApiError, apiFetch } from '../api';

// ---------- reports ----------

/** A report period: a whole year, a month ("YYYY-MM") or from..to (local dates). */
export type ReportPeriod = { from: string; to: string };
const periodQuery = (p: ReportPeriod) => `from=${p.from}&to=${p.to}`;
export const fetchTreasuryExport = (groupId: number, p: ReportPeriod) =>
  apiFetch<TreasuryExport>(`/groups/${groupId}/treasury/export?${periodQuery(p)}`);
export const fetchDues = (groupId: number, year: number) =>
  apiFetch<DuesSheet>(`/groups/${groupId}/dues?year=${year}`);
/** The statistics screen: totals, people, meetings and events of a period. */
export function useStatistics(
  groupId: number,
  p: ReportPeriod,
  enabled = true,
  /** Only one repeating meeting (StatSource.key). */
  only: string | null = null,
) {
  return useQuery({
    queryKey: ['groups', groupId, 'statistics', p.from, p.to, only],
    queryFn: () => fetchStatistics(groupId, p, only),
    enabled,
    placeholderData: (prev) => prev,
  });
}

/** The same statistics, fetched once for a report file. */
export const fetchStatistics = (groupId: number, p: ReportPeriod, only: string | null = null) =>
  apiFetch<GroupStatistics>(
    `/groups/${groupId}/statistics?${periodQuery(p)}${only ? `&only=${encodeURIComponent(only)}` : ''}`,
  );

export const fetchAttendanceExport = (groupId: number, p: ReportPeriod) =>
  apiFetch<AttendanceExport>(`/groups/${groupId}/attendance/export?${periodQuery(p)}`);

/** The bot sends a picture (PNG/JPEG) to the user's own chat, as a photo or as a file. */
export const sendPictureToChat = (image: Blob, name: string, asFile = false) =>
  apiFetch<{ ok: true }>(`/me/photo?name=${encodeURIComponent(name)}${asFile ? '&as=file' : ''}`, {
    method: 'POST',
    body: image,
    headers: { 'content-type': image.type || 'image/png' },
  });

/**
 * Sends a big file to the server in pieces (DOWNLOAD_CHUNK_BYTES each, one request each),
 * a dropped piece tried again up to three times: a 30 MB video sent whole failed at the
 * last step on phones and computers alike. Answers the kept file's id and signed link.
 */
async function upload(file: Blob, name: string) {
  const size = file.size;
  const piece = (i: number) => file.slice(i * DOWNLOAD_CHUNK_BYTES, (i + 1) * DOWNLOAD_CHUNK_BYTES);
  const send = async <T>(path: string, body: Blob): Promise<T> => {
    for (let tries = 1; ; tries++) {
      try {
        return await apiFetch<T>(path, {
          method: 'POST',
          body,
          headers: { 'content-type': 'application/octet-stream' },
        });
      } catch (err) {
        // A refusal is final; a lost connection is tried again after a moment.
        if (err instanceof ApiError || tries >= 3) throw err;
        await new Promise((r) => setTimeout(r, 1000 * tries));
      }
    }
  };
  const kept = await send<{ id: number; url: string; name: string }>(
    `/me/download?name=${encodeURIComponent(name)}&size=${size}`,
    piece(0),
  );
  const pieces = Math.ceil(size / DOWNLOAD_CHUNK_BYTES);
  for (let i = 1; i < pieces; i++) await send(`/me/download/${kept.id}/${i}`, piece(i));
  return kept;
}

/**
 * The bot sends a recorded moving poster (MP4 or GIF, playing in the chat) to the user.
 * One bigger than a piece goes up in pieces first and the bot sends that (`from`).
 */
export const sendAnimationToChat = async (
  file: Blob,
  name: string,
  caption?: string,
  /** Also to others (the bot sends it to the person first, then to them). */
  share?: { to: PosterAudience; kind: 'event' | 'meeting'; id: number; users?: number[] },
  /** As a file to save (the exact file, full size) instead of a playing animation. */
  asFile = false,
) => {
  const big = file.size > DOWNLOAD_CHUNK_BYTES;
  const from = big ? (await upload(file, name)).id : null;
  return apiFetch<{ ok: true; sent: number }>(
    `/me/animation?name=${encodeURIComponent(name)}${from ? `&from=${from}` : ''}${asFile ? '&as=file' : ''}${
      caption ? `&caption=${encodeURIComponent(caption.slice(0, 1024))}` : ''
    }${
      share && share.to !== 'me'
        ? `&to=${share.to}&kind=${share.kind}&id=${share.id}${
            share.users?.length ? `&users=${share.users.join(',')}` : ''
          }`
        : ''
    }`,
    big
      ? { method: 'POST' }
      : { method: 'POST', body: file, headers: { 'content-type': file.type || 'video/mp4' } },
  );
};

/**
 * Keeps a recorded poster or picture for a day so it can be saved on the device: answers
 * the signed link for Telegram's «download file» (lib/telegram.ts downloadToDevice).
 */
export const keepForDevice = (file: Blob, name: string) => upload(file, name);

/**
 * Whether the kept file comes back whole from its link: the length and the last 64 KB.
 * A video cut short on its way down opened nowhere on Windows («can't open», 0xC00D36C4),
 * so on a computer it is checked before Telegram saves it.
 */
export async function keptWhole(url: string, file: Blob): Promise<boolean> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return false;
    const back = new Uint8Array(await res.arrayBuffer());
    if (back.byteLength !== file.size) return false;
    const tail = new Uint8Array(await file.slice(-65536).arrayBuffer());
    const from = back.byteLength - tail.byteLength;
    for (let i = 0; i < tail.byteLength; i++) if (back[from + i] !== tail[i]) return false;
    return true;
  } catch {
    return false;
  }
}

/** The bot sends the file to the user's own chat. */
export const sendDocumentToChat = (file: Blob, name: string) =>
  apiFetch<{ ok: true }>(`/me/document?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    body: file,
    headers: { 'content-type': 'application/octet-stream' },
  });
