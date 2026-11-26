"""Regression coverage for the Python 3.12 LangChain 1.x upgrade."""

import httpx
import pydantic
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_chroma import Chroma
from langchain_core.documents import Document
from langchain_core.prompts import PromptTemplate
from langchain_core.runnables import RunnableLambda
from pydantic.v1 import BaseModel as PydanticV1BaseModel
from pydantic.v1 import ValidationError as PydanticV1ValidationError

from backend.models import ChatRequest
from backend.modules.llm.harness import try_create_chat_openai
from backend.modules.rag.services.rag_service import RAGService
from config import Config


def test_business_models_use_pydantic_v1_compatibility_namespace():
    assert pydantic.VERSION.startswith("2.")
    assert issubclass(ChatRequest, PydanticV1BaseModel)

    request = ChatRequest(
        message="我有点焦虑",
        user_id="alice",
        latitude=31.2,
        longitude=121.5,
        model_strategy="FAST",
    )
    assert request.model_strategy == "fast"

    with pytest.raises(PydanticV1ValidationError):
        ChatRequest(message="测试", latitude=31.2)


def test_fastapi_accepts_pydantic_v1_compatibility_model():
    app = FastAPI()

    @app.post("/echo")
    def echo(payload: ChatRequest):
        return {"message": payload.message}

    with TestClient(app) as client:
        response = client.post(
            "/echo",
            json={"message": "你好", "user_id": "alice"},
        )

    assert response.status_code == 200
    assert response.json() == {"message": "你好"}
    assert "/echo" in app.openapi()["paths"]


def test_rag_chain_uses_current_lcel_api():
    documents = [
        Document(
            page_content="固定起床时间有助于改善睡眠。",
            metadata={"source": "sleep.md", "citation_id": "1"},
        )
    ]

    class FakeKnowledgeBase:
        def get_retriever(self, search_kwargs):
            assert search_kwargs == {"k": 2}
            return RunnableLambda(lambda _query: documents)

    def fake_model(prompt):
        return f"answer using {prompt.to_string()}"

    service = RAGService.__new__(RAGService)
    service.kb_manager = FakeKnowledgeBase()
    service.llm = RunnableLambda(fake_model)
    service.prompt_template = PromptTemplate.from_template("资料：{context}\n问题：{question}")

    result = service.create_qa_chain(search_k=2).invoke("失眠怎么办")

    assert "固定起床时间" in result
    assert "失眠怎么办" in result


class _DeterministicEmbeddings:
    @staticmethod
    def _vector(text: str) -> list[float]:
        return [
            float(text.count("睡眠")),
            float(text.count("呼吸")),
            float(text.count("工作")),
        ]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._vector(text) for text in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._vector(text)


def test_chroma_persists_across_reopen(tmp_path):
    persist_directory = tmp_path / "chroma-persist"
    embeddings = _DeterministicEmbeddings()
    documents = [
        Document(page_content="睡眠规律", metadata={"source": "sleep.md"}),
        Document(page_content="呼吸练习", metadata={"source": "breath.md"}),
    ]

    store = Chroma.from_documents(
        documents=documents,
        embedding=embeddings,
        ids=["doc-sleep", "doc-breath"],
        collection_name="upgrade-compat",
        persist_directory=str(persist_directory),
    )
    assert len(store.get()["ids"]) == 2

    reopened = Chroma(
        collection_name="upgrade-compat",
        embedding_function=embeddings,
        persist_directory=str(persist_directory),
    )
    matches = reopened.similarity_search("睡眠", k=1)

    assert len(matches) == 1
    assert matches[0].page_content == "睡眠规律"
    assert len(reopened.get()["ids"]) == 2


def test_chat_openai_uses_custom_gateway(monkeypatch):
    monkeypatch.setattr(Config, "LLM_API_KEY", "test-key")
    monkeypatch.setattr(Config, "LLM_BASE_URL", "https://gateway.example/v1")
    monkeypatch.setattr(Config, "DEFAULT_MODEL", "gateway-model")
    captured: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["authorization"] = request.headers.get("authorization", "")
        return httpx.Response(
            200,
            json={
                "id": "chatcmpl-test",
                "object": "chat.completion",
                "created": 0,
                "model": "gateway-model",
                "choices": [
                    {
                        "index": 0,
                        "message": {"role": "assistant", "content": "网关正常"},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {
                    "prompt_tokens": 1,
                    "completion_tokens": 2,
                    "total_tokens": 3,
                },
            },
        )

    http_client = httpx.Client(transport=httpx.MockTransport(handler))
    llm = try_create_chat_openai(
        temperature=0,
        http_client=http_client,
    )

    assert llm is not None
    response = llm.invoke("ping")
    http_client.close()

    assert response.content == "网关正常"
    assert captured["url"].startswith("https://gateway.example/v1")
    assert captured["url"].endswith("/chat/completions")
    assert captured["authorization"] == "Bearer test-key"
