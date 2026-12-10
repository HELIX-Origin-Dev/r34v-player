import React from 'react';
import { AppProvider, useApp } from '@/context/AppContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AuthModal } from '@/components/auth/AuthModal';
import { MobileNav } from '@/components/layout/MobileNav';
import { Sidebar } from '@/components/layout/Sidebar';
import { Titlebar } from '@/components/layout/Titlebar';
import { PrivacyOverlays } from '@/components/privacy/PrivacyOverlays';
import { WatchQueueDrawer } from '@/components/queue/WatchQueueDrawer';
import { AccountPage } from '@/pages/AccountPage';
import { CatalogPage } from '@/pages/CatalogPage';
import { DiscoverPage } from '@/pages/DiscoverPage';
import { DownloadsPage } from '@/pages/DownloadsPage';
import { HardFilterPage } from '@/pages/HardFilterPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { TaxonomiesPage } from '@/pages/TaxonomiesPage';
import { VideoDetailPage } from '@/pages/VideoDetailPage';
import pageStyles from '@/pages/Pages.module.scss';
import styles from './App.module.scss';

const Router: React.FC = () => {
  const { route } = useApp();
  switch (route.page) {
    case 'catalog':
      return <CatalogPage />;
    case 'video':
      return <VideoDetailPage />;
    case 'taxonomies':
      return <TaxonomiesPage />;
    case 'account':
      return <AccountPage />;
    case 'library':
      return <LibraryPage />;
    case 'downloads':
      return <DownloadsPage />;
    case 'hard-filter':
      return <HardFilterPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <DiscoverPage />;
  }
};

const Shell: React.FC = () => {
  const { toasts, locked } = useApp();
  return (
    <div className={styles.shell}>
      <Titlebar />
      <div className={styles.body}>
        <Sidebar />
        <main id="r34v-scroll" className={styles.content} aria-hidden={locked}>
          <Router />
        </main>
      </div>
      <MobileNav />
      <WatchQueueDrawer />
      <AuthModal />
      <PrivacyOverlays />
      <div className={pageStyles.toasts}>
        {toasts.map((t) => (
          <div key={t.id} className={`${pageStyles.toast} ${t.tone === 'success' ? pageStyles.success : t.tone === 'error' ? pageStyles.error : ''}`}>
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
};

export const App: React.FC = () => (
  <ErrorBoundary>
    <AppProvider>
      <Shell />
    </AppProvider>
  </ErrorBoundary>
);
