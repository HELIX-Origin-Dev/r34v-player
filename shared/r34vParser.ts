import * as cheerio from 'cheerio';
import type {
  CatalogQuery,
  PaginationInfo,
  PlaylistSummary,
  TaxonomyItem,
  TaxonomyKind,
  TaxonomyRef,
  TimelinePreviewConfig,
  VideoCard,
  VideoComment,
  VideoDetail,
  VideoQuality,
} from './types';
import { R34V_BASE_URL } from './adblockRules';
import { formatBytes, formatDuration, parseDurationToSeconds } from './format';

export { formatBytes, formatDuration, parseDurationToSeconds };

export function absolutizeUrl(href: string | undefined | null): string {
  const raw = (href || '').trim();
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  if (raw.startsWith('//')) return `https:${raw}`;
  if (raw.startsWith('/')) return `${R34V_BASE_URL}${raw}`;
  return `${R34V_BASE_URL}/${raw}`;
}

function parseIdCsv(raw: string | undefined): number[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
}

function extractVideoIdAndSlug(url: string): { id: number; slug: string } {
  const m = url.match(/\/video\/(\d+)(?:\/([^/?#]+))?/i);
  return {
    id: m ? Number.parseInt(m[1], 10) : 0,
    slug: m?.[2] || '',
  };
}

function extractSlugFromPath(url: string): string {
  const clean = url.split('?')[0].replace(/\/+$/, '');
  const parts = clean.split('/');
  return parts[parts.length - 1] || '';
}

/**
 * Safely parses KVS `var flashvars = { ... };` string key/value pairs without eval().
 */
export function parseFlashvars(html: string): Record<string, string> {
  const result: Record<string, string> = {};
  const blockMatch = html.match(/var\s+flashvars\s*=\s*\{([\s\S]*?)\};/i);
  if (!blockMatch) return result;
  const body = blockMatch[1];

  const pairRegex = /([a-zA-Z0-9_]+)\s*:\s*(?:'((?:\\'|[^'])*)'|"((?:\\"|[^"])*)"|(-?\d+(?:\.\d+)?))/g;
  let match: RegExpExecArray | null;
  while ((match = pairRegex.exec(body)) !== null) {
    const key = match[1];
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    result[key] = val.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\\//g, '/');
  }
  return result;
}

export function isVerificationChallengeHtml(html: string): boolean {
  if (!html) return false;
  const lower = html.toLowerCase();
  return (
    (lower.includes('ddos-guard') && !lower.includes('flashvars') && !lower.includes('thumb_title')) ||
    lower.includes('checking your browser before accessing') ||
    lower.includes('cf-browser-verification')
  );
}

export function parseVideoCards(html: string): VideoCard[] {
  const $ = cheerio.load(html);
  const cards: VideoCard[] = [];
  const seen = new Set<number>();

  $('.item.thumb').each((_, el) => {
    const $item = $(el);
    const $link = $item.find('a.th').first();
    const href = absolutizeUrl($link.attr('href'));
    if (!href || !/\/video\/\d+/i.test(href)) return;

    const attrId = Number.parseInt($item.attr('data-video-card-id') || '', 10);
    const { id: urlId, slug } = extractVideoIdAndSlug(href);
    const id = Number.isFinite(attrId) && attrId > 0 ? attrId : urlId;
    if (!id || seen.has(id)) return;
    seen.add(id);

    const $img = $item.find('img.thumb').first();
    const src = ($img.attr('src') || '').trim();
    const rdSrc = ($img.attr('data-rd-src') || '').trim();
    const rdJpg = ($img.attr('data-rd-jpg') || '').trim();
    const thumbUrl = absolutizeUrl(
      rdSrc || (!src.startsWith('data:') ? src : '') || rdJpg
    );
    const thumbFallbackUrl = absolutizeUrl(rdJpg || thumbUrl);

    const previewMp4Url = absolutizeUrl($item.find('.wrap_image').attr('data-preview'));
    const durationText = $item.find('.time').first().text().trim();
    const durationSec = parseDurationToSeconds(durationText);
    const title =
      $item.find('.thumb_title').first().text().trim() ||
      ($link.attr('title') || '').trim() ||
      `Video #${id}`;
    const isHd = $item.find('.quality').length > 0;

    const ratingRaw = $item.find('.rating').first().text().replace(/\s+/g, ' ').trim();
    const ratingMatch = ratingRaw.match(/(\d+)\s*%(?:\s*\((\d+)\))?/);
    const ratingPct = ratingMatch ? Number.parseInt(ratingMatch[1], 10) : 0;
    const votesCount = ratingMatch?.[2] ? Number.parseInt(ratingMatch[2], 10) : 0;

    const addedText = $item.find('.added').first().text().replace(/\s+/g, ' ').trim();
    const viewsText = $item.find('.views').first().text().replace(/\s+/g, ' ').trim();
    const commentsNum = Number.parseInt(viewsText.replace(/[^\d]/g, ''), 10);
    const commentsCount = Number.isFinite(commentsNum) ? commentsNum : 0;

    const uploaderRaw = Number.parseInt($item.attr('data-fu') || '', 10);

    cards.push({
      id,
      title,
      url: href,
      slug,
      thumbUrl,
      thumbFallbackUrl,
      previewMp4Url: previewMp4Url || undefined,
      durationText: durationText || formatDuration(durationSec),
      durationSec,
      isHd,
      ratingPct,
      votesCount,
      commentsCount,
      viewsText,
      addedText,
      watched: $item.hasClass('watched') || $item.find('.watched-badge').length > 0,
      tagIds: parseIdCsv($item.attr('data-ft')),
      categoryIds: parseIdCsv($item.attr('data-fc')),
      modelIds: parseIdCsv($item.attr('data-fm')),
      uploaderId: Number.isFinite(uploaderRaw) && uploaderRaw > 0 ? uploaderRaw : null,
    });
  });

  return cards;
}

export function parsePagination(html: string, currentPage = 1): PaginationInfo {
  const $ = cheerio.load(html);
  let maxPage = currentPage;
  let hasNext = false;

  $('.pagination-holder a, .pagination a, .load-more a').each((_, el) => {
    const $a = $(el);
    const text = $a.text().trim();
    const num = Number.parseInt(text, 10);
    if (Number.isFinite(num) && num > maxPage) {
      maxPage = num;
    }
    const params = $a.attr('data-parameters') || '';
    const fromMatch = params.match(/(?:from|from_videos[^:]*):(\d+)/);
    if (fromMatch) {
      const pNum = Number.parseInt(fromMatch[1], 10);
      if (Number.isFinite(pNum) && pNum > maxPage) maxPage = pNum;
    }
    if (/next/i.test($a.attr('class') || '') || /next/i.test(text)) {
      hasNext = true;
    }
  });

  if (maxPage > currentPage) hasNext = true;

  return {
    currentPage,
    totalPages: Math.max(currentPage, maxPage),
    hasNext,
    hasPrev: currentPage > 1,
  };
}

function parseQualityHeight(label: string): number {
  const m = label.match(/(\d{3,4})p/i);
  if (m) return Number.parseInt(m[1], 10);
  if (/4k|uhd/i.test(label)) return 2160;
  if (/hd/i.test(label)) return 720;
  return 360;
}

export function parseVideoDetail(html: string, pageUrl: string): VideoDetail {
  const $ = cheerio.load(html);
  const fv = parseFlashvars(html);
  const { id: urlId } = extractVideoIdAndSlug(pageUrl);
  const id = Number.parseInt(fv.video_id || '', 10) || urlId;

  const title =
    $('h1.title_video').first().text().trim() ||
    fv.video_title ||
    $('title').text().trim() ||
    `Video #${id}`;

  // Download links carry human file size labels (e.g. "MP4 1080p" + "24 MB")
  const downloadMetaByHeight = new Map<number, { downloadUrl: string; fileSizeText: string }>();
  $('a.tag_item_download').each((_, el) => {
    const $a = $(el);
    const href = absolutizeUrl($a.attr('href'));
    const sizeText = $a.find('.vp-sheet__meta').text().trim();
    const fullText = $a.text().replace(sizeText, '').trim();
    const h = parseQualityHeight(fullText || href);
    if (href) {
      downloadMetaByHeight.set(h, { downloadUrl: href, fileSizeText: sizeText });
    }
  });

  const qualityCandidates: Array<{ urlKey: string; textKey: string; hdKey?: string }> = [
    { urlKey: 'video_alt_url4', textKey: 'video_alt_url4_text', hdKey: 'video_alt_url4_hd' },
    { urlKey: 'video_alt_url3', textKey: 'video_alt_url3_text', hdKey: 'video_alt_url3_hd' },
    { urlKey: 'video_alt_url2', textKey: 'video_alt_url2_text', hdKey: 'video_alt_url2_hd' },
    { urlKey: 'video_alt_url', textKey: 'video_alt_url_text', hdKey: 'video_alt_url_hd' },
    { urlKey: 'video_url', textKey: 'video_url_text' },
  ];

  const qualities: VideoQuality[] = [];
  const seenLabels = new Set<string>();

  for (const cand of qualityCandidates) {
    const streamUrl = absolutizeUrl(fv[cand.urlKey]);
    if (!streamUrl) continue;
    const label = (fv[cand.textKey] || '').trim() || `${parseQualityHeight(streamUrl)}p`;
    if (seenLabels.has(label)) continue;
    seenLabels.add(label);

    const height = parseQualityHeight(label);
    const dlMeta = downloadMetaByHeight.get(height);

    qualities.push({
      label,
      height,
      streamUrl,
      downloadUrl: dlMeta?.downloadUrl || streamUrl,
      fileSizeText: dlMeta?.fileSizeText,
      isHd: height >= 720 || (cand.hdKey ? fv[cand.hdKey] === '1' : false),
    });
  }

  // Fallback to event_reporting2 or download links if flashvars omitted standard slots
  if (qualities.length === 0 && fv.event_reporting2) {
    const streamUrl = absolutizeUrl(fv.event_reporting2);
    qualities.push({
      label: 'MP4',
      height: 720,
      streamUrl,
      downloadUrl: streamUrl,
      isHd: true,
    });
  }
  if (qualities.length === 0 && downloadMetaByHeight.size > 0) {
    for (const [height, meta] of downloadMetaByHeight.entries()) {
      const cleanStream = meta.downloadUrl.replace(/&download=true(&download_filename=[^&]+)?/i, '');
      qualities.push({
        label: `${height}p`,
        height,
        streamUrl: cleanStream,
        downloadUrl: meta.downloadUrl,
        fileSizeText: meta.fileSizeText,
        isHd: height >= 720,
      });
    }
  }

  qualities.sort((a, b) => b.height - a.height);

  let timeline: TimelinePreviewConfig | null = null;
  if (fv.timeline_screens_url && fv.timeline_screens_url.includes('{time}')) {
    timeline = {
      urlTemplate: absolutizeUrl(fv.timeline_screens_url),
      intervalSec: Math.max(1, Number.parseInt(fv.timeline_screens_interval || '10', 10) || 10),
      count: Math.max(0, Number.parseInt(fv.timeline_screens_count || '0', 10) || 0),
    };
  }

  const posterUrl = absolutizeUrl(fv.preview_url || fv.preview_url1 || '');

  const tags: TaxonomyRef[] = [];
  const categories: TaxonomyRef[] = [];
  const models: TaxonomyRef[] = [];
  let uploader: TaxonomyRef | null = null;
  const seenTagSlugs = new Set<string>();
  const seenCatSlugs = new Set<string>();
  const seenModelSlugs = new Set<string>();

  $('.video_info a.tag_item, .tags_info a, .row_info a').each((_, el) => {
    const $a = $(el);
    if ($a.hasClass('tag_item_download') || $a.hasClass('tag_item_suggest')) return;
    const href = absolutizeUrl($a.attr('href'));
    const name = $a.text().replace(/\s+/g, ' ').trim();
    if (!href || !name) return;

    const slug = extractSlugFromPath(href);
    const idAttr = Number.parseInt($a.attr('data-id') || '', 10);
    const id = Number.isFinite(idAttr) && idAttr > 0 ? idAttr : null;

    if (href.includes('/tags/') && !seenTagSlugs.has(slug)) {
      seenTagSlugs.add(slug);
      tags.push({ id, name, slug, url: href });
    } else if (href.includes('/categories/') && !seenCatSlugs.has(slug)) {
      seenCatSlugs.add(slug);
      categories.push({ id, name, slug, url: href });
    } else if (href.includes('/models/') && !seenModelSlugs.has(slug)) {
      seenModelSlugs.add(slug);
      models.push({ id, name, slug, url: href });
    } else if (href.includes('/members/') && !uploader) {
      const mId = href.match(/\/members\/(\d+)/);
      uploader = {
        id: mId ? Number.parseInt(mId[1], 10) : id,
        name,
        slug,
        url: href,
      };
    }
  });

  // Fallback from flashvars comma-separated strings if DOM had fewer links
  if (tags.length === 0 && fv.video_tags) {
    for (const t of fv.video_tags.split(',').map((s) => s.trim()).filter(Boolean)) {
      const slug = t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      tags.push({ id: null, name: t, slug, url: `${R34V_BASE_URL}/tags/${slug}/` });
    }
  }
  if (categories.length === 0 && fv.video_categories) {
    for (const c of fv.video_categories.split(',').map((s) => s.trim()).filter(Boolean)) {
      const slug = c.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      categories.push({ id: null, name: c, slug, url: `${R34V_BASE_URL}/categories/${slug}/` });
    }
  }
  if (models.length === 0 && fv.video_models) {
    for (const m of fv.video_models.split(',').map((s) => s.trim()).filter(Boolean)) {
      const slug = m.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      models.push({ id: null, name: m, slug, url: `${R34V_BASE_URL}/models/${slug}/` });
    }
  }

  // Rating & votes
  const $likeBtn = $('.rate-like').first();
  const ariaLabel = $likeBtn.attr('aria-label') || '';
  const ariaMatch = ariaLabel.match(/(\d+)\s*%\s*of\s*(\d+)\s*votes/i);
  const scoreText = $('.vp-score').first().text().trim();
  const pctMatch = scoreText.match(/(\d+)\s*%/);
  const ratingPct = ariaMatch
    ? Number.parseInt(ariaMatch[1], 10)
    : pctMatch
      ? Number.parseInt(pctMatch[1], 10)
      : 0;
  const votesCount = ariaMatch ? Number.parseInt(ariaMatch[2], 10) : 0;

  let durationText = '';
  let viewsText = '';
  let addedText = '';
  $('.video_info .row_info .item_info, .video-meta-item, .info_item').each((_, el) => {
    const txt = $(el).text().replace(/\s+/g, ' ').trim();
    if (/duration/i.test(txt)) {
      const m = txt.match(/(\d+:\d+(?::\d+)?)/);
      if (m) durationText = m[1];
    } else if (/views/i.test(txt)) {
      viewsText = txt.replace(/views:?/i, '').trim();
    } else if (/added|submitted/i.test(txt)) {
      addedText = txt.replace(/added:?|submitted:?/i, '').trim();
    }
  });

  const description = $('.video_description, .row_description .text').first().text().trim();

  const comments: VideoComment[] = [];
  $('#list_comments .item, .list_comments .item, .comment_item').each((idx, el) => {
    const $c = $(el);
    const body = $c.find('.text_comment, .comment_text, .text').first().text().trim();
    if (!body) return;
    const $author = $c.find('.username, .author a, .name a').first();
    const author = $author.text().trim() || $c.find('.name, .author').first().text().trim() || 'Anonymous';
    const authorUrl = absolutizeUrl($author.attr('href')) || undefined;
    const dateText = $c.find('.date, .added, .time').first().text().trim();
    const scoreRaw = Number.parseInt($c.find('.rating, .votes').first().text().trim(), 10);
    comments.push({
      id: $c.attr('data-comment-id') || `c-${idx}`,
      author,
      authorUrl,
      dateText,
      body,
      score: Number.isFinite(scoreRaw) ? scoreRaw : 0,
    });
  });

  const relatedHtml = $('#custom_list_videos_related_videos').html() || '';
  const relatedVideos = relatedHtml ? parseVideoCards(relatedHtml) : [];

  const isFavorited = $('.button_fav.active, .button_fav.done, #delete_fav_0:not(.hidden)').length > 0;
  const isSubscribedUploader = $('[data-unsubscribe-to]').length > 0;

  return {
    id,
    title,
    url: absolutizeUrl(pageUrl),
    posterUrl,
    durationText,
    durationSec: parseDurationToSeconds(durationText),
    viewsText,
    addedText,
    ratingPct,
    votesCount,
    description,
    uploader,
    categories,
    models,
    tags,
    qualities,
    timeline,
    isFavorited,
    isSubscribedUploader,
    comments,
    relatedVideos,
  };
}

export function parseTaxonomyList(html: string, kind: TaxonomyKind): TaxonomyItem[] {
  const $ = cheerio.load(html);
  const items: TaxonomyItem[] = [];
  const seen = new Set<string>();

  const pathPrefix =
    kind === 'categories'
      ? '/categories/'
      : kind === 'tags'
        ? '/tags/'
        : kind === 'models'
          ? '/models/'
          : '/playlists/';

  $('.list_categories .item, .list_models .item, .list_tags .item, .list_playlists .item, .thumbs .item, a[href]').each(
    (_, el) => {
      const $el = $(el);
      const $a = $el.is('a') ? $el : $el.find('a').first();
      const href = absolutizeUrl($a.attr('href'));
      if (!href || !href.includes(pathPrefix)) return;
      const slug = extractSlugFromPath(href);
      if (!slug || seen.has(slug) || slug === kind) return;

      // Skip pagination / navigation links
      if (/^\d+$/.test(slug) && kind !== 'playlists') return;
      seen.add(slug);

      const $img = $el.find('img').first();
      const thumbUrl = absolutizeUrl(
        $img.attr('data-rd-src') || ($img.attr('src') && !$img.attr('src')!.startsWith('data:') ? $img.attr('src') : '')
      );
      const name =
        $el.find('.title, .name').first().text().trim() ||
        $a.attr('title')?.trim() ||
        $a.text().replace(/\s+/g, ' ').trim();
      if (!name) return;

      const countText = $el.find('.videos, .count, .total').first().text().replace(/[^\d]/g, '');
      const videoCount = countText ? Number.parseInt(countText, 10) : undefined;

      const ratingMatch = $el.find('.rating').first().text().match(/(\d+)\s*%/);
      const ratingPct = ratingMatch ? Number.parseInt(ratingMatch[1], 10) : undefined;

      const idMatch = href.match(/\/playlists\/(\d+)/);
      items.push({
        id: idMatch ? Number.parseInt(idMatch[1], 10) : null,
        name,
        slug,
        url: href,
        thumbUrl: thumbUrl || undefined,
        videoCount,
        ratingPct,
        kind,
      });
    }
  );

  return items;
}

export function parsePlaylistsFromHtml(html: string): PlaylistSummary[] {
  const $ = cheerio.load(html);
  const lists: PlaylistSummary[] = [];
  const seen = new Set<number>();

  $('a[href*="/playlists/"]').each((_, el) => {
    const $a = $(el);
    const href = absolutizeUrl($a.attr('href'));
    const m = href.match(/\/playlists\/(\d+)/);
    if (!m) return;
    const id = Number.parseInt(m[1], 10);
    if (!id || seen.has(id)) return;
    seen.add(id);

    const $parent = $a.closest('.item');
    const title =
      $parent.find('.title').first().text().trim() ||
      $a.attr('title')?.trim() ||
      $a.text().replace(/\s+/g, ' ').trim() ||
      `Playlist #${id}`;
    const countRaw = $parent.find('.videos, .count').first().text().replace(/[^\d]/g, '');
    const $img = $parent.find('img').first();
    const thumbUrl = absolutizeUrl($img.attr('data-rd-src') || $img.attr('src'));

    lists.push({
      id,
      title,
      videosCount: countRaw ? Number.parseInt(countRaw, 10) : 0,
      url: href,
      thumbUrl: thumbUrl || undefined,
    });
  });

  return lists;
}

export function parseLoginForm(html: string): { csrfToken: string; hasCaptcha: boolean } {
  const $ = cheerio.load(html);
  const csrfToken = $('input[name="remember_me_csrf_token"]').first().val()?.toString() || '';
  const hasCaptcha =
    html.includes('g-recaptcha') ||
    html.includes('h-captcha') ||
    html.includes('cf-turnstile') ||
    $('img[src*="/captcha/"]').length > 0;
  return { csrfToken, hasCaptcha };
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
