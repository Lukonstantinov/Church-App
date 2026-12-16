import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import {
  MAX_EFFECTS,
  layerGroups,
  MAX_POSTER_LAYERS,
  POSTER_VARIANT_VIEWS,
  BLEND_MODES,
  FILL_MOVES,
  LIVING_GROUPS,
  MAX_LIVING_EFFECTS,
  type LivingEffect,
  PICTURE_MOTIONS,
  posterLayerSchema,
  PICTURE_PARTICLES,
  PICTURE_PARTICLE_START,
  PICTURE_MOTION_DEFAULTS,
  type PictureMotion,
  LAYER_SHAPES,
  TEXT_SOURCES,
  TEXT_WARPS,
  type BlendMode,
  type FontKey,
  type GroupSummary,
  type LayerStyle,
  type MeetingMotion,
  type MotionLayer,
  type PosterBackground,
  type PosterFrame,
  type PosterLayer,
  type PosterTemplate,
  type PosterTexts,
  type PosterVariantView,
  type PosterVariants,
} from '@church/shared';
import { useFmt } from '../lib/format';
import { useT } from '../lib/i18n';
import { KIND_ICONS, makeEffect } from '../lib/livingRecipes';
import { cutOutPeople, splitGraphics, type KeepPoint } from '../lib/cutout';
import {
  clearSuspect,
  dropDraft,
  isSuspectDraft,
  readDraft,
  useDraft,
  useOpeningMark,
} from '../lib/drafts';
import { prepareCutout } from '../lib/image';
import { FullMotion, StillMotion, isSafeStart } from '../lib/perf';
import {
  posterLinks,
  useDeletePosterTemplate,
  usePosterTemplates,
  useSavePosterTemplate,
  useUploadMedia,
} from '../lib/queries';
import { askBeforeClosing, confirmDialog, haptic } from '../lib/telegram';
import { EffectSets } from './EffectSets';
import { EraserSheet } from './EraserSheet';
import { TapKeepSheet } from './TapKeepSheet';
import { FontPicker } from './FontPicker';
import { IconChevronDown, IconPlus, IconX } from './icons';
import { LayeredPoster } from './LayeredPoster';
import { LookTop } from './LookTop';
import { Group, Pill } from './LookControls';
import { MotionPicker } from './MotionPicker';
import { PosterGestures } from './PosterGestures';
import { Knob, MotionTuneControls, PALETTE, TunePanel } from './MotionTune';
import { Sheet } from './Sheet';
import { useToast } from './Toast';
import { EffectSettings } from './LivingEffectSettings';
import { CARRIED, buildGroup, captureLayers, placeMembers, previewOf } from '../lib/mergeLayers';
import { Button, DateBadge, FullscreenButton, Toggle } from './ui';

/**
 * Where a poster is shown, in the app's real shapes: the poster sent by the bot (4:5), a
 * home tile (16:10), the event or meeting screen (4:3) and, for events, the pinned card on
 * the main page.
 */
type View = 'poster' | 'tile' | 'screen' | 'pinned' | 'insta' | 'story';
type Kind = 'event' | 'meeting';
const VIEWS: Record<Kind, View[]> = {
  event: ['poster', 'tile', 'screen', 'pinned', 'insta', 'story'],
  meeting: ['poster', 'tile', 'screen', 'insta', 'story'],
};

/** Ids of effect copies a layer group carries for its layers (removed when ungrouped). */
/** Where copied layers wait to be pasted (this device). */
const CLIPBOARD = 'poster.clipboard';
const newId = () => `l${Date.now().toString(36)}${Math.floor(Math.random() * 99)}`;

/** Made-up details for the previews (a real event or meeting fills in its own). */
function useSample(kind: Kind = 'meeting') {
  const t = useT();
  const f = useFmt();
  // A sample day nine days ahead at 18:00, fixed while the screen is open.
  const [when] = useState(() => {
    const d = new Date(Date.now() + 9 * 86_400_000);
    d.setHours(18, 0, 0, 0);
    return d.toISOString();
  });
  const texts = useMemo(
    (): PosterTexts => ({
      title: kind === 'event' ? t.posters.sampleEvent : t.design.sampleTitle,
      date: f.weekdayDayMonth(when),
      time: f.time(when),
      place: t.design.sampleLocation,
      topic: t.design.sampleTopic,
    }),
    [t, f, when, kind],
  );
  return { texts, when };
}

/** An event's real words and photo, shown in the previews instead of made-up ones. */
export interface RealEvent {
  texts: PosterTexts;
  coverUrl?: string | null;
  when: string;
}

/** The poster as it will look in the app, with made-up details around it. */
function Mockup({
  view,
  kind,
  tpl,
  g,
  real,
}: {
  view: View;
  kind: Kind;
  tpl: Pick<PosterTemplate, 'background' | 'layers' | 'frame'> & {
    variants?: PosterVariants | null;
  };
  g: GroupSummary;
  /** The event's own words and photo instead of made-up ones. */
  real?: RealEvent;
}) {
  const t = useT();
  const f = useFmt();
  const sample = useSample(kind);
  const texts = real?.texts ?? sample.texts;
  const when = real?.when ?? sample.when;
  const coverUrl = real?.coverUrl;
  const win = (POSTER_VARIANT_VIEWS as readonly string[]).includes(view)
    ? (view as PosterVariantView)
    : undefined;
  const poster = (className: string) => (
    <LayeredPoster tpl={tpl} view={win} texts={texts} coverUrl={coverUrl} className={className} />
  );
  if (view === 'poster') return poster('aspect-[4/5] h-full rounded-2xl shadow-card');
  // As a post in the Instagram feed (4:5, the shape Instagram shows in full).
  if (view === 'insta')
    return (
      <div className="flex aspect-[4/6.2] h-full flex-col overflow-hidden rounded-[16px] bg-white text-black shadow-card">
        <div className="flex shrink-0 items-center gap-2 px-2.5 py-2">
          <span className="rounded-full bg-[conic-gradient(#f58529,#dd2a7b,#8134af,#515bd4,#f58529)] p-[2px]">
            <span className="block h-6 w-6 rounded-full border-2 border-white bg-[var(--brand)]" />
          </span>
          <span className="min-w-0 flex-1 truncate text-[12px] font-semibold">
            {g.name.toLowerCase().replace(/\s+/g, '_')}
          </span>
          <span className="text-[14px] leading-none">•••</span>
        </div>
        {poster('aspect-[4/5] w-full shrink-0')}
        <div className="flex shrink-0 items-center gap-3 px-2.5 pt-2 text-[17px] leading-none">
          <span>♡</span>
          <span>💬</span>
          <span>➤</span>
          <span className="ml-auto">🔖</span>
        </div>
        <div className="min-h-0 px-2.5 pt-1 text-[11px] leading-snug">
          <div className="font-semibold">{t.posters.igLikes}</div>
          <div className="truncate">
            <span className="font-semibold">{g.name.toLowerCase().replace(/\s+/g, '_')}</span>{' '}
            {texts.title} · {texts.date}
          </div>
        </div>
      </div>
    );
  // As an Instagram Story (9:16): the design fills the taller shape, with the story's own
  // bars, name and reply field over it — keep important text away from the top and bottom.
  if (view === 'story')
    return (
      <div className="relative aspect-[9/16] h-full overflow-hidden rounded-[16px] bg-black shadow-card">
        <LayeredPoster fill tpl={tpl} view={win} texts={texts} coverUrl={coverUrl} />
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/45 to-transparent px-2 pb-6 pt-2">
          <div className="flex gap-1">
            <span className="h-[2px] flex-1 rounded bg-white" />
            <span className="h-[2px] flex-1 rounded bg-white/40" />
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-white">
            <span className="h-5 w-5 rounded-full border border-white bg-[var(--brand)]" />
            <span className="text-[11px] font-semibold">
              {g.name.toLowerCase().replace(/\s+/g, '_')}
            </span>
            <span className="text-[10px] opacity-75">2h</span>
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/45 to-transparent px-2 pb-2 pt-6 text-white">
          <span className="flex-1 truncate rounded-full border border-white/70 px-3 py-1.5 text-[11px]">
            {t.posters.igReply}
          </span>
          <span className="text-[15px]">♡</span>
          <span className="text-[15px]">➤</span>
        </div>
      </div>
    );
  if (view === 'pinned')
    return (
      <div className="flex flex-col gap-1.5">
        <span className="px-1 text-[12px] font-semibold uppercase tracking-wide text-section-header">
          📌 {t.posters.views.pinned}
        </span>
        <div className="relative h-[150px] w-[280px] overflow-hidden rounded-[24px] shadow-cta">
          <LayeredPoster fill tpl={tpl} view={win} texts={texts} coverUrl={coverUrl} />
        </div>
      </div>
    );
  if (view === 'tile')
    return (
      <div className="glass flex w-[172px] flex-col overflow-hidden rounded-2xl shadow-card">
        {kind === 'meeting' ? (
          <LookTop
            look={g}
            className="isolate flex aspect-[16/10] flex-col justify-between p-2.5"
            under={<LayeredPoster fill tpl={tpl} view={win} texts={texts} coverUrl={coverUrl} />}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">
              {t.meetings.details}
            </span>
            <DateBadge {...f.dateBadge(when)} onBrand />
          </LookTop>
        ) : (
          poster('aspect-[16/10] w-full')
        )}
        <div className="flex flex-col gap-0.5 p-2.5">
          <span className="truncate text-[14px] font-semibold">
            {kind === 'meeting' ? texts.topic : texts.title}
          </span>
          <span className="truncate text-[12px] text-hint">
            {kind === 'meeting' ? f.relativeDay(when) : texts.date} · {texts.time}
          </span>
        </div>
      </div>
    );
  // The top of the event or meeting screen, as on a phone.
  return (
    <div className="flex h-full w-[220px] flex-col gap-2 overflow-hidden rounded-[26px] border-4 border-[var(--color-text)]/80 bg-[var(--color-bg)] p-2 shadow-card">
      {poster('aspect-[4/3] w-full shrink-0 rounded-[14px] shadow-card')}
      <div className="brand-gradient shrink-0 rounded-[14px] p-3 text-white shadow-card">
        <div className="text-[9px] font-bold uppercase tracking-wider opacity-80">{g.name}</div>
        <div className="truncate text-[15px] font-bold leading-tight">{texts.title}</div>
        <div className="text-[11px] opacity-85">
          {texts.date} · {texts.time}
        </div>
        {kind === 'meeting' && (
          <div className="mt-1 truncate text-[11px] font-semibold">«{texts.topic}»</div>
        )}
      </div>
      <div className="h-8 shrink-0 rounded-[12px] bg-hairline" />
    </div>
  );
}

/**
 * Design → Posters: the church's poster templates as live previews, and "New poster".
 * A template is a background and layers (pictures, texts, effects) and can be chosen for
 * any event or meeting, whose own words fill in its texts.
 */
export function PosterStudio({ g }: { g: GroupSummary }) {
  const t = useT();
  const list = usePosterTemplates();
  const { texts } = useSample();
  const [editing, setEditing] = useState<PosterTemplate | 'new' | null>(null);
  return (
    <section>
      <StillMotion.Provider value>
        <div className="motion-still grid grid-cols-3 gap-2.5">
          {(list.data ?? []).map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => setEditing(tpl)}
              className="flex flex-col gap-1 text-left active:scale-95"
            >
              <LayeredPoster
                tpl={tpl}
                texts={texts}
                className="aspect-[4/5] w-full rounded-2xl shadow-card"
              />
              <span className="truncate px-1 text-[12px] font-semibold">{tpl.name}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="glass flex aspect-[4/5] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-hint/30 text-hint active:scale-95"
          >
            <IconPlus size={24} />
            <span className="text-[12px] font-semibold">{t.posters.new}</span>
          </button>
        </div>
      </StillMotion.Provider>
      {editing && (
        <PosterEditor
          tpl={editing === 'new' ? null : editing}
          g={g}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

/** A new colour layer: covering the whole poster, under what is added after it. */
const FILL_START = {
  type: 'fill',
  x: 50,
  y: 50,
  w: 100,
  h: 100,
  rotate: 0,
  angle: 135,
} as const;

/** A starting point: a red background with the event's name in big letters. */
const STARTER: { background: PosterBackground; layers: PosterLayer[] } = {
  background: { type: 'gradient', colors: ['#e8402c', '#7a1410'], angle: 160, dim: null },
  layers: [
    {
      type: 'text',
      id: 'title',
      source: 'title',
      x: 50,
      y: 42,
      size: 60,
      rotate: 0,
      weight: 900,
      upper: true,
      color: '#111111',
    },
    {
      type: 'text',
      id: 'date',
      source: 'date',
      x: 50,
      y: 78,
      size: 22,
      rotate: 0,
      weight: 700,
      color: '#ffffff',
    },
  ],
};

/** A poster's design: background, layers (front last) and frame. */
export interface PosterDoc {
  background: PosterBackground;
  layers: PosterLayer[];
  frame: PosterFrame | null;
  /** Windows fitted by hand (tile, event screen, pinned card); the rest follow the main design. */
  variants?: PosterVariants | null;
}

/** A new design: a red background with the title and the date. */
export const starterDoc = (): PosterDoc => ({ ...STARTER, frame: null });

/**
 * A design kept on the phone gets fresh links to its pictures (they last a day or two):
 * the server signs the same pictures again.
 */
export async function freshLinks(doc: PosterDoc): Promise<PosterDoc> {
  const ids = [
    doc.background.mediaId,
    ...doc.layers.flatMap((l) => (l.type === 'image' ? [l.mediaId, l.source] : [])),
  ].filter((x): x is number => !!x);
  if (ids.length === 0) return doc;
  const links = await posterLinks([...new Set(ids)]).catch(() => ({}) as Record<number, string>);
  const link = (id: number | null | undefined, old?: string | null) =>
    (id && links[id]) || old || null;
  return {
    ...doc,
    background: { ...doc.background, url: link(doc.background.mediaId, doc.background.url) },
    layers: doc.layers.map((l) =>
      l.type === 'image'
        ? { ...l, url: link(l.mediaId, l.url), sourceUrl: link(l.source, l.sourceUrl) }
        : l,
    ),
  };
}

/**
 * Keeps a design as a draft on this phone and brings it back (with fresh picture links).
 * A draft that was on screen when the app closed itself is set aside (`aside`) instead of
 * opened: opening it again would most likely close the app again. The person can then
 * bring it back anyway or delete it (DraftAside).
 */
export function usePosterDraft(key: string, initial: () => PosterDoc) {
  const [kept] = useState(() => readDraft<PosterDoc>(key));
  const [aside, setAside] = useState(() => !!kept && isSuspectDraft(key));
  const [doc, setDoc] = useState<PosterDoc>(() => (kept && !aside ? kept.data : initial()));
  const [restored, setRestored] = useState(!!kept && !aside);
  useEffect(() => {
    if (!kept || aside) return;
    let stop = false;
    void freshLinks(kept.data).then((d) => !stop && setDoc(d));
    return () => {
      stop = true;
    };
  }, [kept, aside]);
  // While set aside the old draft stays as it is (nothing new overwrites it).
  useDraft(key, doc, aside);
  useOpeningMark(key, !aside);
  const forget = () => {
    dropDraft(key);
    clearSuspect(key);
    setAside(false);
    setRestored(false);
  };
  const restoreAnyway = () => {
    clearSuspect(key);
    setAside(false);
    setRestored(true);
  };
  return { doc, setDoc, restored, forget, aside, restoreAnyway, keptAt: kept?.at ?? null };
}

/** The card shown instead of a draft that was open when the app closed itself. */
export function DraftAside({
  at,
  onRestore,
  onDelete,
}: {
  at: number | null;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const f = useFmt();
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-[13px]">
      <div className="font-semibold">⚠️ {t.posters.draftAside}</div>
      <div className="text-hint">
        {t.posters.draftAsideHint}
        {at
          ? ` · ${f.weekdayDayMonth(new Date(at).toISOString())} ${f.time(new Date(at).toISOString())}`
          : ''}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-full bg-[var(--color-destructive,#ef4444)] px-3 py-1.5 font-semibold text-white active:scale-95"
          onClick={async () => {
            if (!(await confirmDialog(t.posters.draftDeleteConfirm))) return;
            haptic.tap();
            onDelete();
          }}
        >
          🗑 {t.posters.draftDelete}
        </button>
        <button
          type="button"
          className="rounded-full bg-hairline px-3 py-1.5 font-semibold active:scale-95"
          onClick={async () => {
            if (!(await confirmDialog(t.posters.draftRestoreConfirm))) return;
            onRestore();
          }}
        >
          {t.posters.draftRestoreAnyway}
        </button>
      </div>
    </div>
  );
}

/**
 * The layers of a design, to add, cut out, erase, order, hide and set up — the poster editor
 * and the animated poster maker both use it. The preview with finger moving is the caller's
 * (PosterGestures round LayeredPoster).
 */
export function PosterLayersEditor({
  doc,
  setDoc,
  g,
  selected,
  setSelected,
}: {
  doc: PosterDoc;
  setDoc: Dispatch<SetStateAction<PosterDoc>>;
  g: GroupSummary;
  selected: string | null;
  setSelected: (id: string | null) => void;
}) {
  const t = useT();
  const toast = useToast();
  const upload = useUploadMedia(g.id, 'event');
  const picture = useRef<HTMLInputElement>(null);
  const [pictureFor, setPictureFor] = useState<string | null>(null);
  // The next new photo also gets its people cut out onto a layer of their own.
  const [cutNew, setCutNew] = useState(false);
  const [cutting, setCutting] = useState<'loading' | 'working' | null>(null);
  const [erasing, setErasing] = useState<Extract<PosterLayer, { type: 'image' }> | null>(null);
  // «Tap what to keep» open for this picture.
  const [tapFor, setTapFor] = useState<{
    layer: Extract<PosterLayer, { type: 'image' }>;
    src: string;
  } | null>(null);
  const { background, layers, frame } = doc;
  // Layer groups: the layers being ticked for a new group, and a group being made.
  const [picking, setPicking] = useState<string[] | null>(null);
  const [grouping, setGrouping] = useState(false);
  const tg = t.posters.group;
  // Layers picked with Ctrl / ⌘ + click (a computer): copied together, grouped together.
  const [multi, setMulti] = useState<string[]>([]);
  const te = t.posters.edit;
  const setLayers = (f: (all: PosterLayer[]) => PosterLayer[]) =>
    setDoc((d) => ({ ...d, layers: f(d.layers) }));

  // Undo / redo (↶ ↷, Ctrl+Z / Ctrl+Y): the design as it was before each change; a slider
  // dragged makes one step per pause of half a second, not one per tiny move.
  const history = useRef({
    past: [] as PosterDoc[],
    future: [] as PosterDoc[],
    last: doc,
    at: 0,
    replaying: false,
  });
  const [steps, setSteps] = useState({ back: 0, forward: 0 });
  useEffect(() => {
    const h = history.current;
    if (h.last === doc) return;
    if (h.replaying) h.replaying = false;
    else {
      const now = Date.now();
      if (now - h.at > 500) {
        h.past.push(h.last);
        if (h.past.length > 80) h.past.shift();
      }
      h.at = now;
      h.future = [];
    }
    h.last = doc;
    setSteps({ back: h.past.length, forward: h.future.length });
  }, [doc]);
  const undo = () => {
    const h = history.current;
    const prev = h.past.pop();
    if (!prev) return;
    h.future.push(h.last);
    h.replaying = true;
    h.at = 0;
    setDoc(prev);
  };
  const redo = () => {
    const h = history.current;
    const next = h.future.pop();
    if (!next) return;
    h.past.push(h.last);
    h.replaying = true;
    h.at = 0;
    setDoc(next);
  };

  // Copy / paste (Ctrl+C / Ctrl+V): the picked layers with their sublayers, kept on this
  // device so they can go into another poster too.
  const copy = () => {
    const ids = multi.length ? multi : selected && selected !== 'frame' ? [selected] : [];
    const list = layerGroups(layers)
      .filter((x) => ids.includes(x.base.id) || x.subs.some((l) => ids.includes(l.id)))
      .flatMap((x) =>
        ids.includes(x.base.id) ? [x.base, ...x.subs] : x.subs.filter((l) => ids.includes(l.id)),
      );
    if (!list.length) return;
    try {
      localStorage.setItem(CLIPBOARD, JSON.stringify(list));
    } catch {
      // Full storage: nothing to paste later.
    }
    toast(te.copied(list.length));
  };
  const paste = () => {
    let list: PosterLayer[] = [];
    try {
      const parsed = posterLayerSchema
        .array()
        .safeParse(JSON.parse(localStorage.getItem(CLIPBOARD) ?? '[]'));
      if (parsed.success) list = parsed.data;
    } catch {
      return;
    }
    if (!list.length) return;
    if (layers.length + list.length > MAX_POSTER_LAYERS) return toast(te.full, 'error');
    // A little to the side, so the copy is seen; the first one can't hang on nothing.
    const copies = list.map((l, i) => {
      const c = { ...l, id: newId() + i } as PosterLayer & { x?: number | null; y?: number | null };
      const fills = c.type === 'image' && c.fit === 'cover';
      if (!fills && typeof c.x === 'number') c.x += 3;
      if (!fills && typeof c.y === 'number') c.y += 3;
      return c as PosterLayer;
    });
    setLayers((all) => {
      const at = selected ? all.findIndex((l) => l.id === selected) : -1;
      if (at < 0)
        return [
          ...all,
          ...copies.map((c, i) => (i === 0 ? ({ ...c, clip: null } as PosterLayer) : c)),
        ];
      let end = at;
      while (all[end + 1]?.clip) end++;
      return [...all.slice(0, end + 1), ...copies, ...all.slice(end + 1)];
    });
    setSelected(copies[0]!.id);
    haptic.tap();
  };

  // The keys, while the editor is open (typing in a box keeps its own undo and copy).
  const keys = useRef({ undo, redo, copy, paste });
  useEffect(() => {
    keys.current = { undo, redo, copy, paste };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const k = e.key.toLowerCase();
      // By the key's place too (Russian / Lithuanian layouts type other letters there).
      const code = e.code;
      const is = (letter: string) => k === letter || code === `Key${letter.toUpperCase()}`;
      if (is('z') && !e.shiftKey) keys.current.undo();
      else if (is('y') || (is('z') && e.shiftKey)) keys.current.redo();
      else if (is('c')) {
        if (window.getSelection()?.toString()) return;
        keys.current.copy();
      } else if (is('v')) keys.current.paste();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /**
   * The ticked layers (with their sublayers) drawn into one picture layer that keeps them.
   * Moving things are not frozen into the picture: effect sublayers and a picture's own
   * effects become the group's effect sublayers, boxed to where their layer was; living
   * effects move to the group with their areas; layers that only exist through motion (a
   * picture moving on its own, words filled by an effect) and effect layers stay apart.
   */
  async function makeGroup(ids: string[]) {
    if (grouping) return;
    const chosen = layerGroups(layers).filter((x) => ids.includes(x.base.id));
    const apart = chosen.filter(
      ({ base }) =>
        base.type === 'effect' ||
        (base.type === 'image' && !!base.motion && base.fit !== 'cover') ||
        (base.type === 'text' && !!base.effects?.length),
    );
    const baked = chosen.filter((x) => !apart.includes(x));
    if (!baked.length) {
      toast(tg.nothing, 'error');
      return;
    }
    const bakeIds = baked.map((x) => x.base.id);
    const poster = previewOf(bakeIds);
    if (!poster) return;
    setGrouping(true);
    try {
      const shot = await captureLayers(poster, bakeIds, bakeIds);
      if (!shot) {
        toast(tg.empty, 'error');
        return;
      }
      const up = await upload.mutateAsync(shot.blob);
      const { group, members, effectSubs } = buildGroup(baked, shot, up);
      const id = group.id;
      const inGroup = new Set(members.map((m) => m.id));
      setLayers((all) => {
        const last = all.reduce((n, l, i) => (inGroup.has(l.id) ? i : n), -1);
        return all
          .flatMap((l, i) => (i === last ? [group, ...effectSubs] : inGroup.has(l.id) ? [] : [l]))
          .slice(0, MAX_POSTER_LAYERS);
      });
      setSelected(id);
      setPicking(null);
      setMulti([]);
      if (apart.length) toast(tg.apart);
      haptic.success();
    } catch {
      toast(tg.failed, 'error');
    } finally {
      setGrouping(false);
    }
  }

  /** A group's layers back in its place, moved and sized as the group picture is now. */
  async function separate(l: Extract<PosterLayer, { type: 'image' }>) {
    const parsed = posterLayerSchema.array().safeParse(l.members ?? []);
    if (!parsed.success || parsed.data.length === 0) return toast(tg.failed, 'error');
    let members = parsed.data;
    if (l.membersAt) {
      const moved = posterLayerSchema
        .array()
        .safeParse(placeMembers(members, l.membersAt, { x: l.x, y: l.y, size: l.size }));
      if (moved.success) members = moved.data;
    }
    members = (await freshLinks({ ...doc, layers: members })).layers;
    setLayers((all) => {
      const i = all.findIndex((x) => x.id === l.id);
      if (i < 0) return all;
      // The group's own sublayers after it; the carried copies of the layers' effects go.
      let end = i + 1;
      while (all[end]?.clip) end++;
      const subs = all.slice(i + 1, end).filter((x) => !x.id.startsWith(CARRIED));
      const next = [...all.slice(0, i), ...members, ...subs, ...all.slice(end)];
      return next.length > MAX_POSTER_LAYERS ? all : next;
    });
    if (layers.length - 1 + members.length > MAX_POSTER_LAYERS) toast(tg.failed, 'error');
    setSelected(null);
  }

  const patch = (id: string, p: Partial<PosterLayer>) =>
    setLayers((all) => all.map((l) => (l.id === id ? ({ ...l, ...p } as PosterLayer) : l)));
  // Layers move with their sublayers: a layer that stands on its own steps over the whole
  // neighbouring group; a sublayer changes places only among its layer's sublayers.
  const move = (id: string, by: number) =>
    setLayers((all) => {
      const groups = layerGroups(all);
      const gi = groups.findIndex((x) => x.base.id === id || x.subs.some((l) => l.id === id));
      const grp = groups[gi];
      if (!grp) return all;
      if (grp.base.id === id) {
        const gj = gi + by;
        if (gj < 0 || gj >= groups.length) return all;
        [groups[gi], groups[gj]] = [groups[gj]!, groups[gi]!];
      } else {
        const i = grp.subs.findIndex((l) => l.id === id);
        const j = i + by;
        if (j < 0 || j >= grp.subs.length) return all;
        [grp.subs[i], grp.subs[j]] = [grp.subs[j]!, grp.subs[i]!];
      }
      return groups.flatMap((x) => [x.base, ...x.subs]);
    });
  /**
   * A new sublayer of `baseId`: it goes on top of that layer's sublayers and shows only
   * where that layer is (inside a cut-out, the letters, a shape).
   */
  const addSub = (baseId: string, layer: PosterLayer) => {
    haptic.tap();
    setLayers((all) => {
      if (all.length >= MAX_POSTER_LAYERS) return all;
      let at = all.findIndex((l) => l.id === baseId);
      if (at < 0) return [...all, layer];
      while (all[at + 1]?.clip) at++;
      const next = [...all];
      next.splice(at + 1, 0, { ...layer, clip: true } as PosterLayer);
      return next;
    });
    setSelected(layer.id);
  };
  // The layer a new picture becomes a sublayer of (while its file is being chosen).
  const subFor = useRef<string | null>(null);
  // A new layer goes right above the chosen one (on top when none is chosen), as in
  // Photoshop — not always to the very front.
  const add = (layer: PosterLayer) => {
    haptic.tap();
    setLayers((all) => {
      if (all.length >= MAX_POSTER_LAYERS) return all;
      const at = all.findIndex((l) => l.id === selected);
      if (at < 0) return [...all, layer];
      const next = [...all];
      next.splice(at + 1, 0, layer);
      return next;
    });
    setSelected(layer.id);
  };

  /**
   * A picture layer split in two, both placed the same: the picture without what was cut
   * out (the hole filled from around it) stays where it was, and the people — or the text
   * and drawings — go on a new layer right above it, each with its own effects, styles and
   * edges. Both remember the whole picture, so the eraser can bring parts of it back.
   * "auto" looks for people first and splits off text and drawings when there are none.
   */
  async function cutOut(
    from: Extract<PosterLayer, { type: 'image' }>,
    src: Blob | string,
    how: 'people' | 'graphics' | 'auto' = 'auto',
    /** Tapped points: keep whatever is there (any object), not only people. */
    points?: KeepPoint[],
  ) {
    try {
      let kind: 'people' | 'graphics' = how === 'graphics' ? 'graphics' : 'people';
      let cut =
        kind === 'people'
          ? await cutOutPeople(src, setCutting, points).then((c) => ({ ...c, front: c.people }))
          : (setCutting('working'), await splitGraphics(src));
      if (!cut.found && how === 'auto') {
        kind = 'graphics';
        setCutting('working');
        cut = await splitGraphics(src);
      }
      if (!cut.found) {
        toast(kind === 'people' ? t.posters.cutNone : t.posters.splitNone, 'error');
        return;
      }
      const [people, back] = await Promise.all([
        upload.mutateAsync(cut.front),
        upload.mutateAsync(cut.background),
      ]);
      const source = from.source ?? from.mediaId;
      const sourceUrl = from.source ? from.sourceUrl : from.url;
      const layer: PosterLayer = {
        ...from,
        id: newId(),
        mediaId: people.id,
        url: people.url,
        ratio: cut.ratio,
        cutout: true,
        effects: null,
        style: null,
        hidden: null,
        // Solid, whatever the photo was set to: the people cover what is below them
        // (a see-through or blended photo let the layer under it show through them).
        opacity: null,
        blend: null,
        source,
        sourceUrl,
        cut: kind,
      };
      setLayers((all) => {
        const next = all.map((l) =>
          l.id === from.id
            ? ({
                ...l,
                mediaId: back.id,
                url: back.url,
                source,
                sourceUrl,
                cut: 'under',
              } as PosterLayer)
            : l,
        );
        next.splice(next.findIndex((l) => l.id === from.id) + 1, 0, layer);
        return next.slice(-MAX_POSTER_LAYERS);
      });
      setSelected(layer.id);
      haptic.success();
      toast(kind === 'people' ? t.posters.cutDone : t.posters.splitDone);
    } catch {
      toast(t.posters.cutFailed, 'error');
    } finally {
      setCutting(null);
    }
  }

  async function pickPicture(file: File | undefined) {
    if (!file) return;
    try {
      const cut = await prepareCutout(file);
      const up = await upload.mutateAsync(cut.blob);
      const shape = { ratio: cut.ratio, cutout: cut.transparent };
      if (pictureFor === 'background') {
        setDoc((d) => ({
          ...d,
          background: { ...d.background, type: 'photo', mediaId: up.id, url: up.url },
        }));
      } else if (pictureFor) {
        patch(pictureFor, {
          mediaId: up.id,
          url: up.url,
          source: null,
          sourceUrl: null,
          ...shape,
        } as Partial<PosterLayer>);
      } else {
        // A cut-out (letters, a logo) is placed like a sticker; a plain photo fills the
        // poster, so it lines up the same in the poster, the tile and the screen.
        const layer: Extract<PosterLayer, { type: 'image' }> = {
          type: 'image',
          id: newId(),
          mediaId: up.id,
          url: up.url,
          x: 50,
          y: 50,
          size: cut.transparent ? 70 : 100,
          rotate: 0,
          fit: cut.transparent ? 'free' : 'cover',
          ...shape,
        };
        if (subFor.current) addSub(subFor.current, { ...layer, fit: 'free', size: 70 });
        else add(layer);
        if (cutNew) await cutOut(layer, cut.blob);
      }
    } catch {
      toast(t.treasury.uploadFailed, 'error');
    } finally {
      setPictureFor(null);
      setCutNew(false);
      subFor.current = null;
      if (picture.current) picture.current.value = '';
    }
  }
  const choosePicture = (forId: string | null, cut = false, sub: string | null = null) => {
    subFor.current = sub;
    setPictureFor(forId);
    setCutNew(cut);
    picture.current?.click();
  };

  // Front first in the list, as in Photoshop.
  const ordered = [...layers].reverse();
  const groups = layerGroups(layers);
  const label = (l: PosterLayer): string =>
    l.name
      ? l.name
      : l.type === 'image' && l.members?.length
        ? tg.label(l.members.length)
        : l.type === 'image'
          ? l.cut === 'people' || (!l.cut && l.cutout && l.source)
            ? t.posters.peopleLayer
            : l.cut === 'graphics'
              ? t.posters.graphicsLayer
              : l.source
                ? t.posters.backgroundLayer
                : t.posters.picture
          : l.type === 'text'
            ? l.source === 'custom'
              ? l.text || t.posters.sources.custom
              : t.posters.sources[l.source]
            : l.type === 'fill'
              ? t.posters.fillLayer(l.paint)
              : t.meetings.motions[l.kind];

  return (
    <>
      <input
        ref={picture}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void pickPicture(e.target.files?.[0])}
      />
      <div>
        <div className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-wide text-section-header">
          {t.posters.addLayer}
        </div>
        <div className="flex flex-wrap gap-2">
          <Pill on={false} onClick={() => choosePicture(null)} label={`🖼 ${t.posters.picture}`} />
          <Pill
            on={false}
            onClick={() => choosePicture(null, true)}
            label={`✂️ ${t.posters.pictureNoBg}`}
          />
          <Pill
            on={false}
            onClick={() =>
              add({
                type: 'text',
                id: newId(),
                source: 'custom',
                text: t.posters.sampleWords,
                x: 50,
                y: 50,
                size: 30,
                rotate: 0,
              })
            }
            label={`T ${t.posters.text}`}
          />
          <Pill
            on={false}
            onClick={() =>
              add({
                ...FILL_START,
                id: newId(),
                paint: 'color',
                colors: ['#111111'],
                opacity: 0.5,
              })
            }
            label={`🎨 ${t.posters.colorLayer}`}
          />
          <Pill
            on={false}
            onClick={() =>
              add({
                ...FILL_START,
                id: newId(),
                paint: 'linear',
                colors: ['#7c3aed', '#ec4899', '#f59e0b'],
                move: 'flow',
                opacity: 0.7,
                blend: 'overlay',
              })
            }
            label={`🌈 ${t.posters.gradientLayer}`}
          />
          <Pill
            on={false}
            onClick={() => add({ type: 'effect', id: newId(), kind: 'sparkle' })}
            label={`✨ ${t.posters.effect}`}
          />
        </div>
        <p className="mt-1.5 px-1 text-[12px] text-hint">{t.posters.pictureHint}</p>
        <p className="mt-1 px-1 text-[12px] text-hint">{t.posters.cutHint}</p>
        {cutting && (
          <p className="mt-2 rounded-xl bg-hairline px-3 py-2 text-[13px] font-semibold">
            ✂️ {cutting === 'loading' ? t.posters.cutLoading : t.posters.cutWorking}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="px-1 text-[13px] font-semibold uppercase tracking-wide text-section-header">
          {t.posters.layers}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" small disabled={!steps.back} onClick={undo}>
            ↶ {te.undo}
          </Button>
          <Button variant="secondary" small disabled={!steps.forward} onClick={redo}>
            ↷ {te.redo}
          </Button>
          <Button
            variant="secondary"
            small
            disabled={!multi.length && (!selected || selected === 'frame')}
            onClick={copy}
          >
            ⧉ {te.copy}
          </Button>
          <Button variant="secondary" small onClick={paste}>
            📋 {te.paste}
          </Button>
        </div>
        <p className="px-1 text-[12px] text-hint">{te.keysHint}</p>
        {picking === null ? (
          <div className="flex flex-col gap-1">
            <Button variant="secondary" onClick={() => setPicking(multi)}>
              {multi.length ? tg.make(multi.length) : tg.start}
            </Button>
            <p className="px-1 text-[12px] text-hint">{tg.hint}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-2 rounded-2xl bg-hairline p-3">
            <div className="text-[13px] font-semibold">{tg.pick}</div>
            {[...groups].reverse().map(({ base }) =>
              base.hidden ? null : (
                <label key={base.id} className="flex items-center gap-2.5 text-[14px]">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-[var(--brand)]"
                    checked={picking.includes(base.id)}
                    onChange={(e) =>
                      setPicking((p) =>
                        p
                          ? e.target.checked
                            ? [...p, base.id]
                            : p.filter((x) => x !== base.id)
                          : p,
                      )
                    }
                  />
                  <span className="truncate">
                    {base.type === 'image'
                      ? '🖼'
                      : base.type === 'text'
                        ? 'T'
                        : base.type === 'fill'
                          ? '🎨'
                          : '✨'}{' '}
                    {label(base)}
                  </span>
                </label>
              ),
            )}
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setPicking(null)}>
                {tg.cancel}
              </Button>
              <Button
                disabled={picking.length < 1 || grouping}
                onClick={() => void makeGroup(picking)}
              >
                {grouping ? tg.working : tg.make(picking.length)}
              </Button>
            </div>
          </div>
        )}
        {/* The frame is in front of everything. */}
        <LayerRow
          title={t.posters.frame}
          icon="▢"
          hidden={!frame}
          open={selected === 'frame'}
          onOpen={() => setSelected(selected === 'frame' ? null : 'frame')}
        >
          <FrameSettings value={frame} onChange={(f) => setDoc((d) => ({ ...d, frame: f }))} />
        </LayerRow>
        {ordered.map((l, i) => {
          // Sublayers sit (indented) above the layer they belong to, as they are drawn.
          const grp = groups.find((x) => x.base.id === l.id || x.subs.some((s) => s.id === l.id));
          const sub = !!grp && grp.base.id !== l.id;
          const si = sub ? grp.subs.findIndex((s) => s.id === l.id) : -1;
          const gi = grp ? groups.indexOf(grp) : -1;
          const canUp = sub ? si < grp!.subs.length - 1 : gi < groups.length - 1;
          const canDown = sub ? si > 0 : gi > 0;
          const below = layers[layers.length - 1 - i - 1];
          return (
            <LayerRow
              key={l.id}
              title={label(l)}
              sub={sub}
              note={sub ? t.posters.subOf(label(grp!.base)) : undefined}
              icon={
                l.type === 'image' ? '🖼' : l.type === 'text' ? 'T' : l.type === 'fill' ? '🎨' : '✨'
              }
              thumb={l.type === 'image' ? l.url : null}
              hidden={!!l.hidden}
              open={selected === l.id}
              picked={multi.includes(l.id)}
              onOpen={(e) => {
                // Ctrl / ⌘ + click picks several layers (to copy or group them).
                if (e?.ctrlKey || e?.metaKey || e?.shiftKey) {
                  setMulti((m) => (m.includes(l.id) ? m.filter((x) => x !== l.id) : [...m, l.id]));
                  return;
                }
                setMulti([]);
                setSelected(selected === l.id ? null : l.id);
              }}
              onHide={() => patch(l.id, { hidden: !l.hidden })}
              onUp={canUp ? () => move(l.id, 1) : undefined}
              onDown={canDown ? () => move(l.id, -1) : undefined}
              onDelete={() => {
                // Its sublayers stay, as layers of their own.
                setLayers((all) =>
                  all
                    .filter((x) => x.id !== l.id)
                    .map((x) =>
                      !sub && grp?.subs.some((s) => s.id === x.id)
                        ? ({ ...x, clip: null } as PosterLayer)
                        : x,
                    ),
                );
                setSelected(null);
              }}
            >
              <label className="flex flex-col gap-1 text-[12px] text-hint">
                {te.name}
                <input
                  value={l.name ?? ''}
                  maxLength={40}
                  placeholder={label({ ...l, name: null } as PosterLayer)}
                  onChange={(e) => patch(l.id, { name: e.target.value || null })}
                  className="rounded-xl bg-hairline px-3 py-2 text-[15px] text-[var(--color-text)] outline-none"
                />
              </label>
              {l.type === 'image' && l.members?.length ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-hairline px-3 py-2">
                  <span className="text-[13px] font-semibold">{tg.label(l.members.length)}</span>
                  <Button variant="secondary" small onClick={() => void separate(l)}>
                    {tg.separate}
                  </Button>
                </div>
              ) : null}
              <SubLayerControls
                clip={!!l.clip}
                // The lowest layer has nothing under it to show on.
                canClip={!!below}
                onClip={(clip) => patch(l.id, { clip: clip || null })}
                full={layers.length >= MAX_POSTER_LAYERS}
                onAdd={
                  sub
                    ? undefined
                    : (kind) => {
                        if (kind === 'picture') return choosePicture(null, false, l.id);
                        addSub(
                          l.id,
                          kind === 'text'
                            ? {
                                type: 'text',
                                id: newId(),
                                source: 'custom',
                                text: t.posters.sampleWords,
                                x: 'x' in l && l.x != null ? l.x : 50,
                                y: 'y' in l && l.y != null ? l.y : 50,
                                size: 24,
                                rotate: 0,
                              }
                            : kind === 'effect'
                              ? { type: 'effect', id: newId(), kind: 'sparkle' }
                              : {
                                  ...FILL_START,
                                  id: newId(),
                                  paint: kind === 'color' ? 'color' : 'linear',
                                  colors:
                                    kind === 'color'
                                      ? ['#ec4899']
                                      : ['#7c3aed', '#ec4899', '#f59e0b'],
                                  ...(kind === 'gradient' ? { move: 'flow' as const } : {}),
                                },
                        );
                      }
                }
              />
              <LayerSettings
                layer={l}
                onChange={(p) => patch(l.id, p)}
                onPicture={() => choosePicture(l.id)}
                onCut={
                  l.type === 'image' && l.url && !cutting
                    ? (how) => {
                        const src = l.sourceUrl && !l.cutout ? l.sourceUrl : l.url!;
                        if (how === 'tap') setTapFor({ layer: l, src });
                        else void cutOut(l, src, how);
                      }
                    : undefined
                }
                onErase={l.type === 'image' && l.url ? () => setErasing(l) : undefined}
                cutting={cutting}
              />
            </LayerRow>
          );
        })}
        <LayerRow
          title={t.posters.background}
          icon="▦"
          thumb={background.type === 'photo' ? background.url : null}
          hidden={false}
          open={selected === 'background'}
          onOpen={() => setSelected(selected === 'background' ? null : 'background')}
        >
          <BackgroundSettings
            value={background}
            onChange={(b) => setDoc((d) => ({ ...d, background: b }))}
            onPhoto={() => choosePicture('background')}
          />
        </LayerRow>
      </div>
      {tapFor && (
        <TapKeepSheet
          src={tapFor.src}
          onClose={() => setTapFor(null)}
          onCut={(points) => {
            const job = tapFor;
            setTapFor(null);
            void cutOut(job.layer, job.src, 'people', points);
          }}
        />
      )}
      {erasing?.url && (
        <EraserSheet
          url={erasing.url}
          sourceUrl={erasing.sourceUrl}
          onClose={() => setErasing(null)}
          onDone={async (blob) => {
            try {
              const up = await upload.mutateAsync(blob);
              // Rubbed-out parts make it see-through: effects then follow its outline.
              patch(erasing.id, { mediaId: up.id, url: up.url, cutout: true });
            } catch {
              toast(t.treasury.uploadFailed, 'error');
              throw new Error('upload');
            }
          }}
        />
      )}
    </>
  );
}

/**
 * An event's own poster, edited with its real title, date and photo in every window.
 * Saved as a poster made for this event only (not listed church-wide); `tpl` is the
 * event's current poster, or a template to start from.
 */
export function EventPosterEditor({
  tpl,
  g,
  real,
  onSaved,
  onClose,
}: {
  tpl: PosterTemplate | null;
  g: GroupSummary;
  real: RealEvent;
  onSaved: (saved: PosterTemplate) => void;
  onClose: () => void;
}) {
  return <PosterEditor tpl={tpl} g={g} real={real} onSaved={onSaved} onClose={onClose} />;
}

function PosterEditor({
  tpl,
  g,
  real,
  onSaved,
  onClose,
}: {
  tpl: PosterTemplate | null;
  g: GroupSummary;
  real?: RealEvent;
  onSaved?: (saved: PosterTemplate) => void;
  onClose: () => void;
}) {
  // Someone else's template, or a church-wide one, is copied into the event's own poster.
  const own = !!real && !!tpl && tpl.eventOnly && tpl.mine;
  const startId = real ? (own ? tpl!.id : undefined) : tpl?.id;
  const t = useT();
  const toast = useToast();
  const save = useSavePosterTemplate();
  const remove = useDeletePosterTemplate();
  const draftKey = real ? `poster.event.${tpl?.id ?? 'new'}` : `poster.${tpl?.id ?? 'new'}`;
  const { doc, setDoc, restored, forget, aside, restoreAnyway, keptAt } = usePosterDraft(
    draftKey,
    () =>
      tpl
        ? {
            background: tpl.background,
            layers: tpl.layers,
            frame: tpl.frame,
            variants: tpl.variants,
          }
        : starterDoc(),
  );
  const [name, setName] = useState(
    () =>
      (aside ? null : readDraft<string>(`${draftKey}.name`)?.data) ??
      tpl?.name ??
      t.posters.defaultName,
  );
  useDraft(`${draftKey}.name`, name, aside);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<View>('poster');
  const [kind, setKind] = useState<Kind>('event');
  // The window being looked at, when it can have a version of its own.
  const win = (POSTER_VARIANT_VIEWS as readonly string[]).includes(view)
    ? (view as PosterVariantView)
    : null;
  const ownVersion = win ? doc.variants?.[win] : undefined;
  // What the editor below changes: this window's own version, or the main design.
  const shown: PosterDoc = ownVersion
    ? { ...ownVersion, frame: ownVersion.frame ?? null, variants: doc.variants }
    : doc;
  const setShown: Dispatch<SetStateAction<PosterDoc>> = (next) => {
    if (!win || !ownVersion) return setDoc(next);
    setDoc((d) => {
      const cur = d.variants?.[win];
      if (!cur) return d;
      const upd = typeof next === 'function' ? next({ ...cur, frame: cur.frame ?? null }) : next;
      return {
        ...d,
        variants: {
          ...d.variants,
          [win]: { background: upd.background, layers: upd.layers, frame: upd.frame },
        },
      };
    });
  };
  const customize = () =>
    win &&
    setDoc((d) => ({
      ...d,
      variants: {
        ...d.variants,
        [win]: { background: d.background, layers: d.layers, frame: d.frame },
      },
    }));
  const autoFit = () =>
    win &&
    setDoc((d) => {
      const rest = { ...d.variants };
      delete rest[win];
      return { ...d, variants: Object.keys(rest).length ? rest : null };
    });
  // Closing Telegram by mistake asks first (the draft is kept anyway).
  useEffect(() => askBeforeClosing(), []);

  const patch = (id: string, p: Partial<PosterLayer>) =>
    setShown((d) => ({
      ...d,
      layers: d.layers.map((l) => (l.id === id ? ({ ...l, ...p } as PosterLayer) : l)),
    }));

  async function submit() {
    try {
      const saved = await save.mutateAsync({
        id: startId,
        eventOnly: real ? true : undefined,
        variants: doc.variants ?? null,
        name: name.trim() || t.posters.defaultName,
        background: doc.background,
        layers: doc.layers,
        frame: doc.frame,
      });
      forget();
      dropDraft(`${draftKey}.name`);
      haptic.success();
      toast(t.common.saved);
      onSaved?.(saved);
      onClose();
    } catch {
      toast(t.common.saveFailed, 'error');
    }
  }

  return (
    <Sheet wide open onClose={onClose} title={tpl ? `🖼 ${tpl.name}` : `🖼 ${t.posters.new}`}>
      <div className="flex flex-col gap-4 px-4 pb-4 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-6">
        {/* The poster in the chosen shape, pinned while the settings scroll (on a computer
            it stands on the left, big, with the settings beside it). */}
        <div className="sticky top-0 z-20 -mx-4 rounded-b-[22px] bg-[var(--color-section)] px-4 pb-3 pt-1 shadow-card lg:mx-0 lg:rounded-[22px] lg:pt-3">
          <div className="mb-1.5 flex justify-end lg:mb-0">
            <FullscreenButton />
          </div>
          <div className="mb-1.5 flex justify-center gap-1.5">
            {(real ? ([] as const) : (['event', 'meeting'] as const)).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  if (!VIEWS[k].includes(view)) setView('poster');
                }}
                className={`rounded-full px-3 py-1 text-[12px] font-semibold ${
                  kind === k
                    ? 'bg-[var(--color-text)] text-[var(--color-bg)]'
                    : 'bg-hairline text-hint'
                }`}
              >
                {k === 'event' ? t.posters.forEvent : t.posters.forMeeting}
              </button>
            ))}
          </div>
          <div className="mb-2 flex flex-wrap justify-center gap-1.5">
            {VIEWS[kind].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`rounded-full px-3 py-1 text-[12px] font-semibold ${
                  view === v ? 'brand-gradient text-white shadow-cta' : 'bg-hairline text-hint'
                }`}
              >
                {t.posters.views[v]}
              </button>
            ))}
          </div>
          <PosterGestures
            layers={shown.layers}
            selected={selected}
            onSelect={setSelected}
            onPatch={patch}
            outline
          >
            {/* What is being designed always moves, whatever the phone's graphics setting —
                except right after the app closed itself (that start stays still). */}
            <FullMotion.Provider value={!isSafeStart()}>
              <div className="flex h-[262px] items-center justify-center lg:h-[68vh]">
                <Mockup view={view} kind={kind} tpl={doc} g={g} real={real} />
              </div>
            </FullMotion.Provider>
          </PosterGestures>
          {win && (
            <div className="mt-1.5 flex items-center justify-center gap-2 text-[12px]">
              <span className="text-hint">
                {ownVersion ? t.posters.ownWindow : t.posters.autoWindow}
              </span>
              <button
                type="button"
                onClick={ownVersion ? autoFit : customize}
                className="rounded-full bg-hairline px-3 py-1 font-semibold"
              >
                {ownVersion ? `↺ ${t.posters.autoFit}` : `✂️ ${t.posters.customize}`}
              </button>
            </div>
          )}
          <p className="mt-1.5 text-center text-[11px] text-hint">{t.posters.dragHint}</p>
        </div>

        <div className="flex flex-col gap-4">
          {aside && (
            <DraftAside
              at={keptAt}
              onDelete={() => {
                forget();
                dropDraft(`${draftKey}.name`);
              }}
              onRestore={() => {
                restoreAnyway();
                const n = readDraft<string>(`${draftKey}.name`)?.data;
                if (n) setName(n);
              }}
            />
          )}
          {restored && (
            <div className="flex items-center gap-2 rounded-xl bg-hairline px-3 py-2 text-[13px]">
              <span className="flex-1">💾 {t.posters.draftRestored}</span>
              <button
                type="button"
                className="font-semibold text-link"
                onClick={async () => {
                  if (!(await confirmDialog(t.posters.draftDiscardConfirm))) return;
                  forget();
                  dropDraft(`${draftKey}.name`);
                  setDoc(
                    tpl
                      ? { background: tpl.background, layers: tpl.layers, frame: tpl.frame }
                      : starterDoc(),
                  );
                  setName(tpl?.name ?? t.posters.defaultName);
                }}
              >
                {t.posters.draftDiscard}
              </button>
            </div>
          )}

          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder={t.posters.name}
            className="rounded-xl bg-hairline px-3 py-2.5 text-[16px] outline-none placeholder:text-hint"
          />

          <PosterLayersEditor
            doc={shown}
            setDoc={setShown}
            g={g}
            selected={selected}
            setSelected={setSelected}
          />

          <Button disabled={save.isPending} onClick={() => void submit()}>
            {save.isPending ? t.common.saving : t.common.save}
          </Button>
          {!real && tpl?.mine !== false && tpl && (
            <Button
              variant="secondary"
              disabled={remove.isPending}
              onClick={async () => {
                if (!(await confirmDialog(t.posters.deleteConfirm))) return;
                await remove.mutateAsync(tpl.id).catch(() => toast(t.common.actionFailed, 'error'));
                forget();
                onClose();
              }}
            >
              {t.posters.delete}
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** One layer in the list: show/hide, move up/down, delete; tap to open its settings. */
function LayerRow({
  title,
  icon,
  thumb,
  sub,
  note,
  hidden,
  open,
  picked,
  onOpen,
  onHide,
  onUp,
  onDown,
  onDelete,
  children,
}: {
  title: string;
  icon: string;
  thumb?: string | null;
  /** A sublayer: drawn indented under the layer it shows on, with a note naming it. */
  sub?: boolean;
  note?: string;
  hidden: boolean;
  open: boolean;
  /** Picked with Ctrl / ⌘ + click (several at once). */
  picked?: boolean;
  onOpen: (e?: React.MouseEvent) => void;
  onHide?: () => void;
  onUp?: () => void;
  onDown?: () => void;
  onDelete?: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const small =
    'flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-hairline text-[14px] active:scale-90 disabled:opacity-30';
  return (
    <div
      className={`glass rounded-2xl ${sub ? 'ml-6 border-l-2 border-[var(--brand)]' : ''} ${open ? 'ring-2 ring-[var(--brand)]' : ''} ${picked ? 'outline-dashed outline-2 outline-offset-2 outline-[var(--brand)]' : ''} ${hidden ? 'opacity-60' : ''}`}
    >
      <div className="flex items-center gap-2 p-2">
        <button
          type="button"
          onClick={onOpen}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          {thumb ? (
            <img
              src={thumb}
              alt=""
              className="h-9 w-9 shrink-0 rounded-lg bg-[repeating-conic-gradient(#ccc_0_25%,#fff_0_50%)] bg-[length:10px_10px] object-contain"
            />
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-hairline text-[16px] font-bold">
              {icon}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{title}</span>
            {note && <span className="block truncate text-[11px] text-hint">↳ {note}</span>}
          </span>
          <IconChevronDown
            size={18}
            className={`shrink-0 text-hint transition ${open ? 'rotate-180' : ''}`}
          />
        </button>
        {onHide && (
          <button type="button" aria-label={t.posters.hide} onClick={onHide} className={small}>
            {hidden ? '◌' : '👁'}
          </button>
        )}
        {(onUp || onDown) && (
          <>
            <button type="button" aria-label="up" disabled={!onUp} onClick={onUp} className={small}>
              ↑
            </button>
            <button
              type="button"
              aria-label="down"
              disabled={!onDown}
              onClick={onDown}
              className={small}
            >
              ↓
            </button>
          </>
        )}
        {onDelete && (
          <button
            type="button"
            aria-label={t.posters.deleteLayer}
            onClick={onDelete}
            className={small}
          >
            <IconX size={14} />
          </button>
        )}
      </div>
      {open && <div className="flex flex-col gap-4 border-t border-hairline p-3">{children}</div>}
    </div>
  );
}

/**
 * Sublayers, at the top of a layer's settings: adding one to this layer (it shows only
 * where this layer is), and making this layer itself a sublayer of the one under it.
 */
function SubLayerControls({
  clip,
  canClip,
  onClip,
  onAdd,
  full,
}: {
  clip: boolean;
  canClip: boolean;
  onClip: (clip: boolean) => void;
  /** None for a sublayer (they don't nest). */
  onAdd?: (kind: 'picture' | 'text' | 'color' | 'gradient' | 'effect') => void;
  full: boolean;
}) {
  const t = useT();
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-hairline p-2.5">
      {onAdd && !full && (
        <div>
          <div className="mb-1.5 text-[13px] font-semibold">{t.posters.subAdd}</div>
          <div className="flex flex-wrap gap-1.5">
            <Pill
              on={false}
              onClick={() => onAdd('gradient')}
              label={`🌈 ${t.posters.gradientLayer}`}
            />
            <Pill on={false} onClick={() => onAdd('color')} label={`🎨 ${t.posters.colorLayer}`} />
            <Pill on={false} onClick={() => onAdd('effect')} label={`✨ ${t.posters.effect}`} />
            <Pill on={false} onClick={() => onAdd('picture')} label={`🖼 ${t.posters.picture}`} />
            <Pill on={false} onClick={() => onAdd('text')} label={`T ${t.posters.text}`} />
          </div>
          <p className="mt-1.5 text-[12px] text-hint">{t.posters.subHint}</p>
        </div>
      )}
      {(canClip || clip) && <Toggle label={t.posters.subClip} checked={clip} onChange={onClip} />}
    </div>
  );
}

/** A row of colours: the palette, any colour, and (optionally) none. */
function ColorDots({
  value,
  onChange,
  allowNone,
}: {
  value: string | null | undefined;
  onChange: (c: string | null) => void;
  allowNone?: boolean;
}) {
  const t = useT();
  const own = !!value && !PALETTE.includes(value);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {allowNone && <Pill on={!value} onClick={() => onChange(null)} label={t.posters.none} />}
      {PALETTE.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={c}
          onClick={() => onChange(c)}
          className={`h-7 w-7 rounded-full ring-1 ring-black/10 active:scale-90 ${value === c ? 'ring-2 ring-[var(--text)] ring-offset-2' : ''}`}
          style={{ background: c }}
        />
      ))}
      <label
        className={`relative h-7 w-7 cursor-pointer overflow-hidden rounded-full ${own ? 'ring-2 ring-[var(--text)] ring-offset-2' : ''}`}
        style={{
          background: own
            ? value!
            : 'conic-gradient(#ef4444,#f59e0b,#22c55e,#06b6d4,#6366f1,#d946ef,#ef4444)',
        }}
      >
        <input
          type="color"
          value={value ?? '#ffffff'}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
}

const pct = (v: number) => `${Math.round(v)}%`;

/** Where it sits, how big, how turned; how see-through; how it blends with what is below. */
function PlaceAndLook({
  layer,
  onChange,
}: {
  layer: PosterLayer;
  onChange: (p: Partial<PosterLayer>) => void;
}) {
  const t = useT();
  // A photo filling the poster: x/y pick the part in view, size zooms in.
  const cover = layer.type === 'image' && layer.fit === 'cover';
  return (
    <>
      {layer.type === 'fill' && (
        <Group title={t.posters.position}>
          <div className="flex flex-col gap-3">
            <Knob
              label={t.posters.x}
              value={layer.x}
              min={-20}
              max={120}
              step={1}
              show={pct}
              onChange={(x) => onChange({ x })}
            />
            <Knob
              label={t.posters.y}
              value={layer.y}
              min={-20}
              max={120}
              step={1}
              show={pct}
              onChange={(y) => onChange({ y })}
            />
            <Knob
              label={t.posters.width}
              value={layer.w}
              min={4}
              max={200}
              step={1}
              show={pct}
              onChange={(w) => onChange({ w })}
            />
            <Knob
              label={t.posters.height}
              value={layer.h}
              min={4}
              max={200}
              step={1}
              show={pct}
              onChange={(h) => onChange({ h })}
            />
            <Knob
              label={t.posters.rotate}
              value={layer.rotate}
              min={-180}
              max={180}
              step={1}
              show={(v) => `${v}°`}
              onChange={(rotate) => onChange({ rotate })}
            />
          </div>
        </Group>
      )}
      {layer.type === 'effect' && (
        <Group title={t.posters.position}>
          <div className="flex flex-col gap-3">
            {(
              [
                ['x', t.posters.x, 50, -20, 120],
                ['y', t.posters.y, 50, -20, 120],
                ['w', t.posters.width, 100, 5, 200],
                ['h', t.posters.height, 100, 5, 200],
              ] as const
            ).map(([k, label, base, min, max]) => (
              <Knob
                key={k}
                label={label}
                value={layer[k] ?? base}
                min={min}
                max={max}
                step={1}
                show={pct}
                onChange={(v) => onChange({ [k]: v })}
              />
            ))}
            <button
              type="button"
              onClick={() => onChange({ x: null, y: null, w: null, h: null })}
              className="self-start text-[13px] font-semibold text-link"
            >
              ↺ {t.posters.wholePoster}
            </button>
          </div>
        </Group>
      )}
      {layer.type !== 'effect' && layer.type !== 'fill' && (
        <Group title={t.posters.position}>
          <div className="flex flex-col gap-3">
            <Knob
              label={t.posters.x}
              value={layer.x}
              min={cover ? 0 : -20}
              max={cover ? 100 : 120}
              step={1}
              show={pct}
              onChange={(x) => onChange({ x })}
            />
            <Knob
              label={t.posters.y}
              value={layer.y}
              min={cover ? 0 : -20}
              max={cover ? 100 : 120}
              step={1}
              show={pct}
              onChange={(y) => onChange({ y })}
            />
            <Knob
              label={cover ? t.posters.zoom : t.posters.size}
              value={layer.size}
              min={cover ? 100 : 4}
              // Dragged bigger by its handles than the slider goes: the slider follows.
              max={Math.max(cover ? 300 : 200, Math.ceil(layer.size))}
              step={1}
              show={pct}
              onChange={(size) => onChange({ size })}
            />
            {layer.type === 'image' && !cover && !!layer.ratio && (
              <Knob
                label={t.posters.stretch}
                value={layer.stretch ?? 1}
                min={0.25}
                max={Math.max(4, Math.ceil(layer.stretch ?? 1))}
                step={0.05}
                show={(v) => `×${v.toFixed(2)}`}
                onChange={(stretch) => onChange({ stretch: stretch === 1 ? null : stretch })}
              />
            )}
            <Knob
              label={t.posters.rotate}
              value={layer.rotate}
              min={-180}
              max={180}
              step={1}
              show={(v) => `${v}°`}
              onChange={(rotate) => onChange({ rotate })}
            />
          </div>
        </Group>
      )}
      <Knob
        label={t.posters.opacity}
        value={layer.opacity ?? 1}
        min={0.05}
        max={1}
        step={0.05}
        show={(v) => pct(v * 100)}
        onChange={(opacity) => onChange({ opacity })}
      />
      <Group title={t.posters.blend}>
        <div className="flex flex-wrap gap-1.5">
          {BLEND_MODES.map((b) => (
            <Pill
              key={b}
              on={(layer.blend ?? 'normal') === b}
              onClick={() => onChange({ blend: b as BlendMode })}
              label={t.posters.blends[b]}
            />
          ))}
        </div>
      </Group>
    </>
  );
}

/** Layer styles: drop shadow, outer glow, stroke, bevel. */
function StyleControls({
  value,
  onChange,
}: {
  value: LayerStyle | null | undefined;
  onChange: (s: LayerStyle) => void;
}) {
  const t = useT();
  const s = value ?? {};
  const set = (p: Partial<LayerStyle>) => onChange({ ...s, ...p });
  return (
    <Group title={t.posters.styles}>
      <div className="flex flex-col gap-3">
        <Knob
          label={t.posters.shadow}
          value={s.shadow ?? 0}
          min={0}
          max={1}
          step={0.05}
          show={(v) => pct(v * 100)}
          onChange={(shadow) => set({ shadow: shadow || null })}
        />
        <div>
          <div className="mb-1.5 text-[14px]">{t.posters.glow}</div>
          <ColorDots value={s.glow} onChange={(glow) => set({ glow })} allowNone />
        </div>
        <div>
          <div className="mb-1.5 text-[14px]">{t.posters.stroke}</div>
          <ColorDots
            value={s.stroke}
            onChange={(stroke) =>
              set({ stroke, strokeWidth: stroke ? (s.strokeWidth ?? 4) : null })
            }
            allowNone
          />
        </div>
        {s.stroke && (
          <Knob
            label={t.posters.strokeWidth}
            value={s.strokeWidth ?? 4}
            min={1}
            max={12}
            step={1}
            show={(v) => `${v}`}
            onChange={(strokeWidth) => set({ strokeWidth })}
          />
        )}
        <Toggle label={t.posters.bevel} checked={!!s.bevel} onChange={(bevel) => set({ bevel })} />
      </div>
    </Group>
  );
}

/** Pictures saved before their shape was known get it now (their effects line up then). */
function useKnownRatio(
  layer: Extract<PosterLayer, { type: 'image' }>,
  onChange: (p: Partial<PosterLayer>) => void,
) {
  const url = layer.url;
  const known = layer.ratio != null;
  useEffect(() => {
    if (known || !url) return;
    const img = new Image();
    img.onload = () =>
      img.naturalHeight && onChange({ ratio: img.naturalWidth / img.naturalHeight });
    img.src = url;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, url]);
}

/**
 * Effects of one layer only (a picture, a text, a colour layer): several at once, tap
 * again to remove, saved sets to apply with one tap.
 */
function LayerEffects({
  title,
  hint,
  list,
  onChange,
  children,
}: {
  title: string;
  hint: string;
  list: MotionLayer[];
  onChange: (effects: MotionLayer[]) => void;
  children?: ReactNode;
}) {
  const t = useT();
  const kinds = list.map((e) => e.kind);
  // The first of each kind is the one the picker shows; the same kind again further down
  // the list is a copy with settings of its own (smoke from both sides, two ribbons).
  const firstAt = (m: MeetingMotion) => list.findIndex((e) => e.kind === m);
  const copies = list.map((e, i) => ({ e, i })).filter(({ e, i }) => firstAt(e.kind) !== i);
  const picked = [...new Set(kinds)];
  // A copy starts turned round (from the other side), with the original's other settings.
  const addCopy = (m: MeetingMotion) => {
    const base = list[firstAt(m)]?.tune ?? {};
    haptic.tap();
    onChange([...list, { kind: m, tune: { ...base, angle: ((base.angle ?? 0) + 180) % 360 } }]);
  };
  return (
    <Group title={title}>
      <p className="mb-2 px-1 text-[12px] text-hint">{hint}</p>
      {children}
      <div className="mb-3">
        <EffectSets current={list} onApply={onChange} />
      </div>
      <MotionPicker
        value={null}
        onChange={() => undefined}
        many={{
          values: picked,
          toggle: (m) =>
            onChange(
              m === 'off'
                ? []
                : kinds.includes(m)
                  ? list.filter((e) => e.kind !== m)
                  : [...list, { kind: m }].slice(-MAX_EFFECTS),
            ),
        }}
        tuneOf={(m) => list[firstAt(m)]?.tune ?? null}
        onTune={(m, tune) => {
          const at = firstAt(m);
          onChange(list.map((e, i) => (i === at ? { ...e, tune } : e)));
        }}
      />
      {/* The same effect again, each with its own settings. */}
      {picked.length > 0 && list.length < MAX_EFFECTS && (
        <div className="mt-3 flex flex-col gap-2">
          <div className="px-1 text-[13px] text-hint">{t.events.effectCopyHint}</div>
          <div className="flex flex-wrap gap-2">
            {picked
              .filter((m) => m !== 'custom')
              .map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => addCopy(m)}
                  className="rounded-full bg-hairline px-3 py-1.5 text-[13px] font-semibold active:scale-95"
                >
                  ＋ {t.meetings.motions[m]}
                </button>
              ))}
          </div>
        </div>
      )}
      {copies.map(({ e, i }) => (
        <div key={`${e.kind}${i}`} className="mt-3">
          <TunePanel title={`${t.meetings.motions[e.kind]} · ${t.events.effectCopy}`}>
            <MotionTuneControls
              kind={e.kind}
              tune={e.tune ?? {}}
              onChange={(tune) => onChange(list.map((x, j) => (j === i ? { ...x, tune } : x)))}
            />
            <button
              type="button"
              onClick={() => onChange(list.filter((_, j) => j !== i))}
              className="mt-3 text-[13px] font-semibold text-destructive"
            >
              {t.events.effectCopyRemove}
            </button>
          </TunePanel>
        </div>
      ))}
    </Group>
  );
}

/**
 * «Living picture» effects on a picture layer (LayerLiving): the same effects, picker and
 * settings as the «🎞 Живая картина» screen, each placed on part of the picture by sliders.
 */
function LayerLivingControls({
  list,
  paused,
  onChange,
}: {
  list: LivingEffect[];
  /** The picture moves on its own: these aren't drawn meanwhile. */
  paused: boolean;
  onChange: (list: LivingEffect[]) => void;
}) {
  const t = useT();
  const tl = t.living;
  const ll = t.posters.layerLiving;
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [shelf, setShelf] = useState(LIVING_GROUPS[0]!.key);
  const chosen = list.find((e) => e.id === chosenId) ?? null;
  const patch = (id: string, p: Partial<LivingEffect>) =>
    onChange(list.map((e) => (e.id === id ? { ...e, ...p } : e)));
  return (
    <Group title={ll.title}>
      <div className="flex flex-col gap-3">
        <p className="px-1 text-[12px] text-hint">{ll.hint}</p>
        {paused && list.length > 0 && (
          <p className="rounded-xl bg-hairline px-3 py-2 text-[12px] text-hint">{ll.motionNote}</p>
        )}
        {list.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {list.map((e) => (
              <span
                key={e.id}
                className={`flex items-center gap-1 rounded-full pl-3 pr-1 text-[13px] font-medium ${
                  e.id === chosenId ? 'bg-[var(--brand)] text-white' : 'bg-hairline'
                }`}
              >
                <button
                  type="button"
                  className="py-1.5"
                  onClick={() => setChosenId(e.id === chosenId ? null : e.id)}
                >
                  {KIND_ICONS[e.kind]} {tl.kind[e.kind]}
                </button>
                <button
                  type="button"
                  aria-label="✕"
                  className="px-1.5 py-1.5"
                  onClick={() => {
                    onChange(list.filter((x) => x.id !== e.id));
                    if (chosenId === e.id) setChosenId(null);
                  }}
                >
                  ✕
                </button>
              </span>
            ))}
          </div>
        )}
        {chosen && (
          <EffectSettings effect={chosen} onChange={(p) => patch(chosen.id, p)} areaSliders />
        )}
        {list.length < MAX_LIVING_EFFECTS && (
          <>
            <Button variant="secondary" onClick={() => setAdding(!adding)}>
              {list.length ? `${ll.add} · ${list.length}/${MAX_LIVING_EFFECTS}` : ll.add}
            </Button>
            {adding && (
              <div className="flex flex-col gap-2.5">
                {/* One group at a time (fire, light, sky…): the whole list of 45 is too long to scan. */}
                <div className="flex flex-wrap gap-1.5">
                  {LIVING_GROUPS.map((grp) => (
                    <Pill
                      key={grp.key}
                      on={grp.key === shelf}
                      onClick={() => setShelf(grp.key)}
                      label={`${tl.groups[grp.key as keyof typeof tl.groups]} · ${grp.kinds.length}`}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(LIVING_GROUPS.find((g) => g.key === shelf) ?? LIVING_GROUPS[0]!).kinds.map(
                    (k) => {
                      const has = list.some((e) => e.kind === k);
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            const e = makeEffect(k);
                            onChange([...list, e]);
                            setChosenId(e.id);
                            setAdding(false);
                          }}
                          className={`rounded-xl px-3 py-2 text-left transition active:scale-[0.98] ${
                            has
                              ? 'bg-[var(--brand)]/15 ring-1 ring-[var(--brand)]/40'
                              : 'bg-hairline'
                          }`}
                        >
                          <div className="text-[14px] font-semibold">
                            {KIND_ICONS[k]} {tl.kind[k]}
                            {has ? ' ✓' : ''}
                          </div>
                          <div className="text-[12px] leading-snug text-hint">{tl.kindHint[k]}</div>
                        </button>
                      );
                    },
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Group>
  );
}

/**
 * A picture that moves on its own (PictureMotion): candle flame, heartbeat or neon glow, with
 * its motion and its light set apart. Only changed settings are stored; the rest follow the
 * kind's defaults (PICTURE_MOTION_DEFAULTS).
 */
function PictureMotionControls({
  value,
  onChange,
}: {
  value: PictureMotion | null;
  onChange: (m: PictureMotion | null) => void;
}) {
  const t = useT();
  const pm = t.posters.picMotion;
  const kind = value?.kind ?? null;
  const d = kind ? PICTURE_MOTION_DEFAULTS[kind] : null;
  const set = (p: Partial<PictureMotion>) => value && onChange({ ...value, ...p });
  type Amount =
    | 'sway'
    | 'flicker'
    | 'stretch'
    | 'lick'
    | 'pulse'
    | 'beat2'
    | 'glow'
    | 'glowSize'
    | 'halo'
    | 'soft'
    | 'bright';
  const amount = (key: Amount) =>
    value &&
    d && (
      <Knob
        key={key}
        label={pm[key]}
        value={value[key] ?? d[key]}
        min={0}
        max={1}
        step={0.05}
        show={(v) => `${Math.round(v * 100)}%`}
        onChange={(v) => set({ [key]: v })}
      />
    );
  return (
    <Group title={pm.title}>
      <div className="flex flex-col gap-3">
        <p className="px-1 text-[12px] text-hint">{pm.hint}</p>
        <div className="flex flex-wrap gap-1.5">
          <Pill on={!kind} onClick={() => onChange(null)} label={pm.kinds.none} />
          {PICTURE_MOTIONS.map((k) => (
            <Pill
              key={k}
              on={kind === k}
              // A new kind starts from its own defaults; colours chosen are kept.
              onClick={() =>
                kind !== k &&
                onChange({
                  kind: k,
                  color: value?.color,
                  color2: value?.color2,
                  particles: value ? value.particles : PICTURE_PARTICLE_START[k],
                })
              }
              label={pm.kinds[k]}
            />
          ))}
        </div>
        {value && d && (
          <>
            <div className="text-[13px] font-semibold text-hint">{pm.motion}</div>
            <Knob
              label={pm.speed}
              value={value.speed ?? d.speed}
              min={0.25}
              max={3}
              step={0.05}
              show={(v) => `×${v.toFixed(2)}`}
              onChange={(speed) => set({ speed })}
            />
            {value.kind === 'candle' &&
              (['sway', 'flicker', 'stretch', 'lick'] as const).map(amount)}
            {value.kind === 'heartbeat' && (
              <>
                <Knob
                  label={pm.bpm}
                  value={value.bpm ?? d.bpm}
                  min={30}
                  max={180}
                  step={1}
                  show={(v) => `${v}`}
                  onChange={(bpm) => set({ bpm: Math.round(bpm) })}
                />
                {amount('pulse')}
                {amount('beat2')}
              </>
            )}
            {amount('bright')}
            <div className="text-[13px] font-semibold text-hint">{pm.light}</div>
            {(['glow', 'glowSize', 'halo', 'soft'] as const).map(amount)}
            <div>
              <div className="mb-1.5 text-[14px]">{pm.color}</div>
              <ColorDots value={value.color} allowNone onChange={(color) => set({ color })} />
              {!value.color && <p className="mt-1 px-1 text-[12px] text-hint">{pm.colorAuto}</p>}
            </div>
            <div>
              <div className="mb-1.5 text-[14px]">{pm.color2}</div>
              <ColorDots value={value.color2} allowNone onChange={(color2) => set({ color2 })} />
              {!value.color2 && <p className="mt-1 px-1 text-[12px] text-hint">{pm.color2Auto}</p>}
            </div>
            <div className="text-[13px] font-semibold text-hint">{pm.particles}</div>
            <div className="flex flex-wrap gap-1.5">
              {PICTURE_PARTICLES.map((k) => {
                const on = (value.particles ?? []).includes(k);
                return (
                  <Pill
                    key={k}
                    on={on}
                    onClick={() =>
                      set({
                        particles: on
                          ? (value.particles ?? []).filter((x) => x !== k)
                          : [...(value.particles ?? []), k],
                      })
                    }
                    label={pm.pKinds[k]}
                  />
                );
              })}
            </div>
            {(value.particles ?? []).length > 0 && (
              <>
                {(['pCount', 'pSize', 'pGlow'] as const).map((key) => (
                  <Knob
                    key={key}
                    label={pm[key]}
                    value={value[key] ?? d[key]}
                    min={0}
                    max={1}
                    step={0.05}
                    show={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v) => set({ [key]: v })}
                  />
                ))}
                <Knob
                  label={pm.pSpeed}
                  value={value.pSpeed ?? d.pSpeed}
                  min={0.25}
                  max={3}
                  step={0.05}
                  show={(v) => `×${v.toFixed(2)}`}
                  onChange={(pSpeed) => set({ pSpeed })}
                />
                <div>
                  <div className="mb-1.5 text-[14px]">{pm.pColor}</div>
                  <ColorDots
                    value={value.pColor}
                    allowNone
                    onChange={(pColor) => set({ pColor })}
                  />
                  {!value.pColor && (
                    <p className="mt-1 px-1 text-[12px] text-hint">{pm.pColorAuto}</p>
                  )}
                </div>
              </>
            )}
            <button
              type="button"
              onClick={() => onChange({ kind: value.kind, particles: value.particles })}
              className="self-start text-[13px] font-semibold text-link"
            >
              {pm.reset}
            </button>
          </>
        )}
      </div>
    </Group>
  );
}

/** A layer's outline (rectangle, rounded, circle, oval) and how soft its edges are. */
function EdgeControls({
  layer,
  onChange,
}: {
  layer: Extract<PosterLayer, { type: 'image' | 'fill' }>;
  onChange: (p: Partial<PosterLayer>) => void;
}) {
  const t = useT();
  return (
    <Group title={t.posters.edges}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          {LAYER_SHAPES.map((sh) => (
            <Pill
              key={sh}
              on={(layer.shape ?? 'rect') === sh}
              onClick={() => onChange({ shape: sh === 'rect' ? null : sh })}
              label={t.posters.shapes[sh]}
            />
          ))}
        </div>
        <Knob
          label={t.posters.soft}
          value={layer.soft ?? 0}
          min={0}
          max={1}
          step={0.05}
          show={(v) => pct(v * 100)}
          onChange={(soft) => onChange({ soft: soft || null })}
        />
      </div>
    </Group>
  );
}

/** A colour layer: one colour or a gradient (up to four colours) that can move. */
function FillSettings({
  layer,
  onChange,
}: {
  layer: Extract<PosterLayer, { type: 'fill' }>;
  onChange: (p: Partial<PosterLayer>) => void;
}) {
  const t = useT();
  const one = layer.paint === 'color';
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {(['color', 'linear', 'radial'] as const).map((p) => (
          <Pill
            key={p}
            on={layer.paint === p}
            onClick={() =>
              onChange({
                paint: p,
                colors:
                  p !== 'color' && layer.colors.length < 2
                    ? [layer.colors[0] ?? '#7c3aed', '#ec4899']
                    : layer.colors,
              })
            }
            label={t.posters.paints[p]}
          />
        ))}
      </div>
      {(one ? [0] : [0, 1, 2, 3]).map((i) =>
        // A further colour slot appears once the one before it is set.
        i > layer.colors.length ? null : (
          <div key={i}>
            <div className="mb-1.5 text-[14px]">{t.posters.colorN(i + 1)}</div>
            <ColorDots
              value={layer.colors[i] ?? null}
              allowNone={i >= 2}
              onChange={(c) => {
                const colors = [...layer.colors];
                if (c) colors[i] = c;
                else colors.splice(i, 1);
                onChange({ colors: colors.filter(Boolean).slice(0, 4) });
              }}
            />
          </div>
        ),
      )}
      {layer.paint === 'linear' && (
        <Knob
          label={t.posters.angle}
          value={layer.angle}
          min={0}
          max={360}
          step={5}
          show={(v) => `${v}°`}
          onChange={(angle) => onChange({ angle })}
        />
      )}
      {!one && (
        <Group title={t.posters.moveTitle}>
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-1.5">
              {FILL_MOVES.map((m) => (
                <Pill
                  key={m}
                  on={(layer.move ?? 'none') === m}
                  onClick={() => onChange({ move: m === 'none' ? null : m })}
                  label={t.posters.moves[m]}
                />
              ))}
            </div>
            {layer.move && layer.move !== 'none' && (
              <Knob
                label={t.posters.speed}
                value={layer.speed ?? 1}
                min={0.25}
                max={3}
                step={0.05}
                show={(v) => `×${v.toFixed(2)}`}
                onChange={(speed) => onChange({ speed })}
              />
            )}
          </div>
        </Group>
      )}
    </>
  );
}

/** The frame round the poster: on/off, colour, thickness, distance, corners, glow. */
function FrameSettings({
  value,
  onChange,
}: {
  value: PosterFrame | null;
  onChange: (f: PosterFrame | null) => void;
}) {
  const t = useT();
  const f = value;
  const set = (p: Partial<PosterFrame>) => f && onChange({ ...f, ...p });
  return (
    <>
      <Toggle
        label={t.posters.frameOn}
        checked={!!f}
        onChange={(on) =>
          onChange(on ? { width: 1.2, color: '#ffffff', inset: 3, radius: 3, glow: null } : null)
        }
      />
      {f && (
        <>
          <div>
            <div className="mb-1.5 text-[14px]">{t.posters.color}</div>
            <ColorDots value={f.color} onChange={(color) => set({ color: color ?? '#ffffff' })} />
          </div>
          <Knob
            label={t.posters.frameWidth}
            value={f.width}
            min={0.2}
            max={8}
            step={0.1}
            show={(v) => v.toFixed(1)}
            onChange={(width) => set({ width })}
          />
          <Knob
            label={t.posters.frameInset}
            value={f.inset}
            min={0}
            max={12}
            step={0.5}
            show={(v) => v.toFixed(1)}
            onChange={(inset) => set({ inset })}
          />
          <Knob
            label={t.posters.frameRadius}
            value={f.radius}
            min={0}
            max={30}
            step={0.5}
            show={(v) => v.toFixed(1)}
            onChange={(radius) => set({ radius })}
          />
          <div>
            <div className="mb-1.5 text-[14px]">{t.posters.frameGlow}</div>
            <ColorDots value={f.glow} onChange={(glow) => set({ glow })} allowNone />
          </div>
          <Toggle
            label={t.posters.frameDouble}
            checked={!!f.double}
            onChange={(double) => set({ double })}
          />
        </>
      )}
    </>
  );
}

type Adjust = NonNullable<PosterLayer['adjust']>;
/** Ready-made looks, as in a video editor's effect presets. */
const ADJUST_PRESETS: Record<string, Adjust> = {
  frost: { frost: 0.7 },
  softBlur: { blur: 0.35 },
  film: { grain: 0.5, contrast: 1.1, sepia: 0.15, vignette: 0.4 },
  bw: { bw: 1, contrast: 1.15 },
  vintage: { sepia: 0.5, saturation: 0.8, vignette: 0.5, grain: 0.3 },
  vivid: { saturation: 1.4, contrast: 1.1 },
  dreamy: { blur: 0.12, brightness: 1.1, saturation: 1.15 },
};

/**
 * Filters and corrections on a layer (and its sublayers), like a video editor's effects:
 * presets first, then every slider. Matte glass softens, lightens and grains the layer.
 */
function AdjustControls({
  value,
  onChange,
}: {
  value: Adjust | null | undefined;
  onChange: (a: Adjust | null) => void;
}) {
  const t = useT();
  const ta = t.posters.adjust;
  const a = value ?? {};
  const set = (p: Partial<Adjust>) => onChange({ ...a, ...p });
  const share = (v: number) => pct(v * 100);
  const sliders: [keyof Adjust, number, number, number, (v: number) => string][] = [
    ['frost', 0, 1, 0, share],
    ['blur', 0, 1, 0, share],
    ['grain', 0, 1, 0, share],
    ['brightness', 0, 2, 1, share],
    ['contrast', 0, 2, 1, share],
    ['saturation', 0, 2, 1, share],
    ['hue', -180, 180, 0, (v) => `${v}°`],
    ['bw', 0, 1, 0, share],
    ['sepia', 0, 1, 0, share],
    ['vignette', 0, 1, 0, share],
  ];
  return (
    <Group title={ta.title}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(ADJUST_PRESETS).map(([key, preset]) => (
            <Pill
              key={key}
              on={JSON.stringify(a) === JSON.stringify(preset)}
              onClick={() => onChange(preset)}
              label={ta.presets[key as keyof typeof ta.presets]}
            />
          ))}
          <Pill on={false} onClick={() => onChange(null)} label={`↺ ${ta.reset}`} />
        </div>
        {sliders.map(([key, min, max, neutral, show]) => (
          <Knob
            key={key}
            label={ta[key]}
            value={(a[key] as number | null | undefined) ?? neutral}
            min={min}
            max={max}
            step={key === 'hue' ? 5 : 0.05}
            show={show}
            onChange={(v) => set({ [key]: v === neutral ? null : v })}
          />
        ))}
        <p className="px-1 text-[12px] text-hint">{ta.hint}</p>
      </div>
    </Group>
  );
}

function LayerSettings(props: Parameters<typeof LayerSettingsOwn>[0]) {
  return (
    <>
      <LayerSettingsOwn {...props} />
      <AdjustControls
        value={props.layer.adjust}
        onChange={(adjust) => props.onChange({ adjust })}
      />
    </>
  );
}

function LayerSettingsOwn({
  layer,
  onChange,
  onPicture,
  onCut,
  onErase,
  cutting,
}: {
  layer: PosterLayer;
  onChange: (p: Partial<PosterLayer>) => void;
  onPicture: () => void;
  /** Cut the people, or the text and drawings, out onto a new layer above (pictures). */
  onCut?: (how: 'people' | 'graphics' | 'tap') => void;
  /** Open the eraser (pictures). */
  onErase?: () => void;
  cutting: 'loading' | 'working' | null;
}) {
  const t = useT();
  if (layer.type === 'effect')
    return (
      <>
        <MotionPicker
          value={layer.kind}
          // Tapping the chosen effect again takes it off (the layer stays, empty).
          onChange={(m) => onChange({ kind: m ?? 'off', tune: null })}
          tuneOf={(m) => (m === layer.kind ? (layer.tune ?? null) : null)}
          onTune={(m, tune) => m === layer.kind && onChange({ tune: tune ?? {} })}
        />
        <div>
          <Knob
            label={t.posters.fade}
            value={layer.fade ?? 0}
            min={0}
            max={1}
            step={0.05}
            show={(v) => pct(v * 100)}
            onChange={(fade) => onChange({ fade: fade || null })}
          />
          <p className="mt-1 px-1 text-[12px] text-hint">{t.posters.fadeHint}</p>
        </div>
        <PlaceAndLook layer={layer} onChange={onChange} />
      </>
    );
  if (layer.type === 'fill')
    return (
      <>
        <FillSettings layer={layer} onChange={onChange} />
        <PlaceAndLook layer={layer} onChange={onChange} />
        <EdgeControls layer={layer} onChange={onChange} />
        <LayerEffects
          title={t.posters.layerEffects}
          hint={t.posters.layerEffectsHint}
          list={layer.effects ?? []}
          onChange={(effects) => onChange({ effects })}
        />
      </>
    );
  if (layer.type === 'image')
    return (
      <ImageSettings
        layer={layer}
        onChange={onChange}
        onPicture={onPicture}
        onCut={onCut}
        onErase={onErase}
        cutting={cutting}
      />
    );
  return <TextSettings layer={layer} onChange={onChange} />;
}

function ImageSettings({
  layer,
  onChange,
  onPicture,
  onCut,
  onErase,
  cutting,
}: {
  layer: Extract<PosterLayer, { type: 'image' }>;
  onChange: (p: Partial<PosterLayer>) => void;
  onPicture: () => void;
  onCut?: (how: 'people' | 'graphics' | 'tap') => void;
  onErase?: () => void;
  cutting: 'loading' | 'working' | null;
}) {
  const t = useT();
  useKnownRatio(layer, onChange);
  return (
    <>
      <Button variant="secondary" onClick={onPicture}>
        🖼 {t.posters.replacePicture}
      </Button>
      <div>
        <div className="flex flex-col gap-2">
          <Button variant="secondary" disabled={!onCut} onClick={() => onCut?.('people')}>
            ✂️{' '}
            {cutting
              ? cutting === 'loading'
                ? t.posters.cutLoading
                : t.posters.cutWorking
              : t.posters.cutPeople}
          </Button>
          <Button variant="secondary" disabled={!onCut} onClick={() => onCut?.('tap')}>
            👆 {t.posters.tapKeep.open}
          </Button>
          <Button variant="secondary" disabled={!onCut} onClick={() => onCut?.('graphics')}>
            🔤 {cutting ? t.posters.cutWorking : t.posters.splitGraphics}
          </Button>
        </div>
        <p className="mt-1 px-1 text-[12px] text-hint">{t.posters.cutHint}</p>
      </div>
      <div>
        <Button variant="secondary" disabled={!onErase} onClick={onErase}>
          🧽 {t.posters.eraser.open}
        </Button>
        <p className="mt-1 px-1 text-[12px] text-hint">{t.posters.eraser.openHint}</p>
      </div>
      <div>
        <Toggle
          label={t.posters.fill}
          checked={layer.fit === 'cover'}
          onChange={(on) =>
            onChange(
              on
                ? { fit: 'cover', x: 50, y: 50, size: 100, rotate: 0 }
                : { fit: 'free', x: 50, y: 50, size: 70 },
            )
          }
        />
        <p className="mt-1 px-1 text-[12px] text-hint">{t.posters.fillHint}</p>
      </div>
      <PlaceAndLook layer={layer} onChange={onChange} />
      <LayerLivingControls
        list={layer.living ?? []}
        paused={!!layer.motion && layer.fit !== 'cover'}
        onChange={(living) => onChange({ living: living.length ? living : null })}
      />
      {layer.fit !== 'cover' && (
        <PictureMotionControls
          value={layer.motion ?? null}
          onChange={(motion) => onChange({ motion })}
        />
      )}
      <EdgeControls layer={layer} onChange={onChange} />
      <LayerEffects
        title={t.posters.pictureEffects}
        hint={t.posters.pictureEffectsHint}
        list={layer.effects ?? []}
        onChange={(effects) => onChange({ effects })}
      />
      <StyleControls value={layer.style} onChange={(style) => onChange({ style })} />
    </>
  );
}

function TextSettings({
  layer,
  onChange,
}: {
  layer: Extract<PosterLayer, { type: 'text' }>;
  onChange: (p: Partial<PosterLayer>) => void;
}) {
  const t = useT();
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {TEXT_SOURCES.map((src) => (
          <Pill
            key={src}
            on={layer.source === src}
            onClick={() => onChange({ source: src })}
            label={t.posters.sources[src]}
          />
        ))}
      </div>
      {layer.source === 'custom' && (
        <textarea
          value={layer.text ?? ''}
          onChange={(e) => onChange({ text: e.target.value.slice(0, 160) })}
          rows={2}
          className="rounded-xl bg-hairline px-3 py-2.5 text-[16px] outline-none"
        />
      )}
      <FontPicker
        label={t.posters.font}
        value={(layer.font as FontKey | null | undefined) ?? null}
        onChange={(font) => onChange({ font })}
      />
      <div>
        <div className="mb-1.5 text-[14px]">{t.posters.color}</div>
        <ColorDots
          value={layer.color ?? '#ffffff'}
          onChange={(color) => onChange({ color: color ?? '#ffffff' })}
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {([400, 700, 900] as const).map((w) => (
          <Pill
            key={w}
            on={(layer.weight ?? 900) === w}
            onClick={() => onChange({ weight: w })}
            label={t.posters.weights[w]}
          />
        ))}
        {(['left', 'center', 'right'] as const).map((a) => (
          <Pill
            key={a}
            on={(layer.align ?? 'center') === a}
            onClick={() => onChange({ align: a })}
            label={t.posters.aligns[a]}
          />
        ))}
      </div>
      <Toggle
        label={t.posters.upper}
        checked={!!layer.upper}
        onChange={(upper) => onChange({ upper })}
      />
      <PlaceAndLook layer={layer} onChange={onChange} />
      <WarpControls layer={layer} onChange={onChange} />
      <StyleControls value={layer.style} onChange={(style) => onChange({ style })} />
      <LayerEffects
        title={t.posters.textEffects}
        hint={t.posters.textEffectsHint}
        list={layer.effects ?? []}
        onChange={(effects) => onChange({ effects })}
      >
        <div className="mb-3 flex flex-wrap gap-1.5">
          {(['letters', 'around'] as const).map((m) => (
            <Pill
              key={m}
              on={(layer.fxIn ?? 'letters') === m}
              onClick={() => onChange({ fxIn: m === 'letters' ? null : m })}
              label={t.posters.fxIn[m]}
            />
          ))}
        </div>
        {(layer.fxIn ?? 'letters') === 'letters' && (layer.effects?.length ?? 0) > 0 && (
          <div className="mb-3">
            <div className="mb-1.5 text-[13px] text-hint">{t.posters.fxEdgeLabel}</div>
            <div className="flex flex-wrap gap-1.5">
              {(['line', 'none', 'cover'] as const).map((m) => (
                <Pill
                  key={m}
                  on={(layer.fxEdge ?? 'none') === m}
                  onClick={() => onChange({ fxEdge: m === 'none' ? null : m })}
                  label={t.posters.fxEdge[m]}
                />
              ))}
            </div>
          </div>
        )}
      </LayerEffects>
    </>
  );
}

/** Bending the words: none, arc, bulge, wave, flag or rise, and how much (either way). */
function WarpControls({
  layer,
  onChange,
}: {
  layer: Extract<PosterLayer, { type: 'text' }>;
  onChange: (p: Partial<PosterLayer>) => void;
}) {
  const t = useT();
  const tw = t.posters.warp;
  const warp = layer.warp ?? null;
  return (
    <div>
      <div className="mb-1.5 text-[14px] font-semibold">{tw.title}</div>
      <div className="mb-2 flex flex-wrap gap-1.5">
        <Pill on={!warp} onClick={() => onChange({ warp: null })} label={tw.none} />
        {TEXT_WARPS.map((k) => (
          <Pill
            key={k}
            on={warp?.kind === k}
            onClick={() => onChange({ warp: { kind: k, amount: warp?.amount || 0.5 } })}
            label={tw.kinds[k]}
          />
        ))}
      </div>
      {warp && (
        <Knob
          label={tw.amount}
          value={warp.amount}
          min={-1}
          max={1}
          step={0.05}
          show={(v) => `${Math.round(v * 100)}%`}
          onChange={(amount) => onChange({ warp: { kind: warp.kind, amount } })}
        />
      )}
      <p className="mt-1 px-1 text-[12px] text-hint">{tw.hint}</p>
    </div>
  );
}

function BackgroundSettings({
  value,
  onChange,
  onPhoto,
}: {
  value: PosterBackground;
  onChange: (b: PosterBackground) => void;
  onPhoto: () => void;
}) {
  const t = useT();
  const set = (p: Partial<PosterBackground>) => onChange({ ...value, ...p });
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {(['color', 'gradient', 'photo', 'cover'] as const).map((k) => (
          <Pill
            key={k}
            on={value.type === k}
            onClick={() => (k === 'photo' && !value.mediaId ? onPhoto() : set({ type: k }))}
            label={t.posters.bgTypes[k]}
          />
        ))}
      </div>
      {value.type === 'cover' && <p className="text-[12px] text-hint">{t.posters.coverHint}</p>}
      {(value.type === 'color' || value.type === 'gradient') && (
        <>
          {(value.type === 'color' ? [0] : [0, 1, 2]).map((i) => (
            <div key={i}>
              <div className="mb-1.5 text-[14px]">{t.posters.colorN(i + 1)}</div>
              <ColorDots
                value={value.colors[i] ?? null}
                allowNone={i === 2}
                onChange={(c) => {
                  const colors = [...value.colors];
                  if (c) colors[i] = c;
                  else colors.splice(i, 1);
                  set({ colors: colors.filter(Boolean).slice(0, 3) });
                }}
              />
            </div>
          ))}
          {value.type === 'gradient' && (
            <Knob
              label={t.posters.angle}
              value={value.angle}
              min={0}
              max={360}
              step={5}
              show={(v) => `${v}°`}
              onChange={(angle) => set({ angle })}
            />
          )}
        </>
      )}
      {value.type === 'photo' && (
        <Button variant="secondary" onClick={onPhoto}>
          📷 {t.posters.replacePicture}
        </Button>
      )}
      {(value.type === 'photo' || value.type === 'cover') && (
        <Knob
          label={t.posters.dim}
          value={value.dim ?? 0}
          min={0}
          max={0.8}
          step={0.05}
          show={(v) => pct(v * 100)}
          onChange={(dim) => set({ dim })}
        />
      )}
    </>
  );
}

/**
 * Picking a poster template for an event or meeting: "No poster" and every template as a
 * small live preview with the event's own words.
 */
export function PosterPicker({
  value,
  onChange,
  texts,
  coverUrl,
}: {
  value: number | null;
  onChange: (id: number | null) => void;
  texts?: PosterTexts;
  coverUrl?: string | null;
}) {
  const t = useT();
  const list = usePosterTemplates();
  const { texts: sample } = useSample();
  if (!list.data?.length) return <p className="text-[13px] text-hint">{t.posters.noneYet}</p>;
  return (
    <StillMotion.Provider value>
      <div className="motion-still grid grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => onChange(null)}
          className={`flex aspect-[4/5] items-center justify-center rounded-xl bg-hairline p-1 text-center text-[11px] font-semibold text-hint ${value === null ? 'ring-2 ring-[var(--brand)]' : ''}`}
        >
          {t.posters.pickNone}
        </button>
        {list.data.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => {
              haptic.tap();
              onChange(value === tpl.id ? null : tpl.id);
            }}
            className={`rounded-xl ${value === tpl.id ? 'ring-2 ring-[var(--brand)] ring-offset-2' : ''}`}
          >
            <LayeredPoster
              tpl={tpl}
              texts={texts ?? sample}
              coverUrl={coverUrl}
              className="aspect-[4/5] w-full rounded-xl"
            />
          </button>
        ))}
      </div>
    </StillMotion.Provider>
  );
}
