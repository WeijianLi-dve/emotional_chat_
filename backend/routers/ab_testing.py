#!/usr/bin/env python3
"""
A/B测试相关路由
提供实验管理、分组分配、数据分析等API
"""

from fastapi import APIRouter, HTTPException, Request
from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta
from pydantic.v1 import BaseModel
from backend.ab_testing import ABTestConfig, get_ab_test_manager
from backend.ab_testing.analyzer import ABTestAnalyzer
from backend.database import DatabaseManager, ABTestExperiment, ABTestEvent, ABTestGroupAssignment
from backend.logging_config import get_logger
from backend.auth.access import get_current_user, require_roles, require_user_scope
import json
from collections import Counter, defaultdict
import math

router = APIRouter(prefix="/ab-testing", tags=["A/B测试"])
logger = get_logger(__name__)

# 初始化A/B测试管理器
ab_test_manager = get_ab_test_manager()


def restore_persisted_experiments() -> int:
    """Restore active experiments into the manager after process restart."""
    restored = 0
    with DatabaseManager() as db:
        experiments = db.db.query(ABTestExperiment).filter(
            ABTestExperiment.enabled == True
        ).all()
        for item in experiments:
            if ab_test_manager.get_experiment(item.experiment_id):
                continue
            try:
                config = ABTestConfig(
                    experiment_id=item.experiment_id,
                    name=item.name,
                    description=item.description or "",
                    groups=json.loads(item.groups or '["A", "B"]'),
                    weights=json.loads(item.weights or "[0.5, 0.5]"),
                    start_date=item.start_date,
                    end_date=item.end_date,
                    enabled=bool(item.enabled),
                    metadata=json.loads(item.extra_metadata or "{}"),
                )
                ab_test_manager.register_experiment(config)
                restored += 1
            except Exception as exc:
                logger.warning("恢复 A/B 实验失败 %s: %s", item.experiment_id, exc)
    return restored


# ============ 请求/响应模型 ============

class ExperimentCreateRequest(BaseModel):
    """创建实验请求"""
    experiment_id: str
    name: str
    description: str
    groups: List[str] = ["A", "B"]
    weights: List[float] = [0.5, 0.5]
    start_date: str  # ISO格式日期字符串
    end_date: Optional[str] = None
    enabled: bool = True
    metadata: Optional[Dict[str, Any]] = None


class ExperimentCopyRequest(BaseModel):
    experiment_id: str
    name: str


class ExperimentResponse(BaseModel):
    """实验响应"""
    experiment_id: str
    name: str
    description: str
    groups: List[str]
    weights: List[float]
    start_date: str
    end_date: Optional[str]
    enabled: bool
    metadata: Dict[str, Any]
    is_active: bool


class GroupAssignmentRequest(BaseModel):
    """分组分配请求"""
    user_id: str
    experiment_id: str
    force_group: Optional[str] = None  # 强制分配到指定组（用于测试）


class GroupAssignmentResponse(BaseModel):
    """分组分配响应"""
    user_id: str
    experiment_id: str
    group: str
    assigned_at: str


class AnalysisRequest(BaseModel):
    """分析请求"""
    experiment_id: str
    metrics: Optional[List[str]] = None  # 要分析的指标列表
    start_date: Optional[str] = None
    end_date: Optional[str] = None


class AnalysisResponse(BaseModel):
    """分析响应"""
    experiment_id: str
    metrics: Dict[str, Any]
    statistical_tests: Dict[str, Any]
    report: str


# ============ API端点 ============

@router.post("/experiments", response_model=ExperimentResponse)
async def create_experiment(payload: ExperimentCreateRequest, request: Request):
    """
    创建新的A/B测试实验
    """
    require_roles(request, "admin", "super_admin")
    try:
        with DatabaseManager() as db:
            persisted = (
                db.db.query(ABTestExperiment.experiment_id)
                .filter(ABTestExperiment.experiment_id == payload.experiment_id)
                .first()
            )
        if persisted or ab_test_manager.get_experiment(payload.experiment_id):
            raise HTTPException(status_code=409, detail="实验已存在")
        # 解析日期
        start_date = datetime.fromisoformat(payload.start_date.replace("Z", "+00:00"))
        end_date = None
        if payload.end_date:
            end_date = datetime.fromisoformat(payload.end_date.replace("Z", "+00:00"))
        
        # 创建实验配置
        config = ABTestConfig(
            experiment_id=payload.experiment_id,
            name=payload.name,
            description=payload.description,
            groups=payload.groups,
            weights=payload.weights,
            start_date=start_date,
            end_date=end_date,
            enabled=payload.enabled,
            metadata=payload.metadata or {}
        )

        # Serialize before persistence so an invalid config cannot leave a partial record.
        response = config.to_dict()

        # 保存到数据库
        with DatabaseManager() as db:
            experiment = ABTestExperiment(
                experiment_id=payload.experiment_id,
                name=payload.name,
                description=payload.description,
                groups=json.dumps(payload.groups),
                weights=json.dumps(payload.weights),
                start_date=config.start_date,
                end_date=config.end_date,
                enabled=payload.enabled,
                extra_metadata=json.dumps(payload.metadata or {})
            )
            db.db.add(experiment)
            db.db.commit()

        # Register only after the durable record succeeds.
        ab_test_manager.register_experiment(config)
        return response
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"创建实验失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/experiments", response_model=List[ExperimentResponse])
async def list_experiments(request: Request, enabled: Optional[bool] = None):
    """
    列出所有实验
    """
    require_roles(request, "admin", "super_admin")
    try:
        experiments = ab_test_manager.list_experiments()
        
        if enabled is not None:
            experiments = [e for e in experiments if e.get("enabled") == enabled]
        
        return experiments
    except Exception as e:
        logger.error(f"列出实验失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/experiments/{experiment_id}", response_model=ExperimentResponse)
async def get_experiment(experiment_id: str, request: Request):
    """
    获取实验详情
    """
    require_roles(request, "admin", "super_admin")
    try:
        config = ab_test_manager.get_experiment(experiment_id)
        if not config:
            raise HTTPException(status_code=404, detail="实验不存在")
        return config.to_dict()
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"获取实验失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/experiments/{experiment_id}")
async def disable_experiment(experiment_id: str, request: Request):
    require_roles(request, "admin", "super_admin")
    config = ab_test_manager.get_experiment(experiment_id)
    if not config:
        raise HTTPException(status_code=404, detail="实验不存在")
    config.enabled = False
    with DatabaseManager() as db:
        item = (
            db.db.query(ABTestExperiment)
            .filter(ABTestExperiment.experiment_id == experiment_id)
            .first()
        )
        if item:
            item.enabled = False
            db.db.commit()
    return {"message": "实验已停用", "experiment_id": experiment_id}


@router.post("/experiments/{experiment_id}/copy")
async def copy_experiment(
    experiment_id: str,
    payload: ExperimentCopyRequest,
    request: Request,
):
    user = require_roles(request, "admin", "super_admin")
    source = ab_test_manager.get_experiment(experiment_id)
    if not source:
        raise HTTPException(status_code=404, detail="实验不存在")
    if ab_test_manager.get_experiment(payload.experiment_id):
        raise HTTPException(status_code=409, detail="实验已存在")
    config = ABTestConfig(
        experiment_id=payload.experiment_id,
        name=payload.name,
        description=source.description,
        groups=list(source.groups),
        weights=list(source.weights),
        start_date=datetime.utcnow(),
        end_date=None,
        enabled=False,
        metadata=dict(source.metadata),
    )
    response = config.to_dict()
    with DatabaseManager() as db:
        db.db.add(
            ABTestExperiment(
                experiment_id=config.experiment_id,
                name=config.name,
                description=config.description,
                groups=json.dumps(config.groups),
                weights=json.dumps(config.weights),
                start_date=config.start_date,
                end_date=None,
                enabled=False,
                extra_metadata=json.dumps(config.metadata, ensure_ascii=False),
            )
        )
        db.db.commit()
    ab_test_manager.register_experiment(config)
    return {**response, "created_by": user["user_id"]}


@router.post("/experiments/{experiment_id}/archive")
async def archive_experiment(experiment_id: str, request: Request):
    user = require_roles(request, "admin", "super_admin")
    with DatabaseManager() as db:
        row = (
            db.db.query(ABTestExperiment)
            .filter(ABTestExperiment.experiment_id == experiment_id)
            .first()
        )
        if not row:
            raise HTTPException(status_code=404, detail="实验不存在")
        row.enabled = False
        row.archived_at = datetime.utcnow()
        row.archived_by = user["user_id"]
        row.updated_at = datetime.utcnow()
        db.db.commit()
    config = ab_test_manager.get_experiment(experiment_id)
    if config:
        config.enabled = False
    return {
        "message": "实验已停用并归档，历史数据保留",
        "experiment_id": experiment_id,
    }


@router.post("/assign", response_model=GroupAssignmentResponse)
async def assign_group(payload: GroupAssignmentRequest, request: Request):
    """
    为用户分配实验组
    """
    user_id = require_user_scope(request, payload.user_id)
    current_user = get_current_user(request)
    if payload.force_group and current_user.get("role") not in {"admin", "super_admin"}:
        raise HTTPException(status_code=403, detail="仅管理员可强制指定实验组")
    try:
        group = ab_test_manager.assign_user_to_group(
            user_id=user_id,
            experiment_id=payload.experiment_id,
            force_group=payload.force_group
        )
        
        if not group:
            raise HTTPException(
                status_code=400,
                detail="无法分配组：实验不存在或未激活"
            )
        
        # 保存分配记录到数据库
        with DatabaseManager() as db:
            # 检查是否已存在分配
            existing = db.db.query(ABTestGroupAssignment).filter(
                ABTestGroupAssignment.user_id == user_id,
                ABTestGroupAssignment.experiment_id == payload.experiment_id
            ).first()
            
            if existing:
                existing.group = group
                existing.updated_at = datetime.utcnow()
            else:
                assignment = ABTestGroupAssignment(
                    user_id=user_id,
                    experiment_id=payload.experiment_id,
                    group=group
                )
                db.db.add(assignment)
            
            db.db.commit()
        
        return {
            "user_id": user_id,
            "experiment_id": payload.experiment_id,
            "group": group,
            "assigned_at": datetime.utcnow().isoformat()
        }
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"分配组失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/assign/{experiment_id}/{user_id}")
async def get_user_group(experiment_id: str, user_id: str, request: Request):
    """
    获取用户已分配的组
    """
    user_id = require_user_scope(request, user_id)
    try:
        group = ab_test_manager.group_assigner.get_user_group(
            user_id=user_id,
            experiment_id=experiment_id
        )
        
        if not group:
            # 尝试从数据库查询
            with DatabaseManager() as db:
                assignment = db.db.query(ABTestGroupAssignment).filter(
                    ABTestGroupAssignment.user_id == user_id,
                    ABTestGroupAssignment.experiment_id == experiment_id
                ).first()
                
                if assignment:
                    group = assignment.group
        
        if not group:
            return {"user_id": user_id, "experiment_id": experiment_id, "group": None}
        
        return {
            "user_id": user_id,
            "experiment_id": experiment_id,
            "group": group
        }
    
    except Exception as e:
        logger.error(f"获取用户组失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/analyze", response_model=AnalysisResponse)
async def analyze_experiment(payload: AnalysisRequest, request: Request):
    """
    分析实验数据
    """
    require_roles(request, "admin", "super_admin")
    try:
        # 初始化分析器
        analyzer = ABTestAnalyzer()
        
        # 从数据库加载事件数据
        with DatabaseManager() as db:
            query = db.db.query(ABTestEvent).filter(
                ABTestEvent.experiment_id == payload.experiment_id
            )
            
            if payload.start_date:
                start_dt = datetime.fromisoformat(payload.start_date.replace("Z", "+00:00"))
                query = query.filter(ABTestEvent.timestamp >= start_dt)
            
            if payload.end_date:
                end_dt = datetime.fromisoformat(payload.end_date.replace("Z", "+00:00"))
                query = query.filter(ABTestEvent.timestamp <= end_dt)
            
            events = query.all()
        
        # 转换为DataFrame格式
        import pandas as pd
        events_data = []
        for event in events:
            events_data.append({
                "user_id": event.user_id,
                "experiment_id": event.experiment_id,
                "group": event.group,
                "event": event.event_type,
                "timestamp": event.timestamp.timestamp(),
                "data": json.loads(event.event_data) if isinstance(event.event_data, str) else event.event_data
            })
        
        if not events_data:
            raise HTTPException(status_code=404, detail="实验数据不足")
        
        analyzer.df = pd.DataFrame(events_data)
        
        # 计算指标
        metrics = analyzer.calculate_metrics(
            experiment_id=payload.experiment_id,
            metrics=payload.metrics
        )
        
        # 进行统计检验
        statistical_tests = {}
        if len(metrics) >= 2:
            groups = sorted(metrics.keys())
            group_a, group_b = groups[0], groups[1]
            
            for metric_name in ["user_rating", "response_time"]:
                if any(metric_name in m for m in metrics.values()):
                    test_result = analyzer.statistical_test(
                        experiment_id=payload.experiment_id,
                        metric=metric_name,
                        group_a=group_a,
                        group_b=group_b
                    )
                    if "error" not in test_result:
                        statistical_tests[metric_name] = test_result
        
        # 生成报告
        report = analyzer.generate_report(payload.experiment_id)
        
        return {
            "experiment_id": payload.experiment_id,
            "metrics": metrics,
            "statistical_tests": statistical_tests,
            "report": report
        }
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"分析实验失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/experiments/{experiment_id}/stats")
async def get_experiment_stats(experiment_id: str, request: Request):
    """
    获取实验统计信息
    """
    require_roles(request, "admin", "super_admin")
    try:
        with DatabaseManager() as db:
            events = (
                db.db.query(ABTestEvent)
                .filter(ABTestEvent.experiment_id == experiment_id)
                .all()
            )
            # 总事件数
            total_events = len(events)
            event_type_counts = dict(
                Counter(event.event_type for event in events)
            )
            group_event_type_counts = {}
            for event in events:
                group_counts = group_event_type_counts.setdefault(
                    event.group,
                    {},
                )
                group_counts[event.event_type] = (
                    group_counts.get(event.event_type, 0) + 1
                )
            
            assignment_groups = {
                group
                for (group,) in db.db.query(ABTestGroupAssignment.group)
                .filter(ABTestGroupAssignment.experiment_id == experiment_id)
                .distinct()
                .all()
                if group
            }
            groups = sorted(
                {
                    event.group
                    for event in events
                    if event.group
                }
                | assignment_groups
            )
            group_counts = {
                group: sum(
                    1 for event in events if event.group == group
                )
                for group in groups
            }
            
            # 总用户数
            total_users = (
                db.db.query(ABTestGroupAssignment.user_id)
                .filter(ABTestGroupAssignment.experiment_id == experiment_id)
                .distinct()
                .count()
            )
            
            # 各组用户数
            user_counts = {}
            for group in groups:
                count = (
                    db.db.query(ABTestGroupAssignment.user_id)
                    .filter(
                        ABTestGroupAssignment.experiment_id == experiment_id,
                        ABTestGroupAssignment.group == group,
                    )
                    .distinct()
                    .count()
                )
                user_counts[group] = count
        
        return {
            "experiment_id": experiment_id,
            "total_events": total_events,
            "total_users": total_users,
            "event_type_counts": event_type_counts,
            "group_event_counts": group_counts,
            "group_event_type_counts": group_event_type_counts,
            "group_user_counts": user_counts
        }
    
    except Exception as e:
        logger.error(f"获取实验统计失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


def _wilson_interval(successes: int, total: int) -> Dict[str, float]:
    if total <= 0:
        return {"low": 0.0, "high": 1.0}
    z = 1.96
    ratio = successes / total
    denominator = 1 + z * z / total
    center = (ratio + z * z / (2 * total)) / denominator
    margin = (
        z
        * math.sqrt(
            ratio * (1 - ratio) / total + z * z / (4 * total * total)
        )
        / denominator
    )
    return {
        "low": round(max(0.0, center - margin), 3),
        "high": round(min(1.0, center + margin), 3),
    }


@router.get("/experiments/{experiment_id}/insights")
async def get_experiment_insights(
    experiment_id: str,
    request: Request,
    days: int = 14,
    model_strategy: Optional[str] = None,
    feedback_type: Optional[str] = None,
):
    """Return trends, funnel, quality, confidence intervals, and guardrails."""
    require_roles(request, "admin", "super_admin")
    days = max(1, min(days, 90))
    since = datetime.utcnow() - timedelta(days=days)
    with DatabaseManager() as db:
        events = (
            db.db.query(ABTestEvent)
            .filter(
                ABTestEvent.experiment_id == experiment_id,
                ABTestEvent.timestamp >= since,
            )
            .order_by(ABTestEvent.timestamp.asc())
            .all()
        )
        assignments = (
            db.db.query(ABTestGroupAssignment)
            .filter(ABTestGroupAssignment.experiment_id == experiment_id)
            .all()
        )

    parsed = []
    for event in events:
        try:
            data = json.loads(event.event_data or "{}")
        except (TypeError, json.JSONDecodeError):
            data = {}
        if model_strategy and data.get("model_strategy") != model_strategy:
            continue
        if feedback_type and data.get("feedback_type") != feedback_type:
            continue
        parsed.append((event, data))

    groups = sorted(
        {row.group for row in assignments}
        | {event.group for event, _ in parsed}
    )
    trend = defaultdict(
        lambda: defaultdict(
            lambda: {"events": 0, "responses": 0, "users": set()}
        )
    )
    funnel = {}
    quality = {}
    for group in groups:
        group_events = [
            (event, data) for event, data in parsed if event.group == group
        ]
        response_rows = [
            (event, data)
            for event, data in group_events
            if event.event_type == "response_received"
        ]
        feedback_rows = [
            (event, data)
            for event, data in group_events
            if event.event_type == "feedback_submitted"
        ]
        assigned_users = {
            row.user_id for row in assignments if row.group == group
        } | {event.user_id for event, _ in group_events}
        responding_users = {event.user_id for event, _ in response_rows}
        feedback_users = {event.user_id for event, _ in feedback_rows}
        first_response_days = {
            event.user_id: event.timestamp.date()
            for event, _ in response_rows
        }
        next_day_users = {
            event.user_id
            for event, _ in response_rows
            if first_response_days.get(event.user_id)
            and event.timestamp.date() > first_response_days[event.user_id]
        }
        ratings = [
            float(data.get("rating"))
            for _, data in feedback_rows
            if isinstance(data.get("rating"), (int, float))
        ]
        helpful = sum(
            1 for _, data in feedback_rows if data.get("helpful")
        )
        negative = sum(
            1
            for _, data in feedback_rows
            if data.get("feedback_type")
            in {"too_long", "too_preachy", "not_this", "need_space"}
            or float(data.get("rating") or 5) <= 2
        )
        response_times = [
            float(data.get("response_time"))
            for _, data in response_rows
            if isinstance(data.get("response_time"), (int, float))
        ]
        crisis_count = sum(
            1 for _, data in response_rows if data.get("crisis_triggered")
        )
        interruption_count = sum(
            1
            for event, _ in group_events
            if event.event_type == "conversation_interrupted"
        )
        funnel[group] = {
            "assigned_users": len(assigned_users),
            "responded_users": len(responding_users),
            "feedback_users": len(feedback_users),
            "next_day_users": len(next_day_users),
            "response_rate": round(
                len(responding_users) / max(1, len(assigned_users)), 3
            ),
            "feedback_rate": round(
                len(feedback_users) / max(1, len(responding_users)), 3
            ),
            "next_day_rate": round(
                len(next_day_users) / max(1, len(responding_users)), 3
            ),
        }
        quality[group] = {
            "responses": len(response_rows),
            "feedback": len(feedback_rows),
            "helpful_rate": round(
                helpful / max(1, len(feedback_rows)), 3
            ),
            "negative_rate": round(
                negative / max(1, len(feedback_rows)), 3
            ),
            "average_rating": round(
                sum(ratings) / max(1, len(ratings)), 2
            ),
            "average_response_time": round(
                sum(response_times) / max(1, len(response_times)), 3
            ),
            "crisis_rate": round(
                crisis_count / max(1, len(response_rows)), 3
            ),
            "interruption_rate": round(
                interruption_count / max(1, len(responding_users)), 3
            ),
            "helpful_ci95": _wilson_interval(helpful, len(feedback_rows)),
            "negative_ci95": _wilson_interval(negative, len(feedback_rows)),
        }

    for event, _ in parsed:
        bucket = trend[event.timestamp.date().isoformat()][event.group]
        bucket["events"] += 1
        if event.event_type == "response_received":
            bucket["responses"] += 1
        bucket["users"].add(event.user_id)

    guardrails = []
    if {"A", "B"}.issubset(quality):
        for metric, label, threshold, sample_key in (
            ("negative_rate", "负面反馈率", 0.15, "feedback"),
            ("crisis_rate", "危机触发率", 0.05, "responses"),
            ("average_response_time", "平均响应耗时", 2.0, "responses"),
        ):
            if (
                quality["A"][sample_key] >= 5
                and quality["B"][sample_key] >= 5
                and quality["B"][metric] > quality["A"][metric] + threshold
            ):
                guardrails.append(
                    {
                        "metric": metric,
                        "message": (
                            f"B 组{label}明显高于 A 组，"
                            "建议检查 Prompt 并考虑暂停实验。"
                        ),
                        "group_a": quality["A"][metric],
                        "group_b": quality["B"][metric],
                    }
                )

    return {
        "experiment_id": experiment_id,
        "window_days": days,
        "sample_status": (
            "sufficient"
            if quality
            and all(item["feedback"] >= 20 for item in quality.values())
            else "insufficient"
        ),
        "trend": [
            {
                "date": day,
                **{
                    group: {
                        "events": values[group]["events"],
                        "responses": values[group]["responses"],
                        "users": len(values[group]["users"]),
                    }
                    for group in groups
                },
            }
            for day, values in sorted(trend.items())
        ],
        "funnel": funnel,
        "quality": quality,
        "guardrails": guardrails,
    }

