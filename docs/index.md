# R34V Player Documentation

<p class="hx-badges">
  <a href="https://github.com/HELIX-Origin-Dev/r34v-player/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/HELIX-Origin-Dev/r34v-player/ci.yml?branch=main&amp;label=CI&amp;style=plastic&amp;labelColor=090b12" alt="CI" height="22" /></a>
  <a href="https://r34v-player.helix-origin.club/"><img src="https://img.shields.io/github/actions/workflow/status/HELIX-Origin-Dev/r34v-player/pages.yml?branch=main&amp;label=Docs&amp;style=plastic&amp;labelColor=090b12" alt="Docs" height="22" /></a>
  <a href="https://github.com/HELIX-Origin-Dev/r34v-player/releases"><img src="https://img.shields.io/github/v/release/HELIX-Origin-Dev/r34v-player?display_name=tag&amp;label=Release&amp;style=plastic&amp;labelColor=090b12&amp;color=f43f5e" alt="Release" height="22" /></a>
  <a href="https://github.com/HELIX-Origin-Dev/r34v-player/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-38bdf8?style=plastic&amp;labelColor=090b12" alt="License: MIT" height="22" /></a>
</p>

Welcome to the official documentation for **R34V Player**, an ad-free cross-platform desktop (**Windows**, **macOS**, **Linux**) and mobile (**Android**) client for **[rule34video.com](https://rule34video.com/)** built by **HELIX Origin**.

## Preview

![R34V Player — Discover Catalog (SFW Blur Enabled)](./images/preview-discover-sfw.jpg)

<details>
<summary><strong>Show unblurred preview (NSFW 18+ video thumbnails)</strong></summary>

![R34V Player — Discover Catalog (Full Artwork)](./images/preview-discover-full.jpg)

</details>

## Highlights

- **Built-In AdShield:** Blocks first-party VAST pre-rolls, banner/popunder scripts, third-party adult ad networks (`@ghostery/adblocker-electron` EasyList + EasyPrivacy on desktop; native WebView request guard on Android), and hard-denies popups.
- **Progressive Stream Proxy (`r34v-media://stream/`):** Eliminates upstream CDN Range-request stalls by opening a single sequential `persist:r34v` buffer-to-disk stream with `Range` resume, automatic token refresh, and instant buffered scrubbing.
- **Enhanced Video Player:** Quality switcher (`2160p`–`360p`), hover timeline thumbnail previews, Loop + A-B segment loop, playback speed (`0.25x`–`2x`), frame-by-frame stepping, PiP, Theater mode, Fullscreen mode, Watch Queue autoplay, and watch history resume.
- **Two-Layer Hard Filtering:** Combines server-side `temp_skip_items` exclusions with strict local card removal across tags, categories, artists, keywords, duration bounds, and minimum rating—merged with your synced account filters.
- **Account Sync & Privacy Suite:** Favourites, playlists, subscriptions, ratings, comments, 1-click SFW blur, Boss Key, and salted PBKDF2 Launch PIN lock.
