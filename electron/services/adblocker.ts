import type { BrowserWindow, Session } from 'electron';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ElectronBlocker, Request } from '@ghostery/adblocker-electron';
import { isAllowedNavigationUrl, isBlockedAdUrl, needsRule34Referer, R34V_BASE_URL } from '../../shared/adblockRules';
import type { AdBlockRecord, AdBlockStats } from '../../shared/types';
import { R34V_USER_AGENT } from './authService';

export class AdShieldService {
  private enabled = true;
  private blockedRequests = 0;
  private blockedPopups = 0;
  private blockedNavigations = 0;
  private recentBlocked: AdBlockRecord[] = [];
  private blocker: ElectronBlocker | null = null;
  private blockerLoading = false;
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
    if (url.startsWith('http://localhost:') || url.startsWith('http://127.0.0.1:')) {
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

  private async loadEngineInBackground(): Promise<void> {
    if (this.blocker || this.blockerLoading) return;
    this.blockerLoading = true;
    try {
      await fsp.mkdir(this.cacheDir, { recursive: true });
      const cachePath = path.join(this.cacheDir, 'adblocker-engine.bin');
      this.blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
        path: cachePath,
        read: fsp.readFile,
        write: fsp.writeFile,
      });
      this.onUpdate?.(this.getStats());
    } catch {
      // Custom domain blocklist remains active without remote list
    } finally {
      this.blockerLoading = false;
    }
  }

  attachToSession(sess: Session, getCookieHeader?: () => Promise<string>): void {
    if (this.attachedSessions.has(sess)) return;
    this.attachedSessions.add(sess);

    sess.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
      if (!this.enabled) {
        callback({ cancel: false });
        return;
      }
      if (details.url.startsWith('http://localhost:') || details.url.startsWith('http://127.0.0.1:')) {
        callback({ cancel: false });
        return;
      }

      const custom = this.isUrlBlocked(details.url);
      if (custom.blocked) {
        this.record(details.url, custom.domain, custom.reason, 'request');
        callback({ cancel: true });
        return;
      }

      if (this.blocker) {
        try {
          const req = Request.fromRawDetails({
            url: details.url,
            sourceUrl: details.referrer || '',
            type: details.resourceType,
          });
          if (this.blocker.match(req).match) {
            let domain = '';
            try {
              domain = new URL(details.url).hostname;
            } catch {
              // ignore
            }
            this.record(details.url, domain, 'easylist', 'request');
            callback({ cancel: true });
            return;
          }
        } catch {
          // ignore parser error
        }
      }

      callback({ cancel: false });
    });

    sess.webRequest.onBeforeSendHeaders(
      { urls: ['https://*.rule34video.com/*', 'https://rule34video.com/*', 'https://*.boomio-cdn.com/*'] },
      async (details, callback) => {
        const headers = { ...details.requestHeaders };
        if (needsRule34Referer(details.url)) {
          if (!headers['Referer'] && !headers['referer']) {
            headers['Referer'] = `${R34V_BASE_URL}/`;
          }
          headers['User-Agent'] = R34V_USER_AGENT;
        }
        if (getCookieHeader && !headers['Cookie'] && !headers['cookie']) {
          try {
            const cookie = await getCookieHeader();
            if (cookie) headers['Cookie'] = cookie;
          } catch {
            // ignore
          }
        }
        callback({ requestHeaders: headers });
      }
    );

    void this.loadEngineInBackground();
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
      engineReady: Boolean(this.blocker),
      blockedRequests: this.blockedRequests,
      blockedPopups: this.blockedPopups,
      blockedNavigations: this.blockedNavigations,
      recentBlocked: [...this.recentBlocked],
    };
  }
}
