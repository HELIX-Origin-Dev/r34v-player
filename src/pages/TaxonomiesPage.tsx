import React, { useEffect, useMemo, useState } from 'react';
import type { TaxonomyResult } from '@shared/types';
import { useApp } from '@/context/AppContext';
import { useRouteScrollRestoration } from '@/components/useRouteScrollRestoration';
import { Pager } from '@/components/video/VideoGrid';
import styles from './Pages.module.scss';

const TITLES = { categories: 'Categories', tags: 'Tags', models: 'Artists & Models' } as const;

export const TaxonomiesPage: React.FC = () => {
  const { api, route, navigate, getViewState, setViewState } = useApp();
  const kind = route.taxonomyKind || 'categories';
  const saved = getViewState(route.__uid ?? 1);
  const [page, setPage] = useState<number>(
    typeof saved.taxonomyPage === 'number' && saved.taxonomyPage > 0 ? saved.taxonomyPage : 1
  );
  const [data, setData] = useState<TaxonomyResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<string>(
    typeof saved.taxonomyFilter === 'string' ? saved.taxonomyFilter : ''
  );

  useEffect(() => {
    setViewState({ taxonomyPage: page, taxonomyFilter: filter });
  }, [page, filter, setViewState]);

  useRouteScrollRestoration(data !== null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void api
      .getTaxonomies(kind, page)
      .then((res) => alive && setData(res))
      .catch(() => alive && setData(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [api, kind, page]);

  const items = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (data?.items || []).filter((i) => !q || i.name.toLowerCase().includes(q));
  }, [data, filter]);

  return (
    <div className={styles.page}>
      <div className={styles.toolbar} role="tablist" aria-label="Directory kind">
        {(Object.keys(TITLES) as Array<keyof typeof TITLES>).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            className={kind === k ? styles.btnPrimary : styles.btn}
            onClick={() => navigate({ page: 'taxonomies', taxonomyKind: k })}
          >
            {TITLES[k]}
          </button>
        ))}
      </div>

      <div className={styles.pageHeader}>
        <h1>{TITLES[kind]}</h1>
        <input
          className={styles.input}
          placeholder="Filter this page…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>

      {loading && <div className={styles.loading}>Loading…</div>}
      {!loading && items.length === 0 && <div className={styles.empty}>Nothing found.</div>}

      <div className={styles.taxGrid}>
        {items.map((item) => (
          <button
            key={item.slug}
            type="button"
            className={styles.taxItem}
            onClick={() =>
              navigate({
                page: 'catalog',
                feed: 'latest',
                taxonomyKind: kind,
                taxonomySlug: item.slug,
                filterLabel: item.name,
              })
            }
          >
            <span className={styles.name}>{item.name}</span>
            <span className={styles.count}>
              {item.videoCount !== undefined ? `${item.videoCount.toLocaleString()} videos` : ''}
              {item.ratingPct !== undefined ? ` ${item.ratingPct}%` : ''}
            </span>
          </button>
        ))}
      </div>

      {data && <Pager pagination={data.pagination} onPage={setPage} />}
    </div>
  );
};
