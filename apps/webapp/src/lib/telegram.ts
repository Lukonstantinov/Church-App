/** Thin wrapper around the official Telegram WebApp bridge (window.Telegram.WebApp). */
import type { WebApp } from 'telegram-web-app';

export function webApp(): WebApp | undefined {
  return typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;
}

/**
 * Raw signed initData to send to the API. Outside Telegram it is empty, except in
 * `vite dev` where VITE_DEV_INIT_DATA can hold a locally signed value.
 */
export function initDataRaw(): string {
  const fromTelegram = webApp()?.initData;
  if (fromTelegram) return fromTelegram;
  if (import.meta.env.DEV) return import.meta.env.VITE_DEV_INIT_DATA ?? '';
  return '';
}

export function isInsideTelegram(): boolean {
  return initDataRaw() !== '';
}

/** The language of the person's Telegram ("ru", "en"…), before the app knows theirs. */
export function telegramLanguage(): string {
  return webApp()?.initDataUnsafe?.user?.language_code ?? navigator.language.slice(0, 2);
}

/** Parameter from t.me/<bot>?startapp=<param>, e.g. "roll_12". */
export function startParam(): string | null {
  return webApp()?.initDataUnsafe?.start_param ?? null;
}

function applyColorScheme() {
  const scheme = webApp()?.colorScheme;
  if (scheme) document.documentElement.dataset.theme = scheme;
}

export function initTelegram(): void {
  const tg = webApp();
  if (!tg?.initData) {
    // Plain browser (development): follow the OS theme.
    const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }
  if (!tg) return;
  tg.ready();
  tg.expand();
  // Dragging down inside the app (moving a poster layer, scrolling up) must not swipe the
  // whole app shut: it closes only with its own close button.
  try {
    if (tg.isVersionAtLeast?.('7.7')) tg.disableVerticalSwipes();
  } catch {
    // Older clients: nothing to switch off.
  }
  applyColorScheme();
  tg.onEvent?.('themeChanged', applyColorScheme);
  markFullscreen();
  try {
    tg.onEvent?.('fullscreenChanged', markFullscreen);
  } catch {
    // Older clients have no full screen.
  }
  try {
    tg.setHeaderColor('secondary_bg_color');
    tg.setBackgroundColor('secondary_bg_color');
  } catch {
    // Older clients don't support these; harmless.
  }
}

// ---------- Full screen ----------

/** Telegram 8.0+ (phones and the desktop app) can show the app on the whole screen. */
export function canFullscreen(): boolean {
  const tg = webApp();
  try {
    return !!tg?.requestFullscreen && !!tg.isVersionAtLeast?.('8.0');
  } catch {
    return false;
  }
}

/** Full screen on or off; `html[data-fullscreen]` lets the CSS keep clear of Telegram's buttons. */
export function setFullscreen(on: boolean): void {
  const tg = webApp();
  try {
    if (on) tg?.requestFullscreen();
    else tg?.exitFullscreen();
  } catch {
    // An older client or a refusal: the app simply stays as it is.
  }
}

function markFullscreen() {
  const html = document.documentElement;
  if (webApp()?.isFullscreen) html.dataset.fullscreen = 'true';
  else delete html.dataset.fullscreen;
}

export const haptic = {
  success: () => webApp()?.HapticFeedback?.notificationOccurred('success'),
  error: () => webApp()?.HapticFeedback?.notificationOccurred('error'),
  tap: () => webApp()?.HapticFeedback?.selectionChanged(),
};

/** Native confirm dialog inside Telegram; window.confirm elsewhere. */
export function confirmDialog(message: string): Promise<boolean> {
  const tg = webApp();
  if (tg?.showConfirm) {
    return new Promise((resolve) => {
      try {
        tg.showConfirm(message, (ok) => resolve(ok));
      } catch {
        resolve(window.confirm(message));
      }
    });
  }
  return Promise.resolve(window.confirm(message));
}

/** Opens Telegram's "share to chat" sheet for a link. */
export function shareLink(url: string, text: string): void {
  const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  const tg = webApp();
  if (tg?.openTelegramLink) tg.openTelegramLink(share);
  else window.open(share, '_blank');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Opens WhatsApp with the text prefilled; the user picks the chat (free, no API). */
export function shareToWhatsApp(text: string): void {
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  const tg = webApp();
  if (tg?.openLink) tg.openLink(url);
  else window.open(url, '_blank');
}

/** Opens Telegram's "forward to chat" picker with the text. */
export function shareToTelegram(text: string): void {
  const url = `https://t.me/share/url?url=${encodeURIComponent(text)}`;
  const tg = webApp();
  if (tg?.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, '_blank');
}

/** Opens a t.me link inside Telegram (chat, channel, invite). */
export function openTelegramLink(url: string): void {
  const tg = webApp();
  if (tg?.openTelegramLink && /^https:\/\/(t\.me|telegram\.me)\//.test(url))
    tg.openTelegramLink(url);
  else if (tg?.openLink) tg.openLink(url);
  else window.open(url, '_blank');
}

/**
 * While something unsaved is open (a poster being designed), Telegram asks before the app
 * is closed. Returns how to stop asking.
 */
export function askBeforeClosing(): () => void {
  const tg = webApp();
  try {
    tg?.enableClosingConfirmation();
  } catch {
    return () => undefined;
  }
  return () => {
    try {
      tg?.disableClosingConfirmation();
    } catch {
      // Gone already.
    }
  };
}

/** Telegram on a computer (or its web version): files saved there are checked first. */
export function onComputer(): boolean {
  const p = webApp()?.platform;
  return !p || p === 'tdesktop' || p === 'macos' || p === 'weba' || p === 'webk' || p === 'unknown';
}

/**
 * Saves a file on the person's own phone or computer: Telegram's save dialog (Bot API 8.0+)
 * for a link the worker keeps for a day; an older Telegram opens the link instead. Resolves
 * false when the person turned the dialog down.
 */
export function downloadToDevice(url: string, name: string): Promise<boolean> {
  const tg = webApp();
  if (tg?.downloadFile && tg.isVersionAtLeast?.('8.0'))
    return new Promise((done) => tg.downloadFile({ url, file_name: name }, (ok) => done(ok)));
  if (tg?.openLink) tg.openLink(url);
  else window.open(url, '_blank');
  return Promise.resolve(true);
}
