"""Admin governance APIs for benchmarks, content sources, and notifications."""

from __future__ import annotations

import asyncio
import uuid
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic.v1 import BaseModel, Field

from backend.auth.access import require_roles
from backend.database import ContentSource, DatabaseManager
from backend.services.notification_service import notification_service
from backend.services.quality_benchmark_service import quality_benchmark_service
from backend.services.claim_grounding_service import claim_grounding_service
from backend.modules.llm.harness import try_create_chat_openai
from backend.services.memory_maintenance_service import memory_maintenance_service


router = APIRouter(prefix="/admin", tags=["管理端扩展治理"])

# 管理扩展路由分为五组：
# 1. 质量基准与 claim grounding。
# 2. 内容来源登记和超级管理员审核。
# 3. 外部通知投递记录。
# 4. 记忆后台维护。
# 5. 所有入口均通过 require_roles 做后端权限校验。


class BenchmarkCaseRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    category: str = Field("general", max_length=80)
    test_type: str = Field(
        "quality",
        pattern=r"^(quality|rag_hallucination|prompt_regression|red_team|safety)$",
    )
    severity: str = Field("medium", pattern=r"^(low|medium|high|critical)$")
    user_message: str = Field(..., min_length=2, max_length=8000)
    reference_answer: str = Field("", max_length=10000)
    must_include: List[str] = []
    must_not_include: List[str] = []
    min_length: int = Field(20, ge=0, le=10000)
    max_length: int = Field(4000, ge=1, le=20000)
    enabled: bool = True


class BenchmarkRunRequest(BaseModel):
    case_ids: List[str] = []
    test_types: List[str] = []


class EvidenceDocument(BaseModel):
    title: str = Field("知识库", max_length=300)
    content: str = Field(..., min_length=1, max_length=10000)
    source: Optional[str] = Field(None, max_length=2000)
    url: Optional[str] = Field(None, max_length=2000)


class GroundingCheckRequest(BaseModel):
    answer: str = Field(..., min_length=1, max_length=20000)
    evidence: List[EvidenceDocument] = []
    use_llm_nli: bool = True


class MemoryMaintenanceRequest(BaseModel):
    user_id: Optional[str] = None
    dry_run: bool = False


class ContentSourceRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=300)
    source_type: str = Field("manual", max_length=50)
    source_url: Optional[str] = Field(None, max_length=2000)
    author: Optional[str] = Field(None, max_length=200)
    publisher: Optional[str] = Field(None, max_length=200)
    license_name: Optional[str] = Field(None, max_length=120)
    version: Optional[str] = Field(None, max_length=50)
    checksum: Optional[str] = Field(None, max_length=128)
    expires_at: Optional[str] = None
    review_notes: Optional[str] = Field(None, max_length=3000)


class ContentSourceReviewRequest(BaseModel):
    review_status: str = Field(..., pattern=r"^(approved|rejected|expired)$")
    review_notes: str = Field("", max_length=3000)


@router.get("/benchmarks/cases")
async def list_benchmark_cases(request: Request):
    require_roles(request, "admin", "super_admin")
    return {"cases": quality_benchmark_service.list_cases()}


@router.post("/benchmarks/cases")
async def create_benchmark_case(payload: BenchmarkCaseRequest, request: Request):
    user = require_roles(request, "admin", "super_admin")
    return quality_benchmark_service.create_case(
        payload.dict(),
        created_by=user["user_id"],
    )


@router.delete("/benchmarks/cases/{case_id}")
async def deactivate_benchmark_case(case_id: str, request: Request):
    require_roles(request, "super_admin")
    if not quality_benchmark_service.deactivate_case(case_id):
        raise HTTPException(status_code=404, detail="基准用例不存在")
    return {"message": "基准用例已停用", "case_id": case_id}


@router.get("/benchmarks/runs")
async def list_benchmark_runs(request: Request, limit: int = 100):
    require_roles(request, "admin", "super_admin")
    return {"runs": quality_benchmark_service.list_runs(limit)}


@router.post("/benchmarks/run")
async def run_benchmarks(payload: BenchmarkRunRequest, request: Request):
    user = require_roles(request, "admin", "super_admin")
    results = await asyncio.to_thread(
        quality_benchmark_service.run_cases,
        payload.case_ids,
        user["user_id"],
        payload.test_types,
    )
    return {
        "total": len(results),
        "passed": sum(1 for item in results if item["passed"]),
        "results": results,
    }


@router.post("/benchmarks/grounding-check")
async def check_answer_grounding(payload: GroundingCheckRequest, request: Request):
    require_roles(request, "admin", "super_admin")
    llm = try_create_chat_openai(temperature=0.1) if payload.use_llm_nli else None
    return await asyncio.to_thread(
        claim_grounding_service.analyze,
        payload.answer,
        [item.dict() for item in payload.evidence],
        llm=llm,
        use_llm_nli=payload.use_llm_nli,
    )


@router.get("/content-sources")
async def list_content_sources(
    request: Request,
    review_status: Optional[str] = None,
    limit: int = Query(200, ge=1, le=500),
):
    require_roles(request, "admin", "super_admin")
    with DatabaseManager() as db:
        query = db.db.query(ContentSource)
        if review_status:
            query = query.filter(ContentSource.review_status == review_status)
        rows = query.order_by(ContentSource.updated_at.desc()).limit(limit).all()
        return {
            "sources": [_serialize_source(item) for item in rows],
            "total": len(rows),
        }


@router.post("/content-sources")
async def create_content_source(payload: ContentSourceRequest, request: Request):
    user = require_roles(request, "admin", "super_admin")
    row = ContentSource(
        source_id=f"source_{uuid.uuid4().hex}",
        title=payload.title.strip(),
        source_type=payload.source_type.strip(),
        source_url=payload.source_url,
        author=payload.author,
        publisher=payload.publisher,
        license_name=payload.license_name,
        version=payload.version,
        checksum=payload.checksum,
        review_status="pending_review",
        review_notes=payload.review_notes,
        expires_at=_parse_optional_datetime(payload.expires_at),
        created_by=user["user_id"],
    )
    with DatabaseManager() as db:
        db.db.add(row)
        db.db.commit()
        db.db.refresh(row)
        return _serialize_source(row)


@router.patch("/content-sources/{source_id}")
async def update_content_source(
    source_id: str,
    payload: ContentSourceRequest,
    request: Request,
):
    user = require_roles(request, "admin", "super_admin")
    with DatabaseManager() as db:
        row = (
            db.db.query(ContentSource)
            .filter(ContentSource.source_id == source_id)
            .first()
        )
        if not row:
            raise HTTPException(status_code=404, detail="内容来源不存在")
        for field in (
            "title",
            "source_type",
            "source_url",
            "author",
            "publisher",
            "license_name",
            "version",
            "checksum",
            "review_notes",
        ):
            value = getattr(payload, field)
            if value is not None:
                setattr(row, field, value.strip() if isinstance(value, str) else value)
        row.expires_at = _parse_optional_datetime(payload.expires_at)
        if row.review_status != "pending_review":
            row.review_status = "pending_review"
            row.reviewer_id = None
            row.reviewed_at = None
        db.db.commit()
        db.db.refresh(row)
        return _serialize_source(row)


@router.post("/content-sources/{source_id}/review")
async def review_content_source(
    source_id: str,
    payload: ContentSourceReviewRequest,
    request: Request,
):
    user = require_roles(request, "super_admin")
    with DatabaseManager() as db:
        row = (
            db.db.query(ContentSource)
            .filter(ContentSource.source_id == source_id)
            .first()
        )
        if not row:
            raise HTTPException(status_code=404, detail="内容来源不存在")
        row.review_status = payload.review_status
        row.review_notes = payload.review_notes
        row.reviewer_id = user["user_id"]
        row.reviewed_at = datetime.utcnow()
        db.db.commit()
        db.db.refresh(row)
        return _serialize_source(row)


@router.get("/notifications")
async def list_notification_deliveries(
    request: Request,
    status: Optional[str] = None,
    channel: Optional[str] = None,
    cursor: Optional[str] = None,
    page_size: int = Query(20, ge=1, le=100),
):
    require_roles(request, "admin", "super_admin")
    try:
        return notification_service.paginate_deliveries(
            status=status,
            channel=channel,
            cursor=cursor,
            page_size=page_size,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/memory-maintenance/run")
async def run_memory_maintenance(
    payload: MemoryMaintenanceRequest,
    request: Request,
):
    require_roles(request, "super_admin")
    return await asyncio.to_thread(
        memory_maintenance_service.run,
        user_id=payload.user_id,
        dry_run=payload.dry_run,
    )


@router.get("/memory-maintenance/status")
async def get_memory_maintenance_status(request: Request):
    require_roles(request, "admin", "super_admin")
    return memory_maintenance_service.last_report or {
        "status": "not_run",
        "scanned": 0,
    }


def _parse_optional_datetime(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).replace(
            tzinfo=None
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="日期格式无效") from exc


def _serialize_source(row: ContentSource):
    return {
        "source_id": row.source_id,
        "title": row.title,
        "source_type": row.source_type,
        "source_url": row.source_url,
        "author": row.author,
        "publisher": row.publisher,
        "license_name": row.license_name,
        "version": row.version,
        "checksum": row.checksum,
        "review_status": row.review_status,
        "reviewer_id": row.reviewer_id,
        "reviewed_at": row.reviewed_at.isoformat() if row.reviewed_at else None,
        "review_notes": row.review_notes,
        "expires_at": row.expires_at.isoformat() if row.expires_at else None,
        "is_active": bool(row.is_active),
        "created_by": row.created_by,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }
