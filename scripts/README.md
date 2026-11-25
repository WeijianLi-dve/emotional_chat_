# 项目脚本

这里存放不属于应用运行时源码的一次性工具、维护命令和兼容入口。

项目默认使用 MySQL。`USE_SQLITE=1` 只用于隔离测试或临时开发，并且必须显式设置
`USE_SQLITE_FALLBACK=0`；不要在包含真实账号和历史的运行环境中依赖自动回退。

## 常用脚本

- `db_manager.py`：数据库迁移管理。
- `init_rag_knowledge.py`：初始化 RAG 知识库。
- `quick_start.py`：旧版全量初始化入口。
- `run_backend.ps1`：仅启动后端的 PowerShell 包装脚本。
- `start_services.sh` / `restart_services.sh`：Linux 运维脚本。
- `setup_macbook.sh`：macOS 环境初始化。
- `demo_agent.py`：Agent 演示。
- `simple_backend.py`：旧 Python 环境的兼容后端。
- `test_rag_eval.py`：RAG 手工评估脚本。
- `seed_demo_growth_plans.py`：为指定本地测试用户幂等创建两条成长计划和打卡，用于验证列表、看板与日历视图。
- `migrate_sqlite_users_to_mysql.py`：把旧 SQLite 的账号与密码哈希安全迁移到当前 MySQL；默认 dry-run，需显式 `--apply`。
- `migrate_sqlite_data_to_mysql.py`：合并旧 SQLite 的会话、消息、记忆、配置、成长、收藏和 A/B 数据到 MySQL；自动处理消息 ID 重映射，默认 dry-run。

所有命令都应从项目根目录执行，例如：

```bash
python scripts/db_manager.py current
python scripts/init_rag_knowledge.py
```

从旧 SQLite 迁移账号到 MySQL：

```bash
python scripts/migrate_sqlite_users_to_mysql.py
python scripts/migrate_sqlite_users_to_mysql.py --apply
```

若 MySQL 已经存在同名账号但密码哈希为空，可显式覆盖其认证字段：

```bash
python scripts/migrate_sqlite_users_to_mysql.py --overwrite-passwords --apply
```

合并全部业务数据：

```bash
python scripts/migrate_sqlite_data_to_mysql.py
python scripts/migrate_sqlite_data_to_mysql.py --apply
```

全量合并以 SQLite 作为业务数据源，但不会删除 MySQL 中切换后新增的记录。

## 示例脚本

演示代码统一位于 `scripts/examples/`。请从项目根目录运行，例如：

```bash
python scripts/examples/intent_recognition_demo.py
```

## 测试用户

创建或重置本地 `superAdmin`、`admin` 测试账号：

```bash
.venv/bin/python scripts/seed_test_users.py --reset-password
.venv/bin/python scripts/seed_demo_growth_plans.py --username admin
```

随机测试密码会写入 `data/test_users_credentials.txt`，文件权限为 `600`，
密码不会打印到终端。`data/` 已被 Git 忽略。
