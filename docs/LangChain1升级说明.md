# LangChain 1.x 与 Python 3.12 升级说明

## 版本边界

当前升级分支使用 Python 3.12.10。LangChain 1.5.x 不再支持 Python 3.10，
因此运行时、Dockerfile 和 CI 已统一到 Python 3.12。

关键依赖使用精确版本：

```text
langchain==1.5.2
langchain-core==1.8.5
langchain-openai==1.8.5
langchain-community==0.4.2
langchain-chroma==1.2.0
langchain-text-splitters==1.2.0
langchain-huggingface==1.3.0
langsmith==0.16.2
pydantic==2.14.4
openai==2.54.0
chromadb==1.5.9
```

`protobuf` 必须使用 5.x 或 7.x，不能继续锁定在 3.20.x，因为 ChromaDB 1.5 的
OpenTelemetry 依赖要求 `protobuf>=5`。

## Pydantic 兼容策略

业务 API 模型继续使用 Pydantic v1 语义，但导入路径改为：

```python
from pydantic.v1 import BaseModel, Field, validator
```

这允许 LangChain、ChromaDB 和 FastAPI 使用 Pydantic 2，同时保持现有请求校验、
`.dict()` 和 `class Config` 行为不变。后续如需使用原生 Pydantic 2 API，应作为
独立迁移处理。

FastAPI 0.125 对 `Optional[pydantic.v1.BaseModel] = Body(None)` 存在兼容问题，
可选请求体直接使用 `= None`，不要显式传入 `Body(None)`。

## LangChain 1.x 调整

- `RetrievalQA` 已从不含兼容层的 `langchain` 主包移除。RAG 链改为 LCEL：
  `RunnableParallel` + retriever + PromptTemplate + ChatOpenAI + StrOutputParser。
- `langchain.text_splitter` 改为 `langchain_text_splitters`。
- `HuggingFaceBgeEmbeddings` 改为 `langchain_huggingface.HuggingFaceEmbeddings`
  的本地子类，并保留 BGE 查询指令。
- ChatModel 统一使用 `.invoke()`；不再依赖 `.predict()`。
- Chroma 继续使用 `persist_directory` 和 `client_settings`，但必须用临时目录
  验证跨进程持久化，不能直接拿现有生产向量库做首次升级测试。

## 验证命令

```bash
pyenv local 3.12.10
python -m venv .venv312
source .venv312/bin/activate
pip install -r requirements-py312-macos-arm64.lock
pip install pytest pytest-asyncio

PYTHONUTF8=1 python -m pytest backend/tests/unit -q
PYTHONUTF8=1 python -m pytest backend/tests/integration -q
```

涉及 RAG、Chroma、SSE 或模型网关时，应同时运行：

```bash
python -m pytest \
  backend/tests/unit/test_langchain_upgrade_compat.py \
  backend/tests/unit/test_rag_pipeline.py \
  backend/tests/unit/test_rag_embedding.py \
  backend/tests/unit/test_chat_streaming.py \
  backend/tests/unit/test_chat_stream_route.py \
  -q
```

测试不调用真实付费模型。模型网关通过 `httpx.MockTransport` 验证自定义
`LLM_BASE_URL`、Bearer 认证和 OpenAI-compatible Chat Completions 请求。

仓库同时提供两个平台锁文件：

```text
requirements-py312-macos-arm64.lock
requirements-py312-linux.lock
```

本机 macOS ARM 可直接使用前者，Docker 和 CI 使用后者。两者均由
`requirements.txt` 解析生成；修改依赖源约束后应同时重新生成。
