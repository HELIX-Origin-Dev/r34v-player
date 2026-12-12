import React, { useMemo, useState } from 'react';
import { Play, Trash2 } from 'lucide-react';
import { formatBytes } from '@shared/format';
import { useApp } from '@/context/AppContext';
import { useRouteScrollRestoration } from '@/components/useRouteScrollRestoration';
import styles from './Pages.module.scss';

export const LibraryPage: React.FC = () => {
  const { api, offlineLibrary, openOfflineVideo, settings, notify } = useApp();
  useRouteScrollRestoration(true);
  const [filter, setFilter] = useState('');

  const items = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return offlineLibrary.filter((i) => !q || i.title.toLowerCase().includes(q));
  }, [offlineLibrary, filter]);

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1>Offline Library</h1>
          <p>{offlineLibrary.length} videos saved locally</p>
        </div>
        <input
          className={styles.input}
          placeholder="Search library…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>

      {items.length === 0 && <div className={styles.empty}>No offline videos yet. Use Download on any video page.</div>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {items.map((item) => (
          <div key={item.videoId} className={styles.listRow}>
            <img
              className={styles.thumb}
              src={item.posterUrl}
              alt=""
              style={settings.sfwBlurThumbnails ? { filter: 'blur(10px)' } : undefined}
            />
            <div className={styles.info}>
              <div className={styles.title}>{item.title}</div>
              <div className={styles.meta}>
                {item.qualityLabel} · {formatBytes(item.fileSizeBytes)}
                {item.durationText ? ` · ${item.durationText}` : ''}
              </div>
            </div>
            <button type="button" className={styles.btnPrimary} onClick={() => openOfflineVideo(item)}>
              <Play size={14} /> Play
            </button>
            <button
              type="button"
              className={styles.btnDanger}
              onClick={async () => {
                await api.deleteOfflineVideo(item.videoId);
                notify('Removed from library', 'info');
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
