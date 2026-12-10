import React from 'react';
import { Compass, Filter, Flame, HardDrive, Settings } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import styles from './MobileNav.module.scss';

export const MobileNav: React.FC = () => {
  const { route, navigate } = useApp();

  return (
    <nav className={styles.mobileNav}>
      <button
        type="button"
        className={`${styles.item} ${route.page === 'discover' ? styles.active : ''}`}
        onClick={() => navigate({ page: 'discover' })}
      >
        <Compass size={18} />
        <span>Discover</span>
      </button>
      <button
        type="button"
        className={`${styles.item} ${route.page === 'catalog' ? styles.active : ''}`}
        onClick={() => navigate({ page: 'catalog', feed: 'latest' })}
      >
        <Flame size={18} />
        <span>Catalog</span>
      </button>
      <button
        type="button"
        className={`${styles.item} ${route.page === 'library' ? styles.active : ''}`}
        onClick={() => navigate({ page: 'library' })}
      >
        <HardDrive size={18} />
        <span>Offline</span>
      </button>
      <button
        type="button"
        className={`${styles.item} ${route.page === 'hard-filter' ? styles.active : ''}`}
        onClick={() => navigate({ page: 'hard-filter' })}
      >
        <Filter size={18} />
        <span>Filters</span>
      </button>
      <button
        type="button"
        className={`${styles.item} ${route.page === 'settings' ? styles.active : ''}`}
        onClick={() => navigate({ page: 'settings' })}
      >
        <Settings size={18} />
        <span>Settings</span>
      </button>
    </nav>
  );
};
