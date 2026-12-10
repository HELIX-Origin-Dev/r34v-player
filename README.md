<p align="center">
  <img src=".github/branding/banners/readme-banner-1280x320.png" alt="R34V Player Banner" width="100%" />
</p>

# R34V Player

<p>
  <a href="https://github.com/HELIX-Origin-Dev/r34v-player/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/HELIX-Origin-Dev/r34v-player/ci.yml?branch=main&amp;label=CI&amp;style=plastic&amp;labelColor=090b12" alt="CI" height="22" /></a>
  <a href="https://r34v-player.helix-origin.club/"><img src="https://img.shields.io/github/actions/workflow/status/HELIX-Origin-Dev/r34v-player/pages.yml?branch=main&amp;label=Docs&amp;style=plastic&amp;labelColor=090b12" alt="Docs" height="22" /></a>
  <a href="https://github.com/HELIX-Origin-Dev/r34v-player/releases"><img src="https://img.shields.io/github/v/release/HELIX-Origin-Dev/r34v-player?display_name=tag&amp;label=Release&amp;style=plastic&amp;labelColor=090b12&amp;color=f43f5e" alt="Release" height="22" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38bdf8?style=plastic&amp;labelColor=090b12" alt="License: MIT" height="22" /></a>
</p>

Ad-free cross-platform desktop & Android client with an enhanced HTML5 video player, progressive stream proxy, two-layer hard-filtering, account sync, and offline MP4 library for **rule34video.com** built by **HELIX Origin**.

- **Documentation:** [r34v-player.helix-origin.club](https://r34v-player.helix-origin.club/)
- **HELIX Origin Portal:** [www.helix-origin.club](https://www.helix-origin.club/)
- **Brand Kit:** [.github/branding/README.md](.github/branding/README.md)

---

> **18+ Content & Affiliation Notice:** R34V Player is an independent, unofficial client for `rule34video.com` (an adult website). It is not affiliated with, endorsed by, or maintained by rule34video.com. Intended strictly for adults (`18+`) in jurisdictions where such content is legal.

## Preview

**Safe-for-Work Blur Mode (Default):**

![R34V Player Discover View (SFW Blur Enabled)](./docs/images/preview-discover-sfw.jpg)

<details>
<summary>Show Unblurred Desktop Preview (18+ NSFW)</summary>

<p align="center">
  <img src="./docs/images/preview-discover-full.jpg" alt="R34V Player Discover View (Unblurred)" width="100%" />
</p>

</details>

---

## Core Capabilities

- **Supported Platforms:** Windows (signed NSIS Setup & Portable), macOS (DMG & ZIP), Linux (AppImage & DEB), and Android 8+ (Capacitor 9 APK; **no iOS**).
- **Non-Blocking Native Architecture:** Offloads Cheerio DOM parsing, hard-filter evaluation, salted PBKDF2 PIN cryptography, and file cleanup onto `worker_threads` so the UI renders immediately without blocking.
- **Built-In AdShield & Anti-Popunder Engine:** Combines `@ghostery/adblocker-electron` with curated popunder, VAST preroll, and telemetry rules plus automatic `Referer` / `User-Agent` CDN header injection.
- **Progressive Stream Proxy (`r34v-media://stream/`):** Eliminates choppy direct CDN playback via single-stream sequential upstream fetching with HTTP `Range` recovery, automatic `403`/`410` URL refresh, and bounded LRU disk caching (`512 MB` / `12` files).
- **Enhanced Video Player:** Quality switcher (`360p`–`2160p`), timeline sprite/hover scrub previews, Loop + A-B loop markers, playback speed (`0.25x`–`4x`), frame stepping, Picture-in-Picture, Theater Mode, Fullscreen, Watch Queue drawer, and automatic resume history.
- **Two-Layer Hard Filtering:** Configure hidden categories, tags, artists, title keywords, and duration ranges locally and sync with your site filters (`/my_filters.php`). Filtered items are removed during parse before reaching React state.
- **Account & Safe Browser Sign-In:** Direct credential login or sandboxed `SafeBrowserWindow` sign-in for DDoS-Guard challenges, syncing Favourites, Playlists, Subscriptions, Likes/Dislikes, and Comments.
- **Offline Library & Privacy Suite:** Direct `.mp4` download manager, local offline playback without network, Safe-for-Work thumbnail blur toggle, Boss Key panic overlay, and salted PBKDF2 PIN lock.

---

## Documentation & Links

- **Documentation Handbook:** [r34v-player.helix-origin.club](https://r34v-player.helix-origin.club/)
- **Project Roadmap:** [ROADMAP.md](./ROADMAP.md)
- **Brand Kit:** [.github/branding/README.md](./.github/branding/README.md)
- **Changelog:** [CHANGELOG.md](./CHANGELOG.md)
- **Security Policy:** [SECURITY.md](./SECURITY.md)

---

## Development & Build Scripts

Requires **Node.js 24+** (`npm`) and optionally **Java 21 + Android SDK** for compiling Android APKs locally.

```bash
# Install dependencies and verify Electron binary
npm install
npm run setup::electron

# Run Electron + Vite hot-reload dev environment
npm run dev::start

# Typecheck, build Electron + Vite bundles, and run unit tests
npm run check::type
npm run build::all
npm run test::unit

# Regenerate branding icons, installer art, and social previews
npm run assets::icons
npm run assets::installer
npm run assets::social

# Sync Capacitor web bundle & launcher icons to Android
npm run build::android::sync

# Package platform installers / APK into release/
npm run build::package::win
npm run build::package::mac
npm run build::package::linux
npm run build::package::android
```

Or use the one-step release packaging wrappers (runs typecheck, build, and packaging with timestamped progress logs in `logs/`):

- **Windows (CMD / PowerShell):** `scripts\release\package-win.bat [path\to\signing.env]` or `scripts\release\package-win.ps1 [-SigningEnv <path>]`
- **macOS (bash):** `./scripts/release/package-mac.sh`
- **Linux (bash):** `./scripts/release/package-linux.sh`
- **Android APK:** `scripts\release\package-android.bat [debug|release]`, `scripts\release\package-android.ps1 [-Variant debug|release]`, or `./scripts/release/package-android.sh`

---

## Project Structure

- `shared/` — Platform-neutral KVS parser, hard-filter engine, adblock rule definitions, formatting helpers, and shared IPC/catalog types.
- `electron/` — Electron main process, `worker_threads` background worker (`electron/workers/`), `r34v-media://` stream proxy, AdShield, Auth/API client, Download Manager, and context-isolated `preload.ts`.
- `src/` — React 19 UI, Modular SCSS design system, `EnhancedVideoPlayer`, Watch Queue drawer, Privacy overlays, and multi-page routes (`src/pages/`).
- `src/platform/` — Unified platform bridge routing seamlessly between Electron IPC and Capacitor (`R34VNativePlugin`).
- `android/` — Capacitor 9 Android project with custom `SafeAuthActivity`, `R34VNativePlugin`, and HTTPS-enforced `network_security_config.xml`.
- `docs/` — mdBook documentation handbook deployed via GitHub Pages to [r34v-player.helix-origin.club](https://r34v-player.helix-origin.club/).

---

## License

Licensed under the [MIT License](./LICENSE).
