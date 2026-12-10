import type { AccountFilters, HardFilterConfig, VideoCard } from './types';

export const DEFAULT_HARD_FILTER: HardFilterConfig = {
  enabled: true,
  syncAccountFilters: true,
  blockedTags: [],
  blockedCategories: [],
  blockedModels: [],
  blockedUploaderIds: [],
  mutedKeywords: [],
  minDurationSec: 0,
  maxDurationSec: 0,
  minRatingPct: 0,
};

/**
 * Builds KVS `temp_skip_items` token array for Layer 1 server-side filtering.
 */
export function buildServerSkipItems(
  config: HardFilterConfig,
  accountFilters?: AccountFilters | null
): string[] {
  if (!config.enabled) return [];

  const tokens = new Set<string>();
  for (const t of config.blockedTags) {
    if (t.id > 0) tokens.add(`tag:${t.id}`);
  }
  for (const c of config.blockedCategories) {
    if (c.id > 0) tokens.add(`category:${c.id}`);
  }
  for (const m of config.blockedModels) {
    if (m.id > 0) tokens.add(`model:${m.id}`);
  }
  for (const u of config.blockedUploaderIds) {
    if (u > 0) tokens.add(`uploader:${u}`);
  }

  if (config.syncAccountFilters && accountFilters?.loggedIn) {
    for (const id of accountFilters.tags) if (id > 0) tokens.add(`tag:${id}`);
    for (const id of accountFilters.categories) if (id > 0) tokens.add(`category:${id}`);
    for (const id of accountFilters.models) if (id > 0) tokens.add(`model:${id}`);
    for (const id of accountFilters.uploaders) if (id > 0) tokens.add(`uploader:${id}`);
  }

  return Array.from(tokens);
}

/**
 * Layer 2 hard-filtering: completely removes matching video cards from grids & related lists.
 */
export function applyHardFilter(
  cards: VideoCard[],
  config: HardFilterConfig,
  accountFilters?: AccountFilters | null
): { items: VideoCard[]; hiddenCount: number } {
  if (!config.enabled) {
    return { items: cards, hiddenCount: 0 };
  }

  const blockedTagIds = new Set(config.blockedTags.map((t) => t.id).filter((n) => n > 0));
  const blockedCatIds = new Set(config.blockedCategories.map((c) => c.id).filter((n) => n > 0));
  const blockedModelIds = new Set(config.blockedModels.map((m) => m.id).filter((n) => n > 0));
  const blockedUploaderIds = new Set(config.blockedUploaderIds.filter((n) => n > 0));

  if (config.syncAccountFilters && accountFilters?.loggedIn) {
    for (const id of accountFilters.tags) if (id > 0) blockedTagIds.add(id);
    for (const id of accountFilters.categories) if (id > 0) blockedCatIds.add(id);
    for (const id of accountFilters.models) if (id > 0) blockedModelIds.add(id);
    for (const id of accountFilters.uploaders) if (id > 0) blockedUploaderIds.add(id);
  }

  const keywords = config.mutedKeywords
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);

  const items: VideoCard[] = [];
  let hiddenCount = 0;

  for (const card of cards) {
    let blocked = false;

    if (blockedTagIds.size > 0 && card.tagIds.some((id) => blockedTagIds.has(id))) {
      blocked = true;
    }
    if (!blocked && blockedCatIds.size > 0 && card.categoryIds.some((id) => blockedCatIds.has(id))) {
      blocked = true;
    }
    if (!blocked && blockedModelIds.size > 0 && card.modelIds.some((id) => blockedModelIds.has(id))) {
      blocked = true;
    }
    if (!blocked && card.uploaderId && blockedUploaderIds.has(card.uploaderId)) {
      blocked = true;
    }
    if (!blocked && keywords.length > 0) {
      const lowerTitle = card.title.toLowerCase();
      if (keywords.some((kw) => lowerTitle.includes(kw))) {
        blocked = true;
      }
    }
    if (!blocked && config.minDurationSec > 0 && card.durationSec > 0 && card.durationSec < config.minDurationSec) {
      blocked = true;
    }
    if (!blocked && config.maxDurationSec > 0 && card.durationSec > config.maxDurationSec) {
      blocked = true;
    }
    if (!blocked && config.minRatingPct > 0 && card.votesCount > 0 && card.ratingPct < config.minRatingPct) {
      blocked = true;
    }

    if (blocked) {
      hiddenCount++;
    } else {
      items.push(card);
    }
  }

  return { items, hiddenCount };
}
