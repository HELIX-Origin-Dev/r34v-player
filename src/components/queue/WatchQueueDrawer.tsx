import React from 'react';
import { ArrowDown, ArrowUp, Play, Trash2, X } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import styles from './WatchQueueDrawer.module.scss';

export const WatchQueueDrawer: React.FC = () => {
  const {
    queue,
    queueDrawerOpen,
    setQueueDrawerOpen,
    openVideo,
    moveQueueItem,
    removeFromQueue,
    clearQueue,
    settings,
  } = useApp();

  if (!queueDrawerOpen) return null;

  return (
    <div className={styles.backdrop} onClick={() => setQueueDrawerOpen(false)}>
      <aside className={styles.drawer} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h3>Watch Queue ({queue.length})</h3>
          <div className={styles.headerBtns}>
            {queue.length > 0 && (
              <button type="button" className={styles.btn} onClick={() => void clearQueue()}>
                Clear
              </button>
            )}
            <button type="button" className={styles.btn} onClick={() => setQueueDrawerOpen(false)}>
              <X size={14} />
            </button>
          </div>
        </div>

        <div className={styles.list}>
          {queue.length === 0 ? (
            <div className={styles.empty}>
              Your Watch Queue is empty. Add videos from any catalog card or video page.
            </div>
          ) : (
            queue.map((item, idx) => (
              <div key={item.videoId} className={styles.item}>
                <img
                  src={item.thumbUrl}
                  alt={item.title}
                  className={styles.thumb}
                  style={settings.sfwBlurThumbnails ? { filter: 'blur(10px)' } : undefined}
                  onClick={() => {
                    openVideo({ id: item.videoId, url: item.url });
                    setQueueDrawerOpen(false);
                  }}
                />
                <div
                  className={styles.info}
                  onClick={() => {
                    openVideo({ id: item.videoId, url: item.url });
                    setQueueDrawerOpen(false);
                  }}
                >
                  <div className={styles.title}>{item.title}</div>
                  <div className={styles.meta}>{item.durationText || 'Video'}</div>
                </div>
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.miniBtn}
                    title="Play"
                    onClick={() => {
                      openVideo({ id: item.videoId, url: item.url });
                      setQueueDrawerOpen(false);
                    }}
                  >
                    <Play size={13} />
                  </button>
                  <button
                    type="button"
                    className={styles.miniBtn}
                    title="Move up"
                    onClick={() => void moveQueueItem(idx, -1)}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className={styles.miniBtn}
                    title="Move down"
                    onClick={() => void moveQueueItem(idx, 1)}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    className={styles.miniBtn}
                    title="Remove"
                    onClick={() => void removeFromQueue(item.videoId)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
};
