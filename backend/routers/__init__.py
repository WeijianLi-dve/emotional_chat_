"""
路由模块 - API路由定义
"""

from backend.routers.chat import router as chat_router
from backend.routers.memory import router as memory_router
from backend.routers.feedback import router as feedback_router
from backend.routers.evaluation import router as evaluation_router
from backend.routers.emotion_analysis import router as emotion_router
from backend.routers.personalization import router as personalization_router
from backend.routers.news import router as news_router

# 模块化路由
from backend.modules.rag.routers.rag_router import router as rag_router
from backend.routers.agent import router as agent_router
from backend.routers.safety import router as safety_router
from backend.routers.privacy import router as privacy_router

__all__ = [
    "chat_router",
    "memory_router",
    "feedback_router",
    "evaluation_router",
    "emotion_router",
    "personalization_router",
    "news_router",
    "rag_router",
    "agent_router",
    "safety_router",
    "privacy_router",
]

