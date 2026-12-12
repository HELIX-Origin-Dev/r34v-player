import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { R34V_BASE_URL } from '../../shared/adblockRules';
import { buildStreamKey, parseHttpRange } from '../../shared/format';
import { AuthService, R34V_USER_AGENT } from './authService';
import { decidePlayback, FfmpegService } from './ffmpegService';
import { R34VClient } from './r34vClient';

export { buildStreamKey, parseHttpRange };

export interface PrepareStreamRequest {
  videoId: number;
  qualityLabel: string;
  streamUrl: string;
  pageUrl?: string;
}

interface StreamEntry {
  key: string;
  videoId: number;
  qualityLabel: string;
  streamUrl: string;
  pageUrl: string;
  filePath: string;
  totalBytes: number;
  downloadedBytes: number;
  done: boolean;
  error: string | null;
  activeReaders: number;
  ffmpegProcessed: boolean;
  lastAccessedAt: number;
  emitter: EventEmitter;
  controller: AbortController | null;
  readyPromise: Promise<void>;
}

const MAX_CACHE_BYTES = 512 * 1024 * 1024; // 512 MB
const MAX_CACHE_FILES = 12;
const TAIL_THRESHOLD_BYTES = 512 * 1024; // 512 KB
const FAR_RANGE_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB

export class StreamProxyService {
  private streamsDir: string;
  private auth: AuthService;
  private client: R34VClient;
  private ffmpeg: FfmpegService | null;
  private ffmpegEnabled: (() => boolean) | null;
  private entries = new Map<string, StreamEntry>();

  constructor(
    cacheDir: string,
    auth: AuthService,
    client: R34VClient,
    ffmpeg?: FfmpegService | null,
    ffmpegEnabled?: (() => boolean) | null
  ) {
    this.streamsDir = path.join(cacheDir, 'streams');
    this.auth = auth;
    this.client = client;
    this.ffmpeg = ffmpeg ?? null;
    this.ffmpegEnabled = ffmpegEnabled ?? null;
  }

  private ffmpegOn(): boolean {
    return Boolean(this.ffmpeg) && (!this.ffmpegEnabled || this.ffmpegEnabled());
  }

  private streamHeaders(pageUrl: string): Record<string, string> {
    const headers: Record<string, string> = {
      'User-Agent': R34V_USER_AGENT,
      Referer: pageUrl || `${R34V_BASE_URL}/`,
    };
    const cookie = this.auth.getCookieHeaderSync();
    if (cookie) headers.Cookie = cookie;
    return headers;
  }

  async prepareStream(req: PrepareStreamRequest): Promise<string> {
    const key = buildStreamKey(req.videoId, req.qualityLabel);
    const existing = this.entries.get(key);

    if (existing && !existing.error) {
      existing.lastAccessedAt = Date.now();
      await existing.readyPromise;
      if (!existing.error) {
        // Opportunistically faststart-remux a completed direct download
        // (stream copy) when nobody is reading it — improves seeking on
        // replay. Never blocks or breaks playback on failure.
        if (existing.done && !existing.ffmpegProcessed && existing.activeReaders === 0) {
          await this.maybeFaststartRemux(existing).catch(() => {});
        }
        return `r34v-media://stream/${key}`;
      }
    }

    if (existing) {
      existing.controller?.abort();
      this.entries.delete(key);
    }

    await fsp.mkdir(this.streamsDir, { recursive: true });
    const filePath = path.join(this.streamsDir, `${key}.mp4`);

    const emitter = new EventEmitter();
    emitter.setMaxListeners(50);

    const entry: StreamEntry = {
      key,
      videoId: req.videoId,
      qualityLabel: req.qualityLabel,
      streamUrl: req.streamUrl,
      pageUrl: req.pageUrl || `${R34V_BASE_URL}/video/${req.videoId}/`,
      filePath,
      totalBytes: 0,
      downloadedBytes: 0,
      done: false,
      error: null,
      activeReaders: 0,
      ffmpegProcessed: false,
      lastAccessedAt: Date.now(),
      emitter,
      controller: new AbortController(),
      readyPromise: Promise.resolve(),
    };

    entry.readyPromise = this.startPlayback(entry);
    this.entries.set(key, entry);

    await entry.readyPromise;
    void this.enforceLruCap();

    if (entry.error && entry.downloadedBytes === 0) {
      throw new Error(entry.error);
    }
    return `r34v-media://stream/${key}`;
  }

  /**
   * Choose the playback path for a fresh entry. With FFmpeg available
   * and enabled, probe the remote stream: codecs Chromium cannot play
   * go through a fragmented-MP4 transcode (playable while encoding);
   * everything else uses the existing sequential buffer. Any probe
   * failure falls back to the direct path.
   */
  private async startPlayback(entry: StreamEntry): Promise<void> {
    if (this.ffmpegOn() && this.ffmpeg) {
      try {
        const probe = await this.ffmpeg.probe(entry.streamUrl, this.streamHeaders(entry.pageUrl));
        if (probe && decidePlayback(probe) === 'transcode') {
          // A completed transcode from a previous session is reused by
          // startFfmpegTranscode's caller via the on-disk cache check
          // inside startSequentialBuffer's existing-file path — here we
          // only transcode when no playable file is already cached.
          const cached = await fsp.stat(entry.filePath).catch(() => null);
          if (!cached || cached.size === 0) {
            return this.startFfmpegTranscode(entry);
          }
          entry.ffmpegProcessed = true;
        }
      } catch {
        // fall through to direct buffering
      }
    }
    return this.startSequentialBuffer(entry);
  }

  private startFfmpegTranscode(entry: StreamEntry): Promise<void> {
    let resolveReady!: () => void;
    const ready = new Promise<void>((res) => {
      resolveReady = res;
    });
    let readySettled = false;
    const markReady = () => {
      if (!readySettled) {
        readySettled = true;
        resolveReady();
      }
    };

    void (async () => {
      const partPath = `${entry.filePath}.part`;
      let retries = 0;
      const maxRetries = 1;
      try {
        await fsp.unlink(partPath).catch(() => {});

        while (retries <= maxRetries && !entry.controller?.signal.aborted && this.ffmpeg) {
          try {
            const transcodePromise = this.ffmpeg.transcodeToFragmentedMp4({
              inputUrl: entry.streamUrl,
              headers: this.streamHeaders(entry.pageUrl),
              outputFile: partPath,
              signal: entry.controller?.signal,
            });

            // Poll output size so tailing readers + progress see growth
            // while the fragmented MP4 is still being encoded.
            const poll = setInterval(() => {
              void fsp
                .stat(partPath)
                .then((st) => {
                  if (st.size > entry.downloadedBytes) {
                    entry.downloadedBytes = st.size;
                    entry.emitter.emit('progress');
                  }
                  if (st.size > 128 * 1024) markReady();
                })
                .catch(() => {});
            }, 400);
            poll.unref?.();

            try {
              await transcodePromise;
            } finally {
              clearInterval(poll);
            }

            const finalStat = await fsp.stat(partPath);
            await fsp.rename(partPath, entry.filePath);
            entry.downloadedBytes = finalStat.size;
            entry.totalBytes = finalStat.size;
            entry.done = true;
            entry.ffmpegProcessed = true;
            entry.emitter.emit('progress');
            markReady();
            return;
          } catch (err) {
            if (entry.controller?.signal.aborted) return;
            retries++;
            if (retries > maxRetries) throw err;
            await this.resolveFreshUrl(entry);
            await fsp.unlink(partPath).catch(() => {});
          }
        }
      } catch (err) {
        entry.error = err instanceof Error ? err.message : String(err);
        await fsp.unlink(partPath).catch(() => {});
      } finally {
        markReady();
      }
    })();

    return ready;
  }

  /**
   * Faststart-remux a completed direct download in place (lossless
   * stream copy) when its moov box sits after mdat. Improves seek
   * behavior on replay; failures leave the original file untouched.
   */
  private async maybeFaststartRemux(entry: StreamEntry): Promise<void> {
    if (!this.ffmpeg || !this.ffmpegOn()) return;
    entry.ffmpegProcessed = true; // one attempt per entry lifecycle
    const faststart = await FfmpegService.isMp4Faststart(entry.filePath);
    if (faststart !== false) return;
    const tmpPath = `${entry.filePath}.ffmpeg-tmp.mp4`;
    const ok = await this.ffmpeg.remuxFaststart(entry.filePath, tmpPath);
    if (!ok) {
      await fsp.unlink(tmpPath).catch(() => {});
      return;
    }
    const stat = await fsp.stat(tmpPath).catch(() => null);
    if (!stat || stat.size === 0) {
      await fsp.unlink(tmpPath).catch(() => {});
      return;
    }
    await fsp.rename(tmpPath, entry.filePath);
    entry.downloadedBytes = stat.size;
    entry.totalBytes = stat.size;
    entry.emitter.emit('progress');
  }

  private async resolveFreshUrl(entry: StreamEntry): Promise<string> {
    try {
      const detail = await this.client.getVideoDetail(entry.pageUrl || entry.videoId);
      const match =
        detail.qualities.find((q) => q.label.toLowerCase() === entry.qualityLabel.toLowerCase()) ||
        detail.qualities[0];
      if (match?.streamUrl) {
        entry.streamUrl = match.streamUrl;
      }
    } catch {
      // keep existing URL
    }
    return entry.streamUrl;
  }

  private startSequentialBuffer(entry: StreamEntry): Promise<void> {
    let resolveReady!: () => void;
    const ready = new Promise<void>((res) => {
      resolveReady = res;
    });
    let readySettled = false;
    const markReady = () => {
      if (!readySettled) {
        readySettled = true;
        resolveReady();
      }
    };

    void (async () => {
      const partPath = `${entry.filePath}.part`;
      let out: fs.WriteStream | null = null;
      let retries = 0;
      const maxRetries = 4;

      try {
        // Reuse completed cached file on disk if present
        const existingStat = await fsp.stat(entry.filePath).catch(() => null);
        if (existingStat && existingStat.size > 0) {
          entry.totalBytes = existingStat.size;
          entry.downloadedBytes = existingStat.size;
          entry.done = true;
          markReady();
          entry.emitter.emit('progress');
          return;
        }

        await fsp.unlink(partPath).catch(() => {});
        const sess = this.auth.getSession();

        while (retries <= maxRetries && !entry.controller?.signal.aborted) {
          try {
            const headers: Record<string, string> = {
              'User-Agent': R34V_USER_AGENT,
              Referer: entry.pageUrl || `${R34V_BASE_URL}/`,
            };
            if (entry.downloadedBytes > 0) {
              headers.Range = `bytes=${entry.downloadedBytes}-`;
            }

            let res = await sess.fetch(entry.streamUrl, {
              signal: entry.controller?.signal,
              headers,
            });

            if (res.status === 403 || res.status === 410) {
              await this.resolveFreshUrl(entry);
              res = await sess.fetch(entry.streamUrl, {
                signal: entry.controller?.signal,
                headers,
              });
            }

            if (!res.ok || !res.body) {
              throw new Error(`HTTP ${res.status} streaming ${entry.qualityLabel}`);
            }

            if (res.status === 200 && entry.downloadedBytes > 0) {
              // Upstream ignored Range; restart cleanly
              entry.downloadedBytes = 0;
              out?.destroy();
              out = null;
            }

            if (entry.totalBytes === 0) {
              const cr = res.headers.get('content-range');
              const crTotal = cr ? Number.parseInt(cr.split('/')[1] || '0', 10) : 0;
              const cl = Number.parseInt(res.headers.get('content-length') || '0', 10);
              const known = crTotal > 0 ? crTotal : cl > 0 ? entry.downloadedBytes + cl : 0;
              if (Number.isFinite(known) && known > 0) {
                entry.totalBytes = known;
              }
            }

            if (!out) {
              out = fs.createWriteStream(partPath, { flags: entry.downloadedBytes > 0 ? 'a' : 'w' });
            }

            markReady();

            const reader = (res.body as unknown as ReadableStream<Uint8Array>).getReader();
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (!value || value.byteLength === 0) continue;

              const buf = Buffer.from(value);
              const ok = out.write(buf);
              entry.downloadedBytes += buf.byteLength;
              entry.emitter.emit('progress');
              if (!ok) {
                await new Promise<void>((r) => out?.once('drain', r));
              }
            }

            // Finished cleanly
            await new Promise<void>((resolve, reject) => {
              if (!out) return resolve();
              out.end(() => resolve());
              out.once('error', reject);
            });
            out = null;

            await fsp.rename(partPath, entry.filePath);
            const finalStat = await fsp.stat(entry.filePath);
            entry.downloadedBytes = finalStat.size;
            if (entry.totalBytes === 0) entry.totalBytes = finalStat.size;
            entry.done = true;
            entry.emitter.emit('progress');
            return;
          } catch (err) {
            if (entry.controller?.signal.aborted) {
              return;
            }
            retries++;
            if (retries > maxRetries) {
              throw err;
            }
            await new Promise((r) => setTimeout(r, 400 * retries));
          }
        }
      } catch (err) {
        entry.error = err instanceof Error ? err.message : String(err);
        markReady();
        entry.emitter.emit('progress');
        await fsp.unlink(partPath).catch(() => {});
      } finally {
        if (out) {
          out.destroy();
        }
      }
    })();

    return ready;
  }

  async handleStreamRequest(key: string, request: Request): Promise<Response> {
    const entry = this.entries.get(key);
    if (!entry) {
      return new Response('Stream not prepared', { status: 404 });
    }

    entry.lastAccessedAt = Date.now();
    await entry.readyPromise;

    if (entry.error && entry.downloadedBytes === 0) {
      return new Response(entry.error, { status: 502 });
    }

    const total = entry.totalBytes;
    const range = parseHttpRange(request.headers.get('range'), total);
    if (!range) {
      return new Response(null, {
        status: 416,
        headers: total > 0 ? { 'Content-Range': `bytes */${total}` } : undefined,
      });
    }

    const { start, end, isRange } = range;

    // Far-ahead probe (e.g. moov atom at EOF or far scrub while buffering)
    if (!entry.done && total > 0 && start > entry.downloadedBytes + TAIL_THRESHOLD_BYTES) {
      return this.proxyTargetedRange(entry, start, end, request.signal);
    }

    const activePath = entry.done ? entry.filePath : `${entry.filePath}.part`;
    const effectiveEnd = end >= 0 ? end : Math.max(start, entry.downloadedBytes - 1);

    const stream = this.createTailingStream(entry, activePath, start, end, request.signal);

    const headers: Record<string, string> = {
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
    };

    if (total > 0) {
      const length = effectiveEnd - start + 1;
      headers['Content-Length'] = String(length);
      if (isRange) {
        headers['Content-Range'] = `bytes ${start}-${effectiveEnd}/${total}`;
      }
    }

    return new Response(stream, {
      status: isRange ? 206 : 200,
      headers,
    });
  }

  private createTailingStream(
    entry: StreamEntry,
    filePath: string,
    start: number,
    end: number,
    signal: AbortSignal
  ): ReadableStream<Uint8Array> {
    let offset = start;
    let fh: fsp.FileHandle | null = null;
    let closed = false;

    const closeHandle = async () => {
      if (closed) return;
      closed = true;
      entry.activeReaders = Math.max(0, entry.activeReaders - 1);
      if (fh) {
        const h = fh;
        fh = null;
        await h.close().catch(() => {});
      }
    };

    entry.activeReaders++;

    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (closed || signal.aborted) {
          await closeHandle();
          try {
            controller.close();
          } catch {}
          return;
        }

        try {
          if (!fh) {
            // Wait briefly for .part file creation if needed
            for (let i = 0; i < 10; i++) {
              const target = entry.done ? entry.filePath : filePath;
              try {
                fh = await fsp.open(target, 'r');
                break;
              } catch {
                if (entry.error) throw new Error(entry.error);
                await new Promise((r) => setTimeout(r, 50));
              }
            }
            if (!fh) throw new Error('Stream cache file unavailable');
          }

          while (!closed && !signal.aborted) {
            const avail = entry.downloadedBytes;
            const targetEnd = end >= 0 ? end : avail - 1;

            if (end >= 0 && offset > targetEnd) {
              await closeHandle();
              controller.close();
              return;
            }

            if (offset < avail) {
              const maxToRead = end >= 0 ? Math.min(64 * 1024, targetEnd - offset + 1) : Math.min(64 * 1024, avail - offset);
              if (maxToRead > 0) {
                const buf = Buffer.allocUnsafe(maxToRead);
                const { bytesRead } = await fh.read(buf, 0, maxToRead, offset);
                if (bytesRead > 0) {
                  offset += bytesRead;
                  controller.enqueue(new Uint8Array(buf.buffer, buf.byteOffset, bytesRead));
                  return;
                }
              }
            }

            if (entry.done) {
              await closeHandle();
              controller.close();
              return;
            }

            if (entry.error) {
              throw new Error(entry.error);
            }

            await new Promise<void>((resolve) => {
              const onProgress = () => {
                cleanup();
                resolve();
              };
              const onAbort = () => {
                cleanup();
                resolve();
              };
              const cleanup = () => {
                entry.emitter.off('progress', onProgress);
                signal.removeEventListener('abort', onAbort);
              };
              entry.emitter.once('progress', onProgress);
              signal.addEventListener('abort', onAbort, { once: true });
            });
          }

          await closeHandle();
          try {
            controller.close();
          } catch {}
        } catch (err) {
          await closeHandle();
          try {
            controller.error(err);
          } catch {}
        }
      },
      async cancel() {
        await closeHandle();
      },
    });
  }

  private async proxyTargetedRange(
    entry: StreamEntry,
    start: number,
    end: number,
    signal: AbortSignal
  ): Promise<Response> {
    const chunkEnd = Math.min(end >= 0 ? end : entry.totalBytes - 1, start + FAR_RANGE_CHUNK_BYTES - 1);
    const sess = this.auth.getSession();

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await sess.fetch(entry.streamUrl, {
          signal,
          headers: {
            'User-Agent': R34V_USER_AGENT,
            Referer: entry.pageUrl || `${R34V_BASE_URL}/`,
            Range: `bytes=${start}-${chunkEnd}`,
          },
        });
        if (res.status === 403 || res.status === 410) {
          await this.resolveFreshUrl(entry);
          continue;
        }
        if (!res.ok && res.status !== 206) {
          return new Response(null, { status: res.status });
        }
        const buf = Buffer.from(await res.arrayBuffer());
        return new Response(buf, {
          status: 206,
          headers: {
            'Content-Type': 'video/mp4',
            'Content-Length': String(buf.length),
            'Content-Range': `bytes ${start}-${start + buf.length - 1}/${entry.totalBytes}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store',
          },
        });
      } catch {
        if (signal.aborted) return new Response(null, { status: 499 });
      }
    }

    return new Response('Upstream range failed', { status: 502 });
  }

  private async enforceLruCap(): Promise<void> {
    try {
      const files = await fsp.readdir(this.streamsDir).catch(() => []);
      const stats: Array<{ filePath: string; size: number; mtimeMs: number }> = [];
      let totalSize = 0;

      for (const f of files) {
        if (!f.endsWith('.mp4')) continue;
        const fp = path.join(this.streamsDir, f);
        const st = await fsp.stat(fp).catch(() => null);
        if (!st) continue;
        totalSize += st.size;
        stats.push({ filePath: fp, size: st.size, mtimeMs: st.mtimeMs });
      }

      if (stats.length <= MAX_CACHE_FILES && totalSize <= MAX_CACHE_BYTES) return;

      stats.sort((a, b) => a.mtimeMs - b.mtimeMs);
      let remainingFiles = stats.length;
      for (const s of stats) {
        if (remainingFiles <= MAX_CACHE_FILES && totalSize <= MAX_CACHE_BYTES) break;
        const key = path.basename(s.filePath, '.mp4');
        const active = this.entries.get(key);
        if (active && (!active.done || active.activeReaders > 0)) continue;
        await fsp.unlink(s.filePath).catch(() => {});
        this.entries.delete(key);
        totalSize -= s.size;
        remainingFiles--;
      }
    } catch {
      // ignore LRU cleanup errors
    }
  }

  async cleanup(): Promise<void> {
    for (const entry of this.entries.values()) {
      entry.controller?.abort();
    }
    this.entries.clear();
    try {
      const files = await fsp.readdir(this.streamsDir).catch(() => []);
      for (const f of files) {
        if (f.endsWith('.part')) {
          await fsp.unlink(path.join(this.streamsDir, f)).catch(() => {});
        }
      }
    } catch {
      // ignore
    }
  }
}
