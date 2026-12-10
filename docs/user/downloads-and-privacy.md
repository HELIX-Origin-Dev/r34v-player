# Offline Library & Privacy

## Offline MP4 Downloads

Click **Download** on any video page and pick your preferred quality (`2160p`–`360p`) with displayed file sizes.

- **Desktop:** Downloads stream concurrently to your configured local folder (default `%LOCALAPPDATA%\R34V Player\Downloads` on Windows) and play offline with full seeking via `r34v-media://local/<videoId>`.
- **Android:** Downloads save into app-scoped `ExternalFilesDir(DIRECTORY_MOVIES)/R34V` with zero legacy external-storage permissions.

## Privacy Suite

- **1-Click SFW Thumbnail Blur:** Instantly blurs thumbnails across cards, queue items, and offline library entries.
- **Global Boss Key (`Ctrl+Shift+B` / `Cmd+Shift+B`):** Hides the desktop window and activates a neutral diagnostics screen.
- **Salted PBKDF2 Launch PIN:** Protects app startup with 120,000-iteration PBKDF2-SHA256 verification (computed in a background worker thread on desktop or Web Crypto on Android).
