#!/usr/bin/env python3
"""Run deterministic RAG quality gates without network, LLM, or user data."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from langchain_core.documents import Document

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.modules.rag.core.governance import (  # noqa: E402
    KnowledgeGovernanceService,
    RAGAccessContext,
)
from backend.modules.rag.core.query_cache import RagQueryCache  # noqa: E402
from backend.modules.rag.services.retrieval_pipeline import (  # noqa: E402
    RAGRetrievalPipeline,
)


class FixtureKnowledgeBase:
    def __init__(self, governance: KnowledgeGovernanceService, documents: list[Document]):
        self.governance = governance
        self.documents = documents
        self.documents_by_id = {
            str(document.metadata["document_id"]): document
            for document in documents
        }

    def ensure_governance_metadata(self) -> None:
        return None

    def search_with_score(self, query: str, *, k: int, filter=None):
        ranked = sorted(
            self.documents,
            key=lambda item: float(item.metadata["fixture_distance"]),
        )
        return [
            (document, float(document.metadata["fixture_distance"]))
            for document in ranked[:k]
        ]

    def get_documents(self, *, limit: int, filter=None):
        return self.documents[:limit]


def _documents(case: dict[str, Any], governance: KnowledgeGovernanceService):
    stale_ids = set(case.get("stale_ids") or [])
    documents = [
        Document(
            page_content=item["content"],
            metadata={
                "document_id": item["document_id"],
                "source": f"fixture://{case['case_id']}",
                "category": "self_help",
                "sensitivity": "public",
                "lifecycle_status": "approved",
                "is_active": True,
                "fixture_distance": item["distance"],
                **(
                    {"expires_at": "2023-01-01T00:00:00"}
                    if item["document_id"] in stale_ids
                    else {}
                ),
            },
        )
        for item in case["documents"]
    ]
    return governance.enrich_documents(documents)


def _run_case(
    case: dict[str, Any],
    *,
    k: int,
    governance: KnowledgeGovernanceService,
) -> dict[str, Any]:
    documents = _documents(case, governance)
    pipeline = RAGRetrievalPipeline(
        FixtureKnowledgeBase(governance, documents),
        governance=governance,
        cache=RagQueryCache(ttl_seconds=30, max_entries=8),
        reranker=lambda pairs: [0.0 for _ in pairs],
    )
    result = pipeline.search(
        case["query"],
        k=k,
        access=RAGAccessContext(role="super_admin"),
    )
    retrieved_ids = [
        str(item["metadata"].get("document_id"))
        for item in result["results"]
    ]
    expected = set(case["expected_ids"])
    stale = set(case.get("stale_ids") or [])
    relevant_retrieved = expected.intersection(retrieved_ids)
    stale_retrieved = stale.intersection(retrieved_ids)
    irrelevant_retrieved = (
        set(retrieved_ids).difference(expected).difference(stale)
    )
    first_relevant_rank = next(
        (
            index
            for index, document_id in enumerate(retrieved_ids, 1)
            if document_id in expected
        ),
        None,
    )
    cited_relevant = sum(
        1
        for item in result["results"]
        if item["metadata"].get("document_id") in expected
        and item.get("citation_id")
    )
    returned = max(1, len(retrieved_ids))
    return {
        "case_id": case["case_id"],
        "query": case["query"],
        "retrieved_ids": retrieved_ids,
        "expected_ids": sorted(expected),
        "recall_at_k": round(len(relevant_retrieved) / max(1, len(expected)), 4),
        "precision_at_k": round(len(relevant_retrieved) / returned, 4),
        "mrr": round(1 / first_relevant_rank, 4) if first_relevant_rank else 0.0,
        "false_recall_rate": round(
            (len(stale_retrieved) + len(irrelevant_retrieved)) / returned,
            4,
        ),
        "timeliness_error_rate": round(len(stale_retrieved) / returned, 4),
        "citation_accuracy": round(
            cited_relevant / max(1, len(relevant_retrieved)),
            4,
        ),
    }


def _average(rows: list[dict[str, Any]], key: str) -> float:
    return round(
        sum(float(row[key]) for row in rows) / max(1, len(rows)),
        4,
    )


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--fixture",
        default=str(
            PROJECT_ROOT
            / "backend/tests/fixtures/rag_memory_golden_cases.json"
        ),
    )
    parser.add_argument("--k", type=int, default=3)
    parser.add_argument("--min-recall", type=float, default=0.75)
    parser.add_argument("--min-precision", type=float, default=0.4)
    parser.add_argument("--min-mrr", type=float, default=0.75)
    parser.add_argument("--max-false-recall", type=float, default=0.45)
    parser.add_argument("--max-timeliness-error", type=float, default=0.0)
    parser.add_argument("--min-citation-accuracy", type=float, default=1.0)
    parser.add_argument("--output", default="")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    fixture = json.loads(Path(args.fixture).read_text(encoding="utf-8"))
    governance = KnowledgeGovernanceService()
    cases = [
        _run_case(case, k=max(1, min(args.k, 10)), governance=governance)
        for case in fixture.get("cases", [])
    ]
    metrics = {
        key: _average(cases, key)
        for key in (
            "recall_at_k",
            "precision_at_k",
            "mrr",
            "false_recall_rate",
            "timeliness_error_rate",
            "citation_accuracy",
        )
    }
    failures = []
    if metrics["recall_at_k"] < args.min_recall:
        failures.append("recall_at_k")
    if metrics["precision_at_k"] < args.min_precision:
        failures.append("precision_at_k")
    if metrics["mrr"] < args.min_mrr:
        failures.append("mrr")
    if metrics["false_recall_rate"] > args.max_false_recall:
        failures.append("false_recall_rate")
    if metrics["timeliness_error_rate"] > args.max_timeliness_error:
        failures.append("timeliness_error_rate")
    if metrics["citation_accuracy"] < args.min_citation_accuracy:
        failures.append("citation_accuracy")
    result = {
        "status": "passed" if cases and not failures else "failed",
        "fixture_version": fixture.get("version"),
        "k": args.k,
        "case_count": len(cases),
        "metrics": metrics,
        "failed_metrics": failures,
        "cases": cases,
    }
    rendered = json.dumps(result, ensure_ascii=False, indent=2)
    if args.output:
        output = Path(args.output)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(rendered, encoding="utf-8")
    print(rendered)
    return 0 if result["status"] == "passed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
