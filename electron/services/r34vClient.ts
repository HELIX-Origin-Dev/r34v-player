import { R34V_BASE_URL } from '../../shared/adblockRules';
import { buildServerSkipItems } from '../../shared/hardFilter';
import { buildFeedUrl } from '../../shared/urlHelpers';
import type {
  AutocompleteSuggestion,
  CatalogQuery,
  CatalogResult,
  HardFilterConfig,
  PlaylistSummary,
  TaxonomyResult,
  VideoDetail,
} from '../../shared/types';
import {
  parseCatalogInWorker,
  parsePlaylistsInWorker,
  parseTaxonomyInWorker,
  parseVideoDetailInWorker,
} from '../workers/workerClient';
import { AuthService, R34V_USER_AGENT } from './authService';

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

export class R34VClient {
  private auth: AuthService;
  private getHardFilter: () => HardFilterConfig;
  private cache = new Map<string, CacheEntry>();

  constructor(auth: AuthService, getHardFilter: () => HardFilterConfig) {
    this.auth = auth;
    this.getHardFilter = getHardFilter;
  }

  private getCached<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry || Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.data as T;
  }

  private setCached(key: string, data: unknown, ttlMs: number): void {
    this.cache.set(key, { data, expiresAt: Date.now() + ttlMs });
    if (this.cache.size > 120) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
  }

  clearCache(): void {
    this.cache.clear();
  }

  private async fetchText(url: string, init?: RequestInit): Promise<string> {
    const sess = this.auth.getSession();
    const res = await sess.fetch(url, {
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(20_000),
      headers: {
        'User-Agent': R34V_USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: `${R34V_BASE_URL}/`,
        ...(init?.headers || {}),
      },
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`HTTP ${res.status} fetching ${url}`);
    }
    return res.text();
  }

  async resolveStreamUrl(url: string): Promise<string> {
    if (!url.startsWith('https://')) return url;
    try {
      const sess = this.auth.getSession();
      const res = await sess.fetch(url, {
        method: 'HEAD',
        redirect: 'follow',
        signal: AbortSignal.timeout(15_000),
        headers: {
          'User-Agent': R34V_USER_AGENT,
          Referer: `${R34V_BASE_URL}/`,
        },
      });
      return res.url || url;
    } catch {
      return url;
    }
  }

  async getCatalog(query: CatalogQuery): Promise<CatalogResult> {
    const hardFilter = this.getHardFilter();
    const authState = this.auth.getState();
    const serverSkip = buildServerSkipItems(hardFilter, authState.accountFilters);
    const url = buildFeedUrl(query, serverSkip);

    const cacheKey = `catalog:${url}:${authState.user?.id || 0}`;
    const cachedHtml = this.getCached<string>(cacheKey);
    const html = cachedHtml ?? (await this.fetchText(url));

    const result = await parseCatalogInWorker(html, query.page || 1, hardFilter, authState.accountFilters);
    if (result.verificationRequired) {
      this.auth.setVerificationRequired(true);
      return result;
    }

    this.auth.setVerificationRequired(false);
    if (!cachedHtml) this.setCached(cacheKey, html, 60_000);
    return result;
  }

  async getVideoDetail(videoUrlOrId: string | number): Promise<VideoDetail> {
    const pageUrl =
      typeof videoUrlOrId === 'number' || /^\d+$/.test(String(videoUrlOrId))
        ? `${R34V_BASE_URL}/video/${videoUrlOrId}/`
        : String(videoUrlOrId);

    const html = await this.fetchText(pageUrl);
    const hardFilter = this.getHardFilter();
    const authState = this.auth.getState();

    const parsed = await parseVideoDetailInWorker(html, pageUrl, hardFilter, authState.accountFilters);
    if (parsed.verificationRequired || !parsed.detail) {
      this.auth.setVerificationRequired(true);
      throw new Error('Verification required by rule34video.com. Please complete verification.');
    }

    this.auth.setVerificationRequired(false);
    return parsed.detail;
  }

  async getTaxonomies(
    kind: 'categories' | 'tags' | 'models',
    page = 1,
    sortBy = ''
  ): Promise<TaxonomyResult> {
    const suffix = page > 1 ? `${page}/` : '';
    const qs = sortBy ? `?sort_by=${encodeURIComponent(sortBy)}` : '';
    const url = `${R34V_BASE_URL}/${kind}/${suffix}${qs}`;

    const html = await this.fetchText(url);
    const result = await parseTaxonomyInWorker(html, kind, page);
    if (result.verificationRequired) {
      this.auth.setVerificationRequired(true);
    }
    return result;
  }

  async autocomplete(
    kind: 'categories' | 'tags' | 'models' | 'search',
    term: string
  ): Promise<AutocompleteSuggestion[]> {
    const q = term.trim();
    if (q.length < 2) return [];

    if (kind === 'search') {
      const text = await this.fetchText(`${R34V_BASE_URL}/search_ajax.php?q=${encodeURIComponent(q)}`, {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const json = JSON.parse(text) as {
        suggestions?: Array<{ value?: string; data?: { content?: string; dir?: string; quantity?: number } }>;
      };
      return (json.suggestions || [])
        .filter((s) => s.value && s.data && s.data.content !== 'hidden')
        .map((s) => {
          const content = s.data?.content || 'search';
          const normalizedKind =
            content === 'categories' || content === 'tags' || content === 'models' || content === 'channels'
              ? content
              : content === 'Модели'
                ? 'models'
                : 'search';
          return {
            id: s.data?.dir || s.value || '',
            title: s.value || '',
            dir: s.data?.dir || '',
            total: s.data?.quantity,
            kind: normalizedKind,
          };
        });
    }

    const endpoint =
      kind === 'categories'
        ? '/categories_json.php'
        : kind === 'tags'
          ? '/tags_json.php'
          : '/models_json.php';
    const text = await this.fetchText(`${R34V_BASE_URL}${endpoint}?term=${encodeURIComponent(q)}`, {
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    const json = JSON.parse(text) as {
      items?: Array<{ id: string; title: string; total?: string | number; dir?: string }>;
    };
    return (json.items || []).map((item) => ({
      id: String(item.id),
      title: item.title,
      dir: item.dir || '',
      total: item.total !== undefined ? Number.parseInt(String(item.total), 10) : undefined,
      kind,
    }));
  }

  async getAccountVideos(
    tab: 'favorites' | 'history' | 'subscriptions',
    page = 1
  ): Promise<CatalogResult> {
    const suffix = page > 1 ? `${page}/` : '';
    const pathMap = {
      favorites: `/my/favourites/videos/${suffix}`,
      history: `/my/history/${suffix}`,
      subscriptions: `/my/subscriptions/${suffix}`,
    };
    const html = await this.fetchText(`${R34V_BASE_URL}${pathMap[tab]}`);
    const hardFilter = this.getHardFilter();
    const result = await parseCatalogInWorker(html, page, hardFilter, this.auth.getState().accountFilters);
    return { ...result, title: tab };
  }

  async getAccountPlaylists(): Promise<PlaylistSummary[]> {
    const html = await this.fetchText(`${R34V_BASE_URL}/my/playlists/`);
    return parsePlaylistsInWorker(html);
  }

  async getVideoPlaylists(videoId: number): Promise<PlaylistSummary[]> {
    try {
      const text = await this.fetchText(`${R34V_BASE_URL}/my_playlists.php?video_id=${videoId}`, {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const json = JSON.parse(text) as {
        status?: string;
        playlists?: Array<{
          playlist_id?: number | string;
          id?: number | string;
          title?: string;
          videos_count?: number | string;
          in_playlist?: boolean | number;
        }>;
      };
      if (json.status !== 'success' || !Array.isArray(json.playlists)) return [];
      return json.playlists.map((p) => {
        const id = Number.parseInt(String(p.playlist_id ?? p.id ?? '0'), 10);
        return {
          id,
          title: p.title || `Playlist #${id}`,
          videosCount: Number.parseInt(String(p.videos_count ?? '0'), 10) || 0,
          containsVideo: Boolean(p.in_playlist),
          url: `${R34V_BASE_URL}/playlists/${id}/`,
        };
      });
    } catch {
      return [];
    }
  }

  private async postKvsAction(params: Record<string, string | number>): Promise<{ status?: string; message?: string }> {
    const body = new URLSearchParams({ mode: 'async', format: 'json' });
    for (const [k, v] of Object.entries(params)) {
      body.set(k, String(v));
    }
    const text = await this.fetchText(`${R34V_BASE_URL}/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: body.toString(),
    });
    this.clearCache();
    try {
      return JSON.parse(text) as { status?: string; message?: string };
    } catch {
      return { status: 'success' };
    }
  }

  async rateVideo(videoId: number, like: boolean): Promise<{ ok: boolean; message?: string }> {
    const res = await this.postKvsAction({ action: 'rate', video_id: videoId, vote: like ? 5 : 0 });
    return { ok: res.status !== 'failure', message: res.message };
  }

  async toggleFavorite(videoId: number, add: boolean): Promise<{ ok: boolean }> {
    const res = await this.postKvsAction({
      action: add ? 'add_to_favourites' : 'delete_from_favourites',
      video_id: videoId,
      fav_type: 0,
    });
    return { ok: res.status !== 'failure' };
  }

  async togglePlaylistVideo(videoId: number, playlistId: number, add: boolean): Promise<{ ok: boolean }> {
    const res = await this.postKvsAction({
      action: add ? 'add_to_favourites' : 'delete_from_favourites',
      video_id: videoId,
      fav_type: 10,
      playlist_id: playlistId,
    });
    return { ok: res.status !== 'failure' };
  }

  async toggleSubscribe(
    kind: 'model' | 'user' | 'category',
    targetId: number,
    subscribe: boolean
  ): Promise<{ ok: boolean }> {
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
    const res = await this.postKvsAction({
      action: subscribe ? 'subscribe' : 'unsubscribe',
      [key]: targetId,
    });
    return { ok: res.status !== 'failure' };
  }

  async postComment(videoId: number, comment: string): Promise<{ ok: boolean; message?: string }> {
    const clean = comment.trim();
    if (!clean) return { ok: false, message: 'Comment cannot be empty.' };
    const res = await this.postKvsAction({
      action: 'add_comment',
      video_id: videoId,
      comment: clean,
    });
    return { ok: res.status !== 'failure', message: res.message };
  }
}
