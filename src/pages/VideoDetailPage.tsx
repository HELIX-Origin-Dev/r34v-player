import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Heart, ListPlus, ListVideo, ThumbsDown, ThumbsUp } from 'lucide-react';
import { formatDuration } from '@shared/format';
import type { PlaylistSummary, TaxonomyRef, VideoDetail, VideoQuality } from '@shared/types';
import { useApp } from '@/context/AppContext';
import { EnhancedVideoPlayer } from '@/components/video/EnhancedVideoPlayer';
import { VideoCard } from '@/components/video/VideoCard';
import pageStyles from './Pages.module.scss';
import styles from './VideoDetailPage.module.scss';

export const VideoDetailPage: React.FC = () => {
  const {
    api,
    route,
    navigate,
    auth,
    setAuthModalOpen,
    watchHistory,
    upsertWatchHistory,
    addToQueue,
    playNextInQueue,
    openVideo,
    hardFilter,
    updateHardFilter,
    theaterMode,
    notify,
  } = useApp();

  const [detail, setDetail] = useState<VideoDetail | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [liked, setLiked] = useState<boolean | null>(null);
  const [favorited, setFavorited] = useState(false);
  const [playlists, setPlaylists] = useState<PlaylistSummary[] | null>(null);
  const [showPlaylists, setShowPlaylists] = useState(false);
  const [showDownloads, setShowDownloads] = useState(false);
  const [comment, setComment] = useState('');
  const lastSavedRef = useRef(0);

  const offline = route.offlineVideo;

  useEffect(() => {
    let alive = true;
    setDetail(null);
    setError('');
    setLiked(null);
    setPlaylists(null);
    setShowPlaylists(false);
    setShowDownloads(false);
    if (offline) return;
    setLoading(true);
    void api
      .getVideoDetail(route.videoUrl || route.videoId || 0)
      .then((d) => {
        if (!alive) return;
        setDetail(d);
        setFavorited(d.isFavorited);
      })
      .catch((err) => alive && setError(err instanceof Error ? err.message : 'Failed to load video'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [api, route.videoId, route.videoUrl, offline]);

  const refreshDetail = useCallback(async () => {
    if (offline) return;
    try {
      const d = await api.getVideoDetail(route.videoUrl || route.videoId || 0);
      setDetail(d);
      setFavorited(d.isFavorited);
    } catch {
      // keep current state on transient refresh failure
    }
  }, [api, offline, route.videoId, route.videoUrl]);

  const videoId = offline?.videoId ?? detail?.id ?? route.videoId ?? 0;
  const title = offline?.title ?? detail?.title ?? '';

  const qualities: VideoQuality[] = useMemo(() => {
    if (offline) {
      return [
        {
          label: `${offline.qualityLabel} (offline)`,
          height: 0,
          streamUrl: offline.mediaUrl,
          isHd: true,
        },
      ];
    }
    return detail?.qualities || [];
  }, [offline, detail]);

  const resumeSec = useMemo(() => {
    const h = watchHistory.find((x) => x.videoId === videoId);
    return h && h.durationSec > 0 && h.positionSec < h.durationSec - 5 ? h.positionSec : 0;
  }, [watchHistory, videoId]);

  const next = videoId ? playNextInQueue(videoId) : null;

  const requireAuth = (): boolean => {
    if (auth.isAuthenticated) return true;
    setAuthModalOpen(true);
    return false;
  };

  const onProgress = (pos: number, dur: number) => {
    const now = Date.now();
    if (now - lastSavedRef.current < 4000 || !videoId) return;
    lastSavedRef.current = now;
    void upsertWatchHistory({
      videoId,
      title,
      url: detail?.url || offline?.pageUrl || '',
      thumbUrl: detail?.posterUrl || offline?.posterUrl || '',
      durationSec: dur,
      positionSec: pos,
      updatedAt: now,
    });
  };

  const onRate = async (like: boolean) => {
    if (!requireAuth() && !like) return;
    const res = await api.rateVideo(videoId, like);
    if (res.ok) {
      setLiked(like);
      notify(like ? 'Liked' : 'Disliked', 'success');
    } else {
      notify(res.message || 'Could not rate video', 'error');
    }
  };

  const onFavorite = async () => {
    if (!requireAuth()) return;
    const res = await api.toggleFavorite(videoId, !favorited);
    if (res.ok) {
      setFavorited(!favorited);
      notify(!favorited ? 'Added to favourites' : 'Removed from favourites', 'success');
    } else {
      notify('Favourite action failed', 'error');
    }
  };

  const openPlaylists = async () => {
    if (!requireAuth()) return;
    setShowPlaylists((s) => !s);
    if (!playlists) setPlaylists(await api.getVideoPlaylists(videoId));
  };

  const togglePlaylist = async (p: PlaylistSummary) => {
    const add = !p.containsVideo;
    const res = await api.togglePlaylistVideo(videoId, p.id, add);
    if (res.ok) {
      setPlaylists((prev) => prev?.map((x) => (x.id === p.id ? { ...x, containsVideo: add } : x)) || null);
    } else {
      notify('Playlist update failed', 'error');
    }
  };

  const startDownload = async (q: VideoQuality) => {
    if (!detail) return;
    await api.startDownload({
      videoId: detail.id,
      title: detail.title,
      qualityLabel: q.label,
      url: q.downloadUrl || q.streamUrl,
      pageUrl: detail.url,
      thumbUrl: detail.posterUrl,
      durationSec: detail.durationSec,
      durationText: detail.durationText,
      tags: detail.tags.map((t) => t.name),
      categories: detail.categories.map((c) => c.name),
      models: detail.models.map((m) => m.name),
    });
    setShowDownloads(false);
    notify(`Downloading ${q.label}`, 'success');
  };

  const postComment = async () => {
    if (!requireAuth() || !comment.trim()) return;
    const res = await api.postComment(videoId, comment);
    if (res.ok) {
      setComment('');
      notify('Comment submitted', 'success');
    } else {
      notify(res.message || 'Comment failed', 'error');
    }
  };

  const blockRef = async (kind: 'tag' | 'category' | 'model', ref: TaxonomyRef) => {
    if (!ref.id) {
      notify('This item has no numeric ID to block.', 'error');
      return;
    }
    const chip = { id: ref.id, label: ref.name, slug: ref.slug };
    const next = { ...hardFilter, enabled: true };
    if (kind === 'tag') next.blockedTags = [...hardFilter.blockedTags.filter((c) => c.id !== chip.id), chip];
    if (kind === 'category')
      next.blockedCategories = [...hardFilter.blockedCategories.filter((c) => c.id !== chip.id), chip];
    if (kind === 'model') next.blockedModels = [...hardFilter.blockedModels.filter((c) => c.id !== chip.id), chip];
    await updateHardFilter(next);
    notify(`Blocked "${ref.name}"`, 'success');
  };

  const goTaxonomy = (kind: 'tags' | 'categories' | 'models', ref: TaxonomyRef) =>
    navigate({ page: 'catalog', feed: 'latest', taxonomyKind: kind, taxonomySlug: ref.slug, filterLabel: ref.name });

  const renderGroup = (label: string, kind: 'tags' | 'categories' | 'models', refs: TaxonomyRef[]) => {
    if (refs.length === 0) return null;
    const blockKind = kind === 'tags' ? 'tag' : kind === 'categories' ? 'category' : 'model';
    return (
      <div className={styles.metaGroup}>
        <h4>{label}</h4>
        <div className={styles.chipRow}>
          {refs.map((r) => (
            <span key={r.slug} className={styles.chipWrap}>
              <button type="button" className={styles.chipMain} onClick={() => goTaxonomy(kind, r)}>
                {r.name}
              </button>
              <button
                type="button"
                className={styles.chipBlock}
                title={`Hard-block ${r.name}`}
                onClick={() => void blockRef(blockKind, r)}
              >
                ⊘
              </button>
            </span>
          ))}
        </div>
      </div>
    );
  };

  if (loading) return <div className={pageStyles.loading}>Loading video…</div>;
  if (error) {
    return (
      <div className={pageStyles.page}>
        <div className={`${pageStyles.banner} ${pageStyles.warn}`}>{error}</div>
      </div>
    );
  }
  if (!offline && !detail) return null;

  return (
    <div className={pageStyles.page}>
      <div className={`${styles.layout} ${theaterMode ? styles.theater : ''}`}>
        <div className={styles.main}>
          <EnhancedVideoPlayer
            videoId={videoId}
            title={title}
            pageUrl={detail?.url || offline?.pageUrl}
            posterUrl={detail?.posterUrl || offline?.posterUrl}
            qualities={qualities}
            timeline={detail?.timeline}
            initialTimeSec={resumeSec}
            hasNextInQueue={Boolean(next)}
            onNextInQueue={() => next && openVideo({ id: next.videoId, url: next.url })}
            onProgress={onProgress}
            onRefreshDetail={refreshDetail}
          />

          <h1 className={styles.title}>{title}</h1>

          <div className={styles.actions}>
            {detail && (
              <>
                <button
                  type="button"
                  className={`${styles.actionBtn} ${liked === true ? styles.on : ''}`}
                  onClick={() => void onRate(true)}
                >
                  <ThumbsUp size={14} /> {detail.ratingPct > 0 ? `${detail.ratingPct}%` : 'Like'}
                </button>
                <button
                  type="button"
                  className={`${styles.actionBtn} ${liked === false ? styles.on : ''}`}
                  onClick={() => void onRate(false)}
                >
                  <ThumbsDown size={14} /> Dislike
                </button>
                <button
                  type="button"
                  className={`${styles.actionBtn} ${favorited ? styles.on : ''}`}
                  onClick={() => void onFavorite()}
                >
                  <Heart size={14} fill={favorited ? 'currentColor' : 'none'} /> Favourite
                </button>

                <div className={styles.popWrap}>
                  <button type="button" className={styles.actionBtn} onClick={() => void openPlaylists()}>
                    <ListPlus size={14} /> Playlist
                  </button>
                  {showPlaylists && (
                    <div className={styles.pop}>
                      {!playlists && <div className={pageStyles.hint}>Loading…</div>}
                      {playlists?.length === 0 && <div className={pageStyles.hint}>No playlists yet.</div>}
                      {playlists?.map((p) => (
                        <button key={p.id} type="button" className={styles.popItem} onClick={() => void togglePlaylist(p)}>
                          <span>{p.title}</span>
                          <small>{p.containsVideo ? '✓ added' : 'add'}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className={styles.actionBtn}
                  onClick={() =>
                    void addToQueue({
                      videoId: detail.id,
                      title: detail.title,
                      url: detail.url,
                      thumbUrl: detail.posterUrl,
                      durationText: detail.durationText,
                      durationSec: detail.durationSec,
                    })
                  }
                >
                  <ListVideo size={14} /> Queue
                </button>

                <div className={styles.popWrap}>
                  <button type="button" className={styles.actionBtn} onClick={() => setShowDownloads((s) => !s)}>
                    <Download size={14} /> Download
                  </button>
                  {showDownloads && (
                    <div className={styles.pop}>
                      {detail.qualities.map((q) => (
                        <button key={q.label} type="button" className={styles.popItem} onClick={() => void startDownload(q)}>
                          <span>{q.label}</span>
                          <small>{q.fileSizeText || 'MP4'}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {detail && (
            <>
              <div className={pageStyles.hint}>
                {detail.durationText || formatDuration(detail.durationSec)}
                {detail.viewsText ? ` · ${detail.viewsText}` : ''}
                {detail.addedText ? ` · ${detail.addedText}` : ''}
              </div>
              {renderGroup('Categories', 'categories', detail.categories)}
              {renderGroup('Artists', 'models', detail.models)}
              {renderGroup('Tags', 'tags', detail.tags)}

              <div className={styles.comments}>
                <h3 style={{ margin: 0, fontSize: 15 }}>Comments ({detail.comments.length})</h3>
                <div className={styles.commentForm}>
                  <textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder={auth.isAuthenticated ? 'Write a comment…' : 'Sign in to comment'}
                  />
                  <button type="button" className={pageStyles.btnPrimary} onClick={() => void postComment()}>
                    Post
                  </button>
                </div>
                {detail.comments.map((c) => (
                  <div key={c.id} className={styles.comment}>
                    <div className={styles.head}>
                      <strong>{c.author}</strong>
                      <span>{c.dateText}</span>
                    </div>
                    <p>{c.body}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {detail && detail.relatedVideos.length > 0 && (
          <aside className={styles.related}>
            <h3>Related</h3>
            <div className={styles.relatedList}>
              {detail.relatedVideos.map((c) => (
                <VideoCard key={c.id} card={c} />
              ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
