"""Tests for the RAG embedding backend selection."""

from backend.modules.rag.core import knowledge_base


def _clear_embedding_cache():
    knowledge_base._load_local_embeddings_cached.cache_clear()


def test_local_embedding_uses_cached_model(monkeypatch, tmp_path):
    _clear_embedding_cache()
    calls = {}

    def fake_snapshot_download(**kwargs):
        calls["snapshot"] = kwargs
        return str(tmp_path / "snapshot")

    class FakeEmbeddings:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    monkeypatch.setattr(knowledge_base, "snapshot_download", fake_snapshot_download)
    monkeypatch.setattr(knowledge_base, "HuggingFaceBgeEmbeddings", FakeEmbeddings)

    embeddings = knowledge_base.build_knowledge_embeddings(
        provider="local",
        model_name="example/test-model",
        cache_dir=str(tmp_path),
        device="cpu",
        local_files_only=True,
        query_instruction="query instruction",
    )

    assert isinstance(embeddings, FakeEmbeddings)
    assert calls["snapshot"] == {
        "repo_id": "example/test-model",
        "cache_dir": str(tmp_path),
        "local_files_only": True,
    }
    assert embeddings.kwargs["model_kwargs"] == {
        "device": "cpu",
        "local_files_only": True,
    }
    assert embeddings.kwargs["encode_kwargs"] == {"normalize_embeddings": True}


def test_missing_local_embedding_falls_back_to_text_mode(monkeypatch, tmp_path):
    _clear_embedding_cache()

    def missing_snapshot_download(**kwargs):
        raise OSError("model not cached")

    monkeypatch.setattr(
        knowledge_base,
        "snapshot_download",
        missing_snapshot_download,
    )

    embeddings = knowledge_base.build_knowledge_embeddings(
        provider="local",
        model_name="example/missing-model",
        cache_dir=str(tmp_path),
        local_files_only=True,
    )

    assert embeddings is None


def test_text_mode_does_not_load_a_model(monkeypatch):
    _clear_embedding_cache()

    def unexpected_download(**kwargs):
        raise AssertionError("text mode must not download an embedding model")

    monkeypatch.setattr(
        knowledge_base,
        "snapshot_download",
        unexpected_download,
    )

    assert knowledge_base.build_knowledge_embeddings(provider="none") is None


def test_knowledge_base_uses_persistent_chroma_settings(monkeypatch, tmp_path):
    class FakeChromaSettings:
        def __init__(self, **kwargs):
            self.__dict__.update(kwargs)

    monkeypatch.setattr(
        knowledge_base,
        "build_knowledge_embeddings",
        lambda: None,
    )
    monkeypatch.setattr(knowledge_base, "ChromaSettings", FakeChromaSettings)

    manager = knowledge_base.KnowledgeBaseManager(
        persist_directory=str(tmp_path / "knowledge")
    )

    assert manager.chroma_client_settings.is_persistent is True
    assert manager.chroma_client_settings.persist_directory == manager.persist_directory
