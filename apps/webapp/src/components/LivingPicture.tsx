import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  LIVING_FPS,
  LIVING_GRADES,
  LIVING_GROUPS,
  LIVING_MAX_SIDE,
  LIVING_PICTURE_MAX_BYTES,
  LIVING_SECONDS,
  LIVING_SIZES,
  MAX_LIVING_EFFECTS,
  livingPictureInputSchema,
  type LivingEffect,
  type LivingGradeName,
  type LivingPictureDoc,
  type SavedLivingPicture,
} from '@church/shared';
import {
  clearSuspect,
  dropDraft,
  isSuspectDraft,
  readDraft,
  useDraft,
  useOpeningMark,
} from '../lib/drafts';
import { useT } from '../lib/i18n';
import { prepareSharp } from '../lib/image';
import { createScene, loadPicture, renderLoop, type LivingScene } from '../lib/livingPicture';
import { KIND_ICONS, RECIPES, RECIPE_ICONS, makeEffect, recipeEffects } from '../lib/livingRecipes';
import { useMotion } from '../lib/motion';
import {
  keepForDevice,
  keptWhole,
  posterLinks,
  sendAnimationToChat,
  uploadLivingPicture,
  useDeleteLivingPicture,
  useLivingPictures,
  useMe,
  useSaveLivingPicture,
} from '../lib/queries';
import {
  askBeforeClosing,
  canFullscreen,
  confirmDialog,
  downloadToDevice,
  haptic,
  isInsideTelegram,
  onComputer,
  setFullscreen,
  webApp,
} from '../lib/telegram';
import { Pill, Slider } from './LookControls';
import { EffectSettings } from './LivingEffectSettings';
import { reportError } from './CrashGuard';
import { DraftAside } from './PosterStudio';
import { useToast } from './Toast';
import { Button, Toggle } from './ui';

type Picture = ImageBitmap | HTMLImageElement;
interface Editing {
  id?: number;
  doc: LivingPictureDoc;
  pictureUrl: string | null;
  mine: boolean;
  /** Brought back from the phone (unsaved work): its picture link is fetched fresh. */
  restored?: boolean;
}

/**
 * The living picture being made is kept on this phone after every change (the picture
 * itself is already uploaded: the draft keeps its id), so closing the app or going back
 * loses nothing. One at a time; saving it removes the draft.
 */
const DRAFT = 'living';
type LivingDraft = Omit<Editing, 'pictureUrl' | 'restored'>;
/** Opened by itself only once per app start; later the list offers it. */
let draftOpened = false;

/** The upload to the bot takes 45 MB: a video inside Telegram stays near this. */
const TELEGRAM_BUDGET_BYTES = 40_000_000;
/** The preview is drawn smaller (the video is drawn at full size when recorded). */
const PREVIEW_SIDE = 1000;

const blankDoc = (name: string): LivingPictureDoc =>
  livingPictureInputSchema.parse({
    name,
    pictureId: null,
    width: LIVING_SIZES[0].w,
    height: LIVING_SIZES[0].h,
    seconds: 30,
    fps: 30,
    effects: [],
    grade: {},
  });

/** Bits per pixel: as much detail as fits — the whole video under the bot's upload limit. */
function qualityFor(doc: LivingPictureDoc) {
  if (!isInsideTelegram()) return 0.5;
  const pixels = doc.width * doc.height * doc.fps * doc.seconds;
  return Math.min(0.4, (TELEGRAM_BUDGET_BYTES * 8) / pixels);
}

/** Saves the file on this device (a computer's browser outside Telegram). */
function saveHere(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * Design → «Живая картина»: saved living pictures, a step-by-step guide, and the maker —
 * a still picture with looping motion in parts of it (lib/livingPicture.ts), recorded on
 * this phone or computer as a seamless video for the stage screen.
 */
export function LivingPictureStudio() {
  const t = useT();
  const tl = t.living;
  const list = useLivingPictures();
  const me = useMe();
  // Unfinished work on this phone: reopened straight away after the app was closed (unless
  // the app closed itself with it open — then it waits on a card, DraftAside).
  const [kept, setKept] = useState(() => readDraft<LivingDraft>(DRAFT));
  const [aside, setAside] = useState(() => isSuspectDraft(DRAFT));
  const resume = (d: LivingDraft) => setEditing({ ...d, pictureUrl: null, restored: true });
  const [editing, setEditing] = useState<Editing | null>(() => {
    if (!kept || aside || draftOpened) return null;
    draftOpened = true;
    return { ...kept.data, pictureUrl: null, restored: true };
  });
  /** Something else is opened: the unfinished work would be overwritten, so ask first. */
  const open = async (e: Editing) => {
    if (kept && !(await confirmDialog(tl.draftReplaceAsk))) return;
    if (kept) {
      dropDraft(DRAFT);
      clearSuspect(DRAFT);
      setKept(null);
      setAside(false);
    }
    setEditing(e);
  };

  if (editing)
    return (
      <LivingEditor
        start={editing}
        isAdmin={me.data?.user.isAdmin ?? false}
        onClose={() => {
          setEditing(null);
          setKept(readDraft<LivingDraft>(DRAFT));
        }}
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <Guide />
      {kept &&
        (aside ? (
          <DraftAside
            at={kept.at}
            onRestore={() => {
              clearSuspect(DRAFT);
              setAside(false);
              resume(kept.data);
            }}
            onDelete={() => {
              dropDraft(DRAFT);
              clearSuspect(DRAFT);
              setKept(null);
              setAside(false);
            }}
          />
        ) : (
          <div className="glass flex items-center gap-3 rounded-2xl p-3 shadow-card">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] text-hint">{tl.draftCard}</div>
              <div className="truncate text-[15px] font-semibold">{kept.data.doc.name}</div>
            </div>
            <Button small onClick={() => resume(kept.data)}>
              {tl.draftContinue}
            </Button>
            <button
              type="button"
              aria-label={t.posters.draftDelete}
              className="px-1 text-[16px] text-hint"
              onClick={async () => {
                if (!(await confirmDialog(t.posters.draftDeleteConfirm))) return;
                dropDraft(DRAFT);
                setKept(null);
              }}
            >
              ✕
            </button>
          </div>
        ))}
      <Button
        onClick={() => void open({ doc: blankDoc(tl.untitled), pictureUrl: null, mine: true })}
      >
        {tl.new}
      </Button>
      {(list.data ?? []).length === 0 ? (
        <p className="px-1 text-[14px] text-hint">{tl.empty}</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(list.data ?? []).map((p: SavedLivingPicture) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                const { id, pictureUrl, mine, ...doc } = p;
                void open({ id, doc, pictureUrl, mine });
              }}
              className="glass overflow-hidden rounded-2xl text-left shadow-card transition active:scale-[0.98]"
            >
              <div
                className={`w-full bg-black/40 bg-center ${p.fit === 'contain' ? 'bg-contain bg-no-repeat' : 'bg-cover'}`}
                style={{
                  aspectRatio: `${p.width} / ${p.height}`,
                  backgroundImage: p.pictureUrl ? `url(${p.pictureUrl})` : undefined,
                }}
              />
              <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                <span className="truncate text-[15px] font-semibold">{p.name}</span>
                <span className="shrink-0 text-[12px] text-hint">
                  {p.width}×{p.height} · {tl.seconds(p.seconds)}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** «How to make one»: six short steps, folded once read. */
function Guide() {
  const tl = useT().living;
  const g = tl.guide;
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem('church.living.guide') !== '0';
    } catch {
      return true;
    }
  });
  const toggle = () => {
    try {
      localStorage.setItem('church.living.guide', open ? '0' : '1');
    } catch {
      // Private mode: just not remembered.
    }
    setOpen(!open);
  };
  return (
    <div className="glass rounded-2xl shadow-card">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-[15px] font-semibold"
      >
        {g.title}
        <span className="text-hint">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-2 px-4 pb-4 text-[14px] leading-snug">
          <ol className="flex list-decimal flex-col gap-1.5 pl-5">
            {[g.s1, g.s2, g.s3, g.s4, g.s5, g.s6].map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <p className="text-hint">{g.tips}</p>
          <p className="text-hint">📱 {tl.phoneTip}</p>
          <p className="text-hint">🎛 {tl.proTip}</p>
        </div>
      )}
    </div>
  );
}

function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="glass flex flex-col gap-3 rounded-2xl p-4 shadow-card">
      <h3 className="text-[16px] font-bold">{title}</h3>
      {children}
    </section>
  );
}

function LivingEditor({
  start,
  isAdmin,
  onClose,
}: {
  start: Editing;
  isAdmin: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const tl = t.living;
  const toast = useToast();
  const save = useSaveLivingPicture();
  const remove = useDeleteLivingPicture();
  const motion = useMotion();
  const [id, setId] = useState(start.id);
  const [doc, setDoc] = useState<LivingPictureDoc>(start.doc);
  const [pictureUrl, setPictureUrl] = useState(start.pictureUrl);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [scene, setScene] = useState<LivingScene | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [playing, setPlaying] = useState(motion !== 'off');
  const [ownSize, setOwnSize] = useState(
    () => !LIVING_SIZES.some((s) => s.w === start.doc.width && s.h === start.doc.height),
  );
  const [withVariants, setWithVariants] = useState(false);
  const [busy, setBusy] = useState<{ p: number; i: number; n: number } | null>(null);
  const cancelled = useRef(false);
  const holder = useRef<HTMLDivElement>(null);
  const docRef = useRef(doc);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
  const fileInput = useRef<HTMLInputElement>(null);
  useDraft(DRAFT, { id, doc, mine: start.mine } satisfies LivingDraft);
  useOpeningMark(DRAFT, true);
  const [restored, setRestored] = useState(!!start.restored);
  // A kept draft's picture: signed links last a day or two, so a fresh one is asked for.
  useEffect(() => {
    if (!start.restored || pictureUrl || !start.doc.pictureId) return;
    let live = true;
    posterLinks([start.doc.pictureId])
      .then((l) => {
        const url = l[start.doc.pictureId!];
        if (!live) return;
        if (url) setPictureUrl(url);
        else setFailed(tl.failed);
      })
      .catch(() => live && setFailed(tl.failed));
    return () => {
      live = false;
    };
  }, [start.restored, start.doc.pictureId, pictureUrl, tl.failed]);

  const patch = (p: Partial<LivingPictureDoc>) => setDoc((d) => ({ ...d, ...p }));
  const patchEffect = (eid: string, p: Partial<LivingEffect>) =>
    setDoc((d) => ({ ...d, effects: d.effects.map((e) => (e.id === eid ? { ...e, ...p } : e)) }));
  const chosen = doc.effects.find((e) => e.id === selected) ?? null;

  // The big view: the phone turned sideways (until closed), or asked for with the button.
  const sideways = useSideways();
  const [bigAsked, setBigAsked] = useState(false);
  const [sidewaysOff, setSidewaysOff] = useState(false);
  const [wasSideways, setWasSideways] = useState(sideways);
  if (wasSideways !== sideways) {
    setWasSideways(sideways);
    setSidewaysOff(false);
  }
  const big = !!picture && (bigAsked || (sideways && !sidewaysOff));
  const closeBig = () => {
    setBigAsked(false);
    setSidewaysOff(true);
  };
  // The preview moves between the page and the big view: its canvas goes along.
  useEffect(() => {
    if (scene && holder.current && scene.canvas.parentElement !== holder.current)
      holder.current.prepend(scene.canvas);
  }, [scene, big]);
  // Inside Telegram the big view also hides Telegram's own bars, and gives them back after.
  useEffect(() => {
    if (!big || !canFullscreen() || webApp()?.isFullscreen) return;
    setFullscreen(true);
    return () => setFullscreen(false);
  }, [big]);
  useEffect(() => {
    if (!big) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setBigAsked(false);
      setSidewaysOff(true);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [big]);

  // The saved picture, loaded once.
  useEffect(() => {
    if (!pictureUrl || picture) return;
    let live = true;
    loadPicture(pictureUrl)
      .then((p) => live && setPicture(p))
      .catch(() => live && setFailed(tl.failed));
    return () => {
      live = false;
    };
  }, [pictureUrl, picture, tl.failed]);

  // The preview: the scene at a smaller size, made again when the picture or shape changes.
  useEffect(() => {
    if (!picture) return;
    const k = Math.min(1, PREVIEW_SIDE / Math.max(doc.width, doc.height));
    const w = Math.max(2, Math.round(doc.width * k));
    const h = Math.max(2, Math.round(doc.height * k));
    let made: LivingScene | null = null;
    let live = true;
    createScene(picture, w, h, doc.fit)
      .then((s) => {
        if (!live) return s.dispose();
        made = s;
        s.canvas.className = 'block h-full w-full';
        holder.current?.prepend(s.canvas);
        setScene(s);
      })
      .catch((err: Error) => setFailed(err.message === 'no_webgl2' ? tl.noWebgl : tl.failed));
    return () => {
      live = false;
      setScene(null);
      made?.canvas.remove();
      made?.dispose();
    };
  }, [picture, doc.width, doc.height, doc.fit, tl.noWebgl, tl.failed]);

  // Playing: drawn each frame; paused (or recording): drawn once whenever something changes.
  const clock = useRef({ t: 0, at: 0 });
  useEffect(() => {
    if (!scene) return;
    if (!playing || busy) {
      scene.draw(docRef.current, clock.current.t);
      return;
    }
    let raf = 0;
    clock.current.at = performance.now() - clock.current.t * docRef.current.seconds * 1000;
    const tick = (now: number) => {
      if (!document.hidden) {
        const t = ((now - clock.current.at) / 1000 / docRef.current.seconds) % 1;
        clock.current.t = t;
        scene.draw(docRef.current, t);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [scene, playing, busy, doc]);

  async function pickFile(file: File) {
    setUploading(true);
    try {
      const blob = await prepareSharp(file, 3200, LIVING_PICTURE_MAX_BYTES);
      const [up, bmp] = await Promise.all([uploadLivingPicture(blob), loadPicture(blob)]);
      setPicture(bmp);
      setPictureUrl(up.url);
      patch({ pictureId: up.id });
      setFailed(null);
      haptic.success();
    } catch (err) {
      console.warn('living picture upload failed', err);
      toast(tl.failed, 'error');
    } finally {
      setUploading(false);
    }
  }

  const [applying, setApplying] = useState(false);
  async function applyRecipe(r: (typeof RECIPES)[number]) {
    if (!scene || !picture) return toast(tl.needPicture, 'error');
    if (applying) return;
    setApplying(true);
    try {
      let figures: LivingEffect['area'][] = [];
      if (r === 'auto') {
        // People and animals, found in the part of the picture the screen shows.
        toast(tl.looking);
        try {
          figures = await findFiguresShown(picture, doc);
        } catch (err) {
          // Without the model the rest of Auto still works.
          console.warn('figures not found', err);
        }
      }
      const add = recipeEffects(r, scene.facts, figures);
      if (!add.length) return toast(tl.nothingFound);
      const replace = doc.effects.length === 0 || (await confirmDialog(tl.replaceAsk));
      const effects = (replace ? add : [...doc.effects, ...add]).slice(0, MAX_LIVING_EFFECTS);
      patch({ effects });
      setSelected(null);
      toast(tl.added(effects.length - (replace ? 0 : doc.effects.length)));
      haptic.success();
    } catch (err) {
      // A recipe must never fail silently: say so, and keep what was there.
      reportError(err as Error, 'living-recipe', r);
      toast(tl.recipeFailed, 'error');
      haptic.error();
    } finally {
      setApplying(false);
    }
  }

  async function saveDoc() {
    try {
      const out = await save.mutateAsync({ ...doc, id });
      setId(out.id);
      // Saved: nothing unfinished is left on the phone.
      setTimeout(() => dropDraft(DRAFT), 600);
      setRestored(false);
      toast(tl.saved);
      haptic.success();
    } catch {
      toast(tl.failed, 'error');
    }
  }

  async function deleteDoc() {
    if (!id || !(await confirmDialog(tl.removeAsk))) return;
    await remove.mutateAsync(id);
    onClose();
  }

  /** Records the loop (and each ticked colour variant) and hands it over. */
  async function makeVideo(to: 'device' | 'chat' | 'here') {
    if (!picture) return toast(tl.needPicture, 'error');
    const grades: LivingGradeName[] = withVariants
      ? [doc.grade.preset, ...doc.variants.filter((v) => v !== doc.grade.preset)]
      : [doc.grade.preset];
    cancelled.current = false;
    setBusy({ p: 0, i: 1, n: grades.length });
    const stopAsking = askBeforeClosing();
    let full: LivingScene | null = null;
    try {
      full = await createScene(picture, doc.width, doc.height, doc.fit);
      for (let i = 0; i < grades.length; i++) {
        const g = grades[i]!;
        const one = { ...doc, grade: { ...doc.grade, preset: g } };
        const record = (encoder: 'software' | 'hardware') =>
          renderLoop(full!, one, {
            quality: qualityFor(doc),
            encoder,
            onProgress: (p) => setBusy({ p: Math.round(p * 100), i: i + 1, n: grades.length }),
            cancelled: () => cancelled.current,
          });
        const { playable, defaultEncoder, otherEncoder } = await import('../lib/recorder');
        // This device's better encoder first (the chip's on iPhones and Macs, see defaultEncoder).
        const first = defaultEncoder();
        let file = await record(first).catch((err: unknown) =>
          err instanceof Error && err.message === 'encoder_failed'
            ? new Blob([], { type: 'video/mp4' })
            : Promise.reject(err),
        );
        if (!file) break;
        // A video this browser can't open is made again with the other encoder (a Windows
        // computer's graphics chip made files nothing could play); still broken = an error.
        if (
          file.type === 'video/mp4' &&
          (file.size === 0 || !(await playable(file, doc.seconds)))
        ) {
          reportError(
            new Error('living: video remade with the other encoder'),
            'living-picture',
            `${first} · ${doc.width}x${doc.height} · ${doc.seconds}s`,
          );
          file = await record(otherEncoder(first));
          if (!file) break;
          if (file.type === 'video/mp4' && !(await playable(file, doc.seconds)))
            throw new Error('bad_video');
        }
        if (file.type === 'image/gif') toast(tl.gifOnly);
        const base =
          (doc.name.replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 40) || 'living') +
          (grades.length > 1 || g !== 'none' ? ` - ${tl.grades[g]}` : '');
        if (to === 'here') saveHere(file, `${base}.${file.type === 'image/gif' ? 'gif' : 'mp4'}`);
        else if (to === 'chat') await sendAnimationToChat(file, base, undefined, undefined, true);
        else {
          const kept = await keepForDevice(file, base);
          // On a computer the link is tried first: a file cut short on the way is sent to the
          // chat as a file instead (Windows can't open a cut video).
          if (onComputer() && !(await keptWhole(kept.url, file))) {
            reportError(new Error('download_cut'), 'living-picture', `${file.size} bytes`);
            await sendAnimationToChat(file, base, undefined, undefined, true);
            toast(t.motionExport.savedToChat);
          } else await downloadToDevice(kept.url, kept.name);
        }
      }
      if (!cancelled.current) {
        toast(tl.done);
        haptic.success();
      }
    } catch (err) {
      console.warn('living picture video failed', err);
      haptic.error();
      const why = (err as Error).message;
      reportError(err, 'living-picture', `${doc.width}x${doc.height} · ${doc.seconds}s · to=${to}`);
      toast(
        why === 'no_webgl2'
          ? tl.noWebgl
          : why === 'bad_video' || why === 'encoder_failed'
            ? tl.badVideo
            : tl.failed,
        'error',
      );
    } finally {
      full?.dispose();
      stopAsking();
      setBusy(null);
    }
  }

  const upscale = picture && Math.max(doc.width / picture.width, doc.height / picture.height);
  const estimateMb = Math.max(
    1,
    Math.round((doc.width * doc.height * doc.fps * doc.seconds * qualityFor(doc)) / 8 / 1e6),
  );
  const canDelete = !!id && (start.mine || isAdmin);

  // The picture with the chosen effect's frame: in the page, or filling the screen.
  const preview = (
    <div
      ref={holder}
      className={`relative overflow-hidden bg-black ${big ? '' : 'w-full rounded-2xl shadow-card'}`}
      style={{
        aspectRatio: `${doc.width} / ${doc.height}`,
        ...(big && {
          width: `min(100%, calc((100dvh - 8px) * ${doc.width / doc.height}))`,
        }),
      }}
    >
      {!picture && (
        <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-[14px] text-white/70">
          {tl.needPicture}
        </div>
      )}
      {chosen && scene && (
        <AreaFrame
          key={chosen.id}
          effect={chosen}
          holder={holder}
          onChange={(area) => patchEffect(chosen.id, { area })}
        />
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={onClose} className="self-start text-[15px] text-link">
        {tl.back}
      </button>
      {restored && (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-brand/10 px-3 py-2 text-[13px]">
          <span>💾 {t.posters.draftRestored}</span>
          <button
            type="button"
            className="shrink-0 font-semibold text-link"
            onClick={async () => {
              if (!(await confirmDialog(t.posters.draftDiscardConfirm))) return;
              dropDraft(DRAFT);
              clearSuspect(DRAFT);
              onClose();
            }}
          >
            {t.posters.draftDiscard}
          </button>
        </div>
      )}

      <Step title={tl.step.picture}>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void pickFile(f);
          }}
        />
        <Button variant="secondary" disabled={uploading} onClick={() => fileInput.current?.click()}>
          {uploading ? tl.uploading : pictureUrl ? tl.change : tl.pick}
        </Button>
        {upscale && upscale > 1.15 ? (
          <p className="rounded-xl bg-[#f59e0b]/15 px-3 py-2 text-[13px] leading-snug text-[#b45309]">
            ⚠️ {tl.small(upscale.toFixed(1))}
          </p>
        ) : null}
        {failed && <p className="text-[13px] text-destructive">{failed}</p>}
      </Step>

      <Step title={tl.step.screen}>
        <div className="flex flex-wrap gap-2">
          {LIVING_SIZES.map((s, i) => (
            <Pill
              key={`${s.w}x${s.h}`}
              on={!ownSize && doc.width === s.w && doc.height === s.h}
              onClick={() => {
                setOwnSize(false);
                patch({ width: s.w, height: s.h });
              }}
              label={i === 0 ? tl.stage : `${s.w}×${s.h}`}
            />
          ))}
          <Pill on={ownSize} onClick={() => setOwnSize(true)} label={tl.own} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-medium">{tl.fit}</span>
          <Pill
            on={doc.fit !== 'contain'}
            onClick={() => patch({ fit: 'cover' })}
            label={tl.fitCover}
          />
          <Pill
            on={doc.fit === 'contain'}
            onClick={() => patch({ fit: 'contain' })}
            label={tl.fitContain}
          />
        </div>
        {ownSize && (
          <OwnSize
            width={doc.width}
            height={doc.height}
            onChange={(width, height) => patch({ width, height })}
          />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-medium">{tl.length}</span>
          {LIVING_SECONDS.map((s) => (
            <Pill
              key={s}
              on={doc.seconds === s}
              onClick={() => patch({ seconds: s })}
              label={tl.seconds(s)}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-medium">{tl.fps}</span>
          {LIVING_FPS.map((f) => (
            <Pill key={f} on={doc.fps === f} onClick={() => patch({ fps: f })} label={`${f}`} />
          ))}
        </div>
      </Step>

      {/* The preview, with the chosen effect's frame to drag. */}
      {/* Kept in sight while its settings are changed (a tall picture would fill a phone). */}
      <div
        className={`z-10 flex flex-col gap-2 ${doc.width >= doc.height * 1.2 ? 'sticky top-2' : 'lg:sticky lg:top-2'}`}
      >
        {big ? (
          <div
            className="w-full rounded-2xl bg-black/80"
            style={{ aspectRatio: `${doc.width} / ${doc.height}` }}
          />
        ) : (
          preview
        )}
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-[12px] text-hint">{tl.previewNote}</span>
          <div className="flex shrink-0 gap-2">
            {picture && (
              <Pill
                on={false}
                onClick={() => setBigAsked(true)}
                label={
                  <span className="whitespace-nowrap">
                    ⛶<span className="sr-only">{t.common.fullscreenOn}</span>
                  </span>
                }
              />
            )}
            <Pill
              on={playing}
              onClick={() => setPlaying(!playing)}
              label={<span className="whitespace-nowrap">{playing ? tl.pause : tl.play}</span>}
            />
          </div>
        </div>
      </div>
      {big &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black"
            style={{
              padding:
                'max(env(safe-area-inset-top), var(--tg-content-safe-area-inset-top, 0px)) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)',
            }}
          >
            {preview}
            <div className="absolute bottom-3 right-3 flex gap-2">
              <button
                type="button"
                onClick={() => setPlaying(!playing)}
                className="rounded-full bg-black/55 px-3 py-1.5 text-[13px] font-semibold text-white backdrop-blur-sm active:scale-95"
              >
                {playing ? tl.pause : tl.play}
              </button>
              <button
                type="button"
                onClick={closeBig}
                className="rounded-full bg-black/55 px-3 py-1.5 text-[13px] font-semibold text-white backdrop-blur-sm active:scale-95"
              >
                ✕ {t.common.fullscreenOff}
              </button>
            </div>
          </div>,
          document.body,
        )}

      <Step title={tl.step.motion}>
        <div>
          <div className="text-[14px] font-medium">{tl.recipes}</div>
          <p className="mb-2 text-[12px] text-hint">{tl.recipeHint}</p>
          <div className="flex flex-wrap gap-2">
            {RECIPES.map((r) => (
              <Pill
                key={r}
                on={false}
                onClick={() => void applyRecipe(r)}
                label={
                  applying && r === 'auto'
                    ? `⏳ ${tl.recipe[r]}`
                    : `${RECIPE_ICONS[r]} ${tl.recipe[r]}`
                }
              />
            ))}
          </div>
        </div>

        <div className="text-[14px] font-medium">{tl.effects}</div>
        {doc.effects.length === 0 && <p className="text-[13px] text-hint">{tl.noEffects}</p>}
        <div className="flex flex-col gap-1.5">
          {doc.effects.map((e) => (
            <div
              key={e.id}
              className={`flex items-center gap-2 rounded-xl px-3 py-2 ${
                e.id === selected ? 'brand-gradient text-white' : 'bg-hairline'
              } ${e.off ? 'opacity-50' : ''}`}
            >
              <button
                type="button"
                onClick={() => setSelected(e.id === selected ? null : e.id)}
                className="min-w-0 flex-1 truncate text-left text-[15px] font-medium"
              >
                {KIND_ICONS[e.kind]} {tl.kind[e.kind]}
                {e.filter !== 'any' && (
                  <span className="ml-1.5 text-[12px] font-normal opacity-75">
                    {tl.filters[e.filter]}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => patchEffect(e.id, { off: !e.off })}
                className="text-[13px] underline-offset-2 hover:underline"
              >
                {e.off ? tl.show : tl.hide}
              </button>
              <button
                type="button"
                aria-label={tl.remove}
                onClick={() => {
                  patch({ effects: doc.effects.filter((x) => x.id !== e.id) });
                  if (selected === e.id) setSelected(null);
                }}
                className="px-1 text-[16px]"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
        {chosen && <EffectSettings effect={chosen} onChange={(p) => patchEffect(chosen.id, p)} />}

        {doc.effects.length < MAX_LIVING_EFFECTS && (
          <>
            <Button variant="secondary" onClick={() => setAdding(!adding)}>
              {tl.add}
            </Button>
            {adding && (
              <div className="flex flex-col gap-3">
                {LIVING_GROUPS.map((grp) => (
                  <div key={grp.key}>
                    <div className="mb-1.5 text-[13px] font-semibold text-hint">
                      {tl.groups[grp.key as keyof typeof tl.groups]}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {grp.kinds.map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            const e = makeEffect(k);
                            patch({ effects: [...doc.effects, e] });
                            setSelected(e.id);
                            setAdding(false);
                            haptic.tap();
                          }}
                          className="rounded-xl bg-hairline px-3 py-2 text-left transition active:scale-[0.98]"
                        >
                          <div className="text-[14px] font-semibold">
                            {KIND_ICONS[k]} {tl.kind[k]}
                          </div>
                          <div className="text-[12px] leading-snug text-hint">{tl.kindHint[k]}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Step>

      <Step title={tl.step.colour}>
        <div className="flex flex-wrap gap-2">
          {LIVING_GRADES.map((g) => (
            <Pill
              key={g}
              on={doc.grade.preset === g}
              onClick={() => patch({ grade: { ...doc.grade, preset: g } })}
              label={tl.grades[g]}
            />
          ))}
        </div>
        {(['exposure', 'contrast', 'saturation', 'warmth'] as const).map((k) => (
          <Slider
            key={k}
            label={tl[k]}
            value={Math.round(doc.grade[k] * 100)}
            min={-100}
            max={100}
            suffix=""
            onChange={(v) => patch({ grade: { ...doc.grade, [k]: v / 100 } })}
          />
        ))}
        <div>
          <div className="text-[14px] font-medium">{tl.variants}</div>
          <p className="mb-2 text-[12px] text-hint">{tl.variantsHint}</p>
          <div className="flex flex-wrap gap-2">
            {LIVING_GRADES.filter((g) => g !== doc.grade.preset).map((g) => (
              <Pill
                key={g}
                on={doc.variants.includes(g)}
                onClick={() =>
                  patch({
                    variants: doc.variants.includes(g)
                      ? doc.variants.filter((v) => v !== g)
                      : [...doc.variants, g],
                  })
                }
                label={tl.grades[g]}
              />
            ))}
          </div>
        </div>
      </Step>

      <Step title={tl.step.save}>
        <label className="flex flex-col gap-1 text-[13px] text-hint">
          {tl.name}
          <input
            value={doc.name}
            maxLength={40}
            onChange={(e) => patch({ name: e.target.value })}
            className="rounded-xl bg-hairline px-3 py-2.5 text-[16px] text-[var(--color-text)] outline-none placeholder:text-hint"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void saveDoc()} disabled={save.isPending || !doc.name.trim()}>
            {tl.save}
          </Button>
          {canDelete && (
            <Button variant="destructive" onClick={() => void deleteDoc()}>
              {tl.remove2}
            </Button>
          )}
        </div>

        <div className="mt-2 text-[15px] font-semibold">{tl.makeVideo}</div>
        <p className="text-[12px] text-hint">{tl.estimate(estimateMb)}</p>
        {doc.variants.length > 0 && (
          <Toggle
            label={tl.withVariants(doc.variants.filter((v) => v !== doc.grade.preset).length)}
            checked={withVariants}
            onChange={setWithVariants}
          />
        )}
        {busy ? (
          <div className="flex flex-col gap-2">
            <div className="h-2 overflow-hidden rounded-full bg-hairline">
              <div
                className="brand-gradient h-full transition-[width]"
                style={{ width: `${busy.p}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span>{tl.rendering(busy.p, busy.i, busy.n)}</span>
              <Button small variant="secondary" onClick={() => (cancelled.current = true)}>
                {tl.stop}
              </Button>
            </div>
            <p className="text-[12px] text-hint">{tl.keepOpen}</p>
          </div>
        ) : isInsideTelegram() ? (
          <div className="flex flex-col gap-2">
            <Button disabled={!picture} onClick={() => void makeVideo('device')}>
              {tl.toPhone}
            </Button>
            <Button variant="secondary" disabled={!picture} onClick={() => void makeVideo('chat')}>
              {tl.toChat}
            </Button>
          </div>
        ) : (
          <Button disabled={!picture} onClick={() => void makeVideo('here')}>
            {tl.download}
          </Button>
        )}
        <p className="text-[12px] leading-snug text-hint">🎛 {tl.proTip}</p>
      </Step>
    </div>
  );
}

/**
 * The people and animals in the part of the picture the screen shows (cover: cut to the
 * frame; contain: the whole picture inside it), as areas of the frame.
 */
async function findFiguresShown(picture: Picture, doc: LivingPictureDoc) {
  const { findFigures } = await import('../lib/cutout');
  const out = Math.min(1, 1600 / Math.max(doc.width, doc.height));
  const c = document.createElement('canvas');
  c.width = Math.round(doc.width * out);
  c.height = Math.round(doc.height * out);
  const x = c.getContext('2d')!;
  const contain = doc.fit === 'contain';
  const k = contain
    ? Math.min(c.width / picture.width, c.height / picture.height)
    : Math.max(c.width / picture.width, c.height / picture.height);
  const dw = picture.width * k;
  const dh = picture.height * k;
  x.fillStyle = '#000';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(picture, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
  try {
    return (await findFigures(c)).map((f) => ({ ...f, oval: true, soft: 0.4 }));
  } finally {
    c.width = c.height = 0;
  }
}

const MIN_W = 320;
const MIN_H = 80;
/** Even numbers in range: the video needs them. */
const fitSide = (v: number, min: number) =>
  Math.min(LIVING_MAX_SIDE, Math.max(min, Math.round(v / 2) * 2));

/**
 * Own size in pixels: typed freely (each digit used to be checked on its own, so «1280»
 * could never be typed past «1»), used when done — the ✓ button, Enter, or leaving the box.
 * Out-of-range numbers are brought into range and the box shows what is used.
 */
function OwnSize({
  width,
  height,
  onChange,
}: {
  width: number;
  height: number;
  onChange: (w: number, h: number) => void;
}) {
  const tl = useT().living;
  const [w, setW] = useState(String(width));
  const [h, setH] = useState(String(height));
  // A size chosen elsewhere (a preset) shows here too.
  const [was, setWas] = useState({ width, height });
  if (was.width !== width || was.height !== height) {
    setWas({ width, height });
    setW(String(width));
    setH(String(height));
  }
  const nw = fitSide(Number(w) || width, MIN_W);
  const nh = fitSide(Number(h) || height, MIN_H);
  const changed = nw !== width || nh !== height || w !== String(nw) || h !== String(nh);
  const apply = () => {
    setW(String(nw));
    setH(String(nh));
    if (nw !== width || nh !== height) {
      onChange(nw, nh);
      haptic.tap();
    }
  };
  const box = (k: 'width' | 'height', value: string, set: (v: string) => void) => (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] text-hint">
      {tl[k]}
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={value}
        onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 4))}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
        className="rounded-xl bg-hairline px-3 py-2.5 text-[16px] tabular-nums text-[var(--color-text)] outline-none"
      />
    </label>
  );
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-end gap-2">
        {box('width', w, setW)}
        <span className="pb-3 text-hint">×</span>
        {box('height', h, setH)}
        <Button small disabled={!changed} onClick={apply}>
          ✓
        </Button>
      </div>
      <p className="text-[12px] text-hint">{tl.ownHint(MIN_W, MIN_H, LIVING_MAX_SIDE)}</p>
    </div>
  );
}

/** A phone held sideways (a computer's wide window doesn't count). */
const SIDEWAYS = '(orientation: landscape) and (pointer: coarse) and (max-height: 560px)';
function useSideways() {
  return useSyncExternalStore(
    (cb) => {
      const q = window.matchMedia?.(SIDEWAYS);
      q?.addEventListener('change', cb);
      return () => q?.removeEventListener('change', cb);
    },
    () => !!window.matchMedia?.(SIDEWAYS).matches,
  );
}

type Grip = { l?: boolean; r?: boolean; t?: boolean; b?: boolean };
/** Where the frame can be taken: four sides and four corners (a finger-wide strip each). */
const GRIPS: { grip: Grip; cls: string; cursor: string }[] = [
  { grip: { t: true }, cls: 'left-4 right-4 -top-3 h-6', cursor: 'ns-resize' },
  { grip: { b: true }, cls: 'left-4 right-4 -bottom-3 h-6', cursor: 'ns-resize' },
  { grip: { l: true }, cls: 'top-4 bottom-4 -left-3 w-6', cursor: 'ew-resize' },
  { grip: { r: true }, cls: 'top-4 bottom-4 -right-3 w-6', cursor: 'ew-resize' },
  { grip: { t: true, l: true }, cls: '-left-4 -top-4 h-8 w-8', cursor: 'nwse-resize' },
  { grip: { t: true, r: true }, cls: '-right-4 -top-4 h-8 w-8', cursor: 'nesw-resize' },
  { grip: { b: true, l: true }, cls: '-left-4 -bottom-4 h-8 w-8', cursor: 'nesw-resize' },
  { grip: { b: true, r: true }, cls: '-right-4 -bottom-4 h-8 w-8', cursor: 'nwse-resize' },
];
const MIN_SIDE = 0.03;

/**
 * The chosen effect's area on the preview: drag inside to move it, any side or corner to
 * resize. Its outline shows while a finger is on it (and briefly when chosen), so the
 * picture can be watched clean.
 */
function AreaFrame({
  effect,
  holder,
  onChange,
}: {
  effect: LivingEffect;
  holder: React.RefObject<HTMLDivElement | null>;
  onChange: (a: LivingEffect['area']) => void;
}) {
  const a = effect.area;
  const [shown, setShown] = useState(true);
  const hide = useRef(0);
  const later = (ms: number) => {
    window.clearTimeout(hide.current);
    hide.current = window.setTimeout(() => setShown(false), ms);
  };
  useEffect(() => {
    hide.current = window.setTimeout(() => setShown(false), 1800);
    return () => window.clearTimeout(hide.current);
  }, []);
  const drag = useRef<{
    grip: Grip | null;
    x: number;
    y: number;
    start: LivingEffect['area'];
  } | null>(null);
  const begin = (grip: Grip | null, ev: ReactPointerEvent<HTMLDivElement>) => {
    ev.stopPropagation();
    ev.preventDefault();
    ev.currentTarget.setPointerCapture(ev.pointerId);
    drag.current = { grip, x: ev.clientX, y: ev.clientY, start: a };
    window.clearTimeout(hide.current);
    setShown(true);
  };
  const moveTo = (ev: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const box = holder.current?.getBoundingClientRect();
    if (!d || !box) return;
    const dx = (ev.clientX - d.x) / box.width;
    const dy = (ev.clientY - d.y) / box.height;
    const s = d.start;
    const g = d.grip;
    if (!g) {
      onChange({
        ...s,
        x: Math.min(1 - s.w, Math.max(0, s.x + dx)),
        y: Math.min(1 - s.h, Math.max(0, s.y + dy)),
      });
      return;
    }
    let { x, y, w, h } = s;
    if (g.l) {
      x = Math.min(s.x + s.w - MIN_SIDE, Math.max(0, s.x + dx));
      w = s.x + s.w - x;
    }
    if (g.r) w = Math.min(1 - s.x, Math.max(MIN_SIDE, s.w + dx));
    if (g.t) {
      y = Math.min(s.y + s.h - MIN_SIDE, Math.max(0, s.y + dy));
      h = s.y + s.h - y;
    }
    if (g.b) h = Math.min(1 - s.y, Math.max(MIN_SIDE, s.h + dy));
    onChange({ ...s, x, y, w, h });
  };
  const end = () => {
    drag.current = null;
    later(1200);
  };
  const handlers = { onPointerMove: moveTo, onPointerUp: end, onPointerCancel: end };
  return (
    <div
      onPointerDown={(ev) => begin(null, ev)}
      {...handlers}
      className="absolute touch-none select-none cursor-move"
      style={{
        left: `${a.x * 100}%`,
        top: `${a.y * 100}%`,
        width: `${a.w * 100}%`,
        height: `${a.h * 100}%`,
      }}
    >
      <div
        className={`pointer-events-none absolute inset-0 border-2 border-dashed border-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.5)] transition-opacity duration-300 ${shown ? 'opacity-100' : 'opacity-0'}`}
        style={{ borderRadius: a.oval ? '50%' : 8 }}
      >
        <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 text-[12px] text-white">
          {KIND_ICONS[effect.kind]}
        </span>
        {(
          [
            '-left-1.5 -top-1.5',
            '-right-1.5 -top-1.5',
            '-left-1.5 -bottom-1.5',
            '-right-1.5 -bottom-1.5',
          ] as const
        ).map((c) => (
          <span
            key={c}
            className={`absolute h-3 w-3 rounded-full border-2 border-white bg-[var(--brand)] ${c}`}
          />
        ))}
      </div>
      {GRIPS.map(({ grip, cls, cursor }) => (
        <div
          key={cls}
          onPointerDown={(ev) => begin(grip, ev)}
          {...handlers}
          className={`absolute touch-none ${cls}`}
          style={{ cursor }}
        />
      ))}
    </div>
  );
}
