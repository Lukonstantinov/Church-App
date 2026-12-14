import {
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeSync,
} from 'node:fs';
import { join } from 'node:path';
import { defaultLive, defaultShow, restValues } from '../common/reducer';
import { liveSchema, showSchema, type Live, type Show } from '../common/show';

/**
 * The show and the live state on disk. A power cut must never lose the show:
 * every save goes to a temporary file first, is flushed to the disk, then renamed over the
 * old one (a rename is all-or-nothing); the show also keeps 10 rotating backups, and a file
 * that fails its check on load is replaced by the newest good backup.
 */

const KEEP_BACKUPS = 10;
const BACKUP_EVERY_MS = 5 * 60_000;

export function writeAtomic(file: string, text: string) {
  const tmp = `${file}.tmp`;
  const fd = openSync(tmp, 'w');
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, file);
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8')) as unknown;
}

export class Store {
  readonly dir: string;
  readonly mediaDir: string;
  private backupsDir: string;
  private lastBackup = 0;
  private liveTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingLive: Live | null = null;

  constructor(
    dir: string,
    private log: (msg: string) => void = () => undefined,
  ) {
    this.dir = dir;
    this.mediaDir = join(dir, 'media');
    this.backupsDir = join(dir, 'backups');
    for (const d of [dir, this.mediaDir, this.backupsDir]) mkdirSync(d, { recursive: true });
  }

  private get showFile() {
    return join(this.dir, 'show.json');
  }
  private get liveFile() {
    return join(this.dir, 'live.json');
  }

  /** The newest backups first. */
  backups(): string[] {
    return readdirSync(this.backupsDir)
      .filter((f) => /^show-\d+\.json$/.test(f))
      .sort()
      .reverse();
  }

  load(): { show: Show; live: Live } {
    let show: Show | null = null;
    const candidates = [this.showFile, ...this.backups().map((f) => join(this.backupsDir, f))];
    for (const file of candidates) {
      if (!existsSync(file)) continue;
      try {
        show = showSchema.parse(readJson(file));
        if (file !== this.showFile) this.log(`show.json was damaged: loaded the backup ${file}`);
        break;
      } catch (e) {
        this.log(`could not read ${file}: ${(e as Error).message.slice(0, 200)}`);
      }
    }
    if (!show) {
      show = defaultShow();
      this.log('no saved show: starting from the default show');
    }
    let live = defaultLive(show);
    try {
      if (existsSync(this.liveFile)) {
        const saved = liveSchema.parse(readJson(this.liveFile));
        const ids = new Set(show.scenes.map((s) => s.id));
        if (ids.has(saved.program) && ids.has(saved.next))
          // Back to the same picture; a fade half-way at the power cut is simply finished.
          live = { ...saved, fade: null, values: { ...restValues(show.faders), ...saved.values } };
      }
    } catch (e) {
      this.log(`live.json not used: ${(e as Error).message.slice(0, 200)}`);
    }
    this.saveShow(show, true);
    return { show, live };
  }

  private pendingShow: Show | null = null;
  private showTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Sliders change the show many times a second: the writes are grouped (one per 250 ms).
   * `now` writes at once (and so does `flush`, on the way out).
   */
  saveShow(show: Show, now = false) {
    this.pendingShow = show;
    if (now) return this.flushShow(true);
    if (!this.showTimer) this.showTimer = setTimeout(() => this.flushShow(), 250);
  }

  flushShow(forceBackup = false) {
    if (this.showTimer) clearTimeout(this.showTimer);
    this.showTimer = null;
    const show = this.pendingShow;
    this.pendingShow = null;
    if (!show) return;
    try {
      this.writeShow(show, forceBackup);
    } catch (e) {
      this.log(`show save failed: ${(e as Error).message}`);
    }
  }

  flush() {
    this.flushShow();
    this.flushLive();
  }

  private writeShow(show: Show, force: boolean) {
    const text = JSON.stringify(show, null, 1);
    writeAtomic(this.showFile, text);
    const now = Date.now();
    if (force || now - this.lastBackup > BACKUP_EVERY_MS) {
      this.lastBackup = now;
      copyFileSync(this.showFile, join(this.backupsDir, `show-${now}.json`));
      for (const old of this.backups().slice(KEEP_BACKUPS))
        rmSync(join(this.backupsDir, old), { force: true });
    }
  }

  /** The live state changes many times a second (faders): written at most once a second. */
  saveLive(live: Live) {
    this.pendingLive = live;
    if (this.liveTimer) return;
    this.liveTimer = setTimeout(() => this.flushLive(), 1000);
  }

  flushLive() {
    if (this.liveTimer) clearTimeout(this.liveTimer);
    this.liveTimer = null;
    const l = this.pendingLive;
    this.pendingLive = null;
    if (!l) return;
    try {
      writeAtomic(this.liveFile, JSON.stringify(l));
    } catch (e) {
      this.log(`live save failed: ${(e as Error).message}`);
    }
  }
}
