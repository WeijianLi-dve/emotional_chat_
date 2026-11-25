"""Regression tests for explainable memory retrieval and UTC serialization."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import Base, MemoryItem
from backend.memory_extractor import MemoryExtractor
from backend.memory_manager import MemoryManager
from backend.services import memory_knowledge_graph_service as graph_module
from backend.services.memory_knowledge_graph_service import MemoryKnowledgeGraphService
from backend.utils.datetime_utils import utc_isoformat
from backend.utils.temporal_resolver import memory_temporal_note


class FakeMemoryCollection:
    def query(self, **kwargs):
        now = datetime.now(timezone.utc).isoformat()
        return {
            "ids": [["old_unrelated", "book_related"]],
            "documents": [["用户明天需要加班和讨论工作压力。", "用户喜欢路遥的《人生》，想继续讨论这本书。"]],
            "metadatas": [
                [
                    {
                        "type": "event",
                        "importance": 1.0,
                        "timestamp": now,
                        "emotion": "anxious",
                        "intensity": 8,
                    },
                    {
                        "type": "preference",
                        "importance": 0.35,
                        "timestamp": now,
                        "emotion": "neutral",
                        "intensity": 3,
                    },
                ]
            ],
            "distances": [[0.4, 0.5]],
        }


def test_memory_retrieval_requires_topic_evidence_not_only_vector_score():
    manager = MemoryManager.__new__(MemoryManager)
    manager.memory_collection = FakeMemoryCollection()

    memories = manager.retrieve_memories(
        "alice",
        "你怎么看待路遥《人生》里的选择？",
        n_results=2,
        days_limit=30,
        min_importance=0.2,
    )

    assert [item["id"] for item in memories] == ["book_related"]
    assert memories[0]["lexical_hits"]


def test_stable_interest_is_extracted_but_generic_book_question_is_not():
    extractor = MemoryExtractor.__new__(MemoryExtractor)
    extractor.client = None

    assert extractor.should_extract_memory(
        "你知道路遥的《人生》吗？你读过吗",
        "grateful",
        3.5,
    ) is False
    assert extractor.should_extract_memory(
        "我最近在读路遥的《人生》，很喜欢这本书",
        "grateful",
        3.5,
    ) is True

    memories = extractor.extract_memories(
        "我最近在读路遥的《人生》，很喜欢这本书",
        "这本书确实值得慢慢读。",
        "grateful",
        3.5,
    )
    assert any(item["type"] == "preference" for item in memories)


def test_utc_serialization_and_local_temporal_note():
    stored = datetime(2026, 11, 20, 11, 20)
    serialized = utc_isoformat(stored)
    assert serialized == "2026-11-20T11:20:00Z"

    note = memory_temporal_note(
        "用户明天周六需要加班",
        serialized,
        now=datetime(2026, 11, 23, 14, 0),
    )
    assert "记录于 2026年11月20日 星期五" in note
    assert "2026年11月21日 星期六" in note


def test_memory_graph_can_scope_nodes_to_recent_or_related(tmp_path, monkeypatch):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'graph.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=engine,
    )
    now = datetime.utcnow()
    with session_factory() as db:
        db.add_all(
            [
                MemoryItem(
                    memory_id="memory_old",
                    user_id="alice",
                    content="旧的工作压力",
                    summary="旧的工作压力",
                    memory_type="concern",
                    is_active=True,
                    created_at=now - timedelta(days=10),
                ),
                MemoryItem(
                    memory_id="memory_book",
                    user_id="alice",
                    content="喜欢路遥作品",
                    summary="喜欢路遥作品",
                    memory_type="preference",
                    is_active=True,
                    created_at=now - timedelta(days=1),
                ),
            ]
        )
        db.commit()

    class TestDatabaseManager:
        def __init__(self):
            self.db = session_factory()

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc_val, exc_tb):
            self.db.close()

    monkeypatch.setattr(
        graph_module,
        "DatabaseManager",
        TestDatabaseManager,
    )
    service = MemoryKnowledgeGraphService()

    recent = service.build("alice", scope="recent_7d")
    related = service.build(
        "alice",
        scope="related",
        context_query="路遥",
        memory_ids=["memory_book"],
    )

    assert [node["id"] for node in recent["nodes"]] == ["memory_book"]
    assert [node["id"] for node in related["nodes"]] == ["memory_book"]
    assert related["nodes"][0]["created_at"].endswith("Z")
