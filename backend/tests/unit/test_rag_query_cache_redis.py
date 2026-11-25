"""RAG cache can share values across workers through Redis."""

import json

from backend.modules.rag.core.query_cache import RagQueryCache


class FakeRedis:
    def __init__(self):
        self.values = {}

    def get(self, key):
        return self.values.get(key)

    def setex(self, key, ttl, value):
        self.values[key] = value

    def scan_iter(self, match, count):
        prefix = match.rstrip("*")
        return (key for key in list(self.values) if key.startswith(prefix))

    def delete(self, *keys):
        removed = 0
        for key in keys:
            if key in self.values:
                del self.values[key]
                removed += 1
        return removed


def test_redis_backend_is_shared_between_cache_instances():
    redis = FakeRedis()
    worker_a = RagQueryCache(redis_client=redis, namespace="xinyu:test")
    worker_b = RagQueryCache(redis_client=redis, namespace="xinyu:test")

    worker_a.set("query:one", {"results": ["shared"]})

    assert worker_a.backend == "redis"
    assert worker_b.get("query:one") == {"results": ["shared"]}
    assert json.loads(next(iter(redis.values.values())))["results"] == ["shared"]
    assert worker_b.stats()["entries"] == 1
    assert worker_b.invalidate("query:") == 1
    assert worker_a.get("query:one") is None
