import { MEDIA_MAX_BYTES, type PosterLayer } from '@church/shared';
import { canvasToBlob } from './image';
import { freeCanvas, picturesReady } from './poster';

/**
 * Layer groups (the poster editor's «🗂 Group»): chosen layers drawn into one picture, which
 * becomes a single picture layer that keeps them (`members`) to be separated again. Being a
 * picture, the group takes every picture effect — sublayers on its outline, living effects,
 * candle / heartbeat / glow.
 */

/** The preview poster showing these layers (the biggest one, when it is on screen twice). */
export function previewOf(ids: string[]): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>('.layered-poster')].filter((p) =>
    ids.some((id) => p.querySelector(`[data-layer-id="${CSS.escape(id)}"]`)),
  );
  all.sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight);
  return all[0] ?? null;
}

/** Which layer a top part of the poster draws (its own mark, or the first inside it). */
const layerOf = (el: Element) =>
  el.getAttribute('data-layer-id') ??
  el.querySelector('[data-layer-id]')?.getAttribute('data-layer-id') ??
  null;

/**
 * The poster drawn with only the `ids` layers (and their sublayers) on nothing, cut to what
 * they paint, sharp (about 2400 px across the poster), as a picture small enough to upload.
 * Where it goes: x / y its middle in % of the poster, size its width in % of the poster's
 * shorter side (as picture layers are placed). Null when the layers paint nothing.
 */
export async function captureLayers(
  poster: HTMLElement,
  ids: string[],
): Promise<{ blob: Blob; ratio: number; x: number; y: number; size: number } | null> {
  const { toCanvas } = await import('html-to-image');
  const W = poster.offsetWidth;
  const H = poster.offsetHeight;
  const others = ([...poster.children] as HTMLElement[]).filter((k) => {
    const id = layerOf(k);
    return !id || !ids.includes(id);
  });
  const was = others.map((e) => e.style.visibility);
  const bg = poster.style.background;
  others.forEach((e) => (e.style.visibility = 'hidden'));
  poster.style.background = 'transparent';
  // Still pictures, no moving effects (as the bot's poster picture is drawn).
  poster.classList.add('capturing');
  let pic: HTMLCanvasElement;
  try {
    await picturesReady(poster);
    const pr = Math.min(3, 2400 / Math.max(W, H, 1));
    const opts = { pixelRatio: pr, width: W, height: H };
    // A first small drawing loads fonts and pictures into the copy; thrown away.
    await toCanvas(poster, { ...opts, pixelRatio: 0.25, skipFonts: true })
      .then(freeCanvas)
      .catch(() => undefined);
    try {
      pic = await toCanvas(poster, opts);
    } catch {
      pic = await toCanvas(poster, { ...opts, skipFonts: true });
    }
  } finally {
    others.forEach((e, i) => (e.style.visibility = was[i]!));
    poster.style.background = bg;
    poster.classList.remove('capturing');
  }
  // Cut to what is painted.
  const { width: w, height: h } = pic;
  const data = pic.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3]! > 4) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) {
    freeCanvas(pic);
    return null;
  }
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  let side = Math.max(cw, ch);
  try {
    for (let attempt = 0; attempt < 7; attempt++) {
      const k = Math.min(1, side / Math.max(cw, ch));
      const out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(cw * k));
      out.height = Math.max(1, Math.round(ch * k));
      const o = out.getContext('2d')!;
      o.imageSmoothingQuality = 'high';
      o.drawImage(pic, x0, y0, cw, ch, 0, 0, out.width, out.height);
      let blob = await canvasToBlob(out, 'image/webp', attempt < 2 ? 0.92 : 0.8);
      if (!blob || blob.type !== 'image/webp') blob = await canvasToBlob(out, 'image/png');
      freeCanvas(out);
      if (blob && blob.size <= MEDIA_MAX_BYTES) {
        const sx = W / w;
        return {
          blob,
          ratio: cw / ch,
          x: (((x0 + cw / 2) * sx) / W) * 100,
          y: (((y0 + ch / 2) * (H / h)) / H) * 100,
          size: ((cw * sx) / Math.min(W, H)) * 100,
        };
      }
      side = Math.round(side * 0.8);
    }
    return null;
  } finally {
    freeCanvas(pic);
  }
}

/**
 * The group's layers back where the group picture is now: moved with it, and grown or
 * shrunk with it round its middle (`at` = where the picture was when they were combined).
 */
export function placeMembers(
  members: PosterLayer[],
  at: { x: number; y: number; size: number },
  now: { x: number; y: number; size: number },
): PosterLayer[] {
  const s = now.size / (at.size || 1);
  return members.map((l) => {
    const m = { ...l } as Record<string, unknown>;
    if (typeof m.x === 'number') m.x = now.x + ((m.x as number) - at.x) * s;
    if (typeof m.y === 'number') m.y = now.y + ((m.y as number) - at.y) * s;
    for (const key of ['size', 'w', 'h'] as const)
      if (typeof m[key] === 'number') m[key] = (m[key] as number) * s;
    return m as PosterLayer;
  });
}
