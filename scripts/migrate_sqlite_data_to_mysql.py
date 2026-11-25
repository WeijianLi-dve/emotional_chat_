#!/usr/bin/env python3
"""Merge legacy SQLite business data into the current MySQL database."""

from __future__ import annotations

import argparse
import sys
from collections import Counter
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from sqlalchemy import MetaData, Table, create_engine, inspect, select


PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))
load_dotenv(PROJECT_ROOT / "config.env")


EPHEMERAL_TABLES = {
    "alembic_version",
    "password_reset_tokens",
    "refresh_tokens",
    "runtime_config_audits",
    "runtime_feature_flags",
    "scheduler_locks",
    "sso_login_codes",
    "user_verification_codes",
}

TABLE_PRIORITY = (
    "care_preferences",
    "user_consents",
    "user_personalizations",
    "user_profiles",
    "chat_sessions",
    "chat_messages",
    "emotion_analysis",
    "user_feedback",
    "response_evaluations",
    "memory_items",
    "user_memory_policies",
    "user_memory_summaries",
    "conversation_summaries",
    "growth_plans",
    "growth_plan_checkins",
    "growth_reminders",
    "mood_journal_entries",
    "user_growth_coach_states",
    "self_help_favorites",
    "self_help_practice_records",
    "user_content_favorites",
    "ab_test_experiments",
    "ab_test_group_assignments",
    "ab_test_events",
)

MESSAGE_REFERENCE_COLUMNS = ("message_id", "source_message_id")
NATURAL_UNIQUE_OVERRIDES = {
    "user_consents": (("user_id", "consent_type"),),
    "model_usage_records": (
        (
            "user_id",
            "session_id",
            "model",
            "input_tokens",
            "output_tokens",
            "created_at",
        ),
    ),
}


def _normalize(value: Any) -> Any:
    if isinstance(value, datetime):
        normalized = value.replace(tzinfo=None)
        if normalized.microsecond:
            normalized += timedelta(microseconds=500_000)
        return normalized.replace(microsecond=0).isoformat(sep=" ")
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, str) and len(value) >= 19:
        candidate = value.strip()
        if candidate[4:5] == "-" and candidate[7:8] == "-":
            try:
                parsed = datetime.fromisoformat(
                    candidate.replace("Z", "+00:00")
                )
                normalized = parsed.replace(tzinfo=None)
                if normalized.microsecond:
                    normalized += timedelta(microseconds=500_000)
                return normalized.replace(microsecond=0).isoformat(sep=" ")
            except ValueError:
                pass
    return value


def _fingerprint(row: dict[str, Any], columns: list[str]) -> tuple:
    return tuple(_normalize(row.get(column)) for column in columns)


def _unique_column_sets(
    inspector,
    table_name: str,
    columns: set[str],
) -> list[tuple[str, ...]]:
    candidates: list[tuple[str, ...]] = []
    for constraint in inspector.get_unique_constraints(table_name):
        values = tuple(constraint.get("column_names") or ())
        if values and values not in candidates:
            candidates.append(values)
    for index in inspector.get_indexes(table_name):
        values = tuple(index.get("column_names") or ())
        if index.get("unique") and values and values not in candidates:
            candidates.append(values)
    return [
        values
        for values in candidates
        if values and all(column in columns for column in values)
    ]


def _ordered_tables(common_tables: set[str]) -> list[str]:
    ordered = [name for name in TABLE_PRIORITY if name in common_tables]
    ordered.extend(
        sorted(
            common_tables
            - set(ordered)
            - EPHEMERAL_TABLES
            - {"users"}
        )
    )
    return ordered


def _target_indexes(
    target_rows: list[dict[str, Any]],
    *,
    unique_sets: list[tuple[str, ...]],
    fingerprint_columns: list[str],
) -> tuple[dict, dict]:
    unique_lookup = {}
    for unique_columns in unique_sets:
        unique_lookup[unique_columns] = {
            _fingerprint(row, list(unique_columns)): row
            for row in target_rows
            if all(row.get(column) is not None for column in unique_columns)
        }
    fingerprints = {
        _fingerprint(row, fingerprint_columns): row
        for row in target_rows
    }
    return unique_lookup, fingerprints


def migrate_engines(
    source_engine,
    target_engine,
    *,
    apply: bool,
) -> dict[str, Counter]:
    """Merge all non-ephemeral tables and return per-table action counts."""
    source_inspector = inspect(source_engine)
    target_inspector = inspect(target_engine)
    source_tables = set(source_inspector.get_table_names())
    target_tables = set(target_inspector.get_table_names())
    common_tables = source_tables & target_tables

    source_metadata = MetaData()
    target_metadata = MetaData()
    stats: dict[str, Counter] = {}
    message_id_map: dict[int, int] = {}
    pending_branches: list[tuple[Any, Any]] = []

    with source_engine.connect() as source_connection:
        target_connection = target_engine.connect()
        transaction = target_connection.begin()
        try:
            for table_name in _ordered_tables(common_tables):
                source_table = Table(
                    table_name,
                    source_metadata,
                    autoload_with=source_engine,
                )
                target_table = Table(
                    table_name,
                    target_metadata,
                    autoload_with=target_engine,
                )
                common_columns = [
                    column.name
                    for column in source_table.columns
                    if column.name in target_table.columns
                ]
                non_pk_columns = [
                    column
                    for column in common_columns
                    if not target_table.columns[column].primary_key
                ]
                source_rows = [
                    dict(row)
                    for row in source_connection.execute(
                        select(source_table)
                    ).mappings()
                ]
                target_rows = [
                    dict(row)
                    for row in target_connection.execute(
                        select(target_table)
                    ).mappings()
                ]
                pk_columns = [
                    column.name
                    for column in target_table.primary_key.columns
                ]
                unique_sets = _unique_column_sets(
                    target_inspector,
                    table_name,
                    set(common_columns),
                )
                for candidate in NATURAL_UNIQUE_OVERRIDES.get(table_name, ()):
                    if (
                        candidate not in unique_sets
                        and all(column in common_columns for column in candidate)
                    ):
                        unique_sets.append(candidate)
                unique_lookup, fingerprints = _target_indexes(
                    target_rows,
                    unique_sets=unique_sets,
                    fingerprint_columns=non_pk_columns,
                )
                seen_source_fingerprints = set()
                table_stats = Counter()

                for source_row in source_rows:
                    values = {
                        column: source_row.get(column)
                        for column in common_columns
                        if not target_table.columns[column].primary_key
                    }
                    if table_name != "chat_messages":
                        for column in MESSAGE_REFERENCE_COLUMNS:
                            if (
                                column in values
                                and values[column] in message_id_map
                            ):
                                values[column] = message_id_map[values[column]]

                    matched_row = None
                    for unique_columns in unique_sets:
                        if not all(
                            values.get(column) is not None
                            for column in unique_columns
                        ):
                            continue
                        matched_row = unique_lookup[unique_columns].get(
                            _fingerprint(values, list(unique_columns))
                        )
                        if matched_row is not None:
                            break

                    source_fingerprint = _fingerprint(
                        values,
                        non_pk_columns,
                    )
                    if matched_row is None:
                        matched_row = fingerprints.get(source_fingerprint)

                    if matched_row is not None:
                        target_id = (
                            matched_row.get(pk_columns[0])
                            if len(pk_columns) == 1
                            else None
                        )
                        changed = any(
                            _normalize(matched_row.get(column))
                            != _normalize(values.get(column))
                            for column in non_pk_columns
                        )
                        action = "updated" if changed else "unchanged"
                        if apply and changed:
                            target_connection.execute(
                                target_table.update()
                                .where(
                                    target_table.columns[pk_columns[0]]
                                    == target_id
                                )
                                .values(**values)
                            )
                        if table_name == "chat_messages" and target_id:
                            message_id_map[source_row["id"]] = int(target_id)
                    elif source_fingerprint in seen_source_fingerprints:
                        action = "duplicate_source"
                    else:
                        action = "inserted" if apply else "would_insert"
                        if apply:
                            result = target_connection.execute(
                                target_table.insert().values(**values)
                            )
                            target_id = result.inserted_primary_key[0]
                            if table_name == "chat_messages":
                                message_id_map[source_row["id"]] = int(
                                    target_id
                                )
                            target_row = {**values}
                            if len(pk_columns) == 1:
                                target_row[pk_columns[0]] = target_id
                            target_rows.append(target_row)
                            fingerprints[source_fingerprint] = target_row
                            for unique_columns in unique_sets:
                                if all(
                                    target_row.get(column) is not None
                                    for column in unique_columns
                                ):
                                    unique_lookup[unique_columns][
                                        _fingerprint(
                                            target_row,
                                            list(unique_columns),
                                        )
                                    ] = target_row
                    if table_name == "chat_sessions":
                        branched_from = source_row.get("branched_from_message_id")
                        if branched_from is not None:
                            pending_branches.append(
                                (source_row.get("session_id"), branched_from)
                            )
                    seen_source_fingerprints.add(source_fingerprint)
                    table_stats[action] += 1
                stats[table_name] = table_stats
            if apply:
                if pending_branches:
                    session_table = Table(
                        "chat_sessions",
                        target_metadata,
                        autoload_with=target_engine,
                    )
                    for session_id, old_message_id in pending_branches:
                        new_message_id = message_id_map.get(old_message_id)
                        if session_id and new_message_id is not None:
                            target_connection.execute(
                                session_table.update()
                                .where(
                                    session_table.c.session_id == session_id
                                )
                                .values(
                                    branched_from_message_id=new_message_id
                                )
                            )
                transaction.commit()
            else:
                transaction.rollback()
        except Exception:
            transaction.rollback()
            raise
        finally:
            target_connection.close()
    return stats


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--source",
        default=str(PROJECT_ROOT / "data" / "emotional_chat_local.db"),
    )
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    from backend.database import engine as target_engine
    from backend.database import _sqlite_url_from_path

    source_path = Path(args.source)
    if not source_path.is_absolute():
        source_path = PROJECT_ROOT / source_path
    source_engine = create_engine(_sqlite_url_from_path(str(source_path)))
    stats = migrate_engines(
        source_engine,
        target_engine,
        apply=args.apply,
    )
    for table_name, counts in stats.items():
        summary = ", ".join(
            f"{action}={count}"
            for action, count in sorted(counts.items())
            if count
        )
        if summary:
            print(f"{table_name}: {summary}")
    print(f"applied={bool(args.apply)} tables={len(stats)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
