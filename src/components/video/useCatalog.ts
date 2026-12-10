import { useCallback, useEffect, useState } from 'react';
import type { CatalogQuery, CatalogResult } from '@shared/types';
import { useApp } from '@/context/AppContext';

export function useCatalog(query: CatalogQuery | null, deps: unknown[]) {
  const { api, hardFilter, auth } = useApp();
  const [result, setResult] = useState<CatalogResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!query) return;
    setLoading(true);
    setError('');
    try {
      setResult(await api.getCatalog(query));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load catalog');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, JSON.stringify(query)]);

  useEffect(() => {
    void load();
  }, [load, hardFilter, auth.accountFilters, ...deps]);

  return { result, loading, error, reload: load };
}
