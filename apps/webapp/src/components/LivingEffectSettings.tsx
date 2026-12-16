import { PARTICLE_MOVES, type LivingEffect, type LivingFilter } from '@church/shared';
import { useT } from '../lib/i18n';
import { Pill, Slider } from './LookControls';

/**
 * One living-picture effect's settings (strength, speed, particles, colour, direction, area):
 * the «🎞 Живая картина» screen and the poster layers' living effects share it.
 */
/** The settings of one effect: strength, speed, its area, and what only it has. */
export function EffectSettings({
  effect: e,
  onChange,
  areaSliders,
}: {
  effect: LivingEffect;
  onChange: (p: Partial<LivingEffect>) => void;
  /** No picture to drag a frame on (a poster layer): the area is set with sliders instead. */
  areaSliders?: boolean;
}) {
  const tl = useT().living;
  const points = e.kind === 'twinkle';
  const filtered = points || e.kind === 'shine' || e.kind === 'skylight';
  const particles = e.kind === 'sparks';
  // Falling or flying things: how many and how big.
  const weather = [
    'rain',
    'snow',
    'storm',
    'leaves',
    'dust',
    'meteor',
    'fireflies',
    'ripples',
    'birds',
    'bokeh',
  ].includes(e.kind);
  const coloured =
    particles ||
    weather ||
    [
      'glow',
      'rays',
      'reflect',
      'gusts',
      'mist',
      'beams',
      'flare',
      'lightning',
      'aurora',
      'waterfall',
      'smoke',
    ].includes(e.kind);
  const directed = [
    'storm',
    'reflect',
    'gusts',
    'leaves',
    'dust',
    'mist',
    'beams',
    'parallax',
    'drift',
    'wind',
    'water',
    'shine',
    'skylight',
    'shadows',
    'rain',
    'snow',
    'smoke',
    'birds',
    'bokeh',
  ].includes(e.kind);
  const filters: LivingFilter[] = points
    ? ['any', 'cool', 'warm']
    : ['any', 'cool', 'warm', 'plants'];
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-[var(--color-section)] p-3">
      <p className="text-[12px] leading-snug text-hint">{tl.kindHint[e.kind]}</p>
      <Slider
        label={tl.strength}
        value={Math.round(e.strength * 100)}
        min={0}
        max={200}
        suffix="%"
        onChange={(v) => onChange({ strength: v / 100 })}
      />
      {e.kind !== 'still' && (
        <div>
          <Slider
            label={tl.speed}
            value={Math.round(e.speed * 100)}
            min={25}
            max={300}
            suffix="%"
            onChange={(v) => onChange({ speed: v / 100 })}
          />
          <div className="mt-0.5 flex justify-between text-[11px] text-hint">
            <span>{tl.slower}</span>
            <span>{tl.faster}</span>
          </div>
        </div>
      )}
      {filtered && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-medium">{tl.filter}</span>
          {filters.map((f) => (
            <Pill
              key={f}
              on={e.filter === f}
              onClick={() => onChange({ filter: f })}
              label={tl.filters[f]}
            />
          ))}
        </div>
      )}
      {points && (
        <Slider
          label={tl.pickBright}
          value={Math.round(e.pick * 100)}
          min={0}
          max={100}
          suffix="%"
          onChange={(v) => onChange({ pick: v / 100 })}
        />
      )}
      {(particles || weather) && (
        <>
          {particles && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-medium">{tl.move}</span>
              {PARTICLE_MOVES.map((m) => (
                <Pill
                  key={m}
                  on={e.move === m}
                  onClick={() => onChange({ move: m })}
                  label={tl.moves[m]}
                />
              ))}
            </div>
          )}
          <Slider
            label={tl.count}
            value={e.count}
            min={4}
            max={80}
            suffix=""
            onChange={(v) => onChange({ count: v })}
          />
          <Slider
            label={tl.size}
            value={Math.round(e.size * 10)}
            min={5}
            max={40}
            suffix=""
            onChange={(v) => onChange({ size: v / 10 })}
          />
        </>
      )}
      {coloured && (
        <label className="flex items-center justify-between text-[14px] font-medium">
          {tl.color}
          <input
            type="color"
            value={e.color}
            onChange={(ev) => onChange({ color: ev.target.value })}
            className="h-8 w-12 rounded-lg border-0 bg-transparent p-0"
          />
        </label>
      )}
      {directed && (
        <Slider
          label={tl.angle}
          value={Math.round(e.angle)}
          min={0}
          max={360}
          suffix="°"
          onChange={(v) => onChange({ angle: v })}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[14px] font-medium">{tl.shape}</span>
        <Pill
          on={!e.area.oval}
          onClick={() => onChange({ area: { ...e.area, oval: false } })}
          label={tl.rect}
        />
        <Pill
          on={e.area.oval}
          onClick={() => onChange({ area: { ...e.area, oval: true } })}
          label={tl.oval}
        />
        <Pill
          on={false}
          onClick={() => onChange({ area: { ...e.area, x: 0, y: 0, w: 1, h: 1 } })}
          label={tl.whole}
        />
      </div>
      <Slider
        label={tl.soft}
        value={Math.round(e.area.soft * 100)}
        min={0}
        max={100}
        suffix="%"
        onChange={(v) => onChange({ area: { ...e.area, soft: v / 100 } })}
      />
      {areaSliders ? (
        (
          [
            ['x', tl.areaLeft],
            ['y', tl.areaTop],
            ['w', tl.areaWidth],
            ['h', tl.areaHeight],
          ] as const
        ).map(([k, label]) => (
          <Slider
            key={k}
            label={label}
            value={Math.round(e.area[k] * 100)}
            min={k === 'w' || k === 'h' ? 2 : 0}
            max={100}
            suffix="%"
            onChange={(v) => {
              // Kept inside the picture: a wider area moves back in from the edge.
              const area = { ...e.area, [k]: v / 100 };
              area.w = Math.min(area.w, 1);
              area.h = Math.min(area.h, 1);
              area.x = Math.min(area.x, 1 - area.w);
              area.y = Math.min(area.y, 1 - area.h);
              onChange({ area });
            }}
          />
        ))
      ) : (
        <p className="text-[12px] text-hint">{tl.areaHint}</p>
      )}
    </div>
  );
}
