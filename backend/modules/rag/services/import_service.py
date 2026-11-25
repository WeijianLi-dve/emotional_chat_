"""Staged PDF import: OCR -> segmentation review -> pending-review commit."""

from __future__ import annotations

import hashlib
import json
import re
import threading
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

from langchain_core.documents import Document

from backend.database import ContentSource, DatabaseManager
from backend.logging_config import get_logger
from backend.modules.rag.core.chunking_selector import ChunkingStrategySelector
from backend.modules.rag.core.knowledge_base import KnowledgeBaseManager
from backend.modules.rag.services.pdf_ocr import PdfOcrService
from config import PROJECT_ROOT, Config

logger = get_logger(__name__)


class RagImportService:
    """Persist staged imports outside the searchable vector collection."""

    def __init__(
        self,
        kb_manager: KnowledgeBaseManager,
        *,
        import_dir: Optional[str] = None,
        ocr_service: Optional[PdfOcrService] = None,
    ) -> None:
        self.kb_manager = kb_manager
        self.ocr_service = ocr_service or PdfOcrService()
        configured = import_dir or getattr(
            Config, "RAG_IMPORT_DIR", "./data/rag_imports"
        )
        path = Path(configured).expanduser()
        if not path.is_absolute():
            path = Path(PROJECT_ROOT) / path
        self.import_dir = path.resolve()
        self.import_dir.mkdir(parents=True, exist_ok=True)
        self.ttl_hours = max(1, int(getattr(Config, "RAG_IMPORT_TTL_HOURS", 24)))
        self._lock = threading.RLock()

    def create_import(
        self,
        pdf_path: Path,
        *,
        filename: str,
        settings: Dict[str, Any],
        created_by: str,
    ) -> Dict[str, Any]:
        with self._lock:
            self._cleanup_expired()
            ocr = self.ocr_service.inspect(pdf_path)
            if ocr.quality.get("status") != "passed":
                raise ValueError(
                    "PDF OCR 后有效正文不足，请检查扫描质量或先进行外部 OCR"
                )
            file_sha = self._sha256(pdf_path)
            source_id = self.kb_manager.governance.source_id(
                f"upload:{filename}:{file_sha[:16]}"
            )
            job = {
                "import_id": f"import_{uuid.uuid4().hex}",
                "status": "preview",
                "created_by": created_by,
                "created_at": datetime.utcnow().isoformat(),
                "expires_at": (
                    datetime.utcnow() + timedelta(hours=self.ttl_hours)
                ).isoformat(),
                "filename": filename,
                "title": Path(filename).stem,
                "file_sha256": file_sha,
                "source_id": source_id,
                "ocr_quality": ocr.quality,
                "warnings": ocr.warnings,
                "settings": self._normalize_settings(settings),
                "pages": [
                    {
                        "page_number": page.page_number,
                        "text": page.text,
                        "method": page.method,
                        "confidence": page.confidence,
                    }
                    for page in ocr.pages
                ],
            }
            job.update(self._build_chunks(job["pages"], job["settings"]))
            job.update(self._suggest_metadata(job["pages"]))
            self._save(job)
            return self._public_job(job)

    def get_import(self, import_id: str) -> Dict[str, Any]:
        with self._lock:
            job = self._load(import_id)
            return self._public_job(job)

    def rechunk(
        self,
        import_id: str,
        settings: Dict[str, Any],
    ) -> Dict[str, Any]:
        with self._lock:
            job = self._load(import_id)
            if job.get("status") == "committed":
                raise ValueError("该导入已经入库，不能重新切片")
            job["settings"] = self._normalize_settings(settings)
            job.update(self._build_chunks(job["pages"], job["settings"]))
            self._save(job)
            return self._public_job(job)

    def commit(
        self,
        import_id: str,
        *,
        reviewed: bool,
        category: str,
        tags: List[str],
        sensitivity: str,
        created_by: str,
    ) -> Dict[str, Any]:
        if not reviewed:
            raise ValueError("必须先核对 OCR 和切片结果")
        with self._lock:
            job = self._load(import_id)
            if job.get("status") == "committed":
                return self._public_job(job)
            if not self._job_can_commit(job):
                raise ValueError("OCR 或切片质量未通过，不能入库")
            chunks = job.get("chunks") or []
            documents = [
                Document(
                    page_content=item["content"],
                    metadata={
                        "source": job["filename"],
                        "original_filename": job["filename"],
                        "topic": job["title"],
                        "page": item.get("page"),
                        "chunk_id": index,
                        "import_id": import_id,
                        "ocr_method": self._ocr_method(job),
                    },
                )
                for index, item in enumerate(chunks)
            ]
            inserted = self.kb_manager.add_prepared_documents(
                documents,
                lifecycle_status="pending_review",
                category=category,
                sensitivity=sensitivity,
                tags=tags,
                source_id=job["source_id"],
            )
            self._register_content_source(
                source_id=job["source_id"],
                title=job["filename"],
                checksum=job["file_sha256"],
                created_by=created_by,
            )
            job["status"] = "committed"
            job["committed_at"] = datetime.utcnow().isoformat()
            job["inserted_chunks"] = inserted
            # The OCR text is no longer needed after vector insertion.
            job["pages"] = []
            job["chunks"] = [
                {
                    "chunk_id": item.get("chunk_id"),
                    "page": item.get("page"),
                    "char_count": item.get("char_count"),
                }
                for item in chunks
            ]
            self._save(job)
            return self._public_job(job)

    def cancel(self, import_id: str) -> None:
        with self._lock:
            path = self._job_path(import_id)
            if path.exists():
                path.unlink()

    def _build_chunks(
        self,
        pages: List[Dict[str, Any]],
        settings: Dict[str, Any],
    ) -> Dict[str, Any]:
        documents = []
        for page in pages:
            text = page.get("text") or ""
            if settings["preprocess_whitespace"]:
                text = re.sub(r"[ \t]+", " ", text)
                text = re.sub(r"\n{3,}", "\n\n", text)
            if settings["remove_urls"]:
                text = re.sub(r"https?://\S+|www\.\S+", " ", text)
                text = re.sub(
                    r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b",
                    " ",
                    text,
                )
            if not text.strip():
                continue
            documents.append(
                Document(
                    page_content=text.strip(),
                    metadata={"page": page.get("page_number")},
                )
            )
        strategy = settings["strategy"]
        selector = ChunkingStrategySelector(
            default_strategy=strategy,
            chunk_size=settings["chunk_size"],
            chunk_overlap=settings["chunk_overlap"],
        )
        chunks = selector.split_documents(
            documents,
            strategy=None if strategy == "auto" else strategy,
        )
        serialized = []
        filtered_dirty = 0
        for index, chunk in enumerate(chunks):
            content = chunk.page_content.strip()
            if not content or self._is_dirty_chunk(content):
                filtered_dirty += 1
                continue
            serialized.append(
                {
                    "chunk_id": index,
                    "page": (chunk.metadata or {}).get("page"),
                    "content": content,
                    "char_count": len(content),
                }
            )
        lengths = [item["char_count"] for item in serialized]
        tiny_count = sum(1 for length in lengths if length < 20)
        average = round(sum(lengths) / len(lengths), 1) if lengths else 0
        tiny_ratio = round(tiny_count / len(lengths), 4) if lengths else 1.0
        passed = bool(serialized) and average >= 40 and tiny_ratio <= 0.3
        return {
            "chunks": serialized,
            "chunk_quality": {
                "status": "passed" if passed else "failed",
                "chunk_count": len(serialized),
                "average_chars": average,
                "min_chars": min(lengths) if lengths else 0,
                "max_chars": max(lengths) if lengths else 0,
                "tiny_chunk_count": tiny_count,
                "tiny_chunk_ratio": tiny_ratio,
                "filtered_dirty_count": filtered_dirty,
            },
        }

    def _job_can_commit(self, job: Dict[str, Any]) -> bool:
        return (
            (job.get("ocr_quality") or {}).get("status") == "passed"
            and (job.get("chunk_quality") or {}).get("status") == "passed"
        )

    def _public_job(self, job: Dict[str, Any]) -> Dict[str, Any]:
        chunks = [
            {
                **item,
                "preview": str(item.get("content") or "")[:500],
            }
            for item in (job.get("chunks") or [])
        ]
        return {
            "import_id": job["import_id"],
            "status": job["status"],
            "filename": job["filename"],
            "title": job["title"],
            "source_id": job["source_id"],
            "ocr_quality": job["ocr_quality"],
            "chunk_quality": job["chunk_quality"],
            "settings": job["settings"],
            "suggested_category": job.get("suggested_category"),
            "suggested_tags": job.get("suggested_tags") or [],
            "suggested_sensitivity": job.get("suggested_sensitivity"),
            "warnings": job.get("warnings") or [],
            "chunks": chunks,
            "can_commit": self._job_can_commit(job),
            "created_at": job["created_at"],
            "expires_at": job["expires_at"],
            "committed_at": job.get("committed_at"),
        }

    @staticmethod
    def _normalize_settings(settings: Dict[str, Any]) -> Dict[str, Any]:
        strategy = str(settings.get("strategy") or "auto")
        if strategy not in {
            "auto",
            "recursive",
            "sentence",
            "structure",
            "dialogue",
            "small_big",
            "parent_child",
        }:
            strategy = "auto"
        return {
            "strategy": strategy,
            "chunk_size": max(100, min(2000, int(settings.get("chunk_size", 500)))),
            "chunk_overlap": max(
                0,
                min(
                    300,
                    int(settings.get("chunk_overlap", 50)),
                ),
            ),
            "preprocess_whitespace": bool(
                settings.get("preprocess_whitespace", True)
            ),
            "remove_urls": bool(settings.get("remove_urls", False)),
        }

    def _register_content_source(
        self,
        *,
        source_id: str,
        title: str,
        checksum: str,
        created_by: str,
    ) -> None:
        with DatabaseManager() as db:
            row = (
                db.db.query(ContentSource)
                .filter(ContentSource.source_id == source_id)
                .first()
            )
            if row:
                return
            db.db.add(
                ContentSource(
                    source_id=source_id,
                    title=title,
                    source_type="pdf",
                    checksum=checksum,
                    review_status="pending_review",
                    review_notes="由 OCR 导入流程自动登记，等待来源审核",
                    created_by=created_by,
                )
            )
            db.db.commit()

    def _load(self, import_id: str) -> Dict[str, Any]:
        path = self._job_path(import_id)
        if not path.exists():
            raise LookupError("导入任务不存在或已过期")
        job = json.loads(path.read_text(encoding="utf-8"))
        expires_at = datetime.fromisoformat(job["expires_at"])
        if expires_at <= datetime.utcnow() and job.get("status") != "committed":
            path.unlink(missing_ok=True)
            raise LookupError("导入任务已过期")
        return job

    def _save(self, job: Dict[str, Any]) -> None:
        self._job_path(job["import_id"]).write_text(
            json.dumps(job, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    def _job_path(self, import_id: str) -> Path:
        if not re.fullmatch(r"import_[a-f0-9]{32}", import_id or ""):
            raise ValueError("无效的导入 ID")
        return self.import_dir / f"{import_id}.json"

    def _cleanup_expired(self) -> None:
        now = datetime.utcnow()
        for path in self.import_dir.glob("import_*.json"):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                expires_at = datetime.fromisoformat(data["expires_at"])
                if expires_at <= now:
                    path.unlink(missing_ok=True)
            except Exception:
                continue

    @staticmethod
    def _sha256(path: Path) -> str:
        digest = hashlib.sha256()
        with path.open("rb") as handle:
            for block in iter(lambda: handle.read(1024 * 1024), b""):
                digest.update(block)
        return digest.hexdigest()

    @staticmethod
    def _ocr_method(job: Dict[str, Any]) -> str:
        methods = {
            page.get("method")
            for page in (job.get("pages") or [])
            if page.get("method")
        }
        if "rapidocr" in methods:
            return "rapidocr"
        return "pdf_text"

    def _suggest_metadata(
        self,
        pages: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        text = "\n".join(str(page.get("text") or "") for page in pages)
        tags = self.kb_manager.governance.infer_tags(text)
        self_help_tags = {
            "焦虑",
            "抑郁",
            "睡眠",
            "压力",
            "正念",
            "CBT",
            "运动",
        }
        category = (
            "self_help"
            if self_help_tags.intersection(tags)
            else "uploaded_reference"
        )
        return {
            "suggested_category": category,
            "suggested_tags": tags,
            "suggested_sensitivity": "internal",
        }

    @staticmethod
    def _is_dirty_chunk(content: str) -> bool:
        meaningful = re.findall(r"[\u4e00-\u9fffA-Za-z0-9]", content or "")
        minimum = max(
            6,
            int(getattr(Config, "RAG_MIN_CHUNK_MEANINGFUL_CHARS", 12)),
        )
        if len(meaningful) < minimum:
            return True
        stripped = re.sub(r"[\s\d._\-–—/\\|:：,，。.!！?？;；'\"“”‘’()（）[\]【】]+", "", content)
        return not stripped

