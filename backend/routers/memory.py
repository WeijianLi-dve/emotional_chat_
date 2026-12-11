#!/usr/bin/env python3
"""
记忆系统相关路由
"""

import asyncio

from fastapi import APIRouter, HTTPException, Request
from typing import Optional
from pydantic.v1 import BaseModel, Field
from backend.auth.access import require_roles
from backend.services.memory_service import MemoryService
from backend.services.lazy_proxy import LazyServiceProxy
from backend.services.context_service import ContextService
from backend.logging_config import get_logger
from backend.services.conversation_summary_service import conversation_summary_service
from backend.services.semantic_memory_conflict_service import (
    semantic_memory_conflict_service,
)
from backend.services.semantic_conflict_evaluation_service import (
    semantic_conflict_evaluation_service,
)
from backend.services.memory_knowledge_graph_service import (
    memory_knowledge_graph_service,
)

router = APIRouter(prefix="/memory", tags=["记忆系统"])
logger = get_logger(__name__)

# 初始化服务
memory_service = LazyServiceProxy(MemoryService)
context_service = ContextService(memory_service=memory_service)

# 路由层安全原则：
# - 所有 memory_id 查询都必须同时带 user_id。
# - 删除、确认、延期和批量审核不能只凭 memory_id。
# - /memory/users/{user_id}/... 还会经过 JWT 中间件的路径归属校验。


class MemoryImportanceUpdate(BaseModel):
    importance: float = Field(..., ge=0.0, le=1.0)


class MemoryContentUpdate(BaseModel):
    content: str = Field(..., min_length=1, max_length=5000)
    summary: Optional[str] = Field(None, max_length=1000)


class MemoryConfirmationUpdate(BaseModel):
    confirmed: bool


class MemoryRetentionUpdate(BaseModel):
    sensitivity: str = Field(..., pattern=r"^(normal|sensitive)$")
    expires_at: Optional[str] = None


class MemoryMergePair(BaseModel):
    keep_id: str
    remove_id: str


class MemoryBatchReviewRequest(BaseModel):
    delete_ids: list[str] = []
    confirm_ids: list[str] = []
    merge_pairs: list[MemoryMergePair] = []


class SemanticConflictResolveRequest(BaseModel):
    resolution: str = Field(..., pattern=r"^(keep_left|keep_right|keep_both)$")


class MemoryPolicyUpdateRequest(BaseModel):
    decay_speed: str = Field(..., pattern=r"^(slow|standard|fast)$")
    normal_retention_days: int = Field(..., ge=7, le=3650)
    sensitive_retention_days: int = Field(..., ge=1, le=365)


class SemanticConflictEvaluationRequest(BaseModel):
    use_llm: bool = False


class SemanticConflictAnnotationUpdateRequest(BaseModel):
    expected_relation: str = Field(
        ...,
        pattern=r"^(contradiction|consistent|unrelated)$",
    )


@router.get("/users/{user_id}/memory-policy")
async def get_memory_policy(user_id: str):
    """Return this user's effective memory retention and decay settings."""
    return await memory_service.get_memory_policy(user_id)


@router.put("/users/{user_id}/memory-policy")
async def update_memory_policy(
    user_id: str,
    payload: MemoryPolicyUpdateRequest,
):
    try:
        return await memory_service.update_memory_policy(
            user_id,
            **payload.dict(),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/evaluation/semantic-conflicts")
async def get_semantic_conflict_evaluation(request: Request):
    """Read the current annotation set and its latest predictions."""
    require_roles(request, "admin", "super_admin")
    annotations = semantic_conflict_evaluation_service.list_annotations()
    return {
        "annotations": annotations,
        "metrics": semantic_conflict_evaluation_service.compute_metrics(
            annotations
        ),
    }


@router.post("/evaluation/semantic-conflicts/run")
async def run_semantic_conflict_evaluation(
    payload: SemanticConflictEvaluationRequest,
    request: Request,
):
    """Run precision/recall evaluation against the labelled pair dataset."""
    require_roles(request, "admin", "super_admin")
    return await asyncio.to_thread(
        semantic_conflict_evaluation_service.evaluate,
        use_llm=payload.use_llm,
    )


@router.patch("/evaluation/semantic-conflicts/annotations/{case_id}")
async def annotate_semantic_conflict_case(
    case_id: str,
    payload: SemanticConflictAnnotationUpdateRequest,
    request: Request,
):
    """Allow an administrator to correct the human ground-truth label."""
    reviewer = require_roles(request, "admin", "super_admin")
    try:
        return semantic_conflict_evaluation_service.annotate(
            case_id,
            expected_relation=payload.expected_relation,
            reviewer_id=reviewer["user_id"],
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/users/{user_id}/memories")
async def get_user_memories(
    user_id: str,
    memory_type: Optional[str] = None,
    limit: int = 50
):
    """
    获取用户记忆列表
    
    Args:
        user_id: 用户ID
        memory_type: 记忆类型（event/relationship/commitment/preference/concern）
        limit: 返回数量限制
    """
    try:
        memories = await memory_service.get_user_memories_list(
            user_id=user_id,
            memory_type=memory_type,
            limit=limit
        )
        
        return {
            "user_id": user_id,
            "memories": memories,
            "total": len(memories),
            "type_filter": memory_type
        }
    except Exception as e:
        logger.error(f"获取用户记忆失败: {e}")
        raise HTTPException(status_code=500, detail="获取用户记忆失败") from e


@router.get("/users/{user_id}/memories/page")
async def get_user_memory_page(
    user_id: str,
    memory_type: Optional[str] = None,
    query: str = "",
    limit: int = 20,
    offset: int = 0,
):
    return await memory_service.get_user_memories_page(
        user_id=user_id,
        memory_type=memory_type or None,
        query=query,
        limit=max(1, min(limit, 100)),
        offset=max(0, offset),
    )


@router.get("/users/{user_id}/memories/important")
async def get_important_memories(user_id: str, limit: int = 5):
    """
    获取用户最重要的记忆
    
    Args:
        user_id: 用户ID
        limit: 返回数量限制
    """
    try:
        memories = await memory_service.get_important_memories(user_id, limit)
        
        return {
            "user_id": user_id,
            "important_memories": memories,
            "total": len(memories)
        }
    except Exception as e:
        logger.error(f"获取重要记忆失败: {e}")
        raise HTTPException(status_code=500, detail="获取重要记忆失败") from e


@router.get("/users/{user_id}/timeline")
async def get_memory_timeline(
    user_id: str,
    limit: int = 100,
    include_expired: bool = False,
):
    memories = await memory_service.get_memory_timeline(
        user_id,
        limit=max(1, min(limit, 300)),
        include_expired=include_expired,
    )
    return {"user_id": user_id, "memories": memories, "total": len(memories)}


@router.get("/users/{user_id}/memories/search")
async def search_memories(
    user_id: str,
    query: str,
    n_results: int = 3,
    days_limit: int = 7
):
    """
    搜索相关记忆
    
    Args:
        user_id: 用户ID
        query: 搜索查询
        n_results: 返回数量
        days_limit: 时间限制（天数）
    """
    try:
        memories = await memory_service.retrieve_memories(
            user_id=user_id,
            query=query,
            n_results=n_results,
            days_limit=days_limit
        )
        
        return {
            "user_id": user_id,
            "query": query,
            "memories": memories,
            "total": len(memories)
        }
    except Exception as e:
        logger.error(f"搜索记忆失败: {e}")
        raise HTTPException(status_code=500, detail="搜索记忆失败") from e


@router.delete("/users/{user_id}/memories/{memory_id}")
async def delete_memory(user_id: str, memory_id: str):
    """
    删除指定记忆
    
    Args:
        user_id: 用户ID
        memory_id: 记忆ID
    """
    try:
        success = await memory_service.delete_memory(user_id, memory_id)
        
        if not success:
            raise HTTPException(status_code=404, detail="记忆不存在")
        
        return {
            "message": "记忆删除成功",
            "memory_id": memory_id
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"删除记忆失败: {e}")
        raise HTTPException(status_code=500, detail="删除记忆失败") from e


@router.patch("/users/{user_id}/memories/{memory_id}/importance")
async def update_memory_importance(
    user_id: str,
    memory_id: str,
    request: MemoryImportanceUpdate,
):
    """Update a user-owned memory's importance score."""
    try:
        success = await memory_service.update_memory_importance(
            user_id=user_id,
            memory_id=memory_id,
            new_importance=request.importance,
        )
        if not success:
            raise HTTPException(status_code=404, detail="记忆不存在或更新失败")
        return {
            "message": "记忆重要性更新成功",
            "memory_id": memory_id,
            "importance": request.importance,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"更新记忆重要性失败: {e}")
        raise HTTPException(status_code=500, detail="更新记忆重要性失败") from e


@router.patch("/users/{user_id}/memories/{memory_id}/confirmation")
async def update_memory_confirmation(
    user_id: str,
    memory_id: str,
    request: MemoryConfirmationUpdate,
):
    success = await memory_service.confirm_memory(
        user_id,
        memory_id,
        request.confirmed,
    )
    if not success:
        raise HTTPException(status_code=404, detail="记忆不存在")
    return {
        "message": "记忆确认状态已更新",
        "memory_id": memory_id,
        "confirmed": request.confirmed,
    }


@router.patch("/users/{user_id}/memories/{memory_id}/retention")
async def update_memory_retention(
    user_id: str,
    memory_id: str,
    request: MemoryRetentionUpdate,
):
    expires_at = None
    if request.expires_at:
        try:
            from datetime import datetime

            expires_at = datetime.fromisoformat(
                request.expires_at.replace("Z", "+00:00")
            ).replace(tzinfo=None)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="到期时间格式无效") from exc
    success = await memory_service.update_memory_retention(
        user_id,
        memory_id,
        sensitivity=request.sensitivity,
        expires_at=expires_at,
    )
    if not success:
        raise HTTPException(status_code=404, detail="记忆不存在")
    return {"message": "记忆保留策略已更新", "memory_id": memory_id}


@router.patch("/users/{user_id}/memories/{memory_id}")
async def update_memory_content(
    user_id: str,
    memory_id: str,
    request: MemoryContentUpdate,
):
    try:
        success = await memory_service.update_memory_content(
            user_id=user_id,
            memory_id=memory_id,
            content=request.content,
            summary=request.summary,
        )
        if not success:
            raise HTTPException(status_code=404, detail="记忆不存在或更新失败")
        return {
            "message": "记忆内容更新成功",
            "memory_id": memory_id,
        }
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as e:
        logger.error(f"更新记忆内容失败: {e}")
        raise HTTPException(status_code=500, detail="更新记忆内容失败")


@router.delete("/users/{user_id}/memories")
async def delete_all_memories(user_id: str):
    try:
        deleted_count = await memory_service.delete_all_memories(user_id)
        return {
            "message": "记忆已清空",
            "deleted_count": deleted_count,
        }
    except Exception as e:
        logger.error(f"清空记忆失败: {e}")
        raise HTTPException(status_code=500, detail="清空记忆失败")


@router.post("/users/{user_id}/memories/batch-review")
async def batch_review_memories(
    user_id: str,
    payload: MemoryBatchReviewRequest,
):
    deleted = 0
    confirmed = 0
    merged = 0
    for memory_id in payload.delete_ids:
        if await memory_service.delete_memory(user_id, memory_id):
            deleted += 1
    for memory_id in payload.confirm_ids:
        if await memory_service.confirm_memory(user_id, memory_id, True):
            confirmed += 1
    for pair in payload.merge_pairs:
        from backend.database import DatabaseManager, MemoryItem

        with DatabaseManager() as db:
            keep = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.memory_id == pair.keep_id,
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                )
                .first()
            )
            remove = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.memory_id == pair.remove_id,
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                )
                .first()
            )
            if keep and remove:
                keep.importance = max(
                    float(keep.importance or 0),
                    float(remove.importance or 0),
                )
                db.db.commit()
        if await memory_service.delete_memory(user_id, pair.remove_id):
            merged += 1
    return {
        "message": "记忆批量审核完成",
        "deleted": deleted,
        "confirmed": confirmed,
        "merged": merged,
    }


@router.get("/users/{user_id}/memories/conflicts")
async def get_memory_conflicts(user_id: str):
    return {
        "user_id": user_id,
        "conflicts": conversation_summary_service.find_memory_conflicts(user_id),
        "semantic_conflicts": semantic_memory_conflict_service.list_conflicts(user_id),
    }


@router.get("/users/{user_id}/graph")
async def get_memory_knowledge_graph(
    user_id: str,
    scope: str = "all",
    query: str = "",
    memory_ids: str = "",
):
    """Return the user's memory nodes, relationships, sources, and conflicts."""
    if scope not in {"all", "related", "recent_7d"}:
        raise HTTPException(status_code=400, detail="不支持的记忆图谱范围")
    selected_ids = [
        item.strip()
        for item in memory_ids.split(",")
        if item.strip()
    ][:100]
    if scope == "related" and not selected_ids and query.strip():
        related = await memory_service.retrieve_memories(
            user_id=user_id,
            query=query.strip(),
            n_results=30,
            days_limit=None,
        )
        selected_ids = [
            item.get("id")
            for item in related
            if item.get("id")
        ]
    return memory_knowledge_graph_service.build(
        user_id,
        scope=scope,
        context_query=query.strip(),
        memory_ids=selected_ids,
    )


@router.get("/users/{user_id}/memories/semantic-conflicts")
async def get_semantic_memory_conflicts(user_id: str):
    return {
        "user_id": user_id,
        "conflicts": semantic_memory_conflict_service.list_conflicts(user_id),
    }


@router.post("/users/{user_id}/memories/semantic-conflicts/detect")
async def detect_semantic_memory_conflicts(user_id: str):
    return semantic_memory_conflict_service.detect(user_id, use_llm=True)


@router.post(
    "/users/{user_id}/memories/semantic-conflicts/{conflict_id}/resolve"
)
async def resolve_semantic_memory_conflict(
    user_id: str,
    conflict_id: str,
    payload: SemanticConflictResolveRequest,
):
    try:
        success = semantic_memory_conflict_service.resolve(
            user_id,
            conflict_id,
            payload.resolution,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if not success:
        raise HTTPException(status_code=404, detail="语义冲突不存在或已处理")
    return {"message": "语义冲突已处理", "conflict_id": conflict_id}


@router.get("/users/{user_id}/emotion-trend")
async def get_emotion_trend(user_id: str, days: int = 7):
    """
    获取用户情绪趋势
    
    Args:
        user_id: 用户ID
        days: 统计天数
    """
    try:
        trend = await memory_service.get_emotion_trend(user_id, days)
        
        return {
            "user_id": user_id,
            "trend": trend,
            "days": days
        }
    except Exception as e:
        logger.error(f"获取情绪趋势失败: {e}")
        raise HTTPException(status_code=500, detail="获取情绪趋势失败") from e


@router.get("/users/{user_id}/statistics")
async def get_memory_statistics(user_id: str):
    """
    获取用户记忆统计信息
    
    Args:
        user_id: 用户ID
    """
    try:
        stats = await memory_service.get_memory_statistics(user_id)
        
        return {
            "user_id": user_id,
            "statistics": stats
        }
    except Exception as e:
        logger.error(f"获取记忆统计失败: {e}")
        raise HTTPException(status_code=500, detail="获取记忆统计失败") from e


@router.get("/users/{user_id}/profile")
async def get_user_profile(user_id: str):
    """
    获取用户画像
    
    Args:
        user_id: 用户ID
    """
    try:
        profile = await context_service.get_user_profile(user_id)
        
        return {
            "user_id": user_id,
            "profile": profile.to_dict()
        }
    except Exception as e:
        logger.error(f"获取用户画像失败: {e}")
        raise HTTPException(status_code=500, detail="获取用户画像失败") from e


@router.put("/users/{user_id}/profile")
async def update_user_profile(user_id: str, updates: dict):
    """
    更新用户画像
    
    Args:
        user_id: 用户ID
        updates: 更新的字段
    """
    try:
        profile = await context_service.update_user_profile(user_id, updates)
        
        return {
            "message": "用户画像更新成功",
            "user_id": user_id,
            "profile": profile.to_dict()
        }
    except Exception as e:
        logger.error(f"更新用户画像失败: {e}")
        raise HTTPException(status_code=500, detail="更新用户画像失败") from e

