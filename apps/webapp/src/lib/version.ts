import { useEffect, useState } from 'react';

/** This build, as vite.config.ts stamped it. */
export const BUILD = __BUILD__;

/** «1.1.0 · 16.12.2026 13:45 · abc1234» in the phone's own time. */
export function buildLabel(locale: string): string {
  const when = new Date(BUILD.built);
  const at = Number.isNaN(when.getTime())
    ? ''
    : when.toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
  return [BUILD.version, at, BUILD.commit].filter(Boolean).join(' · ');
}

/**
 * The newer build on the server, when there is one: /version.json is written with each
 * build and read past every cache, so a phone or computer still running an old copy can
 * say so (Telegram Desktop keeps the app open for a long time).
 */
export function useNewerBuild(): { version: string; built: string } | null {
  const [newer, setNewer] = useState<{ version: string; built: string } | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<typeof BUILD>) : null))
      .then((v) => {
        if (live && v && v.built && v.built !== BUILD.built && v.built > BUILD.built) setNewer(v);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return newer;
}
