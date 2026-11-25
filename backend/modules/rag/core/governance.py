"""Knowledge lifecycle, access policy, and citation metadata for RAG."""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

from langchain_core.documents import Document


APPROVED = "approved"
PENDING_REVIEW = "pending_review"
COLLECTED = "collected"
ARCHIVED = "archived"
REJECTED = "rejected"
LIFECYCLE_STATUSES = {
    COLLECTED,
    PENDING_REVIEW,
    APPROVED,
    ARCHIVED,
    REJECTED,
}

PUBLIC = "public"
INTERNAL = "internal"
PRIVATE = "private"


@dataclass(frozen=True)
class RAGAccessContext:
    """Resolved caller identity used to constrain knowledge retrieval."""

    user_id: str = "anonymous"
    role: str = "user"
    include_unpublished: bool = False
    allow_internal: bool = False
    allow_private: bool = False

    def __post_init__(self) -> None:
        privileged = self.role in {"admin", "super_admin"}
        if privileged:
            object.__setattr__(self, "include_unpublished", True)
            object.__setattr__(self, "allow_internal", True)
        if self.role == "super_admin":
            object.__setattr__(self, "allow_private", True)

    @property
    def cache_scope(self) -> str:
        return (
            f"{self.role}:"
            f"u{int(self.include_unpublished)}:"
            f"i{int(self.allow_internal)}:"
            f"p{int(self.allow_private)}"
        )


class KnowledgeGovernanceService:
    """Apply lifecycle defaults and enforce source visibility before ranking."""

    FOLDER_CATEGORIES = {
        "clinical_guidelines": "clinical_reference",
        "therapy_methods": "therapy_method",
        "self_help_tools": "self_help",
        "organization_policy": "organization_policy",
    }
    CATEGORY_POLICIES = {
        "临床指南": ("clinical_reference", INTERNAL, True),
        "clinical_reference": ("clinical_reference", INTERNAL, True),
        "治疗方法": ("therapy_method", PUBLIC, True),
        "therapy_method": ("therapy_method", PUBLIC, True),
        "自助工具": ("self_help", PUBLIC, True),
        "self_help": ("self_help", PUBLIC, True),
        "机构政策": ("organization_policy", INTERNAL, True),
        "organization_policy": ("organization_policy", INTERNAL, True),
    }
    INTERNAL_FOLDERS = {"clinical_guidelines", "organization_policy"}
    TAG_PATTERNS = {
        "焦虑": r"焦虑|紧张|惊恐",
        "抑郁": r"抑郁|低落|无望",
        "睡眠": r"睡眠|失眠|入睡",
        "压力": r"压力|倦怠|疲惫",
        "正念": r"正念|冥想|身体扫描",
        "CBT": r"认知行为|CBT|认知重构",
        "危机": r"自杀|自伤|危机|紧急",
        "人际关系": r"关系|伴侣|朋友|家人|同事",
        "运动": r"运动|散步|锻炼",
    }
    SEMANTIC_TAGS = set(TAG_PATTERNS) | {"情绪调节", "压力管理"}

    def default_metadata(
        self,
        *,
        source: str,
        content: str,
        category: Optional[str] = None,
        sensitivity: Optional[str] = None,
        lifecycle_status: Optional[str] = None,
        tags: Optional[Iterable[str]] = None,
        source_id: Optional[str] = None,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        normalized_source = str(source or "unknown")
        category_policy = self.CATEGORY_POLICIES.get(str(category or "").strip())
        if category_policy:
            inferred_category, inferred_sensitivity, trusted = category_policy
        else:
            inferred_category, inferred_sensitivity, trusted = (
                self._infer_source_policy(normalized_source)
            )
        resolved_category = category or inferred_category
        resolved_sensitivity = sensitivity or inferred_sensitivity
        resolved_status = lifecycle_status or (
            APPROVED if trusted else PENDING_REVIEW
        )
        if resolved_status not in LIFECYCLE_STATUSES:
            resolved_status = PENDING_REVIEW

        resolved_tags = self._normalize_tags(tags)
        if not resolved_tags:
            resolved_tags = self.infer_tags(content)

        timestamp = (now or datetime.utcnow()).isoformat()
        resolved_source_id = source_id or self.source_id(
            f"{normalized_source}:{resolved_category}"
        )
        return {
            "source": normalized_source,
            "source_id": resolved_source_id,
            "category": resolved_category,
            "tags": json.dumps(resolved_tags, ensure_ascii=False),
            "sensitivity": resolved_sensitivity,
            "lifecycle_status": resolved_status,
            "is_active": True,
            "collected_at": timestamp,
            "reviewed_at": timestamp if resolved_status == APPROVED else "",
            "archived_at": "",
            "governance_version": "1",
        }

    def enrich_documents(
        self,
        documents: List[Document],
        *,
        category: Optional[str] = None,
        sensitivity: Optional[str] = None,
        lifecycle_status: Optional[str] = None,
        tags: Optional[Iterable[str]] = None,
        source_id: Optional[str] = None,
    ) -> List[Document]:
        for document in documents:
            metadata = document.metadata or {}
            defaults = self.default_metadata(
                source=str(metadata.get("source") or "unknown"),
                content=document.page_content,
                category=metadata.get("category") or category,
                sensitivity=metadata.get("sensitivity") or sensitivity,
                lifecycle_status=metadata.get("lifecycle_status")
                or lifecycle_status,
                tags=tags,
                source_id=metadata.get("source_id") or source_id,
            )
            for key, value in defaults.items():
                metadata.setdefault(key, value)
            if not metadata.get("document_id"):
                metadata["document_id"] = self.document_id(
                    metadata.get("source_id"),
                    metadata.get("chunk_id"),
                    document.page_content,
                )
            metadata["citation_id"] = self.citation_id(
                metadata["document_id"], document.page_content
            )
            document.metadata = metadata
        return documents

    def can_retrieve(
        self,
        metadata: Dict[str, Any],
        access: RAGAccessContext,
        *,
        require_approved: bool = True,
    ) -> bool:
        status = str(metadata.get("lifecycle_status") or APPROVED)
        if status in {ARCHIVED, REJECTED}:
            return False
        if not bool(metadata.get("is_active", True)):
            return False
        if require_approved and status != APPROVED and not access.include_unpublished:
            return False

        expires_at = metadata.get("expires_at")
        if expires_at:
            try:
                expiry = datetime.fromisoformat(str(expires_at).replace("Z", "+00:00"))
                expiry = expiry.replace(tzinfo=None)
                if expiry <= datetime.utcnow():
                    return False
            except (TypeError, ValueError):
                return False

        sensitivity = str(metadata.get("sensitivity") or PUBLIC).lower()
        if sensitivity == INTERNAL:
            return access.allow_internal
        if sensitivity == PRIVATE:
            return access.allow_private
        return sensitivity in {"public", "normal"} or access.allow_private

    def filter_documents(
        self,
        documents: Iterable[Document],
        access: RAGAccessContext,
        *,
        require_approved: bool = True,
    ) -> List[Document]:
        return [
            document
            for document in documents
            if self.can_retrieve(
                document.metadata or {},
                access,
                require_approved=require_approved,
            )
        ]

    def access_filter(
        self,
        access: RAGAccessContext,
        *,
        require_approved: bool = True,
    ) -> Optional[Dict[str, Any]]:
        """Build a Chroma predicate after governance metadata has been backfilled."""
        clauses: List[Dict[str, Any]] = [{"is_active": True}]
        if require_approved and not access.include_unpublished:
            clauses.append({"lifecycle_status": APPROVED})

        sensitivities = [PUBLIC]
        if access.allow_internal:
            sensitivities.append(INTERNAL)
        if access.allow_private:
            sensitivities.append(PRIVATE)
        if len(sensitivities) == 1:
            clauses.append({"sensitivity": sensitivities[0]})
        else:
            clauses.append(
                {
                    "$or": [
                        {"sensitivity": value}
                        for value in sensitivities
                    ]
                }
            )
        if len(clauses) == 1:
            return clauses[0]
        return {"$and": clauses}

    def infer_tags(self, content: str) -> List[str]:
        tags = [
            label
            for label, pattern in self.TAG_PATTERNS.items()
            if re.search(pattern, content or "", re.IGNORECASE)
        ]
        return tags[:8]

    def citation_id(self, document_id: str, content: str) -> str:
        digest = hashlib.sha256(
            f"{document_id}:{content[:500]}".encode("utf-8")
        ).hexdigest()
        return f"rag_{digest[:12]}"

    def source_id(self, source: str) -> str:
        return "kb_" + hashlib.sha256(str(source).encode("utf-8")).hexdigest()[:16]

    def document_id(
        self,
        source_id: Optional[str],
        chunk_id: Any,
        content: str,
    ) -> str:
        digest = hashlib.sha256(
            f"{source_id or 'unknown'}:{chunk_id}:{content[:300]}".encode(
                "utf-8"
            )
        ).hexdigest()
        return f"doc_{digest[:20]}"

    def _infer_source_policy(self, source: str) -> tuple[str, str, bool]:
        normalized = source.replace("\\", "/")
        path = Path(normalized)
        folder = next(
            (
                name
                for name in self.FOLDER_CATEGORIES
                if f"/{name}/" in f"/{normalized}/"
            ),
            "",
        )
        if folder:
            sensitivity = (
                INTERNAL if folder in self.INTERNAL_FOLDERS else PUBLIC
            )
            return self.FOLDER_CATEGORIES[folder], sensitivity, True
        if (
            "knowledge_base" in normalized
            or source in {"内置知识库", "知识库文件"}
        ):
            return "general_support", PUBLIC, True
        if path.suffix.lower() in {".pdf", ".docx"}:
            return "uploaded_reference", INTERNAL, False
        return "unclassified", PUBLIC, False

    @staticmethod
    def _normalize_tags(tags: Optional[Iterable[str]]) -> List[str]:
        if not tags:
            return []
        result: List[str] = []
        for tag in tags:
            value = str(tag).strip()
            if (
                value in KnowledgeGovernanceService.SEMANTIC_TAGS
                and value not in result
            ):
                result.append(value[:30])
        return result[:12]

