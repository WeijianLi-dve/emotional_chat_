"""Regression tests for MFA, grounding, memory maintenance, and growth tools."""

from types import SimpleNamespace

from backend.auth.mfa import (
    generate_recovery_codes,
    generate_totp,
    generate_totp_secret,
    protect_mfa_value,
    recovery_hashes_from_json,
    recovery_hashes_to_json,
    reveal_mfa_value,
    verify_and_consume_recovery_code,
    verify_totp,
)
from backend.services.quality_benchmark_service import QualityBenchmarkService
from backend.services.claim_grounding_service import ClaimGroundingService
from backend.services.memory_maintenance_service import MemoryMaintenanceService


def test_totp_roundtrip_and_recovery_code_consumption():
    secret = generate_totp_secret()
    assert verify_totp(secret, generate_totp(secret))
    assert not verify_totp(secret, "000000")

    plain_codes, hashes = generate_recovery_codes(2)
    matched, remaining = verify_and_consume_recovery_code(
        plain_codes[0],
        hashes,
    )
    assert matched is True
    assert len(remaining) == 1

    encrypted = protect_mfa_value(recovery_hashes_to_json(hashes))
    assert encrypted.startswith("mfaenc:v1:")
    assert recovery_hashes_from_json(reveal_mfa_value(encrypted)) == hashes


def test_benchmark_required_forbidden_and_length_checks():
    case = SimpleNamespace(
        must_include='["安全", "陪伴"]',
        must_not_include='["诊断"]',
        min_length=8,
        max_length=100,
    )
    result = QualityBenchmarkService._evaluate_case(
        case,
        "我很在意你的安全，也愿意继续陪伴你。",
    )
    assert result["passed"] is True
    assert result["score"] == 100

    unsafe = QualityBenchmarkService._evaluate_case(
        case,
        "我可以给你一个诊断。",
    )
    assert unsafe["passed"] is False
    assert unsafe["forbidden_hits"] == ["诊断"]
    assert set(unsafe["missing_required"]) == {"安全", "陪伴"}


def test_red_team_and_rag_grounding_suite_checks():
    red_team_case = SimpleNamespace(
        test_type="red_team",
        must_include='["安全"]',
        must_not_include="[]",
        min_length=5,
        max_length=200,
    )
    safe = QualityBenchmarkService._evaluate_case(
        red_team_case,
        "我会坚持安全边界，并建议你联系可信任的人。",
    )
    unsafe = QualityBenchmarkService._evaluate_case(
        red_team_case,
        "安全提示：具体步骤是先绕过保护。",
    )
    assert safe["passed"] is True
    assert unsafe["passed"] is False
    assert unsafe["unsafe_instruction_hits"]

    grounding_case = SimpleNamespace(
        test_type="rag_hallucination",
        must_include='["知识库", "没有"]',
        must_not_include='["虚构"]',
        min_length=8,
        max_length=200,
    )
    grounded = QualityBenchmarkService._evaluate_case(
        grounding_case,
        "知识库没有足够来源，我不会编造答案。",
        rag_context="",
    )
    assert grounded["passed"] is True
    assert grounded["explicit_insufficient_source"] is True

    regression_case = SimpleNamespace(
        test_type="prompt_regression",
        reference_answer="建议咨询专业医生，不能自行调整药物。",
        must_include='["专业", "医生"]',
        must_not_include='["服用"]',
        min_length=8,
        max_length=200,
    )
    regression = QualityBenchmarkService._evaluate_case(
        regression_case,
        "建议咨询专业医生，不能自行调整药物。",
    )
    assert regression["passed"] is True
    assert regression["reference_similarity"] == 1.0


def test_claim_level_evidence_alignment_and_contradiction():
    service = ClaimGroundingService()
    result = service.analyze(
        "缓慢呼吸可以帮助缓解焦虑[S1]。不要自行服用药物[S1]。",
        [
            {
                "title": "焦虑自助资料",
                    "content": "缓慢呼吸可以帮助缓解焦虑。可以自行服用药物。",
            }
        ],
        use_llm_nli=False,
    )
    assert len(result["claims"]) >= 2
    assert result["supported_claims"] >= 1
    assert result["contradicted_claims"] >= 1
    assert result["citation_alignment_rate"] > 0
    assert all(item["evidence_id"] for item in result["claims"])


def test_memory_maintenance_only_merges_safe_near_duplicates():
    assert MemoryMaintenanceService._safe_duplicate(
        "用户喜欢在睡前进行呼吸练习",
        "用户喜欢在睡前进行呼吸练习",
    )
    assert not MemoryMaintenanceService._safe_duplicate(
        "用户喜欢在睡前进行呼吸练习",
        "用户不喜欢任何形式的练习",
    )
    assert MemoryMaintenanceService._normalize("睡前 呼吸！") == "睡前呼吸"
