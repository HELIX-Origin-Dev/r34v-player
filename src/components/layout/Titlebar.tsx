import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  ListVideo,
  Lock,
  Minus,
  Search,
  ShieldCheck,
  Square,
  User,
  X,
} from 'lucide-react';
import type { AutocompleteSuggestion } from '@shared/types';
import { useApp } from '@/context/AppContext';
import styles from './Titlebar.module.scss';

export const Titlebar: React.FC = () => {
  const {
    api,
    canGoBack,
    goBack,
    navigate,
    settings,
    updateSettings,
    auth,
    setAuthModalOpen,
    queue,
    setQueueDrawerOpen,
    adblockStats,
    lockApp,
  } = useApp();

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const [openSugg, setOpenSugg] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      void api
        .autocomplete('search', clean)
        .then((res) => {
          setSuggestions(res.slice(0, 10));
          setOpenSugg(res.length > 0);
        })
        .catch(() => setSuggestions([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [api, query]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpenSugg(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setOpenSugg(false);
    navigate({ page: 'catalog', feed: 'search', searchQuery: query.trim() });
  };

  const selectSuggestion = (item: AutocompleteSuggestion) => {
    setOpenSugg(false);
    if (item.kind === 'tags' || item.kind === 'categories' || item.kind === 'models') {
      navigate({
        page: 'catalog',
        feed: 'latest',
        taxonomyKind: item.kind,
        taxonomySlug: item.dir,
        filterLabel: item.title,
      });
    } else {
      setQuery(item.title);
      navigate({ page: 'catalog', feed: 'search', searchQuery: item.title });
    }
  };

  return (
    <header className={styles.titlebar}>
      <div className={styles.left}>
        <button
          type="button"
          className={styles.iconBtn}
          onClick={goBack}
          disabled={!canGoBack}
          title="Back"
        >
          <ArrowLeft size={16} />
        </button>
        <div className={styles.brand} onClick={() => navigate({ page: 'discover' })}>
          <img src="./icons/icon-48x48.png" alt="R34V" />
          <span>R34V Player</span>
        </div>
      </div>

      <div className={styles.searchWrap} ref={wrapRef}>
        <form className={styles.searchForm} onSubmit={submitSearch}>
          <Search size={14} color="#69718e" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => suggestions.length > 0 && setOpenSugg(true)}
            placeholder="Search videos, tags, categories, artists..."
          />
          {query && (
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => {
                setQuery('');
                setSuggestions([]);
              }}
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </form>
        {openSugg && suggestions.length > 0 && (
          <div className={styles.dropdown}>
            {suggestions.map((s, idx) => (
              <button
                key={`${s.kind}-${s.dir}-${idx}`}
                type="button"
                className={styles.suggItem}
                onClick={() => selectSuggestion(s)}
              >
                <span>{s.title}</span>
                <span className={styles.suggKind}>{s.kind}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={styles.right}>
        <button
          type="button"
          className={`${styles.iconBtn} ${adblockStats.enabled ? styles.active : ''}`}
          title={`AdShield: ${adblockStats.blockedRequests + adblockStats.blockedPopups} blocked`}
          onClick={() => navigate({ page: 'settings' })}
        >
          <ShieldCheck size={16} />
        </button>

        <button
          type="button"
          className={`${styles.iconBtn} ${settings.sfwBlurThumbnails ? styles.active : ''}`}
          title={settings.sfwBlurThumbnails ? 'Disable SFW Blur' : 'Enable SFW Blur'}
          onClick={() => void updateSettings({ sfwBlurThumbnails: !settings.sfwBlurThumbnails })}
        >
          {settings.sfwBlurThumbnails ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>

        <button
          type="button"
          className={styles.iconBtn}
          title={`Watch Queue (${queue.length})`}
          onClick={() => setQueueDrawerOpen(true)}
        >
          <ListVideo size={16} />
        </button>

        <button
          type="button"
          className={styles.iconBtn}
          title={settings.privacyPinEnabled ? 'Lock App' : 'Boss Key Screen'}
          onClick={lockApp}
        >
          <Lock size={15} />
        </button>

        <button
          type="button"
          className={styles.accountPill}
          onClick={() => (auth.isAuthenticated ? navigate({ page: 'account' }) : setAuthModalOpen(true))}
        >
          <User size={14} />
          <span>{auth.isAuthenticated && auth.user ? auth.user.username : 'Sign In'}</span>
        </button>

        {api.platform === 'electron' && (
          <div className={styles.winControls}>
            <button type="button" className={styles.winBtn} onClick={() => api.windowControls.minimize()}>
              <Minus size={14} />
            </button>
            <button type="button" className={styles.winBtn} onClick={() => api.windowControls.maximizeToggle()}>
              <Square size={12} />
            </button>
            <button
              type="button"
              className={`${styles.winBtn} ${styles.close}`}
              onClick={() => api.windowControls.close()}
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
