export const R34V_BASE_URL = 'https://rule34video.com';

/**
 * Known ad, VAST pre-roll, popunder, and tracking domains observed on rule34video.com
 * plus common adult ad networks.
 */
export const AD_BLOCK_DOMAINS: readonly string[] = [
  // Directly observed on rule34video.com
  'smartfloralab.com',
  's.smartfloralab.com',
  'ku34bh9la09.com',
  's.ku34bh9la09.com',
  'sadbaguette.com',
  'engine.sadbaguette.com',
  'trialhd.com',
  'engine.trialhd.com',
  'jads.co',
  'poweredby.jads.co',
  'guidepaparazzisurface.com',
  'rule34gen.com',
  'googletagmanager.com',
  'www.googletagmanager.com',
  'google-analytics.com',
  'www.google-analytics.com',
  // Common adult popunder & VAST ad networks
  'exoclick.com',
  'exosrv.com',
  'realsrv.com',
  'syndication.realsrv.com',
  'trafficjunky.net',
  'trafficjunky.com',
  'juicyads.com',
  'tsyndicate.com',
  'ts-ads.com',
  'propellerads.com',
  'popads.net',
  'popcash.net',
  'adsterra.com',
  'highperformanceformat.com',
  'doubleclick.net',
  'googlesyndication.com',
  'adnxs.com',
  'chaturbate.com',
  'stripchat.com',
  'bongacams.com',
  'livejasmin.com',
  'camsoda.com',
  'crackrevenue.com',
  'clickadu.com',
  'hilltopads.net',
  'magsrv.com',
  'a.magsrv.com',
  'onclkds.com',
  'acscdn.com',
];

export const AD_BLOCK_PATH_PATTERNS: readonly RegExp[] = [
  /\/vast\.php/i,
  /\/banner/i,
  /\/popunder/i,
  /\/ads?\//i,
  /\/bn\.js/i,
  /\/jads\.js/i,
  /\/player\/stats\.php/i,
];

export const ALLOWED_TOP_LEVEL_HOSTS: readonly string[] = [
  'rule34video.com',
  'www.rule34video.com',
];

export const MEDIA_CDN_HOSTS: readonly string[] = [
  'rule34video.com',
  'boomio-cdn.com',
];

export function matchesDomainSuffix(hostname: string, domain: string): boolean {
  const h = hostname.toLowerCase();
  const d = domain.toLowerCase();
  return h === d || h.endsWith(`.${d}`);
}

export function isBlockedAdUrl(rawUrl: string): { blocked: boolean; domain: string; reason: string } {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();

    for (const domain of AD_BLOCK_DOMAINS) {
      if (matchesDomainSuffix(host, domain)) {
        return { blocked: true, domain: host, reason: `ad-domain:${domain}` };
      }
    }

    if (matchesDomainSuffix(host, 'rule34video.com')) {
      const fullPath = parsed.pathname + parsed.search;
      for (const rx of AD_BLOCK_PATH_PATTERNS) {
        if (rx.test(fullPath)) {
          return { blocked: true, domain: host, reason: `first-party-ad:${rx.source}` };
        }
      }
    }

    return { blocked: false, domain: host, reason: '' };
  } catch {
    return { blocked: false, domain: '', reason: '' };
  }
}

export function isAllowedNavigationUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    return ALLOWED_TOP_LEVEL_HOSTS.some((h) => matchesDomainSuffix(parsed.hostname, h));
  } catch {
    return false;
  }
}

export function needsRule34Referer(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return MEDIA_CDN_HOSTS.some((h) => matchesDomainSuffix(parsed.hostname, h));
  } catch {
    return false;
  }
}
