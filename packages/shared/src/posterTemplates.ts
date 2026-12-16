import { z } from 'zod';
import { MAX_EFFECTS, MEETING_MOTIONS, motionTuneSchema } from './motions';
import { isFontKey } from './posts';
import { MAX_LIVING_EFFECTS, livingEffectSchema } from './livingPicture';

/**
 * Poster templates (Design → Posters): a background and layers on top of it, front last —
 * pictures (PNG/WebP keep their transparency), texts filled in from the event or meeting
 * (title, date, time, place, topic or own words), colour and gradient layers (a gradient
 * can move) and effect layers (any animation, drawn over everything below it). Pictures,
 * texts and colour layers can wear effects of their own; pictures and colour layers have
 * a shape with soft edges; the poster can have a frame. Positions are relative, so one design fits the poster, the
 * home tile and the screen alike: x/y = the centre in % of the box, size in % of its
 * smaller side.
 */

const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

export const BLEND_MODES = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'soft-light',
  'hard-light',
  'color-dodge',
  'color-burn',
  'lighten',
  'darken',
  'difference',
  'luminosity',
] as const;
export type BlendMode = (typeof BLEND_MODES)[number];

/** Layer styles, as in Photoshop: drop shadow, outer glow, stroke, bevel. */
export const layerStyleSchema = z.object({
  /** Drop shadow strength (0 none … 1 strong). */
  shadow: z.number().min(0).max(1).nullish(),
  /** Outer glow colour. */
  glow: hex.nullish(),
  /** Stroke (outline) colour and width in px at poster size. */
  stroke: hex.nullish(),
  strokeWidth: z.number().min(0).max(12).nullish(),
  /** Bevel and emboss: lit from the top left. */
  bevel: z.boolean().nullish(),
});
export type LayerStyle = z.output<typeof layerStyleSchema>;

/**
 * Adjustments on a layer, as in a video editor's effects panel (Premiere: Gaussian Blur,
 * Noise, Brightness & Contrast, Lumetri saturation and hue, Black & White, Tint, Vignette),
 * plus matte (frosted) glass: the layer softened, lightened and grained as if seen through
 * frosted glass. All 0 / 1 = untouched; a layer's sublayers are adjusted with it.
 */
export const layerAdjustSchema = z.object({
  /** Gaussian blur: 0 … 1 (about 6 % of the poster's smaller side). */
  blur: z.number().min(0).max(1).nullish(),
  /** Film grain: 0 … 1. */
  grain: z.number().min(0).max(1).nullish(),
  /** Matte / frosted glass: 0 … 1. */
  frost: z.number().min(0).max(1).nullish(),
  /** 1 = as it is; 0 … 2. */
  brightness: z.number().min(0).max(2).nullish(),
  contrast: z.number().min(0).max(2).nullish(),
  saturation: z.number().min(0).max(2).nullish(),
  /** Colours turned round the colour wheel, degrees. */
  hue: z.number().int().min(-180).max(180).nullish(),
  /** Black and white: 0 … 1. */
  bw: z.number().min(0).max(1).nullish(),
  /** Warm old-photo tint: 0 … 1. */
  sepia: z.number().min(0).max(1).nullish(),
  /** Edges darkened: 0 … 1. */
  vignette: z.number().min(0).max(1).nullish(),
});
export type LayerAdjust = z.output<typeof layerAdjustSchema>;

const common = {
  id: z.string().min(1).max(24),
  /** The layer's own name in the editor's list (empty: named by what it is). */
  name: z.string().trim().max(40).nullish(),
  adjust: layerAdjustSchema.nullish(),
  hidden: z.boolean().nullish(),
  opacity: z.number().min(0).max(1).nullish(),
  blend: z.enum(BLEND_MODES).nullish(),
  /**
   * A sublayer: it belongs to the nearest layer under it that isn't one itself, and shows
   * only where that layer is — inside a cut-out's outline, a text's letters, a colour
   * layer's shape or an effect layer's box (a clipping mask, as in design programs).
   */
  clip: z.boolean().nullish(),
};
/**
 * How far and how big a layer may go: well past the poster's edges (a picture several times
 * the poster's size shows only the part inside it — the poster cuts the rest off).
 */
export const LAYER_REACH = { min: -300, max: 400, size: 2000 } as const;
const place = {
  x: z.number().min(LAYER_REACH.min).max(LAYER_REACH.max).default(50),
  y: z.number().min(LAYER_REACH.min).max(LAYER_REACH.max).default(50),
  size: z.number().min(2).max(LAYER_REACH.size).default(60),
  rotate: z.number().int().min(-180).max(180).default(0),
};

/** A layer's outline: plain, rounded corners, a circle or an oval (it fits the box). */
export const LAYER_SHAPES = ['rect', 'rounded', 'circle', 'oval'] as const;
export type LayerShape = (typeof LAYER_SHAPES)[number];
const edge = {
  shape: z.enum(LAYER_SHAPES).nullish(),
  /** Soft edges: 0 sharp … 1 fading out from the middle. */
  soft: z.number().min(0).max(1).nullish(),
};
const layerEffects = z
  .array(z.object({ kind: z.enum(MEETING_MOTIONS), tune: motionTuneSchema.nullish() }))
  .max(MAX_EFFECTS)
  .nullish();

/** How a colour layer moves: not at all, its colours slide, turn round or breathe. */
export const FILL_MOVES = ['none', 'flow', 'spin', 'pulse'] as const;
export type FillMove = (typeof FILL_MOVES)[number];

/**
 * A picture that moves on its own (poster layers): drawn by the graphics chip in a box twice
 * its size, so it can sway past its edges and light up what is round it.
 * - candle: burns like a candle flame — held at its base (the bottom of what isn't see-through),
 *   the tip sways, licks, stretches and flickers; a neon light along its edges and a warm halo.
 * - heartbeat: beats (a strong and a softer beat) and glows on every beat.
 * - glow: stays put, a neon light round its edges breathing slowly.
 * Every motion comes round exactly in a recorded loop. All amounts 0 … 1.
 */
export const PICTURE_MOTIONS = ['candle', 'heartbeat', 'glow'] as const;
export type PictureMotionKind = (typeof PICTURE_MOTIONS)[number];
const amount = z.number().min(0).max(1).nullish();
/**
 * Glowing particles round a moving picture: golden dust floating and twinkling, embers rising
 * from a flame, star glints, soft light orbs, a burst flying out on every beat, little hearts
 * rising. Several can be on at once.
 */
export const PICTURE_PARTICLES = ['gold', 'embers', 'sparkle', 'orbs', 'burst', 'hearts'] as const;
export type PictureParticle = (typeof PICTURE_PARTICLES)[number];
/** The particles a new motion starts with. */
export const PICTURE_PARTICLE_START: Record<PictureMotionKind, PictureParticle[]> = {
  candle: ['embers', 'gold'],
  heartbeat: ['burst', 'gold'],
  glow: ['sparkle'],
};
export const pictureMotionSchema = z.object({
  kind: z.enum(PICTURE_MOTIONS),
  /** 1 = as designed; 0.25 (slow) … 3 (fast). */
  speed: z.number().min(0.25).max(3).nullish(),
  /** Candle: the slow lean from side to side. */
  sway: amount,
  /** Candle: the quick flutter of the tip. */
  flicker: amount,
  /** Candle: how much taller (and thinner) the flame grows now and then. */
  stretch: amount,
  /** Candle: waves running up its edges, like licking flames. */
  lick: amount,
  /** Heartbeat: beats a minute. */
  bpm: z.number().int().min(30).max(180).nullish(),
  /** Heartbeat: how much it grows on a beat. */
  pulse: amount,
  /** Heartbeat: the second, softer beat (0 = a single beat). */
  beat2: amount,
  /** The neon light along its edges. */
  glow: amount,
  /** How wide that light spreads. */
  glowSize: amount,
  /** The wide soft light thrown round it. */
  halo: amount,
  /** Soft, blurred edges (a real flame has no sharp outline). */
  soft: amount,
  /** How much its brightness flickers or flashes with the motion. */
  bright: amount,
  /** The light's colour; none = each edge glows in the picture's own colour there. */
  color: hex.nullish(),
  /** The halo's colour; none = the light's colour. */
  color2: hex.nullish(),
  /** Glowing particles round it (none = no particles). */
  particles: z.array(z.enum(PICTURE_PARTICLES)).max(PICTURE_PARTICLES.length).nullish(),
  /** How many, how big, how much they glow and how fast they move (1 = as designed). */
  pCount: amount,
  pSize: amount,
  pGlow: amount,
  pSpeed: z.number().min(0.25).max(3).nullish(),
  /** Their colour; none = each kind's own (gold, ember orange, white glints…). */
  pColor: hex.nullish(),
});
export type PictureMotion = z.output<typeof pictureMotionSchema>;

/** Where a new motion starts: tuned to look right on its own. */
export type PictureMotionSettings = {
  [K in keyof Omit<PictureMotion, 'kind' | 'color' | 'color2' | 'particles' | 'pColor'>]-?: number;
};
export const PICTURE_MOTION_DEFAULTS: Record<PictureMotionKind, PictureMotionSettings> = {
  candle: {
    speed: 1,
    sway: 0.5,
    flicker: 0.5,
    stretch: 0.5,
    lick: 0.45,
    bpm: 64,
    pulse: 0.5,
    beat2: 0.6,
    glow: 0.65,
    glowSize: 0.45,
    halo: 0.55,
    soft: 0.4,
    bright: 0.5,
    pCount: 0.5,
    pSize: 0.5,
    pGlow: 0.6,
    pSpeed: 1,
  },
  heartbeat: {
    speed: 1,
    sway: 0,
    flicker: 0,
    stretch: 0,
    lick: 0,
    bpm: 64,
    pulse: 0.5,
    beat2: 0.6,
    glow: 0.6,
    glowSize: 0.45,
    halo: 0.4,
    soft: 0.1,
    bright: 0.5,
    pCount: 0.5,
    pSize: 0.5,
    pGlow: 0.6,
    pSpeed: 1,
  },
  glow: {
    speed: 1,
    sway: 0,
    flicker: 0,
    stretch: 0,
    lick: 0,
    bpm: 64,
    pulse: 0,
    beat2: 0,
    glow: 0.7,
    glowSize: 0.5,
    halo: 0.45,
    soft: 0.1,
    bright: 0.4,
    pCount: 0.5,
    pSize: 0.5,
    pGlow: 0.6,
    pSpeed: 1,
  },
};

export const TEXT_SOURCES = ['title', 'date', 'time', 'place', 'topic', 'custom'] as const;

/** How text can be bent (TextWarp in the poster editor). */
export const TEXT_WARPS = ['arc', 'bulge', 'wave', 'flag', 'rise'] as const;
export type TextWarp = (typeof TEXT_WARPS)[number];
export type TextSource = (typeof TEXT_SOURCES)[number];

export const posterLayerSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('image'),
    ...common,
    ...place,
    mediaId: z.number().int().positive(),
    /** Filled by the server when reading (a signed link). */
    url: z.string().max(600).nullish(),
    /**
     * The whole photo a cut-out (or a background with the people removed) was made from:
     * the eraser's "bring back" brush paints it back in. With its signed link on reading.
     */
    source: z.number().int().positive().nullish(),
    sourceUrl: z.string().max(600).nullish(),
    /** What a split made of it: the people, the text and drawings, or what was under them. */
    cut: z.enum(['people', 'graphics', 'under']).nullish(),
    style: layerStyleSchema.nullish(),
    /**
     * "cover" fills the whole box like a background photo, so it lines up the same in the
     * poster, the tile and the screen: x/y then pick the part kept in view (0–100) and
     * size zooms in (100 = just fills). "free" (default) places it like a sticker.
     */
    fit: z.enum(['free', 'cover']).nullish(),
    /** The picture's width ÷ height, so its box (and effects on it) has its exact shape. */
    ratio: z.number().min(0.05).max(20).nullish(),
    /**
     * Stretched out of its own shape: its height times this (1 = as it is; 2 = twice as
     * tall, 0.5 = half as tall for the same width). Dragged by the side handles.
     */
    stretch: z.number().min(0.1).max(10).nullish(),
    /** It has see-through parts: effects on it follow its outline. */
    cutout: z.boolean().nullish(),
    /** Effects on the picture itself (drawn inside its outline, the photo effects change it). */
    effects: layerEffects,
    /** Moves on its own: burns like a candle, beats like a heart or glows (pictures placed freely). */
    motion: pictureMotionSchema.nullish(),
    /**
     * «Living picture» effects on this picture (fire, water, wind, smoke, rain…), each in its
     * own area of it, drawn by the living-picture engine (LayerLiving in the webapp).
     */
    living: z.array(livingEffectSchema).max(MAX_LIVING_EFFECTS).nullish(),
    /**
     * A layer group: the layers combined into this picture, kept so they can be separated
     * again (each a poster layer as stored), and where this picture was when they were
     * combined (they follow it when it has been moved or resized since).
     */
    members: z.array(z.record(z.string(), z.unknown())).max(20).nullish(),
    membersAt: z.object({ x: z.number(), y: z.number(), size: z.number() }).nullish(),
    ...edge,
  }),
  z.object({
    type: z.literal('text'),
    ...common,
    ...place,
    source: z.enum(TEXT_SOURCES).default('title'),
    /** The words for "custom" (and a fallback when the event has no such field). */
    text: z.string().max(160).nullish(),
    font: z.string().max(40).refine(isFontKey, 'font').nullish(),
    color: hex.nullish(),
    align: z.enum(['left', 'center', 'right']).nullish(),
    weight: z.union([z.literal(400), z.literal(700), z.literal(900)]).nullish(),
    upper: z.boolean().nullish(),
    style: layerStyleSchema.nullish(),
    /** Effects on the words only: inside the letters, or in a soft cloud around them. */
    effects: layerEffects,
    fxIn: z.enum(['letters', 'around']).nullish(),
    /**
     * Effects in the letters: a thin border of the letters' own colour left round them
     * (default), none (the effect fills the whole letter), or over the outline too.
     */
    fxEdge: z.enum(['line', 'none', 'cover']).nullish(),
    /**
     * The words bent, as in a design program: along an arc, swelling in the middle, in a
     * wave, a waving flag, or rising; amount −1 … 1 (minus bends the other way).
     */
    warp: z.object({ kind: z.enum(TEXT_WARPS), amount: z.number().min(-1).max(1) }).nullish(),
  }),
  z.object({
    type: z.literal('fill'),
    ...common,
    x: place.x,
    y: place.y,
    rotate: place.rotate,
    /** Width and height in % of the poster (100 × 100 covers it). */
    w: z.number().min(2).max(LAYER_REACH.size).default(100),
    h: z.number().min(2).max(LAYER_REACH.size).default(100),
    paint: z.enum(['color', 'linear', 'radial']).default('linear'),
    colors: z.array(hex).min(1).max(4).default(['#e8402c', '#7a1410']),
    angle: z.number().int().min(0).max(360).default(135),
    move: z.enum(FILL_MOVES).nullish(),
    /** 1 = as designed; 0.25 (slow) … 3 (fast). */
    speed: z.number().min(0.25).max(3).nullish(),
    effects: layerEffects,
    ...edge,
  }),
  z.object({
    type: z.literal('effect'),
    ...common,
    kind: z.enum(MEETING_MOTIONS),
    tune: motionTuneSchema.nullish(),
    /** Fades out towards the poster's edges instead of being cut off (0 … 1). */
    fade: z.number().min(0).max(1).nullish(),
    /** Its box when moved or resized (centre and size in % of the poster); none = all of it. */
    x: z.number().min(LAYER_REACH.min).max(LAYER_REACH.max).nullish(),
    y: z.number().min(LAYER_REACH.min).max(LAYER_REACH.max).nullish(),
    w: z.number().min(5).max(LAYER_REACH.size).nullish(),
    h: z.number().min(5).max(LAYER_REACH.size).nullish(),
  }),
]);
export type PosterLayer = z.output<typeof posterLayerSchema>;
export type PosterLayerInput = z.input<typeof posterLayerSchema>;

export const posterBackgroundSchema = z.object({
  /** Colour, gradient, an own photo, or the event's own cover photo. */
  type: z.enum(['color', 'gradient', 'photo', 'cover']).default('gradient'),
  colors: z.array(hex).min(1).max(3).default(['#e8402c', '#7a1410']),
  angle: z.number().int().min(0).max(360).default(160),
  mediaId: z.number().int().positive().nullish(),
  url: z.string().max(600).nullish(),
  /** Darkens a photo so layers on top stand out (0 … 0.8). */
  dim: z.number().min(0).max(0.8).nullish(),
});
export type PosterBackground = z.output<typeof posterBackgroundSchema>;

/** A frame drawn round the poster on top of everything (sizes in % of its smaller side). */
export const posterFrameSchema = z.object({
  width: z.number().min(0.2).max(8).default(1.2),
  color: hex.default('#ffffff'),
  /** How far in from the poster's edge. */
  inset: z.number().min(0).max(12).default(3),
  radius: z.number().min(0).max(30).default(0),
  glow: hex.nullish(),
  /** A second thin line inside the first. */
  double: z.boolean().nullish(),
});
export type PosterFrame = z.output<typeof posterFrameSchema>;

/**
 * The layers grouped as they are drawn: each layer that stands on its own with the
 * sublayers (`clip`) that follow it. Sublayers at the very bottom have nothing to belong
 * to and stand on their own.
 */
export function layerGroups<T extends { clip?: boolean | null }>(
  layers: readonly T[],
): { base: T; subs: T[] }[] {
  const out: { base: T; subs: T[] }[] = [];
  for (const l of layers) {
    const last = out[out.length - 1];
    if (l.clip && last) last.subs.push(l);
    else out.push({ base: l, subs: [] });
  }
  return out;
}

/** How many layers a poster can have. */
export const MAX_POSTER_LAYERS = 20;

/** The windows a poster can be fitted separately for (it auto-fits all of them until then). */
export const POSTER_VARIANT_VIEWS = ['tile', 'screen', 'pinned'] as const;
export type PosterVariantView = (typeof POSTER_VARIANT_VIEWS)[number];

/** One window's own version of the design. */
export const posterVariantSchema = z.object({
  background: posterBackgroundSchema,
  layers: z.array(posterLayerSchema).max(MAX_POSTER_LAYERS),
  frame: posterFrameSchema.nullish(),
});
export type PosterVariant = z.output<typeof posterVariantSchema>;
export type PosterVariants = Partial<Record<PosterVariantView, PosterVariant>>;

export const posterVariantsSchema = z.object({
  tile: posterVariantSchema.optional(),
  screen: posterVariantSchema.optional(),
  pinned: posterVariantSchema.optional(),
});

export const posterTemplateInputSchema = z.object({
  name: z.string().trim().min(1).max(40),
  background: posterBackgroundSchema,
  layers: z.array(posterLayerSchema).max(MAX_POSTER_LAYERS),
  frame: posterFrameSchema.nullish(),
  /** Windows with a version of their own (tile, event screen, pinned card). */
  variants: posterVariantsSchema.nullish(),
  /** Made for one event: kept out of the church-wide list in Design. */
  eventOnly: z.boolean().nullish(),
});
export type PosterTemplateInput = z.input<typeof posterTemplateInputSchema>;

export interface PosterTemplate {
  id: number;
  name: string;
  background: PosterBackground;
  layers: PosterLayer[];
  frame: PosterFrame | null;
  variants: PosterVariants | null;
  eventOnly: boolean;
  mine: boolean;
}

/**
 * Slideshows (Design → animated poster → own layers → slides): a background with its layers
 * shared by every slide, and slides of their own layers, each on for `seconds` and changing
 * in with its transition. Saved church-wide like poster templates.
 */
export const SLIDE_TRANSITION_KINDS = [
  'glitch',
  'fade',
  'zoom',
  'blur',
  'slide',
  'flash',
  'cut',
] as const;
export type SlideTransitionKind = (typeof SLIDE_TRANSITION_KINDS)[number];
export const MAX_SLIDES = 12;

export const slideSchema = z.object({
  id: z.string().min(1).max(40),
  layers: z.array(posterLayerSchema).max(MAX_POSTER_LAYERS),
  seconds: z.number().min(1).max(30),
  transition: z.enum(SLIDE_TRANSITION_KINDS),
});
export type SlideInput = z.output<typeof slideSchema>;

export const slideshowInputSchema = z.object({
  name: z.string().trim().min(1).max(40),
  background: posterBackgroundSchema,
  layers: z.array(posterLayerSchema).max(MAX_POSTER_LAYERS),
  frame: posterFrameSchema.nullish(),
  slides: z.array(slideSchema).min(1).max(MAX_SLIDES),
});
export type SlideshowInput = z.input<typeof slideshowInputSchema>;

export interface SavedSlideshow {
  id: number;
  name: string;
  background: PosterBackground;
  layers: PosterLayer[];
  frame: PosterFrame | null;
  slides: SlideInput[];
  mine: boolean;
}

/** What the text layers say, taken from the event or meeting the poster is on. */
export interface PosterTexts {
  title: string;
  date: string;
  time: string;
  place: string | null;
  topic: string | null;
}
