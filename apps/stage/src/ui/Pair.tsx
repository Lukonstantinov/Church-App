import { useEffect, useState } from 'react';
import { stageText, STAGE_LANGS, type StageLang } from '../common/i18n';
import { keepDeviceKey } from './connection';

/**
 * A tablet or phone asks for access: it shows a 6-digit code, the operator approves it at
 * the PC, and this page receives the device's own key and opens the console.
 */
export function Pair() {
  const [lang, setLang] = useState<StageLang>(
    () => (localStorage.getItem('stage_lang') as StageLang) || 'ru',
  );
  const t = stageText(STAGE_LANGS.includes(lang) ? lang : 'ru');
  const [name, setName] = useState('');
  const [req, setReq] = useState<{ id: string; code: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!req) return;
    const timer = window.setInterval(async () => {
      try {
        const r = (await (await fetch(`/api/pair/${req.id}`)).json()) as {
          status: string;
          key?: string;
          role?: string;
        };
        if (r.status === 'approved' && r.key) {
          keepDeviceKey(r.key);
          location.replace(r.role === 'output' ? '/output' : '/console');
        } else if (r.status === 'denied' || r.status === 'expired') {
          setReq(null);
          setMsg(r.status === 'denied' ? t.pairDenied : t.pairExpired);
        }
      } catch {
        // the PC is restarting or the Wi-Fi dropped: keep asking
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [req, t.pairDenied, t.pairExpired]);

  const ask = async () => {
    setMsg(null);
    const res = await fetch('/api/pair', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: name.trim() }),
    });
    if (res.status === 429) return setMsg(t.pairBusy);
    if (!res.ok) return setMsg(t.pairExpired);
    setReq((await res.json()) as { id: string; code: string });
  };

  return (
    <div className="pair">
      <div className="panel card">
        <div className="seg" role="group" aria-label={t.language} style={{ alignSelf: 'flex-end' }}>
          {STAGE_LANGS.map((l) => (
            <button
              key={l}
              aria-pressed={lang === l}
              onClick={() => {
                localStorage.setItem('stage_lang', l);
                setLang(l);
              }}
            >
              {l.toUpperCase()}
            </button>
          ))}
        </div>
        <h1 className="lbl" style={{ margin: 0, fontSize: 20 }}>
          {t.pairTitle}
        </h1>
        {req ? (
          <>
            <div>{t.pairShow}</div>
            <div className="code">{req.code}</div>
            <div className="muted" style={{ textAlign: 'center' }}>
              <span
                className="dot warn pulse"
                style={{ display: 'inline-block', marginRight: 6 }}
              />
              …
            </div>
          </>
        ) : (
          <>
            <label className="field">
              {t.pairName}
              <input
                value={name}
                maxLength={60}
                placeholder={t.pairNamePlaceholder}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button className="btn go" disabled={!name.trim()} onClick={() => void ask()}>
              {t.pairAsk}
            </button>
          </>
        )}
        {msg && <div className="banner">{msg}</div>}
      </div>
    </div>
  );
}
