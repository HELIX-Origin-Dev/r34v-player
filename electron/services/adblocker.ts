import type { BrowserWindow, Session } from 'electron';
import path from 'node:path';
import { isAllowedNavigationUrl, isBlockedAdUrl, needsRule34Referer, R34V_BASE_URL } from '../../shared/adblockRules';
import type { AdBlockRecord, AdBlockStats } from '../../shared/types';
import { initAdblockEngineInWorker, matchAdblockInWorker } from '../workers/workerClient';
import { R34V_USER_AGENT } from './authService';

export class AdShieldService {
  private enabled = true;
  private blockedRequests = 0;
  private blockedPopups = 0;
  private blockedNavigations = 0;
  private recentBlocked: AdBlockRecord[] = [];
  private engineReady = false;
  private engineLoading = false;
  private cacheDir: string;
  private attachedSessions = new Set<Session>();
  private onUpdate?: (stats: AdBlockStats) => void;

  constructor(cacheDir: string, onUpdate?: (stats: AdBlockStats) => void) {
    this.cacheDir = cacheDir;
    this.onUpdate = onUpdate;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.onUpdate?.(this.getStats());
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private record(url: string, domain: string, reason: string, kind: 'request' | 'popup' | 'navigation'): void {
    if (kind === 'request') this.blockedRequests++;
    else if (kind === 'popup') this.blockedPopups++;
    else this.blockedNavigations++;

    const entry: AdBlockRecord = {
      url,
      domain: domain || 'unknown',
      reason,
      timestamp: Date.now(),
    };
    this.recentBlocked = [entry, ...this.recentBlocked.filter((r) => r.domain !== entry.domain)].slice(0, 20);
    this.onUpdate?.(this.getStats());
  }

  isUrlBlocked(url: string): { blocked: boolean; domain: string; reason: string } {
    if (!this.enabled) return { blocked: false, domain: '', reason: '' };
    if (
      url.startsWith('http://localhost:') ||
      url.startsWith('http://127.0.0.1:') ||
      url.startsWith('file://') ||
      url.startsWith('r34v-media://')
    ) {
      return { blocked: false, domain: '', reason: '' };
    }
    return isBlockedAdUrl(url);
  }

  recordPopupBlocked(url: string): void {
    let domain = 'popup';
    try {
      domain = new URL(url).hostname || 'popup';
    } catch {
      // ignore
    }
    this.record(url, domain, 'window.open denied', 'popup');
  }

  recordNavigationBlocked(url: string): void {
    let domain = 'navigation';
    try {
      domain = new URL(url).hostname || 'navigation';
    } catch {
      // ignore
    }
    this.record(url, domain, 'disallowed navigation', 'navigation');
  }

  /**
   * Loads and caches EasyList/EasyPrivacy off the main Electron UI thread inside bgWorker.
   * Should be deferred until after the initial main window has finished rendering.
   */
  async startEngineLoad(): Promise<void> {
    if (this.engineReady || this.engineLoading) return;
    this.engineLoading = true;
    try {
      const cachePath = path.join(this.cacheDir, 'adblocker-engine.bin');
      const res = await initAdblockEngineInWorker(cachePath);
      this.engineReady = Boolean(res?.ready);
      this.onUpdate?.(this.getStats());
    } catch {
      // Custom blocklist remains active even if worker list load fails
    } finally {
      this.engineLoading = false;
    }
  }

  attachToSession(sess: Session, getCookieHeaderSync?: () => string): void {
    if (this.attachedSessions.has(sess)) return;
    this.attachedSessions.add(sess);

    sess.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
      if (!this.enabled) {
        callback({ cancel: false });
        return;
      }
      if (
        details.url.startsWith('http://localhost:') ||
        details.url.startsWith('http://127.0.0.1:') ||
        details.url.startsWith('file://') ||
        details.url.startsWith('r34v-media://')
      ) {
        callback({ cancel: false });
        return;
      }

      const custom = this.isUrlBlocked(details.url);
      if (custom.blocked) {
        this.record(details.url, custom.domain, custom.reason, 'request');
        callback({ cancel: true });
        return;
      }

      // Skip worker EasyList IPC for first-party site & CDN media hosts already vetted above
      if (needsRule34Referer(details.url) || !this.engineReady) {
        callback({ cancel: false });
        return;
      }

      void matchAdblockInWorker(details.url, details.referrer || '', details.resourceType)
        .then((res) => {
          if (res.match) {
            let domain = '';
            try {
              domain = new URL(details.url).hostname;
            } catch {
              // ignore
            }
            this.record(details.url, domain, 'easylist', 'request');
            callback({ cancel: true });
          } else {
            callback({ cancel: false });
          }
        })
        .catch(() => {
          callback({ cancel: false });
        });
    });

    sess.webRequest.onBeforeSendHeaders(
      { urls: ['https://*.rule34video.com/*', 'https://rule34video.com/*', 'https://*.boomio-cdn.com/*'] },
      (details, callback) => {
        const headers = { ...details.requestHeaders };
        if (needsRule34Referer(details.url)) {
          if (!headers['Referer'] && !headers['referer']) {
            headers['Referer'] = `${R34V_BASE_URL}/`;
          }
          headers['User-Agent'] = R34V_USER_AGENT;
        }
        if (getCookieHeaderSync && !headers['Cookie'] && !headers['cookie']) {
          const cookie = getCookieHeaderSync();
          if (cookie) headers['Cookie'] = cookie;
        }
        callback({ requestHeaders: headers });
      }
    );
  }

  guardBrowserWindow(win: BrowserWindow): void {
    win.webContents.setWindowOpenHandler(({ url }) => {
      this.recordPopupBlocked(url);
      return { action: 'deny' };
    });

    win.webContents.on('will-navigate', (event, url) => {
      if (!isAllowedNavigationUrl(url)) {
        this.recordNavigationBlocked(url);
        event.preventDefault();
      }
    });
  }

  getStats(): AdBlockStats {
    return {
      enabled: this.enabled,
      engineReady: this.engineReady,
      blockedRequests: this.blockedRequests,
      blockedPopups: this.blockedPopups,
      blockedNavigations: this.blockedNavigations,
      recentBlocked: [...this.recentBlocked],
    };
  }
}
