#!/usr/bin/env python3
"""Idempotently seed two personal growth plans for UI demonstrations."""

from __future__ import annotations

import argparse
import sys
from datetime import datetime, timedelta
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from backend.auth.service import get_user_by_username
from backend.database import SessionLocal
from backend.services.growth_service import growth_service


DEMO_PLANS = (
    {
        "title": "稳定睡前节律",
        "goal": "每天记录入睡时间，并在固定时间开始睡前缓冲。",
        "motivation": "先照顾睡眠，再逐步增加白天活动。",
        "weekly_target": 5,
        "days": 14,
        "progress": 35,
        "mood": "平静",
        "note": "昨晚比平时提前了 20 分钟上床。",
    },
    {
        "title": "午间十分钟散步",
        "goal": "工作日午间完成一次短散步，帮助打断持续紧绷。",
        "motivation": "用低门槛活动恢复身体节奏。",
        "weekly_target": 3,
        "days": 7,
        "progress": 60,
        "mood": "有压力",
        "note": "今天虽然忙，还是走了十分钟。",
    },
)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--username", default="admin")
    parser.add_argument(
        "--refresh",
        action="store_true",
        help="Refresh today's check-in and reopen demo plans as active.",
    )
    args = parser.parse_args()

    with SessionLocal() as db:
        user = get_user_by_username(db, args.username)
        if not user:
            print(f"user_not_found={args.username}")
            return 1
        user_id = user.user_id

    existing = {
        " ".join((item.get("title") or "").strip().casefold().split()): item
        for item in growth_service.list_plans(user_id)
    }
    created = 0
    seeded = 0
    for template in DEMO_PLANS:
        key = " ".join(template["title"].strip().casefold().split())
        plan = existing.get(key)
        if not plan:
            plan = growth_service.create_plan(
                user_id,
                title=template["title"],
                goal=template["goal"],
                motivation=template["motivation"],
                target_date=(
                    datetime.utcnow() + timedelta(days=template["days"])
                ).date().isoformat(),
                weekly_target=template["weekly_target"],
            )
            created += 1
        if int(plan.get("checkin_count") or 0) == 0 or args.refresh:
            growth_service.add_checkin(
                user_id,
                plan["plan_id"],
                progress=template["progress"],
                mood=template["mood"],
                note=template["note"],
            )
            seeded += 1
        if template["progress"] < 100:
            growth_service.update_plan(
                user_id,
                plan["plan_id"],
                {"status": "active"},
            )

    print(
        f"username={args.username} created={created} checkins={seeded} "
        f"visible_plans={len(growth_service.list_plans(user_id))}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
