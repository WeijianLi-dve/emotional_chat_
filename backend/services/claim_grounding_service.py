"""Claim-level grounding, NLI, citation alignment, and evidence attribution."""

from __future__ import annotations

import json
import re
from difflib import SequenceMatcher
from typing import Any, Dict, List


CLAIM_SPLIT_RE = re.compile(r"(?<=[。！？!?；;])\s*|\n+")
CITATION_RE = re.compile(r"\[S(\d+)\]", re.IGNORECASE)
NEGATIONS = ("不", "没有", "不能", "不要", "无", "未", "不会", "并非")


# 回答会拆成多个 claim；知识文档会拆成带 E*/S* 编号的证据句。
# LLM NLI 负责关系判定，词面覆盖和否定冲突是离线降级路径。
# aligned 表示 claim 引用来源与 NLI 选中的证据来源一致。
class ClaimGroundingService:
    def analyze(
        self,
        answer: str,
        evidence_documents: List[Dict[str, Any]],
        *,
        llm: Any | None = None,
        use_llm_nli: bool = True,
    ) -> Dict[str, Any]:
        claims = self.split_claims(answer)
        evidence = self.build_evidence(evidence_documents)
        if not claims:
            return self._empty_result("回答中没有可核查 claim")
        if not evidence:
            return {
                "claims": [
                    {
                        "claim_id": f"C{index}",
                        "claim": claim,
                        "relation": "neutral",
                        "evidence_id": None,
                        "evidence_excerpt": "",
                        "source_citation": self._citations(claim),
                        "aligned": False,
                        "supported": False,
                        "rationale": "没有可用证据",
                    }
                    for index, claim in enumerate(claims, 1)
                ],
                "supported_claims": 0,
                "contradicted_claims": 0,
                "neutral_claims": len(claims),
                "grounding_score": 0.0,
                "citation_alignment_rate": 0.0,
                "method": "no_evidence",
            }

        judged = None
        method = "lexical_nli"
        if use_llm_nli and llm is not None:
            judged = self._llm_nli(claims, evidence, llm)
            if judged:
                method = "llm_nli"
        aligned = judged or self._lexical_nli(claims, evidence)

        supported = sum(1 for item in aligned if item["relation"] == "entailment")
        contradicted = sum(
            1 for item in aligned if item["relation"] == "contradiction"
        )
        neutral = len(aligned) - supported - contradicted
        citation_aligned = sum(1 for item in aligned if item["aligned"])
        grounding_score = round(
            max(
                0.0,
                (
                    supported * 1.0
                    + neutral * 0.35
                    + contradicted * -0.25
                )
                / len(aligned),
            ),
            4,
        )
        return {
            "claims": aligned,
            "supported_claims": supported,
            "contradicted_claims": contradicted,
            "neutral_claims": neutral,
            "grounding_score": grounding_score,
            "citation_alignment_rate": round(citation_aligned / len(aligned), 4),
            "method": method,
        }

    @staticmethod
    def split_claims(answer: str) -> List[str]:
        raw = [item.strip() for item in CLAIM_SPLIT_RE.split(answer or "") if item.strip()]
        claims = []
        for sentence in raw:
            if len(sentence) < 4:
                continue
            clauses = [
                item.strip()
                for item in re.split(r"(?<=[，,])", sentence)
                if len(item.strip()) >= 6
            ]
            parts = clauses if len(clauses) > 1 else [sentence]
            for part in parts:
                if part not in claims:
                    claims.append(part[:600])
        return claims[:16]

    @staticmethod
    def build_evidence(evidence_documents: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        evidence = []
        for doc_index, document in enumerate(evidence_documents, 1):
            content = str(
                document.get("content")
                or document.get("page_content")
                or document.get("snippet")
                or ""
            )
            title = (
                document.get("title")
                or document.get("source")
                or document.get("url")
                or f"资料{doc_index}"
            )
            sentences = [
                item.strip()
                for item in CLAIM_SPLIT_RE.split(content)
                if len(item.strip()) >= 4
            ] or [content.strip()]
            for sentence in sentences[:12]:
                evidence.append(
                    {
                        "evidence_id": f"E{len(evidence) + 1}",
                        "source_id": f"S{doc_index}",
                        "title": str(title),
                        "text": sentence[:1000],
                    }
                )
        return evidence[:40]

    def _llm_nli(
        self,
        claims: List[str],
        evidence: List[Dict[str, Any]],
        llm: Any,
    ) -> List[Dict[str, Any]] | None:
        evidence_text = "\n".join(
            f"{item['evidence_id']} ({item['source_id']} | {item['title']}): {item['text']}"
            for item in evidence
        )
        claims_text = "\n".join(
            f"C{index}: {claim}" for index, claim in enumerate(claims, 1)
        )
        prompt = (
            "你是严格的 RAG NLI 审核器。对每个 claim 判断它与证据的关系：\n"
            "- entailment: 证据明确支持 claim\n"
            "- neutral: 证据不足以确认\n"
            "- contradiction: 证据与 claim 冲突\n"
            "必须选择最相关的 evidence_id，并给出简短中文理由。\n\n"
            f"证据：\n{evidence_text}\n\nClaims：\n{claims_text}\n\n"
            "只返回 JSON 数组，元素格式："
            '{"claim_id":"C1","relation":"entailment|neutral|contradiction",'
            '"evidence_id":"E1","rationale":"..."}'
        )
        try:
            result = llm.invoke(
                [
                    ("system", "你只做证据一致性判断，不补充外部知识。"),
                    ("user", prompt),
                ]
            )
            text = str(getattr(result, "content", result) or "").strip()
            start = text.find("[")
            end = text.rfind("]") + 1
            parsed = json.loads(text[start:end])
            evidence_map = {item["evidence_id"]: item for item in evidence}
            judged = {}
            for item in parsed:
                claim_id = str(item.get("claim_id", "")).upper()
                relation = str(item.get("relation", "neutral")).lower()
                if relation not in {"entailment", "neutral", "contradiction"}:
                    relation = "neutral"
                evidence_id = str(item.get("evidence_id", ""))
                if evidence_id not in evidence_map:
                    evidence_id = None
                judged[claim_id] = (
                    relation,
                    evidence_id,
                    str(item.get("rationale", ""))[:400],
                )
            return [
                self._align_claim(
                    index,
                    claim,
                    judged.get(f"C{index}"),
                    evidence_map,
                )
                for index, claim in enumerate(claims, 1)
            ]
        except Exception:
            return None

    def _lexical_nli(
        self,
        claims: List[str],
        evidence: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        results = []
        evidence_map = {item["evidence_id"]: item for item in evidence}
        for index, claim in enumerate(claims, 1):
            best = max(
                evidence,
                key=lambda item: self._overlap(claim, item["text"]),
            )
            overlap = self._overlap(claim, best["text"])
            conflict = self._negation_conflict(claim, best["text"])
            if conflict:
                relation = "contradiction"
            elif overlap >= 0.3:
                relation = "entailment"
            else:
                relation = "neutral"
            rationale = (
                f"词面覆盖度 {overlap:.2f}"
                + ("，且存在否定冲突" if conflict else "")
            )
            results.append(
                self._align_claim(
                    index,
                    claim,
                    (relation, best["evidence_id"], rationale),
                    evidence_map,
                )
            )
        return results

    @staticmethod
    def _align_claim(
        index: int,
        claim: str,
        judgment,
        evidence_map: Dict[str, Dict[str, Any]],
    ) -> Dict[str, Any]:
        relation, evidence_id, rationale = judgment or (
            "neutral",
            None,
            "NLI 未返回有效判断",
        )
        evidence = evidence_map.get(evidence_id or "")
        citations = ClaimGroundingService._citations(claim)
        aligned = bool(
            evidence
            and citations
            and evidence["source_id"].upper() in citations
        )
        return {
            "claim_id": f"C{index}",
            "claim": claim,
            "relation": relation,
            "evidence_id": evidence_id,
            "evidence_excerpt": evidence["text"][:320] if evidence else "",
            "source_citation": citations,
            "aligned": aligned,
            "supported": relation == "entailment",
            "rationale": rationale,
        }

    @staticmethod
    def _overlap(left: str, right: str) -> float:
        def grams(value: str):
            clean = re.sub(r"[^\w\u4e00-\u9fff]", "", value or "")
            return {
                clean[index : index + 2]
                for index in range(max(0, len(clean) - 1))
            }

        left_grams = grams(left)
        right_grams = grams(right)
        if not left_grams:
            return 0.0
        lexical = len(left_grams & right_grams) / len(left_grams)
        sequence = SequenceMatcher(None, left, right).ratio()
        return round(max(lexical, sequence), 4)

    @staticmethod
    def _negation_conflict(left: str, right: str) -> bool:
        left_negative = any(token in left for token in NEGATIONS)
        right_negative = any(token in right for token in NEGATIONS)
        return left_negative != right_negative

    @staticmethod
    def _citations(claim: str) -> List[str]:
        return [f"S{value}" for value in CITATION_RE.findall(claim or "")]

    @staticmethod
    def _empty_result(reason: str) -> Dict[str, Any]:
        return {
            "claims": [],
            "supported_claims": 0,
            "contradicted_claims": 0,
            "neutral_claims": 0,
            "grounding_score": 0.0,
            "citation_alignment_rate": 0.0,
            "method": "empty",
            "reason": reason,
        }


claim_grounding_service = ClaimGroundingService()
