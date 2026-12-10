# Contributing to R34V Player

Thank you for contributing to **R34V Player** by **HELIX Origin**.

## Architecture Guidelines

- Keep business logic modular and shared between Electron Main and Capacitor Android inside `shared/`.
- Use **Modular SCSS** (`*.module.scss`) with shared design tokens in `src/styles/_tokens.scss` and mixins in `src/styles/_mixins.scss`.
- Never `eval()` `flashvars` or block the Electron main thread with synchronous disk/crypto/HTML parsing—offload heavy tasks to `electron/workers/bgWorker.ts`.
- Keep Electron security defaults intact (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, strict CSP, `setWindowOpenHandler -> deny`, minimal permission allowlist).
- Maintain Android Scoped Storage compliance (`allowBackup="false"`, `usesCleartextTraffic="false"`, canonical path ownership checks).

## Local Checks

```bash
npm run check::type
npm run build::all
npm run test::unit
```
