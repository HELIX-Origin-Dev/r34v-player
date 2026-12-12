import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheModulePath = path.join(root, 'dist-electron', 'electron', 'services', 'apiCache.js');

async function loadCacheModule() {
  assert.ok(fs.existsSync(cacheModulePath), 'apiCache.js must be built (run build::electron first)');
  return import(pathToFileURL(cacheModulePath).href);
}

function tmpCacheDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r34v-apicache-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('PersistentCache set/get round-trips and expires by disk TTL', async (t) => {
  const { PersistentCache } = await loadCacheModule();
  const dir = tmpCacheDir(t);
  const cache = new PersistentCache(dir);
  await cache.init();

  cache.set('catalog:x', { items: [1, 2, 3] }, { memoryTtlMs: 50, diskTtlMs: 80 });
  assert.deepEqual(cache.get('catalog:x'), { items: [1, 2, 3] });
  assert.equal(cache.get('missing'), null);

  await new Promise((r) => setTimeout(r, 120));
  assert.equal(cache.get('catalog:x'), null, 'entry must expire after disk TTL');
});

test('PersistentCache persists across instances and clears', async (t) => {
  const { PersistentCache } = await loadCacheModule();
  const dir = tmpCacheDir(t);

  const first = new PersistentCache(dir);
  await first.init();
  first.set('detail:42', { id: 42, title: 'Demo' }, { memoryTtlMs: 60_000, diskTtlMs: 60_000 });
  await first.flush();

  const second = new PersistentCache(dir);
  await second.init();
  assert.deepEqual(second.get('detail:42'), { id: 42, title: 'Demo' });
  assert.equal(second.stats().entries, 1);

  second.clear();
  await second.flush();
  const third = new PersistentCache(dir);
  await third.init();
  assert.equal(third.get('detail:42'), null);
  assert.equal(third.stats().entries, 0);
});

test('PersistentCache enforces entry-count cap with LRU eviction', async (t) => {
  const { PersistentCache } = await loadCacheModule();
  const dir = tmpCacheDir(t);
  const cache = new PersistentCache(dir, { maxEntries: 3, maxBytes: 1024 * 1024 });
  await cache.init();

  const ttl = { memoryTtlMs: 60_000, diskTtlMs: 60_000 };
  cache.set('a', { v: 'a' }, ttl);
  cache.set('b', { v: 'b' }, ttl);
  cache.set('c', { v: 'c' }, ttl);
  // Touch 'a' so 'b' becomes the least recently used.
  cache.get('a');
  cache.set('d', { v: 'd' }, ttl);

  assert.equal(cache.stats().entries, 3);
  assert.equal(cache.get('b'), null, 'least-recently-used entry must be evicted');
  assert.deepEqual(cache.get('a'), { v: 'a' });
});

test('hashCacheKeyPart is stable and scope-sensitive', async () => {
  const { hashCacheKeyPart } = await loadCacheModule();
  assert.equal(hashCacheKeyPart('{"user":1}'), hashCacheKeyPart('{"user":1}'));
  assert.notEqual(hashCacheKeyPart('{"user":1}'), hashCacheKeyPart('{"user":2}'));
});
