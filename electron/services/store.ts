import { app } from 'electron';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_HARD_FILTER } from '../../shared/hardFilter';
import type {
  AppSettings,
  HardFilterConfig,
  OfflineVideoItem,
  QueueItem,
  WatchHistoryEntry,
} from '../../shared/types';
import { hashPinInWorker, verifyPinInWorker } from '../workers/workerClient';

interface PinRecord {
  salt: string;
  hash: string;
}

interface PersistedState {
  settings: AppSettings;
  hardFilter: HardFilterConfig;
  offlineLibrary: OfflineVideoItem[];
  watchHistory: WatchHistoryEntry[];
  queue: QueueItem[];
  pin?: PinRecord | null;
}

const APP_FOLDER_NAME = 'R34V Player';
const LINUX_FOLDER_NAME = 'r34v-player';

export function getStandardAppDirs(): {
  configDir: string;
  downloadsDir: string;
  cacheDir: string;
} {
  const configDir = app.getPath('userData');

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const localRoot = path.join(localAppData, APP_FOLDER_NAME);
    return {
      configDir,
      downloadsDir: path.join(localRoot, 'Downloads'),
      cacheDir: path.join(localRoot, 'Cache'),
    };
  }

  if (process.platform === 'darwin') {
    const cachesRoot = path.join(os.homedir(), 'Library', 'Caches', APP_FOLDER_NAME);
    const appSupportRoot = path.join(os.homedir(), 'Library', 'Application Support', APP_FOLDER_NAME);
    return {
      configDir,
      downloadsDir: path.join(appSupportRoot, 'Videos'),
      cacheDir: path.join(cachesRoot, 'Cache'),
    };
  }

  const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  const xdgCache = process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache');
  return {
    configDir,
    downloadsDir: path.join(xdgData, LINUX_FOLDER_NAME, 'Videos'),
    cacheDir: path.join(xdgCache, LINUX_FOLDER_NAME, 'Cache'),
  };
}

function createDefaultState(defaultDownloadsDir: string): PersistedState {
  return {
    settings: {
      downloadsDir: defaultDownloadsDir,
      preferredQuality: '1080p',
      autoplayNext: true,
      defaultLoop: false,
      defaultVolume: 0.85,
      defaultSpeed: 1,
      adBlockEnabled: true,
      sfwBlurThumbnails: false,
      accentPreset: 'sky',
      privacyPinEnabled: false,
      maxConcurrentDownloads: 2,
      bossKeyEnabled: true,
      ffmpegEnabled: true,
    },
    hardFilter: { ...DEFAULT_HARD_FILTER },
    offlineLibrary: [],
    watchHistory: [],
    queue: [],
    pin: null,
  };
}

export class LocalStore {
  private filePath: string;
  private defaults: PersistedState;
  private state: PersistedState;
  private writeTimer: NodeJS.Timeout | null = null;
  private readyPromise: Promise<void> | null = null;

  constructor(configDir: string, defaultDownloadsDir: string) {
    this.filePath = path.join(configDir, 'r34v-state.json');
    this.defaults = createDefaultState(defaultDownloadsDir);
    // Initialize purely in-memory; disk load is kicked off after window creation
    this.state = createDefaultState(defaultDownloadsDir);
  }

  startHydration(): Promise<void> {
    if (!this.readyPromise) {
      this.readyPromise = this.loadAsync();
    }
    return this.readyPromise;
  }

  waitForReady(): Promise<void> {
    return this.startHydration();
  }

  private async loadAsync(): Promise<void> {
    try {
      const text = await fsp.readFile(this.filePath, 'utf8');
      const raw = JSON.parse(text) as Partial<PersistedState>;
      this.state = {
        settings: { ...this.defaults.settings, ...(raw.settings || {}) },
        hardFilter: { ...this.defaults.hardFilter, ...(raw.hardFilter || {}) },
        offlineLibrary: Array.isArray(raw.offlineLibrary) ? raw.offlineLibrary : [],
        watchHistory: Array.isArray(raw.watchHistory) ? raw.watchHistory : [],
        queue: Array.isArray(raw.queue) ? raw.queue : [],
        pin: raw.pin || null,
      };
    } catch {
      // First run or missing state file: keep in-memory defaults
    }
  }

  private scheduleSave(): void {
    if (this.writeTimer) clearTimeout(this.writeTimer);
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      void this.flush();
    }, 150);
  }

  async flush(): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(this.filePath, JSON.stringify(this.state, null, 2), 'utf8');
  }

  getSettings(): AppSettings {
    return { ...this.state.settings, privacyPinEnabled: Boolean(this.state.pin) };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.state.settings = {
      ...this.state.settings,
      ...patch,
      privacyPinEnabled: Boolean(this.state.pin),
    };
    this.scheduleSave();
    return this.getSettings();
  }

  getHardFilter(): HardFilterConfig {
    return { ...this.state.hardFilter };
  }

  setHardFilter(config: HardFilterConfig): HardFilterConfig {
    this.state.hardFilter = { ...config };
    this.scheduleSave();
    return this.getHardFilter();
  }

  getOfflineLibrary(): OfflineVideoItem[] {
    return [...this.state.offlineLibrary];
  }

  upsertOfflineVideo(item: OfflineVideoItem): OfflineVideoItem[] {
    const filtered = this.state.offlineLibrary.filter((v) => v.videoId !== item.videoId);
    this.state.offlineLibrary = [item, ...filtered];
    this.scheduleSave();
    return this.getOfflineLibrary();
  }

  removeOfflineVideo(videoId: number): OfflineVideoItem[] {
    this.state.offlineLibrary = this.state.offlineLibrary.filter((v) => v.videoId !== videoId);
    this.scheduleSave();
    return this.getOfflineLibrary();
  }

  getWatchHistory(): WatchHistoryEntry[] {
    return [...this.state.watchHistory];
  }

  upsertWatchHistory(entry: WatchHistoryEntry): WatchHistoryEntry[] {
    const filtered = this.state.watchHistory.filter((h) => h.videoId !== entry.videoId);
    this.state.watchHistory = [entry, ...filtered].slice(0, 250);
    this.scheduleSave();
    return this.getWatchHistory();
  }

  clearWatchHistory(): void {
    this.state.watchHistory = [];
    this.scheduleSave();
  }

  getQueue(): QueueItem[] {
    return [...this.state.queue];
  }

  setQueue(items: QueueItem[]): QueueItem[] {
    this.state.queue = [...items];
    this.scheduleSave();
    return this.getQueue();
  }

  async setPrivacyPin(pin: string | null): Promise<{ enabled: boolean }> {
    if (!pin || !pin.trim()) {
      this.state.pin = null;
      this.state.settings.privacyPinEnabled = false;
    } else {
      this.state.pin = await hashPinInWorker(pin.trim());
      this.state.settings.privacyPinEnabled = true;
    }
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    await this.flush();
    return { enabled: this.state.settings.privacyPinEnabled };
  }

  async verifyPrivacyPin(pin: string): Promise<boolean> {
    if (!this.state.pin) return true;
    return verifyPinInWorker(pin.trim(), this.state.pin.salt, this.state.pin.hash);
  }
}
