import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Database,
  Download,
  HardDrive,
  History,
  LayoutDashboard,
  ListVideo,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { formatBytes, formatDuration } from '@shared/format';
import type { CacheStats } from '@shared/types';
import { useApp } from '@/context/AppContext';
import { useRouteScrollRestoration } from '@/components/useRouteScrollRestoration';
import pageStyles from './Pages.module.scss';
import styles from './DashboardPage.module.scss';

export const DashboardPage: React.FC = () => {
  const {
    api,
    navigate,
    openVideo,
    openOfflineVideo,
    watchHistory,
    queue,
    setQueueDrawerOpen,
    downloads,
    offlineLibrary,
    adblockStats,
    settings,
  } = useApp();
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);

  useRouteScrollRestoration(true);

  useEffect(() => {
    let alive = true;
    void api
      .getCacheStats()
      .then((s) => alive && setCacheStats(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [api]);

  const offlineTotalBytes = useMemo(
    () => offlineLibrary.reduce((sum, v) => sum + (v.fileSizeBytes || 0), 0),
    [offlineLibrary]
  );
  const activeDownloads = useMemo(
    () => downloads.filter((d) => d.status === 'downloading' || d.status === 'queued'),
    [downloads]
  );
  const recentDownloads = useMemo(
    () => (activeDownloads.length > 0 ? activeDownloads : downloads.filter((d) => d.status === 'completed')).slice(0, 6),
    [activeDownloads, downloads]
  );
  const blockedTotal = adblockStats.blockedRequests + adblockStats.blockedPopups;
  const blur = settings.sfwBlurThumbnails;

  const thumbStyle = blur ? { filter: 'blur(10px)' } : undefined;

  return (
    <div className={pageStyles.page}>
      <div className={pageStyles.pageHeader}>
        <div>
          <h1>
            Dashboard <LayoutDashboard size={18} style={{ verticalAlign: -2, color: 'var(--r34v-accent)' }} />
          </h1>
          <p>Your library, queue, downloads, and cache at a glance.</p>
        </div>
        <div className={pageStyles.toolbar}>
          <button type="button" className={pageStyles.btnPrimary} onClick={() => navigate({ page: 'discover' })}>
            Browse Discover <ArrowRight size={14} />
          </button>
        </div>
      </div>

      <section className={styles.stats}>
        <button
          type="button"
          className={styles.statCard}
          onClick={() => navigate({ page: 'account', accountTab: 'history' })}
        >
          <span className={styles.statIcon}>
            <History size={18} />
          </span>
          <span className={styles.statBody}>
            <strong>{watchHistory.length}</strong>
            <span>Watch history</span>
          </span>
        </button>
        <button type="button" className={styles.statCard} onClick={() => setQueueDrawerOpen(true)}>
          <span className={styles.statIcon}>
            <ListVideo size={18} />
          </span>
          <span className={styles.statBody}>
            <strong>{queue.length}</strong>
            <span>Watch queue</span>
          </span>
        </button>
        <button type="button" className={styles.statCard} onClick={() => navigate({ page: 'library' })}>
          <span className={styles.statIcon}>
            <HardDrive size={18} />
          </span>
          <span className={styles.statBody}>
            <strong>{offlineLibrary.length}</strong>
            <span>Offline videos · {formatBytes(offlineTotalBytes)}</span>
          </span>
        </button>
        <button type="button" className={styles.statCard} onClick={() => navigate({ page: 'downloads' })}>
          <span className={styles.statIcon}>
            <Download size={18} />
          </span>
          <span className={styles.statBody}>
            <strong>{activeDownloads.length}</strong>
            <span>Active downloads</span>
          </span>
        </button>
        <button type="button" className={styles.statCard} onClick={() => navigate({ page: 'settings' })}>
          <span className={styles.statIcon}>
            <ShieldCheck size={18} />
          </span>
          <span className={styles.statBody}>
            <strong>{blockedTotal}</strong>
            <span>AdShield blocked</span>
          </span>
        </button>
        <button type="button" className={styles.statCard} onClick={() => navigate({ page: 'settings' })}>
          <span className={styles.statIcon}>
            <Database size={18} />
          </span>
          <span className={styles.statBody}>
            <strong>{cacheStats ? cacheStats.entries : '—'}</strong>
            <span>Cache entries{cacheStats ? ` · ${formatBytes(cacheStats.bytes)}` : ''}</span>
          </span>
        </button>
      </section>

      <div className={styles.split}>
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2>
              <Clock size={16} /> Continue Watching
            </h2>
            <button
              type="button"
              className={pageStyles.btn}
              onClick={() => navigate({ page: 'account', accountTab: 'history' })}
            >
              History <ArrowRight size={13} />
            </button>
          </div>
          {watchHistory.length === 0 ? (
            <div className={pageStyles.empty}>Nothing watched yet — videos you start will appear here with resume positions.</div>
          ) : (
            <div className={styles.rows}>
              {watchHistory.slice(0, 6).map((h) => {
                const pct = h.durationSec > 0 ? Math.min(100, Math.round((h.positionSec / h.durationSec) * 100)) : 0;
                return (
                  <button
                    key={h.videoId}
                    type="button"
                    className={styles.row}
                    onClick={() => openVideo({ id: h.videoId, url: h.url })}
                  >
                    {h.thumbUrl ? (
                      <img src={h.thumbUrl} alt="" loading="lazy" className={styles.thumb} style={thumbStyle} />
                    ) : (
                      <span className={styles.thumbFallback}>
                        <Play size={16} />
                      </span>
                    )}
                    <span className={styles.rowMeta}>
                      <strong>{h.title}</strong>
                      <span>
                        {formatDuration(h.positionSec)} / {formatDuration(h.durationSec)} · {pct}%
                      </span>
                      <span className={styles.progressTrack}>
                        <span className={styles.progressBar} style={{ width: `${pct}%` }} />
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2>
              <ListVideo size={16} /> Up Next
            </h2>
            <button type="button" className={pageStyles.btn} onClick={() => setQueueDrawerOpen(true)}>
              Open Queue <ArrowRight size={13} />
            </button>
          </div>
          {queue.length === 0 ? (
            <div className={pageStyles.empty}>Your Watch Queue is empty — use Queue on any video page to line up what's next.</div>
          ) : (
            <div className={styles.rows}>
              {queue.slice(0, 6).map((q) => (
                <button
                  key={q.videoId}
                  type="button"
                  className={styles.row}
                  onClick={() => openVideo({ id: q.videoId, url: q.url })}
                >
                  {q.thumbUrl ? (
                    <img src={q.thumbUrl} alt="" loading="lazy" className={styles.thumb} style={thumbStyle} />
                  ) : (
                    <span className={styles.thumbFallback}>
                      <Play size={16} />
                    </span>
                  )}
                  <span className={styles.rowMeta}>
                    <strong>{q.title}</strong>
                    <span>{q.durationText || formatDuration(q.durationSec)}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2>
              <Download size={16} /> {activeDownloads.length > 0 ? 'Downloading Now' : 'Recent Downloads'}
            </h2>
            <button type="button" className={pageStyles.btn} onClick={() => navigate({ page: 'downloads' })}>
              All Downloads <ArrowRight size={13} />
            </button>
          </div>
          {recentDownloads.length === 0 ? (
            <div className={pageStyles.empty}>No downloads yet — use Download on any video page to save videos offline.</div>
          ) : (
            <div className={styles.rows}>
              {recentDownloads.map((d) => {
                const pct = d.totalBytes > 0 ? Math.min(100, Math.round((d.receivedBytes / d.totalBytes) * 100)) : 0;
                return (
                  <button
                    key={d.id}
                    type="button"
                    className={styles.row}
                    onClick={() => navigate({ page: 'downloads' })}
                  >
                    <span className={styles.thumbFallback}>
                      <Download size={16} />
                    </span>
                    <span className={styles.rowMeta}>
                      <strong>{d.title || d.fileName}</strong>
                      <span>
                        {d.status === 'completed'
                          ? `Completed · ${formatBytes(d.totalBytes || d.receivedBytes)}`
                          : `${formatBytes(d.receivedBytes)}${d.totalBytes > 0 ? ` / ${formatBytes(d.totalBytes)} · ${pct}%` : ''}`}
                      </span>
                      {d.status !== 'completed' && (
                        <span className={styles.progressTrack}>
                          <span className={styles.progressBar} style={{ width: `${pct}%` }} />
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2>
              <HardDrive size={16} /> Recent Offline
            </h2>
            <button type="button" className={pageStyles.btn} onClick={() => navigate({ page: 'library' })}>
              Offline Library <ArrowRight size={13} />
            </button>
          </div>
          {offlineLibrary.length === 0 ? (
            <div className={pageStyles.empty}>No offline videos yet. Downloaded videos are stored locally and play without network.</div>
          ) : (
            <div className={styles.rows}>
              {offlineLibrary.slice(0, 6).map((v) => (
                <button key={v.videoId} type="button" className={styles.row} onClick={() => openOfflineVideo(v)}>
                  {v.posterUrl ? (
                    <img src={v.posterUrl} alt="" loading="lazy" className={styles.thumb} style={thumbStyle} />
                  ) : (
                    <span className={styles.thumbFallback}>
                      <Play size={16} />
                    </span>
                  )}
                  <span className={styles.rowMeta}>
                    <strong>{v.title}</strong>
                    <span>
                      {v.qualityLabel} · {formatBytes(v.fileSizeBytes)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
