import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { AutocompleteSuggestion, FilterChip, HardFilterConfig } from '@shared/types';
import { useApp } from '@/context/AppContext';
import styles from './Pages.module.scss';

type Kind = 'tags' | 'categories' | 'models';

const Picker: React.FC<{
  title: string;
  kind: Kind;
  chips: FilterChip[];
  onChange: (chips: FilterChip[]) => void;
}> = ({ title, kind, chips, onChange }) => {
  const { api } = useApp();
  const [term, setTerm] = useState('');
  const [sugg, setSugg] = useState<AutocompleteSuggestion[]>([]);

  useEffect(() => {
    const q = term.trim();
    if (q.length < 2) {
      setSugg([]);
      return;
    }
    const t = setTimeout(() => {
      void api
        .autocomplete(kind, q)
        .then((r) => setSugg(r.slice(0, 8)))
        .catch(() => setSugg([]));
    }, 200);
    return () => clearTimeout(t);
  }, [api, kind, term]);

  const add = (s: AutocompleteSuggestion) => {
    const id = Number.parseInt(s.id, 10);
    if (!Number.isFinite(id) || id <= 0) return;
    if (!chips.some((c) => c.id === id)) onChange([...chips, { id, label: s.title, slug: s.dir }]);
    setTerm('');
    setSugg([]);
  };

  return (
    <div className={styles.card}>
      <div className={styles.label}>{title}</div>
      <input
        className={styles.input}
        placeholder={`Search ${kind} to block…`}
        value={term}
        onChange={(e) => setTerm(e.target.value)}
      />
      {sugg.length > 0 && (
        <div className={styles.chips}>
          {sugg.map((s) => (
            <button key={`${s.id}-${s.dir}`} type="button" className={styles.chip} onClick={() => add(s)}>
              + {s.title}
              {s.total !== undefined ? ` (${s.total})` : ''}
            </button>
          ))}
        </div>
      )}
      <div className={styles.chips}>
        {chips.length === 0 && <span className={styles.hint}>Nothing blocked.</span>}
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`${styles.chip} ${styles.removable}`}
            onClick={() => onChange(chips.filter((x) => x.id !== c.id))}
          >
            {c.label} <X size={11} />
          </button>
        ))}
      </div>
    </div>
  );
};

export const HardFilterPage: React.FC = () => {
  const { hardFilter, updateHardFilter, auth, api, notify } = useApp();
  const [kw, setKw] = useState('');

  const patch = (p: Partial<HardFilterConfig>) => void updateHardFilter({ ...hardFilter, ...p });

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1>Hard Filters</h1>
          <p>Blocked items are removed from every grid, not greyed out — both server-side and locally.</p>
        </div>
        <button
          type="button"
          className={`${styles.switch} ${hardFilter.enabled ? styles.on : ''}`}
          onClick={() => patch({ enabled: !hardFilter.enabled })}
          aria-label="Toggle hard filtering"
        />
      </div>

      <div className={styles.card}>
        <div className={styles.row}>
          <div>
            <div className={styles.label}>Merge account blacklist</div>
            <div className={styles.hint}>
              {auth.isAuthenticated
                ? `Synced: ${auth.accountFilters.tags.length} tags, ${auth.accountFilters.categories.length} categories, ${auth.accountFilters.models.length} artists`
                : 'Sign in to merge your rule34video account filters.'}
            </div>
          </div>
          <div className={styles.toolbar}>
            {auth.isAuthenticated && (
              <button
                type="button"
                className={styles.btn}
                onClick={async () => {
                  await api.syncAccountFilters();
                  notify('Account filters synced', 'success');
                }}
              >
                Sync now
              </button>
            )}
            <button
              type="button"
              className={`${styles.switch} ${hardFilter.syncAccountFilters ? styles.on : ''}`}
              onClick={() => patch({ syncAccountFilters: !hardFilter.syncAccountFilters })}
              aria-label="Toggle account filter merge"
            />
          </div>
        </div>
      </div>

      <Picker title="Blocked tags" kind="tags" chips={hardFilter.blockedTags} onChange={(c) => patch({ blockedTags: c })} />
      <Picker
        title="Blocked categories"
        kind="categories"
        chips={hardFilter.blockedCategories}
        onChange={(c) => patch({ blockedCategories: c })}
      />
      <Picker
        title="Blocked artists / models"
        kind="models"
        chips={hardFilter.blockedModels}
        onChange={(c) => patch({ blockedModels: c })}
      />

      <div className={styles.card}>
        <div className={styles.label}>Muted title keywords</div>
        <form
          className={styles.toolbar}
          onSubmit={(e) => {
            e.preventDefault();
            const k = kw.trim().toLowerCase();
            if (k && !hardFilter.mutedKeywords.includes(k)) patch({ mutedKeywords: [...hardFilter.mutedKeywords, k] });
            setKw('');
          }}
        >
          <input className={styles.input} value={kw} onChange={(e) => setKw(e.target.value)} placeholder="keyword" />
          <button type="submit" className={styles.btn}>
            Add
          </button>
        </form>
        <div className={styles.chips}>
          {hardFilter.mutedKeywords.map((k) => (
            <button
              key={k}
              type="button"
              className={`${styles.chip} ${styles.removable}`}
              onClick={() => patch({ mutedKeywords: hardFilter.mutedKeywords.filter((x) => x !== k) })}
            >
              {k} <X size={11} />
            </button>
          ))}
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.label}>Duration & rating bounds (0 = off)</div>
        <div className={styles.toolbar}>
          <label className={styles.hint}>
            Min seconds{' '}
            <input
              className={styles.input}
              type="number"
              min={0}
              style={{ width: 90 }}
              value={hardFilter.minDurationSec}
              onChange={(e) => patch({ minDurationSec: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
          <label className={styles.hint}>
            Max seconds{' '}
            <input
              className={styles.input}
              type="number"
              min={0}
              style={{ width: 90 }}
              value={hardFilter.maxDurationSec}
              onChange={(e) => patch({ maxDurationSec: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
          <label className={styles.hint}>
            Min rating %{' '}
            <input
              className={styles.input}
              type="number"
              min={0}
              max={100}
              style={{ width: 80 }}
              value={hardFilter.minRatingPct}
              onChange={(e) => patch({ minRatingPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
            />
          </label>
        </div>
      </div>
    </div>
  );
};
