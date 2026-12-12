import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  protocol,
  session,
  shell,
} from 'electron';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { isAllowedNavigationUrl } from '../shared/adblockRules';
import type { AppSettings, CatalogQuery, HardFilterConfig, QueueItem, WatchHistoryEntry } from '../shared/types';
import { AdShieldService } from './services/adblocker';
import { PersistentCache } from './services/apiCache';
import { AuthService } from './services/authService';
import { DownloadManager } from './services/downloadManager';
import { FfmpegService } from './services/ffmpegService';
import { R34VClient } from './services/r34vClient';
import { getStandardAppDirs, LocalStore } from './services/store';
import { type PrepareStreamRequest, StreamProxyService } from './services/streamProxy';
import { shutdownBgWorker } from './workers/workerClient';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'r34v-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let store: LocalStore;
let adShield: AdShieldService;
let auth: AuthService;
let client: R34VClient;
let downloader: DownloadManager;
let streamProxy: StreamProxyService;
let apiCache: PersistentCache;
let ffmpegService: FfmpegService;

app.setName('R34V Player');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.helixorigin.r34v-player');
}

const isDev =
  !app.isPackaged &&
  (process.argv.includes('--dev') ||
    Boolean(process.env.VITE_DEV_SERVER_URL || process.env.NODE_ENV === 'development'));

function sendToRenderer(channel: string, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

async function resolveAppIconAsync(): Promise<string | undefined> {
  const rawRoot = path.join(__dirname, '..', '..');
  const unpackedRoot = rawRoot.replace('app.asar', 'app.asar.unpacked');
  const roots = unpackedRoot !== rawRoot ? [unpackedRoot, rawRoot] : [rawRoot];

  const relCandidates =
    process.platform === 'win32'
      ? ['build/icons/icon.ico', 'build/icons/png/256x256.png', 'build/icons/icon.png']
      : process.platform === 'darwin'
        ? ['build/icons/png/512x512.png', 'build/icons/icon.png', 'build/icons/icon.icns']
        : ['build/icons/png/256x256.png', 'build/icons/icon.png', 'build/icons/png/512x512.png'];

  for (const root of roots) {
    for (const rel of relCandidates) {
      const full = path.join(root, rel);
      try {
        await fsp.access(full);
        return full;
      } catch {
        // try next candidate
      }
    }
  }
  return undefined;
}

function registerBossKey(enabled: boolean): void {
  globalShortcut.unregisterAll();
  if (!enabled) return;
  try {
    globalShortcut.register('CommandOrControl+Shift+B', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
      sendToRenderer('evt:bossKey');
    });
  } catch {
    // ignore shortcut registration conflicts
  }
}

function registerMediaProtocol(): void {
  protocol.handle('r34v-media', async (request) => {
    try {
      const url = new URL(request.url);
      const kind = url.hostname;
      const key = url.pathname.replace(/^\/+/, '');
      if (kind === 'stream') {
        return streamProxy.handleStreamRequest(key, request);
      }

      const videoId = Number.parseInt(key, 10);
      if (!Number.isFinite(videoId) || videoId <= 0) {
        return new Response('Invalid media id', { status: 400 });
      }

      await store.waitForReady();
      const item = store.getOfflineLibrary().find((v) => v.videoId === videoId);
      if (!item) return new Response('Not found', { status: 404 });

      const targetPath = kind === 'poster' ? item.posterPath : item.filePath;
      if (!targetPath) return new Response('File missing', { status: 404 });

      const stat = await fsp.stat(targetPath).catch(() => null);
      if (!stat) return new Response('File missing', { status: 404 });

      if (kind === 'poster') {
        const buf = await fsp.readFile(targetPath);
        return new Response(buf, {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(buf.length) },
        });
      }

      const rangeHeader = request.headers.get('range');
      if (rangeHeader) {
        const m = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (m) {
          const start = Number.parseInt(m[1], 10);
          const end = m[2] ? Math.min(stat.size - 1, Number.parseInt(m[2], 10)) : stat.size - 1;
          if (start >= stat.size || start > end) {
            return new Response(null, {
              status: 416,
              headers: { 'Content-Range': `bytes */${stat.size}` },
            });
          }
          const chunkSize = end - start + 1;
          const nodeStream = fs.createReadStream(targetPath, { start, end });
          const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;
          return new Response(webStream, {
            status: 206,
            headers: {
              'Content-Type': 'video/mp4',
              'Content-Length': String(chunkSize),
              'Content-Range': `bytes ${start}-${end}/${stat.size}`,
              'Accept-Ranges': 'bytes',
            },
          });
        }
      }

      const nodeStream = fs.createReadStream(targetPath);
      const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;
      return new Response(webStream, {
        status: 200,
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': String(stat.size),
          'Accept-Ranges': 'bytes',
        },
      });
    } catch {
      return new Response('Media protocol error', { status: 500 });
    }
  });
}

function createMainWindow(): void {
  const isMac = process.platform === 'darwin';
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 890,
    minWidth: 960,
    minHeight: 620,
    show: false,
    frame: false,
    fullscreenable: true,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    backgroundColor: '#090b12',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Resolve and set icon asynchronously without delaying window creation
  void resolveAppIconAsync().then((iconPath) => {
    if (!iconPath) return;
    auth.setAppIcon(iconPath);
    if (mainWindow && !mainWindow.isDestroyed() && process.platform !== 'darwin') {
      mainWindow.setIcon(iconPath);
    }
  });

  let shown = false;
  const reveal = () => {
    if (!shown && mainWindow && !mainWindow.isDestroyed()) {
      shown = true;
      mainWindow.show();
    }
  };
  mainWindow.once('ready-to-show', reveal);
  setTimeout(reveal, 4000);

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error(`[R34V Player] did-fail-load (${code}): ${desc} -> ${url}`);
  });
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error(`[R34V Player] render-process-gone: ${details.reason}`);
  });
  mainWindow.webContents.on('console-message', (event) => {
    if (event.level === 'error' || (isDev && event.level === 'warning')) {
      console.error(`[Renderer] ${event.message}`);
    }
  });
  mainWindow.webContents.once('did-finish-load', () => {
    auth.initBackground();
    setTimeout(() => {
      void adShield.startEngineLoad();
    }, 1500);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedNavigationUrl(url) && !adShield.isUrlBlocked(url).blocked) {
      void shell.openExternal(url);
    } else {
      adShield.recordPopupBlocked(url);
    }
    return { action: 'deny' };
  });

  const allowedAppEntryUrl = pathToFileURL(path.join(__dirname, '../../dist/index.html')).href;
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL || (isDev ? 'http://localhost:5175' : '');
    if (devUrl && url.startsWith(devUrl)) return;
    if (url === allowedAppEntryUrl || url.startsWith(`${allowedAppEntryUrl}#`) || url.startsWith(`${allowedAppEntryUrl}?`)) {
      return;
    }
    adShield.recordNavigationBlocked(url);
    event.preventDefault();
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || (isDev ? 'http://localhost:5175' : '');
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.on('win:minimize', () => mainWindow?.minimize());
  ipcMain.on('win:maximizeToggle', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('win:close', () => mainWindow?.close());
  ipcMain.handle('win:isMaximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.handle('win:openExternal', async (_e, url: string) => {
    if (/^https:\/\//i.test(url) && !adShield.isUrlBlocked(url).blocked) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('r34v:catalog', async (_e, query: CatalogQuery) => {
    await store.waitForReady();
    return client.getCatalog(query);
  });
  ipcMain.handle('r34v:video', async (_e, videoUrlOrId: string | number) => {
    await store.waitForReady();
    return client.getVideoDetail(videoUrlOrId);
  });
  ipcMain.handle('r34v:taxonomies', (_e, kind: 'categories' | 'tags' | 'models', page?: number, sortBy?: string) =>
    client.getTaxonomies(kind, page, sortBy)
  );
  ipcMain.handle('r34v:autocomplete', (_e, kind: 'categories' | 'tags' | 'models' | 'search', term: string) =>
    client.autocomplete(kind, term)
  );
  ipcMain.handle('r34v:resolveStreamUrl', (_e, url: string) => client.resolveStreamUrl(url));
  ipcMain.handle('r34v:prepareStream', (_e, req: PrepareStreamRequest) => streamProxy.prepareStream(req));

  ipcMain.handle('auth:getState', () => auth.getState());
  ipcMain.handle('auth:refresh', () => auth.refreshState());
  ipcMain.handle('auth:login', (_e, username: string, password: string) => auth.login(username, password));
  ipcMain.handle('auth:logout', () => auth.logout());
  ipcMain.handle('auth:openWindow', () => auth.openAuthWindow(mainWindow));
  ipcMain.handle('auth:syncFilters', () => auth.syncAccountFilters());
  ipcMain.handle('account:videos', async (_e, tab: 'favorites' | 'history' | 'subscriptions', page?: number) => {
    await store.waitForReady();
    return client.getAccountVideos(tab, page);
  });
  ipcMain.handle('account:playlists', () => client.getAccountPlaylists());
  ipcMain.handle('account:playlistVideos', async (_e, playlistId: number, page?: number) => {
    await store.waitForReady();
    return client.getCatalog({ feed: 'latest', playlistId, page });
  });
  ipcMain.handle('account:videoPlaylists', (_e, videoId: number) => client.getVideoPlaylists(videoId));

  ipcMain.handle('action:rate', (_e, videoId: number, like: boolean) => client.rateVideo(videoId, like));
  ipcMain.handle('action:favorite', (_e, videoId: number, add: boolean) => client.toggleFavorite(videoId, add));
  ipcMain.handle('action:playlistVideo', (_e, videoId: number, playlistId: number, add: boolean) =>
    client.togglePlaylistVideo(videoId, playlistId, add)
  );
  ipcMain.handle('action:subscribe', (_e, kind: 'model' | 'user' | 'category', targetId: number, subscribe: boolean) =>
    client.toggleSubscribe(kind, targetId, subscribe)
  );
  ipcMain.handle('action:comment', (_e, videoId: number, comment: string) => client.postComment(videoId, comment));

  ipcMain.handle('filter:get', async () => {
    await store.waitForReady();
    return store.getHardFilter();
  });
  ipcMain.handle('filter:set', async (_e, config: HardFilterConfig) => {
    await store.waitForReady();
    client.clearCache();
    return store.setHardFilter(config);
  });

  ipcMain.handle('settings:get', async () => {
    await store.waitForReady();
    return store.getSettings();
  });
  ipcMain.handle('settings:update', async (_e, patch: Partial<AppSettings>) => {
    await store.waitForReady();
    const updated = store.updateSettings(patch);
    adShield.setEnabled(updated.adBlockEnabled);
    registerBossKey(updated.bossKeyEnabled);
    return updated;
  });
  ipcMain.handle('settings:pickDownloadsDir', async () => {
    if (!mainWindow) return null;
    await store.waitForReady();
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: store.getSettings().downloadsDir,
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const dir = res.filePaths[0];
    store.updateSettings({ downloadsDir: dir });
    return dir;
  });

  ipcMain.handle('downloads:list', () => downloader.getTasks());
  ipcMain.handle('downloads:start', async (_e, req) => {
    await store.waitForReady();
    return downloader.enqueue(req);
  });
  ipcMain.handle('downloads:cancel', (_e, taskId: string) => downloader.cancel(taskId));
  ipcMain.handle('downloads:retry', (_e, taskId: string) => downloader.retry(taskId));
  ipcMain.handle('library:list', async () => {
    await store.waitForReady();
    return store.getOfflineLibrary();
  });
  ipcMain.handle('library:delete', async (_e, videoId: number) => {
    await store.waitForReady();
    return downloader.deleteOfflineVideo(videoId);
  });

  ipcMain.handle('history:list', async () => {
    await store.waitForReady();
    return store.getWatchHistory();
  });
  ipcMain.handle('history:upsert', async (_e, entry: WatchHistoryEntry) => {
    await store.waitForReady();
    return store.upsertWatchHistory(entry);
  });
  ipcMain.handle('history:clear', async () => {
    await store.waitForReady();
    return store.clearWatchHistory();
  });

  ipcMain.handle('queue:get', async () => {
    await store.waitForReady();
    return store.getQueue();
  });
  ipcMain.handle('queue:set', async (_e, items: QueueItem[]) => {
    await store.waitForReady();
    return store.setQueue(items);
  });

  ipcMain.handle('adblock:stats', () => adShield.getStats());
  ipcMain.handle('cache:stats', async () => {
    await apiCache.init().catch(() => {});
    return apiCache.stats();
  });

  ipcMain.handle('ffmpeg:status', () => ffmpegService.getStatus());
  ipcMain.handle('ffmpeg:download', () => ffmpegService.downloadManaged());

  ipcMain.handle('privacy:setPin', async (_e, pin: string | null) => {
    await store.waitForReady();
    return store.setPrivacyPin(pin);
  });
  ipcMain.handle('privacy:verifyPin', async (_e, pin: string) => {
    await store.waitForReady();
    return store.verifyPrivacyPin(pin);
  });
}

app.whenReady().then(() => {
  const dirs = getStandardAppDirs();

  // Initialize store in-memory immediately (async file load runs in background)
  store = new LocalStore(dirs.configDir, dirs.downloadsDir);

  adShield = new AdShieldService(dirs.cacheDir, (stats) => sendToRenderer('evt:adblock', stats));
  auth = new AuthService(
    path.join(dirs.configDir, 'r34v-vault.json'),
    adShield,
    undefined,
    (state) => sendToRenderer('evt:auth', state)
  );

  const getCookiesSync = () => auth.getCookieHeaderSync();
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    callback(permission === 'fullscreen' && mainWindow !== null && wc === mainWindow.webContents);
  });
  session.defaultSession.setPermissionCheckHandler(
    (_wc, permission) => permission === 'fullscreen'
  );

  if (!isDev) {
    const prodCsp =
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: r34v-media:; media-src 'self' blob: https: r34v-media:; connect-src 'self' https://rule34video.com https://*.rule34video.com https://*.boomio-cdn.com; font-src 'self' data:;";
    session.defaultSession.webRequest.onHeadersReceived({ urls: ['file://*/*'] }, (details, callback) => {
      if (details.resourceType === 'mainFrame') {
        callback({
          responseHeaders: {
            ...(details.responseHeaders || {}),
            'Content-Security-Policy': [prodCsp],
          },
        });
        return;
      }
      callback({});
    });
  }

  adShield.attachToSession(session.defaultSession, getCookiesSync);

  apiCache = new PersistentCache(dirs.cacheDir);
  void apiCache.init().catch(() => {});

  ffmpegService = new FfmpegService(dirs.cacheDir, {
    onProgress: (progress) => sendToRenderer('evt:toolProgress', progress),
  });

  client = new R34VClient(auth, () => store.getHardFilter(), apiCache);
  streamProxy = new StreamProxyService(dirs.cacheDir, auth, client, ffmpegService, () =>
    store.getSettings().ffmpegEnabled
  );
  downloader = new DownloadManager(
    store,
    auth,
    client,
    (tasks) => sendToRenderer('evt:downloads', tasks),
    (items) => sendToRenderer('evt:library', items)
  );

  registerMediaProtocol();
  registerIpcHandlers();

  // Create and display window immediately in-memory without waiting for disk/network/partition I/O
  createMainWindow();

  void store.startHydration().then(() => {
    const s = store.getSettings();
    adShield.setEnabled(s.adBlockEnabled);
    registerBossKey(s.bossKeyEnabled);
    if (s.privacyPinEnabled) sendToRenderer('evt:lock');
  });

  setTimeout(() => {
    auth.initBackground();
  }, 2000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

let quitPrepared = false;
app.on('before-quit', (event) => {
  if (quitPrepared) return;
  event.preventDefault();
  quitPrepared = true;
  globalShortcut.unregisterAll();
  void Promise.race([
    Promise.allSettled([
      store?.flush() ?? Promise.resolve(),
      apiCache?.flush() ?? Promise.resolve(),
      streamProxy?.cleanup() ?? Promise.resolve(),
      shutdownBgWorker(),
    ]),
    new Promise<void>((resolve) => setTimeout(resolve, 1500)),
  ]).finally(() => {
    app.quit();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
