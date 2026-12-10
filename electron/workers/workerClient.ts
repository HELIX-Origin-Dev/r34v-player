import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type {
  AccountFilters,
  CatalogResult,
  HardFilterConfig,
  PlaylistSummary,
  TaxonomyKind,
  TaxonomyResult,
  VideoDetail,
} from '../../shared/types';
import type { BgWorkerRequest } from './bgWorker';

interface WorkerResponse {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: string;
}

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

let workerInstance: Worker | null = null;
let nextRequestId = 1;
const pending = new Map<number, PendingCall>();
let shuttingDown = false;

function resolveWorkerEntry(): string {
  const standard = path.join(__dirname, 'bgWorker.js');
  if (standard.includes('app.asar') && !standard.includes('app.asar.unpacked')) {
    return standard.replace('app.asar', 'app.asar.unpacked');
  }
  return standard;
}

function getWorker(): Worker {
  if (workerInstance) return workerInstance;

  shuttingDown = false;
  const worker = new Worker(resolveWorkerEntry());
  worker.unref();

  worker.on('message', (msg: WorkerResponse) => {
    const waiter = pending.get(msg.id);
    if (!waiter) return;
    clearTimeout(waiter.timer);
    pending.delete(msg.id);
    if (msg.ok) waiter.resolve(msg.result);
    else waiter.reject(new Error(msg.error || 'Background worker task failed'));
  });

  const rejectAll = (reason: Error) => {
    for (const [id, waiter] of pending) {
      clearTimeout(waiter.timer);
      pending.delete(id);
      waiter.reject(reason);
    }
  };

  worker.on('error', (err) => {
    workerInstance = null;
    rejectAll(err instanceof Error ? err : new Error(String(err)));
  });

  worker.on('exit', (code) => {
    workerInstance = null;
    if (!shuttingDown && code !== 0) {
      rejectAll(new Error(`Background worker exited unexpectedly with code ${code}`));
    }
  });

  workerInstance = worker;
  return worker;
}

function callWorker<T>(op: BgWorkerRequest['op'], payload: unknown, timeoutMs = 30_000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = nextRequestId++;
    const timer = setTimeout(() => {
      const waiter = pending.get(id);
      if (!waiter) return;
      pending.delete(id);
      waiter.reject(new Error(`Background worker timeout (${op} after ${timeoutMs}ms)`));
    }, timeoutMs);

    pending.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject,
      timer,
    });
    try {
      getWorker().postMessage({ id, op, payload });
    } catch (err) {
      clearTimeout(timer);
      pending.delete(id);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export function hashPinInWorker(pin: string): Promise<{ salt: string; hash: string }> {
  return callWorker<{ salt: string; hash: string }>('hashPin', { pin });
}

export function verifyPinInWorker(pin: string, salt: string, hash: string): Promise<boolean> {
  return callWorker<boolean>('verifyPin', { pin, salt, hash });
}

export function parseCatalogInWorker(
  html: string,
  currentPage: number,
  hardFilter: HardFilterConfig,
  accountFilters: AccountFilters
): Promise<CatalogResult> {
  return callWorker<CatalogResult>('parseCatalogHtml', {
    html,
    currentPage,
    hardFilter,
    accountFilters,
  });
}

export function parseVideoDetailInWorker(
  html: string,
  pageUrl: string,
  hardFilter: HardFilterConfig,
  accountFilters: AccountFilters
): Promise<{ verificationRequired: boolean; detail: VideoDetail | null }> {
  return callWorker<{ verificationRequired: boolean; detail: VideoDetail | null }>('parseVideoDetailHtml', {
    html,
    pageUrl,
    hardFilter,
    accountFilters,
  });
}

export function parseTaxonomyInWorker(
  html: string,
  kind: TaxonomyKind,
  currentPage: number
): Promise<TaxonomyResult> {
  return callWorker<TaxonomyResult>('parseTaxonomyHtml', {
    html,
    kind,
    currentPage,
  });
}

export function parsePlaylistsInWorker(html: string): Promise<PlaylistSummary[]> {
  return callWorker<PlaylistSummary[]>('parsePlaylistsHtml', { html });
}

export function parseLoginFormInWorker(html: string): Promise<{ csrfToken: string; hasCaptcha: boolean }> {
  return callWorker<{ csrfToken: string; hasCaptcha: boolean }>('parseLoginFormHtml', { html });
}

export function deleteOwnedFilesInWorker(ownedRoot: string, filePaths: string[]): Promise<number> {
  return callWorker<number>('deleteOwnedFiles', { ownedRoot, filePaths });
}

export function initAdblockEngineInWorker(cachePath: string): Promise<{ ready: boolean }> {
  return callWorker<{ ready: boolean }>('initAdblockEngine', { cachePath }, 45_000);
}

export function matchAdblockInWorker(
  url: string,
  sourceUrl: string,
  type: string
): Promise<{ match: boolean }> {
  return callWorker<{ match: boolean }>('matchAdblockUrl', { url, sourceUrl, type }, 150);
}

export async function shutdownBgWorker(): Promise<void> {
  if (!workerInstance) return;
  shuttingDown = true;
  const w = workerInstance;
  workerInstance = null;
  await w.terminate().catch(() => {});
}
