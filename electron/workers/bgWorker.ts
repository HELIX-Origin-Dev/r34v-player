import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { parentPort } from 'node:worker_threads';
import { promisify } from 'node:util';
import { FiltersEngine, Request } from '@ghostery/adblocker';
import { applyHardFilter } from '../../shared/hardFilter';
import {
  isVerificationChallengeHtml,
  parseLoginForm,
  parsePagination,
  parsePlaylistsFromHtml,
  parseTaxonomyList,
  parseVideoCards,
  parseVideoDetail,
} from '../../shared/r34vParser';
import type {
  AccountFilters,
  CatalogResult,
  HardFilterConfig,
  PlaylistSummary,
  TaxonomyKind,
  TaxonomyResult,
  VideoDetail,
} from '../../shared/types';

const pbkdf2Async = promisify(crypto.pbkdf2);
const PIN_ITERATIONS = 120_000;
const PIN_KEYLEN = 32;

let adblockEngine: FiltersEngine | null = null;
let adblockInitPromise: Promise<{ ready: boolean }> | null = null;

export type BgWorkerRequest =
  | {
      id: number;
      op: 'hashPin';
      payload: { pin: string };
    }
  | {
      id: number;
      op: 'verifyPin';
      payload: { pin: string; salt: string; hash: string };
    }
  | {
      id: number;
      op: 'parseCatalogHtml';
      payload: {
        html: string;
        currentPage: number;
        hardFilter: HardFilterConfig;
        accountFilters: AccountFilters;
      };
    }
  | {
      id: number;
      op: 'parseVideoDetailHtml';
      payload: {
        html: string;
        pageUrl: string;
        hardFilter: HardFilterConfig;
        accountFilters: AccountFilters;
      };
    }
  | {
      id: number;
      op: 'parseTaxonomyHtml';
      payload: {
        html: string;
        kind: TaxonomyKind;
        currentPage: number;
      };
    }
  | {
      id: number;
      op: 'parsePlaylistsHtml';
      payload: { html: string };
    }
  | {
      id: number;
      op: 'parseLoginFormHtml';
      payload: { html: string };
    }
  | {
      id: number;
      op: 'deleteOwnedFiles';
      payload: { ownedRoot: string; filePaths: string[] };
    }
  | {
      id: number;
      op: 'initAdblockEngine';
      payload: { cachePath: string };
    }
  | {
      id: number;
      op: 'matchAdblockUrl';
      payload: { url: string; sourceUrl: string; type: string };
    };

async function handleRequest(req: BgWorkerRequest): Promise<unknown> {
  switch (req.op) {
    case 'hashPin': {
      const salt = crypto.randomBytes(16).toString('hex');
      const derived = await pbkdf2Async(req.payload.pin.trim(), salt, PIN_ITERATIONS, PIN_KEYLEN, 'sha256');
      return { salt, hash: derived.toString('hex') };
    }

    case 'verifyPin': {
      const candidate = await pbkdf2Async(
        req.payload.pin.trim(),
        req.payload.salt,
        PIN_ITERATIONS,
        PIN_KEYLEN,
        'sha256'
      );
      const expected = Buffer.from(req.payload.hash, 'hex');
      if (candidate.length !== expected.length) return false;
      return crypto.timingSafeEqual(candidate, expected);
    }

    case 'parseCatalogHtml': {
      const { html, currentPage, hardFilter, accountFilters } = req.payload;
      if (isVerificationChallengeHtml(html)) {
        const res: CatalogResult = {
          items: [],
          hiddenCount: 0,
          totalRawCount: 0,
          pagination: { currentPage, totalPages: 1, hasNext: false, hasPrev: false },
          title: 'Verification Required',
          verificationRequired: true,
        };
        return res;
      }
      const rawCards = parseVideoCards(html);
      const filtered = applyHardFilter(rawCards, hardFilter, accountFilters);
      const pagination = parsePagination(html, currentPage);
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : 'Catalog';
      const res: CatalogResult = {
        items: filtered.items,
        hiddenCount: filtered.hiddenCount,
        totalRawCount: rawCards.length,
        pagination,
        title,
      };
      return res;
    }

    case 'parseVideoDetailHtml': {
      const { html, pageUrl, hardFilter, accountFilters } = req.payload;
      if (isVerificationChallengeHtml(html)) {
        return { verificationRequired: true, detail: null };
      }
      const detail: VideoDetail = parseVideoDetail(html, pageUrl);
      detail.relatedVideos = applyHardFilter(detail.relatedVideos, hardFilter, accountFilters).items;
      return { verificationRequired: false, detail };
    }

    case 'parseTaxonomyHtml': {
      const { html, kind, currentPage } = req.payload;
      if (isVerificationChallengeHtml(html)) {
        const res: TaxonomyResult = {
          items: [],
          pagination: { currentPage, totalPages: 1, hasNext: false, hasPrev: false },
          verificationRequired: true,
        };
        return res;
      }
      const res: TaxonomyResult = {
        items: parseTaxonomyList(html, kind),
        pagination: parsePagination(html, currentPage),
      };
      return res;
    }

    case 'parsePlaylistsHtml': {
      const lists: PlaylistSummary[] = parsePlaylistsFromHtml(req.payload.html);
      return lists;
    }

    case 'parseLoginFormHtml': {
      return parseLoginForm(req.payload.html);
    }

    case 'deleteOwnedFiles': {
      const rootResolved = path.resolve(req.payload.ownedRoot);
      let deleted = 0;
      for (const fp of req.payload.filePaths) {
        if (!fp) continue;
        const cand = path.resolve(fp);
        if (cand.startsWith(rootResolved + path.sep) && fs.existsSync(cand)) {
          await fsp.unlink(cand).catch(() => {});
          deleted++;
        }
      }
      return deleted;
    }

    case 'initAdblockEngine': {
      if (adblockEngine) return { ready: true };
      if (adblockInitPromise) return adblockInitPromise;

      const { cachePath } = req.payload;
      adblockInitPromise = (async () => {
        try {
          try {
            const cached = await fsp.readFile(cachePath);
            if (cached.byteLength > 0) {
              adblockEngine = FiltersEngine.deserialize(new Uint8Array(cached));
              return { ready: true };
            }
          } catch {
            // Cache miss or corrupt cache — fetch prebuilt engine in worker thread
          }

          const timedFetch = ((input: string | URL | globalThis.Request, init?: RequestInit) =>
            fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(15_000) })) as typeof fetch;

          adblockEngine = await FiltersEngine.fromPrebuiltAdsAndTracking(timedFetch);
          await fsp.mkdir(path.dirname(cachePath), { recursive: true });
          await fsp.writeFile(cachePath, adblockEngine.serialize()).catch(() => {});
          return { ready: Boolean(adblockEngine) };
        } catch {
          return { ready: Boolean(adblockEngine) };
        } finally {
          adblockInitPromise = null;
        }
      })();

      return adblockInitPromise;
    }

    case 'matchAdblockUrl': {
      if (!adblockEngine) return { match: false };
      try {
        const request = Request.fromRawDetails({
          url: req.payload.url,
          sourceUrl: req.payload.sourceUrl,
          type: req.payload.type as Parameters<typeof Request.fromRawDetails>[0]['type'],
        });
        return { match: Boolean(adblockEngine.match(request).match) };
      } catch {
        return { match: false };
      }
    }
  }
}

parentPort?.on('message', (req: BgWorkerRequest) => {
  void handleRequest(req)
    .then((result) => {
      parentPort?.postMessage({ id: req.id, ok: true, result });
    })
    .catch((err) => {
      parentPort?.postMessage({
        id: req.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    });
});
