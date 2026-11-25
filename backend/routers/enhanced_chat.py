#!/usr/bin/env python3
"""
增强版聊天路由
提供增强版多轮对话API
"""

from fastapi import APIRouter, HTTPException, Request
from typing import Optional
from backend.models import ChatRequest, ChatResponse
from backend.services.enhanced_chat_service import EnhancedChatService
from backend.services.lazy_proxy import LazyServiceProxy
from backend.logging_config import get_logger
from backend.auth.access import (
    enforce_user_rate_limit,
    require_session_owner_if_exists,
    require_user_scope,
)

router = APIRouter(prefix="/enhanced-chat", tags=["增强版聊天"])
logger = get_logger(__name__)

enhanced_chat_service = LazyServiceProxy(
    lambda: EnhancedChatService(
        use_rag=True,
        use_intent=True,
        use_enhanced_processor=True,
        enable_proactive_recall=True,
    )
)


@router.post("/", response_model=ChatResponse)
async def enhanced_chat(payload: ChatRequest, request: Request):
    """
    增强版聊天接口
    
    功能包括：
    - 短期记忆滑动窗口 + 关键轮次保留
    - 长期记忆向量检索 + 时间衰减
    - 动态用户画像构建
    - 主动回忆与情感追踪
    """
    try:
        payload.user_id = require_user_scope(request, payload.user_id)
        enforce_user_rate_limit(request, action="enhanced-chat")
        require_session_owner_if_exists(request, payload.session_id)
        if payload.incognito or not payload.use_long_term_memory:
            from backend.routers.chat import chat_service

            response = await chat_service.chat(payload, use_memory_system=True)
            return response
        response = await enhanced_chat_service.chat(payload)
        return response
    except HTTPException:
        raise
    except Exception as e:
        logger.error("增强版聊天接口错误: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail="增强版聊天服务暂时不可用")


@router.get("/sessions/{session_id}/history")
async def get_session_history(session_id: str, limit: int = 20):
    """获取会话历史"""
    try:
        history = await enhanced_chat_service.get_session_history(session_id, limit)
        # 如果没有消息，返回空列表而不是404
        # 这样前端可以正常处理空会话的情况
        if not history.get("messages"):
            return {
                "session_id": session_id,
                "messages": []
            }
        return history
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"获取会话历史错误: {e}")
        raise HTTPException(status_code=500, detail="获取会话历史失败") from e


@router.get("/users/{user_id}/sessions")
async def get_user_sessions(user_id: str, limit: int = 50):
    """获取用户的所有会话列表"""
    try:
        sessions = await enhanced_chat_service.get_user_sessions(user_id, limit)
        return sessions
    except HTTPException:
        raise
    except Exception as e:
        logger.error("获取用户会话列表错误: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail="获取会话列表失败")


@router.delete("/sessions/{session_id}")
async def delete_session(session_id: str, request: Request):
    """删除会话"""
    try:
        from backend.auth.access import require_session_owner

        user_id = require_session_owner(request, session_id)
        success = await enhanced_chat_service.delete_session(
            session_id,
            user_id,
        )
        
        if not success:
            raise HTTPException(status_code=404, detail="会话不存在")
        
        return {
            "message": "会话删除成功",
            "session_id": session_id
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"删除会话错误: {e}")
        raise HTTPException(status_code=500, detail="删除会话失败") from e


@router.get("/users/{user_id}/profile")
async def get_user_profile(user_id: str):
    """
    获取用户画像
    
    返回：
    - 核心关注点
    - 情绪趋势
    - 沟通风格
    - 统计信息
    """
    try:
        profile = await enhanced_chat_service.get_user_profile(user_id)
        return profile
    except HTTPException:
        raise
    except Exception as e:
        logger.error("获取用户画像错误: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail="获取用户画像失败")


@router.get("/users/{user_id}/memories")
async def get_user_memories(user_id: str, limit: int = 10):
    """
    获取用户重要记忆
    
    返回：
    - 记忆内容
    - 重要性评分
    - 访问统计
    - 时间信息
    """
    try:
        memories = await enhanced_chat_service.get_user_memories(user_id, limit)
        return {
            "user_id": user_id,
            "memories": memories,
            "total": len(memories)
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error("获取用户记忆错误: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail="获取用户记忆失败")


@router.get("/users/{user_id}/emotion-insights")
async def get_emotion_insights(user_id: str):
    """
    获取用户情绪洞察
    
    返回：
    - 情绪趋势（最近7天）
    - 当前状态
    - 显著变化点
    - 情绪时间线
    """
    try:
        insights = await enhanced_chat_service.get_emotion_insights(user_id)
        return insights
    except HTTPException:
        raise
    except Exception as e:
        logger.error("获取情绪洞察错误: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail="获取情绪洞察失败")


@router.get("/system/status")
async def get_system_status():
    """
    获取系统状态
    
    返回增强版聊天系统的功能启用状态
    """
    return {
        "version": "enhanced_v1.0",
        "features": {
            "enhanced_memory": {
                "enabled": True,
                "description": "短期滑动窗口 + 长期向量检索 + 时间衰减"
            },
            "user_profile": {
                "enabled": True,
                "description": "动态用户画像构建"
            },
            "proactive_recall": {
                "enabled": enhanced_chat_service.proactive_recall is not None,
                "description": "主动回忆与情感追踪"
            },
            "rag": {
                "enabled": enhanced_chat_service.rag_enabled,
                "description": "RAG知识库增强"
            },
            "intent_recognition": {
                "enabled": enhanced_chat_service.intent_enabled,
                "description": "意图识别系统"
            },
            "input_processor": {
                "enabled": enhanced_chat_service.enhanced_processor_enabled,
                "description": "增强版输入处理"
            }
        },
        "status": "operational"
    }

