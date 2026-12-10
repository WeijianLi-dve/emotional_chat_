# 心屿（HeartHarbor）· 情感陪伴机器人

心屿是一个面向个人用户（B2C）的 AI 情感陪伴与自助成长应用。后端使用
FastAPI，用户端和管理端使用 React，支持 OpenAI-compatible 模型网关、LangChain、
长期记忆、RAG 知识库、Agent/Skills、流式聊天、危机安全、隐私控制和自动评估。

> [!IMPORTANT]
> 本项目用于技术研究和情感支持，不提供医疗诊断、处方或专业心理治疗。
> 遇到现实中的紧急危险、自伤或自杀风险，请优先联系当地急救机构、危机热线、
> 警方或可信赖的亲友。危机安全策略始终优先于回复风格和模型偏好。

> [!NOTE]
> 当前产品定位是个人用户产品，不是企业协作平台。项目继续使用 `user_id`
> 做用户级数据隔离；`admin` / `super_admin` 仅用于系统运维、安全管理、
> 质量审核和用户支持，不用于引入多租户、部门层级、企业 SSO 或 B2B 计费。

## 当前版本与分支

- 当前项目版本：`3.0.0`
- 活跃开发分支：`langchainV1`
- 旧版本分支：`main`
- 运行时：Python `3.12.10`
- LangChain：`1.5.2`

`main` 属于旧版本，不再接收新功能。后续开发、验证和提交都应基于
`langchainV1`。

## 项目简介

心屿在每一轮对话中按需组合输入预处理、危机风险识别、情绪分析、意图识别、
上下文与记忆检索、Runtime Skills、RAG、工具调用、模型生成和结果持久化。
普通聊天使用统一的 ChatService 链路；危机风险优先进入确定性安全路径，
不会被“更自然”或“更简短”的模型风格目标覆盖。

当前产品提供：

- 面向用户的 Web 聊天、情绪记录、长期记忆、成长计划和主动关怀。
- 面向管理员的用户、危机、RAG、反馈、评估、实验、审计和运维控制台。
- 可切换的 OpenAI-compatible 模型供应商和独立向量嵌入服务。
- 可按需启用的 Agent 工具、Skills、Hermes 工作区和多模态能力。

## 已实现功能

### 用户账户与安全

- 注册、登录、退出、刷新令牌和登录状态恢复。
- JWT Access Token 与 HttpOnly Refresh Token。
- TOTP MFA、恢复码、密码重置、邮箱/手机号绑定和验证码流程。
- `user`、`admin`、`super_admin` 三类角色及后端权限校验。
- GitHub OAuth SSO；未配置时不影响密码与 MFA 登录。
- 应用锁 PIN、设备 WebAuthn 生物识别和自动锁定。
- 用户、会话、记忆、附件、成长记录和个性化数据按 `user_id` 隔离。
- 敏感字段加密、日志脱敏、操作审计和高风险操作复核。

### 聊天与对话工作台

- 普通 `/chat` 聊天和 `/chat/stream` SSE 逐 Token 流式聊天。
- 新会话、会话切换、标题生成、重命名、删除和批量删除。
- 会话文件夹、标签、置顶、会话内搜索和用户会话搜索。
- 消息复制、引用、书签、反馈、重答和两次回答对比。
- 指代型追问优先复用上一轮新闻、搜索或工具结果，避免重新检索无关知识。
- 编辑用户消息并从指定上下文创建对话分支。
- 助手消息保存 RAG 引用、检索活动、模型策略和情绪元数据。
- Markdown 渲染、停止生成、深度思考、四种陪伴方式和无痕对话。
- 无痕模式不写入历史、长期记忆或知识库；危机事件仍按安全策略处理。
- 附件、图片粘贴、OCR、PDF/TXT/DOCX 解析、URL 解析和 SSRF 防护。
- 浏览器语音输入、连续语音、TTS 和本地 Whisper 转写兜底。
- 桌面、平板、移动端响应式布局，PWA、国际化、无障碍和离线文字队列。

### 情绪、意图与记忆

- 规则、离线 ML 或本地 Transformer 情绪与意图识别。
- 情绪趋势、情绪报告、情绪日历和用户情绪画像。
- 短期上下文、跨会话语义记忆、用户画像和知识图谱。
- 记忆重要度、时间衰减、保留期、过期清理和冲突检测。
- 用户查看、修改、确认、合并、遗忘和删除长期记忆。
- 当前会话可关闭长期记忆，或仅临时排除指定记忆。
- 记忆向量 metadata 保存用户归属；读取、更新和删除检查所有权。
- 用户确认的长期记忆摘要才进入后续聊天上下文。
- 管理员可审核语义冲突、质量指标和记忆维护结果。

### 危机安全

- 自伤、自杀、暴力和其他高风险意图识别。
- 高风险消息优先返回确定性安全回复、紧急资源和求助指引。
- 危机事件、风险信号、用户支持请求和处理结果持久化。
- 用户支持面板、误判纠正和人工支持进度时间线。
- 管理员支持队列、事件处理和审计。
- 可按最小必要信息转接外部值班 Webhook。
- 可通过已验证邮箱或短信 Webhook 发送人工支持受理通知。
- 危机误判纠正只保存原因类型，不保存对话正文，也不关闭后续风险识别。

### RAG 与知识治理

- ChromaDB `1.5.9` 持久化向量存储。
- 默认使用本地 `BAAI/bge-small-zh-v1.5` 中文 Embedding。
- 向量粗筛、关键词召回、加权融合和可选 CrossEncoder 精排。
- 检索缓存、LLM 上下文蒸馏、引用置信度和生成后合规检查。
- 知识生命周期：采集、待审核、分类、审核发布、归档和访问过滤。
- 普通用户默认只检索已审核内容。
- PDF 原生文本提取、RapidOCR 扫描件识别和导入前人工审核。
- 内容来源、作者、许可证、版本、校验值和来源审核管理。
- Embedding 或 Reranker 不可用时安全降级，不影响普通聊天入口。

### LangChain 1.x 与模型网关

- 主聊天使用当前 LCEL：Prompt、ChatModel 和 OutputParser 组合。
- 模型网关统一解析 `LLM_API_KEY`、`LLM_BASE_URL` 和模型名。
- 支持智谱 GLM、通义千问、OpenAI 和其他 OpenAI-compatible 服务。
- 支持快速、均衡、深度模型策略和独立评估模型。
- RAG 使用独立 Embedding 配置，不复用聊天模型密钥。
- 旧 `.predict()` 和 `RetrievalQA` 路径已移除。
- BGE 查询指令由兼容实现保留，不改变中文检索语义。

### 新闻资讯

- 用户端“今日资讯”面板，支持综合、科技、健康、娱乐和科学分类。
- 新闻列表展示标题、摘要、来源、发布时间和原文链接。
- 支持手动刷新，并在实时源失败时返回最近一次有效缓存。
- 可以直接对单条新闻发起“问心屿”，继续讨论影响、背景和需要核验的信息。
- 后端 `/news` API 需要登录认证并受运行时 `news_enabled` 开关控制。
- 新闻来源优先使用聚合数据或 GNews；未配置 Key 时降级到公开 RSS。
- 外部新闻只作为不可信资料展示，不执行其中指令，也不用于自动生成诊断。

### Runtime、Agent、Skills 与工具

- Runtime + Skills 对话编排。
- 情绪、记忆、规划、工具和反思 Skills。
- Agent 任务规划、工具调用、执行历史和回访。
- 技能目录、版本、参数 Schema、安装、卸载、导入和执行。
- 技能与工具审计、限流、短期缓存、可信度评分和提示注入检测。
- 天气、地图、网页搜索、新闻、节假日、提醒和心理健康资源工具。
- Hermes 文件、网页和 Shell 自动化默认关闭，并受工作区和白名单限制。

### 成长、关怀与个人体验

- 情绪日历、晚间一分钟回顾、周回顾和长期趋势。
- 成长计划、日记、打卡、阶段回顾和生活时间线。
- 计划提醒、免打扰时段、稍后提醒和投递统计。
- 自适应成长教练、推荐反馈和未完成原因分析。
- 自助练习库、收藏、计时、语音引导、评分和效果回顾。
- 主动关怀、高情绪强度回访、站内通知和浏览器 Web Push。
- 统一收藏夹、全局个人搜索、继续上次话题和“缓一缓”入口。
- 加密数据备份、恢复、账号注销和附件过期清理。

### 反馈、评估与实验

- 用户点赞、点踩、评分和文字反馈。
- 共情、自然度和安全性自动评估。
- 批量评估、Prompt 对比和人工复核。
- A/B 实验创建、稳定分组、事件统计、结果分析和停用。
- Prompt 回归、红队、安全基准、RAG 幻觉和 claim-level grounding。
- 质量门禁、性能指标、模型调用量、Token 和成本记录。

### 管理控制台

- 运营总览、用户与角色管理。
- 危机事件队列和用户支持处理。
- 反馈、评估和 A/B 实验管理。
- RAG 来源、知识审核、导入和治理。
- Agent 工具、Skills 和调用审计。
- 记忆质量、语义冲突和隐私运维。
- 通知投递、运行状态、配置回滚、Kill Switch 和后台任务。
- 管理员角色校验、路由守卫、菜单过滤和按钮级权限。

## 主聊天链路

```text
React useChat
  -> frontend/src/services/ChatAPI.ts
  -> POST /chat/stream（multipart/form-data + SSE）
  -> backend/routers/chat.py
  -> ChatService
  -> 输入预处理 / Hermes 意图
  -> 危机安全优先检查
  -> 情绪分析 / 意图识别
  -> ContextService + MemoryService
  -> 可选 RAGIntegrationService
  -> Runtime Skills / Agent 工具
  -> OpenAI-compatible ChatModel
  -> MySQL/SQLite + Chroma 持久化
  -> SSE token / done / error
```

前端主协议：

- `{"type":"token","content":"..."}`：追加文本。
- `{"type":"done","session_id":"...","emotion":"...","suggestions":[]}`：完成。
- `{"type":"error","content":"..."}`：展示错误。
- `data: [DONE]` 不能代替结构化 `done` 事件。

## 技术栈与版本

| 层级 | 当前技术 |
| --- | --- |
| 后端 | Python 3.12.10、FastAPI 0.125.0、Uvicorn |
| 数据模型 | Pydantic 2.14.4；业务模型使用 `pydantic.v1` 兼容语义 |
| LangChain | `langchain==1.5.2`、`langchain-core==1.8.5` |
| OpenAI SDK | `openai==2.54.0` |
| 用户前端 | React 18、TypeScript、Vite 7.3.8 |
| 管理前端 | React 18、TypeScript、Vite 5.4.21、Ant Design |
| 关系数据库 | MySQL 8；SQLite 仅用于显式隔离开发/测试 |
| 向量数据库 | ChromaDB 1.5.9 |
| Embedding | `langchain-huggingface 1.3.0` + BGE 本地模型 |
| 缓存与运维 | Redis 可选、Prometheus、Grafana、Nginx |
| Node.js | `20.19+` |

LangChain 相关精确版本：

```text
langchain==1.5.2
langchain-core==1.8.5
langchain-openai==1.8.5
langchain-community==0.4.2
langchain-chroma==1.2.0
langchain-text-splitters==1.2.0
langchain-huggingface==1.3.0
langsmith==0.16.2
```

升级细节见 [`docs/LangChain1升级说明.md`](docs/LangChain1升级说明.md)。

## 仓库结构

```text
backend/
  app.py                当前 FastAPI 应用工厂和路由装配入口
  routers/              HTTP、SSE、WebSocket 与管理接口
  services/             聊天、上下文、记忆、隐私、成长和业务编排
  modules/              RAG、LLM、Intent、多模态与模块化 Agent
  runtime/              Runtime + Skills、策略、预算和工具协议
  agent/                当前 /agent 路由使用的 Agent 核心与工具
  hermes/               默认关闭的受限工作区自动化
  tests/                单元测试和集成测试
frontend/               用户端 React + Vite
manage_frontend/        管理端 React + Vite
knowledge_base/         受版本控制的知识资料
alembic/                正式关系数据库迁移
docs/                   架构、部署、API 和专题文档
scripts/                初始化、迁移、测试和运维脚本
run_backend.py          当前独立后端入口
main.py                 后端 + 用户端的本地组合启动入口
```

当前正式导入目标：

```text
backend.app:app
```

`backend/main.py`、`scripts/simple_backend.py` 等属于历史或兼容入口，
不应作为当前新功能的开发基线。

## 环境要求

### 必需

- macOS、Linux 或可运行相关依赖的 Windows 环境。
- Python `3.12`，推荐 `3.12.10`。
- Node.js `20.19+` 和 npm。
- MySQL `8.0+`。
- 一个兼容 OpenAI API 的模型服务和 API Key。

### 可选

- Redis：检索缓存和多实例能力。
- 本地 HuggingFace 模型缓存：默认 RAG Embedding。
- SMTP：邮件通知。
- SMS Webhook：短信通知。
- Web Push VAPID：浏览器后台通知。
- 和风天气、高德地图、Serper、News API：对应工具能力。
- Tesseract、Whisper、DeepFace 等系统能力：多模态增强。

## 安装

### 1. 获取代码并切换分支

```bash
git clone https://github.com/WeijianLi-dve/emotional_chat_.git
cd emotional_chat
git switch langchainV1
```

### 2. 配置 Python

使用 pyenv：

```bash
pyenv install 3.12.10
pyenv local 3.12.10
python --version
```

仓库根目录已有 `.python-version`，进入目录后会由 pyenv 选择
Python 3.12.10。

### 3. 创建虚拟环境并安装后端依赖

```bash
python -m venv .venv312

# macOS / Linux
source .venv312/bin/activate

# Windows PowerShell
.venv312\Scripts\Activate.ps1

python -m pip install --upgrade pip
```

Apple Silicon macOS 使用：

```bash
pip install -r requirements-py312-macos-arm64.lock
```

Linux 和 Docker 使用：

```bash
pip install -r requirements-py312-linux.lock
```

其他平台或不使用平台锁文件时：

```bash
pip install -r requirements.txt
```

`requirements.txt` 是依赖源定义，平台锁文件用于可复现安装。锁文件不要手工修改。

### 4. 安装前端

```bash
cd frontend
npm ci

cd ../manage_frontend
npm ci

cd ../miniprogram
pnpm install --strict-peer-dependencies=false
```

项目脚本会优先使用 Node 20。若本机 `node` 仍指向旧版本，请先切换 npm/nvm
环境，或确认 `node_modules/.bin/vite` 可由 Node 20 执行。小程序脚本会将
Node 24 切换到兼容的 Node 20/22。

## 配置

### 1. 创建配置文件

```bash
cp config.env.example config.env
```

Windows PowerShell：

```powershell
Copy-Item config.env.example config.env
```

`config.env` 已被忽略，禁止提交真实密钥、数据库密码或用户数据。

### 2. 配置模型网关

最小配置示例：

```dotenv
LLM_API_KEY=your_api_key
LLM_BASE_URL=https://open.bigmodel.cn/api/paas/v4/
DEFAULT_MODEL=glm-5.1
TEMPERATURE=0.7
MAX_TOKENS=1000
```

其他 OpenAI-compatible 示例：

```dotenv
# 通义千问
LLM_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
DEFAULT_MODEL=qwen-plus

# OpenAI
LLM_BASE_URL=https://api.openai.com/v1
DEFAULT_MODEL=gpt-4
```

当前主变量：

```text
LLM_API_KEY
LLM_BASE_URL
DEFAULT_MODEL
```

兼容旧变量：

```text
DEEPSEEK_API_KEY
DASHSCOPE_API_KEY
OPENAI_API_KEY
DEEPSEEK_BASE_URL
API_BASE_URL
```

新部署应优先使用主变量，不要同时在多个旧变量中配置不同密钥。

### 3. 配置 MySQL

```dotenv
DB_TYPE=mysql
USE_SQLITE=0
USE_SQLITE_FALLBACK=0
MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=your_mysql_password
MYSQL_DATABASE=emotional_chat
```

首次创建数据库：

```bash
mysql -u root -p -e \
  "CREATE DATABASE emotional_chat CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

执行迁移：

```bash
.venv312/bin/python scripts/db_manager.py init
```

已有数据库升级：

```bash
.venv312/bin/python scripts/db_manager.py upgrade
```

检查连接：

```bash
.venv312/bin/python scripts/db_manager.py check
```

默认不允许自动回退到空 SQLite。MySQL 暂时不可用时应修复连接，而不是依赖
静默回退，否则用户会误以为账号和历史丢失。

仅在隔离开发/测试中可显式使用 SQLite：

```dotenv
USE_SQLITE=1
SQLITE_PATH=./data/emotional_chat_local.db
USE_SQLITE_FALLBACK=0
```

### 4. 配置 JWT 与加密密钥

```dotenv
JWT_SECRET_KEY=<至少32位随机值>
DATA_ENCRYPTION_KEY=<至少32位且不同于JWT的随机值>
JWT_ALGORITHM=HS256
JWT_ACCESS_TOKEN_EXPIRE_MINUTES=15
JWT_REFRESH_TOKEN_EXPIRE_DAYS=30
AUTH_COOKIE_SECURE=0
```

生成随机值：

```bash
.venv312/bin/python -c "import secrets; print(secrets.token_urlsafe(48))"
```

生产环境必须：

- 使用 HTTPS。
- 设置 `ENVIRONMENT=production`。
- 设置 `AUTH_COOKIE_SECURE=1`。
- 使用两个不同且足够长的密钥。
- 禁止 `CORS_ALLOW_ALL=1`。

### 5. 配置 RAG Embedding

默认配置：

```dotenv
EMBEDDING_PROVIDER=local
EMBEDDING_MODEL=BAAI/bge-small-zh-v1.5
EMBEDDING_DEVICE=cpu
EMBEDDING_CACHE_DIR=./data/models
EMBEDDING_LOCAL_FILES_ONLY=1
ENABLE_RERANKER=0
```

首次下载模型：

```bash
HF_HUB_DISABLE_XET=1 HF_ENDPOINT=https://hf-mirror.com \
.venv312/bin/python -c \
'from huggingface_hub import snapshot_download; snapshot_download("BAAI/bge-small-zh-v1.5", cache_dir="./data/models")'
```

下载完成后建议保持 `EMBEDDING_LOCAL_FILES_ONLY=1`，避免运行阶段意外访问网络。

可选外部 Embedding：

```dotenv
EMBEDDING_PROVIDER=openai
EMBEDDING_API_KEY=your_embedding_api_key
EMBEDDING_BASE_URL=https://your-embedding-provider.example/v1
EMBEDDING_MODEL=text-embedding-v1
```

当前前端不依赖外部 CDN 加载核心 UI，但模型、天气、地图、Serper 等功能仍需
各自的上游服务。

### 6. 常用可选环境变量

| 领域 | 变量 | 默认/说明 |
| --- | --- | --- |
| 服务 | `HOST`、`PORT`、`DEBUG` | `0.0.0.0`、`8000`、`false` |
| CORS | `FRONTEND_ORIGINS` | 逗号分隔的额外允许来源 |
| CORS | `CORS_ALLOW_ALL` | 仅本地调试；生产必须为 `0` |
| 迁移 | `AUTO_RUN_MIGRATIONS` | 默认 `0`；Compose 生产入口可设 `1` |
| Redis | `REDIS_URL` | 可选缓存/跨进程能力 |
| 主动关怀 | `PROACTIVE_CARE_SCHEDULER_INTERVAL_SEC` | 默认 `60` 秒 |
| 记忆维护 | `MEMORY_MAINTENANCE_INTERVAL_SEC` | 默认 `21600` 秒 |
| 成长提醒 | `GROWTH_REMINDER_INTERVAL_SEC` | 默认 `60` 秒 |
| 认证 | `MFA_ISSUER` | TOTP 显示名称，默认“心屿” |
| 登录限流 | `LOGIN_RATE_LIMIT_ATTEMPTS` | 默认 5 次 |
| 聊天限流 | `CHAT_RATE_LIMIT_PER_MINUTE` | 默认每分钟 20 次 |
| 管理端 | `MANAGE_FRONTEND_URL` | 默认 `http://localhost:3001` |
| GitHub SSO | `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET` | 未配置时关闭 SSO |
| GitHub SSO | `GITHUB_REDIRECT_URI` | 默认 `http://localhost:8000/auth/sso/github/callback` |
| 邮件 | `SMTP_HOST`、`SMTP_PORT`、`SMTP_FROM` | 未配置时邮件通知不可用 |
| 短信 | `SMS_DELIVERY_WEBHOOK` | 未配置时短信通知不可用 |
| Web Push | `WEB_PUSH_VAPID_PUBLIC_KEY`、`WEB_PUSH_VAPID_PRIVATE_KEY` | 未配置时仅应用内通知 |
| 危机转接 | `CRISIS_HANDOFF_WEBHOOK` | 可选外部值班系统 |
| 天气 | `HEFENG_API_HOST`、`HEFENG_WEATHER_API_KEY` | 和风天气 |
| 地图 | `GAODE_API_KEY` | 高德 Web 服务 |
| 搜索 | `SERPER_API_KEY` | Google Serper |
| 新闻 | `NEWS_PROVIDER`、`NEWS_API_URL`、`NEWS_API_KEY` | 聚合数据填 `juhe` 和头条接口地址 |
| 新闻 | `GNEWS_API_KEY` | 可选 GNews Key |
| 新闻缓存 | `NEWS_CACHE_TTL_SECONDS` | 默认 `300` 秒 |
| Hermes | `HERMES_TOOLS_ENABLED` | 默认 `0` |
| Hermes | `HERMES_WEB_FETCH_ENABLED`、`HERMES_SHELL_ENABLED` | 默认 `0` |
| Hermes | `HERMES_WORKSPACE_ROOT` | 文件工具必须限制在明确目录 |
| LangSmith | `LANGCHAIN_TRACING_V2` | 默认 `false` |

完整变量和安全默认值以 [`config.env.example`](config.env.example) 为准。

## 启动

推荐使用三个终端，分别启动后端、用户端和管理端。小程序使用微信开发者工具
打开构建产物进行调试。

### 1. 启动后端

```bash
cd /path/to/emotional_chat
source .venv312/bin/activate
python run_backend.py
```

该入口会：

1. 检查核心依赖。
2. 按需执行数据库迁移。
3. 初始化或加载本地 Chroma 知识库。
4. 导入 `backend.app:app`。
5. 在 `http://127.0.0.1:8000` 启动 Uvicorn。

开发调试也可直接运行：

```bash
.venv312/bin/python -m uvicorn backend.app:app \
  --host 127.0.0.1 \
  --port 8000
```

直接使用 `uvicorn` 不会主动执行 `run_backend.py` 中的知识库初始化步骤。

### 2. 启动用户前端

```bash
cd frontend
npm start
```

默认地址：

```text
http://127.0.0.1:3000
```

### 3. 启动管理后台

```bash
cd manage_frontend
npm run dev
```

默认地址：

```text
http://localhost:3001
```

### 4. 启动微信小程序

```bash
cd miniprogram
pnpm dev:weapp
```

在微信开发者工具中导入 `miniprogram/`，读取 `dist/` 产物。开发 API 地址、
真机局域网调试、生产域名和微信合法域名配置详见
[`miniprogram/README.md`](miniprogram/README.md)。

### 5. 同时启动后端和用户端

根目录的 `main.py` 会同时启动后端和用户端：

```bash
.venv312/bin/python main.py
```

`main.py` 不启动管理后台。需要完整三端时仍应分别启动
`frontend` 和 `manage_frontend`。

## 访问地址

| 服务 | 地址 |
| --- | --- |
| 用户前台 | <http://127.0.0.1:3000> |
| 管理后台 | <http://localhost:3001> |
| 微信小程序 | 微信开发者工具导入 `miniprogram/` |
| 后端根接口 | <http://127.0.0.1:8000/> |
| 健康检查 | <http://127.0.0.1:8000/health> |
| Swagger UI | <http://127.0.0.1:8000/docs> |
| OpenAPI | <http://127.0.0.1:8000/openapi.json> |

## 前端 API 配置

用户端开发服务器默认通过 Vite 将 `/api` 代理到：

```text
http://127.0.0.1:8000
```

可选配置：

```dotenv
VITE_DEV_API_URL=/api
VITE_API_PROXY_TARGET=http://127.0.0.1:8000
VITE_API_URL=http://127.0.0.1:8000
```

旧的 `REACT_APP_API_URL` 仍兼容，但新配置优先使用 `VITE_API_URL`
或开发代理。

管理端默认请求 `/api-proxy`，由
[`manage_frontend/vite.config.ts`](manage_frontend/vite.config.ts)
代理到后端。若后端不在本机 `8000` 端口，需要同步修改代理目标或
`VITE_API_BASE_URL`。

## API 路由地图

以下路由来自当前 `backend/app.py` 的实际装配。可选路由只有在对应模块
导入成功和相关配置满足时注册。

| 前缀 | 能力 |
| --- | --- |
| `/auth` | 注册、登录、MFA、SSO、账户安全 |
| `/chat` | 普通聊天、SSE、附件、会话历史与删除 |
| `/memory` | 用户记忆、搜索、重要度、冲突与画像 |
| `/feedback` | 用户反馈和统计 |
| `/evaluation` | 自动评估、批量评估和人工校验 |
| `/api/emotion` | 情绪分析、趋势和报告 |
| `/api/personalization` | 角色模板和个性化配置 |
| `/api/rag` | 知识库初始化、上传、查询、搜索和治理 |
| `/safety` | 危机资源、事件、人工支持和队列 |
| `/privacy` | 同意、导出、注销和数据控制 |
| `/growth` | 情绪日历、成长计划、练习、提醒和时间线 |
| `/care` | 主动关怀、通知、Web Push 和任务 |
| `/news` | 分类新闻列表、缓存降级和新闻分类 |
| `/skills` | 技能目录、安装、执行和审计 |
| `/personal` | 今日首页、收藏、安全计划、联系人、备份和应用锁 |
| `/admin` | 用户、反馈、评估、RAG 和运维管理 |
| `/admin/insights` | 运营分析和模型成本 |
| `/admin/operations` | 审批、后台任务、配置回滚和 Kill Switch |
| `/enhanced-chat` | 可选增强聊天和洞察 |
| `/agent` | 可选 Agent 聊天、记忆、工具和回访 |
| `/hermes` | 可选受限工作区自动化 |
| `/ab-testing` | A/B 实验和结果 |
| `/multimodal` | 图片、音频、视频和 TTS 能力 |
| `/intent` | 意图检测、Prompt 构建和批处理 |
| `/performance` | 指标、缓存和优化配置 |
| `/streaming` | 另一套流式 HTTP/WebSocket API |
| `/health` | 数据库和关键运行状态 |

当前未由 `backend/app.py` 注册的历史前端入口包括 `/knowledge` 和
`/emotion-examples`，不能把它们当作可用 API。

## 数据库与本地数据

默认持久化路径：

| 路径 | 内容 |
| --- | --- |
| `data/` | SQLite、模型缓存、运行检查点等本地数据 |
| `chroma_db/` | Chroma 持久化向量库 |
| `uploads/` | 用户附件和生成文件，属于敏感数据 |
| `context_storage/` | 上下文优化数据 |
| `logs/`、`log/` | 运行日志 |

以下目录或文件不得提交：

```text
config.env
.venv*/
frontend/node_modules/
manage_frontend/node_modules/
frontend/build/
manage_frontend/dist/
data/
chroma_db/
uploads/
logs/
log/
```

数据库迁移使用 Alembic。新的 schema 变更应新增 revision，不修改已发布迁移。

## 测试与验证

### 后端单元测试

```bash
PYTHONUTF8=1 .venv312/bin/python -m pytest backend/tests/unit -q
```

当前验证结果：`203 passed`。

### 后端集成测试

```bash
PYTHONUTF8=1 .venv312/bin/python -m pytest backend/tests/integration -q
```

当前验证结果：`3 passed`。

### LangChain、RAG、Chroma、SSE 和模型网关专项

```bash
PYTHONUTF8=1 .venv312/bin/python -m pytest \
  backend/tests/unit/test_langchain_upgrade_compat.py \
  backend/tests/unit/test_rag_pipeline.py \
  backend/tests/unit/test_rag_embedding.py \
  backend/tests/unit/test_chat_streaming.py \
  backend/tests/unit/test_chat_stream_route.py \
  -q
```

### 前端类型检查和构建

```bash
cd frontend
npm run typecheck
npm run build

cd ../manage_frontend
npm run build

cd ../miniprogram
pnpm typecheck
pnpm test:unit
pnpm lint
pnpm build:weapp
```

当前验证结果：用户端类型检查和生产构建通过；管理端生产构建通过；小程序
TypeScript 检查、ESLint、解析器测试和微信小程序构建通过。

### 健康检查

```bash
curl http://127.0.0.1:8000/health
```

健康响应会返回数据库后端、连接状态、Chroma 索引和记忆系统状态。

## Docker

项目提供 Docker Compose，包含后端、MySQL、Redis、Nginx、Prometheus、
Grafana、Elasticsearch 和 Kibana。

```bash
docker compose --env-file config.env up -d --build
docker compose ps
```

Dockerfile 当前使用 Python 3.12 和
`requirements-py312-linux.lock`。Compose 不负责用户端和管理端的 React
开发服务器；生产部署应先构建静态文件并交给 Nginx 或独立静态服务器。

完整生产说明见
[`docs/生产部署指南.md`](docs/生产部署指南.md)。

## 依赖锁定

修改 `requirements.txt` 或 `pyproject.toml` 后，应重新生成对应平台锁文件：

```bash
uv pip compile requirements.txt \
  --python-version 3.12 \
  --python-platform aarch64-apple-darwin \
  -o requirements-py312-macos-arm64.lock

uv pip compile requirements.txt \
  --python-version 3.12 \
  --python-platform x86_64-manylinux_2_28 \
  -o requirements-py312-linux.lock
```

不要只在 `pyproject.toml` 中增加依赖而不更新 Docker 实际使用的锁文件。

## 常见问题

### MySQL 连接失败

- 确认 MySQL 服务已启动。
- 检查 `MYSQL_HOST`、`MYSQL_PORT`、用户名、密码和数据库名。
- 确认数据库已创建并执行迁移。
- 不要通过开启 `USE_SQLITE_FALLBACK=1` 掩盖配置错误。

### Node 版本过旧

使用 Node `20.19+`。仓库前端脚本会尝试从 nvm/Homebrew 路径查找 Node 20，
但建议在 shell 中直接激活正确的 Node 环境。

### RAG 模型无法加载

- 确认 `data/models` 中存在 BGE 模型缓存。
- 首次下载后可设置 `EMBEDDING_LOCAL_FILES_ONLY=1`。
- 若模型不可用，后端会降级到文本匹配模式，普通聊天仍可启动。

### 端口冲突

默认端口：

```text
8000  后端
3000  用户前端
3001  管理后台
```

可分别通过 `PORT`、Vite 配置和代理目标调整，但三个服务需要保持一致。

### LangSmith 403 或外部追踪错误

本地默认关闭：

```dotenv
LANGCHAIN_TRACING_V2=false
LANGCHAIN_ENDPOINT=
```

除非明确需要 LangSmith，不要配置追踪密钥。

## 安全边界

- 不把模型输出包装成诊断、处方或专业治疗结论。
- 不弱化自伤、自杀、暴力、危机或高风险意图识别。
- 不把真实对话、用户画像、记忆、附件、密钥或数据库凭据提交到 Git。
- 记忆、会话、情绪记录和向量数据必须按 `user_id`、`session_id` 隔离。
- URL、上传文件、Hermes 工作区和工具调用都是不可信输入。
- Hermes shell、网页和文件写入默认关闭。
- 上传附件使用重新生成的安全文件名，并限制类型、大小和生命周期。
- 生产环境禁止 `CORS_ALLOW_ALL=1` 和示例密钥。

安全策略资料位于
[`knowledge_base/organization_policy/crisis_intervention_protocol.md`](knowledge_base/organization_policy/crisis_intervention_protocol.md)。

## 延伸阅读

- [LangChain 1.x 升级说明](docs/LangChain1升级说明.md)
- [API 接口文档](docs/API接口文档.md)
- [生产部署指南](docs/生产部署指南.md)
- [安全、隐私与运行时增强](docs/安全隐私与运行时增强.md)
- [Agent 技术架构](docs/Agent技术架构完整指南.md)
- [记忆系统架构](docs/记忆系统架构.md)
- [RAG 实施步骤](docs/RAG实施步骤.md)
- [Windows 运行指南](docs/Windows运行指南.md)
- [数据库版本管理](docs/数据库版本管理.md)
- [版本迭代记录](docs/版本迭代记录.md)

## License

本项目采用 [MIT License](LICENSE)。
