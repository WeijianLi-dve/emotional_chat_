# 心屿微信小程序

这是心屿面向正式发布的 Taro + React + TypeScript 微信小程序。工程不依赖
HBuilderX，使用 Taro CLI 构建，产物由微信开发者工具打开。

## 当前范围

当前覆盖移动端核心陪伴、情绪照顾、成长计划、账户安全与数据控制闭环：

- 心屿账号登录与注册
- 短期访问令牌自动续期，刷新令牌轮换；退出、改密和停用会让旧凭证失效
- 文本聊天和 `/chat/stream` 流式回复
- “我这里/当前位置”天气查询会在发送前获取微信定位并传给后端
- 微信 `wx.login` 一键登录；后端未配置微信小程序 secret 时自动保留账号密码登录
- 停止生成、错误状态和多段 Markdown 的安全子集渲染
- 慢响应阶段提示、90 秒自动兜底、失败后保留已收到内容并支持重新回答
- 未完成回答会保存在本机，重新打开会话后可从断点继续生成并写回完整回答
- 用户消息和 AI 回答均支持整段复制，富文本内容也支持手动选择
- AI 回复允许在合适语境使用少量温和表情，严肃痛苦和危机话题保持克制
- AI 回复、用户问题和记忆正文中的 `http/https` 链接会显示为蓝色，
  通过小程序 `web-view` 打开
- 聊天页“我现在很难受”快捷入口，可直接进入倾听、稳定或下一步模式
- 非无痕对话会安全参考用户自己写下的安心计划，危机回复优先展示本人预设的应对步骤
- 编辑式语音输入：录音后调用后端语音识别并写入输入框
- 会话阶段回顾，以及从某条已保存回答创建新的对话分支
- 长会话只渲染最近 40 条，滚到顶部前可按游标加载更早消息，活动 DOM 上限为 80 条
- 聊天、情绪、我的三栏导航和定制图标
- 主包保留聊天、情绪、我的、登录和网页容器；低频个人功能按需加载到
  `subpackages/personal` 分包
- 情绪趋势、情绪分布、即时文字情绪分析和一分钟呼吸
- 每日情绪签到：感受、强度与一句话可写入成长记录，并回看最近记录
- 十四天情绪潮汐柱状图和“日历 + 每日情绪明信片”：当前自然年 1–12 月按需加载；
  点击日期或左右滑动内容时会请求当天详情接口，日历选中态同步更新，再以淡入方式
  展示当天的情绪、强度、记录与日记片段
- 即时情绪分析复用服务端危机识别，高风险内容优先展示求助资源
- 情绪一句话可直接带入聊天继续讨论
- 情绪记录保存后生成“练习、继续聊、查看安心计划”的下一步建议
- “我的”页展示今天的情绪、记录次数、成长打卡、待回看提醒和最近对话
- 自助照顾工具箱：双列练习卡片、选中详情置顶、呼吸/着陆/身体扫描/睡前缓冲/社交连接与情绪记录模板，支持练习计时、完成记录和悬浮回顶
- 安心计划：按当前账号保存个人预警信号、可做的应对步骤和安全环境安排，空内容不可保存，并显示保存状态与再次查看路径
- 继续最近对话和查看成长计划入口
- 会话记录通过聊天页右上角进入，支持服务端关键词搜索、切换、新建、改名、
  置顶、Markdown/JSON 导出和删除
- 无痕对话不写入会话、长期记忆或知识库，危机安全识别仍然生效
- 回答后的轻量反馈
- AI 回答完成后可立即收藏，也可取消收藏
- 独立收藏页支持按类型筛选、分页加载、复制内容、回到原对话和取消收藏
- 对话偏好支持按账号开启或关闭 AI 表情回复，安全风险话题仍保持克制
- 危机支持面板和紧急资源拨号
- 独立对话偏好页：陪伴方式、长期记忆开关
- 独立记忆空间页：记忆潮汐图、主题统计与筛选、关键词搜索、重要度、
  确认/被想起状态、长内容展开阅读；支持单条记忆确认、修改和删除
- 独立设置页：账号、隐私说明、版本和退出登录
- 独立账号安全页：应用锁 PIN、自动锁定时间、登录密码修改和二次验证状态
- 找回密码：请求重置凭证并通过令牌设置新密码
- 应用锁解锁与找回：支持 PIN 解锁，忘记后可通过密码或微信身份重置
- 数据与账号：按当前账号导出完整数据，密码账号或微信账号均可验证后永久注销
- 成长计划：创建、修改、暂停、恢复、归档、每日打卡和提醒设置
- 每周回顾：汇总近一周情绪记录、成长打卡和练习进度

附件、Agent、Skills、Hermes、RAG 管理、情绪报告仪表盘和自动评估不进入
本次移动端发布范围。它们仍保留在 Web/后端能力中。

## 技术结构

```text
miniprogram/
  src/pages/chat       聊天主流程
  src/pages/emotion    情绪趋势、即时分析和呼吸练习
  src/pages/profile    个人空间、今日状态和工具入口
  src/pages/login      现有心屿账号登录
  src/pages/webview    外部网页容器
  src/subpackages/personal 会话、偏好、记忆、收藏、自助照顾、安心计划和设置
  src/assets/tabbar    三组选中/未选中图标
  src/services         API、身份存储和微信流式传输
  src/components       消息、安全面板和隐私面板
  src/utils            SSE、增量 UTF-8 和安全 Markdown
```

流式回复使用微信 `wx.request` 的 `enableChunked` 与
`RequestTask.onChunkReceived`，不依赖浏览器 Fetch 或标准 `FormData`。
SSE 解析支持 JSON 和 UTF-8 被拆到多个网络 chunk 的情况。

## 环境要求

- Node.js 20 或 22
- 与 Node 版本兼容的 pnpm：Node 20 可配合 pnpm 10，Node 22 可配合 pnpm 11
- 微信开发者工具
- 一个可访问当前 FastAPI 后端的 HTTPS 域名，正式发布时必须配置微信
  request 合法域名

Node 24 会导致 Taro 4.3.3 使用的部分旧 SWC 绑定失败。项目脚本
`scripts/node20.sh` 会优先切换到本机 Node 20/22。

## 安装

```bash
cd miniprogram
pnpm install --strict-peer-dependencies=false
```

Taro 当前依赖树存在上游 peer 元数据问题，需要关闭严格 peer 检查。

## 配置 API

开发环境编辑 `.env.development`：

```dotenv
# 真机通过电脑局域网 IP 访问
TARO_APP_API_URL="http://192.168.1.20:8000"

# 开发者工具模拟器通过本机回环地址访问
TARO_APP_DEVTOOLS_API_URL="http://127.0.0.1:8000"
```

手机不能使用 `127.0.0.1`，该地址在手机上指向手机自身。真机预览时，手机与
电脑必须处于可互通的网络，后端必须监听 `HOST=0.0.0.0`。修改地址或切换到
另一个 Wi-Fi 后，需要重新构建、编译并生成新的预览二维码。微信开发者工具
中还需关闭“不校验合法域名”以便本地联调。

生产环境编辑 `.env.production`，换成真实 HTTPS 后端：

```dotenv
TARO_APP_API_URL="https://api.your-domain.example"
TARO_APP_ID="你的微信小程序 AppID"
```

不要提交真实域名凭据、模型密钥或用户数据。`project.config.json` 中默认
`appid` 固定为 `wx8ba795154c9fb51d`，三个环境文件也会生成相同 AppID，
无需在微信开发者工具中重复设置。

## 开发与构建

```bash
# 监听构建
pnpm dev:weapp

# 生产构建
pnpm build:weapp

# TypeScript 检查
pnpm typecheck

# SSE、UTF-8 与 Markdown 安全子集测试
pnpm test:unit

# ESLint
pnpm lint
```

构建输出在 `dist/`。在微信开发者工具中导入 `miniprogram/`，项目配置已经
将 `miniprogramRoot` 指向 `dist/`。

`dist/`、`node_modules/`、`.temp/` 都是生成物，不提交到仓库。

### Taro 运行时兼容

Taro 4.3.3 的小程序 Webpack 插件会把运行库内部的
`requestAnimationFrame`/`cancelAnimationFrame` 再次 Provide 到自身，
可能形成循环依赖并在基础库初始化时白屏，报
`Cannot access 'c' before initialization`。

`config/index.ts` 已关闭 Webpack prebundle、启用输出目录清理，并从
`providerPlugin` 中移除这两个自引用项。升级 Taro 后应先重新验证小程序
启动日志，再决定是否可以删除该兼容配置。

`project.config.json` 必须保留 `setting.es6=true`。Taro 产物会包含可选链
等现代语法；关闭微信开发者工具的 ES6 转译时，预览二维码阶段会报
`SyntaxError: Unexpected token .`。

## 后端契约

小程序直接复用当前 `backend.app:app` 的以下接口：

- `POST /auth/login`
- `POST /auth/register`
- `POST /auth/refresh`
- `POST /auth/password-reset/request`
- `POST /auth/password-reset/confirm`
- `POST /auth/change-password`
- `GET /auth/me`
- `POST /auth/logout`
- `POST /chat/stream`
- `GET /chat/users/{user_id}/sessions`
- `GET /chat/users/{user_id}/sessions/search`
- `GET /chat/sessions/{session_id}/history`
- `DELETE /chat/sessions/{session_id}`
- `POST /feedback/`
- `GET /personal/favorites`
- `POST /personal/favorites/toggle`
- `GET /memory/users/{user_id}/memories`
- `GET /memory/users/{user_id}/memories/page`
- `DELETE /memory/users/{user_id}/memories`
- `POST /growth/journal`
- `GET /growth/journal`
- `GET /growth/calendar`
- `GET /growth/calendar/day?date=YYYY-MM-DD`
- `GET /personal/dashboard`
- `GET /personal/safety-plan`
- `PUT /personal/safety-plan`
- `GET /growth/library`
- `POST /growth/library/{content_id}/practice`
- `GET /growth/plans`
- `POST /growth/plans`
- `PATCH /growth/plans/{plan_id}`
- `POST /growth/plans/{plan_id}/checkins`
- `POST /growth/plans/{plan_id}/reminder`
- `GET /growth/reminders`
- `GET /growth/reminders/due`
- `GET /growth/weekly-report`
- `POST /personal/app-lock/verify`
- `POST /personal/app-lock/reset`
- `GET /privacy/export`
- `DELETE /privacy/account`

所有用户数据和会话操作仍由后端 JWT 与归属校验保护。

## 已知边界

- 微信一键登录需要后端配置 `WECHAT_MINI_APP_ID` 和
  `WECHAT_MINI_APP_SECRET`；未配置时继续使用心屿账号密码登录。
- 小程序通过 `client_type=mini` 获取轮换刷新令牌并保存在本地；
  Web 继续使用 HttpOnly Refresh Cookie，两种客户端不会互相暴露令牌。
- 流式请求依赖较新的微信基础库。若真机不支持 chunk 回调，会显示明确错误，
  不会静默伪装成流式回复。
- 微信开发者工具默认使用模拟定位；真机首次查询本地天气时会请求位置授权。
  拒绝定位后，应直接在消息中写明城市，例如“成都今天天气”。
- 当前不提供附件、深度思考、Agent 和 Skills 入口。
- 语音输入依赖后端 `/multimodal/audio/transcribe` 和本地 Whisper 模型。
- 当前聊天流支持文字和温和表情，不包含 AI 图片生成能力；模型生成的 Markdown
  图片也不会绕过微信合法域名限制自动加载。
- `web-view` 网页需要在小程序后台配置业务域名；个人主体小程序不支持
  `web-view` 时，页面会提供复制链接的兜底。

## 发布前检查

1. 替换生产 API 地址和小程序 AppID。
2. 在微信公众平台配置 HTTPS request 合法域名。
3. iOS 与 Android 微信真机验证流式回复、取消、弱网和长会话滚动。
4. 验证用户 A 无法读取或删除用户 B 的会话和长期记忆。
5. 验证危机消息仍进入后端安全兜底，并显示支持面板。
6. 完成小程序隐私协议、用户数据说明和审核材料。
