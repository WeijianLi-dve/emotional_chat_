#!/usr/bin/env python3
"""Import historical JSONL A/B events into the management statistics tables."""

import argparse
import json
import os
import sys
from datetime import datetime
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

def _event_key(event):
    return (
        event.user_id,
        event.experiment_id,
        event.group,
        event.event_type,
        event.timestamp.isoformat() if event.timestamp else "",
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--file", default="logs/ab_test_events.jsonl")
    parser.add_argument("--experiment-id", default="")
    parser.add_argument(
        "--sqlite-path",
        default="data/emotional_chat_local.db",
    )
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    os.environ["USE_SQLITE"] = "1"
    os.environ["SQLITE_PATH"] = str(Path(args.sqlite_path).resolve())
    from backend.database import (  # noqa: E402
        ABTestEvent,
        ABTestGroupAssignment,
        DatabaseManager,
    )

    path = Path(args.file)
    if not path.exists():
        print("event_file_missing")
        return 1

    imported = 0
    skipped = 0
    with DatabaseManager() as db:
        existing = {
            _event_key(event)
            for event in db.db.query(ABTestEvent).all()
        }
        existing_assignments = {
            (assignment.experiment_id, assignment.user_id)
            for assignment in db.db.query(ABTestGroupAssignment).all()
        }
        for line in path.read_text(encoding="utf-8").splitlines():
            try:
                entry = json.loads(line)
            except json.JSONDecodeError:
                skipped += 1
                continue
            experiment_id = str(entry.get("experiment_id") or "")
            if args.experiment_id and experiment_id != args.experiment_id:
                continue
            timestamp = datetime.fromtimestamp(float(entry["timestamp"]))
            data = entry.get("data") if isinstance(entry.get("data"), dict) else {}
            event = ABTestEvent(
                user_id=str(entry.get("user_id") or ""),
                experiment_id=experiment_id,
                group=str(entry.get("group") or ""),
                event_type=str(entry.get("event") or ""),
                event_data=json.dumps(data, ensure_ascii=False),
                session_id=data.get("session_id"),
                timestamp=timestamp,
            )
            key = _event_key(event)
            if not event.user_id or not experiment_id or key in existing:
                skipped += 1
                continue
            if not args.dry_run:
                db.db.add(event)
                assignment_key = (experiment_id, event.user_id)
                if assignment_key not in existing_assignments:
                    db.db.add(
                        ABTestGroupAssignment(
                            user_id=event.user_id,
                            experiment_id=experiment_id,
                            group=event.group,
                        )
                    )
                    existing_assignments.add(assignment_key)
            existing.add(key)
            imported += 1
        if not args.dry_run:
            db.db.commit()

    print(
        f"imported={imported} skipped={skipped} "
        f"dry_run={str(args.dry_run).lower()}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
