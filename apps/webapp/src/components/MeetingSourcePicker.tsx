import type { StatSource } from '@church/shared';
import { useFmt } from '../lib/format';
import { useT } from '../lib/i18n';
import { Pill } from './ui';

/** «Ср 19:00 · Молодёжка» — a repeating meeting as people know it. */
export function useSourceLabel() {
  const f = useFmt();
  return (s: StatSource) => `${f.weekdaysShort[s.weekday]} ${s.time} · ${s.title}`;
}

/**
 * Which meetings the statistics count: all of them, or only one repeating meeting (a
 * schedule, a series, or meetings held on the same weekday at the same time) — a ministry
 * with a Wednesday youth night and a Sunday prayer sees each on its own.
 */
export function MeetingSourcePicker({
  sources,
  value,
  onChange,
}: {
  sources: StatSource[];
  value: string | null;
  onChange: (key: string | null) => void;
}) {
  const t = useT();
  const label = useSourceLabel();
  if (sources.length < 2 && value === null) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="px-1 text-[13px] font-semibold text-hint">{t.stats.which}</div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <Pill selected={value === null} onClick={() => onChange(null)}>
          <span className="whitespace-nowrap">{t.stats.whichAll}</span>
        </Pill>
        {sources.map((s) => (
          <Pill key={s.key} selected={value === s.key} onClick={() => onChange(s.key)}>
            <span className="whitespace-nowrap">
              {label(s)} <span className="opacity-70">· {s.meetings}</span>
            </span>
          </Pill>
        ))}
      </div>
    </div>
  );
}
