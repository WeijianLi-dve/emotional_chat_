import { apiCache } from './apiCache';

describe('apiCache', () => {
  beforeEach(() => apiCache.clear());

  it('deduplicates concurrent requests and reuses the cached value', async () => {
    const loader = jest.fn().mockResolvedValue({ ok: true });
    const [first, second] = await Promise.all([
      apiCache.get('test', loader, 10000),
      apiCache.get('test', loader, 10000),
    ]);
    const third = await apiCache.get('test', loader, 10000);

    expect(first).toEqual({ ok: true });
    expect(second).toEqual(first);
    expect(third).toEqual(first);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('invalidates matching prefixes', async () => {
    await apiCache.get('sessions:user', () => Promise.resolve(1));
    apiCache.invalidate('sessions:');
    const value = await apiCache.get(
      'sessions:user',
      () => Promise.resolve(2)
    );
    expect(value).toBe(2);
  });
});
