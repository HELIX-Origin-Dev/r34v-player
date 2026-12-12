import { contextBridge, ipcRenderer } from 'electron';
import type {
  AdBlockStats,
  AppSettings,
  AuthState,
  CatalogQuery,
  DownloadTask,
  HardFilterConfig,
  OfflineVideoItem,
  QueueItem,
  R34VAPI,
  WatchHistoryEntry,
} from '../shared/types';

const api: R34VAPI = {
  platform: 'electron',
  getCatalog: (query: CatalogQuery) => ipcRenderer.invoke('r34v:catalog', query),
  getVideoDetail: (videoUrlOrId: string | number) => ipcRenderer.invoke('r34v:video', videoUrlOrId),
  getTaxonomies: (kind, page, sortBy) => ipcRenderer.invoke('r34v:taxonomies', kind, page, sortBy),
  autocomplete: (kind, term) => ipcRenderer.invoke('r34v:autocomplete', kind, term),
  resolveStreamUrl: (url) => ipcRenderer.invoke('r34v:resolveStreamUrl', url),
  prepareStream: (req) => ipcRenderer.invoke('r34v:prepareStream', req),

  getAuthState: () => ipcRenderer.invoke('auth:getState'),
  refreshAuthState: () => ipcRenderer.invoke('auth:refresh'),
  login: (username, password) => ipcRenderer.invoke('auth:login', username, password),
  logout: () => ipcRenderer.invoke('auth:logout'),
  openAuthWindow: () => ipcRenderer.invoke('auth:openWindow'),
  syncAccountFilters: () => ipcRenderer.invoke('auth:syncFilters'),
  getAccountVideos: (tab, page) => ipcRenderer.invoke('account:videos', tab, page),
  getAccountPlaylists: () => ipcRenderer.invoke('account:playlists'),
  getPlaylistVideos: (playlistId, page) => ipcRenderer.invoke('account:playlistVideos', playlistId, page),
  getVideoPlaylists: (videoId) => ipcRenderer.invoke('account:videoPlaylists', videoId),

  rateVideo: (videoId, like) => ipcRenderer.invoke('action:rate', videoId, like),
  toggleFavorite: (videoId, add) => ipcRenderer.invoke('action:favorite', videoId, add),
  togglePlaylistVideo: (videoId, playlistId, add) =>
    ipcRenderer.invoke('action:playlistVideo', videoId, playlistId, add),
  toggleSubscribe: (kind, targetId, subscribe) =>
    ipcRenderer.invoke('action:subscribe', kind, targetId, subscribe),
  postComment: (videoId, comment) => ipcRenderer.invoke('action:comment', videoId, comment),

  getHardFilter: () => ipcRenderer.invoke('filter:get'),
  setHardFilter: (config: HardFilterConfig) => ipcRenderer.invoke('filter:set', config),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:update', patch),
  pickDownloadsDir: () => ipcRenderer.invoke('settings:pickDownloadsDir'),

  getDownloads: () => ipcRenderer.invoke('downloads:list'),
  startDownload: (req) => ipcRenderer.invoke('downloads:start', req),
  cancelDownload: (taskId) => ipcRenderer.invoke('downloads:cancel', taskId),
  retryDownload: (taskId) => ipcRenderer.invoke('downloads:retry', taskId),
  getOfflineLibrary: () => ipcRenderer.invoke('library:list'),
  deleteOfflineVideo: (videoId) => ipcRenderer.invoke('library:delete', videoId),

  getWatchHistory: () => ipcRenderer.invoke('history:list'),
  upsertWatchHistory: (entry: WatchHistoryEntry) => ipcRenderer.invoke('history:upsert', entry),
  clearWatchHistory: () => ipcRenderer.invoke('history:clear'),

  getQueue: () => ipcRenderer.invoke('queue:get'),
  setQueue: (items: QueueItem[]) => ipcRenderer.invoke('queue:set', items),

  getAdBlockStats: () => ipcRenderer.invoke('adblock:stats'),
  getCacheStats: () => ipcRenderer.invoke('cache:stats'),

  getFfmpegStatus: () => ipcRenderer.invoke('ffmpeg:status'),
  downloadFfmpeg: () => ipcRenderer.invoke('ffmpeg:download'),

  setPrivacyPin: (pin) => ipcRenderer.invoke('privacy:setPin', pin),
  verifyPrivacyPin: (pin) => ipcRenderer.invoke('privacy:verifyPin', pin),

  windowControls: {
    minimize: () => ipcRenderer.send('win:minimize'),
    maximizeToggle: () => ipcRenderer.send('win:maximizeToggle'),
    close: () => ipcRenderer.send('win:close'),
    isMaximized: () => ipcRenderer.invoke('win:isMaximized'),
    openExternal: (url) => ipcRenderer.invoke('win:openExternal', url),
  },

  subscribe(handlers) {
    const cleanups: Array<() => void> = [];
    const bind = <T,>(channel: string, fn?: (payload: T) => void) => {
      if (!fn) return;
      const listener = (_e: Electron.IpcRendererEvent, payload: T) => fn(payload);
      ipcRenderer.on(channel, listener);
      cleanups.push(() => ipcRenderer.removeListener(channel, listener));
    };

    bind<DownloadTask[]>('evt:downloads', handlers.onDownloads);
    bind<OfflineVideoItem[]>('evt:library', handlers.onOfflineLibrary);
    bind<AuthState>('evt:auth', handlers.onAuthState);
    bind<AdBlockStats>('evt:adblock', handlers.onAdBlockStats);
    bind<import('../shared/types').ToolDownloadProgress>('evt:toolProgress', handlers.onToolDownloadProgress);
    bind<void>('evt:bossKey', () => handlers.onBossKey?.());
    bind<void>('evt:lock', () => handlers.onLock?.());

    return () => {
      for (const off of cleanups) off();
    };
  },
};

contextBridge.exposeInMainWorld('r34v', api);
