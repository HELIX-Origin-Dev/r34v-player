import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shared = (name) => require(path.join(root, 'dist-electron', 'shared', name));

const parser = shared('r34vParser.js');
const fmt = shared('format.js');
const filter = shared('hardFilter.js');
const rules = shared('adblockRules.js');

const CARD_HTML = `
<div class="thumbs">
<div class="item thumb video_1" data-video-card-id="4772054" data-ft="11,22" data-fc="199,5" data-fm="45285" data-fu="777">
  <a class="th" href="https://rule34video.com/video/4772054/gta-6-vicki-x-dog/" title="[GTA 6] Vicki x Dog">
    <div class="img wrap_image" data-preview="https://rule34video.com/get_file/51/x/4772054_preview.mp4/">
      <img class="thumb" src="https://rule34video.com/contents/videos_screenshots/4772000/4772054/336x189/3.jpg" data-rd-jpg="https://rule34video.com/contents/videos_screenshots/4772000/4772054/320x180/3.jpg"/>
      <div class="quality"><svg></svg></div>
      <div class="time">1:02:03</div>
    </div>
    <div class="thumb_title">[GTA 6] Vicki x Dog</div>
    <div class="thumb_info">
      <div class="added">1 hour ago</div>
      <div class="rating">83% (6)</div>
      <div class="views">2</div>
    </div>
  </a>
</div>
<div class="item thumb video_1" data-video-card-id="9" data-ft="" data-fc="" data-fm="" data-fu="">
  <a class="th" href="https://rule34video.com/video/9/short/" title="Short clip">
    <div class="img wrap_image"><img class="thumb" src="/a.jpg"/><div class="time">0:20</div></div>
    <div class="thumb_title">Short clip</div>
    <div class="rating">20% (10)</div>
  </a>
</div>
</div>`;

const VIDEO_HTML = `
<h1 class="title_video">Test Video</h1>
<script>
var flashvars = {
  video_id: '123', video_title: 'Test Video',
  video_categories: '3D, Overwatch', video_tags: 'a tag, b tag', video_models: 'Some Artist',
  video_url: 'https://rule34video.com/get_file/1/a/123_360.mp4/?v-acctoken=AAA', video_url_text: '360p',
  video_alt_url: 'https://rule34video.com/get_file/1/b/123_480p.mp4/?v-acctoken=BBB', video_alt_url_text: '480p',
  video_alt_url3: 'https://rule34video.com/get_file/1/d/123_1080p.mp4/?v-acctoken=DDD', video_alt_url3_text: '1080p', video_alt_url3_hd: '1',
  timeline_screens_url: 'https://rule34video.com/contents/videos_screenshots/0/123/timelines/360p/196x109/{time}.jpg',
  timeline_screens_interval: '10', timeline_screens_count: '5',
  preview_url: 'https://rule34video.com/contents/videos_screenshots/0/123/preview.jpg',
  adv_pre_vast: 'https://s.smartfloralab.com/v1/vast.php?idzone=1566'
};
</script>
<a class="tag_item tag_item_download" href="https://rule34video.com/get_file/1/d/123_1080p.mp4/?v-acctoken=DDD&download=true&download_filename=x_1080p.mp4">MP4 1080p<span class="vp-sheet__meta">24 MB</span></a>
<a class="rate-like" aria-label="Like, 83% of 18 votes"></a>
`;

test('duration helpers', () => {
  assert.equal(parser.parseDurationToSeconds('1:02:03'), 3723);
  assert.equal(parser.parseDurationToSeconds('0:46'), 46);
  assert.equal(parser.parseDurationToSeconds('bad'), 0);
  assert.equal(parser.formatDuration(3723), '1:02:03');
  assert.equal(parser.formatDuration(46), '0:46');
});

test('parseVideoCards extracts ids, filters data and preview', () => {
  const cards = parser.parseVideoCards(CARD_HTML);
  assert.equal(cards.length, 2);
  const c = cards[0];
  assert.equal(c.id, 4772054);
  assert.deepEqual(c.tagIds, [11, 22]);
  assert.deepEqual(c.categoryIds, [199, 5]);
  assert.deepEqual(c.modelIds, [45285]);
  assert.equal(c.uploaderId, 777);
  assert.equal(c.isHd, true);
  assert.equal(c.durationSec, 3723);
  assert.equal(c.ratingPct, 83);
  assert.equal(c.votesCount, 6);
  assert.ok(c.previewMp4Url.endsWith('4772054_preview.mp4/'));
  assert.equal(cards[1].thumbUrl, 'https://rule34video.com/a.jpg');
});

test('parseFlashvars never evals and reads values', () => {
  const fv = parser.parseFlashvars(VIDEO_HTML);
  assert.equal(fv.video_id, '123');
  assert.equal(fv.video_alt_url3_text, '1080p');
});

test('parseVideoDetail sorts qualities and builds timeline', () => {
  const d = parser.parseVideoDetail(VIDEO_HTML, 'https://rule34video.com/video/123/test/');
  assert.equal(d.id, 123);
  assert.equal(d.title, 'Test Video');
  assert.deepEqual(d.qualities.map((q) => q.label), ['1080p', '480p', '360p']);
  assert.equal(d.qualities[0].fileSizeText, '24 MB');
  assert.ok(d.qualities[0].downloadUrl.includes('download=true'));
  assert.equal(d.timeline.intervalSec, 10);
  assert.equal(d.timeline.count, 5);
  assert.equal(d.ratingPct, 83);
  assert.equal(d.votesCount, 18);
  assert.equal(d.tags.length, 2);
  assert.equal(d.categories[0].name, '3D');
});

test('parseLoginForm reads csrf token', () => {
  const r = parser.parseLoginForm('<form><input type="hidden" name="remember_me_csrf_token" value="abc123"/></form>');
  assert.equal(r.csrfToken, 'abc123');
  assert.equal(r.hasCaptcha, false);
});

test('buildFeedUrl composes search with filters and skip items', () => {
  const url = parser.buildFeedUrl(
    { feed: 'search', query: 'over watch', page: 2, tagIds: ['1', '2'], categoryIds: ['9'], modelIds: ['5'], sortBy: 'rating' },
    ['tag:7', 'model:8']
  );
  assert.ok(url.startsWith('https://rule34video.com/search/over%20watch/2/?'));
  const qs = new URL(url).searchParams;
  assert.equal(qs.get('tag_ids'), 'all,1,2');
  assert.equal(qs.get('category_ids'), 'all,9');
  assert.equal(qs.get('model_ids'), '5');
  assert.equal(qs.get('sort_by'), 'rating');
  assert.equal(qs.get('temp_skip_items'), 'tag:7,model:8');
  assert.equal(parser.buildFeedUrl({ feed: 'latest' }), 'https://rule34video.com/latest-updates/');
  assert.equal(parser.buildFeedUrl({ feed: 'home' }), 'https://rule34video.com/');
});

test('applyHardFilter removes by ids, keywords, duration, rating and account filters', () => {
  const cards = parser.parseVideoCards(CARD_HTML);
  const base = { ...filter.DEFAULT_HARD_FILTER };

  assert.equal(filter.applyHardFilter(cards, base).items.length, 2);

  let r = filter.applyHardFilter(cards, { ...base, blockedTags: [{ id: 22, label: 't' }] });
  assert.deepEqual(r.items.map((c) => c.id), [9]);
  assert.equal(r.hiddenCount, 1);

  r = filter.applyHardFilter(cards, { ...base, mutedKeywords: ['SHORT'] });
  assert.deepEqual(r.items.map((c) => c.id), [4772054]);

  r = filter.applyHardFilter(cards, { ...base, minDurationSec: 60 });
  assert.deepEqual(r.items.map((c) => c.id), [4772054]);

  r = filter.applyHardFilter(cards, { ...base, minRatingPct: 50 });
  assert.deepEqual(r.items.map((c) => c.id), [4772054]);

  r = filter.applyHardFilter(cards, base, { loggedIn: true, tags: [], categories: [5], models: [], uploaders: [] });
  assert.deepEqual(r.items.map((c) => c.id), [9]);

  r = filter.applyHardFilter(cards, { ...base, syncAccountFilters: false }, { loggedIn: true, tags: [], categories: [5], models: [], uploaders: [] });
  assert.equal(r.items.length, 2);

  r = filter.applyHardFilter(cards, { ...base, enabled: false, blockedTags: [{ id: 22, label: 't' }] });
  assert.equal(r.items.length, 2);
});

test('buildServerSkipItems merges config and account filters', () => {
  const items = filter.buildServerSkipItems(
    { ...filter.DEFAULT_HARD_FILTER, blockedTags: [{ id: 1, label: 'a' }], blockedModels: [{ id: 3, label: 'm' }] },
    { loggedIn: true, tags: [1, 2], categories: [4], models: [], uploaders: [] }
  );
  assert.deepEqual(items.sort(), ['category:4', 'model:3', 'tag:1', 'tag:2']);
});

test('adblock rules block ad hosts and allow site hosts', () => {
  assert.equal(rules.isBlockedAdUrl('https://s.smartfloralab.com/v1/vast.php?idzone=1').blocked, true);
  assert.equal(rules.isBlockedAdUrl('https://poweredby.jads.co/js/jads.js').blocked, true);
  assert.equal(rules.isBlockedAdUrl('https://rule34video.com/get_file/1/a/1.mp4/').blocked, false);
  assert.equal(rules.isBlockedAdUrl('https://us-cdn05-prem.boomio-cdn.com/remote_control.php?file=x').blocked, false);
  assert.equal(rules.isAllowedNavigationUrl('https://rule34video.com/video/1/'), true);
  assert.equal(rules.isAllowedNavigationUrl('http://rule34video.com/video/1/'), false);
  assert.equal(rules.isAllowedNavigationUrl('https://evil.example.com/'), false);
  assert.equal(rules.isAllowedNavigationUrl('javascript:alert(1)'), false);
  assert.equal(rules.needsRule34Referer('https://x.boomio-cdn.com/a'), true);
});

test('stream key sanitization and HTTP Range parsing', () => {
  assert.equal(fmt.buildStreamKey(4772054, '1080p'), '4772054_1080p');
  assert.equal(fmt.buildStreamKey(12, '4K UHD / MP4!'), '12_4kuhdmp4');

  assert.deepEqual(fmt.parseHttpRange(null, 1000), { start: 0, end: 999, isRange: false });
  assert.deepEqual(fmt.parseHttpRange('bytes=0-499', 1000), { start: 0, end: 499, isRange: true });
  assert.deepEqual(fmt.parseHttpRange('bytes=500-', 1000), { start: 500, end: 999, isRange: true });
  assert.deepEqual(fmt.parseHttpRange('bytes=500-9999', 1000), { start: 500, end: 999, isRange: true });
  assert.deepEqual(fmt.parseHttpRange('bytes=-200', 1000), { start: 800, end: 999, isRange: true });
  assert.equal(fmt.parseHttpRange('bytes=1000-', 1000), null);
  assert.equal(fmt.parseHttpRange('bytes=500-100', 1000), null);
  assert.equal(fmt.parseHttpRange('invalid', 1000), null);
});

test('bundled bgWorker runs standalone outside repo without node_modules', async () => {
  const srcWorker = path.join(root, 'dist-electron', 'electron', 'workers', 'bgWorker.js');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'r34v-bgworker-'));
  const copiedWorker = path.join(tmpDir, 'bgWorker.js');
  fs.copyFileSync(srcWorker, copiedWorker);

  const worker = new Worker(copiedWorker);
  const call = (id, op, payload) =>
    new Promise((resolve, reject) => {
      const onMsg = (msg) => {
        if (msg.id !== id) return;
        cleanup();
        resolve(msg);
      };
      const onErr = (err) => {
        cleanup();
        reject(err);
      };
      const cleanup = () => {
        worker.off('message', onMsg);
        worker.off('error', onErr);
      };
      worker.on('message', onMsg);
      worker.on('error', onErr);
      worker.postMessage({ id, op, payload });
    });

  try {
    const pinRes = await call(1, 'hashPin', { pin: '1234' });
    assert.equal(pinRes.ok, true);
    assert.ok(pinRes.result.salt && pinRes.result.hash);

    const verifyOk = await call(2, 'verifyPin', {
      pin: '1234',
      salt: pinRes.result.salt,
      hash: pinRes.result.hash,
    });
    assert.equal(verifyOk.ok, true);
    assert.equal(verifyOk.result, true);

    const verifyBad = await call(3, 'verifyPin', {
      pin: '9999',
      salt: pinRes.result.salt,
      hash: pinRes.result.hash,
    });
    assert.equal(verifyBad.ok, true);
    assert.equal(verifyBad.result, false);

    const adRes = await call(4, 'matchAdblockUrl', {
      url: 'https://example.com/script.js',
      sourceUrl: 'https://rule34video.com/',
      type: 'script',
    });
    assert.equal(adRes.ok, true);
    assert.equal(adRes.result.match, false);

    const formRes = await call(5, 'parseLoginFormHtml', {
      html: '<form><input type="hidden" name="remember_me_csrf_token" value="tok_xyz"/></form>',
    });
    assert.equal(formRes.ok, true);
    assert.equal(formRes.result.csrfToken, 'tok_xyz');
    assert.equal(formRes.result.hasCaptcha, false);

    const catRes = await call(6, 'parseCatalogHtml', {
      html: '<div class="item thumb" data-video-card-id="42" data-ft="1"><a class="th" href="/video/42/demo/"><div class="img wrap_image"><img class="thumb" src="/a.jpg"/><div class="time">01:00</div></div><div class="thumb_title">Demo</div></a></div>',
      currentPage: 1,
      hardFilter: { ...filter.DEFAULT_HARD_FILTER },
      accountFilters: { loggedIn: false, tags: [], categories: [], models: [], uploaders: [] },
    });
    assert.equal(catRes.ok, true);
    assert.equal(catRes.result.items.length, 1);
    assert.equal(catRes.result.items[0].id, 42);
  } finally {
    await worker.terminate();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('electron main process never loads cheerio/adblocker or sync FS/crypto on main thread', () => {
  const electronDistDir = path.join(root, 'dist-electron', 'electron');
  const workerFile = path.resolve(electronDistDir, 'workers', 'bgWorker.js');
  const files = [];

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) files.push(full);
    }
  };
  walk(electronDistDir);
  assert.ok(files.length > 0, 'Expected compiled Electron JS files');

  const forbidden = [
    /require\(['"](?:\.\.\/)*shared\/r34vParser['"]\)/,
    /require\(['"]cheerio['"]\)/,
    /require\(['"]@ghostery\/adblocker(?:-electron)?['"]\)/,
    /\b(?:readFileSync|writeFileSync|readdirSync|statSync|unlinkSync|rmSync|mkdirSync|existsSync|pbkdf2Sync)\b/,
  ];

  for (const file of files) {
    if (path.resolve(file) === workerFile) continue;
    const src = fs.readFileSync(file, 'utf8');
    for (const pattern of forbidden) {
      assert.equal(
        pattern.test(src),
        false,
        `Forbidden main-thread pattern ${pattern} found in ${path.relative(root, file)}`
      );
    }
  }
});
