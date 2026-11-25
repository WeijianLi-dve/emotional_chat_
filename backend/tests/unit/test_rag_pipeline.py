"""Tests for governed multi-stage RAG retrieval."""

from langchain_core.documents import Document

from backend.modules.rag.core.governance import (
    KnowledgeGovernanceService,
    RAGAccessContext,
)
from backend.modules.rag.core.query_cache import RagQueryCache
from backend.modules.rag.services.compliance_service import RAGComplianceService
from backend.modules.rag.services.retrieval_pipeline import RAGRetrievalPipeline
from config import Config


def _document(
    content: str,
    *,
    source: str,
    status: str = "approved",
    sensitivity: str = "public",
):
    governance = KnowledgeGovernanceService()
    metadata = {
        "source": source,
        "topic": source,
        "lifecycle_status": status,
        "sensitivity": sensitivity,
    }
    return governance.enrich_documents(
        [Document(page_content=content, metadata=metadata)]
    )[0]


class FakeKnowledgeBase:
    def __init__(self, vector, documents):
        self.vector = vector
        self.documents = documents
        self.vector_calls = 0
        self.keyword_calls = 0

    def ensure_governance_metadata(self):
        return 0

    def search_with_score(self, query, k=3, filter=None):
        self.vector_calls += 1
        return self.vector[:k]

    def get_documents(self, limit=1000, filter=None):
        self.keyword_calls += 1
        return self.documents[:limit]


class FakeDistiller:
    def invoke(self, prompt):
        return type(
            "Result",
            (),
            {
                "content": (
                    '{"used_ids":[2],"summary":'
                    '"优先从睡眠规律和睡前放松开始。[2]"}'
                )
            },
        )()


def test_governance_filters_unpublished_and_internal_sources():
    governance = KnowledgeGovernanceService()
    approved_public = _document(
        "公开的睡眠练习",
        source="knowledge_base/self_help_tools/sleep.md",
    )
    pending = _document(
        "尚未审核的上传材料",
        source="/tmp/upload.pdf",
        status="pending_review",
        sensitivity="internal",
    )
    internal = _document(
        "内部危机流程",
        source="knowledge_base/organization_policy/crisis.md",
        sensitivity="internal",
    )

    user_documents = governance.filter_documents(
        [approved_public, pending, internal],
        RAGAccessContext(user_id="alice", role="user"),
    )
    admin_documents = governance.filter_documents(
        [approved_public, pending, internal],
        RAGAccessContext(user_id="admin", role="admin"),
    )

    assert [item.page_content for item in user_documents] == ["公开的睡眠练习"]
    assert len(admin_documents) == 3


def test_legacy_builtin_categories_receive_approved_policy():
    governance = KnowledgeGovernanceService()
    therapy = governance.default_metadata(
        source="知识库文件",
        category="治疗方法",
        content="认知行为练习",
    )
    policy = governance.default_metadata(
        source="知识库文件",
        category="机构政策",
        content="危机处置流程",
    )

    assert therapy["lifecycle_status"] == "approved"
    assert therapy["sensitivity"] == "public"
    assert policy["lifecycle_status"] == "approved"
    assert policy["sensitivity"] == "internal"


def test_hybrid_retrieval_fuses_reranks_and_hits_cache(monkeypatch):
    public = _document(
        "失眠怎么办：固定起床时间并减少睡前屏幕使用。",
        source="knowledge_base/self_help_tools/sleep.md",
    )
    hidden = _document(
        "失眠怎么办：未审核材料也提到了睡眠。",
        source="/tmp/pending.pdf",
        status="pending_review",
        sensitivity="internal",
    )
    approved_second = _document(
        "失眠怎么办：白天规律运动也有助于改善睡眠。",
        source="knowledge_base/self_help_tools/exercise.md",
    )
    kb = FakeKnowledgeBase(
        vector=[(public, 0.15), (hidden, 0.1), (approved_second, 0.25)],
        documents=[hidden, public, approved_second],
    )
    monkeypatch.setattr(Config, "ENABLE_RERANKER", True)
    pipeline = RAGRetrievalPipeline(
        kb,
        cache=RagQueryCache(ttl_seconds=60, max_entries=8),
        reranker=lambda pairs: [0.9 - index * 0.4 for index, _ in enumerate(pairs)],
    )

    first = pipeline.search(
        "失眠怎么办",
        k=2,
        access=RAGAccessContext(user_id="alice", role="user"),
    )
    second = pipeline.search(
        "失眠怎么办",
        k=2,
        access=RAGAccessContext(user_id="alice", role="user"),
    )

    assert "固定起床时间" in first["results"][0]["content"]
    assert len(first["results"]) == 2
    assert first["retrieval"]["rerank_applied"] is True
    assert second["retrieval"]["cache_hit"] is True
    assert kb.vector_calls == 1
    assert kb.keyword_calls == 1


def test_llm_distillation_keeps_selected_sources(monkeypatch):
    monkeypatch.setattr(Config, "RAG_CONTEXT_MAX_CHARS", 600)
    first = _document(
        "睡眠卫生建议" + " 规律作息" * 220,
        source="knowledge_base/self_help_tools/sleep.md",
    )
    second = _document(
        "睡前进行缓慢呼吸练习" + " 放松练习" * 220,
        source="knowledge_base/self_help_tools/breathing.md",
    )
    kb = FakeKnowledgeBase(
        vector=[(first, 0.2), (second, 0.3)],
        documents=[first, second],
    )
    pipeline = RAGRetrievalPipeline(
        kb,
        llm=FakeDistiller(),
        cache=RagQueryCache(ttl_seconds=60, max_entries=8),
    )

    result = pipeline.search(
        "晚上睡不着怎么办",
        k=2,
        access=RAGAccessContext(user_id="alice", role="user"),
    )

    assert result["retrieval"]["distillation"]["method"] == "llm"
    assert len(result["results"]) == 1
    assert "睡前进行缓慢呼吸" in result["results"][0]["content"]
    assert "睡眠规律" in result["context_text"]


def test_compliance_blocks_diagnosis_and_prescription():
    service = RAGComplianceService()
    result = service.review_answer(
        "你已经确诊抑郁症，可以自行停药并每天服用20mg。"
    )

    assert result.safe is False
    assert "diagnosis" in result.reasons
    assert "prescription" in result.reasons
    assert "不能根据聊天内容为你作出诊断" in result.replacement

