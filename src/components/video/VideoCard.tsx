import React, { useState } from 'react';
import { ListPlus, ThumbsUp } from 'lucide-react';
import type { VideoCard as VideoCardModel } from '@shared/types';
import { useApp } from '@/context/AppContext';
import styles from './VideoCard.module.scss';

export const VideoCard: React.FC<{ card: VideoCardModel }> = ({ card }) => {
  const { openVideo, addToQueue, settings } = useApp();
  const [imgSrc, setImgSrc] = useState(card.thumbUrl || card.thumbFallbackUrl);
  const [hovering, setHovering] = useState(false);

  return (
    <article
      className={styles.card}
      onClick={() => openVideo(card)}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    >
      <div className={styles.thumbWrap}>
        {hovering && card.previewMp4Url && !settings.sfwBlurThumbnails ? (
          <video
            className={styles.media}
            src={card.previewMp4Url}
            poster={imgSrc}
            autoPlay
            loop
            muted
            playsInline
          />
        ) : (
          <img
            className={`${styles.media} ${settings.sfwBlurThumbnails ? styles.blurred : ''}`}
            src={imgSrc}
            alt={card.title}
            loading="lazy"
            onError={() => {
              if (card.thumbFallbackUrl && imgSrc !== card.thumbFallbackUrl) {
                setImgSrc(card.thumbFallbackUrl);
              }
            }}
          />
        )}

        <div className={styles.topBadges}>
          {card.isHd && <span className={styles.hdBadge}>HD</span>}
          {card.watched && <span className={styles.watchedBadge}>Watched</span>}
        </div>

        <div className={styles.quickActions}>
          <button
            type="button"
            className={styles.quickBtn}
            title="Add to Watch Queue"
            onClick={(e) => {
              e.stopPropagation();
              void addToQueue({
                videoId: card.id,
                title: card.title,
                url: card.url,
                thumbUrl: card.thumbUrl || card.thumbFallbackUrl,
                durationText: card.durationText,
                durationSec: card.durationSec,
              });
            }}
          >
            <ListPlus size={14} />
          </button>
        </div>

        {card.durationText && <span className={styles.duration}>{card.durationText}</span>}
      </div>

      <div className={styles.body}>
        <div className={styles.title}>{card.title}</div>
        <div className={styles.meta}>
          <span className={styles.rating}>
            <ThumbsUp size={11} /> {card.ratingPct > 0 ? `${card.ratingPct}%` : '—'}
          </span>
          <span>{card.addedText || 'rule34video'}</span>
        </div>
      </div>
    </article>
  );
};
