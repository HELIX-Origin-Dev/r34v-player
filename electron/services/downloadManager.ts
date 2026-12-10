import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { R34V_BASE_URL } from '../../shared/adblockRules';
import type { DownloadTask, OfflineVideoItem } from '../../shared/types';
import { deleteOwnedFilesInWorker } from '../workers/workerClient';
import { AuthService, R34V_USER_AGENT } from './authService';
import { R34VClient } from './r34vClient';
import { LocalStore } from './store';

interface EnqueueRequest {
  videoId: number;
  title: string;
  qualityLabel: string;
  url: string;
  pageUrl: string;
  thumbUrl: string;
  durationSec: number;
  durationText: string;
  tags: string[];
  categories: string[];
  models: string[];
}

function sanitizeFileName(name: string): string {
  const clean = (name || 'video').replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').replace(/\s+/g, ' ').trim();
  return clean.slice(0, 120) || 'video';
}

export class DownloadManager {
  private store: LocalStore;
  private auth: AuthService;
  private client: R34VClient;
  private onDownloadsChanged: (tasks: DownloadTask[]) => void;
  private onLibraryChanged: (items: OfflineVideoItem[]) => void;

  private tasks: DownloadTask[] = [];
  private reqMeta = new Map<string, EnqueueRequest>();
  private activeControllers = new Map<string, AbortController>();

  constructor(
    store: LocalStore,
    auth: AuthService,
    client: R34VClient,
    onDownloadsChanged: (tasks: DownloadTask[]) => void,
    onLibraryChanged: (items: OfflineVideoItem[]) => void
  ) {
    this.store = store;
    this.auth = auth;
    this.client = client;
    this.onDownloadsChanged = onDownloadsChanged;
    this.onLibraryChanged = onLibraryChanged;
  }

  getTasks(): DownloadTask[] {
    return [...this.tasks];
  }

  private emitTasks(): void {
    this.onDownloadsChanged([...this.tasks]);
  }

  enqueue(req: EnqueueRequest): DownloadTask {
    const downloadsDir = this.store.getSettings().downloadsDir;
    const safeTitle = sanitizeFileName(req.title);
    const safeQuality = sanitizeFileName(req.qualityLabel);
    const fileName = `${req.videoId}_${safeTitle}_${safeQuality}.mp4`;
    const destPath = path.join(downloadsDir, fileName);

    const task: DownloadTask = {
      id: crypto.randomUUID(),
      videoId: req.videoId,
      title: req.title,
      qualityLabel: req.qualityLabel,
      url: req.url,
      pageUrl: req.pageUrl,
      thumbUrl: req.thumbUrl,
      fileName,
      destPath,
      status: 'queued',
      receivedBytes: 0,
      totalBytes: 0,
      speedBps: 0,
      etaSeconds: 0,
      createdAt: Date.now(),
    };

    this.reqMeta.set(task.id, req);
    this.tasks = [task, ...this.tasks];
    this.emitTasks();
    this.pumpQueue();
    return task;
  }

  cancel(taskId: string): void {
    const ctrl = this.activeControllers.get(taskId);
    if (ctrl) ctrl.abort();
    const task = this.tasks.find((t) => t.id === taskId);
    if (task && (task.status === 'queued' || task.status === 'downloading')) {
      task.status = 'cancelled';
      task.speedBps = 0;
      this.emitTasks();
    }
    this.pumpQueue();
  }

  retry(taskId: string): void {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task) return;
    task.status = 'queued';
    task.error = undefined;
    task.receivedBytes = 0;
    task.speedBps = 0;
    this.emitTasks();
    this.pumpQueue();
  }

  async deleteOfflineVideo(videoId: number): Promise<OfflineVideoItem[]> {
    const items = this.store.getOfflineLibrary();
    const target = items.find((i) => i.videoId === videoId);
    if (target) {
      const downloadsDir = this.store.getSettings().downloadsDir;
      await deleteOwnedFilesInWorker(downloadsDir, [target.filePath, target.posterPath || '']);
    }
    const updated = this.store.removeOfflineVideo(videoId);
    this.onLibraryChanged(updated);
    return updated;
  }

  private pumpQueue(): void {
    const limit = Math.max(1, this.store.getSettings().maxConcurrentDownloads || 2);
    const activeCount = this.tasks.filter((t) => t.status === 'downloading').length;
    if (activeCount >= limit) return;

    const slots = limit - activeCount;
    const nextTasks = this.tasks.filter((t) => t.status === 'queued').slice(0, slots);
    for (const task of nextTasks) {
      void this.runTask(task);
    }
  }

  private async runTask(task: DownloadTask): Promise<void> {
    const controller = new AbortController();
    this.activeControllers.set(task.id, controller);
    task.status = 'downloading';
    this.emitTasks();

    const partPath = `${task.destPath}.part`;

    try {
      await fsp.mkdir(path.dirname(task.destPath), { recursive: true });
      const sess = this.auth.getSession();

      let downloadUrl = task.url;
      let res = await sess.fetch(downloadUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': R34V_USER_AGENT,
          Referer: task.pageUrl || `${R34V_BASE_URL}/`,
        },
      });

      // Re-resolve fresh flashvars token if expired
      if (res.status === 403 || res.status === 410) {
        const detail = await this.client.getVideoDetail(task.pageUrl || task.videoId);
        const match =
          detail.qualities.find((q) => q.label === task.qualityLabel) || detail.qualities[0];
        if (match) {
          downloadUrl = match.downloadUrl || match.streamUrl;
          res = await sess.fetch(downloadUrl, {
            signal: controller.signal,
            headers: {
              'User-Agent': R34V_USER_AGENT,
              Referer: task.pageUrl || `${R34V_BASE_URL}/`,
            },
          });
        }
      }

      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status} downloading video`);
      }

      const contentLen = Number.parseInt(res.headers.get('content-length') || '0', 10);
      task.totalBytes = Number.isFinite(contentLen) && contentLen > 0 ? contentLen : 0;

      const nodeStream = Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream);
      let lastTick = Date.now();
      let bytesSinceTick = 0;

      nodeStream.on('data', (chunk: Buffer) => {
        task.receivedBytes += chunk.length;
        bytesSinceTick += chunk.length;
        const now = Date.now();
        if (now - lastTick >= 400) {
          const dt = (now - lastTick) / 1000;
          task.speedBps = Math.round(bytesSinceTick / dt);
          task.etaSeconds =
            task.totalBytes > 0 && task.speedBps > 0
              ? Math.max(0, Math.round((task.totalBytes - task.receivedBytes) / task.speedBps))
              : 0;
          lastTick = now;
          bytesSinceTick = 0;
          this.emitTasks();
        }
      });

      const out = fs.createWriteStream(partPath);
      await pipeline(nodeStream, out);
      await fsp.rename(partPath, task.destPath);

      const stat = await fsp.stat(task.destPath);
      task.receivedBytes = stat.size;
      task.totalBytes = stat.size;
      task.speedBps = 0;
      task.etaSeconds = 0;
      task.status = 'completed';

      // Best-effort offline poster image download
      let posterPath: string | undefined;
      if (task.thumbUrl) {
        try {
          const pRes = await sess.fetch(task.thumbUrl, {
            headers: { 'User-Agent': R34V_USER_AGENT, Referer: `${R34V_BASE_URL}/` },
          });
          if (pRes.ok) {
            const buf = Buffer.from(await pRes.arrayBuffer());
            posterPath = path.join(path.dirname(task.destPath), `${task.videoId}_poster.jpg`);
            await fsp.writeFile(posterPath, buf);
          }
        } catch {
          posterPath = undefined;
        }
      }

      const meta = this.reqMeta.get(task.id);
      const offlineItem: OfflineVideoItem = {
        videoId: task.videoId,
        title: task.title,
        pageUrl: task.pageUrl,
        filePath: task.destPath,
        mediaUrl: `r34v-media://local/${task.videoId}`,
        posterPath,
        posterUrl: posterPath ? `r34v-media://poster/${task.videoId}` : task.thumbUrl,
        qualityLabel: task.qualityLabel,
        fileSizeBytes: stat.size,
        durationSec: meta?.durationSec || 0,
        durationText: meta?.durationText || '',
        tags: meta?.tags || [],
        categories: meta?.categories || [],
        models: meta?.models || [],
        downloadedAt: Date.now(),
      };
      const library = this.store.upsertOfflineVideo(offlineItem);
      this.onLibraryChanged(library);
      this.emitTasks();
    } catch (err) {
      await fsp.unlink(partPath).catch(() => {});
      if (controller.signal.aborted || (task.status as string) === 'cancelled') {
        task.status = 'cancelled';
      } else {
        task.status = 'failed';
        task.error = err instanceof Error ? err.message : String(err);
      }
      task.speedBps = 0;
      this.emitTasks();
    } finally {
      this.activeControllers.delete(task.id);
      this.pumpQueue();
    }
  }
}
