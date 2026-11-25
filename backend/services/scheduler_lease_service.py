"""Database lease service for multi-process scheduler safety."""

from __future__ import annotations

import os
import socket
import uuid
from datetime import datetime, timedelta

from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError

from backend.database import DatabaseManager, SchedulerLock


class SchedulerLeaseService:
    def __init__(self):
        self.instance_id = (
            f"{socket.gethostname()}:{os.getpid()}:{uuid.uuid4().hex[:8]}"
        )

    def acquire(self, name: str, ttl_seconds: int) -> bool:
        now = datetime.utcnow()
        lease_until = now + timedelta(seconds=max(15, ttl_seconds))
        with DatabaseManager() as db:
            updated = (
                db.db.query(SchedulerLock)
                .filter(
                    SchedulerLock.lock_name == name,
                    or_(
                        SchedulerLock.owner_id == self.instance_id,
                        SchedulerLock.locked_until <= now,
                    ),
                )
                .update(
                    {
                        SchedulerLock.owner_id: self.instance_id,
                        SchedulerLock.locked_until: lease_until,
                        SchedulerLock.updated_at: now,
                    },
                    synchronize_session=False,
                )
            )
            if updated:
                db.db.commit()
                return True

            existing = (
                db.db.query(SchedulerLock.id)
                .filter(SchedulerLock.lock_name == name)
                .first()
            )
            if existing is not None:
                db.db.rollback()
                return False

            try:
                db.db.add(
                    SchedulerLock(
                        lock_name=name,
                        owner_id=self.instance_id,
                        locked_until=lease_until,
                    )
                )
                db.db.commit()
                return True
            except IntegrityError:
                # Another worker inserted the same lease between our lookup and
                # insert. The unique constraint decides the winner.
                db.db.rollback()
                return False

    def release(self, name: str) -> None:
        with DatabaseManager() as db:
            (
                db.db.query(SchedulerLock)
                .filter(
                    SchedulerLock.lock_name == name,
                    SchedulerLock.owner_id == self.instance_id,
                )
                .update(
                    {
                        SchedulerLock.locked_until: datetime.utcnow(),
                        SchedulerLock.updated_at: datetime.utcnow(),
                    },
                    synchronize_session=False,
                )
            )
            db.db.commit()


scheduler_lease_service = SchedulerLeaseService()
