/**
 * One-tap starting points for living pictures: each recipe adds a few effects placed where
 * the picture itself shows them (stars found in the sky, the fire found by its colour…).
 * Everything stays editable afterwards; a recipe is never a separate kind of picture.
 */
import {
  MAX_LIVING_EFFECTS,
  livingEffectSchema,
  type LivingArea,
  type LivingEffect,
  type LivingEffectInput,
  type LivingKind,
} from '@church/shared';
import type { PictureFacts } from './livingPicture';

export const RECIPES = [
  'auto',
  'night',
  'stars',
  'sunny',
  'garden',
  'water',
  'holy',
  'gold',
] as const;
export type Recipe = (typeof RECIPES)[number];

export const RECIPE_ICONS: Record<Recipe, string> = {
  auto: '✨',
  night: '🔥',
  stars: '✨',
  sunny: '☀️',
  garden: '🌿',
  water: '🌊',
  holy: '🙏',
  gold: '🏛',
};

export const KIND_ICONS: Record<LivingKind, string> = {
  twinkle: '✨',
  fire: '🔥',
  firelight: '🕯',
  sparks: '🎇',
  haze: '〰️',
  water: '🌊',
  drift: '☁️',
  sway: '🌴',
  wind: '🍃',
  shine: '💫',
  skylight: '☀️',
  glow: '🌟',
  rays: '🌅',
  rain: '🌧',
  snow: '❄️',
  shadows: '⛅',
  reflect: '🪞',
  flame: '🕯️',
  flicker: '💡',
  embers: '🪵',
  gusts: '💨',
  leaves: '🍂',
  dust: '✨',
  storm: '🌨',
  mist: '🌫',
  billow: '☁️',
  beams: '🌤',
  meteor: '☄️',
  breathe: '🫁',
  zoom: '🔍',
  parallax: '🎞',
  focus: '🎯',
  flare: '🌞',
  grain: '📽',
  lightning: '⚡',
  aurora: '🌌',
  fireflies: '🪲',
  ripples: '💧',
  waterfall: '🏞',
  smoke: '💭',
  birds: '🕊',
  bokeh: '🔆',
  still: '🛑',
};

let seq = 0;
const newId = () => `e${Date.now().toString(36)}${(seq++).toString(36)}`;

/**
 * An area moved and cut to lie inside the picture. Areas found round a fire or a person at
 * the picture's edge stick out of it; unchecked, one such area made the whole recipe fail.
 */
export function fitArea(a: LivingArea): LivingArea {
  const ok = (v: number, d: number) => (Number.isFinite(v) ? v : d);
  let x = ok(a.x, 0);
  let y = ok(a.y, 0);
  let w = ok(a.w, 1);
  let h = ok(a.h, 1);
  // The part outside is cut off (left/top), then the rest kept within the frame.
  if (x < 0) {
    w += x;
    x = 0;
  }
  if (y < 0) {
    h += y;
    y = 0;
  }
  w = Math.min(1, Math.max(0.02, w));
  h = Math.min(1, Math.max(0.02, h));
  x = Math.min(1 - w, x);
  y = Math.min(1 - h, y);
  return {
    x,
    y,
    w: Math.min(w, 1 - x),
    h: Math.min(h, 1 - y),
    oval: !!a.oval,
    soft: Math.min(1, Math.max(0, ok(a.soft, 0.3))),
  };
}

/** A new effect with its usual settings (the area can be changed by dragging). */
export function makeEffect(kind: LivingKind, over: Partial<LivingEffectInput> = {}): LivingEffect {
  const area = fitArea({ ...DEFAULT_AREA[kind], ...(over.area as Partial<LivingArea>) });
  return livingEffectSchema.parse({
    id: newId(),
    kind,
    ...DEFAULTS[kind],
    ...over,
    area,
  });
}

const box = (x: number, y: number, w: number, h: number, oval = false, soft = 0.3): LivingArea => ({
  x,
  y,
  w,
  h,
  oval,
  soft,
});

/** Where an effect starts when added by hand: the part of a picture it usually belongs to. */
const DEFAULT_AREA: Record<LivingKind, LivingArea> = {
  twinkle: box(0, 0, 1, 0.45, false, 0.15),
  fire: box(0.42, 0.45, 0.16, 0.35),
  firelight: box(0.2, 0.35, 0.6, 0.65, true, 0.6),
  sparks: box(0.4, 0.15, 0.2, 0.55),
  haze: box(0.42, 0.25, 0.16, 0.3, true, 0.6),
  water: box(0.3, 0.7, 0.4, 0.2, false, 0.4),
  drift: box(0, 0, 1, 0.4, false, 0.25),
  sway: box(0.05, 0.05, 0.25, 0.6, false, 0.35),
  wind: box(0, 0.5, 1, 0.5, false, 0.3),
  shine: box(0.3, 0.15, 0.4, 0.6, false, 0.3),
  skylight: box(0, 0, 1, 0.45, false, 0.35),
  glow: box(0.3, 0.2, 0.4, 0.6, true, 0.6),
  rays: box(0.25, 0, 0.5, 1, true, 0.4),
  rain: box(0, 0, 1, 1, false, 0.05),
  snow: box(0, 0, 1, 1, false, 0.05),
  shadows: box(0, 0.3, 1, 0.7, false, 0.3),
  reflect: box(0.3, 0.7, 0.4, 0.25, true, 0.5),
  flame: box(0.47, 0.4, 0.03, 0.1, false, 0.05),
  flicker: box(0.4, 0.3, 0.2, 0.3, true, 0.5),
  embers: box(0.42, 0.65, 0.16, 0.15, true, 0.5),
  gusts: box(0, 0.4, 1, 0.6, false, 0.3),
  leaves: box(0, 0, 1, 1, false, 0.05),
  dust: box(0.2, 0, 0.6, 1, false, 0.3),
  storm: box(0, 0, 1, 1, false, 0.05),
  mist: box(0, 0.5, 1, 0.5, false, 0.35),
  billow: box(0, 0, 1, 0.45, false, 0.3),
  beams: box(0.1, 0, 0.8, 0.9, false, 0.3),
  meteor: box(0, 0, 1, 0.4, false, 0.05),
  breathe: box(0.42, 0.35, 0.16, 0.5, true, 0.4),
  zoom: box(0, 0, 1, 1, false, 0.02),
  parallax: box(0, 0, 1, 1, false, 0.02),
  focus: box(0, 0, 1, 1, false, 0.02),
  flare: box(0, 0, 1, 1, false, 0.02),
  grain: box(0, 0, 1, 1, false, 0.02),
  lightning: box(0, 0, 1, 0.75, false, 0.1),
  aurora: box(0, 0, 1, 0.55, false, 0.3),
  fireflies: box(0, 0.35, 1, 0.65, false, 0.2),
  ripples: box(0.25, 0.7, 0.5, 0.28, true, 0.4),
  waterfall: box(0.42, 0.1, 0.16, 0.75, false, 0.25),
  smoke: box(0.4, 0.05, 0.2, 0.6, false, 0.3),
  birds: box(0, 0.05, 1, 0.4, false, 0.1),
  bokeh: box(0, 0, 1, 1, false, 0.1),
  still: box(0.4, 0.3, 0.2, 0.4, true, 0.4),
};

const DEFAULTS: Partial<Record<LivingKind, Partial<LivingEffectInput>>> = {
  twinkle: { filter: 'cool' },
  sparks: { color: '#ffa040', count: 46, move: 'rise' },
  water: { angle: 0, strength: 0.8 },
  drift: { angle: 0, speed: 0.6 },
  sway: { strength: 0.8 },
  wind: { angle: 0 },
  shine: { angle: 20, filter: 'any' },
  skylight: { filter: 'cool', angle: 0 },
  glow: { color: '#ffd27a' },
  rays: { color: '#ffd27a', strength: 0.8 },
  // Angles are the way things fall or travel: 90° straight down, 100° slanting a little.
  rain: { color: '#dbe4f0', count: 50, size: 1, angle: 100 },
  snow: { color: '#ffffff', count: 36, size: 1.4, angle: 90 },
  shadows: { angle: 0 },
  reflect: { color: '#ffb060', angle: 0 },
  flicker: { speed: 1 },
  gusts: { color: '#e8d6b8', angle: 0 },
  leaves: { color: '#c8862e', count: 14, size: 1.6, angle: 10 },
  dust: { color: '#fff0d0', count: 30, size: 1, angle: 0 },
  storm: { color: '#f4f8ff', count: 70, size: 1.3, angle: 135 },
  mist: { color: '#d4dce6', angle: 0, speed: 0.8 },
  billow: { speed: 0.8 },
  beams: { color: '#fff0c8', angle: 70, strength: 0.8 },
  meteor: { color: '#e6efff', size: 1.4 },
  breathe: { strength: 1 },
  zoom: { strength: 1 },
  parallax: { angle: 0 },
  focus: { strength: 0.8 },
  flare: { color: '#ffd6a0', strength: 0.8 },
  grain: { strength: 0.6 },
  lightning: { color: '#dfe6ff', size: 1.4 },
  aurora: { color: '#4dffb0' },
  fireflies: { color: '#d8ff6a', count: 26, size: 1.6 },
  ripples: { count: 12, size: 1.4, strength: 0.9 },
  waterfall: { color: '#f2f8ff' },
  smoke: { color: '#c9c9cf', angle: 270, strength: 0.8 },
  birds: { color: '#1c1c24', count: 10, size: 1.4, angle: 0 },
  bokeh: { color: '#ffd9a0', count: 18, size: 1.6, angle: 300, strength: 0.7 },
};

const around = (a: LivingArea, grow: number, oval = true, soft = 0.6): LivingArea => {
  const w = Math.min(1, a.w * grow);
  const h = Math.min(1, a.h * grow);
  return box(
    Math.max(0, Math.min(1 - w, a.x + a.w / 2 - w / 2)),
    Math.max(0, Math.min(1 - h, a.y + a.h / 2 - h / 2)),
    w,
    h,
    oval,
    soft,
  );
};

/** The fire and what it does round it: flames, light on the ground, heat haze, sparks. */
function fireSet(hot: LivingArea): LivingEffect[] {
  return [
    makeEffect('fire', { area: around(hot, 1.15, false, 0.25) }),
    makeEffect('firelight', { area: around(hot, 4.5) }),
    makeEffect('haze', {
      area: box(
        hot.x - hot.w * 0.1,
        Math.max(0, hot.y - hot.h * 0.8),
        hot.w * 1.2,
        hot.h * 0.9,
        true,
        0.6,
      ),
    }),
    makeEffect('sparks', {
      area: box(hot.x - hot.w * 0.3, Math.max(0, hot.y - hot.h * 2), hot.w * 1.6, hot.h * 2.6),
    }),
  ];
}

/**
 * What a recipe adds for this picture. `figures` (for ✨ Auto): people and animals found in
 * it, kept still.
 */
export function recipeEffects(
  recipe: Recipe,
  f: PictureFacts,
  figures: LivingArea[] = [],
): LivingEffect[] {
  const sky = f.skyDepth > 0.08 ? box(0, 0, 1, Math.min(0.7, f.skyDepth + 0.05), false, 0.2) : null;
  const stars = f.stars.box ?? sky ?? DEFAULT_AREA.twinkle;
  const hot = f.hot;
  const centre = box(
    Math.max(0, Math.min(0.6, f.brightest.x - 0.2)),
    Math.max(0, Math.min(0.4, f.brightest.y - 0.3)),
    0.4,
    0.6,
    true,
    0.5,
  );
  switch (recipe) {
    case 'auto': {
      // Whatever the picture shows, most telling first: a night sky twinkles, a fire burns and
      // lights its surroundings, clouds slowly change shape, a sunset sends rays, water
      // shimmers, plants move in the wind, snow falls on snow; people and animals stay as they
      // are. Room is kept for the figures (up to 12 effects in all).
      const out: LivingEffect[] = [];
      if (f.dark || f.stars.count > 300) {
        out.push(makeEffect('twinkle', { area: stars }));
        if (f.dark)
          out.push(makeEffect('twinkle', { area: stars, filter: 'warm', speed: 3, strength: 0.4 }));
      }
      if (hot && f.dark) out.push(...fireSet(hot));
      if (f.clouds && !f.dark)
        out.push(makeEffect('billow', { area: around(f.clouds, 1.15, false, 0.35), speed: 0.7 }));
      if (sky && !f.dark)
        out.push(
          makeEffect('skylight', { area: sky }),
          makeEffect('drift', { area: sky, speed: 0.5 }),
        );
      if (f.warmSky && !f.dark)
        out.push(
          // The low sun glows and its light shimmers; beams fan out from it.
          makeEffect('glow', {
            area: box(f.brightest.x - 0.15, f.brightest.y - 0.2, 0.3, 0.4, true, 0.6),
            color: '#ffc070',
            strength: 0.7,
          }),
          makeEffect('beams', {
            area: box(0, 0, 1, Math.min(1, Math.max(0.5, f.brightest.y + 0.3)), false, 0.3),
            angle: f.brightest.x < 0.4 ? 60 : f.brightest.x > 0.6 ? 120 : 90,
            strength: 0.7,
          }),
        );
      if (f.water) {
        out.push(makeEffect('water', { area: f.water, strength: 0.7 }));
        // A light above the water (a fire, the sun) glints on it.
        const light = hot;
        if (light && light.y + light.h <= f.water.y + 0.05)
          out.push(
            makeEffect('reflect', {
              area: box(light.x - light.w, f.water.y, light.w * 3, f.water.h * 0.8, true, 0.5),
            }),
          );
      }
      if (f.plants)
        out.push(makeEffect('wind', { area: f.plants, filter: 'plants', strength: 0.8 }));
      if (f.snowy && !f.dark) out.push(makeEffect('snow', { count: 24, strength: 0.7 }));
      // A glowing heart (a book, angels in light) or nothing else found: the light breathes
      // and specks float in it.
      const heart = !!hot && hot.w * hot.h > 0.04 && Math.abs(hot.x + hot.w / 2 - 0.5) < 0.25;
      if (!out.length || (!(hot && f.dark) && (f.dark || heart)))
        out.push(
          makeEffect('glow', { area: centre, strength: 0.6 }),
          makeEffect('sparks', {
            area: around(centre, 1.3, false, 0.3),
            move: 'float',
            color: '#ffe2a0',
            count: 30,
            size: 1.2,
          }),
        );
      // (Specks too small to matter — a far bird — are left out; the biggest come first.)
      const kept = figures
        .filter((g) => g.w >= 0.02 && g.h >= 0.02)
        .sort((a, b) => b.w * b.h - a.w * a.h);
      // Room for at least two figures: the least telling effects give way.
      const room = Math.max(0, MAX_LIVING_EFFECTS - out.length);
      const want = Math.min(kept.length, 2) * 2;
      if (room < want) out.splice(MAX_LIVING_EFFECTS - want);
      // Each kept still against wind and shimmer, but breathing gently.
      for (const fig of kept.slice(0, Math.floor((MAX_LIVING_EFFECTS - out.length) / 2))) {
        out.push(
          makeEffect('still', { area: around(fig, 1.25, true, 0.4) }),
          makeEffect('breathe', { area: around(fig, 1.1, true, 0.3) }),
        );
      }
      return out.slice(0, MAX_LIVING_EFFECTS);
    }
    case 'night': {
      const out = [makeEffect('twinkle', { area: stars })];
      // Warm lights in the same part (a town on the hills) shimmer quicker and softer.
      out.push(makeEffect('twinkle', { area: stars, filter: 'warm', speed: 3, strength: 0.4 }));
      if (hot) out.push(...fireSet(hot));
      return out;
    }
    case 'stars':
      return [
        makeEffect('twinkle', { area: stars }),
        makeEffect('drift', { area: sky ?? stars, speed: 0.4, strength: 0.6 }),
        makeEffect('glow', { area: centre, strength: 0.6 }),
      ];
    case 'sunny': {
      const top = sky ?? DEFAULT_AREA.skylight;
      return [
        makeEffect('skylight', { area: top }),
        makeEffect('drift', { area: top, speed: 0.5 }),
        ...(f.clouds ? [makeEffect('billow', { area: f.clouds, speed: 0.7 })] : []),
        makeEffect('shine', {
          area: box(0, top.h * 0.6, 1, 1 - top.h * 0.6, false, 0.2),
          strength: 0.7,
        }),
      ];
    }
    case 'garden':
      return [
        makeEffect('wind', { area: box(0, 0.35, 1, 0.65, false, 0.25), filter: 'plants' }),
        makeEffect('sway', { area: box(0, 0, 0.25, 0.7, false, 0.35) }),
        makeEffect('sway', { area: box(0.75, 0, 0.25, 0.7, false, 0.35), speed: 0.85 }),
      ];
    case 'water':
      return [
        makeEffect('water', f.water ? { area: f.water } : {}),
        makeEffect('haze', { area: box(0, 0.3, 1, 0.3, false, 0.5), strength: 0.5 }),
      ];
    case 'holy':
      return [
        makeEffect('rays', { area: around(centre, 1.6, true, 0.5) }),
        makeEffect('glow', { area: centre }),
        // The figure or book in the light stays as it is; the light moves round it.
        makeEffect('still', {
          area: box(
            Math.max(0, f.brightest.x - 0.07),
            Math.max(0, f.brightest.y - 0.3),
            0.14,
            0.6,
            true,
            0.5,
          ),
        }),
        makeEffect('sparks', {
          area: around(centre, 1.3, false, 0.3),
          move: 'float',
          color: '#ffe2a0',
          count: 40,
          size: 1.2,
        }),
        makeEffect('twinkle', { area: stars }),
      ];
    case 'gold':
      return [
        makeEffect('shine', { area: box(0, 0, 1, 1, false, 0.1), strength: 0.8 }),
        makeEffect('sparks', {
          area: box(0, 0, 1, 1),
          move: 'fall',
          color: '#ffe0a0',
          count: 30,
          size: 1,
        }),
      ];
  }
}
