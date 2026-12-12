# Changelog

All notable changes to **R34V Player** will be documented in this file.

## [Unreleased]

## [0.3.0] - 2026-12-12

### Added
- **Dashboard (new home page):** Stat cards for watch history, Watch Queue, offline library (with total size), active downloads, AdShield blocks, and API cache entries/size; panels for Continue Watching (with resume progress), Up Next, active/recent downloads, and recent offline videos — all clickable through to playback or their sections. Discover remains one click away in the sidebar. The sidebar is consolidated with the dashboard's arrival: Browse is now Dashboard / Discover / Catalog (Top Rated and Most Popular remain reachable from Discover rows), and Categories/Tags/Artists collapse into a single Directory entry with in-page kind tabs.

## [0.2.0] - 2026-12-12

> **Breaking change:** the Android/Capacitor companion app has been removed; R34V Player is now desktop-only (Windows, macOS, Linux via Electron).

### Added
- **Back Navigation Restoration:** Opening a video and pressing Back now returns to the exact catalog/taxonomy/account page, sort order, and scroll position the user left, instead of resetting to page 1. Each history entry carries its own UI state.
- **Two-Tier API Cache:** Parsed catalog, video detail, taxonomy, and account results are cached in memory and persisted to disk (`PersistentCache`, per-resource memory/disk TTLs, LRU eviction, debounced atomic writes) in the Electron main process, keyed by request URL plus user/filter scope. Cache hits skip both network fetches and background-worker parsing; in-flight requests are deduplicated, verification responses are never cached, and mutations/filter changes invalidate the cache.
- **Optional FFmpeg Support:** Settings now detects a system FFmpeg (PATH or WinGet/Gyan install) or downloads an official build (BtbN GitHub releases with SHA-256 asset-digest verification on Windows/Linux, Evermeet on macOS) into the app cache. When enabled, streams Chromium cannot play (HEVC, VP9/AV1, AC-3 audio, …) are transcoded to fragmented MP4 by `StreamProxyService`, and completed downloads are faststart-remuxed for better seeking. All paths fall back to direct streaming when FFmpeg is unavailable, disabled, or fails.

### Removed
- **Android/Capacitor Companion:** Removed the unsupported Capacitor Android companion entirely (`android/`, Capacitor bridge/deps/scripts, Android CI/release jobs, and related docs). R34V Player is now desktop-only (Windows, macOS, Linux via Electron).

## [0.1.2] - 2026-12-11

### Fixed
- **Icon border gradient blend:** the app icon border now uses the org-standard full-frame gradient brush (`Rectangle(40, 40, 944, 944)` at 45°, cyan `#38BDF8` → indigo `#818CF8` at 52% → crimson `#F43F5E`) shared with the other HELIX apps, instead of a shorter point-to-point vector that tiled/wrapped and produced magenta/cyan discontinuities at the corners. Regenerated all icon sizes/containers, installer art, social cards, and banners from the corrected master, and `generate-icons.mjs` now also syncs the Android launcher mipmaps so they cannot drift from the desktop icon.

## [0.1.1] - 2026-12-10

### Fixed
- **Packaged Background Worker Resolution (`app.asar.unpacked`):** Bundled `electron/workers/bgWorker.ts` into a self-contained CommonJS file (`dist-electron/electron/workers/bgWorker.js`) via `esbuild` and scoped `asarUnpack` strictly to `bgWorker.js` so packaged installs resolve `shared/*` and `cheerio` without `Cannot find module '../../shared/hardFilter'`.
- **Non-Blocking Startup & Worker Offload (`cheerio` + EasyList + Cookies):** Split `shared/urlHelpers.ts` out from `shared/r34vParser.ts` and moved `parseLoginForm` into `bgWorker.js` so `cheerio` never loads on the Electron main thread, moved EasyList (`@ghostery/adblocker`) loading and third-party URL matching into `bgWorker.js`, deferred store hydration (`store.startHydration()`), Chromium `persist:r34v` partition setup (`auth.initBackground()`), and EasyList loading until after `createMainWindow()` and `did-finish-load`, replaced async cookie IPC lookups inside `webRequest.onBeforeSendHeaders` with an in-memory cached cookie snapshot, removed sync `fs.existsSync` from `workerClient.ts`, and added 20s fetch timeouts plus 30s worker RPC timeouts.
- **Launch PIN Persistence & Error Feedback:** Flushed Launch PIN updates immediately to disk (`store.setPrivacyPin`) and added loading/error feedback in the `SettingsPage` PIN form.
- **CSP, Navigation & Resilience Hardening:** Moved `'unsafe-inline'` / localhost dev CSP rules to a dev-only Vite plugin so production builds enforce strict `script-src 'self'`, restricted `file://` navigation strictly to the app's own `dist/index.html`, required `https://` in `isAllowedNavigationUrl`, added a React `ErrorBoundary` and bootstrap fallback UI, switched `AppContext` startup hydration to `Promise.allSettled`, fixed stale catalog race conditions in `useCatalog`, and fixed `StreamProxyService.enforceLruCap` file-count tracking.

## [0.1.0] - 2026-12-09

### Added
- **Cross-Platform App Architecture:** Built Electron 36 desktop (`Windows`, `macOS`, `Linux`) and Capacitor 9 Android companion (`Android 8+`) with React 19, Vite 6, TypeScript 5.8, and Modular SCSS.
- **Non-Blocking UI & Worker Engine:** Offloaded Cheerio DOM parsing, hard-filter evaluation, salted PBKDF2 PIN cryptography, and owned offline file deletion onto dedicated `worker_threads` (`electron/workers/bgWorker.ts`) with in-memory startup and async state persistence.
- **Built-In AdShield & CDN Header Guard:** Integrated `@ghostery/adblocker-electron` (disk-cached EasyList + EasyPrivacy) with curated VAST/popunder domain rules, popup blocking, and automatic `Referer` / `User-Agent` CDN injection on desktop and Android (`R34VNativePlugin`).
- **Progressive Stream Proxy (`r34v-media://stream/`):** Single sequential upstream buffer-to-disk streaming with HTTP `Range` recovery, automatic `403`/`410` `flashvars` token refresh, tailing `ReadableStream` seeking, and bounded LRU cache cleanup (`512 MB` / `12` files).
- **Enhanced Video Player:** Added quality switching (`360p`–`2160p`), hover timeline thumbnail previews, Loop + A-B segment loop markers, playback speed (`0.25x`–`2x`), frame-by-frame stepping, Picture-in-Picture, Theater Mode, Fullscreen Mode, keyboard shortcuts, Watch Queue autoplay, and watch history resume.
- **Two-Layer Hard Filtering:** Server-side `temp_skip_items` query exclusion combined with strict pre-render client removal across tags, categories, artists, title keywords, duration bounds, and minimum rating—plus account `/my_filters.php` sync.
- **Account Sync & Offline Library:** Direct credential login and ad-blocked Safe Browser Sign-In (`SafeAuthActivity` on Android), favorites, playlists, subscriptions, ratings, comments, concurrent `.mp4` download manager, and local Range-streaming Offline Library.
- **Privacy Suite:** One-click SFW thumbnail blur toggle, Global Boss Key (`Ctrl/Cmd+Shift+B`), and salted PBKDF2 Launch PIN lock.
- **Windows Maintenance Installer & Multi-OS Packaging:** Custom NSIS Update, Repair / Reinstall, and Uninstall maintenance dialog (`build/installer/installer.nsh`) preserving user data alongside macOS DMG/ZIP, Linux AppImage/DEB, Android APK workflows, branding kit, and mdBook documentation.
