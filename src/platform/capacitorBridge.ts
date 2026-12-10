import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { R34V_BASE_URL } from '@shared/adblockRules';
import { applyHardFilter, buildServerSkipItems, DEFAULT_HARD_FILTER } from '@shared/hardFilter';
import {
  buildFeedUrl,
  isVerificationChallengeHtml,
  parseLoginForm,
  parsePagination,
  parsePlaylistsFromHtml,
  parseTaxonomyList,
  parseVideoCards,
  parseVideoDetail,
} from '@shared/r34vParser';
import type {
  AccountFilters,
  AdBlockStats,
  AppSettings,
  AuthState,
  AutocompleteSuggestion,
  CatalogQuery,
  CatalogResult,
  DownloadTask,
  HardFilterConfig,
  OfflineVideoItem,
  PlaylistSummary,
  QueueItem,
  R34VAPI,
  TaxonomyResult,
  VideoDetail,
  WatchHistoryEntry,
} from '@shared/types';
import { R34VNative } from './nativePlugin';

const UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const STORAGE_KEYS = {
  settings: 'r34v_mobile_settings_v1',
  filter: 'r34v_mobile_filter_v1',
  library: 'r34v_mobile_library_v1',
  history: 'r34v_mobile_history_v1',
  queue: 'r34v_mobile_queue_v1',
  pin: 'r34v_mobile_pin_v1',
};

const EMPTY_FILTERS: AccountFilters = {
  loggedIn: false,
  tags: [],
  categories: [],
  models: [],
  uploaders: [],
};

const DEFAULT_SETTINGS: AppSettings = {
  downloadsDir: 'Android/data/com.helixorigin.r34v.player/files/Movies/R34V',
  preferredQuality: '720p',
  autoplayNext: true,
  defaultLoop: false,
  defaultVolume: 1,
  defaultSpeed: 1,
  adBlockEnabled: true,
  sfwBlurThumbnails: false,
  accentPreset: 'sky',
  privacyPinEnabled: false,
  maxConcurrentDownloads: 2,
  bossKeyEnabled: false,
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage quota errors
  }
}

async function derivePinHash(pin: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMat = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const saltBytes = new Uint8Array((saltHex.match(/.{2}/g) || []).map((b) => Number.parseInt(b, 16)));
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 120000, hash: 'SHA-256' },
    keyMat,
    256
  );
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function sanitizeName(name: string): string {
  return (name || 'video').replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 100) || 'video';
}

export function installCapacitorBridge(): void {
  if (typeof window === 'undefined' || window.r34v) return;

  const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  let settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...readJson<Partial<AppSettings>>(STORAGE_KEYS.settings, {}),
    privacyPinEnabled: Boolean(readJson(STORAGE_KEYS.pin, null)),
  };
  let hardFilter: HardFilterConfig = {
    ...DEFAULT_HARD_FILTER,
    ...readJson<Partial<HardFilterConfig>>(STORAGE_KEYS.filter, {}),
  };
  let library: OfflineVideoItem[] = readJson<OfflineVideoItem[]>(STORAGE_KEYS.library, []);
  let watchHistory: WatchHistoryEntry[] = readJson<WatchHistoryEntry[]>(STORAGE_KEYS.history, []);
  let queue: QueueItem[] = readJson<QueueItem[]>(STORAGE_KEYS.queue, []);
  let downloads: DownloadTask[] = [];
  let authState: AuthState = {
    isAuthenticated: false,
    user: null,
    accountFilters: { ...EMPTY_FILTERS },
    verificationRequired: false,
  };
  let adblockStats: AdBlockStats = {
    enabled: settings.adBlockEnabled,
    engineReady: isNativeAndroid,
    blockedRequests: 0,
    blockedPopups: 0,
    blockedNavigations: 0,
    recentBlocked: [],
  };

  const downloadSubs = new Set<(t: DownloadTask[]) => void>();
  const librarySubs = new Set<(items: OfflineVideoItem[]) => void>();
  const authSubs = new Set<(state: AuthState) => void>();
  const adblockSubs = new Set<(stats: AdBlockStats) => void>();

  const emitDownloads = () => downloadSubs.forEach((cb) => cb([...downloads]));
  const emitLibrary = () => {
    writeJson(STORAGE_KEYS.library, library);
    librarySubs.forEach((cb) => cb([...library]));
  };
  const emitAuth = () => authSubs.forEach((cb) => cb({ ...authState }));
  const emitAdblock = () => adblockSubs.forEach((cb) => cb({ ...adblockStats }));

  if (isNativeAndroid) {
    void R34VNative.getStorageDirs()
      .then((dirs) => {
        if (dirs.downloadsDir) {
          settings = { ...settings, downloadsDir: dirs.downloadsDir };
          writeJson(STORAGE_KEYS.settings, settings);
        }
      })
      .catch(() => {});

    void R34VNative.addListener('adBlocked', (evt) => {
      adblockStats = {
        ...adblockStats,
        blockedRequests: adblockStats.blockedRequests + 1,
        recentBlocked: [
          { url: evt.url, domain: evt.domain, reason: evt.reason, timestamp: Date.now() },
          ...adblockStats.recentBlocked.filter((r) => r.domain !== evt.domain),
        ].slice(0, 20),
      };
      emitAdblock();
    }).catch(() => {});
  }

  async function httpRequest(
    url: string,
    opts?: { method?: 'GET' | 'POST'; headers?: Record<string, string>; data?: string }
  ): Promise<string> {
    let cookieHeader = '';
    if (isNativeAndroid) {
      try {
        const ck = await R34VNative.getCookies({ url: R34V_BASE_URL });
        cookieHeader = ck.cookies || '';
      } catch {
        // ignore
      }
    }

    const headers: Record<string, string> = {
      'User-Agent': UA,
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: `${R34V_BASE_URL}/`,
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      ...(opts?.headers || {}),
    };

    const res = await CapacitorHttp.request({
      url,
      method: opts?.method || 'GET',
      headers,
      data: opts?.data,
      responseType: 'text',
    });

    return typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
  }

  async function refreshAuthState(): Promise<AuthState> {
    try {
      const text = await httpRequest(`${R34V_BASE_URL}/?mode=async&format=json&action=js_user_status`, {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (isVerificationChallengeHtml(text)) {
        authState = { ...authState, verificationRequired: true };
        emitAuth();
        return authState;
      }
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const id = Number.parseInt(String(parsed?.id ?? parsed?.user_id ?? '0'), 10);
      if (Number.isFinite(id) && id > 0) {
        authState = {
          isAuthenticated: true,
          user: {
            id,
            username: String(parsed?.username || parsed?.display_name || `Member #${id}`),
            profileUrl: `${R34V_BASE_URL}/members/${id}/`,
          },
          accountFilters: await syncAccountFiltersInternal(),
          verificationRequired: false,
        };
      } else {
        authState = {
          isAuthenticated: false,
          user: null,
          accountFilters: { ...EMPTY_FILTERS },
          verificationRequired: false,
        };
      }
    } catch {
      // keep existing state
    }
    emitAuth();
    return authState;
  }

  async function syncAccountFiltersInternal(): Promise<AccountFilters> {
    try {
      const text = await httpRequest(`${R34V_BASE_URL}/my_filters.php`, {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const json = JSON.parse(text) as {
        status?: string;
        logged_in?: boolean;
        tags?: Array<number | string>;
        categories?: Array<number | string>;
        models?: Array<number | string>;
        uploaders?: Array<number | string>;
      };
      if (json.status === 'success' && json.logged_in) {
        const toNums = (arr?: Array<number | string>) =>
          (arr || []).map((x) => Number.parseInt(String(x), 10)).filter((n) => Number.isFinite(n) && n > 0);
        return {
          loggedIn: true,
          tags: toNums(json.tags),
          categories: toNums(json.categories),
          models: toNums(json.models),
          uploaders: toNums(json.uploaders),
        };
      }
    } catch {
      // ignore
    }
    return { ...EMPTY_FILTERS };
  }

  async function postKvsAction(params: Record<string, string | number>): Promise<{ status?: string; message?: string }> {
    const body = new URLSearchParams({ mode: 'async', format: 'json' });
    for (const [k, v] of Object.entries(params)) body.set(k, String(v));
    const text = await httpRequest(`${R34V_BASE_URL}/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
      },
      data: body.toString(),
    });
    try {
      return JSON.parse(text) as { status?: string; message?: string };
    } catch {
      return { status: 'success' };
    }
  }

  const api: R34VAPI = {
    platform: isNativeAndroid ? 'android' : 'web',

    async getCatalog(query: CatalogQuery): Promise<CatalogResult> {
      const skip = buildServerSkipItems(hardFilter, authState.accountFilters);
      const url = buildFeedUrl(query, skip);
      const html = await httpRequest(url);
      if (isVerificationChallengeHtml(html)) {
        authState = { ...authState, verificationRequired: true };
        emitAuth();
        return {
          items: [],
          hiddenCount: 0,
          totalRawCount: 0,
          pagination: { currentPage: query.page || 1, totalPages: 1, hasNext: false, hasPrev: false },
          title: 'Verification Required',
          verificationRequired: true,
        };
      }
      const raw = parseVideoCards(html);
      const filtered = applyHardFilter(raw, hardFilter, authState.accountFilters);
      return {
        items: filtered.items,
        hiddenCount: filtered.hiddenCount,
        totalRawCount: raw.length,
        pagination: parsePagination(html, query.page || 1),
        title: 'Catalog',
      };
    },

    async getVideoDetail(videoUrlOrId: string | number): Promise<VideoDetail> {
      const pageUrl =
        typeof videoUrlOrId === 'number' || /^\d+$/.test(String(videoUrlOrId))
          ? `${R34V_BASE_URL}/video/${videoUrlOrId}/`
          : String(videoUrlOrId);
      const html = await httpRequest(pageUrl);
      const detail = parseVideoDetail(html, pageUrl);
      detail.relatedVideos = applyHardFilter(detail.relatedVideos, hardFilter, authState.accountFilters).items;
      return detail;
    },

    async getTaxonomies(kind, page = 1, sortBy = ''): Promise<TaxonomyResult> {
      const suffix = page > 1 ? `${page}/` : '';
      const qs = sortBy ? `?sort_by=${encodeURIComponent(sortBy)}` : '';
      const html = await httpRequest(`${R34V_BASE_URL}/${kind}/${suffix}${qs}`);
      return {
        items: parseTaxonomyList(html, kind),
        pagination: parsePagination(html, page),
      };
    },

    async autocomplete(kind, term): Promise<AutocompleteSuggestion[]> {
      const q = term.trim();
      if (q.length < 2) return [];
      if (kind === 'search') {
        const text = await httpRequest(`${R34V_BASE_URL}/search_ajax.php?q=${encodeURIComponent(q)}`, {
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        const json = JSON.parse(text) as {
          suggestions?: Array<{ value?: string; data?: { content?: string; dir?: string; quantity?: number } }>;
        };
        return (json.suggestions || [])
          .filter((s) => s.value && s.data && s.data.content !== 'hidden')
          .map((s) => ({
            id: s.data?.dir || s.value || '',
            title: s.value || '',
            dir: s.data?.dir || '',
            total: s.data?.quantity,
            kind:
              s.data?.content === 'categories' || s.data?.content === 'tags' || s.data?.content === 'models'
                ? s.data.content
                : 'search',
          }));
      }
      const endpoint =
        kind === 'categories' ? '/categories_json.php' : kind === 'tags' ? '/tags_json.php' : '/models_json.php';
      const text = await httpRequest(`${R34V_BASE_URL}${endpoint}?term=${encodeURIComponent(q)}`, {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const json = JSON.parse(text) as { items?: Array<{ id: string; title: string; total?: string; dir?: string }> };
      return (json.items || []).map((i) => ({
        id: String(i.id),
        title: i.title,
        dir: i.dir || '',
        total: i.total ? Number.parseInt(i.total, 10) : undefined,
        kind,
      }));
    },

    async resolveStreamUrl(url: string): Promise<string> {
      if (!isNativeAndroid) return url;
      try {
        const res = await R34VNative.resolveStreamUrl({ url, referer: `${R34V_BASE_URL}/` });
        return res.finalUrl || url;
      } catch {
        return url;
      }
    },

    async prepareStream(req): Promise<string> {
      return api.resolveStreamUrl(req.streamUrl);
    },

    getAuthState: async () => authState,
    refreshAuthState,

    async login(username: string, password: string): Promise<AuthState> {
      const loginHtml = await httpRequest(`${R34V_BASE_URL}/login/`);
      const { csrfToken, hasCaptcha } = parseLoginForm(loginHtml);
      if (hasCaptcha) {
        throw new Error('Captcha detected. Please use Safe Browser Sign-In.');
      }
      const body = new URLSearchParams({
        username: username.trim(),
        pass: password,
        remember_me: '1',
        action: 'login',
        email_link: `${R34V_BASE_URL}/email/`,
        redirect_to: '/',
        mode: 'async',
        format: 'json',
      });
      if (csrfToken) body.set('remember_me_csrf_token', csrfToken);

      const postText = await httpRequest(`${R34V_BASE_URL}/login/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
        },
        data: body.toString(),
      });
      const json = JSON.parse(postText) as { status?: string; errors?: Array<{ message?: string }> };
      if (json.status === 'failure') {
        throw new Error(json.errors?.map((e) => e.message).join(' ') || 'Login failed.');
      }
      return refreshAuthState();
    },

    async logout(): Promise<AuthState> {
      await httpRequest(`${R34V_BASE_URL}/logout/`).catch(() => {});
      if (isNativeAndroid) await R34VNative.clearCookies().catch(() => {});
      authState = {
        isAuthenticated: false,
        user: null,
        accountFilters: { ...EMPTY_FILTERS },
        verificationRequired: false,
      };
      emitAuth();
      return authState;
    },

    async openAuthWindow(): Promise<AuthState> {
      if (!isNativeAndroid) return refreshAuthState();
      await R34VNative.openAuthWebView({
        url: `${R34V_BASE_URL}/login/`,
        adBlockEnabled: settings.adBlockEnabled,
      });
      return refreshAuthState();
    },

    async syncAccountFilters(): Promise<AccountFilters> {
      const filters = await syncAccountFiltersInternal();
      authState = { ...authState, accountFilters: filters };
      emitAuth();
      return filters;
    },

    async getAccountVideos(tab, page = 1): Promise<CatalogResult> {
      const suffix = page > 1 ? `${page}/` : '';
      const map = {
        favorites: `/my/favourites/videos/${suffix}`,
        history: `/my/history/${suffix}`,
        subscriptions: `/my/subscriptions/${suffix}`,
      };
      const html = await httpRequest(`${R34V_BASE_URL}${map[tab]}`);
      const raw = parseVideoCards(html);
      const filtered = applyHardFilter(raw, hardFilter, authState.accountFilters);
      return {
        items: filtered.items,
        hiddenCount: filtered.hiddenCount,
        totalRawCount: raw.length,
        pagination: parsePagination(html, page),
        title: tab,
      };
    },

    async getAccountPlaylists(): Promise<PlaylistSummary[]> {
      const html = await httpRequest(`${R34V_BASE_URL}/my/playlists/`);
      return parsePlaylistsFromHtml(html);
    },

    async getPlaylistVideos(playlistId, page = 1): Promise<CatalogResult> {
      return api.getCatalog({ feed: 'latest', playlistId, page });
    },

    async getVideoPlaylists(videoId): Promise<PlaylistSummary[]> {
      try {
        const text = await httpRequest(`${R34V_BASE_URL}/my_playlists.php?video_id=${videoId}`, {
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        const json = JSON.parse(text) as { status?: string; playlists?: Array<Record<string, unknown>> };
        if (json.status !== 'success' || !Array.isArray(json.playlists)) return [];
        return json.playlists.map((p) => {
          const id = Number.parseInt(String(p.playlist_id ?? p.id ?? '0'), 10);
          return {
            id,
            title: String(p.title || `Playlist #${id}`),
            videosCount: Number.parseInt(String(p.videos_count ?? '0'), 10) || 0,
            containsVideo: Boolean(p.in_playlist),
            url: `${R34V_BASE_URL}/playlists/${id}/`,
          };
        });
      } catch {
        return [];
      }
    },

    async rateVideo(videoId, like) {
      const res = await postKvsAction({ action: 'rate', video_id: videoId, vote: like ? 5 : 0 });
      return { ok: res.status !== 'failure', message: res.message };
    },

    async toggleFavorite(videoId, add) {
      const res = await postKvsAction({
        action: add ? 'add_to_favourites' : 'delete_from_favourites',
        video_id: videoId,
        fav_type: 0,
      });
      return { ok: res.status !== 'failure' };
    },

    async togglePlaylistVideo(videoId, playlistId, add) {
      const res = await postKvsAction({
        action: add ? 'add_to_favourites' : 'delete_from_favourites',
        video_id: videoId,
        fav_type: 10,
        playlist_id: playlistId,
      });
      return { ok: res.status !== 'failure' };
    },

    async toggleSubscribe(kind, targetId, subscribe) {
      const key =
        kind === 'model'
          ? subscribe
            ? 'subscribe_model_id'
            : 'unsubscribe_model_id'
          : kind === 'category'
            ? subscribe
              ? 'subscribe_category_id'
              : 'unsubscribe_category_id'
            : subscribe
              ? 'subscribe_user_id'
              : 'unsubscribe_user_id';
      const res = await postKvsAction({ action: subscribe ? 'subscribe' : 'unsubscribe', [key]: targetId });
      return { ok: res.status !== 'failure' };
    },

    async postComment(videoId, comment) {
      const res = await postKvsAction({ action: 'add_comment', video_id: videoId, comment: comment.trim() });
      return { ok: res.status !== 'failure', message: res.message };
    },

    getHardFilter: async () => hardFilter,
    setHardFilter: async (config) => {
      hardFilter = { ...config };
      writeJson(STORAGE_KEYS.filter, hardFilter);
      return hardFilter;
    },

    getSettings: async () => settings,
    updateSettings: async (patch) => {
      settings = { ...settings, ...patch };
      writeJson(STORAGE_KEYS.settings, settings);
      adblockStats = { ...adblockStats, enabled: settings.adBlockEnabled };
      emitAdblock();
      return settings;
    },
    pickDownloadsDir: async () => null,

    getDownloads: async () => [...downloads],
    async startDownload(req): Promise<DownloadTask> {
      const fileName = `${req.videoId}_${sanitizeName(req.title)}_${sanitizeName(req.qualityLabel)}.mp4`;
      const task: DownloadTask = {
        id: `${req.videoId}-${Date.now()}`,
        videoId: req.videoId,
        title: req.title,
        qualityLabel: req.qualityLabel,
        url: req.url,
        pageUrl: req.pageUrl,
        thumbUrl: req.thumbUrl,
        fileName,
        destPath: `${settings.downloadsDir}/${fileName}`,
        status: 'downloading',
        receivedBytes: 0,
        totalBytes: 0,
        speedBps: 0,
        etaSeconds: 0,
        createdAt: Date.now(),
      };
      downloads = [task, ...downloads];
      emitDownloads();

      if (!isNativeAndroid) {
        task.status = 'failed';
        task.error = 'Offline downloads require Electron desktop or Android native runtime.';
        emitDownloads();
        return task;
      }

      const sub = await R34VNative.addListener('downloadProgress', (ev) => {
        if (ev.taskId !== task.id) return;
        task.receivedBytes = ev.receivedBytes;
        task.totalBytes = ev.totalBytes;
        task.speedBps = ev.speedBps;
        if (ev.done) {
          task.status = 'completed';
          task.destPath = ev.filePath || task.destPath;
        } else if (ev.error) {
          task.status = 'failed';
          task.error = ev.error;
        }
        emitDownloads();
      });

      void R34VNative.downloadFile({
        taskId: task.id,
        url: req.url,
        fileName,
        referer: req.pageUrl || `${R34V_BASE_URL}/`,
      })
        .then((res) => {
          task.status = 'completed';
          task.destPath = res.filePath;
          task.totalBytes = res.totalBytes;
          task.receivedBytes = res.totalBytes;
          const offlineItem: OfflineVideoItem = {
            videoId: req.videoId,
            title: req.title,
            pageUrl: req.pageUrl,
            filePath: res.filePath,
            mediaUrl: Capacitor.convertFileSrc(res.filePath),
            posterUrl: req.thumbUrl,
            qualityLabel: req.qualityLabel,
            fileSizeBytes: res.totalBytes,
            durationSec: req.durationSec,
            durationText: req.durationText,
            tags: req.tags,
            categories: req.categories,
            models: req.models,
            downloadedAt: Date.now(),
          };
          library = [offlineItem, ...library.filter((i) => i.videoId !== req.videoId)];
          emitLibrary();
          emitDownloads();
        })
        .catch((err) => {
          task.status = 'failed';
          task.error = err instanceof Error ? err.message : String(err);
          emitDownloads();
        })
        .finally(() => {
          void sub.remove();
        });

      return task;
    },

    async cancelDownload(taskId) {
      if (isNativeAndroid) await R34VNative.cancelDownload({ taskId }).catch(() => {});
      const t = downloads.find((x) => x.id === taskId);
      if (t) {
        t.status = 'cancelled';
        emitDownloads();
      }
    },

    async retryDownload(taskId) {
      const t = downloads.find((x) => x.id === taskId);
      if (t) {
        await api.startDownload({
          videoId: t.videoId,
          title: t.title,
          qualityLabel: t.qualityLabel,
          url: t.url,
          pageUrl: t.pageUrl,
          thumbUrl: t.thumbUrl,
          durationSec: 0,
          durationText: '',
          tags: [],
          categories: [],
          models: [],
        });
      }
    },

    getOfflineLibrary: async () => [...library],
    async deleteOfflineVideo(videoId) {
      const item = library.find((i) => i.videoId === videoId);
      if (item && isNativeAndroid) {
        await R34VNative.deleteOfflineFile({ filePath: item.filePath }).catch(() => {});
      }
      library = library.filter((i) => i.videoId !== videoId);
      emitLibrary();
    },

    getWatchHistory: async () => [...watchHistory],
    async upsertWatchHistory(entry) {
      watchHistory = [entry, ...watchHistory.filter((h) => h.videoId !== entry.videoId)].slice(0, 200);
      writeJson(STORAGE_KEYS.history, watchHistory);
      return [...watchHistory];
    },
    async clearWatchHistory() {
      watchHistory = [];
      writeJson(STORAGE_KEYS.history, watchHistory);
    },

    getQueue: async () => [...queue],
    async setQueue(items) {
      queue = [...items];
      writeJson(STORAGE_KEYS.queue, queue);
      return [...queue];
    },

    getAdBlockStats: async () => ({ ...adblockStats }),

    async setPrivacyPin(pin) {
      if (!pin || !pin.trim()) {
        localStorage.removeItem(STORAGE_KEYS.pin);
        settings = { ...settings, privacyPinEnabled: false };
        writeJson(STORAGE_KEYS.settings, settings);
        return { enabled: false };
      }
      const saltArr = crypto.getRandomValues(new Uint8Array(16));
      const salt = Array.from(saltArr)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const hash = await derivePinHash(pin.trim(), salt);
      writeJson(STORAGE_KEYS.pin, { salt, hash });
      settings = { ...settings, privacyPinEnabled: true };
      writeJson(STORAGE_KEYS.settings, settings);
      return { enabled: true };
    },

    async verifyPrivacyPin(pin) {
      const rec = readJson<{ salt: string; hash: string } | null>(STORAGE_KEYS.pin, null);
      if (!rec) return true;
      const candidate = await derivePinHash(pin.trim(), rec.salt);
      return candidate === rec.hash;
    },

    windowControls: {
      minimize: () => {},
      maximizeToggle: () => {},
      close: () => {},
      isMaximized: async () => false,
      openExternal: async (url) => {
        if (isNativeAndroid) await R34VNative.openExternal({ url });
        else window.open(url, '_blank', 'noopener,noreferrer');
      },
    },

    subscribe(handlers) {
      if (handlers.onDownloads) downloadSubs.add(handlers.onDownloads);
      if (handlers.onOfflineLibrary) librarySubs.add(handlers.onOfflineLibrary);
      if (handlers.onAuthState) authSubs.add(handlers.onAuthState);
      if (handlers.onAdBlockStats) adblockSubs.add(handlers.onAdBlockStats);
      return () => {
        if (handlers.onDownloads) downloadSubs.delete(handlers.onDownloads);
        if (handlers.onOfflineLibrary) librarySubs.delete(handlers.onOfflineLibrary);
        if (handlers.onAuthState) authSubs.delete(handlers.onAuthState);
        if (handlers.onAdBlockStats) adblockSubs.delete(handlers.onAdBlockStats);
      };
    },
  };

  window.r34v = api;
  void refreshAuthState();
}
