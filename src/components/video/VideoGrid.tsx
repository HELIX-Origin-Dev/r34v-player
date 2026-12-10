import React from 'react';
import type { CatalogResult, VideoCard as VideoCardModel } from '@shared/types';
import { VideoCard } from './VideoCard';
import styles from '@/pages/Pages.module.scss';

export const VideoGrid: React.FC<{ items: VideoCardModel[] }> = ({ items }) => (
  <div className={styles.grid}>
    {items.map((card) => (
      <VideoCard key={card.id} card={card} />
    ))}
  </div>
);

export const Pager: React.FC<{
  pagination: CatalogResult['pagination'];
  onPage: (page: number) => void;
}> = ({ pagination, onPage }) => {
  if (!pagination.hasNext && !pagination.hasPrev) return null;
  return (
    <div className={styles.pager}>
      <button
        type="button"
        className={styles.btn}
        disabled={!pagination.hasPrev}
        onClick={() => onPage(pagination.currentPage - 1)}
      >
        Previous
      </button>
      <span className={styles.hint}>
        Page {pagination.currentPage}
        {pagination.totalPages > pagination.currentPage ? ` of ${pagination.totalPages}` : ''}
      </span>
      <button
        type="button"
        className={styles.btn}
        disabled={!pagination.hasNext}
        onClick={() => onPage(pagination.currentPage + 1)}
      >
        Next
      </button>
    </div>
  );
};
