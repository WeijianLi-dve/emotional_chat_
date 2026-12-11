#!/usr/bin/env python3
"""
应用工厂
创建和配置FastAPI应用实例
"""

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import (
    HTMLResponse,
    JSONResponse,
    PlainTextResponse,
    RedirectResponse,
)
from pathlib import Path
import os
import sys
import asyncio
import time
import uuid
import httpx
from datetime import datetime

# 添加项目根目录到Python路径
project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, project_root)

# 尽早加载 config.env，保证 os.getenv 在路由/服务导入前可用（含 uvicorn 直接启动）
try:
    from dotenv import load_dotenv

    load_dotenv(Path(project_root) / "config.env")
except ImportError:
    pass

from backend.auth.access import enforce_path_scope
from backend.auth.router import router as auth_router
from backend.auth.security import decode_access_token, decode_app_lock_token
from backend.services.privacy_service import privacy_service
from backend.routers.care import router as care_router
from backend.routers.skills import router as skills_router
from backend.routers.admin import router as admin_router
from backend.routers.security_center import router as security_router
from backend.routers.growth import router as growth_router
from backend.routers.admin_extensions import router as admin_extensions_router
from backend.routers.admin_insights import router as admin_insights_router
from backend.routers.admin_operations import router as admin_operations_router
from backend.routers.personal import router as personal_router
from backend.services.proactive_care_service import proactive_care_service
from backend.services.memory_maintenance_service import memory_maintenance_service
from backend.services.growth_service import growth_service
from backend.services.observability import observability_service
from backend.services.scheduler_lease_service import scheduler_lease_service
from config import Config

# 导入路由
from backend.routers import (
    chat_router,
    memory_router,
    feedback_router,
    evaluation_router,
    emotion_router,
    personalization_router,
    news_router,
    rag_router,
    safety_router,
    privacy_router,
)

# 导入性能优化路由
try:
    from backend.routers.performance import router as performance_router
    from backend.routers.streaming_chat import router as streaming_router
    PERFORMANCE_OPTIMIZATION_ENABLED = True
except ImportError:
    PERFORMANCE_OPTIMIZATION_ENABLED = False
    performance_router = None
    streaming_router = None

# 导入增强版聊天路由
try:
    from backend.routers.enhanced_chat import router as enhanced_chat_router
    ENHANCED_CHAT_ENABLED = True
except ImportError:
    ENHANCED_CHAT_ENABLED = False
    enhanced_chat_router = None

# 导入意图识别路由
try:
    from backend.modules.intent.routers import intent_router
    INTENT_ENABLED = True
except ImportError:
    INTENT_ENABLED = False
    intent_router = None

# 尝试导入Agent路由
try:
    from backend.routers.agent import router as agent_router
    AGENT_ENABLED = True
except ImportError:
    AGENT_ENABLED = False
    agent_router = None

try:
    from backend.routers.hermes import router as hermes_router
    HERMES_ROUTER_ENABLED = True
except ImportError:
    HERMES_ROUTER_ENABLED = False
    hermes_router = None

try:
    from backend.routers.ab_testing import (
        restore_persisted_experiments,
        router as ab_testing_router,
    )
    AB_TESTING_ENABLED = True
except ImportError:
    AB_TESTING_ENABLED = False
    ab_testing_router = None

try:
    from backend.routers.multimodal import router as multimodal_router
    MULTIMODAL_ENABLED = True
except ImportError:
    MULTIMODAL_ENABLED = False
    multimodal_router = None

# 导入日志配置
from backend.logging_config import get_logger

logger = get_logger(__name__)


def _validate_runtime_security() -> None:
    """Fail closed when production starts with unsafe placeholder secrets."""
    if Config.ENVIRONMENT not in {"production", "prod"}:
        return
    secret = (Config.JWT_SECRET_KEY or "").strip()
    data_key = (Config.DATA_ENCRYPTION_KEY or "").strip()
    if len(secret) < 32 or secret.lower().startswith("replace_with"):
        raise RuntimeError("生产环境必须配置至少 32 位的 JWT_SECRET_KEY")
    if len(data_key) < 32 or data_key.lower().startswith("replace_with"):
        raise RuntimeError("生产环境必须配置至少 32 位的 DATA_ENCRYPTION_KEY")
    if secret == data_key:
        raise RuntimeError("JWT_SECRET_KEY 与 DATA_ENCRYPTION_KEY 必须不同")
    llm_key = (Config.LLM_API_KEY or "").strip()
    if not llm_key or llm_key.lower().startswith(("your_", "replace_with")):
        raise RuntimeError("生产环境必须配置真实可用的 LLM_API_KEY")
    if os.getenv("CORS_ALLOW_ALL", "").strip().lower() in {
        "1",
        "true",
        "yes",
    }:
        raise RuntimeError("生产环境禁止启用 CORS_ALLOW_ALL")
    if Config.AUTH_EXPOSE_RESET_TOKEN or Config.AUTH_EXPOSE_VERIFICATION_CODE:
        raise RuntimeError("生产环境禁止在 API 响应中暴露重置令牌或验证码")
    if not Config.AUTH_COOKIE_SECURE:
        raise RuntimeError("生产环境必须启用 AUTH_COOKIE_SECURE=1")


def _resolve_swagger_ui_dir() -> Path | None:
    """Locate the vendored Swagger UI assets installed inside this virtualenv."""
    try:
        import swagger_ui_bundle
    except ImportError:
        return None
    vendor_root = Path(swagger_ui_bundle.__file__).resolve().parent / "vendor"
    candidates = sorted(
        (
            path
            for path in vendor_root.glob("swagger-ui-*")
            if (path / "swagger-ui-bundle.js").is_file()
            and (path / "swagger-ui.css").is_file()
        ),
        reverse=True,
    )
    return candidates[0] if candidates else None


# 应用启动阅读顺序：
# 1. create_app 注册中间件和路由。
# 2. request_observability 记录请求指标。
# 3. jwt_authentication_middleware 校验 token、auth_epoch 和路径归属。
# 4. startup 任务处理主动关怀、记忆维护和成长提醒。
# 5. 可选模块导入失败时只跳过自身，不影响 /health 和基础聊天。


def create_app() -> FastAPI:
    """
    创建FastAPI应用实例
    
    Returns:
        配置好的FastAPI应用
    """
    _validate_runtime_security()

    # 创建应用
    app = FastAPI(
        title="心屿情感陪伴机器人 API",
        description="基于LangChain和记忆系统的情感支持聊天机器人",
        version="3.0.0",
        docs_url=None,
        redoc_url=None,
    )
    # The locally bundled Swagger UI 4.x supports OpenAPI 3.0, not 3.1.
    # FastAPI 0.125 defaults to 3.1, so pin the emitted schema for compatibility.
    app.openapi_version = "3.0.3"

    swagger_ui_dir = _resolve_swagger_ui_dir()
    if swagger_ui_dir:
        app.mount(
            "/docs-assets",
            StaticFiles(directory=str(swagger_ui_dir)),
            name="docs-assets",
        )

        @app.get("/docs", include_in_schema=False)
        async def local_swagger_ui():
            """Serve Swagger UI without relying on an external CDN."""
            openapi_url = app.openapi_url or "/openapi.json"
            return HTMLResponse(
                f"""
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="shortcut icon" href="data:,">
  <link rel="stylesheet" href="/docs-assets/swagger-ui.css">
  <title>{app.title} - Swagger UI</title>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="/docs-assets/swagger-ui-bundle.js"></script>
  <script src="/docs-assets/swagger-ui-standalone-preset.js"></script>
  <script>
    window.ui = SwaggerUIBundle({{
      url: "{openapi_url}",
      dom_id: "#swagger-ui",
      presets: [
        SwaggerUIBundle.presets.apis,
        SwaggerUIStandalonePreset
      ],
      layout: "StandaloneLayout",
      deepLinking: true,
      persistAuthorization: true,
      displayRequestDuration: true,
      filter: true,
      docExpansion: "none"
    }});
  </script>
</body>
</html>
                """.strip()
            )
    else:
        @app.get("/docs", include_in_schema=False)
        async def unavailable_swagger_ui():
            return PlainTextResponse(
                "Swagger UI assets are missing. Run: uv pip install -r requirements.txt",
                status_code=503,
            )

    @app.get("/redoc", include_in_schema=False)
    async def local_redoc_fallback():
        """Keep old /redoc bookmarks working without loading the blocked CDN."""
        return RedirectResponse(url="/docs")

    public_paths = {
        "/",
        "/health",
        "/docs",
        "/redoc",
        "/openapi.json",
        "/metrics",
        "/auth/login",
        "/auth/wechat-login",
        "/auth/admin/login",
        "/auth/register",
        "/auth/refresh",
        "/auth/sso/providers",
        "/auth/sso/github/start",
        "/auth/sso/github/callback",
        "/auth/sso/exchange",
        "/auth/password-reset/request",
        "/auth/password-reset/confirm",
        "/auth/health",
    }

    @app.middleware("http")
    async def request_observability(request: Request, call_next):
        request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex
        start = time.perf_counter()
        status_code = 500
        try:
            response = await call_next(request)
            status_code = response.status_code
            response.headers["X-Request-ID"] = request_id
            response.headers.setdefault("X-Content-Type-Options", "nosniff")
            response.headers.setdefault("X-Frame-Options", "DENY")
            response.headers.setdefault(
                "Referrer-Policy",
                "strict-origin-when-cross-origin",
            )
            response.headers.setdefault(
                "Permissions-Policy",
                "camera=(), geolocation=(self), microphone=(self)",
            )
            forwarded_proto = request.headers.get("X-Forwarded-Proto", "")
            if request.url.scheme == "https" or forwarded_proto == "https":
                response.headers.setdefault(
                    "Strict-Transport-Security",
                    "max-age=31536000; includeSubDomains",
                )
            return response
        except Exception:
            status_code = 500
            raise
        finally:
            latency = time.perf_counter() - start
            route = request.scope.get("route")
            path = getattr(route, "path", request.url.path)
            observability_service.record_request(
                request.method,
                path,
                status_code,
                latency,
            )
            if status_code >= 500 and Config.ERROR_ALERT_WEBHOOK:
                async def send_alert():
                    try:
                        async with httpx.AsyncClient(timeout=5.0) as client:
                            await client.post(
                                Config.ERROR_ALERT_WEBHOOK,
                                json={
                                    "service": "xinyu",
                                    "request_id": request_id,
                                    "method": request.method,
                                    "path": path,
                                    "status": status_code,
                                    "latency_ms": round(latency * 1000, 2),
                                },
                            )
                    except Exception:
                        pass

                asyncio.create_task(send_alert())

    @app.middleware("http")
    async def jwt_authentication_middleware(request: Request, call_next):
        path = request.url.path
        if (
            request.method == "OPTIONS"
            or path in public_paths
            or path.startswith("/docs-assets/")
        ):
            return await call_next(request)

        authorization = request.headers.get("Authorization", "")
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token:
            return JSONResponse(
                status_code=401,
                content={"detail": "请先登录"},
                headers={"WWW-Authenticate": "Bearer"},
            )

        try:
            payload = decode_access_token(token)
            from backend.database import (
                DatabaseManager,
                User,
                UserAppLockSetting,
            )

            with DatabaseManager() as db:
                user = db.db.query(User).filter(User.user_id == payload["sub"]).first()
                app_lock = (
                    db.db.query(UserAppLockSetting)
                    .filter(UserAppLockSetting.user_id == payload["sub"])
                    .first()
                )
            if not user or not user.is_active:
                raise ValueError("inactive user")
            if payload.get("type", "access") != "access":
                raise ValueError("wrong token type")
            if int(payload.get("ver", 0)) != int(user.auth_epoch or 1):
                raise ValueError("stale token")
            current_user = {
                "user_id": user.user_id,
                "username": user.username,
                "role": user.role or "user",
            }
            enforce_path_scope(path, current_user)
            if (
                app_lock
                and app_lock.enabled
                and (user.role or "user") == "user"
                and path
                not in {
                    "/auth/logout",
                    "/auth/me",
                    "/personal/app-lock/status",
                    "/personal/app-lock/verify",
                    "/personal/app-lock/reset",
                }
            ):
                unlock_token = request.headers.get("X-App-Lock-Token", "")
                try:
                    unlock_payload = decode_app_lock_token(unlock_token)
                except Exception as exc:
                    raise HTTPException(
                        status_code=423,
                        detail="应用锁未解锁",
                    ) from exc
                if unlock_payload.get("sub") != user.user_id:
                    raise HTTPException(
                        status_code=423,
                        detail="应用锁未解锁",
                    )
            request.state.current_user = current_user
        except HTTPException as exc:
            return JSONResponse(
                status_code=exc.status_code,
                content={"detail": exc.detail},
                headers={"WWW-Authenticate": "Bearer"},
            )
        except Exception:
            return JSONResponse(
                status_code=401,
                content={"detail": "登录状态无效或已过期"},
                headers={"WWW-Authenticate": "Bearer"},
            )

        return await call_next(request)
    
    # CORS：浏览器不允许 allow_origins=["*"] 与 allow_credentials=True 同时使用
    _cors_all = os.getenv("CORS_ALLOW_ALL", "").strip().lower() in ("1", "true", "yes")
    if _cors_all:
        _origins = ["*"]
        _creds = False
    else:
        _extra = os.getenv("FRONTEND_ORIGINS", "")
        _origins = [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
        if _extra:
            _origins.extend([o.strip() for o in _extra.split(",") if o.strip()])
        _origins = list(dict.fromkeys(_origins))
        _creds = True
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_origins,
        allow_credentials=_creds,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    
    # 附件通过 /privacy/attachments/{file_id} 做所有者鉴权，不能直接静态暴露。
    upload_dir = Path(project_root) / "uploads"
    upload_dir.mkdir(exist_ok=True)

    care_scheduler_task = None
    memory_scheduler_task = None
    growth_reminder_task = None
    background_task_worker = None

    @app.on_event("startup")
    async def start_care_scheduler():
        nonlocal care_scheduler_task, memory_scheduler_task, growth_reminder_task
        nonlocal background_task_worker
        from backend.services.admin_operations_service import (
            admin_operations_service,
        )

        try:
            expired_attachments = await asyncio.to_thread(
                privacy_service.cleanup_expired_attachments
            )
            if expired_attachments:
                logger.info("已清理 %s 个过期附件", expired_attachments)
        except Exception as exc:
            logger.warning("启动时清理过期附件失败: %s", exc)

        interval = max(15, Config.PROACTIVE_CARE_SCHEDULER_INTERVAL_SEC)
        memory_interval = max(300, Config.MEMORY_MAINTENANCE_INTERVAL_SEC)
        reminder_interval = max(30, Config.GROWTH_REMINDER_INTERVAL_SEC)

        async def acquire_lease(name: str, ttl_seconds: int) -> bool:
            try:
                return await asyncio.to_thread(
                    scheduler_lease_service.acquire,
                    name,
                    ttl_seconds,
                )
            except Exception as exc:
                logger.warning("调度租约获取失败 %s: %s", name, exc)
                return False

        async def release_lease(name: str) -> None:
            try:
                await asyncio.to_thread(scheduler_lease_service.release, name)
            except Exception as exc:
                logger.warning("调度租约释放失败 %s: %s", name, exc)

        async def scheduler_loop():
            while True:
                if not await asyncio.to_thread(
                    admin_operations_service.is_flag_enabled,
                    "notifications_enabled",
                    True,
                ):
                    await asyncio.sleep(interval)
                    continue
                acquired = await acquire_lease("proactive-care", interval + 15)
                if acquired:
                    try:
                        await asyncio.to_thread(
                            proactive_care_service.process_due_tasks
                        )
                    except Exception as exc:
                        logger.warning("主动关怀调度失败: %s", exc)
                    finally:
                        await release_lease("proactive-care")
                await asyncio.sleep(interval)

        care_scheduler_task = asyncio.create_task(scheduler_loop())

        async def memory_scheduler_loop():
            while True:
                acquired = await acquire_lease(
                    "memory-maintenance",
                    memory_interval + 30,
                )
                if acquired:
                    try:
                        await asyncio.to_thread(memory_maintenance_service.run)
                    except Exception as exc:
                        logger.warning("记忆维护调度失败: %s", exc)
                    finally:
                        await release_lease("memory-maintenance")
                await asyncio.sleep(memory_interval)

        memory_scheduler_task = asyncio.create_task(memory_scheduler_loop())

        async def growth_reminder_loop():
            while True:
                if not await asyncio.to_thread(
                    admin_operations_service.is_flag_enabled,
                    "notifications_enabled",
                    True,
                ):
                    await asyncio.sleep(reminder_interval)
                    continue
                acquired = await acquire_lease(
                    "growth-reminders",
                    reminder_interval + 15,
                )
                if acquired:
                    try:
                        await asyncio.to_thread(
                            growth_service.process_due_reminders
                        )
                    except Exception as exc:
                        logger.warning("成长计划提醒调度失败: %s", exc)
                    finally:
                        await release_lease("growth-reminders")
                await asyncio.sleep(reminder_interval)

        growth_reminder_task = asyncio.create_task(growth_reminder_loop())

        async def background_task_loop():
            interval_seconds = max(
                2,
                int(os.getenv("BACKGROUND_TASK_SCHEDULER_INTERVAL_SEC", "5")),
            )
            while True:
                acquired = await acquire_lease(
                    "background-tasks",
                    interval_seconds + 15,
                )
                if acquired:
                    try:
                        await asyncio.to_thread(
                            admin_operations_service.process_due_background_tasks,
                            10,
                        )
                    except Exception as exc:
                        logger.warning("后台任务调度失败: %s", exc)
                    finally:
                        await release_lease("background-tasks")
                await asyncio.sleep(interval_seconds)

        background_task_worker = asyncio.create_task(background_task_loop())

    @app.on_event("shutdown")
    async def stop_care_scheduler():
        for task in (
            care_scheduler_task,
            memory_scheduler_task,
            growth_reminder_task,
            background_task_worker,
        ):
            if task:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass
    
    # 注册路由
    app.include_router(auth_router)
    app.include_router(security_router)
    app.include_router(growth_router)
    app.include_router(care_router)
    app.include_router(skills_router)
    app.include_router(admin_router)
    app.include_router(admin_extensions_router)
    app.include_router(admin_insights_router)
    app.include_router(admin_operations_router)
    app.include_router(personal_router)
    app.include_router(chat_router)
    app.include_router(memory_router)
    app.include_router(feedback_router)
    app.include_router(evaluation_router)
    app.include_router(emotion_router)
    app.include_router(personalization_router)
    app.include_router(news_router)
    app.include_router(rag_router)
    app.include_router(safety_router)
    app.include_router(privacy_router)
    
    # 注册增强版聊天路由（如果可用）
    if ENHANCED_CHAT_ENABLED and enhanced_chat_router:
        app.include_router(enhanced_chat_router)
        logger.info("增强版多轮对话系统已启用")
    
    # 注册Agent路由（如果可用）
    if AGENT_ENABLED and agent_router:
        app.include_router(agent_router)
        logger.info("Agent模块已启用")

    if HERMES_ROUTER_ENABLED and hermes_router:
        app.include_router(hermes_router)
        logger.info("Hermes 工作区路由已注册 (/hermes)")

    if AB_TESTING_ENABLED and ab_testing_router:
        app.include_router(ab_testing_router)
        try:
            restored_experiments = restore_persisted_experiments()
            if restored_experiments:
                logger.info("已恢复 %s 个 A/B 实验", restored_experiments)
        except Exception as exc:
            logger.warning("恢复 A/B 实验失败: %s", exc)
        logger.info("A/B 测试路由已注册 (/ab-testing)")

    if MULTIMODAL_ENABLED and multimodal_router:
        app.include_router(multimodal_router)
        logger.info("多模态路由已注册 (/multimodal)")
    
    # 注册意图识别路由（如果可用）
    if INTENT_ENABLED and intent_router:
        app.include_router(intent_router)
        logger.info("意图识别模块已启用")
    
    # 注册性能优化路由（如果可用）
    if PERFORMANCE_OPTIMIZATION_ENABLED and performance_router:
        app.include_router(performance_router)
        logger.info("性能优化模块已启用")
    
    # 注册流式聊天路由（如果可用）
    if PERFORMANCE_OPTIMIZATION_ENABLED and streaming_router:
        app.include_router(streaming_router)
        logger.info("流式聊天模块已启用")
    
    # 根路由
    @app.get("/")
    async def root():
        """API根路径"""
        features = [
            "情感分析",
            "记忆系统",
            "上下文管理",
            "向量数据库",
            "LangChain集成",
            "自动评估",
            "RAG知识库",
            "新闻资讯",
            "个性化配置",
            "危机安全闭环",
            "隐私与数据控制",
            "Runtime + Skills 主聊天",
            "逐 token 流式回复",
            "主动关怀",
            "后端技能注册与审计",
            "工具限流与可信度评分",
            "账号刷新令牌与验证",
            "Prometheus 指标",
        ]
        
        # 如果性能优化模块启用，添加到功能列表
        if PERFORMANCE_OPTIMIZATION_ENABLED:
            features.extend([
                "性能优化",
                "流式响应",
                "缓存机制",
                "并行处理"
            ])
        
        # 如果增强版聊天模块启用，添加到功能列表
        if ENHANCED_CHAT_ENABLED:
            features.append("增强版多轮对话")
        
        # 如果Agent模块启用，添加到功能列表
        if AGENT_ENABLED:
            features.append("Agent智能核心")
        if HERMES_ROUTER_ENABLED:
            features.append("Hermes工作区自动化")
        
        # 如果意图识别模块启用，添加到功能列表
        if INTENT_ENABLED:
            features.append("意图识别系统")
        if MULTIMODAL_ENABLED:
            features.append("本地多模态附件分析")
        if AB_TESTING_ENABLED:
            features.append("A/B 测试")
        
        return {
            "name": "心屿情感陪伴机器人",
            "version": "3.0.0",
            "status": "running",
            "features": features,
            "architecture": "分层服务架构 + Agent核心" if AGENT_ENABLED else "分层服务架构",
            "agent_enabled": AGENT_ENABLED,
            "timestamp": datetime.now().isoformat()
        }

    @app.get("/metrics", response_class=PlainTextResponse, include_in_schema=False)
    async def prometheus_metrics():
        return PlainTextResponse(
            observability_service.prometheus(),
            media_type="text/plain; version=0.0.4",
        )
    
    # 健康检查
    @app.get("/health")
    async def health_check():
        """健康检查"""
        try:
            from backend.database import (
                check_database_connection,
                database_status,
            )

            check_database_connection()
            vector_path = Path(Config.CHROMA_PERSIST_DIRECTORY)
            vector_state = (
                "index_present"
                if vector_path.exists() and any(vector_path.iterdir())
                else "not_initialized"
            )
            
            return {
                "status": (
                    "healthy"
                    if vector_state == "index_present"
                    else "degraded"
                ),
                "timestamp": datetime.now().isoformat(),
                "version": "3.0.0",
                "api_capabilities": {
                    "memory_page": True,
                    "emotion_trend_empty_state": True,
                },
                "database": {
                    **database_status(),
                    "connected": True,
                },
                "vector_db": vector_state,
                "memory_system": (
                    "enabled"
                    if vector_state == "index_present"
                    else "degraded"
                ),
            }
        except Exception as e:
            logger.error(f"健康检查失败: {e}")
            return JSONResponse(
                status_code=503,
                content={
                    "status": "unhealthy",
                    "timestamp": datetime.now().isoformat(),
                    "error": "健康检查失败",
                    "api_capabilities": {
                        "memory_page": True,
                        "emotion_trend_empty_state": True,
                    },
                }
            )
    
    # 系统信息
    @app.get("/system/info")
    async def system_info():
        """系统信息"""
        routers_list = ["chat", "memory", "feedback", "evaluation"]
        services_list = ["ChatService", "MemoryService", "ContextService"]
        
        # 如果Agent模块启用，添加Agent相关信息
        if AGENT_ENABLED:
            routers_list.append("agent")
            services_list.append("AgentService")
        
        # 如果意图识别模块启用，添加相关信息
        if INTENT_ENABLED:
            routers_list.append("intent")
            services_list.append("IntentService")
        
        info = {
            "architecture": {
                "pattern": "分层服务架构 + Agent核心" if AGENT_ENABLED else "分层服务架构",
                "layers": ["路由层", "服务层", "核心层", "数据层"] if AGENT_ENABLED else ["路由层", "服务层", "数据层"],
                "services": services_list,
                "routers": routers_list
            },
            "memory_system": {
                "enabled": True,
                "components": ["记忆提取器", "记忆管理器", "上下文组装器"],
                "storage": ["向量数据库 (ChromaDB)", "关系数据库 (MySQL)"]
            },
            "features": {
                "emotion_analysis": "情绪分析与追踪",
                "memory_extraction": "自动记忆提取",
                "context_assembly": "上下文组装",
                "user_profiling": "用户画像",
                "evaluation": "自动评估系统",
                "intent_recognition": "意图识别系统" if INTENT_ENABLED else None,
                "crisis_safety": "风险分级、安全回复、审计与人工支持队列",
                "privacy_controls": "记忆控制、数据导出、账号注销和附件保留策略",
                "multimodal_local": "DOCX/图片 OCR 与本地附件分析"
                if MULTIMODAL_ENABLED
                else None,
                "ab_testing": "Prompt 变体与稳定分组"
                if AB_TESTING_ENABLED
                else None,
            }
        }
        
        # 添加Agent信息
        if AGENT_ENABLED:
            info["agent_system"] = {
                "enabled": True,
                "components": [
                    "Agent Core - 核心控制器",
                    "Memory Hub - 记忆中枢",
                    "Planner - 任务规划器",
                    "Tool Caller - 工具调用器",
                    "Reflector - 反思优化器"
                ],
                "capabilities": [
                    "智能任务规划",
                    "工具自动调用",
                    "主动回访",
                    "策略优化"
                ],
                "external_tools": [
                    "日历API",
                    "音频播放服务",
                    "心理资源数据库",
                    "定时提醒服务"
                ]
            }
        
        # 添加意图识别信息
        if INTENT_ENABLED:
            info["intent_system"] = {
                "enabled": True,
                "mode": "hybrid",
                "components": [
                    "Rule Engine - 规则引擎",
                    "ML Classifier - 机器学习分类器",
                    "Input Processor - 输入预处理器"
                ],
                "supported_intents": [
                    "emotion - 情感表达",
                    "advice - 寻求建议",
                    "conversation - 普通对话",
                    "function - 功能请求",
                    "crisis - 危机干预",
                    "chat - 闲聊"
                ],
                "capabilities": [
                    "关键词快速匹配",
                    "语义意图识别",
                    "危机情况检测",
                    "智能Prompt构建"
                ]
            }
        
        return info
    
    logger.info("应用初始化完成")
    
    return app


# 创建应用实例
app = create_app()

