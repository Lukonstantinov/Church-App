import { useEffect, useRef, useState } from 'react';
import type { StageMessages } from '../common/i18n';
import { PARAMS, type Command, type Fader, type Live, type Param, type Show } from '../common/show';
import { ConfirmButton } from './ConfirmButton';
import { midiLabel } from './midi';

/** What Learn is waiting for: a fader's or a button's MIDI control. */
export type LearnTarget =
  | { kind: 'fader'; id: string }
  | { kind: 'button'; button: 'go' | 'blackout' | 'freeze' | 'panic' }
  | null;

const GROUP_COLOUR = { A: 'var(--a)', B: 'var(--b)' } as const;

/**
 * One fader: the cap follows the finger at once (the core's answer may take a moment on
 * Wi-Fi) and the moves go out at most once a frame.
 */
function FaderControl({
  value,
  label,
  colour,
  onMove,
}: {
  value: number;
  label: string;
  colour: string;
  onMove: (v: number) => void;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const pending = useRef<number | null>(null);
  const raf = useRef(0);
  const shown = drag ?? value;
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const move = (v: number) => {
    setDrag(v);
    pending.current = v;
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      if (pending.current !== null) onMove(pending.current);
      pending.current = null;
    });
  };
  return (
    <div className="fader" style={{ color: colour }}>
      <div className="track" />
      <div className="fill" style={{ height: `${shown}%` }} />
      <div className="cap" style={{ bottom: `${(198 * shown) / 100}px` }} />
      <input
        type="range"
        min={0}
        max={100}
        step={0.5}
        value={shown}
        aria-label={label}
        onChange={(e) => move(Number(e.target.value))}
        onPointerUp={() => setDrag(null)}
        onBlur={() => setDrag(null)}
      />
    </div>
  );
}

export const faderName = (f: Fader, t: StageMessages) => f.name || t.short[f.param];

export function FaderBank({
  show,
  live,
  t,
  send,
  sel,
  setSel,
  mapMode,
  learn,
  setLearn,
}: {
  show: Show;
  live: Live;
  t: StageMessages;
  send: (c: Command) => void;
  sel: string | null;
  setSel: (id: string) => void;
  mapMode: boolean;
  learn: LearnTarget;
  setLearn: (l: LearnTarget) => void;
}) {
  const mapTo = (f: Fader) =>
    [f.midi ? midiLabel(f.midi) : '', f.dmx ? `DMX ${f.dmx}` : ''].filter(Boolean).join(' · ') ||
    (mapMode ? t.notMapped : '');
  return (
    <div className="panel grow">
      <div className="head">
        <h2 className="lbl">{t.faders}</h2>
        <span className="muted" style={{ fontSize: 11 }}>
          <span
            style={{
              display: 'inline-block',
              width: 9,
              height: 9,
              background: 'var(--a)',
              marginRight: 5,
            }}
          />
          {t.grpA}
          <span
            style={{
              display: 'inline-block',
              width: 9,
              height: 9,
              background: 'var(--b)',
              margin: '0 5px 0 12px',
            }}
          />
          {t.grpB}
        </span>
        <span
          style={{ fontSize: 11, marginLeft: 'auto', color: mapMode ? 'var(--a)' : 'var(--muted)' }}
        >
          {mapMode ? t.hintMap : t.hint}
        </span>
      </div>
      <div className="bank">
        {show.faders.map((f) => {
          const on = sel === f.id;
          const listening = learn?.kind === 'fader' && learn.id === f.id;
          const colour = f.group ? GROUP_COLOUR[f.group] : 'var(--muted)';
          return (
            <div key={f.id} className={`strip${on ? ' sel' : ''}${mapMode ? ' map' : ''}`}>
              <span className="chiplet" style={{ background: colour }}>
                {f.group ? `${t.grp} ${f.group}` : t.free}
              </span>
              <span className="name">{faderName(f, t)}</span>
              <FaderControl
                value={live.values[f.id] ?? 0}
                label={`${t.fader} ${faderName(f, t)}`}
                colour={colour}
                onMove={(v) => send({ c: 'fader', id: f.id, v })}
              />
              <span className="val">{Math.round(live.values[f.id] ?? 0)}</span>
              <button
                className={`btn${on || listening ? ' on' : ''}`}
                onClick={() => {
                  setSel(f.id);
                  if (mapMode) setLearn(listening ? null : { kind: 'fader', id: f.id });
                }}
              >
                {listening ? '…' : mapMode ? t.learn : on ? t.selected : t.select}
              </button>
              <span className="mapto">{mapTo(f)}</span>
            </div>
          );
        })}
        {(['A', 'B'] as const).map((g, i) => (
          <div key={g} className={`strip${i === 0 ? ' gap' : ''}`}>
            <span className="chiplet" style={{ background: GROUP_COLOUR[g] }}>
              {t.groupChip} {g}
            </span>
            <span className="name">{g === 'A' ? t.masterA : t.masterB}</span>
            <FaderControl
              value={live.groups[g]}
              label={g === 'A' ? t.masterA : t.masterB}
              colour={GROUP_COLOUR[g]}
              onMove={(v) => send({ c: 'master', g, v })}
            />
            <span className="val">{Math.round(live.groups[g])}</span>
            <button
              className={`btn${live.link[g] ? ' on' : ''}`}
              aria-pressed={live.link[g]}
              onClick={() => send({ c: 'link', g, on: !live.link[g] })}
            >
              {live.link[g] ? t.linkOn : t.linkOff}
            </button>
            <span className="mapto" />
          </div>
        ))}
        <div className="strip gap">
          <span className="chiplet" style={{ background: 'var(--text)' }}>
            {t.gm}
          </span>
          <span className="name">{t.grand}</span>
          <FaderControl
            value={live.gm}
            label={t.grand}
            colour="var(--text)"
            onMove={(v) => send({ c: 'gm', v })}
          />
          <span className="val">{Math.round(live.gm)}</span>
          <button className="btn" onClick={() => send({ c: 'gm', v: 100 })}>
            {t.full}
          </button>
          <span className="mapto" />
        </div>
      </div>
    </div>
  );
}

/** The chosen fader's setup: its name, what it moves, its group, and what moves it. */
export function FaderSetup({
  show,
  t,
  send,
  id,
  learn,
  setLearn,
  midiOk,
}: {
  show: Show;
  t: StageMessages;
  send: (c: Command) => void;
  id: string | null;
  learn: LearnTarget;
  setLearn: (l: LearnTarget) => void;
  midiOk: boolean;
}) {
  const f = show.faders.find((x) => x.id === id) ?? show.faders[0];
  const [name, setName] = useState(f?.name ?? '');
  const shown = `${f?.id}|${f?.name}`;
  const [seen, setSeen] = useState(shown);
  if (seen !== shown) {
    setSeen(shown);
    setName(f?.name ?? '');
  }
  const save = (patch: Partial<Fader>) => f && send({ c: 'faderSave', fader: { ...f, ...patch } });
  const add = () => {
    const taken = new Set(show.faders.map((x) => x.id));
    let n = show.faders.length + 1;
    while (taken.has(`f${n}`)) n++;
    send({
      c: 'faderSave',
      fader: { id: `f${n}`, name: '', param: 'blur', group: null, midi: null, dmx: null },
    });
  };
  const listening = !!f && learn?.kind === 'fader' && learn.id === f.id;
  return (
    <div className="panel side stack">
      <h2 className="lbl">
        {t.fader} · {f ? faderName(f, t) : '—'}
      </h2>
      {f && (
        <>
          <label className="field">
            {t.name}
            <input
              value={name}
              placeholder={t.short[f.param]}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => name !== f.name && save({ name })}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
          </label>
          <label className="field">
            {t.moves}
            <select value={f.param} onChange={(e) => save({ param: e.target.value as Param })}>
              {PARAMS.map((p) => (
                <option key={p} value={p}>
                  {t.param[p]}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            {t.group}
            <div className="grid3">
              {([null, 'A', 'B'] as const).map((g) => (
                <button
                  key={String(g)}
                  className={`btn${f.group === g ? ' on' : ''}`}
                  aria-pressed={f.group === g}
                  onClick={() => save({ group: g })}
                >
                  {g ?? t.none}
                </button>
              ))}
            </div>
          </div>
          <div className="hr" />
          <div className="field">
            {t.midi}
            <div className="line">
              <span
                className="mono"
                style={{ flex: 1, color: listening ? 'var(--a)' : 'var(--text)', fontSize: 12 }}
              >
                {listening ? t.listening : midiLabel(f.midi) || t.notMapped}
              </span>
              <button
                className={`btn small${listening ? ' on' : ''}`}
                disabled={!midiOk}
                onClick={() => setLearn(listening ? null : { kind: 'fader', id: f.id })}
              >
                {t.learn}
              </button>
              {f.midi && (
                <button
                  className="btn small"
                  onClick={() => save({ midi: null })}
                  aria-label={t.remove}
                >
                  ×
                </button>
              )}
            </div>
          </div>
          <label className="field">
            {t.dmxChannel}
            <input
              type="number"
              min={0}
              max={512}
              value={f.dmx ?? 0}
              onChange={(e) => {
                const v = Math.round(Number(e.target.value));
                save({ dmx: v >= 1 && v <= 512 ? v : null });
              }}
            />
          </label>
          <ConfirmButton
            className="btn small danger"
            ask={t.removeConfirm}
            onConfirm={() => send({ c: 'faderDelete', id: f.id })}
          >
            {t.deleteFader}
          </ConfirmButton>
        </>
      )}
      <div className="grid2" style={{ marginTop: 'auto' }}>
        <button className="btn" onClick={add} disabled={show.faders.length >= 32}>
          {t.addFader}
        </button>
        <ConfirmButton
          className="btn amber"
          ask={t.removeConfirm}
          onConfirm={() => send({ c: 'fadersReset' })}
        >
          {t.resetFaders}
        </ConfirmButton>
      </div>
    </div>
  );
}
