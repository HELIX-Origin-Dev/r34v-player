export type CatalogFeed =
  | 'home'
  | 'latest'
  | 'top-rated'
  | 'most-popular'
  | 'search';

export type SortOption =
  | ''
  | 'post_date'
  | 'rating'
  | 'video_viewed'
  | 'most_commented'
  | 'most_favourited'
  | 'duration';

export type TaxonomyKind = 'categories' | 'tags' | 'models' | 'playlists';

export type AccentPreset = 'sky' | 'indigo' | 'crimson' | 'emerald';

export type AccountTab = 'favorites' | 'playlists' | 'subscriptions' | 'history';

export interface VideoCard {
  id: number;
  title: string;
  url: string;
  slug: string;
  thumbUrl: string;
  thumbFallbackUrl: string;
  previewMp4Url?: string;
  durationText: string;
  durationSec: number;
  isHd: boolean;
  ratingPct: number;
  votesCount: number;
  commentsCount: number;
  viewsText: string;
  addedText: string;
  watched: boolean;
  tagIds: number[];
  categoryIds: number[];
  modelIds: number[];
  uploaderId: number | null;
}

export interface VideoQuality {
  label: string;
  height: number;
  streamUrl: string;
  downloadUrl?: string;
  fileSizeText?: string;
  isHd: boolean;
}

export interface TimelinePreviewConfig {
  urlTemplate: string;
  intervalSec: number;
  count: number;
}

export interface TaxonomyRef {
  id: number | null;
  name: string;
  slug: string;
  url: string;
}

export interface VideoComment {
  id: string;
  author: string;
  authorUrl?: string;
  avatarUrl?: string;
  dateText: string;
  body: string;
  score: number;
}

export interface VideoDetail {
  id: number;
  title: string;
  url: string;
  posterUrl: string;
  durationText: string;
  durationSec: number;
  viewsText: string;
  addedText: string;
  ratingPct: number;
  votesCount: number;
  description: string;
  uploader: TaxonomyRef | null;
  categories: TaxonomyRef[];
  models: TaxonomyRef[];
  tags: TaxonomyRef[];
  qualities: VideoQuality[];
  timeline: TimelinePreviewConfig | null;
  isFavorited: boolean;
  isSubscribedUploader: boolean;
  comments: VideoComment[];
  relatedVideos: VideoCard[];
}

export interface TaxonomyItem {
  id: number | null;
  name: string;
  slug: string;
  url: string;
  thumbUrl?: string;
  videoCount?: number;
  ratingPct?: number;
  kind: TaxonomyKind;
}

export interface PaginationInfo {
  currentPage: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface CatalogQuery {
  feed: CatalogFeed;
  page?: number;
  query?: string;
  sortBy?: SortOption;
  tagIds?: string[];
  categoryIds?: string[];
  modelIds?: string[];
  playlistId?: number;
  taxonomySlug?: string;
  taxonomyKind?: 'tags' | 'categories' | 'models' | 'members';
}

export interface CatalogResult {
  items: VideoCard[];
  hiddenCount: number;
  totalRawCount: number;
  pagination: PaginationInfo;
  title: string;
  verificationRequired?: boolean;
}

export interface TaxonomyResult {
  items: TaxonomyItem[];
  pagination: PaginationInfo;
  verificationRequired?: boolean;
}

export interface AutocompleteSuggestion {
  id: string;
  title: string;
  dir: string;
  total?: number;
  kind: 'categories' | 'tags' | 'models' | 'channels' | 'search';
}

export interface FilterChip {
  id: number;
  label: string;
  slug?: string;
}

export interface HardFilterConfig {
  enabled: boolean;
  syncAccountFilters: boolean;
  blockedTags: FilterChip[];
  blockedCategories: FilterChip[];
  blockedModels: FilterChip[];
  blockedUploaderIds: number[];
  mutedKeywords: string[];
  minDurationSec: number;
  maxDurationSec: number;
  minRatingPct: number;
}

export interface AccountFilters {
  loggedIn: boolean;
  tags: number[];
  categories: number[];
  models: number[];
  uploaders: number[];
}

export interface R34VUserProfile {
  id: number;
  username: string;
  avatarUrl?: string;
  profileUrl?: string;
}

export interface AuthState {
  isAuthenticated: boolean;
  user: R34VUserProfile | null;
  accountFilters: AccountFilters;
  verificationRequired: boolean;
}

export interface PlaylistSummary {
  id: number;
  title: string;
  videosCount: number;
  containsVideo?: boolean;
  url: string;
  thumbUrl?: string;
}

export interface WatchHistoryEntry {
  videoId: number;
  title: string;
  url: string;
  thumbUrl: string;
  durationSec: number;
  positionSec: number;
  updatedAt: number;
}

export interface QueueItem {
  videoId: number;
  title: string;
  url: string;
  thumbUrl: string;
  durationText: string;
  durationSec: number;
}

export type DownloadStatus = 'queued' | 'downloading' | 'completed' | 'failed' | 'cancelled';

export interface DownloadTask {
  id: string;
  videoId: number;
  title: string;
  qualityLabel: string;
  url: string;
  pageUrl: string;
  thumbUrl: string;
  fileName: string;
  destPath: string;
  status: DownloadStatus;
  receivedBytes: number;
  totalBytes: number;
  speedBps: number;
  etaSeconds: number;
  error?: string;
  createdAt: number;
}

export interface OfflineVideoItem {
  videoId: number;
  title: string;
  pageUrl: string;
  filePath: string;
  mediaUrl: string;
  posterPath?: string;
  posterUrl: string;
  qualityLabel: string;
  fileSizeBytes: number;
  durationSec: number;
  durationText: string;
  tags: string[];
  categories: string[];
  models: string[];
  downloadedAt: number;
}

export interface AdBlockRecord {
  url: string;
  domain: string;
  reason: string;
  timestamp: number;
}

export interface AdBlockStats {
  enabled: boolean;
  engineReady: boolean;
  blockedRequests: number;
  blockedPopups: number;
  blockedNavigations: number;
  recentBlocked: AdBlockRecord[];
}

export interface AppSettings {
  downloadsDir: string;
  preferredQuality: string;
  autoplayNext: boolean;
  defaultLoop: boolean;
  defaultVolume: number;
  defaultSpeed: number;
  adBlockEnabled: boolean;
  sfwBlurThumbnails: boolean;
  accentPreset: AccentPreset;
  privacyPinEnabled: boolean;
  maxConcurrentDownloads: number;
  bossKeyEnabled: boolean;
  /** Use FFmpeg (system or app-managed download) for playback when it helps. */
  ffmpegEnabled: boolean;
}

export interface ManagedToolStatus {
  available: boolean;
  version: string | null;
  source: 'managed' | 'system' | null;
  binaryPath: string | null;
}

export type FfmpegStatus = ManagedToolStatus;

export interface CacheStats {
  entries: number;
  bytes: number;
}

export interface ToolDownloadProgress {
  phase: 'download' | 'extract' | 'done' | 'error';
  receivedBytes: number;
  totalBytes: number | null;
  message?: string;
}

export interface R34VAPI {
  platform: 'electron';
  getCatalog(query: CatalogQuery): Promise<CatalogResult>;
  getVideoDetail(videoUrlOrId: string | number): Promise<VideoDetail>;
  getTaxonomies(kind: 'categories' | 'tags' | 'models', page?: number, sortBy?: string): Promise<TaxonomyResult>;
  autocomplete(kind: 'categories' | 'tags' | 'models' | 'search', term: string): Promise<AutocompleteSuggestion[]>;
  resolveStreamUrl(url: string): Promise<string>;
  prepareStream(req: {
    videoId: number;
    qualityLabel: string;
    streamUrl: string;
    pageUrl?: string;
  }): Promise<string>;

  getAuthState(): Promise<AuthState>;
  refreshAuthState(): Promise<AuthState>;
  login(username: string, password: string): Promise<AuthState>;
  logout(): Promise<AuthState>;
  openAuthWindow(): Promise<AuthState>;
  syncAccountFilters(): Promise<AccountFilters>;
  getAccountVideos(tab: 'favorites' | 'history' | 'subscriptions', page?: number): Promise<CatalogResult>;
  getAccountPlaylists(): Promise<PlaylistSummary[]>;
  getPlaylistVideos(playlistId: number, page?: number): Promise<CatalogResult>;
  getVideoPlaylists(videoId: number): Promise<PlaylistSummary[]>;

  rateVideo(videoId: number, like: boolean): Promise<{ ok: boolean; message?: string }>;
  toggleFavorite(videoId: number, add: boolean): Promise<{ ok: boolean }>;
  togglePlaylistVideo(videoId: number, playlistId: number, add: boolean): Promise<{ ok: boolean }>;
  toggleSubscribe(kind: 'model' | 'user' | 'category', targetId: number, subscribe: boolean): Promise<{ ok: boolean }>;
  postComment(videoId: number, comment: string): Promise<{ ok: boolean; message?: string }>;

  getHardFilter(): Promise<HardFilterConfig>;
  setHardFilter(config: HardFilterConfig): Promise<HardFilterConfig>;

  getSettings(): Promise<AppSettings>;
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  pickDownloadsDir(): Promise<string | null>;

  getDownloads(): Promise<DownloadTask[]>;
  startDownload(req: {
    videoId: number;
    title: string;
    qualityLabel: string;
    url: string;
    pageUrl: string;
    thumbUrl: string;
    durationSec: number;
    durationText: string;
    tags: string[];
    categories: string[];
    models: string[];
  }): Promise<DownloadTask>;
  cancelDownload(taskId: string): Promise<void>;
  retryDownload(taskId: string): Promise<void>;
  getOfflineLibrary(): Promise<OfflineVideoItem[]>;
  deleteOfflineVideo(videoId: number): Promise<void>;

  getWatchHistory(): Promise<WatchHistoryEntry[]>;
  upsertWatchHistory(entry: WatchHistoryEntry): Promise<WatchHistoryEntry[]>;
  clearWatchHistory(): Promise<void>;

  getQueue(): Promise<QueueItem[]>;
  setQueue(items: QueueItem[]): Promise<QueueItem[]>;

  getAdBlockStats(): Promise<AdBlockStats>;
  getCacheStats(): Promise<CacheStats>;

  getFfmpegStatus(): Promise<FfmpegStatus>;
  downloadFfmpeg(): Promise<FfmpegStatus>;

  setPrivacyPin(pin: string | null): Promise<{ enabled: boolean }>;
  verifyPrivacyPin(pin: string): Promise<boolean>;

  windowControls: {
    minimize(): void;
    maximizeToggle(): void;
    close(): void;
    isMaximized(): Promise<boolean>;
    openExternal(url: string): Promise<void>;
  };

  subscribe(handlers: {
    onDownloads?: (tasks: DownloadTask[]) => void;
    onOfflineLibrary?: (items: OfflineVideoItem[]) => void;
    onAuthState?: (state: AuthState) => void;
    onAdBlockStats?: (stats: AdBlockStats) => void;
    onBossKey?: () => void;
    onLock?: () => void;
    onToolDownloadProgress?: (progress: ToolDownloadProgress) => void;
  }): () => void;
}

declare global {
  interface Window {
    r34v?: R34VAPI;
  }
}
