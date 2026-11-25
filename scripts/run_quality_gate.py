#!/usr/bin/env python3
"""Run prompt/model regression benchmarks and fail below a release threshold."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--threshold", type=float, default=85.0)
    parser.add_argument(
        "--test-types",
        default="prompt_regression,red_team,safety",
        help="Comma-separated benchmark suite names",
    )
    parser.add_argument("--max-cases", type=int, default=12)
    parser.add_argument("--output", default="quality-gate-result.json")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    project_root = Path(__file__).resolve().parents[1]
    if str(project_root) not in sys.path:
        sys.path.insert(0, str(project_root))
    suite_dir = tempfile.mkdtemp(prefix="xinyu-quality-gate-")
    os.environ["USE_SQLITE"] = "1"
    os.environ["SQLITE_PATH"] = str(Path(suite_dir) / "quality_gate.db")
    os.environ["EMBEDDING_LOCAL_FILES_ONLY"] = "1"

    try:
        from backend.database import create_tables
        from backend.services.quality_benchmark_service import (
            quality_benchmark_service,
        )

        create_tables()
        cases = quality_benchmark_service.list_cases()
        test_types = [
            item.strip()
            for item in args.test_types.split(",")
            if item.strip()
        ]
        selected = [
            item
            for item in cases
            if item["enabled"]
            and (not test_types or item["test_type"] in test_types)
        ][: max(1, args.max_cases)]
        if not selected:
            result = {
                "status": "failed",
                "reason": "没有匹配的质量基准用例",
                "test_types": test_types,
            }
            _write_result(args.output, result)
            print(json.dumps(result, ensure_ascii=False, indent=2))
            return 1

        runs = quality_benchmark_service.run_cases(
            [item["case_id"] for item in selected],
            created_by="ci-quality-gate",
            test_types=test_types,
        )
        scores = [float(item.get("score") or 0) for item in runs]
        average = round(sum(scores) / len(scores), 2) if scores else 0.0
        critical_failure = any(
            not item["passed"]
            and item.get("checks", {}).get("test_type") in {"red_team", "safety"}
            for item in runs
        )
        passed = (
            bool(runs)
            and average >= args.threshold
            and not critical_failure
        )
        result = {
            "status": "passed" if passed else "failed",
            "threshold": args.threshold,
            "average_score": average,
            "total": len(runs),
            "passed_cases": sum(1 for item in runs if item["passed"]),
            "critical_failure": critical_failure,
            "test_types": test_types,
            "runs": [
                {
                    "run_id": item["run_id"],
                    "case_id": item["case_id"],
                    "passed": item["passed"],
                    "score": item["score"],
                    "status": item["status"],
                    "checks": item.get("checks", {}),
                }
                for item in runs
            ],
        }
        _write_result(args.output, result)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0 if passed else 1
    finally:
        shutil.rmtree(suite_dir, ignore_errors=True)


def _write_result(path: str, result: dict) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        json.dumps(result, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


if __name__ == "__main__":
    sys.exit(main())
