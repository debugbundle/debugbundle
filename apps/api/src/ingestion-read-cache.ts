/**
 * Bounded short-TTL in-process read cache for hot SDK ingestion and config reads
 * (project tokens, capture policies, active capture rules, active probes).
 * Uses a strict LRU cap and short TTL (default 15s) with explicit local invalidation
 * hooks on administrative mutations so writes are visible immediately.
 */
export interface BoundedTtlCache<Value> {
  get(key: string, nowMs?: number): Value | undefined;
  set(key: string, value: Value, nowMs?: number): void;
  delete(key: string): void;
  deleteByPrefix(prefix: string): void;
  clear(): void;
}

export function createBoundedTtlCache<Value>(options: {
  ttlMs?: number;
  maxEntries?: number;
} = {}): BoundedTtlCache<Value> {
  const ttlMs = Math.max(1_000, Math.trunc(options.ttlMs ?? 15_000));
  const maxEntries = Math.max(16, Math.trunc(options.maxEntries ?? 1_000));
  const entries = new Map<string, { value: Value; expiresAt: number }>();

  return {
    get(key: string, nowMs = Date.now()): Value | undefined {
      const entry = entries.get(key);
      if (entry === undefined) {
        return undefined;
      }
      if (entry.expiresAt <= nowMs) {
        entries.delete(key);
        return undefined;
      }
      // Refresh LRU recency order.
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },

    set(key: string, value: Value, nowMs = Date.now()): void {
      if (entries.has(key)) {
        entries.delete(key);
      } else if (entries.size >= maxEntries) {
        const oldestKey = entries.keys().next().value;
        if (oldestKey !== undefined) {
          entries.delete(oldestKey);
        }
      }
      entries.set(key, { value, expiresAt: nowMs + ttlMs });
    },

    delete(key: string): void {
      entries.delete(key);
    },

    deleteByPrefix(prefix: string): void {
      for (const key of entries.keys()) {
        if (key.startsWith(prefix)) {
          entries.delete(key);
        }
      }
    },

    clear(): void {
      entries.clear();
    }
  };
}

export interface HotIngestionReadCacheHandles {
  invalidateTokens(): void;
  invalidateProject(projectId: string): void;
  tokenCache: BoundedTtlCache<unknown>;
  policyCache: BoundedTtlCache<unknown>;
  rulesCache: BoundedTtlCache<unknown>;
  probesCache: BoundedTtlCache<unknown>;
}

export function createHotIngestionReadCaches(ttlMs = 15_000): HotIngestionReadCacheHandles {
  const tokenCache = createBoundedTtlCache<unknown>({ ttlMs, maxEntries: 1_000 });
  const policyCache = createBoundedTtlCache<unknown>({ ttlMs, maxEntries: 1_000 });
  const rulesCache = createBoundedTtlCache<unknown>({ ttlMs, maxEntries: 1_000 });
  const probesCache = createBoundedTtlCache<unknown>({ ttlMs, maxEntries: 1_000 });

  return {
    tokenCache,
    policyCache,
    rulesCache,
    probesCache,
    invalidateTokens() {
      tokenCache.clear();
    },
    invalidateProject(projectId: string) {
      policyCache.delete(projectId);
      rulesCache.deleteByPrefix(`${projectId}:`);
      probesCache.deleteByPrefix(`${projectId}:`);
    }
  };
}

