import { LOGO_MAX_BYTES, MEDIA_MAX_BYTES } from '@church/shared';

const SIZE = 256;

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Turns any picked image (PNG, JPG, WebP, SVG…) into a small square-fitted raster
 * logo. SVGs are rasterised here, so the server only ever stores PNG/WebP bytes.
 */
export async function prepareLogo(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('unreadable image'));
      el.src = url;
    });
    const w = img.naturalWidth || SIZE;
    const h = img.naturalHeight || SIZE;
    const scale = Math.min(SIZE / w, SIZE / h, 1) || 1;
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    canvas.getContext('2d')!.drawImage(img, 0, 0, cw, ch);

    // WebP where the browser can encode it (smaller); PNG otherwise (keeps transparency).
    let blob = await canvasToBlob(canvas, 'image/webp', 0.9);
    if (!blob || blob.type !== 'image/webp') blob = await canvasToBlob(canvas, 'image/png');
    if (!blob) throw new Error('encode failed');
    if (blob.size > LOGO_MAX_BYTES) throw new Error('too large');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Shrinks a phone photo (receipt, event picture) to at most 1600 px on the long side and
 * re-encodes it (WebP, else JPEG), lowering quality until it fits the upload limit.
 */
export async function preparePhoto(file: File, maxSide = 1600): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('unreadable image'));
      el.src = url;
    });
    let side = maxSide;
    for (let attempt = 0; attempt < 6; attempt++) {
      const w = img.naturalWidth || side;
      const h = img.naturalHeight || side;
      const scale = Math.min(side / w, side / h, 1) || 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff'; // transparent PNGs → white, not black, in JPEG
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const quality = attempt < 3 ? 0.82 - attempt * 0.12 : 0.6;
      let blob = await canvasToBlob(canvas, 'image/webp', quality);
      if (!blob || blob.type !== 'image/webp')
        blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      if (blob && blob.size <= MEDIA_MAX_BYTES) return blob;
      if (attempt >= 2) side = Math.round(side * 0.75);
    }
    throw new Error('too large');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * A picture for a big screen (living pictures): as large as `maxSide` allows and as little
 * squeezed as fits `maxBytes` — the stage shows every softened detail.
 */
export async function prepareSharp(file: Blob, maxSide: number, maxBytes: number): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  try {
    let side = maxSide;
    for (let attempt = 0; attempt < 8; attempt++) {
      const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bmp.width * scale));
      canvas.height = Math.max(1, Math.round(bmp.height * scale));
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      // High quality first; then a little lower; only then smaller.
      const quality = [0.93, 0.88, 0.83, 0.78][Math.min(attempt, 3)]!;
      const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      canvas.width = canvas.height = 0;
      if (blob && blob.size <= maxBytes) return blob;
      if (attempt >= 3) side = Math.round(side * 0.85);
    }
    throw new Error('too large');
  } finally {
    bmp.close();
  }
}

/**
 * A square JPEG (640×640, centre-cropped, white behind transparency) from a picked file
 * or an image link — what Telegram takes as the bot's profile photo.
 */
export async function squareJpeg(src: File | string, side = 640): Promise<Blob> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = side;
    canvas.height = side;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, side, side);
    const w = img.naturalWidth || side;
    const h = img.naturalHeight || side;
    const k = Math.max(side / w, side / h);
    ctx.drawImage(img, (side - w * k) / 2, (side - h * k) / 2, w * k, h * k);
    const blob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
    if (!blob) throw new Error('canvas');
    return blob;
  } finally {
    if (typeof src !== 'string') URL.revokeObjectURL(url);
  }
}

/**
 * Prepares a picture for a poster layer: like a photo, but its transparency is kept
 * (letters or a cut-out on a see-through background). WebP where the browser can encode
 * it, else PNG; shrunk until it fits the upload limit.
 */
export async function prepareCutout(
  file: File,
  maxSide = 1400,
): Promise<{ blob: Blob; ratio: number; transparent: boolean }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('unreadable image'));
      el.src = url;
    });
    let side = maxSide;
    for (let attempt = 0; attempt < 6; attempt++) {
      const w = img.naturalWidth || side;
      const h = img.naturalHeight || side;
      const scale = Math.min(side / w, side / h, 1) || 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      // No background fill: see-through stays see-through.
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let blob = await canvasToBlob(canvas, 'image/webp', attempt < 2 ? 0.9 : 0.75);
      if (!blob || blob.type !== 'image/webp') blob = await canvasToBlob(canvas, 'image/png');
      if (blob && blob.size <= MEDIA_MAX_BYTES)
        return { blob, ratio: canvas.width / canvas.height, transparent: hasSeeThrough(ctx) };
      side = Math.round(side * 0.75);
    }
    throw new Error('too large');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Whether a picture has see-through parts (a cut-out, letters), judged from a sparse grid
 * of pixels — a plain photo is placed to fill the poster, a cut-out like a sticker.
 */
function hasSeeThrough(ctx: CanvasRenderingContext2D): boolean {
  const { width, height } = ctx.canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  const stepX = Math.max(1, Math.floor(width / 60));
  const stepY = Math.max(1, Math.floor(height / 60));
  for (let y = 0; y < height; y += stepY)
    for (let x = 0; x < width; x += stepX) if (data[(y * width + x) * 4 + 3]! < 250) return true;
  return false;
}
