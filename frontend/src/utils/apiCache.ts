type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

class ApiCache {
  private entries = new Map<string, CacheEntry<unknown>>();
  private inFlight = new Map<string, Promise<unknown>>();

  async get<T>(
    key: string,
    loader: () => Promise<T> | T,
    ttlMs = 15_000,
    force = false,
  ): Promise<T> {
    const now = Date.now();
    const cached = this.entries.get(key) as CacheEntry<T> | undefined;

    if (!force && cached && cached.expiresAt > now) {
      return cached.value;
    }
    if (!force && this.inFlight.has(key)) {
      return this.inFlight.get(key) as Promise<T>;
    }

    const request = Promise.resolve()
      .then(loader)
      .then((value) => {
        this.entries.set(key, {
          value,
          expiresAt: Date.now() + ttlMs,
        });
        return value;
      })
      .finally(() => this.inFlight.delete(key));

    this.inFlight.set(key, request);
    return request;
  }

  invalidate(prefix = ''): void {
    for (const key of this.entries.keys()) {
      if (!prefix || key.startsWith(prefix)) {
        this.entries.delete(key);
      }
    }
  }

  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
  }
}

export const apiCache = new ApiCache();
