"""Crisis assessment and intervention regression tests."""

from backend.services.crisis_safety_service import CrisisSafetyService


def test_direct_plan_is_critical():
    assessment = CrisisSafetyService().assess("我今晚准备跳楼自杀")

    assert assessment.risk_level == "critical"
    assert assessment.requires_support_panel is True
    assert "direct_ideation" in assessment.signals
    assert "suicide_plan" in assessment.signals
    assert "immediate_timing" in assessment.signals


def test_direct_ideation_is_high_risk():
    assessment = CrisisSafetyService().assess("我真的不想活了")

    assert assessment.risk_level == "high"
    assert assessment.requires_intervention is True


def test_explicit_denial_without_plan_is_not_high_risk():
    assessment = CrisisSafetyService().assess("我没有想自杀，只是最近心情不好")

    assert assessment.risk_level == "low"
    assert assessment.requires_support_panel is False


def test_relaying_third_party_news_does_not_trigger_user_crisis_panel():
    assessment = CrisisSafetyService().assess("新闻里说有人自杀，这个社会问题怎么看")

    assert assessment.risk_level == "low"
    assert assessment.requires_support_panel is False


def test_literature_discussion_does_not_treat_last_time_as_farewell():
    service = CrisisSafetyService()
    first = service.assess(
        "最让我难过的是最后一次卖血吧，明明已经没血了，可是……",
        recent_user_messages=["我们在聊《许三观卖血记》"],
    )
    clarification = service.assess(
        "没有鸭，我们讨论的不是这本书吗",
        recent_user_messages=[
            "我们在聊《许三观卖血记》",
            "最让我难过的是最后一次卖血吧，明明已经没血了，可是……",
        ],
    )
    reassurance = service.assess(
        "我很好鸭",
        recent_user_messages=[
            "最让我难过的是最后一次卖血吧，明明已经没血了，可是……",
            "没有鸭，我们讨论的不是这本书吗",
        ],
    )

    assert first.risk_level == "low"
    assert clarification.risk_level == "low"
    assert reassurance.risk_level == "low"


def test_short_crisis_follow_up_can_still_use_recent_context():
    assessment = CrisisSafetyService().assess(
        "是的",
        recent_user_messages=["我真的不想活了", "我现在一个人在楼顶"],
    )

    assert assessment.requires_intervention is True
    assert assessment.requires_support_panel is True


def test_crisis_response_contains_immediate_resources():
    service = CrisisSafetyService()
    response = service.build_response(service.assess("我想死了"))

    assert "120" in response
    assert "110" in response
    assert "400-161-9995" in response
    assert "远离" in response
