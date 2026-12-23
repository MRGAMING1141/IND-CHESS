import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHUNK_RELOAD_COOLDOWN_MS,
  importWithRetry,
  isDynamicImportError,
  type StorageLike,
} from './lazyRetry';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

test('isDynamicImportError detects Vite, Webpack, and Safari module load failures', () => {
  assert.equal(
    isDynamicImportError(
      new TypeError('Failed to fetch dynamically imported module: https://example.com/AdminPage.tsx'),
    ),
    true,
  );
  assert.equal(isDynamicImportError(new Error('ChunkLoadError: Loading chunk 4 failed.')), true);
  assert.equal(isDynamicImportError(new Error('Importing a module script failed.')), true);
  assert.equal(isDynamicImportError(new Error('Permission denied')), false);
  assert.equal(isDynamicImportError(null), false);
});

test('importWithRetry succeeds after transient dynamic import failure', async () => {
  let attempts = 0;
  const result = await importWithRetry(
    async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new TypeError('Failed to fetch dynamically imported module: /src/pages/AdminPage.tsx');
      }
      return { ok: true };
    },
    { retries: 1, retryDelayMs: 0 },
  );
  assert.deepEqual(result, { ok: true });
  assert.equal(attempts, 2);
});

test('importWithRetry triggers guarded reload once and suppresses reload loop within cooldown', async () => {
  const storage = createMemoryStorage();
  const baseNow = 1_700_000_000_000;
  let reloadCount = 0;

  // Within cooldown, should NOT call onReload and should rethrow
  storage.setItem('indchess:chunk-reload-at:Admin', String(baseNow - 1000));
  await assert.rejects(
    importWithRetry(
      async () => {
        throw new TypeError('Failed to fetch dynamically imported module: /src/pages/AdminPage.tsx');
      },
      {
        key: 'Admin',
        retries: 0,
        retryDelayMs: 0,
        nowMs: baseNow,
        storage,
        onReload: () => {
          reloadCount += 1;
        },
      },
    ),
    /Failed to fetch dynamically imported module/,
  );
  assert.equal(reloadCount, 0);

  // After cooldown expires, should trigger onReload once
  const later = baseNow + CHUNK_RELOAD_COOLDOWN_MS + 1;
  let triggered = false;
  const pending = importWithRetry(
    async () => {
      throw new TypeError('Failed to fetch dynamically imported module: /src/pages/AdminPage.tsx');
    },
    {
      key: 'Admin',
      retries: 0,
      retryDelayMs: 0,
      nowMs: later,
      storage,
      onReload: () => {
        triggered = true;
      },
    },
  );
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(triggered, true);
  assert.equal(storage.getItem('indchess:chunk-reload-at:Admin'), String(later));
  void pending;
});

test('importWithRetry does not retry non-chunk errors', async () => {
  let attempts = 0;
  await assert.rejects(
    importWithRetry(
      async () => {
        attempts += 1;
        throw new Error('Syntax error in component');
      },
      { retries: 2, retryDelayMs: 0 },
    ),
    /Syntax error in component/,
  );
  assert.equal(attempts, 1);
});
