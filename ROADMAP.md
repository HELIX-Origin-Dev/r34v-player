# Roadmap

This roadmap tracks feature milestones for **R34V Player** by **HELIX Origin**. Version numbers are assigned only at release time.

## Milestone 1 — Live Site Research, Core Parsers & Hard-Filter Engine

- [x] Research `rule34video.com` KVS endpoints, DOM card attributes (`data-ft`, `data-fc`, `data-fm`, `data-fu`), `flashvars` MP4 sources, CDN `302` redirect + `Referer` requirements, and ad/VAST/popunder networks.
- [x] Pure TypeScript Cheerio parsers (`shared/r34vParser.ts`) and safe `parseFlashvars` (zero `eval()`).
- [x] Two-layer Hard-Filter engine (`shared/hardFilter.ts`): server-side `temp_skip_items` query shaping + complete client-side card removal merged with account filters.
- [x] Unit test suite (`tests/r34vParser.test.mjs`) and read-only live integration smoke check (`scripts/check/live-smoke.mjs`).

## Milestone 2 — Ad-Free Desktop App, Enhanced Video Player & Background Workers

- [x] Non-blocking Electron main process with `worker_threads` background worker (`electron/workers/bgWorker.ts`) for HTML parsing, hard-filtering, PBKDF2 PIN crypto, and owned file deletion.
- [x] Progressive local buffer-to-disk stream proxy (`electron/services/streamProxy.ts` over `r34v-media://stream/<key>`) eliminating `boomio-cdn.com` Range-request stalls, with automatic retry & fresh `flashvars` token refresh.
- [x] Built-in AdShield (`@ghostery/adblocker-electron` with disk cache + observed VAST/popunder domain blocklist + popup killer + CDN `Referer`/UA header injection).
- [x] Enhanced Video Player (`src/components/video/EnhancedVideoPlayer.tsx`): quality switcher (`2160p`–`360p`), hover timeline thumbnail previews, Loop & A-B segment loop, playback speed (`0.25x`–`2x`), frame-by-frame stepping, PiP, Theater mode, Fullscreen, keyboard shortcuts, Watch Queue autoplay, and watch history resume.
- [x] Offline MP4 Download Manager + local `r34v-media://` Range-streaming Offline Library.
- [x] Account integration (`persist:r34v` session, direct login + ad-blocked Safe Browser Sign-In / DDoS-Guard verification window, favourites, playlists, subscriptions, ratings, comments, `/my_filters.php` sync).
- [x] Privacy Suite: 1-click SFW thumbnail blur, Global Boss Key (`Ctrl/Cmd+Shift+B`), and salted PBKDF2 Launch PIN lock.
- [x] Verify live rendered UI, streaming playback, Theater mode, and Fullscreen mode in Electron `--dev` and production builds.
- [ ] Verify authenticated account mutations (`/login/`, `/my_filters.php`, `/my_playlists.php`, favourites, ratings, comments) with live credentials.

## Milestone 3 — Android Support (Capacitor 9)

- [x] Capacitor Android bridge (`src/platform/capacitorBridge.ts`) and native Java plugin (`MainActivity.java`, `R34VNativePlugin.java`, `SafeAuthActivity.java`) with Scoped Storage downloads, CDN redirect resolution, and WebView ad-domain blocking.
- [x] Initialize Capacitor Android project (`capacitor add android`), restore custom native Android sources, configure `android/app/build.gradle`, and verify `npm run build::android::sync`.
- [ ] Compile Android APK (`npm run build::package::android`) and test on Android device/emulator.

## Milestone 4 — Brand Kit, Documentation, Portal & Packaging

- [x] Complete `.github/branding/` kit (`logo/`, `banners/`, `social/`, `README.md`), `.github/social-preview.png`, installer artwork (`build/installer/`), and README SFW/NSFW previews.
- [x] Modular mdBook documentation (`docs/`), `book.toml`, `docs/CNAME` (`r34v-player.helix-origin.club`), `docs/health`, community health files (`CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`), and GitHub Actions workflows (`ci.yml`, `pages.yml`, `release.yml`, `cleanup-runs.yml`).
- [x] Cloudflare subdomain (`r34v-player.helix-origin.club`) and `/health` endpoint configured; flagship entry registered in `HELIX-Origin-Dev.github.io` and `HELIX-Origin-Dev/.github` profile.
- [x] Multi-OS packaging & signing verification (Windows NSIS/Portable, macOS DMG/ZIP, Linux AppImage/DEB, Android APK) via CI and local signed Windows verification, plus `mdbook build` deployment check on GitHub Pages.

## Milestone 5 — Search, Download Manager & QoL Polish

- [ ] **Download manager improvements:** Add a clear-history action to remove completed, failed, and cancelled download entries, plus additional improvements such as open file / reveal in folder actions, pause/resume controls, persistent queue state across restarts, and bulk retry/clear actions.
- [ ] **Search improvements:** Polish search query handling and fix issues with spaces, multi-word phrases, and special search terms against `rule34video.com` search endpoints and autocomplete.
- [ ] **QoL improvements & polish:** UI and UX refinements across pages, video player controls, navigation ergonomics, and keyboard/accessibility polish.
