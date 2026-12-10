import { R34V_BASE_URL } from './adblockRules';
import type { CatalogQuery } from './types';

export function isVerificationChallengeHtml(html: string): boolean {
  if (!html) return false;
  const lower = html.toLowerCase();
  return (
    (lower.includes('ddos-guard') && !lower.includes('flashvars') && !lower.includes('thumb_title')) ||
    lower.includes('checking your browser before accessing') ||
    lower.includes('cf-browser-verification')
  );
}

export function buildFeedUrl(query: CatalogQuery, serverSkipItems: string[] = []): string {
  const page = Math.max(1, query.page || 1);
  const pageSuffix = page > 1 ? `${page}/` : '';

  let base = `${R34V_BASE_URL}/`;
  const params = new URLSearchParams();

  if (query.playlistId) {
    base = `${R34V_BASE_URL}/playlists/${query.playlistId}/${pageSuffix}`;
  } else if (query.taxonomyKind && query.taxonomySlug) {
    base = `${R34V_BASE_URL}/${query.taxonomyKind}/${encodeURIComponent(query.taxonomySlug)}/${pageSuffix}`;
  } else if (query.feed === 'search') {
    const q = (query.query || '').trim();
    if (q) {
      base = `${R34V_BASE_URL}/search/${encodeURIComponent(q)}/${pageSuffix}`;
    } else {
      base = `${R34V_BASE_URL}/search/${pageSuffix}`;
    }
  } else if (query.feed === 'latest') {
    base = `${R34V_BASE_URL}/latest-updates/${pageSuffix}`;
  } else if (query.feed === 'top-rated') {
    base = `${R34V_BASE_URL}/top-rated/${pageSuffix}`;
  } else if (query.feed === 'most-popular') {
    base = `${R34V_BASE_URL}/most-popular/${pageSuffix}`;
  } else {
    base = page > 1 ? `${R34V_BASE_URL}/latest-updates/${pageSuffix}` : `${R34V_BASE_URL}/`;
  }

  if (query.sortBy) {
    params.set('sort_by', query.sortBy);
  }
  if (query.tagIds && query.tagIds.length > 0) {
    params.set('tag_ids', `all,${query.tagIds.join(',')}`);
  }
  if (query.categoryIds && query.categoryIds.length > 0) {
    params.set('category_ids', `all,${query.categoryIds.join(',')}`);
  }
  if (query.modelIds && query.modelIds.length > 0) {
    params.set('model_ids', query.modelIds.join(','));
  }
  if (serverSkipItems.length > 0) {
    params.set('temp_skip_items', serverSkipItems.join(','));
  }

  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}
