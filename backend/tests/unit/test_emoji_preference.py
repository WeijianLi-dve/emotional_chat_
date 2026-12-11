"""Regression tests for the user-controlled emoji response preference."""

from backend.services.personalization_service import PersonalizationService
from backend.services.prompt_composer import PromptComposer


def _config(use_emoji: bool) -> dict:
    return {
        "role": "温暖倾听者",
        "role_name": "心屿",
        "personality": "温暖耐心",
        "tone": "温和",
        "style": "简洁",
        "use_emoji": use_emoji,
    }


def test_emoji_preference_is_enabled_by_default_for_new_users():
    assert PersonalizationService()._get_default_config("new-user")["use_emoji"] is True


def test_enabled_emoji_prompt_allows_limited_context_aware_usage():
    prompt = PromptComposer(_config(True)).compose(context="今天周五了")

    assert "0-1 个温和表情" in prompt
    assert "不要每条固定使用同一个表情" in prompt
    assert "强烈痛苦、风险、医疗安全" in prompt
    assert "不使用emoji" not in prompt


def test_disabled_emoji_prompt_overrides_base_expression_allowance():
    prompt = PromptComposer(_config(False)).compose(context="今天周五了")

    assert "不使用emoji，保持纯文字表达" in prompt
    assert "该用户偏好优先于基础角色中的表情许可" in prompt
