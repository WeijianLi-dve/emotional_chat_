"""Tests for staged OCR PDF ingestion."""

from pathlib import Path

import pytest

from backend.modules.rag.core.governance import KnowledgeGovernanceService
from backend.modules.rag.services.import_service import RagImportService
from backend.modules.rag.services.pdf_ocr import PdfOcrResult, PdfPageText


class FakeOcrService:
    def inspect(self, pdf_path: Path):
        text = (
            "调节情绪的第一种方式是缓慢呼吸。"
            "把注意力放在吸气、呼气和身体感觉上。"
        )
        return PdfOcrResult(
            pages=[
                PdfPageText(1, text * 4, "rapidocr", 0.96),
                PdfPageText(2, text * 4, "rapidocr", 0.95),
            ],
            quality={
                "status": "passed",
                "page_count": 2,
                "pages_with_text": 2,
                "ocr_page_count": 2,
                "meaningful_chars": len(text) * 8,
                "average_chars_per_page": len(text) * 4,
                "minimum_total_chars": 120,
                "minimum_text_pages": 1,
            },
            warnings=[],
        )


class FakeKnowledgeBase:
    def __init__(self):
        self.governance = KnowledgeGovernanceService()
        self.inserted = []

    def add_prepared_documents(self, documents, **metadata):
        self.inserted.extend(documents)
        self.last_metadata = metadata
        return len(documents)


def test_pdf_import_requires_ocr_and_chunk_review(tmp_path):
    pdf_path = tmp_path / "sample.pdf"
    pdf_path.write_bytes(b"%PDF-1.7\n")
    kb = FakeKnowledgeBase()
    service = RagImportService(
        kb,
        import_dir=str(tmp_path / "imports"),
        ocr_service=FakeOcrService(),
    )

    preview = service.create_import(
        pdf_path,
        filename="sample.pdf",
        settings={
            "strategy": "recursive",
            "chunk_size": 120,
            "chunk_overlap": 20,
        },
        created_by="admin",
    )

    assert preview["ocr_quality"]["status"] == "passed"
    assert preview["chunk_quality"]["status"] == "passed"
    assert preview["can_commit"] is True
    assert preview["chunks"]
    assert all(chunk["char_count"] >= 20 for chunk in preview["chunks"])

    with pytest.raises(ValueError, match="核对"):
        service.commit(
            preview["import_id"],
            reviewed=False,
            category="uploaded_reference",
            tags=["情绪调节"],
            sensitivity="internal",
            created_by="admin",
        )

    service._register_content_source = lambda **kwargs: None
    committed = service.commit(
        preview["import_id"],
        reviewed=True,
        category="uploaded_reference",
        tags=["情绪调节"],
        sensitivity="internal",
        created_by="admin",
    )

    assert committed["status"] == "committed"
    assert kb.inserted
    assert kb.last_metadata["lifecycle_status"] == "pending_review"


def test_pdf_import_rechunk_uses_custom_settings(tmp_path):
    pdf_path = tmp_path / "sample.pdf"
    pdf_path.write_bytes(b"%PDF-1.7\n")
    service = RagImportService(
        FakeKnowledgeBase(),
        import_dir=str(tmp_path / "imports"),
        ocr_service=FakeOcrService(),
    )
    preview = service.create_import(
        pdf_path,
        filename="sample.pdf",
        settings={"strategy": "recursive", "chunk_size": 500, "chunk_overlap": 50},
        created_by="admin",
    )

    updated = service.rechunk(
        preview["import_id"],
        {
            "strategy": "recursive",
            "chunk_size": 100,
            "chunk_overlap": 20,
        },
    )

    assert updated["settings"]["chunk_size"] == 100
    assert updated["chunk_quality"]["chunk_count"] >= preview["chunk_quality"]["chunk_count"]

