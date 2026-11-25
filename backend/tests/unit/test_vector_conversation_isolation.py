"""Conversation vector operations must always carry user ownership."""

import pytest

from backend.vector_store import VectorStore


class FakeCollection:
    def __init__(self):
        self.added = None
        self.query_kwargs = None

    def add(self, **kwargs):
        self.added = kwargs

    def query(self, **kwargs):
        self.query_kwargs = kwargs
        return {"documents": [[]], "metadatas": [[]], "ids": [[]]}


def test_conversation_vectors_store_owner_and_search_with_owner_filter():
    store = VectorStore.__new__(VectorStore)
    store.conversation_collection = FakeCollection()

    store.add_conversation(
        session_id="session-1",
        user_id="alice",
        message="hello",
        response="hi",
    )
    assert store.conversation_collection.added["metadatas"][0]["user_id"] == (
        "alice"
    )

    store.search_similar_conversations("hello", user_id="alice")
    assert store.conversation_collection.query_kwargs["where"] == {
        "user_id": "alice"
    }


def test_conversation_vector_operations_reject_missing_owner():
    store = VectorStore.__new__(VectorStore)
    store.conversation_collection = FakeCollection()

    with pytest.raises(ValueError):
        store.add_conversation(
            session_id="session-1",
            user_id="",
            message="hello",
            response="hi",
        )
    with pytest.raises(ValueError):
        store.search_similar_conversations("hello", user_id="")
