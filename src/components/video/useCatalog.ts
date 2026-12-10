import { useCallback, useEffect, useRef, useState } from 'react';
import type { CatalogQuery, CatalogResult } from '@shared/types';
import { useApp } from '@/context/AppContext';

export function useCatalog(query: CatalogQuery | null, deps: unknown[]) {
  const { api, hardFilter, auth } = useApp();
  const [result, setResult] = useState<CatalogResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const reqIdRef = useRef(0);

  const queryKey = query ? JSON.stringify(query) : '';
  const filterKey = JSON.stringify({ hardFilter, accountFilters: auth.accountFilters });

  const load = useCallback(async () => {
    if (!query) return;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError('');
    try {
      const res = await api.getCatalog(query);
      if (reqId === reqIdRef.current) {
        setResult(res);
      }
    } catch (err) {
      if (reqId === reqIdRef.current) {
        setError(err instanceof Error ? err.message : 'Failed to load catalog');
      }
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, queryKey]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, filterKey, ...deps]);

  return { result, loading, error, reload: load };
}
