"""Database-backed authentication throttling shared by all app workers."""

from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy.exc import IntegrityError

from backend.database import DatabaseManager, RateLimitBucket
from config import Config


class AuthRateLimitService:
    def _window_seconds(self) -> int:
        return max(1, int(Config.LOGIN_RATE_LIMIT_WINDOW_SEC))

    def _max_attempts(self) -> int:
        return max(1, int(Config.LOGIN_RATE_LIMIT_ATTEMPTS))

    def is_limited(
        self,
        scope_key: str,
        *,
        max_attempts: int | None = None,
        window_seconds: int | None = None,
    ) -> bool:
        now = datetime.utcnow()
        cutoff = now - timedelta(
            seconds=max(1, int(window_seconds or self._window_seconds()))
        )
        limit = max(1, int(max_attempts or self._max_attempts()))
        with DatabaseManager() as db:
            row = (
                db.db.query(RateLimitBucket)
                .filter(RateLimitBucket.scope_key == scope_key)
                .first()
            )
            if not row or row.window_started_at <= cutoff:
                return False
            return int(row.failure_count or 0) >= limit

    def record_failure(
        self,
        scope_key: str,
        *,
        window_seconds: int | None = None,
    ) -> int:
        now = datetime.utcnow()
        cutoff = now - timedelta(
            seconds=max(1, int(window_seconds or self._window_seconds()))
        )
        for insert_attempt in range(2):
            with DatabaseManager() as db:
                row = (
                    db.db.query(RateLimitBucket)
                    .filter(RateLimitBucket.scope_key == scope_key)
                    .with_for_update()
                    .first()
                )
                if row is None:
                    row = RateLimitBucket(
                        scope_key=scope_key,
                        failure_count=1,
                        window_started_at=now,
                    )
                    db.db.add(row)
                    try:
                        db.db.commit()
                        return 1
                    except IntegrityError:
                        # Another worker inserted the same bucket after our
                        # lookup. Retry once so the unique constraint becomes
                        # an atomic cross-worker counter, not a failed login.
                        db.db.rollback()
                        if insert_attempt == 0:
                            continue
                        raise
                if row.window_started_at <= cutoff:
                    row.failure_count = 1
                    row.window_started_at = now
                else:
                    row.failure_count = int(row.failure_count or 0) + 1
                row.updated_at = now
                db.db.commit()
                return int(row.failure_count or 0)
        raise RuntimeError("rate limit counter update failed")

    def clear(self, scope_key: str) -> None:
        with DatabaseManager() as db:
            db.db.query(RateLimitBucket).filter(
                RateLimitBucket.scope_key == scope_key
            ).delete(synchronize_session=False)
            db.db.commit()


auth_rate_limit_service = AuthRateLimitService()
