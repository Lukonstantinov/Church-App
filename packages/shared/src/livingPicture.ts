import { z } from 'zod';

/**
 * Living pictures (Design → «Живая картина»): a still picture with gentle looping motion in
 * parts of it — stars twinkle, fire burns, water shimmers, plants sway — rendered as a video
 * whose last frame flows straight into its first, for a stage screen (ProPresenter loops it).
 *
 * Every motion repeats a whole number of times in the loop (`loopCycles`), so a loop has no
 * seam. Speed changes how many times it repeats, so it moves in small steps, never breaking
 * the loop.
 */
export const LIVING_KINDS = [
  'twinkle',
  'fire',
  'firelight',
  'sparks',
  'haze',
  'water',
  'drift',
  'sway',
  'wind',
  'shine',
  'skylight',
  'glow',
  'rays',
  /** Weather: rain streaks and snowflakes falling at three depths; shadows of clouds passing over the land. */
  'rain',
  'snow',
  'shadows',
  /** Fire and light: light from a fire glinting on water or wet stone; a small flame (candle,
   * lantern, torch); a lamp or window that only flickers; logs glowing at a fire's base. */
  'reflect',
  'flame',
  'flicker',
  'embers',
  /** Air and weather: wind made visible (dusty gust streaks), flying leaves or petals, dust
   * motes in the light, a snowstorm, ground mist. */
  'gusts',
  'leaves',
  'dust',
  'storm',
  'mist',
  /** Sky: clouds slowly changing shape, shafts of light through clouds, a shooting star. */
  'billow',
  'beams',
  'meteor',
  /** People and animals: gentle breathing, clothes, hair and wool stirring (faces stay steady). */
  'breathe',
  /** Camera: a slow zoom in and back out, depth (near and far move apart), focus moving
   * between near and far, a lens flare passing, film grain. */
  'zoom',
  'parallax',
  'focus',
  'flare',
  'grain',
  /** More: lightning flashes with a bolt; northern lights; fireflies blinking; rings spreading on
   * water; a waterfall pouring; smoke rising; birds flying across; soft bokeh lights drifting. */
  'lightning',
  'aurora',
  'fireflies',
  'ripples',
  'waterfall',
  'smoke',
  'birds',
  'bokeh',
  /** Not a motion: what is inside stays exactly as in the picture (faces, a book, sheep). */
  'still',
] as const;
export type LivingKind = (typeof LIVING_KINDS)[number];

/** The effects as the maker lists them, by what they bring to the picture. */
export const LIVING_GROUPS: { key: string; kinds: LivingKind[] }[] = [
  {
    key: 'fire',
    kinds: ['fire', 'firelight', 'reflect', 'flame', 'flicker', 'embers', 'sparks', 'smoke'],
  },
  { key: 'light', kinds: ['glow', 'rays', 'shine', 'flare', 'fireflies', 'bokeh'] },
  {
    key: 'sky',
    kinds: [
      'twinkle',
      'skylight',
      'drift',
      'billow',
      'beams',
      'meteor',
      'shadows',
      'aurora',
      'lightning',
      'birds',
    ],
  },
  {
    key: 'weather',
    kinds: ['wind', 'sway', 'gusts', 'leaves', 'dust', 'haze', 'mist', 'rain', 'snow', 'storm'],
  },
  { key: 'water', kinds: ['water', 'ripples', 'waterfall'] },
  { key: 'life', kinds: ['breathe', 'still'] },
  { key: 'camera', kinds: ['zoom', 'parallax', 'focus', 'grain'] },
];

/** Which pixels a point/plant effect touches inside its area. */
export const LIVING_FILTERS = ['any', 'cool', 'warm', 'plants'] as const;
export type LivingFilter = (typeof LIVING_FILTERS)[number];

/** How particles move: embers rise, glitter falls, dust floats. */
export const PARTICLE_MOVES = ['rise', 'fall', 'float'] as const;

export const MAX_LIVING_EFFECTS = 12;
export const LIVING_SECONDS = [5, 10, 15, 20, 30] as const;
export const LIVING_FPS = [25, 30] as const;
/** The church's stage screen first; any other size can be typed in. */
export const LIVING_SIZES = [
  { w: 2000, h: 640 },
  { w: 1920, h: 1080 },
  { w: 1080, h: 1920 },
] as const;
/** The largest side a rendered video may have (H.264 level 5.1 on a computer). */
export const LIVING_MAX_SIDE = 3840;
/** The source picture is kept sharp: up to this many bytes (a D1 row holds ~1.4 MB of it). */
export const LIVING_PICTURE_MAX_BYTES = 1_400_000;

const unit = z.number().min(0).max(1);

export const livingAreaSchema = z.object({
  x: unit,
  y: unit,
  w: z.number().min(0.02).max(1),
  h: z.number().min(0.02).max(1),
  /** Rectangle or oval; the edge fades over `soft` of its size. */
  oval: z.boolean().default(false),
  soft: unit.default(0.3),
});
export type LivingArea = z.output<typeof livingAreaSchema>;

export const livingEffectSchema = z.object({
  id: z.string().min(1).max(40),
  kind: z.enum(LIVING_KINDS),
  area: livingAreaSchema,
  /** How strong: 1 is the usual, 0 nothing, 2 double. */
  strength: z.number().min(0).max(2).default(1),
  /** Slower or faster: 1 is the usual (0.25 = four times slower, 3 = three times faster). */
  speed: z.number().min(0.25).max(3).default(1),
  /** Hidden for a moment without losing its settings. */
  off: z.boolean().default(false),
  filter: z.enum(LIVING_FILTERS).default('any'),
  /** Particles: colour, how many, how big, which way. */
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#ffb050'),
  count: z.number().int().min(4).max(80).default(40),
  size: z.number().min(0.5).max(4).default(1.4),
  move: z.enum(PARTICLE_MOVES).default('rise'),
  /** Drift / wind / shine direction in degrees (0 = to the right, 90 = down). */
  angle: z.number().min(0).max(360).default(0),
  /** Points of light: how bright a point must stand out to twinkle (0 = all, 1 = only the brightest). */
  pick: unit.default(0.3),
});
export type LivingEffect = z.output<typeof livingEffectSchema>;
export type LivingEffectInput = z.input<typeof livingEffectSchema>;

/** Colour grades: whole-picture looks, each one a variant that can be rendered. */
export const LIVING_GRADES = [
  'none',
  'golden',
  'dawn',
  'evening',
  'night',
  'warm',
  'cool',
  'tealorange',
  'film',
  'vivid',
  'mono',
] as const;
export type LivingGradeName = (typeof LIVING_GRADES)[number];

export interface GradeValues {
  /** Stops of light (−1…1). */
  exposure: number;
  /** −1…1 */
  contrast: number;
  /** −1 (grey)…1 */
  saturation: number;
  /** −1 (blue)…1 (orange) */
  warmth: number;
  /** −1 (green)…1 (magenta) */
  tint: number;
  /** Colour of the shadows and of the highlights, as [r,g,b] shifts (−0.2…0.2). */
  shadows: [number, number, number];
  highlights: [number, number, number];
  /** Darker corners, 0…1. */
  vignette: number;
}

const NEUTRAL: GradeValues = {
  exposure: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  tint: 0,
  shadows: [0, 0, 0],
  highlights: [0, 0, 0],
  vignette: 0,
};

/** What each grade does, made for photos (gold and skin stay natural). */
export const GRADE_PRESETS: Record<LivingGradeName, GradeValues> = {
  none: NEUTRAL,
  golden: {
    ...NEUTRAL,
    exposure: 0.08,
    contrast: 0.1,
    saturation: 0.12,
    warmth: 0.45,
    highlights: [0.05, 0.02, -0.04],
    vignette: 0.2,
  },
  dawn: {
    ...NEUTRAL,
    exposure: 0.05,
    contrast: -0.05,
    saturation: -0.05,
    warmth: 0.1,
    tint: 0.25,
    shadows: [0.02, 0, 0.05],
    highlights: [0.05, 0.02, 0.03],
  },
  evening: {
    ...NEUTRAL,
    exposure: -0.2,
    contrast: 0.15,
    saturation: 0.05,
    warmth: 0.3,
    tint: 0.15,
    shadows: [0, 0, 0.06],
    highlights: [0.06, 0.02, -0.02],
    vignette: 0.35,
  },
  night: {
    ...NEUTRAL,
    exposure: -0.55,
    contrast: 0.2,
    saturation: -0.3,
    warmth: -0.5,
    shadows: [-0.02, 0, 0.06],
    vignette: 0.45,
  },
  warm: { ...NEUTRAL, warmth: 0.3, saturation: 0.05 },
  cool: { ...NEUTRAL, warmth: -0.3, contrast: 0.05 },
  tealorange: {
    ...NEUTRAL,
    contrast: 0.15,
    saturation: 0.1,
    shadows: [-0.04, 0.02, 0.05],
    highlights: [0.06, 0.02, -0.04],
  },
  film: {
    ...NEUTRAL,
    contrast: -0.12,
    saturation: -0.2,
    warmth: 0.1,
    shadows: [0.04, 0.03, 0.05],
    highlights: [0.02, 0.01, -0.02],
    vignette: 0.25,
  },
  vivid: { ...NEUTRAL, contrast: 0.15, saturation: 0.35, exposure: 0.04 },
  mono: { ...NEUTRAL, saturation: -1, contrast: 0.2, vignette: 0.3 },
};

export const livingGradeSchema = z.object({
  preset: z.enum(LIVING_GRADES).default('none'),
  /** Own fine-tuning on top of the preset. */
  exposure: z.number().min(-1).max(1).default(0),
  contrast: z.number().min(-1).max(1).default(0),
  saturation: z.number().min(-1).max(1).default(0),
  warmth: z.number().min(-1).max(1).default(0),
});
export type LivingGrade = z.output<typeof livingGradeSchema>;

/** A grade's final values: the preset, then the own fine-tuning added. */
export function gradeValues(g: LivingGrade): GradeValues {
  const p = GRADE_PRESETS[g.preset];
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  return {
    ...p,
    exposure: clamp(p.exposure + g.exposure),
    contrast: clamp(p.contrast + g.contrast),
    saturation: clamp(p.saturation + g.saturation),
    warmth: clamp(p.warmth + g.warmth),
  };
}

export const livingPictureInputSchema = z.object({
  name: z.string().trim().min(1).max(40),
  pictureId: z.number().int().positive().nullable(),
  width: z.number().int().min(320).max(LIVING_MAX_SIDE),
  height: z
    .number()
    .int()
    .min(320 / 4)
    .max(LIVING_MAX_SIDE),
  seconds: z.number().int().min(5).max(60),
  /** cover = the picture fills the frame (cut to its shape); contain = the whole picture shows,
   * the rest filled with the colour of its edges — a tall poster keeps its top and bottom words. */
  fit: z.enum(['cover', 'contain']).optional(),
  fps: z.number().int().min(20).max(60),
  effects: z.array(livingEffectSchema).max(MAX_LIVING_EFFECTS),
  grade: livingGradeSchema,
  /** Other grades to render as variants of the same loop. */
  variants: z.array(z.enum(LIVING_GRADES)).max(LIVING_GRADES.length).default([]),
});
export type LivingPictureInput = z.input<typeof livingPictureInputSchema>;
export type LivingPictureDoc = z.output<typeof livingPictureInputSchema>;

export interface SavedLivingPicture extends LivingPictureDoc {
  id: number;
  pictureUrl: string | null;
  mine: boolean;
}

/**
 * How many times a motion repeats in the loop: its own rhythm (times a second) × the speed ×
 * the loop's length, as a whole number (at least once) — so the loop has no seam.
 */
export function loopCycles(perSecond: number, speed: number, seconds: number): number {
  return Math.max(1, Math.round(perSecond * speed * seconds));
}
