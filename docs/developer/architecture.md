# Architecture & Security

## System Overview

```mermaid
flowchart LR
  UI["React 19 + Modular SCSS UI"] --> Bridge{"window.r34v"}
  Bridge -->|Desktop| Preload["Electron Preload (contextBridge)"]
  Bridge -->|Android| Cap["Capacitor Bridge + R34VNative Java"]
  Preload --> Main["Electron Main Process"]
  Main --> Worker["worker_threads (bgWorker)"]
  Main --> Proxy["StreamProxyService (r34v-media://stream)"]
  Main --> AdShield["AdShieldService (EasyList + Custom)"]
  Main --> Auth["AuthService (persist:r34v + safeStorage)"]
  Proxy --> Site["rule34video.com & boomio-cdn.com"]
  Auth --> Site
  Cap --> Site
```

## Non-Blocking & Background Worker Design

- **Instant In-Memory Startup:** `LocalStore` initializes defaults in memory and loads/persists JSON asynchronously; `BrowserWindow` is created immediately without blocking on disk or network I/O.
- **Dedicated `worker_threads` (`bgWorker.ts`):** Offloads Cheerio HTML parsing + hard-filtering, PBKDF2-SHA256 PIN hashing/verification, and owned offline file deletion off the Electron main event loop.
- **Progressive Buffer-to-Disk Streaming (`StreamProxyService`):** Opens a single sequential upstream connection per video/quality (avoiding `boomio-cdn.com` multi-connection Range stalls) and serves local `206 Partial Content` reads from a live tailing `ReadableStream`.

## Security Baselines

- **Electron:** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, strict CSP, `setWindowOpenHandler -> deny`, and `setPermissionRequestHandler` allowing only `'fullscreen'` on `mainWindow`.
- **Android:** `allowBackup="false"`, `usesCleartextTraffic="false"`, `network_security_config.xml` HTTPS-only, Scoped Storage (`ExternalFilesDir`), canonical path containment checks before file deletion, and `WebViewClient` ad-domain blocking.
