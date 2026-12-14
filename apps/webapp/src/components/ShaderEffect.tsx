import { useEffect, useRef, type CSSProperties } from 'react';
import { SCALE_MIN, stepScale } from '../lib/adapt';
import type { MotionTune } from '@church/shared';
import { getMotion } from '../lib/motion';
import { getQuality, useEffectQuality, useUnlimited, watchOffscreen } from '../lib/perf';

/**
 * The shader engine: smooth effects — silk, colour flow, liquid gradient, marble and the
 * moving gradient fills of poster layers — drawn by the graphics chip, small, into a plain
 * picture (a 2D canvas) per block.
 *
 * Why it exists (measured in Chromium at an iPhone's 3× pixels): the CSS versions were
 * blurred layers two to four times the size of their box, so the phone kept a huge picture
 * of each one — one poster with a flowing fill, silk and colour flow held about 260 MB of
 * graphics memory, which is what made iPhones close the app. These effects are soft by
 * nature, so they are drawn at a fraction of the screen's pixels (RES) and stretched: they
 * look the same and cost a few hundred KB each.
 *
 * - ONE WebGL context for the whole app (phones allow only a few, and each is heavy): it
 *   draws a block's picture, which is then copied onto that block's own 2D canvas.
 * - One clock for all of them (24 a second, 20 on lite), skipping blocks off screen or over
 *   the running limit (data-off from watchOffscreen) and copies kept still (.motion-still).
 * - A recording steps them through time instead (seekShaders / holdShaders).
 * - Without WebGL nothing is drawn: the still paint under the effect stays.
 */

export type ShaderKind =
  | 'silk'
  | 'mesh'
  | 'liquid'
  | 'marble'
  | 'fill'
  | 'flames'
  | 'topo'
  | 'fur'
  | 'streaks'
  | 'ribbons'
  | 'plasma'
  | 'kaleido'
  | 'cells'
  | 'holo'
  | 'sun'
  | 'sunburst'
  | 'halo'
  | 'aurora'
  | 'goo'
  | 'wavelines'
  | 'tunnel'
  | 'dunes'
  | 'lightfall'
  | 'risers'
  | 'synthgrid'
  | 'spiral'
  | 'stripes'
  | 'nebula'
  | 'clouds'
  | 'caustics'
  | 'ink'
  | 'lightning'
  | 'pulserings'
  | 'honeycomb'
  | 'dotwave'
  | 'grainient'
  | 'beams'
  | 'stainedglass'
  | 'crossglow'
  | 'datawave'
  | 'wavescape'
  | 'velvet'
  | 'golddust'
  | 'goldburst'
  | 'goldwave'
  | 'raycurtain'
  | 'crossbacklit'
  | 'crossneon'
  | 'crossglass'
  | 'crossrays'
  | 'downpour'
  | 'icicles'
  | 'stagebeams'
  | 'lasers'
  | 'equalizer'
  | 'anamorphic'
  | 'raindrops'
  | 'lanterns'
  | 'ocean'
  | 'neontubes'
  | 'threadwave'
  | 'particlewave'
  | 'liquidmetal'
  | 'curtains'
  | 'shards'
  | 'fluted'
  | 'dust'
  | 'swarm'
  | 'galaxy'
  | 'starfield'
  | 'planet'
  | 'garland'
  | 'bethlehem'
  | 'xmassnow'
  | 'candles'
  | 'depthlines'
  | 'wiremesh'
  | 'prism'
  | 'glassblobs'
  | 'ringtunnel'
  | 'oilpaint'
  | 'vhs'
  | 'signal'
  | 'wisps'
  | 'icewisps'
  | 'paintfall'
  | 'smokeveil'
  | 'lightwave'
  | 'vapor'
  | 'paintclouds'
  | 'overflow'
  | 'presence'
  | 'ether'
  | 'ledwall'
  | 'diagonals'
  | 'crossdraw'
  | 'crossgrid'
  | 'crossdust'
  | 'crossgold'
  | 'crossspin'
  | 'trigrid'
  | 'isocubes'
  | 'lowpoly'
  | 'lattice'
  | 'squares';

/** The animations drawn by this engine. */
export const SHADER_KINDS: ReadonlySet<string> = new Set<ShaderKind>([
  'silk',
  'mesh',
  'liquid',
  'marble',
  'flames',
  'topo',
  'fur',
  'streaks',
  'ribbons',
  'plasma',
  'kaleido',
  'cells',
  'holo',
  'sun',
  'sunburst',
  'halo',
  'aurora',
  'goo',
  'wavelines',
  'tunnel',
  'dunes',
  'lightfall',
  'risers',
  'synthgrid',
  'spiral',
  'stripes',
  'nebula',
  'clouds',
  'caustics',
  'ink',
  'lightning',
  'pulserings',
  'honeycomb',
  'dotwave',
  'grainient',
  'beams',
  'stainedglass',
  'crossglow',
  'datawave',
  'wavescape',
  'velvet',
  'golddust',
  'goldburst',
  'goldwave',
  'raycurtain',
  'crossbacklit',
  'crossneon',
  'crossglass',
  'crossrays',
  'downpour',
  'icicles',
  'stagebeams',
  'lasers',
  'equalizer',
  'anamorphic',
  'raindrops',
  'lanterns',
  'ocean',
  'neontubes',
  'threadwave',
  'particlewave',
  'liquidmetal',
  'curtains',
  'shards',
  'fluted',
  'dust',
  'swarm',
  'galaxy',
  'starfield',
  'planet',
  'garland',
  'bethlehem',
  'xmassnow',
  'candles',
  'depthlines',
  'wiremesh',
  'prism',
  'glassblobs',
  'ringtunnel',
  'oilpaint',
  'vhs',
  'signal',
  'wisps',
  'icewisps',
  'paintfall',
  'smokeveil',
  'lightwave',
  'vapor',
  'paintclouds',
  'overflow',
  'presence',
  'ether',
  'ledwall',
  'diagonals',
  'crossdraw',
  'crossgrid',
  'crossdust',
  'crossgold',
  'crossspin',
  'trigrid',
  'isocubes',
  'lowpoly',
  'lattice',
  'squares',
]);

/** How much of the screen's pixels each kind is drawn at (soft ones less, thin lines more). */
const RES: Record<ShaderKind, number> = {
  liquid: 0.4,
  mesh: 0.25,
  silk: 0.5,
  marble: 1,
  fill: 0.25,
  flames: 0.4,
  topo: 0.75,
  fur: 0.75,
  streaks: 0.6,
  ribbons: 0.6,
  plasma: 0.3,
  kaleido: 0.45,
  cells: 0.6,
  holo: 0.3,
  sun: 0.4,
  sunburst: 0.5,
  halo: 0.25,
  aurora: 0.3,
  goo: 0.5,
  wavelines: 1,
  tunnel: 1,
  dunes: 0.6,
  lightfall: 0.6,
  risers: 0.75,
  synthgrid: 0.75,
  spiral: 0.35,
  stripes: 0.35,
  nebula: 0.5,
  clouds: 0.35,
  caustics: 0.5,
  ink: 0.5,
  lightning: 0.75,
  pulserings: 0.75,
  honeycomb: 0.75,
  dotwave: 1,
  grainient: 0.9,
  beams: 0.4,
  stainedglass: 0.75,
  crossglow: 0.6,
  datawave: 1,
  wavescape: 0.75,
  velvet: 0.4,
  golddust: 0.75,
  goldburst: 0.75,
  goldwave: 0.75,
  raycurtain: 1,
  crossbacklit: 0.75,
  crossneon: 0.6,
  crossglass: 0.75,
  crossrays: 1,
  downpour: 0.75,
  icicles: 1,
  stagebeams: 0.5,
  lasers: 1,
  equalizer: 1,
  anamorphic: 0.6,
  raindrops: 0.75,
  lanterns: 0.75,
  ocean: 0.75,
  neontubes: 1,
  threadwave: 1,
  particlewave: 1,
  liquidmetal: 0.6,
  curtains: 0.4,
  shards: 0.75,
  fluted: 1,
  dust: 0.6,
  swarm: 0.75,
  galaxy: 0.6,
  starfield: 0.75,
  planet: 0.75,
  garland: 0.75,
  bethlehem: 0.75,
  xmassnow: 0.6,
  candles: 0.4,
  depthlines: 0.75,
  wiremesh: 1,
  prism: 0.5,
  glassblobs: 0.6,
  ringtunnel: 0.75,
  oilpaint: 1,
  vhs: 0.75,
  signal: 0.75,
  wisps: 0.75,
  icewisps: 0.75,
  paintfall: 0.6,
  smokeveil: 0.5,
  lightwave: 1,
  vapor: 0.35,
  paintclouds: 0.6,
  overflow: 0.75,
  presence: 0.4,
  ether: 0.5,
  ledwall: 0.75,
  diagonals: 0.6,
  crossdraw: 0.75,
  crossgrid: 0.75,
  crossdust: 0.5,
  crossgold: 0.75,
  crossspin: 0.75,
  trigrid: 0.75,
  isocubes: 0.75,
  lowpoly: 0.6,
  lattice: 1,
  squares: 0.75,
};
/**
 * How sharp each kind is drawn, as a share of the screen's own pixels (the screen's
 * density counted up to 2): kinds with thin lines and hard edges (RES of 0.6 and up) at
 * full sharpness, the middle ones at ¾, soft glows and clouds at a little over half — and
 * never below one picture pixel per page pixel (soft ones: ¾), or a computer screen showed
 * them as blocks. Measured before (2026-11): every kind was drawn at 13–56 % of the screen's
 * pixels and stretched, which read as pixelated.
 */
function density(res: number) {
  return res >= 0.6 ? 1 : res >= 0.4 ? 0.75 : 0.55;
}
/**
 * The most pixels one block's picture may have (its area): a big block is drawn a little
 * softer instead of costing the phone more. Thin-line kinds get more. A recording draws at
 * the size it records (up to about 2048 × 2048).
 */
const BUDGET_CRISP = 900_000;
const BUDGET_SOFT = 600_000;
const BUDGET_RECORDING = 4_200_000;
/** The shared canvas's starting size when pictures are copied (it grows when needed). */
const MAX_SIDE = 512;

/** What a shader is told besides the time: all already in the 0…1-ish ranges it expects. */
export interface ShaderParams {
  kind: ShaderKind;
  /** Up to 4 colours (#rrggbb); empty = the block's own (ministry) colours. */
  colors: string[];
  speed: number;
  size: number;
  /** Turn, in degrees (CSS: 0 = upwards, clockwise). */
  angle: number;
  strength: number;
  density: number;
  weight: number;
  sharp: number;
  chaos: number;
  seed: number;
  /** Fills: 0 flowing, 1 turning, 2 breathing; paint 0 linear, 1 radial. */
  mode: number;
  paint: number;
  /** Neon glow round lines and light (0 … 1). */
  glow: number;
  /** Where a sun / halo / swirl centre is (0…1 of width and height, from the top left). */
  x: number;
  y: number;
  drift: boolean;
  /** The colour of space behind a sky effect (#rrggbb), or none: see-through as before. */
  bg: string | null;
  /** Line effects: how many times the set of lines is repeated, at different depths (1…8). */
  lines: number;
  /** Line effects: how much the lines bend and wave (−1 … 1; 0 = straight). */
  bend: number;
}

/** Where a placed effect's centre is until it is moved (share of the width / height). */
export function placeDefault(kind: string): { x: number; y: number } {
  if (kind === 'fur') return { x: 0.8, y: 0.15 };
  if (kind === 'sun' || kind === 'halo') return { x: 0.72, y: 0.28 };
  if (kind === 'crossglow') return { x: 0.5, y: 0.42 };
  if (kind.startsWith('cross') || kind === 'raycurtain') return { x: 0.5, y: 0.45 };
  if (kind === 'bethlehem') return { x: 0.5, y: 0.3 };
  if (kind === 'planet') return { x: 0.6, y: 0.42 };
  return { x: 0.5, y: 0.5 };
}

/** How sharp a kind is until it is tuned (marble's veins; the planet's ring: 0 = none; crisp ribs). */
export function sharpDefault(kind: string): number {
  if (kind === 'marble') return 0.45;
  if (kind === 'planet') return 0.7;
  if (kind === 'fluted') return 0.6;
  return 0;
}

/** How many depths of lines a line effect has until it is tuned. */
export function linesDefault(kind: string): number {
  return kind === 'streaks' || kind === 'lightfall' ? 3 : 2;
}
/** How much a line effect's lines wave until it is tuned (a little: they should flow, not stand stiff). */
export function bendDefault(kind: string): number {
  if (kind === 'ribbons') return 0.4;
  if (kind === 'streaks' || kind === 'risers') return 0.25;
  if (kind === 'lightfall') return 0.15;
  return 0;
}

/** A tune turned into shader settings (with the defaults each kind is designed at). */
export function shaderParams(kind: ShaderKind, tune?: MotionTune | null): ShaderParams {
  return {
    kind,
    colors: tune?.colors?.length ? tune.colors : tune?.color ? [tune.color] : [],
    speed: tune?.speed ?? 1,
    size: tune?.size ?? 1,
    angle: tune?.angle ?? 0,
    strength: tune?.strength ?? 1,
    // «More particles» (particle fields only) multiplies the density; loops stay bounded.
    density: (tune?.density ?? 1) * (tune?.count ?? 1),
    weight: tune?.weight ?? 1,
    sharp: tune?.sharp ?? sharpDefault(kind),
    chaos: tune?.chaos ?? (kind === 'liquid' ? 0.45 : kind === 'marble' ? 0.35 : 0.3),
    seed: tune?.seed ?? 0,
    mode: 0,
    paint: 0,
    glow: tune?.glow ?? 0,
    x: tune?.x ?? placeDefault(kind).x,
    y: tune?.y ?? placeDefault(kind).y,
    drift: tune?.drift ?? false,
    bg: tune?.bg ?? null,
    lines: tune?.lines ?? linesDefault(kind),
    bend: tune?.bend ?? bendDefault(kind),
  };
}

// ---------- The shaders ----------

const VERTEX = `
attribute vec2 a;
varying vec2 v_uv;
void main() { v_uv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }`;

/** Shared by every kind: noise, fractal noise and a palette of up to four colours. */
const COMMON = `
precision highp float;
#ifdef GL_OES_standard_derivatives
/** How much x changes from one picture pixel to the next: edges a pixel or two soft, never stairs. */
#define AA(x) fwidth(x)
#define AA2(v) fwidth(v)
#else
#define AA(x) (1.5 / u_res.y)
#define AA2(v) vec2(1.5 / u_res.y)
#endif
varying vec2 v_uv;
uniform vec2 u_res;
uniform float u_t;
uniform vec3 u_c[4];
uniform float u_n;
uniform float u_strength, u_density, u_weight, u_sharp, u_chaos, u_seed, u_angle, u_size;
uniform float u_mode, u_paint;
uniform float u_glow;
uniform vec2 u_pos;
uniform vec4 u_bg;
uniform float u_lines, u_bend;
/** A recording's loop in the painter's own time (seconds × speed); 0 = live. */
uniform float u_loop;
/**
 * Cycles a second for a repeating motion: live as asked, recorded rounded to a whole
 * number per loop so the last frame runs into the first (at least one per loop).
 */
float loopHz(float hz) {
  if (u_loop <= 0.0) return hz;
  return sign(hz) * max(1.0, floor(abs(hz) * u_loop + 0.5)) / u_loop;
}
/** Radians a second, the same way (whole turns per loop when recorded). */
float loopW(float w) { return 6.2832 * loopHz(w / 6.2832); }
/**
 * How far a texture has drifted at v a second. Live it drifts on for ever; recorded it
 * runs round a circle at the same speed and is back at its start when the loop ends.
 */
vec2 drift(vec2 v) {
  if (u_loop <= 0.0) return v * u_t;
  float sp = length(v);
  if (sp <= 0.0) return vec2(0.0);
  vec2 d = v / sp;
  float a = 6.2832 * u_t / u_loop;
  float r = sp * u_loop / 6.2832;
  return r * (d * sin(a) + vec2(-d.y, d.x) * (1.0 - cos(a)));
}

/** The placed centre (sun, halo, swirl) in the same space as place(), unturned. */
vec2 centre(vec2 at) {
  return (at - 0.5) * vec2(u_res.x / u_res.y, 1.0);
}

vec3 hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = r * p * 2.03 + 11.7; a *= 0.5; }
  return v;
}
/** Fewer octaves: big smooth shapes (liquids, folds) without fine grit. */
float fbm3(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) { v += a * noise(p); p = r * p * 2.03 + 11.7; a *= 0.5; }
  return v / 0.875;
}
/** Colour at x along the palette; cyclic: the last colour runs back into the first. */
vec3 palette(float x, bool cyclic) {
  float n = max(u_n, 1.0);
  float span = cyclic ? n : n - 1.0;
  if (span < 0.5) return u_c[0];
  x = cyclic ? fract(x) : clamp(x, 0.0, 1.0);
  float f = x * span;
  float i = floor(f);
  float k = f - i;
  vec3 a = u_c[0], b = u_c[0];
  for (int j = 0; j < 4; j++) {
    float fj = float(j);
    if (fj == i) a = u_c[j];
    if (fj == mod(i + 1.0, n)) b = u_c[j];
  }
  return mix(a, b, k);
}
/** The point in the box, centred, aspect kept, turned by the effect's angle. */
vec2 place() {
  vec2 p = (v_uv - 0.5) * vec2(u_res.x / u_res.y, 1.0);
  float c = cos(u_angle), s = sin(u_angle);
  return mat2(c, -s, s, c) * p;
}
vec2 seedShift() { return hash3(vec3(u_seed, u_seed * 0.37, 1.0)).xy * 100.0; }
float hash1(float n) { return fract(sin(n * 91.345 + u_seed * 7.13) * 47453.5453); }
/** The point in the box without the turn (for things placed by x / y). */
vec2 plane() { return (v_uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); }
/** The picture laid over the chosen colour of space (solid), or left see-through when none is chosen. */
vec4 overSpace(vec4 c) {
  return u_bg.a > 0.5 ? vec4(c.rgb + u_bg.rgb * (1.0 - c.a), 1.0) : c;
}
/** A step from 0 to 1 at edge e, smoothed over about a pixel and a half (no stairs). */
float aaStep(float e, float x) {
  float a = AA(x) * 0.9 + 1e-5;
  return smoothstep(e - a, e + a, x);
}
/** A soft line of half-width w round distance d, plus its neon halo. */
vec2 lineGlow(float d, float w) {
  float soft = max(mix(0.6, 0.12, u_sharp) * w + 0.002, AA(d) * 1.5);
  float core = 1.0 - smoothstep(w, w + soft, d);
  float halo = exp(-d / (w * 6.0 + 0.01)) * u_glow;
  return vec2(core, halo);
}
`;

/**
 * Shared by the fields of specks (dust, snow, stars, candle lights): one layer is a grid
 * with one soft disc somewhere in each cell — no loop over particles, so a thousand cost
 * the same as ten. A disc never reaches its cell's edge, where it would be cut off.
 */
const MOTES = `
/** x = how bright the disc is here, y = a random number of its own, z = distance from its middle (1 = its edge). */
vec3 mote(vec2 q, float r, float soft, float keep, float salt, float wob) {
  vec2 id = floor(q);
  vec2 f = fract(q) - 0.5;
  vec3 h = hash3(vec3(id + 17.0, salt * 7.31 + u_seed + 1.0));
  float sa = max(soft, AA(q.x) * 1.2);
  float reach = max(0.5 - r - sa - wob, 0.0);
  vec2 o = (h.xy - 0.5) * 2.0 * reach
    + wob * vec2(sin(u_t * 0.6 + h.z * 40.0), cos(u_t * 0.45 + h.x * 31.0));
  float d = length(f - o);
  float k = (1.0 - smoothstep(max(r - sa, 0.0), r + sa, d)) * step(h.z, keep);
  return vec3(k, fract(h.z * 57.3 + h.x * 13.7), d / max(r, 1e-4));
}
`;

/**
 * Shared by the light streaks and falling light: one depth of soft strands. Several depths
 * are laid over each other (the "multiply lines" knob) — the near ones wide, soft and
 * faint, the middle ones crisp and bright, the far ones thin and dim — so the picture has
 * depth instead of one flat row of bars.
 */
const STRANDS = `
/** q.x runs along the strands, q.y across them. Its light (colour, cover). */
vec4 strands(vec2 q, float fi, float rows, float bothWays) {
  float z = u_lines > 1.5 ? fi / (u_lines - 1.0) : 0.5;
  float focus = 1.0 - abs(z - 0.5) * 2.0;
  // Bend: every depth waves in its own slow rhythm; chaos adds an uneven wander.
  float wav = u_bend * (0.16 * sin(q.x * 1.7 + u_t * 0.13 + fi * 1.9) + 0.06 * sin(q.x * 3.9 - u_t * 0.09 + fi * 4.1))
    + u_chaos * 0.12 * (noise(vec2(q.x * 1.4 + fi * 5.0, q.y * 1.1 + u_t * 0.04)) - 0.5);
  float g = (q.y + wav) * rows * mix(0.6, 1.5, z) + fi * 3.71;
  float row = floor(g) + fi * 101.0;
  float d = abs(fract(g) - 0.5);
  float h = hash1(row);
  float speed = (0.25 + h * 0.9 + u_chaos * hash1(row + 3.1) * 1.2) * mix(1.3, 0.6, z);
  float dir = bothWays > 0.5 && hash1(row + 9.7) < 0.5 - u_chaos * 0.5 ? -1.0 : 1.0;
  float len = 0.7 + hash1(row + 1.7) * 1.8;
  float s = q.x / len + u_t * speed * 0.3 * dir + hash1(row + 4.4) * 10.0;
  float duty = 0.3 + hash1(row + 7.3) * 0.5;
  float f = fract(s);
  // 0 at the head, 1 at the end of the tail: the head is feathered, the tail dies away,
  // so a strand has no cut-off ends.
  float u = dir > 0.0 ? f / duty : 1.0 - f / duty;
  float b = f < duty ? smoothstep(0.0, 0.14, u) * pow(1.0 - u, 1.5) * 1.4 : 0.0;
  b *= 0.8 + 0.2 * sin(q.x * 7.0 + h * 30.0);
  float px = AA(g) + 1e-4;
  // Thinner toward its ends (a tapered stroke), never thinner than the pixels can show.
  float w = clamp((0.045 + 0.085 * u_weight) * mix(1.9, 0.55, z) * (0.3 + 0.7 * b), px * 0.6, 0.3);
  float soft = max(w * mix(0.9, 0.25, u_sharp) * mix(1.8, 1.0, smoothstep(0.0, 0.5, z)), px * 1.3);
  float core = 1.0 - smoothstep(max(w - soft, 0.0) * 0.5, w + soft, d);
  float halo = exp(-d / (w * 5.0 + 0.01)) * u_glow * 0.8;
  // Nothing of a strand reaches its neighbour's lane (it would be cut off there).
  // More depths: each a little fainter, so the whole stays as bright as it was.
  float k = (core + halo) * (1.0 - smoothstep(0.3, 0.5, d)) * b * mix(0.4, 1.0, focus)
    * min(1.3, 2.1 * inversesqrt(u_lines));
  return vec4(palette(hash1(row + 2.2), true) * k * (1.0 + halo * 0.5), k);
}
`;

/**
 * The crosses (backlit, neon, glass, of light) and the ray curtain share these: the cross's
 * distance field (negative inside, in units of the cross's height) and a curtain of fine
 * vertical threads of light, each thread its own brightness and shimmer.
 */
const CROSS = `
float boxDist(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float crossDist(vec2 q) {
  float th = 0.034;
  return min(boxDist(q - vec2(0.0, -0.03), vec2(th, 0.31)), boxDist(q - vec2(0.0, 0.1), vec2(0.18, th)));
}
float curtain(vec2 p, float n, float salt) {
  float g = p.x * n;
  float cl = floor(g);
  float h = hash1(cl * 1.31 + salt);
  float w = 0.06 + 0.16 * hash1(cl + salt + 3.1);
  float px = AA(g) + 1e-4;
  float core = 1.0 - smoothstep(w, w + max(px * 1.2, 0.05), abs(fract(g) - 0.5));
  // Threads finer than the pixels melt into their average light instead of shimmering.
  core = mix(core, 2.0 * w + 0.05, smoothstep(0.35, 0.9, px));
  float flick = 0.45 + 0.55 * noise(vec2(cl * 0.7 + salt, p.y * (1.2 + 2.0 * h) - u_t * (0.25 + 0.6 * h)));
  return core * (0.3 + 0.7 * h) * flick;
}
`;

/**
 * Gold dust (cloud, burst, rising wave): six depths of glitter specks (MOTES), the middle
 * ones sharp and twinkling, the near and far ones soft discs of bokeh; where the specks
 * gather is a field read at each speck's own cell (so no disc is ever cut in half), with
 * warm smoke behind. Colours: dark amber, gold, white gold, the smoke.
 */
const GOLD = `
vec4 goldField(float mode) {
  vec2 p = place() / u_size;
  vec2 c = centre(u_pos);
  float t = u_t;
  vec3 col = vec3(0.0);
  float a = 0.0;
  float keep0 = clamp(0.25 + 0.55 * u_density, 0.05, 1.0);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float sc = 2.2 * pow(1.55, fi);
    float blur = abs(fi - 2.5) / 2.5;
    vec2 off = vec2(t * 0.04, mode > 1.5 ? -t * 0.3 : t * 0.025) + fi * 13.7
      + u_chaos * 0.6 * vec2(sin(t * 0.13 + fi * 2.1), cos(t * 0.11 + fi));
    vec2 q = p * sc + off;
    // Where the specks gather, read at this speck's own cell.
    vec2 pc = (floor(q) + 0.5 - off) / sc;
    float f;
    if (mode < 0.5) f = smoothstep(0.32, 0.78, fbm3(pc * 1.3 + vec2(t * 0.03, 0.0) + seedShift()));
    else if (mode < 1.5) f = exp(-length(pc - c) * 2.3) * (0.6 + 0.8 * fbm3(pc * 3.0 + seedShift()));
    else {
      float band = pc.y - (0.2 * sin(pc.x * 2.2 + t * 0.35) - 0.06);
      f = exp(-band * band * 20.0) * (0.55 + 0.7 * fbm3(pc * 2.0 + vec2(t * 0.05, 0.0)));
    }
    float r = mix(0.04, 0.2, blur * blur) * min(u_weight, 1.6);
    vec3 m = mote(q, r, mix(0.03, 0.12, blur), keep0 * clamp(f * 1.4, 0.0, 1.0), fi + 20.0, 0.05);
    float tw = pow(0.5 + 0.5 * sin(t * (1.5 + 4.0 * m.y) + m.y * 60.0), 6.0);
    float twk = mix(1.0, 0.35 + 1.7 * tw, 1.0 - blur);
    float k = m.x * twk * mix(1.4, 0.35, blur) * (0.4 + 0.6 * m.y);
    float g = m.y * m.y;
    vec3 tone = mix(mix(u_c[0], u_c[1], smoothstep(0.0, 0.55, g)), u_c[2], smoothstep(0.55, 1.0, g));
    col += mix(tone, vec3(1.0), 0.3 * (1.0 - blur) * tw) * k;
    a = max(a, k);
  }
  // Smoke behind, heavier where the gold gathers.
  float s = fbm3(p * 1.4 + vec2(t * 0.015, -t * 0.01) + seedShift() + 5.0);
  float where = mode < 0.5 ? 1.0 : mode < 1.5 ? exp(-length(p - c) * 1.6)
    : exp(-pow(p.y - (0.2 * sin(p.x * 2.2 + t * 0.35) - 0.06), 2.0) * 8.0);
  float smoke = s * s * 0.4 * (0.25 + 0.75 * u_glow) * where;
  col += u_c[3] * smoke;
  a = max(a, smoke);
  if (mode > 0.5 && mode < 1.5) {
    float core = exp(-length(p - c) * 7.0) * (0.85 + 0.15 * sin(t * 0.8)) * (0.4 + 0.6 * u_glow);
    col += u_c[2] * core;
    a = max(a, core);
  }
  return vec4(min(col, vec3(1.0)) * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}
`;

/** Wisps: thin curls of smoke, lit from within (fire colours, or ice). */
const WISPS = `
void main() {
  vec2 p = place() / u_size;
  vec2 s = seedShift();
  // The smoke curls: the place it is read from is pushed round by two layers of noise,
  // all of it rising slowly.
  vec2 q = vec2(fbm3(p * 1.1 + s + drift(vec2(0.0, -0.09))), fbm3(p * 1.1 + s + vec2(5.2, 1.3) + drift(vec2(0.0, -0.09))));
  vec2 r = vec2(
    fbm3(p * 1.5 + 2.4 * q + vec2(1.7, 9.2) + drift(vec2(0.045, -0.09))),
    fbm3(p * 1.5 + 2.4 * q + vec2(8.3, 2.8) + drift(vec2(-0.036, -0.072)))
  );
  float n = fbm3(p * 0.8 + (1.4 + u_chaos * 2.2) * r + drift(vec2(0.0, -0.126)) + s);
  // Filaments: where the smoke's value crosses a few evenly spaced levels — finest where
  // the smoke is stretched, softer where it spreads out, as real wisps do.
  float g = n * (2.0 + 4.0 * u_density);
  float d = 0.5 - abs(fract(g) - 0.5);
  float line = exp(-d / ((0.012 + 0.035 * u_weight) * mix(1.4, 0.6, u_sharp)));
  float halo = exp(-d / (0.12 + 0.2 * u_glow));
  // Only some of the space holds smoke at a time, and each thread fades in and out along its length.
  float cloud = smoothstep(0.32, 0.75, fbm3(p * 0.6 + r * 0.9 + s + vec2(3.0, 0.0) + drift(vec2(0.0, -0.063))));
  float along = smoothstep(0.25, 0.75, fbm3(p * 2.2 + q * 1.5 + s + 9.0 + drift(vec2(0.0, -0.09))));
  float k = cloud * (0.35 + 0.65 * along);
  float heat = clamp(0.25 + 0.75 * along * cloud + 0.25 * line, 0.0, 1.0);
  vec3 col = u_c[0] * 0.015;
  col += palette(heat, false) * (line * 1.8 + halo * (0.15 + 0.35 * u_glow)) * k;
  col += palette(0.2, false) * cloud * 0.08;
  col += vec3(1.0) * pow(line, 3.0) * k * heat * 0.3;
  col = 1.0 - exp(-col * 1.4);
  gl_FragColor = vec4(col * u_strength, u_strength);
}`;

const FRAGMENTS: Record<ShaderKind, string> = {
  // Liquid gradient: colours poured into each other and slowly stirred (a domain-warped
  // field — the field is bent by itself, more so with more chaos), with a soft gloss.
  liquid: `
void main() {
  vec2 p = place() * (1.1 / u_size) + seedShift();
  float t = u_t * 0.09;
  float warp = 0.9 + u_chaos * 3.2;
  vec2 q = vec2(fbm3(p + vec2(0.0, t)), fbm3(p + vec2(5.2, 1.3) - t * 0.8));
  vec2 r = vec2(fbm3(p + warp * q + vec2(1.7, 9.2) + t * 0.6),
                fbm3(p + warp * q + vec2(8.3, 2.8) - t * 0.5));
  float f = fbm3(p + warp * r);
  float x = (f * 1.3 + q.x * 0.5) * (0.5 + u_density * 0.5) + t * 0.25;
  // Clear: the colours meet in sharper waves instead of melting.
  float b = fract(x);
  float edge = mix(0.5, 0.03, u_sharp);
  float stepped = floor(x) + smoothstep(0.5 - edge, 0.5 + edge, b);
  vec3 col = palette(mix(x, stepped, u_sharp * 0.9), true);
  // Gloss: light caught on the rims of the pours, and a little shade in their folds.
  float rim = sin(f * 10.0 + length(r) * 4.0);
  col += pow(max(0.0, rim), 12.0) * 0.22 * u_weight;
  col *= 0.9 + 0.1 * smoothstep(-1.0, 1.0, rim);
  float a = u_strength;
  gl_FragColor = vec4(col * a, a);
}`,
  // Marble: cloudy stone with veins running through it, flowing very slowly.
  marble: `
void main() {
  vec2 p = place() * (2.2 / u_size) + seedShift();
  float t = u_t * 0.03;
  float turb = 1.0 + u_chaos * 5.0;
  float n = fbm(p * 0.9 + vec2(t, -t * 0.6));
  float w = fbm(p * 1.8 + n * turb + vec2(-t, t * 0.4));
  float v = abs(sin((p.x * 0.9 + p.y * 0.35) * (2.0 + u_density * 3.0) + w * (4.0 + u_chaos * 8.0)));
  float width = 0.012 + 0.05 * u_weight;
  float soft = mix(0.35, 0.02, u_sharp);
  float vein = 1.0 - smoothstep(width, width + soft, v);
  // Thin second veins in the accent colour.
  float v2 = abs(sin((p.y * 1.3 - p.x * 0.5) * (3.0 + u_density * 4.0) + w * 9.0 + n * 3.0));
  float vein2 = (1.0 - smoothstep(width * 0.35, width * 0.35 + soft * 0.6, v2)) * smoothstep(0.45, 0.7, n);
  vec3 base = mix(u_c[0], u_c[1], smoothstep(0.25, 0.8, w));
  vec3 col = mix(base, u_c[2], vein * 0.9);
  col = mix(col, u_c[3], vein2 * 0.85);
  // A faint polish moving over the stone.
  col += 0.06 * pow(max(0.0, sin((p.x + p.y) * 1.4 + t * 6.0)), 12.0);
  float a = u_strength;
  gl_FragColor = vec4(col * a, a);
}`,
  // Silk: satin folds swaying; more chaos = folds that twist unpredictably. Without own
  // colours it is a sheen of light over the block (as before); with them, a whole cloth.
  silk: `
void main() {
  vec2 p = place() * (1.4 / u_size);
  float t = u_t * 0.16;
  vec2 s = seedShift();
  float c = cos(0.35), sn = sin(0.35);
  p = mat2(c, -sn, sn, c) * p;
  vec2 w = vec2(fbm3(p * 0.9 + s + vec2(t, 0.0)), fbm3(p * 0.9 + s + vec2(3.1, -t))) - 0.5;
  w *= 0.8 + u_chaos * 4.0;
  float freq = 2.5 + u_density * 3.5;
  float fold = sin(p.x * freq + w.x * 4.0 + sin(p.y * 1.7 + t) * (0.6 + u_chaos));
  fold = fold * 0.5 + 0.5;
  float sheen = pow(fold, mix(2.0, 14.0, u_sharp));
  float shade = smoothstep(0.0, 1.0, fold);
  if (u_paint > 0.5) {
    vec3 col = palette(shade * 0.85 + w.y * 0.25 + 0.1, false);
    col = col * (0.55 + 0.55 * shade) + sheen * 0.4 * u_weight;
    gl_FragColor = vec4(col * u_strength, u_strength);
  } else {
    vec3 col = mix(vec3(1.0), u_c[0], 0.35);
    float a = clamp(sheen * 0.42 * u_weight + shade * 0.08, 0.0, 1.0) * u_strength;
    gl_FragColor = vec4(col * a, a);
  }
}`,
  // Colour flow: a slowly turning wheel of the colours, soft (as the old blurred CSS one).
  mesh: `
vec3 wheel(vec2 p, float t) {
  float wob = (fbm3(p * 1.5 + seedShift() + t) - 0.5) * (0.2 + u_chaos * 1.2);
  float a = atan(p.y, p.x) / 6.2831853 + t + wob;
  float x = a * (0.5 + u_density * 0.5);
  float edge = mix(0.5, 0.05, u_sharp);
  float stepped = floor(x * 3.0) / 3.0 + smoothstep(0.5 - edge, 0.5 + edge, fract(x * 3.0)) / 3.0;
  return palette(mix(x, stepped, u_sharp * 0.7), true);
}
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.07;
  // Two wheels a little apart, averaged: no hard point where the colours meet in the middle.
  vec2 o = vec2(cos(t * 3.0), sin(t * 2.0)) * 0.12;
  vec3 col = 0.5 * (wheel(p + o, t) + wheel(p - o, t + 0.13));
  float al = 0.55 * u_strength;
  gl_FragColor = vec4(col * al, al);
}`,
  // Fiery glow (it replaces the old flames): burning clouds lit from inside — a domain-warped
  // field with bright ridged filaments. Dark parts stay see-through.
  flames: `
void main() {
  vec2 p = place() * (1.5 / u_size) + seedShift();
  float t = u_t * 0.12;
  vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3) - t));
  float f = fbm(p * 1.4 + (1.4 + u_chaos * 3.0) * q + vec2(t * 0.4, -t * 0.7));
  float ridge = 1.0 - abs(2.0 * fbm(p * 2.6 + q * 2.0 - vec2(0.0, t * 1.3)) - 1.0);
  ridge = pow(ridge, mix(2.0, 9.0, u_sharp));
  float heat = smoothstep(0.42 - u_density * 0.08, 0.86, f) + ridge * 0.45 * f;
  heat = clamp(heat * (0.7 + 0.45 * u_weight), 0.0, 1.0);
  vec3 col = palette(heat, false);
  float a = clamp(heat * 1.25, 0.0, 1.0) * u_strength;
  gl_FragColor = vec4(col * a, a);
}`,
  // Topography: contour lines of a slowly shifting landscape; with glow, neon.
  topo: `
void main() {
  vec2 p = place() * (1.6 / u_size) + seedShift();
  float t = u_t * 0.035;
  float h = fbm3(p * 0.8 + vec2(t, -t * 0.7)) + (0.15 + 0.5 * u_chaos) * fbm3(p * 2.1 - vec2(t * 1.3, 0.0));
  float levels = 5.0 + u_density * 9.0;
  float lv = h * levels;
  float d = abs(fract(lv) - 0.5);
  vec2 lg = lineGlow(0.5 - d, 0.025 + 0.05 * u_weight);
  vec3 col = palette(floor(lv) / levels * 1.7 + v_uv.x * 0.25, true);
  float a = clamp(lg.x + lg.y * 0.8, 0.0, 1.0) * u_strength;
  col = col * (1.0 + lg.y * 0.6) + lg.x * u_glow * 0.35;
  gl_FragColor = vec4(col * a, a);
}`,
  // Brush strokes: fine strands swirling round a centre, like a painted fur background.
  fur: `
float strandsAt(float flow, float r, float k) {
  float strands = fbm(vec2(flow * k, r * (70.0 + u_density * 50.0)) + seedShift());
  float fine = noise(vec2(flow * k * 2.0, r * 260.0));
  return strands * 0.85 + fine * 0.15;
}
void main() {
  vec2 p = (plane() - centre(u_pos)) / u_size;
  float r = length(p) + 0.0001;
  float a = atan(p.y, p.x);
  float t = u_t * 0.05;
  float wob = (fbm3(p * 1.5 + seedShift()) - 0.5) * (0.4 + u_chaos * 2.0);
  float rest = r * (1.6 + u_chaos * 2.5) + wob - t;
  float k = 2.0 + u_density * 2.5;
  // The angle jumps where it goes round: the strands there are blended with the other
  // side's, so no seam shows.
  float s2 = mix(
    strandsAt(a + rest, r, k),
    strandsAt(a - sign(a) * 6.2831853 + rest, r, k),
    0.5 * smoothstep(2.2, 3.1416, abs(a))
  );
  vec3 col = palette(clamp(v_uv.x * 0.45 + (1.0 - v_uv.y) * 0.55 + (s2 - 0.5) * 0.3, 0.0, 1.0), false);
  col *= 0.78 + 0.5 * pow(s2, mix(1.0, 2.2, u_sharp));
  col += pow(s2, 6.0) * 0.35 * u_weight;
  gl_FragColor = vec4(col * u_strength, u_strength);
}`,
  // A wall of motion lines: soft tapered streaks of light gliding by at several depths.
  streaks:
    STRANDS +
    `
void main() {
  vec2 p = place() / u_size;
  float rows = 8.0 + 14.0 * u_density;
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi >= u_lines) break;
    vec4 s = strands(p, fi, rows, 1.0);
    col += s.rgb;
    a = max(a, s.a);
  }
  // Many lines over each other roll off softly toward white instead of burning out.
  col = 1.0 - exp(-col * 1.25);
  gl_FragColor = vec4(col * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Ribbon waves: silk ribbons flowing over each other, turning as they go, soft at the edges.
  ribbons: `
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.25;
  float n = min(40.0, (4.0 + floor(u_density * 5.0)) * u_lines);
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 40; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float h = hash1(fi);
    // How far away this ribbon is: far ones are narrow and dim, near ones wide and soft.
    float z = hash1(fi + 5.0);
    float ph = fi * 1.7;
    float y = ((fi + 0.5) / n - 0.5) * 1.05 + (h - 0.5) * 0.08
      + 0.09 * sin(p.x * (1.6 + h * 1.8) + t * (0.6 + hash1(fi + 1.0)) + ph)
      + u_bend * (0.24 * sin(p.x * 0.9 + t * 0.5 + ph * 0.35) + 0.07 * sin(p.x * 3.1 - t * 0.8 + ph))
      + u_chaos * 0.24 * (noise(vec2(p.x * 1.3 + t * 0.3, fi * 3.1)) - 0.5);
    float dy = p.y - y;
    // Silk turning as it flows: broad where it faces us, a thin bright edge where it is side-on.
    float face = 0.5 + 0.5 * sin(p.x * (1.1 + h) + t * (0.5 + 0.4 * h) + ph * 2.0);
    float w = (0.01 + 0.026 * u_weight) * mix(1.7, 0.45, z) * (0.1 + 0.9 * face);
    float soft = max(w * mix(0.9, 0.3, u_sharp), AA(dy) * 1.5);
    float band = 1.0 - smoothstep(max(w - soft, 0.0), w + soft, abs(dy));
    float sheen = 0.4 + 0.6 * smoothstep(-w, w, dy);
    float halo = exp(-abs(dy) / (w * 3.0 + 0.01)) * u_glow * 0.6;
    float k = (band * sheen * (1.1 - 0.5 * face) + halo) * mix(1.0, 0.4, z) * min(1.0, 3.6 * inversesqrt(n));
    col += palette(fi / n + h * 0.15, true) * k;
    a = max(a, k);
  }
  // Many lines over each other roll off softly toward white instead of burning out.
  col = 1.0 - exp(-col * 1.25);
  gl_FragColor = vec4(col * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Plasma: the classic flowing colour field.
  plasma: `
void main() {
  vec2 p = place() * (3.0 / u_size);
  float t = u_t * 0.35;
  float v = sin(p.x + t) + sin(p.y * 1.3 - t * 0.8) + sin((p.x + p.y) * 0.8 + t * 0.6)
    + sin(length(p + vec2(sin(t * 0.3), cos(t * 0.4)) * 2.0) * 1.6);
  v += u_chaos * 3.0 * (fbm3(p * 0.6 + seedShift() + t * 0.1) - 0.5);
  float x = v * 0.2 * (0.6 + u_density * 0.6);
  float edge = mix(0.5, 0.04, u_sharp);
  float st = floor(x * 4.0) / 4.0 + smoothstep(0.5 - edge, 0.5 + edge, fract(x * 4.0)) / 4.0;
  vec3 col = palette(mix(x, st, u_sharp), true);
  gl_FragColor = vec4(col * u_strength, u_strength);
}`,
  // Kaleidoscope: a slowly turning pattern folded into mirrored slices.
  kaleido: `
void main() {
  vec2 p = place() / u_size;
  float r = length(p);
  float seg = 6.2831853 / (6.0 + floor(u_density * 4.0) * 2.0);
  float a = mod(atan(p.y, p.x) + u_t * 0.05, seg);
  a = abs(a - seg * 0.5);
  vec2 q = vec2(cos(a), sin(a)) * r * 2.5 + seedShift();
  float f = fbm3(q + vec2(u_t * 0.08, -u_t * 0.05)) + u_chaos * 0.6 * fbm3(q * 2.3);
  float x = f * 1.6 + r * 0.35 - u_t * 0.03;
  float edge = mix(0.5, 0.04, u_sharp);
  float st = floor(x * 3.0) / 3.0 + smoothstep(0.5 - edge, 0.5 + edge, fract(x * 3.0)) / 3.0;
  vec3 col = palette(mix(x, st, u_sharp), true);
  gl_FragColor = vec4(col * u_strength, u_strength);
}`,
  // Cells: drifting points with glowing borders between them.
  cells: `
void main() {
  vec2 p = place() * (2.5 + u_density * 3.0) / u_size;
  vec2 g = floor(p), f = fract(p);
  float d1 = 9.0, d2 = 9.0;
  float id = 0.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 c = vec2(float(i), float(j));
      vec3 h = hash3(vec3(g + c, u_seed));
      vec2 o = 0.5 + 0.45 * sin(u_t * (0.25 + u_chaos * 0.8) + 6.2831 * h.xy);
      float d = length(c + o - f);
      if (d < d1) { d2 = d1; d1 = d; id = h.z; }
      else if (d < d2) d2 = d;
    }
  vec2 lg = lineGlow(d2 - d1, 0.03);
  vec3 col = palette(id, true);
  float a = clamp(lg.x + lg.y * 0.8 + 0.12, 0.0, 1.0) * u_strength;
  col = mix(col * 0.35, col * (1.0 + lg.y * 0.5), clamp(lg.x + lg.y, 0.0, 1.0));
  gl_FragColor = vec4(col * a, a);
}`,
  // Hologram: an iridescent foil shifting its colours.
  holo: `
void main() {
  vec2 p = place() / u_size;
  float v = p.x * 0.8 + p.y * 0.4 + 0.35 * fbm3(p * 2.0 + seedShift() + u_t * 0.06)
    + sin(length(p) * 7.0 - u_t * 0.6) * (0.04 + 0.12 * u_chaos);
  v *= 0.8 + u_density * 0.8;
  vec3 col = u_paint > 0.5 ? palette(v, true) : 0.62 + 0.38 * cos(6.2831 * (v + vec3(0.0, 0.33, 0.67)));
  float sheen = pow(max(0.0, sin(v * 9.0 + u_t * 0.8)), mix(4.0, 30.0, u_sharp));
  col += sheen * 0.25;
  float a = 0.85 * u_strength;
  gl_FragColor = vec4(col * a, a);
}`,
  // The sun: a bright disc, a wide glow and turning rays; with glow, lens flares toward
  // the middle. Placed anywhere (x / y), it can drift slowly.
  sun: `
void main() {
  vec2 c = centre(u_pos);
  if (u_mode > 0.5) c += 0.05 * vec2(sin(u_t * 0.11), cos(u_t * 0.083));
  vec2 p = plane() - c;
  float d = length(p) / u_size;
  float R = 0.045 + 0.05 * u_weight;
  float disc = 1.0 - smoothstep(R * 0.85, R, d);
  float glow = exp(-d / (R * 3.2)) * 0.9 + exp(-d / (R * 9.0)) * 0.35;
  float rays = pow(abs(cos(atan(p.y, p.x) * (4.0 + floor(u_density * 6.0)) + u_t * 0.06)), 18.0);
  rays *= exp(-d / (R * 8.0)) * 0.6;
  float flare = 0.0;
  vec2 axis = -c;
  for (int i = 1; i <= 3; i++) {
    float k = float(i) * 0.55;
    float q = length(plane() - (c + axis * k));
    flare += (1.0 - smoothstep(0.02 * float(i), 0.03 * float(i) + 0.01, q)) * 0.18;
  }
  flare *= u_glow;
  vec3 col = u_c[0] * disc + u_c[1] * glow + u_c[2] * rays + u_c[1] * flare;
  float a = clamp(disc + glow + rays + flare, 0.0, 1.0) * u_strength;
  gl_FragColor = vec4(col * u_strength, a);
}`,
  // Sunburst: stripes of light turning round a point, as on a retro poster.
  sunburst: `
void main() {
  vec2 p = plane() - centre(u_pos);
  float n = 8.0 + floor(u_density * 10.0);
  float a = atan(p.y, p.x) + u_t * 0.04;
  float s = sin(a * n);
  float edge = max(mix(0.6, 0.02, u_sharp), AA(s) * 1.2);
  float stripe = smoothstep(-edge, edge, s);
  vec3 col = mix(u_c[0], u_c[1], stripe);
  float fade = 1.0 - smoothstep(0.0, 1.4, length(p));
  float al = u_strength * (0.55 + 0.45 * fade);
  gl_FragColor = vec4(col * al, al);
}`,
  // A halo: a soft spot of light with a faint ring, breathing.
  halo: `
void main() {
  vec2 c = centre(u_pos);
  if (u_mode > 0.5) c += 0.06 * vec2(sin(u_t * 0.13), cos(u_t * 0.09));
  float d = length(plane() - c) / u_size;
  float R = 0.12 + 0.12 * u_weight;
  float breathe = 0.9 + 0.1 * sin(u_t * 0.7);
  float spot = exp(-(d * d) / (R * R * 0.6)) * breathe;
  float ring = exp(-pow((d - R * 1.25) / (0.015 + 0.02 * u_glow), 2.0)) * (0.25 + 0.5 * u_glow);
  vec3 col = u_c[0] * spot + u_c[1] * ring;
  float a = clamp(spot + ring, 0.0, 1.0) * u_strength;
  gl_FragColor = vec4(col * u_strength, a);
}`,
  // Wave lines: many glowing lines riding one big slow wave, bunching and spreading.
  wavelines: `
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.25;
  float n = 5.0 + u_density * 9.0;
  // Big slow waves bend the whole sheet; lines further down are squeezed and spread
  // differently, which gives the sheet its depth.
  float wave = sin(p.x * 2.2 + t + p.y * 2.0);
  float y = p.y + (0.26 + 0.14 * u_chaos) * wave + 0.09 * sin(p.x * 1.1 - t * 0.7 + p.y * 4.0)
    + u_chaos * 0.12 * (fbm3(vec2(p.x * 0.9 + t * 0.2, p.y * 2.0)) - 0.5);
  float g = y * n;
  float d = abs(fract(g) - 0.5);
  vec2 lg = lineGlow(0.5 - d, 0.035 + 0.05 * u_weight);
  float crest = 0.45 + 0.55 * (0.5 + 0.5 * wave);
  vec3 col = palette(clamp(v_uv.x * 0.75 + v_uv.y * 0.3, 0.0, 1.0), false);
  float a = clamp(lg.x * crest + lg.y * 0.7, 0.0, 1.0) * u_strength;
  col *= 1.0 + lg.y * 0.5;
  gl_FragColor = vec4(col * a, a);
}`,
  // Speed tunnel: streaks of light rushing out from a point (place it anywhere).
  tunnel: `
void main() {
  vec2 p = plane() - centre(u_pos);
  float r = length(p) + 0.0001;
  float turn = atan(p.y, p.x) / 6.2831853 + 0.5;
  float n = 50.0 + u_density * 110.0;
  float id = floor(turn * n);
  float h = hash1(id);
  float across = abs(fract(turn * n) - 0.5) * 2.0;
  float thin = 1.0 - smoothstep(0.15 + 0.35 * u_weight * h, 0.45 + 0.4 * u_weight, across);
  float speed = 0.6 + h * 1.4 + u_chaos * hash1(id + 3.0) * 2.0;
  float f = fract(log(r) * 1.4 - u_t * speed * 0.5 + h * 10.0);
  float lenf = 0.3 + 0.5 * hash1(id + 5.0);
  float dash = smoothstep(0.0, 0.04, f) * (1.0 - smoothstep(lenf * 0.7, lenf, f));
  float far = smoothstep(0.02, 0.45, r);
  float k = thin * dash * far * (0.35 + 0.65 * hash1(id + 7.0));
  float core = exp(-r * 5.0) * (0.25 + 0.5 * u_glow);
  vec3 col = palette(1.0 - v_uv.y, false);
  float a = clamp(k * (1.0 + u_glow) + core, 0.0, 1.0) * u_strength;
  gl_FragColor = vec4((col * a + u_c[0] * core * 0.2) * u_strength, a);
}`,
  // Fluid folds: soft ridges of colour, lit from the top left, slowly shifting.
  dunes: `
float ridge(vec2 p, float t) {
  float w = fbm3(p * 0.6 + vec2(t, -t * 0.6) + seedShift()) * (2.5 + u_chaos * 4.0);
  return sin(p.x * (2.0 + u_density * 2.0) + p.y * 3.5 + w);
}
void main() {
  vec2 p = place() * (2.0 / u_size);
  float t = u_t * 0.05;
  float e = 0.012;
  float h = ridge(p, t);
  float hx = (ridge(p + vec2(e, 0.0), t) - h) / e;
  float hy = (ridge(p + vec2(0.0, e), t) - h) / e;
  float bump = 0.35 * (0.5 + u_weight);
  vec3 nrm = normalize(vec3(-hx * bump, -hy * bump, 1.0));
  float light = dot(nrm, normalize(vec3(-0.5, 0.6, 0.75)));
  vec3 col = palette(clamp(v_uv.x * 0.6 + (1.0 - v_uv.y) * 0.4 + h * 0.06, 0.0, 1.0), false);
  col *= 0.5 + 0.65 * light;
  col += pow(max(light, 0.0), 24.0) * (0.3 - 0.2 * u_sharp);
  gl_FragColor = vec4(col * u_strength, u_strength);
}`,
  // Falling light: soft strands of light pouring down at several depths, heads feathered, tails fading.
  lightfall:
    STRANDS +
    `
void main() {
  vec2 p = place() / u_size;
  float rows = 14.0 + 24.0 * u_density;
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi >= u_lines) break;
    // The same strands stood upright: along them is down the picture.
    vec4 s = strands(vec2(p.y, p.x), fi, rows, 0.0);
    col += s.rgb;
    a = max(a, s.a);
  }
  // Many lines over each other roll off softly toward white instead of burning out.
  col = 1.0 - exp(-col * 1.25);
  gl_FragColor = vec4(col * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Rising lines: lines of light sweep in along the floor, bend upward and rise, with
  // pulses of light running up them.
  risers: `
void main() {
  vec2 P0 = plane() / u_size;
  float aspect = u_res.x / u_res.y;
  float n = min(54.0, (8.0 + floor(u_density * 10.0)) * u_lines);
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 54; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float h = hash1(fi);
    // How far away this line is: each depth has its own floor, width and brightness, so
    // the lines never pile into one bright bar.
    float z = hash1(fi + 7.0);
    float y0 = -0.4 + z * 0.14;
    vec2 P = P0;
    // Bend: the rising part sways like a reed, more the higher it is.
    P.x += smoothstep(y0, y0 + 0.4, P.y)
      * (u_bend * 0.07 * sin(P.y * 4.5 + u_t * 0.35 + h * 6.2831853)
        + u_chaos * 0.06 * (noise(vec2(P.y * 3.0 + u_t * 0.1, fi * 1.9)) - 0.5));
    float xi = (h * 2.0 - 1.0) * 0.46 * aspect;
    float s = xi < 0.0 ? -1.0 : 1.0;
    float R = 0.05 + abs(xi) * 0.7 + 0.08 * hash1(fi + 1.0);
    vec2 c = vec2(xi + s * R, y0 + R);
    float d;
    float L;
    float reach = 1.0;
    if (P.y >= c.y) {
      d = abs(P.x - xi);
      L = R * 1.5708 + (P.y - c.y);
    } else if ((P.x - c.x) * s >= 0.0) {
      d = abs(P.y - y0);
      L = -abs(P.x - c.x);
      // Along the floor the line fades in from nothing instead of starting as a bar.
      reach = exp(L * 10.0);
    } else {
      vec2 q = P - c;
      d = abs(length(q) - R);
      L = R * atan(abs(q.x), -q.y);
    }
    float top = 0.5 * hash1(fi + 2.0);
    float fade = 1.0 - smoothstep(top - 0.12, top + 0.34, P.y);
    vec2 lg = lineGlow(d, (0.001 + 0.0022 * u_weight) * mix(1.7, 0.6, z));
    // Light breathing up the line in soft swells (no sudden starts).
    float f = L * (2.0 + u_chaos * 3.0) - u_t * (0.3 + h * 0.5) + h * 9.0;
    float pulse = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(6.2831853 * f), 3.0);
    float k = clamp(lg.x + lg.y * 0.7, 0.0, 1.0) * fade * reach * pulse * mix(1.0, 0.45, z);
    col += palette(hash1(fi + 3.0), true) * k;
    a = max(a, k);
  }
  // Many lines over each other roll off softly toward white instead of burning out.
  col = 1.0 - exp(-col * 1.25);
  gl_FragColor = vec4(col * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Neon grid: a glowing floor racing toward a bright horizon (synthwave).
  synthgrid: `
void main() {
  vec2 p = plane();
  float hz = 0.05;
  vec3 col = vec3(0.0);
  float a = 0.0;
  // Worked out for every pixel (derivatives must not sit inside a branch), used below the horizon.
  float depth = max(hz - p.y, 0.001);
  float z = 1.0 / (depth + 0.02);
  float gx = p.x * z * (0.8 + u_density * 0.6);
  float gz = z * (0.35 + u_density * 0.25) + u_t * 0.5;
  float w = 0.02 + 0.04 * u_weight;
  vec2 g1 = lineGlow(0.5 - abs(fract(gx) - 0.5), w);
  vec2 g2 = lineGlow(0.5 - abs(fract(gz) - 0.5), w);
  // Far lines closer together than a few pixels would shimmer: they fade into the horizon.
  float far = 1.0 - smoothstep(0.2, 0.55, max(AA(gx), AA(gz)));
  if (p.y < hz) {
    float k = (max(g1.x, g2.x) + (g1.y + g2.y) * 0.5) * far;
    a = clamp(k * smoothstep(0.0, 0.2, depth), 0.0, 1.0);
    col = mix(u_c[1], u_c[0], smoothstep(0.0, 0.45, depth)) * a;
  }
  float glow = exp(-abs(p.y - hz) * 16.0) * (0.3 + 0.5 * u_glow);
  col += u_c[2] * glow;
  a = clamp(a + glow, 0.0, 1.0);
  gl_FragColor = vec4(col * u_strength, a * u_strength);
}`,
  // Spiral: arms of colour turning inward, hypnotic.
  spiral: `
void main() {
  vec2 p = place() / u_size;
  float r = length(p) + 0.0001;
  float arms = 2.0 + floor(u_density * 3.0);
  float x = atan(p.y, p.x) / 6.2831853 * arms + log(r) * (1.2 + u_chaos * 2.0) - u_t * 0.15
    + (fbm3(p * 2.0 + seedShift()) - 0.5) * u_chaos;
  // The edge's width from how fast angle and distance change here (the angle itself jumps
  // round the back, which would draw a line).
  float px = length(AA2(p)) / r;
  float edge = max(mix(0.5, 0.04, u_sharp), 2.0 * (arms / 6.2831853 + 1.2 + u_chaos * 2.0) * px);
  float st = floor(x * 2.0) / 2.0 + smoothstep(0.5 - edge, 0.5 + edge, fract(x * 2.0)) / 2.0;
  vec3 col = palette(mix(x, st, u_sharp), true);
  gl_FragColor = vec4(col * u_strength, u_strength);
}`,
  // Gradient stripes: bold diagonal bands sliding along, gently waving.
  stripes: `
void main() {
  vec2 p = place() / u_size;
  float n = 1.0 + u_density * 2.2;
  float wv = sin(p.y * 3.0 + u_t * 0.4) * (0.04 + 0.25 * u_chaos);
  float g = (p.x + p.y * 0.6 + wv) * n - u_t * 0.3;
  float f = fract(g);
  float edge = max(mix(0.2, 0.01, u_sharp), AA(g) * 1.2);
  float band = smoothstep(0.0, edge, f) * (1.0 - smoothstep(0.5, 0.5 + edge, f));
  vec3 base = palette(clamp(v_uv.x * 0.7 + v_uv.y * 0.3, 0.0, 1.0), false);
  vec3 col = mix(base * 0.5, base * (1.0 + 0.12 * u_weight), band);
  col += pow(max(0.0, 1.0 - abs(f - 0.25) * 4.0), 6.0) * 0.15 * u_weight;
  gl_FragColor = vec4(col * u_strength, u_strength);
}`,
  // Aurora: two soft curtains of the colours drifting and slowly changing hue, with faint
  // rays in them. (The CSS one animated a blur filter: repainted in full every frame.)
  aurora: `
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.1;
  float soft = mix(1.0, 0.4, u_sharp);
  float reach = u_res.x / u_res.y * 0.5 + 0.2;
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float y0 = fi < 0.5 ? 0.3 : -0.33;
    float yc = y0 + 0.1 * sin(p.x * 1.7 + t * (1.0 + fi * 0.3) + fi * 2.0) + 0.05 * sin(p.x * 3.1 - t * 0.7);
    float d = (p.y - yc) / (0.2 * soft);
    float band = exp(-d * d);
    float rays = 0.6 + 0.4 * fbm3(vec2(p.x * 7.0 + t * 0.8 + fi * 7.0, p.y * 0.5));
    float ends = smoothstep(-reach, -reach * 0.3, p.x) * (1.0 - smoothstep(reach * 0.3, reach, p.x));
    float k = band * rays * ends * 0.6;
    col += palette(p.x * 0.35 + fi * 0.4 + t * 0.35, true) * k;
    a = max(a, k);
  }
  gl_FragColor = vec4(col * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Goo: drops of the colours drifting and melting into each other where they touch.
  goo: `
void main() {
  vec2 p = plane() / u_size;
  float aspect = u_res.x / u_res.y;
  float t = u_t * 0.35;
  float field = 0.0;
  vec3 col = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec2 c = vec2(
      (hash1(fi) - 0.5) * aspect * 0.8 + 0.18 * sin(t * (0.6 + hash1(fi + 1.0) * 0.6) + fi * 2.1),
      (hash1(fi + 2.0) - 0.5) * 0.8 + 0.2 * cos(t * (0.5 + hash1(fi + 3.0) * 0.6) + fi * 1.3)
    );
    float r = 0.1 + 0.08 * hash1(fi + 4.0);
    float d = length(p - c);
    float w = r * r / (d * d + 0.0004);
    field += w;
    float m = mod(fi, 3.0);
    vec3 cc = m < 0.5 ? u_c[0] : m < 1.5 ? u_c[1] : u_c[2];
    col += cc * w;
    wsum += w;
  }
  float a = smoothstep(0.9, 1.15, field) * 0.55 * u_strength;
  col = col / max(wsum, 0.0001);
  gl_FragColor = vec4(col * a, a);
}`,
  // Nebula: clouds of coloured gas slowly folding, with stars twinkling through them.
  nebula: `
void main() {
  vec2 p = place() * (1.4 / u_size) + seedShift();
  float t = u_t * 0.03;
  vec2 q = vec2(fbm(p + vec2(t, -t * 0.6)), fbm(p + vec2(5.2, 1.3) - t * 0.5));
  float n = fbm(p * (0.8 + u_density * 0.5) + q * (1.2 + u_chaos * 2.5));
  float cloud = smoothstep(mix(0.25, 0.45, u_sharp), 0.85, n);
  vec3 col = palette(n * 1.3 + q.x * 0.5, false) * (0.3 + cloud * 1.2);
  vec2 sp = plane() * 46.0;
  vec2 id = floor(sp);
  vec2 f = fract(sp) - 0.5;
  float h = hash(id + u_seed);
  vec2 off = (vec2(hash(id + 7.3), hash(id + 2.9)) - 0.5) * 0.6;
  float tw = 0.45 + 0.55 * sin(u_t * (0.8 + h * 2.5) + h * 40.0);
  float star = step(0.9, h) * (1.0 - smoothstep(0.0, 0.1 + 0.08 * u_weight, length(f - off))) * tw;
  col += vec3(star);
  float a = clamp(cloud * 0.95 + star, 0.0, 1.0) * u_strength;
  gl_FragColor = overSpace(vec4(min(col, vec3(1.0)) * a, a));
}`,
  // Clouds: soft banks of cloud drifting sideways, lit from above.
  clouds: `
void main() {
  vec2 p = place() * (1.2 / u_size) + seedShift();
  p.x += u_t * 0.04;
  float warp = fbm3(p * 0.7 - u_t * 0.01) * u_chaos * 1.5;
  float n = fbm(p * vec2(1.0, 1.8) * (0.7 + u_density * 0.5) + warp);
  float lo = mix(0.38, 0.48, u_sharp);
  float c = smoothstep(lo, lo + mix(0.4, 0.12, u_sharp), n);
  float shade = fbm3(p * 2.0 + 3.0);
  vec3 col = mix(u_c[1], u_c[0], smoothstep(0.25, 0.75, shade));
  float a = c * 0.9 * u_strength;
  gl_FragColor = vec4(col * a, a);
}`,
  // Water light: the bright net of light that ripples on the bottom of a pool.
  caustics: `
void main() {
  vec2 p = mod(place() * (3.2 * u_density / u_size) + seedShift(), 6.2831853) - 250.0;
  float t = u_t * 0.35 + 23.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x)) * (0.7 + u_chaos);
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  float k = clamp(pow(abs(c), mix(6.0, 12.0, u_sharp)), 0.0, 1.0);
  vec3 col = mix(u_c[0], u_c[1], k) + k * 0.35 * u_weight;
  float a = clamp(0.4 + k, 0.0, 1.0) * u_strength;
  gl_FragColor = vec4(min(col, vec3(1.0)) * a, a);
}`,
  // Ink in water: billows of colour unfolding and rising.
  ink: `
void main() {
  vec2 p = place() * (1.3 / u_size) + seedShift();
  float t = u_t * 0.06;
  vec2 w = vec2(fbm3(p * 1.5 + vec2(0.0, t)), fbm3(p * 1.5 + vec2(4.0, -t)));
  float n = fbm(p * (0.6 + u_density * 0.8) + (w - 0.5) * (2.0 + u_chaos * 4.0) + vec2(0.0, -t * 2.0));
  float a = smoothstep(0.3, mix(0.62, 0.38, u_sharp), n);
  vec3 col = palette(w.x * 1.2 + n * 0.4, false) * (0.75 + 0.5 * w.y);
  a *= 0.92 * u_strength;
  gl_FragColor = vec4(min(col, vec3(1.0)) * a, a);
}`,
  // Lightning: forked bolts flashing down and dying away, the sky lit for a moment.
  lightning: `
void main() {
  vec2 p = plane() / u_size;
  float aspect = u_res.x / u_res.y;
  vec3 col = vec3(0.0);
  float a = 0.0;
  float n = 1.0 + floor(u_density * 1.6);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float ph = u_t * (0.45 + 0.1 * fi) + hash1(fi) * 10.0;
    float cell = floor(ph);
    float f = fract(ph);
    float on = step(0.15, hash1(cell * 1.7 + fi * 13.0));
    float env = on * exp(-f * 3.0) * (0.65 + 0.35 * sin(f * 80.0));
    float cx = (hash1(cell + fi * 3.1) - 0.5) * aspect * 0.8;
    float x = cx + (fbm(vec2(p.y * 3.0, cell * 3.7 + fi * 7.0)) - 0.5) * (0.25 + 0.6 * u_chaos)
      + (noise(vec2(p.y * 16.0, cell)) - 0.5) * 0.035;
    float d = abs(p.x - x);
    vec2 lg = lineGlow(d, 0.002 + 0.003 * u_weight);
    float k = (lg.x + lg.y * 0.8 + 0.004 / (d + 0.012)) * env;
    col += mix(u_c[0], vec3(1.0), lg.x) * k;
    a = max(a, clamp(k, 0.0, 1.0));
    float sky = env * 0.12 * exp(-abs(p.x - cx) * 1.5);
    col += u_c[1] * sky;
    a = max(a, sky);
  }
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Pulse rings: rings of light spreading out from a point, like a signal or a heartbeat.
  pulserings: `
void main() {
  vec2 p = (plane() - centre(u_pos)) / u_size;
  float r = length(p);
  float n = 2.0 + floor(u_density * 3.0);
  float x = r * n - u_t * 0.35;
  float d = abs(fract(x) - 0.5) / n;
  vec2 lg = lineGlow(d, 0.004 + 0.008 * u_weight);
  float fade = exp(-r * 1.1);
  float k = clamp(lg.x + lg.y + 0.012 / (d + 0.02), 0.0, 1.0) * fade;
  vec3 col = palette(fract(floor(x) * 0.21), true);
  gl_FragColor = vec4(col * k * u_strength, k * u_strength);
}`,
  // Honeycomb: a net of six-sided cells, each lighting up and fading in its own time.
  honeycomb: `
vec4 hexCell(vec2 p) {
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  return vec4(g, p - g);
}
void main() {
  vec2 p = place() * (5.0 * (0.5 + u_density * 0.5) / u_size) + seedShift();
  vec4 h = hexCell(p);
  vec2 q = abs(h.xy);
  float d = 0.5 - max(dot(q, vec2(0.5, 0.8660254)), q.x);
  vec2 lg = lineGlow(d, 0.015 + 0.02 * u_weight);
  float ph = hash(floor(h.zw * 10.0 + 0.5) + 1.7);
  float lit = pow(0.5 + 0.5 * sin(u_t * (0.4 + ph * (0.6 + u_chaos)) + ph * 40.0), 4.0);
  float fill = lit * 0.7 * smoothstep(0.0, 0.35, d);
  float line = clamp(lg.x + lg.y, 0.0, 1.0);
  vec3 col = palette(ph, true) * fill + u_c[0] * line * 0.9;
  float a = clamp(fill + line * 0.9, 0.0, 1.0) * u_strength;
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, a);
}`,
  // Dot wave: a field of dots swelling and shrinking as waves pass through it.
  dotwave: `
void main() {
  vec2 p = place() / u_size;
  float n = 6.0 + 14.0 * u_density;
  vec2 g = p * n;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float wv = sin(id.x * 0.45 + u_t * 0.9 + id.y * 0.2) * cos(id.y * 0.4 - u_t * 0.6)
    + (fbm3(id * 0.15 + seedShift()) - 0.5) * 1.2 * u_chaos;
  float s = clamp(0.5 + 0.5 * wv, 0.0, 1.0);
  float r = (0.14 + 0.28 * s) * min(1.3, u_weight);
  float soft = max(mix(0.12, 0.03, u_sharp), AA(g.x) * 1.2);
  float dotk = 1.0 - smoothstep(r - soft, r + soft * 0.5, length(f));
  vec3 col = palette(s, false);
  float a = dotk * (0.5 + 0.5 * s) * u_strength;
  gl_FragColor = vec4(col * a, a);
}`,
  // Grainy gradient: big soft patches of the colours drifting, under fine film grain.
  grainient: `
void main() {
  vec2 p = place() / u_size;
  float aspect = u_res.x / u_res.y;
  p += (vec2(fbm3(p * 1.5 + seedShift()), fbm3(p * 1.5 + seedShift() + 7.0)) - 0.5) * u_chaos * 0.6;
  float t = u_t * 0.08;
  vec3 col = vec3(0.0);
  float ws = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 c = 0.42 * vec2(sin(t * (0.7 + fi * 0.23) + fi * 2.4 + u_seed) * aspect,
                         cos(t * (0.5 + fi * 0.31) + fi * 1.7 + u_seed * 0.3));
    float d = length(p - c) * (0.6 + u_density * 0.4);
    float w = 1.0 / (pow(d, 2.0 + u_sharp * 2.0) + 0.02);
    col += u_c[i] * w;
    ws += w;
  }
  col /= ws;
  float g = hash(floor(v_uv * u_res) + floor(u_t * 12.0) * 17.0) - 0.5;
  col += g * (0.03 + 0.05 * u_weight);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * u_strength, u_strength);
}`,
  // Stage beams: cones of coloured light sweeping down from above through haze.
  beams: `
void main() {
  vec2 p = plane();
  float aspect = u_res.x / u_res.y;
  vec3 col = vec3(0.0);
  float a = 0.0;
  float n = 3.0 + floor(u_density * 2.0);
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi >= n) break;
    vec2 o = vec2(((fi + 0.5) / n - 0.5) * aspect, 0.56);
    float ang = sin(u_t * (0.35 + 0.12 * hash1(fi)) + hash1(fi + 2.0) * 6.2831853) * (0.3 + 0.5 * u_chaos);
    vec2 dir = vec2(sin(ang), -cos(ang));
    vec2 q = p - o;
    float along = dot(q, dir);
    float across = abs(q.x * dir.y - q.y * dir.x);
    float width = (0.015 + 0.14 * max(along, 0.0)) * u_weight * u_size;
    float b = along > 0.0
      ? (1.0 - smoothstep(width * mix(0.15, 0.8, u_sharp), width, across)) * exp(-along * 1.1)
      : 0.0;
    float dust = 0.7 + 0.3 * fbm3(q * 6.0 + u_t * 0.1);
    float k = b * dust;
    col += palette(hash1(fi + 5.0), true) * k;
    a = max(a, k);
  }
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Stained glass: panes of coloured glass in dark lead, light slowly passing behind them.
  stainedglass: `
void main() {
  vec2 p = place() * (3.0 * u_density / u_size) + seedShift();
  vec2 n = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  vec2 id = n;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash3(vec3(n + g, u_seed)).xy;
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = n + g; }
      else if (d < d2) { d2 = d; }
    }
  }
  float edge = sqrt(d2) - sqrt(d1);
  float lw = 0.03 * u_weight;
  float lead = smoothstep(lw, lw + max(0.035, AA(edge) * 1.5), edge);
  float h = hash(id + 3.7);
  vec3 glass = palette(h, true);
  float light = 0.8 + 0.3 * sin(u_t * 0.5 + h * 20.0 + (p.x + p.y) * 0.6);
  light *= 0.85 + 0.35 * fbm3(p * 3.0);
  vec3 col = glass * light * lead + vec3(0.03) * (1.0 - lead);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Cross of light: a glowing cross with a halo and slow rays behind it.
  crossglow: `
float boxDist(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
void main() {
  vec2 p = (plane() - centre(u_pos)) / (u_size * (0.6 + 0.4 * u_weight));
  float th = 0.032;
  float d = min(boxDist(p - vec2(0.0, -0.03), vec2(th, 0.3)), boxDist(p - vec2(0.0, 0.08), vec2(0.17, th)));
  float core = 1.0 - smoothstep(0.0, max(mix(0.02, 0.004, u_sharp), AA(d) * 1.5), d);
  float halo = exp(-max(d, 0.0) * (10.0 - 6.0 * u_glow)) * (0.6 + 0.15 * sin(u_t * 0.8));
  vec2 c = p - vec2(0.0, 0.08);
  float ang = atan(c.y, c.x);
  float rays = pow(0.5 + 0.5 * sin(ang * (6.0 + floor(u_density * 6.0)) + u_t * 0.15), 3.0)
    * exp(-length(c) * 2.2) * 0.55;
  rays *= 0.7 + 0.3 * sin(ang * 3.0 - u_t * 0.3);
  vec3 col = u_c[0] * core + u_c[1] * halo * (1.0 - core) + u_c[2] * rays * (1.0 - core);
  float a = clamp(core + halo * 0.85 + rays, 0.0, 1.0) * u_strength;
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, a);
}`,
  // Thread wave: hundreds of hair-thin parallel threads lying on a slowly rolling surface;
  // light grazes the crests and the troughs fall into darkness.
  threadwave: `
float twDisp(vec2 p, float t) {
  float a = sin(p.x * 1.9 + t + 1.4 * sin(p.y * 1.1 - t * 0.35));
  float b = sin(p.x * 3.7 - t * 0.7 + p.y * 2.6);
  return 0.22 * a + 0.07 * b
    + u_chaos * 0.16 * (fbm3(vec2(p.x * 1.1 + t * 0.15, p.y * 1.3) + seedShift()) - 0.5);
}
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.22;
  float n = 30.0 + 70.0 * u_density;
  float e = 0.01;
  float h = twDisp(p, t);
  float hx = (twDisp(p + vec2(e, 0.0), t) - h) / e;
  float hy = (twDisp(p + vec2(0.0, e), t) - h) / e;
  float g = (p.y + h) * n;
  float d = 0.5 - abs(fract(g) - 0.5);
  float w = 0.07 + 0.09 * u_weight;
  float fw = AA(g);
  float soft = max(mix(0.14, 0.05, u_sharp), fw * 1.2);
  float line = 1.0 - smoothstep(w, w + soft, d);
  // Where the threads crowd closer than the pixels can show, they melt into their
  // average tone instead of shimmering (moiré).
  line = mix(line, min(1.0, 2.0 * w + soft), smoothstep(0.45, 1.0, fw));
  // The slope toward the light: crests facing it shine, the far sides go dark.
  float lit = clamp(0.5 - 1.5 * hx - 0.9 * hy, 0.0, 1.0);
  lit = lit * lit * (3.0 - 2.0 * lit);
  float deep = smoothstep(-0.3, 0.35, h + 0.25 * (fbm3(p * 0.7 + seedShift() + 3.0) - 0.5));
  float shade = pow(lit, 1.7) * (0.3 + 0.7 * deep);
  vec3 tone = palette(shade, false);
  float halo = u_glow * exp(-d / (w * 3.0)) * 0.5 * shade;
  vec3 col = u_c[0] * 0.04 + tone * (line * 1.7 * shade + halo) + u_c[1] * line * 0.16 * (0.4 + 0.6 * deep);
  col += vec3(1.0) * line * pow(shade, 3.0) * 0.6;
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Particle wave: a floor of glowing dots seen in perspective, rolling like a sea and
  // fading into the distance.
  particlewave: `
float pwH(vec2 w, float t) {
  return 0.5 * sin(w.x * 1.5 + t) * cos(w.y * 1.1 - t * 0.6)
    + 0.3 * sin(w.x * 0.6 + w.y * 0.85 + t * 0.8)
    + u_chaos * 0.5 * sin(w.x * 2.6 - w.y * 2.0 + t * 1.3 + u_seed);
}
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.5;
  float focal = 0.9;
  float camH = 1.0;
  float horizon = 0.27;
  float dz = 0.21 / (0.55 + 0.45 * u_density);
  float px = 1.0 / u_res.y;
  // The rows come toward the eye; each keeps its own number, so nothing jumps when the
  // nearest one leaves and a new one appears far away (both faded).
  float scroll = u_t * 0.3 / dz;
  float k0 = floor(scroll);
  float fr = scroll - k0;
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 44; i++) {
    float fi = float(i);
    float row = fi + 1.0 - fr;
    float z = 1.1 + row * dz;
    float X = p.x * z / focal;
    float cx = (floor(X / dz) + 0.5) * dz;
    float h = pwH(vec2(cx, (fi + k0) * dz), t);
    vec2 s = vec2(cx, h * 0.42 - camH) * (focal / z) + vec2(0.0, horizon);
    float r = (0.05 + 0.05 * u_weight) * dz * focal / z;
    // A dot smaller than a pixel is drawn a pixel big and fainter, so far rows don't flicker.
    float rr = max(r, px * 0.9);
    float d = length(p - s);
    float k = (1.0 - smoothstep(rr * mix(0.2, 0.7, u_sharp), rr + px, d)) * min(1.0, (r * r) / (rr * rr) + 0.25);
    k += u_glow * 0.6 * exp(-d / (rr * 2.5));
    float up = 0.5 + 0.5 * clamp(h / (1.0 + 0.5 * u_chaos), -1.0, 1.0);
    float fade = smoothstep(0.0, 1.5, row) * (1.0 - smoothstep(34.0, 43.0, row)) * exp(-z * 0.1);
    k *= fade * (0.4 + 1.1 * up * up);
    col += palette(up, false) * k;
    a = max(a, k);
  }
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Liquid metal: dark mirror chrome flowing in slow swirls, bright studio highlights and
  // a thin-film sheen of the colours (gloss = how much sheen).
  liquidmetal: `
float lmH(vec2 p, float t) {
  vec2 q = vec2(fbm3(p + vec2(0.0, t)), fbm3(p + vec2(5.2, 1.3) - t));
  return fbm3(p * 0.9 + (q - 0.5) * (1.5 + 3.5 * u_chaos) + t * 0.3);
}
void main() {
  vec2 p = place() * ((0.9 + 0.5 * u_density) / u_size) + seedShift();
  float t = u_t * 0.05;
  float e = 0.03;
  float h = lmH(p, t);
  float hx = (lmH(p + vec2(e, 0.0), t) - h) / e;
  float hy = (lmH(p + vec2(0.0, e), t) - h) / e;
  vec3 n = normalize(vec3(-hx, -hy, 0.55));
  vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);
  // What the metal mirrors: a dark room with long soft lamps.
  float k = mix(3.0, 6.0, u_sharp);
  float env = pow(0.5 + 0.5 * sin(r.y * 6.0 + r.x * 2.5 + h * 4.0), k) * 0.9
    + pow(0.5 + 0.5 * sin(r.x * 5.0 - r.y * 2.0 + 1.3), k * 1.6) * 0.5;
  float fres = pow(1.0 - n.z, 2.0);
  float spec = pow(max(dot(n, normalize(vec3(0.35, 0.55, 0.75))), 0.0), 50.0);
  vec3 sheen = palette(h * 2.2 + r.x * 0.5 + r.y * 0.35 + t * 0.6, true);
  vec3 metal = vec3(0.03, 0.035, 0.05) + vec3(0.6, 0.66, 0.78) * env;
  float s = clamp(0.55 * u_weight, 0.0, 1.0);
  vec3 col = mix(metal, sheen * (0.12 + 1.5 * env) + sheen * fres * 0.6, s) + vec3(spec) * 0.9;
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Curtains of light: tall blurred bands of colour sliding sideways behind each other.
  curtains: `
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.035;
  p.x += u_chaos * 0.14 * sin(p.y * 1.7 + t * 4.0 + u_seed);
  vec3 col = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float x = p.x * (2.2 + fi * 1.6) * (0.5 + 0.5 * u_density) + t * (1.0 + fi * 0.7) + fi * 17.3 + u_seed * 1.7;
    float a = noise(vec2(x, fi * 3.1 + 0.5));
    float b = noise(vec2(x * 2.3 + 5.0, fi * 7.7 + 0.5));
    float band = smoothstep(mix(0.2, 0.42, u_sharp), mix(0.8, 0.62, u_sharp), a) * (0.55 + 0.45 * b);
    float fold = 0.6 + 0.4 * sin(p.y * (1.1 + fi * 0.45) + a * 5.0 + t * 3.0 + fi * 2.0);
    col += palette(b * 0.8 + fi * 0.27 + a * 0.35, true) * band * fold * (1.0 - fi * 0.15);
  }
  col = 1.0 - exp(-col * col * 2.6);
  col += u_c[0] * 0.03;
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Glass shards: see-through angular pieces of coloured glass with bright cut edges,
  // drifting and slowly turning over each other.
  shards: `
void main() {
  vec2 p = place() / u_size;
  float aspect = u_res.x / u_res.y;
  float n = 6.0 + floor(u_density * 6.0);
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 21; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float h = hash1(fi);
    float h2 = hash1(fi + 9.0);
    vec2 c = vec2((h - 0.5) * (aspect + 0.3), (h2 - 0.5) * 1.3)
      + 0.1 * vec2(sin(u_t * (0.11 + 0.1 * h2) + h * 6.28), cos(u_t * (0.09 + 0.1 * h) + h2 * 6.28));
    float rot = hash1(fi + 3.0) * 6.2831853 + u_t * (hash1(fi + 4.0) - 0.5) * (0.08 + 0.3 * u_chaos);
    float sz = (0.1 + 0.2 * hash1(fi + 5.0)) * u_weight;
    vec2 q = p - c;
    float d = -10.0;
    for (int j = 0; j < 3; j++) {
      float fj = float(j);
      float ang = rot + fj * 2.0943951 + (hash1(fi * 3.0 + fj + 20.0) - 0.5) * 1.1;
      d = max(d, dot(q, vec2(cos(ang), sin(ang))) - sz * (0.45 + 0.6 * hash1(fi * 5.0 + fj + 40.0)));
    }
    float cover = 1.0 - aaStep(0.0, d);
    float edge = exp(min(d, 0.0) * 70.0) * cover;
    float g = clamp(0.5 + dot(q, vec2(cos(rot + 0.7), sin(rot + 0.7))) / (sz * 1.6), 0.0, 1.0);
    vec3 tint = palette(hash1(fi + 6.0), true);
    float body = cover * (0.16 + 0.5 * g * g);
    vec3 light = tint * body * 1.25 + mix(tint, vec3(1.0), 0.65) * edge * (0.55 + 0.6 * u_glow);
    float al = clamp(body + edge * 0.8, 0.0, 1.0);
    col = col * (1.0 - al * 0.45) + light;
    a = a + (1.0 - a) * al;
  }
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Fluted glass: a soft drifting gradient seen through ribbed glass — every narrow rib
  // bends the picture behind it, with a bright edge on one side and a dark one on the other.
  fluted: `
vec3 flBack(vec2 q, float t) {
  q += (vec2(fbm3(q * 1.1 + seedShift() + t * 0.25), fbm3(q * 1.1 + seedShift() + 7.0 - t * 0.25)) - 0.5)
    * (0.2 + 1.1 * u_chaos);
  vec3 col = vec3(0.0);
  float ws = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 c = vec2(0.55 * sin(t * (0.7 + fi * 0.23) + fi * 2.4 + u_seed),
                  0.45 * cos(t * (0.5 + fi * 0.31) + fi * 1.7 + u_seed * 0.3));
    float d = length(q - c);
    float w = 1.0 / (d * d * d * d + 0.004);
    col += u_c[i] * w;
    ws += w;
  }
  return col / ws;
}
/** What one rib shows at f across it (0…1; a little beyond for smoothing its edges). */
vec3 flRib(vec2 p, float id, float f, float n, float t) {
  float depth = min(u_weight, 2.5);
  // The rib is a lens: it shows a wider, mirrored slice of what is behind it, and each
  // rib sits a little higher or lower than its neighbours (the comb edge).
  vec2 q = vec2((id + 0.5) / n - (f - 0.5) * 0.2 * depth,
                p.y + (hash1(id * 1.37) - 0.5) * 0.16 * depth);
  vec3 col = flBack(q, t);
  float dp = min(depth, 1.5);
  col *= 1.0 - 0.5 * dp * exp(-(1.0 - f) * 5.0);
  col += (0.12 + 0.88 * col) * 0.55 * dp * exp(-max(f, 0.0) * 8.0);
  return col;
}
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.12;
  float n = 12.0 + 33.0 * u_density;
  float s = p.x * n;
  float id = floor(s);
  float f = s - id;
  float side = f < 0.5 ? -1.0 : 1.0;
  vec3 a = flRib(p, id, f, n, t);
  vec3 b = flRib(p, id + side, f - side, n, t);
  float aw = max(mix(0.05, 0.0, u_sharp), AA(s));
  float k = 0.5 * (1.0 - smoothstep(0.0, aw, min(f, 1.0 - f)));
  vec3 col = mix(a, b, k);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * u_strength, u_strength);
}`,
  // Dust in a sunbeam: fine glowing motes at different depths, the near and far ones out
  // of focus, all drifting slowly.
  dust:
    MOTES +
    `
void main() {
  vec2 p = place() / u_size;
  vec3 col = vec3(0.0);
  float a = 0.0;
  float keep = clamp(0.5 * u_density, 0.08, 1.0);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float sc = 2.4 * pow(1.75, fi);
    float blur = abs(fi - 2.5) / 2.5;
    vec2 q = p * sc + vec2(u_t * 0.035, u_t * 0.02) + fi * 13.7
      + u_chaos * 0.5 * vec2(sin(u_t * 0.13 + fi * 2.1), cos(u_t * 0.11 + fi));
    float r = mix(0.035, 0.17, blur * blur) * min(u_weight, 1.6);
    vec3 m = mote(q, r, mix(0.03, 0.1, blur), keep, fi, 0.06);
    float tw = 0.55 + 0.45 * sin(u_t * (0.4 + m.y * 1.3) + m.y * 50.0);
    float k = m.x * tw * mix(1.3, 0.3, blur) * (0.3 + 0.7 * m.y * m.y);
    col += mix(palette(m.y, true), vec3(1.0), 0.35 * (1.0 - blur)) * k;
    a = max(a, k);
  }
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Swarm: bright specks streaming along the lines of a wandering current, each with a
  // soft tail behind it.
  swarm: `
void main() {
  vec2 p = place() / u_size;
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 w = p * (1.0 + 0.35 * fi) + fi * 7.3;
    // The current's lanes: lines of equal psi. Specks stay in their lane as it bends.
    float psi = w.y + (0.25 + 1.1 * u_chaos) * (fbm3(w * 1.2 + seedShift() + vec2(u_t * 0.015, 0.0)) - 0.5);
    float g = psi * (8.0 + 7.0 * fi) * u_density;
    float lane = floor(g);
    float px = AA(g) + 1e-4;
    float d = abs(fract(g) - 0.5) / px;
    float wpx = (0.7 + 0.8 * u_weight) / (1.0 + 0.3 * fi);
    float line = 1.0 - smoothstep(wpx * 0.5, wpx * 0.5 + 1.2, d);
    float h = hash1(lane + fi * 57.0);
    float along = (w.x + 0.2 * fbm3(w * 0.7 + 3.0)) * (1.3 + 1.2 * h);
    float f = fract(along - u_t * (0.1 + 0.16 * h) + h * 17.0);
    float tip = AA(along) * 1.5 + 1e-4;
    float tail = pow(f, 7.0) * 0.75 + exp(-(1.0 - f) * 45.0);
    tail *= 1.0 - smoothstep(1.0 - tip, 1.0, f);
    float k = (line + u_glow * 0.7 * exp(-d / (wpx * 3.0))) * tail * (1.0 - 0.22 * fi);
    col += mix(palette(h, true), vec3(1.0), 0.5 * exp(-(1.0 - f) * 45.0)) * k;
    a = max(a, k);
  }
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Galaxy: a tilted spiral of stars and dust slowly turning round a bright core.
  galaxy: `
void main() {
  vec2 p = (plane() - centre(u_pos)) / (u_size * 1.5);
  float ca = cos(u_angle), sa = sin(u_angle);
  p = mat2(ca, -sa, sa, ca) * p;
  p.y /= 0.58;
  float r = length(p);
  float rot = u_t * 0.04;
  // Two arms: the angle taken twice, so the picture has no seam where the angle wraps.
  float s = 2.0 * atan(p.y, p.x) - log(r + 0.03) * (3.0 + 2.5 * u_density) + 2.0 * rot;
  float arm = pow(0.5 + 0.5 * cos(s), mix(1.4, 3.5, u_sharp));
  float cr = cos(rot), sr = sin(rot);
  vec2 rp = mat2(cr, -sr, sr, cr) * p;
  float dust = fbm(rp * 5.0 + seedShift());
  float fine = fbm(rp * 11.0 + seedShift() + 4.0);
  float disc = exp(-r * 2.8) * smoothstep(0.0, 0.12, r);
  float arms = arm * (0.25 + 1.3 * mix(dust, dust * fine * 2.0, u_chaos)) * disc;
  float lanes = 1.0 - 0.6 * arm * smoothstep(0.45, 0.75, fine);
  float haze = exp(-r * 4.5) * 0.25;
  float core = exp(-r * 22.0) * 1.3 + exp(-r * 8.0) * 0.35;
  vec2 sg = rp * 55.0;
  vec2 sid = floor(sg);
  vec3 sh = hash3(vec3(sid, 3.0 + u_seed));
  float sd = length(fract(sg) - 0.5 - (sh.xy - 0.5) * 0.6);
  float star = step(1.0 - (0.06 + 0.5 * arm) * disc * 1.6 - 0.02, sh.z)
    * (1.0 - smoothstep(0.03, 0.16, sd)) * (0.6 + 0.4 * sin(u_t * (0.6 + sh.x * 2.0) + sh.y * 40.0));
  vec3 col = u_c[0] * core
    + mix(u_c[2], u_c[1], smoothstep(0.1, 0.8, arm)) * arms * 1.7 * lanes
    + u_c[3] * pow(dust, 3.0) * arm * disc * 1.6
    + u_c[2] * haze
    + mix(u_c[1], vec3(1.0), 0.6) * star;
  float a = clamp(core + arms * 1.4 + haze + star, 0.0, 1.0);
  gl_FragColor = overSpace(vec4(min(col, vec3(1.0)) * a, a) * u_strength);
}`,
  // Deep starfield: layers of stars sliding past at different depths, twinkling; a few
  // bright ones with the cross-shaped glint of a telescope.
  starfield:
    MOTES +
    `
void main() {
  vec2 p = place() / u_size;
  vec3 col = vec3(0.0);
  float a = 0.0;
  vec2 slide = vec2(u_t * 0.012, u_t * 0.004);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float sc = 7.0 * pow(1.8, fi) * sqrt(u_density);
    vec3 m = mote(p * sc + slide + fi * 31.7, 0.04 * min(u_weight, 2.0), 0.03, 0.34, fi + 10.0, 0.0);
    float mag = m.y * m.y * m.y;
    float tw = 0.65 + 0.35 * sin(u_t * (0.7 + m.y * 2.4) + m.y * 70.0);
    float k = m.x * tw * (0.12 + 1.2 * mag) * (1.0 - 0.15 * fi);
    col += mix(vec3(1.0), palette(fract(m.y * 7.3), true), 0.55) * k;
    a = max(a, k);
  }
  // The few bright ones, nearest, with long thin rays.
  vec2 q = p * 2.3 * sqrt(u_density) + slide * 1.6 + 5.3;
  vec2 id = floor(q);
  vec3 h = hash3(vec3(id, 77.0 + u_seed));
  vec2 f = fract(q) - 0.5 - (h.xy - 0.5) * 0.5;
  float on = step(h.z, 0.45);
  float tw = 0.75 + 0.25 * sin(u_t * (0.9 + h.x) + h.y * 30.0);
  float sz = (0.6 + 0.6 * h.x) * min(u_weight, 2.0);
  float d = length(f);
  float core = exp(-d * 70.0 / sz) * 1.5 + exp(-d * 16.0 / sz) * 0.22;
  float ray = exp(-abs(f.y) * 190.0) * exp(-abs(f.x) * 13.0 / sz) + exp(-abs(f.x) * 190.0) * exp(-abs(f.y) * 13.0 / sz);
  // Nothing of a star may reach its cell's edge (it would be cut off there).
  vec2 g = abs(fract(q) - 0.5);
  float inside = 1.0 - smoothstep(0.36, 0.5, max(g.x, g.y));
  float k = on * tw * inside * (core + ray * 0.75);
  col += mix(vec3(1.0), palette(h.z * 2.2, true), 0.35) * k;
  a = max(a, k);
  a = clamp(a, 0.0, 1.0);
  gl_FragColor = overSpace(vec4(min(col, vec3(1.0)), a) * u_strength);
}`,
  // Planet: a turning banded world lit from one side, its air glowing at the rim, with a
  // ring round it (the ring knob takes it away).
  planet: `
void main() {
  vec2 q = (plane() - centre(u_pos)) / u_size;
  float R = 0.2 * (0.5 + 0.5 * u_weight);
  float d = length(q);
  float la = 2.3 - u_angle;
  vec3 L = normalize(vec3(cos(la), sin(la), 0.5));
  float disc = 1.0 - aaStep(R, d);
  vec3 n = vec3(q / R, sqrt(max(1.0 - d * d / (R * R), 0.0)));
  // Its axis leans a little; it turns round it.
  float tl = 0.35;
  vec3 m = vec3(n.x * cos(tl) + n.y * sin(tl), -n.x * sin(tl) + n.y * cos(tl), n.z);
  float rt = u_t * 0.05;
  vec3 rp = vec3(m.x * cos(rt) + m.z * sin(rt), m.y, -m.x * sin(rt) + m.z * cos(rt));
  vec2 sp = vec2(rp.x * 1.3 + rp.z * 0.9, rp.y * (2.0 + 3.0 * u_density)) + seedShift();
  float swirl = fbm3(vec2(rp.x * 3.0 - rp.z * 2.0, rp.y * 5.0) + seedShift() + 9.0);
  float bands = fbm(sp + vec2(swirl * (0.3 + 2.2 * u_chaos), 0.0));
  bands = smoothstep(0.25, 0.75, bands + 0.25 * sin(rp.y * (5.0 + 7.0 * u_density) + swirl * 2.0));
  float diff = smoothstep(-0.12, 0.65, dot(n, L));
  float rim = pow(1.0 - n.z, 2.5);
  vec3 body = mix(u_c[1], u_c[0], bands) * (0.03 + 1.1 * diff) + u_c[2] * rim * (0.08 + 1.2 * diff);
  float outside = max(d - R, 0.0);
  float halo = exp(-outside / (R * (0.1 + 0.3 * u_glow)))
    * (0.2 + 0.8 * clamp(dot(q / max(d, 1e-4), L.xy) * 0.9 + 0.5, 0.0, 1.0)) * 0.8;
  vec3 col = body * disc + u_c[2] * halo * (1.0 - disc);
  float a = disc + halo * (1.0 - disc);
  // The ring: a flat disc seen nearly edge-on, in front of the planet below, behind it above.
  float rc = cos(0.3), rs = sin(0.3);
  vec2 rq = mat2(rc, -rs, rs, rc) * q;
  rq.y /= 0.26;
  float rr = length(rq) / R;
  float ring = smoothstep(1.35, 1.45, rr) * (1.0 - smoothstep(2.15, 2.3, rr))
    * (0.45 + 0.55 * noise(vec2(rr * 13.0, u_seed)));
  // A dark gap part of the way out, as Saturn's rings have.
  ring *= 1.0 - 0.75 * (1.0 - smoothstep(1.78, 1.84, rr)) * smoothstep(1.72, 1.78, rr);
  ring *= u_sharp * (rq.y < 0.0 ? 1.0 : 1.0 - disc);
  // The planet's shadow falls across the far side of the ring.
  float lit = 0.35 + 0.65 * smoothstep(-0.3, 0.5, dot(normalize(vec3(q, 0.0) + vec3(0.0, 0.0, 0.2)), L));
  col = col * (1.0 - ring * 0.85) + u_c[3] * ring * lit;
  a = a + (1.0 - a) * ring;
  a = clamp(a, 0.0, 1.0);
  gl_FragColor = overSpace(vec4(min(col, vec3(1.0)), a) * u_strength);
}`,
  // Garland: strings of small warm lamps hung across, swaying a little, each twinkling
  // in its own time; a further string out of focus behind.
  garland: `
float gaY(float x, float fi, float sway) {
  return 0.34 - fi * 0.3 + (0.07 + 0.02 * fi) * cos(x * (4.2 - fi * 0.9) + fi * 2.3 + sway) * (1.0 + 0.5 * sway);
}
void main() {
  vec2 p = place() / u_size;
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    // The last string hangs further away: bigger soft lights, no wire to see.
    float far = fi > 1.5 ? 1.0 : 0.0;
    float sway = 0.12 * sin(u_t * (0.5 + 0.13 * fi) + fi * 1.9);
    float nb = (10.0 + 2.0 * fi) * u_density * (1.0 - 0.45 * far);
    float wy = abs(p.y - gaY(p.x, fi, sway));
    float wire = (1.0 - smoothstep(0.0015, 0.0015 + max(0.002, AA(p.y) * 1.2), wy)) * (1.0 - far) * 0.75;
    col = col * (1.0 - wire) + vec3(0.1, 0.17, 0.12) * wire;
    a = a + (1.0 - a) * wire;
    float ci = floor(p.x * nb);
    for (int j = -1; j <= 1; j++) {
      float id = ci + float(j);
      float cx = (id + 0.5) / nb;
      vec2 c = vec2(cx, gaY(cx, fi, sway) - 0.016 * (1.0 - far));
      float d = length(p - c);
      float h = hash1(id + fi * 31.0);
      float tw = 0.5 + 0.5 * sin(u_t * (0.5 + 1.6 * h) + h * 40.0);
      tw = 0.3 + 0.7 * tw * tw;
      float rb = 0.015 * u_weight * (1.0 + 2.6 * far);
      float core = 1.0 - smoothstep(rb * mix(0.55, 0.1, far), rb, d);
      // The glow dies away before the third lamp along (only the nearest three are drawn).
      float halo = exp(-d / (rb * (2.2 + 3.5 * u_glow))) * 0.6
        * (1.0 - smoothstep(0.8, 1.5, abs(p.x - cx) * nb));
      vec3 tint = palette(hash1(id * 1.7 + fi * 13.0 + 5.0), true);
      float k = (core * mix(1.0, 0.3, far) + halo * mix(1.0, 0.35, far)) * tw;
      col += tint * k + vec3(1.0) * core * tw * 0.45 * (1.0 - far);
      a = max(a, clamp(k, 0.0, 1.0));
    }
  }
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Star of Bethlehem: one great star with long rays — the longest reaching down —
  // breathing softly, small stars round it.
  bethlehem:
    MOTES +
    `
void main() {
  vec2 q = (plane() - centre(u_pos)) / (u_size * (0.55 + 0.45 * u_weight));
  float d = length(q);
  float tw = 0.86 + 0.1 * sin(u_t * 1.1) + 0.05 * sin(u_t * 2.7 + 1.0);
  float core = exp(-d * 42.0) * 1.8;
  float halo = exp(-d * (8.0 - 4.5 * u_glow)) * 0.5;
  float w = mix(0.008, 0.0045, u_sharp);
  float len = 0.9 + 0.1 * sin(u_t * 0.7 + 2.0);
  float rv = exp(-abs(q.x) / w) * exp(-abs(q.y) / ((q.y < 0.0 ? 0.36 : 0.2) * len));
  float rh = exp(-abs(q.y) / w) * exp(-abs(q.x) / (0.15 * len));
  vec2 dq = mat2(0.7071, -0.7071, 0.7071, 0.7071) * q;
  float rd = (exp(-abs(dq.x) / (w * 0.8)) * exp(-abs(dq.y) / 0.07)
    + exp(-abs(dq.y) / (w * 0.8)) * exp(-abs(dq.x) / 0.07)) * 0.55;
  // Fine rays between the great ones, slowly turning (a whole number of them: no seam).
  float ang = atan(q.y, q.x);
  float fine = pow(0.5 + 0.5 * sin(ang * (4.0 + 2.0 * floor(u_density * 3.0)) + u_t * 0.12), 6.0)
    * exp(-d * 9.0) * 0.35;
  float rays = (rv + rh + rd) * tw;
  vec3 col = u_c[0] * (core + rays) + u_c[1] * (halo + fine + rays * 0.4) + u_c[2] * exp(-d * 2.4) * 0.22;
  float a = core + halo + rays + fine + exp(-d * 2.4) * 0.2;
  vec2 p = plane() / u_size;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec3 m = mote(p * (9.0 + 8.0 * fi) + fi * 11.0, 0.045, 0.035, 0.4, fi + 20.0, 0.0);
    float k = m.x * (0.3 + 0.7 * m.y) * (0.6 + 0.4 * sin(u_t * (0.6 + m.y * 2.0) + m.y * 60.0)) * 0.8;
    col += vec3(k);
    a += k;
  }
  a = clamp(a, 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, a * u_strength);
}`,
  // Christmas snow: deep soft snowfall — small sharp flakes far away, big blurred ones
  // floating past the eye.
  xmassnow:
    MOTES +
    `
void main() {
  vec2 p = place() / u_size;
  vec3 col = vec3(0.0);
  float a = 0.0;
  float keep = clamp(0.55 * u_density, 0.1, 1.0);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    // Layer 0 is nearest the eye (big, out of focus), the last is far away.
    float sc = 1.7 * pow(1.62, fi);
    float near = 1.0 - fi / 5.0;
    float blur = near * near;
    vec2 q = p * sc + fi * 23.1
      + vec2(sin(u_t * 0.21 + fi * 1.7) * (0.25 + 0.6 * u_chaos), u_t * (0.16 + 0.03 * fi));
    float r = mix(0.045, 0.2, blur) * min(u_weight, 1.5);
    vec3 m = mote(q, r, mix(0.035, 0.11, blur), keep, fi + 30.0, 0.07);
    float k = m.x * mix(0.95, 0.2, blur) * (0.6 + 0.4 * m.y);
    col += mix(u_c[0], u_c[1], m.y) * k;
    a = max(a, k);
  }
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Candlelight: big soft circles of warm light out of focus, each flickering like a flame.
  candles:
    MOTES +
    `
void main() {
  vec2 p = place() / u_size;
  vec3 col = vec3(0.0);
  float a = 0.0;
  float keep = clamp(0.5 * u_density, 0.1, 1.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float sc = 1.5 + 1.1 * fi;
    vec2 q = p * sc + fi * 9.7 + vec2(sin(u_t * 0.07 + fi) * 0.2, u_t * 0.012);
    float r = (0.2 - 0.03 * fi) * min(u_weight, 1.4);
    vec3 m = mote(q, r, 0.05, keep, fi + 40.0, 0.03);
    // A flame's flicker: slow breathing with quick small shivers.
    float fl = 0.6 + 0.28 * noise(vec2(u_t * 1.7 + m.y * 90.0, m.y * 13.0))
      + 0.12 * noise(vec2(u_t * 6.0 + m.y * 40.0, 3.0));
    float bokeh = 0.72 + 0.28 * smoothstep(0.6, 1.0, m.z);
    float k = m.x * fl * bokeh * (0.75 - 0.1 * fi);
    col += palette(m.y, true) * k;
    a = max(a, k);
  }
  // The warm air low down, where the candles stand.
  float low = exp(-(plane().y + 0.5) * 3.0) * 0.3;
  col += u_c[0] * low;
  a = max(a, low);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Depth lines: a wall of straight upright strips of uneven width at several depths. Each
  // strip shows the glow behind it from its own height (so the light breaks into steps) and
  // runs from lit on one edge to shade on the other; the nearer strips drift past the far ones.
  depthlines: `
/** The strip at u: x = which one, y = place across it (0…1), z = its width; widths are uneven. */
vec3 dlStrip(float u, float salt, float jit) {
  float i = floor(u);
  float lo = i + (hash1(i + salt) - 0.5) * jit;
  if (u < lo) { i -= 1.0; lo = i + (hash1(i + salt) - 0.5) * jit; }
  float hi = i + 1.0 + (hash1(i + 1.0 + salt) - 0.5) * jit;
  return vec3(i, (u - lo) / (hi - lo), hi - lo);
}
/** The light behind the strips (0 dark … 1 bright): slow glows on a rising gradient. */
float dlBack(vec2 q, float t) {
  vec2 b1 = vec2(0.42 * sin(t * 0.7), 0.22 * cos(t * 0.5) + 0.1);
  vec2 b2 = vec2(-0.5 * cos(t * 0.45 + 1.0), -0.3 * sin(t * 0.6 + 2.0));
  vec2 b3 = vec2(0.3 * sin(t * 0.38 + 4.0), -0.38 + 0.15 * cos(t * 0.52));
  float v = 0.36 + 0.2 * q.y + 0.08 * sin(q.x * 2.1 + t);
  v += (0.42 + 0.3 * u_glow) * exp(-dot(q - b1, q - b1) * 3.2);
  v += 0.28 * exp(-dot(q - b2, q - b2) * 5.0);
  v -= 0.3 * exp(-dot(q - b3, q - b3) * 3.0);
  return v;
}
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.12;
  float layers = 1.0 + u_lines;
  float jit = 0.45 + 0.5 * clamp(u_chaos * 1.5, 0.0, 1.0);
  vec3 col = vec3(0.0);
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    if (fi >= layers) break;
    float z = fi / max(1.0, layers - 1.0);
    float n = (5.0 + 7.0 * u_density) * mix(1.5, 0.55, z);
    float x = p.x + u_bend * (0.1 * sin(p.y * 2.3 + t * 2.0 + fi * 1.7) + 0.035 * sin(p.y * 6.1 - t * 1.5 + fi));
    float u = x * n + t * (0.25 + 0.5 * z) * (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0) + fi * 17.3;
    vec3 s = dlStrip(u, fi * 31.0, jit);
    float f = s.y;
    float h1 = hash1(s.x * 1.7 + fi * 13.1);
    float h2 = hash1(s.x * 2.9 + fi * 7.7);
    float h3 = hash1(s.x * 4.3 + fi * 3.3);
    // Every strip sees the glow from the middle of its width and from its own height.
    float xc = x - (f - 0.5) * s.z / n;
    float v = dlBack(vec2(xc, p.y + (h1 - 0.5) * (0.3 + 0.9 * u_chaos)), t + fi * 1.3);
    float across = h2 < 0.5 ? f : 1.0 - f;
    v += (pow(across, mix(0.6, 2.6, h3)) - 0.45) * 0.42 * u_weight;
    vec3 c = palette(clamp(v, 0.0, 1.0), false);
    float e = max(AA(u) / s.z, mix(0.07, 0.006, u_sharp) * (h3 > 0.65 ? 3.0 : 1.0));
    float edge = smoothstep(0.0, e, f) * smoothstep(0.0, e, 1.0 - f);
    float a = fi < 0.5 ? 1.0 : step(0.5, hash1(s.x * 5.1 + fi * 2.2)) * edge * mix(0.55, 0.95, h1);
    if (fi < 0.5) c *= mix(0.8, 1.0, edge);
    col = mix(col, c, a) + c * a * u_glow * 0.15;
  }
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Wire mesh: a fine net of hair-thin lines lying on a slowly rolling surface, seen from
  // above at a slant — lines bunch into light on the crests, thin out in the hollows and
  // melt into haze far away.
  wiremesh: `
float wmH(vec2 w, float t) {
  float h = 0.55 * sin(w.x * 0.55 + t * 0.5 + 1.3 * sin(w.y * 0.3 - t * 0.2));
  h += 0.4 * sin(w.y * 0.42 - t * 0.35 + w.x * 0.2);
  h += (noise(w * 0.3 + seedShift() + t * 0.08) - 0.5) * 1.4;
  return h * (0.45 + 1.5 * u_chaos);
}
/** How much of a pixel a thin line at whole numbers of g covers; fw = g's change per pixel. */
float wmLine(float g, float fw, float w) {
  float d = 0.5 - abs(fract(g) - 0.5);
  float halfW = max(w, fw * 0.5);
  float cover = clamp((halfW - d) / fw + 0.5, 0.0, 1.0) * (w / halfW);
  return mix(cover, 2.0 * w, smoothstep(0.35, 0.9, fw));
}
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.5;
  vec3 ro = vec3(0.0, 3.2, 0.0);
  vec3 rd = normalize(vec3(p.x, p.y, 1.1));
  float cp = cos(0.62), sp = sin(0.62);
  rd = vec3(rd.x, rd.y * cp - rd.z * sp, rd.y * sp + rd.z * cp);
  float tt = (ro.y - 1.6) / max(-rd.y, 0.02);
  vec3 pos = ro + rd * tt;
  for (int i = 0; i < 18; i++) {
    pos = ro + rd * tt;
    float d = pos.y - wmH(pos.xz, t);
    tt += d * 0.55 / max(-rd.y, 0.25);
  }
  pos = ro + rd * tt;
  float e = 0.05;
  float h0 = wmH(pos.xz, t);
  vec3 nrm = normalize(vec3(h0 - wmH(pos.xz + vec2(e, 0.0), t), e, h0 - wmH(pos.xz + vec2(0.0, e), t)));
  float k = 5.0 + 6.0 * u_density;
  float pxl = 1.4 / (u_res.y * u_size);
  float graze = max(dot(nrm, -rd), 0.05);
  float fwx = tt * k * pxl;
  float fwz = fwx * 0.5 / graze;
  float w = 0.02 + 0.035 * u_weight;
  float lx = wmLine(pos.x * k, fwx, w);
  float lz = wmLine(pos.z * k * 0.5 + t * 0.6, fwz, w * 0.7);
  float lit = pow(clamp(0.5 + 0.5 * dot(nrm, normalize(vec3(-0.5, 0.45, -0.6))), 0.0, 1.0), 2.5);
  float fog = exp(-tt * 0.07);
  float line = lx + lz * 0.7 + lx * lz * 2.0;
  vec3 tint = mix(u_c[1], u_c[0], lit);
  vec3 col = tint * line * (0.25 + 2.4 * lit) * fog;
  col += mix(u_c[2], u_c[0], lit) * (lit * lit * 0.35 * u_glow + 0.05) * fog;
  // Lit wires stand out over a coloured block too (not only on black): brighter, whiter crests.
  col = 1.0 - exp(-col * 2.4);
  col = mix(col, vec3(1.0), clamp(line * lit * 0.35, 0.0, 0.5) * fog);
  float a = clamp(max(col.r, max(col.g, col.b)) * 1.8, 0.0, 1.0);
  gl_FragColor = vec4(col * u_strength, a * u_strength);
}`,
  // Prism light: shafts of light through cut glass crossing each other — each with one
  // clean edge, a soft fall behind it and the colours of the rainbow split apart along
  // its edges; where shafts cross they add up to white.
  prism: `
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.07;
  float px = max(AA(p.x), 1.0 / u_res.y);
  vec3 col = vec3(0.0);
  float n = 3.0 + floor(u_density * 2.0);
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float h1 = hash1(fi * 3.1 + 1.0), h2 = hash1(fi * 5.7 + 2.0), h3 = hash1(fi * 7.3 + 3.0);
    float ang = h1 * 6.2831853 + 0.35 * sin(t * (0.7 + h2) + fi * 2.1);
    vec2 d = vec2(cos(ang), sin(ang));
    vec2 c = (vec2(h2, h3) - 0.5) * 0.7 + 0.12 * vec2(sin(t * 1.3 + fi), cos(t * 1.1 + fi * 1.7));
    vec2 q = p - c;
    float along = dot(q, d);
    float s = dot(q, vec2(-d.y, d.x)) + (fbm3(p * 1.2 + fi * 5.0 + t) - 0.5) * u_chaos * 0.12;
    // A shaft widens along its way.
    float w = (0.07 + 0.16 * h3) * (0.5 + 0.5 * u_weight) * (1.0 + 0.45 * along);
    w = max(w, 0.02);
    float disp = w * (0.1 + 0.12 * h2);
    float soft = max(px * 1.5, mix(0.012, 0.003, u_sharp));
    vec3 e = vec3(s + disp, s, s - disp);
    vec3 on = smoothstep(vec3(0.0), vec3(soft), e) * (1.0 - smoothstep(vec3(w), vec3(w + soft * 3.0 + disp), e));
    float fall = 0.3 + 0.7 * exp(-max(s, 0.0) / w * 2.2);
    float rim = exp(-abs(s) / (px * 1.5 + 0.004)) + 0.5 * exp(-abs(s - w * 0.62) / (px * 1.5 + 0.003));
    vec3 tint = mix(vec3(1.0), palette(fi / n + 0.1, true), 0.6);
    float reach = smoothstep(-1.1, -0.2, along) * (0.55 + 0.45 * h1);
    col += (on * fall * tint * 0.75 + rim * mix(vec3(1.0), tint, 0.4) * 0.6) * reach;
  }
  col = 1.0 - exp(-col * 1.35);
  float a = clamp(max(col.r, max(col.g, col.b)) * 1.25, 0.0, 1.0);
  gl_FragColor = vec4(col * u_strength, a * u_strength);
}`,
  // Glass blobs: drops of thick clear glass drifting and merging over a glowing gradient —
  // each bends the colours under it, with a bright rim toward the light, a dark one away
  // from it, a crisp highlight and a soft shadow.
  glassblobs: `
vec3 gbBack(vec2 p, float t) {
  float x = fbm3(p * 0.8 + seedShift() + vec2(t * 0.25, -t * 0.18)) * 1.6 + 0.25 * sin(p.y * 1.7 + t) + p.x * 0.35;
  vec3 c = palette(x, true);
  return c * (0.8 + 0.45 * fbm3(p * 1.7 - t * 0.2));
}
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.1;
  float n = 4.0 + floor(u_density * 2.0);
  vec2 L = normalize(vec2(-0.6, 0.8));
  float f = 0.0, fs = 0.0, hl = 0.0;
  vec2 g = vec2(0.0);
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi >= n) break;
    vec2 c = vec2(0.36 * sin(t * (0.5 + fi * 0.13) + fi * 2.3 + u_seed), 0.52 * cos(t * (0.4 + fi * 0.17) + fi * 1.4));
    c += (0.1 + 0.4 * u_chaos) * 0.2 * vec2(sin(t * 1.7 + fi * 4.0), cos(t * 1.3 + fi * 3.0));
    float r = (0.11 + 0.09 * hash1(fi * 3.7)) * (0.6 + 0.4 * u_weight);
    vec2 d = p - c;
    float dd = dot(d, d) + 1e-4;
    f += r * r / dd;
    g += -2.0 * r * r * d / (dd * dd);
    vec2 ds = d - vec2(0.035, -0.05);
    fs += r * r / (dot(ds, ds) + 1e-4);
    // The window's reflection: a small slanted oval near the lit rim.
    vec2 hq = (d - r * vec2(-0.3, 0.36)) / r;
    hq = vec2(hq.x * 0.8 + hq.y * 0.6, hq.y * 0.8 - hq.x * 0.6);
    hl = max(hl, 1.0 - smoothstep(0.7, 1.0, length(hq / vec2(0.3, 0.12))));
  }
  float inside = smoothstep(1.0 - AA(f), 1.0 + AA(f), f);
  float deep = clamp((f - 1.0) / 1.3, 0.0, 1.0);
  float slope = (1.0 - deep) * (1.0 - deep);
  vec2 outw = -g / (length(g) + 1e-5);
  vec3 back = gbBack(p, t);
  float shadow = smoothstep(0.75, 1.2, fs) * (1.0 - inside);
  back *= (0.62 - 0.3 * shadow);
  vec3 glass = gbBack(p - outw * slope * 0.22, t) * 1.2 + 0.05;
  float toL = dot(outw, L);
  glass += pow(slope, 1.5) * max(toL, 0.0) * 0.9;
  glass *= 1.0 - pow(slope, 1.2) * max(-toL, 0.0) * 0.55;
  glass += pow(max(-toL, 0.0), 2.0) * (1.0 - slope) * deep * 0.0 + slope * (1.0 - slope) * max(-toL, 0.0) * 0.9;
  float spec = hl * smoothstep(0.25, 0.6, deep) * mix(0.75, 1.0, u_sharp);
  glass = mix(glass, vec3(1.0), spec);
  glass += smoothstep(0.75, 1.0, slope) * 0.25;
  vec3 col = mix(back, glass, inside);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * u_strength, u_strength);
}`,
  // Ring tunnel: flying down a winding tunnel of thin rings of light from the point you
  // place — a few wide ones rush past, ever more crowd toward the far end and fade into
  // its glow; some rings are broken arcs that turn.
  ringtunnel: `
void main() {
  vec2 p = (plane() - centre(u_pos)) / u_size;
  float t = u_t * 0.3;
  float R = 0.2;
  vec2 q = p;
  float z = 0.0;
  for (int i = 0; i < 2; i++) {
    z = R / max(length(q), 1e-3);
    vec2 off = vec2(sin(z * 0.35 + t * 0.6), cos(z * 0.27 + t * 0.45)) * (1.0 - exp(-z * 0.2));
    q = p - off * (0.03 + 0.3 * u_chaos);
  }
  float r = max(length(q), 1e-3);
  z = R / r;
  float k = 1.0 + 1.6 * u_density;
  float g = z * k + t;
  float id = floor(g);
  float h = hash1(id);
  float dgdr = k * R / (r * r);
  float fw = dgdr / (u_res.y * u_size) * 1.4;
  float wg = min((0.0035 + 0.005 * u_weight) * (0.4 + r * 2.4) * dgdr, 0.22);
  float d = abs(fract(g) - 0.5);
  float halfW = max(wg, fw * 0.5);
  float core = clamp((halfW - d) / max(fw, mix(0.5, 0.05, u_sharp) * wg) + 0.5, 0.0, 1.0) * (wg / halfW);
  core = mix(core, 2.0 * wg, smoothstep(0.4, 1.0, fw));
  float halo = exp(-max(d - wg, 0.0) / (wg * 3.0 + fw)) * (0.12 + 0.6 * u_glow);
  float ang = atan(q.y, q.x);
  float arcs = 0.5 + 0.5 * sin(ang * (1.0 + floor(h * 3.0)) + id * 2.4 + t * (h - 0.5) * 4.0);
  float seg = mix(1.0, smoothstep(0.3, 0.38, arcs), step(0.55, hash1(id + 7.0)));
  float fog = exp(-z * 0.2) * smoothstep(0.12, 0.4, z);
  float bright = (0.4 + 0.6 * h) * seg * fog;
  vec3 tint = palette(id * 0.13 + 0.05 * z, true);
  vec3 col = (mix(tint, vec3(1.0), 0.45 * core) * core + tint * halo) * bright;
  float far = exp(-r * 22.0) * (0.3 + 0.5 * u_glow) + exp(-r * 6.0) * 0.12;
  col += palette(0.0, true) * far;
  float a = clamp(max(col.r, max(col.g, col.b)) * 1.3, 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, a * u_strength);
}`,
  // Oil paint: thick dabs of paint laid on one by one over the painting before. Every dab
  // has one colour and one direction of its own; its bristle grooves, the ridges the knife
  // pushes to its sides and the pile where it lifts off catch the light, with dark
  // crevices between dabs and the canvas weave under it all.
  oilpaint: `
/** A dab's own frame from its grid cell: centre, direction, half-length, half-width, a number of its own. */
void opFrame(vec2 cell, float layer, float k, out vec2 c, out vec2 d, out vec3 sz) {
  vec2 hc = cell + layer * 17.0 + seedShift();
  float h1 = hash(hc), h2 = hash(hc + 5.3), h3 = hash(hc + 9.1);
  c = (cell + 0.5 + (vec2(h1, h2) - 0.5) * 0.6) / k;
  float ang = 1.5708 + (noise(c * 1.1 + seedShift() + layer * 3.0) - 0.5) * (0.8 + 5.0 * u_chaos) + (h3 - 0.5) * 0.6;
  d = vec2(cos(ang), sin(ang));
  sz = vec3(1.05 + 0.4 * h2, 0.5 + 0.2 * h3, h1);
}
/** How thick the paint of a dab is at l (along, across; in cells). */
float opH(vec2 l, vec3 sz) {
  float a = min(abs(l.y) / sz.y, 1.3);
  float dome = 1.0 - a * a * 0.55;
  float ridge = smoothstep(0.5, 0.88, a) * (1.0 - smoothstep(0.88, 1.05, a));
  float bristle = noise(vec2(l.y * 13.0 + sz.z * 40.0, l.x * 1.1 + sz.z * 9.0));
  float fine = noise(vec2(l.y * 27.0 + sz.z * 11.0, l.x * 2.6));
  float lift = smoothstep(sz.x * 0.45, sz.x, l.x) * (0.6 + 0.4 * bristle);
  return dome * 0.4 + ridge * 0.38 + bristle * 0.36 + fine * 0.14 + lift * 0.3;
}
/**
 * The top dab of a layer over p (phase < 0: the whole layer; else only the dabs laid so
 * far, each wiped on along its length). Returns how far out of its dab p is (under 1 =
 * inside, 9 = no dab yet); where no dab reaches, the nearest one spreads to fill.
 */
float opTop(vec2 p, float layer, float k, float phase, out vec2 bc, out vec2 bd, out vec3 bsz) {
  vec2 base = floor(p * k);
  float best = -1.0, near = 9.0;
  bc = vec2(0.0); bd = vec2(0.0, 1.0); bsz = vec3(1.0, 0.5, 0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cell = base + vec2(float(i), float(j));
      vec2 c, d; vec3 sz;
      opFrame(cell, layer, k, c, d, sz);
      vec2 l = vec2(dot(p - c, d), dot(p - c, vec2(-d.y, d.x))) * k;
      float rag = noise(vec2(l.y * 11.0, sz.z * 50.0));
      float ends = max(abs(l.x) + rag * 0.3 - (sz.x - sz.y), 0.0) / sz.y;
      float m = length(vec2(l.y / sz.y, ends));
      float order = hash(cell + layer * 7.31 + 2.7);
      if (phase >= 0.0) {
        float prog = (phase - order * 0.8) / 0.14;
        if ((l.x + sz.x) / (2.0 * sz.x) + rag * 0.12 > prog) continue;
      }
      if (m < 1.0) {
        if (order > best) { best = order; near = m; bc = c; bd = d; bsz = sz; }
      } else if (phase < 0.0 && best < 0.0 && m < near) {
        // Only the finished painting fills its gaps from the nearest dab: a layer still
        // being painted covers just its own strokes (spreading them made hard blocks).
        near = m; bc = c; bd = d; bsz = sz;
      }
    }
  }
  return near;
}
vec3 opColour(vec2 c, float layer, vec3 sz) {
  float x = c.x * 0.6 + (fbm3(c * 0.9 + layer * 9.0 + seedShift()) - 0.5) * 0.8;
  vec3 col = palette(x + 0.5 + layer * 0.37, true);
  // No two dabs are mixed alike: some lighter with white, some deeper.
  col = mix(col, vec3(1.0, 0.95, 0.88), max(fract(sz.z * 7.0) - 0.6, 0.0) * 1.1);
  return col * (0.72 + 0.4 * fract(sz.z * 13.0));
}
void main() {
  vec2 p = place() / u_size;
  float cycle = 10.0;
  float layer = floor(u_t / cycle);
  float phase = fract(u_t / cycle) * 1.02;
  float k = 2.6 + u_density * 2.2;
  vec2 c, d; vec3 sz;
  float m = opTop(p, layer + 1.0, k, phase, c, d, sz);
  float lay = layer + 1.0;
  float wet = 1.0;
  if (m > 8.0) {
    m = opTop(p, layer, k, -1.0, c, d, sz);
    lay = layer;
    wet = 0.4;
  }
  vec2 perp = vec2(-d.y, d.x);
  vec2 l = vec2(dot(p - c, d), dot(p - c, perp)) * k;
  float e = 1.3 / (u_res.y * u_size);
  float h0 = opH(l, sz);
  float hx = opH(l + vec2(d.x, perp.x) * e * k, sz);
  float hy = opH(l + vec2(d.y, perp.y) * e * k, sz);
  vec2 px = v_uv * u_res * (220.0 / u_res.y);
  float weave = sin(px.x * 3.14159) * sin(px.y * 3.14159);
  vec3 col = opColour(c, lay, sz) * (0.86 + 0.28 * noise(vec2(l.y * 13.0 + sz.z * 40.0, l.x * 0.7)));
  vec3 nrm = normalize(vec3(h0 - hx, h0 - hy, 0.11 / (0.4 + 0.6 * u_weight)));
  vec3 L = normalize(vec3(-0.55, 0.65, 0.5));
  float diff = dot(nrm, L);
  float spec = pow(max(0.0, dot(reflect(-L, nrm), vec3(0.0, 0.0, 1.0))), mix(14.0, 40.0, u_sharp));
  float crevice = smoothstep(0.8, 1.05, m);
  col *= (0.5 + 0.62 * diff) * (0.78 + 0.34 * h0) * (1.0 - 0.5 * crevice);
  col *= 1.0 + 0.05 * weave * (1.0 - h0 * 0.6);
  col += spec * (0.22 + 0.3 * wet) * (1.0 - crevice);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * u_strength, u_strength);
}`,
  // VHS: a worn tape played back, see-through over whatever is under it — faint scan
  // lines and grain, a noisy strip where the heads switch at the bottom, short white
  // drop-outs with tails, and now and then a creased band of torn lines with colour
  // fringes rolling up the picture.
  vhs: `
void main() {
  vec2 uv = v_uv;
  float t = u_t;
  float rowsN = 240.0;
  float row = floor(uv.y * rowsN);
  float fr = floor(t * 24.0);
  vec3 col = vec3(0.0);
  float a = 0.0;
  // Scan lines and grain: always there, barely.
  float scan = step(0.5, fract(uv.y * rowsN * 0.5)) * 0.07;
  a += scan;
  float grain = hash(floor(uv * vec2(rowsN * u_res.x / u_res.y, rowsN)) + fr * 13.1);
  float gr = smoothstep(0.82, 1.0, grain) * 0.07 * u_weight;
  col += vec3(gr); a += gr;
  // Slow bands of tape colour drifting.
  float tintN = noise(vec2(uv.y * 5.0 - t * 0.4, floor(t * 6.0) * 0.37 + u_seed));
  float tk = smoothstep(0.55, 0.9, tintN) * 0.1;
  col += mix(u_c[0], u_c[1], step(0.5, fract(tintN * 7.0))) * tk; a += tk;
  // Where the heads switch: a torn strip along the bottom.
  float hs = 1.0 - smoothstep(0.0, 0.045, uv.y);
  float hn = noise(vec2(uv.x * 14.0 + row * 2.7 + fr * 5.0, row * 0.9));
  float hk = hs * smoothstep(0.35, 0.75, hn) * 0.7;
  col += vec3(0.92, 0.95, 1.0) * hk; a += hk + hs * 0.25;
  // A crease in the tape rolls up the picture: every few seconds a strong one.
  float per = 5.0;
  float slot = floor(t / per);
  float lt = fract(t / per);
  float strong = smoothstep(0.0, 0.05, lt) * (1.0 - smoothstep(0.35, 0.5, lt)) * step(0.35 - 0.3 * u_chaos, hash(vec2(slot, u_seed + 1.0)));
  float yb = fract(lt * 1.6 + hash(vec2(slot, 4.0)));
  float dy = abs(uv.y - yb);
  float band = (1.0 - smoothstep(0.0, 0.03 + 0.05 * strong, dy)) * (0.12 + 0.88 * strong);
  float tear = noise(vec2(uv.x * 6.0 - t * 7.0 + hash(vec2(row, fr)) * 3.0, row * 0.5 + fr));
  float streak = smoothstep(0.5, 0.8, tear) * band;
  col += vec3(0.95, 0.97, 1.0) * streak * 0.8; a += streak * 0.8;
  float fringe = band * (0.5 + 0.5 * sin(uv.x * 40.0 + row * 1.3 + t * 20.0));
  col += mix(u_c[0], u_c[1], step(0.5, fract(row * 0.5))) * fringe * 0.4; a += fringe * 0.3 + band * 0.15;
  // Drop-outs: a few short white dashes with fading tails.
  float dn = hash(vec2(row, fr * 1.7 + u_seed));
  float on = step(1.0 - 0.006 * (0.4 + u_density) * (1.0 + 4.0 * strong), dn);
  float x0 = hash(vec2(row + 3.0, fr));
  float len = 0.05 + 0.2 * hash(vec2(row + 7.0, fr));
  float dx = (uv.x - x0) / len;
  float dash = on * step(0.0, dx) * (1.0 - smoothstep(0.0, 1.0, dx));
  col += vec3(dash); a += dash;
  a = clamp(a, 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(a)) * u_strength, a * u_strength);
}`,
  // Signal: a broken digital picture, in short bursts with calm between — a few slices
  // lit with red / cyan split edges, clusters of spoiled blocks (flat, striped, as lost
  // video blocks look) and hairlines; see-through, laid over what is under it.
  // Painted fall: long smears of paint dragged one way across the screen, their colours
  // sliding along the strokes; bristle ridges catch the light and the brush runs dry in places.
  paintfall: `
float pfFine(float c, float along, float k, vec2 s) {
  return fbm(vec2(c * k * 3.0, along * 0.9) + s + 7.0);
}
void main() {
  vec2 p = place() / u_size;
  float tilt = 0.45;
  vec2 q = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt)) * p;
  // Sliding along the strokes; recorded, it swings back to where it started.
  vec2 dr = drift(vec2(0.07, 0.0));
  vec2 s = seedShift();
  float k = 3.0 + 9.0 * u_density;
  float along = q.y * 0.3 + dr.x;
  float c = q.x + (fbm3(vec2(q.y * 0.7 + s.x, dr.y * 0.4)) - 0.5) * (0.25 + u_chaos * 0.9);
  float big = fbm3(vec2(c * k * 0.25, along * 0.6) + s);
  float fine = pfFine(c, along, k, s);
  vec3 col = palette(big * 1.4 + fine * 0.25, true);
  // Bristle ridges: lit on the side facing the light.
  float e = 0.15 / (k * 3.0);
  float ridge = (pfFine(c + e, along, k, s) - fine) * 4.0;
  col *= 0.72 + 0.56 * clamp(0.5 + ridge, 0.0, 1.0);
  // Where the brush ran dry the dark shows through.
  float dry = 0.5 - 0.25 * u_weight;
  float cover = smoothstep(dry - 0.12, dry + 0.06 + 0.1 * (1.0 - u_sharp),
    fbm3(vec2(c * k * 0.5, along * 1.3) + s + 3.0));
  col = mix(u_c[0] * 0.05, col, cover);
  col += vec3(1.0) * pow(clamp(ridge * 1.6, 0.0, 1.0), 4.0) * (0.1 + 0.3 * u_glow) * cover;
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Smoke veil: a soft body of smoke that rolls and curls, a few bright wisps drawn through
  // it; its colour turns from one end of the palette to the other across the screen.
  smokeveil: `
void main() {
  vec2 p = place() / u_size;
  vec2 s = seedShift();
  vec2 q = vec2(fbm3(p * 0.9 + s + drift(vec2(0.07, -0.042))), fbm3(p * 0.9 + s + vec2(4.1, 7.3) - drift(vec2(0.035))));
  vec2 r = vec2(fbm3(p * 1.3 + 2.0 * q + vec2(1.7, 9.2) + drift(vec2(0.028))),
                fbm3(p * 1.3 + 2.0 * q + vec2(8.3, 2.8) - drift(vec2(0.021))));
  float n = fbm(p * 0.9 + (1.2 + 1.8 * u_chaos) * r + s);
  // The smoke's body: soft, thicker where the field is high, with gentle light on its rolls.
  float body = smoothstep(0.42 - 0.12 * u_density, 0.85, n);
  body *= smoothstep(0.25, 0.7, fbm3(p * 0.5 + q * 0.8 + s + 2.0 + drift(vec2(-0.042, 0.0))));
  float lit = clamp((n - fbm(p * 0.9 + (1.2 + 1.8 * u_chaos) * r + s + vec2(0.04, 0.03))) * 9.0 + 0.5, 0.0, 1.0);
  // Wisps: thin bright threads where the smoke's value crosses a few levels.
  float g = n * (3.0 + 4.0 * u_density);
  float d = 0.5 - abs(fract(g) - 0.5);
  float line = exp(-d / (0.015 + 0.03 * u_weight)) * smoothstep(0.35, 0.7, n);
  float x = clamp(v_uv.x * 0.75 + (q.x - 0.5) * 0.6 + 0.12, 0.0, 1.0);
  vec3 c = palette(x, false);
  vec3 col = c * body * (0.45 + 0.9 * lit) * (0.8 + 0.6 * u_glow);
  col += mix(c, vec3(1.0), 0.5) * line * body * (0.9 + 1.0 * u_glow);
  col = 1.0 - exp(-col * 2.8);
  gl_FragColor = vec4(col * u_strength, u_strength);
}`,
  // Lightwave: two bundles of hundreds of hair-thin lines, each bundle a twisting ribbon
  // that swings across the screen — one in warm colours, one in cool.
  lightwave: `
// Each swing at its own rate (sp × …), each a whole number of turns in a recorded loop.
float lwBundle(vec2 p, float sp, float side, float k, out float along) {
  float y0 = side * 0.12 + 0.16 * sin(p.x * 1.3 + u_t * loopW(sp * 0.9) + side * 2.0)
    + 0.06 * sin(p.x * 2.9 - u_t * loopW(sp * 1.3) + side);
  float w = 0.11 + 0.07 * sin(p.x * 1.7 + u_t * loopW(sp * 0.7) + side * 1.4);
  float tw = p.x * (1.8 + u_chaos * 2.0) + u_t * loopW(sp * 1.1) * side;
  float t = u_t * loopW(sp);
  float acc = 0.0;
  along = 0.0;
  float n = floor(18.0 + 30.0 * u_density);
  float width = (0.0016 + 0.0035 * u_weight) * k;
  for (int i = 0; i < 48; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float ph = fi / n * 6.2832;
    float y = y0 + w * sin(ph + tw) * (0.65 + 0.35 * sin(ph * 3.0 + t));
    float front = 0.5 + 0.5 * cos(ph + tw);
    float d = abs(p.y - y);
    float l = width / (d + width * 0.6) * (0.25 + 0.75 * front);
    acc += l;
    along += l * fi / n;
  }
  along /= max(acc, 1e-4);
  return acc;
}
void main() {
  vec2 p = place() / u_size;
  float k = 1.0 / u_size;
  float aa, ab;
  float a = lwBundle(p, 0.35, 1.0, k, aa);
  float b = lwBundle(p + vec2(0.3, 0.0), 0.315, -1.0, k, ab);
  float glow = 0.4 + 0.8 * u_glow;
  // The first third of the palette colours the warm bundle, the last third the cool one.
  vec3 col = palette(aa / 3.0, false) * a * glow * 0.12;
  col += palette(2.0 / 3.0 + ab / 3.0, false) * b * glow * 0.12;
  col = 1.0 - exp(-col * 1.5);
  gl_FragColor = vec4(col * u_strength, u_strength);
}`,
  // Vapor: big blurred clouds of colour drifting through each other and changing shape.
  vapor: `
void main() {
  vec2 p = place() / u_size;
  vec2 s = seedShift();
  vec3 col = u_c[0] * 0.3;
  float n = 4.0 + floor(4.0 * u_density);
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi >= n) break;
    vec2 c = vec2(sin(u_t * loopW(0.12 * (0.5 + 0.13 * fi)) + fi * 2.1 + s.x), cos(u_t * loopW(0.12 * (0.4 + 0.11 * fi)) + fi * 1.3 + s.y))
      * vec2(0.55 * u_res.x / u_res.y, 0.35);
    // Each cloud changes shape: its edge is pushed in and out by slow noise.
    vec2 d = p - c;
    vec2 w = vec2(fbm3(d * 1.1 + fi * 7.0 + drift(vec2(0.06))), fbm3(d * 1.1 + fi * 3.0 + 9.0 - drift(vec2(0.048)))) - 0.5;
    d += w * (0.35 + 0.7 * u_chaos);
    float r = 0.5 + 0.18 * sin(u_t * loopW(0.096) + fi);
    float m = exp(-pow(length(d * vec2(0.8, 1.2)) / r, 2.0) * (0.9 + 1.2 * u_sharp));
    col += palette(fi / n + 0.15 * sin(u_t * loopW(0.036) + fi), true) * m * (0.5 + 0.4 * u_weight);
  }
  col = 1.0 - exp(-col * (1.0 + 0.8 * u_glow));
  gl_FragColor = vec4(col * u_strength, u_strength);
}`,
  // Paint clouds: soft clouds of colour smeared one way, as if dragged with a wide brush;
  // their ends break off in uneven steps where the brush's bristles let go.
  paintclouds: `
void main() {
  vec2 p = place() / u_size;
  float tilt = -0.6;
  vec2 q = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt)) * p;
  // The smear slides along; recorded, it comes back round to where it started.
  vec2 dr = drift(vec2(0.05, 0.0));
  vec2 s = seedShift();
  // Bands across the smear: each its own short shift along, which steps the ends.
  float bands = 14.0 + 30.0 * u_density;
  float band = floor(q.y * bands);
  float jag = (hash(vec2(band, 3.0) + s) - 0.5) * (0.08 + 0.3 * u_chaos);
  float along = q.x * 0.35 + jag - dr.x;
  float across = q.y * 1.4 - dr.y;
  float cloud = fbm3(vec2(along, across) + s);
  float cover = smoothstep(0.45 - 0.1 * u_weight, 0.62 - 0.08 * u_sharp, cloud);
  // Streaks inside the paint, along the smear.
  float streak = fbm(vec2(along * 0.6, q.y * 40.0 - dr.y * 0.6) + s + 5.0);
  vec3 c = palette(fbm3(vec2(along * 0.5, across * 0.4) + s + 11.0) * 1.6 + u_t * loopHz(0.025), true);
  vec3 col = u_c[0] * 0.04;
  // Soft inside: the colour thins toward the cloud's edge.
  float body = smoothstep(0.45, 0.85, cloud);
  col = mix(col, c * (0.55 + 0.35 * body) * (0.9 + 0.2 * streak), cover);
  col += vec3(1.0) * pow(clamp(streak - 0.5, 0.0, 1.0) * 2.0, 3.0) * cover * (0.05 + 0.2 * u_glow);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Overflow: hundreds of thin vertical streaks rising from the bottom to a jagged, rolling
  // edge, lit brightest in a column of light down the middle — as worship loops of a deep
  // blue "overflow" look. The angle knob turns it (180° hangs them from the top).
  overflow: `
void main() {
  vec2 q = place() / u_size;
  float asp = u_res.x / u_res.y;
  vec2 s = seedShift();
  float y = q.y + 0.5;
  float cols = 90.0 + 220.0 * u_density;
  float g = q.x * cols;
  float id = floor(g);
  float base = fbm3(vec2(q.x * 1.6 + s.x, 0.0) + drift(vec2(0.0, 0.154)));
  float jag = noise(vec2(id * 0.83 + s.y, 0.0) + drift(vec2(0.0, 0.31)));
  float top = 0.2 + 0.6 * base + (jag - 0.5) * (0.12 + 0.4 * u_chaos);
  float soft = 0.25 + 0.4 * u_weight;
  float fill = 1.0 - smoothstep(top - soft, top, y);
  float tip = exp(-abs(y - top) * 40.0) * step(y, top + 0.03);
  float shade = 0.55 + 0.45 * hash(vec2(id, 4.0) + s);
  float mid = exp(-q.x * q.x * (6.0 - 4.0 * u_glow));
  float k = fill * shade;
  vec3 col = mix(u_c[0], palette(0.35 + 0.4 * k, false), k);
  col += palette(1.0, false) * (mid * k * 0.55 + tip * shade * 0.35) * (0.6 + 0.6 * u_glow);
  // A faint grain of fine lines inside, as streaked pixels.
  col *= 0.9 + 0.1 * noise(vec2(g * 3.0, y * 2.0) - drift(vec2(0.0, 0.22)));
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Light pillars: soft columns of light standing in the dark, each swaying, rising and
  // falling in its own time, over a haze of fine vertical streaks.
  presence: `
void main() {
  vec2 q = place() / u_size;
  float asp = u_res.x / u_res.y;
  vec3 col = u_c[0] * 0.6;
  float n = 6.0 + floor(6.0 * u_density);
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float h = hash1(fi * 3.7);
    float cx = (h - 0.5) * asp * 0.95 + 0.08 * sin(u_t * loopW(0.3 * (0.6 + h)) + fi);
    float w = (0.025 + 0.09 * hash1(fi + 3.0)) * (0.6 + 0.8 * u_weight);
    float top = -0.1 + 0.55 * (0.5 + 0.5 * sin(u_t * loopW(0.3 * (0.4 + 0.5 * hash1(fi + 5.0))) + fi * 2.0));
    float dx = (q.x - cx) / w;
    float body = exp(-dx * dx) * (1.0 - smoothstep(-0.5, top, q.y) * 0.85);
    body *= 1.0 - smoothstep(top, top + 0.35, q.y);
    col += palette(0.3 + 0.7 * hash1(fi + 7.0), false) * body * (0.6 + 0.6 * u_glow);
  }
  float streak = noise(vec2(q.x * (120.0 + 120.0 * u_density), 0.0) + drift(vec2(0.0, 0.12)));
  col *= 0.85 + 0.3 * streak;
  col = 1.0 - exp(-col * 1.6);
  gl_FragColor = vec4(col * u_strength, u_strength);
}`,
  // Ethereal smoke: glowing threads of white smoke twisting in the dark — ridges of a
  // folded noise field, the brightest where they fold tightest.
  ether: `
void main() {
  vec2 p = place() / u_size;
  vec2 s = seedShift();
  vec2 w = vec2(fbm3(p * 1.2 + s + drift(vec2(0.08, -0.08))), fbm3(p * 1.2 + s + vec2(5.2, 1.3) - drift(vec2(0.08))));
  vec2 w2 = vec2(fbm3(p * 1.8 + 2.2 * w + vec2(1.7, 9.2) + drift(vec2(0.08))), fbm3(p * 1.8 + 2.2 * w + vec2(8.3, 2.8) - drift(vec2(0.08))));
  float n = fbm(p * (1.0 + 0.8 * u_density) + (1.0 + 1.6 * u_chaos) * w2 + s);
  float ridge = 1.0 - abs(2.0 * n - 1.0);
  float thread = pow(ridge, mix(6.0, 16.0, u_sharp));
  float mist = smoothstep(0.3, 0.9, ridge) * smoothstep(0.25, 0.7, fbm3(p * 0.7 + w + s + 3.0));
  vec3 col = palette(0.25, false) * mist * 0.5 + palette(0.7 + 0.3 * thread, false) * thread * (0.8 + 0.8 * u_weight);
  col *= smoothstep(0.2, 0.6, fbm3(p * 0.5 + s + 7.0 + drift(vec2(0.04, 0.0)))) * (0.7 + 0.6 * u_glow);
  col += u_c[0];
  col = 1.0 - exp(-col * 1.8);
  gl_FragColor = vec4(col * u_strength, u_strength);
}`,
  // Bulb wall: a wall of round bulbs; in some columns a run of lit bulbs falls down, the
  // head brightest and the tail fading, as a stage LED curtain.
  ledwall: `
void main() {
  vec2 p = (v_uv - 0.5) * vec2(u_res.x / u_res.y, 1.0) / u_size;
  vec2 s = seedShift();
  float n = 10.0 + 18.0 * u_density;
  vec2 g = p * n;
  vec2 cell = floor(g);
  vec2 f = fract(g) - 0.5;
  float hc = hash(vec2(cell.x, 3.0) + s);
  float live = step(0.3, hash(vec2(cell.x, 11.0) + s));
  float per = 6.0 + 12.0 * hash(vec2(cell.x, 7.0) + s);
  float ph = fract(cell.y / per + u_t * loopHz((2.0 + 5.0 * hc) * (0.6 + 0.8 * u_chaos) / per) + hc * 5.0);
  float len = 0.25 + 0.35 * u_weight;
  float lit = live * (1.0 - smoothstep(0.0, len, ph)) * step(0.0, ph);
  float r = length(f);
  float px = AA(g.x) + 1e-4;
  float bulb = 1.0 - smoothstep(0.32 - px, 0.36 + px, r);
  float glow = exp(-r * (7.0 - 3.0 * u_glow));
  // Each bulb's glass: a ring and a speck of light.
  float ring = 0.85 + 0.15 * sin(r * 70.0);
  float spec = exp(-length(f - vec2(-0.1, 0.1)) * 30.0);
  vec3 col = u_c[0];
  col += palette(0.15, false) * bulb * 0.07;
  col += palette(0.4 + 0.5 * lit, false) * lit * (bulb * ring + glow * 0.6);
  col += palette(1.0, false) * lit * (spec * 0.6 + bulb * smoothstep(0.2, 0.0, r) * 0.4);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Diagonal bars: wide see-through bars of colour sliding slowly across at a slant over a
  // deep gradient, overlapping into lighter tones.
  diagonals: `
void main() {
  vec2 p = place() / u_size;
  float tilt = -0.85;
  vec2 q = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt)) * p;
  vec3 col = mix(u_c[0], palette(0.3, false), smoothstep(-0.9, 0.9, p.x + p.y * 0.3) * 0.6);
  float n = 4.0 + floor(5.0 * u_density);
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float c = (fract(hash1(fi) + u_t * loopHz(0.04 * (0.5 + hash1(fi + 2.0)))) - 0.5) * 3.2;
    float w = (0.02 + 0.14 * hash1(fi + 4.0)) * (0.6 + 0.8 * u_weight);
    float d = abs(q.x - c);
    float edge = AA(q.x) + mix(0.03, 0.002, u_sharp);
    float k = 1.0 - smoothstep(w, w + edge, d);
    float along = 0.6 + 0.4 * smoothstep(-0.8, 0.8, q.y);
    col += palette(0.5 + 0.5 * hash1(fi + 6.0), false) * k * (0.22 + 0.2 * u_glow) * along;
    col += palette(1.0, false) * exp(-abs(d - w) * 120.0) * 0.12 * u_glow;
  }
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // A cross drawn in light: a bright point travels round the cross's outline leaving a
  // glowing line behind it, holds the finished cross, then lets it fade and draws again.
  crossdraw:
    CROSS +
    `
void main() {
  vec2 q = (plane() - centre(u_pos)) / (u_size * (0.6 + 0.4 * u_weight));
  float d = crossDist(q);
  float w = mix(0.006, 0.002, u_sharp);
  float line = 1.0 - smoothstep(w, w + AA(d) * 1.5, abs(d));
  float a = fract(atan(q.x, q.y - 0.05) / 6.2832 + 0.5);
  float cyc = fract(u_t * loopHz(0.06 + 0.06 * u_density));
  float prog = cyc * 1.3;
  float drawn = 1.0 - smoothstep(prog - 0.005, prog, a);
  float hold = 1.0 - smoothstep(0.88, 1.0, cyc);
  float head = exp(-abs(a - prog) * 60.0) * step(prog, 1.0);
  float halo = exp(-abs(d) * (40.0 - 25.0 * u_glow));
  float k = (line + halo * 0.35) * drawn * hold;
  float hk = head * (line * 2.0 + halo * 0.8);
  vec3 col = u_c[0] * line * drawn * hold + u_c[1] * halo * 0.35 * drawn * hold + u_c[2] * hk;
  float alpha = clamp(k + hk, 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, alpha * u_strength);
}`,
  // A pattern of small crosses in rows, waves of light passing over them and single ones
  // now and then flaring.
  crossgrid:
    CROSS +
    `
void main() {
  vec2 p = plane() / u_size * (5.0 + 10.0 * u_density);
  vec2 cell = floor(p);
  vec2 f = fract(p) - 0.5;
  float d = crossDist(f / (0.7 + 0.5 * u_weight));
  float px = AA(p.x) + 1e-4;
  float shape = 1.0 - smoothstep(0.0, px * 2.0, d);
  float h = hash(cell + seedShift());
  float wave = 0.5 + 0.5 * sin(dot(cell, vec2(0.45, 0.28)) - u_t * loopW(1.1));
  float flare = smoothstep(0.85, 1.0, sin(u_t * loopW(0.5 + h) + h * 40.0));
  float light = 0.15 + 0.6 * pow(wave, 3.0) + flare;
  float glow = exp(-max(d, 0.0) * (60.0 - 40.0 * u_glow)) * light;
  vec3 col = mix(u_c[1], u_c[0], wave) * shape * light + u_c[2] * flare * shape + u_c[1] * glow * 0.4;
  float alpha = clamp(shape * light + glow * 0.4, 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, alpha * u_strength);
}`,
  // A cross of particles: glowing specks drift scattered, gather into the shape of a cross,
  // shine there for a while and drift apart again.
  crossdust:
    CROSS +
    `
void main() {
  vec2 pl = plane();
  vec2 c0 = centre(u_pos);
  float sc = u_size * (0.6 + 0.4 * u_weight);
  float asp = u_res.x / u_res.y;
  float cyc = fract(u_t * loopHz(0.07));
  float gather = smoothstep(0.1, 0.4, cyc) * (1.0 - smoothstep(0.75, 0.98, cyc));
  float n = 40.0 + 40.0 * u_density;
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 80; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float h1 = hash1(fi * 1.7), h2 = hash1(fi * 2.9 + 1.0), h3 = hash1(fi * 4.1 + 2.0);
    // Its place on the cross: on the upright or on the beam.
    vec2 home = h1 < 0.62
      ? vec2((h2 - 0.5) * 0.06, -0.34 + h3 * 0.62)
      : vec2((h2 - 0.5) * 0.36, 0.1 + (h3 - 0.5) * 0.06);
    vec2 away = vec2((hash1(fi + 9.0) - 0.5) * asp, hash1(fi + 13.0) - 0.5) / sc
      + 0.08 * vec2(sin(u_t * loopW(0.3) + fi), cos(u_t * loopW(0.25) + fi * 1.3));
    float e = smoothstep(0.0, 1.0, clamp(gather * 1.2 - h3 * 0.2, 0.0, 1.0));
    vec2 at = mix(away, home, e) * sc + c0;
    float r = length(pl - at);
    float size = (0.003 + 0.004 * h2) * (1.0 + 0.6 * u_glow);
    float k = exp(-r * r / (size * size)) + exp(-r / (size * 4.0)) * 0.25;
    k *= 0.6 + 0.4 * sin(u_t * loopW(2.0) + fi);
    col += mix(u_c[2], u_c[0], h1) * k;
    a += k;
  }
  // The cross itself glows softly while the specks are home.
  float d = crossDist((pl - c0) / sc);
  float halo = exp(-max(d, 0.0) * 18.0) * gather * 0.35;
  col += u_c[1] * halo;
  a = clamp(a + halo, 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, a * u_strength);
}`,
  // A golden cross: polished metal with bevelled edges lit from above, a shine sweeping
  // across it now and then, and a warm glow behind.
  crossgold:
    CROSS +
    `
void main() {
  vec2 q = (plane() - centre(u_pos)) / (u_size * (0.6 + 0.4 * u_weight));
  float th = 0.045;
  float d = min(boxDist(q - vec2(0.0, -0.03), vec2(th, 0.31)), boxDist(q - vec2(0.0, 0.1), vec2(0.19, th)));
  float e = 0.002;
  float dx = min(boxDist(q + vec2(e, 0.0) - vec2(0.0, -0.03), vec2(th, 0.31)), boxDist(q + vec2(e, 0.0) - vec2(0.0, 0.1), vec2(0.19, th))) - d;
  float dy = min(boxDist(q + vec2(0.0, e) - vec2(0.0, -0.03), vec2(th, 0.31)), boxDist(q + vec2(0.0, e) - vec2(0.0, 0.1), vec2(0.19, th))) - d;
  float inside = 1.0 - smoothstep(-AA(d), AA(d), d);
  float bevel = 1.0 - smoothstep(-0.02, 0.0, d);
  vec3 nrm = normalize(vec3(-dx / e * (1.0 - bevel), -dy / e * (1.0 - bevel), 0.6));
  float lit = dot(nrm, normalize(vec3(-0.4, 0.6, 0.7)));
  float sweep = fract(u_t * loopHz(0.09)) * 3.0 - 1.5;
  float shine = exp(-pow(q.x * 0.6 + q.y - sweep, 2.0) * 90.0);
  vec3 metal = mix(u_c[2], u_c[1], smoothstep(-0.2, 0.9, lit)) + u_c[0] * pow(max(lit, 0.0), 12.0) * 0.8;
  metal *= 0.85 + 0.15 * noise(q * 60.0);
  metal += u_c[0] * shine * 0.9;
  float halo = exp(-max(d, 0.0) * (14.0 - 9.0 * u_glow)) * (0.55 + 0.1 * sin(u_t * loopW(0.7)));
  vec3 col = metal * inside + u_c[3] * halo * (1.0 - inside) * 0.7;
  float a = clamp(inside + halo * 0.7, 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, a * u_strength);
}`,
  // A turning cross: the outline of a cross spinning slowly round its upright, glowing,
  // with a fainter copy behind it giving it depth.
  crossspin:
    CROSS +
    `
void main() {
  vec2 q0 = (plane() - centre(u_pos)) / (u_size * (0.6 + 0.4 * u_weight));
  float ang = u_t * loopW(0.25 + 0.35 * u_density);
  float cw = cos(ang);
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float depth = (fi - 0.5) * 0.05 * sin(ang);
    vec2 q = vec2((q0.x - depth) / max(abs(cw), 0.04), q0.y);
    float d = crossDist(q) * max(abs(cw), 0.04);
    float w = mix(0.004, 0.0015, u_sharp);
    float line = 1.0 - smoothstep(w, w + AA(d) * 1.5, abs(d));
    float halo = exp(-abs(d) * (50.0 - 30.0 * u_glow));
    float face = 0.5 + 0.5 * abs(cw);
    float k = (line + halo * 0.4) * (i == 0 ? 1.0 : 0.45) * face;
    float fill = (1.0 - smoothstep(0.0, AA(d) * 1.5, d)) * 0.12 * abs(cw);
    col += mix(u_c[2], u_c[0], line) * k + u_c[1] * fill;
    a += k + fill;
  }
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Triangles: a grid of triangles, each lighting up and dimming as slow waves of light
  // cross the grid, with fine bright seams between them.
  trigrid: `
void main() {
  vec2 p = place() / u_size * (3.0 + 7.0 * u_density);
  vec2 sk = vec2(p.x - p.y * 0.57735, p.y * 1.1547);
  vec2 cell = floor(sk);
  vec2 f = fract(sk);
  float up = step(1.0, f.x + f.y);
  float edge = up > 0.5 ? min(min(1.0 - f.x, 1.0 - f.y), f.x + f.y - 1.0) : min(min(f.x, f.y), 1.0 - f.x - f.y);
  vec2 id = cell * 2.0 + up;
  float h = hash(id + seedShift());
  float wave = 0.5 + 0.5 * sin(dot(cell, vec2(0.5, 0.33)) * (0.6 + u_chaos) - u_t * loopW(0.8) + h * 1.5);
  float light = pow(wave, 2.0 + 2.0 * u_sharp) * (0.4 + 0.6 * h);
  vec3 col = mix(u_c[0], palette(0.3 + 0.6 * h, false), 0.25 + 0.75 * light);
  float px = AA(edge) + 1e-4;
  float seam = 1.0 - smoothstep(0.0, px * (1.5 + 2.0 * u_weight), edge);
  col += palette(1.0, false) * seam * (0.15 + 0.5 * light) * (0.5 + u_glow);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Cubes: a wall of cubes seen from a corner, as tumbling blocks — a light slowly circling
  // round changes which faces are bright.
  isocubes: `
vec4 hexCell(vec2 p) {
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  return vec4(gv, p - gv);
}
void main() {
  vec2 p = place() / u_size * (3.0 + 7.0 * u_density);
  vec4 hc = hexCell(p);
  vec2 gv = hc.xy;
  float ang = atan(gv.y, gv.x);
  // Three faces between the spokes at 90°, 210° and 330°.
  float face = ang > 1.5708 || ang < -2.618 ? 0.0 : ang < -0.5236 ? 1.0 : 2.0;
  float fa = 2.618 - face * 2.0944;
  float lightA = u_t * loopW(0.35);
  float shade = 0.35 + 0.65 * (0.5 + 0.5 * cos(lightA - fa));
  float h = hash(hc.zw + seedShift());
  vec3 col = palette(0.15 + 0.7 * shade + 0.1 * h * u_chaos, false) * (0.35 + 0.75 * shade);
  // Edges: the hexagon's rim and the three spokes.
  float hd = max(dot(abs(gv), vec2(0.5, 0.8660254)), abs(gv.x));
  float rim = abs(hd - 0.5);
  float sp = 1e3;
  for (int i = 0; i < 3; i++) {
    float a2 = 1.5708 + float(i) * 2.0944;
    vec2 dir = vec2(cos(a2), sin(a2));
    float along = dot(gv, dir);
    if (along > 0.0) sp = min(sp, abs(dir.x * gv.y - dir.y * gv.x));
  }
  float e = min(rim, sp);
  float px = AA(p.x) + 1e-4;
  float line = 1.0 - smoothstep(0.0, px * (1.0 + 2.0 * u_weight), e);
  col = mix(col, palette(1.0, false), line * (0.25 + 0.5 * u_glow));
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Low poly: flat facets of colour, each coloured from a slowly flowing gradient read at
  // its middle, lit a little differently by their tilt.
  lowpoly: `
void main() {
  vec2 p = place() / u_size * (2.5 + 5.0 * u_density);
  vec2 sk = vec2(p.x - p.y * 0.57735, p.y * 1.1547);
  vec2 cell = floor(sk);
  vec2 f = fract(sk);
  float up = step(1.0, f.x + f.y);
  vec2 mid = cell + (up > 0.5 ? vec2(2.0 / 3.0) : vec2(1.0 / 3.0));
  vec2 m = vec2(mid.x + mid.y * 0.5, mid.y * 0.866) / (2.5 + 5.0 * u_density);
  vec2 s = seedShift();
  float g = fbm3(m * (0.8 + u_chaos) + s + drift(vec2(0.06, -0.042)));
  float tiltL = hash(cell * 2.0 + up + s);
  vec3 col = palette(g * 1.3 - 0.1 + u_t * loopHz(0.018), true) * (0.75 + 0.35 * tiltL * u_weight + 0.1);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Line moiré: three sets of fine parallel lines turning slowly at their own speeds; where
  // they cross, shimmering moiré patterns bloom and fade.
  lattice: `
void main() {
  vec2 p = place() / u_size;
  vec3 col = u_c[0];
  float n = 25.0 + 40.0 * u_density;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    // Nearly the same angle for all three: their small differences make the moiré bands.
    float a = 0.4 + 0.12 * sin(u_t * loopW(0.08)) + (fi - 1.0) * (0.04 + 0.08 * u_chaos) + 0.05 * sin(u_t * loopW(0.07 * (fi + 1.0)) + fi);
    vec2 dir = vec2(cos(a), sin(a));
    float g = dot(p, dir) * n;
    float px = AA(g) + 1e-4;
    float w = 0.025 + 0.08 * u_weight;
    float line = 1.0 - smoothstep(w, w + px, abs(fract(g) - 0.5));
    line = mix(line, 2.0 * w, smoothstep(0.3, 0.8, px));
    col += palette(0.3 + fi * 0.3, false) * line * (0.45 + 0.35 * u_glow);
  }
  col *= 0.8 + 0.25 * smoothstep(1.2, 0.0, length(p));
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Square tunnel: squares inside squares flowing outward from the middle, slowly turning,
  // each ring its own colour.
  squares: `
void main() {
  vec2 p = place() / u_size;
  float a = (0.4 + 0.8 * u_chaos) * sin(u_t * loopW(0.05));
  p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
  float d = max(abs(p.x), abs(p.y));
  float n = 6.0 + 14.0 * u_density;
  float g = log(d + 0.02) * n * 0.35 - u_t * 4.0 * loopHz(0.35 / 4.0);
  float ring = floor(g);
  float f = fract(g);
  float px = AA(g) + 1e-4;
  float w = 0.04 + 0.2 * u_weight;
  float line = 1.0 - smoothstep(w, w + px, abs(f - 0.5));
  vec3 col = mix(u_c[0], palette(fract(ring * 0.25), true), 0.25 + 0.15 * f);
  col += palette(fract(ring * 0.25 + 0.5), true) * line * (0.5 + 0.5 * u_glow);
  col *= smoothstep(0.0, 0.15, d) * 0.7 + 0.3;
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  wisps: WISPS,
  icewisps: WISPS,
  signal: `
void main() {
  vec2 uv = v_uv;
  float t = u_t;
  float per = 1.7 / (0.6 + 1.3 * u_chaos);
  float slot = floor(t / per);
  float lt = t - slot * per;
  float st = hash(vec2(slot, 1.0 + u_seed)) * per * 0.5;
  float dur = 0.35 + 0.45 * hash(vec2(slot, 2.0));
  float x = (lt - st) / dur;
  float on = step(0.0, x) * step(x, 1.0);
  float env = on * sqrt(max(sin(x * 3.14159), 0.0));
  float fr = floor(t * 14.0) + slot * 31.0;
  vec3 col = vec3(0.0);
  float a = 0.0;
  // Slices of uneven height; a few of them break.
  float ys = uv.y * 7.0 + hash(vec2(fr, 5.0)) * 7.0;
  float si = floor(ys);
  float lo = si + (hash(vec2(si, fr)) - 0.5) * 0.8;
  if (ys < lo) si -= 1.0;
  float sh = hash(vec2(si, fr + 3.0));
  float sliceOn = step(0.62, sh) * env;
  float shift = (hash(vec2(si, fr + 9.0)) - 0.5) * 0.5;
  float bx = fract(uv.x * 0.5 + shift);
  float edgeR = step(bx, 0.012) + step(0.33, bx) * step(bx, 0.34);
  float edgeC = step(0.02, bx) * step(bx, 0.03) + step(0.36, bx) * step(bx, 0.368);
  float body = step(0.03, bx) * step(bx, 0.33);
  vec3 sc = palette(hash(vec2(si, slot)), true);
  col += (vec3(1.0, 0.1, 0.25) * edgeR + vec3(0.1, 0.95, 1.0) * edgeC) * sliceOn;
  a += (edgeR + edgeC) * sliceOn;
  float bodyA = body * sliceOn * 0.22 * (0.6 + 0.4 * u_weight);
  col += sc * bodyA; a += bodyA;
  // Clusters of spoiled blocks.
  vec2 grid = vec2(18.0 * u_res.x / u_res.y, 18.0) * (0.6 + 0.4 * u_density);
  vec2 blk = floor(uv * grid);
  vec2 inb = fract(uv * grid);
  float cl = noise(blk * 0.3 + fr * 3.7);
  float hit = step(0.74 - 0.1 * u_density, cl) * step(0.3, hash(blk + fr)) * env;
  float kind = hash(blk * 1.7 + fr);
  float stripes = step(0.5, fract((kind < 0.5 ? inb.x : inb.y) * (2.0 + floor(kind * 8.0))));
  vec3 bc = palette(hash(blk + slot), true);
  vec3 bcol = kind > 0.8 ? vec3(0.02) : mix(bc * 0.35, bc, kind < 0.6 ? stripes : 1.0);
  float ba = hit * (0.6 + 0.35 * u_weight);
  col = mix(col, bcol, ba); a = max(a, ba);
  // Hairlines across the whole picture.
  float hl = step(0.992, hash(vec2(floor(uv.y * u_res.y * 0.5), fr))) * (0.7 * env + 0.25 * step(0.97, hash(vec2(fr, 8.0))));
  col += vec3(hl); a += hl;
  a = clamp(a, 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(a)) * u_strength, a * u_strength);
}`,
  // A poster colour layer that moves: its gradient flows along its angle, turns, or
  // breathes into its colours the other way round.
  fill: `
void main() {
  vec2 p = (v_uv - 0.5) * vec2(u_res.x / u_res.y, 1.0);
  float c = cos(u_angle), s = sin(u_angle);
  vec2 dir = vec2(s, c);
  float along = dot(p, dir) / (abs(dir.x) * u_res.x / u_res.y + abs(dir.y)) + 0.5;
  float radial = length(p) / length(vec2(u_res.x / u_res.y, 1.0) * 0.5);
  vec3 col;
  if (u_mode < 0.5) {
    col = palette(along - u_t * 0.125, true);
  } else if (u_mode < 1.5) {
    if (u_paint > 0.5) col = palette(atan(p.x, p.y) / 6.2831853 - u_t / 14.0, true);
    else {
      float r = u_t / 14.0 * 6.2831853;
      vec2 d2 = vec2(sin(u_angle + r), cos(u_angle + r));
      col = palette(dot(p, d2) / length(vec2(u_res.x / u_res.y, 1.0)) + 0.5, false);
    }
  } else {
    float g = u_paint > 0.5 ? radial : along;
    float k = 0.5 - 0.5 * cos(u_t / 5.0 * 6.2831853);
    col = mix(palette(g, false), palette(1.0 - g, false), k);
  }
  gl_FragColor = vec4(col, 1.0);
}`,
  // ----- Worship & motion-graphics set (after a motion-design brief: Trapcode-like looks
  // drawn in one pass each, no particle loops) -----

  // Data wave: a cloth of fine dotted threads warped by a slow swell; the crests facing the
  // light shine white-violet, the troughs sink into the dark.
  datawave: `
float dwH(vec2 p, float t) {
  return (0.16 + 0.14 * u_chaos) * (fbm3(p * vec2(0.85, 1.3) + vec2(t, t * 0.6) + seedShift()) - 0.5) * 2.0
    + 0.06 * sin(p.x * 1.3 + t * 2.0);
}
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.11;
  float n = 16.0 + 30.0 * u_density;
  float e = 0.012;
  float h = dwH(p, t);
  float hx = (dwH(p + vec2(e, 0.0), t) - h) / e;
  float hy = (dwH(p + vec2(0.0, e), t) - h) / e;
  float g = (p.y + h) * n;
  float d = 0.5 - abs(fract(g) - 0.5);
  float fw = AA(g);
  float w = 0.05 + 0.08 * u_weight;
  float soft = max(mix(0.12, 0.04, u_sharp), fw * 1.2);
  float line = 1.0 - smoothstep(w, w + soft, d);
  line = mix(line, min(1.0, 2.0 * w + soft), smoothstep(0.45, 1.0, fw));
  // A sparkle running along each thread (not a grid of dots, which lined up in columns).
  float tw = 0.55 + 0.9 * noise(vec2(p.x * 38.0 + floor(g) * 7.3, floor(g) * 1.7) + seedShift());
  // Mostly dark threads; only the crests turned toward the light flare up.
  float crest = clamp(0.5 - 1.8 * hx - 1.1 * hy, 0.0, 1.0);
  crest = crest * crest * (3.0 - 2.0 * crest);
  float lit = pow(crest, 4.0);
  vec3 col = u_c[0] * 0.3 + line * tw * (u_c[1] * 0.38 + u_c[2] * 0.95 * lit);
  col += u_c[3] * line * pow(lit, 3.0) * 1.1 * tw;
  col += u_c[2] * u_glow * 0.3 * exp(-d / (w * 4.0)) * lit;
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Wave landscape: lines running toward a horizon over a slowly rolling digital terrain.
  wavescape: `
void main() {
  vec2 p = plane() / u_size;
  float t = u_t * 0.18;
  float hor = 0.22;
  vec3 col = u_c[0] * 0.2 + u_c[1] * 0.25 * exp(-abs(p.y - hor) * 9.0);
  float rows = 18.0 + 22.0 * u_density;
  float acc = 0.0;
  vec3 tint = vec3(0.0);
  for (int i = 0; i < 40; i++) {
    float fi = float(i);
    if (fi >= rows) break;
    // Row i lies at depth z (near rows first), lifted by the terrain under it.
    float z = 0.35 + fi * fi * 0.012 + fi * 0.06;
    float x = p.x * z;
    float hgt = 0.5 * sin(x * 1.3 + z * 0.9 + t) * sin(x * 0.7 - z * 1.4 + t * 0.6)
      + (0.3 + 0.4 * u_chaos) * (noise(vec2(x * 1.1, z * 0.8 - t * 0.5) + seedShift()) - 0.5);
    float y = hor - 0.42 / z + hgt * 0.32 / z;
    float d = abs(p.y - y);
    float w = (0.0012 + 0.0022 * u_weight) / z + AA(p.y) * 0.6;
    float fog = exp(-z * 0.12);
    float k = (exp(-d / w) + u_glow * 0.25 * exp(-d / (w * 6.0))) * fog;
    float hi = clamp(hgt * 1.2 + 0.5, 0.0, 1.0);
    tint += mix(u_c[1], u_c[2], hi) * k + u_c[3] * k * pow(hi, 5.0);
    acc += k;
  }
  col += tint;
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Velvet waves: a few thick soft ribbons of light gliding over each other.
  velvet: `
void main() {
  vec2 p = place() / u_size;
  float t = u_t * 0.25;
  vec3 col = u_c[0] * 0.18;
  float bands = 3.0 + floor(u_density * 2.5);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    if (fi >= bands) break;
    float f = 1.6 + fi * 0.55;
    float y = (fi - (bands - 1.0) * 0.5) * 0.11
      + 0.13 * sin(p.x * f + t * (0.6 + 0.2 * fi) + fi * 1.9)
      + (0.08 + 0.12 * u_chaos) * (fbm3(vec2(p.x * 0.6 + fi * 3.0, t * 0.2) + seedShift()) - 0.5);
    float w = 0.018 + 0.03 * u_weight;
    float d = p.y - y;
    float b = exp(-d * d / (w * w)) + (0.25 + 0.35 * u_glow) * exp(-abs(d) / (w * 4.0));
    col += palette(fi / max(bands, 1.0), true) * b * 0.8;
  }
  col = 1.0 - exp(-col * 1.5);
  gl_FragColor = vec4(col * u_strength, u_strength);
}`,
  // Gold dust: thousands of glittering specks at several depths, the near and far ones out
  // of focus, gathering in a slowly drifting cloud with warm smoke behind.
  golddust:
    MOTES +
    GOLD +
    `
void main() { gl_FragColor = goldField(0.0); }`,
  // Gold burst: the specks gathered round a bright heart that breathes.
  goldburst:
    MOTES +
    GOLD +
    `
void main() { gl_FragColor = goldField(1.0); }`,
  // Gold wave: a band of gold dust rising and rolling like a wave.
  goldwave:
    MOTES +
    GOLD +
    `
void main() { gl_FragColor = goldField(2.0); }`,
  // Ray curtain: fine vertical threads of light shimmering behind whatever is placed on it.
  raycurtain:
    CROSS +
    `
void main() {
  vec2 p = plane() / u_size;
  vec2 c = p - centre(u_pos);
  float glow = exp(-length(c * vec2(0.8, 1.0)) * (2.6 - 1.4 * u_glow));
  float n = 70.0 + 160.0 * u_density;
  float s = curtain(p, n, 0.0) + 0.7 * curtain(p + 0.13, n * 0.47, 7.0);
  float k = s * (0.25 + 0.95 * glow) * (0.7 + 0.3 * smoothstep(0.5, -0.5, p.y));
  vec3 col = mix(u_c[1], u_c[0], glow) * k + u_c[1] * glow * 0.35;
  float a = clamp(max(k, glow * 0.35), 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, a * u_strength);
}`,
  // Backlit cross: a dark cross before a burning glow, light threads falling behind it.
  crossbacklit:
    CROSS +
    `
void main() {
  vec2 pl = plane();
  vec2 q = (pl - centre(u_pos)) / (u_size * (0.6 + 0.4 * u_weight));
  float d = crossDist(q);
  float inside = 1.0 - aaStep(0.0, d);
  float r = length((q - vec2(0.0, 0.06)) * vec2(1.0, 0.85));
  float glow = exp(-r * (2.6 - 1.3 * u_glow)) * (0.92 + 0.08 * sin(u_t * 0.7));
  float s = curtain(pl / u_size, 80.0 + 140.0 * u_density, 3.0);
  vec3 col = u_c[2] * 0.6 + u_c[3] * 0.35 * smoothstep(-0.6, 0.6, pl.x);
  col += u_c[1] * glow * 1.15 + mix(u_c[1], u_c[0], glow) * s * (0.25 + 0.9 * glow);
  // The rim of the cross catches the light behind it.
  col += u_c[0] * exp(-max(d, 0.0) * 70.0) * glow * 0.8;
  col *= 1.0 - inside * 0.97;
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Neon cross: a glowing tube of light in a red haze.
  crossneon:
    CROSS +
    `
void main() {
  vec2 pl = plane();
  vec2 q = (pl - centre(u_pos)) / (u_size * (0.6 + 0.4 * u_weight));
  float d = crossDist(q);
  float hum = 0.96 + 0.04 * sin(u_t * 9.0 + sin(u_t * 2.3) * 3.0);
  float fill = 1.0 - aaStep(0.0, d);
  float tube = exp(-abs(d) * (70.0 + 60.0 * u_sharp));
  float halo = exp(-max(d, 0.0) * (13.0 - 7.0 * u_glow));
  float r = length(q);
  float haze = fbm3(pl * 2.2 + vec2(u_t * 0.04, -u_t * 0.03) + seedShift()) * exp(-r * 1.4);
  vec3 col = u_c[3] * 0.5 + u_c[2] * haze * 1.1 + u_c[2] * exp(-r * 2.0) * 0.5;
  col += u_c[1] * halo * 0.9 * hum + u_c[1] * fill * 0.85 + u_c[0] * tube * hum;
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Glass cross: a glossy bevelled cross catching a light that slowly moves, with light
  // leaks sweeping the dark behind it.
  crossglass:
    CROSS +
    `
void main() {
  vec2 pl = plane();
  vec2 q = (pl - centre(u_pos)) / (u_size * (0.6 + 0.4 * u_weight));
  float d = crossDist(q);
  float e = 0.004;
  vec2 grad = vec2(crossDist(q + vec2(e, 0.0)) - crossDist(q - vec2(e, 0.0)),
                   crossDist(q + vec2(0.0, e)) - crossDist(q - vec2(0.0, e))) / (2.0 * e);
  float bw = 0.022 + 0.02 * u_sharp;
  float bev = clamp(1.0 + d / bw, 0.0, 1.0);
  vec3 n = normalize(vec3(grad * bev * 1.6, 1.0));
  vec3 L = normalize(vec3(cos(u_t * 0.35) * 0.7, 0.45 + 0.35 * sin(u_t * 0.27), 0.75));
  float dif = max(dot(n, L), 0.0);
  float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 28.0);
  float fill = 1.0 - aaStep(0.0, d);
  vec3 face = u_c[0] * (0.25 + 0.85 * dif) + u_c[1] * spec * 1.4;
  // Behind: a dark sky and two leaks of light sweeping across it.
  vec2 dir = normalize(vec2(1.0, -0.65));
  float sweep = dot(pl, dir) - 0.9 * sin(u_t * 0.12);
  float leak = exp(-abs(sweep) * 5.0) * 0.8 + exp(-abs(sweep + 0.45) * 9.0) * 0.5;
  vec3 back = u_c[3] + u_c[2] * leak * (0.4 + 0.6 * u_glow) + u_c[0] * 0.3 * exp(-length(q) * 3.0);
  float shadow = 1.0 - 0.6 * exp(-max(d, 0.0) * 25.0);
  vec3 col = mix(back * shadow, face, fill);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, u_strength);
}`,
  // Cross of light: a cross woven from shimmering threads of light, glowing.
  crossrays:
    CROSS +
    `
void main() {
  vec2 pl = plane();
  vec2 q = (pl - centre(u_pos)) / (u_size * (0.6 + 0.4 * u_weight));
  float d = crossDist(q);
  float inside = 1.0 - smoothstep(-0.006, 0.01, d);
  float s = curtain(pl / u_size, 120.0 + 160.0 * u_density, 5.0);
  float halo = exp(-max(d, 0.0) * (14.0 - 8.0 * u_glow));
  float r = length(q - vec2(0.0, 0.06));
  float k = inside * (0.35 + 1.1 * s) + halo * 0.45 + s * 0.12 * exp(-r * 2.0);
  vec3 col = mix(u_c[2], u_c[1], halo) * k + u_c[0] * inside * s;
  float a = clamp(k, 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, a * u_strength);
}`,
  // Downpour: a torrential rain — long streaks at five depths, mist rolling near the
  // ground and drops splashing at the bottom. The angle knob slants it with the wind.
  downpour: `
void main() {
  vec2 p = place() / u_size;
  float t = u_t;
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float z = fi / 4.0;
    float nx = mix(80.0, 24.0, z) * (0.5 + 0.7 * u_density);
    float spd = mix(1.1, 2.6, z) * (0.8 + 0.4 * u_chaos);
    float len = mix(0.05, 0.16, z) * (0.6 + 0.6 * u_weight);
    float cell = len * 2.6;
    float gx = p.x * nx + fi * 7.31;
    float colm = floor(gx);
    float h = hash1(colm + fi * 31.7);
    float yy = (p.y + t * spd * (0.85 + 0.3 * h) + h * 9.0) / cell;
    float row = floor(yy);
    float fy = fract(yy);
    float keep = step(hash(vec2(colm, row + fi * 13.0)), 0.32 + 0.4 * u_density);
    float ox = (hash(vec2(colm + 3.3, row)) - 0.5) * 0.5;
    float px = AA(gx) + 1e-4;
    float w = max(mix(0.05, 0.13, z), px * 0.7);
    float fx = fract(gx) - 0.5 - ox;
    float xm = exp(-(fx * fx) / (w * w));
    float sy = fy * cell / len;
    float ym = sy < 1.0 ? smoothstep(0.0, 0.25, sy) * (1.0 - smoothstep(0.55, 1.0, sy)) : 0.0;
    float k = xm * ym * keep * mix(0.28, 0.85, z);
    col += mix(u_c[1], u_c[0], z) * k;
    a = max(a, k);
  }
  // Mist rolling along the ground.
  float mist = fbm3(p * vec2(2.0, 1.0) + vec2(t * 0.3, -t * 0.6) + seedShift()) * 0.22
    * smoothstep(0.1, -0.5, p.y);
  col += u_c[1] * mist;
  a = max(a, mist);
  // Splashes along the bottom: little rings opening and fading.
  vec2 sq = vec2(p.x * 16.0, (p.y + 0.5) * 22.0);
  vec2 sid = floor(sq);
  float sh = hash(sid + 7.0);
  float ph = fract(t * (1.2 + sh) + sh * 9.0);
  vec2 sf = (fract(sq) - 0.5) * vec2(1.0, 2.2);
  float ring = exp(-abs(length(sf) - ph * 0.45) * 30.0) * (1.0 - ph)
    * step(sh, 0.55) * smoothstep(-0.36, -0.46, p.y);
  col += u_c[2] * ring * 0.8;
  a = max(a, ring * 0.8);
  gl_FragColor = vec4(min(col, vec3(1.0)) * u_strength, clamp(a, 0.0, 1.0) * u_strength);
}`,
  // Icicles: square-cut bars of light hanging from the top at four depths, each its own
  // length (a slow wave runs along the row of tips), blue above and lit white towards the
  // tip with an ice-blue cap, in steps like pixel art. Each hangs from its own point and
  // sways a little, in its own time and to its own side — sheared, not turned, so the bars
  // stay square. A bar swung out of its column is found from the two columns either side.
  icicles: `
void main() {
  vec2 p = place() / u_size;
  float t = u_t;
  // How far below the top edge.
  float yd = 0.5 / u_size - p.y;
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float z = fi / 3.0;
    float nx = mix(46.0, 26.0, z) * (0.5 + 0.7 * u_density);
    float gx = p.x * nx + fi * 5.37;
    float first = floor(gx);
    for (int j = -2; j <= 2; j++) {
      float colm = first + float(j);
      float h = hash1(colm + fi * 31.7);
      float h2 = hash1(colm * 1.7 + fi * 11.3 + 4.0);
      float keep = step(hash1(colm * 3.3 + fi * 2.0), 0.55 + 0.4 * u_density);
      float env = fbm3(vec2(colm * 0.09 + fi * 3.1, fi * 5.0 + t * 0.02) + seedShift());
      float len = (0.16 + 0.8 * env) * (0.55 + 0.45 * h) * mix(0.8, 1.15, z)
        * (0.5 + 0.7 * u_weight);
      // The sway at the tip, in column widths; nothing at the top where it hangs.
      float sway = sin(t * (0.5 + 0.9 * h2) + h * 6.2832) * (0.4 + 1.5 * u_chaos)
        * (0.45 + 0.55 * h2);
      float lx = gx - (colm + 0.5) - sway * clamp(yd / len, 0.0, 1.0);
      float hw = 0.5 * mix(0.55, 1.05, h2);
      float m = (1.0 - aaStep(hw, abs(lx))) * (1.0 - aaStep(len, yd)) * keep;
      float v = floor(clamp(yd / len, 0.0, 1.0) * 14.0) / 14.0;
      vec3 c = mix(u_c[0], u_c[1], smoothstep(0.15, 0.75, v));
      c = mix(c, u_c[2], smoothstep(0.5, 1.0, v) * step(0.45, h2) * (0.5 + 0.5 * z));
      // The cap: a square of ice at the very tip.
      c = mix(c, u_c[3], step(len - 1.2 / nx, yd) * 0.85);
      c *= mix(0.55, 1.0, z);
      float al = m * mix(0.75, 1.0, z);
      col = col * (1.0 - al) + c * al;
      a = a * (1.0 - al) + al;
    }
  }
  gl_FragColor = overSpace(vec4(min(col, vec3(1.0)), a) * u_strength);
}`,
  // Stage beams: moving-head lights hung along the top, each beam a soft cone sweeping
  // through haze in its own rhythm and colour, a hot spot at the lamp.
  stagebeams: `
void main() {
  vec2 p = place() / u_size;
  vec2 s = seedShift();
  float t = u_t;
  float ar = u_res.x / u_res.y / u_size;
  float n = floor(3.0 + 7.0 * u_density);
  float haze = 0.55 + 0.45 * fbm3(p * 2.2 + s + drift(vec2(0.05, 0.02)));
  vec3 col = vec3(0.0);
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float h = hash1(fi * 7.1 + 3.0);
    vec2 o = vec2((fi + 0.5) / n - 0.5, 0.5 / u_size + 0.02) * vec2(ar, 1.0);
    float swing = (0.35 + 0.5 * u_chaos) * sin(t * loopW(0.25 + 0.35 * h) + h * 6.2832);
    float a = swing + (h - 0.5) * 0.4;
    vec2 d = vec2(sin(a), -cos(a));
    vec2 v = p - o;
    float along = dot(v, d);
    float side = abs(v.x * d.y - v.y * d.x);
    float w = 0.012 + along * (0.07 + 0.12 * u_weight);
    float cone = (1.0 - smoothstep(w * 0.35, w, side)) * step(0.0, along);
    float fall = exp(-along * 0.9);
    float lamp = exp(-length(v) * 38.0);
    vec3 c = palette(fi / max(n, 1.0) + h * 0.15, true);
    col += c * (cone * fall * haze * (0.55 + 0.7 * u_glow) + lamp * 1.6);
  }
  col = 1.0 - exp(-col * 1.6);
  float a = clamp(max(col.r, max(col.g, col.b)) * 1.15, 0.0, 1.0);
  gl_FragColor = overSpace(vec4(col, a) * u_strength);
}`,
  // Lasers: a fan of thin beams from the bottom centre, sweeping side to side; beams go on
  // and off in turn and leave a faint glow in the haze.
  lasers: `
void main() {
  vec2 p = place() / u_size;
  float t = u_t;
  vec2 o = vec2(0.0, -0.5 / u_size - 0.02);
  float n = floor(8.0 + 16.0 * u_density);
  float sweep = 0.55 * sin(t * loopW(0.35)) + 0.25 * sin(t * loopW(0.9) + 1.0) * u_chaos;
  float spread = 1.2 + 0.8 * u_chaos;
  float haze = 0.6 + 0.4 * fbm3(p * 3.0 + seedShift() + drift(vec2(0.04, 0.03)));
  vec2 v = p - o;
  float r = length(v);
  float ang = atan(v.x, v.y);
  vec3 col = vec3(0.0);
  for (int i = 0; i < 24; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float h = hash1(fi * 3.7 + 1.0);
    float a = spread * ((fi + 0.5) / n - 0.5) + sweep;
    float dist = abs(sin(ang - a)) * r;
    float w = 0.0012 + 0.0025 * u_weight;
    float core = exp(-dist / w);
    float halo = exp(-dist / (w * 9.0)) * 0.25 * u_glow;
    // On and off in turn: each beam lit for part of every cycle.
    float on = smoothstep(0.0, 0.08, sin(t * loopW(1.2) - fi * 0.7 + h * 3.0) + 0.35);
    col += palette(fi / n, true) * (core + halo) * on * haze * step(0.0, dot(v, vec2(sin(a), cos(a))));
  }
  col += vec3(1.0) * exp(-r * 30.0) * 0.8;
  col = 1.0 - exp(-col * 1.4);
  float a = clamp(max(col.r, max(col.g, col.b)) * 1.2, 0.0, 1.0);
  gl_FragColor = overSpace(vec4(col, a) * u_strength);
}`,
  // Equalizer: a row of bars bouncing to an unheard song — lit in steps like a mixing desk,
  // coloured from the bottom up, taller in the middle, with a faint mirror below.
  equalizer: `
void main() {
  vec2 uv = v_uv;
  float t = u_t;
  float nb = floor(16.0 + 48.0 * u_density);
  float id = floor(uv.x * nb);
  float fx = fract(uv.x * nb);
  float h1 = hash1(id * 1.3 + 2.0);
  float h2 = hash1(id * 2.9 + 7.0);
  float beat = abs(sin(t * loopW(1.1 + 1.6 * h1) + h2 * 6.2832));
  float wob = abs(sin(t * loopW(2.3 + 2.0 * h2) + h1 * 6.2832));
  float mid = 1.0 - pow(abs(uv.x - 0.5) * 2.0, 1.5) * (0.5 + 0.3 * u_chaos);
  float base = 0.12 + 0.4 * u_weight;
  float lvl = clamp((0.08 + 0.75 * (0.6 * beat + 0.4 * wob) * mid) * (0.6 + 0.7 * u_weight), 0.03, 0.95);
  float y = (uv.y - base * 0.25) / (1.0 - base * 0.25);
  float bar = (1.0 - aaStep(0.42 + 0.1 * u_sharp, abs(fx - 0.5))) * step(0.0, y);
  float steps = 18.0 + 14.0 * u_sharp;
  float seg = step(0.22, fract(y * steps));
  float lit = bar * seg * step(y, lvl);
  // The mirror: the same bars upside down below the line, faded.
  float my = -y;
  float mirror = (1.0 - aaStep(0.42 + 0.1 * u_sharp, abs(fx - 0.5))) * step(0.0, my) * step(my, lvl * 0.35)
    * seg * (1.0 - my / max(lvl * 0.35, 0.01)) * 0.35;
  vec3 c = palette(clamp(y / 0.95, 0.0, 1.0), false);
  vec3 col = c * (lit + mirror) * (0.9 + 0.5 * u_glow);
  float top = exp(-abs(y - lvl) * 120.0) * bar * 0.6 * u_glow;
  col += c * top;
  float a = clamp(lit + mirror + top, 0.0, 1.0);
  gl_FragColor = overSpace(vec4(min(col, vec3(1.0)), a) * u_strength);
}`,
  // Anamorphic streaks: the long blue lines of a cinema lens — bright points drifting
  // slowly, each drawn out sideways into a thin streak, with faint ghosts.
  anamorphic: `
void main() {
  vec2 p = place() / u_size;
  float ar = u_res.x / u_res.y / u_size;
  float t = u_t;
  float n = floor(2.0 + 6.0 * u_density);
  vec3 col = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float h = hash1(fi * 5.3 + 1.0);
    float h2 = hash1(fi * 2.1 + 9.0);
    // Across the frame and back, slowly: a whole number of trips in a recorded loop.
    float x = (0.5 * sin(t * loopW(0.05 + 0.08 * h) + h2 * 6.2832)) * ar * 0.9;
    float y = (h2 - 0.5) * 0.8 + 0.05 * sin(t * loopW(0.11) + h * 6.0);
    vec2 d = p - vec2(x, y);
    float thin = 0.002 + 0.006 * u_weight;
    float streak = exp(-abs(d.y) / thin) * exp(-abs(d.x) / (0.25 + 0.6 * h));
    float core = exp(-length(d * vec2(1.0, 1.0)) * 60.0);
    float line = exp(-abs(d.y) / (thin * 0.5)) * 0.12;
    float ghost = exp(-length(p + vec2(x, y) * 0.6) * 22.0) * 0.25;
    float pulse = 0.75 + 0.25 * sin(t * loopW(0.7 + h) + h * 9.0);
    vec3 c = palette(h, true);
    col += (c * (streak + line) * (0.7 + 0.8 * u_glow) + mix(c, vec3(1.0), 0.7) * core * 1.5 + c * ghost) * pulse;
  }
  col = 1.0 - exp(-col * 1.5);
  float a = clamp(max(col.r, max(col.g, col.b)) * 1.1, 0.0, 1.0);
  gl_FragColor = overSpace(vec4(col, a) * u_strength);
}`,
  // Raindrops on glass: small beads that come and go, and big drops sliding down in jerks,
  // leaving a trail of beads; each drop lit on one side and dark on the other.
  raindrops: `
float rdDrop(vec2 d, float r) {
  return 1.0 - smoothstep(r * 0.75, r, length(d * vec2(1.0, 0.85)));
}
void main() {
  vec2 p = place() / u_size;
  float t = u_t;
  vec2 s = seedShift();
  float shape = 0.0;
  float lit = 0.0;
  // Beads: one in each cell of a fine grid, fading in and out in their own time.
  vec2 g = p * (6.0 + 10.0 * u_density) + s;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  vec3 h = hash3(vec3(id, 7.0));
  vec2 bd = f - (h.xy - 0.5) * 0.6;
  float life = 0.5 + 0.5 * sin(t * loopW(0.15 + 0.3 * h.z) + h.x * 6.2832);
  float br = (0.1 + 0.2 * h.z) * (0.6 + 0.6 * u_weight) * smoothstep(0.2, 0.6, life);
  float bead = rdDrop(bd, br);
  shape = max(shape, bead);
  lit = max(lit, bead * clamp(0.5 - (bd.x + bd.y) / max(br, 0.001), 0.0, 1.0));
  // Sliders: columns with one big drop each, coming down in jerks.
  float ncol = 5.0 + 7.0 * u_density;
  float cx = p.x * ncol + s.x;
  float ci = floor(cx);
  vec3 ch = hash3(vec3(ci, 3.0, 1.0));
  float fall = fract(t * loopHz(0.06 + 0.1 * ch.x) + ch.y);
  // Jerky: it stops and goes, as drops do on glass.
  float jerk = fall + 0.04 * sin(fall * 40.0 + ch.z * 6.0) * u_chaos;
  float top = 0.5 / u_size;
  float y = top + 0.1 - jerk * (2.0 * top + 0.2);
  float wx = (fract(cx) - 0.5) - 0.12 * sin(p.y * 9.0 + ch.z * 6.0);
  vec2 dd = vec2(wx / ncol * 6.0, p.y - y);
  float rr = (0.05 + 0.04 * ch.z) * (0.6 + 0.6 * u_weight);
  float big = rdDrop(dd * vec2(1.0, 0.8), rr) * step(ch.z, 0.85);
  // Its trail: little beads left behind, above it.
  float above = p.y - y;
  float trailBand = (1.0 - smoothstep(0.004, 0.012, abs(dd.x) * 0.5)) * step(0.0, above) * exp(-above * 3.0);
  float tb = fract(above * 30.0) - 0.5;
  float trail = rdDrop(vec2(dd.x, tb / 30.0), 0.006 + 0.004 * u_weight) * trailBand * step(ch.z, 0.85);
  shape = max(shape, max(big, trail));
  lit = max(lit, big * clamp(0.6 - (dd.x + dd.y) / max(rr, 0.001), 0.0, 1.0));
  vec3 col = mix(u_c[2], u_c[1], 0.5) * shape * 0.5 + u_c[0] * lit * 0.9;
  float a = clamp(shape * 0.55 + lit * 0.4, 0.0, 1.0);
  gl_FragColor = overSpace(vec4(min(col, vec3(1.0)), a) * u_strength);
}`,
  // Sky lanterns: paper lanterns rising slowly at three depths, swaying, each glowing warm
  // inside with a soft halo and its flame trembling. Each lantern climbs its own column
  // from below the frame to above it, a whole number of times in a recorded loop, so the
  // loop's last moment is its first.
  lanterns: `
void main() {
  vec2 p = place() / u_size;
  float t = u_t;
  float top = 0.5 / u_size;
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float z = fi / 2.0;
    float sc = mix(9.0, 4.0, z) * (0.7 + 0.6 * u_density);
    float cx = p.x * sc + fi * 3.7;
    float id = floor(cx);
    float fx = fract(cx) - 0.5;
    for (int j = 0; j < 2; j++) {
      float fj = float(j);
      vec3 h = hash3(vec3(id, fi + 2.0, fj + 5.0));
      float keep = step(h.z, 0.3 + 0.45 * u_density);
      float size = (0.13 + 0.06 * h.x) * (0.7 + 0.6 * u_weight) / sc;
      float rise = fract(h.y + fj * 0.5 + t * loopHz(mix(0.03, 0.07, z) * (0.7 + 0.6 * u_chaos) * (0.8 + 0.4 * h.x)));
      float y = mix(-top - size * 3.0, top + size * 3.0, rise);
      float x = ((h.x - 0.5) * 0.4 + 0.12 * sin(t * loopW(0.3 + 0.3 * h.x) + h.y * 6.2832)) / sc;
      vec2 d = vec2(fx / sc - x, p.y - y);
      // A lantern: wider at the top, a soft rounded box.
      float w = size * (0.62 + 0.25 * clamp(d.y / size + 0.5, 0.0, 1.0));
      float body = (1.0 - smoothstep(w * 0.85, w, abs(d.x))) * (1.0 - smoothstep(size * 0.85, size, abs(d.y))) * keep;
      float flick = 0.8 + 0.2 * sin(t * loopW(4.0 + 3.0 * h.y) + h.x * 9.0);
      float inner = exp(-length((d + vec2(0.0, size * 0.55)) / vec2(w, size)) * 2.2) * flick;
      float halo = exp(-length(d) / (size * (1.6 + 1.2 * u_glow))) * 0.5 * u_glow * flick * keep;
      vec3 lc = mix(u_c[1], u_c[0], inner) + u_c[2] * inner * inner * 0.6;
      float bright = mix(0.55, 1.0, z);
      col = col * (1.0 - body) + (lc * body * (0.55 + 0.6 * inner) + u_c[1] * halo) * bright;
      a = max(a, clamp(body * 0.95 + halo * 0.6, 0.0, 1.0) * bright);
    }
  }
  gl_FragColor = overSpace(vec4(min(col, vec3(1.0)), clamp(a, 0.0, 1.0)) * u_strength);
}`,
  // Ocean: rows of waves rolling towards the viewer, far ones small and pale, near ones big
  // and deep, white foam along every crest; the sky above is left open.
  ocean: `
void main() {
  vec2 p = place() / u_size;
  float t = u_t;
  vec2 s = seedShift();
  float horizon = 0.15 - 0.3 * u_density;
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float z = fi / 5.0;
    float y0 = mix(horizon, -0.55 / u_size, pow(z, 1.3));
    float amp = mix(0.008, 0.06, z) * (0.6 + 0.8 * u_weight);
    float fr = mix(22.0, 5.0, z);
    float x = p.x + fi * 1.73 + s.x * 0.01;
    float crest = y0 + amp * (sin(x * fr + t * loopW(0.35 + 0.25 * z) + fi)
      + 0.45 * sin(x * fr * 2.1 - t * loopW(0.5 + 0.2 * z) + fi * 2.0)
      + 0.25 * u_chaos * sin(x * fr * 4.3 + t * loopW(0.9) + fi * 3.0));
    float under = 1.0 - aaStep(crest, p.y);
    float depth = clamp((crest - p.y) / (amp * 4.0 + 0.04), 0.0, 1.0);
    vec3 water = mix(palette(0.7 - z * 0.6, false), u_c[0], depth * 0.8);
    float foam = exp(-abs(p.y - crest) / (0.002 + amp * 0.12)) * (0.4 + 0.6 * u_glow)
      * smoothstep(0.35, 0.8, fbm3(vec2(x * fr * 0.8, fi) + drift(vec2(0.15, 0.0))));
    vec3 c = water + u_c[3] * foam;
    col = mix(col, c, under) + u_c[3] * foam * (1.0 - under) * 0.6;
    a = max(a, max(under, foam * 0.6));
  }
  gl_FragColor = overSpace(vec4(min(col, vec3(1.0)), a) * u_strength);
}`,
  // Neon tubes: bent glass tubes of light winding across the frame, bright at the core and
  // haloed in their colour; now and then one flickers like an old sign.
  neontubes: `
void main() {
  vec2 p = place() / u_size;
  float t = u_t;
  float n = floor(2.0 + 4.0 * u_density);
  vec3 col = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float h = hash1(fi * 4.3 + 2.0);
    float y = (fi + 0.5) / n - 0.5;
    float path = y * 0.9 + (0.08 + 0.1 * u_chaos) * sin(p.x * (2.0 + 3.0 * h) + t * loopW(0.12 + 0.1 * h) + h * 6.2832)
      + 0.04 * sin(p.x * (5.0 + 4.0 * h) - t * loopW(0.2) + h * 3.0);
    float d = abs(p.y - path);
    vec2 g = lineGlow(d, 0.004 + 0.008 * u_weight);
    // A flicker: a few dark blinks, each tube in its own time.
    float k = floor(t * loopHz(9.0));
    // Recorded, the blinks repeat each loop: the last moment's blink is the first one's.
    if (u_loop > 0.0) k = mod(k, floor(loopHz(9.0) * u_loop + 0.5));
    float blink = step(0.06 + 0.05 * u_chaos, hash1(k * 1.31 + fi * 17.0));
    float on = mix(1.0, blink, step(0.7, h));
    vec3 c = palette(fi / n + h * 0.2, true);
    col += (mix(c, vec3(1.0), 0.55) * g.x + c * g.y * 1.2) * on;
  }
  col = 1.0 - exp(-col * 1.5);
  float a = clamp(max(col.r, max(col.g, col.b)) * 1.15, 0.0, 1.0);
  gl_FragColor = overSpace(vec4(col, a) * u_strength);
}`,
};

// ---------- The one context ----------

interface Gl {
  gl: WebGLRenderingContext;
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /**
   * Hand-over: the finished picture is passed to the block's canvas without copying
   * (OffscreenCanvas → ImageBitmap → a "bitmaprenderer" canvas). Copying it with drawImage
   * made the browser wait for the graphics chip on every frame — measured on a big
   * full-screen window it took 85% of the time and the editor stuttered. Phones without
   * OffscreenCanvas WebGL (iOS before 17) still copy.
   */
  handover: boolean;
  programs: Partial<
    Record<ShaderKind, { prog: WebGLProgram; loc: Record<string, WebGLUniformLocation | null> }>
  >;
}
let shared: Gl | null = null;
let broken = false;
/**
 * The Stage app (apps/stage) drives an LED wall: it must never stand still because Windows
 * asks for less motion, nor draw the wall softer to save a phone's battery.
 */
let stage = false;
const STAGE_BUDGET = 2_800_000;
export function stageEngine() {
  stage = true;
}

function context(): Gl | null {
  if (shared || broken) return shared;
  const opts: WebGLContextAttributes = {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    powerPreference: stage ? 'high-performance' : 'low-power',
  };
  try {
    let canvas: HTMLCanvasElement | OffscreenCanvas | null = null;
    let gl: WebGLRenderingContext | null = null;
    let handover = false;
    if (
      typeof OffscreenCanvas !== 'undefined' &&
      typeof ImageBitmapRenderingContext !== 'undefined'
    ) {
      try {
        const off = new OffscreenCanvas(1, 1);
        gl = off.getContext('webgl', opts) as WebGLRenderingContext | null;
        if (gl) {
          canvas = off;
          handover = true;
        }
      } catch {
        gl = null;
      }
    }
    if (!gl) {
      const el = document.createElement('canvas');
      el.width = MAX_SIDE;
      el.height = MAX_SIDE;
      gl = el.getContext('webgl', { ...opts, preserveDrawingBuffer: true });
      canvas = el;
    }
    if (!gl || !canvas) {
      broken = true;
      return null;
    }
    // The phone may take the context back (memory, background): start again next frame.
    (canvas as HTMLCanvasElement).addEventListener('webglcontextlost', (e: Event) => {
      e.preventDefault();
      shared = null;
    });
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    shared = { gl, canvas, programs: {}, handover };
    return shared;
  } catch {
    broken = true;
    return null;
  }
}

const UNIFORMS = [
  'u_res',
  'u_t',
  'u_loop',
  'u_c',
  'u_n',
  'u_strength',
  'u_density',
  'u_weight',
  'u_sharp',
  'u_chaos',
  'u_seed',
  'u_angle',
  'u_size',
  'u_mode',
  'u_paint',
  'u_glow',
  'u_pos',
  'u_bg',
  'u_lines',
  'u_bend',
];

/** Kinds whose shader didn't compile here: not tried again every frame (that alone lags). */
const failed = new Set<ShaderKind>();

function program(g: Gl, kind: ShaderKind) {
  const have = g.programs[kind];
  if (have) return have;
  if (failed.has(kind)) throw new Error('shader failed before');
  const { gl } = g;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const prog = gl.createProgram()!;
  try {
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERTEX));
    // Smooth edges where the phone can measure them (nearly all can: WebGL 1's derivatives).
    const ext = gl.getExtension('OES_standard_derivatives')
      ? '#extension GL_OES_standard_derivatives : enable\n'
      : '';
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, ext + COMMON + FRAGMENTS[kind]));
    gl.bindAttribLocation(prog, 0, 'a');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
  } catch (e) {
    failed.add(kind);
    throw e;
  }
  const loc: Record<string, WebGLUniformLocation | null> = {};
  for (const u of UNIFORMS) loc[u] = gl.getUniformLocation(prog, u);
  const p = { prog, loc };
  g.programs[kind] = p;
  return p;
}

/** '#rrggbb' or a computed 'rgb(…)' / 'color(srgb …)' to 0…1 red, green, blue. */
export function parseColor(c: string): [number, number, number] | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(c.trim());
  if (hex) {
    const n = Number.parseInt(hex[1]!, 16);
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const rgb = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(c);
  if (rgb) return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255];
  const srgb = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(c);
  if (srgb) return [Number(srgb[1]), Number(srgb[2]), Number(srgb[3])];
  return null;
}

/** The block's own colours (the ministry's --live-a/b/c), read through a probe element. */
function ownColors(el: Element): [number, number, number][] {
  // The colours are defined on .living-bg itself, so the probe wears that class.
  const probe = document.createElement('i');
  probe.className = 'living-bg';
  probe.style.display = 'none';
  el.appendChild(probe);
  const out: [number, number, number][] = [];
  for (const v of ['--live-a', '--live-c', '--live-b']) {
    probe.style.color = `var(${v}, #888)`;
    const c = parseColor(getComputedStyle(probe).color);
    if (c) out.push(c);
  }
  probe.remove();
  return out.length ? out : [[0.9, 0.3, 0.2]];
}

/** The colours each kind uses when the block gives none of its own. */
const MARBLE = ['#f3f0ea', '#d8d2c8', '#6f6a64', '#c9a24a'];
const OWN_DEFAULTS: Partial<Record<ShaderKind, string[]>> = {
  // Deep navy → royal blue → cyan → ice: the depth-lines look.
  depthlines: ['#050b2e', '#1d4ed8', '#38bdf8', '#e0f2fe'],
  // Wire near, wire far, horizon glow.
  wiremesh: ['#22d3ee', '#6366f1', '#a855f7'],
  // Bold impasto: purple, red, orange-yellow, blue.
  oilpaint: ['#5b21b6', '#e11d48', '#f59e0b', '#1d4ed8'],
  // Tape chroma: red and cyan fringes.
  vhs: ['#ff3b5c', '#22d3ee'],
  marble: MARBLE,
  // Dark ember → orange → gold → white heat.
  flames: ['#3b0a00', '#b45309', '#f59e0b', '#fff3c4'],
  // Violet → red → orange → yellow, as a painted fur background.
  fur: ['#6d28d9', '#e11d48', '#f97316', '#facc15'],
  // Neon violet, magenta, cyan.
  topo: ['#a855f7', '#ec4899', '#22d3ee', '#6366f1'],
  // Core, glow, rays.
  sun: ['#fffbe8', '#ffd166', '#ff9f43'],
  sunburst: ['#ffcf66', '#ff8a3d'],
  halo: ['#fff6d8', '#ffd38a'],
  // Electric blue → violet → cyan, as glowing data waves.
  wavelines: ['#2563eb', '#7c3aed', '#22d3ee'],
  // Blue at the top, violet, red at the bottom: the speed-lines look.
  tunnel: ['#2563eb', '#8b5cf6', '#ff2d55'],
  lightfall: ['#ff4fd8', '#8b5cf6', '#3b82f6'],
  risers: ['#22d3ee', '#a855f7', '#ff4f7b', '#60a5fa'],
  // Grid near, grid far, horizon glow.
  synthgrid: ['#ff2bd6', '#7c3aed', '#22d3ee'],
  nebula: ['#1e1b4b', '#7c3aed', '#ec4899', '#22d3ee'],
  // Lit tops, shaded undersides.
  clouds: ['#ffffff', '#b9c8e6'],
  // Deep water, light.
  caustics: ['#0e7490', '#a5f3fc'],
  // Bolt, sky flash.
  lightning: ['#c4b5fd', '#6366f1'],
  stainedglass: ['#b91c1c', '#1d4ed8', '#f59e0b', '#15803d'],
  // The cross, its halo, the rays.
  crossglow: ['#fffdf2', '#ffd98a', '#ffb45e'],
  datawave: ['#05010f', '#3b0f8c', '#8b5cf6', '#f5ecff'],
  wavescape: ['#07021a', '#4c1d95', '#a78bfa', '#f5f3ff'],
  velvet: ['#1e0b4b', '#6d28d9', '#4f46e5', '#a855f7'],
  golddust: ['#7a4a10', '#e8b04a', '#fff3c4', '#5a3608'],
  goldburst: ['#7a4a10', '#f0b84e', '#fff6d6', '#6b4210'],
  goldwave: ['#7a4a10', '#e8b04a', '#fff3c4', '#4a2c06'],
  raycurtain: ['#fff1e6', '#ff4f7b'],
  crossbacklit: ['#ffe8d6', '#ff3d6e', '#22041a', '#6d28d9'],
  crossneon: ['#fffbe0', '#ffd84d', '#c0141f', '#2a0306'],
  crossglass: ['#8b5cf6', '#f5ecff', '#f472b6', '#0d0522'],
  crossrays: ['#ffffff', '#ffe9a8', '#ff9f43'],
  downpour: ['#e2ecff', '#8fa9cc', '#ffffff'],
  // Deep blue at the top, blue, the white of the lit tips, the ice-blue cap.
  icicles: ['#1e3fae', '#3b82f6', '#eaf6ff', '#5fd0f5'],
  stagebeams: ['#7dd3fc', '#c084fc', '#f472b6', '#fde68a'],
  lasers: ['#22ff88', '#22d3ee', '#a855f7', '#ff3d6e'],
  equalizer: ['#22d3ee', '#a855f7', '#ff4f7b', '#fde68a'],
  anamorphic: ['#4fa8ff', '#9ad7ff', '#ffffff', '#6d5bff'],
  raindrops: ['#ffffff', '#bcd7ff', '#5b7fa8'],
  lanterns: ['#ffd27a', '#ff8a3d', '#fff3d0', '#c2410c'],
  ocean: ['#031a3a', '#0e4f8a', '#3fb6d8', '#eafcff'],
  neontubes: ['#ff2bd6', '#22d3ee', '#fde047', '#a855f7'],
  // Darkness, deep blue, light blue: light grazing a dark cloth.
  threadwave: ['#0b1e6b', '#2563eb', '#9bd4ff'],
  particlewave: ['#1d4ed8', '#22d3ee', '#e0f7ff'],
  // The thin-film sheen over the chrome.
  liquidmetal: ['#7c3aed', '#22d3ee', '#f0abfc', '#fde68a'],
  curtains: ['#2563eb', '#a855f7', '#ec4899', '#22d3ee'],
  shards: ['#22d3ee', '#a855f7', '#ff4f7b', '#fbbf24'],
  // Navy, royal blue, cyan, pale blue.
  fluted: ['#0a1a4f', '#1d4ed8', '#22d3ee', '#bfe9ff'],
  dust: ['#fff3d6', '#ffd9a0', '#ffffff'],
  swarm: ['#22d3ee', '#a855f7', '#f0abfc', '#60a5fa'],
  // Core, arms, dust between them, young blue stars.
  galaxy: ['#fff4d6', '#8fb4ff', '#c084fc', '#67e8f9'],
  starfield: ['#ffffff', '#bcd4ff', '#ffe2b8'],
  // Light bands, dark bands, the air, the ring.
  planet: ['#f4c38a', '#8a4b2a', '#7cc4ff', '#e9d8b8'],
  garland: ['#ffe2a6', '#ffb347', '#ff8a5c', '#fff1d0'],
  // The star, its halo and rays, the far glow.
  bethlehem: ['#fffdf2', '#ffe08a', '#8fb4ff'],
  xmassnow: ['#ffffff', '#dbeafe'],
  candles: ['#ffb347', '#ff8a3d', '#ffd98a', '#fff1c9'],
  // From deep ember to the white-hot core of each wisp.
  wisps: ['#c2410c', '#ff7a18', '#ffc46b', '#fff6e0'],
  icewisps: ['#1e40af', '#2f9bff', '#8ee8ff', '#f0fdff'],
  // Deep blue (also what shows where the brush ran dry), cyan, magenta, violet.
  paintfall: ['#0b1a5c', '#22d3ee', '#d946ef', '#7c3aed'],
  // Fire orange into rose and violet across the screen.
  smokeveil: ['#ff6a1a', '#ff2d6f', '#a23cff', '#4b2bd6'],
  // Warm bundle (orange to gold), cool bundle (cyan to blue).
  lightwave: ['#ff5a1f', '#ffcf5a', '#22d3ee', '#3b5bff'],
  vapor: ['#3b0a7a', '#8b3dff', '#e04cf0', '#ff8ad8'],
  paintclouds: ['#1d2b8f', '#ff6aa2', '#ffb347', '#7dd3fc'],
  overflow: ['#020818', '#0b3bb5', '#1f8bff', '#9ff0ff'],
  presence: ['#030a1c', '#1d4ed8', '#38bdf8', '#e0f2fe'],
  ether: ['#000000', '#5b6475', '#cfd6e4', '#ffffff'],
  ledwall: ['#0a0503', '#ff7a1a', '#ffd37a', '#fff4dc'],
  diagonals: ['#06123a', '#0b3bb5', '#2f7bff', '#8fc2ff'],
  crossdraw: ['#ffffff', '#ffd27a', '#ff8a3d'],
  crossgrid: ['#ffd27a', '#ff8a3d', '#ffffff'],
  crossdust: ['#fff6d6', '#ffd27a', '#ff9f43'],
  crossgold: ['#fff3c4', '#e8b64a', '#8a5a12', '#ffe9a8'],
  crossspin: ['#ffffff', '#7dd3fc', '#6366f1'],
  trigrid: ['#070b1f', '#3b2bd6', '#22d3ee', '#f0abfc'],
  isocubes: ['#0b1030', '#2563eb', '#60a5fa', '#e0f2fe'],
  lowpoly: ['#1e1b4b', '#7c3aed', '#db2777', '#f59e0b'],
  lattice: ['#03040c', '#22d3ee', '#a855f7', '#f0f9ff'],
  squares: ['#05010f', '#7c3aed', '#ec4899', '#fde68a'],
};

// ---------- One block ----------

class Painter {
  params: ShaderParams;
  colors: [number, number, number][] = [];
  last = -1;
  held = false;
  /**
   * How far into its animation it is, in its own seconds: the clock adds each tick's time
   * times the speed. Changing the speed then carries on from where it is (multiplying the
   * clock by the speed made the picture leap to another moment at every step of the slider).
   */
  phase = Math.random() * 40;
  private ctx: CanvasRenderingContext2D | null = null;
  private bitmap: ImageBitmapRenderingContext | null = null;
  width = 0;
  height = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly clip: HTMLElement,
    params: ShaderParams,
  ) {
    // The block's canvas takes the finished picture as it is (hand-over), or copies it.
    if (context()?.handover) this.bitmap = canvas.getContext('bitmaprenderer');
    else this.ctx = canvas.getContext('2d');
    this.params = params;
    this.setParams(params);
  }

  setParams(p: ShaderParams) {
    this.params = p;
    const list = p.colors.map(parseColor).filter((c): c is [number, number, number] => !!c);
    const own = OWN_DEFAULTS[p.kind];
    this.colors = list.length ? list : own ? own.map((c) => parseColor(c)!) : ownColors(this.clip);
    // Kinds that use their colours by place (marble's veins, the sun's core and rays) take
    // the missing ones from their own set.
    if (
      own &&
      (p.kind === 'marble' ||
        p.kind === 'sun' ||
        p.kind === 'sunburst' ||
        p.kind === 'halo' ||
        p.kind === 'clouds' ||
        p.kind === 'caustics' ||
        p.kind === 'lightning' ||
        p.kind === 'crossglow' ||
        p.kind === 'datawave' ||
        p.kind === 'wavescape' ||
        p.kind === 'velvet' ||
        p.kind === 'golddust' ||
        p.kind === 'goldburst' ||
        p.kind === 'goldwave' ||
        p.kind === 'raycurtain' ||
        p.kind === 'crossbacklit' ||
        p.kind === 'crossneon' ||
        p.kind === 'crossglass' ||
        p.kind === 'crossrays' ||
        p.kind === 'downpour' ||
        p.kind === 'icicles' ||
        p.kind === 'stagebeams' ||
        p.kind === 'lasers' ||
        p.kind === 'equalizer' ||
        p.kind === 'anamorphic' ||
        p.kind === 'raindrops' ||
        p.kind === 'lanterns' ||
        p.kind === 'ocean' ||
        p.kind === 'neontubes' ||
        p.kind === 'galaxy' ||
        p.kind === 'planet' ||
        p.kind === 'bethlehem' ||
        p.kind === 'xmassnow' ||
        p.kind === 'wisps' ||
        p.kind === 'icewisps' ||
        p.kind === 'paintfall' ||
        p.kind === 'smokeveil' ||
        p.kind === 'lightwave' ||
        p.kind === 'vapor' ||
        p.kind === 'paintclouds' ||
        p.kind === 'overflow' ||
        p.kind === 'presence' ||
        p.kind === 'ether' ||
        p.kind === 'ledwall' ||
        p.kind === 'diagonals' ||
        p.kind === 'crossdraw' ||
        p.kind === 'crossgrid' ||
        p.kind === 'crossdust' ||
        p.kind === 'crossgold' ||
        p.kind === 'crossspin' ||
        p.kind === 'trigrid' ||
        p.kind === 'isocubes' ||
        p.kind === 'lowpoly' ||
        p.kind === 'lattice' ||
        p.kind === 'squares')
    )
      while (this.colors.length < own.length)
        this.colors.push(parseColor(own[this.colors.length]!)!);
    this.last = -1;
  }

  resize() {
    const w = this.canvas.offsetWidth;
    const h = this.canvas.offsetHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const lite = getQuality() === 'lite';
    const res = RES[this.params.kind];
    // Sharpness wanted (picture pixels per page pixel), never under its floor.
    const floor = (res >= 0.4 ? 1 : 0.75) * (lite ? 0.8 : 1);
    let k = recordingFull
      ? Math.max(floor, density(res) * Math.min(3, recordingScale || dpr))
      : Math.max(floor, density(res) * dpr) * (lite ? 0.75 : 1);
    // A slow phone draws everything smaller for a while (`adapt`, not under 60 %).
    if (!recordingFull) k *= adapt;
    const budget = recordingFull
      ? BUDGET_RECORDING
      : stage
        ? STAGE_BUDGET
        : res >= 0.6 && !lite
          ? BUDGET_CRISP
          : BUDGET_SOFT;
    k = Math.min(k, Math.sqrt(budget / (w * h)));
    this.width = Math.max(1, Math.round(w * k));
    this.height = Math.max(1, Math.round(h * k));
    if (this.canvas.width !== this.width) this.canvas.width = this.width;
    if (this.canvas.height !== this.height) this.canvas.height = this.height;
    this.last = -1;
  }

  /** One more picture, `dt` seconds after the last (the clock's way of drawing). */
  step(dt: number) {
    this.phase += dt * this.params.speed;
    this.draw(this.phase, true);
  }

  /** The picture `seconds` in (a recording's way), or exactly at `seconds` when `own`. */
  draw(seconds: number, own = false) {
    if (!this.ctx && !this.bitmap) return;
    if (!this.width) this.resize();
    if (!this.width) return;
    const g = context();
    if (!g) return;
    const { gl } = g;
    if (gl.isContextLost()) return;
    let p;
    try {
      p = program(g, this.params.kind);
    } catch (e) {
      if (import.meta.env.DEV) console.error('shader', this.params.kind, e);
      return;
    }
    const q = this.params;
    // Hand-over: the off-screen picture is exactly this block's size. Copying: the shared
    // canvas grows to the biggest block (pictures are drawn in its bottom left corner).
    if (g.handover && (g.canvas.width !== this.width || g.canvas.height !== this.height)) {
      g.canvas.width = this.width;
      g.canvas.height = this.height;
    } else if (!g.handover && (g.canvas.width < this.width || g.canvas.height < this.height)) {
      g.canvas.width = Math.max(g.canvas.width, this.width);
      g.canvas.height = Math.max(g.canvas.height, this.height);
    }
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(p.prog);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const c = this.colors;
    const flat = new Float32Array(12);
    for (let i = 0; i < 4; i++) {
      const col = c[Math.min(i, c.length - 1)]!;
      flat.set(col, i * 3);
    }
    gl.uniform2f(p.loc.u_res!, this.width, this.height);
    gl.uniform1f(p.loc.u_t!, own ? seconds : seconds * q.speed);
    // Recorded loops: their length in the same time, so motions can come round exactly.
    gl.uniform1f(p.loc.u_loop!, own || !recordingLoop ? 0 : recordingLoop * q.speed);
    gl.uniform3fv(p.loc.u_c!, flat);
    gl.uniform1f(p.loc.u_n!, c.length);
    gl.uniform1f(p.loc.u_strength!, Math.min(1, q.strength));
    gl.uniform1f(p.loc.u_density!, q.density);
    gl.uniform1f(p.loc.u_weight!, q.weight);
    gl.uniform1f(p.loc.u_sharp!, q.sharp);
    gl.uniform1f(p.loc.u_chaos!, q.chaos);
    gl.uniform1f(p.loc.u_seed!, q.seed);
    gl.uniform1f(p.loc.u_angle!, (q.angle * Math.PI) / 180);
    gl.uniform1f(p.loc.u_size!, q.size);
    // Sun and halo: mode 1 = drifting.
    gl.uniform1f(p.loc.u_mode!, q.kind === 'sun' || q.kind === 'halo' ? (q.drift ? 1 : 0) : q.mode);
    // Silk and hologram: own colours change how they paint.
    gl.uniform1f(
      p.loc.u_paint!,
      q.kind === 'silk' || q.kind === 'holo' ? (q.colors.length ? 1 : 0) : q.paint,
    );
    gl.uniform1f(p.loc.u_glow!, q.glow);
    gl.uniform2f(p.loc.u_pos!, q.x, 1 - q.y);
    gl.uniform1f(p.loc.u_lines!, q.lines);
    gl.uniform1f(p.loc.u_bend!, q.bend);
    // The colour of space (alpha 0 = none chosen: the effect stays see-through).
    const bg = q.bg ? parseColor(q.bg) : null;
    gl.uniform4f(p.loc.u_bg!, bg?.[0] ?? 0, bg?.[1] ?? 0, bg?.[2] ?? 0, bg ? 1 : 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (g.handover && this.bitmap) {
      this.bitmap.transferFromImageBitmap((g.canvas as OffscreenCanvas).transferToImageBitmap());
      return;
    }
    if (!this.ctx) return;
    // The drawing sits at the bottom left of the shared canvas.
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.ctx.drawImage(
      g.canvas,
      0,
      g.canvas.height - this.height,
      this.width,
      this.height,
      0,
      0,
      this.width,
      this.height,
    );
  }
}

// ---------- The shared clock ----------

const painters = new Set<Painter>();
let frame = 0;

const standing = () =>
  !stage &&
  (getMotion() === 'off' ||
    getQuality() === 'still' ||
    (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches));

// ---------- Keeping up with the machine ----------

/**
 * How much of each kind's resolution is drawn now (1 = as designed), and how much longer
 * between frames (1 = 24 a second). The engine times its own drawing: a machine that can't
 * keep up — a computer whose Telegram draws without the graphics chip ("software"
 * graphics: old or blocked drivers, remote desktop), or a weak phone — gets smaller
 * pictures first (soft effects look the same), then fewer frames, so editing stays smooth.
 * A machine that keeps up easily climbs back to full quality.
 */
// Not remembered between sessions: one slow start (a shader compiling, a sheet opening)
// used to leave every later session blurry. Each session starts sharp and steps down if needed.
let adapt = 1;
/** While a poster is recorded its shaders are drawn at full resolution. */
let recordingFull = false;
/** The recording's own scale (its pixels per page pixel), so its shaders are drawn at its size. */
let recordingScale = 0;
/** The loop being recorded, in seconds (0 = none: drawn live). */
let recordingLoop = 0;
let slowGap = 1;
/**
 * Drawing easily at full sharpness: the clock runs at 60 pictures a second instead of 30
 * (smooth, like a video). The first thing given up when drawing gets slow.
 */
let fast = false;
let slowTicks = 0;
let easyTicks = 0;
/** Drawing time a tick may take (ms) before it counts as slow: the rest is for the page. */
const BUDGET_MS = 10;

function resizeAll() {
  for (const p of painters) p.resize();
}

/** When the page last got a frame (the gap to the next one shows a busy graphics chip). */
let lastFrame = 0;

/**
 * `spent`: how long this tick's drawing took here. `frameGap`: the time since the page's
 * previous frame — the graphics chip's work isn't in `spent` (the picture is handed over
 * without waiting for it), but a busy chip makes frames come late, which this does see.
 */
function judge(spent: number, frameGap: number) {
  // At 60 a second a tick must leave the page more room than at 30; frames coming slower
  // than ~40 a second (60 mode) or ~22 a second (30 mode) count as slow too.
  const late = frameGap > (fast ? 25 : 45);
  if (spent > (fast ? BUDGET_MS * 0.6 : BUDGET_MS) || late) {
    easyTicks = 0;
    // Two slow ticks in a row (one alone may be a shader being compiled).
    if (++slowTicks < 2) return;
    slowTicks = 0;
    if (fast) fast = false;
    else if (adapt > SCALE_MIN) {
      adapt = stepScale(adapt, true);
      resizeAll();
    } else slowGap = Math.min(2.5, slowGap * 1.3);
  } else if (spent < BUDGET_MS * 0.35 && frameGap < 21) {
    slowTicks = 0;
    // Easy for a while: first back to full sharpness, then (a few seconds more) 60 a second.
    const full = slowGap === 1 && adapt >= 1;
    if (++easyTicks < (full ? 90 : 240)) return;
    easyTicks = 0;
    if (slowGap > 1) slowGap = Math.max(1, slowGap / 1.3);
    else if (adapt < 1) {
      adapt = stepScale(adapt, false);
      resizeAll();
    } else if (getQuality() === 'full') fast = true;
  } else slowTicks = 0;
}

function tick(now: number) {
  frame = 0;
  if (!painters.size) return;
  const before = lastFrame;
  lastFrame = now;
  const lite = getQuality() === 'lite';
  const gap = (1000 / (lite ? 20 : fast ? 60 : 30)) * slowGap;
  const html = document.documentElement;
  if (!document.hidden && !(lite && html.dataset.scrolling)) {
    const still = standing();
    const t0 = performance.now();
    let drew = false;
    for (const p of painters) {
      if (p.held) continue;
      if (p.clip.hasAttribute('data-off') && p.last >= 0) continue;
      if (still || p.clip.closest('.motion-still')) {
        if (p.last < 0) {
          p.draw(6);
          p.last = now;
        }
        continue;
      }
      // Sped up, it is drawn more often (up to 36 a second): fast movement stays smooth
      // instead of jumping from picture to picture.
      const quick = lite || fast ? 1 : Math.min(1.5, Math.max(1, p.params.speed));
      // A couple of ms early is on time: frames arrive a little unevenly (60 a second
      // would otherwise often skip to 30).
      if (now - p.last < gap / quick - 2) continue;
      // After a pause (off screen, another tab) it carries on, without leaping ahead.
      const dt = p.last < 0 ? 0 : Math.min(0.25, (now - p.last) / 1000);
      p.last = now;
      p.step(dt);
      drew = true;
    }
    // A long gap is a pause (another tab, the phone asleep), not slowness.
    const frameGap = before && now - before < 250 ? now - before : 0;
    if (drew) judge(performance.now() - t0, frameGap);
  }
  frame = requestAnimationFrame(tick);
}

function start(p: Painter) {
  painters.add(p);
  if (!frame) frame = requestAnimationFrame(tick);
}
function stop(p: Painter) {
  painters.delete(p);
  if (!painters.size && frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
}

/** Recording: draws the shader canvases inside `root` as they are `seconds` in. */
export function seekShaders(root: Element, seconds: number) {
  for (const p of painters) if (root.contains(p.clip)) p.draw(seconds);
}
/**
 * Recording: stops (or restarts) their clock while it steps them, and draws them at the
 * recording's own `scale` (its pixels per page pixel) instead of the screen's.
 */
export function holdShaders(root: Element, hold: boolean, scale = 0, loop = 0) {
  recordingFull = hold;
  recordingScale = hold ? scale : 0;
  recordingLoop = hold ? loop : 0;
  // Copying (older iPhones): the shared canvas grew for the recording — back to its usual
  // size, so it doesn't keep a picture of up to 2048 × 2048 in memory (it grows again if needed).
  const g = shared;
  if (!hold && g && !g.handover && (g.canvas.width > 1024 || g.canvas.height > 1024)) {
    g.canvas.width = MAX_SIDE;
    g.canvas.height = MAX_SIDE;
  }
  for (const p of painters)
    if (root.contains(p.clip)) {
      p.held = hold;
      p.resize();
    }
}

/**
 * A shader effect filling its (positioned) parent. With `bare` it doesn't wrap itself in
 * a `.living-clip` (the caller already has one, as LivingLayer does).
 */
export function ShaderEffect({
  params,
  preview,
  bare,
  behind,
  place,
}: {
  params: ShaderParams;
  preview?: boolean;
  bare?: boolean;
  /** Under the content of a block that doesn't position its children (see `skin-host`). */
  behind?: boolean;
  /** A box and blend of its own (a layer of an own effect, see placeStyle). */
  place?: CSSProperties;
}) {
  const clip = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const painter = useRef<Painter | null>(null);
  const quality = useEffectQuality();
  const unlimited = useUnlimited();
  const key = JSON.stringify(params);

  useEffect(
    () =>
      !bare && clip.current
        ? watchOffscreen(clip.current, !unlimited && (!preview || quality !== 'full'))
        : undefined,
    [quality, preview, unlimited, bare],
  );

  useEffect(() => {
    const el = canvas.current;
    const box = (bare ? el?.closest('.living-clip') : clip.current) as HTMLElement | null;
    if (!el || !box) return;
    const p = new Painter(el, box, JSON.parse(key) as ShaderParams);
    painter.current = p;
    p.resize();
    const ro = new ResizeObserver(() => p.resize());
    ro.observe(el);
    start(p);
    return () => {
      ro.disconnect();
      stop(p);
      painter.current = null;
    };
    // Set up once per canvas; new settings are passed in below without starting again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality, bare]);

  useEffect(() => {
    const p = painter.current;
    if (!p) return;
    const next = JSON.parse(key) as ShaderParams;
    const sized = next.kind !== p.params.kind;
    p.setParams(next);
    if (sized) p.resize();
  }, [key]);

  if (quality === 'still') return null;
  const picture = <canvas ref={canvas} className="shader-canvas" />;
  if (bare) return picture;
  return (
    <span
      ref={clip}
      aria-hidden="true"
      className="living-clip living-canvas"
      style={{ ...(behind ? { zIndex: -1 } : {}), ...place }}
    >
      {picture}
    </span>
  );
}
