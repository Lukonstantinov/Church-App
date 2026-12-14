import { useEffect, useRef, useState } from 'react';
import { stageText, STAGE_LANGS, type StageLang, type StageMessages } from '../common/i18n';
import { paramsAt } from '../common/reducer';
import type { Command, Scene, StateMessage } from '../common/show';
import { MediaBin } from './Bin';
import { ConfirmButton } from './ConfirmButton';
import { useCoreNow, type Connection } from './connection';
import { FaderBank, FaderSetup, type LearnTarget } from './Faders';
import { sameRef, useMidi, type MidiEvent } from './midi';
import { filterFor, ScenePicture, Wall } from './Picture';
import { Setup } from './Setup';

const LANG_KEY = 'stage_lang';
const SHORT: Record<StageLang, string> = { ru: 'RU', lt: 'LT', en: 'EN' };

function Header({
  state,
  t,
  lang,
  setLang,
  conn,
  midi,
  map,
  setMap,
  openSetup,
}: {
  state: StateMessage;
  t: StageMessages;
  lang: StageLang;
  setLang: (l: StageLang) => void;
  conn: Connection;
  midi: string | null;
  map: boolean;
  setMap: (m: boolean) => void;
  openSetup: () => void;
}) {
  const { live, status } = state;
  const op = conn.role === 'operator';
  const wallAge = status.output.lastBeat ? state.now - status.output.lastBeat : null;
  const wallOk = wallAge !== null && wallAge < 4000;
  const dmxAge = status.dmx.lastPacket ? state.now - status.dmx.lastPacket : null;
  const send = conn.send;
  return (
    <header className="panel hdr">
      <div style={{ marginRight: 'auto' }}>
        <div className="kicker lbl">{t.kicker}</div>
        <h1>{t.title}</h1>
      </div>
      <div className="chips">
        <span className="chip">
          <span className={`dot ${wallOk ? 'ok' : 'bad pulse'}`} />
          {wallOk ? `${t.wallOk} · ${status.output.fps} ${t.fps}` : t.wallStalled}
          {status.output.reloads > 0 && ` · ${status.output.reloads} ${t.reloads}`}
        </span>
        <span className="chip">
          <span
            className={`dot ${dmxAge !== null && dmxAge < 3000 ? 'ok' : status.dmx.error ? 'bad' : ''}`}
          />
          grandMA2 · {dmxAge !== null && dmxAge < 3000 ? t.signal : t.noSignal}
        </span>
        {midi && (
          <span className="chip">
            <span className={`dot ${midi === t.midiReady ? 'ok' : ''}`} />
            {midi}
          </span>
        )}
        <span className="chip">
          <span className="dot ok" />
          {status.clients.filter((c) => c.role !== 'output').length} · {t.devices}
        </span>
      </div>
      <div className="seg" role="group" aria-label={t.language}>
        {STAGE_LANGS.map((l) => (
          <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>
            {SHORT[l]}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {op && (
          <button
            className={`btn big${map ? ' on' : ''}`}
            aria-pressed={map}
            onClick={() => setMap(!map)}
          >
            {t.map}
          </button>
        )}
        <button
          className={`btn big${live.freeze ? ' on' : ''}`}
          aria-pressed={live.freeze}
          onClick={() => send({ c: 'freeze' })}
        >
          {t.freeze}
        </button>
        <button
          className={`btn big danger${live.blackout ? ' on' : ''}`}
          aria-pressed={live.blackout}
          onClick={() => send({ c: 'blackout' })}
        >
          {t.blackout}
        </button>
        <button className="btn big danger" title={t.panicHint} onClick={() => send({ c: 'panic' })}>
          {t.panic}
        </button>
        {op && (
          <button className={`btn big${state.pairs.length ? ' amber on' : ''}`} onClick={openSetup}>
            {t.setup}
            {state.pairs.length ? ` · ${state.pairs.length}` : ''}
          </button>
        )}
      </div>
    </header>
  );
}

function Monitors({ state, t, now }: { state: StateMessage; t: StageMessages; now: number }) {
  const { show, live } = state;
  const next = show.scenes.find((s) => s.id === live.next) ?? show.scenes[0]!;
  const program = show.scenes.find((s) => s.id === live.program) ?? show.scenes[0]!;
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(400);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.offsetWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const ratio = show.settings.output.width / show.settings.output.height;
  const scale = w / show.settings.output.width;
  // Next is shown as it will look: with its own fader values.
  const nextParams = paramsAt(
    show,
    { ...live, fade: null, values: { ...live.values, ...next.values } },
    now,
  );
  return (
    <div className="monitors grow">
      <div className="panel">
        <div className="mon-title lbl" style={{ color: 'var(--muted)' }}>
          <span className="dot" style={{ background: 'var(--prev)' }} />
          {t.preview}
          <span className="name">{next.name}</span>
        </div>
        <div className="monitor" style={{ aspectRatio: ratio }}>
          <div className="picture" style={{ filter: filterFor(nextParams, 100, scale) }}>
            <ScenePicture show={show} scene={next} params={nextParams} freeze={false} />
          </div>
        </div>
      </div>
      <div className="panel program-panel">
        <div className="mon-title lbl" style={{ color: 'var(--live)' }}>
          <span className="dot bad pulse" />
          {t.program}
          <span className="name">{program.name}</span>
        </div>
        <div ref={box} className="monitor" style={{ aspectRatio: ratio }}>
          <Wall show={show} live={live} now={now} blurScale={scale} />
        </div>
      </div>
    </div>
  );
}

function Scenes({
  state,
  t,
  send,
  operator,
}: {
  state: StateMessage;
  t: StageMessages;
  send: (c: Command) => void;
  operator: boolean;
}) {
  const { show, live } = state;
  const [name, setName] = useState('');
  const next = show.scenes.find((s) => s.id === live.next);
  // The boxes follow the next scene when it (or someone else's edit of it) changes.
  const shown = `${next?.id}|${next?.name}|${next?.fade}`;
  const [edit, setEdit] = useState({ name: next?.name ?? '', fade: String(next?.fade ?? '') });
  const [seen, setSeen] = useState(shown);
  if (seen !== shown) {
    setSeen(shown);
    setEdit({ name: next?.name ?? '', fade: String(next?.fade ?? '') });
  }
  const saveNext = (patch: Partial<Scene>) =>
    next && send({ c: 'sceneSave', scene: { ...next, ...patch } });
  return (
    <div className="panel side">
      <div className="head">
        <h2 className="lbl">{t.scenes}</h2>
      </div>
      <div className="scenes">
        {show.scenes.map((s, i) => (
          <div
            key={s.id}
            className={`scene${s.id === live.program ? ' live' : s.id === live.next ? ' next' : ''}`}
          >
            <button
              className="pick"
              onClick={() => send({ c: 'next', id: s.id })}
              aria-label={`${s.name} · ${t.makeNext}`}
            >
              <span className="n">{i + 1}</span>
              <span className="nm">{s.name}</span>
              <span className="mono muted" style={{ fontSize: 11 }}>
                {s.fade}s
              </span>
            </button>
            <button
              className="take"
              onClick={() => send({ c: 'scene', id: s.id })}
              aria-label={`${t.go}: ${s.name}`}
            >
              ▶
            </button>
          </div>
        ))}
      </div>
      <button className="btn go" onClick={() => send({ c: 'go' })}>
        {t.go} · {next?.name}
      </button>
      {operator && next && (
        <div className="stack" style={{ marginTop: 10 }}>
          <div className="grid2" style={{ gridTemplateColumns: '1fr 90px' }}>
            <label className="field">
              {t.name}
              <input
                value={edit.name}
                maxLength={60}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                onBlur={() =>
                  edit.name.trim() &&
                  edit.name !== next.name &&
                  saveNext({ name: edit.name.trim() })
                }
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
            </label>
            <label className="field">
              {t.fade}
              <input
                type="number"
                min={0}
                max={60}
                step={0.5}
                value={edit.fade}
                onChange={(e) => setEdit({ ...edit, fade: e.target.value })}
                onBlur={() => {
                  const v = Number(edit.fade);
                  if (Number.isFinite(v) && v >= 0 && v <= 60) saveNext({ fade: v });
                }}
              />
            </label>
          </div>
          <div className="grid3">
            <button
              className="btn small"
              onClick={() => send({ c: 'sceneMove', id: next.id, by: -1 })}
            >
              ↑ {t.up}
            </button>
            <button
              className="btn small"
              onClick={() => send({ c: 'sceneMove', id: next.id, by: 1 })}
            >
              ↓ {t.down}
            </button>
            <ConfirmButton
              className="btn small danger"
              ask={t.removeConfirm}
              disabled={show.scenes.length <= 1}
              onConfirm={() => send({ c: 'sceneDelete', id: next.id })}
            >
              {t.remove}
            </ConfirmButton>
          </div>
          <div className="line">
            <input
              className="search"
              placeholder={t.storeName}
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              aria-label={t.storeName}
            />
            <button
              className="btn small"
              onClick={() => {
                send({ c: 'sceneStore', name: name.trim() });
                setName('');
              }}
            >
              {t.store}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function Console({ conn }: { conn: Connection }) {
  const { state, send, role } = conn;
  const [lang, setLangState] = useState<StageLang>(() => {
    const saved = localStorage.getItem(LANG_KEY);
    return (STAGE_LANGS as readonly string[]).includes(saved ?? '') ? (saved as StageLang) : 'ru';
  });
  const setLang = (l: StageLang) => {
    localStorage.setItem(LANG_KEY, l);
    setLangState(l);
  };
  const t = stageText(lang);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.title;
  }, [lang, t.title]);
  const [map, setMap] = useState(false);
  const [learn, setLearn] = useState<LearnTarget>(null);
  const [setup, setSetup] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [layerIndex, setLayerIndex] = useState(0);
  const now = useCoreNow(state?.live, conn.offset);
  const operator = role === 'operator';

  // MIDI: only the console on the PC itself listens (the box is plugged in there).
  const lastCc = useRef(new Map<string, number>());
  const onMidi = (e: MidiEvent) => {
    if (!state) return;
    const { show } = state;
    if (learn && (e.ref.type === 'cc' || e.value > 0)) {
      if (learn.kind === 'fader') {
        const f = show.faders.find((x) => x.id === learn.id);
        if (f) send({ c: 'faderSave', fader: { ...f, midi: e.ref } });
      } else send({ c: 'midiButton', button: learn.button, ref: e.ref });
      setLearn(null);
      return;
    }
    const id = `${e.ref.type}${e.ref.ch}.${e.ref.n}`;
    const before = lastCc.current.get(id) ?? 0;
    lastCc.current.set(id, e.value);
    if (e.ref.type === 'cc')
      for (const f of show.faders)
        if (sameRef(f.midi, e.ref))
          send({ c: 'fader', id: f.id, v: Math.round((e.value / 127) * 1000) / 10 });
    const pressed = e.ref.type === 'note' ? e.value > 0 : e.value >= 64 && before < 64;
    if (!pressed) return;
    const b = show.settings.midiButtons;
    if (sameRef(b.go ?? null, e.ref)) send({ c: 'go' });
    if (sameRef(b.blackout ?? null, e.ref)) send({ c: 'blackout' });
    if (sameRef(b.freeze ?? null, e.ref)) send({ c: 'freeze' });
    if (sameRef(b.panic ?? null, e.ref)) send({ c: 'panic' });
  };
  const midiState = useMidi(conn.local && operator, onMidi);
  const midiText =
    midiState === 'ready'
      ? t.midiReady
      : midiState === 'none' || midiState === 'unsupported'
        ? t.midiNone
        : null;

  if (!state) return <div className="console" />;
  const { show, live } = state;
  const program = show.scenes.find((s) => s.id === live.program) ?? show.scenes[0]!;
  return (
    <div className="console">
      <Header
        state={state}
        t={t}
        lang={lang}
        setLang={setLang}
        conn={conn}
        midi={conn.local && operator ? midiText : null}
        map={map}
        setMap={(m) => (setMap(m), setLearn(null))}
        openSetup={() => setSetup(true)}
      />
      {!conn.online && <div className="banner">{t.offline}</div>}
      {role === 'helper' && <div className="banner">{t.helperNote}</div>}
      <div className="row">
        {operator && (
          <MediaBin
            show={show}
            scene={program}
            layerIndex={layerIndex}
            setLayerIndex={setLayerIndex}
            lang={lang}
            t={t}
            send={send}
            apiKey={conn.key}
          />
        )}
        <div
          className="grow"
          style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: '999 1 700px' }}
        >
          <div className="row">
            <Monitors state={state} t={t} now={now} />
            <Scenes state={state} t={t} send={send} operator={operator} />
          </div>
          {operator && (
            <div className="row">
              <FaderBank
                show={show}
                live={live}
                t={t}
                send={send}
                sel={sel}
                setSel={setSel}
                mapMode={map}
                learn={learn}
                setLearn={setLearn}
              />
              <FaderSetup
                show={show}
                t={t}
                send={send}
                id={sel}
                learn={learn}
                setLearn={setLearn}
                midiOk={midiState === 'ready'}
              />
            </div>
          )}
        </div>
      </div>
      {setup && operator && (
        <Setup
          state={state}
          t={t}
          send={send}
          close={() => setSetup(false)}
          learn={learn}
          setLearn={setLearn}
          midiOk={midiState === 'ready'}
        />
      )}
      {conn.error && <div className="toast">{conn.error}</div>}
    </div>
  );
}
