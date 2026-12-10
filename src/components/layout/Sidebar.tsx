import React from 'react';
import {
  Compass,
  Download,
  Filter,
  Flame,
  FolderHeart,
  HardDrive,
  Hash,
  Settings,
  Star,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import styles from './Sidebar.module.scss';

export const Sidebar: React.FC = () => {
  const { route, navigate, offlineLibrary, downloads, hardFilter, auth, theaterMode } = useApp();

  if (theaterMode && route.page === 'video') {
    return null;
  }

  const activeDownloads = downloads.filter((d) => d.status === 'downloading' || d.status === 'queued').length;
  const filterRuleCount =
    hardFilter.blockedTags.length +
    hardFilter.blockedCategories.length +
    hardFilter.blockedModels.length +
    hardFilter.mutedKeywords.length;

  const isCatalog = (feed: string) => route.page === 'catalog' && route.feed === feed && !route.taxonomySlug;

  return (
    <aside className={styles.sidebar}>
      <div className={styles.group}>
        <div className={styles.groupLabel}>Browse</div>
        <button
          type="button"
          className={`${styles.navBtn} ${route.page === 'discover' ? styles.active : ''}`}
          onClick={() => navigate({ page: 'discover' })}
        >
          <span className={styles.navLeft}><Compass size={16} /> Discover</span>
        </button>
        <button
          type="button"
          className={`${styles.navBtn} ${isCatalog('latest') ? styles.active : ''}`}
          onClick={() => navigate({ page: 'catalog', feed: 'latest' })}
        >
          <span className={styles.navLeft}><Flame size={16} /> Latest Updates</span>
        </button>
        <button
          type="button"
          className={`${styles.navBtn} ${isCatalog('top-rated') ? styles.active : ''}`}
          onClick={() => navigate({ page: 'catalog', feed: 'top-rated' })}
        >
          <span className={styles.navLeft}><Star size={16} /> Top Rated</span>
        </button>
        <button
          type="button"
          className={`${styles.navBtn} ${isCatalog('most-popular') ? styles.active : ''}`}
          onClick={() => navigate({ page: 'catalog', feed: 'most-popular' })}
        >
          <span className={styles.navLeft}><TrendingUp size={16} /> Most Popular</span>
        </button>
      </div>

      <div className={styles.group}>
        <div className={styles.groupLabel}>Directory</div>
        <button
          type="button"
          className={`${styles.navBtn} ${route.page === 'taxonomies' && route.taxonomyKind === 'categories' ? styles.active : ''}`}
          onClick={() => navigate({ page: 'taxonomies', taxonomyKind: 'categories' })}
        >
          <span className={styles.navLeft}><FolderHeart size={16} /> Categories</span>
        </button>
        <button
          type="button"
          className={`${styles.navBtn} ${route.page === 'taxonomies' && route.taxonomyKind === 'tags' ? styles.active : ''}`}
          onClick={() => navigate({ page: 'taxonomies', taxonomyKind: 'tags' })}
        >
          <span className={styles.navLeft}><Hash size={16} /> Tags</span>
        </button>
        <button
          type="button"
          className={`${styles.navBtn} ${route.page === 'taxonomies' && route.taxonomyKind === 'models' ? styles.active : ''}`}
          onClick={() => navigate({ page: 'taxonomies', taxonomyKind: 'models' })}
        >
          <span className={styles.navLeft}><Users size={16} /> Artists & Models</span>
        </button>
      </div>

      <div className={styles.group}>
        <div className={styles.groupLabel}>Library & Safety</div>
        <button
          type="button"
          className={`${styles.navBtn} ${route.page === 'account' ? styles.active : ''}`}
          onClick={() => navigate({ page: 'account', accountTab: 'favorites' })}
        >
          <span className={styles.navLeft}><UserCheck size={16} /> Account</span>
          {auth.isAuthenticated && <span className={styles.badge}>On</span>}
        </button>
        <button
          type="button"
          className={`${styles.navBtn} ${route.page === 'library' ? styles.active : ''}`}
          onClick={() => navigate({ page: 'library' })}
        >
          <span className={styles.navLeft}><HardDrive size={16} /> Offline Library</span>
          {offlineLibrary.length > 0 && <span className={styles.badge}>{offlineLibrary.length}</span>}
        </button>
        <button
          type="button"
          className={`${styles.navBtn} ${route.page === 'downloads' ? styles.active : ''}`}
          onClick={() => navigate({ page: 'downloads' })}
        >
          <span className={styles.navLeft}><Download size={16} /> Downloads</span>
          {activeDownloads > 0 && <span className={styles.badge}>{activeDownloads}</span>}
        </button>
        <button
          type="button"
          className={`${styles.navBtn} ${route.page === 'hard-filter' ? styles.active : ''}`}
          onClick={() => navigate({ page: 'hard-filter' })}
        >
          <span className={styles.navLeft}><Filter size={16} /> Hard Filters</span>
          {filterRuleCount > 0 && <span className={styles.badge}>{filterRuleCount}</span>}
        </button>
        <button
          type="button"
          className={`${styles.navBtn} ${route.page === 'settings' ? styles.active : ''}`}
          onClick={() => navigate({ page: 'settings' })}
        >
          <span className={styles.navLeft}><Settings size={16} /> Settings</span>
        </button>
      </div>
    </aside>
  );
};
