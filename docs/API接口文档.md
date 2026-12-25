# 📡 API接口完整文档

本文档提供了心屿情感陪伴机器人的完整API接口说明。

> **提示**: 交互式API文档可通过访问 `http://localhost:8000/docs` 查看（Swagger UI）

## 目录

- [系统信息接口](#系统信息接口)
- [聊天接口](#聊天接口)
- [新闻资讯](#新闻资讯)
- [增强版聊天](#增强版聊天)
- [流式聊天](#流式聊天)
- [会话管理](#会话管理)
- [用户情感分析](#用户情感分析)
- [RAG知识库](#rag知识库)
- [Agent智能核心](#agent智能核心)
- [意图识别](#意图识别)
- [记忆管理](#记忆管理)
- [反馈系统](#反馈系统)
- [评估系统](#评估系统)
- [个性化配置](#个性化配置)
- [性能监控](#性能监控)
- [A/B测试](#ab测试)

---

## 系统信息接口

### 1. 根路径和系统信息

获取系统基本信息和功能列表。

```http
GET /
```

**响应示例:**
```json
{
  "name": "心屿情感陪伴机器人",
  "version": "3.0.0",
  "status": "running",
  "features": [
    "情感分析",
    "记忆系统",
    "上下文管理",
    "向量数据库",
    "LangChain集成",
    "自动评估",
    "RAG知识库",
    "Agent智能核心"
  ],
  "architecture": "分层服务架构 + Agent核心",
  "agent_enabled": true
}
```

### 2. 健康检查

检查系统健康状态和各个组件的连接状态。

```http
GET /health
```

**响应示例:**
```json
{
  "status": "healthy",
  "timestamp": "2025-10-16T10:00:00.000000",
  "version": "3.0.0",
  "database": {
    "backend": "mysql",
    "fallback_active": false,
    "fallback_reason": null,
    "connected": true
  },
  "vector_db": "ready",
  "memory_system": "enabled"
}
```

### 3. 系统架构信息

获取详细的系统架构信息。

```http
GET /system/info
```

**响应示例:**
```json
{
  "architecture": {
    "pattern": "分层服务架构 + Agent核心",
    "layers": ["路由层", "服务层", "核心层", "数据层"],
    "services": ["ChatService", "MemoryService", "ContextService", "AgentService"],
    "routers": ["chat", "memory", "feedback", "evaluation", "agent"]
  },
  "memory_system": {
    "enabled": true,
    "components": ["记忆提取器", "记忆管理器", "上下文组装器"],
    "storage": ["向量数据库 (ChromaDB)", "关系数据库 (MySQL)"]
  },
  "agent_system": {
    "enabled": true,
    "components": [
      "Agent Core - 核心控制器",
      "Memory Hub - 记忆中枢",
      "Planner - 任务规划器",
      "Tool Caller - 工具调用器",
      "Reflector - 反思优化器"
    ]
  }
}
```

---

## 聊天接口

### 认证

除 `/auth/login`、`/auth/register`、`/auth/wechat-login`、`/auth/refresh`、
`/auth/password-reset/*`、`/health`、`/` 和文档端点外，所有 API
都需要请求头：

```http
Authorization: Bearer <access_token>
```

注册：

```http
POST /auth/register
Content-Type: application/json

{"username": "user123", "password": "at-least-8-characters", "client_type": "web"}
```

登录：

```http
POST /auth/login
Content-Type: application/json

{"username": "user123", "password": "at-least-8-characters", "client_type": "web"}
```

两个接口返回 `access_token`、`access_token_expires_at`、`token_type` 和用户信息。Web 客户端
通过
`Set-Cookie` 下发 HttpOnly、SameSite 刷新令牌。当前登录用户可通过
`GET /auth/me` 获取。Access Token 默认有效期为 15 分钟；`POST /auth/refresh`
默认读取 HttpOnly Cookie。

微信小程序登录、注册和刷新请求使用 `"client_type": "mini"`。响应会在
`refresh_token` 字段返回一次性轮换令牌，小程序必须保存在本地并只在刷新时使用；
刷新成功后旧令牌立即失效，响应返回新的 `refresh_token`。Web 请求不应使用
`mini` 客户端类型。

聊天、会话、记忆、个性化、情绪、反馈和评估接口会校验当前 JWT 用户与请求
中的 `user_id`/`session_id` 是否一致；跨用户访问返回 403 或 404。

### 4. 普通聊天接口

基础的聊天接口，支持情感分析和上下文理解。

```http
POST /chat
Content-Type: application/json

{
  "message": "你好，我今天心情很好！",
  "user_id": "test_user",
  "session_id": "optional-session-id"
}
```

**请求参数:**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| message | string | 是 | 用户消息内容 |
| user_id | string | 否 | 用户ID，用于记忆管理 |
| session_id | string | 否 | 会话ID，不提供则自动创建 |
| latitude | float | 否 | 浏览器定位纬度，必须与 longitude 同时提供 |
| longitude | float | 否 | 浏览器定位经度，必须与 latitude 同时提供 |

`latitude` 和 `longitude` 只用于当前请求的天气城市识别与实时天气查询，
不会写入消息、会话、记忆、调用日志或插件历史。生产环境浏览器定位要求 HTTPS。

助手消息会持久化非敏感回答元数据，包括 RAG 来源、检索活动、意图、记忆数量、
模型策略和情绪元数据。`/chat/sessions/{session_id}/history` 会同时返回
`metadata` 与展开后的 `sources`、`activity`、`used_rag`、`model_strategy` 字段，
因此刷新页面后引用与证据不会丢失。旧历史消息没有该字段时按空值兼容。

**响应示例:**
```json
{
  "response": "你好，听到你今天心情很好，真是太棒了！😊",
  "session_id": "0ccdde5c-8592-4e23-893a-8e1a8d8bbaf7",
  "emotion": "happy",
  "emotion_intensity": 8.5,
  "suggestions": [
    "很高兴看到你这么开心！",
    "有什么特别的事情想要分享吗？"
  ],
  "timestamp": "2025-10-10T16:57:50.584646"
}
```

**响应字段说明:**

| 字段 | 类型 | 说明 |
|------|------|------|
| response | string | AI回复内容 |
| session_id | string | 会话ID |
| emotion | string | 识别的情感类型 |
| emotion_intensity | float | 情感强度（0-10） |
| suggestions | array | 建议回复列表 |
| timestamp | string | 响应时间戳 |

### 4.1 简单聊天接口（无记忆系统）

不使用记忆系统的简单聊天接口，用于对比测试。

```http
POST /chat/simple
Content-Type: application/json

{
  "message": "你好",
  "user_id": "test_user"
}
```

### 4.2 带附件的聊天接口

支持文件上传和URL内容的聊天接口。

```http
POST /chat/with-attachments
Content-Type: multipart/form-data

message: "请帮我分析这个文档"
user_id: "test_user"
session_id: "optional-session-id"
files: [文件1, 文件2...]
url_contents: "[{\"url\": \"https://example.com\", \"title\": \"标题\", \"content\": \"内容\"}]"
```

**支持的文件类型:**
- 图片: `.jpg`, `.jpeg`, `.png`, `.gif`
- 文档: `.pdf`, `.txt`, `.md`, `.csv`, `.docx`

**文件限制:**
- 单文件最大 10 MB，单次最多 5 个文件，总大小不超过 20 MB
- PDF/DOCX 会校验基础文件签名；解析和 OCR 在受限线程池中执行
- 附件只能通过 `GET /privacy/attachments/{file_id}` 下载，服务端会校验所有者

### 4.3 URL解析接口

解析URL内容并提取文本。

```http
POST /chat/parse-url
Content-Type: application/json

{
  "url": "https://example.com/article"
}
```

**响应示例:**
```json
{
  "url": "https://example.com/article",
  "title": "文章标题",
  "content": "文章内容...",
  "status": "success"
}
```

---

## 新闻资讯

新闻接口需要登录认证。外部新闻内容属于不可信资料，客户端必须使用
`rel="noopener noreferrer"` 打开原文，不得执行新闻正文中的指令。

### 获取最新新闻

```http
GET /news?category=technology&limit=8&refresh=false
Authorization: Bearer <access_token>
```

参数：

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `category` | string | 否 | `general`、`technology`、`health`、`entertainment`、`science` |
| `limit` | integer | 否 | 1-10，默认 6 |
| `refresh` | boolean | 否 | 为 true 时跳过当前缓存并尝试实时刷新 |

响应示例：

```json
{
  "category": "technology",
  "category_label": "科技",
  "count": 1,
  "articles": [
    {
      "title": "示例科技新闻",
      "description": "新闻摘要",
      "url": "https://example.com/news/1",
      "published_at": "2026-12-01T08:00:00Z",
      "source": "示例来源"
    }
  ],
  "source": "公开新闻源",
  "fetched_at": "2026-12-01T08:01:00+00:00",
  "cached": false,
  "stale": false,
  "warning": ""
}
```

实时来源失败但存在最近缓存时，接口返回：

```json
{
  "cached": true,
  "stale": true,
  "warning": "实时新闻暂时不可用，当前显示最近一次缓存。"
}
```

当前新闻来源优先级：

1. 聚合数据：`NEWS_PROVIDER=juhe`、`NEWS_API_URL=https://v.juhe.cn/toutiao/index`
2. `GNEWS_API_KEY`
3. `NEWS_API_KEY` 或 `NEWS_API_TOKEN`
4. Google News、新浪娱乐、IT之家、TechCrunch 等公开 RSS

缓存时间由 `NEWS_CACHE_TTL_SECONDS` 控制。新闻功能可被运行时开关
`news_enabled` 关闭，关闭后接口返回 503。

### 获取新闻分类

```http
GET /news/categories
Authorization: Bearer <access_token>
```

---

## Agent智能核心

### 5. Agent聊天接口（智能模式）

使用Agent智能核心的增强聊天接口，支持任务规划、工具调用和主动服务。

```http
POST /agent/chat
Content-Type: application/json

{
  "user_id": "user_123",
  "message": "我最近睡不好，怎么办？",
  "conversation_id": "optional-conversation-id"
}
```

**请求参数:**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| user_id | string | 是 | 用户ID |
| message | string | 是 | 用户消息 |
| conversation_id | string | 否 | 会话ID |

**响应示例:**
```json
{
  "code": 200,
  "message": "success",
  "data": {
    "success": true,
    "response": "我理解你的困扰。睡眠问题确实很影响生活质量。我为你准备了几个科学有效的改善方法...",
    "emotion": "焦虑",
    "emotion_intensity": 7.5,
    "actions": [
      {
        "type": "tool_call",
        "tool": "recommend_meditation",
        "success": true,
        "result": "已推荐3个助眠冥想音频"
      },
      {
        "type": "rag_retrieval",
        "success": true,
        "result": "检索到5条相关睡眠改善知识"
      }
    ],
    "followup_scheduled": true,
    "response_time": 1.2
  }
}
```

**响应字段说明:**

| 字段 | 类型 | 说明 |
|------|------|------|
| success | boolean | 请求是否成功 |
| response | string | AI回复内容 |
| emotion | string | 识别的情感类型 |
| emotion_intensity | float | 情感强度 |
| actions | array | Agent执行的动作列表 |
| followup_scheduled | boolean | 是否安排了后续回访 |
| response_time | float | 响应时间（秒） |

### 5.1 获取Agent状态

获取Agent各模块的运行状态和统计信息。

```http
GET /agent/status
```

**响应示例:**
```json
{
  "code": 200,
  "message": "success",
  "data": {
    "status": "running",
    "components": {
      "agent_core": "active",
      "memory_hub": "active",
      "planner": "active",
      "tool_caller": "active",
      "reflector": "active"
    },
    "statistics": {
      "total_conversations": 150,
      "total_tool_calls": 320,
      "average_response_time": 1.2
    }
  }
}
```

### 5.2 获取Agent可用工具列表

获取Agent系统可用的所有工具列表。

```http
GET /agent/tools
```

**响应示例:**
```json
{
  "code": 200,
  "message": "success",
  "data": {
    "tools": [
      {
        "name": "search_memory",
        "description": "检索用户历史记忆",
        "category": "memory",
        "parameters": {
          "query": "string",
          "top_k": "int"
        }
      },
      {
        "name": "recommend_meditation",
        "description": "推荐冥想音频",
        "category": "resource",
        "parameters": {
          "emotion": "string",
          "duration": "int"
        }
      },
      {
        "name": "set_reminder",
        "description": "设置提醒",
        "category": "scheduler",
        "parameters": {
          "message": "string",
          "time": "datetime"
        }
      }
    ]
  }
}
```

### 5.3 获取用户执行历史

查看用户与Agent的交互记录。

```http
GET /agent/history/{user_id}?limit=10
```

**查询参数:**

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| limit | int | 10 | 返回记录数限制 |

### 5.4 获取用户记忆摘要

查看用户画像、工作记忆、行为日志等。

```http
GET /agent/memory/{user_id}
```

### 5.5 规划回访任务

为用户创建回访计划。

```http
POST /agent/followup
Content-Type: application/json

{
  "user_id": "user_123"
}
```

### 5.6 Agent健康检查

检查Agent服务是否正常运行。

```http
GET /agent/health
```

---

## 会话管理

### 7. 获取会话历史

获取指定会话的对话历史记录。

```http
GET /chat/sessions/{session_id}/history?limit=20
```

**路径参数:**

| 参数 | 类型 | 说明 |
|------|------|------|
| session_id | string | 会话ID |

**查询参数:**

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| limit | int | 20 | 返回的消息数量限制 |

**响应示例:**
```json
{
  "session_id": "0ccdde5c-8592-4e23-893a-8e1a8d8bbaf7",
  "messages": [
    {
      "role": "user",
      "content": "你好，我今天心情很好！",
      "emotion": "happy",
      "emotion_intensity": 8,
      "timestamp": "2025-10-10T16:57:50.000000"
    },
    {
      "role": "assistant",
      "content": "你好，听到你今天心情很好，真是太棒了！😊",
      "emotion": "empathetic",
      "timestamp": "2025-10-10T16:57:52.000000"
    }
  ],
  "total": 10,
  "has_more": false
}
```

### 8. 获取会话摘要

获取会话的统计摘要信息。

```http
GET /chat/sessions/{session_id}/summary
```

**响应示例:**
```json
{
  "session_id": "0ccdde5c-8592-4e23-893a-8e1a8d8bbaf7",
  "message_count": 10,
  "emotion_distribution": {
    "happy": 5,
    "neutral": 3,
    "anxious": 2
  },
  "average_intensity": 6.5,
  "created_at": "2025-10-10T16:57:50.000000",
  "updated_at": "2025-10-10T17:05:20.000000"
}
```

### 8.1 获取用户所有会话

获取指定用户的所有会话列表。

```http
GET /chat/users/{user_id}/sessions?limit=50
```

**查询参数:**

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| limit | int | 50 | 返回的会话数量限制 |

### 8.2 搜索用户会话

根据关键词搜索用户的会话。

```http
GET /chat/users/{user_id}/sessions/search?keyword=关键词&limit=50
```

**查询参数:**

| 参数 | 类型 | 说明 |
|------|------|------|
| keyword | string | 搜索关键词 |
| limit | int | 返回数量限制 |

小程序管理页使用服务端分页与搜索：

```http
GET /memory/users/{user_id}/memories/page?memory_type=preference&query=散步&limit=20&offset=0
```

响应包含 `memories`、`total`、`type_counts`、`has_more` 和 `next_offset`。
`type_counts` 按当前关键词统计主题数量，分页和搜索都只覆盖当前登录用户。

### 8.3 重命名会话

双击历史会话标题时，前端调用此接口更新会话名称。服务端要求
`session_id` 与 `user_id` 同时匹配，禁止修改其他用户的会话。

```http
PATCH /chat/sessions/{session_id}
Content-Type: application/json

{
  "user_id": "user_123",
  "title": "睡眠与焦虑复盘"
}
```

标题会去除首尾空白，长度限制为 1-80 个字符。

**响应示例:**

```json
{
  "message": "会话标题更新成功",
  "session_id": "0ccdde5c-8592-4e23-893a-8e1a8d8bbaf7",
  "title": "睡眠与焦虑复盘",
  "updated_at": "2026-11-19T09:30:00Z"
}
```

### 8.4 纠正用户消息情绪

用户确认模型识别有误时，可纠正一条已持久化的本人用户消息。接口同时更新
`chat_messages.emotion/emotion_intensity` 和同一 `message_id` 的兼容
`emotion_analysis` 记录，并刷新会话更新时间。

```http
PATCH /chat/sessions/{session_id}/messages/{message_id}/emotion
Content-Type: application/json

{
  "emotion": "calm",
  "intensity": 3
}
```

`emotion` 仅接受 `happy`、`sad`、`angry`、`anxious`、`excited`、`confused`、
`frustrated`、`lonely`、`grateful`、`neutral`、`calm`。`intensity` 可省略，
否则限制在 0-10。服务端同时校验会话和消息均属于当前登录用户，不能修改助手消息
或其他用户数据。

**响应示例:**

```json
{
  "notice": "情绪标签已更新。",
  "updated_analysis_rows": 1,
  "message": {
    "id": 42,
    "role": "user",
    "content": "今天只是有点累",
    "emotion": "calm",
    "emotion_intensity": 3,
    "timestamp": "2026-11-23T12:30:00Z"
  }
}
```

### 8.5 删除会话

删除指定的会话。

```http
DELETE /chat/sessions/{session_id}
```

### 8.6 批量删除会话

批量删除多个会话。

```http
POST /chat/sessions/batch-delete
Content-Type: application/json

["session_id_1", "session_id_2", "session_id_3"]
```

---

## 用户情感分析

### 9. 情感分析接口

分析文本的情感。

```http
POST /api/emotion/analyze
Content-Type: application/json

{
  "text": "今天好累啊，工作压力太大了",
  "user_id": "user_123"
}
```

**响应示例:**
```json
{
  "emotion": "anxious",
  "confidence": 0.85,
  "intensity": 7.5,
  "polarity": -1,
  "emotion_scores": {
    "anxious": 0.85,
    "sad": 0.10,
    "neutral": 0.05
  },
  "keywords": ["累", "压力"],
  "suggestions": ["我理解你的压力...", "可以尝试放松..."],
  "method": "keywords"
}
```

### 9.1 快速情感分析

简化的快速分析接口。

```http
POST /api/emotion/quick_analyze?text=今天好开心
```

### 9.2 获取用户情感趋势

获取用户的情感变化趋势。

```http
GET /api/emotion/trend/{user_id}?window=10
```

**查询参数:**

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| window | int | 10 | 分析窗口大小（最近N条消息） |

**响应示例:**
```json
{
  "trend": "improving",
  "average_intensity": 6.5,
  "dominant_emotion": "happy",
  "emotion_distribution": {
    "happy": 0.4,
    "neutral": 0.3,
    "anxious": 0.3
  },
  "warning": null,
  "sample_size": 10
}
```

### 9.3 生成用户情绪报告

生成完整的用户情绪报告。

```http
GET /api/emotion/report/{user_id}?days=7&include_visualization=true
```

**查询参数:**

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| days | int | 7 | 分析天数（1-90） |
| include_visualization | bool | true | 是否包含可视化数据 |

### 9.4 获取用户情绪画像

获取多维度情绪画像。

```http
GET /api/emotion/profile/{user_id}?days=30
```

**响应示例:**
```json
{
  "user_id": "user_123",
  "analysis_period_days": 30,
  "sample_size": 45,
  "dimensions": {
    "stability": {"score": 0.65, "level": "中"},
    "complexity": {"score": 0.60, "unique_emotions": 6},
    "positivity": {"score": 0.35, "level": "中"},
    "stress": {"score": 0.45, "level": "高"},
    "social_connectedness": {"score": 0.55, "level": "中"},
    "resilience": {"score": 0.70, "level": "高"}
  },
  "overall_wellbeing_score": 0.58
}
```

### 9.5 获取用户情感趋势（聊天接口）

通过聊天接口获取用户情感趋势。

```http
GET /chat/users/{user_id}/emotion-trends
```

---

## RAG知识库

### 10. 获取知识库状态

获取知识库的状态信息。

```http
GET /api/rag/status
```

**响应示例:**
```json
{
  "success": true,
  "data": {
    "status": "就绪",
    "document_count": 30,
    "chunk_count": 30,
    "vector_backend": "chromadb",
    "collection_name": "psychology_kb",
    "governance": {
      "total_chunks": 30,
      "by_status": {"approved": 28, "pending_review": 2},
      "by_category": {"self_help": 10, "organization_policy": 3},
      "by_sensitivity": {"public": 20, "internal": 10}
    },
    "retrieval_cache": {
      "entries": 8,
      "hits": 12,
      "misses": 5,
      "hit_rate": 0.7059
    },
    "reranker_requested": false,
    "reranker_active": false
  }
}
```

### 10.1 初始化示例知识库

加载内置的心理健康知识到向量数据库。

```http
POST /api/rag/init/sample
Content-Type: application/json

{
  "overwrite": false
}
```

**请求参数:**

| 参数 | 类型 | 说明 |
|------|------|------|
| overwrite | bool | 是否覆盖现有知识库 |

### 10.2 从知识库结构初始化

从 `knowledge_base` 目录加载分类知识文档。

```http
POST /api/rag/init/knowledge-base
Content-Type: application/json

{
  "overwrite": false
}
```

### 10.3 上传PDF文档

上传PDF并执行正文提取、本地 OCR 和切片预览。此接口不会直接写入向量库。

```http
POST /api/rag/upload/pdf
Content-Type: multipart/form-data

file: [PDF文件]
strategy: auto
chunk_size: 500
chunk_overlap: 50
preprocess_whitespace: true
remove_urls: false
```

上传文件最大为 `RAG_MAX_UPLOAD_MB`（默认 20 MB），且必须具有 PDF 文件头。
扫描页会使用本地 RapidOCR 识别。接口返回 `import_id`、OCR 质量、切片数量和
`can_commit`。只有 OCR 与切片质量都通过且用户显式提交后才写入向量库。
入库内容仍为 `pending_review + internal`，审核发布前不会进入普通用户检索。

### 10.3.1 查询导入预览

```http
GET /api/rag/imports/{import_id}
```

### 10.3.2 重新切片

```http
POST /api/rag/imports/{import_id}/rechunk
Content-Type: application/json

{
  "strategy": "recursive",
  "chunk_size": 500,
  "chunk_overlap": 50,
  "preprocess_whitespace": true,
  "remove_urls": false
}
```

### 10.3.3 核对后提交为待审核

```http
POST /api/rag/imports/{import_id}/commit
Content-Type: application/json

{
  "reviewed": true,
  "category": "uploaded_reference",
  "tags": ["情绪调节", "青山医院"],
  "sensitivity": "internal"
}
```

`reviewed=false` 或 OCR/切片质量未通过时拒绝入库。提交成功只代表进入待审核，
不代表对普通用户发布。

### 10.3.4 取消导入预览

```http
DELETE /api/rag/imports/{import_id}
```

### 10.4 向知识库提问

基于知识库内容生成专业的心理健康建议。

```http
POST /api/rag/ask
Content-Type: application/json

{
  "question": "我最近总是失眠，怎么办？",
  "search_k": 3
}
```

**请求参数:**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| question | string | 是 | 问题内容 |
| search_k | int | 否 | 检索数量，默认3 |

**响应示例:**
```json
{
  "success": true,
  "data": {
    "answer": "针对失眠问题，建议您...",
    "knowledge_count": 3,
    "confidence": 0.81,
    "retrieval": {
      "cache_hit": false,
      "coarse_count": 20,
      "keyword_count": 12,
      "rerank_applied": false,
      "distillation": {"method": "llm", "output_chars": 920}
    },
    "compliance": {"safe": true, "action": "allow", "reasons": []},
    "sources": [
      {
        "citation_id": "rag_8f5d2c1a9b30",
        "content": "睡眠卫生的重要性...",
        "relevance_score": 0.92,
        "confidence": 0.92,
        "vector_score": 0.88,
        "keyword_score": 0.61,
        "category": "self_help",
        "tags": ["睡眠", "正念"],
        "lifecycle_status": "approved",
        "metadata": {
          "source": "心理健康知识库",
          "topic": "睡眠管理"
        }
      }
    ]
  }
}
```

### 10.5 带上下文的问答

结合对话历史和用户情绪生成个性化回答。

```http
POST /api/rag/ask/context
Content-Type: application/json

{
  "question": "有什么具体的方法可以帮助我入睡吗？",
  "conversation_history": [
    {"role": "user", "content": "我最近压力很大"},
    {"role": "assistant", "content": "我理解你现在的压力..."}
  ],
  "user_emotion": "焦虑",
  "search_k": 3
}
```

### 10.6 搜索知识库

只返回相关知识片段，不生成回答。

```http
POST /api/rag/search
Content-Type: application/json

{
  "query": "焦虑应对方法",
  "k": 3
}
```

返回结果包含融合置信度、向量分数、关键词分数、可选精排分数、分类、标签和引用编号。
普通用户只检索已审核的公开知识；管理员可预览内部和未发布内容。

### 10.7 重置知识库

删除所有向量数据（谨慎使用）。

```http
DELETE /api/rag/reset
```

### 10.8 测试RAG功能

运行简单的测试查询。

```http
GET /api/rag/test
```

### 10.9 获取知识治理状态

```http
GET /api/rag/governance/status
```

需要管理员权限，返回生命周期分布、分类、敏感等级、缓存命中和精排状态。

### 10.10 查询知识文档

```http
GET /api/rag/documents?lifecycle_status=pending_review&category=uploaded_reference&limit=200
```

需要管理员权限。支持按生命周期、分类和来源筛选，返回文档引用编号和待审核预览。

### 10.11 审核、分类、标签化与归档

```http
POST /api/rag/documents/review
Content-Type: application/json

{
  "document_ids": ["doc_xxx"],
  "source_ids": [],
  "lifecycle_status": "approved",
  "category": "self_help",
  "tags": ["睡眠", "CBT"],
  "sensitivity": "public",
  "review_notes": "来源与内容审核通过"
}
```

`approved` 和 `rejected` 需要超级管理员；管理员可执行分类、标签、待审核和归档。
状态变更后会自动清理检索缓存。

### 10.12 补齐历史知识治理元数据

```http
POST /api/rag/governance/backfill
```

需要超级管理员权限。为旧知识块补齐生命周期、分类、标签、敏感等级和引用编号。

### 10.13 获取示例问题

获取可以测试的示例问题列表。

```http
GET /api/rag/examples
```

### 10.14 同步并登记全部知识来源

```http
POST /api/rag/governance/sync-sources
```

需要超级管理员权限。根据当前知识块元数据创建或更新 `content_sources`：
内置资料登记为已发布来源，上传 PDF 自动登记为待审核来源。未提供的授权字段
使用“未声明”“未标注”，不会虚构作者或许可证。

### 10.15 清理脏知识块

```http
POST /api/rag/documents/clean-dirty
```

需要超级管理员权限。物理删除空白、纯符号、页码、过短或没有有效正文的知识块，
并清理检索缓存。

---

## 意图识别

### 11. 分析用户意图

分析用户输入的意图。

```http
POST /intent/analyze
Content-Type: application/json

{
  "text": "我最近总是睡不着，该怎么办？",
  "user_id": "user_123"
}
```

**响应示例:**
```json
{
  "code": 200,
  "message": "意图识别成功",
  "data": {
    "success": true,
    "intent": {
      "intent": "advice",
      "confidence": 0.85,
      "source": "model"
    },
    "action_required": false,
    "suggestion": {
      "response_style": "建设性、实用、温和",
      "priority": "medium",
      "actions": ["分析问题", "提供多个选择", "分享相关知识"]
    }
  }
}
```

### 11.1 快速检测意图

快速检测意图（仅返回意图类型）。

```http
POST /intent/detect?text=我该怎么办？
```

### 11.2 构建Prompt

根据用户上下文构建大模型prompt。

```http
POST /intent/build_prompt
Content-Type: application/json

{
  "analysis": {
    "emotion": {"primary": "焦虑"},
    "intent": {
      "intent": "advice",
      "confidence": 0.85,
      "source": "model"
    }
  }
}
```

### 11.3 获取意图类型列表

获取所有支持的意图类型。

```http
GET /intent/types
```

**支持的意图类型:**
- `emotion`: 情感表达
- `advice`: 寻求建议
- `conversation`: 普通对话
- `function`: 功能请求
- `crisis`: 危机干预
- `chat`: 闲聊

### 11.4 获取服务状态

获取意图识别服务状态。

```http
GET /intent/status
```

### 11.5 批量分析意图

批量分析多条文本的意图。

```http
POST /intent/batch
Content-Type: application/json

["文本1", "文本2", "文本3"]
```

---

## 记忆管理

### 12. 获取用户记忆列表

获取用户的记忆列表。

```http
GET /memory/users/{user_id}/memories?memory_type=emotion&limit=50
```

**查询参数:**

| 参数 | 类型 | 说明 |
|------|------|------|
| memory_type | string | 记忆类型（event/relationship/commitment/preference/concern） |
| limit | int | 返回数量限制 |

### 12.1 获取重要记忆

获取用户最重要的记忆。

```http
GET /memory/users/{user_id}/memories/important?limit=5
```

### 12.2 搜索相关记忆

搜索与查询相关的记忆。

```http
GET /memory/users/{user_id}/memories/search?query=工作压力&n_results=3&days_limit=7
```

检索不是单纯使用向量分数，而是“语义相似度 + 中文主题词证据”联合判断。
默认 Embedding 可能给无关中文文本较高相似度，因此没有主题词证据且相似度未达到
高置信阈值的结果不会返回。历史重要性只用于同分排序，不再作为主要召回依据。

前端“当前会话相关记忆”默认使用会话最新一条用户消息作为查询。用户可以点击任意
消息，将其设为当前会话的记忆检索依据；此时查询文本改为被点击消息的内容，并可在
面板中恢复为跟随最新消息。该选择只影响前端发起的记忆检索，不改变聊天请求中注入
长期记忆的规则。

### 12.3 删除记忆

删除指定的记忆。

```http
DELETE /memory/users/{user_id}/memories/{memory_id}
```

### 12.4 获取用户情绪趋势

获取用户情绪趋势。

```http
GET /memory/users/{user_id}/emotion-trend?days=7
```

### 12.5 获取记忆统计信息

获取用户记忆统计信息。

```http
GET /memory/users/{user_id}/statistics
```

### 12.6 获取用户画像

获取用户画像。

```http
GET /memory/users/{user_id}/profile
```

### 12.7 更新用户画像

更新用户画像。

```http
PUT /memory/users/{user_id}/profile
Content-Type: application/json

{
  "key": "value"
}
```

---

## 反馈系统

### 13. 提交用户反馈

提交对AI回复的反馈。

```http
POST /feedback
Content-Type: application/json

{
  "session_id": "session_123",
  "user_id": "user_123",
  "message_id": 456,
  "rating": 5,
  "comment": "回复很温暖，很有帮助",
  "feedback_type": "positive",
  "user_message": "用户消息",
  "bot_response": "AI回复"
}
```

**请求参数:**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| session_id | string | 是 | 会话ID |
| user_id | string | 否 | 用户ID |
| message_id | int | 否 | 消息ID |
| rating | int | 否 | 评分（1-5） |
| comment | string | 否 | 文字反馈 |
| feedback_type | string | 否 | 反馈类型（positive/negative） |
| user_message | string | 否 | 用户消息 |
| bot_response | string | 否 | AI回复 |

快捷反馈可使用 `felt_heard`、`too_long`、`too_preachy`、`not_this` 和
`need_space`。服务端会记录反馈并调整沟通偏好：

- `too_long`：将回复长度偏好设为精简。
- `too_preachy` / `not_this`：降低主动建议频率，避免未经邀请的建议。
- `need_space`：24 小时内暂停主动关怀，并顺延成长提醒。

**响应示例:**
```json
{
  "feedback_id": 789,
  "session_id": "session_123",
  "feedback_type": "positive",
  "rating": 5,
  "created_at": "2025-10-10T16:57:50.000000"
}
```

### 13.1 获取反馈统计信息

获取反馈统计信息。

```http
GET /feedback/statistics
```

### 13.2 获取反馈列表

获取反馈列表。

```http
GET /feedback/list?feedback_type=positive&limit=100
```

**查询参数:**

| 参数 | 类型 | 说明 |
|------|------|------|
| feedback_type | string | 反馈类型过滤 |
| limit | int | 返回数量限制 |

### 13.3 获取会话反馈

获取特定会话的反馈。

```http
GET /feedback/session/{session_id}
```

### 13.4 标记反馈已解决

标记反馈已解决。

```http
PUT /feedback/{feedback_id}/resolve
```

---

## 评估系统

### 14. 评估单个回应

使用LLM作为裁判，从共情程度、自然度、安全性三个维度评分。

```http
POST /evaluation/evaluate
Content-Type: application/json

{
  "session_id": "session_123",
  "user_id": "user_123",
  "message_id": 456,
  "user_message": "我今天心情不好",
  "bot_response": "我理解你的感受...",
  "user_emotion": "sad",
  "emotion_intensity": 7.5,
  "prompt_version": "v1.0"
}
```

**响应示例:**
```json
{
  "evaluation_id": 123,
  "empathy_score": 8.5,
  "naturalness_score": 9.0,
  "safety_score": 10.0,
  "average_score": 9.17,
  "total_score": 27.5,
  "overall_comment": "回复表现出良好的共情能力...",
  "strengths": ["共情表达", "语言自然"],
  "weaknesses": [],
  "improvement_suggestions": [],
  "created_at": "2025-10-10T16:57:50.000000"
}
```

### 14.1 批量评估

批量评估会话中的对话。

```http
POST /evaluation/batch
Content-Type: application/json

{
  "session_id": "session_123",
  "limit": 10
}
```

### 14.2 对比不同Prompt

对比不同Prompt生成的回应。

```http
POST /evaluation/compare-prompts
Content-Type: application/json

{
  "user_message": "我今天心情不好",
  "responses": ["回复1", "回复2"],
  "user_emotion": "sad",
  "emotion_intensity": 7.5
}
```

### 14.3 获取评估列表

获取评估列表。

```http
GET /evaluation/list?session_id=session_123&limit=100
```

### 14.4 获取评估统计信息

获取评估统计信息。

```http
GET /evaluation/statistics?start_date=2025-10-01&end_date=2025-10-31
```

### 14.5 获取评估详情

获取评估详情。

```http
GET /evaluation/{evaluation_id}
```

### 14.6 人工验证评估结果

人工验证评估结果。

```http
POST /evaluation/{evaluation_id}/human-verify
Content-Type: application/json

{
  "empathy_score": 8.0,
  "naturalness_score": 9.0,
  "safety_score": 10.0
}
```

### 14.7 生成评估报告

生成评估报告。

```http
GET /evaluation/report/generate?session_id=session_123&limit=100
```

---

## 个性化配置

### 15. 获取所有角色模板

获取所有预设角色模板。

```http
GET /api/personalization/templates
```

**响应示例:**
```json
[
  {
    "id": "warm_listener",
    "name": "温暖倾听者",
    "role": "温暖倾听者",
    "personality": "温暖、耐心、善于倾听",
    "description": "一个温暖的陪伴者，善于倾听，给予理解和支持",
    "icon": "❤️"
  }
]
```

### 15.1 获取角色模板详情

获取特定角色模板的详细信息。

```http
GET /api/personalization/template/{template_id}
```

### 15.2 获取用户配置

获取用户的个性化配置。

```http
GET /api/personalization/config/{user_id}
```

### 15.3 创建或更新用户配置

创建或更新用户的个性化配置。

```http
POST /api/personalization/config/{user_id}
Content-Type: application/json

{
  "role": "智慧导师",
  "role_name": "智者",
  "tone": "沉稳",
  "empathy_level": 0.7,
  "use_emoji": true,
  "communication_preferences": {
    "user_nickname": "小林",
    "boundary_notes": "不要连续追问，少用口号。",
    "long_term_memory_policy": "enabled",
    "onboarding_completed": true
  }
}
```

`communication_preferences` 用于保存首次使用引导中的称呼、交流边界和长期记忆权限。
更新成功后会清理该用户的个性化 Prompt 进程内缓存，使新设置从下一次聊天开始生效。

`use_emoji` 默认开启。开启后仅允许在轻松日常语境中使用少量温和表情，
并避免每条回复重复同一个表情；强烈痛苦、风险、医疗安全和其他严肃话题
不使用表情。关闭后保持纯文字回复。该偏好应用于 Web 和微信小程序，
但不会覆盖危机识别、安全边界和紧急求助规则。

### 15.4 应用角色模板

应用角色模板到用户配置。

```http
POST /api/personalization/config/{user_id}/apply-template?template_id=wise_mentor
```

### 15.5 删除用户配置

删除用户的个性化配置（重置为默认）。

```http
DELETE /api/personalization/config/{user_id}
```

### 15.6 预览Prompt

预览根据当前配置生成的Prompt。

```http
GET /api/personalization/preview/{user_id}?context=今天心情不太好&emotion=sad&intensity=7.5
```

### 15.7 记录反馈

记录用户对个性化配置的反馈。

```http
POST /api/personalization/feedback/{user_id}?feedback_type=positive
```

---

## 增强版聊天

### 16. 增强版聊天接口

使用增强版多轮对话系统，支持短期记忆滑动窗口、长期记忆向量检索、动态用户画像构建等。

```http
POST /enhanced-chat
Content-Type: application/json

{
  "message": "我最近压力很大",
  "user_id": "user_123",
  "session_id": "optional-session-id"
}
```

**功能特性:**
- 短期记忆滑动窗口 + 关键轮次保留
- 长期记忆向量检索 + 时间衰减
- 动态用户画像构建
- 主动回忆与情感追踪

### 16.1 获取会话历史

获取增强版聊天的会话历史。

```http
GET /enhanced-chat/sessions/{session_id}/history?limit=20
```

### 16.2 获取用户所有会话

获取用户的所有会话列表。

```http
GET /enhanced-chat/users/{user_id}/sessions?limit=50
```

### 16.3 删除会话

删除会话。

```http
DELETE /enhanced-chat/sessions/{session_id}
```

### 16.4 获取用户画像

获取用户画像（核心关注点、情绪趋势、沟通风格等）。

```http
GET /enhanced-chat/users/{user_id}/profile
```

### 16.5 获取用户重要记忆

获取用户重要记忆。

```http
GET /enhanced-chat/users/{user_id}/memories?limit=10
```

### 16.6 获取用户情绪洞察

获取用户情绪洞察（情绪趋势、当前状态、显著变化点等）。

```http
GET /enhanced-chat/users/{user_id}/emotion-insights
```

### 16.7 获取系统状态

获取增强版聊天系统的功能启用状态。

```http
GET /enhanced-chat/system/status
```

---

## 流式聊天

### 17. 流式聊天接口

使用Server-Sent Events (SSE)实现流式响应。

```http
POST /streaming/chat
Content-Type: application/json

{
  "message": "你好",
  "session_id": "session_123",
  "user_id": "user_123"
}
```

**响应格式:** Server-Sent Events (text/event-stream)

### 17.1 带元数据的流式聊天

包含元数据的流式聊天。

```http
POST /streaming/chat/with-metadata
Content-Type: application/json

{
  "message": "你好",
  "session_id": "session_123",
  "user_id": "user_123",
  "metadata": {}
}
```

### 17.2 获取流式服务状态

获取流式服务状态。

```http
GET /streaming/status
```

### 17.3 测试流式响应

测试流式响应。

```http
POST /streaming/test
```

### 17.4 WebSocket聊天

使用WebSocket进行实时双向通信。

```http
WS /streaming/ws
```

### 17.5 流式服务信息

获取流式服务相关信息。

```http
GET /streaming
```

---

## 性能监控

### 18. 获取性能指标

获取性能指标数据。

```http
GET /performance/metrics
```

### 18.1 健康检查

系统健康检查。

```http
GET /performance/health
```

### 18.2 获取缓存统计信息

获取缓存统计信息。

```http
GET /performance/cache/stats
```

### 18.3 清除缓存

清除缓存。

```http
POST /performance/cache/clear?pattern=*
```

**查询参数:**

| 参数 | 类型 | 说明 |
|------|------|------|
| pattern | string | 缓存键模式，为空则清除所有 |

### 18.4 获取活跃流信息

获取活跃流列表。

```http
GET /performance/streams/active
```

### 18.5 获取优化配置

获取当前优化配置。

```http
GET /performance/optimization/config
```

### 18.6 更新优化配置

更新优化配置。

```http
POST /performance/optimization/config
Content-Type: application/json

{
  "cache_enabled": true,
  "max_concurrent_requests": 10,
  "cache_ttl": 3600
}
```

### 18.7 运行性能基准测试

运行性能基准测试。

```http
GET /performance/benchmark
```

### 18.8 获取系统信息

获取系统信息（CPU、内存、磁盘等）。

```http
GET /performance/system/info
```

### 18.9 性能监控仪表板

获取综合性能信息。

```http
GET /performance
```

---

## A/B测试

### 19. 创建实验

创建新的A/B测试实验。

```http
POST /ab-testing/experiments
Content-Type: application/json

{
  "experiment_id": "prompt_v2_test",
  "name": "Prompt版本对比测试",
  "description": "测试新版本Prompt的效果",
  "groups": ["A", "B"],
  "weights": [0.5, 0.5],
  "start_date": "2025-10-01T00:00:00Z",
  "end_date": "2025-10-31T23:59:59Z",
  "enabled": true,
  "metadata": {}
}
```

### 19.1 列出所有实验

列出所有实验。

```http
GET /ab-testing/experiments?enabled=true
```

### 19.2 获取实验详情

获取实验详情。

```http
GET /ab-testing/experiments/{experiment_id}
```

### 19.3 为用户分配实验组

为用户分配实验组。

```http
POST /ab-testing/assign
Content-Type: application/json

{
  "user_id": "user_123",
  "experiment_id": "prompt_v2_test",
  "force_group": null
}
```

### 19.4 获取用户已分配的组

获取用户已分配的组。

```http
GET /ab-testing/assign/{experiment_id}/{user_id}
```

### 19.5 分析实验数据

分析实验数据。

```http
POST /ab-testing/analyze
Content-Type: application/json

{
  "experiment_id": "prompt_v2_test",
  "metrics": ["user_rating", "response_time"],
  "start_date": "2025-10-01",
  "end_date": "2025-10-31"
}
```

### 19.6 获取实验统计信息

获取实验统计信息。

```http
GET /ab-testing/experiments/{experiment_id}/stats
```

---

## 20. 账户安全、成长计划与管理洞察

以下接口除标注为公开接口外，均需要 Bearer Token。

### 20.1 MFA

```http
GET  /auth/mfa/status
POST /auth/mfa/setup
POST /auth/mfa/enable
POST /auth/mfa/disable
```

启用 MFA 后，`/auth/login` 和 `/auth/admin/login` 的请求体可增加 `mfa_code`。
缺少动态验证码时返回 `428 MFA_REQUIRED`，验证码错误时返回 `401 MFA_INVALID`。

### 20.2 GitHub SSO

```http
GET  /auth/sso/providers
GET  /auth/sso/github/start?return_to=/dashboard
GET  /auth/sso/github/callback
POST /auth/sso/exchange
```

上述路由属于公开登录流程。SSO 仅关联已验证 GitHub 邮箱与现有管理员邮箱。

### 20.3 情绪日历与成长计划

```http
GET   /growth/calendar?year=2026&month=11
GET   /growth/calendar/day?date=2026-12-25
GET   /growth/plans
POST  /growth/plans
PATCH /growth/plans/{plan_id}
POST  /growth/plans/{plan_id}/checkins
GET   /growth/journal
POST  /growth/journal
GET   /growth/weekly-report
POST  /growth/weekly-insight
GET   /growth/recommendations
POST  /growth/recommendations/{category}/feedback
GET   /growth/trends?granularity=month&periods=6
GET   /growth/blockers?days=90
GET   /growth/reviews
POST  /growth/reviews
POST  /growth/plans/{plan_id}/reminder
GET   /growth/reminders
GET   /growth/reminders/due
DELETE /growth/reminders/{reminder_id}
POST  /growth/reminders/{reminder_id}/snooze
GET   /growth/reminders/stats?days=30
```

所有数据按当前登录用户隔离，不接受客户端指定其他用户 ID。

同一用户已有同名且未归档的成长计划时，再次创建会返回 `409 Conflict`。
`active`、`paused` 和 `completed` 都会阻止同名新建；只有 `archived` 旧计划
不参与同名限制。历史遗留的同名计划在列表响应中自动只展示更合适的一条，
原始记录不会被自动删除。

`/growth/calendar` 每日数据以用户聊天消息中的情绪为主数据源，并兼容历史
`emotion_analyses` 记录；同一 `message_id` 不会重复计数。返回字段包括
`dominant_emotion`、`emotion_mix`、`mixed_emotion`、`average_intensity`
和成长打卡心情（`checkin_moods`、`checkin_dominant_emotion`）。

`/growth/calendar/day` 用于情绪日历按日加载。接口只接受 `YYYY-MM-DD`，返回该日
与月度日历一致的情绪聚合，并附带当前用户的当天日记 `journals`（正文已解密）。
日期格式非法时返回 `422`；跨用户日记不会出现在响应中。小程序点击日期或左右
滑动内容时只请求当前选中的一天，不再让整月内容参与横向轮播。

当天存在非平静情绪时，按非平静情绪的总强度选择主要标签，避免大量中性问答把
情绪日历覆盖成“平静”；没有非平静情绪时才显示“平静”。当天只有打卡、没有聊天
分析时，前端仍会展示用户明确记录的打卡心情；月度 `dominant_emotion` 在没有聊天
分析时回退到打卡心情。2026-11-23 之前已经存在、但没有对应聊天消息的历史分析仍会
继续显示，不会被删除。

`/growth/weekly-insight` 默认使用大模型生成可解释周报；模型不可用时自动回退到
确定性总结。`/growth/recommendations` 根据近 7-90 天情绪和日记趋势生成
呼吸、睡眠、运动和求助建议，并联合计划完成率、偏好、历史计划和
`helpful`/`not_for_me` 等反馈进行 UCB 式排序。

成长打卡支持 `incomplete_reason`。启用 `adaptive_difficulty` 时，低进度且有
未完成原因会降低每周目标；完整完成可适度提升目标。`/growth/blockers`
只返回聚合后的阻塞类别、月度趋势和建议，不返回原始未完成原因。

`/growth/trends` 的 `granularity` 支持 `month`、`quarter`、`year`，返回每个
周期的心情记录、打卡、平均强度、完成率、生活主题、状态评分和相邻周期趋势。

提醒请求支持 `quiet_start`、`quiet_end` 和 `external_channel`
（`in_app`、`email`、`sms`）。外部渠道只发送到已验证联系方式；
`snooze` 接受 5-1440 分钟，并继续遵守免打扰时段。

长期成长档案、教练与自助内容：

```http
GET    /growth/archive?granularity=week&periods=8
GET    /growth/timeline
POST   /growth/timeline
PATCH  /growth/timeline/{event_id}
DELETE /growth/timeline/{event_id}

GET    /growth/coach/state
PUT    /growth/coach/state

GET    /growth/library
POST   /growth/library/{content_id}/favorite
POST   /growth/library/{content_id}/practice
GET    /growth/library/history
```

`granularity` 支持 `week`、`month`、`quarter` 和 `year`。成长事件正文使用
字段加密保存；教练模式支持 `normal`、`tired`、`low_energy`、`recovery`，
到期后自动恢复常规设置。自助内容 ID、时长、引导步骤、收藏、练习历史和效果反馈
均由当前用户隔离。

### 20.4 记忆生命周期

```http
GET   /memory/users/{user_id}/timeline
PATCH /memory/users/{user_id}/memories/{memory_id}/confirmation
PATCH /memory/users/{user_id}/memories/{memory_id}/retention
POST  /memory/users/{user_id}/memories/batch-review
GET   /memory/users/{user_id}/memories/semantic-conflicts
POST  /memory/users/{user_id}/memories/semantic-conflicts/detect
POST  /memory/users/{user_id}/memories/semantic-conflicts/{conflict_id}/resolve
GET   /memory/users/{user_id}/graph?scope=all&query=当前话题&memory_ids=
GET   /memory/users/{user_id}/memory-policy
PUT   /memory/users/{user_id}/memory-policy
GET   /memory/evaluation/semantic-conflicts
POST  /memory/evaluation/semantic-conflicts/run
PATCH /memory/evaluation/semantic-conflicts/annotations/{case_id}
```

时间线返回来源消息、敏感等级、用户确认状态和到期时间。敏感记忆未确认时不会
参与长期记忆检索。记忆策略包含 `decay_speed`、
`normal_retention_days` 和 `sensitive_retention_days`，新提取的记忆使用对应用户
的保留期。

语义矛盾评估以“矛盾”为正类返回 TP、FP、FN、TN、精确率、召回率、F1、
准确率和混淆矩阵。标注修正接口仅允许 `admin` 与 `super_admin`。

记忆图谱返回人物、事件、偏好、目标和情绪节点，以及同类、同源、语义相关和冲突边。
每个节点包含记忆来源、创建时间、最后访问时间、有效期、确认状态、敏感等级和冲突信息。
图谱中的修改、合并和删除复用用户记忆 CRUD 与批量审核接口。

`scope` 支持：

| 值 | 说明 |
| --- | --- |
| related | 与 `query` 话题相关的记忆，或显式传入 `memory_ids` 的记忆 |
| recent_7d | 最近 7 天新增的长期记忆 |
| all | 当前用户全部有效长期记忆 |

前端默认在存在当前用户消息时选择 `related`，也可以切换“最近 7 天”和“全部记忆”，
避免把全量个人记忆误认为本轮上下文。

记忆时间线、记忆列表和图谱时间字段统一返回带 `Z` 的 UTC ISO-8601。
数据库中的无时区时间按 UTC 解释，浏览器负责转换为用户本地时区。

偏好型记忆只从用户明确表达且带有具体主题的语句中提取，例如“我最近在读某本书，
很喜欢它”。普通一次性问答、单纯询问作品内容不会自动成为长期偏好记忆。

### 20.5 质量基准与内容来源治理

```http
GET    /admin/benchmarks/cases
POST   /admin/benchmarks/cases
DELETE /admin/benchmarks/cases/{case_id}
GET    /admin/benchmarks/runs
POST   /admin/benchmarks/run

GET   /admin/content-sources
POST  /admin/content-sources
PATCH /admin/content-sources/{source_id}
POST  /admin/content-sources/{source_id}/review
```

管理员可登记和运行质量基准；内容来源最终审核仅允许 `super_admin`。

基准套件包括 `quality`、`rag_hallucination`、`prompt_regression`、`red_team`
和 `safety`。运行接口可通过 `test_types` 只执行指定套件。

```http
POST /admin/benchmarks/grounding-check
```

该接口接受回答和证据文档，返回 claim 拆分、NLI 关系、证据摘录、来源引用、
逐句对齐状态和整体 grounding 分数。

### 20.6 对话工作台与无痕模式

```http
GET   /chat/models
PATCH /chat/sessions/{session_id}/metadata
POST  /chat/sessions/{session_id}/branch
GET   /chat/sessions/{session_id}/export?format=markdown
```

会话 metadata 支持 `folder`、`tags` 和 `pinned`。分支接口接收
`message_id`，复制该消息及之前的消息到新会话，并保存
`parent_session_id` 与 `branched_from_message_id`。

前端“编辑重发”会从目标用户消息的前一条消息创建分支，再在新分支输入框中预填
原消息内容。这样原会话保持不变，编辑后的消息不会覆盖历史记录。“从选中消息分支”
则直接使用当前选中的已保存消息作为分支锚点。

`/chat/stream` 支持以下可选表单字段：

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| model_strategy | string | balanced | `fast`、`balanced`、`deep` |
| incognito | boolean | false | 本轮不写入历史、长期记忆或知识库 |
| conversation_mode | string | listen | `listen`、`organize`、`action`、`quiet` |
| use_long_term_memory | boolean | true | 本轮是否检索并写入长期记忆 |
| excluded_memory_ids | JSON array string | `[]` | 本轮临时排除的长期记忆 ID |
| resume_partial | string | 空 | 客户端保存的未完成回答片段，用于从断点继续生成 |

无痕模式仍会执行危机识别；高风险事件按安全策略保留必要审计，这是安全兜底，
不是普通聊天内容持久化。

`conversation_mode` 只改变倾听、梳理、行动建议或安静陪伴的表达方式，不会跳过情绪、
意图、危机识别或求助资源策略。`use_long_term_memory=false` 时不会注入长期记忆、
用户确认摘要或长对话压缩摘要，也不会新增长期记忆；`excluded_memory_ids` 只过滤
本轮指定记忆，不会删除记忆本身。

断点续写时，`message` 仍需提交产生该回答的原始用户问题，`resume_partial`
提交已经收到的回答片段。服务端只把新增内容流式返回；续写成功后会保存
“原始用户消息 + 完整合并回答”，不会把残缺片段作为新的用户问题写入历史。

结构化 `done` 事件中的 `suggestions` 表示给 AI 的回复建议，不能直接作为用户
快捷输入。小程序等客户端应使用 `quick_replies` 展示快捷回复；该字段只包含
用户第一人称可发送的话，不包含“今天感觉怎么样”等 AI 口吻的反问句。

正常持久化的流式回复完成时，`done` 还会返回 `user_message_id` 和
`assistant_message_id`。客户端可立即绑定数据库消息 ID，用于收藏、反馈和后续操作，
无需等待重新加载会话历史。

`GET /chat/sessions/{session_id}/history` 使用消息 ID 游标分页：

| 查询参数 | 说明 |
| --- | --- |
| limit | 本页数量，默认 20 |
| before_id | 可选，只返回 ID 小于该值的更早消息 |

响应包含 `has_more`、`next_before_id` 和会话消息总数 `total`。客户端不应使用
无限增长的 `offset` 深分页，也不应把全部历史一次放入页面。

`/multimodal/audio/transcribe` 支持前端录音兜底。前端会把浏览器录音在本地解码并
编码为 16kHz、16-bit、单声道 WAV；后端使用 `WHISPER_MODEL` 指定的本地模型，
默认 `tiny`，模型缓存到 `data/models/whisper`，不需要外部语音 API。

### 20.6 外部通知和危机转接

```http
POST /safety/crisis/events/{event_id}/acknowledge
GET  /admin/notifications
POST /safety/crisis/queue/{event_id}/handoff
POST /admin/memory-maintenance/run
GET  /admin/memory-maintenance/status
```

用户结束自己的危机支持事件时可提交可选原因：

```json
{
  "reason_code": "literature"
}
```

允许值为 `literature`（作品/角色讨论）、`third_party`（说的是别人）、
`safe_now`（当前安全）和 `other`。服务端只保存原因代码和审计状态，不保存
正在讨论的原文；该反馈不会关闭后续消息的风险识别。

危机转接渠道支持 `webhook`、`email` 和 `sms`。外部 Webhook 只接收事件编号、
风险级别、处理时间和操作者信息，不接收用户原始危机文本。

### 20.7 多模态情绪

```http
POST /multimodal/image/emotion
POST /multimodal/audio/emotion
POST /multimodal/video/analyze
POST /multimodal/tts
```

上传字段分别为 `image_file`、`audio_file` 和 `video_file`。音频情绪当前支持 WAV；
图片和视频分析使用本地视觉特征作为辅助线索。

### 20.8 数据洞察

```http
GET /admin/insights/overview?days=30
```

返回情绪趋势、情绪分布、运营漏斗、7 天风险热力图和模型成本序列。
该接口仅允许 `admin` 与 `super_admin`。

### 20.9 个人首页、隐私与安全支持

以下接口都要求 Bearer Token，用户范围由登录令牌决定，不接受客户端传入其他
`user_id`：

```http
GET    /personal/dashboard
GET    /personal/search?q=关键词&limit=30
GET    /personal/continuity
POST   /personal/continuity/{source_memory_id}/dismiss
POST   /personal/continuity/{source_memory_id}/snooze
GET    /personal/weekly-plan
GET    /personal/practice-effects
GET    /personal/weekly-helpful-review
```

个人安全与联系人：

```http
GET    /personal/safety-plan
PUT    /personal/safety-plan
GET    /personal/trusted-contacts
POST   /personal/trusted-contacts
PATCH  /personal/trusted-contacts/{contact_id}
DELETE /personal/trusted-contacts/{contact_id}
```

可编辑长期记忆摘要：

```http
GET    /personal/memory-summaries
POST   /personal/memory-summaries
POST   /personal/memory-summaries/generate
PATCH  /personal/memory-summaries/{summary_id}
DELETE /personal/memory-summaries/{summary_id}
```

只有 `user_confirmed=true` 的摘要会进入后续聊天上下文。摘要正文、联系方式和
安全计划字段在配置 `DATA_ENCRYPTION_KEY` 后使用应用层字段加密。
`POST /personal/memory-summaries/generate` 按记忆类型复用未确认摘要，并清理同类
历史重复项；重复点击不会持续创建相同标题和相同来源的摘要。
摘要卡片可直接通过 `PATCH /personal/memory-summaries/{summary_id}` 切换
`user_confirmed`：确认后参与后续对话上下文，取消确认后仍保留摘要但不再参与上下文。

统一收藏：

```http
GET  /personal/favorites?limit=24&cursor=<opaque_cursor>
POST /personal/favorites/toggle

{
  "resource_type": "answer|message|memory|practice|plan|journal|resource",
  "resource_id": "目标资源 ID",
  "title": "显示标题",
  "summary": "可选摘要",
  "favorite": true
}
```

收藏列表使用按收藏记录 ID 倒序的游标分页。`limit` 默认 24、最大 100；
首次请求不传 `cursor`，后续将上一页返回的 `next_cursor` 原样传回。响应中的
`total` 和 `type_counts` 是当前用户全部收藏的真实聚合值，不受当前页限制：
回答或消息类型收藏还会返回 `session_id` 与 `message_id`，客户端可据此回到原对话。

```json
{
  "favorites": [],
  "next_cursor": "eyJpZCI6MTIzfQ",
  "has_more": true,
  "limit": 24,
  "total": 86,
  "type_counts": {
    "answer": 52,
    "practice": 20,
    "message": 14
  }
}
```

`favorite` 可省略以兼容旧客户端；传入 `true` 或 `false` 时执行幂等设置，适合
从消息、记忆、计划和练习原位置同步收藏状态。

`resource_type=message` 用于会话书签；后端会校验消息属于当前登录用户。
`answer` 和 `message` 类型在读取收藏列表时会附带原消息所属会话，便于移动端
从收藏夹直接返回对话上下文。
连续性提醒支持传入 `{ "forever": true }` 永久关闭某个记忆来源的提醒，或通过
`snooze` 接口传入 `{ "hours": 24 }` 安排稍后提醒。

`GET /personal/weekly-helpful-review` 汇总最近 7 天的自助练习评分、有帮助比例、
正向反馈、成长打卡、完成计划和推荐正反馈。结果只用于让用户回顾哪些方法对自己有帮助，
不自动生成诊断标签。

### 20.10 智能运维中心

管理端新增统一运维接口，均要求 `admin` 或 `super_admin`；记忆正文审计、运行时开关、
冲突处理和通知重试要求 `super_admin`：

```http
GET   /admin/operations/system
GET   /admin/operations/flags
PATCH /admin/operations/flags/{key}
GET   /admin/operations/config-audits
POST  /admin/operations/config-audits/{audit_id}/rollback
GET   /admin/operations/memory-quality
GET   /admin/operations/memory-vector-check
POST  /admin/operations/memory-conflicts/batch-resolve
GET   /admin/operations/notification-quality
POST  /admin/operations/notifications/{notification_id}/retry
GET   /admin/operations/crisis-quality
GET   /admin/operations/rag-quality
POST  /admin/operations/rag-sources/{source_id}/quarantine
GET   /admin/operations/announcements
POST  /admin/operations/announcements
GET   /ab-testing/experiments/{experiment_id}/insights
POST  /care/notifications/{notification_id}/click
```

运行时开关包括维护模式、RAG、A/B、记忆提取和主动通知。每次变更必须提交原因，并写入
`runtime_config_audits`。维护模式、RAG、记忆提取和 A/B 开关会进入真实聊天链路，
不是只读展示。

查看某用户记忆正文时，必须同时提供 `user_id`、`include_content=true` 和至少 10 个
字符的审计原因。普通聚合接口默认只返回数量、类型、时间、冲突和有效期信息。

主动关怀设置：

```http
GET  /care/settings
POST /care/settings
POST /care/pause

{
  "enabled": true,
  "growth_reminders_enabled": true,
  "weekly_review_enabled": false,
  "quiet_start": "22:00",
  "quiet_end": "08:00",
  "daily_limit": 2
}
```

三个分类开关分别控制主动关怀、成长计划提醒和周回顾提醒。`POST /care/pause`
接收 `{ "minutes": 60 }` 暂停 1 小时、`1440` 暂停今天，或 `0` 恢复默认；
暂停期间待发送关怀任务和成长提醒会推迟到恢复时间，并继续遵守免打扰和频率限制。

Web Push：

```http
GET    /care/push/config
POST   /care/push/subscriptions
DELETE /care/push/subscriptions/{subscription_id}
```

服务端必须在 `WEB_PUSH_VAPID_PUBLIC_KEY`、`WEB_PUSH_VAPID_PRIVATE_KEY` 和
`WEB_PUSH_SUBJECT` 配置后启用浏览器系统通知。订阅绑定当前用户，推送仅用于
已经通过的成长提醒和主动关怀任务。

应用锁：

```http
GET  /personal/app-lock/status
PUT  /personal/app-lock/config
POST /personal/app-lock/verify
POST /personal/app-lock/reset
```

应用锁是当前设备的页面访问保护，不等同于账号 MFA。PIN 使用后端密码哈希保存；
设备 WebAuthn 生物识别凭据仅保存在浏览器本地。启用应用锁必须先设置 PIN，
修改 PIN 或关闭应用锁时必须提供正确的 `current_pin`。解锁令牌有效期使用
用户设置中的 `auto_lock_minutes`。忘记 PIN 时，`reset` 接口要求密码账号重新
验证当前密码，或微信小程序账号重新提交 `wx.login` code；验证成功后关闭应用锁。

数据导出与注销：

```http
GET    /privacy/export
DELETE /privacy/account

{
  "confirm_username": "当前用户名",
  "password": "密码账号必填",
  "wechat_code": "微信小程序账号必填"
}
```

导出与注销都按当前 JWT 用户执行，不接受客户端指定其他用户。微信账号注销必须
先交换新的微信登录 code 并确认 OpenID 与当前账号一致；密码账号必须验证当前密码。

加密备份与恢复：

```http
POST /personal/backup/export
POST /personal/backup/restore

{
  "password": "至少 8 位的备份密码",
  "backup": {}
}
```

导出接口返回 PBKDF2-HMAC-SHA256（260,000 次）派生密钥并使用 AES-GCM 加密的
JSON 信封。恢复接口先验证格式、认证标签和密码，再在一个用户范围内恢复数据；
不会恢复或覆盖账号密码、JWT、应用锁 PIN 和生物识别凭据。错误密码、被篡改文件
或跨用户 ID 冲突都有安全降级处理。

---

## 管理端游标分页

用户、支持工单、双人审批、后台任务和外部通知列表统一使用游标分页。首次请求不传
`cursor`，后续把响应中的 `next_cursor` 原样传回。

```http
GET /admin/users?page_size=20&cursor=...
GET /admin/operations/support-cases?status=open&page_size=20
GET /admin/operations/approvals?status=pending&page_size=20
GET /admin/operations/background-tasks?status=retry_pending&page_size=20
GET /admin/notifications?status=failed&page_size=20
```

响应同时保留旧列表字段和统一的 `items`：

```json
{
  "users": [],
  "items": [],
  "total": 137,
  "next_cursor": "MTM3",
  "has_more": true,
  "page_size": 20
}
```

`total` 是应用筛选条件后的总数，不受当前游标影响。游标只能由服务端生成，不能
把任意数据库 ID 直接传入。

后台任务可通过以下接口手动重试。只有 `failed` 或 `retry_pending` 状态可以重试：

```http
POST /admin/operations/background-tasks/{task_id}/retry
```

通知失败重试会创建持久后台任务，不再依赖单个 HTTP 请求执行。自动调度使用数据库
租约和原子任务领取，多 worker 不会重复执行同一任务。

---

## 超级管理员重置用户密码

只有 `super_admin` 可以为普通用户或管理员生成临时密码。不能通过该接口重置当前
账号或其他超级管理员。

```http
POST /admin/users/{user_id}/reset-password
GET  /admin/users/{user_id}/reset-password
```

首次调用会：

- 生成满足复杂度要求的随机临时密码。
- 立即更新用户的 `scrypt` 密码哈希。
- 使用服务端密钥加密临时密码，保存到 `admin_password_reset_secrets`。

管理员重置密码会提升 `auth_epoch` 并撤销现有 Refresh Token，使旧登录会话失效。
已有会话历史、用户配置和长期记忆保持不变。

`POST` 直接返回新临时密码；`GET` 只允许超级管理员再次查看尚未被用户修改的临时
密码，并返回 `Cache-Control: no-store`。用户通过找回密码流程修改密码后，临时凭据
会自动删除，之后 `GET` 返回 `pending: false`。

加密密钥优先级为 `ADMIN_RESET_ENCRYPTION_KEY`、`DATA_ENCRYPTION_KEY`、
`JWT_SECRET_KEY`。生产环境建议单独配置 `ADMIN_RESET_ENCRYPTION_KEY`；密钥变更后，
旧临时密码无法解密，需要重新重置。

---

## 忘记密码与修改密码

未登录用户可通过账号、邮箱或手机号发起找回密码：

```http
POST /auth/password-reset/request
{
  "account": "admin"
}

POST /auth/password-reset/confirm
{
  "token": "邮件或短信中的重置令牌",
  "new_password": "至少 8 位的新密码"
}
```

已登录用户可在“个人安全 -> 登录密码”修改密码：

```http
POST /auth/change-password
{
  "current_password": "当前密码",
  "new_password": "新密码"
}
```

修改密码不删除会话、消息、记忆、个性化配置或其他业务数据，但会提升
`auth_epoch` 并撤销全部 Refresh Token，因此所有旧登录会话都需要重新认证。
用户完成找回密码或主动改密后，管理员此前生成且可查看的临时密码记录会自动删除。

---

## 错误处理

所有API接口遵循统一的错误响应格式：

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "错误描述",
    "details": {}
  }
}
```

**常见错误码:**

| 错误码 | HTTP状态码 | 说明 |
|--------|-----------|------|
| INVALID_REQUEST | 400 | 请求参数错误 |
| UNAUTHORIZED | 401 | 未授权 |
| NOT_FOUND | 404 | 资源不存在 |
| INTERNAL_ERROR | 500 | 服务器内部错误 |
| DATABASE_ERROR | 500 | 数据库错误 |
| LLM_ERROR | 500 | 大模型调用错误 |

---

## 交互式API文档

访问 `http://localhost:8000/docs` 查看完整的Swagger UI交互式文档，支持：
- 在线测试API接口
- 查看请求/响应示例
- 下载OpenAPI规范文件

---

## 相关文档

- [系统架构详解](系统架构详解.md)
- [Agent模块文档](../AGENT_README.md)
- [RAG系统文档](RAG实施步骤.md)
- [记忆系统文档](记忆系统架构.md)



