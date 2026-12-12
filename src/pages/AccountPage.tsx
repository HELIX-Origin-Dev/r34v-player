import React, { useEffect, useState } from 'react';
import type { AccountTab, CatalogResult, PlaylistSummary } from '@shared/types';
import { useApp } from '@/context/AppContext';
import { useRouteScrollRestoration } from '@/components/useRouteScrollRestoration';
import { Pager, VideoGrid } from '@/components/video/VideoGrid';
import styles from './Pages.module.scss';

const TABS: Array<{ id: AccountTab; label: string }> = [
  { id: 'favorites', label: 'Favourites' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'subscriptions', label: 'Subscriptions' },
  { id: 'history', label: 'History' },
];

export const AccountPage: React.FC = () => {
  const { api, auth, route, navigate, setAuthModalOpen, notify, watchHistory, clearWatchHistory, openVideo, getViewState, setViewState } = useApp();
  const tab = route.accountTab || 'favorites';
  const saved = getViewState(route.__uid ?? 1);
  const [page, setPage] = useState<number>(
    typeof saved.accountPage === 'number' && saved.accountPage > 0 ? saved.accountPage : 1
  );
  const [data, setData] = useState<CatalogResult | null>(null);
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setViewState({ accountPage: page });
  }, [page, setViewState]);

  useRouteScrollRestoration(
    data !== null || tab === 'history' || (tab === 'playlists' && !route.playlistId && !loading)
  );

  useEffect(() => {
    if (!auth.isAuthenticated) return;
    let alive = true;
    setLoading(true);
    const run = async () => {
      if (tab === 'playlists') {
        if (route.playlistId) {
          const res = await api.getPlaylistVideos(route.playlistId, page);
          if (alive) setData(res);
        } else {
          const lists = await api.getAccountPlaylists();
          if (alive) setPlaylists(lists);
        }
      } else {
        const res = await api.getAccountVideos(tab, page);
        if (alive) setData(res);
      }
    };
    void run()
      .catch(() => notify('Could not load account data', 'error'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [api, auth.isAuthenticated, tab, page, route.playlistId, notify]);

  if (!auth.isAuthenticated) {
    return (
      <div className={styles.page}>
        <div className={styles.empty}>
          Sign in to sync favourites, playlists, subscriptions and filters.
          <div style={{ marginTop: 14 }}>
            <button type="button" className={styles.btnPrimary} onClick={() => setAuthModalOpen(true)}>
              Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1>{auth.user?.username}</h1>
          <p>
            Account filters synced: {auth.accountFilters.tags.length} tags · {auth.accountFilters.categories.length}{' '}
            categories · {auth.accountFilters.models.length} artists
          </p>
        </div>
        <div className={styles.toolbar}>
          <button type="button" className={styles.btn} onClick={() => void api.syncAccountFilters()}>
            Re-sync filters
          </button>
          <button
            type="button"
            className={styles.btnDanger}
            onClick={async () => {
              await api.logout();
              notify('Signed out', 'info');
              navigate({ page: 'discover' });
            }}
          >
            Sign out
          </button>
        </div>
      </div>

      <div className={styles.tabs}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`${styles.tab} ${tab === t.id ? styles.active : ''}`}
            onClick={() => navigate({ page: 'account', accountTab: t.id })}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && <div className={styles.loading}>Loading…</div>}

      {tab === 'playlists' && !route.playlistId && (
        <div className={styles.taxGrid}>
          {playlists.map((p) => (
            <button
              key={p.id}
              type="button"
              className={styles.taxItem}
              onClick={() => navigate({ page: 'account', accountTab: 'playlists', playlistId: p.id })}
            >
              <span className={styles.name}>{p.title}</span>
              <span className={styles.count}>{p.videosCount} videos</span>
            </button>
          ))}
          {!loading && playlists.length === 0 && <div className={styles.empty}>No playlists.</div>}
        </div>
      )}

      {(tab !== 'playlists' || route.playlistId) && data && (
        <>
          {data.items.length === 0 && !loading && <div className={styles.empty}>Nothing here yet.</div>}
          <VideoGrid items={data.items} />
          <Pager pagination={data.pagination} onPage={setPage} />
        </>
      )}

      {tab === 'history' && (
        <div className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Local resume history</h2>
            <button type="button" className={styles.btn} onClick={() => void clearWatchHistory()}>
              Clear
            </button>
          </div>
          {watchHistory.slice(0, 20).map((h) => (
            <div key={h.videoId} className={styles.listRow} style={{ cursor: 'pointer' }} onClick={() => openVideo({ id: h.videoId, url: h.url })}>
              <img className={styles.thumb} src={h.thumbUrl} alt="" />
              <div className={styles.info}>
                <div className={styles.title}>{h.title}</div>
                <div className={styles.meta}>
                  Resume at {Math.floor(h.positionSec / 60)}:{String(Math.floor(h.positionSec % 60)).padStart(2, '0')}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
