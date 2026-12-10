# Changelog

All notable changes to **R34V Player** will be documented in this file.

## Unreleased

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
