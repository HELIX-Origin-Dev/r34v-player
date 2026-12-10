# Security Policy

## Reporting Vulnerabilities
Please report security issues privately via GitHub Security Advisories for `HELIX-Origin-Dev/r34v-player` rather than opening a public issue.

## Security Architecture
- **Electron Sandboxing:** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, strict CSP, deny-by-default `setPermissionRequestHandler`, and popup/navigation allowlists.
- **Credential & Session Protection:** Account session cookies stay in the isolated `persist:r34v` partition; optional vault metadata is encrypted with Electron `safeStorage` (`DPAPI` / Keychain / `libsecret`). Launch PINs use salted PBKDF2-SHA256 with constant-time comparison.
- **Android Storage & Transport:** Uses Scoped Storage (`ExternalFilesDir`), canonical path containment checks for file deletion, `cleartextTrafficPermitted="false"` in `network_security_config.xml`, and `allowMixedContent: false`.
