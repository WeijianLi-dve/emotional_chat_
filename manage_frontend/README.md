# 心屿管理控制台

独立管理端，技术栈：

- React 18 + TypeScript
- Vite 5
- Ant Design 5
- TailwindCSS 3

## 登录边界

管理端没有注册入口，只调用：

```text
POST /auth/admin/login
```

只有 `admin` 和 `super_admin` 角色可以登录，普通用户账号会被后端拒绝。

## RBAC

### admin

- 查看运营总览、用户、反馈、评估、危机队列
- 启用/停用普通用户
- 处理危机事件和用户反馈
- 创建和停用 A/B 实验
- 初始化知识库
- PDF 上传、本地 OCR、正文质量检查、分片设置和切片核对
- OCR/切片核对完成后进入待审核，由超级管理员发布
- 登记和审核知识内容来源
- 管理质量评估基准并运行回归
- 触发危机事件外部通知和值班转接
- 查看工具与技能、系统运行和工具审计
- 管理工具缓存

### super_admin

包含 `admin` 的全部权限，并额外拥有：

- 修改用户角色
- 管理、停用管理员和超级管理员
- 重置知识库
- 查看技能与全量安全审计
- 审核知识内容来源
- 修改系统性能配置

## 新增页面

- 数据洞察：用户情绪趋势、运营漏斗、风险热力图和模型成本看板
- 账户安全：TOTP MFA、恢复码和 GitHub SSO 状态
- 反馈与评估：固定评估集、RAG 幻觉检测、Prompt 回归、红队和安全基准
- RAG 知识库：新增内容来源、许可证、版本和审核治理
- 安全审计：新增外部通知投递记录
- 系统运行：后台记忆维护任务可查看状态并手动触发

前端路由权限、菜单显示、按钮权限和后端 `require_roles` 会同时校验。

## 本地运行

```bash
cd manage_frontend
cp .env.example .env.local
npm install
npm run dev
```

默认端口：http://localhost:3001

Vite 会把 `/api-proxy` 转发到 `http://127.0.0.1:8000`。

生产构建：

```bash
npm run build
```
