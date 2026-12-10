import { BrowserWindow, safeStorage, session } from 'electron';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { R34V_BASE_URL } from '../../shared/adblockRules';
import { isVerificationChallengeHtml } from '../../shared/urlHelpers';
import type { AccountFilters, AuthState, R34VUserProfile } from '../../shared/types';
import { parseLoginFormInWorker } from '../workers/workerClient';
import type { AdShieldService } from './adblocker';

export const R34V_PARTITION = 'persist:r34v';
export const R34V_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const EMPTY_FILTERS: AccountFilters = {
  loggedIn: false,
  tags: [],
  categories: [],
  models: [],
  uploaders: [],
};

interface VaultData {
  lastUsername?: string;
}

export class AuthService {
  private vaultFile: string;
  private adShield: AdShieldService;
  private appIcon?: string;
  private vaultHint: VaultData = {};
  private cachedCookieHeader = '';
  private sessionGuarded = false;
  private bgInitStarted = false;
  private vaultLoadPromise: Promise<void> | null = null;
  private user: R34VUserProfile | null = null;
  private accountFilters: AccountFilters = { ...EMPTY_FILTERS };
  private verificationRequired = false;
  private onStateChanged?: (state: AuthState) => void;

  constructor(
    vaultFile: string,
    adShield: AdShieldService,
    appIcon?: string,
    onStateChanged?: (state: AuthState) => void
  ) {
    this.vaultFile = vaultFile;
    this.adShield = adShield;
    this.appIcon = appIcon;
    this.onStateChanged = onStateChanged;
  }

  setAppIcon(iconPath?: string): void {
    this.appIcon = iconPath;
  }

  initBackground(): void {
    if (this.bgInitStarted) return;
    this.bgInitStarted = true;
    this.getSession();
    void this.ensureVaultLoaded();
    void this.refreshCookieCache();
    void this.refreshState();
  }

  getSession() {
    const sess = session.fromPartition(R34V_PARTITION);
    if (!this.sessionGuarded) {
      this.sessionGuarded = true;
      sess.setPermissionRequestHandler((_wc, _perm, callback) => callback(false));
      sess.setPermissionCheckHandler(() => false);
      this.adShield.attachToSession(sess, () => this.getCookieHeaderSync());
      sess.cookies.on('changed', () => {
        void this.refreshCookieCache();
      });
    }
    return sess;
  }

  private ensureVaultLoaded(): Promise<void> {
    if (!this.vaultLoadPromise) {
      this.vaultLoadPromise = this.loadVaultHint();
    }
    return this.vaultLoadPromise;
  }

  getCookieHeaderSync(): string {
    return this.cachedCookieHeader;
  }

  async refreshCookieCache(): Promise<string> {
    try {
      const cookies = await this.getSession().cookies.get({ url: R34V_BASE_URL });
      this.cachedCookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    } catch {
      // ignore transient cookie read failures
    }
    return this.cachedCookieHeader;
  }

  async getCookieHeader(): Promise<string> {
    if (this.cachedCookieHeader) return this.cachedCookieHeader;
    return this.refreshCookieCache();
  }

  private async loadVaultHint(): Promise<void> {
    try {
      const text = await fsp.readFile(this.vaultFile, 'utf8');
      const parsed = JSON.parse(text) as { encrypted: boolean; data: string };
      const raw =
        parsed.encrypted && safeStorage.isEncryptionAvailable()
          ? safeStorage.decryptString(Buffer.from(parsed.data, 'base64'))
          : Buffer.from(parsed.data, 'base64').toString('utf8');
      this.vaultHint = JSON.parse(raw) as VaultData;
    } catch {
      this.vaultHint = {};
    }
  }

  private saveVaultHint(data: VaultData): void {
    this.vaultHint = data;
    const json = JSON.stringify(data);
    const payload =
      safeStorage.isEncryptionAvailable()
        ? { encrypted: true, data: safeStorage.encryptString(json).toString('base64') }
        : { encrypted: false, data: Buffer.from(json, 'utf8').toString('base64') };
    void fsp
      .mkdir(path.dirname(this.vaultFile), { recursive: true })
      .then(() => fsp.writeFile(this.vaultFile, JSON.stringify(payload, null, 2), 'utf8'))
      .catch(() => {});
  }

  setVerificationRequired(required: boolean): void {
    if (this.verificationRequired !== required) {
      this.verificationRequired = required;
      this.emitState();
    }
  }

  getState(): AuthState {
    return {
      isAuthenticated: Boolean(this.user && this.user.id > 0),
      user: this.user,
      accountFilters: { ...this.accountFilters },
      verificationRequired: this.verificationRequired,
    };
  }

  private emitState(): void {
    this.onStateChanged?.(this.getState());
  }

  private async fetchWithSession(url: string, init?: RequestInit): Promise<Response> {
    const sess = this.getSession();
    this.adShield.attachToSession(sess, () => this.getCookieHeaderSync());
    return sess.fetch(url, {
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(20_000),
      headers: {
        'User-Agent': R34V_USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: `${R34V_BASE_URL}/`,
        ...(init?.headers || {}),
      },
    });
  }

  async refreshState(): Promise<AuthState> {
    try {
      const res = await this.fetchWithSession(
        `${R34V_BASE_URL}/?mode=async&format=json&action=js_user_status`,
        { headers: { 'X-Requested-With': 'XMLHttpRequest' } }
      );
      const text = await res.text();
      if (isVerificationChallengeHtml(text)) {
        this.verificationRequired = true;
        this.emitState();
        return this.getState();
      }

      this.verificationRequired = false;
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        parsed = null;
      }

      const id = Number.parseInt(String(parsed?.id ?? parsed?.user_id ?? '0'), 10);
      if (Number.isFinite(id) && id > 0) {
        const username = String(
          parsed?.username || parsed?.display_name || this.vaultHint.lastUsername || `Member #${id}`
        );
        this.user = {
          id,
          username,
          avatarUrl: parsed?.avatar ? String(parsed.avatar) : undefined,
          profileUrl: `${R34V_BASE_URL}/members/${id}/`,
        };
        await this.syncAccountFilters();
      } else {
        this.user = null;
        this.accountFilters = { ...EMPTY_FILTERS };
      }
      this.emitState();
      return this.getState();
    } catch {
      return this.getState();
    }
  }

  async syncAccountFilters(): Promise<AccountFilters> {
    try {
      const res = await this.fetchWithSession(`${R34V_BASE_URL}/my_filters.php`, {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const json = (await res.json()) as {
        status?: string;
        logged_in?: boolean;
        tags?: Array<number | string>;
        categories?: Array<number | string>;
        models?: Array<number | string>;
        uploaders?: Array<number | string>;
      };
      if (json && json.status === 'success' && json.logged_in) {
        const toNums = (arr?: Array<number | string>) =>
          (arr || []).map((x) => Number.parseInt(String(x), 10)).filter((n) => Number.isFinite(n) && n > 0);
        this.accountFilters = {
          loggedIn: true,
          tags: toNums(json.tags),
          categories: toNums(json.categories),
          models: toNums(json.models),
          uploaders: toNums(json.uploaders),
        };
      } else {
        this.accountFilters = { ...EMPTY_FILTERS };
      }
    } catch {
      // Keep prior filters on transient failure
    }
    this.emitState();
    return { ...this.accountFilters };
  }

  async login(username: string, password: string): Promise<AuthState> {
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      throw new Error('Username and password are required.');
    }

    const loginPageRes = await this.fetchWithSession(`${R34V_BASE_URL}/login/`);
    const loginHtml = await loginPageRes.text();
    if (isVerificationChallengeHtml(loginHtml)) {
      this.verificationRequired = true;
      this.emitState();
      throw new Error('Browser verification required. Please use Safe Browser Sign-In.');
    }

    const { csrfToken, hasCaptcha } = await parseLoginFormInWorker(loginHtml);
    if (hasCaptcha) {
      throw new Error('Login form requires captcha verification. Please use Safe Browser Sign-In.');
    }

    const body = new URLSearchParams({
      username: cleanUser,
      pass: password,
      remember_me: '1',
      action: 'login',
      email_link: `${R34V_BASE_URL}/email/`,
      redirect_to: '/',
      mode: 'async',
      format: 'json',
    });
    if (csrfToken) {
      body.set('remember_me_csrf_token', csrfToken);
    }

    const postRes = await this.fetchWithSession(`${R34V_BASE_URL}/login/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: body.toString(),
    });

    const postText = await postRes.text();
    let postJson: { status?: string; errors?: Array<{ message?: string }> } | null = null;
    try {
      postJson = JSON.parse(postText) as { status?: string; errors?: Array<{ message?: string }> };
    } catch {
      postJson = null;
    }

    if (postJson && postJson.status === 'failure') {
      const msg = postJson.errors?.map((e) => e.message).filter(Boolean).join(' ') || 'Invalid username or password.';
      throw new Error(msg);
    }

    this.saveVaultHint({ lastUsername: cleanUser });
    await this.refreshCookieCache();
    const nextState = await this.refreshState();
    if (!nextState.isAuthenticated) {
      throw new Error('Login did not establish an active session. Try Safe Browser Sign-In.');
    }
    return nextState;
  }

  async logout(): Promise<AuthState> {
    try {
      await this.fetchWithSession(`${R34V_BASE_URL}/logout/`);
    } catch {
      // ignore network errors during logout
    }
    await this.getSession().clearStorageData({ storages: ['cookies'] });
    this.cachedCookieHeader = '';
    this.user = null;
    this.accountFilters = { ...EMPTY_FILTERS };
    this.emitState();
    return this.getState();
  }

  async openAuthWindow(parent: BrowserWindow | null): Promise<AuthState> {
    const sess = this.getSession();
    this.adShield.attachToSession(sess, () => this.getCookieHeaderSync());

    await new Promise<void>((resolve) => {
      const win = new BrowserWindow({
        width: 560,
        height: 700,
        parent: parent || undefined,
        modal: Boolean(parent),
        title: 'Sign In & Verification — R34V Player',
        icon: this.appIcon,
        autoHideMenuBar: true,
        backgroundColor: '#090b12',
        webPreferences: {
          partition: R34V_PARTITION,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          webSecurity: true,
        },
      });

      this.adShield.guardBrowserWindow(win);
      win.webContents.setUserAgent(R34V_USER_AGENT);

      let settled = false;
      const finish = () => {
        if (!settled) {
          settled = true;
          if (!win.isDestroyed()) win.close();
          resolve();
        }
      };

      const checkIfLoggedIn = async () => {
        if (settled || win.isDestroyed()) return;
        try {
          const url = win.webContents.getURL();
          if (url.startsWith(R34V_BASE_URL) && !url.includes('/login')) {
            const state = await this.refreshState();
            if (state.isAuthenticated) {
              finish();
            }
          }
        } catch {
          // ignore
        }
      };

      win.webContents.on('did-finish-load', () => {
        void checkIfLoggedIn();
      });

      win.on('closed', () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      });

      void win.loadURL(`${R34V_BASE_URL}/login/`);
    });

    await this.refreshCookieCache();
    return this.refreshState();
  }
}
