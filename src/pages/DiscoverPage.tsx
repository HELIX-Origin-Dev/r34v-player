import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { useRouteScrollRestoration } from '@/components/useRouteScrollRestoration';
import { useCatalog } from '@/components/video/useCatalog';
import { VideoCard } from '@/components/video/VideoCard';
import styles from './Pages.module.scss';

const Row: React.FC<{
  title: string;
  feed: 'latest' | 'top-rated' | 'most-popular';
}> = ({ title, feed }) => {
  const { navigate } = useApp();
  const { result, loading, error } = useCatalog({ feed, page: 1 }, []);
  const items = result?.items.slice(0, 8) || [];

  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <h2>{title}</h2>
        <button type="button" className={styles.btn} onClick={() => navigate({ page: 'catalog', feed })}>
          View all
        </button>
      </div>
      {loading && !result && <div className={styles.loading}>Loading…</div>}
      {error && <div className={`${styles.banner} ${styles.warn}`}>{error}</div>}
      <div className={styles.grid}>
        {items.map((c) => (
          <VideoCard key={c.id} card={c} />
        ))}
      </div>
    </section>
  );
};

export const DiscoverPage: React.FC = () => {
  const { auth, setAuthModalOpen } = useApp();
  useRouteScrollRestoration(true);

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1>Discover</h1>
          <p>Ad-free browsing powered by rule34video.com</p>
        </div>
      </div>

      {auth.verificationRequired && (
        <div className={`${styles.banner} ${styles.warn}`}>
          <span>
            <ShieldAlert size={14} style={{ verticalAlign: -2 }} /> The site is requesting a browser verification.
          </span>
          <button type="button" className={styles.btnPrimary} onClick={() => setAuthModalOpen(true)}>
            Verify
          </button>
        </div>
      )}

      <Row title="Latest Updates" feed="latest" />
      <Row title="Top Rated" feed="top-rated" />
      <Row title="Most Popular" feed="most-popular" />
    </div>
  );
};
