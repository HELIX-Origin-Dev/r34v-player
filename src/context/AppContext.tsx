import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_HARD_FILTER } from '@shared/hardFilter';
import type {
  AccountTab,
  AdBlockStats,
  AppSettings,
  AuthState,
  CatalogFeed,
  DownloadTask,
  HardFilterConfig,
  OfflineVideoItem,
  QueueItem,
  R34VAPI,
  ToolDownloadProgress,
  VideoCard,
  WatchHistoryEntry,
} from '@shared/types';

export type AppPage =
  | 'dashboard'
  | 'discover'
  | 'catalog'
  | 'video'
  | 'taxonomies'
  | 'account'
  | 'library'
  | 'downloads'
  | 'hard-filter'
  | 'settings';

export interface AppRoute {
  /** Internal stable identity of this history entry (assigned by navigate()). */
  __uid?: number;
  page: AppPage;
  feed?: CatalogFeed;
  searchQuery?: string;
  tagIds?: string[];
  categoryIds?: string[];
  modelIds?: string[];
  taxonomyKind?: 'tags' | 'categories' | 'models';
  taxonomySlug?: string;
  filterLabel?: string;
  videoId?: number;
  videoUrl?: string;
  offlineVideo?: OfflineVideoItem;
  accountTab?: AccountTab;
  playlistId?: number;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  api: R34VAPI;
  route: AppRoute;
  canGoBack: boolean;
  navigate: (next: AppRoute) => void;
  goBack: () => void;
  /** Per-history-entry UI state (pagination, sort, scroll) restored on Back. */
  getViewState: (uid?: number) => Record<string, unknown>;
  setViewState: (patch: Record<string, unknown>, uid?: number) => void;
  openVideo: (card: Pick<VideoCard, 'id' | 'url'>) => void;
  openOfflineVideo: (item: OfflineVideoItem) => void;

  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;

  hardFilter: HardFilterConfig;
  updateHardFilter: (next: HardFilterConfig) => Promise<void>;

  auth: AuthState;
  refreshAuth: () => Promise<AuthState>;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;

  downloads: DownloadTask[];
  offlineLibrary: OfflineVideoItem[];
  watchHistory: WatchHistoryEntry[];
  upsertWatchHistory: (entry: WatchHistoryEntry) => Promise<void>;
  clearWatchHistory: () => Promise<void>;

  queue: QueueItem[];
  queueDrawerOpen: boolean;
  setQueueDrawerOpen: (open: boolean) => void;
  addToQueue: (item: QueueItem) => Promise<void>;
  removeFromQueue: (videoId: number) => Promise<void>;
  moveQueueItem: (index: number, delta: -1 | 1) => Promise<void>;
  clearQueue: () => Promise<void>;
  playNextInQueue: (currentVideoId: number) => QueueItem | null;

  adblockStats: AdBlockStats;

  locked: boolean;
  unlockApp: (pin: string) => Promise<boolean>;
  lockApp: () => void;
  bossKeyActive: boolean;
  setBossKeyActive: (active: boolean) => void;
  theaterMode: boolean;
  setTheaterMode: React.Dispatch<React.SetStateAction<boolean>>;

  toasts: ToastItem[];
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void;

  toolProgress: ToolDownloadProgress | null;
}

const DEFAULT_SETTINGS: AppSettings = {
  downloadsDir: '',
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
};

const DEFAULT_AUTH: AuthState = {
  isAuthenticated: false,
  user: null,
  accountFilters: { loggedIn: false, tags: [], categories: [], models: [], uploaders: [] },
  verificationRequired: false,
};

const DEFAULT_ADBLOCK: AdBlockStats = {
  enabled: true,
  engineReady: false,
  blockedRequests: 0,
  blockedPopups: 0,
  blockedNavigations: 0,
  recentBlocked: [],
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const api = window.r34v!;
  const uidRef = React.useRef(1);
  const viewStateRef = React.useRef(new Map<number, Record<string, unknown>>());
  const [historyStack, setHistoryStack] = useState<AppRoute[]>([{ page: 'dashboard', __uid: 1 }]);
  const route = historyStack[historyStack.length - 1];

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [hardFilter, setHardFilter] = useState<HardFilterConfig>(DEFAULT_HARD_FILTER);
  const [auth, setAuth] = useState<AuthState>(DEFAULT_AUTH);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [downloads, setDownloads] = useState<DownloadTask[]>([]);
  const [offlineLibrary, setOfflineLibrary] = useState<OfflineVideoItem[]>([]);
  const [watchHistory, setWatchHistory] = useState<WatchHistoryEntry[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [queueDrawerOpen, setQueueDrawerOpen] = useState(false);
  const [adblockStats, setAdblockStats] = useState<AdBlockStats>(DEFAULT_ADBLOCK);
  const [locked, setLocked] = useState(false);
  const [bossKeyActive, setBossKeyActive] = useState(false);
  const [theaterMode, setTheaterMode] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [toolProgress, setToolProgress] = useState<ToolDownloadProgress | null>(null);

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', settings.accentPreset || 'sky');
  }, [settings.accentPreset]);

  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      api.getSettings(),
      api.getHardFilter(),
      api.getAuthState(),
      api.getDownloads(),
      api.getOfflineLibrary(),
      api.getWatchHistory(),
      api.getQueue(),
      api.getAdBlockStats(),
    ]).then(([s, hf, au, dl, lib, wh, q, ab]) => {
      if (!active) return;
      if (s.status === 'fulfilled') {
        setSettings(s.value);
        if (s.value.privacyPinEnabled) setLocked(true);
      }
      if (hf.status === 'fulfilled') setHardFilter(hf.value);
      if (au.status === 'fulfilled') setAuth(au.value);
      if (dl.status === 'fulfilled') setDownloads(dl.value);
      if (lib.status === 'fulfilled') setOfflineLibrary(lib.value);
      if (wh.status === 'fulfilled') setWatchHistory(wh.value);
      if (q.status === 'fulfilled') setQueue(q.value);
      if (ab.status === 'fulfilled') setAdblockStats(ab.value);
    });

    const unsub = api.subscribe({
      onDownloads: (t) => setDownloads(t),
      onOfflineLibrary: (items) => setOfflineLibrary(items),
      onAuthState: (state) => setAuth(state),
      onAdBlockStats: (stats) => setAdblockStats(stats),
      onBossKey: () => setBossKeyActive((prev) => !prev),
      onLock: () => setLocked(true),
      onToolDownloadProgress: (progress) => setToolProgress(progress),
    });

    return () => {
      active = false;
      unsub();
    };
  }, [api]);

  const navigate = useCallback((next: AppRoute) => {
    if (next.page !== 'video') setTheaterMode(false);
    const uid = ++uidRef.current;
    const entry: AppRoute = { ...next, __uid: uid };
    setHistoryStack((prev) => [...prev.slice(-24), entry]);
  }, []);

  const goBack = useCallback(() => {
    setHistoryStack((prev) => {
      if (prev.length <= 1) return prev;
      const poppedUid = prev[prev.length - 1]?.__uid;
      if (poppedUid !== undefined) viewStateRef.current.delete(poppedUid);
      const nextStack = prev.slice(0, -1);
      if (nextStack[nextStack.length - 1]?.page !== 'video') setTheaterMode(false);
      return nextStack;
    });
  }, []);

  const getViewState = useCallback(
    (uid?: number): Record<string, unknown> => {
      const targetUid = uid ?? route.__uid ?? 1;
      return viewStateRef.current.get(targetUid) ?? {};
    },
    [route.__uid]
  );

  const setViewState = useCallback(
    (patch: Record<string, unknown>, uid?: number) => {
      const targetUid = uid ?? route.__uid ?? 1;
      const current = viewStateRef.current.get(targetUid) ?? {};
      viewStateRef.current.set(targetUid, { ...current, ...patch });
    },
    [route.__uid]
  );

  const openVideo = useCallback(
    (card: Pick<VideoCard, 'id' | 'url'>) => {
      navigate({ page: 'video', videoId: card.id, videoUrl: card.url });
    },
    [navigate]
  );

  const openOfflineVideo = useCallback(
    (item: OfflineVideoItem) => {
      navigate({ page: 'video', videoId: item.videoId, offlineVideo: item });
    },
    [navigate]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const updated = await api.updateSettings(patch);
      setSettings(updated);
    },
    [api]
  );

  const updateHardFilter = useCallback(
    async (next: HardFilterConfig) => {
      const saved = await api.setHardFilter(next);
      setHardFilter(saved);
    },
    [api]
  );

  const refreshAuth = useCallback(async () => {
    const state = await api.refreshAuthState();
    setAuth(state);
    return state;
  }, [api]);

  const upsertWatchHistory = useCallback(
    async (entry: WatchHistoryEntry) => {
      const updated = await api.upsertWatchHistory(entry);
      setWatchHistory(updated);
    },
    [api]
  );

  const clearWatchHistory = useCallback(async () => {
    await api.clearWatchHistory();
    setWatchHistory([]);
  }, [api]);

  const addToQueue = useCallback(
    async (item: QueueItem) => {
      const next = [...queue.filter((q) => q.videoId !== item.videoId), item];
      const saved = await api.setQueue(next);
      setQueue(saved);
      notify(`Added "${item.title}" to Watch Queue`, 'success');
    },
    [api, queue, notify]
  );

  const removeFromQueue = useCallback(
    async (videoId: number) => {
      const next = queue.filter((q) => q.videoId !== videoId);
      const saved = await api.setQueue(next);
      setQueue(saved);
    },
    [api, queue]
  );

  const moveQueueItem = useCallback(
    async (index: number, delta: -1 | 1) => {
      const target = index + delta;
      if (target < 0 || target >= queue.length) return;
      const copy = [...queue];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      const saved = await api.setQueue(copy);
      setQueue(saved);
    },
    [api, queue]
  );

  const clearQueue = useCallback(async () => {
    const saved = await api.setQueue([]);
    setQueue(saved);
  }, [api]);

  const playNextInQueue = useCallback(
    (currentVideoId: number): QueueItem | null => {
      if (queue.length === 0) return null;
      const idx = queue.findIndex((q) => q.videoId === currentVideoId);
      if (idx >= 0 && idx + 1 < queue.length) {
        return queue[idx + 1];
      }
      if (idx === -1) return queue[0];
      return null;
    },
    [queue]
  );

  const unlockApp = useCallback(
    async (pin: string) => {
      const ok = await api.verifyPrivacyPin(pin);
      if (ok) setLocked(false);
      return ok;
    },
    [api]
  );

  const lockApp = useCallback(() => {
    if (settings.privacyPinEnabled) {
      setLocked(true);
    } else {
      setBossKeyActive(true);
    }
  }, [settings.privacyPinEnabled]);

  const value = useMemo<AppContextValue>(
    () => ({
      api,
      route,
      canGoBack: historyStack.length > 1,
      navigate,
      goBack,
      getViewState,
      setViewState,
      openVideo,
      openOfflineVideo,
      settings,
      updateSettings,
      hardFilter,
      updateHardFilter,
      auth,
      refreshAuth,
      authModalOpen,
      setAuthModalOpen,
      downloads,
      offlineLibrary,
      watchHistory,
      upsertWatchHistory,
      clearWatchHistory,
      queue,
      queueDrawerOpen,
      setQueueDrawerOpen,
      addToQueue,
      removeFromQueue,
      moveQueueItem,
      clearQueue,
      playNextInQueue,
      adblockStats,
      locked,
      unlockApp,
      lockApp,
      bossKeyActive,
      setBossKeyActive,
      theaterMode,
      setTheaterMode,
      toasts,
      notify,
      toolProgress,
    }),
    [
      api,
      route,
      historyStack.length,
      navigate,
      goBack,
      getViewState,
      setViewState,
      openVideo,
      openOfflineVideo,
      settings,
      updateSettings,
      hardFilter,
      updateHardFilter,
      auth,
      refreshAuth,
      authModalOpen,
      downloads,
      offlineLibrary,
      watchHistory,
      upsertWatchHistory,
      clearWatchHistory,
      queue,
      queueDrawerOpen,
      addToQueue,
      removeFromQueue,
      moveQueueItem,
      clearQueue,
      playNextInQueue,
      adblockStats,
      locked,
      unlockApp,
      lockApp,
      bossKeyActive,
      theaterMode,
      toasts,
      notify,
      toolProgress,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
