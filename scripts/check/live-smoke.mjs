import { log, runScript } from '../_common.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BASE = 'https://rule34video.com';

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Referer: `${BASE}/` } });
  return { status: res.status, text: await res.text() };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Live smoke failed: ${msg}`);
  log.ok(msg);
}

runScript('Check :: Live Smoke (read-only, rule34video.com)', async () => {
  const { createRequire } = await import('node:module');
  const path = await import('node:path');
  const { ROOT_DIR } = await import('../_common.mjs');
  const require = createRequire(import.meta.url);
  const parser = require(path.join(ROOT_DIR, 'dist-electron', 'shared', 'r34vParser.js'));

  const home = await get(`${BASE}/latest-updates/`);
  if (parser.isVerificationChallengeHtml(home.text)) {
    log.warn('Site returned a verification challenge; skipping live checks (not bypassing).');
    return;
  }
  const cards = parser.parseVideoCards(home.text);
  assert(cards.length > 0, `parsed ${cards.length} video cards from /latest-updates/`);
  assert(cards.every((c) => c.id > 0 && c.url), 'cards have ids and urls');

  const vid = await get(cards[0].url);
  const detail = parser.parseVideoDetail(vid.text, cards[0].url);
  assert(detail.qualities.length > 0, `video detail has ${detail.qualities.length} qualities (${detail.qualities.map((q) => q.label).join(', ')})`);
  assert(detail.qualities[0].streamUrl.startsWith('https://'), 'stream url is https');

  const ac = await get(`${BASE}/tags_json.php?term=over`);
  const json = JSON.parse(ac.text);
  assert(Array.isArray(json.items) && json.items.length > 0, 'tags_json.php autocomplete returns items');
});
