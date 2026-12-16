import type { ImageSegmenter, InteractiveSegmenterLegacy } from '@mediapipe/tasks-vision';
import { MEDIA_MAX_BYTES } from '@church/shared';
import { reportError } from '../components/CrashGuard';
import { canvasToBlob } from './image';
import { freeCanvas } from './poster';

/**
 * Background removal on the phone: Google's MediaPipe "selfie multiclass" model (free,
 * Apache 2.0) finds the people in a photo. The photo never leaves the phone for this; the
 * engine (WebAssembly, copied into the app at build) and the model (16 MB, relayed by our
 * server: /media/model/…) are downloaded once and then come from the phone's cache.
 *
 * The model sees a photo at 256 × 256, so on its own its edges are rough. Here:
 * 1. a first look at the whole photo finds where the people are;
 * 2. a second look at just that part, closer up, gives a sharper outline (people small
 *    in the photo — a singer on a stage — gain the most);
 * 3. stray specks away from the people are dropped (bits of the stage, a lamp);
 * 4. the outline is fitted to the photo's own edges (a guided filter: the edge follows
 *    where the colours really change — hair, shoulders, fingers);
 * 5. the background is made without the people: the hole they leave is filled from the
 *    colours around it (blurred like a shallow-focus photo), for its own layer.
 * A second model (DeepLab v3, 3 MB, also free) knows animals and everyday things: a pet
 * beside its owner is kept with them, and a photo with no people at all gives its animal or
 * object (a dog, a horse, a car, a bottle, a plant…) instead of nothing. If that model
 * can't be loaded, people are still found as before. For anything else the
 * person taps what to keep (cutOutPeople with `points`): a second model, "magic touch",
 * finds the whole thing under each tap and the same steps tidy it up. The soft edge also
 * loses the background's tint (defringe).
 */

let loading: Promise<ImageSegmenter> | null = null;

/** The model, loaded on first use (kept for the next photo). */
function segmenter(): Promise<ImageSegmenter> {
  loading ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks('/mediapipe');
    return ImageSegmenter.createFromOptions(files, {
      // The phone's processor: slower than its graphics chip but works on every phone.
      baseOptions: { modelAssetPath: '/media/model/selfie-multiclass', delegate: 'CPU' },
      runningMode: 'IMAGE',
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
  })();
  // A failed download is tried again next time.
  loading.catch(() => (loading = null));
  return loading;
}

/** Whether the model is already in this phone's memory (no download wait). */
export const cutoutReady = () => loading !== null;

let objectsLoading: Promise<ImageSegmenter> | null = null;

/**
 * The model for animals and things: Google's DeepLab v3 (free, Apache 2.0, 3 MB). It
 * sorts every pixel into the background or one of 20 kinds of thing (its list below).
 */
function objectSegmenter(): Promise<ImageSegmenter> {
  objectsLoading ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks('/mediapipe');
    return ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/media/model/deeplab', delegate: 'CPU' },
      runningMode: 'IMAGE',
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
  })();
  objectsLoading.catch(() => (objectsLoading = null));
  return objectsLoading;
}

/**
 * DeepLab's kinds, in its order: 0 background, 1 aeroplane, 2 bicycle, 3 bird, 4 boat,
 * 5 bottle, 6 bus, 7 car, 8 cat, 9 chair, 10 cow, 11 dining table, 12 dog, 13 horse,
 * 14 motorbike, 15 person, 16 potted plant, 17 sheep, 18 sofa, 19 train, 20 tv.
 */
const ANIMALS = [3, 8, 10, 12, 13, 17];

/**
 * What the things model sees in a part of the photo: only the animals (kept together with
 * the people), or everything that isn't background (a photo without people).
 */
function objectMask(
  model: ImageSegmenter,
  what: 'animals' | 'all',
  src: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  w: number,
  h: number,
) {
  return maskOf(
    (sq) => {
      const result = model.segment(sq);
      const masks = result.confidenceMasks;
      const back = masks?.[0];
      if (!masks || !back) {
        result.close();
        throw new Error('no mask');
      }
      if (what === 'all')
        return {
          values: back.getAsFloat32Array(),
          width: back.width,
          height: back.height,
          wanted: false,
          close: () => result.close(),
        };
      const sum = new Float32Array(back.width * back.height);
      for (const k of ANIMALS) {
        const one = masks[k]?.getAsFloat32Array();
        if (one) for (let i = 0; i < sum.length; i++) sum[i] = Math.min(1, sum[i]! + one[i]!);
      }
      return {
        values: sum,
        width: back.width,
        height: back.height,
        wanted: true,
        close: () => result.close(),
      };
    },
    src,
    sx,
    sy,
    sw,
    sh,
    w,
    h,
  );
}

let touchLoading: Promise<InteractiveSegmenterLegacy> | null = null;

/**
 * The second model: Google's MediaPipe "magic touch" (free, Apache 2.0, 6 MB). Given a
 * point the person tapped, it finds the whole thing there — a person, a dog, a cup, a
 * logo — so it also works where the people model finds nothing (objects, animals, text).
 */
function touchSegmenter(): Promise<InteractiveSegmenterLegacy> {
  touchLoading ??= (async () => {
    const { FilesetResolver, InteractiveSegmenterLegacy } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks('/mediapipe');
    return InteractiveSegmenterLegacy.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/media/model/magic-touch', delegate: 'CPU' },
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
  })();
  touchLoading.catch(() => (touchLoading = null));
  return touchLoading;
}

/** A point on the photo to keep, as a share of its width and height (0…1). */
export interface KeepPoint {
  x: number;
  y: number;
}

export async function imageOf(src: Blob | string): Promise<HTMLImageElement> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    if (typeof src !== 'string') URL.revokeObjectURL(url);
  }
}

/** The square the model is always given (the same size every time: see personMask). */
const SIDE = 512;
let square: HTMLCanvasElement | null = null;

/**
 * How sure a model is that each pixel of a part of `src` (sx, sy, sw × sh) is wanted
 * (0…1), at w × h. The part is always handed over fitted into the same 512 × 512 square:
 * on iPhones the model stopped finding anyone after it had been given pictures of
 * different sizes (a whole photo, then a close-up of it). `run` asks the model about the
 * square (`at` turns a point of the part into the square's 0…1, for the tap model).
 */
function maskOf(
  run: (
    square: HTMLCanvasElement,
    at: (p: KeepPoint) => KeepPoint,
  ) => { values: Float32Array; width: number; height: number; wanted: boolean; close: () => void },
  src: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  w: number,
  h: number,
) {
  square ??= document.createElement('canvas');
  square.width = SIDE;
  square.height = SIDE;
  const sq = square.getContext('2d')!;
  sq.fillStyle = '#808080';
  sq.fillRect(0, 0, SIDE, SIDE);
  const k = Math.min(SIDE / sw, SIDE / sh);
  const dw = sw * k;
  const dh = sh * k;
  const ox = (SIDE - dw) / 2;
  const oy = (SIDE - dh) / 2;
  sq.drawImage(src, sx, sy, sw, sh, ox, oy, dw, dh);
  // A point of the whole photo (0…1) → the same point in the square (0…1).
  const at = (p: KeepPoint) => ({
    x: (ox + (p.x * src.width - sx) * k) / SIDE,
    y: (oy + (p.y * src.height - sy) * k) / SIDE,
  });
  const got = run(square, at);
  const raw = got.values;
  const mw = got.width;
  const mh = got.height;
  const out = new Float32Array(w * h);
  // Read smoothly (bilinear) from the part's place.
  for (let y = 0; y < h; y++) {
    const fy = Math.min(mh - 1, Math.max(0, ((oy + ((y + 0.5) * dh) / h) * mh) / SIDE - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(mh - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(mw - 1, Math.max(0, ((ox + ((x + 0.5) * dw) / w) * mw) / SIDE - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(mw - 1, x0 + 1);
      const tx = fx - x0;
      const b =
        (raw[y0 * mw + x0]! * (1 - tx) + raw[y0 * mw + x1]! * tx) * (1 - ty) +
        (raw[y1 * mw + x0]! * (1 - tx) + raw[y1 * mw + x1]! * tx) * ty;
      const v = got.wanted ? b : 1 - b;
      out[y * w + x] = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
    }
  }
  got.close();
  return out;
}

/** The people model's answer: its category 0 is the background. */
function personMask(
  model: ImageSegmenter,
  src: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  w: number,
  h: number,
) {
  return maskOf(
    (sq) => {
      const result = model.segment(sq);
      const back = result.confidenceMasks?.[0];
      if (!back) {
        result.close();
        throw new Error('no mask');
      }
      return {
        values: back.getAsFloat32Array(),
        width: back.width,
        height: back.height,
        wanted: false,
        close: () => result.close(),
      };
    },
    src,
    sx,
    sy,
    sw,
    sh,
    w,
    h,
  );
}

/**
 * The tap model's answer for every point (inside the part), joined: whatever any tap
 * picked is kept.
 */
function touchMask(
  model: InteractiveSegmenterLegacy,
  points: KeepPoint[],
  src: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  w: number,
  h: number,
) {
  const out = new Float32Array(w * h);
  for (const p of points) {
    // A tap outside this part (a close-up of another thing) has nothing to say here.
    const px = p.x * src.width;
    const py = p.y * src.height;
    if (px < sx || py < sy || px > sx + sw || py > sy + sh) continue;
    const one = maskOf(
      (sq, at) => {
        const result = model.segment(sq, { keypoint: at(p) });
        const m = result.confidenceMasks?.[result.confidenceMasks.length - 1];
        if (!m) {
          result.close();
          throw new Error('no mask');
        }
        return {
          values: m.getAsFloat32Array(),
          width: m.width,
          height: m.height,
          wanted: true,
          close: () => result.close(),
        };
      },
      src,
      sx,
      sy,
      sw,
      sh,
      w,
      h,
    );
    for (let i = 0; i < out.length; i++) if (one[i]! > out[i]!) out[i] = one[i]!;
  }
  return out;
}

/**
 * A picture's own transparency (0…1 per pixel), or null when it is solid all over (a photo).
 * A PNG that is already a cut-out keeps it: what is see-through stays see-through, and
 * nothing the models say can make it solid (black, as its hidden colour usually is).
 */
function ownAlpha(rgba: Uint8ClampedArray, w: number, h: number): Float32Array | null {
  const a = new Float32Array(w * h);
  let clear = 0;
  for (let i = 0; i < w * h; i++) {
    a[i] = rgba[i * 4 + 3]! / 255;
    if (a[i]! < 0.98) clear++;
  }
  return clear > w * h * 0.005 ? a : null;
}

/**
 * On a picture with see-through parts, the separate piece under each tap (solid pixels
 * joined to it, corners included) — exact where a model only guesses. A tap on a piece
 * that is nearly the whole picture (one big cut-out) is left to the model: `left` lists
 * those taps. Null when no tap is on a separate piece.
 */
function pieceMask(
  alpha: Float32Array,
  w: number,
  h: number,
  points: KeepPoint[],
): { mask: Float32Array; left: KeepPoint[] } | null {
  const solid = (i: number) => alpha[i]! > 0.35;
  let total = 0;
  for (let i = 0; i < w * h; i++) if (solid(i)) total++;
  const mask = new Float32Array(w * h);
  const seen = new Uint8Array(w * h);
  const left: KeepPoint[] = [];
  let any = false;
  const stack = new Int32Array(w * h);
  // Which tap's search last reached each pixel (no clearing between taps).
  const visit = new Int32Array(w * h);
  let stamp = 0;
  for (const p of points) {
    const px = Math.min(w - 1, Math.max(0, Math.round(p.x * w - 0.5)));
    const py = Math.min(h - 1, Math.max(0, Math.round(p.y * h - 0.5)));
    // A tap a little off the piece (on its soft edge) still counts: the nearest solid pixel.
    let start = -1;
    const reach = Math.max(2, Math.round(Math.min(w, h) / 60));
    for (let r = 0; r <= reach && start < 0; r++)
      for (let dy = -r; dy <= r && start < 0; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const x = px + dx;
          const y = py + dy;
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          if (solid(y * w + x)) {
            start = y * w + x;
            break;
          }
        }
    if (start < 0) continue;
    if (mask[start]) {
      any = true;
      continue;
    }
    // The piece, found on a scratch copy first: kept only when it is a part, not the whole.
    const piece: number[] = [];
    let n = 0;
    stack[n++] = start;
    stamp++;
    visit[start] = stamp;
    while (n > 0) {
      const i = stack[--n]!;
      piece.push(i);
      const x = i % w;
      const y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (seen[j] || visit[j] === stamp || !solid(j)) continue;
          visit[j] = stamp;
          stack[n++] = j;
        }
    }
    if (piece.length > total * 0.9) {
      left.push(p);
      continue;
    }
    any = true;
    for (const i of piece) {
      seen[i] = 1;
      mask[i] = 1;
    }
  }
  if (!any) return null;
  // The soft rim round each piece (its own half-see-through edge pixels) comes with it.
  const grown = new Float32Array(mask);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask[i] || alpha[i]! <= 0) continue;
      for (let dy = -2; dy <= 2 && !grown[i]; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && mask[ny * w + nx]) {
            grown[i] = 1;
            break;
          }
        }
    }
  return { mask: grown, left };
}

/**
 * A quick look at what the taps pick, for the picker to show while the person taps: a
 * small picture, white where it is kept (the photo at most `side` pixels across).
 */
export async function previewKeep(
  src: Blob | string,
  points: KeepPoint[],
  side = 360,
  onStage?: (stage: 'loading' | 'working') => void,
): Promise<HTMLCanvasElement> {
  onStage?.(touchLoading ? 'working' : 'loading');
  const model = await touchSegmenter();
  onStage?.('working');
  const img = await imageOf(src);
  const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const cx = canvas.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(img, 0, 0, w, h);
  const own = ownAlpha(cx.getImageData(0, 0, w, h).data, w, h);
  // Separate pieces of a see-through picture are picked exactly; other taps ask the model.
  const pieces = own && points.length ? pieceMask(own, w, h, points) : null;
  const rest = pieces ? pieces.left : points;
  let mask = rest.length ? touchMask(model, rest, canvas, 0, 0, w, h, w, h) : null;
  if (pieces) {
    if (!mask) mask = new Float32Array(pieces.mask);
    else for (let i = 0; i < mask.length; i++) mask[i] = Math.max(mask[i]!, pieces.mask[i]!);
  }
  // What is see-through in the picture is never picked.
  if (mask && own) for (let i = 0; i < mask.length; i++) mask[i] = mask[i]! * own[i]!;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  const data = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    data.data[i * 4] = data.data[i * 4 + 1] = data.data[i * 4 + 2] = 255;
    data.data[i * 4 + 3] = mask ? Math.round(255 * edge(mask[i]!)) : 0;
  }
  ctx.putImageData(data, 0, 0);
  freeCanvas(canvas);
  return out;
}

/** How much of a mask is people (share of pixels over ½). */
function share(mask: Float32Array) {
  let n = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]! > 0.5) n++;
  return n / (mask.length || 1);
}

/** The box round the people (where the mask is over ½), or null when there are none. */
function bounds(mask: Float32Array, w: number, h: number) {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (mask[y * w + x]! > 0.5) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/**
 * Drops the bits of the mask not joined to the people: parts smaller than a tenth of the
 * biggest one (worked out on a small copy, 4-connected).
 */
function dropSpecks(mask: Float32Array, w: number, h: number) {
  const k = Math.min(1, 200 / Math.max(w, h));
  const sw = Math.max(1, Math.round(w * k));
  const sh = Math.max(1, Math.round(h * k));
  const small = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) {
      const v = mask[Math.min(h - 1, Math.floor(y / k)) * w + Math.min(w - 1, Math.floor(x / k))]!;
      small[y * sw + x] = v > 0.35 ? 1 : 0;
    }
  const label = new Int32Array(sw * sh);
  const sizes = [0];
  const stack: number[] = [];
  for (let i = 0; i < small.length; i++) {
    if (!small[i] || label[i]) continue;
    const id = sizes.length;
    let n = 0;
    stack.push(i);
    label[i] = id;
    while (stack.length) {
      const p = stack.pop()!;
      n++;
      const px = p % sw;
      const py = (p - px) / sw;
      for (const q of [
        px > 0 ? p - 1 : -1,
        px < sw - 1 ? p + 1 : -1,
        py > 0 ? p - sw : -1,
        py < sh - 1 ? p + sw : -1,
      ])
        if (q >= 0 && small[q] && !label[q]) {
          label[q] = id;
          stack.push(q);
        }
    }
    sizes.push(n);
  }
  const biggest = Math.max(0, ...sizes);
  if (biggest === 0) return;
  // Parts at least a tenth the size of the biggest stay (several people in a photo).
  const keep = sizes.map((n) => n >= biggest * 0.1);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx = Math.min(sw - 1, Math.floor(x * k));
      const sy = Math.min(sh - 1, Math.floor(y * k));
      // Look round the pixel in the small copy, so the soft edge of a kept part stays.
      let ok = false;
      for (let dy = -1; dy <= 1 && !ok; dy++)
        for (let dx = -1; dx <= 1 && !ok; dx++) {
          const qx = sx + dx;
          const qy = sy + dy;
          if (qx < 0 || qy < 0 || qx >= sw || qy >= sh) continue;
          const l = label[qy * sw + qx]!;
          if (l && keep[l]) ok = true;
        }
      if (!ok) mask[y * w + x] = 0;
    }
}

/**
 * Fills small holes inside the people (a patterned shirt, a hand on a face the model was
 * unsure of): background parts that don't reach the photo's edge and are small become
 * solid, so the layer below never shows through a person.
 */
function fillInnerHoles(alpha: Float32Array, w: number, h: number) {
  const k = Math.min(1, 300 / Math.max(w, h));
  const sw = Math.max(1, Math.round(w * k));
  const sh = Math.max(1, Math.round(h * k));
  const back = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++)
      back[y * sw + x] =
        alpha[Math.min(h - 1, Math.floor(y / k)) * w + Math.min(w - 1, Math.floor(x / k))]! < 0.5
          ? 1
          : 0;
  const label = new Int32Array(sw * sh);
  const fill: boolean[] = [false];
  const stack: number[] = [];
  for (let i = 0; i < back.length; i++) {
    if (!back[i] || label[i]) continue;
    const id = fill.length;
    let n = 0;
    let edge = false;
    stack.push(i);
    label[i] = id;
    while (stack.length) {
      const p = stack.pop()!;
      n++;
      const px = p % sw;
      const py = (p - px) / sw;
      if (px === 0 || py === 0 || px === sw - 1 || py === sh - 1) edge = true;
      for (const q of [
        px > 0 ? p - 1 : -1,
        px < sw - 1 ? p + 1 : -1,
        py > 0 ? p - sw : -1,
        py < sh - 1 ? p + sw : -1,
      ])
        if (q >= 0 && back[q] && !label[q]) {
          label[q] = id;
          stack.push(q);
        }
    }
    // Small and enclosed: a hole in a person, not the gap between two people.
    fill.push(!edge && n < sw * sh * 0.004);
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const l =
        label[Math.min(sh - 1, Math.floor(y * k)) * sw + Math.min(sw - 1, Math.floor(x * k))]!;
      if (l && fill[l]) alpha[y * w + x] = 1;
    }
}

/** Sums over a (2r+1)² box round every pixel, from a running-total table. */
function boxMean(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x]!;
      sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1]! + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const ya = Math.max(0, y - r);
    const yb = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - r);
      const xb = Math.min(w, x + r + 1);
      const sum =
        sat[yb * (w + 1) + xb]! -
        sat[ya * (w + 1) + xb]! -
        sat[yb * (w + 1) + xa]! +
        sat[ya * (w + 1) + xa]!;
      out[y * w + x] = sum / ((yb - ya) * (xb - xa));
    }
  }
  return out;
}

/**
 * Fits the soft mask `p` to the photo's own edges: a guided filter (He, Sun & Tang) with the
 * photo's brightness as the guide. Where the photo has an edge, the mask's edge moves onto it.
 */
function guided(p: Float32Array, guide: Float32Array, w: number, h: number, r: number) {
  const eps = 0.004;
  const mI = boxMean(guide, w, h, r);
  const mP = boxMean(p, w, h, r);
  const ip = new Float32Array(w * h);
  const ii = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    ip[i] = guide[i]! * p[i]!;
    ii[i] = guide[i]! * guide[i]!;
  }
  const mIP = boxMean(ip, w, h, r);
  const mII = boxMean(ii, w, h, r);
  const a = new Float32Array(w * h);
  const b = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const cov = mIP[i]! - mI[i]! * mP[i]!;
    const v = mII[i]! - mI[i]! * mI[i]!;
    a[i] = cov / (v + eps);
    b[i] = mP[i]! - a[i]! * mI[i]!;
  }
  const mA = boxMean(a, w, h, r);
  const mB = boxMean(b, w, h, r);
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = Math.min(1, Math.max(0, mA[i]! * guide[i]! + mB[i]!));
  return out;
}

/**
 * Takes the background's colour out of the soft edge (a pink wall's tint on a cat's fur, a
 * green screen's on hair): a see-through edge pixel takes the colour of the solid subject
 * right next to it — its transparency already says how much shows through.
 */
function defringe(rgba: Uint8ClampedArray, alpha: Float32Array, w: number, h: number) {
  const r = Math.max(2, Math.round(Math.min(w, h) / 150));
  // The subject's inside (solid all round), whose colours the edge borrows.
  const solid = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) solid[i] = alpha[i]! > 0.92 ? 1 : 0;
  const around = boxMean(solid, w, h, r);
  const core = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) core[i] = around[i]! > 0.97 ? 1 : 0;
  const R = r * 2;
  const mc = boxMean(core, w, h, R);
  const ch = [0, 1, 2].map((k) => {
    const c = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) c[i] = rgba[i * 4 + k]! * core[i]!;
    return boxMean(c, w, h, R);
  });
  for (let i = 0; i < w * h; i++) {
    const a = alpha[i]!;
    // The edge band: see-through pixels and the outer ring of solid ones.
    if (a <= 0.01 || core[i]! > 0 || mc[i]! < 0.02) continue;
    const t = a > 0.92 ? 0.55 : Math.min(1, (1 - a) * 1.6 + 0.4);
    for (let k = 0; k < 3; k++)
      rgba[i * 4 + k] = rgba[i * 4 + k]! * (1 - t) + (ch[k]![i]! / mc[i]!) * t;
  }
}

/** Sharpens the soft guess into a clean edge that still fades over a pixel or two. */
const edge = (p: number) => {
  const x = Math.min(1, Math.max(0, (p - 0.3) / 0.4));
  return x * x * (3 - 2 * x);
};

/**
 * Fills the masked hole of an image from the colours around it (push–pull): smaller and
 * smaller copies average only the known pixels, then each hole pixel takes the colour of
 * the copy just big enough to have one. Gives a soft, out-of-focus fill.
 */
function fillHole(rgba: Uint8ClampedArray, hole: Float32Array, w: number, h: number) {
  type Level = { w: number; h: number; c: Float32Array; a: Float32Array };
  const base: Level = { w, h, c: new Float32Array(w * h * 3), a: new Float32Array(w * h) };
  for (let i = 0; i < w * h; i++) {
    const known = 1 - hole[i]!;
    base.a[i] = known;
    for (let k = 0; k < 3; k++) base.c[i * 3 + k] = rgba[i * 4 + k]! * known;
  }
  const levels: Level[] = [base];
  while (levels.at(-1)!.w > 1 || levels.at(-1)!.h > 1) {
    const f = levels.at(-1)!;
    const nw = Math.max(1, Math.ceil(f.w / 2));
    const nh = Math.max(1, Math.ceil(f.h / 2));
    const n: Level = {
      w: nw,
      h: nh,
      c: new Float32Array(nw * nh * 3),
      a: new Float32Array(nw * nh),
    };
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++) {
        let a = 0;
        const c = [0, 0, 0];
        for (let dy = 0; dy < 2; dy++)
          for (let dx = 0; dx < 2; dx++) {
            const sx = Math.min(f.w - 1, x * 2 + dx);
            const sy = Math.min(f.h - 1, y * 2 + dy);
            const i = sy * f.w + sx;
            a += f.a[i]!;
            for (let k = 0; k < 3; k++) c[k]! += f.c[i * 3 + k]!;
          }
        const j = y * nw + x;
        // Colours stay weighted by how much of them is known; the weight is capped at 1.
        const s = a > 1 ? 1 / a : 1;
        n.a[j] = Math.min(1, a);
        for (let k = 0; k < 3; k++) n.c[j * 3 + k] = c[k]! * s;
      }
    levels.push(n);
  }
  // Back up: a pixel known only in part takes the rest from the level above it.
  for (let l = levels.length - 2; l >= 0; l--) {
    const f = levels[l]!;
    const up = levels[l + 1]!;
    for (let y = 0; y < f.h; y++)
      for (let x = 0; x < f.w; x++) {
        const i = y * f.w + x;
        const a = f.a[i]!;
        if (a >= 1) continue;
        // The coarser level, read smoothly (bilinear).
        const fx = Math.min(up.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5));
        const fy = Math.min(up.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const x1 = Math.min(up.w - 1, x0 + 1);
        const y1 = Math.min(up.h - 1, y0 + 1);
        const tx = fx - x0;
        const ty = fy - y0;
        for (let k = 0; k < 3; k++) {
          const v =
            (up.c[(y0 * up.w + x0) * 3 + k]! * (1 - tx) + up.c[(y0 * up.w + x1) * 3 + k]! * tx) *
              (1 - ty) +
            (up.c[(y1 * up.w + x0) * 3 + k]! * (1 - tx) + up.c[(y1 * up.w + x1) * 3 + k]! * tx) *
              ty;
          f.c[i * 3 + k] = f.c[i * 3 + k]! + (1 - a) * v;
        }
        f.a[i] = 1;
      }
  }
  // A little grain so the filled part doesn't look flatter than the photo round it.
  for (let i = 0; i < w * h; i++) {
    const t = hole[i]!;
    if (t <= 0) continue;
    const grain = (Math.random() - 0.5) * 6 * t;
    for (let k = 0; k < 3; k++)
      rgba[i * 4 + k] = rgba[i * 4 + k]! * (1 - t) + (base.c[i * 3 + k]! + grain) * t;
  }
}

async function encode(canvas: HTMLCanvasElement, see: boolean) {
  let blob = see
    ? await canvasToBlob(canvas, 'image/webp', 0.9)
    : await canvasToBlob(canvas, 'image/jpeg', 0.86);
  if (see && (!blob || blob.type !== 'image/webp')) blob = await canvasToBlob(canvas, 'image/png');
  return blob;
}

/**
 * The people of a photo on a see-through background, and the photo without them (the hole
 * filled), both the photo's size so their layers line up exactly over each other.
 * `found` is false when no one was found.
 */
export async function cutOutPeople(
  src: Blob | string,
  onStage?: (stage: 'loading' | 'working') => void,
  /** Tapped points: keep whatever is there (any object) instead of finding people. */
  points?: KeepPoint[],
): Promise<{ people: Blob; background: Blob; ratio: number; found: boolean }> {
  const tapped = !!points?.length;
  onStage?.((tapped ? touchLoading : cutoutReady()) ? 'working' : 'loading');
  const touch = tapped ? await touchSegmenter() : null;
  const model = tapped ? null : await segmenter();
  // One look at a part of the photo, with whichever model is in use.
  const look = (
    c: HTMLCanvasElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    w: number,
    h: number,
  ) =>
    touch
      ? touchMask(touch, points!, c, sx, sy, sw, sh, w, h)
      : personMask(model!, c, sx, sy, sw, sh, w, h);
  onStage?.('working');
  const img = await imageOf(src);
  let side = 1400;
  for (let attempt = 0; attempt < 5; attempt++) {
    const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, w, h);

    // 1–2: the whole photo, then a closer look at where the people are.
    let mask = look(canvas, 0, 0, w, h, w, h);
    // The close-up asks the same models as the first look found useful.
    type Look = typeof look;
    let finder = model;
    let closer: Look = tapped ? look : (c, ...at) => personMask(finder!, c, ...at);
    // Nobody at all: the model may have got stuck — a fresh one tries once more.
    if (!tapped && share(mask) < 0.002) {
      const old = await segmenter();
      old.close();
      loading = null;
      finder = await segmenter();
      mask = personMask(finder, canvas, 0, 0, w, h, w, h);
    }
    if (!tapped) {
      try {
        const things = await objectSegmenter();
        if (share(mask) < 0.002) {
          // No finder: whatever animal or thing stands out is cut out instead.
          const all = objectMask(things, 'all', canvas, 0, 0, w, h, w, h);
          if (share(all) >= 0.005) {
            mask = all;
            closer = (c, ...at) => objectMask(things, 'all', c, ...at);
          }
        } else {
          // People with a pet (or on a horse): the animal stays with them.
          const pets = objectMask(things, 'animals', canvas, 0, 0, w, h, w, h);
          if (share(pets) >= 0.003) {
            for (let i = 0; i < mask.length; i++) mask[i] = Math.max(mask[i]!, pets[i]!);
            const alone = closer;
            closer = (c, ...at) => {
              const m = alone(c, ...at);
              const p = objectMask(things, 'animals', c, ...at);
              for (let i = 0; i < m.length; i++) m[i] = Math.max(m[i]!, p[i]!);
              return m;
            };
          }
        }
      } catch {
        // The things model didn't load or run: finder only, as before.
      }
    }
    const first = share(mask);
    const firstMask = new Float32Array(mask);
    const box = bounds(mask, w, h);
    if (box) {
      const pad = Math.round(Math.max(box.x1 - box.x0, box.y1 - box.y0) * 0.12) + 8;
      const cx0 = Math.max(0, box.x0 - pad);
      const cy0 = Math.max(0, box.y0 - pad);
      const cx1 = Math.min(w, box.x1 + pad);
      const cy1 = Math.min(h, box.y1 + pad);
      const cw = cx1 - cx0;
      const ch = cy1 - cy0;
      if (cw * ch < w * h * 0.7 && cw > 16 && ch > 16) {
        const near = closer(canvas, cx0, cy0, cw, ch, cw, ch);
        // A close-up that lost most of the people is not trusted (kept: the first look).
        let nearShare = 0;
        for (let i = 0; i < near.length; i++) if (near[i]! > 0.5) nearShare++;
        const firstInBox = first * w * h;
        const next = new Float32Array(w * h);
        for (let y = 0; y < ch; y++)
          for (let x = 0; x < cw; x++) {
            // Fades to the first look near the crop's edge, so no seam shows.
            const edgeDist = Math.min(x, y, cw - 1 - x, ch - 1 - y);
            const t = Math.min(1, edgeDist / 6);
            const i = (y + cy0) * w + x + cx0;
            next[i] = near[y * cw + x]! * t + mask[i]! * (1 - t);
          }
        if (nearShare > firstInBox * 0.5) mask = next;
      }
    }
    // 3: no stray specks.
    dropSpecks(mask, w, h);
    // 4: the edge onto the photo's own edges.
    const pixels = ctx.getImageData(0, 0, w, h);
    const guide = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++)
      guide[i] =
        (0.299 * pixels.data[i * 4]! +
          0.587 * pixels.data[i * 4 + 1]! +
          0.114 * pixels.data[i * 4 + 2]!) /
        255;
    const r = Math.max(2, Math.round(Math.min(w, h) / 180));
    const fitted = guided(mask, guide, w, h, r);

    let kept = 0;
    let alpha = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const a = edge(Number.isFinite(fitted[i]!) ? fitted[i]! : 0);
      alpha[i] = a;
      if (a > 0.5) kept++;
    }
    // The tidying lost (nearly) everyone the model saw: the model's own outline is kept.
    if (kept < w * h * 0.005 && first >= 0.005) {
      alpha = firstMask.map(edge);
      kept = Math.round(first * w * h);
    }
    fillInnerHoles(alpha, w, h);
    // A picture with see-through parts: a tapped separate piece is taken exactly, and what
    // was see-through stays so (the holes just filled included — a heart-shaped hole too).
    const own = ownAlpha(pixels.data, w, h);
    if (own) {
      const pieces = tapped ? pieceMask(own, w, h, points!) : null;
      if (pieces && pieces.left.length === 0) alpha = new Float32Array(pieces.mask);
      else if (pieces)
        for (let i = 0; i < w * h; i++) alpha[i] = Math.max(alpha[i]!, pieces.mask[i]!);
      kept = 0;
      for (let i = 0; i < w * h; i++) {
        alpha[i] = alpha[i]! * own[i]!;
        if (alpha[i]! > 0.5) kept++;
      }
    }
    const found = kept > w * h * 0.005;
    // For the developer (Telemetry): what each step saw when nobody was found.
    if (!found)
      reportError(
        new Error(tapped ? 'cut-out: nothing at the taps' : 'cut-out: no people found'),
        'cutout',
        JSON.stringify({ w, h, first, kept: kept / (w * h) }),
      );

    // The people.
    const people = new ImageData(new Uint8ClampedArray(pixels.data), w, h);
    // (A see-through picture's edges are its own already: no fringe to clean.)
    if (!own) defringe(people.data, alpha, w, h);
    for (let i = 0; i < w * h; i++) people.data[i * 4 + 3] = Math.round(255 * alpha[i]!);
    ctx.putImageData(people, 0, 0);
    const peopleBlob = await encode(canvas, true);

    // 5: the background without them: the hole (a little wider than the people) filled.
    const hole = new Float32Array(w * h);
    // Wide enough to take the soft fringe (hair, motion blur) the outline left outside.
    const grow = boxMean(mask, w, h, Math.max(4, Math.round(Math.min(w, h) / 40)));
    for (let i = 0; i < w * h; i++) hole[i] = Math.min(1, Math.max(alpha[i]!, grow[i]! * 3));
    const back = new ImageData(new Uint8ClampedArray(pixels.data), w, h);
    if (own) {
      // A see-through picture has nothing behind what was taken: the rest is simply the
      // picture without it, so the two layers together are the picture again.
      for (let i = 0; i < w * h; i++)
        back.data[i * 4 + 3] = Math.round(255 * own[i]! * (1 - alpha[i]!));
    } else {
      fillHole(back.data, hole, w, h);
      for (let i = 0; i < w * h; i++) back.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(back, 0, 0);
    const backBlob = await encode(canvas, !!own);
    freeCanvas(canvas);

    if (
      peopleBlob &&
      backBlob &&
      peopleBlob.size <= MEDIA_MAX_BYTES &&
      backBlob.size <= MEDIA_MAX_BYTES
    )
      return { people: peopleBlob, background: backBlob, ratio: w / h, found };
    side = Math.round(side * 0.75);
  }
  throw new Error('too large');
}

/**
 * A smooth guess of the background behind whatever stands out: colours weighted by how
 * much each pixel is background, pulled down to a coarse grid (cells about 1/28 of the
 * picture), gaps there filled from coarser grids, then spread back smoothly. Letters and
 * shapes, however big, leave no trace in it.
 */
function smoothBackground(
  rgb: Float32Array,
  weight: Float32Array,
  w: number,
  h: number,
): Float32Array {
  type Level = { w: number; h: number; c: Float32Array; a: Float32Array };
  let cur: Level = { w, h, c: new Float32Array(w * h * 3), a: new Float32Array(weight) };
  for (let i = 0; i < w * h; i++)
    for (let k = 0; k < 3; k++) cur.c[i * 3 + k] = rgb[i * 3 + k]! * weight[i]!;
  const target = Math.max(w, h) / 28;
  const levels: Level[] = [];
  // Sums (not averages) down to the coarse grid, then on to 1 × 1 for the gaps.
  while (cur.w > 1 || cur.h > 1) {
    levels.push(cur);
    const nw = Math.max(1, Math.ceil(cur.w / 2));
    const nh = Math.max(1, Math.ceil(cur.h / 2));
    const n: Level = {
      w: nw,
      h: nh,
      c: new Float32Array(nw * nh * 3),
      a: new Float32Array(nw * nh),
    };
    for (let y = 0; y < cur.h; y++)
      for (let x = 0; x < cur.w; x++) {
        const i = y * cur.w + x;
        const j = (y >> 1) * nw + (x >> 1);
        n.a[j] = n.a[j]! + cur.a[i]!;
        for (let k = 0; k < 3; k++) n.c[j * 3 + k] = n.c[j * 3 + k]! + cur.c[i * 3 + k]!;
      }
    cur = n;
  }
  levels.push(cur);
  const coarse = levels.findIndex((l) => Math.max(l.w, l.h) <= Math.max(w, h) / target);
  const L = coarse < 0 ? levels.length - 1 : coarse;
  // Averages from the top down to the coarse grid; an empty cell takes its parent's colour.
  const avg = (l: Level, i: number, k: number) => l.c[i * 3 + k]! / l.a[i]!;
  const mean: Float32Array[] = [];
  for (let li = levels.length - 1; li >= L; li--) {
    const l = levels[li]!;
    const m = new Float32Array(l.w * l.h * 3);
    const up = mean[0];
    const upL = levels[li + 1];
    for (let y = 0; y < l.h; y++)
      for (let x = 0; x < l.w; x++) {
        const i = y * l.w + x;
        for (let k = 0; k < 3; k++) {
          const own = l.a[i]! > 0.5 ? avg(l, i, k) : NaN;
          const parent = up && upL ? up[((y >> 1) * upL.w + (x >> 1)) * 3 + k]! : own;
          // Little known here: lean on the parent so the guess stays smooth.
          const t = Math.min(1, l.a[i]! / 4);
          m[i * 3 + k] = Number.isNaN(own)
            ? parent
            : own * t + (Number.isNaN(parent) ? own : parent) * (1 - t);
        }
      }
    mean.unshift(m);
  }
  // Spread the coarse grid back over the picture smoothly (bilinear).
  const g = levels[L]!;
  const m = mean[0]!;
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(g.h - 1, Math.max(0, ((y + 0.5) * g.h) / h - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(g.h - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(g.w - 1, Math.max(0, ((x + 0.5) * g.w) / w - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(g.w - 1, x0 + 1);
      const tx = fx - x0;
      for (let k = 0; k < 3; k++)
        out[(y * w + x) * 3 + k] =
          (m[(y0 * g.w + x0) * 3 + k]! * (1 - tx) + m[(y0 * g.w + x1) * 3 + k]! * tx) * (1 - ty) +
          (m[(y1 * g.w + x0) * 3 + k]! * (1 - tx) + m[(y1 * g.w + x1) * 3 + k]! * tx) * ty;
    }
  }
  return out;
}

/** Solves a small square system (Gaussian elimination with pivoting); null if singular. */
function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r;
    if (Math.abs(m[p]![c]!) < 1e-12) return null;
    [m[c], m[p]] = [m[p]!, m[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]! / m[c]![c]!;
      if (f) for (let k = c; k <= n; k++) m[r]![k] = m[r]![k]! - f * m[c]![k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/**
 * One smooth curved surface per colour over the whole picture (powers of x up to 3 and of
 * y up to 5: a sky fading into grass, a light band across), fitted to the pixels while
 * ignoring ever more of those that don't fit (robust re-weighting): big letters, however
 * much of the picture they cover, can't bend it. Returns how far each pixel is from it.
 */
function surfaceDistance(rgb: Float32Array, w: number, h: number): Float32Array {
  const terms: [number, number][] = [];
  for (let i = 0; i <= 3; i++) for (let j = 0; j <= 5; j++) terms.push([i, j]);
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 5000)));
  const pts: { f: number[]; c: [number, number, number] }[] = [];
  for (let y = 0; y < h; y += step)
    for (let x = 0; x < w; x += step) {
      const u = (x / (w - 1 || 1)) * 2 - 1;
      const v = (y / (h - 1 || 1)) * 2 - 1;
      const i = y * w + x;
      pts.push({
        f: terms.map(([a, b]) => u ** a * v ** b),
        c: [rgb[i * 3]!, rgb[i * 3 + 1]!, rgb[i * 3 + 2]!],
      });
    }
  const T = terms.length;
  let wts = pts.map(() => 1);
  let coef: number[][] = [];
  for (const cut of [0.35, 0.22, 0.14, 0.1, 0.08]) {
    const ata = Array.from({ length: T }, () => new Array<number>(T).fill(0));
    const atb = [0, 1, 2].map(() => new Array<number>(T).fill(0));
    pts.forEach((p, n) => {
      const wt = wts[n]!;
      if (wt <= 0) return;
      for (let a = 0; a < T; a++) {
        const fa = p.f[a]! * wt;
        for (let b = a; b < T; b++) ata[a]![b] = ata[a]![b]! + fa * p.f[b]!;
        for (let k = 0; k < 3; k++) atb[k]![a] = atb[k]![a]! + fa * p.c[k]!;
      }
    });
    for (let a = 0; a < T; a++) {
      ata[a]![a] = ata[a]![a]! + 1e-6;
      for (let b = 0; b < a; b++) ata[a]![b] = ata[b]![a]!;
    }
    const next = [0, 1, 2].map((k) => solve(ata, atb[k]!));
    if (next.some((x) => !x)) break;
    coef = next as number[][];
    // Tukey's weights: pixels far from the surface stop counting at all.
    wts = pts.map((p) => {
      let d = 0;
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (let a = 0; a < T; a++) s += coef[k]![a]! * p.f[a]!;
        d += (p.c[k]! - s) ** 2;
      }
      const r = Math.sqrt(d / 3) / cut;
      return r < 1 ? (1 - r * r) ** 2 : 0;
    });
  }
  const out = new Float32Array(w * h);
  // No fit at all (a blank picture): everything counts as background.
  if (coef.length === 0) return out;
  const fx = [0, 0, 0, 0];
  for (let y = 0; y < h; y++) {
    const v = (y / (h - 1 || 1)) * 2 - 1;
    for (let x = 0; x < w; x++) {
      const u = (x / (w - 1 || 1)) * 2 - 1;
      for (let a = 0; a <= 3; a++) fx[a] = u ** a;
      const i = y * w + x;
      let d = 0;
      for (let k = 0; k < 3; k++) {
        let s = 0;
        let t = 0;
        for (let a = 0; a <= 3; a++)
          for (let b = 0, vb = 1; b <= 5; b++, vb *= v) s += coef[k]![t++]! * fx[a]! * vb;
        d += (rgb[i * 3 + k]! - s) ** 2;
      }
      out[i] = Math.sqrt(d / 3);
    }
  }
  return out;
}

/** Drops tiny bits (noise, JPEG specks) from a mask: parts under `min` pixels of a small copy. */
function dropTiny(mask: Float32Array, w: number, h: number, min: number) {
  const k = Math.min(1, 400 / Math.max(w, h));
  const sw = Math.max(1, Math.round(w * k));
  const sh = Math.max(1, Math.round(h * k));
  const on = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++)
      on[y * sw + x] =
        mask[Math.min(h - 1, Math.floor(y / k)) * w + Math.min(w - 1, Math.floor(x / k))]! > 0.4
          ? 1
          : 0;
  const label = new Int32Array(sw * sh);
  const sizes = [0];
  const stack: number[] = [];
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || label[i]) continue;
    const id = sizes.length;
    let n = 0;
    stack.push(i);
    label[i] = id;
    while (stack.length) {
      const p = stack.pop()!;
      n++;
      const px = p % sw;
      const py = (p - px) / sw;
      for (const q of [
        px > 0 ? p - 1 : -1,
        px < sw - 1 ? p + 1 : -1,
        py > 0 ? p - sw : -1,
        py < sh - 1 ? p + sw : -1,
      ])
        if (q >= 0 && on[q] && !label[q]) {
          label[q] = id;
          stack.push(q);
        }
    }
    sizes.push(n);
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const l =
        label[Math.min(sh - 1, Math.floor(y * k)) * sw + Math.min(sw - 1, Math.floor(x * k))]!;
      if (l && sizes[l]! < min) mask[y * w + x] = 0;
    }
}

/**
 * Text, logos and drawings split from the background behind them (a gradient, a plain or
 * blurred backdrop, a sky): the background is guessed smoothly, everything that clearly
 * stands out from it becomes the front layer — its colours freed of the background showing
 * through the soft edges — and the background is filled in where it was. Works on
 * pictures whose background changes slowly; on a busy photo use the people split.
 */
export async function splitGraphics(
  src: Blob | string,
): Promise<{ front: Blob; background: Blob; ratio: number; found: boolean }> {
  const img = await imageOf(src);
  let side = 1400;
  for (let attempt = 0; attempt < 5; attempt++) {
    const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h);
    const n = w * h;
    const rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) rgb[i * 3 + k] = pixels.data[i * 4 + k]! / 255;
    // How far each pixel is from the background guess (0 … 1).
    const dist = (bg: Float32Array) => {
      const d = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = rgb[i * 3]! - bg[i * 3]!;
        const b = rgb[i * 3 + 1]! - bg[i * 3 + 1]!;
        const c = rgb[i * 3 + 2]! - bg[i * 3 + 2]!;
        d[i] = Math.sqrt((a * a + b * b + c * c) / 3);
      }
      return d;
    };
    // First one smooth surface over the whole picture finds what surely is background;
    // then a finer guess from those pixels only follows the background's own detail.
    // A pixel the surface threw out never comes back in (big letters can't leak in).
    const far = surfaceDistance(rgb, w, h);
    const surely = new Float32Array(n);
    for (let i = 0; i < n; i++)
      surely[i] = far[i]! < 0.08 ? 1 : far[i]! < 0.14 ? (0.14 - far[i]!) / 0.06 : 0;
    let weight = surely;
    let bg = smoothBackground(rgb, weight, w, h);
    for (let round = 0; round < 2; round++) {
      const d = dist(bg);
      weight = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const local = d[i]! < 0.06 ? 1 : d[i]! < 0.1 ? (0.1 - d[i]!) / 0.04 : 0;
        weight[i] = Math.min(local, surely[i]! > 0 ? 1 : 0);
      }
      bg = smoothBackground(rgb, weight, w, h);
    }
    const d = dist(bg);
    // How much the background itself varies (grain, JPEG noise): the typical difference of
    // the pixels counted as background. What stands out clearly above that is the front.
    const quiet: number[] = [];
    for (let i = 0; i < n; i += 7) if (weight[i]! >= 1) quiet.push(d[i]!);
    quiet.sort((a, b) => a - b);
    const noise = quiet[Math.floor(quiet.length * 0.9)] ?? 0.02;
    const lo = Math.max(0.06, noise * 2.2);
    const span = 0.1;
    const alpha = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = Math.min(1, Math.max(0, (d[i]! - lo) / span));
      alpha[i] = x * x * (3 - 2 * x);
    }
    dropTiny(alpha, w, h, 6);
    let kept = 0;
    for (let i = 0; i < n; i++) if (alpha[i]! > 0.5) kept++;
    const found = kept > n * 0.002 && kept < n * 0.92;

    // The front: its own colours (the background taken out of the soft edges).
    const front = new ImageData(w, h);
    for (let i = 0; i < n; i++) {
      const a = alpha[i]!;
      for (let k = 0; k < 3; k++) {
        const f = bg[i * 3 + k]! + (rgb[i * 3 + k]! - bg[i * 3 + k]!) / Math.max(a, 0.15);
        front.data[i * 4 + k] = Math.round(Math.min(1, Math.max(0, f)) * 255);
      }
      front.data[i * 4 + 3] = Math.round(a * 255 * (pixels.data[i * 4 + 3]! / 255));
    }
    ctx.putImageData(front, 0, 0);
    const frontBlob = await encode(canvas, true);

    // The background with the front taken away: where the front was (and its soft fringe,
    // a little wider) the smooth background guess shows, with a touch of grain.
    const near = new Float32Array(n);
    for (let i = 0; i < n; i++) near[i] = d[i]! > lo * 0.6 ? 1 : 0;
    const grow = boxMean(near, w, h, Math.max(2, Math.round(Math.min(w, h) / 200)));
    const back = new ImageData(new Uint8ClampedArray(pixels.data), w, h);
    for (let i = 0; i < n; i++) {
      const t = Math.min(1, Math.max(alpha[i]!, grow[i]! * 3));
      if (t > 0) {
        const grain = (Math.random() - 0.5) * 4;
        for (let k = 0; k < 3; k++)
          back.data[i * 4 + k] =
            back.data[i * 4 + k]! * (1 - t) + (bg[i * 3 + k]! * 255 + grain) * t;
      }
      back.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(back, 0, 0);
    const backBlob = await encode(canvas, false);
    freeCanvas(canvas);
    if (
      frontBlob &&
      backBlob &&
      frontBlob.size <= MEDIA_MAX_BYTES &&
      backBlob.size <= MEDIA_MAX_BYTES
    )
      return { front: frontBlob, background: backBlob, ratio: w / h, found };
    side = Math.round(side * 0.75);
  }
  throw new Error('too large');
}

/** A person or an animal found in a picture, as a box in parts of the picture (0…1). */
export interface FoundFigure {
  kind: 'person' | 'animal';
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * People and animals in a picture (the things model), for keeping them still in a living
 * picture. The picture is looked at in overlapping square tiles, each half the picture's
 * height (`zoom`), so small sheep on a stage-wide picture are big enough for the model to see;
 * only fairly sure finds count (`sure`). Nearby finds of one kind are joined (a flock).
 */
export async function findFigures(
  src: CanvasImageSource & { width: number; height: number },
  zoom = 2,
  sure = 0.6,
): Promise<FoundFigure[]> {
  const model = await objectSegmenter();
  const W = src.width;
  const H = src.height;
  const side = Math.round(Math.min(W, H) / zoom);
  const across = Math.ceil((W / side) * 1.3);
  const down = Math.ceil((H / side) * 1.3);
  // A coarse grid over the whole picture: 0 nothing, 1 person, 2 animal.
  const cellPx = Math.max(W, H) / 240;
  const gw = Math.ceil(W / cellPx);
  const gh = Math.ceil(H / cellPx);
  const grid = new Uint8Array(gw * gh);
  const tile = document.createElement('canvas');
  tile.width = tile.height = 512;
  const ctx = tile.getContext('2d')!;
  for (let ty = 0; ty < down; ty++)
    for (let tx = 0; tx < across; tx++) {
      const sx = across === 1 ? 0 : Math.round(((W - side) * tx) / (across - 1));
      const sy = down === 1 ? 0 : Math.round(((H - side) * ty) / (down - 1));
      ctx.drawImage(src, sx, sy, side, side, 0, 0, 512, 512);
      const result = model.segment(tile);
      try {
        const masks = result.confidenceMasks;
        const back = masks?.[0];
        if (!masks || !back) continue;
        const mw = back.width;
        const mh = back.height;
        const person = masks[15]?.getAsFloat32Array();
        const animals = ANIMALS.map((k) => masks[k]?.getAsFloat32Array()).filter(
          (m): m is Float32Array => !!m,
        );
        for (let gy = 0; gy < gh; gy++)
          for (let gx = 0; gx < gw; gx++) {
            const cx = (gx + 0.5) * cellPx - sx;
            const cy = (gy + 0.5) * cellPx - sy;
            if (cx < 0 || cy < 0 || cx >= side || cy >= side) continue;
            const mi = Math.floor((cy / side) * mh) * mw + Math.floor((cx / side) * mw);
            if (person && person[mi]! > sure) grid[gy * gw + gx] = 1;
            else if (animals.some((m) => m[mi]! > sure)) grid[gy * gw + gx] ||= 2;
          }
      } finally {
        result.close();
      }
    }
  // Joined patches, then nearby boxes of one kind merged.
  const seen = new Uint8Array(gw * gh);
  let boxes: (FoundFigure & { n: number })[] = [];
  for (let i = 0; i < grid.length; i++) {
    if (!grid[i] || seen[i]) continue;
    const kind = grid[i]!;
    const todo = [i];
    seen[i] = 1;
    let x0 = gw;
    let x1 = 0;
    let y0 = gh;
    let y1 = 0;
    let n = 0;
    while (todo.length) {
      const p = todo.pop()!;
      const px = p % gw;
      const py = (p - px) / gw;
      n++;
      x0 = Math.min(x0, px);
      x1 = Math.max(x1, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
      for (const q of [p - 1, p + 1, p - gw, p + gw]) {
        if (q < 0 || q >= grid.length || seen[q] || grid[q] !== kind) continue;
        if (Math.abs((q % gw) - px) > 1) continue;
        seen[q] = 1;
        todo.push(q);
      }
    }
    if (n < 4) continue;
    boxes.push({
      kind: kind === 1 ? 'person' : 'animal',
      x: x0 / gw,
      y: y0 / gh,
      w: (x1 - x0 + 1) / gw,
      h: (y1 - y0 + 1) / gh,
      n,
    });
  }
  const near = (a: FoundFigure, b: FoundFigure) =>
    a.kind === b.kind &&
    a.x - a.w * 0.5 < b.x + b.w * 1.5 &&
    b.x - b.w * 0.5 < a.x + a.w * 1.5 &&
    a.y - a.h * 0.5 < b.y + b.h * 1.5 &&
    b.y - b.h * 0.5 < a.y + a.h * 1.5;
  for (let joined = true; joined;) {
    joined = false;
    for (let i = 0; i < boxes.length && !joined; i++)
      for (let j = i + 1; j < boxes.length && !joined; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        if (!near(a, b)) continue;
        const x = Math.min(a.x, b.x);
        const y = Math.min(a.y, b.y);
        boxes[i] = {
          kind: a.kind,
          x,
          y,
          w: Math.max(a.x + a.w, b.x + b.w) - x,
          h: Math.max(a.y + a.h, b.y + b.h) - y,
          n: a.n + b.n,
        };
        boxes = boxes.filter((_, k) => k !== j);
        joined = true;
      }
  }
  return boxes.sort((a, b) => b.n - a.n).map(({ n: _n, ...f }) => f);
}
