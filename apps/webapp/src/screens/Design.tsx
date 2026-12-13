import { useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  AnnouncementRow,
  BackdropConfig,
  DesignTemplate,
  EventSummary,
  GroupSummary,
  MeetingMotion,
  MeetingRow,
  MotionTunes,
  PatternConfig,
  PostDesign,
  PosterLook,
  PosterTemplate,
  SpeakerLook,
} from '@church/shared';
import { initCover } from '../components/CoverDesigner';
import {
  CoverEffects,
  effectsPayload,
  initEffects,
  type EffectsState,
} from '../components/CoverEffects';
import { DraftsOnPhone } from '../components/DraftsOnPhone';
import { EffectStudio } from '../components/EffectStudio';
import { FreePoster } from '../components/FreePoster';
import { LivingPictureStudio } from '../components/LivingPicture';
import { DesignStudio } from '../components/DesignStudio';
import { PosterPicker, PosterStudio } from '../components/PosterStudio';
import { LayeredPoster, usePosterTexts } from '../components/LayeredPoster';
import { GroupSwitcher } from '../components/GroupSwitcher';
import { Group, LookControls, Pill } from '../components/LookControls';
import { LookTop } from '../components/LookTop';
import { MeetingPoster, groupLook } from '../components/MeetingPoster';
import { MotionTargets } from '../components/MotionTargets';
import { MeetingDesignSheet } from '../components/MeetingDesignSheet';
import { SpeakerLookControls } from '../components/Speakers';
import { SpeakerLookPreview } from '../components/SpeakerLookPreview';
import { QualityPicker } from '../components/QualityPicker';
import { Sheet } from '../components/Sheet';
import { ThemePicker } from '../components/ThemePicker';
import { useToast } from '../components/Toast';
import { IconPlus } from '../components/icons';
import {
  FullscreenButton,
  Button,
  DateBadge,
  HeroCard,
  LivingLayer,
  Row,
  Screen,
  Section,
  Toggle,
} from '../components/ui';
import { useFmt } from '../lib/format';
import { useMotion } from '../lib/motion';
import { useQuality } from '../lib/perf';
import { useT } from '../lib/i18n';
import { storage } from '../lib/storage';
import { useNav } from '../lib/nav';
import {
  useCalendar,
  useDeleteTemplate,
  useFeed,
  useGroup,
  useMe,
  useSaveMinistryStudio,
  useSaveTemplate,
  usePosterTemplates,
  useTemplates,
  useUpdateChurch,
  useUpdateEvent,
  useUpdateMeeting,
} from '../lib/queries';
import { confirmDialog, haptic } from '../lib/telegram';

/** A template as a poster look (its colours, pattern, photo; the ministry's logo). */
export const templateLook = (tpl: DesignTemplate): PosterLook => ({
  brandColor: tpl.brandColor,
  pattern: tpl.pattern,
  textColor: tpl.textColor,
  logoUrl: tpl.logoUrl,
  backdrop: tpl.backdrop,
  backdropUrl: tpl.backdropUrl,
});

/**
 * The designer's tab: church-wide templates (look + animation) with live previews of how
 * a meeting wears them — in the app, as the small home tile and as the poster — and the
 * ministry's upcoming meetings, events and recent posts to restyle.
 */
export function Design({ groups, active }: { groups: GroupSummary[]; active: GroupSummary }) {
  const t = useT();
  const f = useFmt();
  const { push } = useNav();
  const me = useMe();
  const templates = useTemplates();
  const calendar = useCalendar(active.id);
  const feed = useFeed(active.id);
  const updateChurch = useUpdateChurch();
  const group = useGroup(active.id);
  const saveStudio = useSaveMinistryStudio(active.id);
  const toast = useToast();
  const [editing, setEditing] = useState<DesignTemplate | 'new' | null>(null);
  // A meeting's «🎨 Оформление» (the same sheet as on the meeting itself).
  const [designing, setDesigning] = useState<number | null>(null);
  const [applying, setApplying] = useState<
    { kind: 'meeting'; m: MeetingRow } | { kind: 'event'; e: EventSummary } | null
  >(null);
  // Fixed when the screen opens: the lists show what is still ahead.
  const [now] = useState(() => Date.now());
  const locked = me.data?.church.designLock ?? false;
  const motionPref = useMotion();
  const quality = useQuality();
  const isAdmin = me.data?.user.isAdmin ?? false;
  const [open, setOpen] = useState(() => storage.get('church.design.section') ?? 'design.free');

  const meetings = (calendar.data?.meetings ?? [])
    .filter((m) => m.status !== 'cancelled' && Date.parse(m.endsAt) > now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, 8);
  const events = (calendar.data?.events ?? [])
    .filter((e) => e.status !== 'cancelled' && Date.parse(e.endsAt ?? e.startsAt) > now - 3_600_000)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, 6);
  const posts: AnnouncementRow[] = (feed.data?.pages.flat() ?? []).slice(0, 6);
  const tplName = (id: number | null) =>
    id ? templates.data?.find((x) => x.id === id)?.name : undefined;

  // The tab's parts: what is made here (posters, effects) and how the app itself looks.
  // One is open at a time, picked in the list — beside it on a wide screen, above it on a phone.
  const sections: {
    id: string;
    part: 'make' | 'looks';
    icon: string;
    title: string;
    hint: string;
    body: () => ReactNode;
  }[] = [
    {
      id: 'design.free',
      part: 'make',
      icon: '🎬',
      title: t.freePoster.title,
      hint: t.freePoster.hint,
      body: () => (
        <>
          <FreePoster g={active} />
        </>
      ),
    },
    {
      id: 'design.living',
      part: 'make',
      icon: '🎞',
      title: t.living.title,
      hint: t.living.hint,
      body: () => <LivingPictureStudio />,
    },
    {
      id: 'design.studio',
      part: 'looks',
      icon: '🖼',
      title: t.studio.title,
      hint: t.studio.hint,
      body: () => (
        <>
          <DesignStudio g={active} />
        </>
      ),
    },
    {
      id: 'design.posters',
      part: 'make',
      icon: '🪧',
      title: t.posters.title,
      hint: t.posters.hint,
      body: () => (
        <>
          <PosterStudio g={active} />
        </>
      ),
    },
    {
      id: 'design.effects',
      part: 'make',
      icon: '✨',
      title: t.effectStudio.title,
      hint: t.effectStudio.hint,
      body: () => (
        <>
          <EffectStudio />
        </>
      ),
    },
    {
      id: 'design.templates',
      part: 'looks',
      icon: '🎨',
      title: t.design.templates,
      hint: t.design.templatesHint,
      body: () => (
        <>
          <section>
            <div className="motion-still grid grid-cols-2 gap-3">
              {(templates.data ?? []).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setEditing(tpl)}
                  className="glass overflow-hidden rounded-2xl text-left shadow-card active:scale-[0.98]"
                >
                  <LookTop look={templateLook(tpl)} className="relative aspect-[16/10] p-2.5">
                    <LivingLayer kind={tpl.motion ?? 'calm'} />
                    {group.data?.meetingTemplateId === tpl.id && (
                      <span className="relative self-start rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-bold text-black">
                        ★ {t.design.defaultBadge}
                      </span>
                    )}
                    <span className="relative mt-auto text-[12px] font-bold uppercase tracking-wider opacity-85">
                      {tpl.motion ? t.meetings.motions[tpl.motion] : t.design.motionInherit}
                    </span>
                  </LookTop>
                  <span className="block truncate p-2.5 text-[14px] font-semibold">{tpl.name}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setEditing('new')}
                className="glass flex min-h-[130px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-hint/30 text-hint active:scale-[0.98]"
              >
                <span className="brand-gradient flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-cta">
                  <IconPlus size={22} />
                </span>
                <span className="text-[14px] font-semibold">{t.design.newTemplate}</span>
              </button>
            </div>
            {(templates.data?.length ?? 0) > 0 &&
              (
                [
                  [
                    'meetingTemplateId',
                    t.design.defaultForMeetings,
                    t.design.defaultForMeetingsHint,
                  ],
                  ['eventTemplateId', t.design.defaultForEvents, t.design.defaultForEventsHint],
                ] as const
              ).map(([key, title, hint]) => (
                <div key={key} className="mt-3">
                  <div className="px-3 text-[13px] font-semibold uppercase tracking-wide text-section-header">
                    {title}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5 px-1">
                    {[null, ...(templates.data ?? []).map((x) => x.id)].map((id) => (
                      <Pill
                        key={id ?? 'own'}
                        on={(group.data?.[key] ?? null) === id}
                        onClick={() =>
                          saveStudio.mutate(
                            { [key]: id },
                            { onError: () => toast(t.common.saveFailed, 'error') },
                          )
                        }
                        label={id === null ? t.design.ministryLook : (tplName(id) ?? '')}
                      />
                    ))}
                  </div>
                  <p className="mt-1.5 px-3 text-[12px] text-hint">{hint}</p>
                </div>
              ))}
          </section>
        </>
      ),
    },
    {
      id: 'design.speakers',
      part: 'looks',
      icon: '🎤',
      title: t.design.speakerSection,
      hint: t.design.speakerSectionHint,
      body: () => (
        <>
          <MinistrySpeakerLook g={active} />
        </>
      ),
    },
    {
      id: 'design.items',
      part: 'looks',
      icon: '📅',
      title: t.design.itemsTitle,
      hint: t.design.itemsHint,
      body: () => (
        <>
          <Section title={t.design.meetings}>
            {meetings.length === 0 && <Row title={t.design.nothing} />}
            {meetings.map((m) => (
              <Row
                key={m.id}
                before={<Thumb look={m.look ?? groupLook(active)} motion={m.motion} />}
                title={m.title}
                subtitle={`${f.relativeDay(m.startsAt)} · ${f.time(m.startsAt)} · ${
                  tplName(m.templateId) ??
                  (m.design?.custom ? t.design.ownLook : t.design.ministryLook)
                }`}
                onClick={() => setDesigning(m.id)}
              />
            ))}
          </Section>

          <Section title={t.design.events}>
            {events.length === 0 && <Row title={t.design.nothing} />}
            {events.map((e) => (
              <Row
                key={e.id}
                before={<Thumb look={e.look ?? groupLook(active)} photo={e.coverUrl} />}
                title={e.title}
                subtitle={`${f.weekdayDayMonth(e.startsAt)} · ${
                  tplName(e.templateId) ??
                  (e.design?.custom ? t.design.ownLook : t.design.ministryLook)
                }`}
                onClick={() => setApplying({ kind: 'event', e })}
              />
            ))}
          </Section>

          <Section title={t.design.posts}>
            {posts.length === 0 && <Row title={t.design.nothing} />}
            {posts.map((p) => (
              <Row
                key={p.id}
                before={<Thumb look={p.look ?? groupLook(active)} photo={p.photos[0]?.url} />}
                title={p.title || p.text.slice(0, 60) || '—'}
                subtitle={f.weekdayDayMonth(p.createdAt)}
                onClick={
                  p.canDesign
                    ? () => push({ name: 'editPost', groupId: active.id, postId: p.id })
                    : undefined
                }
              />
            ))}
          </Section>
        </>
      ),
    },
    {
      id: 'design.settings',
      part: 'looks',
      icon: '⚙️',
      title: t.design.settingsTitle,
      hint: t.design.settingsHint,
      body: () => (
        <>
          <Section footer={t.design.lockHint}>
            {isAdmin ? (
              <Toggle
                label={`🔒 ${t.design.lockToggle}`}
                checked={locked}
                disabled={updateChurch.isPending}
                onChange={(v) => updateChurch.mutate({ designLock: v })}
              />
            ) : (
              <Row title={locked ? `🔒 ${t.design.lockOn}` : `🔓 ${t.design.lockOff}`} />
            )}
          </Section>

          <QualityPicker />
          {/* If something looks stuck or slow, start the app over (keeps the open tab). */}
          <Section footer={t.common.reloadHint}>
            <Row title={`↻ ${t.common.reload}`} onClick={() => window.location.reload()} />
          </Section>
        </>
      ),
    },
  ];
  const current = sections.find((x) => x.id === open) ?? sections[0]!;
  const pick = (id: string) => {
    haptic.tap();
    storage.set('church.design.section', id);
    setOpen(id);
  };

  return (
    <Screen tabs wide>
      <GroupSwitcher groups={groups} active={active} subtitle={t.design.subtitle} />
      {/* Designing is easier on the whole screen (and on a computer, in a big window). */}
      <div className="-mt-2 flex justify-end">
        <FullscreenButton />
      </div>

      {/* This phone shows no animations: say so, or designs look broken while testing. */}
      {(motionPref === 'off' || quality === 'still') && (
        <p className="rounded-2xl bg-[#f59e0b]/15 px-4 py-3 text-[13px] leading-snug text-[#b45309]">
          ⚠️ {t.design.phoneStill}
        </p>
      )}

      {/* First, before anything heavy is drawn: drafts that closed the app can go here. */}
      <DraftsOnPhone />

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[290px_minmax(0,1fr)] lg:items-start lg:gap-6">
        <nav className="flex flex-col gap-3 lg:sticky lg:top-4" aria-label={t.design.title}>
          {(['make', 'looks'] as const).map((part) => (
            <div key={part}>
              <div className="mb-1.5 px-1 text-[12px] font-semibold uppercase tracking-wide text-section-header">
                {part === 'make' ? t.design.partMake : t.design.partLooks}
              </div>
              {/* A row to swipe on a phone; a list down the side on a wide screen. */}
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0">
                {sections
                  .filter((x) => x.part === part)
                  .map((x) => {
                    const on = x.id === current.id;
                    return (
                      <button
                        key={x.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => pick(x.id)}
                        className={`flex w-[132px] shrink-0 flex-col gap-1.5 rounded-2xl p-3 text-left transition active:scale-[0.98] lg:w-auto lg:flex-row lg:items-center lg:gap-3 lg:px-3 lg:py-2.5 ${
                          on ? 'brand-gradient text-white shadow-cta' : 'glass shadow-card'
                        }`}
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[18px] ${
                            on ? 'bg-white/20' : 'bg-hairline'
                          }`}
                        >
                          {x.icon}
                        </span>
                        <span className="line-clamp-2 min-w-0 text-[13px] font-semibold leading-tight lg:text-[14px]">
                          {x.title}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </nav>

        <section key={current.id} className="flex min-w-0 animate-rise flex-col gap-4">
          <header className="px-1">
            <h2 className="text-[20px] font-bold leading-tight">
              {current.icon} {current.title}
            </h2>
            <p className="mt-1 text-[13px] leading-snug text-hint">{current.hint}</p>
          </header>
          {current.body()}
        </section>
      </div>

      {editing && (
        <TemplateSheet
          tpl={editing === 'new' ? null : editing}
          g={active}
          canDelete={editing !== 'new' && (editing.mine || isAdmin)}
          onClose={() => setEditing(null)}
        />
      )}
      {applying && <ApplySheet item={applying} g={active} onClose={() => setApplying(null)} />}
      {designing !== null && (
        <MeetingDesignSheet meetingId={designing} onClose={() => setDesigning(null)} />
      )}
    </Screen>
  );
}

/** A small square of a look (or a photo) at the start of a row. */
function Thumb({
  look,
  motion,
  photo,
}: {
  look: PosterLook;
  motion?: MeetingMotion;
  photo?: string | null;
}) {
  if (photo)
    return <img src={photo} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />;
  return (
    <span className="block h-11 w-11 shrink-0 overflow-hidden rounded-xl">
      <LookTop look={look} className="relative h-full w-full">
        {motion && <LivingLayer kind={motion} />}
        <span />
      </LookTop>
    </span>
  );
}

/**
 * A meeting in a look, three ways, as a carousel (swipe, or tap a name above): the
 * meeting screen's living hero, the small tile on the ministry's home page and the poster
 * sent by the bot. Pinned to the top of the sheet, so every change below shows at once.
 */
export function DesignPreviews({
  look,
  motion,
  tileMotion,
  posterMotion,
  g,
  title,
  design,
  poster,
  slide,
  onSlide,
  tunes,
}: {
  look: PosterLook;
  /** Settings per animation. */
  tunes?: MotionTunes;
  /** A poster template (Design → Posters) shown in all three instead of the look. */
  poster?: PosterTemplate | null;
  motion: MeetingMotion;
  /** The tile's own animation (null = as on the meeting screen). */
  tileMotion?: MeetingMotion | null;
  /** The poster's animation (null = none). */
  posterMotion?: MeetingMotion | null;
  g: GroupSummary;
  title?: string;
  design?: PostDesign | null;
  /** Which preview is shown (0 screen, 1 tile, 2 poster), kept by the sheet. */
  slide: number;
  onSlide: (i: number) => void;
}) {
  const t = useT();
  const f = useFmt();
  const track = useRef<HTMLDivElement>(null);
  // Picking a part below (screen / tile / poster) brings its preview into view.
  useEffect(() => {
    const el = track.current;
    if (el && Math.round(el.scrollLeft / Math.max(1, el.clientWidth)) !== slide)
      el.scrollTo({ left: slide * el.clientWidth, behavior: 'smooth' });
  }, [slide]);
  // A sample date three days ahead, 19:00–21:00, fixed while the sheet is open.
  const [when] = useState(() => {
    const d = new Date(Date.now() + 3 * 86_400_000);
    d.setHours(19, 0, 0, 0);
    return { startsAt: d.toISOString(), endsAt: new Date(d.getTime() + 7_200_000).toISOString() };
  });
  const name = title || t.design.sampleTitle;
  const posterTexts = usePosterTexts();
  const words = posterTexts({
    title: name,
    startsAt: when.startsAt,
    endsAt: when.endsAt,
    location: t.design.sampleLocation,
    topic: t.design.sampleTopic,
  });
  const labels = [t.design.previewApp, t.design.previewTile, t.design.previewPoster];
  const go = (i: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };
  return (
    <div className="sticky top-0 z-20 -mx-4 rounded-b-[22px] bg-[var(--color-section)] pb-2.5 pt-1 shadow-card">
      <div className="flex justify-center gap-1.5 px-4 pb-2">
        {labels.map((l, i) => (
          <button
            key={l}
            type="button"
            onClick={() => go(i)}
            className={`rounded-full px-3 py-1 text-[12px] font-semibold transition ${
              slide === i ? 'brand-gradient text-white shadow-cta' : 'bg-hairline text-hint'
            }`}
          >
            {l}
          </button>
        ))}
      </div>
      <div
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
          if (i !== slide) onSlide(i);
        }}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
      >
        <Slide>
          <div className="w-full">
            {poster ? (
              <LayeredPoster
                tpl={poster}
                texts={words}
                className="mx-auto aspect-[4/3] h-[200px] rounded-[var(--radius-card)] shadow-card"
              />
            ) : (
              <HeroCard look={look} living={motion} tune={tunes?.[motion]}>
                <div className="mb-3 truncate text-[12px] font-bold uppercase tracking-wider opacity-80">
                  {g.name}
                </div>
                <div className="flex items-center gap-3.5">
                  <DateBadge {...f.dateBadge(when.startsAt)} onBrand />
                  <div className="min-w-0">
                    <div className="truncate text-[20px] font-bold leading-tight">{name}</div>
                    <div className="text-[14px] opacity-85">
                      {f.relativeDay(when.startsAt)} · {f.timeRange(when.startsAt, when.endsAt)}
                    </div>
                  </div>
                </div>
                <div className="mt-3 text-[16px] font-semibold">«{t.design.sampleTopic}»</div>
              </HeroCard>
            )}
          </div>
        </Slide>
        <Slide>
          <div className="glass w-[58%] overflow-hidden rounded-2xl shadow-card">
            <LookTop
              look={look}
              className="tile-top isolate flex aspect-[16/10] flex-col p-2.5"
              under={
                poster ? (
                  <LayeredPoster fill tpl={poster} texts={words} />
                ) : (
                  <LivingLayer kind={tileMotion ?? motion} tune={tunes?.[tileMotion ?? motion]} />
                )
              }
            >
              <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                {t.meetings.details}
              </span>
              <span className="mt-auto">
                <DateBadge {...f.dateBadge(when.startsAt)} onBrand />
              </span>
            </LookTop>
            <div className="flex flex-col gap-0.5 p-2.5">
              <span className="truncate text-[14px] font-semibold">{name}</span>
              <span className="truncate text-[12px] text-hint">
                {f.relativeDay(when.startsAt)} · {f.time(when.startsAt)}
              </span>
            </div>
          </div>
        </Slide>
        <Slide>
          {/* Drawn at print size (540×675); shown here at 30%. */}
          <div className="h-[203px] w-[162px] overflow-hidden rounded-xl shadow-card">
            <div className="origin-top-left scale-[0.3]">
              <MeetingPoster
                m={{
                  title: name,
                  startsAt: when.startsAt,
                  endsAt: when.endsAt,
                  topic: t.design.sampleTopic,
                  location: t.design.sampleLocation,
                  leader: null,
                  kind: null,
                  look,
                  design: design ?? null,
                  speakers: [],
                  posterMotion: posterMotion ?? null,
                  motionTunes: tunes,
                  poster: poster ?? null,
                }}
                g={g}
              />
            </div>
          </div>
        </Slide>
      </div>
    </div>
  );
}

/** One page of the preview carousel: full width, the same height for all three. */
function Slide({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-[210px] w-full shrink-0 snap-center items-center justify-center px-4">
      {children}
    </div>
  );
}

/** Make or change a template: name, colour, pattern/photo and the meeting animation. */
function TemplateSheet({
  tpl,
  g,
  canDelete,
  onClose,
}: {
  tpl: DesignTemplate | null;
  g: GroupSummary;
  canDelete: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const save = useSaveTemplate();
  const remove = useDeleteTemplate();
  const group = useGroup(g.id);
  const templates = useTemplates();
  // A new template starts with a name, so "Save" works even if the field was scrolled past.
  const [name, setName] = useState(
    () => tpl?.name ?? `${t.design.newTemplate} ${(templates.data?.length ?? 0) + 1}`,
  );
  const [brandColor, setBrandColor] = useState<string | null>(tpl?.brandColor ?? g.brandColor);
  const [look, setLook] = useState<{
    pattern: PatternConfig | null;
    textColor: string;
    backdrop: BackdropConfig | null;
    backdropUrl: string | null;
  }>({
    pattern: tpl ? tpl.pattern : g.pattern,
    textColor: tpl?.textColor ?? g.textColor,
    backdrop: tpl ? tpl.backdrop : null,
    backdropUrl: tpl ? tpl.backdropUrl : null,
  });
  const [motion, setMotion] = useState<MeetingMotion | null>(tpl?.motion ?? 'calm');
  const [tileMotion, setTileMotion] = useState<MeetingMotion | null>(tpl?.tileMotion ?? null);
  const [posterMotion, setPosterMotion] = useState<MeetingMotion | null>(tpl?.posterMotion ?? null);
  const [tunes, setTunes] = useState<MotionTunes>(tpl?.motionTunes ?? {});
  const [speakerLook, setSpeakerLook] = useState<SpeakerLook | null>(tpl?.speakerLook ?? null);
  const [slide, setSlide] = useState(0);
  const preview: PosterLook = {
    brandColor: brandColor ?? g.brandColor,
    pattern: look.pattern,
    textColor: look.textColor,
    logoUrl: tpl?.logoUrl ?? g.logoUrl,
    backdrop: look.backdrop,
    backdropUrl: look.backdropUrl,
  };

  async function submit() {
    try {
      await save.mutateAsync({
        id: tpl?.id,
        name: name.trim() || `${t.design.newTemplate}`,
        brandColor,
        pattern: look.pattern,
        textColor: look.textColor,
        logoMediaId: g.logoMediaId,
        backdrop: look.backdrop,
        motion,
        tileMotion,
        posterMotion: posterMotion === 'off' ? null : posterMotion,
        motionTunes: tunes,
        speakerLook,
      });
      haptic.success();
      toast(t.common.saved);
      onClose();
    } catch {
      toast(t.common.saveFailed, 'error');
    }
  }

  return (
    <Sheet open onClose={onClose} title={tpl ? t.design.editTemplate : t.design.newTemplate}>
      <div className="flex flex-col gap-5 px-4 pb-4">
        <DesignPreviews
          look={preview}
          motion={motion ?? group.data?.meetingMotion ?? 'calm'}
          tileMotion={tileMotion}
          posterMotion={posterMotion}
          tunes={tunes}
          g={g}
          slide={slide}
          onSlide={setSlide}
        />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t.design.templateName}
          maxLength={40}
          className="rounded-xl bg-hairline px-3 py-2.5 text-[16px] outline-none placeholder:text-hint"
        />
        <Group title={t.design.color}>
          <ThemePicker value={brandColor} onChange={setBrandColor} />
        </Group>
        <LookControls value={look} onChange={setLook} groupId={g.id} logoUrl={g.logoUrl} />
        <MotionTargets
          slide={slide}
          onSlide={setSlide}
          screen={{ value: motion, set: setMotion, inherit: t.meetings.motionMinistry }}
          tile={{ value: tileMotion, set: setTileMotion, inherit: t.design.motionSameAsApp }}
          poster={{ value: posterMotion ?? 'off', set: setPosterMotion }}
          tunes={{ value: tunes, set: setTunes }}
        />
        <Group title={t.meetings.speakerLook}>
          <p className="mb-3 text-[13px] text-hint">{t.design.speakerLookHint}</p>
          <div className="mb-4">
            <SpeakerLookPreview
              look={{ ...group.data?.speakerLook, ...speakerLook }}
              g={g}
              colors={preview}
            />
          </div>
          <SpeakerLookControls
            value={speakerLook}
            base={group.data?.speakerLook}
            onChange={setSpeakerLook}
          />
        </Group>
        <Button disabled={save.isPending} onClick={() => void submit()}>
          {save.isPending ? t.common.saving : t.common.save}
        </Button>
        {tpl && canDelete && (
          <Button
            variant="secondary"
            disabled={remove.isPending}
            onClick={async () => {
              if (!(await confirmDialog(t.design.deleteConfirm))) return;
              await remove.mutateAsync(tpl.id).catch(() => toast(t.common.actionFailed, 'error'));
              onClose();
            }}
          >
            {t.design.deleteTemplate}
          </Button>
        )}
      </div>
    </Sheet>
  );
}

type Choice = 'ministry' | 'own' | number;

/**
 * Restyle one meeting or event: the ministry's look, its own (kept as it is) or a
 * template, previewed live. The full designer is one tap away.
 */
function ApplySheet({
  item,
  g,
  onClose,
}: {
  item: { kind: 'meeting'; m: MeetingRow } | { kind: 'event'; e: EventSummary };
  g: GroupSummary;
  onClose: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const { push } = useNav();
  const templates = useTemplates();
  const updateMeeting = useUpdateMeeting();
  const updateEvent = useUpdateEvent(item.kind === 'event' ? item.e.id : 0);
  const thing = item.kind === 'meeting' ? item.m : item.e;
  const groupDetail = useGroup(g.id);
  const defaultId =
    item.kind === 'meeting'
      ? groupDetail.data?.meetingTemplateId
      : groupDetail.data?.eventTemplateId;
  const defaultTpl = templates.data?.find((x) => x.id === defaultId) ?? null;
  // Wearing the default template counts as "no own choice".
  const start: Choice =
    thing.templateId && thing.templateId !== defaultTpl?.id
      ? thing.templateId
      : thing.design?.custom
        ? 'own'
        : 'ministry';
  const [choice, setChoice] = useState<Choice>(start);
  // This meeting's own animation (null = its template's or the ministry's).
  const startMotion = item.kind === 'meeting' ? item.m.ownMotion : null;
  const [ownMotion, setOwnMotion] = useState<MeetingMotion | null>(startMotion);
  const startTile = item.kind === 'meeting' ? item.m.ownTileMotion : null;
  const startPoster = item.kind === 'meeting' ? item.m.ownPosterMotion : null;
  const [ownTile, setOwnTile] = useState<MeetingMotion | null>(startTile);
  const [ownPoster, setOwnPoster] = useState<MeetingMotion | null>(startPoster);
  const [startTunes] = useState<MotionTunes>(() =>
    item.kind === 'meeting' ? item.m.ownMotionTunes : {},
  );
  const [ownTunes, setOwnTunes] = useState<MotionTunes>(startTunes);
  const [slide, setSlide] = useState(0);
  // An event's cover effects (several can combine) and whether the picker is open.
  const [startEffects] = useState(() => initEffects(item.kind === 'event' ? item.e : null));
  const [effects, setEffects] = useState<EffectsState>(startEffects);
  const [effectsOpen, setEffectsOpen] = useState(true);
  // A poster template (Design → Posters) for it.
  const startPosterTpl = thing.posterTemplateId ?? null;
  const [posterTpl, setPosterTpl] = useState<number | null>(startPosterTpl);
  const posters = usePosterTemplates();
  const chosenPoster = posters.data?.find((x) => x.id === posterTpl) ?? null;
  // Following the default shows the default template's look and animations.
  const tpl =
    typeof choice === 'number'
      ? templates.data?.find((x) => x.id === choice)
      : choice === 'ministry'
        ? defaultTpl
        : null;
  const look: PosterLook =
    choice === 'own' ? (thing.look ?? groupLook(g)) : tpl ? templateLook(tpl) : groupLook(g);
  const motion: MeetingMotion =
    item.kind === 'meeting'
      ? (ownMotion ?? tpl?.motion ?? (choice === start ? item.m.motion : 'calm'))
      : (effects.effects[0] ?? 'off');
  // Without their own, the tile and poster follow the template (or what they had).
  const same = choice === start && item.kind === 'meeting';
  const tileMotion =
    ownTile ?? tpl?.tileMotion ?? (same && item.kind === 'meeting' ? item.m.tileMotion : null);
  const posterMotion =
    ownPoster ??
    tpl?.posterMotion ??
    (same && item.kind === 'meeting' ? item.m.posterMotion : null);
  // Settings it follows without its own: the chosen template's, else what it had.
  const inheritedTunes: MotionTunes =
    tpl?.motionTunes ?? (same && item.kind === 'meeting' ? item.m.motionTunes : {});
  const pending = updateMeeting.isPending || updateEvent.isPending;

  async function save() {
    if (
      choice === start &&
      ownMotion === startMotion &&
      ownTile === startTile &&
      ownPoster === startPoster &&
      ownTunes === startTunes &&
      effects === startEffects &&
      posterTpl === startPosterTpl
    )
      return onClose();
    // A template or the ministry's look replaces the own look and own colour.
    const design = {
      ...initCover(thing.design, null, null, true).design,
      brandColor: null,
      custom: null,
    };
    const templateId = typeof choice === 'number' ? choice : null;
    try {
      if (item.kind === 'meeting')
        await updateMeeting.mutateAsync({
          id: item.m.id,
          // Only a new choice of look replaces it; the animation alone leaves it be.
          ...(choice !== start ? { templateId, design } : {}),
          motion: ownMotion,
          tileMotion: ownTile,
          posterMotion: ownPoster,
          motionTunes: ownTunes,
          posterTemplateId: posterTpl,
        });
      else
        await updateEvent.mutateAsync({
          ...(choice !== start ? { templateId, design } : {}),
          ...effectsPayload(effects),
          posterTemplateId: posterTpl,
        });
      haptic.success();
      toast(t.common.saved);
      onClose();
    } catch {
      toast(t.design.noRights, 'error');
    }
  }

  return (
    <Sheet open onClose={onClose} title={`🎨 ${thing.title}`}>
      <div className="flex flex-col gap-5 px-4 pb-4">
        <DesignPreviews
          look={look}
          motion={motion}
          tileMotion={tileMotion}
          posterMotion={posterMotion}
          tunes={{ ...inheritedTunes, ...ownTunes }}
          g={g}
          title={thing.title}
          design={thing.design}
          poster={chosenPoster}
          slide={slide}
          onSlide={setSlide}
        />
        <Group title={t.posters.pick}>
          <PosterPicker
            value={posterTpl}
            onChange={setPosterTpl}
            coverUrl={item.kind === 'event' ? item.e.coverUrl : null}
          />
        </Group>
        {item.kind === 'event' && (
          <CoverEffects
            state={effects}
            onChange={setEffects}
            open={effectsOpen}
            onOpen={setEffectsOpen}
          />
        )}
        {item.kind === 'meeting' && (
          <MotionTargets
            slide={slide}
            onSlide={setSlide}
            screen={{ value: ownMotion, set: setOwnMotion, inherit: t.meetings.motionMinistry }}
            tile={{ value: ownTile, set: setOwnTile, inherit: t.meetings.motionDefault }}
            poster={{ value: ownPoster, set: setOwnPoster, inherit: t.meetings.motionDefault }}
            tunes={{ value: ownTunes, inherited: inheritedTunes, set: setOwnTunes }}
          />
        )}
        <Group title={t.design.apply}>
          <div className="flex flex-wrap gap-2">
            <Pill
              on={choice === 'ministry'}
              onClick={() => setChoice('ministry')}
              // With a default template for meetings, "no own choice" means following it.
              label={
                defaultTpl
                  ? (item.kind === 'meeting'
                      ? t.design.followDefault
                      : t.design.followDefaultEvents)(defaultTpl.name)
                  : t.design.ministryLook
              }
            />
            {start === 'own' && (
              <Pill
                on={choice === 'own'}
                onClick={() => setChoice('own')}
                label={t.design.ownLook}
              />
            )}
            {(templates.data ?? []).map((x) => (
              <Pill
                key={x.id}
                on={choice === x.id}
                onClick={() => setChoice(x.id)}
                label={x.name}
              />
            ))}
          </div>
        </Group>
        <Button disabled={pending} onClick={() => void save()}>
          {pending ? t.common.saving : t.common.save}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            onClose();
            push(
              item.kind === 'meeting'
                ? { name: 'meeting', meetingId: item.m.id }
                : { name: 'event', eventId: item.e.id },
            );
          }}
        >
          {t.design.openEditor}
        </Button>
      </div>
    </Sheet>
  );
}

/**
 * How speakers' photos show on all of the ministry's meetings (posters, tiles, panel,
 * screen). A template or a single meeting can set its own; this is what the rest follow.
 */
function MinistrySpeakerLook({ g }: { g: GroupSummary }) {
  const t = useT();
  const toast = useToast();
  const group = useGroup(g.id);
  const save = useSaveMinistryStudio(g.id);
  const [draft, setDraft] = useState<SpeakerLook | null | undefined>(undefined);
  const value = draft === undefined ? (group.data?.speakerLook ?? null) : draft;
  return (
    <Section sticky>
      <div className="flex flex-col gap-4 p-4">
        {/* Pinned while the settings under it scroll, so every change is seen. */}
        <div className="sticky top-0 z-20 -mx-4 -mt-4 bg-[var(--color-section)] px-4 pb-3 pt-4 shadow-card">
          <SpeakerLookPreview look={value} g={g} />
        </div>
        <SpeakerLookControls
          value={value}
          onChange={(v) => {
            setDraft(v);
            save.mutate({ speakerLook: v }, { onError: () => toast(t.common.saveFailed, 'error') });
          }}
        />
      </div>
    </Section>
  );
}
