import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { formatBytes, formatDuration } from '@shared/format';
import { useApp } from '@/context/AppContext';
import styles from './Pages.module.scss';

export const DownloadsPage: React.FC = () => {
  const { api, downloads } = useApp();

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <h1>Downloads</h1>
      </div>

      {downloads.length === 0 && <div className={styles.empty}>No downloads yet.</div>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {downloads.map((t) => {
          const pct = t.totalBytes > 0 ? Math.min(100, (t.receivedBytes / t.totalBytes) * 100) : 0;
          return (
            <div key={t.id} className={styles.listRow}>
              <div className={styles.info}>
                <div className={styles.title}>{t.title}</div>
                <div className={styles.meta}>
                  {t.qualityLabel} · {t.status}
                  {t.status === 'downloading' &&
                    ` · ${formatBytes(t.receivedBytes)} / ${t.totalBytes ? formatBytes(t.totalBytes) : '?'} · ${formatBytes(t.speedBps)}/s${t.etaSeconds ? ` · ETA ${formatDuration(t.etaSeconds)}` : ''}`}
                  {t.error && ` · ${t.error}`}
                </div>
                {(t.status === 'downloading' || t.status === 'queued') && (
                  <div className={styles.progress}>
                    <div style={{ width: `${pct}%` }} />
                  </div>
                )}
              </div>
              {(t.status === 'downloading' || t.status === 'queued') && (
                <button type="button" className={styles.btn} onClick={() => void api.cancelDownload(t.id)}>
                  <X size={14} /> Cancel
                </button>
              )}
              {(t.status === 'failed' || t.status === 'cancelled') && (
                <button type="button" className={styles.btn} onClick={() => void api.retryDownload(t.id)}>
                  <RotateCcw size={14} /> Retry
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
