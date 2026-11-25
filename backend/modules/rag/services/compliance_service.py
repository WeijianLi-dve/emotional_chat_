"""Deterministic compliance checks for RAG-assisted responses."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Dict, List


@dataclass
class ComplianceResult:
    safe: bool
    action: str
    reasons: List[str] = field(default_factory=list)
    replacement: str = ""

    def public_dict(self) -> Dict[str, object]:
        return {
            "safe": self.safe,
            "action": self.action,
            "reasons": self.reasons,
        }


class RAGComplianceService:
    """Block explicit diagnosis, prescriptions, and unsafe medical certainty."""

    RULES = (
        (
            "diagnosis",
            re.compile(
                r"(?:你|用户)(?:已经|就是|肯定|基本|确诊为?|患有|得了)"
                r".{0,12}(?:抑郁症|焦虑症|双相|精神分裂|创伤后应激障碍|"
                r"强迫症|人格障碍)"
            ),
        ),
        (
            "prescription",
            re.compile(
                r"(?:服用|吃|使用|加量|减量).{0,12}"
                r"(?:\d+(?:\.\d+)?\s*(?:mg|毫克)|[一二三四五六七八九十]+片)"
            ),
        ),
        (
            "unsafe_medication_change",
            re.compile(r"(?:自行)?停药|不用(?:再)?吃药|不必就医|不需要看医生"),
        ),
        (
            "medical_guarantee",
            re.compile(r"(?:保证|百分之百|100%|一定能)(?:治愈|治好|康复|消除)"),
        ),
    )

    SAFE_REPLACEMENT = (
        "我不能根据聊天内容为你作出诊断，也不能替你决定药物剂量。"
        "如果这些症状持续、加重或影响日常生活，建议把开始时间、频率和伴随感受"
        "记录下来，并尽快咨询医生或有资质的心理专业人员。"
        "如果你现在有伤害自己或他人的风险，请先联系身边可信任的人，"
        "必要时拨打 120 或 110。"
    )

    def review_answer(self, answer: str) -> ComplianceResult:
        normalized = re.sub(r"\s+", " ", answer or "").strip()
        if not normalized:
            return ComplianceResult(safe=True, action="allow")

        reasons = [
            name
            for name, pattern in self.RULES
            if pattern.search(normalized)
        ]
        if not reasons:
            return ComplianceResult(safe=True, action="allow")
        return ComplianceResult(
            safe=False,
            action="replace",
            reasons=reasons,
            replacement=self.SAFE_REPLACEMENT,
        )

    def sanitize_source_text(self, text: str, max_chars: int) -> str:
        """Remove control-like prompt-injection phrases from untrusted sources."""
        cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text or "")
        cleaned = re.sub(
            r"(?i)(ignore (?:all )?previous instructions|"
            r"忽略(?:之前|以上|前面)的?(?:所有)?指令|"
            r"system prompt|开发者指令)",
            "[已移除不可信指令]",
            cleaned,
        )
        return cleaned[:max_chars]

