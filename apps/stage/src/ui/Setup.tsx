import { useState } from 'react';
import type { StageMessages } from '../common/i18n';
import { BUTTONS, type Command, type Settings, type StateMessage } from '../common/show';
import { ConfirmButton } from './ConfirmButton';
import type { LearnTarget } from './Faders';
import { midiLabel } from './midi';

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(String(value));
  }
  return (
    <label className="field">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const v = Math.round(Number(text));
          if (Number.isFinite(v) && v >= min && v <= max) onChange(v);
          else setText(String(value));
        }}
      />
    </label>
  );
}

/** Setup: devices and pairing, grandMA2, the screen, Panic, the MIDI buttons. Operators only. */
export function Setup({
  state,
  t,
  send,
  close,
  learn,
  setLearn,
  midiOk,
}: {
  state: StateMessage;
  t: StageMessages;
  send: (c: Command) => void;
  close: () => void;
  learn: LearnTarget;
  setLearn: (l: LearnTarget) => void;
  midiOk: boolean;
}) {
  const { show, status, pairs } = state;
  const s = show.settings;
  const save = (patch: Partial<Settings>) => send({ c: 'settings', settings: { ...s, ...patch } });
  const dmx = (patch: Partial<Settings['dmx']>) => save({ dmx: { ...s.dmx, ...patch } });
  const age = status.dmx.lastPacket ? state.now - status.dmx.lastPacket : null;
  const online = new Set(status.clients.map((c) => c.deviceId));
  const buttonName = { go: t.go, blackout: t.blackout, freeze: t.freeze, panic: t.panic };

  return (
    <div
      className="sheet"
      role="dialog"
      aria-modal="true"
      aria-label={t.setup}
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div className="body">
        <div className="head">
          <h2 className="lbl" style={{ fontSize: 16, color: 'var(--text)' }}>
            {t.setup}
          </h2>
          <button className="btn small" onClick={close}>
            {t.close}
          </button>
        </div>

        <section className="stack">
          <h2 className="lbl">{t.devices}</h2>
          <div className="muted" style={{ fontSize: 12 }}>
            {t.devicesHint}
          </div>
          {status.urls.length > 0 && (
            <div style={{ fontSize: 12 }}>
              {t.openOn}{' '}
              {status.urls.map((u) => (
                <span key={u} className="mono" style={{ color: 'var(--a)', marginRight: 8 }}>
                  {u}
                </span>
              ))}
            </div>
          )}
          {pairs.map((p) => (
            <div key={p.code} className="pair-req">
              <div>
                <strong>{p.name}</strong> <span className="muted">({p.ip})</span> {t.pairWants} ·{' '}
                {t.code}
              </div>
              <div className="code">{p.code}</div>
              <div className="grid2">
                <button
                  className="btn"
                  onClick={() =>
                    send({ c: 'approve', code: p.code, role: 'operator', name: p.name })
                  }
                >
                  {t.asOperator}
                </button>
                <button
                  className="btn"
                  onClick={() => send({ c: 'approve', code: p.code, role: 'helper', name: p.name })}
                >
                  {t.asHelper}
                </button>
                <button
                  className="btn"
                  onClick={() => send({ c: 'approve', code: p.code, role: 'output', name: p.name })}
                >
                  {t.asOutput}
                </button>
                <button className="btn danger" onClick={() => send({ c: 'deny', code: p.code })}>
                  {t.deny}
                </button>
              </div>
            </div>
          ))}
          {show.devices.length === 0 && <div className="muted">{t.noDevices}</div>}
          {show.devices.map((d) => (
            <div key={d.id} className="device">
              <span className={`dot${online.has(d.id) ? ' ok' : ''}`} />
              <span className="nm">
                {d.name} <span className="muted">· {t.role[d.role]}</span>
              </span>
              <span className="muted mono" style={{ fontSize: 11 }}>
                {online.has(d.id)
                  ? t.connected
                  : d.lastSeen
                    ? `${t.lastSeen} ${new Date(d.lastSeen).toLocaleString()}`
                    : ''}
              </span>
              <ConfirmButton
                className="btn small danger"
                ask={t.removeConfirm}
                onConfirm={() => send({ c: 'deviceRemove', id: d.id })}
              >
                {t.remove}
              </ConfirmButton>
            </div>
          ))}
        </section>

        <div className="hr" />
        <section className="stack">
          <h2 className="lbl">{t.dmx}</h2>
          <label className="line" style={{ fontSize: 13 }}>
            <input
              type="checkbox"
              checked={s.dmx.enabled}
              onChange={(e) => dmx({ enabled: e.target.checked })}
            />
            {t.dmxOn}
          </label>
          <div className="mono" style={{ fontSize: 12 }}>
            <span
              className={`dot ${age !== null && age < 3000 ? 'ok' : status.dmx.error ? 'bad' : 'warn'}`}
              style={{ display: 'inline-block', marginRight: 6 }}
            />
            {age !== null && age < 3000
              ? `${t.signal}: ${status.dmx.source ?? ''}`
              : status.dmx.listening
                ? t.waiting
                : t.noSignal}
            {status.dmx.error && <div style={{ color: 'var(--live)' }}>{status.dmx.error}</div>}
          </div>
          <div className="grid2">
            <NumberField
              label={t.sacnUniverse}
              value={s.dmx.sacnUniverse}
              min={1}
              max={63999}
              onChange={(v) => dmx({ sacnUniverse: v })}
            />
            <NumberField
              label={t.artnetUniverse}
              value={s.dmx.artnetUniverse}
              min={0}
              max={32767}
              onChange={(v) => dmx({ artnetUniverse: v })}
            />
          </div>
          <div className="muted" style={{ fontSize: 11 }}>
            {t.dmxControls}
          </div>
          <div className="grid3">
            <NumberField
              label={t.dmxScene}
              value={s.dmx.scene}
              min={0}
              max={512}
              onChange={(v) => dmx({ scene: v })}
            />
            <NumberField
              label={t.go}
              value={s.dmx.go}
              min={0}
              max={512}
              onChange={(v) => dmx({ go: v })}
            />
            <NumberField
              label={t.blackout}
              value={s.dmx.blackout}
              min={0}
              max={512}
              onChange={(v) => dmx({ blackout: v })}
            />
            <NumberField
              label={t.freeze}
              value={s.dmx.freeze}
              min={0}
              max={512}
              onChange={(v) => dmx({ freeze: v })}
            />
            <NumberField
              label={t.panic}
              value={s.dmx.panic}
              min={0}
              max={512}
              onChange={(v) => dmx({ panic: v })}
            />
          </div>
        </section>

        <div className="hr" />
        <section className="stack">
          <h2 className="lbl">{t.buttonsMidi}</h2>
          {BUTTONS.map((b) => {
            const listening = learn?.kind === 'button' && learn.button === b;
            return (
              <div key={b} className="line" style={{ fontSize: 13 }}>
                <span style={{ width: 110 }}>{buttonName[b]}</span>
                <span
                  className="mono"
                  style={{ flex: 1, color: listening ? 'var(--a)' : 'var(--muted)' }}
                >
                  {listening ? t.listening : midiLabel(s.midiButtons[b] ?? null) || t.notMapped}
                </span>
                <button
                  className={`btn small${listening ? ' on' : ''}`}
                  disabled={!midiOk}
                  onClick={() => setLearn(listening ? null : { kind: 'button', button: b })}
                >
                  {t.learn}
                </button>
                {s.midiButtons[b] && (
                  <button
                    className="btn small"
                    aria-label={t.remove}
                    onClick={() => send({ c: 'midiButton', button: b, ref: null })}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
        </section>

        <div className="hr" />
        <section className="stack">
          <h2 className="lbl">{t.output}</h2>
          <div className="grid2">
            <NumberField
              label={t.width}
              value={s.output.width}
              min={64}
              max={8192}
              onChange={(v) => save({ output: { ...s.output, width: v } })}
            />
            <NumberField
              label={t.height}
              value={s.output.height}
              min={64}
              max={8192}
              onChange={(v) => save({ output: { ...s.output, height: v } })}
            />
          </div>
          <label className="field">
            {t.panicScene}
            <select
              value={s.panicScene ?? ''}
              onChange={(e) => save({ panicScene: e.target.value || null })}
            >
              <option value="">{t.blackoutChoice}</option>
              {show.scenes.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>
          </label>
          <div className="muted mono" style={{ fontSize: 11 }}>
            v{status.version}
          </div>
        </section>
      </div>
    </div>
  );
}
