import fsp from 'node:fs/promises';
import path from 'node:path';

/**
 * Two-tier cache for parsed API results:
 *  - Tier 1: in-memory Map (authoritative while the app runs)
 *  - Tier 2: persistent JSON file under the standard cache dir, reloaded
 *    on startup so catalog/detail pages survive restarts.
 * Entries carry separate memory/disk TTLs; a disk hit promotes the entry
 * back into memory. Writes are debounced and atomic (tmp + rename), so
 * callers never block on disk. Eviction is LRU by entry count and bytes.
 */

export interface CacheTtl {
  memoryTtlMs: number;
  diskTtlMs: number;
}

interface CacheEntry {
  key: string;
  data: unknown;
  memExpiresAt: number;
  diskExpiresAt: number;
  memoryTtlMs: number;
  diskTtlMs: number;
  lastAccessAt: number;
  /** Monotonic access counter — timestamps alone tie within a millisecond. */
  accessSeq: number;
  bytes: number;
}

interface CacheFileEnvelope {
  version: 1;
  entries: CacheEntry[];
}

const DEFAULT_MAX_ENTRIES = 200;
const DEFAULT_MAX_BYTES = 25 * 1024 * 1024; // 25 MB
const PERSIST_DEBOUNCE_MS = 500;

function estimateBytes(data: unknown): number {
  try {
    return JSON.stringify(data).length;
  } catch {
    return 1024;
  }
}

export class PersistentCache {
  private readonly filePath: string;
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly entries = new Map<string, CacheEntry>();
  private persistTimer: NodeJS.Timeout | null = null;
  private dirty = false;
  private initPromise: Promise<void> | null = null;
  private seqCounter = 0;

  constructor(cacheDir: string, opts?: { maxEntries?: number; maxBytes?: number }) {
    this.filePath = path.join(cacheDir, 'api-cache-v1.json');
    this.maxEntries = opts?.maxEntries ?? DEFAULT_MAX_ENTRIES;
    this.maxBytes = opts?.maxBytes ?? DEFAULT_MAX_BYTES;
  }

  async init(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.load();
    }
    return this.initPromise;
  }

  private async load(): Promise<void> {
    try {
      const text = await fsp.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(text) as Partial<CacheFileEnvelope>;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.entries)) {
        const now = Date.now();
        const rawEntries = parsed.entries.filter(
          (raw) => raw && typeof raw.key === 'string' && typeof raw.diskExpiresAt === 'number' && now < raw.diskExpiresAt
        );
        // Replay recency order from persisted timestamps.
        rawEntries.sort((a, b) => (a.lastAccessAt || 0) - (b.lastAccessAt || 0));
        for (const raw of rawEntries) {
          this.entries.set(raw.key, {
            key: raw.key,
            data: raw.data,
            // Disk entries restart their memory window on load.
            memExpiresAt: Math.min(raw.diskExpiresAt, now + (raw.memoryTtlMs || 0)),
            diskExpiresAt: raw.diskExpiresAt,
            memoryTtlMs: raw.memoryTtlMs || 0,
            diskTtlMs: raw.diskTtlMs || 0,
            lastAccessAt: typeof raw.lastAccessAt === 'number' ? raw.lastAccessAt : now,
            accessSeq: ++this.seqCounter,
            bytes: typeof raw.bytes === 'number' ? raw.bytes : estimateBytes(raw.data),
          });
        }
        this.evictToCaps();
      }
    } catch {
      // First run, missing file, or corrupt cache — start empty.
    }
  }

  get<T>(key: string): T | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    const now = Date.now();
    if (now >= entry.diskExpiresAt) {
      this.entries.delete(key);
      this.schedulePersist();
      return null;
    }
    entry.lastAccessAt = now;
    entry.accessSeq = ++this.seqCounter;
    if (now >= entry.memExpiresAt) {
      entry.memExpiresAt = Math.min(entry.diskExpiresAt, now + entry.memoryTtlMs);
    }
    return entry.data as T;
  }

  set(key: string, data: unknown, ttl: CacheTtl): void {
    const now = Date.now();
    const bytes = estimateBytes(data);
    if (bytes > this.maxBytes) return; // single oversized entry — never cache
    this.entries.set(key, {
      key,
      data,
      memExpiresAt: Math.min(now + ttl.diskTtlMs, now + ttl.memoryTtlMs),
      diskExpiresAt: now + ttl.diskTtlMs,
      memoryTtlMs: ttl.memoryTtlMs,
      diskTtlMs: ttl.diskTtlMs,
      lastAccessAt: now,
      accessSeq: ++this.seqCounter,
      bytes,
    });
    this.evictToCaps();
    this.schedulePersist();
  }

  clear(): void {
    this.entries.clear();
    this.schedulePersist(0);
  }

  stats(): { entries: number; bytes: number } {
    let bytes = 0;
    for (const e of this.entries.values()) bytes += e.bytes;
    return { entries: this.entries.size, bytes };
  }

  private evictToCaps(): void {
    if (this.entries.size === 0) return;
    let totalBytes = 0;
    for (const e of this.entries.values()) totalBytes += e.bytes;
    if (this.entries.size <= this.maxEntries && totalBytes <= this.maxBytes) return;
    const sorted = [...this.entries.values()].sort((a, b) => a.accessSeq - b.accessSeq);
    for (const entry of sorted) {
      if (this.entries.size <= this.maxEntries && totalBytes <= this.maxBytes) break;
      this.entries.delete(entry.key);
      totalBytes -= entry.bytes;
    }
  }

  private schedulePersist(delayMs = PERSIST_DEBOUNCE_MS): void {
    this.dirty = true;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.flush().catch(() => {});
    }, delayMs);
    // Never let a pending write keep the process alive on its own.
    this.persistTimer.unref?.();
  }

  async flush(): Promise<void> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    if (!this.dirty) return;
    this.dirty = false;
    const now = Date.now();
    const live = [...this.entries.values()].filter((e) => now < e.diskExpiresAt);
    const envelope: CacheFileEnvelope = { version: 1, entries: live };
    const dir = path.dirname(this.filePath);
    await fsp.mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    await fsp.writeFile(tmpPath, JSON.stringify(envelope), 'utf8');
    await fsp.rename(tmpPath, this.filePath);
  }
}

/** Stable short hash for cache keys (djb2) — avoids loading node:crypto on the main thread. */
export function hashCacheKeyPart(input: string): string {
  let h1 = 5381;
  let h2 = 52711;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = ((h1 << 5) + h1 + c) >>> 0;
    h2 = ((h2 << 5) + h2 + c) >>> 0;
  }
  return `${h1.toString(16)}${h2.toString(16)}`;
}
