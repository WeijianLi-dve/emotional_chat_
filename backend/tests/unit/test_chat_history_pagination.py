"""Cursor pagination keeps large chat histories bounded and deterministic."""

import uuid

import pytest

from backend.database import DatabaseManager, create_tables
from backend.services.chat_service import ChatService


@pytest.mark.asyncio
async def test_session_history_uses_before_id_cursor():
    create_tables()
    session_id = f"history-page-{uuid.uuid4().hex}"
    user_id = "pagination-user"

    with DatabaseManager() as db:
        db.create_session(session_id, user_id)
        for index in range(5):
            db.save_message(
                session_id=session_id,
                user_id=user_id,
                role="user" if index % 2 == 0 else "assistant",
                content=f"第 {index + 1} 条",
            )

    service = ChatService.__new__(ChatService)
    first_page = await service.get_session_history(session_id, limit=2)
    first_ids = [item["id"] for item in first_page["messages"]]

    assert first_page["total"] == 5
    assert first_page["has_more"] is True
    assert len(first_ids) == 2
    assert first_ids == sorted(first_ids, reverse=True)

    second_page = await service.get_session_history(
        session_id,
        limit=2,
        before_id=first_page["next_before_id"],
    )
    second_ids = [item["id"] for item in second_page["messages"]]

    assert second_page["has_more"] is True
    assert max(second_ids) < min(first_ids)

    final_page = await service.get_session_history(
        session_id,
        limit=2,
        before_id=second_page["next_before_id"],
    )

    assert final_page["total"] == 5
    assert final_page["has_more"] is False
    assert len(final_page["messages"]) == 1
    assert final_page["messages"][0]["id"] < min(second_ids)
