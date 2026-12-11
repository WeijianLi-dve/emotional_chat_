"""Pagination and owner isolation for the mini-program memory manager."""

import asyncio
from datetime import datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import Base, MemoryItem
from backend.services import memory_service as memory_module
from backend.services.memory_service import MemoryService


@pytest.fixture()
def memory_page_service(tmp_path, monkeypatch):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'memory-page.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=engine,
    )

    class TestDatabaseManager:
        def __init__(self):
            self.db = session_factory()

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc_val, exc_tb):
            self.db.close()

    monkeypatch.setattr(
        memory_module,
        "DatabaseManager",
        TestDatabaseManager,
    )
    service = MemoryService.__new__(MemoryService)
    now = datetime.utcnow()
    with session_factory() as db:
        for index in range(7):
            db.add(
                MemoryItem(
                    memory_id=f"alice-{index}",
                    user_id="alice",
                    session_id="session-alice",
                    content=f"喜欢散步 {index}",
                    summary=f"散步摘要 {index}",
                    memory_type="preference" if index % 2 else "event",
                    importance=index / 10,
                    is_active=True,
                    user_confirmed=index % 2 == 0,
                    created_at=now,
                )
            )
        db.add(
            MemoryItem(
                memory_id="bob-only",
                user_id="bob",
                session_id="session-bob",
                content="Bob 的私密记忆",
                summary="Bob",
                memory_type="concern",
                importance=1,
                is_active=True,
                created_at=now,
            )
        )
        db.commit()
    return service


def test_memory_page_is_paginated_and_user_scoped(memory_page_service):
    first = asyncio.run(
        memory_page_service.get_user_memories_page(
            "alice",
            limit=3,
            offset=0,
        )
    )
    second = asyncio.run(
        memory_page_service.get_user_memories_page(
            "alice",
            limit=3,
            offset=3,
        )
    )

    assert first["total"] == 7
    assert first["has_more"] is True
    assert first["next_offset"] == 3
    assert len(first["memories"]) == 3
    assert len(second["memories"]) == 3
    assert {item["id"] for item in first["memories"]}.isdisjoint(
        {item["id"] for item in second["memories"]}
    )
    assert all(item["id"] != "bob-only" for item in first["memories"])


def test_memory_page_filters_and_searches_server_side(memory_page_service):
    result = asyncio.run(
        memory_page_service.get_user_memories_page(
            "alice",
            memory_type="preference",
            query="散步",
            limit=20,
            offset=0,
        )
    )

    assert result["total"] == 3
    assert result["type_counts"] == {"event": 4, "preference": 3}
    assert all(item["type"] == "preference" for item in result["memories"])
    assert all("散步" in item["content"] for item in result["memories"])
