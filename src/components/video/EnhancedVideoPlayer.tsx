import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  Repeat,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatDuration } from '@shared/format';
import type { TimelinePreviewConfig, VideoQuality } from '@shared/types';
import { useApp } from '@/context/AppContext';
import styles from './EnhancedVideoPlayer.module.scss';

interface EnhancedVideoPlayerProps {
  videoId: number;
  title: string;
  pageUrl?: string;
  posterUrl?: string;
  qualities: VideoQuality[];
  timeline?: TimelinePreviewConfig | null;
  initialTimeSec?: number;
  hasNextInQueue?: boolean;
  onNextInQueue?: () => void;
  onProgress?: (positionSec: number, durationSec: number) => void;
  onRefreshDetail?: () => Promise<void>;
}

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

export const EnhancedVideoPlayer: React.FC<EnhancedVideoPlayerProps> = ({
  videoId,
  title,
  pageUrl,
  posterUrl,
  qualities,
  timeline,
  initialTimeSec = 0,
  hasNextInQueue,
  onNextInQueue,
  onProgress,
  onRefreshDetail,
}) => {
  const { api, settings, updateSettings, theaterMode, setTheaterMode } = useApp();
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scrubRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number | null>(null);

  const defaultQualityIndex = useMemo(() => {
    if (qualities.length === 0) return 0;
    const pref = settings.preferredQuality.toLowerCase();
    const idx = qualities.findIndex((q) => q.label.toLowerCase() === pref);
    return idx >= 0 ? idx : 0;
  }, [qualities, settings.preferredQuality]);

  const [qualityIdx, setQualityIdx] = useState(defaultQualityIndex);
  const [resolvedSrc, setResolvedSrc] = useState('');
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedPct, setBufferedPct] = useState(0);
  const [volume, setVolume] = useState(settings.defaultVolume);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(settings.defaultSpeed || 1);
  const [loop, setLoop] = useState(settings.defaultLoop);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const pendingSeekRef = useRef<number>(initialTimeSec);
  const pendingResumePlayRef = useRef<boolean>(false);
  const autoRetryCountRef = useRef(0);

  const activeQuality = qualities[qualityIdx] || qualities[0];

  useEffect(() => {
    setQualityIdx(defaultQualityIndex);
    setLoopA(null);
    setLoopB(null);
    pendingSeekRef.current = initialTimeSec;
    autoRetryCountRef.current = 0;
    setErrorMsg('');
  }, [videoId, defaultQualityIndex, initialTimeSec]);

  useEffect(() => {
    let alive = true;
    if (!activeQuality?.streamUrl) {
      setResolvedSrc('');
      return;
    }
    setErrorMsg('');
    setBuffering(true);
    const raw = activeQuality.streamUrl;
    if (raw.startsWith('r34v-media://') || raw.startsWith('capacitor://') || raw.startsWith('http://localhost')) {
      setResolvedSrc(raw);
      return;
    }
    void api
      .prepareStream({
        videoId,
        qualityLabel: activeQuality.label,
        streamUrl: raw,
        pageUrl,
      })
      .then((mediaUrl) => {
        if (alive) setResolvedSrc(mediaUrl || raw);
      })
      .catch(() => {
        if (alive) setResolvedSrc(raw);
      });
    return () => {
      alive = false;
    };
  }, [api, videoId, activeQuality?.streamUrl, activeQuality?.label, pageUrl, retryToken]);

  const kickControlsTimer = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setControlsVisible(false);
      }
    }, 2600);
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => {});
    } else {
      v.pause();
    }
    kickControlsTimer();
  }, [kickControlsTimer]);

  const seekBy = useCallback(
    (delta: number) => {
      const v = videoRef.current;
      if (!v || !Number.isFinite(v.duration)) return;
      v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + delta));
      kickControlsTimer();
    },
    [kickControlsTimer]
  );

  const stepFrame = useCallback((dir: -1 | 1) => {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + dir * (1 / 30)));
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = rootRef.current;
    const v = videoRef.current as (HTMLVideoElement & { webkitRequestFullscreen?: () => Promise<void> }) | null;
    if (!el) return;
    if (!document.fullscreenElement) {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Fallback to video element fullscreen if container request fails
      }
      if (v) {
        try {
          if (v.requestFullscreen) await v.requestFullscreen();
          else if (v.webkitRequestFullscreen) await v.webkitRequestFullscreen();
        } catch {
          // ignore
        }
      }
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  }, []);

  const togglePiP = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => {});
    } else if (document.pictureInPictureEnabled) {
      void v.requestPictureInPicture().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('webkitfullscreenchange', onFs);
    };
  }, []);

  // Keyboard shortcuts when user isn't typing into an input/textarea
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = e.key.toLowerCase();

      if (key === ' ' || key === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (key === 'arrowleft') {
        e.preventDefault();
        seekBy(-5);
      } else if (key === 'arrowright') {
        e.preventDefault();
        seekBy(5);
      } else if (key === 'j') {
        seekBy(-10);
      } else if (key === 'l') {
        seekBy(10);
      } else if (key === ',') {
        stepFrame(-1);
      } else if (key === '.') {
        stepFrame(1);
      } else if (key === 'arrowup') {
        e.preventDefault();
        setVolume((v) => Math.min(1, +(v + 0.05).toFixed(2)));
      } else if (key === 'arrowdown') {
        e.preventDefault();
        setVolume((v) => Math.max(0, +(v - 0.05).toFixed(2)));
      } else if (key === 'm') {
        setMuted((m) => !m);
      } else if (key === 'f') {
        void toggleFullscreen();
      } else if (key === 't') {
        setTheaterMode((t) => !t);
      } else if (key === 'p') {
        togglePiP();
      } else if (key === 'r') {
        setLoop((prev) => !prev);
      } else if (key === '[') {
        setLoopA(videoRef.current?.currentTime ?? 0);
      } else if (key === ']') {
        setLoopB(videoRef.current?.currentTime ?? null);
      } else if (key === 'n' && hasNextInQueue && onNextInQueue) {
        onNextInQueue();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, seekBy, stepFrame, toggleFullscreen, togglePiP, hasNextInQueue, onNextInQueue, setTheaterMode]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = volume;
    v.muted = muted;
    v.playbackRate = speed;
  }, [volume, muted, speed]);

  const handleQualityChange = (newIdx: number) => {
    const v = videoRef.current;
    if (v) {
      pendingSeekRef.current = v.currentTime;
      pendingResumePlayRef.current = !v.paused;
    }
    setQualityIdx(newIdx);
    const chosen = qualities[newIdx];
    if (chosen) {
      void updateSettings({ preferredQuality: chosen.label });
    }
  };

  const timelineThumbUrl = useMemo(() => {
    if (!timeline || hoverTime === null || duration <= 0) return '';
    const slot = Math.max(1, Math.floor(hoverTime / timeline.intervalSec) + 1);
    const clamped = timeline.count > 0 ? Math.min(timeline.count, slot) : slot;
    return timeline.urlTemplate.replace('{time}', String(clamped));
  }, [timeline, hoverTime, duration]);

  const onScrubMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const bar = scrubRef.current;
    if (!bar || duration <= 0) return;
    const rect = bar.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverPct(pct * 100);
    setHoverTime(pct * duration);
  };

  const onScrubClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const bar = scrubRef.current;
    const v = videoRef.current;
    if (!bar || !v || duration <= 0) return;
    const rect = bar.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    v.currentTime = pct * duration;
  };

  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div
      ref={rootRef}
      className={`${styles.playerRoot} ${theaterMode ? styles.theater : ''} ${isFullscreen ? styles.fullscreen : ''}`}
      onMouseMove={kickControlsTimer}
      onMouseLeave={() => {
        if (playing) setControlsVisible(false);
      }}
    >
      <video
        ref={videoRef}
        className={styles.video}
        src={resolvedSrc || undefined}
        poster={posterUrl || undefined}
        loop={loop && (loopA === null || loopB === null)}
        playsInline
        preload="auto"
        onClick={togglePlay}
        onDoubleClick={() => void toggleFullscreen()}
        onWaiting={() => setBuffering(true)}
        onCanPlay={() => setBuffering(false)}
        onLoadedMetadata={() => {
          const v = videoRef.current;
          if (!v) return;
          setBuffering(false);
          setDuration(v.duration || 0);
          v.volume = volume;
          v.muted = muted;
          v.playbackRate = speed;
          if (pendingSeekRef.current > 0 && pendingSeekRef.current < (v.duration || 0) - 1) {
            v.currentTime = pendingSeekRef.current;
          }
          pendingSeekRef.current = 0;
          if (pendingResumePlayRef.current) {
            pendingResumePlayRef.current = false;
            void v.play().catch(() => {});
          }
        }}
        onPlay={() => {
          setPlaying(true);
          setBuffering(false);
        }}
        onPlaying={() => setBuffering(false)}
        onPause={() => {
          setPlaying(false);
          setControlsVisible(true);
          if (videoRef.current && onProgress) {
            onProgress(videoRef.current.currentTime, videoRef.current.duration || 0);
          }
        }}
        onTimeUpdate={() => {
          const v = videoRef.current;
          if (!v) return;
          if (loopA !== null && loopB !== null && loopB > loopA && v.currentTime >= loopB) {
            v.currentTime = loopA;
          }
          setCurrentTime(v.currentTime);
          if (v.buffered.length > 0 && v.duration > 0) {
            setBufferedPct((v.buffered.end(v.buffered.length - 1) / v.duration) * 100);
          }
          if (onProgress && Math.floor(v.currentTime) % 5 === 0) {
            onProgress(v.currentTime, v.duration || 0);
          }
        }}
        onEnded={() => {
          setPlaying(false);
          setControlsVisible(true);
          if (settings.autoplayNext && !loop && hasNextInQueue && onNextInQueue) {
            onNextInQueue();
          }
        }}
        onError={() => {
          setBuffering(false);
          if (!resolvedSrc) return;
          const v = videoRef.current;
          if (autoRetryCountRef.current < 2) {
            autoRetryCountRef.current += 1;
            if (v) {
              pendingSeekRef.current = v.currentTime;
              pendingResumePlayRef.current = !v.paused;
            }
            if (onRefreshDetail) {
              void onRefreshDetail();
            }
            setTimeout(() => setRetryToken((t) => t + 1), 600);
            return;
          }
          setErrorMsg(`Failed to play ${title} (${activeQuality?.label || 'MP4'}). Try switching quality.`);
        }}
      />

      {buffering && !errorMsg && <div className={styles.bufferingBadge} aria-label="Buffering" />}

      {!playing && !buffering && !errorMsg && (
        <div className={styles.centerPlay}>
          <div className={styles.centerIcon}>
            <Play size={28} fill="currentColor" />
          </div>
        </div>
      )}

      {errorMsg && (
        <div className={styles.errorBox}>
          <p>{errorMsg}</p>
          <button
            type="button"
            onClick={() => {
              autoRetryCountRef.current = 0;
              setErrorMsg('');
              if (onRefreshDetail) void onRefreshDetail();
              setRetryToken((t) => t + 1);
            }}
          >
            Retry Playback
          </button>
        </div>
      )}

      <div className={`${styles.controlsOverlay} ${!controlsVisible ? styles.hidden : ''}`}>
        <div
          ref={scrubRef}
          className={styles.scrubWrap}
          onMouseMove={onScrubMove}
          onMouseLeave={() => setHoverTime(null)}
          onClick={onScrubClick}
        >
          {hoverTime !== null && (
            <div className={styles.previewTooltip} style={{ left: `${Math.max(10, Math.min(90, hoverPct))}%` }}>
              {timelineThumbUrl && <img src={timelineThumbUrl} alt="" />}
              <span>{formatDuration(hoverTime)}</span>
            </div>
          )}

          <div className={styles.scrubTrack}>
            <div className={styles.scrubBuffered} style={{ width: `${bufferedPct}%` }} />
            <div className={styles.scrubProgress} style={{ width: `${progressPct}%` }} />
            {loopA !== null && loopB !== null && duration > 0 && loopB > loopA && (
              <div
                className={styles.abRange}
                style={{
                  left: `${(loopA / duration) * 100}%`,
                  width: `${((loopB - loopA) / duration) * 100}%`,
                }}
              />
            )}
          </div>
        </div>

        <div className={styles.bar}>
          <div className={styles.leftControls}>
            <button type="button" className={styles.ctrlBtn} onClick={togglePlay} title="Play/Pause (Space)">
              {playing ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <button type="button" className={styles.ctrlBtn} onClick={() => stepFrame(-1)} title="Prev Frame (,)">
              <ChevronLeft size={15} />
            </button>
            <button type="button" className={styles.ctrlBtn} onClick={() => stepFrame(1)} title="Next Frame (.)">
              <ChevronRight size={15} />
            </button>

            {hasNextInQueue && onNextInQueue && (
              <button type="button" className={styles.ctrlBtn} onClick={onNextInQueue} title="Next in Queue (N)">
                <SkipForward size={15} />
              </button>
            )}

            <button type="button" className={styles.ctrlBtn} onClick={() => setMuted((m) => !m)} title="Mute (M)">
              {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <input
              type="range"
              className={styles.volumeRange}
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                const v = Number.parseFloat(e.target.value);
                setVolume(v);
                setMuted(v === 0);
                void updateSettings({ defaultVolume: v });
              }}
            />

            <span className={styles.timeText}>
              {formatDuration(currentTime)} / {formatDuration(duration)}
            </span>
          </div>

          <div className={styles.rightControls}>
            <div className={styles.abPill} title="A-B Segment Loop ([ / ])">
              <button
                type="button"
                className={`${styles.abBtn} ${loopA !== null ? styles.set : ''}`}
                onClick={() => setLoopA(currentTime)}
              >
                A{loopA !== null ? `:${formatDuration(loopA)}` : ''}
              </button>
              <button
                type="button"
                className={`${styles.abBtn} ${loopB !== null ? styles.set : ''}`}
                onClick={() => setLoopB(currentTime)}
              >
                B{loopB !== null ? `:${formatDuration(loopB)}` : ''}
              </button>
              {(loopA !== null || loopB !== null) && (
                <button
                  type="button"
                  className={styles.abBtn}
                  onClick={() => {
                    setLoopA(null);
                    setLoopB(null);
                  }}
                >
                  ×
                </button>
              )}
            </div>

            <button
              type="button"
              className={`${styles.ctrlBtn} ${loop ? styles.active : ''}`}
              onClick={() => setLoop((l) => !l)}
              title="Loop (R)"
            >
              <Repeat size={15} />
            </button>

            <select
              className={styles.select}
              value={speed}
              onChange={(e) => {
                const next = Number.parseFloat(e.target.value);
                setSpeed(next);
                void updateSettings({ defaultSpeed: next });
              }}
              title="Playback Speed"
            >
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>

            {qualities.length > 0 && (
              <select
                className={styles.select}
                value={qualityIdx}
                onChange={(e) => handleQualityChange(Number.parseInt(e.target.value, 10))}
                title="Video Quality"
              >
                {qualities.map((q, idx) => (
                  <option key={q.label} value={idx}>
                    {q.label}
                  </option>
                ))}
              </select>
            )}

            <button type="button" className={styles.ctrlBtn} onClick={togglePiP} title="Picture-in-Picture (P)">
              <PictureInPicture2 size={15} />
            </button>
            <button
              type="button"
              className={`${styles.ctrlBtn} ${theaterMode ? styles.active : ''}`}
              onClick={() => setTheaterMode((t) => !t)}
              title="Theater Mode (T)"
            >
              <RectangleHorizontal size={15} />
            </button>
            <button type="button" className={styles.ctrlBtn} onClick={() => void toggleFullscreen()} title="Fullscreen (F)">
              {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
