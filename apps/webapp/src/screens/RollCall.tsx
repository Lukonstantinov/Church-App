import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  displayName,
  nameMatches,
  type AttendanceStatus,
  type RollEntry,
  type RollResponse,
} from '@church/shared';
import { Avatar } from '../components/Avatar';
import {
  IconCheck,
  IconInfo,
  IconMinus,
  IconMore,
  IconPlus,
  IconSearch,
  IconUsers,
} from '../components/icons';
import { Sheet, SheetOption } from '../components/Sheet';
import { StatusChip, StatusDot, StatusIcon, useStatusLabel } from '../components/Status';
import { useToast } from '../components/Toast';
import { Button, Card, EmptyState, ErrorState, Loading, ProgressBar, Pill } from '../components/ui';
import { useFmt } from '../lib/format';
import { useT } from '../lib/i18n';
import { useNav } from '../lib/nav';
import { useRoll, useSaveRoll, useUpdateMeeting } from '../lib/queries';
import { ApiError } from '../lib/api';
import { confirmDialog, haptic } from '../lib/telegram';

type Marks = Record<number, AttendanceStatus | null>;

// Roll call marks only present or absent.
const OPTIONS: AttendanceStatus[] = ['present', 'absent'];
/** Loads the roll; the editor below then owns all local edits. */
export function RollCall({ meetingId }: { meetingId: number }) {
  const roll = useRoll(meetingId);
  if (roll.isPending) return <Loading />;
  if (roll.isError || !roll.data) return <ErrorState onRetry={() => void roll.refetch()} />;
  return <RollEditor meetingId={meetingId} data={roll.data} reload={() => void roll.refetch()} />;
}

function RollEditor({
  meetingId,
  data,
  reload,
}: {
  meetingId: number;
  data: RollResponse;
  reload: () => void;
}) {
  const nav = useNav();
  const toast = useToast();
  const save = useSaveRoll(meetingId);
  const update = useUpdateMeeting();
  const t = useT();
  const f = useFmt();

  // Snapshot of what the server has, to tell whether there is anything unsaved.
  const [initial] = useState(() => ({
    marks: Object.fromEntries(data.roster.map((r) => [r.userId, r.status])) as Marks,
    guests: Math.max(data.meeting.guestCount, data.guestNames.length),
    names: data.guestNames,
  }));
  const [marks, setMarks] = useState<Marks>(initial.marks);
  const [guests, setGuests] = useState(initial.guests);
  const [guestNames, setGuestNames] = useState<string[]>(initial.names);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'todo' | 'present' | 'absent'>('all');
  const [menuFor, setMenuFor] = useState<RollEntry | null>(null);

  const dirty = useMemo(() => {
    return (
      guests !== initial.guests ||
      guestNames.join('\n') !== initial.names.join('\n') ||
      Object.keys(marks).some((k) => marks[+k] !== initial.marks[+k])
    );
  }, [marks, guests, guestNames, initial]);

  // Ask before throwing away unsaved marks (Telegram's Back button goes through this).
  const { setBackGuard } = nav;
  useEffect(() => {
    setBackGuard(dirty ? () => confirmDialog(t.roll.leaveConfirm) : null);
    return () => setBackGuard(null);
  }, [dirty, setBackGuard, t.roll.leaveConfirm]);

  const roster = data.roster;
  const setMark = useMemo(
    () => (id: number, status: AttendanceStatus | null) =>
      setMarks((m) => ({ ...m, [id]: status })),
    [],
  );

  const { meeting, editable, editableUntil } = data;
  const cancelled = meeting.status === 'cancelled';
  const total = roster.length;
  const marked = roster.filter((r) => marks[r.userId]).length;
  const attended = roster.filter(
    (r) => marks[r.userId] === 'present' || marks[r.userId] === 'late',
  ).length;
  const unmarked = total - marked;
  const interactive = editable && !cancelled;

  const q = query.trim().toLowerCase();
  const visible = roster.filter((r) => {
    const mark = marks[r.userId];
    if (filter === 'todo' && mark) return false;
    if (filter === 'present' && mark !== 'present' && mark !== 'late') return false;
    if (filter === 'absent' && mark !== 'absent' && mark !== 'excused') return false;
    if (q && !nameMatches(displayName(r), q)) return false;
    return true;
  });

  function markAllPresent() {
    setMarks((m) => {
      const next = { ...m };
      for (const r of roster) if (!next[r.userId]) next[r.userId] = 'present';
      return next;
    });
    haptic.tap();
  }

  async function submit() {
    try {
      await save.mutateAsync({
        entries: roster.flatMap((r) =>
          marks[r.userId] ? [{ userId: r.userId, status: marks[r.userId]! }] : [],
        ),
        guestCount: guests,
        guestNames,
      });
      haptic.success();
      toast(t.roll.savedToast(attended, total));
      setBackGuard(null);
      nav.back();
    } catch (err) {
      haptic.error();
      const code = err instanceof ApiError ? err.code : '';
      toast(
        code === 'not_started'
          ? t.roll.notStarted
          : code === 'edit_window_closed'
            ? t.roll.editClosed
            : t.roll.saveFailed,
        'error',
      );
    }
  }

  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-40">
      <div className="flex flex-col gap-4 px-4 pt-5">
        <header className="px-1">
          <h1 className="text-[24px] font-bold leading-tight">{meeting.title}</h1>
          <div className="text-[15px] text-hint">
            {f.weekdayDayMonth(meeting.startsAt)} · {f.timeRange(meeting.startsAt, meeting.endsAt)}
          </div>
        </header>

        {cancelled && (
          <Card className="flex flex-col gap-3 p-4">
            <p className="text-[15px]">{t.roll.cancelledNote}</p>
            <Button
              variant="secondary"
              onClick={async () => {
                await update.mutateAsync({ id: meeting.id, status: 'scheduled' });
                haptic.success();
                reload();
              }}
            >
              {t.meetings.restore}
            </Button>
          </Card>
        )}

        {!editable && !cancelled && (
          <Card className="flex items-start gap-2 p-3 text-[14px] text-hint">
            <IconInfo size={18} className="mt-0.5 shrink-0" />
            <span>{t.roll.windowClosed}</span>
          </Card>
        )}
        {interactive && meeting.status === 'done' && editableUntil && (
          <p className="px-1 text-[13px] text-hint">{t.roll.alreadySaved}</p>
        )}
        {data.takenBy && meeting.rollTakenAt && (
          <p className="px-1 text-[13px] text-hint">
            ✍️{' '}
            {t.roll.savedBy(
              displayName(data.takenBy),
              `${f.weekdayDayMonth(meeting.rollTakenAt)} ${f.time(meeting.rollTakenAt)}`,
            )}
          </p>
        )}

        {total > 0 && !cancelled && (
          <div className="flex flex-col gap-2 px-1">
            <div className="flex items-baseline justify-between text-[14px]">
              <span>
                {t.roll.marked} <b className="tabular-nums">{marked}</b> / {total}
              </span>
              <span className="text-hint">
                {t.roll.came} <b className="tabular-nums text-present">{attended}</b>
              </span>
            </div>
            <ProgressBar value={marked} max={total} tone="accent" />
            {interactive && marked === 0 && (
              <p className="flex items-start gap-1.5 pt-1 text-[13px] leading-snug text-hint">
                <IconInfo size={15} className="mt-px shrink-0" />
                {t.roll.tapHint}
              </p>
            )}
            {interactive && marked > 0 && unmarked > 0 && (
              <p className="text-[13px] text-hint">{t.roll.unmarkedWarning(unmarked)}</p>
            )}
          </div>
        )}

        {total === 0 && !cancelled && (
          <Card>
            <EmptyState icon={<IconUsers size={26} />} title={t.roll.noMembersTitle}>
              {t.roll.noMembersText}
            </EmptyState>
          </Card>
        )}

        {total > 0 && !cancelled && (
          <div className="flex flex-col gap-2">
            <label className="glass flex min-h-[46px] items-center gap-2 rounded-2xl px-3 shadow-card">
              <IconSearch size={18} className="text-hint" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.common.searchByName}
                className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-hint"
                enterKeyHint="search"
              />
            </label>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
              {(
                [
                  ['all', t.roll.filterAll(total)],
                  ['todo', t.roll.filterTodo(unmarked)],
                  ['present', t.roll.filterPresent(attended)],
                  ['absent', t.roll.filterAbsent(marked - attended)],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="shrink-0">
                  <Pill selected={filter === key} onClick={() => setFilter(key)}>
                    {label}
                  </Pill>
                </div>
              ))}
            </div>
          </div>
        )}

        {total > 0 && !cancelled && (
          <div className="glass overflow-hidden rounded-[var(--radius-card)] shadow-card">
            {visible.length === 0 ? (
              <p className="px-4 py-6 text-center text-[14px] text-hint">
                {filter === 'todo' && !q ? t.roll.allMarked : t.common.nothingFound}
              </p>
            ) : (
              visible.map((r) => (
                <MemberLine
                  key={r.userId}
                  entry={r}
                  status={marks[r.userId] ?? null}
                  interactive={interactive}
                  onToggle={setMark}
                  onMenu={setMenuFor}
                />
              ))
            )}
          </div>
        )}

        {total > 0 && !cancelled && (
          <Card className="flex items-center gap-3 p-3">
            <div className="min-w-0 flex-1 pl-1">
              <div className="text-[16px] font-semibold">{t.roll.guests}</div>
              <div className="text-[13px] text-hint">{t.roll.guestsHint}</div>
            </div>
            <Stepper
              value={guests}
              min={guestNames.length}
              onChange={setGuests}
              disabled={!interactive}
            />
          </Card>
        )}
        {total > 0 && !cancelled && (interactive || guestNames.length > 0) && (
          <GuestNames
            names={guestNames}
            known={data.knownGuests}
            unnamed={guests - guestNames.length}
            interactive={interactive}
            onAdd={(name) => {
              // A new name is one of the guests already counted, or one more.
              setGuestNames((n) => [...n, name]);
              setGuests((g) => Math.max(g, guestNames.length + 1));
            }}
            onRemove={(name) => {
              setGuestNames((n) => n.filter((x) => x !== name));
              setGuests((g) => Math.max(0, g - 1));
            }}
          />
        )}
      </div>

      {interactive && total > 0 && (
        <div
          className="glass-strong fixed inset-x-0 bottom-0 z-40 rounded-t-[26px] shadow-float"
          style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
        >
          <div className="mx-auto flex max-w-xl items-center gap-2 px-4 pt-3">
            <button
              type="button"
              disabled={unmarked === 0}
              onClick={markAllPresent}
              className="min-h-[50px] shrink-0 rounded-2xl bg-brand/12 px-4 text-[15px] font-semibold text-accent active:opacity-70 disabled:opacity-40"
            >
              {t.roll.everyoneCame}
            </button>
            <div className="flex-1">
              <Button
                onClick={() => void submit()}
                disabled={save.isPending || (!dirty && meeting.status === 'done')}
              >
                {save.isPending ? t.common.saving : t.roll.saveCount(attended, total)}
              </Button>
            </div>
          </div>
        </div>
      )}

      <StatusSheet
        entry={menuFor}
        current={menuFor ? (marks[menuFor.userId] ?? null) : null}
        onPick={(s) => {
          if (menuFor) setMark(menuFor.userId, s);
          haptic.tap();
          setMenuFor(null);
        }}
        onClose={() => setMenuFor(null)}
      />
    </div>
  );
}

// ---------- one person ----------

const HOLD_MS = 420;

const MemberLine = memo(function MemberLine({
  entry,
  status,
  interactive,
  onToggle,
  onMenu,
}: {
  entry: RollEntry;
  status: AttendanceStatus | null;
  interactive: boolean;
  onToggle: (id: number, s: AttendanceStatus | null) => void;
  onMenu: (e: RollEntry) => void;
}) {
  const t = useT();
  const f = useFmt();
  const label = useStatusLabel();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const cancelHold = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const handlers = interactive
    ? {
        onPointerDown: () => {
          held.current = false;
          cancelHold();
          timer.current = setTimeout(() => {
            held.current = true;
            haptic.tap();
            onMenu(entry);
          }, HOLD_MS);
        },
        onPointerUp: cancelHold,
        onPointerLeave: cancelHold,
        onPointerCancel: cancelHold,
        onPointerMove: cancelHold, // scrolling, not holding
        onClick: () => {
          if (held.current) return;
          haptic.tap();
          onToggle(entry.userId, status === 'present' ? null : 'present');
        },
        onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      }
    : {};

  return (
    <div
      className={`flex items-center border-b border-hairline last:border-b-0 ${
        status === 'present' ? 'bg-present/[0.07]' : ''
      }`}
    >
      <div
        role={interactive ? 'button' : undefined}
        tabIndex={interactive ? 0 : undefined}
        aria-pressed={interactive ? status === 'present' : undefined}
        aria-label={`${displayName(entry)}: ${status ? label(status) : t.roll.notMarkedYet}`}
        className={`flex min-h-[60px] min-w-0 flex-1 select-none items-center gap-3 py-2 pl-3 ${
          interactive ? 'cursor-pointer active:bg-hairline' : ''
        }`}
        style={{ touchAction: 'pan-y', WebkitTouchCallout: 'none' }}
        {...handlers}
      >
        <Avatar id={entry.userId} firstName={entry.firstName} lastName={entry.lastName} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[17px]">{displayName(entry)}</div>
          <div className="mt-0.5 flex items-center gap-1" aria-label={t.roll.recent}>
            {entry.recent.length === 0 || entry.recent.every((s) => s === null) ? (
              <span className="text-[12px] text-hint">
                {entry.offline ? t.common.offline : t.common.newMember}
              </span>
            ) : (
              entry.recent.map((s, i) => <StatusDot key={i} status={s} />)
            )}
          </div>
          {entry.markedBy && entry.markedAt && (
            <div className="mt-0.5 truncate text-[11px] text-hint">
              {t.roll.markedBy(
                displayName(entry.markedBy),
                `${f.weekdayDayMonth(entry.markedAt)} ${f.time(entry.markedAt)}`,
              )}
            </div>
          )}
        </div>
        <StatusMark status={status} />
      </div>
      {interactive && (
        <button
          type="button"
          aria-label={t.roll.otherStatuses(displayName(entry))}
          onClick={() => onMenu(entry)}
          className="flex h-[60px] w-[48px] shrink-0 items-center justify-center text-hint active:bg-hairline"
        >
          <IconMore />
        </button>
      )}
    </div>
  );
});

function StatusMark({ status }: { status: AttendanceStatus | null }) {
  if (status === 'present') {
    return (
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-present text-white shadow-[0_4px_12px_-4px_var(--color-present)]">
        <IconCheck size={18} strokeWidth={3} />
      </span>
    );
  }
  if (status) return <StatusChip status={status} />;
  return <span className="h-8 w-8 rounded-full border-2 border-hairline" />;
}

function StatusSheet({
  entry,
  current,
  onPick,
  onClose,
}: {
  entry: RollEntry | null;
  current: AttendanceStatus | null;
  onPick: (s: AttendanceStatus | null) => void;
  onClose: () => void;
}) {
  const t = useT();
  const label = useStatusLabel();
  const hint: Record<AttendanceStatus, string> = {
    present: t.status.presentHint,
    late: t.status.lateHint,
    excused: t.status.excusedHint,
    absent: t.status.absentHint,
  };
  return (
    <Sheet open={entry !== null} onClose={onClose} title={entry ? displayName(entry) : ''}>
      {OPTIONS.map((s) => (
        <SheetOption
          key={s}
          icon={<StatusIcon status={s} />}
          label={label(s)}
          hint={hint[s]}
          selected={current === s}
          onClick={() => onPick(s)}
        />
      ))}
      <SheetOption
        label={t.roll.resetMark}
        onClick={() => onPick(null)}
        disabled={current === null}
      />
    </Sheet>
  );
}

/** Guests by name: chips of the named ones, a field to add one, and earlier guests to pick. */
function GuestNames({
  names,
  known,
  unnamed,
  interactive,
  onAdd,
  onRemove,
}: {
  names: string[];
  known: string[];
  unnamed: number;
  interactive: boolean;
  onAdd: (name: string) => void;
  onRemove: (name: string) => void;
}) {
  const t = useT();
  const [text, setText] = useState('');
  const has = (n: string) => names.some((x) => x.toLowerCase() === n.toLowerCase());
  const q = text.trim().toLowerCase();
  const picks = known.filter((n) => !has(n) && (!q || n.toLowerCase().includes(q))).slice(0, 12);
  function add(raw: string) {
    const name = raw.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name || has(name)) return;
    onAdd(name);
    setText('');
    haptic.tap();
  }
  return (
    <Card className="flex flex-col gap-3 p-3">
      <div className="pl-1">
        <div className="text-[15px] font-semibold">{t.roll.guestNames}</div>
        <div className="text-[13px] text-hint">
          {interactive ? t.roll.guestNamesHint : null}
          {unnamed > 0 && (interactive ? ' · ' : '') + t.roll.unnamedGuests(unnamed)}
        </div>
      </div>
      {names.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {names.map((n) => (
            <span
              key={n}
              className="flex min-h-[36px] items-center gap-1 rounded-full bg-brand/12 pl-3 pr-1 text-[15px] text-accent"
            >
              {n}
              {interactive && (
                <button
                  type="button"
                  aria-label={t.roll.removeGuest(n)}
                  onClick={() => onRemove(n)}
                  className="flex h-8 w-8 items-center justify-center rounded-full active:bg-hairline"
                >
                  ✕
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      {interactive && (
        <>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add(text);
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t.roll.guestNamePlaceholder}
              maxLength={60}
              enterKeyHint="done"
              className="min-h-[44px] min-w-0 flex-1 rounded-2xl bg-hairline px-3 text-[16px] outline-none placeholder:text-hint"
            />
            <button
              type="submit"
              disabled={!text.trim() || has(text.trim())}
              aria-label={t.roll.addGuest}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-white active:opacity-70 disabled:opacity-40"
            >
              <IconPlus size={18} />
            </button>
          </form>
          {picks.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="pl-1 text-[12px] text-hint">{t.roll.knownGuests}</div>
              <div className="flex flex-wrap gap-2">
                {picks.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => add(n)}
                    className="min-h-[36px] rounded-full border border-hairline px-3 text-[14px] active:bg-hairline"
                  >
                    + {n}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function Stepper({
  value,
  min = 0,
  onChange,
  disabled,
}: {
  value: number;
  /** The named guests: the count can't go below them. */
  min?: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const btn =
    'flex h-11 w-11 items-center justify-center rounded-full bg-hairline active:opacity-60 disabled:opacity-40';
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        className={btn}
        disabled={disabled || value <= min}
        onClick={() => onChange(value - 1)}
        aria-label={t.roll.fewerGuests}
      >
        <IconMinus size={18} />
      </button>
      <span className="w-9 text-center text-[19px] font-semibold tabular-nums">{value}</span>
      <button
        type="button"
        className={btn}
        disabled={disabled}
        onClick={() => onChange(value + 1)}
        aria-label={t.roll.moreGuests}
      >
        <IconPlus size={18} />
      </button>
    </div>
  );
}
