import { countedWhere } from './statsRule';
import { and, asc, eq, gte, inArray, lt, ne } from 'drizzle-orm';
import {
  addDays,
  displayName,
  tzOffsetMs,
  zonedToUtc,
  type AttendancePoint,
  type GroupStatistics,
  type StatGuest,
  type StatPerson,
  type StatSource,
} from '@church/shared';
import type { Db } from '../db/client';
import {
  attendance,
  eventRoleAssignees,
  eventRoles,
  eventRsvps,
  events,
  meetings,
  memberships,
  positions,
  users,
  type Group,
} from '../db/schema';

/** Weekday (0 = Monday) and "HH:MM" of an instant, local time. */
function wallOf(iso: string, timezone: string) {
  const t = new Date(iso).getTime();
  const w = new Date(t + tzOffsetMs(t, timezone));
  return {
    weekday: (w.getUTCDay() + 6) % 7,
    time: `${String(w.getUTCHours()).padStart(2, '0')}:${String(w.getUTCMinutes()).padStart(2, '0')}`,
  };
}

/**
 * Which repeating meetings a meeting belongs to: its schedule, its series, or — made one by
 * one — the weekday and time it is held at (a Wednesday 19:00 youth night made by hand each
 * week still comes together).
 */
function sourceOf(
  m: { scheduleId: number | null; seriesId: string | null; startsAt: string },
  timezone: string,
) {
  if (m.scheduleId) return `s${m.scheduleId}`;
  if (m.seriesId) return `r${m.seriesId}`;
  const w = wallOf(m.startsAt, timezone);
  return `w${w.weekday}-${w.time}`;
}

const pct = (part: number, whole: number) =>
  whole === 0 ? null : Math.round((part / whole) * 100);

/**
 * The ministry's statistics for a period (local dates, inclusive): totals, attendance over
 * time, by meeting kind, every person, every meeting and every event.
 */
export async function groupStatistics(
  db: Db,
  group: Pick<Group, 'id' | 'name'> & { statKinds?: string[] | null },
  period: { from: string; to: string },
  timezone: string,
  /** Only the meetings of one repeating source (StatSource.key); all when null. */
  only: string | null = null,
): Promise<GroupStatistics> {
  const from = zonedToUtc(period.from, '00:00', timezone).toISOString();
  const to = zonedToUtc(addDays(period.to, 1), '00:00', timezone).toISOString();
  const inPeriod = and(
    eq(meetings.groupId, group.id),
    gte(meetings.startsAt, from),
    lt(meetings.startsAt, to),
  );

  const [allHeld, allCancelled, members, evs] = await Promise.all([
    db
      .select()
      .from(meetings)
      // Only meetings that count (the ministry's rule and each meeting's own choice).
      .where(and(inPeriod, eq(meetings.status, 'done'), countedWhere(group.statKinds)))
      .orderBy(asc(meetings.startsAt), asc(meetings.id))
      .limit(500),
    db
      .select({
        id: meetings.id,
        scheduleId: meetings.scheduleId,
        seriesId: meetings.seriesId,
        startsAt: meetings.startsAt,
      })
      .from(meetings)
      .where(and(inPeriod, eq(meetings.status, 'cancelled'))),
    db
      .select({ m: memberships, u: users, positionName: positions.name })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .leftJoin(positions, eq(positions.id, memberships.positionId))
      .where(eq(memberships.groupId, group.id)),
    db
      .select()
      .from(events)
      .where(
        and(
          eq(events.groupId, group.id),
          ne(events.status, 'cancelled'),
          gte(events.startsAt, from),
          lt(events.startsAt, to),
        ),
      )
      .orderBy(asc(events.startsAt))
      .limit(200),
  ]);

  // The repeating meetings of the period, then the numbers narrowed to the one asked for.
  const bySource = new Map<string, StatSource>();
  for (const m of allHeld) {
    const key = sourceOf(m, timezone);
    const w = wallOf(m.startsAt, timezone);
    const src = bySource.get(key);
    if (src) {
      src.meetings++;
      // The latest one names it (titles change; held is oldest → newest).
      src.title = m.title;
      src.weekday = w.weekday;
      src.time = w.time;
    } else bySource.set(key, { key, title: m.title, ...w, meetings: 1 });
  }
  const sources = [...bySource.values()]
    .filter((x) => x.meetings >= 2 || x.key === only)
    .sort(
      (a, b) => b.meetings - a.meetings || a.weekday - b.weekday || a.time.localeCompare(b.time),
    );
  const narrowed = only !== null && bySource.has(only) ? only : null;
  const held = narrowed ? allHeld.filter((m) => sourceOf(m, timezone) === narrowed) : allHeld;
  const cancelled = narrowed
    ? allCancelled.filter((m) => sourceOf(m, timezone) === narrowed)
    : allCancelled;

  const ids = held.map((m) => m.id);
  const marks = ids.length
    ? await db
        .select({
          meetingId: attendance.meetingId,
          userId: attendance.userId,
          status: attendance.status,
        })
        .from(attendance)
        .where(inArray(attendance.meetingId, ids))
    : [];

  const eventIds = evs.map((e) => e.id);
  const [roles, rsvps] = eventIds.length
    ? await Promise.all([
        db.select().from(eventRoles).where(inArray(eventRoles.eventId, eventIds)),
        db.select().from(eventRsvps).where(inArray(eventRsvps.eventId, eventIds)),
      ])
    : [[], []];
  const assignees = roles.length
    ? await db
        .select()
        .from(eventRoleAssignees)
        .where(
          inArray(
            eventRoleAssignees.roleId,
            roles.map((r) => r.id),
          ),
        )
    : [];

  // Per meeting.
  const byMeeting = new Map<number, Record<string, number>>();
  for (const k of marks) {
    const c = byMeeting.get(k.meetingId) ?? { present: 0, late: 0, absent: 0, excused: 0 };
    c[k.status] = (c[k.status] ?? 0) + 1;
    byMeeting.set(k.meetingId, c);
  }
  const names = new Map(members.map(({ u }) => [u.id, displayName(u)]));
  const meetingRows = held.map((m) => {
    const c = byMeeting.get(m.id) ?? { present: 0, late: 0, absent: 0, excused: 0 };
    const came = c.present! + c.late!;
    return {
      id: m.id,
      title: m.title,
      startsAt: m.startsAt,
      kind: m.kind,
      topic: m.topic,
      leaderName: m.leaderUserId ? (names.get(m.leaderUserId) ?? null) : null,
      present: c.present!,
      late: c.late!,
      absent: c.absent!,
      excused: c.excused!,
      guests: m.guestCount,
      guestNames: m.guestNames ?? [],
      rate: pct(came, came + c.absent!),
    };
  });
  const series: AttendancePoint[] = meetingRows.map((m) => ({
    meetingId: m.id,
    startsAt: m.startsAt,
    title: m.title,
    attended: m.present + m.late,
    total: m.present + m.late + m.absent,
  }));

  // By kind of meeting. People per day count only days someone came: a meeting saved with
  // nobody (a roll call left empty) would pull the average down for no reason.
  const kinds = new Map<
    string | null,
    {
      meetings: number;
      came: number;
      total: number;
      days: number;
      people: number;
      best: { startsAt: string; people: number } | null;
    }
  >();
  for (const m of meetingRows) {
    const k = kinds.get(m.kind) ?? {
      meetings: 0,
      came: 0,
      total: 0,
      days: 0,
      people: 0,
      best: null,
    };
    k.meetings++;
    k.came += m.present + m.late;
    k.total += m.present + m.late + m.absent;
    const people = m.present + m.late + m.guests;
    if (people > 0) {
      k.days++;
      k.people += people;
      if (!k.best || people > k.best.people) k.best = { startsAt: m.startsAt, people };
    }
    kinds.set(m.kind, k);
  }
  const avg = (sum: number, n: number) => (n ? Math.round((sum / n) * 10) / 10 : null);
  // Days someone came, over all kinds (the same rule for the average per meeting).
  const fullDays = meetingRows.filter((m) => m.present + m.late + m.guests > 0);

  // Per person: current members and anyone marked in the period.
  const marked = new Set(marks.map((k) => k.userId));
  const newestFirst = [...held].reverse();
  const statusOf = new Map(marks.map((k) => [`${k.meetingId}:${k.userId}`, k.status]));
  const dutiesOf = new Map<number, number>();
  for (const a of assignees) dutiesOf.set(a.userId, (dutiesOf.get(a.userId) ?? 0) + 1);
  for (const r of roles)
    if (r.leaderUserId && !assignees.some((a) => a.roleId === r.id && a.userId === r.leaderUserId))
      dutiesOf.set(r.leaderUserId, (dutiesOf.get(r.leaderUserId) ?? 0) + 1);
  const people: StatPerson[] = members
    .filter(({ m, u }) => m.status === 'active' || marked.has(u.id))
    .map(({ m, u, positionName }) => {
      const mine = marks.filter((k) => k.userId === u.id);
      const count = (s: string) => mine.filter((k) => k.status === s).length;
      const present = count('present');
      const late = count('late');
      const absent = count('absent');
      let streak = 0;
      for (const meeting of newestFirst) {
        const s = statusOf.get(`${meeting.id}:${u.id}`);
        if (!s || s === 'excused') continue;
        if (s !== 'absent') break;
        streak++;
      }
      const seen = newestFirst.find((meeting) => {
        const s = statusOf.get(`${meeting.id}:${u.id}`);
        return s === 'present' || s === 'late';
      });
      return {
        userId: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        username: u.username,
        positionName,
        role: m.status === 'active' ? m.role : null,
        isAdmin: u.isAdmin,
        active: m.status === 'active',
        joinedAt: m.joinedAt,
        present,
        late,
        absent,
        excused: count('excused'),
        counted: present + late + absent,
        percent: pct(present + late, present + late + absent),
        streak,
        lastSeen: seen?.startsAt ?? null,
        led: held.filter((x) => x.leaderUserId === u.id).length,
        snacks: held.filter((x) => x.snackUserId === u.id).length,
        duties: dutiesOf.get(u.id) ?? 0,
      };
    })
    .sort(
      (a, b) => (b.percent ?? -1) - (a.percent ?? -1) || a.firstName.localeCompare(b.firstName),
    );

  const activePeople = people.filter((p) => p.active);
  const came = series.reduce((s, p) => s + p.attended, 0);
  const total = series.reduce((s, p) => s + p.total, 0);
  const guests = held.reduce((s, m) => s + m.guestCount, 0);
  // Named guests across the period: one line per name (letter case ignored), oldest → newest.
  const guestMap = new Map<string, StatGuest>();
  for (const m of held)
    for (const name of new Set(m.guestNames ?? [])) {
      const key = name.toLowerCase();
      const g = guestMap.get(key);
      if (g) {
        g.visits++;
        g.lastSeen = m.startsAt;
        g.name = name; // the latest spelling
      } else guestMap.set(key, { name, visits: 1, firstSeen: m.startsAt, lastSeen: m.startsAt });
    }
  const guestList = [...guestMap.values()].sort(
    (a, b) => b.visits - a.visits || a.name.localeCompare(b.name),
  );
  const inRange = (d: string | null) =>
    d !== null && d.slice(0, 10) >= period.from && d.slice(0, 10) <= period.to;

  return {
    groupName: group.name,
    from: period.from,
    to: period.to,
    summary: {
      activeMembers: activePeople.length,
      newMembers: members.filter(({ m }) => m.status === 'active' && inRange(m.joinedAt)).length,
      leftMembers: members.filter(({ m }) => m.status === 'left' && inRange(m.leftAt)).length,
      meetingsHeld: held.length,
      meetingsCancelled: cancelled.length,
      averageRate: pct(came, total),
      averagePeople: avg(
        fullDays.reduce((s, m) => s + m.present + m.late + m.guests, 0),
        fullDays.length,
      ),
      totalCame: came + guests,
      membersCame: came,
      guests,
      namedGuests: guestList.length,
      late: marks.filter((k) => k.status === 'late').length,
      excused: marks.filter((k) => k.status === 'excused').length,
      events: evs.length,
      dutySlots: roles.reduce((s, r) => s + r.slots, 0),
      dutiesFilled: assignees.length,
      faithful: activePeople.filter((p) => p.percent !== null && p.percent >= 80).length,
      atRisk: activePeople.filter((p) => p.streak >= 3).length,
    },
    series,
    kinds: [...kinds.entries()].map(([kind, k]) => ({
      kind,
      meetings: k.meetings,
      averageRate: pct(k.came, k.total),
      days: k.days,
      people: k.people,
      averagePeople: avg(k.people, k.days),
      best: k.best,
    })),
    people,
    meetings: meetingRows,
    guests: guestList,
    events: evs.map((e) => {
      const mine = roles.filter((r) => r.eventId === e.id);
      const rs = rsvps.filter((r) => r.eventId === e.id);
      return {
        id: e.id,
        title: e.title,
        startsAt: e.startsAt,
        going: rs.filter((r) => r.status === 'going').length,
        notGoing: rs.filter((r) => r.status === 'not_going').length,
        roles: mine.length,
        slots: mine.reduce((s, r) => s + r.slots, 0),
        filled: assignees.filter((a) => mine.some((r) => r.id === a.roleId)).length,
      };
    }),
    sources,
    only: narrowed,
  };
}
