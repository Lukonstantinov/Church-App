/**
 * Living pictures: a still picture with looping motion in parts of it (stars, fire, water,
 * plants in the wind, light), drawn by one WebGL shader straight at the output size — no page
 * copy, nothing shrunk — and recorded frame by frame (not in real time), so a phone and a
 * computer make the same sharp video, only at different speeds.
 *
 * Seamless loops: the time `t` runs 0…1 over the loop, and every motion repeats a whole
 * number of times in it (`loopCycles`). Motions that travel one way (flames rising, clouds
 * drifting) use two copies half a cycle apart, crossfaded — each copy starts over while the
 * other one is fully shown — which also returns exactly to its start.
 */
import {
  LIVING_KINDS,
  LIVING_FILTERS,
  PARTICLE_MOVES,
  gradeValues,
  type LivingArea,
  type LivingEffect,
  type LivingGrade,
  type LivingPictureDoc,
} from '@church/shared';

/** What the picture holds, found once: where points of light, fire and sky are. */
export interface PictureFacts {
  /** Cool points of light (stars) in the upper part, and the box around them. */
  stars: { count: number; box: LivingArea | null };
  /** The biggest bright warm patch (a fire, a lamp, the sun). */
  hot: LivingArea | null;
  /** The brightest spot (for rays and glow). */
  brightest: { x: number; y: number };
  /** Clear sky at the top: how far down it reaches (0 = none). */
  skyDepth: number;
  /** Is it a night picture? */
  dark: boolean;
  /** Where green or leafy colour gathers below the sky (null when there is little). */
  plants: LivingArea | null;
  /** White, soft clouds in the sky (null when the sky is clear or there is none). */
  clouds: LivingArea | null;
  /** Water below the horizon: blue or sky-coloured, smooth from side to side. */
  water: LivingArea | null;
  /** A warm sky: sunset or sunrise (light comes from low down, rays suit it). */
  warmSky: boolean;
  /** Most of the ground is white and smooth: a snowy picture. */
  snowy: boolean;
}

/**
 * The box round the cells of a coarse grid (12 × 6) where `hit` is common: at least `cell`
 * of a cell's pixels, and at least `all` of every pixel looked at. Null when too little.
 */
function gridBox(
  w: number,
  h: number,
  y0: number,
  y1: number,
  hit: (i: number) => boolean,
  cell: number,
  all: number,
  soft = 0.25,
): LivingArea | null {
  const GX = 12;
  const GY = 6;
  const hits = new Float32Array(GX * GY);
  const cells = new Float32Array(GX * GY);
  let sum = 0;
  let seen = 0;
  for (let y = Math.max(0, y0); y < Math.min(h, y1); y += 2)
    for (let x = 0; x < w; x += 2) {
      const yes = hit(y * w + x) ? 1 : 0;
      const c =
        Math.min(GY - 1, Math.floor((y / h) * GY)) * GX +
        Math.min(GX - 1, Math.floor((x / w) * GX));
      hits[c] = hits[c]! + yes;
      cells[c] = cells[c]! + 1;
      sum += yes;
      seen++;
    }
  if (!seen || sum / seen < all) return null;
  let x0 = GX;
  let x1 = -1;
  let gy0 = GY;
  let gy1 = -1;
  for (let c = 0; c < GX * GY; c++)
    if (cells[c] && hits[c]! / cells[c]! > cell) {
      const cx = c % GX;
      const cy = (c - cx) / GX;
      x0 = Math.min(x0, cx);
      x1 = Math.max(x1, cx);
      gy0 = Math.min(gy0, cy);
      gy1 = Math.max(gy1, cy);
    }
  if (x1 < 0) return null;
  return {
    x: x0 / GX,
    y: gy0 / GY,
    w: (x1 - x0 + 1) / GX,
    h: (gy1 - gy0 + 1) / GY,
    oval: false,
    soft,
  };
}

export interface LivingScene {
  canvas: HTMLCanvasElement;
  facts: PictureFacts;
  /** Draws the loop at moment t (0…1). */
  draw(doc: Pick<LivingPictureDoc, 'effects' | 'grade' | 'seconds'>, t: number): void;
  dispose(): void;
}

const MAX = 12;
const PARTICLES = 80;

// ---------------------------------------------------------------- picture preparation

/** The average colour along a picture's edges (transparent parts count as black). */
function edgeColour(src: CanvasImageSource): string {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#000';
  x.fillRect(0, 0, 16, 16);
  x.drawImage(src, 0, 0, 16, 16);
  const d = x.getImageData(0, 0, 16, 16).data;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < 256; i++) {
    const px = i % 16;
    const py = (i / 16) | 0;
    if (px > 0 && px < 15 && py > 0 && py < 15) continue;
    r += d[i * 4]!;
    g += d[i * 4 + 1]!;
    b += d[i * 4 + 2]!;
    n++;
  }
  return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;
}

/**
 * The picture at w×h, resampled smoothly: covering it (cut to the shape, centred), or whole
 * inside it (`contain`) on the colour of its edges.
 */
function coverCanvas(
  src: CanvasImageSource & { width: number; height: number },
  w: number,
  h: number,
  fit: 'cover' | 'contain' = 'cover',
) {
  const contain = fit === 'contain';
  const k = contain
    ? Math.min(w / src.width, h / src.height)
    : Math.max(w / src.width, h / src.height);
  // Where the picture goes on the frame, and which part of it is taken.
  const dw = contain ? Math.round(src.width * k) : w;
  const dh = contain ? Math.round(src.height * k) : h;
  const dx = Math.round((w - dw) / 2);
  const dy = Math.round((h - dh) / 2);
  const sw = dw / k;
  const sh = dh / k;
  const sx = (src.width - sw) / 2;
  const sy = (src.height - sh) / 2;
  // Shrinking a lot in one step skips pixels: halve first, then the last step.
  let from: CanvasImageSource = src;
  let fx = sx;
  let fy = sy;
  let fw = sw;
  let fh = sh;
  while (fw > dw * 2.2) {
    const c = document.createElement('canvas');
    c.width = Math.round(fw / 2);
    c.height = Math.round(fh / 2);
    const cx = c.getContext('2d')!;
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(from, fx, fy, fw, fh, 0, 0, c.width, c.height);
    from = c;
    fx = 0;
    fy = 0;
    fw = c.width;
    fh = c.height;
  }
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const o = out.getContext('2d', { willReadFrequently: true })!;
  if (contain) {
    o.fillStyle = edgeColour(src);
    o.fillRect(0, 0, w, h);
  }
  o.imageSmoothingQuality = 'high';
  o.drawImage(from, fx, fy, fw, fh, dx, dy, dw, dh);
  return { canvas: out, upscale: k };
}

/** Three box blurs ≈ a Gaussian of about `r` pixels (on one channel). */
function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const rad = Math.max(1, Math.round(r));
  const a = src.slice();
  const b = new Float32Array(src.length);
  for (let pass = 0; pass < 3; pass++) {
    // Rows.
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let x = -rad; x <= rad; x++) sum += a[row + Math.min(w - 1, Math.max(0, x))]!;
      for (let x = 0; x < w; x++) {
        b[row + x] = sum / (2 * rad + 1);
        sum += a[row + Math.min(w - 1, x + rad + 1)]! - a[row + Math.max(0, x - rad)]!;
      }
    }
    // Columns.
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -rad; y <= rad; y++) sum += b[Math.min(h - 1, Math.max(0, y)) * w + x]!;
      for (let y = 0; y < h; y++) {
        a[y * w + x] = sum / (2 * rad + 1);
        sum += b[Math.min(h - 1, y + rad + 1) * w + x]! - b[Math.max(0, y - rad) * w + x]!;
      }
    }
  }
  return a;
}

const smooth = (lo: number, hi: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/** A box from pixel bounds, a little larger, in 0…1. */
function boxOf(x0: number, y0: number, x1: number, y1: number, w: number, h: number, pad = 0.15) {
  const px = (x1 - x0) * pad + 4;
  const py = (y1 - y0) * pad + 4;
  const x = Math.max(0, (x0 - px) / w);
  const y = Math.max(0, (y0 - py) / h);
  return {
    x,
    y,
    w: Math.max(0.02, Math.min(1 - x, (x1 - x0 + 2 * px) / w)),
    h: Math.max(0.02, Math.min(1 - y, (y1 - y0 + 2 * py) / h)),
    oval: false,
    soft: 0.3,
  };
}

/**
 * Finds the picture's points of light (each gets its own rhythm: a random number per point,
 * kept in the map), how fire-like each pixel is, and a soft halo of its bright parts.
 * Map: R = how much a point stands out, G = the point's random number, B = fire, A = halo.
 */
function analyse(img: ImageData, scale: number) {
  const { width: w, height: h, data } = img;
  const n = w * h;
  const lum = new Float32Array(n);
  const warm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = data[i * 4]! / 255;
    const g = data[i * 4 + 1]! / 255;
    const b = data[i * 4 + 2]! / 255;
    lum[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    warm[i] = r - b;
  }
  const soft = blur(lum, w, h, 1.5 * scale);
  const point = new Uint8Array(n);
  const hp = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    hp[i] = lum[i]! - soft[i]!;
    if (hp[i]! > 0.035 && lum[i]! > 0.2) point[i] = 1;
  }
  // Points on bright ground are texture (stone, leaves), not lights: they count less.
  const ground = blur(lum, w, h, 10 * scale);
  const darkAround = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    darkAround[i] = 1 - smooth(0.3, 0.55, ground[i]!);
  }
  // Each point (with its glow, one pixel round) gets one random number.
  const label = new Int32Array(n);
  const rand = new Uint8Array(n);
  const stack: number[] = [];
  let count = 0;
  const starXs: number[] = [];
  const starYs: number[] = [];
  let seed = 12345;
  const next = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < n; i++) {
    if (!point[i] || label[i]) continue;
    count++;
    const value = Math.floor(next() * 255) + 1;
    let sx = 0;
    let sy = 0;
    let sw = 0;
    let size = 0;
    stack.push(i);
    label[i] = count;
    while (stack.length) {
      const p = stack.pop()!;
      rand[p] = value;
      const px = p % w;
      const py = (p - px) / w;
      sx += px;
      sy += py;
      sw += warm[p]!;
      size++;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const qx = px + dx;
          const qy = py + dy;
          if (qx < 0 || qy < 0 || qx >= w || qy >= h) continue;
          const q = qy * w + qx;
          if (!label[q] && (point[q] || hp[q]! > 0.015)) {
            label[q] = count;
            if (point[q]) stack.push(q);
            else rand[q] = value;
          }
        }
    }
    if (size > 60 * scale * scale) continue; // a big bright patch, not a point
    const cx = sx / size;
    const cy = sy / size;
    if (darkAround[Math.round(cy) * w + Math.round(cx)]! < 0.5) continue;
    if (sw / size < 0.12) {
      starXs.push(cx);
      starYs.push(cy);
    }
  }

  // How fire-like: bright and warm, softened so the moving edge doesn't tear.
  const fire = new Float32Array(n);
  for (let i = 0; i < n; i++) fire[i] = smooth(0.25, 0.45, warm[i]!) * smooth(0.35, 0.7, lum[i]!);
  const fireSoft = blur(fire, w, h, 2.5 * scale);
  // Halo: the bright parts, widely blurred.
  const bright = new Float32Array(n);
  for (let i = 0; i < n; i++) bright[i] = Math.max(0, lum[i]! - 0.55) * 2.2;
  const halo = blur(bright, w, h, 14 * scale);

  const map = new Uint8Array(n * 4);
  let fireMax = 0;
  for (let i = 0; i < n; i++) fireMax = Math.max(fireMax, fireSoft[i]!);
  for (let i = 0; i < n; i++) {
    map[i * 4] = Math.min(255, Math.max(0, hp[i]! * (label[i] ? 4 : 0) * darkAround[i]! * 255));
    map[i * 4 + 1] = rand[i]!;
    map[i * 4 + 2] = fireMax > 0 ? Math.min(255, (fireSoft[i]! / fireMax) * 1.6 * 255) : 0;
    map[i * 4 + 3] = Math.min(255, halo[i]! * 255);
  }

  // Facts for the recipes.
  const spread = (xs: number[], ys: number[]) => {
    if (xs.length < 6) return { count: xs.length, box: null };
    const sx = [...xs].sort((a, b) => a - b);
    const sy = [...ys].sort((a, b) => a - b);
    const q = (a: number[], f: number) => a[Math.floor((a.length - 1) * f)]!;
    return {
      count: xs.length,
      box: boxOf(q(sx, 0.02), q(sy, 0.02), q(sx, 0.98), q(sy, 0.98), w, h, 0.05),
    };
  };
  // Sky: rows from the top that are mostly blue-ish or very light and smooth.
  let skyRows = 0;
  for (let y = 0; y < h; y++) {
    let sky = 0;
    for (let x = 0; x < w; x += 4) {
      const i = y * w + x;
      const b = data[i * 4 + 2]!;
      const r = data[i * 4]!;
      const g = data[i * 4 + 1]!;
      // Blue or grey-white, not green: dark leaves and grass were taken for sky, and the
      // sky then seemed to reach down over a lake or a field.
      if (b >= r - 10 && b >= g - 20 && Math.abs(hp[i]!) < 0.05) sky++;
    }
    if (sky / (w / 4) > 0.55) skyRows = y + 1;
    else if (y > skyRows + h * 0.05) break;
  }
  // Stars are in the sky: the upper part only.
  const skyLine = h * Math.max(0.35, skyRows / h + 0.05);
  const keep = starYs.map((y) => y < skyLine);
  const stars = spread(
    starXs.filter((_, i) => keep[i]),
    starYs.filter((_, i) => keep[i]),
  );
  // The hot patch: the strongest fire pixel and the fire joined to it (only a strong one:
  // a warm sunset sky is not a fire).
  let hot: LivingArea | null = null;
  if (fireMax > 0.3) {
    let best = 0;
    for (let i = 0; i < n; i++) if (fireSoft[i]! > fireSoft[best]!) best = i;
    const lim = fireMax * 0.45;
    const seen = new Uint8Array(n);
    const todo = [best];
    seen[best] = 1;
    let x0 = w;
    let x1 = 0;
    let y0 = h;
    let y1 = 0;
    let size = 0;
    while (todo.length) {
      const p = todo.pop()!;
      const px = p % w;
      const py = (p - px) / w;
      size++;
      x0 = Math.min(x0, px);
      x1 = Math.max(x1, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
      for (const q of [p - 1, p + 1, p - w, p + w])
        if (q >= 0 && q < n && !seen[q] && fireSoft[q]! > lim) {
          seen[q] = 1;
          todo.push(q);
        }
    }
    const big = (x1 - x0) / w > 0.4 || (y1 - y0) / h > 0.6;
    if (size > 40 * scale * scale && !big) hot = boxOf(x0, y0, x1, y1, w, h, 0.1);
  }

  // The middle of the brightest glow (a weighted centre, not one hot pixel at its edge).
  let haloMax = 0;
  for (let i = 0; i < n; i++) haloMax = Math.max(haloMax, halo[i]!);
  let bx = 0;
  let by = 0;
  let bw = 0;
  for (let i = 0; i < n; i += 3) {
    const v = halo[i]! - haloMax * 0.6;
    if (v <= 0) continue;
    bx += (i % w) * v;
    by += Math.floor(i / w) * v;
    bw += v;
  }

  // Plants: leafy colour (saturated, green-yellow, not sky blue) below the sky, counted in
  // a coarse grid; the box covers the cells where it is common.
  const GX = 12;
  const GY = 6;
  const leafy = new Float32Array(GX * GY);
  const cells = new Float32Array(GX * GY);
  let leafAll = 0;
  let below = 0;
  for (let y = skyRows; y < h; y += 2)
    for (let x = 0; x < w; x += 2) {
      const i = y * w + x;
      const r = data[i * 4]! / 255;
      const g = data[i * 4 + 1]! / 255;
      const b = data[i * 4 + 2]! / 255;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      // Green leads (gold and sand, where red leads, are not leaves).
      const leaf = sat > 0.12 && g >= r * 0.85 && g > b * 1.15 && lum[i]! > 0.06 ? 1 : 0;
      const c =
        Math.min(GY - 1, Math.floor((y / h) * GY)) * GX +
        Math.min(GX - 1, Math.floor((x / w) * GX));
      leafy[c] = leafy[c]! + leaf;
      cells[c] = cells[c]! + 1;
      leafAll += leaf;
      below++;
    }
  let plants: LivingArea | null = null;
  if (below && leafAll / below > 0.06) {
    let x0 = GX;
    let x1 = -1;
    let y0 = GY;
    let y1 = -1;
    for (let c = 0; c < GX * GY; c++)
      if (cells[c] && leafy[c]! / cells[c]! > 0.2) {
        const cx = c % GX;
        const cy = (c - cx) / GX;
        x0 = Math.min(x0, cx);
        x1 = Math.max(x1, cx);
        y0 = Math.min(y0, cy);
        y1 = Math.max(y1, cy);
      }
    if (x1 >= 0)
      plants = {
        x: x0 / GX,
        y: y0 / GY,
        w: (x1 - x0 + 1) / GX,
        h: (y1 - y0 + 1) / GY,
        oval: false,
        soft: 0.25,
      };
  }

  // Pixel colour helpers for the facts below (0…1).
  const rgb = (i: number) => [data[i * 4]! / 255, data[i * 4 + 1]! / 255, data[i * 4 + 2]! / 255];
  const satOf = (i: number) => {
    const [r, g, b] = rgb(i);
    return Math.max(r!, g!, b!) - Math.min(r!, g!, b!);
  };
  // The sky band: the clear rows found above, or the top third when no clear rows were found
  // (a cloudy sky is not smooth, but clouds live there).
  const skyEnd = Math.min(Math.round(h * 0.6), Math.max(skyRows, Math.round(h * 0.35)));
  // Clouds: bright, nearly colourless and soft (not a star, not a white wall low down).
  const cloudy = gridBox(
    w,
    h,
    0,
    skyEnd,
    (i) => lum[i]! > 0.72 && satOf(i) < 0.12 && Math.abs(hp[i]!) < 0.04,
    0.25,
    0.06,
    0.3,
  );
  // Water: below the horizon, blue-ish or sky-like and smooth from side to side (a lake
  // reflects; grass and stone have texture).
  const water = gridBox(
    w,
    h,
    // Sea meeting the sky leaves no line between them: water is looked for below 40 %, at the
    // latest from 65 % down.
    Math.max(Math.round(h * 0.4), Math.min(skyRows, Math.round(h * 0.65))),
    h,
    (i) => {
      const [r, g, b] = rgb(i);
      const x = i % w;
      const side = x > 2 && x < w - 3 ? Math.abs(lum[i - 3]! - lum[i + 3]!) : 1;
      return b! > r! + 0.04 && b! >= g! - 0.04 && side < 0.05 && lum[i]! > 0.08;
    },
    0.35,
    0.08,
    0.35,
  );
  // A warm sky: the top band leans red/orange and is not dark (a sunset, not a fire at night).
  let skyWarm = 0;
  let skyLum = 0;
  let skyN = 0;
  for (let y = 0; y < Math.max(4, skyEnd); y += 3)
    for (let x = 0; x < w; x += 5) {
      const i = y * w + x;
      skyWarm += warm[i]!;
      skyLum += lum[i]!;
      skyN++;
    }
  const warmSky = skyN > 0 && skyWarm / skyN > 0.12 && skyLum / skyN > 0.3;
  // Snow: most of the ground bright, colourless and smooth.
  let snowHits = 0;
  let groundN = 0;
  // (The lower half: white smooth snow would otherwise pass for sky all the way down.)
  for (let y = Math.round(h * 0.5); y < h; y += 3)
    for (let x = 0; x < w; x += 3) {
      const i = y * w + x;
      if (lum[i]! > 0.7 && satOf(i) < 0.1) snowHits++;
      groundN++;
    }
  const snowy = groundN > 0 && snowHits / groundN > 0.4;
  // White reaching the snowy ground is the ground, not cloud.
  const clouds = cloudy && !(snowy && cloudy.y + cloudy.h > 0.55) ? cloudy : null;

  let total = 0;
  for (let i = 0; i < n; i += 7) total += lum[i]!;
  return {
    map,
    facts: {
      stars,
      hot,
      brightest: bw > 0 ? { x: bx / bw / w, y: by / bw / h } : { x: 0.5, y: 0.5 },
      skyDepth: skyRows / h,
      dark: total / (n / 7) < 0.25,
      plants,
      clouds,
      water,
      warmSky,
      snowy,
    } satisfies PictureFacts,
  };
}

// ---------------------------------------------------------------- the shader

const VERT = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const KIND = Object.fromEntries(LIVING_KINDS.map((k, i) => [k, i])) as Record<
  (typeof LIVING_KINDS)[number],
  number
>;

const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;
uniform sampler2D u_img;
uniform sampler2D u_map;
uniform vec2 u_res;
uniform float u_t;
uniform float u_L;
uniform float u_px;
uniform float u_sharpen;
uniform int u_n;
uniform int u_kind[${MAX}];
uniform vec4 u_area[${MAX}];
uniform vec2 u_shape[${MAX}];
uniform vec4 u_p[${MAX}];
uniform vec4 u_q[${MAX}];
uniform vec3 u_col[${MAX}];
uniform vec4 u_g1;
uniform vec4 u_g2;
uniform vec3 u_gs;
uniform vec3 u_gh;

const float TAU = 6.2831853;
${Object.entries(KIND)
  .map(([k, i]) => `const int K_${k.toUpperCase()} = ${i};`)
  .join('\n')}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float hash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Two octaves, about −1…1.
float fbm(vec2 p) { return (noise(p) * 0.65 + noise(p * 2.03 + 7.1) * 0.35 - 0.5) * 2.6; }
// Whole cycles per loop for a rhythm of hz times a second at this speed.
float cyc(float hz, float speed) { return max(1.0, floor(hz * speed * u_L + 0.5)); }
// Noise moving along dir, looping: two copies half a cycle apart, crossfaded.
float flow(vec2 p, vec2 dir, float cycles, float dist) {
  float a = fract(u_t * cycles);
  float b = fract(a + 0.5);
  float wa = 1.0 - abs(2.0 * a - 1.0);
  float wb = 1.0 - abs(2.0 * b - 1.0);
  float na = fbm(p + dir * dist * a);
  float nb = fbm(p + vec2(31.7, 17.3) + dir * dist * b);
  return (wa * na + wb * nb) / sqrt(max(wa * wa + wb * wb, 1e-4));
}
// Noise wobbling in place, looping: the place it's read from goes round a small circle.
float wobble(vec2 p, float cycles, float r) {
  float a = TAU * u_t * cycles;
  return fbm(p + r * vec2(cos(a), sin(a)));
}
float lumOf(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Inside the effect's area: 1 in the middle, fading to 0 at the edge. q = place in the area.
float areaMask(int i, vec2 uv, out vec2 q) {
  vec4 a = u_area[i];
  q = (uv - a.xy) / a.zw;
  float e = u_shape[i].x > 0.5
    ? 1.0 - length((q - 0.5) * 2.0)
    : min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y)) * 2.0;
  if (e <= 0.0) return 0.0;
  return smoothstep(0.0, max(u_shape[i].y, 0.002), e);
}
float filterOf(int f, vec3 c) {
  float warm = c.r - c.b;
  if (f == 1) return 1.0 - smoothstep(0.04, 0.14, warm);   // cool: stars, sky
  if (f == 2) return smoothstep(0.02, 0.12, warm);          // warm: lamps, fire-lit
  if (f == 3) {                                               // plants: not sky blue
    float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    // Leaves: coloured, green leading or close to it (sandstone and gold lead with red).
    return smoothstep(0.08, 0.2, sat) * (1.0 - smoothstep(0.0, 0.12, c.b - max(c.r, c.g)))
      * smoothstep(0.82, 0.95, c.g / max(c.r, 0.02));
  }
  return 1.0;
}
// The picture at uv, with a touch of sharpening back when it was enlarged.
vec3 pic(vec2 uv) {
  vec3 c = textureLod(u_img, uv, 0.0).rgb;
  if (u_sharpen <= 0.0) return c;
  vec2 o = 1.0 / u_res;
  vec3 around = (textureLod(u_img, uv + vec2(o.x, 0), 0.0).rgb + textureLod(u_img, uv - vec2(o.x, 0), 0.0).rgb
    + textureLod(u_img, uv + vec2(0, o.y), 0.0).rgb + textureLod(u_img, uv - vec2(0, o.y), 0.0).rgb) * 0.25;
  return c + (c - around) * u_sharpen;
}
// The picture out of focus by r output pixels: a disc of samples from a smaller copy.
vec3 soften(vec2 uv, float r) {
  vec3 sum = vec3(0.0);
  float lod = max(0.0, log2(r / 3.0));
  for (int j = 0; j < 12; j++) {
    float fj = float(j);
    float rr = r * sqrt((fj + 0.5) / 12.0);
    float a = fj * 2.39996;
    sum += textureLod(u_img, uv + vec2(cos(a), sin(a)) * rr / u_res, lod).rgb;
  }
  return sum / 12.0;
}
// The picture softened (a smaller copy), for the shape of stones and walls rather than their grain.
float soft(vec2 uv) { return lumOf(textureLod(u_img, uv, log2(6.0 * u_px)).rgb); }
// A firelight's flame: the middle of its area (stage pixels), how far its light reaches,
// and where the flame is now — wandering a little, mostly up and down, so lit stones'
// shading and shadows move with it.
vec2 flameHome(int i) { vec4 a = u_area[i]; return (a.xy + a.zw * 0.5) * u_res / u_px; }
float flameReach(int i) { vec4 a = u_area[i]; return 0.5 * max(a.z * u_res.x, a.w * u_res.y) / u_px; }
vec2 flameMove(int i, float sp, float s) {
  float x = 0.6 * sin(TAU * (u_t * cyc(0.53, sp) + 0.1)) + 0.4 * sin(TAU * (u_t * cyc(1.37, sp) + 0.5));
  float y = 0.5 * sin(TAU * (u_t * cyc(0.83, sp) + 0.3)) + 0.3 * sin(TAU * (u_t * cyc(1.91, sp) + 0.8))
    + 0.2 * sin(TAU * (u_t * cyc(3.1, sp) + 0.2));
  return vec2(x * 0.7, y) * flameReach(i) * 0.045 * min(s, 1.5);
}
// How much a bit of relief faces a light at lp (stage pixels), the picture's brightness taken as height.
float facing(vec2 uv, vec2 px, vec2 lp, float reach) {
  vec2 st = exp2(log2(6.0 * u_px)) / u_res;
  float gx = soft(uv + vec2(st.x, 0)) - soft(uv - vec2(st.x, 0));
  float gy = soft(uv + vec2(0, st.y)) - soft(uv - vec2(0, st.y));
  vec3 n = normalize(vec3(-gx * 9.0, -gy * 9.0, 1.0));
  vec3 l = normalize(vec3(lp - px, reach * 0.3));
  return max(dot(n, l), 0.0);
}

// Rings spreading on water from places that change every time, up to 8 at once; each is
// counted round the loop, so the same ring comes back. xy = push outwards, z = crest light.
vec3 ripplesAt(int i, vec2 px, float sp) {
  vec4 a = u_area[i];
  vec2 A0 = a.xy * u_res / u_px;
  vec2 AS = a.zw * u_res / u_px;
  int count = int(clamp(u_q[i].x / 4.0, 1.0, 8.0));
  float R = max(AS.x, AS.y) * 0.3 * u_q[i].y / 1.4;
  vec3 acc = vec3(0.0);
  for (int j = 0; j < 8; j++) {
    if (j >= count) break;
    float fj = float(j);
    float c = cyc(0.12 + 0.06 * hash1(fj * 3.7 + float(i)), sp);
    float ph = u_t * c + hash1(fj * 1.3 + float(i) * 7.1);
    float n = mod(floor(ph), c);
    float life = fract(ph);
    vec2 at = A0 + AS * vec2(0.1 + 0.8 * hash(vec2(n, fj + 1.7)), 0.2 + 0.6 * hash(vec2(fj + 4.1, n)));
    // Seen at a slant: the rings are flattened.
    vec2 rel = (px - at) * vec2(1.0, 3.0);
    float r = length(rel);
    float x = r - life * R;
    float env = exp(-x * x / 392.0) * (1.0 - life) * smoothstep(0.0, 0.08, life);
    vec2 nr = r > 0.001 ? rel / r : vec2(0.0);
    acc += vec3(nr * sin(x * 0.35) * env, cos(x * 0.35) * env);
  }
  return acc;
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y);
  vec2 uv = frag / u_res;
  vec2 px = frag / u_px;              // in "stage pixels" (2000 wide)
  vec4 m0 = texture(u_map, uv);

  // 1. Movement: where this pixel takes the picture from.
  vec2 d = vec2(0.0);
  vec2 offA = vec2(0.0);
  vec2 offB = vec2(0.0);
  float wB = 0.0;
  float driftBest = 0.0;
  float blurR = 0.0;
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= u_n) break;
    vec2 q;
    float m = areaMask(i, uv, q);
    if (m <= 0.0) continue;
    int k = u_kind[i];
    float s = u_p[i].x;
    float sp = u_p[i].y;
    float ang = radians(u_p[i].w);
    vec2 dir = vec2(cos(ang), sin(ang));
    if (k == K_FIRE) {
      float fl = m * m0.b;
      float tips = 1.0 - smoothstep(0.35, 1.0, q.y);
      float amt = fl * (0.35 + 0.65 * tips);
      float c = cyc(0.4, sp);
      float dist = 120.0 * sp * u_L / c / 12.0;
      vec2 p = px / 12.0;
      d += amt * s * vec2(flow(p, vec2(0, 1), c, dist) * 5.0, flow(p + 50.0, vec2(0, 1), c, dist) * 4.0 + 3.0);
    } else if (k == K_HAZE) {
      float c = cyc(0.4, sp);
      vec2 p = px / 9.0;
      float dist = 90.0 * sp * u_L / c / 9.0;
      d += m * s * vec2(flow(p, vec2(0, 1), c, dist) * 1.6, flow(p + 20.0, vec2(0, 1), c, dist) * 1.2);
    } else if (k == K_WATER) {
      float c = cyc(0.25, sp);
      vec2 p = px / vec2(40.0, 6.0);
      float dist = 30.0 * sp * u_L / c / 40.0;
      d += m * s * vec2(flow(p, dir, c, dist) * 2.5, flow(p + 9.0, dir, c, dist) * 0.8);
    } else if (k == K_SWAY) {
      // Plants bend from the bottom of the area: the top moves most; neighbours sway apart.
      float bend = pow(clamp(1.0 - q.y, 0.0, 1.0), 1.4);
      float c = cyc(0.22, sp);
      float ph = noise(vec2(px.x / 260.0, 3.0)) * 1.6;
      float swing = sin(TAU * (u_t * c + ph)) * 0.75 + sin(TAU * (u_t * c * 2.0 + ph * 1.7)) * 0.25;
      float flutter = wobble(px / 7.0, cyc(0.5, sp), 0.9);
      d += m * s * vec2(swing * 6.0 * bend + flutter * 1.1, flutter * 0.7 + abs(swing) * 1.2 * bend);
    } else if (k == K_WIND) {
      // With the plants filter only leafy parts move (walls and people between stay put),
      // judged on a softened copy so the edge of what moves is gentle.
      if (int(u_q[i].w) == 3) m *= filterOf(3, textureLod(u_img, uv, log2(4.0 * u_px)).rgb);
      // Gusts sweep across along the wind's direction; plants lean and flutter as one passes.
      float c = cyc(0.12, sp);
      float along = dot(q - 0.5, dir);
      float gust = pow(0.5 + 0.5 * sin(TAU * (u_t * c - along * 1.3)), 3.0);
      float flutter = wobble(px / 6.0, cyc(0.7, sp), 0.8);
      float bend = 0.4 + 0.6 * clamp(1.0 - q.y, 0.0, 1.0);
      d += m * s * (dir * gust * 5.0 * bend + vec2(flutter, flutter * 0.6) * (0.5 + gust) * 1.2);
    } else if (k == K_FIRELIGHT) {
      // Shadows lean away from the flame: as it wanders, dark parts shift the other way,
      // more the further they are from it.
      vec2 rel = px - flameHome(i);
      float far = clamp(length(rel) / flameReach(i), 0.0, 1.0);
      float dark = 1.0 - smoothstep(0.04, 0.3, soft(uv));
      vec2 v = -flameMove(i, sp, 1.0) * far * 0.45 * dark * m * min(s, 1.5);
      float lv = length(v);
      d += lv > 8.0 ? v * 8.0 / lv : v;
    } else if (k == K_BILLOW) {
      // Clouds slowly changing shape: the picture there is pushed round by soft noise that
      // wobbles in place.
      float c = cyc(0.07, sp);
      d += m * s * vec2(wobble(px / 140.0, c, 1.3) * 7.0, wobble(px / 140.0 + 9.0, c, 1.3) * 4.0);
    } else if (k == K_ZOOM) {
      // In and back out once (or more) per loop round the frame's middle: a straight zoom
      // could never meet its own start.
      vec4 a = u_area[i];
      vec2 centre = (a.xy + a.zw * 0.5) * u_res / u_px;
      float c = max(1.0, floor(sp * u_L / 30.0 + 0.5));
      float z = 0.5 - 0.5 * cos(TAU * u_t * c);
      d += (px - centre) * (1.0 - 1.0 / (1.0 + s * 0.05 * z)) * m;
    } else if (k == K_PARALLAX) {
      // Depth: lower in the picture is nearer, so it moves further as the "camera" sways
      // along the angle; slightly enlarged so the edges never show.
      float c = max(1.0, floor(sp * u_L / 30.0 + 0.5));
      float depth = smoothstep(0.15, 1.0, uv.y);
      vec2 centre = u_res * 0.5 / u_px;
      d += m * (dir * s * 12.0 * (depth - 0.45) * sin(TAU * u_t * c)
        + (px - centre) * (1.0 - 1.0 / (1.0 + 0.012 * s)));
    } else if (k == K_FOCUS) {
      // Focus moving between far (top) and near (bottom): the rest goes soft.
      float c = max(1.0, floor(sp * u_L / 30.0 + 0.5));
      float at = 0.5 + 0.42 * sin(TAU * u_t * c);
      blurR = max(blurR, m * s * 7.0 * u_px * smoothstep(0.05, 0.6, abs(uv.y - at)));
    } else if (k == K_RIPPLES) {
      d += m * s * ripplesAt(i, px, sp).xy * 6.0;
    } else if (k == K_WATERFALL) {
      // Pouring water: long streaks rushing down, with a little sideways shiver.
      float c = cyc(0.5, sp);
      vec2 p = px / vec2(7.0, 50.0);
      float dist = 260.0 * sp * u_L / c / 50.0;
      d += m * s * vec2(flow(p, vec2(0, -1), c, dist) * 2.2, flow(p + 13.0, vec2(0, -1), c, dist) * 4.0);
    } else if (k == K_DRIFT && m > driftBest) {
      // Clouds, mist, nebula: the picture slides along dir and starts over unseen.
      driftBest = m;
      float c = max(1.0, floor(u_L / 8.0 + 0.5));
      float dist = 6.0 * sp * s * u_L / c * u_px;
      float a = fract(u_t * c);
      float b = fract(a + 0.5);
      offA = -dir * dist * a * m / u_res;
      offB = -dir * dist * b * m / u_res;
      // Copy A fades out as it starts over (a = 0 or 1), when copy B is fully shown.
      wB = abs(2.0 * a - 1.0);
    }
  }
  // «Keep still» areas: nothing moves or changes there.
  float still = 0.0;
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= u_n) break;
    if (u_kind[i] != K_STILL) continue;
    vec2 q;
    still = max(still, areaMask(i, uv, q) * u_p[i].x);
  }
  still = clamp(still, 0.0, 1.0);
  d *= 1.0 - still;
  offA *= 1.0 - still;
  offB *= 1.0 - still;
  blurR *= 1.0 - still;
  // Breathing people and animals move even inside «keep still» (which shields them from
  // the wind and the fire's shimmer): the body rises a little as one piece, the chest widens,
  // and the edges — clothes, hair, wool — stir. The head (top quarter) only rides along.
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= u_n) break;
    if (u_kind[i] != K_BREATHE) continue;
    vec2 q;
    float m = areaMask(i, uv, q);
    if (m <= 0.0) continue;
    float s = u_p[i].x;
    float sp = u_p[i].y;
    float b = sin(TAU * u_t * cyc(0.25, sp));
    float up = smoothstep(1.0, 0.45, q.y);
    float chest = smoothstep(0.2, 0.4, q.y) * smoothstep(0.85, 0.55, q.y);
    float body = smoothstep(0.22, 0.4, q.y);
    float fl = wobble(px / 5.0, cyc(0.6, sp), 0.8);
    float edge = m * (1.0 - m) * 4.0;
    d += m * s * vec2((q.x - 0.5) * 1.6 * chest * b, 1.3 * up * b)
      + vec2(fl, fl * 0.5) * s * 0.9 * edge * body;
  }
  vec2 duv = d * u_px / u_res;
  vec2 uvA = uv - duv + offA;
  vec3 col = blurR > 0.4 ? soften(uvA, blurR) : pic(uvA);
  if (wB > 0.0) col = mix(col, pic(uv - duv + offB), wB);
  vec3 base = col;
  float L0 = lumOf(base);

  // 2. Light: what each effect adds or changes here.
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= u_n) break;
    int k = u_kind[i];
    vec2 q;
    float m = areaMask(i, uv, q);
    bool particles = k == K_SPARKS || k == K_METEOR || k == K_FLARE || k == K_FIREFLIES;
    if (m <= 0.0 && !particles) continue;
    float s = u_p[i].x;
    float sp = u_p[i].y;
    float ang = radians(u_p[i].w);
    vec2 dir = vec2(cos(ang), sin(ang));
    int filt = int(u_q[i].w);
    if (k == K_TWINKLE) {
      float detail = m0.r;
      float pick = 0.12 + u_p[i].z * 0.6;
      if (detail <= pick) continue;
      float r = m0.g;
      float c = cyc(0.08 + 0.26 * hash1(r * 91.7), sp);
      float w = 0.5 + 0.5 * sin(TAU * (u_t * c + hash1(r * 13.1)));
      float depth = 0.9 * (0.6 + 0.4 * hash1(r * 7.7));
      col += (detail - pick) * 2.2 * (w * w - 0.45) * depth * s * m * filterOf(filt, base);
    } else if (k == K_FIRE) {
      float fl = m * m0.b;
      if (fl <= 0.0) continue;
      float c = cyc(0.4, sp);
      float tongues = flow(px / 18.0, vec2(0, 1), c, 120.0 * sp * u_L / c / 18.0);
      float f = 0.35 * sin(TAU * (u_t * cyc(1.43, sp) + 0.1)) + 0.3 * sin(TAU * (u_t * cyc(2.23, sp) + 0.4))
        + 0.2 * sin(TAU * (u_t * cyc(3.23, sp) + 0.7)) + 0.15 * sin(TAU * (u_t * cyc(4.63, sp) + 0.2));
      col *= 1.0 + fl * s * (0.22 * tongues * 0.6 + 0.12 * f);
    } else if (k == K_FIRELIGHT) {
      // Warm, fire-lit parts flicker; stones turn their lit faces with the wandering flame,
      // and the side nearer the flame brightens as it leans that way.
      float lit = m * (0.3 + 0.7 * smoothstep(0.02, 0.2, base.r - base.b));
      float g = 0.4 * sin(TAU * (u_t * cyc(0.97, sp) + 0.3)) + 0.3 * sin(TAU * (u_t * cyc(1.57, sp) + 0.6))
        + 0.2 * sin(TAU * (u_t * cyc(2.37, sp) + 0.1)) + 0.1 * sin(TAU * (u_t * cyc(3.37, sp) + 0.9));
      vec2 home = flameHome(i);
      float reach = flameReach(i);
      vec2 lp = home + flameMove(i, sp, s);
      float turn = facing(uvA, px, lp, reach) - facing(uvA, px, home, reach);
      float near = (1.0 + dot(px - home, px - home) / (reach * reach))
        / (1.0 + dot(px - lp, px - lp) / (reach * reach)) - 1.0;
      col *= 1.0 + lit * s * (0.085 * g + 1.6 * turn + 0.5 * clamp(near, -0.3, 0.3));
    } else if (k == K_SPARKS) {
      vec4 a = u_area[i];
      int count = int(u_q[i].x);
      float size = u_q[i].y;
      int move = int(u_q[i].z);
      vec2 P = frag / u_px;
      vec2 A0 = a.xy * u_res / u_px;
      vec2 AS = a.zw * u_res / u_px;
      if (P.x < A0.x - 20.0 || P.x > A0.x + AS.x + 20.0 || P.y < A0.y - 20.0 || P.y > A0.y + AS.y + 20.0) continue;
      float glow = 0.0;
      for (int j = 0; j < ${PARTICLES}; j++) {
        if (j >= count) break;
        float h1 = hash1(float(j) * 1.37 + float(i) * 17.1);
        float h2 = hash1(float(j) * 2.11 + float(i) * 5.3);
        float h3 = hash1(float(j) * 3.07 + float(i) * 9.7);
        float h4 = hash1(float(j) * 4.91 + float(i) * 2.9);
        vec2 at;
        float alpha;
        if (move == 0) {
          // Rising: from the bottom middle, swaying, fading out on the way up.
          float c = cyc(0.3 + 0.33 * h1, sp);
          float life = fract(u_t * c + h2);
          float x0 = A0.x + AS.x * (0.5 + (h3 - 0.5) * 0.35);
          float sway = (6.0 + 16.0 * h4) * sin(TAU * (life * (1.0 + floor(h4 * 2.0)) + h3)) * life;
          at = vec2(x0 + sway, A0.y + AS.y - life * AS.y * (0.55 + 0.45 * h4));
          alpha = smoothstep(0.0, 0.08, life) * pow(1.0 - life, 1.6) * (0.5 + 0.5 * h1);
        } else if (move == 1) {
          // Falling: from the top, anywhere across, twinkling down.
          float c = cyc(0.08 + 0.1 * h1, sp);
          float life = fract(u_t * c + h2);
          float sway = 10.0 * sin(TAU * (life * 2.0 + h3));
          at = vec2(A0.x + AS.x * h3 + sway, A0.y + life * AS.y);
          alpha = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.85, 1.0, life))
            * (0.55 + 0.45 * sin(TAU * (u_t * cyc(0.5, sp) * (1.0 + floor(h4 * 3.0)) + h1)));
        } else {
          // Floating: dust in the light, circling slowly where it is.
          float c = cyc(0.05 + 0.05 * h1, sp);
          float a2 = TAU * (u_t * c + h2);
          at = A0 + AS * vec2(h3, h4) + vec2(cos(a2), sin(a2) * 0.6) * (8.0 + 18.0 * h1);
          alpha = 0.35 + 0.65 * (0.5 + 0.5 * sin(TAU * (u_t * cyc(0.12, sp) + h1)));
        }
        vec2 dd = P - at;
        float r2 = dot(dd, dd);
        float sz = size * (0.7 + 0.6 * h2);
        glow += alpha * (exp(-r2 / (2.0 * sz * sz)) + 0.15 * exp(-r2 / (18.0 * sz * sz)));
      }
      col += u_col[i] * glow * s;
    } else if (k == K_WATER) {
      // Glints: light parts of the water sparkle now and then.
      float c = cyc(0.25, sp);
      float g = flow(px / vec2(14.0, 4.0), dir, c, 30.0 * sp * u_L / c / 14.0);
      col += base * m * s * smoothstep(0.45, 0.9, L0) * max(g - 0.6, 0.0) * 0.5;
    } else if (k == K_WIND) {
      float c = cyc(0.12, sp);
      float gust = pow(0.5 + 0.5 * sin(TAU * (u_t * c - dot(q - 0.5, dir) * 1.3)), 3.0);
      col *= 1.0 + m * s * gust * 0.035 * filterOf(3, base);
    } else if (k == K_SHINE) {
      // A soft band of light passes over, then rests unseen until the next pass.
      float c = cyc(0.12, sp);
      float cycle = fract(u_t * c);
      float pos = mix(-0.35, 1.35, smoothstep(0.0, 0.55, cycle));
      float along = dot(q - 0.5, dir) / (abs(dir.x) + abs(dir.y)) + 0.5;
      float band = exp(-pow((along - pos) / 0.12, 2.0)) * step(cycle, 0.6);
      col += band * m * s * 0.35 * smoothstep(0.25, 0.85, L0) * mix(vec3(1.0), base * 1.3, 0.5) * filterOf(filt, base);
    } else if (k == K_SKYLIGHT) {
      // Clear sky: big soft patches of light drift slowly; the sun's warmth breathes.
      float c = max(1.0, floor(u_L / 10.0 + 0.5));
      float n = flow(px / 260.0, dir, c, 60.0 * sp * u_L / c / 260.0);
      float breathe = sin(TAU * (u_t * cyc(0.07, sp)));
      float f = filterOf(filt, base);
      col *= 1.0 + m * s * f * (0.07 * n + 0.025 * breathe);
      col += m * s * f * vec3(1.0, 0.85, 0.6) * m0.a * 0.12 * (0.5 + 0.5 * breathe);
    } else if (k == K_GLOW) {
      float g = 0.5 + 0.5 * sin(TAU * (u_t * cyc(0.12, sp)));
      col *= 1.0 + m * s * 0.16 * g * smoothstep(0.4, 0.9, L0);
      col += m * s * u_col[i] * m0.a * 0.45 * (0.35 + 0.65 * g);
    } else if (k == K_RAIN || k == K_SNOW || k == K_STORM) {
      // Falling at three depths, the near ones bigger and faster. Each depth is a grid with
      // one drop or flake somewhere in each cell (or none, for fewer); the grid slides down a
      // whole number of cells per loop, so the last frame runs into the first.
      bool storm = k == K_STORM;
      bool snow = k == K_SNOW || storm;
      float dens = u_q[i].x / 80.0;
      float size = u_q[i].y;
      float lean = radians(u_p[i].w - 90.0);
      vec2 Q = mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * px;
      float acc = 0.0;
      for (int L = 0; L < 3; L++) {
        float fl = float(L);
        float near = 1.0 - fl * 0.3;
        vec2 cell = snow ? vec2(80.0, 80.0) * near : vec2(30.0, 240.0) * near;
        float N = cyc((storm ? 300.0 : snow ? 55.0 : 1100.0) * near / cell.y, sp);
        vec2 g = vec2(Q.x, Q.y - u_t * N * cell.y) / cell + fl * 17.3;
        vec2 f = fract(g);
        // Counted round every N rows: after a loop each cell holds the same drop again.
        vec2 id = floor(g);
        id.y = mod(id.y, N);
        if (hash(id + 0.5 + fl * 3.1) > dens) continue;
        vec2 c = vec2(0.2 + 0.6 * hash(id + 3.1), 0.25 + 0.5 * hash(id + 7.7));
        if (snow) c.x += (storm ? 0.16 : 0.1) * sin(TAU * (u_t * cyc(storm ? 0.4 : 0.12, sp) + hash(id + 1.9)));
        vec2 dd = (f - c) * cell;
        if (snow) {
          float r = min(2.0 * size * near, cell.x * 0.07);
          acc += near * (exp(-dot(dd, dd) / (2.0 * r * r)) + 0.12 * exp(-dot(dd, dd) / (18.0 * r * r)));
        } else {
          float wdt = 0.55 * size * near;
          float len = cell.y * 0.22;
          acc += near * 0.7 * exp(-dd.x * dd.x / (2.0 * wdt * wdt)) * (1.0 - smoothstep(0.0, len, abs(dd.y)))
            * smoothstep(-len, len, dd.y);
        }
      }
      col += u_col[i] * acc * s * m * (snow ? 0.95 : 0.45);
      if (!snow) col *= 1.0 - 0.06 * s * m;
      if (storm) {
        // Whiteout: snow-laden air thickening and thinning as gusts blow through.
        float c = cyc(0.1, sp);
        float n = flow(px / 300.0, dir, c, 500.0 * sp * u_L / c / 300.0);
        col = mix(col, u_col[i] * 0.85, m * s * 0.3 * smoothstep(-0.4, 0.8, n));
      }
    } else if (k == K_SHADOWS) {
      // Big soft cloud shadows drifting over the land; the picture darkens where one passes.
      float c = max(1.0, floor(u_L / 12.0 + 0.5));
      float n = flow(px / 420.0, dir, c, 90.0 * sp * u_L / c / 420.0);
      col *= 1.0 - m * s * 0.3 * smoothstep(-0.15, 0.55, n);
    } else if (k == K_REFLECT) {
      // Firelight on water or wet stone: warm glints dancing in streaks, brighter as the fire flares.
      float c = cyc(0.25, sp);
      float g = 0.55 * sin(TAU * (u_t * cyc(0.97, sp) + 0.3)) + 0.45 * sin(TAU * (u_t * cyc(1.57, sp) + 0.6));
      float gl = flow(px / vec2(26.0, 4.0), dir, c, 40.0 * sp * u_L / c / 26.0);
      float glint = pow(max(gl, 0.0), 2.5);
      col += u_col[i] * m * s * glint * (0.7 + 0.3 * g) * (0.3 + smoothstep(0.1, 0.6, L0)) * 0.6;
    } else if (k == K_FLAME) {
      // A small flame standing on the bottom middle of the frame (put the frame round the
      // wick): it sways and stretches; white-yellow at the heart, orange at the tips.
      vec2 f2 = vec2(q.x - 0.5, 1.0 - q.y);
      float g = 0.4 * sin(TAU * (u_t * cyc(2.1, sp) + 0.1)) + 0.35 * sin(TAU * (u_t * cyc(3.3, sp) + 0.5))
        + 0.25 * sin(TAU * (u_t * cyc(5.1, sp) + 0.8));
      float y = f2.y / (0.85 + 0.12 * g);
      float wob = wobble(vec2(0.0, f2.y * 3.0), cyc(1.3, sp), 0.9) * 0.07 * y * y;
      float wdt = 0.3 * pow(clamp(y, 0.0, 1.0), 0.45) * pow(clamp(1.0 - y, 0.0, 1.0), 0.9) + 0.002;
      float dx = abs(f2.x + wob);
      float inside = step(0.0, y) * step(y, 1.0);
      float body = smoothstep(wdt, wdt * 0.3, dx) * inside;
      float core = smoothstep(wdt * 0.55, 0.0, dx) * smoothstep(0.75, 0.1, y) * inside;
      vec3 fc = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.82, 0.45), smoothstep(0.9, 0.2, y));
      col = mix(col, fc * 1.1, body * 0.85 * min(s, 1.0)) + vec3(1.0, 0.96, 0.85) * core * 0.6 * s;
      col += vec3(1.0, 0.6, 0.22) * s * 0.22 * exp(-length(f2 - vec2(0.0, 0.3)) * 4.0) * (0.85 + 0.15 * g);
    } else if (k == K_FLICKER) {
      // A lamp or window that flickers and breathes, now and then dipping.
      float g = 0.4 * sin(TAU * (u_t * cyc(1.9, sp) + 0.2)) + 0.3 * sin(TAU * (u_t * cyc(3.1, sp) + 0.7))
        + 0.3 * sin(TAU * (u_t * cyc(0.37, sp) + 0.4));
      float dip = smoothstep(0.85, 1.0, sin(TAU * (u_t * cyc(0.13, sp) + 0.2)));
      float lit = m * smoothstep(0.25, 0.7, L0) * (0.4 + 0.6 * smoothstep(0.0, 0.15, base.r - base.b));
      col *= 1.0 + lit * s * (0.16 * g - 0.25 * dip);
    } else if (k == K_EMBERS) {
      // Glowing logs: hot spots pulse and crawl slowly.
      float hot = m * smoothstep(0.05, 0.3, base.r - base.b) * smoothstep(0.08, 0.5, L0);
      float c = cyc(0.25, sp);
      float n = flow(px / 7.0, vec2(0.0, -1.0), c, 6.0 * sp * u_L / c / 7.0);
      col *= 1.0 + hot * s * 0.45 * (0.5 + 0.5 * n - 0.3);
      col += vec3(1.0, 0.32, 0.05) * hot * s * 0.14 * max(n, 0.0);
    } else if (k == K_GUSTS) {
      // Wind made visible: long streaks of dusty air racing along the wind, in gusts.
      float a = dot(px, dir);
      float b2 = dot(px, vec2(-dir.y, dir.x));
      float c = cyc(0.15, sp);
      float streak = flow(vec2(a / 260.0, b2 / 16.0), vec2(1.0, 0.0), c, 1100.0 * sp * u_L / c / 260.0);
      float gust = pow(0.5 + 0.5 * sin(TAU * (u_t * cyc(0.1, sp) - a / 1600.0)), 2.0);
      float w = smoothstep(0.15, 0.95, streak) * (0.25 + 0.75 * gust);
      col = mix(col, max(col, u_col[i] * (0.75 + 0.35 * L0)), w * m * s * 0.4);
    } else if (k == K_LEAVES || k == K_DUST) {
      // Leaves or petals blown along the wind, tumbling; or dust motes floating slowly,
      // shining where the light falls. Each depth is a grid sliding a whole number of cells
      // per loop (counted round, so the same leaf comes back to the same cell).
      bool leaves = k == K_LEAVES;
      float dens = u_q[i].x / 80.0;
      float size = u_q[i].y;
      vec2 P = vec2(dot(px, dir), dot(px, vec2(-dir.y, dir.x)));
      for (int L = 0; L < 3; L++) {
        float fl = float(L);
        float near = 1.0 - fl * 0.3;
        vec2 cell = leaves ? vec2(170.0, 120.0) * near : vec2(70.0, 70.0) * near;
        float N = cyc((leaves ? 160.0 : 10.0) * near / cell.x, sp);
        vec2 g = vec2(P.x - u_t * N * cell.x, P.y) / cell + fl * 13.7;
        vec2 f = fract(g);
        vec2 id = floor(g);
        id.x = mod(id.x, N);
        if (hash(id + 0.5 + fl * 3.1) > dens) continue;
        float h = hash(id + 3.1);
        vec2 c = vec2(0.25 + 0.5 * h, 0.25 + 0.5 * hash(id + 7.7));
        c += vec2(0.1, 0.14) * vec2(sin(TAU * (u_t * cyc(0.2, sp) + h)), sin(TAU * (u_t * cyc(0.3, sp) + h * 1.7)));
        vec2 dd = (f - c) * cell;
        if (leaves) {
          float spin = TAU * (u_t * cyc(0.35 + 0.3 * h, sp) + h);
          vec2 r = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * dd;
          float flip = 0.3 + 0.7 * abs(cos(spin * 1.5 + h * 6.0));
          float e = length(r / vec2(6.0 * size * near, 2.4 * size * near * flip));
          float a = smoothstep(1.0, 0.7, e) * m * min(s, 1.0);
          col = mix(col, u_col[i] * (0.55 + 0.5 * hash(id + 5.3)) * (0.8 + 0.3 * flip), a);
        } else {
          float r = 0.9 * size * near;
          float tw = 0.6 + 0.4 * sin(TAU * (u_t * cyc(0.4, sp) + h * 5.0));
          col += u_col[i] * exp(-dot(dd, dd) / (2.0 * r * r)) * tw * near * m * s
            * (0.25 + 1.4 * smoothstep(0.35, 0.9, L0));
        }
      }
    } else if (k == K_MIST) {
      // Ground mist: soft layers drifting along, thicker low in the frame.
      float c = cyc(0.05, sp);
      float n1 = flow(px / vec2(420.0, 120.0), dir, c, 140.0 * sp * u_L / c / 420.0);
      float n2 = flow(px / vec2(180.0, 60.0) + 7.0, dir, c * 2.0, 140.0 * sp * u_L / (c * 2.0) / 180.0);
      float fog = smoothstep(-0.5, 0.9, n1 * 0.65 + n2 * 0.35);
      float low = 0.35 + 0.65 * smoothstep(0.0, 1.0, q.y);
      col = mix(col, u_col[i], m * s * 0.45 * fog * low);
    } else if (k == K_BEAMS) {
      // Shafts of light through clouds, falling along the angle, slowly shifting and breathing.
      vec2 perp = vec2(-dir.y, dir.x);
      float b2 = dot(px, perp) / 140.0;
      float c = cyc(0.05, sp);
      float sh = noise(vec2(b2 * 2.0 + wobble(vec2(b2 * 0.3, 3.0), c, 0.5) * 0.6, 1.7));
      sh = pow(smoothstep(0.35, 1.0, sh), 1.6);
      float along = clamp(dot(q - 0.5, dir) / (abs(dir.x) + abs(dir.y)) + 0.5, 0.0, 1.0);
      float pulse = 0.75 + 0.25 * sin(TAU * (u_t * cyc(0.06, sp) + b2 * 0.1));
      col += u_col[i] * sh * (1.0 - smoothstep(0.0, 1.0, along)) * m * s * 0.35 * pulse;
    } else if (k == K_METEOR) {
      // A shooting star now and then, from a different place each time.
      float c = max(1.0, floor(sp * u_L / 10.0 + 0.5));
      float ph = u_t * c;
      float nI = floor(ph);
      float f = fract(ph);
      if (f < 0.14) {
        float pr = f / 0.14;
        vec4 a = u_area[i];
        vec2 A0 = a.xy * u_res / u_px;
        vec2 AS = a.zw * u_res / u_px;
        vec2 start = A0 + AS * vec2(0.05 + 0.55 * hash(vec2(nI, float(i))), 0.05 + 0.45 * hash(vec2(nI + 3.0, float(i))));
        vec2 dv = normalize(vec2(1.0, 0.42));
        float len = AS.x * 0.35;
        vec2 head = start + dv * len * pr;
        vec2 rel = px - head;
        float along = -dot(rel, dv);
        float across = dot(rel, vec2(-dv.y, dv.x));
        float tail = 140.0 * u_q[i].y;
        float k2 = exp(-across * across / 2.0) * smoothstep(tail, 0.0, along) * step(-2.0, along);
        k2 += exp(-dot(rel, rel) / 6.0) * 1.5;
        col += u_col[i] * k2 * s * sin(3.14159 * pr);
      }
    } else if (k == K_FLARE) {
      // A lens flare drifting across: a bright source with a long horizontal streak and
      // soft ghosts on the line through the middle; it fades out before starting over.
      vec4 a = u_area[i];
      float c = cyc(0.035, sp);
      float f = fract(u_t * c);
      vec2 S = (a.xy + a.zw * vec2(f, 0.35 + 0.15 * sin(TAU * f))) * u_res / u_px;
      vec2 C = u_res * 0.5 / u_px;
      float env = sin(3.14159 * f);
      vec2 rel = px - S;
      float k2 = exp(-dot(rel, rel) / 900.0) + 0.5 * exp(-abs(rel.y) / 3.0) * exp(-abs(rel.x) / 700.0);
      for (int j = 1; j <= 3; j++) {
        vec2 G = S + (C - S) * (0.7 * float(j));
        float rg = 26.0 + 22.0 * float(j);
        k2 += 0.12 * smoothstep(rg, rg * 0.7, length(px - G));
      }
      col += u_col[i] * k2 * env * s * 0.6;
    } else if (k == K_GRAIN) {
      // Film grain, new every frame, and a faint flicker of exposure.
      float frame = floor(u_t * u_L * 24.0);
      float gn = hash(floor(frag / max(1.0, u_px * 1.5)) + frame * 17.31) - 0.5;
      col += gn * m * s * 0.07 * (0.5 + 0.5 * L0);
      col *= 1.0 + m * s * 0.012 * (hash(vec2(frame, 3.0)) - 0.5);
    } else if (k == K_RAYS) {
      // Rays from the area's middle, each brightening and fading on its own; turning slowly.
      vec4 a = u_area[i];
      vec2 rel = (uv - (a.xy + a.zw * 0.5)) * u_res / (0.5 * max(a.z * u_res.x, a.w * u_res.y));
      float r = length(rel);
      float th = atan(rel.y, rel.x);
      float turn = TAU / 12.0 * floor(sp * u_L / 30.0 + 0.5) * u_t;
      float rays = 0.0;
      for (int j = 1; j <= 4; j++) {
        float mm = 12.0 * float(j);
        float amp = 0.5 + 0.5 * sin(TAU * (u_t * cyc(0.05 * float(j), sp) + hash1(float(j) + float(i))));
        rays += amp * (0.5 + 0.5 * sin(mm * (th - turn) + hash1(float(j) * 3.3) * TAU)) / float(j);
      }
      rays = pow(rays / 2.08, 2.2);
      float fade = (1.0 - smoothstep(0.2, 1.0, r)) * smoothstep(0.02, 0.18, r);
      col += u_col[i] * rays * fade * s * 0.45;
    } else if (k == K_RIPPLES) {
      float z = ripplesAt(i, px, sp).z;
      col *= 1.0 + m * s * 0.14 * z;
      col += m * s * 0.22 * max(z, 0.0) * (0.3 + L0);
    } else if (k == K_WATERFALL) {
      // White foam streaks falling with the water, and spray thickening at the foot.
      float c = cyc(0.5, sp);
      float st = flow(px / vec2(9.0, 70.0), vec2(0, -1), c, 260.0 * sp * u_L / c / 70.0);
      float foam = smoothstep(0.25, 1.1, st) * (0.35 + 0.65 * smoothstep(0.2, 0.75, L0));
      float spray = smoothstep(0.7, 1.0, q.y) * (0.5 + 0.5 * wobble(px / 40.0, cyc(0.3, sp), 1.0));
      col = mix(col, u_col[i], m * s * clamp(foam * 0.45 + spray * 0.3, 0.0, 1.0));
    } else if (k == K_SMOKE) {
      // A plume rising from the bottom middle of the frame, widening as it goes up and
      // leaning the way of the angle (straight up at 270°).
      float hgt = clamp(1.0 - q.y, 0.0, 1.0);
      float cx = 0.5 + dir.x * 0.45 * hgt * hgt + 0.08 * hgt * wobble(vec2(hgt * 2.0, float(i)), cyc(0.1, sp), 0.7);
      float wdt = 0.08 + 0.32 * hgt;
      float plume = smoothstep(wdt, wdt * 0.2, abs(q.x - cx));
      float c = cyc(0.2, sp);
      float n = flow(px / vec2(36.0, 48.0), vec2(0, 1), c, 220.0 * sp * u_L / c / 48.0);
      float dens = plume * smoothstep(-0.6, 0.8, n) * smoothstep(0.0, 0.08, hgt) * (1.0 - smoothstep(0.55, 1.0, hgt));
      col = mix(col, u_col[i] * (0.8 + 0.3 * L0), m * s * 0.55 * dens);
    } else if (k == K_LIGHTNING) {
      // Now and then the sky flashes (twice, quickly) and a bolt forks down, somewhere new each time.
      float c = max(1.0, floor(sp * u_L / 7.0 + 0.5));
      float ph = u_t * c + 0.37;
      float nI = mod(floor(ph), c);
      float f = fract(ph) * u_L / c;
      float env = exp(-f * 12.0) + 0.7 * exp(-max(f - 0.2, 0.0) * 10.0) * step(0.2, f);
      if (env < 0.003) continue;
      vec4 a = u_area[i];
      vec2 A0 = a.xy * u_res / u_px;
      vec2 AS = a.zw * u_res / u_px;
      float x0 = A0.x + AS.x * (0.15 + 0.7 * hash(vec2(nI, float(i) + 0.5)));
      float yb = A0.y + AS.y * (0.55 + 0.4 * hash(vec2(nI + 2.0, float(i))));
      float yy = px.y - A0.y;
      float path = x0 + fbm(vec2(yy / 90.0, nI * 3.1)) * 45.0 + fbm(vec2(yy / 18.0, nI * 7.7)) * 9.0;
      float dx = abs(px.x - path);
      float bolt = (exp(-dx * dx / 6.5) + 0.25 * exp(-dx / 14.0)) * step(A0.y, px.y) * smoothstep(yb, yb - 30.0, px.y);
      // One fork off the side, thinner and shorter.
      float ys = A0.y + (yb - A0.y) * (0.3 + 0.3 * hash(vec2(nI + 5.0, float(i))));
      float side = hash(vec2(nI + 7.0, float(i))) > 0.5 ? 1.0 : -1.0;
      float yf = px.y - ys;
      float pathS = x0 + fbm(vec2((ys - A0.y) / 90.0, nI * 3.1)) * 45.0 + fbm(vec2((ys - A0.y) / 18.0, nI * 7.7)) * 9.0;
      float path2 = pathS + side * yf * 0.7 + fbm(vec2(yf / 14.0, nI * 5.3)) * 7.0;
      float dx2 = abs(px.x - path2);
      bolt += 0.6 * exp(-dx2 * dx2 / 3.0) * step(0.0, yf) * smoothstep((yb - ys) * 0.55, 0.0, yf);
      float lit = env * m * s;
      col *= 1.0 + lit * 0.35;
      col += u_col[i] * lit * (0.12 + 0.2 * (1.0 - L0));
      col += u_col[i] * bolt * exp(-f * 5.0) * step(f, 0.45) * min(1.0, m * 3.0) * s * 1.4;
    } else if (k == K_AURORA) {
      // Northern lights: curtains of light hanging from a wavy band, their folds sliding and
      // shimmering; violet at the top, shown mostly on dark sky.
      float c = cyc(0.04, sp);
      float band = 0.42 + 0.16 * wobble(vec2(px.x / 600.0, 2.3 + float(i)), c, 0.6);
      float h2 = q.y - band;
      float fx = px.x / 45.0 + wobble(vec2(px.x / 300.0, 5.1), c, 0.5) * 1.5;
      float folds = flow(vec2(fx, 0.5), vec2(1.0, 0.0), c, 40.0 * sp * u_L / c / 45.0);
      float rays = pow(smoothstep(-0.6, 1.0, folds), 1.5);
      float shape = h2 < 0.0 ? exp(h2 * 3.0) : exp(-h2 * h2 * 120.0);
      float shimmer = 0.75 + 0.25 * sin(TAU * (u_t * cyc(0.3, sp) + px.x / 900.0));
      vec3 cc = mix(u_col[i], vec3(0.7, 0.3, 0.95), clamp(-h2 * 2.5, 0.0, 1.0) * 0.7);
      float dark = 1.0 - smoothstep(0.3, 0.8, L0);
      col += cc * rays * shape * shimmer * m * s * 0.55 * (0.3 + 0.7 * dark);
    } else if (k == K_FIREFLIES) {
      // Fireflies wandering in slow loops, each lighting up now and then in its own rhythm.
      vec4 a = u_area[i];
      int count = int(u_q[i].x);
      float size = u_q[i].y;
      vec2 A0 = a.xy * u_res / u_px;
      vec2 AS = a.zw * u_res / u_px;
      if (px.x < A0.x - 90.0 || px.x > A0.x + AS.x + 90.0 || px.y < A0.y - 60.0 || px.y > A0.y + AS.y + 60.0) continue;
      float glow = 0.0;
      for (int j = 0; j < ${PARTICLES}; j++) {
        if (j >= count) break;
        float h1 = hash1(float(j) * 1.37 + float(i) * 17.1);
        float h2 = hash1(float(j) * 2.11 + float(i) * 5.3);
        float h3 = hash1(float(j) * 3.07 + float(i) * 9.7);
        float h4 = hash1(float(j) * 4.91 + float(i) * 2.9);
        float c1 = cyc(0.04 + 0.04 * h1, sp);
        float c2 = cyc(0.05 + 0.05 * h2, sp);
        vec2 at = A0 + AS * vec2(h3, h4) + vec2(
          sin(TAU * (u_t * c1 + h2)) * (30.0 + 40.0 * h1) + sin(TAU * (u_t * c2 * 2.0 + h4)) * 10.0,
          sin(TAU * (u_t * c2 + h3)) * (18.0 + 25.0 * h2));
        float bl = smoothstep(0.2, 0.9, sin(TAU * (u_t * cyc(0.15 + 0.15 * h4, sp) + h1)));
        vec2 dd = px - at;
        float r2 = dot(dd, dd);
        float sz = 2.2 * size * (0.7 + 0.6 * h2);
        glow += bl * (exp(-r2 / (2.0 * sz * sz)) + 0.3 * exp(-r2 / (30.0 * sz * sz)));
      }
      col += u_col[i] * glow * s * 1.3;
    } else if (k == K_BOKEH) {
      // Soft out-of-focus lights drifting slowly along the angle and breathing, at two depths.
      vec2 P = vec2(dot(px, dir), dot(px, vec2(-dir.y, dir.x)));
      float dens = u_q[i].x / 80.0;
      vec3 acc = vec3(0.0);
      for (int L = 0; L < 2; L++) {
        float fl = float(L);
        float near = 1.0 - fl * 0.4;
        vec2 cell = vec2(220.0) * near;
        float N = cyc(14.0 * near / cell.x, sp);
        vec2 g = vec2(P.x - u_t * N * cell.x, P.y) / cell + fl * 11.3;
        vec2 f = fract(g);
        vec2 id = floor(g);
        id.x = mod(id.x, N);
        if (hash(id + 0.5 + fl * 3.1) > dens) continue;
        float h = hash(id + 3.1);
        vec2 dd = (f - vec2(0.3 + 0.4 * h, 0.3 + 0.4 * hash(id + 7.7))) * cell;
        float R = min((9.0 + 13.0 * hash(id + 5.3)) * u_q[i].y * near, cell.x * 0.28);
        float r = length(dd);
        float disc = smoothstep(R, R * 0.85, r) * (0.55 + 0.45 * smoothstep(R * 0.5, R * 0.95, r));
        float breathe = 0.5 + 0.5 * sin(TAU * (u_t * cyc(0.1, sp) + h * 3.0));
        acc += mix(u_col[i], u_col[i].gbr, 0.25 * hash(id + 9.1)) * disc * breathe * (0.5 + 0.5 * near);
      }
      col += acc * m * s * 0.4;
    } else if (k == K_BIRDS) {
      // A loose flock flying along the angle, flapping; each depth is a grid sliding a whole
      // number of cells per loop, so the same birds come round again.
      vec2 P = vec2(dot(px, dir), dot(px, vec2(-dir.y, dir.x)));
      float dens = u_q[i].x / 30.0;
      float up = dir.x < -0.01 ? -1.0 : 1.0;
      for (int L = 0; L < 2; L++) {
        float fl = float(L);
        float near = 1.0 - fl * 0.45;
        vec2 cell = vec2(300.0, 150.0) * near;
        float N = cyc(90.0 * near / cell.x, sp);
        vec2 g = vec2(P.x - u_t * N * cell.x, P.y) / cell + fl * 7.9;
        vec2 f = fract(g);
        vec2 id = floor(g);
        id.x = mod(id.x, N);
        if (hash(id + 0.5 + fl * 3.1) > dens) continue;
        float h = hash(id + 3.1);
        vec2 c = vec2(0.3 + 0.4 * h, 0.3 + 0.4 * hash(id + 7.7));
        c.y += 0.06 * sin(TAU * (u_t * cyc(0.15, sp) + h));
        vec2 b = (f - c) * cell / (15.0 * u_q[i].y * near);
        b.y *= up;
        float flap = sin(TAU * (u_t * cyc(1.6 + 0.8 * h, sp) + h));
        float wx = abs(b.x);
        float curve = -0.7 * flap * wx * (1.0 - 0.35 * wx);
        float thick = 0.08 + 0.22 * max(0.0, 1.0 - wx / 1.8);
        float a2 = smoothstep(thick, thick * 0.4, abs(b.y - curve)) * step(wx, 1.7);
        a2 = max(a2, smoothstep(0.35, 0.15, length(b * vec2(1.2, 2.0))));
        col = mix(col, u_col[i], clamp(a2, 0.0, 1.0) * m * min(s, 1.0) * (0.75 + 0.25 * near));
      }
    }
  }

  if (still > 0.0) col = mix(col, base, still);

  // 3. The colour grade.
  col *= exp2(u_g1.x);
  col *= vec3(1.0 + 0.12 * u_g1.w, 1.0 - 0.06 * u_g2.x, 1.0 - 0.12 * u_g1.w);
  col = (col - 0.5) * (1.0 + u_g1.y) + 0.5;
  float l = lumOf(col);
  col = mix(vec3(l), col, 1.0 + u_g1.z);
  l = clamp(l, 0.0, 1.0);
  col += u_gs * (1.0 - l) * (1.0 - l) + u_gh * l * l;
  vec2 v = (uv - 0.5) * vec2(u_res.x / max(u_res.x, u_res.y), u_res.y / max(u_res.x, u_res.y)) * 2.0;
  col *= 1.0 - u_g2.y * smoothstep(0.5, 1.5, length(v));
  // A fixed, invisible grain: dark gradients don't turn into stripes in the video.
  col += (hash(frag + 0.5) - 0.5) / 255.0;
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`shader: ${log}`);
  }
  return s;
}

function texture(gl: WebGL2RenderingContext, unit: number) {
  const tex = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/**
 * A living picture ready to draw at w×h: the picture covering that size (or whole in it), studied once
 * (points of light, fire, halo), and the shader. Throws when this device has no WebGL 2.
 */
export async function createScene(
  picture: CanvasImageSource & { width: number; height: number },
  w: number,
  h: number,
  fit: 'cover' | 'contain' = 'cover',
): Promise<LivingScene> {
  const { canvas: still, upscale } = coverCanvas(picture, w, h, fit);
  const scale = Math.max(w, h) / 2000;
  const img = still.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h);
  // Let the page breathe before the heavy part.
  await new Promise((r) => setTimeout(r, 0));
  const { map, facts } = analyse(img, Math.max(0.5, scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    preserveDrawingBuffer: true,
    premultipliedAlpha: false,
  });
  if (!gl) throw new Error('no_webgl2');
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
    throw new Error(`link: ${gl.getProgramInfoLog(prog)}`);
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const imgTex = texture(gl, 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, still);
  // Smaller copies too: firelight reads the shape of stones from a softened picture.
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  // Read past an edge, the picture folds back on itself: a zoom, sway or blur near the
  // border shows picture instead of a smeared edge line.
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
  const mapTex = texture(gl, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, map);
  still.width = still.height = 0;

  const u = (name: string) => gl.getUniformLocation(prog, name);
  gl.uniform1i(u('u_img'), 0);
  gl.uniform1i(u('u_map'), 1);
  gl.uniform2f(u('u_res'), w, h);
  gl.uniform1f(u('u_px'), scale);
  // An enlarged picture gets a touch of sharpening back.
  gl.uniform1f(u('u_sharpen'), upscale > 1.05 ? Math.min(0.5, (upscale - 1) * 1.2) : 0);
  gl.viewport(0, 0, w, h);
  const U = {
    t: u('u_t'),
    L: u('u_L'),
    n: u('u_n'),
    kind: u('u_kind'),
    area: u('u_area'),
    shape: u('u_shape'),
    p: u('u_p'),
    q: u('u_q'),
    col: u('u_col'),
    g1: u('u_g1'),
    g2: u('u_g2'),
    gs: u('u_gs'),
    gh: u('u_gh'),
  };

  let lastKey = '';
  const setEffects = (effects: LivingEffect[], grade: LivingGrade) => {
    const key = JSON.stringify([effects, grade]);
    if (key === lastKey) return;
    lastKey = key;
    const list = effects.filter((e) => !e.off).slice(0, MAX);
    const kind = new Int32Array(MAX);
    const area = new Float32Array(MAX * 4);
    const shape = new Float32Array(MAX * 2);
    const p = new Float32Array(MAX * 4);
    const q = new Float32Array(MAX * 4);
    const col = new Float32Array(MAX * 3);
    list.forEach((e, i) => {
      kind[i] = KIND[e.kind];
      area.set([e.area.x, e.area.y, e.area.w, e.area.h], i * 4);
      shape.set([e.area.oval ? 1 : 0, e.area.soft], i * 2);
      p.set([e.strength, e.speed, e.pick, e.angle], i * 4);
      q.set(
        [e.count, e.size, PARTICLE_MOVES.indexOf(e.move), LIVING_FILTERS.indexOf(e.filter)],
        i * 4,
      );
      col.set(hexRgb(e.color), i * 3);
    });
    gl.uniform1i(U.n, list.length);
    gl.uniform1iv(U.kind, kind);
    gl.uniform4fv(U.area, area);
    gl.uniform2fv(U.shape, shape);
    gl.uniform4fv(U.p, p);
    gl.uniform4fv(U.q, q);
    gl.uniform3fv(U.col, col);
    const g = gradeValues(grade);
    gl.uniform4f(U.g1, g.exposure, g.contrast, g.saturation, g.warmth);
    gl.uniform4f(U.g2, g.tint, g.vignette, 0, 0);
    gl.uniform3fv(U.gs, g.shadows);
    gl.uniform3fv(U.gh, g.highlights);
  };

  return {
    canvas,
    facts,
    draw(doc, t) {
      setEffects(doc.effects, doc.grade);
      gl.uniform1f(U.L, doc.seconds);
      gl.uniform1f(U.t, t - Math.floor(t));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteTexture(imgTex);
      gl.deleteTexture(mapTex);
      gl.deleteProgram(prog);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.width = canvas.height = 0;
    },
  };
}

/** Loads a picture (a link or a file) for createScene. */
export async function loadPicture(src: string | Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof src !== 'string') return createImageBitmap(src);
  const res = await fetch(src);
  if (!res.ok) throw new Error('picture');
  return createImageBitmap(await res.blob());
}

// ---------------------------------------------------------------- recording

export interface RenderOptions {
  /** Bits per pixel per frame: about 0.28 keeps a 30 s stage loop under the 45 MB upload. */
  quality: number;
  /** Which H.264 encoder to ask for first (see RecordOptions.encoder). */
  encoder?: 'software' | 'hardware';
  onProgress?: (done: number) => void;
  /** Stops early when it returns true (the person cancelled). */
  cancelled?: () => boolean;
}

/**
 * Records the loop as an MP4, every frame drawn exactly at its moment (not in real time):
 * frame j shows t = j / frames, so the frame after the last one would be the first again.
 */
export async function renderLoop(
  scene: LivingScene,
  doc: LivingPictureDoc,
  opts: RenderOptions,
): Promise<Blob | null> {
  const { makeOutput, releaseCanvases } = await import('./recorder');
  const w = scene.canvas.width;
  const h = scene.canvas.height;
  const used: HTMLCanvasElement[] = [];
  const out = await makeOutput(
    w,
    h,
    doc.fps,
    { quality: opts.quality, keyEvery: 5, encoder: opts.encoder },
    used,
  );
  try {
    const frames = Math.round(doc.seconds * doc.fps);
    for (let j = 0; j < frames; j++) {
      if (opts.cancelled?.()) return null;
      scene.draw(doc, j / frames);
      out.o.drawImage(scene.canvas, 0, 0);
      await out.emit(j);
      if (j % 10 === 0) {
        opts.onProgress?.(j / frames);
        // Keep the screen alive (progress bar, cancel button).
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    const rec = await out.finish();
    opts.onProgress?.(1);
    return rec.mp4 ?? rec.gif;
  } finally {
    releaseCanvases(used);
  }
}
