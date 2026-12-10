import React, { useState } from 'react';
import type { AccentPreset } from '@shared/types';
import { useApp } from '@/context/AppContext';
import styles from './Pages.module.scss';

const ACCENTS: AccentPreset[] = ['sky', 'indigo', 'crimson', 'emerald'];
const QUALITIES = ['2160p', '1080p', '720p', '480p', '360p'];

const Toggle: React.FC<{ on: boolean; onClick: () => void }> = ({ on, onClick }) => (
  <button type="button" className={`${styles.switch} ${on ? styles.on : ''}`} onClick={onClick} />
);

export const SettingsPage: React.FC = () => {
  const { api, settings, updateSettings, adblockStats, notify } = useApp();
  const [pin, setPin] = useState('');
  const [pinSaving, setPinSaving] = useState(false);

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <h1>Settings</h1>
      </div>

      <div className={styles.card}>
        <div className={styles.label}>AdShield</div>
        <div className={styles.row}>
          <div className={styles.hint}>
            {adblockStats.blockedRequests} requests · {adblockStats.blockedPopups} popups ·{' '}
            {adblockStats.blockedNavigations} navigations blocked
            {adblockStats.engineReady ? ' · EasyList active' : ' · EasyList loading'}
          </div>
          <Toggle on={settings.adBlockEnabled} onClick={() => void updateSettings({ adBlockEnabled: !settings.adBlockEnabled })} />
        </div>
        {adblockStats.recentBlocked.length > 0 && (
          <div className={styles.chips}>
            {adblockStats.recentBlocked.slice(0, 10).map((r) => (
              <span key={`${r.domain}-${r.timestamp}`} className={styles.chip} title={r.reason}>
                {r.domain}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className={styles.card}>
        <div className={styles.label}>Playback</div>
        <div className={styles.row}>
          <span>Preferred quality</span>
          <select
            className={styles.select}
            value={settings.preferredQuality}
            onChange={(e) => void updateSettings({ preferredQuality: e.target.value })}
          >
            {QUALITIES.map((q) => (
              <option key={q}>{q}</option>
            ))}
          </select>
        </div>
        <div className={styles.row}>
          <span>Autoplay next in Watch Queue</span>
          <Toggle on={settings.autoplayNext} onClick={() => void updateSettings({ autoplayNext: !settings.autoplayNext })} />
        </div>
        <div className={styles.row}>
          <span>Loop videos by default</span>
          <Toggle on={settings.defaultLoop} onClick={() => void updateSettings({ defaultLoop: !settings.defaultLoop })} />
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.label}>Privacy</div>
        <div className={styles.row}>
          <span>SFW thumbnail blur</span>
          <Toggle
            on={settings.sfwBlurThumbnails}
            onClick={() => void updateSettings({ sfwBlurThumbnails: !settings.sfwBlurThumbnails })}
          />
        </div>
        {api.platform === 'electron' && (
          <div className={styles.row}>
            <span>Boss Key (Ctrl/Cmd+Shift+B)</span>
            <Toggle on={settings.bossKeyEnabled} onClick={() => void updateSettings({ bossKeyEnabled: !settings.bossKeyEnabled })} />
          </div>
        )}
        <div className={styles.row}>
          <span>Launch PIN {settings.privacyPinEnabled ? '(enabled)' : '(off)'}</span>
          <form
            className={styles.toolbar}
            onSubmit={async (e) => {
              e.preventDefault();
              if (pinSaving) return;
              const clean = pin.trim();
              if (!clean && !settings.privacyPinEnabled) return;
              setPinSaving(true);
              try {
                await api.setPrivacyPin(clean || null);
                const s = await api.getSettings();
                await updateSettings({ privacyPinEnabled: s.privacyPinEnabled });
                notify(clean ? 'Launch PIN saved' : 'Launch PIN removed', 'success');
                setPin('');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Failed to update Launch PIN', 'error');
              } finally {
                setPinSaving(false);
              }
            }}
          >
            <input
              className={styles.input}
              type="password"
              inputMode="numeric"
              placeholder="New PIN"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
            />
            <button
              type="submit"
              className={styles.btn}
              disabled={pinSaving || (!pin.trim() && !settings.privacyPinEnabled)}
            >
              {pinSaving ? 'Saving...' : pin.trim() ? 'Set PIN' : 'Remove PIN'}
            </button>
          </form>
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.label}>Downloads</div>
        <div className={styles.row}>
          <span className={styles.hint} style={{ wordBreak: 'break-all' }}>
            {settings.downloadsDir}
          </span>
          {api.platform === 'electron' && (
            <button type="button" className={styles.btn} onClick={() => void api.pickDownloadsDir().then(() => api.getSettings().then((s) => updateSettings({ downloadsDir: s.downloadsDir })))}>
              Change…
            </button>
          )}
        </div>
        <div className={styles.row}>
          <span>Concurrent downloads</span>
          <select
            className={styles.select}
            value={settings.maxConcurrentDownloads}
            onChange={(e) => void updateSettings({ maxConcurrentDownloads: Number(e.target.value) })}
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.label}>Accent</div>
        <div className={styles.chips}>
          {ACCENTS.map((a) => (
            <button
              key={a}
              type="button"
              className={styles.chip}
              style={settings.accentPreset === a ? { borderColor: 'var(--r34v-accent)', color: 'var(--r34v-accent)' } : undefined}
              onClick={() => void updateSettings({ accentPreset: a })}
            >
              {a}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.hint}>
        R34V Player is an independent third-party client and is not affiliated with rule34video.com. Adults (18+) only.
      </div>
    </div>
  );
};
