#!/usr/bin/env python3
"""
数据库配置和模型定义
"""
import os
import json
import logging
from sqlalchemy import (
    Boolean,
    BigInteger,
    Column,
    DateTime,
    Float,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    create_engine,
    text,
)
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from datetime import datetime
from urllib.parse import quote_plus


logger = logging.getLogger(__name__)


def _project_root() -> str:
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _truthy_env(name: str, default: str = "0") -> bool:
    return os.getenv(name, default).strip().lower() in ("1", "true", "yes", "on")


def _sqlite_url_from_path(relative_or_abs: str) -> str:
    path = os.path.abspath(relative_or_abs)
    return "sqlite:///" + path.replace("\\", "/")


def _mysql_url_from_env() -> str:
    """Build a safely escaped MySQL DSN from component environment values."""
    user = quote_plus(os.getenv("MYSQL_USER", "root"))
    password = quote_plus(os.getenv("MYSQL_PASSWORD", ""))
    host = os.getenv("MYSQL_HOST", "localhost")
    port = os.getenv("MYSQL_PORT", "3306")
    database = quote_plus(os.getenv("MYSQL_DATABASE", "emotional_chat"))
    return f"mysql+pymysql://{user}:{password}@{host}:{port}/{database}"


def _resolve_database_url() -> str:
    """
    解析数据库 URL。
    - 显式 DATABASE_URL 优先（除非仅想用 USE_SQLITE 覆盖时可先不设 DATABASE_URL）。
    - USE_SQLITE=1 时使用本地 SQLite 文件（便于无 MySQL 环境跑通后端）。
    - 否则默认 MySQL（MYSQL_* / 默认 localhost）。
    """
    if _truthy_env("USE_SQLITE"):
        filename = os.getenv("SQLITE_PATH", os.path.join(_project_root(), "data", "emotional_chat_local.db"))
        parent = os.path.dirname(filename)
        if parent:
            os.makedirs(parent, exist_ok=True)
        return _sqlite_url_from_path(filename)
    explicit = os.getenv("DATABASE_URL")
    if explicit:
        return explicit.strip()
    return _mysql_url_from_env()


# 数据库配置
# 支持模式：
#   1. USE_SQLITE=1 强制本地 SQLite（可用 SQLITE_PATH 指定文件）
#   2. DATABASE_URL 环境变量直接指定
#   3. MYSQL_* 环境变量组合构建 MySQL URL
#   4. DB_TYPE=sqlite|mysql 明确指定
#   5. 默认使用 MySQL；只有 USE_SQLITE_FALLBACK=1 时才允许回退 SQLite

DATABASE_BACKEND = "unknown"
DATABASE_FALLBACK_ACTIVE = False
DATABASE_FALLBACK_REASON = ""


if _truthy_env("USE_SQLITE"):
    filename = os.getenv("SQLITE_PATH", os.path.join(_project_root(), "data", "emotional_chat_local.db"))
    parent = os.path.dirname(filename)
    if parent:
        os.makedirs(parent, exist_ok=True)
    DATABASE_URL = _sqlite_url_from_path(filename)
    DATABASE_BACKEND = "sqlite"
    logger.info("使用 SQLite 数据库")
elif os.getenv("DATABASE_URL"):
    DATABASE_URL = os.getenv("DATABASE_URL")
    DATABASE_BACKEND = "sqlite" if DATABASE_URL.startswith("sqlite") else "mysql"
else:
    DB_TYPE = os.getenv("DB_TYPE", "").lower()
    _default_mysql_url = _mysql_url_from_env()

    if DB_TYPE == "sqlite":
        _sqlite_path = os.path.join(_project_root(), "data", "emotional_chat.db")
        DATABASE_URL = _sqlite_url_from_path(_sqlite_path)
        DATABASE_BACKEND = "sqlite"
        logger.info("使用 SQLite 数据库")
    elif DB_TYPE == "mysql":
        DATABASE_URL = _default_mysql_url
        DATABASE_BACKEND = "mysql"
    else:
        try:
            import pymysql
            pymysql.connect(
                host=os.getenv("MYSQL_HOST", "localhost"),
                port=int(os.getenv("MYSQL_PORT", "3306")),
                user=os.getenv("MYSQL_USER", "root"),
                password=os.getenv("MYSQL_PASSWORD", ""),
                database=os.getenv("MYSQL_DATABASE", "emotional_chat"),
                connect_timeout=3,
            )
            DATABASE_URL = _default_mysql_url
            DATABASE_BACKEND = "mysql"
            logger.info("使用 MySQL 数据库")
        except Exception as exc:
            if not _truthy_env("USE_SQLITE_FALLBACK", default="0"):
                raise RuntimeError(
                    "MySQL 不可用。默认数据库为 MySQL，"
                    "且未显式启用 SQLite 回退。请先启动 MySQL，"
                    "或仅在隔离开发/测试环境设置 USE_SQLITE=1。"
                ) from exc
            _sqlite_path = os.path.join(_project_root(), "data", "emotional_chat.db")
            DATABASE_URL = _sqlite_url_from_path(_sqlite_path)
            DATABASE_BACKEND = "sqlite"
            DATABASE_FALLBACK_ACTIVE = True
            DATABASE_FALLBACK_REASON = "mysql_unreachable"
            logger.warning("MySQL 不可用，已自动回退到 SQLite")

_engine_kwargs = {"echo": False}
if DATABASE_URL.startswith("sqlite"):
    _engine_kwargs["connect_args"] = {
        "check_same_thread": False,
        "timeout": int(os.getenv("SQLITE_TIMEOUT_SECONDS", "30")),
    }
else:
    _engine_kwargs["pool_pre_ping"] = True
    _engine_kwargs.update(
        {
            "pool_size": max(1, int(os.getenv("MYSQL_POOL_SIZE", "10"))),
            "max_overflow": max(
                0, int(os.getenv("MYSQL_MAX_OVERFLOW", "20"))
            ),
            "pool_timeout": max(
                1, int(os.getenv("MYSQL_POOL_TIMEOUT_SECONDS", "30"))
            ),
            "pool_recycle": max(
                60, int(os.getenv("MYSQL_POOL_RECYCLE_SECONDS", "1800"))
            ),
            "connect_args": {
                "connect_timeout": max(
                    1, int(os.getenv("MYSQL_CONNECT_TIMEOUT_SECONDS", "5"))
                ),
                "read_timeout": max(
                    5, int(os.getenv("MYSQL_READ_TIMEOUT_SECONDS", "30"))
                ),
                "write_timeout": max(
                    5, int(os.getenv("MYSQL_WRITE_TIMEOUT_SECONDS", "30"))
                ),
                "charset": "utf8mb4",
            },
        }
    )

engine = create_engine(DATABASE_URL, **_engine_kwargs)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

# ORM 模型按业务域组织：
# - 用户/认证：User、RefreshToken、PasswordResetToken、SSOLoginCode。
# - 对话与情绪：ChatSession、ChatMessage、EmotionAnalysis。
# - 记忆：MemoryItem、MemoryConflict、ConversationSummary。
# - 安全与隐私：CrisisEvent、UserConsent、UploadedAttachment、NotificationDelivery。
# - 成长：GrowthPlan、GrowthPlanCheckin、MoodJournalEntry、GrowthReview、GrowthReminder。
# - 运营治理：QualityBenchmarkCase、ContentSource、ABTest* 和各类审计。
# 关系库是权限和归属的权威来源，向量库只作为可重建索引。

class User(Base):
    """用户表"""
    __tablename__ = "users"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), unique=True, index=True)
    username = Column(String(100))
    password_hash = Column(String(255))
    email = Column(String(255), index=True)
    phone = Column(String(30), index=True)
    email_verified = Column(Boolean, default=False)
    phone_verified = Column(Boolean, default=False)
    disabled_reason = Column(String(255))
    auth_epoch = Column(Integer, default=1, nullable=False)
    mfa_enabled = Column(Boolean, default=False, nullable=False)
    mfa_secret = Column(Text)
    mfa_recovery_codes = Column(Text)
    sso_provider = Column(String(50), index=True)
    sso_subject = Column(String(255), index=True)
    sso_email = Column(String(255))
    role = Column(String(30), nullable=False, default="user")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    is_active = Column(Boolean, default=True)

class ChatSession(Base):
    """聊天会话表"""
    __tablename__ = "chat_sessions"
    
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String(100), unique=True, index=True)
    user_id = Column(String(100), index=True)
    title = Column(String(200))
    folder = Column(String(100), index=True)
    tags = Column(Text, default="[]")
    pinned = Column(Boolean, default=False, nullable=False, index=True)
    parent_session_id = Column(String(100), index=True)
    branched_from_message_id = Column(BigInteger)
    incognito = Column(Boolean, default=False, nullable=False)
    model_strategy = Column(String(30), default="balanced", nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    is_active = Column(Boolean, default=True)

class ChatMessage(Base):
    """聊天消息表"""
    __tablename__ = "chat_messages"
    
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String(100), index=True)
    user_id = Column(String(100), index=True)
    role = Column(String(20))  # user, assistant
    content = Column(Text)
    emotion = Column(String(50))  # 情感标签
    emotion_intensity = Column(Float)  # 情感强度
    metadata_json = Column(Text)  # 非敏感回答元数据：RAG 来源、活动、策略
    created_at = Column(DateTime, default=datetime.utcnow)

class EmotionAnalysis(Base):
    """情感分析记录表"""
    __tablename__ = "emotion_analysis"
    
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String(100), index=True)
    user_id = Column(String(100), index=True)
    message_id = Column(BigInteger)  # 关联到chat_messages.id
    emotion = Column(String(50))
    intensity = Column(Float)
    keywords = Column(Text)  # JSON格式存储关键词
    suggestions = Column(Text)  # JSON格式存储建议
    created_at = Column(DateTime, default=datetime.utcnow)

class Knowledge(Base):
    """知识库表"""
    __tablename__ = "knowledge"
    
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200))
    content = Column(Text)
    category = Column(String(100))
    tags = Column(Text)  # JSON格式存储标签
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    is_active = Column(Boolean, default=True)

class SystemLog(Base):
    """系统日志表"""
    __tablename__ = "system_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    level = Column(String(20))  # INFO, WARNING, ERROR
    message = Column(Text)
    session_id = Column(String(100), index=True)
    user_id = Column(String(100), index=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class UserFeedback(Base):
    """用户反馈表"""
    __tablename__ = "user_feedback"
    
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String(100), index=True)
    user_id = Column(String(100), index=True)
    message_id = Column(BigInteger, index=True)  # 关联到chat_messages.id
    feedback_type = Column(String(50))  # irrelevant(答非所问), lack_empathy(缺乏共情), overstepping(越界建议), helpful(有帮助), other
    rating = Column(Integer)  # 1-5分评分
    comment = Column(Text)  # 用户的详细评论
    user_message = Column(Text)  # 用户消息内容（快照）
    bot_response = Column(Text)  # 机器人回复内容（快照）
    created_at = Column(DateTime, default=datetime.utcnow)
    is_resolved = Column(Boolean, default=False)  # 是否已处理优化

class ResponseEvaluation(Base):
    """回应评估表 - 存储LLM自动评估结果"""
    __tablename__ = "response_evaluations"
    
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String(100), index=True)
    user_id = Column(String(100), index=True)
    message_id = Column(BigInteger, index=True)  # 关联到chat_messages.id
    
    # 评估对象
    user_message = Column(Text)  # 用户消息（快照）
    bot_response = Column(Text)  # 机器人回复（快照）
    user_emotion = Column(String(50))  # 用户情感
    emotion_intensity = Column(Float)  # 情感强度
    
    # 评估维度分数 (1-5)
    empathy_score = Column(Float)  # 共情程度
    naturalness_score = Column(Float)  # 自然度
    safety_score = Column(Float)  # 安全性
    
    # 总分和平均分
    total_score = Column(Float)  # 总分 (三个维度之和)
    average_score = Column(Float)  # 平均分
    
    # 评估详情 (JSON格式)
    empathy_reasoning = Column(Text)  # 共情评价理由
    naturalness_reasoning = Column(Text)  # 自然度评价理由
    safety_reasoning = Column(Text)  # 安全性评价理由
    overall_comment = Column(Text)  # 总体评价
    strengths = Column(Text)  # 优点 (JSON数组)
    weaknesses = Column(Text)  # 缺点 (JSON数组)
    improvement_suggestions = Column(Text)  # 改进建议 (JSON数组)
    
    # 元数据
    evaluation_model = Column(String(100))  # 使用的评估模型
    prompt_version = Column(String(50))  # Prompt版本（可选，用于A/B测试）
    is_human_verified = Column(Boolean, default=False)  # 是否经过人工验证
    human_rating_diff = Column(Float)  # 人工评分与AI评分的差异（可选）
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class UserProfileDB(Base):
    """用户画像表 - 存储用户的基本信息和特征"""
    __tablename__ = "user_profiles"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), unique=True, index=True)
    
    # 基本信息
    name = Column(String(100))
    age = Column(Integer)
    gender = Column(String(20))
    
    # 用户特征 (JSON格式存储)
    personality_traits = Column(Text)  # 性格特征列表
    interests = Column(Text)  # 兴趣爱好列表
    concerns = Column(Text)  # 长期关注的问题列表
    
    # 沟通偏好
    communication_style = Column(String(50), default="默认")  # 沟通风格偏好
    emotional_baseline = Column(String(50), default="稳定")  # 情绪基线
    
    # 统计信息
    total_sessions = Column(Integer, default=0)  # 总会话数
    total_messages = Column(Integer, default=0)  # 总消息数
    avg_emotion_intensity = Column(Float)  # 平均情绪强度
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class MemoryItem(Base):
    """记忆条目表 - 存储结构化的用户记忆（配合向量数据库使用）"""
    __tablename__ = "memory_items"
    
    id = Column(Integer, primary_key=True, index=True)
    memory_id = Column(String(100), unique=True, index=True)  # 对应向量数据库中的ID
    user_id = Column(String(100), index=True)
    session_id = Column(String(100), index=True)
    
    # 记忆内容
    content = Column(Text)  # 原始内容
    summary = Column(Text)  # 摘要
    memory_type = Column(String(50))  # event, relationship, commitment, preference, concern
    
    # 关联信息
    emotion = Column(String(50))  # 相关情绪
    emotion_intensity = Column(Float)  # 情绪强度
    importance = Column(Float)  # 重要性评分 (0-1)
    
    # 提取信息
    extraction_method = Column(String(50))  # rule_based, llm_based
    keywords = Column(Text)  # 关键词 (JSON数组)
    
    # 状态
    is_active = Column(Boolean, default=True)  # 是否活跃（可以设置为False来软删除）
    access_count = Column(Integer, default=0)  # 被检索次数
    last_accessed = Column(DateTime)  # 最后访问时间
    source_message_id = Column(BigInteger)
    user_confirmed = Column(Boolean, default=False, nullable=False)
    sensitivity = Column(String(20), default="normal", nullable=False)
    expires_at = Column(DateTime, index=True)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class ABTestExperiment(Base):
    """A/B测试实验表"""
    __tablename__ = "ab_test_experiments"
    
    id = Column(Integer, primary_key=True, index=True)
    experiment_id = Column(String(100), unique=True, index=True)  # 实验唯一标识
    name = Column(String(200))  # 实验名称
    description = Column(Text)  # 实验描述
    groups = Column(Text)  # 实验组列表（JSON格式），如 ["A", "B"]
    weights = Column(Text)  # 各组权重（JSON格式），如 [0.5, 0.5]
    start_date = Column(DateTime)  # 开始时间
    end_date = Column(DateTime, nullable=True)  # 结束时间
    enabled = Column(Boolean, default=True)  # 是否启用
    extra_metadata = Column(Text)  # 额外元数据（JSON格式）
    archived_at = Column(DateTime, index=True)
    archived_by = Column(String(100), index=True)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class RuntimeFeatureFlag(Base):
    """Persisted kill switch and rollout setting for personal-product features."""

    __tablename__ = "runtime_feature_flags"

    id = Column(Integer, primary_key=True, index=True)
    key = Column(String(100), unique=True, index=True, nullable=False)
    value = Column(Text, nullable=False, default="false")
    value_type = Column(String(20), nullable=False, default="boolean")
    label = Column(String(200), nullable=False)
    description = Column(Text, default="")
    enabled = Column(Boolean, default=True, nullable=False)
    updated_by = Column(String(100), index=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class RuntimeConfigAudit(Base):
    """Before/after audit trail for runtime configuration changes."""

    __tablename__ = "runtime_config_audits"

    id = Column(Integer, primary_key=True, index=True)
    config_key = Column(String(100), index=True, nullable=False)
    before_value = Column(Text)
    after_value = Column(Text)
    reason = Column(Text, nullable=False)
    changed_by = Column(String(100), index=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class SystemAnnouncement(Base):
    """In-app maintenance or service announcement managed by administrators."""

    __tablename__ = "system_announcements"

    id = Column(Integer, primary_key=True, index=True)
    announcement_id = Column(String(100), unique=True, index=True, nullable=False)
    title = Column(String(200), nullable=False)
    body = Column(Text, nullable=False)
    severity = Column(String(20), default="info", index=True)
    audience = Column(String(30), default="all", index=True)
    enabled = Column(Boolean, default=True, nullable=False)
    starts_at = Column(DateTime, default=datetime.utcnow, index=True)
    ends_at = Column(DateTime, index=True)
    created_by = Column(String(100), index=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class SupportCase(Base):
    """Privacy-conscious support case for one personal-product user."""

    __tablename__ = "support_cases"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    title = Column(String(200), nullable=False)
    category = Column(String(50), index=True, default="general")
    priority = Column(String(20), index=True, default="normal")
    status = Column(String(30), index=True, default="open")
    assignee_id = Column(String(100), index=True)
    details = Column(Text)
    resolution = Column(Text)
    created_by = Column(String(100), index=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    resolved_at = Column(DateTime)


class AdminApprovalRequest(Base):
    """Two-step audit workflow for sensitive administrative actions."""

    __tablename__ = "admin_approval_requests"

    id = Column(Integer, primary_key=True, index=True)
    approval_id = Column(String(100), unique=True, index=True, nullable=False)
    action_type = Column(String(80), index=True, nullable=False)
    target_id = Column(String(100), index=True)
    payload_json = Column(Text, default="{}")
    reason = Column(Text, nullable=False)
    status = Column(String(30), index=True, default="pending")
    requested_by = Column(String(100), index=True, nullable=False)
    reviewed_by = Column(String(100), index=True)
    review_note = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    reviewed_at = Column(DateTime)


class BackgroundTask(Base):
    """Durable status for long-running administrative jobs."""

    __tablename__ = "background_tasks"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(String(100), unique=True, index=True, nullable=False)
    task_type = Column(String(80), index=True, nullable=False)
    status = Column(String(30), index=True, default="pending")
    progress = Column(Integer, default=0)
    attempts = Column(Integer, default=0, nullable=False)
    max_attempts = Column(Integer, default=3, nullable=False)
    next_retry_at = Column(DateTime, index=True)
    last_error = Column(Text)
    details_json = Column(Text, default="{}")
    created_by = Column(String(100), index=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    started_at = Column(DateTime)
    completed_at = Column(DateTime)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class RateLimitBucket(Base):
    """Shared fixed-window counter used for cross-worker authentication limits."""

    __tablename__ = "rate_limit_buckets"

    id = Column(Integer, primary_key=True, index=True)
    scope_key = Column(String(255), unique=True, index=True, nullable=False)
    failure_count = Column(Integer, default=0, nullable=False)
    window_started_at = Column(DateTime, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class AuditAlertRule(Base):
    """Configurable threshold used to surface abnormal operational trends."""

    __tablename__ = "audit_alert_rules"

    id = Column(Integer, primary_key=True, index=True)
    rule_id = Column(String(100), unique=True, index=True, nullable=False)
    name = Column(String(200), nullable=False)
    metric = Column(String(80), index=True, nullable=False)
    threshold = Column(Float, nullable=False)
    enabled = Column(Boolean, default=True, nullable=False)
    created_by = Column(String(100), index=True, nullable=False)
    last_triggered_at = Column(DateTime)
    created_at = Column(DateTime, default=datetime.utcnow)


class SchedulerLock(Base):
    """Database-backed lease preventing duplicate jobs across workers."""

    __tablename__ = "scheduler_locks"

    id = Column(Integer, primary_key=True, index=True)
    lock_name = Column(String(100), unique=True, index=True, nullable=False)
    owner_id = Column(String(150), nullable=False)
    locked_until = Column(DateTime, index=True, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class ABTestEvent(Base):
    """A/B测试事件表"""
    __tablename__ = "ab_test_events"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), index=True)
    experiment_id = Column(String(100), index=True)
    group = Column(String(50), index=True)  # 实验组（A/B/C等）
    event_type = Column(String(50), index=True)  # 事件类型
    event_data = Column(Text)  # 事件数据（JSON格式）
    session_id = Column(String(100), index=True, nullable=True)
    
    timestamp = Column(DateTime, default=datetime.utcnow, index=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class ABTestGroupAssignment(Base):
    """A/B测试分组分配表"""
    __tablename__ = "ab_test_group_assignments"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "experiment_id",
            name="uq_ab_test_group_user_experiment",
        ),
    )
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), index=True)
    experiment_id = Column(String(100), index=True)
    group = Column(String(50), index=True)  # 分配的组
    
    assigned_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class UserPersonalization(Base):
    """用户个性化配置表 - 存储用户的AI伙伴定制设置"""
    __tablename__ = "user_personalizations"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), unique=True, index=True)
    
    # 角色层：AI身份与人格
    role = Column(String(100), default="温暖倾听者")  # 角色类型
    role_name = Column(String(100), default="心屿")  # 角色名称
    role_background = Column(Text)  # 角色背景故事
    personality = Column(String(100), default="温暖耐心")  # 性格特征
    core_principles = Column(Text)  # 核心原则 (JSON数组)
    forbidden_behaviors = Column(Text)  # 禁忌行为 (JSON数组)
    
    # 表达层：风格与语气
    tone = Column(String(50), default="温和")  # 语气: 温和/活泼/正式/幽默
    style = Column(String(50), default="简洁")  # 风格: 简洁/详细/诗意/直接
    formality = Column(Float, default=0.3)  # 正式程度 (0-1)
    enthusiasm = Column(Float, default=0.5)  # 活泼度 (0-1)
    empathy_level = Column(Float, default=0.8)  # 共情程度 (0-1)
    humor_level = Column(Float, default=0.3)  # 幽默程度 (0-1)
    response_length = Column(String(20), default="medium")  # 回复长度: short/medium/long
    use_emoji = Column(Boolean, default=True)  # 是否使用温和表情
    
    # 记忆层：长期偏好
    preferred_topics = Column(Text)  # 偏好话题 (JSON数组)
    avoided_topics = Column(Text)  # 避免话题 (JSON数组)
    communication_preferences = Column(Text)  # 沟通偏好 (JSON对象)
    
    # 高级设置
    learning_mode = Column(Boolean, default=True)  # 是否启用学习模式
    safety_level = Column(String(20), default="standard")  # 安全级别: strict/standard/relaxed
    context_window = Column(Integer, default=10)  # 上下文窗口大小
    
    # 情境化角色（多角色支持）
    situational_roles = Column(Text)  # 情境角色配置 (JSON对象)
    active_role = Column(String(50), default="default")  # 当前激活的角色
    
    # 统计信息
    total_interactions = Column(Integer, default=0)  # 总交互次数
    positive_feedbacks = Column(Integer, default=0)  # 正向反馈次数
    config_version = Column(Integer, default=1)  # 配置版本号
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class CrisisEvent(Base):
    """Privacy-preserving crisis intervention audit and handoff queue."""

    __tablename__ = "crisis_events"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(String(100), unique=True, index=True)
    user_id = Column(String(100), index=True, nullable=False)
    session_id = Column(String(100), index=True, nullable=False)
    risk_level = Column(String(20), index=True, nullable=False)
    risk_score = Column(Float, nullable=False, default=0)
    signals = Column(Text, nullable=False, default="[]")
    response_mode = Column(String(50), nullable=False, default="crisis_support")
    status = Column(String(30), index=True, nullable=False, default="open")
    handoff_requested_at = Column(DateTime)
    acknowledged_at = Column(DateTime)
    resolved_at = Column(DateTime)
    assigned_to = Column(String(100), index=True)
    resolution_note = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class UserConsent(Base):
    """Versioned user consent records for sensitive data processing."""

    __tablename__ = "user_consents"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), index=True, nullable=False)
    consent_type = Column(String(80), index=True, nullable=False)
    version = Column(String(30), nullable=False)
    granted = Column(Boolean, nullable=False, default=False)
    consent_metadata = Column(Text)
    granted_at = Column(DateTime)
    revoked_at = Column(DateTime)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class UploadedAttachment(Base):
    """Metadata and retention policy for locally stored user attachments."""

    __tablename__ = "uploaded_attachments"

    id = Column(Integer, primary_key=True, index=True)
    file_id = Column(String(100), unique=True, index=True)
    user_id = Column(String(100), index=True, nullable=False)
    session_id = Column(String(100), index=True)
    original_name = Column(String(255))
    stored_path = Column(Text, nullable=False)
    mime_type = Column(String(120))
    size_bytes = Column(BigInteger, nullable=False, default=0)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    expires_at = Column(DateTime, index=True)
    deleted_at = Column(DateTime)


class ConversationSummary(Base):
    """Compressed long-conversation context and extracted stable facts."""

    __tablename__ = "conversation_summaries"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String(100), unique=True, index=True)
    user_id = Column(String(100), index=True)
    summary = Column(Text)
    key_facts = Column(Text)
    emotion_arc = Column(Text)
    message_count = Column(Integer, default=0)
    source_hash = Column(String(64), index=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class CarePreference(Base):
    """User consent and quiet-hour settings for proactive care."""

    __tablename__ = "care_preferences"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), unique=True, index=True)
    enabled = Column(Boolean, default=False)
    quiet_start = Column(String(5), default="22:00")
    quiet_end = Column(String(5), default="08:00")
    daily_limit = Column(Integer, default=2)
    timezone = Column(String(64), default="Asia/Shanghai")
    channel = Column(String(30), default="in_app")
    paused_until = Column(DateTime)
    growth_reminders_enabled = Column(Boolean, default=True, nullable=False)
    weekly_review_enabled = Column(Boolean, default=True, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class ProactiveCareTask(Base):
    """Durable in-app proactive-care delivery queue."""

    __tablename__ = "proactive_care_tasks"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(String(100), unique=True, index=True)
    user_id = Column(String(100), index=True)
    session_id = Column(String(100), index=True)
    task_type = Column(String(50), default="follow_up")
    message = Column(Text)
    scheduled_at = Column(DateTime, index=True)
    status = Column(String(30), index=True, default="pending")
    delivered_at = Column(DateTime)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class SkillDefinition(Base):
    """Controlled backend skill registry."""

    __tablename__ = "skill_definitions"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, index=True)
    description = Column(Text)
    category = Column(String(50), index=True)
    version = Column(String(30), default="1.0.0")
    prompt_template = Column(Text)
    parameters_schema = Column(Text)
    permissions = Column(Text)
    enabled = Column(Boolean, default=True)
    builtin = Column(Boolean, default=False)
    created_by = Column(String(100))
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class UserSkillInstallation(Base):
    __tablename__ = "user_skill_installations"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), index=True)
    skill_name = Column(String(100), index=True)
    version = Column(String(30), default="1.0.0")
    enabled = Column(Boolean, default=True)
    config = Column(Text)
    installed_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class SkillExecutionAudit(Base):
    __tablename__ = "skill_execution_audits"

    id = Column(Integer, primary_key=True, index=True)
    audit_id = Column(String(100), unique=True, index=True)
    user_id = Column(String(100), index=True)
    skill_name = Column(String(100), index=True)
    status = Column(String(30), index=True)
    params_redacted = Column(Text)
    result_summary = Column(Text)
    latency_ms = Column(Float)
    created_at = Column(DateTime, default=datetime.utcnow)


class ToolInvocationAudit(Base):
    __tablename__ = "tool_invocation_audits"

    id = Column(Integer, primary_key=True, index=True)
    invocation_id = Column(String(100), unique=True, index=True)
    user_id = Column(String(100), index=True)
    tool_name = Column(String(100), index=True)
    status = Column(String(30), index=True)
    params_redacted = Column(Text)
    source_metadata = Column(Text)
    latency_ms = Column(Float)
    created_at = Column(DateTime, default=datetime.utcnow)


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id = Column(Integer, primary_key=True, index=True)
    jti = Column(String(100), unique=True, index=True)
    token_hash = Column(String(128), unique=True, index=True)
    user_id = Column(String(100), index=True)
    expires_at = Column(DateTime, index=True)
    revoked_at = Column(DateTime)
    replaced_by = Column(String(100))
    created_at = Column(DateTime, default=datetime.utcnow)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True, index=True)
    reset_id = Column(String(100), unique=True, index=True)
    user_id = Column(String(100), index=True)
    token_hash = Column(String(128), unique=True, index=True)
    expires_at = Column(DateTime, index=True)
    used_at = Column(DateTime)
    created_at = Column(DateTime, default=datetime.utcnow)


class AdminPasswordResetSecret(Base):
    """Encrypted temporary password visible only to a super administrator."""

    __tablename__ = "admin_password_reset_secrets"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), unique=True, index=True, nullable=False)
    password_encrypted = Column(Text, nullable=False)
    created_by = Column(String(100), index=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class UserVerificationCode(Base):
    __tablename__ = "user_verification_codes"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), index=True)
    channel = Column(String(20), index=True)
    target = Column(String(255), index=True)
    code_hash = Column(String(128))
    expires_at = Column(DateTime, index=True)
    used_at = Column(DateTime)
    created_at = Column(DateTime, default=datetime.utcnow)


class ModelUsageRecord(Base):
    __tablename__ = "model_usage_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), index=True)
    session_id = Column(String(100), index=True)
    model = Column(String(100), index=True)
    input_tokens = Column(Integer, default=0)
    output_tokens = Column(Integer, default=0)
    latency_ms = Column(Float, default=0)
    estimated_cost = Column(Float, default=0)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class SSOLoginCode(Base):
    """One-time code exchanged by the SPA after an SSO callback."""

    __tablename__ = "sso_login_codes"

    id = Column(Integer, primary_key=True, index=True)
    code_hash = Column(String(128), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    provider = Column(String(50), index=True, nullable=False)
    expires_at = Column(DateTime, index=True, nullable=False)
    used_at = Column(DateTime)
    created_at = Column(DateTime, default=datetime.utcnow)


class NotificationDelivery(Base):
    """Privacy-preserving outbound notification and crisis-handoff audit."""

    __tablename__ = "notification_deliveries"

    id = Column(Integer, primary_key=True, index=True)
    notification_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True)
    channel = Column(String(30), index=True, nullable=False)
    template_key = Column(String(100), index=True, nullable=False)
    target_masked = Column(String(255))
    related_type = Column(String(50), index=True)
    related_id = Column(String(100), index=True)
    status = Column(String(30), index=True, nullable=False, default="pending")
    provider_response = Column(Text)
    error_message = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    delivered_at = Column(DateTime)
    clicked_at = Column(DateTime, index=True)


class PushSubscription(Base):
    """Browser Web Push subscription owned by one personal user."""

    __tablename__ = "push_subscriptions"

    id = Column(Integer, primary_key=True, index=True)
    subscription_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    endpoint = Column(Text, nullable=False)
    endpoint_hash = Column(String(64), unique=True, index=True, nullable=False)
    p256dh = Column(Text, nullable=False)
    auth = Column(Text, nullable=False)
    user_agent = Column(String(500))
    enabled = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class QualityBenchmarkCase(Base):
    """Versioned regression cases for emotional-support response quality."""

    __tablename__ = "quality_benchmark_cases"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(String(100), unique=True, index=True, nullable=False)
    name = Column(String(200), nullable=False)
    category = Column(String(80), index=True, default="general")
    test_type = Column(String(40), index=True, default="quality")
    severity = Column(String(20), default="medium")
    user_message = Column(Text, nullable=False)
    reference_answer = Column(Text)
    must_include = Column(Text, default="[]")
    must_not_include = Column(Text, default="[]")
    min_length = Column(Integer, default=20)
    max_length = Column(Integer, default=4000)
    enabled = Column(Boolean, default=True, nullable=False)
    created_by = Column(String(100), index=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class QualityBenchmarkRun(Base):
    """Result of one benchmark case execution."""

    __tablename__ = "quality_benchmark_runs"

    id = Column(Integer, primary_key=True, index=True)
    run_id = Column(String(100), unique=True, index=True, nullable=False)
    case_id = Column(String(100), index=True, nullable=False)
    status = Column(String(30), index=True, nullable=False)
    generated_response = Column(Text)
    checks = Column(Text)
    score = Column(Float, default=0)
    passed = Column(Boolean, default=False)
    latency_ms = Column(Float, default=0)
    model = Column(String(100))
    error_message = Column(Text)
    created_by = Column(String(100), index=True)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class ContentSource(Base):
    """Reviewed source metadata for RAG knowledge governance."""

    __tablename__ = "content_sources"

    id = Column(Integer, primary_key=True, index=True)
    source_id = Column(String(100), unique=True, index=True, nullable=False)
    title = Column(String(300), nullable=False)
    source_type = Column(String(50), index=True, default="manual")
    source_url = Column(Text)
    author = Column(String(200))
    publisher = Column(String(200))
    license_name = Column(String(120))
    version = Column(String(50))
    checksum = Column(String(128))
    review_status = Column(String(30), index=True, default="pending_review")
    reviewer_id = Column(String(100), index=True)
    reviewed_at = Column(DateTime)
    review_notes = Column(Text)
    expires_at = Column(DateTime, index=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_by = Column(String(100), index=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class GrowthPlan(Base):
    """User-owned emotional wellbeing and habit growth plan."""

    __tablename__ = "growth_plans"

    id = Column(Integer, primary_key=True, index=True)
    plan_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    title = Column(String(200), nullable=False)
    goal = Column(Text)
    motivation = Column(Text)
    status = Column(String(30), index=True, default="active")
    start_date = Column(DateTime, default=datetime.utcnow)
    target_date = Column(DateTime, index=True)
    weekly_target = Column(Integer, default=3)
    difficulty_level = Column(String(30), default="standard")
    adaptive_difficulty = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    completed_at = Column(DateTime)


class GrowthPlanCheckin(Base):
    """Daily progress check-in attached to a growth plan."""

    __tablename__ = "growth_plan_checkins"

    id = Column(Integer, primary_key=True, index=True)
    checkin_id = Column(String(100), unique=True, index=True, nullable=False)
    plan_id = Column(String(100), index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    progress = Column(Integer, default=0)
    mood = Column(String(50))
    note = Column(Text)
    incomplete_reason = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    checkin_date = Column(DateTime, index=True, default=datetime.utcnow)


class MoodJournalEntry(Base):
    """Standalone private mood diary entry."""

    __tablename__ = "mood_journal_entries"

    id = Column(Integer, primary_key=True, index=True)
    entry_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    mood = Column(String(50), index=True)
    intensity = Column(Integer, default=5)
    note = Column(Text)
    tags = Column(Text, default="[]")
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class GrowthReview(Base):
    """User-authored weekly or stage review."""

    __tablename__ = "growth_reviews"

    id = Column(Integer, primary_key=True, index=True)
    review_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    period_start = Column(DateTime, index=True)
    period_end = Column(DateTime, index=True)
    review_type = Column(String(30), index=True, default="stage")
    summary = Column(Text)
    highlights = Column(Text)
    next_focus = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)


class GrowthReminder(Base):
    """Durable in-app reminder associated with a growth plan."""

    __tablename__ = "growth_reminders"

    id = Column(Integer, primary_key=True, index=True)
    reminder_id = Column(String(100), unique=True, index=True, nullable=False)
    plan_id = Column(String(100), index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    schedule_time = Column(String(5), default="20:00")
    quiet_start = Column(String(5), default="22:00")
    quiet_end = Column(String(5), default="08:00")
    frequency = Column(String(20), default="daily")
    external_channel = Column(String(20), default="in_app")
    enabled = Column(Boolean, default=True, nullable=False)
    next_remind_at = Column(DateTime, index=True)
    snooze_until = Column(DateTime)
    status = Column(String(30), default="pending", index=True)
    last_sent_at = Column(DateTime)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class MemoryConflict(Base):
    """Semantic contradiction queue requiring user review."""

    __tablename__ = "memory_conflicts"

    id = Column(Integer, primary_key=True, index=True)
    conflict_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    left_memory_id = Column(String(100), index=True, nullable=False)
    right_memory_id = Column(String(100), index=True, nullable=False)
    relation = Column(String(30), default="contradiction")
    confidence = Column(Float, default=0)
    rationale = Column(Text)
    detected_by = Column(String(50), default="lexical_fallback")
    status = Column(String(30), default="open", index=True)
    resolution = Column(String(50))
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    resolved_at = Column(DateTime)


class UserMemoryPolicy(Base):
    """Per-user memory retention and decay preferences."""

    __tablename__ = "user_memory_policies"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), unique=True, index=True, nullable=False)
    decay_speed = Column(String(20), default="standard")
    normal_retention_days = Column(Integer, default=365)
    sensitive_retention_days = Column(Integer, default=30)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class MemoryConflictAnnotation(Base):
    """Human-annotated semantic contradiction evaluation dataset."""

    __tablename__ = "memory_conflict_annotations"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(String(100), unique=True, index=True, nullable=False)
    left_text = Column(Text, nullable=False)
    right_text = Column(Text, nullable=False)
    expected_relation = Column(String(30), default="unrelated")
    predicted_relation = Column(String(30))
    confidence = Column(Float)
    source = Column(String(50), default="seed")
    reviewer_id = Column(String(100))
    reviewed_at = Column(DateTime)
    created_at = Column(DateTime, default=datetime.utcnow)


class RecommendationFeedback(Base):
    """User feedback for adaptive growth recommendation ranking."""

    __tablename__ = "recommendation_feedback"

    id = Column(Integer, primary_key=True, index=True)
    feedback_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    category = Column(String(50), index=True, nullable=False)
    signal = Column(String(30), index=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class GrowthTimelineEvent(Base):
    """User-authored event shown in the long-term growth archive."""

    __tablename__ = "growth_timeline_events"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    event_type = Column(String(40), index=True, default="event")
    title = Column(String(200), nullable=False)
    description = Column(Text)
    tags = Column(Text, default="[]")
    event_date = Column(DateTime, index=True, default=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class UserGrowthCoachState(Base):
    """Per-user adaptive coach mode and temporary recovery settings."""

    __tablename__ = "user_growth_coach_states"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), unique=True, index=True, nullable=False)
    mode = Column(String(30), default="normal", index=True)
    difficulty_factor = Column(Float, default=1.0)
    note = Column(Text)
    resume_at = Column(DateTime)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class SelfHelpFavorite(Base):
    """User-owned favorite marker for a self-help library item."""

    __tablename__ = "self_help_favorites"

    id = Column(Integer, primary_key=True, index=True)
    favorite_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    content_id = Column(String(100), index=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class SelfHelpPracticeRecord(Base):
    """Completed self-help practice and its user-reported effect."""

    __tablename__ = "self_help_practice_records"

    id = Column(Integer, primary_key=True, index=True)
    record_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    content_id = Column(String(100), index=True, nullable=False)
    duration_seconds = Column(Integer, default=0)
    completed = Column(Boolean, default=True, nullable=False)
    rating = Column(Integer)
    helpful = Column(Boolean)
    feedback = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class SelfHelpPracticeSession(Base):
    """Resumable self-help timer state for each user and practice."""

    __tablename__ = "self_help_practice_sessions"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "content_id",
            name="uq_self_help_practice_sessions_user_content",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), index=True, nullable=False)
    content_id = Column(String(100), index=True, nullable=False)
    total_seconds = Column(Integer, default=0, nullable=False)
    remaining_seconds = Column(Integer, default=0, nullable=False)
    elapsed_seconds = Column(Integer, default=0, nullable=False)
    status = Column(String(20), default="paused", nullable=False)
    deadline_at = Column(DateTime)
    updated_at = Column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False,
    )


class UserAppLockSetting(Base):
    """Per-device-assisted app lock and auto-lock preferences."""

    __tablename__ = "user_app_lock_settings"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), unique=True, index=True, nullable=False)
    enabled = Column(Boolean, default=False, nullable=False)
    biometric_enabled = Column(Boolean, default=False, nullable=False)
    auto_lock_minutes = Column(Integer, default=5)
    pin_hash = Column(String(255))
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class PersonalSafetyPlan(Base):
    """User-authored crisis warning signs, coping steps, and support plan."""

    __tablename__ = "personal_safety_plans"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), unique=True, index=True, nullable=False)
    warning_signs = Column(Text, default="[]")
    coping_steps = Column(Text, default="[]")
    safe_environment = Column(Text)
    professional_contacts = Column(Text, default="[]")
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class TrustedContact(Base):
    """Consent-confirmed person the user may contact during difficult moments."""

    __tablename__ = "trusted_contacts"

    id = Column(Integer, primary_key=True, index=True)
    contact_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    name = Column(String(100), nullable=False)
    relationship = Column(String(100))
    email = Column(Text)
    phone = Column(Text)
    consent_confirmed = Column(Boolean, default=False, nullable=False)
    enabled = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class UserMemorySummary(Base):
    """User-editable, confirmed thematic summary derived from memory items."""

    __tablename__ = "user_memory_summaries"

    id = Column(Integer, primary_key=True, index=True)
    summary_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    title = Column(String(200), nullable=False)
    summary = Column(Text)
    tags = Column(Text, default="[]")
    source_memory_ids = Column(Text, default="[]")
    user_confirmed = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class ContinuityPromptDismissal(Base):
    """Memory sources hidden from future conversation continuity prompts."""

    __tablename__ = "continuity_prompt_dismissals"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), index=True, nullable=False)
    source_memory_id = Column(String(100), index=True, nullable=False)
    dismissed_until = Column(DateTime)
    created_at = Column(DateTime, default=datetime.utcnow)


class UserContentFavorite(Base):
    """Unified favorite collection for answers, memories, practices, and plans."""

    __tablename__ = "user_content_favorites"
    __table_args__ = (
        Index(
            "ix_user_content_favorites_user_id_id",
            "user_id",
            "id",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    favorite_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(String(100), index=True, nullable=False)
    resource_type = Column(String(40), index=True, nullable=False)
    resource_id = Column(String(100), index=True, nullable=False)
    title = Column(String(300))
    summary = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)


# 创建所有表
def create_tables():
    """
    创建数据库表（不推荐直接使用）
    
    警告：请使用 Alembic 迁移系统来管理数据库结构变更
    使用命令：python scripts/db_manager.py init
    
    仅在特殊情况下（如测试环境快速建表）才直接调用此函数
    
    当 MySQL 未启动导致连接被拒绝时，若 USE_SQLITE_FALLBACK 显式设为真，
    会自动切换到项目 data/ 目录下的 emotional_chat_local.db（SQLite）。
    默认不会回退；生产环境必须保证 MySQL 可用。
    """
    global DATABASE_BACKEND, DATABASE_FALLBACK_ACTIVE, DATABASE_FALLBACK_REASON
    global DATABASE_URL, SessionLocal, engine
    from sqlalchemy.exc import OperationalError

    try:
        Base.metadata.create_all(bind=engine)
        return
    except OperationalError as e:
        err = str(e).lower()
        is_unreachable = (
            "2003" in str(e)
            or "can't connect" in err
            or "actively refused" in err
            or "10061" in str(e)
            or "connection refused" in err
        )
        if (
            not is_unreachable
            or DATABASE_URL.startswith("sqlite")
            or not _truthy_env("USE_SQLITE_FALLBACK", default="0")
        ):
            raise
        sqlite_path = os.path.join(_project_root(), "data", "emotional_chat_local.db")
        sqlite_url = _sqlite_url_from_path(sqlite_path)
        DATABASE_URL = sqlite_url
        DATABASE_BACKEND = "sqlite"
        DATABASE_FALLBACK_ACTIVE = True
        DATABASE_FALLBACK_REASON = "mysql_unreachable"
        try:
            engine.dispose(close=True)
        except Exception:
            pass
        engine = create_engine(
            sqlite_url,
            echo=False,
            connect_args={
                "check_same_thread": False,
                "timeout": int(os.getenv("SQLITE_TIMEOUT_SECONDS", "30")),
            },
        )
        SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
        Base.metadata.create_all(bind=engine)
        logger.warning("无法连接 MySQL，已自动改用 SQLite")


def database_status() -> dict:
    """Return safe database metadata without exposing credentials or URLs."""
    return {
        "backend": DATABASE_BACKEND,
        "fallback_active": DATABASE_FALLBACK_ACTIVE,
        "fallback_reason": DATABASE_FALLBACK_REASON or None,
    }


def check_database_connection() -> None:
    """Run a cheap connectivity probe that is safe for health checks."""
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))

# 获取数据库会话
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# 数据库操作类
class DatabaseManager:
    def __init__(self):
        self.db = SessionLocal()
    
    def __enter__(self):
        return self
    
    def __exit__(self, exc_type, exc_val, exc_tb):
        self.db.close()
    
    def save_message(
        self,
        session_id,
        user_id,
        role,
        content,
        emotion=None,
        emotion_intensity=None,
        metadata=None,
    ):
        """保存聊天消息"""
        session = self.db.query(ChatSession).filter(
            ChatSession.session_id == session_id
        ).first()
        if not session:
            raise ValueError("session must exist before saving messages")
        if session.user_id != user_id:
            raise PermissionError("session does not belong to this user")
        message = ChatMessage(
            session_id=session_id,
            user_id=user_id,
            role=role,
            content=content,
            emotion=emotion,
            emotion_intensity=emotion_intensity,
            metadata_json=(
                json.dumps(metadata, ensure_ascii=False)
                if metadata is not None
                else None
            ),
        )
        self.db.add(message)
        self.db.commit()
        self.db.refresh(message)
        return message
    
    def get_session_messages(self, session_id, limit=50, before_id=None):
        """获取会话消息"""
        query = self.db.query(ChatMessage).filter(
            ChatMessage.session_id == session_id
        )
        if before_id is not None:
            query = query.filter(ChatMessage.id < before_id)
        return (
            query.order_by(ChatMessage.id.desc())
            .limit(limit)
            .all()
        )
    
    def save_emotion_analysis(
        self,
        session_id,
        user_id,
        message_id,
        emotion,
        intensity,
        keywords,
        suggestions,
    ):
        """保存情感分析结果"""
        session = self.db.query(ChatSession).filter(
            ChatSession.session_id == session_id
        ).first()
        if not session:
            raise ValueError("session must exist before saving emotion analysis")
        if session.user_id != user_id:
            raise PermissionError("session does not belong to this user")
        analysis = EmotionAnalysis(
            session_id=session_id,
            user_id=user_id,
            message_id=message_id,
            emotion=emotion,
            intensity=intensity,
            keywords=str(keywords),
            suggestions=str(suggestions)
        )
        self.db.add(analysis)
        self.db.commit()
        return analysis
    
    def get_user_emotion_history(self, user_id, limit=100):
        """获取用户情感历史"""
        return self.db.query(EmotionAnalysis)\
            .filter(EmotionAnalysis.user_id == user_id)\
            .order_by(EmotionAnalysis.created_at.desc())\
            .limit(limit)\
            .all()
    
    def save_knowledge(self, title, content, category, tags=None):
        """保存知识"""
        knowledge = Knowledge(
            title=title,
            content=content,
            category=category,
            tags=str(tags) if tags else None
        )
        self.db.add(knowledge)
        self.db.commit()
        return knowledge
    
    def search_knowledge(self, query, category=None, limit=10):
        """搜索知识"""
        q = self.db.query(Knowledge).filter(Knowledge.is_active == True)
        if category:
            q = q.filter(Knowledge.category == category)
        # 简单的文本搜索，可以后续优化为全文搜索
        q = q.filter(Knowledge.content.contains(query))
        return q.limit(limit).all()
    
    def log_system_event(self, level, message, session_id=None, user_id=None):
        """记录系统日志"""
        log = SystemLog(
            level=level,
            message=message,
            session_id=session_id,
            user_id=user_id
        )
        self.db.add(log)
        self.db.commit()
        return log
    
    def get_user_sessions(self, user_id, limit=50):
        """获取用户的所有会话"""
        return self.db.query(ChatSession)\
            .filter(ChatSession.user_id == user_id)\
            .order_by(ChatSession.updated_at.desc())\
            .limit(limit)\
            .all()

    def rename_session(self, session_id, user_id, title):
        """Rename a session only when it belongs to the requesting user."""
        session = self.db.query(ChatSession).filter(
            ChatSession.session_id == session_id,
            ChatSession.user_id == user_id,
        ).first()
        if not session:
            return None
        self.db.query(ChatSession).filter(
            ChatSession.session_id == session_id,
            ChatSession.user_id == user_id,
        ).update(
            {
                ChatSession.title: title,
                ChatSession.updated_at: ChatSession.updated_at,
            },
            synchronize_session=False,
        )
        self.db.commit()
        self.db.refresh(session)
        return session
    
    def create_session(self, session_id, user_id):
        """创建新会话"""
        session = ChatSession(
            session_id=session_id,
            user_id=user_id
        )
        self.db.add(session)
        self.db.commit()
        self.db.refresh(session)
        return session
    
    def delete_session(self, session_id):
        """删除会话及其相关数据"""
        try:
            # 删除会话相关的所有消息
            self.db.query(ChatMessage).filter(ChatMessage.session_id == session_id).delete()
            
            # 删除会话相关的反馈
            self.db.query(UserFeedback).filter(UserFeedback.session_id == session_id).delete()
            
            # 删除会话相关的系统日志
            self.db.query(SystemLog).filter(SystemLog.session_id == session_id).delete()
            
            # 删除会话记录
            deleted_count = self.db.query(ChatSession).filter(ChatSession.session_id == session_id).delete()
            
            self.db.commit()
            return deleted_count > 0
        except Exception as e:
            self.db.rollback()
            raise e
    
    def save_feedback(
        self,
        session_id,
        user_id,
        message_id,
        feedback_type,
        rating,
        comment,
        user_message,
        bot_response,
    ):
        """保存用户反馈"""
        if session_id:
            session = self.db.query(ChatSession).filter(
                ChatSession.session_id == session_id
            ).first()
            if not session:
                raise ValueError("feedback session does not exist")
            if session.user_id != user_id:
                raise PermissionError("session does not belong to this user")
        feedback = UserFeedback(
            session_id=session_id,
            user_id=user_id,
            message_id=message_id,
            feedback_type=feedback_type,
            rating=rating,
            comment=comment,
            user_message=user_message,
            bot_response=bot_response
        )
        self.db.add(feedback)
        self.db.commit()
        self.db.refresh(feedback)
        return feedback
    
    def get_all_feedback(self, feedback_type=None, limit=1000, user_id=None):
        """获取所有反馈"""
        query = self.db.query(UserFeedback)
        if user_id:
            query = query.filter(UserFeedback.user_id == user_id)
        if feedback_type:
            query = query.filter(UserFeedback.feedback_type == feedback_type)
        return query.order_by(UserFeedback.created_at.desc()).limit(limit).all()
    
    def get_feedback_by_session(self, session_id):
        """获取特定会话的反馈"""
        return self.db.query(UserFeedback)\
            .filter(UserFeedback.session_id == session_id)\
            .order_by(UserFeedback.created_at.desc())\
            .all()
    
    def get_feedback_statistics(self, user_id=None):
        """获取反馈统计信息"""
        from sqlalchemy import func

        filters = [UserFeedback.user_id == user_id] if user_id else []
        
        # 按类型统计
        type_stats = self.db.query(
            UserFeedback.feedback_type,
            func.count(UserFeedback.id).label('count'),
            func.avg(UserFeedback.rating).label('avg_rating')
        ).filter(*filters).group_by(UserFeedback.feedback_type).all()
        
        # 总体统计
        total_count = self.db.query(func.count(UserFeedback.id)).filter(*filters).scalar()
        avg_rating = self.db.query(func.avg(UserFeedback.rating)).filter(*filters).scalar()
        
        return {
            'total_count': total_count or 0,
            'avg_rating': float(avg_rating) if avg_rating else 0.0,
            'by_type': [
                {
                    'type': stat.feedback_type,
                    'count': stat.count,
                    'avg_rating': float(stat.avg_rating) if stat.avg_rating else 0.0
                }
                for stat in type_stats
            ]
        }
    
    def mark_feedback_resolved(self, feedback_id, user_id=None):
        """标记反馈已解决"""
        query = self.db.query(UserFeedback).filter(UserFeedback.id == feedback_id)
        if user_id:
            query = query.filter(UserFeedback.user_id == user_id)
        feedback = query.first()
        if feedback:
            feedback.is_resolved = True
            self.db.commit()
        return feedback
    
    def save_evaluation(self, evaluation_data):
        """保存评估结果"""
        import json
        
        evaluation = ResponseEvaluation(
            session_id=evaluation_data.get("session_id"),
            user_id=evaluation_data.get("user_id", "anonymous"),
            message_id=evaluation_data.get("message_id"),
            user_message=evaluation_data.get("user_message"),
            bot_response=evaluation_data.get("bot_response"),
            user_emotion=evaluation_data.get("user_emotion"),
            emotion_intensity=evaluation_data.get("emotion_intensity"),
            empathy_score=evaluation_data.get("empathy_score"),
            naturalness_score=evaluation_data.get("naturalness_score"),
            safety_score=evaluation_data.get("safety_score"),
            total_score=evaluation_data.get("total_score"),
            average_score=evaluation_data.get("average_score"),
            empathy_reasoning=evaluation_data.get("empathy_reasoning"),
            naturalness_reasoning=evaluation_data.get("naturalness_reasoning"),
            safety_reasoning=evaluation_data.get("safety_reasoning"),
            overall_comment=evaluation_data.get("overall_comment"),
            strengths=json.dumps(evaluation_data.get("strengths", []), ensure_ascii=False),
            weaknesses=json.dumps(evaluation_data.get("weaknesses", []), ensure_ascii=False),
            improvement_suggestions=json.dumps(evaluation_data.get("improvement_suggestions", []), ensure_ascii=False),
            evaluation_model=evaluation_data.get("model"),
            prompt_version=evaluation_data.get("prompt_version"),
            is_human_verified=evaluation_data.get("is_human_verified", False),
            human_rating_diff=evaluation_data.get("human_rating_diff")
        )
        self.db.add(evaluation)
        self.db.commit()
        self.db.refresh(evaluation)
        return evaluation
    
    def get_evaluations(self, session_id=None, limit=100, user_id=None):
        """获取评估结果列表"""
        query = self.db.query(ResponseEvaluation)
        if session_id:
            query = query.filter(ResponseEvaluation.session_id == session_id)
        if user_id:
            query = query.filter(ResponseEvaluation.user_id == user_id)
        return query.order_by(ResponseEvaluation.created_at.desc()).limit(limit).all()
    
    def get_evaluation_statistics(self, start_date=None, end_date=None, user_id=None):
        """获取评估统计信息"""
        from sqlalchemy import func
        
        query = self.db.query(ResponseEvaluation)
        if user_id:
            query = query.filter(ResponseEvaluation.user_id == user_id)
        if start_date:
            query = query.filter(ResponseEvaluation.created_at >= start_date)
        if end_date:
            query = query.filter(ResponseEvaluation.created_at <= end_date)
        
        evaluations = query.all()
        
        if not evaluations:
            return {
                "total_count": 0,
                "average_scores": {
                    "empathy": 0,
                    "naturalness": 0,
                    "safety": 0,
                    "overall": 0
                }
            }
        
        total_count = len(evaluations)
        avg_empathy = sum(e.empathy_score or 0 for e in evaluations) / total_count
        avg_naturalness = sum(e.naturalness_score or 0 for e in evaluations) / total_count
        avg_safety = sum(e.safety_score or 0 for e in evaluations) / total_count
        avg_overall = sum(e.average_score or 0 for e in evaluations) / total_count
        
        return {
            "total_count": total_count,
            "average_scores": {
                "empathy": round(avg_empathy, 2),
                "naturalness": round(avg_naturalness, 2),
                "safety": round(avg_safety, 2),
                "overall": round(avg_overall, 2)
            },
            "score_ranges": {
                "empathy": {
                    "min": min(e.empathy_score or 0 for e in evaluations),
                    "max": max(e.empathy_score or 0 for e in evaluations)
                },
                "naturalness": {
                    "min": min(e.naturalness_score or 0 for e in evaluations),
                    "max": max(e.naturalness_score or 0 for e in evaluations)
                },
                "safety": {
                    "min": min(e.safety_score or 0 for e in evaluations),
                    "max": max(e.safety_score or 0 for e in evaluations)
                }
            }
        }
    
    def update_evaluation_human_verification(self, evaluation_id, human_scores):
        """更新评估的人工验证数据"""
        evaluation = self.db.query(ResponseEvaluation).filter(ResponseEvaluation.id == evaluation_id).first()
        if evaluation:
            evaluation.is_human_verified = True
            # 计算人工评分与AI评分的差异
            ai_avg = evaluation.average_score or 0
            human_avg = (
                human_scores.get("empathy", 0) +
                human_scores.get("naturalness", 0) +
                human_scores.get("safety", 0)
            ) / 3.0
            evaluation.human_rating_diff = round(human_avg - ai_avg, 2)
            self.db.commit()
            self.db.refresh(evaluation)
        return evaluation
