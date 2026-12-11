import os
from pathlib import Path
from dotenv import load_dotenv

# 加载.env配置文件
env_path = Path(__file__).parent / 'config.env'
load_dotenv(env_path)

# 获取项目根目录
PROJECT_ROOT = os.getenv('PROJECT_ROOT', str(Path(__file__).parent))

class Config:
    ENVIRONMENT = os.getenv("ENVIRONMENT", "development").strip().lower()
    # LLM API配置 - 支持通义千问(Qwen)、OpenAI等兼容接口
    # 统一使用 LLM_API_KEY，兼容旧的环境变量名
    LLM_API_KEY = (
        os.getenv("LLM_API_KEY")
        or os.getenv("DEEPSEEK_API_KEY")
        or os.getenv("DASHSCOPE_API_KEY")
        or os.getenv("OPENAI_API_KEY")
    )
    # 默认使用智谱 OpenAI 兼容接口；可通过 LLM_BASE_URL 覆盖
    LLM_BASE_URL = (
        os.getenv("LLM_BASE_URL")
        or os.getenv("DEEPSEEK_BASE_URL")
        or os.getenv("API_BASE_URL", "https://open.bigmodel.cn/api/paas/v4/")
    )
    
    # 为了兼容性，保留旧的属性名（指向统一的配置）
    OPENAI_API_KEY = LLM_API_KEY
    API_BASE_URL = LLM_BASE_URL
    DASHSCOPE_API_KEY = LLM_API_KEY
    
    # LangChain配置
    LANGCHAIN_TRACING_V2 = os.getenv("LANGCHAIN_TRACING_V2", "false").lower() == "true"
    LANGCHAIN_API_KEY = os.getenv("LANGCHAIN_API_KEY")
    # 禁用LangSmith以避免403错误
    LANGCHAIN_ENDPOINT = os.getenv("LANGCHAIN_ENDPOINT", "")
    
    # 数据库配置
    DATABASE_URL = os.getenv("DATABASE_URL")
    MYSQL_HOST = os.getenv("MYSQL_HOST", "localhost")
    MYSQL_PORT = int(os.getenv("MYSQL_PORT", "3306"))
    MYSQL_USER = os.getenv("MYSQL_USER", "root")
    MYSQL_PASSWORD = os.getenv("MYSQL_PASSWORD")
    MYSQL_DATABASE = os.getenv("MYSQL_DATABASE", "emotional_chat")
    
    # 向量数据库配置（使用项目根目录的绝对路径）
    CHROMA_PERSIST_DIRECTORY = os.getenv("CHROMA_PERSIST_DIRECTORY", 
                                        os.path.join(PROJECT_ROOT, "chroma_db"))

    # 向量嵌入配置（与对话模型解耦，默认使用项目内本地模型）
    EMBEDDING_PROVIDER = os.getenv("EMBEDDING_PROVIDER", "local").strip().lower()
    EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "BAAI/bge-small-zh-v1.5").strip()
    EMBEDDING_DEVICE = os.getenv("EMBEDDING_DEVICE", "cpu").strip()
    EMBEDDING_CACHE_DIR = os.getenv(
        "EMBEDDING_CACHE_DIR",
        os.path.join(PROJECT_ROOT, "data", "models"),
    ).strip()
    EMBEDDING_LOCAL_FILES_ONLY = os.getenv(
        "EMBEDDING_LOCAL_FILES_ONLY", "1"
    ).strip().lower() in ("1", "true", "yes", "on")
    EMBEDDING_QUERY_INSTRUCTION = os.getenv(
        "EMBEDDING_QUERY_INSTRUCTION",
        "为这个句子生成表示以用于检索相关文章：",
    )
    # 仅当 EMBEDDING_PROVIDER=openai 时使用，避免误复用聊天模型密钥。
    EMBEDDING_API_KEY = os.getenv("EMBEDDING_API_KEY")
    EMBEDDING_BASE_URL = os.getenv("EMBEDDING_BASE_URL", "")

    # 可选的本地重排模型。默认关闭，避免首次请求隐式下载大型模型。
    ENABLE_RERANKER = os.getenv("ENABLE_RERANKER", "0").lower() in (
        "1",
        "true",
        "yes",
        "on",
    )
    RERANKER_MODEL = os.getenv("RERANKER_MODEL", "BAAI/bge-reranker-base")
    RERANKER_LOCAL_FILES_ONLY = os.getenv(
        "RERANKER_LOCAL_FILES_ONLY", "1"
    ).lower() in ("1", "true", "yes", "on")
    RAG_COARSE_K = int(os.getenv("RAG_COARSE_K", "20"))
    RAG_KEYWORD_SCAN_LIMIT = int(os.getenv("RAG_KEYWORD_SCAN_LIMIT", "1000"))
    RAG_VECTOR_WEIGHT = float(os.getenv("RAG_VECTOR_WEIGHT", "0.65"))
    RAG_KEYWORD_WEIGHT = float(os.getenv("RAG_KEYWORD_WEIGHT", "0.35"))
    RAG_CACHE_TTL_SECONDS = int(os.getenv("RAG_CACHE_TTL_SECONDS", "300"))
    RAG_CACHE_MAX_ENTRIES = int(os.getenv("RAG_CACHE_MAX_ENTRIES", "256"))
    RAG_CONTEXT_DISTILL_ENABLED = os.getenv(
        "RAG_CONTEXT_DISTILL_ENABLED", "1"
    ).lower() in ("1", "true", "yes", "on")
    RAG_CONTEXT_MAX_CHARS = int(os.getenv("RAG_CONTEXT_MAX_CHARS", "3200"))
    RAG_POSTCHECK_ENABLED = os.getenv(
        "RAG_POSTCHECK_ENABLED", "1"
    ).lower() in ("1", "true", "yes", "on")
    RAG_REQUIRE_APPROVED = os.getenv(
        "RAG_REQUIRE_APPROVED", "1"
    ).lower() in ("1", "true", "yes", "on")
    RAG_MAX_UPLOAD_MB = int(os.getenv("RAG_MAX_UPLOAD_MB", "20"))
    RAG_OCR_ENABLED = os.getenv("RAG_OCR_ENABLED", "1").lower() in (
        "1",
        "true",
        "yes",
        "on",
    )
    RAG_OCR_DPI = int(os.getenv("RAG_OCR_DPI", "180"))
    RAG_OCR_MIN_PAGE_CHARS = int(os.getenv("RAG_OCR_MIN_PAGE_CHARS", "40"))
    RAG_OCR_MIN_TOTAL_CHARS = int(os.getenv("RAG_OCR_MIN_TOTAL_CHARS", "120"))
    RAG_IMPORT_DIR = os.getenv("RAG_IMPORT_DIR", "./data/rag_imports")
    RAG_IMPORT_TTL_HOURS = int(os.getenv("RAG_IMPORT_TTL_HOURS", "24"))
    RAG_MIN_CHUNK_MEANINGFUL_CHARS = int(
        os.getenv("RAG_MIN_CHUNK_MEANINGFUL_CHARS", "12")
    )
    NEWS_CACHE_TTL_SECONDS = int(os.getenv("NEWS_CACHE_TTL_SECONDS", "300"))
    NEWS_PROVIDER = os.getenv("NEWS_PROVIDER", "").strip().lower()
    NEWS_API_URL = os.getenv("NEWS_API_URL", "").strip()
    STREAM_USE_CHAT_SERVICE = os.getenv(
        "STREAM_USE_CHAT_SERVICE", "1"
    ).lower() in ("1", "true", "yes", "on")
    AUTO_RUN_MIGRATIONS = os.getenv(
        "AUTO_RUN_MIGRATIONS", "0"
    ).lower() in ("1", "true", "yes", "on")
    ATTACHMENT_RETENTION_DAYS = int(os.getenv("ATTACHMENT_RETENTION_DAYS", "7"))
    PRIVACY_EXPORT_VERSION = "1.0"
    EMOTION_MODEL_PATH = os.getenv("EMOTION_MODEL_PATH", "").strip()
    INTENT_MODEL_PATH = os.getenv("INTENT_MODEL_PATH", "").strip()
    DATA_ENCRYPTION_KEY = os.getenv("DATA_ENCRYPTION_KEY", "").strip()
    PROACTIVE_CARE_SCHEDULER_INTERVAL_SEC = int(
        os.getenv("PROACTIVE_CARE_SCHEDULER_INTERVAL_SEC", "60")
    )
    MEMORY_MAINTENANCE_INTERVAL_SEC = int(
        os.getenv("MEMORY_MAINTENANCE_INTERVAL_SEC", "21600")
    )
    GROWTH_REMINDER_INTERVAL_SEC = int(
        os.getenv("GROWTH_REMINDER_INTERVAL_SEC", "60")
    )
    
    # 模型配置
    DEFAULT_MODEL = os.getenv("DEFAULT_MODEL") or os.getenv("DEEPSEEK_MODEL", "glm-5.1")
    TEMPERATURE = float(os.getenv("TEMPERATURE", "0.7"))
    MAX_TOKENS = int(os.getenv("MAX_TOKENS", "1000"))
    
    # 服务器配置
    HOST = os.getenv("HOST", "0.0.0.0")
    PORT = int(os.getenv("PORT", "8000"))
    DEBUG = os.getenv("DEBUG", "false").lower() == "true"

    # JWT 身份认证
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "").strip()
    JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256").strip()
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES = int(
        os.getenv("JWT_ACCESS_TOKEN_EXPIRE_MINUTES", "15")
    )
    JWT_ISSUER = os.getenv("JWT_ISSUER", "xinyu-emotional-chat")
    JWT_AUDIENCE = os.getenv("JWT_AUDIENCE", "xinyu-web")
    JWT_REFRESH_TOKEN_EXPIRE_DAYS = int(
        os.getenv("JWT_REFRESH_TOKEN_EXPIRE_DAYS", "30")
    )
    WECHAT_MINI_APP_ID = os.getenv("WECHAT_MINI_APP_ID", "").strip()
    WECHAT_MINI_APP_SECRET = os.getenv("WECHAT_MINI_APP_SECRET", "").strip()
    _auth_cookie_secure_env = os.getenv("AUTH_COOKIE_SECURE", "").strip()
    AUTH_COOKIE_SECURE = (
        _auth_cookie_secure_env.lower() in {"1", "true", "yes", "on"}
        if _auth_cookie_secure_env
        else os.getenv("ENVIRONMENT", "development").strip().lower()
        in {"production", "prod"}
    )
    APP_LOCK_UNLOCK_MINUTES = int(
        os.getenv("APP_LOCK_UNLOCK_MINUTES", "15")
    )
    AUTH_EXPOSE_RESET_TOKEN = os.getenv(
        "AUTH_EXPOSE_RESET_TOKEN", "0"
    ).lower() in ("1", "true", "yes")
    AUTH_EXPOSE_VERIFICATION_CODE = os.getenv(
        "AUTH_EXPOSE_VERIFICATION_CODE", "0"
    ).lower() in ("1", "true", "yes")
    ADMIN_RESET_ENCRYPTION_KEY = os.getenv(
        "ADMIN_RESET_ENCRYPTION_KEY", ""
    ).strip()
    MFA_ISSUER = os.getenv("MFA_ISSUER", "心屿").strip()
    LOGIN_RATE_LIMIT_ATTEMPTS = int(os.getenv("LOGIN_RATE_LIMIT_ATTEMPTS", "5"))
    LOGIN_RATE_LIMIT_WINDOW_SEC = int(os.getenv("LOGIN_RATE_LIMIT_WINDOW_SEC", "900"))
    CHAT_RATE_LIMIT_PER_MINUTE = int(
        os.getenv("CHAT_RATE_LIMIT_PER_MINUTE", "20")
    )
    STRUCTURED_LOGS = os.getenv("STRUCTURED_LOGS", "0").lower() in (
        "1",
        "true",
        "yes",
    )
    ERROR_ALERT_WEBHOOK = os.getenv("ERROR_ALERT_WEBHOOK", "").strip()
    MODEL_INPUT_COST_PER_1K = float(os.getenv("MODEL_INPUT_COST_PER_1K", "0"))
    MODEL_OUTPUT_COST_PER_1K = float(os.getenv("MODEL_OUTPUT_COST_PER_1K", "0"))
    SMTP_HOST = os.getenv("SMTP_HOST", "").strip()
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USERNAME = os.getenv("SMTP_USERNAME", "").strip()
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM = os.getenv("SMTP_FROM", "").strip()
    SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "1").lower() in ("1", "true", "yes")
    SMS_DELIVERY_WEBHOOK = os.getenv("SMS_DELIVERY_WEBHOOK", "").strip()
    WEB_PUSH_VAPID_PUBLIC_KEY = os.getenv(
        "WEB_PUSH_VAPID_PUBLIC_KEY", ""
    ).strip()
    WEB_PUSH_VAPID_PRIVATE_KEY = os.getenv(
        "WEB_PUSH_VAPID_PRIVATE_KEY", ""
    ).strip()
    WEB_PUSH_SUBJECT = os.getenv(
        "WEB_PUSH_SUBJECT", "mailto:admin@example.com"
    ).strip()
    CRISIS_HANDOFF_WEBHOOK = os.getenv("CRISIS_HANDOFF_WEBHOOK", "").strip()
    MANAGE_FRONTEND_URL = os.getenv(
        "MANAGE_FRONTEND_URL", "http://localhost:3001"
    ).strip().rstrip("/")
    GITHUB_CLIENT_ID = os.getenv("GITHUB_CLIENT_ID", "").strip()
    GITHUB_CLIENT_SECRET = os.getenv("GITHUB_CLIENT_SECRET", "").strip()
    GITHUB_REDIRECT_URI = os.getenv(
        "GITHUB_REDIRECT_URI",
        "http://localhost:8000/auth/sso/github/callback",
    ).strip()

    # Hermes 风格工作区自动化（参考 Nous Hermes Agent 工具与 MCP 文档）
    HERMES_TOOLS_ENABLED = os.getenv("HERMES_TOOLS_ENABLED", "0").lower() in ("1", "true", "yes")
    HERMES_WORKSPACE_ROOT = os.getenv("HERMES_WORKSPACE_ROOT", "").strip()
    HERMES_WEB_FETCH_ENABLED = os.getenv("HERMES_WEB_FETCH_ENABLED", "0").lower() in ("1", "true", "yes")
    HERMES_WEB_ALLOWLIST = os.getenv("HERMES_WEB_ALLOWLIST", "").strip()
    HERMES_WEB_MAX_BYTES = int(os.getenv("HERMES_WEB_MAX_BYTES", "524288"))
    HERMES_SHELL_ENABLED = os.getenv("HERMES_SHELL_ENABLED", "0").lower() in ("1", "true", "yes")
    HERMES_SHELL_TIMEOUT_SEC = int(os.getenv("HERMES_SHELL_TIMEOUT_SEC", "60"))
    HERMES_SHELL_ALLOWED_COMMANDS = os.getenv(
        "HERMES_SHELL_ALLOWED_COMMANDS", ""
    ).strip()

    # 天气插件
    WEATHER_PROVIDER = os.getenv("WEATHER_PROVIDER", "hefeng").strip().lower()
    WEATHER_DEFAULT_LOCATION = os.getenv("WEATHER_DEFAULT_LOCATION", "").strip()
    HEFENG_WEATHER_API_KEY = (
        os.getenv("HEFENG_WEATHER_API_KEY")
        or os.getenv("QWEATHER_API_KEY")
        or os.getenv("WEATHER_API_KEY")
    )
    HEFENG_API_HOST = (
        os.getenv("HEFENG_API_HOST")
        or os.getenv("QWEATHER_API_HOST")
        or ""
    ).strip()
    HEFENG_API_VERSION = os.getenv("HEFENG_API_VERSION", "v1").strip().lower()
