import { useEffect, useRef } from 'react';
import { PICTURE_MOTION_DEFAULTS, type PictureMotion as Motion } from '@church/shared';
import { claimGpuCanvas, gpuRecordingLoop } from './GpuEffect';
import { useEffectQuality, watchOffscreen } from '../lib/perf';

/**
 * A picture layer that moves on its own (poster layers, `motion`): it burns like a candle,
 * beats like a heart or glows. The picture is drawn by the graphics chip in a box twice its
 * size (half its size spare on every side), so the flame can lean past its own edges and
 * its light falls round it; the still picture under it is hidden while this runs.
 *
 * How a candle flame looks, and what is copied here:
 * - it is held at the wick: the bottom stays put and the higher a part, the more it moves;
 * - a slow lean from draughts (a few seconds), a quick flutter of the tip (5–12 times a
 *   second), now and then a taller, thinner flame that is also brighter;
 * - waves run up its sides (the licking of the burning gas);
 * - its outline is soft, never a sharp line, and a bright rim of light hugs it, with a wide
 *   soft glow round it that flickers with the flame.
 *
 * One shader, two pictures: the sharp picture for the flame itself, and a small copy with
 * mipmaps (the whole box, picture in the middle half) whose blurrier levels give the light
 * along the edges and the halo for free. Every wave turns a whole number of times in the
 * loop, so a recording's last frame runs into its first.
 */

const VERT = `
attribute vec2 a;
varying vec2 v;
void main() {
  // 0…1 across and down (the picture's top row first, as it is uploaded).
  v = vec2(a.x * 0.5 + 0.5, 0.5 - a.y * 0.5);
  gl_Position = vec4(a, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 v;
uniform sampler2D uPic;
uniform sampler2D uSoft;
uniform float uKind;
uniform float uT;
uniform float uLoop;
uniform vec4 uBox;
uniform float uLod;
uniform float uSway, uFlicker, uStretch, uLick;
uniform float uBpm, uPulse, uBeat2;
uniform float uGlow, uGlowSize, uHalo, uEdge, uBright;
uniform vec4 uColor;
uniform vec4 uColor2;

const float PAD = 0.25;
const float TAU = 6.2831853;

// Cycles a second rounded to a whole number per loop (at least one).
float hz(float f) { return max(1.0, floor(f * uLoop + 0.5)) / uLoop; }
float wave(float f, float ph) { return sin(TAU * hz(f) * uT + ph); }

// The box's point -> the picture's point (0…1 inside the picture).
vec2 toPic(vec2 c) { return (c - PAD) / (1.0 - 2.0 * PAD); }
vec2 toBox(vec2 p) { return p * (1.0 - 2.0 * PAD) + PAD; }

vec4 pic(vec2 p) {
  if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) return vec4(0.0);
  return texture2D(uPic, p);
}
// The small copy blurred to about 2^lod of its pixels: five taps smooth the mip's blocks.
vec4 soft(vec2 c, float lod) {
  float d = exp2(lod) / 512.0 * 0.5;
  vec4 s = texture2D(uSoft, c, lod - uLod) * 0.4;
  s += texture2D(uSoft, c + vec2(d, d), lod - uLod) * 0.15;
  s += texture2D(uSoft, c + vec2(-d, d), lod - uLod) * 0.15;
  s += texture2D(uSoft, c + vec2(d, -d), lod - uLod) * 0.15;
  s += texture2D(uSoft, c + vec2(-d, -d), lod - uLod) * 0.15;
  return s;
}
// A colour at full brightness and a little richer: the neon in the picture's own colours.
vec3 neon(vec4 s) {
  vec3 c = s.rgb / max(s.a, 0.001);
  float m = max(max(c.r, c.g), c.b);
  c = c / max(m, 0.05);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  return clamp(mix(vec3(l), c, 1.35), 0.0, 1.0);
}
float bump(float p, float at, float w) {
  float d = p - at;
  d -= floor(d + 0.5);
  return exp(-(d * d) / (w * w));
}

void main() {
  vec2 p = toPic(v);
  vec2 q = p;
  float light = 1.0;   // how strong the glow is now
  float bright = 0.0;  // brightness added to the picture now
  float base = uBox.w;
  float top = uBox.y;
  float cx = (uBox.x + uBox.z) * 0.5;
  float bw = max(0.02, uBox.z - uBox.x);
  if (uKind < 0.5) {
    // Candle. h: 0 at the wick, 1 at the tip (and on above it).
    float h = clamp((base - p.y) / max(0.02, base - top), 0.0, 1.4);
    float lean = 0.55 * wave(0.21, 0.3) + 0.3 * wave(0.47, 1.7) + 0.15 * wave(1.1, 4.1);
    float flutter = 0.45 * wave(5.3, 0.0) + 0.3 * wave(7.9, 2.2) + 0.25 * wave(11.7, 4.4);
    float tall = 0.55 * wave(0.63, 0.9) + 0.3 * wave(1.7, 3.3) + 0.15 * flutter;
    // Waves running up the sides: their crests move from the wick to the tip.
    float lick = 0.6 * sin(17.0 * p.y + TAU * hz(1.9) * uT)
      + 0.4 * sin(29.0 * p.y + TAU * hz(3.1) * uT + 1.3);
    lick *= 0.6 + 0.4 * wave(0.37, 2.0);
    float dx = bw * (uSway * 0.16 * lean * h * h
      + uFlicker * 0.035 * flutter * pow(h, 1.5)
      + uLick * 0.045 * lick * pow(h, 1.2));
    float grow = uStretch * 0.14 * tall * h;
    q.y = base - (base - p.y) / (1.0 + grow);
    q.x = cx + (p.x - cx - dx) * (1.0 + grow * 0.7);
    bright = uBright * (0.1 * flutter + 0.12 * tall);
    light = 1.0 + uBright * (0.25 * flutter + 0.2 * tall);
  } else if (uKind < 1.5) {
    // Heartbeat: a strong beat and a softer one just after, from the picture's middle.
    float ph = uT * hz(uBpm / 60.0);
    float b = bump(ph, 0.0, 0.065) + uBeat2 * 0.7 * bump(ph, 0.27, 0.075);
    vec2 c = vec2(cx, (uBox.y + uBox.w) * 0.5);
    float s = 1.0 + uPulse * 0.12 * b;
    q = c + (p - c) / s;
    bright = uBright * 0.3 * b;
    light = 0.45 + 1.1 * b;
  } else {
    // Glow: breathing slowly.
    float b = 0.5 + 0.5 * wave(0.22, 0.0);
    bright = uBright * 0.15 * b;
    light = 0.6 + 0.7 * b * (0.5 + uBright);
  }
  vec2 qc = toBox(q);
  vec4 col = pic(q);
  // Soft edges: faded in where the blurred outline thins, and a blurred copy just outside.
  float sl = 1.2 + 1.3 * uEdge;
  vec4 blur = soft(qc, sl);
  float inside = smoothstep(0.0, 0.35 + 0.6 * uEdge, blur.a);
  col *= mix(1.0, inside, uEdge);
  col += blur * (1.0 - col.a) * uEdge * 0.9;
  // The neon: a thin bright rim (the near light) and a wide soft halo.
  // Levels of the small copy (the picture is 256 of its 512 pixels across): the neon hugs
  // the outline (about 3–12 % of the picture), the halo reaches out half its size and more.
  float nl = 3.0 + 2.0 * uGlowSize;
  vec4 near = soft(qc, nl);
  vec4 far = soft(qc, 6.0 + 1.0 * uGlowSize);
  vec3 hot = uColor.a > 0.5 ? uColor.rgb : neon(near);
  vec3 wide = uColor2.a > 0.5 ? uColor2.rgb : (uColor.a > 0.5 ? uColor.rgb : neon(far));
  // Inside the edge: the rim lights up (strongest right at the outline).
  float rim = col.a * (1.0 - smoothstep(0.45, 0.97, soft(qc, 1.0 + uGlowSize).a));
  vec3 lit = col.rgb + hot * rim * uGlow * 0.75 * min(1.5, light) * col.a;
  lit *= 1.0 + bright;
  lit = min(lit, vec3(col.a));
  // Outside: light thrown round it.
  float ga = clamp(uGlow * 2.0 * near.a * light, 0.0, 1.0);
  float ha = clamp(uHalo * 1.6 * far.a * light, 0.0, 1.0);
  // Faded out before the box's edge, so its square never shows.
  float fence = smoothstep(0.0, 0.14, min(min(v.x, 1.0 - v.x), min(v.y, 1.0 - v.y)));
  ga *= fence;
  ha *= fence;
  vec3 gl = hot * ga + wide * ha * (1.0 - ga);
  float a = ga + ha * (1.0 - ga);
  gl_FragColor = vec4(lit + gl * (1.0 - col.a), col.a + a * (1.0 - col.a));
}`;

/**
 * Particles: one glowing point each (cheap however many), placed by the vertex shader from its
 * number and the time alone, so a recording can step them anywhere. Every motion turns a whole
 * number of times in the loop. Kinds: 0 gold dust, 1 embers, 2 star glints, 3 light orbs,
 * 4 a burst on every beat, 5 little hearts.
 */
const P_VERT = `
precision highp float;
attribute float aId;
uniform float uT, uLoop, uP, uBeatT, uBeatLoop, uBeatHz;
uniform vec4 uBox;
uniform float uScale, uSize, uMaxPt;
uniform vec4 uPColor;
varying float vA;
varying vec3 vC;
const float TAU = 6.2831853;
float h(float n) { return fract(sin(n * 12.9898 + uP * 78.233) * 43758.5453); }
float hz(float f) { return max(1.0, floor(f * uLoop + 0.5)) / uLoop; }
float osc(float f, float ph) { return sin(TAU * hz(f) * uT + ph); }
void main() {
  float r1 = h(aId), r2 = h(aId + 0.13), r3 = h(aId + 0.27), r4 = h(aId + 0.41), r5 = h(aId + 0.59);
  vec2 c = vec2((uBox.x + uBox.z) * 0.5, (uBox.y + uBox.w) * 0.5);
  vec2 bs = max(vec2(0.05), uBox.zw - uBox.xy);
  float base = uBox.w, top = uBox.y;
  vec2 p = c;
  float a = 1.0;
  float s = 0.5 + r3;
  vec3 col = vec3(1.0, 0.8, 0.35);
  if (uP < 0.5) {
    // Gold dust: floating slowly round the picture, each twinkling in its own time.
    p = c + (vec2(r1, r2) - 0.5) * bs * vec2(2.0, 1.7)
      + bs * 0.05 * vec2(osc(0.07 + 0.1 * r4, r5 * 6.0), osc(0.06 + 0.1 * r3, r1 * 6.0));
    a = 0.2 + 0.8 * pow(0.5 + 0.5 * osc(0.2 + 0.45 * r4, r2 * 6.0), 2.0);
    col = mix(vec3(1.0, 0.72, 0.25), vec3(1.0, 0.93, 0.62), r5);
  } else if (uP < 1.5) {
    // Embers: born in the upper flame, rising, wavering and cooling from yellow to red.
    float life = fract(r1 + uT * hz(0.16 + 0.2 * r2));
    float x0 = c.x + (r3 - 0.5) * bs.x * 0.5;
    float y0 = top + (base - top) * (0.15 + 0.3 * r4);
    p = vec2(x0 + osc(0.35 + 0.6 * r4, r5 * 6.0) * 0.05 * bs.x * life + (r5 - 0.5) * 0.35 * bs.x * life,
      y0 - life * bs.y * (0.6 + 0.5 * r2));
    a = smoothstep(0.0, 0.08, life) * pow(1.0 - life, 1.2) * (0.65 + 0.35 * osc(5.0 + 5.0 * r4, r2 * 6.0));
    s *= 0.8 - 0.5 * life;
    col = mix(vec3(1.0, 0.92, 0.6), vec3(1.0, 0.32, 0.06), life);
  } else if (uP < 2.5) {
    // Star glints: flashing up now and then, a cross of light.
    p = c + (vec2(r1, r2) - 0.5) * bs * vec2(2.1, 1.8);
    a = pow(0.5 + 0.5 * osc(0.2 + 0.3 * r4, r2 * 6.0), 10.0);
    s *= 2.2;
    col = vec3(1.0, 0.96, 0.85);
  } else if (uP < 3.5) {
    // Light orbs: big soft circles of light drifting, as out-of-focus lights do.
    p = c + (vec2(r1, r2) - 0.5) * bs * vec2(2.2, 1.9)
      + bs * 0.1 * vec2(osc(0.04 + 0.05 * r4, r5 * 6.0), osc(0.035 + 0.05 * r3, r1 * 6.0));
    a = 0.35 + 0.3 * osc(0.1 + 0.15 * r4, r2 * 6.0);
    s *= 3.2;
    col = mix(vec3(1.0, 0.65, 0.3), vec3(1.0, 0.88, 0.6), r5);
  } else if (uP < 4.5) {
    // A burst: on every beat (or pulse) the particles fly out from the middle and fade.
    float bt = uBeatT * max(1.0, floor(uBeatHz * uBeatLoop + 0.5)) / uBeatLoop;
    float k = floor(bt);
    float ph = fract(bt);
    float ang = TAU * h(aId + k * 7.31);
    float far = 0.35 + 0.65 * h(aId + k * 3.71);
    float went = 1.0 - pow(1.0 - ph, 3.0);
    p = c + vec2(cos(ang), sin(ang)) * bs * 0.5 * (0.3 + went * far * 1.1);
    a = pow(1.0 - ph, 1.6) * step(0.0, ph);
    s *= 1.0 - 0.5 * ph;
    col = mix(vec3(1.0, 0.95, 0.7), vec3(1.0, 0.7, 0.3), ph);
  } else {
    // Little hearts: rising gently from the picture and swaying.
    float life = fract(r1 + uT * hz(0.08 + 0.08 * r2));
    p = vec2(c.x + (r3 - 0.5) * bs.x * 0.8 + osc(0.25 + 0.3 * r4, r5 * 6.0) * 0.06 * bs.x,
      c.y + bs.y * 0.2 - life * bs.y * (0.9 + 0.4 * r4));
    a = smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.6, 1.0, life));
    s *= 1.8;
    col = mix(vec3(1.0, 0.3, 0.42), vec3(1.0, 0.55, 0.65), r5);
  }
  if (uPColor.a > 0.5) col = mix(uPColor.rgb, col, 0.15);
  vec2 cv = p * 0.5 + 0.25;
  // Faded out before the box's edge.
  a *= smoothstep(0.0, 0.08, min(min(cv.x, 1.0 - cv.x), min(cv.y, 1.0 - cv.y)));
  vA = a;
  vC = col;
  gl_Position = vec4(cv.x * 2.0 - 1.0, 1.0 - cv.y * 2.0, 0.0, 1.0);
  gl_PointSize = min(uMaxPt, s * uSize * uScale);
}`;

const P_FRAG = `
precision highp float;
uniform float uP, uGlowP;
varying float vA;
varying vec3 vC;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q) * 2.0;
  float i;
  if (uP > 1.5 && uP < 2.5) {
    // A glint: a bright point with a cross of light.
    vec2 e = abs(q) * 2.0;
    i = exp(-d * d * 60.0) + 0.9 * (exp(-e.x * 26.0) * exp(-e.y * 3.0) + exp(-e.y * 26.0) * exp(-e.x * 3.0));
  } else if (uP > 2.5 && uP < 3.5) {
    // An orb: a soft disc with a slightly brighter rim.
    i = smoothstep(1.0, 0.82, d) * (0.32 + 0.25 * smoothstep(0.5, 0.95, d));
  } else if (uP > 4.5) {
    // A heart.
    // (x² + y² − 1)³ − x²y³ ≤ 0, cubed by hand (pow of a negative number isn't defined).
    vec2 x = vec2(q.x, -q.y) * 3.3 + vec2(0.0, 0.2);
    float r = x.x * x.x + x.y * x.y - 1.0;
    float f = r * r * r - x.x * x.x * x.y * x.y * x.y;
    i = smoothstep(0.02, -0.02, f) * 0.9;
  } else {
    i = exp(-d * d * 16.0) + 0.6 * exp(-d * d * 60.0);
  }
  // The glow round each particle.
  i += uGlowP * 0.9 * exp(-d * d * 4.5) * (1.0 - smoothstep(0.75, 1.0, d));
  float a = clamp(i * vA, 0.0, 1.0);
  gl_FragColor = vec4(vC * a, a);
}`;

const P_KINDS = { gold: 0, embers: 1, sparkle: 2, orbs: 3, burst: 4, hearts: 5 } as const;
/** Particles of each kind at «how many» in the middle (it goes from ×0.3 to ×2). */
const P_BASE = { gold: 44, embers: 40, sparkle: 18, orbs: 10, burst: 30, hearts: 12 } as const;
const P_MAX = 100;

const KINDS = { candle: 0, heartbeat: 1, glow: 2 } as const;
/** The small copy's side (a power of two, for mipmaps on WebGL 1). */
const SOFT = 512;
/** The longest side of the sharp picture handed to the graphics chip. */
const SHARP_MAX = 2048;
/** No more pixels than this in the canvas (memory on phones). */
const MAX_PIXELS = 2_600_000;
/** A live motion's own loop: every wave comes round in it, so live time just runs on. */
const LIVE_LOOP = 24;

const hexRgb = (h?: string | null): [number, number, number, number] => {
  if (!h) return [0, 0, 0, 0];
  const n = Number.parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
};

/** The part of the picture that isn't see-through (0…1 across and down), its wick and tip. */
function solidBox(img: HTMLImageElement): [number, number, number, number] {
  const k = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [0, 0, 1, 1];
  ctx.drawImage(img, 0, 0, w, h);
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  try {
    const px = ctx.getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (px[(y * w + x) * 4 + 3]! > 60) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
  } catch {
    return [0, 0, 1, 1];
  }
  c.width = c.height = 1;
  if (x1 < 0) return [0, 0, 1, 1];
  return [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h];
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => ok(img);
    img.onerror = fail;
    img.src = url;
  });
}

export function PictureMotion({
  url,
  motion,
  onLive,
}: {
  url: string;
  motion: Motion;
  /** Told when the moving picture is drawn (the still one under it can hide) and when not. */
  onLive: (live: boolean) => void;
}) {
  const clip = useRef<HTMLSpanElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const quality = useEffectQuality();
  // Read on every drawing: a slider moves the running motion instead of starting it again.
  const settings = useRef(motion);
  const onLiveRef = useRef(onLive);
  useEffect(() => {
    settings.current = motion;
    onLiveRef.current = onLive;
  });
  const still = quality === 'still';

  useEffect(() => (clip.current ? watchOffscreen(clip.current) : undefined), [still]);

  useEffect(() => {
    const el = ref.current;
    if (!el || still) return;
    let stopped = false;
    let frame = 0;
    let cleanup: (() => void) | null = null;
    void (async () => {
      const img = await loadImage(url);
      if (stopped) return;
      const gl = el.getContext('webgl', {
        premultipliedAlpha: true,
        alpha: true,
        antialias: false,
        // The recorder copies the canvas between drawings.
        preserveDrawingBuffer: true,
      });
      if (!gl) return;
      const claim = claimGpuCanvas(el, (s) => draw(s));
      if (!claim) return;
      const shader = (type: number, src: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
      };
      const prog = gl.createProgram()!;
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        claim.release();
        return;
      }
      // The particles' own program (left out if this chip can't build it).
      const pprog = gl.createProgram()!;
      gl.attachShader(pprog, shader(gl.VERTEX_SHADER, P_VERT));
      gl.attachShader(pprog, shader(gl.FRAGMENT_SHADER, P_FRAG));
      gl.linkProgram(pprog);
      const particlesOk = !!gl.getProgramParameter(pprog, gl.LINK_STATUS);
      const ids = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ids);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array(Array.from({ length: P_MAX }, (_, i) => i)),
        gl.STATIC_DRAW,
      );
      const idLoc = gl.getAttribLocation(pprog, 'aId');
      const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array | null;
      const maxPt = range ? range[1]! : 64;
      const pu = (n: string) => gl.getUniformLocation(pprog, n);
      const ploc = {
        t: pu('uT'),
        loop: pu('uLoop'),
        p: pu('uP'),
        beatT: pu('uBeatT'),
        beatLoop: pu('uBeatLoop'),
        beatHz: pu('uBeatHz'),
        box: pu('uBox'),
        scale: pu('uScale'),
        size: pu('uSize'),
        maxPt: pu('uMaxPt'),
        color: pu('uPColor'),
        glow: pu('uGlowP'),
      };

      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW,
      );
      const aLoc = gl.getAttribLocation(prog, 'a');
      gl.enableVertexAttribArray(aLoc);
      gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

      // The sharp picture (no bigger than the chip takes).
      const k = Math.min(1, SHARP_MAX / Math.max(img.naturalWidth, img.naturalHeight));
      let sharpSrc: TexImageSource = img;
      if (k < 1) {
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k);
        c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        sharpSrc = c;
      }
      const texture = (unit: number, src: TexImageSource, mips: boolean) => {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(
          gl.TEXTURE_2D,
          gl.TEXTURE_MIN_FILTER,
          mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
        );
        if (mips) gl.generateMipmap(gl.TEXTURE_2D);
        return t;
      };
      const sharp = texture(0, sharpSrc, false);
      // The small copy: the whole box, the picture in its middle half, see-through round it.
      const small = document.createElement('canvas');
      small.width = small.height = SOFT;
      const sc = small.getContext('2d')!;
      sc.imageSmoothingQuality = 'high';
      sc.drawImage(img, SOFT / 4, SOFT / 4, SOFT / 2, SOFT / 2);
      const softTex = texture(1, small, true);
      small.width = small.height = 1;
      const box = solidBox(img);

      const u = (n: string) => gl.getUniformLocation(prog, n);
      gl.uniform1i(u('uPic'), 0);
      gl.uniform1i(u('uSoft'), 1);
      gl.uniform4f(u('uBox'), ...box);
      if (particlesOk) {
        gl.useProgram(pprog);
        gl.uniform4f(ploc.box, ...box);
        gl.uniform1f(ploc.maxPt, maxPt);
        gl.useProgram(prog);
      }
      const loc = {
        kind: u('uKind'),
        t: u('uT'),
        loop: u('uLoop'),
        lod: u('uLod'),
        sway: u('uSway'),
        flicker: u('uFlicker'),
        stretch: u('uStretch'),
        lick: u('uLick'),
        bpm: u('uBpm'),
        pulse: u('uPulse'),
        beat2: u('uBeat2'),
        glow: u('uGlow'),
        glowSize: u('uGlowSize'),
        halo: u('uHalo'),
        soft: u('uEdge'),
        bright: u('uBright'),
        color: u('uColor'),
        color2: u('uColor2'),
      };

      // The canvas at the screen's sharpness, within a memory budget.
      let lod = 0;
      const layout = () => {
        const w = el.clientWidth || 1;
        const h = el.clientHeight || 1;
        let r = Math.min(2, window.devicePixelRatio || 1);
        if (w * h * r * r > MAX_PIXELS) r = Math.sqrt(MAX_PIXELS / (w * h));
        el.width = Math.max(1, Math.round(w * r));
        el.height = Math.max(1, Math.round(h * r));
        gl.viewport(0, 0, el.width, el.height);
        // The mip level the chip picks on its own for the small copy, taken off in the shader.
        lod = Math.max(0, Math.log2(SOFT / Math.max(el.width, el.height)));
      };
      layout();

      let phase = 0;
      let lastSeconds: number | null = null;
      const draw = (seconds: number) => {
        const m = settings.current;
        const d = PICTURE_MOTION_DEFAULTS[m.kind];
        const speed = m.speed ?? d.speed;
        const rec = gpuRecordingLoop();
        if (claim.entry.held) {
          // Recording: exactly `seconds` in, every wave whole in the recording's loop.
          phase = seconds * speed;
        } else {
          // Live: speed is added to the motion's own phase (a new speed carries on from here).
          if (lastSeconds !== null) phase += Math.max(0, seconds - lastSeconds) * speed;
          lastSeconds = seconds;
          phase %= LIVE_LOOP;
        }
        gl.uniform1f(loc.kind, KINDS[m.kind]);
        gl.uniform1f(loc.t, phase);
        gl.uniform1f(loc.loop, claim.entry.held && rec > 0 ? rec * speed : LIVE_LOOP);
        gl.uniform1f(loc.lod, lod);
        gl.uniform1f(loc.sway, m.sway ?? d.sway);
        gl.uniform1f(loc.flicker, m.flicker ?? d.flicker);
        gl.uniform1f(loc.stretch, m.stretch ?? d.stretch);
        gl.uniform1f(loc.lick, m.lick ?? d.lick);
        gl.uniform1f(loc.bpm, m.bpm ?? d.bpm);
        gl.uniform1f(loc.pulse, m.pulse ?? d.pulse);
        gl.uniform1f(loc.beat2, m.beat2 ?? d.beat2);
        gl.uniform1f(loc.glow, m.glow ?? d.glow);
        gl.uniform1f(loc.glowSize, m.glowSize ?? d.glowSize);
        gl.uniform1f(loc.halo, m.halo ?? d.halo);
        gl.uniform1f(loc.soft, m.soft ?? d.soft);
        gl.uniform1f(loc.bright, m.bright ?? d.bright);
        gl.uniform4f(loc.color, ...hexRgb(m.color));
        gl.uniform4f(loc.color2, ...hexRgb(m.color2));
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        const kinds = m.particles ?? [];
        if (!particlesOk || kinds.length === 0) return;
        // Particles: over the picture, light added the premultiplied way.
        const loop = claim.entry.held && rec > 0 ? rec * speed : LIVE_LOOP;
        const pSpeed = m.pSpeed ?? d.pSpeed;
        gl.useProgram(pprog);
        gl.bindBuffer(gl.ARRAY_BUFFER, ids);
        gl.enableVertexAttribArray(idLoc);
        gl.vertexAttribPointer(idLoc, 1, gl.FLOAT, false, 0, 0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(ploc.t, phase * pSpeed);
        gl.uniform1f(ploc.loop, loop * pSpeed);
        // The burst keeps to the heartbeat (or a slow pulse), whatever the particles' speed.
        gl.uniform1f(ploc.beatT, phase);
        gl.uniform1f(ploc.beatLoop, loop);
        gl.uniform1f(ploc.beatHz, m.kind === 'heartbeat' ? (m.bpm ?? d.bpm) / 60 : 0.5);
        // The picture's size in canvas pixels: particles are sized from it.
        gl.uniform1f(ploc.scale, Math.min(el.width, el.height) / 2);
        gl.uniform1f(ploc.size, 0.04 + 0.11 * (m.pSize ?? d.pSize));
        gl.uniform1f(ploc.glow, m.pGlow ?? d.pGlow);
        gl.uniform4f(ploc.color, ...hexRgb(m.pColor));
        const many = 0.3 + 1.7 * (m.pCount ?? d.pCount);
        for (const k of kinds) {
          gl.uniform1f(ploc.p, P_KINDS[k]);
          gl.drawArrays(gl.POINTS, 0, Math.min(P_MAX, Math.round(P_BASE[k] * many)));
        }
        gl.disable(gl.BLEND);
        gl.useProgram(prog);
      };

      const resize = new ResizeObserver(() => {
        layout();
        draw(lastSeconds ?? 0);
      });
      resize.observe(el);
      draw(0);
      onLiveRef.current(true);

      // Its own clock: 30 drawings a second, none while off screen, hidden or recorded.
      const start = performance.now();
      let last = 0;
      const tick = (now: number) => {
        frame = requestAnimationFrame(tick);
        if (claim.entry.held || now - last < 33 || document.hidden || el.closest('[data-off]'))
          return;
        last = now;
        draw((now - start) / 1000);
      };
      frame = requestAnimationFrame(tick);

      cleanup = () => {
        resize.disconnect();
        claim.release();
        gl.deleteTexture(sharp);
        gl.deleteTexture(softTex);
        gl.deleteBuffer(buf);
        gl.deleteBuffer(ids);
        gl.deleteProgram(prog);
        gl.deleteProgram(pprog);
        // Give the WebGL canvas back at once (phones allow only a few).
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        onLiveRef.current(false);
      };
      if (stopped) cleanup();
    })().catch(() => {
      // No picture or no WebGL: the still picture stays.
    });
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      cleanup?.();
    };
  }, [url, still]);

  if (still) return null;
  return (
    // Twice the picture's size, centred on it: room for the lean and the light round it.
    <span
      ref={clip}
      aria-hidden="true"
      className="living-clip picture-motion"
      style={{ inset: '-50%' }}
    >
      {/* A new canvas for each picture: a WebGL canvas can't start again once given back. */}
      <canvas key={url} ref={ref} className="absolute inset-0 h-full w-full" />
    </span>
  );
}
