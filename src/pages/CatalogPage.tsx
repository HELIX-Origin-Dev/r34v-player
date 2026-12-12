import React, { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { SortOption } from '@shared/types';
import { useApp } from '@/context/AppContext';
import { useRouteScrollRestoration } from '@/components/useRouteScrollRestoration';
import { useCatalog } from '@/components/video/useCatalog';
import { Pager, VideoGrid } from '@/components/video/VideoGrid';
import styles from './Pages.module.scss';

const SORTS: Array<{ value: SortOption; label: string }> = [
  { value: '', label: 'Default' },
  { value: 'post_date', label: 'Newest' },
  { value: 'rating', label: 'Top Rated' },
  { value: 'video_viewed', label: 'Most Viewed' },
  { value: 'most_commented', label: 'Most Commented' },
  { value: 'most_favourited', label: 'Most Favourited' },
  { value: 'duration', label: 'Longest' },
];

export const CatalogPage: React.FC = () => {
  const { route, setAuthModalOpen, getViewState, setViewState } = useApp();
  const saved = getViewState(route.__uid ?? 1);
  const [page, setPage] = useState<number>(
    typeof saved.catalogPage === 'number' && saved.catalogPage > 0 ? saved.catalogPage : 1
  );
  const [sortBy, setSortBy] = useState<SortOption>(
    typeof saved.catalogSortBy === 'string' ? (saved.catalogSortBy as SortOption) : ''
  );

  useEffect(() => {
    setViewState({ catalogPage: page, catalogSortBy: sortBy });
  }, [page, sortBy, setViewState]);

  const { result, loading, error } = useCatalog(
    {
      feed: route.feed || 'latest',
      page,
      sortBy,
      query: route.searchQuery,
      tagIds: route.tagIds,
      categoryIds: route.categoryIds,
      modelIds: route.modelIds,
      taxonomyKind: route.taxonomyKind,
      taxonomySlug: route.taxonomySlug,
    },
    []
  );

  useRouteScrollRestoration(result !== null);

  const heading =
    route.filterLabel ||
    (route.feed === 'search' && route.searchQuery ? `Search: ${route.searchQuery}` : null) ||
    (route.feed === 'top-rated' ? 'Top Rated' : route.feed === 'most-popular' ? 'Most Popular' : 'Latest Updates');

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1>{heading}</h1>
          {result && (
            <p>
              {result.items.length} shown
              {result.hiddenCount > 0 ? ` · ${result.hiddenCount} hidden by Hard Filters` : ''}
            </p>
          )}
        </div>
        <div className={styles.toolbar}>
          <select
            className={styles.select}
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as SortOption);
              setPage(1);
            }}
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {result?.verificationRequired && (
        <div className={`${styles.banner} ${styles.warn}`}>
          <span>
            <ShieldAlert size={14} style={{ verticalAlign: -2 }} /> Browser verification required by the site.
          </span>
          <button type="button" className={styles.btnPrimary} onClick={() => setAuthModalOpen(true)}>
            Verify
          </button>
        </div>
      )}

      {error && <div className={`${styles.banner} ${styles.warn}`}>{error}</div>}
      {loading && <div className={styles.loading}>Loading…</div>}

      {result && !loading && result.items.length === 0 && !result.verificationRequired && (
        <div className={styles.empty}>No videos found.</div>
      )}

      {result && result.items.length > 0 && (
        <>
          <VideoGrid items={result.items} />
          <Pager
            pagination={result.pagination}
            onPage={(p) => {
              setPage(p);
              document.getElementById('r34v-scroll')?.scrollTo({ top: 0 });
            }}
          />
        </>
      )}
    </div>
  );
};
