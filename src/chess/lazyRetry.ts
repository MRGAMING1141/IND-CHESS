export const CHUNK_RELOAD_COOLDOWN_MS = 10_000;
const CHUNK_RELOAD_STORAGE_KEY = 'indchess:chunk-reload-at';

const DYNAMIC_IMPORT_ERROR_RE =
  /Failed to fetch dynamically imported module|ChunkLoadError|Loading chunk|Importing a module script failed/i;

export function isDynamicImportError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  return DYNAMIC_IMPORT_ERROR_RE.test(message);
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ImportRetryOptions {
  retries?: number;
  retryDelayMs?: number;
  nowMs?: number;
  storage?: StorageLike | null;
  onReload?: () => void;
  key?: string;
}

/**
 * Retries transient dynamic-import failures (e.g. dev-server restart or deploy skew)
 * and triggers at most one guarded page reload if a stale module hash still fails.
 */
export async function importWithRetry<T>(
  loader: () => Promise<T>,
  options: ImportRetryOptions = {},
): Promise<T> {
  const retries = Math.max(0, options.retries ?? 1);
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? 250);
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await loader();
    } catch (error) {
      lastError = error;
      if (!isDynamicImportError(error) || attempt === retries) {
        break;
      }
      if (retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
  }

  if (isDynamicImportError(lastError) && options.onReload) {
    const storageKey = options.key
      ? `${CHUNK_RELOAD_STORAGE_KEY}:${options.key}`
      : CHUNK_RELOAD_STORAGE_KEY;
    const now = options.nowMs ?? Date.now();
    let shouldReload = true;

    try {
      const storage = options.storage;
      if (storage) {
        const lastRaw = storage.getItem(storageKey);
        const lastTs = lastRaw ? Number(lastRaw) : 0;
        if (Number.isFinite(lastTs) && lastTs > 0 && now - lastTs < CHUNK_RELOAD_COOLDOWN_MS) {
          shouldReload = false;
        } else {
          storage.setItem(storageKey, String(now));
        }
      }
    } catch {
      // Storage unavailable (e.g., private WebView): allow one reload only if explicitly requested
      shouldReload = false;
    }

    if (shouldReload) {
      options.onReload();
      // Return a never-settling promise while the browser navigates to the fresh bundle
      return new Promise<T>(() => {});
    }
  }

  throw lastError;
}
