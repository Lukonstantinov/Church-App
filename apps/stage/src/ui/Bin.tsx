import { useMemo, useRef, useState } from 'react';
import { MOTION_GROUPS, messages } from '@church/shared';
import { SHADER_KINDS } from '../../../webapp/src/components/ShaderEffect';
import type { StageLang, StageMessages } from '../common/i18n';
import {
  BLENDS,
  LAYERS,
  type Command,
  type Layer,
  type Scene,
  type Show,
  type Source,
} from '../common/show';
import { ConfirmButton } from './ConfirmButton';

/** The app's effects that Stage can draw, by group, named in the console's language. */
function useEffectList(lang: StageLang) {
  return useMemo(() => {
    const m = messages(lang);
    const names = m.meetings.motions as unknown as Record<string, string>;
    const groups = m.meetings.motionGroups as unknown as Record<string, string>;
    const seen = new Set<string>();
    const out: { key: string; title: string; items: { kind: string; name: string }[] }[] = [];
    for (const g of MOTION_GROUPS) {
      const items = g.items
        .filter((k) => SHADER_KINDS.has(k) && !seen.has(k))
        .map(
          (k) => (
            seen.add(k),
            { kind: k as string, name: typeof names[k] === 'string' ? names[k] : k }
          ),
        );
      if (items.length) out.push({ key: g.key, title: groups[g.key] ?? g.key, items });
    }
    const rest = [...SHADER_KINDS]
      .filter((k) => !seen.has(k))
      .map((k) => ({ kind: k, name: typeof names[k] === 'string' ? names[k] : k }));
    if (rest.length) out.push({ key: 'more', title: '…', items: rest });
    return out;
  }, [lang]);
}

export function sourceName(src: Source, show: Show, lang: StageLang, t: StageMessages): string {
  if (src.type === 'none') return t.emptyLayer;
  if (src.type === 'media') return show.media.find((m) => m.id === src.id)?.name ?? '?';
  const names = messages(lang).meetings.motions as unknown as Record<string, string>;
  return typeof names[src.kind] === 'string' ? names[src.kind]! : src.kind;
}

export function MediaBin({
  show,
  scene,
  layerIndex,
  setLayerIndex,
  lang,
  t,
  send,
  apiKey,
}: {
  show: Show;
  scene: Scene;
  layerIndex: number;
  setLayerIndex: (i: number) => void;
  lang: StageLang;
  t: StageMessages;
  send: (c: Command) => void;
  apiKey: string | null;
}) {
  const [tab, setTab] = useState<'effects' | 'uploads'>('effects');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const list = useEffectList(lang);
  const layer = scene.layers[layerIndex]!;
  const setLayer = (l: Layer) => send({ c: 'layer', scene: scene.id, i: layerIndex, layer: l });
  const load = (source: Source) =>
    setLayer({ ...layer, source, on: true, opacity: layer.opacity || 100 });
  const query = q.trim().toLowerCase();

  const upload = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) {
      setBusy(f.name);
      try {
        const res = await fetch(`/api/media?name=${encodeURIComponent(f.name)}`, {
          method: 'PUT',
          headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
          body: f,
        });
        if (!res.ok) throw new Error(String(res.status));
      } catch {
        setBusy(`${t.uploadFailed}: ${f.name}`);
        window.setTimeout(() => setBusy(null), 4000);
        return;
      }
    }
    setBusy(null);
  };

  const current = layer.source;
  const tune = current.type === 'effect' ? current.tune : null;
  const setTune = (patch: Partial<NonNullable<typeof tune>>) =>
    current.type === 'effect' && load({ ...current, tune: { ...current.tune, ...patch } });

  return (
    <aside className="panel bin">
      <div className="tabs">
        <button
          className={`btn small${tab === 'effects' ? ' on' : ''}`}
          onClick={() => setTab('effects')}
        >
          {t.effects}
        </button>
        <button
          className={`btn small${tab === 'uploads' ? ' on' : ''}`}
          onClick={() => setTab('uploads')}
        >
          {t.uploads} · {show.media.length}
        </button>
      </div>
      {tab === 'effects' ? (
        <>
          <input
            className="search"
            type="search"
            placeholder={t.search}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label={t.search}
          />
          <div className="effects">
            {list.map((g) => {
              const items = g.items.filter(
                (i) => !query || i.name.toLowerCase().includes(query) || i.kind.includes(query),
              );
              if (!items.length) return null;
              return (
                <div key={g.key}>
                  <div className="grp lbl">{g.title}</div>
                  {items.map((i) => (
                    <button
                      key={i.kind}
                      aria-current={current.type === 'effect' && current.kind === i.kind}
                      onClick={() => load({ type: 'effect', kind: i.kind, tune: {} })}
                    >
                      {i.name}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <input
            ref={file}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,image/png,image/jpeg,image/webp"
            multiple
            hidden
            onChange={(e) => void upload(e.target.files)}
          />
          <button
            className="btn small"
            onClick={() => file.current?.click()}
            disabled={!!busy && !busy.startsWith(t.uploadFailed)}
          >
            {t.upload}
          </button>
          {busy && (
            <div className="muted" style={{ fontSize: 12 }}>
              {busy.startsWith(t.uploadFailed) ? busy : `${t.uploading} ${busy}`}
            </div>
          )}
          <div className="uploads">
            {show.media.map((m) => (
              <div key={m.id} className="media">
                <button
                  className="item"
                  onClick={() => load({ type: 'media', id: m.id })}
                  title={m.name}
                >
                  <span className="mono muted" style={{ fontSize: 10, marginRight: 6 }}>
                    {m.type === 'video' ? 'MP4' : 'IMG'}
                  </span>
                  {m.name}
                </button>
                <ConfirmButton
                  className="btn small"
                  ask="?"
                  onConfirm={() => send({ c: 'mediaDelete', id: m.id })}
                >
                  ×
                </ConfirmButton>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="hr" />
      <div>
        <h2 className="lbl">{t.layers}</h2>
        <div className="muted" style={{ fontSize: 11, margin: '2px 0 8px' }}>
          {t.layersHint}
        </div>
        <div className="layers">
          {Array.from({ length: LAYERS }, (_, k) => LAYERS - 1 - k).map((i) => {
            const l = scene.layers[i]!;
            const set = (p: Partial<Layer>) =>
              send({ c: 'layer', scene: scene.id, i, layer: { ...l, ...p } });
            return (
              <div key={i} className={`lay${i === layerIndex ? ' sel' : ''}`}>
                <div className="top">
                  <button
                    className="num"
                    onClick={() => setLayerIndex(i)}
                    aria-pressed={i === layerIndex}
                    aria-label={`${t.layer} ${i + 1}`}
                  >
                    {i + 1}
                  </button>
                  <span className="what">{sourceName(l.source, show, lang, t)}</span>
                  <button
                    className={`btn small${l.on ? ' on' : ''}`}
                    aria-pressed={l.on}
                    onClick={() => set({ on: !l.on })}
                  >
                    {l.on ? t.on : t.off}
                  </button>
                </div>
                <div className="line">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={l.opacity}
                    aria-label={`${t.layer} ${i + 1} · ${t.opacity}`}
                    onChange={(e) => set({ opacity: Number(e.target.value) })}
                  />
                  <span className="v">{l.opacity}</span>
                  <select
                    className="mini-select"
                    value={l.blend}
                    aria-label={`${t.layer} ${i + 1} · ${t.blendLabel}`}
                    onChange={(e) => set({ blend: e.target.value as Layer['blend'] })}
                  >
                    {BLENDS.map((b) => (
                      <option key={b} value={b}>
                        {t.blend[b]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {tune && (
        <div className="stack">
          <div className="line">
            <span style={{ width: 70 }}>{t.speed}</span>
            <input
              type="range"
              min={0}
              max={3}
              step={0.05}
              value={tune.speed ?? 1}
              onChange={(e) => setTune({ speed: Number(e.target.value) })}
            />
            <span className="v">{(tune.speed ?? 1).toFixed(1)}</span>
          </div>
          <div className="line">
            <span style={{ width: 70 }}>{t.size}</span>
            <input
              type="range"
              min={0.3}
              max={3}
              step={0.05}
              value={tune.size ?? 1}
              onChange={(e) => setTune({ size: Number(e.target.value) })}
            />
            <span className="v">{(tune.size ?? 1).toFixed(1)}</span>
          </div>
          <div className="field">
            {t.colours}
            <div className="swatches">
              {[0, 1, 2, 3].map((n) => (
                <input
                  key={n}
                  type="color"
                  aria-label={`${t.colours} ${n + 1}`}
                  value={tune.colors?.[n] ?? ['#0b3bb5', '#1f8bff', '#9ff0ff', '#020818'][n]}
                  onChange={(e) => {
                    const c = [...(tune.colors ?? ['#0b3bb5', '#1f8bff', '#9ff0ff', '#020818'])];
                    c[n] = e.target.value;
                    setTune({ colors: c.slice(0, 4) });
                  }}
                />
              ))}
              {tune.colors?.length ? (
                <button className="btn small" onClick={() => setTune({ colors: undefined })}>
                  {t.ownColours}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
