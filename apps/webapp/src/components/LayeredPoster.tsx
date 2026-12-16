import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  fontFamily,
  GPU_MOTIONS,
  layerGroups,
  type LayerAdjust,
  type LayerShape,
  type LayerStyle,
  type MotionLayer,
  type PosterFrame,
  type PosterLayer,
  type PosterTemplate,
  type PosterTexts,
  type PosterVariants,
  type PosterVariantView,
  type TextWarp,
} from '@church/shared';
import { useFmt } from '../lib/format';
import { useEffectQuality } from '../lib/perf';
import { freeCanvas } from '../lib/poster';
import { ShaderEffect, shaderParams, type ShaderParams } from './ShaderEffect';
import { PictureMotion } from './PictureMotion';
import { LayerLiving } from './LayerLiving';
import { LivingLayer, LivingLayers } from './ui';

/**
 * A poster template drawn inside any box — the poster, a home tile, an event's cover or
 * screen. The box measures itself (container units): a layer's place is its centre in %
 * of the box and its size in % of the box's smaller side, so the same design fits a tall
 * poster and a wide tile. Layers are stacked in order, front last; an effect layer moves
 * over everything below it and under everything above it.
 */
export function LayeredPoster({
  tpl: whole,
  view,
  texts,
  coverUrl,
  className = '',
  fill,
  children,
  slides,
  bare = false,
}: {
  tpl: Pick<PosterTemplate, 'background' | 'layers'> & {
    frame?: PosterFrame | null;
    variants?: PosterVariants | null;
  };
  /** The window it is drawn in; a design with its own version for that window wears it. */
  view?: PosterVariantView;
  /** Covers its (positioned) parent instead of taking its own size. */
  fill?: boolean;
  texts: PosterTexts;
  /** The event's own cover photo (for a "cover" background and the effects that use the picture). */
  coverUrl?: string | null;
  className?: string;
  children?: ReactNode;
  /**
   * A slideshow's slides on show (FreePoster): each its own layers in a box of its own over
   * the layers above, moved by a change between slides (lib/slideshow.ts `lookStyle`). A
   * box without a style is plain, so its layers blend with the background as usual.
   */
  slides?: { key: string; layers: PosterLayer[]; style?: CSSProperties }[];
  /** Only the slides, on nothing (a recording draws a slide alone for a change). */
  bare?: boolean;
}) {
  const tpl = (view && whole.variants?.[view]) || whole;
  const bg = tpl.background;
  const photo = bg.type === 'photo' ? bg.url : bg.type === 'cover' ? coverUrl : null;
  const paint =
    bg.type === 'color'
      ? bg.colors[0]
      : `linear-gradient(${bg.angle}deg, ${(bg.colors.length > 1 ? bg.colors : [...bg.colors, bg.colors[0]]).join(', ')})`;
  const drawLayers = (layers: PosterLayer[]) =>
    layerGroups(layers).map(({ base, subs }) => {
      // A hidden layer takes its sublayers with it (they have nothing to show on).
      if (base.hidden) return null;
      let shown = subs.filter((l) => !l.hidden);
      // A picture filter (oil painting, glitches…) put only on top of a picture changes that
      // picture itself: it becomes one of the picture's own effects, drawn in its exact box
      // from its own photo. As a separate layer it would only have the poster's background.
      let own = base;
      if (base.type === 'image') {
        const filters = shown.filter(
          (l): l is Extract<PosterLayer, { type: 'effect' }> =>
            l.type === 'effect' && GPU_MOTIONS.includes(l.kind),
        );
        if (filters.length) {
          own = {
            ...base,
            effects: [
              ...(base.effects ?? []),
              ...filters.map((l) => ({ kind: l.kind, tune: l.tune ?? null })),
            ],
          };
          shown = shown.filter((l) => !filters.includes(l as (typeof filters)[number]));
        }
      }
      return (
        <Adjusted key={base.id} layer={base}>
          <Layer
            layer={own}
            texts={texts}
            picture={photo}
            subs={
              shown.length
                ? shown.map((l) => (
                    <Adjusted key={l.id} layer={l}>
                      <Layer layer={l} texts={texts} picture={photo} />
                    </Adjusted>
                  ))
                : null
            }
          />
        </Adjusted>
      );
    });
  return (
    <div
      className={`layered-poster ${fill ? 'absolute inset-0' : 'relative'} isolate overflow-hidden ${className}`}
      style={{ background: bare ? 'transparent' : paint }}
    >
      {!bare && photo && (
        <img src={photo} alt="" className="absolute inset-0 h-full w-full object-cover" />
      )}
      {!bare && photo && bg.dim ? (
        <span className="absolute inset-0" style={{ background: `rgba(0,0,0,${bg.dim})` }} />
      ) : null}
      {!bare && drawLayers(tpl.layers)}
      {slides?.map((s) => (
        <span key={s.key} className="absolute inset-0" style={s.style} data-slide={s.key}>
          {drawLayers(s.layers)}
        </span>
      ))}
      {!bare && tpl.frame && <Frame frame={tpl.frame} />}
      {children}
    </div>
  );
}

/** Whether a layer's adjustments change anything (all at their neutral values: no). */
export function adjusts(a: LayerAdjust | null | undefined): a is LayerAdjust {
  if (!a) return false;
  return (
    !!a.blur ||
    !!a.grain ||
    !!a.frost ||
    !!a.bw ||
    !!a.sepia ||
    !!a.vignette ||
    !!a.hue ||
    (a.brightness != null && a.brightness !== 1) ||
    (a.contrast != null && a.contrast !== 1) ||
    (a.saturation != null && a.saturation !== 1)
  );
}

/** The CSS filter of a layer's adjustments (the SVG part — grain, sheen, vignette — by id). */
function adjustFilter(a: LayerAdjust, svgId: string | null): string {
  const f = a.frost ?? 0;
  const parts: string[] = [];
  if (svgId) parts.push(`url(#${svgId})`);
  const blur = (a.blur ?? 0) * 6 + f * 2.4;
  if (blur > 0) parts.push(`blur(${blur.toFixed(2)}cqmin)`);
  // Frosted glass is a little lighter and paler than what is behind it.
  const bright = (a.brightness ?? 1) * (1 + f * 0.12);
  const sat = (a.saturation ?? 1) * (1 - f * 0.25);
  if (bright !== 1) parts.push(`brightness(${bright.toFixed(3)})`);
  if (a.contrast != null && a.contrast !== 1) parts.push(`contrast(${a.contrast})`);
  if (sat !== 1) parts.push(`saturate(${sat.toFixed(3)})`);
  if (a.hue) parts.push(`hue-rotate(${a.hue}deg)`);
  if (a.bw) parts.push(`grayscale(${a.bw})`);
  if (a.sepia) parts.push(`sepia(${a.sepia})`);
  return parts.join(' ');
}

/** A soft dark edge, as a picture the vignette filter lays over the layer. */
const VIGNETTE = (k: number) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" preserveAspectRatio="none"><defs><radialGradient id="v" cx="50%" cy="50%" r="72%"><stop offset="45%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="${Math.min(1, k * 0.95).toFixed(2)}"/></radialGradient></defs><rect width="100" height="100" fill="url(#v)"/></svg>`,
  )}`;

/**
 * A layer with its adjustments: one box over the poster carrying the filters, so the
 * layer and its sublayers are adjusted together. Grain, the frosted sheen and the
 * vignette are an SVG filter that keeps to the layer's own pixels (letters, a cut-out's
 * outline). The layer's blend mode moves to this box: a filter would otherwise keep it
 * from blending with the layers below.
 */
function Adjusted({ layer, children }: { layer: PosterLayer; children: ReactNode }) {
  // Unique per drawing: the same design is often on screen twice (tile and poster).
  const uid = useId();
  const a = layer.adjust;
  if (!adjusts(a)) return <>{children}</>;
  const f = a.frost ?? 0;
  const grain = Math.min(1, (a.grain ?? 0) + f * 0.35);
  const vignette = a.vignette ?? 0;
  const svg = grain > 0 || f > 0 || vignette > 0;
  const id = `adj${uid.replace(/[^\w-]/g, '')}`;
  return (
    <span
      className="absolute inset-0"
      style={{
        filter: adjustFilter(a, svg ? id : null),
        ...(layer.blend && layer.blend !== 'normal' ? { mixBlendMode: layer.blend } : {}),
      }}
      data-adjust=""
      // The SVG part again as numbers: a recording redraws it on phones whose canvas
      // can't take CSS filters (lib/recorder.ts).
      data-grain={grain || undefined}
      data-frost={f || undefined}
      data-vignette={vignette || undefined}
    >
      {svg && (
        <svg width="0" height="0" className="absolute" aria-hidden="true">
          <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            {/* What the effects stack on. */}
            <feMerge result="base">
              <feMergeNode in="SourceGraphic" />
            </feMerge>
            {f > 0 && (
              <>
                {/* Frost: a pale milky light over the glass, only where the layer is. */}
                <feFlood floodColor="#ffffff" floodOpacity={(f * 0.22).toFixed(3)} />
                <feComposite in2="SourceGraphic" operator="in" result="milk" />
                <feMerge result="base">
                  <feMergeNode in="base" />
                  <feMergeNode in="milk" />
                </feMerge>
              </>
            )}
            {grain > 0 && (
              <>
                {/* Grain: fine noise laid over the layer's own pixels. */}
                <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" />
                <feColorMatrix
                  type="matrix"
                  values={`0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 0 ${(grain * 0.7).toFixed(3)}`}
                />
                <feComposite in2="SourceGraphic" operator="in" result="noise" />
                <feBlend in="noise" in2="base" mode="overlay" result="base" />
              </>
            )}
            {vignette > 0 && (
              <>
                <feImage
                  href={VIGNETTE(vignette)}
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                  preserveAspectRatio="none"
                />
                <feComposite in2="SourceGraphic" operator="in" result="edge" />
                <feMerge result="base">
                  <feMergeNode in="base" />
                  <feMergeNode in="edge" />
                </feMerge>
              </>
            )}
          </filter>
        </svg>
      )}
      {children}
    </span>
  );
}

/** A CSS mask stretched over the whole box. */
function maskOf(image: string): CSSProperties {
  return {
    maskImage: image,
    WebkitMaskImage: image,
    maskSize: '100% 100%',
    WebkitMaskSize: '100% 100%',
    maskRepeat: 'no-repeat',
    WebkitMaskRepeat: 'no-repeat',
  };
}

/**
 * Fades a box out over `pct` % at two sides (left and right, or top and bottom). Soft
 * edges all round are two boxes inside each other, one each way: combined masks
 * (mask-composite) are dropped by the picture drawing of posters.
 */
const feather = (pct: number, down = false) =>
  maskOf(
    `linear-gradient(to ${down ? 'bottom' : 'right'}, transparent, #000 ${pct}%, #000 ${100 - pct}%, transparent)`,
  );

/** The top-and-bottom half of a soft rectangular edge (see edgeLook), round `children`. */
function SoftY({
  shape,
  soft,
  children,
}: {
  shape: LayerShape | null | undefined;
  soft: number | null | undefined;
  children: ReactNode;
}) {
  const s = soft ?? 0;
  if (s <= 0 || shape === 'circle' || shape === 'oval') return <>{children}</>;
  return (
    <span className="absolute inset-0" style={feather(s * 50, true)} data-edge-part="">
      {children}
    </span>
  );
}

/**
 * A layer's outline and edges: rounded corners (`corner`), a circle or an oval filling the
 * box, and soft edges fading out (0 sharp … 1 from the middle). A soft rectangle fades
 * left and right here, and top and bottom in a SoftY inside it.
 */
function edgeLook(
  shape: LayerShape | null | undefined,
  soft: number | null | undefined,
  corner: string,
): CSSProperties {
  const s = soft ?? 0;
  if (shape === 'circle' || shape === 'oval') {
    const kind = shape === 'circle' ? 'circle closest-side' : 'closest-side';
    // A hair of fading keeps even a sharp edge smooth (no stairs).
    const inner = Math.max(0, 99 - s * 99);
    return maskOf(`radial-gradient(${kind}, #000 ${inner}%, transparent 100%)`);
  }
  const round: CSSProperties =
    shape === 'rounded' ? { borderRadius: corner, clipPath: `inset(0 round ${corner})` } : {};
  return s > 0 ? { ...round, ...feather(s * 50) } : round;
}

/**
 * The same outline as plain data on the element: a recording draws these masks itself
 * (exactly, and faster than having the browser draw the CSS once more).
 */
function edgeMark(shape: LayerShape | null | undefined, soft: number | null | undefined) {
  const s = soft ?? 0;
  return (shape && shape !== 'rect') || s > 0
    ? { 'data-edge': shape ?? 'rect', 'data-soft': s }
    : {};
}

/**
 * Where an effect layer sits: the whole poster, or (moved or resized by finger in the
 * editor) a box with its centre at x/y and its size in % of the poster.
 */
export function effectBox(layer: Extract<PosterLayer, { type: 'effect' }>): CSSProperties {
  const w = layer.w ?? 100;
  const h = layer.h ?? 100;
  const x = layer.x ?? 50;
  const y = layer.y ?? 50;
  if (w === 100 && h === 100 && x === 50 && y === 50) return { inset: 0 };
  return { left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%`, translate: '-50% -50%' };
}

/**
 * Sublayers inside the layer they belong to. They are drawn in the middle of that layer's
 * box (inside its outline or letters, so they show only there), yet placed by the poster's
 * own measures: the space here is the whole poster again, moved back from the layer's
 * centre (`cx`, `cy`: where that is on the poster) and turned back by the layer's turn.
 */
function SubSpace({
  cx,
  cy,
  rotate,
  children,
}: {
  cx: string;
  cy: string;
  rotate?: number | null;
  children: ReactNode;
}) {
  return (
    <span
      className="pointer-events-none absolute inset-0"
      style={rotate ? { rotate: `${-rotate}deg` } : undefined}
      data-sub-space=""
    >
      <span
        className="absolute left-1/2 top-1/2 h-[100cqh] w-[100cqw]"
        style={{ translate: `calc(${cx} * -1) calc(${cy} * -1)` }}
      >
        {children}
      </span>
    </span>
  );
}

/** Photoshop-like layer styles as CSS: shadow, glow, stroke and bevel (for pictures). */
function pictureFilter(s: LayerStyle | null | undefined): string | undefined {
  if (!s) return undefined;
  const parts: string[] = [];
  if (s.stroke && s.strokeWidth) {
    // Hard shadows all round the shape make an outline that follows its transparency;
    // eight directions (not four) keep it smooth round curves and corners.
    const w = s.strokeWidth * 0.18;
    const d = w * Math.SQRT1_2;
    for (const [x, y] of [
      [w, 0],
      [-w, 0],
      [0, w],
      [0, -w],
      [d, d],
      [-d, d],
      [d, -d],
      [-d, -d],
    ] as const)
      parts.push(`drop-shadow(${x.toFixed(2)}cqmin ${y.toFixed(2)}cqmin 0 ${s.stroke})`);
  }
  if (s.bevel)
    parts.push(
      'drop-shadow(-0.3cqmin -0.3cqmin 0 rgba(255,255,255,0.55))',
      'drop-shadow(0.35cqmin 0.35cqmin 0 rgba(0,0,0,0.45))',
    );
  if (s.glow) parts.push(`drop-shadow(0 0 2.2cqmin ${s.glow})`);
  if (s.shadow) parts.push(`drop-shadow(0 1cqmin 2cqmin rgba(0,0,0,${s.shadow}))`);
  return parts.length ? parts.join(' ') : undefined;
}

/** The same styles for text. */
function textEffects(s: LayerStyle | null | undefined): CSSProperties {
  if (!s) return {};
  const shadows: string[] = [];
  if (s.bevel)
    shadows.push(
      '-0.25cqmin -0.25cqmin 0 rgba(255,255,255,0.5)',
      '0.3cqmin 0.3cqmin 0 rgba(0,0,0,0.45)',
    );
  if (s.glow) shadows.push(`0 0 2cqmin ${s.glow}`, `0 0 4cqmin ${s.glow}`);
  if (s.shadow) shadows.push(`0 0.8cqmin 2cqmin rgba(0,0,0,${s.shadow})`);
  return {
    ...(shadows.length ? { textShadow: shadows.join(', ') } : {}),
    ...(s.stroke && s.strokeWidth
      ? {
          WebkitTextStroke: `${(s.strokeWidth * 0.12).toFixed(2)}cqmin ${s.stroke}`,
          paintOrder: 'stroke fill',
        }
      : {}),
  };
}

function Layer({
  layer,
  texts,
  picture,
  subs = null,
}: {
  layer: PosterLayer;
  texts: PosterTexts;
  picture: string | null | undefined;
  /** Its sublayers, already drawn: shown only where this layer is. */
  subs?: ReactNode;
}) {
  // A still copy (thumbnails): no effect layers, and no picture of the letters for them.
  const still = useEffectQuality() === 'still';
  const look: CSSProperties = {
    ...(layer.opacity != null && layer.opacity < 1 ? { opacity: layer.opacity } : {}),
    // Adjusted layers blend from their adjustment box (see Adjusted).
    ...(layer.blend && layer.blend !== 'normal' && !adjusts(layer.adjust)
      ? { mixBlendMode: layer.blend }
      : {}),
  };
  // Which layer a finger touches in the editor (PosterGestures).
  const mark = { 'data-layer-id': layer.id };
  if (layer.type === 'effect')
    return (
      <span
        className="absolute"
        style={{
          ...effectBox(layer),
          ...look,
          ...(layer.fade ? edgeLook('rect', layer.fade * 0.6, '') : {}),
        }}
        {...(layer.fade ? edgeMark('rect', layer.fade * 0.6) : {})}
        {...mark}
      >
        <SoftY shape="rect" soft={layer.fade ? layer.fade * 0.6 : 0}>
          <LivingLayer kind={layer.kind} tune={layer.tune} image={picture} />
          {subs && (
            // Inside the effect's box only (the box cuts them off).
            <span className="absolute inset-0 overflow-hidden" style={{ clipPath: 'inset(0)' }}>
              <SubSpace cx={`${layer.x ?? 50}cqw`} cy={`${layer.y ?? 50}cqh`}>
                {subs}
              </SubSpace>
            </span>
          )}
        </SoftY>
      </span>
    );
  if (layer.type === 'fill') return <Fill layer={layer} look={look} mark={mark} subs={subs} />;
  const at: CSSProperties = {
    left: `${layer.x}%`,
    top: `${layer.y}%`,
    translate: '-50% -50%',
    ...(layer.rotate ? { rotate: `${layer.rotate}deg` } : {}),
  };
  if (layer.type === 'image')
    return layer.url ? <Picture layer={layer} look={look} mark={mark} subs={subs} /> : null;
  const words = layer.source === 'custom' ? layer.text : (texts[layer.source] ?? layer.text);
  if (!words) return null;
  const type: CSSProperties = {
    fontSize: `${(layer.size / 4).toFixed(2)}cqmin`,
    fontFamily: fontFamily(layer.font) ?? undefined,
    fontWeight: layer.weight ?? 900,
    color: layer.color ?? '#ffffff',
    textAlign: layer.align ?? 'center',
    textTransform: layer.upper ? 'uppercase' : undefined,
    ...textEffects(layer.style),
  };
  const effects = still ? [] : (layer.effects ?? []).filter((e) => e.kind !== 'off');
  // Sublayers show in the letters only: placed by the poster, cut by the letters' picture.
  const inLetters = subs ? (
    <SubSpace cx={`${layer.x}cqw`} cy={`${layer.y}cqh`} rotate={layer.rotate}>
      {subs}
    </SubSpace>
  ) : null;
  // Bent words are drawn letter by letter (WarpedText), with their effects in them.
  if (layer.warp && layer.warp.amount !== 0)
    return (
      <WarpedText
        words={layer.upper ? words.toUpperCase() : words}
        effects={layer.fxIn === 'around' ? [] : effects}
        around={layer.fxIn === 'around' ? effects : []}
        at={{ ...at, ...look }}
        type={type}
        id={layer.id}
        edge={layer.fxEdge ?? 'none'}
        warp={layer.warp}
        style={layer.style}
        color={layer.color ?? '#ffffff'}
        size={layer.size}
        inside={inLetters}
      />
    );
  if (effects.length === 0 && !inLetters)
    return (
      <span
        className="absolute w-max max-w-[92%] whitespace-pre-line leading-[1.05]"
        style={{ ...at, ...look, ...type }}
        {...mark}
      >
        {words}
      </span>
    );
  // The words first, their effects after them: a recording draws them in that order too.
  if (layer.fxIn === 'around' && !inLetters)
    return (
      <span className="absolute w-max max-w-[92%]" style={{ ...at, ...look }} {...mark}>
        <span className="relative block whitespace-pre-line leading-[1.05]" style={type}>
          {words}
        </span>
        <span
          className="absolute"
          style={{ inset: '-45% -15%', ...edgeLook('oval', 0.6, '') }}
          {...edgeMark('oval', 0.6)}
        >
          <LivingLayers layers={effects} />
        </span>
      </span>
    );
  return (
    <LetterEffects
      words={words}
      upper={!!layer.upper}
      effects={layer.fxIn === 'around' ? [] : effects}
      around={layer.fxIn === 'around' ? effects : []}
      at={{ ...at, ...look }}
      type={type}
      id={layer.id}
      // Sublayers fill the whole letters unless the words' effects ask for a border.
      // No border unless asked for: the letters' own colour round the effect read as a dark
      // outline on a big screen.
      edge={layer.fxEdge ?? 'none'}
      inside={inLetters}
    />
  );
}

/** Splits words into lines no wider than `max` (own line breaks kept), as the page would. */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > max) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

/**
 * Where each line of `el`'s text really is, in its own (unturned, unscaled) pixels: one box
 * per line, or null when the page's lines don't match the expected count.
 */
function placedLines(el: HTMLElement, count: number) {
  const node = el.firstChild;
  if (!node || node.nodeType !== Node.TEXT_NODE) return null;
  // Measured unturned: a turned layer's boxes would be its bounding boxes.
  const holder = el.parentElement;
  const turned = holder?.style.rotate ?? '';
  if (holder) holder.style.rotate = '0deg';
  try {
    const range = document.createRange();
    range.selectNodeContents(node);
    const outer = el.getBoundingClientRect();
    const k = el.offsetWidth / (outer.width || 1);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
    // One box per line: pieces at the same height belong together.
    const rows: { left: number; right: number; top: number; bottom: number }[] = [];
    for (const r of rects.sort((a, b) => a.top - b.top)) {
      const row = rows.find((x) => Math.abs(x.top - r.top) < r.height * 0.5);
      if (row) {
        row.left = Math.min(row.left, r.left);
        row.right = Math.max(row.right, r.right);
        row.bottom = Math.max(row.bottom, r.bottom);
      } else rows.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    }
    if (rows.length === 0 || rows.length > count) return null;
    return rows.map((r) => ({
      left: (r.left - outer.left) * k,
      top: (r.top - outer.top) * k,
      width: (r.right - r.left) * k,
      height: (r.bottom - r.top) * k,
    }));
  } finally {
    if (holder) holder.style.rotate = turned;
  }
}

/**
 * Words with effects inside their letters only (smoke in the letters, sparkles on them):
 * the letters are drawn once as a picture and used as the effects' mask. The lines are
 * broken here (not by the page) so the words and the mask line up exactly.
 */
function LetterEffects({
  words,
  upper,
  effects,
  around = [],
  at,
  type,
  id,
  edge,
  inside = null,
}: {
  words: string;
  upper: boolean;
  effects: MotionLayer[];
  /** Effects in a soft cloud round the words (with sublayers in the letters). */
  around?: MotionLayer[];
  at: CSSProperties;
  type: CSSProperties;
  id: string;
  edge: 'line' | 'none' | 'cover';
  /** The words' sublayers: drawn in the letters only, over their effects. */
  inside?: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [lines, setLines] = useState<string[] | null>(null);
  // The picture of the letters, and how far it reaches past the text box on every side:
  // tails of g/y/j, accents and outlines stick out of the box, and were left without effect.
  const [mask, setMask] = useState<{ url: string; pad: number } | null>(null);
  const text = upper ? words.toUpperCase() : words;
  const fontKey = `${String(type.fontFamily)}|${String(type.fontWeight)}|${String(type.fontSize)}`;
  const stroke = String(type.WebkitTextStroke ?? '');

  // Where the lines break, for the poster's width (again when it changes size).
  useEffect(() => {
    const el = ref.current;
    const box = el?.offsetParent?.parentElement ?? el?.parentElement?.parentElement;
    if (!el || !box) return;
    let stop = false;
    const measure = async () => {
      const cs = getComputedStyle(el);
      const font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      await document.fonts?.load(font).catch(() => undefined);
      if (stop) return;
      const c = document.createElement('canvas');
      const ctx = c.getContext('2d')!;
      ctx.font = font;
      const next = wrapLines(ctx, text, box.clientWidth * 0.92);
      freeCanvas(c);
      setLines((prev) => (prev && prev.join('\n') === next.join('\n') ? prev : next));
    };
    void measure();
    const ro = new ResizeObserver(() => void measure());
    ro.observe(box);
    return () => {
      stop = true;
      ro.disconnect();
    };
  }, [text, fontKey]);

  // The letters as a picture of the words' own size: white where the letters are.
  useEffect(() => {
    const el = ref.current;
    if (!el || !lines) return;
    let stop = false;
    void (async () => {
      const cs = getComputedStyle(el);
      const font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      await document.fonts?.load(font).catch(() => undefined);
      if (stop) return;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (!w || !h) return;
      const px = Number.parseFloat(cs.fontSize);
      const lh = Number.parseFloat(cs.lineHeight) || px * 1.05;
      // Drawn sharper than the screen needs: a recording enlarges it up to five times, and a
      // soft mask edge let the letters' own colour show as an outline round the effect.
      const k = 4;
      const outlineW = Number.parseFloat(cs.getPropertyValue('-webkit-text-stroke-width')) || 0;
      const pad = Math.ceil(px * 0.35 + outlineW * 2);
      const c = document.createElement('canvas');
      c.width = Math.ceil((w + pad * 2) * k);
      c.height = Math.ceil((h + pad * 2) * k);
      const ctx = c.getContext('2d')!;
      ctx.scale(k, k);
      ctx.translate(pad, pad);
      ctx.font = font;
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#fff';
      ctx.lineJoin = 'round';
      const outline = outlineW;
      ctx.lineWidth = outline;
      const m = ctx.measureText('Hg');
      const ascent = m.fontBoundingBoxAscent || px * 0.8;
      const descent = m.fontBoundingBoxDescent || px * 0.2;
      // Where the page really put each line (its own font metrics, kerning, spacing): the
      // letters are drawn exactly there, so the effects stay inside the real letters — a
      // guess from the font's numbers put them lower with some fonts (a ghost under the text).
      const filled = lines.filter((l) => l.trim()).length;
      const found = placedLines(el, lines.length);
      // Blank lines have no box: the boxes belong to the lines with words, in order.
      const placed = found && found.length === filled ? found : null;
      let next = 0;
      const align = cs.textAlign;
      lines.forEach((line, i) => {
        if (!line.trim()) return;
        const lw = ctx.measureText(line).width || 1;
        const box = placed?.[next++];
        ctx.save();
        if (box) {
          // The line box spans the font's ascent + descent; the baseline sits between them.
          const y = box.top + (box.height * ascent) / (ascent + descent);
          ctx.translate(box.left, y);
          ctx.scale(box.width / lw, 1);
        } else {
          const x =
            align === 'left' || align === 'start' ? 0 : align === 'right' ? w - lw : (w - lw) / 2;
          // The page puts each line's letters in the middle of its line height.
          ctx.translate(x, i * lh + (lh - (ascent + descent)) / 2 + ascent);
        }
        if (edge === 'line') {
          if (outline) ctx.strokeText(line, 0, 0);
          ctx.fillText(line, 0, 0);
          // The letters' own edge stays as a thin border round the effect: the mask is
          // eaten away along the outline (half of this line width lands inside the letters).
          ctx.globalCompositeOperation = 'destination-out';
          ctx.lineWidth = Math.max(1, px * 0.05) + outline * 2;
          ctx.strokeText(line, 0, 0);
          ctx.globalCompositeOperation = 'source-over';
        } else {
          ctx.fillText(line, 0, 0);
          // No border: the mask reaches a hair past the letters, so their soft edge pixels
          // are covered too; "cover" also takes in the outline (and a little more).
          ctx.lineWidth =
            edge === 'cover' ? outline * 2 + Math.max(2, px * 0.05) : Math.max(1.2, px * 0.012);
          ctx.strokeText(line, 0, 0);
        }
        ctx.lineWidth = outline;
        ctx.restore();
      });
      const url = c.toDataURL('image/png');
      freeCanvas(c);
      if (!stop) setMask({ url, pad });
    })();
    return () => {
      stop = true;
    };
  }, [lines, fontKey, stroke, edge]);

  return (
    // No width limit here: the lines are already broken to fit, and a word too long for the
    // poster stays centred with its effects on it.
    <span className="absolute w-max" style={at} data-layer-id={id}>
      <span
        ref={ref}
        className={`relative block w-max leading-[1.05] ${lines ? 'whitespace-pre' : 'max-w-[92cqw] whitespace-pre-line'}`}
        style={type}
      >
        {lines ? lines.join('\n') : words}
      </span>
      {mask && (
        <span className="absolute" style={{ inset: -mask.pad, ...maskOf(`url("${mask.url}")`) }}>
          <LivingLayers layers={effects} />
          {inside}
        </span>
      )}
      {around.length > 0 && (
        <span
          className="absolute"
          style={{ inset: '-45% -15%', ...edgeLook('oval', 0.6, '') }}
          {...edgeMark('oval', 0.6)}
        >
          <LivingLayers layers={around} />
        </span>
      )}
    </span>
  );
}

/** Where one letter of a bent line goes: its offset from its straight place, turn and scale. */
interface Bend {
  dx: number;
  dy: number;
  rot: number;
  sx: number;
  sy: number;
}

/**
 * The bend of a letter whose middle is at `u` along its line (−1 the left end … 1 the right
 * end) on a line `w` pixels wide in a font `px` pixels tall.
 */
export function bendAt(kind: TextWarp, amount: number, u: number, w: number, px: number): Bend {
  const flat = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 };
  switch (kind) {
    case 'arc': {
      // Along a circle: plus arches up, minus sags like a smile.
      const max = Math.abs(amount) * 1.25;
      if (max < 1e-3) return flat;
      const r = w / 2 / max;
      const phi = u * max;
      const s = Math.sign(amount);
      return {
        dx: r * Math.sin(phi) - (u * w) / 2,
        dy: s * (r - r * Math.cos(phi)),
        rot: s * phi,
        sx: 1,
        sy: 1,
      };
    }
    case 'bulge': {
      const k = 1 - u * u;
      return { dx: 0, dy: 0, rot: 0, sx: 1 + amount * 0.06 * k, sy: 1 + amount * 0.75 * k };
    }
    case 'wave': {
      const a = amount * 0.38 * px;
      const f = Math.PI * 1.5;
      const slope = (a * Math.cos(u * f) * f) / (w / 2 || 1);
      return { dx: 0, dy: a * Math.sin(u * f), rot: Math.atan(slope), sx: 1, sy: 1 };
    }
    case 'flag': {
      const a = amount * 0.26 * px;
      const f = Math.PI;
      const g = (u + 1) * f;
      const slope = (a * Math.cos(g) * f) / (w / 2 || 1);
      return {
        dx: 0,
        dy: a * Math.sin(g),
        rot: Math.atan(slope),
        sx: 1,
        sy: 1 + amount * 0.18 * Math.cos(g),
      };
    }
    case 'rise': {
      const a = amount * 0.5 * px;
      return {
        dx: 0,
        dy: -a * u,
        rot: Math.atan(-a / (w / 2 || 1)),
        sx: 1,
        sy: 1 + amount * 0.35 * u,
      };
    }
  }
}

/**
 * Bent words: drawn letter by letter on a picture of the words' own place (with room round
 * it for the bend), in their font, colour and outline; shadow, glow and bevel are the same
 * styles pictures get. Effects in the letters use the very same drawing as their mask, so
 * they always sit exactly in the bent letters.
 */
function WarpedText({
  words,
  effects,
  around,
  at,
  type,
  id,
  edge,
  warp,
  style,
  color,
  size,
  inside = null,
}: {
  /** The words' sublayers: drawn in the bent letters only. */
  inside?: ReactNode;
  words: string;
  effects: MotionLayer[];
  around: MotionLayer[];
  at: CSSProperties;
  type: CSSProperties;
  id: string;
  edge: 'line' | 'none' | 'cover';
  warp: { kind: TextWarp; amount: number };
  style: LayerStyle | null | undefined;
  color: string;
  size: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [lines, setLines] = useState<string[] | null>(null);
  const [pad, setPad] = useState(0);
  const [mask, setMask] = useState<string | null>(null);
  const fontKey = `${String(type.fontFamily)}|${String(type.fontWeight)}|${String(type.fontSize)}`;
  const masked = effects.length > 0 || !!inside;
  const look = JSON.stringify([warp, style, color, edge, masked]);

  // Where the lines break, for the poster's width (again when it changes size).
  useEffect(() => {
    const el = ref.current;
    const box = el?.offsetParent?.parentElement ?? el?.parentElement?.parentElement;
    if (!el || !box) return;
    let stop = false;
    const measure = async () => {
      const cs = getComputedStyle(el);
      const font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      await document.fonts?.load(font).catch(() => undefined);
      if (stop) return;
      const c = document.createElement('canvas');
      const ctx = c.getContext('2d')!;
      ctx.font = font;
      const next = wrapLines(ctx, words, box.clientWidth * 0.92);
      freeCanvas(c);
      setLines((prev) => (prev && prev.join('\n') === next.join('\n') ? prev : next));
    };
    void measure();
    const ro = new ResizeObserver(() => void measure());
    ro.observe(box);
    return () => {
      stop = true;
      ro.disconnect();
    };
  }, [words, fontKey]);

  // The letters drawn bent: once in colour (what is seen), once white (the effects' mask).
  useEffect(() => {
    const el = ref.current;
    const pic = canvas.current;
    if (!el || !pic || !lines) return;
    let stop = false;
    void (async () => {
      const cs = getComputedStyle(el);
      const font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      await document.fonts?.load(font).catch(() => undefined);
      if (stop) return;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (!w || !h) return;
      const px = Number.parseFloat(cs.fontSize);
      const lh = Number.parseFloat(cs.lineHeight) || px * 1.05;
      const align = cs.textAlign;
      // One cqmin in pixels, for the outline's width (set in poster units).
      const unit = px / (size / 4);
      const outline = style?.stroke && style.strokeWidth ? style.strokeWidth * 0.12 * unit : 0;
      const room = Math.ceil(
        px * 0.8 +
          outline * 2 +
          (warp.kind === 'arc' ? w * 0.35 : px * 0.7) * Math.abs(warp.amount),
      );
      const k = Math.min(2, window.devicePixelRatio || 1);
      const W = w + room * 2;
      const H = h + room * 2;

      const draw = (ctx: CanvasRenderingContext2D, ink: 'paint' | 'mask') => {
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.font = font;
        ctx.textBaseline = 'alphabetic';
        ctx.lineJoin = 'round';
        const m = ctx.measureText('Hg');
        const ascent = m.fontBoundingBoxAscent || px * 0.8;
        const descent = m.fontBoundingBoxDescent || px * 0.2;
        lines.forEach((line, li) => {
          if (!line.trim()) return;
          const chars = Array.from(line);
          const lw = ctx.measureText(line).width || 1;
          const left =
            align === 'left' || align === 'start' ? 0 : align === 'right' ? w - lw : (w - lw) / 2;
          const base = li * lh + (lh - (ascent + descent)) / 2 + ascent;
          let before = '';
          for (const ch of chars) {
            const x0 = ctx.measureText(before).width;
            const cw = ctx.measureText(before + ch).width - x0;
            before += ch;
            if (!ch.trim()) continue;
            const mid = x0 + cw / 2;
            const b = bendAt(warp.kind, warp.amount, (mid / lw) * 2 - 1, lw, px);
            ctx.save();
            ctx.translate(room + left + mid + b.dx, room + base + b.dy - ascent / 2);
            ctx.rotate(b.rot);
            ctx.scale(b.sx, b.sy);
            ctx.translate(-cw / 2, ascent / 2);
            if (ink === 'paint') {
              if (outline) {
                ctx.strokeStyle = style!.stroke!;
                ctx.lineWidth = outline * 2;
                ctx.strokeText(ch, 0, 0);
              }
              ctx.fillStyle = color;
              ctx.fillText(ch, 0, 0);
            } else {
              ctx.fillStyle = '#fff';
              ctx.strokeStyle = '#fff';
              ctx.fillText(ch, 0, 0);
              if (edge === 'line') {
                ctx.globalCompositeOperation = 'destination-out';
                ctx.lineWidth = Math.max(1, px * 0.05);
                ctx.strokeText(ch, 0, 0);
                ctx.globalCompositeOperation = 'source-over';
              } else {
                ctx.lineWidth =
                  edge === 'cover'
                    ? outline * 2 + Math.max(2, px * 0.05)
                    : Math.max(1.2, px * 0.012);
                ctx.strokeText(ch, 0, 0);
              }
            }
            ctx.restore();
          }
        });
      };

      pic.width = Math.ceil(W * k);
      pic.height = Math.ceil(H * k);
      draw(pic.getContext('2d')!, 'paint');
      setPad(room);
      if (masked) {
        const c = document.createElement('canvas');
        c.width = pic.width;
        c.height = pic.height;
        draw(c.getContext('2d')!, 'mask');
        const url = c.toDataURL('image/png');
        freeCanvas(c);
        if (!stop) setMask(url);
      } else setMask(null);
    })();
    return () => {
      stop = true;
    };
    // `look` stands for the warp, style, colour and edge (compared by value, not by object).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, fontKey, look, size]);

  const filter = pictureFilter(style ? { ...style, stroke: null, strokeWidth: null } : null);
  return (
    <span className="absolute w-max" style={at} data-layer-id={id}>
      {/* The straight words keep the place (and size) of the layer; only the picture shows. */}
      <span
        ref={ref}
        aria-hidden="true"
        className={`relative block w-max leading-[1.05] ${lines ? 'whitespace-pre' : 'max-w-[92cqw] whitespace-pre-line'}`}
        style={{ ...type, color: 'transparent', textShadow: 'none', WebkitTextStroke: '0' }}
      >
        {lines ? lines.join('\n') : words}
      </span>
      <canvas
        ref={canvas}
        className="pointer-events-none absolute"
        style={{
          inset: -pad,
          width: `calc(100% + ${pad * 2}px)`,
          height: `calc(100% + ${pad * 2}px)`,
          ...(filter ? { filter } : {}),
        }}
      />
      {mask && masked && (
        <span className="absolute" style={{ inset: -pad, ...maskOf(`url("${mask}")`) }}>
          <LivingLayers layers={effects} />
          {inside}
        </span>
      )}
      {around.length > 0 && (
        <span
          className="absolute"
          style={{ inset: '-45% -15%', ...edgeLook('oval', 0.6, '') }}
          {...edgeMark('oval', 0.6)}
        >
          <LivingLayers layers={around} />
        </span>
      )}
    </span>
  );
}

/** A colour layer's paint: one colour, a straight gradient or one from the middle. */
function paintOf(
  paint: 'color' | 'linear' | 'radial' | 'conic',
  colors: string[],
  angle: number,
): string {
  const list = colors.length > 1 ? colors : [colors[0]!, colors[0]!];
  if (paint === 'color') return colors[0]!;
  if (paint === 'radial') return `radial-gradient(circle at 50% 50%, ${list.join(', ')})`;
  if (paint === 'conic')
    return `conic-gradient(from ${angle}deg, ${[...list, list[0]].join(', ')})`;
  return `linear-gradient(${angle}deg, ${list.join(', ')})`;
}

/**
 * A colour or gradient layer: a box anywhere on the poster with its own shape and soft
 * edges, effects of its own, and (gradients) colours that slide, turn or breathe. The still
 * paint is always there (the bot's still picture shows it); the movement is a layer over it.
 */
function Fill({
  layer,
  look,
  mark,
  subs,
}: {
  layer: Extract<PosterLayer, { type: 'fill' }>;
  look: CSSProperties;
  mark: Record<string, string>;
  subs: ReactNode;
}) {
  const corner = `${(Math.min(layer.w, layer.h) * 0.12).toFixed(2)}cqmin`;
  const effects = (layer.effects ?? []).filter((e) => e.kind !== 'off');
  const moves = layer.move && layer.move !== 'none' && layer.colors.length > 1;
  return (
    <span
      className="absolute overflow-hidden"
      style={{
        left: `${layer.x}%`,
        top: `${layer.y}%`,
        width: `${layer.w}%`,
        height: `${layer.h}%`,
        translate: '-50% -50%',
        ...(layer.rotate ? { rotate: `${layer.rotate}deg` } : {}),
        ...look,
        ...edgeLook(layer.shape, layer.soft, corner),
      }}
      {...edgeMark(layer.shape, layer.soft)}
      {...mark}
    >
      <SoftY shape={layer.shape} soft={layer.soft}>
        <span
          className="absolute inset-0"
          style={{ background: paintOf(layer.paint, layer.colors, layer.angle) }}
        />
        {moves && <FillMotion layer={layer} />}
        <LivingLayers layers={effects} />
        {subs && (
          <SubSpace cx={`${layer.x}cqw`} cy={`${layer.y}cqh`} rotate={layer.rotate}>
            {subs}
          </SubSpace>
        )}
      </SoftY>
    </span>
  );
}

function FillMotion({ layer }: { layer: Extract<PosterLayer, { type: 'fill' }> }) {
  if (!layer.move || layer.move === 'none') return null;
  // Drawn small by the shader engine: the old CSS strip was ~4× the box (56 MB on an iPhone).
  const params: ShaderParams = {
    ...shaderParams('fill'),
    colors: layer.colors,
    speed: layer.speed ?? 1,
    angle: layer.angle,
    mode: layer.move === 'flow' ? 0 : layer.move === 'spin' ? 1 : 2,
    paint: layer.paint === 'radial' ? 1 : 0,
  };
  return <ShaderEffect params={params} />;
}

/** The poster's frame: a line (or two) round it, with rounded corners and a glow. */
function Frame({ frame }: { frame: PosterFrame }) {
  const line = (inset: number, width: number) => (
    <span
      className="pointer-events-none absolute"
      style={{
        inset: `${inset}cqmin`,
        border: `${width}cqmin solid ${frame.color}`,
        borderRadius: `${frame.radius}cqmin`,
        ...(frame.glow
          ? { boxShadow: `0 0 2.5cqmin ${frame.glow}, inset 0 0 2.5cqmin ${frame.glow}` }
          : {}),
      }}
    />
  );
  return (
    <>
      {line(frame.inset, frame.width)}
      {frame.double && line(frame.inset + frame.width * 2.5, Math.max(0.2, frame.width * 0.45))}
    </>
  );
}

/**
 * A picture layer: a box with the picture's own shape, the picture in it and its effects
 * over it (photo effects change copies of the same picture, so they line up exactly). A
 * cut-out keeps its effects inside its outline (masked by its own transparency). "cover"
 * fills the whole poster like a background photo: x/y pick the part kept in view.
 */
function Picture({
  layer,
  look,
  mark,
  subs,
}: {
  layer: Extract<PosterLayer, { type: 'image' }>;
  look: CSSProperties;
  mark: Record<string, string>;
  subs: ReactNode;
}) {
  const url = layer.url!;
  const effects = (layer.effects ?? []).filter((e) => e.kind !== 'off');
  const ratio = layer.ratio ?? null;
  // A cut-out keeps its effects and its sublayers inside its outline.
  // Living-picture effects (fire, water, wind…), unless the picture moves on its own: that
  // draws the picture itself, over them.
  const living =
    !layer.motion || layer.fit === 'cover' ? (layer.living ?? []).filter((e) => !e.off) : [];
  // The engine's picture is solid: any see-through parts (a PNG, a cut-out) come back from the
  // picture's own transparency as a mask.
  const masked = (!!layer.cutout && (effects.length > 0 || !!subs)) || living.length > 0;
  const cover = layer.fit === 'cover';
  // Pulled out of its own shape by a side handle (pictures placed freely).
  const stretch = !cover && ratio ? (layer.stretch ?? 1) : 1;
  const stretched = stretch !== 1;
  // Moving on its own (candle, heartbeat, glow): the moving copy draws it, the still one
  // stays for the bot's picture and wherever animations are off.
  const motion = !cover && layer.motion ? layer.motion : null;
  const [moving, setMoving] = useState(false);
  const [alive, setAlive] = useState(false);
  const zoomC = Math.max(1, layer.size / 100);
  const fxC = Math.min(100, Math.max(0, layer.x)) / 100;
  const fyC = Math.min(100, Math.max(0, layer.y)) / 100;
  const wC = ratio ? `max(100cqw, ${ratio} * 100cqh) * ${zoomC}` : `${zoomC * 100}cqw`;
  const hC = ratio ? `max(100cqh, 100cqw / ${ratio}) * ${zoomC}` : `${zoomC * 100}cqh`;
  // Where the picture's middle is on the poster (its sublayers are placed from there).
  const space = subs ? (
    <SubSpace
      cx={cover ? `((100cqw - ${wC}) * ${fxC} + ${wC} / 2)` : `${layer.x}cqw`}
      cy={cover ? `((100cqh - ${hC}) * ${fyC} + ${hC} / 2)` : `${layer.y}cqh`}
      rotate={layer.rotate}
    >
      {subs}
    </SubSpace>
  ) : null;
  const inner = (
    <span
      className="absolute inset-0"
      style={
        masked
          ? {
              maskImage: `url("${url}")`,
              WebkitMaskImage: `url("${url}")`,
              maskSize: '100% 100%',
              WebkitMaskSize: '100% 100%',
            }
          : undefined
      }
    >
      <img
        src={url}
        alt=""
        className={`absolute inset-0 h-full w-full ${stretched ? 'object-fill' : 'object-cover'}${moving || alive ? ' pm-under' : ''}`}
      />
      {living.length > 0 && <LayerLiving url={url} effects={living} onLive={setAlive} />}
      <LivingLayers layers={effects} image={url} />
      {space}
    </span>
  );
  const turn = layer.rotate ? { rotate: `${layer.rotate}deg` } : {};
  if (layer.fit === 'cover') {
    const zoom = Math.max(1, layer.size / 100);
    const fx = Math.min(100, Math.max(0, layer.x)) / 100;
    const fy = Math.min(100, Math.max(0, layer.y)) / 100;
    // The box is the picture's shape, just big enough to cover the poster (times the zoom);
    // x/y slide it so that part of the picture stays in view, whatever the poster's shape.
    const w = ratio ? `calc(max(100cqw, ${ratio} * 100cqh) * ${zoom})` : `${zoom * 100}cqw`;
    const h = ratio ? `calc(max(100cqh, 100cqw / ${ratio}) * ${zoom})` : `${zoom * 100}cqh`;
    return (
      <span
        className="absolute inset-0"
        style={{ ...look, filter: pictureFilter(layer.style) }}
        {...mark}
      >
        <span
          className="absolute inset-0 overflow-hidden"
          style={edgeLook(layer.shape, layer.soft, '6cqmin')}
          {...edgeMark(layer.shape, layer.soft)}
        >
          <SoftY shape={layer.shape} soft={layer.soft}>
            <span
              className="absolute"
              style={{
                width: w,
                height: h,
                left: `calc((100cqw - ${w}) * ${fx})`,
                top: `calc((100cqh - ${h}) * ${fy})`,
                ...turn,
              }}
            >
              {inner}
            </span>
          </SoftY>
        </span>
      </span>
    );
  }
  // The outline (rounded, circle, soft) is inside the styles: an outline or glow follows it.
  const edges = edgeLook(layer.shape, layer.soft, `${(layer.size * 0.12).toFixed(2)}cqmin`);
  return (
    <span
      className="absolute"
      style={{
        left: `${layer.x}%`,
        top: `${layer.y}%`,
        translate: '-50% -50%',
        ...turn,
        ...look,
        width: `${layer.size}cqmin`,
        filter: pictureFilter(layer.style),
      }}
      {...mark}
    >
      {ratio ? (
        <span
          className="relative block"
          style={{ aspectRatio: ratio / stretch, ...edges }}
          {...edgeMark(layer.shape, layer.soft)}
        >
          <SoftY shape={layer.shape} soft={layer.soft}>
            {inner}
          </SoftY>
        </span>
      ) : (
        // Older layers without a known shape: the picture sets the height.
        <span className="relative block" style={edges} {...edgeMark(layer.shape, layer.soft)}>
          <img src={url} alt="" className="invisible block w-full" />
          <SoftY shape={layer.shape} soft={layer.soft}>
            {inner}
          </SoftY>
        </span>
      )}
      {motion && <PictureMotion url={url} motion={motion} onLive={setMoving} />}
    </span>
  );
}

/** What a poster's texts say for an event or meeting: its title, day, time, place, topic. */
export function usePosterTexts() {
  const f = useFmt();
  return (x: {
    title: string;
    startsAt: string;
    endsAt?: string | null;
    location?: string | null;
    topic?: string | null;
  }): PosterTexts => ({
    title: x.title,
    date: f.weekdayDayMonth(x.startsAt),
    time: x.endsAt ? f.timeRange(x.startsAt, x.endsAt) : f.time(x.startsAt),
    place: x.location ?? null,
    topic: x.topic ?? null,
  });
}
