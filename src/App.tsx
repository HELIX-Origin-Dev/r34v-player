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
import { DashboardPage } from '@/pages/DashboardPage';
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
  // Keying by history-entry uid forces a fresh mount per entry, so each
  // page initializes from its own saved view state (page/sort/scroll)
  // when the user navigates Back to it.
  const key = route.__uid ?? 0;
  switch (route.page) {
    case 'dashboard':
      return <DashboardPage key={key} />;
    case 'catalog':
      return <CatalogPage key={key} />;
    case 'video':
      return <VideoDetailPage key={key} />;
    case 'taxonomies':
      return <TaxonomiesPage key={key} />;
    case 'account':
      return <AccountPage key={key} />;
    case 'library':
      return <LibraryPage key={key} />;
    case 'downloads':
      return <DownloadsPage key={key} />;
    case 'hard-filter':
      return <HardFilterPage key={key} />;
    case 'settings':
      return <SettingsPage key={key} />;
    default:
      return <DiscoverPage key={key} />;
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
