import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  powerSaveBlocker,
  screen,
  session,
  shell,
  type Display,
} from 'electron';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Core } from '../core/server';
import { writeAtomic } from '../core/store';

/**
 * The desktop app: starts the core, opens the console (this PC = operator) and the wall
 * (full screen on the LED output), and keeps the wall alive through a Sunday:
 * - starts with Windows, one copy only, the display never sleeps;
 * - the wall is reloaded when its renderer crashes, hangs, or stops drawing (heartbeat);
 * - closing the console asks first (the wall would go black).
 */

if (!app.requestSingleInstanceLock()) app.exit(0);

// Videos start without a click; the wall keeps full speed even when not focused; older
// graphics drivers are still used rather than falling back to slow software drawing.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

let core: Core;
let consoleWin: BrowserWindow | null = null;
let outputWin: BrowserWindow | null = null;
let outputLoadedAt = 0;
let quitting = false;

const prefsFile = () => join(app.getPath('userData'), 'window.json');
interface Prefs {
  /** The display the wall goes on (null = the first one that isn't the main screen). */
  outputDisplay: number | null;
}
function prefs(): Prefs {
  try {
    if (existsSync(prefsFile()))
      return {
        outputDisplay: null,
        ...(JSON.parse(readFileSync(prefsFile(), 'utf8')) as Partial<Prefs>),
      };
  } catch {
    // damaged: defaults
  }
  return { outputDisplay: null };
}
function savePrefs(p: Prefs) {
  writeAtomic(prefsFile(), JSON.stringify(p));
}

function outputDisplay(): Display | null {
  const all = screen.getAllDisplays();
  const chosen = prefs().outputDisplay;
  const byId = all.find((d) => d.id === chosen);
  if (byId) return byId;
  const primary = screen.getPrimaryDisplay();
  return all.find((d) => d.id !== primary.id) ?? null;
}

function base() {
  return `http://127.0.0.1:${core.port}`;
}

function openConsole() {
  if (consoleWin) {
    if (consoleWin.isMinimized()) consoleWin.restore();
    consoleWin.focus();
    return;
  }
  consoleWin = new BrowserWindow({
    width: 1600,
    height: 1000,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0e1013',
    title: 'Stage',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  void consoleWin.loadURL(`${base()}/console#key=${core.auth.localKey}`);
  consoleWin.webContents.on('render-process-gone', () =>
    setTimeout(() => consoleWin?.reload(), 500),
  );
  consoleWin.on('close', (e) => {
    if (quitting) return;
    const answer = dialog.showMessageBoxSync(consoleWin!, {
      type: 'warning',
      buttons: ['Остаться / Stay', 'Выйти / Quit'],
      defaultId: 0,
      cancelId: 0,
      message: 'Закрыть Stage? Фон на экране погаснет.\nQuit Stage? The wall will go black.',
    });
    if (answer === 0) e.preventDefault();
    else {
      quitting = true;
      app.quit();
    }
  });
  consoleWin.on('closed', () => (consoleWin = null));
}

function placeOutput() {
  const d = outputDisplay();
  if (!outputWin) return;
  if (d) {
    outputWin.setFullScreen(false);
    outputWin.setBounds(d.bounds);
    outputWin.setFullScreen(true);
  } else {
    // One screen only: the wall opens as a normal window (rehearsal on a laptop).
    outputWin.setFullScreen(false);
    outputWin.setBounds({ x: 40, y: 40, width: 1000, height: 320 });
  }
}

function openOutput() {
  outputWin = new BrowserWindow({
    show: false,
    frame: false,
    backgroundColor: '#000000',
    title: 'Stage · Wall',
    skipTaskbar: false,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  outputWin.setMenu(null);
  void outputWin.loadURL(`${base()}/output`);
  outputLoadedAt = Date.now();
  outputWin.once('ready-to-show', () => {
    placeOutput();
    outputWin?.showInactive();
  });
  const wc = outputWin.webContents;
  wc.on('render-process-gone', (_e, d) => {
    core.log(`wall renderer gone (${d.reason}): reloading`);
    reloadOutput();
  });
  let hang: ReturnType<typeof setTimeout> | null = null;
  wc.on('unresponsive', () => {
    hang = setTimeout(() => {
      core.log('wall unresponsive for 3 s: restarting it');
      wc.forcefullyCrashRenderer();
      reloadOutput();
    }, 3000);
  });
  wc.on('responsive', () => hang && clearTimeout(hang));
  outputWin.on('closed', () => {
    outputWin = null;
    if (!quitting) setTimeout(openOutput, 500);
  });
}

function reloadOutput() {
  if (!outputWin) return;
  core.output = { ...core.output, reloads: core.output.reloads + 1 };
  outputLoadedAt = Date.now();
  setTimeout(() => outputWin?.reload(), 300);
}

/** The wall must report frames: none for 6 s (a frozen driver, a stuck page) → reload. */
function watchdog() {
  setInterval(() => {
    if (!outputWin || Date.now() - outputLoadedAt < 15_000) return;
    const last = core.output.lastBeat ?? 0;
    if (Date.now() - last > 6000) {
      core.log('wall stopped drawing: reloading it');
      reloadOutput();
    }
  }, 2000);
}

function menu() {
  const displays = screen.getAllDisplays();
  const chosen = outputDisplay()?.id ?? null;
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'Stage',
        submenu: [
          { label: 'Пульт / Console', click: openConsole },
          {
            label: 'Экран для фона / Wall display',
            submenu: displays.map((d, i) => ({
              label: `${i + 1}: ${d.size.width}×${d.size.height}${d.id === screen.getPrimaryDisplay().id ? ' (main)' : ''}`,
              type: 'radio' as const,
              checked: d.id === chosen,
              click: () => {
                savePrefs({ ...prefs(), outputDisplay: d.id });
                placeOutput();
                menu();
              },
            })),
          },
          { label: 'Перезапустить экран / Reload wall', click: reloadOutput },
          { label: 'Папка данных / Data folder', click: () => void shell.openPath(core.store.dir) },
          { type: 'separator' },
          { label: 'Выйти / Quit', click: () => consoleWin?.close() },
        ],
      },
      {
        label: 'View',
        submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { role: 'togglefullscreen' }],
      },
    ]),
  );
}

async function start() {
  core = new Core({
    dataDir: join(app.getPath('userData'), 'data'),
    uiDir: join(__dirname, '..', 'ui'),
    version: app.getVersion(),
  });
  try {
    await core.start();
  } catch (e) {
    dialog.showErrorBox(
      'Stage',
      `Не удалось запустить / Could not start: ${(e as Error).message}\n(Port 7340 busy? Is Stage already running?)`,
    );
    app.exit(1);
    return;
  }
  process.on('uncaughtException', (e) => core.log(`uncaught: ${e.stack ?? e.message}`));
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true });
  powerSaveBlocker.start('prevent-display-sleep');
  // MIDI fader boxes (and nothing else the pages might ask for).
  session.defaultSession.setPermissionRequestHandler((_wc, perm, ok) => ok(perm === 'midi'));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => perm === 'midi');
  openOutput();
  openConsole();
  menu();
  watchdog();
  screen.on('display-added', () => (placeOutput(), menu()));
  screen.on('display-removed', () => (placeOutput(), menu()));
}

app.on('second-instance', () => openConsole());
app.on('window-all-closed', () => {
  // The console was closed on purpose (asked first); the wall alone never quits the app.
  if (quitting) app.quit();
});
app.on('before-quit', () => {
  quitting = true;
});
app.on('will-quit', (e) => {
  if (!core) return;
  e.preventDefault();
  void core.stop().finally(() => app.exit(0));
});
void app.whenReady().then(start);
